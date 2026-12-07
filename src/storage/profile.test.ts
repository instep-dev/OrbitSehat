import { describe, expect, it, vi } from 'vitest';

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: async () => null, setItem: async () => undefined },
}));

const { EMPTY_PROFILE, ageOf, defaultStepLengthCm, isValidBirthYear, parseProfile } = await import('./profile');

const now = new Date(2026, 11, 6);

describe('parseProfile', () => {
  it('menerima profil yang valid apa adanya', () => {
    const profile = {
      gender: 'female',
      birthYear: 1990,
      weightKg: 58.5,
      heightCm: 160,
      stepLengthCm: 66,
      onboardingDone: true,
    };
    expect(parseProfile(profile, now)).toEqual(profile);
  });

  it('bidang di luar batas atau salah tipe menjadi null, bidang lain tetap', () => {
    const parsed = parseProfile(
      { gender: 'x', birthYear: 1850, weightKg: 'berat', heightCm: 160, stepLengthCm: 400, onboardingDone: 'ya' },
      now,
    );
    expect(parsed).toEqual({ ...EMPTY_PROFILE, heightCm: 160 });
  });

  it('bukan objek -> profil kosong', () => {
    expect(parseProfile(null, now)).toEqual(EMPTY_PROFILE);
    expect(parseProfile('x', now)).toEqual(EMPTY_PROFILE);
  });
});

describe('isValidBirthYear', () => {
  it('bulat, antara 1900 dan tahun ini', () => {
    expect(isValidBirthYear(2026, now)).toBe(true);
    expect(isValidBirthYear(2027, now)).toBe(false);
    expect(isValidBirthYear(1990.5, now)).toBe(false);
    expect(isValidBirthYear(1899, now)).toBe(false);
  });
});

describe('defaultStepLengthCm', () => {
  it('tinggi x 0,415 untuk pria dan x 0,413 untuk wanita, dibulatkan', () => {
    expect(defaultStepLengthCm(170, 'male')).toBe(71);
    expect(defaultStepLengthCm(160, 'female')).toBe(66);
  });

  it('jenis kelamin belum diisi memakai rumus pria', () => {
    expect(defaultStepLengthCm(170, null)).toBe(71);
  });
});

describe('ageOf', () => {
  it('selisih tahun', () => {
    expect(ageOf(1990, now)).toBe(36);
  });
});
