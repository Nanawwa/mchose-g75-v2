import { delay } from './codec';
import { ProtocolError, REPORT_SIZE, type RawHidLink, type TransferOptions } from './types';
import type { HidDeviceLike } from './webhid';

/**
 * MCHOSE 2.4G receiver vendor collection.
 *
 * The receiver enumerates as 41E4:2001 with a vendor HID collection on
 * usage page 0xFF02 (report id 0x13). Each host report is 20 bytes including
 * the report id, carried by the dongle as a stock RF 0x08 container.
 *
 * Firmware bridge (aula_rf.c):
 *   - opcode 0x02, count 3, seq 0..2: write 14-byte Vial chunks; each chunk
 *     is echoed as an ack, and seq 2 runs via_process_packet().
 *   - opcode 0x42, count 3, seq 0..2: return the three response chunks.
 *
 * This file is deliberately independent of the wired 0xFF60 WebHidLink: it
 * only returns the same 32-byte Vial request/response contract.
 */
export const RECEIVER_VENDOR_ID = 0x41e4;
export const RECEIVER_PRODUCT_ID = 0x2001;
export const RECEIVER_USAGE_PAGE = 0xff02;
export const RECEIVER_USAGE = 0x0002;
export const RECEIVER_REPORT_ID = 0x13;

const HOST_REPORT_SIZE = 20;
const CHUNK_SIZE = 14;
const CHUNKS = 3;
const WRITE_OPCODE = 0x02;
const READ_OPCODE = 0x42;

export function isReceiver(device: { vendorId: number; productId: number }): boolean {
  return device.vendorId === RECEIVER_VENDOR_ID && device.productId === RECEIVER_PRODUCT_ID;
}

export function hasReceiverCollection(device: HidDeviceLike): boolean {
  return device.collections.some((c) => c.usagePage === RECEIVER_USAGE_PAGE);
}

function pad14(bytes: Uint8Array): Uint8Array {
  if (bytes.length === CHUNK_SIZE) return bytes;
  const out = new Uint8Array(CHUNK_SIZE);
  out.set(bytes.slice(0, CHUNK_SIZE));
  return out;
}

/** Build the 20-byte numbered host report, checksum included. */
export function buildReceiverReport(
  opcode: number,
  count: number,
  seq: number,
  length: number,
  payload?: Uint8Array,
): Uint8Array {
  const report = new Uint8Array(HOST_REPORT_SIZE);
  report[0] = RECEIVER_REPORT_ID;
  report[1] = opcode;
  report[2] = count;
  report[3] = seq;
  report[4] = length;
  if (payload && payload.length > 0) report.set(payload.slice(0, CHUNK_SIZE), 5);
  let sum = 0;
  for (let i = 0; i < 19; i++) sum = (sum + report[i]) & 0xff;
  report[19] = sum;
  return report;
}

/**
 * Normalise one WebHID input report. Chrome gives the data without the report
 * id; some stacks include it. Only 0x13 reports with a valid host checksum are
 * accepted.
 */
export function normalizeReceiverReport(reportId: number, data: DataView | ArrayBuffer | Uint8Array): Uint8Array | null {
  let bytes: Uint8Array;
  if (data instanceof Uint8Array) bytes = data.slice();
  else if (data instanceof ArrayBuffer) bytes = new Uint8Array(data.slice(0));
  else bytes = new Uint8Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));

  if (reportId !== RECEIVER_REPORT_ID && !(bytes.length >= 20 && bytes[0] === RECEIVER_REPORT_ID)) {
    return null;
  }
  if (bytes.length === 20 && bytes[0] === RECEIVER_REPORT_ID) bytes = bytes.slice(1);
  if (bytes.length < 19) return null;

  const report = new Uint8Array(HOST_REPORT_SIZE);
  report[0] = RECEIVER_REPORT_ID;
  report.set(bytes.slice(0, 19), 1);
  let sum = 0;
  for (let i = 0; i < 19; i++) sum = (sum + report[i]) & 0xff;
  if (sum !== report[19]) return null;
  return report;
}

function reportMatches(report: Uint8Array, opcode: number, seq: number): boolean {
  return report[1] === opcode && report[3] === seq;
}

type Waiter = {
  match: (report: Uint8Array) => boolean;
  resolve: (report: Uint8Array) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

/**
 * RawHidLink over the 2.4G receiver's vendor collection. One exchange turns a
 * 32-byte Vial packet into three 14-byte chunks and reads it back as three
 * response chunks.
 */
export class ReceiverHidLink implements RawHidLink {
  readonly kind = 'receiver' as const;
  private device: HidDeviceLike;
  private queue: Uint8Array[] = [];
  private waiter: Waiter | null = null;
  private tail: Promise<void> = Promise.resolve();
  private closed = false;

  private onInput = (event: { data: DataView; reportId: number }) => {
    const report = normalizeReceiverReport(event.reportId, event.data);
    if (!report) return;
    if (this.waiter && this.waiter.match(report)) {
      const waiter = this.waiter;
      this.waiter = null;
      clearTimeout(waiter.timer);
      waiter.resolve(report);
      return;
    }
    this.queue.push(report);
    if (this.queue.length > 16) this.queue.shift();
  };

  private constructor(device: HidDeviceLike) {
    this.device = device;
  }

  static async open(device: HidDeviceLike): Promise<ReceiverHidLink> {
    if (!hasReceiverCollection(device)) {
      throw new ProtocolError('UNSUPPORTED', '设备没有 2.4G 接收器的 0xFF02 厂商 HID 集合。');
    }
    const link = new ReceiverHidLink(device);
    try {
      if (!device.opened) await device.open();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new ProtocolError('PERMISSION', `无法打开 2.4G 接收器 HID 设备：${message}`);
    }
    device.addEventListener('inputreport', link.onInput);
    return link;
  }

  private clearQueue(): void {
    this.queue.length = 0;
  }

  private waitFor(match: (report: Uint8Array) => boolean, timeoutMs: number): Promise<Uint8Array> {
    const queued = this.queue.findIndex(match);
    if (queued >= 0) {
      const [report] = this.queue.splice(queued, 1);
      return Promise.resolve(report);
    }
    if (this.closed) return Promise.reject(new ProtocolError('DISCONNECTED', '接收器连接已关闭。'));
    if (this.waiter) return Promise.reject(new ProtocolError('PROTOCOL', '接收器链路存在并发请求。'));
    return new Promise<Uint8Array>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.waiter && this.waiter.timer === timer) this.waiter = null;
        reject(new ProtocolError('TIMEOUT', '2.4G 接收器在超时时间内没有回复。'));
      }, timeoutMs);
      this.waiter = { match, resolve, reject, timer };
    });
  }

  private async sendReport(report: Uint8Array): Promise<void> {
    if (this.closed) throw new ProtocolError('DISCONNECTED', '接收器连接已关闭。');
    // WebHID's sendReport takes the report id separately; the data is the
    // 19 bytes that follow it in the 20-byte host frame.
    await this.device.sendReport(RECEIVER_REPORT_ID, report.slice(1));
  }

  /**
   * The RF link occasionally drops the first reply after a write burst (the
   * module is still draining its TX path, or a status frame wins the gate).
   * Retry each individual chunk instead of re-sending the Vial command.
   */
  private async sendWriteChunk(seq: number, payload: Uint8Array, timeoutMs: number): Promise<void> {
    let lastError: Error | null = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      await this.sendReport(buildReceiverReport(WRITE_OPCODE, CHUNKS, seq, CHUNK_SIZE, payload));
      try {
        const ack = await this.waitFor((r) => reportMatches(r, WRITE_OPCODE, seq), timeoutMs);
        if (ack.length !== HOST_REPORT_SIZE) {
          throw new ProtocolError('PROTOCOL', `写分块 ${seq} 回执长度异常。`);
        }
        return;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        if (lastError instanceof ProtocolError && lastError.code === 'DISCONNECTED') break;
        await delay(10 + attempt * 20);
      }
    }
    if (lastError instanceof ProtocolError) throw lastError;
    throw new ProtocolError('TIMEOUT', `写分块 ${seq} 没有收到回执。`);
  }

  private async readResponseChunk(seq: number, timeoutMs: number): Promise<Uint8Array> {
    let lastError: Error | null = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      await this.sendReport(buildReceiverReport(READ_OPCODE, CHUNKS, seq, CHUNK_SIZE));
      try {
        return await this.waitFor((r) => reportMatches(r, READ_OPCODE, seq), timeoutMs);
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        if (lastError instanceof ProtocolError && lastError.code === 'DISCONNECTED') break;
        await delay(15 + attempt * 25);
      }
    }
    if (lastError instanceof ProtocolError) throw lastError;
    throw new ProtocolError('TIMEOUT', `读分块 ${seq} 没有收到回复。`);
  }

  private async exchangeOnce(message: Uint8Array, stepTimeoutMs: number): Promise<Uint8Array> {
    if (message.length !== REPORT_SIZE) {
      throw new ProtocolError('PROTOCOL', `Vial 报文长度异常：${message.length}，期望 ${REPORT_SIZE}。`);
    }

    // Write the 32-byte Vial request as three 14-byte chunks. The firmware
    // echoes each chunk; the final echo means it reached seq 2.
    for (let seq = 0; seq < CHUNKS; seq++) {
      const payload = pad14(message.slice(seq * CHUNK_SIZE, seq * CHUNK_SIZE + CHUNK_SIZE));
      await this.sendWriteChunk(seq, payload, stepTimeoutMs);
    }

    // Read back the 32-byte response. The firmware returns 14 bytes per
    // opcode 0x42 request; only the first 32 bytes are a Vial reply.
    const response = new Uint8Array(CHUNKS * CHUNK_SIZE);
    for (let seq = 0; seq < CHUNKS; seq++) {
      const report = await this.readResponseChunk(seq, stepTimeoutMs);
      response.set(report.slice(5, 5 + CHUNK_SIZE), seq * CHUNK_SIZE);
    }
    return response.slice(0, REPORT_SIZE);
  }

  exchange(packet: Uint8Array, options?: TransferOptions): Promise<Uint8Array> {
    const stepTimeoutMs = Math.max(500, options?.timeoutMs ?? 900);
    const run = async (): Promise<Uint8Array> => {
      let lastError: Error | null = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        if (this.closed) throw new ProtocolError('DISCONNECTED', '接收器连接已关闭。');
        this.clearQueue();
        await delay(attempt === 0 ? 12 : 120);
        try {
          return await this.exchangeOnce(packet, stepTimeoutMs);
        } catch (err) {
          lastError = err instanceof Error ? err : new Error(String(err));
          if (lastError instanceof ProtocolError && lastError.code === 'DISCONNECTED') break;
        }
      }
      if (lastError instanceof ProtocolError) throw lastError;
      throw new ProtocolError('TIMEOUT', '2.4G 接收器没有返回完整的 Vial 报文。');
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
      waiter.reject(new ProtocolError('DISCONNECTED', '接收器连接已关闭。'));
    }
    this.queue.length = 0;
    try {
      if (this.device.opened) await this.device.close();
    } catch {
      // A removed receiver can make close fail; there is nothing to recover.
    }
  }
}
