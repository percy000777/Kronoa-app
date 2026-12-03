import React from 'react';
import {Camera, Lock, RefreshCw, ShieldAlert} from 'lucide-react';

interface CameraPermissionGuideProps {
  mode: 'pre_prompt' | 'denied' | 'unavailable';
  starting?: boolean;
  onStartCamera: () => void;
  onUseOtherMode?: () => void;
}

export const CameraPermissionGuide: React.FC<CameraPermissionGuideProps> = ({
  mode,
  starting = false,
  onStartCamera,
  onUseOtherMode,
}) => {
  if (mode === 'pre_prompt') {
    return (
      <div className="flex flex-col items-center justify-center p-5 text-center text-white space-y-3.5">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-400/50 bg-emerald-500/20 text-emerald-300">
          <Camera className="h-7 w-7" />
        </div>
        <div className="space-y-1 max-w-xs">
          <h4 className="text-base font-extrabold text-white">
            Activa tu cámara para leer DNI
          </h4>
          <p className="text-sm text-zinc-300 leading-snug">
            Solo leemos el código de barras o QR del DNI al instante. No tomamos fotos ni guardamos videos.
          </p>
        </div>
        <button
          type="button"
          onClick={onStartCamera}
          disabled={starting}
          className="min-h-[48px] w-full max-w-xs inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-extrabold text-zinc-950 shadow-lg hover:bg-emerald-400 active:scale-[0.99] transition-all disabled:opacity-60"
        >
          {starting ? (
            <>
              <RefreshCw className="h-5 w-5 animate-spin shrink-0" />
              <span>Abriendo cámara...</span>
            </>
          ) : (
            <>
              <Camera className="h-5 w-5 shrink-0" />
              <span>Permitir y abrir cámara</span>
            </>
          )}
        </button>
      </div>
    );
  }

  if (mode === 'denied') {
    return (
      <div className="flex flex-col items-center justify-center p-5 text-left text-white space-y-3.5 w-full">
        <div className="flex items-center gap-2.5 text-amber-300 w-full max-w-sm">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400/20 border border-amber-400/40">
            <Lock className="h-5 w-5 text-amber-300" />
          </div>
          <div>
            <h4 className="text-sm font-extrabold text-white">
              Cámara bloqueada en este celular
            </h4>
            <p className="text-xs text-zinc-300">
              Sigue estos 3 pasos rápidos para activarla:
            </p>
          </div>
        </div>

        <ol className="w-full max-w-sm space-y-2 rounded-xl border border-zinc-700 bg-zinc-900/90 p-3.5 text-sm text-zinc-100">
          <li className="flex items-start gap-2">
            <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-400 text-xs font-extrabold text-zinc-950">
              1
            </span>
            <span>
              <strong>En Chrome (Android):</strong> toca el ícono de candado{' '}
              <span className="font-mono text-amber-300">🔒</span> o ajustes arriba junto a la dirección.
              {' '}<strong>En Safari (iPhone):</strong> toca <span className="font-mono text-amber-300">AA</span> o Ajustes del sitio.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-400 text-xs font-extrabold text-zinc-950">
              2
            </span>
            <span>
              Entra a <strong>Permisos → Cámara</strong> y marca <strong>Permitir</strong>.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-400 text-xs font-extrabold text-zinc-950">
              3
            </span>
            <span>Toca el botón verde de abajo para intentar de nuevo.</span>
          </li>
        </ol>

        <div className="flex flex-col sm:flex-row gap-2 w-full max-w-sm">
          <button
            type="button"
            onClick={onStartCamera}
            disabled={starting}
            className="min-h-[48px] flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-extrabold text-zinc-950 hover:bg-emerald-400 transition-colors"
          >
            <RefreshCw className={`h-4 w-4 shrink-0 ${starting ? 'animate-spin' : ''}`} />
            <span>Reintentar cámara</span>
          </button>
          {onUseOtherMode && (
            <button
              type="button"
              onClick={onUseOtherMode}
              className="min-h-[48px] inline-flex items-center justify-center rounded-xl border border-zinc-600 bg-zinc-800 px-4 py-2.5 text-sm font-bold text-white hover:bg-zinc-700 transition-colors"
            >
              Digitar DNI
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center p-5 text-center text-white space-y-3">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-400/50 bg-amber-500/20 text-amber-300">
        <ShieldAlert className="h-6 w-6" />
      </div>
      <div className="space-y-1 max-w-xs">
        <h4 className="text-sm font-extrabold text-white">Cámara no disponible</h4>
        <p className="text-sm text-zinc-300">
          Este dispositivo no tiene cámara libre o está usada por otra app. Puedes digitar el DNI o usar lector Bluetooth abajo.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2 w-full max-w-xs">
        <button
          type="button"
          onClick={onStartCamera}
          disabled={starting}
          className="min-h-[48px] flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-extrabold text-zinc-950 hover:bg-zinc-200"
        >
          <RefreshCw className={`h-4 w-4 ${starting ? 'animate-spin' : ''}`} />
          <span>Reintentar</span>
        </button>
        {onUseOtherMode && (
          <button
            type="button"
            onClick={onUseOtherMode}
            className="min-h-[48px] inline-flex items-center justify-center rounded-xl border border-zinc-600 bg-zinc-800 px-4 py-2.5 text-sm font-bold text-white hover:bg-zinc-700"
          >
            Digitar DNI
          </button>
        )}
      </div>
    </div>
  );
};
