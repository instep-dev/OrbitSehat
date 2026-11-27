import { describe, expect, it } from 'vitest';

import {
  BcReassembler,
  HistoryCmd,
  bandDayTimestamp,
  fromHex,
  heartRateHistoryRequest,
  parseFrame,
  parseHeartRateHistory,
  parseSleep,
  parseSlotHistory,
  parseSpo2,
  parseSteps,
  parseTodaySummary,
  sleepRequest,
  sleepStageMinutes,
  slotHistoryRequest,
  spo2Request,
  stepsRequest,
  toHex,
  todaySummaryRequest,
} from './index';

// Semua hex direkam dari band Citijungle AirFit Helio pada 2026-11-15 sekitar 09:30.
const frames = (lines: string[]) =>
  lines.map((line) => {
    const frame = parseFrame(fromHex(line));
    if (!frame || !frame.checksumOk) throw new Error(`paket rusak: ${line}`);
    return frame;
  });

const emptyChunk = (sequence: number, cmd: number) => {
  const bytes = new Uint8Array(16);
  bytes[0] = cmd;
  bytes[1] = sequence;
  bytes[15] = (cmd + sequence) & 0xff;
  return toHex(bytes);
};

describe('permintaan', () => {
  it('sama dengan paket yang dijawab band', () => {
    expect(toHex(todaySummaryRequest())).toBe('48 00 00 00 00 00 00 00 00 00 00 00 00 00 00 48');
    expect(toHex(stepsRequest(0))).toBe('43 00 0f 00 5f 01 00 00 00 00 00 00 00 00 00 b2');
    expect(toHex(stepsRequest(1))).toBe('43 01 0f 00 5f 01 00 00 00 00 00 00 00 00 00 b3');
    expect(toHex(heartRateHistoryRequest(bandDayTimestamp(2026, 11, 15)))).toBe(
      '15 00 f6 f8 6a 00 00 00 00 00 00 00 00 00 00 6d',
    );
    expect(toHex(heartRateHistoryRequest(bandDayTimestamp(2026, 11, 14)))).toBe(
      '15 80 a4 f7 6a 00 00 00 00 00 00 00 00 00 00 9a',
    );
    expect(toHex(slotHistoryRequest(HistoryCmd.Stress, 1))).toBe('37 01 00 00 00 00 00 00 00 00 00 00 00 00 00 38');
    expect(toHex(slotHistoryRequest(HistoryCmd.Hrv, 0))).toBe('39 00 00 00 00 00 00 00 00 00 00 00 00 00 00 39');
    expect(toHex(spo2Request(0))).toBe('bc 2a 01 00 bf 40 00');
    expect(toHex(spo2Request(1))).toBe('bc 2a 01 00 ff 00 ff');
  });
});

const STEP_FRAMES = [
  '43 f0 05 01 00 00 00 00 00 00 00 00 00 00 00 39',
  '43 26 11 15 14 00 05 5c 01 81 00 50 00 00 00 d6',
  '43 26 11 15 18 01 05 5d 08 e4 02 eb 01 00 00 e4',
  '43 26 11 15 1c 02 05 a5 18 57 08 a7 05 00 00 7a',
  '43 26 11 15 20 03 05 ad 18 fb 07 a5 05 00 00 28',
  '43 26 11 15 24 04 05 09 08 98 02 d7 01 00 00 3f',
];

describe('langkah', () => {
  it('membaca slot per jam', () => {
    const slots = parseSteps(frames(STEP_FRAMES));
    expect(slots.map((s) => [s.date, s.minuteOfDay / 60, s.steps, s.distanceM])).toEqual([
      ['2026-11-15', 5, 129, 80],
      ['2026-11-15', 6, 740, 491],
      ['2026-11-15', 7, 2135, 1447],
      ['2026-11-15', 8, 2043, 1445],
      ['2026-11-15', 9, 664, 471],
    ]);
    expect(slots[0].caloriesKcal).toBeCloseTo(3.48);
  });

  it('jumlah slot sama dengan ringkasan hari ini', () => {
    const summary = parseTodaySummary(frames(['48 00 16 4f 00 00 00 02 9e cf 00 0f 5e 00 7c 05'])[0]);
    expect(summary).toEqual({ steps: 5711, caloriesKcal: 171.727, distanceM: 3934 });
    const slots = parseSteps(frames(STEP_FRAMES));
    expect(slots.reduce((sum, s) => sum + s.steps, 0)).toBe(summary!.steps);
    expect(slots.reduce((sum, s) => sum + s.distanceM, 0)).toBe(summary!.distanceM);
    expect(slots.reduce((sum, s) => sum + s.caloriesKcal, 0)).toBeCloseTo(summary!.caloriesKcal, 1);
  });

  it('penanda tidak ada data menghasilkan daftar kosong', () => {
    expect(parseSteps(frames(['43 ff 00 00 00 00 00 00 00 00 00 00 00 00 00 42']))).toEqual([]);
  });
});

describe('riwayat detak jantung', () => {
  const recorded = frames([
    '15 00 18 05 00 00 00 00 00 00 00 00 00 00 00 32',
    '15 01 00 f6 f8 6a 00 00 00 00 00 00 00 00 00 6e',
    ...[2, 3, 4, 5].map((n) => emptyChunk(n, 0x15)),
    '15 06 00 00 00 00 00 00 00 00 4a 5b 5f 64 57 da',
    '15 07 5f 49 68 58 5d 58 4a 60 5b 57 58 64 60 b1',
    '15 08 42 45 4b 5c 59 70 51 50 54 59 57 6c 60 85',
    '15 09 6c 6d 5b 5a 64 6e 53 5c 76 62 4f 51 77 1c',
    '15 0a 5b 00 00 00 00 00 00 00 00 00 00 00 00 7a',
    ...[0x0b, 0x0c, 0x0d, 0x0e, 0x0f, 0x10, 0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x17].map((n) => emptyChunk(n, 0x15)),
  ]);

  it('membaca 45 titik tiap 5 menit, 05:45 sampai 09:25', () => {
    const points = parseHeartRateHistory(recorded);
    expect(points).toHaveLength(45);
    expect(points[0]).toEqual({ minuteOfDay: 5 * 60 + 45, value: 74 });
    expect(points[3]).toEqual({ minuteOfDay: 6 * 60, value: 100 });
    expect(points[44]).toEqual({ minuteOfDay: 9 * 60 + 25, value: 91 });
  });

  it('tidak bergantung pada urutan kedatangan paket', () => {
    expect(parseHeartRateHistory([...recorded].reverse())).toEqual(parseHeartRateHistory(recorded));
  });

  it('penanda tidak ada data menghasilkan daftar kosong', () => {
    expect(parseHeartRateHistory(frames(['15 ff 00 00 00 00 00 00 00 00 00 00 00 00 00 14']))).toEqual([]);
  });
});

describe('riwayat stres dan HRV', () => {
  it('stres tiap 30 menit, 06:00 sampai 09:00', () => {
    const points = parseSlotHistory(
      HistoryCmd.Stress,
      frames([
        '37 00 05 1e 00 00 00 00 00 00 00 00 00 00 00 5a',
        '37 01 00 00 00 00 00 00 00 00 00 00 00 00 00 38',
        '37 02 2f 2b 1f 3c 29 25 29 00 00 00 00 00 00 65',
        '37 03 00 00 00 00 00 00 00 00 00 00 00 00 00 3a',
        '37 04 00 00 00 00 00 00 00 00 00 00 00 00 00 3b',
      ]),
    );
    expect(points.map((p) => [p.minuteOfDay / 60, p.value])).toEqual([
      [6, 47],
      [6.5, 43],
      [7, 31],
      [7.5, 60],
      [8, 41],
      [8.5, 37],
      [9, 41],
    ]);
  });

  it('HRV tepat di jam bulat', () => {
    const points = parseSlotHistory(
      HistoryCmd.Hrv,
      frames([
        '39 00 05 1e 00 00 00 00 00 00 00 00 00 00 00 5c',
        '39 01 00 00 00 00 00 00 00 00 00 00 00 00 00 3a',
        '39 02 2d 00 2f 00 32 00 2e 00 00 00 00 00 00 f7',
        '39 03 00 00 00 00 00 00 00 00 00 00 00 00 00 3c',
        '39 04 00 00 00 00 00 00 00 00 00 00 00 00 00 3d',
      ]),
    );
    expect(points.map((p) => [p.minuteOfDay / 60, p.value])).toEqual([
      [6, 45],
      [7, 47],
      [8, 50],
      [9, 46],
    ]);
  });

  it('gema nomor hari di paket pertama bukan nilai', () => {
    const points = parseSlotHistory(
      HistoryCmd.Stress,
      frames([
        '37 00 05 1e 00 00 00 00 00 00 00 00 00 00 00 5a',
        '37 01 01 00 00 00 00 00 00 00 00 00 00 00 00 39',
        '37 02 00 00 00 00 00 00 00 00 00 00 00 00 00 39',
      ]),
    );
    expect(points).toEqual([]);
  });

  it('penanda tidak ada data menghasilkan daftar kosong', () => {
    expect(parseSlotHistory(HistoryCmd.Hrv, frames(['39 ff 00 00 00 00 00 00 00 00 00 00 00 00 00 38']))).toEqual([]);
  });
});

describe('riwayat SpO2', () => {
  it('membaca jam 06, 07, 08', () => {
    const [frame] = new BcReassembler().push(
      fromHex(`bc 2a 31 00 1f 75 00 ${'00 '.repeat(12)} 62 62 63 63 60 60 ${'00 '.repeat(30)}`),
    );
    expect(frame.crcOk).toBe(true);
    expect(parseSpo2(frame.body)).toEqual([
      { dayOffset: 0, hour: 6, min: 98, max: 98 },
      { dayOffset: 0, hour: 7, min: 99, max: 99 },
      { dayOffset: 0, hour: 8, min: 96, max: 96 },
    ]);
  });

  it('membaca beberapa hari dalam satu balasan', () => {
    const body = new Uint8Array(98);
    body[0] = 1;
    body[49] = 0;
    body[49 + 1 + 2 * 7] = 95;
    body[49 + 2 + 2 * 7] = 97;
    expect(parseSpo2(body)).toEqual([{ dayOffset: 0, hour: 7, min: 95, max: 97 }]);
  });
});

describe('riwayat tidur', () => {
  // Direkam 2026-11-16: tidur 01:12 sampai 05:21.
  const recorded = () => {
    const frames = new BcReassembler().push(
      fromHex(
        'bc 27 1f 00 be 2f 01 00 1c 48 00 41 01 02 17 03 16 02 25 03 02 05 02 02 1f 03 0a 02 23 04 12 02 2e 03 0b 02 0c',
      ),
    );
    expect(frames).toHaveLength(1);
    expect(frames[0].crcOk).toBe(true);
    return frames[0].body;
  };

  it('permintaan sama dengan yang dijawab perangkat', () => {
    expect(toHex(sleepRequest())).toBe('bc 27 02 00 81 80 ff 01');
  });

  it('membaca jam mulai, jam bangun, dan urutan tahap', () => {
    const [night] = parseSleep(recorded());
    expect(night.dayOffset).toBe(0);
    expect(night.startMinute).toBe(1 * 60 + 12);
    expect(night.endMinute).toBe(5 * 60 + 21);
    expect(night.segments).toHaveLength(12);
    expect(night.segments[0]).toEqual({ stage: 'light', minutes: 23 });
    expect(night.segments[4]).toEqual({ stage: 'awake', minutes: 2 });
    expect(night.segments[8]).toEqual({ stage: 'rem', minutes: 18 });
  });

  it('jumlah menit tiap tahap sama dengan lama tidur', () => {
    const [night] = parseSleep(recorded());
    const totals = sleepStageMinutes(night);
    expect(totals).toEqual({ light: 184, deep: 45, rem: 18, awake: 2 });
    expect(totals.light + totals.deep + totals.rem + totals.awake).toBe(night.endMinute - night.startMinute);
  });

  it('membaca beberapa malam memakai panjang rekaman', () => {
    const body = Uint8Array.from([
      2,
      0, 8, 0x48, 0x00, 0x41, 0x01, 2, 30, 3, 20,
      1, 6, 0x6e, 0x05, 0x2c, 0x01, 2, 45,
    ]);
    const nights = parseSleep(body);
    expect(nights.map((n) => n.dayOffset)).toEqual([0, 1]);
    // Malam kedua mulai 23:10 dan selesai 05:00: mulai lebih besar dari selesai.
    expect(nights[1].startMinute).toBe(23 * 60 + 10);
    expect(nights[1].endMinute).toBe(5 * 60);
    expect(nights[1].segments).toEqual([{ stage: 'light', minutes: 45 }]);
  });

  it('balasan tanpa malam dan rekaman terpotong tidak membuat galat', () => {
    expect(parseSleep(Uint8Array.from([0]))).toEqual([]);
    expect(parseSleep(new Uint8Array())).toEqual([]);
    expect(parseSleep(Uint8Array.from([1, 0, 28, 0x48, 0x00]))).toEqual([]);
  });
});
