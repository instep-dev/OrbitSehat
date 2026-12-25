import type { Position, ProgramStatus } from '../../api/wellness';

export const STATUS_LABEL: Record<ProgramStatus, string> = {
  DRAFT: 'Belum mulai',
  ACTIVE: 'Sedang berjalan',
  VERIFYING: 'Verifikasi pemenang',
  FINALIZED: 'Selesai',
};

const BREAKDOWN_LABEL: Record<string, string> = {
  SYNC: 'Sinkron smartwatch',
  STEPS: 'Langkah',
  STEPS_10K: 'Bonus target langkah',
  EXERCISE: 'Olahraga',
  EXERCISE_INTENSITY: 'Bonus intensitas tinggi',
  SLEEP: 'Tidur cukup',
  CHECKIN: 'Check-in',
  INDICATOR: 'Indikator kesehatan',
  MEAL_PHOTO: 'Foto makanan',
};

/**
 * Sumber poin yang dipakai program, termasuk yang masih nol, supaya pasien tahu apa yang bisa dikejar.
 * `components` = sumber yang berbobot di aturan program; yang tidak ada di daftar disembunyikan kecuali
 * sudah terlanjur memberi poin. Server lama tidak mengirimnya - semua ditampilkan.
 */
export const breakdownRows = (breakdown: Record<string, number>, fullTeamBonus: number, components?: string[] | null) =>
  [
    ...Object.entries(BREAKDOWN_LABEL).map(([key, label]) => ({ key, label, points: breakdown[key] ?? 0 })),
    { key: 'FULL_TEAM', label: 'Bonus Full Team', points: fullTeamBonus },
  ]
    .filter((row) => !components || components.includes(row.key) || row.points > 0)
    .map(({ label, points }) => ({ label, points }));

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** "2026-12-22" menjadi "22 Des 2026", tanpa konversi zona waktu. */
export function formatDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  return MONTHS[month - 1] ? `${date} ${MONTHS[month - 1]} ${year}` : day;
}

export function rankText(position: Position): string {
  const parts = [
    position.individualRank ? `peringkat ${position.individualRank} dari ${position.individualCount}` : null,
    position.teamRank ? `tim #${position.teamRank} dari ${position.teamCount}` : null,
  ].filter(Boolean);
  return parts.join(' · ') || 'belum berperingkat';
}

/** "Tim Rajawali · peringkat 2 dari 10 minggu ini" untuk kartu di halaman Sehat. */
export const teamRankText = (teamName: string, week: Position) =>
  week.teamRank
    ? `${teamName} · peringkat ${week.teamRank} dari ${week.teamCount} tim minggu ini`
    : `${teamName} · belum berperingkat minggu ini`;
