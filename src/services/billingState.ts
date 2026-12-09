export type BillingStateCode =
  | 'ACTIVE'
  | 'WARNING'
  | 'GRACE'
  | 'EXPORT_LOCKED'
  | 'SUSPENDED';

export interface BillingCompanyInput {
  manualSuspended?: boolean;
  subscriptionEndsAtMs?: number;
  alertDaysBefore?: number;
  graceDays?: number;
}

export interface BillingStateInfo {
  state: BillingStateCode;
  isSuspended: boolean;
  canScan: boolean;
  canSync: boolean;
  canExport: boolean;
  effectiveEndsAtMs: number;
  cutoffAtMs: number;
  cutoffDateYmd: string;
  graceEndsAtMs: number;
  daysUntilCutoff: number;
  daysOverdue: number;
}

export const LIMA_TIMEZONE = 'America/Lima';
export const LIMA_UTC_OFFSET_MS = 5 * 60 * 60 * 1000;
export const BILLING_DAY_MS = 24 * 60 * 60 * 1000;
export const BILLING_WARNING_DAYS = 3;
export const BILLING_GRACE_DAYS = 3;

/**
 * Devuelve YYYY-MM-DD en zona horaria America/Lima (UTC-5 fijo, sin horario de verano).
 */
export function getLimaYmd(ms: number): string {
  const shifted = new Date(ms - LIMA_UTC_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Fin exacto del día (23:59:59.999) en hora America/Lima para un YYYY-MM-DD dado.
 */
export function getLimaEndOfDayMsFromYmd(ymd: string): number {
  const match = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return 0;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  // 23:59:59.999 en UTC-5 == UTC del día + 5 horas
  return Date.UTC(year, month - 1, day, 23, 59, 59, 999) + LIMA_UTC_OFFSET_MS;
}

export function getLimaEndOfDayMs(ms: number): number {
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return getLimaEndOfDayMsFromYmd(getLimaYmd(ms));
}

function diffLimaCalendarDays(targetYmd: string, currentYmd: string): number {
  const t = targetYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const c = currentYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!t || !c) return 0;
  const tUtc = Date.UTC(Number(t[1]), Number(t[2]) - 1, Number(t[3]));
  const cUtc = Date.UTC(Number(c[1]), Number(c[2]) - 1, Number(c[3]));
  return Math.round((tUtc - cUtc) / BILLING_DAY_MS);
}

export function formatLimaCutoffDayLabel(cutoffDateYmd: string): string {
  const match = cutoffDateYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return cutoffDateYmd || '—';
  return String(Number(match[3]));
}

export function formatLimaCutoffDateFull(cutoffDateYmd: string): string {
  const match = cutoffDateYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return cutoffDateYmd || '—';
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function computeCycleBusPeak(currentActiveBuses: number, previousPeak = 0): number {
  const active = Number.isFinite(currentActiveBuses) ? Math.max(0, Math.floor(currentActiveBuses)) : 0;
  const prev = Number.isFinite(previousPeak) ? Math.max(0, Math.floor(previousPeak)) : 0;
  return Math.max(active, prev);
}

export function getBusTariffSurplus(picoBusesCiclo = 0, busesAlFijarTarifa = 0): number {
  const peak = Number.isFinite(picoBusesCiclo) ? Math.max(0, Math.floor(picoBusesCiclo)) : 0;
  const base = Number.isFinite(busesAlFijarTarifa) ? Math.max(0, Math.floor(busesAlFijarTarifa)) : 0;
  if (base <= 0) return 0;
  return Math.max(0, peak - base);
}

/**
 * Calcula el estado de cobranza manual de una empresa en America/Lima.
 * - ACTIVE: más de `alertDaysBefore` (defecto 3) hasta el vencimiento.
 * - WARNING: faltan `alertDaysBefore` días o menos hasta 23:59:59.999 del día de vencimiento.
 * - GRACE: vencido dentro de la ventana de gracia (`graceDays`, defecto 3 días); permite escanear, sincronizar y exportar.
 * - EXPORT_LOCKED: superada la ventana de gracia; permite escanear y sincronizar, pero bloquea exportación PDF/Excel.
 * - SUSPENDED: solo cuando manualSuspended === true (único bloqueo total).
 */
export function getBillingState(
  company: BillingCompanyInput | null | undefined,
  now: Date | number = Date.now()
): BillingStateInfo {
  const nowMs = now instanceof Date ? now.getTime() : Number.isFinite(now) ? now : Date.now();
  const safeNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();

  if (!company) {
    const todayYmd = getLimaYmd(safeNowMs);
    const cutoffAtMs = getLimaEndOfDayMsFromYmd(todayYmd);
    return {
      state: 'ACTIVE',
      isSuspended: false,
      canScan: true,
      canSync: true,
      canExport: true,
      effectiveEndsAtMs: cutoffAtMs,
      cutoffAtMs,
      cutoffDateYmd: todayYmd,
      graceEndsAtMs: cutoffAtMs + BILLING_GRACE_DAYS * BILLING_DAY_MS,
      daysUntilCutoff: 30,
      daysOverdue: 0,
    };
  }

  const alertDays = Number.isFinite(company.alertDaysBefore)
    ? Math.min(30, Math.max(1, Math.floor(Number(company.alertDaysBefore))))
    : BILLING_WARNING_DAYS;
  const graceDays = Number.isFinite(company.graceDays)
    ? Math.min(30, Math.max(0, Math.floor(Number(company.graceDays))))
    : BILLING_GRACE_DAYS;

  const effectiveEndsAtMs = Math.max(0, Number(company.subscriptionEndsAtMs || 0));
  const cutoffDateYmd =
    effectiveEndsAtMs > 0 ? getLimaYmd(effectiveEndsAtMs) : getLimaYmd(safeNowMs);
  const cutoffAtMs =
    effectiveEndsAtMs > 0
      ? getLimaEndOfDayMsFromYmd(cutoffDateYmd)
      : getLimaEndOfDayMs(safeNowMs);
  const graceEndsAtMs = cutoffAtMs + graceDays * BILLING_DAY_MS;
  const todayLimaYmd = getLimaYmd(safeNowMs);
  const daysUntilCutoff = diffLimaCalendarDays(cutoffDateYmd, todayLimaYmd);
  const daysOverdue = daysUntilCutoff < 0 ? Math.abs(daysUntilCutoff) : 0;

  if (company.manualSuspended) {
    return {
      state: 'SUSPENDED',
      isSuspended: true,
      canScan: false,
      canSync: false,
      canExport: false,
      effectiveEndsAtMs,
      cutoffAtMs,
      cutoffDateYmd,
      graceEndsAtMs,
      daysUntilCutoff,
      daysOverdue,
    };
  }

  if (effectiveEndsAtMs <= 0) {
    return {
      state: 'GRACE',
      isSuspended: false,
      canScan: true,
      canSync: true,
      canExport: true,
      effectiveEndsAtMs: 0,
      cutoffAtMs,
      cutoffDateYmd,
      graceEndsAtMs,
      daysUntilCutoff: 0,
      daysOverdue: 1,
    };
  }

  if (safeNowMs <= cutoffAtMs) {
    const state: BillingStateCode = daysUntilCutoff <= alertDays ? 'WARNING' : 'ACTIVE';
    return {
      state,
      isSuspended: false,
      canScan: true,
      canSync: true,
      canExport: true,
      effectiveEndsAtMs,
      cutoffAtMs,
      cutoffDateYmd,
      graceEndsAtMs,
      daysUntilCutoff: Math.max(0, daysUntilCutoff),
      daysOverdue: 0,
    };
  }

  if (safeNowMs <= graceEndsAtMs) {
    return {
      state: 'GRACE',
      isSuspended: false,
      canScan: true,
      canSync: true,
      canExport: true,
      effectiveEndsAtMs,
      cutoffAtMs,
      cutoffDateYmd,
      graceEndsAtMs,
      daysUntilCutoff,
      daysOverdue: Math.max(1, daysOverdue),
    };
  }

  return {
    state: 'EXPORT_LOCKED',
    isSuspended: false,
    canScan: true,
    canSync: true,
    canExport: false,
    effectiveEndsAtMs,
    cutoffAtMs,
    cutoffDateYmd,
    graceEndsAtMs,
    daysUntilCutoff,
    daysOverdue: Math.max(graceDays + 1, daysOverdue),
  };
}
