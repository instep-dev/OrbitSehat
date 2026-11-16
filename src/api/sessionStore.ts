import * as SecureStore from 'expo-secure-store';

import type { Session } from './client';

// Disimpan terenkripsi (Android Keystore / iOS Keychain). Hanya token sesi
// yang disimpan; password tidak pernah disimpan di ponsel.
const KEY = 'epicsehat_portal_session';

export async function loadSession(): Promise<Session | null> {
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Session>;
    if (typeof parsed.accessToken !== 'string' || typeof parsed.patientName !== 'string') return null;
    return { accessToken: parsed.accessToken, patientName: parsed.patientName };
  } catch {
    return null;
  }
}

export async function saveSession(session: Session): Promise<void> {
  await SecureStore.setItemAsync(KEY, JSON.stringify(session));
}

export async function clearSession(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY).catch(() => undefined);
}
