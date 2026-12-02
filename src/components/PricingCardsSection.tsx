import React, {useMemo, useState} from 'react';
import {Bus, CheckCircle2, Minus, Plus, Sparkles, Users} from 'lucide-react';
import type {PackageTarget, PricingPackage} from '../types';
import {DEFAULT_PRICING_PACKAGES} from '../services/firebaseDb';

interface PricingCardsSectionProps {
  target: PackageTarget;
  packages: PricingPackage[];
  currentPackageId?: string;
  currentExtraBuses?: number;
  defaultExtraBusFeePen?: number;
  activePackageLabel?: string;
  actionLabelOverride?: string;
  onSelectPlan: (pkg: PricingPackage, extraBuses: number, totalPen: number) => void;
  compact?: boolean;
}

function formatPen(amount: number): string {
  const fixed = amount.toFixed(2);
  return fixed.endsWith('.00') ? fixed.slice(0, -3) : fixed;
}

export const PricingCardsSection: React.FC<PricingCardsSectionProps> = ({
  target,
  packages,
  currentPackageId,
  currentExtraBuses = 0,
  defaultExtraBusFeePen = 5,
  actionLabelOverride,
  onSelectPlan,
  compact = false,
}) => {
  const [extraBuses, setExtraBuses] = useState<number>(
    target === 'empresa' ? Math.max(0, currentExtraBuses) : 0
  );

  const visiblePackages = useMemo(() => {
    const source = packages.length > 0 ? packages : DEFAULT_PRICING_PACKAGES;
    const filtered = source.filter((p) => p.active && p.target === target);
    if (filtered.length > 0) return filtered;
    return DEFAULT_PRICING_PACKAGES.filter((p) => p.target === target);
  }, [packages, target]);

  const recommendedId = useMemo(() => {
    if (target === 'conductor') return visiblePackages[0]?.id;
    const fiveBus = visiblePackages.find((p) => p.id === 'pkg_empresa_5' || p.includedBuses >= 5);
    return fiveBus?.id || visiblePackages[visiblePackages.length - 1]?.id;
  }, [visiblePackages, target]);

  return (
    <div className="space-y-4">
      {target === 'empresa' && (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/90 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <p className="text-xs font-extrabold text-slate-900">
              Calculadora de buses adicionales (opcional)
            </p>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Fórmula de cupo: <strong>usuarios totales = buses del plan + 1 (dueño)</strong>. Cada bus adicional suma +1 usuario.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 self-start sm:self-auto bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 shadow-xs">
            <span className="text-[11px] font-bold text-slate-600">Buses extra:</span>
            <button
              type="button"
              onClick={() => setExtraBuses((prev) => Math.max(0, prev - 1))}
              disabled={extraBuses <= 0}
              aria-label="Restar bus adicional"
              className="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 flex items-center justify-center text-slate-700"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="min-w-[24px] text-center text-sm font-black text-slate-900 tabular-nums">
              {extraBuses}
            </span>
            <button
              type="button"
              onClick={() => setExtraBuses((prev) => Math.min(100, prev + 1))}
              aria-label="Sumar bus adicional"
              className="w-7 h-7 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 flex items-center justify-center text-emerald-700"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <div
        className={`grid gap-4 ${
          visiblePackages.length === 1
            ? 'grid-cols-1 max-w-md mx-auto'
            : visiblePackages.length === 2
            ? 'grid-cols-1 md:grid-cols-2'
            : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
        }`}
      >
        {visiblePackages.map((pkg) => {
          const isPopular = pkg.id === recommendedId;
          const isCurrent = pkg.id === currentPackageId;
          const extraFee =
            target === 'empresa' ? Number(pkg.extraBusFeePen || defaultExtraBusFeePen || 5) : 0;
          const totalBuses =
            target === 'empresa' ? pkg.includedBuses + extraBuses : pkg.includedBuses;
          const totalUsers = target === 'empresa' ? totalBuses + 1 : 1;
          const totalPen =
            Math.round((pkg.pricePen + (target === 'empresa' ? extraBuses * extraFee : 0)) * 100) /
            100;

          return (
            <div
              key={pkg.id}
              className={`relative flex flex-col justify-between rounded-2xl bg-white transition-all ${
                compact ? 'p-4' : 'p-5 sm:p-6'
              } ${
                isPopular
                  ? 'border-2 border-emerald-500 shadow-lg shadow-emerald-950/5 ring-1 ring-emerald-200'
                  : 'border border-slate-200 shadow-sm hover:shadow-md'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    {target === 'empresa' ? (
                      <Users className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Bus className="w-3.5 h-3.5 text-emerald-600" />
                    )}
                    {target === 'empresa' ? 'Flota Empresa' : 'Chofer Directo'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {isCurrent && (
                      <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-[10px] font-extrabold uppercase">
                        Plan actual
                      </span>
                    )}
                    {isPopular && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-extrabold uppercase shadow-xs">
                        <Sparkles className="w-3 h-3" />
                        Más popular
                      </span>
                    )}
                  </div>
                </div>

                <h4 className="text-lg font-black text-slate-900">{pkg.name}</h4>

                <div className="mt-3 flex items-baseline gap-1.5">
                  <span className="text-sm font-bold text-slate-500">S/</span>
                  <span className="text-4xl font-black tracking-tight text-slate-900 tabular-nums">
                    {formatPen(totalPen)}
                  </span>
                  <span className="text-xs font-semibold text-slate-500">
                    / {pkg.billingDays} días
                  </span>
                </div>

                {target === 'empresa' && extraBuses > 0 && (
                  <p className="mt-1 text-[11px] font-semibold text-emerald-700">
                    Base S/ {formatPen(pkg.pricePen)} + {extraBuses} bus(es) extra (S/{' '}
                    {formatPen(extraBuses * extraFee)})
                  </p>
                )}

                <div className="mt-3 rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-extrabold text-slate-900">
                      {totalBuses} {totalBuses === 1 ? 'bus' : 'buses'} incluidos
                    </p>
                    <p className="text-[11px] text-slate-600">
                      {target === 'empresa'
                        ? `1 dueño + ${totalBuses} bus(es)`
                        : 'Cuenta individual'}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="inline-block px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-900 text-xs font-black tabular-nums">
                      {totalUsers} {totalUsers === 1 ? 'usuario' : 'usuarios'}
                    </span>
                  </div>
                </div>

                <ul className="mt-4 space-y-2 text-xs text-slate-700">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>{totalUsers}</strong>{' '}
                      {target === 'empresa'
                        ? `usuarios totales (${totalBuses} buses + 1 cuenta dueño)`
                        : 'usuario incluido (tu bus propio)'}
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>Escaneo DNI rápido + operación Offline en ruta</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>Manifiesto de Garita en PDF A4, Excel formal y WhatsApp</span>
                  </li>
                  {target === 'empresa' && (
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        Bus adicional: <strong>S/ {formatPen(extraFee)}/mes</strong> (+1 usuario)
                      </span>
                    </li>
                  )}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => onSelectPlan(pkg, target === 'empresa' ? extraBuses : 0, totalPen)}
                className={`mt-5 w-full rounded-xl px-4 py-3 text-xs sm:text-sm font-extrabold transition-colors cursor-pointer ${
                  isPopular
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
                    : 'bg-slate-900 hover:bg-slate-800 text-white'
                }`}
              >
                {actionLabelOverride || (isCurrent ? 'Renovar plan' : 'Elegir plan')}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
