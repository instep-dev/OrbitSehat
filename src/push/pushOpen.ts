import notifee, { EventType, type Event } from '@notifee/react-native';
import { getInitialNotification, getMessaging, onNotificationOpenedApp } from '@react-native-firebase/messaging';

import { isReminderId } from '../domain/goalReminders';
import { requestOpenMessages, requestOpenReminder } from './openSignal';

/** Penanda pada notifikasi yang ditampilkan sendiri (push yang tiba selagi aplikasi terbuka). */
export const OPEN_MESSAGES_DATA = { open: 'messages' };

const isMessagePress = ({ type, detail }: Event) =>
  type === EventType.PRESS && detail.notification?.data?.open === OPEN_MESSAGES_DATA.open;

/** Ketukan pada pengingat target membuka kartu pop-up-nya. */
function openReminder({ type, detail }: Event): void {
  const id = detail.notification?.id;
  if (type === EventType.PRESS && id && isReminderId(id)) requestOpenReminder(id);
}

/**
 * Ketukan pada notifikasi membuka "Pesan dari klinik". Dipanggil sekali dari
 * index.ts, pada scope modul, supaya ketukan saat aplikasi di latar atau
 * tertutup juga tertangkap. Ada dua sumber: notifikasi yang ditampilkan sistem
 * (FCM, aplikasi di latar/tertutup) dan yang ditampilkan notifee.
 */
export function registerPushOpenHandlers(): void {
  const ignore = () => undefined;

  onNotificationOpenedApp(getMessaging(), () => requestOpenMessages());
  getInitialNotification(getMessaging())
    .then((message) => {
      if (message) requestOpenMessages();
    })
    .catch(ignore);

  notifee.onForegroundEvent((event) => {
    openReminder(event);
    if (isMessagePress(event)) requestOpenMessages();
  });
  notifee.onBackgroundEvent(async (event) => {
    openReminder(event);
    if (isMessagePress(event)) requestOpenMessages();
  });
  notifee
    .getInitialNotification()
    .then((initial) => {
      const id = initial?.notification.id;
      if (id && isReminderId(id)) requestOpenReminder(id);
      if (initial?.notification.data?.open === OPEN_MESSAGES_DATA.open) requestOpenMessages();
    })
    .catch(ignore);
}
