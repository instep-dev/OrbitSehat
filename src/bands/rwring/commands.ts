import type { Battery } from '../../domain/Battery';
import { Key, KeyFlag, buildFrame } from './frame';

// Perintah di luar riwayat kesehatan (lihat history.ts). "Teramati nyata" =
// dicocokkan ke Ring Tasbih R1 lewat tools/probe_r1ring.py (2026-12-07,
// firmware "30330204"); selain itu dari SDK saja.

/**
 * Handshake persis seperti m.A() di SDK: SESSION CREATE [00 00 00 01], lalu zona
 * waktu dan jam. Teramati nyata: SESSION dibalas payload `00`, zona waktu dan
 * jam dibalas payload kosong.
 */
export function sessionRequest(): Uint8Array {
  return buildFrame(Key.Session, KeyFlag.Create, [0, 0, 0, 1]);
}

/**
 * Zona waktu dalam satuan 15 menit + penanda platform (2; app resmi mengirim 3
 * khusus ponsel Samsung - 2 tetap diterima, teramati nyata di Samsung).
 */
export function timeZoneRequest(utcOffsetMinutes: number): Uint8Array {
  return buildFrame(Key.TimeZone, KeyFlag.Update, [Math.round(utcOffsetMinutes / 15) & 0xff, 2]);
}

/**
 * Jam dinding LOKAL: [tahun-2000, bulan, tanggal, jam, menit, detik]. Semua
 * stempel waktu riwayat cincin memakai jam lokal ini (detik sejak 2000-01-01).
 */
export function setTimeRequest(now: Date): Uint8Array {
  return buildFrame(Key.Time, KeyFlag.Update, [
    now.getFullYear() - 2000,
    now.getMonth() + 1,
    now.getDate(),
    now.getHours(),
    now.getMinutes(),
    now.getSeconds(),
  ]);
}

export function readRequest(key: number): Uint8Array {
  return buildFrame(key, KeyFlag.Read);
}

/** HAPUS riwayat satu jenis di cincin - hanya boleh dikirim sesudah datanya tersimpan di ponsel. */
export function deleteRequest(key: number): Uint8Array {
  return buildFrame(key, KeyFlag.Delete);
}

/**
 * POWER: [persen][tegangan mV u16]. Teramati nyata `4a 0f 30` = 74%, 3888 mV.
 * Cincin tidak melaporkan status mengisi di sini.
 */
export function parsePower(payload: Uint8Array): (Battery & { millivolts: number }) | null {
  if (payload.length < 1) return null;
  return {
    percent: Math.min(payload[0], 100),
    charging: false,
    millivolts: payload.length >= 3 ? (payload[1] << 8) | payload[2] : 0,
  };
}

/**
 * FIRMWARE_VERSION: 8 byte biner lalu versi ASCII. Teramati nyata
 * `02 05 08 00 30 00 40 00` + "30330204" - yang ditampilkan bagian ASCII-nya.
 */
export function parseFirmware(payload: Uint8Array): string {
  const ascii = payload.length > 8 ? payload.subarray(8) : payload;
  return Array.from(ascii)
    .filter((b) => b >= 0x20 && b < 0x7f)
    .map((b) => String.fromCharCode(b))
    .join('');
}

/** Target tasbih harian: u32 BE (+ byte mode opsional). Teramati nyata `00 00 00 21` = 33. */
export function parseMuslimGoal(payload: Uint8Array): number | null {
  if (payload.length < 4) return null;
  return ((payload[0] << 24) | (payload[1] << 16) | (payload[2] << 8) | payload[3]) >>> 0;
}
