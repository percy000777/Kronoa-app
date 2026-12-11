import type {BusUnit, DailyRecord} from '../types';
import {getOperationalDateInfo} from './operationalDate';

export interface VisibleRecordsFilterOptions {
  records: DailyRecord[];
  hasUser: boolean;
  userEmail: string;
  isCreator: boolean;
  isAuthenticatedDriver: boolean;
  visibleBuses: BusUnit[];
  activeBusId: string;
  effectiveCompanyId: string | null;
}

export function resolveDriverVisibleBuses(
  activeCompanyBuses: BusUnit[],
  userEmail: string,
  allowedBusIds?: string[]
): BusUnit[] {
  const grantedIds = (allowedBusIds || []).map((id) => id.trim()).filter(Boolean);
  if (grantedIds.length > 0 && !grantedIds.includes('*')) {
    const granted = activeCompanyBuses.filter((b) => grantedIds.includes(b.id));
    if (granted.length > 0) return [granted[0]];
    return [];
  }
  const emailLower = userEmail.trim().toLowerCase();
  const matched = activeCompanyBuses.filter(
    (b) =>
      (Boolean(emailLower) && (b.driverEmail || '').toLowerCase() === emailLower) ||
      (Boolean(emailLower) &&
        Array.isArray(b.allowedEmails) &&
        b.allowedEmails.some((e) => e.toLowerCase() === emailLower))
  );
  if (matched.length > 0) return [matched[0]];
  if (grantedIds.includes('*') && activeCompanyBuses.length > 0) {
    return [activeCompanyBuses[0]];
  }
  return [];
}

export function filterVisibleRecords(options: VisibleRecordsFilterOptions): DailyRecord[] {
  const {
    records,
    hasUser,
    userEmail,
    isCreator,
    isAuthenticatedDriver,
    visibleBuses,
    activeBusId,
    effectiveCompanyId,
  } = options;

  if (!hasUser) return [];
  if (isCreator) return records;

  const allowedBusIds = new Set(visibleBuses.map((b) => b.id).filter(Boolean));
  const allowedPlates = new Set(
    visibleBuses.map((b) => (b.plate || '').toUpperCase()).filter(Boolean)
  );
  const hasActiveBus = Boolean(activeBusId && activeBusId !== 'placeholder_empty');

  if (isAuthenticatedDriver) {
    const emailLower = userEmail.trim().toLowerCase();
    return records.filter((r) => {
      if (effectiveCompanyId && r.companyId && r.companyId !== effectiveCompanyId) {
        return false;
      }

      const matchesAssignedBus =
        (r.busId ? allowedBusIds.has(r.busId) || (hasActiveBus && r.busId === activeBusId) : false) ||
        (!r.busId && Boolean(r.plate) && allowedPlates.has(r.plate.toUpperCase()));

      if (matchesAssignedBus) return true;

      const matchesDriverOwner =
        Boolean(emailLower) && (r.driverEmail || '').toLowerCase() === emailLower;
      const isPlaceholderOrUnassigned =
        !r.busId || r.busId === 'placeholder_empty' || !hasActiveBus;

      if (isPlaceholderOrUnassigned && matchesDriverOwner) {
        return true;
      }

      if (!r.syncedToCloud && (!r.driverEmail || matchesDriverOwner)) {
        return true;
      }

      return false;
    });
  }

  return records.filter(
    (r) =>
      (Boolean(effectiveCompanyId) && r.companyId === effectiveCompanyId) ||
      (r.busId ? allowedBusIds.has(r.busId) || (hasActiveBus && r.busId === activeBusId) : false) ||
      (!r.companyId && !r.busId)
  );
}

export function isPlaceholderBusRecord(record: DailyRecord): boolean {
  return (
    record.busId === 'placeholder_empty' ||
    (!record.busId && (record.plate || '').trim().toUpperCase() === 'SIN-BUS')
  );
}

export function rebindPlaceholderRecords(
  records: DailyRecord[],
  targetBus: BusUnit | null | undefined,
  userEmail: string,
  effectiveCompanyId: string | null
): {updated: DailyRecord[]; rebound: DailyRecord[]} {
  if (!targetBus || !targetBus.id || targetBus.id === 'placeholder_empty') {
    return {updated: records, rebound: []};
  }

  const emailLower = userEmail.trim().toLowerCase();
  const rebound: DailyRecord[] = [];

  const updated = records.map((r) => {
    if (!isPlaceholderBusRecord(r)) return r;
    if (effectiveCompanyId && r.companyId && r.companyId !== effectiveCompanyId) {
      return r;
    }
    if (
      r.driverEmail &&
      emailLower &&
      r.driverEmail.trim().toLowerCase() !== emailLower
    ) {
      return r;
    }

    const reboundDate =
      typeof r.updatedAtMs === 'number' && r.updatedAtMs > 0
        ? getOperationalDateInfo(targetBus.shift, new Date(r.updatedAtMs)).operationalDateStr
        : r.date;

    const nextRecord: DailyRecord = {
      ...r,
      busId: targetBus.id,
      plate: targetBus.plate,
      date: reboundDate,
      route:
        !r.route || r.route === 'Sin bus asignado' || r.route === 'Agrega un bus en Ajustes'
          ? targetBus.route
          : r.route,
      driverName:
        !r.driverName || r.driverName === 'Sin asignar' ? targetBus.driverName : r.driverName,
      company: r.company || targetBus.clientCompany,
      companyId: r.companyId || targetBus.companyId || effectiveCompanyId || undefined,
      companyOwnerEmail: r.companyOwnerEmail || targetBus.companyOwnerEmail,
      driverEmail: r.driverEmail || targetBus.driverEmail || (emailLower || undefined),
      syncedToCloud: false,
    };

    rebound.push(nextRecord);
    return nextRecord;
  });

  return {updated, rebound};
}
