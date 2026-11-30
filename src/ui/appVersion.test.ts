import { describe, expect, it } from 'vitest';

import { describeAppVersion } from './appVersion';

const at = new Date(2026, 10, 29, 21, 28);

describe('info versi aplikasi', () => {
  it('update OTA: menampilkan awal ID, waktu, dan saluran', () => {
    expect(
      describeAppVersion('1.0.0', {
        updateId: '69546d57-9a52-4129-a964-d0d4a14cb04b',
        isEmbeddedLaunch: false,
        createdAt: at,
        channel: 'preview',
      }),
    ).toEqual({ headline: 'OrbitSehat 1.0.0 · update OTA', detail: '69546d57 · 29/11/2026 21.28 · saluran preview' });
  });

  it('kode bawaan APK: mengingatkan bahwa update dipakai setelah dibuka ulang', () => {
    const result = describeAppVersion('1.0.0', { updateId: null, isEmbeddedLaunch: true, createdAt: at, channel: 'preview' });
    expect(result.headline).toBe('OrbitSehat 1.0.0 · kode bawaan APK');
    expect(result.detail).toContain('APK dibuat 29/11/2026 21.28');
    expect(result.detail).toContain('dibuka ulang');
  });

  it('mode pengembangan: bukan APK bawaan maupun update', () => {
    expect(describeAppVersion('1.0.0', { updateId: null, isEmbeddedLaunch: false, createdAt: null, channel: null })).toEqual({
      headline: 'OrbitSehat 1.0.0 · mode pengembangan',
      detail: '',
    });
  });

  it('bagian yang tidak diketahui dilewati tanpa teks kosong yang janggal', () => {
    expect(describeAppVersion(null, { updateId: 'abcdef1234', isEmbeddedLaunch: false, createdAt: null, channel: null })).toEqual({
      headline: 'OrbitSehat ? · update OTA',
      detail: 'abcdef12',
    });
  });
});
