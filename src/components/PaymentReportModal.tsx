import React, {useEffect, useMemo, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  ImagePlus,
  Loader2,
  MessageCircle,
  Send,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  PaymentMethod,
  PaymentRequest,
  PlatformSettingsConfig,
  PricingPackage,
} from '../types';
import {createPaymentReport, DEFAULT_PRICING_PACKAGES} from '../services/firebaseDb';

interface PaymentReportModalProps {
  open: boolean;
  user: User;
  usuarioNombre: string;
  empresaId?: string;
  tipo: 'chofer' | 'empresa';
  packages: PricingPackage[];
  initialPackage?: PricingPackage | null;
  initialExtraBuses?: number;
  platformSettings: PlatformSettingsConfig;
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
  tipo,
  packages,
  initialPackage,
  initialExtraBuses = 0,
  platformSettings,
  onClose,
  onSubmitted,
  onNotify,
}) => {
  const roleTarget = tipo === 'empresa' ? 'empresa' : 'conductor';
  const availablePackages = useMemo(() => {
    const source = packages.length > 0 ? packages : DEFAULT_PRICING_PACKAGES;
    const filtered = source.filter((p) => p.active && p.target === roleTarget);
    return filtered.length > 0
      ? filtered
      : DEFAULT_PRICING_PACKAGES.filter((p) => p.target === roleTarget);
  }, [packages, roleTarget]);

  const [selectedPkgId, setSelectedPkgId] = useState<string>(
    initialPackage?.id || availablePackages[0]?.id || ''
  );
  const [extraBuses, setExtraBuses] = useState<number>(
    tipo === 'empresa' ? Math.max(0, initialExtraBuses) : 0
  );
  const [metodoPago, setMetodoPago] = useState<PaymentMethod>('Yape');
  const [codigoOperacion, setCodigoOperacion] = useState('');
  const [comprobanteText, setComprobanteText] = useState('');
  const [comprobanteImage, setComprobanteImage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSelectedPkgId(initialPackage?.id || availablePackages[0]?.id || '');
    setExtraBuses(tipo === 'empresa' ? Math.max(0, initialExtraBuses) : 0);
    setCodigoOperacion('');
    setComprobanteText('');
    setComprobanteImage('');
  }, [open, initialPackage?.id, availablePackages, initialExtraBuses, tipo]);

  if (!open) return null;

  const selectedPlan =
    availablePackages.find((p) => p.id === selectedPkgId) || availablePackages[0];
  if (!selectedPlan) return null;

  const extraFee =
    tipo === 'empresa'
      ? Number(selectedPlan.extraBusFeePen ?? platformSettings.extraBusFeePen ?? 5)
      : 0;
  const totalBuses =
    tipo === 'empresa' ? selectedPlan.includedBuses + extraBuses : selectedPlan.includedBuses;
  const totalUsers = tipo === 'empresa' ? totalBuses + 1 : 1;
  const monto =
    Math.round(
      (selectedPlan.pricePen + (tipo === 'empresa' ? extraBuses * extraFee : 0)) * 100
    ) / 100;

  const whatsappDigits = (platformSettings.providerWhatsapp || '').replace(/\D/g, '');
  const waHref = whatsappDigits
    ? `https://wa.me/${whatsappDigits.startsWith('51') ? whatsappDigits : `51${whatsappDigits}`}?text=${encodeURIComponent(
        `Hola ${platformSettings.providerName || 'KRONOS'}, acabo de reportar mi pago de S/ ${monto.toFixed(
          2
        )} (${metodoPago}) por el plan ${selectedPlan.name}. Cuenta: ${user.email || usuarioNombre}.`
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!codigoOperacion.trim()) {
      onNotify('Ingresa el código o número de operación del pago.', 'err');
      return;
    }
    setSubmitting(true);
    try {
      const created = await createPaymentReport({
        user,
        usuarioNombre,
        empresaId: tipo === 'empresa' ? empresaId : undefined,
        tipo,
        plan: selectedPlan,
        busesAdicionales: tipo === 'empresa' ? extraBuses : 0,
        monto,
        metodoPago,
        codigoOperacion,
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
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden my-auto">
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black">Ya pagué · Reportar pago</h3>
              <p className="text-[11px] text-slate-300">
                Tu solicitud llega en tiempo real al desarrollador para activar tu plan.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-950 space-y-1">
            <p className="font-extrabold">
              Datos del proveedor: {platformSettings.providerName || 'Proveedor KRONOS'}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
              {platformSettings.providerWhatsapp && (
                <span>Yape / Plin / WhatsApp: <strong>{platformSettings.providerWhatsapp}</strong></span>
              )}
              {platformSettings.providerEmail && (
                <span>Correo: <strong>{platformSettings.providerEmail}</strong></span>
              )}
            </div>
            {waHref && (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 mt-1 font-extrabold text-emerald-800 underline underline-offset-2"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Avisar también por WhatsApp
              </a>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Plan solicitado
              </label>
              <select
                value={selectedPlan.id}
                onChange={(e) => setSelectedPkgId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900"
              >
                {availablePackages.map((pkg) => (
                  <option key={pkg.id} value={pkg.id}>
                    {pkg.name} (S/ {pkg.pricePen.toFixed(2)})
                  </option>
                ))}
              </select>
            </div>

            {tipo === 'empresa' ? (
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Buses adicionales (S/ {extraFee.toFixed(2)} c/u)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={extraBuses}
                  onChange={(e) => setExtraBuses(Math.max(0, Math.round(Number(e.target.value) || 0)))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 tabular-nums"
                />
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Cupo incluido
                </label>
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800">
                  1 usuario (1 bus único)
                </div>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="text-xs text-slate-700">
              <p className="font-bold text-slate-900">
                {totalBuses} {totalBuses === 1 ? 'bus' : 'buses'} · {totalUsers}{' '}
                {totalUsers === 1 ? 'usuario total' : 'usuarios totales'}
              </p>
              <p className="text-[11px] text-slate-500">
                {tipo === 'empresa' ? 'Incluye 1 cuenta dueño + buses del plan' : 'Licencia personal'}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[10px] font-bold uppercase text-slate-500">Monto total</p>
              <p className="text-lg font-black text-slate-900 tabular-nums">
                S/ {monto.toFixed(2)}
              </p>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
              Método de pago utilizado
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['Yape', 'Plin', 'Transferencia'] as PaymentMethod[]).map((method) => (
                <button
                  key={method}
                  type="button"
                  onClick={() => setMetodoPago(method)}
                  className={`rounded-xl px-3 py-2 text-xs font-extrabold border transition-colors ${
                    metodoPago === method
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {method}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Código de operación *
            </label>
            <input
              type="text"
              required
              value={codigoOperacion}
              onChange={(e) => setCodigoOperacion(e.target.value.toUpperCase())}
              placeholder="Ej. 08451234 o OP-9921"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-extrabold tracking-wider text-slate-900 uppercase"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-[11px] font-bold text-slate-600">
              Comprobante (captura opcional o referencia)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 cursor-pointer">
                <ImagePlus className="w-4 h-4 text-emerald-600" />
                Adjuntar captura
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
              {comprobanteImage && (
                <button
                  type="button"
                  onClick={() => setComprobanteImage('')}
                  className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-2.5 py-2 text-[11px] font-bold text-red-700"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Quitar imagen
                </button>
              )}
            </div>
            {comprobanteImage ? (
              <img
                src={comprobanteImage}
                alt="Vista previa del comprobante"
                className="max-h-36 rounded-xl border border-slate-200 object-contain bg-slate-50"
              />
            ) : (
              <input
                type="text"
                value={comprobanteText}
                onChange={(e) => setComprobanteText(e.target.value)}
                placeholder="Opcional: titular de cuenta o nota del pago"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
              />
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 px-5 py-2.5 text-xs font-extrabold text-white shadow-sm"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              {submitting ? 'Enviando...' : 'Enviar reporte de pago'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const PaymentHistoryList: React.FC<{payments: PaymentRequest[]}> = ({payments}) => {
  if (payments.length === 0) return null;

  return (
    <div className="space-y-2">
      <p className="text-xs font-extrabold text-slate-800">Historial de pagos reportados</p>
      <div className="space-y-2">
        {payments.slice(0, 6).map((p) => {
          const isApproved = p.estado === 'aprobado';
          const isRejected = p.estado === 'rechazado';
          return (
            <div
              key={p.id}
              className={`rounded-xl border px-3.5 py-2.5 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 ${
                isApproved
                  ? 'border-emerald-200 bg-emerald-50/70'
                  : isRejected
                  ? 'border-red-200 bg-red-50/70'
                  : 'border-amber-200 bg-amber-50/70'
              }`}
            >
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-extrabold text-slate-900">{p.plan_solicitado_nombre}</span>
                  <span className="text-[11px] font-bold text-slate-600 tabular-nums">
                    S/ {p.monto.toFixed(2)} · {p.metodo_pago}
                  </span>
                  <span className="text-[10px] font-mono bg-white/80 px-1.5 py-0.5 rounded border border-slate-200 text-slate-700">
                    Op: {p.codigo_operacion}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600">
                  {p.fecha_reporte_ms
                    ? new Date(p.fecha_reporte_ms).toLocaleString('es-PE')
                    : 'Reciente'}
                  {p.buses_adicionales > 0 ? ` · +${p.buses_adicionales} bus(es) extra` : ''}
                </p>
                {isRejected && p.motivo_rechazo && (
                  <p className="text-[11px] font-bold text-red-700">
                    Motivo de rechazo: {p.motivo_rechazo}
                  </p>
                )}
              </div>
              <span
                className={`inline-flex items-center gap-1 self-start sm:self-center px-2.5 py-1 rounded-lg text-[11px] font-extrabold uppercase ${
                  isApproved
                    ? 'bg-emerald-600 text-white'
                    : isRejected
                    ? 'bg-red-600 text-white'
                    : 'bg-amber-500 text-white'
                }`}
              >
                {isApproved ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : isRejected ? (
                  <XCircle className="w-3.5 h-3.5" />
                ) : (
                  <Clock className="w-3.5 h-3.5" />
                )}
                {p.estado === 'aprobado'
                  ? `Aprobado (${p.aprobado_por || 'manual'})`
                  : p.estado === 'rechazado'
                  ? 'Rechazado'
                  : 'Pendiente'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
