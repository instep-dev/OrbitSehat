import { describe, expect, it } from 'vitest';

import { SPLASH_MAX_MS, SPLASH_MIN_MS, shouldHideSplash } from './splashGate';

const base = { minElapsed: false, maxElapsed: false, dataReady: false, connectionSettled: false };

describe('shouldHideSplash', () => {
  it('batas waktu: 1 detik minimal, 2 detik maksimal', () => {
    expect(SPLASH_MIN_MS).toBe(1000);
    expect(SPLASH_MAX_MS).toBe(2000);
  });

  it('belum 1 detik: tetap tampil walau semuanya sudah siap', () => {
    expect(shouldHideSplash({ ...base, dataReady: true, connectionSettled: true })).toBe(false);
  });

  it('setelah 1 detik: tutup bila data siap dan koneksi sudah selesai', () => {
    expect(shouldHideSplash({ minElapsed: true, maxElapsed: false, dataReady: true, connectionSettled: true })).toBe(true);
  });

  it('setelah 1 detik tapi koneksi belum selesai atau data belum siap: tunggu', () => {
    expect(shouldHideSplash({ minElapsed: true, maxElapsed: false, dataReady: true, connectionSettled: false })).toBe(false);
    expect(shouldHideSplash({ minElapsed: true, maxElapsed: false, dataReady: false, connectionSettled: true })).toBe(false);
  });

  it('setelah 2 detik: selalu tutup', () => {
    expect(shouldHideSplash({ minElapsed: true, maxElapsed: true, dataReady: false, connectionSettled: false })).toBe(true);
  });
});
