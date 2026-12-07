import { describe, expect, it } from 'vitest';

import { hasParameter } from './capabilities';

describe('parameter opsional per perangkat', () => {
  it('tekanan darah hanya untuk perangkat yang bisa mengukurnya', () => {
    expect(hasParameter('airfit', 'pressure')).toBe(true);
    expect(hasParameter('veepoo', 'pressure')).toBe(true);
    expect(hasParameter('fitband-a', 'pressure')).toBe(false);
    expect(hasParameter('ycbt', 'pressure')).toBe(false);
    expect(hasParameter('rwring', 'pressure')).toBe(false);
    expect(hasParameter(null, 'pressure')).toBe(false);
  });

  it('belum ada perangkat dengan suhu', () => {
    expect(hasParameter('rwring', 'temperature')).toBe(false);
    expect(hasParameter('airfit', 'temperature')).toBe(false);
  });
});
