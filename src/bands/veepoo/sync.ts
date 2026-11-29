import type { DaySnapshot, TodaySummary } from '../../domain/DaySnapshot';
import { Opcode, currentStepsRequest, originRequest, parseCurrentSteps, sleepRequest } from './commands';
import { assembleOriginRecords, isOriginEnd, parseOriginRecord, summarizeOriginDay, type FiveMinuteRecord } from './origin';
import { isSleepLastPacket, mergeSleepSessions, parseSleepSessions } from './sleep';
import type { VeepooTransport } from './transport';

/**
 * dayOffset 0 = hari ini, 1 = kemarin, dst. Band menyimpan 3 hari (A7
 * "watchday" = 3 pada band nyata), jadi hari yang lebih lama selalu kosong.
 * Perangkat tidak melayani perintah bersamaan - semua permintaan berurutan.
 */
export async function fetchVeepooDay(client: VeepooTransport, dayOffset: number): Promise<DaySnapshot> {
  const now = new Date();
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOffset);
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;

  const originPackets = await client.collect(
    originRequest(dayOffset),
    (packet) => packet[0] === Opcode.Origin,
    isOriginEnd,
  );
  const records = assembleOriginRecords(originPackets)
    .map(parseOriginRecord)
    .filter((record): record is FiveMinuteRecord => record !== null);
  const { steps, heartRate } = summarizeOriginDay(records, date);

  let summary: TodaySummary | null = null;
  if (records.length > 0) {
    summary = {
      steps: steps.reduce((sum, slot) => sum + slot.steps, 0),
      caloriesKcal: Math.round(steps.reduce((sum, slot) => sum + slot.caloriesKcal, 0) * 10) / 10,
      distanceM: steps.reduce((sum, slot) => sum + slot.distanceM, 0),
    };
  }
  if (dayOffset === 0) {
    // Penghitung harian band ikut menghitung slot 5 menit yang belum selesai.
    const reply = await client.request(currentStepsRequest(), (packet) => packet[0] === Opcode.CurrentSteps);
    const current = reply ? parseCurrentSteps(reply) : null;
    if (current !== null) summary = { steps: current, caloriesKcal: summary?.caloriesKcal ?? 0, distanceM: summary?.distanceM ?? 0 };
  }

  const sleepPackets = await client.collect(
    sleepRequest(dayOffset),
    (packet) => packet[0] === Opcode.Sleep,
    isSleepLastPacket,
    3000,
    20000,
  );
  const sleep = mergeSleepSessions(parseSleepSessions(sleepPackets), dayOffset);

  return {
    date,
    summary,
    steps,
    heartRate,
    // SpO2, HRV, dan stres ada di blok B9/B7/C1 data 5 menit, tapi pada band
    // nyata semuanya kosong (pengukuran otomatisnya kemungkinan mati) -
    // layout-nya belum pernah dicocokkan dengan nilai asli, jadi belum diisi.
    stress: [],
    hrv: [],
    spo2: [],
    sleep,
  };
}
