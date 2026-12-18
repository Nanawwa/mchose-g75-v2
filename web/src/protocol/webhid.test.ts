import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestG75Device, requestReceiverDevice } from './webhid';
import { G75_PRODUCT_ID, G75_VENDOR_ID, RAW_USAGE, RAW_USAGE_PAGE } from './types';
import { RECEIVER_PRODUCT_ID, RECEIVER_USAGE, RECEIVER_USAGE_PAGE, RECEIVER_VENDOR_ID } from './receiver';

const keyboardInterface = {
  vendorId: G75_VENDOR_ID,
  productId: G75_PRODUCT_ID,
  productName: 'MCHOSE G75 V2',
  opened: false,
  collections: [
    { usagePage: 0x000c, usage: 0x0001 },
    { usagePage: 0xff00, usage: 0x0001 },
  ],
  open: async () => {},
  close: async () => {},
  sendReport: async () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
};

const rawInterface = {
  vendorId: G75_VENDOR_ID,
  productId: G75_PRODUCT_ID,
  productName: 'MCHOSE G75 V2',
  opened: false,
  collections: [{ usagePage: RAW_USAGE_PAGE, usage: RAW_USAGE }],
  open: async () => {},
  close: async () => {},
  sendReport: async () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
};

const receiverInterface = {
  vendorId: RECEIVER_VENDOR_ID,
  productId: RECEIVER_PRODUCT_ID,
  productName: 'MCHOSE 2.4G Wireless',
  opened: false,
  collections: [{ usagePage: RECEIVER_USAGE_PAGE, usage: RECEIVER_USAGE }],
  open: async () => {},
  close: async () => {},
  sendReport: async () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
};

function stubHid(overrides: Record<string, unknown>) {
  vi.stubGlobal('navigator', {
    hid: {
      getDevices: vi.fn(async () => []),
      requestDevice: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      ...overrides,
    },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('requestG75Device raw collection selection', () => {
  it('reuses a granted raw device instead of the keyboard interface', async () => {
    const requestDevice = vi.fn();
    stubHid({
      getDevices: vi.fn(async () => [keyboardInterface, rawInterface]),
      requestDevice,
    });

    const device = await requestG75Device();

    expect(device).toBe(rawInterface);
    expect(requestDevice).not.toHaveBeenCalled();
  });

  it('filters the chooser to wired 0xFF60 and 2.4G receiver 0xFF02, then picks the raw device', async () => {
    const requestDevice = vi.fn(async () => [keyboardInterface, rawInterface]);
    stubHid({ requestDevice });

    const device = await requestG75Device();

    expect(requestDevice).toHaveBeenCalledWith({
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
    expect(device).toBe(rawInterface);
  });

  it('reuses a granted 2.4G receiver collection when the wired interface is absent', async () => {
    const requestDevice = vi.fn();
    stubHid({
      getDevices: vi.fn(async () => [receiverInterface]),
      requestDevice,
    });

    const device = await requestG75Device();

    expect(device).toBe(receiverInterface);
    expect(requestDevice).not.toHaveBeenCalled();
  });

  it('picks the receiver from the chooser when no wired raw collection is selected', async () => {
    const requestDevice = vi.fn(async () => [receiverInterface]);
    stubHid({ requestDevice });

    const device = await requestG75Device();

    expect(device).toBe(receiverInterface);
  });

  it('requests only the 2.4G receiver when explicitly asked', async () => {
    const requestDevice = vi.fn(async () => [receiverInterface]);
    stubHid({ requestDevice });

    const device = await requestReceiverDevice();

    expect(requestDevice).toHaveBeenCalledWith({
      filters: [
        {
          vendorId: RECEIVER_VENDOR_ID,
          productId: RECEIVER_PRODUCT_ID,
          usagePage: RECEIVER_USAGE_PAGE,
          usage: RECEIVER_USAGE,
        },
      ],
    });
    expect(device).toBe(receiverInterface);
  });

  it('reuses an already granted 2.4G receiver for the explicit receiver request', async () => {
    const requestDevice = vi.fn();
    stubHid({ getDevices: vi.fn(async () => [receiverInterface]), requestDevice });

    expect(await requestReceiverDevice()).toBe(receiverInterface);
    expect(requestDevice).not.toHaveBeenCalled();
  });
});
