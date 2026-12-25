import AsyncStorage from '@react-native-async-storage/async-storage';

import { EMPTY_PROFILE, parseProfile, type UserProfile } from '../domain/profileRules';

export * from '../domain/profileRules';

// Profil pengguna: disimpan di aplikasi (tidak ditulis ke perangkat, tidak dikirim
// otomatis ke EpicSehat; berat hanya terkirim bila pengguna mengirimnya sendiri
// lewat Check-in Medis > Berat Badan). Dipakai untuk memilih gambar, menghitung jarak, dan
// konteks usia pada penilaian. Bukan rahasia seperti token, jadi AsyncStorage.
const PROFILE_KEY = 'orbitsehat_profile';

export async function loadProfile(): Promise<UserProfile> {
  try {
    const raw = await AsyncStorage.getItem(PROFILE_KEY);
    return raw ? parseProfile(JSON.parse(raw)) : { ...EMPTY_PROFILE };
  } catch {
    return { ...EMPTY_PROFILE };
  }
}

export async function saveProfile(profile: UserProfile): Promise<void> {
  await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(parseProfile(profile)));
}
