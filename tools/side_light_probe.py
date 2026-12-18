#!/usr/bin/env python3
"""Read/write the G75 V2 side-light state through vendor VialRGB 0x50/0x51."""

import argparse
import sys

import hid

from vial_probe_windows import RawHid

VID = 0x3837
PID = 0x3016
RAW_USAGE_PAGE = 0xFF60
VIA_CUSTOM_GET = 0x08
VIA_CUSTOM_SET = 0x07
VIALRGB_GET_SIDE = 0x50
VIALRGB_SET_SIDE = 0x51


def find_raw_path():
    for d in hid.enumerate():
        if (
            d.get("vendor_id") == VID
            and d.get("product_id") == PID
            and d.get("usage_page") == RAW_USAGE_PAGE
        ):
            return d["path"]
    return None


def read_side(raw):
    r = raw.xfer(VIA_CUSTOM_GET, VIALRGB_GET_SIDE)
    if r[0] != VIA_CUSTOM_GET or r[1] != VIALRGB_GET_SIDE:
        raise RuntimeError(f"side-light GET failed: {r[:8].hex(' ')}")
    return tuple(r[2:6])


def set_side(raw, mode, brightness, speed, color):
    r = raw.xfer(
        VIA_CUSTOM_SET,
        VIALRGB_SET_SIDE,
        mode & 0xFF,
        brightness & 0xFF,
        speed & 0xFF,
        color & 0xFF,
    )
    if r[0] != VIA_CUSTOM_SET or r[1] != VIALRGB_SET_SIDE:
        raise RuntimeError(f"side-light SET failed: {r[:8].hex(' ')}")
    return read_side(raw)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "--set",
        nargs=4,
        type=int,
        metavar=("MODE", "BRIGHTNESS", "SPEED", "COLOR"),
        help="write mode 0..4, brightness 0..9, speed 0..4, color 0..6",
    )
    args = ap.parse_args()
    path = find_raw_path()
    if path is None:
        print("no G75 V2 raw HID interface", file=sys.stderr)
        return 2
    raw = RawHid(path)
    try:
        before = read_side(raw)
        print("side: mode={} brightness={} speed={} color={}".format(*before))
        if args.set:
            after = set_side(raw, *args.set)
            print("after: mode={} brightness={} speed={} color={}".format(*after))
    finally:
        raw.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
