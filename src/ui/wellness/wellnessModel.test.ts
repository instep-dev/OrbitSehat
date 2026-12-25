import { describe, expect, it } from 'vitest';

import { breakdownRows, formatDay, rankText, teamRankText } from './wellnessModel';

describe('wellnessModel', () => {
  it('menampilkan semua sumber poin, yang kosong bernilai nol', () => {
    const rows = breakdownRows({ STEPS: 10 }, 5);
    expect(rows.find((r) => r.label === 'Langkah')?.points).toBe(10);
    expect(rows.find((r) => r.label === 'Tidur cukup')?.points).toBe(0);
    expect(rows.at(-1)).toEqual({ label: 'Bonus Full Team', points: 5 });
  });
  it('menyembunyikan sumber berbobot nol, kecuali yang sudah memberi poin', () => {
    const rows = breakdownRows({ STEPS: 0, SLEEP: 5 }, 0, ['STEPS', 'SYNC']);
    expect(rows.map((r) => r.label)).toEqual(['Sinkron smartwatch', 'Langkah', 'Tidur cukup']);
  });
  it('memformat tanggal program', () => {
    expect(formatDay('2026-12-02')).toBe('2 Des 2026');
    expect(formatDay('rusak')).toBe('rusak');
  });
  it('meringkas peringkat tim untuk kartu Sehat', () => {
    const week = { points: 0, individualRank: null, individualCount: 0, teamRank: 2, teamCount: 10 };
    expect(teamRankText('Rajawali', week)).toBe('Rajawali · peringkat 2 dari 10 tim minggu ini');
    expect(teamRankText('Rajawali', { ...week, teamRank: null })).toBe('Rajawali · belum berperingkat minggu ini');
  });
  it('menyusun teks peringkat', () => {
    const base = { points: 0, individualRank: 3, individualCount: 50, teamRank: 1, teamCount: 10 };
    expect(rankText(base)).toBe('peringkat 3 dari 50 · tim #1 dari 10');
    expect(rankText({ ...base, individualRank: null, teamRank: null })).toBe('belum berperingkat');
  });
});
