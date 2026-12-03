// Smart Ring R99 (app pendamping "SmartHealth", chip Dialog DA14531, sensor HR
// HX3918) memakai protokol YCBT buatan Yucheng. Sumber: SDK `com.yucheng.ycbtsdk`
// yang ikut di app SmartHealth (decompile publik di github.com/trasbd/SmartHealthRing)
// dan catatan protokol github.com/saksham2001/PulseLoopiOS (tasks/ycbt-protocol.md),
// lalu dicocokkan ke cincin nyata lewat tools/probe_ycring.py (2026-12-03).
//
// Cincin juga mengiklankan Nordic UART (6e400001 - tidak menjawab perintah apa
// pun saat diuji), JieLi/ae00 (OTA, butuh auth native), fee7, dan Heart Rate
// standar 180D (dihindari: perangkat YCBT lain teramati mengirim HR cache saat
// tidak dipakai). Tidak satu pun dipakai jalur data kesehatan.

export const DATA_SERVICE = 'be940000-7333-be46-b7ae-689e71722bd5';
/** Write (dengan response) + indicate: perintah dan balasannya. */
export const CHAR_COMMAND = 'be940001-7333-be46-b7ae-689e71722bd5';
/** Indicate: stream realtime dan data riwayat. */
export const CHAR_STREAM = 'be940003-7333-be46-b7ae-689e71722bd5';

/**
 * Awalan nama iklan BLE, tanpa membedakan huruf besar/kecil. Nama nyata:
 * "R99 D2DF" (4 hex terakhir alamat MAC). Cincin seri Colmi dengan nama
 * serupa juga dijual dengan firmware QRing (protokol lain) - yang benar-benar
 * menentukan adalah pemeriksaan service be940000 di dalam connect().
 */
export const NAME_PREFIXES = ['r99'];
