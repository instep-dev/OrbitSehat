import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import {
  dueReminderId,
  parseReminderId,
  reminderContent,
  type ReminderContent,
  type ReminderPrefs,
} from '../domain/goalReminders';
import type { Goals } from '../domain/goalsRules';
import { onOpenReminderRequest } from '../push/openSignal';
import { loadCachedDays } from '../storage/dayCache';
import { loadSeenReminders, markReminderSeen } from '../storage/reminderPrefs';

/**
 * Kartu pop-up pengingat target: muncul saat notifikasinya diketuk, atau saat
 * aplikasi dibuka biasa setelah jamnya lewat; tiap pengingat hanya sekali.
 */
export function useReminderPopup(options: {
  /** Data tersimpan dan pengaturan sudah dimuat, onboarding selesai. */
  ready: boolean;
  /** Halaman utama tampil: hanya di sini pop-up muncul tanpa diketuk. */
  onHome: boolean;
  goals: Goals;
  prefs: ReminderPrefs;
  /** Berubah tiap ada data baru dari perangkat. */
  days: unknown;
  /** Ambil ulang data kemarin (angka langkahnya mungkin belum lengkap); hanya bila tersambung dan tidak sibuk. */
  canFetch: boolean;
  fetchYesterday: () => void;
}): { content: ReminderContent | null; close: () => void } {
  const { ready, onHome, goals, prefs, days, canFetch } = options;
  const [id, setId] = useState<string | null>(null);
  const [content, setContent] = useState<ReminderContent | null>(null);
  const fetchedFor = useRef<string | null>(null);

  useEffect(
    () =>
      onOpenReminderRequest((tapped) => {
        void loadSeenReminders().then((seen) => {
          if (!seen.includes(tapped)) setId(tapped);
        });
      }),
    [],
  );

  useEffect(() => {
    if (!ready || !onHome) return;
    const check = () => {
      const due = dueReminderId(new Date(), prefs);
      if (!due) return;
      void loadSeenReminders().then((seen) => {
        // Yang dibuka lewat ketukan didahulukan.
        if (!seen.includes(due)) setId((current) => current ?? due);
      });
    };
    check();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => subscription.remove();
  }, [ready, onHome, prefs]);

  useEffect(() => {
    const kind = id ? parseReminderId(id)?.kind : undefined;
    if (!ready || !id || !kind || !prefs[kind]) {
      setContent(null);
      return;
    }
    let cancelled = false;
    void loadCachedDays().then((cached) => {
      if (!cancelled) setContent(reminderContent(id, goals, cached));
    });
    return () => {
      cancelled = true;
    };
  }, [ready, id, goals, prefs, days]);

  useEffect(() => {
    if (!id || content?.kind !== 'steps' || !canFetch || fetchedFor.current === id) return;
    fetchedFor.current = id;
    options.fetchYesterday();
    // fetchYesterday dibaca dari render saat ini; cukup sekali per pengingat.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, content?.kind, canFetch]);

  const close = () => {
    if (id) void markReminderSeen(id);
    setId(null);
    setContent(null);
  };

  return { content, close };
}
