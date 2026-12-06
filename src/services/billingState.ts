export type BillingStateCode =
  | 'ACTIVE'
  | 'WARNING'
  | 'GRACE'
  | 'EXPORT_LOCKED'
  | 'SUSPENDED';

export interface BillingCompanyInput {
  manualSuspended?: boolean;
  trialEndsAtMs?: number;
  subscriptionEndsAtMs?: number;
}

export interface BillingStateInfo {
  state: BillingStateCode;
  isSuspended: boolean;
  canScan: boolean;
  canSync: boolean;
  canExport: boolean;
  inTrial: boolean;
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

export const EXPORT_LOCKED_DRIVER_MESSAGE =
  'Exportación no disponible. Avisa al administrador.';
export const EXPORT_LOCKED_OWNER_MESSAGE =
  'Exportación bloqueada por vencimiento. Renueva por Yape o Transferencia para habilitar PDF y Excel.';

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

/**
 * Calcula el estado de cobranza puro y testeable para una empresa o cuenta.
 * - Corte: fin del día de vencimiento en America/Lima (23:59:59.999 -05:00).
 * - Trial cuenta como ACTIVE con sus días y transiciona igual por WARNING -> GRACE -> EXPORT_LOCKED.
 * - Solo manualSuspended === true produce SUSPENDED (único estado que bloquea escaneo y sincronización).
 */
export function getBillingState(
  company: BillingCompanyInput | null | undefined,
  now: Date | number = Date.now()
): BillingStateInfo {
  const nowMs = now instanceof Date ? now.getTime() : Number.isFinite(now) ? now : Date.now();
  const safeNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();

  if (!company) {
    const fallbackEndMs = safeNowMs + 7 * BILLING_DAY_MS;
    const cutoffDateYmd = getLimaYmd(fallbackEndMs);
    const cutoffAtMs = getLimaEndOfDayMsFromYmd(cutoffDateYmd);
    return {
      state: 'ACTIVE',
      isSuspended: false,
      canScan: true,
      canSync: true,
      canExport: true,
      inTrial: true,
      effectiveEndsAtMs: fallbackEndMs,
      cutoffAtMs,
      cutoffDateYmd,
      graceEndsAtMs: cutoffAtMs + BILLING_GRACE_DAYS * BILLING_DAY_MS,
      daysUntilCutoff: 7,
      daysOverdue: 0,
    };
  }

  const trialEndsAtMs = Math.max(0, Number(company.trialEndsAtMs || 0));
  const subscriptionEndsAtMs = Math.max(0, Number(company.subscriptionEndsAtMs || 0));
  const effectiveEndsAtMs = Math.max(trialEndsAtMs, subscriptionEndsAtMs);
  const cutoffDateYmd =
    effectiveEndsAtMs > 0 ? getLimaYmd(effectiveEndsAtMs) : getLimaYmd(safeNowMs);
  const cutoffAtMs =
    effectiveEndsAtMs > 0
      ? getLimaEndOfDayMsFromYmd(cutoffDateYmd)
      : getLimaEndOfDayMs(safeNowMs);
  const graceEndsAtMs = cutoffAtMs + BILLING_GRACE_DAYS * BILLING_DAY_MS;
  const todayLimaYmd = getLimaYmd(safeNowMs);
  const daysUntilCutoff = diffLimaCalendarDays(cutoffDateYmd, todayLimaYmd);
  const daysOverdue = daysUntilCutoff < 0 ? Math.abs(daysUntilCutoff) : 0;
  const inTrial =
    trialEndsAtMs > 0 &&
    safeNowMs <= getLimaEndOfDayMs(trialEndsAtMs) &&
    subscriptionEndsAtMs <= trialEndsAtMs;

  if (company.manualSuspended) {
    return {
      state: 'SUSPENDED',
      isSuspended: true,
      canScan: false,
      canSync: false,
      canExport: false,
      inTrial,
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
      state: 'EXPORT_LOCKED',
      isSuspended: false,
      canScan: true,
      canSync: true,
      canExport: false,
      inTrial: false,
      effectiveEndsAtMs: 0,
      cutoffAtMs,
      cutoffDateYmd,
      graceEndsAtMs,
      daysUntilCutoff: 0,
      daysOverdue: 4,
    };
  }

  if (safeNowMs <= cutoffAtMs) {
    const state: BillingStateCode =
      daysUntilCutoff <= BILLING_WARNING_DAYS ? 'WARNING' : 'ACTIVE';
    return {
      state,
      isSuspended: false,
      canScan: true,
      canSync: true,
      canExport: true,
      inTrial,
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
      inTrial: false,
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
    inTrial: false,
    effectiveEndsAtMs,
    cutoffAtMs,
    cutoffDateYmd,
    graceEndsAtMs,
    daysUntilCutoff,
    daysOverdue: Math.max(BILLING_GRACE_DAYS + 1, daysOverdue),
  };
}
