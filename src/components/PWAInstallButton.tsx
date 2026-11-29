import React, {useState} from 'react';
import {
  Check,
  Download,
  Monitor,
  Share2,
  Smartphone,
  X,
} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';
import {getPublicShareUrl, isEmbeddedInAppBrowser} from '../utils/appUrls';

interface PWAInstallButtonProps {
  sharedAppUrl?: string;
  customPublicUrl?: string;
  apkDownloadUrl?: string;
  compactMobile?: boolean;
  fullWidth?: boolean;
  label?: string;
  variant?: 'button' | 'card';
  dismissible?: boolean;
}

const REPO_URL = [
  'https://github.com',
  'percy000777',
  'Kronoa-app',
  'releases',
  'latest',
  'download',
].join('/');

const DEFAULT_APK_URL = REPO_URL + '/KRONOS-Android.apk';
const DEFAULT_EXE_URL = REPO_URL + '/KRONOS-Windows-Setup.exe';

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  sharedAppUrl,
  customPublicUrl,
  apkDownloadUrl,
  compactMobile = false,
  fullWidth = false,
  label,
  variant = 'button',
  dismissible = false,
}) => {
  const {isInstallable, isInstalled, isIOS, isAndroid, install} = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    if (!dismissible || typeof localStorage === 'undefined') return false;
    try {
      return localStorage.getItem('kronos_install_banner_dismissed') === '1';
    } catch {
      return false;
    }
  });

  const isNativeOrStandalone =
    isInstalled ||
    (typeof window !== 'undefined' &&
      (Boolean(
        (window as unknown as {Capacitor?: {isNativePlatform?: () => boolean}}).Capacitor?.isNativePlatform?.()
      ) ||
        window.matchMedia?.('(display-mode: standalone)').matches ||
        window.matchMedia?.('(display-mode: fullscreen)').matches ||
        Boolean((window.navigator as unknown as {standalone?: boolean}).standalone)));

  const isMobileDevice =
    isAndroid ||
    isIOS ||
    (typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent));

  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;
  const inAppBrowser = isEmbeddedInAppBrowser();
  const publicUrl = getPublicShareUrl(sharedAppUrl, customPublicUrl);
  const needsExternalOpen = isInIframe || inAppBrowser;

  const cleanApkUrl =
    apkDownloadUrl && apkDownloadUrl.includes('/releases/')
      ? apkDownloadUrl.trim()
      : DEFAULT_APK_URL;
  const cleanExeUrl = DEFAULT_EXE_URL;

  const handleShareWebLink = async () => {
    if (!publicUrl) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({
          title: 'KRONOS · Control de Flotas',
          text: 'Descarga o abre KRONOS para el control de pasajeros de tu unidad:',
          url: publicUrl,
        });
        return;
      }
    } catch {
      // ignore
    }

    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2200);
    } catch {
      // ignore
    }
  };

  const readyDirectInstall = isInstallable && !needsExternalOpen;

  const triggerAutoDownload = (href: string, filename: string) => {
    if (typeof document === 'undefined') return;
    const link = document.createElement('a');
    link.href = href;
    link.download = filename;
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const triggerInstall = async () => {
    if (readyDirectInstall) {
      const accepted = await install();
      if (accepted) {
        return;
      }
    }
    if (isMobileDevice && !isIOS) {
      triggerAutoDownload(cleanApkUrl, 'KRONOS-Android.apk');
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

  const shareBar =
    variant === 'card' && publicUrl ? (
      <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800/90 bg-zinc-950/90 px-3 py-1.5 text-xs text-zinc-300">
        <span className="truncate text-[11px] text-zinc-400">
          Compartir app con otro conductor
        </span>
        <button
          type="button"
          onClick={handleShareWebLink}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700/90 bg-zinc-900 px-2.5 py-1 text-[11px] font-semibold text-zinc-100 hover:bg-zinc-800 hover:text-white transition-colors shrink-0"
        >
          {copiedUrl ? (
            <>
              <Check className="h-3 w-3 text-emerald-400" />
              <span className="text-emerald-300">Enlace copiado</span>
            </>
          ) : (
            <>
              <Share2 className="h-3 w-3 text-zinc-300" />
              <span>Compartir enlace web</span>
            </>
          )}
        </button>
      </div>
    ) : null;

  if (isNativeOrStandalone || (dismissible && dismissed)) {
    return null;
  }

  return (
    <>
      {variant === 'card' ? (
        <div className="space-y-2">
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950/95 p-3 text-left shadow-sm">
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/kronos-icon-192.png"
                  alt="App KRONOS"
                  className="h-9 w-9 rounded-xl border border-zinc-800 shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">
                    Instalar KRONOS
                  </div>
                  <p className="text-[11px] text-zinc-400 truncate">
                    {isMobileDevice
                      ? 'Descarga directa para tu celular'
                      : 'Descarga directa para tu computadora'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={triggerInstall}
                  className="min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-extrabold text-zinc-950 hover:bg-emerald-400 transition-colors whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5 shrink-0" />
                  <span>Instalar</span>
                </button>
                {dismissible && (
                  <button
                    type="button"
                    onClick={handleDismiss}
                    aria-label="Ocultar aviso de instalación"
                    className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white hover:bg-zinc-800"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
          {shareBar}
        </div>
      ) : (
        <button
          type="button"
          onClick={triggerInstall}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl font-extrabold transition-all active:scale-[0.98] ${
            fullWidth
              ? 'w-full min-h-[42px] px-4 py-2 text-xs sm:text-sm bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
              : 'px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs whitespace-nowrap shrink-0 min-h-[34px] sm:min-h-[36px] rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30'
          }`}
        >
          <Download className="h-3.5 w-3.5 shrink-0" />
          {label ? (
            <span>{label}</span>
          ) : (
            <>
              <span className={compactMobile ? 'hidden sm:inline' : ''}>Instalar App</span>
              {compactMobile && <span className="sm:hidden">App</span>}
            </>
          )}
        </button>
      )}

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/75 p-4 backdrop-blur-xs text-left">
          <div className="w-full max-w-xs rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xl text-zinc-900 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <img
                  src="/kronos-icon-192.png"
                  alt="Icono KRONOS"
                  className="h-9 w-9 rounded-xl border border-zinc-200 shrink-0"
                />
                <div>
                  <h3 className="text-sm font-extrabold text-zinc-900">Instalar KRONOS</h3>
                  <p className="text-[11px] text-zinc-500">
                    {isMobileDevice ? 'Versión para Celular' : 'Versión para PC'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-800"
                aria-label="Cerrar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <p className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-700 leading-relaxed">
                En Safari toca <strong>Compartir (□↑)</strong> →{' '}
                <strong>Agregar a inicio</strong> para instalar KRONOS en tu pantalla.
              </p>
            ) : isMobileDevice ? (
              <div className="space-y-2">
                <a
                  href={cleanApkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 transition-colors"
                >
                  <Smartphone className="h-4 w-4 shrink-0" />
                  <span>Descargar Android (.apk)</span>
                </a>
                <p className="text-[11px] text-zinc-500 text-center">
                  Abre el archivo descargado para instalar la app.
                   </p>
              </div>
            ) : (
              <div className="space-y-2">
                <a
                  href={cleanExeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-extrabold text-white hover:bg-zinc-800 transition-colors"
                >
                  <Monitor className="h-4 w-4 shrink-0" />
                  <span>Descargar Windows (.exe)</span>
                </a>
                <p className="text-[11px] text-zinc-500 text-center">
                  Ejecuta el instalador para abrir KRONOS en tu escritorio.
                </p>
              </div>
            )}

            {publicUrl && (
              <button
                type="button"
                onClick={handleShareWebLink}
                className="flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1 text-[11px] font-semibold text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 transition-colors"
              >
                {copiedUrl ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    <span className="text-emerald-700">Enlace copiado</span>
                  </>
                ) : (
                  <>
                    <Share2 className="h-3.5 w-3.5 text-zinc-500" />
                    <span>Compartir enlace web</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
};
