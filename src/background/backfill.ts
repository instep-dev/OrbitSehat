import { uploadDay } from '../api/client';
import type { BandSession } from '../bands/types';
import { dayEndMs, fullerSnapshot, isEmptySnapshot } from '../domain/dayCacheRules';
import { dateKeyOfOffset, HISTORY_DAYS, recentDateKeys } from '../domain/dayKey';
import { withManualHeart, type ManualHeartReading } from '../domain/manualHeart';
import { loadBackfilledDays, saveBackfilledDays, type StoredDevice } from '../storage/appState';
import { loadCachedDays, saveCachedDay } from '../storage/dayCache';
import { buildSyncPayload, type PressureReading } from '../sync/payload';
import { syncDay } from '../sync/syncDay';

/** Batas hari per putaran: tugas latar belakang diberi waktu terbatas oleh sistem. */
const DAYS_PER_RUN = 2;

/**
 * Susulkan hari-hari lampau yang belum dikirim penuh, terlama lebih dulu (yang
 * paling cepat hilang). Tanpa ini hari saat ponsel jauh dari perangkat baru
 * terkirim kalau aplikasi dibuka. Cache yang sudah final dipakai langsung;
 * selebihnya dibaca dari perangkat. Gagal pada satu hari tidak menggagalkan
 * sinkron - hari itu dicoba lagi di putaran berikutnya.
 *
 * Mengembalikan jumlah sampel yang tersimpan di server.
 */
export async function backfillPastDays(args: {
  bandSession: BandSession;
  device: StoredDevice;
  accessToken: string;
  skipOffsets: number[];
  manualHeart: ManualHeartReading[];
  pressures: PressureReading[];
  utcOffsetMinutes: number;
}): Promise<number> {
  const { bandSession, device } = args;
  let samplesSaved = 0;
  try {
    const done = new Set(await loadBackfilledDays());
    const cache = await loadCachedDays();
    const offsets = Array.from({ length: HISTORY_DAYS - 1 }, (_, i) => HISTORY_DAYS - 1 - i)
      .filter((offset) => !args.skipOffsets.includes(offset) && !done.has(dateKeyOfOffset(offset)))
      .slice(0, DAYS_PER_RUN);

    for (const offset of offsets) {
      const dateKey = dateKeyOfOffset(offset);
      try {
        const cached = cache[dateKey]?.deviceId === device.id ? cache[dateKey] : undefined;
        let snapshot = cached?.snapshot;
        if (!cached || cached.fetchedAt < dayEndMs(dateKey)) {
          const fetched = await syncDay(bandSession, offset);
          snapshot = cached ? fullerSnapshot(cached.snapshot, fetched) : fetched;
          if (!isEmptySnapshot(snapshot)) {
            await saveCachedDay(dateKey, { snapshot, fetchedAt: Date.now(), deviceId: device.id });
          }
        }
        // Hari kosong tidak dikirim, dan ringkasan 0 langkah dibuang: keduanya bisa
        // menimpa data hari itu yang sudah ada di server.
        if (snapshot && !isEmptySnapshot(snapshot)) {
          const safe = snapshot.summary?.steps ? snapshot : { ...snapshot, summary: null };
          const payload = buildSyncPayload(withManualHeart(safe, args.manualHeart), device, args.pressures, args.utcOffsetMinutes);
          if (payload) samplesSaved += (await uploadDay(args.accessToken, payload)).samplesSaved;
        }
        done.add(dateKey);
      } catch (error) {
        console.log('[backfill] gagal', dateKey, error instanceof Error ? error.message : String(error));
      }
    }
    if (offsets.length > 0) await saveBackfilledDays(recentDateKeys().filter((key) => done.has(key)));
  } catch (error) {
    console.log('[backfill] dilewati', error instanceof Error ? error.message : String(error));
  }
  return samplesSaved;
}
