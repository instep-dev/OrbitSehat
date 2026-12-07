"""Uji baca data dari Ring Tasbih "R1" (app pendamping RWFit, com.rw.revivalfit).

Perangkat: ring "R1" (mis. 33:02:00:01:B0:46), iklan service a00a + 180D,
manufacturer id 0x06D6. Sumber protokol: SDK `com.example.blesdk.blering` di
dalam APK RWFit 6.2.8 (didekompilasi dengan jadx 2026-12-07):
  - m.java  : UUID, alur koneksi, handshake (A(): SESSION, TIME_ZONE, TIME,
              FUNCTION_LIST_V2, DEVICE_PASSWORD)
  - b7/g0   : pembuat frame, b7/v: antrean & alur GET_GET_DEL
  - androidx/camera/.../compat/b.java case 3: parser frame masuk + ACK
  - b7/f.java R/O/S/U/T/W/V/e: parser riwayat HR/SpO2/HRV/stres/tasbih/langkah/tidur
JANGAN jadikan dasar parser produksi sebelum output skrip ini dicocokkan ke ring nyata.

GATT:
    service 0000a00a-...  b002 = write (perintah), b003 = notify (balasan)

Frame (semua angka BIG-ENDIAN):
    AB | flag | len u16 | crc u16 | key u16 | keyFlag | payload
    flag: 01 = perintah/data, 11 = ACK, 21 = push (tanpa ACK)
    len  = panjang (key + keyFlag + payload); crc = CRC-16/ARC (poly A001, init 0) atas bagian itu
    keyFlag: 00 UPDATE, 10 READ, 11 READ_CONTINUE, 20 CREATE, 30 DELETE
Setiap frame dari ring dengan flag selain 11/21 WAJIB dibalas ACK:
    AB 11 00 03 crc crc keyHi keyLo keyFlag

PERHATIAN - riwayat di ring ini DIHAPUS saat dibaca oleh app resmi (pola
GET_GET_DEL: READ sampai kosong, lalu DELETE). Skrip ini TIDAK PERNAH mengirim
keyFlag 30 (DELETE); setiap jenis riwayat dibaca dua kali dengan READ saja
untuk melihat apakah READ berulang mengulang potongan yang sama (aman) atau maju.

Satu-satunya tulisan: SESSION (sama dengan app resmi), zona waktu, jam, dan ACK.

Pemakaian:
    python probe_r1ring.py                 -> scan, ambil perangkat bernama "R1"
    python probe_r1ring.py AA:BB:CC:..     -> connect langsung
Tutup/force-stop app RWFit dulu (ring hanya melayani satu koneksi).
"""

import asyncio
import sys
import time
from datetime import datetime, timedelta

from bleak import BleakClient, BleakScanner

NAME_HINT = ("r1",)
SERVICE = "0000a00a-0000-1000-8000-00805f9b34fb"
CH_WRITE = "0000b002-0000-1000-8000-00805f9b34fb"
CH_NOTIFY = "0000b003-0000-1000-8000-00805f9b34fb"
EPOCH_2000 = datetime(2000, 1, 1)

UPDATE, READ, CREATE, DELETE = 0x00, 0x10, 0x20, 0x30

K = {
    "TIME": 0x0201, "TIME_ZONE": 0x0202, "POWER": 0x0203, "FIRMWARE_VERSION": 0x0204,
    "BLE_ADDRESS": 0x0205, "FUNCTION_LIST_V2": 0x0263, "SESSION": 0x0302,
    "DEVICE_PASSWORD": 0x0304, "MUSLIM_COUNT_GOAL": 0x0260,
    "ACTIVITY": 0x0502, "HEART_RATE": 0x0503, "BLOOD_PRESSURE": 0x0504, "SLEEP": 0x0505,
    "TEMPERATURE": 0x0508, "BLOOD_OXYGEN": 0x0509, "HRV": 0x050A, "STRESS": 0x050D,
    "MUSLIM_COUNT": 0x0517, "ACTIVITY_CURRENT_DAY": 0x051A,
}
NAMES = {v: k for k, v in K.items()}

HISTORY = ["ACTIVITY_CURRENT_DAY", "ACTIVITY", "HEART_RATE", "SLEEP", "BLOOD_OXYGEN",
           "HRV", "STRESS", "MUSLIM_COUNT", "TEMPERATURE", "BLOOD_PRESSURE"]


def crc16(data: bytes) -> int:
    crc = 0
    for b in data:
        crc ^= b
        for _ in range(8):
            crc = (crc >> 1) ^ 0xA001 if crc & 1 else crc >> 1
    return crc


def frame(key: int, key_flag: int, payload: bytes = b"", ack: bool = False) -> bytes:
    assert key_flag != DELETE, "probe tidak boleh mengirim DELETE"
    body = bytes([key >> 8, key & 0xFF, key_flag]) + payload
    c = crc16(body)
    return bytes([0xAB, 0x11 if ack else 0x01, len(body) >> 8, len(body) & 0xFF, c >> 8, c & 0xFF]) + body


def be(b: bytes) -> int:
    return int.from_bytes(b, "big")


def ring_time(b: bytes) -> str:
    return (EPOCH_2000 + timedelta(seconds=be(b))).strftime("%Y-%m-%d %H:%M:%S")


def decode(name: str, data: bytes) -> list:
    out = []
    if name in ("HEART_RATE", "BLOOD_OXYGEN", "HRV", "STRESS", "TEMPERATURE", "BLOOD_PRESSURE"):
        for i in range(0, len(data) - 5, 6):
            r = data[i:i + 6]
            out.append(f"{ring_time(r[0:4])} v={r[4]} b5={r[5]}")
    elif name == "MUSLIM_COUNT":
        for i in range(0, len(data) - 7, 8):
            r = data[i:i + 8]
            out.append(f"{ring_time(r[0:4])} count={be(r[4:8])}")
    elif name == "ACTIVITY":
        for i in range(0, len(data) - 15, 16):
            r = data[i:i + 16]
            out.append(f"{ring_time(r[0:4])} b4={r[4]} steps={be(r[5:8])} kcal={be(r[8:12]) / 10000} dist_m={be(r[12:16]) / 10000}")
    elif name == "SLEEP":
        stage = {1: "deep", 2: "light", 3: "awake", 4: "rem", 17: "START", 18: "NAP", 34: "END"}
        for i in range(0, len(data) - 6, 7):
            r = data[i:i + 7]
            out.append(f"{ring_time(r[0:4])} model={r[4]}({stage.get(r[4], '?')}) temp={r[5]} b6={r[6]}")
    elif name == "ACTIVITY_CURRENT_DAY":
        # 16 byte pertama = total hari ini (waktu sekarang), sisanya rekaman per jam; sama layout dengan ACTIVITY.
        for i in range(0, len(data) - 15, 16):
            r = data[i:i + 16]
            label = "TOTAL" if i == 0 else "jam  "
            out.append(f"{label} {ring_time(r[0:4])} steps={be(r[5:8])} kcal={be(r[8:12]) / 10000} dist_m={be(r[12:16]) / 10000}")
    return out


class Ring:
    def __init__(self, client: BleakClient):
        self.client = client
        self.buf = bytearray()
        self.frames: asyncio.Queue = asyncio.Queue()
        self.t0 = time.time()

    def on_notify(self, _ch, data: bytearray):
        self.buf += data
        while len(self.buf) >= 6:
            if self.buf[0] != 0xAB:
                print(f"  ! buang byte {self.buf[0]:02x}")
                del self.buf[0]
                continue
            length = (self.buf[2] << 8) | self.buf[3]
            if len(self.buf) < 6 + length:
                return
            raw = bytes(self.buf[:6 + length])
            del self.buf[:6 + length]
            body = raw[6:]
            crc_ok = crc16(body) == ((raw[4] << 8) | raw[5])
            key = (body[0] << 8) | body[1] if len(body) >= 2 else 0
            kflag = body[2] if len(body) >= 3 else -1
            print(f"  <- {time.time() - self.t0:6.2f}s flag={raw[1]:02x} {NAMES.get(key, hex(key))} kf={kflag:02x} "
                  f"len={length} crc={'ok' if crc_ok else 'SALAH'} payload={body[3:].hex()}")
            if raw[1] not in (0x11, 0x21) and len(body) >= 3:
                asyncio.get_event_loop().create_task(self.write(frame(key, kflag, ack=True), quiet=True))
            self.frames.put_nowait((raw[1], key, kflag, body[3:]))

    async def write(self, packet: bytes, quiet: bool = False):
        if not quiet:
            print(f"  -> {packet.hex()}")
        await self.client.write_gatt_char(CH_WRITE, packet, response=True)

    async def request(self, name: str, key_flag: int, payload: bytes = b"", timeout: float = 4.0):
        """Kirim perintah; kembalikan payload balasan pertama untuk key itu, atau None.

        Teramati nyata 2026-12-07: ring membalas dengan flag 11 (ACK) yang SEKALIGUS
        membawa data; payload kosong = tidak ada data / perintah setel diterima.
        """
        key = K[name]
        while not self.frames.empty():
            self.frames.get_nowait()
        print(f"\n== {name} kf={key_flag:02x} {payload.hex()}")
        await self.write(frame(key, key_flag, payload))
        deadline = time.time() + timeout
        while time.time() < deadline:
            try:
                flag, k, _kf, data = await asyncio.wait_for(self.frames.get(), deadline - time.time())
            except asyncio.TimeoutError:
                break
            if k == key:
                return data
        print("  (tidak ada balasan data)")
        return None


async def main():
    if len(sys.argv) > 1:
        address = sys.argv[1]
    else:
        print("Memindai 10 detik...")
        devices = await BleakScanner.discover(timeout=10)
        match = [d for d in devices if d.name and d.name.lower().startswith(NAME_HINT)]
        if not match:
            print("Ring R1 tidak ditemukan. Pastikan RWFit sudah ditutup.")
            return
        address = match[0].address
    print(f"Menyambung ke {address}...")
    async with BleakClient(address, timeout=20) as client:
        ring = Ring(client)
        await client.start_notify(CH_NOTIFY, ring.on_notify)
        await asyncio.sleep(0.5)

        # Handshake sama persis dengan m.A() di SDK.
        await ring.request("SESSION", CREATE, (1).to_bytes(4, "big"))
        tz_quarter = round(datetime.now().astimezone().utcoffset().total_seconds() / 900)
        await ring.request("TIME_ZONE", UPDATE, bytes([tz_quarter & 0xFF, 2]))
        now = datetime.now()
        await ring.request("TIME", UPDATE, bytes([now.year - 2000, now.month, now.day, now.hour, now.minute, now.second]))
        await ring.request("FUNCTION_LIST_V2", READ)
        fw = await ring.request("FIRMWARE_VERSION", READ)
        if fw:
            print(f"  firmware ascii: {fw.decode('ascii', 'replace')!r}")
        power = await ring.request("POWER", READ)
        if power:
            print(f"  baterai: {power[0]}%  tegangan {be(power[1:3])} mV")
        await ring.request("MUSLIM_COUNT_GOAL", READ)

        for name in HISTORY:
            first = await ring.request(name, READ, timeout=5)
            second = await ring.request(name, READ, timeout=5) if first else None
            if first:
                same = "SAMA (READ tidak maju)" if second == first else ("BEDA (READ maju!)" if second else "kedua kosong")
                print(f"  >> {name}: {len(first)} byte, baca ulang: {same}")
                for line in decode(name, first)[:40]:
                    print("     ", line)
        await asyncio.sleep(1)
        await client.stop_notify(CH_NOTIFY)


asyncio.run(main())
