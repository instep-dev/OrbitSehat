import type {
  DayPoint,
  DaySnapshot,
  SleepNight,
  SleepSegment,
  SleepStage,
  Spo2Hour,
  StepSlot,
  TasbihDay,
  TodaySummary,
} from '../../domain/DaySnapshot';
import { Key } from './frame';

// Riwayat kesehatan cincin RW. Berbeda dari band lain: riwayat DIHAPUS dari
// cincin setelah dibaca (pola app resmi RWFit), jadi cincin hanya memegang
// rekaman yang belum pernah disinkronkan. Karena itu rekaman mentah disimpan
// di ponsel (RingRecordStore, lihat src/storage/ringRecords.ts) dan setiap
// hari dibangun dari simpanan itu, bukan langsung dari balasan cincin.
//
// Alur baca per jenis (b7/v.java di SDK):
// - GET_GET_DEL: READ diulang (cincin MAJU ke potongan berikutnya) sampai
//   balasan kosong, lalu satu DELETE untuk semua yang sudah dibaca.
// - GET_DEL_GET_DEL (tidur): READ -> DELETE -> READ -> ... sampai kosong;
//   READ tanpa DELETE mengulang potongan yang sama.
// DELETE hanya dikirim sesudah simpanan berhasil ditulis (lihat transport.ts).
//
// Stempel waktu: u32 BE detik sejak 2000-01-01 pada jam dinding LOKAL cincin.
//
// STATUS 2026-12-07: langkah harian (ACTIVITY_CURRENT_DAY) dan tasbih
// teramati nyata. HR/SpO2/HRV/stres/tidur kosong saat probe (sudah disedot
// RWFit) - layoutnya dari SDK (b7/f.java R/O/S/U/V) dan belum dicocokkan ke
// byte nyata.

export type RecordKind = 'steps' | 'sleep' | 'heart' | 'hrv' | 'spo2' | 'stress' | 'tasbih';

export interface HistorySpec {
  kind: RecordKind;
  key: number;
  /** Ukuran satu rekaman dalam byte. */
  size: number;
  pattern: 'get-get-del' | 'get-del-get-del';
}

/** Urutan sama dengan sinkron app resmi; suhu dan tekanan darah sengaja tidak dibaca (tidak dipakai Orbita). */
export const HISTORY_SPECS: HistorySpec[] = [
  { kind: 'steps', key: Key.ActivityCurrentDay, size: 16, pattern: 'get-get-del' },
  { kind: 'sleep', key: Key.Sleep, size: 7, pattern: 'get-del-get-del' },
  { kind: 'heart', key: Key.HeartRate, size: 6, pattern: 'get-get-del' },
  { kind: 'hrv', key: Key.Hrv, size: 6, pattern: 'get-get-del' },
  { kind: 'spo2', key: Key.BloodOxygen, size: 6, pattern: 'get-get-del' },
  { kind: 'stress', key: Key.Stress, size: 6, pattern: 'get-get-del' },
  { kind: 'tasbih', key: Key.MuslimCount, size: 8, pattern: 'get-get-del' },
];

/** Rekaman disimpan 8 hari (cache hari Orbita 7 hari + satu malam tidur yang menyeberang). */
export const RETENTION_DAYS = 8;

export interface RingRecordStore {
  version: 1;
  /** Rekaman mentah (hex) per jenis; kunci = stempel waktu (+ model untuk tidur) supaya kiriman ulang tidak dobel. */
  records: Partial<Record<RecordKind, Record<string, string>>>;
  /** Total langkah harian terakhir yang dilaporkan cincin, per tanggal. */
  dayTotals: Record<string, TodaySummary>;
}

export const emptyStore = (): RingRecordStore => ({ version: 1, records: {}, dayTotals: {} });

// ---------------------------------------------------------------- waktu & byte

const u32 = (b: Uint8Array, o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
const u24 = (b: Uint8Array, o: number) => (b[o] << 16) | (b[o + 1] << 8) | b[o + 2];

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
function unhex(text: string): Uint8Array {
  const out = new Uint8Array(text.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(text.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export interface RingTime {
  /** Detik sejak 2000-01-01 (jam lokal cincin) - untuk mengurutkan. */
  seconds: number;
  date: string;
  minuteOfDay: number;
}

export function ringTime(bytes: Uint8Array, offset: number): RingTime {
  const seconds = u32(bytes, offset);
  // Dihitung di "UTC" hanya sebagai kalkulator kalender: komponen yang keluar
  // adalah jam dinding lokal cincin apa adanya, tanpa geser zona waktu.
  const d = new Date(Date.UTC(2000, 0, 1) + seconds * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    seconds,
    date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    minuteOfDay: d.getUTCHours() * 60 + d.getUTCMinutes(),
  };
}

function dateOf(now: Date, dayOffset: number): string {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOffset);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

function chunks(buffer: Uint8Array, size: number): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let i = 0; i + size <= buffer.length; i += size) out.push(buffer.subarray(i, i + size));
  return out;
}

// ---------------------------------------------------------------- langkah

/**
 * Rekaman langkah 16 byte: [0] waktu, [4] ?, [5..7] langkah u24,
 * [8..11] kalori x10000 kkal, [12..15] jarak x10000 meter. Teramati nyata:
 * `32a982f9 00 00076f 000a60ad 00ecf220` = 1903 langkah, 68 kkal, 1553 m.
 */
export function parseStepRecord(r: Uint8Array): { time: RingTime; summary: TodaySummary } {
  return {
    time: ringTime(r, 0),
    summary: {
      steps: u24(r, 5),
      caloriesKcal: Math.round(u32(r, 8) / 1000) / 10,
      distanceM: Math.round(u32(r, 12) / 10000),
    },
  };
}

// ---------------------------------------------------------------- simpanan

const recordKey = (kind: RecordKind, r: Uint8Array) => (kind === 'sleep' ? hex(r.subarray(0, 5)) : hex(r.subarray(0, 4)));

/**
 * Gabungkan satu hasil baca cincin ke simpanan (tidak mengubah `store`).
 * Untuk langkah, 16 byte pertama adalah TOTAL hari ini (stempel waktu =
 * sekarang), sisanya ember per interval (stempel waktu kelipatan menit).
 */
export function mergeHistory(store: RingRecordStore, kind: RecordKind, buffer: Uint8Array): RingRecordStore {
  const spec = HISTORY_SPECS.find((s) => s.kind === kind);
  if (!spec || buffer.length < spec.size) return store;
  const next: RingRecordStore = {
    ...store,
    records: { ...store.records, [kind]: { ...(store.records[kind] ?? {}) } },
    dayTotals: { ...store.dayTotals },
  };
  const target = next.records[kind]!;
  let body = buffer;
  if (kind === 'steps') {
    const total = parseStepRecord(buffer.subarray(0, 16));
    next.dayTotals[total.time.date] = total.summary;
    body = buffer.subarray(16);
  }
  for (const r of chunks(body, spec.size)) {
    // Ember langkah selalu di awal menit; rekaman berdetik ganjil = total yang
    // terselip (mis. bila cincin memecah balasan dan mengulang total).
    if (kind === 'steps' && u32(r, 0) % 60 !== 0) continue;
    target[recordKey(kind, r)] = hex(r);
  }
  return next;
}

/** Buang rekaman di luar jendela RETENTION_DAYS (termasuk stempel waktu ngawur dari jam cincin yang belum disetel). */
export function pruneStore(store: RingRecordStore, now: Date): RingRecordStore {
  const oldest = dateOf(now, RETENTION_DAYS);
  const newest = dateOf(now, -1);
  const keep = (date: string) => date >= oldest && date <= newest;
  const records: RingRecordStore['records'] = {};
  for (const [kind, map] of Object.entries(store.records) as [RecordKind, Record<string, string>][]) {
    records[kind] = Object.fromEntries(Object.entries(map).filter(([, value]) => keep(ringTime(unhex(value), 0).date)));
  }
  const dayTotals = Object.fromEntries(Object.entries(store.dayTotals).filter(([date]) => keep(date)));
  return { version: 1, records, dayTotals };
}

/** Validasi bentuk simpanan dari AsyncStorage; rusak/versi lain = simpanan kosong. */
export function parseStore(raw: unknown): RingRecordStore {
  if (typeof raw !== 'object' || raw === null) return emptyStore();
  const value = raw as Partial<RingRecordStore>;
  if (value.version !== 1 || typeof value.records !== 'object' || typeof value.dayTotals !== 'object') return emptyStore();
  return { version: 1, records: value.records ?? {}, dayTotals: value.dayTotals ?? {} };
}

function storedRecords(store: RingRecordStore, kind: RecordKind): Uint8Array[] {
  return Object.values(store.records[kind] ?? {})
    .map(unhex)
    .sort((a, b) => u32(a, 0) - u32(b, 0));
}

// ---------------------------------------------------------------- tidur

const SLEEP_START = 17;
const NAP_START = 18;
const SLEEP_END = 34;

/** Model tahap -> tahap Orbita (pemetaan p0.java: 1 nyenyak, 2 ringan, 3 bangun, 4 REM; awal tidur = ringan). */
function stageOf(model: number): SleepStage {
  if (model === 1) return 'deep';
  if (model === 4) return 'rem';
  if (model === 3) return 'awake';
  return 'light';
}

interface SleepSession {
  start: RingTime;
  end: RingTime;
  nap: boolean;
  segments: SleepSegment[];
}

/**
 * Rekaman tidur 7 byte: [0] waktu, [4] model, [5] sementara, [6] ?. Berupa
 * urutan kejadian: 17/18 mulai tidur/tidur siang, 1-4 pergantian tahap,
 * 34 selesai. Durasi tiap segmen = jarak ke kejadian berikutnya, dengan tahap
 * kejadian sebelumnya (p0.java). Sesi tanpa kejadian selesai belum dipakai.
 */
export function parseSleepSessions(events: Uint8Array[]): SleepSession[] {
  const sessions: SleepSession[] = [];
  let current: { start: RingTime; nap: boolean; segments: SleepSegment[] } | null = null;
  let previous: { time: RingTime; model: number } | null = null;
  for (const r of events) {
    const time = ringTime(r, 0);
    const model = r[4];
    if (model === SLEEP_START || model === NAP_START) {
      current = { start: time, nap: model === NAP_START, segments: [] };
      previous = { time, model };
      continue;
    }
    if (!current || !previous) continue;
    const minutes = Math.floor((time.seconds - previous.time.seconds) / 60);
    if (minutes > 0) current.segments.push({ stage: stageOf(previous.model), minutes });
    if (model === SLEEP_END) {
      if (current.segments.length > 0) sessions.push({ start: current.start, end: time, nap: current.nap, segments: current.segments });
      current = null;
      previous = null;
    } else {
      previous = { time, model };
    }
  }
  return sessions;
}

function sleepForDay(sessions: SleepSession[], date: string, dayOffset: number): SleepNight | null {
  // Tidur malam dimiliki hari ia BERAKHIR (sama dengan band lain); tidur siang tidak dihitung.
  const mine = sessions.filter((s) => !s.nap && s.end.date === date);
  if (mine.length === 0) return null;
  return {
    dayOffset,
    startMinute: mine[0].start.minuteOfDay,
    endMinute: mine[mine.length - 1].end.minuteOfDay,
    segments: mine.flatMap((s) => s.segments),
  };
}

// ---------------------------------------------------------------- satu hari

/** Rekaman 6 byte [waktu][nilai][?] milik `date` yang nilainya masuk akal. */
function pointsForDay(store: RingRecordStore, kind: RecordKind, date: string, min: number, max: number): { time: RingTime; value: number }[] {
  return storedRecords(store, kind)
    .map((r) => ({ time: ringTime(r, 0), value: r[4] }))
    .filter((p) => p.time.date === date && p.value >= min && p.value <= max);
}

const toDayPoints = (points: { time: RingTime; value: number }[]): DayPoint[] => {
  // Satu titik per menit; yang terakhir menang.
  const byMinute = new Map<number, number>();
  for (const p of points) byMinute.set(p.time.minuteOfDay, p.value);
  return [...byMinute].map(([minuteOfDay, value]) => ({ minuteOfDay, value })).sort((a, b) => a.minuteOfDay - b.minuteOfDay);
};

/**
 * Tasbih 8 byte: [0] waktu, [4..7] hitungan u32 KUMULATIF harian. Cincin
 * mencatat tiap akhir jam (xx:59:59) plus satu rekaman "sekarang". Teramati nyata.
 */
function tasbihForDay(store: RingRecordStore, date: string): TasbihDay | null {
  const points = storedRecords(store, 'tasbih')
    .map((r) => ({ time: ringTime(r, 0), value: u32(r, 4) }))
    .filter((p) => p.time.date === date);
  if (points.length === 0) return null;
  return { count: points.reduce((max, p) => Math.max(max, p.value), 0), hourly: toDayPoints(points) };
}

/** Bangun satu hari kalender lokal dari simpanan rekaman cincin. */
export function buildDay(store: RingRecordStore, dayOffset: number, now: Date): DaySnapshot {
  const date = dateOf(now, dayOffset);

  const steps: StepSlot[] = storedRecords(store, 'steps')
    .map(parseStepRecord)
    .filter((r) => r.time.date === date && r.summary.steps > 0)
    .map((r) => ({ date, minuteOfDay: r.time.minuteOfDay, ...r.summary }));
  const sum = steps.reduce(
    (acc, s) => ({ steps: acc.steps + s.steps, caloriesKcal: acc.caloriesKcal + s.caloriesKcal, distanceM: acc.distanceM + s.distanceM }),
    { steps: 0, caloriesKcal: 0, distanceM: 0 },
  );
  // Total harian dari cincin mencakup jam-jam yang embernya sudah terhapus
  // sebelum Orbita membaca; ember bisa lebih baru dari total terakhir.
  const total = store.dayTotals[date];
  const summary: TodaySummary | null =
    total || steps.length > 0
      ? {
          steps: Math.max(total?.steps ?? 0, sum.steps),
          caloriesKcal: Math.round(Math.max(total?.caloriesKcal ?? 0, sum.caloriesKcal) * 10) / 10,
          distanceM: Math.max(total?.distanceM ?? 0, sum.distanceM),
        }
      : null;

  const spo2ByHour = new Map<number, { min: number; max: number }>();
  for (const p of pointsForDay(store, 'spo2', date, 70, 100)) {
    const hour = Math.floor(p.time.minuteOfDay / 60);
    const current = spo2ByHour.get(hour);
    spo2ByHour.set(hour, current ? { min: Math.min(current.min, p.value), max: Math.max(current.max, p.value) } : { min: p.value, max: p.value });
  }
  const spo2: Spo2Hour[] = [...spo2ByHour].map(([hour, range]) => ({ dayOffset, hour, ...range })).sort((a, b) => a.hour - b.hour);

  return {
    date,
    summary,
    steps,
    heartRate: toDayPoints(pointsForDay(store, 'heart', date, 30, 220)),
    stress: toDayPoints(pointsForDay(store, 'stress', date, 1, 100)),
    hrv: toDayPoints(pointsForDay(store, 'hrv', date, 1, 250)),
    spo2,
    sleep: sleepForDay(parseSleepSessions(storedRecords(store, 'sleep')), date, dayOffset),
    tasbih: tasbihForDay(store, date),
  };
}
