#!/usr/bin/env python3
"""G75 V2 (BY Tech 3837:3016) native onboard lighting control.

This tool talks to the stock BY HID configuration interface (Report ID 6)
directly. It does not stream LED frames: it edits the keyboard's own
performance/color config blocks so the selected effect runs on the MCU.

The G75 V2-specific performance parser (M HUB v3.22.x) is laid out as:

    raw[0]      report id (0x06)
    raw[1]      command (0x84 for getPerformance)
    raw[2:136]  134-byte config block
        raw[17] lightType
        raw[18] lightMode
        raw[66]/67  brightness1, (speed1<<4 | multiColor1)
        raw[68]/69  brightness2, ...
        ...
        raw[80]/81  brightness8, ...
        raw[84]/85  brightness10, ...
        raw[86]/87  brightness11, ...
        raw[88]/89  brightness12, ...
        raw[90]/91  brightness13, ...
        raw[92]/93  brightness15, ...
        raw[96]/97  brightness16, ...
        raw[98]/99  brightness17, ...

The color parser (getLightColor 0x8A / setLightColor 0x0A) is the generic
BY layout because the G75_V2 device module does not override it.  It carries
one 3-byte RGB value for modes 1-5, 7, 8 and 10-13.

The hidden internal effect slot 9 is not exposed by M HUB.  With the custom
firmware patch in firmware_custom/, setting lightMode=9 selects the new
"按键光柱" (key beam) effect.
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
import time
from datetime import datetime
from pathlib import Path
from typing import Any, Optional

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

from g75_light import FEATURE_PAYLOAD_LEN, REPORT_ID, G75Device  # noqa: E402

BACKUP_ROOT = HERE / "native_backup"

# ---------------------------------------------------------------------------
# BY native modes (M HUB "G75V2_1K" lightSetting page)
# ---------------------------------------------------------------------------
MODE_NAMES = {
    0: "关闭",
    1: "常亮模式",
    2: "呼吸模式",
    3: "梦幻彩虹",
    4: "一触即发",
    5: "雨中漫步",
    6: "彩虹轮盘",
    7: "涟漪扩散",
    8: "繁星点点",
    9: "按键光柱 (自研固件)",
    10: "川流不息",
    11: "随波逐流",
    12: "如影随形",
    13: "正弦光波",
    15: "旋转风车",
    16: "七彩瀑布",
    17: "花开富贵",
    21: "自定义",
}

# raw response offsets for (brightness byte, speed/multiColor nibble byte)
MODE_PARAMS = {
    1: (66, 67),
    2: (68, 69),
    3: (70, 71),
    4: (72, 73),
    5: (74, 75),
    6: (76, 77),
    7: (78, 79),
    8: (80, 81),
    10: (84, 85),
    11: (86, 87),
    12: (88, 89),
    13: (90, 91),
    15: (92, 93),
    16: (96, 97),
    17: (98, 99),
}

# raw getLightColor offsets of the 3-byte RGB value for each mode
MODE_COLOR_OFFSETS = {
    1: 29,
    2: 50,
    3: 71,
    4: 92,
    5: 113,
    7: 155,
    8: 176,
    10: 218,
    11: 239,
    12: 260,
    13: 281,
}

# Which controls M HUB exposes for each mode (UI flags, main.pretty.js).
BRIGHTNESS_MODES = {1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 16}
SPEED_MODES = {2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 16}
COLOR_MODES = {1, 2, 4, 5, 7, 8, 10, 11, 12, 13}
MULTI_COLOR_MODES = COLOR_MODES

# Community CZ/GLW effect id -> nearest G75 V2 BY native mode.
# The CZ community JSON uses effect ids 0..22 (the same ids as our host-side
# LightEngine): 0 custom, 1 rainbow, 2 linear gradient, 3 constant, ...
# The mapping is intentionally approximate: BY firmware has 15 onboard
# algorithms, not the 23 CZ/G87 ones. These are the closest visible effects.
CZ_TO_BY = {
    0: 21,   # 自定义
    1: 3,    # 七彩循环 -> 梦幻彩虹
    2: 3,    # 线性渐变 -> 梦幻彩虹
    3: 1,    # 常亮
    4: 2,    # 呼吸
    5: 8,    # 迪斯科 -> 繁星点点
    6: 13,   # 横向波浪 -> 正弦光波
    7: 11,   # 纵向波浪 -> 随波逐流
    8: 7,    # 中心扩散 -> 涟漪扩散
    9: 8,    # 星光闪烁 -> 繁星点点
    10: 15,  # 中心回旋 -> 旋转风车
    11: 16,  # 底部升降 -> 七彩瀑布
    12: 13,  # 往复回弹 -> 正弦光波
    13: 4,   # 按键涟漪 -> 一触即发
    14: 7,   # 常亮涟漪 -> 涟漪扩散
    15: 12,  # 按键残影 -> 如影随形
    16: 8,   # 按键烟花 -> 繁星点点
    17: 4,   # 按键光柱 -> 一触即发（刷了自研固件可用 --custom-fw 映射到 9）
    18: 10,  # 斜向流光 -> 川流不息
    19: 5,   # 激光雨 -> 雨中漫步
    20: 8,   # 光点闪烁 -> 繁星点点
    21: 8,   # 烟花 -> 繁星点点
    22: 13,  # 三角回弹 -> 正弦光波
}

# With the custom mode-9 firmware flashed, CZ "按键光柱" maps to the real
# onboard key-beam implementation instead of the closest stock mode.
CZ_TO_BY_CUSTOM = dict(CZ_TO_BY)
CZ_TO_BY_CUSTOM[17] = 9

# The UI sends empty16 with a 0x5A 0xA5 marker for the wired BY protocol.
EMPTY16 = bytearray(22)
EMPTY16[16] = 0x5A
EMPTY16[17] = 0xA5

GET_PERF_CMD = bytes([0x84, 0x00, 0x00, 0x01, 0x00, 0x80, 0x00])
GET_COLOR_CMD = bytes([0x8A, 0x00, 0x00, 0x01, 0x00, 0x00, 0x02])


# ---------------------------------------------------------------------------
# Low-level HID helpers
# ---------------------------------------------------------------------------
def _read_cmd(dev: G75Device, cmd7: bytes, expected_cmd: int, retries: int = 5) -> bytes:
    payload = bytearray(FEATURE_PAYLOAD_LEN)
    payload[: len(cmd7)] = cmd7
    last_err: Optional[Exception] = None
    for _ in range(retries):
        try:
            dev._send_feature(payload)
            time.sleep(0.07)
            raw = bytes(dev.dev.get_feature_report(REPORT_ID, 520))
            if len(raw) >= 136 and raw[0] == REPORT_ID and raw[1] == expected_cmd:
                return raw
            last_err = RuntimeError(f"unexpected response: {raw[:8].hex(' ')}")
        except Exception as exc:  # noqa: BLE001
            last_err = exc
        time.sleep(0.06)
    raise RuntimeError(f"BY command 0x{expected_cmd:02x} failed: {last_err}")


def read_performance_raw(dev: G75Device) -> bytes:
    return dev.read_performance()


def read_color_raw(dev: G75Device) -> bytes:
    return _read_cmd(dev, GET_COLOR_CMD, 0x8A)


def build_performance_write_payload(raw: bytes) -> bytes:
    if len(raw) < 136 or raw[0] != REPORT_ID or raw[1] != 0x84:
        raise ValueError("performance raw must be a 0x84 response")
    payload = bytearray(FEATURE_PAYLOAD_LEN)
    payload[0] = 0x04
    payload[1:135] = raw[2:136]
    return bytes(payload)


def build_color_write_payload(raw: bytes) -> bytes:
    if len(raw) < 498 or raw[0] != REPORT_ID or raw[1] != 0x8A:
        raise ValueError("color raw must be a 0x8A response")
    payload = bytearray(FEATURE_PAYLOAD_LEN)
    payload[0] = 0x0A
    # getLightColor wrote: space0 (6) + common parser (490) = 496 bytes.
    payload[1:497] = raw[2:498]
    payload[497:519] = EMPTY16
    return bytes(payload)


def write_performance_raw(dev: G75Device, raw: bytes) -> bytes:
    payload = build_performance_write_payload(raw)
    dev._send_feature(payload)
    time.sleep(0.10)
    return read_performance_raw(dev)


def write_color_raw(dev: G75Device, raw: bytes) -> bytes:
    payload = build_color_write_payload(raw)
    dev._send_feature(payload)
    time.sleep(0.10)
    return read_color_raw(dev)


# ---------------------------------------------------------------------------
# Parsing / editing
# ---------------------------------------------------------------------------
def parse_performance(raw: bytes) -> dict[str, Any]:
    if len(raw) < 136:
        raise ValueError("performance response too short")
    modes: dict[str, Any] = {}
    for mode, (bi, ni) in MODE_PARAMS.items():
        b = raw[bi]
        nib = raw[ni]
        modes[str(mode)] = {
            "brightness": b,
            "speed": nib >> 4,
            "multi_color": nib & 0x0F,
        }
    return {
        "light_type": raw[17],
        "light_mode": raw[18],
        "mode_name": MODE_NAMES.get(raw[18], "未知"),
        "modes": modes,
    }


def parse_colors(raw: bytes) -> dict[str, str]:
    out: dict[str, str] = {}
    for mode, off in MODE_COLOR_OFFSETS.items():
        if off + 2 < len(raw):
            out[str(mode)] = "#{:02X}{:02X}{:02X}".format(raw[off], raw[off + 1], raw[off + 2])
    return out


def set_mode_fields(raw: bytearray, mode: int, brightness: Optional[int],
                    speed: Optional[int], multi_color: Optional[int],
                    color_hex: Optional[str]) -> list[str]:
    warnings: list[str] = []
    if mode not in MODE_NAMES:
        warnings.append(f"模式 {mode} 不在已知 BY 模式表里，仍按原始值写入")
    if brightness is not None:
        if mode not in BRIGHTNESS_MODES:
            warnings.append(f"模式 {mode} 不支持亮度调节，忽略 brightness")
        else:
            bi, _ = MODE_PARAMS[mode]
            raw[bi] = max(0, min(100, int(brightness)))
    if speed is not None:
        if mode not in SPEED_MODES:
            warnings.append(f"模式 {mode} 不支持速度调节，忽略 speed")
        else:
            _, ni = MODE_PARAMS[mode]
            raw[ni] = (raw[ni] & 0x0F) | ((max(0, min(15, int(speed))) & 0x0F) << 4)
    if multi_color is not None:
        if mode not in MULTI_COLOR_MODES:
            warnings.append(f"模式 {mode} 不支持多色参数，忽略 multiColor")
        else:
            _, ni = MODE_PARAMS[mode]
            raw[ni] = (raw[ni] & 0xF0) | (max(0, min(15, int(multi_color))) & 0x0F)
    if color_hex is not None and mode not in COLOR_MODES:
        warnings.append(f"模式 {mode} 没有可写的单色 RGB 字段，忽略 color")
    return warnings


def set_mode_color(raw: bytearray, mode: int, color_hex: str) -> None:
    if mode not in MODE_COLOR_OFFSETS:
        raise ValueError(f"模式 {mode} 没有单色 RGB 字段")
    rgb = parse_hex_color(color_hex)
    off = MODE_COLOR_OFFSETS[mode]
    raw[off:off + 3] = bytes(rgb)


def parse_hex_color(value: str) -> tuple[int, int, int]:
    s = str(value).strip().lstrip("#")
    if len(s) == 6:
        return int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16)
    if len(s) == 3:
        return tuple(int(c * 2, 16) for c in s)  # type: ignore[return-value]
    raise ValueError(f"invalid color: {value!r}")


# ---------------------------------------------------------------------------
# Preset import
# ---------------------------------------------------------------------------
def extract_preset(obj: dict[str, Any]) -> dict[str, Any]:
    data = obj.get("data", obj)
    light = data.get("light") if isinstance(data, dict) else None
    cfg = light.get("config") if isinstance(light, dict) else None
    lvs = data.get("lightValueStore", {}) if isinstance(data, dict) else {}
    light0 = {}
    if isinstance(lvs, dict):
        arr = lvs.get("light") or []
        if array_has_one(arr):
            light0 = arr[0]
    effect = None
    brightness = None
    speed = None
    color = None
    multi = None
    if isinstance(cfg, dict):
        effect = cfg.get("effect")
        brightness = cfg.get("brightness")
        speed = cfg.get("speed")
        color = cfg.get("hexColor")
        multi = cfg.get("multiColor", cfg.get("multicolor"))
    if effect is None:
        effect = light0.get("effect")
    if brightness is None:
        brightness = light0.get("brightness")
    if speed is None:
        speed = light0.get("speed")
    if color is None:
        color = light0.get("hexColor")
    if multi is None:
        # CZ profile stores a color-index/disabled flag rather than a BY nibble.
        multi = None
    if color is None and isinstance(light, dict):
        colors = light.get("colors") or []
        if isinstance(colors, list):
            for c in colors:
                if isinstance(c, str) and c.lower() not in ("#000000", "000000"):
                    color = c
                    break
    if effect is None:
        effect = data.get("selectedLightEffect") if isinstance(data, dict) else None
    return {
        "effect": int(effect) if effect is not None else None,
        "brightness": int(brightness) if brightness is not None else None,
        "speed": int(speed) if speed is not None else None,
        "color": color,
        "multi_color": int(multi) if multi is not None else None,
        "name": data.get("name") if isinstance(data, dict) else None,
    }


def array_has_one(arr: Any) -> bool:
    return isinstance(arr, list) and len(arr) >= 1 and isinstance(arr[0], dict)


def map_preset(preset: dict[str, Any], mode_override: Optional[int] = None,
               custom_fw: bool = False) -> tuple[int, str]:
    effect = preset.get("effect")
    if mode_override is not None:
        return mode_override, "命令行覆盖"
    if effect is None:
        return 7, "未找到 effect，回退到涟漪扩散"
    table = CZ_TO_BY_CUSTOM if custom_fw else CZ_TO_BY
    if effect in table:
        extra = " (custom mode 9)" if custom_fw and effect == 17 else ""
        return table[effect], f"CZ {effect} -> BY {table[effect]}{extra}"
    return 7, f"未知 effect {effect}，回退到涟漪扩散"


# ---------------------------------------------------------------------------
# Backup helpers
# ---------------------------------------------------------------------------
def make_backup_dir() -> Path:
    ts = datetime.now().strftime("%Y%m%d-%H%M%S")
    d = BACKUP_ROOT / f"by-{ts}"
    d.mkdir(parents=True, exist_ok=False)
    return d


def save_backup(dev: G75Device) -> Path:
    perf = read_performance_raw(dev)
    color = read_color_raw(dev)
    d = make_backup_dir()
    (d / "perf_raw.bin").write_bytes(perf)
    (d / "color_raw.bin").write_bytes(color)
    meta = {
        "saved_at": datetime.now().isoformat(timespec="seconds"),
        "performance": parse_performance(perf),
        "colors": parse_colors(color),
        "perf_sha256": __import__("hashlib").sha256(perf).hexdigest(),
        "color_sha256": __import__("hashlib").sha256(color).hexdigest(),
    }
    (d / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    return d


# ---------------------------------------------------------------------------
# Commands
# ---------------------------------------------------------------------------
def cmd_list(_args: argparse.Namespace) -> int:
    print("BY 原生模式（G75 V2 / G75V2_1K）：")
    for mode in sorted(MODE_NAMES):
        flags = []
        if mode in BRIGHTNESS_MODES:
            flags.append("亮度")
        if mode in SPEED_MODES:
            flags.append("速度")
        if mode in COLOR_MODES:
            flags.append("单色")
        if mode in MULTI_COLOR_MODES:
            flags.append("多色")
        print(f"  {mode:>2}  {MODE_NAMES[mode]:<20} {'/'.join(flags) if flags else '固定'}")
    print("\n模式 9 是隐藏内部槽位；需刷入 firmware_custom/g75v2_custom_mode9_fw.bin 后生效。")
    return 0


def cmd_probe(args: argparse.Namespace) -> int:
    dev = G75Device().open()
    try:
        perf = read_performance_raw(dev)
        color = read_color_raw(dev)
        p = parse_performance(perf)
        c = parse_colors(color)
        print("== G75 V2 BY 原生灯效配置 ==")
        print(f"lightType={p['light_type']} lightMode={p['light_mode']} ({p['mode_name']})")
        current = p["modes"].get(str(p["light_mode"]))
        if current:
            print(f"当前模式参数: {current}")
        print("各模式参数:")
        for mode in sorted(MODE_PARAMS):
            m = p["modes"][str(mode)]
            print(f"  {mode:>2} {MODE_NAMES.get(mode,'?'):<10} "
                  f"brightness={m['brightness']:3d} speed={m['speed']} multi={m['multi_color']}")
        print("各模式颜色:")
        for mode in sorted(MODE_COLOR_OFFSETS):
            print(f"  {mode:>2} {MODE_NAMES.get(mode,'?'):<10} {c[str(mode)]}")
        if args.raw:
            print("perf raw:", perf[:136].hex(" "))
            print("color raw:", color[:300].hex(" "))
    finally:
        dev.close()
    return 0


def cmd_backup(_args: argparse.Namespace) -> int:
    dev = G75Device().open()
    try:
        d = save_backup(dev)
        print(f"backup saved: {d}")
    finally:
        dev.close()
    return 0


def cmd_restore(args: argparse.Namespace) -> int:
    d = Path(args.backup_dir)
    perf_path = d / "perf_raw.bin" if d.is_dir() else Path(str(d) + "/perf_raw.bin")
    color_path = d / "color_raw.bin" if d.is_dir() else Path(str(d) + "/color_raw.bin")
    if not perf_path.exists() or not color_path.exists():
        raise FileNotFoundError(f"备份目录缺少 perf_raw.bin / color_raw.bin: {d}")
    perf = perf_path.read_bytes()
    color = color_path.read_bytes()
    dev = G75Device().open()
    try:
        write_performance_raw(dev, perf)
        write_color_raw(dev, color)
        check = parse_performance(read_performance_raw(dev))
        print(f"restored: lightMode={check['light_mode']} ({check['mode_name']})")
    finally:
        dev.close()
    return 0


def _apply_native(dev: G75Device, mode: int, brightness: Optional[int], speed: Optional[int],
                  multi_color: Optional[int], color: Optional[str], backup: bool) -> dict[str, Any]:
    if backup:
        d = save_backup(dev)
        print(f"[backup] {d}")
    perf_raw = bytearray(read_performance_raw(dev))
    color_raw = bytearray(read_color_raw(dev))
    warnings: list[str] = []
    perf_raw[18] = mode & 0xFF
    if brightness is not None:
        warnings += set_mode_fields(perf_raw, mode, brightness, None, None, None)
    if speed is not None:
        warnings += set_mode_fields(perf_raw, mode, None, speed, None, None)
    if multi_color is not None:
        warnings += set_mode_fields(perf_raw, mode, None, None, multi_color, None)
    if color is not None:
        if mode in MODE_COLOR_OFFSETS:
            set_mode_color(color_raw, mode, color)
        else:
            warnings.append(f"模式 {mode} 不支持单色 RGB，忽略 color {color}")
    for w in warnings:
        print("[warn]", w)
    write_performance_raw(dev, bytes(perf_raw))
    if color is not None and mode in MODE_COLOR_OFFSETS:
        write_color_raw(dev, bytes(color_raw))
    check = parse_performance(read_performance_raw(dev))
    result = {
        "light_mode": check["light_mode"],
        "mode_name": check["mode_name"],
        "params": check["modes"].get(str(mode)),
    }
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return result


def cmd_set(args: argparse.Namespace) -> int:
    dev = G75Device().open()
    try:
        _apply_native(dev, args.mode, args.brightness, args.speed, args.multicolor,
                      args.color, not args.no_backup)
    finally:
        dev.close()
    return 0


def cmd_import(args: argparse.Namespace) -> int:
    obj = json.loads(Path(args.preset).read_text(encoding="utf-8-sig"))
    preset = extract_preset(obj)
    mode, why = map_preset(preset, args.mode, getattr(args, "custom_fw", False))
    brightness = args.brightness if args.brightness is not None else preset.get("brightness")
    speed = args.speed if args.speed is not None else preset.get("speed")
    color = args.color or preset.get("color")
    print(f"source: {preset}")
    print(f"mapping: {why} -> BY mode {mode} ({MODE_NAMES.get(mode, '?')})")
    print(f"params: brightness={brightness} speed={speed} color={color} apply={args.apply}")
    if not args.apply:
        print("dry-run; pass --apply to write the keyboard")
        return 0
    dev = G75Device().open()
    try:
        _apply_native(dev, mode, brightness, speed, None, color, not args.no_backup)
    finally:
        dev.close()
    return 0


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="G75 V2 BY native onboard lighting control")
    sub = p.add_subparsers(dest="cmd", required=True)

    sp = sub.add_parser("list-modes", help="list BY native modes")
    sp.set_defaults(func=cmd_list)

    sp = sub.add_parser("probe", help="read performance and color blocks")
    sp.add_argument("--raw", action="store_true")
    sp.set_defaults(func=cmd_probe)

    sp = sub.add_parser("backup", help="back up performance + color blocks")
    sp.set_defaults(func=cmd_backup)

    sp = sub.add_parser("restore", help="restore a backup directory")
    sp.add_argument("backup_dir")
    sp.set_defaults(func=cmd_restore)

    sp = sub.add_parser("set-mode", help="set a native mode and its parameters")
    sp.add_argument("mode", type=int)
    sp.add_argument("--brightness", type=int)
    sp.add_argument("--speed", type=int)
    sp.add_argument("--multicolor", type=int)
    sp.add_argument("--color")
    sp.add_argument("--no-backup", action="store_true")
    sp.set_defaults(func=cmd_set)

    sp = sub.add_parser("import-preset", help="convert/apply a CZ community JSON preset")
    sp.add_argument("preset")
    sp.add_argument("--mode", type=int)
    sp.add_argument("--brightness", type=int)
    sp.add_argument("--speed", type=int)
    sp.add_argument("--color")
    sp.add_argument("--apply", action="store_true")
    sp.add_argument("--custom-fw", action="store_true",
                    help="assume the custom mode-9 firmware is flashed")
    sp.add_argument("--no-backup", action="store_true")
    sp.set_defaults(func=cmd_import)

    return p


def main(argv: Optional[list[str]] = None) -> int:
    args = build_parser().parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
