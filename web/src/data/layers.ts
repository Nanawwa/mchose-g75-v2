import { customCode } from './custom';
import { KC, QK_MOMENTARY } from './keycodes';
import { KEY_POSITIONS, keyId } from './layout';

const T = KC.TRNS;
const N = KC.NO;
const cc = customCode;
const MO1 = QK_MOMENTARY | 1;

/**
 * Default 6x16 dynamic keymaps, transcribed from the G75 V2 SMK firmware
 * source at refs/aula-f75-vial-full/aula-f75-vial-main/src/keyboards/g75v2-rgb/
 * layouts/default/layout.c. Matrix (4,15) is the scroll-wheel press.
 */
export const DEFAULT_MATRICES: number[][][] = [
  // Layer 0 - Base
  [
    [KC.ESC, KC.F1, KC.F2, KC.F3, KC.F4, KC.F5, KC.F6, KC.F7, KC.F8, KC.F9, KC.F10, KC.F11, KC.F12, KC.DEL, N, KC.HOME],
    [KC.GRV, KC.N1, KC.N2, KC.N3, KC.N4, KC.N5, KC.N6, KC.N7, KC.N8, KC.N9, KC.N0, KC.MINS, KC.EQL, KC.BSPC, N, KC.END],
    [KC.TAB, KC.Q, KC.W, KC.E, KC.R, KC.T, KC.Y, KC.U, KC.I, KC.O, KC.P, KC.LBRC, KC.RBRC, KC.BSLS, N, KC.PGUP],
    [KC.CAPS, KC.A, KC.S, KC.D, KC.F, KC.G, KC.H, KC.J, KC.K, KC.L, KC.SCLN, KC.QUOT, N, KC.ENT, N, KC.PGDN],
    [KC.LSFT, KC.Z, KC.X, KC.C, KC.V, KC.B, KC.N, KC.M, KC.COMM, KC.DOT, KC.SLSH, N, N, KC.RSFT, KC.UP, KC.MUTE],
    [KC.LCTL, KC.LGUI, KC.LALT, N, N, KC.SPC, N, N, MO1, KC.RALT, N, N, N, KC.LEFT, KC.DOWN, KC.RGHT],
  ],
  // Layer 1 - Fn
  [
    [cc('FACTORY_RST'), KC.BRID, KC.BRIU, T, T, T, T, KC.MPRV, KC.MPLY, KC.MNXT, KC.MUTE, KC.VOLD, KC.VOLU, KC.INS, N, KC.PSCR],
    [cc('RF_PAIR'), cc('LNK_BT1'), cc('LNK_BT2'), cc('LNK_BT3'), T, T, T, T, T, T, T, T, cc('CLR_NEXT'), T, N, KC.SCRL],
    [T, T, T, T, T, T, T, T, T, T, T, T, T, cc('FX_NEXT'), N, KC.PAUS],
    [T, cc('OS_WIN'), cc('OS_MAC'), T, T, T, T, T, T, T, T, T, N, T, N, T],
    [T, T, T, T, T, cc('BAT_SHOW'), T, T, cc('SIDE_BRI_DN'), cc('SIDE_BRI_UP'), cc('SIDE_COLOR'), N, N, cc('SIDE_MODE'), cc('BRI_UP'), N],
    [T, cc('WIN_LOCK'), T, N, N, T, N, N, T, T, N, N, N, cc('SPD_DN'), cc('BRI_DN'), cc('SPD_UP')],
  ],
  // Layer 2 - transparent
  [
    [T, T, T, T, T, T, T, T, T, T, T, T, T, T, N, T],
    [T, T, T, T, T, T, T, T, T, T, T, T, T, T, N, T],
    [T, T, T, T, T, T, T, T, T, T, T, T, T, T, N, T],
    [T, T, T, T, T, T, T, T, T, T, T, T, N, T, N, T],
    [T, T, T, T, T, T, T, T, T, T, T, N, N, T, T, N],
    [T, T, T, N, N, T, N, N, T, T, N, N, N, T, T, T],
  ],
  // Layer 3 - transparent
  [
    [T, T, T, T, T, T, T, T, T, T, T, T, T, T, N, T],
    [T, T, T, T, T, T, T, T, T, T, T, T, T, T, N, T],
    [T, T, T, T, T, T, T, T, T, T, T, T, T, T, N, T],
    [T, T, T, T, T, T, T, T, T, T, T, T, N, T, N, T],
    [T, T, T, T, T, T, T, T, T, T, T, N, N, T, T, N],
    [T, T, T, N, N, T, N, N, T, T, N, N, N, T, T, T],
  ],
];

for (const [layerIndex, matrix] of DEFAULT_MATRICES.entries()) {
  if (matrix.length !== 6) throw new Error(`default layer ${layerIndex}: expected 6 rows`);
  for (const [rowIndex, row] of matrix.entries()) {
    if (row.length !== 16) throw new Error(`default layer ${layerIndex} row ${rowIndex}: expected 16 cols`);
  }
}

export interface LayerMeta {
  id: number;
  name: string;
  tag: string;
  color: string;
  description: string;
}

export const LAYER_META: LayerMeta[] = [
  { id: 0, name: '基础层', tag: 'Base', color: '#2563eb', description: '日常输入层，默认键位取自固件 layout.c。' },
  { id: 1, name: 'Fn 层', tag: 'Fn', color: '#7c3aed', description: '按住 Fn（5,8）触发：主灯、侧灯、无线与系统快捷键。' },
  { id: 2, name: '自定义层 2', tag: 'L2', color: '#0d9488', description: '默认全透明，可自定义为第二功能层。' },
  { id: 3, name: '自定义层 3', tag: 'L3', color: '#d97706', description: '默认全透明，可自定义为第三功能层。' },
];

export type LayerMap = Record<string, number>;

export function emptyLayerMap(fill = KC.TRNS): LayerMap {
  const map: LayerMap = {};
  for (const pos of KEY_POSITIONS) map[pos.id] = fill;
  return map;
}

/** A layer map covering the 82 physical positions (81 keys + wheel press). */
export function matrixToLayerMap(matrix: number[][]): LayerMap {
  const map: LayerMap = {};
  for (const pos of KEY_POSITIONS) {
    map[pos.id] = matrix[pos.row]?.[pos.col] ?? KC.NO;
  }
  return map;
}

export const DEFAULT_LAYER_MAPS: LayerMap[] = DEFAULT_MATRICES.map(matrixToLayerMap);

export function defaultLayerMap(layer: number): LayerMap {
  const source = DEFAULT_LAYER_MAPS[layer] ?? emptyLayerMap();
  return { ...source };
}

/** Layer 0 defaults as a full map; every layer defaults to "no change". */
export function isDefaultLayer(layer: number, map: LayerMap | null | undefined): boolean {
  if (!map) return false;
  const def = defaultLayerMap(layer);
  return KEY_POSITIONS.every((p) => map[p.id] === def[p.id]);
}

/**
 * Default encoder bindings reported by port_g75v2/RGB_PORT.md:
 * layer 0 CCW = 0xAA (VOLD), CW = 0xA9 (VOLU); layers 1-3 transparent.
 */
export const DEFAULT_ENCODERS: Array<{ ccw: number; cw: number }> = [
  { ccw: 0x00aa, cw: 0x00a9 },
  { ccw: KC.TRNS, cw: KC.TRNS },
  { ccw: KC.TRNS, cw: KC.TRNS },
  { ccw: KC.TRNS, cw: KC.TRNS },
];

/** Raw default layer arrays for the mock firmware. */
export function defaultMockKeymap(): number[][][] {
  return DEFAULT_MATRICES.map((layer) => layer.map((row) => [...row]));
}

export { keyId };
