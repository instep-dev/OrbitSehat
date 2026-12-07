import type { BandType } from './types';

/**
 * Parameter kesehatan yang TIDAK dimiliki semua perangkat. Kartu/info
 * parameter ini hanya ditampilkan bila perangkat pengguna memilikinya;
 * parameter lain (langkah, detak jantung, SpO2, HRV, stres, tidur) selalu tampil.
 */
export type OptionalParameter = 'pressure' | 'temperature';

/**
 * Sumber per jenis perangkat:
 * - airfit, veepoo: perkiraan tekanan darah lewat pengukuran manual di aplikasi.
 * - fitband-a: tidak ada perintah tekanan darah/suhu.
 * - ycbt (R99): monitor tekanan darah ditolak cincin (`fc`), tanpa sensor suhu.
 * - rwring (R1): daftar fitur cincin (FUNCTION_LIST_V2, teramati nyata
 *   2026-12-07) menyatakan tekanan darah dan suhu TIDAK didukung.
 * Belum ada perangkat dengan suhu; tambahkan 'temperature' di sini begitu ada.
 */
const OPTIONAL_PARAMETERS: Record<BandType, OptionalParameter[]> = {
  airfit: ['pressure'],
  'fitband-a': [],
  veepoo: ['pressure'],
  ycbt: [],
  rwring: [],
};

/** null (belum ada perangkat) = tidak punya parameter opsional apa pun. */
export function hasParameter(bandType: BandType | null, parameter: OptionalParameter): boolean {
  return bandType !== null && OPTIONAL_PARAMETERS[bandType].includes(parameter);
}
