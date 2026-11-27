import type { BandSession } from '../bands/types';

export type { DaySnapshot } from '../domain/DaySnapshot';

/** dayOffset 0 = hari ini, 1 = kemarin, dst. Perangkat menyimpan sekitar 7 hari. */
export function syncDay(session: BandSession, dayOffset: number) {
  return session.fetchDay(dayOffset);
}
