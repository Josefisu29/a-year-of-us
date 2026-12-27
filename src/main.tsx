import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

if (typeof window !== 'undefined') {
  window.addEventListener('unhandledrejection', event => {
    const reason = event.reason instanceof Error ? event.reason.message : String(event.reason || '');
    if (/AbortError|The play\(\) request was interrupted|NotAllowedError/i.test(reason)) {
      event.preventDefault();
    }
  });
  window.addEventListener('vite:preloadError', event => {
    event.preventDefault();
    if (!sessionStorage.getItem('ayou_chunk_reloaded')) {
      sessionStorage.setItem('ayou_chunk_reloaded', '1');
      window.location.reload();
    }
  });
}

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(new URL('./sw.js', document.baseURI).toString()).catch(() => {
      // The app remains usable online if offline caching is unavailable.
    });
  });
}
