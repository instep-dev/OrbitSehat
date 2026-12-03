import type { Battery } from '../../domain/Battery';
import { Group, buildFrame, errorCode, type Frame } from './frame';

// Perintah dan balasan YCBT di luar riwayat kesehatan (lihat history.ts).
// "Teramati nyata" = dicocokkan ke cincin R99 lewat tools/probe_ycring.py
// (2026-12-03, firmware 2.32); selain itu dari SDK saja.

/**
 * Get device info (`02 00`, payload "GC" persis seperti SDK - firmware ini
 * MENOLAK Get tanpa tag yang benar dengan `fe`). Teramati nyata.
 */
export function deviceInfoRequest(): Uint8Array {
  return buildFrame(Group.Get, 0x00, [0x47, 0x43]);
}

export interface DeviceInfo {
  deviceId: number;
  firmware: string;
  battery: Battery;
}

/**
 * DataUnpack.unpackDeviceInfoData: [0..1] id LE, [2] versi minor, [3] versi
 * mayor, [4] status baterai, [5] persen baterai. Teramati nyata:
 * `a3 00 20 02 00 64 ...` = id 163, firmware 2.32, 100%, status 0 (tidak
 * mengisi). Status 1 = mengisi diasumsikan dari SDK, belum teramati.
 */
export function parseDeviceInfo(frame: Frame): DeviceInfo | null {
  if (frame.group !== Group.Get || frame.cmd !== 0x00 || frame.payload.length < 6 || errorCode(frame) !== null) return null;
  const p = frame.payload;
  return {
    deviceId: p[0] | (p[1] << 8),
    firmware: `${p[3]}.${String(p[2]).padStart(2, '0')}`,
    battery: { percent: Math.min(p[5], 100), charging: p[4] === 1 },
  };
}

/**
 * Setel jam (`01 00`): tahun LE 2 byte, bulan, tanggal, jam, menit, detik,
 * hari (Senin = 0 ... Minggu = 6) - TimeUtil.makeBleTime di SDK. Cincin tidak
 * mengenal zona waktu: jam lokal yang disetel inilah yang dipakai semua stempel
 * waktu riwayat. Teramati nyata: balasan `00`.
 */
export function setTimeRequest(now: Date): Uint8Array {
  const year = now.getFullYear();
  return buildFrame(Group.Setting, 0x00, [
    year & 0xff,
    year >> 8,
    now.getMonth() + 1,
    now.getDate(),
    now.getHours(),
    now.getMinutes(),
    now.getSeconds(),
    (now.getDay() + 6) % 7,
  ]);
}

/**
 * Monitor otomatis sepanjang hari - TANPA ini cincin tidak merekam apa pun di
 * antara sinkronisasi. Payload {aktif, interval menit}; cincin menolak interval
 * < 30 menit (app SmartHealth juga membatasi ke 30). Teramati nyata: HR (`01 0c`)
 * dan SpO2 (`01 26`) membalas `00`; tekanan darah (`01 1c`) membalas `fc`
 * (tidak didukung), jadi tidak dipakai.
 */
export const MonitorCmd = { heart: 0x0c, spo2: 0x26 } as const;
export type MonitorKind = keyof typeof MonitorCmd;
export const MONITOR_MIN_INTERVAL = 30;

export function monitorRequest(kind: MonitorKind, enabled: boolean, intervalMinutes = MONITOR_MIN_INTERVAL): Uint8Array {
  return buildFrame(Group.Setting, MonitorCmd[kind], [enabled ? 1 : 0, Math.max(intervalMinutes, MONITOR_MIN_INTERVAL)]);
}

/** Balasan Setting: payload `00` = diterima. */
export function isSettingAccepted(frame: Frame, cmd: number): boolean {
  return frame.group === Group.Setting && frame.cmd === cmd && frame.payload.length === 1 && frame.payload[0] === 0;
}

/**
 * Pengukuran live (`03 2f {aktif, mode}`). Mode memilih sensor; stop WAJIB
 * memakai mode yang sama (stop mode 0 saat SpO2 jalan = menghentikan HR).
 * Firmware ini menyatakan mendukung uji manual HR, SpO2, dan tekanan darah
 * (bitmap `02 01`); HRV/stres/suhu TIDAK ada di cincin ini.
 */
export const MeasureMode = { heart: 0x00, spo2: 0x02 } as const;
export type MeasureKind = keyof typeof MeasureMode;

export function measureStart(kind: MeasureKind): Uint8Array {
  return buildFrame(Group.AppControl, 0x2f, [1, MeasureMode[kind]]);
}

export function measureStop(kind: MeasureKind): Uint8Array {
  return buildFrame(Group.AppControl, 0x2f, [0, MeasureMode[kind]]);
}

export type LiveReading =
  | { kind: 'heart'; value: number }
  | { kind: 'spo2'; value: number }
  | { kind: 'finished'; mode: number; ok: boolean };

/**
 * Hasil pengukuran live:
 * - `06 01 [bpm]` detak jantung, tiap ~1 detik. Teramati nyata 73-76 bpm mulai
 *   ~19 detik setelah start; cincin TIDAK pernah mengakhiri pengukuran HR sendiri.
 * - `06 02 [persen]` SpO2. Teramati nyata 99% ~45 detik setelah start.
 * - `04 0e [mode][hasil]` cincin mengakhiri pengukuran: 1 = sukses, 2 = gagal,
 *   lainnya batal. Teramati nyata `04 0e 00 02` (HR gagal, cincin tidak di jari,
 *   ~1 detik setelah start) dan `04 0e 02 01` (SpO2 sukses, ~11 detik setelah
 *   angka pertama - baru sesudah ini hasilnya masuk riwayat "all").
 */
export function parseLiveReading(frame: Frame): LiveReading | null {
  if (errorCode(frame) !== null || frame.payload.length === 0) return null;
  if (frame.group === Group.Real && frame.cmd === 0x01) {
    const bpm = frame.payload[0];
    return bpm >= 30 && bpm <= 220 ? { kind: 'heart', value: bpm } : null;
  }
  if (frame.group === Group.Real && frame.cmd === 0x02) {
    const spo2 = frame.payload[0];
    return spo2 >= 70 && spo2 <= 100 ? { kind: 'spo2', value: spo2 } : null;
  }
  if (frame.group === Group.DevControl && frame.cmd === 0x0e && frame.payload.length >= 2) {
    return { kind: 'finished', mode: frame.payload[0], ok: frame.payload[1] === 1 };
  }
  return null;
}

/** Dorongan baterai `06 15 [status mengisi][persen]` (dari SDK). */
export function parseBatteryPush(frame: Frame): Battery | null {
  if (frame.group !== Group.Real || frame.cmd !== 0x15 || frame.payload.length < 2) return null;
  return { percent: Math.min(frame.payload[1], 100), charging: frame.payload[0] === 1 };
}

/** ACK wajib untuk setiap dorongan grup 04 - tanpa ini cincin terus mengirim ulang. */
export function devControlAck(cmd: number): Uint8Array {
  return buildFrame(Group.DevControl, cmd, [0]);
}
