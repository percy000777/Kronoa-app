import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import type {PricingPackage} from '../types.ts';
import {
  BILLING_DAY_MS,
  calcularCambioDePlan,
  calcularCobroBusesAdicionales,
  calcularNuevoVencimiento,
  calcularPrecioCiclo,
  sugerirMejorPlan,
} from './billingMath.ts';

function limaTime(isoLocal: string): Date {
  return new Date(`${isoLocal}-05:00`);
}

const SAMPLE_PACKAGES: PricingPackage[] = [
  {
    id: 'pkg_empresa_3',
    name: 'Plan Flota Inicial',
    target: 'empresa',
    pricePen: 35,
    billingDays: 30,
    includedBuses: 3,
    extraBusFeePen: 5,
    description: '3 buses · 4 usuarios',
    active: true,
    sortOrder: 1,
  },
  {
    id: 'pkg_empresa_6',
    name: 'Plan Flota Pro',
    target: 'empresa',
    pricePen: 50,
    billingDays: 30,
    includedBuses: 6,
    extraBusFeePen: 5,
    description: '6 buses · 7 usuarios',
    active: true,
    sortOrder: 2,
  },
];

describe('billingMath - pricing, renewals, upgrades, and Lima dates', () => {
  it('computes monthly, quarterly, and annual cycle discounts accurately', () => {
    const monthly = calcularPrecioCiclo(50, 'mensual', {longPeriodsEnabled: true});
    assert.equal(monthly.finalTotalPen, 50);
    assert.equal(monthly.discountPct, 0);

    const quarterly = calcularPrecioCiclo(50, 'trimestral', {
      longPeriodsEnabled: true,
      quarterlyDiscountPct: 10,
    });
    assert.equal(quarterly.grossTotalPen, 150);
    assert.equal(quarterly.discountPen, 15);
    assert.equal(quarterly.finalTotalPen, 135);
    assert.equal(quarterly.effectiveMonthlyPen, 45);

    const disabledLong = calcularPrecioCiclo(50, 'anual', {
      longPeriodsEnabled: false,
      annualDiscountPct: 20,
    });
    assert.equal(disabledLong.discountPct, 0);
    assert.equal(disabledLong.finalTotalPen, 600);
  });

  it('preserves remaining paid days on early renewal and resets from now when expired', () => {
    const nowMs = limaTime('2026-06-10T12:00:00').getTime();
    const futureEndMs = limaTime('2026-06-20T23:59:59').getTime();

    const earlyRenewal = calcularNuevoVencimiento({
      nowMs,
      currentEndsAtMs: futureEndMs,
      operationType: 'renovacion',
      daysToAdd: 30,
    });
    assert.equal(earlyRenewal.inicioMs, futureEndMs);
    assert.equal(earlyRenewal.finMs, futureEndMs + 30 * BILLING_DAY_MS);

    const expiredEndMs = limaTime('2026-06-01T23:59:59').getTime();
    const lateRenewal = calcularNuevoVencimiento({
      nowMs,
      currentEndsAtMs: expiredEndMs,
      operationType: 'renovacion',
      daysToAdd: 30,
    });
    assert.equal(lateRenewal.inicioMs, nowMs);
    assert.equal(lateRenewal.finMs, nowMs + 30 * BILLING_DAY_MS);
  });

  it('suggests upgrading when extra bus fees exceed the next plan tier', () => {
    const tieCase = sugerirMejorPlan({
      target: 'empresa',
      currentPackageId: 'pkg_empresa_3',
      desiredTotalBuses: 7,
      packages: SAMPLE_PACKAGES,
      extraBusFeePen: 5,
    });
    assert.equal(tieCase.currentPlanTotalPen, 55); // 35 + 4*5
    assert.equal(tieCase.recommendedPackage, null); // tie (50 + 1*5 = 55)

    // 7 buses on 3-bus plan with S/ 6 extra vs 6-bus plan at S/ 50 + S/ 6 = S/ 56 vs S/ 59
    const higherExtraSuggestion = sugerirMejorPlan({
      target: 'empresa',
      currentPackageId: 'pkg_empresa_3',
      desiredTotalBuses: 7,
      packages: SAMPLE_PACKAGES,
      extraBusFeePen: 6,
    });
    assert.equal(higherExtraSuggestion.recommendedPackage?.id, 'pkg_empresa_6');
    assert.equal(higherExtraSuggestion.currentPlanTotalPen, 59);
    assert.equal(higherExtraSuggestion.recommendedTotalPen, 56);
    assert.equal(higherExtraSuggestion.monthlySavingsPen, 3);
  });

  it('formats Lima cutoff dates consistently in extra bus proration and plan change summaries', () => {
    // 22:30 Lima on 2026-06-15 is already 2026-06-16T03:30Z in UTC
    const nowMs = limaTime('2026-06-10T22:30:00').getTime();
    const cutoffMs = limaTime('2026-06-25T22:30:00').getTime();

    const extraRes = calcularCobroBusesAdicionales({
      nowMs,
      effectiveEndsAtMs: cutoffMs,
      inTrial: false,
      addBusesCount: 1,
      currentTotalBuses: 3,
      currentExtraBuses: 0,
      basePlanPricePen: 35,
      extraBusFeePen: 5,
      minOperationFeePen: 2,
      billingPeriodDays: 30,
    });
    assert.equal(extraRes.proratedDays, 15);
    assert.equal(extraRes.totalToPayNowPen, 2.5);
    assert.ok(extraRes.summaryText.includes('25/06/2026'));

    const planRes = calcularCambioDePlan({
      nowMs,
      currentEndsAtMs: cutoffMs,
      inTrial: false,
      operationType: 'renovacion',
      targetPkg: SAMPLE_PACKAGES[1],
      cycle: 'mensual',
      billingPeriodDays: 30,
    });
    assert.equal(planRes.totalToPayNowPen, 50);
    assert.ok(planRes.summaryText.includes('25/06/2026'));
    assert.ok(planRes.summaryText.includes('25/07/2026'));
  });

  it('keeps trial extra buses free now while projecting post-trial monthly price', () => {
    const nowMs = limaTime('2026-06-10T10:00:00').getTime();
    const trialEndMs = limaTime('2026-06-15T10:00:00').getTime();

    const trialExtra = calcularCobroBusesAdicionales({
      nowMs,
      effectiveEndsAtMs: trialEndMs,
      inTrial: true,
      addBusesCount: 2,
      currentTotalBuses: 3,
      currentExtraBuses: 0,
      basePlanPricePen: 35,
      extraBusFeePen: 5,
    });
    assert.equal(trialExtra.totalToPayNowPen, 0);
    assert.equal(trialExtra.nextRenewalMonthlyPen, 45);
  });

  it('schedules downgrade for next renewal with zero immediate charge', () => {
    const nowMs = limaTime('2026-06-10T10:00:00').getTime();
    const currentEndMs = limaTime('2026-06-25T23:59:59').getTime();

    const downgrade = calcularCambioDePlan({
      nowMs,
      currentEndsAtMs: currentEndMs,
      inTrial: false,
      operationType: 'bajar_plan',
      targetPkg: SAMPLE_PACKAGES[0],
      currentPkg: SAMPLE_PACKAGES[1],
      cycle: 'mensual',
    });
    assert.equal(downgrade.totalToPayNowPen, 0);
    assert.equal(downgrade.nextRenewalMonthlyPen, 35);
    assert.ok(downgrade.summaryText.includes('próxima renovación'));
  });
});
