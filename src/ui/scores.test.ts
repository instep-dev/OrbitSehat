import { describe, expect, it } from 'vitest';

import { heartScore, hrvScore, pressureScore, sleepScore, spo2Score, stressScore } from './scores';

describe('heartScore', () => {
  it('60-100 baik; 50-59 dan 101-110 perhatian; selain itu perlu perhatian', () => {
    expect(heartScore(72).tone).toBe('good');
    expect(heartScore(60).tone).toBe('good');
    expect(heartScore(100).tone).toBe('good');
    expect(heartScore(55).tone).toBe('attention');
    expect(heartScore(105).tone).toBe('attention');
    expect(heartScore(45).tone).toBe('alert');
    expect(heartScore(130).tone).toBe('alert');
  });

  it('tanpa data -> netral', () => {
    expect(heartScore(null)).toEqual({ label: 'Belum ada data', tone: 'neutral' });
  });
});

describe('spo2Score', () => {
  it('>=95 baik, 92-94 perhatian, <92 perlu perhatian', () => {
    expect(spo2Score(98).tone).toBe('good');
    expect(spo2Score(95).tone).toBe('good');
    expect(spo2Score(93).tone).toBe('attention');
    expect(spo2Score(90).tone).toBe('alert');
  });
});

describe('sleepScore', () => {
  it('dibandingkan dengan target tidur pengguna', () => {
    expect(sleepScore(480, 8).tone).toBe('good');
    expect(sleepScore(400, 8).tone).toBe('attention');
    expect(sleepScore(300, 8).tone).toBe('alert');
    expect(sleepScore(400, 6).tone).toBe('good');
  });
});

describe('hrvScore', () => {
  it('dibandingkan dengan rata-rata hari sebelumnya milik pengguna sendiri', () => {
    expect(hrvScore(50, [50, 50, 50]).tone).toBe('good');
    expect(hrvScore(46, [50, 50]).tone).toBe('good');
    expect(hrvScore(38, [50, 50]).tone).toBe('attention');
    expect(hrvScore(20, [50, 50]).tone).toBe('alert');
  });

  it('butuh minimal 2 hari pembanding', () => {
    expect(hrvScore(50, [50])).toEqual({ label: 'Belum cukup data', tone: 'neutral' });
    expect(hrvScore(50, [])).toEqual({ label: 'Belum cukup data', tone: 'neutral' });
  });
});

describe('stressScore', () => {
  it('label dari stressLevel dan warna menurut tingkatnya', () => {
    expect(stressScore(20)).toEqual({ label: 'Rileks', tone: 'good' });
    expect(stressScore(50)).toEqual({ label: 'Normal', tone: 'good' });
    expect(stressScore(70)).toEqual({ label: 'Sedang', tone: 'attention' });
    expect(stressScore(90)).toEqual({ label: 'Tinggi', tone: 'alert' });
  });
});

describe('pressureScore', () => {
  it('selalu netral - tanpa warna peringatan untuk perkiraan tekanan darah', () => {
    expect(pressureScore(true)).toEqual({ label: 'Perkiraan', tone: 'neutral' });
    expect(pressureScore(false).tone).toBe('neutral');
  });
});
