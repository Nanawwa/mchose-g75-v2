# G75 V2 网页驱动部署说明

版本：`g75v2-web-driver 0.1.0`  
构建日期：2026-12-19  
形态：纯静态单页应用（React + Vite），**无后端、无数据库、无外部网络请求**。

## 1. 包内容

- `site-only` 压缩包：`index.html`、`favicon.svg`、`assets/`、本说明、`SHA256SUMS`。直接作为站点静态目录即可。
- `full` 压缩包：`site/`（同上，直接用于部署）+ `source/`（前端源码，不含 `node_modules` / `dist`）+ `README.md` 和本说明。部署时只发布 `site/` 的内容即可，不要把 `source/` 放到公开目录。

## 2. 必需条件

- **HTTPS**：WebHID 只在安全上下文（HTTPS 或 localhost）可用。请给站点配置可信证书。
- **桌面版 Chrome / Edge**：WebHID 只支持桌面版 Chromium 浏览器；移动端只能使用演示设备。
- **不要放在跨域 iframe 中**：需要顶层页面访问 HID；如必须嵌入，至少加 `allow="hid"`，但不建议。
- **G75 V2 可通过 USB 有线或 2.4G 接收器连接**，并运行支持 VIA / Vial / VialRGB 的固件。USB 使用 `3837:3016` 的 `0xFF60` 集合；2.4G 使用接收器 `41E4:2001` 的 `0xFF02` 集合（需要固件包含 RF Vial 桥）。蓝牙模式不承载 Vial。
- **资源路径**：构建已设置 `base: './'`，资源使用相对路径。可部署在域名根目录或带尾斜杠的子路径（例如 `/g75/`）；子路径部署时访问路径请带尾斜杠。
- 路由使用 `#` hash，不依赖服务端 SPA 重写。

## 3. Nginx 示例（根目录部署）

```nginx
server {
    listen 443 ssl http2;
    server_name g75.example.com;

    ssl_certificate     /etc/letsencrypt/live/g75.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/g75.example.com/privkey.pem;

    root /var/www/g75-web-driver;
    index index.html;

    # 入口文件不缓存，带 hash 的静态资源长期缓存
    location = /index.html {
        add_header Cache-Control "no-cache, no-store, must-revalidate";
    }
    location /assets/ {
        add_header Cache-Control "public, max-age=31536000, immutable";
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

部署根目录内容为 `site-only` 包里的 `index.html`、`favicon.svg`、`assets/`（`DEPLOY.md` 不必公开）。

如果站点位于子路径 `/g75/`，把文件放到 `/var/www/g75/`，并配置：

```nginx
server {
    root /var/www;
    index index.html;

    location /g75/ {
        try_files $uri $uri/ /g75/index.html;
    }
}
```

访问 `https://g75.example.com/g75/`。

## 4. 部署步骤示例

```bash
# 站点目录
install -d -m 755 /var/www/g75-web-driver
tar -xzf g75v2-web-driver-0.1.0-20261219-r10-site.tar.gz -C /tmp
# 解压后把包内的 index.html、favicon.svg、assets/ 复制到 /var/www/g75-web-driver/
cp -a /tmp/g75v2-web-driver-site/. /var/www/g75-web-driver/
nginx -t && systemctl reload nginx
```

## 5. 验证

1. `curl -I https://g75.example.com/` 返回 `200`，入口 HTML 为最新构建。
2. 在桌面 Chrome/Edge 打开站点，DevTools Console 中 `navigator.hid` 存在。
3. 首次访问站点没有 HID 授权时，页面会显示“设备未连接”；点击“连接真实设备”或“连接设备”，在浏览器 HID 选择器中选择 **MCHOSE G75 V2**（USB `0xFF60`）或 **MCHOSE 2.4G Wireless**（接收器 `0xFF02`）。授权后再次打开站点会自动复用已授权的接口。使用 2.4G 时需要把键盘模式拨到 2.4G；当前最终固件在 2.4G 档会关闭 USB 枚举，因此浏览器连接的是接收器。
4. 连接成功后应显示 `VIA 9 / Vial 6 / VialRGB 1`、4 层、UID 和“写入已开启”状态；键位与灯效可读写。
5. 连接后默认写入开启，点击“应用到键盘”或键码就会向设备发送键位 / 编码器 / VialRGB 写命令。点击顶部“写入已开启”可锁定为只读；锁定后点“解锁写入”或直接点应用/键码会立即解锁并写入，无确认弹窗。

## 6. 数据与安全边界

- 演示设备的数据仅保存在浏览器 `localStorage`，不会写入真实键盘。
- 真实设备连接后默认写入开启；可点击顶部状态锁定为只读，重新连接后恢复写入开启。
- 前端不包含固件刷写、bootloader 或固件升级逻辑。
- 页面不使用第三方 CDN、字体或跟踪脚本；部署时无需额外网络访问。

## 7. 从源码重新构建（full 包）

```bash
cd source
npm ci
npm run build      # 输出 dist/
npm test           # 31 个测试通过
npm run typecheck
```

将 `dist/` 内容作为新的 `site/` 部署。若修改了 `vite.config.ts` 的 `base`，确认入口路径与服务器子路径一致。

- 侧灯页现在通过 VialRGB vendor 0x50/0x51 读取/写入，连接时自动读取；修改后点“应用到键盘”并回读。
