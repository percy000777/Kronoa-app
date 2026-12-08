import React from 'react';
import {CheckCircle2, X} from 'lucide-react';
import {formatLimaCutoffDateFull, getLimaYmd} from '../services/billingState';
import type {CompanyLicense, PaymentRequest} from '../types';

interface CreatorPaymentReviewModalProps {
  pendingApprovalPago: PaymentRequest | null;
  previewComprobante: {title: string; value: string} | null;
  companies: CompanyLicense[];
  busyPaymentId: string | null;
  isOnline: boolean;
  onCloseApproval: () => void;
  onExecuteApprovePayment: (pago: PaymentRequest) => Promise<void>;
  onClosePreview: () => void;
}

export const CreatorPaymentReviewModal: React.FC<CreatorPaymentReviewModalProps> = ({
  pendingApprovalPago,
  previewComprobante,
  companies,
  busyPaymentId,
  isOnline,
  onCloseApproval,
  onExecuteApprovePayment,
  onClosePreview,
}) => {
  return (
    <>
      {pendingApprovalPago && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-zinc-950/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white shadow-2xl overflow-hidden">
            <div className="bg-zinc-950 px-5 py-4 text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
                <div>
                  <h3 className="text-base font-extrabold">Aprobar pago manual (+30 días)</h3>
                  <p className="text-xs text-zinc-400">
                    Verifica el abono en Yape, Plin o banco antes de extender la vigencia.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onCloseApproval}
                aria-label="Cerrar modal de aprobación"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {(() => {
              const p = pendingApprovalPago;
              const comp = companies.find(
                (c) =>
                  c.id === p.empresa_id ||
                  (c.ownerEmail || '').toLowerCase() === p.usuario_email.toLowerCase()
              );
              const nowMs = Date.now();
              const baseMs = Math.max(nowMs, comp?.subscriptionEndsAtMs || 0);
              const newEndYmd = getLimaYmd(baseMs + 30 * 24 * 60 * 60 * 1000);

              return (
                <div className="p-5 space-y-4 text-sm">
                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 space-y-2 text-xs sm:text-sm">
                    <div className="flex justify-between gap-2">
                      <span className="text-zinc-600">Empresa</span>
                      <span className="font-extrabold text-zinc-950 text-right">
                        {comp?.companyName || p.usuario_nombre}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-zinc-600">Reportado por</span>
                      <span className="font-mono text-zinc-800">{p.usuario_email}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-zinc-600">Método y operación</span>
                      <span className="font-mono font-bold text-zinc-900">
                        {p.metodo_pago} · {p.codigo_operacion}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-zinc-600">Nueva vigencia (Lima)</span>
                      <span className="font-mono font-bold tabular-nums text-emerald-700">
                        {formatLimaCutoffDateFull(getLimaYmd(baseMs))} →{' '}
                        {formatLimaCutoffDateFull(newEndYmd)}
                      </span>
                    </div>
                    <div className="pt-2 border-t border-zinc-200 flex justify-between gap-2 text-sm">
                      <span className="font-bold text-zinc-800">Monto reportado</span>
                      <span className="font-mono font-extrabold tabular-nums text-emerald-700">
                        S/ {p.monto.toFixed(2)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={onCloseApproval}
                      className="min-h-[48px] rounded-xl border border-zinc-300 bg-white px-4 text-sm font-bold text-zinc-800 hover:bg-zinc-100"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={busyPaymentId === p.id || !isOnline}
                      onClick={() => void onExecuteApprovePayment(p)}
                      className="min-h-[48px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-sm font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>{busyPaymentId === p.id ? 'Aprobando...' : 'Aprobar (+30 días)'}</span>
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {previewComprobante && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-zinc-950/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white shadow-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-zinc-200 flex items-center justify-between gap-2 bg-zinc-50">
              <span className="text-sm font-extrabold text-zinc-900 truncate">
                {previewComprobante.title}
              </span>
              <button
                type="button"
                onClick={onClosePreview}
                aria-label="Cerrar comprobante"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-4 max-h-[75vh] overflow-y-auto">
              {previewComprobante.value.startsWith('data:image/') ? (
                <img
                  src={previewComprobante.value}
                  alt="Comprobante de pago"
                  className="w-full rounded-xl border border-zinc-200 object-contain"
                />
              ) : (
                <pre className="whitespace-pre-wrap rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-800 font-mono">
                  {previewComprobante.value}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
