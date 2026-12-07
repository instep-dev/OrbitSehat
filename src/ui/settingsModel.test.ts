import { describe, expect, it } from 'vitest';

import { EMPTY_PROFILE } from '../domain/profileRules';
import { DEFAULT_GOALS } from '../domain/goalsRules';
import {
  batteryIconName,
  formatNumber,
  formatProfileValue,
  formatSleepGoal,
  formatStepLevels,
  genderLabel,
  parseProfileField,
  parseSleepHours,
  parseStepLevels,
} from './settingsModel';

const now = new Date(2026, 11, 6);

describe('parseProfileField', () => {
  it('menerima isian valid, termasuk koma desimal', () => {
    expect(parseProfileField('birthYear', '1990', now)).toEqual({ ok: true, value: 1990 });
    expect(parseProfileField('weightKg', '58,5', now)).toEqual({ ok: true, value: 58.5 });
    expect(parseProfileField('heightCm', '170', now)).toEqual({ ok: true, value: 170 });
    expect(parseProfileField('stepLengthCm', '70', now)).toEqual({ ok: true, value: 70 });
  });

  it('menolak di luar batas atau bukan angka dengan pesan yang jelas', () => {
    expect(parseProfileField('birthYear', '2090', now)).toMatchObject({ ok: false });
    expect(parseProfileField('weightKg', '5', now)).toMatchObject({ ok: false, error: expect.stringContaining('20 dan 300 kg') });
    expect(parseProfileField('heightCm', 'abc', now)).toMatchObject({ ok: false });
    expect(parseProfileField('stepLengthCm', '', now)).toMatchObject({ ok: false });
    expect(parseProfileField('birthYear', '1990,5', now)).toMatchObject({ ok: false });
  });
});

describe('parseStepLevels', () => {
  it('menerima tiga level bulat yang naik', () => {
    expect(parseStepLevels(['3000', '8000', '12000'])).toEqual({ ok: true, value: [3000, 8000, 12000] });
  });

  it('menolak kosong, desimal, di luar batas, dan urutan yang tidak naik', () => {
    expect(parseStepLevels(['3000', '', '12000'])).toMatchObject({ ok: false });
    expect(parseStepLevels(['3000', '8000,5', '12000'])).toMatchObject({ ok: false });
    expect(parseStepLevels(['100', '8000', '12000'])).toMatchObject({ ok: false, error: expect.stringContaining('500') });
    expect(parseStepLevels(['8000', '3000', '12000'])).toMatchObject({ ok: false, error: expect.stringContaining('naik') });
    expect(parseStepLevels(['3000', '3000', '12000'])).toMatchObject({ ok: false });
  });
});

describe('parseSleepHours', () => {
  it('4-12 jam kelipatan 0,5', () => {
    expect(parseSleepHours('8')).toEqual({ ok: true, value: 8 });
    expect(parseSleepHours('7,5')).toEqual({ ok: true, value: 7.5 });
    expect(parseSleepHours('7,3')).toMatchObject({ ok: false });
    expect(parseSleepHours('2')).toMatchObject({ ok: false });
  });
});

describe('format', () => {
  it('angka berformat Indonesia', () => {
    expect(formatNumber(12000)).toBe('12.000');
    expect(formatNumber(100)).toBe('100');
    expect(formatNumber(58.5)).toBe('58,5');
    expect(formatNumber(1234567)).toBe('1.234.567');
  });

  it('nilai profil dan target untuk baris menu', () => {
    const profile = { ...EMPTY_PROFILE, gender: 'female' as const, weightKg: 58.5, heightCm: 160, birthYear: 1990 };
    expect(formatProfileValue(profile, 'gender')).toBe('Wanita');
    expect(formatProfileValue(profile, 'weightKg')).toBe('58,5 kg');
    expect(formatProfileValue(profile, 'heightCm')).toBe('160 cm');
    expect(formatProfileValue(profile, 'birthYear')).toBe('1990');
    expect(formatProfileValue(profile, 'stepLengthCm')).toBe('Belum diisi');
    expect(genderLabel(null)).toBe('Belum diisi');
    expect(formatStepLevels(DEFAULT_GOALS)).toBe('3.000 / 8.000 / 12.000');
    expect(formatSleepGoal(DEFAULT_GOALS)).toBe('8 jam');
  });
});

describe('batteryIconName', () => {
  it('per 10 persen, penuh dan kosong di ujung, pengisian memakai ikon sendiri', () => {
    expect(batteryIconName(100, false)).toBe('battery');
    expect(batteryIconName(82, false)).toBe('battery-80');
    expect(batteryIconName(47, false)).toBe('battery-50');
    expect(batteryIconName(3, false)).toBe('battery-outline');
    expect(batteryIconName(40, true)).toBe('battery-charging');
  });
});
