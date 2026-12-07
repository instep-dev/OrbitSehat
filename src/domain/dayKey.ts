/** Jumlah hari riwayat yang ditampilkan/disimpan (hari ini + 6 hari sebelumnya). */
export const HISTORY_DAYS = 7;

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Kunci tanggal lokal (YYYY-MM-DD) untuk `dayOffset` hari sebelum `now`
 * (0 = hari ini). Data hari disimpan berdasarkan tanggal, bukan selisih hari:
 * selisih hari berubah makna saat lewat tengah malam (kemarin jadi "hari ini"),
 * sedangkan tanggal tidak.
 */
export function dateKeyOfOffset(dayOffset: number, now: Date = new Date()): string {
  // Konstruktor (y, m, d - n) menangani pergantian bulan/tahun dan DST dengan benar.
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOffset);
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

/** Data berkunci tanggal (apa pun isinya), dipetakan ke kunci selisih hari (0 = hari ini) menurut `now` - bentuk yang dipakai komponen UI. */
export function daysByOffset<T>(
  store: Record<string, T>,
  now: Date = new Date(),
  count: number = HISTORY_DAYS,
): Record<number, T> {
  const result: Record<number, T> = {};
  for (let offset = 0; offset < count; offset += 1) {
    const snapshot = store[dateKeyOfOffset(offset, now)];
    if (snapshot) result[offset] = snapshot;
  }
  return result;
}

/** Kunci tanggal untuk seluruh rentang riwayat (hari ini dan hari-hari sebelumnya). */
export function recentDateKeys(now: Date = new Date(), count: number = HISTORY_DAYS): string[] {
  return Array.from({ length: count }, (_, offset) => dateKeyOfOffset(offset, now));
}

/** Buang hari yang lebih tua dari rentang riwayat; mengembalikan objek yang sama bila tidak ada yang dibuang. */
export function pruneDays<T>(
  store: Record<string, T>,
  now: Date = new Date(),
  count: number = HISTORY_DAYS,
): Record<string, T> {
  const keep = new Set(recentDateKeys(now, count));
  const keys = Object.keys(store);
  if (keys.every((key) => keep.has(key))) return store;
  return Object.fromEntries(keys.filter((key) => keep.has(key)).map((key) => [key, store[key]]));
}
