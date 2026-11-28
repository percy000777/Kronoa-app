import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import './index.css';

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    (window as unknown as {__kronosInstallPrompt?: Event}).__kronosInstallPrompt = e;
    window.dispatchEvent(new Event('kronos-install-ready'));
  });

  try {
    registerSW({
      immediate: true,
      onRegisteredSW(_swUrl, registration) {
        if (registration) {
          (window as unknown as {__kronosSwReady?: boolean}).__kronosSwReady = true;
          window.dispatchEvent(new Event('kronos-sw-ready'));
        }
      },
      onOfflineReady() {
        (window as unknown as {__kronosSwReady?: boolean}).__kronosSwReady = true;
        window.dispatchEvent(new Event('kronos-sw-ready'));
      },
      onRegisterError() {
        // non-fatal SW registration safeguard
      },
    });
  } catch {
    // non-fatal SW registration safeguard
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
