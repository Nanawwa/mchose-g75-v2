"""Probe the G75 V2 2.4G receiver Vial bridge.

The receiver exposes MCHOSE vendor HID collection 0xFF02 (report id 0x13,
20-byte host reports). This probe sends one 32-byte VIA request as three
14-byte write chunks (opcode 0x02) and reads the 32-byte reply back as three
requested chunks (opcode 0x42).

Usage:
    python rf_vial_probe.py
    python rf_vial_probe.py --via-version
    python rf_vial_probe.py --vial-version
    python rf_vial_probe.py --raw 13-4a-01-00-00

Requires the keyboard in 2.4G mode (USB cable unplugged) with the current
RF-bridge firmware flashed.
"""

import argparse
import time

import hid

VID = 0x41E4
PID = 0x2001
USAGE_PAGE = 0xFF02
REPORT_ID = 0x13
HOST_REPORT = 20


def find_receiver():
    for d in hid.enumerate():
        if d.get("vendor_id") == VID and d.get("product_id") == PID and d.get("usage_page") == USAGE_PAGE:
            return d
    return None


def host_report(opcode, count, seq, length, payload=b""):
    buf = bytearray(HOST_REPORT)
    buf[0] = REPORT_ID
    buf[1] = opcode
    buf[2] = count
    buf[3] = seq
    buf[4] = length
    buf[5 : 5 + len(payload)] = payload[:14]
    buf[19] = sum(buf[:19]) & 0xFF
    return bytes(buf)


def vial_packet(*parts):
    out = bytearray(32)
    pos = 0
    for part in parts:
        if isinstance(part, int):
            part = bytes([part])
        out[pos : pos + len(part)] = part
        pos += len(part)
    return bytes(out)


class Receiver:
    def __init__(self, path):
        self.dev = hid.device()
        self.dev.open_path(path)
        self.dev.set_nonblocking(1)

    def close(self):
        try:
            self.dev.close()
        except Exception:
            pass

    def drain(self):
        while self.dev.read(64):
            pass

    def write_frame(self, frame):
        # hidapi expects the report id as byte 0 for a numbered report.
        n = self.dev.write(frame)
        if n < 0:
            raise OSError("HID write failed")
        return n

    def read_report(self, timeout=0.6):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            data = self.dev.read(64)
            if data:
                raw = bytes(data)
                # Windows may return the 20-byte report with its id, or a
                # 64-byte buffer padded with zeros; figure out which.
                if raw and raw[0] == REPORT_ID and len(raw) >= HOST_REPORT:
                    return raw[:HOST_REPORT]
                if raw and len(raw) >= HOST_REPORT - 1 and raw[0] not in (0xFF,):
                    # Some hidapi builds strip the report id on read.
                    cand = bytes([REPORT_ID]) + raw[: HOST_REPORT - 1]
                    if cand[0] == REPORT_ID:
                        return cand
            time.sleep(0.005)
        return None

    def wait_for(self, opcode, seq=None, timeout=0.8):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            rep = self.read_report(timeout=max(0.01, deadline - time.monotonic()))
            if not rep:
                break
            if rep[0] != REPORT_ID:
                continue
            if rep[1] == opcode and (seq is None or rep[3] == seq):
                return rep
        return None


def send_chunks(rx, message):
    """Write one 32-byte Vial message and wait for each chunk echo."""
    assert len(message) == 32
    for seq in range(3):
        payload = message[seq * 14 : seq * 14 + 14]
        if len(payload) < 14:
            payload += bytes(14 - len(payload))
        frame = host_report(0x02, 3, seq, 14, payload)
        for attempt in range(4):
            rx.write_frame(frame)
            ack = rx.wait_for(0x02, seq, timeout=0.6)
            if ack:
                break
            print(f"  write chunk {seq}: no echo (attempt {attempt + 1})")
        else:
            return False
        if ack[5:19] != payload[:14]:
            print(f"  write chunk {seq}: echo payload mismatch: {ack.hex(' ')}")
            return False
    return True


def read_response(rx):
    print("  reading via opcode 0x42")
    out = bytearray()
    for seq in range(3):
        frame = host_report(0x42, 3, seq, 14, bytes(14))
        rep = None
        for attempt in range(5):
            rx.write_frame(frame)
            rep = rx.wait_for(0x42, seq, timeout=0.8)
            if rep:
                break
            print(f"  read chunk {seq}: no reply (attempt {attempt + 1})")
        if not rep:
            return None
        print(f"  read chunk {seq}: {rep.hex(' ')}")
        out += rep[5:19]
    return bytes(out[:32])


def run_vial(rx, label, message):
    print(f"== {label} ==")
    print("request :", message.hex(" "))
    if not send_chunks(rx, message):
        print("write side failed")
        return None
    reply = read_response(rx)
    if reply is None:
        print("read side failed")
        return None
    print("reply   :", reply.hex(" "))
    return reply


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--via-version", action="store_true", help="VIA GET_PROTOCOL_VERSION (cmd 0x01)")
    ap.add_argument("--vial-version", action="store_true", help="Vial cmd 0xFE 0x00")
    ap.add_argument("--raw", help="send a raw 20-byte host report (hex, dash or space separated)")
    ap.add_argument("--wait", type=float, default=0.0, help="wait for receiver to appear")
    args = ap.parse_args()

    deadline = time.monotonic() + args.wait
    dev = find_receiver()
    while dev is None and time.monotonic() < deadline:
        time.sleep(0.5)
        dev = find_receiver()
    if dev is None:
        print("receiver 41E4:2001 0xFF02 not found")
        return 2

    rx = Receiver(dev["path"])
    try:
        rx.drain()
        if args.raw:
            raw = bytes.fromhex(args.raw.replace("-", " ").replace(":", " ").replace(",", " "))
            if len(raw) != 20:
                raise SystemExit("--raw expects exactly 20 bytes")
            print("send raw:", raw.hex(" "))
            rx.write_frame(raw)
            rep = rx.read_report(1.2)
            print("reply:", rep.hex(" ") if rep else "none")
            return 0 if rep else 1
        if args.vial_version:
            msg = vial_packet(0xFE, 0x00)
            reply = run_vial(rx, "Vial protocol version / UID", msg)
        else:
            # Default: VIA protocol version is the smallest reliable handshake.
            msg = vial_packet(0x01)
            reply = run_vial(rx, "VIA protocol version", msg)
        if not reply:
            return 1
        return 0
    finally:
        rx.close()


if __name__ == "__main__":
    raise SystemExit(main())
