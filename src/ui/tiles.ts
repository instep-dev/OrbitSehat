import type { DaySnapshot } from '../domain/DaySnapshot';
import type { LiveMeasurement, PressureEstimate } from './Dashboard';
import { clock, duration, pad, pointsOf, sleepSummary, summarize } from './metrics';
import {
  NO_DATA,
  heartScore,
  hrvScore,
  pressureScore,
  sleepScore,
  spo2Score,
  stressScore,
  type Score,
} from './scores';

/** Kartu parameter di halaman Sehat, urut seperti tampilannya. */
export type TileKey = 'sleep' | 'heart' | 'pressure' | 'spo2' | 'hrv' | 'stress';
export const TILE_ORDER: TileKey[] = ['sleep', 'heart', 'pressure', 'spo2', 'hrv', 'stress'];

/** Potongan teks angka: `small` = satuan (kurang dari setengah tinggi angka). */
export interface ValuePart {
  text: string;
  small?: boolean;
}

export interface TileContent {
  parts: ValuePart[];
  score: Score;
  note: string;
}

export interface TileInput {
  today: DaySnapshot | null;
  /** Hari-hari sebelum hari ini; pembanding HRV. */
  priorDays: DaySnapshot[];
  pressures: PressureEstimate[];
  sleepGoalHours: number;
  live: LiveMeasurement;
  liveBpm: number | null;
  liveValue: number | null;
}

const timeOf = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;
const NONE = '--';

function unitParts(value: string, unit: string): ValuePart[] {
  return [{ text: value }, ...(unit ? [{ text: unit, small: true }] : [])];
}

/** Isi satu kartu: angka + satuan, score berwarna, dan satu baris keterangan. */
export function tileContent(key: TileKey, input: TileInput): TileContent {
  if (key === 'sleep') {
    const sleep = sleepSummary(input.today);
    if (!sleep) return { parts: [{ text: NONE }], score: NO_DATA, note: 'Belum ada data tidur semalam' };
    const hours = Math.floor(sleep.totalMinutes / 60);
    const minutes = sleep.totalMinutes % 60;
    return {
      parts: [
        { text: String(hours) },
        { text: 'h', small: true },
        { text: ` ${pad(minutes)}` },
        { text: 'm', small: true },
      ],
      score: sleepScore(sleep.totalMinutes, input.sleepGoalHours),
      note: `${clock(sleep.night.startMinute)}–${clock(sleep.night.endMinute)} · Deep ${duration(sleep.stages.deep)}`,
    };
  }

  if (key === 'pressure') {
    if (input.live === 'pressure') {
      return { parts: unitParts(NONE, ' mmHg'), score: pressureScore(false), note: 'Mengukur... duduk tenang, tangan diam.' };
    }
    const latest = input.pressures[0];
    return {
      parts: unitParts(latest ? `${latest.systolic}/${latest.diastolic}` : '--/--', ' mmHg'),
      score: pressureScore(!!latest),
      note: latest ? `Non-diagnosis · pukul ${timeOf(latest.takenAt)}` : 'Non-diagnosis · ketuk untuk mengukur',
    };
  }

  const unit = { heart: ' bpm', spo2: '%', hrv: ' ms', stress: '' }[key];

  // Sedang mengukur: tampilkan hasil langsung, bukan ringkasan hari ini.
  if (input.live === key) {
    const value = key === 'heart' ? input.liveBpm : input.liveValue;
    return {
      parts: unitParts(value === null ? NONE : String(value), unit),
      score: NO_DATA,
      note: value === null ? 'Mengukur, tahan tangan diam...' : 'Sedang mengukur',
    };
  }

  const summary = summarize(pointsOf(key, input.today));
  if (!summary) {
    return { parts: unitParts(NONE, unit), score: NO_DATA, note: 'Belum ada data hari ini' };
  }
  const last = String(summary.last.value);
  const lastAt = clock(summary.last.minuteOfDay);

  if (key === 'stress') {
    return {
      parts: unitParts(last, ''),
      score: stressScore(summary.last.value),
      note: `Non-klinis · terakhir ${lastAt}`,
    };
  }
  const note = `Terakhir ${lastAt} · rata-rata ${summary.avg}`;
  if (key === 'heart') return { parts: unitParts(last, unit), score: heartScore(summary.avg), note };
  if (key === 'spo2') return { parts: unitParts(last, unit), score: spo2Score(summary.avg), note };

  const priorAvgs = input.priorDays
    .map((day) => summarize(pointsOf('hrv', day))?.avg)
    .filter((avg): avg is number => avg !== undefined);
  return { parts: unitParts(last, unit), score: hrvScore(summary.avg, priorAvgs), note };
}
