import { describe, expect, it } from 'vitest';

import { B8_PACKET_0, B8_PACKET_1 } from './__fixtures__/settings-2026-11-29';
import { bloodPressureStart, bloodPressureStop, parseBloodPressure } from './commands';
import {
  SPO2_NIGHT_DEFAULT_WINDOW,
  buildSettingWrite,
  defaultsToEnable,
  parseSettings,
  parseSettingWriteAck,
  parseSpo2Night,
  settingsReadRequest,
  spo2NightReadRequest,
  spo2NightWriteRequest,
  switchState,
} from './settings';

const hex = (value: string) => Uint8Array.from(value.match(/../g)!.map((byte) => Number.parseInt(byte, 16)));
const bytes = (...values: number[]) => {
  const out = new Uint8Array(20);
  values.forEach((value, i) => (out[i] = value));
  return out;
};

describe('pengaturan B8 (paket nyata dari band)', () => {
  const settings = parseSettings([hex(B8_PACKET_0), hex(B8_PACKET_1)])!;

  it('permintaan baca', () => {
    expect(Array.from(settingsReadRequest())).toEqual([0xb8, 0x02]);
  });

  it('membaca keadaan nyata: HRV, stres, tekanan darah, suhu semuanya mati', () => {
    expect(settings).not.toBeNull();
    expect(switchState(settings, 'hrv')).toBe('off');
    expect(switchState(settings, 'stress')).toBe('off');
    expect(switchState(settings, 'bloodPressure')).toBe('off');
    expect(switchState(settings, 'temperature')).toBe('off');
  });

  it('urutan paket tidak berpengaruh, dan paket yang kurang membuat hasil null', () => {
    expect(parseSettings([hex(B8_PACKET_1), hex(B8_PACKET_0)])).not.toBeNull();
    expect(parseSettings([hex(B8_PACKET_0)])).toBeNull();
    expect(parseSettings([])).toBeNull();
  });

  it('menyalakan HRV hanya mengubah satu byte di paket pertama (+ penanda tulis)', () => {
    const write = buildSettingWrite(settings, 'hrv', true);
    const original = hex(B8_PACKET_0);
    expect(write.packetIndex).toBe(0);
    const changed = Array.from(write.packet).flatMap((value, i) => (value !== original[i] ? [i] : []));
    expect(changed).toEqual([1, 12]);
    expect(write.packet[1]).toBe(1);
    expect(write.packet[12]).toBe(1);
  });

  it('menyalakan stres mengubah paket kedua', () => {
    const write = buildSettingWrite(settings, 'stress', true);
    const original = hex(B8_PACKET_1);
    expect(write.packetIndex).toBe(1);
    const changed = Array.from(write.packet).flatMap((value, i) => (value !== original[i] ? [i] : []));
    expect(changed).toEqual([1, 9]);
    expect(write.packet[9]).toBe(1);
  });

  it('mematikan kembali memakai nilai 2, bukan 0 (0 berarti tidak didukung)', () => {
    const on = buildSettingWrite(settings, 'hrv', true);
    const reread = parseSettings([Uint8Array.from([...on.packet.subarray(0, 1), 2, ...on.packet.subarray(2)]), hex(B8_PACKET_1)])!;
    expect(switchState(reread, 'hrv')).toBe('on');
    expect(buildSettingWrite(reread, 'hrv', false).packet[12]).toBe(2);
  });

  it('menolak saklar yang tidak didukung band', () => {
    const packet0 = hex(B8_PACKET_0);
    packet0[12] = 0;
    const unsupported = parseSettings([packet0, hex(B8_PACKET_1)])!;
    expect(switchState(unsupported, 'hrv')).toBe('unsupported');
    expect(() => buildSettingWrite(unsupported, 'hrv', true)).toThrow();
  });

  it('tidak mengubah paket asli (salinan)', () => {
    buildSettingWrite(settings, 'hrv', true);
    expect(settings.packets[0][12]).toBe(2);
  });

  it('balasan tulis: [1] = 1 berhasil, paket hasil baca bukan balasan tulis', () => {
    expect(parseSettingWriteAck(bytes(0xb8, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0))).toEqual({ packetIndex: 0, ok: true });
    expect(parseSettingWriteAck(bytes(0xb8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1))).toEqual({ packetIndex: 1, ok: false });
    expect(parseSettingWriteAck(hex(B8_PACKET_0))).toBeNull();
  });
});

describe('bawaan pengukuran otomatis saat pertama tersambung', () => {
  it('menyalakan yang masih mati, dengan urutan tetap', () => {
    expect(defaultsToEnable({ hrv: 'off', stress: 'off', spo2: 'off' })).toEqual(['hrv', 'stress', 'spo2']);
  });

  it('yang sudah nyala dibiarkan, dan tidak ada yang perlu dilakukan bila semuanya nyala', () => {
    expect(defaultsToEnable({ hrv: 'on', stress: 'off', spo2: 'on' })).toEqual(['stress']);
    expect(defaultsToEnable({ hrv: 'on', stress: 'on', spo2: 'on' })).toEqual([]);
  });

  it('yang tidak didukung band dilewati', () => {
    expect(defaultsToEnable({ hrv: 'unsupported', stress: 'off', spo2: 'on' })).toEqual(['stress']);
  });

  it('status tidak lengkap terbaca = jangan mengubah band sama sekali', () => {
    expect(defaultsToEnable({ hrv: 'off', stress: 'unknown', spo2: 'off' })).toBeNull();
  });
});

// Balasan BACA B3 sudah teramati dari band nyata (2026-11-29); permintaan dan
// balasan TULIS B3 masih dari kode SDK (operate/vp_b + demo SPO2H_AUTO_DETECT_*).
describe('SpO2 otomatis malam (B3)', () => {
  it('balasan baca nyata: jendela 22:00-08:00, SpO2 otomatis MATI', () => {
    // `b3 01 00 01 16 00 08 00 00 ...` - dibaca dari AirFit Pro setelah password diterima.
    expect(parseSpo2Night(hex('b301000116000800000000000000000000000000'))).toEqual({
      kind: 'read',
      ok: true,
      setting: { enabled: false, startHour: 22, startMinute: 0, endHour: 8, endMinute: 0 },
    });
  });

  it('permintaan baca dan tulis sama dengan yang dibangun SDK', () => {
    expect(Array.from(spo2NightReadRequest()).slice(0, 8)).toEqual([0xb3, 0, 1, 22, 0, 8, 0, 0]);
    expect(Array.from(spo2NightWriteRequest(true)).slice(0, 8)).toEqual([0xb3, 0, 0, 22, 0, 8, 0, 1]);
    expect(Array.from(spo2NightWriteRequest(false)).slice(0, 8)).toEqual([0xb3, 0, 0, 22, 0, 8, 0, 0]);
    expect(spo2NightWriteRequest(true)).toHaveLength(20);
  });

  it('tulis memakai jendela waktu yang sudah ada di band bila wajar', () => {
    const packet = spo2NightWriteRequest(true, { enabled: false, startHour: 23, startMinute: 30, endHour: 7, endMinute: 0 });
    expect(Array.from(packet).slice(3, 7)).toEqual([23, 30, 7, 0]);
  });

  it('jendela tak wajar (mis. semua nol) diganti jendela bawaan', () => {
    const packet = spo2NightWriteRequest(true, { enabled: false, startHour: 0, startMinute: 0, endHour: 0, endMinute: 0 });
    const w = SPO2_NIGHT_DEFAULT_WINDOW;
    expect(Array.from(packet).slice(3, 7)).toEqual([w.startHour, w.startMinute, w.endHour, w.endMinute]);
  });

  it('balasan baca dan tulis', () => {
    expect(parseSpo2Night(bytes(0xb3, 1, 0, 1, 22, 0, 8, 0, 1))).toEqual({
      kind: 'read',
      ok: true,
      setting: { enabled: true, startHour: 22, startMinute: 0, endHour: 8, endMinute: 0 },
    });
    expect(parseSpo2Night(bytes(0xb3, 1, 0, 0, 22, 0, 8, 0, 0))?.kind).toBe('write');
    expect(parseSpo2Night(bytes(0xb3, 0, 0, 1, 22, 0, 8, 0, 0))?.ok).toBe(false);
    expect(parseSpo2Night(bytes(0xb3, 1, 0, 7))).toBeNull();
    expect(parseSpo2Night(bytes(0xb8, 1, 0, 1, 22, 0, 8, 0, 1))).toBeNull();
  });
});

// Layout 90 dari SDK (operate/vp_f) - BELUM teramati dari band nyata.
describe('tekanan darah manual (90, dari kode SDK)', () => {
  it('perintah mulai dan berhenti (mode umum)', () => {
    expect(Array.from(bloodPressureStart())).toEqual([0x90, 1, 0]);
    expect(Array.from(bloodPressureStop())).toEqual([0x90, 0, 0]);
  });

  it('hasil akhir bila band melaporkan progres 100', () => {
    expect(parseBloodPressure(bytes(0x90, 118, 76, 100, 0, 1))).toEqual({ status: 'value', systolic: 118, diastolic: 76 });
  });

  it('masih berjalan bila progres belum 100, walau angka sudah terisi', () => {
    expect(parseBloodPressure(bytes(0x90, 0, 0, 40, 0, 1))).toEqual({ status: 'progress', percent: 40 });
    expect(parseBloodPressure(bytes(0x90, 118, 76, 60, 0, 1))).toEqual({ status: 'progress', percent: 60 });
  });

  it('tanpa progres dari band, angka terisi sudah hasil akhir', () => {
    expect(parseBloodPressure(bytes(0x90, 125, 82, 0, 0, 0))).toEqual({ status: 'value', systolic: 125, diastolic: 82 });
    expect(parseBloodPressure(bytes(0x90, 0, 0, 0, 0, 0))).toEqual({ status: 'progress', percent: 0 });
  });

  it('angka di luar rentang wajar tidak dianggap hasil', () => {
    expect(parseBloodPressure(bytes(0x90, 30, 76, 100, 0, 1))?.status).toBe('progress');
    expect(parseBloodPressure(bytes(0x90, 118, 5, 100, 0, 1))?.status).toBe('progress');
  });

  it('status galat', () => {
    expect(parseBloodPressure(bytes(0x90, 0, 0, 0, 252))).toEqual({ status: 'error', reason: 'wearOff' });
    expect(parseBloodPressure(bytes(0x90, 0, 0, 0, 253))).toEqual({ status: 'error', reason: 'charging' });
    expect(parseBloodPressure(bytes(0x90, 0, 0, 0, 254))).toEqual({ status: 'error', reason: 'lowBattery' });
    expect(parseBloodPressure(bytes(0x90, 0, 0, 0, 255))).toEqual({ status: 'error', reason: 'busy' });
    expect(parseBloodPressure(bytes(0x90, 0, 0, 0, 4))).toEqual({ status: 'error', reason: 'busy' });
  });

  it('bukan paket tekanan darah', () => {
    expect(parseBloodPressure(bytes(0xd0, 79))).toBeNull();
    expect(parseBloodPressure(Uint8Array.from([0x90, 1, 2]))).toBeNull();
  });
});
