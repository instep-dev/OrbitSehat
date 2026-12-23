import { describe, expect, it } from 'vitest';

import type { DaySnapshot } from './DaySnapshot';
import { medianBpm, withManualHeart } from './manualHeart';

const day: DaySnapshot = {
  date: '2026-12-23',
  summary: null,
  steps: [],
  heartRate: [
    { minuteOfDay: 480, value: 70 },
    { minuteOfDay: 600, value: 72 },
  ],
  stress: [],
  hrv: [],
  spo2: [],
  sleep: null,
};
const at = (d: number, hour: number, minute: number) => new Date(2026, 11, d, hour, minute, 30).getTime();
const reading = (bpm: number, takenAt: number) => ({ bpm, takenAt, deviceId: 'x' });

describe('medianBpm', () => {
  it('nilai tengah, tidak terpengaruh lonjakan sesaat', () => {
    expect(medianBpm([78, 80, 160, 79, 77])).toBe(79);
    expect(medianBpm([70, 72, 74, 76])).toBe(73);
  });
  it('bacaan terlalu sedikit tidak disimpan', () => {
    expect(medianBpm([])).toBeNull();
    expect(medianBpm([80, 81])).toBeNull();
  });
});

describe('withManualHeart', () => {
  it('menyisipkan hasil manual urut waktu tanpa mengubah data asli', () => {
    const merged = withManualHeart(day, [reading(90, at(23, 9, 0))]);
    expect(merged.heartRate.map((p) => [p.minuteOfDay, p.value])).toEqual([[480, 70], [540, 90], [600, 72]]);
    expect(day.heartRate).toHaveLength(2);
  });
  it('menit yang sama memakai hasil manual terbaru', () => {
    const merged = withManualHeart(day, [reading(95, at(23, 10, 0) + 5000), reading(88, at(23, 10, 0))]);
    expect(merged.heartRate).toContainEqual({ minuteOfDay: 600, value: 95 });
    expect(merged.heartRate).toHaveLength(2);
  });
  it('hasil hari lain tidak ikut', () => {
    expect(withManualHeart(day, [reading(90, at(22, 9, 0))])).toBe(day);
  });
});
