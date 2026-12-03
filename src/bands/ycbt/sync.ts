import type { DaySnapshot } from '../../domain/DaySnapshot';
import { buildDay } from './history';
import type { YcbtTransport } from './transport';

/** Hari selain hari ini memakai riwayat yang sama selama 5 menit - cincin selalu mengirim semuanya sekaligus. */
const HISTORY_REUSE_MS = 5 * 60 * 1000;

/**
 * dayOffset 0 = hari ini, 1 = kemarin, dst. Hari ini selalu mengunduh ulang
 * (dipanggil juga sesudah pengukuran manual supaya hasilnya langsung terlihat).
 */
export async function fetchYcbtDay(client: YcbtTransport, dayOffset: number): Promise<DaySnapshot> {
  const history = await client.readHistory(dayOffset === 0 ? 0 : HISTORY_REUSE_MS);
  return buildDay(history, dayOffset, new Date());
}
