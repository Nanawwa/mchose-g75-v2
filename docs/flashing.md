# 刷机与恢复

这份固件只适用于 MCHOSE G75 V2。刷机前先备份原厂应用区，并确认键盘是在 USB 有线档。

## 刷机前

1. 把键盘切换到 USB 有线档，用能传数据的 USB 线连接电脑。
2. 备份原厂固件；`sinowisp` 的 read 命令可以读取应用区和 bootloader。将备份保存在仓库之外。
3. 不要在电池供电或无线模式下刷机。刷写过程不要拔线。

## 刷入发布镜像

`tools/flash_preserve.py` 在写入前会读取 61,440 字节的应用区，把新镜像的代码段和旧的 `0xE400-0xEFFF` 动态键位 / 设置区合并，再写回。没有这一步的话，`sinowisp` 的整区写入会覆盖键位和设置。

```powershell
python tools/flash_preserve.py `
  --hex g75v2-rgb-sleep-rf.hex `
  --sinowisp C:\path\to\sinowisp.exe
```

参数：

- `--hex`：要刷入的 Intel HEX 文件。
- `--sinowisp`：`sinowisp` 可执行文件路径；也可以先把它放到 `PATH` 中。
- `--backup-dir`：备份目录，默认是仓库根目录下的 `backups/`。
- `--no-write`：只读取当前应用区并生成合并镜像，不写入键盘。

脚本拒绝写入超过 `0xE400` 的代码镜像，以免覆盖持久区。备份文件包含当前设备的键位和设置，请不要提交到 Git。

## 恢复

- 想回到刷机前的状态，可以把 `backups/g75v2-app-before-flash-*.bin` 通过 `sinowisp write` 写回；这会恢复当时的键位和设置。
- 原厂 bootloader 位于 `0xF000-0xFFFF`。正常应用区写入不会改它。
- 如果键盘在 USB 下不再枚举，先检查模式开关是否回到了有线档；应用区的 ISP 入口由 SMK 固件保留，仍可用 `sinowisp` 尝试进入 ISP。
- 刷入的镜像与设备不匹配、或刷写中断时不要继续通电反复尝试；保留备份并先排查 BOOT / ISP 状态。

## 镜像选择

- `g75v2-rgb-sleep-rf.hex`：模式开关优先。2.4G / 蓝牙档关闭 USB 枚举，2.4G 时网页走接收器。
- `g75v2-rgb-sleep-rf-safe.hex`：VBUS 存在时强制有线，用于把 USB 当恢复通道的配置。
