import AsyncStorage from '@react-native-async-storage/async-storage';

import { parseRemoteConfig, type RemoteConfig } from '../config/remoteConfig';

const KEY = 'orbitsehat_remote_config';

export async function loadCachedRemoteConfig(): Promise<RemoteConfig | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? parseRemoteConfig(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export async function saveCachedRemoteConfig(config: RemoteConfig): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(config));
  } catch {
    // Hanya tembolok: gagal menyimpan berarti diambil lagi dari server lain kali.
  }
}
