import { describe, expect, it } from 'vitest';

import type { DaySnapshot } from './DaySnapshot';
import { HISTORY_DAYS, dateKeyOfOffset, daysByOffset, pruneDays } from './dayKey';

const snapshot = (date: string): DaySnapshot => ({
  date,
  summary: null,
  steps: [],
  heartRate: [],
  stress: [],
  hrv: [],
  spo2: [],
  sleep: null,
});

describe('dateKeyOfOffset', () => {
  it('memberi tanggal lokal hari ini untuk offset 0', () => {
    expect(dateKeyOfOffset(0, new Date(2026, 11, 6, 14, 30))).toBe('2026-12-06');
  });

  it('mundur melewati pergantian bulan dan tahun', () => {
    expect(dateKeyOfOffset(1, new Date(2026, 0, 1, 0, 5))).toBe('2025-12-31');
    expect(dateKeyOfOffset(6, new Date(2026, 2, 3))).toBe('2026-02-25');
  });

  it('memperhitungkan tahun kabisat', () => {
    expect(dateKeyOfOffset(1, new Date(2028, 2, 1))).toBe('2028-02-29');
  });
});

describe('daysByOffset', () => {
  const store = {
    '2026-12-06': snapshot('2026-12-06'),
    '2026-12-05': snapshot('2026-12-05'),
    '2026-11-20': snapshot('2026-11-20'),
  };

  it('memetakan tanggal ke selisih hari dan mengabaikan hari di luar rentang', () => {
    const result = daysByOffset(store, new Date(2026, 11, 6, 9, 0));
    expect(Object.keys(result)).toEqual(['0', '1']);
    expect(result[0].date).toBe('2026-12-06');
    expect(result[1].date).toBe('2026-12-05');
  });

  it('lewat tengah malam: kemarin tidak lagi dianggap hari ini', () => {
    const afterMidnight = daysByOffset(store, new Date(2026, 11, 7, 0, 1));
    expect(afterMidnight[0]).toBeUndefined();
    expect(afterMidnight[1].date).toBe('2026-12-06');
    expect(afterMidnight[2].date).toBe('2026-12-05');
  });
});

describe('pruneDays', () => {
  it('membuang hari yang lebih tua dari rentang riwayat', () => {
    const store = {
      '2026-12-06': snapshot('2026-12-06'),
      '2026-11-30': snapshot('2026-11-30'),
      '2026-11-29': snapshot('2026-11-29'),
    };
    const pruned = pruneDays(store, new Date(2026, 11, 6));
    expect(Object.keys(pruned).sort()).toEqual(['2026-11-30', '2026-12-06']);
    expect(HISTORY_DAYS).toBe(7);
  });

  it('mengembalikan objek yang sama bila tidak ada yang dibuang', () => {
    const store = { '2026-12-06': snapshot('2026-12-06') };
    expect(pruneDays(store, new Date(2026, 11, 6))).toBe(store);
  });
});
