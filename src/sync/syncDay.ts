import type { BandClient } from '../ble/BandClient';
import {
  BcType,
  HistoryCmd,
  bandDayTimestamp,
  heartRateHistoryRequest,
  parseHeartRateHistory,
  parseSleep,
  parseSlotHistory,
  parseSpo2,
  parseSteps,
  parseTodaySummary,
  sleepRequest,
  slotHistoryRequest,
  spo2Request,
  stepsRequest,
  todaySummaryRequest,
  type DayPoint,
  type SleepNight,
  type Spo2Hour,
  type StepSlot,
  type TodaySummary,
} from '../protocol';

/** Semua data riwayat perangkat untuk satu hari kalender (waktu lokal). */
export interface DaySnapshot {
  /** YYYY-MM-DD */
  date: string;
  /** Hanya tersedia untuk hari ini. */
  summary: TodaySummary | null;
  steps: StepSlot[];
  heartRate: DayPoint[];
  /** Skor stres buatan perangkat; bukan ukuran klinis. */
  stress: DayPoint[];
  hrv: DayPoint[];
  spo2: Spo2Hour[];
  /** Tidur yang berakhir pada hari ini (bisa dimulai malam sebelumnya). */
  sleep: SleepNight | null;
}

/** dayOffset 0 = hari ini, 1 = kemarin, dst. Perangkat menyimpan sekitar 7 hari. */
export async function syncDay(client: BandClient, dayOffset: number): Promise<DaySnapshot> {
  const now = new Date();
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOffset);
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;

  // Perangkat hanya memproses satu perintah dalam satu waktu, jadi permintaan dikirim berurutan.
  let summary: TodaySummary | null = null;
  if (dayOffset === 0) {
    const frames = await client.collect(todaySummaryRequest(), HistoryCmd.TodaySummary, 600);
    summary = frames.length > 0 ? parseTodaySummary(frames[0]) : null;
  }

  const steps = parseSteps(await client.collect(stepsRequest(dayOffset), HistoryCmd.Steps));

  const dayTimestamp = bandDayTimestamp(day.getFullYear(), day.getMonth() + 1, day.getDate());
  const heartRate = parseHeartRateHistory(
    await client.collect(heartRateHistoryRequest(dayTimestamp), HistoryCmd.HeartRate),
  );

  const stress = parseSlotHistory(
    HistoryCmd.Stress,
    await client.collect(slotHistoryRequest(HistoryCmd.Stress, dayOffset), HistoryCmd.Stress),
  );
  const hrv = parseSlotHistory(
    HistoryCmd.Hrv,
    await client.collect(slotHistoryRequest(HistoryCmd.Hrv, dayOffset), HistoryCmd.Hrv),
  );

  const spo2Body = await client.bcRequest(spo2Request(dayOffset), BcType.Spo2);
  const spo2 = spo2Body ? parseSpo2(spo2Body).filter((hour) => hour.dayOffset === dayOffset) : [];

  // Perangkat menjawab dengan semua malam yang tersimpan; ambil yang berakhir pada hari ini.
  const sleepBody = await client.bcRequest(sleepRequest(), BcType.Sleep);
  const sleep = sleepBody ? (parseSleep(sleepBody).find((night) => night.dayOffset === dayOffset) ?? null) : null;

  return { date, summary, steps: steps.filter((slot) => slot.date === date), heartRate, stress, hrv, spo2, sleep };
}
