import React, {useEffect, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  Check,
  Copy,
  CreditCard,
  ImagePlus,
  Loader2,
  MessageCircle,
  Send,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  PaymentMethod,
  PaymentRequest,
  PlatformSettingsConfig,
} from '../types';
import {createPaymentReport} from '../services/firebaseDb';

export {PaymentHistoryList} from './PaymentHistoryList';

interface PaymentReportModalProps {
  open: boolean;
  user: User;
  usuarioNombre: string;
  empresaId: string;
  empresaName: string;
  tarifaMensualPen: number;
  platformSettings: PlatformSettingsConfig;
  isOnline?: boolean;
  onClose: () => void;
  onSubmitted: (pago: PaymentRequest) => void;
  onNotify: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}

async function compressReceiptImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagen inválido.'));
      img.onload = () => {
        const maxSide = 960;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No se pudo procesar la captura.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        resolve(dataUrl.slice(0, 330000));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const PaymentReportModal: React.FC<PaymentReportModalProps> = ({
  open,
  user,
  usuarioNombre,
  empresaId,
  empresaName,
  tarifaMensualPen,
  platformSettings,
  isOnline = true,
  onClose,
  onSubmitted,
  onNotify,
}) => {
  const [montoStr, setMontoStr] = useState(String(tarifaMensualPen || 0));
  const [metodoPago, setMetodoPago] = useState<PaymentMethod>('Yape');
  const [codigoOperacion, setCodigoOperacion] = useState('');
  const [comprobanteText, setComprobanteText] = useState('');
  const [comprobanteImage, setComprobanteImage] = useState('');
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMontoStr(String(tarifaMensualPen || 0));
    setCodigoOperacion('');
    setComprobanteText('');
    setComprobanteImage('');
  }, [open, tarifaMensualPen]);

  if (!open) return null;

  const monto = Math.max(0, Number(montoStr) || 0);
  const whatsappDigits = (platformSettings.providerWhatsapp || '').replace(/\D/g, '');
  const waHref = whatsappDigits
    ? `https://wa.me/${
        whatsappDigits.startsWith('51') ? whatsappDigits : `51${whatsappDigits}`
      }?text=${encodeURIComponent(
        `Hola ${platformSettings.providerName || 'KRONOS'}, reporto mi pago de S/ ${monto.toFixed(
          2
        )} (${metodoPago}) para ${empresaName}. Cuenta: ${user.email || usuarioNombre}.`
      )}`
    : undefined;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressReceiptImage(file);
      setComprobanteImage(dataUrl);
      onNotify('Captura del comprobante adjuntada.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo cargar la imagen.', 'err');
    }
  };

  const handleSubmitManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      onNotify('Necesitas conexión a internet para reportar el pago.', 'err');
      return;
    }
    if (!codigoOperacion.trim()) {
      onNotify('Ingresa el código o número de operación del pago.', 'err');
      return;
    }
    setSubmitting(true);
    try {
      const created = await createPaymentReport({
        usuarioId: user.uid,
        usuarioNombre,
        usuarioEmail: user.email || '',
        empresaId,
        monto,
        metodoPago,
        codigoOperacion: codigoOperacion.trim(),
        comprobante: comprobanteImage || comprobanteText.trim() || undefined,
      });
      onSubmitted(created);
      onClose();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudo enviar el reporte de pago.',
        'err'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden my-auto">
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black">Reportar Pago Mensual</h3>
              <p className="text-xs text-slate-300 truncate">{empresaName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmitManual} className="p-5 space-y-4 max-h-[84vh] overflow-y-auto">
          {!isOnline && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-3 text-sm text-amber-950">
              <WifiOff className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
              <span>Necesitas señal para enviar el comprobante.</span>
            </div>
          )}

          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-3 text-xs sm:text-sm text-emerald-950 space-y-2">
            <p className="font-extrabold">
              Titular: {platformSettings.providerName || 'Operador KRONOS'}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                {platformSettings.providerWhatsapp && (
                  <span>
                    Yape / Plin:{' '}
                    <strong className="font-mono text-sm">
                      {platformSettings.providerWhatsapp}
                    </strong>
                  </span>
                )}
              </div>
              {platformSettings.providerWhatsapp && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(platformSettings.providerWhatsapp || '');
                      setCopiedPhone(true);
                      setTimeout(() => setCopiedPhone(false), 2000);
                    } catch {
                      // ignore
                    }
                  }}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 text-xs font-bold text-emerald-900"
                >
                  {copiedPhone ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedPhone ? 'Copiado' : 'Copiar número'}</span>
                </button>
              )}
            </div>
            {waHref && (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[36px] items-center gap-1.5 font-extrabold text-emerald-800 underline"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Consultar cuenta CCI por WhatsApp</span>
              </a>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-bold text-slate-700">Monto pagado (S/)</span>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={montoStr}
                onChange={(e) => setMontoStr(e.target.value)}
                className="mt-1 min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-base font-extrabold text-slate-900"
              />
            </label>

            <div>
              <span className="block text-xs font-bold text-slate-700 mb-1">Método utilizado</span>
              <div className="grid grid-cols-3 gap-1.5">
                {(['Yape', 'Plin', 'Transferencia'] as PaymentMethod[]).map((method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setMetodoPago(method)}
                    className={`min-h-[48px] rounded-xl px-2 text-xs font-extrabold border transition-colors ${
                      metodoPago === method
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {method}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <label className="block">
            <span className="text-xs font-bold text-slate-700">Código o número de operación *</span>
            <input
              type="text"
              required
              value={codigoOperacion}
              onChange={(e) => setCodigoOperacion(e.target.value.toUpperCase())}
              placeholder="Ej. 08451234"
              className="mt-1 min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-extrabold tracking-wider text-slate-900 uppercase"
            />
          </label>

          <div className="space-y-2">
            <span className="block text-xs font-bold text-slate-700">
              Comprobante (captura opcional o nota)
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <label className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 px-3.5 py-2 text-sm font-bold text-slate-700 cursor-pointer">
                <ImagePlus className="w-4 h-4 text-emerald-600" />
                Adjuntar captura
                <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
              </label>
              {comprobanteImage && (
                <button
                  type="button"
                  onClick={() => setComprobanteImage('')}
                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-sm font-bold text-red-700"
                >
                  <Trash2 className="w-4 h-4" />
                  Quitar
                </button>
              )}
            </div>
            {comprobanteImage ? (
              <img
                src={comprobanteImage}
                alt="Comprobante"
                className="max-h-36 rounded-xl border border-slate-200 object-contain bg-slate-50"
              />
            ) : (
              <input
                type="text"
                value={comprobanteText}
                onChange={(e) => setComprobanteText(e.target.value)}
                placeholder="Opcional: titular o comentario"
                className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-800"
              />
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || !isOnline}
              className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 px-5 py-2 text-sm font-extrabold text-white"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {submitting ? 'Enviando...' : 'Enviar reporte'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
