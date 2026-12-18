#!/usr/bin/env python3
"""Read-only Vial protocol probe for the G75 V2 SMK/Vial port on Windows.

Usage: python vial_probe_windows.py [path/to/vial.json]

Finds 3837:3016, selects the raw HID collection (usage page 0xFF60), and runs
the Vial handshake: VIA version, Vial protocol/UID, embedded definition, and
layer count. It does not write to the keyboard.
"""

import json
import lzma
import struct
import sys
import time
from pathlib import Path

import hid

VID = 0x3837
PID = 0x3016
REPORT = 32
USAGE_PAGE_RAW = 0xFF60


def list_devices():
    devices = [
        d for d in hid.enumerate()
        if d.get("vendor_id") == VID and d.get("product_id") == PID
    ]
    for d in devices:
        print(
            "iface={} usage_page={:04x} usage={:04x} product={!r} serial={!r} path={!r}".format(
                d.get("interface_number"), d.get("usage_page", 0), d.get("usage", 0),
                d.get("product_string"), d.get("serial_number"), d.get("path"),
            )
        )
    return devices


class RawHid:
    def __init__(self, path):
        self.dev = hid.device()
        self.dev.open_path(path)
        self.dev.set_nonblocking(1)
        self.drain()

    def drain(self):
        while self.dev.read(64):
            pass

    def xfer(self, *payload, timeout=0.6, attempts=3):
        # Accept multiple byte arguments, e.g. xfer(0xFE, 0x02, page...).
        parts = []
        for item in payload:
            if isinstance(item, int):
                parts.append(item)
            else:
                parts.extend(item)
        packet = bytes(parts).ljust(REPORT, b"\x00")
        last_error = None
        for attempt in range(attempts):
            # Discard anything left from a previous session before sending.
            self.drain()
            # The SMK raw HID path re-arms OUT only from the IN-completion
            # interrupt; back-to-back hidapi writes on Windows can race that.
            time.sleep(0.15 if attempt == 0 else 0.3)
            # Report ID 0 for the unnumbered 32-byte raw HID report.
            self.dev.write(b"\x00" + packet)
            # Give the firmware time to process the request and queue the
            # reply before reading.  An all-FF/all-00 report is a stale
            # endpoint buffer, not a valid Vial response.
            time.sleep(0.1)
            deadline = time.monotonic() + timeout
            while time.monotonic() < deadline:
                data = self.dev.read(64)
                if data:
                    raw = bytes(data)
                    if len(raw) == REPORT + 1 and raw[0] == 0:
                        raw = raw[1:]
                    raw = raw[:REPORT]
                    if raw and all(b in (0x00, 0xFF) for b in raw):
                        time.sleep(0.005)
                        continue
                    time.sleep(0.05)
                    return raw
                time.sleep(0.002)
            last_error = "attempt {} timed out".format(attempt + 1)
        raise TimeoutError("no reply to {} ({})".format(packet[:4].hex(" "), last_error))

    def close(self):
        self.dev.close()


def main():
    raw_path = None
    devices = list_devices()
    for d in devices:
        if d.get("usage_page") == USAGE_PAGE_RAW:
            raw_path = d["path"]
            break
    if raw_path is None:
        print("no raw HID interface (usage page 0xFF60) found", file=sys.stderr)
        return 2

    raw = RawHid(raw_path)
    try:
        r = raw.xfer(0x01)
        via = (r[1] << 8) | r[2]
        print("VIA protocol:", via)
        if via != 9:
            print("unexpected VIA version; raw reply", r.hex(" "))
            return 1

        r = raw.xfer(0xFE, 0x00)
        proto, uid = struct.unpack("<IQ", r[:12])
        vialrgb = r[12]
        print("Vial protocol {} uid {:016x} vialrgb={}".format(proto, uid, vialrgb))
        if proto != 6:
            print("unexpected Vial protocol; raw reply", r.hex(" "))
            return 1

        r = raw.xfer(0xFE, 0x01)
        size = struct.unpack("<I", r[:4])[0]
        print("definition size:", size)
        if not (0 < size < 16384):
            print("unexpected definition size")
            return 1

        blob = b""
        page = 0
        while len(blob) < size:
            blob += raw.xfer(0xFE, 0x02, *struct.pack("<I", page))
            page += 1
        definition = json.loads(lzma.decompress(blob[:size]))
        print(
            "definition: name={!r} matrix={}x{} pages={}".format(
                definition.get("name"),
                definition.get("matrix", {}).get("rows"),
                definition.get("matrix", {}).get("cols"),
                page,
            )
        )
        if len(sys.argv) > 1:
            expected = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
            if definition == expected:
                print("definition matches", sys.argv[1])
            else:
                print("definition DIFFERS from", sys.argv[1])
                return 1

        r = raw.xfer(0x11)
        print("layer count:", r[1])
        if r[1] != 4:
            print("unexpected layer count")
            return 1
    finally:
        raw.close()

    print("Vial probe OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
