import { Cmd, RealtimeType, parseBloodPressure, realtimeStart, realtimeStop } from './commands';
import type { AirfitBandClient } from './transport';

// Hasil nyata keluar ~25 detik setelah mulai (Air Fit Helio, 2026-12-24).
const TIMEOUT_MS = 60_000;

/**
 * Satu kali ukur tekanan darah tanpa UI (sinkron latar belakang). null bila
 * tidak ada hasil: band tidak dipakai, menolak, atau kehabisan waktu.
 */
export async function measureAirfitPressure(client: AirfitBandClient): Promise<{ systolic: number; diastolic: number } | null> {
  let finish: (value: { systolic: number; diastolic: number } | null) => void = () => undefined;
  const result = new Promise<{ systolic: number; diastolic: number } | null>((resolve) => (finish = resolve));
  const unsubscribe = client.onFrame((frame) => {
    if (!frame.checksumOk) return;
    const reading = parseBloodPressure(frame);
    if (reading?.status === 'value') finish({ systolic: reading.systolic, diastolic: reading.diastolic });
    else if (reading?.status === 'error' || frame.cmd === Cmd.RealtimeStop) finish(null);
  });
  const timer = setTimeout(() => finish(null), TIMEOUT_MS);
  try {
    await client.send(realtimeStart(RealtimeType.BloodPressure));
    return await result;
  } finally {
    clearTimeout(timer);
    unsubscribe();
    // Sensor harus dimatikan walau gagal, supaya tidak menyala terus.
    await client.send(realtimeStop(RealtimeType.BloodPressure)).catch(() => undefined);
  }
}
