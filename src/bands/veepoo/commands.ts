import type { Battery } from '../../domain/Battery';

// Format paket Veepoo: TIDAK ada header, panjang, atau checksum. Byte [0] =
// opcode, sisanya data; balasan memakai opcode yang sama. Tabel opcode -> nama
// aksi ada di com.veepoo.protocol.profile.vp_b pada SDK. Semua layout di bawah
// dicocokkan dengan SDK DAN paket nyata dari AirFit Pro (2026-11-29), kecuali
// yang ditandai lain.

export const Opcode = {
  Password: 0xa1,
  DeviceFunction: 0xa7,
  Battery: 0xa0,
  CurrentSteps: 0xa8,
  LiveHeartRate: 0xd0,
  /** Pengukuran tekanan darah manual (operate/vp_f di SDK). */
  BloodPressure: 0x90,
  /** Pengaturan band: pengukuran otomatis HRV/stres/tekanan darah/suhu, dll (operate/vp_u). */
  Settings: 0xb8,
  /** Pengaturan SpO2 otomatis malam hari (operate/vp_b). */
  Spo2Night: 0xb3,
  /** Data 5 menit protokol versi 3/5 - band ini (versi 5) juga membalas D1 dengan DF. */
  Origin: 0xdf,
  Sleep: 0xe0,
} as const;

const pad20 = (values: number[]): Uint8Array => {
  const out = new Uint8Array(20);
  values.forEach((value, i) => (out[i] = value & 0xff));
  return out;
};

/**
 * Wajib dikirim PERTAMA setelah tersambung - band tidak melayani perintah lain
 * sebelum password diterima. Sekaligus menyetel jam dan zona waktu band, jadi
 * dikirim di setiap koneksi supaya jam band tidak melenceng (pernah teramati
 * jam band maju 1 jam sebelum disetel ulang - semua data yang direkam selama
 * itu ikut bergeser dan tidak bisa dibetulkan setelahnya).
 *
 * Layout (operate/vp_ca di SDK): A1, password (byte rendah dulu), 00 = cek,
 * tahun big-endian, bulan, tanggal, jam, menit, detik, 24 jam (1), 01,
 * offset zona waktu dalam satuan 15 menit (WIB = 28), lalu byte [14] =
 * "konfirmasi di perangkat" - 0 supaya band tidak menunggu diketuk, karena
 * sinkron latar belakang menyambung sendiri tanpa pengguna.
 */
export function passwordRequest(now: Date, password = '0000'): Uint8Array {
  const pwd = Number.parseInt(password, 10);
  const tzQuarters = Math.round(-now.getTimezoneOffset() / 15);
  return pad20([
    Opcode.Password,
    pwd & 0xff,
    (pwd >> 8) & 0xff,
    0x00,
    (now.getFullYear() >> 8) & 0xff,
    now.getFullYear() & 0xff,
    now.getMonth() + 1,
    now.getDate(),
    now.getHours(),
    now.getMinutes(),
    now.getSeconds(),
    1,
    1,
    tzQuarters,
    0,
  ]);
}

export type PasswordResult = { ok: true; deviceNumber: number; firmware: string } | { ok: false };

/** Balasan A1: [3] status (1 = cocok, 6 = cocok + jam tersetel, 0 = salah), [4..5] nomor perangkat, [6..9] versi. */
export function parsePasswordReply(packet: Uint8Array): PasswordResult | null {
  if (packet[0] !== Opcode.Password || packet.length < 10) return null;
  if (packet[3] !== 1 && packet[3] !== 6) return { ok: false };
  return {
    ok: true,
    deviceNumber: packet[4] * 256 + packet[5],
    firmware: `${packet[6]}.${packet[7]}.${packet[8]}.${packet[9]}`,
  };
}

export function batteryRequest(): Uint8Array {
  return Uint8Array.from([Opcode.Battery, 0x00]);
}

/**
 * Balasan A0 (operate/vp_h): [1] mode daya (0 normal, 1 mengisi, 2 lemah,
 * 3 penuh), [4] level 0-4, [5] 1 = persen di [6] valid, [6] persen. Teramati
 * nyata: `a0 00 00 00 64 01 64 01` = 100%, tidak mengisi.
 */
export function parseBattery(packet: Uint8Array): Battery | null {
  if (packet[0] !== Opcode.Battery || packet.length < 7) return null;
  const percent = packet[5] === 1 ? packet[6] : Math.min(packet[4], 4) * 25;
  return { percent: Math.min(percent, 100), charging: packet[1] === 1 };
}

export function currentStepsRequest(): Uint8Array {
  return Uint8Array.from([Opcode.CurrentSteps, 0x00]);
}

/**
 * Penghitung langkah harian milik band sendiri (operate/vp_cv): [1..4] big-
 * endian, FFFFFFFF = 0. Ikut menghitung slot 5 menit yang belum selesai,
 * jadi dipakai sebagai total hari ini. Teramati nyata: 1954 saat jumlah slot
 * 5 menit 1986 - selisihnya belum dijelaskan, cocokkan dengan app G Band.
 */
export function parseCurrentSteps(packet: Uint8Array): number | null {
  if (packet[0] !== Opcode.CurrentSteps || packet.length < 5) return null;
  const value = ((packet[1] << 24) >>> 0) + (packet[2] << 16) + (packet[3] << 8) + packet[4];
  return value === 0xffffffff ? 0 : value;
}

export function liveHeartRateStart(): Uint8Array {
  return pad20([Opcode.LiveHeartRate, 0x01]);
}

export function liveHeartRateStop(): Uint8Array {
  return Uint8Array.from([Opcode.LiveHeartRate, 0x00]);
}

export type LiveHeartRate = { status: 'value'; bpm: number } | { status: 'notWorn' } | { status: 'pending' };

/**
 * Balasan D0 (operate/vp_bd): [1] bpm, 1/2 = band tidak terpasang, 0 = belum
 * ada hasil (teramati nyata ~13 detik pertama sebelum angka muncul, lalu
 * 73-80 bpm). [5] selain 0/2/3 = band sedang sibuk mengukur hal lain.
 */
export function parseLiveHeartRate(packet: Uint8Array): LiveHeartRate | null {
  if (packet[0] !== Opcode.LiveHeartRate || packet.length < 2) return null;
  const bpm = packet[1];
  if (bpm === 1 || bpm === 2) return { status: 'notWorn' };
  if (bpm >= 30 && bpm <= 210) return { status: 'value', bpm };
  return { status: 'pending' };
}

/**
 * Tekanan darah manual. Mode "umum" (`90 01 00`) - mode "pribadi" (`90 01 01`)
 * butuh kalibrasi dengan tensimeter manset lewat G Band, yang tidak kita punya.
 * Berhenti: `90 00 00`. Layout dari SDK (operate/vp_f) - BELUM pernah
 * teramati dari band nyata (2026-11-29), hanya dari kode SDK.
 */
export function bloodPressureStart(): Uint8Array {
  return Uint8Array.from([Opcode.BloodPressure, 0x01, 0x00]);
}

export function bloodPressureStop(): Uint8Array {
  return Uint8Array.from([Opcode.BloodPressure, 0x00, 0x00]);
}

export type BloodPressureError = 'wearOff' | 'charging' | 'lowBattery' | 'busy';

export type BloodPressureReading =
  | { status: 'value'; systolic: number; diastolic: number }
  | { status: 'progress'; percent: number }
  | { status: 'error'; reason: BloodPressureError };

/**
 * Balasan 90 (operate/vp_f): [1] sistolik, [2] diastolik, [3] progres 0-100,
 * [4] status, [5] = 1 bila band sendiri melaporkan progres. Status: 252 band
 * tidak terpasang, 253 sedang mengisi, 254 baterai lemah, 1/2/4/5/255 sibuk,
 * lainnya normal. Tanpa progres dari band, angka sistolik/diastolik yang
 * terisi sudah hasil akhir; dengan progres, hasil akhir baru sah di 100.
 * Rentang wajar dari wiki SDK: sistolik 60-300, diastolik 20-200.
 */
export function parseBloodPressure(packet: Uint8Array): BloodPressureReading | null {
  if (packet[0] !== Opcode.BloodPressure || packet.length < 5) return null;
  const [, systolic, diastolic, progress, status] = packet;
  if (status === 252) return { status: 'error', reason: 'wearOff' };
  if (status === 253) return { status: 'error', reason: 'charging' };
  if (status === 254) return { status: 'error', reason: 'lowBattery' };
  if ([1, 2, 4, 5, 255].includes(status)) return { status: 'error', reason: 'busy' };
  const bandReportsProgress = packet.length > 5 && packet[5] === 1;
  const finished = !bandReportsProgress || progress >= 100;
  if (finished && systolic >= 60 && systolic <= 300 && diastolic >= 20 && diastolic <= 200) {
    return { status: 'value', systolic, diastolic };
  }
  return { status: 'progress', percent: Math.min(progress, 100) };
}

/** Data 5 menit satu hari (operate/vp_bu): DF, posisi mulai (1 = dari awal) little-endian, dayOffset. */
export function originRequest(dayOffset: number): Uint8Array {
  return pad20([Opcode.Origin, 0x01, 0x00, dayOffset]);
}

/** Tidur satu hari (operate/vp_cl): E0, dayOffset (0 = tidur yang berakhir hari ini). */
export function sleepRequest(dayOffset: number): Uint8Array {
  return Uint8Array.from([Opcode.Sleep, dayOffset]);
}
