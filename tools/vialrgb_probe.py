#!/usr/bin/env python3
"""Read/set the SMK/VialRGB lighting state on the G75 V2 over raw HID."""

import argparse
import sys

import hid

from vial_probe_windows import RawHid

VID = 0x3837
PID = 0x3016
RAW_USAGE_PAGE = 0xFF60

VIA_CUSTOM_GET = 0x08
VIA_CUSTOM_SET = 0x07
VIALRGB_GET_INFO = 0x40
VIALRGB_GET_MODE = 0x41
VIALRGB_GET_SUPPORTED = 0x42
VIALRGB_SET_MODE = 0x41


def find_raw_path():
    for d in hid.enumerate():
        if (
            d.get("vendor_id") == VID
            and d.get("product_id") == PID
            and d.get("usage_page") == RAW_USAGE_PAGE
        ):
            return d["path"]
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--solid", nargs=3, type=int, metavar=("HUE", "SAT", "VAL"),
                    help="set VialRGB solid color (id 2), HSV 0..255")
    ap.add_argument("--set-effect", nargs=5, type=int, metavar=("ID", "SPEED", "HUE", "SAT", "VAL"),
                    help="set an arbitrary VialRGB effect and HSV state")
    args = ap.parse_args()
    path = find_raw_path()
    if path is None:
        print("no G75 V2 raw HID interface", file=sys.stderr)
        return 2
    raw = RawHid(path)
    try:
        version = raw.xfer(0x01)
        print("VIA protocol:", ((version[1] << 8) | version[2]))
        info = raw.xfer(VIA_CUSTOM_GET, VIALRGB_GET_INFO)
        print("VialRGB info: version={} flags={} max_brightness={} raw={}".format(
            info[2], info[3], info[4], info[:8].hex(" ")))
        ids = []
        threshold = 0
        for _ in range(8):
            supported = raw.xfer(VIA_CUSTOM_GET, VIALRGB_GET_SUPPORTED,
                                 threshold & 0xFF, (threshold >> 8) & 0xFF)
            page = []
            for i in range(2, 32, 2):
                eid = supported[i] | (supported[i + 1] << 8)
                if eid == 0xFFFF:
                    break
                if eid > threshold:
                    page.append(eid)
            ids.extend(page)
            if len(page) < 15 or not page:
                break
            threshold = page[-1]
        print("supported VialRGB effect ids:", ids)
        mode = raw.xfer(VIA_CUSTOM_GET, VIALRGB_GET_MODE)
        print("mode: id={} speed={} hue={} sat={} brightness={}".format(
            mode[2] | (mode[3] << 8), mode[4], mode[5], mode[6], mode[7]))
        if args.solid:
            hue, sat, val = args.solid
            # SET_MODE: effect id u16 LE, speed, hue, sat, brightness.
            raw.xfer(VIA_CUSTOM_SET, VIALRGB_SET_MODE, 0x02, 0x00, 0x00,
                     hue & 0xFF, sat & 0xFF, val & 0xFF)
            mode = raw.xfer(VIA_CUSTOM_GET, VIALRGB_GET_MODE)
            print("after solid: id={} speed={} hue={} sat={} brightness={}".format(
                mode[2] | (mode[3] << 8), mode[4], mode[5], mode[6], mode[7]))
        if args.set_effect:
            eid, speed, hue, sat, val = args.set_effect
            raw.xfer(VIA_CUSTOM_SET, VIALRGB_SET_MODE, eid & 0xFF, (eid >> 8) & 0xFF,
                     speed & 0xFF, hue & 0xFF, sat & 0xFF, val & 0xFF)
            mode = raw.xfer(VIA_CUSTOM_GET, VIALRGB_GET_MODE)
            print("after effect {}: id={} speed={} hue={} sat={} brightness={}".format(
                eid, mode[2] | (mode[3] << 8), mode[4], mode[5], mode[6], mode[7]))
    finally:
        raw.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
