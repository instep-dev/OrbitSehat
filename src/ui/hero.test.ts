import { describe, expect, it } from 'vitest';

import { heroKeyFor } from './hero';

describe('heroKeyFor', () => {
  it('mengikuti jenis kelamin bila diketahui', () => {
    expect(heroKeyFor('female', new Date(2026, 11, 7))).toBe('female');
    expect(heroKeyFor('male', new Date(2026, 11, 6))).toBe('male');
  });

  it('belum diketahui: gantian per tanggal, stabil dalam sehari', () => {
    expect(heroKeyFor(null, new Date(2026, 11, 6, 8))).toBe('female');
    expect(heroKeyFor(null, new Date(2026, 11, 6, 22))).toBe('female');
    expect(heroKeyFor(null, new Date(2026, 11, 7))).toBe('male');
  });
});
