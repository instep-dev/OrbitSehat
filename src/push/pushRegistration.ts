import notifee, { AndroidImportance } from '@notifee/react-native';
import { getMessaging, getToken, onMessage, onTokenRefresh } from '@react-native-firebase/messaging';
import * as Application from 'expo-application';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { registerAppDevice, revokeAppDevice } from '../api/client';
import { APP_NAME } from '../branding';
import { OPEN_MESSAGES_DATA } from './pushOpen';

// Push notifikasi dari EpicSehat (FCM). Isi push sengaja umum (judul klinik,
// kalimat tetap) dan tanpa data kesehatan; isi pesannya diambil aplikasi dari
// feed (GET api/v1/app/notifications). Di sini hanya: izin, token, dan
// pendaftaran perangkat ke EpicSehat.

const DEVICE_ID_KEY = 'epicsehat_push_device_id';
const FOREGROUND_CHANNEL_ID = 'epicsehat-messages';

const pushListeners = new Set<() => void>();

/** Dipanggil tiap push tiba selagi aplikasi terbuka (mis. untuk menyegarkan jumlah pesan belum dibaca). Mengembalikan fungsi berhenti. */
export function onPushReceived(listener: () => void): () => void {
  pushListeners.add(listener);
  return () => {
    pushListeners.delete(listener);
  };
}

const platform = (): 'ANDROID' | 'IOS' => (Platform.OS === 'ios' ? 'IOS' : 'ANDROID');

/** Dipakai sebagai header X-App-Id: package name (Android) atau bundle ID (iOS), sama dengan KNOWN_MOBILE_APPS di EpicSehat. */
const appId = (): string => Application.applicationId ?? '';

/** Minta izin notifikasi (dialog hanya muncul bila belum pernah ditentukan). true bila diizinkan. */
async function ensurePermission(): Promise<boolean> {
  const settings = await notifee.requestPermission();
  // 0 = DENIED, 1 = AUTHORIZED, 2 = PROVISIONAL (iOS)
  return settings.authorizationStatus >= 1;
}

/** Ambil token FCM dan daftarkan ke EpicSehat. Mengembalikan false bila izin ditolak atau token tidak tersedia. */
export async function registerPushDevice(accessToken: string): Promise<boolean> {
  if (!(await ensurePermission())) return false;
  const pushToken = await getToken(getMessaging());
  if (!pushToken) return false;
  const id = await registerAppDevice(accessToken, appId(), {
    pushToken,
    platform: platform(),
    appVersion: Application.nativeApplicationVersion ?? undefined,
  });
  await SecureStore.setItemAsync(DEVICE_ID_KEY, id);
  return true;
}

/** Logout: cabut perangkat ini di EpicSehat. Galat tidak dilempar; yang penting sesi lokal tetap bisa dihapus. */
export async function unregisterPushDevice(accessToken: string): Promise<void> {
  try {
    const id = await SecureStore.getItemAsync(DEVICE_ID_KEY);
    if (!id) return;
    await SecureStore.deleteItemAsync(DEVICE_ID_KEY);
    await revokeAppDevice(accessToken, appId(), id);
  } catch (error) {
    console.log('[push] gagal mencabut perangkat:', error instanceof Error ? error.message : String(error));
  }
}

/**
 * Selagi aplikasi terbuka: token yang berganti didaftarkan ulang, dan push
 * yang tiba ditampilkan (FCM tidak menampilkannya sendiri saat aplikasi di
 * depan). Mengembalikan fungsi berhenti.
 */
export function listenForPush(getAccessToken: () => Promise<string | null>): () => void {
  const stopRefresh = onTokenRefresh(getMessaging(), () => {
    void (async () => {
      const token = await getAccessToken();
      if (token) await registerPushDevice(token).catch(() => undefined);
    })();
  });

  const stopMessage = onMessage(getMessaging(), async (message) => {
    pushListeners.forEach((listener) => listener());
    const title = message.notification?.title ?? APP_NAME;
    const body = message.notification?.body;
    if (!body) return;
    const channelId = await notifee.createChannel({
      id: FOREGROUND_CHANNEL_ID,
      name: 'Pesan dari klinik',
      importance: AndroidImportance.DEFAULT,
    });
    await notifee.displayNotification({
      title,
      body,
      data: OPEN_MESSAGES_DATA,
      // Tanpa pressAction, ketukan di Android tidak membuka aplikasi.
      android: { channelId, pressAction: { id: 'default' } },
    });
  });

  return () => {
    stopRefresh();
    stopMessage();
  };
}
