import {useCallback, useEffect, useState} from 'react';
import {checkForAppUpdate} from '../services/appUpdater';
import {isNativeCapacitorApp} from '../utils/appUrls';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{outcome: 'accepted' | 'dismissed'; platform: string}>;
}

function isStandaloneDisplayMode(native: boolean): boolean {
  if (native || typeof window === 'undefined') return native;
  return (
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    (window.navigator as unknown as {standalone?: boolean}).standalone === true
  );
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() => {
    if (typeof window === 'undefined') return null;
    return (
      (window as unknown as {__kronosInstallPrompt?: BeforeInstallPromptEvent}).__kronosInstallPrompt ||
      null
    );
  });
  const [isInstalled, setIsInstalled] = useState(() => {
    if (typeof window === 'undefined') return false;
    const native = isNativeCapacitorApp();
    if (isStandaloneDisplayMode(native)) return true;
    const hasPrompt = Boolean(
      (window as unknown as {__kronosInstallPrompt?: BeforeInstallPromptEvent}).__kronosInstallPrompt
    );
    if (hasPrompt) return false;
    try {
      return localStorage.getItem('kronos_pwa_installed') === '1';
    } catch {
      return false;
    }
  });
  const [isStandalone, setIsStandalone] = useState(() => {
    if (typeof window === 'undefined') return false;
    return isStandaloneDisplayMode(isNativeCapacitorApp());
  });
  const [isNativeApp, setIsNativeApp] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [swReady, setSwReady] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return Boolean((window as unknown as {__kronosSwReady?: boolean}).__kronosSwReady);
  });

  useEffect(() => {
    const native = isNativeCapacitorApp();
    setIsNativeApp(native);

    const markInstalledPersisted = () => {
      try {
        localStorage.setItem('kronos_pwa_installed', '1');
      } catch {
        // ignore storage errors
      }
    };

    const clearInstalledPersisted = () => {
      try {
        localStorage.removeItem('kronos_pwa_installed');
      } catch {
        // ignore storage errors
      }
    };

    const checkStandalone = () => {
      const standalone = isStandaloneDisplayMode(native);
      setIsStandalone(standalone);
      if (standalone) {
        markInstalledPersisted();
        return true;
      }
      const hasPrompt = Boolean(
        (window as unknown as {__kronosInstallPrompt?: BeforeInstallPromptEvent})
          .__kronosInstallPrompt
      );
      if (hasPrompt) {
        clearInstalledPersisted();
        return false;
      }
      try {
        return localStorage.getItem('kronos_pwa_installed') === '1';
      } catch {
        return false;
      }
    };

    const updateInstalledState = () => setIsInstalled(checkStandalone());
    updateInstalledState();

    const navWithApps = window.navigator as Navigator & {
      getInstalledRelatedApps?: () => Promise<Array<{platform?: string; url?: string}>>;
    };
    if (!native && !isStandaloneDisplayMode(false) && typeof navWithApps.getInstalledRelatedApps === 'function') {
      void navWithApps
        .getInstalledRelatedApps()
        .then((apps) => {
          if (Array.isArray(apps) && apps.length === 0) {
            clearInstalledPersisted();
            setIsInstalled(false);
          } else if (Array.isArray(apps) && apps.length > 0) {
            markInstalledPersisted();
            setIsInstalled(true);
          }
        })
        .catch(() => {});
    }

    const mqStandalone = window.matchMedia('(display-mode: standalone)');
    const mqFullscreen = window.matchMedia('(display-mode: fullscreen)');
    mqStandalone.addEventListener?.('change', updateInstalledState);
    mqFullscreen.addEventListener?.('change', updateInstalledState);

    const userAgent = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(userAgent));
    setIsAndroid(/android/.test(userAgent));

    const handleControllerChange = () => setSwReady(true);

    if (!native && 'serviceWorker' in navigator) {
      if (navigator.serviceWorker.controller) {
        setSwReady(true);
      }
      navigator.serviceWorker.addEventListener?.('controllerchange', handleControllerChange);
      void navigator.serviceWorker
        .getRegistration()
        .then((reg) => {
          if (reg && (reg.active || reg.waiting || reg.installing)) {
            setSwReady(true);
          }
        })
        .catch(() => {});
      void navigator.serviceWorker.ready
        .then(() => setSwReady(true))
        .catch(() => {});
    }

    const early = (window as unknown as {__kronosInstallPrompt?: BeforeInstallPromptEvent})
      .__kronosInstallPrompt;
    if (early) {
      clearInstalledPersisted();
      setDeferredPrompt(early);
      setIsInstalled(isStandaloneDisplayMode(native));
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      (window as unknown as {__kronosInstallPrompt?: BeforeInstallPromptEvent}).__kronosInstallPrompt =
        promptEvent;
      clearInstalledPersisted();
      setDeferredPrompt(promptEvent);
      setIsInstalled(isStandaloneDisplayMode(native));
    };

    const handleReady = () => {
      const captured = (window as unknown as {__kronosInstallPrompt?: BeforeInstallPromptEvent})
        .__kronosInstallPrompt;
      if (captured) {
        clearInstalledPersisted();
        setDeferredPrompt(captured);
        setIsInstalled(isStandaloneDisplayMode(native));
      }
    };

    const handleSwReady = () => {
      setSwReady(true);
    };

    const handleAppInstalled = () => {
      markInstalledPersisted();
      setIsInstalled(true);
      setDeferredPrompt(null);
      (window as unknown as {__kronosInstallPrompt?: BeforeInstallPromptEvent}).__kronosInstallPrompt =
        undefined;
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('kronos-install-ready', handleReady);
    window.addEventListener('kronos-sw-ready', handleSwReady);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      mqStandalone.removeEventListener?.('change', updateInstalledState);
      mqFullscreen.removeEventListener?.('change', updateInstalledState);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener?.('controllerchange', handleControllerChange);
      }
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('kronos-install-ready', handleReady);
      window.removeEventListener('kronos-sw-ready', handleSwReady);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    const win = window as unknown as {
      __kronosInstallPrompt?: BeforeInstallPromptEvent;
      __kronosInstalling?: boolean;
    };
    const promptObj = deferredPrompt || win.__kronosInstallPrompt || null;
    if (!promptObj) return false;

    win.__kronosInstalling = true;
    try {
      await promptObj.prompt();
      const {outcome} = await promptObj.userChoice;
      if (outcome === 'accepted') {
        try {
          localStorage.setItem('kronos_pwa_installed', '1');
        } catch {
          // ignore
        }
        setIsInstalled(true);
        setDeferredPrompt(null);
        win.__kronosInstallPrompt = undefined;
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      win.__kronosInstalling = false;
    }
  };

  const refreshServiceWorker = useCallback(async (): Promise<boolean> => {
    const updated = await checkForAppUpdate({forceReloadIfNew: true});
    if ('serviceWorker' in navigator) {
      setSwReady(true);
    }
    return updated;
  }, []);

  return {
    isInstallable: Boolean(
      deferredPrompt ||
        (typeof window !== 'undefined' &&
          (window as unknown as {__kronosInstallPrompt?: BeforeInstallPromptEvent})
            .__kronosInstallPrompt)
    ),
    isInstalled,
    isStandalone,
    isNativeApp,
    isIOS,
    isAndroid,
    swReady,
    install,
    refreshServiceWorker,
  };
}
