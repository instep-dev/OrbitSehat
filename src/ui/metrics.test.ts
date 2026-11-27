import { describe, expect, it } from 'vitest';

import { BcReassembler, fromHex, parseSleep } from '../bands/airfit';
import type { DaySnapshot } from '../sync/syncDay';
import { clock, dailyValue, duration, sleepSummary } from './metrics';

// Malam yang direkam 2026-11-16 dan dicocokkan dengan QWatch Pro:
// 01:12 sampai 05:21, total 4 j 9 m, dalam 45 m, ringan 3 j 4 m, REM 18 m, terjaga 2 m.
const recordedNight = () => {
  const [frame] = new BcReassembler().push(
    fromHex(
      'bc 27 1f 00 be 2f 01 00 1c 48 00 41 01 02 17 03 16 02 25 03 02 05 02 02 1f 03 0a 02 23 04 12 02 2e 03 0b 02 0c',
    ),
  );
  return parseSleep(frame.body)[0];
};

const snapshot = (sleep: DaySnapshot['sleep']): DaySnapshot => ({
  date: '2026-11-16',
  summary: null,
  steps: [],
  heartRate: [],
  stress: [],
  hrv: [],
  spo2: [],
  sleep,
});

describe('format waktu', () => {
  it('duration menulis jam dan menit dirapatkan dengan angkanya', () => {
    expect(duration(249)).toBe('4h 09m');
    expect(duration(45)).toBe('0h 45m');
    expect(duration(600)).toBe('10h 00m');
  });

  it('clock menulis jam:menit', () => {
    expect(clock(72)).toBe('01:12');
    expect(clock(321)).toBe('05:21');
  });
});

describe('ringkasan tidur', () => {
  it('sama dengan angka QWatch Pro untuk malam yang direkam', () => {
    const sleep = sleepSummary(snapshot(recordedNight()))!;
    // "Total sleep time" QWatch Pro menghitung waktu terjaga juga.
    expect(duration(sleep.totalMinutes)).toBe('4h 09m');
    expect(sleep.stages).toEqual({ light: 184, deep: 45, rem: 18, awake: 2 });
    // Persentase QWatch Pro: dalam 18%, ringan 74%, dihitung terhadap total.
    expect(Math.round((sleep.stages.deep / sleep.totalMinutes) * 100)).toBe(18);
    expect(Math.round((sleep.stages.light / sleep.totalMinutes) * 100)).toBe(74);
  });

  it('nilai harian untuk perbandingan dalam jam, satu desimal', () => {
    expect(dailyValue('sleep', snapshot(recordedNight()))).toBe(4.2);
  });

  it('tanpa data tidur menghasilkan null', () => {
    expect(sleepSummary(snapshot(null))).toBeNull();
    expect(dailyValue('sleep', snapshot(null))).toBeNull();
    expect(sleepSummary(null)).toBeNull();
  });
});
