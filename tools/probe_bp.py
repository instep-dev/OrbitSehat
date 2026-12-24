"""Selidiki tekanan darah di AirFit Helio: pengaturan otomatis, riwayat, dan ukur langsung.

Hanya mengirim perintah BACA dan mulai/stop ukur; pengaturan band tidak diubah.

Pemakaian:
    python probe_bp.py                 -> scan, baca pengaturan dan riwayat
    python probe_bp.py <ALAMAT>        -> connect langsung
    python probe_bp.py <ALAMAT> ukur   -> tambah dua kali ukur langsung (band harus dipakai)

Sebelum menjalankan: matikan Bluetooth ponsel (band hanya melayani satu koneksi).
"""

import asyncio
import sys
from datetime import datetime

from bleak import BleakClient

from probe_band import UART_NOTIFY, UART_WRITE, packet, pick_device

MEASURE_SECONDS = 60

received: list[bytes] = []


def on_notify(_char, data: bytearray) -> None:
    received.append(bytes(data))
    stamp = datetime.now().strftime("%H:%M:%S")
    print(f"  {stamp} <- {bytes(data).hex(' ')}", flush=True)


async def main() -> None:
    address = sys.argv[1] if len(sys.argv) > 1 else await pick_device()
    if not address:
        return
    measure = "ukur" in sys.argv[2:]

    async with BleakClient(address, timeout=20.0) as client:
        print(f"Tersambung ke {address}", flush=True)
        await client.start_notify(UART_NOTIFY, on_notify)

        async def send(label: str, data: bytes, wait: float = 4.0) -> None:
            print(f"\n-> {label}: {data.hex(' ')}", flush=True)
            await client.write_gatt_char(UART_WRITE, data, response=True)
            await asyncio.sleep(wait)

        await send("baterai", packet(3), 2)
        await send("baca pengaturan tekanan darah otomatis (0x0C)", packet(0x0C, bytes([1])))
        await send("baca pengaturan detak jantung otomatis (0x16, pembanding)", packet(0x16, bytes([1])))
        await send("riwayat tekanan darah (0x14)", packet(0x14), 6)
        await send("riwayat tekanan darah (0x0D)", packet(0x0D), 6)

        if measure:
            for attempt in (1, 2):
                await send(f"mulai ukur tekanan darah #{attempt}", packet(105, bytes([2, 1])), MEASURE_SECONDS)
                await send("stop", packet(106, bytes([2, 0, 0])), 5)
            await send("riwayat tekanan darah sesudah ukur (0x14)", packet(0x14), 6)

        await client.stop_notify(UART_NOTIFY)
    print(f"\nSelesai, {len(received)} paket diterima.")


if __name__ == "__main__":
    asyncio.run(main())
