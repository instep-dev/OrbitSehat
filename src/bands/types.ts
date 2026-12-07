import type { DaySnapshot } from '../domain/DaySnapshot';

/** Tambahkan satu nilai baru di sini untuk setiap jenis band yang didukung, lalu daftarkan adapternya di registry.ts. */
export type BandType = 'airfit' | 'fitband-a' | 'veepoo' | 'ycbt' | 'rwring';

/** Koneksi aktif ke satu band; kontrak yang sama dipakai semua jenis band agar sync/background tidak perlu tahu protokolnya. */
export interface BandSession {
  readonly type: BandType;
  readonly deviceId: string;
  /**
   * Objek transport asli milik adapter (mis. AirfitBandClient). Dipakai untuk
   * fitur yang belum digeneralisasi ke semua jenis band - baterai, diagnostik
   * paket mentah, pengukuran detak jantung/tekanan darah langsung - lihat
   * pemakaiannya di App.tsx. Kode yang berlaku untuk semua band (mis.
   * src/background/sync.ts) tidak boleh menyentuh ini.
   */
  readonly raw: unknown;
  /** dayOffset 0 = hari ini, 1 = kemarin, dst. */
  fetchDay(dayOffset: number): Promise<DaySnapshot>;
  close(): Promise<void>;
}

/** Satu implementasi per jenis band - lihat src/bands/registry.ts dan src/bands/airfit/ sebagai contoh. */
export interface BandAdapter {
  readonly type: BandType;
  /** Dipakai saat memindai untuk mengenali jenis band dari nama/UUID service yang diiklankan. */
  matches(name: string, serviceUUIDs?: string[]): boolean;
  connect(deviceId: string, onDisconnected: () => void): Promise<BandSession>;
}
