import { PermissionsAndroid, Platform } from 'react-native';
import { BleManager, State, type Device, type Subscription } from 'react-native-ble-plx';

import {
  NAME_PREFIXES,
  UART_NOTIFY,
  UART_SERVICE,
  UART_WRITE,
  fromBase64,
  parseFrame,
  toBase64,
  type Frame,
} from '../protocol';

export interface FoundDevice {
  id: string;
  name: string;
  rssi: number | null;
  /** Nama atau service yang diiklankan cocok dengan band keluarga QWatch Pro. */
  likelyBand: boolean;
}

type FrameListener = (frame: Frame, raw: Uint8Array) => void;

// BleManager hanya boleh ada satu per aplikasi.
const manager = new BleManager();

export async function requestBluetoothPermissions(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const permissions =
    Platform.Version >= 31
      ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN, PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT]
      : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
  const result = await PermissionsAndroid.requestMultiple(permissions);
  return permissions.every((p) => result[p] === PermissionsAndroid.RESULTS.GRANTED);
}

export async function isBluetoothOn(): Promise<boolean> {
  return (await manager.state()) === State.PoweredOn;
}

export async function startScan(onDevice: (device: FoundDevice) => void, onError: (message: string) => void) {
  await manager.startDeviceScan(null, null, (error, device) => {
    if (error) {
      onError(error.message);
      return;
    }
    if (!device) return;
    const name = device.name ?? device.localName ?? '';
    const advertisesUart = (device.serviceUUIDs ?? []).some((uuid) => uuid.toLowerCase() === UART_SERVICE);
    const likelyBand = advertisesUart || NAME_PREFIXES.some((prefix) => name.startsWith(prefix));
    if (!name && !likelyBand) return;
    onDevice({ id: device.id, name: name || '(tanpa nama)', rssi: device.rssi, likelyBand });
  });
}

export async function stopScan() {
  await manager.stopDeviceScan();
}

/** Satu koneksi aktif ke band. */
export class BandClient {
  private listeners = new Set<FrameListener>();
  private subscriptions: Subscription[] = [];
  private closed = false;

  private constructor(readonly device: Device) {}

  static async connect(deviceId: string, onDisconnected: () => void): Promise<BandClient> {
    const device = await manager.connectToDevice(deviceId, { requestMTU: 247 });
    const client = new BandClient(device);
    try {
      await device.discoverAllServicesAndCharacteristics();
      const services = await device.services();
      if (!services.some((service) => service.uuid.toLowerCase() === UART_SERVICE)) {
        throw new Error('Perangkat ini tidak punya service band (6e40fff0). Kemungkinan bukan band yang didukung.');
      }
      client.subscriptions.push(
        device.onDisconnected(() => {
          if (!client.closed) onDisconnected();
        }),
        device.monitorCharacteristicForService(UART_SERVICE, UART_NOTIFY, (error, characteristic) => {
          // Saat koneksi ditutup, library melaporkan pembatalan lewat error; itu bukan kegagalan.
          if (error || !characteristic?.value) return;
          const raw = fromBase64(characteristic.value);
          const frame = parseFrame(raw);
          if (!frame) return;
          for (const listener of client.listeners) listener(frame, raw);
        }),
      );
      return client;
    } catch (error) {
      await client.close();
      throw error;
    }
  }

  onFrame(listener: FrameListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async send(frame: Uint8Array): Promise<void> {
    await this.device.writeCharacteristicWithResponseForService(UART_SERVICE, UART_WRITE, toBase64(frame));
  }

  async close(): Promise<void> {
    this.closed = true;
    this.listeners.clear();
    for (const subscription of this.subscriptions) subscription.remove();
    this.subscriptions = [];
    await manager.cancelDeviceConnection(this.device.id).catch(() => undefined);
  }
}
