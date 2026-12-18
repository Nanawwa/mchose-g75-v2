import { hsv255ToHex } from './effects';

/**
 * Experimental G75 V2 circular / side indicator light.
 * Evidence: port_g75v2/SIDE_LIGHT_RESEARCH.md and RGB_PORT.md.
 *
 * The firmware persists { mode, brightness 0..9, speed 0..4, color 0..6 } in
 * user_settings. The web driver reads and writes those fields through the
 * vendor VialRGB extension commands 0x50/0x51.
 */
export interface SideLightState {
  /** 0 pass-through (dev), 1 RainbowCycle, 2 Constant On, 3 Breath, 4 Off */
  mode: number;
  /** 0..9 */
  brightness: number;
  /** 0..4 */
  speed: number;
  /** 0..6: fixed colour index (0 red, 1 green, 2 blue, 3 yellow, 4 purple, 5 cyan, 6 white) */
  color: number;
}

export interface SideLightMode {
  id: number;
  name: string;
  zh: string;
  stock: boolean;
  brightness: boolean;
  speed: boolean;
  color: boolean;
  description: string;
}

export const SIDE_LIGHT_MODES: SideLightMode[] = [
  {
    id: 0,
    name: 'Pass-through',
    zh: '直通（开发）',
    stock: false,
    brightness: false,
    speed: false,
    color: false,
    description: '非原厂模式：主灯引擎继续渲染 10 个候选灯位。首次启动或设置重置后的默认状态。',
  },
  {
    id: 1,
    name: 'RainbowCycle',
    zh: '彩虹循环',
    stock: true,
    brightness: true,
    speed: true,
    color: false,
    description: '霓虹彩虹循环，可调亮度与速度，不使用自定义颜色。',
  },
  {
    id: 2,
    name: 'Constant On',
    zh: '常亮',
    stock: true,
    brightness: true,
    speed: false,
    color: true,
    description: '固定颜色常亮，可调亮度与颜色。',
  },
  {
    id: 3,
    name: 'Breath',
    zh: '呼吸',
    stock: true,
    brightness: true,
    speed: true,
    color: true,
    description: '所选颜色明暗呼吸，可调亮度、速度与颜色。',
  },
  {
    id: 4,
    name: 'Off',
    zh: '关闭',
    stock: true,
    brightness: false,
    speed: false,
    color: false,
    description: '关闭侧灯叠加，候选灯位交还主灯引擎渲染。',
  },
];

export const SIDE_LIGHT_COLORS: Array<{ id: number; name: string; hex: string; hue: number; sat: number }> = [
  { id: 0, name: '红', hex: hsv255ToHex(0, 255), hue: 0, sat: 255 },
  { id: 1, name: '绿', hex: hsv255ToHex(85, 255), hue: 85, sat: 255 },
  { id: 2, name: '蓝', hex: hsv255ToHex(170, 255), hue: 170, sat: 255 },
  { id: 3, name: '黄', hex: hsv255ToHex(43, 255), hue: 43, sat: 255 },
  { id: 4, name: '紫', hex: hsv255ToHex(213, 255), hue: 213, sat: 255 },
  { id: 5, name: '青', hex: hsv255ToHex(128, 255), hue: 128, sat: 255 },
  { id: 6, name: '白', hex: hsv255ToHex(0, 0), hue: 0, sat: 0 },
];

/** Local preview seed; firmware default after first boot is mode 0 pass-through. */
export const DEFAULT_SIDE_LIGHT: SideLightState = {
  mode: 0,
  brightness: 8,
  speed: 2,
  color: 0,
};

export function sideLightMode(id: number): SideLightMode {
  return SIDE_LIGHT_MODES.find((m) => m.id === id) ?? SIDE_LIGHT_MODES[0];
}

export function sideLightColor(id: number) {
  return SIDE_LIGHT_COLORS.find((c) => c.id === id) ?? SIDE_LIGHT_COLORS[6];
}

export interface SideShortcut {
  keys: string[];
  action: string;
  custom: string;
  defaultBound: boolean;
}

export const SIDE_SHORTCUTS: SideShortcut[] = [
  { keys: ['Fn', 'Right Shift'], action: '切换侧灯模式（0→1→2→3→4→0）', custom: 'SIDE_MODE', defaultBound: true },
  { keys: ['Fn', '/'], action: '切换侧灯颜色', custom: 'SIDE_COLOR', defaultBound: true },
  { keys: ['Fn', '.'], action: '侧灯亮度 +', custom: 'SIDE_BRI_UP', defaultBound: true },
  { keys: ['Fn', ','], action: '侧灯亮度 −', custom: 'SIDE_BRI_DN', defaultBound: true },
  { keys: ['Fn', '自定'], action: '侧灯速度 +', custom: 'SIDE_SPD_UP', defaultBound: false },
  { keys: ['Fn', '自定'], action: '侧灯速度 −', custom: 'SIDE_SPD_DN', defaultBound: false },
  { keys: ['Fn', '自定'], action: '侧灯开 / 关', custom: 'SIDE_TOG', defaultBound: false },
];

export const SIDE_LIGHT_PERSISTENCE_NOTE =
  '固件将模式/亮度/速度/颜色持久化在 user_settings（4 个字段），重启保留；动画相位不保存。网页端通过 VialRGB vendor 命令 0x50/0x51 读取并写入这四个字段；10 个候选灯位的物理映射仍为实验项。';
