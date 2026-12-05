import { type Device, type Subscription } from 'react-native-ble-plx';

import type { Battery } from '../../domain/Battery';
import { fromBase64, toBase64 } from '../../ble/bytes';
import { CONNECT_TIMEOUT_MS, acquireConnection, manager, releaseConnection } from '../../ble/core';
import {
  MonitorCmd,
  devControlAck,
  deviceInfoRequest,
  isSettingAccepted,
  monitorRequest,
  parseBatteryPush,
  parseDeviceInfo,
  setTimeRequest,
  type MonitorKind,
} from './commands';
import { FrameAssembler, Group, crc16, errorCode, type Frame } from './frame';
import {
  HEALTH_TERMINAL,
  HISTORY_TYPES,
  historyAck,
  historyQuery,
  parseHistoryHeader,
  terminalCrc,
  type RingHistory,
} from './history';
import { CHAR_COMMAND, CHAR_STREAM, DATA_SERVICE } from './uuids';

type FrameListener = (frame: Frame, raw: Uint8Array) => void;

/**
 * Satu koneksi aktif ke cincin YCBT (R99, app SmartHealth). Jam cincin disetel
 * dan info perangkat (baterai, firmware) dibaca di dalam connect(), karena
 * sinkron latar belakang (src/background/sync.ts) hanya memanggil connect()
 * lalu fetchDay(). Tidak ada handshake/password: perintah YCBT polos dan
 * langsung dilayani (teramati nyata 2026-12-03).
 */
export class YcbtTransport {
  private listeners = new Set<FrameListener>();
  private subscriptions: Subscription[] = [];
  private closed = false;
  private cache: { history: RingHistory; at: number } | null = null;
  deviceId = 0;
  firmware = '';
  battery: Battery | null = null;

  private constructor(readonly device: Device) {}

  static async connect(deviceId: string, onDisconnected: () => void): Promise<YcbtTransport> {
    acquireConnection(deviceId);
    let client: YcbtTransport;
    try {
      const device = await manager.connectToDevice(deviceId, { requestMTU: 247, timeout: CONNECT_TIMEOUT_MS });
      client = new YcbtTransport(device);
    } catch (error) {
      releaseConnection(deviceId);
      throw error;
    }
    try {
      const device = client.device;
      await device.discoverAllServicesAndCharacteristics();
      const services = await device.services();
      if (!services.some((service) => service.uuid.toLowerCase() === DATA_SERVICE)) {
        throw new Error('Perangkat ini tidak punya service data YCBT (be940000). Kemungkinan bukan cincin yang didukung.');
      }
      client.subscriptions.push(
        device.onDisconnected(() => {
          if (!client.closed) onDisconnected();
        }),
        client.monitor(CHAR_COMMAND),
        client.monitor(CHAR_STREAM),
      );
      await client.handshake();
      return client;
    } catch (error) {
      await client.close();
      throw error;
    }
  }

  private monitor(characteristicUuid: string): Subscription {
    // Satu perakit per karakteristik: potongan frame dari dua kanal tidak boleh tercampur.
    const assembler = new FrameAssembler();
    return this.device.monitorCharacteristicForService(DATA_SERVICE, characteristicUuid, (error, characteristic) => {
      // Saat koneksi ditutup, library melaporkan pembatalan lewat error; itu bukan kegagalan.
      if (error || !characteristic?.value) return;
      const chunk = fromBase64(characteristic.value);
      for (const frame of assembler.push(chunk)) this.dispatch(frame, chunk);
    });
  }

  private dispatch(frame: Frame, raw: Uint8Array): void {
    // Dorongan grup 04 dikirim ulang terus oleh cincin sampai di-ACK - balas
    // dulu sebelum diproses. Frame galat (FB..FF) bukan dorongan, jangan di-ACK.
    if (frame.group === Group.DevControl && errorCode(frame) === null) {
      void this.send(devControlAck(frame.cmd)).catch(() => undefined);
    }
    const battery = parseBatteryPush(frame);
    if (battery) this.battery = battery;
    for (const listener of this.listeners) listener(frame, raw);
  }

  private async handshake(): Promise<void> {
    const time = await this.request(setTimeRequest(new Date()), (f) => f.group === Group.Setting && f.cmd === 0x00, 5000);
    if (!time) throw new Error('Cincin tidak membalas. Pastikan app SmartHealth sudah ditutup.');
    const info = await this.request(deviceInfoRequest(), (f) => f.group === Group.Get && f.cmd === 0x00, 5000);
    const parsed = info ? parseDeviceInfo(info) : null;
    if (parsed) {
      this.deviceId = parsed.deviceId;
      this.firmware = parsed.firmware;
      this.battery = parsed.battery;
    }
  }

  onFrame(listener: FrameListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async send(packet: Uint8Array): Promise<void> {
    await this.device.writeCharacteristicWithResponseForService(DATA_SERVICE, CHAR_COMMAND, toBase64(packet));
  }

  /** Kirim satu perintah, kembalikan frame balasan pertama yang diterima `accept`, atau null kalau timeout. */
  request(packet: Uint8Array, accept: (frame: Frame) => boolean, timeoutMs = 5000): Promise<Frame | null> {
    return new Promise((resolve, reject) => {
      const finish = (result: Frame | null) => {
        clearTimeout(timer);
        unsubscribe();
        resolve(result);
      };
      const unsubscribe = this.onFrame((frame) => {
        if (accept(frame)) finish(frame);
      });
      const timer = setTimeout(() => finish(null), timeoutMs);
      this.send(packet).catch((error) => {
        clearTimeout(timer);
        unsubscribe();
        reject(error);
      });
    });
  }

  async readBattery(): Promise<Battery | null> {
    const reply = await this.request(deviceInfoRequest(), (f) => f.group === Group.Get && f.cmd === 0x00);
    const parsed = reply ? parseDeviceInfo(reply) : null;
    if (parsed) this.battery = parsed.battery;
    return this.battery;
  }

  /** Nyalakan/matikan monitor otomatis; true bila cincin menerima. */
  async setMonitor(kind: MonitorKind, enabled: boolean): Promise<boolean> {
    const cmd = MonitorCmd[kind];
    const reply = await this.request(monitorRequest(kind, enabled), (f) => f.group === Group.Setting && f.cmd === cmd, 4000);
    return reply ? isSettingAccepted(reply, cmd) : false;
  }

  /**
   * Seluruh riwayat tersimpan di cincin, per jenis. Cincin selalu mengirim
   * SEMUA rekamannya (bukan per hari), jadi hasilnya di-cache sebentar supaya
   * mengambil 7 hari tidak mengunduh ulang 7 kali. `maxAgeMs` = 0 memaksa unduh ulang.
   */
  async readHistory(maxAgeMs: number): Promise<RingHistory> {
    if (this.cache && Date.now() - this.cache.at <= maxAgeMs) return this.cache.history;
    const history: RingHistory = {};
    for (const type of HISTORY_TYPES) {
      const data = await this.readHistoryType(type.query, type.data);
      if (data) history[type.name] = data;
    }
    this.cache = { history, at: Date.now() };
    return history;
  }

  private readHistoryType(query: number, dataCmd: number): Promise<Uint8Array | null> {
    return new Promise((resolve, reject) => {
      const chunks: Uint8Array[] = [];
      let total = 0;
      let started = false;
      let timer: ReturnType<typeof setTimeout>;
      const finish = (result: Uint8Array | null) => {
        clearTimeout(timer);
        clearTimeout(maxTimer);
        unsubscribe();
        resolve(result);
      };
      const joined = () => {
        const out = new Uint8Array(total);
        let offset = 0;
        for (const chunk of chunks) {
          out.set(chunk, offset);
          offset += chunk.length;
        }
        return out;
      };
      // Header ditunggu 4 detik (SpO2 pada firmware 2.32 tidak menjawab sama
      // sekali); setelah header, berhenti bila cincin diam 5 detik.
      const arm = (ms: number) => {
        clearTimeout(timer);
        timer = setTimeout(() => finish(started ? joined() : null), ms);
      };
      const maxTimer = setTimeout(() => finish(started ? joined() : null), 90000);
      const unsubscribe = this.onFrame((frame) => {
        if (frame.group !== Group.Health) return;
        if (!started && frame.cmd === query) {
          if (errorCode(frame) !== null || !parseHistoryHeader(frame.payload)) {
            finish(errorCode(frame) !== null ? null : new Uint8Array(0));
            return;
          }
          started = true;
          arm(5000);
        } else if (started && frame.cmd === dataCmd) {
          chunks.push(frame.payload);
          total += frame.payload.length;
          arm(5000);
        } else if (started && frame.cmd === HEALTH_TERMINAL) {
          const data = joined();
          const ok = terminalCrc(frame.payload) === crc16(data);
          // ACK wajib sebelum query berikutnya; tanpa ini cincin berhenti melayani.
          this.send(historyAck(ok)).then(
            () => finish(ok ? data : null),
            (error) => {
              finish(null);
              reject(error);
            },
          );
        }
      });
      arm(4000);
      this.send(historyQuery(query)).catch((error) => {
        clearTimeout(timer);
        clearTimeout(maxTimer);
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
