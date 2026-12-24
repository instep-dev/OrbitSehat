import { dateKeyOfOffset } from './dayKey';

/**
 * Jam pengukuran tekanan darah terjadwal (waktu lokal). Rentangnya satu jam
 * penuh (22.00-22.59 dan 04.00-04.59) karena tugas latar belakang tidak presisi;
 * di dalam rentang itu dicoba lagi tiap putaran sampai satu kali berhasil.
 */
export const PRESSURE_HOURS = [22, 4];

/** Penanda rentang yang sedang berlangsung, mis. "2026-12-24-22"; null di luar jadwal. */
export function pressureSlot(now: Date): string | null {
  const hour = now.getHours();
  return PRESSURE_HOURS.includes(hour) ? `${dateKeyOfOffset(0, now)}-${hour}` : null;
}
