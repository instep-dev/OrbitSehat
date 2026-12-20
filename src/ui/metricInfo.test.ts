import { describe, expect, it } from 'vitest';

import { metricInfo } from './metricInfo';

describe('metricInfo', () => {
  it('semua parameter Jurnal punya info tambahan', () => {
    for (const key of ['activity', 'heart', 'hrv', 'spo2', 'stress', 'sleep'] as const) {
      const blocks = metricInfo(key);
      expect(blocks, key).not.toBeNull();
      expect(blocks!.length).toBeGreaterThan(0);
      expect(blocks!.every((block) => block.text.trim() !== '')).toBe(true);
    }
  });

  it('tekanan darah tidak punya info (tidak tampil di Jurnal)', () => {
    expect(metricInfo('pressure')).toBeNull();
  });

  it('rentang SpO2 memuat tiga warna', () => {
    const ranges = (metricInfo('spo2') ?? []).filter((block) => block.kind === 'range');
    expect(ranges).toHaveLength(3);
  });
});
