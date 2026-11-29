"""Uji baca data dari AirFit Pro (app pendamping "G Band", com.vpgband.app) lewat BLE.

STATUS: draf dari decompile SDK resmi Veepoo, BELUM dicocokkan ke paket nyata
dari band ini. G Band dibuat Shenzhen Veepoo Technology; SDK protokolnya
publik di github.com/HBandSDK/Android_Ble_SDK (vpprotocol-2.3.97.15.aar),
di-decompile dengan jadx (2026-11-29). JANGAN jadikan dasar parser produksi
(src/bands/) sebelum output skrip ini dicocokkan dulu.

Service/characteristic (com.veepoo.protocol.profile.vp_a + pemakaiannya di
VPOperateManager / com.veepoo.protocol.vp_a.send):
    service F0080001-0451-4000-B000-000000000000
    write   F0080003-...  (write WITH response - BluetoothClient.write inuker)
    notify  F0080002-...
Varian lain di SDK (F0020001.., f0030001.., 0000ae00 JieLi) - skrip ini
melaporkannya kalau F008 tidak ada.

Format: TIDAK ada header/panjang/checksum. Byte [0] = opcode, sisanya payload;
kebanyakan perintah dikirim 20 byte (sisa diisi 0). Balasan memakai opcode
yang sama di byte [0]. Tabel opcode -> nama: com.veepoo.protocol.profile.vp_b.

Urutan wajib (README SDK): password (A1, sekaligus setel jam) HARUS pertama,
lalu info pribadi (A3), baru perintah lain. Perangkat tidak melayani perintah
bersamaan - tunggu balasan sebelum kirim berikutnya.

Pemakaian:
    python probe_vpband.py              -> scan, lalu pilih dari daftar
    python probe_vpband.py AA:BB:CC:..  -> connect langsung ke alamat tersebut

Sebelum menjalankan: tutup/force-stop app "G Band" dan matikan Bluetooth
ponsel, karena band kemungkinan hanya melayani satu koneksi.
"""

import asyncio
import sys
from datetime import datetime

from bleak import BleakClient, BleakScanner
from bleak.backends.characteristic import BleakGATTCharacteristic

# Dicocokkan tanpa membedakan huruf besar/kecil. Nama iklan nyata: "Airfit pro"
# (2026-11-29). JANGAN tambahkan "Air Fit" - itu AirFit lama (QC Wireless, "Air Fit_EF04").
NAME_HINT = ("airfit pro", "g band", "gband")

SERVICE = "f0080001-0451-4000-b000-000000000000"
CHAR_NOTIFY = "f0080002-0451-4000-b000-000000000000"
CHAR_WRITE = "f0080003-0451-4000-b000-000000000000"
ALT_SERVICES = {
    "f0020001-0451-4000-b000-000000000000": "Veepoo varian F002",
    "f0030001-0451-4000-b000-000000000000": "Veepoo varian F003",
    "0000ae00-0000-1000-8000-00805f9b34fb": "JieLi (ae00)",
}

PASSWORD = "0000"  # default pabrik; berubah kalau pernah diganti lewat G Band
QUIET_SECONDS = 2.5  # dianggap selesai kalau band diam selama ini
MAX_SECONDS = 60.0  # data 5 menit sehari bisa sampai 288 paket
HR_LIVE_SECONDS = 35.0

received: list[bytes] = []


def pad20(*values: int) -> bytes:
    out = bytearray(20)
    out[: len(values)] = bytes(v & 0xFF for v in values)
    return bytes(out)


def password_frame(now: datetime) -> bytes:
    """vp_ca.vp_a(String, byte, boolean, DeviceTimeSetting) + bArr[14] = deviceShowConfirm."""
    pwd = int(PASSWORD, 10)
    tz_quarters = round(now.astimezone().utcoffset().total_seconds() / 60 / 15)
    return pad20(
        0xA1,
        pwd & 0xFF,  # intToBytes(pwd)[3] - big-endian, jadi [3] = byte terendah
        (pwd >> 8) & 0xFF,  # intToBytes(pwd)[2]
        0x00,  # 0 = cek password (1 = baca, 2/3 = ubah)
        (now.year >> 8) & 0xFF,
        now.year & 0xFF,
        now.month,
        now.day,
        now.hour,
        now.minute,
        now.second,
        1,  # format 24 jam
        1,  # konstanta di SDK
        tz_quarters,  # offset zona waktu dalam satuan 15 menit (WIB = 28)
        0,  # deviceShowConfirm = false: jangan minta ketuk konfirmasi di layar band
    )


def person_info_frame() -> bytes:
    """vp_by: tinggi, berat, umur, jenis kelamin (1 = pria), target langkah BE, target tidur (menit) BE."""
    height, weight, age, sex, step_aim, sleep_aim = 170, 65, 30, 1, 8000, 480
    return pad20(0xA3, height, weight, age, sex, step_aim >> 8, step_aim, sleep_aim >> 8, sleep_aim)


def describe(raw: bytes) -> str:
    if not raw:
        return ""
    op = raw[0]
    b = raw + bytes(max(0, 20 - len(raw)))
    if op == 0xA1:
        status = {0: "GAGAL", 1: "OK", 6: "OK+jam"}.get(b[3], f"status={b[3]}")
        return f"password {status}, nomor perangkat={b[4] * 256 + b[5]}, versi={b[6]}.{b[7]}.{b[8]}.{b[9]}"
    if op == 0xA7:
        return f"fitur paket#{b[19]} (lihat operate/vp_aa untuk arti tiap byte)"
    if op == 0xA3:
        return f"info pribadi {'OK' if b[1] == 1 else 'GAGAL'}"
    if op == 0xA0:
        mode = {0: "normal", 1: "MENGISI", 2: "lemah", 3: "penuh"}.get(b[1], f"mode={b[1]}")
        pct = f"{b[6]}%" if b[5] == 1 else f"level {b[4]}/4"
        return f"baterai {pct}, {mode}"
    if op == 0xA8:
        return "langkah saat ini (layout belum dicocokkan, bandingkan dengan layar band)"
    if op == 0xD1:
        pkg, total = b[1] + b[2] * 256, b[3] + b[4] * 256
        steps, sport = b[10] * 256 + b[11], b[12] * 256 + b[13]
        return (
            f"origin {pkg}/{total} hari-{b[5]} tgl {b[7]} {b[8]:02d}:{b[9]:02d}"
            f" langkah={steps} aktivitas={sport} HR={b[14]} TD={b[15]}/{b[16]}"
        )
    if op == 0xDF:
        return "origin v3/v5 (multi-paket, layout di operate/vp_bu)"
    if op == 0xE0:
        return f"tidur sisa={b[1]} [2]={b[2]} hari={b[3]} isi={b[4:20].hex(' ')}"
    if op == 0xD0:
        status = "normal" if b[5] in (0, 2, 3) else "SIBUK"
        value = "tidak terpasang" if b[1] in (1, 2) else f"{b[1]} bpm"
        return f"HR live: {value} ({status})"
    return ""


def on_notify(char: BleakGATTCharacteristic, data: bytearray) -> None:
    raw = bytes(data)
    received.append(raw)
    print(f"  <- {raw.hex(' ')}   {describe(raw)}")


async def send_and_collect(client: BleakClient, label: str, frame: bytes, wait_ack: bool = False) -> list[bytes]:
    """Kirim satu perintah lalu tunggu sampai band diam QUIET_SECONDS (atau MAX_SECONDS)."""
    print(f"\n=== {label} ===\n-> {frame.hex(' ')}")
    start = len(received)
    try:
        await client.write_gatt_char(CHAR_WRITE, frame, response=True)
    except Exception as exc:
        print(f"  GAGAL kirim with-response ({exc}); coba tanpa response")
        await client.write_gatt_char(CHAR_WRITE, frame, response=False)
    loop = asyncio.get_running_loop()
    deadline = loop.time() + MAX_SECONDS
    last_count, last_change = start, loop.time()
    while loop.time() < deadline:
        await asyncio.sleep(0.2)
        if len(received) != last_count:
            last_count, last_change = len(received), loop.time()
        elif loop.time() - last_change > QUIET_SECONDS and (len(received) > start or not wait_ack):
            break
    got = received[start:]
    print(f"  ({len(got)} paket)")
    return got


async def pick_device() -> str | None:
    print("Scan 10 detik...")
    found = await BleakScanner.discover(timeout=10.0, return_adv=True)
    candidates = []
    for address, (device, adv) in sorted(found.items(), key=lambda kv: -kv[1][1].rssi):
        name = device.name or adv.local_name or ""
        uuids = [u.lower() for u in adv.service_uuids]
        hint = name.lower().startswith(NAME_HINT) or SERVICE in uuids
        print(f"  {'*' if hint else ' '} {address}  RSSI {adv.rssi:4d}  {name or '(tanpa nama)'}  {' '.join(uuids)}")
        candidates.append((address, hint))
    hinted = [a for a, hint in candidates if hint]
    if len(hinted) == 1:
        return hinted[0]
    if not candidates:
        print("\nTidak ada perangkat ditemukan.")
    else:
        print("\nTandai (*) kalau nama/service cocok. Jalankan ulang dengan alamat yang benar:")
    print("    python probe_vpband.py <ALAMAT>")
    return None


async def main() -> None:
    address = sys.argv[1] if len(sys.argv) > 1 else await pick_device()
    if not address:
        return

    print(f"\nConnect ke {address} ...")
    async with BleakClient(address, timeout=20.0) as client:
        print("Tersambung. Service & characteristic:")
        service_ids = []
        for service in client.services:
            service_ids.append(service.uuid.lower())
            print(f"  {service.uuid}")
            for char in service.characteristics:
                print(f"      {char.uuid}  [{', '.join(char.properties)}]")

        if SERVICE not in service_ids:
            alts = [f"{uuid} ({label})" for uuid, label in ALT_SERVICES.items() if uuid in service_ids]
            print("\nService F0080001 TIDAK ditemukan - kemungkinan bukan protokol Veepoo standar.")
            print("Varian lain yang ada: " + (", ".join(alts) if alts else "(tidak ada)"))
            print("Salin output di atas untuk dianalisis; skrip berhenti di sini.")
            return

        await client.start_notify(CHAR_NOTIFY, on_notify)

        await send_and_collect(client, "password + setel jam (A1)", password_frame(datetime.now()), wait_ack=True)
        await send_and_collect(client, "info pribadi (A3)", person_info_frame(), wait_ack=True)
        await send_and_collect(client, "baterai (A0)", bytes([0xA0, 0x00]), wait_ack=True)
        await send_and_collect(client, "langkah saat ini (A8)", bytes([0xA8, 0x00]), wait_ack=True)

        # Data 5 menit: [D1, posisi lo, posisi hi, dayOffset]. Kalau band membalas
        # dengan DF (origin v3/v5), layout-nya berbeda - catat saja mentahnya.
        for day in (0, 1):
            await send_and_collect(client, f"data 5 menit hari-{day} (D1)", bytes([0xD1, 0x01, 0x00, day]), wait_ack=True)
        await send_and_collect(client, "data 5 menit v3/v5 hari-0 (DF)", pad20(0xDF, 0x01, 0x00, 0x00))

        for day in (0, 1):
            await send_and_collect(client, f"tidur hari-{day} (E0)", bytes([0xE0, day]))

        print(f"\n=== detak jantung live (D0) selama {HR_LIVE_SECONDS:.0f} detik - pakai band di pergelangan ===")
        await client.write_gatt_char(CHAR_WRITE, pad20(0xD0, 0x01), response=True)
        await asyncio.sleep(HR_LIVE_SECONDS)
        # Matikan supaya band tidak terus mengukur setelah skrip selesai.
        await send_and_collect(client, "stop detak jantung live", bytes([0xD0, 0x00]))

    print("\nSelesai, koneksi diputus. Salin SELURUH output di atas (terutama tiap baris")
    print("'<-' dan apakah deskripsinya cocok dengan layar band / app G Band) untuk dicocokkan jadi parser asli.")


if __name__ == "__main__":
    asyncio.run(main())
