import AsyncStorage from '@react-native-async-storage/async-storage';

// Data yang TIDAK rahasia (bukan token), jadi cukup AsyncStorage biasa -
// dibaca dari layanan latar belakang tanpa bergantung pada state UI yang
// hanya ada selagi aplikasi terbuka. Token sesi tetap di expo-secure-store
// (lihat src/api/sessionStore.ts).
const DEVICE_KEY = 'orbitsehat_device';
const LAST_SYNCED_KEY = 'orbitsehat_last_synced_at';
const INTERVAL_KEY = 'orbitsehat_sync_interval_minutes';

const DEFAULT_INTERVAL_MINUTES = 60;

export interface StoredDevice {
  id: string;
  name: string;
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
    return { id: (parsed as StoredDevice).id, name: typeof name === 'string' ? name : '' };
  } catch {
    return null;
  }
}

export async function saveLastSyncedAt(date: Date): Promise<void> {
  await AsyncStorage.setItem(LAST_SYNCED_KEY, String(date.getTime()));
}

export async function loadLastSyncedAt(): Promise<Date | null> {
  try {
    const raw = await AsyncStorage.getItem(LAST_SYNCED_KEY);
    if (!raw) return null;
    const ms = Number(raw);
    return Number.isFinite(ms) ? new Date(ms) : null;
  } catch {
    return null;
  }
}

/** Jarak sinkron terakhir diketahui dari EpicSehat; dipakai layanan latar belakang sampai status berikutnya dibaca ulang. */
export async function saveSyncIntervalMinutes(minutes: number): Promise<void> {
  await AsyncStorage.setItem(INTERVAL_KEY, String(minutes));
}

export async function loadSyncIntervalMinutes(): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(INTERVAL_KEY);
    const minutes = Number(raw);
    return Number.isFinite(minutes) && minutes > 0 ? minutes : DEFAULT_INTERVAL_MINUTES;
  } catch {
    return DEFAULT_INTERVAL_MINUTES;
  }
}
