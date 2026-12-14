import type {BusUnit} from '../types';

/**
 * Hora local de corte para turno NOCHE (06:00 a. m.).
 * Entre las 00:00 y 05:59, un bus con turno NOCHE mantiene la fecha operativa del día anterior
 * para que los escaneos, control y hoja de garita de la misma guardia no se partan a medianoche.
 */
export const NIGHT_SHIFT_CUTOFF_HOUR = 6;

export function getLocalYmd(date = new Date()): string {
  const offsetMs = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 10);
}

export function shiftYmd(ymd: string, deltaDays: number): string {
  const match = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return ymd;
  const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

export interface OperationalDateInfo {
  calendarDateStr: string;
  operationalDateStr: string;
  isNightShiftCarryover: boolean;
}

export function getOperationalDateInfo(
  shift?: BusUnit['shift'],
  now = new Date()
): OperationalDateInfo {
  const calendarDateStr = getLocalYmd(now);
  if (shift === 'NOCHE' && now.getHours() < NIGHT_SHIFT_CUTOFF_HOUR) {
    return {
      calendarDateStr,
      operationalDateStr: shiftYmd(calendarDateStr, -1),
      isNightShiftCarryover: true,
    };
  }
  return {
    calendarDateStr,
    operationalDateStr: calendarDateStr,
    isNightShiftCarryover: false,
  };
}

export function formatShortDmy(ymd: string): string {
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return ymd;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function formatDayMonthShort(ymd: string): string {
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return ymd;
  return `${m[3]}/${m[2]}`;
}

export function getLastNDaysYmd(endYmd: string, count = 7): string[] {
  const safeCount = Math.max(1, Math.min(31, Math.round(count)));
  const out: string[] = [];
  for (let i = safeCount - 1; i >= 0; i--) {
    out.push(shiftYmd(endYmd, -i));
  }
  return out;
}

const HISTORY_WEEKDAYS_ES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'] as const;

export function formatHistoryDayOptionLabel(ymd: string, todayStr: string): string {
  if (ymd === todayStr) return `Hoy · ${formatDayMonthShort(ymd)}`;
  if (ymd === shiftYmd(todayStr, -1)) return `Ayer · ${formatDayMonthShort(ymd)}`;
  const match = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return ymd;
  const weekday = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  ).getUTCDay();
  return `${HISTORY_WEEKDAYS_ES[weekday] || ''} ${formatShortDmy(ymd)}`.trim();
}

const LIMA_OFFSET_MS = 5 * 60 * 60 * 1000;

export function getLimaCurrentHhMm(now = new Date()): string {
  const lima = new Date(now.getTime() - LIMA_OFFSET_MS);
  const hh = String(lima.getUTCHours()).padStart(2, '0');
  const mm = String(lima.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export const DEFAULT_GARITA_ALERT_HOUR = '09:00';
export const GARITA_ALERT_HOUR_EVENT = 'kronos:garita-alert-hour-changed';

export function normalizeGaritaAlertHour(raw?: string | null): string {
  const match = (raw || '').trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!match) return DEFAULT_GARITA_ALERT_HOUR;
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

function garitaAlertStorageKey(companyId?: string): string {
  const cleanId = (companyId || 'default').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'default';
  return `kronos_garita_alert_hour_${cleanId}`;
}

export function readGaritaAlertHour(companyId?: string): string {
  if (typeof window === 'undefined') return DEFAULT_GARITA_ALERT_HOUR;
  try {
    const saved = window.localStorage.getItem(garitaAlertStorageKey(companyId));
    return saved ? normalizeGaritaAlertHour(saved) : DEFAULT_GARITA_ALERT_HOUR;
  } catch {
    return DEFAULT_GARITA_ALERT_HOUR;
  }
}

export function writeGaritaAlertHour(companyId: string | undefined, value: string): string {
  const normalized = normalizeGaritaAlertHour(value);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(garitaAlertStorageKey(companyId), normalized);
      window.dispatchEvent(new Event(GARITA_ALERT_HOUR_EVENT));
    } catch {
      // ignore storage restriction
    }
  }
  return normalized;
}

