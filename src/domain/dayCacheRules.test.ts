import { describe, expect, it } from 'vitest';

import { FRESH_MS, dayEndMs, fullerSnapshot, isEmptySnapshot, mergeFetched, needsFetch, type CachedDay } from './dayCacheRules';
import type { DaySnapshot } from './DaySnapshot';

const snapshot = (date: string, overrides: Partial<DaySnapshot> = {}): DaySnapshot => ({
  date,
  summary: null,
  steps: [],
  heartRate: [],
  stress: [],
  hrv: [],
  spo2: [],
  sleep: null,
  ...overrides,
});

const withData = (date: string) => snapshot(date, { heartRate: [{ minuteOfDay: 600, value: 70 }] });
const cached = (date: string, fetchedAt: number, deviceId = 'A', snap = withData(date)): CachedDay => ({
  snapshot: snap,
  fetchedAt,
  deviceId,
});

describe('isEmptySnapshot', () => {
  it('kosong bila tidak ada data apa pun', () => {
    expect(isEmptySnapshot(snapshot('2026-12-01'))).toBe(true);
  });

  it('tidak kosong bila ada salah satu jenis data', () => {
    expect(isEmptySnapshot(withData('2026-12-01'))).toBe(false);
    expect(isEmptySnapshot(snapshot('2026-12-01', { summary: { steps: 10, caloriesKcal: 1, distanceM: 5 } }))).toBe(false);
  });
});

describe('needsFetch', () => {
  const now = new Date(2026, 11, 6, 12, 0).getTime();

  it('selalu bila force atau belum ada di cache', () => {
    expect(needsFetch({ dateKey: '2026-12-03', offset: 3, cached: undefined, nowMs: now, force: false })).toBe(true);
    const fresh = cached('2026-12-03', new Date(2026, 11, 5).getTime());
    expect(needsFetch({ dateKey: '2026-12-03', offset: 3, cached: fresh, nowMs: now, force: true })).toBe(true);
  });

  it('hari ini/kemarin: tidak diambil ulang selagi segar, diambil ulang setelah FRESH_MS', () => {
    const justNow = cached('2026-12-06', now - 60_000);
    expect(needsFetch({ dateKey: '2026-12-06', offset: 0, cached: justNow, nowMs: now, force: false })).toBe(false);
    const stale = cached('2026-12-06', now - FRESH_MS - 1000);
    expect(needsFetch({ dateKey: '2026-12-06', offset: 0, cached: stale, nowMs: now, force: false })).toBe(true);
    const yesterdayStale = cached('2026-12-05', now - FRESH_MS - 1000);
    expect(needsFetch({ dateKey: '2026-12-05', offset: 1, cached: yesterdayStale, nowMs: now, force: false })).toBe(true);
  });

  it('hari lebih lama: final bila diambil sesudah harinya berakhir', () => {
    const afterDayEnded = cached('2026-12-03', new Date(2026, 11, 4, 8, 0).getTime());
    expect(needsFetch({ dateKey: '2026-12-03', offset: 3, cached: afterDayEnded, nowMs: now, force: false })).toBe(false);
  });

  it('hari lebih lama: belum final bila terakhir diambil di hari itu sendiri', () => {
    const sameDay = cached('2026-12-03', new Date(2026, 11, 3, 10, 0).getTime());
    expect(needsFetch({ dateKey: '2026-12-03', offset: 3, cached: sameDay, nowMs: now, force: false })).toBe(true);
  });
});

describe('dayEndMs', () => {
  it('adalah awal hari berikutnya, termasuk pergantian bulan', () => {
    expect(dayEndMs('2026-12-31')).toBe(new Date(2027, 0, 1).getTime());
  });
});

describe('mergeFetched', () => {
  it('hasil baru yang berisi menggantikan yang lama', () => {
    const previous = cached('2026-12-03', 1000);
    const next = cached('2026-12-03', 2000, 'A', snapshot('2026-12-03', { hrv: [{ minuteOfDay: 1, value: 40 }] }));
    expect(mergeFetched(previous, next)).toBe(next);
  });

  it('hasil kosong dari perangkat yang sama tidak menghapus riwayat, tapi memperbarui waktu ambil', () => {
    const previous = cached('2026-12-03', 1000);
    const next = cached('2026-12-03', 2000, 'A', snapshot('2026-12-03'));
    const merged = mergeFetched(previous, next);
    expect(merged.snapshot).toBe(previous.snapshot);
    expect(merged.fetchedAt).toBe(2000);
  });

  it('hasil kosong dari perangkat lain tetap menggantikan', () => {
    const previous = cached('2026-12-03', 1000, 'A');
    const next = cached('2026-12-03', 2000, 'B', snapshot('2026-12-03'));
    expect(mergeFetched(previous, next)).toBe(next);
  });

  it('tanpa data lama, hasil baru dipakai apa adanya (juga bila kosong)', () => {
    const next = cached('2026-12-03', 2000, 'A', snapshot('2026-12-03'));
    expect(mergeFetched(undefined, next)).toBe(next);
  });
});

describe('fullerSnapshot', () => {
  it('tiap seri diambil dari pembacaan yang datanya lebih banyak', () => {
    const point = (minuteOfDay: number) => ({ minuteOfDay, value: 70 });
    const before = snapshot('2026-12-01', { heartRate: [point(1), point(2)] });
    const after = snapshot('2026-12-01', { heartRate: [point(3)], hrv: [point(4)] });
    const merged = fullerSnapshot(before, after);
    expect(merged.heartRate).toEqual(before.heartRate);
    expect(merged.hrv).toEqual(after.hrv);
  });
});
