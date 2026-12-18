import { describe, expect, it } from 'vitest';
import {
  RECEIVER_PRODUCT_ID,
  RECEIVER_REPORT_ID,
  RECEIVER_USAGE,
  RECEIVER_USAGE_PAGE,
  RECEIVER_VENDOR_ID,
  ReceiverHidLink,
  buildReceiverReport,
  normalizeReceiverReport,
} from './receiver';
import type { HidDeviceLike } from './webhid';

function checksum(report: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < 19; i++) sum = (sum + report[i]) & 0xff;
  return sum;
}

class FakeReceiverDevice implements HidDeviceLike {
  vendorId = RECEIVER_VENDOR_ID;
  productId = RECEIVER_PRODUCT_ID;
  productName = 'MCHOSE 2.4G Wireless';
  opened = false;
  collections = [{ usagePage: RECEIVER_USAGE_PAGE, usage: RECEIVER_USAGE }];
  response = new Uint8Array(32).map((_, i) => (0xa0 + i) & 0xff);
  frames: Uint8Array[] = [];
  private listeners = new Set<(event: { data: DataView; reportId: number }) => void>();
  private written: Uint8Array[] = [];

  async open(): Promise<void> {
    this.opened = true;
  }
  async close(): Promise<void> {
    this.opened = false;
  }
  addEventListener(_type: 'inputreport', listener: (event: { data: DataView; reportId: number }) => void): void {
    this.listeners.add(listener);
  }
  removeEventListener(_type: 'inputreport', listener: (event: { data: DataView; reportId: number }) => void): void {
    this.listeners.delete(listener);
  }
  private emit(full: Uint8Array): void {
    const payload = full.slice(1);
    const data = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
    setTimeout(() => {
      for (const listener of this.listeners) listener({ data, reportId: RECEIVER_REPORT_ID });
    }, 0);
  }
  async sendReport(reportId: number, data: BufferSource): Promise<void> {
    if (reportId !== RECEIVER_REPORT_ID) throw new Error('bad report id');
    const body = data instanceof Uint8Array ? data : new Uint8Array(data as ArrayBuffer);
    const full = new Uint8Array(20);
    full[0] = RECEIVER_REPORT_ID;
    full.set(body.slice(0, 19), 1);
    this.frames.push(full);
    if (full[1] === 0x02) {
      this.written.push(full.slice(5, 19));
      this.emit(full);
      return;
    }
    if (full[1] === 0x42) {
      const seq = full[3];
      const block = this.response.slice(seq * 14, seq * 14 + 14);
      this.emit(buildReceiverReport(0x42, 3, seq, 14, block));
      return;
    }
    throw new Error('unexpected opcode');
  }
  writtenChunks(): Uint8Array[] {
    return this.written;
  }
}

describe('2.4G receiver Vial transport', () => {
  it('builds a 20-byte host report with report id and checksum', () => {
    const payload = Uint8Array.from({ length: 14 }, (_, i) => i + 1);
    const report = buildReceiverReport(0x02, 3, 2, 14, payload);
    expect(report).toHaveLength(20);
    expect(report[0]).toBe(RECEIVER_REPORT_ID);
    expect(report[1]).toBe(0x02);
    expect(report[2]).toBe(3);
    expect(report[3]).toBe(2);
    expect(report[4]).toBe(14);
    expect(report.slice(5, 19)).toEqual(payload);
    expect(report[19]).toBe(checksum(report));
  });

  it('normalizes a WebHID report and rejects bad checksums', () => {
    const payload = Uint8Array.from({ length: 14 }, (_, i) => i + 1);
    const full = buildReceiverReport(0x4a, 1, 0, 2, payload);
    const data = new DataView(full.buffer, 1, 19);
    expect(normalizeReceiverReport(RECEIVER_REPORT_ID, data)).toEqual(full);
    const corrupted = full.slice();
    corrupted[5] ^= 1;
    expect(normalizeReceiverReport(RECEIVER_REPORT_ID, new DataView(corrupted.buffer, 1, 19))).toBeNull();
  });

  it('sends three write chunks and reassembles three read chunks', async () => {
    const fake = new FakeReceiverDevice();
    const link = await ReceiverHidLink.open(fake);
    const request = Uint8Array.from({ length: 32 }, (_, i) => (0x20 + i) & 0xff);
    const reply = await link.exchange(request);
    expect(reply).toEqual(fake.response);
    expect(fake.frames).toHaveLength(6);
    expect(fake.frames.slice(0, 3).map((f) => [f[1], f[2], f[3]]))
      .toEqual([
        [0x02, 3, 0],
        [0x02, 3, 1],
        [0x02, 3, 2],
      ]);
    expect(fake.frames.slice(3).map((f) => [f[1], f[2], f[3]]))
      .toEqual([
        [0x42, 3, 0],
        [0x42, 3, 1],
        [0x42, 3, 2],
      ]);
    const joined = new Uint8Array(42);
    fake.writtenChunks().forEach((chunk, i) => joined.set(chunk, i * 14));
    expect(joined.slice(0, 32)).toEqual(request);
    await link.close();
  });

  it('rejects a device without the receiver 0xFF02 collection', async () => {
    const fake = new FakeReceiverDevice();
    fake.collections = [];
    await expect(ReceiverHidLink.open(fake)).rejects.toThrow('0xFF02');
  });
});
