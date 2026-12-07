import { useEffect, useRef, useState } from 'react';

import { DEFAULT_GOALS, loadGoals, parseGoals, saveGoals, type Goals } from '../storage/goals';
import { EMPTY_PROFILE, loadProfile, parseProfile, saveProfile, type UserProfile } from '../storage/profile';

/**
 * Profil dan target pengguna, dimuat sekali saat aplikasi dibuka. `loaded`
 * false selama masih dibaca - layar yang bergantung pada profil (onboarding,
 * gambar hero) menunggu ini supaya tidak berkedip dengan nilai kosong.
 */
export function useSettings() {
  const [profile, setProfile] = useState<UserProfile>(EMPTY_PROFILE);
  const [goals, setGoals] = useState<Goals>(DEFAULT_GOALS);
  const [loaded, setLoaded] = useState(false);
  const profileRef = useRef(profile);
  const goalsRef = useRef(goals);

  useEffect(() => {
    void Promise.all([loadProfile(), loadGoals()]).then(([storedProfile, storedGoals]) => {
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

  return { profile, goals, loaded, updateProfile, updateGoals };
}
