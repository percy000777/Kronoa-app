import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import './index.css';

if (typeof window !== 'undefined') {
  const isNative =
    window.location.protocol === 'capacitor:' ||
    Boolean(
      (window as unknown as {Capacitor?: {isNativePlatform?: () => boolean}}).Capacitor?.isNativePlatform?.()
    );

  if (!isNative) {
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
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
