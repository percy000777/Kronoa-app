import {useEffect, useState} from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{outcome: 'accepted' | 'dismissed'; platform: string}>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() => {
    if (typeof window === 'undefined') return null;
    return (
      (window as unknown as {__kronosInstallPrompt?: BeforeInstallPromptEvent}).__kronosInstallPrompt ||
      null
    );
  });
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [swReady, setSwReady] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return Boolean((window as unknown as {__kronosSwReady?: boolean}).__kronosSwReady);
  });

  useEffect(() => {
    const checkStandalone = () =>
      window.matchMedia('(display-mode: fullscreen)').matches ||
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as {standalone?: boolean}).standalone === true;

    const updateInstalledState = () => setIsInstalled(checkStandalone());
    updateInstalledState();

    const mqStandalone = window.matchMedia('(display-mode: standalone)');
    const mqFullscreen = window.matchMedia('(display-mode: fullscreen)');
    mqStandalone.addEventListener?.('change', updateInstalledState);
    mqFullscreen.addEventListener?.('change', updateInstalledState);

    const userAgent = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(userAgent));

    if ('serviceWorker' in navigator) {
      if (navigator.serviceWorker.controller) {
        setSwReady(true);
      }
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
      setDeferredPrompt(early);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      (window as unknown as {__kronosInstallPrompt?: BeforeInstallPromptEvent}).__kronosInstallPrompt =
        promptEvent;
      setDeferredPrompt(promptEvent);
    };

    const handleReady = () => {
      const captured = (window as unknown as {__kronosInstallPrompt?: BeforeInstallPromptEvent})
        .__kronosInstallPrompt;
      if (captured) setDeferredPrompt(captured);
    };

    const handleSwReady = () => {
      setSwReady(true);
    };

    const handleAppInstalled = () => {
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
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('kronos-install-ready', handleReady);
      window.removeEventListener('kronos-sw-ready', handleSwReady);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const {outcome} = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      (window as unknown as {__kronosInstallPrompt?: BeforeInstallPromptEvent}).__kronosInstallPrompt =
        undefined;
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    swReady,
    install,
  };
}
