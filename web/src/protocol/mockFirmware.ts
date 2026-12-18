import { DEFAULT_LIGHTING, DEFAULT_LIGHTING_INFO, SUPPORTED_EFFECT_IDS, type LightingInfo, type LightingMode } from '../data/effects';
import { DEFAULT_ENCODERS, defaultMockKeymap } from '../data/layers';
import { delay, packet, u16le, writeU16le, writeU32le, writeUidLe } from './codec';
import {
  EXPECTED_VIA_PROTOCOL,
  EXPECTED_VIAL_PROTOCOL,
  REPORT_SIZE,
  VIA_CUSTOM_GET,
  VIA_CUSTOM_SET,
  VIA_GET_ENCODER,
  VIA_GET_KEYCODE,
  VIA_GET_LAYER_COUNT,
  VIA_GET_PROTOCOL_VERSION,
  VIA_SET_ENCODER,
  VIA_SET_KEYCODE,
  VIAL_GET_DEFINITION_PAGE,
  VIAL_GET_DEFINITION_SIZE,
  VIAL_GET_ENCODER,
  VIAL_GET_PROTOCOL_VERSION,
  VIAL_PREFIX,
  VIALRGB_GET_INFO,
  VIALRGB_GET_MODE,
  VIALRGB_GET_SUPPORTED,
  VIALRGB_SET_MODE,
  type RawHidLink,
} from './types';

/**
 * Byte-level simulation of the G75 V2 SMK firmware's raw HID endpoint.
 * It answers the same commands as the real firmware so the WebHID path and the
 * mock path share one VialClient implementation.
 */
export interface MockFirmwareState {
  version: 1;
  viaProtocol: number;
  vialProtocol: number;
  uid: string;
  vialrgbProtocol: number;
  layerCount: number;
  definitionSize: number;
  /** [layer][row][col] */
  keymap: number[][][];
  /** [layer] = { ccw, cw } for encoder 0 */
  encoders: Array<{ ccw: number; cw: number }>;
  lighting: LightingMode;
  lightingInfo: LightingInfo;
  supportedEffects: number[];
}

export const MOCK_STATE_VERSION = 1 as const;

/** Vial GUI display UID: firmware VIAL_KEYBOARD_UID bytes C7 A4 E2 19 5D 3B 8F 06 reversed. */
export const MOCK_UID = '068f3b5d19e2a4c7';

export function createDefaultMockState(): MockFirmwareState {
  return {
    version: MOCK_STATE_VERSION,
    viaProtocol: EXPECTED_VIA_PROTOCOL,
    vialProtocol: EXPECTED_VIAL_PROTOCOL,
    uid: MOCK_UID,
    vialrgbProtocol: 1,
    layerCount: 4,
    definitionSize: 1208,
    keymap: defaultMockKeymap(),
    encoders: DEFAULT_ENCODERS.map((e) => ({ ...e })),
    lighting: { ...DEFAULT_LIGHTING },
    lightingInfo: { ...DEFAULT_LIGHTING_INFO },
    supportedEffects: [...SUPPORTED_EFFECT_IDS],
  };
}

function isFiniteInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && Number.isInteger(v);
}

const isByte = (v: unknown): v is number => isFiniteInt(v) && v >= 0 && v <= 255;

/**
 * Validate a persisted mock snapshot. Anything malformed falls back to the
 * firmware default for that field, so a stale localStorage entry cannot brick
 * the UI.
 */
export function normalizeMockState(raw: unknown): MockFirmwareState {
  const base = createDefaultMockState();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;

  if (isFiniteInt(r.viaProtocol) && r.viaProtocol === EXPECTED_VIA_PROTOCOL) base.viaProtocol = r.viaProtocol;
  if (isFiniteInt(r.vialProtocol) && r.vialProtocol === EXPECTED_VIAL_PROTOCOL) base.vialProtocol = r.vialProtocol;
  if (typeof r.uid === 'string' && /^[0-9a-fA-F]{16}$/.test(r.uid)) base.uid = r.uid.toLowerCase();
  if (r.vialrgbProtocol === 0 || r.vialrgbProtocol === 1) base.vialrgbProtocol = r.vialrgbProtocol;
  if (isFiniteInt(r.layerCount) && r.layerCount >= 1 && r.layerCount <= 8) base.layerCount = r.layerCount;
  if (isFiniteInt(r.definitionSize) && r.definitionSize > 0 && r.definitionSize < 16384) {
    base.definitionSize = r.definitionSize;
  }

  if (
    Array.isArray(r.keymap) &&
    r.keymap.length === base.layerCount &&
    r.keymap.every(
      (layer) =>
        Array.isArray(layer) &&
        layer.length === 6 &&
        layer.every((row) => Array.isArray(row) && row.length === 16 && row.every(isFiniteInt)),
    )
  ) {
    base.keymap = (r.keymap as number[][][]).map((layer) =>
      layer.map((row) => row.map((code) => Math.max(0, Math.min(0xffff, code)))),
    );
  }

  if (Array.isArray(r.encoders) && r.encoders.length === base.layerCount) {
    const encoders: Array<{ ccw: number; cw: number }> = [];
    for (const e of r.encoders) {
      if (e && typeof e === 'object' && isFiniteInt((e as { ccw?: unknown }).ccw) && isFiniteInt((e as { cw?: unknown }).cw)) {
        encoders.push({
          ccw: Math.max(0, Math.min(0xffff, (e as { ccw: number }).ccw)),
          cw: Math.max(0, Math.min(0xffff, (e as { cw: number }).cw)),
        });
      } else {
        encoders.length = 0;
        break;
      }
    }
    if (encoders.length === base.layerCount) base.encoders = encoders;
  }

  if (r.lighting && typeof r.lighting === 'object') {
    const l = r.lighting as Record<string, unknown>;
    const current = base.lighting;
    base.lighting = {
      id: isFiniteInt(l.id) && l.id >= 0 && l.id <= 0xffff ? l.id : current.id,
      speed: isByte(l.speed) ? l.speed : current.speed,
      hue: isByte(l.hue) ? l.hue : current.hue,
      sat: isByte(l.sat) ? l.sat : current.sat,
      value: isByte(l.value) ? l.value : current.value,
    };
  }

  if (r.lightingInfo && typeof r.lightingInfo === 'object') {
    const i = r.lightingInfo as Record<string, unknown>;
    base.lightingInfo = {
      version: isByte(i.version) ? i.version : base.lightingInfo.version,
      flags: isByte(i.flags) ? i.flags : base.lightingInfo.flags,
      maxBrightness: isByte(i.maxBrightness) ? i.maxBrightness : base.lightingInfo.maxBrightness,
    };
  }

  if (
    Array.isArray(r.supportedEffects) &&
    r.supportedEffects.length > 0 &&
    r.supportedEffects.every((id) => isFiniteInt(id) && id >= 0 && id <= 0xffff)
  ) {
    base.supportedEffects = [...new Set(r.supportedEffects as number[])].sort((a, b) => a - b);
  }

  return base;
}

export class MockRawLink implements RawHidLink {
  readonly kind = 'mock' as const;
  private state: MockFirmwareState;
  private latencyMs: number;
  private closed = false;
  private exchanges = 0;

  constructor(state?: MockFirmwareState, latencyMs = 1.5) {
    this.state = state ? normalizeMockState(state) : createDefaultMockState();
    this.latencyMs = latencyMs;
  }

  /** Deep copy of the simulated device state (used for localStorage persistence). */
  snapshot(): MockFirmwareState {
    return JSON.parse(JSON.stringify(this.state)) as MockFirmwareState;
  }

  get exchangeCount(): number {
    return this.exchanges;
  }

  async exchange(input: Uint8Array, _options?: { timeoutMs?: number }): Promise<Uint8Array> {
    if (this.closed) throw new Error('mock link closed');
    if (this.latencyMs > 0) await delay(this.latencyMs);
    this.exchanges++;
    const reply = new Uint8Array(REPORT_SIZE);
    const p = new Uint8Array(REPORT_SIZE);
    p.set(input.slice(0, REPORT_SIZE));

    switch (p[0]) {
      case VIA_GET_PROTOCOL_VERSION: {
        reply[0] = 0x01;
        reply[1] = (this.state.viaProtocol >> 8) & 0xff;
        reply[2] = this.state.viaProtocol & 0xff;
        break;
      }
      case VIA_GET_LAYER_COUNT: {
        reply[0] = VIA_GET_LAYER_COUNT;
        reply[1] = this.state.layerCount;
        break;
      }
      case VIA_GET_KEYCODE: {
        const [layer, row, col] = [p[1], p[2], p[3]];
        const code = this.state.keymap[layer]?.[row]?.[col] ?? 0;
        reply[0] = VIA_GET_KEYCODE;
        reply[1] = layer;
        reply[2] = row;
        reply[3] = col;
        reply[4] = (code >> 8) & 0xff;
        reply[5] = code & 0xff;
        break;
      }
      case VIA_SET_KEYCODE: {
        const [layer, row, col] = [p[1], p[2], p[3]];
        const code = (p[4] << 8) | p[5];
        const matrix = this.state.keymap[layer];
        if (matrix && matrix[row] && typeof matrix[row][col] === 'number') matrix[row][col] = code & 0xffff;
        reply[0] = VIA_SET_KEYCODE;
        reply[1] = layer;
        reply[2] = row;
        reply[3] = col;
        reply[4] = (code >> 8) & 0xff;
        reply[5] = code & 0xff;
        break;
      }
      case VIA_GET_ENCODER: {
        const layer = p[1];
        const index = p[2];
        const dir = p[3] === 1 ? 'cw' : 'ccw';
        const code = index === 0 ? this.state.encoders[layer]?.[dir] ?? 0 : 0;
        reply[0] = VIA_GET_ENCODER;
        reply[1] = layer;
        reply[2] = index;
        reply[3] = p[3];
        reply[4] = (code >> 8) & 0xff;
        reply[5] = code & 0xff;
        break;
      }
      case VIA_SET_ENCODER: {
        const layer = p[1];
        const index = p[2];
        const dir = p[3] === 1 ? 'cw' : 'ccw';
        const code = (p[4] << 8) | p[5];
        if (index === 0 && this.state.encoders[layer]) this.state.encoders[layer][dir] = code & 0xffff;
        reply[0] = VIA_SET_ENCODER;
        reply[1] = layer;
        reply[2] = index;
        reply[3] = p[3];
        reply[4] = (code >> 8) & 0xff;
        reply[5] = code & 0xff;
        break;
      }
      case VIA_CUSTOM_GET: {
        const sub = p[1];
        reply[0] = VIA_CUSTOM_GET;
        reply[1] = sub;
        if (sub === VIALRGB_GET_INFO) {
          reply[2] = this.state.lightingInfo.version;
          reply[3] = this.state.lightingInfo.flags;
          reply[4] = this.state.lightingInfo.maxBrightness;
        } else if (sub === VIALRGB_GET_MODE) {
          reply[2] = this.state.lighting.id & 0xff;
          reply[3] = (this.state.lighting.id >> 8) & 0xff;
          reply[4] = this.state.lighting.speed;
          reply[5] = this.state.lighting.hue;
          reply[6] = this.state.lighting.sat;
          reply[7] = this.state.lighting.value;
        } else if (sub === VIALRGB_GET_SUPPORTED) {
          const threshold = u16le(p, 2);
          reply.fill(0xff, 2);
          const ids = this.state.supportedEffects.filter((id) => id > threshold).slice(0, 15);
          ids.forEach((id, i) => writeU16le(reply, 2 + i * 2, id));
        } else {
          // Unknown VIALRGB getter: firmware leaves zeros. Mark as unhandled.
          reply[0] = 0x00;
        }
        break;
      }
      case VIA_CUSTOM_SET: {
        const sub = p[1];
        if (sub === VIALRGB_SET_MODE) {
          const id = u16le(p, 2);
          this.state.lighting = {
            id,
            speed: p[4],
            hue: p[5],
            sat: p[6],
            value: p[7],
          };
          reply.set(p.slice(0, 8));
        } else {
          reply[0] = 0x00;
        }
        break;
      }
      case VIAL_PREFIX: {
        switch (p[1]) {
          case VIAL_GET_PROTOCOL_VERSION: {
            writeU32le(reply, 0, this.state.vialProtocol);
            reply.set(writeUidLe(this.state.uid), 4);
            reply[12] = this.state.vialrgbProtocol;
            break;
          }
          case VIAL_GET_DEFINITION_SIZE: {
            writeU32le(reply, 0, this.state.definitionSize);
            break;
          }
          case VIAL_GET_DEFINITION_PAGE: {
            // The frontend does not download the LZMA definition; zeros are a
            // placeholder for a future definition view.
            break;
          }
          case VIAL_GET_ENCODER: {
            const layer = p[2];
            const index = p[3];
            const e = index === 0 ? this.state.encoders[layer] : undefined;
            if (e) {
              reply[0] = (e.ccw >> 8) & 0xff;
              reply[1] = e.ccw & 0xff;
              reply[2] = (e.cw >> 8) & 0xff;
              reply[3] = e.cw & 0xff;
            }
            break;
          }
          default:
            break;
        }
        break;
      }
      default: {
        reply[0] = 0x00;
        break;
      }
    }
    return reply;
  }

  async close(): Promise<void> {
    this.closed = true;
  }
}

/** Build a synthetic raw reply for tests. */
export function mockReply(...bytes: number[]): Uint8Array {
  return packet(...bytes);
}
