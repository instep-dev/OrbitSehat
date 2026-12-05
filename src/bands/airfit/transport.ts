import { type Device, type Subscription } from 'react-native-ble-plx';

import { CONNECT_TIMEOUT_MS, acquireConnection, manager, releaseConnection } from '../../ble/core';
import { fromBase64, toBase64 } from '../../ble/bytes';
import { BcReassembler, type BcFrame } from './bc';
import { isNoData, parseFrame, type Frame } from './frame';
import { BC_NOTIFY, BC_SERVICE, BC_WRITE, UART_NOTIFY, UART_SERVICE, UART_WRITE } from './uuids';

type FrameListener = (frame: Frame, raw: Uint8Array) => void;

/** Satu koneksi aktif ke band berprotokol AirFit (keluarga QWatch Pro / QC Wireless). */
export class AirfitBandClient {
  private listeners = new Set<FrameListener>();
  private bcListeners = new Set<(frame: BcFrame) => void>();
  private bcReassembler = new BcReassembler();
  private hasBcChannel = false;
  private subscriptions: Subscription[] = [];
  private closed = false;

  private constructor(readonly device: Device) {}

  static async connect(deviceId: string, onDisconnected: () => void): Promise<AirfitBandClient> {
    acquireConnection(deviceId);
    let client: AirfitBandClient;
    try {
      const device = await manager.connectToDevice(deviceId, { requestMTU: 247, timeout: CONNECT_TIMEOUT_MS });
      client = new AirfitBandClient(device);
    } catch (error) {
      releaseConnection(deviceId);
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
    releaseConnection(this.device.id);
    await manager.cancelDeviceConnection(this.device.id).catch(() => undefined);
  }
}
