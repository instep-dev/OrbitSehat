import AsyncStorage from '@react-native-async-storage/async-storage';

import { parseReminderPrefs, type ReminderPrefs } from '../domain/goalReminders';

const PREFS_KEY = 'orbitsehat_goal_reminders';

export async function loadReminderPrefs(): Promise<ReminderPrefs> {
  try {
    const raw = await AsyncStorage.getItem(PREFS_KEY);
    return parseReminderPrefs(raw ? JSON.parse(raw) : null);
  } catch {
    return parseReminderPrefs(null);
  }
}

export async function saveReminderPrefs(prefs: ReminderPrefs): Promise<void> {
  await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
}

const SEEN_KEY = 'orbitsehat_goal_reminders_seen';

/** Pengingat yang pop-up-nya sudah ditutup (tiap pengingat hanya tampil sekali). */
export async function loadSeenReminders(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(SEEN_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export async function markReminderSeen(id: string): Promise<void> {
  const seen = (await loadSeenReminders()).filter((item) => item !== id);
  await AsyncStorage.setItem(SEEN_KEY, JSON.stringify([id, ...seen].slice(0, 30)));
}
