"""Uji baca data dari band keluarga QWatch Pro (protokol QC Wireless / Colmi) lewat BLE.

Pemakaian:
    python probe_band.py              -> scan, lalu connect otomatis jika hanya ada satu kandidat
    python probe_band.py AA:BB:CC:..  -> connect langsung ke alamat tersebut

Sebelum menjalankan: force-stop QWatch Pro / matikan Bluetooth ponsel,
karena band hanya melayani satu koneksi.
"""

import asyncio
import sys

from bleak import BleakClient, BleakScanner

UART_SERVICE = "6e40fff0-b5a3-f393-e0a9-e50e24dcca9e"
UART_WRITE = "6e400002-b5a3-f393-e0a9-e50e24dcca9e"
UART_NOTIFY = "6e400003-b5a3-f393-e0a9-e50e24dcca9e"

NAME_PREFIXES = ("O_", "Q_", "R3L", "QC", "Wa", "H59", "AirFit", "Citi")

CMD_BATTERY = 3
CMD_REALTIME_START = 105
CMD_REALTIME_STOP = 106
RT_HEART_RATE = 1

HR_SECONDS = 45


def packet(cmd: int, payload: bytes = b"") -> bytes:
    """Paket 16 byte: [cmd][14 byte payload, diisi nol][checksum = jumlah 15 byte & 0xFF]."""
    body = bytes([cmd]) + payload.ljust(14, b"\x00")[:14]
    return body + bytes([sum(body) & 0xFF])


def on_notify(_char, data: bytearray) -> None:
    raw = data.hex(" ")
    if len(data) != 16:
        print(f"  <- {raw}   (panjang {len(data)}, bukan paket 16 byte)")
        return
    ok = (sum(data[:15]) & 0xFF) == data[15]
    cmd = data[0] & 0x7F
    failed = bool(data[0] & 0x80)
    note = ""
    if cmd == CMD_BATTERY:
        note = f"BATERAI {data[1]}%" + (" (mengisi daya)" if data[2] else "")
    elif cmd == CMD_REALTIME_START and data[1] == RT_HEART_RATE:
        if data[2] != 0:
            note = f"DETAK JANTUNG: kode error {data[2]} (band tidak terpasang di tangan?)"
        elif data[3] == 0:
            note = "DETAK JANTUNG: sedang mengukur..."
        else:
            note = f"DETAK JANTUNG {data[3]} bpm"
    flags = ("" if ok else " [CHECKSUM SALAH]") + (" [GAGAL]" if failed else "")
    print(f"  <- {raw}   cmd={cmd}{flags} {note}")


async def pick_device() -> str | None:
    print("Scan 10 detik...")
    found = await BleakScanner.discover(timeout=10.0, return_adv=True)
    candidates = []
    for address, (device, adv) in sorted(found.items(), key=lambda kv: -kv[1][1].rssi):
        name = device.name or adv.local_name or ""
        uuids = [u.lower() for u in adv.service_uuids]
        match = name.startswith(NAME_PREFIXES) or UART_SERVICE in uuids
        print(f"  {'*' if match else ' '} {address}  RSSI {adv.rssi:4d}  {name or '(tanpa nama)'}")
        if match:
            candidates.append(address)
    if len(candidates) == 1:
        return candidates[0]
    if not candidates:
        print("\nTidak ada kandidat otomatis. Jalankan ulang dengan alamat band:")
    else:
        print("\nAda beberapa kandidat (*). Jalankan ulang dengan alamat yang benar:")
    print("    python probe_band.py <ALAMAT>")
    return None


async def main() -> None:
    address = sys.argv[1] if len(sys.argv) > 1 else await pick_device()
    if not address:
        return

    print(f"\nConnect ke {address} ...")
    async with BleakClient(address, timeout=20.0) as client:
        print("Tersambung. Service yang ditemukan:")
        for service in client.services:
            print(f"  {service.uuid}")
            for char in service.characteristics:
                print(f"      {char.uuid}  [{', '.join(char.properties)}]")

        await client.start_notify(UART_NOTIFY, on_notify)

        async def send(label: str, data: bytes) -> None:
            print(f"\n-> {label}: {data.hex(' ')}")
            await client.write_gatt_char(UART_WRITE, data, response=True)

        await send("minta baterai", packet(CMD_BATTERY))
        await asyncio.sleep(3)

        await send("mulai detak jantung live", packet(CMD_REALTIME_START, bytes([RT_HEART_RATE, 1])))
        print(f"   (pakai band di pergelangan tangan; menunggu {HR_SECONDS} detik)")
        await asyncio.sleep(HR_SECONDS)

        await send("stop detak jantung", packet(CMD_REALTIME_STOP, bytes([RT_HEART_RATE, 0, 0])))
        await asyncio.sleep(2)
        await client.stop_notify(UART_NOTIFY)
    print("\nSelesai, koneksi diputus.")


if __name__ == "__main__":
    asyncio.run(main())
