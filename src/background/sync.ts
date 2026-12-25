import { ApiError, getStatus, uploadDay, type SyncIntervals } from '../api/client';
import { clearSession, loadSession } from '../api/sessionStore';
import { measureAirfitPressure } from '../bands/airfit/measure';
import type { AirfitBandClient } from '../bands/airfit/transport';
import { getAdapter } from '../bands/registry';
import type { BandSession } from '../bands/types';
import { abortConnection, isDeviceBusy, releaseIdleConnection } from '../ble/core';
import { dateKeyOfOffset } from '../domain/dayKey';
import { backfillPastDays } from './backfill';
import { withManualHeart } from '../domain/manualHeart';
import { dayEndMs } from '../domain/dayCacheRules';
import { REMINDER_HOURS } from '../domain/goalReminders';
import { pressureSlot } from '../domain/scheduledPressure';
import { appendPressure, loadCachedDays, loadHeartReadings, loadPressures, saveCachedDay } from '../storage/dayCache';
import { buildSyncPayload, type SyncTierFlags } from '../sync/payload';
import { syncDay } from '../sync/syncDay';
import { loadDevice, loadLastSyncedAt, loadPressureSlot, savePressureSlot, saveLastSyncedAt, saveSyncIntervalMinutes, type SyncTier } from '../storage/appState';

const TIERS: SyncTier[] = ['fast', 'standard', 'daily'];
const INTERVAL_FIELD: Record<SyncTier, keyof SyncIntervals> = {
  fast: 'fastMinutes',
  standard: 'standardMinutes',
  daily: 'dailyMinutes',
};

export type BackgroundSyncOutcome =
  | { kind: 'skipped'; reason: 'no-session' | 'no-device' | 'disabled' | 'not-due' | 'device-busy' }
  | { kind: 'error'; message: string }
  | { kind: 'ok'; samplesSaved: number };

// Membuka koneksi BLE (maks. 20 detik, lihat CONNECT_TIMEOUT_MS di ble/core)
// ditambah handshake protokol perangkat (setel jam, password, info perangkat).
const CONNECT_TIMEOUT_MS = 40_000;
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
 * di latar belakang (lewat src/background/task.ts). Tidak
 * bergantung pada state React sama sekali: sesi dari expo-secure-store,
 * perangkat dan jadwal dari AsyncStorage (src/storage/appState.ts).
 *
 * Pada jam terjadwal (lihat domain/scheduledPressure.ts) sekaligus mengukur
 * tekanan darah - hanya AirFit Helio, satu-satunya yang jalurnya sudah diuji.
 * Perkiraan yang tersimpan ikut dikirim; server menambahkannya (yang sudah ada
 * dilewati), jadi hasil yang gagal terkirim menyusul di putaran berikutnya.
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
  await Promise.all(TIERS.map((tier) => saveSyncIntervalMinutes(tier, status.syncIntervals[INTERVAL_FIELD[tier]])));
  if (!status.consentGranted || !status.syncEnabled) return { kind: 'skipped', reason: 'disabled' };

  // Tiap tier punya jadwalnya sendiri; terhubung ke band bila SALAH SATU
  // sudah jatuh waktu (mis. tier cepat tiap 15 menit otomatis juga
  // "menumpang" bawa data tier lain bila sudah waktunya). Tier yang belum
  // jatuh waktu dikosongkan di payload - lihat SyncTierFlags.
  const dueTiers: SyncTierFlags = { fast: force, standard: force, daily: force };
  if (!force) {
    const now = Date.now();
    for (const tier of TIERS) {
      const lastSyncedAt = await loadLastSyncedAt(tier);
      const dueAt = (lastSyncedAt?.getTime() ?? 0) + status.syncIntervals[INTERVAL_FIELD[tier]] * 60_000;
      dueTiers[tier] = now >= dueAt;
    }
  }
  const device = await loadDevice();
  const slot = pressureSlot(new Date());
  const pressureDue = device?.bandType === 'airfit' && slot !== null && (await loadPressureSlot()) !== slot;
  if (!dueTiers.fast && !dueTiers.standard && !dueTiers.daily && !pressureDue) return { kind: 'skipped', reason: 'not-due' };

  if (!device) return { kind: 'skipped', reason: 'no-device' };
  if (pressureDue && isDeviceBusy(device.id)) await releaseIdleConnection(device.id);
  // Layar yang sedang dibuka pengguna sudah memegang koneksi ke perangkat ini
  // (mis. sedang mengambil riwayat atau mengukur langsung) - jangan rebut,
  // cukup coba lagi pada putaran berikutnya.
  if (isDeviceBusy(device.id)) return { kind: 'skipped', reason: 'device-busy' };

  let bandSession: BandSession | null = null;
  try {
    const adapter = getAdapter(device.bandType);
    const connecting = adapter.connect(device.id, () => undefined);
    try {
      bandSession = await withTimeout(connecting, CONNECT_TIMEOUT_MS, 'Perangkat tidak merespons dalam waktu yang wajar.');
    } catch (error) {
      // Menyerah menunggu TIDAK menghentikan connect() yang masih berjalan.
      // Tanpa ini koneksinya bisa terbentuk belakangan tanpa pernah ditutup:
      // perangkat (yang hanya melayani satu koneksi) jadi tertahan dan kunci
      // koneksi tidak pernah lepas, sehingga aplikasi gagal tersambung saat dibuka.
      void connecting.then((late) => late.close(), () => undefined);
      await abortConnection(device.id);
      throw error;
    }

    if (pressureDue) {
      // Gagal mengukur tidak boleh menggagalkan sinkron; dicoba lagi di putaran berikutnya.
      const reading = await measureAirfitPressure(bandSession.raw as AirfitBandClient).catch(() => null);
      if (reading) {
        await appendPressure({ ...reading, takenAt: Date.now() });
        await savePressureSlot(slot);
        dueTiers.standard = true;
      }
    }

    const utcOffsetMinutes = -new Date().getTimezoneOffset();
    // Dekat tengah malam: ikut sertakan kemarin, supaya malam yang baru saja
    // berakhir tidak menunggu putaran berikutnya untuk terkirim.
    // Lewat tengah malam, kemarin juga diambil ulang sampai datanya final,
    // supaya pengingat pagi (target langkah) memakai angka sehari penuh.
    const yesterdayKey = dateKeyOfOffset(1);
    const cachedYesterday = (await loadCachedDays())[yesterdayKey];
    const hour = new Date().getHours();
    const yesterdayPartial = hour < REMINDER_HOURS.steps && (cachedYesterday?.fetchedAt ?? 0) < dayEndMs(yesterdayKey);
    const offsets = hour === 0 || yesterdayPartial ? [0, 1] : [0];

    // Server mengganti detak jantung sehari penuh, jadi hasil ukur manual harus ikut dikirim lagi.
    const manualHeart = (await loadHeartReadings()).filter((r) => r.deviceId === device.id);

    const pressures = (await loadPressures()).map((p) => ({ ...p, takenAt: new Date(p.takenAt) }));

    let samplesSaved = 0;
    for (const offset of offsets) {
      const snapshot = await syncDay(bandSession, offset);
      // Salin juga ke cache 7 hari (tidak pernah melempar galat), supaya data ini
      // sudah ada saat aplikasi dibuka berikutnya walau perangkat belum tersambung.
      await saveCachedDay(dateKeyOfOffset(offset), { snapshot, fetchedAt: Date.now(), deviceId: device.id });
      const payload = buildSyncPayload(withManualHeart(snapshot, manualHeart), device, pressures, utcOffsetMinutes, dueTiers);
      if (payload) {
        const result = await uploadDay(session.accessToken, payload);
        samplesSaved += result.samplesSaved;
      }
    }
    const now = new Date();
    await Promise.all(TIERS.filter((tier) => dueTiers[tier]).map((tier) => saveLastSyncedAt(tier, now)));
    samplesSaved += await backfillPastDays({
      bandSession,
      device,
      accessToken: session.accessToken,
      skipOffsets: offsets,
      manualHeart,
      pressures,
      utcOffsetMinutes,
    });
    return { kind: 'ok', samplesSaved };
  } catch (error) {
    return { kind: 'error', message: errorText(error) };
  } finally {
    await bandSession?.close().catch(() => undefined);
  }
}
