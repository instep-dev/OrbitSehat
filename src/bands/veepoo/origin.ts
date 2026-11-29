import type { DayPoint, StepSlot } from '../../domain/DaySnapshot';
import { Opcode } from './commands';

// Data 5 menit protokol Veepoo versi 5 (balasan DF). Dicocokkan dengan SDK
// (operate/vp_bu + vp_ar) DAN 200 rekaman nyata dari AirFit Pro (2026-11-29,
// CRC cocok semua).
//
// Satu rekaman = satu paket header + beberapa sub-paket:
//   header : [0]=DF [1..2] nomor rekaman LE [3]=0 [4..5] total rekaman LE
//            [6] jumlah sub-paket [7] dayOffset [10] jumlah byte valid
//            [11..12] CRC-16/MODBUS LE [13] panjang paket (ikut MTU; teramati 205)
//   sub    : [0]=DF [1..2] nomor rekaman [3] indeks sub-paket (1..n) [4..] isi
// Isi semua sub-paket disambung lalu dibaca sebagai blok TLV (tag, panjang, isi).
// Akhir data hari itu ditandai paket `DF FF FF`.

const crcTable = (() => {
  const table = new Uint16Array(256);
  for (let n = 0; n < 256; n++) {
    let crc = n;
    for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xa001 : crc >>> 1;
    table[n] = crc;
  }
  return table;
})();

export function crc16Modbus(bytes: Uint8Array): number {
  let crc = 0xffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff];
  return crc & 0xffff;
}

export function isOriginEnd(packet: Uint8Array): boolean {
  return packet[0] === Opcode.Origin && packet[1] === 0xff && packet[2] === 0xff;
}

/** Sambung paket DF jadi isi rekaman. Rekaman yang CRC-nya tidak cocok (paket hilang/rusak) dibuang. */
export function assembleOriginRecords(packets: Uint8Array[]): Uint8Array[] {
  const records: Uint8Array[] = [];
  let header: Uint8Array | null = null;
  let parts: Uint8Array[] = [];
  let lastIndex = -1;

  const flush = () => {
    if (!header) return;
    const validLength = header[10];
    const body = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let at = 0;
    for (const part of parts) {
      body.set(part, at);
      at += part.length;
    }
    if (body.length >= validLength) {
      const valid = body.subarray(0, validLength);
      if (crc16Modbus(valid) === header[11] + header[12] * 256) records.push(valid);
    }
    header = null;
    parts = [];
  };

  for (const packet of packets) {
    if (packet[0] !== Opcode.Origin || packet.length < 5) continue;
    if (isOriginEnd(packet)) break;
    if (packet[3] === 0) {
      flush();
      if (packet.length >= 14) header = packet;
      lastIndex = -1;
      continue;
    }
    if (!header || packet[1] !== header[1] || packet[2] !== header[2]) continue;
    // Sub-paket yang dikirim ulang dengan indeks sama diabaikan, seperti di SDK.
    if (packet[3] === lastIndex) continue;
    lastIndex = packet[3];
    const packetLength = header[13] >= 4 ? header[13] : 20;
    parts.push(packet.subarray(4, Math.min(packet.length, packetLength)));
  }
  flush();
  return records;
}

/** Tag blok TLV di dalam rekaman (operate/vp_ar.vp_e di SDK). */
const Tag = {
  Time: 0xb1,
  Sport: 0xb2,
  /** Denyut dari sensor optik (PPG), 5 nilai = satu per menit dalam slot 5 menit. */
  Pulse: 0xb4,
  /** Detak jantung "ECG", 5 nilai; di band ini selalu 0 - SDK memakainya bila 30-200, kalau tidak pakai Pulse. */
  Heart: 0xb5,
} as const;

function readBlocks(body: Uint8Array): Map<number, Uint8Array> {
  const blocks = new Map<number, Uint8Array>();
  let at = 0;
  while (at + 1 < body.length) {
    const tag = body[at];
    // B1..C6 kecuali C0 - tag lain berarti akhir blok yang dikenal (sama seperti SDK).
    if (tag < 0xb1 || tag > 0xc6 || tag === 0xc0) break;
    const length = body[at + 1];
    if (at + 2 + length > body.length) break;
    blocks.set(tag, body.subarray(at + 2, at + 2 + length));
    at += 2 + length;
  }
  return blocks;
}

export interface FiveMinuteRecord {
  /** Menit sejak tengah malam (jam/menit dari jam band - lihat catatan jam di commands.ts). */
  minuteOfDay: number;
  steps: number;
  distanceM: number;
  caloriesKcal: number;
  /** Satu nilai per menit di dalam slot (indeks 0 = menit pertama); 0 = tidak diukur. */
  heartRate: number[];
}

const be16 = (bytes: Uint8Array, at: number) => bytes[at] * 256 + bytes[at + 1];

/**
 * Blok B1 waktu: [bulan, tanggal, jam, menit]. Bulan/tanggal tidak dipakai -
 * sama seperti SDK, tanggal diambil dari hari yang diminta.
 * Blok B2 aktivitas (10 byte, big-endian): langkah, skor aktivitas, jarak (m),
 * kalori x10, posisi tubuh, status pemakaian. Teramati nyata: 444 langkah,
 * 371 m, 18,3 kkal dalam 5 menit jalan kaki.
 */
export function parseOriginRecord(body: Uint8Array): FiveMinuteRecord | null {
  const blocks = readBlocks(body);
  const time = blocks.get(Tag.Time);
  if (!time || time.length < 4 || (time[0] === 0 && time[1] === 0)) return null;
  if (time[2] > 23 || time[3] > 59) return null;
  const sport = blocks.get(Tag.Sport);
  const pulse = blocks.get(Tag.Pulse) ?? new Uint8Array(0);
  const heart = blocks.get(Tag.Heart) ?? new Uint8Array(0);
  const heartRate: number[] = [];
  for (let i = 0; i < Math.max(pulse.length, heart.length); i++) {
    const ecg = heart[i] ?? 0;
    const value = ecg >= 30 && ecg <= 200 ? ecg : (pulse[i] ?? 0);
    heartRate.push(value >= 30 && value <= 210 ? value : 0);
  }
  return {
    minuteOfDay: time[2] * 60 + time[3],
    steps: sport && sport.length >= 10 ? be16(sport, 0) : 0,
    distanceM: sport && sport.length >= 10 ? be16(sport, 4) : 0,
    caloriesKcal: sport && sport.length >= 10 ? be16(sport, 6) / 10 : 0,
    heartRate,
  };
}

/**
 * Rekaman satu hari -> slot langkah + titik detak jantung.
 *
 * Jam band bisa berubah di tengah hari (teramati nyata: urutan rekaman mundur
 * dari 10:50 ke 09:15 ketika jam band disetel ulang), sehingga dua rekaman
 * bisa jatuh di menit yang sama padahal mewakili aktivitas berbeda. Langkah,
 * jarak, dan kalori digabung (dijumlahkan) supaya tidak ada yang hilang;
 * detak jantung memakai rekaman terakhir.
 */
export function summarizeOriginDay(
  records: FiveMinuteRecord[],
  date: string,
): { steps: StepSlot[]; heartRate: DayPoint[] } {
  const slots = new Map<number, StepSlot>();
  const heart = new Map<number, number>();
  for (const record of records) {
    if (record.steps > 0 || record.distanceM > 0 || record.caloriesKcal > 0) {
      const slot = slots.get(record.minuteOfDay);
      if (slot) {
        slot.steps += record.steps;
        slot.distanceM += record.distanceM;
        slot.caloriesKcal = Math.round((slot.caloriesKcal + record.caloriesKcal) * 10) / 10;
      } else {
        slots.set(record.minuteOfDay, {
          date,
          minuteOfDay: record.minuteOfDay,
          steps: record.steps,
          distanceM: record.distanceM,
          caloriesKcal: record.caloriesKcal,
        });
      }
    }
    record.heartRate.forEach((bpm, i) => {
      const minute = record.minuteOfDay + i;
      if (bpm > 0 && minute < 24 * 60) heart.set(minute, bpm);
    });
  }
  return {
    steps: [...slots.values()].sort((a, b) => a.minuteOfDay - b.minuteOfDay),
    heartRate: [...heart.entries()]
      .map(([minuteOfDay, value]) => ({ minuteOfDay, value }))
      .sort((a, b) => a.minuteOfDay - b.minuteOfDay),
  };
}
