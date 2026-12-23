import * as Application from 'expo-application';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import {
  deleteNotifications,
  getNotifications,
  getUnreadNotificationCount,
  markNotificationsRead,
  type AppNotification,
} from '../api/client';
import { onPushReceived } from '../push/pushRegistration';
import { markLocallyRead, mergeNotifications } from '../ui/notificationModel';

const PAGE_SIZE = 30;
const MAX_IDS_PER_REQUEST = 100;

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Feed "Pesan dari klinik" dari EpicSehat. Jumlah belum dibaca (lonceng di
 * halaman Sehat) disegarkan saat pasien masuk, aplikasi kembali ke depan, dan
 * push tiba; daftar pesan hanya diambil saat layarnya dibuka (`refresh`).
 * Galat jaringan di latar tidak ditampilkan - lonceng sekadar tidak berubah.
 */
export function useNotifications(accessToken: string | null) {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);

  const tokenRef = useRef(accessToken);
  tokenRef.current = accessToken;
  const nextBeforeRef = useRef<string | null>(null);
  // Naik tiap pasien keluar/berganti, supaya jawaban yang terlambat dari sesi lama dibuang.
  const generationRef = useRef(0);
  const appId = Application.applicationId ?? '';

  const refreshUnread = useCallback(async () => {
    const token = tokenRef.current;
    if (!token) return;
    const generation = generationRef.current;
    try {
      const count = await getUnreadNotificationCount(token, appId);
      if (generation === generationRef.current) setUnreadCount(count);
    } catch {
      // Diam: ini penyegaran latar belakang.
    }
  }, [appId]);

  /** Ambil halaman pertama (terbaru). Mengembalikan daftar yang diterima, atau null bila gagal. */
  const refresh = useCallback(async (): Promise<AppNotification[] | null> => {
    const token = tokenRef.current;
    if (!token) return null;
    const generation = generationRef.current;
    setLoading(true);
    setError(null);
    setLoadMoreError(null);
    try {
      const page = await getNotifications(token, appId, { limit: PAGE_SIZE });
      if (generation !== generationRef.current) return null;
      setItems(page.items);
      setHasMore(page.hasMore);
      nextBeforeRef.current = page.nextBefore;
      setUnreadCount(page.unreadCount);
      return page.items;
    } catch (e) {
      if (generation === generationRef.current) setError(errorText(e));
      return null;
    } finally {
      if (generation === generationRef.current) setLoading(false);
    }
  }, [appId]);

  const loadMore = useCallback(async () => {
    const token = tokenRef.current;
    const before = nextBeforeRef.current;
    if (!token || !before || loadingMore) return;
    const generation = generationRef.current;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const page = await getNotifications(token, appId, { before, limit: PAGE_SIZE });
      if (generation !== generationRef.current) return;
      setItems((current) => mergeNotifications(current, page.items));
      setHasMore(page.hasMore);
      nextBeforeRef.current = page.nextBefore;
      setUnreadCount(page.unreadCount);
    } catch (e) {
      if (generation === generationRef.current) setLoadMoreError(errorText(e));
    } finally {
      if (generation === generationRef.current) setLoadingMore(false);
    }
  }, [appId, loadingMore]);

  /** Tandai terbaca (tanpa `ids` = semua). Tampilan diperbarui lebih dulu; bila gagal, jumlah disegarkan ulang dari server. */
  const markRead = useCallback(
    async (ids?: string[]) => {
      const token = tokenRef.current;
      if (!token || (ids && ids.length === 0)) return;
      const generation = generationRef.current;
      const now = new Date().toISOString();
      setItems((current) => markLocallyRead(current, ids, now));
      try {
        let remaining = 0;
        if (!ids) {
          remaining = await markNotificationsRead(token, appId);
        } else {
          for (let i = 0; i < ids.length; i += MAX_IDS_PER_REQUEST) {
            remaining = await markNotificationsRead(token, appId, ids.slice(i, i + MAX_IDS_PER_REQUEST));
          }
        }
        if (generation === generationRef.current) setUnreadCount(remaining);
      } catch {
        void refreshUnread();
      }
    },
    [appId, refreshUnread],
  );

  /** Hapus satu pesan. Langsung hilang dari daftar; bila server gagal, dikembalikan dan hasilnya false. */
  const remove = useCallback(
    async (item: AppNotification): Promise<boolean> => {
      const token = tokenRef.current;
      if (!token) return false;
      const generation = generationRef.current;
      setItems((current) => current.filter((other) => other.id !== item.id));
      try {
        const remaining = await deleteNotifications(token, appId, [item.id]);
        if (generation === generationRef.current) setUnreadCount(remaining);
        return true;
      } catch {
        if (generation === generationRef.current) setItems((current) => mergeNotifications(current, [item]));
        return false;
      }
    },
    [appId],
  );

  // Masuk/keluar: jumlah belum dibaca diambil sekali; keluar mengosongkan semuanya.
  const signedIn = accessToken !== null;
  useEffect(() => {
    generationRef.current += 1;
    nextBeforeRef.current = null;
    setItems([]);
    setHasMore(false);
    setUnreadCount(0);
    setError(null);
    setLoadMoreError(null);
    setLoading(false);
    setLoadingMore(false);
    if (signedIn) void refreshUnread();
  }, [signedIn, refreshUnread]);

  // Aplikasi kembali ke depan, atau push tiba selagi terbuka.
  useEffect(() => {
    if (!signedIn) return;
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshUnread();
    });
    const stopPush = onPushReceived(() => void refreshUnread());
    return () => {
      appState.remove();
      stopPush();
    };
  }, [signedIn, refreshUnread]);

  return { items, unreadCount, hasMore, loading, loadingMore, error, loadMoreError, refresh, loadMore, markRead, remove, refreshUnread };
}
