import { type Device, type Subscription } from 'react-native-ble-plx';

import type { Battery } from '../../domain/Battery';
import { fromBase64, toBase64 } from '../../ble/bytes';
import { CONNECT_TIMEOUT_MS, acquireConnection, manager, releaseConnection } from '../../ble/core';
import { Opcode, batteryRequest, parseBattery, parsePasswordReply, passwordRequest } from './commands';
import {
  buildSettingWrite,
  parseSettings,
  parseSettingWriteAck,
  parseSpo2Night,
  settingsReadRequest,
  spo2NightReadRequest,
  spo2NightWriteRequest,
  switchState,
  type AutoMeasureItem,
  type AutoMeasureStates,
  type BandSettings,
  type Spo2NightSetting,
} from './settings';
import { CHAR_NOTIFY, CHAR_WRITE, DATA_SERVICE } from './uuids';

type PacketListener = (packet: Uint8Array) => void;

/**
 * Satu koneksi aktif ke band berprotokol Veepoo (AirFit Pro). Handshake
 * password dilakukan di dalam connect() - bukan di App.tsx - karena band tidak
 * menjawab perintah apa pun sebelum password diterima, dan sinkron latar
 * belakang (src/background/sync.ts) hanya memanggil connect() lalu fetchDay().
 */
export class VeepooTransport {
  private listeners = new Set<PacketListener>();
  private subscriptions: Subscription[] = [];
  private closed = false;
  deviceNumber = 0;
  firmware = '';

  private constructor(readonly device: Device) {}

  static async connect(deviceId: string, onDisconnected: () => void): Promise<VeepooTransport> {
    acquireConnection(deviceId);
    let client: VeepooTransport;
    try {
      const device = await manager.connectToDevice(deviceId, { requestMTU: 247, timeout: CONNECT_TIMEOUT_MS });
      client = new VeepooTransport(device);
    } catch (error) {
      releaseConnection(deviceId);
      throw error;
    }
    try {
      const device = client.device;
      await device.discoverAllServicesAndCharacteristics();
      const services = await device.services();
      if (!services.some((service) => service.uuid.toLowerCase() === DATA_SERVICE)) {
        throw new Error('Perangkat ini tidak punya service data Veepoo (f0080001). Kemungkinan bukan band yang didukung.');
      }
      client.subscriptions.push(
        device.onDisconnected(() => {
          if (!client.closed) onDisconnected();
        }),
        device.monitorCharacteristicForService(DATA_SERVICE, CHAR_NOTIFY, (error, characteristic) => {
          // Saat koneksi ditutup, library melaporkan pembatalan lewat error; itu bukan kegagalan.
          if (error || !characteristic?.value) return;
          const packet = fromBase64(characteristic.value);
          if (packet.length === 0) return;
          for (const listener of client.listeners) listener(packet);
        }),
      );
      await client.confirmPassword();
      return client;
    } catch (error) {
      await client.close();
      throw error;
    }
  }

  /** Password default pabrik 0000; sekaligus menyetel jam band - lihat passwordRequest(). */
  private async confirmPassword(): Promise<void> {
    const reply = await this.request(passwordRequest(new Date()), (packet) => packet[0] === Opcode.Password, 8000);
    const result = reply ? parsePasswordReply(reply) : null;
    if (!result) throw new Error('Band tidak membalas permintaan password. Pastikan app G Band sudah ditutup.');
    if (!result.ok) throw new Error('Password band ditolak. Password mungkin sudah diganti lewat app G Band.');
    this.deviceNumber = result.deviceNumber;
    this.firmware = result.firmware;
  }

  onPacket(listener: PacketListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async send(packet: Uint8Array): Promise<void> {
    await this.device.writeCharacteristicWithResponseForService(DATA_SERVICE, CHAR_WRITE, toBase64(packet));
  }

  /** Kirim satu perintah, kembalikan paket balasan pertama yang diterima `accept`, atau null kalau timeout. */
  request(packet: Uint8Array, accept: (reply: Uint8Array) => boolean, timeoutMs = 5000): Promise<Uint8Array | null> {
    return new Promise((resolve, reject) => {
      const finish = (result: Uint8Array | null) => {
        clearTimeout(timer);
        unsubscribe();
        resolve(result);
      };
      const unsubscribe = this.onPacket((reply) => {
        if (accept(reply)) finish(reply);
      });
      const timer = setTimeout(() => finish(null), timeoutMs);
      this.send(packet).catch((error) => {
        clearTimeout(timer);
        unsubscribe();
        reject(error);
      });
    });
  }

  /**
   * Kirim satu perintah dan kumpulkan semua paket balasan yang diterima
   * `accept` sampai `isLast` terpenuhi. Berhenti juga kalau band diam selama
   * `quietMs` (data 5 menit sehari bisa ~600 paket, jadi tidak memakai batas
   * waktu total yang pendek) atau setelah `maxMs`.
   */
  collect(
    packet: Uint8Array,
    accept: (reply: Uint8Array) => boolean,
    isLast: (reply: Uint8Array) => boolean,
    quietMs = 5000,
    maxMs = 120000,
  ): Promise<Uint8Array[]> {
    return new Promise((resolve, reject) => {
      const packets: Uint8Array[] = [];
      let quietTimer: ReturnType<typeof setTimeout>;
      const finish = () => {
        clearTimeout(quietTimer);
        clearTimeout(maxTimer);
        unsubscribe();
        resolve(packets);
      };
      const maxTimer = setTimeout(finish, maxMs);
      const unsubscribe = this.onPacket((reply) => {
        if (!accept(reply)) return;
        packets.push(reply);
        clearTimeout(quietTimer);
        if (isLast(reply)) finish();
        else quietTimer = setTimeout(finish, quietMs);
      });
      quietTimer = setTimeout(finish, quietMs);
      this.send(packet).catch((error) => {
        clearTimeout(quietTimer);
        clearTimeout(maxTimer);
        unsubscribe();
        reject(error);
      });
    });
  }

  async readBattery(): Promise<Battery | null> {
    const reply = await this.request(batteryRequest(), (packet) => packet[0] === Opcode.Battery);
    return reply ? parseBattery(reply) : null;
  }

  /** Dua paket B8 hasil baca (HRV/stres/tekanan darah/suhu), atau null kalau band tidak membalas. */
  async readSettings(): Promise<BandSettings | null> {
    const packets = await this.collect(
      settingsReadRequest(),
      (packet) => packet[0] === Opcode.Settings && packet[1] === 2,
      (packet) => packet[19] === 1,
      3000,
      8000,
    );
    return parseSettings(packets);
  }

  async readSpo2Night(): Promise<Spo2NightSetting | null> {
    const reply = await this.request(spo2NightReadRequest(), (packet) => parseSpo2Night(packet)?.kind === 'read', 4000);
    const parsed = reply ? parseSpo2Night(reply) : null;
    return parsed?.ok ? parsed.setting : null;
  }

  /** Status pengukuran otomatis di band; 'unknown' bila band tidak membalas. */
  async readAutoMeasure(): Promise<AutoMeasureStates> {
    const settings = await this.readSettings();
    const spo2 = await this.readSpo2Night();
    return {
      hrv: settings ? switchState(settings, 'hrv') : 'unknown',
      stress: settings ? switchState(settings, 'stress') : 'unknown',
      spo2: spo2 ? (spo2.enabled ? 'on' : 'off') : 'unknown',
    };
  }

  /**
   * Nyalakan/matikan satu pengukuran otomatis. Perubahan dibaca ulang dari
   * band dan dicocokkan - kalau band tidak benar-benar berubah, melempar galat
   * (jangan diam-diam menganggap berhasil). Semua pengaturan lain di band
   * dibiarkan persis seperti hasil bacanya.
   */
  async setAutoMeasure(item: AutoMeasureItem, enabled: boolean): Promise<void> {
    if (item === 'spo2') {
      const current = await this.readSpo2Night();
      if (!current) throw new Error('Band tidak membalas pembacaan pengaturan SpO2.');
      const reply = await this.request(
        spo2NightWriteRequest(enabled, current),
        (packet) => parseSpo2Night(packet)?.kind === 'write',
        4000,
      );
      const parsed = reply ? parseSpo2Night(reply) : null;
      if (!parsed?.ok) throw new Error('Band menolak pengaturan SpO2.');
      const after = await this.readSpo2Night();
      if (after?.enabled !== enabled) throw new Error('Pengaturan SpO2 tidak berubah di band.');
      return;
    }

    const settings = await this.readSettings();
    if (!settings) throw new Error('Band tidak membalas pembacaan pengaturan.');
    const write = buildSettingWrite(settings, item, enabled);
    const reply = await this.request(
      write.packet,
      (packet) => parseSettingWriteAck(packet)?.packetIndex === write.packetIndex,
      4000,
    );
    const ack = reply ? parseSettingWriteAck(reply) : null;
    if (!ack?.ok) throw new Error('Band menolak pengaturan.');
    const after = await this.readSettings();
    if (!after || switchState(after, item) !== (enabled ? 'on' : 'off')) {
      throw new Error('Pengaturan tidak berubah di band.');
    }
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
