import type { ReactNode } from 'react';
import { Cable, TriangleAlert, Unplug, Usb } from 'lucide-react';
import { useDevice } from '../state/device';
import { EmptyState, Spinner } from './ui';

/**
 * Shared connected / loading / error / disconnected gate used by every page.
 * The page header stays visible; only the page body swaps to these states.
 */
export function ConnectionGate({ children }: { children: ReactNode }) {
  const { connection, connecting, webHidSupported, connectMock, connectHid } = useDevice();

  if (connection.status === 'connected') return <>{children}</>;

  if (connection.status === 'connecting' || connecting) {
    return (
      <div className="state-card state-card--loading" role="status" aria-live="polite">
        <div className="state-card__spinner">
          <Spinner size={26} />
        </div>
        <h3>正在连接 G75 V2…</h3>
        <p>正在检测浏览器中已授权的 G75 V2；如未授权，请在「连接设备」中选择真实设备。演示设备需手动切换。</p>
        <div className="skeleton-lines" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      </div>
    );
  }

  if (connection.status === 'error') {
    return (
      <EmptyState
        tone="error"
        icon={<TriangleAlert size={26} />}
        title="连接失败"
        description={
          <>
            <span>{connection.error ?? '未知错误。'}</span>
            <br />
            <span className="muted">可以重试连接（USB 或 2.4G 接收器），或直接使用内置演示设备继续检查界面。</span>
          </>
        }
        actions={
          <>
            <button className="btn btn--primary" onClick={() => void connectHid()} disabled={!webHidSupported || connecting}>
              {connecting ? <Spinner size={16} /> : <Usb size={16} />}
              重试连接
            </button>
            <button className="btn btn--soft" onClick={() => void connectMock()} disabled={connecting}>
              <Cable size={16} />
              使用演示设备
            </button>
          </>
        }
      />
    );
  }

  return (
    <EmptyState
      icon={<Unplug size={26} />}
      title="设备未连接"
      description={
        <>
          <span>连接真实 G75 V2（USB 0xFF60 或 2.4G 接收器 0xFF02，写入默认开启）或切换到演示设备，查看键位、灯效与协议诊断。</span>
          <br />
          <span className="muted">演示设备不需要硬件，修改只保存在浏览器本地。</span>
          <br />
          <span className="muted">USB 与 2.4G 接收器均可承载 Vial 配置；蓝牙仅用于键盘打字。</span>
        </>
      }
      actions={
        <>
          <button className="btn btn--primary" onClick={() => void connectHid()} disabled={!webHidSupported || connecting}>
            {connecting ? <Spinner size={16} /> : <Usb size={16} />}
            连接真实设备
          </button>
          <button className="btn btn--soft" onClick={() => void connectMock()} disabled={connecting}>
            <Cable size={16} />
            使用演示设备
          </button>
        </>
      }
    />
  );
}
