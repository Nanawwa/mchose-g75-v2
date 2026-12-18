import { REPORT_SIZE } from './types';

export function packet(...bytes: number[]): Uint8Array {
  const out = new Uint8Array(REPORT_SIZE);
  out.set(bytes.slice(0, REPORT_SIZE).map((b) => b & 0xff));
  return out;
}

export function u16le(bytes: ArrayLike<number>, offset: number): number {
  return (bytes[offset] & 0xff) | ((bytes[offset + 1] & 0xff) << 8);
}

export function u32le(bytes: ArrayLike<number>, offset: number): number {
  return (
    ((bytes[offset] & 0xff) |
      ((bytes[offset + 1] & 0xff) << 8) |
      ((bytes[offset + 2] & 0xff) << 16) |
      ((bytes[offset + 3] & 0xff) << 24)) >>>
    0
  );
}

/** Read a little-endian u64 and format it as the 16-digit hex UID Vial tools print. */
export function readUidLe(bytes: ArrayLike<number>, offset: number): string {
  let out = '';
  for (let i = 7; i >= 0; i--) out += (bytes[offset + i] & 0xff).toString(16).padStart(2, '0');
  return out;
}

/** Write a 16-digit hex UID as little-endian bytes. */
export function writeUidLe(uid: string): Uint8Array {
  const clean = /^[0-9a-fA-F]{16}$/.test(uid) ? uid : '0000000000000000';
  const out = new Uint8Array(8);
  for (let i = 0; i < 8; i++) {
    out[i] = parseInt(clean.slice((7 - i) * 2, (7 - i) * 2 + 2), 16);
  }
  return out;
}

export function writeU16le(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
}

export function writeU32le(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
  bytes[offset + 2] = (value >>> 16) & 0xff;
  bytes[offset + 3] = (value >>> 24) & 0xff;
}

export function toHex(bytes: ArrayLike<number>, trim = false): string {
  let end = bytes.length;
  if (trim) {
    while (end > 0 && bytes[end - 1] === 0) end--;
  }
  const parts: string[] = [];
  for (let i = 0; i < end; i++) parts.push((bytes[i] & 0xff).toString(16).padStart(2, '0'));
  return parts.join(' ');
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Human label for a raw request, used by the frame log and error messages. */
export function describeRequest(bytes: Uint8Array): string {
  if (bytes[0] === 0xfe) {
    const labels: Record<number, string> = {
      0x00: 'VIAL_GET_PROTOCOL_VERSION',
      0x01: 'VIAL_GET_DEFINITION_SIZE',
      0x02: 'VIAL_GET_DEFINITION_PAGE',
      0x03: 'VIAL_GET_ENCODER',
    };
    return `Vial ${labels[bytes[1]] ?? `0x${(bytes[1] ?? 0).toString(16)}`}`;
  }
  switch (bytes[0]) {
    case 0x01:
      return 'VIA_GET_PROTOCOL_VERSION';
    case 0x04:
      return `VIA_GET_KEYCODE L${bytes[1]} (${bytes[2]},${bytes[3]})`;
    case 0x05:
      return `VIA_SET_KEYCODE L${bytes[1]} (${bytes[2]},${bytes[3]})`;
    case 0x11:
      return 'VIA_GET_LAYER_COUNT';
    case 0x14:
      return `VIA_GET_ENCODER L${bytes[1]} #${bytes[2]} ${bytes[3] ? 'CW' : 'CCW'}`;
    case 0x15:
      return `VIA_SET_ENCODER L${bytes[1]} #${bytes[2]} ${bytes[3] ? 'CW' : 'CCW'}`;
    case 0x07:
      return bytes[1] === 0x41
        ? `VIALRGB_SET_MODE id=${u16le(bytes, 2)}`
        : `VIA_CUSTOM_SET 0x${(bytes[1] ?? 0).toString(16)}`;
    case 0x08:
      switch (bytes[1]) {
        case 0x40:
          return 'VIALRGB_GET_INFO';
        case 0x41:
          return 'VIALRGB_GET_MODE';
        case 0x42:
          return `VIALRGB_GET_SUPPORTED >${u16le(bytes, 2)}`;
        default:
          return `VIA_CUSTOM_GET 0x${(bytes[1] ?? 0).toString(16)}`;
      }
    default:
      return `VIA 0x${(bytes[0] ?? 0).toString(16)}`;
  }
}
