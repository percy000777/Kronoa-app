import React from 'react';
import {CheckCircle2, Clock, XCircle} from 'lucide-react';
import type {PaymentRequest} from '../types';

export const PaymentHistoryList: React.FC<{payments: PaymentRequest[]}> = ({payments}) => {
  if (payments.length === 0) return null;

  return (
    <div className="space-y-2.5">
      <p className="text-sm font-extrabold text-slate-800">Historial de pagos reportados</p>
      <div className="space-y-2">
        {payments.slice(0, 8).map((p) => {
          const isApproved = p.estado === 'aprobado';
          const isRejected = p.estado === 'rechazado';
          const isReview = p.estado === 'pendiente_revision';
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
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-extrabold text-slate-900">{p.plan_solicitado_nombre}</span>
                  <span className="text-xs font-bold text-slate-700 tabular-nums">
                    S/ {p.monto.toFixed(2)} · {p.metodo_pago}
                  </span>
                  {p.ciclo && p.ciclo !== 'mensual' && (
                    <span className="text-xs font-extrabold uppercase bg-white border border-slate-200 px-2 py-0.5 rounded text-slate-700">
                      {p.ciclo}
                    </span>
                  )}
                  <span className="text-xs font-mono bg-white/80 px-2 py-0.5 rounded border border-slate-200 text-slate-700">
                    Op: {p.codigo_operacion}
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  {p.fecha_reporte_ms
                    ? new Date(p.fecha_reporte_ms).toLocaleString('es-PE')
                    : 'Reciente'}
                  {p.tipo_operacion === 'buses_extra' || p.buses_adicionales > 0
                    ? ` · +${p.buses_adicionales} bus(es) extra`
                    : ''}
                  {p.inicio_periodo_ms && p.fin_periodo_ms
                    ? ` · Periodo: ${new Date(p.inicio_periodo_ms).toLocaleDateString('es-PE')} - ${new Date(p.fin_periodo_ms).toLocaleDateString('es-PE')}`
                    : ''}
                  {p.comision !== undefined && p.comision > 0
                    ? ` · Comisión S/ ${p.comision.toFixed(2)}`
                    : ''}
                </p>
                {isRejected && p.motivo_rechazo && (
                  <p className="text-xs font-bold text-red-700">
                    Motivo de rechazo: {p.motivo_rechazo}
                  </p>
                )}
              </div>
              <span
                className={`inline-flex items-center gap-1.5 self-start sm:self-center px-3 py-1.5 rounded-lg text-xs font-extrabold uppercase whitespace-nowrap ${
                  isApproved
                    ? 'bg-emerald-600 text-white'
                    : isRejected
                    ? 'bg-red-600 text-white'
                    : isReview
                    ? 'bg-orange-600 text-white'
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
                  : isReview
                  ? 'En revisión'
                  : 'Pendiente'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
