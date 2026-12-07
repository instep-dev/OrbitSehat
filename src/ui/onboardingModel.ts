import { isValidBirthYear, isValidHeightCm, isValidStepLengthCm, isValidWeightKg } from '../domain/profileRules';

export type OnboardingStep = 'welcome' | 'gender' | 'birthYear' | 'body' | 'stepLength' | 'bluetooth';

/**
 * Urutan langkah onboarding. Pengguna yang sudah punya perangkat tersimpan
 * (pemasangan lama) hanya mengisi profil: langkah izin Bluetooth dan
 * pasangkan dilewati - izinnya sudah diberikan dan perangkatnya sudah ada.
 * Langkah notifikasi belum ada: jenis notifikasinya belum ditentukan.
 */
export function onboardingSteps(hasStoredDevice: boolean): OnboardingStep[] {
  const profile: OnboardingStep[] = ['welcome', 'gender', 'birthYear', 'body', 'stepLength'];
  return hasStoredDevice ? profile : [...profile, 'bluetooth'];
}

/** Angka dari isian teks; menerima koma desimal ("58,5"). null bila kosong atau bukan angka. */
export function parseNumberInput(text: string): number | null {
  const cleaned = text.trim().replace(',', '.');
  if (cleaned === '' || !/^\d+(\.\d+)?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

export type FieldState = 'empty' | 'valid' | 'invalid';

export function fieldState<T extends number>(text: string, isValid: (value: unknown) => value is T): FieldState {
  if (text.trim() === '') return 'empty';
  const value = parseNumberInput(text);
  return value !== null && isValid(value) ? 'valid' : 'invalid';
}

export const birthYearState = (text: string, now: Date = new Date()): FieldState =>
  fieldState(text, (value): value is number => isValidBirthYear(value, now));
export const weightState = (text: string) => fieldState(text, isValidWeightKg);
export const heightState = (text: string) => fieldState(text, isValidHeightCm);
export const stepLengthState = (text: string) => fieldState(text, isValidStepLengthCm);

/** Langkah "berat & tinggi": setiap isian harus kosong atau valid, dan minimal satu terisi. */
export function bodyStepCanContinue(weightText: string, heightText: string): boolean {
  const states = [weightState(weightText), heightState(heightText)];
  return !states.includes('invalid') && states.includes('valid');
}
