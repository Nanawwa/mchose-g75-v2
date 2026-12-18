import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import {
  Check,
  CircleDot,
  Lightbulb,
  Lock,
  Palette,
  RefreshCw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Undo2,
} from 'lucide-react';
import { PageHeader, Slider, Spinner, Switch, Tag, EmptyState } from '../components/ui';
import { KeyboardBoard } from '../components/KeyboardBoard';
import { ConnectionGate } from '../components/DeviceState';
import { Modal } from '../components/Modal';
import { isWritableTransport, useDevice } from '../state/device';
import type { PageId } from '../navigation';
import {
  DEFAULT_LIGHTING,
  EFFECT_BY_ID,
  EFFECT_FILTERS,
  SKY_BLUE_LIGHTING,
  SUPPORTED_EFFECT_IDS,
  effectById,
  hsv255ToHex,
  type LightingEffect,
  type LightingMode,
} from '../data/effects';
import {
  SIDE_LIGHT_COLORS,
  SIDE_LIGHT_MODES,
  sideLightColor,
  sideLightMode,
} from '../data/sideLight';

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

const EFFECT_LIBRARY_KEY = 'g75v2.webdriver.effectLibrary.v1';

function loadHiddenEffects(): Set<number> {
  try {
    const raw = window.localStorage.getItem(EFFECT_LIBRARY_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(
      Array.isArray(parsed)
        ? parsed.filter((id): id is number => Number.isInteger(id) && id > 0)
        : [],
    );
  } catch {
    return new Set();
  }
}

function sameMode(a: LightingMode | null, b: LightingMode | null): boolean {
  if (!a || !b) return a === b;
  return a.id === b.id && a.speed === b.speed && a.hue === b.hue && a.sat === b.sat && a.value === b.value;
}

function swatchBackground(effect: LightingEffect, draft: LightingMode | null): string {
  const hue = draft ? Math.round((draft.hue / 255) * 360) : 190;
  const sat = draft ? Math.round((draft.sat / 255) * 100) : 70;
  const light = draft ? 46 + Math.round((draft.value / 255) * 14) : 56;
  if (effect.rainbow) {
    return 'linear-gradient(115deg, #ff6b6b, #f9c74f, #7bdc8a, #4cc9f0, #8b7bff, #ff7bd5, #ff6b6b)';
  }
  switch (effect.group) {
    case 'solid':
    case 'reactive':
      return `hsl(${hue} ${sat}% ${light}%)`;
    case 'wave':
      return `linear-gradient(100deg, hsl(${hue} ${sat}% 28%), hsl(${hue} ${sat}% ${light}%), hsl(${(hue + 45) % 360} ${sat}% 42%))`;
    case 'ripple':
      return `radial-gradient(circle at 34% 52%, hsl(${hue} ${sat}% 70%) 0 5%, transparent 6% 15%, hsl(${hue} ${sat}% ${light}%) 16% 23%, transparent 24% 33%, hsl(${hue} ${sat}% 45%) 34% 40%, transparent 41%), hsl(${hue} ${Math.max(20, sat - 25)}% 15%)`;
    default:
      return `radial-gradient(120% 130% at 20% 0%, hsl(${hue} ${sat}% ${light}%) 0%, hsl(${(hue + 35) % 360} ${sat}% 24%) 55%, #0f172a 100%)`;
  }
}

const COLOR_PRESETS: Array<{ name: string; hue: number; sat: number }> = [
  { name: '天蓝', hue: 135, sat: 150 },
  { name: '红', hue: 0, sat: 240 },
  { name: '橙', hue: 18, sat: 240 },
  { name: '黄', hue: 43, sat: 230 },
  { name: '绿', hue: 85, sat: 230 },
  { name: '青', hue: 128, sat: 235 },
  { name: '蓝', hue: 165, sat: 240 },
  { name: '紫', hue: 200, sat: 230 },
  { name: '粉', hue: 225, sat: 190 },
  { name: '白', hue: 0, sat: 0 },
];

interface LightingPageProps {
  onNavigate: (page: PageId) => void;
}

export function LightingPage({ onNavigate }: LightingPageProps) {
  const {
    connection,
    canWrite,
    writeEnabled,
    setWriteEnabled,
    lighting,
    lightingInfo,
    supportedEffects,
    lightingError,
    applyLighting,
    refreshLighting,
    sideLight,
    updateSideLight,
  } = useDevice();

  const [draft, setDraft] = useState<LightingMode | null>(lighting);
  const [filter, setFilter] = useState('all');
  const [previewOn, setPreviewOn] = useState(true);
  const [rippleOrigin, setRippleOrigin] = useState<{ x: number; y: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [hiddenIds, setHiddenIds] = useState<Set<number>>(loadHiddenEffects);
  const [libraryOpen, setLibraryOpen] = useState(false);

  useEffect(() => {
    setDraft(lighting ? { ...lighting } : null);
  }, [lighting]);

  useEffect(() => {
    try {
      window.localStorage.setItem(EFFECT_LIBRARY_KEY, JSON.stringify([...hiddenIds]));
    } catch {
      // localStorage can be unavailable in privacy modes; the library still works for this session.
    }
  }, [hiddenIds]);

  const effect = draft ? effectById(draft.id) : null;
  const deviceEffect = lighting ? effectById(lighting.id) : null;
  const dirty = useMemo(() => !sameMode(draft, lighting), [draft, lighting]);
  const liveReadOnly = isWritableTransport(connection.transport) && !canWrite;

  const effectIds = supportedEffects.length > 0 ? supportedEffects : SUPPORTED_EFFECT_IDS;
  const effectKey = effectIds.join(',');
  const allEffects = useMemo(() => {
    const ids = effectKey.split(',').map(Number);
    return ids.map((id) => EFFECT_BY_ID[id] ?? effectById(id));
  }, [effectKey]);
  const effects = useMemo(() => {
    const filterDef = EFFECT_FILTERS.find((f) => f.id === filter) ?? EFFECT_FILTERS[0];
    return allEffects.filter((fx) => !hiddenIds.has(fx.id)).filter(filterDef.match);
  }, [allEffects, filter, hiddenIds]);

  const toggleEffectVisible = (id: number) => {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const refresh = async () => {
    setRefreshing(true);
    try {
      await refreshLighting();
    } finally {
      setRefreshing(false);
    }
  };

  const performApply = async (mode: LightingMode) => {
    setBusy(true);
    try {
      await applyLighting(mode);
    } finally {
      setBusy(false);
    }
  };

  const handleApply = async () => {
    if (!draft || !dirty || busy) return;
    if (!canWrite) setWriteEnabled(true);
    await performApply(draft);
  };

  const patchDraft = (patch: Partial<LightingMode>) => {
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const presetSky = () => setDraft({ ...SKY_BLUE_LIGHTING });
  const resetDraft = () => setDraft(lighting ? { ...lighting } : lighting);

  const header = (
    <PageHeader
      title="灯光效果"
      subtitle={
        lighting
          ? `VialRGB ${lightingInfo?.version ?? '—'} · ${effectIds.length} 个可用灯效 · 设备当前：ID ${lighting.id} ${deviceEffect?.name ?? ''}`
          : 'VialRGB 主灯效果、亮度、速度与颜色'
      }
      actions={
        <>
          <span className="soft-chip">
            <Lightbulb size={14} /> VialRGB {lightingInfo?.version ?? '—'}
          </span>
          <button className="btn btn--ghost btn--sm" onClick={() => setLibraryOpen(true)} title="选择网页灯效库中显示的灯效">
            <SlidersHorizontal size={15} /> 灯效库 {allEffects.filter((fx) => !hiddenIds.has(fx.id)).length}/{allEffects.length}
          </button>
          <button className="btn btn--soft btn--sm" onClick={() => void refresh()} disabled={refreshing || connection.status !== 'connected'}>
            {refreshing ? <Spinner size={15} /> : <RefreshCw size={15} />}
            从设备读取
          </button>
        </>
      }
    />
  );

  if (connection.status !== 'connected') {
    return (
      <>
        {header}
        <ConnectionGate>{null}</ConnectionGate>
      </>
    );
  }

  if (!lighting && lightingError) {
    return (
      <>
        {header}
        <EmptyState
          tone="error"
          icon={<Lightbulb size={26} />}
          title="主灯控制不可用"
          description={
            <>
              <span>{lightingError}</span>
              <br />
              <span className="muted">
                当前连接的固件可能未启用 VialRGB（vialrgb=0），或没有回复 VIALRGB_GET_INFO。键位映射与诊断页面不受影响。
              </span>
            </>
          }
          actions={
            <button className="btn btn--primary" onClick={() => void refresh()} disabled={refreshing}>
              {refreshing ? <Spinner size={16} /> : <RefreshCw size={16} />}
              重新读取 VialRGB
            </button>
          }
        />
      </>
    );
  }

  if (!draft || !effect) {
    return (
      <>
        {header}
        <div className="state-card state-card--loading" role="status">
          <Spinner size={26} />
          <h3>正在读取 VialRGB 状态…</h3>
          <p>读取当前灯效 id、速度、色相、饱和度与亮度。</p>
        </div>
      </>
    );
  }

  const hue = draft.hue;
  const sat = draft.sat;
  const color = effect.rainbow ? null : hsv255ToHex(draft.hue, draft.sat, 255);
  const currentHueColor = hsv255ToHex(draft.hue, 255, 255);
  const sideMode = sideLightMode(sideLight.mode);
  const sideColor = sideLightColor(sideLight.color);
  const hasRipple = ['ripple'].includes(effect.group);
  const skySupported = effectIds.includes(SKY_BLUE_LIGHTING.id);

  return (
    <>
      {header}
      <ConnectionGate>
        {lightingError && (
          <div className="callout callout--warn callout--compact">
            <Sparkles size={16} />
            <div>
              <strong>上次刷新出现问题</strong>
              <p>{lightingError}</p>
            </div>
          </div>
        )}

        {liveReadOnly && (
          <div className="callout callout--info callout--compact">
            <Lock size={16} />
            <div>
              <strong>当前是只读连接</strong>
              <p>可以先预览灯效与参数；点击「应用到键盘」会先提示解锁写入，解锁后才会真正发送 VIALRGB_SET_MODE。</p>
              <button className="btn btn--primary btn--sm" onClick={() => setWriteEnabled(true)} style={{ marginTop: 8 }}>
                <Lock size={14} /> 解锁写入
              </button>
            </div>
          </div>
        )}

        <div className="workspace-grid">
          <div className="workspace-main">
            <section className="card lighting-stage-card">
              <div className="card__head">
                <div>
                  <h2>实时预览</h2>
                  <p>
                    正在预览 <strong>#{effect.id} {effect.name}</strong> · {effect.zh}
                    {effect.featured && ' · 当前设备选定效果'}
                  </p>
                </div>
                <div className="board-card__tools">
                  <span className="fx-live-chip">
                    <i /> 软件预览
                  </span>
                  <Switch checked={previewOn} onChange={setPreviewOn} label="动效预览" />
                </div>
              </div>

              <div className="lighting-stage">
                <div className="lighting-stage__top">
                  <span className="lighting-stage__label">
                    <Palette size={14} /> 主灯 VialRGB · 16×6 LED 网格
                  </span>
                  {hasRipple ? (
                    <span className="lighting-stage__hint">
                      单击键盘上的按键设置涟漪预览起点
                      {rippleOrigin ? ` · (${rippleOrigin.x.toFixed(1)}, ${rippleOrigin.y.toFixed(1)})` : ' · 默认中心'}
                    </span>
                  ) : (
                    <span className="lighting-stage__hint">
                      亮度 {Math.round((draft.value / 255) * 100)}% · 速度 {Math.round((draft.speed / 255) * 100)}%
                    </span>
                  )}
                </div>
                <KeyboardBoard
                  variant="lighting"
                  lighting={draft}
                  onSelect={(pos) => setRippleOrigin({ x: pos.x + pos.w / 2, y: pos.y + pos.h / 2 })}
                  rippleOrigin={rippleOrigin}
                  animate={previewOn}
                />
                <div className="lighting-stage__bottom">
                  <span>
                    <i style={{ background: color ?? 'conic-gradient(#ff6b6b,#f9c74f,#7bdc8a,#4cc9f0,#8b7bff,#ff6b6b)' }} />
                    {effect.rainbow ? '彩虹色轮（固件生成）' : `颜色 ${color}`}
                  </span>
                  <span>色相 {hue} · 饱和 {sat} · 亮度 {draft.value} · 速度 {draft.speed}</span>
                </div>
              </div>
              <p className="muted-note lighting-stage-card__note">
                预览由浏览器按灯效类型近似绘制，用于选择效果与调参；真实灯效节奏以键盘固件渲染为准。
              </p>
            </section>

            <section className="card param-card">
              <div className="card__head">
                <div>
                  <h2>灯效参数</h2>
                  <p>参数与灯效 id 一起通过 VIALRGB_SET_MODE 写入；应用后会自动回读验证。</p>
                </div>
                <span className={cx('sync-chip', dirty ? 'is-dirty' : 'is-synced')}>
                  <i /> {dirty ? '有未应用的修改' : '与设备已同步'}
                </span>
              </div>

              <div className="param-grid">
                <div className="param-col">
                  <div className="param-block">
                    <div className="param-block__title">
                      <span>亮度</span>
                      <code>value {draft.value}</code>
                    </div>
                    <Slider
                      label=""
                      value={draft.value}
                      min={0}
                      max={255}
                      onChange={(v) => patchDraft({ value: v })}
                      formatValue={(v) => `${Math.round((v / 255) * 100)}% · ${v}/255`}
                      minLabel="暗"
                      maxLabel="亮"
                    />
                  </div>
                  <div className="param-block">
                    <div className="param-block__title">
                      <span>速度</span>
                      <code>speed {draft.speed}</code>
                    </div>
                    <Slider
                      label=""
                      value={draft.speed}
                      min={0}
                      max={255}
                      onChange={(v) => patchDraft({ speed: v })}
                      formatValue={(v) => `${Math.round((v / 255) * 100)}% · ${v}/255`}
                      minLabel="慢"
                      maxLabel="快"
                      hint="部分灯效（如常亮、单色）忽略速度字段，固件仍会保存该值。"
                    />
                  </div>
                </div>

                <div className="param-col param-col--color">
                  <div className="color-head">
                    <div
                      className="color-swatch"
                      style={{
                        background: color ?? 'conic-gradient(from 90deg, #ff6b6b, #f9c74f, #7bdc8a, #4cc9f0, #8b7bff, #ff6b6b)',
                      }}
                    >
                      {effect.rainbow && <Sparkles size={18} />}
                    </div>
                    <div className="color-head__info">
                      <strong>{effect.rainbow ? '彩虹色轮' : '当前颜色'}</strong>
                      <span>{effect.rainbow ? '彩虹变体忽略自定义色相 / 饱和度' : `${color} · H ${hue} S ${sat}`}</span>
                    </div>
                  </div>

                  {effect.rainbow ? (
                    <div className="callout callout--info callout--compact">
                      <Sparkles size={15} />
                      <div>
                        <strong>此灯效为彩虹变体</strong>
                        <p>固件在写入时会把颜色模式切到色轮（AULA_FX_COLOR_WHEEL），自定义色相与饱和度不会生效。</p>
                      </div>
                    </div>
                  ) : (
                    <>
                      <Slider
                        label="色相"
                        value={hue}
                        min={0}
                        max={255}
                        onChange={(v) => patchDraft({ hue: v })}
                        formatValue={(v) => `${v} · ${Math.round((v / 255) * 360)}°`}
                        className="slider--hue"
                      />
                      <Slider
                        label="饱和度"
                        value={sat}
                        min={0}
                        max={255}
                        onChange={(v) => patchDraft({ sat: v })}
                        formatValue={(v) => `${v} · ${Math.round((v / 255) * 100)}%`}
                        className="slider--sat"
                        style={{ '--sat-from': `hsl(${(hue / 255) * 360} 0% 64%)`, '--sat-to': currentHueColor } as CSSProperties}
                      />
                      <div className="color-presets" role="group" aria-label="颜色预设">
                        {COLOR_PRESETS.map((c) => {
                          const selected = c.hue === hue && c.sat === sat;
                          return (
                            <button
                              key={c.name}
                              className={cx('color-preset', selected && 'is-active')}
                              title={`${c.name} · H ${c.hue} S ${c.sat}`}
                              onClick={() => patchDraft({ hue: c.hue, sat: c.sat })}
                            >
                              <i style={{ background: hsv255ToHex(c.hue, c.sat, 255) }} />
                              <span>{c.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div className="param-actions">
                <div className="param-actions__left">
                  <button
                    className="btn btn--soft btn--sm"
                    onClick={presetSky}
                    disabled={!skySupported}
                    title={skySupported ? '选择 ID 42 Lake 与天蓝参数（H 135 / S 150 / V 205 / 速度 127）' : '当前设备未上报 ID 42'}
                  >
                    <Sparkles size={15} /> 天蓝涟漪预设
                  </button>
                  <button
                    className="btn btn--ghost btn--sm"
                    onClick={resetDraft}
                    disabled={!dirty || busy}
                    title="丢弃未应用的修改，恢复为设备当前回读值"
                  >
                    <Undo2 size={15} /> 撤销修改
                  </button>
                </div>
                <button
                  className="btn btn--primary"
                  onClick={() => void handleApply()}
                  disabled={!dirty || busy}
                  title={
                    !dirty
                      ? '参数与设备当前状态一致'
                      : !canWrite
                        ? '只读连接：点击后先解锁写入'
                        : '通过 VIALRGB_SET_MODE 写入并回读'
                  }
                >
                  {busy ? <Spinner size={16} /> : <Save size={16} />}
                  {busy ? '正在写入…' : dirty ? '应用到键盘' : '已同步'}
                </button>
              </div>
              {draft.id === DEFAULT_LIGHTING.id && !dirty && (
                <p className="muted-note">
                  当前为固件移植版用户确认的 42 号按键触发天蓝涟漪（Lake / SOLID_MULTISPLASH）。
                </p>
              )}
            </section>

            <section className="card fx-library-card">
              <div className="card__head">
                <div>
                  <h2>灯效库</h2>
                  <p>
                    设备上报 {effectIds.length} 个 VialRGB 灯效 ID（仅列出受支持的 ID）。
                  </p>
                </div>
                <span className="soft-chip">点击选择 · 再应用</span>
              </div>

              <div className="chip-row" role="group" aria-label="灯效筛选">
                {EFFECT_FILTERS.map((f) => {
                  const count = effectIds.map((id) => EFFECT_BY_ID[id] ?? effectById(id)).filter(f.match).length;
                  return (
                    <button
                      key={f.id}
                      className={cx('chip', filter === f.id && 'is-active')}
                      onClick={() => setFilter(f.id)}
                    >
                      {f.label} <span className="chip__count">{count}</span>
                    </button>
                  );
                })}
              </div>

              <div className="fx-grid">
                {effects.length === 0 && (
                  <div className="kc-empty fx-empty">
                    <Sparkles size={20} />
                    <strong>此分类没有灯效</strong>
                    <span>切换上方筛选查看全部 {effectIds.length} 个灯效。</span>
                  </div>
                )}
                {effects.map((fx) => {
                  const active = fx.id === draft.id;
                  return (
                    <button
                      key={fx.id}
                      className={cx('fx-tile', active && 'is-active', fx.rainbow && 'is-rainbow')}
                      onClick={() => patchDraft({ id: fx.id })}
                      aria-pressed={active}
                      title={`选择 #${fx.id} ${fx.name}（${fx.zh}）`}
                    >
                      <span
                        className={cx('fx-tile__swatch', fx.rainbow && 'fx-tile__swatch--rainbow', `fx-tile__swatch--${fx.group}`)}
                        style={{ background: swatchBackground(fx, draft) }}
                      >
                        {active && (
                          <span className="fx-tile__check">
                            <Check size={13} />
                          </span>
                        )}
                      </span>
                      <span className="fx-tile__body">
                        <span className="fx-tile__row">
                          <span className="fx-tile__id">#{fx.id}</span>
                          {fx.featured && <span className="fx-tile__star">当前设备</span>}
                        </span>
                        <strong>{fx.name}</strong>
                        <small>{fx.zh}</small>
                        <span className="fx-tile__tags">
                          {fx.rainbow && <Tag tone="violet">彩虹</Tag>}
                          {fx.group === 'ripple' && <Tag tone="blue">涟漪</Tag>}
                          {fx.group === 'reactive' && <Tag tone="green">按键触发</Tag>}
                          {fx.group === 'wave' && <Tag>波浪</Tag>}
                          {fx.group === 'ambient' && <Tag>氛围</Tag>}
                          {fx.group === 'solid' && !fx.rainbow && <Tag>单色</Tag>}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          <aside className="workspace-side" aria-label="灯效检查器">
            <section className="card inspector-card">
              <div className="card__head card__head--tight">
                <div>
                  <h2>灯效详情</h2>
                  <p>当前选中的预览灯效</p>
                </div>
                <Tag tone="blue">#{effect.id}</Tag>
              </div>

              <div
                className={cx('fx-hero', effect.rainbow && 'fx-hero--rainbow', `fx-hero--${effect.group}`)}
                style={{ background: swatchBackground(effect, draft) }}
              >
                <span className="fx-hero__id">VialRGB #{effect.id}</span>
                <strong>{effect.name}</strong>
                <small>{effect.zh}</small>
              </div>

              <div className="fx-hero__meta">
                <code>{effect.vialName}</code>
                {effect.rainbow && <Tag tone="violet">彩虹变体</Tag>}
                {effect.featured && <Tag tone="blue">当前设备效果</Tag>}
              </div>
              <p className="fx-desc">{effect.description}</p>

              <dl className="prop-list">
                <div>
                  <dt>颜色控制</dt>
                  <dd>{effect.rainbow ? '固件色轮（不可自定义）' : '色相 / 饱和度可调'}</dd>
                </div>
                <div>
                  <dt>亮度与速度</dt>
                  <dd>value 0..255 · speed 0..255</dd>
                </div>
                <div>
                  <dt>预览类型</dt>
                  <dd>{effect.group === 'ripple' ? '按键触发 / 涟漪' : effect.group === 'wave' ? '波浪流动' : effect.group === 'reactive' ? '按键触发' : effect.group === 'solid' ? '常亮' : '氛围动效'}</dd>
                </div>
              </dl>

              <div className="inspector-actions">
                <button
                  className="btn btn--soft btn--sm"
                  onClick={presetSky}
                  disabled={!skySupported}
                  title="快速恢复当前设备选定效果 42 与天蓝参数"
                >
                  <Sparkles size={14} /> 恢复天蓝涟漪
                </button>
                <button
                  className="btn btn--ghost btn--sm"
                  onClick={resetDraft}
                  disabled={!dirty || busy}
                >
                  <Undo2 size={14} /> 撤销
                </button>
              </div>
              <p className="muted-note">
                使用「应用到键盘」后才会发送 SET_MODE；当前 {writeEnabled && isWritableTransport(connection.transport) ? '已解锁写入' : liveReadOnly ? '为只读连接' : '为本地演示写入'}。
              </p>
            </section>

            <section className="card inspector-card">
              <div className="card__head card__head--tight">
                <div>
                  <h2>设备当前状态</h2>
                  <p>来自 VIALRGB_GET_MODE 回读</p>
                </div>
                <span className={cx('sync-chip', dirty ? 'is-dirty' : 'is-synced')}>
                  <i /> {dirty ? '有未应用修改' : '已同步'}
                </span>
              </div>
              <dl className="prop-list prop-list--dense">
                <div>
                  <dt>当前灯效</dt>
                  <dd>
                    #{lighting!.id} {deviceEffect?.name} <span className="muted">（{deviceEffect?.zh}）</span>
                  </dd>
                </div>
                <div>
                  <dt>亮度 value</dt>
                  <dd>
                    {lighting!.value} / 255 <span className="muted">（{Math.round((lighting!.value / 255) * 100)}%）</span>
                  </dd>
                </div>
                <div>
                  <dt>速度 speed</dt>
                  <dd>
                    {lighting!.speed} / 255 <span className="muted">（{Math.round((lighting!.speed / 255) * 100)}%）</span>
                  </dd>
                </div>
                <div>
                  <dt>色相 hue</dt>
                  <dd>{lighting!.hue} / 255</dd>
                </div>
                <div>
                  <dt>饱和度 sat</dt>
                  <dd>{lighting!.sat} / 255</dd>
                </div>
                <div>
                  <dt>协议</dt>
                  <dd>
                    VialRGB {lightingInfo?.version ?? '—'} · flags {lightingInfo?.flags ?? '—'} · max {lightingInfo?.maxBrightness ?? '—'}
                  </dd>
                </div>
                <div>
                  <dt>支持灯效</dt>
                  <dd>{effectIds.length} 个 ID</dd>
                </div>
              </dl>
              <p className="muted-note">
                {dirty
                  ? `草稿与设备有差异：${[
                      draft.id !== lighting!.id ? `灯效 #${lighting!.id}→#${draft.id}` : null,
                      draft.value !== lighting!.value ? `亮度 ${lighting!.value}→${draft.value}` : null,
                      draft.speed !== lighting!.speed ? `速度 ${lighting!.speed}→${draft.speed}` : null,
                      draft.hue !== lighting!.hue ? `色相 ${lighting!.hue}→${draft.hue}` : null,
                      draft.sat !== lighting!.sat ? `饱和 ${lighting!.sat}→${draft.sat}` : null,
                    ]
                      .filter(Boolean)
                      .join('；')}`
                  : '草稿与设备回读一致。'}
              </p>
            </section>

            <section className="card inspector-card">
              <div className="card__head card__head--tight">
                <div>
                  <h2>侧灯快捷控制</h2>
                  <p>本地预览 · 与主灯独立的旋钮侧灯</p>
                </div>
                <CircleDot size={17} />
              </div>
              <div className="chip-row chip-row--dense" role="group" aria-label="侧灯模式">
                {SIDE_LIGHT_MODES.map((m) => (
                  <button
                    key={m.id}
                    className={cx('chip', sideLight.mode === m.id && 'is-active')}
                    onClick={() => updateSideLight({ mode: m.id })}
                    title={m.description}
                  >
                    {m.zh}
                  </button>
                ))}
              </div>
              <div className="side-swatches">
                {SIDE_LIGHT_COLORS.map((c) => (
                  <button
                    key={c.id}
                    className={cx('side-swatch', sideLight.color === c.id && 'is-active')}
                    style={{ background: c.hex }}
                    onClick={() => updateSideLight({ color: c.id })}
                    disabled={!sideMode.color && sideLight.mode !== 0}
                    title={`${c.name}${sideMode.color ? '' : '（当前模式不使用自定义颜色）'}`}
                    aria-label={`侧灯颜色 ${c.name}`}
                  />
                ))}
                <span className="side-swatches__label">
                  {sideMode.zh} · {sideColor.name}
                </span>
              </div>
              <Slider
                label="侧灯亮度"
                value={sideLight.brightness}
                min={0}
                max={9}
                onChange={(v) => updateSideLight({ brightness: v })}
                formatValue={(v) => `${v} / 9`}
                disabled={!sideMode.brightness && sideLight.mode !== 0}
              />
              <Slider
                label="侧灯速度"
                value={sideLight.speed}
                min={0}
                max={4}
                onChange={(v) => updateSideLight({ speed: v })}
                formatValue={(v) => `${v} / 4`}
                disabled={!sideMode.speed && sideLight.mode !== 0}
              />
              <button className="btn btn--soft btn--sm btn--block" onClick={() => onNavigate('side')}>
                <CircleDot size={15} /> 打开侧灯页面
              </button>
              <p className="muted-note">
                这里的侧灯参数是本地草稿；打开侧灯页面后可读取设备、应用并回读。
              </p>
            </section>
          </aside>
        </div>
      </ConnectionGate>
      <Modal
        open={libraryOpen}
        onClose={() => setLibraryOpen(false)}
        title="灯效库管理"
        subtitle="勾选要显示在网页灯效库中的灯效；保存在本机浏览器"
        icon={<SlidersHorizontal size={18} />}
        footer={
          <button className="btn btn--primary btn--sm" onClick={() => setLibraryOpen(false)}>
            完成
          </button>
        }
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, maxHeight: 420, overflow: 'auto' }}>
          {allEffects.map((fx) => {
            const visible = !hiddenIds.has(fx.id);
            return (
              <label
                key={fx.id}
                style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', border: '1px solid var(--line)', borderRadius: 10, cursor: 'pointer' }}
              >
                <input type="checkbox" checked={visible} onChange={() => toggleEffectVisible(fx.id)} />
                <span style={{ width: 22, height: 22, borderRadius: 6, background: swatchBackground(fx, draft), flex: '0 0 auto' }} />
                <span style={{ minWidth: 0 }}>
                  <strong style={{ display: 'block', fontSize: 13 }}>{fx.zh}</strong>
                  <small style={{ display: 'block', color: 'var(--muted)', fontSize: 11 }}>
                    #{fx.id} · {fx.name}
                  </small>
                </span>
              </label>
            );
          })}
        </div>
        <p className="muted-note">
          这里只控制网页里显示的条目；隐藏不会改变当前设备灯效。固件编译时是否包含 Knight/Meteor 由 g75_effects_config.h 的 G75_FX_KNIGHT / G75_FX_METEOR 控制。
        </p>
      </Modal>
    </>
  );
}
