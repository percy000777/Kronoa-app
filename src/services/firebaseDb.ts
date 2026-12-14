import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  AccessGrant,
  AuditLogEntry,
  BusAuditEvent,
  BusAuditTargetType,
  BusUnit,
  CompanyLicense,
  DailyRecord,
  GaritaSignatures,
  LicenseStatusInfo,
  MonthlyUsageRecord,
  PaymentMethod,
  PaymentRequest,
  PlatformSettingsConfig,
  ScanAuditEvent,
} from '../types';
import {
  getBillingState,
  getLimaEndOfDayMsFromYmd,
  getLimaYmd,
} from './billingState';
import {
  buildDailyRecordFirestorePayload,
  buildGaritaSignaturesFirestorePayload,
  buildScanAuditEventFirestorePayload,
  formatFirestoreSyncError,
  sanitizeFirestoreId,
  validateDailyRecordPayloadForRules,
} from '../utils/firestorePayloads';
import {app, auth} from './googleAuth';

export const db = getFirestore(
  app,
  (firebaseConfig as {firestoreDatabaseId?: string}).firestoreDatabaseId || '(default)'
);

export const BUS_ARCHIVE_RETENTION_DAYS = 28;
const BUS_ARCHIVE_RETENTION_MS = BUS_ARCHIVE_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const rawCode =
    typeof (error as {code?: unknown})?.code === 'string'
      ? String((error as {code?: unknown}).code)
      : undefined;
  const errInfo: FirestoreErrorInfo & {code?: string} = {
    error: error instanceof Error ? error.message : String(error),
    ...(rawCode ? {code: rawCode} : {}),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  const wrapped = new Error(JSON.stringify(errInfo)) as Error & {code?: string};
  if (rawCode) {
    wrapped.code = rawCode;
  }
  throw wrapped;
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'platform_settings', 'global'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      return false;
    }
    return true;
  }
}

export const sanitizeId = (val: string) =>
  val
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '') || `id_${Date.now()}`;

export function computeCompanyLicenseStatus(
  company: CompanyLicense | null | undefined,
  nowMs = Date.now()
): LicenseStatusInfo {
  const info = getBillingState(company, nowMs);
  return {
    active: !info.isSuspended,
    status: info.state,
    daysRemaining: info.daysOverdue > 0 ? -info.daysOverdue : info.daysUntilCutoff,
    effectiveEndsAtMs: info.effectiveEndsAtMs,
  };
}

// =========================================================================
// CONFIGURACIÓN GLOBAL DEL SERVICIO
// =========================================================================
export function subscribePlatformSettings(
  onUpdate: (settings: PlatformSettingsConfig) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'platform_settings', 'global'),
    (snap) => {
      if (!snap.exists()) {
        onUpdate({});
        return;
      }
      const d = snap.data() || {};
      onUpdate({
        alertDaysBefore: typeof d.alertDaysBefore === 'number' ? d.alertDaysBefore : 3,
        publicAppUrl: typeof d.publicAppUrl === 'string' ? d.publicAppUrl : undefined,
        providerName: typeof d.providerName === 'string' ? d.providerName : undefined,
        providerWhatsapp: typeof d.providerWhatsapp === 'string' ? d.providerWhatsapp : undefined,
        providerEmail: typeof d.providerEmail === 'string' ? d.providerEmail : undefined,
        apisPeruMonthlyLimit:
          typeof d.apisPeruMonthlyLimit === 'number' ? d.apisPeruMonthlyLimit : undefined,
        legalVersion: typeof d.legalVersion === 'string' ? d.legalVersion : '2026.1',
        legalPrivacyText:
          typeof d.legalPrivacyText === 'string' ? d.legalPrivacyText : undefined,
        legalTermsText:
          typeof d.legalTermsText === 'string' ? d.legalTermsText : undefined,
        updatedByEmail: typeof d.updatedByEmail === 'string' ? d.updatedByEmail : undefined,
        updatedAtMs: typeof d.updatedAtMs === 'number' ? d.updatedAtMs : undefined,
      });
    },
    () => onUpdate({})
  );
}

export async function savePlatformSettings(
  patch: PlatformSettingsConfig,
  updatedByEmail: string
): Promise<void> {
  try {
    const nowMs = Date.now();
    await setDoc(
      doc(db, 'platform_settings', 'global'),
      {
        ...(typeof patch.alertDaysBefore === 'number'
          ? {alertDaysBefore: Math.min(15, Math.max(1, Math.floor(patch.alertDaysBefore)))}
          : {}),
        ...(typeof patch.publicAppUrl === 'string'
          ? {publicAppUrl: patch.publicAppUrl.trim()}
          : {}),
        ...(typeof patch.providerName === 'string'
          ? {providerName: patch.providerName.trim()}
          : {}),
        ...(typeof patch.providerWhatsapp === 'string'
          ? {providerWhatsapp: patch.providerWhatsapp.replace(/\D/g, '')}
          : {}),
        ...(typeof patch.providerEmail === 'string'
          ? {providerEmail: patch.providerEmail.trim().toLowerCase()}
          : {}),
        ...(typeof patch.apisPeruMonthlyLimit === 'number'
          ? {apisPeruMonthlyLimit: patch.apisPeruMonthlyLimit}
          : {}),
        ...(typeof patch.legalVersion === 'string'
          ? {legalVersion: patch.legalVersion.trim()}
          : {}),
        ...(typeof patch.legalPrivacyText === 'string'
          ? {legalPrivacyText: patch.legalPrivacyText.trim().slice(0, 15000)}
          : {}),
        ...(typeof patch.legalTermsText === 'string'
          ? {legalTermsText: patch.legalTermsText.trim().slice(0, 15000)}
          : {}),
        updatedByEmail: updatedByEmail.toLowerCase(),
        updatedAtMs: nowMs,
      },
      {merge: true}
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'platform_settings/global');
  }
}

// =========================================================================
// EMPRESAS (CLIENTES AISLADOS POR companyId)
// =========================================================================
export function mapCompanyDoc(id: string, d: Record<string, unknown>): CompanyLicense {
  const subscriptionEndsAtMs = Number(d.subscriptionEndsAtMs || 0);
  const fechaVencimiento =
    typeof d.fechaVencimiento === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.fechaVencimiento)
      ? d.fechaVencimiento
      : subscriptionEndsAtMs > 0
      ? getLimaYmd(subscriptionEndsAtMs)
      : getLimaYmd(Date.now());
  const rawMaxChoferes = Number(d.maxChoferesPorBus ?? 3);

  return {
    id,
    companyName: String(d.companyName || ''),
    ruc: typeof d.ruc === 'string' ? d.ruc : undefined,
    ownerUid: typeof d.ownerUid === 'string' ? d.ownerUid : undefined,
    ownerEmail: String(d.ownerEmail || '').toLowerCase(),
    ownerName: String(d.ownerName || d.companyName || ''),
    ownerPhone: typeof d.ownerPhone === 'string' ? d.ownerPhone : undefined,
    tarifaMensualPen: Number(d.tarifaMensualPen || 0),
    fechaVencimiento,
    subscriptionEndsAtMs:
      subscriptionEndsAtMs > 0
        ? subscriptionEndsAtMs
        : getLimaEndOfDayMsFromYmd(fechaVencimiento),
    busesAlFijarTarifa: Number(d.busesAlFijarTarifa || 0),
    picoBusesCiclo: Number(d.picoBusesCiclo || 0),
    maxChoferesPorBus: Math.min(5, Math.max(1, Number.isFinite(rawMaxChoferes) ? rawMaxChoferes : 3)),
    manualSuspended: Boolean(d.manualSuspended),
    suspensionReason: typeof d.suspensionReason === 'string' ? d.suspensionReason : undefined,
    internalNote: typeof d.internalNote === 'string' ? d.internalNote : undefined,
    mustChangePassword: Boolean(d.mustChangePassword),
    lastActivatedAtMs: typeof d.lastActivatedAtMs === 'number' ? d.lastActivatedAtMs : undefined,
    garitaAlertHour: typeof d.garitaAlertHour === 'string' ? d.garitaAlertHour : undefined,
    legalAcceptedAtMs: typeof d.legalAcceptedAtMs === 'number' ? d.legalAcceptedAtMs : undefined,
    legalAcceptedVersion:
      typeof d.legalAcceptedVersion === 'string' ? d.legalAcceptedVersion : undefined,
    memberEmails: Array.isArray(d.memberEmails) ? (d.memberEmails as string[]) : [],
    createdByEmail: String(d.createdByEmail || '').toLowerCase(),
    createdAtMs: typeof d.createdAtMs === 'number' ? d.createdAtMs : undefined,
    updatedAtMs: typeof d.updatedAtMs === 'number' ? d.updatedAtMs : undefined,
  };
}

export function subscribeCompanies(
  options: {isCreator: boolean; companyId?: string | null; userEmail?: string},
  onUpdate: (companies: CompanyLicense[]) => void
): Unsubscribe {
  if (options.isCreator) {
    return onSnapshot(
      collection(db, 'companies'),
      (snap) => {
        const list = snap.docs
          .map((d) => mapCompanyDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => a.companyName.localeCompare(b.companyName));
        onUpdate(list);
      },
      () => onUpdate([])
    );
  }

  if (options.companyId) {
    return onSnapshot(
      doc(db, 'companies', options.companyId),
      (snap) => {
        if (!snap.exists()) {
          onUpdate([]);
          return;
        }
        onUpdate([mapCompanyDoc(snap.id, snap.data() as Record<string, unknown>)]);
      },
      () => onUpdate([])
    );
  }

  if (!options.userEmail) {
    onUpdate([]);
    return () => {};
  }

  const q = query(
    collection(db, 'companies'),
    where('memberEmails', 'array-contains', options.userEmail.toLowerCase())
  );
  return onSnapshot(
    q,
    (snap) => {
      onUpdate(snap.docs.map((d) => mapCompanyDoc(d.id, d.data() as Record<string, unknown>)));
    },
    () => onUpdate([])
  );
}

export async function updateCompanyOwnerProfile(
  companyId: string,
  patch: {
    companyName?: string;
    ruc?: string;
    ownerPhone?: string;
    maxChoferesPorBus?: number;
    garitaAlertHour?: string;
    legalAcceptedAtMs?: number;
    legalAcceptedVersion?: string;
  }
): Promise<void> {
  const cleanPatch: Record<string, unknown> = {updatedAtMs: Date.now()};
  if (typeof patch.companyName === 'string' && patch.companyName.trim()) {
    cleanPatch.companyName = patch.companyName.trim().slice(0, 120);
  }
  if (typeof patch.ruc === 'string') {
    cleanPatch.ruc = patch.ruc.replace(/\D/g, '').slice(0, 11);
  }
  if (typeof patch.ownerPhone === 'string') {
    cleanPatch.ownerPhone = patch.ownerPhone.replace(/[^\d+]/g, '').slice(0, 20);
  }
  if (typeof patch.maxChoferesPorBus === 'number') {
    cleanPatch.maxChoferesPorBus = Math.min(5, Math.max(1, Math.floor(patch.maxChoferesPorBus)));
  }
  if (typeof patch.garitaAlertHour === 'string') {
    cleanPatch.garitaAlertHour = patch.garitaAlertHour;
  }
  if (typeof patch.legalAcceptedAtMs === 'number') {
    cleanPatch.legalAcceptedAtMs = patch.legalAcceptedAtMs;
  }
  if (typeof patch.legalAcceptedVersion === 'string') {
    cleanPatch.legalAcceptedVersion = patch.legalAcceptedVersion;
  }

  await setDoc(doc(db, 'companies', companyId), cleanPatch, {merge: true});
}

export async function acceptCompanyLegalTerms(params: {
  companyId: string;
  version: string;
  actorUid: string;
  actorEmail: string;
}): Promise<number> {
  const acceptedAtMs = Date.now();
  const cleanVersion = params.version.trim().slice(0, 40) || '2026.1';
  await setDoc(
    doc(db, 'companies', params.companyId),
    {
      legalAcceptedAtMs: acceptedAtMs,
      legalAcceptedVersion: cleanVersion,
      updatedAtMs: acceptedAtMs,
    },
    {merge: true}
  );
  await logAuditAction({
    quien: params.actorEmail,
    actorUid: params.actorUid,
    actorRole: 'empresa',
    companyId: params.companyId,
    accion: 'ACEPTACION_LEGAL_29733',
    objetivo: params.companyId,
    detalle: `Política de Privacidad y Términos versión ${cleanVersion} aceptados.`,
  });
  return acceptedAtMs;
}

export async function submitCompanyDataDeletionRequest(params: {
  companyId: string;
  companyName: string;
  actorUid: string;
  actorEmail: string;
  motivo: string;
}): Promise<void> {
  const cleanReason = params.motivo.trim().slice(0, 180) || 'Solicitud de baja definitiva y eliminación de datos.';
  await logAuditAction({
    quien: params.actorEmail,
    actorUid: params.actorUid,
    actorRole: 'empresa',
    companyId: params.companyId,
    accion: 'SOLICITUD_ELIMINACION_DATOS',
    objetivo: params.companyId,
    detalle: `Solicitud de eliminación ARCO/baja de ${params.companyName}: ${cleanReason}`,
  });
}

export async function updateCompanyBillingByCreator(
  companyId: string,
  patch: {
    tarifaMensualPen?: number;
    fechaVencimiento?: string;
    busesAlFijarTarifa?: number;
    internalNote?: string;
  },
  creatorEmail: string
): Promise<void> {
  const cleanPatch: Record<string, unknown> = {updatedAtMs: Date.now()};
  const detailParts: string[] = [];

  if (typeof patch.tarifaMensualPen === 'number' && Number.isFinite(patch.tarifaMensualPen)) {
    const val = Math.max(0, Math.round(patch.tarifaMensualPen * 100) / 100);
    cleanPatch.tarifaMensualPen = val;
    detailParts.push(`Tarifa S/ ${val}`);
  }
  if (typeof patch.fechaVencimiento === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(patch.fechaVencimiento)) {
    cleanPatch.fechaVencimiento = patch.fechaVencimiento;
    cleanPatch.subscriptionEndsAtMs = getLimaEndOfDayMsFromYmd(patch.fechaVencimiento);
    detailParts.push(`Vencimiento ${patch.fechaVencimiento}`);
  }
  if (typeof patch.busesAlFijarTarifa === 'number') {
    cleanPatch.busesAlFijarTarifa = Math.max(0, Math.floor(patch.busesAlFijarTarifa));
  }
  if (typeof patch.internalNote === 'string') {
    cleanPatch.internalNote = patch.internalNote.trim().slice(0, 500);
    detailParts.push('Nota interna actualizada');
  }

  await setDoc(doc(db, 'companies', companyId), cleanPatch, {merge: true});
  await logAuditAction({
    quien: creatorEmail,
    actorUid: auth.currentUser?.uid,
    actorRole: 'creador',
    companyId,
    accion: 'EMPRESA_TARIFA_ACTUALIZADA',
    objetivo: companyId,
    detalle: detailParts.join(' · ') || 'Ajuste de ficha comercial.',
  });
}

// =========================================================================
// ACCESS GRANTS (KEYED BY UID)
// =========================================================================
function mapAccessGrantDoc(id: string, d: Record<string, unknown>): AccessGrant {
  return {
    id,
    uid: typeof d.uid === 'string' ? d.uid : id,
    username: typeof d.username === 'string' ? d.username : undefined,
    email: String(d.email || '').toLowerCase(),
    displayName: String(d.displayName || ''),
    role: (d.role as AccessGrant['role']) || 'chofer',
    active: d.active !== false,
    status: (d.status as AccessGrant['status']) || (d.active === false ? 'DISABLED' : 'ACTIVE'),
    allowedBusIds: Array.isArray(d.allowedBusIds) ? (d.allowedBusIds as string[]) : [],
    companyId: typeof d.companyId === 'string' ? d.companyId : undefined,
    companyOwnerEmail:
      typeof d.companyOwnerEmail === 'string' ? d.companyOwnerEmail.toLowerCase() : undefined,
    mustChangePassword: Boolean(d.mustChangePassword),
    archivedAtMs: typeof d.archivedAtMs === 'number' ? d.archivedAtMs : undefined,
    lastAccessAtMs: typeof d.lastAccessAtMs === 'number' ? d.lastAccessAtMs : undefined,
    canScan: d.canScan !== false,
    canViewControl: d.canViewControl !== false,
    canExportGarita: d.canExportGarita !== false,
    canSendWhatsapp: Boolean(d.canSendWhatsapp),
    canEditRoster: Boolean(d.canEditRoster),
    canManageBuses: Boolean(d.canManageBuses),
    ownerUid: String(d.ownerUid || ''),
  };
}

export function subscribeAllAccessGrants(
  options: {isCreator: boolean; companyId?: string | null},
  onUpdate: (grants: AccessGrant[]) => void
): Unsubscribe {
  if (!options.isCreator && !options.companyId) {
    onUpdate([]);
    return () => {};
  }

  const q = options.isCreator
    ? collection(db, 'access_grants')
    : query(collection(db, 'access_grants'), where('companyId', '==', options.companyId));

  return onSnapshot(
    q,
    (snap) => {
      const grants = snap.docs
        .map((d) => mapAccessGrantDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => a.displayName.localeCompare(b.displayName));
      onUpdate(grants);
    },
    () => onUpdate([])
  );
}

export function subscribeMyAccessGrant(
  uid: string,
  onUpdate: (grant: AccessGrant | null) => void
): Unsubscribe {
  if (!uid) {
    onUpdate(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'access_grants', uid),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate(mapAccessGrantDoc(snap.id, snap.data() as Record<string, unknown>));
    },
    () => onUpdate(null)
  );
}

// =========================================================================
// BUSES + ARCHIVADO / RESTAURACIÓN
// =========================================================================
export const BUS_DRIVER_EDITABLE_FIELDS = new Set<keyof BusUnit>([
  'garitaCheckpoint',
  'garitaDepartureTime',
  'garitaManualDepartureTime',
  'garitaNotes',
  'route',
  'shift',
]);

export async function recordBusAuditEvent(event: Omit<BusAuditEvent, 'id' | 'createdAtMs'>) {
  if (!event.companyId || !event.busId || event.busId === 'placeholder_empty') {
    return;
  }
  const id = sanitizeFirestoreId(
    `baud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    'baud'
  );
  const rawActorEmail = (event.actorEmail || auth.currentUser?.email || 'usuario@kronos')
    .trim()
    .toLowerCase()
    .slice(0, 120);
  const safeActorEmail = rawActorEmail.length >= 3 ? rawActorEmail : 'usuario@kronos';
  const changedFields =
    Array.isArray(event.changedFields) && event.changedFields.length > 0
      ? event.changedFields.map((f) => String(f || '').trim()).filter(Boolean).slice(0, 25)
      : ['unidad'];
  if (changedFields.length === 0) changedFields.push('unidad');

  try {
    await setDoc(doc(db, 'bus_audit_events', id), {
      id,
      busId: sanitizeFirestoreId(event.busId, 'bus'),
      targetType: event.targetType,
      targetId: sanitizeFirestoreId(event.targetId || event.busId, 'tgt'),
      action: event.action,
      changedFields,
      summary: String(event.summary || '').slice(0, 240),
      actorUid: String(event.actorUid || auth.currentUser?.uid || '').slice(0, 128),
      actorEmail: safeActorEmail,
      actorRole: String(event.actorRole || 'empresa').slice(0, 40) || 'empresa',
      companyId: sanitizeFirestoreId(event.companyId, 'cmp'),
      companyOwnerEmail: (event.companyOwnerEmail || '').trim().toLowerCase().slice(0, 120),
      allowedEmails: Array.from(
        new Set(
          [
            safeActorEmail,
            ...(event.companyOwnerEmail ? [event.companyOwnerEmail.toLowerCase()] : []),
            ...(event.allowedEmails || []).map((e) => e.toLowerCase()),
          ]
            .filter(Boolean)
            .map((e) => e.slice(0, 120))
        )
      ).slice(0, 50),
      createdAtMs: Date.now(),
      createdAtServer: serverTimestamp(),
    });
  } catch {
    // non-fatal
  }
}

export async function syncBusToFirestore(
  bus: BusUnit,
  ownerUid: string,
  grants: AccessGrant[],
  options?: {
    actorEmail?: string;
    actorRole?: string;
    companyId?: string;
    companyOwnerEmail?: string;
    changedFields?: string[];
    action?: 'CREATED' | 'EDITED';
    onlyDriverEditableFields?: boolean;
  }
): Promise<void> {
  try {
    const ref = doc(db, 'buses', bus.id);
    const cleanActorEmail = (options?.actorEmail || '').toLowerCase();
    const companyId = bus.companyId || options?.companyId || '';
    const companyOwnerEmail = (
      bus.companyOwnerEmail ||
      options?.companyOwnerEmail ||
      ''
    ).toLowerCase();

    if (options?.onlyDriverEditableFields) {
      await setDoc(
        ref,
        {
          garitaCheckpoint: bus.garitaCheckpoint || 'Garita Principal',
          garitaDepartureTime: bus.garitaDepartureTime || '',
          garitaManualDepartureTime: bus.garitaManualDepartureTime || '',
          garitaNotes: bus.garitaNotes || '',
          route: bus.route,
          shift: bus.shift,
          updatedAtMs: Date.now(),
          updatedAtServer: serverTimestamp(),
        },
        {merge: true}
      );
      if (options.changedFields && options.changedFields.length > 0) {
        await recordBusAuditEvent({
          busId: bus.id,
          targetType: 'bus' as BusAuditTargetType,
          targetId: bus.id,
          action: 'EDITED',
          changedFields: options.changedFields,
          summary: `Chofer editó ${options.changedFields.join(', ')} en bus ${bus.plate}`,
          actorUid: ownerUid,
          actorEmail: cleanActorEmail || bus.driverEmail || '',
          actorRole: options.actorRole || 'chofer',
          companyId,
          companyOwnerEmail,
        });
      }
      return;
    }

    const busGrantEmails = grants
      .filter(
        (g) =>
          g.active &&
          g.email &&
          (!companyId || !g.companyId || g.companyId === companyId) &&
          (g.role === 'duena' ||
            g.allowedBusIds.includes('*') ||
            g.allowedBusIds.includes(bus.id))
      )
      .map((g) => g.email.toLowerCase());

    const allowedEmails = Array.from(
      new Set(
        [
          companyOwnerEmail,
          bus.driverEmail?.toLowerCase(),
          cleanActorEmail,
          ...busGrantEmails,
        ].filter(Boolean) as string[]
      )
    );

    const payload: Record<string, unknown> = {
      id: bus.id,
      plate: bus.plate,
      driverName: bus.driverName || '',
      driverDni: bus.driverDni || '',
      driverLicense: bus.driverLicense || '',
      driverEmail: bus.driverEmail?.toLowerCase() || '',
      creatorEmail: bus.creatorEmail?.toLowerCase() || cleanActorEmail,
      companyId,
      companyOwnerEmail,
      route: bus.route,
      capacity: typeof bus.capacity === 'number' ? bus.capacity : 48,
      clientCompany: bus.clientCompany,
      companyRuc: bus.companyRuc || '',
      serviceCompany: bus.serviceCompany || '',
      serviceRuc: bus.serviceRuc || '',
      vehicleType: bus.vehicleType || 'Bus',
      garitaCheckpoint: bus.garitaCheckpoint || 'Garita Principal',
      garitaDepartureTime: bus.garitaDepartureTime || '',
      garitaManualDepartureTime: bus.garitaManualDepartureTime || '',
      garitaNotes: bus.garitaNotes || '',
      shift: bus.shift,
      spreadsheetId: bus.spreadsheetId || '',
      spreadsheetTitle: bus.spreadsheetTitle || '',
      archived: Boolean(bus.archived),
      ...(bus.archivedAtMs ? {archivedAtMs: bus.archivedAtMs} : {}),
      ...(bus.archivedByUid ? {archivedByUid: bus.archivedByUid} : {}),
      ...(bus.purgeAtMs ? {purgeAtMs: bus.purgeAtMs} : {}),
      createdAt: bus.createdAt,
      ownerUid: bus.ownerUid || ownerUid,
      allowedEmails,
      updatedAtMs: Date.now(),
      updatedAtServer: serverTimestamp(),
    };

    await setDoc(ref, payload, {merge: true});

    if (companyId && !bus.archived && options?.action === 'CREATED') {
      try {
        const activeSnap = await getDocs(
          query(collection(db, 'buses'), where('companyId', '==', companyId))
        );
        const activeCount = activeSnap.docs.filter((d) => d.data()?.archived !== true).length;
        const compSnap = await getDoc(doc(db, 'companies', companyId));
        if (compSnap.exists()) {
          const prevPeak = Number(compSnap.data()?.picoBusesCiclo || 0);
          if (activeCount > prevPeak) {
            await setDoc(
              doc(db, 'companies', companyId),
              {picoBusesCiclo: activeCount, updatedAtMs: Date.now()},
              {merge: true}
            );
          }
        }
      } catch {
        // non-fatal peak update
      }
    }

    if (options?.action) {
      await recordBusAuditEvent({
        busId: bus.id,
        targetType: 'bus',
        targetId: bus.id,
        action: options.action,
        changedFields: options.changedFields || ['unidad'],
        summary: `${options.action === 'CREATED' ? 'Bus creado' : 'Bus actualizado'}: ${bus.plate}`,
        actorUid: ownerUid,
        actorEmail: cleanActorEmail || companyOwnerEmail,
        actorRole: options.actorRole || 'empresa',
        companyId,
        companyOwnerEmail,
        allowedEmails,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `buses/${bus.id}`);
  }
}

export async function archiveBusInFirestore(
  bus: BusUnit,
  actorUid: string,
  actorEmail: string
): Promise<void> {
  const nowMs = Date.now();
  const purgeAtMs = nowMs + BUS_ARCHIVE_RETENTION_MS;
  await setDoc(
    doc(db, 'buses', bus.id),
    {
      archived: true,
      archivedAtMs: nowMs,
      archivedByUid: actorUid,
      purgeAtMs,
      updatedAtMs: nowMs,
    },
    {merge: true}
  );
  await logAuditAction({
    quien: actorEmail.toLowerCase(),
    actorUid,
    actorRole: 'empresa',
    companyId: bus.companyId,
    accion: 'BUS_ARCHIVADO',
    objetivo: bus.id,
    detalle: `Unidad ${bus.plate} archivada (recuperable por ${BUS_ARCHIVE_RETENTION_DAYS} días).`,
  });
}

export async function restoreBusInFirestore(
  bus: BusUnit,
  actorUid: string,
  actorEmail: string
): Promise<void> {
  const nowMs = Date.now();
  await setDoc(
    doc(db, 'buses', bus.id),
    {
      archived: false,
      archivedAtMs: null,
      archivedByUid: null,
      purgeAtMs: null,
      updatedAtMs: nowMs,
    },
    {merge: true}
  );
  if (bus.companyId) {
    try {
      const activeSnap = await getDocs(
        query(collection(db, 'buses'), where('companyId', '==', bus.companyId))
      );
      const activeCount = activeSnap.docs.filter((d) => d.data()?.archived !== true).length;
      const compSnap = await getDoc(doc(db, 'companies', bus.companyId));
      if (compSnap.exists()) {
        const prevPeak = Number(compSnap.data()?.picoBusesCiclo || 0);
        if (activeCount > prevPeak) {
          await setDoc(
            doc(db, 'companies', bus.companyId),
            {picoBusesCiclo: activeCount, updatedAtMs: nowMs},
            {merge: true}
          );
        }
      }
    } catch {
      // non-fatal peak update
    }
  }
  await logAuditAction({
    quien: actorEmail.toLowerCase(),
    actorUid,
    actorRole: 'empresa',
    companyId: bus.companyId,
    accion: 'BUS_RESTAURADO',
    objetivo: bus.id,
    detalle: `Unidad ${bus.plate} restaurada al servicio activo.`,
  });
}

export async function syncAllBusesToFirestore(
  buses: BusUnit[],
  ownerUid: string,
  grants: AccessGrant[]
): Promise<void> {
  for (const bus of buses) {
    if (bus.id === 'placeholder_empty') continue;
    await syncBusToFirestore(bus, ownerUid, grants);
  }
}

export async function deleteBusFromFirestore(busId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'buses', busId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `buses/${busId}`);
  }
}

function mapBusDocData(docId: string, d: Record<string, unknown>): BusUnit {
  const allowedEmails = Array.isArray(d.allowedEmails)
    ? d.allowedEmails.map((e) => String(e || '').trim().toLowerCase()).filter(Boolean)
    : undefined;
  return {
    id: String(d.id || docId),
    plate: String(d.plate || ''),
    driverName: String(d.driverName || ''),
    driverDni: d.driverDni ? String(d.driverDni) : undefined,
    driverLicense: d.driverLicense ? String(d.driverLicense) : undefined,
    driverEmail: d.driverEmail ? String(d.driverEmail) : undefined,
    ...(allowedEmails && allowedEmails.length > 0 ? {allowedEmails} : {}),
    creatorEmail: d.creatorEmail ? String(d.creatorEmail) : undefined,
    companyId: d.companyId ? String(d.companyId) : undefined,
    companyOwnerEmail: d.companyOwnerEmail ? String(d.companyOwnerEmail) : undefined,
    ownerUid: d.ownerUid ? String(d.ownerUid) : undefined,
    route: String(d.route || ''),
    capacity: typeof d.capacity === 'number' ? d.capacity : undefined,
    clientCompany: String(d.clientCompany || ''),
    companyRuc: d.companyRuc ? String(d.companyRuc) : undefined,
    serviceCompany: d.serviceCompany ? String(d.serviceCompany) : undefined,
    serviceRuc: d.serviceRuc ? String(d.serviceRuc) : undefined,
    vehicleType: d.vehicleType ? String(d.vehicleType) : undefined,
    garitaCheckpoint: d.garitaCheckpoint ? String(d.garitaCheckpoint) : undefined,
    garitaDepartureTime: d.garitaDepartureTime ? String(d.garitaDepartureTime) : undefined,
    garitaManualDepartureTime: d.garitaManualDepartureTime
      ? String(d.garitaManualDepartureTime)
      : undefined,
    garitaNotes: d.garitaNotes ? String(d.garitaNotes) : undefined,
    shift: (d.shift as BusUnit['shift']) || 'MAÑANA',
    spreadsheetId: String(d.spreadsheetId || ''),
    spreadsheetTitle: String(d.spreadsheetTitle || ''),
    archived: Boolean(d.archived),
    archivedAtMs: typeof d.archivedAtMs === 'number' ? d.archivedAtMs : undefined,
    archivedByUid: typeof d.archivedByUid === 'string' ? d.archivedByUid : undefined,
    purgeAtMs: typeof d.purgeAtMs === 'number' ? d.purgeAtMs : undefined,
    createdAt: String(d.createdAt || new Date().toISOString()),
    updatedAtMs: typeof d.updatedAtMs === 'number' ? d.updatedAtMs : undefined,
  };
}

export function subscribeSharedBuses(
  options: {
    userEmail: string;
    isCreator?: boolean;
    isChofer?: boolean;
    allowedBusIds?: string[];
    companyId?: string | null;
  },
  onUpdate: (buses: BusUnit[], meta?: {authoritative?: boolean}) => void
): Unsubscribe {
  if (options.isChofer) {
    const busIds = Array.from(
      new Set((options.allowedBusIds || []).map((id) => id.trim()).filter((id) => id && id !== '*'))
    );
    if (busIds.length === 0) {
      const hasWildcard = (options.allowedBusIds || []).some((id) => id.trim() === '*');
      onUpdate([], {authoritative: !hasWildcard});
      return () => {};
    }
    const busMap = new Map<string, BusUnit>();
    const unsubs = busIds.map((busId) =>
      onSnapshot(
        doc(db, 'buses', busId),
        (docSnap) => {
          if (!docSnap.exists()) {
            busMap.delete(busId);
            onUpdate(Array.from(busMap.values()), {
              authoritative: !docSnap.metadata.fromCache,
            });
            return;
          }
          const mapped = mapBusDocData(docSnap.id, docSnap.data() as Record<string, unknown>);
          if (mapped.archived) {
            busMap.delete(busId);
            onUpdate(Array.from(busMap.values()), {
              authoritative: !docSnap.metadata.fromCache,
            });
            return;
          }
          busMap.set(busId, mapped);
          onUpdate(Array.from(busMap.values()), {authoritative: true});
        },
        (err) => {
          console.warn('Error escuchando bus asignado:', busId, err.message);
        }
      )
    );
    return () => {
      for (const u of unsubs) u();
    };
  }

  if (!options.isCreator && !options.companyId) {
    return () => {};
  }

  const q = options.isCreator
    ? query(collection(db, 'buses'))
    : query(collection(db, 'buses'), where('companyId', '==', options.companyId));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: BusUnit[] = snapshot.docs.map((docSnap) =>
        mapBusDocData(docSnap.id, docSnap.data() as Record<string, unknown>)
      );
      onUpdate(list, {authoritative: !snapshot.metadata.fromCache});
    },
    (error) => {
      console.warn('Error escuchando buses en Firestore:', error.message);
    }
  );
}

// =========================================================================
// REGISTROS DIARIOS + AUDITORÍA DE ESCANEO
// =========================================================================
export function buildRecordAllowedEmails(
  record: DailyRecord,
  bus: BusUnit | undefined,
  grants: AccessGrant[],
  actorEmail?: string | null,
  _extraAdminEmails?: string[],
  fallbackOwnerEmail?: string
): string[] {
  const companyId = record.companyId || bus?.companyId;
  const companyOwnerEmail = (
    record.companyOwnerEmail ||
    bus?.companyOwnerEmail ||
    fallbackOwnerEmail ||
    ''
  ).toLowerCase();

  const matchingGrants = grants
    .filter((g) => {
      if (!g.active || !g.email) return false;
      if (companyId && g.companyId && g.companyId !== companyId) return false;
      if (g.role === 'duena' || g.allowedBusIds.includes('*')) return true;
      if (record.busId && g.allowedBusIds.includes(record.busId)) return true;
      return false;
    })
    .map((g) => g.email.toLowerCase());

  return Array.from(
    new Set(
      [
        companyOwnerEmail,
        actorEmail?.toLowerCase(),
        record.driverEmail?.toLowerCase(),
        bus?.driverEmail?.toLowerCase(),
        ...matchingGrants,
      ].filter(Boolean) as string[]
    )
  );
}

export async function pushDailyRecordToFirestore(
  record: DailyRecord,
  actorUid: string,
  allowedEmails: string[],
  options?: {
    createOnly?: boolean;
    audit?: Omit<
      ScanAuditEvent,
      'id' | 'recordId' | 'busId' | 'plate' | 'date' | 'dni' | 'createdAtMs'
    > & {eventId?: string};
  }
): Promise<void> {
  if (!record.companyId || !record.busId || record.busId === 'placeholder_empty') {
    throw new Error('Registro sin companyId o busId válido para sincronizar en Firestore.');
  }
  const safeRecordId = sanitizeFirestoreId(record.id, 'rec');
  const nowMs = Date.now();
  const normalizedRecord: DailyRecord =
    safeRecordId === record.id ? record : {...record, id: safeRecordId};

  try {
    const recRef = doc(db, 'daily_records', safeRecordId);
    const payload = buildDailyRecordFirestorePayload(
      normalizedRecord,
      actorUid,
      allowedEmails,
      nowMs,
      serverTimestamp()
    );

    if (options?.createOnly) {
      await runTransaction(db, async (tx) => {
        const existing = await tx.get(recRef);
        if (!existing.exists()) {
          tx.set(recRef, payload);
        } else {
          const existingUpdated = Number(existing.data()?.updatedAtMs || 0);
          if (Number(payload.updatedAtMs) > existingUpdated) {
            tx.set(recRef, payload);
          }
        }
      });
    } else {
      await setDoc(recRef, payload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `daily_records/${safeRecordId}`);
  }

  // Auditoría se escribe aparte y nunca bloquea ni rechaza el registro operacional del pasajero
  if (options?.audit) {
    const auditId = sanitizeFirestoreId(
      options.audit.eventId ||
        `aud_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      'aud'
    );
    const auditRef = doc(db, 'scan_audit_events', auditId);
    const auditPayload = buildScanAuditEventFirestorePayload({
      record: normalizedRecord,
      audit: options.audit,
      auditId,
      actorUid,
      fallbackActorEmail: auth.currentUser?.email || normalizedRecord.driverEmail || 'local@kronos',
      allowedEmails,
      nowMs,
      serverTimestampValue: serverTimestamp(),
    });
    await setDoc(auditRef, auditPayload).catch(() => {});
  }
}

export async function deleteDailyRecordFromFirestore(recordId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'daily_records', recordId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `daily_records/${recordId}`);
  }
}

export interface DailyRecordPermissionDiagnostic {
  reason: string;
  errorCode?: string;
  tokenRole?: string | null;
  tokenCompanyId?: string | null;
  serverAllowedBusIds?: string[];
  serverActiveBus?: BusUnit | null;
  companySuspended?: boolean;
  busArchived?: boolean;
  rulesMismatchSuspected?: boolean;
  existingServerRecordMismatch?: {
    companyId?: string;
    busId?: string;
    plate?: string;
  };
}

export async function fetchServerBusById(busId: string): Promise<BusUnit | null> {
  if (!busId || busId === 'placeholder_empty' || busId === 'bus_principal') return null;
  try {
    const snap = await getDocFromServer(doc(db, 'buses', busId));
    if (!snap.exists()) return null;
    return mapBusDocData(snap.id, snap.data() as Record<string, unknown>);
  } catch {
    return null;
  }
}

export async function diagnoseDailyRecordSyncPermission(params: {
  record: DailyRecord;
  fallbackCompanyId?: string | null;
  pushError?: unknown;
}): Promise<DailyRecordPermissionDiagnostic> {
  const pushErrorCode = params.pushError
    ? formatFirestoreSyncError(params.pushError).code
    : undefined;
  const currentUser = auth.currentUser;
  if (!currentUser) {
    return {
      reason: 'No hay sesión activa en Firebase; inicia sesión nuevamente.',
      errorCode: pushErrorCode,
    };
  }

  let tokenRole: string | null = null;
  let tokenCompanyId: string | null = null;
  try {
    const tokenRes = await currentUser.getIdTokenResult(true);
    tokenRole = typeof tokenRes.claims?.role === 'string' ? tokenRes.claims.role : null;
    tokenCompanyId =
      typeof tokenRes.claims?.companyId === 'string' && tokenRes.claims.companyId.trim()
        ? tokenRes.claims.companyId.trim()
        : null;
  } catch {
    // ignore token refresh errors offline
  }

  if (!tokenRole || (tokenRole !== 'creador' && !tokenCompanyId)) {
    return {
      reason:
        'Tu sesión no tiene permisos de empresa activos en el token. Toca Salir e ingresa nuevamente.',
      errorCode: pushErrorCode,
      tokenRole,
      tokenCompanyId,
    };
  }

  const effectiveCompId = tokenCompanyId || params.record.companyId || params.fallbackCompanyId || '';
  if (params.record.companyId && tokenCompanyId && params.record.companyId !== tokenCompanyId) {
    return {
      reason: `El registro tenía otra empresa (${params.record.companyId}) distinta a tu sesión (${tokenCompanyId}).`,
      errorCode: pushErrorCode,
      tokenRole,
      tokenCompanyId,
    };
  }

  const safeRecordId = sanitizeFirestoreId(params.record.id, 'rec');
  const candidatePayload = buildDailyRecordFirestorePayload(
    {
      ...params.record,
      id: safeRecordId,
      companyId: effectiveCompId || params.record.companyId,
    },
    currentUser.uid,
    currentUser.email ? [currentUser.email] : []
  );
  const schemaCheck = validateDailyRecordPayloadForRules(safeRecordId, candidatePayload);
  if (!schemaCheck.valid) {
    return {
      reason: `El registro tiene datos fuera de formato (${schemaCheck.issues.join(', ')}).`,
      errorCode: pushErrorCode,
      tokenRole,
      tokenCompanyId,
    };
  }

  let grantVerified = false;
  let companyVerified = false;
  let busVerified = false;
  let serverAllowedBusIds: string[] = [];
  let serverActiveBus: BusUnit | null = null;
  try {
    const grantSnap = await getDocFromServer(doc(db, 'access_grants', currentUser.uid));
    if (!grantSnap.exists()) {
      return {
        reason: 'Tu cuenta no tiene ficha de acceso en la nube; pide a tu Empresa que la verifique.',
        errorCode: pushErrorCode,
        tokenRole,
        tokenCompanyId,
      };
    }
    const g = grantSnap.data() || {};
    if (g.active !== true || g.status === 'DISABLED' || g.status === 'BAJA') {
      return {
        reason: 'Tu cuenta de chofer fue desactivada o dada de baja por la Empresa.',
        errorCode: pushErrorCode,
        tokenRole,
        tokenCompanyId,
      };
    }
    if (Array.isArray(g.allowedBusIds)) {
      serverAllowedBusIds = g.allowedBusIds
        .map((id: unknown) => String(id || '').trim())
        .filter(Boolean);
    }
    if (tokenRole === 'chofer') {
      if (g.role !== 'chofer' || g.companyId !== tokenCompanyId) {
        return {
          reason: 'Tu ficha de acceso no coincide con tu rol o empresa asignada.',
          errorCode: pushErrorCode,
          tokenRole,
          tokenCompanyId,
          serverAllowedBusIds,
        };
      }
      if (!params.record.busId || !serverAllowedBusIds.includes(params.record.busId)) {
        const firstRealBusId = serverAllowedBusIds.find((id) => id && id !== '*');
        if (firstRealBusId) {
          serverActiveBus = await fetchServerBusById(firstRealBusId);
        }
        return {
          reason: firstRealBusId
            ? `El registro apuntaba al bus "${params.record.busId || 'sin bus'}", pero tu cuenta tiene asignado el bus "${serverActiveBus?.plate || firstRealBusId}".`
            : 'Tu cuenta de chofer no tiene ningún bus asignado en la nube.',
          errorCode: pushErrorCode,
          tokenRole,
          tokenCompanyId,
          serverAllowedBusIds,
          serverActiveBus,
        };
      }
    }
    grantVerified = true;
  } catch (grantErr) {
    const code = String((grantErr as {code?: unknown})?.code || '');
    if (code && !code.includes('unavailable')) {
      return {
        reason: `No se pudo verificar tu ficha de acceso en la nube (${code}).`,
        errorCode: code || pushErrorCode,
        tokenRole,
        tokenCompanyId,
      };
    }
  }

  if (effectiveCompId) {
    try {
      const compSnap = await getDocFromServer(doc(db, 'companies', effectiveCompId));
      if (!compSnap.exists()) {
        return {
          reason: 'La empresa asociada no existe en la nube.',
          errorCode: pushErrorCode,
          tokenRole,
          tokenCompanyId,
          serverAllowedBusIds,
        };
      }
      if (compSnap.data()?.manualSuspended === true) {
        return {
          reason: 'La empresa está suspendida temporalmente y no permite subir registros.',
          errorCode: pushErrorCode,
          tokenRole,
          tokenCompanyId,
          serverAllowedBusIds,
          companySuspended: true,
        };
      }
      companyVerified = true;
    } catch (compErr) {
      const code = String((compErr as {code?: unknown})?.code || '');
      if (code && !code.includes('unavailable')) {
        return {
          reason: `No se pudo validar el estado de la empresa (${code}).`,
          errorCode: code || pushErrorCode,
          tokenRole,
          tokenCompanyId,
          serverAllowedBusIds,
        };
      }
    }
  }

  if (params.record.busId) {
    try {
      const busSnap = await getDocFromServer(doc(db, 'buses', params.record.busId));
      if (!busSnap.exists()) {
        return {
          reason: `El bus (${params.record.plate || params.record.busId}) no existe en la nube.`,
          errorCode: pushErrorCode,
          tokenRole,
          tokenCompanyId,
          serverAllowedBusIds,
        };
      }
      const b = busSnap.data() || {};
      if (b.archived === true) {
        return {
          reason: `El bus ${b.plate || params.record.busId} fue archivado por la Empresa.`,
          errorCode: pushErrorCode,
          tokenRole,
          tokenCompanyId,
          serverAllowedBusIds,
          busArchived: true,
        };
      }
      if (effectiveCompId && b.companyId !== effectiveCompId) {
        return {
          reason: `El bus ${b.plate || params.record.busId} pertenece a otra empresa.`,
          errorCode: pushErrorCode,
          tokenRole,
          tokenCompanyId,
          serverAllowedBusIds,
        };
      }
      busVerified = true;
    } catch {
      return {
        reason: `No tienes permiso sobre el bus (${params.record.plate || params.record.busId}); puede estar archivado o reasignado.`,
        errorCode: pushErrorCode,
        tokenRole,
        tokenCompanyId,
        serverAllowedBusIds,
      };
    }
  }

  try {
    const recSnap = await getDocFromServer(doc(db, 'daily_records', safeRecordId));
    if (recSnap.exists()) {
      const existing = recSnap.data() || {};
      const existingIdMismatch =
        typeof existing.id === 'string' && existing.id.trim() !== '' && existing.id !== safeRecordId;
      if (
        existingIdMismatch ||
        existing.busId !== params.record.busId ||
        existing.companyId !== effectiveCompId
      ) {
        return {
          reason: `El registro ya existe en la nube bajo otro bus o ficha (${existing.plate || existing.busId || safeRecordId}).`,
          errorCode: pushErrorCode,
          tokenRole,
          tokenCompanyId,
          serverAllowedBusIds,
          existingServerRecordMismatch: {
            companyId: typeof existing.companyId === 'string' ? existing.companyId : undefined,
            busId: typeof existing.busId === 'string' ? existing.busId : undefined,
            plate: typeof existing.plate === 'string' ? existing.plate : undefined,
          },
        };
      }
    }
  } catch (recErr) {
    const code = String((recErr as {code?: unknown})?.code || '');
    if (code.includes('permission')) {
      return {
        reason: `Las reglas de seguridad en Firebase bloquearon el acceso a este registro (${code || pushErrorCode || 'permission-denied'}).`,
        errorCode: code || pushErrorCode,
        tokenRole,
        tokenCompanyId,
        serverAllowedBusIds,
        rulesMismatchSuspected: grantVerified && companyVerified && busVerified,
      };
    }
  }

  if (grantVerified && companyVerified && busVerified) {
    return {
      reason: `Tu cuenta, empresa y bus están activos, pero Firestore rechazó el guardado (${pushErrorCode || 'permission-denied'}). Verifica que las reglas actuales estén publicadas y reintenta.`,
      errorCode: pushErrorCode,
      tokenRole,
      tokenCompanyId,
      serverAllowedBusIds,
      rulesMismatchSuspected: true,
    };
  }

  return {
    reason: `No se pudo confirmar la subida para (${params.record.plate || params.record.busId || 'sin bus'}). Toca "Sincronizar ahora" para reintentar.`,
    errorCode: pushErrorCode,
    tokenRole,
    tokenCompanyId,
    serverAllowedBusIds,
  };
}

export async function fetchScanAuditEventsForRecordIds(
  recordIds: string[]
): Promise<ScanAuditEvent[]> {
  if (recordIds.length === 0) return [];
  const results: ScanAuditEvent[] = [];
  for (let i = 0; i < recordIds.length; i += 10) {
    const chunk = recordIds.slice(i, i + 10);
    const snap = await getDocs(
      query(collection(db, 'scan_audit_events'), where('recordId', 'in', chunk))
    ).catch(() => null);
    if (snap) {
      snap.docs.forEach((d) => {
        results.push(d.data() as ScanAuditEvent);
      });
    }
  }
  return results.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
}

export function subscribeDailyRecords(
  options: {
    userEmail: string;
    isCreator?: boolean;
    companyId?: string | null;
    maxRecords?: number;
  },
  onUpdate: (
    records: DailyRecord[],
    meta?: {fromCache?: boolean; hasPendingWrites?: boolean}
  ) => void
): Unsubscribe {
  if (!options.isCreator && !options.companyId) {
    return () => {};
  }

  const maxItems = options.maxRecords || 5000;
  const q = options.isCreator
    ? query(collection(db, 'daily_records'), orderBy('updatedAtMs', 'desc'), limit(maxItems))
    : query(
        collection(db, 'daily_records'),
        where('companyId', '==', options.companyId),
        limit(maxItems)
      );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: DailyRecord[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const isConfirmedSynced = !docSnap.metadata.hasPendingWrites;
        return {
          id: String(d.id || docSnap.id),
          companyId: d.companyId ? String(d.companyId) : undefined,
          companyOwnerEmail: d.companyOwnerEmail ? String(d.companyOwnerEmail) : undefined,
          busId: d.busId ? String(d.busId) : undefined,
          date: String(d.date || ''),
          time: String(d.time || ''),
          tripNumber: typeof d.tripNumber === 'number' ? d.tripNumber : 1,
          tripLabel: d.tripLabel ? String(d.tripLabel) : undefined,
          mode: (d.mode as DailyRecord['mode']) || 'ingreso_manana',
          documentType: (d.documentType as DailyRecord['documentType']) || 'DNI',
          dni: String(d.dni || ''),
          fullName: String(d.fullName || ''),
          workerStatus: (d.workerStatus as DailyRecord['workerStatus']) || 'LABORANDO',
          route: String(d.route || ''),
          plate: String(d.plate || ''),
          driverName: String(d.driverName || ''),
          driverEmail: d.driverEmail ? String(d.driverEmail) : undefined,
          company: String(d.company || ''),
          supervisorNote: d.supervisorNote ? String(d.supervisorNote) : undefined,
          syncedToSheets: Boolean(d.syncedToSheets),
          syncedToCloud: isConfirmedSynced,
          tokenSpent: Boolean(d.tokenSpent),
          pendingLookup: Boolean(d.pendingLookup),
          isManual: Boolean(d.isManual),
          voided: Boolean(d.voided),
          voidedAtMs: typeof d.voidedAtMs === 'number' ? d.voidedAtMs : undefined,
          voidedByEmail: d.voidedByEmail ? String(d.voidedByEmail) : undefined,
          deviceId: d.deviceId ? String(d.deviceId) : undefined,
          scanSource: d.scanSource as DailyRecord['scanSource'],
          payloadHash: d.payloadHash ? String(d.payloadHash) : undefined,
          correctionCount: typeof d.correctionCount === 'number' ? d.correctionCount : 0,
          lastCorrectedAtMs:
            typeof d.lastCorrectedAtMs === 'number' ? d.lastCorrectedAtMs : undefined,
          lastCorrectedByEmail: d.lastCorrectedByEmail
            ? String(d.lastCorrectedByEmail)
            : undefined,
          updatedAtMs: typeof d.updatedAtMs === 'number' ? d.updatedAtMs : undefined,
        };
      });
      onUpdate(items, {
        fromCache: snapshot.metadata.fromCache,
        hasPendingWrites: snapshot.metadata.hasPendingWrites,
      });
    },
    (err) => {
      console.warn('Error escuchando daily_records:', err.message);
    }
  );
}

// =========================================================================
// FIRMAS DE GARITA
// =========================================================================
export async function pushGaritaSignaturesToFirestore(
  signatures: GaritaSignatures,
  actorUid: string,
  allowedEmails: string[]
): Promise<void> {
  if (!signatures.companyId || !signatures.busId || signatures.busId === 'placeholder_empty') {
    return;
  }
  const tripNo = signatures.tripNumber && signatures.tripNumber > 1 ? `_t${signatures.tripNumber}` : '';
  const docId = sanitizeFirestoreId(
    signatures.key || `${signatures.busId}__${signatures.date}${tripNo}`,
    'garita'
  );
  try {
    const payload = buildGaritaSignaturesFirestorePayload(
      signatures,
      docId,
      actorUid,
      allowedEmails,
      Date.now(),
      serverTimestamp()
    );
    await setDoc(doc(db, 'garita_signatures', docId), payload, {merge: true});
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `garita_signatures/${docId}`);
  }
}

export function subscribeGaritaSignatures(
  options: {userEmail: string; isCreator?: boolean; companyId?: string | null},
  onUpdate: (items: GaritaSignatures[]) => void
): Unsubscribe {
  if (!options.isCreator && !options.companyId) {
    return () => {};
  }

  const q = options.isCreator
    ? query(collection(db, 'garita_signatures'), limit(500))
    : query(
        collection(db, 'garita_signatures'),
        where('companyId', '==', options.companyId),
        limit(500)
      );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: GaritaSignatures[] = snapshot.docs.map((d) => ({
        ...(d.data() as GaritaSignatures),
        key: d.id,
      }));
      onUpdate(items);
    },
    () => onUpdate([])
  );
}

// =========================================================================
// AUDITORÍA GENERAL (/auditoria - SIN DATOS PERSONALES DE PASAJEROS)
// =========================================================================
export async function logAuditAction(entry: {
  quien: string;
  actorUid?: string;
  actorRole?: string;
  companyId?: string;
  accion: string;
  objetivo: string;
  detalle: string;
}): Promise<void> {
  const id = sanitizeFirestoreId(
    `log_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    'log'
  );
  const cleanQuien = (entry.quien || 'usuario').trim().toLowerCase().slice(0, 120);
  const safeQuien = cleanQuien.length >= 2 ? cleanQuien : 'usuario';
  try {
    await setDoc(doc(db, 'auditoria', id), {
      id,
      quien: safeQuien,
      ...(entry.actorUid ? {actorUid: String(entry.actorUid).slice(0, 128)} : {}),
      ...(entry.actorRole ? {actorRole: String(entry.actorRole).slice(0, 40)} : {}),
      ...(entry.companyId ? {companyId: sanitizeFirestoreId(entry.companyId, 'cmp')} : {}),
      accion: String(entry.accion || 'EVENTO').slice(0, 80),
      objetivo: String(entry.objetivo || 'sistema').slice(0, 160),
      detalle: String(entry.detalle || '').slice(0, 400),
      fechaMs: Date.now(),
    });
  } catch {
    // non-fatal
  }
}

export function subscribeAuditLogs(
  options: {isCreator: boolean; companyId?: string | null; maxItems?: number},
  onUpdate: (logs: AuditLogEntry[]) => void
): Unsubscribe {
  if (!options.isCreator && !options.companyId) {
    onUpdate([]);
    return () => {};
  }
  const maxN = options.maxItems || 100;
  const q = options.isCreator
    ? query(collection(db, 'auditoria'), orderBy('fechaMs', 'desc'), limit(maxN))
    : query(
        collection(db, 'auditoria'),
        where('companyId', '==', options.companyId),
        orderBy('fechaMs', 'desc'),
        limit(maxN)
      );

  return onSnapshot(
    q,
    (snap) => {
      const list: AuditLogEntry[] = snap.docs.map((d) => {
        const data = d.data() || {};
        return {
          id: d.id,
          quien: String(data.quien || ''),
          actorUid: typeof data.actorUid === 'string' ? data.actorUid : undefined,
          actorRole: typeof data.actorRole === 'string' ? data.actorRole : undefined,
          companyId: typeof data.companyId === 'string' ? data.companyId : undefined,
          accion: String(data.accion || ''),
          objetivo: String(data.objetivo || ''),
          detalle: String(data.detalle || ''),
          fechaMs: Number(data.fechaMs || 0),
        };
      });
      onUpdate(list);
    },
    () => onUpdate([])
  );
}

// =========================================================================
// COBRANZA MANUAL Y PAGOS (/pagos - SIN PASARELAS NI PLANES)
// =========================================================================
function mapPaymentDoc(id: string, d: Record<string, unknown>): PaymentRequest {
  return {
    id,
    usuario_id: String(d.usuario_id || ''),
    usuario_nombre: String(d.usuario_nombre || ''),
    usuario_email: String(d.usuario_email || '').toLowerCase(),
    empresa_id: String(d.empresa_id || ''),
    monto: Number(d.monto || 0),
    metodo_pago: (d.metodo_pago as PaymentMethod) || 'Yape',
    codigo_operacion: String(d.codigo_operacion || ''),
    comprobante: typeof d.comprobante === 'string' ? d.comprobante : undefined,
    fecha_reporte_ms: Number(d.fecha_reporte_ms || d.createdAtMs || 0),
    inicio_periodo_ms: typeof d.inicio_periodo_ms === 'number' ? d.inicio_periodo_ms : undefined,
    fin_periodo_ms: typeof d.fin_periodo_ms === 'number' ? d.fin_periodo_ms : undefined,
    estado: (d.estado as PaymentRequest['estado']) || 'pendiente_revision',
    motivo_rechazo: typeof d.motivo_rechazo === 'string' ? d.motivo_rechazo : undefined,
    fecha_aprobacion_ms:
      typeof d.fecha_aprobacion_ms === 'number' ? d.fecha_aprobacion_ms : undefined,
    aprobado_por: d.aprobado_por === 'manual' ? 'manual' : undefined,
    createdAtMs: typeof d.createdAtMs === 'number' ? d.createdAtMs : undefined,
    updatedAtMs: typeof d.updatedAtMs === 'number' ? d.updatedAtMs : undefined,
  };
}

export function subscribeAllPayments(onUpdate: (list: PaymentRequest[]) => void): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'pagos'), orderBy('fecha_reporte_ms', 'desc'), limit(200)),
    (snap) => onUpdate(snap.docs.map((d) => mapPaymentDoc(d.id, d.data() as Record<string, unknown>))),
    () => onUpdate([])
  );
}

export function subscribeMyPayments(
  companyId: string | null | undefined,
  onUpdate: (list: PaymentRequest[]) => void
): Unsubscribe {
  if (!companyId) {
    onUpdate([]);
    return () => {};
  }
  return onSnapshot(
    query(collection(db, 'pagos'), where('empresa_id', '==', companyId), limit(100)),
    (snap) => {
      const list = snap.docs
        .map((d) => mapPaymentDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.fecha_reporte_ms - a.fecha_reporte_ms);
      onUpdate(list);
    },
    () => onUpdate([])
  );
}

export async function createPaymentReport(input: {
  usuarioId: string;
  usuarioNombre: string;
  usuarioEmail: string;
  empresaId: string;
  monto: number;
  metodoPago: PaymentMethod;
  codigoOperacion: string;
  comprobante?: string;
}): Promise<PaymentRequest> {
  const id = `pago_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const nowMs = Date.now();
  const item: PaymentRequest = {
    id,
    usuario_id: input.usuarioId,
    usuario_nombre: input.usuarioNombre,
    usuario_email: input.usuarioEmail.toLowerCase(),
    empresa_id: input.empresaId,
    monto: Math.round(Number(input.monto || 0) * 100) / 100,
    metodo_pago: input.metodoPago,
    codigo_operacion: input.codigoOperacion.trim(),
    comprobante: input.comprobante || '',
    fecha_reporte_ms: nowMs,
    estado: 'pendiente_revision',
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
  };

  await setDoc(doc(db, 'pagos', id), item);
  await logAuditAction({
    quien: input.usuarioEmail,
    actorUid: input.usuarioId,
    actorRole: 'empresa',
    companyId: input.empresaId,
    accion: 'PAGO_REPORTADO',
    objetivo: id,
    detalle: `Reporte de pago ${input.metodoPago} por S/ ${item.monto.toFixed(2)} (Op: ${item.codigo_operacion}).`,
  });
  return item;
}

export async function activarPlan(params: {
  paymentId?: string;
  companyId: string;
  creatorEmail: string;
  creatorUid?: string;
  daysToAdd?: number;
}): Promise<{newEndsAtMs: number; newFechaVencimiento: string}> {
  const nowMs = Date.now();
  const days = Math.max(1, Math.min(365, Math.floor(params.daysToAdd ?? 30)));
  const compRef = doc(db, 'companies', params.companyId);

  const compSnap = await getDoc(compRef);
  if (!compSnap.exists()) {
    throw new Error('Empresa no encontrada.');
  }
  const compData = compSnap.data() || {};
  const currentEnds = Number(compData.subscriptionEndsAtMs || 0);
  const baseMs = Math.max(nowMs, currentEnds);
  const targetLimaYmd = getLimaYmd(baseMs + days * 24 * 60 * 60 * 1000);
  const newEndsAtMs = getLimaEndOfDayMsFromYmd(targetLimaYmd);

  // Contar buses activos actuales para reiniciar pico del ciclo
  const busesSnap = await getDocs(
    query(collection(db, 'buses'), where('companyId', '==', params.companyId))
  );
  const activeBusCount = busesSnap.docs.filter((d) => d.data()?.archived !== true).length;

  const batch = writeBatch(db);
  batch.set(
    compRef,
    {
      fechaVencimiento: targetLimaYmd,
      subscriptionEndsAtMs: newEndsAtMs,
      busesAlFijarTarifa: activeBusCount,
      picoBusesCiclo: activeBusCount,
      lastActivatedAtMs: nowMs,
      manualSuspended: false,
      suspensionReason: '',
      updatedAtMs: nowMs,
    },
    {merge: true}
  );

  if (params.paymentId) {
    batch.set(
      doc(db, 'pagos', params.paymentId),
      {
        estado: 'aprobado',
        aprobado_por: 'manual',
        inicio_periodo_ms: baseMs,
        fin_periodo_ms: newEndsAtMs,
        fecha_aprobacion_ms: nowMs,
        updatedAtMs: nowMs,
      },
      {merge: true}
    );
  }

  await batch.commit();

  await logAuditAction({
    quien: params.creatorEmail,
    actorUid: params.creatorUid,
    actorRole: 'creador',
    companyId: params.companyId,
    accion: 'PAGO_APROBADO_MANUAL',
    objetivo: params.paymentId || params.companyId,
    detalle: `Suscripción extendida +${days} días hasta ${targetLimaYmd}.`,
  });

  return {newEndsAtMs, newFechaVencimiento: targetLimaYmd};
}

export async function rejectPaymentRequest(params: {
  paymentId: string;
  companyId: string;
  motivo: string;
  creatorEmail: string;
  creatorUid?: string;
}): Promise<void> {
  const nowMs = Date.now();
  await setDoc(
    doc(db, 'pagos', params.paymentId),
    {
      estado: 'rechazado',
      motivo_rechazo: params.motivo.trim() || 'No verificado en estado de cuenta.',
      updatedAtMs: nowMs,
    },
    {merge: true}
  );
  await logAuditAction({
    quien: params.creatorEmail,
    actorUid: params.creatorUid,
    actorRole: 'creador',
    companyId: params.companyId,
    accion: 'PAGO_RECHAZADO',
    objetivo: params.paymentId,
    detalle: `Pago rechazado: ${params.motivo.trim() || 'Sin motivo especificado'}.`,
  });
}

export function subscribeMonthlyUsageForMonth(
  monthKeyAaaamm: string,
  onUpdate: (rows: MonthlyUsageRecord[]) => void
): Unsubscribe {
  const cleanMonth = monthKeyAaaamm.replace(/\D/g, '').slice(0, 6);
  if (!/^\d{6}$/.test(cleanMonth)) {
    onUpdate([]);
    return () => {};
  }
  const q = query(
    collection(db, 'usage'),
    where('monthKey', '==', cleanMonth),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const rows: MonthlyUsageRecord[] = snap.docs.map((d) => {
        const data = d.data() || {};
        return {
          id: d.id,
          companyId: String(data.companyId || ''),
          monthKey: String(data.monthKey || cleanMonth),
          queriesCount: Number(data.queriesCount || 0),
          dniCount: Number(data.dniCount || 0),
          rucCount: Number(data.rucCount || 0),
          lastDateYmd: typeof data.lastDateYmd === 'string' ? data.lastDateYmd : undefined,
          updatedAtMs: typeof data.updatedAtMs === 'number' ? data.updatedAtMs : undefined,
        };
      });
      onUpdate(rows);
    },
    () => onUpdate([])
  );
}

