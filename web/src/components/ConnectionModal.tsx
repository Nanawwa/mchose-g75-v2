import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Cable,
  CircleCheck,
  FlaskConical,
  Radio,
  ShieldCheck,
  Unplug,
  Usb,
} from 'lucide-react';
import { Modal } from './Modal';
import { Spinner, Tag } from './ui';
import { useDevice } from '../state/device';
import { listGrantedG75Devices } from '../protocol/webhid';

interface ConnectionModalProps {
  open: boolean;
  onClose: () => void;
}

export function ConnectionModal({ open, onClose }: ConnectionModalProps) {
  const {
    connection,
    connecting,
    webHidSupported,
    lastError,
    layerCount,
    connectHid,
    connectReceiver,
    connectMock,
    disconnect,
  } = useDevice();
  const [grantedCount, setGrantedCount] = useState<number | null>(null);
  const connected = connection.status === 'connected';
  const hs = connection.handshake;
  const wasOpenRef = useRef(false);
  const wasConnectedRef = useRef(false);

  /* Close the connection dialog after a successful connect. The global Modal
   * locks body scrolling while open; leaving the dialog up after the handshake
   * makes the page behind it look unscrollable even when the dialog fits. */
  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      wasConnectedRef.current = connected;
      return;
    }
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      wasConnectedRef.current = connected;
      return;
    }
    if (connected && !wasConnectedRef.current) {
      onClose();
    }
    wasConnectedRef.current = connected;
  }, [open, connected, onClose]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void listGrantedG75Devices().then((devices) => {
      if (!cancelled) setGrantedCount(devices.length);
    });
    return () => {
      cancelled = true;
    };
  }, [open, connection.status]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="连接 G75 V2"
      subtitle="支持 USB / 2.4G 接收器 WebHID 与内置演示设备"
      icon={<Cable size={20} />}
    >
      <div className={`conn-current ${connected ? 'is-on' : ''}`}>
        <div className="conn-current__dot" />
        <div className="conn-current__text">
          <strong>
            {connected
              ? connection.transport === 'mock'
                ? '当前：演示设备（本地模拟固件）'
                : `当前：${connection.productName}（${connection.transport === 'receiver' ? '2.4G 接收器' : 'WebHID'}）`
              : connection.status === 'error'
                ? '当前：连接失败'
                : connection.status === 'connecting'
                  ? '正在连接…'
                  : '当前：未连接'}
          </strong>
          <span>
            {connected && hs
              ? `VIA ${hs.viaProtocol} · Vial ${hs.vialProtocol} · VialRGB ${hs.vialrgbProtocol} · ${hs.layerCount} 层 · UID ${hs.uid}`
              : '选择一个连接方式开始配置。'}
          </span>
        </div>
        {connected && (
          <button className="btn btn--ghost btn--sm" onClick={() => void disconnect()} disabled={connecting}>
            <Unplug size={15} />
            断开
          </button>
        )}
      </div>

      {lastError && (
        <div className="callout callout--danger">
          <AlertTriangle size={17} />
          <div>
            <strong>上一次连接没有成功</strong>
            <p>{lastError}</p>
          </div>
        </div>
      )}

      <section className="conn-section">
        <div className="conn-section__head">
          <div className="conn-section__icon conn-section__icon--blue">
            <Usb size={18} />
          </div>
          <div>
            <h3>真实设备 · USB / 2.4G 接收器</h3>
            <p>USB 走 3837:3016 的 0xFF60 原始 HID；2.4G 走接收器 41E4:2001 的 0xFF02 厂商 HID，由固件 RF 桥搬运 32 字节 Vial 报文。蓝牙仅用于键盘输入。</p>
          </div>
          <Tag tone="blue">写入默认</Tag>
        </div>
        {webHidSupported ? (
          <>
            <ul className="check-list">
              <li>
                <CircleCheck size={15} /> 浏览器支持 WebHID（navigator.hid 可用）
              </li>
              <li>
                <CircleCheck size={15} /> 已授权设备：{grantedCount === null ? '查询中…' : `${grantedCount} 台`}
              </li>
              <li>
                <ShieldCheck size={15} /> 连接后默认写入开启；点击顶部「写入已开启」可锁定为只读
              </li>
            </ul>
            <button className="btn btn--primary btn--block" onClick={() => void connectHid()} disabled={connecting}>
              {connecting ? <Spinner size={16} /> : <Usb size={16} />}
              {connecting ? '正在握手 VIA / Vial…' : '选择设备并连接'}
            </button>
            <button
              className="btn btn--soft btn--block"
              style={{ marginTop: 8 }}
              onClick={() => void connectReceiver()}
              disabled={connecting}
            >
              {connecting ? <Spinner size={16} /> : <Radio size={16} />}
              只选 2.4G 接收器
            </button>
            <p className="conn-hint">
              在浏览器弹窗中选择 <strong>MCHOSE G75 V2</strong>（USB）或 <strong>MCHOSE 2.4G Wireless</strong>（2.4G 接收器）。
              2.4G 需要拔掉键盘 USB 线并拨到 2.4G 档，且固件包含 RF Vial 桥。Windows 上 WebHID 需要桌面版 Chrome 或 Edge。
            </p>
          </>
        ) : (
          <div className="callout callout--warn">
            <AlertTriangle size={17} />
            <div>
              <strong>当前浏览器不支持 WebHID</strong>
              <p>
                请使用桌面版 Chrome / Edge，并通过 <code>http://127.0.0.1:5183</code> 或 HTTPS 打开本页面。当前会话仍可使用演示设备完整体验界面与本地模拟。
              </p>
            </div>
          </div>
        )}
      </section>

      <section className="conn-section">
        <div className="conn-section__head">
          <div className="conn-section__icon conn-section__icon--violet">
            <FlaskConical size={18} />
          </div>
          <div>
            <h3>演示设备 · 内置模拟固件</h3>
            <p>与真实协议共用同一套 VialClient 和 32 字节报文，状态保存在浏览器 localStorage。</p>
          </div>
          <Tag tone="violet">本地</Tag>
        </div>
        {connected && connection.transport === 'mock' && (
          <div className="conn-section__inline-ok">
            <CircleCheck size={15} /> 演示设备运行中 · VIA 9 / Vial 6 / VialRGB 1 · {layerCount} 层 · 82 键位
          </div>
        )}
        <button
          className="btn btn--soft btn--block"
          onClick={() => void connectMock()}
          disabled={connecting}
        >
          {connecting ? <Spinner size={16} /> : <FlaskConical size={16} />}
          {connected && connection.transport === 'mock' ? '重新载入演示设备' : '切换到演示设备'}
        </button>
        <p className="conn-hint">
          演示固件还原了 G75 V2 当前移植固件的默认状态：4 层键位、82 键位（含 (4,15) 滚轮按压）、28 个 VialRGB 灯效、当前
          #42 Lake 与 VialRGB 1。任何写入只改变浏览器中的模拟状态。
        </p>
      </section>

      <div className="conn-footnote">
        <ShieldCheck size={15} />
        <span>本页面不会刷写固件、不会访问 bootloader，也不会在未解锁的情况下写入 EEPROM。</span>
      </div>
    </Modal>
  );
}
