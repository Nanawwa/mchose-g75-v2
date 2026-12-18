import { describe, expect, it } from 'vitest';
import { DEFAULT_MATRICES } from './layers';
import { KEY_POSITIONS, keyId } from './layout';
import { EVENT_CODE_TO_KEY, KC, keycodeFromEvent, keycodeInfo, CATEGORY_LABELS } from './keycodes';
import { CUSTOM_KEYCODES, customCode } from './custom';
import { LIGHTING_EFFECTS, SUPPORTED_EFFECT_IDS, SKY_BLUE_LIGHTING, effectById } from './effects';
import { SIDE_LIGHT_COLORS, SIDE_LIGHT_MODES } from './sideLight';
import { FN_SHORTCUTS } from './shortcuts';

describe('G75 V2 firmware data', () => {
  it('ships a coherent 34-effect VialRGB catalogue and effect 42 as the featured ripple', () => {
    expect(LIGHTING_EFFECTS).toHaveLength(34);
    expect(LIGHTING_EFFECTS.map((e) => e.id)).toEqual(SUPPORTED_EFFECT_IDS);
    expect(new Set(SUPPORTED_EFFECT_IDS).size).toBe(34);
    const lake = effectById(42);
    expect(lake.vialName).toBe('SOLID_MULTISPLASH');
    expect(lake.preview).toBe('lake');
    expect(lake.featured).toBe(true);
    expect(lake.rainbow).toBe(false);
    expect(effectById(41).rainbow).toBe(false);
    expect(effectById(40).rainbow).toBe(true);
    expect(SKY_BLUE_LIGHTING.id).toBe(42);
  });

  it('exposes 32 custom keycodes starting at 0x7E00 and decodes them', () => {
    expect(CUSTOM_KEYCODES).toHaveLength(32);
    expect(customCode('FX_NEXT')).toBe(0x7e00);
    expect(customCode('FACTORY_RST')).toBe(0x7e15);
    expect(customCode('SIDE_TOG')).toBe(0x7e1f);
    const info = keycodeInfo(customCode('FX_NEXT'));
    expect(info.label).toBe('FX+');
    expect(info.category).toBe('custom');
    expect(info.keywords).toContain('FX_NEXT');
    expect(info.name).toContain('下一灯效');
  });

  it('decodes basic, layer and unknown keycodes', () => {
    expect(keycodeInfo(KC.ESC).qmk).toBe('KC_ESC');
    expect(keycodeInfo(KC.ESC).label).toBe('Esc');
    expect(keycodeInfo(KC.TRNS).category).toBe('special');
    expect(keycodeInfo(0x5221).qmk).toBe('MO(1)');
    expect(keycodeInfo(0x5305).name).toContain('未知键码');
    expect(CATEGORY_LABELS.custom).toBe('G75 自定义');
  });

  it('maps the Fn-layer defaults to the custom keycodes named in the shortcut table', () => {
    const customNames = new Set(CUSTOM_KEYCODES.map((c) => c.name));
    for (const s of FN_SHORTCUTS) {
      const m = /^\((\d+),(\d+)\)$/.exec(s.matrix);
      expect(m, `matrix for ${s.code}`).not.toBeNull();
      const row = Number(m![1]);
      const col = Number(m![2]);
      const actual = DEFAULT_MATRICES[1][row][col];
      if (customNames.has(s.code)) {
        expect(actual, `${s.code} at ${s.matrix}`).toBe(customCode(s.code));
      }
    }
    // Spot checks from layout.c.
    expect(DEFAULT_MATRICES[1][2][13]).toBe(customCode('FX_NEXT'));
    expect(DEFAULT_MATRICES[1][4][8]).toBe(customCode('SIDE_BRI_DN'));
    expect(DEFAULT_MATRICES[1][5][1]).toBe(customCode('WIN_LOCK'));
    expect(DEFAULT_MATRICES[1][3][1]).toBe(customCode('OS_WIN'));
  });

  it('maps 80 browser KeyboardEvent codes to unique physical positions (Fn has no host event)', () => {
    const ids = Object.values(EVENT_CODE_TO_KEY);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(80);
    const valid = new Set(KEY_POSITIONS.map((p) => p.id));
    for (const id of ids) expect(valid.has(id), id).toBe(true);
    expect(ids).not.toContain(keyId(5, 8)); // Fn key
    expect(EVENT_CODE_TO_KEY.KeyA).toBe(keyId(3, 1));
    expect(EVENT_CODE_TO_KEY.ArrowRight).toBe(keyId(5, 15));
  });

  it('converts browser events to keycodes with modifier handling', () => {
    const base = { ctrlKey: false, altKey: false, shiftKey: false, metaKey: false };
    expect(keycodeFromEvent({ ...base, code: 'KeyA' })).toBe(KC.A);
    expect(keycodeFromEvent({ ...base, code: 'Digit1' })).toBe(KC.N1);
    expect(keycodeFromEvent({ ...base, code: 'Digit0' })).toBe(KC.N0);
    expect(keycodeFromEvent({ ...base, code: 'F12' })).toBe(KC.F12);
    expect(keycodeFromEvent({ ...base, code: 'Escape' })).toBe(KC.ESC);
    expect(keycodeFromEvent({ ...base, code: 'KeyA', ctrlKey: true })).toBeNull();
    expect(keycodeFromEvent({ ...base, code: 'ShiftLeft' })).toBe(KC.LSFT);
    expect(keycodeFromEvent({ ...base, code: 'ShiftLeft', shiftKey: true })).toBe(KC.LSFT);
    expect(keycodeFromEvent({ ...base, code: 'Numpad1' })).toBeNull();
  });

  it('has five side-light modes and seven fixed colours', () => {
    expect(SIDE_LIGHT_MODES.map((m) => m.id)).toEqual([0, 1, 2, 3, 4]);
    expect(SIDE_LIGHT_COLORS).toHaveLength(7);
    expect(SIDE_LIGHT_MODES[1]).toMatchObject({ name: 'RainbowCycle', brightness: true, speed: true, color: false });
    expect(SIDE_LIGHT_MODES[4]).toMatchObject({ name: 'Off', brightness: false, speed: false, color: false });
  });
});
