// Format frame cincin "RW" (Ring Tasbih R1, app RWFit - SDK
// `com.example.blesdk.blering`). Semua angka BIG-ENDIAN:
//
//   AB | flag | len u16 | crc u16 | key u16 | keyFlag | payload
//
// len = panjang (key + keyFlag + payload); crc = CRC-16/ARC (poly 0xA001
// terefleksi, init 0) atas bagian yang sama. Teramati nyata 2026-12-07 lewat
// tools/probe_r1ring.py: semua balasan cincin lolos CRC ini.
//
// flag: 01 = perintah/data, 11 = ACK, 21 = dorongan tanpa ACK. Cincin
// membalas perintah dengan frame flag 11 yang SEKALIGUS membawa datanya
// (payload kosong = tidak ada data / setelan diterima). Frame dari cincin
// dengan flag selain 11/21 WAJIB dibalas ACK `AB 11 00 03 crc key keyFlag`.

export const MAGIC = 0xab;

export const FrameFlag = { Command: 0x01, Ack: 0x11, Push: 0x21 } as const;

export const KeyFlag = { Update: 0x00, Read: 0x10, ReadContinue: 0x11, Create: 0x20, Delete: 0x30 } as const;

export const Key = {
  Time: 0x0201,
  TimeZone: 0x0202,
  Power: 0x0203,
  FirmwareVersion: 0x0204,
  MuslimCountGoal: 0x0260,
  FunctionListV2: 0x0263,
  Session: 0x0302,
  Activity: 0x0502,
  HeartRate: 0x0503,
  BloodPressure: 0x0504,
  Sleep: 0x0505,
  Temperature: 0x0508,
  BloodOxygen: 0x0509,
  Hrv: 0x050a,
  Stress: 0x050d,
  MuslimCount: 0x0517,
  ActivityCurrentDay: 0x051a,
} as const;

export interface Frame {
  flag: number;
  key: number;
  keyFlag: number;
  payload: Uint8Array;
  crcOk: boolean;
}

/** CRC-16/ARC: poly 0xA001 terefleksi, init 0 (tabel k7.e di SDK). */
export function crc16(bytes: Uint8Array): number {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = crc & 1 ? (crc >>> 1) ^ 0xa001 : crc >>> 1;
  }
  return crc;
}

export function buildFrame(key: number, keyFlag: number, payload: ArrayLike<number> = [], ack = false): Uint8Array {
  const body = new Uint8Array(3 + payload.length);
  body.set([key >> 8, key & 0xff, keyFlag]);
  body.set(Array.from(payload, (value) => value & 0xff), 3);
  const crc = crc16(body);
  const out = new Uint8Array(6 + body.length);
  out.set([MAGIC, ack ? FrameFlag.Ack : FrameFlag.Command, body.length >> 8, body.length & 0xff, crc >> 8, crc & 0xff]);
  out.set(body, 6);
  return out;
}

/** Frame dari cincin yang wajib dibalas ACK (lihat b.java case 3 di SDK). */
export function needsAck(frame: Frame): boolean {
  return frame.flag !== FrameFlag.Ack && frame.flag !== FrameFlag.Push;
}

export function ackFor(frame: Frame): Uint8Array {
  return buildFrame(frame.key, frame.keyFlag, [], true);
}

/** Batas aman panjang satu frame; riwayat sepekan HR tiap 5 menit ~12 KB. */
const MAX_BODY = 64 * 1024 - 1;

/** Merakit frame utuh dari potongan notifikasi BLE berdasarkan field panjang. */
export class FrameAssembler {
  private buffer = new Uint8Array(0);

  push(chunk: Uint8Array): Frame[] {
    const merged = new Uint8Array(this.buffer.length + chunk.length);
    merged.set(this.buffer);
    merged.set(chunk, this.buffer.length);
    this.buffer = merged;
    const frames: Frame[] = [];
    while (this.buffer.length >= 6) {
      const length = (this.buffer[2] << 8) | this.buffer[3];
      if (this.buffer[0] !== MAGIC || length < 3 || length > MAX_BODY) {
        // Sinkron ulang ke byte magic berikutnya.
        const next = this.buffer.indexOf(MAGIC, 1);
        this.buffer = next < 0 ? new Uint8Array(0) : this.buffer.slice(next);
        continue;
      }
      if (this.buffer.length < 6 + length) break;
      const body = this.buffer.subarray(6, 6 + length);
      frames.push({
        flag: this.buffer[1],
        key: (body[0] << 8) | body[1],
        keyFlag: body[2],
        payload: body.slice(3),
        crcOk: crc16(body) === ((this.buffer[4] << 8) | this.buffer[5]),
      });
      this.buffer = this.buffer.slice(6 + length);
    }
    return frames;
  }

  reset(): void {
    this.buffer = new Uint8Array(0);
  }
}
