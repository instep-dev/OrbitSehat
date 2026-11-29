// Paket B8 ASLI dari AirFit Pro (hex), dikirim band sendiri tepat setelah
// password diterima - terekam oleh tools/probe_vpband.py pada 2026-11-29.
// Keadaan band saat itu: detak jantung otomatis NYALA ([4] = 1) dan HRV, stres,
// tekanan darah, suhu semuanya MATI (= 2) - cocok dengan data nyata (detak
// jantung ada tiap 10 menit, sisanya kosong). Jangan diedit tangan.

/** Paket B8 pertama ([19] = 0): [4] detak jantung otomatis, [5] tekanan darah, [12] HRV. */
export const B8_PACKET_0 = 'b802010201020000000002030200000002000000';

/** Paket B8 kedua ([19] = 1): [4] suhu, [9] stres. */
export const B8_PACKET_1 = 'b802000002010000000200020101000000000001';
