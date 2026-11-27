// Kanal perintah (service 6e40fff0): paket tetap 16 byte.
//   [0]      perintah; pada balasan, bit 0x80 menandakan gagal / tidak didukung
//   [1..14]  payload, diisi nol
//   [15]     checksum = jumlah byte 0..14, & 0xFF

export const FRAME_LENGTH = 16;
export const MAX_PAYLOAD = 14;

/** Byte [1] pada balasan riwayat ketika band tidak punya data untuk hari itu. */
export const NO_DATA_MARKER = 0xff;

export interface Frame {
  cmd: number;
  failed: boolean;
  checksumOk: boolean;
  /** Paket utuh 16 byte; indeks sama dengan dokumentasi protokol. */
  bytes: Uint8Array;
}

export function checksum(bytes: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < FRAME_LENGTH - 1; i++) sum += bytes[i];
  return sum & 0xff;
}

export function buildFrame(cmd: number, payload: ArrayLike<number> = []): Uint8Array {
  if (payload.length > MAX_PAYLOAD) {
    throw new Error(`Payload ${payload.length} byte melebihi batas ${MAX_PAYLOAD}`);
  }
  const frame = new Uint8Array(FRAME_LENGTH);
  frame[0] = cmd;
  for (let i = 0; i < payload.length; i++) frame[i + 1] = payload[i];
  frame[FRAME_LENGTH - 1] = checksum(frame);
  return frame;
}

/** Mengembalikan null jika panjangnya bukan 16 byte. */
export function parseFrame(bytes: Uint8Array): Frame | null {
  if (bytes.length !== FRAME_LENGTH) return null;
  return {
    cmd: bytes[0] & 0x7f,
    failed: (bytes[0] & 0x80) !== 0,
    checksumOk: checksum(bytes) === bytes[FRAME_LENGTH - 1],
    bytes,
  };
}

export function isNoData(frame: Frame): boolean {
  return frame.bytes[1] === NO_DATA_MARKER;
}
