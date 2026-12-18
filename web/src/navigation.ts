import {
  CircleDot,
  Gauge,
  Keyboard,
  Lightbulb,
  ListMusic,
  Settings2,
  type LucideIcon,
} from 'lucide-react';

export type PageId = 'keymap' | 'lighting' | 'side' | 'macros' | 'performance' | 'settings';

export interface NavItem {
  id: PageId;
  label: string;
  description: string;
  icon: LucideIcon;
  section: '设备' | '工具';
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'keymap', label: '键盘映射', description: '4 层动态键位，81 键 + 滚轮按压', icon: Keyboard, section: '设备' },
  { id: 'lighting', label: '灯光', description: 'VialRGB 灯效、亮度、速度与颜色', icon: Lightbulb, section: '设备' },
  { id: 'side', label: '侧灯', description: '旋钮侧灯实验模式与 Fn 快捷键', icon: CircleDot, section: '设备' },
  { id: 'macros', label: '宏', description: '本地宏工作台（原型）', icon: ListMusic, section: '工具' },
  { id: 'performance', label: '性能与诊断', description: '协议握手、旋钮映射、按键事件测试', icon: Gauge, section: '工具' },
  { id: 'settings', label: '设置与状态', description: '连接模式、Fn 快捷键与数据管理', icon: Settings2, section: '工具' },
];

export const NAV_SECTIONS: Array<'设备' | '工具'> = ['设备', '工具'];

export const PAGE_IDS = NAV_ITEMS.map((i) => i.id);

export function navItem(id: PageId): NavItem {
  return NAV_ITEMS.find((i) => i.id === id) ?? NAV_ITEMS[0];
}
