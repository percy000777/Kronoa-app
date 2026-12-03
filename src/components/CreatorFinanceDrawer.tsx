import React from 'react';
import {
  AlertTriangle,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Download,
  Save,
  TrendingUp,
} from 'lucide-react';
import type {ApisPeruAdminTelemetry} from '../types';

export interface CreatorFinanceMetrics {
  grossMonth: number;
  commissionMonth: number;
  netRevenueMonth: number;
  fixedCosts: number;
  variableCosts: number;
  totalCosts: number;
  netProfit: number;
  marginPct: number;
  projectedNextMonth: number;
  planBreakdown: {name: string; clients: number; monthlyRevenue: number}[];
  breakEvenCompanies: number;
  trialConversionPct: number;
  paidAccountsCount: number;
  totalAccounts: number;
  estimatedDailyReads: number;
  firestoreReadPct: number;
}

interface CreatorFinanceDrawerProps {
  open: boolean;
  onToggle: () => void;
  financeMetrics: CreatorFinanceMetrics;
  apisperuTelemetry: ApisPeruAdminTelemetry | null;
  isOnline: boolean;
  finServerPen: string;
  finFirebasePen: string;
  finApisPeruPen: string;
  finDomainPen: string;
  finOtherPen: string;
  finVarBusPen: string;
  finCommPct: string;
  finExRate: string;
  savingFinanceCfg: boolean;
  onChangeFinServerPen: (val: string) => void;
  onChangeFinFirebasePen: (val: string) => void;
  onChangeFinApisPeruPen: (val: string) => void;
  onChangeFinDomainPen: (val: string) => void;
  onChangeFinOtherPen: (val: string) => void;
  onChangeFinVarBusPen: (val: string) => void;
  onChangeFinCommPct: (val: string) => void;
  onChangeFinExRate: (val: string) => void;
  onSaveFinanceSettings: (e: React.FormEvent) => void;
  onExportFinanceCsv: () => void;
}

export const CreatorFinanceDrawer: React.FC<CreatorFinanceDrawerProps> = ({
  open,
  onToggle,
  financeMetrics,
  apisperuTelemetry,
  isOnline,
  finServerPen,
  finFirebasePen,
  finApisPeruPen,
  finDomainPen,
  finOtherPen,
  finVarBusPen,
  finCommPct,
  finExRate,
  savingFinanceCfg,
  onChangeFinServerPen,
  onChangeFinFirebasePen,
  onChangeFinApisPeruPen,
  onChangeFinDomainPen,
  onChangeFinOtherPen,
  onChangeFinVarBusPen,
  onChangeFinCommPct,
  onChangeFinExRate,
  onSaveFinanceSettings,
  onExportFinanceCsv,
}) => {
  return (
    <div className="kronos-surface rounded-2xl border border-zinc-300 overflow-hidden bg-white">
      <button
        type="button"
        onClick={onToggle}
        className="w-full min-h-[56px] px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-zinc-50 transition-colors"
      >
        <span className="inline-flex items-center gap-2.5 min-w-0">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-100 text-emerald-800 shrink-0">
            <TrendingUp className="h-4 w-4" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-extrabold text-zinc-950 truncate">
              Finanzas y Rentabilidad
            </span>
            <span className="block text-xs text-zinc-500">
              Ingresos mes S/ {financeMetrics.netRevenueMonth.toFixed(2)} · Utilidad S/{' '}
              {financeMetrics.netProfit.toFixed(2)} · Próx. mes S/{' '}
              {financeMetrics.projectedNextMonth.toFixed(2)}
            </span>
          </span>
        </span>
        <span className="inline-flex items-center gap-2 shrink-0">
          <span
            className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums ${
              financeMetrics.netProfit >= 0
                ? 'bg-emerald-100 text-emerald-900'
                : 'bg-red-100 text-red-900'
            }`}
          >
            S/ {financeMetrics.netProfit.toFixed(2)}
          </span>
          {open ? (
            <ChevronUp className="h-4 w-4 text-zinc-500" />
          ) : (
            <ChevronDown className="h-4 w-4 text-zinc-500" />
          )}
        </span>
      </button>

      <div
        className={`grid transition-all duration-300 ease-out ${
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="overflow-hidden">
          <div className="border-t border-zinc-200 p-4 space-y-4 bg-zinc-50/70">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-extrabold text-zinc-800 inline-flex items-center gap-1.5">
                <BarChart3 className="h-4 w-4 text-emerald-700" />
                <span>Resumen del Mes Actual</span>
              </span>
              <button
                type="button"
                onClick={onExportFinanceCsv}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 text-xs font-bold text-white hover:bg-zinc-800"
              >
                <Download className="h-4 w-4" />
                <span>Exportar CSV financiero mensual</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="rounded-xl border border-zinc-200 bg-white p-3">
                <div className="text-[11px] font-bold uppercase text-zinc-500">Ingresos Netos Mes</div>
                <div className="mt-0.5 font-mono text-base font-extrabold tabular-nums text-emerald-700">
                  S/ {financeMetrics.netRevenueMonth.toFixed(2)}
                </div>
                <div className="text-[11px] text-zinc-500">
                  Bruto S/ {financeMetrics.grossMonth.toFixed(2)} (-S/{' '}
                  {financeMetrics.commissionMonth.toFixed(2)} com.)
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-white p-3">
                <div className="text-[11px] font-bold uppercase text-zinc-500">Costos Totales Mes</div>
                <div className="mt-0.5 font-mono text-base font-extrabold tabular-nums text-zinc-950">
                  S/ {financeMetrics.totalCosts.toFixed(2)}
                </div>
                <div className="text-[11px] text-zinc-500">
                  Fijos S/ {financeMetrics.fixedCosts.toFixed(2)} + Var. S/{' '}
                  {financeMetrics.variableCosts.toFixed(2)}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-white p-3">
                <div className="text-[11px] font-bold uppercase text-zinc-500">Utilidad Neta y Margen</div>
                <div
                  className={`mt-0.5 font-mono text-base font-extrabold tabular-nums ${
                    financeMetrics.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  S/ {financeMetrics.netProfit.toFixed(2)} ({financeMetrics.marginPct.toFixed(1)}%)
                </div>
                <div className="text-[11px] text-zinc-500">
                  Próx. mes est.: S/ {financeMetrics.projectedNextMonth.toFixed(2)}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-white p-3">
                <div className="text-[11px] font-bold uppercase text-zinc-500">Equilibrio y Conversión</div>
                <div className="mt-0.5 font-mono text-base font-extrabold tabular-nums text-zinc-950">
                  {financeMetrics.breakEvenCompanies} emp. · {financeMetrics.trialConversionPct.toFixed(0)}%
                </div>
                <div className="text-[11px] text-zinc-500">
                  {financeMetrics.paidAccountsCount} de {financeMetrics.totalAccounts} cuentas activas
                </div>
              </div>
            </div>

            {(financeMetrics.firestoreReadPct >= 70 ||
              (apisperuTelemetry && apisperuTelemetry.percentUsed >= 70)) && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 space-y-1">
                <div className="font-extrabold inline-flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 text-amber-700" />
                  <span>Alertas de capacidad de capa gratuita</span>
                </div>
                {financeMetrics.firestoreReadPct >= 70 && (
                  <p>
                    Firebase Firestore: uso diario estimado al{' '}
                    <strong className="font-mono">{financeMetrics.firestoreReadPct.toFixed(1)}%</strong> (~
                    {financeMetrics.estimatedDailyReads} lecturas/día).
                  </p>
                )}
                {apisperuTelemetry && apisperuTelemetry.percentUsed >= 70 && (
                  <p>
                    APISPERU mensual al{' '}
                    <strong className="font-mono">{apisperuTelemetry.percentUsed}%</strong> (
                    {apisperuTelemetry.monthUsed} de {apisperuTelemetry.monthLimit} consultas).
                  </p>
                )}
              </div>
            )}

            {financeMetrics.planBreakdown.length > 0 && (
              <div className="rounded-xl border border-zinc-200 bg-white p-3 space-y-2">
                <div className="text-xs font-extrabold text-zinc-900">
                  Ingresos Recurrentes por Plan
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                  {financeMetrics.planBreakdown.map((item) => (
                    <div
                      key={item.name}
                      className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="font-bold text-zinc-900">{item.name}</div>
                        <div className="text-[11px] text-zinc-500">{item.clients} cliente(s)</div>
                      </div>
                      <div className="font-mono font-extrabold text-emerald-700">
                        S/ {item.monthlyRevenue.toFixed(2)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <form
              onSubmit={onSaveFinanceSettings}
              className="rounded-xl border border-zinc-200 bg-white p-3.5 space-y-3"
            >
              <div className="text-xs font-extrabold text-zinc-950">
                Costos Fijos, Variables, Comisiones y Tipo de Cambio (Editables)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-xs">
                <label className="block">
                  <span className="text-[11px] font-bold text-zinc-600">Servidor (S/)</span>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={finServerPen}
                    onChange={(e) => onChangeFinServerPen(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-zinc-300 px-2 font-mono font-bold text-zinc-950"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-bold text-zinc-600">Firebase (S/)</span>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={finFirebasePen}
                    onChange={(e) => onChangeFinFirebasePen(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-zinc-300 px-2 font-mono font-bold text-zinc-950"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-bold text-zinc-600">APISPERU (S/)</span>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={finApisPeruPen}
                    onChange={(e) => onChangeFinApisPeruPen(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-zinc-300 px-2 font-mono font-bold text-zinc-950"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-bold text-zinc-600">Dominio (S/)</span>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={finDomainPen}
                    onChange={(e) => onChangeFinDomainPen(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-zinc-300 px-2 font-mono font-bold text-zinc-950"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-bold text-zinc-600">Otros (S/)</span>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={finOtherPen}
                    onChange={(e) => onChangeFinOtherPen(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-zinc-300 px-2 font-mono font-bold text-zinc-950"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-bold text-zinc-600">Var / Bus (S/)</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={finVarBusPen}
                    onChange={(e) => onChangeFinVarBusPen(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-zinc-300 px-2 font-mono font-bold text-zinc-950"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-bold text-zinc-600">Comisión (%)</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="50"
                    value={finCommPct}
                    onChange={(e) => onChangeFinCommPct(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-zinc-300 px-2 font-mono font-bold text-zinc-950"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-bold text-zinc-600">T.C. USD/PEN</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.5"
                    value={finExRate}
                    onChange={(e) => onChangeFinExRate(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-zinc-300 px-2 font-mono font-bold text-zinc-950"
                  />
                </label>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingFinanceCfg || !isOnline}
                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-sm font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  <span>{savingFinanceCfg ? 'Guardando...' : 'Guardar Costos'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
