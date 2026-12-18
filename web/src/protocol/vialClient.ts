import type { LightingInfo, LightingMode } from '../data/effects';
import { clampByte } from '../data/effects';
import type { SideLightState } from '../data/sideLight';
import { delay, describeRequest, packet, readUidLe, toHex, u16le, u32le } from './codec';
import {
  EXPECTED_VIA_PROTOCOL,
  EXPECTED_VIAL_PROTOCOL,
  ProtocolError,
  VIA_CUSTOM_GET,
  VIA_CUSTOM_SET,
  VIA_GET_ENCODER,
  VIA_GET_KEYCODE,
  VIA_GET_LAYER_COUNT,
  VIA_GET_PROTOCOL_VERSION,
  VIA_SET_ENCODER,
  VIA_SET_KEYCODE,
  VIAL_GET_DEFINITION_SIZE,
  VIAL_GET_ENCODER,
  VIAL_GET_PROTOCOL_VERSION,
  VIAL_PREFIX,
  VIALRGB_GET_INFO,
  VIALRGB_GET_MODE,
  VIALRGB_GET_SIDE,
  VIALRGB_GET_SUPPORTED,
  VIALRGB_SET_MODE,
  VIALRGB_SET_SIDE,
  type EncoderValues,
  type FrameLog,
  type Handshake,
  type MatrixPosition,
  type RawHidLink,
} from './types';

export interface ReadLayerOptions {
  onProgress?: (done: number, total: number) => void;
}

const MAX_FRAMES = 64;

/**
 * VIA 9 + Vial 6 + VialRGB 1 client for the G75 V2 raw HID collection.
 * Framing follows port_g75v2/vial_probe_windows.py, vialrgb_probe.py,
 * via_keymap.py and vial_encoder_probe.py.
 */
export class VialClient {
  private link: RawHidLink;
  private frames: FrameLog[] = [];

  constructor(link: RawHidLink) {
    this.link = link;
  }

  get transportKind(): RawHidLink['kind'] {
    return this.link.kind;
  }

  get log(): readonly FrameLog[] {
    return this.frames;
  }

  clearLog(): void {
    this.frames = [];
  }

  private record(dir: 'tx' | 'rx', bytes: Uint8Array, label?: string): void {
    this.frames.push({ at: Date.now(), dir, hex: toHex(bytes, true), label });
    if (this.frames.length > MAX_FRAMES) this.frames.splice(0, this.frames.length - MAX_FRAMES);
  }

  private async xfer(bytes: Uint8Array, options?: { timeoutMs?: number }): Promise<Uint8Array> {
    const label = describeRequest(bytes);
    this.record('tx', bytes.slice(0, 8), label);
    try {
      const reply = await this.link.exchange(bytes, options);
      this.record('rx', reply);
      return reply;
    } catch (err) {
      this.record('rx', new Uint8Array(0), err instanceof Error ? err.message : 'error');
      throw err;
    }
  }

  /**
   * VIA version (0x01), Vial version + UID + VialRGB presence (0xFE 0x00),
   * LZMA definition size (0xFE 0x01) and layer count (0x11).
   */
  async handshake(): Promise<Handshake> {
    const via = await this.xfer(packet(VIA_GET_PROTOCOL_VERSION));
    const viaProtocol = (via[1] << 8) | via[2];
    if (viaProtocol !== EXPECTED_VIA_PROTOCOL) {
      throw new ProtocolError(
        'PROTOCOL',
        `VIA 协议版本异常：期望 ${EXPECTED_VIA_PROTOCOL}，收到 ${viaProtocol}（回复 ${toHex(via.slice(0, 4))}）。`,
      );
    }

    const vial = await this.xfer(packet(VIAL_PREFIX, VIAL_GET_PROTOCOL_VERSION));
    const vialProtocol = u32le(vial, 0);
    if (vialProtocol !== EXPECTED_VIAL_PROTOCOL) {
      throw new ProtocolError(
        'PROTOCOL',
        `Vial 协议版本异常：期望 ${EXPECTED_VIAL_PROTOCOL}，收到 ${vialProtocol}。键盘可能运行的是非 Vial 固件。`,
      );
    }
    const uid = readUidLe(vial, 4);
    const vialrgbProtocol = vial[12];

    const sizeReply = await this.xfer(packet(VIAL_PREFIX, VIAL_GET_DEFINITION_SIZE));
    const definitionSize = u32le(sizeReply, 0);
    if (definitionSize <= 0 || definitionSize >= 16384) {
      throw new ProtocolError('PROTOCOL', `Vial 定义大小异常：${definitionSize}。`);
    }

    const layersReply = await this.xfer(packet(VIA_GET_LAYER_COUNT));
    if (layersReply[0] !== VIA_GET_LAYER_COUNT) {
      throw new ProtocolError('PROTOCOL', `读取图层数量失败（回复 ${toHex(layersReply.slice(0, 4))}）。`);
    }
    const layerCount = layersReply[1];
    if (layerCount < 1 || layerCount > 8) {
      throw new ProtocolError('PROTOCOL', `图层数量异常：${layerCount}。`);
    }

    return { viaProtocol, vialProtocol, uid, vialrgbProtocol, definitionSize, layerCount };
  }

  async getKeycode(layer: number, row: number, col: number): Promise<number> {
    const reply = await this.xfer(packet(VIA_GET_KEYCODE, layer, row, col));
    if (reply[0] !== VIA_GET_KEYCODE) {
      throw new ProtocolError(
        'UNHANDLED',
        `读取键位失败（层 ${layer}，${row},${col}）：回复 ${toHex(reply.slice(0, 6))}。`,
      );
    }
    return (reply[4] << 8) | reply[5];
  }

  async setKeycode(layer: number, row: number, col: number, keycode: number): Promise<void> {
    const code = keycode & 0xffff;
    const reply = await this.xfer(
      packet(VIA_SET_KEYCODE, layer, row, col, (code >> 8) & 0xff, code & 0xff),
    );
    if (reply[0] !== VIA_SET_KEYCODE) {
      throw new ProtocolError('UNHANDLED', `写入键位失败（回复 ${toHex(reply.slice(0, 6))}）。`);
    }
  }

  /** Read the encoder (wheel rotation) bindings for one layer via Vial cmd 0xFE 0x03. */
  async readEncoder(layer: number, index = 0): Promise<EncoderValues> {
    const reply = await this.xfer(packet(VIAL_PREFIX, VIAL_GET_ENCODER, layer, index));
    // Vial replies straight into data[0..3]: CCW high/low, CW high/low (no echo).
    return { ccw: (reply[0] << 8) | reply[1], cw: (reply[2] << 8) | reply[3] };
  }

  /** Write encoder bindings through VIA dynamic encoder (0x15: layer, index, dir, hi, lo). */
  async setEncoder(layer: number, index: number, clockwise: boolean, keycode: number): Promise<void> {
    const code = keycode & 0xffff;
    const reply = await this.xfer(
      packet(VIA_SET_ENCODER, layer, index, clockwise ? 1 : 0, (code >> 8) & 0xff, code & 0xff),
    );
    if (reply[0] !== VIA_SET_ENCODER) {
      throw new ProtocolError('UNHANDLED', `写入旋钮键位失败（回复 ${toHex(reply.slice(0, 6))}）。`);
    }
  }

  /** VIA GET_ENCODER (0x14) readback used to verify a dynamic encoder write. */
  async readEncoderVia(layer: number, index: number, clockwise: boolean): Promise<number> {
    const reply = await this.xfer(packet(VIA_GET_ENCODER, layer, index, clockwise ? 1 : 0));
    if (reply[0] !== VIA_GET_ENCODER) {
      throw new ProtocolError('UNHANDLED', `读取旋钮键位失败（回复 ${toHex(reply.slice(0, 6))}）。`);
    }
    return (reply[4] << 8) | reply[5];
  }

  /** Read the 82 physical positions (81 keys + wheel press) of one layer. */
  async readLayer(layer: number, positions: MatrixPosition[], options?: ReadLayerOptions): Promise<Record<string, number>> {
    const map: Record<string, number> = {};
    let done = 0;
    for (const pos of positions) {
      map[`${pos.row}-${pos.col}`] = await this.getKeycode(layer, pos.row, pos.col);
      done++;
      options?.onProgress?.(done, positions.length);
    }
    return map;
  }

  async getLightingInfo(): Promise<LightingInfo> {
    const reply = await this.xfer(packet(VIA_CUSTOM_GET, VIALRGB_GET_INFO));
    if (reply[0] !== VIA_CUSTOM_GET || reply[1] !== VIALRGB_GET_INFO) {
      throw new ProtocolError(
        'UNSUPPORTED',
        `固件未启用 VialRGB（回复 ${toHex(reply.slice(0, 4))}）。灯光页在此固件上不可用。`,
      );
    }
    return { version: reply[2], flags: reply[3], maxBrightness: reply[4] };
  }

  /**
   * VIALRGB_GET_SUPPORTED pages through ascending u16 ids > threshold.
   * Firmware fills data[2..31] with up to 15 little-endian ids and 0xFFFF tail.
   */
  async getSupportedEffects(): Promise<number[]> {
    const ids: number[] = [];
    let threshold = 0;
    for (let page = 0; page < 8; page++) {
      const reply = await this.xfer(
        packet(VIA_CUSTOM_GET, VIALRGB_GET_SUPPORTED, threshold & 0xff, (threshold >> 8) & 0xff),
      );
      if (reply[0] !== VIA_CUSTOM_GET || reply[1] !== VIALRGB_GET_SUPPORTED) {
        throw new ProtocolError(
          'UNSUPPORTED',
          `读取 VialRGB 灯效列表失败（回复 ${toHex(reply.slice(0, 4))}）。`,
        );
      }
      const pageIds: number[] = [];
      for (let i = 2; i + 1 < 32; i += 2) {
        const id = u16le(reply, i);
        if (id === 0xffff) break;
        if (id > threshold) pageIds.push(id);
      }
      ids.push(...pageIds);
      if (pageIds.length < 15 || pageIds.length === 0) break;
      threshold = pageIds[pageIds.length - 1];
    }
    return [...new Set(ids)].sort((a, b) => a - b);
  }

  async getLightingMode(): Promise<LightingMode> {
    const reply = await this.xfer(packet(VIA_CUSTOM_GET, VIALRGB_GET_MODE));
    if (reply[0] !== VIA_CUSTOM_GET || reply[1] !== VIALRGB_GET_MODE) {
      throw new ProtocolError(
        'UNSUPPORTED',
        `读取 VialRGB 当前灯效失败（回复 ${toHex(reply.slice(0, 4))}）。`,
      );
    }
    return {
      id: u16le(reply, 2),
      speed: reply[4],
      hue: reply[5],
      sat: reply[6],
      value: reply[7],
    };
  }

  /**
   * VIALRGB_SET_MODE: [0x07, 0x41, id lo, id hi, speed, hue, sat, value].
   * This modifies persistent lighting settings on the keyboard.
   */
  async setLightingMode(mode: LightingMode): Promise<void> {
    const id = mode.id & 0xffff;
    const reply = await this.xfer(
      packet(
        VIA_CUSTOM_SET,
        VIALRGB_SET_MODE,
        id & 0xff,
        (id >> 8) & 0xff,
        clampByte(mode.speed),
        clampByte(mode.hue),
        clampByte(mode.sat),
        clampByte(mode.value),
      ),
    );
    if (reply[0] !== VIA_CUSTOM_SET || reply[1] !== VIALRGB_SET_MODE) {
      throw new ProtocolError(
        'UNHANDLED',
        `设置 VialRGB 灯效失败（回复 ${toHex(reply.slice(0, 8))}）。`,
      );
    }
  }

  /** Vendor VialRGB extension: read the G75 V2 circular side-light state. */
  async getSideLight(): Promise<SideLightState> {
    const reply = await this.xfer(packet(VIA_CUSTOM_GET, VIALRGB_GET_SIDE));
    if (reply[0] !== VIA_CUSTOM_GET || reply[1] !== VIALRGB_GET_SIDE) {
      throw new ProtocolError(
        'UNSUPPORTED',
        `读取侧灯状态失败（回复 ${toHex(reply.slice(0, 4))}）。请确认键盘固件包含侧灯主机命令。`,
      );
    }
    return {
      mode: Math.max(0, Math.min(4, reply[2])),
      brightness: Math.max(0, Math.min(9, reply[3])),
      speed: Math.max(0, Math.min(4, reply[4])),
      color: Math.max(0, Math.min(6, reply[5])),
    };
  }

  /** Vendor VialRGB extension: write the G75 V2 circular side-light state. */
  async setSideLight(state: SideLightState): Promise<void> {
    const reply = await this.xfer(
      packet(
        VIA_CUSTOM_SET,
        VIALRGB_SET_SIDE,
        Math.max(0, Math.min(4, state.mode)),
        Math.max(0, Math.min(9, state.brightness)),
        Math.max(0, Math.min(4, state.speed)),
        Math.max(0, Math.min(6, state.color)),
      ),
    );
    if (reply[0] !== VIA_CUSTOM_SET || reply[1] !== VIALRGB_SET_SIDE) {
      throw new ProtocolError(
        'UNHANDLED',
        `设置侧灯状态失败（回复 ${toHex(reply.slice(0, 8))}）。`,
      );
    }
  }

  /** Close the underlying WebHID / mock link. */
  async close(): Promise<void> {
    await this.link.close();
  }

  /** Small pause helper for callers that want to let EEPROM saves settle between writes. */
  static settle(ms = 60): Promise<void> {
    return delay(ms);
  }
}
