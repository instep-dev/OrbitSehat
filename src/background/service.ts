import notifee, { AndroidForegroundServiceType, AndroidImportance } from '@notifee/react-native';
import { Platform } from 'react-native';

import { runBackgroundSyncOnce } from './sync';

const CHANNEL_ID = 'orbitsehat-sync';
const NOTIFICATION_ID = 'orbitsehat-sync';
const TICK_MS = 60_000;

let running = false;
let stopRequested = false;
let wake: (() => void) | null = null;

const pad = (n: number) => String(n).padStart(2, '0');
const timeOf = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

function interruptibleSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    wake = () => {
      clearTimeout(timer);
      resolve();
    };
  });
}

/**
 * Isi dan jalannya layanan latar belakang. Didaftarkan SEKALI lewat
 * `notifee.registerForegroundService` di index.ts (lihat komentar di sana) -
 * dipanggil notifee setiap kali `startBackgroundService` menampilkan
 * notifikasi dengan `asForegroundService: true`.
 */
async function runServiceLoop(): Promise<void> {
  stopRequested = false;
  while (!stopRequested) {
    try {
      const outcome = await runBackgroundSyncOnce();
      if (outcome.kind === 'ok') {
        await updateNotification(`Tersinkron pukul ${timeOf(new Date())}`);
      }
    } catch {
      // Diam - dicoba lagi pada putaran berikutnya; layanan tidak boleh berhenti karena satu kegagalan.
    }
    if (stopRequested) break;
    await interruptibleSleep(TICK_MS);
  }
}

notifee.registerForegroundService(() => runServiceLoop());

async function ensureChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await notifee.createChannel({
    id: CHANNEL_ID,
    name: 'Sinkronisasi OrbitSehat',
    importance: AndroidImportance.LOW,
  });
}

async function updateNotification(body: string): Promise<void> {
  if (Platform.OS !== 'android') return;
  await notifee.displayNotification({
    id: NOTIFICATION_ID,
    title: 'OrbitSehat',
    body,
    android: {
      channelId: CHANNEL_ID,
      asForegroundService: true,
      foregroundServiceTypes: [AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE],
      ongoing: true,
      pressAction: { id: 'default' },
    },
  });
}

export function isBackgroundServiceRunning(): boolean {
  return running;
}

/**
 * Mulai layanan latar belakang (notifikasi tetap tampil selagi berjalan).
 * Aman dipanggil berulang - tidak melakukan apa pun bila sudah berjalan.
 * Hanya berjalan di Android; di iOS tidak melakukan apa pun untuk saat ini.
 *
 * Android mewajibkan notifikasi yang terlihat selama layanan berjalan, jadi
 * izin notifikasi diminta dulu (Android 13+); bila ditolak, layanan tetap
 * dicoba dijalankan tapi mungkin tidak tampil notifikasinya pada beberapa
 * versi Android.
 */
export async function startBackgroundService(): Promise<void> {
  if (Platform.OS !== 'android' || running) return;
  await notifee.requestPermission().catch(() => undefined);
  running = true;
  await ensureChannel();
  await updateNotification('Memantau perangkat Anda di latar belakang...');
}

/** Hentikan layanan latar belakang dan tutup notifikasinya. Aman dipanggil walau belum berjalan. */
export async function stopBackgroundService(): Promise<void> {
  if (!running) return;
  stopRequested = true;
  wake?.();
  running = false;
  await notifee.stopForegroundService().catch(() => undefined);
}
