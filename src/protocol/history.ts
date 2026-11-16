import { buildBcFrame } from './bc';
import { buildFrame, isNoData, type Frame } from './frame';

// Perintah riwayat. Semua format di sini dicocokkan dengan paket nyata dari
// perangkat (2026-11-15; tidur 2026-11-16).

export const HistoryCmd = {
  HeartRate: 21,
  Stress: 55,
  Hrv: 57,
  Steps: 67,
  TodaySummary: 72,
} as const;

export const BcType = {
  Sleep: 0x27,
  Spo2: 0x2a,
} as const;

/** Titik data pada satu hari; waktu dinyatakan sebagai menit sejak tengah malam waktu lokal band. */
export interface DayPoint {
  minuteOfDay: number;
  value: number;
}

const bcd = (byte: number) => ((byte >> 4) & 15) * 10 + (byte & 15);
const u16le = (bytes: Uint8Array, at: number) => bytes[at] | (bytes[at + 1] << 8);
const u24be = (bytes: Uint8Array, at: number) => (bytes[at] << 16) | (bytes[at + 1] << 8) | bytes[at + 2];
const bySequence = (frames: Frame[]) => [...frames].sort((a, b) => a.bytes[1] - b.bytes[1]);

// ── Ringkasan hari ini (cmd 72) ──────────────────────────────────────────────

export interface TodaySummary {
  steps: number;
  caloriesKcal: number;
  distanceM: number;
}

export function todaySummaryRequest(): Uint8Array {
  return buildFrame(HistoryCmd.TodaySummary);
}

/** [1..3] langkah, [7..9] kalori dalam cal, [10..12] jarak dalam meter; semuanya 24-bit big-endian. */
export function parseTodaySummary(frame: Frame): TodaySummary | null {
  if (frame.cmd !== HistoryCmd.TodaySummary || frame.failed) return null;
  return {
    steps: u24be(frame.bytes, 1),
    caloriesKcal: u24be(frame.bytes, 7) / 1000,
    distanceM: u24be(frame.bytes, 10),
  };
}

// ── Langkah per slot (cmd 67) ────────────────────────────────────────────────

export interface StepSlot {
  /** Tanggal lokal band, YYYY-MM-DD. */
  date: string;
  minuteOfDay: number;
  steps: number;
  caloriesKcal: number;
  distanceM: number;
}

/** dayOffset 0 = hari ini, 1 = kemarin, dst. */
export function stepsRequest(dayOffset: number): Uint8Array {
  return buildFrame(HistoryCmd.Steps, [dayOffset, 0x0f, 0x00, 0x5f, 0x01]);
}

/**
 * Paket data: [1..3] tanggal BCD (yy mm dd), [4] indeks waktu dalam satuan 15 menit,
 * [7..8] kalori (satuan 10 cal), [9..10] langkah, [11..12] jarak (m); u16 little-endian.
 * Paket dengan [1] = f0 adalah header, [1] = ff berarti tidak ada data.
 * Band ini mengisi satu slot per jam walaupun indeksnya bersatuan 15 menit.
 */
export function parseSteps(frames: Frame[]): StepSlot[] {
  const slots: StepSlot[] = [];
  for (const frame of frames) {
    const b = frame.bytes;
    if (frame.cmd !== HistoryCmd.Steps || frame.failed || b[1] === 0xff || b[1] === 0xf0) continue;
    const pad = (n: number) => String(n).padStart(2, '0');
    slots.push({
      date: `20${pad(bcd(b[1]))}-${pad(bcd(b[2]))}-${pad(bcd(b[3]))}`,
      minuteOfDay: b[4] * 15,
      caloriesKcal: u16le(b, 7) / 100,
      steps: u16le(b, 9),
      distanceM: u16le(b, 11),
    });
  }
  return slots.sort((a, b) => a.date.localeCompare(b.date) || a.minuteOfDay - b.minuteOfDay);
}

// ── Riwayat detak jantung (cmd 21) ───────────────────────────────────────────

/**
 * Band mengindeks riwayat dengan tengah malam LOKAL yang dikodekan seolah-olah UTC,
 * jadi yang dikirim adalah detik epoch untuk "tanggal itu pukul 00:00 UTC".
 */
export function bandDayTimestamp(year: number, month: number, day: number): number {
  return Date.UTC(year, month - 1, day) / 1000;
}

export function heartRateHistoryRequest(dayTimestamp: number): Uint8Array {
  return buildFrame(HistoryCmd.HeartRate, [
    dayTimestamp & 0xff,
    (dayTimestamp >>> 8) & 0xff,
    (dayTimestamp >>> 16) & 0xff,
    (dayTimestamp >>> 24) & 0xff,
  ]);
}

/**
 * Paket 0: [2] jumlah paket, [3] interval menit. Paket 1: [2..5] gema cap waktu, lalu 9 nilai.
 * Paket berikutnya: 13 nilai. Nilai 0 berarti tidak ada pengukuran di slot itu.
 */
export function parseHeartRateHistory(frames: Frame[]): DayPoint[] {
  const mine = frames.filter((f) => f.cmd === HistoryCmd.HeartRate && !f.failed);
  if (mine.some(isNoData)) return [];
  let interval = 5;
  const values: number[] = [];
  for (const frame of bySequence(mine)) {
    const b = frame.bytes;
    if (b[1] === 0) interval = b[3] || 5;
    else if (b[1] === 1) values.push(...b.subarray(6, 15));
    else values.push(...b.subarray(2, 15));
  }
  return toPoints(values, interval);
}

// ── Riwayat stres (cmd 55) dan HRV (cmd 57) ──────────────────────────────────

export function slotHistoryRequest(cmd: number, dayOffset: number): Uint8Array {
  return buildFrame(cmd, [dayOffset]);
}

/**
 * Paket 0: [3] interval menit. Paket 1: [2] gema nomor hari, lalu 12 nilai.
 * Paket berikutnya: 13 nilai. Nilai 0 berarti tidak ada pengukuran.
 */
export function parseSlotHistory(cmd: number, frames: Frame[]): DayPoint[] {
  const mine = frames.filter((f) => f.cmd === cmd && !f.failed);
  if (mine.some(isNoData)) return [];
  let interval = 30;
  const values: number[] = [];
  for (const frame of bySequence(mine)) {
    const b = frame.bytes;
    if (b[1] === 0) interval = b[3] || 30;
    else if (b[1] === 1) values.push(...b.subarray(3, 15));
    else values.push(...b.subarray(2, 15));
  }
  return toPoints(values, interval);
}

function toPoints(values: number[], intervalMin: number): DayPoint[] {
  const points: DayPoint[] = [];
  values.forEach((value, index) => {
    const minuteOfDay = index * intervalMin;
    if (value !== 0 && minuteOfDay < 1440) points.push({ minuteOfDay, value });
  });
  return points;
}

// ── Riwayat SpO2 per jam (kanal data besar, tipe 0x2A) ───────────────────────

export interface Spo2Hour {
  /** 0 = hari ini, 1 = kemarin, dst. */
  dayOffset: number;
  hour: number;
  min: number;
  max: number;
}

export function spo2Request(dayOffset: number): Uint8Array {
  return buildBcFrame(BcType.Spo2, [-dayOffset & 0xff]);
}

/** Body berisi rekaman 49 byte per hari: 1 byte nomor hari + 24 pasang (min, max) per jam. */
export function parseSpo2(body: Uint8Array): Spo2Hour[] {
  const hours: Spo2Hour[] = [];
  for (let offset = 0; offset + 49 <= body.length; offset += 49) {
    const dayOffset = body[offset];
    for (let hour = 0; hour < 24; hour++) {
      const min = body[offset + 1 + 2 * hour];
      const max = body[offset + 2 + 2 * hour];
      if (max !== 0) hours.push({ dayOffset, hour, min, max });
    }
  }
  return hours;
}

// ── Riwayat tidur (kanal data besar, tipe 0x27) ──────────────────────────────

export type SleepStage = 'light' | 'deep' | 'rem' | 'awake';

const SLEEP_STAGES: Record<number, SleepStage> = { 2: 'light', 3: 'deep', 4: 'rem', 5: 'awake' };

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

/** Meminta semua malam yang masih tersimpan di perangkat. */
export function sleepRequest(): Uint8Array {
  return buildBcFrame(BcType.Sleep, [0xff, 0x01]);
}

/**
 * Body: [0] jumlah malam, lalu per malam:
 *   [0] nomor hari, [1] panjang sisa rekaman (byte), [2..3] menit mulai, [4..5] menit selesai (u16 LE),
 *   diikuti pasangan (kode tahap, menit). Jumlah menit semua pasangan sama dengan lama tidur.
 * Kode tahap: 2 ringan, 3 dalam, 4 REM, 5 terjaga. Pasangan berkode lain dilewati.
 */
export function parseSleep(body: Uint8Array): SleepNight[] {
  const nights: SleepNight[] = [];
  if (body.length < 1) return nights;
  let at = 1;
  for (let n = 0; n < body[0] && at + 2 <= body.length; n++) {
    const dayOffset = body[at];
    const length = body[at + 1];
    const end = at + 2 + length;
    if (length < 4 || end > body.length) break;
    const segments: SleepSegment[] = [];
    for (let i = at + 6; i + 2 <= end; i += 2) {
      const stage = SLEEP_STAGES[body[i]];
      if (stage && body[i + 1] > 0) segments.push({ stage, minutes: body[i + 1] });
    }
    nights.push({ dayOffset, startMinute: u16le(body, at + 2), endMinute: u16le(body, at + 4), segments });
    at = end;
  }
  return nights;
}

export function sleepStageMinutes(night: SleepNight): Record<SleepStage, number> {
  const totals: Record<SleepStage, number> = { light: 0, deep: 0, rem: 0, awake: 0 };
  for (const segment of night.segments) totals[segment.stage] += segment.minutes;
  return totals;
}