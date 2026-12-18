# Web configurator

G75 V2 Vial / VialRGB 的浏览器界面。基于 React、TypeScript 和 Vite，没有后端，也不需要安装驱动。

## 开发

```powershell
npm ci
npm run dev
# http://127.0.0.1:5183/
npm test
npm run typecheck
npm run build
```

WebHID 需要桌面版 Chrome / Edge 和安全上下文（HTTPS 或 localhost）。

## 传输

- `src/protocol/webhid.ts`：USB `3837:3016`，usage page `0xFF60`，32 字节 Vial 报文。
- `src/protocol/receiver.ts`：2.4G 接收器 `41E4:2001`，usage page `0xFF02`，report id `0x13`；把 32 字节报文拆成 `0x02` 写块和 `0x42` 读块，并逐块重试。
- `src/protocol/vialClient.ts`：VIA 9 / Vial 6 / VialRGB 1 的命令层。USB 和接收器共用同一个客户端。

协议细节见 [../docs/2.4g-receiver.md](../docs/2.4g-receiver.md)。部署静态站点见 [DEPLOY.md](DEPLOY.md)。

## 界面

- 键盘映射：4 层动态键位、旋钮映射、键码库、主机按键录入。
- 灯光：VialRGB 灯效、亮度、速度、色相、饱和度，以及灯效库过滤。
- 侧灯：0x50 / 0x51 vendor 命令的读取和回写。
- 性能与诊断：旋钮映射读取、按键事件、原始 HID 帧日志。
- 设置：连接模式、写入保护、本地数据导出。

设备的帧日志、当前图层和灯效状态都来自实时 Vial 回读；演示设备使用同一套 32 字节报文，只是状态保存在浏览器。
