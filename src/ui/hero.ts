import type { Gender } from '../domain/profileRules';

export type HeroKey = 'female' | 'male';

/**
 * Gambar hero halaman Sehat. Jenis kelamin belum diisi (onboarding dilewati):
 * gantian per tanggal supaya tidak berubah setiap kali app dibuka.
 */
export function heroKeyFor(gender: Gender | null, now: Date = new Date()): HeroKey {
  if (gender === 'female' || gender === 'male') return gender;
  return now.getDate() % 2 === 0 ? 'female' : 'male';
}
