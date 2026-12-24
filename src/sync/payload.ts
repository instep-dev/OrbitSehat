import type { SleepStage } from '../domain/DaySnapshot';
import type { DaySnapshot } from './syncDay';

/** Perkiraan tekanan darah yang diukur dari aplikasi (perangkat tidak menyimpan riwayatnya). */
export interface PressureReading {
  systolic: number;
  diastolic: number;
  takenAt: Date;
}

/** Bentuk yang diterima POST api/v1/wearable/orbitsehat/sync di EpicSehat. */
export interface SyncPayload {
  date: string;
  utcOffsetMinutes: number;
  device: { id: string; name?: string; type?: string };
  summary?: { steps: number; distanceM: number; caloriesKcal: number };
  steps: { minuteOfDay: number; steps: number; distanceM: number; caloriesKcal: number }[];
  heartRate: { minuteOfDay: number; value: number }[];
  spo2: { hour: number; min: number; max: number }[];
  hrv: { minuteOfDay: number; value: number }[];
  stress: { minuteOfDay: number; value: number }[];
  bloodPressureEstimates: { minuteOfDay: number; systolic: number; diastolic: number }[];
  sleep?: { startMinute: number; endMinute: number; segments: { stage: SleepStage; minutes: number }[] };
}

const pad = (n: number) => String(n).padStart(2, '0');
export const localDate = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const within = (value: number, min: number, max: number) => Number.isInteger(value) && value >= min && value <= max;
const validMinute = (minute: number) => within(minute, 0, 1439);

/**
 * Tier mana yang disertakan dalam payload - lihat SyncIntervals di
 * api/client.ts. Band mengirim data satu hari penuh sekaligus per koneksi
 * (tidak bisa "ambil detak jantung saja"), jadi ini tidak mengurangi
 * seberapa sering tersambung - yang diatur di sini adalah field mana yang
 * ikut dikirim pada putaran tertentu. Server (OrbitSehatIngestionService)
 * membiarkan data lama suatu metrik tidak tersentuh bila field-nya kosong,
 * jadi tier yang belum jatuh waktunya aman untuk dikosongkan.
 */
export interface SyncTierFlags {
  /** HEART_RATE, STEPS, dan ringkasan harian langkah. */
  fast: boolean;
  /** SPO2, HRV, STRESS_SCORE, BP_ESTIMATE. */
  standard: boolean;
  /** SLEEP_STAGE. */
  daily: boolean;
}

const ALL_TIERS: SyncTierFlags = { fast: true, standard: true, daily: true };

/**
 * Susun data satu hari untuk dikirim ke EpicSehat. Server menolak seluruh hari
 * bila ada satu nilai di luar batasnya, jadi titik yang jelas rusak (mis. detak
 * jantung 0) dibuang di sini supaya sisanya tetap terkirim. Batasnya sama
 * dengan orbitsehat-sync.schema.ts di EpicSehat.
 *
 * `tiers` menentukan field mana yang disertakan (default: semua - dipakai
 * saat aplikasi terbuka, selalu kirim data terbaru). Sinkron latar belakang
 * (src/background/sync.ts) memakai ini untuk hanya mengirim field yang
 * tier-nya sudah jatuh waktu.
 *
 * Mengembalikan null bila hari itu tidak punya data sama sekali (setelah
 * tier diterapkan).
 */
export function buildSyncPayload(
  snapshot: DaySnapshot,
  device: { id: string; name: string; bandType?: string },
  pressures: PressureReading[],
  utcOffsetMinutes: number,
  tiers: SyncTierFlags = ALL_TIERS,
): SyncPayload | null {
  const points = (list: { minuteOfDay: number; value: number }[], min: number, max: number) =>
    list
      .filter((p) => validMinute(p.minuteOfDay) && within(p.value, min, max))
      .map((p) => ({ minuteOfDay: p.minuteOfDay, value: p.value }));

  const steps = tiers.fast
    ? snapshot.steps
        .filter((s) => validMinute(s.minuteOfDay) && within(s.steps, 0, 50_000) && within(s.distanceM, 0, 100_000))
        .filter((s) => s.caloriesKcal >= 0 && s.caloriesKcal <= 5_000)
        .slice(0, 96)
        .map((s) => ({ minuteOfDay: s.minuteOfDay, steps: s.steps, distanceM: s.distanceM, caloriesKcal: s.caloriesKcal }))
    : [];

  const summary =
    tiers.fast &&
    snapshot.summary &&
    within(snapshot.summary.steps, 0, 200_000) &&
    within(snapshot.summary.distanceM, 0, 300_000) &&
    snapshot.summary.caloriesKcal >= 0 &&
    snapshot.summary.caloriesKcal <= 20_000
      ? {
          steps: snapshot.summary.steps,
          distanceM: snapshot.summary.distanceM,
          caloriesKcal: snapshot.summary.caloriesKcal,
        }
      : undefined;

  const spo2 = tiers.standard
    ? snapshot.spo2
        .filter((s) => within(s.hour, 0, 23) && within(s.min, 50, 100) && within(s.max, 50, 100))
        .slice(0, 24)
        .map((s) => ({ hour: s.hour, min: s.min, max: s.max }))
    : [];

  const bloodPressureEstimates = tiers.standard
    ? pressures
        .filter((p) => localDate(p.takenAt) === snapshot.date)
        .filter((p) => within(p.systolic, 50, 260) && within(p.diastolic, 30, 200))
        .map((p) => ({
          minuteOfDay: p.takenAt.getHours() * 60 + p.takenAt.getMinutes(),
          systolic: p.systolic,
          diastolic: p.diastolic,
        }))
        .sort((a, b) => a.minuteOfDay - b.minuteOfDay)
        .slice(0, 288)
    : [];

  let sleep: SyncPayload['sleep'];
  const night = tiers.daily ? snapshot.sleep : null;
  if (night && validMinute(night.startMinute) && validMinute(night.endMinute)) {
    const segments = night.segments
      .filter((s) => within(s.minutes, 1, 1440))
      .map((s) => ({ stage: s.stage, minutes: s.minutes }));
    const total = segments.reduce((sum, s) => sum + s.minutes, 0);
    if (segments.length > 0 && segments.length <= 300 && total <= 1440) {
      sleep = { startMinute: night.startMinute, endMinute: night.endMinute, segments };
    }
  }

  const payload: SyncPayload = {
    date: snapshot.date,
    utcOffsetMinutes,
    device: {
      id: device.id.slice(0, 64),
      ...(device.name ? { name: device.name.slice(0, 64) } : {}),
      ...(device.bandType ? { type: device.bandType } : {}),
    },
    ...(summary ? { summary } : {}),
    steps,
    heartRate: tiers.fast ? points(snapshot.heartRate, 20, 250).slice(0, 1440) : [],
    spo2,
    hrv: tiers.standard ? points(snapshot.hrv, 1, 300).slice(0, 288) : [],
    stress: tiers.standard ? points(snapshot.stress, 1, 100).slice(0, 288) : [],
    bloodPressureEstimates,
    ...(sleep ? { sleep } : {}),
  };

  const empty =
    !summary &&
    !sleep &&
    payload.steps.length === 0 &&
    payload.heartRate.length === 0 &&
    payload.spo2.length === 0 &&
    payload.hrv.length === 0 &&
    payload.stress.length === 0 &&
    payload.bloodPressureEstimates.length === 0;
  return empty ? null : payload;
}
