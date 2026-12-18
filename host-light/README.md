# Host lighting engine

这是 G75 V2 原厂 BY 固件下使用的电脑端灯效工具。它不刷固件，而是通过 `0x08` 实时覆盖通道，把灯效从电脑按帧推送到键盘主灯。

**这套工具不适用于 `firmware/` 中的 Vial 固件。** 如果键盘已经刷了 Vial 固件，主灯请使用网页驱动的 VialRGB 页面。

## 使用

要求 Windows 10/11、Python 3.10+、`hid` 包和 Tkinter。

```powershell
python -m pip install hid
python g75_light.py --gui
```

也可以双击 `Start_G75_Light.bat`。

```powershell
# 查看设备与当前灯效
python g75_light.py --probe

# 列出全部灯效
python g75_light.py --list

# 输出按键涟漪，直到 Ctrl+C
python g75_light.py --effect 按键涟漪 --color "#5FE3F2" --brightness 80 --speed 4

# 按编号选择灯效，支持多色
python g75_light.py --effect 17 --colors "#FE0303,#04C1FF,#FEF605,#FFA003"

# 只渲染，不写硬件
python g75_light.py --effect 烟花 --dry-run --duration 5

# 异常退出后恢复保存的原灯效
python g75_light.py --restore
```

程序启动前会读取当前 `lightType/lightMode` 并写入 `g75_light_state.json`，停止时恢复。覆盖模式使用的是 `0x04 setPerformance` 和 `0x08` 帧，不写 EEPROM、键位或宏区。

## 文件

- `g75_light.py`：命令行和 Tk 图形界面。
- `g75_engine.py`：灯效渲染、按键轮询、HID 通信。
- `g75_native.py`：原厂协议辅助函数。
- `custom_example.json`：自定义灯色示例。

## 注意

- 运行期间不要同时让官方驱动或另一个灯效工具写同一个设备。
- 如果上一次异常退出没有恢复，使用 `--restore`。
- 覆盖通道不是持久灯效；停止后键盘回到启动前的原生模式。
