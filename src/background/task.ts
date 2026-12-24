import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';

import { refreshGoalReminders } from '../reminders/goalReminders';
import { runBackgroundSyncOnce } from './sync';

export const BACKGROUND_SYNC_TASK = 'orbitsehat-background-sync';

/**
 * Jalur utama sinkron latar belakang: dijadwalkan OS lewat WorkManager
 * (Android) - berjalan walau aplikasi tidak dibuka sama sekali, termasuk
 * setelah proses sempat dihentikan sistem. Jadwalnya tidak presisi (minimal
 * ~15 menit, "longgar" menurut dokumentasi Expo - OS menunda demi hemat
 * baterai), jadi tidak mengikuti syncIntervalMinutes persis kalau nilainya
 * lebih kecil dari itu; dikirim tetap terjadi, hanya jaraknya lebih longgar.
 *
 * Sengaja TIDAK dibungkus layanan foreground (notifee) - sempat dicoba, dan
 * di perangkat nyata selalu crash (foregroundServiceType yang diminta tidak
 * cocok dengan yang dideklarasikan notifee di manifest). WorkManager sendiri
 * sudah diberi jatah waktu latar belakang oleh Android untuk kerja seperti
 * ini tanpa perlu jadi layanan foreground, jadi dilepas apa adanya - lebih
 * sederhana dan tidak berisiko crash.
 *
 * Harus didefinisikan di scope modul (bukan di dalam komponen) dan modul
 * ini harus ter-import sejak aplikasi dimuat - lihat index.ts.
 */
TaskManager.defineTask(BACKGROUND_SYNC_TASK, async () => {
  try {
    const outcome = await runBackgroundSyncOnce();
    // Dicatat ke logcat (tag ReactNativeJS) - sinkron latar belakang tidak
    // punya UI untuk ditampilkan, jadi ini satu-satunya cara memeriksa
    // kenapa suatu putaran berhasil, dilewati, atau gagal.
    console.log('[orbitsehat-background-sync]', JSON.stringify(outcome));
    // Juga saat sinkron dilewati: jadwal 7 hari ke depan tetap digeser maju.
    await refreshGoalReminders();
    return outcome.kind === 'error' ? BackgroundTask.BackgroundTaskResult.Failed : BackgroundTask.BackgroundTaskResult.Success;
  } catch (error) {
    console.log('[orbitsehat-background-sync] threw', error instanceof Error ? error.message : String(error));
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

/** Daftarkan tugas cadangan ini; aman dipanggil berulang (idempoten). */
export async function registerBackgroundSyncTask(): Promise<void> {
  try {
    const already = await TaskManager.isTaskRegisteredAsync(BACKGROUND_SYNC_TASK);
    if (already) return;
    await BackgroundTask.registerTaskAsync(BACKGROUND_SYNC_TASK, { minimumInterval: 15 });
  } catch {
    // Platform tidak mendukung atau izin ditolak - layanan foreground tetap jalan sendiri.
  }
}

export async function unregisterBackgroundSyncTask(): Promise<void> {
  try {
    await BackgroundTask.unregisterTaskAsync(BACKGROUND_SYNC_TASK);
  } catch {
    // noop
  }
}
