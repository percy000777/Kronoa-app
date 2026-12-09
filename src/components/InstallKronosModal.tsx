import React, {useMemo, useState} from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  MoreVertical,
  QrCode,
  RefreshCw,
  Share2,
  Smartphone,
  X,
} from 'lucide-react';
import {generateQrMatrix} from '../utils/qrCode';
import {KronosLogoMark} from './KronosLogoMark';

interface InstallKronosModalProps {
  open: boolean;
  publicUrl: string;
  chromeIntentUrl?: string;
  isAndroid?: boolean;
  isIOS?: boolean;
  needsExternalOpen?: boolean;
  inAppBrowser?: boolean;
  onPrivateDev?: boolean;
  hasCanonicalMismatch?: boolean;
  hasPriorInstallHint?: boolean;
  readyDirectInstall?: boolean;
  installingNow?: boolean;
  onDirectInstall?: () => Promise<void> | void;
  onClose: () => void;
}

function buildShortDisplayLink(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const cleanPath = parsed.pathname === '/' ? '' : parsed.pathname;
    return `${parsed.host}${cleanPath}`;
  } catch {
    return rawUrl;
  }
}

export const InstallKronosModal: React.FC<InstallKronosModalProps> = ({
  open,
  publicUrl,
  chromeIntentUrl,
  isAndroid = false,
  isIOS = false,
  needsExternalOpen = false,
  inAppBrowser = false,
  onPrivateDev = false,
  hasCanonicalMismatch = false,
  hasPriorInstallHint = false,
  readyDirectInstall = false,
  installingNow = false,
  onDirectInstall,
  onClose,
}) => {
  const [copiedUrl, setCopiedUrl] = useState(false);

  const effectiveUrl =
    (publicUrl || '').trim() ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://kronos.pe/');

  const shortDisplay = useMemo(() => buildShortDisplayLink(effectiveUrl), [effectiveUrl]);
  const qrMatrix = useMemo(() => generateQrMatrix(effectiveUrl), [effectiveUrl]);

  if (!open) return null;

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(effectiveUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2200);
    } catch {
      // ignore
    }
  };

  const handleShare = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({
          title: 'KRONOS · Control de Flotas',
          text: 'Abre en Chrome (Android) o Safari (iPhone) para instalar KRONOS:',
          url: effectiveUrl,
        });
        return;
      }
    } catch {
      // fall back to copy
    }
    await handleCopyUrl();
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-zinc-950/85 p-3 sm:p-4 text-left backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Instalar KRONOS"
    >
      <div className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white shadow-2xl text-zinc-900 overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between gap-2 bg-zinc-950 px-5 py-4 text-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <KronosLogoMark className="h-11 w-11 rounded-xl border border-zinc-700 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-white truncate">Instalar KRONOS</h2>
              <p className="text-xs text-emerald-300 font-semibold flex items-center gap-1 truncate">
                <RefreshCw className="h-3 w-3 shrink-0" />
                <span>1 solo ícono · Funciona sin internet</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-zinc-300 hover:bg-zinc-800 hover:text-white cursor-pointer shrink-0"
            aria-label="Cerrar pantalla de instalación"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {hasPriorInstallHint && !needsExternalOpen && (
            <div className="rounded-xl border border-sky-300 bg-sky-50 p-3 text-xs sm:text-sm text-sky-950 leading-snug">
              <strong>¿Ya la instalaste antes?</strong> Busca el ícono de <strong>KRONOS</strong>{' '}
              en tu pantalla de inicio.
            </div>
          )}

          {(needsExternalOpen || hasCanonicalMismatch) && effectiveUrl && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-2.5">
              <p className="text-xs sm:text-sm text-amber-950 leading-relaxed">
                {inAppBrowser
                  ? 'Abriste el enlace dentro de WhatsApp o Messenger.'
                  : onPrivateDev
                  ? 'Estás en una vista previa privada.'
                  : 'Instala desde el enlace oficial.'}{' '}
                Ábrelo en <strong>Chrome (Android)</strong> o <strong>Safari (iPhone)</strong>:
              </p>
              <a
                href={isAndroid && chromeIntentUrl ? chromeIntentUrl : effectiveUrl}
                target={isAndroid ? undefined : '_blank'}
                rel={isAndroid ? undefined : 'noopener noreferrer'}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-zinc-950 px-4 py-2 text-xs sm:text-sm font-extrabold text-white hover:bg-zinc-800"
              >
                <ExternalLink className="h-4 w-4 shrink-0" />
                <span>{isAndroid ? 'Abrir en Chrome para Instalar' : 'Abrir Enlace Oficial'}</span>
              </a>
            </div>
          )}

          {readyDirectInstall && onDirectInstall && (
            <button
              type="button"
              disabled={installingNow}
              onClick={() => void onDirectInstall()}
              className="min-h-[48px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-extrabold text-zinc-950 hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
            >
              <Download className="h-4 w-4 shrink-0" />
              <span>{installingNow ? 'Instalando KRONOS...' : 'Instalar KRONOS ahora en 1 toque'}</span>
            </button>
          )}

          {/* Instrucciones Android e iPhone */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div
              className={`rounded-xl border p-3.5 space-y-2 ${
                isAndroid
                  ? 'border-emerald-400 bg-emerald-50/80'
                  : 'border-zinc-200 bg-zinc-50'
              }`}
            >
              <div className="flex items-center gap-1.5 text-sm font-extrabold text-zinc-950">
                <Smartphone className="h-4 w-4 text-emerald-700 shrink-0" />
                <span>Android (Chrome)</span>
              </div>
              <ol className="list-decimal pl-4 text-xs text-zinc-800 space-y-1.5 leading-relaxed">
                <li>
                  Abre el enlace en <strong>Google Chrome</strong>.
                </li>
                <li>
                  Toca el menú <MoreVertical className="inline h-3.5 w-3.5 align-text-bottom" /> arriba a la derecha.
                </li>
                <li>
                  Elige <strong>“Instalar aplicación”</strong> o <strong>“Agregar a pantalla principal”</strong>.
                </li>
              </ol>
            </div>

            <div
              className={`rounded-xl border p-3.5 space-y-2 ${
                isIOS ? 'border-emerald-400 bg-emerald-50/80' : 'border-zinc-200 bg-zinc-50'
              }`}
            >
              <div className="flex items-center gap-1.5 text-sm font-extrabold text-zinc-950">
                <Smartphone className="h-4 w-4 text-zinc-800 shrink-0" />
                <span>iPhone / iPad (Safari)</span>
              </div>
              <ol className="list-decimal pl-4 text-xs text-zinc-800 space-y-1.5 leading-relaxed">
                <li>
                  Abre el enlace en <strong>Safari</strong> (no dentro de WhatsApp).
                </li>
                <li>
                  Toca <strong>Compartir (□↑)</strong> en la barra inferior.
                </li>
                <li>
                  Selecciona <strong>“Agregar a inicio”</strong> y confirma <strong>Agregar</strong>.
                </li>
              </ol>
            </div>
          </div>

          {/* QR + Enlace corto */}
          <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4 flex flex-col sm:flex-row items-center gap-4">
            <div className="rounded-xl border border-zinc-200 bg-white p-2.5 shadow-2xs shrink-0">
              <svg
                viewBox={`0 0 ${qrMatrix.size + 4} ${qrMatrix.size + 4}`}
                width={136}
                height={136}
                role="img"
                aria-label={`Código QR de acceso a KRONOS: ${effectiveUrl}`}
                className="block"
              >
                <rect
                  width={qrMatrix.size + 4}
                  height={qrMatrix.size + 4}
                  fill="#ffffff"
                />
                {qrMatrix.modules.map((row, r) =>
                  row.map((dark, c) =>
                    dark ? (
                      <rect
                        key={`${r}-${c}`}
                        x={c + 2}
                        y={r + 2}
                        width={1}
                        height={1}
                        fill="#09090b"
                      />
                    ) : null
                  )
                )}
              </svg>
            </div>

            <div className="flex-1 min-w-0 space-y-2.5 w-full text-center sm:text-left">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-zinc-600">
                <QrCode className="h-3.5 w-3.5 text-emerald-700" />
                <span>Escanea con la cámara o comparte</span>
              </div>

              <div className="rounded-xl border border-zinc-300 bg-white px-3 py-2 font-mono text-xs font-bold text-zinc-900 break-all">
                {shortDisplay}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyUrl()}
                  className="min-h-[42px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 text-xs font-extrabold text-zinc-900 hover:bg-zinc-100 cursor-pointer"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-600" />
                      <span className="text-emerald-700">Enlace copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4 text-zinc-600" />
                      <span>Copiar enlace</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void handleShare()}
                  className="min-h-[42px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-zinc-950 px-3 text-xs font-extrabold text-white hover:bg-zinc-800 cursor-pointer"
                >
                  <Share2 className="h-4 w-4" />
                  <span>Compartir</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
