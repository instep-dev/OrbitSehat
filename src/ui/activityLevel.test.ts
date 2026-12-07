import { describe, expect, it } from 'vitest';

import { activityLevel } from './activityLevel';

const levels = [3000, 8000, 12000] as const;

describe('activityLevel', () => {
  it('level naik mengikuti ambang dan target berikutnya menyesuaikan', () => {
    expect(activityLevel(0, levels)).toEqual({ label: 'Tidak terlalu aktif', level: 0, nextTarget: 3000 });
    expect(activityLevel(2999, levels)).toMatchObject({ level: 0, nextTarget: 3000 });
    expect(activityLevel(3000, levels)).toEqual({ label: 'Cukup aktif', level: 1, nextTarget: 8000 });
    expect(activityLevel(7999, levels)).toMatchObject({ level: 1, nextTarget: 8000 });
    expect(activityLevel(8000, levels)).toEqual({ label: 'Aktif', level: 2, nextTarget: 12000 });
  });

  it('setelah level 3 tidak ada target berikutnya', () => {
    expect(activityLevel(12000, levels)).toEqual({ label: 'Sangat aktif', level: 3, nextTarget: null });
    expect(activityLevel(30000, levels)).toMatchObject({ level: 3, nextTarget: null });
  });

  it('memakai ambang yang diatur pengguna', () => {
    expect(activityLevel(5000, [2000, 5000, 9000])).toMatchObject({ level: 2, nextTarget: 9000 });
  });
});
