import type { DaySnapshot } from './DaySnapshot';

/** Satu hari yang tersimpan di cache, beserta kapan dan dari perangkat mana diambil. */
export interface CachedDay {
  snapshot: DaySnapshot;
  /** Waktu pengambilan dari perangkat (ms epoch). */
  fetchedAt: number;
  deviceId: string;
}

/**
 * Hari ini dan kemarin dianggap segar sebesar ini setelah diambil; lewat dari
 * itu diambil ulang. Perangkat masih bisa menambah data (langkah berjalan, tidur
 * yang baru dianalisis), jadi dua hari ini tidak pernah dianggap final.
 */
export const FRESH_MS = 5 * 60_000;

/** Hari tanpa satu pun data (mis. perangkat sudah membuang riwayat lamanya). */
export function isEmptySnapshot(snapshot: DaySnapshot): boolean {
  return (
    (snapshot.summary?.steps ?? 0) === 0 &&
    snapshot.steps.length === 0 &&
    snapshot.heartRate.length === 0 &&
    snapshot.stress.length === 0 &&
    snapshot.hrv.length === 0 &&
    snapshot.spo2.length === 0 &&
    !snapshot.sleep &&
    (snapshot.tasbih?.count ?? 0) === 0
  );
}

/** Awal hari SESUDAH `dateKey` (YYYY-MM-DD), waktu lokal, dalam ms epoch. */
export function dayEndMs(dateKey: string): number {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(year, month - 1, day + 1).getTime();
}

/**
 * Perlukah hari ini diambil dari perangkat?
 * - `force`, atau belum pernah diambil: ya.
 * - Hari ini/kemarin (offset 0-1): ya bila sudah lewat FRESH_MS.
 * - Hari lebih lama: tidak, kecuali terakhir diambil di hari yang sama dengan
 *   tanggalnya sendiri (data masih sebagian) - itu belum final.
 */
export function needsFetch(args: {
  dateKey: string;
  offset: number;
  cached: CachedDay | undefined;
  nowMs: number;
  force: boolean;
}): boolean {
  if (args.force || !args.cached) return true;
  if (args.offset <= 1) return args.nowMs - args.cached.fetchedAt > FRESH_MS;
  return args.cached.fetchedAt < dayEndMs(args.dateKey);
}

/**
 * Gabungan dua pembacaan hari yang sama: tiap seri diambil dari yang datanya lebih
 * banyak. Server mengganti data sehari per metrik, jadi pembacaan ulang yang hanya
 * berisi sisa (buffer perangkat pendek) tidak boleh menimpa data yang lebih lengkap.
 */
export function fullerSnapshot(a: DaySnapshot, b: DaySnapshot): DaySnapshot {
  const longer = <T>(x: T[], y: T[]) => (y.length >= x.length ? y : x);
  const sleepMinutes = (s: DaySnapshot) => s.sleep?.segments.reduce((sum, part) => sum + part.minutes, 0) ?? 0;
  return {
    ...b,
    summary: (b.summary?.steps ?? 0) >= (a.summary?.steps ?? 0) ? b.summary : a.summary,
    steps: longer(a.steps, b.steps),
    heartRate: longer(a.heartRate, b.heartRate),
    stress: longer(a.stress, b.stress),
    hrv: longer(a.hrv, b.hrv),
    spo2: longer(a.spo2, b.spo2),
    sleep: sleepMinutes(b) >= sleepMinutes(a) ? b.sleep : a.sleep,
  };
}

/**
 * Hasil ambil baru menggantikan yang lama - kecuali hasil baru kosong padahal
 * yang lama berisi dari perangkat yang sama (perangkat yang hanya menyimpan
 * beberapa hari tidak boleh menghapus riwayat yang sudah ada di cache). Waktu
 * ambilnya tetap diperbarui supaya hari itu tidak diambil berulang-ulang.
 */
export function mergeFetched(previous: CachedDay | undefined, next: CachedDay): CachedDay {
  if (
    previous &&
    previous.deviceId === next.deviceId &&
    isEmptySnapshot(next.snapshot) &&
    !isEmptySnapshot(previous.snapshot)
  ) {
    return { ...previous, fetchedAt: next.fetchedAt };
  }
  return next;
}
