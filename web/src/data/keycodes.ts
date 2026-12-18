import { CUSTOM_KEYCODES, customByCode } from './custom';

/** QMK basic keycodes used by the G75 V2 default layout. */
export const KC = {
  NO: 0x0000,
  TRNS: 0x0001,
  A: 0x0004,
  B: 0x0005,
  C: 0x0006,
  D: 0x0007,
  E: 0x0008,
  F: 0x0009,
  G: 0x000a,
  H: 0x000b,
  I: 0x000c,
  J: 0x000d,
  K: 0x000e,
  L: 0x000f,
  M: 0x0010,
  N: 0x0011,
  O: 0x0012,
  P: 0x0013,
  Q: 0x0014,
  R: 0x0015,
  S: 0x0016,
  T: 0x0017,
  U: 0x0018,
  V: 0x0019,
  W: 0x001a,
  X: 0x001b,
  Y: 0x001c,
  Z: 0x001d,
  N1: 0x001e,
  N2: 0x001f,
  N3: 0x0020,
  N4: 0x0021,
  N5: 0x0022,
  N6: 0x0023,
  N7: 0x0024,
  N8: 0x0025,
  N9: 0x0026,
  N0: 0x0027,
  ENT: 0x0028,
  ESC: 0x0029,
  BSPC: 0x002a,
  TAB: 0x002b,
  SPC: 0x002c,
  MINS: 0x002d,
  EQL: 0x002e,
  LBRC: 0x002f,
  RBRC: 0x0030,
  BSLS: 0x0031,
  SCLN: 0x0033,
  QUOT: 0x0034,
  GRV: 0x0035,
  COMM: 0x0036,
  DOT: 0x0037,
  SLSH: 0x0038,
  CAPS: 0x0039,
  F1: 0x003a,
  F2: 0x003b,
  F3: 0x003c,
  F4: 0x003d,
  F5: 0x003e,
  F6: 0x003f,
  F7: 0x0040,
  F8: 0x0041,
  F9: 0x0042,
  F10: 0x0043,
  F11: 0x0044,
  F12: 0x0045,
  PSCR: 0x0046,
  SCRL: 0x0047,
  PAUS: 0x0048,
  INS: 0x0049,
  HOME: 0x004a,
  PGUP: 0x004b,
  DEL: 0x004c,
  END: 0x004d,
  PGDN: 0x004e,
  RGHT: 0x004f,
  LEFT: 0x0050,
  DOWN: 0x0051,
  UP: 0x0052,
  MUTE: 0x00a8,
  VOLU: 0x00a9,
  VOLD: 0x00aa,
  MNXT: 0x00ab,
  MPRV: 0x00ac,
  MSTP: 0x00ad,
  MPLY: 0x00ae,
  BRIU: 0x00bd,
  BRID: 0x00be,
  LCTL: 0x00e0,
  LSFT: 0x00e1,
  LALT: 0x00e2,
  LGUI: 0x00e3,
  RCTL: 0x00e4,
  RSFT: 0x00e5,
  RALT: 0x00e6,
  RGUI: 0x00e7,
} as const;

export type KeyCategory = 'basic' | 'nav' | 'modifier' | 'media' | 'layer' | 'custom' | 'special';

export interface KeycodeInfo {
  /** 16-bit VIA/QMK keycode. */
  code: number;
  /** Human readable Chinese/English name. */
  name: string;
  /** Very short label that fits on a keycap. */
  label: string;
  category: KeyCategory;
  /** QMK symbol, when there is one. */
  qmk?: string;
  description?: string;
  /** Extra search terms (e.g. the firmware custom-keycode name FX_NEXT). */
  keywords?: string;
}

export const CATEGORY_LABELS: Record<KeyCategory, string> = {
  basic: '基础',
  nav: '导航',
  modifier: '修饰',
  media: '媒体',
  layer: '图层',
  custom: 'G75 自定义',
  special: '特殊',
};

function mk(
  code: number,
  qmk: string,
  name: string,
  label: string,
  category: KeyCategory,
  description?: string,
): KeycodeInfo {
  return { code, qmk, name, label, category, description };
}

const BASIC: KeycodeInfo[] = [
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((c, i) =>
    mk(KC.A + i, `KC_${c}`, `字母 ${c}`, c, 'basic' as const),
  ),
  ...'1234567890'.split('').map((c, i) =>
    mk(KC.N1 + i, `KC_${c}`, `数字 ${c}`, c, 'basic' as const),
  ),
  mk(KC.MINS, 'KC_MINS', '减号 / 下划线', '-', 'basic'),
  mk(KC.EQL, 'KC_EQL', '等号 / 加号', '=', 'basic'),
  mk(KC.LBRC, 'KC_LBRC', '左方括号', '[', 'basic'),
  mk(KC.RBRC, 'KC_RBRC', '右方括号', ']', 'basic'),
  mk(KC.BSLS, 'KC_BSLS', '反斜杠 / 竖线', '\\', 'basic'),
  mk(KC.SCLN, 'KC_SCLN', '分号 / 冒号', ';', 'basic'),
  mk(KC.QUOT, 'KC_QUOT', '引号', "'", 'basic'),
  mk(KC.GRV, 'KC_GRV', '反引号 / 波浪号', '`', 'basic'),
  mk(KC.COMM, 'KC_COMM', '逗号 / 小于号', ',', 'basic'),
  mk(KC.DOT, 'KC_DOT', '句号 / 大于号', '.', 'basic'),
  mk(KC.SLSH, 'KC_SLSH', '斜杠 / 问号', '/', 'basic'),
  ...Array.from({ length: 12 }, (_, i) =>
    mk(KC.F1 + i, `KC_F${i + 1}`, `功能键 F${i + 1}`, `F${i + 1}`, 'basic' as const),
  ),
];

const NAV: KeycodeInfo[] = [
  mk(KC.ESC, 'KC_ESC', 'Esc 取消', 'Esc', 'nav'),
  mk(KC.TAB, 'KC_TAB', 'Tab 制表', 'Tab', 'nav'),
  mk(KC.CAPS, 'KC_CAPS', 'Caps Lock 大写锁定', 'Caps', 'nav'),
  mk(KC.ENT, 'KC_ENT', 'Enter 回车', 'Enter', 'nav'),
  mk(KC.BSPC, 'KC_BSPC', 'Backspace 退格', 'Bksp', 'nav'),
  mk(KC.SPC, 'KC_SPC', '空格', 'Space', 'nav'),
  mk(KC.DEL, 'KC_DEL', 'Delete 删除', 'Del', 'nav'),
  mk(KC.INS, 'KC_INS', 'Insert 插入', 'Ins', 'nav'),
  mk(KC.HOME, 'KC_HOME', 'Home 行首', 'Home', 'nav'),
  mk(KC.END, 'KC_END', 'End 行尾', 'End', 'nav'),
  mk(KC.PGUP, 'KC_PGUP', 'Page Up 上翻页', 'PgUp', 'nav'),
  mk(KC.PGDN, 'KC_PGDN', 'Page Down 下翻页', 'PgDn', 'nav'),
  mk(KC.UP, 'KC_UP', '方向键 上', '↑', 'nav'),
  mk(KC.DOWN, 'KC_DOWN', '方向键 下', '↓', 'nav'),
  mk(KC.LEFT, 'KC_LEFT', '方向键 左', '←', 'nav'),
  mk(KC.RGHT, 'KC_RGHT', '方向键 右', '→', 'nav'),
  mk(KC.PSCR, 'KC_PSCR', 'Print Screen 截屏', 'PrtSc', 'nav'),
  mk(KC.SCRL, 'KC_SCRL', 'Scroll Lock 滚动锁定', 'ScrLk', 'nav'),
  mk(KC.PAUS, 'KC_PAUS', 'Pause 暂停', 'Pause', 'nav'),
];

const MODIFIERS: KeycodeInfo[] = [
  mk(KC.LCTL, 'KC_LCTL', '左 Ctrl', 'LCtrl', 'modifier'),
  mk(KC.LSFT, 'KC_LSFT', '左 Shift', 'LShift', 'modifier'),
  mk(KC.LALT, 'KC_LALT', '左 Alt', 'LAlt', 'modifier'),
  mk(KC.LGUI, 'KC_LGUI', '左 Win / Command', 'LWin', 'modifier'),
  mk(KC.RCTL, 'KC_RCTL', '右 Ctrl', 'RCtrl', 'modifier'),
  mk(KC.RSFT, 'KC_RSFT', '右 Shift', 'RShift', 'modifier'),
  mk(KC.RALT, 'KC_RALT', '右 Alt', 'RAlt', 'modifier'),
  mk(KC.RGUI, 'KC_RGUI', '右 Win / Command', 'RWin', 'modifier'),
];

const MEDIA: KeycodeInfo[] = [
  mk(KC.MUTE, 'KC_MUTE', '静音', 'Mute', 'media'),
  mk(KC.VOLD, 'KC_VOLD', '音量 −', 'Vol-', 'media'),
  mk(KC.VOLU, 'KC_VOLU', '音量 +', 'Vol+', 'media'),
  mk(KC.MPRV, 'KC_MPRV', '上一曲', 'Prev', 'media'),
  mk(KC.MPLY, 'KC_MPLY', '播放 / 暂停', 'Play', 'media'),
  mk(KC.MNXT, 'KC_MNXT', '下一曲', 'Next', 'media'),
  mk(KC.MSTP, 'KC_MSTP', '停止播放', 'Stop', 'media'),
  mk(KC.BRIU, 'KC_BRIU', '屏幕亮度 +', 'Bri+', 'media'),
  mk(KC.BRID, 'KC_BRID', '屏幕亮度 −', 'Bri-', 'media'),
  mk(0x00a5, 'KC_SYSTEM_POWER', '系统关机', 'Power', 'media'),
  mk(0x00a6, 'KC_SYSTEM_SLEEP', '系统睡眠', 'Sleep', 'media'),
  mk(0x00a7, 'KC_SYSTEM_WAKE', '系统唤醒', 'Wake', 'media'),
  mk(0x00b2, 'KC_CALCULATOR', '计算器', 'Calc', 'media'),
  mk(0x00b3, 'KC_MY_COMPUTER', '我的电脑', 'PC', 'media'),
  mk(0x00b4, 'KC_WWW_SEARCH', '浏览器搜索', 'Search', 'media'),
  mk(0x00b5, 'KC_WWW_HOME', '浏览器主页', 'Home', 'media'),
  mk(0x00b6, 'KC_WWW_BACK', '浏览器后退', 'Back', 'media'),
  mk(0x00b7, 'KC_WWW_FORWARD', '浏览器前进', 'Fwd', 'media'),
];

export const QK_MOMENTARY = 0x5220;
export const QK_TO = 0x5200;
export const QK_TOGGLE_LAYER = 0x5260;

const LAYERS: KeycodeInfo[] = [
  mk(QK_MOMENTARY | 1, 'MO(1)', '按住切到 Fn 层', 'MO1', 'layer'),
  mk(QK_MOMENTARY | 2, 'MO(2)', '按住切到 Layer 2', 'MO2', 'layer'),
  mk(QK_MOMENTARY | 3, 'MO(3)', '按住切到 Layer 3', 'MO3', 'layer'),
  mk(QK_TOGGLE_LAYER | 1, 'TG(1)', '切换 Fn 层开关', 'TG1', 'layer'),
  mk(QK_TOGGLE_LAYER | 2, 'TG(2)', '切换 Layer 2 开关', 'TG2', 'layer'),
  mk(QK_TOGGLE_LAYER | 3, 'TG(3)', '切换 Layer 3 开关', 'TG3', 'layer'),
  mk(QK_TO | 0, 'TO(0)', '切换到基础层', 'TO0', 'layer'),
  mk(QK_TO | 1, 'TO(1)', '切换到 Fn 层', 'TO1', 'layer'),
  mk(QK_TO | 2, 'TO(2)', '切换到 Layer 2', 'TO2', 'layer'),
  mk(QK_TO | 3, 'TO(3)', '切换到 Layer 3', 'TO3', 'layer'),
];

const SPECIAL: KeycodeInfo[] = [
  mk(KC.NO, 'KC_NO', '无（不输出）', '×', 'special', '按下不产生任何按键。'),
  mk(KC.TRNS, 'KC_TRNS', '透明（沿用下层）', '▽', 'special', '本层不覆盖，查找下一层同位置键码。'),
];

const CUSTOM: KeycodeInfo[] = CUSTOM_KEYCODES.map((c) => ({
  code: c.code,
  qmk: `QK_KB_${c.index}`,
  name: `${c.zh} · ${c.title}`,
  label: c.label,
  category: 'custom' as const,
  description: c.title,
  keywords: `${c.name} ${c.title}`,
}));

export const KEYCODE_CATALOG: KeycodeInfo[] = [
  ...BASIC,
  ...NAV,
  ...MODIFIERS,
  ...MEDIA,
  ...LAYERS,
  ...CUSTOM,
  ...SPECIAL,
];

const BY_CODE = new Map<number, KeycodeInfo>();
for (const k of KEYCODE_CATALOG) {
  if (!BY_CODE.has(k.code)) BY_CODE.set(k.code, k);
}

export const PICKER_CATEGORIES: KeyCategory[] = [
  'basic',
  'nav',
  'modifier',
  'media',
  'layer',
  'custom',
  'special',
];

export function keycodeInfo(code: number): KeycodeInfo {
  const known = BY_CODE.get(code);
  if (known) return known;
  const custom = customByCode(code);
  if (custom) {
    return {
      code,
      name: custom.zh,
      label: custom.label,
      category: 'custom',
      description: custom.title,
    };
  }
  const hex = `0x${code.toString(16).toUpperCase().padStart(4, '0')}`;
  if ((code & 0xffe0) === QK_MOMENTARY) {
    return mk(code, `MO(${code & 0x1f})`, `按住切到 Layer ${code & 0x1f}`, `MO${code & 0x1f}`, 'layer');
  }
  if ((code & 0xffe0) === QK_TO) {
    return mk(code, `TO(${code & 0x1f})`, `切换到 Layer ${code & 0x1f}`, `TO${code & 0x1f}`, 'layer');
  }
  if ((code & 0xffe0) === QK_TOGGLE_LAYER) {
    return mk(code, `TG(${code & 0x1f})`, `切换 Layer ${code & 0x1f}`, `TG${code & 0x1f}`, 'layer');
  }
  return {
    code,
    name: `未知键码 ${hex}`,
    label: hex.slice(2),
    category: 'special',
    description: '当前界面没有内置此键码的名称；原样写入设备。',
  };
}

export function hex4(code: number): string {
  return `0x${code.toString(16).toUpperCase().padStart(4, '0')}`;
}

/** Browser KeyboardEvent.code -> physical G75 key id (row-col). */
export const EVENT_CODE_TO_KEY: Record<string, string> = {
  Escape: '0-0',
  F1: '0-1',
  F2: '0-2',
  F3: '0-3',
  F4: '0-4',
  F5: '0-5',
  F6: '0-6',
  F7: '0-7',
  F8: '0-8',
  F9: '0-9',
  F10: '0-10',
  F11: '0-11',
  F12: '0-12',
  Delete: '0-13',
  Home: '0-15',
  Backquote: '1-0',
  Digit1: '1-1',
  Digit2: '1-2',
  Digit3: '1-3',
  Digit4: '1-4',
  Digit5: '1-5',
  Digit6: '1-6',
  Digit7: '1-7',
  Digit8: '1-8',
  Digit9: '1-9',
  Digit0: '1-10',
  Minus: '1-11',
  Equal: '1-12',
  Backspace: '1-13',
  End: '1-15',
  Tab: '2-0',
  KeyQ: '2-1',
  KeyW: '2-2',
  KeyE: '2-3',
  KeyR: '2-4',
  KeyT: '2-5',
  KeyY: '2-6',
  KeyU: '2-7',
  KeyI: '2-8',
  KeyO: '2-9',
  KeyP: '2-10',
  BracketLeft: '2-11',
  BracketRight: '2-12',
  Backslash: '2-13',
  PageUp: '2-15',
  CapsLock: '3-0',
  KeyA: '3-1',
  KeyS: '3-2',
  KeyD: '3-3',
  KeyF: '3-4',
  KeyG: '3-5',
  KeyH: '3-6',
  KeyJ: '3-7',
  KeyK: '3-8',
  KeyL: '3-9',
  Semicolon: '3-10',
  Quote: '3-11',
  Enter: '3-13',
  PageDown: '3-15',
  ShiftLeft: '4-0',
  KeyZ: '4-1',
  KeyX: '4-2',
  KeyC: '4-3',
  KeyV: '4-4',
  KeyB: '4-5',
  KeyN: '4-6',
  KeyM: '4-7',
  Comma: '4-8',
  Period: '4-9',
  Slash: '4-10',
  ShiftRight: '4-13',
  ArrowUp: '4-14',
  ControlLeft: '5-0',
  MetaLeft: '5-1',
  AltLeft: '5-2',
  Space: '5-5',
  AltRight: '5-9',
  ArrowLeft: '5-13',
  ArrowDown: '5-14',
  ArrowRight: '5-15',
};

const CODE_TO_KEYCODE: Record<string, number> = {
  Escape: KC.ESC,
  Tab: KC.TAB,
  CapsLock: KC.CAPS,
  Enter: KC.ENT,
  Backspace: KC.BSPC,
  Space: KC.SPC,
  Minus: KC.MINS,
  Equal: KC.EQL,
  BracketLeft: KC.LBRC,
  BracketRight: KC.RBRC,
  Backslash: KC.BSLS,
  Semicolon: KC.SCLN,
  Quote: KC.QUOT,
  Backquote: KC.GRV,
  Comma: KC.COMM,
  Period: KC.DOT,
  Slash: KC.SLSH,
  Delete: KC.DEL,
  Insert: KC.INS,
  Home: KC.HOME,
  End: KC.END,
  PageUp: KC.PGUP,
  PageDown: KC.PGDN,
  ArrowUp: KC.UP,
  ArrowDown: KC.DOWN,
  ArrowLeft: KC.LEFT,
  ArrowRight: KC.RGHT,
  PrintScreen: KC.PSCR,
  ScrollLock: KC.SCRL,
  Pause: KC.PAUS,
  ShiftLeft: KC.LSFT,
  ShiftRight: KC.RSFT,
  ControlLeft: KC.LCTL,
  ControlRight: KC.RCTL,
  AltLeft: KC.LALT,
  AltRight: KC.RALT,
  MetaLeft: KC.LGUI,
  MetaRight: KC.RGUI,
  ContextMenu: 0x0065,
};
for (let i = 0; i < 26; i++) CODE_TO_KEYCODE[`Key${String.fromCharCode(65 + i)}`] = KC.A + i;
for (let i = 1; i <= 9; i++) CODE_TO_KEYCODE[`Digit${i}`] = KC.N1 + (i - 1);
CODE_TO_KEYCODE.Digit0 = KC.N0;
for (let i = 1; i <= 12; i++) CODE_TO_KEYCODE[`F${i}`] = KC.F1 + (i - 1);

/**
 * Map a browser KeyboardEvent to a VIA keycode. Only single keys and standalone
 * modifiers are captured; modifiers held with another key are ignored so the
 * user does not accidentally bind a chord as a basic keycode.
 */
export function keycodeFromEvent(e: {
  code: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}): number | null {
  const modifierOnly = /^(Shift|Control|Alt|Meta)(Left|Right)$/.test(e.code);
  if (!modifierOnly && (e.ctrlKey || e.altKey || e.metaKey)) return null;
  return CODE_TO_KEYCODE[e.code] ?? null;
}
