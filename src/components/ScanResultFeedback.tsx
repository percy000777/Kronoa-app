import React, {useEffect, useState} from 'react';
import {AlertOctagon, CheckCircle2, Info, RotateCcw, UserPlus, X} from 'lucide-react';
import type {ScanMode, WorkerStatus} from '../types';

export interface ScanFlashState {
  id: number;
  status: WorkerStatus | 'DUPLICATE';
  mode: ScanMode;
  dni: string;
  fullName: string;
  message: string;
  subMessage: string;
}

export interface UndoScanState {
  recordId: string;
  dni: string;
  fullName: string;
  status: WorkerStatus;
  createdAtMs: number;
}

interface ScanResultFeedbackProps {
  flash: ScanFlashState | null;
  undo: UndoScanState | null;
  undoLoading?: boolean;
  onDismissFlash: () => void;
  onUndoScan: (recordId: string) => void | Promise<void>;
  onDismissUndo: () => void;
}

const FLASH_DURATION_MS = 1500;
const UNDO_DURATION_MS = 5000;

export const ScanResultFeedback: React.FC<ScanResultFeedbackProps> = ({
  flash,
  undo,
  undoLoading = false,
  onDismissFlash,
  onUndoScan,
  onDismissUndo,
}) => {
  const [undoSecondsLeft, setUndoSecondsLeft] = useState(5);

  useEffect(() => {
    if (!flash) return;
    const timer = window.setTimeout(() => {
      onDismissFlash();
    }, FLASH_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [flash, onDismissFlash]);

  useEffect(() => {
    if (!undo) return;
    const updateRemaining = () => {
      const elapsed = Date.now() - undo.createdAtMs;
      const leftMs = UNDO_DURATION_MS - elapsed;
      if (leftMs <= 0) {
        onDismissUndo();
        return false;
      }
      setUndoSecondsLeft(Math.max(1, Math.ceil(leftMs / 1000)));
      return true;
    };
    if (!updateRemaining()) return;
    const interval = window.setInterval(() => {
      if (!updateRemaining()) {
        window.clearInterval(interval);
      }
    }, 200);
    return () => window.clearInterval(interval);
  }, [undo, onDismissUndo]);

  const flashTheme = (() => {
    if (!flash) return null;
    if (flash.status === 'LABORANDO') {
      return {
        bg: 'bg-emerald-600 text-white',
        badge: 'bg-white text-emerald-900',
        label: flash.mode === 'salida_bus' ? 'SALIDA AUTORIZADA' : 'TRABAJANDO · VERDE',
        icon: <CheckCircle2 className="h-16 w-16 text-white shrink-0" />,
      };
    }
    if (flash.status === 'NUEVO') {
      return {
        bg: 'bg-amber-400 text-zinc-950',
        badge: 'bg-zinc-950 text-amber-300',
        label: 'NUEVO · AMARILLO',
        icon: <UserPlus className="h-16 w-16 text-zinc-950 shrink-0" />,
      };
    }
    if (flash.status === 'DUPLICATE') {
      return {
        bg: 'bg-blue-700 text-white',
        badge: 'bg-white text-blue-900',
        label: 'YA REGISTRADO · SIN DUPLICADO',
        icon: <Info className="h-16 w-16 text-white shrink-0" />,
      };
    }
    return {
      bg: 'bg-red-600 text-white',
      badge: 'bg-white text-red-900',
      label: 'ALERTA · ROJO',
      icon: <AlertOctagon className="h-16 w-16 text-white shrink-0" />,
    };
  })();

  return (
    <>
      {flash && flashTheme && (
        <div
          role="status"
          aria-live="assertive"
          onClick={onDismissFlash}
          className={`no-print fixed inset-0 z-[75] flex flex-col items-center justify-center p-6 text-center cursor-pointer select-none ${flashTheme.bg}`}
        >
          <div className="w-full max-w-md space-y-4">
            <div className="mx-auto flex justify-center">{flashTheme.icon}</div>
            <div
              className={`inline-flex rounded-full px-4 py-1.5 text-sm font-extrabold uppercase tracking-wider shadow ${flashTheme.badge}`}
            >
              {flashTheme.label}
            </div>
            <h2 className="text-2xl sm:text-3xl font-black leading-tight break-words">
              {flash.fullName}
            </h2>
            <p className="font-mono text-xl font-extrabold tracking-widest">
              DNI {flash.dni}
            </p>
            <p className="text-base font-bold opacity-95">{flash.message}</p>
            <p className="text-sm font-medium opacity-85 pt-2">
              Toca la pantalla para continuar al instante
            </p>
          </div>
        </div>
      )}

      {undo && (
        <div
          role="region"
          aria-label="Deshacer último registro"
          className="no-print fixed bottom-[76px] sm:bottom-6 inset-x-3 z-[65] mx-auto max-w-lg rounded-2xl border-2 border-zinc-700 bg-zinc-950/95 p-3 text-white shadow-2xl backdrop-blur-md"
        >
          <div className="flex items-center justify-between gap-2.5">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-extrabold uppercase tracking-wide text-emerald-300">
                Registrado ahora · DNI {undo.dni}
              </div>
              <p className="truncate text-sm font-bold text-white">{undo.fullName}</p>
            </div>

            <button
              type="button"
              disabled={undoLoading}
              onClick={() => void onUndoScan(undo.recordId)}
              className="min-h-[48px] inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-sm font-extrabold text-zinc-950 hover:bg-amber-300 active:scale-[0.98] transition-all shrink-0 disabled:opacity-60"
            >
              <RotateCcw className="h-4 w-4 shrink-0" />
              <span>{undoLoading ? 'Quitando...' : `Deshacer (${undoSecondsLeft}s)`}</span>
            </button>

            <button
              type="button"
              onClick={onDismissUndo}
              aria-label="Cerrar aviso"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 hover:text-white shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </>
  );
};
