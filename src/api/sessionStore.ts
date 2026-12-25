import * as SecureStore from 'expo-secure-store';

import type { Session } from './client';
import { sameAccount } from './sameAccount';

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
  } catch (error) {
    // Dicatat (bukan dibungkam diam-diam) karena pernah ketahuan gagal khusus
    // di konteks tugas latar belakang headless, bukan saat aplikasi terbuka.
    console.log('[loadSession] gagal baca SecureStore:', error instanceof Error ? error.message : String(error));
    return null;
  }
}

export async function saveSession(session: Session): Promise<void> {
  await SecureStore.setItemAsync(KEY, JSON.stringify(session));
}

/**
 * Sesi Portal Pasien bergeser (sliding expiration): setiap panggilan API yang
 * berhasil membawa kembali token baru (lihat request() di api/client.ts),
 * dan di sinilah token lama diganti tanpa mengubah data lain sesi ini. Tanpa
 * ini, sesi tetap gugur dalam 24 jam walau sinkron latar belakang terus
 * berjalan - sesuai temuan di src/background/sync.ts.
 */
export async function refreshSessionToken(accessToken: string): Promise<void> {
  const current = await loadSession();
  // Balasan yang terlambat dari akun sebelumnya tidak boleh menimpa sesi akun sekarang.
  if (!current || !sameAccount(current.accessToken, accessToken)) return;
  await saveSession({ ...current, accessToken });
}

export async function clearSession(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY).catch(() => undefined);
}
