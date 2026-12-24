import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { AppState } from 'react-native';

import type { BandSession } from '../bands/types';
import { mergeFetched, needsFetch, type CachedDay } from '../domain/dayCacheRules';
import { HISTORY_DAYS, dateKeyOfOffset, daysByOffset, pruneDays } from '../domain/dayKey';
import type { DaySnapshot } from '../domain/DaySnapshot';
import { withManualHeart, type ManualHeartReading } from '../domain/manualHeart';
import {
  clearDeviceCache,
  loadCachedDays,
  loadHeartReadings,
  loadPressures,
  removeCachedDays,
  saveCachedDay,
  saveHeartReadings,
  appendPressure,
} from '../storage/dayCache';
import { syncDay } from '../sync/syncDay';
import type { LiveMeasurement, PressureEstimate } from '../ui/Dashboard';
import type { ToastApi } from './useToast';

const toStored = (list: PressureEstimate[]) =>
  list.map((p) => ({ systolic: p.systolic, diastolic: p.diastolic, takenAt: p.takenAt.getTime() }));

/**
 * Data hari yang sudah diambil dari perangkat, hasil ukur tekanan darah, dan
 * proses pengambilannya. Data disimpan berkunci TANGGAL (bukan selisih hari),
 * ikut disalin ke cache 7 hari di ponsel (src/storage/dayCache.ts), dan dibaca
 * kembali saat aplikasi dibuka - jadi tampil walau perangkat belum/tidak
 * tersambung. `days` yang dikembalikan sudah dipetakan ke selisih hari menurut
 * jam sekarang, bentuk yang dipakai UI.
 *
 * `clientRef` dan `liveRef` dimiliki hook koneksi tapi dibaca di sini: perangkat
 * hanya melayani satu perintah dalam satu waktu, jadi tidak boleh mengambil
 * hari saat pengukuran langsung berjalan.
 */
export function useDayData(options: {
  clientRef: MutableRefObject<BandSession | null>;
  liveRef: MutableRefObject<LiveMeasurement>;
  toast: ToastApi;
  /** Dipanggil sesudah pengambilan selesai: apa pun yang baru diambil diteruskan ke EpicSehat. */
  pushUpload: () => Promise<void>;
}) {
  const [store, setStore] = useState<Record<string, CachedDay>>({});
  const [hydrated, setHydrated] = useState(false);
  const [dayOffset, setDayOffset] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [weekProgress, setWeekProgress] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [pressures, setPressures] = useState<PressureEstimate[]>([]);

  // Hasil "Ukur sekarang" detak jantung; digabung ke data hari saat ditampilkan dan dikirim.
  const [heartReadings, setHeartReadings] = useState<ManualHeartReading[]>([]);
  const heartRef = useRef<ManualHeartReading[]>([]);

  const storeRef = useRef<Record<string, CachedDay>>({});
  const pressuresRef = useRef<PressureEstimate[]>([]);
  // Hari yang diambil dari perangkat pada sesi ini - hanya itu yang dikirim ke
  // EpicSehat; hari dari cache yang tidak diambil ulang sudah pernah terkirim.
  const sessionKeys = useRef(new Set<string>());
  // Perangkat yang sedang dipakai; data cache milik perangkat lain dibuang.
  const adoptedDeviceRef = useRef<string | null>(null);
  // Dibaca juga oleh hook koneksi: pengukuran dan pengaturan perangkat memakai kunci yang sama.
  const syncingRef = useRef(false);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const applyStore = (next: Record<string, CachedDay>) => {
    storeRef.current = next;
    setStore(next);
  };

  // Muat cache saat aplikasi dibuka. Hasil ambil dari perangkat yang sudah masuk
  // lebih dulu (lebih baru) tidak ditimpa oleh isi cache.
  useEffect(() => {
    void (async () => {
      const [cachedDays, cachedPressures, cachedHeart] = await Promise.all([loadCachedDays(), loadPressures(), loadHeartReadings()]);
      const merged = { ...storeRef.current };
      for (const [key, entry] of Object.entries(cachedDays)) {
        const foreign = adoptedDeviceRef.current !== null && entry.deviceId !== adoptedDeviceRef.current;
        if (!merged[key] && !foreign) merged[key] = entry;
      }
      applyStore(pruneDays(merged));

      const known = new Set(pressuresRef.current.map((p) => p.takenAt.getTime()));
      const restored = cachedPressures
        .filter((p) => !known.has(p.takenAt))
        .map((p) => ({ systolic: p.systolic, diastolic: p.diastolic, takenAt: new Date(p.takenAt) }));
      pressuresRef.current = [...pressuresRef.current, ...restored].sort((a, b) => b.takenAt.getTime() - a.takenAt.getTime());
      setPressures(pressuresRef.current);
      const knownHeart = new Set(heartRef.current.map((r) => r.takenAt));
      heartRef.current = [...heartRef.current, ...cachedHeart.filter((r) => !knownHeart.has(r.takenAt))];
      setHeartReadings(heartRef.current);

      const today = merged[dateKeyOfOffset(0)];
      setLastSyncedAt((current) => current ?? (today ? new Date(today.fetchedAt) : null));
      setHydrated(true);
    })();
  }, []);

  // Hasil pengukuran terjadwal ditulis sinkron latar langsung ke penyimpanan;
  // ambil saat aplikasi kembali ke layar supaya ikut tampil.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void loadPressures().then((stored) => {
        const known = new Set(pressuresRef.current.map((p) => p.takenAt.getTime()));
        const added = stored
          .filter((p) => !known.has(p.takenAt))
          .map((p) => ({ systolic: p.systolic, diastolic: p.diastolic, takenAt: new Date(p.takenAt) }));
        if (added.length === 0) return;
        pressuresRef.current = [...pressuresRef.current, ...added].sort((a, b) => b.takenAt.getTime() - a.takenAt.getTime());
        setPressures(pressuresRef.current);
      });
    });
    return () => subscription.remove();
  }, []);

  const storeDay = (key: string, snapshot: DaySnapshot, deviceId: string) => {
    const merged = mergeFetched(storeRef.current[key], { snapshot, fetchedAt: Date.now(), deviceId });
    applyStore(pruneDays({ ...storeRef.current, [key]: merged }));
    sessionKeys.current.add(key);
    void saveCachedDay(key, merged);
  };

  /**
   * Ambil data hari-hari yang diminta dari perangkat, satu per satu, hanya yang
   * perlu (lihat needsFetch: hari ini/kemarin bila sudah tidak segar, hari lebih
   * lama hanya bila belum final di cache) kecuali `force`. Perangkat hanya
   * melayani satu perintah dalam satu waktu, jadi hanya satu sinkronisasi yang
   * boleh berjalan.
   */
  const loadDays = async (offsets: number[], force: boolean, showProgress: boolean) => {
    const { clientRef, liveRef, toast, pushUpload } = optionsRef.current;
    if (!clientRef.current || syncingRef.current || liveRef.current) return;
    const nowMs = Date.now();
    const wanted = offsets.filter((offset) => {
      const dateKey = dateKeyOfOffset(offset);
      return needsFetch({ dateKey, offset, cached: storeRef.current[dateKey], nowMs, force });
    });
    if (wanted.length === 0) return;
    syncingRef.current = true;
    setSyncing(true);
    toast.clear();
    try {
      for (const [index, offset] of wanted.entries()) {
        if (showProgress) setWeekProgress(`Mengambil data hari ${index + 1} dari ${wanted.length}...`);
        const active = clientRef.current;
        if (!active) return;
        // Kunci dihitung SEBELUM menunggu perangkat: bila tengah malam terlewati
        // di tengah pengambilan, data tetap tercatat pada tanggal yang diminta.
        const key = dateKeyOfOffset(offset);
        storeDay(key, await syncDay(active, offset), active.deviceId);
        if (offset === 0) setLastSyncedAt(new Date());
      }
    } catch (error) {
      if (clientRef.current) toast.show(`Sinkronisasi gagal: ${(error as Error).message}`, 'error');
    } finally {
      syncingRef.current = false;
      setSyncing(false);
      setWeekProgress(null);
    }
    await pushUpload();
  };

  const selectDay = async (offset: number) => {
    if (syncingRef.current) return;
    setDayOffset(offset);
    await loadDays([offset], false, false);
  };

  const loadWeek = () =>
    loadDays(
      Array.from({ length: HISTORY_DAYS }, (_, offset) => offset),
      false,
      true,
    );

  const addPressure = (estimate: PressureEstimate) => {
    pressuresRef.current = [estimate, ...pressuresRef.current];
    setPressures(pressuresRef.current);
    void appendPressure(toStored([estimate])[0]);
  };

  const addHeartReading = (reading: ManualHeartReading) => {
    heartRef.current = [...heartRef.current, reading];
    setHeartReadings(heartRef.current);
    void saveHeartReadings(heartRef.current);
    // Hari itu ikut dikirim ulang ke EpicSehat walau belum diambil lagi pada sesi ini.
    const key = dateKeyOfOffset(0, new Date(reading.takenAt));
    if (storeRef.current[key]) sessionKeys.current.add(key);
  };

  /**
   * Perangkat `deviceId` baru tersambung. Data cache milik perangkat lain (mis.
   * pengguna memasangkan perangkat baru tanpa melupakan yang lama) dibuang -
   * riwayat dua perangkat tidak boleh tercampur.
   */
  const adoptDevice = (deviceId: string) => {
    adoptedDeviceRef.current = deviceId;
    if (heartRef.current.some((r) => r.deviceId !== deviceId)) {
      heartRef.current = heartRef.current.filter((r) => r.deviceId === deviceId);
      setHeartReadings(heartRef.current);
      void saveHeartReadings(heartRef.current);
    }
    const foreign = Object.entries(storeRef.current).filter(([, entry]) => entry.deviceId !== deviceId);
    if (foreign.length === 0) return;
    const next = { ...storeRef.current };
    for (const [key] of foreign) delete next[key];
    applyStore(next);
    void removeCachedDays(foreign.map(([key]) => key));
  };

  /**
   * Hapus semua data perangkat di ponsel: memori DAN cache tersimpan. Dipakai
   * "Hapus cache" dan saat perangkat dilupakan (data itu milik perangkat tadi).
   * Profil, target, dan akun EpicSehat tidak disentuh.
   */
  const clearAll = async () => {
    applyStore({});
    sessionKeys.current.clear();
    pressuresRef.current = [];
    setPressures([]);
    heartRef.current = [];
    setHeartReadings([]);
    setLastSyncedAt(null);
    setDayOffset(0);
    setWeekProgress(null);
    await clearDeviceCache();
  };

  return {
    days: daysByOffset(
      Object.fromEntries(
        Object.entries(store).map(([key, entry]) => [key, withManualHeart(entry.snapshot, heartReadings)]),
      ) as Record<string, DaySnapshot>,
    ),
    /** Cache sudah dibaca; sebelum ini `days` kosong walau ada data tersimpan. */
    hydrated,
    dayOffset,
    setDayOffset,
    syncing,
    syncingRef,
    weekProgress,
    lastSyncedAt,
    pressures,
    loadDays,
    selectDay,
    loadWeek,
    addPressure,
    addHeartReading,
    adoptDevice,
    clearAll,
    /** Hari yang diambil dari perangkat pada sesi ini, untuk dikirim ke EpicSehat. */
    getSnapshots: () =>
      Object.entries(storeRef.current)
        .filter(([key]) => sessionKeys.current.has(key))
        .map(([, entry]) => withManualHeart(entry.snapshot, heartRef.current)),
    getPressures: () => pressuresRef.current,
  };
}
