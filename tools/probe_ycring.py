"""Uji baca data dari Smart Ring "R99" (app pendamping "SmartHealth", protokol YCBT/Yucheng).

Perangkat: Smart Ring R99 (chip Dialog DA14531, sensor HR HX3918), nama iklan
"R99 XXXX", manufacturer data diawali 10 78. Sumber protokol: SDK
`com.yucheng.ycbtsdk` yang ikut di app SmartHealth (decompile publik di
github.com/trasbd/SmartHealthRing) + catatan github.com/saksham2001/PulseLoopiOS
(tasks/ycbt-protocol.md). JANGAN jadikan dasar parser produksi sebelum output
skrip ini dicocokkan ke perangkat nyata.

GATT:
    service be940000-7333-be46-b7ae-689e71722bd5
    be940001  write + indicate (perintah & balasan)
    be940003  indicate (stream realtime & data history)
Service Nordic UART (6e400001) dan JieLi (ae00) TIDAK dipakai untuk data kesehatan.

Frame: [grup][cmd][lenLo][lenHi][payload][crcLo][crcHi]; len = panjang TOTAL frame;
CRC-16/CCITT-FALSE atas semua byte sebelumnya (terverifikasi dari balasan nyata 2026-12-03).
Payload 1 byte FB..FF = kode error (FC = tidak didukung, FE = data error).

Skrip ini TIDAK pernah mengirim 05 40..05 4E (itu perintah HAPUS history) dan tidak
menulis profil pengguna (01 03). Satu-satunya tulisan: set jam (01 00), ACK wajib
(05 80 00 / 04 xx 00), dan start/stop ukur HR (03 2f).

Pemakaian:
    python probe_ycring.py                    -> scan, ambil perangkat "R99"
    python probe_ycring.py AA:BB:CC:..        -> connect langsung
    python probe_ycring.py ADDR --no-live     -> lewati ukur HR live
Tutup/force-stop app SmartHealth dulu (cincin hanya melayani satu koneksi).
"""

import asyncio
import sys
from datetime import datetime, timedelta

from bleak import BleakClient, BleakScanner

NAME_HINT = ("r99",)
SERVICE = "be940000-7333-be46-b7ae-689e71722bd5"
CH_CMD = "be940001-7333-be46-b7ae-689e71722bd5"
CH_STREAM = "be940003-7333-be46-b7ae-689e71722bd5"
EPOCH_2000 = datetime(2000, 1, 1)

# query key -> (nama, data key, panjang record; None = variabel)
HISTORY = [
    (0x02, "sport", 0x11, 14),
    (0x04, "sleep", 0x13, None),
    (0x06, "heart", 0x15, 6),
    (0x08, "blood", 0x17, 8),
    (0x09, "all", 0x18, 20),
    (0x1A, "spo2", 0x22, 6),
    (0x1E, "temp", 0x26, 7),
    (0x33, "body", 0x34, 28),
]


def crc16(data: bytes) -> int:
    crc = 0xFFFF
    for b in data:
        crc ^= b << 8
        for _ in range(8):
            crc = ((crc << 1) ^ 0x1021) & 0xFFFF if crc & 0x8000 else (crc << 1) & 0xFFFF
    return crc


def frame(group: int, cmd: int, payload: bytes = b"") -> bytes:
    n = len(payload) + 6
    body = bytes([group, cmd, n & 0xFF, n >> 8]) + payload
    c = crc16(body)
    return body + bytes([c & 0xFF, c >> 8])


def ts(b: bytes, off: int) -> str:
    sec = int.from_bytes(b[off:off + 4], "little")
    return (EPOCH_2000 + timedelta(seconds=sec)).strftime("%Y-%m-%d %H:%M:%S")


class Ring:
    def __init__(self, client: BleakClient, log):
        self.c = client
        self.log = log
        self.buf = bytearray()
        self.q: asyncio.Queue = asyncio.Queue()

    def on_data(self, name):
        def h(_ch, data: bytearray):
            self.log(f"<- {name} {bytes(data).hex(' ')}")
            self.buf += data
            while len(self.buf) >= 4:
                n = self.buf[2] | (self.buf[3] << 8)
                if n < 6 or n > 4096:
                    self.log(f"!! panjang aneh {n}, buang buffer")
                    self.buf.clear()
                    return
                if len(self.buf) < n:
                    return
                f = bytes(self.buf[:n])
                del self.buf[:n]
                ok = crc16(f[:-2]) == int.from_bytes(f[-2:], "little")
                if not ok:
                    self.log(f"!! CRC salah pada frame {f.hex(' ')}")
                g, k, p = f[0], f[1], f[4:-2]
                if g == 0x04 and not (len(p) == 1 and p[0] >= 0xFB):
                    asyncio.get_event_loop().create_task(self.send(0x04, k, b"\x00", quiet=True))
                self.q.put_nowait((g, k, p))
        return h

    async def send(self, g, k, payload=b"", quiet=False):
        f = frame(g, k, payload)
        if not quiet:
            self.log(f"-> {f.hex(' ')}")
        await self.c.write_gatt_char(CH_CMD, f, response=True)

    async def wait(self, g, k, timeout=5.0):
        end = asyncio.get_event_loop().time() + timeout
        while True:
            left = end - asyncio.get_event_loop().time()
            if left <= 0:
                return None
            try:
                fg, fk, p = await asyncio.wait_for(self.q.get(), left)
            except asyncio.TimeoutError:
                return None
            if (fg, fk) == (g, k):
                return p
            if fg == 0x06:
                self.log(f"   (realtime 06 {fk:02x}: {p.hex(' ')})")

    async def request(self, g, k, payload=b"", timeout=5.0):
        await self.send(g, k, payload)
        return await self.wait(g, k, timeout)

    async def history(self, key, name, data_key):
        await self.send(0x05, key)
        hdr = await self.wait(0x05, key, 8)
        if hdr is None:
            self.log(f"   [{name}] tidak ada balasan")
            return None
        if len(hdr) == 1:
            self.log(f"   [{name}] error {hdr[0]:02x}")
            return None
        if len(hdr) <= 9:
            self.log(f"   [{name}] kosong ({hdr.hex(' ')})")
            return b""
        count = int.from_bytes(hdr[0:2], "little")
        pkts = int.from_bytes(hdr[2:6], "little")
        total = int.from_bytes(hdr[6:10], "little")
        self.log(f"   [{name}] {count} record, {pkts} paket, {total} byte")
        data = bytearray()
        end = asyncio.get_event_loop().time() + 30
        while True:
            left = end - asyncio.get_event_loop().time()
            try:
                g, k, p = await asyncio.wait_for(self.q.get(), max(left, 0.1))
            except asyncio.TimeoutError:
                self.log(f"   [{name}] timeout, dapat {len(data)} byte")
                return bytes(data)
            if g == 0x05 and k == data_key:
                data += p
            elif g == 0x05 and k == 0x80:
                tcrc = int.from_bytes(p[4:6], "little") if len(p) >= 6 else None
                ok = tcrc == crc16(bytes(data))
                self.log(f"   [{name}] terminal {p.hex(' ')}; crc data {'OK' if ok else 'BEDA'}")
                await self.send(0x05, 0x80, b"\x00" if ok else b"\x04")
                return bytes(data)
            else:
                self.log(f"   (lain {g:02x} {k:02x}: {p.hex(' ')})")


def decode(name, data: bytes, log):
    if name == "sport":
        for i in range(0, len(data) - 13, 14):
            r = data[i:i + 14]
            log(f"   sport {ts(r,0)} -> {ts(r,4)} steps={int.from_bytes(r[8:10],'little')} "
                f"dist={int.from_bytes(r[10:12],'little')} kcal={int.from_bytes(r[12:14],'little')}")
    elif name == "heart":
        for i in range(0, len(data) - 5, 6):
            r = data[i:i + 6]
            log(f"   hr {ts(r,0)} mode={r[4]} bpm={r[5]}")
    elif name == "spo2":
        for i in range(0, len(data) - 5, 6):
            r = data[i:i + 6]
            log(f"   spo2 {ts(r,0)} type={r[4]} {r[5]}%")
    elif name == "blood":
        for i in range(0, len(data) - 7, 8):
            r = data[i:i + 8]
            log(f"   bp {ts(r,0)} infl={r[4]} {r[5]}/{r[6]} hr={r[7]}")
    elif name == "temp":
        for i in range(0, len(data) - 6, 7):
            r = data[i:i + 7]
            log(f"   temp {ts(r,0)} type={r[4]} {r[5]}.{r[6]}")
    elif name == "all":
        for i in range(0, len(data) - 19, 20):
            r = data[i:i + 20]
            log(f"   all {ts(r,0)} steps={int.from_bytes(r[4:6],'little')} hr={r[6]} bp={r[7]}/{r[8]} "
                f"spo2={r[9]} resp={r[10]} hrv={r[11]} temp={r[13]}.{r[14]} raw={r.hex()}")
    elif name == "sleep":
        i = 0
        while i + 20 <= len(data):
            ln = int.from_bytes(data[i + 2:i + 4], "little")
            log(f"   sleep sesi {ts(data,i+4)} -> {ts(data,i+8)} len={ln} hdr={data[i:i+20].hex(' ')}")
            if ln < 20:
                break
            j = i + 20
            while j + 8 <= min(i + ln, len(data)):
                s = data[j:j + 8]
                dur = int.from_bytes(s[5:8], "little")
                log(f"     seg tag={s[0]:02x} stage={s[0]&0x0f} {ts(s,1)} {dur}s")
                j += 8
            i += ln
    elif name == "body":
        for i in range(0, len(data) - 27, 28):
            r = data[i:i + 28]
            log(f"   body {ts(r,0)} hrv={r[6]}.{r[7]} stress={r[8]}.{r[9]} raw={r.hex()}")


async def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    live = "--no-live" not in sys.argv
    lines = []

    def log(s):
        print(s, flush=True)
        lines.append(s)

    addr = args[0] if args else None
    if not addr:
        devs = await BleakScanner.discover(timeout=10, return_adv=True)
        for a, (d, adv) in devs.items():
            if adv.local_name and any(h in adv.local_name.lower() for h in NAME_HINT):
                log(f"ditemukan {adv.local_name} {a} rssi {adv.rssi}")
                addr = a
                break
        if not addr:
            log("cincin tidak ditemukan")
            return

    async with BleakClient(addr, timeout=20) as c:
        r = Ring(c, log)
        await c.start_notify(CH_CMD, r.on_data("cmd"))
        await c.start_notify(CH_STREAM, r.on_data("stream"))
        await asyncio.sleep(1)

        p = await r.request(0x02, 0x00, b"\x47\x43")
        if p and len(p) >= 8:
            log(f"== deviceInfo id={p[0]|p[1]<<8} fw={p[3]}.{p[2]:02d} battState={p[4]} batt={p[5]}% "
                f"bind={p[6]} sync={p[7]} len={len(p)}")
        p = await r.request(0x02, 0x01, b"\x47\x46")
        log(f"== supportFunction {p.hex(' ') if p else None}")
        p = await r.request(0x02, 0x07, b"\x43\x46")
        if p and len(p) >= 42:
            log(f"== userConfig stepTarget={int.from_bytes(p[0:3],'little')} h={p[11]} w={p[12]} sex={p[13]} "
                f"age={p[14]} hrMonitorType={p[40]} hrInterval={p[41]} len={len(p)}")
        else:
            log(f"== userConfig {p.hex(' ') if p else None}")

        now = datetime.now()
        tp = bytes([now.year & 0xFF, now.year >> 8, now.month, now.day, now.hour, now.minute,
                    now.second, now.weekday()])
        p = await r.request(0x01, 0x00, tp)
        log(f"== setTime {now:%Y-%m-%d %H:%M:%S} -> {p.hex(' ') if p is not None else None}")

        for key, name, dkey, _ in HISTORY:
            data = await r.history(key, name, dkey)
            if data:
                decode(name, data, log)

        if live:
            log("== live HR 30 detik (pakai cincinnya)")
            p = await r.request(0x03, 0x2F, b"\x01\x00")
            log(f"   start -> {p.hex(' ') if p is not None else None}")
            end = asyncio.get_event_loop().time() + 30
            while asyncio.get_event_loop().time() < end:
                try:
                    g, k, p = await asyncio.wait_for(r.q.get(), 1)
                    log(f"   {g:02x} {k:02x}: {p.hex(' ')}")
                except asyncio.TimeoutError:
                    pass
            p = await r.request(0x03, 0x2F, b"\x00\x00")
            log(f"   stop -> {p.hex(' ') if p is not None else None}")

    out = f"probe_ycring_{datetime.now():%Y%m%d_%H%M%S}.log"
    with open(out, "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines))
    print(f"log disimpan: {out}")


if __name__ == "__main__":
    asyncio.run(main())
