import React, {useEffect, useRef, useState} from 'react';
import {Check, Eraser, PenTool, X} from 'lucide-react';
import type {GaritaPartySignature} from '../types';

interface SignatureModalProps {
  open: boolean;
  roleLabel: string;
  defaultSignerName?: string;
  existingSignature?: GaritaPartySignature;
  onClose: () => void;
  onSave: (sig: GaritaPartySignature) => Promise<void> | void;
}

export const SignatureModal: React.FC<SignatureModalProps> = ({
  open,
  roleLabel,
  defaultSignerName = '',
  existingSignature,
  onClose,
  onSave,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [hasStrokes, setHasStrokes] = useState(false);
  const [signerName, setSignerName] = useState(defaultSignerName);
  const [signerDni, setSignerDni] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSignerName(existingSignature?.signerName || defaultSignerName);
    setSignerDni(existingSignature?.signerDni || '');
    setHasStrokes(Boolean(existingSignature?.dataUrl));
    setSaving(false);
    setErr(null);

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = 460;
    const height = 190;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = '#0f172a';

    if (existingSignature?.dataUrl) {
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, width, height);
      };
      img.src = existingSignature.dataUrl;
    }
  }, [open, defaultSignerName, existingSignature]);

  if (!open) return null;

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return {x: 0, y: 0};
    const rect = canvas.getBoundingClientRect();
    const scaleX = 460 / rect.width;
    const scaleY = 190 / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    const {x, y} = getCoords(e);
    drawingRef.current = true;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 0.1, y + 0.1);
    ctx.stroke();
    setHasStrokes(true);
    setErr(null);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    const {x, y} = getCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx || !canvas) return;
    ctx.clearRect(0, 0, 460, 190);
    setHasStrokes(false);
    setErr(null);
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = signerName.trim();
    if (cleanName.length < 2) {
      setErr('Ingresa el nombre completo de quien firma.');
      return;
    }
    if (!hasStrokes || !canvasRef.current) {
      setErr('Dibuja tu firma en el recuadro antes de guardar.');
      return;
    }

    setSaving(true);
    setErr(null);
    try {
      const dataUrl = canvasRef.current.toDataURL('image/png');
      await onSave({
        signerName: cleanName,
        signerDni: signerDni.trim() || undefined,
        dataUrl,
        signedAt: new Date().toISOString(),
      });
      onClose();
    } catch (error) {
      setErr(
        error instanceof Error
          ? error.message
          : 'No se pudo guardar la firma digital. Intenta nuevamente.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Firma Digital — ${roleLabel}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white">
              <PenTool className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900">
                Firma Digital — {roleLabel}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600">
                Dibuja con el dedo o mouse. Se incrustará en la hoja imprimible y en el PDF.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 shrink-0"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="sm:col-span-2 block">
              <span className="text-xs sm:text-sm font-bold text-slate-700">Nombre de quien firma</span>
              <input
                type="text"
                required
                value={signerName}
                onChange={(e) => setSignerName(e.target.value)}
                placeholder="Apellidos y Nombres"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-xs sm:text-sm font-bold text-slate-700">DNI (Opcional)</span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={8}
                value={signerDni}
                onChange={(e) => setSignerDni(e.target.value.replace(/\D/g, ''))}
                placeholder="8 dígitos"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
              <span className="font-bold text-slate-700">Traza la firma aquí</span>
              <button
                type="button"
                onClick={handleClear}
                disabled={saving}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-950"
              >
                <Eraser className="h-4 w-4" />
                <span>Limpiar trazo</span>
              </button>
            </div>
            <div className="relative overflow-hidden rounded-xl border-2 border-dashed border-slate-300 bg-slate-50">
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="block w-full h-[180px] touch-none cursor-crosshair bg-white"
              />
              {!hasStrokes && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs sm:text-sm font-medium text-slate-400">
                  Firma aquí con tu dedo o mouse
                </div>
              )}
            </div>
          </div>

          {err && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-red-700">
              {err}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="min-h-[48px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-60"
            >
              <Check className="h-4 w-4" />
              <span>{saving ? 'Guardando...' : 'Estampar Firma Digital'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
