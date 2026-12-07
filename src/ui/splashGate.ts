/** Splash tampil paling sebentar 1 detik (supaya tidak berkedip) dan paling lama 2 detik. */
export const SPLASH_MIN_MS = 1_000;
export const SPLASH_MAX_MS = 2_000;

/**
 * Kapan splash boleh ditutup: setelah batas maksimal apa pun keadaannya, atau
 * setelah batas minimal bila data lokal sudah dibaca DAN percobaan sambung
 * pertama sudah selesai (tersambung, gagal, atau tidak ada yang disambung) -
 * jadi lamanya mengikuti proses koneksi, di antara 1 dan 2 detik.
 */
export function shouldHideSplash(state: {
  minElapsed: boolean;
  maxElapsed: boolean;
  dataReady: boolean;
  connectionSettled: boolean;
}): boolean {
  return state.maxElapsed || (state.minElapsed && state.dataReady && state.connectionSettled);
}
