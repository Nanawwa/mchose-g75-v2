# Tools

这些脚本用于检查键盘状态、读取 Vial 报文和刷写固件。需要 Python 3 和 `hid` 包：

```powershell
python -m pip install hid
```

| 脚本 | 用途 |
| --- | --- |
| `flash_preserve.py` | 刷应用区并保留 `0xE400-0xEFFF` 的动态键位和设置区 |
| `vial_probe_windows.py` | USB Vial 握手、版本、UID、定义大小 |
| `vialrgb_probe.py` | 读取 VialRGB 状态、支持列表，设置灯效 |
| `via_keymap.py` | 通过 VIA 读取或写入动态键位 |
| `vial_encoder_probe.py` | 读取 / 校验旋钮映射 |
| `side_light_probe.py` | 读写侧灯 vendor 命令 0x50 / 0x51 |
| `rf_vial_probe.py` | 通过 2.4G 接收器 `0xFF02` 测试 RF Vial 桥 |

`flash_preserve.py` 需要 `sinowisp`，可单独安装并由 `--sinowisp` 指定路径。USB 探针要求键盘处于 USB 有线档；`rf_vial_probe.py` 要求键盘处于 2.4G 档并且已刷入带 RF Vial 桥的固件。键盘休眠时先按任意键唤醒。
