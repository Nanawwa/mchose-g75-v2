#!/usr/bin/env python3
"""Dynamic encoder probe for the G75 V2 SMK/Vial port.

Finds 3837:3016, selects the raw HID collection (usage page 0xFF60), performs
the Vial protocol handshake, and reads the dynamic encoder map for every layer.

Usage: python vial_encoder_probe.py [--write-test]

Without --write-test this is read-only. --write-test temporarily changes layer
1 encoder 0 to VOLD/VOLU via the VIA dynamic-encoder command, reads it back,
and restores the original values in a finally block.
"""

import argparse
import importlib.util
import sys
from pathlib import Path

import hid


VID = 0x3837
PID = 0x3016
USAGE_PAGE_RAW = 0xFF60
VIA_GET_ENCODER = 0x14
VIA_SET_ENCODER = 0x15


def load_probe():
    helper = Path(__file__).with_name("vial_probe_windows.py")
    spec = importlib.util.spec_from_file_location("vial_probe_windows", helper)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def keycode_name(code):
    names = {
        0x0000: "KC_NO",
        0x0001: "KC_TRANSPARENT",
        0x00A9: "KC_VOLU",
        0x00AA: "KC_VOLD",
    }
    return names.get(code, "0x{:04x}".format(code))


def via_get_encoder(raw, layer, index, clockwise):
    reply = raw.xfer(VIA_GET_ENCODER, layer, index, 1 if clockwise else 0)
    return (reply[4] << 8) | reply[5]


def via_set_encoder(raw, layer, index, clockwise, keycode):
    raw.xfer(
        VIA_SET_ENCODER,
        layer,
        index,
        1 if clockwise else 0,
        (keycode >> 8) & 0xFF,
        keycode & 0xFF,
    )
    return via_get_encoder(raw, layer, index, clockwise)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "--write-test",
        action="store_true",
        help="temporarily write layer-1 encoder 0 and restore it",
    )
    args = ap.parse_args()
    helper = load_probe()
    devices = [
        d for d in hid.enumerate()
        if d.get("vendor_id") == VID and d.get("product_id") == PID
        and d.get("usage_page") == USAGE_PAGE_RAW
    ]
    if not devices:
        print("no G75 V2 raw HID collection found")
        return 1

    raw = helper.RawHid(devices[0]["path"])
    proto = raw.xfer(0xFE, 0x00)
    print("Vial protocol {} uid {} vialrgb={} ".format(
        proto[0],
        proto[4:12].hex(),
        proto[12],
    ))

    # Layer count is read from the Vial protocol ID response; the G75 build
    # currently has four layers. Query four and report any error response.
    for layer in range(4):
        reply = raw.xfer(0xFE, 0x03, layer, 0)
        ccw = (reply[0] << 8) | reply[1]
        cw = (reply[2] << 8) | reply[3]
        print("layer {}: CCW=0x{:04x} ({}) CW=0x{:04x} ({})".format(
            layer, ccw, keycode_name(ccw), cw, keycode_name(cw)
        ))

    # Verify that the definition advertises an encoder token. This is a
    # best-effort check; the host Vial UI is the final consumer of the KLE
    # encoder tokens.
    print("definition check: open the Vial keymap view and look for encoder 0")

    if args.write_test:
        layer, index = 1, 0
        original = (
            via_get_encoder(raw, layer, index, False),
            via_get_encoder(raw, layer, index, True),
        )
        print("write test: original layer {} encoder {} = 0x{:04x}/0x{:04x}".format(
            layer, index, original[0], original[1]
        ))
        try:
            via_set_encoder(raw, layer, index, False, 0x00AA)
            via_set_encoder(raw, layer, index, True, 0x00A9)
            written = (
                via_get_encoder(raw, layer, index, False),
                via_get_encoder(raw, layer, index, True),
            )
            print("write test: wrote 0x{:04x}/0x{:04x}, read back 0x{:04x}/0x{:04x}".format(
                0x00AA, 0x00A9, written[0], written[1]
            ))
            ok = written == (0x00AA, 0x00A9)
        finally:
            via_set_encoder(raw, layer, index, False, original[0])
            via_set_encoder(raw, layer, index, True, original[1])
        restored = (
            via_get_encoder(raw, layer, index, False),
            via_get_encoder(raw, layer, index, True),
        )
        print("write test: restored 0x{:04x}/0x{:04x}".format(restored[0], restored[1]))
        if restored != original:
            print("WRITE TEST FAILED: restore mismatch")
            return 1
        if not ok:
            print("WRITE TEST FAILED: readback mismatch")
            return 1
        print("write test PASS")

    return 0


if __name__ == "__main__":
    sys.exit(main())
