import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Last-resort UI fallback. A render error in one page must not leave a blank
 * screen; the user gets the message and a reload button.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('G75 web driver UI error', error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="fatal-wrap">
        <div className="fatal-card" role="alert">
          <div className="fatal-card__icon">
            <AlertTriangle size={28} />
          </div>
          <h1>界面遇到未处理的错误</h1>
          <p>
            某个页面在渲染时抛出了异常。键盘本身不会受到影响：本页面不会自动写入设备，也不会刷写固件。可以重新加载页面继续；如果问题持续出现，请打开浏览器控制台把错误信息反馈给维护者。
          </p>
          <pre>{this.state.error.message || String(this.state.error)}</pre>
          <button className="btn btn--primary" onClick={() => window.location.reload()}>
            <RefreshCw size={16} /> 重新加载页面
          </button>
        </div>
      </div>
    );
  }
}
