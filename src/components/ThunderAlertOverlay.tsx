import React, {useEffect} from 'react';
import {AlertOctagon, MessageCircle, Volume2, X, Zap} from 'lucide-react';
import type {WorkerStatus} from '../types';

export interface ThunderAlertData {
  status: Extract<WorkerStatus, 'NO_PERTENECE' | 'CESADO'>;
  dni: string;
  fullName: string;
  message: string;
  subMessage: string;
  plate: string;
  company: string;
  time: string;
}

interface ThunderAlertOverlayProps {
  alert: ThunderAlertData | null;
  whatsappOwnerPhone?: string;
  hideWhatsapp?: boolean;
  onReplayThunder: () => void;
  onDismiss: () => void;
}

export const ThunderAlertOverlay: React.FC<ThunderAlertOverlayProps> = ({
  alert,
  whatsappOwnerPhone,
  hideWhatsapp = false,
  onReplayThunder,
  onDismiss,
}) => {
  useEffect(() => {
    if (!alert) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [alert, onDismiss]);

  if (!alert) return null;

  const ownerDigitsRaw = (whatsappOwnerPhone || '').replace(/\D/g, '');
  const ownerDigits =
    ownerDigitsRaw.length === 9 && ownerDigitsRaw.startsWith('9')
      ? `51${ownerDigitsRaw}`
      : ownerDigitsRaw;
  const waText = encodeURIComponent(
    `*ALERTA ROJA KRONOS*\nEvento: ${alert.message}\nDNI: ${alert.dni}\nPersona: ${alert.fullName}\nUnidad: ${alert.plate} (${alert.company})\nHora: ${alert.time}\nDetalle: ${alert.subMessage}`
  );
  const waHref = ownerDigits
    ? `https://wa.me/${ownerDigits}?text=${waText}`
    : `https://wa.me/?text=${waText}`;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="kronos-thunder-title"
      className="no-print fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-gradient-to-b from-red-700 via-red-600 to-red-950 p-4 text-white kronos-thunder-alert"
    >
      {/* Ramificaciones de trueno rojo / blanco en pantalla completa */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1200 800"
        preserveAspectRatio="none"
        className="pointer-events-none fixed inset-0 h-full w-full opacity-45"
      >
        <path
          d="M210 0 L265 160 L195 215 L315 410 L235 455 L360 790"
          fill="none"
          stroke="#ffffff"
          strokeWidth="7"
          strokeLinejoin="round"
        />
        <path
          d="M265 160 L355 245 L330 305"
          fill="none"
          stroke="#fecaca"
          strokeWidth="3.5"
          strokeLinejoin="round"
        />
        <path
          d="M940 0 L875 170 L955 225 L825 430 L905 475 L780 800"
          fill="none"
          stroke="#ffffff"
          strokeWidth="8"
          strokeLinejoin="round"
        />
        <path
          d="M875 170 L785 260 L815 320"
          fill="none"
          stroke="#fecaca"
          strokeWidth="3.5"
          strokeLinejoin="round"
        />
      </svg>

      <div className="relative z-10 w-full max-w-lg rounded-3xl border-2 border-red-200/70 bg-zinc-950/90 p-6 sm:p-7 shadow-2xl backdrop-blur-md space-y-5 text-center">
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Cerrar alerta roja"
          className="absolute right-4 top-4 inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-red-400/40 bg-red-500/20 text-red-100 hover:bg-red-500/40"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-red-300 bg-red-600 text-white shadow-lg">
          <Zap className="h-9 w-9" />
        </div>

        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-white">
            <AlertOctagon className="h-3.5 w-3.5" />
            <span>
              {alert.status === 'CESADO'
                ? 'BLOQUEO · PERSONAL CESADO'
                : 'ALERTA ROJA · PASAJERO NO CORRESPONDE'}
            </span>
          </div>
          <h2 id="kronos-thunder-title" className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            {alert.message}
          </h2>
          <p className="text-xs sm:text-sm font-semibold text-red-100">{alert.subMessage}</p>
        </div>

        <div className="rounded-2xl border border-red-400/40 bg-red-950/60 p-4 text-left space-y-1.5">
          <div className="text-xs font-semibold uppercase tracking-wide text-red-200">
            Persona Detectada
          </div>
          <div className="text-lg font-extrabold text-white break-words">{alert.fullName}</div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs text-red-100">
            <span>DNI: {alert.dni}</span>
            <span>Bus: {alert.plate}</span>
            <span>Hora: {alert.time}</span>
          </div>
          <div className="text-xs text-red-200/90">Empresa: {alert.company}</div>
        </div>

        <div className={`grid grid-cols-1 gap-2.5 ${hideWhatsapp ? '' : 'sm:grid-cols-2'}`}>
          {!hideWhatsapp && (
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-extrabold text-zinc-950 hover:bg-zinc-200 transition-colors"
            >
              <MessageCircle className="h-4 w-4 text-emerald-700 shrink-0" />
              <span>Alertar al Dueño</span>
            </a>
          )}

          <button
            type="button"
            onClick={onReplayThunder}
            className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border border-red-300/60 bg-red-600/40 px-4 py-2.5 text-xs font-bold text-white hover:bg-red-600/60 transition-colors"
          >
            <Volume2 className="h-4 w-4 shrink-0" />
            <span>Repetir Trueno</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          className="min-h-[48px] w-full rounded-xl bg-red-600 px-5 py-3 text-sm font-extrabold text-white shadow-lg hover:bg-red-500 transition-colors"
        >
          DETENER ALERTA Y SEGUIR ESCANEANDO
        </button>
      </div>
    </div>
  );
};
