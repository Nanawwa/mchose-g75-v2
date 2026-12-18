#!/usr/bin/env python3
"""Flash the G75 V2 application while preserving its persistent tail.

The SMK application occupies 0x0000-0xEFFF:
  0x0000-0xE3FF  firmware code
  0xE400-0xEBFF  dynamic keymap (4 x 512 B)
  0xEC00-0xEFFF  settings / configuration and marker area

sinowisp writes firmware_size=61440 bytes by default, so a normal firmware
update erases and zero-fills the keymap/settings tail as well. This script:
  1. reads the current 61440-byte application region,
  2. parses the new Intel HEX image,
  3. restores bytes 0xE400-0xEFFF from the readback,
  4. writes the merged 61440-byte image.

The pre-flash region is kept in backups/ by default. Do not use this when the
new code itself extends into 0xE400 or later.
"""

import argparse
import datetime as dt
import shutil
import subprocess
import sys
from pathlib import Path

CASE = Path(__file__).resolve().parent.parent
DEFAULT_HEX = CASE / "g75v2-rgb-sleep-rf.hex"
APP_SIZE = 61440
TAIL_START = 0xE400


def run(cmd):
    print("+", " ".join(str(x) for x in cmd))
    subprocess.run([str(x) for x in cmd], check=True)


def parse_ihex(path, image):
    """Fill image from an Intel HEX file; return the highest written address."""
    highest = 0
    base = 0
    for raw_line in Path(path).read_text(encoding="ascii", errors="strict").splitlines():
        line = raw_line.strip()
        if not line.startswith(":"):
            continue
        raw = bytes.fromhex(line[1:])
        count = raw[0]
        addr = (raw[1] << 8) | raw[2]
        rec = raw[3]
        payload = raw[4 : 4 + count]
        if len(payload) != count:
            raise ValueError("short Intel HEX record")
        if rec == 0x00:
            off = base + addr
            if off + count > APP_SIZE:
                raise ValueError(f"HEX data outside application region: 0x{off + count:04X}")
            image[off : off + count] = payload
            highest = max(highest, off + count)
        elif rec == 0x02:
            base = ((payload[0] << 8) | payload[1]) << 4
        elif rec == 0x04:
            base = ((payload[0] << 8) | payload[1]) << 16
        elif rec == 0x01:
            break
    return highest


def sinowisp_common(args, section=None):
    cmd = [
        args.sinowisp,
        "read" if section else "write",
        "--format", "bin",
        "--device", args.device,
        "--platform", args.platform,
        "--vendor_id", "0x3837",
        "--product_id", "0x3016",
        "--firmware_size", str(APP_SIZE),
        "--bootloader_size", "4096",
        "--page_size", "2048",
        "--isp_iface_num", "1",
        "--isp_report_id", "5",
        "--reboot", "true",
    ]
    if section:
        cmd += ["--section", section]
    return cmd


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--hex", default=str(DEFAULT_HEX), help="new application Intel HEX")
    ap.add_argument("--sinowisp", help="path to sinowisp (or a command on PATH)")
    ap.add_argument("--backup-dir", default=str(CASE / "backups"))
    ap.add_argument("--device", default="aula-f75")
    ap.add_argument("--platform", default="sh68f90")
    ap.add_argument("--no-write", action="store_true", help="only read the backup and build merged image")
    args = ap.parse_args()

    if args.sinowisp:
        resolved = Path(args.sinowisp).expanduser()
        if resolved.is_file():
            args.sinowisp = str(resolved.resolve())
        else:
            found = shutil.which(args.sinowisp)
            if not found:
                raise SystemExit(f"sinowisp not found: {args.sinowisp}")
            args.sinowisp = found
    else:
        args.sinowisp = shutil.which("sinowisp")
        if not args.sinowisp:
            raise SystemExit("sinowisp not found. Install it or pass --sinowisp /path/to/sinowisp.")

    hex_path = Path(args.hex).resolve()
    if not hex_path.is_file():
        raise SystemExit(f"HEX not found: {hex_path}")
    backup_dir = Path(args.backup_dir)
    backup_dir.mkdir(parents=True, exist_ok=True)
    stamp = dt.datetime.now().strftime("%Y%m%d-%H%M%S")
    backup = backup_dir / f"g75v2-app-before-flash-{stamp}.bin"
    merged = backup_dir / f"g75v2-app-merged-{stamp}.bin"

    # The read is done while the app enters the vendor ISP bootloader. It is a
    # full 61,440-byte application-region snapshot, including the NVM tail.
    run(sinowisp_common(args, section="firmware") + [backup])
    old = backup.read_bytes()
    if len(old) != APP_SIZE:
        raise SystemExit(f"unexpected readback size: {len(old)} (want {APP_SIZE})")

    new = bytearray(APP_SIZE)
    highest = parse_ihex(hex_path, new)
    if highest > TAIL_START:
        raise SystemExit(
            f"new image reaches 0x{highest:04X}, past persistent tail at 0x{TAIL_START:04X}; refusing to preserve"
        )
    print(f"backup={backup}")
    print(f"new code ends at 0x{highest:04X}; preserving 0x{TAIL_START:04X}-0x{APP_SIZE:04X}")
    new[TAIL_START:APP_SIZE] = old[TAIL_START:APP_SIZE]
    merged.write_bytes(new)
    print(f"merged={merged}")

    if args.no_write:
        print("--no-write: backup and merged image written, device untouched")
        return 0

    cmd = sinowisp_common(args) + ["--force", merged]
    run(cmd)
    print("flash complete; persistent keymap/settings tail was restored from backup")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except subprocess.CalledProcessError as exc:
        print(f"command failed ({exc.returncode}); device may still be in ISP mode", file=sys.stderr)
        raise SystemExit(exc.returncode)
