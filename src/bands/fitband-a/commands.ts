import { buildFrame, type Frame } from './frame';
import { encodeLocalAsGmt8Epoch } from './time';

const CMD_TYPE_LIVE = 1;
const CMD_SET_TIME = 1;

/**
 * Band ini TIDAK bisa memantau HRV/SpO2/stres otomatis sepanjang hari (lihat
 * history.ts dan memory riset protokol) - command "Timing" (auto-interval)
 * diterima band tapi diuji nyata (>80 menit, band dipakai) tidak pernah
 * menghasilkan rekaman baru. Yang terbukti jalan: pengukuran manual
 * sekali-ukur yang sama seperti tombol "ukur" di app "Da Halo". Dikonfirmasi
 * lewat decompile (startMeasureHrv/BloodOxygen/Stress) + percobaan nyata
 * (2026-11-27): HRV ~37ms (balas cepat, beberapa detik), SpO2 98% dan stres
 * 32 (balas ~60-90 detik). Hasilnya juga otomatis masuk ke buffer riwayat
 * (history.ts), sama seperti pengukuran manual lewat Da Halo yang pernah
 * tercatat di sana sebelumnya.
 */
export type LiveMetricKind = 'hrv' | 'spo2' | 'stress';

const LIVE_METRIC_CMD: Record<LiveMetricKind, number> = { hrv: 10, spo2: 11, stress: 14 };

export function liveMeasureStart(metric: LiveMetricKind): Uint8Array {
  return buildFrame(CMD_TYPE_LIVE, LIVE_METRIC_CMD[metric], [1]);
}

export function liveMeasureStop(metric: LiveMetricKind): Uint8Array {
  return buildFrame(CMD_TYPE_LIVE, LIVE_METRIC_CMD[metric], [0]);
}

/**
 * Payload: HRV 2 byte little-endian (ms); SpO2 dan stres 1 byte. 0xFF pada
 * SpO2/stres teramati saat pengukuran dihentikan sebelum selesai (bukan nilai
 * asli) - diperlakukan sebagai "belum ada hasil", sama seperti sentinel 0xFF
 * pada detak jantung live AirFit.
 */
export function parseLiveMeasure(frame: Frame, metric: LiveMetricKind): number | null {
  if (frame.cmdType !== CMD_TYPE_LIVE || frame.cmd !== LIVE_METRIC_CMD[metric]) return null;
  if (metric === 'hrv') {
    if (frame.payload.length < 2) return null;
    return frame.payload[0] + frame.payload[1] * 256;
  }
  if (frame.payload.length < 1) return null;
  const value = frame.payload[0];
  return value === 0xff ? null : value;
}

/**
 * Setel jam band. Jam band disimpan dengan trik GMT+8 - lihat ./time.ts.
 * Byte terakhir (8) tetap di setiap permintaan asli yang teramati; artinya
 * belum diketahui (kemungkinan kode bahasa/lokal), diperlakukan sebagai konstan.
 */
export function setTimeRequest(now: Date): Uint8Array {
  const epoch = encodeLocalAsGmt8Epoch(now);
  const payload = new Uint8Array(5);
  payload[0] = epoch & 0xff;
  payload[1] = (epoch >>> 8) & 0xff;
  payload[2] = (epoch >>> 16) & 0xff;
  payload[3] = (epoch >>> 24) & 0xff;
  payload[4] = 8;
  return buildFrame(CMD_TYPE_LIVE, CMD_SET_TIME, payload);
}
