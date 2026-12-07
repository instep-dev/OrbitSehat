export interface ActivityLevel {
  label: string;
  /** 0 = belum mencapai level 1, 3 = level tertinggi tercapai. */
  level: 0 | 1 | 2 | 3;
  /** Target langkah level berikutnya; null bila level tertinggi sudah tercapai. */
  nextTarget: number | null;
}

const LABELS = ['Tidak terlalu aktif', 'Cukup aktif', 'Aktif', 'Sangat aktif'] as const;

/** Level aktivitas dari jumlah langkah dan tiga ambang level (bawaan 3.000 / 8.000 / 12.000). */
export function activityLevel(steps: number, levels: readonly [number, number, number]): ActivityLevel {
  const level = levels.filter((threshold) => steps >= threshold).length as 0 | 1 | 2 | 3;
  return { label: LABELS[level], level, nextTarget: level === 3 ? null : levels[level] };
}
