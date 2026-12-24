import { PermissionsAndroid, Platform } from 'react-native';
import { BleManager, State } from 'react-native-ble-plx';

// Primitif BLE umum, lepas dari protokol band mana pun. Deteksi jenis band dari
// hasil pindai ada di src/bands/registry.ts, dipanggil pemakai modul ini (App.tsx),
// supaya modul ini tidak perlu tahu apa-apa tentang band yang didukung.

export interface ScannedBleDevice {
  id: string;
  name: string;
  rssi: number | null;
  serviceUUIDs: string[];
}

// BleManager hanya boleh ada satu per aplikasi.
export const manager = new BleManager();

// Perangkat hanya melayani satu koneksi BLE sekaligus, dan di aplikasi ini
// bisa ada dua pemakai: layar yang sedang dibuka pengguna, dan layanan
// sinkron latar belakang (src/background/task.ts) yang berjalan sendiri.
// Tanpa penanda ini, keduanya bisa saling menimpa - yang paling berbahaya,
// salah satu memanggil close() dan memutus koneksi milik yang lain.
let activeConnectionId: string | null = null;

/** Batas menunggu status radio dari sistem sebelum dianggap belum siap. */
const STATE_TIMEOUT_MS = 5000;

/**
 * Status radio Bluetooth yang sudah pasti. Di iOS status masih Unknown (atau
 * Resetting) sesaat setelah BleManager dibuat, jadi membaca manager.state()
 * sekali bisa keliru menyimpulkan Bluetooth mati.
 */
function settledBluetoothState(): Promise<State> {
  return new Promise((resolve) => {
    let latest = State.Unknown;
    const finish = () => {
      clearTimeout(timer);
      subscription.remove();
      resolve(latest);
    };
    const timer = setTimeout(finish, STATE_TIMEOUT_MS);
    const subscription = manager.onStateChange((state) => {
      latest = state;
      if (state !== State.Unknown && state !== State.Resetting) finish();
    }, true);
  });
}

export async function requestBluetoothPermissions(): Promise<boolean> {
  // iOS memunculkan dialog izinnya sendiri saat BleManager dibuat; di sini cukup baca hasilnya.
  if (Platform.OS === 'ios') return (await settledBluetoothState()) !== State.Unauthorized;
  if (Platform.OS !== 'android') return true;
  const permissions =
    Platform.Version >= 31
      ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN, PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT]
      : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
  const result = await PermissionsAndroid.requestMultiple(permissions);
  return permissions.every((p) => result[p] === PermissionsAndroid.RESULTS.GRANTED);
}

export async function isBluetoothOn(): Promise<boolean> {
  return (await settledBluetoothState()) === State.PoweredOn;
}

export async function startScan(
  onDevice: (device: ScannedBleDevice) => void,
  onError: (message: string) => void,
): Promise<void> {
  await manager.startDeviceScan(null, null, (error, device) => {
    if (error) {
      onError(error.message);
      return;
    }
    if (!device) return;
    const name = device.name ?? device.localName ?? '';
    // Tidak difilter di sini - menyaring berdasarkan nama/jenis yang dikenal
    // butuh registry band, dan modul ini sengaja lepas dari itu (lihat
    // komentar di atas). Pemanggil (App.tsx) yang memutuskan device mana
    // yang pantas ditampilkan.
    onDevice({ id: device.id, name, rssi: device.rssi, serviceUUIDs: device.serviceUUIDs ?? [] });
  });
}

export async function stopScan(): Promise<void> {
  await manager.stopDeviceScan();
}

/** Dipanggil adapter band sebelum membuka koneksi BLE baru ke suatu perangkat. */
export function acquireConnection(deviceId: string): void {
  if (activeConnectionId === deviceId) {
    throw new Error('Perangkat sedang dipakai proses sinkronisasi lain. Coba lagi sebentar.');
  }
  activeConnectionId = deviceId;
}

/** Dipanggil adapter band saat koneksi gagal dibuka atau sedang ditutup. */
export function releaseConnection(deviceId: string): void {
  if (activeConnectionId === deviceId) activeConnectionId = null;
}

/** Dipakai layanan latar belakang untuk tidak menyerobot koneksi yang sedang dipakai layar lain. */
export function isDeviceBusy(deviceId: string): boolean {
  return activeConnectionId === deviceId;
}

type ConnectionReleaser = (deviceId: string) => Promise<void>;
let releaser: ConnectionReleaser | null = null;

/** Layar yang memegang koneksi mendaftarkan cara melepasnya bila sedang menganggur. */
export function setConnectionReleaser(next: ConnectionReleaser | null): void {
  releaser = next;
}

/** Minta koneksi yang menganggur dilepas (pengukuran terjadwal selagi aplikasi di latar). */
export async function releaseIdleConnection(deviceId: string): Promise<void> {
  await releaser?.(deviceId);
}

/**
 * Batas waktu membuka koneksi BLE (opsi `timeout` connectToDevice). Tanpa ini
 * connectToDevice bisa menggantung lama saat perangkat di luar jangkauan,
 * sambil terus memegang kunci koneksi di atas. Hanya dipatuhi Android; di iOS
 * diabaikan library, jadi pemanggil tetap perlu batas waktunya sendiri.
 */
export const CONNECT_TIMEOUT_MS = 20_000;

/**
 * Tunggu sampai koneksi ke perangkat ini dilepas pemakai lain (mis. sinkron
 * latar belakang yang sedang berjalan saat aplikasi dibuka). true = sudah bebas.
 */
export async function waitUntilDeviceFree(deviceId: string, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (isDeviceBusy(deviceId)) {
    if (Date.now() >= deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return true;
}

/**
 * Putus paksa koneksi yang mungkin masih sedang dibuka - dipakai saat pemanggil
 * sudah menyerah menunggu connect(). Kunci koneksi TIDAK dilepas di sini:
 * connect() adapter yang masih berjalan akan gagal karenanya dan melepas
 * kuncinya sendiri lewat jalur galatnya.
 */
export async function abortConnection(deviceId: string): Promise<void> {
  await manager.cancelDeviceConnection(deviceId).catch(() => undefined);
}
