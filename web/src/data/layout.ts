import raw from './key-positions.json';

interface RawKey {
  slot: number;
  label: string;
  matrix_row: number;
  matrix_col: number;
  led_col: number;
  led_row: number;
  x: number;
  y: number;
  w: number;
}

export interface KeyPosition {
  id: string;
  row: number;
  col: number;
  label: string;
  /** Layout units from the left edge of the case. */
  x: number;
  /** Layout units from the top edge of the case. */
  y: number;
  w: number;
  h: number;
  kind: 'key' | 'knob';
}

/**
 * Physical G75 V2 layout: the four navigation keys stay at the far-right
 * column (matrix col 15, x=16.76), matching the vendor key-position map.
 * The vertical multimedia roller sits in the otherwise empty cell at matrix
 * (4,15), to the right of Up and immediately above Right. Do not shift the
 * navigation column: that was a wrong assumption from the earlier top-row
 * knob placement.
 */

/** The wheel press is matrix (4,15); see port_g75v2/HARDWARE_MAPPING.md. */
export const KNOB_ID = '4-15';
export const WHEEL_PRESS = { row: 4, col: 15 } as const;
export const ENCODER_INDEX = 0;

const rawKeys = raw as RawKey[];

export const KEY_POSITIONS: KeyPosition[] = [
  ...rawKeys.map((k) => ({
    id: `${k.matrix_row}-${k.matrix_col}`,
    row: k.matrix_row,
    col: k.matrix_col,
    label: k.label,
    x: k.x,
    y: k.y,
    w: k.w,
    h: 1,
    kind: 'key' as const,
  })),
  {
    id: KNOB_ID,
    row: WHEEL_PRESS.row,
    col: WHEEL_PRESS.col,
    label: '滚轮按下',
    // Vertical multimedia roller in the empty matrix cell (4,15): right of Up,
    // above Right, below PgDn. This matches the G75 V2 product layout.
    x: 16.76,
    y: 5.48,
    w: 0.94,
    h: 0.94,
    kind: 'knob' as const,
  },
];

export const KEY_COUNT = KEY_POSITIONS.length; // 81 keys + wheel press = 82
export const KEY_ONLY = KEY_POSITIONS.filter((p) => p.kind === 'key');
export const KNOB_POSITION = KEY_POSITIONS.find((p) => p.kind === 'knob')!;

/** Bounding box of the PCB/case in layout units; used for the CSS aspect ratio. */
export const BOARD_VIEW = { x: 0.12, y: 0.42, w: 18.96, h: 7.62 };

export function percentBox(p: { x: number; y: number; w: number; h: number }) {
  return {
    left: ((p.x - BOARD_VIEW.x) / BOARD_VIEW.w) * 100,
    top: ((p.y - BOARD_VIEW.y) / BOARD_VIEW.h) * 100,
    width: (p.w / BOARD_VIEW.w) * 100,
    height: (p.h / BOARD_VIEW.h) * 100,
  };
}

export function keyId(row: number, col: number): string {
  return `${row}-${col}`;
}

export function positionById(id: string): KeyPosition | undefined {
  return KEY_POSITIONS.find((p) => p.id === id);
}

/** Physical position (CSS-percent friendly) of the knob centre. */
export const KNOB_CENTER = {
  x: ((KNOB_POSITION.x + KNOB_POSITION.w / 2 - BOARD_VIEW.x) / BOARD_VIEW.w) * 100,
  y: ((KNOB_POSITION.y + KNOB_POSITION.h / 2 - BOARD_VIEW.y) / BOARD_VIEW.h) * 100,
};

/** Row/col labels for the navigation cluster, used in the side-light page. */
export const SIDE_LIGHT_CANDIDATE_CELLS: Array<{ row: number; col: number; guess: string }> = [
  { row: 0, col: 14, guess: '右上导航列旁空位' },
  { row: 1, col: 14, guess: '导航列旁' },
  { row: 2, col: 14, guess: '导航列旁' },
  { row: 3, col: 12, guess: 'Enter 左侧空位' },
  { row: 3, col: 14, guess: 'Enter 右侧空位' },
  { row: 4, col: 11, guess: '右 Shift 左侧空位' },
  { row: 4, col: 12, guess: '右 Shift 左侧空位' },
  { row: 4, col: 15, guess: '滚轮按压 / 圆形氛围灯' },
  { row: 5, col: 10, guess: '空格右侧空位' },
  { row: 5, col: 12, guess: 'Fn 左侧空位' },
];
