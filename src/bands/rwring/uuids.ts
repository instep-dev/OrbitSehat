// Ring Tasbih "R1" (app pendamping RWFit `com.rw.revivalfit` 6.2.8, Shenzhen
// Ruiwo). Protokol dari SDK `com.example.blesdk.blering` di APK RWFit
// (didekompilasi jadx 2026-12-07), lalu dicocokkan ke cincin nyata lewat
// tools/probe_r1ring.py.
//
// Cincin mengiklankan a00a + 180D (Heart Rate standar), manufacturer id 0x06D6.
// Service lain yang ada: ff00 (OTA PXI), 0bc0, dan OTA Telink - tidak dipakai.

export const DATA_SERVICE = '0000a00a-0000-1000-8000-00805f9b34fb';
/** Write (dengan response): perintah dan ACK dari aplikasi. */
export const CHAR_WRITE = '0000b002-0000-1000-8000-00805f9b34fb';
/** Notify: balasan dan dorongan dari cincin. */
export const CHAR_NOTIFY = '0000b003-0000-1000-8000-00805f9b34fb';

/** UUID 16-bit service data seperti yang muncul di paket iklan. */
const ADVERTISED_SERVICE = /^0000a00a-/i;

/** Nama iklan nyata: "R1". Yang benar-benar menentukan adalah service a00a di dalam connect(). */
export function looksLikeRwRing(name: string, serviceUUIDs?: string[]): boolean {
  if (serviceUUIDs?.some((uuid) => ADVERTISED_SERVICE.test(uuid))) return true;
  // "R1" atau "R1 xxxx", tapi bukan "R10"/"R1a".
  return /^r1(?![0-9a-z])/i.test(name.trim());
}
