// Kanal data (service 0000fdda...): paket tanpa checksum/CRC.
//   [0]=0xFD [1]=0xDA [2]=0x10 [3]=panjang total (6+payload) [4]=cmdType [5]=cmd [6..]=payload
// cmdType 1 = perintah langsung/live, cmdType 2 = permintaan riwayat.
// Dikonfirmasi lewat decompile APK "Da Halo" dan paket nyata dari perangkat
// (2026-11-27, lihat tools/probe_fitband.py) - bukan tebakan.

const HEADER_BYTE_0 = 0xfd;
const HEADER_BYTE_1 = 0xda;

export interface Frame {
  cmdType: number;
  cmd: number;
  payload: Uint8Array;
}

export function buildFrame(cmdType: number, cmd: number, payload: ArrayLike<number> = []): Uint8Array {
  const length = 6 + payload.length;
  const frame = new Uint8Array(length);
  frame[0] = HEADER_BYTE_0;
  frame[1] = HEADER_BYTE_1;
  frame[2] = 0x10;
  frame[3] = length;
  frame[4] = cmdType;
  frame[5] = cmd;
  for (let i = 0; i < payload.length; i++) frame[6 + i] = payload[i];
  return frame;
}

/** Mengembalikan null kalau header FD DA tidak cocok atau terlalu pendek. */
export function parseFrame(bytes: Uint8Array): Frame | null {
  if (bytes.length < 6 || bytes[0] !== HEADER_BYTE_0 || bytes[1] !== HEADER_BYTE_1) return null;
  return { cmdType: bytes[4], cmd: bytes[5], payload: bytes.subarray(6) };
}
