import { describe, expect, it } from 'vitest';

import { pressureSlot } from './scheduledPressure';

describe('pressureSlot', () => {
  it('hanya pada jam 22 dan jam 4', () => {
    expect(pressureSlot(new Date(2026, 11, 24, 22, 0))).toBe('2026-12-24-22');
    expect(pressureSlot(new Date(2026, 11, 24, 4, 59))).toBe('2026-12-24-4');
    expect(pressureSlot(new Date(2026, 11, 24, 23, 0))).toBeNull();
    expect(pressureSlot(new Date(2026, 11, 24, 10, 0))).toBeNull();
  });
});
