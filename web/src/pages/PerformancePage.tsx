import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Gauge,
  Keyboard,
  RefreshCw,
  RotateCw,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { PageHeader, Spinner, Switch, Tag } from '../components/ui';
import { KeyboardBoard } from '../components/KeyboardBoard';
import { ConnectionGate } from '../components/DeviceState';
import { useDevice } from '../state/device';
import {
  EVENT_CODE_TO_KEY,
  hex4,
  keycodeInfo,
  KC,
} from '../data/keycodes';
import { positionById } from '../data/layout';
import { LAYER_META } from '../data/layers';
import type { FrameLog } from '../protocol/types';

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

function clock(ms: number, withMillis = false): string {
  const d = new Date(ms);
  const base = d.toLocaleTimeString('zh-CN', { hour12: false });
  return withMillis ? `${base}.${String(d.getMilliseconds()).padStart(3, '0')}` : base;
}

type CapabilityStatus = 'verified' | 'pending' | 'experimental' | 'disabled';

const CAPABILITIES: Array<{ label: string; status: CapabilityStatus; note: string }> = [
  { label: '81 键矩阵 · 96 个 LED 单元', status: 'verified', note: '用户实测全部单元可点亮，Caps 与空格下额外 LED 已确认' },
  { label: 'Vial 4 层动态键位 · 82 键位定义', status: 'verified', note: '81 键 + 滚轮按压 (4,15)；VIA 9 / Vial 6 / UID 068f3b5d19e2a4c7' },
  { label: 'VialRGB 1 · 28 个灯效 · effect 42', status: 'verified', note: '用户确认 42 号按键触发天蓝涟漪；SET_MODE 读写正常' },
  { label: 'Caps Lock 指示 (5,3) · 右 Alt', status: 'verified', note: 'Caps 跟随主机状态；右 Alt 输出正常' },
  { label: '滚轮旋转（VOLD / VOLU）', status: 'verified', note: '动态 encoder 写入回读测试通过；层 1-3 默认透明' },
  { label: '滚轮按压 Mute (4,15)', status: 'pending', note: '已映射 KC_MUTE，等待用户复测' },
  { label: 'Fn 主灯 / 侧灯快捷键', status: 'pending', note: 'Fn 层键码回读已确认，物理按键测试待完成' },
  { label: '2.4 GHz · 蓝牙 · 电池读数', status: 'pending', note: '驱动已移植；物理链路、BAT_SHOW 与电池阈值待验证' },
  { label: '侧灯 10 个候选灯位 / 模式 1..4', status: 'experimental', note: '叠加层与持久化已实现；灯位映射与观感待硬件确认' },
  { label: 'VialRGB 直接逐灯模式（OpenRGB / SignalRGB）', status: 'disabled', note: 'SIGNALRGB_ENABLE 未启用，仅保留效果模式' },
  { label: '休眠 / 旋钮唤醒', status: 'disabled', note: 'G75 park / 唤醒脚未确认，当前固件禁用睡眠' },
];

const CAP_STYLE: Record<CapabilityStatus, { label: string; tone: 'green' | 'amber' | 'violet' | 'neutral' }> = {
  verified: { label: '已确认', tone: 'green' },
  pending: { label: '待确认', tone: 'amber' },
  experimental: { label: '实验性', tone: 'violet' },
  disabled: { label: '未启用', tone: 'neutral' },
};

export function PerformancePage() {
  const {
    connection,
    connecting,
    webHidSupported,
    layerCount,
    layers,
    encoders,
    layerLoading,
    layerErrors,
    activeLayer,
    selectLayer,
    loadLayer,
    loadEncoder,
    lighting,
    lightingInfo,
    supportedEffects,
    activity,
    getFrames,
  } = useDevice();

  const [frames, setFrames] = useState<FrameLog[]>([]);
  const [liveLog, setLiveLog] = useState(true);
  const [logTab, setLogTab] = useState<'frames' | 'actions'>('frames');
  const [encBusy, setEncBusy] = useState(false);

  const [captureActive, setCaptureActive] = useState(false);
  const [pressed, setPressed] = useState<Set<string>>(new Set());
  const [lastKey, setLastKey] = useState<{ code: string; key: string; id: string | null } | null>(null);
  const captureRef = useRef<HTMLDivElement>(null);

  const hs = connection.handshake;
  const layerMap = layers[activeLayer] ?? null;
  const loadingLayer = !!layerLoading[activeLayer];
  const meta = LAYER_META[activeLayer] ?? { name: `Layer ${activeLayer}`, color: '#64748b' };
  const status = connection.status;

  // Poll the client's frame ring buffer (it lives outside React state).
  useEffect(() => {
    if (status !== 'connected') return;
    const update = () => setFrames(getFrames());
    update();
    if (!liveLog) return;
    const timer = window.setInterval(update, 700);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, liveLog, activeLayer]);

  const lastKeyInfo = useMemo(() => {
    if (!lastKey) return null;
    if (!lastKey.id) return { ...lastKey, pos: null, keycode: null as number | null, info: null };
    const pos = positionById(lastKey.id) ?? null;
    const code = layerMap && lastKey.id ? layerMap[lastKey.id] : null;
    return { ...lastKey, pos, keycode: code ?? null, info: code != null ? keycodeInfo(code) : null };
  }, [lastKey, layerMap]);

  async function readAllEncoders() {
    setEncBusy(true);
    try {
      for (let i = 0; i < layerCount; i++) await loadEncoder(i);
    } finally {
      setEncBusy(false);
    }
  }

  const onCaptureKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    const id = EVENT_CODE_TO_KEY[e.code] ?? null;
    setLastKey({ code: e.code, key: e.key, id });
    if (id) {
      setPressed((prev) => {
        const next = new Set(prev);
        next.add(id);
        return next;
      });
    }
  };

  const onCaptureKeyUp = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const id = EVENT_CODE_TO_KEY[e.code] ?? null;
    if (!id) return;
    setPressed((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  };

  const clearTester = () => {
    setPressed(new Set());
    setLastKey(null);
  };

  const header = (
    <PageHeader
      title="性能与诊断"
      subtitle="只读诊断：协议握手、旋钮映射、浏览器按键事件测试与原始 HID 帧日志"
      actions={
        <>
          <span className="soft-chip">
            <ShieldCheck size={14} /> 只读
          </span>
          <button
            className="btn btn--soft btn--sm"
            onClick={() => {
              setFrames(getFrames());
              clearTester();
            }}
            title="刷新帧日志并清空按键测试状态"
          >
            <RefreshCw size={15} /> 刷新诊断
          </button>
        </>
      }
    />
  );

  if (status !== 'connected') {
    return (
      <>
        {header}
        <ConnectionGate>{null}</ConnectionGate>
      </>
    );
  }

  if (!hs) {
    return (
      <>
        {header}
        <div className="state-card state-card--loading" role="status">
          <Spinner size={26} />
          <h3>正在等待握手信息…</h3>
          <p>读取 VIA / Vial 协议版本、UID 与图层数量。</p>
        </div>
      </>
    );
  }

  const viaOk = hs.viaProtocol === 9;
  const vialOk = hs.vialProtocol === 6;
  const rgbOk = hs.vialrgbProtocol === 1;
  const layerOk = hs.layerCount === 4;
  const isMock = connection.transport === 'mock';
  const framesNewest = [...frames].reverse();

  return (
    <>
      {header}
      <ConnectionGate>
        <div className="workspace-grid">
          <div className="workspace-main">
            <section className="card">
              <div className="card__head">
                <div>
                  <h2>协议握手</h2>
                  <p>
                    与真实固件相同的 VIA 9 / Vial 6 / VialRGB 1 握手流程；异常会在连接阶段直接报错。
                  </p>
                </div>
                <Tag tone={viaOk && vialOk ? 'green' : 'red'}>{viaOk && vialOk ? '握手通过' : '版本异常'}</Tag>
              </div>
              <div className="diag-grid">
                <div className={cx('diag-tile', viaOk ? 'is-ok' : 'is-bad')}>
                  <span className="diag-tile__label">VIA 协议</span>
                  <strong>{hs.viaProtocol}</strong>
                  <small>期望 9 · 命令 0x01</small>
                </div>
                <div className={cx('diag-tile', vialOk ? 'is-ok' : 'is-bad')}>
                  <span className="diag-tile__label">Vial 协议</span>
                  <strong>{hs.vialProtocol}</strong>
                  <small>期望 6 · 命令 0xFE 0x00</small>
                </div>
                <div className={cx('diag-tile', rgbOk ? 'is-ok' : 'is-warn')}>
                  <span className="diag-tile__label">VialRGB 协议</span>
                  <strong>{hs.vialrgbProtocol}</strong>
                  <small>{rgbOk ? 'VialRGB 1 已启用' : '未启用，灯光页不可用'}</small>
                </div>
                <div className={cx('diag-tile', layerOk ? 'is-ok' : 'is-warn')}>
                  <span className="diag-tile__label">图层数量</span>
                  <strong>{hs.layerCount}</strong>
                  <small>命令 0x11 · 固件当前 4 层</small>
                </div>
                <div className="diag-tile">
                  <span className="diag-tile__label">定义大小</span>
                  <strong>{hs.definitionSize} B</strong>
                  <small>LZMA 定义未下载（前端使用内置布局）</small>
                </div>
                <div className="diag-tile">
                  <span className="diag-tile__label">UID</span>
                  <strong className="mono">{hs.uid}</strong>
                  <small>Vial 唯一标识（小端读取）</small>
                </div>
              </div>
              <div className="diag-checks">
                <span>
                  <CheckCircle2 size={15} /> 矩阵 6×16 · 82 键位（81 + 滚轮按压 4,15）
                </span>
                <span>
                  <CheckCircle2 size={15} /> VialRGB GET_INFO {lightingInfo ? `v${lightingInfo.version} · flags ${lightingInfo.flags} · max ${lightingInfo.maxBrightness}` : '—'}
                </span>
                <span>
                  <CheckCircle2 size={15} /> 支持灯效 {supportedEffects.length || (rgbOk ? '—' : 0)} 个
                  {lighting ? ` · 当前 #${lighting.id}` : ''}
                </span>
              </div>
              {isMock && (
                <p className="muted-note">
                  当前连接的是内置模拟固件：以上数值由演示设备按真实键盘的回读值生成，用于校验报文格式与界面流程。
                </p>
              )}
            </section>

            <section className="card">
              <div className="card__head">
                <div>
                  <h2>按键事件测试（浏览器）</h2>
                  <p>点击下方测试区域后按下键盘按键，查看浏览器事件与 G75 物理键位、当前层键码的对应关系。</p>
                </div>
                <button className="btn btn--ghost btn--sm" onClick={clearTester} disabled={pressed.size === 0 && !lastKey}>
                  清空测试状态
                </button>
              </div>

              <div className="tester-toolbar">
                <span className="tester-toolbar__label">测试图层</span>
                <div className="chip-row chip-row--dense">
                  {Array.from({ length: layerCount }, (_, i) => (
                    <button
                      key={i}
                      className={cx('chip', i === activeLayer && 'is-active')}
                      onClick={() => selectLayer(i)}
                      title={LAYER_META[i]?.description}
                    >
                      Layer {i}
                      {layers[i] ? '' : ' · 未读取'}
                    </button>
                  ))}
                </div>
                {loadingLayer && (
                  <span className="tester-toolbar__loading">
                    <Spinner size={14} /> 正在读取 Layer {activeLayer}…
                  </span>
                )}
                {layerErrors[activeLayer] && !loadingLayer && (
                  <span className="tester-toolbar__error">
                    <AlertTriangle size={14} /> {layerErrors[activeLayer]}
                  </span>
                )}
              </div>

              <div
                ref={captureRef}
                className={cx('keytest-capture', captureActive && 'is-active')}
                tabIndex={0}
                role="application"
                aria-label="按键事件测试区域：聚焦后按下键盘按键"
                onFocus={() => setCaptureActive(true)}
                onBlur={() => {
                  setCaptureActive(false);
                  setPressed(new Set());
                }}
                onKeyDown={onCaptureKeyDown}
                onKeyUp={onCaptureKeyUp}
              >
                <Keyboard size={18} />
                {captureActive ? (
                  <span>
                    测试区域已聚焦：现在按下任意按键。按 <kbd className="kbd">Tab</kbd> 等也会被拦截用于测试；点击别处结束。
                  </span>
                ) : (
                  <span>点击这里启用测试区域，然后按下键盘按键。浏览器只在此处捕获事件，不会影响其他页面元素。</span>
                )}
                <span className="keytest-capture__lights" aria-hidden="true">
                  {[0, 1, 2].map((i) => (
                    <i key={i} className={captureActive ? 'is-on' : ''} />
                  ))}
                </span>
              </div>

              <div className="keytest-readout">
                {lastKeyInfo ? (
                  <>
                    <div className="keytest-readout__event">
                      <span className="soft-chip">event.code · {lastKeyInfo.code}</span>
                      <span className="soft-chip">event.key · {lastKeyInfo.key || '（空）'}</span>
                    </div>
                    {lastKeyInfo.pos ? (
                      <div className="keytest-readout__detail">
                        <span className="sel-key">{lastKeyInfo.pos.label}</span>
                        <span className="muted">
                          物理键 ({lastKeyInfo.pos.row},{lastKeyInfo.pos.col}) · Layer {activeLayer} {meta.name}
                        </span>
                        {lastKeyInfo.info ? (
                          <>
                            <strong>{lastKeyInfo.info.name}</strong>
                            <code>{hex4(lastKeyInfo.keycode ?? 0)}</code>
                          </>
                        ) : (
                          <span className="muted">当前层尚未读取键码</span>
                        )}
                      </div>
                    ) : (
                      <div className="keytest-readout__detail">
                        <AlertTriangle size={15} />
                        <span>此按键没有映射到 G75 V2 的 82 个物理位置（可能是小键盘、厂商键、Fn 或浏览器默认屏蔽的键）。</span>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="muted-note">尚未捕获按键事件。聚焦测试区域后按任意键，这里会显示 event.code / event.key 与对应键位。</p>
                )}
              </div>

              {layerMap ? (
                <div className="keytest-board">
                  <KeyboardBoard
                    variant="keymap"
                    layerMap={layerMap}
                    showLegends
                    pressedIds={pressed}
                  />
                </div>
              ) : (
                <div className="keytest-board-empty">
                  <p>Layer {activeLayer} 尚未读取，无法显示键位测试高亮。</p>
                  <button className="btn btn--soft btn--sm" onClick={() => void loadLayer(activeLayer)} disabled={loadingLayer}>
                    {loadingLayer ? <Spinner size={14} /> : <RefreshCw size={14} />} 读取 Layer {activeLayer}
                  </button>
                </div>
              )}
              <p className="muted-note">
                这是浏览器键盘事件的测试，不读取键盘矩阵，也不代表固件回报。Fn 层按住 Fn 才会实际生效，浏览器无法模拟 Fn；请用上方图层切换查看各层键码。鼠标点击 / 拖动会结束测试区域焦点。
              </p>
            </section>

            <section className="card">
              <div className="card__head">
                <div>
                  <h2>旋钮映射（encoder 0，4 层）</h2>
                  <p>Vial 0xFE 0x03 读取逆时针 / 顺时针键码；写入走 VIA 0x15 并由 0x14 回读校验。</p>
                </div>
                <button className="btn btn--soft btn--sm" onClick={() => void readAllEncoders()} disabled={encBusy}>
                  {encBusy ? <Spinner size={15} /> : <RotateCw size={15} />}
                  {encBusy ? '读取中…' : '读取全部旋钮映射'}
                </button>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>图层</th>
                      <th>逆时针 CCW</th>
                      <th>顺时针 CW</th>
                      <th>状态</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from({ length: layerCount }, (_, i) => {
                      const enc = encoders[i];
                      const m = LAYER_META[i] ?? { name: `Layer ${i}`, color: '#64748b' };
                      return (
                        <tr key={i} className={cx(i === activeLayer && 'is-current')}>
                          <td>
                            <span className="layer-dot" style={{ background: m.color }} />
                            Layer {i} · {m.name}
                          </td>
                          <td>
                            {enc ? (
                              <>
                                <strong>{keycodeInfo(enc.ccw).name}</strong>
                                <code>{hex4(enc.ccw)}</code>
                              </>
                            ) : (
                              <span className="muted">尚未读取</span>
                            )}
                          </td>
                          <td>
                            {enc ? (
                              <>
                                <strong>{keycodeInfo(enc.cw).name}</strong>
                                <code>{hex4(enc.cw)}</code>
                              </>
                            ) : (
                              <span className="muted">尚未读取</span>
                            )}
                          </td>
                          <td>
                            {enc ? (
                              <Tag tone={enc.ccw === KC.TRNS && enc.cw === KC.TRNS ? 'amber' : 'green'}>
                                {enc.ccw === KC.TRNS && enc.cw === KC.TRNS ? '透明' : '已读取'}
                              </Tag>
                            ) : (
                              <Tag>未读取</Tag>
                            )}
                          </td>
                          <td>
                            <button
                              className="btn btn--ghost btn--sm"
                              onClick={() => void loadEncoder(i)}
                              title={`读取 Layer ${i} 的旋钮映射`}
                            >
                              读取
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="muted-note">
                Layer 0 默认逆时针 VOLD (0x00AA)、顺时针 VOLU (0x00A9)；Layer 1-3 默认透明 (0x0001)。滚轮按压在矩阵 (4,15)，作为普通键码在「键盘映射」中分配。
              </p>
            </section>

            <section className="card">
              <div className="card__head">
                <div>
                  <h2>日志</h2>
                  <p>原始帧来自 VialClient 环形缓冲（保留最近 64 帧）；操作记录保留最近 60 条。</p>
                </div>
                <div className="log-tools">
                  <div className="seg" role="tablist" aria-label="日志类型">
                    <button
                      role="tab"
                      aria-selected={logTab === 'frames'}
                      className={cx('seg__btn', logTab === 'frames' && 'is-active')}
                      onClick={() => setLogTab('frames')}
                    >
                      <Terminal size={14} /> 原始帧
                    </button>
                    <button
                      role="tab"
                      aria-selected={logTab === 'actions'}
                      className={cx('seg__btn', logTab === 'actions' && 'is-active')}
                      onClick={() => setLogTab('actions')}
                    >
                      <Activity size={14} /> 操作记录
                    </button>
                  </div>
                  <Switch checked={liveLog} onChange={setLiveLog} label="实时刷新" />
                  <button className="btn btn--ghost btn--sm" onClick={() => setFrames(getFrames())}>
                    <RefreshCw size={14} /> 刷新
                  </button>
                </div>
              </div>

              {logTab === 'frames' ? (
                <div className="frame-log" role="log" aria-label="原始 HID 帧">
                  {framesNewest.length === 0 ? (
                    <p className="muted-note">还没有帧记录。切换图层或执行一次读取 / 写入后，这里会出现 32 字节原始报告。</p>
                  ) : (
                    framesNewest.map((f, idx) => (
                      <div key={`${f.at}-${idx}-${f.dir}`} className={cx('frame-row', `frame-row--${f.dir}`)}>
                        <span className="frame-row__time">{clock(f.at, true)}</span>
                        <span className="frame-row__dir">{f.dir === 'tx' ? 'TX' : 'RX'}</span>
                        <span className="frame-row__label">{f.label ?? ''}</span>
                        <code className="frame-row__hex">{f.hex || '—'}</code>
                      </div>
                    ))
                  )}
                  <p className="muted-note frame-log__note">
                    显示的是去掉末尾 0x00 填充后的原始字节；Vial 的 0xFE 命令响应不带命令回显。VialRGB GET_INFO 回复示例：08 40 01 00 FF。
                  </p>
                </div>
              ) : (
                <div className="activity-log" role="log" aria-label="操作记录">
                  {activity.length === 0 ? (
                    <p className="muted-note">还没有操作记录。</p>
                  ) : (
                    activity.map((a) => (
                      <div key={a.id} className={cx('activity-row', `activity-row--${a.kind}`)}>
                        <span className="activity-row__time">{clock(a.at)}</span>
                        <span className="activity-row__dot" />
                        <span className="activity-row__text">{a.text}</span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </section>

            <section className="card">
              <div className="card__head">
                <div>
                  <h2>固件能力边界（移植版）</h2>
                  <p>状态来自 port_g75v2 的探针日志与硬件验证记录，用于避免把“已编译”误当成“已确认”。</p>
                </div>
                <span className="soft-chip">
                  <Cpu size={14} /> SH68F90A · G75 V2
                </span>
              </div>
              <ul className="cap-list">
                {CAPABILITIES.map((c) => {
                  const style = CAP_STYLE[c.status];
                  return (
                    <li key={c.label} className={cx('cap-row', `cap-row--${c.status}`)}>
                      <span className="cap-row__mark">
                        {c.status === 'verified' ? <CheckCircle2 size={17} /> : <AlertTriangle size={17} />}
                      </span>
                      <span className="cap-row__text">
                        <strong>{c.label}</strong>
                        <small>{c.note}</small>
                      </span>
                      <Tag tone={style.tone}>{style.label}</Tag>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>

          <aside className="workspace-side" aria-label="诊断摘要">
            <section className="card inspector-card">
              <div className="card__head card__head--tight">
                <div>
                  <h2>设备摘要</h2>
                  <p>{isMock ? '演示设备（模拟固件）' : 'WebHID 原始 HID 集合'}</p>
                </div>
                {isMock ? <Tag tone="violet">演示</Tag> : <Tag tone="green">实时</Tag>}
              </div>
              <dl className="prop-list prop-list--dense">
                <div>
                  <dt>产品</dt>
                  <dd>{connection.productName}</dd>
                </div>
                <div>
                  <dt>VID:PID</dt>
                  <dd>
                    <code>3837:3016</code>
                  </dd>
                </div>
                <div>
                  <dt>HID 集合</dt>
                  <dd>
                    usage page <code>0xFF60</code> · usage <code>0x61</code> · 32 字节报告
                  </dd>
                </div>
                <div>
                  <dt>序列号</dt>
                  <dd>
                    <code>{connection.serial || '—'}</code>
                  </dd>
                </div>
                <div>
                  <dt>UID</dt>
                  <dd>
                    <code>{hs.uid}</code>
                  </dd>
                </div>
                <div>
                  <dt>图层 / 键位</dt>
                  <dd>
                    {hs.layerCount} 层 · 82 键位（81 键 + (4,15)）· 6×16 矩阵
                  </dd>
                </div>
                <div>
                  <dt>Vial 定义大小</dt>
                  <dd>{hs.definitionSize} B（压缩后）</dd>
                </div>
                <div>
                  <dt>浏览器 WebHID</dt>
                  <dd>
                    {webHidSupported ? (
                      <Tag tone="green">navigator.hid 可用</Tag>
                    ) : (
                      <Tag tone="amber">不可用（仅演示设备）</Tag>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>连接状态</dt>
                  <dd>
                    {connecting ? '正在重连…' : status === 'connected' ? '已连接' : status}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="card inspector-card">
              <div className="card__head card__head--tight">
                <div>
                  <h2>性能字段说明</h2>
                  <p>为什么这里没有轮询率 / 去抖滑杆</p>
                </div>
                <Gauge size={17} />
              </div>
              <p className="fx-desc">
                VIA / Vial / VialRGB 协议没有暴露轮询率（回报率）、按键去抖时间或电池电量的主机读写命令；G75 V2 移植固件的文档也没有可配置的对应字段。因此本页只展示可从设备回读的握手、编码器与原始帧信息，不虚构可调项。
              </p>
              <ul className="note-list note-list--compact">
                <li>
                  <strong>轮询率：</strong>未通过 Vial 暴露；演示设备不模拟 USB 轮询时序。
                </li>
                <li>
                  <strong>去抖 / 扫描率：</strong>由固件矩阵扫描逻辑固定，本页面不提供修改。
                </li>
                <li>
                  <strong>电量：</strong>Vial 协议无可读字段；固件仅提供 Fn+B 电量灯显（BAT_SHOW，待硬件确认）。
                </li>
                <li>
                  <strong>按键测试：</strong>只反映浏览器 KeyboardEvent 与内置键位映射，不代表键盘矩阵回报。
                </li>
              </ul>
              <div className="inspector-actions">
                <button
                  className="btn btn--soft btn--sm"
                  onClick={() => void loadLayer(activeLayer)}
                  disabled={loadingLayer}
                >
                  {loadingLayer ? <Spinner size={14} /> : <RefreshCw size={14} />} 重新读取 Layer {activeLayer}
                </button>
              </div>
            </section>
          </aside>
        </div>
      </ConnectionGate>
    </>
  );
}
