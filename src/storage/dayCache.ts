import AsyncStorage from '@react-native-async-storage/async-storage';

import type { CachedDay } from '../domain/dayCacheRules';
import { recentDateKeys } from '../domain/dayKey';
import type { DaySnapshot } from '../domain/DaySnapshot';
import type { ManualHeartReading } from '../domain/manualHeart';
import { isRingRecordsKey } from './ringRecords';

// Cache data kesehatan perangkat selama 7 hari: satu kunci per tanggal, supaya
// menulis satu hari tidak perlu membaca-menulis ulang seluruh riwayat. Disimpan
// di AsyncStorage (sandbox per-aplikasi, TIDAK terenkripsi) - ukuran satu hari
// puluhan KB, terlalu besar untuk expo-secure-store. Disebut di Privacy Policy.
//
// Semua fungsi di sini TIDAK PERNAH melempar galat: cache hanyalah percepatan
// dan tampilan offline, kegagalannya tidak boleh menggagalkan sinkron.
const DAY_PREFIX = 'orbitsehat_daycache_';
const PRESSURES_KEY = 'orbitsehat_pressures';
const HEART_KEY = 'orbitsehat_manual_heart';

const dayStorageKey = (dateKey: string) => `${DAY_PREFIX}${dateKey}`;
const dateKeyOfStorageKey = (storageKey: string) => storageKey.slice(DAY_PREFIX.length);
const isDayKey = (storageKey: string) => storageKey.startsWith(DAY_PREFIX);

const isArray = (value: unknown) => Array.isArray(value);

/** Validasi bentuk data dari penyimpanan; null bila rusak/versi lama yang tidak cocok. */
export function parseCachedDay(raw: unknown): CachedDay | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const entry = raw as Partial<CachedDay>;
  const snapshot = entry.snapshot as Partial<DaySnapshot> | undefined;
  if (
    typeof entry.fetchedAt !== 'number' ||
    !Number.isFinite(entry.fetchedAt) ||
    typeof entry.deviceId !== 'string' ||
    !snapshot ||
    typeof snapshot.date !== 'string' ||
    !isArray(snapshot.steps) ||
    !isArray(snapshot.heartRate) ||
    !isArray(snapshot.stress) ||
    !isArray(snapshot.hrv) ||
    !isArray(snapshot.spo2)
  ) {
    return null;
  }
  return { snapshot: snapshot as DaySnapshot, fetchedAt: entry.fetchedAt, deviceId: entry.deviceId };
}

export async function saveCachedDay(dateKey: string, cached: CachedDay): Promise<void> {
  try {
    await AsyncStorage.setItem(dayStorageKey(dateKey), JSON.stringify(cached));
  } catch (error) {
    console.log('[dayCache] gagal menyimpan', dateKey, error instanceof Error ? error.message : String(error));
  }
}

/** Baca semua hari di cache yang masih dalam rentang 7 hari; yang lebih tua atau rusak ikut dihapus. */
export async function loadCachedDays(now: Date = new Date()): Promise<Record<string, CachedDay>> {
  const result: Record<string, CachedDay> = {};
  try {
    const keep = new Set(recentDateKeys(now));
    const storageKeys = (await AsyncStorage.getAllKeys()).filter(isDayKey);
    const stale: string[] = storageKeys.filter((key) => !keep.has(dateKeyOfStorageKey(key)));
    const wanted = storageKeys.filter((key) => keep.has(dateKeyOfStorageKey(key)));
    for (const [key, value] of await AsyncStorage.multiGet(wanted)) {
      let parsed: CachedDay | null = null;
      try {
        parsed = value ? parseCachedDay(JSON.parse(value)) : null;
      } catch {
        parsed = null;
      }
      if (parsed) result[dateKeyOfStorageKey(key)] = parsed;
      else stale.push(key);
    }
    if (stale.length > 0) await AsyncStorage.multiRemove(stale);
  } catch (error) {
    console.log('[dayCache] gagal membaca', error instanceof Error ? error.message : String(error));
  }
  return result;
}

export async function removeCachedDays(dateKeys: string[]): Promise<void> {
  if (dateKeys.length === 0) return;
  try {
    await AsyncStorage.multiRemove(dateKeys.map(dayStorageKey));
  } catch {
    // Sisa cache lama tidak berbahaya: ikut terbuang saat dimuat berikutnya.
  }
}

/** Perkiraan tekanan darah yang tersimpan; waktu dalam ms epoch supaya JSON-nya sederhana. */
export interface StoredPressure {
  systolic: number;
  diastolic: number;
  takenAt: number;
}

const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

export function parsePressures(raw: unknown, nowMs: number = Date.now()): StoredPressure[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is StoredPressure =>
        typeof item?.systolic === 'number' &&
        typeof item?.diastolic === 'number' &&
        typeof item?.takenAt === 'number' &&
        nowMs - item.takenAt <= RETENTION_MS,
    )
    .map((item) => ({ systolic: item.systolic, diastolic: item.diastolic, takenAt: item.takenAt }))
    .sort((a, b) => b.takenAt - a.takenAt);
}

export async function savePressures(pressures: StoredPressure[]): Promise<void> {
  try {
    await AsyncStorage.setItem(PRESSURES_KEY, JSON.stringify(parsePressures(pressures)));
  } catch (error) {
    console.log('[dayCache] gagal menyimpan tekanan darah', error instanceof Error ? error.message : String(error));
  }
}

/** Tambah satu hasil ke yang tersimpan: aplikasi dan sinkron latar sama-sama menulis, jadi tidak boleh menimpa. */
export async function appendPressure(reading: StoredPressure): Promise<void> {
  const stored = await loadPressures();
  await savePressures([reading, ...stored.filter((item) => item.takenAt !== reading.takenAt)]);
}

export async function loadPressures(nowMs: number = Date.now()): Promise<StoredPressure[]> {
  try {
    const raw = await AsyncStorage.getItem(PRESSURES_KEY);
    return raw ? parsePressures(JSON.parse(raw), nowMs) : [];
  } catch {
    return [];
  }
}

export function parseHeartReadings(raw: unknown, nowMs: number = Date.now()): ManualHeartReading[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is ManualHeartReading =>
        typeof item?.bpm === 'number' &&
        typeof item?.takenAt === 'number' &&
        typeof item?.deviceId === 'string' &&
        nowMs - item.takenAt <= RETENTION_MS,
    )
    .map((item) => ({ bpm: item.bpm, takenAt: item.takenAt, deviceId: item.deviceId }));
}

export async function saveHeartReadings(readings: ManualHeartReading[]): Promise<void> {
  try {
    await AsyncStorage.setItem(HEART_KEY, JSON.stringify(parseHeartReadings(readings)));
  } catch (error) {
    console.log('[dayCache] gagal menyimpan detak jantung', error instanceof Error ? error.message : String(error));
  }
}

export async function loadHeartReadings(nowMs: number = Date.now()): Promise<ManualHeartReading[]> {
  try {
    const raw = await AsyncStorage.getItem(HEART_KEY);
    return raw ? parseHeartReadings(JSON.parse(raw), nowMs) : [];
  } catch {
    return [];
  }
}

/**
 * Hapus SEMUA data perangkat yang tersimpan di ponsel: riwayat hari, rekaman
 * mentah cincin (src/storage/ringRecords.ts), perkiraan tekanan darah, dan hasil ukur detak jantung. Profil, target, perangkat yang dipasangkan, dan akun
 * EpicSehat TIDAK disentuh; data yang sudah terkirim ke EpicSehat tetap ada.
 */
export async function clearDeviceCache(): Promise<void> {
  try {
    const dayKeys = (await AsyncStorage.getAllKeys()).filter((key) => isDayKey(key) || isRingRecordsKey(key));
    await AsyncStorage.multiRemove([...dayKeys, PRESSURES_KEY, HEART_KEY]);
  } catch (error) {
    console.log('[dayCache] gagal menghapus', error instanceof Error ? error.message : String(error));
  }
}
