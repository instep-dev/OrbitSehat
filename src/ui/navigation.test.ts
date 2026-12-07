import { describe, expect, it } from 'vitest';

import { backAction, initialScreen } from './navigation';
import { onboardingSteps } from './onboardingModel';

describe('initialScreen', () => {
  it('onboarding belum selesai -> onboarding, apa pun status perangkat', () => {
    expect(initialScreen(false, false)).toEqual({ name: 'onboarding' });
    expect(initialScreen(true, false)).toEqual({ name: 'onboarding' });
  });

  it('onboarding selesai: ke tab bila perangkat tersimpan, ke pasangkan bila belum', () => {
    expect(initialScreen(true, true)).toEqual({ name: 'tabs' });
    expect(initialScreen(false, true)).toEqual({ name: 'pair' });
  });
});

describe('backAction', () => {
  it('dari layar penuh kembali ke tab', () => {
    expect(backAction({ name: 'pair' }, 'sehat')).toEqual({ type: 'screen', screen: { name: 'tabs' } });
    expect(backAction({ name: 'detail', metric: 'heart' }, 'jurnal')).toEqual({
      type: 'screen',
      screen: { name: 'tabs' },
    });
  });

  it('dari tab lain kembali ke tab pertama, lalu keluar', () => {
    expect(backAction({ name: 'tabs' }, 'setting')).toEqual({ type: 'tab', tab: 'sehat' });
    expect(backAction({ name: 'tabs' }, 'epic')).toEqual({ type: 'tab', tab: 'sehat' });
    expect(backAction({ name: 'tabs' }, 'sehat')).toEqual({ type: 'exit' });
  });

  it('onboarding: mundur satu langkah, dari langkah pertama keluar', () => {
    const steps = onboardingSteps(false);
    expect(backAction({ name: 'onboarding' }, 'sehat', { step: 'birthYear', steps })).toEqual({
      type: 'onboarding',
      step: 'gender',
    });
    expect(backAction({ name: 'onboarding' }, 'sehat', { step: 'welcome', steps })).toEqual({ type: 'exit' });
  });
});
