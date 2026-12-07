import AsyncStorage from '@react-native-async-storage/async-storage';

// Rekaman mentah cincin yang riwayatnya TERHAPUS setelah dibaca (Ring Tasbih
// R1 / protokol RW, lihat src/bands/rwring/history.ts). Satu kunci per
// perangkat, berisi JSON RingRecordStore. Disimpan di AsyncStorage (sandbox
// per-aplikasi, tidak terenkripsi) sama seperti cache hari (dayCache.ts).
//
// Berbeda dari dayCache: saveRingRecords MELAPORKAN kegagalan, karena
// pemanggilnya baru boleh menyuruh cincin menghapus riwayat bila simpanan ini
// benar-benar tertulis.

export const RING_RECORDS_PREFIX = 'orbitsehat_ringrecords_';

const storageKey = (deviceId: string) => `${RING_RECORDS_PREFIX}${deviceId}`;

/** JSON mentah (belum divalidasi), atau null bila belum ada/gagal dibaca. */
export async function loadRingRecords(deviceId: string): Promise<unknown> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(deviceId));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** true = tertulis; false = gagal (riwayat di cincin JANGAN dihapus). */
export async function saveRingRecords(deviceId: string, value: unknown): Promise<boolean> {
  try {
    await AsyncStorage.setItem(storageKey(deviceId), JSON.stringify(value));
    return true;
  } catch (error) {
    console.log('[ringRecords] gagal menyimpan', error instanceof Error ? error.message : String(error));
    return false;
  }
}

export function isRingRecordsKey(key: string): boolean {
  return key.startsWith(RING_RECORDS_PREFIX);
}
