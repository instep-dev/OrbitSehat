import AsyncStorage from '@react-native-async-storage/async-storage';

import type { BandType } from '../bands/types';

// Data yang TIDAK rahasia (bukan token), jadi cukup AsyncStorage biasa -
// dibaca dari layanan latar belakang tanpa bergantung pada state UI yang
// hanya ada selagi aplikasi terbuka. Token sesi tetap di expo-secure-store
// (lihat src/api/sessionStore.ts).
const DEVICE_KEY = 'orbitsehat_device';

/** Tier metrik sinkron latar belakang - lihat SyncIntervals di api/client.ts. */
export type SyncTier = 'fast' | 'standard' | 'daily';

const LAST_SYNCED_KEYS: Record<SyncTier, string> = {
  fast: 'orbitsehat_last_synced_fast',
  standard: 'orbitsehat_last_synced_standard',
  daily: 'orbitsehat_last_synced_daily',
};
const INTERVAL_KEYS: Record<SyncTier, string> = {
  fast: 'orbitsehat_sync_interval_fast_minutes',
  standard: 'orbitsehat_sync_interval_standard_minutes',
  daily: 'orbitsehat_sync_interval_daily_minutes',
};
const DEFAULT_INTERVAL_MINUTES: Record<SyncTier, number> = { fast: 15, standard: 60, daily: 1440 };

export interface StoredDevice {
  id: string;
  name: string;
  bandType: BandType;
}

/** Perangkat yang terakhir berhasil tersambung; dipakai layanan latar belakang untuk menyambung ulang tanpa memindai. */
export async function saveDevice(device: StoredDevice | null): Promise<void> {
  if (!device) {
    await AsyncStorage.removeItem(DEVICE_KEY);
    return;
  }
  await AsyncStorage.setItem(DEVICE_KEY, JSON.stringify(device));
}

export async function loadDevice(): Promise<StoredDevice | null> {
  try {
    const raw = await AsyncStorage.getItem(DEVICE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof (parsed as StoredDevice)?.id !== 'string') return null;
    const name = (parsed as StoredDevice).name;
    const bandType = (parsed as StoredDevice).bandType;
    // Perangkat yang tersimpan sebelum dukungan band ganda tidak punya bandType - selalu AirFit saat itu.
    const knownType = bandType === 'airfit' || bandType === 'fitband-a' || bandType === 'veepoo' || bandType === 'ycbt' || bandType === 'rwring';
    return {
      id: (parsed as StoredDevice).id,
      name: typeof name === 'string' ? name : '',
      bandType: knownType ? bandType : 'airfit',
    };
  } catch {
    return null;
  }
}

const AUTO_MEASURE_DEFAULTS_KEY = 'orbitsehat_auto_measure_defaults_applied';

const BACKFILLED_KEY = 'orbitsehat_backfilled_days';

/** Tanggal lampau yang datanya sudah disusulkan penuh oleh sinkron latar (lihat background/backfill.ts). */
export async function loadBackfilledDays(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(BACKFILLED_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((key): key is string => typeof key === 'string') : [];
  } catch {
    return [];
  }
}

export async function saveBackfilledDays(dateKeys: string[]): Promise<void> {
  await AsyncStorage.setItem(BACKFILLED_KEY, JSON.stringify(dateKeys));
}

const PRESSURE_SLOT_KEY = 'orbitsehat_pressure_slot';

/** Rentang pengukuran tekanan darah terjadwal yang terakhir berhasil (lihat domain/scheduledPressure.ts). */
export async function loadPressureSlot(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(PRESSURE_SLOT_KEY);
  } catch {
    return null;
  }
}

export async function savePressureSlot(slot: string): Promise<void> {
  await AsyncStorage.setItem(PRESSURE_SLOT_KEY, slot);
}

async function loadAutoMeasureDefaultsApplied(): Promise<string[]> {
  const raw = await AsyncStorage.getItem(AUTO_MEASURE_DEFAULTS_KEY);
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
}

/**
 * Apakah pengukuran otomatis bawaan (HRV, stres, SpO2) sudah pernah dinyalakan
 * untuk perangkat ini. Hanya sekali per perangkat supaya pilihan pengguna yang
 * mematikannya (di aplikasi ini atau di G Band) tidak ditimpa lagi. Bila
 * penyimpanan gagal dibaca dianggap SUDAH - lebih aman tidak mengubah band.
 */
export async function hasAppliedAutoMeasureDefaults(deviceId: string): Promise<boolean> {
  try {
    return (await loadAutoMeasureDefaultsApplied()).includes(deviceId);
  } catch {
    return true;
  }
}

export async function markAutoMeasureDefaultsApplied(deviceId: string): Promise<void> {
  try {
    const applied = await loadAutoMeasureDefaultsApplied();
    if (!applied.includes(deviceId)) {
      await AsyncStorage.setItem(AUTO_MEASURE_DEFAULTS_KEY, JSON.stringify([...applied, deviceId]));
    }
  } catch {
    // Gagal menyimpan penanda hanya berarti bawaan diterapkan lagi di sambungan berikutnya; tidak fatal.
  }
}

export async function saveLastSyncedAt(tier: SyncTier, date: Date): Promise<void> {
  await AsyncStorage.setItem(LAST_SYNCED_KEYS[tier], String(date.getTime()));
}

export async function loadLastSyncedAt(tier: SyncTier): Promise<Date | null> {
  try {
    const raw = await AsyncStorage.getItem(LAST_SYNCED_KEYS[tier]);
    if (!raw) return null;
    const ms = Number(raw);
    return Number.isFinite(ms) ? new Date(ms) : null;
  } catch {
    return null;
  }
}

/** Jarak sinkron terakhir diketahui dari EpicSehat per tier; dipakai layanan latar belakang sampai status berikutnya dibaca ulang. */
export async function saveSyncIntervalMinutes(tier: SyncTier, minutes: number): Promise<void> {
  await AsyncStorage.setItem(INTERVAL_KEYS[tier], String(minutes));
}

export async function loadSyncIntervalMinutes(tier: SyncTier): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(INTERVAL_KEYS[tier]);
    const minutes = Number(raw);
    return Number.isFinite(minutes) && minutes > 0 ? minutes : DEFAULT_INTERVAL_MINUTES[tier];
  } catch {
    return DEFAULT_INTERVAL_MINUTES[tier];
  }
}
