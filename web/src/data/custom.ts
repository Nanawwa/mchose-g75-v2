/**
 * G75 V2 Vial custom keycodes.
 *
 * Order and titles come from the firmware's vial.json (32 entries, ids
 * 0x7E00..0x7E1F). `label` is the compact legend used on the keycap
 * visualisation; `zh` is the short Chinese name used in pickers and tables.
 */
export interface CustomKeycode {
  index: number;
  code: number;
  name: string;
  title: string;
  shortName: string;
  label: string;
  zh: string;
  group: 'lighting' | 'wireless' | 'system' | 'indicator' | 'side';
}

const RAW: Array<[string, string, string, string, string, CustomKeycode['group']]> = [
  ['FX_NEXT', 'Next RGB Effect', 'FX+', '下一灯效', 'FX+', 'lighting'],
  ['FX_PREV', 'Previous RGB Effect', 'FX-', '上一灯效', 'FX-', 'lighting'],
  ['BRI_UP', 'RGB Brightness Up', 'BRI+', '主灯亮度 +', 'BRI+', 'lighting'],
  ['BRI_DN', 'RGB Brightness Down', 'BRI-', '主灯亮度 −', 'BRI-', 'lighting'],
  ['SPD_UP', 'RGB Speed Up', 'SPD+', '主灯速度 +', 'SPD+', 'lighting'],
  ['SPD_DN', 'RGB Speed Down', 'SPD-', '主灯速度 −', 'SPD-', 'lighting'],
  ['CLR_NEXT', 'Next RGB Color (0-6 Fixed, 7 Rainbow)', 'CLR+', '下一灯色 / 彩虹', 'CLR+', 'lighting'],
  ['DIR_TOG', 'Toggle RGB Scroll Direction', 'DIR', '切换灯效方向', 'DIR', 'lighting'],
  ['LNK_BT1', 'Bluetooth Slot 1 (Press Active Slot to Re-Pair)', 'BT 1', '蓝牙通道 1', 'BT1', 'wireless'],
  ['LNK_BT2', 'Bluetooth Slot 2 (Press Active Slot to Re-Pair)', 'BT 2', '蓝牙通道 2', 'BT2', 'wireless'],
  ['LNK_BT3', 'Bluetooth Slot 3 (Press Active Slot to Re-Pair)', 'BT 3', '蓝牙通道 3', 'BT3', 'wireless'],
  ['RF_PAIR', 'Restart 2.4GHz / Bluetooth Pairing', 'PAIR', '重启 2.4G / 蓝牙配对', 'PAIR', 'wireless'],
  ['RF_DIAG', 'Toggle Wireless Diagnostic Overlay (Keys 1-0)', 'DIAG', '无线诊断灯显', 'DIAG', 'wireless'],
  ['MACRO_TG', 'Toggle Auto-Typing Keep-Awake Macro', 'AUTO', '自动打字保持唤醒', 'AUTO', 'system'],
  ['BAT_SHOW', 'Show Battery Level Overlay (Keys 1-0)', 'BAT', '显示电量灯显', 'BAT', 'system'],
  ['WIN_LOCK', 'Toggle Windows Key Lock', 'WIN LK', '锁定 Win 键', 'WINLK', 'system'],
  ['WASD_SWAP', 'Toggle WASD / Arrow Keys Swap', 'WASD', 'WASD / 方向键互换', 'WASD', 'system'],
  ['OS_WIN', 'Switch to Windows Mode', 'WIN', 'Windows 模式', 'WIN', 'system'],
  ['OS_ANDROID', 'Switch to Android Mode', 'AND', 'Android 模式', 'AND', 'system'],
  ['OS_MAC', 'Switch to Mac Mode (Swap Alt/Gui)', 'MAC', 'macOS 模式', 'MAC', 'system'],
  ['OS_IOS', 'Switch to iOS Mode (Swap Alt/Gui)', 'IOS', 'iOS 模式', 'IOS', 'system'],
  ['FACTORY_RST', 'Factory Reset (Hold 2s)', 'RESET', '恢复出厂（长按 2 秒）', 'RESET', 'system'],
  ['IND_STATUS', 'Toggle the Esc/F1 status indicator', 'Ind Stat', '状态指示 LED', 'ISTAT', 'indicator'],
  ['IND_CAPS', 'Toggle the Caps Lock indicator', 'Ind Caps', 'Caps 指示 LED', 'ICAPS', 'indicator'],
  ['IND_CHARGE', 'Toggle the charging / low battery indicator', 'Ind Chg', '充电 / 低电指示', 'ICHG', 'indicator'],
  ['SIDE_MODE', 'Side Light Mode', 'Side Mode', '侧灯模式', 'SIDE', 'side'],
  ['SIDE_COLOR', 'Side Light Color', 'Side Color', '侧灯颜色', 'SCLR', 'side'],
  ['SIDE_BRI_UP', 'Side Light Brightness Up', 'Side Bright+', '侧灯亮度 +', 'SBRI+', 'side'],
  ['SIDE_BRI_DN', 'Side Light Brightness Down', 'Side Bright-', '侧灯亮度 −', 'SBRI-', 'side'],
  ['SIDE_SPD_UP', 'Side Light Speed Up', 'Side Speed+', '侧灯速度 +', 'SSPD+', 'side'],
  ['SIDE_SPD_DN', 'Side Light Speed Down', 'Side Speed-', '侧灯速度 −', 'SSPD-', 'side'],
  ['SIDE_TOG', 'Side Light On/Off', 'Side On/Off', '侧灯开关', 'STOG', 'side'],
];

export const CUSTOM_KEYCODE_BASE = 0x7e00;

export const CUSTOM_KEYCODES: CustomKeycode[] = RAW.map(([name, title, shortName, zh, label, group], index) => ({
  index,
  code: CUSTOM_KEYCODE_BASE + index,
  name,
  title,
  shortName: shortName.replace(/\n/g, ' '),
  label,
  zh,
  group,
}));

export const CUSTOM_BY_NAME: Record<string, CustomKeycode> = Object.fromEntries(
  CUSTOM_KEYCODES.map((c) => [c.name, c]),
);

export function customCode(name: string): number {
  const entry = CUSTOM_BY_NAME[name];
  if (!entry) throw new Error(`unknown custom keycode ${name}`);
  return entry.code;
}

export function customByCode(code: number): CustomKeycode | undefined {
  if (code < CUSTOM_KEYCODE_BASE || code >= CUSTOM_KEYCODE_BASE + CUSTOM_KEYCODES.length) return undefined;
  return CUSTOM_KEYCODES[code - CUSTOM_KEYCODE_BASE];
}
