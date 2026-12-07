import { airfitAdapter } from './airfit/adapter';
import { fitbandAAdapter } from './fitband-a/adapter';
import { rwringAdapter } from './rwring/adapter';
import type { BandAdapter, BandType } from './types';
import { veepooAdapter } from './veepoo/adapter';
import { ycbtAdapter } from './ycbt/adapter';

/** Daftarkan adapter band baru di sini. */
const ADAPTERS: BandAdapter[] = [airfitAdapter, fitbandAAdapter, veepooAdapter, ycbtAdapter, rwringAdapter];

/** Dipakai saat memindai untuk menandai perangkat yang dikenali; null bila tidak ada adapter yang cocok. */
export function detectBandType(name: string, serviceUUIDs?: string[]): BandType | null {
  return ADAPTERS.find((adapter) => adapter.matches(name, serviceUUIDs))?.type ?? null;
}

export function getAdapter(type: BandType): BandAdapter {
  const adapter = ADAPTERS.find((a) => a.type === type);
  if (!adapter) throw new Error(`Tidak ada adapter terdaftar untuk jenis band "${type}".`);
  return adapter;
}

/**
 * Semua adapter terdaftar, dipakai saat deteksi lewat nama/UUID iklan BLE tidak
 * yakin (mis. perangkat belum menyertakan service UUID di paket iklan) - lihat
 * pemakaiannya di App.tsx: dicoba satu per satu, yang benar-benar menentukan
 * cocok/tidak adalah pemeriksaan service GATT asli di dalam connect() masing-masing.
 */
export function listAdapters(): BandAdapter[] {
  return [...ADAPTERS];
}
