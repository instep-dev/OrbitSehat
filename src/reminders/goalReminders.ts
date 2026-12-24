import notifee, { AndroidImportance, TriggerType } from '@notifee/react-native';

import { isDelayedReminder, isReminderId, planReminders } from '../domain/goalReminders';
import { loadCachedDays } from '../storage/dayCache';
import { loadGoals } from '../storage/goals';
import { loadProfile } from '../storage/profile';
import { loadReminderPrefs } from '../storage/reminderPrefs';

// Kanal tersendiri, supaya bisa dimatikan di pengaturan Android tanpa ikut mematikan pesan klinik.
const CHANNEL_ID = 'goal-reminders';

async function reschedule(): Promise<void> {
  const [profile, goals, prefs, days] = await Promise.all([loadProfile(), loadGoals(), loadReminderPrefs(), loadCachedDays()]);
  if (!profile.onboardingDone) return;

  const now = new Date();
  const plan = planReminders({ now, goals, prefs, days });
  const planned = new Set(plan.map((reminder) => reminder.id));
  const obsolete = (await notifee.getTriggerNotificationIds()).filter(
    (id) => isReminderId(id) && !planned.has(id) && !isDelayedReminder(id, prefs, now),
  );
  if (obsolete.length > 0) await notifee.cancelTriggerNotifications(obsolete);
  if (plan.length === 0) return;

  const channelId = await notifee.createChannel({
    id: CHANNEL_ID,
    name: 'Pengingat target',
    importance: AndroidImportance.DEFAULT,
  });
  for (const reminder of plan) {
    // ID yang sama menggantikan jadwal lama, jadi isinya ikut diperbarui.
    await notifee.createTriggerNotification(
      {
        id: reminder.id,
        title: reminder.title,
        body: reminder.body,
        // Tanpa pressAction, ketukan di Android tidak membuka aplikasi.
        android: { channelId, pressAction: { id: 'default' } },
      },
      { type: TriggerType.TIMESTAMP, timestamp: reminder.at },
    );
  }
}

// Berurutan: dua penjadwalan bersamaan bisa saling membatalkan.
let queue: Promise<void> = Promise.resolve();

/**
 * Susun ulang pengingat target dari data yang tersimpan. Dipanggil aplikasi dan
 * sinkron latar belakang tiap ada data, target, atau saklar yang berubah. Tidak
 * pernah melempar galat.
 */
export function refreshGoalReminders(): Promise<void> {
  queue = queue.then(reschedule).catch((error) => {
    console.log('[reminders] gagal menjadwalkan:', error instanceof Error ? error.message : String(error));
  });
  return queue;
}

/** Minta izin notifikasi (dialog hanya muncul bila belum pernah ditentukan). true bila diizinkan. */
export async function requestReminderPermission(): Promise<boolean> {
  try {
    // 0 = DENIED, 1 = AUTHORIZED, 2 = PROVISIONAL (iOS)
    return (await notifee.requestPermission()).authorizationStatus >= 1;
  } catch {
    return false;
  }
}
