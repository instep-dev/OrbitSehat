import { DEFAULT_GOALS, GOAL_LIMITS, isValidSleepHours, isValidStepLevels, type Goals } from '../domain/goalsRules';
import {
  PROFILE_LIMITS,
  isValidBirthYear,
  isValidHeightCm,
  isValidStepLengthCm,
  isValidWeightKg,
  type Gender,
  type UserProfile,
} from '../domain/profileRules';
import type { IconName } from './metrics';
import { parseNumberInput } from './onboardingModel';

export type ProfileFieldKey = 'birthYear' | 'weightKg' | 'heightCm' | 'stepLengthCm';
export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

const FIELD_RULES: Record<ProfileFieldKey, { isValid: (value: number, now: Date) => boolean; error: string }> = {
  birthYear: {
    isValid: (value, now) => isValidBirthYear(value, now),
    error: `Masukkan tahun lahir 4 digit yang valid (${PROFILE_LIMITS.birthYearMin} sampai tahun ini).`,
  },
  weightKg: {
    isValid: (value) => isValidWeightKg(value),
    error: `Berat badan harus antara ${PROFILE_LIMITS.weightKg.min} dan ${PROFILE_LIMITS.weightKg.max} kg.`,
  },
  heightCm: {
    isValid: (value) => isValidHeightCm(value),
    error: `Tinggi badan harus antara ${PROFILE_LIMITS.heightCm.min} dan ${PROFILE_LIMITS.heightCm.max} cm.`,
  },
  stepLengthCm: {
    isValid: (value) => isValidStepLengthCm(value),
    error: `Panjang langkah harus antara ${PROFILE_LIMITS.stepLengthCm.min} dan ${PROFILE_LIMITS.stepLengthCm.max} cm.`,
  },
};

/** Isian satu bidang profil (teks) -> angka valid, atau pesan galat yang bisa langsung ditampilkan. */
export function parseProfileField(key: ProfileFieldKey, text: string, now: Date = new Date()): ParseResult<number> {
  const rule = FIELD_RULES[key];
  const value = parseNumberInput(text);
  return value !== null && rule.isValid(value, now) ? { ok: true, value } : { ok: false, error: rule.error };
}

/** Tiga isian level langkah -> level valid (bulat, dalam batas, naik tegas). */
export function parseStepLevels(texts: string[]): ParseResult<[number, number, number]> {
  const values = texts.map((text) => parseNumberInput(text));
  if (values.length !== 3 || values.some((value) => value === null || !Number.isInteger(value))) {
    return { ok: false, error: 'Isi ketiga level dengan bilangan bulat.' };
  }
  if (values.some((value) => (value as number) < GOAL_LIMITS.stepsMin || (value as number) > GOAL_LIMITS.stepsMax)) {
    return {
      ok: false,
      error: `Setiap level harus antara ${formatNumber(GOAL_LIMITS.stepsMin)} dan ${formatNumber(GOAL_LIMITS.stepsMax)} langkah.`,
    };
  }
  if (!isValidStepLevels(values)) {
    return { ok: false, error: 'Level harus naik: level 2 lebih besar dari level 1, dan level 3 lebih besar dari level 2.' };
  }
  return { ok: true, value: values };
}

export function parseSleepHours(text: string): ParseResult<number> {
  const value = parseNumberInput(text);
  if (value !== null && isValidSleepHours(value)) return { ok: true, value };
  return {
    ok: false,
    error: `Target tidur harus antara ${GOAL_LIMITS.sleepHoursMin} dan ${GOAL_LIMITS.sleepHoursMax} jam, kelipatan 0,5.`,
  };
}

/** Angka dengan pemisah ribuan titik dan desimal koma (format Indonesia), tanpa bergantung pada Intl di mesin JS. */
export function formatNumber(value: number): string {
  const [whole, fraction] = String(value).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return fraction ? `${grouped},${fraction}` : grouped;
}

export const NOT_SET = 'Belum diisi';

export function genderLabel(gender: Gender | null): string {
  return gender === 'male' ? 'Pria' : gender === 'female' ? 'Wanita' : NOT_SET;
}

/** Nilai profil untuk ditampilkan di baris menu. */
export function formatProfileValue(profile: UserProfile, key: 'gender' | ProfileFieldKey): string {
  if (key === 'gender') return genderLabel(profile.gender);
  const value = profile[key];
  if (value === null) return NOT_SET;
  if (key === 'birthYear') return String(value);
  return `${formatNumber(value)} ${key === 'weightKg' ? 'kg' : 'cm'}`;
}

export function formatStepLevels(goals: Goals): string {
  return goals.stepLevels.map(formatNumber).join(' / ');
}

export function formatSleepGoal(goals: Goals): string {
  return `${formatNumber(goals.sleepHours)} jam`;
}

export const DEFAULT_STEP_LEVEL_TEXTS = DEFAULT_GOALS.stepLevels.map(String);

const BATTERY_ICONS: IconName[] = [
  'battery-outline',
  'battery-10',
  'battery-20',
  'battery-30',
  'battery-40',
  'battery-50',
  'battery-60',
  'battery-70',
  'battery-80',
  'battery-90',
  'battery',
];

/** Ikon baterai menurut persentase (per 10%); sedang diisi memakai ikon pengisian. */
export function batteryIconName(percent: number, charging: boolean): IconName {
  if (charging) return 'battery-charging';
  const bucket = Math.min(10, Math.max(0, Math.round(percent / 10)));
  return BATTERY_ICONS[bucket];
}
