import { describe, expect, it } from 'vitest';

import {
  birthYearState,
  bodyStepCanContinue,
  heightState,
  onboardingSteps,
  parseNumberInput,
  stepLengthState,
  weightState,
} from './onboardingModel';

describe('onboardingSteps', () => {
  it('pemasangan baru: profil lalu izin Bluetooth', () => {
    expect(onboardingSteps(false)).toEqual(['welcome', 'gender', 'birthYear', 'body', 'stepLength', 'bluetooth']);
  });

  it('perangkat sudah tersimpan: hanya profil, tanpa izin Bluetooth', () => {
    expect(onboardingSteps(true)).toEqual(['welcome', 'gender', 'birthYear', 'body', 'stepLength']);
  });
});

describe('parseNumberInput', () => {
  it('menerima bilangan bulat dan desimal (titik atau koma)', () => {
    expect(parseNumberInput('170')).toBe(170);
    expect(parseNumberInput(' 58,5 ')).toBe(58.5);
    expect(parseNumberInput('58.5')).toBe(58.5);
  });

  it('menolak kosong, huruf, negatif, dan format aneh', () => {
    expect(parseNumberInput('')).toBeNull();
    expect(parseNumberInput('abc')).toBeNull();
    expect(parseNumberInput('-5')).toBeNull();
    expect(parseNumberInput('1.2.3')).toBeNull();
    expect(parseNumberInput('12 cm')).toBeNull();
  });
});

describe('status isian', () => {
  const now = new Date(2026, 11, 6);

  it('kosong, valid, atau tidak valid menurut batas profil', () => {
    expect(birthYearState('', now)).toBe('empty');
    expect(birthYearState('1990', now)).toBe('valid');
    expect(birthYearState('2090', now)).toBe('invalid');
    expect(birthYearState('90', now)).toBe('invalid');
    expect(weightState('58,5')).toBe('valid');
    expect(weightState('5')).toBe('invalid');
    expect(heightState('170')).toBe('valid');
    expect(heightState('300')).toBe('invalid');
    expect(stepLengthState('70')).toBe('valid');
  });
});

describe('bodyStepCanContinue', () => {
  it('butuh minimal satu isian valid dan tidak ada yang tidak valid', () => {
    expect(bodyStepCanContinue('', '')).toBe(false);
    expect(bodyStepCanContinue('60', '')).toBe(true);
    expect(bodyStepCanContinue('', '170')).toBe(true);
    expect(bodyStepCanContinue('60', '170')).toBe(true);
    expect(bodyStepCanContinue('60', '17')).toBe(false);
    expect(bodyStepCanContinue('abc', '170')).toBe(false);
  });
});
