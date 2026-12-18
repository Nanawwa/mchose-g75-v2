import type { CSSProperties } from 'react';
import type { EffectPreview, LightingEffect, LightingMode } from '../data/effects';
import type { KeyPosition } from '../data/layout';
import { sideLightColor, sideLightMode, type SideLightState } from '../data/sideLight';

/** Keys highlighted by the two "Gaming (WASD)" preview variants. */
const GAMING_KEYS = new Set([
  '0-0',
  '2-1',
  '2-2',
  '3-1',
  '3-2',
  '3-3',
  '4-0',
  '5-0',
  '5-2',
  '5-5',
  '5-13',
  '4-14',
  '5-14',
  '5-15',
]);

/** Preview kinds that paint every key with the same hue rather than a spatial rainbow. */
const UNIFORM_RAINBOW = new Set<EffectPreview>(['rainbow-solid', 'rainbow-shimmer', 'rainbow-reactive']);

export interface KeyLight {
  lit: boolean;
  style: CSSProperties;
}

/**
 * Software-only preview of a VialRGB effect on one key. This is an
 * approximation for the UI (the firmware effect engine is the source of
 * truth), built from the effect kind and the current HSV/brightness values.
 */
export function lightingKeyStyle(
  effect: LightingEffect,
  mode: LightingMode,
  pos: KeyPosition,
  index: number,
  rippleOrigin?: { x: number; y: number } | null,
): KeyLight {
  const cx = pos.x + pos.w / 2;
  const cy = pos.y + pos.h / 2;
  const glow = 0.22 + 0.78 * (mode.value / 255);
  const base: Record<string, string | number> = {
    '--kc': '#38bdf8',
    '--kglow': glow.toFixed(2),
    '--kanim': 'none',
    '--kdur': '3s',
    '--kdelay': '0s',
    '--khue': 'none',
  };

  if (effect.preview === 'gaming' || effect.preview === 'rainbow-gaming') {
    if (!GAMING_KEYS.has(pos.id)) return { lit: false, style: base as CSSProperties };
  }

  if (effect.rainbow) {
    const uniform = UNIFORM_RAINBOW.has(effect.preview);
    const hue = uniform ? 205 : (pos.col * 137 + pos.row * 71) % 360;
    base['--kc'] = `hsl(${hue} 88% 60%)`;
  } else {
    const hue = (mode.hue / 255) * 360;
    const sat = (mode.sat / 255) * 100;
    const light = 46 + (mode.value / 255) * 14;
    base['--kc'] = `hsl(${hue.toFixed(1)} ${sat.toFixed(1)}% ${light.toFixed(1)}%)`;
  }
  if (effect.rainbow) base['--khue'] = 'board-hue';

  const center = { x: 9.6, y: 4.2 };
  const origin = rippleOrigin ?? { x: 8.6, y: 4.3 };
  const dist = (o: { x: number; y: number }) => Math.hypot(cx - o.x, cy - o.y);

  const wave = (u: number, dur: number) => {
    base['--kanim'] = 'board-wave';
    base['--kdur'] = `${dur}s`;
    base['--kdelay'] = `-${(u * dur).toFixed(2)}s`;
  };

  switch (effect.preview) {
    case 'solid':
    case 'rainbow-solid':
    case 'gaming':
    case 'rainbow-gaming':
      break;
    case 'wave-v':
    case 'vrainbow':
    case 'rainbow-wave-v':
      wave(cy / 7.8, 3.6);
      break;
    case 'wave-h':
    case 'rainbow-wave-h':
      wave(cx / 19.2, 3.4);
      break;
    case 'keywave':
    case 'rainbow-keywave':
      wave(cx / 19.2, 2.8);
      break;
    case 'rainbow-chevron':
      wave((cx * 0.35 + cy) / (19.2 * 0.35 + 7.8), 3.2);
      break;
    case 'radial':
    case 'rainbow-radial': {
      base['--kanim'] = 'board-breathe';
      base['--kdur'] = '2.8s';
      base['--kdelay'] = `-${(dist(center) * 0.11).toFixed(2)}s`;
      break;
    }
    case 'shimmer':
    case 'rainbow-shimmer': {
      base['--kanim'] = 'board-breathe';
      base['--kdur'] = '3.2s';
      base['--kdelay'] = `-${((index % 14) * 0.16).toFixed(2)}s`;
      break;
    }
    case 'rainbow-snake':
    case 'snake':
      wave((cx + cy) / (19.2 + 7.8), 2.6);
      break;
    case 'knight':
    case 'rainbow-knight':
      wave(cx / 19.2, 2.4);
      break;
    case 'meteor':
    case 'rainbow-meteor':
      wave(cx / 19.2, 3.2);
      break;
    case 'press':
    case 'rainbow-press': {
      base['--kanim'] = 'board-reactive';
      base['--kdur'] = '1.6s';
      base['--kdelay'] = `-${((index % 17) * 0.09).toFixed(2)}s`;
      break;
    }
    case 'rain':
    case 'rainbow-rain':
    case 'twinkle':
    case 'rainbow-twinkle': {
      base['--kanim'] = 'board-twinkle';
      base['--kdur'] = '2.6s';
      base['--kdelay'] = `-${((((index * 37) % 97) / 97) * 2.6).toFixed(2)}s`;
      break;
    }
    case 'reactive':
    case 'rainbow-reactive': {
      base['--kanim'] = 'board-reactive';
      base['--kdur'] = '2.8s';
      base['--kdelay'] = `-${((((index * 53) % 89) / 89) * 2.8).toFixed(2)}s`;
      break;
    }
    case 'ripple':
    case 'rainbow-ripple': {
      base['--kanim'] = 'board-ripple';
      base['--kdur'] = '3s';
      base['--kdelay'] = `-${(dist(center) * 0.12).toFixed(2)}s`;
      break;
    }
    case 'lake':
    case 'rainbow-lake': {
      base['--kanim'] = 'board-ripple';
      base['--kdur'] = '3.2s';
      base['--kdelay'] = `-${(dist(origin) * 0.14).toFixed(2)}s`;
      break;
    }
    default:
      break;
  }

  return { lit: true, style: base as CSSProperties };
}

export function boardAmbientStyle(
  effect: LightingEffect | null,
  mode: LightingMode | null,
): CSSProperties {
  if (!effect || !mode) return {};
  const hue = effect.rainbow ? 205 : (mode.hue / 255) * 360;
  const sat = effect.rainbow ? 90 : (mode.sat / 255) * 100;
  return {
    '--ambient': `hsl(${hue.toFixed(1)} ${sat.toFixed(1)}% 58%)`,
    '--ambient-opacity': (0.16 + 0.5 * (mode.value / 255)).toFixed(2),
  } as CSSProperties;
}

export interface SideRingLook {
  className: string;
  color: string;
  opacity: number;
  duration: number;
  label: string;
}

/** Visual mapping of the side-light overlay state for the knob ring previews. */
export function sideRingLook(side: SideLightState): SideRingLook {
  const m = sideLightMode(side.mode);
  const c = sideLightColor(side.color);
  const brightness = 0.22 + 0.78 * (side.brightness / 9);
  switch (m.id) {
    case 1:
      return { className: 'ring--rainbow', color: c.hex, opacity: brightness, duration: 4.4 - side.speed * 0.55, label: '彩虹循环' };
    case 2:
      return { className: 'ring--solid', color: c.hex, opacity: brightness, duration: 0, label: '常亮' };
    case 3:
      return {
        className: 'ring--breath',
        color: c.hex,
        opacity: brightness,
        duration: 4.2 - side.speed * 0.6,
        label: '呼吸',
      };
    case 4:
      return { className: 'ring--off', color: '#94a3b8', opacity: 0.16, duration: 0, label: '关闭' };
    default:
      return {
        className: 'ring--passthrough',
        color: '#38bdf8',
        opacity: 0.55,
        duration: 0,
        label: '直通（主灯渲染）',
      };
  }
}

/** Ambient colour for the dark stage when previewing the side light. */
export function sideAmbientStyle(side: SideLightState): CSSProperties {
  const c = sideLightColor(side.color);
  const m = sideLightMode(side.mode);
  const opacity = m.id === 4 ? 0.04 : m.id === 0 ? 0.14 : 0.12 + 0.5 * (side.brightness / 9);
  return {
    '--ambient': m.id === 1 ? '#7c5cff' : c.hex,
    '--ambient-opacity': opacity.toFixed(2),
  } as CSSProperties;
}
