import type {
  BillingCalculationResult,
  BillingCycle,
  PackageTarget,
  PaymentOperationType,
  PlatformSettingsConfig,
  PricingPackage,
} from '../types.ts';

export const BILLING_DAY_MS = 24 * 60 * 60 * 1000;

export function roundMoney(val: number): number {
  return Math.round((Number(val) || 0) * 100) / 100;
}

export function getCycleMonths(cycle: BillingCycle): number {
  if (cycle === 'trimestral') return 3;
  if (cycle === 'anual') return 12;
  return 1;
}

export function getCycleDiscountPct(
  cycle: BillingCycle,
  settings?: Partial<PlatformSettingsConfig> | null
): number {
  if (settings && settings.longPeriodsEnabled === false) return 0;
  if (cycle === 'trimestral') {
    const raw = Number(settings?.quarterlyDiscountPct ?? 10);
    return Math.max(0, Math.min(80, raw));
  }
  if (cycle === 'anual') {
    const raw = Number(settings?.annualDiscountPct ?? 20);
    return Math.max(0, Math.min(80, raw));
  }
  return 0;
}

export function getCycleLabel(cycle: BillingCycle): string {
  if (cycle === 'trimestral') return 'Trimestral (3 meses)';
  if (cycle === 'anual') return 'Anual (12 meses)';
  return 'Mensual (1 mes)';
}

export function getBillingDaysForCycle(
  cycle: BillingCycle,
  basePeriodDays = 30
): number {
  const safeBase = Math.max(1, Math.min(365, Math.round(basePeriodDays || 30)));
  return safeBase * getCycleMonths(cycle);
}

export function calcularPrecioCiclo(
  monthlyPen: number,
  cycle: BillingCycle,
  settings?: Partial<PlatformSettingsConfig> | null
): {
  months: number;
  discountPct: number;
  grossTotalPen: number;
  discountPen: number;
  finalTotalPen: number;
  effectiveMonthlyPen: number;
} {
  const safeMonthly = Math.max(0, Number(monthlyPen) || 0);
  const months = getCycleMonths(cycle);
  const discountPct = getCycleDiscountPct(cycle, settings);
  const grossTotalPen = roundMoney(safeMonthly * months);
  const discountPen = roundMoney(grossTotalPen * (discountPct / 100));
  const finalTotalPen = roundMoney(Math.max(0, grossTotalPen - discountPen));
  const effectiveMonthlyPen = roundMoney(finalTotalPen / months);
  return {
    months,
    discountPct,
    grossTotalPen,
    discountPen,
    finalTotalPen,
    effectiveMonthlyPen,
  };
}

export function calcularNuevoVencimiento(params: {
  nowMs?: number;
  currentEndsAtMs: number;
  operationType: PaymentOperationType;
  daysToAdd: number;
}): {inicioMs: number; finMs: number} {
  const nowMs = params.nowMs ?? Date.now();
  const safeCurrentEndsAt = Math.max(0, Number(params.currentEndsAtMs) || 0);
  const safeDays = Math.max(1, Math.round(Number(params.daysToAdd) || 30));

  if (params.operationType === 'buses_extra') {
    // Los buses adicionales solo habilitan capacidad hasta el vencimiento actual
    return {
      inicioMs: nowMs,
      finMs: safeCurrentEndsAt > nowMs ? safeCurrentEndsAt : nowMs,
    };
  }

  // Renovación anticipada o mejora de plan con renovación:
  // Si el plan actual está vigente, inicia exactamente cuando vence el actual (sin perder días pagados).
  const inicioMs = safeCurrentEndsAt > nowMs ? safeCurrentEndsAt : nowMs;
  const finMs = inicioMs + safeDays * BILLING_DAY_MS;
  return {inicioMs, finMs};
}

export function sugerirMejorPlan(params: {
  target: PackageTarget;
  currentPackageId?: string;
  desiredTotalBuses: number;
  packages: PricingPackage[];
  extraBusFeePen?: number;
}): {
  recommendedPackage: PricingPackage | null;
  currentPlanTotalPen: number;
  recommendedTotalPen: number;
  monthlySavingsPen: number;
  reason?: string;
} {
  const activePlans = params.packages
    .filter((p) => p.active && p.target === params.target)
    .sort((a, b) => a.includedBuses - b.includedBuses || a.pricePen - b.pricePen);

  if (activePlans.length === 0 || params.target !== 'empresa') {
    return {
      recommendedPackage: null,
      currentPlanTotalPen: 0,
      recommendedTotalPen: 0,
      monthlySavingsPen: 0,
    };
  }

  const desiredBuses = Math.max(1, Math.round(params.desiredTotalBuses || 1));
  const currentPlan =
    activePlans.find((p) => p.id === params.currentPackageId) || activePlans[0];
  const extraFee = Math.max(
    0,
    Number(params.extraBusFeePen ?? currentPlan.extraBusFeePen ?? 5)
  );
  const currentExtra = Math.max(0, desiredBuses - currentPlan.includedBuses);
  const currentPlanTotalPen = roundMoney(currentPlan.pricePen + currentExtra * extraFee);

  let bestCandidate: PricingPackage | null = null;
  let bestCandidateCost = currentPlanTotalPen;

  for (const candidate of activePlans) {
    if (candidate.id === currentPlan.id) continue;
    const candExtra = Math.max(0, desiredBuses - candidate.includedBuses);
    const candFee = Math.max(0, Number(params.extraBusFeePen ?? candidate.extraBusFeePen ?? 5));
    const candTotal = roundMoney(candidate.pricePen + candExtra * candFee);
    if (candTotal < bestCandidateCost) {
      bestCandidate = candidate;
      bestCandidateCost = candTotal;
    }
  }

  if (!bestCandidate) {
    return {
      recommendedPackage: null,
      currentPlanTotalPen,
      recommendedTotalPen: currentPlanTotalPen,
      monthlySavingsPen: 0,
    };
  }

  const monthlySavingsPen = roundMoney(currentPlanTotalPen - bestCandidateCost);
  return {
    recommendedPackage: bestCandidate,
    currentPlanTotalPen,
    recommendedTotalPen: bestCandidateCost,
    monthlySavingsPen,
    reason: `Te conviene el ${bestCandidate.name} (${bestCandidate.includedBuses} buses / ${bestCandidate.includedBuses + 1} usuarios por S/ ${bestCandidate.pricePen.toFixed(2)}): ahorras S/ ${monthlySavingsPen.toFixed(2)} al mes frente a tu plan actual + buses extra.`,
  };
}

export function calcularCobroBusesAdicionales(params: {
  nowMs?: number;
  effectiveEndsAtMs: number;
  inTrial: boolean;
  addBusesCount: number;
  currentTotalBuses: number;
  currentExtraBuses: number;
  basePlanPricePen: number;
  extraBusFeePen: number;
  minOperationFeePen?: number;
  billingPeriodDays?: number;
  cycle?: BillingCycle;
  settings?: Partial<PlatformSettingsConfig> | null;
}): BillingCalculationResult {
  const nowMs = params.nowMs ?? Date.now();
  const cycle: BillingCycle = params.cycle || 'mensual';
  const periodDays = Math.max(1, Math.round(params.billingPeriodDays || 30));
  const addCount = Math.max(1, Math.round(params.addBusesCount || 1));
  const extraFee = Math.max(0, Number(params.extraBusFeePen ?? 5));
  const minFee = Math.max(0, Number(params.minOperationFeePen ?? params.settings?.minOperationFeePen ?? 2));

  const nextExtraBuses = Math.max(0, Math.round(params.currentExtraBuses || 0)) + addCount;
  const nextCycleMonthlyPen = roundMoney(
    Math.max(0, Number(params.basePlanPricePen) || 0) + nextExtraBuses * extraFee
  );
  const nextCycleInfo = calcularPrecioCiclo(nextCycleMonthlyPen, cycle, params.settings);

  const effectiveEnd = Math.max(nowMs, Number(params.effectiveEndsAtMs) || nowMs);
  const diffMs = Math.max(0, effectiveEnd - nowMs);
  const daysRemaining = params.inTrial
    ? Math.max(1, Math.ceil(diffMs / BILLING_DAY_MS))
    : Math.max(1, Math.ceil(diffMs / BILLING_DAY_MS));

  if (params.inTrial) {
    return {
      operationType: 'buses_extra',
      cycle,
      baseAmountPen: 0,
      proratedDays: daysRemaining,
      extraBusesAmountPen: 0,
      discountPct: 0,
      discountAmountPen: 0,
      minFeeApplied: false,
      totalToPayNowPen: 0,
      nextRenewalMonthlyPen: nextCycleMonthlyPen,
      nextRenewalCyclePen: nextCycleInfo.finalTotalPen,
      inicioPeriodoMs: nowMs,
      finPeriodoMs: effectiveEnd,
      summaryText: `Durante tu prueba gratuita puedes agregar ${addCount} bus${addCount > 1 ? 'es' : ''} sin costo ahora. Al vencer la prueba, tu renovación con ${nextExtraBuses} bus${nextExtraBuses === 1 ? '' : 'es'} adicional${nextExtraBuses === 1 ? '' : 'es'} será S/ ${nextCycleMonthlyPen.toFixed(2)}/mes.`,
    };
  }

  const rawProrated = roundMoney((extraFee / periodDays) * daysRemaining * addCount);
  const minApplied = rawProrated > 0 && minFee > 0 && rawProrated < minFee;
  const totalToPayNowPen = roundMoney(minApplied ? minFee : rawProrated);

  const expiryStr = new Date(effectiveEnd).toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  return {
    operationType: 'buses_extra',
    cycle,
    baseAmountPen: 0,
    proratedDays: daysRemaining,
    extraBusesAmountPen: totalToPayNowPen,
    discountPct: 0,
    discountAmountPen: 0,
    minFeeApplied: minApplied,
    totalToPayNowPen,
    nextRenewalMonthlyPen: nextCycleMonthlyPen,
    nextRenewalCyclePen: nextCycleInfo.finalTotalPen,
    inicioPeriodoMs: nowMs,
    finPeriodoMs: effectiveEnd,
    summaryText: `Agregar ${addCount} bus${addCount > 1 ? 'es' : ''} hasta el ${expiryStr} (${daysRemaining} días): S/ ${totalToPayNowPen.toFixed(2)}${minApplied ? ` (mínimo por operación S/ ${minFee.toFixed(2)})` : ''}. Desde tu próxima renovación pagarás S/ ${extraFee.toFixed(2)} por bus adicional (total mensual S/ ${nextCycleMonthlyPen.toFixed(2)}).`,
  };
}

export function calcularCambioDePlan(params: {
  nowMs?: number;
  currentEndsAtMs: number;
  inTrial: boolean;
  operationType: PaymentOperationType;
  targetPkg: PricingPackage;
  currentPkg?: PricingPackage | null;
  extraBusesCount?: number;
  billingPeriodDays?: number;
  cycle?: BillingCycle;
  settings?: Partial<PlatformSettingsConfig> | null;
}): BillingCalculationResult {
  const nowMs = params.nowMs ?? Date.now();
  const cycle: BillingCycle = params.cycle || 'mensual';
  const periodDays = Math.max(
    1,
    Math.round(params.billingPeriodDays || params.targetPkg.billingDays || 30)
  );
  const cycleDays = getBillingDaysForCycle(cycle, periodDays);
  const extraBuses = Math.max(0, Math.round(params.extraBusesCount || 0));
  const extraFee = Math.max(
    0,
    Number(params.settings?.extraBusFeePen ?? params.targetPkg.extraBusFeePen ?? 5)
  );

  const monthlyTotal = roundMoney(params.targetPkg.pricePen + extraBuses * extraFee);
  const cyclePrice = calcularPrecioCiclo(monthlyTotal, cycle, params.settings);
  const baseCycle = calcularPrecioCiclo(params.targetPkg.pricePen, cycle, params.settings);
  const extraCycle = roundMoney(cyclePrice.finalTotalPen - baseCycle.finalTotalPen);

  const isActivePaid = !params.inTrial && params.currentEndsAtMs > nowMs;
  const baseEndsAtMs = params.inTrial ? nowMs : params.currentEndsAtMs;
  const {inicioMs, finMs} = calcularNuevoVencimiento({
    nowMs,
    currentEndsAtMs: baseEndsAtMs,
    operationType: params.operationType,
    daysToAdd: cycleDays,
  });

  if (params.operationType === 'bajar_plan') {
    return {
      operationType: 'bajar_plan',
      cycle,
      baseAmountPen: baseCycle.finalTotalPen,
      proratedDays: 0,
      extraBusesAmountPen: extraCycle,
      discountPct: cyclePrice.discountPct,
      discountAmountPen: cyclePrice.discountPen,
      minFeeApplied: false,
      totalToPayNowPen: 0,
      nextRenewalMonthlyPen: monthlyTotal,
      nextRenewalCyclePen: cyclePrice.finalTotalPen,
      inicioPeriodoMs: Math.max(nowMs, params.currentEndsAtMs),
      finPeriodoMs: Math.max(nowMs, params.currentEndsAtMs) + cycleDays * BILLING_DAY_MS,
      summaryText: `Cambio al ${params.targetPkg.name} programado para tu próxima renovación (sin reembolso ni pérdida de registros; si superas el límite del nuevo plan, solo se bloqueará agregar nuevas unidades).`,
    };
  }

  const startDateText = new Date(inicioMs).toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const endDateText = new Date(finMs).toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const advanceNotice =
    isActivePaid && inicioMs > nowMs + 60_000
      ? ` Renovación anticipada: tu nuevo período inicia el ${startDateText} y vence el ${endDateText} sin perder los días restantes.`
      : ` Vigencia hasta el ${endDateText}.`;

  return {
    operationType: params.operationType,
    cycle,
    baseAmountPen: baseCycle.finalTotalPen,
    proratedDays: cycleDays,
    extraBusesAmountPen: extraCycle,
    discountPct: cyclePrice.discountPct,
    discountAmountPen: cyclePrice.discountPen,
    minFeeApplied: false,
    totalToPayNowPen: cyclePrice.finalTotalPen,
    nextRenewalMonthlyPen: monthlyTotal,
    nextRenewalCyclePen: cyclePrice.finalTotalPen,
    inicioPeriodoMs: inicioMs,
    finPeriodoMs: finMs,
    summaryText: `${params.targetPkg.name} · ${getCycleLabel(cycle)}${cyclePrice.discountPct > 0 ? ` (-${cyclePrice.discountPct}% dcto)` : ''}${extraBuses > 0 ? ` + ${extraBuses} bus(es) extra` : ''}: S/ ${cyclePrice.finalTotalPen.toFixed(2)}.${advanceNotice}`,
  };
}
