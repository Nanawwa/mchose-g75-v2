import { delay, toHex } from './codec';
import {
  RECEIVER_PRODUCT_ID,
  RECEIVER_USAGE,
  RECEIVER_USAGE_PAGE,
  RECEIVER_VENDOR_ID,
  hasReceiverCollection,
  isReceiver,
} from './receiver';
import {
  G75_PRODUCT_ID,
  G75_VENDOR_ID,
  ProtocolError,
  RAW_USAGE_PAGE,
  RAW_USAGE,
  REPORT_SIZE,
  type Handshake,
  type RawHidLink,
} from './types';

/**
 * WebHID is not in every TypeScript DOM lib yet, so the few members this app
 * needs are described structurally. Only Chrome/Edge desktop expose
 * navigator.hid, and only in a secure context (https or localhost).
 */
export interface HidCollectionLike {
  usagePage: number;
  usage: number;
}

export interface HidDeviceLike {
  vendorId: number;
  productId: number;
  productName: string;
  serialNumber?: string;
  opened: boolean;
  collections: ReadonlyArray<HidCollectionLike>;
  open(): Promise<void>;
  close(): Promise<void>;
  sendReport(reportId: number, data: BufferSource): Promise<void>;
  addEventListener(type: 'inputreport', listener: (event: { data: DataView; reportId: number }) => void): void;
  removeEventListener(type: 'inputreport', listener: (event: { data: DataView; reportId: number }) => void): void;
}

export interface HidLike {
  requestDevice(options: { filters: Array<Record<string, number>>; exclusionFilters?: Array<Record<string, number>> }): Promise<HidDeviceLike[]>;
  getDevices(): Promise<HidDeviceLike[]>;
  addEventListener(type: 'connect' | 'disconnect', listener: (event: { device: HidDeviceLike }) => void): void;
  removeEventListener(type: 'connect' | 'disconnect', listener: (event: { device: HidDeviceLike }) => void): void;
}

export function getHid(): HidLike | undefined {
  if (typeof navigator === 'undefined') return undefined;
  return (navigator as unknown as { hid?: HidLike }).hid;
}

export function webHidSupported(): boolean {
  return !!getHid();
}

export function hasRawCollection(device: HidDeviceLike): boolean {
  return device.collections.some((c) => c.usagePage === RAW_USAGE_PAGE);
}

export function isG75(device: { vendorId: number; productId: number }): boolean {
  return device.vendorId === G75_VENDOR_ID && device.productId === G75_PRODUCT_ID;
}

/** Devices the user has already granted through the browser chooser. */
export async function listGrantedG75Devices(): Promise<HidDeviceLike[]> {
  const hid = getHid();
  if (!hid) return [];
  try {
    return (await hid.getDevices()).filter(
      (d) => (isG75(d) && hasRawCollection(d)) || (isReceiver(d) && hasReceiverCollection(d)),
    );
  } catch {
    return [];
  }
}

/**
 * Ask the browser to show the HID device chooser. Must be called from a user
 * gesture. Resolves with either the wired G75 V2 raw collection (0xFF60) or
 * the G75 2.4G receiver vendor collection (41E4:2001 / 0xFF02).
 */
export async function requestG75Device(): Promise<HidDeviceLike> {
  const hid = getHid();
  if (!hid) {
    throw new ProtocolError(
      'UNSUPPORTED',
      '当前浏览器不支持 WebHID。请使用桌面版 Chrome / Edge（HTTPS 或 localhost）连接真实设备，或继续使用演示设备。',
    );
  }

  /* Reuse an already-granted configuration collection so a reconnect does not
   * need the chooser again. Prefer the wired 0xFF60 collection when both are
   * connected; Chromium exposes the G75's keyboard interface and config
   * collection as separate WebHID devices with the same VID/PID. */
  try {
    const granted = (await hid.getDevices()).filter(
      (d) => (isG75(d) && hasRawCollection(d)) || (isReceiver(d) && hasReceiverCollection(d)),
    );
    const wired = granted.find((d) => isG75(d) && hasRawCollection(d));
    if (wired) return wired;
    const wireless = granted.find((d) => isReceiver(d) && hasReceiverCollection(d));
    if (wireless) return wireless;
  } catch {
    /* fall through to the chooser */
  }

  let devices: HidDeviceLike[];
  try {
    devices = await hid.requestDevice({
      filters: [
        {
          vendorId: G75_VENDOR_ID,
          productId: G75_PRODUCT_ID,
          usagePage: RAW_USAGE_PAGE,
          usage: RAW_USAGE,
        },
        {
          vendorId: RECEIVER_VENDOR_ID,
          productId: RECEIVER_PRODUCT_ID,
          usagePage: RECEIVER_USAGE_PAGE,
          usage: RECEIVER_USAGE,
        },
      ],
    });
  } catch (err) {
    const name = (err as { name?: string })?.name ?? '';
    if (name === 'NotFoundError') {
      throw new ProtocolError(
        'UNSUPPORTED',
        '没有选择设备。请确认键盘已通过 USB 有线连接，或已插上 G75 2.4G 接收器，并在弹窗中选择对应设备。',
      );
    }
    throw new ProtocolError('PERMISSION', `浏览器拒绝访问 HID 设备：${describeError(err)}`);
  }
  if (devices.length === 0) {
    throw new ProtocolError('UNSUPPORTED', '没有选择设备。');
  }
  const wired = devices.find((d) => isG75(d) && hasRawCollection(d));
  if (wired) return wired;
  const wireless = devices.find((d) => isReceiver(d) && hasReceiverCollection(d));
  if (wireless) return wireless;
  const first = devices[0];
  if (!isG75(first) && !isReceiver(first)) {
    throw new ProtocolError(
      'UNSUPPORTED',
      `所选设备不是 G75 V2（收到 ${first.vendorId.toString(16)}:${first.productId.toString(16)}）。`,
    );
  }
  throw new ProtocolError(
    'UNSUPPORTED',
    '所选设备没有可用的配置集合：有线需要 0xFF60 原始 HID，2.4G 需要接收器的 0xFF02 厂商 HID。请确认固件包含 Vial / RF 桥。',
  );
}

function describeError(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

/**
 * Ask the browser specifically for the G75 2.4G receiver vendor collection.
 * Useful when the wired keyboard is also connected and the chooser would
 * otherwise prefer it.
 */
export async function requestReceiverDevice(): Promise<HidDeviceLike> {
  const hid = getHid();
  if (!hid) {
    throw new ProtocolError(
      'UNSUPPORTED',
      '当前浏览器不支持 WebHID。请使用桌面版 Chrome / Edge（HTTPS 或 localhost）连接真实设备。',
    );
  }
  try {
    const granted = (await hid.getDevices()).find((d) => isReceiver(d) && hasReceiverCollection(d));
    if (granted) return granted;
  } catch {
    /* fall through to the chooser */
  }
  let devices: HidDeviceLike[];
  try {
    devices = await hid.requestDevice({
      filters: [
        {
          vendorId: RECEIVER_VENDOR_ID,
          productId: RECEIVER_PRODUCT_ID,
          usagePage: RECEIVER_USAGE_PAGE,
          usage: RECEIVER_USAGE,
        },
      ],
    });
  } catch (err) {
    const name = (err as { name?: string })?.name ?? '';
    if (name === 'NotFoundError') {
      throw new ProtocolError('UNSUPPORTED', '没有选择 2.4G 接收器。请插上 G75 接收器并在弹窗中选择 MCHOSE 2.4G Wireless。');
    }
    throw new ProtocolError('PERMISSION', `浏览器拒绝访问 HID 设备：${describeError(err)}`);
  }
  const receiver = devices.find((d) => isReceiver(d) && hasReceiverCollection(d));
  if (!receiver) {
    throw new ProtocolError(
      'UNSUPPORTED',
      '所选设备不是 G75 的 2.4G 接收器（需要 41E4:2001 的 0xFF02 厂商 HID 集合）。',
    );
  }
  return receiver;
}

/**
 * Turn a WebHID input report into a 32-byte Vial reply.
 * Some HID stacks prepend the report id byte. Stale endpoint buffers are all
 * 0x00 or all 0xFF and are ignored, matching the Python probe.
 */
export function normalizeInputReport(data: DataView | ArrayBuffer | Uint8Array): Uint8Array | null {
  let bytes: Uint8Array;
  if (data instanceof Uint8Array) {
    bytes = data.slice();
  } else if (data instanceof ArrayBuffer) {
    bytes = new Uint8Array(data.slice(0));
  } else {
    bytes = new Uint8Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
  }
  if (bytes.length === REPORT_SIZE + 1 && bytes[0] === 0x00) bytes = bytes.slice(1);
  if (bytes.length > REPORT_SIZE) bytes = bytes.slice(0, REPORT_SIZE);
  if (bytes.length < REPORT_SIZE) {
    const padded = new Uint8Array(REPORT_SIZE);
    padded.set(bytes);
    bytes = padded;
  }
  let stale = true;
  for (const b of bytes) {
    if (b !== 0x00 && b !== 0xff) {
      stale = false;
      break;
    }
  }
  return stale ? null : bytes;
}

/**
 * Raw HID link over WebHID.
 *
 * Firmware quirk from port_g75v2/vial_probe_windows.py: the SMK raw-HID path
 * re-arms OUT only after the previous IN completes, so the first request after
 * opening waits ~150 ms and every retry backs off ~300 ms. Requests are fully
 * serialized and every request waits for its input report.
 */
export class WebHidLink implements RawHidLink {
  readonly kind = 'webhid' as const;
  private device: HidDeviceLike;
  private queue: Uint8Array[] = [];
  private waiter: {
    resolve: (data: Uint8Array) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;
  private tail: Promise<void> = Promise.resolve();
  private talked = false;
  private closed = false;
  private onInput = (event: { data: DataView; reportId: number }) => {
    const raw = normalizeInputReport(event.data);
    if (!raw) return;
    if (this.waiter) {
      const waiter = this.waiter;
      this.waiter = null;
      clearTimeout(waiter.timer);
      waiter.resolve(raw);
    } else {
      this.queue.push(raw);
      if (this.queue.length > 8) this.queue.shift();
    }
  };

  private constructor(device: HidDeviceLike) {
    this.device = device;
  }

  static async open(device: HidDeviceLike): Promise<WebHidLink> {
    if (!hasRawCollection(device)) {
      throw new ProtocolError('UNSUPPORTED', '设备没有 0xFF60 原始 HID 集合。');
    }
    const link = new WebHidLink(device);
    try {
      if (!device.opened) await device.open();
    } catch (err) {
      throw new ProtocolError('PERMISSION', `无法打开 HID 设备：${describeError(err)}`);
    }
    device.addEventListener('inputreport', link.onInput);
    return link;
  }

  private drain(): void {
    this.queue.length = 0;
  }

  private sendOnce(packetBytes: Uint8Array, timeoutMs: number): Promise<Uint8Array> {
    return new Promise<Uint8Array>((resolve, reject) => {
      if (this.closed) {
        reject(new ProtocolError('DISCONNECTED', '设备连接已关闭。'));
        return;
      }
      const timer = setTimeout(() => {
        if (this.waiter && this.waiter.timer === timer) this.waiter = null;
        reject(new ProtocolError('TIMEOUT', '设备未在超时时间内回复。'));
      }, timeoutMs);
      this.waiter = { resolve, reject, timer };
      const data = new Uint8Array(REPORT_SIZE);
      data.set(packetBytes.slice(0, REPORT_SIZE));
      this.device
        .sendReport(0, data)
        .then(() => {
          this.talked = true;
        })
        .catch((err) => {
          if (this.waiter && this.waiter.timer === timer) {
            this.waiter = null;
            clearTimeout(timer);
          }
          reject(new ProtocolError('DISCONNECTED', `发送报告失败：${describeError(err)}`));
        });
    });
  }

  exchange(packetBytes: Uint8Array, options?: { timeoutMs?: number }): Promise<Uint8Array> {
    const timeoutMs = options?.timeoutMs ?? 650;
    const run = async (): Promise<Uint8Array> => {
      let lastError: Error | null = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        if (attempt === 0 && this.talked) await delay(14);
        else await delay(attempt === 0 ? 150 : 300);
        if (this.closed) throw new ProtocolError('DISCONNECTED', '设备连接已关闭。');
        this.drain();
        try {
          return await this.sendOnce(packetBytes, timeoutMs);
        } catch (err) {
          lastError = err instanceof Error ? err : new Error(String(err));
          if (lastError instanceof ProtocolError && lastError.code === 'DISCONNECTED') break;
        }
      }
      if (lastError instanceof ProtocolError) throw lastError;
      throw new ProtocolError(
        'TIMEOUT',
        `设备没有回复请求 [${toHex(packetBytes.slice(0, 8), true)}]（已重试 3 次）。`,
      );
    };
    const next = this.tail.then(run, run);
    this.tail = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.device.removeEventListener('inputreport', this.onInput);
    if (this.waiter) {
      const waiter = this.waiter;
      this.waiter = null;
      clearTimeout(waiter.timer);
      waiter.reject(new ProtocolError('DISCONNECTED', '设备连接已关闭。'));
    }
    try {
      if (this.device.opened) await this.device.close();
    } catch {
      // Closing a physically removed device can fail; nothing useful to do.
    }
  }
}

export type { Handshake };
