import { type Device, type Subscription } from 'react-native-ble-plx';

import type { Battery } from '../../domain/Battery';
import { fromBase64, toBase64 } from '../../ble/bytes';
import { CONNECT_TIMEOUT_MS, acquireConnection, manager, releaseConnection } from '../../ble/core';
import { parseFrame, type Frame } from './frame';
import { BATTERY_LEVEL_CHAR, BATTERY_SERVICE, CHAR_NOTIFY_RESPONSE, CHAR_WRITE, DATA_SERVICE } from './uuids';

type FrameListener = (frame: Frame) => void;

/** Satu koneksi aktif ke Fit Band Type-A (protokol CRREPA, service 0000fdda...). */
export class FitBandATransport {
  private listeners = new Set<FrameListener>();
  private subscriptions: Subscription[] = [];
  private closed = false;

  private constructor(readonly device: Device) {}

  static async connect(deviceId: string, onDisconnected: () => void): Promise<FitBandATransport> {
    acquireConnection(deviceId);
    let client: FitBandATransport;
    try {
      const device = await manager.connectToDevice(deviceId, { requestMTU: 247, timeout: CONNECT_TIMEOUT_MS });
      client = new FitBandATransport(device);
    } catch (error) {
      releaseConnection(deviceId);
      throw error;
    }
    try {
      const device = client.device;
      await device.discoverAllServicesAndCharacteristics();
      const services = await device.services();
      if (!services.some((service) => service.uuid.toLowerCase() === DATA_SERVICE)) {
        throw new Error('Perangkat ini tidak punya service data Fit Band Type-A (0000fdda). Kemungkinan bukan band yang didukung.');
      }
      client.subscriptions.push(
        device.onDisconnected(() => {
          if (!client.closed) onDisconnected();
        }),
        device.monitorCharacteristicForService(DATA_SERVICE, CHAR_NOTIFY_RESPONSE, (error, characteristic) => {
          // Saat koneksi ditutup, library melaporkan pembatalan lewat error; itu bukan kegagalan.
          if (error || !characteristic?.value) return;
          const frame = parseFrame(fromBase64(characteristic.value));
          if (!frame) return;
          for (const listener of client.listeners) listener(frame);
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
    await this.device.writeCharacteristicWithoutResponseForService(DATA_SERVICE, CHAR_WRITE, toBase64(frame));
  }

  /** Battery Service standar BLE - lihat catatan di uuids.ts soal kenapa `charging` selalu false. */
  async readBattery(): Promise<Battery> {
    const characteristic = await this.device.readCharacteristicForService(BATTERY_SERVICE, BATTERY_LEVEL_CHAR);
    const value = characteristic.value ? fromBase64(characteristic.value) : null;
    return { percent: value && value.length > 0 ? value[0] : 0, charging: false };
  }

  /** Kirim satu perintah, kembalikan balasan pertama yang cmdType/cmd-nya cocok, atau null kalau timeout. */
  request(frame: Uint8Array, cmdType: number, cmd: number, timeoutMs = 5000): Promise<Frame | null> {
    return new Promise((resolve, reject) => {
      const finish = (result: Frame | null) => {
        clearTimeout(timer);
        unsubscribe();
        resolve(result);
      };
      const unsubscribe = this.onFrame((received) => {
        if (received.cmdType === cmdType && received.cmd === cmd) finish(received);
      });
      const timer = setTimeout(() => finish(null), timeoutMs);
      this.send(frame).catch((error) => {
        clearTimeout(timer);
        unsubscribe();
        reject(error);
      });
    });
  }

  async close(): Promise<void> {
    this.closed = true;
    this.listeners.clear();
    for (const subscription of this.subscriptions) subscription.remove();
    this.subscriptions = [];
    releaseConnection(this.device.id);
    await manager.cancelDeviceConnection(this.device.id).catch(() => undefined);
  }
}
