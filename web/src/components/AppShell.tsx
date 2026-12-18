import { useEffect, useState } from 'react';
import { TopBar } from './TopBar';
import { Sidebar } from './Sidebar';
import { ConnectionModal } from './ConnectionModal';
import { KeymapPage } from '../pages/KeymapPage';
import { LightingPage } from '../pages/LightingPage';
import { SideLightPage } from '../pages/SideLightPage';
import { MacrosPage } from '../pages/MacrosPage';
import { PerformancePage } from '../pages/PerformancePage';
import { SettingsPage } from '../pages/SettingsPage';
import { PAGE_IDS, type PageId } from '../navigation';

function pageFromHash(): PageId {
  const raw = window.location.hash.replace(/^#\/?/, '');
  return PAGE_IDS.includes(raw as PageId) ? (raw as PageId) : 'keymap';
}

export function AppShell() {
  const [page, setPage] = useState<PageId>(pageFromHash);
  const [connectOpen, setConnectOpen] = useState(false);

  useEffect(() => {
    const onHash = () => setPage(pageFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = (next: PageId) => {
    setPage(next);
    if (window.location.hash !== `#${next}`) {
      window.history.replaceState(null, '', `#${next}`);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="app">
      <TopBar onOpenConnect={() => setConnectOpen(true)} />
      <div className="shell">
        <Sidebar page={page} onNavigate={navigate} />
        <main className="main" key={page}>
          {page === 'keymap' && <KeymapPage />}
          {page === 'lighting' && <LightingPage onNavigate={navigate} />}
          {page === 'side' && <SideLightPage />}
          {page === 'macros' && <MacrosPage />}
          {page === 'performance' && <PerformancePage />}
          {page === 'settings' && <SettingsPage />}
        </main>
      </div>
      <footer className="app-foot">
        <span>G75 V2 网页驱动 · 0.1.0 · r10</span>
        <span>本地配置工具 · 不刷写固件 · 写入可锁定 · 非 MCHOSE 官方产品</span>
      </footer>
      <ConnectionModal open={connectOpen} onClose={() => setConnectOpen(false)} />
    </div>
  );
}
