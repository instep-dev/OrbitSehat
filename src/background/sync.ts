import { ApiError, getStatus, uploadDay } from '../api/client';
import { clearSession, loadSession } from '../api/sessionStore';
import { BandClient, isDeviceBusy } from '../ble/BandClient';
import { buildSyncPayload } from '../sync/payload';
import { syncDay } from '../sync/syncDay';
import { loadDevice, loadLastSyncedAt, saveLastSyncedAt, saveSyncIntervalMinutes } from '../storage/appState';

export type BackgroundSyncOutcome =
  | { kind: 'skipped'; reason: 'no-session' | 'no-device' | 'disabled' | 'not-due' | 'device-busy' }
  | { kind: 'error'; message: string }
  | { kind: 'ok'; samplesSaved: number };

const CONNECT_TIMEOUT_MS = 25_000;
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * Satu kali percobaan sinkron tanpa UI - inilah yang benar-benar dijalankan
 * di latar belakang (lewat src/background/service.ts dan task.ts). Tidak
 * bergantung pada state React sama sekali: sesi dari expo-secure-store,
 * perangkat dan jadwal dari AsyncStorage (src/storage/appState.ts).
 *
 * Perkiraan tekanan darah TIDAK disertakan di sini - itu hanya ada selagi
 * aplikasi terbuka dan sudah langsung dikirim saat diukur (lihat App.tsx).
 */
export async function runBackgroundSyncOnce(force = false): Promise<BackgroundSyncOutcome> {
  const session = await loadSession();
  if (!session) return { kind: 'skipped', reason: 'no-session' };

  let status;
  try {
    status = await getStatus(session.accessToken);
  } catch (error) {
    if (error instanceof ApiError && error.sessionExpired) {
      await clearSession();
      return { kind: 'skipped', reason: 'no-session' };
    }
    return { kind: 'error', message: errorText(error) };
  }
  await saveSyncIntervalMinutes(status.syncIntervalMinutes);
  if (!status.consentGranted || !status.syncEnabled) return { kind: 'skipped', reason: 'disabled' };

  if (!force) {
    const lastSyncedAt = await loadLastSyncedAt();
    const dueAt = (lastSyncedAt?.getTime() ?? 0) + status.syncIntervalMinutes * 60_000;
    if (Date.now() < dueAt) return { kind: 'skipped', reason: 'not-due' };
  }

  const device = await loadDevice();
  if (!device) return { kind: 'skipped', reason: 'no-device' };
  // Layar yang sedang dibuka pengguna sudah memegang koneksi ke perangkat ini
  // (mis. sedang mengambil riwayat atau mengukur langsung) - jangan rebut,
  // cukup coba lagi pada putaran berikutnya.
  if (isDeviceBusy(device.id)) return { kind: 'skipped', reason: 'device-busy' };

  let client: BandClient | null = null;
  try {
    client = await withTimeout(
      BandClient.connect(device.id, () => undefined),
      CONNECT_TIMEOUT_MS,
      'Perangkat tidak merespons dalam waktu yang wajar.',
    );

    const utcOffsetMinutes = -new Date().getTimezoneOffset();
    // Dekat tengah malam: ikut sertakan kemarin, supaya malam yang baru saja
    // berakhir tidak menunggu putaran berikutnya untuk terkirim.
    const offsets = new Date().getHours() === 0 ? [0, 1] : [0];

    let samplesSaved = 0;
    for (const offset of offsets) {
      const snapshot = await syncDay(client, offset);
      const payload = buildSyncPayload(snapshot, device, [], utcOffsetMinutes);
      if (payload) {
        const result = await uploadDay(session.accessToken, payload);
        samplesSaved += result.samplesSaved;
      }
    }
    await saveLastSyncedAt(new Date());
    return { kind: 'ok', samplesSaved };
  } catch (error) {
    return { kind: 'error', message: errorText(error) };
  } finally {
    await client?.close().catch(() => undefined);
  }
}
