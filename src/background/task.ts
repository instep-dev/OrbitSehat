import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';

import { runBackgroundSyncOnce } from './sync';

export const BACKGROUND_SYNC_TASK = 'orbitsehat-background-sync';

/**
 * Jaring pengaman di luar layanan foreground (src/background/service.ts).
 * Dijadwalkan OS lewat WorkManager (Android) - berjalan walau proses
 * aplikasi sempat dihentikan sistem, hanya saja jadwalnya tidak presisi
 * (minimal ~15 menit, "longgar" menurut dokumentasi Expo). Dipakai sebagai
 * cadangan, bukan jalur utama: jalur utama adalah layanan foreground yang
 * jadwalnya mengikuti syncIntervalMinutes dari super-admin EpicSehat.
 *
 * Harus didefinisikan di scope modul (bukan di dalam komponen) dan modul
 * ini harus ter-import sejak aplikasi dimuat - lihat index.ts.
 */
TaskManager.defineTask(BACKGROUND_SYNC_TASK, async () => {
  try {
    const outcome = await runBackgroundSyncOnce();
    return outcome.kind === 'error' ? BackgroundTask.BackgroundTaskResult.Failed : BackgroundTask.BackgroundTaskResult.Success;
  } catch {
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
