// Aturan profil pengguna (tipe, batas, validasi) - murni, tanpa penyimpanan,
// supaya bisa dipakai dan diuji tanpa modul native. Penyimpanannya di
// src/storage/profile.ts.

export type Gender = 'male' | 'female';

export interface UserProfile {
  gender: Gender | null;
  birthYear: number | null;
  weightKg: number | null;
  heightCm: number | null;
  /** Estimasi panjang langkah (cm). */
  stepLengthCm: number | null;
  /** Onboarding sudah diselesaikan (atau dilewati) - tidak ditampilkan lagi. */
  onboardingDone: boolean;
}

export const EMPTY_PROFILE: UserProfile = {
  gender: null,
  birthYear: null,
  weightKg: null,
  heightCm: null,
  stepLengthCm: null,
  onboardingDone: false,
};

export const PROFILE_LIMITS = {
  birthYearMin: 1900,
  weightKg: { min: 20, max: 300 },
  heightCm: { min: 80, max: 250 },
  stepLengthCm: { min: 20, max: 150 },
} as const;

const within = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

export const isValidBirthYear = (value: unknown, now: Date = new Date()): value is number =>
  within(value, PROFILE_LIMITS.birthYearMin, now.getFullYear()) && Number.isInteger(value);

export const isValidWeightKg = (value: unknown): value is number =>
  within(value, PROFILE_LIMITS.weightKg.min, PROFILE_LIMITS.weightKg.max);

export const isValidHeightCm = (value: unknown): value is number =>
  within(value, PROFILE_LIMITS.heightCm.min, PROFILE_LIMITS.heightCm.max);

export const isValidStepLengthCm = (value: unknown): value is number =>
  within(value, PROFILE_LIMITS.stepLengthCm.min, PROFILE_LIMITS.stepLengthCm.max);

/** Ubah apa pun menjadi profil yang valid; bidang yang tidak lolos validasi menjadi null. */
export function parseProfile(raw: unknown, now: Date = new Date()): UserProfile {
  if (typeof raw !== 'object' || raw === null) return { ...EMPTY_PROFILE };
  const input = raw as Record<string, unknown>;
  return {
    gender: input.gender === 'male' || input.gender === 'female' ? input.gender : null,
    birthYear: isValidBirthYear(input.birthYear, now) ? input.birthYear : null,
    weightKg: isValidWeightKg(input.weightKg) ? input.weightKg : null,
    heightCm: isValidHeightCm(input.heightCm) ? input.heightCm : null,
    stepLengthCm: isValidStepLengthCm(input.stepLengthCm) ? input.stepLengthCm : null,
    onboardingDone: input.onboardingDone === true,
  };
}

/** Perkiraan umum panjang langkah dari tinggi badan: tinggi x 0,415 (pria) atau x 0,413 (wanita), dibulatkan. */
export function defaultStepLengthCm(heightCm: number, gender: Gender | null): number {
  return Math.round(heightCm * (gender === 'female' ? 0.413 : 0.415));
}

export function ageOf(birthYear: number, now: Date = new Date()): number {
  return now.getFullYear() - birthYear;
}

