import { CUSTOM_KEYCODES } from './custom';

/**
 * Default Fn-layer bindings transcribed from the G75 V2 firmware's
 * layouts/default/layout.c (layer 1) and the notes in port_g75v2/RGB_PORT.md,
 * SIDE_LIGHT_RESEARCH.md and WIRELESS_PORT.md.
 */
export type ShortcutCategory = '主灯' | '侧灯' | '无线与系统' | '媒体与导航';

export interface ShortcutEntry {
  keys: string[];
  label: string;
  code: string;
  matrix: string;
  category: ShortcutCategory;
  note?: string;
}

export const FN_SHORTCUTS: ShortcutEntry[] = [
  { keys: ['Fn', '\\'], label: '下一主灯效', code: 'FX_NEXT', matrix: '(2,13)', category: '主灯' },
  { keys: ['Fn', '='], label: '下一固定灯色（0-6 固定，7 彩虹）', code: 'CLR_NEXT', matrix: '(1,12)', category: '主灯' },
  { keys: ['Fn', '↑'], label: '主灯亮度 +', code: 'BRI_UP', matrix: '(4,14)', category: '主灯' },
  { keys: ['Fn', '↓'], label: '主灯亮度 −', code: 'BRI_DN', matrix: '(5,14)', category: '主灯' },
  { keys: ['Fn', '←'], label: '主灯速度 −', code: 'SPD_DN', matrix: '(5,13)', category: '主灯' },
  { keys: ['Fn', '→'], label: '主灯速度 +', code: 'SPD_UP', matrix: '(5,15)', category: '主灯' },

  { keys: ['Fn', 'Right Shift'], label: '切换侧灯模式', code: 'SIDE_MODE', matrix: '(4,13)', category: '侧灯', note: '实验性：从直通 0 开始循环' },
  { keys: ['Fn', '/'], label: '切换侧灯颜色', code: 'SIDE_COLOR', matrix: '(4,10)', category: '侧灯' },
  { keys: ['Fn', '.'], label: '侧灯亮度 +', code: 'SIDE_BRI_UP', matrix: '(4,9)', category: '侧灯' },
  { keys: ['Fn', ','], label: '侧灯亮度 −', code: 'SIDE_BRI_DN', matrix: '(4,8)', category: '侧灯' },

  { keys: ['Fn', '`'], label: '重启 2.4G / 蓝牙配对', code: 'RF_PAIR', matrix: '(1,0)', category: '无线与系统' },
  { keys: ['Fn', '1'], label: '选择蓝牙通道 1', code: 'LNK_BT1', matrix: '(1,1)', category: '无线与系统', note: '对当前通道再按一次重新配对' },
  { keys: ['Fn', '2'], label: '选择蓝牙通道 2', code: 'LNK_BT2', matrix: '(1,2)', category: '无线与系统', note: '对当前通道再按一次重新配对' },
  { keys: ['Fn', '3'], label: '选择蓝牙通道 3', code: 'LNK_BT3', matrix: '(1,3)', category: '无线与系统', note: '对当前通道再按一次重新配对' },
  { keys: ['Fn', 'A'], label: '切换到 Windows 模式', code: 'OS_WIN', matrix: '(3,1)', category: '无线与系统' },
  { keys: ['Fn', 'S'], label: '切换到 macOS 模式（交换 Alt / Gui）', code: 'OS_MAC', matrix: '(3,2)', category: '无线与系统' },
  { keys: ['Fn', 'B'], label: '电量灯显（按键 1-0）', code: 'BAT_SHOW', matrix: '(4,5)', category: '无线与系统' },
  { keys: ['Fn', '左 Win'], label: '锁定 / 解锁 Win 键', code: 'WIN_LOCK', matrix: '(5,1)', category: '无线与系统' },
  { keys: ['Fn', 'Esc'], label: '恢复出厂设置（长按约 2 秒）', code: 'FACTORY_RST', matrix: '(0,0)', category: '无线与系统' },

  { keys: ['Fn', 'F1'], label: '屏幕亮度 −', code: 'KC_BRID', matrix: '(0,1)', category: '媒体与导航' },
  { keys: ['Fn', 'F2'], label: '屏幕亮度 +', code: 'KC_BRIU', matrix: '(0,2)', category: '媒体与导航' },
  { keys: ['Fn', 'F7'], label: '上一曲', code: 'KC_MPRV', matrix: '(0,7)', category: '媒体与导航' },
  { keys: ['Fn', 'F8'], label: '播放 / 暂停', code: 'KC_MPLY', matrix: '(0,8)', category: '媒体与导航' },
  { keys: ['Fn', 'F9'], label: '下一曲', code: 'KC_MNXT', matrix: '(0,9)', category: '媒体与导航' },
  { keys: ['Fn', 'F10'], label: '静音', code: 'KC_MUTE', matrix: '(0,10)', category: '媒体与导航' },
  { keys: ['Fn', 'F11'], label: '音量 −', code: 'KC_VOLD', matrix: '(0,11)', category: '媒体与导航' },
  { keys: ['Fn', 'F12'], label: '音量 +', code: 'KC_VOLU', matrix: '(0,12)', category: '媒体与导航' },
  { keys: ['Fn', 'Del'], label: 'Insert', code: 'KC_INS', matrix: '(0,13)', category: '媒体与导航' },
  { keys: ['Fn', 'Home'], label: 'Print Screen', code: 'KC_PSCR', matrix: '(0,15)', category: '媒体与导航' },
  { keys: ['Fn', 'End'], label: 'Scroll Lock', code: 'KC_SCRL', matrix: '(1,15)', category: '媒体与导航' },
  { keys: ['Fn', 'PgUp'], label: 'Pause', code: 'KC_PAUS', matrix: '(2,15)', category: '媒体与导航' },
];

const BOUND = new Set(FN_SHORTCUTS.map((s) => s.code));

/** Custom keycodes compiled into the firmware but not assigned in the default Fn layer. */
export const UNBOUND_CUSTOM_KEYCODES = CUSTOM_KEYCODES.filter((c) => !BOUND.has(c.name));

export const SHORTCUT_CATEGORIES: ShortcutCategory[] = ['主灯', '侧灯', '无线与系统', '媒体与导航'];
