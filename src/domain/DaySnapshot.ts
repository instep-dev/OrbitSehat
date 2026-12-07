// Bentuk data yang netral dari jenis band mana pun. Setiap adapter band (lihat
// src/bands/) wajib menghasilkan tipe-tipe ini dari protokolnya sendiri, supaya
// src/sync/payload.ts dan seluruh UI tidak perlu tahu band apa yang terpasang.

/** Titik data pada satu hari; waktu dinyatakan sebagai menit sejak tengah malam waktu lokal band. */
export interface DayPoint {
  minuteOfDay: number;
  value: number;
}

export interface TodaySummary {
  steps: number;
  caloriesKcal: number;
  distanceM: number;
}

export interface StepSlot {
  /** Tanggal lokal band, YYYY-MM-DD. */
  date: string;
  minuteOfDay: number;
  steps: number;
  caloriesKcal: number;
  distanceM: number;
}

export interface Spo2Hour {
  /** 0 = hari ini, 1 = kemarin, dst. */
  dayOffset: number;
  hour: number;
  min: number;
  max: number;
}

export type SleepStage = 'light' | 'deep' | 'rem' | 'awake';

export interface SleepSegment {
  stage: SleepStage;
  minutes: number;
}

export interface SleepNight {
  /** Hari bangun: 0 = tidur yang berakhir hari ini, 1 = kemarin, dst. */
  dayOffset: number;
  /** Menit sejak tengah malam. Bila lebih besar dari endMinute, tidur dimulai sebelum tengah malam. */
  startMinute: number;
  endMinute: number;
  /** Urut waktu dari mulai tidur sampai bangun. */
  segments: SleepSegment[];
}

export function sleepStageMinutes(night: SleepNight): Record<SleepStage, number> {
  const totals: Record<SleepStage, number> = { light: 0, deep: 0, rem: 0, awake: 0 };
  for (const segment of night.segments) totals[segment.stage] += segment.minutes;
  return totals;
}

/** Hitungan tasbih harian dari cincin tasbih (mis. Ring Tasbih R1). */
export interface TasbihDay {
  /** Total hitungan hari ini (penghitung cincin kumulatif, direset tiap hari). */
  count: number;
  /** Penghitung kumulatif per waktu rekam (cincin mencatat tiap akhir jam). */
  hourly: DayPoint[];
}

/** Semua data riwayat perangkat untuk satu hari kalender (waktu lokal). */
export interface DaySnapshot {
  /** YYYY-MM-DD */
  date: string;
  /** Hanya tersedia untuk hari ini. */
  summary: TodaySummary | null;
  steps: StepSlot[];
  heartRate: DayPoint[];
  /** Skor stres buatan perangkat; bukan ukuran klinis. */
  stress: DayPoint[];
  hrv: DayPoint[];
  spo2: Spo2Hour[];
  /** Tidur yang berakhir pada hari ini (bisa dimulai malam sebelumnya). */
  sleep: SleepNight | null;
  /** Hanya perangkat dengan penghitung tasbih; tidak ada/null untuk perangkat lain. */
  tasbih?: TasbihDay | null;
}
