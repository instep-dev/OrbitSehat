import { type Device, type Subscription } from 'react-native-ble-plx';

import type { Battery } from '../../domain/Battery';
import { fromBase64, toBase64 } from '../../ble/bytes';
import { CONNECT_TIMEOUT_MS, acquireConnection, manager, releaseConnection } from '../../ble/core';
import { loadRingRecords, saveRingRecords } from '../../storage/ringRecords';
import {
  deleteRequest,
  parseFirmware,
  parseMuslimGoal,
  parsePower,
  readRequest,
  sessionRequest,
  setTimeRequest,
  timeZoneRequest,
} from './commands';
import { FrameAssembler, Key, ackFor, needsAck, type Frame } from './frame';
import { HISTORY_SPECS, mergeHistory, parseStore, pruneStore, type HistorySpec, type RingRecordStore } from './history';
import { CHAR_NOTIFY, CHAR_WRITE, DATA_SERVICE } from './uuids';

type FrameListener = (frame: Frame, raw: Uint8Array) => void;

const REQUEST_TIMEOUT_MS = 5000;
/** Pengaman: satu jenis riwayat tidak dibaca lebih dari ini per sinkron (sepekan HR = ~10 potongan). */
const MAX_READS = 64;

/**
 * Satu koneksi aktif ke cincin RW (Ring Tasbih R1, app RWFit). Handshake
 * (sesi, zona waktu, jam) dan info perangkat (baterai, firmware, target
 * tasbih) dijalankan di dalam connect(), karena sinkron latar belakang
 * (src/background/sync.ts) hanya memanggil connect() lalu fetchDay().
 *
 * Riwayat DIHAPUS dari cincin sesudah tersimpan di ponsel - lihat
 * history.ts dan syncHistory() di bawah.
 */
export class RwRingTransport {
  private listeners = new Set<FrameListener>();
  private subscriptions: Subscription[] = [];
  private closed = false;
  private queue: Promise<unknown> = Promise.resolve();
  private cache: { store: RingRecordStore; at: number } | null = null;
  private syncing: Promise<RingRecordStore> | null = null;
  firmware = '';
  battery: Battery | null = null;
  tasbihGoal: number | null = null;

  private constructor(readonly device: Device) {}

  static async connect(deviceId: string, onDisconnected: () => void): Promise<RwRingTransport> {
    acquireConnection(deviceId);
    let client: RwRingTransport;
    try {
      const device = await manager.connectToDevice(deviceId, { requestMTU: 247, timeout: CONNECT_TIMEOUT_MS });
      client = new RwRingTransport(device);
    } catch (error) {
      releaseConnection(deviceId);
      throw error;
    }
    try {
      const device = client.device;
      await device.discoverAllServicesAndCharacteristics();
      const services = await device.services();
      if (!services.some((service) => service.uuid.toLowerCase() === DATA_SERVICE)) {
        throw new Error('Perangkat ini tidak punya service data cincin tasbih (a00a). Kemungkinan bukan cincin yang didukung.');
      }
      client.subscriptions.push(
        device.onDisconnected(() => {
          if (!client.closed) onDisconnected();
        }),
        client.monitor(),
      );
      await client.handshake();
      return client;
    } catch (error) {
      await client.close();
      throw error;
    }
  }

  private monitor(): Subscription {
    const assembler = new FrameAssembler();
    return this.device.monitorCharacteristicForService(DATA_SERVICE, CHAR_NOTIFY, (error, characteristic) => {
      // Saat koneksi ditutup, library melaporkan pembatalan lewat error; itu bukan kegagalan.
      if (error || !characteristic?.value) return;
      const chunk = fromBase64(characteristic.value);
      for (const frame of assembler.push(chunk)) this.dispatch(frame, chunk);
    });
  }

  private dispatch(frame: Frame, raw: Uint8Array): void {
    // Cincin mengirim ulang frame ber-flag 01 sampai di-ACK - balas dulu.
    if (frame.crcOk && needsAck(frame)) void this.send(ackFor(frame)).catch(() => undefined);
    for (const listener of this.listeners) listener(frame, raw);
  }

  private async handshake(): Promise<void> {
    // Sama dengan m.A() di SDK; SESSION wajib dijawab - tanpa itu cincin
    // sedang dipegang aplikasi lain (RWFit) atau bukan cincin ini.
    const session = await this.request(Key.Session, sessionRequest());
    if (!session) throw new Error('Cincin tidak membalas. Pastikan app RWFit sudah ditutup.');
    await this.request(Key.TimeZone, timeZoneRequest(-new Date().getTimezoneOffset()));
    await this.request(Key.Time, setTimeRequest(new Date()));
    await this.readBattery();
    const firmware = await this.request(Key.FirmwareVersion, readRequest(Key.FirmwareVersion));
    if (firmware) this.firmware = parseFirmware(firmware.payload);
    const goal = await this.request(Key.MuslimCountGoal, readRequest(Key.MuslimCountGoal));
    if (goal) this.tasbihGoal = parseMuslimGoal(goal.payload);
  }

  onFrame(listener: FrameListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async send(packet: Uint8Array): Promise<void> {
    await this.device.writeCharacteristicWithResponseForService(DATA_SERVICE, CHAR_WRITE, toBase64(packet));
  }

  /**
   * Kirim satu perintah dan tunggu balasan cincin untuk key dan keyFlag yang
   * sama (cincin membalas dengan frame ACK yang membawa data); null = timeout.
   * Perintah diantrekan: cincin hanya melayani satu perintah sekaligus.
   */
  request(key: number, packet: Uint8Array, timeoutMs = REQUEST_TIMEOUT_MS): Promise<Frame | null> {
    // Frame: AB flag len(2) crc(2) key(2) keyFlag - lihat frame.ts.
    const keyFlag = packet[8];
    const run = () =>
      new Promise<Frame | null>((resolve, reject) => {
        const finish = (result: Frame | null) => {
          clearTimeout(timer);
          unsubscribe();
          resolve(result);
        };
        const unsubscribe = this.onFrame((frame) => {
          if (frame.crcOk && frame.key === key && frame.keyFlag === keyFlag) finish(frame);
        });
        const timer = setTimeout(() => finish(null), timeoutMs);
        this.send(packet).catch((error) => {
          clearTimeout(timer);
          unsubscribe();
          reject(error);
        });
      });
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => undefined);
    return result;
  }

  async readBattery(): Promise<Battery | null> {
    const reply = await this.request(Key.Power, readRequest(Key.Power));
    const parsed = reply ? parsePower(reply.payload) : null;
    if (parsed) this.battery = { percent: parsed.percent, charging: parsed.charging };
    return this.battery;
  }

  /**
   * Tarik semua riwayat baru dari cincin, gabungkan ke simpanan di ponsel,
   * lalu hapus dari cincin. Hasilnya di-cache sebentar supaya mengambil 7 hari
   * tidak membaca cincin 7 kali. `maxAgeMs` = 0 memaksa baca ulang.
   */
  async syncHistory(maxAgeMs: number): Promise<RingRecordStore> {
    if (this.cache && Date.now() - this.cache.at <= maxAgeMs) return this.cache.store;
    // Dua sinkron bersamaan akan saling menimpa simpanan (dan yang kedua
    // membaca cincin yang sudah dihapus yang pertama) - tumpangi yang berjalan.
    if (this.syncing) return this.syncing;
    this.syncing = this.runSync().finally(() => {
      this.syncing = null;
    });
    return this.syncing;
  }

  private async runSync(): Promise<RingRecordStore> {
    let store = pruneStore(parseStore(await loadRingRecords(this.device.id)), new Date());
    for (const spec of HISTORY_SPECS) {
      if (this.closed) break;
      store = spec.pattern === 'get-get-del' ? await this.syncReadAllThenDelete(spec, store) : await this.syncReadDeleteEach(spec, store);
    }
    this.cache = { store, at: Date.now() };
    return store;
  }

  /** Simpan ke ponsel; true hanya bila tertulis - syarat mutlak sebelum DELETE. */
  private persist(store: RingRecordStore): Promise<boolean> {
    return saveRingRecords(this.device.id, store);
  }

  /** GET_GET_DEL: READ sampai kosong (cincin maju tiap READ), simpan, lalu satu DELETE. */
  private async syncReadAllThenDelete(spec: HistorySpec, store: RingRecordStore): Promise<RingRecordStore> {
    const parts: Uint8Array[] = [];
    let complete = false;
    for (let i = 0; i < MAX_READS; i++) {
      const reply = await this.request(spec.key, readRequest(spec.key));
      // Timeout di tengah jalan: simpan yang sudah ada tapi JANGAN hapus apa pun.
      if (!reply) break;
      const last = parts[parts.length - 1];
      // Kosong = habis. Balasan sama persis dengan sebelumnya = cincin tidak
      // maju (semuanya sudah terbaca) - dianggap habis juga.
      if (reply.payload.length === 0 || (last && sameBytes(last, reply.payload))) {
        complete = true;
        break;
      }
      parts.push(reply.payload);
    }
    if (parts.length === 0) return store;
    const next = mergeHistory(store, spec.kind, concat(parts));
    if ((await this.persist(next)) && complete) {
      await this.request(spec.key, deleteRequest(spec.key));
    }
    return next;
  }

  /** GET_DEL_GET_DEL (tidur): READ satu potongan, simpan, DELETE, ulangi sampai kosong. */
  private async syncReadDeleteEach(spec: HistorySpec, store: RingRecordStore): Promise<RingRecordStore> {
    let current = store;
    for (let i = 0; i < MAX_READS; i++) {
      const reply = await this.request(spec.key, readRequest(spec.key));
      if (!reply || reply.payload.length === 0) break;
      const next = mergeHistory(current, spec.kind, reply.payload);
      if (!(await this.persist(next))) return next;
      current = next;
      // Tanpa balasan DELETE, potongan ini mungkin belum terhapus - berhenti
      // supaya tidak membaca potongan yang sama berulang-ulang.
      if (!(await this.request(spec.key, deleteRequest(spec.key)))) break;
    }
    return current;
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

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

