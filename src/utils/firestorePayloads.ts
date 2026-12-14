import type {
  BusUnit,
  DailyRecord,
  GaritaSignatures,
  PassengerDocumentType,
  ScanAuditAction,
  ScanAuditEvent,
  ScanSource,
} from '../types';
import {getLocalYmd, shiftYmd} from './operationalDate';

const VALID_SCAN_SOURCES = new Set<ScanSource>([
  'camera_pdf417',
  'bluetooth_hid',
  'manual_dni',
  'voice_dni',
  'manual_control',
]);

const VALID_MODES = new Set<DailyRecord['mode']>([
  'ingreso_manana',
  'salida_bus',
  'permiso',
  'abandono',
]);

const VALID_STATUSES = new Set<DailyRecord['workerStatus']>([
  'LABORANDO',
  'NUEVO',
  'CESADO',
  'NO_PERTENECE',
]);

const VALID_AUDIT_ACTIONS = new Set<ScanAuditAction>([
  'CREATED',
  'STATUS_CHANGED',
  'EDITED',
  'DELETED',
]);

export function sanitizeFirestoreId(raw: string, fallbackPrefix = 'id'): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 128);
  return cleaned || `${fallbackPrefix}_${Date.now().toString(36)}`;
}

export function generateSafeRecordId(dateStr: string, timeStr: string, docNum: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const safeDate = dateStr.replace(/[^0-9-]/g, '').slice(0, 10) || '0000-00-00';
  const safeTime = timeStr.replace(/[^0-9]/g, '').slice(0, 8) || '000000';
  const safeDoc = sanitizeFirestoreId(docNum, 'doc').slice(0, 20);
  const rand = Math.random().toString(36).replace(/[^a-z0-9]/g, '').slice(2, 8);
  return sanitizeFirestoreId(`${safeDate}_${safeTime}_${safeDoc}_${rand}`, 'rec');
}

export function normalizePayloadHash(hash?: string): string {
  if (!hash) return '';
  const clean = hash.trim().toLowerCase();
  return /^[a-f0-9]{64}$/.test(clean) ? clean : '';
}

export function normalizeScanSource(source?: string): ScanSource {
  if (source && VALID_SCAN_SOURCES.has(source as ScanSource)) {
    return source as ScanSource;
  }
  return 'manual_dni';
}

export function normalizeAllowedEmails(emails: string[]): string[] {
  return Array.from(
    new Set(
      emails
        .map((e) => String(e || '').trim().toLowerCase())
        .filter(Boolean)
        .map((e) => e.slice(0, 120))
    )
  ).slice(0, 50);
}

function normalizeRecordDateYmd(raw?: string): string {
  const cleaned = String(raw || '').trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) return cleaned;
  return getLocalYmd();
}

function normalizeRecordTimeStr(raw?: string): string {
  const cleaned = String(raw || '').trim().slice(0, 16);
  if (cleaned.length >= 4 && cleaned.length <= 16) return cleaned;
  return '00:00:00';
}

export function buildDailyRecordFirestorePayload(
  record: DailyRecord,
  actorUid: string,
  allowedEmails: string[],
  nowMs = Date.now(),
  serverTimestampValue?: unknown
): Record<string, unknown> {
  const cleanAllowed = normalizeAllowedEmails(allowedEmails);
  const mode = VALID_MODES.has(record.mode) ? record.mode : 'ingreso_manana';
  const workerStatus = VALID_STATUSES.has(record.workerStatus)
    ? record.workerStatus
    : 'LABORANDO';
  const tripNumber = Math.min(20, Math.max(1, Math.floor(Number(record.tripNumber) || 1)));
  const correctionCount = Math.min(
    500,
    Math.max(0, Math.floor(Number(record.correctionCount) || 0))
  );
  const docType: PassengerDocumentType = record.documentType || 'DNI';
  const cleanDni = String(record.dni || '').trim().slice(0, 20);
  const safeDni = cleanDni.length >= 4 ? cleanDni : cleanDni.padEnd(4, '0');
  const cleanName =
    String(record.fullName || '').replace(/\s+/g, ' ').trim().slice(0, 140) || `DNI ${safeDni}`;
  const safeNowMs = Number.isFinite(nowMs) && nowMs > 0 ? Math.floor(nowMs) : Date.now();
  const updatedAtMs =
    typeof record.updatedAtMs === 'number' &&
    Number.isFinite(record.updatedAtMs) &&
    record.updatedAtMs > 0
      ? Math.floor(record.updatedAtMs)
      : safeNowMs;

  const payload: Record<string, unknown> = {
    id: sanitizeFirestoreId(record.id, 'rec'),
    companyId: sanitizeFirestoreId(record.companyId || '', ''),
    companyOwnerEmail: (record.companyOwnerEmail || '').trim().toLowerCase().slice(0, 120),
    busId: sanitizeFirestoreId(record.busId || '', ''),
    date: normalizeRecordDateYmd(record.date),
    time: normalizeRecordTimeStr(record.time),
    tripNumber,
    tripLabel: (record.tripLabel || '').trim().slice(0, 60),
    mode,
    documentType: String(docType).slice(0, 20),
    dni: safeDni,
    fullName: cleanName,
    workerStatus,
    route: String(record.route || '').trim().slice(0, 120),
    plate: String(record.plate || '').trim().slice(0, 20),
    driverName: String(record.driverName || '').trim().slice(0, 80),
    driverEmail: (record.driverEmail || '').trim().toLowerCase().slice(0, 120),
    company: String(record.company || '').trim().slice(0, 120),
    supervisorNote: String(record.supervisorNote || '').trim().slice(0, 240),
    syncedToSheets: Boolean(record.syncedToSheets),
    syncedToCloud: true,
    tokenSpent: Boolean(record.tokenSpent),
    pendingLookup: Boolean(record.pendingLookup),
    isManual: Boolean(record.isManual),
    voided: Boolean(record.voided),
    voidedAtMs:
      typeof record.voidedAtMs === 'number' &&
      Number.isFinite(record.voidedAtMs) &&
      record.voidedAtMs >= 0
        ? Math.floor(record.voidedAtMs)
        : null,
    voidedByEmail: record.voidedByEmail
      ? String(record.voidedByEmail).trim().toLowerCase().slice(0, 120)
      : null,
    deviceId: String(record.deviceId || '').trim().slice(0, 80),
    scanSource: normalizeScanSource(record.scanSource),
    payloadHash: normalizePayloadHash(record.payloadHash),
    correctionCount,
    ownerUid: String(actorUid || '').trim().slice(0, 128),
    allowedEmails: cleanAllowed,
    updatedAtMs,
  };

  if (
    typeof record.lastCorrectedAtMs === 'number' &&
    Number.isFinite(record.lastCorrectedAtMs) &&
    record.lastCorrectedAtMs >= 0
  ) {
    payload.lastCorrectedAtMs = Math.floor(record.lastCorrectedAtMs);
  }
  if (record.lastCorrectedByEmail) {
    payload.lastCorrectedByEmail = String(record.lastCorrectedByEmail)
      .trim()
      .toLowerCase()
      .slice(0, 120);
  }
  if (serverTimestampValue !== undefined) {
    payload.updatedAtServer = serverTimestampValue;
  }

  return payload;
}

export const DAILY_RECORD_REQUIRED_KEYS = [
  'id',
  'companyId',
  'busId',
  'date',
  'time',
  'mode',
  'dni',
  'fullName',
  'workerStatus',
  'syncedToSheets',
  'tokenSpent',
  'ownerUid',
  'allowedEmails',
  'updatedAtMs',
] as const;

export const DAILY_RECORD_ALLOWED_KEYS = new Set<string>([
  'id',
  'companyId',
  'companyOwnerEmail',
  'busId',
  'date',
  'time',
  'tripNumber',
  'tripLabel',
  'mode',
  'documentType',
  'dni',
  'fullName',
  'workerStatus',
  'route',
  'plate',
  'driverName',
  'driverEmail',
  'company',
  'supervisorNote',
  'syncedToSheets',
  'syncedToCloud',
  'tokenSpent',
  'pendingLookup',
  'isManual',
  'voided',
  'voidedAtMs',
  'voidedByEmail',
  'deviceId',
  'scanSource',
  'payloadHash',
  'correctionCount',
  'lastCorrectedAtMs',
  'lastCorrectedByEmail',
  'ownerUid',
  'allowedEmails',
  'updatedAtMs',
  'updatedAtServer',
]);

export function validateDailyRecordPayloadForRules(
  recordId: string,
  payload: Record<string, unknown>
): {valid: boolean; issues: string[]} {
  const issues: string[] = [];
  const idRegex = /^[a-zA-Z0-9_-]{1,128}$/;

  const checkOptStr = (key: string, maxLen: number) => {
    if (!(key in payload)) return;
    const v = payload[key];
    if (typeof v !== 'string' || v.length > maxLen) {
      issues.push(`${key} inválido (máx ${maxLen})`);
    }
  };
  const checkOptNullableStr = (key: string, maxLen: number) => {
    if (!(key in payload) || payload[key] === null) return;
    const v = payload[key];
    if (typeof v !== 'string' || v.length > maxLen) {
      issues.push(`${key} inválido (máx ${maxLen})`);
    }
  };
  const checkOptBool = (key: string) => {
    if (!(key in payload)) return;
    if (typeof payload[key] !== 'boolean') {
      issues.push(`${key} debe ser booleano`);
    }
  };
  const checkOptInt = (key: string, minVal: number, maxVal: number) => {
    if (!(key in payload)) return;
    const v = payload[key];
    if (typeof v !== 'number' || !Number.isInteger(v) || v < minVal || v > maxVal) {
      issues.push(`${key} fuera de rango (${String(v)})`);
    }
  };

  for (const reqKey of DAILY_RECORD_REQUIRED_KEYS) {
    if (!(reqKey in payload) || payload[reqKey] === undefined) {
      issues.push(`falta campo requerido ${reqKey}`);
    }
  }
  for (const key of Object.keys(payload)) {
    if (!DAILY_RECORD_ALLOWED_KEYS.has(key)) {
      issues.push(`campo no permitido (${key})`);
    }
  }

  if (!idRegex.test(recordId)) {
    issues.push(`recordId inválido (${recordId || 'vacío'})`);
  }
  if (typeof payload.id !== 'string' || !idRegex.test(payload.id) || payload.id !== recordId) {
    issues.push('id no coincide con el documento');
  }
  if (typeof payload.companyId !== 'string' || !idRegex.test(payload.companyId)) {
    issues.push('companyId inválido o faltante');
  }
  checkOptStr('companyOwnerEmail', 120);
  if (typeof payload.busId !== 'string' || !idRegex.test(payload.busId)) {
    issues.push('busId inválido o faltante');
  }
  if (typeof payload.date !== 'string' || payload.date.length !== 10) {
    issues.push(`date inválido (${String(payload.date || '')})`);
  }
  if (typeof payload.time !== 'string' || payload.time.length < 4 || payload.time.length > 16) {
    issues.push(`time inválido (${String(payload.time || '')})`);
  }
  checkOptInt('tripNumber', 1, 20);
  checkOptStr('tripLabel', 60);
  if (typeof payload.mode !== 'string' || !VALID_MODES.has(payload.mode as DailyRecord['mode'])) {
    issues.push(`mode inválido (${String(payload.mode)})`);
  }
  checkOptStr('documentType', 20);
  if (typeof payload.dni !== 'string' || payload.dni.length < 4 || payload.dni.length > 20) {
    issues.push(`dni inválido (${String(payload.dni || '')})`);
  }
  if (
    typeof payload.fullName !== 'string' ||
    payload.fullName.length < 1 ||
    payload.fullName.length > 140
  ) {
    issues.push('fullName vacío o excede 140 caracteres');
  }
  if (
    typeof payload.workerStatus !== 'string' ||
    !VALID_STATUSES.has(payload.workerStatus as DailyRecord['workerStatus'])
  ) {
    issues.push(`workerStatus inválido (${String(payload.workerStatus)})`);
  }
  checkOptStr('route', 120);
  checkOptStr('plate', 20);
  checkOptStr('driverName', 80);
  checkOptStr('driverEmail', 120);
  checkOptStr('company', 120);
  checkOptStr('supervisorNote', 240);

  if (typeof payload.syncedToSheets !== 'boolean') {
    issues.push('syncedToSheets debe ser booleano');
  }
  checkOptBool('syncedToCloud');
  if (typeof payload.tokenSpent !== 'boolean') {
    issues.push('tokenSpent debe ser booleano');
  }
  checkOptBool('pendingLookup');
  checkOptBool('isManual');
  checkOptBool('voided');

  if ('voidedAtMs' in payload && payload.voidedAtMs !== null) {
    if (
      typeof payload.voidedAtMs !== 'number' ||
      !Number.isFinite(payload.voidedAtMs) ||
      payload.voidedAtMs < 0
    ) {
      issues.push('voidedAtMs inválido');
    }
  }
  checkOptNullableStr('voidedByEmail', 120);
  checkOptStr('deviceId', 80);

  if (
    'scanSource' in payload &&
    (typeof payload.scanSource !== 'string' ||
      !VALID_SCAN_SOURCES.has(payload.scanSource as ScanSource))
  ) {
    issues.push(`scanSource inválido (${String(payload.scanSource)})`);
  }
  if ('payloadHash' in payload) {
    if (
      typeof payload.payloadHash !== 'string' ||
      (payload.payloadHash !== '' && !/^[a-f0-9]{64}$/.test(payload.payloadHash))
    ) {
      issues.push('payloadHash inválido');
    }
  }
  checkOptInt('correctionCount', 0, 500);
  if ('lastCorrectedAtMs' in payload && payload.lastCorrectedAtMs !== null) {
    if (
      typeof payload.lastCorrectedAtMs !== 'number' ||
      !Number.isFinite(payload.lastCorrectedAtMs) ||
      payload.lastCorrectedAtMs < 0
    ) {
      issues.push('lastCorrectedAtMs inválido');
    }
  }
  checkOptNullableStr('lastCorrectedByEmail', 120);

  if (
    typeof payload.ownerUid !== 'string' ||
    payload.ownerUid.length < 1 ||
    payload.ownerUid.length > 128
  ) {
    issues.push('ownerUid vacío');
  }
  if (
    !Array.isArray(payload.allowedEmails) ||
    payload.allowedEmails.length > 50 ||
    (payload.allowedEmails.length > 0 && typeof payload.allowedEmails[0] !== 'string')
  ) {
    issues.push('allowedEmails inválido');
  }
  if (
    typeof payload.updatedAtMs !== 'number' ||
    !Number.isFinite(payload.updatedAtMs) ||
    payload.updatedAtMs <= 0
  ) {
    issues.push('updatedAtMs inválido');
  }
  if ('updatedAtServer' in payload) {
    const ts = payload.updatedAtServer;
    if (
      ts === null ||
      typeof ts === 'number' ||
      typeof ts === 'boolean' ||
      (typeof ts === 'string' && ts !== 'SERVER_TS')
    ) {
      issues.push('updatedAtServer inválido');
    }
  }

  return {
    valid: issues.length === 0,
    issues,
  };
}

export interface ScanAuditInput
  extends Omit<
    ScanAuditEvent,
    'id' | 'recordId' | 'busId' | 'plate' | 'date' | 'dni' | 'createdAtMs'
  > {
  eventId?: string;
}

export function buildScanAuditEventFirestorePayload(params: {
  record: DailyRecord;
  audit: ScanAuditInput;
  auditId: string;
  actorUid: string;
  fallbackActorEmail?: string;
  allowedEmails: string[];
  nowMs?: number;
  serverTimestampValue?: unknown;
}): Record<string, unknown> {
  const {record, audit, actorUid, allowedEmails} = params;
  const nowMs = params.nowMs || Date.now();
  const cleanAllowed = normalizeAllowedEmails(allowedEmails);
  const rawEmail = (audit.actorEmail || params.fallbackActorEmail || 'local@kronos')
    .trim()
    .toLowerCase()
    .slice(0, 120);
  const safeActorEmail = rawEmail.length >= 3 ? rawEmail : 'local@kronos';
  const safeActorRole = String(audit.actorRole || 'chofer').trim().slice(0, 40) || 'chofer';
  const safeAction: ScanAuditAction = VALID_AUDIT_ACTIONS.has(audit.action)
    ? audit.action
    : 'CREATED';
  const resolvedUid = String(audit.actorUid || actorUid || '').trim().slice(0, 128);

  const payload: Record<string, unknown> = {
    id: sanitizeFirestoreId(params.auditId, 'aud'),
    recordId: sanitizeFirestoreId(record.id, 'rec'),
    busId: sanitizeFirestoreId(record.busId || '', ''),
    plate: String(record.plate || '').slice(0, 20),
    date: String(record.date || '').slice(0, 10),
    action: safeAction,
    actorUid: resolvedUid,
    actorEmail: safeActorEmail,
    actorRole: safeActorRole,
    companyId: sanitizeFirestoreId(record.companyId || audit.companyId || '', ''),
    companyOwnerEmail: (record.companyOwnerEmail || audit.companyOwnerEmail || '')
      .trim()
      .toLowerCase()
      .slice(0, 120),
    allowedEmails: cleanAllowed,
    createdAtMs: nowMs,
  };

  const deviceId = String(audit.deviceId || record.deviceId || '').slice(0, 80);
  if (deviceId) payload.deviceId = deviceId;

  const scanSource = audit.scanSource || record.scanSource;
  if (scanSource && VALID_SCAN_SOURCES.has(scanSource)) {
    payload.scanSource = scanSource;
  }

  const payloadHash = normalizePayloadHash(audit.payloadHash || record.payloadHash);
  if (payloadHash) {
    payload.payloadHash = payloadHash;
  }

  if (Array.isArray(audit.changedFields) && audit.changedFields.length > 0) {
    payload.changedFields = audit.changedFields
      .map((f) => String(f || '').trim())
      .filter(Boolean)
      .slice(0, 20);
  }

  if (audit.previousStatus) {
    payload.previousStatus = String(audit.previousStatus).slice(0, 32);
  }
  if (audit.nextStatus) {
    payload.nextStatus = String(audit.nextStatus).slice(0, 32);
  }
  if (audit.previousMode && VALID_MODES.has(audit.previousMode)) {
    payload.previousMode = audit.previousMode;
  }
  if (audit.nextMode && VALID_MODES.has(audit.nextMode)) {
    payload.nextMode = audit.nextMode;
  }
  if (audit.reason) {
    payload.reason = String(audit.reason).slice(0, 240);
  }
  if (params.serverTimestampValue !== undefined) {
    payload.createdAtServer = params.serverTimestampValue;
  }

  return payload;
}

export function buildGaritaSignaturesFirestorePayload(
  signatures: GaritaSignatures,
  docId: string,
  actorUid: string,
  allowedEmails: string[],
  nowMs = Date.now(),
  serverTimestampValue?: unknown
): Record<string, unknown> {
  const cleanAllowed = normalizeAllowedEmails(allowedEmails);
  const payload: Record<string, unknown> = {
    key: sanitizeFirestoreId(docId, 'garita'),
    companyId: sanitizeFirestoreId(signatures.companyId || '', ''),
    companyOwnerEmail: (signatures.companyOwnerEmail || '').trim().toLowerCase().slice(0, 120),
    busId: sanitizeFirestoreId(signatures.busId || '', ''),
    date: String(signatures.date || '').slice(0, 10),
    tripNumber: Math.min(20, Math.max(1, Math.floor(Number(signatures.tripNumber) || 1))),
    tripLabel: (signatures.tripLabel || '').trim().slice(0, 60),
    plate: String(signatures.plate || '').slice(0, 24),
    clientCompany: String(signatures.clientCompany || '').slice(0, 140),
    route: String(signatures.route || '').slice(0, 140),
    driverName: String(signatures.driverName || '').slice(0, 80),
    garitaCheckpoint: String(signatures.garitaCheckpoint || 'Garita Principal').slice(0, 100),
    garitaControlTime: String(signatures.garitaControlTime || '').slice(0, 20),
    manualDepartureTime: String(signatures.manualDepartureTime || '').slice(0, 20),
    passengerCount: Math.min(1000, Math.max(0, Math.floor(Number(signatures.passengerCount) || 0))),
    corrected: Boolean(signatures.corrected),
    driver: signatures.driver ?? null,
    garita: signatures.garita ?? null,
    returnReceipt: signatures.returnReceipt ?? null,
    ownerUid: String(actorUid || '').trim().slice(0, 128),
    allowedEmails: cleanAllowed,
    updatedAtMs: nowMs,
  };

  if (typeof signatures.capacity === 'number' && signatures.capacity >= 1 && signatures.capacity <= 200) {
    payload.capacity = signatures.capacity;
  }
  if (typeof signatures.correctedAtMs === 'number' && signatures.correctedAtMs >= 0) {
    payload.correctedAtMs = signatures.correctedAtMs;
  }
  if (signatures.correctedByEmail) {
    payload.correctedByEmail = String(signatures.correctedByEmail)
      .trim()
      .toLowerCase()
      .slice(0, 120);
  }
  if (serverTimestampValue !== undefined) {
    payload.updatedAtServer = serverTimestampValue;
  }

  return payload;
}

export interface ReconcileRecordsInput {
  cloudRecords: DailyRecord[];
  localAll: DailyRecord[];
  prevRecords: DailyRecord[];
  recentLocalRecords: Map<string, DailyRecord>;
  deletedRecordIds: Set<string>;
  isFromCache: boolean;
  todayStr: string;
}

export interface ReconcileRecordsResult {
  mergedRecords: DailyRecord[];
  toPersistLocally: DailyRecord[];
  confirmedIdsToClearFromRecent: string[];
  conflicts: Array<{
    recordId: string;
    dni: string;
    winner: 'local' | 'cloud';
    localUpdatedAtMs: number;
    cloudUpdatedAtMs: number;
    reason: string;
  }>;
}

export function reconcileCloudAndLocalRecords(
  input: ReconcileRecordsInput
): ReconcileRecordsResult {
  const {
    cloudRecords,
    localAll,
    prevRecords,
    recentLocalRecords,
    deletedRecordIds,
    isFromCache,
    todayStr,
  } = input;

  const localById = new Map(localAll.map((r) => [r.id, r]));
  const cloudMap = new Map<string, DailyRecord>();
  const toPersistLocally: DailyRecord[] = [];
  const confirmedIdsToClearFromRecent: string[] = [];
  const conflicts: ReconcileRecordsResult['conflicts'] = [];

  for (const cr of cloudRecords) {
    if (deletedRecordIds.has(cr.id)) continue;
    const isServerConfirmed = !isFromCache && Boolean(cr.syncedToCloud);
    const lr = localById.get(cr.id);

    if (!lr) {
      cloudMap.set(cr.id, cr);
      if (cr.syncedToCloud) {
        toPersistLocally.push(cr);
      }
      continue;
    }

    const localTs = lr.updatedAtMs || 0;
    const cloudTs = cr.updatedAtMs || 0;
    const differs =
      lr.fullName !== cr.fullName ||
      lr.workerStatus !== cr.workerStatus ||
      lr.mode !== cr.mode ||
      (lr.supervisorNote || '') !== (cr.supervisorNote || '') ||
      Boolean(lr.voided) !== Boolean(cr.voided);

    if (!lr.syncedToCloud) {
      // NUNCA sobrescribir un registro local pendiente con una instantánea optimista (hasPendingWrites / fromCache)
      if (!isServerConfirmed) {
        if (cloudTs > localTs) {
          cloudMap.set(cr.id, {...cr, syncedToCloud: false});
        } else {
          cloudMap.set(cr.id, lr);
        }
        continue;
      }

      // El servidor confirmó algún estado del documento: conservar edición local si es estrictamente más reciente
      if (localTs > cloudTs) {
        cloudMap.set(cr.id, lr);
        if (differs) {
          conflicts.push({
            recordId: cr.id,
            dni: lr.dni,
            winner: 'local',
            localUpdatedAtMs: localTs,
            cloudUpdatedAtMs: cloudTs,
            reason: 'Edición local más reciente conservada frente a versión de nube',
          });
        }
      } else {
        cloudMap.set(cr.id, cr);
        toPersistLocally.push(cr);
        confirmedIdsToClearFromRecent.push(cr.id);
        if (differs) {
          conflicts.push({
            recordId: cr.id,
            dni: lr.dni,
            winner: 'cloud',
            localUpdatedAtMs: localTs,
            cloudUpdatedAtMs: cloudTs,
            reason: 'Versión en nube más reciente aplicada sobre pendiente local',
          });
        }
      }
      continue;
    }

    // lr.syncedToCloud === true
    if (isServerConfirmed) {
      cloudMap.set(cr.id, cr);
      if (differs || cloudTs !== localTs) {
        toPersistLocally.push(cr);
      }
      confirmedIdsToClearFromRecent.push(cr.id);
    } else {
      cloudMap.set(cr.id, cloudTs > localTs ? cr : lr);
      if (cr.syncedToCloud && cloudTs > localTs) {
        toPersistLocally.push(cr);
      }
    }
  }

  // Preservar registros locales que no vinieron en el snapshot (pendientes de subir, recién creados, ventana de 14 días en caché o límite)
  const historyCutoffYmd = shiftYmd(todayStr, -14);
  for (const lr of localAll) {
    if (deletedRecordIds.has(lr.id)) continue;
    const isWithinTwoWeeks = Boolean(lr.date) && lr.date >= historyCutoffYmd;
    if (
      !cloudMap.has(lr.id) &&
      (!lr.syncedToCloud ||
        recentLocalRecords.has(lr.id) ||
        (isFromCache && isWithinTwoWeeks) ||
        cloudRecords.length >= 4500)
    ) {
      cloudMap.set(lr.id, lr);
    }
  }

  const finalMap = new Map(cloudMap);
  for (const pr of prevRecords) {
    if (deletedRecordIds.has(pr.id)) continue;
    const existing = finalMap.get(pr.id);
    if (
      !existing &&
      (!pr.syncedToCloud ||
        recentLocalRecords.has(pr.id) ||
        (isFromCache && cloudRecords.length === 0))
    ) {
      finalMap.set(pr.id, pr);
    } else if (
      existing &&
      !pr.syncedToCloud &&
      ((pr.updatedAtMs || 0) > (existing.updatedAtMs || 0) || !existing.syncedToCloud)
    ) {
      finalMap.set(pr.id, pr);
    }
  }

  for (const recent of recentLocalRecords.values()) {
    if (deletedRecordIds.has(recent.id)) continue;
    if (!finalMap.has(recent.id)) {
      finalMap.set(recent.id, recent);
    }
  }

  const mergedRecords = [...finalMap.values()].sort(
    (a, b) =>
      `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`) ||
      (b.updatedAtMs || 0) - (a.updatedAtMs || 0)
  );

  return {
    mergedRecords,
    toPersistLocally,
    confirmedIdsToClearFromRecent,
    conflicts,
  };
}

export interface EnrichDailyRecordResult {
  record: DailyRecord;
  canSyncToCloud: boolean;
  missingReason?: string;
}

export function enrichDailyRecordForSync(params: {
  record: DailyRecord;
  targetBus?: BusUnit;
  effectiveCompanyId?: string | null;
  fallbackOwnerEmail?: string;
  actorEmail?: string;
  allowedBusIds?: string[];
  forceRebindDriverBus?: boolean;
  nowMs?: number;
}): EnrichDailyRecordResult {
  const {
    record,
    targetBus,
    effectiveCompanyId,
    fallbackOwnerEmail,
    actorEmail,
    allowedBusIds,
    forceRebindDriverBus,
  } = params;
  const nowMs = params.nowMs || Date.now();
  const hasRealTargetBus = Boolean(
    targetBus?.id && targetBus.id !== 'placeholder_empty' && targetBus.id !== 'bus_principal'
  );
  const cleanAllowedBusIds = (allowedBusIds || [])
    .map((id) => String(id || '').trim())
    .filter((id) => Boolean(id) && id !== '*');
  const targetBusIsAllowed =
    hasRealTargetBus &&
    (cleanAllowedBusIds.length === 0 || cleanAllowedBusIds.includes(targetBus!.id));
  const recordBusIsUnbound =
    !record.busId ||
    record.busId === 'placeholder_empty' ||
    record.busId === 'bus_principal';
  const recordBusNotInDriverGrant =
    Boolean(forceRebindDriverBus) &&
    cleanAllowedBusIds.length > 0 &&
    Boolean(record.busId) &&
    !cleanAllowedBusIds.includes(record.busId!) &&
    targetBusIsAllowed;

  const shouldRebindToTarget =
    hasRealTargetBus && (recordBusIsUnbound || recordBusNotInDriverGrant);

  const resolvedBusId = shouldRebindToTarget
    ? targetBus!.id
    : record.busId && record.busId !== 'placeholder_empty'
    ? record.busId
    : hasRealTargetBus
    ? targetBus!.id
    : record.busId || '';

  const resolvedCompanyId =
    (forceRebindDriverBus || recordBusIsUnbound
      ? targetBus?.companyId || effectiveCompanyId || record.companyId
      : record.companyId || targetBus?.companyId || effectiveCompanyId) || undefined;
  const reboundFromPlaceholder = shouldRebindToTarget;

  const enriched: DailyRecord = {
    ...record,
    busId: resolvedBusId || undefined,
    companyId: resolvedCompanyId,
    companyOwnerEmail:
      record.companyOwnerEmail ||
      targetBus?.companyOwnerEmail ||
      fallbackOwnerEmail ||
      undefined,
    driverEmail:
      record.driverEmail ||
      targetBus?.driverEmail ||
      (actorEmail ? actorEmail.toLowerCase() : undefined),
    plate:
      reboundFromPlaceholder || !record.plate || record.plate === 'SIN-BUS'
        ? targetBus?.plate || record.plate
        : record.plate,
    route:
      reboundFromPlaceholder &&
      (!record.route ||
        record.route === 'Sin bus asignado' ||
        record.route === 'Agrega un bus en Ajustes')
        ? targetBus?.route || record.route
        : record.route || targetBus?.route || '',
    driverName:
      reboundFromPlaceholder && (!record.driverName || record.driverName === 'Sin asignar')
        ? targetBus?.driverName || record.driverName
        : record.driverName || targetBus?.driverName || '',
    company: record.company || targetBus?.clientCompany || '',
    updatedAtMs:
      typeof record.updatedAtMs === 'number' && record.updatedAtMs > 0
        ? record.updatedAtMs
        : nowMs,
  };

  const validBusId = Boolean(
    enriched.busId && enriched.busId !== 'placeholder_empty' && enriched.busId !== 'bus_principal'
  );
  const validCompanyId = Boolean(enriched.companyId);
  const canSyncToCloud = validBusId && validCompanyId;

  return {
    record: enriched,
    canSyncToCloud,
    missingReason: canSyncToCloud
      ? undefined
      : 'Falta asignar empresa o bus válido antes de sincronizar.',
  };
}

export interface FormattedCloudError {
  userMessage: string;
  rawError: string;
  code?: string;
  isPermission: boolean;
  isOffline: boolean;
  isMissingContext: boolean;
}

export function formatFirestoreSyncError(err: unknown): FormattedCloudError {
  let rawCode = String((err as {code?: unknown})?.code || '').trim();
  let rawMessage = err instanceof Error ? err.message : String(err || '');

  if (rawMessage.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawMessage) as {error?: unknown; code?: unknown};
      if (typeof parsed?.error === 'string' && parsed.error.trim()) {
        rawMessage = parsed.error;
      }
      if (!rawCode && typeof parsed?.code === 'string' && parsed.code.trim()) {
        rawCode = parsed.code.trim();
      }
    } catch {
      // keep raw message
    }
  }

  const combined = `${rawCode} ${rawMessage}`.toLowerCase();
  const isPermission =
    combined.includes('permission') ||
    combined.includes('insufficient permissions') ||
    combined.includes('permission_denied');
  const isOffline =
    combined.includes('offline') ||
    combined.includes('unavailable') ||
    combined.includes('network') ||
    combined.includes('failed to fetch') ||
    combined.includes('deadline');
  const isMissingContext =
    combined.includes('companyid o busid') || combined.includes('sin companyid');

  if (isMissingContext) {
    return {
      userMessage: 'Falta asignar empresa o bus válido antes de sincronizar.',
      rawError: rawMessage,
      code: rawCode || undefined,
      isPermission: false,
      isOffline: false,
      isMissingContext: true,
    };
  }
  if (isPermission) {
    return {
      userMessage:
        'Sin permiso en la nube para este bus o empresa. Verifica tu sesión y que el bus siga asignado.',
      rawError: rawMessage,
      code: rawCode || 'permission-denied',
      isPermission: true,
      isOffline: false,
      isMissingContext: false,
    };
  }
  if (isOffline) {
    return {
      userMessage: 'Conexión inestable o sin señal; el registro sigue guardado en el celular.',
      rawError: rawMessage,
      code: rawCode || 'unavailable',
      isPermission: false,
      isOffline: true,
      isMissingContext: false,
    };
  }
  if (combined.includes('invalid-argument') || combined.includes('failed-precondition')) {
    return {
      userMessage: 'La nube rechazó el formato o condición del registro; revisa los datos e intenta de nuevo.',
      rawError: rawMessage,
      code: rawCode || undefined,
      isPermission: false,
      isOffline: false,
      isMissingContext: false,
    };
  }
  if (combined.includes('quota')) {
    return {
      userMessage: 'Cuota diaria de la nube alcanzada; los datos siguen seguros en tu celular.',
      rawError: rawMessage,
      code: rawCode || 'resource-exhausted',
      isPermission: false,
      isOffline: false,
      isMissingContext: false,
    };
  }

  const trimmed = rawMessage.replace(/\s+/g, ' ').trim();
  return {
    userMessage: trimmed ? trimmed.slice(0, 140) : 'Error al subir registro a la nube.',
    rawError: rawMessage,
    code: rawCode || undefined,
    isPermission: false,
    isOffline: false,
    isMissingContext: false,
  };
}
