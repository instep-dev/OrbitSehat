import type { DayPoint, DaySnapshot, SleepNight, SleepSegment, SleepStage, Spo2Hour, StepSlot } from '../../domain/DaySnapshot';
import { Group, buildFrame } from './frame';

// Riwayat kesehatan YCBT (grup 05). Alurnya per jenis data, berurutan:
//   app   -> 05 <query>                         (payload kosong = "semua yang tersimpan")
//   cincin-> 05 <query> [jumlah u16][paket u32][byte u32]   (payload <= 9 byte = kosong)
//   cincin-> 05 <data>  ... xN                  (payload DISAMBUNG jadi satu buffer)
//   cincin-> 05 80 [paket u16][byte u16][crc u16]           (CRC atas buffer gabungan)
//   app   -> 05 80 00   (WAJIB; 04 bila CRC beda - tanpa ACK cincin tidak melayani query berikutnya)
// Cincin mengirim SEMUA rekaman yang tersimpan, bukan per hari - penyaringan
// per tanggal dilakukan di buildDay().
//
// JANGAN PERNAH kirim 05 40..05 4E: itu perintah HAPUS riwayat di cincin.
//
// STATUS 2026-12-03: alur query/header teramati nyata (cincin baru, semua
// jenis menjawab "kosong" `00 00`; SpO2 tidak menjawab sama sekali). Layout
// rekaman di bawah dari SDK (DataUnpack.unpackHealthData) - BELUM dicocokkan
// ke byte nyata. Cocokkan ulang dengan tools/probe_ycring.py setelah cincin
// dipakai seharian/semalam sebelum mempercayai angkanya.

export interface HistoryType {
  name: 'sport' | 'sleep' | 'heart' | 'all' | 'spo2';
  query: number;
  data: number;
}

/** Urutan penting: sport sebelum all (lihat buildDay). */
export const HISTORY_TYPES: HistoryType[] = [
  { name: 'sport', query: 0x02, data: 0x11 },
  { name: 'sleep', query: 0x04, data: 0x13 },
  { name: 'heart', query: 0x06, data: 0x15 },
  { name: 'all', query: 0x09, data: 0x18 },
  { name: 'spo2', query: 0x1a, data: 0x22 },
];

export const HEALTH_TERMINAL = 0x80;

export function historyQuery(query: number): Uint8Array {
  return buildFrame(Group.Health, query);
}

export function historyAck(crcOk: boolean): Uint8Array {
  return buildFrame(Group.Health, HEALTH_TERMINAL, [crcOk ? 0x00 : 0x04]);
}

export interface HistoryHeader {
  records: number;
  packets: number;
  bytes: number;
}

/** null = tidak ada rekaman tersimpan (teramati nyata: payload `00 00`). */
export function parseHistoryHeader(payload: Uint8Array): HistoryHeader | null {
  if (payload.length <= 9) return null;
  const u32 = (o: number) => (payload[o] | (payload[o + 1] << 8) | (payload[o + 2] << 16) | (payload[o + 3] << 24)) >>> 0;
  return { records: payload[0] | (payload[1] << 8), packets: u32(2), bytes: u32(6) };
}

/** CRC buffer gabungan dari blok terminal `05 80`. */
export function terminalCrc(payload: Uint8Array): number | null {
  return payload.length >= 6 ? payload[4] | (payload[5] << 8) : null;
}

/** Buffer gabungan per jenis; jenis yang tidak didukung/kosong = array kosong. */
export type RingHistory = Partial<Record<HistoryType['name'], Uint8Array>>;

/** Stempel waktu cincin: detik sejak 2000-01-01 pada jam LOKAL cincin (tanpa zona waktu). */
export interface RingTime {
  date: string;
  minuteOfDay: number;
}

export function ringTime(bytes: Uint8Array, offset: number): RingTime {
  const seconds =
    (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
  // Dihitung di "UTC" hanya sebagai kalkulator kalender: komponen yang keluar
  // adalah jam dinding lokal cincin apa adanya, tanpa geser zona waktu.
  const d = new Date(Date.UTC(2000, 0, 1) + seconds * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    minuteOfDay: d.getUTCHours() * 60 + d.getUTCMinutes(),
  };
}

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);

function records(buffer: Uint8Array | undefined, size: number): Uint8Array[] {
  const out: Uint8Array[] = [];
  if (!buffer) return out;
  for (let i = 0; i + size <= buffer.length; i += size) out.push(buffer.subarray(i, i + size));
  return out;
}

export interface SportRecord {
  start: RingTime;
  end: RingTime;
  steps: number;
  distanceM: number;
  caloriesKcal: number;
}

/** Sport, 14 byte: [0] mulai, [4] selesai, [8] langkah u16, [10] jarak u16 (meter?), [12] kalori u16. */
export function parseSportRecords(buffer?: Uint8Array): SportRecord[] {
  return records(buffer, 14).map((r) => ({
    start: ringTime(r, 0),
    end: ringTime(r, 4),
    steps: u16(r, 8),
    distanceM: u16(r, 10),
    caloriesKcal: u16(r, 12),
  }));
}

/** Detak jantung, 6 byte: [0] waktu, [4] mode, [5] bpm (0 = cincin tidak dipakai). */
export function parseHeartRecords(buffer?: Uint8Array): { time: RingTime; bpm: number }[] {
  return records(buffer, 6)
    .map((r) => ({ time: ringTime(r, 0), bpm: r[5] }))
    .filter((r) => r.bpm >= 30 && r.bpm <= 220);
}

/** SpO2, 6 byte: [0] waktu, [4] tipe (otomatis/manual), [5] persen. */
export function parseSpo2Records(buffer?: Uint8Array): { time: RingTime; value: number }[] {
  return records(buffer, 6)
    .map((r) => ({ time: ringTime(r, 0), value: r[5] }))
    .filter((r) => r.value >= 70 && r.value <= 100);
}

/**
 * "All", 20 byte: [0] waktu, [4] langkah u16 = penghitung KUMULATIF harian,
 * [6] HR, [7]/[8] tensi, [9] SpO2, [10] napas, [11] HRV, [13..14] suhu, ...
 * Hanya langkah dan SpO2 yang dipakai (HR sudah ada di riwayat HR; HRV/suhu
 * tidak didukung cincin ini).
 */
export function parseAllRecords(buffer?: Uint8Array): { time: RingTime; steps: number; spo2: number }[] {
  return records(buffer, 20).map((r) => ({ time: ringTime(r, 0), steps: u16(r, 4), spo2: r[9] }));
}

export interface SleepSession {
  start: RingTime;
  end: RingTime;
  segments: { stage: SleepStage; start: RingTime; seconds: number }[];
}

const SLEEP_STAGE: Record<number, SleepStage> = { 1: 'deep', 2: 'light', 3: 'rem', 4: 'awake' };

/**
 * Tidur: sesi berurutan, tiap sesi header 20 byte ([2..3] panjang sesi
 * TERMASUK header, [4] mulai, [8] selesai) lalu segmen 8 byte: [0] tag
 * (tahap = tag & 0x0F: 1 nyenyak, 2 ringan, 3 REM, 4 bangun, 5 tidur siang),
 * [1] mulai, [5..7] durasi detik u24. Tag tak dikenal dilewati, bukan akhir.
 */
export function parseSleepSessions(buffer?: Uint8Array): SleepSession[] {
  const sessions: SleepSession[] = [];
  if (!buffer) return sessions;
  let i = 0;
  while (i + 20 <= buffer.length) {
    const length = u16(buffer, i + 2);
    if (length < 20) break;
    const end = Math.min(i + length, buffer.length);
    const segments: SleepSession['segments'] = [];
    for (let j = i + 20; j + 8 <= end; j += 8) {
      const stage = SLEEP_STAGE[buffer[j] & 0x0f];
      const seconds = buffer[j + 5] | (buffer[j + 6] << 8) | (buffer[j + 7] << 16);
      if (stage && seconds > 0) segments.push({ stage, start: ringTime(buffer, j + 1), seconds });
    }
    sessions.push({ start: ringTime(buffer, i + 4), end: ringTime(buffer, i + 8), segments });
    i += length;
  }
  return sessions;
}

function sleepForDay(sessions: SleepSession[], date: string, dayOffset: number): SleepNight | null {
  // Sesi dimiliki hari ia BERAKHIR (sama dengan band lain); sesi tanpa segmen diabaikan.
  const mine = sessions.filter((s) => s.end.date === date && s.segments.length > 0);
  if (mine.length === 0) return null;
  const segments: SleepSegment[] = [];
  for (const session of mine) {
    for (const segment of session.segments) {
      const minutes = Math.round(segment.seconds / 60);
      if (minutes > 0) segments.push({ stage: segment.stage, minutes });
    }
  }
  return {
    dayOffset,
    startMinute: mine[0].start.minuteOfDay,
    endMinute: mine[mine.length - 1].end.minuteOfDay,
    segments,
  };
}

function dateOf(now: Date, dayOffset: number): string {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOffset);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

/** Ubah seluruh riwayat cincin menjadi snapshot satu hari kalender lokal. */
export function buildDay(history: RingHistory, dayOffset: number, now: Date): DaySnapshot {
  const date = dateOf(now, dayOffset);

  // Sport = ember interval (mulai -> selesai), dijumlah. "All" membawa penghitung
  // kumulatif harian; maksimumnya dipakai bila lebih besar dari jumlah ember
  // (ember bisa hanya mencakup sebagian hari).
  const steps: StepSlot[] = parseSportRecords(history.sport)
    .filter((r) => r.start.date === date)
    .map((r) => ({ date, minuteOfDay: r.start.minuteOfDay, steps: r.steps, caloriesKcal: r.caloriesKcal, distanceM: r.distanceM }))
    .sort((a, b) => a.minuteOfDay - b.minuteOfDay);
  const allRecords = parseAllRecords(history.all).filter((r) => r.time.date === date);
  const counter = allRecords.reduce((max, r) => Math.max(max, r.steps), 0);
  const bucketSteps = steps.reduce((sum, s) => sum + s.steps, 0);
  const summary =
    steps.length > 0 || counter > 0
      ? {
          steps: Math.max(bucketSteps, counter),
          caloriesKcal: steps.reduce((sum, s) => sum + s.caloriesKcal, 0),
          distanceM: steps.reduce((sum, s) => sum + s.distanceM, 0),
        }
      : null;

  // Satu titik per menit; rekaman ganda (riwayat dikirim ulang utuh tiap sinkron) ditimpa.
  const heartByMinute = new Map<number, number>();
  for (const r of parseHeartRecords(history.heart)) {
    if (r.time.date === date) heartByMinute.set(r.time.minuteOfDay, r.bpm);
  }
  const heartRate: DayPoint[] = [...heartByMinute]
    .map(([minuteOfDay, value]) => ({ minuteOfDay, value }))
    .sort((a, b) => a.minuteOfDay - b.minuteOfDay);

  const spo2ByHour = new Map<number, { min: number; max: number }>();
  const addSpo2 = (time: RingTime, value: number) => {
    if (time.date !== date || value < 70 || value > 100) return;
    const hour = Math.floor(time.minuteOfDay / 60);
    const current = spo2ByHour.get(hour);
    spo2ByHour.set(hour, current ? { min: Math.min(current.min, value), max: Math.max(current.max, value) } : { min: value, max: value });
  };
  for (const r of parseSpo2Records(history.spo2)) addSpo2(r.time, r.value);
  for (const r of allRecords) addSpo2(r.time, r.spo2);
  const spo2: Spo2Hour[] = [...spo2ByHour]
    .map(([hour, range]) => ({ dayOffset, hour, ...range }))
    .sort((a, b) => a.hour - b.hour);

  return {
    date,
    summary,
    steps,
    heartRate,
    // Cincin ini tidak punya sensor HRV/stres (bitmap 02 01 + `fc` untuk 05 33).
    stress: [],
    hrv: [],
    spo2,
    sleep: sleepForDay(parseSleepSessions(history.sleep), date, dayOffset),
  };
}
