import type { SyncPayload } from './payload';

/**
 * Mengirim data per hari ke EpicSehat dan mengingat apa yang terakhir terkirim,
 * supaya hari yang tidak berubah tidak dikirim berulang-ulang. Server mengganti
 * data per hari secara utuh, jadi mengirim ulang hari yang berubah itu aman.
 */
export class DayUploader {
  private readonly sent = new Map<string, string>();

  constructor(private readonly upload: (payload: SyncPayload) => Promise<unknown>) {}

  /** Kirim hari-hari yang berubah sejak terakhir terkirim; mengembalikan jumlah hari yang dikirim. */
  async push(payloads: SyncPayload[]): Promise<number> {
    let count = 0;
    // Hari terlama lebih dulu, supaya bila terputus di tengah, urutannya tetap wajar.
    for (const payload of [...payloads].sort((a, b) => a.date.localeCompare(b.date))) {
      const fingerprint = JSON.stringify(payload);
      if (this.sent.get(payload.date) === fingerprint) continue;
      await this.upload(payload);
      this.sent.set(payload.date, fingerprint);
      count += 1;
    }
    return count;
  }

  /** Lupakan riwayat kiriman, mis. saat pasien keluar atau berganti akun. */
  reset(): void {
    this.sent.clear();
  }
}
