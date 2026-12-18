# MCHOSE G75 V2 Vial

MCHOSE G75 V2 的自定义 Vial 固件、浏览器配置工具和一组主机端灯效工具。  
Unofficial firmware and WebHID tools for the MCHOSE G75 V2.

![网页配置界面](docs/images/web-keymap.png)

G75 V2 使用的是 SinoWealth SH68F90（8051，SMK 平台）。仓库里的三个部分是独立项目，可以分开使用：

- **`firmware/`**：在 SMK / AULA F75 Vial 固件基础上移植的 G75 V2 板级支持，包含主灯 RGB、侧灯、休眠、Press Hold 灯效和 2.4G 接收器配置桥。
- **`web/`**：纯静态的 Chrome / Edge 网页驱动，通过 WebHID 直接读写键位、灯效和侧灯。支持 USB（`3837:3016` 的 `0xFF60`）和 2.4G 接收器（`41E4:2001` 的 `0xFF02`）。
- **`host-light/`**：面向原厂 BY 固件的实时灯效引擎，通过 `0x08` 覆盖通道在电脑上渲染灯效。它与 Vial 固件互斥，不能同时使用。

在线版本：<https://key.closure.asia/>

![灯光页面](docs/images/web-lighting.png)

## 当前状态

| 项目 | 状态 |
| --- | --- |
| USB VIA / Vial | VIA 9、Vial 6、VialRGB 1；4 层动态键位、82 个物理位置、旋钮映射、键码读写 |
| 2.4G 接收器 | 接收器 `0xFF02` 报告 `0x13`，固件 RF Vial 桥；网页可直接连接并读写键位、灯效 |
| 休眠 | 启用；2.4G 空闲后进入休眠，按任意键唤醒 |
| 主灯 | 28 个标准 VialRGB 灯效，另含 Press Hold（`104/105`）；Knight/Meteor 可在编译时打开，但与休眠、Press Hold 同时开启装不下 |
| 侧灯 | VialRGB vendor 命令 `0x50/0x51`，模式、亮度、速度、颜色可读写；物理灯位映射仍在确认 |
| 蓝牙 | 仅承载键盘输入；蓝牙模式不带 Vial 配置通道 |
| 原厂灯效主机渲染 | 已可用；只适用于未刷 Vial 固件的原厂固件 |

最终休眠镜像支持 30 个灯效（28 个标准灯效 + Press Hold 两个 ID），ROM 占用 58,248 / 58,368 字节。

## 下载

发布页包含固件和网页构建包：

- `g75v2-rgb-sleep-rf.hex`：最终 2.4G 固件。模式开关决定传输方式，2.4G 档会关闭 USB 枚举，接收器负责配置；切回有线档即可恢复 USB Vial。
- `g75v2-rgb-sleep-rf-safe.hex`：保守版本。USB 接入时强制走有线，同时保留 RF Vial 桥。
- `g75v2-web-driver-0.1.0-20261219-r10-*.tar.gz`：网页驱动站点包和完整源码包。

请先阅读下面的刷机注意事项。发布包里的校验值随 Release 一起提供。

## 刷机

只适用于 MCHOSE G75 V2。不要刷到其他型号。

```powershell
# 1. 先把键盘切到 USB 有线档并接上数据线。
# 2. 建议先用 sinowisp 读一份完整的原厂应用区备份。
# 3. 刷入发布包中的 hex。脚本会先回读当前应用区，并保留 0xE400-0xEFFF 的
#    动态键位 / 设置区，再写回。
python tools/flash_preserve.py `
  --hex g75v2-rgb-sleep-rf.hex `
  --sinowisp C:\path\to\sinowisp.exe
```

`sinowisp` 是独立的刷写工具，可从 <https://github.com/karstx/sinowisp> 获取。`flash_preserve.py` 的 `--no-write` 只做备份和合并镜像，不会写设备；备份默认放在 `backups/` 下，已加入 `.gitignore`。

更多说明见 [docs/flashing.md](docs/flashing.md)。刷机前请保留原厂固件备份；固件是自定义构建，风险自负。

## 网页驱动

`web/` 不需要后端。构建好的站点可以直接放在任意静态服务器上。

```powershell
cd web
npm ci
npm run dev
# 打开 http://127.0.0.1:5183/
```

使用桌面版 Chrome 或 Edge。首次连接时浏览器会弹出 HID 设备选择框：

- USB：选择 `MCHOSE G75 V2`，使用 `0xFF60` 原始 HID 集合。
- 2.4G：把键盘拨到 2.4G 档并插上接收器，选择 `MCHOSE 2.4G Wireless`，或在“连接设备”里点“只选 2.4G 接收器”。

键盘空闲后可能已经休眠。若接收器没有回应，按一下键盘唤醒后再连接。

2.4G 连接的分块格式和固件实现见 [docs/2.4g-receiver.md](docs/2.4g-receiver.md)。

## 固件构建

需要 SDCC、Meson 和 Ninja。当前构建命令：

```sh
cd firmware
meson setup build \
  -Dvia=enabled -Dvial=enabled -Dsleep=enabled \
  -Dautotype=false -Drf_diag=false \
  -Dfx_knight=false -Dfx_meteor=false \
  -Drf_safe_usb=false -Drf_debug_keep_usb=false
meson compile -C build g75v2-rgb_default_smk.hex
```

生成的 `build/g75v2-rgb_default_smk.hex` 就是 `g75v2-rgb-sleep-rf.hex` 这一类镜像。`-Drf_safe_usb=true` 会回到“USB 接入时强制有线”的行为。固件源码来自 SMK / smk_aulaF75，G75 V2 的板级文件在 `firmware/src/keyboards/g75v2-rgb/`。

## 原厂灯效主机渲染

`host-light/` 是另一套方案，适用于仍在使用原厂 BY 固件的 G75 V2。它通过 `0x08` 实时覆盖通道把灯效画到键盘上，不写配置区：

```powershell
cd host-light
python -m pip install hid
python g75_light.py --gui
```

进入 Vial 固件后这套工具不适用。详情和命令行参数见 [host-light/README.md](host-light/README.md)。

## 仓库结构

```
firmware/      SMK / AULA F75 Vial 源码，含 G75 V2 板级移植
web/           React + TypeScript 网页驱动
host-light/    原厂固件的主机渲染灯效工具
tools/         Vial / RF 探针与保留配置区的刷机脚本
docs/          硬件、刷机与 2.4G 协议说明
```

## 已检查的内容

- USB：VIA 9、Vial 6、VialRGB 1 握手；键位、旋钮、侧灯、灯效读写。
- 2.4G：系统仅枚举到 `41E4:2001` 接收器时，浏览器可完成握手、键位读写、灯效应用和回读。
- 2.4G 网页测试用 `#104 Press Hold` 写入并回读，再恢复 `#42`；Layer 0 的 Esc 改为字母 A，回读确认后恢复 Esc。
- 网页端 `npm test`：31 项通过；`npm run typecheck` 和 `npm run build` 通过。
- 休眠唤醒：2.4G / 电池条件下空闲后进入休眠，按键唤醒已验证。
- 原厂固件主机渲染：在 G75 V2 上验证过 `0x08` 覆盖、灯效切换和退出恢复。

验证记录来自一台 G75 V2 实机，无法覆盖所有生产批次。不同的固件版本、接收器版本或 PCB 修订可能存在差异。

## 已知限制

- 蓝牙只做键盘输入，不带 Vial。
- 浏览器 WebHID 需要桌面版 Chrome / Edge 和安全上下文（HTTPS 或 localhost）。
- 2.4G 配置中偶尔会丢掉首次读回帧；网页端会按分块重试。
- 侧灯的 10 个候选灯位与 `(4,15)` 圆形氛围灯的物理映射尚未全部确认。
- CPU、协议和引脚资料来自固件与硬件逆向；其他批次可能需要调整。
- `host-light/` 和 Vial 固件不能同时使用。
- 原厂 34 灯效全量非休眠镜像是另一个构建目标，不包含 RF Vial 桥；当前 2.4G 支持以休眠镜像为准。

## 许可与致谢

本项目基于 [SMK](https://github.com/karstx/smk) 和 [smk_aulaF75](https://github.com/Thaolia/smk_aulaF75)（后续由 [Dozairu](https://github.com/Dozairu) 维护）的成果。整个仓库按 **GPL-2.0** 发布，与上游固件保持一致；来源和第三方项目见 [CREDITS.md](CREDITS.md)，许可全文见 [LICENSE](LICENSE)。

MCHOSE、G75 V2 及相关产品名称归其权利人所有；本项目与 MCHOSE 没有关联。
