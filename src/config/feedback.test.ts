import { describe, expect, it } from 'vitest';

import { buildFeedbackMailto } from './feedback';

const ctx = { appName: 'Orbita', appVersion: '1.1.0', buildNumber: '12', os: 'Android 14', model: 'Pixel 7' };

describe('buildFeedbackMailto', () => {
  it('memuat alamat, subjek, dan keterangan ponsel yang di-encode', () => {
    const url = buildFeedbackMailto('admin@example.com', ctx);
    expect(url.startsWith('mailto:admin@example.com?subject=')).toBe(true);
    const body = decodeURIComponent(url.split('&body=')[1]);
    expect(body).toContain('Orbita 1.1.0 (build 12)');
    expect(body).toContain('Android 14');
    expect(body).toContain('Pixel 7');
  });

  it('tanpa model: baris Perangkat tidak ada', () => {
    const body = decodeURIComponent(buildFeedbackMailto('a@b.co', { ...ctx, model: null }).split('&body=')[1]);
    expect(body).not.toContain('Perangkat:');
  });
});
