import type {DailyRecord, PassengerDocumentType} from '../types';

export interface GaritaPassengerRow {
  index: number;
  recordId?: string;
  documentType?: PassengerDocumentType;
  dni: string;
  fullName: string;
  route: string;
  isManual?: boolean;
  correctionCount?: number;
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

  // Orden cronológico de embarque para la hoja de garita del bus activo (excluyendo registros anulados)
  const ordered = [...records]
    .filter((r) => {
      if (r.voided) return false;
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
    const dedupeKey = `${rec.documentType || 'DNI'}:${rec.dni}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    rows.push({
      index: rows.length + 1,
      recordId: rec.id,
      documentType: rec.documentType || 'DNI',
      dni: rec.dni,
      fullName: rec.fullName,
      route: rec.route,
      isManual: rec.isManual,
      correctionCount: rec.correctionCount,
    });
  }
  return rows;
}
