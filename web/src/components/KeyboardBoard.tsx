import type { CSSProperties } from 'react';
import { effectById, type LightingMode } from '../data/effects';
import { KC, keycodeInfo } from '../data/keycodes';
import {
  BOARD_VIEW,
  KEY_POSITIONS,
  KNOB_CENTER,
  KNOB_POSITION,
  percentBox,
  type KeyPosition,
  type KeyPosition as Position,
} from '../data/layout';
import type { LayerMap } from '../data/layers';
import { DEFAULT_SIDE_LIGHT, type SideLightState } from '../data/sideLight';
import {
  boardAmbientStyle,
  lightingKeyStyle,
  sideAmbientStyle,
  sideRingLook,
} from './boardFx';

export type BoardVariant = 'keymap' | 'lighting' | 'side';

export interface KeyboardBoardProps {
  variant: BoardVariant;
  layerMap?: LayerMap | null;
  selectedId?: string | null;
  onSelect?: (pos: Position) => void;
  changedIds?: Set<string>;
  showLegends?: boolean;
  dimUnchanged?: boolean;
  loading?: boolean;
  lighting?: LightingMode | null;
  rippleOrigin?: { x: number; y: number } | null;
  sideLight?: SideLightState;
  pressedIds?: Set<string>;
  animate?: boolean;
}

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function KeyboardBoard({
  variant,
  layerMap,
  selectedId,
  onSelect,
  changedIds,
  showLegends = true,
  dimUnchanged = false,
  loading = false,
  lighting,
  rippleOrigin,
  sideLight = DEFAULT_SIDE_LIGHT,
  pressedIds,
  animate = true,
}: KeyboardBoardProps) {
  const effect = variant === 'lighting' && lighting ? effectById(lighting.id) : null;
  const interactive = !!onSelect;

  let boardStyle: CSSProperties = {};
  if (variant === 'lighting') boardStyle = boardAmbientStyle(effect, lighting ?? null);
  if (variant === 'side') boardStyle = sideAmbientStyle(sideLight);

  const dataFx = variant === 'lighting' && effect ? effect.preview : variant === 'side' ? 'side' : 'none';

  // Knob ring look per variant.
  let knobRingClass = 'ring--keymap';
  let knobRingStyle: CSSProperties = {};
  if (variant === 'lighting' && effect && lighting) {
    if (effect.rainbow) {
      knobRingClass = 'ring--rainbow';
      knobRingStyle = { '--ring-dur': '6s', '--ring-opacity': 0.95 } as CSSProperties;
    } else {
      knobRingClass = 'ring--solid';
      const hue = (lighting.hue / 255) * 360;
      const sat = (lighting.sat / 255) * 100;
      knobRingStyle = {
        '--ring-color': `hsl(${hue.toFixed(1)} ${sat.toFixed(1)}% 58%)`,
        '--ring-opacity': (0.3 + 0.7 * (lighting.value / 255)).toFixed(2),
      } as CSSProperties;
    }
  } else if (variant === 'side') {
    const look = sideRingLook(sideLight);
    knobRingClass = look.className;
    knobRingStyle = {
      '--ring-color': look.color,
      '--ring-opacity': look.opacity.toFixed(2),
      '--ring-dur': `${look.duration || 3}s`,
    } as CSSProperties;
  }

  const knobCode = layerMap ? layerMap[KNOB_POSITION.id] : undefined;
  const knobInfo = knobCode !== undefined ? keycodeInfo(knobCode) : null;
  const knobSelected = selectedId === KNOB_POSITION.id;
  const knobChanged = changedIds?.has(KNOB_POSITION.id) ?? false;

  return (
    <div className={`board-scroll board-scroll--${variant}`}>
      <div
        className={cx(
          'board',
          `board--${variant}`,
          !animate && 'board--static',
          loading && 'board--loading',
        )}
        data-fx={dataFx}
        style={boardStyle}
        role="group"
        aria-label="MCHOSE G75 V2 82 键位布局（6×16 矩阵）"
        aria-busy={loading || undefined}
      >
        <div className="board__case">
          <div className="board__aura" aria-hidden="true" />
          {KEY_POSITIONS.filter((p) => p.kind === 'key').map((pos, index) => {
            const code = layerMap ? layerMap[pos.id] : undefined;
            const info = code !== undefined ? keycodeInfo(code) : null;
            const isTrns = code === KC.TRNS;
            const isNo = code === KC.NO;
            const selected = selectedId === pos.id;
            const changed = changedIds?.has(pos.id) ?? false;
            const pressed = pressedIds?.has(pos.id) ?? false;
            const light =
              variant === 'lighting' && effect && lighting
                ? lightingKeyStyle(effect, lighting, pos, index, rippleOrigin)
                : null;
            const lit = light?.lit ?? false;

            const box = percentBox(pos);
            const style: CSSProperties = {
              left: `${box.left}%`,
              top: `${box.top}%`,
              width: `${box.width}%`,
              height: `${box.height}%`,
              ...(light ? light.style : {}),
            };

            const title =
              variant === 'keymap'
                ? `${pos.label} · 矩阵 (${pos.row},${pos.col})${info ? ` · ${info.name} [${code?.toString(16).toUpperCase().padStart(4, '0')}]` : ''}${isTrns ? ' · 透明' : ''}${isNo ? ' · 无' : ''}`
                : `${pos.label} (${pos.row},${pos.col})`;

            return (
              <button
                key={pos.id}
                type="button"
                tabIndex={interactive ? 0 : -1}
                className={cx(
                  'keycap',
                  variant !== 'keymap' && 'keycap--dark',
                  info && 'has-legend',
                  isTrns && 'is-trns',
                  isNo && 'is-no',
                  selected && 'is-selected',
                  changed && 'is-changed',
                  pressed && 'is-pressed',
                  lit && 'keycap--lit',
                  dimUnchanged && changedIds && !changed && 'is-dim',
                )}
                style={style}
                data-cat={info?.category ?? 'none'}
                onClick={interactive ? () => onSelect?.(pos) : undefined}
                aria-label={title}
                aria-pressed={interactive ? selected : undefined}
                title={title}
              >
                {(variant === 'keymap' || variant === 'lighting' || variant === 'side') && (
                  <span
                    className={cx(
                      'keycap__phys',
                      variant !== 'keymap' && 'keycap__phys--lit',
                      variant === 'lighting' && !showLegends && 'is-hidden',
                    )}
                  >
                    {pos.label}
                  </span>
                )}
                {variant === 'keymap' && info && (
                  <span className="keycap__legend">{info.label}</span>
                )}
                {variant === 'lighting' && <span className="keycap__glow" aria-hidden="true" />}
                {changed && <i className="keycap__dot" aria-hidden="true" />}
              </button>
            );
          })}

          <button
            type="button"
            tabIndex={interactive ? 0 : -1}
            className={cx(
              'knob',
              `knob--${variant}`,
              knobSelected && 'is-selected',
              knobChanged && 'is-changed',
              loading && 'is-loading',
            )}
            style={{
              left: `${KNOB_CENTER.x}%`,
              top: `${KNOB_CENTER.y}%`,
              width: `${((KNOB_POSITION.w / BOARD_VIEW.w) * 100).toFixed(3)}%`,
            }}
            onClick={interactive ? () => onSelect?.(KNOB_POSITION) : undefined}
            aria-label={`滚轮按压 (4,15)${knobInfo ? ` · ${knobInfo.name}` : ''}`}
            aria-pressed={interactive ? knobSelected : undefined}
            title={`滚轮按压 · 矩阵 (4,15)${knobInfo ? ` · ${knobInfo.name}` : ''}；旋转映射在右侧检查器`}
          >
            <span className={cx('knob__ring', knobRingClass)} style={knobRingStyle} aria-hidden="true" />
            <span className="knob__wheel" aria-hidden="true" />
            {knobChanged && <i className="knob__dot" aria-hidden="true" />}
            {variant === 'keymap' && knobInfo && (
              <span className="knob__legend">{knobInfo.label}</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export type { KeyPosition };
