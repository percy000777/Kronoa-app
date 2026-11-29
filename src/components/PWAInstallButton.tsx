import React, {useState} from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  MonitorSmartphone,
  RefreshCw,
  Smartphone,
  X,
} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';
import {
  getPublicShareUrl,
  isAiStudioUrl,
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
  const {isInstallable, isInstalled, isIOS, isAndroid, swReady, install, refreshServiceWorker} =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [checkingSw, setCheckingSw] = useState(false);
  const [swCheckMsg, setSwCheckMsg] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(() => {
    if (!dismissible || typeof sessionStorage === 'undefined') return false;
    try {
      return sessionStorage.getItem('kronos_install_banner_dismissed') === '1';
    } catch {
      return false;
    }
  });

  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;
  const onPrivateDev = isPrivateDevPreview();
  const inAppBrowser = isEmbeddedInAppBrowser();
  const currentHref = typeof window !== 'undefined' ? window.location.origin : '';
  const publicUrl = getPublicShareUrl(sharedAppUrl, customPublicUrl);
  const needsExternalOpen = isInIframe || inAppBrowser;
  const usingAiStudioDomain = isAiStudioUrl(publicUrl || currentHref);
    const cleanApkUrl = (apkDownloadUrl || 'https://github.com').trim();
  const cleanExeUrl = 'https://github.com';

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // ignore
    }
  };

  if (isInstalled || (dismissible && dismissed)) {
    return null;
  }


  const readyDirectInstall = isInstallable && !needsExternalOpen;

  const triggerInstall = async () => {
    if (readyDirectInstall) {
      const accepted = await install();
      if (!accepted) {
        setShowGuide(true);
      }
    } else {
      setShowGuide(true);
    }
  };

  const handleCheckPwa = async () => {
    setCheckingSw(true);
    setSwCheckMsg(null);
    const updated = await refreshServiceWorker();
    setCheckingSw(false);
    if (isInstallable) {
      void install();
      return;
    }

    setSwCheckMsg(
      updated
        ? 'Motor PWA activo. Si Chrome no abre la ventana automática (porque antes se cerró o hay otro acceso), usa el menú ⋮ arriba a la derecha → "Agregar a la pantalla principal" → "Instalar aplicación".'
        : 'Abre este enlace en Google Chrome (no en WhatsApp) y usa el menú ⋮ → "Instalar aplicación".'
    );
  };

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem('kronos_install_banner_dismissed', '1');
    } catch {
      // ignore
    }
  };

  return (
    <>
      {variant === 'card' ? (
        <div className="rounded-2xl border border-emerald-500/35 bg-zinc-900/95 p-3.5 text-left space-y-2 shadow-sm">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="/kronos-icon-192.png"
                alt="App KRONOS"
                className="h-11 w-11 rounded-xl border border-zinc-700 shadow-sm shrink-0"
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-extrabold text-white truncate">
                    Instalar KRONOS en Celular / PC
                  </span>
                  <span className="rounded bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-emerald-300">
                    {swReady ? 'Offline Listo' : 'App PWA'}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-300 truncate">
                  {isIOS
                    ? 'iPhone / iPad · Ícono en pantalla y uso offline'
                    : 'Crea el ícono KRONOS en tu pantalla · Funciona con y sin línea'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={triggerInstall}
                className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition-all active:scale-[0.98] whitespace-nowrap bg-emerald-400 text-zinc-950 hover:bg-emerald-300 shadow-xs"
              >
                <Download className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {readyDirectInstall
                    ? 'Descargar App'
                    : isIOS
                    ? 'Instalar iPhone'
                    : 'Instalar App'}
                </span>
              </button>
              {dismissible && (
                <button
                  type="button"
                  onClick={handleDismiss}
                  aria-label="Ocultar aviso de instalación"
                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl border border-zinc-700 bg-zinc-800/80 text-zinc-400 hover:text-white hover:bg-zinc-700"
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
          onClick={triggerInstall}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl font-extrabold transition-all active:scale-[0.98] ${
            fullWidth
              ? 'w-full min-h-[44px] px-4 py-2.5 text-xs sm:text-sm'
              : 'px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs whitespace-nowrap shrink-0 min-h-[34px] sm:min-h-[36px] rounded-lg'
          } ${
            readyDirectInstall
              ? 'bg-emerald-400 text-zinc-950 hover:bg-emerald-300 shadow-xs'
              : fullWidth
              ? 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
              : 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30'
          }`}
          title="Descargar e instalar KRONOS con su ícono en tu equipo o celular (online y offline)"
        >
          <Download className="h-3.5 w-3.5 shrink-0" />
          {label ? (
            <span>{readyDirectInstall ? 'Descargar e Instalar App KRONOS' : label}</span>
          ) : (
            <>
              <span className={compactMobile ? 'hidden sm:inline' : ''}>
                {readyDirectInstall ? 'Descargar App' : 'Instalar App'}
              </span>
              {compactMobile && <span className="sm:hidden">App</span>}
            </>
          )}
        </button>
      )}

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/75 p-4 backdrop-blur-xs text-left">
          <div className="w-full max-w-md rounded-2xl border border-zinc-300 bg-white p-5 shadow-xl max-h-[90vh] overflow-y-auto text-zinc-900">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/kronos-icon-192.png"
                  alt="Icono KRONOS"
                  className="h-12 w-12 rounded-2xl border border-zinc-200 shadow-sm shrink-0"
                />
                <div>
                  <h3 className="text-base font-bold text-zinc-900">Instalar KRONOS como App</h3>
                  <p className="text-xs text-zinc-600">
                    Para abrir sin barra de Chrome/Google y trabajar Offline.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
                aria-label="Cerrar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-bold">
              <span
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 ${
                  swReady ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-900'
                }`}
              >
                {swReady ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5" />
                )}
                <span>Motor App Offline: {swReady ? 'Activo' : 'Iniciando'}</span>
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 ${
                  usingAiStudioDomain ? 'bg-sky-100 text-sky-900' : 'bg-emerald-100 text-emerald-900'
                }`}
              >
                <span>{usingAiStudioDomain ? 'Vista AI Studio' : 'Dominio Render / Propio'}</span>
              </span>
            </div>

            {inAppBrowser && (
              <div className="mt-3 rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-950 space-y-1">
                <div className="font-extrabold">Estás dentro del navegador de WhatsApp / Red Social</div>
                <p className="leading-relaxed">
                  WhatsApp no permite instalar iconos de apps. Toca <strong>⋮</strong> (arriba a la
                  derecha) y elige <strong>Abrir en Chrome</strong> (Android) o{' '}
                  <strong>Abrir en Safari</strong> (iPhone).
                </p>
              </div>
            )}

            {!inAppBrowser && (isInIframe || onPrivateDev) && (
              <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 space-y-1">
                <div className="font-extrabold">¿Por qué no sale el ícono al instalar aquí?</div>
                <p className="leading-relaxed">
                  Estás dentro de AI Studio. Si instalas aquí, Chrome guarda la barra de Google/AI Studio y
                  no el ícono de KRONOS. Pulsa abajo <strong>Abrir enlace directo</strong> en una pestaña
                  nueva de Chrome e instala desde allá.
                </p>
              </div>
            )}

            {usingAiStudioDomain && !needsExternalOpen && (
              <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 space-y-1">
                <div className="font-extrabold">Importante para que Android ponga el ícono real:</div>
                <p className="leading-relaxed">
                  Si en AI Studio → Share la app está en <strong>Restricted</strong>, Google bloquea la
                  descarga del ícono KRONOS al celular y Chrome crea un acceso con barra de búsqueda. Cambia
                  Share a <strong>Public</strong> o usa tu dominio de <strong>Render</strong>.
                </p>
              </div>
            )}

            {publicUrl && (
              <div className="mt-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 space-y-2 text-xs">
                <div className="font-bold text-zinc-800">
                  {usingAiStudioDomain
                    ? 'Enlace Público Actual:'
                    : 'Dominio Oficial de la App (Render):'}
                </div>
                <div className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-zinc-800 break-all">
                  {publicUrl}
                </div>
                <div className="flex gap-2">
                  <a
                    href={publicUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-zinc-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-zinc-800"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>{isInIframe ? 'Abrir fuera de AI Studio' : 'Abrir enlace'}</span>
                  </a>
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
    if (!dismissible || typeof sessionStorage === 'undefined') return false;
    try {
      return sessionStorage.getItem('kronos_install_banner_dismissed') === '1';
    } catch {
      return false;
    }
  });

  // Detecta si ya está instalada como App nativa (Capacitor APK) o PWA en pantalla
  const isNativeOrStandalone =
    isInstalled ||
    (typeof window !== 'undefined' &&
      (Boolean(
        (window as unknown as {Capacitor?: {isNativePlatform?: () => boolean}}).Capacitor?.isNativePlatform?.()
      ) ||
        window.matchMedia?.('(display-mode: standalone)').matches ||
        Boolean((window.navigator as unknown as {standalone?: boolean}).standalone)));

  // Detecta si es dispositivo móvil o PC
  const isMobileDevice =
    isAndroid ||
    isIOS ||
    (typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent));

  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;
  const inAppBrowser = isEmbeddedInAppBrowser();
  const publicUrl = getPublicShareUrl(sharedAppUrl, customPublicUrl);
  const needsExternalOpen = isInIframe || inAppBrowser;

  const cleanApkUrl = (
    apkDownloadUrl ||
    'https://github.com'
  ).trim();
  const cleanExeUrl =
    'https://github.com';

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
      // Si cancela el diálogo nativo, copia el enlace al portapapeles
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
      const accepted = await install();
      if (!accepted) {
        setShowGuide(true);
      }
    } else {
      setShowGuide(true);
    }
  };

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem('kronos_install_banner_dismissed', '1');
    } catch {
      // ignore
    }
  };

  // Barra pequeña y sobria para compartir enlace web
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

  // Una vez instalada la app (o cerrada la tarjeta), oculta el botón de instalar y deja solo la barra sobria
  if (isNativeOrStandalone || (dismissible && dismissed)) {
    return shareBar;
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
                  download="KRONOS-Android.apk"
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
                  download="KRONOS-Windows-Setup.exe"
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
