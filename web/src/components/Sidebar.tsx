import { ChevronRight, CircleCheck, TriangleAlert, Unplug } from 'lucide-react';
import { NAV_ITEMS, NAV_SECTIONS, type PageId } from '../navigation';
import { useDevice } from '../state/device';

interface SidebarProps {
  page: PageId;
  onNavigate: (page: PageId) => void;
}

export function Sidebar({ page, onNavigate }: SidebarProps) {
  const { connection, layerCount } = useDevice();
  const hs = connection.handshake;
  const connected = connection.status === 'connected';

  return (
    <aside className="sidebar" aria-label="主导航">
      <nav className="sidebar__nav">
        {NAV_SECTIONS.map((section) => (
          <div className="nav-section" key={section}>
            <span className="nav-section__label">{section}</span>
            {NAV_ITEMS.filter((i) => i.section === section).map((item) => {
              const Icon = item.icon;
              const active = item.id === page;
              return (
                <button
                  key={item.id}
                  className={`nav-item ${active ? 'is-active' : ''}`}
                  onClick={() => onNavigate(item.id)}
                  aria-current={active ? 'page' : undefined}
                  title={`${item.label} — ${item.description}`}
                >
                  <span className="nav-item__icon">
                    <Icon size={18} />
                  </span>
                  <span className="nav-item__text">
                    <strong>{item.label}</strong>
                    <small>{item.description}</small>
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="sidebar__foot">
        <button className="side-status-card" onClick={() => onNavigate('performance')}>
          <div className="side-status-card__head">
            {connected ? (
              <CircleCheck size={16} className="text-success" />
            ) : connection.status === 'error' ? (
              <TriangleAlert size={16} className="text-danger" />
            ) : (
              <Unplug size={16} className="text-muted" />
            )}
            <strong>
              {connected ? (connection.transport === 'mock' ? '演示设备已连接' : 'G75 V2 已连接') : '设备未连接'}
            </strong>
            <ChevronRight size={14} className="side-status-card__chevron" />
          </div>
          {connected && hs ? (
            <>
              <div className="side-status-card__chips">
                <span>VIA {hs.viaProtocol}</span>
                <span>Vial {hs.vialProtocol}</span>
                <span>RGB {hs.vialrgbProtocol}</span>
              </div>
              <p>
                {layerCount} 层 · 82 键位 · 6×16 矩阵
                <br />
                {connection.transport === 'mock' ? '修改保存在浏览器本地' : '默认写入开启，可锁定为只读'}
              </p>
            </>
          ) : (
            <p>连接后可读取键位、灯效与协议信息。演示设备可离线体验全部界面。</p>
          )}
        </button>
        <p className="sidebar__fineprint">非官方社区网页驱动 · 不隶属于 MCHOSE</p>
      </div>
    </aside>
  );
}
