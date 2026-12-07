import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';

import { SPLASH_MAX_MS, SPLASH_MIN_MS, shouldHideSplash } from '../ui/splashGate';

// Harus dipanggil di scope modul, sebelum splash bawaan sempat tertutup sendiri.
// Galatnya diabaikan: konteks tanpa layar (tugas latar belakang yang memuat
// modul ini) tidak punya splash untuk ditahan.
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

/**
 * Menahan splash native sampai siap: paling sebentar 1 detik, paling lama 2
 * detik, dan di antaranya mengikuti `dataReady` + `connectionSettled` (lihat
 * shouldHideSplash). Splash ditutup sekali saja.
 */
export function useSplashGate(state: { dataReady: boolean; connectionSettled: boolean }) {
  const [minElapsed, setMinElapsed] = useState(false);
  const [maxElapsed, setMaxElapsed] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const min = setTimeout(() => setMinElapsed(true), SPLASH_MIN_MS);
    const max = setTimeout(() => setMaxElapsed(true), SPLASH_MAX_MS);
    return () => {
      clearTimeout(min);
      clearTimeout(max);
    };
  }, []);

  const ready = shouldHideSplash({ minElapsed, maxElapsed, ...state });

  useEffect(() => {
    if (!ready || hidden) return;
    setHidden(true);
    void SplashScreen.hideAsync().catch(() => undefined);
  }, [ready, hidden]);

  return hidden;
}
