import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Circle,
  Clock,
  Copy,
  Keyboard,
  ListMusic,
  Pencil,
  Play,
  Plus,
  Square,
  Trash2,
} from 'lucide-react';
import { Kbd, PageHeader, Tag } from '../components/ui';
import { Modal } from '../components/Modal';
import { useDevice } from '../state/device';
import { useToast } from '../state/toast';
import {
  MAX_DELAY_MS,
  MAX_MACROS,
  MAX_STEPS,
  MIN_DELAY_MS,
  createEmptyMacro,
  macroDurationMs,
  newId,
  type Macro,
  type MacroStep,
} from '../data/macros';
import { hex4, keycodeFromEvent, keycodeInfo } from '../data/keycodes';

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function freshStepId(): string {
  return newId();
}

export function MacrosPage() {
  const { macros, setMacros } = useDevice();
  const toast = useToast();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [playIndex, setPlayIndex] = useState(-1);
  const [deleteTarget, setDeleteTarget] = useState<Macro | null>(null);
  const playToken = useRef(0);

  const selected = useMemo(() => macros.find((m) => m.id === selectedId) ?? null, [macros, selectedId]);

  useEffect(() => {
    if (macros.length === 0) {
      if (selectedId !== null) setSelectedId(null);
      return;
    }
    if (!selectedId || !macros.some((m) => m.id === selectedId)) {
      setSelectedId(macros[0].id);
    }
  }, [macros, selectedId]);

  useEffect(() => {
    return () => {
      playToken.current++;
    };
  }, []);

  const stopPlayback = () => {
    playToken.current++;
    setPlaying(false);
    setPlayIndex(-1);
  };

  const selectMacro = (id: string) => {
    stopPlayback();
    setRecording(false);
    setSelectedId(id);
  };

  function patchMacro(id: string, patch: (macro: Macro) => Macro) {
    setMacros(macros.map((m) => (m.id === id ? { ...patch(m), updatedAt: Date.now() } : m)));
  }

  function addMacro() {
    if (macros.length >= MAX_MACROS) {
      toast.push('error', `最多保存 ${MAX_MACROS} 个本地宏，请先删除不再使用的宏。`);
      return;
    }
    let n = 1;
    while (macros.some((m) => m.name === `宏 ${n}`)) n++;
    const macro = createEmptyMacro(n);
    setMacros([...macros, macro]);
    setSelectedId(macro.id);
    stopPlayback();
    setRecording(false);
    toast.push('success', `已新建「${macro.name}」，点击「录制按键」开始录入。`);
  }

  function duplicateMacro(macro: Macro) {
    if (macros.length >= MAX_MACROS) {
      toast.push('error', `最多保存 ${MAX_MACROS} 个本地宏。`);
      return;
    }
    const copy: Macro = {
      id: newId(),
      name: `${macro.name} 副本`.slice(0, 40),
      updatedAt: Date.now(),
      steps: macro.steps.map((s) => ({ ...s, id: freshStepId() })),
    };
    const idx = macros.findIndex((m) => m.id === macro.id);
    const next = [...macros];
    next.splice(idx + 1, 0, copy);
    setMacros(next);
    setSelectedId(copy.id);
    stopPlayback();
    toast.push('success', `已复制为「${copy.name}」。`);
  }

  function deleteMacro(macro: Macro) {
    const next = macros.filter((m) => m.id !== macro.id);
    setMacros(next);
    if (selectedId === macro.id) {
      stopPlayback();
      setRecording(false);
      setSelectedId(next[0]?.id ?? null);
    }
    setDeleteTarget(null);
    toast.push('info', `已删除本地宏「${macro.name}」。`);
  }

  function addDelay(ms = 100) {
    if (!selected) return;
    if (selected.steps.length >= MAX_STEPS) {
      toast.push('error', `单个宏最多 ${MAX_STEPS} 步。`);
      return;
    }
    const step: MacroStep = { id: freshStepId(), type: 'delay', ms };
    patchMacro(selected.id, (m) => ({ ...m, steps: [...m.steps, step] }));
    toast.push('success', `已添加 ${ms} ms 延时。`);
  }

  function recordTap(code: number) {
    if (!selected) return;
    if (selected.steps.length >= MAX_STEPS) {
      setRecording(false);
      toast.push('error', `已达到 ${MAX_STEPS} 步上限，录制已停止。`);
      return;
    }
    const step: MacroStep = { id: freshStepId(), type: 'tap', keycode: code };
    patchMacro(selected.id, (m) => ({ ...m, steps: [...m.steps, step] }));
  }

  function updateStep(stepId: string, updater: (step: MacroStep) => MacroStep) {
    if (!selected) return;
    patchMacro(selected.id, (m) => ({
      ...m,
      steps: m.steps.map((s) => (s.id === stepId ? updater(s) : s)),
    }));
  }

  function removeStep(stepId: string) {
    if (!selected) return;
    patchMacro(selected.id, (m) => ({ ...m, steps: m.steps.filter((s) => s.id !== stepId) }));
  }

  function moveStep(index: number, delta: -1 | 1) {
    if (!selected) return;
    const target = index + delta;
    if (target < 0 || target >= selected.steps.length) return;
    patchMacro(selected.id, (m) => {
      const steps = [...m.steps];
      [steps[index], steps[target]] = [steps[target], steps[index]];
      return { ...m, steps };
    });
  }

  // Record host keyboard events while the recording banner is active.
  useEffect(() => {
    if (!recording || !selectedId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      if (e.code === 'Escape') {
        setRecording(false);
        return;
      }
      const code = keycodeFromEvent(e);
      if (code == null) return;
      recordTap(code);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording, selectedId, macros]);

  async function playMacro() {
    if (!selected || selected.steps.length === 0) {
      toast.push('info', '当前宏还没有步骤，先录制按键或添加延时。');
      return;
    }
    stopPlayback();
    const token = ++playToken.current;
    setPlaying(true);
    for (let i = 0; i < selected.steps.length; i++) {
      if (playToken.current !== token) return;
      setPlayIndex(i);
      const step = selected.steps[i];
      await sleep(step.type === 'delay' ? step.ms : 160);
    }
    if (playToken.current === token) {
      setPlayIndex(-1);
      setPlaying(false);
      toast.push('success', `已演练 ${selected.steps.length} 步（仅界面演示，不注入按键）。`);
    }
  }

  const tapCount = selected ? selected.steps.filter((s) => s.type === 'tap').length : 0;
  const delayCount = selected ? selected.steps.filter((s) => s.type === 'delay').length : 0;

  return (
    <>
      <PageHeader
        title="宏"
        subtitle="本地宏工作台（原型）：录制单键、插入延时并演练步骤顺序 · 数据保存在浏览器 localStorage"
        actions={
          <>
            <span className="soft-chip">
              <ListMusic size={14} /> {macros.length} / {MAX_MACROS} 个本地宏
            </span>
            <Tag tone="violet">本地原型</Tag>
          </>
        }
      />

      <div className="callout callout--info callout--compact">
        <ListMusic size={17} />
        <div>
          <strong>本页不读写键盘上的宏，也不需要连接设备</strong>
          <p>
            这些宏只保存在浏览器 localStorage，不会写入键盘，也不会向系统注入按键。固件里的 aula_macro.c 是自动打字保持唤醒功能（MACRO_TG），不是主机宏缓冲；VIA/Vial
            的主机宏缓冲是否启用尚未在探针中验证，因此本前端暂不提供设备宏的回读或写入。
          </p>
        </div>
      </div>

      <div className="workspace-grid">
        <div className="workspace-main">
          <section className="card macro-list-card">
            <div className="card__head">
              <div>
                <h2>我的本地宏</h2>
                <p>最多 {MAX_MACROS} 个宏，每个宏最多 {MAX_STEPS} 步。点击卡片切换右侧概览与下方编辑器。</p>
              </div>
              <button className="btn btn--primary btn--sm" onClick={addMacro} disabled={macros.length >= MAX_MACROS}>
                <Plus size={15} /> 新建宏
              </button>
            </div>

            {macros.length === 0 ? (
              <div className="macro-empty macro-empty--library">
                <div className="macro-empty__icon">
                  <ListMusic size={26} />
                </div>
                <h3>还没有本地宏</h3>
                <p>新建一个宏，录制几个按键并插入延时。它只存在当前浏览器中，用来规划或记录你的快捷指令。</p>
                <button className="btn btn--primary" onClick={addMacro}>
                  <Plus size={16} /> 新建第一个宏
                </button>
              </div>
            ) : (
              <div className="macro-grid">
                {macros.map((m) => {
                  const active = m.id === selectedId;
                  const taps = m.steps.filter((s) => s.type === 'tap').length;
                  return (
                    <button
                      key={m.id}
                      className={cx('macro-card', active && 'is-active')}
                      onClick={() => selectMacro(m.id)}
                      aria-pressed={active}
                    >
                      <span className="macro-card__icon">
                        <ListMusic size={17} />
                      </span>
                      <span className="macro-card__body">
                        <strong>{m.name}</strong>
                        <small>
                          {m.steps.length} 步 · {taps} 个按键 · {formatDuration(macroDurationMs(m))}
                        </small>
                        <span className="macro-card__time">
                          更新于 {new Date(m.updatedAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </span>
                      {active && <span className="macro-card__dot" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {selected ? (
            <section className="card macro-editor-card">
              <div className="card__head">
                <div className="macro-editor__title">
                  <div className="macro-name-field">
                    <Pencil size={14} />
                    <input
                      value={selected.name}
                      maxLength={40}
                      aria-label="宏名称"
                      onChange={(e) =>
                        patchMacro(selected.id, (m) => ({ ...m, name: e.target.value.slice(0, 40) }))
                      }
                      onBlur={(e) => {
                        if (!e.target.value.trim()) {
                          patchMacro(selected.id, (m) => ({ ...m, name: '未命名宏' }));
                        }
                      }}
                    />
                  </div>
                  <p>
                    {selected.steps.length} 步 · 共 {formatDuration(macroDurationMs(selected))} · 最后更新{' '}
                    {new Date(selected.updatedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
                <div className="macro-editor__tools">
                  <button
                    className={cx('btn btn--soft btn--sm', recording && 'btn--recording')}
                    onClick={() => {
                      stopPlayback();
                      setRecording((v) => !v);
                    }}
                    title="录制主机键盘上的单键（Esc 停止）；带 Ctrl/Alt/Meta 的组合键会被忽略"
                  >
                    <Circle size={13} fill={recording ? 'currentColor' : 'none'} />
                    {recording ? '停止录制 (Esc)' : '录制按键'}
                  </button>
                  <button className="btn btn--soft btn--sm" onClick={() => addDelay(100)}>
                    <Clock size={15} /> 加 100 ms
                  </button>
                  {playing ? (
                    <button className="btn btn--soft btn--sm" onClick={stopPlayback}>
                      <Square size={14} /> 停止演练
                    </button>
                  ) : (
                    <button className="btn btn--primary btn--sm" onClick={() => void playMacro()} disabled={selected.steps.length === 0}>
                      <Play size={15} /> 演练步骤
                    </button>
                  )}
                </div>
              </div>

              {recording && (
                <div className="capture-bar capture-bar--recording" role="status">
                  <Circle size={12} fill="currentColor" />
                  <span>
                    正在录制：在键盘上按键，将按顺序添加为单键步骤。按 <Kbd>Esc</Kbd> 停止；最多 {MAX_STEPS} 步。
                  </span>
                  <span className="capture-bar__count">{selected.steps.length} / {MAX_STEPS}</span>
                </div>
              )}

              {selected.steps.length === 0 ? (
                <div className="macro-empty">
                  <div className="macro-empty__icon">
                    <Keyboard size={24} />
                  </div>
                  <h3>这个宏还没有步骤</h3>
                  <p>点击「录制按键」逐个录入单键，或先添加一个 100 ms 延时作为起始。</p>
                  <div className="macro-empty__actions">
                    <button className="btn btn--primary btn--sm" onClick={() => setRecording(true)}>
                      <Circle size={13} fill="currentColor" /> 开始录制
                    </button>
                    <button className="btn btn--soft btn--sm" onClick={() => addDelay(100)}>
                      <Clock size={15} /> 添加 100 ms 延时
                    </button>
                  </div>
                </div>
              ) : (
                <ol className="step-list">
                  {selected.steps.map((step, index) => {
                    const activeStep = playIndex === index;
                    if (step.type === 'delay') {
                      return (
                        <li key={step.id} className={cx('step-row step-row--delay', activeStep && 'is-playing')}>
                          <span className="step-row__index">{index + 1}</span>
                          <span className="step-row__icon step-row__icon--delay">
                            <Clock size={15} />
                          </span>
                          <span className="step-row__main">
                            <strong>延时</strong>
                            <span className="delay-input">
                              <input
                                type="number"
                                min={MIN_DELAY_MS}
                                max={MAX_DELAY_MS}
                                step={10}
                                value={step.ms}
                                aria-label="延时毫秒"
                                onChange={(e) => {
                                  const raw = Number(e.target.value);
                                  const ms = Math.max(MIN_DELAY_MS, Math.min(MAX_DELAY_MS, Number.isFinite(raw) ? Math.round(raw) : MIN_DELAY_MS));
                                  updateStep(step.id, (s) => (s.type === 'delay' ? { ...s, ms } : s));
                                }}
                              />
                              <small>ms（{MIN_DELAY_MS}–{MAX_DELAY_MS}）</small>
                            </span>
                          </span>
                          <span className="step-row__actions">
                            <button className="icon-btn icon-btn--sm" onClick={() => moveStep(index, -1)} disabled={index === 0} aria-label="上移步骤">
                              <ArrowUp size={14} />
                            </button>
                            <button className="icon-btn icon-btn--sm" onClick={() => moveStep(index, 1)} disabled={index === selected.steps.length - 1} aria-label="下移步骤">
                              <ArrowDown size={14} />
                            </button>
                            <button className="icon-btn icon-btn--sm icon-btn--danger" onClick={() => removeStep(step.id)} aria-label="删除步骤" title="删除步骤">
                              <Trash2 size={14} />
                            </button>
                          </span>
                        </li>
                      );
                    }
                    const info = keycodeInfo(step.keycode);
                    return (
                      <li key={step.id} className={cx('step-row', activeStep && 'is-playing')}>
                        <span className="step-row__index">{index + 1}</span>
                        <span className="step-row__keycap" data-cat={info.category}>
                          {info.label}
                        </span>
                        <span className="step-row__main">
                          <strong>{info.name}</strong>
                          <small>
                            {info.qmk ?? '—'} · {hex4(step.keycode)}
                          </small>
                        </span>
                        <span className="step-row__actions">
                          <button className="icon-btn icon-btn--sm" onClick={() => moveStep(index, -1)} disabled={index === 0} aria-label="上移步骤">
                            <ArrowUp size={14} />
                          </button>
                          <button className="icon-btn icon-btn--sm" onClick={() => moveStep(index, 1)} disabled={index === selected.steps.length - 1} aria-label="下移步骤">
                            <ArrowDown size={14} />
                          </button>
                          <button className="icon-btn icon-btn--sm icon-btn--danger" onClick={() => removeStep(step.id)} aria-label="删除步骤" title="删除步骤">
                            <Trash2 size={14} />
                          </button>
                        </span>
                      </li>
                    );
                  })}
                </ol>
              )}
              <p className="muted-note">
                演练会按步骤顺序在界面上高亮并等待相应延时；它只演示顺序，不会向操作系统或键盘发送按键。
              </p>
            </section>
          ) : (
            <section className="card macro-editor-card">
              <div className="macro-empty">
                <div className="macro-empty__icon">
                  <Keyboard size={24} />
                </div>
                <h3>选择或新建一个宏开始编辑</h3>
                <p>录制单键、插入延时、调整顺序并演练。所有数据仅保存在本地浏览器。</p>
              </div>
            </section>
          )}
        </div>

        <aside className="workspace-side" aria-label="宏概览">
          <section className="card inspector-card">
            <div className="card__head card__head--tight">
              <div>
                <h2>宏概览</h2>
                <p>{selected ? selected.name : '未选择宏'}</p>
              </div>
              {selected && <Tag tone="violet">本地</Tag>}
            </div>

            {selected ? (
              <>
                <div className="macro-summary">
                  <div>
                    <strong>{selected.steps.length}</strong>
                    <span>步骤</span>
                  </div>
                  <div>
                    <strong>{tapCount}</strong>
                    <span>按键</span>
                  </div>
                  <div>
                    <strong>{delayCount}</strong>
                    <span>延时</span>
                  </div>
                  <div>
                    <strong>{formatDuration(macroDurationMs(selected))}</strong>
                    <span>总时长</span>
                  </div>
                </div>
                <dl className="prop-list prop-list--dense">
                  <div>
                    <dt>名称</dt>
                    <dd>{selected.name}</dd>
                  </div>
                  <div>
                    <dt>创建 / 更新</dt>
                    <dd>{new Date(selected.updatedAt).toLocaleString('zh-CN', { hour12: false })}</dd>
                  </div>
                  <div>
                    <dt>存储位置</dt>
                    <dd>浏览器 localStorage（g75v2.webdriver.macros.v1）</dd>
                  </div>
                  <div>
                    <dt>设备同步</dt>
                    <dd>未接入（不读取、不写入键盘）</dd>
                  </div>
                </dl>
                <div className="inspector-actions">
                  <button className="btn btn--soft btn--sm" onClick={() => duplicateMacro(selected)} disabled={macros.length >= MAX_MACROS}>
                    <Copy size={14} /> 复制
                  </button>
                  <button
                    className="btn btn--soft btn--sm"
                    onClick={() => {
                      patchMacro(selected.id, (m) => ({ ...m, steps: [] }));
                      stopPlayback();
                      setRecording(false);
                      toast.push('info', '已清空步骤。');
                    }}
                    disabled={selected.steps.length === 0}
                  >
                    清空步骤
                  </button>
                  <button className="btn btn--ghost btn--sm btn--danger-text" onClick={() => setDeleteTarget(selected)}>
                    <Trash2 size={14} /> 删除宏
                  </button>
                </div>
              </>
            ) : (
              <div className="macro-side-empty">
                <ListMusic size={22} />
                <p>还没有选中的宏。新建一个后，这里会显示步骤数、按键数和总时长。</p>
                <button className="btn btn--primary btn--sm" onClick={addMacro} disabled={macros.length >= MAX_MACROS}>
                  <Plus size={15} /> 新建宏
                </button>
              </div>
            )}
          </section>

          <section className="card inspector-card">
            <div className="card__head card__head--tight">
              <div>
                <h2>录制规则与限制</h2>
                <p>本地原型的行为边界</p>
              </div>
            </div>
            <ul className="note-list note-list--compact">
              <li>一次只记录一个按键：按住修饰键再按其他键的组合会被忽略；单独按下 Shift / Ctrl / Alt / Win 会记录为对应修饰键。</li>
              <li>录制时 Esc 用于停止录制，不会记录为步骤；需要 Esc 时可在「键盘映射」中参考对应键码，或在步骤中手动规划。</li>
              <li>每个宏最多 {MAX_STEPS} 步，最多 {MAX_MACROS} 个宏；延时可调范围 {MIN_DELAY_MS}–{MAX_DELAY_MS} ms，演练按键步骤按 160 ms 估算。</li>
              <li>所有宏保存在浏览器 localStorage，清除浏览器数据或点击设置页的「清除本地演示数据」会一并移除。</li>
              <li>演练只演示顺序，不向系统或键盘注入按键，也不会改变键盘上的任何设置。</li>
            </ul>
            <div className="callout callout--info callout--compact">
              <Keyboard size={15} />
              <div>
                <strong>设备宏尚未接入</strong>
                <p>若要写入设备端 VIA 宏缓冲，需要先在真实键盘上验证对应的宏命令与缓冲区大小；在验证前本前端保持只读、不触碰设备宏。</p>
              </div>
            </div>
          </section>
        </aside>
      </div>

      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        size="sm"
        title="删除本地宏？"
        subtitle={deleteTarget ? `「${deleteTarget.name}」· ${deleteTarget.steps.length} 步` : undefined}
        icon={<Trash2 size={20} />}
        footer={
          <>
            <button className="btn btn--soft" onClick={() => setDeleteTarget(null)}>
              取消
            </button>
            <button className="btn btn--danger" onClick={() => deleteTarget && deleteMacro(deleteTarget)}>
              <Trash2 size={16} /> 删除宏
            </button>
          </>
        }
      >
        <p className="conn-hint">
          只会删除浏览器 localStorage 中的这个本地宏，不会影响其他宏或真实键盘。删除后无法恢复。
        </p>
      </Modal>
    </>
  );
}
