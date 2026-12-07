import { stressLevel } from './metrics';

// "Score" per parameter pada kartu Sehat. Ini referensi non-diagnosis, bukan
// penilaian klinis: label sengaja lunak (Baik / Perhatian / Perlu perhatian) dan
// ambangnya hanya usulan umum. Semua ambang ada di file ini supaya mudah diubah
// (idealnya setelah ditinjau tim medis EpicSehat).

export type ScoreTone = 'good' | 'attention' | 'alert' | 'neutral';

export interface Score {
  label: string;
  tone: ScoreTone;
}

export const SCORE_COLORS: Record<ScoreTone, string> = {
  good: '#1f9d55',
  attention: '#c77700',
  alert: '#c62828',
  neutral: '#5b6b82',
};

const GOOD: Score = { label: 'Baik', tone: 'good' };
const ATTENTION: Score = { label: 'Perhatian', tone: 'attention' };
const ALERT: Score = { label: 'Perlu perhatian', tone: 'alert' };
export const NO_DATA: Score = { label: 'Belum ada data', tone: 'neutral' };

/** Rata-rata detak jantung hari ini (bukan bacaan terakhir, supaya lonjakan karena olahraga tidak menyesatkan). */
export function heartScore(avgBpm: number | null): Score {
  if (avgBpm === null) return NO_DATA;
  if (avgBpm >= 60 && avgBpm <= 100) return GOOD;
  if ((avgBpm >= 50 && avgBpm < 60) || (avgBpm > 100 && avgBpm <= 110)) return ATTENTION;
  return ALERT;
}

export function spo2Score(avgPercent: number | null): Score {
  if (avgPercent === null) return NO_DATA;
  if (avgPercent >= 95) return GOOD;
  if (avgPercent >= 92) return ATTENTION;
  return ALERT;
}

/** Durasi tidur terhadap target tidur pengguna. */
export function sleepScore(totalMinutes: number | null, goalHours: number): Score {
  if (totalMinutes === null) return NO_DATA;
  const ratio = totalMinutes / (goalHours * 60);
  if (ratio >= 1) return GOOD;
  if (ratio >= 0.75) return ATTENTION;
  return ALERT;
}

/** Jumlah hari sebelumnya yang dibutuhkan sebagai pembanding HRV. */
export const HRV_MIN_BASELINE_DAYS = 2;

/**
 * HRV sangat berbeda antar orang dan usia, jadi dibandingkan dengan rata-rata
 * pengguna sendiri pada hari-hari sebelumnya, bukan dengan angka mutlak.
 */
export function hrvScore(todayAvg: number | null, priorAvgs: number[]): Score {
  if (todayAvg === null) return NO_DATA;
  if (priorAvgs.length < HRV_MIN_BASELINE_DAYS) return { label: 'Belum cukup data', tone: 'neutral' };
  const baseline = priorAvgs.reduce((sum, value) => sum + value, 0) / priorAvgs.length;
  if (todayAvg >= baseline * 0.9) return GOOD;
  if (todayAvg >= baseline * 0.7) return ATTENTION;
  return ALERT;
}

/** Label mengikuti stressLevel() yang sudah ada; hanya warnanya yang ditentukan di sini. */
export function stressScore(value: number | null): Score {
  if (value === null) return NO_DATA;
  const tone: ScoreTone = value < 60 ? 'good' : value < 80 ? 'attention' : 'alert';
  return { label: stressLevel(value), tone };
}

/** Tekanan darah hanya perkiraan non-diagnosis: tanpa penilaian dan tanpa warna peringatan. */
export function pressureScore(hasReading: boolean): Score {
  return hasReading ? { label: 'Perkiraan', tone: 'neutral' } : NO_DATA;
}
