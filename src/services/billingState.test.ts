import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {
  getBillingState,
  getLimaEndOfDayMs,
  getLimaYmd,
  type BillingCompanyInput,
} from './billingState.ts';

function limaTime(isoLocal: string): Date {
  return new Date(`${isoLocal}-05:00`);
}

describe('billingState - America/Lima billing lifecycle', () => {
  const baseCompany: BillingCompanyInput = {
    manualSuspended: false,
    trialEndsAtMs: limaTime('2026-06-05T10:00:00').getTime(),
    subscriptionEndsAtMs: limaTime('2026-06-15T14:30:00').getTime(),
  };

  it('computes Lima YMD and end-of-day cutoff accurately even late at night UTC', () => {
    const lateLima = limaTime('2026-06-15T22:15:00').getTime(); // already 2026-06-16T03:15Z in UTC
    assert.equal(getLimaYmd(lateLima), '2026-06-15');
    assert.equal(
      getLimaEndOfDayMs(lateLima),
      new Date('2026-06-15T23:59:59.999-05:00').getTime()
    );
  });

  it('returns ACTIVE when more than 3 days remain before cutoff', () => {
    const res = getBillingState(baseCompany, limaTime('2026-06-11T23:59:00'));
    assert.equal(res.state, 'ACTIVE');
    assert.equal(res.daysUntilCutoff, 4);
    assert.equal(res.canScan, true);
    assert.equal(res.canSync, true);
    assert.equal(res.canExport, true);
    assert.equal(res.isSuspended, false);
  });

  it('treats trial period as ACTIVE when more than 3 days remain and transitions cleanly', () => {
    const trialOnly: BillingCompanyInput = {
      manualSuspended: false,
      trialEndsAtMs: limaTime('2026-06-20T09:00:00').getTime(),
      subscriptionEndsAtMs: 0,
    };

    const activeRes = getBillingState(trialOnly, limaTime('2026-06-12T12:00:00'));
    assert.equal(activeRes.state, 'ACTIVE');
    assert.equal(activeRes.inTrial, true);
    assert.equal(activeRes.daysUntilCutoff, 8);

    const warnRes = getBillingState(trialOnly, limaTime('2026-06-18T12:00:00'));
    assert.equal(warnRes.state, 'WARNING');
    assert.equal(warnRes.inTrial, true);
    assert.equal(warnRes.daysUntilCutoff, 2);
  });

  it('returns WARNING at 3 days before cutoff up through 23:59:59.999 Lima of cutoff day', () => {
    const threeDaysBefore = getBillingState(baseCompany, limaTime('2026-06-12T00:01:00'));
    assert.equal(threeDaysBefore.state, 'WARNING');
    assert.equal(threeDaysBefore.daysUntilCutoff, 3);
    assert.equal(threeDaysBefore.canExport, true);

    const cutoffNight = getBillingState(
      baseCompany,
      new Date('2026-06-15T23:59:59.999-05:00')
    );
    assert.equal(cutoffNight.state, 'WARNING');
    assert.equal(cutoffNight.daysUntilCutoff, 0);
    assert.equal(cutoffNight.canExport, true);
  });

  it('transitions to GRACE immediately after 23:59:59.999 Lima of cutoff day and allows export up to +3 days', () => {
    const firstSecondAfter = getBillingState(
      baseCompany,
      new Date('2026-06-16T00:00:00.000-05:00')
    );
    assert.equal(firstSecondAfter.state, 'GRACE');
    assert.equal(firstSecondAfter.canScan, true);
    assert.equal(firstSecondAfter.canSync, true);
    assert.equal(firstSecondAfter.canExport, true);
    assert.equal(firstSecondAfter.daysOverdue, 1);

    const lastMomentOfGrace = getBillingState(
      baseCompany,
      new Date('2026-06-18T23:59:59.999-05:00')
    );
    assert.equal(lastMomentOfGrace.state, 'GRACE');
    assert.equal(lastMomentOfGrace.canExport, true);
    assert.equal(lastMomentOfGrace.daysOverdue, 3);
  });

  it('transitions to EXPORT_LOCKED after 3 days past cutoff while keeping scan and sync unlocked', () => {
    const lockedStart = getBillingState(
      baseCompany,
      new Date('2026-06-19T00:00:00.000-05:00')
    );
    assert.equal(lockedStart.state, 'EXPORT_LOCKED');
    assert.equal(lockedStart.canScan, true);
    assert.equal(lockedStart.canSync, true);
    assert.equal(lockedStart.canExport, false);
    assert.equal(lockedStart.isSuspended, false);
    assert.equal(lockedStart.daysOverdue, 4);

    const longOverdue = getBillingState(baseCompany, limaTime('2026-07-20T12:00:00'));
    assert.equal(longOverdue.state, 'EXPORT_LOCKED');
    assert.equal(longOverdue.canScan, true);
    assert.equal(longOverdue.canSync, true);
    assert.equal(longOverdue.canExport, false);
  });

  it('returns SUSPENDED regardless of unexpired dates when manualSuspended is true', () => {
    const suspendedCompany: BillingCompanyInput = {
      manualSuspended: true,
      trialEndsAtMs: limaTime('2026-06-30T10:00:00').getTime(),
      subscriptionEndsAtMs: limaTime('2026-07-30T10:00:00').getTime(),
    };
    const res = getBillingState(suspendedCompany, limaTime('2026-06-10T10:00:00'));
    assert.equal(res.state, 'SUSPENDED');
    assert.equal(res.isSuspended, true);
    assert.equal(res.canScan, false);
    assert.equal(res.canSync, false);
    assert.equal(res.canExport, false);
  });
});
