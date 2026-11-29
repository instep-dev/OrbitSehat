// AirFit Pro (app pendamping "G Band", com.vpgband.app, buatan Shenzhen Veepoo
// Technology) memakai protokol Veepoo. Sumber: decompile SDK resmi Veepoo yang
// publik di github.com/HBandSDK/Android_Ble_SDK (vpprotocol-2.3.97.15.aar,
// kelas com.veepoo.protocol.profile.vp_a), lalu dicocokkan ke band nyata lewat
// tools/probe_vpband.py (2026-11-29).
//
// Band juga mengiklankan service lain (F002, F003, ae00/ae40 milik chip JieLi,
// fee7) - tidak dipakai jalur data kesehatan.

export const DATA_SERVICE = 'f0080001-0451-4000-b000-000000000000';
/** Write WITH response - sama dengan BluetoothClient.write (library inuker) yang dipakai SDK. */
export const CHAR_WRITE = 'f0080003-0451-4000-b000-000000000000';
export const CHAR_NOTIFY = 'f0080002-0451-4000-b000-000000000000';

/**
 * Awalan nama iklan BLE, dicocokkan TANPA membedakan huruf besar/kecil. Nama
 * nyata perangkat: "Airfit pro". Band ini TIDAK mengiklankan service F008 di
 * paket iklan (hanya fee7), jadi deteksi saat memindai hanya lewat nama.
 * Jangan tambahkan "Air Fit"/"AirFit" - itu AirFit lama (protokol QC Wireless,
 * lihat src/bands/airfit/).
 */
export const NAME_PREFIXES = ['airfit pro'];
