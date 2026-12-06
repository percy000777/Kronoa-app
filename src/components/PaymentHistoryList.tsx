import React from 'react';
import {CheckCircle2, Clock, XCircle} from 'lucide-react';
import {formatLimaCutoffDateFull, getLimaYmd} from '../services/billingState';
import type {PaymentRequest} from '../types';

export const PaymentHistoryList: React.FC<{payments: PaymentRequest[]}> = ({payments}) => {
  if (payments.length === 0) return null;

  return (
    <div className="space-y-2.5">
      <p className="text-sm font-extrabold text-slate-900">Historial de pagos reportados</p>
      <div className="space-y-2">
        {payments.slice(0, 8).map((p) => {
          const isApproved = p.estado === 'aprobado';
          const isRejected = p.estado === 'rechazado';
          const isReview = p.estado === 'pendiente_revision';
          const periodoLabel =
            p.inicio_periodo_ms && p.fin_periodo_ms
              ? `${formatLimaCutoffDateFull(getLimaYmd(p.inicio_periodo_ms))} - ${formatLimaCutoffDateFull(
                  getLimaYmd(p.fin_periodo_ms)
                )}`
              : '';
          return (
            <div
              key={p.id}
              className={`rounded-xl border px-3.5 py-3 text-xs sm:text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 ${
                isApproved
                  ? 'border-emerald-200 bg-emerald-50/70'
                  : isRejected
                  ? 'border-red-200 bg-red-50/70'
                  : isReview
                  ? 'border-orange-200 bg-orange-50/70'
                  : 'border-amber-200 bg-amber-50/70'
              }`}
            >
              <div className="space-y-0.5 min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-800">
                  <span className="font-extrabold text-slate-950">{p.plan_solicitado_nombre}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-bold tabular-nums">S/ {p.monto.toFixed(2)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{p.metodo_pago}</span>
                  {p.ciclo && p.ciclo !== 'mensual' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize font-semibold">{p.ciclo}</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-xs text-slate-700">Op. {p.codigo_operacion}</span>
                </div>
                <p className="text-xs text-slate-600 tabular-nums">
                  {p.fecha_reporte_ms
                    ? new Date(p.fecha_reporte_ms).toLocaleString('es-PE', {
                        timeZone: 'America/Lima',
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : 'Reciente'}
                  {p.tipo_operacion === 'buses_extra' || p.buses_adicionales > 0
                    ? ` · +${p.buses_adicionales} bus(es) extra`
                    : ''}
                  {periodoLabel ? ` · Periodo: ${periodoLabel}` : ''}
                </p>
                {isRejected && p.motivo_rechazo && (
                  <p className="text-xs font-bold text-red-700">
                    Motivo de rechazo: {p.motivo_rechazo}
                  </p>
                )}
              </div>
              <span
                className={`inline-flex items-center gap-1.5 self-start sm:self-center text-xs font-extrabold whitespace-nowrap shrink-0 ${
                  isApproved
                    ? 'text-emerald-800'
                    : isRejected
                    ? 'text-red-700'
                    : isReview
                    ? 'text-orange-800'
                    : 'text-amber-800'
                }`}
              >
                {isApproved ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : isRejected ? (
                  <XCircle className="w-4 h-4 shrink-0" />
                ) : (
                  <Clock className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {p.estado === 'aprobado'
                    ? 'Aprobado'
                    : p.estado === 'rechazado'
                    ? 'Rechazado'
                    : isReview
                    ? 'En revisión'
                    : 'Pendiente'}
                </span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
