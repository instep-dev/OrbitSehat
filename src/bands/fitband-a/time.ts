// Firmware menyimpan waktu dengan trik: angka jam dinding apa adanya (bukan UTC
// sesungguhnya) diperlakukan seolah-olah zona GMT+8, lalu dikonversi ke epoch.
// Dikonfirmasi (2026-11-27): epoch hasil decode dari rekaman detak jantung nyata
// cocok dengan tanggal/jam sebenarnya saat band diuji - lihat tools/probe_fitband.py.

export function encodeLocalAsGmt8Epoch(date: Date): number {
  const utcMs = Date.UTC(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
  );
  return Math.floor(utcMs / 1000) - 8 * 3600;
}

export function decodeGmt8Epoch(epoch: number): Date {
  const utcMs = (epoch + 8 * 3600) * 1000;
  const d = new Date(utcMs);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds());
}

/** Baca epoch GMT+8 4-byte little-endian pada offset `at` dan kembalikan sebagai Date lokal. */
export function readTimestamp(bytes: Uint8Array, at: number): Date {
  const epoch = bytes[at] + bytes[at + 1] * 256 + bytes[at + 2] * 65536 + bytes[at + 3] * 16777216;
  return decodeGmt8Epoch(epoch);
}
