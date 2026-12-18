/**
 * VialRGB lighting catalogue for the G75 V2 SMK port.
 *
 * Supported effect ids were read from the keyboard with
 * port_g75v2/vialrgb_probe.py (logged in port_g75v2/vialrgb_skyblue_ripple.log):
 *   2,3,4,5,6,7,10,12,13,14,15,16,17,22,23,24,25,26,28,30,31,32,39,40,41,42,43,44
 * The id -> QMK effect names and which ids are rainbow variants come from
 * src/keyboards/g75v2-rgb/aula_vialrgb.c. `zh`, descriptions and grouping are
 * this frontend's presentation wording.
 */
export interface LightingMode {
  /** VialRGB effect id (u16). */
  id: number;
  /** 0..255 */
  speed: number;
  /** 0..255, hue (wraps). */
  hue: number;
  /** 0..255 */
  sat: number;
  /** 0..255, also called brightness / V. */
  value: number;
}

export interface LightingInfo {
  version: number;
  flags: number;
  maxBrightness: number;
}

export type EffectGroup = 'solid' | 'wave' | 'ripple' | 'reactive' | 'ambient';

export type EffectPreview =
  | 'solid'
  | 'gaming'
  | 'wave-v'
  | 'wave-h'
  | 'shimmer'
  | 'vrainbow'
  | 'keywave'
  | 'radial'
  | 'rainbow-solid'
  | 'rainbow-wave-h'
  | 'rainbow-wave-v'
  | 'rainbow-chevron'
  | 'rainbow-radial'
  | 'rainbow-gaming'
  | 'rainbow-snake'
  | 'rainbow-rain'
  | 'rainbow-twinkle'
  | 'rainbow-shimmer'
  | 'rainbow-keywave'
  | 'rain'
  | 'reactive'
  | 'rainbow-reactive'
  | 'rainbow-ripple'
  | 'rainbow-lake'
  | 'ripple'
  | 'lake'
  | 'twinkle'
  | 'snake'
  | 'knight'
  | 'rainbow-knight'
  | 'meteor'
  | 'rainbow-meteor'
  | 'press'
  | 'rainbow-press';

export interface LightingEffect {
  id: number;
  /** QMK/Vial symbol from aula_vialrgb.c. */
  vialName: string;
  /** English display name (closest Vial/QMK name, disambiguated). */
  name: string;
  /** Chinese display name. */
  zh: string;
  group: EffectGroup;
  /** True when the firmware forces the colour wheel (rainbow) variant. */
  rainbow: boolean;
  preview: EffectPreview;
  description: string;
  tags: string[];
  /** Highlight for the effect the user chose on the real keyboard. */
  featured?: boolean;
}

export const SUPPORTED_EFFECT_IDS = [
  2, 3, 4, 5, 6, 7, 10, 12, 13, 14, 15, 16, 17, 22, 23, 24, 25, 26, 28, 30, 31, 32, 39, 40, 41, 42,
  43, 44, 100, 101, 102, 103, 104, 105,
];

export const LIGHTING_EFFECTS: LightingEffect[] = [
  {
    id: 2,
    vialName: 'SOLID_COLOR',
    name: 'Solid Color',
    zh: '单色常亮',
    group: 'solid',
    rainbow: false,
    preview: 'solid',
    description: '全部键位显示同一种颜色，可在右侧调节亮度、色相与饱和度。',
    tags: ['单色', '颜色可调'],
  },
  {
    id: 3,
    vialName: 'ALPHAS_MODS',
    name: 'Gaming (WASD)',
    zh: '游戏区高亮',
    group: 'ambient',
    rainbow: false,
    preview: 'gaming',
    description: '突出游戏常用区（WASD 及其它预设键位），其余键位保持低亮。',
    tags: ['游戏', '单色'],
  },
  {
    id: 4,
    vialName: 'GRADIENT_UP_DOWN',
    name: 'Vertical Wave',
    zh: '纵向波浪',
    group: 'wave',
    rainbow: false,
    preview: 'wave-v',
    description: '单色光带沿纵向流动，速度可调。',
    tags: ['波浪', '单色'],
  },
  {
    id: 5,
    vialName: 'GRADIENT_LEFT_RIGHT',
    name: 'Horizontal Wave',
    zh: '横向波浪',
    group: 'wave',
    rainbow: false,
    preview: 'wave-h',
    description: '单色光带沿横向流动，速度可调。',
    tags: ['波浪', '单色'],
  },
  {
    id: 6,
    vialName: 'BREATHING',
    name: 'Shimmer',
    zh: '微光呼吸',
    group: 'ambient',
    rainbow: false,
    preview: 'shimmer',
    description: '单色明暗呼吸，灯光缓慢起伏。',
    tags: ['呼吸', '单色'],
  },
  {
    id: 7,
    vialName: 'BAND_SAT',
    name: 'Vertical Rainbow',
    zh: '纵向彩虹',
    group: 'wave',
    rainbow: true,
    preview: 'vrainbow',
    description: '彩虹色带纵向铺开，颜色由固件色轮生成。',
    tags: ['彩虹', '波浪'],
  },
  {
    id: 10,
    vialName: 'BAND_PINWHEEL_VAL',
    name: 'Key Wave',
    zh: '按键波浪',
    group: 'wave',
    rainbow: false,
    preview: 'keywave',
    description: '单色波浪从一侧扫向另一侧，速度可调。',
    tags: ['波浪', '单色'],
  },
  {
    id: 12,
    vialName: 'BAND_SPIRAL_VAL',
    name: 'Radial',
    zh: '径向扩散',
    group: 'wave',
    rainbow: false,
    preview: 'radial',
    description: '单色光波以键盘中心为原点向外扩散。',
    tags: ['波浪', '单色'],
  },
  {
    id: 13,
    vialName: 'CYCLE_ALL',
    name: 'Solid (Cycle All)',
    zh: '全彩循环',
    group: 'solid',
    rainbow: true,
    preview: 'rainbow-solid',
    description: '整把键盘显示彩虹色，并随色轮循环变化。',
    tags: ['彩虹', '常亮'],
  },
  {
    id: 14,
    vialName: 'CYCLE_LEFT_RIGHT',
    name: 'Horizontal Wave (Cycle)',
    zh: '彩虹横向波浪',
    group: 'wave',
    rainbow: true,
    preview: 'rainbow-wave-h',
    description: '彩虹色带由左向右循环流动。',
    tags: ['彩虹', '波浪'],
  },
  {
    id: 15,
    vialName: 'CYCLE_UP_DOWN',
    name: 'Vertical Wave (Cycle)',
    zh: '彩虹纵向波浪',
    group: 'wave',
    rainbow: true,
    preview: 'rainbow-wave-v',
    description: '彩虹色带上下循环流动。',
    tags: ['彩虹', '波浪'],
  },
  {
    id: 16,
    vialName: 'RAINBOW_MOVING_CHEVRON',
    name: 'Vertical Rainbow (Chevron)',
    zh: '彩虹流光',
    group: 'wave',
    rainbow: true,
    preview: 'rainbow-chevron',
    description: '彩虹 V 形流光沿纵向移动。',
    tags: ['彩虹', '波浪'],
  },
  {
    id: 17,
    vialName: 'CYCLE_OUT_IN',
    name: 'Radial (Cycle Out-In)',
    zh: '彩虹径向脉冲',
    group: 'wave',
    rainbow: true,
    preview: 'rainbow-radial',
    description: '彩虹光波从中心向外、再向内循环。',
    tags: ['彩虹', '波浪'],
  },
  {
    id: 22,
    vialName: 'RAINBOW_BEACON',
    name: 'Gaming (WASD, Rainbow)',
    zh: '彩虹游戏区',
    group: 'ambient',
    rainbow: true,
    preview: 'rainbow-gaming',
    description: '游戏区以彩虹色高亮显示。',
    tags: ['彩虹', '游戏'],
  },
  {
    id: 23,
    vialName: 'RAINBOW_PINWHEELS',
    name: 'Snake (Pinwheel)',
    zh: '旋涡蛇形',
    group: 'ambient',
    rainbow: true,
    preview: 'rainbow-snake',
    description: '彩虹蛇形光带旋转穿行。',
    tags: ['彩虹', '动效'],
  },
  {
    id: 24,
    vialName: 'RAINDROPS',
    name: 'Rain (Raindrops)',
    zh: '彩虹雨滴',
    group: 'ambient',
    rainbow: true,
    preview: 'rainbow-rain',
    description: '随机落下的彩虹雨滴。',
    tags: ['彩虹', '雨滴'],
  },
  {
    id: 25,
    vialName: 'JELLYBEAN_RAINDROPS',
    name: 'Twinkle (Jellybean)',
    zh: '糖果闪烁',
    group: 'ambient',
    rainbow: true,
    preview: 'rainbow-twinkle',
    description: '彩色光点随机闪烁。',
    tags: ['彩虹', '闪烁'],
  },
  {
    id: 26,
    vialName: 'HUE_BREATHING',
    name: 'Shimmer (Hue Breathing)',
    zh: '彩虹呼吸',
    group: 'ambient',
    rainbow: true,
    preview: 'rainbow-shimmer',
    description: '整体亮度呼吸，同时色相缓慢过渡。',
    tags: ['彩虹', '呼吸'],
  },
  {
    id: 28,
    vialName: 'HUE_WAVE',
    name: 'Key Wave (Hue Wave)',
    zh: '彩虹按键波浪',
    group: 'wave',
    rainbow: true,
    preview: 'rainbow-keywave',
    description: '彩虹色相波沿键盘扫过。',
    tags: ['彩虹', '波浪'],
  },
  {
    id: 30,
    vialName: 'DIGITAL_RAIN',
    name: 'Rain (Digital Rain)',
    zh: '数字雨',
    group: 'ambient',
    rainbow: false,
    preview: 'rain',
    description: '单色数字雨下落的视觉效果。',
    tags: ['单色', '雨滴'],
  },
  {
    id: 31,
    vialName: 'SOLID_REACTIVE_SIMPLE',
    name: 'Reactive (Simple)',
    zh: '单色按键触发',
    group: 'reactive',
    rainbow: false,
    preview: 'reactive',
    description: '按下按键时以所选颜色点亮，随后渐隐。',
    tags: ['按键触发', '单色'],
  },
  {
    id: 32,
    vialName: 'SOLID_REACTIVE',
    name: 'Reactive (Rainbow)',
    zh: '彩虹按键触发',
    group: 'reactive',
    rainbow: true,
    preview: 'rainbow-reactive',
    description: '按下按键时以彩虹色点亮，随后渐隐。',
    tags: ['按键触发', '彩虹'],
  },
  {
    id: 39,
    vialName: 'SPLASH',
    name: 'Ripple (Splash, Rainbow)',
    zh: '彩虹涟漪',
    group: 'ripple',
    rainbow: true,
    preview: 'rainbow-ripple',
    description: '彩虹色涟漪从触发点扩散。',
    tags: ['彩虹', '涟漪'],
  },
  {
    id: 40,
    vialName: 'MULTISPLASH',
    name: 'Lake (Multisplash, Rainbow)',
    zh: '彩虹多重涟漪',
    group: 'ripple',
    rainbow: true,
    preview: 'rainbow-lake',
    description: '多组彩虹涟漪叠加扩散。',
    tags: ['彩虹', '涟漪'],
  },
  {
    id: 41,
    vialName: 'SOLID_SPLASH',
    name: 'Ripple (Solid Splash)',
    zh: '单色涟漪脉冲',
    group: 'ripple',
    rainbow: false,
    preview: 'ripple',
    description: '单色连续同心脉冲；并非按键触发版本。',
    tags: ['涟漪', '单色'],
  },
  {
    id: 42,
    vialName: 'SOLID_MULTISPLASH',
    name: 'Lake (Solid Multisplash)',
    zh: '按键触发涟漪 · 天蓝',
    group: 'ripple',
    rainbow: false,
    preview: 'lake',
    description:
      '按键触发的多重涟漪（Lake）。这是移植固件上用户选定并确认效果的天蓝色涟漪；颜色由色相/饱和度决定。',
    tags: ['按键触发', '涟漪', '当前设备效果'],
    featured: true,
  },
  {
    id: 43,
    vialName: 'PIXEL_RAIN',
    name: 'Twinkle (Pixel Rain)',
    zh: '像素雨',
    group: 'ambient',
    rainbow: false,
    preview: 'twinkle',
    description: '单色像素光点如雨般闪烁。',
    tags: ['单色', '闪烁'],
  },
  {
    id: 44,
    vialName: 'PIXEL_FRACTAL',
    name: 'Snake (Pixel Fractal)',
    zh: '像素蛇形',
    group: 'ambient',
    rainbow: false,
    preview: 'snake',
    description: '单色像素蛇形光带游走。',
    tags: ['单色', '动效'],
  },
  {
    id: 100,
    vialName: 'VENDOR_KNIGHT',
    name: 'Knight Rider',
    zh: '骑士扫光',
    group: 'wave',
    rainbow: false,
    preview: 'knight',
    description: '亮条在整块键盘从左到右往返扫过，带短拖尾；颜色由色相/饱和度决定。',
    tags: ['单色', '往返扫光'],
  },
  {
    id: 101,
    vialName: 'VENDOR_KNIGHT_RAINBOW',
    name: 'Knight Rider (Rainbow)',
    zh: '彩虹骑士',
    group: 'wave',
    rainbow: true,
    preview: 'rainbow-knight',
    description: '亮条往返扫光，颜色随时间流转为彩虹。',
    tags: ['彩虹', '往返扫光'],
  },
  {
    id: 102,
    vialName: 'VENDOR_METEOR',
    name: 'Meteor',
    zh: '流星',
    group: 'ambient',
    rainbow: false,
    preview: 'meteor',
    description: '流星从一侧飞向另一侧，后方留下逐渐衰减的尾迹；颜色可调。',
    tags: ['单色', '流星'],
  },
  {
    id: 103,
    vialName: 'VENDOR_METEOR_RAINBOW',
    name: 'Meteor (Rainbow)',
    zh: '彩虹流星',
    group: 'ambient',
    rainbow: true,
    preview: 'rainbow-meteor',
    description: '彩虹流星横向飞过，尾迹逐级变暗。',
    tags: ['彩虹', '流星'],
  },
  {
    id: 104,
    vialName: 'VENDOR_PRESS_HOLD',
    name: 'Press Hold',
    zh: '按住常亮',
    group: 'reactive',
    rainbow: false,
    preview: 'press',
    description: '按下某个键时该键亮起，松开立即熄灭；其余键保持熄灭。颜色由色相/饱和度决定。',
    tags: ['按键联动', '按住', '单色'],
  },
  {
    id: 105,
    vialName: 'VENDOR_PRESS_HOLD_RAINBOW',
    name: 'Press Hold (Rainbow)',
    zh: '彩虹按住常亮',
    group: 'reactive',
    rainbow: true,
    preview: 'rainbow-press',
    description: '按下键亮起、松开熄灭；按下时的颜色由彩虹色轮决定。',
    tags: ['按键联动', '按住', '彩虹'],
  },
];

export const EFFECT_BY_ID: Record<number, LightingEffect> = Object.fromEntries(
  LIGHTING_EFFECTS.map((e) => [e.id, e]),
);

export function effectById(id: number): LightingEffect {
  return (
    EFFECT_BY_ID[id] ?? {
      id,
      vialName: `UNKNOWN_${id}`,
      name: `Effect ${id}`,
      zh: `未知灯效 #${id}`,
      group: 'ambient',
      rainbow: false,
      preview: 'solid',
      description: '固件上报了此灯效 id，但当前界面没有内置它的名称和预览。',
      tags: ['未知'],
    }
  );
}

export const EFFECT_FILTERS: Array<{ id: string; label: string; match: (e: LightingEffect) => boolean }> = [
  { id: 'all', label: '全部', match: () => true },
  { id: 'solid', label: '单色', match: (e) => !e.rainbow && e.group === 'solid' },
  { id: 'rainbow', label: '彩虹', match: (e) => e.rainbow },
  { id: 'wave', label: '波浪', match: (e) => e.group === 'wave' },
  { id: 'ripple', label: '涟漪', match: (e) => e.group === 'ripple' },
  { id: 'reactive', label: '按键触发', match: (e) => e.group === 'reactive' },
  { id: 'ambient', label: '氛围', match: (e) => e.group === 'ambient' },
];

/** Seed lighting state: reproduces the user's current effect 42 and probe values. */
export const DEFAULT_LIGHTING: LightingMode = {
  id: 42,
  speed: 127,
  hue: 135,
  sat: 150,
  value: 205,
};

export const SKY_BLUE_LIGHTING: LightingMode = {
  id: 42,
  speed: 127,
  hue: 135,
  sat: 150,
  value: 205,
};

export const DEFAULT_LIGHTING_INFO: LightingInfo = { version: 1, flags: 0, maxBrightness: 255 };

export function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(Number.isFinite(n) ? n : 0)));
}

/** Hue (0..255) + saturation (0..255) at full value -> #rrggbb, HSV wheel. */
export function hsv255ToRgb(h: number, s: number, v: number): [number, number, number] {
  const hf = (h / 255) * 6;
  const sf = s / 255;
  const vf = v / 255;
  const i = Math.floor(hf) % 6;
  const f = hf - Math.floor(hf);
  const p = vf * (1 - sf);
  const q = vf * (1 - f * sf);
  const t = vf * (1 - (1 - f) * sf);
  const pick: Record<number, [number, number, number]> = {
    0: [vf, t, p],
    1: [q, vf, p],
    2: [p, vf, t],
    3: [p, q, vf],
    4: [t, p, vf],
    5: [vf, p, q],
  };
  return pick[i].map((c) => Math.round(c * 255)) as [number, number, number];
}

export function rgbToHex([r, g, b]: [number, number, number]): string {
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

export function hsv255ToHex(h: number, s: number, v = 255): string {
  return rgbToHex(hsv255ToRgb(h, s, v));
}

export function effectColor(effect: LightingEffect, mode: LightingMode): string {
  if (effect.rainbow) return hsv255ToHex((mode.hue + 0) % 256, 235, 255);
  return hsv255ToHex(mode.hue, mode.sat, 255);
}
