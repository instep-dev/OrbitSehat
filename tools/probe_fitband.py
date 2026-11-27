"""Uji baca data dari Fit Band Type-A (Moreinwear Fitband1, app pendamping "Da Halo") lewat BLE.

STATUS: draf kuat, BELUM dicocokkan ke paket nyata dari band ini. Protokol di
bawah berasal dari decompile APK "Da Halo" (SDK pihak ketiga CRREPA,
com.crrepa.ble.*) - bukan tebakan dari repo pihak ketiga seperti versi
sebelumnya skrip ini. Builder perintah, dispatcher balasan, dan kelas bean
semuanya saling cocok lintas file independen, jadi lebih bisa dipercaya
daripada riset sebelumnya - tapi tetap belum pernah diverifikasi lewat byte
sungguhan dari perangkat ini. JANGAN jadikan dasar parser produksi
(src/bands/) sebelum output skrip ini dicocokkan dulu.

Service/characteristic (dikonfirmasi lewat GATT discovery nyata DAN lewat
kode b1/a.java di app): service 0000fdda-...-00805f9b34fb, write fdd2
(write-without-response), notify fdd1 dan fdd3. fdd4/fdd5/fdd6 tidak dipakai
jalur data kesehatan (fdd5/fdd6 dipakai OTA/watchface, fdd4 perlu bonding dan
tidak disentuh app).

Format frame (request maupun response), TIDAK ada checksum/CRC:
    [0]=0xFD [1]=0xDA [2]=0x10 [3]=panjang total (6+payload) [4]=cmdType [5]=cmd [6..]=payload

Pemakaian:
    python probe_fitband.py              -> scan, lalu pilih dari daftar
    python probe_fitband.py AA:BB:CC:..  -> connect langsung ke alamat tersebut

Sebelum menjalankan: tutup/force-stop app "Da Halo" dan matikan Bluetooth
ponsel, karena band kemungkinan hanya melayani satu koneksi.
"""

import asyncio
import calendar
import sys
from datetime import datetime

from bleak import BleakClient, BleakScanner
from bleak.backends.characteristic import BleakGATTCharacteristic

NAME_HINT = ("Fit Band", "FitBand", "Moreinwear")

SERVICE = "0000fdda-0000-1000-8000-00805f9b34fb"
CHAR_WRITE = "0000fdd2-0000-1000-8000-00805f9b34fb"
CHAR_NOTIFY_STEPS = "0000fdd1-0000-1000-8000-00805f9b34fb"
CHAR_NOTIFY_RESPONSE = "0000fdd3-0000-1000-8000-00805f9b34fb"
BATTERY_CHAR = "00002a19-0000-1000-8000-00805f9b34fb"

HEADER = (0xFD, 0xDA, 0x10)

# cmdType 1 = live/perintah langsung, cmdType 2 = permintaan riwayat.
# Lihat tabel hasil decompile di memory proyek untuk sumber tiap nilai.
REQUESTS: list[tuple[str, int, int, bytes]] = [
    ("baterai (standar BLE, bukan protokol khusus)", -1, -1, b""),
    ("langkah saat ini (baca langsung fdd1)", -2, -2, b""),
    ("riwayat langkah hari ini", 2, 13, bytes([0])),
    ("riwayat detak jantung", 2, 9, b""),
    ("riwayat HRV", 2, 10, b""),
    ("riwayat SpO2", 2, 11, b""),
    ("riwayat tidur hari ini", 2, 14, bytes([0])),
    ("riwayat stres", 2, 25, b""),
    ("mulai detak jantung live", 1, 9, bytes([1])),
]

WAIT_SECONDS = 5.0
HR_LIVE_SECONDS = 35.0


def frame(cmd_type: int, cmd: int, payload: bytes = b"") -> bytes:
    length = 6 + len(payload)
    return bytes([*HEADER, length, cmd_type, cmd, *payload])


def set_time_frame() -> bytes:
    """Epoch LOKAL yang dianggap seolah-olah GMT+8 - lihat dokumentasi di atas file."""
    now = datetime.now()
    epoch_as_gmt8 = calendar.timegm(now.timetuple()) - 8 * 3600
    payload = epoch_as_gmt8.to_bytes(4, "little", signed=False) + bytes([8])
    return frame(1, 1, payload)


def describe_frame(raw: bytes) -> str:
    if len(raw) < 6 or raw[0] != 0xFD or raw[1] != 0xDA:
        return f"(header tidak cocok, {len(raw)} byte)"
    length, cmd_type, cmd = raw[3], raw[4], raw[5]
    payload = raw[6:]
    return f"cmdType={cmd_type} cmd={cmd} len_field={length} payload={payload.hex(' ') or '(kosong)'}"


def on_notify(char: BleakGATTCharacteristic, data: bytearray) -> None:
    raw = bytes(data)
    print(f"  <- [{char.uuid}] {raw.hex(' ')}   {describe_frame(raw)}")


async def pick_device() -> str | None:
    print("Scan 10 detik...")
    found = await BleakScanner.discover(timeout=10.0, return_adv=True)
    candidates = []
    for address, (device, adv) in sorted(found.items(), key=lambda kv: -kv[1][1].rssi):
        name = device.name or adv.local_name or ""
        hint = name.startswith(NAME_HINT)
        print(f"  {'*' if hint else ' '} {address}  RSSI {adv.rssi:4d}  {name or '(tanpa nama)'}")
        candidates.append((address, hint))
    hinted = [a for a, hint in candidates if hint]
    if len(hinted) == 1:
        return hinted[0]
    if not candidates:
        print("\nTidak ada perangkat ditemukan.")
    else:
        print("\nTandai (*) kalau namanya cocok. Jalankan ulang dengan alamat yang benar:")
    print("    python probe_fitband.py <ALAMAT>")
    return None


async def main() -> None:
    address = sys.argv[1] if len(sys.argv) > 1 else await pick_device()
    if not address:
        return

    print(f"\nConnect ke {address} ...")
    async with BleakClient(address, timeout=20.0) as client:
        print("Tersambung. Service & characteristic:")
        for service in client.services:
            print(f"  {service.uuid}")
            for char in service.characteristics:
                print(f"      {char.uuid}  [{', '.join(char.properties)}]")

        await client.start_notify(CHAR_NOTIFY_STEPS, on_notify)
        await client.start_notify(CHAR_NOTIFY_RESPONSE, on_notify)

        print("\n=== setel jam (cmdType=1 cmd=1) ===")
        tf = set_time_frame()
        print(f"-> {tf.hex(' ')}")
        await client.write_gatt_char(CHAR_WRITE, tf, response=False)
        await asyncio.sleep(2)

        for label, cmd_type, cmd, payload in REQUESTS:
            print(f"\n=== {label} ===")
            if cmd_type == -1:
                try:
                    value = await client.read_gatt_char(BATTERY_CHAR)
                    print(f"  read baterai: {value.hex(' ')} ({value[0]}%)")
                except Exception as exc:
                    print(f"  GAGAL baca baterai ({exc})")
                continue
            if cmd_type == -2:
                try:
                    value = await client.read_gatt_char(CHAR_NOTIFY_STEPS)
                    print(f"  read fdd1 langsung: {value.hex(' ')}")
                except Exception as exc:
                    print(f"  GAGAL baca fdd1 ({exc})")
                continue
            req = frame(cmd_type, cmd, payload)
            print(f"-> {req.hex(' ')}")
            try:
                await client.write_gatt_char(CHAR_WRITE, req, response=False)
            except Exception as exc:
                print(f"  GAGAL kirim ({exc})")
                continue
            wait = HR_LIVE_SECONDS if "live" in label else WAIT_SECONDS
            await asyncio.sleep(wait)

        # Matikan detak jantung live supaya band tidak terus mengukur setelah skrip selesai.
        print("\n=== stop detak jantung live ===")
        stop = frame(1, 9, bytes([0]))
        print(f"-> {stop.hex(' ')}")
        await client.write_gatt_char(CHAR_WRITE, stop, response=False)
        await asyncio.sleep(1)

    print("\nSelesai, koneksi diputus. Salin SELURUH output di atas (terutama tiap baris")
    print("'<-' dan apakah byte-nya cocok dengan deskripsi di bawahnya) untuk dicocokkan jadi parser asli.")


if __name__ == "__main__":
    asyncio.run(main())
