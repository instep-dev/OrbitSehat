// Kanal data besar (service de5bf728), dipakai untuk riwayat SpO2 dan tidur.
//   0xBC | tipe | panjang body (u16 LE) | CRC-16/MODBUS body (u16 LE) | body
// Satu frame bisa terpecah ke beberapa notifikasi BLE.

export const BC_MAGIC = 0xbc;
export const BC_HEADER_LENGTH = 6;

export interface BcFrame {
  type: number;
  body: Uint8Array;
  crcOk: boolean;
}

export function crc16Modbus(data: Uint8Array): number {
  let crc = 0xffff;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) {
      crc = crc & 1 ? (crc >> 1) ^ 0xa001 : crc >> 1;
    }
  }
  return crc;
}

export function buildBcFrame(type: number, body: ArrayLike<number> = []): Uint8Array {
  const payload = Uint8Array.from(body);
  const crc = crc16Modbus(payload);
  const frame = new Uint8Array(BC_HEADER_LENGTH + payload.length);
  frame[0] = BC_MAGIC;
  frame[1] = type;
  frame[2] = payload.length & 0xff;
  frame[3] = payload.length >> 8;
  frame[4] = crc & 0xff;
  frame[5] = crc >> 8;
  frame.set(payload, BC_HEADER_LENGTH);
  return frame;
}

/** Menyusun ulang frame dari potongan notifikasi. */
export class BcReassembler {
  private buffer: number[] = [];

  /** Masukkan satu notifikasi; mengembalikan frame yang sudah lengkap. */
  push(chunk: Uint8Array): BcFrame[] {
    for (const byte of chunk) this.buffer.push(byte);
    const frames: BcFrame[] = [];
    for (;;) {
      const start = this.buffer.indexOf(BC_MAGIC);
      if (start < 0) {
        this.buffer = [];
        break;
      }
      if (start > 0) this.buffer.splice(0, start);
      if (this.buffer.length < BC_HEADER_LENGTH) break;
      const length = this.buffer[2] | (this.buffer[3] << 8);
      const total = BC_HEADER_LENGTH + length;
      if (this.buffer.length < total) break;
      const raw = this.buffer.splice(0, total);
      const body = Uint8Array.from(raw.slice(BC_HEADER_LENGTH));
      frames.push({
        type: raw[1],
        body,
        crcOk: crc16Modbus(body) === (raw[4] | (raw[5] << 8)),
      });
    }
    return frames;
  }

  reset(): void {
    this.buffer = [];
  }
}
