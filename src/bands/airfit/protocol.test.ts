import { describe, expect, it } from 'vitest';

import {
  BcReassembler,
  Cmd,
  RealtimeType,
  batteryRequest,
  buildBcFrame,
  buildFrame,
  crc16Modbus,
  fromBase64,
  fromHex,
  isNoData,
  parseBattery,
  parseBloodPressure,
  parseFrame,
  parseRealtime,
  realtimeStart,
  realtimeStop,
  setTimeRequest,
  toBase64,
  toHex,
} from './index';

// Semua hex di bawah direkam dari band Citijungle AirFit Helio (2026-11-14).
const frame = (hex: string) => {
  const parsed = parseFrame(fromHex(hex));
  if (!parsed) throw new Error('bukan paket 16 byte');
  return parsed;
};

describe('paket perintah', () => {
  it('membangun paket yang sama dengan yang diterima band', () => {
    expect(toHex(batteryRequest())).toBe('03 00 00 00 00 00 00 00 00 00 00 00 00 00 00 03');
    expect(toHex(realtimeStart(RealtimeType.HeartRate))).toBe('69 01 01 00 00 00 00 00 00 00 00 00 00 00 00 6b');
    expect(toHex(realtimeStop(RealtimeType.HeartRate))).toBe('6a 01 00 00 00 00 00 00 00 00 00 00 00 00 00 6b');
    expect(toHex(buildFrame(67, [0, 0x0f, 0x00, 0x5f, 0x01]))).toBe(
      '43 00 0f 00 5f 01 00 00 00 00 00 00 00 00 00 b2',
    );
  });

  it('menolak payload lebih dari 14 byte', () => {
    expect(() => buildFrame(1, new Array(15).fill(0))).toThrow();
  });

  it('memvalidasi checksum dan panjang', () => {
    expect(frame('03 62 00 00 00 00 00 00 00 00 00 00 00 00 00 65').checksumOk).toBe(true);
    expect(frame('03 62 00 00 00 00 00 00 00 00 00 00 00 00 00 66').checksumOk).toBe(false);
    expect(parseFrame(fromHex('03 62 00'))).toBeNull();
  });

  it('mengenali bit gagal 0x80', () => {
    const failed = parseFrame(buildFrame(0x80 | Cmd.Battery))!;
    expect(failed.cmd).toBe(Cmd.Battery);
    expect(failed.failed).toBe(true);
    expect(parseBattery(failed)).toBeNull();
  });
});

describe('setel jam', () => {
  // Format dari referensi OpenH59; belum ada rekaman paket ini dari perangkat sendiri.
  it('mengirim waktu lokal dalam BCD', () => {
    const frame = setTimeRequest(new Date(2026, 10, 15, 9, 5, 37));
    expect(toHex(frame)).toBe('01 26 11 15 09 05 37 01 00 00 00 00 00 00 00 93');
  });

  it('akhir tahun dan tengah malam', () => {
    expect(toHex(setTimeRequest(new Date(2027, 11, 31, 23, 59, 59))).slice(0, 23)).toBe('01 27 12 31 23 59 59 01');
    expect(toHex(setTimeRequest(new Date(2030, 0, 1, 0, 0, 0))).slice(0, 23)).toBe('01 30 01 01 00 00 00 01');
  });
});

describe('baterai', () => {
  it('membaca 98%, tidak mengisi daya', () => {
    expect(parseBattery(frame('03 62 00 00 00 00 00 00 00 00 00 00 00 00 00 65'))).toEqual({
      percent: 98,
      charging: false,
    });
  });
});

describe('detak jantung live', () => {
  it('nilai 0 berarti masih mengukur', () => {
    expect(parseRealtime(frame('69 01 00 00 00 00 00 00 00 00 00 00 00 00 00 6a'))).toEqual({
      type: 1,
      status: 'measuring',
    });
  });

  it('membaca 70 dan 69 bpm', () => {
    expect(parseRealtime(frame('69 01 00 46 00 00 7b 03 00 00 00 00 00 00 00 2e'))).toEqual({
      type: 1,
      status: 'value',
      value: 70,
    });
    expect(parseRealtime(frame('69 01 00 45 00 00 4b 03 00 00 00 00 00 00 00 fd'))).toEqual({
      type: 1,
      status: 'value',
      value: 69,
    });
  });

  it('kode error di byte 2', () => {
    expect(parseRealtime(parseFrame(buildFrame(Cmd.RealtimeStart, [1, 2]))!)).toEqual({
      type: 1,
      status: 'error',
      errorCode: 2,
    });
  });

  it('mengabaikan paket perintah lain', () => {
    expect(parseRealtime(frame('6a 01 45 00 00 00 00 00 00 00 00 00 00 00 00 b0'))).toBeNull();
  });
});

describe('perkiraan tekanan darah', () => {
  // Paket sintetis mengikuti referensi OpenH59; belum ada rekaman dari perangkat sendiri.
  const reading = (payload: number[]) => parseBloodPressure(parseFrame(buildFrame(Cmd.RealtimeStart, payload))!);

  it('permintaan mulai dan stop memakai jenis 2', () => {
    expect(toHex(realtimeStart(RealtimeType.BloodPressure))).toBe('69 02 01 00 00 00 00 00 00 00 00 00 00 00 00 6c');
    expect(toHex(realtimeStop(RealtimeType.BloodPressure))).toBe('6a 02 00 00 00 00 00 00 00 00 00 00 00 00 00 6c');
  });

  it('sistolik di byte 4, diastolik di byte 5', () => {
    expect(reading([2, 0, 72, 117, 73])).toEqual({ status: 'value', systolic: 117, diastolic: 73 });
  });

  it('masih mengukur selama salah satu nilai nol', () => {
    expect(reading([2, 0, 72, 0, 0])).toEqual({ status: 'measuring' });
  });

  it('kode error dan paket jenis lain', () => {
    expect(reading([2, 1])).toEqual({ status: 'error', errorCode: 1 });
    expect(reading([1, 0, 70])).toBeNull();
  });
});

describe('paket tekanan darah nyata dari Air Fit Helio (2026-12-24)', () => {
  const parse = (hex: string) => parseBloodPressure(parseFrame(fromHex(hex))!);

  it('sebelum hasil keluar masih mengukur', () => {
    expect(parse('69 02 00 00 00 00 b1 03 00 00 00 00 00 00 00 1f')).toEqual({ status: 'measuring' });
  });

  it('membaca sistolik dan diastolik dari byte 4 dan 5', () => {
    expect(parse('69 02 00 43 76 4b 7d 03 00 00 00 00 00 00 00 ef')).toEqual({ status: 'value', systolic: 118, diastolic: 75 });
    expect(parse('69 02 00 42 76 4f 74 03 00 00 00 00 00 00 00 e9')).toEqual({ status: 'value', systolic: 118, diastolic: 79 });
  });
});

describe('penanda tidak ada data', () => {
  it('byte 1 = ff', () => {
    expect(isNoData(frame('43 ff 00 00 00 00 00 00 00 00 00 00 00 00 00 42'))).toBe(true);
    expect(isNoData(frame('15 ff 00 00 00 00 00 00 00 00 00 00 00 00 00 14'))).toBe(true);
    expect(isNoData(frame('03 62 00 00 00 00 00 00 00 00 00 00 00 00 00 65'))).toBe(false);
  });
});

describe('kanal data besar', () => {
  it('membangun frame permintaan yang dijawab band', () => {
    expect(toHex(buildBcFrame(0x2a, [0x00]))).toBe('bc 2a 01 00 bf 40 00');
    expect(toHex(buildBcFrame(0x27, [0xff, 0x01]))).toBe('bc 27 02 00 81 80 ff 01');
    expect(crc16Modbus(new Uint8Array())).toBe(0xffff);
  });

  const spo2Empty = fromHex(`bc 2a 31 00 3f 3f ${'00 '.repeat(49)}`);

  it('membaca balasan SpO2 kosong (49 byte, CRC valid)', () => {
    const frames = new BcReassembler().push(spo2Empty);
    expect(frames).toHaveLength(1);
    expect(frames[0].type).toBe(0x2a);
    expect(frames[0].body).toHaveLength(49);
    expect(frames[0].crcOk).toBe(true);
  });

  it('menyusun frame yang terpecah ke beberapa notifikasi', () => {
    const reassembler = new BcReassembler();
    expect(reassembler.push(spo2Empty.subarray(0, 4))).toHaveLength(0);
    expect(reassembler.push(spo2Empty.subarray(4, 20))).toHaveLength(0);
    const frames = reassembler.push(spo2Empty.subarray(20));
    expect(frames).toHaveLength(1);
    expect(frames[0].crcOk).toBe(true);
  });

  it('memisahkan dua frame beruntun dalam satu notifikasi', () => {
    const frames = new BcReassembler().push(fromHex('bc 3e 01 00 bf 40 00 bc 27 01 00 bf 40 00'));
    expect(frames.map((f) => f.type)).toEqual([0x3e, 0x27]);
    expect(frames.every((f) => f.crcOk)).toBe(true);
  });

  it('menandai CRC yang salah', () => {
    expect(new BcReassembler().push(fromHex('bc 27 01 00 bf 41 00'))[0].crcOk).toBe(false);
  });
});

describe('base64', () => {
  it('bolak-balik untuk semua panjang sisa', () => {
    for (const hex of ['', '03', '03 62', '03 62 00', '69 01 00 46 00 00 7b 03 00 00 00 00 00 00 00 2e']) {
      const bytes = fromHex(hex);
      expect(toHex(fromBase64(toBase64(bytes)))).toBe(toHex(bytes));
    }
    expect(toBase64(fromHex('03 62 00'))).toBe('A2IA');
    expect(toBase64(fromHex('ff'))).toBe('/w==');
  });
});
