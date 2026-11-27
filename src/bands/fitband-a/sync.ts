import type { DaySnapshot } from '../../domain/DaySnapshot';
import {
  heartRateHistoryRequest,
  hrvHistoryRequest,
  parseHeartRateHistory,
  parseHrvHistory,
  parseSpo2History,
  parseStepsHistory,
  parseStressHistory,
  spo2HistoryRequest,
  stepsHistoryRequest,
  stressHistoryRequest,
} from './history';
import type { FitBandATransport } from './transport';

const CMD_TYPE_HISTORY = 2;
const CMD_STEPS = 13;
const CMD_HEART_RATE = 9;
const CMD_HRV = 10;
const CMD_SPO2 = 11;
const CMD_STRESS = 25;

/**
 * dayOffset 0 = hari ini, 1 = kemarin, dst. Langkah bisa diminta untuk hari
 * mana pun (band menjawab sesuai hari yang diminta), tapi detak jantung/HRV/
 * SpO2/stres HANYA berupa buffer beberapa rekaman terakhir - band ini tidak
 * punya cara meminta "data hari tertentu" untuk keempat metrik itu. Jadi untuk
 * dayOffset > 0, keempatnya nyaris pasti kosong - ini keterbatasan protokol
 * band ini, bukan bug (lihat catatan di history.ts).
 */
export async function fetchFitBandADay(client: FitBandATransport, dayOffset: number): Promise<DaySnapshot> {
  const now = new Date();
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOffset);
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;

  const stepsFrame = await client.request(stepsHistoryRequest(dayOffset), CMD_TYPE_HISTORY, CMD_STEPS);
  const summary = stepsFrame ? parseStepsHistory(stepsFrame) : null;

  const heartRateFrame = await client.request(heartRateHistoryRequest(), CMD_TYPE_HISTORY, CMD_HEART_RATE);
  const heartRate = heartRateFrame ? parseHeartRateHistory(heartRateFrame, day) : [];

  const hrvFrame = await client.request(hrvHistoryRequest(), CMD_TYPE_HISTORY, CMD_HRV);
  const hrv = hrvFrame ? parseHrvHistory(hrvFrame, day) : [];

  const spo2Frame = await client.request(spo2HistoryRequest(), CMD_TYPE_HISTORY, CMD_SPO2);
  const spo2 = spo2Frame ? parseSpo2History(spo2Frame, day, dayOffset) : [];

  const stressFrame = await client.request(stressHistoryRequest(), CMD_TYPE_HISTORY, CMD_STRESS);
  const stress = stressFrame ? parseStressHistory(stressFrame, day) : [];

  return {
    date,
    summary,
    // Band ini punya command langkah-per-slot terpisah (cmd 18) yang belum
    // pernah ditelusuri/dicocokkan byte-nya - dibiarkan kosong daripada menebak.
    steps: [],
    heartRate,
    stress,
    hrv,
    spo2,
    // Format tidur dari hasil decompile (titik transisi tahap, bukan durasi per
    // segmen seperti AirFit) belum pernah dicocokkan ke data nyata - band belum
    // pernah dipakai tidur saat diuji (2026-11-27). Jangan isi sampai
    // benar-benar diverifikasi - lihat memory riset protokol band ini.
    sleep: null,
  };
}
