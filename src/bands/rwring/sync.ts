import type { DaySnapshot } from '../../domain/DaySnapshot';
import { buildDay } from './history';
import type { RwRingTransport } from './transport';

/** Hari selain hari ini memakai simpanan yang sama selama 5 menit tanpa membaca cincin lagi. */
const HISTORY_REUSE_MS = 5 * 60 * 1000;

/**
 * dayOffset 0 = hari ini, 1 = kemarin, dst. Hari ini selalu menarik data baru
 * dari cincin; hari lain dibangun dari simpanan rekaman di ponsel (cincin sudah
 * menghapus riwayat yang pernah dibaca, jadi simpanan itulah sumber utamanya).
 */
export async function fetchRwRingDay(client: RwRingTransport, dayOffset: number): Promise<DaySnapshot> {
  const store = await client.syncHistory(dayOffset === 0 ? 0 : HISTORY_REUSE_MS);
  return buildDay(store, dayOffset, new Date());
}
