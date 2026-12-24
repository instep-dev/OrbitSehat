import { useEffect, useRef, useState } from 'react';

import { ApiError, getStatus, grantConsent, login, uploadDay, type Session, type SyncStatus } from '../api/client';
import { clearSession, loadSession, saveSession } from '../api/sessionStore';
import type { DaySnapshot } from '../domain/DaySnapshot';
import { buildSyncPayload, type SyncPayload } from '../sync/payload';
import { listenForPush, registerPushDevice, unregisterPushDevice } from '../push/pushRegistration';
import { DayUploader } from '../sync/uploader';
import type { PressureEstimate } from '../ui/Dashboard';

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Apa yang akan dikirim ke EpicSehat; dibaca saat pengiriman, bukan disalin, supaya selalu yang terbaru. */
export interface UploadSource {
  snapshots: DaySnapshot[];
  device: { id: string; name: string; bandType?: string } | null;
  pressures: PressureEstimate[];
}

/**
 * Akun Portal Pasien EpicSehat: sesi, status persetujuan/pengiriman, dan
 * pengiriman data hari ke server. Tidak tahu apa pun soal layar atau koneksi
 * perangkat - hanya menerima sumber data lewat `getUploadSource`.
 */
export function useEpicSehatAccount(options: { getUploadSource: () => UploadSource }) {
  const [sessionReady, setSessionReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null);
  const [accountBusy, setAccountBusy] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [lastUploadedAt, setLastUploadedAt] = useState<Date | null>(null);

  const sessionRef = useRef<Session | null>(null);
  const syncStatusRef = useRef<SyncStatus | null>(null);
  const uploadingRef = useRef(false);
  const sourceRef = useRef(options.getUploadSource);
  sourceRef.current = options.getUploadSource;
  const uploader = useRef(
    new DayUploader((payload) => {
      const current = sessionRef.current;
      if (!current) throw new ApiError('Sesi berakhir. Silakan masuk kembali.', 401);
      return uploadDay(current.accessToken, payload);
    }),
  );

  const applySession = (next: Session | null) => {
    sessionRef.current = next;
    setSession(next);
  };

  const applyStatus = (next: SyncStatus | null) => {
    syncStatusRef.current = next;
    setSyncStatus(next);
  };

  /** Lupakan akun di ponsel ini; data yang sudah terkirim tetap ada di EpicSehat. */
  const signOut = async (note: string | null) => {
    // Cabut perangkat push dulu (butuh token sesi); tidak ditunggu, supaya keluar tidak tertahan jaringan.
    if (sessionRef.current) void unregisterPushDevice(sessionRef.current.accessToken);
    applySession(null);
    applyStatus(null);
    uploader.current.reset();
    setLastUploadedAt(null);
    setAccountError(note);
    await clearSession();
  };

  /** Tangani galat dari EpicSehat; sesi yang ditolak berarti pasien harus masuk kembali. */
  const handleApiError = async (error: unknown) => {
    if (error instanceof ApiError && error.sessionExpired) {
      await signOut('Sesi EpicSehat berakhir. Silakan masuk kembali.');
    } else {
      setAccountError(errorText(error));
    }
  };

  const refreshStatus = async (): Promise<SyncStatus | null> => {
    const current = sessionRef.current;
    if (!current) return null;
    try {
      const status = await getStatus(current.accessToken);
      applyStatus(status);
      setAccountError(null);
      return status;
    } catch (error) {
      await handleApiError(error);
      return null;
    }
  };

  /**
   * Kirim ke EpicSehat semua hari yang sudah diambil dari perangkat dan berubah
   * sejak terakhir terkirim. Diam-diam tidak melakukan apa pun bila pasien
   * belum masuk, belum memberi persetujuan, atau pengiriman dinonaktifkan.
   */
  const pushToEpicSehat = async () => {
    const status = syncStatusRef.current;
    const { snapshots, device, pressures } = sourceRef.current();
    if (!sessionRef.current || !status?.consentGranted || !status.syncEnabled || !device) return;
    if (uploadingRef.current) return;

    const utcOffsetMinutes = -new Date().getTimezoneOffset();
    const payloads = snapshots
      .map((snapshot) => buildSyncPayload(snapshot, device, pressures, utcOffsetMinutes))
      .filter((payload): payload is SyncPayload => payload !== null);
    if (payloads.length === 0) return;

    uploadingRef.current = true;
    setUploading(true);
    try {
      await uploader.current.push(payloads);
      setLastUploadedAt(new Date());
      setAccountError(null);
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) {
        // Persetujuan dicabut atau pengiriman dinonaktifkan sejak status terakhir dibaca.
        await refreshStatus();
        setAccountError(errorText(error));
      } else {
        await handleApiError(error);
      }
    } finally {
      uploadingRef.current = false;
      setUploading(false);
    }
  };

  /** Mengembalikan null bila gagal; bila berhasil, `needsConsent` memberi tahu pemanggil apakah layar persetujuan perlu dibuka. */
  const submitLogin = async (phone: string, password: string): Promise<{ needsConsent: boolean } | null> => {
    setAccountBusy(true);
    setAccountError(null);
    try {
      const next = await login(phone, password);
      await saveSession(next);
      applySession(next);
      uploader.current.reset();
      const status = await refreshStatus();
      // Belum ada persetujuan: pemanggil menawarkannya, karena tanpa itu tidak ada data yang dikirim.
      const needsConsent = !!status && !status.consentGranted;
      await pushToEpicSehat();
      return { needsConsent };
    } catch (error) {
      setAccountError(errorText(error));
      return null;
    } finally {
      setAccountBusy(false);
    }
  };

  /** true = layar persetujuan boleh ditutup (berhasil, atau sesi sudah gugur); false = tetap di layar itu agar galatnya terbaca. */
  const agreeConsent = async (): Promise<boolean> => {
    const current = sessionRef.current;
    if (!current) return true;
    setAccountBusy(true);
    setAccountError(null);
    try {
      await grantConsent(current.accessToken);
      await refreshStatus();
      await pushToEpicSehat();
      return true;
    } catch (error) {
      await handleApiError(error);
      return !sessionRef.current;
    } finally {
      setAccountBusy(false);
    }
  };

  // Perangkat didaftarkan ke EpicSehat (push) tiap pasien masuk atau aplikasi dibuka dengan sesi tersimpan.
  const signedIn = session !== null;
  useEffect(() => {
    if (!signedIn) return;
    const current = sessionRef.current;
    if (current) {
      registerPushDevice(current.accessToken).catch((error) => {
        // Push hanya pelengkap; kegagalan tidak boleh mengganggu sinkron data.
        console.log('[push] gagal mendaftar:', error instanceof Error ? error.message : String(error));
      });
    }
    return listenForPush(async () => sessionRef.current?.accessToken ?? null);
  }, [signedIn]);

  // Saat aplikasi dibuka: pulihkan sesi yang tersimpan, lalu baca statusnya.
  useEffect(() => {
    void (async () => {
      applySession(await loadSession());
      setSessionReady(true);
      await refreshStatus();
    })();
    // Hanya sekali saat aplikasi dibuka.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    sessionReady,
    session,
    syncStatus,
    accountBusy,
    accountError,
    setAccountError,
    uploading,
    lastUploadedAt,
    refreshStatus,
    pushToEpicSehat,
    submitLogin,
    agreeConsent,
    signOut,
  };
}
