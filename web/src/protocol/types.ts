/** Shared protocol constants and plain types for the G75 V2 Vial/VialRGB link. */
export const G75_VENDOR_ID = 0x3837;
export const G75_PRODUCT_ID = 0x3016;
/** Raw HID collection used by VIA/Vial/VialRGB. */
export const RAW_USAGE_PAGE = 0xff60;
export const RAW_USAGE = 0x0061;
export const REPORT_SIZE = 32;

/** VIA / Vial command ids, verified in port_g75v2/*.py. */
export const VIA_GET_PROTOCOL_VERSION = 0x01;
export const VIA_GET_KEYCODE = 0x04;
export const VIA_SET_KEYCODE = 0x05;
export const VIA_CUSTOM_GET = 0x08;
export const VIA_CUSTOM_SET = 0x07;
export const VIA_GET_LAYER_COUNT = 0x11;
export const VIA_GET_ENCODER = 0x14;
export const VIA_SET_ENCODER = 0x15;

export const VIAL_PREFIX = 0xfe;
export const VIAL_GET_PROTOCOL_VERSION = 0x00;
export const VIAL_GET_DEFINITION_SIZE = 0x01;
export const VIAL_GET_DEFINITION_PAGE = 0x02;
export const VIAL_GET_ENCODER = 0x03;

export const VIALRGB_GET_INFO = 0x40;
export const VIALRGB_GET_MODE = 0x41;
export const VIALRGB_GET_SUPPORTED = 0x42;
export const VIALRGB_SET_MODE = 0x41;
export const VIALRGB_GET_SIDE = 0x50;
export const VIALRGB_SET_SIDE = 0x51;

export const EXPECTED_VIA_PROTOCOL = 9;
export const EXPECTED_VIAL_PROTOCOL = 6;

export interface Handshake {
  viaProtocol: number;
  vialProtocol: number;
  uid: string;
  vialrgbProtocol: number;
  definitionSize: number;
  layerCount: number;
}

export interface EncoderValues {
  ccw: number;
  cw: number;
}

export interface MatrixPosition {
  row: number;
  col: number;
}

export interface FrameLog {
  at: number;
  dir: 'tx' | 'rx';
  hex: string;
  label?: string;
}

export interface TransferOptions {
  timeoutMs?: number;
}

/** Minimal byte-level transport: one 32-byte report in, one 32-byte report out. */
export interface RawHidLink {
  readonly kind: 'webhid' | 'receiver' | 'mock';
  exchange(packet: Uint8Array, options?: TransferOptions): Promise<Uint8Array>;
  close(): Promise<void>;
}

export class ProtocolError extends Error {
  code: 'TIMEOUT' | 'DISCONNECTED' | 'PROTOCOL' | 'UNHANDLED' | 'UNSUPPORTED' | 'PERMISSION';
  constructor(code: ProtocolError['code'], message: string) {
    super(message);
    this.name = 'ProtocolError';
    this.code = code;
  }
}
