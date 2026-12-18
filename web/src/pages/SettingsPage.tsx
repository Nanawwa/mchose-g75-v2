import { useState } from 'react';
import {
  AlertTriangle,
  Bluetooth,
  Cable,
  CheckCircle2,
  Database,
  Download,
  FlaskConical,
  HardDrive,
  Info,
  Keyboard,
  Lock,
  LockOpen,
  Radio,
  ShieldCheck,
  Trash2,
  Usb,
} from 'lucide-react';
import { Kbd, PageHeader, Spinner, Tag } from '../components/ui';
import { Modal } from '../components/Modal';
import { ConnectionGate } from '../components/DeviceState';
import { isWritableTransport, useDevice } from '../state/device';
import { useToast } from '../state/toast';
import {
  FN_SHORTCUTS,
  SHORTCUT_CATEGORIES,
  UNBOUND_CUSTOM_KEYCODES,
  type ShortcutCategory,
} from '../data/shortcuts';
import { hex4 } from '../data/keycodes';
import { sideLightMode } from '../data/sideLight';

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

const MODE_CARDS = [
  {
    id: 'usb',
    icon: Usb,
    title: 'USB 有线',
    subtitle: '原始 HID · WebHID',
    description: '当前 VIA / Vial / VialRGB 会话运行在有线 USB 的 0xFF60 原始 HID 集合上；连接真实设备时由浏览器 WebHID 直接通信。',
    pending: '无需额外验证；USB 插入时由固件强制走有线。',
  },
  {
    id: '2.4g',
    icon: Radio,
    title: '2.4 GHz',
    subtitle: 'G75 自带接收器',
    description: '拔掉 USB 线、插上键盘自带的 2.4G 接收器并把模式拨到 2.4G 档；网页通过接收器 41E4:2001 的 0xFF02 厂商 HID 与固件 RF 桥通信。',
    pending: '已验证：网页经接收器 0xFF02 握手、读取和写入键位/灯效；需固件包含 RF Vial 桥。',
  },
  {
    id: 'bt',
    icon: Bluetooth,
    title: '蓝牙',
    subtitle: '3 个通道 · Fn + 1 / 2 / 3',
    description: '需拔掉 USB 线并把键盘拨到蓝牙档；Fn + 1/2/3 选择通道，Fn + ` 重启配对。',
    pending: '蓝牙配对、电量显示与低电阈值待硬件验证；蓝牙模式不承载 Vial 配置。',
  },
];

export function SettingsPage() {
  const {
    connection,
    writeEnabled,
    setWriteEnabled,
    layerCount,
    lighting,
    lightingInfo,
    supportedEffects,
    sideLight,
    macros,
    activity,
    exportLocalData,
    clearLocalData,
    webHidSupported,
  } = useDevice();
  const toast = useToast();
  const [shortcutCat, setShortcutCat] = useState<ShortcutCategory | 'all'>('all');
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);

  const connected = connection.status === 'connected';
  const hs = connection.handshake;
  const isMock = connection.transport === 'mock';
  const isWebHid = connection.transport === 'webhid';
  const isReceiver = connection.transport === 'receiver';
  const isReal = isWritableTransport(connection.transport);
  const sideMode = sideLightMode(sideLight.mode);

  const shortcuts = FN_SHORTCUTS.filter((s) => shortcutCat === 'all' || s.category === shortcutCat);

  const exportData = () => {
    try {
      const data = exportLocalData();
      const stamp = new Date();
      const name = `g75v2-webdriver-local-${stamp.getFullYear()}${String(stamp.getMonth() + 1).padStart(2, '0')}${String(stamp.getDate()).padStart(2, '0')}-${String(stamp.getHours()).padStart(2, '0')}${String(stamp.getMinutes()).padStart(2, '0')}.json`;
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      toast.push('success', `已导出本地数据：${name}`);
    } catch (err) {
      toast.push('error', `导出失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const doClear = async () => {
    setClearing(true);
    try {
      await clearLocalData();
    } finally {
      setClearing(false);
      setConfirmClear(false);
    }
  };

  const header = (
    <PageHeader
      title="设置与状态"
      subtitle="连接模式、协议身份、Fn 快捷键、写入保护与本地数据管理"
      actions={
        <>
          <span className="soft-chip">
            <ShieldCheck size={14} /> 写入可锁定
          </span>
          <button className="btn btn--soft btn--sm" onClick={exportData}>
            <Download size={15} /> 导出本地数据
          </button>
        </>
      }
    />
  );

  if (!connected) {
    return (
      <>
        {header}
        <ConnectionGate>{null}</ConnectionGate>
      </>
    );
  }

  return (
    <>
      {header}
      <ConnectionGate>
        <div className="workspace-grid">
          <div className="workspace-main">
            <section className="card">
              <div className="card__head">
                <div>
                  <h2>连接模式与无线状态</h2>
                  <p>G75 V2 通过键盘上的滑块在三档之间切换；USB 0xFF60 与 2.4G 接收器 0xFF02 都能承载 Vial 配置，蓝牙仅用于键盘输入。</p>
                </div>
                <span className="soft-chip">
                  {isMock ? '演示设备模拟 USB 档' : isReceiver ? '2.4G 接收器 · 实时连接' : 'WebHID 实时连接'}
                </span>
              </div>

              <div className="mode-grid">
                {MODE_CARDS.map((m) => {
                  const Icon = m.icon;
                  const active = (m.id === 'usb' && isWebHid && connected) || (m.id === '2.4g' && isReceiver && connected);
                  return (
                    <div key={m.id} className={cx('mode-card', active && 'is-active')}>
                      <div className="mode-card__head">
                        <span className={cx('mode-card__icon', active && 'is-active')}>
                          <Icon size={20} />
                        </span>
                        <div>
                          <strong>{m.title}</strong>
                          <small>{m.subtitle}</small>
                        </div>
                        {active ? <Tag tone="green">当前会话</Tag> : <Tag>未连接</Tag>}
                      </div>
                      <p>{m.description}</p>
                      <div className="mode-card__note">
                        {active ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                        <span>{m.pending}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="callout callout--info callout--compact">
                <Info size={16} />
                <div>
                  <strong>2.4G 使用时需要拔掉键盘 USB</strong>
                  <p>
                    当前移植固件的 G75_SAFE_USB_ON_VBUS 在 USB VBUS 存在时强制使用有线传输，即使模式开关在无线档。要使用 2.4G：拔掉
                    键盘 USB → 插上 G75 自带接收器 → 拨到 2.4G 档。网页会连接接收器的 0xFF02 集合，经固件 RF 桥读取和写入键位 / 灯效；蓝牙仍不承载 Vial。
                  </p>
                </div>
              </div>
              <details className="tech-details">
                <summary>固件档位真值表（从原厂选择器例程推断）</summary>
                <div className="tech-details__body">
                  <code>P0.3=0</code> → 2.4 GHz；<code>P0.3=1, P0.4=1</code> → USB 有线；<code>P0.3=1, P0.4=0</code> → 蓝牙。
                  VBUS 检测在 P4.4，模块 ready 在 P4.7，充电使能 / 状态在 P7.6 / P7.7；这些引脚尚未全部在硬件上验证。
                </div>
              </details>
            </section>

            <section className="card">
              <div className="card__head">
                <div>
                  <h2>设备身份与协议</h2>
                  <p>来自当前会话的握手与配置回读；{isMock ? '演示设备按真实固件回读值生成' : isReceiver ? '2.4G 接收器经 RF 桥回读' : '真实 WebHID 设备'}。</p>
                </div>
                {hs && <Tag tone={hs.viaProtocol === 9 && hs.vialProtocol === 6 ? 'green' : 'red'}>VIA {hs.viaProtocol} / Vial {hs.vialProtocol}</Tag>}
              </div>
              <dl className="prop-list prop-list--two">
                <div>
                  <dt>产品名称</dt>
                  <dd>{connection.productName}</dd>
                </div>
                <div>
                  <dt>传输</dt>
                  <dd>{isMock ? '演示设备（模拟 0xFF60 原始 HID 报文）' : isReceiver ? 'WebHID · 接收器 0xFF02 · RF Vial 桥' : 'WebHID · usage page 0xFF60'}</dd>
                </div>
                <div>
                  <dt>VID : PID</dt>
                  <dd>
                    <code>{isReceiver ? '41E4 : 2001' : '3837 : 3016'}</code>
                  </dd>
                </div>
                <div>
                  <dt>序列号</dt>
                  <dd>
                    <code>{connection.serial || '—'}</code>
                  </dd>
                </div>
                <div>
                  <dt>Vial UID</dt>
                  <dd>
                    <code>{hs?.uid ?? '—'}</code>
                  </dd>
                </div>
                <div>
                  <dt>定义大小</dt>
                  <dd>{hs?.definitionSize ?? '—'} B（LZMA 压缩，前端不下载定义）</dd>
                </div>
                <div>
                  <dt>矩阵 / 键位</dt>
                  <dd>
                    6×16 矩阵 · {layerCount} 层 · 82 个位置（81 键 + 滚轮按压 (4,15)）
                  </dd>
                </div>
                <div>
                  <dt>VialRGB</dt>
                  <dd>
                    {hs?.vialrgbProtocol === 1 ? `协议 1 · ${supportedEffects.length || '—'} 个灯效 · 当前 #${lighting?.id ?? '—'}` : '未启用'}
                    {lightingInfo ? ` · max ${lightingInfo.maxBrightness} · flags ${lightingInfo.flags}` : ''}
                  </dd>
                </div>
                <div>
                  <dt>浏览器 WebHID</dt>
                  <dd>{webHidSupported ? 'navigator.hid 可用' : '不可用（仅演示设备）'}</dd>
                </div>
                <div>
                  <dt>当前写入保护</dt>
                  <dd>
                    {isMock ? '演示设备：本地模拟写入' : writeEnabled ? '已解锁（写入会保存到 EEPROM / 设置区）' : '只读连接'}
                  </dd>
                </div>
              </dl>
              {isMock && (
                <p className="muted-note">
                  演示设备的 UID、VIA 9 / Vial 6 / VialRGB 1、4 层、定义大小 1208 B 与 28 个灯效均与 port_g75v2 探针日志一致；它不能代表键盘此刻的真实状态。
                </p>
              )}
            </section>

            <section className="card">
              <div className="card__head">
                <div>
                  <h2>Fn 快捷键（默认 Fn 层）</h2>
                  <p>
                    按住 Fn（矩阵 5,8）触发。下面列出固件 layout.c 中 Fn 层的默认绑定；物理按键测试仍待完成，键码回读已确认。
                  </p>
                </div>
                <span className="soft-chip">{shortcuts.length} / {FN_SHORTCUTS.length} 项</span>
              </div>

              <div className="chip-row" role="group" aria-label="快捷键分类">
                <button className={cx('chip', shortcutCat === 'all' && 'is-active')} onClick={() => setShortcutCat('all')}>
                  全部 <span className="chip__count">{FN_SHORTCUTS.length}</span>
                </button>
                {SHORTCUT_CATEGORIES.map((c) => (
                  <button
                    key={c}
                    className={cx('chip', shortcutCat === c && 'is-active')}
                    onClick={() => setShortcutCat(c)}
                  >
                    {c} <span className="chip__count">{FN_SHORTCUTS.filter((s) => s.category === c).length}</span>
                  </button>
                ))}
              </div>

              <div className="shortcut-table">
                {shortcuts.map((s) => (
                  <div className="shortcut-row shortcut-row--table" key={`${s.keys.join('+')}-${s.code}`}>
                    <div className="shortcut-row__keys">
                      {s.keys.map((k, i) => (
                        <span key={`${k}-${i}`} className="shortcut-row__key">
                          {i > 0 && <i>+</i>}
                          <Kbd tone={i === 0 ? 'default' : 'blue'}>{k}</Kbd>
                        </span>
                      ))}
                    </div>
                    <div className="shortcut-row__body">
                      <strong>{s.label}</strong>
                      <small>
                        {s.code} · Fn 层 {s.matrix}
                        {s.note ? ` · ${s.note}` : ''}
                      </small>
                    </div>
                    <Tag tone={s.category === '主灯' ? 'blue' : s.category === '侧灯' ? 'violet' : s.category === '无线与系统' ? 'green' : 'neutral'}>
                      {s.category}
                    </Tag>
                  </div>
                ))}
              </div>

              <div className="unbound-block">
                <div className="unbound-block__head">
                  <strong>未绑定到默认 Fn 层的可用自定义键码</strong>
                  <span className="muted">
                    已编译进固件（Vial customKeycodes），可在「键盘映射」中分配给任意键或旋钮方向；不会改变默认 Fn 层。
                  </span>
                </div>
                <div className="custom-grid">
                  {UNBOUND_CUSTOM_KEYCODES.map((c) => (
                    <div className="custom-chip" key={c.name} title={c.title}>
                      <span className="custom-chip__label">{c.label}</span>
                      <span className="custom-chip__text">
                        <strong>{c.zh}</strong>
                        <small>
                          {c.name} · {hex4(c.code)}
                        </small>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            <section className="card">
              <div className="card__head">
                <div>
                  <h2>写入保护与本地数据</h2>
                  <p>写入保护默认开启；浏览器本地数据只影响此页面，不会触碰键盘。</p>
                </div>
                <span className={cx('sync-chip', isMock ? 'is-local' : writeEnabled ? 'is-dirty' : 'is-synced')}>
                  <i /> {isMock ? '本地模拟' : writeEnabled ? '写入已开启' : '只读连接'}
                </span>
              </div>

              <div className="settings-row">
                <div className="settings-row__icon">
                  {writeEnabled && isReal ? <LockOpen size={19} /> : <Lock size={19} />}
                </div>
                <div className="settings-row__text">
                  <strong>设备写入保护</strong>
                  <p>
                    {isMock
                      ? '演示设备没有真实 EEPROM；修改只会更新浏览器 localStorage 中的模拟键位与灯效。'
                      : writeEnabled
                        ? '写入已解锁：键位分配、旋钮映射、恢复默认和灯效应用会真正写入键盘。完成后建议重新锁定。'
                        : '当前为只读连接：可以读取键位、灯效、旋钮映射与帧日志；任何修改都不会下发给键盘。'}
                  </p>
                </div>
                <div className="settings-row__action">
                  {isReal ? (
                    writeEnabled ? (
                      <button className="btn btn--soft btn--sm" onClick={() => setWriteEnabled(false)}>
                        <Lock size={15} /> 重新锁定为只读
                      </button>
                    ) : (
                      <button className="btn btn--danger-soft btn--sm" onClick={() => setWriteEnabled(true)}>
                        <LockOpen size={15} /> 解锁写入
                      </button>
                    )
                  ) : (
                    <Tag tone="violet">演示设备不允许真实写入</Tag>
                  )}
                </div>
              </div>

              <div className="settings-row">
                <div className="settings-row__icon">
                  <Database size={19} />
                </div>
                <div className="settings-row__text">
                  <strong>本地数据（localStorage）</strong>
                  <p>
                    演示固件状态、侧灯预览与本地宏储存在浏览器：<code>g75v2.webdriver.mock.v1</code>、
                    <code>g75v2.webdriver.side.v1</code>、<code>g75v2.webdriver.macros.v1</code>。当前有 {macros.length} 个本地宏，侧灯预览为「{sideMode.zh}」。
                  </p>
                </div>
                <div className="settings-row__action settings-row__action--stack">
                  <button className="btn btn--soft btn--sm" onClick={exportData}>
                    <Download size={15} /> 导出 JSON
                  </button>
                  <button className="btn btn--ghost btn--sm btn--danger-text" onClick={() => setConfirmClear(true)}>
                    <Trash2 size={15} /> 清除本地数据…
                  </button>
                </div>
              </div>

              <div className="callout callout--warn callout--compact">
                <AlertTriangle size={16} />
                <div>
                  <strong>清除本地数据不会重置键盘</strong>
                  <p>
                    「清除本地演示数据」只删除浏览器的模拟设备、侧灯预览与本地宏；真实键盘上的键位、灯效、侧灯状态与宏完全不受影响。要重置键盘本身，需要在固件 Fn 层长按 Fn + Esc（FACTORY_RST，约 2 秒）。
                  </p>
                </div>
              </div>
            </section>
          </div>

          <aside className="workspace-side" aria-label="状态摘要">
            <section className="card inspector-card">
              <div className="card__head card__head--tight">
                <div>
                  <h2>状态一览</h2>
                  <p>当前会话</p>
                </div>
                {isMock ? <Tag tone="violet">演示</Tag> : <Tag tone="green">实时</Tag>}
              </div>
              <ul className="status-list">
                <li>
                  <Cable size={15} />
                  <span>USB 有线连接</span>
                  <Tag tone={connected && isWebHid ? 'green' : undefined}>{connected && isWebHid ? '已连接' : '未连接'}</Tag>
                </li>
                <li>
                  <Radio size={15} />
                  <span>2.4 GHz 链路</span>
                  <Tag tone={connected && isReceiver ? 'green' : undefined}>{connected && isReceiver ? '已连接' : isMock ? '未模拟' : '未连接'}</Tag>
                </li>
                <li>
                  <Bluetooth size={15} />
                  <span>蓝牙链路</span>
                  <Tag>{isMock ? '未模拟' : '未连接'}</Tag>
                </li>
                <li>
                  <Keyboard size={15} />
                  <span>动态键位 {layerCount} 层 / 82 键位</span>
                  <Tag tone="green">可读取</Tag>
                </li>
                <li>
                  <HardDrive size={15} />
                  <span>写入保护</span>
                  {isMock ? <Tag tone="violet">本地</Tag> : writeEnabled ? <Tag tone="amber">已解锁</Tag> : <Tag tone="green">只读</Tag>}
                </li>
                <li>
                  <Database size={15} />
                  <span>本地宏 / 侧灯预览</span>
                  <Tag>{macros.length} / {sideMode.zh}</Tag>
                </li>
              </ul>
              <div className="inspector-actions">
                {isReal && (
                  <button
                    className="btn btn--soft btn--sm"
                    onClick={() => setWriteEnabled(!writeEnabled)}
                  >
                    {writeEnabled ? <Lock size={14} /> : <LockOpen size={14} />}
                    {writeEnabled ? '重新锁定为只读' : '解锁写入…'}
                  </button>
                )}
                <button className="btn btn--ghost btn--sm" onClick={exportData}>
                  <Download size={14} /> 导出本地数据
                </button>
              </div>
            </section>

            <section className="card inspector-card">
              <div className="card__head card__head--tight">
                <div>
                  <h2>最近操作</h2>
                  <p>本次会话 · 最多显示 8 条</p>
                </div>
              </div>
              {activity.length === 0 ? (
                <p className="muted-note">还没有操作记录。切换图层、读取设备或写入后会显示在这里。</p>
              ) : (
                <div className="activity-log activity-log--compact">
                  {activity.slice(0, 8).map((a) => (
                    <div key={a.id} className={cx('activity-row', `activity-row--${a.kind}`)}>
                      <span className="activity-row__time">
                        {new Date(a.at).toLocaleTimeString('zh-CN', { hour12: false })}
                      </span>
                      <span className="activity-row__dot" />
                      <span className="activity-row__text">{a.text}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="card inspector-card">
              <div className="card__head card__head--tight">
                <div>
                  <h2>关于此页面</h2>
                  <p>社区实现 · 非 MCHOSE 官方</p>
                </div>
                <FlaskConical size={17} />
              </div>
              <p className="fx-desc">
                面向 MCHOSE G75 V2 SMK / Vial 移植固件的非官方网页驱动。界面参考 MCHOSE 官方网页驱动与 M HUB 的浅色卡片式布局，但未使用官方商标与 Logo；所有协议实现来自
                port_g75v2 的探针日志与固件源码。
              </p>
              <ul className="note-list note-list--compact">
                <li>不刷写固件、不进入 bootloader、不修改 stock bootloader。</li>
                <li>真实设备连接后默认写入开启；可手动锁定为只读；每次写入都会回读验证。</li>
                <li>侧灯与宏为本地预览 / 原型，不写入设备。</li>
                <li>协议、UI 与演示固件仅用于本地设备配置与验证。</li>
              </ul>
              <p className="muted-note">
                版本 0.1.0 · WebHID（USB / 2.4G 接收器）· VIA 9 / Vial 6 / VialRGB 1 · 82 键位（6×16 矩阵）· 34 个灯效
              </p>
            </section>
          </aside>
        </div>

        <Modal
          open={confirmClear}
          onClose={() => {
            if (!clearing) setConfirmClear(false);
          }}
          size="sm"
          title="清除浏览器本地数据？"
          subtitle="不影响真实键盘"
          icon={<Trash2 size={20} />}
          footer={
            <>
              <button className="btn btn--soft" onClick={() => setConfirmClear(false)} disabled={clearing}>
                取消
              </button>
              <button className="btn btn--danger" onClick={() => void doClear()} disabled={clearing}>
                {clearing ? <Spinner size={16} /> : <Trash2 size={16} />}
                {clearing ? '正在清除…' : '清除本地数据'}
              </button>
            </>
          }
        >
          <div className="callout callout--warn">
            <AlertTriangle size={18} />
            <div>
              <strong>将删除：演示固件状态、侧灯本地预览、全部本地宏</strong>
              <p>清除后，演示设备会恢复到固件默认状态（基础层键位、灯效 #42 天蓝涟漪、侧灯直通 0），本地宏列表清空，侧灯预览回到默认初值。</p>
            </div>
          </div>
          <p className="conn-hint">
            {isMock
              ? '当前连接的是演示设备，清除后会自动重新载入默认演示固件。'
              : '当前连接的是真实设备；清除只移除浏览器里的演示数据与本地预览，不会断开或修改键盘。'}
          </p>
        </Modal>
      </ConnectionGate>
    </>
  );
}
