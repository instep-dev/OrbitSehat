import notifee, { EventType, type Event } from '@notifee/react-native';
import { getInitialNotification, getMessaging, onNotificationOpenedApp } from '@react-native-firebase/messaging';

import { requestOpenMessages } from './openSignal';

/** Penanda pada notifikasi yang ditampilkan sendiri (push yang tiba selagi aplikasi terbuka). */
export const OPEN_MESSAGES_DATA = { open: 'messages' };

const isMessagePress = ({ type, detail }: Event) =>
  type === EventType.PRESS && detail.notification?.data?.open === OPEN_MESSAGES_DATA.open;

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
    if (isMessagePress(event)) requestOpenMessages();
  });
  notifee.onBackgroundEvent(async (event) => {
    if (isMessagePress(event)) requestOpenMessages();
  });
  notifee
    .getInitialNotification()
    .then((initial) => {
      if (initial?.notification.data?.open === OPEN_MESSAGES_DATA.open) requestOpenMessages();
    })
    .catch(ignore);
}
