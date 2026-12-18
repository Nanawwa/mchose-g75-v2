import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CornerDownLeft,
  Eraser,
  Keyboard,
  Layers,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { PageHeader, Spinner, Switch, Tag } from '../components/ui';
import { Modal } from '../components/Modal';
import { KeyboardBoard } from '../components/KeyboardBoard';
import { ConnectionGate } from '../components/DeviceState';
import { isWritableTransport, useDevice, type AssignTarget } from '../state/device';
import {
  KEYCODE_CATALOG,
  KC,
  PICKER_CATEGORIES,
  CATEGORY_LABELS,
  hex4,
  keycodeFromEvent,
  keycodeInfo,
  type KeyCategory,
} from '../data/keycodes';
import {
  KEY_POSITIONS,
  KNOB_ID,
  positionById,
  type KeyPosition,
} from '../data/layout';
import {
  LAYER_META,
  defaultLayerMap,
  type LayerMap,
} from '../data/layers';

type PickerCategory = KeyCategory | 'all';

function countChanged(layer: number, map: LayerMap | null | undefined): number {
  if (!map) return 0;
  const def = defaultLayerMap(layer);
  return Object.keys(def).filter((id) => map[id] !== def[id]).length;
}

function keyClass(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function KeymapPage() {
  const {
    connection,
    canWrite,
    setWriteEnabled,
    layerCount,
    layers,
    encoders,
    layerLoading,
    layerErrors,
    activeLayer,
    selectLayer,
    loadLayer,
    loadEncoder,
    assignKeycode,
    resetLayer,
  } = useDevice();

  const [selectedId, setSelectedId] = useState<string>('0-0');
  const [category, setCategory] = useState<PickerCategory>('all');
  const [search, setSearch] = useState('');
  const [showLegends, setShowLegends] = useState(true);
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [assignTarget, setAssignTarget] = useState<AssignTarget>('key');
  const [assigning, setAssigning] = useState(false);
  const [busyReset, setBusyReset] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const pos: KeyPosition = positionById(selectedId) ?? KEY_POSITIONS[0];
  const isKnob = pos.id === KNOB_ID;
  const layerMap = layers[activeLayer];
  const loadingLayer = !!layerLoading[activeLayer];
  const layerError = layerErrors[activeLayer];
  const meta = LAYER_META[activeLayer] ?? {
    id: activeLayer,
    name: `Layer ${activeLayer}`,
    tag: `L${activeLayer}`,
    color: '#64748b',
    description: '自定义图层',
  };
  const currentCode = layerMap ? layerMap[pos.id] : undefined;
  const currentInfo = currentCode !== undefined ? keycodeInfo(currentCode) : null;
  const enc = encoders[activeLayer];
  const effectiveTarget: AssignTarget = isKnob ? assignTarget : 'key';

  const changedIds = useMemo(() => {
    const set = new Set<string>();
    if (!layerMap) return set;
    const def = defaultLayerMap(activeLayer);
    for (const id of Object.keys(def)) if (layerMap[id] !== def[id]) set.add(id);
    return set;
  }, [layerMap, activeLayer]);

  const changedCount = changedIds.size;
  const liveReadOnly = isWritableTransport(connection.transport) && !canWrite;
  const canAssignHere =
    canWrite && !!layerMap && !loadingLayer && !busyReset && !assigning && !layerError;
  const canClickAssign =
    (canWrite || liveReadOnly) && !!layerMap && !loadingLayer && !busyReset && !assigning && !layerError;

  const palette = useMemo(() => {
    const term = search.trim().toLowerCase();
    return KEYCODE_CATALOG.filter((def) => {
      if (category !== 'all' && def.category !== category) return false;
      if (!term) return true;
      const hay = `${def.name} ${def.label} ${def.qmk ?? ''} ${def.keywords ?? ''} ${hex4(def.code)} ${def.code.toString(16)} ${CATEGORY_LABELS[def.category]}`.toLowerCase();
      return hay.includes(term);
    });
  }, [category, search]);

  const selectKey = (p: KeyPosition) => {
    setSelectedId(p.id);
    setAssignTarget('key');
    setCapturing(false);
  };

  const switchLayer = (layer: number) => {
    setCapturing(false);
    setAssignTarget('key');
    selectLayer(layer);
  };

  async function performAssign(code: number) {
    setAssigning(true);
    try {
      await assignKeycode(activeLayer, pos.row, pos.col, code, effectiveTarget);
    } finally {
      setAssigning(false);
    }
  }

  async function handleAssign(code: number) {
    if (!canClickAssign) return;
    if (liveReadOnly) setWriteEnabled(true);
    await performAssign(code);
  }

  // Capture one physical key from the host keyboard and assign it.
  useEffect(() => {
    if (!capturing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      if (e.code === 'Escape') {
        setCapturing(false);
        return;
      }
      const code = keycodeFromEvent(e);
      if (code == null) return;
      setCapturing(false);
      void handleAssign(code);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capturing, activeLayer, selectedId, effectiveTarget, canAssignHere, layerMap]);

  if (connection.status !== 'connected') {
    return (
      <>
        <PageHeader
          title="键盘映射"
          subtitle="4 层动态键位 · 6×16 矩阵 · 81 键 + 滚轮按压 (4,15)"
        />
        <ConnectionGate>{null}</ConnectionGate>
      </>
    );
  }

  const targetCode =
    effectiveTarget === 'key'
      ? currentCode
      : effectiveTarget === 'ccw'
        ? enc?.ccw
        : enc?.cw;

  const targetLabel =
    effectiveTarget === 'key'
      ? `${pos.label} 按键`
      : effectiveTarget === 'ccw'
        ? '旋钮逆时针'
        : '旋钮顺时针';

  const currentDisplay = (() => {
    if (effectiveTarget === 'key') return currentInfo;
    if (!enc) return null;
    return keycodeInfo(effectiveTarget === 'ccw' ? enc.ccw : enc.cw);
  })();

  return (
    <>
      <PageHeader
        title="键盘映射"
        subtitle={`4 层动态键位 · 6×16 矩阵 · 81 键 + 滚轮按压 (4,15) · 当前 Layer ${activeLayer} ${meta.name}`}
        actions={
          <>
            <span className="soft-chip">
              <Layers size={14} /> {layerCount} 层
            </span>
            <span className="soft-chip">82 键位</span>
            <button
              className="btn btn--soft btn--sm"
              onClick={() => void loadLayer(activeLayer)}
              disabled={loadingLayer || busyReset}
              title="重新从设备读取当前层的 82 个键位和旋钮映射（只读操作）"
            >
              {loadingLayer ? <Spinner size={15} /> : <RefreshCw size={15} />}
              重新读取
            </button>
          </>
        }
      />

      <ConnectionGate>
        <div className="layer-bar card">
          <div className="layer-tabs" role="tablist" aria-label="动态图层">
            {Array.from({ length: layerCount }, (_, i) => {
              const m = LAYER_META[i] ?? {
                id: i,
                name: `Layer ${i}`,
                tag: `L${i}`,
                color: '#64748b',
                description: '自定义图层',
              };
              const active = i === activeLayer;
              const loaded = !!layers[i];
              const loading = !!layerLoading[i];
              const changes = countChanged(i, layers[i]);
              return (
                <button
                  key={i}
                  role="tab"
                  aria-selected={active}
                  className={keyClass('layer-tab', active && 'is-active', layerErrors[i] && !loaded && 'has-error')}
                  onClick={() => switchLayer(i)}
                  title={m.description}
                >
                  <span className="layer-tab__dot" style={{ background: m.color }} />
                  <span className="layer-tab__text">
                    <strong>
                      Layer {i} · {m.name}
                    </strong>
                    <small>
                      {loading
                        ? '读取中…'
                        : loaded
                          ? changes > 0
                            ? `${changes} 处改动`
                            : '默认键位'
                          : layerErrors[i]
                            ? '读取失败'
                            : '未读取'}
                    </small>
                  </span>
                  {loading && <Spinner size={14} />}
                  {!loading && layerErrors[i] && !loaded && <AlertTriangle size={14} className="text-danger" />}
                  {!loading && loaded && changes > 0 && <span className="layer-tab__badge">{changes}</span>}
                </button>
              );
            })}
          </div>
          <div className="layer-bar__meta">
            <span className="layer-bar__desc">{meta.description}</span>
            {connection.transport === 'mock' ? (
              <Tag tone="violet">演示设备 · 修改只存在本地</Tag>
            ) : writeEnabledChip(canWrite)}
          </div>
        </div>

        {liveReadOnly && (
          <div className="callout callout--info callout--compact">
            <Lock size={16} />
            <div>
              <strong>当前是只读连接</strong>
              <p>可以切换图层、查看回读和录入键码；真正写入前请先解锁写入（会写入键盘 EEPROM）。</p>
              <button className="btn btn--primary btn--sm" onClick={() => setWriteEnabled(true)} style={{ marginTop: 8 }}>
                <Lock size={14} /> 解锁写入
              </button>
            </div>
          </div>
        )}

        <div className="workspace-grid">
          <div className="workspace-main">
            <section className="card board-card">
              <div className="card__head">
                <div>
                  <h2>布局预览</h2>
                  <p>点击按键或右上角滚轮，在右侧查看属性与分配键码；滚轮按压位于矩阵 (4,15)。</p>
                </div>
                <div className="board-card__tools">
                  <Switch
                    checked={showLegends}
                    onChange={setShowLegends}
                    label="显示键位标签"
                  />
                  <Switch
                    checked={onlyChanged}
                    onChange={setOnlyChanged}
                    label="聚焦改动"
                  />
                </div>
              </div>

              {layerError && layerMap && (
                <div className="callout callout--warn callout--compact">
                  <AlertTriangle size={16} />
                  <div>
                    <strong>最近一次读取失败：{layerError}</strong>
                    <p>下方显示的是上一次成功回读的键位，可能不是设备当前状态。点击「重新读取」重试。</p>
                  </div>
                </div>
              )}

              <div className="board-card__stage">
                <KeyboardBoard
                  variant="keymap"
                  layerMap={layerMap}
                  selectedId={selectedId}
                  onSelect={selectKey}
                  changedIds={changedIds}
                  showLegends={showLegends}
                  dimUnchanged={onlyChanged}
                  loading={loadingLayer}
                />
                {loadingLayer && (
                  <div className="board-overlay" role="status">
                    <Spinner size={22} />
                    <strong>正在读取 Layer {activeLayer} 的 82 个键位…</strong>
                    <span>读取期间不发送任何写入命令</span>
                  </div>
                )}
                {!loadingLayer && layerError && !layerMap && (
                  <div className="board-overlay board-overlay--error" role="alert">
                    <AlertTriangle size={22} />
                    <strong>读取 Layer {activeLayer} 失败</strong>
                    <span>{layerError}</span>
                    <button className="btn btn--primary btn--sm" onClick={() => void loadLayer(activeLayer)}>
                      <RefreshCw size={14} /> 重试
                    </button>
                  </div>
                )}
                {busyReset && (
                  <div className="board-overlay" role="status">
                    <Spinner size={22} />
                    <strong>正在写入默认键位并回读验证…</strong>
                    <span>{connection.transport === 'mock' ? '演示设备本地写入' : '写入期间请勿拔出 USB'}</span>
                  </div>
                )}
              </div>

              <footer className="board-card__foot">
                <div className="board-foot__sel">
                  <span className="sel-key">{pos.label}</span>
                  <span className="soft-chip">({pos.row},{pos.col})</span>
                  <span className="board-foot__name">
                    {currentInfo ? (
                      <>
                        {currentInfo.name} <code>{hex4(currentCode ?? 0)}</code>
                      </>
                    ) : (
                      '尚未读取'
                    )}
                  </span>
                  {currentCode === KC.TRNS && <Tag tone="amber">透明</Tag>}
                  {currentCode === KC.NO && <Tag>无</Tag>}
                </div>
                <div className="board-legend" aria-label="图例">
                  <span>
                    <i className="legend-dot legend-dot--changed" /> 已修改
                  </span>
                  <span>
                    <i className="legend-glyph">▽</i> 透明
                  </span>
                  <span>
                    <i className="legend-glyph">×</i> 无
                  </span>
                </div>
                <div className="board-card__actions">
                  {onlyChanged && changedCount === 0 && <span className="muted-note">当前层没有改动</span>}
                  <button
                    className="btn btn--ghost btn--sm"
                    onClick={() => setConfirmReset(true)}
                    disabled={!canWrite || loadingLayer || busyReset || !layerMap}
                    title={
                      !canWrite
                        ? '只读连接：解锁写入后才能恢复默认键位'
                        : '把当前层改回固件默认键位（只写入有差异的按键）'
                    }
                  >
                    {busyReset ? <Spinner size={15} /> : <RotateCcw size={15} />}
                    恢复当前层默认
                  </button>
                </div>
              </footer>
            </section>

            <div className="hint-grid">
              <div className="mini-card">
                <Keyboard size={17} />
                <div>
                  <strong>滚轮按压 vs 滚轮旋转</strong>
                  <p>按下滚轮是普通矩阵键 (4,15)，默认 Mute；旋转映射是 encoder 0，默认 Layer 0 逆时针 VOLD / 顺时针 VOLU。</p>
                </div>
              </div>
              <div className="mini-card">
                <CornerDownLeft size={17} />
                <div>
                  <strong>透明与无的区别</strong>
                  <p>▽ 透明会继续查找下一层同位置的键码；× 无会吞掉按键，不再向下查找。Fn 层 (5,8) 默认为 MO(1)。</p>
                </div>
              </div>
            </div>
          </div>

          <aside className="workspace-side" aria-label="按键检查器">
            <section className="card inspector-card">
              <div className="card__head card__head--tight">
                <div>
                  <h2>按键属性</h2>
                  <p>来自设备 / 演示固件的实时回读</p>
                </div>
                {isKnob && <Tag tone="blue">滚轮</Tag>}
              </div>

              <div className="key-hero">
                <div className="key-hero__cap" data-cat={currentInfo?.category ?? 'none'}>
                  <small>{pos.label}</small>
                  <strong>{currentInfo?.label ?? '…'}</strong>
                </div>
                <div className="key-hero__info">
                  <h3>{currentInfo?.name ?? '尚未读取'}</h3>
                  <p>
                    Layer {activeLayer} · 矩阵 ({pos.row}, {pos.col})
                  </p>
                  <div className="key-hero__tags">
                    {currentInfo && <Tag tone={currentInfo.category === 'custom' ? 'violet' : 'neutral'}>{CATEGORY_LABELS[currentInfo.category]}</Tag>}
                    {currentCode === KC.TRNS && <Tag tone="amber">透明</Tag>}
                    {currentCode === KC.NO && <Tag>无</Tag>}
                  </div>
                </div>
              </div>

              <dl className="prop-list">
                <div>
                  <dt>当前键码</dt>
                  <dd>
                    <code>{currentCode !== undefined ? hex4(currentCode) : '—'}</code>
                    {currentInfo?.qmk && <span className="muted"> · {currentInfo.qmk}</span>}
                  </dd>
                </div>
                <div>
                  <dt>物理键</dt>
                  <dd>
                    {pos.label} · ({pos.row},{pos.col})
                  </dd>
                </div>
                <div>
                  <dt>所在图层</dt>
                  <dd>
                    Layer {activeLayer} · {meta.name}
                  </dd>
                </div>
                {currentInfo?.description && (
                  <div>
                    <dt>说明</dt>
                    <dd>{currentInfo.description}</dd>
                  </div>
                )}
              </dl>

              <div className="inspector-actions">
                <button
                  className="btn btn--soft btn--sm"
                  onClick={() => void handleAssign(KC.TRNS)}
                  disabled={!canClickAssign || currentCode === KC.TRNS}
                  title={liveReadOnly ? '只读连接：点击后先解锁写入' : '设为透明（沿用下一层同位置键码）'}
                >
                  <Eraser size={14} /> 设为透明
                </button>
                <button
                  className="btn btn--soft btn--sm"
                  onClick={() => void handleAssign(KC.NO)}
                  disabled={!canClickAssign || currentCode === KC.NO}
                  title={liveReadOnly ? '只读连接：点击后先解锁写入' : '设为无（按下不输出，也不再向下查找）'}
                >
                  <X size={14} /> 设为无
                </button>
              </div>

              {isKnob && (
                <div className="encoder-panel">
                  <div className="encoder-panel__head">
                    <SlidersHorizontal size={15} />
                    <strong>旋钮旋转映射 · encoder 0</strong>
                  </div>
                  {enc ? (
                    <div className="encoder-pair">
                      {(
                        [
                          { key: 'ccw' as const, dir: '↺ 逆时针', code: enc.ccw },
                          { key: 'cw' as const, dir: '↻ 顺时针', code: enc.cw },
                        ]
                      ).map((row) => {
                        const info = keycodeInfo(row.code);
                        return (
                          <button
                            key={row.key}
                            className={keyClass('encoder-row', assignTarget === row.key && 'is-target')}
                            onClick={() => setAssignTarget(row.key)}
                            title="点击后，下方键码库会分配给这个旋转方向"
                          >
                            <span className="encoder-row__dir">{row.dir}</span>
                            <span className="encoder-row__text">
                              <strong>{info.name}</strong>
                              <small>{hex4(row.code)}</small>
                            </span>
                            <span className="encoder-row__state">{assignTarget === row.key ? '分配目标' : '选择'}</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="encoder-empty">
                      <span>旋钮映射尚未读取</span>
                      <button className="btn btn--ghost btn--sm" onClick={() => void loadEncoder(activeLayer)}>
                        <RefreshCw size={14} /> 读取
                      </button>
                    </div>
                  )}
                  <p className="muted-note">
                    Vial 0xFE 0x03 读取；写入走 VIA 0x15 + 0x14 回读校验。Layer 1-3 默认透明。
                  </p>
                </div>
              )}
            </section>

            <section className="card inspector-card">
              <div className="card__head card__head--tight">
                <div>
                  <h2>分配键码</h2>
                  <p>
                    目标：<strong>{targetLabel}</strong>
                    {assigning && ' · 写入中…'}
                  </p>
                </div>
                <button
                  className="btn btn--soft btn--sm"
                  onClick={() => setCapturing((v) => !v)}
                  disabled={!canAssignHere && !capturing}
                  title={canAssignHere ? '按下键盘上的一个键，直接把该键码分配给当前目标' : '只读连接不可写入'}
                >
                  <CornerDownLeft size={14} /> {capturing ? '取消录入' : '录入按键'}
                </button>
              </div>

              {isKnob && (
                <div className="target-switch" role="tablist" aria-label="分配目标">
                  {(
                    [
                      { id: 'key' as const, label: '按键按下' },
                      { id: 'ccw' as const, label: '逆时针' },
                      { id: 'cw' as const, label: '顺时针' },
                    ]
                  ).map((t) => (
                    <button
                      key={t.id}
                      role="tab"
                      aria-selected={assignTarget === t.id}
                      className={keyClass('target-switch__btn', assignTarget === t.id && 'is-active')}
                      onClick={() => setAssignTarget(t.id)}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              )}

              {!canWrite && (
                <div className="callout callout--info callout--compact">
                  <Lock size={15} />
                  <div>
                    <strong>当前为只读连接</strong>
                    <p>点击下方键码会先弹出解锁确认；确认解锁后会自动继续本次键码分配。也可以点页面上的「解锁写入」。</p>
                  </div>
                </div>
              )}
              {capturing && (
                <div className="capture-bar" role="status">
                  <Spinner size={15} />
                  <span>
                    请按下要分配给 <strong>{targetLabel}</strong> 的按键… 按 Esc 取消
                  </span>
                </div>
              )}

              <div className="palette-search">
                <Search size={15} />
                <input
                  ref={searchRef}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="搜索键码，例如 A、音量、FX_NEXT、0x7E00"
                  aria-label="搜索键码"
                />
                {search && (
                  <button className="icon-btn icon-btn--sm" onClick={() => { setSearch(''); searchRef.current?.focus(); }} aria-label="清空搜索">
                    <X size={14} />
                  </button>
                )}
              </div>

              <div className="chip-row" role="group" aria-label="键码分类">
                <button
                  className={keyClass('chip', category === 'all' && 'is-active')}
                  onClick={() => setCategory('all')}
                >
                  全部
                </button>
                {PICKER_CATEGORIES.map((c) => (
                  <button
                    key={c}
                    className={keyClass('chip', category === c && 'is-active')}
                    onClick={() => setCategory(c)}
                  >
                    {CATEGORY_LABELS[c]}
                  </button>
                ))}
              </div>

              <div className="kc-list" role="listbox" aria-label="可分配键码">
                {palette.length === 0 && (
                  <div className="kc-empty">
                    <Search size={20} />
                    <strong>没有匹配的键码</strong>
                    <span>换个关键词，或选择「全部」分类再试。</span>
                  </div>
                )}
                {palette.map((def) => {
                  const isCurrent = def.code === targetCode;
                  return (
                    <button
                      key={def.code}
                      role="option"
                      aria-selected={isCurrent}
                      className={keyClass('kc-item', isCurrent && 'is-current')}
                      disabled={!canClickAssign}
                      onClick={() => void handleAssign(def.code)}
                      title={
                        liveReadOnly
                          ? '只读连接：点击后先解锁写入'
                          : canClickAssign
                            ? `分配 ${def.name} (${hex4(def.code)}) 到 ${targetLabel}`
                            : '图层未就绪，暂不可写入'
                      }
                    >
                      <span className="kc-item__key" data-cat={def.category}>
                        {def.label}
                      </span>
                      <span className="kc-item__text">
                        <strong>{def.name}</strong>
                        <small>
                          {def.qmk ?? '—'} · {hex4(def.code)}
                        </small>
                      </span>
                      {isCurrent && <span className="kc-item__badge">当前</span>}
                    </button>
                  );
                })}
              </div>
              <p className="muted-note">
                共 {palette.length} 个键码。当前目标：{targetLabel}
                {currentDisplay ? `（${currentDisplay.name} · ${hex4(targetCode ?? 0)}）` : '（尚未读取）'}。
              </p>
            </section>
          </aside>
        </div>

        <Modal
          open={confirmReset}
          onClose={() => {
            if (!busyReset) setConfirmReset(false);
          }}
          size="sm"
          title={`恢复 Layer ${activeLayer} 为默认键位？`}
          subtitle={`${meta.name} · ${PACKAGE_LABEL}`}
          icon={<RotateCcw size={20} />}
          footer={
            <>
              <button className="btn btn--soft" onClick={() => setConfirmReset(false)} disabled={busyReset}>
                取消
              </button>
              <button
                className="btn btn--primary"
                disabled={busyReset || !layerMap || !canWrite}
                onClick={async () => {
                  setBusyReset(true);
                  try {
                    await resetLayer(activeLayer);
                  } finally {
                    setBusyReset(false);
                    setConfirmReset(false);
                  }
                }}
              >
                {busyReset ? <Spinner size={16} /> : <RotateCcw size={16} />}
                {busyReset ? '正在写入并回读…' : '恢复默认并回读验证'}
              </button>
            </>
          }
        >
          <div className="callout callout--warn">
            <AlertTriangle size={18} />
            <div>
              <strong>将覆盖当前层的 {changedCount} 处改动</strong>
              <p>
                只写入与固件默认键位不同的位置（{changedCount} 个键位；旋钮映射如有差异也会恢复）。写入后会重新读取整层并逐个回读验证。
              </p>
            </div>
          </div>
          <p className="conn-hint">
            {connection.transport === 'mock'
              ? '演示设备：只修改浏览器中的模拟键位图，不会触碰真实键盘。'
              : '真实设备：这会把改动保存到键盘动态键位图，请确认已了解影响。'}
          </p>
        </Modal>
      </ConnectionGate>
    </>
  );
}

function writeEnabledChip(canWrite: boolean) {
  return canWrite ? (
    <Tag tone="amber">写入已开启 · 请谨慎操作</Tag>
  ) : (
    <Tag tone="green">
      <Lock size={11} /> 只读连接
    </Tag>
  );
}

const PACKAGE_LABEL = '默认键位来自固件 layout.c';
