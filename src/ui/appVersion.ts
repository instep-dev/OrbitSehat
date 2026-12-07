// Teks info versi aplikasi untuk layar pindai dan tab Akun. Dipisah dari
// komponennya supaya bisa diuji tanpa 'expo-updates'/'react-native'.
//
// Kenapa ada: perubahan JS dikirim lewat update OTA (EAS Update), sedangkan APK
// hanya berisi kode saat build dibuat. Pada install baru, app memakai kode APK
// dulu dan baru memakai update OTA di peluncuran berikutnya - tanpa info ini
// tidak ada cara melihat kode mana yang sedang berjalan.

import { APP_NAME } from '../branding';

export interface UpdateInfo {
  /** ID update OTA yang sedang berjalan; null bila kode bawaan APK atau mode pengembangan. */
  updateId: string | null;
  /** true = berjalan dari kode bawaan APK, bukan dari update OTA yang diunduh. */
  isEmbeddedLaunch: boolean;
  createdAt: Date | null;
  channel: string | null;
}

const pad = (n: number) => String(n).padStart(2, '0');

const stamp = (date: Date) =>
  `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}.${pad(date.getMinutes())}`;

export function describeAppVersion(appVersion: string | null, info: UpdateInfo): { headline: string; detail: string } {
  const version = appVersion ?? '?';
  if (info.updateId) {
    const parts = [info.updateId.slice(0, 8)];
    if (info.createdAt) parts.push(stamp(info.createdAt));
    if (info.channel) parts.push(`saluran ${info.channel}`);
    return { headline: `${APP_NAME} ${version} · update OTA`, detail: parts.join(' · ') };
  }
  if (info.isEmbeddedLaunch) {
    return {
      headline: `${APP_NAME} ${version} · kode bawaan APK`,
      detail: `${info.createdAt ? `APK dibuat ${stamp(info.createdAt)}. ` : ''}Update OTA terbaru dipakai setelah aplikasi dibuka ulang.`,
    };
  }
  return { headline: `${APP_NAME} ${version} · mode pengembangan`, detail: '' };
}
