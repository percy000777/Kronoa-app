import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Bluetooth, HelpCircle, X} from 'lucide-react';
import {getOrCreateDeviceIdSync} from '../services/offlineDb';
import type {ScannerPreferenceMode} from '../types';

interface BluetoothHidCaptureProps {
  enabled: boolean;
  onScan: (rawText: string) => void;
  label?: string;
  compact?: boolean;
}

function readScannerPreference(): ScannerPreferenceMode {
  if (typeof window === 'undefined') return 'auto';
  try {
    const key = `kronos_scanner_mode_${getOrCreateDeviceIdSync()}`;
    const saved = window.localStorage.getItem(key);
    if (saved === 'camera' || saved === 'bluetooth' || saved === 'auto') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'auto';
}

function isEditableOrModalElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.closest('[role="dialog"]')) return true;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return false;
}

export const BluetoothHidCapture: React.FC<BluetoothHidCaptureProps> = ({
  enabled,
  onScan,
  label = 'Escáner listo',
  compact = false,
}) => {
  const [mode, setMode] = useState<ScannerPreferenceMode>(readScannerPreference);
  const [showGuide, setShowGuide] = useState(false);
  const [lastTriggerAt, setLastTriggerAt] = useState<number>(0);

  const hiddenInputRef = useRef<HTMLInputElement | null>(null);
  const bufferRef = useRef('');
  const lastKeyTimeRef = useRef(0);
  const idleTimerRef = useRef<number | null>(null);
  const lastScanRef = useRef<{raw: string; at: number}>({raw: '', at: 0});
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const isActive = enabled && mode !== 'camera';

  useEffect(() => {
    const refreshMode = () => setMode(readScannerPreference());
    window.addEventListener('kronos:scanner-mode-changed', refreshMode);
    window.addEventListener('storage', refreshMode);
    return () => {
      window.removeEventListener('kronos:scanner-mode-changed', refreshMode);
      window.removeEventListener('storage', refreshMode);
    };
  }, []);

  const clearBuffer = useCallback(() => {
    bufferRef.current = '';
    if (hiddenInputRef.current) {
      hiddenInputRef.current.value = '';
    }
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
  }, []);

  const submitScannedValue = useCallback(
    (rawText: string) => {
      const cleaned = rawText.trim();
      clearBuffer();
      if (cleaned.length < 6) return;
      const now = Date.now();
      if (
        lastScanRef.current.raw === cleaned &&
        now - lastScanRef.current.at < 2000
      ) {
        return;
      }
      lastScanRef.current = {raw: cleaned, at: now};
      setLastTriggerAt(now);
      onScanRef.current(cleaned);
    },
    [clearBuffer]
  );

  useEffect(() => {
    if (!lastTriggerAt) return;
    const timer = window.setTimeout(() => setLastTriggerAt(0), 2500);
    return () => window.clearTimeout(timer);
  }, [lastTriggerAt]);

  const focusHiddenInputSafely = useCallback(() => {
    if (!isActive || !hiddenInputRef.current) return;
    const active = document.activeElement;
    if (active && active !== document.body && active !== document.documentElement) {
      if (active === hiddenInputRef.current) return;
      if (isEditableOrModalElement(active)) return;
      if (active.tagName === 'BUTTON' || active.tagName === 'A') return;
    }
    if (document.querySelector('[role="dialog"]')) return;
    try {
      hiddenInputRef.current.focus({preventScroll: true});
    } catch {
      // ignore focus refusal
    }
  }, [isActive]);

  useEffect(() => {
    if (!isActive) {
      clearBuffer();
      return;
    }

    focusHiddenInputSafely();

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target;
      const isHiddenTarget = target === hiddenInputRef.current;

      // Si el usuario está escribiendo dentro de otro input/modal real, respetar su entrada
      if (!isHiddenTarget && isEditableOrModalElement(target)) {
        return;
      }

      const now = Date.now();
      const gapMs = now - lastKeyTimeRef.current;
      lastKeyTimeRef.current = now;

      if (e.key === 'Enter' || e.key === 'Tab') {
        const candidate =
          bufferRef.current.trim() ||
          (isHiddenTarget ? hiddenInputRef.current?.value.trim() || '' : '');
        if (candidate.length >= 6 && (isHiddenTarget || gapMs < 160)) {
          e.preventDefault();
          e.stopPropagation();
          submitScannedValue(candidate);
        } else if (gapMs > 240) {
          clearBuffer();
        }
        return;
      }

      if (e.key.length === 1) {
        // Ráfaga rápida HID (< 85 ms entre pulsaciones en Android/BLE) o dentro del input oculto con inputMode="none"
        if (isHiddenTarget || gapMs < 85 || bufferRef.current.length === 0) {
          if (!isHiddenTarget && gapMs > 240) {
            bufferRef.current = '';
          }
          bufferRef.current += e.key;
          if (idleTimerRef.current !== null) {
            window.clearTimeout(idleTimerRef.current);
          }
          idleTimerRef.current = window.setTimeout(() => {
            bufferRef.current = '';
            if (hiddenInputRef.current) hiddenInputRef.current.value = '';
          }, 240);
        }
      }
    };

    const handlePointerUp = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el) return;
      if (
        el.closest('input, textarea, select, button, a, label, [role="dialog"], [contenteditable="true"]')
      ) {
        return;
      }
      window.setTimeout(() => focusHiddenInputSafely(), 60);
    };

    const intervalId = window.setInterval(() => {
      if (!document.activeElement || document.activeElement === document.body) {
        focusHiddenInputSafely();
      }
    }, 2500);

    window.addEventListener('keydown', handleGlobalKeyDown, true);
    window.addEventListener('click', handlePointerUp);
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown, true);
      window.removeEventListener('click', handlePointerUp);
      window.clearInterval(intervalId);
      clearBuffer();
    };
  }, [isActive, focusHiddenInputSafely, submitScannedValue, clearBuffer]);

  const recentlyScanned = lastTriggerAt > 0 && Date.now() - lastTriggerAt < 2500;

  return (
    <div className="relative inline-flex flex-col items-start gap-1.5">
      <input
        ref={hiddenInputRef}
        type="text"
        inputMode="none"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        tabIndex={isActive ? 0 : -1}
        aria-label="Captura escáner Bluetooth HID"
        onChange={(e) => {
          const val = e.target.value;
          if (val) bufferRef.current = val;
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            submitScannedValue(hiddenInputRef.current?.value || bufferRef.current);
          }
        }}
        className="fixed -left-[9999px] top-0 h-px w-px opacity-0 pointer-events-none"
      />

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            if (isActive) {
              hiddenInputRef.current?.focus({preventScroll: true});
            }
          }}
          className={`inline-flex items-center gap-1.5 rounded-xl border font-bold transition-colors whitespace-nowrap ${
            compact ? 'min-h-[40px] px-3 py-1.5 text-xs' : 'min-h-[44px] px-3.5 py-2 text-sm'
          } ${
            mode === 'camera'
              ? 'border-slate-300 bg-slate-100 text-slate-700'
              : recentlyScanned
              ? 'border-emerald-600 bg-emerald-600 text-white'
              : isActive
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
              : 'border-amber-300 bg-amber-50 text-amber-900'
          }`}
          title={
            mode === 'camera'
              ? 'Bluetooth desactivado en este dispositivo (Solo Cámara). Cámbialo en Ajustes.'
              : 'Lector Bluetooth HID listo para recibir código de DNI sin abrir teclado en pantalla'
          }
        >
          <span
            className={`h-2.5 w-2.5 rounded-full shrink-0 ${
              mode === 'camera'
                ? 'bg-slate-400'
                : isActive
                ? 'bg-emerald-500'
                : 'bg-amber-500'
            }`}
          />
          <Bluetooth className="h-4 w-4 shrink-0" />
          <span>
            {mode === 'camera'
              ? 'Bluetooth: Pausado'
              : recentlyScanned
              ? 'DNI capturado'
              : isActive
              ? label
              : 'Escáner en pausa'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setShowGuide((v) => !v)}
          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-slate-300 bg-white px-2 text-slate-700 hover:bg-slate-50 hover:text-slate-950"
          title="Guía de escáner Bluetooth 2D"
          aria-label="Guía de escáner Bluetooth 2D"
        >
          <HelpCircle className="h-4 w-4" />
        </button>
      </div>

      {showGuide && (
        <div className="z-30 mt-1 w-72 sm:w-80 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-800 shadow-lg space-y-2.5">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
            <span className="font-extrabold text-slate-950">
              Guía Escáner Bluetooth 2D
            </span>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              aria-label="Cerrar guía"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <ol className="list-decimal pl-5 space-y-1.5 text-slate-700 leading-snug">
            <li>Conecta tu pistola 2D por Bluetooth en modo teclado (HID).</li>
            <li>Activa el salto automático <strong>Enter / CR</strong> en el lector.</li>
            <li>Apunta al código de barras del DNI: el pasajero entra al instante sin abrir teclado.</li>
          </ol>
          <p className="text-xs text-slate-600 leading-snug">
            Puedes elegir Automático, Solo Cámara o Escáner Bluetooth para este celular en Ajustes.
          </p>
        </div>
      )}
    </div>
  );
};
