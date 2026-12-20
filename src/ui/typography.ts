import type { TextStyle } from 'react-native';

/**
 * Keluarga font Inter per bobot. Nama = nama berkas .ttf yang ditanam di aplikasi lewat plugin expo-font
 * (app.config.js). Di Android bobot custom font hanya bisa dipilih lewat nama keluarga, bukan fontWeight,
 * jadi SELALU atur bobot dengan fontFamily di bawah ini dan jangan memakai fontWeight bersamanya.
 * Bila build belum memuat fontnya, React Native memakai font sistem sebagai cadangan.
 */
export const inter = {
  regular: 'Inter_400Regular',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

/**
 * Skala teks gaya iOS (Dynamic Type bawaan Apple): ukuran, tinggi baris, dan jarak huruf (tracking)
 * mengikuti pedoman San Francisco, dengan font Inter yang paling mirip dengannya dan tampil sama di
 * iPhone maupun Android.
 *
 * Saat ini dipakai di halaman Sehat saja (uji coba); halaman lain menyusul bila hasilnya cocok.
 */
export const ios = {
  largeTitle: { fontFamily: inter.bold, fontSize: 34, lineHeight: 41, letterSpacing: 0.37 },
  title1: { fontFamily: inter.bold, fontSize: 28, lineHeight: 34, letterSpacing: 0.36 },
  title2: { fontFamily: inter.bold, fontSize: 22, lineHeight: 28, letterSpacing: 0.35 },
  title3: { fontFamily: inter.semibold, fontSize: 20, lineHeight: 25, letterSpacing: 0.38 },
  headline: { fontFamily: inter.semibold, fontSize: 17, lineHeight: 22, letterSpacing: -0.41 },
  subheadline: { fontFamily: inter.regular, fontSize: 15, lineHeight: 20, letterSpacing: -0.24 },
  footnote: { fontFamily: inter.regular, fontSize: 13, lineHeight: 18, letterSpacing: -0.08 },
  caption1: { fontFamily: inter.regular, fontSize: 12, lineHeight: 16, letterSpacing: 0 },
  caption2: { fontFamily: inter.regular, fontSize: 11, lineHeight: 13, letterSpacing: 0.07 },
} as const satisfies Record<string, TextStyle>;

/** Angka besar gaya iOS: Inter tebal, lebar angka sama (tabular), dan tracking sedikit rapat seperti SF Display. */
export function bigNumber(size: number): TextStyle {
  return {
    fontFamily: inter.bold,
    fontSize: size,
    lineHeight: Math.round(size * 1.1),
    letterSpacing: -size * 0.02,
    fontVariant: ['tabular-nums'],
  };
}
