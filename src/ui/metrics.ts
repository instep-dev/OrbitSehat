import type MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ComponentProps } from 'react';

import { sleepStageMinutes, type DayPoint, type SleepStage } from '../domain/DaySnapshot';
import type { DaySnapshot } from '../sync/syncDay';
import { tones, type Tone } from './theme';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

export type MetricKey = 'activity' | 'heart' | 'spo2' | 'hrv' | 'stress' | 'pressure' | 'sleep';

export const STEP_GOAL = 8000;

export interface MetricInfo {
  key: MetricKey;
  title: string;
  icon: IconName;
  tone: Tone;
  unit: string;
  /** Label nilai harian pada diagram perbandingan; null bila perangkat tidak menyimpan riwayatnya. */
  dailyLabel: string | null;
}

export const METRICS: Record<MetricKey, MetricInfo> = {
  activity: { key: 'activity', title: 'Tingkat Aktif', icon: 'shoe-print', tone: tones.activity, unit: 'langkah', dailyLabel: 'Total langkah' },
  heart: { key: 'heart', title: 'Detak jantung', icon: 'heart-pulse', tone: tones.heart, unit: 'bpm', dailyLabel: 'Rata-rata bpm' },
  spo2: { key: 'spo2', title: 'Oksigen darah (SpO2)', icon: 'water-percent', tone: tones.spo2, unit: '%', dailyLabel: 'Rata-rata %' },
  hrv: { key: 'hrv', title: 'Variabilitas detak jantung (HRV)', icon: 'pulse', tone: tones.hrv, unit: 'ms', dailyLabel: 'Rata-rata ms' },
  stress: { key: 'stress', title: 'Tingkat Stres', icon: 'meditation', tone: tones.stress, unit: '', dailyLabel: 'Rata-rata skor' },
  pressure: { key: 'pressure', title: 'Tekanan darah', icon: 'gauge', tone: tones.pressure, unit: 'mmHg', dailyLabel: null },
  sleep: { key: 'sleep', title: 'Pola Tidur', icon: 'sleep', tone: tones.sleep, unit: 'jam', dailyLabel: 'Jam tidur' },
};

export const HOME_ORDER: MetricKey[] = ['activity', 'heart', 'spo2', 'hrv', 'stress', 'pressure', 'sleep'];

export const pad = (n: number) => String(n).padStart(2, '0');
export const clock = (minuteOfDay: number) => `${pad(Math.floor(minuteOfDay / 60))}:${pad(minuteOfDay % 60)}`;

export interface Summary {
  min: number;
  max: number;
  avg: number;
  last: DayPoint;
}

export function summarize(points: DayPoint[]): Summary | null {
  if (points.length === 0) return null;
  const values = points.map((p) => p.value);
  return {
    min: Math.min(...values),
    max: Math.max(...values),
    avg: Math.round(values.reduce((sum, v) => sum + v, 0) / values.length),
    last: points[points.length - 1],
  };
}

export function stepTotals(snapshot: DaySnapshot | null) {
  const slots = snapshot?.steps ?? [];
  return {
    steps: snapshot?.summary?.steps ?? slots.reduce((sum, s) => sum + s.steps, 0),
    distanceM: snapshot?.summary?.distanceM ?? slots.reduce((sum, s) => sum + s.distanceM, 0),
    caloriesKcal: snapshot?.summary?.caloriesKcal ?? slots.reduce((sum, s) => sum + s.caloriesKcal, 0),
  };
}

/** SpO2 per jam sebagai titik (nilai tertinggi jam itu), agar bisa diringkas seperti metrik lain. */
export function spo2Points(snapshot: DaySnapshot | null): DayPoint[] {
  return (snapshot?.spo2 ?? []).map((hour) => ({ minuteOfDay: hour.hour * 60, value: hour.max }));
}

export function pointsOf(key: MetricKey, snapshot: DaySnapshot | null): DayPoint[] {
  switch (key) {
    case 'heart':
      return snapshot?.heartRate ?? [];
    case 'spo2':
      return spo2Points(snapshot);
    case 'hrv':
      return snapshot?.hrv ?? [];
    case 'stress':
      return snapshot?.stress ?? [];
    default:
      return [];
  }
}

/** Satu angka per hari untuk diagram perbandingan; null bila hari itu tidak ada data. */
export function dailyValue(key: MetricKey, snapshot: DaySnapshot | null): number | null {
  if (!snapshot) return null;
  if (key === 'sleep') {
    const sleep = sleepSummary(snapshot);
    return sleep ? Math.round((sleep.totalMinutes / 60) * 10) / 10 : null;
  }
  if (key === 'activity') {
    const { steps } = stepTotals(snapshot);
    return steps > 0 ? steps : null;
  }
  return summarize(pointsOf(key, snapshot))?.avg ?? null;
}

/** Rata-rata per slot waktu sepanjang hari, untuk grafik batang. */
export function buckets(points: DayPoint[], bucketMinutes: number): (number | null)[] {
  const count = 1440 / bucketMinutes;
  const sums = new Array<number>(count).fill(0);
  const sizes = new Array<number>(count).fill(0);
  for (const point of points) {
    const index = Math.min(count - 1, Math.floor(point.minuteOfDay / bucketMinutes));
    sums[index] += point.value;
    sizes[index] += 1;
  }
  return sums.map((sum, index) => (sizes[index] === 0 ? null : sum / sizes[index]));
}

export const SLEEP_STAGE_ORDER: SleepStage[] = ['deep', 'light', 'rem', 'awake'];

export const SLEEP_STAGE_LABEL: Record<SleepStage, string> = {
  deep: 'Deep Sleep',
  light: 'Light Sleep',
  rem: 'REM',
  awake: 'Terjaga',
};

export const SLEEP_STAGE_COLOR: Record<SleepStage, string> = {
  deep: '#27348b',
  light: '#7c8cf0',
  rem: '#b48cf2',
  awake: '#f2b84b',
};

/** Ringkasan tidur satu hari; null bila perangkat tidak punya data tidur untuk hari itu. */
export function sleepSummary(snapshot: DaySnapshot | null) {
  const night = snapshot?.sleep;
  if (!night || night.segments.length === 0) return null;
  const stages = sleepStageMinutes(night);
  return {
    night,
    stages,
    /**
     * Total tidur dari mulai sampai bangun, termasuk waktu terjaga di tengah
     * malam. Sama dengan "Total sleep time" di QWatch Pro, yang juga menghitung
     * persentase tiap tahap terhadap angka ini.
     */
    totalMinutes: stages.light + stages.deep + stages.rem + stages.awake,
  };
}

/** 249 menjadi "4h 09m". */
export function duration(minutes: number): string {
  return `${Math.floor(minutes / 60)}h ${pad(minutes % 60)}m`;
}

// Rentang umum skor stres pada perangkat sejenis; hanya label, bukan penilaian klinis.
export function stressLevel(score: number): string {
  if (score < 30) return 'Rileks';
  if (score < 60) return 'Normal';
  if (score < 80) return 'Sedang';
  return 'Tinggi';
}

const WEEKDAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function dateOfOffset(dayOffset: number): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOffset);
}

export function weekdayName(dayOffset: number): string {
  return WEEKDAYS[dateOfOffset(dayOffset).getDay()];
}

export function dayLabel(dayOffset: number): string {
  if (dayOffset === 0) return 'Hari ini';
  if (dayOffset === 1) return 'Kemarin';
  const day = dateOfOffset(dayOffset);
  return `${WEEKDAYS[day.getDay()]} ${day.getDate()}`;
}

export function longDate(date: Date): string {
  return `${WEEKDAYS[date.getDay()]}, ${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}
