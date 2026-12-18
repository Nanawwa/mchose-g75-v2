#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""G75 V2 主机端灯效引擎。

目标硬件：MCHOSE G75 V2（BY Tech 方案，VID 0x3837 / PID 0x3016）的有线接口。
该键盘原生只支持旧的 BY 灯效集合；本模块在电脑端重绘 CZ/GLW 平台
（G75 V2 8K / G87 V2）的 22 种灯效，并通过 0x08 实时覆盖通道输出。

0x08 帧格式（已由 M HUB 前端与 oglenyaboss/mchose-g75 双向验证）：
    feature report id 0x06, payload 519 bytes:
    [0x08, 0x00, 0x00, 0x01, 0x00, 0x7A, 0x01] + 126 * [R, G, B] + padding
槽位编号与 BY 协议的 keyList 下标一致（Esc=0, Space=35, Enter=81）。
"""
from __future__ import annotations

import colorsys
import math
import random
import sys
import threading
import time
from dataclasses import dataclass, field
from typing import Iterable, Optional, Sequence

VID = 0x3837
PID_G75_V2_BY = 0x3016
PID_G87_V2_2G = 0x3033
REPORT_ID = 0x06
FEATURE_PAYLOAD_SIZE = 519
LED_COUNT = 126
DEFAULT_FPS = 25
MAX_FPS = 40

# 0x08 实时帧的 7 字节头：命令 0x08 + 子命令/偏移/长度（378 = 0x017A）
FRAME_HEADER = bytes([0x08, 0x00, 0x00, 0x01, 0x00, 0x7A, 0x01])

# 与 M HUB 的 CZ 中文语言包一致（light-1 ... light-22）
EFFECT_ORDER = [0, 6, 7, 8, 9, 4, 1, 5, 3, 2, 11, 12, 10, 18, 19, 20, 21, 22, 14, 13, 15, 16, 17]
PRESET_ORDER = [i for i in EFFECT_ORDER if i != 0]


@dataclass(frozen=True)
class EffectInfo:
    id: int
    key: str
    zh: str
    en: str
    # (brightness, speed, direction, color) —— 对应 CZ 模型能力表
    caps: tuple[bool, bool, bool, bool]
    icon: str = ""


EFFECT_LIST: list[EffectInfo] = [
    EffectInfo(0, "custom", "自定义", "Custom", (True, False, False, True), "custom"),
    EffectInfo(1, "rainbow", "七彩循环", "Rainbow Cycle", (True, False, False, False), "rainbow"),
    EffectInfo(2, "linear_gradient", "线性渐变", "Linear Grad", (True, False, False, True), "gradient"),
    EffectInfo(3, "constant", "常亮", "Constant On", (True, False, False, True), "sun"),
    EffectInfo(4, "breath", "呼吸", "Breath", (True, True, False, True), "breath"),
    EffectInfo(5, "disco", "迪斯科", "Disco", (True, True, False, True), "flower"),
    EffectInfo(6, "horiz_wave", "横向波浪", "Horiz Wave", (True, True, True, True), "wave"),
    EffectInfo(7, "vert_wave", "纵向波浪", "Vert Wave", (True, True, True, True), "vwave"),
    EffectInfo(8, "center_spread", "中心扩散", "Center Spread", (True, True, True, True), "spread"),
    EffectInfo(9, "star_twinkle", "星光闪烁", "Star Twinkle", (True, True, False, True), "star"),
    EffectInfo(10, "center_spin", "中心回旋", "Center Spin", (True, True, True, True), "spin"),
    EffectInfo(11, "bottom_up", "底部升降", "Bottom Up", (True, True, False, True), "bottomup"),
    EffectInfo(12, "recip_rebound", "往复回弹", "Recip Rebound", (True, True, False, True), "bounce"),
    EffectInfo(13, "key_ripple", "按键涟漪", "Key Ripple", (True, True, False, True), "keyripple"),
    EffectInfo(14, "solid_ripple", "常亮涟漪", "Solid Ripple", (True, True, False, True), "ripple"),
    EffectInfo(15, "key_trail", "按键残影", "Key Trail", (True, True, False, True), "trail"),
    EffectInfo(16, "key_firework", "按键烟花", "Key Firework", (True, True, False, True), "keyfirework"),
    EffectInfo(17, "key_beam", "按键光柱", "Key Beam", (True, True, False, True), "beam"),
    EffectInfo(18, "diag_flow", "斜向流光", "Diag Flow", (True, True, False, True), "diag"),
    EffectInfo(19, "laser_rain", "激光雨", "Laser Rain", (True, True, False, True), "rain"),
    EffectInfo(20, "dot_twinkle", "光点闪烁", "Dot Twinkle", (True, True, False, True), "dots"),
    EffectInfo(21, "fireworks", "烟花", "Fireworks", (True, True, False, True), "fireworks"),
    EffectInfo(22, "triangle_bounce", "三角回弹", "Triangle Bounce", (True, True, False, True), "triangle"),
]
EFFECT_BY_ID = {e.id: e for e in EFFECT_LIST}
EFFECT_BY_KEY = {e.key: e for e in EFFECT_LIST}


def resolve_effect(value) -> EffectInfo:
    """按编号、英文 key、英文名或中文名解析灯效。"""
    if isinstance(value, EffectInfo):
        return value
    if isinstance(value, int):
        if value in EFFECT_BY_ID:
            return EFFECT_BY_ID[value]
        raise ValueError(f"未知灯效编号: {value}")
    s = str(value).strip()
    if not s:
        return EFFECT_BY_ID[3]
    try:
        n = int(s, 0)
        if n in EFFECT_BY_ID:
            return EFFECT_BY_ID[n]
    except ValueError:
        pass
    low = s.lower().replace("-", "_").replace(" ", "_")
    aliases = {
        "rainbowcycle": "rainbow",
        "rainbow_cycle": "rainbow",
        "lineargrad": "linear_gradient",
        "linear_grad": "linear_gradient",
        "constant_on": "constant",
        "constanton": "constant",
        "horizwave": "horiz_wave",
        "vertwave": "vert_wave",
        "centerspread": "center_spread",
        "startwinkle": "star_twinkle",
        "star_twinkle": "star_twinkle",
        "centerspin": "center_spin",
        "bottomup": "bottom_up",
        "reciprebound": "recip_rebound",
        "keyripple": "key_ripple",
        "solidripple": "solid_ripple",
        "keytrail": "key_trail",
        "keyfirework": "key_firework",
        "keybeam": "key_beam",
        "diagflow": "diag_flow",
        "laserrain": "laser_rain",
        "dottwinkle": "dot_twinkle",
        "trianglebounce": "triangle_bounce",
    }
    key = aliases.get(low, low)
    if key in EFFECT_BY_KEY:
        return EFFECT_BY_KEY[key]
    for info in EFFECT_LIST:
        if s == info.zh or s.lower() == info.en.lower():
            return info
    raise ValueError(f"未知灯效: {value}")


# ---------------------------------------------------------------------------
# G75 V2 75% 物理布局（81 键）
# 坐标取自 M HUB CZ 包 layout-g75_v2，槽位取自 BY 协议 keyList$5。
# (slot, 显示名, x, y, w, h, VK 列表, 行号, 是否可被按键触发)
# ---------------------------------------------------------------------------
def _letters() -> dict[str, tuple[int, ...]]:
    return {chr(c): (c,) for c in range(ord("A"), ord("Z") + 1)}


_VK = {
    "Esc": (0x1B,),
    "F1": (0x70,), "F2": (0x71,), "F3": (0x72,), "F4": (0x73,),
    "F5": (0x74,), "F6": (0x75,), "F7": (0x76,), "F8": (0x77,),
    "F9": (0x78,), "F10": (0x79,), "F11": (0x7A,), "F12": (0x7B,),
    "Delete": (0x2E,), "Home": (0x24,), "End": (0x23,), "PgUp": (0x21,), "PgDn": (0x22,),
    "`": (0xC0,), "1": (0x31,), "2": (0x32,), "3": (0x33,), "4": (0x34,),
    "5": (0x35,), "6": (0x36,), "7": (0x37,), "8": (0x38,), "9": (0x39,), "0": (0x30,),
    "-": (0xBD,), "=": (0xBB,), "Backspace": (0x08,),
    "Tab": (0x09,), "[": (0xDB,), "]": (0xDD,), "\\": (0xDC,),
    "Caps": (0x14,), ";": (0xBA,), "'": (0xDE,), "Enter": (0x0D,),
    "LShift": (0xA0,), ",": (0xBC,), ".": (0xBE,), "/": (0xBF,),
    "RShift": (0xA1,), "Up": (0x26,),
    "LCtrl": (0xA2,), "LWin": (0x5B,), "LAlt": (0xA4,), "Space": (0x20,),
    "Fn": (),
    "RCtrl": (0xA3,), "Left": (0x25,), "Down": (0x28,), "Right": (0x27,),
}
_VK.update(_letters())

# (slot, label, x, y, w, h, row)
_LAYOUT_ROWS: list[tuple[int, str, float, float, float, float, int]] = [
    # 功能键行
    (0, "Esc", 0.48, 0.81, 1.00, 1.0, 0),
    (6, "F1", 1.86, 0.81, 1.00, 1.0, 0),
    (12, "F2", 2.95, 0.81, 1.00, 1.0, 0),
    (18, "F3", 4.05, 0.81, 1.00, 1.0, 0),
    (24, "F4", 5.14, 0.81, 1.00, 1.0, 0),
    (30, "F5", 6.43, 0.81, 1.00, 1.0, 0),
    (36, "F6", 7.52, 0.81, 1.00, 1.0, 0),
    (42, "F7", 8.62, 0.81, 1.00, 1.0, 0),
    (48, "F8", 9.71, 0.81, 1.00, 1.0, 0),
    (54, "F9", 11.00, 0.81, 1.00, 1.0, 0),
    (60, "F10", 12.10, 0.81, 1.00, 1.0, 0),
    (66, "F11", 13.19, 0.81, 1.00, 1.0, 0),
    (72, "F12", 14.29, 0.81, 1.00, 1.0, 0),
    (78, "Del", 15.67, 0.81, 1.00, 1.0, 0),
    (90, "Home", 16.76, 0.81, 1.00, 1.0, 0),
    # 数字行
    (1, "`", 0.48, 2.19, 1.00, 1.0, 1),
    (7, "1", 1.57, 2.19, 1.00, 1.0, 1),
    (13, "2", 2.67, 2.19, 1.00, 1.0, 1),
    (19, "3", 3.76, 2.19, 1.00, 1.0, 1),
    (25, "4", 4.86, 2.19, 1.00, 1.0, 1),
    (31, "5", 5.95, 2.19, 1.00, 1.0, 1),
    (37, "6", 7.05, 2.19, 1.00, 1.0, 1),
    (43, "7", 8.14, 2.19, 1.00, 1.0, 1),
    (49, "8", 9.24, 2.19, 1.00, 1.0, 1),
    (55, "9", 10.33, 2.19, 1.00, 1.0, 1),
    (61, "0", 11.43, 2.19, 1.00, 1.0, 1),
    (67, "-", 12.52, 2.19, 1.00, 1.0, 1),
    (73, "=", 13.62, 2.19, 1.00, 1.0, 1),
    (79, "Bksp", 14.71, 2.19, 1.95, 1.0, 1),
    (91, "End", 16.76, 2.19, 1.00, 1.0, 1),
    # QWERTY 行
    (2, "Tab", 0.48, 3.29, 1.43, 1.0, 2),
    (8, "Q", 2.00, 3.29, 1.00, 1.0, 2),
    (14, "W", 3.10, 3.29, 1.00, 1.0, 2),
    (20, "E", 4.19, 3.29, 1.00, 1.0, 2),
    (26, "R", 5.29, 3.29, 1.00, 1.0, 2),
    (32, "T", 6.38, 3.29, 1.00, 1.0, 2),
    (38, "Y", 7.48, 3.29, 1.00, 1.0, 2),
    (44, "U", 8.57, 3.29, 1.00, 1.0, 2),
    (50, "I", 9.67, 3.29, 1.00, 1.0, 2),
    (56, "O", 10.76, 3.29, 1.00, 1.0, 2),
    (62, "P", 11.86, 3.29, 1.00, 1.0, 2),
    (68, "[", 12.95, 3.29, 1.00, 1.0, 2),
    (74, "]", 14.05, 3.29, 1.00, 1.0, 2),
    (80, "\\", 15.14, 3.29, 1.50, 1.0, 2),
    (92, "PgUp", 16.74, 3.29, 1.02, 1.0, 2),
    # ASDF 行
    (3, "Caps", 0.48, 4.38, 1.71, 1.0, 3),
    (9, "A", 2.29, 4.38, 1.00, 1.0, 3),
    (15, "S", 3.38, 4.38, 1.00, 1.0, 3),
    (21, "D", 4.48, 4.38, 1.00, 1.0, 3),
    (27, "F", 5.57, 4.38, 1.00, 1.0, 3),
    (33, "G", 6.67, 4.38, 1.00, 1.0, 3),
    (39, "H", 7.76, 4.38, 1.00, 1.0, 3),
    (45, "J", 8.86, 4.38, 1.00, 1.0, 3),
    (51, "K", 9.95, 4.38, 1.00, 1.0, 3),
    (57, "L", 11.05, 4.38, 1.00, 1.0, 3),
    (63, ";", 12.14, 4.38, 1.00, 1.0, 3),
    (69, "'", 13.24, 4.38, 1.00, 1.0, 3),
    (81, "Enter", 14.33, 4.38, 2.33, 1.0, 3),
    (93, "PgDn", 16.76, 4.38, 1.00, 1.0, 3),
    # ZXCV 行
    (4, "Shift", 0.48, 5.48, 2.19, 1.0, 4),
    (10, "Z", 2.76, 5.48, 1.00, 1.0, 4),
    (16, "X", 3.86, 5.48, 1.00, 1.0, 4),
    (22, "C", 4.95, 5.48, 1.00, 1.0, 4),
    (28, "V", 6.05, 5.48, 1.00, 1.0, 4),
    (34, "B", 7.14, 5.48, 1.00, 1.0, 4),
    (40, "N", 8.24, 5.48, 1.00, 1.0, 4),
    (46, "M", 9.33, 5.48, 1.00, 1.0, 4),
    (52, ",", 10.43, 5.48, 1.00, 1.0, 4),
    (58, ".", 11.52, 5.48, 1.00, 1.0, 4),
    (64, "/", 12.62, 5.48, 1.00, 1.0, 4),
    (82, "Shift", 13.71, 5.48, 1.86, 1.0, 4),
    (88, "↑", 15.67, 5.48, 1.00, 1.0, 4),
    # 底行
    (5, "Ctrl", 0.48, 6.57, 1.19, 1.0, 5),
    (11, "Win", 1.76, 6.57, 1.19, 1.0, 5),
    (17, "Alt", 3.05, 6.57, 1.19, 1.0, 5),
    (35, "Space", 4.33, 6.57, 6.81, 1.0, 5),
    (53, "Fn", 11.24, 6.57, 1.29, 1.0, 5),
    (59, "Ctrl", 12.62, 6.57, 1.29, 1.0, 5),
    (83, "←", 14.57, 6.57, 1.00, 1.0, 5),
    (89, "↓", 15.67, 6.57, 1.00, 1.0, 5),
    (95, "→", 16.76, 6.57, 1.00, 1.0, 5),
]

# 键盘坐标归一化范围
X0, X1 = 0.48, 17.76
Y0, Y1 = 0.81, 7.57
CENTER_X = (X0 + X1) / 2.0
CENTER_Y = (Y0 + Y1) / 2.0


@dataclass(frozen=True)
class Key:
    slot: int
    label: str
    x: float
    y: float
    w: float
    h: float
    row: int
    vks: tuple[int, ...]
    cx: float = field(init=False)
    cy: float = field(init=False)
    u: float = field(init=False)
    v: float = field(init=False)

    def __post_init__(self):
        object.__setattr__(self, "cx", self.x + self.w / 2.0)
        object.__setattr__(self, "cy", self.y + self.h / 2.0)
        object.__setattr__(self, "u", (self.cx - X0) / (X1 - X0))
        object.__setattr__(self, "v", (self.cy - Y0) / (Y1 - Y0))


_VK_ALIAS = {
    "Del": "Delete",
    "Bksp": "Backspace",
    "Win": "LWin",
    "Alt": "LAlt",
    "←": "Left",
    "↑": "Up",
    "→": "Right",
    "↓": "Down",
}

KEYS: list[Key] = []
for _slot, _label, _x, _y, _w, _h, _row in _LAYOUT_ROWS:
    _vk_key = _VK_ALIAS.get(_label, _label)
    # 两个 Shift / Ctrl 使用不同 VK；其余按显示名取表
    vks = _VK.get(_vk_key, ())
    if _label == "Shift":
        vks = _VK["LShift"] if _slot == 4 else _VK["RShift"]
    elif _label == "Ctrl":
        vks = _VK["LCtrl"] if _slot == 5 else _VK["RCtrl"]
    KEYS.append(Key(_slot, _label, _x, _y, _w, _h, _row, vks))
KEYS_BY_SLOT = {k.slot: k for k in KEYS}
PHYSICAL_SLOTS = tuple(k.slot for k in KEYS)
VK_TO_SLOTS: dict[int, list[int]] = {}
for _k in KEYS:
    for _vk in _k.vks:
        VK_TO_SLOTS.setdefault(_vk, []).append(_k.slot)
MAX_RADIUS = max(math.hypot(k.cx - CENTER_X, k.cy - CENTER_Y) for k in KEYS)


# ---------------------------------------------------------------------------
# 颜色工具
# ---------------------------------------------------------------------------
def hex_to_rgb(value: str) -> tuple[int, int, int]:
    s = str(value).strip()
    if s.startswith("#"):
        s = s[1:]
    if len(s) == 3:
        s = "".join(ch * 2 for ch in s)
    if len(s) != 6:
        raise ValueError(f"非法颜色: {value}")
    return int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16)


def rgb_hex(rgb: Sequence[int]) -> str:
    r, g, b = (max(0, min(255, int(v))) for v in rgb[:3])
    return f"#{r:02X}{g:02X}{b:02X}"


def hsv_to_rgb(h: float, s: float, v: float) -> tuple[int, int, int]:
    h = h % 1.0
    s = max(0.0, min(1.0, s))
    v = max(0.0, min(1.0, v))
    r, g, b = colorsys.hsv_to_rgb(h, s, v)
    return int(round(r * 255)), int(round(g * 255)), int(round(b * 255))


def mix(a: Sequence[float], b: Sequence[float], t: float) -> tuple[int, int, int]:
    t = max(0.0, min(1.0, t))
    return (
        int(round(a[0] + (b[0] - a[0]) * t)),
        int(round(a[1] + (b[1] - a[1]) * t)),
        int(round(a[2] + (b[2] - a[2]) * t)),
    )


def scale(c: Sequence[float], k: float) -> tuple[int, int, int]:
    return (
        int(max(0, min(255, round(c[0] * k)))),
        int(max(0, min(255, round(c[1] * k)))),
        int(max(0, min(255, round(c[2] * k)))),
    )


def _hash01(a: float, b: float = 0.0, c: float = 0.0) -> float:
    """确定性伪随机，0..1。"""
    x = math.sin(a * 12.9898 + b * 78.233 + c * 37.719 + 1.2345) * 43758.5453
    return x - math.floor(x)


def _sample_stops(stops: Sequence[Sequence[float]], p: float) -> tuple[int, int, int]:
    p = max(0.0, min(1.0, p))
    if not stops:
        return 255, 255, 255
    if len(stops) == 1:
        return int(stops[0][0]), int(stops[0][1]), int(stops[0][2])
    pos = p * (len(stops) - 1)
    i = int(pos)
    if i >= len(stops) - 1:
        s = stops[-1]
        return int(s[0]), int(s[1]), int(s[2])
    f = pos - i
    return mix(stops[i], stops[i + 1], f)


def _sample_loop(stops: Sequence[Sequence[float]], p: float) -> tuple[int, int, int]:
    if not stops:
        return 255, 255, 255
    if len(stops) == 1:
        return int(stops[0][0]), int(stops[0][1]), int(stops[0][2])
    return _sample_stops(stops, p % 1.0)


# ---------------------------------------------------------------------------
# 灯效引擎
# ---------------------------------------------------------------------------
class LightEngine:
    """渲染 CZ/GLW 的 22 种灯效，返回 126 个槽位的 RGB 值。"""

    def __init__(
        self,
        effect=3,
        color="#5FE3F2",
        palette: Optional[Sequence[str | Sequence[int]]] = None,
        brightness: int = 70,
        speed: int = 3,
        direction: int = 0,
        fps: int = DEFAULT_FPS,
        custom_colors: Optional[dict[int, Sequence[int]]] = None,
    ):
        self.lock = threading.RLock()
        self.epoch = time.monotonic()
        self.rng = random.Random(20261217)
        self.brightness = max(0, min(100, int(brightness)))
        self.speed = max(1, min(5, int(speed)))
        self.direction = 1 if int(direction) else 0
        self.fps = max(5, min(MAX_FPS, int(fps)))
        self.primary = hex_to_rgb(color)
        if palette:
            self.palette = [tuple(hex_to_rgb(p) if isinstance(p, str) else tuple(int(v) for v in p[:3])) for p in palette]
        else:
            self.palette = [self.primary]
        self.custom_colors = {int(k): tuple(int(v) for v in rgb[:3]) for k, rgb in (custom_colors or {}).items()}
        self.base_hue = colorsys.rgb_to_hsv(*(v / 255.0 for v in self.primary))[0]
        self.effect = resolve_effect(effect)
        self._visible_keys = [k for k in KEYS if k.slot in KEYS_BY_SLOT]
        self._init_state()

    # ---- 配置 ---------------------------------------------------------
    def set_effect(self, effect) -> EffectInfo:
        with self.lock:
            self.effect = resolve_effect(effect)
            self._init_state()
            return self.effect

    def set_color(self, color: str, palette=None):
        with self.lock:
            self.primary = hex_to_rgb(color)
            if palette:
                self.palette = [tuple(hex_to_rgb(p) if isinstance(p, str) else tuple(int(v) for v in p[:3])) for p in palette]
            else:
                self.palette = [self.primary]
            self.base_hue = colorsys.rgb_to_hsv(*(v / 255.0 for v in self.primary))[0]

    def set_params(self, brightness=None, speed=None, direction=None, fps=None):
        with self.lock:
            if brightness is not None:
                self.brightness = max(0, min(100, int(brightness)))
            if speed is not None:
                self.speed = max(1, min(5, int(speed)))
            if direction is not None:
                self.direction = 1 if int(direction) else 0
            if fps is not None:
                self.fps = max(5, min(MAX_FPS, int(fps)))

    def _init_state(self):
        self._t0 = time.monotonic()
        self.ripples: list[tuple[float, float, float, object]] = []
        self.presses: list[dict] = []
        self.bursts: list[dict] = []
        self.beams: list[dict] = []
        self.last_firework_spawn = -10.0
        self.press_counter = 0
        self.last_press_at: dict[int, float] = {}
        # 每个键的确定性随机参数
        self.twinkle = {
            k.slot: (
                _hash01(k.slot, 1.0),
                _hash01(k.slot, 2.0),
                _hash01(k.slot, 3.0),
                _hash01(k.slot, 4.0),
            )
            for k in KEYS
        }
        self.col_rand = {c: _hash01(c, 9.0) for c in range(16)}

    def reset_clock(self):
        with self.lock:
            self._init_state()

    def now(self) -> float:
        return time.monotonic() - self._t0

    def _sf(self) -> float:
        if not self.effect.caps[1]:
            return 1.0
        return (0.5, 0.75, 1.0, 1.5, 2.0)[self.speed - 1]

    # ---- 颜色辅助 -----------------------------------------------------
    def _ramp(self, p: float) -> tuple[int, int, int]:
        if len(self.palette) == 1:
            return mix(scale(self.primary, 0.10), self.primary, p)
        return _sample_stops(self.palette, p)

    def _palette_at(self, p: float) -> tuple[int, int, int]:
        if len(self.palette) == 1:
            return self.primary
        return _sample_loop(self.palette, p)

    def _event_color(self, idx: int | None = None) -> tuple[int, int, int]:
        if len(self.palette) == 1:
            return self.primary
        i = 0 if idx is None else idx
        return self.palette[i % len(self.palette)]

    def _party_color(self, idx: float, t: float = 0.0) -> tuple[int, int, int]:
        if len(self.palette) > 1:
            return _sample_loop(self.palette, idx * 0.37 + t * 0.06)
        # 单色模式下以所选颜色为主，并加入少量白热变化
        return mix(self.primary, (255, 255, 255), 0.18 + 0.22 * _hash01(idx, t))

    def _new_out(self) -> list[list[float]]:
        return [[0.0, 0.0, 0.0] for _ in range(LED_COUNT)]

    @staticmethod
    def _put(out, slot: int, c: Sequence[float], k: float = 1.0):
        p = out[slot]
        p[0] += c[0] * k
        p[1] += c[1] * k
        p[2] += c[2] * k

    # ---- 按键事件 -----------------------------------------------------
    def note_press(self, slot: int, now: Optional[float] = None):
        if slot not in KEYS_BY_SLOT:
            return
        if now is None:
            now = self.now()
        with self.lock:
            if now - self.last_press_at.get(slot, -10.0) < 0.015:
                return
            self.last_press_at[slot] = now
            self.press_counter += 1
            k = KEYS_BY_SLOT[slot]
            eid = self.effect.id
            color = self._event_color(self.press_counter)
            if eid == 13:  # key_ripple
                self.ripples.append((k.cx, k.cy, now, color))
                self.ripples = self.ripples[-10:]
            elif eid == 15:  # key_trail
                self.presses.append({"slot": slot, "x": k.cx, "y": k.cy, "t": now, "color": color})
                self.presses = self.presses[-48:]
            elif eid == 16:  # key_firework
                self._spawn_burst(k.cx, k.cy, now, self._event_color(self.press_counter), count=22, power=1.0)
            elif eid == 17:  # key_beam
                self.beams.append({"x": k.cx, "y": k.cy, "t": now, "color": color})
                self.beams = self.beams[-12:]

    def _spawn_burst(self, x: float, y: float, now: float, color, count: int = 26, power: float = 1.0):
        particles = []
        for i in range(count):
            ang = (2.0 * math.pi * i / count) + self.rng.uniform(-0.28, 0.28)
            sp = self.rng.uniform(2.2, 7.2) * power
            particles.append(
                {
                    "vx": math.cos(ang) * sp,
                    "vy": math.sin(ang) * sp - 0.8 * power,
                    "life": self.rng.uniform(0.65, 1.35),
                    "bright": self.rng.uniform(0.65, 1.0),
                    "color": color if i % 3 else mix(color, (255, 255, 255), 0.45),
                }
            )
        self.bursts.append({"x": x, "y": y, "t": now, "particles": particles, "color": color})

    # ---- 主渲染 -------------------------------------------------------
    def render(self, now: Optional[float] = None) -> list[tuple[int, int, int]]:
        if now is None:
            now = self.now()
        with self.lock:
            eid = self.effect.id
            t = now
            sf = self._sf()
            if eid == 0:
                out = self._fx_custom(t, sf)
            elif eid == 1:
                out = self._fx_rainbow(t, sf)
            elif eid == 2:
                out = self._fx_linear_gradient(t, sf)
            elif eid == 3:
                out = self._fx_constant(t, sf)
            elif eid == 4:
                out = self._fx_breath(t, sf)
            elif eid == 5:
                out = self._fx_disco(t, sf)
            elif eid == 6:
                out = self._fx_wave(t, sf, horizontal=True)
            elif eid == 7:
                out = self._fx_wave(t, sf, horizontal=False)
            elif eid == 8:
                out = self._fx_center_spread(t, sf)
            elif eid == 9:
                out = self._fx_star_twinkle(t, sf)
            elif eid == 10:
                out = self._fx_center_spin(t, sf)
            elif eid == 11:
                out = self._fx_bottom_up(t, sf)
            elif eid == 12:
                out = self._fx_recip_rebound(t, sf)
            elif eid == 13:
                out = self._fx_key_ripple(t, sf, now)
            elif eid == 14:
                out = self._fx_solid_ripple(t, sf)
            elif eid == 15:
                out = self._fx_key_trail(t, sf, now)
            elif eid == 16:
                out = self._fx_key_firework(t, sf, now)
            elif eid == 17:
                out = self._fx_key_beam(t, sf, now)
            elif eid == 18:
                out = self._fx_diag_flow(t, sf)
            elif eid == 19:
                out = self._fx_laser_rain(t, sf)
            elif eid == 20:
                out = self._fx_dot_twinkle(t, sf)
            elif eid == 21:
                out = self._fx_fireworks(t, sf, now)
            elif eid == 22:
                out = self._fx_triangle_bounce(t, sf)
            else:
                out = self._new_out()
            b = self.brightness / 100.0
            result: list[tuple[int, int, int]] = []
            for r, g, bl in out:
                if b != 1.0:
                    r *= b
                    g *= b
                    bl *= b
                result.append((
                    max(0, min(255, int(round(r)))),
                    max(0, min(255, int(round(g)))),
                    max(0, min(255, int(round(bl)))),
                ))
            return result

    # ---- 各灯效 -------------------------------------------------------
    def _fx_custom(self, t, sf):
        out = self._new_out()
        if self.custom_colors:
            for k in KEYS:
                c = self.custom_colors.get(k.slot)
                if c:
                    out[k.slot] = [float(c[0]), float(c[1]), float(c[2])]
        else:
            for k in KEYS:
                c = self._ramp(k.u)
                out[k.slot] = [float(c[0]), float(c[1]), float(c[2])]
        return out

    def _fx_rainbow(self, t, sf):
        out = self._new_out()
        for k in KEYS:
            h = (k.u * 0.58 + k.v * 0.22 + t * 0.11) % 1.0
            c = hsv_to_rgb(h, 1.0, 1.0)
            out[k.slot] = [float(c[0]), float(c[1]), float(c[2])]
        return out

    def _fx_linear_gradient(self, t, sf):
        out = self._new_out()
        for k in KEYS:
            p = k.u if not self.direction else 1.0 - k.u
            c = self._ramp(p)
            out[k.slot] = [float(c[0]), float(c[1]), float(c[2])]
        return out

    def _fx_constant(self, t, sf):
        out = self._new_out()
        c = self._event_color(0)
        for k in KEYS:
            out[k.slot] = [float(c[0]), float(c[1]), float(c[2])]
        return out

    def _fx_breath(self, t, sf):
        out = self._new_out()
        c = self._event_color(0)
        b = 0.5 + 0.5 * math.sin(t * 2.2 * sf)
        b = 0.06 + 0.94 * (b ** 1.6)
        for k in KEYS:
            out[k.slot] = [c[0] * b, c[1] * b, c[2] * b]
        return out

    def _fx_disco(self, t, sf):
        out = self._new_out()
        beat = math.floor(t * 4.0 * sf)
        for k in KEYS:
            rnd = _hash01(k.slot, beat)
            c = self._palette_at(rnd) if len(self.palette) > 1 else self._party_color(rnd + k.slot * 0.13, t)
            pulse = 0.35 + 0.65 * (0.5 + 0.5 * math.sin(2.0 * math.pi * (t * 5.5 * sf + rnd * 3.0)))
            out[k.slot] = [c[0] * pulse, c[1] * pulse, c[2] * pulse]
        return out

    def _fx_wave(self, t, sf, horizontal: bool):
        out = self._new_out()
        for k in KEYS:
            p = k.u if horizontal else k.v
            if self.direction:
                p = 1.0 - p
            phase = p * 3.0 - t * 0.85 * sf
            wave = (0.5 + 0.5 * math.cos(2.0 * math.pi * phase)) ** 2
            hue = (p * 0.95 - t * 0.20 * sf) % 1.0
            v = 0.14 + 0.86 * wave
            c = hsv_to_rgb(hue, 0.88, v)
            out[k.slot] = [float(c[0]), float(c[1]), float(c[2])]
        return out

    def _fx_center_spread(self, t, sf):
        out = self._new_out()
        sign = 1.0 if not self.direction else -1.0
        for k in KEYS:
            dx, dy = k.cx - CENTER_X, k.cy - CENTER_Y
            r = min(1.0, math.hypot(dx, dy) / MAX_RADIUS)
            phase = r * 3.2 - sign * t * 0.85 * sf
            wave = (0.5 + 0.5 * math.cos(2.0 * math.pi * phase)) ** 2
            hue = (r * 0.95 + t * 0.08 * sf) % 1.0
            v = 0.12 + 0.88 * wave
            c = hsv_to_rgb(hue, 0.88, v)
            out[k.slot] = [float(c[0]), float(c[1]), float(c[2])]
        return out

    def _fx_star_twinkle(self, t, sf):
        out = self._new_out()
        base = scale(self._event_color(0), 0.035)
        for k in KEYS:
            r1, r2, r3, r4 = self.twinkle[k.slot]
            p1 = (t * 0.55 * sf + r1 * 7.0) % 1.0
            p2 = (t * 0.31 * sf + r2 * 5.0) % 1.0
            b1 = max(0.0, math.sin(math.pi * p1)) ** 10
            b2 = (max(0.0, math.sin(math.pi * p2)) ** 14) * 0.75
            b = max(b1, b2)
            c = self._palette_at(r3) if len(self.palette) > 1 else mix(self.primary, (255, 255, 255), 0.35)
            r, g, bl = base
            out[k.slot] = [
                r + c[0] * b,
                g + c[1] * b,
                bl + c[2] * b,
            ]
        return out

    def _fx_center_spin(self, t, sf):
        out = self._new_out()
        sign = 1.0 if not self.direction else -1.0
        for k in KEYS:
            dx, dy = k.cx - CENTER_X, k.cy - CENTER_Y
            ang = math.atan2(dy, dx) / (2.0 * math.pi)
            r = min(1.0, math.hypot(dx, dy) / MAX_RADIUS)
            hue = (ang + r * 0.72 + sign * t * 0.14 * sf) % 1.0
            wave = (0.5 + 0.5 * math.cos(2.0 * math.pi * (r * 2.5 - sign * t * 0.38 * sf))) ** 2
            v = 0.28 + 0.72 * wave
            c = hsv_to_rgb(hue, 0.94, v)
            out[k.slot] = [float(c[0]), float(c[1]), float(c[2])]
        return out

    def _fx_bottom_up(self, t, sf):
        out = self._new_out()
        pos = 0.5 - 0.5 * math.cos(t * 1.15 * sf)
        for k in KEYS:
            phase = k.v - pos
            band = (0.5 + 0.5 * math.cos(2.0 * math.pi * phase)) ** 2
            hue = (k.v * 0.82 + pos * 0.35 + t * 0.03) % 1.0
            v = 0.10 + 0.90 * band
            c = hsv_to_rgb(hue, 0.9, v)
            out[k.slot] = [float(c[0]), float(c[1]), float(c[2])]
        return out

    def _fx_recip_rebound(self, t, sf):
        out = self._new_out()
        p = (t * 0.55 * sf) % 2.0
        pos = p if p <= 1.0 else 2.0 - p
        for k in KEYS:
            d = abs(k.v - pos)
            band = max(0.0, 1.0 - d * 4.5) ** 2
            hue = (k.v * 0.82 + t * 0.04) % 1.0
            v = 0.10 + 0.90 * band
            c = hsv_to_rgb(hue, 0.9, v)
            out[k.slot] = [float(c[0]), float(c[1]), float(c[2])]
        return out

    def _fx_key_ripple(self, t, sf, now):
        out = self._new_out()
        base = scale(self.primary, 0.035)
        for k in KEYS:
            out[k.slot] = [float(base[0]), float(base[1]), float(base[2])]
        # 清掉过期波纹
        self.ripples = [r for r in self.ripples if now - r[2] < 1.5]
        for ox, oy, t0, color in self.ripples:
            age = now - t0
            if age < 0:
                continue
            fade = max(0.0, 1.0 - age / 1.5) ** 1.5
            radius = age * 7.8 * sf
            for ring_i, lag in enumerate((0.0, 0.85)):
                rr = radius - lag
                if rr < 0:
                    continue
                amp = fade * (1.0 if ring_i == 0 else 0.55)
                for k in KEYS:
                    d = math.hypot(k.cx - ox, k.cy - oy)
                    band = math.exp(-((d - rr) / 0.58) ** 2)
                    if band > 0.015:
                        self._put(out, k.slot, color, amp * band)
            # 按下点的白芯
            if age < 0.22:
                k0 = None
                for k in KEYS:
                    if abs(k.cx - ox) < 0.05 and abs(k.cy - oy) < 0.05:
                        k0 = k
                        break
                if k0:
                    self._put(out, k0.slot, (255, 255, 255), (1.0 - age / 0.22) * 0.8)
        return out

    def _fx_solid_ripple(self, t, sf):
        out = self._new_out()
        base = scale(self._event_color(0), 0.32)
        accent = self._palette_at(0.35) if len(self.palette) > 1 else mix(self.primary, (255, 255, 255), 0.55)
        for k in KEYS:
            out[k.slot] = [float(base[0]), float(base[1]), float(base[2])]
        for j in range(4):
            radius = (t * 3.6 * sf + j * 2.5) % 10.0
            if radius <= 0.05:
                continue
            fade = max(0.0, 1.0 - radius / 10.5)
            for k in KEYS:
                d = math.hypot(k.cx - CENTER_X, k.cy - CENTER_Y)
                band = math.exp(-((d - radius) / 0.62) ** 2) * fade
                if band > 0.015:
                    self._put(out, k.slot, accent, band * 0.95)
        return out

    def _fx_key_trail(self, t, sf, now):
        out = self._new_out()
        base = scale(self.primary, 0.025)
        for k in KEYS:
            out[k.slot] = [float(base[0]), float(base[1]), float(base[2])]
        self.presses = [p for p in self.presses if now - p["t"] < 4.0]
        for p in self.presses:
            age = now - p["t"]
            if age < 0:
                continue
            own = math.exp(-age * (1.15 + 0.35 * sf))
            color = p["color"]
            for k in KEYS:
                if k.slot == p["slot"]:
                    self._put(out, k.slot, color, own)
                    if age < 0.12:
                        self._put(out, k.slot, (255, 255, 255), (1.0 - age / 0.12) * 0.45)
                else:
                    d = math.hypot(k.cx - p["x"], k.cy - p["y"])
                    if d < 1.65:
                        spill = math.exp(-age * (2.8 + 0.5 * sf)) * max(0.0, 1.0 - d / 1.65) ** 1.5
                        if spill > 0.015:
                            self._put(out, k.slot, color, 0.45 * spill)
        return out

    def _draw_bursts(self, out, bursts, now, base_scale=0.02):
        for k in KEYS:
            base = scale(self.primary, base_scale)
            out[k.slot] = [float(base[0]), float(base[1]), float(base[2])]
        live = []
        for b in bursts:
            age = now - b["t"]
            if age < 0:
                live.append(b)
                continue
            if age > 1.7:
                continue
            live.append(b)
            for p in b["particles"]:
                if age >= p["life"]:
                    continue
                x = b["x"] + p["vx"] * age
                y = b["y"] + p["vy"] * age + 0.55 * age * age
                # 投影到最近的两个键，形成柔和的落点
                best = []
                for k in KEYS:
                    d = math.hypot(k.cx - x, k.cy - y)
                    if d < 1.35:
                        best.append((d, k))
                best.sort(key=lambda z: z[0])
                fade = (1.0 - age / p["life"]) ** 2 * p["bright"]
                for d, k in best[:2]:
                    w = max(0.0, 1.0 - d / 1.15)
                    if w > 0:
                        self._put(out, k.slot, p["color"], fade * w * (1.0 if d < 0.55 else 0.5))
            # 爆点初始闪光
            if age < 0.16:
                for k in KEYS:
                    d = math.hypot(k.cx - b["x"], k.cy - b["y"])
                    if d < 0.9:
                        self._put(out, k.slot, (255, 255, 255), (1.0 - age / 0.16) * (1.0 - d / 0.9) * 0.7)
        return live

    def _fx_key_firework(self, t, sf, now):
        out = self._new_out()
        self.bursts = self._draw_bursts(out, self.bursts, now, base_scale=0.02)
        return out

    def _fx_key_beam(self, t, sf, now):
        out = self._new_out()
        base = scale(self.primary, 0.025)
        for k in KEYS:
            out[k.slot] = [float(base[0]), float(base[1]), float(base[2])]
        live = []
        for b in self.beams:
            age = now - b["t"]
            if age < 0:
                live.append(b)
                continue
            if age > 1.15:
                continue
            live.append(b)
            fade = max(0.0, 1.0 - age / 1.15) ** 2
            color = b["color"]
            for k in KEYS:
                if abs(k.cx - b["x"]) <= 0.58:
                    # 靠近按下行的键最亮，整列形成光柱
                    falloff = 0.42 + 0.58 * math.exp(-abs(k.cy - b["y"]) * 0.38)
                    self._put(out, k.slot, color, fade * falloff)
                    if age < 0.14 and abs(k.cy - b["y"]) < 0.6:
                        self._put(out, k.slot, (255, 255, 255), (1.0 - age / 0.14) * 0.5)
        self.beams = live
        return out

    def _fx_diag_flow(self, t, sf):
        out = self._new_out()
        for k in KEYS:
            phase = k.u * 0.82 + k.v * 0.58 - t * 0.55 * sf
            band = (0.5 + 0.5 * math.cos(2.0 * math.pi * phase * 2.0)) ** 3
            hue = (k.u * 0.38 + k.v * 0.52 + t * 0.06 * sf) % 1.0
            v = 0.10 + 0.90 * band
            c = hsv_to_rgb(hue, 0.9, v)
            out[k.slot] = [float(c[0]), float(c[1]), float(c[2])]
        return out

    def _fx_laser_rain(self, t, sf):
        out = self._new_out()
        base = scale(self.primary, 0.02)
        for k in KEYS:
            out[k.slot] = [float(base[0]), float(base[1]), float(base[2])]
        trail = 0.24
        for k in KEYS:
            col = max(0, min(15, int(round(k.u * 15.0))))
            rnd = self.col_rand.get(col, 0.0)
            head = ((t * 0.72 * sf + rnd * 1.25) % 1.30) - 0.15
            d = head - k.v
            if 0.0 <= d < trail:
                inten = (1.0 - d / trail) ** 2
                c = self._palette_at(col / 15.0) if len(self.palette) > 1 else self._party_color(col * 0.19 + 0.08, t)
                self._put(out, k.slot, c, inten)
                if d < 0.045:
                    self._put(out, k.slot, (255, 255, 255), inten * 0.55)
        return out

    def _fx_dot_twinkle(self, t, sf):
        out = self._new_out()
        base = scale(self.primary, 0.03)
        for k in KEYS:
            out[k.slot] = [float(base[0]), float(base[1]), float(base[2])]
        step = t * 2.8 * sf
        cell = math.floor(step)
        frac = step - cell
        for k in KEYS:
            for off, gain, decay in ((0, 1.0, 1.0), (-1, 0.55, 1.35)):
                rnd = _hash01(k.slot, cell + off, 5.0)
                if rnd > 0.78:
                    age = frac + (0.0 if off == 0 else 0.55)
                    if age > 1.0:
                        continue
                    inten = (1.0 - age) ** 2 * gain
                    c = self._palette_at(_hash01(k.slot, cell + off, 8.0)) if len(self.palette) > 1 else mix(self.primary, (255, 255, 255), 0.4)
                    self._put(out, k.slot, c, inten)
        return out

    def _fx_fireworks(self, t, sf, now):
        out = self._new_out()
        interval = 0.88 / max(sf, 0.1)
        # 自动放烟花（独立于按键）
        if t - self.last_firework_spawn >= interval:
            self.last_firework_spawn = t
            if len(self.bursts) < 6:
                x = self.rng.uniform(2.0, 16.0)
                y = self.rng.uniform(1.6, 5.8)
                color = self._party_color(self.rng.random(), t)
                self._spawn_burst(x, y, now, color, count=26, power=1.0)
        self.bursts = self._draw_bursts(out, self.bursts, now, base_scale=0.02)
        return out

    def _fx_triangle_bounce(self, t, sf):
        out = self._new_out()
        p = (t * 0.40 * sf) % 2.0
        pos = p if p <= 1.0 else 2.0 - p
        for k in KEYS:
            d = abs(k.u - pos)
            band = max(0.0, 1.0 - d * 3.4) ** 2
            hue = (k.u * 0.85 - t * 0.06 * sf) % 1.0
            v = 0.09 + 0.91 * band
            c = hsv_to_rgb(hue, 0.9, v)
            out[k.slot] = [float(c[0]), float(c[1]), float(c[2])]
        return out


# ---------------------------------------------------------------------------
# 系统级按键轮询（Windows GetAsyncKeyState）
# ---------------------------------------------------------------------------
class KeyPoller(threading.Thread):
    """无需独占键盘 HID，系统级检测按键按下并通知引擎。"""

    def __init__(self, engine: LightEngine, poll_hz: int = 500):
        super().__init__(name="g75-key-poller", daemon=True)
        self.engine = engine
        self.interval = 1.0 / max(50, min(2000, int(poll_hz)))
        self._stop_event = threading.Event()
        self.available = sys.platform == "win32"
        self._user32 = None
        self._state: dict[int, bool] = {}
        if self.available:
            try:
                import ctypes

                self._user32 = ctypes.windll.user32
            except Exception:
                self.available = False

    def stop(self):
        self._stop_event.set()

    def run(self):
        if not self.available or self._user32 is None:
            return
        vk_items = list(VK_TO_SLOTS.items())
        while not self._stop_event.is_set():
            now = self.engine.now()
            for vk, slots in vk_items:
                down = bool(self._user32.GetAsyncKeyState(vk) & 0x8000)
                was = self._state.get(vk, False)
                if down and not was:
                    for slot in slots:
                        self.engine.note_press(slot, now)
                self._state[vk] = down
            time.sleep(self.interval)


if __name__ == "__main__":
    # 简单自测：打印灯效目录
    print("G75 V2 主机端灯效引擎")
    for e in EFFECT_LIST:
        caps = "".join(ch if ok else "-" for ch, ok in zip("BSDC", e.caps))
        print(f"{e.id:2d}  {e.zh:6s}  {e.en:16s}  {caps}")
