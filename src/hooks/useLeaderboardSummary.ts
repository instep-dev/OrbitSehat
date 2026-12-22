import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { getSummary, type Summary } from '../api/wellness';

export interface LeaderboardSummaryState {
  /** undefined = belum pernah termuat; null = bukan peserta program. */
  summary: Summary | null | undefined;
  failed: boolean;
}

/**
 * Ringkasan kartu Leaderboard di halaman Sehat. Dimuat tiap kartunya kembali
 * terlihat (`visible`), aplikasi kembali ke depan, atau lewat `reload`. Bila
 * gagal, angka terakhir tetap dipakai.
 */
export function useLeaderboardSummary(accessToken: string | null, visible: boolean) {
  const [state, setState] = useState<LeaderboardSummaryState>({ summary: undefined, failed: false });
  const latest = useRef(0);

  const reload = useCallback(async () => {
    if (!accessToken) return;
    const id = ++latest.current;
    try {
      const summary = await getSummary(accessToken);
      if (id === latest.current) setState({ summary, failed: false });
    } catch {
      if (id === latest.current) setState((s) => ({ ...s, failed: true }));
    }
  }, [accessToken]);

  // Ganti akun atau keluar: angka akun lama tidak boleh tersisa.
  useEffect(() => {
    latest.current += 1;
    setState({ summary: undefined, failed: false });
  }, [accessToken]);

  useEffect(() => {
    if (!visible) return;
    void reload();
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') void reload();
    });
    return () => subscription.remove();
  }, [visible, reload]);

  return { ...state, reload };
}
