import { buildFrame, type Frame } from './frame';

// Hanya perintah yang sudah terverifikasi di band AirFit Helio yang ada di sini.
// Perintah riwayat (langkah, detak jantung, stres, HRV, tidur, SpO2) menyusul
// setelah parser-nya dicocokkan dengan data nyata.
export const Cmd = {
  Battery: 3,
  RealtimeStart: 105,
  RealtimeStop: 106,
} as const;

export const RealtimeType = {
  HeartRate: 1,
  BloodPressure: 2,
} as const;

export function batteryRequest(): Uint8Array {
  return buildFrame(Cmd.Battery);
}

export interface Battery {
  percent: number;
  charging: boolean;
}

export function parseBattery(frame: Frame): Battery | null {
  if (frame.cmd !== Cmd.Battery || frame.failed) return null;
  return { percent: frame.bytes[1], charging: frame.bytes[2] !== 0 };
}

export function realtimeStart(type: number): Uint8Array {
  return buildFrame(Cmd.RealtimeStart, [type, 1]);
}

export function realtimeStop(type: number): Uint8Array {
  return buildFrame(Cmd.RealtimeStop, [type, 0, 0]);
}

export type RealtimeReading =
  | { type: number; status: 'measuring' }
  | { type: number; status: 'value'; value: number }
  | { type: number; status: 'error'; errorCode: number };

/**
 * Balasan pengukuran live: [1] jenis, [2] kode error, [3] nilai.
 * Nilai 0 berarti sensor masih mencari sinyal.
 */
export function parseRealtime(frame: Frame): RealtimeReading | null {
  if (frame.cmd !== Cmd.RealtimeStart || frame.failed) return null;
  const type = frame.bytes[1];
  const errorCode = frame.bytes[2];
  if (errorCode !== 0) return { type, status: 'error', errorCode };
  const value = frame.bytes[3];
  return value === 0 ? { type, status: 'measuring' } : { type, status: 'value', value };
}

export type BloodPressureReading =
  | { status: 'measuring' }
  | { status: 'value'; systolic: number; diastolic: number }
  | { status: 'error'; errorCode: number };

/**
 * Perkiraan tekanan darah (sensor optik, tanpa manset): [4] sistolik, [5] diastolik.
 * Offset ini diambil dari referensi OpenH59 dan BELUM dicocokkan dengan paket
 * rekaman dari perangkat sendiri. Nilainya hanya referensi gaya hidup, bukan
 * pengukuran medis.
 */
export function parseBloodPressure(frame: Frame): BloodPressureReading | null {
  if (frame.cmd !== Cmd.RealtimeStart || frame.failed || frame.bytes[1] !== RealtimeType.BloodPressure) return null;
  const errorCode = frame.bytes[2];
  if (errorCode !== 0) return { status: 'error', errorCode };
  const systolic = frame.bytes[4];
  const diastolic = frame.bytes[5];
  return systolic !== 0 && diastolic !== 0 ? { status: 'value', systolic, diastolic } : { status: 'measuring' };
}
