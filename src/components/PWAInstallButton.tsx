import React, {useState} from 'react';
import {
  Check,
  Download,
  ExternalLink,
  Monitor,
  MoreVertical,
  RefreshCw,
  Share2,
  Smartphone,
  X,
} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';
import {
  getPublicShareUrl,
  isEmbeddedInAppBrowser,
  isPrivateDevPreview,
} from '../utils/appUrls';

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
  apkDownloadUrl,
  compactMobile = false,
  fullWidth = false,
  label,
  variant = 'button',
  dismissible = false,
}) => {
  const {isInstallable, isInstalled, isStandalone, isNativeApp, isIOS, isAndroid, install} =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [installingNow, setInstallingNow] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    if (!dismissible || typeof localStorage === 'undefined') return false;
    try {
      return localStorage.getItem('kronos_install_banner_dismissed') === '1';
    } catch {
      return false;
    }
  });

  const isNativeOrStandalone = isNativeApp || isStandalone || isInstalled;

  const isMobileDevice =
    isAndroid ||
    isIOS ||
    (typeof navigator !== 'undefined' &&
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent));

  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;
  const inAppBrowser = isEmbeddedInAppBrowser();
  const onPrivateDev = isPrivateDevPreview();
  const publicUrl = getPublicShareUrl(sharedAppUrl, customPublicUrl);
  const needsExternalOpen = isInIframe || inAppBrowser || onPrivateDev;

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
          text: 'Abre en Chrome o Safari y crea el ícono de KRONOS en tu celular (se actualiza solo):',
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

  const triggerInstall = async () => {
    if (readyDirectInstall) {
      setInstallingNow(true);
      try {
        const accepted = await install();
        if (accepted) {
          return;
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

  const shareBar =
    variant === 'card' && publicUrl ? (
      <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800/90 bg-zinc-950/90 px-3 py-1.5 text-xs text-zinc-300">
        <span className="truncate text-[11px] text-zinc-400">
          Compartir app con otro chofer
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
          <div className="rounded-2xl border border-emerald-500/35 bg-zinc-950/95 p-3 text-left shadow-sm">
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/kronos-icon-192.png"
                  alt="Icono KRONOS"
                  className="h-10 w-10 rounded-xl border border-emerald-500/40 shrink-0 shadow-xs"
                />
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-white truncate">
                    Crear Ícono KRONOS en Pantalla
                  </div>
                  <p className="text-[11px] text-zinc-400 truncate">
                    {readyDirectInstall
                      ? 'Instala en 1 toque · Se actualiza solo'
                      : isIOS
                      ? 'iPhone: Safari → Agregar a inicio'
                      : isMobileDevice
                      ? 'Ícono con actualización automática o APK'
                      : 'App de escritorio con actualización automática'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={installingNow}
                  onClick={triggerInstall}
                  className="min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-extrabold text-zinc-950 hover:bg-emerald-400 transition-colors whitespace-nowrap disabled:opacity-60"
                >
                  <Download className="h-3.5 w-3.5 shrink-0" />
                  <span>{readyDirectInstall ? 'Crear Ícono' : 'Instalar'}</span>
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
          disabled={installingNow}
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
              <span className={compactMobile ? 'hidden sm:inline' : ''}>Instalar Ícono</span>
              {compactMobile && <span className="sm:hidden">App</span>}
            </>
          )}
        </button>
      )}

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/80 p-4 backdrop-blur-xs text-left">
          <div className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xl text-zinc-900 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <img
                  src="/kronos-icon-192.png"
                  alt="Icono KRONOS"
                  className="h-11 w-11 rounded-xl border border-zinc-200 shadow-xs shrink-0"
                />
                <div>
                  <h3 className="text-sm font-extrabold text-zinc-900">
                    Instalar Ícono KRONOS
                  </h3>
                  <p className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
                    <RefreshCw className="h-3 w-3 shrink-0" />
                    <span>Actualización automática en cada mejora</span>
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

            {needsExternalOpen && publicUrl ? (
              <div className="space-y-2.5">
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2.5">
                  <p className="text-xs text-amber-950 leading-relaxed">
                    {inAppBrowser
                      ? 'Abriste KRONOS dentro de WhatsApp / Messenger.'
                      : 'Estás viendo KRONOS dentro de una vista previa.'}{' '}
                    Para crear el <strong>ícono KRONOS sin pantalla blanca</strong> y con actualización automática, ábrelo en tu navegador público:
                  </p>
                  <a
                    href={isAndroid ? chromeIntentUrl : publicUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-extrabold text-white hover:bg-zinc-800"
                  >
                    <ExternalLink className="h-4 w-4 shrink-0" />
                    <span>{isAndroid ? 'Abrir en Chrome' : 'Abrir en Navegador'}</span>
                  </a>
                </div>
                {isMobileDevice && !isIOS && (
                  <a
                    href={cleanApkUrl}
                    download="KRONOS-Android.apk"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 transition-colors"
                  >
                    <Smartphone className="h-4 w-4 shrink-0" />
                    <span>O descargar Android (.apk)</span>
                  </a>
                )}
              </div>
            ) : isIOS ? (
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-800 space-y-2 leading-relaxed">
                <div className="font-bold text-zinc-950">Pasos en iPhone / iPad (Safari):</div>
                <ol className="list-decimal pl-4 space-y-1">
                  <li>
                    Toca el botón <strong>Compartir (□↑)</strong> en la barra inferior de Safari.
                  </li>
                  <li>
                    Elige <strong>“Agregar a inicio”</strong>.
                  </li>
                  <li>
                    Se creará el ícono oficial de <strong>KRONOS</strong> y se actualizará solo cada vez que lo abras.
                  </li>
                </ol>
              </div>
            ) : isMobileDevice ? (
              <div className="space-y-2.5">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950 space-y-1.5">
                  <div className="font-extrabold flex items-center gap-1.5">
                    <MoreVertical className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                    <span>Opción 1 (Recomendada): Ícono Web Auto-Actualizable</span>
                  </div>
                  <p className="leading-relaxed text-[11px] text-emerald-900">
                    En Chrome toca el menú <strong>⋮</strong> (arriba a la derecha) →{' '}
                    <strong>“Agregar a la pantalla principal”</strong> →{' '}
                    <strong>“Instalar aplicación”</strong>. Así tendrás el ícono KRONOS y cada mejora nueva se descargará automáticamente sin volver a instalar nada.
                  </p>
                </div>

                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 space-y-2">
                  <div className="text-[11px] font-bold text-zinc-700">
                    Opción 2: Descargar Archivo Android (.apk)
                  </div>
                  <a
                    href={cleanApkUrl}
                    download="KRONOS-Android.apk"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 transition-colors"
                  >
                    <Smartphone className="h-4 w-4 shrink-0" />
                    <span>Descargar Android (.apk)</span>
                  </a>
                  <p className="text-[10px] text-zinc-500 text-center">
                    Instala el ícono KRONOS en tu celular y te avisará cuando exista una nueva versión.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950">
                  <strong>En Chrome o Edge (PC):</strong> haz clic en el ícono de{' '}
                  <strong>Instalar</strong> en la barra de direcciones (arriba a la derecha) para crear el acceso directo KRONOS auto-actualizable.
                </div>
                <a
                  href={cleanExeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-extrabold text-white hover:bg-zinc-800 transition-colors"
                >
                  <Monitor className="h-4 w-4 shrink-0" />
                  <span>Descargar Windows (.exe)</span>
                </a>
              </div>
            )}

            {publicUrl && (
              <button
                type="button"
                onClick={handleShareWebLink}
                className="flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 transition-colors"
              >
                {copiedUrl ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    <span className="text-emerald-700">Enlace copiado</span>
                  </>
                ) : (
                  <>
                    <Share2 className="h-3.5 w-3.5 text-zinc-500" />
                    <span>Copiar o compartir enlace para instalar</span>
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
