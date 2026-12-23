import type { DaySnapshot } from './DaySnapshot';
import { dateKeyOfOffset } from './dayKey';

/** Hasil "Ukur sekarang" detak jantung. Perangkat tidak menyimpannya, jadi disimpan aplikasi. */
export interface ManualHeartReading {
  bpm: number;
  /** ms epoch */
  takenAt: number;
  deviceId: string;
}

/** Bacaan paling sedikit supaya sebuah pengukuran layak disimpan. */
export const MIN_HEART_SAMPLES = 3;

/** Nilai tengah bacaan selama satu pengukuran (lonjakan sesaat tidak ikut); null bila bacaan terlalu sedikit. */
export function medianBpm(samples: number[]): number | null {
  if (samples.length < MIN_HEART_SAMPLES) return null;
  const sorted = [...samples].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

/**
 * Gabungkan hasil ukur manual hari itu ke detak jantung rekaman perangkat,
 * urut waktu. Pada menit yang sama, hasil manual yang dipakai. Harus dipakai
 * di SETIAP pengiriman ke EpicSehat: server mengganti seluruh detak jantung
 * hari itu dengan isi kiriman.
 */
export function withManualHeart(snapshot: DaySnapshot, readings: ManualHeartReading[]): DaySnapshot {
  const manual = readings
    .filter((r) => dateKeyOfOffset(0, new Date(r.takenAt)) === snapshot.date)
    .sort((a, b) => a.takenAt - b.takenAt);
  if (manual.length === 0) return snapshot;
  const byMinute = new Map(snapshot.heartRate.map((p) => [p.minuteOfDay, p.value]));
  for (const reading of manual) {
    const at = new Date(reading.takenAt);
    byMinute.set(at.getHours() * 60 + at.getMinutes(), reading.bpm);
  }
  return {
    ...snapshot,
    heartRate: [...byMinute].sort(([a], [b]) => a - b).map(([minuteOfDay, value]) => ({ minuteOfDay, value })),
  };
}
