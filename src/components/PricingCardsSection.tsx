import React, {useMemo, useState} from 'react';
import {Bus, CheckCircle2, Minus, Plus, Sparkles, TrendingDown, Users} from 'lucide-react';
import type {
  BillingCycle,
  PackageTarget,
  PlatformSettingsConfig,
  PricingPackage,
} from '../types';
import {
  calcularPrecioCiclo,
  getCycleDiscountPct,
  roundMoney,
  sugerirMejorPlan,
} from '../services/billingMath';
import {DEFAULT_PRICING_PACKAGES} from '../services/firebaseDb';

interface PricingCardsSectionProps {
  target: PackageTarget;
  packages: PricingPackage[];
  currentPackageId?: string;
  currentExtraBuses?: number;
  defaultExtraBusFeePen?: number;
  activePackageLabel?: string;
  actionLabelOverride?: string;
  billingCycle?: BillingCycle;
  onBillingCycleChange?: (cycle: BillingCycle) => void;
  platformSettings?: PlatformSettingsConfig;
  desiredTotalBuses?: number;
  onSelectPlan: (
    pkg: PricingPackage,
    extraBuses: number,
    totalPen: number,
    cycle?: BillingCycle
  ) => void;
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
  billingCycle: controlledCycle,
  onBillingCycleChange,
  platformSettings,
  desiredTotalBuses,
  onSelectPlan,
  compact = false,
}) => {
  const [extraBuses, setExtraBuses] = useState<number>(
    target === 'empresa' ? Math.max(0, currentExtraBuses) : 0
  );
  const [internalCycle, setInternalCycle] = useState<BillingCycle>('mensual');

  const activeCycle: BillingCycle = controlledCycle ?? internalCycle;
  const setActiveCycle = (next: BillingCycle) => {
    setInternalCycle(next);
    onBillingCycleChange?.(next);
  };

  const longPeriodsEnabled = platformSettings?.longPeriodsEnabled !== false;
  const effectiveCycle: BillingCycle = longPeriodsEnabled ? activeCycle : 'mensual';
  const basePeriodDays = Math.max(1, Number(platformSettings?.billingPeriodDays ?? 30));

  const visiblePackages = useMemo(() => {
    const source = packages.length > 0 ? packages : DEFAULT_PRICING_PACKAGES;
    const filtered = source.filter((p) => p.active && p.target === target);
    if (filtered.length > 0) return filtered;
    return DEFAULT_PRICING_PACKAGES.filter((p) => p.target === target);
  }, [packages, target]);

  const recommendedId = useMemo(() => {
    if (target === 'conductor') return visiblePackages[0]?.id;
    const explicitPopular = visiblePackages.find((p) => p.isPopular);
    if (explicitPopular) return explicitPopular.id;
    const estandar = visiblePackages.find(
      (p) => p.id === 'pkg_empresa_estandar' || p.includedBuses === 6 || p.includedBuses >= 5
    );
    return estandar?.id || visiblePackages[0]?.id;
  }, [visiblePackages, target]);

  const effectiveExtraFee = Number(platformSettings?.extraBusFeePen ?? defaultExtraBusFeePen ?? 5);

  const planUpgradeSuggestion = useMemo(() => {
    if (target !== 'empresa') return null;
    const currentPkg =
      visiblePackages.find((p) => p.id === currentPackageId) || visiblePackages[0];
    if (!currentPkg) return null;
    const targetBuses = Math.max(
      desiredTotalBuses || 0,
      currentPkg.includedBuses + extraBuses
    );
    if (targetBuses <= currentPkg.includedBuses && extraBuses === 0) return null;
    const res = sugerirMejorPlan({
      target: 'empresa',
      currentPackageId: currentPkg.id,
      desiredTotalBuses: targetBuses,
      packages: visiblePackages,
      extraBusFeePen: effectiveExtraFee,
    });
    return res.recommendedPackage ? res : null;
  }, [target, visiblePackages, currentPackageId, desiredTotalBuses, extraBuses, effectiveExtraFee]);

  const quarterlyPct = getCycleDiscountPct('trimestral', platformSettings);
  const annualPct = getCycleDiscountPct('anual', platformSettings);

  return (
    <div className="space-y-4">
      {longPeriodsEnabled && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/90 px-3.5 py-2.5">
          <div>
            <p className="text-xs font-extrabold text-slate-900">Periodo de facturación</p>
            <p className="text-[11px] text-slate-600">
              Ahorra contratando periodos trimestrales o anuales.
            </p>
          </div>
          <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
            {(
              [
                {id: 'mensual', label: 'Mensual', badge: ''},
                {
                  id: 'trimestral',
                  label: 'Trimestral',
                  badge: quarterlyPct > 0 ? `-${quarterlyPct}%` : '',
                },
                {
                  id: 'anual',
                  label: 'Anual',
                  badge: annualPct > 0 ? `-${annualPct}%` : '',
                },
              ] as const
            ).map((opt) => {
              const selected = effectiveCycle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setActiveCycle(opt.id)}
                  className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition-colors cursor-pointer ${
                    selected
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span>{opt.label}</span>
                  {opt.badge && (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-black tabular-nums ${
                        selected
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {opt.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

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
              className="w-8 h-8 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 flex items-center justify-center text-slate-700"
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
              className="w-8 h-8 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 flex items-center justify-center text-emerald-700"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {planUpgradeSuggestion?.recommendedPackage && planUpgradeSuggestion.monthlySavingsPen > 0 && (
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-950">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <TrendingDown className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-extrabold">Recomendación de ahorro inteligente</p>
              <p className="text-[11px] text-emerald-900 mt-0.5">{planUpgradeSuggestion.reason}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const rec = planUpgradeSuggestion.recommendedPackage!;
              const cycleCalc = calcularPrecioCiclo(
                planUpgradeSuggestion.recommendedTotalPen,
                effectiveCycle,
                platformSettings
              );
              const extraNeeded = Math.max(
                0,
                (desiredTotalBuses || rec.includedBuses) - rec.includedBuses
              );
              onSelectPlan(rec, extraNeeded, cycleCalc.finalTotalPen, effectiveCycle);
            }}
            className="min-h-[38px] rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 text-xs font-extrabold text-white whitespace-nowrap shadow-xs cursor-pointer"
          >
            Elegir {planUpgradeSuggestion.recommendedPackage.name}
          </button>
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
          const isPopular = Boolean(pkg.isPopular) || pkg.id === recommendedId;
          const isCurrent = pkg.id === currentPackageId;
          const extraFee =
            target === 'empresa'
              ? Number(pkg.extraBusFeePen || effectiveExtraFee || 5)
              : 0;
          const totalBuses =
            target === 'empresa' ? pkg.includedBuses + extraBuses : pkg.includedBuses;
          const totalUsers = target === 'empresa' ? totalBuses + 1 : 1;
          const monthlyTotalPen = roundMoney(
            pkg.pricePen + (target === 'empresa' ? extraBuses * extraFee : 0)
          );
          const cycleCalc = calcularPrecioCiclo(monthlyTotalPen, effectiveCycle, platformSettings);
          const totalPen = cycleCalc.finalTotalPen;
          const perBusMonthlyPen = roundMoney(
            cycleCalc.effectiveMonthlyPen / Math.max(1, totalBuses)
          );
          const totalCycleDays =
            Math.max(1, Number(pkg.billingDays || basePeriodDays)) * cycleCalc.months;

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
                    / {totalCycleDays} días
                  </span>
                </div>

                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-extrabold text-emerald-800 tabular-nums">
                    S/ {formatPen(perBusMonthlyPen)} por bus/mes
                  </span>
                  {cycleCalc.discountPct > 0 && (
                    <span className="rounded-md bg-amber-100 px-2 py-0.5 font-extrabold text-amber-900 tabular-nums">
                      Ahorras S/ {formatPen(cycleCalc.discountPen)} (-{cycleCalc.discountPct}%)
                    </span>
                  )}
                </div>

                {target === 'empresa' && extraBuses > 0 && (
                  <p className="mt-1.5 text-[11px] font-semibold text-emerald-700">
                    Base S/ {formatPen(pkg.pricePen)}/mes + {extraBuses} bus(es) extra (S/{' '}
                    {formatPen(extraBuses * extraFee)}/mes)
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
                onClick={() =>
                  onSelectPlan(
                    pkg,
                    target === 'empresa' ? extraBuses : 0,
                    totalPen,
                    effectiveCycle
                  )
                }
                className={`mt-5 min-h-[44px] w-full rounded-xl px-4 py-3 text-xs sm:text-sm font-extrabold transition-colors cursor-pointer ${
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
