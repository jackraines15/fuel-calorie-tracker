import { Component, StrictMode } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { ensureDefaults } from './db';
import './styles.css';

// Offline support: caches the app so it opens without a connection, and updates itself.
registerSW({ immediate: true });

/** If a screen crashes, show a way out instead of a blank page. Your data is untouched. */
class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div style={{ padding: 'calc(env(safe-area-inset-top) + 40px) 24px', textAlign: 'center' }}>
        <h2>Something went wrong</h2>
        <p className="ink-2">Your data is safe. Reload to keep going.</p>
        <pre className="small muted" style={{ whiteSpace: 'pre-wrap' }}>
          {this.state.error.message}
        </pre>
        <button className="btn" onClick={() => location.reload()}>
          Reload
        </button>
      </div>
    );
  }
}

ensureDefaults().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  );
});
