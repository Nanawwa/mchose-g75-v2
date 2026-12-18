# Credits

本项目建立在下面这些开源工作和协议资料之上。

## 固件基础

- [SMK](https://github.com/karstx/smk) by Karolis Stasaitis (karstx) — SinoWealth SH68F90 / SH68F881 平台的 USB 栈、ISP bootloader、构建系统、测试和 Vial 实现。
- [smk_aulaF75](https://github.com/Thaolia/smk_aulaF75)，以及 [Dozairu 的 fork](https://github.com/Dozairu/smk_aulaF75) — AULA F75 的无线、RGB、编码器、电池和指示灯移植。本仓库的 G75 V2 板级支持来自这棵树。
- [Vial](https://get.vial.today/) 与 [QMK](https://qmk.fm/) — Vial / VIA 协议、键位行为和 VialRGB 定义。
- [sinowisp](https://github.com/karstx/sinowisp) — SinoWealth ISP 读写工具。

## 协议参考

- [jpeng11/open-maicong](https://github.com/jpeng11/open-maicong) — G75 V2 GLW 协议和界面功能的公开研究，用于交叉核对键位、灯效和侧灯行为。
- [Qyzom/MchooseG75-OpenRGB](https://github.com/Qyzom/MchooseG75-OpenRGB) — G75 2.4G `0xFF02` 灯效帧格式参考。
- [EZ2.4G](https://github.com/Ap0LoG1zE/EZ2.4G) 与 [dsh-peripheral-battery](https://github.com/wbx1217/dsh-peripheral-battery) — MCHOSE 2.4G 电量帧格式参考。

## 硬件与协议

G75 V2 的引脚、模式开关、RF 链路、灯效和 2.4G 厂商通道来自对原厂固件和 HID 报文的逆向分析。原厂固件、M HUB 客户端及其中使用的素材不属于本仓库；仓库里只有自定义实现、协议说明和生成的镜像。

MCHOSE、G75 V2 及相关名称归其权利人所有。本项目与 MCHOSE 没有关联。
