#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""G75 V2 光效引擎 —— 命令行与图形界面入口。

用法示例：
    python g75_light.py --list
    python g75_light.py --probe
    python g75_light.py --effect 按键涟漪 --color "#5FE3F2" --brightness 75
    python g75_light.py --gui
"""
from __future__ import annotations

import argparse
import json
import os
import queue
import sys
import threading
import time
from pathlib import Path
from typing import Optional

from g75_engine import (
    DEFAULT_FPS,
    EFFECT_BY_ID,
    EFFECT_LIST,
    EFFECT_ORDER,
    FRAME_HEADER,
    KEYS,
    KEYS_BY_SLOT,
    LED_COUNT,
    MAX_FPS,
    PID_G75_V2_BY,
    PID_G87_V2_2G,
    PRESET_ORDER,
    REPORT_ID,
    VID,
    LightEngine,
    KeyPoller,
    hex_to_rgb,
    resolve_effect,
    rgb_hex,
)

try:
    import hid
except Exception as exc:  # pragma: no cover
    hid = None
    _HID_IMPORT_ERROR = exc
else:
    _HID_IMPORT_ERROR = None

HERE = Path(__file__).resolve().parent
STATE_FILE = HERE / "g75_light_state.json"

# CZ/GLW 默认多色序列（来自 M HUB 灯效引擎）
CZ_PALETTE = ["#FE0303", "#04C1FF", "#FEF605", "#FFA003", "#FD3BE8", "#0466D9", "#03FF04"]
DEFAULT_COLOR = "#5FE3F2"
FEATURE_PAYLOAD_LEN = 519

DIRECTION_LABELS = {
    2: ("从左到右", "从右到左"),
    6: ("从左向右", "从右向左"),
    7: ("从上到下", "从下到上"),
    8: ("从内向外", "从外向内"),
    10: ("逆时针", "顺时针"),
}


# ---------------------------------------------------------------------------
# 设备与协议
# ---------------------------------------------------------------------------
class G75Device:
    """MCHOSE G75 V2 (BY Tech, 0x3837:0x3016) 配置接口。"""

    def __init__(self):
        self.dev = None
        self.path: Optional[bytes] = None
        self.original_type: Optional[int] = None
        self.original_mode: Optional[int] = None

    # ---- 发现 ---------------------------------------------------------
    @staticmethod
    def find_path():
        if hid is None:
            return None
        candidates = []
        for d in hid.enumerate(VID):
            if d.get("product_id") != PID_G75_V2_BY:
                continue
            if d.get("interface_number") != 1:
                continue
            if d.get("usage_page") != 0xFF00 or d.get("usage") != 1:
                continue
            candidates.append(d)
        # 其中只有 report id 6 的集合有 519 字节 feature report
        best = None
        for d in candidates:
            try:
                h = hid.device()
                h.open_path(d["path"])
                desc = bytes(h.get_report_descriptor())
                h.close()
            except Exception:
                continue
            # 39 字节描述符：85 06 ... 96 07 02 b1 02（519 字节 feature）
            if len(desc) == 39 and desc.startswith(b"\x06\x00\xff"):
                best = d
                break
            if best is None and "Col06" in d["path"].decode("utf-8", "ignore"):
                best = d
            if best is None:
                best = d
        return best["path"] if best else None

    @staticmethod
    def enumerate_mchose():
        if hid is None:
            return []
        rows = []
        seen = set()
        for d in hid.enumerate(VID):
            key = (
                d.get("product_id"),
                d.get("interface_number"),
                d.get("usage_page"),
                d.get("usage"),
                d.get("product_string"),
            )
            if key in seen:
                continue
            seen.add(key)
            rows.append(
                {
                    "pid": d.get("product_id"),
                    "iface": d.get("interface_number"),
                    "page": d.get("usage_page"),
                    "usage": d.get("usage"),
                    "product": d.get("product_string"),
                    "manufacturer": d.get("manufacturer_string"),
                }
            )
        return sorted(rows, key=lambda r: (r["product"] or "", r["pid"] or 0, r["iface"] or 0, r["page"] or 0))

    # ---- 生命周期 -----------------------------------------------------
    def open(self):
        if hid is None:
            raise RuntimeError(f"缺少 Python hid 模块: {_HID_IMPORT_ERROR}")
        path = self.find_path()
        if not path:
            raise RuntimeError("未找到 MCHOSE G75 V2（VID 0x3837 / PID 0x3016）；请确认使用 USB 有线连接")
        self.dev = hid.device()
        self.dev.open_path(path)
        self.path = path
        return self

    def close(self):
        if self.dev is not None:
            try:
                self.dev.close()
            except Exception:
                pass
        self.dev = None

    # ---- feature report ----------------------------------------------
    def _send_feature(self, payload: bytes):
        if len(payload) > FEATURE_PAYLOAD_LEN:
            raise ValueError(f"feature payload 过长: {len(payload)}")
        data = bytes([REPORT_ID]) + bytes(payload) + bytes(FEATURE_PAYLOAD_LEN - len(payload))
        ret = self.dev.send_feature_report(data)
        if ret is None or ret < 0:
            raise OSError("send_feature_report 失败")
        return ret

    def read_performance(self) -> bytes:
        """读取 G75 V2 的 134 字节性能/灯效配置块（原始 136 字节含报告头）。"""
        cmd = bytearray(FEATURE_PAYLOAD_LEN)
        cmd[0:7] = bytes([0x84, 0x00, 0x00, 0x01, 0x00, 0x80, 0x00])
        last_err = None
        for _ in range(4):
            try:
                self._send_feature(cmd)
                time.sleep(0.07)
                raw = bytes(self.dev.get_feature_report(REPORT_ID, 520))
                if len(raw) >= 136 and raw[0] == REPORT_ID and raw[1] == 0x84:
                    return raw
                last_err = RuntimeError(f"意外回包: {raw[:8].hex(' ')}")
            except Exception as exc:
                last_err = exc
            time.sleep(0.06)
        raise RuntimeError(f"读取灯光配置失败: {last_err}")

    def parse_light(self, raw: bytes) -> tuple[int, int]:
        return int(raw[17]), int(raw[18])

    def read_battery(self) -> Optional[tuple[int, int]]:
        cmd = bytearray(FEATURE_PAYLOAD_LEN)
        cmd[0:7] = bytes([0x87, 0x00, 0x00, 0x01, 0x00, 0x02, 0x00])
        try:
            self._send_feature(cmd)
            time.sleep(0.06)
            raw = bytes(self.dev.get_feature_report(REPORT_ID, 520))
            if len(raw) >= 10 and raw[0] == REPORT_ID and raw[1] == 0x87:
                return raw[8] & 0x7F, raw[9] & 0x0F
        except Exception:
            pass
        return None

    def set_mode(self, mode: int, light_type: int = 0) -> tuple[int, int]:
        """0x04 setPerformance：只改 lightType/lightMode，其他字段原样保留。"""
        raw = self.read_performance()
        payload = bytearray(FEATURE_PAYLOAD_LEN)
        payload[0] = 0x04
        payload[1:135] = raw[2:136]
        payload[16] = light_type & 0xFF
        payload[17] = mode & 0xFF
        self._send_feature(payload)
        time.sleep(0.10)
        verify = self.read_performance()
        return self.parse_light(verify)

    def stream_frame(self, colors):
        """发送 0x08 实时覆盖帧；colors 为 126 个 (r,g,b)。"""
        if self.dev is None:
            raise RuntimeError("设备未打开")
        payload = bytearray(FEATURE_PAYLOAD_LEN)
        payload[0:7] = FRAME_HEADER
        base = 7
        for slot in range(LED_COUNT):
            r, g, b = colors[slot]
            pos = base + slot * 3
            payload[pos] = r & 0xFF
            payload[pos + 1] = g & 0xFF
            payload[pos + 2] = b & 0xFF
        self._send_feature(payload)

    # ---- 状态保存 / 恢复 ---------------------------------------------
    def save_state(self, light_type: int, light_mode: int):
        STATE_FILE.write_text(
            json.dumps(
                {
                    "saved_at": time.time(),
                    "product": "MCHOSE G75 V2",
                    "pid": PID_G75_V2_BY,
                    "light_type": int(light_type),
                    "light_mode": int(light_mode),
                },
                ensure_ascii=False,
                indent=2,
            ),
            encoding="utf-8",
        )

    def remember_original(self):
        raw = self.read_performance()
        self.original_type, self.original_mode = self.parse_light(raw)
        self.save_state(self.original_type, self.original_mode)
        return self.original_type, self.original_mode

    def restore_original(self, clear_file: bool = True):
        if self.original_mode is None:
            return None
        result = self.set_mode(self.original_mode, self.original_type or 0)
        self.original_mode = None
        self.original_type = None
        if clear_file:
            try:
                STATE_FILE.unlink()
            except FileNotFoundError:
                pass
        return result


def restore_saved_state() -> tuple[int, int]:
    """--restore：从状态文件恢复之前保存的灯效模式。"""
    if not STATE_FILE.exists():
        raise RuntimeError("没有找到 g75_light_state.json，无需恢复")
    data = json.loads(STATE_FILE.read_text(encoding="utf-8"))
    dev = G75Device().open()
    try:
        result = dev.set_mode(int(data["light_mode"]), int(data["light_type"]))
        if result != (int(data["light_type"]), int(data["light_mode"])):
            raise RuntimeError(f"恢复后回读不一致: {result}")
        STATE_FILE.unlink()
        return result
    finally:
        dev.close()


# ---------------------------------------------------------------------------
# 命令行
# ---------------------------------------------------------------------------
def parse_palette(text: str) -> Optional[list[str]]:
    if not text:
        return None
    parts = [p.strip() for p in text.replace(" ", ",").split(",") if p.strip()]
    for p in parts:
        hex_to_rgb(p)
    return parts or None


def load_custom_colors(path: str) -> dict[int, tuple[int, int, int]]:
    data = json.loads(Path(path).read_text(encoding="utf-8-sig"))
    result: dict[int, tuple[int, int, int]] = {}
    label_to_slot = {k.label: k.slot for k in KEYS}
    for key, value in data.items():
        slot = None
        if isinstance(key, int):
            slot = key
        else:
            s = str(key).strip()
            if s.isdigit():
                slot = int(s)
            elif s in label_to_slot:
                slot = label_to_slot[s]
            elif s.lower() in {k.label.lower(): k.slot for k in KEYS}:
                slot = next(k.slot for k in KEYS if k.label.lower() == s.lower())
        if slot is None or slot not in KEYS_BY_SLOT:
            continue
        result[slot] = hex_to_rgb(value)
    return result


def cmd_list():
    print("G75 V2 主机端灯效目录（对齐 G87 V2 / CZ 平台 light-0..22）")
    print("编号  中文名       英文名              亮度 速度 方向 颜色")
    for info in EFFECT_LIST:
        caps = "  ".join("Y" if c else "-" for c in info.caps)
        print(f" {info.id:2d}   {info.zh:<8s}  {info.en:<18s}  {caps}")
    print("\n界面显示顺序（与 G87 V2 一致）:", ", ".join(f"{i}:{EFFECT_BY_ID[i].zh}" for i in EFFECT_ORDER))


def cmd_probe():
    rows = G75Device.enumerate_mchose()
    print("== 当前 MCHOSE HID 设备 ==")
    if not rows:
        print("未发现 MCHOSE 设备")
    for r in rows:
        print(
            f"  {r['product']!r:30s} PID=0x{r['pid']:04X} iface={r['iface']} "
            f"page=0x{r['page']:04X} usage=0x{r['usage']:04X} ({r['manufacturer']})"
        )
    print("\n== 目标：G75 V2 (BY Tech) ==")
    path = G75Device.find_path()
    if not path:
        print("  未找到 VID 0x3837 / PID 0x3016 的 G75 V2 配置接口。")
        if any(r["pid"] == PID_G87_V2_2G for r in rows):
            print("  检测到 G87 V2 2.4G (PID 0x3033)：它走 CZ/GLW 协议，原生支持 light-0..22。")
        return 0
    print(f"  配置接口: {path.decode('utf-8', 'ignore')}")
    dev = G75Device().open()
    try:
        raw = dev.read_performance()
        lt, lm = dev.parse_light(raw)
        print(f"  当前 lightType={lt}, lightMode={lm}")
        print("  性能块:", raw[:32].hex(" "))
        bat = dev.read_battery()
        if bat:
            print(f"  电池: {bat[0]}%  chargeStatus=0x{bat[1]:X}")
    finally:
        dev.close()
    return 0


def run_cli(args) -> int:
    info = resolve_effect(args.effect)
    palette = parse_palette(args.colors)
    custom = load_custom_colors(args.custom_file) if args.custom_file else None
    if getattr(args, "test_mapping", False):
        info = EFFECT_BY_ID[0]
        custom = {0: (255, 0, 0), 8: (0, 255, 0), 35: (0, 0, 255), 81: (255, 255, 0)}
        if args.duration <= 0:
            args.duration = 5.0
    engine = LightEngine(
        effect=info,
        color=args.color if args.color else (palette[0] if palette else DEFAULT_COLOR),
        palette=palette,
        brightness=args.brightness,
        speed=args.speed,
        direction=args.direction,
        fps=args.fps,
        custom_colors=custom,
    )
    device: Optional[G75Device] = None
    poller: Optional[KeyPoller] = None
    exit_code = 0
    started = time.monotonic()
    frames = 0
    render_time = 0.0
    send_time = 0.0
    try:
        if not args.dry_run:
            device = G75Device().open()
            ot, om = device.remember_original()
            got_type, got_mode = device.set_mode(11, 0)
            if (got_type, got_mode) != (0, 11):
                raise RuntimeError(f"无法把键盘切到实时覆盖模式（回读 lightType={got_type} lightMode={got_mode}）")
            print(f"[设备] G75 V2 已连接；原灯效 {om} → 实时覆盖模式 11")
        else:
            print(f"[模拟] {info.zh} ({info.en}); 不写入硬件")
        if not args.no_keys:
            poller = KeyPoller(engine)
            if poller.available:
                poller.start()
            else:
                print("[提示] 当前系统不支持全局按键轮询；按键触发类灯效将不会响应打字")
        print(f"[灯效] {info.zh} / {info.en} | 亮度 {args.brightness} | 速度 {args.speed} | 方向 {args.direction} | {args.fps} fps")
        if not args.dry_run:
            print("       按 Ctrl+C 退出并恢复键盘原来的灯效模式。")
        else:
            print("       dry-run 只测渲染；Ctrl+C 退出。")

        next_t = time.monotonic()
        while True:
            now = time.monotonic()
            if args.duration > 0 and now - started >= args.duration:
                break
            t0 = time.perf_counter()
            colors = engine.render(engine.now())
            render_time += time.perf_counter() - t0
            if device is not None:
                t1 = time.perf_counter()
                device.stream_frame(colors)
                send_time += time.perf_counter() - t1
            frames += 1
            next_t += 1.0 / max(5, min(MAX_FPS, args.fps))
            delay = next_t - time.monotonic()
            if delay > 0:
                time.sleep(delay)
            else:
                next_t = time.monotonic()
    except KeyboardInterrupt:
        print("\n[退出] 收到 Ctrl+C")
    except Exception as exc:
        print(f"[错误] {exc}", file=sys.stderr)
        exit_code = 1
    finally:
        if poller is not None:
            poller.stop()
        if device is not None:
            try:
                result = device.restore_original()
                if result is not None:
                    print(f"[恢复] 已恢复原灯效模式（回读 lightType={result[0]} lightMode={result[1]}）")
            except Exception as exc:
                print(f"[警告] 恢复原灯效失败: {exc}", file=sys.stderr)
                print("[警告] 稍后可用 python g75_light.py --restore 再试", file=sys.stderr)
            finally:
                device.close()
        elapsed = max(1e-6, time.monotonic() - started)
        print(
            f"[统计] 帧数 {frames}，实际 {frames / elapsed:.1f} fps，"
            f"渲染平均 {render_time / max(1, frames) * 1000:.2f} ms，"
            f"发送平均 {send_time / max(1, frames) * 1000:.2f} ms"
        )
    return exit_code


# ---------------------------------------------------------------------------
# 图形界面
# ---------------------------------------------------------------------------
class G75LightApp:
    def __init__(self, args):
        import tkinter as tk
        from tkinter import colorchooser, font as tkfont  # noqa: F401

        self.tk = tk
        self.colorchooser = colorchooser
        self.args = args
        palette = parse_palette(args.colors)
        custom = load_custom_colors(args.custom_file) if args.custom_file else None
        self.engine = LightEngine(
            effect=args.effect,
            color=args.color if args.color else (palette[0] if palette else DEFAULT_COLOR),
            palette=palette,
            brightness=args.brightness,
            speed=args.speed,
            direction=args.direction,
            fps=args.fps,
            custom_colors=custom,
        )
        self.multi_color = bool(palette)
        self.initial_palette = palette
        self.color_value = rgb_hex(self.engine.primary)
        self.frame_lock = threading.Lock()
        self.latest_frame = None
        self.msg_queue: queue.Queue[str] = queue.Queue()
        self.hw_thread: Optional[threading.Thread] = None
        self.hw_stop: Optional[threading.Event] = None
        self.hw_running = False
        self.key_poller: Optional[KeyPoller] = None

        self.root = tk.Tk()
        self.root.title("G75 V2 光效引擎 · G87 V2 同款 22 种灯效")
        sw, sh = self.root.winfo_screenwidth(), self.root.winfo_screenheight()
        win_w = max(1020, min(1180, sw - 60))
        win_h = max(720, min(960, sh - 70))
        self.root.geometry(f"{win_w}x{win_h}")
        self.root.minsize(1020, 700)
        self.root.configure(bg="#F4F4F6")
        self.root.protocol("WM_DELETE_WINDOW", self.on_close)

        self.font_title = ("Microsoft YaHei UI", 15, "bold")
        self.font_body = ("Microsoft YaHei UI", 10)
        self.font_small = ("Microsoft YaHei UI", 9)
        self.font_btn = ("Microsoft YaHei UI", 11)
        self.rect_ids: dict[int, int] = {}
        self.text_ids: dict[int, int] = {}
        self.effect_buttons: dict[int, "tk.Button"] = {}
        self._build_ui()
        self._init_preview_items()
        self._select_effect(self.engine.effect.id, initial=True)
        self._refresh_device_status()
        if not getattr(args, "no_keys", False):
            self.key_poller = KeyPoller(self.engine)
            if self.key_poller.available:
                self.key_poller.start()
        self.root.after(40, self._tick)
        self.root.after(80, self._drain_messages)

    # ---- 设备状态 -----------------------------------------------------
    def _refresh_device_status(self):
        path = G75Device.find_path()
        if path:
            self.status_var.set("已检测到 G75 V2（PID 0x3016）。点击“启动到键盘”开始输出。")
        else:
            self.status_var.set("未检测到 G75 V2（PID 0x3016）。当前仅预览；接好 USB 后点击“启动到键盘”。")

    def _drain_messages(self):
        try:
            while True:
                msg = self.msg_queue.get_nowait()
                if isinstance(msg, tuple) and msg and msg[0] == "done":
                    self.hw_running = False
                    self.hw_thread = None
                    self.hw_btn.configure(text="启动到键盘")
                    self.latest_frame = None
                    if msg[1]:
                        current = self.status_var.get()
                        if not (current.startswith("硬件输出停止") or current.startswith("恢复原灯效失败")):
                            self.status_var.set(f"硬件输出已停止，共发送 {msg[2]} 帧。可用 --restore 恢复灯光模式。")
                    else:
                        self.status_var.set(f"已停止，共发送 {msg[2]} 帧，键盘灯光模式已恢复。")
                else:
                    self.status_var.set(str(msg))
        except queue.Empty:
            pass
        self.root.after(100, self._drain_messages)

    # ---- 界面搭建 -----------------------------------------------------
    def _build_ui(self):
        tk = self.tk
        header = tk.Frame(self.root, bg="#F4F4F6")
        header.pack(fill="x", padx=22, pady=(16, 8))
        tk.Label(header, text="G75 V2 光效引擎", font=self.font_title, bg="#F4F4F6", fg="#111111").pack(side="left")
        tk.Label(
            header,
            text="主机端实时覆盖 · 对齐 G87 V2 (CZ) light-0..22 · 25 fps",
            font=self.font_small,
            bg="#F4F4F6",
            fg="#777780",
        ).pack(side="left", padx=(14, 0), pady=(5, 0))

        body = tk.Frame(self.root, bg="#F4F4F6")
        body.pack(fill="x", padx=22, pady=(0, 8))
        body.columnconfigure(0, weight=1)
        body.columnconfigure(1, weight=0)

        # 左：键盘预览
        preview_card = tk.Frame(body, bg="#FFFFFF", highlightbackground="#E4E4E8", highlightthickness=1)
        preview_card.grid(row=0, column=0, sticky="nsew", padx=(0, 14))
        preview_card.rowconfigure(0, weight=1)
        preview_card.columnconfigure(0, weight=1)
        self.canvas = tk.Canvas(preview_card, bg="#FFFFFF", highlightthickness=0, height=245)
        self.canvas.grid(row=0, column=0, sticky="nsew", padx=8, pady=8)
        self.canvas.bind("<Configure>", self._on_canvas_resize)

        # 右：控制面板
        side = tk.Frame(body, bg="#FFFFFF", highlightbackground="#E4E4E8", highlightthickness=1, width=330, height=318)
        side.grid(row=0, column=1, sticky="nsew")
        side.grid_propagate(False)
        self.ctrl_parent = side
        tk.Label(side, text="灯效参数", font=("Microsoft YaHei UI", 12, "bold"), bg="#FFFFFF", fg="#111111").pack(
            anchor="w", padx=18, pady=(16, 6)
        )
        self.effect_title = tk.Label(side, text="", font=("Microsoft YaHei UI", 17, "bold"), bg="#FFFFFF", fg="#111111")
        self.effect_title.pack(anchor="w", padx=18)
        self.effect_sub = tk.Label(side, text="", font=self.font_small, bg="#FFFFFF", fg="#8A8A93")
        self.effect_sub.pack(anchor="w", padx=18, pady=(0, 12))

        # 颜色
        color_row = tk.Frame(side, bg="#FFFFFF")
        color_row.pack(fill="x", padx=18, pady=(2, 8))
        tk.Label(color_row, text="颜色", font=self.font_body, bg="#FFFFFF", fg="#333338", width=6, anchor="w").pack(side="left")
        self.color_btn = tk.Button(
            color_row,
            text=self.color_value,
            font=self.font_small,
            bg=self.color_value,
            fg="#111111",
            activebackground=self.color_value,
            relief="flat",
            bd=0,
            highlightthickness=0,
            padx=10,
            pady=4,
            command=self._pick_color,
        )
        self.color_btn.pack(side="left", padx=(4, 8))
        self.multi_var = self.tk.BooleanVar(value=self.multi_color)
        self.multi_chk = tk.Checkbutton(
            color_row,
            text="多色序列",
            variable=self.multi_var,
            command=self._toggle_multi,
            font=self.font_small,
            bg="#FFFFFF",
            fg="#333338",
            activebackground="#FFFFFF",
            highlightthickness=0,
        )
        self.multi_chk.pack(side="left")

        # 亮度
        self.bright_frame = tk.Frame(side, bg="#FFFFFF")
        self.bright_frame.pack(fill="x", padx=18, pady=(6, 0))
        self.bright_label = tk.Label(self.bright_frame, text=f"亮度  {self.engine.brightness}%", font=self.font_body, bg="#FFFFFF", fg="#333338")
        self.bright_label.pack(anchor="w")
        self.bright_scale = tk.Scale(
            self.bright_frame,
            from_=0,
            to=100,
            orient="horizontal",
            showvalue=False,
            resolution=1,
            bg="#FFFFFF",
            highlightthickness=0,
            troughcolor="#EAEAEE",
            activebackground="#1A1A1A",
            length=270,
            command=self._on_brightness,
        )
        self.bright_scale.set(self.engine.brightness)
        self.bright_scale.pack(anchor="w")

        # 速度
        self.speed_frame = tk.Frame(side, bg="#FFFFFF")
        self.speed_frame.pack(fill="x", padx=18, pady=(10, 0))
        self.speed_label = tk.Label(self.speed_frame, text=f"速度  {self.engine.speed} 档", font=self.font_body, bg="#FFFFFF", fg="#333338")
        self.speed_label.pack(anchor="w")
        self.speed_scale = tk.Scale(
            self.speed_frame,
            from_=1,
            to=5,
            orient="horizontal",
            showvalue=False,
            resolution=1,
            bg="#FFFFFF",
            highlightthickness=0,
            troughcolor="#EAEAEE",
            activebackground="#1A1A1A",
            length=270,
            command=self._on_speed,
        )
        self.speed_scale.set(self.engine.speed)
        self.speed_scale.pack(anchor="w")

        # 方向
        self.dir_row = tk.Frame(side, bg="#FFFFFF")
        self.dir_row.pack(fill="x", padx=18, pady=(12, 0))
        tk.Label(self.dir_row, text="方向", font=self.font_body, bg="#FFFFFF", fg="#333338", width=6, anchor="w").pack(side="left")
        self.dir_btn = tk.Button(
            self.dir_row,
            text="方向 0",
            font=self.font_small,
            bg="#ECECEF",
            fg="#111111",
            activebackground="#DCDCE1",
            relief="flat",
            bd=0,
            highlightthickness=0,
            padx=12,
            pady=5,
            command=self._toggle_direction,
        )
        self.dir_btn.pack(side="left", padx=(4, 0))

        # 硬件按钮
        self.hw_btn = tk.Button(
            side,
            text="启动到键盘",
            font=("Microsoft YaHei UI", 12, "bold"),
            bg="#1A1A1A",
            fg="#FFFFFF",
            activebackground="#333333",
            activeforeground="#FFFFFF",
            relief="flat",
            bd=0,
            highlightthickness=0,
            padx=18,
            pady=10,
            command=self._toggle_hardware,
        )
        self.hw_btn.pack(fill="x", padx=18, pady=(20, 8))
        self.status_var = self.tk.StringVar(value="")
        self.status_label = tk.Label(
            side,
            textvariable=self.status_var,
            font=self.font_small,
            bg="#FFFFFF",
            fg="#6B6B74",
            justify="left",
            wraplength=285,
        )
        self.status_label.pack(fill="x", padx=18, pady=(2, 4), anchor="w")

        # 底部：灯效按钮网格
        effects_card = tk.Frame(self.root, bg="#FFFFFF", highlightbackground="#E4E4E8", highlightthickness=1)
        effects_card.pack(fill="both", expand=True, padx=22, pady=(0, 18))
        top = tk.Frame(effects_card, bg="#FFFFFF")
        top.pack(fill="x", padx=16, pady=(12, 6))
        tk.Label(top, text="常规灯效", font=("Microsoft YaHei UI", 12, "bold"), bg="#FFFFFF", fg="#111111").pack(side="left")
        tk.Label(top, text="顺序与 G87 V2 驱动一致（含被旧界面隐藏的 0–22 全集）", font=self.font_small, bg="#FFFFFF", fg="#8A8A93").pack(side="left", padx=(10, 0))
        grid = tk.Frame(effects_card, bg="#FFFFFF")
        grid.pack(fill="both", expand=True, padx=14, pady=(0, 12))
        for c in range(3):
            grid.columnconfigure(c, weight=1, uniform="eff")
        for idx, eid in enumerate(EFFECT_ORDER):
            info = EFFECT_BY_ID[eid]
            r, c = divmod(idx, 3)
            btn = tk.Button(
                grid,
                text=info.zh,
                font=self.font_btn,
                bg="#ECECEF",
                fg="#111111",
                activebackground="#DCDCE1",
                activeforeground="#111111",
                relief="flat",
                bd=0,
                highlightthickness=0,
                padx=12,
                pady=4,
                command=lambda i=eid: self._select_effect(i),
            )
            btn.grid(row=r, column=c, sticky="nsew", padx=6, pady=4)
            self.effect_buttons[eid] = btn

    # ---- 预览绘制 -----------------------------------------------------
    def _on_canvas_resize(self, _event=None):
        self._init_preview_items()

    def _init_preview_items(self):
        try:
            w = max(300, self.canvas.winfo_width())
            h = max(200, self.canvas.winfo_height())
        except Exception:
            w, h = 700, 330
        self.canvas.delete("all")
        self.rect_ids.clear()
        self.text_ids.clear()
        from g75_engine import X0, X1, Y0, Y1

        scale = min((w - 24) / (X1 - X0), (h - 24) / (Y1 - Y0))
        ox = (w - (X1 - X0) * scale) / 2.0 - X0 * scale
        oy = (h - (Y1 - Y0) * scale) / 2.0 - Y0 * scale
        for k in KEYS:
            x0 = ox + k.x * scale + 1.5
            y0 = oy + k.y * scale + 1.5
            x1 = ox + (k.x + k.w) * scale - 1.5
            y1 = oy + (k.y + k.h) * scale - 1.5
            rid = self.canvas.create_rectangle(x0, y0, x1, y1, fill="#ECECEF", outline="#FFFFFF", width=2)
            tid = self.canvas.create_text(
                (x0 + x1) / 2.0,
                (y0 + y1) / 2.0,
                text=k.label if k.label != "Space" else "",
                font=("Segoe UI", max(7, int(scale * 0.27))),
                fill="#333333",
            )
            self.rect_ids[k.slot] = rid
            self.text_ids[k.slot] = tid

    def _update_preview(self, colors):
        if not colors or not self.rect_ids:
            return
        for k in KEYS:
            c = colors[k.slot]
            hexcol = rgb_hex(c)
            rid = self.rect_ids.get(k.slot)
            if rid:
                self.canvas.itemconfigure(rid, fill=hexcol)
            tid = self.text_ids.get(k.slot)
            if tid:
                lum = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
                self.canvas.itemconfigure(tid, fill="#FFFFFF" if lum < 120 else "#111111")

    # ---- 控件回调 -----------------------------------------------------
    def _select_effect(self, eid: int, initial: bool = False):
        info = self.engine.set_effect(eid)
        self._update_effect_styles()
        self.effect_title.configure(text=info.zh)
        self.effect_sub.configure(text=f"{info.en}  ·  light-{info.id}")
        # 能力禁用
        bright, speed, direction, color = info.caps
        self.bright_scale.configure(state="normal" if bright else "disabled")
        self.speed_scale.configure(state="normal" if speed else "disabled")
        self.color_btn.configure(state="normal" if color else "disabled")
        self.multi_chk.configure(state="normal" if color else "disabled")
        if direction:
            labels = DIRECTION_LABELS.get(info.id, ("方向 0", "方向 1"))
            self.dir_btn.configure(text=labels[self.engine.direction], state="normal", bg="#ECECEF")
        else:
            self.dir_btn.configure(text="方向 —", state="disabled", bg="#F0F0F2")
        if not initial:
            self._set_status(f"已选择：{info.zh}")

    def _update_effect_styles(self):
        cur = self.engine.effect.id
        for eid, btn in self.effect_buttons.items():
            if eid == cur:
                btn.configure(bg="#1A1A1A", fg="#FFFFFF", activebackground="#333333", activeforeground="#FFFFFF")
            else:
                btn.configure(bg="#ECECEF", fg="#111111", activebackground="#DCDCE1", activeforeground="#111111")

    def _pick_color(self):
        rgb, hexval = self.colorchooser.askcolor(color=self.color_value, title="选择颜色")
        if not hexval:
            return
        self.color_value = hexval.upper()
        self.color_btn.configure(text=self.color_value, bg=self.color_value, activebackground=self.color_value)
        palette = (self.initial_palette or CZ_PALETTE) if self.multi_var.get() else None
        self.engine.set_color(self.color_value, palette=palette)

    def _toggle_multi(self):
        self.multi_color = bool(self.multi_var.get())
        palette = (self.initial_palette or CZ_PALETTE) if self.multi_color else None
        self.engine.set_color(self.color_value, palette=palette)

    def _on_brightness(self, value):
        v = int(float(value))
        self.engine.set_params(brightness=v)
        self.bright_label.configure(text=f"亮度  {v}%")

    def _on_speed(self, value):
        v = int(float(value))
        self.engine.set_params(speed=v)
        self.speed_label.configure(text=f"速度  {v} 档")

    def _toggle_direction(self):
        if not self.engine.effect.caps[2]:
            return
        nd = 1 - self.engine.direction
        self.engine.set_params(direction=nd)
        labels = DIRECTION_LABELS.get(self.engine.effect.id, ("方向 0", "方向 1"))
        self.dir_btn.configure(text=labels[nd])

    def _set_status(self, text: str):
        self.status_var.set(text)

    # ---- 硬件输出线程 -------------------------------------------------
    def _toggle_hardware(self):
        if self.hw_thread is not None and self.hw_thread.is_alive():
            self._stop_hardware()
        else:
            self._start_hardware()

    def _start_hardware(self):
        if self.hw_thread is not None and self.hw_thread.is_alive():
            return
        self.hw_stop = threading.Event()
        self.hw_running = True
        self.hw_btn.configure(text="停止并恢复")
        self.hw_thread = threading.Thread(target=self._hw_worker, args=(self.hw_stop,), name="g75-hw", daemon=True)
        self.hw_thread.start()
        self._set_status("正在连接 G75 V2…")

    def _stop_hardware(self):
        if self.hw_thread is None:
            return
        if self.hw_stop is not None:
            self.hw_stop.set()
        self.hw_thread.join(timeout=2.5)
        self.hw_thread = None
        self.hw_running = False
        self.hw_btn.configure(text="启动到键盘")
        self.latest_frame = None
        self._set_status("已停止并恢复键盘灯光。")

    def _hw_worker(self, stop_event: threading.Event):
        dev = G75Device()
        frames = 0
        failed = False
        try:
            dev.open()
            orig_t, orig_m = dev.remember_original()
            got_t, got_m = dev.set_mode(11, 0)
            if (got_t, got_m) != (0, 11):
                raise RuntimeError(f"切到实时覆盖模式失败（回读 {got_t}/{got_m}）")
            self.msg_queue.put(f"G75 V2 实时输出中：原模式 {orig_m} → 11；按“停止并恢复”退出。")
            next_t = time.monotonic()
            while not stop_event.is_set():
                colors = self.engine.render(self.engine.now())
                with self.frame_lock:
                    self.latest_frame = colors
                dev.stream_frame(colors)
                frames += 1
                next_t += 1.0 / max(5, min(MAX_FPS, self.engine.fps))
                delay = next_t - time.monotonic()
                if delay > 0:
                    stop_event.wait(delay)
                else:
                    next_t = time.monotonic()
        except Exception as exc:
            failed = True
            self.msg_queue.put(f"硬件输出停止：{exc}")
        finally:
            restore_failed = False
            try:
                if dev.original_mode is not None:
                    dev.restore_original()
            except Exception as exc:
                restore_failed = True
                self.msg_queue.put(f"恢复原灯效失败：{exc}（可用 --restore 手动恢复）")
            dev.close()
            self.hw_running = False
            self.msg_queue.put(("done", bool(failed or restore_failed), frames))

    # ---- 主循环 --------------------------------------------------------
    def _tick(self):
        try:
            if self.hw_running:
                with self.frame_lock:
                    colors = self.latest_frame
                if colors is not None:
                    self._update_preview(colors)
            else:
                colors = self.engine.render(self.engine.now())
                self._update_preview(colors)
        except Exception:
            pass
        delay = max(10, int(1000.0 / max(10, min(30, self.engine.fps))))
        self.root.after(delay, self._tick)

    def on_close(self):
        try:
            if self.key_poller is not None:
                self.key_poller.stop()
            if self.hw_thread is not None and self.hw_thread.is_alive():
                self._stop_hardware()
        finally:
            self.root.destroy()

    def run(self):
        self.root.mainloop()


def run_gui(args) -> int:
    app = G75LightApp(args)
    app.run()
    return 0


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="g75_light.py",
        description="让 MCHOSE G75 V2（BY Tech 0x3016）获得 G87 V2（CZ/GLW）同款 22 种灯效的主机端引擎",
    )
    p.add_argument("-e", "--effect", default="constant", help="灯效编号(0-22)、英文 key 或中文名，默认 constant")
    p.add_argument("--color", default=DEFAULT_COLOR, help="主色，如 #5FE3F2")
    p.add_argument("--colors", default="", help="多色序列，如 #FE0303,#04C1FF,#FEF605")
    p.add_argument("--brightness", type=int, default=70, help="亮度 0-100，默认 70")
    p.add_argument("--speed", type=int, default=3, choices=[1, 2, 3, 4, 5], help="速度 1-5，默认 3")
    p.add_argument("--direction", type=int, default=0, choices=[0, 1], help="方向 0/1，含义随灯效变化")
    p.add_argument("--fps", type=int, default=DEFAULT_FPS, help=f"帧率 5-{MAX_FPS}，默认 {DEFAULT_FPS}")
    p.add_argument("--duration", type=float, default=0.0, help="运行秒数，0 表示持续运行到 Ctrl+C")
    p.add_argument("--dry-run", action="store_true", help="只渲染，不连接键盘")
    p.add_argument("--no-keys", action="store_true", help="关闭全局按键轮询（按键触发类灯效不响应）")
    p.add_argument("--custom-file", default="", help="自定义灯色 JSON（槽位或键名 → #RRGGBB）")
    p.add_argument("--list", action="store_true", help="列出 22 种灯效")
    p.add_argument("--probe", action="store_true", help="列出 MCHOSE HID 设备并读取 G75 V2 当前状态")
    p.add_argument("--restore", action="store_true", help="从状态文件恢复键盘原灯效模式")
    p.add_argument("--test-mapping", action="store_true", help="映射自检：Esc=红, Q=绿, Space=蓝, Enter=黄，持续 5 秒")
    p.add_argument("--gui", action="store_true", help="打开图形界面")
    return p


def main(argv=None) -> int:
    args = build_parser().parse_args(argv)
    if args.list:
        cmd_list()
        return 0
    if args.probe:
        return cmd_probe()
    if args.restore:
        try:
            res = restore_saved_state()
            print(f"已恢复 lightType={res[0]} lightMode={res[1]}")
            return 0
        except Exception as exc:
            print(f"恢复失败: {exc}", file=sys.stderr)
            return 1
    if args.gui:
        return run_gui(args)
    return run_cli(args)


if __name__ == "__main__":
    raise SystemExit(main())
