"""Uji baca data RIWAYAT dari band keluarga QWatch Pro (protokol QC Wireless / Colmi).

Hanya mengirim perintah BACA: tidak mengubah jam, pengaturan, atau akun di band.

Pemakaian:
    python probe_history.py <ALAMAT> [HARI]
        HARI = 0 untuk hari ini (default), 1 untuk kemarin, dst.

Sebelum menjalankan: force-stop QWatch Pro / matikan Bluetooth ponsel.
"""

import asyncio
import calendar
import struct
import sys
import time
from datetime import datetime, timedelta

from bleak import BleakClient

from probe_band import UART_NOTIFY, UART_WRITE, packet, pick_device

BC_WRITE = "de5bf72a-d711-4e47-af26-65e3012a5dc7"
BC_NOTIFY = "de5bf729-d711-4e47-af26-65e3012a5dc7"

CMD_SLEEP_OLD = 13
CMD_HR_HISTORY = 21
CMD_HR_LOG = 22
CMD_STRESS = 55
CMD_HRV = 57
CMD_STEPS = 67
CMD_TODAY = 72

BC_SLEEP = 0x27
BC_SPO2 = 0x2A

SLEEP_STAGES = {2: "ringan", 3: "dalam", 4: "REM", 5: "terjaga"}

QUIET_SECONDS = 1.5
MAX_SECONDS = 8.0


def bcd(b: int) -> int:
    return ((b >> 4) & 15) * 10 + (b & 15)


def crc16_modbus(data: bytes) -> int:
    crc = 0xFFFF
    for b in data:
        crc ^= b
        for _ in range(8):
            crc = (crc >> 1) ^ 0xA001 if (crc & 1) else crc >> 1
    return crc


def bc_frame(typ: int, body: bytes = b"") -> bytes:
    return bytes([0xBC, typ]) + struct.pack("<H", len(body)) + struct.pack("<H", crc16_modbus(body)) + body


class Band:
    def __init__(self, client: BleakClient) -> None:
        self.client = client
        self.uart: list[bytes] = []
        self.bc = bytearray()
        self.last_rx = 0.0

    def on_uart(self, _char, data: bytearray) -> None:
        self.last_rx = time.monotonic()
        self.uart.append(bytes(data))
        bad = "" if len(data) == 16 and (sum(data[:15]) & 0xFF) == data[15] else "  [CHECKSUM/PANJANG TIDAK COCOK]"
        print(f"  <- {data.hex(' ')}{bad}")

    def on_bc(self, _char, data: bytearray) -> None:
        self.last_rx = time.monotonic()
        self.bc += data
        print(f"  <= {data.hex(' ')}")

    async def _wait_quiet(self) -> None:
        start = self.last_rx = time.monotonic()
        while True:
            await asyncio.sleep(0.2)
            now = time.monotonic()
            if now - self.last_rx >= QUIET_SECONDS or now - start >= MAX_SECONDS:
                return

    async def request(self, label: str, cmd: int, payload: bytes = b"") -> list[bytes]:
        """Kirim satu paket 16 byte, kumpulkan balasan sampai band diam."""
        data = packet(cmd, payload)
        print(f"\n=== {label} ===\n-> {data.hex(' ')}")
        self.uart.clear()
        await self.client.write_gatt_char(UART_WRITE, data, response=True)
        await self._wait_quiet()
        replies = [p for p in self.uart if len(p) == 16 and (p[0] & 0x7F) == cmd]
        if not replies:
            print("  (tidak ada balasan)")
        elif any(p[0] & 0x80 for p in replies):
            print("  (band menjawab GAGAL / tidak didukung)")
        return [p for p in replies if not p[0] & 0x80]

    async def bc_request(self, label: str, typ: int, body: bytes = b"") -> bytes | None:
        """Kirim satu frame kanal data besar, kembalikan body balasan terpanjang."""
        frame = bc_frame(typ, body)
        print(f"\n=== {label} ===\n=> {frame.hex(' ')}")
        self.bc.clear()
        await self.client.write_gatt_char(BC_WRITE, frame, response=False)
        await self._wait_quiet()
        best = None
        buf = bytes(self.bc)
        i = buf.find(0xBC)
        while 0 <= i and i + 6 <= len(buf):
            length = struct.unpack_from("<H", buf, i + 2)[0]
            fbody = buf[i + 6 : i + 6 + length]
            if len(fbody) < length:
                print(f"  (frame terpotong: {len(fbody)}/{length} byte)")
            crc_ok = crc16_modbus(fbody) == struct.unpack_from("<H", buf, i + 4)[0]
            print(f"  frame tipe=0x{buf[i + 1]:02x} panjang={length} crc={'ok' if crc_ok else 'SALAH'}")
            if buf[i + 1] == typ and (best is None or len(fbody) > len(best)):
                best = fbody
            i = buf.find(0xBC, i + 6 + length)
        if best is None:
            print("  (tidak ada balasan)")
        return best


def show_steps(packets: list[bytes]) -> None:
    total = 0
    for p in packets:
        if p[1] in (0xFF, 0xF0):
            continue
        slot = p[4]
        cal, steps, dist = (p[i] | p[i + 1] << 8 for i in (7, 9, 11))
        total += steps
        print(f"  20{bcd(p[1]):02d}-{bcd(p[2]):02d}-{bcd(p[3]):02d} {slot // 4:02d}:{slot % 4 * 15:02d}"
              f"  langkah={steps}  kalori={cal / 100:.1f} kkal  jarak={dist} m")
    print(f"  TOTAL langkah: {total}")


def show_hr_history(packets: list[bytes]) -> None:
    if any(p[1] == 0xFF for p in packets):
        print("  band menjawab: tidak ada data")
        return
    raw: list[int] = []
    for p in sorted(packets, key=lambda p: p[1]):
        if p[1] == 0:
            print(f"  header: {p[2]} paket, byte3={p[3]} (kemungkinan interval menit)")
        elif p[1] == 1:
            raw += list(p[6:15])
        else:
            raw += list(p[2:15])
    points = [(i, v) for i, v in enumerate(raw[:288]) if v]
    for i, v in points:
        print(f"  {i * 5 // 60:02d}:{i * 5 % 60:02d}  {v} bpm")
    print(f"  {len(points)} titik (asumsi slot 5 menit)")


def show_slots(packets: list[bytes], unit: str) -> None:
    if any(p[1] == 0xFF for p in packets):
        print("  band menjawab: tidak ada data")
        return
    interval = 30
    count = 0
    for p in sorted(packets, key=lambda p: p[1]):
        if p[1] == 0:
            interval = p[3] or 30
            continue
        # Paket data pertama diawali 1 byte gema nomor hari, jadi hanya memuat 12 nilai.
        values, first_slot = (p[3:15], 0) if p[1] == 1 else (p[2:15], 12 + (p[1] - 2) * 13)
        for i, v in enumerate(values):
            if v:
                minutes = (first_slot + i) * interval
                print(f"  {minutes // 60:02d}:{minutes % 60:02d}  {v} {unit}")
                count += 1
    print(f"  {count} titik (interval {interval} menit)")


def show_spo2(body: bytes | None) -> None:
    if not body or len(body) < 3:
        return
    # Satu rekaman per hari: 1 byte nomor hari (0 = hari ini) + 24 pasang min/max per jam.
    for offset in range(0, len(body) - 48, 49):
        record = body[offset : offset + 49]
        date = (datetime.now() - timedelta(days=record[0])).date()
        count = 0
        for h in range(24):
            lo, hi = record[1 + 2 * h], record[2 + 2 * h]
            if hi:
                print(f"  {date} {h:02d}:00  min={lo}%  max={hi}%")
                count += 1
        print(f"  {date}: {count} jam terisi")


def show_sleep(body: bytes | None) -> None:
    if not body or len(body) < 8:
        return
    i = 1
    for _ in range(body[0]):
        if i + 6 > len(body):
            break
        idx = body[i]
        start = body[i + 2] | body[i + 3] << 8
        end = body[i + 4] | body[i + 5] << 8
        duration = (end - start) % 1440
        i += 6
        night = (datetime.now() - timedelta(days=idx)).date()
        print(f"  malam {night}: mulai {start // 60:02d}:{start % 60:02d}, selesai {end // 60:02d}:{end % 60:02d}"
              f" ({duration} menit)")
        acc = 0
        totals: dict[str, int] = {}
        while i + 2 <= len(body) and acc < duration:
            stage, minutes = body[i], body[i + 1]
            if stage not in SLEEP_STAGES:
                print(f"    (kode tahap tak dikenal 0x{stage:02x} di offset {i}; parsing berhenti)")
                break
            totals[SLEEP_STAGES[stage]] = totals.get(SLEEP_STAGES[stage], 0) + minutes
            acc += minutes
            i += 2
        print("    " + ", ".join(f"{k} {v} mnt" for k, v in totals.items()))


async def main() -> None:
    address = sys.argv[1] if len(sys.argv) > 1 else await pick_device()
    if not address:
        return
    day = int(sys.argv[2]) if len(sys.argv) > 2 else 0
    target = datetime.now() - timedelta(days=day)
    print(f"\nConnect ke {address} ... (data untuk {target.date()}, HARI={day})")

    async with BleakClient(address, timeout=20.0) as client:
        band = Band(client)
        await client.start_notify(UART_NOTIFY, band.on_uart)
        try:
            await client.start_notify(BC_NOTIFY, band.on_bc)
            bc_ready = True
        except Exception as exc:  # kanal data besar bersifat opsional
            print(f"Kanal data besar tidak bisa diaktifkan: {exc}")
            bc_ready = False

        for p in await band.request("Ringkasan hari ini (cmd 72)", CMD_TODAY):
            # Tiga angka 24-bit big-endian; jumlahnya cocok dengan total slot cmd 67.
            steps, cal, dist = (int.from_bytes(p[i : i + 3], "big") for i in (1, 7, 10))
            print(f"  langkah={steps}  kalori={cal / 1000:.1f} kkal  jarak={dist} m")

        await band.request("Pengaturan pencatatan detak jantung otomatis (cmd 22, baca)", CMD_HR_LOG, bytes([1]))

        show_steps(await band.request("Langkah per jam (cmd 67)", CMD_STEPS, bytes([day, 0x0F, 0x00, 0x5F, 0x01])))

        # Band mengindeks riwayat dengan tengah malam lokal yang dikodekan seolah-olah UTC.
        midnight = calendar.timegm((target.year, target.month, target.day, 0, 0, 0))
        show_hr_history(await band.request("Riwayat detak jantung (cmd 21)", CMD_HR_HISTORY, struct.pack("<L", midnight)))

        show_slots(await band.request("Riwayat stres (cmd 55)", CMD_STRESS, bytes([day])), "(skor stres)")
        show_slots(await band.request("Riwayat HRV (cmd 57)", CMD_HRV, bytes([day])), "ms")

        await band.request("Riwayat tidur format lama (cmd 13)", CMD_SLEEP_OLD)

        if bc_ready:
            show_spo2(await band.bc_request("Riwayat SpO2 per jam (bc 0x2A)", BC_SPO2, bytes([(-day) & 0xFF])))
            show_sleep(await band.bc_request("Riwayat tidur (bc 0x27)", BC_SLEEP, bytes([0xFF, 0x01])))

    print("\nSelesai, koneksi diputus.")


if __name__ == "__main__":
    asyncio.run(main())
