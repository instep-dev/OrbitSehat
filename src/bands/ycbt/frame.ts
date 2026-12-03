// Format frame YCBT: [grup][cmd][panjang LE 2 byte][payload][CRC LE 2 byte].
// Panjang = panjang TOTAL frame (4 header + payload + 2 CRC). CRC-16/CCITT-FALSE
// (poly 0x1021, init 0xFFFF, tanpa refleksi/XOR akhir) atas semua byte sebelum
// CRC - dicocokkan ke balasan cincin nyata (2026-12-03): `02 00 07 00 fe` -> `ce de`.
//
// Satu frame bisa terpecah ke beberapa notifikasi BLE dan satu notifikasi bisa
// berisi beberapa frame, jadi perakitan WAJIB memakai field panjang, bukan
// batas notifikasi - lihat FrameAssembler.

export const Group = {
  Setting: 0x01,
  Get: 0x02,
  AppControl: 0x03,
  /** Dorongan dari cincin; setiap frame non-error WAJIB dibalas `04 <cmd> 00`. */
  DevControl: 0x04,
  Health: 0x05,
  /** Stream realtime dari cincin; tidak pernah ditulis aplikasi. */
  Real: 0x06,
} as const;

export interface Frame {
  group: number;
  cmd: number;
  payload: Uint8Array;
  crcOk: boolean;
}

export function crc16(bytes: Uint8Array): number {
  let crc = 0xffff;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

export function buildFrame(group: number, cmd: number, payload: ArrayLike<number> = []): Uint8Array {
  const length = payload.length + 6;
  const out = new Uint8Array(length);
  out.set([group, cmd, length & 0xff, length >> 8]);
  out.set(Array.from(payload, (value) => value & 0xff), 4);
  const crc = crc16(out.subarray(0, length - 2));
  out[length - 2] = crc & 0xff;
  out[length - 1] = crc >> 8;
  return out;
}

/** Payload 1 byte FB..FF = status galat (FC = perintah tidak didukung firmware ini, FE = data galat). */
export function errorCode(frame: Frame): number | null {
  return frame.payload.length === 1 && frame.payload[0] >= 0xfb ? frame.payload[0] : null;
}

/** Merakit frame utuh dari potongan notifikasi BLE berdasarkan field panjang. */
export class FrameAssembler {
  private buffer = new Uint8Array(0);

  push(chunk: Uint8Array): Frame[] {
    const merged = new Uint8Array(this.buffer.length + chunk.length);
    merged.set(this.buffer);
    merged.set(chunk, this.buffer.length);
    this.buffer = merged;
    const frames: Frame[] = [];
    while (this.buffer.length >= 4) {
      const length = this.buffer[2] | (this.buffer[3] << 8);
      if (length < 6 || length > 8192) {
        // Tidak bisa disinkronkan ulang dengan aman - buang semua, frame berikutnya mulai bersih.
        this.buffer = new Uint8Array(0);
        break;
      }
      if (this.buffer.length < length) break;
      const raw = this.buffer.subarray(0, length);
      frames.push({
        group: raw[0],
        cmd: raw[1],
        payload: raw.slice(4, length - 2),
        crcOk: crc16(raw.subarray(0, length - 2)) === (raw[length - 2] | (raw[length - 1] << 8)),
      });
      this.buffer = this.buffer.slice(length);
    }
    return frames;
  }

  reset(): void {
    this.buffer = new Uint8Array(0);
  }
}
