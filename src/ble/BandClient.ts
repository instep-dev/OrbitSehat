import { PermissionsAndroid, Platform } from 'react-native';
import { BleManager, State, type Device, type Subscription } from 'react-native-ble-plx';

import {
  BC_NOTIFY,
  BC_SERVICE,
  BC_WRITE,
  BcReassembler,
  NAME_PREFIXES,
  UART_NOTIFY,
  UART_SERVICE,
  UART_WRITE,
  fromBase64,
  isNoData,
  parseFrame,
  toBase64,
  type BcFrame,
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

// Perangkat hanya melayani satu koneksi BLE sekaligus, dan di aplikasi ini
// bisa ada dua pemakai: layar yang sedang dibuka pengguna, dan layanan
// sinkron latar belakang (src/background/service.ts) yang berjalan sendiri.
// Tanpa penanda ini, keduanya bisa saling menimpa - yang paling berbahaya,
// salah satu memanggil close() dan memutus koneksi milik yang lain.
let activeConnectionId: string | null = null;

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
  private bcListeners = new Set<(frame: BcFrame) => void>();
  private bcReassembler = new BcReassembler();
  private hasBcChannel = false;
  private subscriptions: Subscription[] = [];
  private closed = false;

  private constructor(readonly device: Device) {}

  static async connect(deviceId: string, onDisconnected: () => void): Promise<BandClient> {
    if (activeConnectionId === deviceId) {
      throw new Error('Perangkat sedang dipakai proses sinkronisasi lain. Coba lagi sebentar.');
    }
    activeConnectionId = deviceId;
    let client: BandClient;
    try {
      const device = await manager.connectToDevice(deviceId, { requestMTU: 247 });
      client = new BandClient(device);
    } catch (error) {
      activeConnectionId = null;
      throw error;
    }
    try {
      const device = client.device;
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
      if (services.some((service) => service.uuid.toLowerCase() === BC_SERVICE)) {
        client.hasBcChannel = true;
        client.subscriptions.push(
          device.monitorCharacteristicForService(BC_SERVICE, BC_NOTIFY, (error, characteristic) => {
            if (error || !characteristic?.value) return;
            for (const frame of client.bcReassembler.push(fromBase64(characteristic.value))) {
              for (const listener of client.bcListeners) listener(frame);
            }
          }),
        );
      }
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

  /**
   * Kirim satu perintah dan kumpulkan semua paket balasannya. Band tidak mengirim
   * penanda akhir, jadi selesai ketika band diam selama quietMs (atau langsung
   * ketika band menjawab tidak ada data / gagal).
   */
  collect(request: Uint8Array, cmd: number, quietMs = 1200, maxMs = 8000): Promise<Frame[]> {
    return new Promise((resolve, reject) => {
      const frames: Frame[] = [];
      let quietTimer: ReturnType<typeof setTimeout>;
      const finish = () => {
        clearTimeout(quietTimer);
        clearTimeout(maxTimer);
        unsubscribe();
        resolve(frames);
      };
      const maxTimer = setTimeout(finish, maxMs);
      const unsubscribe = this.onFrame((frame) => {
        if (frame.cmd !== cmd || !frame.checksumOk) return;
        frames.push(frame);
        clearTimeout(quietTimer);
        if (frame.failed || isNoData(frame)) finish();
        else quietTimer = setTimeout(finish, quietMs);
      });
      quietTimer = setTimeout(finish, quietMs * 2);
      this.send(request).catch((error) => {
        clearTimeout(quietTimer);
        clearTimeout(maxTimer);
        unsubscribe();
        reject(error);
      });
    });
  }

  /** Kirim satu frame kanal data besar; mengembalikan body balasan bertipe sama, atau null. */
  bcRequest(request: Uint8Array, type: number, timeoutMs = 6000): Promise<Uint8Array | null> {
    if (!this.hasBcChannel) return Promise.resolve(null);
    return new Promise((resolve, reject) => {
      const finish = (body: Uint8Array | null) => {
        clearTimeout(timer);
        this.bcListeners.delete(listener);
        resolve(body);
      };
      const listener = (frame: BcFrame) => {
        if (frame.type === type && frame.crcOk) finish(frame.body);
      };
      const timer = setTimeout(() => finish(null), timeoutMs);
      this.bcReassembler.reset();
      this.bcListeners.add(listener);
      this.device
        .writeCharacteristicWithoutResponseForService(BC_SERVICE, BC_WRITE, toBase64(request))
        .catch((error) => {
          clearTimeout(timer);
          this.bcListeners.delete(listener);
          reject(error);
        });
    });
  }

  async close(): Promise<void> {
    this.closed = true;
    this.listeners.clear();
    this.bcListeners.clear();
    for (const subscription of this.subscriptions) subscription.remove();
    this.subscriptions = [];
    if (activeConnectionId === this.device.id) activeConnectionId = null;
    await manager.cancelDeviceConnection(this.device.id).catch(() => undefined);
  }
}

/** Dipakai layanan latar belakang untuk tidak menyerobot koneksi yang sedang dipakai layar lain. */
export function isDeviceBusy(deviceId: string): boolean {
  return activeConnectionId === deviceId;
}
