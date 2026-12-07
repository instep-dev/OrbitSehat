// Model toast murni (tanpa React) supaya bisa diuji. Komponennya ada di Toast.tsx,
// state-nya di src/hooks/useToast.ts.

export type ToastLevel = 'info' | 'success' | 'warning' | 'error';

export interface ToastState {
  text: string;
  level: ToastLevel;
}

/** Berapa lama toast tampil sebelum hilang sendiri; galat paling lama karena pengguna perlu sempat membacanya. */
export const DEFAULT_TTL_MS: Record<ToastLevel, number> = {
  info: 6_000,
  success: 4_000,
  warning: 8_000,
  error: 10_000,
};

/**
 * `ttlMs` eksplisit menang; 0 = tetap tampil sampai dihapus (mis. "Menunggu
 * sinkronisasi latar belakang..." yang dihapus kode saat selesai). Mengembalikan
 * null bila toast tidak boleh hilang sendiri.
 */
export function resolveTtl(level: ToastLevel, ttlMs?: number): number | null {
  const ttl = ttlMs ?? DEFAULT_TTL_MS[level];
  return ttl > 0 ? ttl : null;
}
