import { describe, expect, it } from 'vitest';

import { sleepStageMinutes } from '../../domain/DaySnapshot';
import {
  BATTERY_REPLY,
  CURRENT_STEPS_REPLY,
  LIVE_HR_PENDING,
  LIVE_HR_VALUE,
  ORIGIN_DAY0_SUBSET,
  ORIGIN_DAY1_FIRST,
  PASSWORD_REPLY,
  SLEEP_DAY0,
  SLEEP_DAY1_EMPTY,
} from './__fixtures__/probe-2026-11-29';
import {
  originRequest,
  parseBattery,
  parseCurrentSteps,
  parseLiveHeartRate,
  parsePasswordReply,
  passwordRequest,
  sleepRequest,
} from './commands';
import { assembleOriginRecords, crc16Modbus, isOriginEnd, parseOriginRecord, summarizeOriginDay, type FiveMinuteRecord } from './origin';
import { mergeSleepSessions, parseSleepSessions } from './sleep';

const hex = (value: string) => Uint8Array.from(value.match(/../g)!.map((byte) => Number.parseInt(byte, 16)));
const records = (packets: string[]) =>
  assembleOriginRecords(packets.map(hex))
    .map(parseOriginRecord)
    .filter((record): record is FiveMinuteRecord => record !== null);

describe('perintah', () => {
  it('password sama persis dengan yang diterima band nyata (status 6 = cocok + jam tersetel)', () => {
    // WIB (UTC+7): getTimezoneOffset() = -420 -> 28 x 15 menit.
    const now = new Date(2026, 10, 29, 15, 4, 45);
    now.getTimezoneOffset = () => -420;
    expect(Array.from(passwordRequest(now))).toEqual([
      0xa1, 0, 0, 0, 0x07, 0xea, 11, 29, 15, 4, 45, 1, 1, 28, 0, 0, 0, 0, 0, 0,
    ]);
  });

  it('data 5 menit dan tidur', () => {
    expect(Array.from(originRequest(1)).slice(0, 4)).toEqual([0xdf, 1, 0, 1]);
    expect(originRequest(1)).toHaveLength(20);
    expect(Array.from(sleepRequest(0))).toEqual([0xe0, 0]);
  });
});

describe('balasan nyata', () => {
  it('password', () => {
    expect(parsePasswordReply(hex(PASSWORD_REPLY))).toEqual({ ok: true, deviceNumber: 5931, firmware: '0.118.2.0' });
    const rejected = hex(PASSWORD_REPLY);
    rejected[3] = 0;
    expect(parsePasswordReply(rejected)).toEqual({ ok: false });
  });

  it('baterai', () => {
    expect(parseBattery(hex(BATTERY_REPLY))).toEqual({ percent: 100, charging: false });
  });

  it('langkah harian', () => {
    expect(parseCurrentSteps(hex(CURRENT_STEPS_REPLY))).toBe(1954);
  });

  it('detak jantung live', () => {
    expect(parseLiveHeartRate(hex(LIVE_HR_PENDING))).toEqual({ status: 'pending' });
    expect(parseLiveHeartRate(hex(LIVE_HR_VALUE))).toEqual({ status: 'value', bpm: 79 });
  });
});

describe('data 5 menit (DF)', () => {
  it('CRC-16/MODBUS sesuai vektor standar', () => {
    expect(crc16Modbus(new TextEncoder().encode('123456789'))).toBe(0x4b37);
  });

  it('menyusun rekaman dari paket nyata dan mengenali paket akhir', () => {
    const packets = ORIGIN_DAY0_SUBSET.map(hex);
    expect(isOriginEnd(packets[packets.length - 1])).toBe(true);
    expect(records(ORIGIN_DAY0_SUBSET).map((r) => [r.minuteOfDay, r.steps, r.distanceM, r.caloriesKcal])).toEqual([
      [10 * 60 + 35, 444, 371, 18.3],
      [10 * 60 + 40, 510, 427, 21],
      [10 * 60 + 35, 0, 0, 0],
      [10 * 60 + 40, 0, 0, 0],
    ]);
  });

  it('membuang rekaman yang rusak (CRC tidak cocok)', () => {
    const packets = ORIGIN_DAY0_SUBSET.slice();
    const damaged = hex(packets[1]);
    damaged[10] ^= 0xff;
    packets[1] = Array.from(damaged, (b) => b.toString(16).padStart(2, '0')).join('');
    expect(records(packets)).toHaveLength(3);
  });

  it('detak jantung per menit dari blok denyut', () => {
    const [first] = records(ORIGIN_DAY1_FIRST);
    expect(first.minuteOfDay).toBe(22 * 60);
    expect(first.heartRate.length).toBe(5);
  });

  it('rekaman di menit yang sama (jam band mundur) digabung, langkah tidak hilang', () => {
    const { steps, heartRate } = summarizeOriginDay(records(ORIGIN_DAY0_SUBSET), '2026-11-29');
    expect(steps).toEqual([
      { date: '2026-11-29', minuteOfDay: 635, steps: 444, distanceM: 371, caloriesKcal: 18.3 },
      { date: '2026-11-29', minuteOfDay: 640, steps: 510, distanceM: 427, caloriesKcal: 21 },
    ]);
    expect(heartRate.every((point) => point.value >= 30 && point.value <= 210)).toBe(true);
  });
});

describe('tidur presisi (E0)', () => {
  it('dua sesi nyata: ringkasan cocok persis dengan kurva', () => {
    const sessions = parseSleepSessions(SLEEP_DAY0.map(hex));
    expect(sessions.map((s) => [s.startMinute, s.endMinute])).toEqual([
      [2 * 60 + 27, 6 * 60 + 9],
      [6 * 60 + 24, 9 * 60 + 29],
    ]);
    const minutes = (i: number, stage: string) =>
      sessions[i].segments.filter((s) => s.stage === stage).reduce((sum, s) => sum + s.minutes, 0);
    expect([minutes(0, 'deep'), minutes(0, 'light')]).toEqual([75, 147]);
    expect([minutes(1, 'deep'), minutes(1, 'light')]).toEqual([40, 145]);
  });

  it('sesi berjarak 15 menit digabung jadi satu malam dengan jeda bangun', () => {
    const night = mergeSleepSessions(parseSleepSessions(SLEEP_DAY0.map(hex)), 0);
    expect(night).not.toBeNull();
    expect([night!.startMinute, night!.endMinute]).toEqual([147, 569]);
    expect(sleepStageMinutes(night!)).toEqual({ deep: 115, light: 292, rem: 0, awake: 15 });
  });

  it('hari tanpa tidur', () => {
    expect(mergeSleepSessions(parseSleepSessions(SLEEP_DAY1_EMPTY.map(hex)), 1)).toBeNull();
  });

  it('tidur siang yang jauh dari tidur malam tidak digabung', () => {
    const night = { startMinute: 60, endMinute: 360, segments: [{ stage: 'deep' as const, minutes: 300 }] };
    const nap = { startMinute: 780, endMinute: 820, segments: [{ stage: 'light' as const, minutes: 40 }] };
    expect(mergeSleepSessions([night, nap], 0)).toEqual({ dayOffset: 0, ...night });
  });
});
