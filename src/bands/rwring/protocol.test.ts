import { describe, expect, it } from 'vitest';

import { fromHex, toHex } from '../../ble/bytes';
import {
  FrameAssembler,
  Key,
  KeyFlag,
  ackFor,
  buildDay,
  buildFrame,
  crc16,
  deleteRequest,
  emptyStore,
  looksLikeRwRing,
  mergeHistory,
  needsAck,
  parseFirmware,
  parseMuslimGoal,
  parsePower,
  parseStore,
  pruneStore,
  readRequest,
  sessionRequest,
  setTimeRequest,
  timeZoneRequest,
} from './index';

// Byte NYATA dari Ring Tasbih R1 (33:02:00:01:B0:46, firmware "30330204")
// lewat tools/probe_r1ring.py, 2026-12-07 sekitar 14:45 WIB.
const CURRENT_DAY =
  '32a982f90000076f000a60ad00ecf220 32a8b3800000004a00006754000936c0 32a8c190000000000000000000000000' +
  '32a8cfa0000000000000000000000000 32a8ddb0000000000000000000000000 32a8ebc0000000000000000000000000' +
  '32a8f9d0000000780000a792000ef100 32a907e0000001a20002479100340bc0 32a915f00000004400005ef500087780' +
  '32a92400000000dc00013314001b6480';
const MUSLIM_COUNT =
  '32a8c18f00000000 32a8cf9f00000000 32a8ddaf00000000 32a8ebbf00000000 32a8f9cf00000000 32a907df00000001' +
  '32a915ef0000000c 32a923ff0000000c 32a9320f0000000c 32a9401f0000000c 32a94e2f0000000c 32a95c3f0000000d' +
  '32a96a4f0000001d 32a9785f0000001d 32a9831f0000001d';

const now = new Date(2026, 11, 7, 15, 0);

describe('frame RW - paket nyata', () => {
  it('CRC-16/ARC', () => {
    expect(crc16(new TextEncoder().encode('123456789'))).toBe(0xbb3d);
  });

  it('perintah sama persis dengan byte yang diterima cincin', () => {
    expect(toHex(timeZoneRequest(7 * 60))).toBe('ab 01 00 05 79 f1 02 02 00 1c 02');
    expect(toHex(setTimeRequest(new Date(2026, 11, 7, 14, 44, 52)))).toBe('ab 01 00 09 37 b7 02 01 00 1a 0c 07 0e 2c 34');
    expect(toHex(readRequest(Key.FirmwareVersion))).toBe('ab 01 00 03 cc a2 02 04 10');
    expect(toHex(readRequest(Key.Power))).toBe('ab 01 00 03 fc a0 02 03 10');
    expect(toHex(readRequest(Key.MuslimCountGoal))).toBe('ab 01 00 03 0c 88 02 60 10');
    expect(toHex(readRequest(Key.ActivityCurrentDay))).toBe('ab 01 00 03 ad 1a 05 1a 10');
    expect(toHex(readRequest(Key.HeartRate))).toBe('ab 01 00 03 3d 11 05 03 10');
    expect(toHex(readRequest(Key.Sleep))).toBe('ab 01 00 03 9d 12 05 05 10');
    expect(toHex(readRequest(Key.MuslimCount))).toBe('ab 01 00 03 3d 1e 05 17 10');
  });

  it('session dan delete', () => {
    expect(toHex(sessionRequest()).endsWith('03 02 20 00 00 00 01')).toBe(true);
    const del = deleteRequest(Key.HeartRate);
    expect(del[8]).toBe(KeyFlag.Delete);
  });

  it('baterai, firmware, target tasbih', () => {
    expect(parsePower(fromHex('4a0f30'))).toEqual({ percent: 74, charging: false, millivolts: 3888 });
    expect(parseFirmware(fromHex('02050800300040003330333330323034'))).toBe('30330204');
    expect(parseMuslimGoal(fromHex('00000021'))).toBe(33);
  });

  it('perakit: frame terpecah, frame bergabung, sampah di depan', () => {
    const a = buildFrame(Key.Power, KeyFlag.Read, fromHex('4a0f30'), true);
    const b = buildFrame(Key.MuslimCount, KeyFlag.Read, fromHex(MUSLIM_COUNT), true);
    const joined = new Uint8Array([0x00, 0x13, ...a, ...b]);
    const asm = new FrameAssembler();
    expect(asm.push(joined.subarray(0, 9))).toHaveLength(0);
    const frames = [...asm.push(joined.subarray(9, 40)), ...asm.push(joined.subarray(40))];
    expect(frames.map((f) => [f.key, f.keyFlag, f.crcOk, f.payload.length])).toEqual([
      [Key.Power, KeyFlag.Read, true, 3],
      [Key.MuslimCount, KeyFlag.Read, true, 120],
    ]);
    expect(needsAck(frames[0])).toBe(false);
  });

  it('frame berflag 01 dari cincin dibalas ACK', () => {
    const [push] = new FrameAssembler().push(buildFrame(0x0253, KeyFlag.Update, [0, 0, 0, 5]));
    expect(needsAck(push)).toBe(true);
    expect(toHex(ackFor(push)).slice(0, 5)).toBe('ab 11');
    expect(ackFor(push).length).toBe(9);
  });

  it('pengenal nama/service', () => {
    expect(looksLikeRwRing('R1')).toBe(true);
    expect(looksLikeRwRing('R1 B046')).toBe(true);
    expect(looksLikeRwRing('R10')).toBe(false);
    expect(looksLikeRwRing('R99 D2DF')).toBe(false);
    expect(looksLikeRwRing('Apa saja', ['0000a00a-0000-1000-8000-00805f9b34fb'])).toBe(true);
  });
});

describe('riwayat RW - data nyata', () => {
  it('langkah hari ini: total 1903 dari cincin, ember per jam yang berisi', () => {
    const store = mergeHistory(emptyStore(), 'steps', fromHex(CURRENT_DAY));
    const day = buildDay(store, 0, now);
    expect(day.date).toBe('2026-12-07');
    expect(day.summary).toEqual({ steps: 1903, caloriesKcal: 68, distanceM: 1553 });
    expect(day.steps.map((s) => [s.minuteOfDay / 60, s.steps])).toEqual([
      [0, 74],
      [5, 120],
      [6, 418],
      [7, 68],
      [8, 220],
    ]);
  });

  it('tasbih: kumulatif per jam, total 29', () => {
    const day = buildDay(mergeHistory(emptyStore(), 'tasbih', fromHex(MUSLIM_COUNT)), 0, now);
    expect(day.tasbih?.count).toBe(29);
    expect(day.tasbih?.hourly.at(-1)).toEqual({ minuteOfDay: 14 * 60 + 45, value: 29 });
    expect(day.tasbih?.hourly).toHaveLength(15);
  });

  it('rekaman yang dikirim ulang tidak dobel; total langkah yang lebih baru menimpa', () => {
    let store = mergeHistory(emptyStore(), 'steps', fromHex(CURRENT_DAY));
    store = mergeHistory(store, 'steps', fromHex(CURRENT_DAY));
    // Sinkron berikutnya: cincin sudah menghapus ember lama, hanya total baru + ember jam 9.
    const later = fromHex('32a99f19 00 0007d0 000a60ad 00ecf220 32a93210 00 000064 00000000 00000000');
    store = mergeHistory(store, 'steps', later);
    const day = buildDay(store, 0, now);
    expect(day.summary?.steps).toBe(2000);
    expect(day.steps.map((s) => s.minuteOfDay / 60)).toEqual([0, 5, 6, 7, 8, 9]);
  });

  it('simpanan bertahan lewat JSON dan rekaman lama dipangkas', () => {
    const store = mergeHistory(emptyStore(), 'tasbih', fromHex(MUSLIM_COUNT));
    const restored = parseStore(JSON.parse(JSON.stringify(store)));
    expect(buildDay(restored, 0, now).tasbih?.count).toBe(29);
    const tenDaysLater = new Date(2026, 11, 17, 12, 0);
    expect(buildDay(pruneStore(restored, tenDaysLater), 10, tenDaysLater).tasbih).toBeNull();
    expect(parseStore({ version: 9 })).toEqual(emptyStore());
  });
});

// Rekaman SINTETIS menurut layout SDK (b7/f.java R/O/V, p0.java) - BELUM
// dicocokkan ke byte nyata karena riwayat sudah dihapus RWFit saat probe.
const ts = (y: number, mo: number, d: number, h: number, mi: number) => {
  const s = (Date.UTC(y, mo - 1, d, h, mi) - Date.UTC(2000, 0, 1)) / 1000;
  return [s >>> 24, (s >>> 16) & 0xff, (s >>> 8) & 0xff, s & 0xff];
};

describe('riwayat RW (layout SDK)', () => {
  it('HR per menit, SpO2 per jam, tidur dari urutan kejadian', () => {
    const heart = Uint8Array.from([...ts(2026, 12, 7, 9, 0), 72, 0, ...ts(2026, 12, 7, 9, 5), 0, 0]);
    const spo2 = Uint8Array.from([...ts(2026, 12, 7, 2, 10), 96, 0, ...ts(2026, 12, 7, 2, 40), 98, 0]);
    const sleep = Uint8Array.from([
      ...ts(2026, 12, 6, 23, 0), 17, 0, 0,
      ...ts(2026, 12, 6, 23, 20), 1, 0, 0,
      ...ts(2026, 12, 7, 1, 20), 2, 0, 0,
      ...ts(2026, 12, 7, 4, 0), 4, 0, 0,
      ...ts(2026, 12, 7, 5, 0), 34, 0, 0,
      // Tidur siang tidak dihitung sebagai tidur malam.
      ...ts(2026, 12, 7, 13, 0), 18, 0, 0,
      ...ts(2026, 12, 7, 13, 30), 34, 0, 0,
    ]);
    let store = mergeHistory(emptyStore(), 'heart', heart);
    store = mergeHistory(store, 'spo2', spo2);
    // Tidur datang per potongan (GET_DEL_GET_DEL): dua potongan tetap jadi satu malam.
    store = mergeHistory(store, 'sleep', sleep.subarray(0, 14));
    store = mergeHistory(store, 'sleep', sleep.subarray(14));
    const day = buildDay(store, 0, now);
    expect(day.heartRate).toEqual([{ minuteOfDay: 540, value: 72 }]);
    expect(day.spo2).toEqual([{ dayOffset: 0, hour: 2, min: 96, max: 98 }]);
    expect(day.sleep).toEqual({
      dayOffset: 0,
      startMinute: 23 * 60,
      endMinute: 5 * 60,
      segments: [
        { stage: 'light', minutes: 20 },
        { stage: 'deep', minutes: 120 },
        { stage: 'light', minutes: 160 },
        { stage: 'rem', minutes: 60 },
      ],
    });
    expect(buildDay(store, 1, now).sleep).toBeNull();
  });

  it('simpanan kosong menghasilkan hari kosong', () => {
    expect(buildDay(emptyStore(), 0, now)).toMatchObject({ summary: null, steps: [], heartRate: [], spo2: [], sleep: null, tasbih: null });
  });
});
