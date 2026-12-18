import { describe, expect, it } from 'vitest';
import { SUPPORTED_EFFECT_IDS } from '../data/effects';
import { DEFAULT_LAYERS_FOR_TEST } from '../test/fixtures';
import { KEY_POSITIONS, KEY_COUNT, KNOB_ID, keyId } from '../data/layout';
import { KC } from '../data/keycodes';
import { customCode } from '../data/custom';
import { createDefaultMockState, MockRawLink, normalizeMockState, MockRawLink as MockLink } from './mockFirmware';
import { VialClient } from './vialClient';
import { ProtocolError, type RawHidLink } from './types';
import { packet } from './codec';
import { normalizeInputReport } from './webhid';

const positions = KEY_POSITIONS.map((p) => ({ row: p.row, col: p.col }));
const fastMock = (state = createDefaultMockState()) => {
  const link = new MockLink(state, 0);
  return { link, client: new VialClient(link) };
};

describe('G75 V2 data model', () => {
  it('has 82 physical positions: 81 keys + wheel press at (4,15)', () => {
    expect(KEY_COUNT).toBe(82);
    expect(KEY_POSITIONS.filter((p) => p.kind === 'key')).toHaveLength(81);
    const knob = KEY_POSITIONS.find((p) => p.id === KNOB_ID)!;
    expect([knob.row, knob.col]).toEqual([4, 15]);
    expect(new Set(KEY_POSITIONS.map((p) => p.id)).size).toBe(82);
  });

  it('default layers have 4 layers of 6x16', () => {
    expect(DEFAULT_LAYERS_FOR_TEST).toHaveLength(4);
    for (const layer of DEFAULT_LAYERS_FOR_TEST) {
      expect(layer).toHaveLength(6);
      for (const row of layer) expect(row).toHaveLength(16);
    }
    expect(DEFAULT_LAYERS_FOR_TEST[0][0][0]).toBe(KC.ESC);
    expect(DEFAULT_LAYERS_FOR_TEST[0][4][15]).toBe(KC.MUTE); // wheel press default
    expect(DEFAULT_LAYERS_FOR_TEST[1][0][0]).toBe(customCode('FACTORY_RST'));
    expect(DEFAULT_LAYERS_FOR_TEST[1][2][13]).toBe(customCode('FX_NEXT'));
  });
});

describe('VialClient over the mock firmware (same framing as WebHID)', () => {
  it('completes the VIA 9 / Vial 6 handshake and reports the real ids', async () => {
    const { client } = fastMock();
    const hs = await client.handshake();
    expect(hs).toMatchObject({
      viaProtocol: 9,
      vialProtocol: 6,
      vialrgbProtocol: 1,
      definitionSize: 1208,
      layerCount: 4,
    });
    expect(hs.uid).toBe('068f3b5d19e2a4c7');
  });

  it('reads every effect supported by the firmware (34 ids)', async () => {
    const { client } = fastMock();
    const info = await client.getLightingInfo();
    expect(info).toEqual({ version: 1, flags: 0, maxBrightness: 255 });
    const ids = await client.getSupportedEffects();
    expect(ids).toEqual(SUPPORTED_EFFECT_IDS);
    expect(ids).toHaveLength(34);
  });

  it('reads the default effect 42 (lake) and writes/reads back a lighting mode', async () => {
    const { client, link } = fastMock();
    expect(await client.getLightingMode()).toEqual({ id: 42, speed: 127, hue: 135, sat: 150, value: 205 });
    await client.setLightingMode({ id: 2, speed: 254, hue: 12, sat: 34, value: 56 });
    expect(await client.getLightingMode()).toEqual({ id: 2, speed: 254, hue: 12, sat: 34, value: 56 });
    expect(link.snapshot().lighting.id).toBe(2);
  });

  it('reads 82 key positions for a layer, including the wheel press', async () => {
    const { client } = fastMock();
    const layer0 = await client.readLayer(0, positions);
    expect(Object.keys(layer0)).toHaveLength(82);
    expect(layer0[keyId(0, 0)]).toBe(KC.ESC);
    expect(layer0[keyId(4, 15)]).toBe(KC.MUTE);
    const layer1 = await client.readLayer(1, positions);
    expect(layer1[keyId(1, 0)]).toBe(customCode('RF_PAIR'));
    expect(layer1[keyId(4, 15)]).toBe(KC.NO);
  });

  it('writes and verifies a keycode through VIA 0x05', async () => {
    const { client, link } = fastMock();
    await client.setKeycode(2, 3, 1, customCode('SIDE_COLOR'));
    expect(await client.getKeycode(2, 3, 1)).toBe(customCode('SIDE_COLOR'));
    expect(link.snapshot().keymap[2][3][1]).toBe(customCode('SIDE_COLOR'));
  });

  it('reads the encoder defaults and supports a dynamic encoder write test', async () => {
    const { client } = fastMock();
    expect(await client.readEncoder(0)).toEqual({ ccw: 0x00aa, cw: 0x00a9 });
    expect(await client.readEncoder(1)).toEqual({ ccw: KC.TRNS, cw: KC.TRNS });
    await client.setEncoder(1, 0, false, 0x00aa);
    await client.setEncoder(1, 0, true, 0x00a9);
    expect(await client.readEncoder(1)).toEqual({ ccw: 0x00aa, cw: 0x00a9 });
    expect(await client.readEncoderVia(1, 0, false)).toBe(0x00aa);
    expect(await client.readEncoderVia(1, 0, true)).toBe(0x00a9);
  });

  it('records raw tx/rx frames for diagnostics, capped at 64', async () => {
    const { client } = fastMock();
    await client.handshake();
    expect(client.log.length).toBe(8);
    expect(client.log[0]).toMatchObject({ dir: 'tx', label: 'VIA_GET_PROTOCOL_VERSION' });
    const layer0 = await client.readLayer(0, positions);
    expect(Object.keys(layer0)).toHaveLength(82);
    expect(client.log.length).toBe(64);
  });

  it('rejects a device with the wrong VIA version', async () => {
    const badLink: RawHidLink = {
      kind: 'mock',
      async exchange(p) {
        const r = new Uint8Array(32);
        if (p[0] === 0x01) {
          r[0] = 0x01;
          r[1] = 0;
          r[2] = 8; // VIA 8, not 9
        }
        return r;
      },
      async close() {},
    };
    await expect(new VialClient(badLink).handshake()).rejects.toMatchObject({
      name: 'ProtocolError',
      code: 'PROTOCOL',
    });
  });

  it('treats VialRGB-less firmware as unsupported lighting, not a broken handshake', async () => {
    const state = createDefaultMockState();
    state.vialrgbProtocol = 0;
    const link = new MockRawLink(state, 0);
    // A VialRGB-less device would answer 0x00 to the VialRGB getter.
    const original = link.exchange.bind(link);
    link.exchange = async (p, o) => {
      if (p[0] === 0x08) return packet(0x00);
      return original(p, o);
    };
    const client = new VialClient(link);
    const hs = await client.handshake();
    expect(hs.vialrgbProtocol).toBe(0);
    await expect(client.getLightingInfo()).rejects.toBeInstanceOf(ProtocolError);
  });
});

describe('mock state persistence and WebHID report normalisation', () => {
  it('repairs malformed persisted mock state', () => {
    const good = createDefaultMockState();
    const repaired = normalizeMockState({
      ...good,
      uid: 'not-a-uid',
      layerCount: 99,
      keymap: 'broken',
      lighting: { id: 42, speed: 9999, hue: -1, sat: 10, value: 20 },
      supportedEffects: ['nope'],
    });
    expect(repaired.uid).toBe(good.uid);
    expect(repaired.layerCount).toBe(4);
    expect(repaired.keymap).toEqual(good.keymap);
    expect(repaired.lighting).toEqual({ id: 42, speed: 127, hue: 135, sat: 10, value: 20 });
    expect(repaired.supportedEffects).toEqual(good.supportedEffects);
  });

  it('accepts a round-tripped snapshot', () => {
    const state = createDefaultMockState();
    state.keymap[2][3][1] = customCode('SIDE_COLOR');
    state.lighting = { id: 2, speed: 1, hue: 2, sat: 3, value: 4 };
    const link = new MockRawLink(state, 0);
    const again = normalizeMockState(JSON.parse(JSON.stringify(link.snapshot())));
    expect(again.keymap[2][3][1]).toBe(customCode('SIDE_COLOR'));
    expect(again.lighting).toEqual({ id: 2, speed: 1, hue: 2, sat: 3, value: 4 });
  });

  it('normalises 32-byte reports, strips a leading report id and drops stale buffers', () => {
    const valid = new Uint8Array(32);
    valid[0] = 0x08;
    valid[1] = 0x40;
    valid[2] = 0x01;
    expect(normalizeInputReport(valid)).toBeInstanceOf(Uint8Array);
    const withId = new Uint8Array(33);
    withId.set(valid, 1);
    expect(Array.from(normalizeInputReport(withId)!.slice(0, 3))).toEqual([0x08, 0x40, 0x01]);
    expect(normalizeInputReport(new Uint8Array(32).fill(0))).toBeNull();
    expect(normalizeInputReport(new Uint8Array(32).fill(0xff))).toBeNull();
    const short = new Uint8Array([0x08, 0x41, 0x2a]);
    const out = normalizeInputReport(short)!;
    expect(out).toHaveLength(32);
    expect(Array.from(out.slice(0, 3))).toEqual([0x08, 0x41, 0x2a]);
  });
});
