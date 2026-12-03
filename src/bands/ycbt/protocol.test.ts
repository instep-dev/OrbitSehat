import { describe, expect, it } from 'vitest';

import { fromHex, toHex } from '../../ble/bytes';
import {
  FrameAssembler,
  buildDay,
  buildFrame,
  crc16,
  deviceInfoRequest,
  errorCode,
  historyAck,
  historyQuery,
  measureStart,
  measureStop,
  monitorRequest,
  parseDeviceInfo,
  parseHistoryHeader,
  parseLiveReading,
  setTimeRequest,
  terminalCrc,
} from './index';

const one = (hex: string) => {
  const frames = new FrameAssembler().push(fromHex(hex));
  expect(frames).toHaveLength(1);
  return frames[0];
};

// Frame NYATA dari cincin R99 (07:35:00:03:D2:DF, firmware 2.32) lewat
// tools/probe_ycring.py, 2026-12-03.
describe('YCBT frame - paket nyata', () => {
  it('CRC-16/CCITT-FALSE cocok dengan balasan cincin', () => {
    expect(crc16(new TextEncoder().encode('123456789'))).toBe(0x29b1);
    const f = one('02 00 07 00 fe ce de');
    expect(f.crcOk).toBe(true);
    expect(errorCode(f)).toBe(0xfe);
  });

  it('perintah yang dikirim sama persis dengan byte yang diterima cincin', () => {
    expect(toHex(deviceInfoRequest())).toBe('02 00 08 00 47 43 6f ec');
    expect(toHex(historyQuery(0x06))).toBe('05 06 06 00 83 20');
    expect(toHex(measureStart('heart'))).toBe('03 2f 08 00 01 00 4f 1b');
    expect(toHex(measureStop('heart'))).toBe('03 2f 08 00 00 00 7e 28');
    expect(toHex(monitorRequest('heart', true))).toBe('01 0c 08 00 01 1e 96 85');
    expect(toHex(monitorRequest('spo2', true))).toBe('01 26 08 00 01 1e 8c cb');
    expect(toHex(historyAck(true))).toBe('05 80 07 00 00 f3 6a');
  });

  it('interval monitor tidak boleh di bawah 30 menit', () => {
    expect(monitorRequest('heart', true, 10)[5]).toBe(30);
  });

  it('device info: id 163, firmware 2.32, baterai 100%', () => {
    const f = one('02 00 1e 00 a3 00 20 02 00 64 00 01 00 03 00 00 00 00 00 00 00 00 01 00 00 00 00 00 ca 1d');
    expect(f.crcOk).toBe(true);
    expect(parseDeviceInfo(f)).toEqual({ deviceId: 163, firmware: '2.32', battery: { percent: 100, charging: false } });
  });

  it('riwayat kosong pada cincin baru: header `00 00`', () => {
    const f = one('05 06 08 00 00 00 57 05');
    expect(f.crcOk).toBe(true);
    expect(parseHistoryHeader(f.payload)).toBeNull();
  });

  it('pengukuran HR gagal saat cincin tidak di jari: `04 0e 00 02`', () => {
    expect(parseLiveReading(one('04 0e 08 00 00 02 98 62'))).toEqual({ kind: 'finished', mode: 0, ok: false });
  });

  it('pengukuran live dengan cincin di jari', () => {
    expect(parseLiveReading(one(toHex(buildFrame(6, 0x01, [0x4b]))))).toEqual({ kind: 'heart', value: 75 });
    expect(parseLiveReading(one(toHex(buildFrame(6, 0x02, [0x63]))))).toEqual({ kind: 'spo2', value: 99 });
    expect(parseLiveReading(one(toHex(buildFrame(4, 0x0e, [0x02, 0x01]))))).toEqual({ kind: 'finished', mode: 2, ok: true });
  });

  it('rekaman "all" nyata sesudah ukur SpO2 manual: 2026-12-03 11:29, SpO2 99%', () => {
    const all = fromHex('17 0f a4 32 00 00 00 00 00 63 00 00 00 00 0f 00 00 00 40 e3');
    const day = buildDay({ all }, 0, new Date(2026, 11, 3, 12, 0));
    expect(day.spo2).toEqual([{ dayOffset: 0, hour: 11, min: 99, max: 99 }]);
    // Langkah 0 di penghitung kumulatif -> belum ada ringkasan.
    expect(day.summary).toBeNull();
  });

  it('setel jam: tahun LE, Senin = 0', () => {
    // Kamis 3 Desember 2026 11:15:12
    const frame = setTimeRequest(new Date(2026, 11, 3, 11, 15, 12));
    expect(toHex(frame.subarray(4, 12))).toBe('ea 07 0c 03 0b 0f 0c 03');
  });
});

describe('FrameAssembler', () => {
  it('menyambung frame yang terpecah dan memisah frame yang bergabung', () => {
    const a = buildFrame(5, 0x15, [1, 2, 3, 4, 5, 6, 7, 8]);
    const b = buildFrame(6, 0x01, [72]);
    const joined = new Uint8Array([...a, ...b]);
    const asm = new FrameAssembler();
    expect(asm.push(joined.subarray(0, 5))).toHaveLength(0);
    const frames = asm.push(joined.subarray(5));
    expect(frames.map((f) => [f.group, f.cmd, f.crcOk])).toEqual([
      [5, 0x15, true],
      [6, 0x01, true],
    ]);
    expect(parseLiveReading(frames[1])).toEqual({ kind: 'heart', value: 72 });
  });
});

// Rekaman SINTETIS menurut layout SDK (DataUnpack.unpackHealthData) - BELUM
// dicocokkan ke byte nyata karena riwayat cincin masih kosong saat probe.
const secondsSince2000 = (y: number, mo: number, d: number, h: number, mi: number) =>
  (Date.UTC(y, mo - 1, d, h, mi) - Date.UTC(2000, 0, 1)) / 1000;
const le = (value: number, bytes: number) => Array.from({ length: bytes }, (_, i) => (value >>> (8 * i)) & 0xff);
const ts = (y: number, mo: number, d: number, h: number, mi: number) => le(secondsSince2000(y, mo, d, h, mi), 4);

describe('riwayat YCBT (layout SDK)', () => {
  const now = new Date(2026, 11, 3, 12, 0);

  it('header riwayat dan CRC terminal', () => {
    expect(parseHistoryHeader(Uint8Array.from([0x2c, 0, 6, 0, 0, 0, 0x08, 0x01, 0, 0]))).toEqual({
      records: 44,
      packets: 6,
      bytes: 264,
    });
    expect(terminalCrc(Uint8Array.from([6, 0, 8, 1, 0x34, 0x12]))).toBe(0x1234);
  });

  it('membangun satu hari: langkah, HR per menit, SpO2 per jam, tidur', () => {
    const sport = Uint8Array.from([
      ...ts(2026, 12, 3, 8, 0), ...ts(2026, 12, 3, 8, 30), ...le(1200, 2), ...le(850, 2), ...le(45, 2),
      ...ts(2026, 12, 2, 9, 0), ...ts(2026, 12, 2, 9, 30), ...le(999, 2), ...le(1, 2), ...le(1, 2),
    ]);
    const heart = Uint8Array.from([
      ...ts(2026, 12, 3, 9, 0), 0, 70,
      ...ts(2026, 12, 3, 9, 0), 0, 72, // kirim ulang menit yang sama -> ditimpa
      ...ts(2026, 12, 3, 9, 30), 0, 0, // 0 = cincin tidak dipakai
    ]);
    const spo2 = Uint8Array.from([...ts(2026, 12, 3, 2, 10), 0, 96, ...ts(2026, 12, 3, 2, 40), 0, 98]);
    const all = Uint8Array.from([...ts(2026, 12, 3, 10, 0), ...le(1500, 2), 70, 0, 0, 97, ...new Array(10).fill(0)]);
    const sleep = Uint8Array.from([
      0xaf, 0xfa, ...le(20 + 3 * 8, 2), ...ts(2026, 12, 2, 23, 0), ...ts(2026, 12, 3, 5, 0), ...new Array(8).fill(0),
      0xf2, ...ts(2026, 12, 2, 23, 0), ...le(3 * 3600, 3),
      0xf1, ...ts(2026, 12, 3, 2, 0), ...le(2 * 3600, 3),
      0xf4, ...ts(2026, 12, 3, 4, 0), ...le(3600, 3),
    ]);

    const day = buildDay({ sport, heart, spo2, all, sleep }, 0, now);
    expect(day.date).toBe('2026-12-03');
    expect(day.steps).toEqual([{ date: '2026-12-03', minuteOfDay: 480, steps: 1200, caloriesKcal: 45, distanceM: 850 }]);
    // Penghitung kumulatif "all" (1500) lebih besar dari jumlah ember (1200).
    expect(day.summary).toEqual({ steps: 1500, caloriesKcal: 45, distanceM: 850 });
    expect(day.heartRate).toEqual([{ minuteOfDay: 540, value: 72 }]);
    expect(day.spo2).toEqual([
      { dayOffset: 0, hour: 2, min: 96, max: 98 },
      { dayOffset: 0, hour: 10, min: 97, max: 97 },
    ]);
    expect(day.sleep).toEqual({
      dayOffset: 0,
      startMinute: 23 * 60,
      endMinute: 5 * 60,
      segments: [
        { stage: 'light', minutes: 180 },
        { stage: 'deep', minutes: 120 },
        { stage: 'awake', minutes: 60 },
      ],
    });

    const yesterday = buildDay({ sport, heart, spo2, all, sleep }, 1, now);
    expect(yesterday.summary?.steps).toBe(999);
    expect(yesterday.sleep).toBeNull();
  });

  it('riwayat kosong menghasilkan hari kosong', () => {
    const day = buildDay({}, 0, now);
    expect(day).toMatchObject({ summary: null, steps: [], heartRate: [], spo2: [], sleep: null });
  });
});
