import type { MetricKey } from './metrics';
import type { OnboardingStep } from './onboardingModel';
import type { TabKey } from './TabBar';

// Layar yang menutupi tab bar sepenuhnya; 'tabs' menampilkan tab lewat TabBar.
// Navigasi TIDAK bergantung pada status koneksi perangkat: tab selalu bisa
// dibuka, dan 'pair' (pindai & pilih perangkat) hanyalah salah satu layar.
export type Screen =
  | { name: 'tabs' }
  | { name: 'onboarding' }
  | { name: 'healthMonitor' }
  | { name: 'about' }
  | { name: 'messages' }
  | { name: 'leaderboard' }
  | { name: 'detail'; metric: MetricKey }
  | { name: 'diagnostics' }
  | { name: 'login' }
  | { name: 'consent' }
  | { name: 'pair' };

/** Onboarding belum selesai: tampilkan dulu; selain itu, belum ada perangkat tersimpan -> pasangkan, atau langsung ke tab. */
export function initialScreen(hasStoredDevice: boolean, onboardingDone: boolean): Screen {
  if (!onboardingDone) return { name: 'onboarding' };
  return hasStoredDevice ? { name: 'tabs' } : { name: 'pair' };
}

export type BackAction =
  | { type: 'screen'; screen: Screen }
  | { type: 'tab'; tab: TabKey }
  | { type: 'onboarding'; step: OnboardingStep }
  | { type: 'exit' };

/**
 * Tombol kembali Android: onboarding mundur selangkah (dari langkah pertama
 * keluar aplikasi); layar penuh -> tab; tab lain -> tab pertama; baru keluar.
 */
export function backAction(
  screen: Screen,
  activeTab: TabKey,
  onboarding?: { step: OnboardingStep; steps: OnboardingStep[] },
): BackAction {
  if (screen.name === 'onboarding') {
    const index = onboarding ? onboarding.steps.indexOf(onboarding.step) : 0;
    return index > 0 && onboarding ? { type: 'onboarding', step: onboarding.steps[index - 1] } : { type: 'exit' };
  }
  if (screen.name !== 'tabs') return { type: 'screen', screen: { name: 'tabs' } };
  if (activeTab !== 'sehat') return { type: 'tab', tab: 'sehat' };
  return { type: 'exit' };
}
