import { PermissionsAndroid, Platform } from 'react-native';

export type PermissionState = 'granted' | 'denied' | 'unknown';

export interface PermissionStatuses {
  /** Izin menampilkan notifikasi (Android 13+; versi lebih lama otomatis diizinkan). */
  notifications: PermissionState;
  /** Izin "Perangkat di sekitar" (Bluetooth) untuk mencari dan menyambung ke perangkat. */
  nearby: PermissionState;
}

const toState = (granted: boolean): PermissionState => (granted ? 'granted' : 'denied');

/** Status izin saat ini, tanpa memunculkan dialog. iOS tidak bisa dibaca dengan cara ini -> 'unknown' (pengguna diarahkan ke Pengaturan). */
export async function readPermissionStatuses(): Promise<PermissionStatuses> {
  if (Platform.OS !== 'android') return { notifications: 'unknown', nearby: 'unknown' };
  try {
    const version = Number(Platform.Version);
    const notifications =
      version >= 33 ? toState(await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)) : 'granted';
    const nearbyPermissions =
      version >= 31
        ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN, PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT]
        : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
    const checks = await Promise.all(nearbyPermissions.map((permission) => PermissionsAndroid.check(permission)));
    return { notifications, nearby: toState(checks.every(Boolean)) };
  } catch {
    return { notifications: 'unknown', nearby: 'unknown' };
  }
}
