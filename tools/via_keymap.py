#!/usr/bin/env python3
"""Read/set a VIA dynamic-keymap entry over the G75 V2 raw HID interface."""

import argparse
import sys

import hid

from vial_probe_windows import RawHid

VID = 0x3837
PID = 0x3016
RAW_USAGE_PAGE = 0xFF60
VIA_GET_KEYCODE = 0x04
VIA_SET_KEYCODE = 0x05


def find_raw_path():
    for d in hid.enumerate():
        if (
            d.get("vendor_id") == VID
            and d.get("product_id") == PID
            and d.get("usage_page") == RAW_USAGE_PAGE
        ):
            return d["path"]
    return None


def get_keycode(raw, layer, row, col):
    r = raw.xfer(VIA_GET_KEYCODE, layer, row, col)
    return (r[4] << 8) | r[5]


def set_keycode(raw, layer, row, col, keycode):
    raw.xfer(VIA_SET_KEYCODE, layer, row, col, (keycode >> 8) & 0xFF, keycode & 0xFF)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("action", choices=("get", "set"))
    ap.add_argument("layer", type=int)
    ap.add_argument("row", type=int)
    ap.add_argument("col", type=int)
    ap.add_argument("keycode", nargs="?", help="e.g. 0x00e6 for KC_RALT")
    args = ap.parse_args()
    path = find_raw_path()
    if path is None:
        print("no G75 V2 raw HID interface", file=sys.stderr)
        return 2
    raw = RawHid(path)
    try:
        before = get_keycode(raw, args.layer, args.row, args.col)
        print("before: 0x%04x" % before)
        if args.action == "set":
            if args.keycode is None:
                print("keycode required for set", file=sys.stderr)
                return 2
            kc = int(args.keycode, 0)
            set_keycode(raw, args.layer, args.row, args.col, kc)
            after = get_keycode(raw, args.layer, args.row, args.col)
            print("after:  0x%04x" % after)
            print("ok" if after == kc else "MISMATCH")
    finally:
        raw.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
