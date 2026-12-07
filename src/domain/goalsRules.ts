// Aturan target pengguna (tipe, batas, validasi) - murni, tanpa penyimpanan.
// Penyimpanannya di src/storage/goals.ts.

export interface Goals {
  /** Target langkah harian untuk level 1-3, urut naik. */
  stepLevels: [number, number, number];
  /** Target tidur per malam, dalam jam. */
  sleepHours: number;
}

export const DEFAULT_GOALS: Goals = { stepLevels: [3000, 8000, 12000], sleepHours: 8 };

export const GOAL_LIMITS = {
  stepsMin: 500,
  stepsMax: 100_000,
  sleepHoursMin: 4,
  sleepHoursMax: 12,
} as const;

/** Tiga level, bilangan bulat dalam batas, dan naik tegas (level 2 > level 1, level 3 > level 2). */
export function isValidStepLevels(levels: unknown): levels is [number, number, number] {
  return (
    Array.isArray(levels) &&
    levels.length === 3 &&
    levels.every(
      (level) =>
        typeof level === 'number' &&
        Number.isInteger(level) &&
        level >= GOAL_LIMITS.stepsMin &&
        level <= GOAL_LIMITS.stepsMax,
    ) &&
    levels[0] < levels[1] &&
    levels[1] < levels[2]
  );
}

/** Jam tidur dalam batas, kelipatan 0,5. */
export function isValidSleepHours(hours: unknown): hours is number {
  return (
    typeof hours === 'number' &&
    Number.isFinite(hours) &&
    hours >= GOAL_LIMITS.sleepHoursMin &&
    hours <= GOAL_LIMITS.sleepHoursMax &&
    Number.isInteger(hours * 2)
  );
}

/** Ubah apa pun menjadi target yang valid; bagian yang tidak lolos kembali ke bawaan. */
export function parseGoals(raw: unknown): Goals {
  const input = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  return {
    stepLevels: isValidStepLevels(input.stepLevels) ? [...input.stepLevels] : [...DEFAULT_GOALS.stepLevels],
    sleepHours: isValidSleepHours(input.sleepHours) ? input.sleepHours : DEFAULT_GOALS.sleepHours,
  };
}

