import {FieldValue, type Firestore} from 'firebase-admin/firestore';

export interface SyncRecordsCaller {
  uid: string;
  email: string;
  role: 'empresa' | 'chofer';
  companyId: string;
}

export interface SyncRecordItemInput {
  record: Record<string, unknown>;
  allowedEmails?: unknown;
  audit?: Record<string, unknown>;
}

export interface SyncRecordItemFailure {
  id: string;
  originalId: string;
  code: string;
  error: string;
  conflictPlate?: string;
}

export interface SyncRecordsResult {
  ok: boolean;
  httpStatus: number;
  code?: string;
  error?: string;
  syncedIds: string[];
  failed: SyncRecordItemFailure[];
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_MODES = new Set(['ingreso_manana', 'salida_bus', 'permiso', 'abandono']);
const VALID_STATUSES = new Set(['LABORANDO', 'NUEVO', 'CESADO', 'NO_PERTENECE']);
const VALID_SCAN_SOURCES = new Set([
  'camera_pdf417',
  'bluetooth_hid',
  'manual_dni',
  'voice_dni',
  'manual_control',
]);
const VALID_AUDIT_ACTIONS = new Set(['CREATED', 'STATUS_CHANGED', 'EDITED', 'DELETED']);

export function sanitizeFirestoreDocIdServer(raw: unknown, fallbackPrefix = 'id'): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 128);
  return cleaned || `${fallbackPrefix}_${Date.now().toString(36)}`;
}

function normalizeEmailList(list: unknown, requiredEmails: Array<string | undefined>): string[] {
  const incoming = Array.isArray(list) ? list : [];
  return Array.from(
    new Set(
      [...requiredEmails, ...incoming]
        .map((e) => String(e ?? '').trim().toLowerCase())
        .filter((e) => e.length >= 3)
        .map((e) => e.slice(0, 120))
    )
  ).slice(0, 50);
}

function getLimaYmdFallback(nowMs: number): string {
  return new Date(nowMs - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export async function syncDailyRecordsForCaller(
  deps: {
    db: Firestore;
    serverTimestamp?: () => unknown;
  },
  params: {
    caller: SyncRecordsCaller;
    items: SyncRecordItemInput[];
    nowMs?: number;
  }
): Promise<SyncRecordsResult> {
  const {db} = deps;
  const serverTimestampFn = deps.serverTimestamp || (() => FieldValue.serverTimestamp());
  const {caller, items} = params;
  const nowMs =
    typeof params.nowMs === 'number' && Number.isFinite(params.nowMs) && params.nowMs > 0
      ? Math.floor(params.nowMs)
      : Date.now();

  if (!VALID_ID_REGEX.test(caller.companyId)) {
    return {
      ok: false,
      httpStatus: 403,
      code: 'MISSING_COMPANY',
      error: 'Tu cuenta no tiene una empresa válida asignada.',
      syncedIds: [],
      failed: [],
    };
  }

  if (!Array.isArray(items) || items.length === 0) {
    return {
      ok: false,
      httpStatus: 400,
      code: 'EMPTY_BATCH',
      error: 'No se recibieron registros para sincronizar.',
      syncedIds: [],
      failed: [],
    };
  }
  if (items.length > 50) {
    return {
      ok: false,
      httpStatus: 400,
      code: 'BATCH_TOO_LARGE',
      error: 'Máximo 50 registros por lote de sincronización.',
      syncedIds: [],
      failed: [],
    };
  }

  const [compSnap, grantSnap] = await Promise.all([
    db.collection('companies').doc(caller.companyId).get(),
    db.collection('access_grants').doc(caller.uid).get(),
  ]);

  if (!compSnap.exists) {
    return {
      ok: false,
      httpStatus: 403,
      code: 'COMPANY_NOT_FOUND',
      error: 'La empresa asociada no existe.',
      syncedIds: [],
      failed: [],
    };
  }
  const compData = compSnap.data() || {};
  if (compData.manualSuspended === true) {
    return {
      ok: false,
      httpStatus: 403,
      code: 'COMPANY_SUSPENDED',
      error: 'Tu empresa se encuentra suspendida temporalmente.',
      syncedIds: [],
      failed: [],
    };
  }

  const grantData = grantSnap.exists ? grantSnap.data() || {} : null;
  if (caller.role === 'chofer') {
    if (!grantData) {
      return {
        ok: false,
        httpStatus: 403,
        code: 'GRANT_NOT_FOUND',
        error: 'Tu cuenta de chofer no tiene ficha de acceso activa.',
        syncedIds: [],
        failed: [],
      };
    }
    if (
      grantData.active !== true ||
      grantData.status === 'DISABLED' ||
      grantData.status === 'BAJA'
    ) {
      return {
        ok: false,
        httpStatus: 403,
        code: 'ACCOUNT_DISABLED',
        error: 'Tu cuenta de chofer fue desactivada o dada de baja.',
        syncedIds: [],
        failed: [],
      };
    }
    if (grantData.role !== 'chofer' || grantData.companyId !== caller.companyId) {
      return {
        ok: false,
        httpStatus: 403,
        code: 'ROLE_MISMATCH',
        error: 'Tu ficha de acceso no coincide con la empresa actual.',
        syncedIds: [],
        failed: [],
      };
    }
  } else if (
    grantData &&
    (grantData.active === false || grantData.status === 'DISABLED' || grantData.status === 'BAJA')
  ) {
    return {
      ok: false,
      httpStatus: 403,
      code: 'ACCOUNT_DISABLED',
      error: 'Tu acceso se encuentra desactivado o dado de baja.',
      syncedIds: [],
      failed: [],
    };
  }

  const allowedBusIds = Array.isArray(grantData?.allowedBusIds)
    ? grantData.allowedBusIds
        .map((id: unknown) => String(id || '').trim())
        .filter((id: string) => Boolean(id) && id !== '*' && VALID_ID_REGEX.test(id))
    : [];
  const allowedBusSet = new Set<string>(allowedBusIds);

  if (caller.role === 'chofer' && allowedBusSet.size === 0) {
    return {
      ok: false,
      httpStatus: 403,
      code: 'BUS_NOT_ASSIGNED',
      error: 'Tu cuenta de chofer no tiene ningún bus asignado.',
      syncedIds: [],
      failed: [],
    };
  }

  const busCache = new Map<string, Record<string, unknown> | null>();
  const batch = db.batch();
  let batchOps = 0;
  const syncedIds: string[] = [];
  const failed: SyncRecordItemFailure[] = [];

  for (const item of items) {
    const rawRec = item?.record;
    if (!rawRec || typeof rawRec !== 'object') {
      failed.push({
        id: '',
        originalId: '',
        code: 'INVALID_PAYLOAD',
        error: 'Registro vacío o mal formado.',
      });
      continue;
    }

    const originalId = String(rawRec.id || '').trim();
    const safeRecordId = sanitizeFirestoreDocIdServer(originalId, 'rec');
    if (!VALID_ID_REGEX.test(safeRecordId)) {
      failed.push({
        id: safeRecordId,
        originalId,
        code: 'INVALID_RECORD_ID',
        error: 'Identificador de registro inválido.',
      });
      continue;
    }

    const rawBusId = String(rawRec.busId || '').trim();
    const busId = sanitizeFirestoreDocIdServer(rawBusId, '');
    if (!rawBusId || !VALID_ID_REGEX.test(busId) || busId === 'placeholder_empty' || busId === 'bus_principal') {
      failed.push({
        id: safeRecordId,
        originalId,
        code: 'INVALID_BUS_ID',
        error: 'El registro no tiene un bus válido asignado.',
      });
      continue;
    }

    if (caller.role === 'chofer' && !allowedBusSet.has(busId)) {
      failed.push({
        id: safeRecordId,
        originalId,
        code: 'BUS_NOT_ASSIGNED',
        error: 'Este bus no está asignado a tu cuenta de chofer.',
      });
      continue;
    }

    if (!busCache.has(busId)) {
      const busSnap = await db.collection('buses').doc(busId).get();
      busCache.set(busId, busSnap.exists ? (busSnap.data() || {}) : null);
    }
    const busData = busCache.get(busId);
    if (!busData) {
      failed.push({
        id: safeRecordId,
        originalId,
        code: 'BUS_NOT_FOUND',
        error: 'El bus no existe en la nube.',
      });
      continue;
    }
    if (busData.companyId !== caller.companyId) {
      failed.push({
        id: safeRecordId,
        originalId,
        code: 'WRONG_COMPANY',
        error: 'El bus pertenece a otra empresa.',
      });
      continue;
    }
    if (busData.archived === true) {
      failed.push({
        id: safeRecordId,
        originalId,
        code: 'BUS_ARCHIVED',
        error: `El bus ${String(busData.plate || busId)} fue archivado por la Empresa.`,
      });
      continue;
    }

    const cleanDni = String(rawRec.dni || '').trim().slice(0, 20);
    const safeDni = cleanDni.length >= 4 ? cleanDni : cleanDni.padEnd(4, '0');
    const rawDate = String(rawRec.date || '').trim().slice(0, 10);
    const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : getLimaYmdFallback(nowMs);
    const rawTime = String(rawRec.time || '').trim().slice(0, 16);
    const safeTime = rawTime.length >= 4 && rawTime.length <= 16 ? rawTime : '00:00:00';
    const rawMode = String(rawRec.mode || '').trim();
    const safeMode = VALID_MODES.has(rawMode) ? rawMode : 'ingreso_manana';
    const rawStatus = String(rawRec.workerStatus || '').trim();
    const safeStatus = VALID_STATUSES.has(rawStatus) ? rawStatus : 'LABORANDO';
    const rawSource = String(rawRec.scanSource || '').trim();
    const safeSource = VALID_SCAN_SOURCES.has(rawSource) ? rawSource : 'manual_dni';
    const rawHash = String(rawRec.payloadHash || '').trim().toLowerCase();
    const safeHash = /^[a-f0-9]{64}$/.test(rawHash) ? rawHash : '';
    const fullName =
      String(rawRec.fullName || '').replace(/\s+/g, ' ').trim().slice(0, 140) || `DNI ${safeDni}`;
    const tripNumber = Math.min(20, Math.max(1, Math.floor(Number(rawRec.tripNumber) || 1)));
    const correctionCount = Math.min(500, Math.max(0, Math.floor(Number(rawRec.correctionCount) || 0)));
    const updatedAtMs =
      typeof rawRec.updatedAtMs === 'number' &&
      Number.isFinite(rawRec.updatedAtMs) &&
      rawRec.updatedAtMs > 0
        ? Math.floor(rawRec.updatedAtMs)
        : nowMs;

    const recRef = db.collection('daily_records').doc(safeRecordId);
    const existingSnap = await recRef.get();
    let resolvedOwnerUid = caller.uid;
    if (existingSnap.exists) {
      const existingData = existingSnap.data() || {};
      if (existingData.companyId !== caller.companyId || existingData.busId !== busId) {
        failed.push({
          id: safeRecordId,
          originalId,
          code: 'CONFLICT',
          error: `El registro ya existe en la nube bajo otro bus (${String(existingData.plate || existingData.busId || '')}).`,
          conflictPlate: typeof existingData.plate === 'string' ? existingData.plate : undefined,
        });
        continue;
      }
      if (typeof existingData.ownerUid === 'string' && existingData.ownerUid.trim()) {
        resolvedOwnerUid = existingData.ownerUid.trim().slice(0, 128);
      }
    }

    const companyOwnerEmail = String(
      compData.ownerEmail || busData.companyOwnerEmail || rawRec.companyOwnerEmail || ''
    )
      .trim()
      .toLowerCase()
      .slice(0, 120);

    const allowedEmails = normalizeEmailList(item.allowedEmails, [
      caller.email,
      companyOwnerEmail,
      typeof busData.driverEmail === 'string' ? busData.driverEmail : undefined,
      typeof rawRec.driverEmail === 'string' ? rawRec.driverEmail : undefined,
    ]);

    const recordPayload: Record<string, unknown> = {
      id: safeRecordId,
      companyId: caller.companyId,
      companyOwnerEmail,
      busId,
      date: safeDate,
      time: safeTime,
      tripNumber,
      tripLabel: String(rawRec.tripLabel || '').trim().slice(0, 60),
      mode: safeMode,
      documentType: String(rawRec.documentType || 'DNI').trim().slice(0, 20) || 'DNI',
      dni: safeDni,
      fullName,
      workerStatus: safeStatus,
      route: String(rawRec.route || busData.route || '').trim().slice(0, 120),
      plate: String(rawRec.plate || busData.plate || '').trim().slice(0, 20),
      driverName: String(rawRec.driverName || busData.driverName || '').trim().slice(0, 80),
      driverEmail: String(rawRec.driverEmail || busData.driverEmail || caller.email || '')
        .trim()
        .toLowerCase()
        .slice(0, 120),
      company: String(rawRec.company || busData.clientCompany || '').trim().slice(0, 120),
      supervisorNote: String(rawRec.supervisorNote || '').trim().slice(0, 240),
      syncedToSheets: Boolean(rawRec.syncedToSheets),
      syncedToCloud: true,
      tokenSpent: Boolean(rawRec.tokenSpent),
      pendingLookup: Boolean(rawRec.pendingLookup),
      isManual: Boolean(rawRec.isManual),
      voided: Boolean(rawRec.voided),
      voidedAtMs:
        typeof rawRec.voidedAtMs === 'number' &&
        Number.isFinite(rawRec.voidedAtMs) &&
        rawRec.voidedAtMs >= 0
          ? Math.floor(rawRec.voidedAtMs)
          : null,
      voidedByEmail: rawRec.voidedByEmail
        ? String(rawRec.voidedByEmail).trim().toLowerCase().slice(0, 120)
        : null,
      deviceId: String(rawRec.deviceId || '').trim().slice(0, 80),
      scanSource: safeSource,
      payloadHash: safeHash,
      correctionCount,
      ownerUid: resolvedOwnerUid,
      allowedEmails,
      updatedAtMs,
      updatedAtServer: serverTimestampFn(),
    };

    if (
      typeof rawRec.lastCorrectedAtMs === 'number' &&
      Number.isFinite(rawRec.lastCorrectedAtMs) &&
      rawRec.lastCorrectedAtMs >= 0
    ) {
      recordPayload.lastCorrectedAtMs = Math.floor(rawRec.lastCorrectedAtMs);
    }
    if (typeof rawRec.lastCorrectedByEmail === 'string' && rawRec.lastCorrectedByEmail.trim()) {
      recordPayload.lastCorrectedByEmail = rawRec.lastCorrectedByEmail
        .trim()
        .toLowerCase()
        .slice(0, 120);
    }

    batch.set(recRef, recordPayload);
    batchOps += 1;
    syncedIds.push(safeRecordId);

    if (item.audit && typeof item.audit === 'object') {
      const auditId = sanitizeFirestoreDocIdServer(
        item.audit.eventId ||
          `aud_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        'aud'
      );
      const rawAction = String(item.audit.action || 'CREATED').trim();
      const safeAction = VALID_AUDIT_ACTIONS.has(rawAction) ? rawAction : 'CREATED';
      const safeActorEmail =
        (caller.email || String(rawRec.driverEmail || 'local@kronos')).trim().toLowerCase().slice(0, 120);
      const auditPayload: Record<string, unknown> = {
        id: auditId,
        recordId: safeRecordId,
        busId,
        plate: String(recordPayload.plate || ''),
        date: safeDate,
        action: safeAction,
        actorUid: caller.uid,
        actorEmail: safeActorEmail.length >= 3 ? safeActorEmail : 'local@kronos',
        actorRole: caller.role === 'empresa' ? 'duena' : 'chofer',
        companyId: caller.companyId,
        companyOwnerEmail,
        allowedEmails,
        createdAtMs: nowMs,
        createdAtServer: serverTimestampFn(),
      };
      if (typeof item.audit.reason === 'string' && item.audit.reason.trim()) {
        auditPayload.reason = item.audit.reason.trim().slice(0, 240);
      }
      if (Array.isArray(item.audit.changedFields) && item.audit.changedFields.length > 0) {
        auditPayload.changedFields = item.audit.changedFields
          .map((f: unknown) => String(f || '').trim())
          .filter(Boolean)
          .slice(0, 20);
      }
      if (typeof item.audit.previousStatus === 'string' && item.audit.previousStatus.trim()) {
        auditPayload.previousStatus = item.audit.previousStatus.trim().slice(0, 32);
      }
      if (typeof item.audit.nextStatus === 'string' && item.audit.nextStatus.trim()) {
        auditPayload.nextStatus = item.audit.nextStatus.trim().slice(0, 32);
      }
      if (typeof item.audit.previousMode === 'string' && VALID_MODES.has(item.audit.previousMode)) {
        auditPayload.previousMode = item.audit.previousMode;
      }
      if (typeof item.audit.nextMode === 'string' && VALID_MODES.has(item.audit.nextMode)) {
        auditPayload.nextMode = item.audit.nextMode;
      }
      batch.set(db.collection('scan_audit_events').doc(auditId), auditPayload);
      batchOps += 1;
    }
  }

  if (batchOps > 0) {
    await batch.commit();
  }

  if (syncedIds.length === 0 && failed.length > 0) {
    const primary = failed[0];
    const httpStatus =
      primary.code === 'BUS_NOT_ASSIGNED' ||
      primary.code === 'BUS_ARCHIVED' ||
      primary.code === 'WRONG_COMPANY'
        ? 403
        : primary.code === 'CONFLICT'
        ? 409
        : 400;
    return {
      ok: false,
      httpStatus,
      code: primary.code,
      error: primary.error,
      syncedIds: [],
      failed,
    };
  }

  return {
    ok: syncedIds.length > 0,
    httpStatus: 200,
    syncedIds,
    failed,
  };
}
