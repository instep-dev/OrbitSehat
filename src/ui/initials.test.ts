import { describe, expect, it } from 'vitest';

import { initialsOf } from './initials';

describe('initialsOf', () => {
  it('memakai huruf pertama dari dua kata pertama', () => {
    expect(initialsOf('Budi Santoso')).toBe('BS');
    expect(initialsOf('siti nur aisyah')).toBe('SN');
  });

  it('satu kata menghasilkan satu huruf, spasi berlebih diabaikan', () => {
    expect(initialsOf('  Budi  ')).toBe('B');
    expect(initialsOf('  Budi    Santoso ')).toBe('BS');
  });

  it('nama kosong menghasilkan tanda tanya', () => {
    expect(initialsOf('')).toBe('?');
    expect(initialsOf('   ')).toBe('?');
  });
});
