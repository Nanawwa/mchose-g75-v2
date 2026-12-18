import { ToastProvider } from './state/toast';
import { DeviceProvider } from './state/device';
import { AppShell } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';

export function App() {
  return (
    <ToastProvider>
      <ErrorBoundary>
        <DeviceProvider>
          <AppShell />
        </DeviceProvider>
      </ErrorBoundary>
    </ToastProvider>
  );
}
