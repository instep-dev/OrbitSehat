import { describe, expect, it, vi } from 'vitest';

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: async () => null, setItem: async () => undefined },
}));

const { DEFAULT_GOALS, isValidSleepHours, isValidStepLevels, parseGoals } = await import('./goals');

describe('isValidStepLevels', () => {
  it('menerima tiga level bulat yang naik tegas', () => {
    expect(isValidStepLevels([3000, 8000, 12000])).toBe(true);
    expect(isValidStepLevels([1000, 5000, 20000])).toBe(true);
  });

  it('menolak urutan tidak naik, nilai sama, jumlah salah, desimal, atau di luar batas', () => {
    expect(isValidStepLevels([8000, 3000, 12000])).toBe(false);
    expect(isValidStepLevels([3000, 3000, 12000])).toBe(false);
    expect(isValidStepLevels([3000, 8000])).toBe(false);
    expect(isValidStepLevels([3000.5, 8000, 12000])).toBe(false);
    expect(isValidStepLevels([100, 8000, 12000])).toBe(false);
    expect(isValidStepLevels([3000, 8000, 500000])).toBe(false);
    expect(isValidStepLevels('x')).toBe(false);
  });
});

describe('isValidSleepHours', () => {
  it('antara 4 dan 12 jam, kelipatan 0,5', () => {
    expect(isValidSleepHours(8)).toBe(true);
    expect(isValidSleepHours(7.5)).toBe(true);
    expect(isValidSleepHours(7.3)).toBe(false);
    expect(isValidSleepHours(3)).toBe(false);
    expect(isValidSleepHours(13)).toBe(false);
  });
});

describe('parseGoals', () => {
  it('bawaan: 3.000 / 8.000 / 12.000 langkah dan 8 jam tidur', () => {
    expect(parseGoals(null)).toEqual(DEFAULT_GOALS);
    expect(DEFAULT_GOALS).toEqual({ stepLevels: [3000, 8000, 12000], sleepHours: 8 });
  });

  it('bagian yang tidak valid kembali ke bawaan, bagian valid dipertahankan', () => {
    expect(parseGoals({ stepLevels: [9000, 1000, 5000], sleepHours: 7 })).toEqual({
      stepLevels: [3000, 8000, 12000],
      sleepHours: 7,
    });
  });

  it('tidak berbagi array dengan DEFAULT_GOALS (mutasi tidak merusak bawaan)', () => {
    const goals = parseGoals(null);
    goals.stepLevels[0] = 1;
    expect(DEFAULT_GOALS.stepLevels[0]).toBe(3000);
  });
});
