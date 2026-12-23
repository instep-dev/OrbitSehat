// Palet aplikasi. Tiap metrik punya satu warna aksen dan gradasi kartu dari
// putih ke versi pucat warna itu.

export interface Tone {
  accent: string;
  /** Teks di atas warna pucat. */
  ink: string;
  gradient: string;
  track: string;
}

const tone = (accent: string, ink: string, pale: string, track: string): Tone => ({
  accent,
  ink,
  gradient: `linear-gradient(135deg, #ffffff 0%, #ffffff 30%, ${pale} 100%)`,
  track,
});

export const tones = {
  activity: tone('#1f9d55', '#14532d', '#d9f5e3', '#c2ecd1'),
  heart: tone('#d6336c', '#7a1338', '#ffe0e6', '#ffc9d3'),
  spo2: tone('#1c6dd0', '#123f7a', '#dbe9ff', '#c3d9fb'),
  hrv: tone('#6741d9', '#3b2385', '#e8e1ff', '#d6caff'),
  stress: tone('#e8890c', '#7a4504', '#ffedcc', '#ffdfa6'),
  pressure: tone('#0c8f8a', '#07504d', '#d4f3f0', '#b9e9e5'),
  sleep: tone('#3b4cca', '#1f2a7a', '#dfe3ff', '#c9cffb'),
  neutral: tone('#3d5a80', '#10243e', '#e4ebf5', '#d3deec'),
  /** Nuansa emas untuk kartu Achievement. */
  gold: tone('#b8860b', '#6b4a00', '#f6d77a', '#f1cf6a'),
} as const;

/** Latar halaman Sehat (krem). */
export const sehatBackground = '#F3F1E2';

export const colors = {
  background: '#f2f5fa',
  ink: '#10243e',
  muted: '#5b6b82',
  faint: '#8a97ab',
  surface: '#ffffff',
  border: '#e1e7f0',
  danger: '#b3261e',
  dangerSurface: '#fdecea',
  /** Tombol Putuskan perangkat dan Sign Out. */
  disconnect: '#e86a97',
};

/** Latar kartu Leaderboard/Pencapaian: emas di bawah, memudar ke putih di atas. */
export const goldRise = 'linear-gradient(0deg, #f1cf6a 0%, #fbe9ad 45%, #ffffff 100%)';

export const heroGradient = 'linear-gradient(160deg, #ffffff 0%, #e6efff 55%, #d5e4ff 100%)';

/** Warna brand OrbitSehat - lihat memori "orbitsehat brand colors". */
export const brand = {
  mint: '#91FAD3',
  navy: '#1F3A5F',
};
