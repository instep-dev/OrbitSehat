import { useEffect, useRef, useState } from 'react';

import { SYNC_DONE_VISIBLE_MS, endSyncBadge, type SyncBadgeState } from '../ui/syncBadge';

/**
 * Keadaan badge sinkronisasi: kuning selama `syncing`, lalu hijau beberapa
 * detik bila data hari ini benar-benar baru (lihat endSyncBadge), lalu hilang.
 */
export function useSyncBadge(syncing: boolean, lastSyncedAt: Date | null): SyncBadgeState {
  const [state, setState] = useState<SyncBadgeState>({ kind: 'hidden' });
  const wasSyncing = useRef(false);
  const startedAt = useRef<number | null>(null);
  const lastMs = lastSyncedAt?.getTime() ?? null;

  useEffect(() => {
    if (syncing && !wasSyncing.current) {
      startedAt.current = lastMs;
      setState({ kind: 'syncing' });
    } else if (!syncing && wasSyncing.current) {
      setState(endSyncBadge(startedAt.current, lastMs));
    }
    wasSyncing.current = syncing;
    // Hanya peralihan `syncing` yang relevan; lastMs dibaca dari render yang sama.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncing]);

  useEffect(() => {
    if (state.kind !== 'done') return;
    const timer = setTimeout(() => setState({ kind: 'hidden' }), SYNC_DONE_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [state]);

  return state;
}
