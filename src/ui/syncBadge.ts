import type { Phase } from '../hooks/useDeviceConnection';

export type SyncBadgeState = { kind: 'hidden' } | { kind: 'syncing' } | { kind: 'done'; atMs: number };

/** Berapa lama badge hijau "Tersinkron" tampil. */
export const SYNC_DONE_VISIBLE_MS = 3_000;

/**
 * Badge sesudah sinkronisasi selesai: hijau bila data hari ini benar-benar
 * baru (waktu sinkron terakhir berubah), selain itu hilang - sinkronisasi hari
 * lain atau yang gagal (galatnya sudah tampil sebagai toast) tidak diberi tanda "berhasil".
 */
export function endSyncBadge(startLastSyncedMs: number | null, endLastSyncedMs: number | null): SyncBadgeState {
  if (endLastSyncedMs !== null && endLastSyncedMs !== startLastSyncedMs) return { kind: 'done', atMs: endLastSyncedMs };
  return { kind: 'hidden' };
}

export interface StatusBadgeModel {
  tone: 'busy' | 'done' | 'offline';
  text: string;
  action: { label: string; type: 'reconnect' | 'pair' } | null;
}

const pad = (n: number) => String(n).padStart(2, '0');
const clockOf = (ms: number) => {
  const date = new Date(ms);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/**
 * Apa yang ditampilkan di badge atas halaman Sehat. Prioritas: menyinkronkan >
 * baru selesai > menyambungkan/mencari > tidak terhubung. Tersambung dan tidak
 * sedang menyinkronkan -> tidak ada badge.
 */
export function statusBadgeModel(input: {
  sync: SyncBadgeState;
  phase: Phase;
  deviceName: string;
  hasStoredDevice: boolean;
  lastSyncedMs: number | null;
}): StatusBadgeModel | null {
  if (input.sync.kind === 'syncing') {
    return { tone: 'busy', text: 'Menyinkronkan data dari perangkat...', action: null };
  }
  if (input.sync.kind === 'done') {
    return { tone: 'done', text: `Tersinkron ${clockOf(input.sync.atMs)}`, action: null };
  }
  if (input.phase === 'connecting') {
    return {
      tone: 'busy',
      text: `Menyambungkan${input.deviceName ? ` ke ${input.deviceName}` : ''}...`,
      action: null,
    };
  }
  if (input.phase === 'scanning') return { tone: 'busy', text: 'Mencari perangkat...', action: null };
  if (input.phase === 'connected') return null;

  if (!input.hasStoredDevice) {
    return {
      tone: 'offline',
      text: 'Belum ada perangkat yang dipasangkan.',
      action: { label: 'Pasangkan', type: 'pair' },
    };
  }
  return {
    tone: 'offline',
    text: input.lastSyncedMs
      ? `Perangkat tidak terhubung · data terakhir ${clockOf(input.lastSyncedMs)}`
      : 'Perangkat tidak terhubung.',
    action: { label: 'Sambungkan', type: 'reconnect' },
  };
}
