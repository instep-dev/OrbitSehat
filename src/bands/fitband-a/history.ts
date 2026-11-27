import type { DayPoint, Spo2Hour, TodaySummary } from '../../domain/DaySnapshot';
import { buildFrame, type Frame } from './frame';
import { readTimestamp } from './time';

// Semua format di sini dicocokkan dengan decompile APK "Da Halo" DAN paket nyata
// dari Moreinwear Fitband1 (2026-11-27, lihat tools/probe_fitband.py), kecuali
// yang ditandai eksplisit "belum dicocokkan" di bawah.

const CMD_TYPE_HISTORY = 2;

const CMD_STEPS = 13;
const CMD_HEART_RATE = 9;
const CMD_HRV = 10;
const CMD_SPO2 = 11;
const CMD_STRESS = 25;

const u24le = (bytes: Uint8Array, at: number) => bytes[at] + bytes[at + 1] * 256 + bytes[at + 2] * 65536;
const u16le = (bytes: Uint8Array, at: number) => bytes[at] + bytes[at + 1] * 256;

const sameDate = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

// ── Ringkasan langkah per hari (cmd 13) ───────────────────────────────────────

/** dayOffset 0 = hari ini, 1 = kemarin, dst (sampai sekitar 14 hari - lihat CRPHistoryDay di SDK aslinya). */
export function stepsHistoryRequest(dayOffset: number): Uint8Array {
  return buildFrame(CMD_TYPE_HISTORY, CMD_STEPS, [dayOffset]);
}

/**
 * Payload 17 byte: [0] hari, lalu empat slot 4 byte (nilai 24-bit little-endian
 * + 1 byte tidak dipakai/tidak diketahui artinya): langkah, kalori, "waktu"
 * (artinya belum diketahui, tidak dipakai di sini), jarak (cm).
 *
 * Jarak dicocokkan persis dengan baca langsung characteristic fdd1 (cm, dibagi
 * 100 untuk meter). Skala kalori diperkirakan dari kenaikannya antar waktu saat
 * diuji (~10 kkal per beberapa menit duduk diam, masuk akal untuk BMR) - dibagi
 * 1000, TAPI BELUM dipastikan persis seperti jarak. Anggap sebagai perkiraan.
 */
export function parseStepsHistory(frame: Frame): TodaySummary | null {
  if (frame.cmdType !== CMD_TYPE_HISTORY || frame.cmd !== CMD_STEPS || frame.payload.length < 16) return null;
  return {
    steps: u24le(frame.payload, 1),
    caloriesKcal: u24le(frame.payload, 5) / 1000,
    distanceM: u24le(frame.payload, 13) / 100,
  };
}

// ── Detak jantung, HRV, SpO2, stres - buffer rekaman terakhir ────────────────
//
// Band ini TIDAK punya cara meminta "riwayat hari X" untuk keempat metrik ini -
// permintaannya tidak membawa argumen hari sama sekali. Balasannya adalah
// beberapa rekaman terakhir berstempel waktu (bukan satu titik per interval
// tetap seperti AirFit). Di sini direkam dulu semuanya lalu disaring ke hari
// yang diminta; untuk hari selain hari ini, hasilnya kemungkinan besar selalu
// kosong karena buffer band cuma menyimpan beberapa rekaman terakhir.

export function heartRateHistoryRequest(): Uint8Array {
  return buildFrame(CMD_TYPE_HISTORY, CMD_HEART_RATE);
}

export function hrvHistoryRequest(): Uint8Array {
  return buildFrame(CMD_TYPE_HISTORY, CMD_HRV);
}

export function spo2HistoryRequest(): Uint8Array {
  return buildFrame(CMD_TYPE_HISTORY, CMD_SPO2);
}

export function stressHistoryRequest(): Uint8Array {
  return buildFrame(CMD_TYPE_HISTORY, CMD_STRESS);
}

interface TimestampedRecord {
  value: number;
  at: Date;
}

/** Payload: [0] jumlah rekaman, lalu rekaman berurutan sepanjang `recordLength` byte, 4 byte terakhirnya selalu stempel waktu. */
function parseTimestampedRecords(
  frame: Frame,
  cmd: number,
  recordLength: number,
  valueAt: (bytes: Uint8Array, recordStart: number) => number,
): TimestampedRecord[] {
  if (frame.cmdType !== CMD_TYPE_HISTORY || frame.cmd !== cmd) return [];
  const body = frame.payload;
  if (body.length < 1 || (body.length - 1) % recordLength !== 0) return [];
  const count = body[0];
  const records: TimestampedRecord[] = [];
  for (let i = 0; i < count; i++) {
    const start = 1 + i * recordLength;
    if (start + recordLength > body.length) break;
    records.push({ value: valueAt(body, start), at: readTimestamp(body, start + recordLength - 4) });
  }
  return records;
}

function toDayPoints(records: TimestampedRecord[], day: Date): DayPoint[] {
  return records
    .filter((record) => sameDate(record.at, day))
    .map((record) => ({ minuteOfDay: record.at.getHours() * 60 + record.at.getMinutes(), value: record.value }))
    .sort((a, b) => a.minuteOfDay - b.minuteOfDay);
}

/** Rekaman 5 byte: [0] bpm, [1..5) stempel waktu. */
export function parseHeartRateHistory(frame: Frame, day: Date): DayPoint[] {
  return toDayPoints(
    parseTimestampedRecords(frame, CMD_HEART_RATE, 5, (bytes, at) => bytes[at]),
    day,
  );
}

/** Rekaman 6 byte: [0..2) nilai HRV (ms) 16-bit little-endian, [2..6) stempel waktu. */
export function parseHrvHistory(frame: Frame, day: Date): DayPoint[] {
  return toDayPoints(
    parseTimestampedRecords(frame, CMD_HRV, 6, (bytes, at) => u16le(bytes, at)),
    day,
  );
}

/**
 * Rekaman 5 byte: [0] SpO2 persen, [1..5) stempel waktu. Satu bacaan per
 * rekaman (bukan rentang per jam seperti AirFit), jadi min dan max sama -
 * dipaksa ke bentuk Spo2Hour yang dipakai bersama supaya tidak perlu tipe baru.
 */
export function parseSpo2History(frame: Frame, day: Date, dayOffset: number): Spo2Hour[] {
  return parseTimestampedRecords(frame, CMD_SPO2, 5, (bytes, at) => bytes[at])
    .filter((record) => sameDate(record.at, day))
    .map((record) => ({ dayOffset, hour: record.at.getHours(), min: record.value, max: record.value }));
}

/** Rekaman 5 byte: [0] skor stres, [1..5) stempel waktu. */
export function parseStressHistory(frame: Frame, day: Date): DayPoint[] {
  return toDayPoints(
    parseTimestampedRecords(frame, CMD_STRESS, 5, (bytes, at) => bytes[at]),
    day,
  );
}
