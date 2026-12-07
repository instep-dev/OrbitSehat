import { describe, expect, it, vi } from 'vitest';

import { buildFeedbackMailto } from './feedback';
import { DEFAULT_REMOTE_CONFIG, fetchRemoteConfig, parseRemoteConfig } from './remoteConfig';

describe('parseRemoteConfig', () => {
  it('menerima bidang yang valid', () => {
    expect(
      parseRemoteConfig({
        helpUrl: 'https://epicsehat.com/bantuan',
        privacyUrl: 'https://epicsehat.com/privasi',
        termsUrl: 'https://epicsehat.com/syarat',
        feedbackEmail: 'admin@epicsehat.com',
        notes: ['Pembaruan baru tersedia.', '  ', 42],
      }),
    ).toEqual({
      helpUrl: 'https://epicsehat.com/bantuan',
      privacyUrl: 'https://epicsehat.com/privasi',
      termsUrl: 'https://epicsehat.com/syarat',
      feedbackEmail: 'admin@epicsehat.com',
      notes: ['Pembaruan baru tersedia.'],
    });
  });

  it('bidang tidak valid memakai nilai cadangan; hanya https dan email yang wajar diterima', () => {
    const result = parseRemoteConfig({
      helpUrl: 'http://tidak-aman.example',
      privacyUrl: 'javascript:alert(1)',
      termsUrl: 'bukan url',
      feedbackEmail: 'a@b.com?cc=lain@x.com',
    });
    expect(result).toEqual(DEFAULT_REMOTE_CONFIG);
  });

  it('null eksplisit mengosongkan bidang, bidang yang tidak dikirim memakai cadangan', () => {
    const result = parseRemoteConfig({ helpUrl: null }, DEFAULT_REMOTE_CONFIG);
    expect(result.helpUrl).toBeNull();
    expect(result.privacyUrl).toBe(DEFAULT_REMOTE_CONFIG.privacyUrl);
  });

  it('bukan objek -> cadangan; catatan dibatasi jumlah dan panjangnya', () => {
    expect(parseRemoteConfig('x')).toBe(DEFAULT_REMOTE_CONFIG);
    const notes = parseRemoteConfig({ notes: Array.from({ length: 20 }, () => 'a'.repeat(900)) }).notes;
    expect(notes).toHaveLength(10);
    expect(notes[0]).toHaveLength(500);
  });
});

describe('fetchRemoteConfig', () => {
  const ok = (body: unknown) => vi.fn().mockResolvedValue({ ok: true, json: async () => body });

  it('mengambil dari endpoint konfigurasi dan memvalidasi isinya', async () => {
    const fetchImpl = ok({ helpUrl: 'https://epicsehat.com/bantuan' });
    const result = await fetchRemoteConfig('https://api.example.com', DEFAULT_REMOTE_CONFIG, fetchImpl as unknown as typeof fetch);
    expect(fetchImpl).toHaveBeenCalledWith('https://api.example.com/api/v1/orbita/config', expect.any(Object));
    expect(result?.helpUrl).toBe('https://epicsehat.com/bantuan');
  });

  it('gagal (offline, 404, balasan rusak) -> null, bukan galat', async () => {
    const offline = vi.fn().mockRejectedValue(new Error('offline'));
    expect(await fetchRemoteConfig('https://x', DEFAULT_REMOTE_CONFIG, offline as unknown as typeof fetch)).toBeNull();
    const notFound = vi.fn().mockResolvedValue({ ok: false });
    expect(await fetchRemoteConfig('https://x', DEFAULT_REMOTE_CONFIG, notFound as unknown as typeof fetch)).toBeNull();
    expect(await fetchRemoteConfig('https://x', DEFAULT_REMOTE_CONFIG, ok('teks') as unknown as typeof fetch)).toBeNull();
  });
});

describe('buildFeedbackMailto', () => {
  it('berisi versi aplikasi dan keterangan ponsel saja, ter-encode', () => {
    const url = buildFeedbackMailto('admin@epicsehat.com', {
      appName: 'Orbita',
      appVersion: '1.1.0',
      buildNumber: '12',
      os: 'Android 14',
      model: 'Pixel 7',
    });
    expect(url.startsWith('mailto:admin@epicsehat.com?subject=')).toBe(true);
    const decoded = decodeURIComponent(url);
    expect(decoded).toContain('Ulasan Orbita 1.1.0');
    expect(decoded).toContain('Aplikasi: Orbita 1.1.0 (build 12)');
    expect(decoded).toContain('Sistem: Android 14');
    expect(decoded).toContain('Perangkat: Pixel 7');
  });

  it('tanpa model ponsel baris perangkat dihilangkan', () => {
    const url = decodeURIComponent(
      buildFeedbackMailto('a@b.co', { appName: 'Orbita', appVersion: '1', buildNumber: '1', os: 'iOS 18', model: null }),
    );
    expect(url).not.toContain('Perangkat:');
  });
});
