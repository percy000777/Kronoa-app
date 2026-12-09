import React, {useState} from 'react';
import {Download, QrCode, X} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';
import {
  getPublicShareUrl,
  isEmbeddedInAppBrowser,
  isPrivateDevPreview,
} from '../utils/appUrls';
import {InstallKronosModal} from './InstallKronosModal';
import {KronosLogoMark} from './KronosLogoMark';

interface PWAInstallButtonProps {
  sharedAppUrl?: string;
  customPublicUrl?: string;
  compactMobile?: boolean;
  fullWidth?: boolean;
  label?: string;
  variant?: 'button' | 'card' | 'discreet';
  dismissible?: boolean;
  alwaysShowInBrowser?: boolean;
  alwaysOpenGuide?: boolean;
  buttonTone?: 'dark' | 'light';
}

function buildAndroidChromeIntentUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return `intent://${parsed.host}${parsed.pathname}${parsed.search}#Intent;scheme=${parsed.protocol.replace(
      ':',
      ''
    )};package=com.android.chrome;end`;
  } catch {
    return rawUrl;
  }
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  sharedAppUrl,
  customPublicUrl,
  compactMobile = false,
  fullWidth = false,
  label,
  variant = 'button',
  dismissible = false,
  alwaysShowInBrowser = false,
  alwaysOpenGuide = false,
  buttonTone = 'dark',
}) => {
  const {
    isInstallable,
    isInstalled,
    hasPriorInstallHint,
    isStandalone,
    isNativeApp,
    isIOS,
    isAndroid,
    install,
  } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [installingNow, setInstallingNow] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    if (!dismissible || typeof localStorage === 'undefined') return false;
    try {
      return localStorage.getItem('kronos_install_banner_dismissed') === '1';
    } catch {
      return false;
    }
  });

  const isActuallyRunningInstalled = isNativeApp || isStandalone;
  const shouldHide = alwaysOpenGuide
    ? false
    : alwaysShowInBrowser
    ? isActuallyRunningInstalled
    : isActuallyRunningInstalled || isInstalled;

  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;
  const inAppBrowser = isEmbeddedInAppBrowser();
  const onPrivateDev = isPrivateDevPreview();
  const publicUrl = getPublicShareUrl(sharedAppUrl, customPublicUrl);
  const needsExternalOpen = isInIframe || inAppBrowser || onPrivateDev;

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const isLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(currentOrigin);
  let canonicalOrigin = '';
  try {
    if (publicUrl) canonicalOrigin = new URL(publicUrl).origin;
  } catch {
    canonicalOrigin = '';
  }
  const hasCanonicalMismatch = Boolean(
    !isLocalhost &&
      !isNativeApp &&
      canonicalOrigin &&
      currentOrigin &&
      canonicalOrigin !== currentOrigin
  );

  const readyDirectInstall = isInstallable && !needsExternalOpen;

  const handleDirectInstall = async () => {
    setInstallingNow(true);
    try {
      const accepted = await install();
      if (accepted) setShowGuide(false);
    } finally {
      setInstallingNow(false);
    }
  };

  const triggerInstall = async () => {
    if (alwaysOpenGuide) {
      setShowGuide(true);
      return;
    }
    if (!needsExternalOpen) {
      setInstallingNow(true);
      try {
        if (readyDirectInstall) {
          const accepted = await install();
          if (accepted) return;
        } else {
          await new Promise((r) => setTimeout(r, 100));
          const accepted = await install();
          if (accepted) return;
        }
      } finally {
        setInstallingNow(false);
      }
    }
    setShowGuide(true);
  };

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem('kronos_install_banner_dismissed', '1');
    } catch {
      // ignore
    }
  };

  const chromeIntentUrl =
    isAndroid && publicUrl ? buildAndroidChromeIntentUrl(publicUrl) : publicUrl;

  if (shouldHide || (dismissible && dismissed)) {
    return null;
  }

  return (
    <>
      {variant === 'discreet' ? (
        <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-zinc-800/90 bg-zinc-900/90 px-3.5 py-2.5 text-left">
          <div className="flex items-center gap-2.5 min-w-0">
            <KronosLogoMark className="h-9 w-9 rounded-lg border border-zinc-700/80" />
            <div className="min-w-0">
              <div className="text-sm font-bold text-zinc-100 truncate">Instalar KRONOS</div>
              <p className="text-xs text-zinc-300 truncate">
                {readyDirectInstall
                  ? '1 toque · QR y guía Android/iPhone'
                  : 'QR, enlace corto y pasos para celular'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowGuide(true)}
              aria-label="Ver QR y pasos de instalación"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-zinc-700 bg-zinc-950 text-zinc-200 hover:bg-zinc-800 cursor-pointer"
            >
              <QrCode className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={installingNow}
              onClick={triggerInstall}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-400/60 bg-emerald-500 px-3.5 py-2 text-sm font-extrabold text-zinc-950 hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 touch-manipulation cursor-pointer"
            >
              <Download className="h-4 w-4 shrink-0 pointer-events-none" />
              <span>{installingNow ? 'Instalando...' : 'Instalar app'}</span>
            </button>
          </div>
        </div>
      ) : variant === 'card' ? (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-3.5 text-left shadow-sm">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <KronosLogoMark className="h-10 w-10 rounded-xl border border-zinc-700" />
              <div className="min-w-0">
                <div className="text-sm font-extrabold text-white truncate">Instalar KRONOS</div>
                <p className="text-xs text-zinc-300 truncate">
                  {readyDirectInstall
                    ? '1 toque · Crea un solo ícono auto-actualizable'
                    : isIOS
                    ? 'iPhone: Safari → Compartir → Agregar a inicio'
                    : 'QR y guía para Android y iPhone'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={installingNow}
                onClick={triggerInstall}
                className="min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-extrabold text-zinc-950 hover:bg-emerald-400 transition-colors whitespace-nowrap disabled:opacity-60 touch-manipulation cursor-pointer"
              >
                <Download className="h-4 w-4 shrink-0 pointer-events-none" />
                <span>{installingNow ? 'Instalando...' : 'Instalar'}</span>
              </button>
              {dismissible && (
                <button
                  type="button"
                  onClick={handleDismiss}
                  aria-label="Ocultar aviso de instalación"
                  className="min-h-[48px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white hover:bg-zinc-800 touch-manipulation cursor-pointer"
                >
                  <X className="h-4 w-4 pointer-events-none" />
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={installingNow}
          onClick={triggerInstall}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl font-bold transition-all active:scale-[0.98] disabled:opacity-60 touch-manipulation cursor-pointer ${
            fullWidth
              ? 'w-full min-h-[48px] px-4 py-2 text-sm bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
              : buttonTone === 'light'
              ? 'min-h-[44px] px-3.5 py-2 text-xs whitespace-nowrap shrink-0 rounded-xl border border-emerald-600/30 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
              : 'px-2.5 py-1.5 text-xs sm:text-sm whitespace-nowrap shrink-0 min-h-[36px] sm:min-h-[40px] rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-emerald-100 hover:bg-emerald-500/30'
          }`}
        >
          {alwaysOpenGuide ? (
            <QrCode className="h-4 w-4 shrink-0 pointer-events-none" />
          ) : (
            <Download className="h-4 w-4 shrink-0 pointer-events-none" />
          )}
          {label ? (
            <>
              <span className={compactMobile ? 'hidden sm:inline' : ''}>{label}</span>
              {compactMobile && <span className="sm:hidden">Instalar</span>}
            </>
          ) : (
            <>
              <span className={compactMobile ? 'hidden sm:inline' : ''}>Instalar app</span>
              {compactMobile && <span className="sm:hidden">Instalar</span>}
            </>
          )}
        </button>
      )}

      <InstallKronosModal
        open={showGuide}
        publicUrl={publicUrl}
        chromeIntentUrl={chromeIntentUrl}
        isAndroid={isAndroid}
        isIOS={isIOS}
        needsExternalOpen={needsExternalOpen}
        inAppBrowser={inAppBrowser}
        onPrivateDev={onPrivateDev}
        hasCanonicalMismatch={hasCanonicalMismatch}
        hasPriorInstallHint={hasPriorInstallHint}
        readyDirectInstall={readyDirectInstall}
        installingNow={installingNow}
        onDirectInstall={handleDirectInstall}
        onClose={() => setShowGuide(false)}
      />
    </>
  );
};
