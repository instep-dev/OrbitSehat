import { describe, expect, it } from 'vitest';

import { liveMeasureStart, liveMeasureStop, parseLiveMeasure, setTimeRequest } from './commands';
import { buildFrame, parseFrame, type Frame } from './frame';
import {
  heartRateHistoryRequest,
  hrvHistoryRequest,
  parseHeartRateHistory,
  parseHrvHistory,
  parseSpo2History,
  parseStepsHistory,
  parseStressHistory,
  spo2HistoryRequest,
  stepsHistoryRequest,
  stressHistoryRequest,
} from './history';
import { decodeGmt8Epoch, encodeLocalAsGmt8Epoch } from './time';

const frame = (cmdType: number, cmd: number, payload: number[]): Frame => ({
  cmdType,
  cmd,
  payload: Uint8Array.from(payload),
});

describe('frame FD DA', () => {
  it('membangun dan mem-parse paket yang sama', () => {
    const built = buildFrame(2, 13, [0]);
    expect(Array.from(built)).toEqual([0xfd, 0xda, 0x10, 7, 2, 13, 0]);
    expect(parseFrame(built)).toEqual({ cmdType: 2, cmd: 13, payload: Uint8Array.from([0]) });
  });

  it('menolak byte yang bukan header FD DA', () => {
    expect(parseFrame(Uint8Array.from([0, 0, 0, 0, 0, 0]))).toBeNull();
  });
});

describe('permintaan', () => {
  it('sama persis dengan yang dikirim ke band nyata (2026-11-27)', () => {
    expect(Array.from(stepsHistoryRequest(0))).toEqual([0xfd, 0xda, 0x10, 7, 2, 13, 0]);
    expect(Array.from(heartRateHistoryRequest())).toEqual([0xfd, 0xda, 0x10, 6, 2, 9]);
    expect(Array.from(hrvHistoryRequest())).toEqual([0xfd, 0xda, 0x10, 6, 2, 10]);
    expect(Array.from(spo2HistoryRequest())).toEqual([0xfd, 0xda, 0x10, 6, 2, 11]);
    expect(Array.from(stressHistoryRequest())).toEqual([0xfd, 0xda, 0x10, 6, 2, 25]);
  });
});

describe('waktu GMT+8', () => {
  it('encode lalu decode mengembalikan jam dinding yang sama persis', () => {
    const now = new Date(2026, 10, 27, 14, 5, 30);
    expect(decodeGmt8Epoch(encodeLocalAsGmt8Epoch(now))).toEqual(now);
  });

  it('setTimeRequest diakhiri byte tetap (8)', () => {
    const request = setTimeRequest(new Date(2026, 10, 27, 9, 0, 0));
    expect(request).toHaveLength(11);
    expect(request[request.length - 1]).toBe(8);
  });
});

describe('ringkasan langkah', () => {
  // Direkam dari Moreinwear Fitband1 asli (2026-11-27) lewat tools/probe_fitband.py.
  it('membaca langkah, kalori, dan jarak dari paket nyata', () => {
    const payload = [0x00, 0x03, 0x03, 0x00, 0x00, 0xd0, 0x30, 0x0e, 0x00, 0x00, 0x00, 0x00, 0x00, 0xde, 0xde, 0x00, 0x00];
    const result = parseStepsHistory(frame(2, 13, payload));
    expect(result?.steps).toBe(771);
    // Jarak cocok persis dengan baca langsung fdd1 di sesi yang sama (570 m).
    expect(result?.distanceM).toBeCloseTo(570.54);
    // Skala kalori perkiraan (lihat catatan di history.ts) - bukan nilai pasti.
    expect(result?.caloriesKcal).toBeCloseTo(930);
  });

  it('menolak frame dari cmd lain atau payload kependekan', () => {
    expect(parseStepsHistory(frame(2, 9, [0]))).toBeNull();
    expect(parseStepsHistory(frame(2, 13, [0, 1, 2]))).toBeNull();
  });
});

describe('detak jantung/HRV/SpO2/stres (buffer rekaman terakhir, bukan per hari)', () => {
  const today = new Date(2026, 10, 27);
  const yesterday = new Date(2026, 10, 26);

  const epochBytes = (at: Date) => {
    const epoch = encodeLocalAsGmt8Epoch(at);
    return [epoch & 0xff, (epoch >>> 8) & 0xff, (epoch >>> 16) & 0xff, (epoch >>> 24) & 0xff];
  };

  it('detak jantung: hanya rekaman yang jatuh di hari diminta ikut, lainnya dibuang', () => {
    const atToday = new Date(2026, 10, 27, 7, 30, 0);
    const payload = [2, 67, ...epochBytes(atToday), 99, ...epochBytes(yesterday)];
    expect(parseHeartRateHistory(frame(2, 9, payload), today)).toEqual([{ minuteOfDay: 7 * 60 + 30, value: 67 }]);
  });

  it('HRV: nilai 2 byte little-endian', () => {
    const atToday = new Date(2026, 10, 27, 8, 0, 0);
    const payload = [1, 0x23, 0x00, ...epochBytes(atToday)];
    expect(parseHrvHistory(frame(2, 10, payload), today)).toEqual([{ minuteOfDay: 8 * 60, value: 0x23 }]);
  });

  it('SpO2: jadi Spo2Hour dengan min=max (satu bacaan per rekaman, bukan rentang per jam)', () => {
    const atToday = new Date(2026, 10, 27, 9, 15, 0);
    const payload = [1, 98, ...epochBytes(atToday)];
    expect(parseSpo2History(frame(2, 11, payload), today, 0)).toEqual([{ dayOffset: 0, hour: 9, min: 98, max: 98 }]);
  });

  it('stres: paket kosong (count=0) menghasilkan daftar kosong', () => {
    expect(parseStressHistory(frame(2, 25, [0]), today)).toEqual([]);
  });

  it('payload yang tidak cocok pola count+record diabaikan, bukan error', () => {
    expect(parseHeartRateHistory(frame(2, 9, [1, 2, 3]), today)).toEqual([]);
  });
});

describe('pengukuran manual HRV/SpO2/stres (direkam dari band nyata 2026-11-27)', () => {
  it('membangun perintah mulai/berhenti yang benar per metrik', () => {
    expect(Array.from(liveMeasureStart('hrv'))).toEqual([0xfd, 0xda, 0x10, 7, 1, 10, 1]);
    expect(Array.from(liveMeasureStop('hrv'))).toEqual([0xfd, 0xda, 0x10, 7, 1, 10, 0]);
    expect(Array.from(liveMeasureStart('spo2'))).toEqual([0xfd, 0xda, 0x10, 7, 1, 11, 1]);
    expect(Array.from(liveMeasureStart('stress'))).toEqual([0xfd, 0xda, 0x10, 7, 1, 14, 1]);
  });

  it('HRV: 2 byte little-endian - balasan nyata 37 ms', () => {
    expect(parseLiveMeasure(frame(1, 10, [0x25, 0x00]), 'hrv')).toBe(37);
  });

  it('SpO2: 1 byte persen - balasan nyata 98%', () => {
    expect(parseLiveMeasure(frame(1, 11, [0x62]), 'spo2')).toBe(98);
  });

  it('stres: 1 byte skor - balasan nyata 32', () => {
    expect(parseLiveMeasure(frame(1, 14, [0x20]), 'stress')).toBe(32);
  });

  it('0xFF pada SpO2/stres dianggap belum ada hasil, bukan nilai asli', () => {
    expect(parseLiveMeasure(frame(1, 11, [0xff]), 'spo2')).toBeNull();
    expect(parseLiveMeasure(frame(1, 14, [0xff]), 'stress')).toBeNull();
  });

  it('frame dari cmd/metrik lain diabaikan', () => {
    expect(parseLiveMeasure(frame(2, 11, [98]), 'spo2')).toBeNull();
    expect(parseLiveMeasure(frame(1, 11, [98]), 'hrv')).toBeNull();
  });
});
