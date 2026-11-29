import { Opcode } from './commands';

// Pengaturan pengukuran otomatis AirFit Pro (protokol Veepoo). Sumber: SDK
// (operate/vp_u untuk B8, operate/vp_b untuk B3) DAN paket B8 nyata yang dikirim
// band setiap tersambung (2026-11-29). Hasil baca dicocokkan dengan perilaku
// band: detak jantung otomatis menyala (data ada tiap 10 menit) sedangkan HRV,
// stres, dan tekanan darah mati (datanya kosong).
//
// B8 dibaca dengan `B8 02`; band membalas DUA paket 20 byte, dibedakan oleh
// byte [19] (0 dan 1), keduanya dengan [1] = 2 (baca berhasil). Menulis =
// mengirim paket yang sama dengan [1] = 1 dan satu byte saklar diubah. Nilai
// saklar: 0 tidak didukung, 1 nyala, 2 mati. Paket tulis memakai kembali
// seluruh isi hasil baca supaya pengaturan lain di band tidak ikut berubah.

export type AutoMeasureKey = 'hrv' | 'stress' | 'bloodPressure' | 'temperature';
export type SwitchState = 'on' | 'off' | 'unsupported';

/** [indeks paket (byte 19), indeks byte saklar]. */
const SWITCH_AT: Record<AutoMeasureKey, readonly [number, number]> = {
  bloodPressure: [0, 5],
  hrv: [0, 12],
  temperature: [1, 4],
  stress: [1, 9],
};

/** Pengukuran otomatis yang bisa diatur dari OrbitSehat (tekanan darah dan suhu belum punya tempat di aplikasi). */
export type AutoMeasureItem = 'hrv' | 'stress' | 'spo2';
export type AutoMeasureStates = Record<AutoMeasureItem, SwitchState | 'unknown'>;

/**
 * Pengukuran yang perlu dinyalakan sebagai bawaan saat perangkat pertama kali
 * tersambung: yang sekarang mati dan didukung band. Null bila ada yang belum
 * terbaca ('unknown') - jangan mengubah band berdasarkan status yang tidak lengkap.
 */
export function defaultsToEnable(states: AutoMeasureStates): AutoMeasureItem[] | null {
  const items = Object.keys(states) as AutoMeasureItem[];
  if (items.some((item) => states[item] === 'unknown')) return null;
  return items.filter((item) => states[item] === 'off');
}

export interface BandSettings {
  /** Paket hasil baca, indeks 0 dan 1 sesuai byte [19]. */
  packets: [Uint8Array, Uint8Array];
}

export function settingsReadRequest(): Uint8Array {
  return Uint8Array.from([Opcode.Settings, 0x02]);
}

const isSettingsRead = (packet: Uint8Array) =>
  packet[0] === Opcode.Settings && packet.length >= 20 && packet[1] === 2 && (packet[19] === 0 || packet[19] === 1);

/** Ambil dua paket hasil baca dari kumpulan paket; null bila salah satunya tidak ada. */
export function parseSettings(packets: Uint8Array[]): BandSettings | null {
  let first: Uint8Array | undefined;
  let second: Uint8Array | undefined;
  for (const packet of packets) {
    if (!isSettingsRead(packet)) continue;
    if (packet[19] === 0) first = packet;
    else second = packet;
  }
  return first && second ? { packets: [first, second] } : null;
}

export function switchState(settings: BandSettings, key: AutoMeasureKey): SwitchState {
  const [packet, at] = SWITCH_AT[key];
  const value = settings.packets[packet][at];
  return value === 1 ? 'on' : value === 2 ? 'off' : 'unsupported';
}

export interface SettingWrite {
  /** Indeks paket (byte [19]) yang dikirim - dipakai untuk mencocokkan balasannya. */
  packetIndex: 0 | 1;
  packet: Uint8Array;
}

/**
 * Paket tulis untuk satu saklar: salinan paket hasil baca dengan [1] = 1 dan
 * byte saklar diubah. Hanya paket yang memuat saklar itu yang dikirim.
 */
export function buildSettingWrite(settings: BandSettings, key: AutoMeasureKey, enabled: boolean): SettingWrite {
  if (switchState(settings, key) === 'unsupported') {
    throw new Error('Band ini tidak mendukung pengukuran otomatis tersebut.');
  }
  const [index, at] = SWITCH_AT[key];
  const packet = Uint8Array.from(settings.packets[index]);
  packet[1] = 1;
  packet[at] = enabled ? 1 : 2;
  return { packetIndex: index as 0 | 1, packet };
}

/** Balasan tulis B8: [1] = 1 berhasil; paket hasil baca ([1] = 2) bukan balasan tulis. */
export function parseSettingWriteAck(packet: Uint8Array): { packetIndex: number; ok: boolean } | null {
  if (packet[0] !== Opcode.Settings || packet.length < 20 || packet[1] === 2) return null;
  return { packetIndex: packet[19], ok: packet[1] === 1 };
}

// ── SpO2 otomatis malam hari (B3) ────────────────────────────────────────────

export interface Spo2NightSetting {
  enabled: boolean;
  startHour: number;
  startMinute: number;
  endHour: number;
  endMinute: number;
}

/** Jendela bawaan SDK (demo OperaterActivity): 22:00-08:00. */
export const SPO2_NIGHT_DEFAULT_WINDOW = { startHour: 22, startMinute: 0, endHour: 8, endMinute: 0 } as const;

const pad20 = (values: number[]): Uint8Array => {
  const out = new Uint8Array(20);
  values.forEach((value, i) => (out[i] = value & 0xff));
  return out;
};

/** `B3 00 01 jamMulai menitMulai jamSelesai menitSelesai 00`: tipe 0 (malam), operasi 1 = baca. */
export function spo2NightReadRequest(): Uint8Array {
  const w = SPO2_NIGHT_DEFAULT_WINDOW;
  return pad20([Opcode.Spo2Night, 0, 1, w.startHour, w.startMinute, w.endHour, w.endMinute, 0]);
}

/** Operasi 0 = tulis, byte [7] = 1 nyala / 0 mati - sama seperti demo SDK (SPO2H_AUTO_DETECT_OPEN/CLOSE). */
export function spo2NightWriteRequest(enabled: boolean, current?: Spo2NightSetting | null): Uint8Array {
  const w = current && isValidWindow(current) ? current : SPO2_NIGHT_DEFAULT_WINDOW;
  return pad20([Opcode.Spo2Night, 0, 0, w.startHour, w.startMinute, w.endHour, w.endMinute, enabled ? 1 : 0]);
}

const isValidWindow = (w: Pick<Spo2NightSetting, 'startHour' | 'startMinute' | 'endHour' | 'endMinute'>) =>
  w.startHour <= 23 && w.endHour <= 23 && w.startMinute <= 59 && w.endMinute <= 59 && !(w.startHour === w.endHour && w.startMinute === w.endMinute);

/**
 * Balasan B3 (operate/vp_b): [1] = 1 berhasil, [3] = 0 hasil tulis / 1 hasil
 * baca, [4..7] jam-menit mulai dan selesai, [8] = 1 bila nyala.
 */
export function parseSpo2Night(packet: Uint8Array): { kind: 'read' | 'write'; ok: boolean; setting: Spo2NightSetting } | null {
  if (packet[0] !== Opcode.Spo2Night || packet.length < 9) return null;
  if (packet[3] !== 0 && packet[3] !== 1) return null;
  return {
    kind: packet[3] === 1 ? 'read' : 'write',
    ok: packet[1] === 1,
    setting: {
      enabled: packet[8] === 1,
      startHour: packet[4],
      startMinute: packet[5],
      endHour: packet[6],
      endMinute: packet[7],
    },
  };
}
