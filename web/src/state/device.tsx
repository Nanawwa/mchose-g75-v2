import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  clampByte,
  effectById,
  type LightingInfo,
  type LightingMode,
} from '../data/effects';
import { KC, keycodeInfo } from '../data/keycodes';
import {
  DEFAULT_ENCODERS,
  defaultLayerMap,
  type LayerMap,
} from '../data/layers';
import { KEY_POSITIONS, WHEEL_PRESS } from '../data/layout';
import {
  DEFAULT_SIDE_LIGHT,
  type SideLightState,
} from '../data/sideLight';
import { normalizeMacros, type Macro } from '../data/macros';
import { normalizeMockState, MockRawLink, createDefaultMockState, type MockFirmwareState } from '../protocol/mockFirmware';
import { VialClient } from '../protocol/vialClient';
import { ReceiverHidLink, isReceiver } from '../protocol/receiver';
import {
  WebHidLink,
  getHid,
  listGrantedG75Devices,
  requestG75Device,
  requestReceiverDevice,
  webHidSupported as detectWebHid,
  type HidDeviceLike,
} from '../protocol/webhid';
import type { EncoderValues, FrameLog, Handshake } from '../protocol/types';
import { useToast } from './toast';

const MOCK_KEY = 'g75v2.webdriver.mock.v1';
const SIDE_KEY = 'g75v2.webdriver.side.v1';
const MACROS_KEY = 'g75v2.webdriver.macros.v1';
const CONNECTION_SLOTS = 8;

export type TransportKind = 'mock' | 'webhid' | 'receiver';

/** Wired 0xFF60 and the 2.4G receiver bridge both write through Vial. */
export function isWritableTransport(transport: TransportKind | null): boolean {
  return transport === 'webhid' || transport === 'receiver';
}
export type ConnectionStatus = 'connecting' | 'connected' | 'error' | 'disconnected';
export type AssignTarget = 'key' | 'ccw' | 'cw';

export interface ConnectionInfo {
  status: ConnectionStatus;
  transport: TransportKind | null;
  handshake: Handshake | null;
  productName: string;
  serial: string;
  error: string | null;
}

export interface ActivityEntry {
  id: number;
  at: number;
  kind: 'info' | 'success' | 'error' | 'write';
  text: string;
}

interface DeviceContextValue {
  connection: ConnectionInfo;
  connecting: boolean;
  lastError: string | null;
  webHidSupported: boolean;
  writeEnabled: boolean;
  canWrite: boolean;
  activeLayer: number;
  layerCount: number;
  layers: Array<LayerMap | null>;
  encoders: Array<EncoderValues | null>;
  layerLoading: boolean[];
  layerErrors: Array<string | null>;
  lighting: LightingMode | null;
  lightingInfo: LightingInfo | null;
  supportedEffects: number[];
  lightingError: string | null;
  sideLight: SideLightState;
  macros: Macro[];
  activity: ActivityEntry[];
  selectLayer: (layer: number) => void;
  loadLayer: (layer: number) => Promise<void>;
  loadEncoder: (layer: number) => Promise<void>;
  assignKeycode: (
    layer: number,
    row: number,
    col: number,
    code: number,
    target?: AssignTarget,
  ) => Promise<boolean>;
  resetLayer: (layer: number) => Promise<boolean>;
  applyLighting: (mode: LightingMode) => Promise<boolean>;
  refreshLighting: () => Promise<boolean>;
  connectMock: () => Promise<void>;
  connectHid: () => Promise<void>;
  connectReceiver: () => Promise<void>;
  disconnect: () => Promise<void>;
  setWriteEnabled: (enabled: boolean) => void;
  updateSideLight: (patch: Partial<SideLightState>) => void;
  resetSideLight: () => void;
  readSideLight: () => Promise<boolean>;
  applySideLight: (state?: SideLightState) => Promise<boolean>;
  setMacros: (next: Macro[]) => void;
  clearLocalData: () => Promise<void>;
  exportLocalData: () => Record<string, unknown>;
  getFrames: () => FrameLog[];
}

const DeviceContext = createContext<DeviceContextValue | null>(null);

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private mode / quota: the app still works for this session.
  }
}

function removeStorage(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

function loadStoredMockState(): MockFirmwareState {
  const raw = readStorage(MOCK_KEY);
  if (!raw) return createDefaultMockState();
  try {
    return normalizeMockState(JSON.parse(raw));
  } catch {
    return createDefaultMockState();
  }
}

function loadStoredSideLight(): SideLightState {
  const raw = readStorage(SIDE_KEY);
  if (!raw) return { ...DEFAULT_SIDE_LIGHT };
  try {
    const p = JSON.parse(raw) as Partial<SideLightState>;
    return {
      mode: Number.isInteger(p.mode) && p.mode! >= 0 && p.mode! <= 4 ? p.mode! : DEFAULT_SIDE_LIGHT.mode,
      brightness:
        Number.isInteger(p.brightness) && p.brightness! >= 0 && p.brightness! <= 9
          ? p.brightness!
          : DEFAULT_SIDE_LIGHT.brightness,
      speed: Number.isInteger(p.speed) && p.speed! >= 0 && p.speed! <= 4 ? p.speed! : DEFAULT_SIDE_LIGHT.speed,
      color: Number.isInteger(p.color) && p.color! >= 0 && p.color! <= 6 ? p.color! : DEFAULT_SIDE_LIGHT.color,
    };
  } catch {
    return { ...DEFAULT_SIDE_LIGHT };
  }
}

function loadStoredMacros(): Macro[] {
  const raw = readStorage(MACROS_KEY);
  if (!raw) return [];
  try {
    return normalizeMacros(JSON.parse(raw));
  } catch {
    return [];
  }
}

const IDLE_CONNECTION: ConnectionInfo = {
  status: 'disconnected',
  transport: null,
  handshake: null,
  productName: 'MCHOSE G75 V2',
  serial: '',
  error: null,
};

const INITIAL_CONNECTION: ConnectionInfo = {
  status: 'connecting',
  transport: null,
  handshake: null,
  productName: 'MCHOSE G75 V2',
  serial: '',
  error: null,
};

interface LightingBootstrap {
  info: LightingInfo | null;
  supported: number[];
  mode: LightingMode | null;
  error: string | null;
  infoOk: boolean;
}

export function DeviceProvider({ children }: { children: ReactNode }) {
  const toast = useToast();

  const [connection, setConnectionState] = useState<ConnectionInfo>(INITIAL_CONNECTION);
  const connectionRef = useRef(connection);

  const [layers, setLayersState] = useState<Array<LayerMap | null>>(() => new Array(CONNECTION_SLOTS).fill(null));
  const layersRef = useRef(layers);
  const [encoders, setEncodersState] = useState<Array<EncoderValues | null>>(() => new Array(CONNECTION_SLOTS).fill(null));
  const encodersRef = useRef(encoders);
  const [layerLoading, setLayerLoadingState] = useState<boolean[]>(() => new Array(CONNECTION_SLOTS).fill(false));
  const layerLoadingRef = useRef(layerLoading);
  const [layerErrors, setLayerErrorsState] = useState<Array<string | null>>(() => new Array(CONNECTION_SLOTS).fill(null));
  const [activeLayer, setActiveLayerState] = useState(0);
  const activeLayerRef = useRef(0);

  const [lighting, setLightingState] = useState<LightingMode | null>(null);
  const lightingRef = useRef<LightingMode | null>(null);
  const [lightingInfo, setLightingInfoState] = useState<LightingInfo | null>(null);
  const [supportedEffects, setSupportedEffectsState] = useState<number[]>([]);
  const supportedEffectsRef = useRef<number[]>([]);
  const [lightingError, setLightingErrorState] = useState<string | null>(null);

  const [sideLight, setSideLightState] = useState<SideLightState>(loadStoredSideLight);
  const sideLightRef = useRef(sideLight);
  const [macros, setMacrosState] = useState<Macro[]>(loadStoredMacros);
  const macrosRef = useRef(macros);

  const [writeEnabled, setWriteEnabledState] = useState(false);
  const writeEnabledRef = useRef(false);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const activityId = useRef(1);
  const [connecting, setConnecting] = useState(false);
  const connectingRef = useRef(false);
  const [lastError, setLastError] = useState<string | null>(null);

  const clientRef = useRef<VialClient | null>(null);
  const mockRef = useRef<MockRawLink | null>(null);
  const hidDeviceRef = useRef<HidDeviceLike | null>(null);
  const connectMockRef = useRef<() => Promise<void>>(async () => {});
  const hidDisconnectRef = useRef<() => void>(() => {});
  const [hidSupported] = useState(() => detectWebHid());

  function log(kind: ActivityEntry['kind'], text: string) {
    const entry: ActivityEntry = { id: activityId.current++, at: Date.now(), kind, text };
    setActivity((prev) => [entry, ...prev].slice(0, 60));
  }

  function commitConnection(next: ConnectionInfo) {
    connectionRef.current = next;
    setConnectionState(next);
  }

  function commitLayers(next: Array<LayerMap | null>) {
    layersRef.current = next;
    setLayersState(next);
  }

  function commitEncoders(next: Array<EncoderValues | null>) {
    encodersRef.current = next;
    setEncodersState(next);
  }

  function commitLoading(next: boolean[]) {
    layerLoadingRef.current = next;
    setLayerLoadingState(next);
  }

  function commitLighting(next: LightingMode | null) {
    lightingRef.current = next;
    setLightingState(next);
  }

  function commitSupported(next: number[]) {
    supportedEffectsRef.current = next;
    setSupportedEffectsState(next);
  }

  function commitWriteEnabled(next: boolean) {
    writeEnabledRef.current = next;
    setWriteEnabledState(next);
  }

  function persistMock() {
    if (mockRef.current) writeStorage(MOCK_KEY, JSON.stringify(mockRef.current.snapshot()));
  }

  function persistSideLight(next: SideLightState) {
    sideLightRef.current = next;
    setSideLightState(next);
    writeStorage(SIDE_KEY, JSON.stringify(next));
  }

  function commitMacros(next: Macro[]) {
    macrosRef.current = next;
    setMacrosState(next);
    writeStorage(MACROS_KEY, JSON.stringify(next));
  }

  function writeGate(): { ok: boolean; reason: string } {
    if (!clientRef.current) return { ok: false, reason: '设备未连接，请先连接 G75 V2。' };
    if (isWritableTransport(connectionRef.current.transport) && !writeEnabledRef.current) {
      return { ok: false, reason: '写入保护已开启：请先在顶部解锁「允许写入设备」，再修改键位或灯效。' };
    }
    return { ok: true, reason: '' };
  }

  async function disposeCurrent() {
    const client = clientRef.current;
    clientRef.current = null;
    mockRef.current = null;
    hidDeviceRef.current = null;
    if (client) {
      try {
        await client.close();
      } catch {
        // A removed WebHID device may throw on close; nothing to recover.
      }
    }
  }

  async function bootstrapLighting(client: VialClient, hs: Handshake): Promise<LightingBootstrap> {
    if (hs.vialrgbProtocol < 1) {
      return {
        info: null,
        supported: [],
        mode: null,
        error: '固件未启用 VialRGB（vialrgb=0），灯光页在当前固件上不可用。',
        infoOk: false,
      };
    }
    try {
      const info = await client.getLightingInfo();
      const supported = await client.getSupportedEffects();
      const mode = await client.getLightingMode();
      return { info, supported, mode, error: null, infoOk: true };
    } catch (err) {
      return {
        info: null,
        supported: [],
        mode: null,
        error: `读取 VialRGB 状态失败：${errorMessage(err)}`,
        infoOk: false,
      };
    }
  }

  async function adoptClient(
    client: VialClient,
    transport: TransportKind,
    productName: string,
    serial: string,
    hs: Handshake,
    light: LightingBootstrap,
    hidDevice: HidDeviceLike | null,
  ) {
    clientRef.current = client;
    hidDeviceRef.current = hidDevice;
    commitConnection({
      status: 'connected',
      transport,
      handshake: hs,
      productName,
      serial,
      error: null,
    });
    commitLayers(new Array(CONNECTION_SLOTS).fill(null));
    commitEncoders(new Array(CONNECTION_SLOTS).fill(null));
    commitLoading(new Array(CONNECTION_SLOTS).fill(false));
    setLayerErrorsState(new Array(CONNECTION_SLOTS).fill(null));
    activeLayerRef.current = 0;
    setActiveLayerState(0);
    commitLighting(light.mode);
    setLightingInfoState(light.info);
    commitSupported(light.supported);
    setLightingErrorState(light.error);
    commitWriteEnabled(isWritableTransport(transport));
    log(
      'success',
      `已连接 ${productName} · VIA ${hs.viaProtocol} · Vial ${hs.vialProtocol} · VialRGB ${hs.vialrgbProtocol} · ${hs.layerCount} 层 · UID ${hs.uid}`,
    );
    if (light.error) log('info', light.error);
  }

  async function loadLayerInternal(client: VialClient, layer: number) {
    if (layerLoadingRef.current[layer]) return;
    const loading = [...layerLoadingRef.current];
    loading[layer] = true;
    commitLoading(loading);
    setLayerErrorsState((prev) => {
      const next = [...prev];
      next[layer] = null;
      return next;
    });
    try {
      const positions = KEY_POSITIONS.map((p) => ({ row: p.row, col: p.col }));
      const map = await client.readLayer(layer, positions);
      const enc = await client.readEncoder(layer, 0);
      if (clientRef.current !== client) return; // connection changed while reading
      const nextLayers = [...layersRef.current];
      nextLayers[layer] = map;
      commitLayers(nextLayers);
      const nextEnc = [...encodersRef.current];
      nextEnc[layer] = enc;
      commitEncoders(nextEnc);
      log('info', `读取 Layer ${layer}：82 个键位 + 旋钮映射`);
    } catch (err) {
      if (clientRef.current !== client) return;
      const message = errorMessage(err);
      setLayerErrorsState((prev) => {
        const next = [...prev];
        next[layer] = message;
        return next;
      });
      log('error', `读取 Layer ${layer} 失败：${message}`);
      toast.push('error', `读取 Layer ${layer} 失败：${message}`);
    } finally {
      const done = [...layerLoadingRef.current];
      done[layer] = false;
      commitLoading(done);
    }
  }

  async function loadLayer(layer: number) {
    const client = clientRef.current;
    if (!client) return;
    await loadLayerInternal(client, layer);
  }

  async function loadEncoder(layer: number) {
    const client = clientRef.current;
    if (!client) return;
    try {
      const enc = await client.readEncoder(layer, 0);
      if (clientRef.current !== client) return;
      const next = [...encodersRef.current];
      next[layer] = enc;
      commitEncoders(next);
    } catch (err) {
      toast.push('error', `读取 Layer ${layer} 旋钮映射失败：${errorMessage(err)}`);
    }
  }

  function selectLayer(layer: number) {
    const count = connectionRef.current.handshake?.layerCount ?? 0;
    if (layer < 0 || layer >= count) return;
    activeLayerRef.current = layer;
    setActiveLayerState(layer);
    if (layersRef.current[layer] == null && !layerLoadingRef.current[layer] && clientRef.current) {
      void loadLayer(layer);
    }
  }

  async function assignKeycode(
    layer: number,
    row: number,
    col: number,
    code: number,
    target: AssignTarget = 'key',
  ): Promise<boolean> {
    const gate = writeGate();
    if (!gate.ok) {
      toast.push('info', gate.reason);
      return false;
    }
    const client = clientRef.current!;
    try {
      if (target === 'key') {
        await client.setKeycode(layer, row, col, code);
        const readback = await client.getKeycode(layer, row, col);
        if (readback !== (code & 0xffff)) {
          throw new Error(
            `回读不一致：期望 0x${(code & 0xffff).toString(16).toUpperCase().padStart(4, '0')}，设备返回 0x${readback
              .toString(16)
              .toUpperCase()
              .padStart(4, '0')}。`,
          );
        }
        if (clientRef.current !== client) return false;
        const next = [...layersRef.current];
        const current = { ...(next[layer] ?? {}) };
        current[`${row}-${col}`] = readback;
        next[layer] = current;
        commitLayers(next);
        persistMock();
        const label = keycodeInfo(readback);
        log('write', `SET_KEYCODE Layer ${layer} (${row},${col}) → ${label.name} [0x${readback.toString(16).toUpperCase().padStart(4, '0')}]`);
        toast.push('success', `已写入 Layer ${layer} (${row},${col}) → ${label.name}，回读一致`);
        return true;
      }

      const clockwise = target === 'cw';
      await client.setEncoder(layer, 0, clockwise, code);
      const readback = await client.readEncoderVia(layer, 0, clockwise);
      if (readback !== (code & 0xffff)) {
        throw new Error(
          `旋钮回读不一致：期望 0x${(code & 0xffff).toString(16).toUpperCase().padStart(4, '0')}，设备返回 0x${readback
            .toString(16)
            .toUpperCase()
            .padStart(4, '0')}。`,
        );
      }
      const enc = await client.readEncoder(layer, 0);
      if (clientRef.current !== client) return false;
      const next = [...encodersRef.current];
      next[layer] = enc;
      commitEncoders(next);
      persistMock();
      const label = keycodeInfo(readback);
      const dirName = clockwise ? '顺时针' : '逆时针';
      log('write', `SET_ENCODER Layer ${layer} 旋钮${dirName} → ${label.name}`);
      toast.push('success', `已写入 Layer ${layer} 旋钮${dirName} → ${label.name}，回读一致`);
      return true;
    } catch (err) {
      const message = errorMessage(err);
      log('error', `写入失败：${message}`);
      toast.push('error', `写入失败：${message}`);
      return false;
    }
  }

  async function resetLayer(layer: number): Promise<boolean> {
    const gate = writeGate();
    if (!gate.ok) {
      toast.push('info', gate.reason);
      return false;
    }
    const client = clientRef.current!;
    const current = layersRef.current[layer];
    if (!current) {
      toast.push('info', `Layer ${layer} 尚未读取，无法重置。`);
      return false;
    }
    const defaults = defaultLayerMap(layer);
    const changed = KEY_POSITIONS.filter((p) => current[p.id] !== defaults[p.id]);
    const currentEnc = encodersRef.current[layer];
    const defaultEnc = DEFAULT_ENCODERS[layer] ?? { ccw: KC.TRNS, cw: KC.TRNS };
    const encChanges: Array<{ cw: boolean; code: number }> = [];
    if (currentEnc) {
      if (currentEnc.ccw !== defaultEnc.ccw) encChanges.push({ cw: false, code: defaultEnc.ccw });
      if (currentEnc.cw !== defaultEnc.cw) encChanges.push({ cw: true, code: defaultEnc.cw });
    }
    if (changed.length === 0 && encChanges.length === 0) {
      toast.push('info', `Layer ${layer} 已经是默认键位。`);
      return false;
    }
    try {
      log('info', `重置 Layer ${layer}：写入 ${changed.length} 个键位、${encChanges.length} 个旋钮方向…`);
      for (const p of changed) {
        await client.setKeycode(layer, p.row, p.col, defaults[p.id]);
      }
      for (const enc of encChanges) {
        await client.setEncoder(layer, 0, enc.cw, enc.code);
      }
      const positions = KEY_POSITIONS.map((p) => ({ row: p.row, col: p.col }));
      const map = await client.readLayer(layer, positions);
      const enc = await client.readEncoder(layer, 0);
      if (clientRef.current !== client) return false;
      const next = [...layersRef.current];
      next[layer] = map;
      commitLayers(next);
      const nextEnc = [...encodersRef.current];
      nextEnc[layer] = enc;
      commitEncoders(nextEnc);
      persistMock();
      log('write', `Layer ${layer} 已恢复默认并回读验证（${changed.length} 个键位）`);
      toast.push('success', `Layer ${layer} 已恢复默认键位并回读验证。`);
      return true;
    } catch (err) {
      const message = errorMessage(err);
      log('error', `重置 Layer ${layer} 失败：${message}`);
      toast.push('error', `重置 Layer ${layer} 失败：${message}`);
      // A partially written layer must not be shown as if it were still the old state.
      await loadLayerInternal(client, layer);
      return false;
    }
  }

  async function applyLighting(next: LightingMode): Promise<boolean> {
    const gate = writeGate();
    if (!gate.ok) {
      toast.push('info', gate.reason);
      return false;
    }
    const client = clientRef.current!;
    if (connectionRef.current.handshake?.vialrgbProtocol !== 1) {
      toast.push('error', '当前固件未启用 VialRGB，无法应用灯效。');
      return false;
    }
    const supported = supportedEffectsRef.current;
    if (supported.length > 0 && !supported.includes(next.id)) {
      toast.push('error', `灯效 #${next.id} 不在设备上报的支持列表中。`);
      return false;
    }
    const mode: LightingMode = {
      id: next.id & 0xffff,
      speed: clampByte(next.speed),
      hue: clampByte(next.hue),
      sat: clampByte(next.sat),
      value: clampByte(next.value),
    };
    try {
      await client.setLightingMode(mode);
      const readback = await client.getLightingMode();
      if (clientRef.current !== client) return false;
      commitLighting(readback);
      persistMock();
      const fx = effectById(readback.id);
      log(
        'write',
        `VIALRGB_SET_MODE id=${readback.id} (${fx.name}) speed=${readback.speed} hue=${readback.hue} sat=${readback.sat} value=${readback.value}`,
      );
      toast.push('success', `已应用灯效 #${readback.id} ${fx.name}（${fx.zh}）并回读一致`);
      return true;
    } catch (err) {
      const message = errorMessage(err);
      log('error', `应用灯效失败：${message}`);
      toast.push('error', `应用灯效失败：${message}`);
      return false;
    }
  }

  async function refreshLighting(): Promise<boolean> {
    const client = clientRef.current;
    if (!client) {
      toast.push('info', '设备未连接，请先连接 G75 V2。');
      return false;
    }
    const hs = connectionRef.current.handshake;
    if (!hs || hs.vialrgbProtocol !== 1) {
      setLightingErrorState('固件未启用 VialRGB（vialrgb=0），灯光页在当前固件上不可用。');
      toast.push('error', '当前固件未启用 VialRGB。');
      return false;
    }
    const light = await bootstrapLighting(client, hs);
    if (clientRef.current !== client) return false;
    commitLighting(light.mode);
    setLightingInfoState(light.info);
    commitSupported(light.supported);
    setLightingErrorState(light.error);
    if (light.error) {
      toast.push('error', light.error);
      return false;
    }
    log('info', `重新读取 VialRGB：${light.supported.length} 个灯效，当前 #${light.mode?.id}`);
    return true;
  }

  async function connectMock(): Promise<void> {
    if (connectingRef.current) return;
    connectingRef.current = true;
    setConnecting(true);
    setLastError(null);
    let pending: VialClient | null = null;
    try {
      const state = loadStoredMockState();
      const link = new MockRawLink(state, 1.5);
      pending = new VialClient(link);
      const hs = await pending.handshake();
      const light = await bootstrapLighting(pending, hs);
      await disposeCurrent();
      mockRef.current = link;
      await adoptClient(pending, 'mock', 'MCHOSE G75 V2（演示设备）', 'vial:f64c2b3c (mock)', hs, light, null);
      persistMock();
      await loadLayerInternal(pending, 0);
      toast.push('success', '已连接演示设备：操作保存在浏览器本地，不会触碰真实键盘');
    } catch (err) {
      const message = errorMessage(err);
      setLastError(message);
      log('error', `连接演示设备失败：${message}`);
      toast.push('error', `连接演示设备失败：${message}`);
      if (pending && clientRef.current !== pending) {
        try {
          await pending.close();
        } catch {
          // ignore
        }
      }
      if (!clientRef.current) {
        commitConnection({
          status: 'error',
          transport: 'mock',
          handshake: null,
          productName: 'MCHOSE G75 V2（演示设备）',
          serial: '',
          error: message,
        });
      }
    } finally {
      connectingRef.current = false;
      setConnecting(false);
    }
  }

  async function connectHid(preselected?: HidDeviceLike, receiverOnly = false): Promise<void> {
    if (connectingRef.current) return;
    connectingRef.current = true;
    setConnecting(true);
    setLastError(null);
    let pending: VialClient | null = null;
    try {
      const device =
        preselected ??
        (receiverOnly ? await requestReceiverDevice() : await requestG75Device());
      const wireless = isReceiver(device);
      const link = wireless ? await ReceiverHidLink.open(device) : await WebHidLink.open(device);
      pending = new VialClient(link);
      const hs = await pending.handshake();
      const light = await bootstrapLighting(pending, hs);
      await disposeCurrent();
      mockRef.current = null;
      await adoptClient(
        pending,
        wireless ? 'receiver' : 'webhid',
        device.productName || (wireless ? 'MCHOSE G75 2.4G Receiver' : 'MCHOSE G75 V2'),
        device.serialNumber || 'vial:????????',
        hs,
        light,
        device,
      );
      await loadLayerInternal(pending, 0);
      if (clientRef.current === pending && connectionRef.current.handshake?.vialrgbProtocol === 1) {
        try {
          const side = await pending.getSideLight();
          if (clientRef.current === pending) persistSideLight(side);
        } catch {
          // Older firmware may predate the vendor side-light command.
        }
      }
      toast.push(
        'success',
        wireless
          ? '已连接 2.4G 接收器：写入已开启，可在顶部点击「写入已开启」锁定为只读'
          : '已连接真实设备：写入已开启，可在顶部点击「写入已开启」锁定为只读',
      );
    } catch (err) {
      const message = errorMessage(err);
      setLastError(message);
      log('error', `真实设备连接失败：${message}`);
      toast.push('error', message);
      if (pending && clientRef.current !== pending) {
        try {
          await pending.close();
        } catch {
          // ignore
        }
      }
      if (!clientRef.current) {
        commitConnection({
          status: 'error',
          transport: 'webhid',
          handshake: null,
          productName: 'MCHOSE G75 V2',
          serial: '',
          error: message,
        });
      }
    } finally {
      connectingRef.current = false;
      setConnecting(false);
    }
  }

  function resetLoadedState() {
    commitLayers(new Array(CONNECTION_SLOTS).fill(null));
    commitEncoders(new Array(CONNECTION_SLOTS).fill(null));
    commitLoading(new Array(CONNECTION_SLOTS).fill(false));
    setLayerErrorsState(new Array(CONNECTION_SLOTS).fill(null));
    activeLayerRef.current = 0;
    setActiveLayerState(0);
    commitLighting(null);
    setLightingInfoState(null);
    commitSupported([]);
    setLightingErrorState(null);
    commitWriteEnabled(false);
  }

  async function disconnect(): Promise<void> {
    if (connectingRef.current) return;
    await disposeCurrent();
    commitConnection({ ...IDLE_CONNECTION });
    resetLoadedState();
    log('info', '已断开设备连接');
    toast.push('info', '已断开设备连接');
  }

  function setWriteEnabled(enabled: boolean): void {
    if (enabled && !isWritableTransport(connectionRef.current.transport)) {
      commitWriteEnabled(false);
      return;
    }
    commitWriteEnabled(enabled);
    if (enabled) {
      log('write', '写入保护已解锁：后续键位/灯效修改会写入键盘并保存到 EEPROM');
      toast.push('info', '写入已开启：修改会写入键盘 EEPROM / 设置区，请谨慎操作');
    } else {
      log('info', '写入保护已开启（只读）');
      toast.push('success', '写入保护已开启，后续只做读取与本地预览');
    }
  }

  function updateSideLight(patch: Partial<SideLightState>) {
    const base = sideLightRef.current;
    const next: SideLightState = {
      mode: Math.max(0, Math.min(4, patch.mode ?? base.mode)),
      brightness: Math.max(0, Math.min(9, patch.brightness ?? base.brightness)),
      speed: Math.max(0, Math.min(4, patch.speed ?? base.speed)),
      color: Math.max(0, Math.min(6, patch.color ?? base.color)),
    };
    persistSideLight(next);
  }

  function resetSideLight() {
    persistSideLight({ ...DEFAULT_SIDE_LIGHT });
    toast.push('info', '侧灯已恢复为默认初值（直通模式）；点“应用到键盘”写入设备');
  }

  async function readSideLight(): Promise<boolean> {
    const client = clientRef.current;
    if (!client) {
      toast.push('info', '设备未连接，请先连接 G75 V2。');
      return false;
    }
    if (connectionRef.current.transport === 'mock') {
      toast.push('info', '演示设备没有真实侧灯；当前使用本地预览状态。');
      return false;
    }
    try {
      const state = await client.getSideLight();
      if (clientRef.current !== client) return false;
      persistSideLight(state);
      log(
        'info',
        `侧灯状态已从设备读取：mode=${state.mode} brightness=${state.brightness} speed=${state.speed} color=${state.color}`,
      );
      toast.push('success', `已读取设备侧灯：模式 ${state.mode}，亮度 ${state.brightness}，速度 ${state.speed}，颜色 ${state.color}`);
      return true;
    } catch (err) {
      const message = errorMessage(err);
      log('error', `读取侧灯失败：${message}`);
      toast.push('error', `读取侧灯失败：${message}`);
      return false;
    }
  }

  async function applySideLight(next?: SideLightState): Promise<boolean> {
    const client = clientRef.current;
    if (!client) {
      toast.push('info', '设备未连接，请先连接 G75 V2。');
      return false;
    }
    const target = next ?? sideLightRef.current;
    if (connectionRef.current.transport === 'mock') {
      persistSideLight(target);
      toast.push('success', '演示设备的侧灯已保存到本地预览');
      return true;
    }
    if (!writeEnabledRef.current) setWriteEnabled(true);
    const gate = writeGate();
    if (!gate.ok) {
      toast.push('info', gate.reason);
      return false;
    }
    if (connectionRef.current.handshake?.vialrgbProtocol !== 1) {
      toast.push('error', '当前固件未启用 VialRGB，无法写入侧灯。');
      return false;
    }
    const state: SideLightState = {
      mode: Math.max(0, Math.min(4, target.mode)),
      brightness: Math.max(0, Math.min(9, target.brightness)),
      speed: Math.max(0, Math.min(4, target.speed)),
      color: Math.max(0, Math.min(6, target.color)),
    };
    try {
      await client.setSideLight(state);
      const readback = await client.getSideLight();
      if (clientRef.current !== client) return false;
      persistSideLight(readback);
      if (
        readback.mode !== state.mode ||
        readback.brightness !== state.brightness ||
        readback.speed !== state.speed ||
        readback.color !== state.color
      ) {
        const message = `侧灯回读不一致：期望 mode=${state.mode} brightness=${state.brightness} speed=${state.speed} color=${state.color}，实际 mode=${readback.mode} brightness=${readback.brightness} speed=${readback.speed} color=${readback.color}`;
        log('error', message);
        toast.push('error', message);
        return false;
      }
      log(
        'write',
        `侧灯已写入设备并回读一致：mode=${readback.mode} brightness=${readback.brightness} speed=${readback.speed} color=${readback.color}`,
      );
      toast.push(
        'success',
        `侧灯已写入设备并回读一致：模式 ${readback.mode}，亮度 ${readback.brightness}，速度 ${readback.speed}，颜色 ${readback.color}`,
      );
      return true;
    } catch (err) {
      const message = errorMessage(err);
      log('error', `写入侧灯失败：${message}`);
      toast.push('error', `写入侧灯失败：${message}`);
      return false;
    }
  }

  function setMacros(next: Macro[]) {
    commitMacros(next);
  }

  async function clearLocalData(): Promise<void> {
    removeStorage(MOCK_KEY);
    removeStorage(SIDE_KEY);
    removeStorage(MACROS_KEY);
    persistSideLight({ ...DEFAULT_SIDE_LIGHT });
    commitMacros([]);
    if (mockRef.current) {
      await disposeCurrent();
      await connectMock();
    } else {
      log('info', '已清除本地演示数据（当前真实设备连接保持不变）');
      toast.push('success', '已清除本地演示数据');
    }
  }

  function exportLocalData(): Record<string, unknown> {
    const mock = mockRef.current ? mockRef.current.snapshot() : loadStoredMockState();
    return {
      app: 'g75v2-web-driver',
      exportedAt: new Date().toISOString(),
      note: '本地演示数据 / 侧灯预览 / 宏。真实设备的键位与灯效请以设备回读为准。',
      sideLight: sideLightRef.current,
      macros: macrosRef.current,
      mock,
    };
  }

  function getFrames(): FrameLog[] {
    return clientRef.current ? [...clientRef.current.log] : [];
  }

  connectMockRef.current = connectMock;
  hidDisconnectRef.current = () => {
    if (!hidDeviceRef.current) return;
    log('error', 'WebHID 设备已断开（物理断开或浏览器收回权限）');
    void (async () => {
      await disposeCurrent();
      commitConnection({
        ...IDLE_CONNECTION,
        error: '设备已断开。请重新连接 USB 后再次选择设备。',
      });
      resetLoadedState();
      setLastError('设备已断开。请重新连接 USB 后再次选择设备。');
      toast.push('error', 'G75 V2 已断开连接');
    })();
  };

  // Real-device first. WebHID cannot show a device chooser without a user
  // gesture, but a previously granted raw 0xFF60 device can be reopened
  // silently. With no grant, leave the app disconnected and show the real
  // connection action; the demo device is an explicit manual choice.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (detectWebHid()) {
        const granted = await listGrantedG75Devices();
        if (!cancelled && granted.length > 0) {
          await connectHid(granted[0]);
          return;
        }
      }
      if (!cancelled) commitConnection({ ...IDLE_CONNECTION });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // React to physical removal of a granted HID device.
  useEffect(() => {
    const hid = getHid();
    if (!hid) return;
    const onDisconnect = (event: { device: HidDeviceLike }) => {
      if (hidDeviceRef.current && event.device === hidDeviceRef.current) hidDisconnectRef.current();
    };
    hid.addEventListener('disconnect', onDisconnect);
    return () => hid.removeEventListener('disconnect', onDisconnect);
  }, []);

  const value: DeviceContextValue = {
    connection,
    connecting,
    lastError,
    webHidSupported: hidSupported,
    writeEnabled,
    canWrite:
      connection.status === 'connected' && (connection.transport === 'mock' || writeEnabled),
    activeLayer,
    layerCount: connection.handshake?.layerCount ?? 4,
    layers,
    encoders,
    layerLoading,
    layerErrors,
    lighting,
    lightingInfo,
    supportedEffects,
    lightingError,
    sideLight,
    macros,
    activity,
    selectLayer,
    loadLayer,
    loadEncoder,
    assignKeycode,
    resetLayer,
    applyLighting,
    refreshLighting,
    connectMock,
    connectHid,
    connectReceiver: () => connectHid(undefined, true),
    disconnect,
    setWriteEnabled,
    updateSideLight,
    resetSideLight,
    readSideLight,
    applySideLight,
    setMacros,
    clearLocalData,
    exportLocalData,
    getFrames,
  };

  return <DeviceContext.Provider value={value}>{children}</DeviceContext.Provider>;
}

export function useDevice(): DeviceContextValue {
  const ctx = useContext(DeviceContext);
  if (!ctx) throw new Error('useDevice must be used inside DeviceProvider');
  return ctx;
}

/** Row/col of the wheel press; exported for pages that special-case the knob. */
export const WHEEL_PRESS_POSITION = WHEEL_PRESS;
