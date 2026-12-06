import React from 'react';
import {CheckCircle2, X} from 'lucide-react';
import {calcularNuevoVencimiento, getBillingDaysForCycle, roundMoney} from '../services/billingMath';
import {formatLimaCutoffDateFull, getLimaYmd} from '../services/billingState';
import type {
  CompanyLicense,
  DriverLicense,
  PaymentRequest,
  PlatformSettingsConfig,
} from '../types';

interface CreatorPaymentReviewModalProps {
  pendingApprovalPago: PaymentRequest | null;
  previewComprobante: {title: string; value: string} | null;
  companies: CompanyLicense[];
  driverLicenses: DriverLicense[];
  platformSettings: PlatformSettingsConfig;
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
  driverLicenses,
  platformSettings,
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
                  <h3 className="text-base font-extrabold">Confirmar aprobación y activación</h3>
                  <p className="text-xs text-zinc-400">
                    Verifica monto, cupo de buses y vigencia hora Lima antes de activar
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
              const drv = driverLicenses.find(
                (d) =>
                  d.uid === p.usuario_id ||
                  d.email.toLowerCase() === p.usuario_email.toLowerCase()
              );
              const curEnds = Math.max(
                comp?.subscriptionEndsAtMs || 0,
                comp?.trialEndsAtMs || 0,
                drv?.subscriptionEndsAtMs || 0,
                drv?.trialEndsAtMs || 0
              );
              const daysToAdd = getBillingDaysForCycle(
                p.ciclo || 'mensual',
                platformSettings.billingPeriodDays || 30
              );
              const dates = calcularNuevoVencimiento({
                currentEndsAtMs: curEnds,
                operationType: p.tipo_operacion || 'renovacion',
                daysToAdd,
              });
              const comm =
                typeof p.comision === 'number'
                  ? p.comision
                  : p.metodo_pago === 'Pasarela'
                  ? roundMoney(p.monto * ((platformSettings.financeCommissionPct ?? 3.5) / 100))
                  : 0;
              const net = roundMoney(p.monto_neto ?? p.monto - comm);
              const prevBuses =
                p.tipo === 'chofer'
                  ? 1
                  : (comp?.includedBuses || 3) + (comp?.extraBusesPurchased || 0);
              const nextBuses =
                p.tipo === 'chofer' ? 1 : p.buses_plan + p.buses_adicionales;
              const nextUsers = p.tipo === 'chofer' ? 1 : nextBuses + 1;
              const startLima = formatLimaCutoffDateFull(getLimaYmd(dates.inicioMs));
              const endLima = formatLimaCutoffDateFull(getLimaYmd(dates.finMs));

              return (
                <div className="p-5 space-y-4 text-sm">
                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 space-y-2 text-xs sm:text-sm">
                    <div className="flex justify-between gap-2">
                      <span className="text-zinc-600">Cliente</span>
                      <span className="font-extrabold text-zinc-950 text-right">
                        {p.usuario_nombre} ({p.usuario_email})
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-zinc-600">Operación y ciclo</span>
                      <span className="font-bold text-zinc-900">
                        {(p.tipo_operacion || 'renovacion').replace('_', ' ')} · {p.ciclo || 'mensual'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-zinc-600">Plan solicitado</span>
                      <span className="font-bold text-zinc-900">{p.plan_solicitado_nombre}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-zinc-600">Método y código</span>
                      <span className="font-mono font-bold text-zinc-900">
                        {p.metodo_pago} · {p.codigo_operacion}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-zinc-600">Buses / Usuarios</span>
                      <span className="font-mono font-bold tabular-nums text-zinc-900">
                        {prevBuses}b → {nextBuses}b ({nextUsers} usuarios)
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-zinc-600">Vigencia (Lima 23:59)</span>
                      <span className="font-mono font-bold tabular-nums text-emerald-700">
                        {startLima} → {endLima}
                      </span>
                    </div>
                    <div className="pt-2 border-t border-zinc-200 flex justify-between gap-2 text-sm">
                      <span className="font-bold text-zinc-800">
                        Monto recibido{comm > 0 ? ` (desc. S/ ${comm.toFixed(2)})` : ''}
                      </span>
                      <span className="font-mono font-extrabold tabular-nums text-emerald-700">
                        S/ {net.toFixed(2)}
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
                      <span>
                        {busyPaymentId === p.id ? 'Activando...' : 'Confirmar y activar plan'}
                      </span>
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
