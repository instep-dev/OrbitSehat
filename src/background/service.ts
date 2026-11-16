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
      // dataSync, bukan connectedDevice: mengirim data terjadwal ke server,
      // bukan terus-menerus "memakai" perangkat terhubung. Android 14+
      // mewajibkan jenis layanan di sini COCOK dengan yang dideklarasikan
      // notifee di manifest-nya sendiri - connectedDevice sebelumnya
      // kemungkinan tidak cocok dan membuat aplikasi crash saat layanan
      // dimulai (ForegroundServiceTypeException), bukan ditolak dengan rapi.
      foregroundServiceTypes: [AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_DATA_SYNC],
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
 *
 * Catatan Android 15+: layanan bertipe "dataSync" dibatasi sistem sekitar
 * 6 jam akumulasi per 24 jam; setelahnya dihentikan paksa sampai dinyalakan
 * ulang (lihat src/background/task.ts, yang menyalakannya kembali secara
 * berkala walau aplikasi tidak dibuka).
 *
 * Melempar error bila gagal dimulai (mis. izin ditolak keras oleh OEM
 * tertentu) - dibungkus try/catch di sini supaya kegagalan itu tidak
 * meninggalkan state "running" yang salah, dan pemanggil (App.tsx) bisa
 * menampilkannya sebagai pesan biasa alih-alih aplikasi tertutup paksa.
 */
export async function startBackgroundService(): Promise<void> {
  if (Platform.OS !== 'android' || running) return;
  try {
    await notifee.requestPermission().catch(() => undefined);
    await ensureChannel();
    await updateNotification('Memantau perangkat Anda di latar belakang...');
    running = true;
  } catch (error) {
    running = false;
    await notifee.stopForegroundService().catch(() => undefined);
    throw error;
  }
}

/** Hentikan layanan latar belakang dan tutup notifikasinya. Aman dipanggil walau belum berjalan. */
export async function stopBackgroundService(): Promise<void> {
  if (!running) return;
  stopRequested = true;
  wake?.();
  running = false;
  await notifee.stopForegroundService().catch(() => undefined);
}
