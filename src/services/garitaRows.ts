import type {DailyRecord} from '../types';

export interface GaritaPassengerRow {
  index: number;
  dni: string;
  fullName: string;
  route: string;
}

export function buildGaritaRows(
  records: DailyRecord[],
  dateStr: string,
  activeBusId?: string,
  activePlate?: string,
  tripNumber?: number
): GaritaPassengerRow[] {
  const seen = new Set<string>();
  const rows: GaritaPassengerRow[] = [];

  // Orden cronológico de embarque para la hoja de garita del bus activo (y viaje específico si tripNumber > 0)
  const ordered = [...records]
    .filter((r) => {
      if (r.date !== dateStr || r.mode !== 'ingreso_manana') return false;
      if (r.workerStatus === 'NO_PERTENECE' || r.workerStatus === 'CESADO') return false;
      if (typeof tripNumber === 'number' && tripNumber > 0) {
        if ((r.tripNumber ?? 1) !== tripNumber) return false;
      }
      if (activeBusId && r.busId) {
        return r.busId === activeBusId;
      }
      if (activePlate && r.plate) {
        return r.plate.toUpperCase() === activePlate.toUpperCase();
      }
      return true;
    })
    .sort((a, b) => a.time.localeCompare(b.time));

  for (const rec of ordered) {
    if (seen.has(rec.dni)) continue;
    seen.add(rec.dni);
    rows.push({
      index: rows.length + 1,
      dni: rec.dni,
      fullName: rec.fullName,
      route: rec.route,
    });
  }
  return rows;
}
