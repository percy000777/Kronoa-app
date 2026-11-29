import React, {useState} from 'react';
import {
  Check,
  ChevronDown,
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
  variant?: 'button' | 'card' | 'discreet';
  dismissible?: boolean;
  alwaysShowInBrowser?: boolean;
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
  alwaysShowInBrowser = false,
}) => {
  const {isInstallable, isInstalled, isStandalone, isNativeApp, isIOS, isAndroid, install} =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [showApkFallback, setShowApkFallback] = useState(false);
  const [apkDownloadStarted, setApkDownloadStarted] = useState(false);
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

  // Hide permanently once opened inside the installed icon (standalone PWA or native APK)
  const isActuallyRunningInstalled = isNativeApp || isStandalone;
  const shouldHide = alwaysShowInBrowser
    ? isActuallyRunningInstalled
    : isActuallyRunningInstalled || isInstalled;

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
          text: 'Abre en Chrome o Safari y toca "Instalar app" para crear el ícono de KRONOS:',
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
    if (!needsExternalOpen) {
      setInstallingNow(true);
      try {
        if (readyDirectInstall) {
          const accepted = await install();
          if (accepted) return;
        } else {
          // Wait briefly in case browser fires beforeinstallprompt right after interaction
          await new Promise((r) => setTimeout(r, 120));
          const accepted = await install();
          if (accepted) return;
        }
      } finally {
        setInstallingNow(false);
      }
    }
    setShowApkFallback(false);
    setApkDownloadStarted(false);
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
        <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-zinc-800/90 bg-zinc-900/75 px-3 py-2 text-left backdrop-blur-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/kronos-icon-192.png"
              alt="KRONOS"
              className="h-8 w-8 rounded-lg border border-zinc-700/80 shrink-0"
            />
            <div className="min-w-0">
              <div className="text-xs font-bold text-zinc-100 truncate">
                Instalar app KRONOS
              </div>
              <p className="text-[10px] text-zinc-400 truncate">
                {readyDirectInstall
                  ? '1 ícono en tu pantalla · Auto-actualizable'
                  : '1 ícono directo en tu celular · Sin fallas'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={installingNow}
            onClick={triggerInstall}
            className="min-h-[32px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-3 py-1 text-[11px] font-extrabold text-emerald-200 hover:bg-emerald-500 hover:text-zinc-950 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5 shrink-0" />
            <span>{installingNow ? 'Instalando...' : 'Instalar app'}</span>
          </button>
        </div>
      ) : variant === 'card' ? (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-950/95 p-3 text-left shadow-sm">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="/kronos-icon-192.png"
                alt="Icono KRONOS"
                className="h-9 w-9 rounded-xl border border-zinc-700 shrink-0"
              />
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-white truncate">
                  Instalar app KRONOS
                </div>
                <p className="text-[11px] text-zinc-400 truncate">
                  {readyDirectInstall
                    ? '1 toque · Crea un solo ícono auto-actualizable'
                    : isIOS
                    ? 'iPhone: Safari → Agregar a inicio'
                    : 'Crea 1 ícono funcional en tu pantalla'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={installingNow}
                onClick={triggerInstall}
                className="min-h-[34px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-extrabold text-zinc-950 hover:bg-emerald-400 transition-colors whitespace-nowrap disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5 shrink-0" />
                <span>{installingNow ? 'Instalando...' : 'Instalar'}</span>
              </button>
              {dismissible && (
                <button
                  type="button"
                  onClick={handleDismiss}
                  aria-label="Ocultar aviso de instalación"
                  className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white hover:bg-zinc-800"
                >
                  <X className="h-4 w-4" />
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
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl font-bold transition-all active:scale-[0.98] disabled:opacity-60 ${
            fullWidth
              ? 'w-full min-h-[42px] px-4 py-2 text-xs sm:text-sm bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
              : 'px-2.5 py-1 text-[11px] sm:text-xs whitespace-nowrap shrink-0 min-h-[32px] sm:min-h-[34px] rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/25'
          }`}
        >
          <Download className="h-3.5 w-3.5 shrink-0" />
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
                    Instalar App KRONOS
                  </h3>
                  <p className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
                    <RefreshCw className="h-3 w-3 shrink-0" />
                    <span>1 solo ícono · Actualización automática</span>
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
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2.5">
                <p className="text-xs text-amber-950 leading-relaxed">
                  {inAppBrowser
                    ? 'Abriste el enlace dentro de WhatsApp / Messenger.'
                    : 'Estás en una vista previa.'}{' '}
                  Ábrelo en <strong>Chrome / Safari</strong> para instalar un único ícono funcional y sin pantalla blanca:
                </p>
                <a
                  href={isAndroid ? chromeIntentUrl : publicUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-extrabold text-white hover:bg-zinc-800"
                >
                  <ExternalLink className="h-4 w-4 shrink-0" />
                  <span>{isAndroid ? 'Abrir en Chrome para Instalar' : 'Abrir en Navegador'}</span>
                </a>
              </div>
            ) : isIOS ? (
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-800 space-y-2 leading-relaxed">
                <div className="font-bold text-zinc-950">Instalar en iPhone / iPad (Safari):</div>
                <ol className="list-decimal pl-4 space-y-1">
                  <li>
                    Toca <strong>Compartir (□↑)</strong> abajo en Safari.
                  </li>
                  <li>
                    Toca <strong>“Agregar a inicio”</strong>.
                  </li>
                  <li>
                    Se creará 1 solo ícono de <strong>KRONOS</strong> que se actualiza solo.
                  </li>
                </ol>
              </div>
            ) : isMobileDevice ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950 space-y-2">
                <div className="font-extrabold flex items-center gap-1.5">
                  <MoreVertical className="h-4 w-4 text-emerald-700 shrink-0" />
                  <span>Instala el ícono en 2 toques (Chrome):</span>
                </div>
                <ol className="list-decimal pl-4 space-y-1 text-[11px] text-emerald-900 leading-relaxed">
                  <li>
                    Toca el menú <strong>⋮</strong> arriba a la derecha de Chrome.
                  </li>
                  <li>
                    Elige <strong>“Instalar aplicación”</strong> (o <em>Agregar a la pantalla principal</em>).
                  </li>
                </ol>
                <p className="text-[10px] text-emerald-800 font-medium">
                  Se crea un solo ícono de KRONOS en tu pantalla y se actualiza solo con cada mejora.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950">
                  <strong>En Chrome o Edge (PC):</strong> haz clic en el botón de{' '}
                  <strong>Instalar</strong> en la barra de direcciones (arriba a la derecha) para crear el ícono auto-actualizable.
                </div>
                <a
                  href={cleanExeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-extrabold text-white hover:bg-zinc-800 transition-colors"
                >
                  <Monitor className="h-4 w-4 shrink-0" />
                  <span>O descargar Windows (.exe)</span>
                </a>
              </div>
            )}

            {isMobileDevice && !isIOS && (
              <div className="pt-0.5">
                <button
                  type="button"
                  onClick={() => setShowApkFallback((prev) => !prev)}
                  className="flex w-full items-center justify-center gap-1 text-[11px] font-semibold text-zinc-500 hover:text-zinc-800 py-1"
                >
                  <span>¿Prefieres descargar el instalador APK?</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${showApkFallback ? 'rotate-180' : ''}`}
                  />
                </button>
                {showApkFallback && (
                  <div className="mt-2 rounded-xl border border-zinc-200 bg-zinc-50 p-2.5 space-y-2">
                    <a
                      href={cleanApkUrl}
                      download="KRONOS-Android.apk"
                      onClick={() => setApkDownloadStarted(true)}
                      className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-zinc-800 transition-colors"
                    >
                      <Smartphone className="h-4 w-4 shrink-0" />
                      <span>
                        {apkDownloadStarted
                          ? 'Volver a descargar APK (.apk)'
                          : 'Descargar e Instalar APK (.apk)'}
                      </span>
                    </a>
                    {apkDownloadStarted ? (
                      <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-2 text-[11px] text-emerald-950 leading-snug">
                        <strong>Descarga iniciada:</strong> apenas termine (1–3 seg.), toca{' '}
                        <strong>“Abrir”</strong> en la barra inferior o notificación de tu celular y
                        se abrirá automáticamente el cuadro de <strong>Instalar</strong>.
                      </div>
                    ) : (
                      <p className="text-[10px] text-zinc-500 text-center">
                        Si ya instalaste desde Chrome, no descargues el APK para no duplicar íconos.
                      </p>
                    )}
                  </div>
                )}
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
                    <span>Copiar o compartir enlace</span>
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
