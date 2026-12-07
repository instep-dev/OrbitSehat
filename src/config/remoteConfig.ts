// Pengaturan yang bisa diubah admin tanpa merilis ulang aplikasi: alamat halaman
// Bantuan / Privacy Policy / Term of Use, email tujuan Ulasan, dan isi kartu
// "Info & Catatan". Diambil dari server (GET api/v1/orbita/config), disimpan di
// ponsel (src/storage/remoteConfigStore.ts), dan jatuh ke nilai bawaan di bawah
// bila server belum menyediakannya atau ponsel sedang offline.

export interface RemoteConfig {
  helpUrl: string | null;
  privacyUrl: string | null;
  termsUrl: string | null;
  feedbackEmail: string | null;
  /** Info atau catatan lain dari admin, satu paragraf per elemen. */
  notes: string[];
}

export const REMOTE_CONFIG_PATH = 'api/v1/orbita/config';

/**
 * Nilai bawaan. Hanya alamat situs epicSehat yang sudah pasti ada; Privacy
 * Policy, Term of Use, dan email ulasan SENGAJA kosong sampai admin
 * mengisinya - lebih baik menu menampilkan "belum tersedia" daripada
 * membuka alamat yang ditebak.
 */
export const DEFAULT_REMOTE_CONFIG: RemoteConfig = {
  helpUrl: 'https://epicsehat.com',
  privacyUrl: 'https://epicsehat.com/orbita/privacy',
  termsUrl: 'https://epicsehat.com/orbita/terms',
  feedbackEmail: null,
  notes: [],
};

const MAX_NOTES = 10;
const MAX_NOTE_LENGTH = 500;

const isHttpsUrl = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^https:\/\/[^\s]+$/.test(value)) return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

const isEmail = (value: unknown): value is string =>
  typeof value === 'string' && /^[^\s@,;?&=<>]+@[^\s@,;?&=<>]+\.[^\s@,;?&=<>]+$/.test(value);

/** Tiap bidang divalidasi sendiri: yang tidak ada/tidak valid memakai `fallback`, `null` eksplisit berarti dikosongkan admin. */
export function parseRemoteConfig(raw: unknown, fallback: RemoteConfig = DEFAULT_REMOTE_CONFIG): RemoteConfig {
  if (typeof raw !== 'object' || raw === null) return fallback;
  const input = raw as Record<string, unknown>;
  const pick = (key: 'helpUrl' | 'privacyUrl' | 'termsUrl' | 'feedbackEmail', valid: (value: unknown) => boolean) => {
    if (input[key] === null) return null;
    return valid(input[key]) ? (input[key] as string) : fallback[key];
  };
  const notes = Array.isArray(input.notes)
    ? input.notes
        .filter((note): note is string => typeof note === 'string' && note.trim() !== '')
        .map((note) => note.trim().slice(0, MAX_NOTE_LENGTH))
        .slice(0, MAX_NOTES)
    : fallback.notes;
  return {
    helpUrl: pick('helpUrl', isHttpsUrl),
    privacyUrl: pick('privacyUrl', isHttpsUrl),
    termsUrl: pick('termsUrl', isHttpsUrl),
    feedbackEmail: pick('feedbackEmail', isEmail),
    notes,
  };
}

/** null bila gagal (offline, server belum punya endpoint, balasan rusak) - pemanggil tetap memakai yang lama. */
export async function fetchRemoteConfig(
  baseUrl: string,
  fallback: RemoteConfig = DEFAULT_REMOTE_CONFIG,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 8_000,
): Promise<RemoteConfig | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(`${baseUrl}/${REMOTE_CONFIG_PATH}`, { signal: controller.signal });
    if (!response.ok) return null;
    const data: unknown = await response.json();
    return typeof data === 'object' && data !== null ? parseRemoteConfig(data, fallback) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
