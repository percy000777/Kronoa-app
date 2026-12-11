import type {DailyRecord, PassengerDocumentType, RosterMember} from '../types';

export interface ExitBusMembershipInput {
  dni: string;
  documentType?: PassengerDocumentType;
  todayStr: string;
  activeBus: {
    id: string;
    plate: string;
    route?: string;
    clientCompany?: string;
  };
  todayRecords: DailyRecord[];
  rosterEntry?: RosterMember;
}

export type ExitRejectionReason =
  | 'CESADO'
  | 'OTHER_BUS'
  | 'NOT_ON_THIS_BUS'
  | 'DIFFERENT_ROUTE'
  | 'NOT_IN_ROSTER';

export interface ExitBusMembershipResult {
  belongs: boolean;
  reason?: ExitRejectionReason;
  boardedThisBusToday: boolean;
  otherBusPlate?: string;
  matchedFullName?: string;
}

function recordMatchesBus(
  r: DailyRecord,
  activeBus: {id: string; plate: string}
): boolean {
  if (
    r.busId &&
    r.busId !== 'placeholder_empty' &&
    activeBus.id &&
    activeBus.id !== 'placeholder_empty'
  ) {
    return r.busId === activeBus.id;
  }
  return r.plate.trim().toUpperCase() === activeBus.plate.trim().toUpperCase();
}

export function evaluateExitBusMembership(
  input: ExitBusMembershipInput
): ExitBusMembershipResult {
  const {dni, todayStr, activeBus, todayRecords, rosterEntry} = input;
  const effectiveDocType: PassengerDocumentType = input.documentType || 'DNI';

  const validMorningRecordsToday = todayRecords.filter(
    (r) =>
      !r.voided &&
      r.date === todayStr &&
      r.mode === 'ingreso_manana' &&
      r.workerStatus !== 'NO_PERTENECE' &&
      r.workerStatus !== 'CESADO'
  );

  const thisBusMorningRecords = validMorningRecordsToday.filter((r) =>
    recordMatchesBus(r, activeBus)
  );

  const boardedThisBusRecord = thisBusMorningRecords.find(
    (r) => r.dni === dni && (r.documentType || 'DNI') === effectiveDocType
  );

  const boardedOtherBusRecord = validMorningRecordsToday.find(
    (r) =>
      r.dni === dni &&
      (r.documentType || 'DNI') === effectiveDocType &&
      !recordMatchesBus(r, activeBus)
  );

  const knownName =
    boardedThisBusRecord?.fullName ||
    boardedOtherBusRecord?.fullName ||
    rosterEntry?.fullName;

  if (rosterEntry?.status === 'CESADO') {
    return {
      belongs: false,
      reason: 'CESADO',
      boardedThisBusToday: Boolean(boardedThisBusRecord),
      matchedFullName: knownName,
    };
  }

  if (boardedOtherBusRecord && !boardedThisBusRecord) {
    return {
      belongs: false,
      reason: 'OTHER_BUS',
      boardedThisBusToday: false,
      otherBusPlate: boardedOtherBusRecord.plate,
      matchedFullName: knownName,
    };
  }

  if (boardedThisBusRecord) {
    return {
      belongs: true,
      boardedThisBusToday: true,
      matchedFullName: knownName,
    };
  }

  // Si este bus ya tiene lista de subida hoy y esta persona NO subió a este bus, no pertenece al bus
  if (thisBusMorningRecords.length > 0) {
    return {
      belongs: false,
      reason: 'NOT_ON_THIS_BUS',
      boardedThisBusToday: false,
      matchedFullName: knownName,
    };
  }

  // Si aún no hay lista de subida hoy en este bus, validar padrón y ruta asignada al bus
  if (!rosterEntry) {
    return {
      belongs: false,
      reason: 'NOT_IN_ROSTER',
      boardedThisBusToday: false,
      matchedFullName: knownName,
    };
  }

  const rosterRoute = (rosterEntry.route || '').trim().toUpperCase();
  const busRoute = (activeBus.route || '').trim().toUpperCase();
  if (rosterRoute && busRoute && rosterRoute !== busRoute) {
    return {
      belongs: false,
      reason: 'DIFFERENT_ROUTE',
      boardedThisBusToday: false,
      matchedFullName: knownName,
    };
  }

  return {
    belongs: true,
    boardedThisBusToday: false,
    matchedFullName: knownName,
  };
}
