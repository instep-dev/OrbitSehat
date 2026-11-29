// UUID Fit Band Type-A (Moreinwear Fitband1, app pendamping "Da Halo"). SDK
// aslinya "CRREPA" (com.crrepa.ble.*), dibundel app "Da Halo". Dikonfirmasi
// lewat decompile APK dan pembacaan GATT + probe nyata ke perangkat
// (2026-11-27) - lihat tools/probe_fitband.py.

export const DATA_SERVICE = '0000fdda-0000-1000-8000-00805f9b34fb';
export const CHAR_WRITE = '0000fdd2-0000-1000-8000-00805f9b34fb';
export const CHAR_NOTIFY_RESPONSE = '0000fdd3-0000-1000-8000-00805f9b34fb';

/**
 * Battery Service standar BLE SIG (bukan bagian protokol CRREPA) - dikonfirmasi
 * lewat baca langsung ke band nyata (2026-11-27): nilainya 1 byte persen.
 * Band ini tidak punya cara melaporkan status mengisi daya, jadi `charging`
 * selalu dianggap tidak diketahui (false) - lihat FitBandATransport.readBattery.
 */
export const BATTERY_SERVICE = '0000180f-0000-1000-8000-00805f9b34fb';
export const BATTERY_LEVEL_CHAR = '00002a19-0000-1000-8000-00805f9b34fb';

/** Awalan nama iklan BLE yang dipakai band ini. */
export const NAME_PREFIXES = ['Fit Band', 'FitBand', 'Moreinwear'];
