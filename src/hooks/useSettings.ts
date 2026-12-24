import { useEffect, useRef, useState } from 'react';

import { DEFAULT_REMINDER_PREFS, type ReminderPrefs } from '../domain/goalReminders';
import { DEFAULT_GOALS, loadGoals, parseGoals, saveGoals, type Goals } from '../storage/goals';
import { EMPTY_PROFILE, loadProfile, parseProfile, saveProfile, type UserProfile } from '../storage/profile';
import { loadReminderPrefs, saveReminderPrefs } from '../storage/reminderPrefs';

/**
 * Profil dan target pengguna, dimuat sekali saat aplikasi dibuka. `loaded`
 * false selama masih dibaca - layar yang bergantung pada profil (onboarding,
 * gambar hero) menunggu ini supaya tidak berkedip dengan nilai kosong.
 */
export function useSettings() {
  const [profile, setProfile] = useState<UserProfile>(EMPTY_PROFILE);
  const [goals, setGoals] = useState<Goals>(DEFAULT_GOALS);
  const [reminders, setReminders] = useState<ReminderPrefs>(DEFAULT_REMINDER_PREFS);
  const [loaded, setLoaded] = useState(false);
  const profileRef = useRef(profile);
  const goalsRef = useRef(goals);
  const remindersRef = useRef(reminders);

  useEffect(() => {
    void Promise.all([loadProfile(), loadGoals(), loadReminderPrefs()]).then(([storedProfile, storedGoals, storedReminders]) => {
      remindersRef.current = storedReminders;
      setReminders(storedReminders);
      profileRef.current = storedProfile;
      goalsRef.current = storedGoals;
      setProfile(storedProfile);
      setGoals(storedGoals);
      setLoaded(true);
    });
  }, []);

  /** Gabungkan perubahan, validasi (bidang tidak valid menjadi kosong), simpan, lalu kembalikan hasilnya. */
  const updateProfile = async (changes: Partial<UserProfile>): Promise<UserProfile> => {
    const next = parseProfile({ ...profileRef.current, ...changes });
    profileRef.current = next;
    setProfile(next);
    await saveProfile(next);
    return next;
  };

  const updateGoals = async (changes: Partial<Goals>): Promise<Goals> => {
    const next = parseGoals({ ...goalsRef.current, ...changes });
    goalsRef.current = next;
    setGoals(next);
    await saveGoals(next);
    return next;
  };

  const updateReminders = async (changes: Partial<ReminderPrefs>): Promise<void> => {
    const next = { ...remindersRef.current, ...changes };
    remindersRef.current = next;
    setReminders(next);
    await saveReminderPrefs(next);
  };

  return { profile, goals, reminders, loaded, updateProfile, updateGoals, updateReminders };
}
