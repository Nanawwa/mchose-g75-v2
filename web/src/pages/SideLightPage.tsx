import { Check, CircleDot, FlaskConical, Info, Power, RefreshCw, RotateCcw, Save, Sparkles, Sun, Wind } from 'lucide-react';
import { Kbd, PageHeader, Slider, Tag } from '../components/ui';
import { ConnectionGate } from '../components/DeviceState';
import { useDevice } from '../state/device';
import { sideRingLook } from '../components/boardFx';
import { SIDE_LIGHT_CANDIDATE_CELLS } from '../data/layout';
import {
  DEFAULT_SIDE_LIGHT,
  SIDE_LIGHT_COLORS,
  SIDE_LIGHT_MODES,
  SIDE_LIGHT_PERSISTENCE_NOTE,
  SIDE_SHORTCUTS,
  sideLightColor,
  sideLightMode,
} from '../data/sideLight';

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

const MODE_ICONS = [CircleDot, Sparkles, Sun, Wind, Power];

export function SideLightPage() {
  const { connection, sideLight, updateSideLight, resetSideLight, readSideLight, applySideLight } = useDevice();
  const mode = sideLightMode(sideLight.mode);
  const color = sideLightColor(sideLight.color);
  const look = sideRingLook(sideLight);
  const isDefault = JSON.stringify(sideLight) === JSON.stringify(DEFAULT_SIDE_LIGHT);

  const allow = (cap: 'brightness' | 'speed' | 'color') =>
    sideLight.mode === 0 || mode[cap];

  const header = (
    <PageHeader
      title="侧灯"
      subtitle="滚轮圆形氛围灯 · 10 个候选灯位 · 支持从设备读取并写入"
      actions={
        <>
          <span className="soft-chip">
            <FlaskConical size={14} /> 实验性
          </span>
          <button
            className="btn btn--ghost btn--sm"
            onClick={() => void readSideLight()}
            title="从键盘读取当前侧灯 mode / brightness / speed / color"
          >
            <RefreshCw size={15} /> 从键盘读取
          </button>
          <button
            className="btn btn--primary btn--sm"
            onClick={() => void applySideLight(sideLight)}
            title="写入当前侧灯状态到固件并保存到 user_settings"
          >
            <Save size={15} /> 应用到键盘
          </button>
          <button
            className="btn btn--soft btn--sm"
            onClick={resetSideLight}
            disabled={isDefault}
            title="把本地草稿恢复为固件首次启动的默认初值（直通 0）；尚未写入"
          >
            <RotateCcw size={15} /> 恢复默认初值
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

  return (
    <>
      {header}
      <ConnectionGate>
        <div className="callout callout--info callout--compact">
          <Info size={17} />
          <div>
            <strong>侧灯现在可以从设备读取并写入设备</strong>
            <p>
              下方控件先修改本地草稿，点“应用到键盘”后通过 VialRGB 0x50/0x51 命令写入固件 user_settings 并回读验证；连接设备时也会自动读取当前侧灯状态。10 个候选灯位的物理映射仍是实验项。
            </p>
          </div>
        </div>

        <div className="workspace-grid">
          <div className="workspace-main">
            <section className="card side-hero-card">
              <div className="card__head">
                <div>
                  <h2>滚轮圆形氛围灯预览</h2>
                  <p>
                    {mode.zh}（{mode.name}）{mode.stock ? ' · 原厂侧灯模式' : ' · 开发直通模式'}
                  </p>
                </div>
                <span className="fx-live-chip">
                  <i /> 设备侧灯
                </span>
              </div>

              <div className="side-stage" data-side-mode={sideLight.mode}>
                <div
                  className="side-aura"
                  style={{
                    background: sideLight.mode === 1 ? 'conic-gradient(#ff6b6b,#f9c74f,#7bdc8a,#4cc9f0,#8b7bff,#ff6b6b)' : color.hex,
                    opacity: sideLight.mode === 4 ? 0.04 : 0.12 + 0.55 * (sideLight.brightness / 9),
                  }}
                />
                <div className="side-ring-wrap">
                  <div
                    className={cx('side-ring', look.className)}
                    style={{
                      // CSS custom properties consumed by .side-ring classes.
                      ['--ring-color' as string]: color.hex,
                      ['--ring-dur' as string]: `${look.duration || 4}s`,
                      ['--ring-opacity' as string]: look.opacity,
                    }}
                  />
                  <div className="side-knob">
                    <div className="side-knob__cap">
                      <span>G75 V2</span>
                      <strong>{mode.zh}</strong>
                    </div>
                  </div>
                </div>
                <div className="side-stage__caption">
                  <strong>
                    {mode.zh} <span>{mode.name}</span>
                    {!mode.stock && <Tag tone="amber">开发模式</Tag>}
                  </strong>
                  <p>{mode.description}</p>
                </div>
                <div className="side-stage__stats">
                  <span>
                    模式 <strong>{sideLight.mode}</strong> / 4
                  </span>
                  <span>
                    亮度 <strong>{sideLight.brightness}</strong> / 9
                  </span>
                  <span>
                    速度 <strong>{sideLight.speed}</strong> / 4
                  </span>
                  <span>
                    颜色 <strong>{color.name}</strong> · #{sideLight.color}
                  </span>
                </div>
              </div>
              <p className="muted-note side-hero-card__note">
                预览为环形灯的近似动画：模式 1 彩虹循环、模式 2 常亮、模式 3 呼吸、模式 4 关闭；直通 0 表示由主灯引擎继续渲染候选灯位。
              </p>
            </section>

            <section className="card side-controls-card">
              <div className="card__head">
                <div>
                  <h2>侧灯模式与参数</h2>
                  <p>
                    模式循环顺序 0 → 1 → 2 → 3 → 4 → 0；亮度 0..9、速度 0..4、颜色索引 0..6。修改先保存在本地草稿，点击“应用到键盘”才写入设备。
                  </p>
                </div>
                <span className="sync-chip">
                  <i /> 设备写入
                </span>
              </div>

              <div className="side-mode-grid" role="group" aria-label="侧灯模式">
                {SIDE_LIGHT_MODES.map((m) => {
                  const Icon = MODE_ICONS[m.id] ?? CircleDot;
                  const active = m.id === sideLight.mode;
                  return (
                    <button
                      key={m.id}
                      className={cx('side-mode-card', active && 'is-active')}
                      onClick={() => updateSideLight({ mode: m.id })}
                      aria-pressed={active}
                      title={m.description}
                    >
                      <span className={cx('side-mode-card__icon', active && 'is-active')}>
                        <Icon size={18} />
                      </span>
                      <span className="side-mode-card__body">
                        <span className="side-mode-card__title">
                          <strong>
                            {m.zh} <em>#{m.id}</em>
                          </strong>
                          {active && <Check size={15} />}
                        </span>
                        <small>
                          {m.name} {m.stock ? '· 原厂' : '· 开发'}
                        </small>
                        <span className="side-mode-card__caps">
                          {m.brightness && <Tag>亮度</Tag>}
                          {m.speed && <Tag>速度</Tag>}
                          {m.color && <Tag tone="blue">颜色</Tag>}
                          {!m.brightness && !m.speed && !m.color && <Tag>无参数</Tag>}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="side-param-grid">
                <div className="side-param-col">
                  <Slider
                    label="亮度"
                    value={sideLight.brightness}
                    min={0}
                    max={9}
                    onChange={(v) => updateSideLight({ brightness: v })}
                    formatValue={(v) => `${v} / 9`}
                    disabled={!allow('brightness')}
                    minLabel="暗"
                    maxLabel="亮"
                    hint={allow('brightness') ? undefined : '当前模式不使用亮度参数（直通模式仅预配置）。'}
                  />
                  <Slider
                    label="速度"
                    value={sideLight.speed}
                    min={0}
                    max={4}
                    onChange={(v) => updateSideLight({ speed: v })}
                    formatValue={(v) => `${v} / 4`}
                    disabled={!allow('speed')}
                    minLabel="慢"
                    maxLabel="快"
                    hint={allow('speed') ? undefined : '当前模式不使用速度参数（直通模式仅预配置）。'}
                  />
                </div>
                <div className="side-param-col">
                  <div className="side-palette-title">
                    <span>颜色（固定色板 0..6）</span>
                    <code>{color.hex}</code>
                  </div>
                  <div className="side-palette" role="group" aria-label="侧灯颜色">
                    {SIDE_LIGHT_COLORS.map((c) => {
                      const active = c.id === sideLight.color;
                      return (
                        <button
                          key={c.id}
                          className={cx('side-palette__item', active && 'is-active')}
                          onClick={() => updateSideLight({ color: c.id })}
                          disabled={!allow('color')}
                          title={`${c.name} · 索引 ${c.id} · H ${c.hue} / S ${c.sat}`}
                          aria-pressed={active}
                        >
                          <i style={{ background: c.hex }} />
                          <span>{c.name}</span>
                          <small>#{c.id}</small>
                        </button>
                      );
                    })}
                  </div>
                  <p className="muted-note">
                    颜色来自固件固定色板（红 / 绿 / 蓝 / 黄 / 紫 / 青 / 白），模式 1 彩虹循环与模式 4 关闭忽略自定义颜色。
                  </p>
                </div>
              </div>

              <div className="side-controls-foot">
                <span className="muted-note">
                  侧灯字段由固件持久化到 user_settings（mode / brightness / speed / color）；点击“应用到键盘”会写入并回读，点击“从键盘读取”可重新同步当前设备值。
                </span>
                <button
                  className="btn btn--ghost btn--sm"
                  onClick={resetSideLight}
                  disabled={isDefault}
                  title="恢复默认初值：直通 0、亮度 8、速度 2、颜色红"
                >
                  <RotateCcw size={15} /> 恢复默认草稿
                </button>
              </div>
            </section>

            <section className="card side-cells-card">
              <div className="card__head">
                <div>
                  <h2>候选灯位与硬件映射</h2>
                  <p>
                    16×6 LED 网格中的 10 个非按键单元被固件用于侧灯叠加；映射来自 vendor LED 表和移植固件，尚未在硬件上完全确认。
                  </p>
                </div>
                <span className="soft-chip">10 个候选灯位</span>
              </div>
              <div className="cell-grid">
                {SIDE_LIGHT_CANDIDATE_CELLS.map((cell) => (
                  <div className="cell-chip" key={`${cell.row}-${cell.col}`}>
                    <code>
                      ({cell.row},{cell.col})
                    </code>
                    <span>{cell.guess}</span>
                  </div>
                ))}
              </div>
              <ul className="note-list">
                <li>
                  <strong>灯环位置：</strong>(4,15) 是滚轮按压与圆形氛围灯对应的矩阵位；实际发光单元仍待硬件确认。
                </li>
                <li>
                  <strong>已知非候选单元：</strong>(5,3) 为独立 Caps Lock 指示灯，(5,4) 为空格下方额外 LED，均已由硬件确认。
                </li>
                <li>
                  <strong>验证方法：</strong>在键盘空闲（直通 0）时按一次 Fn + Right Shift，观察滚轮周围圆环是否变为彩虹循环。如果变化的是其他按键 LED，则候选灯位列表需要修正。
                </li>
                <li>
                  <strong>当前策略：</strong>固件在模式 1..4 接管 10 个候选灯位，模式 0 交还主灯引擎；网页现在可以通过 VialRGB vendor 命令写入侧灯状态，候选灯位映射仍待硬件确认。
                </li>
              </ul>
            </section>
          </div>

          <aside className="workspace-side" aria-label="侧灯检查器">
            <section className="card inspector-card">
              <div className="card__head card__head--tight">
                <div>
                  <h2>当前侧灯状态</h2>
                  <p>本地草稿 / 设备回读 · 支持写入</p>
                </div>
                <Tag tone="blue">设备可写</Tag>
              </div>

              <div className="side-mini">
                <div className="side-mini__ring-wrap">
                  <div
                    className={cx('side-ring side-ring--mini', look.className)}
                    style={{
                      ['--ring-color' as string]: color.hex,
                      ['--ring-dur' as string]: `${look.duration || 4}s`,
                      ['--ring-opacity' as string]: look.opacity,
                    }}
                  />
                  <div className="side-mini__knob" />
                </div>
                <div className="side-mini__info">
                  <strong>
                    {mode.zh} <span>#{mode.id}</span>
                  </strong>
                  <small>{mode.name}</small>
                  <span className="side-mini__color">
                    <i style={{ background: color.hex }} /> {color.name} · 索引 {color.id}
                  </span>
                </div>
              </div>

              <dl className="prop-list prop-list--dense">
                <div>
                  <dt>模式</dt>
                  <dd>
                    {sideLight.mode} · {mode.zh}（{mode.name}）
                  </dd>
                </div>
                <div>
                  <dt>亮度</dt>
                  <dd>
                    {sideLight.brightness} / 9 {allow('brightness') ? '' : '· 当前模式不生效'}
                  </dd>
                </div>
                <div>
                  <dt>速度</dt>
                  <dd>
                    {sideLight.speed} / 4 {allow('speed') ? '' : '· 当前模式不生效'}
                  </dd>
                </div>
                <div>
                  <dt>颜色</dt>
                  <dd>
                    {color.name}（索引 {sideLight.color}，H {color.hue} / S {color.sat}）{allow('color') ? '' : ' · 当前模式不生效'}
                  </dd>
                </div>
                <div>
                  <dt>参数支持</dt>
                  <dd>
                    {mode.brightness ? '亮度 ' : ''}
                    {mode.speed ? '速度 ' : ''}
                    {mode.color ? '颜色' : ''}
                    {!mode.brightness && !mode.speed && !mode.color ? '无' : ''}
                  </dd>
                </div>
                <div>
                  <dt>来源</dt>
                  <dd>
                    设备回读 / 本地草稿；点击“应用到键盘”后回读为准
                  </dd>
                </div>
              </dl>

              <div className="callout callout--info callout--compact">
                <CircleDot size={15} />
                <div>
                  <strong>设备侧灯状态</strong>
                  <p>连接时自动读取；若固件不支持侧灯主机命令，读取会报错并保留本地草稿。点击“从键盘读取”可再次同步。</p>
                </div>
              </div>

              <div className="inspector-actions">
                <button className="btn btn--soft btn--sm" onClick={resetSideLight} disabled={isDefault}>
                  <RotateCcw size={14} /> 恢复默认初值
                </button>
              </div>
            </section>

            <section className="card inspector-card">
              <div className="card__head card__head--tight">
                <div>
                  <h2>侧灯 Fn 快捷键</h2>
                  <p>默认 Fn 层绑定与可选自定义键码</p>
                </div>
              </div>
              <div className="shortcut-list shortcut-list--compact">
                {SIDE_SHORTCUTS.map((s) => (
                  <div className="shortcut-row" key={s.custom}>
                    <div className="shortcut-row__keys">
                      {s.keys.map((k, i) => (
                        <span key={`${k}-${i}`} className="shortcut-row__key">
                          {i > 0 && <i>+</i>}
                          <Kbd tone={i === 0 ? 'default' : 'blue'}>{k}</Kbd>
                        </span>
                      ))}
                    </div>
                    <div className="shortcut-row__body">
                      <strong>{s.action}</strong>
                      <small>
                        {s.custom} · {s.defaultBound ? 'Fn 层已绑定' : 'Fn 层未绑定，可分配'}
                      </small>
                    </div>
                  </div>
                ))}
              </div>
              <p className="muted-note">
                默认绑定来自固件 layout.c 的 Fn 层：Fn + Right Shift / / / . / ,。速度加减与侧灯开关已编译为 Vial 自定义键码
                SIDE_SPD_UP / SIDE_SPD_DN / SIDE_TOG，但不在默认 Fn 层，可在「键盘映射」中自行分配。
              </p>
            </section>

            <section className="card inspector-card">
              <div className="card__head card__head--tight">
                <div>
                  <h2>持久化与限制</h2>
                  <p>来自 port_g75v2/SIDE_LIGHT_RESEARCH.md</p>
                </div>
              </div>
              <p className="fx-desc">{SIDE_LIGHT_PERSISTENCE_NOTE}</p>
              <ul className="note-list note-list--compact">
                <li>设置记录从 9 字节增长到 13 字节；升级后的第一次启动会回落到默认值。</li>
                <li>动画相位（阶段）不持久化，重启后动画从头开始。</li>
                <li>候选灯位映射与模式美观度尚未在硬件上确认。</li>
              </ul>
            </section>
          </aside>
        </div>
      </ConnectionGate>
    </>
  );
}
