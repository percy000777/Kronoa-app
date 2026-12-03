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
