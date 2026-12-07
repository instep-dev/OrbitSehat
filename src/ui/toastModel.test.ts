import { describe, expect, it } from 'vitest';

import { DEFAULT_TTL_MS, resolveTtl } from './toastModel';

describe('resolveTtl', () => {
  it('memakai bawaan per tingkat', () => {
    expect(resolveTtl('success')).toBe(DEFAULT_TTL_MS.success);
    expect(resolveTtl('error')).toBeGreaterThan(resolveTtl('success') ?? 0);
  });

  it('nilai eksplisit menang atas bawaan', () => {
    expect(resolveTtl('info', 1500)).toBe(1500);
  });

  it('0 berarti tidak hilang sendiri', () => {
    expect(resolveTtl('warning', 0)).toBeNull();
  });
});
