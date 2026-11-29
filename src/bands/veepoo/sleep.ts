import type { SleepNight, SleepSegment, SleepStage } from '../../domain/DaySnapshot';
import { Opcode } from './commands';

// Tidur "presisi" Veepoo (parse/sleep/vp_c di SDK). Dicocokkan dengan dua
// sesi tidur nyata dari AirFit Pro (2026-11-29): ringkasan menit dalam/ringan
// sama persis dengan jumlah titik pada kurvanya.
//
// Balasan E0: beberapa paket, [1] hitung mundur (0 = paket terakhir),
// [3] dayOffset, [4..20) isi. Isi semua paket disambung sesuai urutan datang,
// lalu berisi satu atau lebih rekaman `A1 panjangLo panjangHi` (panjang
// termasuk 3 byte kepala), masing-masing berisi blok bertag A2..A7
// (panjang 1 byte, kecuali A5 yang 2 byte little-endian).
//
// Band ini memakai format presisi (A7 melaporkan sleep presisi); format tidur
// "normal" Veepoo yang lebih lama tidak didukung di sini.

export function isSleepLastPacket(packet: Uint8Array): boolean {
  return packet[0] === Opcode.Sleep && packet[1] === 0;
}

function joinPayloads(packets: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(packets.length * 16);
  let at = 0;
  for (const packet of packets) {
    if (packet[0] !== Opcode.Sleep || packet.length < 5) continue;
    const part = packet.subarray(4, Math.min(packet.length, 20));
    out.set(part, at);
    at += 16;
  }
  return out.subarray(0, at);
}

function splitRecords(data: Uint8Array): Uint8Array[] {
  const records: Uint8Array[] = [];
  let at = 0;
  while (at + 3 <= data.length) {
    if (data[at] !== 0xa1) {
      at++;
      continue;
    }
    const length = data[at + 1] + data[at + 2] * 256;
    const end = Math.min(at + length, data.length);
    if (length <= 3) break;
    records.push(data.subarray(at + 3, end));
    at = end;
  }
  return records;
}

function readBlocks(record: Uint8Array): Map<number, Uint8Array> {
  const blocks = new Map<number, Uint8Array>();
  let at = 0;
  while (at < record.length && record[at] >= 0xa2 && record[at] <= 0xa7) {
    const tag = record[at];
    const wide = tag === 0xa5;
    const start = at + (wide ? 3 : 2);
    if (start > record.length) break;
    const length = wide ? record[at + 1] + record[at + 2] * 256 : record[at + 1];
    // Panjang yang melebihi sisa data berarti kurva berformat padat (lihat
    // resolveBlockContentLength di SDK) - belum pernah teramati di band ini,
    // jadi berhenti saja dan pakai ringkasan tanpa kurva.
    if (start + length > record.length) break;
    blocks.set(tag, record.subarray(start, start + length));
    at = start + length;
  }
  return blocks;
}

const u16le = (bytes: Uint8Array, at: number) => bytes[at] + bytes[at + 1] * 256;

/** Kode tahap pada kurva: 0 dalam, 1 ringan, 2 REM, 3 insomnia, 4 bangun (wiki SDK, SleepPrecisionData.sleepLine). */
const STAGE_BY_CODE: SleepStage[] = ['deep', 'light', 'rem', 'awake', 'awake'];

export interface SleepSession {
  startMinute: number;
  endMinute: number;
  segments: SleepSegment[];
}

/**
 * Blok A3 (ringkasan, >= 35 byte): [0..3] mulai bulan/tanggal/jam/menit,
 * [4..7] bangun, [15] kualitas, [16] berapa kali terbangun, [19..20] menit
 * tidur dalam LE, [21..22] ringan, [25..26] total, [33..34] detik per titik
 * kurva (selalu 60), [35] tipe akurasi.
 * Blok A5 (kurva): satu nilai 16-bit big-endian per titik, tahap = 3 bit teratas.
 */
function parseSession(record: Uint8Array): SleepSession | null {
  const blocks = readBlocks(record);
  const summary = blocks.get(0xa3);
  if (!summary || summary.length < 35) return null;
  const startMinute = summary[2] * 60 + summary[3];
  const endMinute = summary[6] * 60 + summary[7];
  const deep = u16le(summary, 19);
  const light = u16le(summary, 21);
  const secondsPerPoint = u16le(summary, 33) || 60;
  const accurateType = summary.length >= 36 ? summary[35] : 0;

  const segments: SleepSegment[] = [];
  const curve = blocks.get(0xa5);
  // Tipe akurasi 2 memakai transformasi kurva lain di SDK yang belum pernah teramati - pakai ringkasan saja.
  if (curve && curve.length >= 2 && accurateType !== 2) {
    const minutesPerPoint = secondsPerPoint / 60;
    for (let at = 0; at + 1 < curve.length; at += 2) {
      const code = Math.min((curve[at] & 0xe0) >> 5, 4);
      const stage = STAGE_BY_CODE[code];
      const last = segments[segments.length - 1];
      if (last && last.stage === stage) last.minutes += minutesPerPoint;
      else segments.push({ stage, minutes: minutesPerPoint });
    }
  } else {
    // Tanpa kurva urutan tahap tidak diketahui; hanya totalnya yang benar.
    if (light > 0) segments.push({ stage: 'light', minutes: light });
    if (deep > 0) segments.push({ stage: 'deep', minutes: deep });
  }
  if (segments.length === 0) return null;
  return { startMinute, endMinute, segments };
}

export function parseSleepSessions(packets: Uint8Array[]): SleepSession[] {
  return splitRecords(joinPayloads(packets))
    .map(parseSession)
    .filter((session): session is SleepSession => session !== null);
}

const sessionMinutes = (session: SleepSession) => session.segments.reduce((sum, s) => sum + s.minutes, 0);

/** Menit dari akhir `a` ke awal `b`, memperhitungkan lewat tengah malam. */
const gapMinutes = (a: SleepSession, b: SleepSession) => (b.startMinute - a.endMinute + 24 * 60) % (24 * 60);

/** Sesi yang berjarak paling lama ini dianggap satu malam yang sama (terbangun sebentar). */
const MAX_GAP_MINUTES = 120;

/**
 * Band bisa mencatat satu malam sebagai beberapa sesi bila pengguna terbangun
 * sebentar (teramati nyata: 2 sesi berjarak 15 menit). DaySnapshot hanya
 * menampung satu malam, jadi sesi yang berdekatan digabung dengan jeda
 * sebagai tahap "bangun"; kalau ada beberapa kelompok (mis. tidur siang),
 * dipilih kelompok dengan waktu tidur terpanjang.
 */
export function mergeSleepSessions(sessions: SleepSession[], dayOffset: number): SleepNight | null {
  if (sessions.length === 0) return null;
  const groups: SleepSession[][] = [];
  for (const session of sessions) {
    const group = groups[groups.length - 1];
    if (group && gapMinutes(group[group.length - 1], session) <= MAX_GAP_MINUTES) group.push(session);
    else groups.push([session]);
  }
  const total = (group: SleepSession[]) => group.reduce((sum, s) => sum + sessionMinutes(s), 0);
  const best = groups.reduce((a, b) => (total(b) > total(a) ? b : a));

  const segments: SleepSegment[] = [];
  best.forEach((session, i) => {
    if (i > 0) {
      const gap = gapMinutes(best[i - 1], session);
      if (gap > 0) segments.push({ stage: 'awake', minutes: gap });
    }
    for (const segment of session.segments) {
      const last = segments[segments.length - 1];
      if (last && last.stage === segment.stage) last.minutes += segment.minutes;
      else segments.push({ ...segment });
    }
  });
  return {
    dayOffset,
    startMinute: best[0].startMinute,
    endMinute: best[best.length - 1].endMinute,
    segments,
  };
}
