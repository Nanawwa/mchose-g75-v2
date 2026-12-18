import {
  Bluetooth,
  Cable,
  Database,
  Lock,
  LockOpen,
  Radio,
  Usb,
} from 'lucide-react';
import { isWritableTransport, useDevice } from '../state/device';
import { Spinner } from './ui';

interface TopBarProps {
  onOpenConnect: () => void;
}

function statusText(status: string): string {
  switch (status) {
    case 'connected':
      return '已连接';
    case 'connecting':
      return '连接中';
    case 'error':
      return '连接异常';
    default:
      return '未连接';
  }
}

export function TopBar({ onOpenConnect }: TopBarProps) {
  const { connection, connecting, writeEnabled, setWriteEnabled } = useDevice();
  const connected = connection.status === 'connected';
  const isMock = connection.transport === 'mock';
  const isWireless = connection.transport === 'receiver';
  const isReal = isWritableTransport(connection.transport);
  const busy = connecting || connection.status === 'connecting';

  const onWriteClick = () => {
    if (!isReal) return;
    setWriteEnabled(!writeEnabled);
  };

  return (
    <header className="topbar">
      <div className="topbar__brand">
        <div className="brand-mark" aria-hidden="true">
          <span>G75</span>
          <i>V2</i>
        </div>
        <div className="brand-text">
          <strong>G75 V2 网页驱动</strong>
          <span>MCHOSE · SMK / Vial</span>
        </div>
      </div>

      <div className="topbar__right">
        <div className="mode-strip" role="group" aria-label="连接模式">
          <span
            className={`mode-pill ${connected && !isWireless && !isMock ? 'is-active' : ''}`}
            title="USB 有线：WebHID 经 0xFF60 原始 HID 集合通信"
          >
            <Usb size={14} />
            <span>USB</span>
          </span>
          <span
            className={`mode-pill ${connected && isWireless ? 'is-active' : ''}`}
            title="2.4G 接收器：WebHID 经 41E4:2001 的 0xFF02 厂商 HID 集合，由固件 RF 桥转发 Vial"
          >
            <Radio size={14} />
            <span>2.4G</span>
          </span>
          <span className="mode-pill" title="蓝牙：仅用于键盘无线输入；网页驱动只能通过 USB 有线连接，蓝牙不承载 Vial 配置通道">
            <Bluetooth size={14} />
            <span>BT</span>
          </span>
        </div>

        <button className={`device-pill ${connected ? 'is-online' : ''}`} onClick={onOpenConnect} title="连接 / 设备详情">
          <span className={`status-dot status-dot--${busy ? 'busy' : connection.status}`}>
            {busy ? <Spinner size={14} /> : null}
          </span>
          <span className="device-pill__text">
            <strong>{connected ? (isMock ? 'G75 V2 · 演示设备' : connection.productName) : statusText(connection.status)}</strong>
            <small>
              {connected
                ? isMock
                  ? '模拟固件 · 本地保存'
                  : `${isWireless ? '2.4G 接收器' : 'WebHID'} · ${connection.handshake?.uid.slice(0, 8) ?? ''}…`
                : busy
                  ? '正在握手…'
                  : connection.status === 'error'
                    ? '点击查看错误'
                    : '点击连接 G75 V2'}
            </small>
          </span>
        </button>

        {isReal && connected ? (
          <button
            className={`write-chip ${writeEnabled ? 'is-writable' : ''}`}
            onClick={onWriteClick}
            title={
              writeEnabled
                ? '点击重新开启写入保护（只读）'
                : '当前为只读连接；点击解锁写入（会写入键盘 EEPROM / 设置区）'
            }
          >
            {writeEnabled ? <LockOpen size={15} /> : <Lock size={15} />}
            <span>{writeEnabled ? '写入已开启' : '解锁写入'}</span>
          </button>
        ) : (
          <span className="write-chip write-chip--mock" title="演示设备的修改只保存在浏览器 localStorage，不会写入真实键盘">
            <Database size={15} />
            <span>{connected && isMock ? '本地模拟' : '不写设备'}</span>
          </span>
        )}

        <button className="btn btn--primary btn--sm topbar__connect" onClick={onOpenConnect}>
          <Cable size={16} />
          <span className="topbar__connect-label">连接设备</span>
        </button>
      </div>
    </header>
  );
}
