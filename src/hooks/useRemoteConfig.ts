import { useEffect, useState } from 'react';

import { API_BASE_URL } from '../api/client';
import { DEFAULT_REMOTE_CONFIG, fetchRemoteConfig, type RemoteConfig } from '../config/remoteConfig';
import { loadCachedRemoteConfig, saveCachedRemoteConfig } from '../storage/remoteConfigStore';

/**
 * Konfigurasi admin (URL Bantuan/Privacy/ToU, email ulasan, catatan). Urutan:
 * nilai bawaan -> yang tersimpan di ponsel (langsung, tanpa menunggu jaringan)
 * -> yang terbaru dari server, sekali per pembukaan aplikasi.
 */
export function useRemoteConfig(): RemoteConfig {
  const [config, setConfig] = useState<RemoteConfig>(DEFAULT_REMOTE_CONFIG);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const cached = await loadCachedRemoteConfig();
      if (cached && alive) setConfig(cached);
      const fresh = await fetchRemoteConfig(API_BASE_URL, cached ?? DEFAULT_REMOTE_CONFIG);
      if (!fresh) return;
      if (alive) setConfig(fresh);
      await saveCachedRemoteConfig(fresh);
    })();
    return () => {
      alive = false;
    };
  }, []);

  return config;
}
