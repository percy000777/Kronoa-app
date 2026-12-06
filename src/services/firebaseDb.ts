import type {User} from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  AccessGrant,
  AccessRequest,
  AuditLogEntry,
  BillingCycle,
  BusAuditTargetType,
  BusUnit,
  CompanyLicense,
  DailyRecord,
  DriverInvite,
  DriverLicense,
  GaritaSignatures,
  LicenseStatusInfo,
  OwnerDesignation,
  PackageBillingSummary,
  PackageTarget,
  PaymentApprover,
  PaymentMethod,
  PaymentOperationType,
  PaymentRequest,
  PaymentStatus,
  PlanQuotaStatus,
  PlatformSettingsConfig,
  PricingPackage,
  ScanAuditAction,
  ScanAuditEvent,
  ScanMode,
  ScanSource,
  UserRole,
  WorkerStatus,
} from '../types';
import {
  calcularNuevoVencimiento,
  getBillingDaysForCycle,
  roundMoney,
} from './billingMath';
import {formatLimaCutoffDateFull, getLimaYmd} from './billingState';
import {app, auth} from './googleAuth';

function createKronosFirestore(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createKronosFirestore();

export const OWNER_ADMIN_EMAIL = 'acunaalachep@gmail.com';
const DAY_MS = 24 * 60 * 60 * 1000;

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
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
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
  const rawMsg = errInfo.error;
  if (rawMsg.toLowerCase().includes('permission') || rawMsg.includes('PERMISSION_DENIED')) {
    throw new Error(
      `Sin permiso en Firebase (${path || operationType}). Verifica haber iniciado sesión con tu cuenta autorizada y tener actualizadas las reglas de Firestore.`
    );
  }
  if (rawMsg.toLowerCase().includes('offline') || rawMsg.toLowerCase().includes('unavailable')) {
    throw new Error('Sin conexión estable a Firebase. Tus datos quedan guardados en modo local.');
  }
  throw new Error(rawMsg);
}

export async function testFirestoreConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function isOwnerAdminUser(user: User | null): boolean {
  if (!user || !user.email) return false;
  return user.email.toLowerCase() === OWNER_ADMIN_EMAIL && user.emailVerified;
}

export async function checkIsDelegatedAdmin(uid: string): Promise<boolean> {
  const path = `admins/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function sanitizeId(raw: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return clean || `id_${Date.now()}`;
}

export function emailToGrantId(email: string): string {
  return sanitizeId(`grant_${email.trim().toLowerCase()}`);
}

function clampStr(val: string, maxLen: number, fallback = ''): string {
  const trimmed = (val || '').trim();
  return (trimmed || fallback).slice(0, maxLen);
}

function clampMinStr(val: string, minLen: number, maxLen: number, fallback: string): string {
  const trimmed = (val || '').trim();
  const chosen = trimmed.length >= minLen ? trimmed : fallback;
  return chosen.slice(0, maxLen);
}

function tsToMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof (val as {toMillis?: () => number}).toMillis === 'function') {
    return (val as {toMillis: () => number}).toMillis();
  }
  return 0;
}

export function computeCompanyLicenseStatus(
  company: CompanyLicense | null | undefined,
  nowMs = Date.now()
): LicenseStatusInfo {
  if (!company) {
    return {
      active: true,
      status: 'ACTIVE',
      daysRemaining: 999,
      effectiveEndsAtMs: nowMs + 30 * DAY_MS,
      inTrial: false,
    };
  }

  const effectiveEndsAtMs = Math.max(company.trialEndsAtMs || 0, company.subscriptionEndsAtMs || 0);
  const diffMs = effectiveEndsAtMs - nowMs;
  const daysRemaining = Math.max(0, Math.ceil(diffMs / DAY_MS));
  const inTrial =
    nowMs <= (company.trialEndsAtMs || 0) &&
    (company.subscriptionEndsAtMs || 0) <= (company.trialEndsAtMs || 0);

  if (company.manualSuspended) {
    return {
      active: false,
      status: 'SUSPENDED',
      daysRemaining: 0,
      effectiveEndsAtMs,
      inTrial,
    };
  }

  if (diffMs <= 0) {
    return {
      active: false,
      status: 'EXPIRED',
      daysRemaining: 0,
      effectiveEndsAtMs,
      inTrial: false,
    };
  }

  return {
    active: true,
    status: inTrial ? 'TRIAL' : 'ACTIVE',
    daysRemaining,
    effectiveEndsAtMs,
    inTrial,
  };
}

export function computeDriverLicenseStatus(
  license: DriverLicense | null | undefined,
  nowMs = Date.now()
): LicenseStatusInfo {
  if (!license) {
    return {
      active: true,
      status: 'TRIAL',
      daysRemaining: 7,
      effectiveEndsAtMs: nowMs + 7 * DAY_MS,
      inTrial: true,
    };
  }

  const effectiveEndsAtMs = Math.max(license.trialEndsAtMs || 0, license.subscriptionEndsAtMs || 0);
  const diffMs = effectiveEndsAtMs - nowMs;
  const daysRemaining = Math.max(0, Math.ceil(diffMs / DAY_MS));
  const inTrial =
    nowMs <= (license.trialEndsAtMs || 0) &&
    (license.subscriptionEndsAtMs || 0) <= (license.trialEndsAtMs || 0);

  if (license.manualSuspended) {
    return {
      active: false,
      status: 'SUSPENDED',
      daysRemaining: 0,
      effectiveEndsAtMs,
      inTrial,
    };
  }

  if (diffMs <= 0) {
    return {
      active: false,
      status: 'EXPIRED',
      daysRemaining: 0,
      effectiveEndsAtMs,
      inTrial: false,
    };
  }

  return {
    active: true,
    status: inTrial ? 'TRIAL' : 'ACTIVE',
    daysRemaining,
    effectiveEndsAtMs,
    inTrial,
  };
}

function mapDriverLicenseDoc(uid: string, d: Record<string, unknown>): DriverLicense {
  return {
    uid: String(d.uid || uid),
    email: String(d.email || '').toLowerCase(),
    displayName: String(d.displayName || 'Conductor'),
    phone: d.phone ? String(d.phone) : undefined,
    dni: d.dni ? String(d.dni) : undefined,
    busName: d.busName ? String(d.busName) : undefined,
    accountType: d.accountType === 'empresa' ? 'empresa' : 'conductor',
    companyId: d.companyId ? String(d.companyId) : undefined,
    companyName: d.companyName ? String(d.companyName) : undefined,
    ruc: d.ruc ? String(d.ruc) : undefined,
    packageId: d.packageId ? String(d.packageId) : undefined,
    packageName: d.packageName ? String(d.packageName) : undefined,
    includedBuses: typeof d.includedBuses === 'number' ? Number(d.includedBuses) : undefined,
    extraBusesPurchased:
      typeof d.extraBusesPurchased === 'number' ? Number(d.extraBusesPurchased) : 0,
    allowedUsers: typeof d.allowedUsers === 'number' ? Number(d.allowedUsers) : undefined,
    extraBusFeePen: typeof d.extraBusFeePen === 'number' ? Number(d.extraBusFeePen) : undefined,
    monthlyFeePen: typeof d.monthlyFeePen === 'number' ? Number(d.monthlyFeePen) : undefined,
    billingExternalId: d.billingExternalId ? String(d.billingExternalId) : undefined,
    trialStartedAtMs: tsToMs(d.trialStartedAt),
    trialEndsAtMs: tsToMs(d.trialEndsAt),
    subscriptionEndsAtMs: tsToMs(d.subscriptionEndsAt),
    manualSuspended: Boolean(d.manualSuspended),
    suspensionReason: d.suspensionReason ? String(d.suspensionReason) : undefined,
    lastActivatedAtMs: tsToMs(d.lastActivatedAt) || undefined,
    lastActivatedPlanName: d.lastActivatedPlanName ? String(d.lastActivatedPlanName) : undefined,
    renewalRequestedAtMs: tsToMs(d.renewalRequestedAt) || undefined,
    renewalNote: d.renewalNote ? String(d.renewalNote) : undefined,
    renewalScheduledStartMs: tsToMs(d.renewalScheduledStart) || undefined,
    renewalScheduledEndMs: tsToMs(d.renewalScheduledEnd) || undefined,
    scheduledPlanId: d.scheduledPlanId ? String(d.scheduledPlanId) : undefined,
    scheduledPlanName: d.scheduledPlanName ? String(d.scheduledPlanName) : undefined,
    trialBlockedDuplicate: d.trialBlockedDuplicate === undefined ? undefined : Boolean(d.trialBlockedDuplicate),
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt),
  };
}

export async function ensureDriverTrialOnLogin(
  user: User,
  trialDays = 7,
  busNameOrOpts?:
    | string
    | {
        busName?: string;
        displayName?: string;
        phone?: string;
        dni?: string;
        accountType?: 'conductor' | 'empresa';
        companyId?: string;
        companyName?: string;
        ruc?: string;
        trialBlockedDuplicate?: boolean;
      }
): Promise<DriverLicense | null> {
  const email = (user.email || '').trim().toLowerCase();
  if (!email || !user.uid) return null;
  if (email === OWNER_ADMIN_EMAIL) return null;

  const opts = typeof busNameOrOpts === 'string' ? {busName: busNameOrOpts} : busNameOrOpts || {};
  const safeUid = sanitizeId(user.uid);
  const docRef = doc(db, 'driver_licenses', safeUid);

  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const existing = mapDriverLicenseDoc(snap.id, snap.data() as Record<string, unknown>);
      if (
        (opts.accountType &&
          opts.accountType !== existing.accountType &&
          (opts.companyName || opts.companyId)) ||
        (opts.dni && opts.dni !== existing.dni) ||
        (opts.phone && opts.phone !== existing.phone)
      ) {
        const updatePayload: Record<string, unknown> = {
          updatedAt: serverTimestamp(),
        };
        if (opts.accountType && (opts.companyName || opts.companyId)) {
          updatePayload.accountType = opts.accountType;
        }
        if (opts.companyId) updatePayload.companyId = clampStr(opts.companyId, 128);
        if (opts.companyName) updatePayload.companyName = clampStr(opts.companyName, 120);
        if (opts.ruc) updatePayload.ruc = clampStr(opts.ruc, 20);
        if (opts.phone) updatePayload.phone = clampStr(opts.phone, 24);
        if (opts.dni) updatePayload.dni = clampStr(opts.dni, 16);
        await updateDoc(docRef, updatePayload).catch(() => {});
        return {
          ...existing,
          accountType:
            opts.accountType && (opts.companyName || opts.companyId)
              ? opts.accountType
              : existing.accountType,
          companyId: opts.companyId || existing.companyId,
          companyName: opts.companyName || existing.companyName,
          ruc: opts.ruc || existing.ruc,
          phone: opts.phone || existing.phone,
          dni: opts.dni || existing.dni,
        };
      }
      return existing;
    }

    const isBlockedDup = Boolean(opts.trialBlockedDuplicate);
    const clampedDays = Math.max(1, Math.min(7, Math.round(Number(trialDays) || 7)));
    const nowMs = Date.now();
    const endMs = isBlockedDup ? nowMs - 60_000 : nowMs + clampedDays * DAY_MS;
    const cleanName = clampStr(
      opts.displayName || user.displayName || email.split('@')[0] || 'Conductor',
      80,
      'Conductor'
    );
    const cleanBusName = clampStr(opts.busName || '', 120);
    const cleanPhone = clampStr(opts.phone || '', 24);
    const cleanDni = clampStr(opts.dni || '', 16);
    const cleanCompanyId = clampStr(opts.companyId || '', 128);
    const cleanCompanyName = clampStr(opts.companyName || '', 120);
    const cleanRuc = clampStr(opts.ruc || '', 20);
    const accountType = opts.accountType === 'empresa' ? 'empresa' : 'conductor';

    const payload: Record<string, unknown> = {
      uid: safeUid,
      email,
      displayName: cleanName,
      accountType,
      trialStartedAt: serverTimestamp(),
      trialEndsAt: Timestamp.fromMillis(endMs),
      subscriptionEndsAt: Timestamp.fromMillis(endMs),
      manualSuspended: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (isBlockedDup) payload.trialBlockedDuplicate = true;
    if (cleanBusName) payload.busName = cleanBusName;
    if (cleanPhone) payload.phone = cleanPhone;
    if (cleanDni) payload.dni = cleanDni;
    if (cleanCompanyId) payload.companyId = cleanCompanyId;
    if (cleanCompanyName) payload.companyName = cleanCompanyName;
    if (cleanRuc) payload.ruc = cleanRuc;

    await setDoc(docRef, payload);
    return {
      uid: safeUid,
      email,
      displayName: cleanName,
      phone: cleanPhone || undefined,
      dni: cleanDni || undefined,
      busName: cleanBusName || undefined,
      accountType,
      companyId: cleanCompanyId || undefined,
      companyName: cleanCompanyName || undefined,
      ruc: cleanRuc || undefined,
      trialBlockedDuplicate: isBlockedDup || undefined,
      trialStartedAtMs: nowMs,
      trialEndsAtMs: endMs,
      subscriptionEndsAtMs: endMs,
      manualSuspended: false,
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    };
  } catch (error) {
    console.warn('No se pudo inicializar driver_licenses:', error);
    return null;
  }
}

export async function refreshMyDriverLicenseFromServer(
  uid: string
): Promise<DriverLicense | null> {
  const safeUid = sanitizeId(uid);
  const docRef = doc(db, 'driver_licenses', safeUid);
  try {
    const snap = await getDocFromServer(docRef);
    if (!snap.exists()) return null;
    return mapDriverLicenseDoc(snap.id, snap.data() as Record<string, unknown>);
  } catch {
    try {
      const snap = await getDoc(docRef);
      if (!snap.exists()) return null;
      return mapDriverLicenseDoc(snap.id, snap.data() as Record<string, unknown>);
    } catch {
      return null;
    }
  }
}

export function subscribeMyDriverLicense(
  uid: string,
  onUpdate: (license: DriverLicense | null) => void,
  onError?: (err: Error) => void
): () => void {
  const safeUid = sanitizeId(uid);
  const path = `driver_licenses/${safeUid}`;
  return onSnapshot(
    doc(db, 'driver_licenses', safeUid),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate(mapDriverLicenseDoc(snap.id, snap.data() as Record<string, unknown>));
    },
    (error) => {
      const code = (error as {code?: string})?.code;
      if (code === 'permission-denied') {
        onUpdate(null);
        return;
      }
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeAllDriverLicenses(
  onUpdate: (licenses: DriverLicense[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'driver_licenses';
  return onSnapshot(
    collection(db, path),
    (snapshot) => {
      const list = snapshot.docs.map((docSnap) =>
        mapDriverLicenseDoc(docSnap.id, docSnap.data() as Record<string, unknown>)
      );
      list.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
      onUpdate(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function updateMyDriverProfile(
  uid: string,
  updates: {
    displayName?: string;
    phone?: string;
    dni?: string;
    busName?: string;
    accountType?: 'conductor' | 'empresa';
    companyId?: string;
    companyName?: string;
    ruc?: string;
  }
): Promise<void> {
  const safeUid = sanitizeId(uid);
  const path = `driver_licenses/${safeUid}`;
  const payload: Record<string, unknown> = {updatedAt: serverTimestamp()};
  if (updates.displayName !== undefined) {
    payload.displayName = clampStr(updates.displayName, 80, 'Conductor');
  }
  if (updates.phone !== undefined) {
    payload.phone = clampStr(updates.phone, 24);
  }
  if (updates.dni !== undefined) {
    payload.dni = clampStr(updates.dni, 16);
  }
  if (updates.busName !== undefined) {
    payload.busName = clampStr(updates.busName, 120);
  }
  if (updates.accountType !== undefined) {
    payload.accountType = updates.accountType;
  }
  if (updates.companyId !== undefined) {
    payload.companyId = clampStr(updates.companyId, 128);
  }
  if (updates.companyName !== undefined) {
    payload.companyName = clampStr(updates.companyName, 120);
  }
  if (updates.ruc !== undefined) {
    payload.ruc = clampStr(updates.ruc, 20);
  }
  try {
    await updateDoc(doc(db, 'driver_licenses', safeUid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function requestDriverLicenseRenewal(
  uid: string,
  busName?: string,
  note?: string
): Promise<void> {
  const safeUid = sanitizeId(uid);
  const path = `driver_licenses/${safeUid}`;
  const payload: Record<string, unknown> = {
    renewalRequestedAt: serverTimestamp(),
    renewalNote: clampStr(note || 'Solicitud de renovación de plan enviada desde KRONOS.', 200),
    updatedAt: serverTimestamp(),
  };
  if (busName !== undefined && busName.trim()) {
    payload.busName = clampStr(busName, 120);
  }
  try {
    await updateDoc(doc(db, 'driver_licenses', safeUid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function grantDriverLicenseDays(
  license: DriverLicense,
  extraDays: number
): Promise<void> {
  const safeUid = sanitizeId(license.uid);
  const path = `driver_licenses/${safeUid}`;
  const baseMs = Math.max(Date.now(), license.subscriptionEndsAtMs || 0, license.trialEndsAtMs || 0);
  const nextEndMs = baseMs + Math.max(1, Math.round(extraDays)) * DAY_MS;
  try {
    await updateDoc(doc(db, 'driver_licenses', safeUid), {
      subscriptionEndsAt: Timestamp.fromMillis(nextEndMs),
      manualSuspended: false,
      suspensionReason: '',
      lastActivatedAt: serverTimestamp(),
      lastActivatedPlanName: clampStr(license.packageName || 'Plan Conductor', 80),
      renewalRequestedAt: deleteField(),
      renewalNote: '',
      updatedAt: serverTimestamp(),
    });
    const actorEmail = (auth.currentUser?.email || '').trim().toLowerCase();
    if (actorEmail && auth.currentUser?.emailVerified) {
      await logAuditAction({
        quien: actorEmail,
        accion: 'EXTENDER_DIAS_CHOFER',
        objetivo: license.email || safeUid,
        detalle: `+${Math.max(1, Math.round(extraDays))} días otorgados manualmente.`,
      }).catch(() => {});
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleDriverLicenseSuspension(
  license: DriverLicense,
  suspend: boolean,
  reason?: string
): Promise<void> {
  const safeUid = sanitizeId(license.uid);
  const path = `driver_licenses/${safeUid}`;
  try {
    await updateDoc(doc(db, 'driver_licenses', safeUid), {
      manualSuspended: suspend,
      suspensionReason: suspend
        ? clampStr(reason || 'Cuenta pausada por el proveedor de KRONOS.', 200)
        : '',
      updatedAt: serverTimestamp(),
    });
    const actorEmail = (auth.currentUser?.email || '').trim().toLowerCase();
    if (actorEmail && auth.currentUser?.emailVerified) {
      await logAuditAction({
        quien: actorEmail,
        accion: suspend ? 'SUSPENDER_CHOFER' : 'REACTIVAR_CHOFER',
        objetivo: license.email || safeUid,
        detalle: suspend ? clampStr(reason || 'Suspensión manual', 200) : 'Cuenta reactivada',
      }).catch(() => {});
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteDriverLicense(uid: string): Promise<void> {
  const safeUid = sanitizeId(uid);
  const path = `driver_licenses/${safeUid}`;
  try {
    await deleteDoc(doc(db, 'driver_licenses', safeUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function computeAllowedEmailsForBus(
  bus: BusUnit,
  grants: AccessGrant[],
  designatedOwnerEmail?: string | null,
  companyOwnerEmail?: string | null
): string[] {
  const busId = sanitizeId(bus.id);
  const emails = new Set<string>([OWNER_ADMIN_EMAIL]);
  const owner = (designatedOwnerEmail || '').trim().toLowerCase();
  const compOwner = (companyOwnerEmail || bus.companyOwnerEmail || '').trim().toLowerCase();
  const creator = (bus.creatorEmail || '').trim().toLowerCase();
  const driver = (bus.driverEmail || '').trim().toLowerCase();
  if (owner.length >= 5 && owner.includes('@')) emails.add(owner);
  if (compOwner.length >= 5 && compOwner.includes('@')) emails.add(compOwner);
  if (creator.length >= 5 && creator.includes('@')) emails.add(creator);
  if (driver.length >= 5 && driver.includes('@')) emails.add(driver);

  const busCompanyId = bus.companyId ? sanitizeId(bus.companyId) : '';
  for (const g of grants) {
    if (!g.active) continue;
    if (busCompanyId && g.companyId && sanitizeId(g.companyId) !== busCompanyId) continue;
    const allBuses = !g.allowedBusIds || g.allowedBusIds.length === 0;
    if (allBuses || g.allowedBusIds.includes(busId) || g.allowedBusIds.includes(bus.id)) {
      emails.add(g.email.toLowerCase());
    }
  }
  return [...emails].slice(0, 50);
}

// --- PLATFORM SETTINGS & PRICING PACKAGES (Creador KRONOS) ---

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettingsConfig = {
  trialDays: 7,
  alertDaysBefore: 3,
  publicAppUrl: '',
  providerName: 'Proveedor KRONOS',
  providerWhatsapp: '',
  providerEmail: OWNER_ADMIN_EMAIL,
  driverMonthlyFeePen: 10,
  extraBusFeePen: 5,
  minOperationFeePen: 2,
  billingPeriodDays: 30,
  longPeriodsEnabled: true,
  quarterlyDiscountPct: 10,
  annualDiscountPct: 20,
  companyBasicFeePen: 30,
  companyBasicBusLimit: 3,
  companyProFeePen: 60,
  companyProBusLimit: 10,
  autoBillOnBusAdd: true,
  financeServerPen: 20,
  financeFirebasePen: 0,
  financeApisPeruPen: 0,
  financeDomainPen: 5,
  financeOtherPen: 0,
  financeVarBusPen: 0.5,
  financeCommissionPct: 3.5,
  financeExchangeRate: 3.75,
};

export const DEFAULT_PRICING_PACKAGES: PricingPackage[] = [
  {
    id: 'pkg_conductor_1',
    name: 'Chofer Independiente',
    target: 'conductor',
    pricePen: 10,
    includedBuses: 1,
    extraBusFeePen: 0,
    billingDays: 30,
    active: true,
    isPopular: false,
    description: '1 usuario (1 bus único) · Registro, Control, Garita y Suscripción.',
    automationCode: 'KRONOS_DRIVER_1',
    sortOrder: 1,
  },
  {
    id: 'pkg_empresa_basico',
    name: 'Plan Básico',
    target: 'empresa',
    pricePen: 30,
    includedBuses: 3,
    extraBusFeePen: 5,
    billingDays: 30,
    active: true,
    isPopular: false,
    description: '4 usuarios totales (1 dueño + 3 buses). Bus adicional S/ 5.00/mes.',
    automationCode: 'KRONOS_EMP_BASICO_3',
    sortOrder: 2,
  },
  {
    id: 'pkg_empresa_estandar',
    name: 'Plan Estándar',
    target: 'empresa',
    pricePen: 42,
    includedBuses: 6,
    extraBusFeePen: 5,
    billingDays: 30,
    active: true,
    isPopular: true,
    description: '7 usuarios totales (1 dueño + 6 buses). Bus adicional S/ 5.00/mes.',
    automationCode: 'KRONOS_EMP_ESTANDAR_6',
    sortOrder: 3,
  },
  {
    id: 'pkg_empresa_pro',
    name: 'Plan Pro',
    target: 'empresa',
    pricePen: 60,
    includedBuses: 10,
    extraBusFeePen: 5,
    billingDays: 30,
    active: true,
    isPopular: false,
    description: '11 usuarios totales (1 dueño + 10 buses). Bus adicional S/ 5.00/mes.',
    automationCode: 'KRONOS_EMP_PRO_10',
    sortOrder: 4,
  },
  {
    id: 'pkg_empresa_flota',
    name: 'Plan Flota',
    target: 'empresa',
    pricePen: 100,
    includedBuses: 20,
    extraBusFeePen: 5,
    billingDays: 30,
    active: true,
    isPopular: false,
    description: '21 usuarios totales (1 dueño + 20 buses). Bus adicional S/ 5.00/mes.',
    automationCode: 'KRONOS_EMP_FLOTA_20',
    sortOrder: 5,
  },
  {
    id: 'pkg_empresa_corp',
    name: 'Plan Corporativo',
    target: 'empresa',
    pricePen: 180,
    includedBuses: 40,
    extraBusFeePen: 5,
    billingDays: 30,
    active: true,
    isPopular: false,
    description: '41 usuarios totales (1 dueño + 40 buses). Bus adicional S/ 5.00/mes.',
    automationCode: 'KRONOS_EMP_CORP_40',
    sortOrder: 6,
  },
];

function roundCurrency(val: number): number {
  return roundMoney(Number.isFinite(val) ? val : 0);
}

export function computePackageBillingSummary(params: {
  company?: CompanyLicense | null;
  driverLicense?: DriverLicense | null;
  packages?: PricingPackage[];
  platformSettings?: PlatformSettingsConfig;
  activeBusesCount: number;
  target: PackageTarget;
}): PackageBillingSummary {
  const {company, driverLicense, packages = [], platformSettings, activeBusesCount, target} = params;
  const effectivePackages = packages.length > 0 ? packages : DEFAULT_PRICING_PACKAGES;
  const fallbackExtraFee = Number(platformSettings?.extraBusFeePen ?? 5);

  const explicitPkgId = company?.packageId || driverLicense?.packageId;
  const matchedPkg =
    (explicitPkgId ? effectivePackages.find((p) => p.id === explicitPkgId) : undefined) ||
    effectivePackages.find((p) => p.target === target && p.active) ||
    DEFAULT_PRICING_PACKAGES.find((p) => p.target === target)!;

  const packageName =
    company?.packageName || driverLicense?.packageName || matchedPkg.name;
  const includedBuses = Math.max(
    1,
    Math.round(
      company?.includedBuses ??
        driverLicense?.includedBuses ??
        matchedPkg.includedBuses ??
        (target === 'conductor' ? 1 : 3)
    )
  );
  const basePricePen = roundCurrency(
    company?.monthlyFeePen ??
      driverLicense?.monthlyFeePen ??
      matchedPkg.pricePen ??
      (target === 'conductor' ? 10 : 30)
  );
  const extraBusFeePen =
    target === 'conductor'
      ? 0
      : roundCurrency(
          company?.extraBusFeePen ??
            driverLicense?.extraBusFeePen ??
            matchedPkg.extraBusFeePen ??
            fallbackExtraFee
        );

  const safeActive = Math.max(0, Math.round(activeBusesCount));
  const purchasedExtra = Math.max(
    0,
    Math.round(company?.extraBusesPurchased ?? driverLicense?.extraBusesPurchased ?? 0)
  );
  const extraBuses =
    target === 'conductor' ? 0 : Math.max(purchasedExtra, Math.max(0, safeActive - includedBuses));
  const extraTotalPen = roundCurrency(extraBuses * extraBusFeePen);
  const totalMonthlyPen = roundCurrency(basePricePen + extraTotalPen);

  return {
    packageId: explicitPkgId || matchedPkg.id,
    packageName,
    includedBuses,
    activeBuses: safeActive,
    extraBuses,
    basePricePen,
    extraBusFeePen,
    extraTotalPen,
    totalMonthlyPen,
  };
}

export function computePlanQuotaStatus(params: {
  accountType: 'conductor' | 'empresa';
  company?: CompanyLicense | null;
  driverLicense?: DriverLicense | null;
  packages?: PricingPackage[];
  activeBusesCount: number;
  activeUsersCount: number;
  nowMs?: number;
}): PlanQuotaStatus {
  const {
    accountType,
    company,
    driverLicense,
    packages = [],
    activeBusesCount,
    activeUsersCount,
    nowMs = Date.now(),
  } = params;
  const effectivePackages = packages.length > 0 ? packages : DEFAULT_PRICING_PACKAGES;

  const compStatus = company ? computeCompanyLicenseStatus(company, nowMs) : null;
  const drvStatus = driverLicense ? computeDriverLicenseStatus(driverLicense, nowMs) : null;

  const licenseStatus: LicenseStatusInfo = (() => {
    if (accountType === 'empresa' && compStatus) {
      if (!drvStatus) return compStatus;
      if (compStatus.status === 'SUSPENDED' || drvStatus.status === 'SUSPENDED') {
        return compStatus.status === 'SUSPENDED' ? compStatus : drvStatus;
      }
      return compStatus.effectiveEndsAtMs >= drvStatus.effectiveEndsAtMs ? compStatus : drvStatus;
    }
    return (
      drvStatus || {
        active: true,
        status: 'TRIAL',
        daysRemaining: 7,
        effectiveEndsAtMs: nowMs + 7 * DAY_MS,
        inTrial: true,
      }
    );
  })();

  const hasPaidPackage = Boolean(
    company?.packageId ||
      driverLicense?.packageId ||
      company?.lastActivatedAtMs ||
      driverLicense?.lastActivatedAtMs ||
      (company && (company.subscriptionEndsAtMs || 0) > (company.trialEndsAtMs || 0) + 60_000) ||
      (driverLicense &&
        (driverLicense.subscriptionEndsAtMs || 0) > (driverLicense.trialEndsAtMs || 0) + 60_000)
  );

  const inTrial = licenseStatus.inTrial && !hasPaidPackage;
  const isSuspended = licenseStatus.status === 'SUSPENDED';
  const isExpired = !licenseStatus.active && !isSuspended;

  const explicitPkgId = company?.packageId || driverLicense?.packageId;
  const matchedPkg =
    (explicitPkgId ? effectivePackages.find((p) => p.id === explicitPkgId) : undefined) ||
    effectivePackages.find((p) => p.target === accountType && p.active) ||
    DEFAULT_PRICING_PACKAGES.find((p) => p.target === accountType)!;

  let includedPlanBuses = 1;
  let extraBuses = 0;
  let allowedBuses = 1;
  let allowedUsers = 1;
  let packageName = matchedPkg.name;

  if (inTrial) {
    includedPlanBuses = accountType === 'empresa' ? 3 : 1;
    extraBuses = 0;
    allowedBuses = includedPlanBuses;
    allowedUsers = accountType === 'empresa' ? 4 : 1;
    packageName =
      accountType === 'empresa'
        ? 'Prueba Gratuita 7 días (3 buses / 4 usuarios)'
        : 'Prueba Gratuita 7 días (1 bus)';
  } else {
    includedPlanBuses = Math.max(
      1,
      Math.round(
        company?.includedBuses ??
          driverLicense?.includedBuses ??
          matchedPkg.includedBuses ??
          (accountType === 'empresa' ? 3 : 1)
      )
    );
    extraBuses =
      accountType === 'conductor'
        ? 0
        : Math.max(
            0,
            Math.round(company?.extraBusesPurchased ?? driverLicense?.extraBusesPurchased ?? 0)
          );
    allowedBuses = accountType === 'conductor' ? 1 : includedPlanBuses + extraBuses;
    allowedUsers = accountType === 'conductor' ? 1 : allowedBuses + 1;
    packageName = company?.packageName || driverLicense?.packageName || matchedPkg.name;
  }

  const safeActiveBuses = Math.max(0, Math.round(activeBusesCount));
  const safeActiveUsers = Math.max(accountType === 'empresa' ? 1 : 0, Math.round(activeUsersCount));
  const exceedsPostTrialLimit =
    accountType === 'empresa' &&
    !inTrial &&
    (safeActiveBuses > allowedBuses || safeActiveUsers > allowedUsers);

  const canAddBus = licenseStatus.active && safeActiveBuses < allowedBuses;
  const canAddUser = licenseStatus.active && safeActiveUsers < allowedUsers;

  return {
    accountType,
    inTrial,
    isExpired,
    isSuspended,
    active: licenseStatus.active,
    daysRemaining: licenseStatus.daysRemaining,
    effectiveEndsAtMs: licenseStatus.effectiveEndsAtMs,
    includedPlanBuses,
    extraBuses,
    allowedBuses,
    allowedUsers,
    activeBuses: safeActiveBuses,
    activeUsers: safeActiveUsers,
    canAddBus,
    canAddUser,
    exceedsPostTrialLimit,
    packageId: explicitPkgId || matchedPkg.id,
    packageName,
  };
}

export function subscribePlatformSettings(
  onUpdate: (cfg: PlatformSettingsConfig) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'platform_settings/yape_plin';
  return onSnapshot(
    doc(db, 'platform_settings', 'yape_plin'),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(DEFAULT_PLATFORM_SETTINGS);
        return;
      }
      const d = snap.data();
      const rawPhone = String(d.providerWhatsapp || d.yapePhone || '');
      onUpdate({
        trialDays: Number(d.trialDays || 7),
        alertDaysBefore: Math.max(1, Math.min(29, Number(d.alertDaysBefore || 3))),
        publicAppUrl: String(d.publicAppUrl || ''),
        providerName: String(d.providerName || d.recipientName || 'Proveedor KRONOS'),
        providerWhatsapp: rawPhone,
        providerEmail: String(d.providerEmail || d.updatedByEmail || OWNER_ADMIN_EMAIL),
        driverMonthlyFeePen:
          typeof d.driverMonthlyFeePen === 'number' ? Number(d.driverMonthlyFeePen) : 10,
        extraBusFeePen: typeof d.extraBusFeePen === 'number' ? Number(d.extraBusFeePen) : 5,
        minOperationFeePen:
          typeof d.minOperationFeePen === 'number' ? Number(d.minOperationFeePen) : 2,
        billingPeriodDays:
          typeof d.billingPeriodDays === 'number' ? Number(d.billingPeriodDays) : 30,
        longPeriodsEnabled:
          d.longPeriodsEnabled === undefined ? true : Boolean(d.longPeriodsEnabled),
        quarterlyDiscountPct:
          typeof d.quarterlyDiscountPct === 'number' ? Number(d.quarterlyDiscountPct) : 10,
        annualDiscountPct:
          typeof d.annualDiscountPct === 'number' ? Number(d.annualDiscountPct) : 20,
        companyBasicFeePen:
          typeof d.companyBasicFeePen === 'number' ? Number(d.companyBasicFeePen) : 30,
        companyBasicBusLimit:
          typeof d.companyBasicBusLimit === 'number' ? Number(d.companyBasicBusLimit) : 3,
        companyProFeePen:
          typeof d.companyProFeePen === 'number' ? Number(d.companyProFeePen) : 60,
        companyProBusLimit:
          typeof d.companyProBusLimit === 'number' ? Number(d.companyProBusLimit) : 10,
        autoBillOnBusAdd: d.autoBillOnBusAdd === undefined ? true : Boolean(d.autoBillOnBusAdd),
        financeServerPen: typeof d.financeServerPen === 'number' ? Number(d.financeServerPen) : 20,
        financeFirebasePen: typeof d.financeFirebasePen === 'number' ? Number(d.financeFirebasePen) : 0,
        financeApisPeruPen: typeof d.financeApisPeruPen === 'number' ? Number(d.financeApisPeruPen) : 0,
        financeDomainPen: typeof d.financeDomainPen === 'number' ? Number(d.financeDomainPen) : 5,
        financeOtherPen: typeof d.financeOtherPen === 'number' ? Number(d.financeOtherPen) : 0,
        financeVarBusPen: typeof d.financeVarBusPen === 'number' ? Number(d.financeVarBusPen) : 0.5,
        financeCommissionPct:
          typeof d.financeCommissionPct === 'number' ? Number(d.financeCommissionPct) : 3.5,
        financeExchangeRate:
          typeof d.financeExchangeRate === 'number' ? Number(d.financeExchangeRate) : 3.75,
        updatedByEmail: String(d.updatedByEmail || ''),
        updatedAtMs: tsToMs(d.updatedAt),
      });
    },
    (error) => {
      const code = (error as {code?: string})?.code;
      if (code === 'permission-denied') {
        onUpdate(DEFAULT_PLATFORM_SETTINGS);
        return;
      }
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function savePlatformSettings(
  creatorEmail: string,
  config: PlatformSettingsConfig
): Promise<void> {
  const path = 'platform_settings/yape_plin';
  const cleanProviderWhatsapp = clampStr(config.providerWhatsapp || '', 24);
  const cleanProviderEmail = clampStr(
    (config.providerEmail || creatorEmail || OWNER_ADMIN_EMAIL).toLowerCase(),
    120,
    OWNER_ADMIN_EMAIL
  );
  const cleanProviderName = clampStr(config.providerName || 'Proveedor KRONOS', 80, 'Proveedor KRONOS');

  const payload: Record<string, unknown> = {
    yapePhone: cleanProviderWhatsapp,
    plinPhone: '',
    recipientName: cleanProviderName,
    monthlyFeePen: Math.max(
      1,
      Math.min(10000, roundCurrency(Number(config.companyProFeePen ?? 60)))
    ),
    trialDays: Math.max(1, Math.min(365, Math.round(Number(config.trialDays) || 7))),
    alertDaysBefore: Math.max(1, Math.min(29, Math.round(Number(config.alertDaysBefore) || 3))),
    publicAppUrl: clampStr(config.publicAppUrl || '', 240),
    yapeQrDataUrl: '',
    plinQrDataUrl: '',
    paymentNotes: '',
    providerName: cleanProviderName,
    providerWhatsapp: cleanProviderWhatsapp,
    providerEmail: cleanProviderEmail,
    driverMonthlyFeePen: Math.max(
      0,
      Math.min(10000, roundCurrency(Number(config.driverMonthlyFeePen ?? 10)))
    ),
    extraBusFeePen: Math.max(
      0,
      Math.min(5000, roundCurrency(Number(config.extraBusFeePen ?? 5)))
    ),
    minOperationFeePen: Math.max(
      0,
      Math.min(1000, roundCurrency(Number(config.minOperationFeePen ?? 2)))
    ),
    billingPeriodDays: Math.max(
      1,
      Math.min(365, Math.round(Number(config.billingPeriodDays ?? 30)))
    ),
    longPeriodsEnabled:
      config.longPeriodsEnabled === undefined ? true : Boolean(config.longPeriodsEnabled),
    quarterlyDiscountPct: Math.max(
      0,
      Math.min(80, roundCurrency(Number(config.quarterlyDiscountPct ?? 10)))
    ),
    annualDiscountPct: Math.max(
      0,
      Math.min(80, roundCurrency(Number(config.annualDiscountPct ?? 20)))
    ),
    companyBasicFeePen: Math.max(
      0,
      Math.min(10000, roundCurrency(Number(config.companyBasicFeePen ?? 30)))
    ),
    companyBasicBusLimit: Math.max(
      1,
      Math.min(500, Math.round(Number(config.companyBasicBusLimit ?? 3)))
    ),
    companyProFeePen: Math.max(
      0,
      Math.min(10000, roundCurrency(Number(config.companyProFeePen ?? 60)))
    ),
    companyProBusLimit: Math.max(
      1,
      Math.min(500, Math.round(Number(config.companyProBusLimit ?? 10)))
    ),
    autoBillOnBusAdd: config.autoBillOnBusAdd === undefined ? true : Boolean(config.autoBillOnBusAdd),
    financeServerPen: Math.max(0, roundCurrency(Number(config.financeServerPen ?? 20))),
    financeFirebasePen: Math.max(0, roundCurrency(Number(config.financeFirebasePen ?? 0))),
    financeApisPeruPen: Math.max(0, roundCurrency(Number(config.financeApisPeruPen ?? 0))),
    financeDomainPen: Math.max(0, roundCurrency(Number(config.financeDomainPen ?? 5))),
    financeOtherPen: Math.max(0, roundCurrency(Number(config.financeOtherPen ?? 0))),
    financeVarBusPen: Math.max(0, roundCurrency(Number(config.financeVarBusPen ?? 0.5))),
    financeCommissionPct: Math.max(
      0,
      Math.min(50, roundCurrency(Number(config.financeCommissionPct ?? 3.5)))
    ),
    financeExchangeRate: Math.max(
      0.5,
      Math.min(20, roundCurrency(Number(config.financeExchangeRate ?? 3.75)))
    ),
    updatedByEmail: clampStr(creatorEmail.toLowerCase(), 120, OWNER_ADMIN_EMAIL),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'platform_settings', 'yape_plin'), payload, {merge: false});
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribePricingPackages(
  onUpdate: (packages: PricingPackage[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'pricing_packages';
  return onSnapshot(
    collection(db, path),
    (snapshot) => {
      const list: PricingPackage[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        return {
          id: docSnap.id,
          name: String(d.name || 'Plan KRONOS'),
          target: d.target === 'conductor' ? 'conductor' : 'empresa',
          pricePen: Number(d.pricePen ?? 0),
          includedBuses: Math.max(1, Math.round(Number(d.includedBuses ?? 1))),
          extraBusFeePen: Number(d.extraBusFeePen ?? 0),
          billingDays: Math.max(1, Math.round(Number(d.billingDays ?? 30))),
          active: d.active === undefined ? true : Boolean(d.active),
          isPopular: Boolean(d.isPopular),
          description: d.description ? String(d.description) : undefined,
          automationCode: d.automationCode ? String(d.automationCode) : undefined,
          sortOrder: typeof d.sortOrder === 'number' ? Number(d.sortOrder) : 99,
          updatedByEmail: d.updatedByEmail ? String(d.updatedByEmail) : undefined,
          updatedAtMs: tsToMs(d.updatedAt),
        };
      });
      list.sort(
        (a, b) =>
          (a.sortOrder ?? 99) - (b.sortOrder ?? 99) ||
          a.target.localeCompare(b.target) ||
          a.pricePen - b.pricePen
      );
      onUpdate(list);
    },
    (error) => {
      const code = (error as {code?: string})?.code;
      if (code === 'permission-denied') {
        onUpdate([]);
        return;
      }
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function upsertPricingPackage(
  creatorEmail: string,
  pkg: Omit<PricingPackage, 'updatedAtMs' | 'updatedByEmail'>
): Promise<void> {
  const safeId = sanitizeId(pkg.id || `pkg_${pkg.target}_${Date.now().toString(36)}`);
  const path = `pricing_packages/${safeId}`;
  const docRef = doc(db, 'pricing_packages', safeId);
  const cleanCreator = clampStr(creatorEmail.toLowerCase(), 120, OWNER_ADMIN_EMAIL);

  const basePayload: Record<string, unknown> = {
    name: clampStr(pkg.name, 80, 'Plan KRONOS'),
    target: pkg.target === 'conductor' ? 'conductor' : 'empresa',
    pricePen: Math.max(0, Math.min(10000, roundCurrency(Number(pkg.pricePen) || 0))),
    includedBuses: Math.max(1, Math.min(500, Math.round(Number(pkg.includedBuses) || 1))),
    extraBusFeePen:
      pkg.target === 'conductor'
        ? 0
        : Math.max(0, Math.min(5000, roundCurrency(Number(pkg.extraBusFeePen) || 0))),
    billingDays: Math.max(1, Math.min(365, Math.round(Number(pkg.billingDays) || 30))),
    active: Boolean(pkg.active),
    isPopular: Boolean(pkg.isPopular),
    description: clampStr(pkg.description || '', 240),
    automationCode: clampStr(
      (pkg.automationCode || safeId).toUpperCase().replace(/[^A-Z0-9_-]/g, '_'),
      48
    ),
    sortOrder: Math.max(0, Math.min(999, Math.round(Number(pkg.sortOrder ?? 10)))),
    updatedByEmail: cleanCreator,
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      await updateDoc(docRef, basePayload);
    } else {
      await setDoc(docRef, {
        ...basePayload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deletePricingPackage(packageId: string): Promise<void> {
  const safeId = sanitizeId(packageId);
  const path = `pricing_packages/${safeId}`;
  try {
    await deleteDoc(doc(db, 'pricing_packages', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedDefaultPricingPackages(creatorEmail: string): Promise<void> {
  const cleanCreator = clampStr(creatorEmail.toLowerCase(), 120, OWNER_ADMIN_EMAIL);
  const batch = writeBatch(db);
  for (const pkg of DEFAULT_PRICING_PACKAGES) {
    const docRef = doc(db, 'pricing_packages', sanitizeId(pkg.id));
    batch.set(docRef, {
      name: pkg.name,
      target: pkg.target,
      pricePen: pkg.pricePen,
      includedBuses: pkg.includedBuses,
      extraBusFeePen: pkg.extraBusFeePen,
      billingDays: pkg.billingDays,
      active: pkg.active,
      isPopular: Boolean(pkg.isPopular),
      description: pkg.description || '',
      automationCode: pkg.automationCode || pkg.id.toUpperCase(),
      sortOrder: pkg.sortOrder ?? 1,
      updatedByEmail: cleanCreator,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'pricing_packages');
  }
}

export async function assignPackageToCompany(
  companyId: string,
  pkg: PricingPackage
): Promise<void> {
  const safeId = sanitizeId(companyId);
  const path = `companies/${safeId}`;
  try {
    const includedBuses = Math.max(1, Math.min(500, Math.round(pkg.includedBuses || 1)));
    await updateDoc(doc(db, 'companies', safeId), {
      packageId: sanitizeId(pkg.id),
      packageName: clampStr(pkg.name, 80, 'Plan Empresa'),
      includedBuses,
      extraBusesPurchased: 0,
      allowedUsers: includedBuses + 1,
      extraBusFeePen: Math.max(0, Math.min(5000, roundCurrency(pkg.extraBusFeePen || 0))),
      monthlyFeePen: Math.max(0, Math.min(10000, roundCurrency(pkg.pricePen || 0))),
      updatedAt: serverTimestamp(),
    });
    const actorEmail = (auth.currentUser?.email || '').trim().toLowerCase();
    if (actorEmail && auth.currentUser?.emailVerified) {
      await logAuditAction({
        quien: actorEmail,
        accion: 'ASIGNAR_PAQUETE_EMPRESA',
        objetivo: safeId,
        detalle: `Plan ${pkg.name} (${includedBuses} buses / ${includedBuses + 1} usuarios)`,
      }).catch(() => {});
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function assignPackageToDriver(
  uid: string,
  pkg: PricingPackage
): Promise<void> {
  const safeUid = sanitizeId(uid);
  const path = `driver_licenses/${safeUid}`;
  try {
    await updateDoc(doc(db, 'driver_licenses', safeUid), {
      packageId: sanitizeId(pkg.id),
      packageName: clampStr(pkg.name, 80, 'Plan Conductor'),
      includedBuses: 1,
      extraBusesPurchased: 0,
      allowedUsers: 1,
      extraBusFeePen: 0,
      monthlyFeePen: Math.max(0, Math.min(10000, roundCurrency(pkg.pricePen || 0))),
      updatedAt: serverTimestamp(),
    });
    const actorEmail = (auth.currentUser?.email || '').trim().toLowerCase();
    if (actorEmail && auth.currentUser?.emailVerified) {
      await logAuditAction({
        quien: actorEmail,
        accion: 'ASIGNAR_PAQUETE_CHOFER',
        objetivo: safeUid,
        detalle: `Plan ${pkg.name} (S/ ${pkg.pricePen.toFixed(2)})`,
      }).catch(() => {});
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- MULTI-COMPANY SaaS LICENSES ---

function generateActivationCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  for (let i = 0; i < 6; i++) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `KR${suffix}`;
}

function generateDriverCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  for (let i = 0; i < 6; i++) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `DR${suffix}`;
}

function mapCompanyDoc(id: string, d: Record<string, unknown>): CompanyLicense {
  return {
    id,
    companyName: String(d.companyName || ''),
    ruc: String(d.ruc || ''),
    ownerEmail: String(d.ownerEmail || '').toLowerCase(),
    ownerName: String(d.ownerName || ''),
    ownerPhone: String(d.ownerPhone || ''),
    activationCode: d.activationCode ? String(d.activationCode).toUpperCase() : undefined,
    buyerConfirmed: d.buyerConfirmed === undefined ? true : Boolean(d.buyerConfirmed),
    buyerConfirmedEmail: d.buyerConfirmedEmail
      ? String(d.buyerConfirmedEmail).toLowerCase()
      : undefined,
    buyerConfirmedAtMs: tsToMs(d.buyerConfirmedAt),
    monthlyFeePen: typeof d.monthlyFeePen === 'number' ? Number(d.monthlyFeePen) : 30,
    packageId: d.packageId ? String(d.packageId) : undefined,
    packageName: d.packageName ? String(d.packageName) : undefined,
    includedBuses: typeof d.includedBuses === 'number' ? Number(d.includedBuses) : undefined,
    extraBusesPurchased:
      typeof d.extraBusesPurchased === 'number' ? Number(d.extraBusesPurchased) : 0,
    allowedUsers: typeof d.allowedUsers === 'number' ? Number(d.allowedUsers) : undefined,
    extraBusFeePen: typeof d.extraBusFeePen === 'number' ? Number(d.extraBusFeePen) : undefined,
    billingExternalId: d.billingExternalId ? String(d.billingExternalId) : undefined,
    trialStartedAtMs: tsToMs(d.trialStartedAt),
    trialEndsAtMs: tsToMs(d.trialEndsAt),
    subscriptionEndsAtMs: tsToMs(d.subscriptionEndsAt),
    manualSuspended: Boolean(d.manualSuspended),
    suspensionReason: String(d.suspensionReason || ''),
    lastActivatedAtMs: tsToMs(d.lastActivatedAt) || undefined,
    lastActivatedPlanName: d.lastActivatedPlanName ? String(d.lastActivatedPlanName) : undefined,
    lastDriverInviteCode: d.lastDriverInviteCode ? String(d.lastDriverInviteCode) : undefined,
    pendingDowngradePackageId: d.pendingDowngradePackageId
      ? String(d.pendingDowngradePackageId)
      : undefined,
    pendingDowngradePackageName: d.pendingDowngradePackageName
      ? String(d.pendingDowngradePackageName)
      : undefined,
    pendingBusReduction:
      typeof d.pendingBusReduction === 'number' ? Number(d.pendingBusReduction) : undefined,
    renewalScheduledStartMs: tsToMs(d.renewalScheduledStart) || undefined,
    renewalScheduledEndMs: tsToMs(d.renewalScheduledEnd) || undefined,
    scheduledPlanId: d.scheduledPlanId ? String(d.scheduledPlanId) : undefined,
    scheduledPlanName: d.scheduledPlanName ? String(d.scheduledPlanName) : undefined,
    trialBlockedDuplicate:
      d.trialBlockedDuplicate === undefined ? undefined : Boolean(d.trialBlockedDuplicate),
    memberEmails: Array.isArray(d.memberEmails) ? d.memberEmails.map((e) => String(e).toLowerCase()) : [],
    createdByEmail: String(d.createdByEmail || '').toLowerCase(),
  };
}

export function subscribeCompanies(
  userEmail: string,
  isCreatorUser: boolean,
  onUpdate: (companies: CompanyLicense[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'companies';
  const normalized = userEmail.trim().toLowerCase();
  const q = isCreatorUser
    ? collection(db, path)
    : query(collection(db, path), where('memberEmails', 'array-contains', normalized));

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((docSnap) =>
        mapCompanyDoc(docSnap.id, docSnap.data() as Record<string, unknown>)
      );
      list.sort((a, b) => a.companyName.localeCompare(b.companyName));
      onUpdate(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createClientCompany(
  creatorEmail: string,
  input: {
    companyName: string;
    ruc?: string;
    ownerEmail?: string;
    ownerName: string;
    ownerPhone?: string;
    trialDays: number;
  }
): Promise<{companyId: string; activationCode: string}> {
  const cleanCompany = clampStr(input.companyName, 120);
  const cleanOwnerEmail = clampStr((input.ownerEmail || '').toLowerCase(), 120);
  const cleanOwnerName = clampStr(input.ownerName, 80);
  const cleanOwnerPhone = clampStr(input.ownerPhone || '', 24);
  if (cleanCompany.length < 2) throw new Error('Ingresa el nombre de la empresa compradora.');
  if (!cleanOwnerName) throw new Error('Ingresa el nombre del Dueño comprador.');

  const hasValidEmail = cleanOwnerEmail.length >= 5 && cleanOwnerEmail.includes('@');
  if (cleanOwnerEmail && !hasValidEmail) {
    throw new Error('El correo Google ingresado no es válido.');
  }
  const phoneDigits = cleanOwnerPhone.replace(/\D/g, '');
  if (!hasValidEmail && phoneDigits.length < 6) {
    throw new Error('Ingresa el Correo Google o el Número de Celular/SMS del Dueño comprador.');
  }

  const slug = cleanCompany
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  const companyId = sanitizeId(`emp_${slug || 'cliente'}_${Date.now().toString(36)}`);
  const activationCode = generateActivationCode();
  const trialDays = Math.max(1, Math.min(365, Math.round(Number(input.trialDays) || 7)));
  const nowMs = Date.now();
  const endMs = nowMs + trialDays * DAY_MS;
  const cleanCreator = clampStr(creatorEmail.toLowerCase(), 120, OWNER_ADMIN_EMAIL);

  const path = `companies/${companyId}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'companies', companyId), {
      companyName: cleanCompany,
      ruc: clampStr((input.ruc || '').replace(/\D/g, ''), 20),
      ownerEmail: hasValidEmail ? cleanOwnerEmail : '',
      ownerName: cleanOwnerName,
      ownerPhone: cleanOwnerPhone,
      activationCode,
      buyerConfirmed: false,
      buyerConfirmedEmail: '',
      monthlyFeePen: 50,
      trialStartedAt: Timestamp.fromMillis(nowMs),
      trialEndsAt: Timestamp.fromMillis(endMs),
      subscriptionEndsAt: Timestamp.fromMillis(endMs),
      manualSuspended: false,
      suspensionReason: '',
      memberEmails: hasValidEmail ? [cleanOwnerEmail] : [],
      createdByEmail: cleanCreator,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'activation_invites', activationCode), {
      companyId,
      companyName: cleanCompany,
      status: 'PENDING',
      expectedEmail: hasValidEmail ? cleanOwnerEmail : '',
      claimedByEmail: '',
      createdByEmail: cleanCreator,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return {companyId, activationCode};
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function ensureSelfCompanyForOwner(
  user: User,
  details: {
    companyName: string;
    ruc?: string;
    ownerName: string;
    ownerPhone?: string;
    trialDays?: number;
    trialBlockedDuplicate?: boolean;
  }
): Promise<CompanyLicense | null> {
  const email = (user.email || '').trim().toLowerCase();
  if (!email || !user.uid || email === OWNER_ADMIN_EMAIL) return null;

  const cleanCompany = clampMinStr(details.companyName, 2, 120, `Flota ${email.split('@')[0]}`);
  const cleanOwnerName = clampMinStr(
    details.ownerName || user.displayName || email.split('@')[0],
    1,
    80,
    'Responsable Empresa'
  );
  const cleanPhone = clampStr(details.ownerPhone || '', 24);
  const cleanRuc = clampStr((details.ruc || '').replace(/\D/g, ''), 20);
  const companyId = sanitizeId(`emp_self_${user.uid.slice(0, 28)}`);
  const docRef = doc(db, 'companies', companyId);

  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      return mapCompanyDoc(snap.id, snap.data() as Record<string, unknown>);
    }

    const isBlockedDup = Boolean(details.trialBlockedDuplicate);
    const trialDays = Math.max(1, Math.min(7, Math.round(Number(details.trialDays) || 7)));
    const nowMs = Date.now();
    const endMs = isBlockedDup ? nowMs - 60_000 : nowMs + trialDays * DAY_MS;

    await setDoc(docRef, {
      companyName: cleanCompany,
      ruc: cleanRuc,
      ownerEmail: email,
      ownerName: cleanOwnerName,
      ...(isBlockedDup ? {trialBlockedDuplicate: true} : {}),
      ownerPhone: cleanPhone,
      activationCode: '',
      buyerConfirmed: true,
      buyerConfirmedEmail: email,
      buyerConfirmedAt: serverTimestamp(),
      monthlyFeePen: 50,
      trialStartedAt: Timestamp.fromMillis(nowMs),
      trialEndsAt: Timestamp.fromMillis(endMs),
      subscriptionEndsAt: Timestamp.fromMillis(endMs),
      manualSuspended: false,
      suspensionReason: '',
      memberEmails: [email],
      createdByEmail: email,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await updateMyDriverProfile(user.uid, {
      accountType: 'empresa',
      companyId,
      companyName: cleanCompany,
      ruc: cleanRuc,
      phone: cleanPhone || undefined,
      displayName: cleanOwnerName,
      busName: cleanCompany,
    }).catch(() => {});

    return {
      id: companyId,
      companyName: cleanCompany,
      ruc: cleanRuc,
      ownerEmail: email,
      ownerName: cleanOwnerName,
      ownerPhone: cleanPhone,
      buyerConfirmed: true,
      buyerConfirmedEmail: email,
      trialStartedAtMs: nowMs,
      trialEndsAtMs: endMs,
      subscriptionEndsAtMs: endMs,
      manualSuspended: false,
      suspensionReason: '',
      memberEmails: [email],
      createdByEmail: email,
    };
  } catch (error) {
    console.warn('No se pudo crear empresa propia:', error);
    return null;
  }
}

export async function confirmCompanyPurchase(params: {
  user: User;
  enteredEmail: string;
  activationCode: string;
  existingCompany?: CompanyLicense | null;
}): Promise<{companyId: string; companyName: string}> {
  const userEmail = (params.user.email || '').trim().toLowerCase();
  const enteredEmail = params.enteredEmail.trim().toLowerCase();
  const code = params.activationCode
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');

  if (!userEmail) {
    throw new Error('Debes iniciar sesión con tu cuenta antes de activar.');
  }
  if (!enteredEmail || enteredEmail !== userEmail) {
    throw new Error(
      `El correo ingresado (${enteredEmail || 'vacío'}) debe coincidir con tu sesión Google (${userEmail}).`
    );
  }
  if (code.length < 6) {
    throw new Error('Ingresa el código de confirmación enviado por el creador (ej. KRXXXXXX).');
  }

  const inviteRef = doc(db, 'activation_invites', code);
  let inviteSnap;
  try {
    inviteSnap = await getDoc(inviteRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `activation_invites/${code}`);
  }

  if (inviteSnap.exists()) {
    const inv = inviteSnap.data() as {
      companyId?: string;
      companyName?: string;
      status?: string;
      expectedEmail?: string;
    };
    const targetCompanyId = String(inv.companyId || '');
    const targetCompanyName = String(inv.companyName || 'Tu Empresa');
    const expectedEmail = String(inv.expectedEmail || '').trim().toLowerCase();

    if (inv.status !== 'PENDING') {
      throw new Error('Este código de confirmación ya fue utilizado anteriormente.');
    }
    if (expectedEmail && expectedEmail !== userEmail) {
      throw new Error(
        `Este código fue asignado para ${expectedEmail}. Inicia sesión con esa cuenta Google.`
      );
    }
    if (!targetCompanyId) {
      throw new Error('El código no está vinculado a ninguna empresa.');
    }

    const companyRef = doc(db, 'companies', targetCompanyId);
    const batch = writeBatch(db);
    batch.update(inviteRef, {
      status: 'CLAIMED',
      claimedByEmail: userEmail,
      updatedAt: serverTimestamp(),
    });

    if (expectedEmail) {
      batch.update(companyRef, {
        buyerConfirmed: true,
        buyerConfirmedEmail: userEmail,
        buyerConfirmedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(companyRef, {
        ownerEmail: userEmail,
        memberEmails: [userEmail],
        buyerConfirmed: true,
        buyerConfirmedEmail: userEmail,
        buyerConfirmedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
      return {companyId: targetCompanyId, companyName: targetCompanyName};
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `companies/${targetCompanyId}`);
    }
  }

  // Fallback para empresas creadas previamente con correo pre-asignado sin invite doc
  if (params.existingCompany && params.existingCompany.ownerEmail.toLowerCase() === userEmail) {
    if (
      params.existingCompany.activationCode &&
      params.existingCompany.activationCode.toUpperCase() !== code
    ) {
      throw new Error('Código de confirmación incorrecto. Verifica el mensaje del creador.');
    }
    const companyRef = doc(db, 'companies', sanitizeId(params.existingCompany.id));
    try {
      await updateDoc(companyRef, {
        buyerConfirmed: true,
        buyerConfirmedEmail: userEmail,
        buyerConfirmedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return {
        companyId: params.existingCompany.id,
        companyName: params.existingCompany.companyName,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `companies/${params.existingCompany.id}`);
    }
  }

  throw new Error('Código de confirmación no encontrado. Solicita el código correcto al desarrollador.');
}

async function syncOwnerDriverLicensesForCompany(
  company: CompanyLicense,
  fields: Record<string, unknown>
): Promise<void> {
  const cleanOwnerEmail = (company.ownerEmail || '').trim().toLowerCase();
  const safeId = sanitizeId(company.id);
  const matchedRefs = new Map<string, ReturnType<typeof doc>>();

  try {
    const byCompanySnap = await getDocs(
      query(collection(db, 'driver_licenses'), where('companyId', '==', safeId))
    );
    for (const d of byCompanySnap.docs) {
      const data = d.data() as Record<string, unknown>;
      const docEmail = String(data.email || '').trim().toLowerCase();
      if (data.accountType === 'empresa' || (cleanOwnerEmail && docEmail === cleanOwnerEmail)) {
        matchedRefs.set(d.id, d.ref);
      }
    }
  } catch {
    // ignore secondary query error
  }

  if (cleanOwnerEmail) {
    try {
      const byEmailSnap = await getDocs(
        query(collection(db, 'driver_licenses'), where('email', '==', cleanOwnerEmail))
      );
      for (const d of byEmailSnap.docs) {
        matchedRefs.set(d.id, d.ref);
      }
    } catch {
      // ignore secondary query error
    }
  }

  if (matchedRefs.size === 0) return;
  await Promise.all(
    [...matchedRefs.values()].map((ref) => updateDoc(ref, fields).catch(() => {}))
  );
}

export async function toggleCompanySuspension(
  company: CompanyLicense,
  suspend: boolean,
  reason?: string
): Promise<void> {
  const safeId = sanitizeId(company.id);
  const path = `companies/${safeId}`;
  const cleanReason = suspend
    ? clampStr(reason || 'Acceso suspendido por el administrador de KRONOS.', 200)
    : '';
  try {
    await updateDoc(doc(db, 'companies', safeId), {
      manualSuspended: suspend,
      suspensionReason: cleanReason,
      updatedAt: serverTimestamp(),
    });
    await syncOwnerDriverLicensesForCompany(company, {
      manualSuspended: suspend,
      suspensionReason: cleanReason,
      updatedAt: serverTimestamp(),
    });
    const actorEmail = (auth.currentUser?.email || '').trim().toLowerCase();
    if (actorEmail && auth.currentUser?.emailVerified) {
      await logAuditAction({
        quien: actorEmail,
        accion: suspend ? 'SUSPENDER_EMPRESA' : 'REACTIVAR_EMPRESA',
        objetivo: company.companyName || safeId,
        detalle: suspend ? clampStr(reason || 'Suspensión manual', 200) : 'Empresa reactivada',
      }).catch(() => {});
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function extendCompanyDays(
  company: CompanyLicense,
  extraDays: number
): Promise<void> {
  const safeId = sanitizeId(company.id);
  const path = `companies/${safeId}`;
  const baseMs = Math.max(Date.now(), company.subscriptionEndsAtMs || 0, company.trialEndsAtMs || 0);
  const nextEndMs = baseMs + Math.max(1, extraDays) * DAY_MS;
  const planName = clampStr(company.packageName || 'Plan Empresa', 80);
  try {
    await updateDoc(doc(db, 'companies', safeId), {
      subscriptionEndsAt: Timestamp.fromMillis(nextEndMs),
      manualSuspended: false,
      suspensionReason: '',
      lastActivatedAt: serverTimestamp(),
      lastActivatedPlanName: planName,
      updatedAt: serverTimestamp(),
    });
    await syncOwnerDriverLicensesForCompany(company, {
      subscriptionEndsAt: Timestamp.fromMillis(nextEndMs),
      manualSuspended: false,
      suspensionReason: '',
      lastActivatedAt: serverTimestamp(),
      lastActivatedPlanName: planName,
      renewalRequestedAt: deleteField(),
      renewalNote: '',
      updatedAt: serverTimestamp(),
    });
    const actorEmail = (auth.currentUser?.email || '').trim().toLowerCase();
    if (actorEmail && auth.currentUser?.emailVerified) {
      await logAuditAction({
        quien: actorEmail,
        accion: 'EXTENDER_DIAS_EMPRESA',
        objetivo: company.companyName || safeId,
        detalle: `+${Math.max(1, Math.round(extraDays))} días otorgados manualmente.`,
      }).catch(() => {});
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteClientCompany(companyId: string, activationCode?: string): Promise<void> {
  const safeId = sanitizeId(companyId);
  const path = `companies/${safeId}`;
  try {
    await deleteDoc(doc(db, 'companies', safeId));
    if (activationCode && /^[a-zA-Z0-9_-]{6,24}$/.test(activationCode)) {
      await deleteDoc(doc(db, 'activation_invites', activationCode)).catch(() => {});
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateCompanyMemberEmails(
  company: CompanyLicense,
  extraEmails: string[]
): Promise<void> {
  const safeId = sanitizeId(company.id);
  const path = `companies/${safeId}`;
  const cleanOwner = company.ownerEmail.trim().toLowerCase();
  const nextMembers = Array.from(
    new Set(
      [cleanOwner, ...extraEmails.map((e) => e.trim().toLowerCase())].filter(
        (e) => e.length >= 5 && e.includes('@')
      )
    )
  ).slice(0, 50);

  try {
    await updateDoc(doc(db, 'companies', safeId), {
      memberEmails: nextMembers,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- GMAIL ACCESS REQUESTS (7-DAY PROVIDER AUTHORIZATION) ---

function mapAccessRequestDoc(id: string, d: Record<string, unknown>): AccessRequest {
  const rawStatus = String(d.status || 'PENDING').toUpperCase();
  const status: AccessRequest['status'] =
    rawStatus === 'APPROVED' || rawStatus === 'REJECTED' ? rawStatus : 'PENDING';
  return {
    uid: String(d.uid || id),
    email: String(d.email || '').toLowerCase(),
    displayName: String(d.displayName || 'Usuario Gmail'),
    companyName: d.companyName ? String(d.companyName) : undefined,
    phone: d.phone ? String(d.phone) : undefined,
    notes: d.notes ? String(d.notes) : undefined,
    status,
    grantedDays: typeof d.grantedDays === 'number' ? d.grantedDays : undefined,
    companyId: d.companyId ? String(d.companyId) : undefined,
    grantedByEmail: d.grantedByEmail ? String(d.grantedByEmail).toLowerCase() : undefined,
    grantedAtMs: tsToMs(d.grantedAt),
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt),
  };
}

export function subscribeAccessRequests(
  userUid: string,
  isCreatorUser: boolean,
  onUpdate: (requests: AccessRequest[]) => void,
  onError?: (err: Error) => void
): () => void {
  if (isCreatorUser) {
    const path = 'access_requests';
    return onSnapshot(
      collection(db, path),
      (snapshot) => {
        const list = snapshot.docs.map((docSnap) =>
          mapAccessRequestDoc(docSnap.id, docSnap.data() as Record<string, unknown>)
        );
        list.sort((a, b) => {
          const order = {PENDING: 0, APPROVED: 1, REJECTED: 2};
          const diff = order[a.status] - order[b.status];
          if (diff !== 0) return diff;
          return (b.updatedAtMs || 0) - (a.updatedAtMs || 0);
        });
        onUpdate(list);
      },
      (error) => {
        if (onError) onError(error);
        else handleFirestoreError(error, OperationType.LIST, path);
      }
    );
  }

  const safeUid = sanitizeId(userUid);
  const path = `access_requests/${safeUid}`;
  return onSnapshot(
    doc(db, 'access_requests', safeUid),
    (snap) => {
      if (!snap.exists()) {
        onUpdate([]);
        return;
      }
      onUpdate([mapAccessRequestDoc(snap.id, snap.data() as Record<string, unknown>)]);
    },
    (error) => {
      const code = (error as {code?: string})?.code;
      if (code === 'permission-denied') {
        onUpdate([]);
        return;
      }
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function upsertMyAccessRequest(
  user: User,
  details?: {
    displayName?: string;
    companyName?: string;
    phone?: string;
    notes?: string;
  }
): Promise<void> {
  const email = (user.email || '').trim().toLowerCase();
  if (!email || !user.emailVerified) return;
  const safeUid = sanitizeId(user.uid);
  const path = `access_requests/${safeUid}`;
  const docRef = doc(db, 'access_requests', safeUid);

  try {
    const snap = await getDoc(docRef);
    const cleanName = clampStr(
      details?.displayName || user.displayName || email.split('@')[0] || 'Usuario Gmail',
      80,
      'Usuario Gmail'
    );
    const cleanCompany = clampStr(details?.companyName || '', 120);
    const cleanPhone = clampStr(details?.phone || '', 24);
    const cleanNotes = clampStr(details?.notes || '', 240);

    if (!snap.exists()) {
      await setDoc(docRef, {
        uid: safeUid,
        email,
        displayName: cleanName,
        companyName: cleanCompany,
        phone: cleanPhone,
        notes: cleanNotes,
        status: 'PENDING',
        grantedDays: 0,
        companyId: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return;
    }

    const existing = snap.data() as Record<string, unknown>;
    if (existing.status === 'PENDING' && details) {
      await updateDoc(docRef, {
        displayName: cleanName,
        companyName: cleanCompany,
        phone: cleanPhone,
        notes: cleanNotes,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function approveAccessRequestWithDays(
  creatorEmail: string,
  req: AccessRequest,
  days = 7,
  existingCompanies: CompanyLicense[] = []
): Promise<{companyId: string; companyName: string; days: number}> {
  const cleanDays = Math.max(1, Math.min(365, Math.round(Number(days) || 7)));
  const cleanCreator = clampStr(creatorEmail.toLowerCase(), 120, OWNER_ADMIN_EMAIL);
  const targetEmail = clampStr(req.email.toLowerCase(), 120);
  if (!targetEmail || !targetEmail.includes('@')) {
    throw new Error('La solicitud no tiene un correo Gmail válido.');
  }

  const nowMs = Date.now();
  const existingCompany = existingCompanies.find(
    (c) => c.ownerEmail.toLowerCase() === targetEmail
  );

  const reqRef = doc(db, 'access_requests', sanitizeId(req.uid));
  const batch = writeBatch(db);

  let targetCompanyId: string;
  let targetCompanyName: string;

  if (existingCompany) {
    targetCompanyId = sanitizeId(existingCompany.id);
    targetCompanyName = existingCompany.companyName;
    const baseMs = Math.max(
      nowMs,
      existingCompany.subscriptionEndsAtMs || 0,
      existingCompany.trialEndsAtMs || 0
    );
    const nextEndMs = baseMs + cleanDays * DAY_MS;
    const nextMembers = Array.from(
      new Set([targetEmail, ...(existingCompany.memberEmails || []).map((e) => e.toLowerCase())])
    ).slice(0, 50);

    batch.update(doc(db, 'companies', targetCompanyId), {
      buyerConfirmed: true,
      buyerConfirmedEmail: targetEmail,
      buyerConfirmedAt: serverTimestamp(),
      trialEndsAt: Timestamp.fromMillis(nextEndMs),
      subscriptionEndsAt: Timestamp.fromMillis(nextEndMs),
      manualSuspended: false,
      suspensionReason: '',
      memberEmails: nextMembers,
      updatedAt: serverTimestamp(),
    });
  } else {
    const rawCompanyName = clampStr(
      req.companyName || `Flota ${req.displayName || targetEmail.split('@')[0]}`,
      120,
      'Empresa KRONOS'
    );
    targetCompanyName = rawCompanyName;
    const slug = rawCompanyName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 36);
    targetCompanyId = sanitizeId(`emp_${slug || 'gmail'}_${Date.now().toString(36)}`);
    const endMs = nowMs + cleanDays * DAY_MS;

    batch.set(doc(db, 'companies', targetCompanyId), {
      companyName: rawCompanyName,
      ruc: '',
      ownerEmail: targetEmail,
      ownerName: clampStr(req.displayName || targetEmail.split('@')[0], 80, 'Usuario Gmail'),
      ownerPhone: clampStr(req.phone || '', 24),
      activationCode: '',
      buyerConfirmed: true,
      buyerConfirmedEmail: targetEmail,
      buyerConfirmedAt: serverTimestamp(),
      monthlyFeePen: 50,
      trialStartedAt: Timestamp.fromMillis(nowMs),
      trialEndsAt: Timestamp.fromMillis(endMs),
      subscriptionEndsAt: Timestamp.fromMillis(endMs),
      manualSuspended: false,
      suspensionReason: '',
      memberEmails: [targetEmail],
      createdByEmail: cleanCreator,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.update(reqRef, {
    status: 'APPROVED',
    grantedDays: cleanDays,
    companyId: targetCompanyId,
    grantedByEmail: cleanCreator,
    grantedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return {companyId: targetCompanyId, companyName: targetCompanyName, days: cleanDays};
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `access_requests/${req.uid}`);
  }
}

export async function rejectAccessRequest(
  creatorEmail: string,
  uid: string,
  reason?: string
): Promise<void> {
  const safeUid = sanitizeId(uid);
  const path = `access_requests/${safeUid}`;
  try {
    await updateDoc(doc(db, 'access_requests', safeUid), {
      status: 'REJECTED',
      notes: clampStr(reason || 'Solicitud no autorizada. Comunícate con el proveedor.', 240),
      grantedByEmail: clampStr(creatorEmail.toLowerCase(), 120, OWNER_ADMIN_EMAIL),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAccessRequest(uid: string): Promise<void> {
  const safeUid = sanitizeId(uid);
  const path = `access_requests/${safeUid}`;
  try {
    await deleteDoc(doc(db, 'access_requests', safeUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- OWNER DESIGNATION (Legacy primary owner support) ---

export function subscribeOwnerDesignation(
  isCreatorUser: boolean,
  onUpdate: (designation: OwnerDesignation | null) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'owner_designation/primary';
  return onSnapshot(
    doc(db, 'owner_designation', 'primary'),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      const data = snap.data();
      onUpdate({
        ownerEmail: String(data.ownerEmail || '').toLowerCase(),
        ownerName: String(data.ownerName || ''),
        assignedByEmail: String(data.assignedByEmail || '').toLowerCase(),
      });
    },
    (error) => {
      const code = (error as {code?: string})?.code;
      if (!isCreatorUser && code === 'permission-denied') {
        onUpdate(null);
        return;
      }
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function upsertOwnerDesignation(
  creatorEmail: string,
  creatorUid: string,
  ownerEmail: string,
  ownerName: string,
  allBuses: BusUnit[],
  currentGrants: AccessGrant[]
): Promise<void> {
  const normalizedOwner = clampStr(ownerEmail.toLowerCase(), 120);
  const normalizedCreator = clampStr(creatorEmail.toLowerCase(), 120, OWNER_ADMIN_EMAIL);
  if (normalizedOwner.length < 5 || !normalizedOwner.includes('@')) {
    throw new Error('Ingresa un correo Google válido para el Dueño.');
  }
  const cleanName = clampStr(ownerName, 80);
  if (!cleanName) {
    throw new Error('Ingresa el nombre del Dueño.');
  }

  const path = 'owner_designation/primary';
  const docRef = doc(db, 'owner_designation', 'primary');
  try {
    const existingSnap = await getDoc(docRef);
    if (existingSnap.exists()) {
      await updateDoc(docRef, {
        ownerEmail: normalizedOwner,
        ownerName: cleanName,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        ownerEmail: normalizedOwner,
        ownerName: cleanName,
        assignedByEmail: normalizedCreator,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await syncAllBusesToFirestore(allBuses, creatorUid, currentGrants, normalizedCreator, normalizedOwner);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function clearOwnerDesignation(
  creatorUid: string,
  creatorEmail: string,
  allBuses: BusUnit[],
  currentGrants: AccessGrant[]
): Promise<void> {
  const path = 'owner_designation/primary';
  try {
    await deleteDoc(doc(db, 'owner_designation', 'primary'));
    await syncAllBusesToFirestore(allBuses, creatorUid, currentGrants, creatorEmail, '');
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- ACCESS GRANTS (Scoped to Creator or Company Owner) ---

function mapGrantDoc(id: string, data: Record<string, unknown>): AccessGrant {
  return {
    id,
    email: String(data.email || '').toLowerCase(),
    displayName: String(data.displayName || ''),
    role: (data.role as UserRole) || 'chofer',
    active: Boolean(data.active),
    canScan: Boolean(data.canScan),
    canViewControl: Boolean(data.canViewControl),
    canExportGarita: Boolean(data.canExportGarita),
    canSendWhatsapp: Boolean(data.canSendWhatsapp),
    canEditRoster: Boolean(data.canEditRoster),
    canManageBuses: Boolean(data.canManageBuses),
    allowedBusIds: Array.isArray(data.allowedBusIds) ? data.allowedBusIds.map(String) : [],
    companyId: data.companyId ? String(data.companyId) : undefined,
    companyOwnerEmail: data.companyOwnerEmail ? String(data.companyOwnerEmail).toLowerCase() : undefined,
    driverInviteCode: data.driverInviteCode ? String(data.driverInviteCode).toUpperCase() : undefined,
    ownerUid: String(data.ownerUid || ''),
  };
}

// --- PER-BUS DRIVER INVITES (Claves rápidas generadas por Dueño o Creador) ---

function mapDriverInviteDoc(id: string, d: Record<string, unknown>): DriverInvite {
  return {
    inviteCode: String(d.inviteCode || id).toUpperCase(),
    companyId: String(d.companyId || ''),
    companyOwnerEmail: String(d.companyOwnerEmail || '').toLowerCase(),
    companyName: String(d.companyName || ''),
    busId: String(d.busId || ''),
    busPlate: String(d.busPlate || ''),
    driverName: String(d.driverName || ''),
    driverDni: d.driverDni ? String(d.driverDni) : undefined,
    driverLicense: d.driverLicense ? String(d.driverLicense) : undefined,
    driverPhone: d.driverPhone ? String(d.driverPhone) : undefined,
    route: d.route ? String(d.route) : undefined,
    expectedEmail: d.expectedEmail ? String(d.expectedEmail).toLowerCase() : undefined,
    status: d.status === 'CLAIMED' ? 'CLAIMED' : 'PENDING',
    claimedByEmail: d.claimedByEmail ? String(d.claimedByEmail).toLowerCase() : undefined,
    ownerUid: String(d.ownerUid || ''),
  };
}

export function subscribeDriverInvites(
  userEmail: string,
  isCreatorUser: boolean,
  onUpdate: (invites: DriverInvite[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'driver_invites';
  const normalized = userEmail.trim().toLowerCase();
  const q = isCreatorUser
    ? collection(db, path)
    : query(collection(db, path), where('companyOwnerEmail', '==', normalized));

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) =>
        mapDriverInviteDoc(d.id, d.data() as Record<string, unknown>)
      );
      list.sort((a, b) => a.status.localeCompare(b.status) || a.busPlate.localeCompare(b.busPlate));
      onUpdate(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createDriverInvite(params: {
  actorUid: string;
  company: CompanyLicense;
  bus: BusUnit;
  driverName: string;
  driverDni?: string;
  driverLicense?: string;
  driverPhone?: string;
  route?: string;
  expectedEmail?: string;
}): Promise<DriverInvite> {
  const inviteCode = generateDriverCode();
  const cleanCompanyOwner = clampStr(params.company.ownerEmail.toLowerCase(), 120);
  if (!cleanCompanyOwner || cleanCompanyOwner.length < 5) {
    throw new Error('La empresa debe tener un correo de responsable confirmado para registrar conductores.');
  }
  const cleanDriverName = clampStr(params.driverName || params.bus.driverName, 80, 'Conductor');
  const cleanExpectedEmail = clampStr((params.expectedEmail || '').toLowerCase(), 120);
  if (cleanExpectedEmail && (cleanExpectedEmail.length < 5 || !cleanExpectedEmail.includes('@'))) {
    throw new Error('El correo del conductor no es válido.');
  }

  const path = `driver_invites/${inviteCode}`;
  const cleanDni = clampStr((params.driverDni || '').replace(/\D/g, ''), 16);
  const cleanLicense = clampStr(params.driverLicense || '', 30);
  const cleanPhone = clampStr(params.driverPhone || '', 24);
  const cleanRoute = clampStr(params.route || params.bus.route || '', 120);

  const payload: Record<string, unknown> = {
    inviteCode,
    companyId: sanitizeId(params.company.id),
    companyOwnerEmail: cleanCompanyOwner,
    companyName: clampStr(params.company.companyName, 120, 'Empresa'),
    busId: sanitizeId(params.bus.id),
    busPlate: clampStr(params.bus.plate.toUpperCase(), 20, 'BUS-01'),
    driverName: cleanDriverName,
    expectedEmail: cleanExpectedEmail,
    status: 'PENDING' as const,
    claimedByEmail: '',
    ownerUid: sanitizeId(params.actorUid),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanDni) payload.driverDni = cleanDni;
  if (cleanLicense) payload.driverLicense = cleanLicense;
  if (cleanPhone) payload.driverPhone = cleanPhone;
  if (cleanRoute) payload.route = cleanRoute;

  try {
    await setDoc(doc(db, 'driver_invites', inviteCode), payload);
    return {
      inviteCode,
      companyId: String(payload.companyId),
      companyOwnerEmail: String(payload.companyOwnerEmail),
      companyName: String(payload.companyName),
      busId: String(payload.busId),
      busPlate: String(payload.busPlate),
      driverName: cleanDriverName,
      driverDni: cleanDni || undefined,
      driverLicense: cleanLicense || undefined,
      driverPhone: cleanPhone || undefined,
      route: cleanRoute || undefined,
      expectedEmail: cleanExpectedEmail || undefined,
      status: 'PENDING',
      ownerUid: String(payload.ownerUid),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteDriverInvite(inviteCode: string): Promise<void> {
  const safeCode = sanitizeId(inviteCode.trim().toUpperCase());
  const path = `driver_invites/${safeCode}`;
  try {
    await deleteDoc(doc(db, 'driver_invites', safeCode));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function claimDriverKey(params: {
  user: User;
  inviteCode: string;
}): Promise<{busId: string; busPlate: string; companyId: string; companyName: string}> {
  const userEmail = (params.user.email || '').trim().toLowerCase();
  const code = params.inviteCode
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');

  if (!userEmail) {
    throw new Error('Debes iniciar sesión con tu cuenta antes de vincular la clave.');
  }
  if (code.length < 6) {
    throw new Error('Ingresa la clave de conductor entregada por tu empresa (ej. DRXXXXXX).');
  }

  const inviteRef = doc(db, 'driver_invites', code);
  let inviteSnap;
  try {
    inviteSnap = await getDoc(inviteRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `driver_invites/${code}`);
  }

  if (!inviteSnap.exists()) {
    throw new Error('Clave de conductor no encontrada. Pídele a tu Empresa una clave válida.');
  }

  const inv = mapDriverInviteDoc(inviteSnap.id, inviteSnap.data() as Record<string, unknown>);
  if (inv.status !== 'PENDING') {
    throw new Error('Esta clave de conductor ya fue utilizada. Solicita una nueva a tu Empresa.');
  }
  if (inv.expectedEmail && inv.expectedEmail !== userEmail) {
    throw new Error(
      `Esta clave fue asignada exclusivamente para ${inv.expectedEmail}. Inicia sesión con ese correo.`
    );
  }

  await ensureDriverTrialOnLogin(params.user, 7, {
    accountType: 'conductor',
    companyId: inv.companyId,
    companyName: inv.companyName,
  }).catch(() => null);

  const busRef = doc(db, 'buses', sanitizeId(inv.busId));
  const companyRef = doc(db, 'companies', sanitizeId(inv.companyId));
  const grantId = emailToGrantId(userEmail);
  const grantRef = doc(db, 'access_grants', grantId);

  let busSnap;
  let companySnap;
  let grantSnap;
  try {
    [busSnap, companySnap, grantSnap] = await Promise.all([
      getDoc(busRef),
      getDoc(companyRef),
      getDoc(grantRef),
    ]);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `buses/${inv.busId}`);
  }

  if (!busSnap.exists() || !companySnap.exists()) {
    throw new Error('El bus o la empresa asociada a esta clave ya no existen.');
  }

  const existingBus = busSnap.data() as Record<string, unknown>;
  const existingCompany = companySnap.data() as Record<string, unknown>;

  const currentMembers = Array.isArray(existingCompany.memberEmails)
    ? existingCompany.memberEmails.map((e) => String(e).toLowerCase())
    : [];
  const nextMembers = Array.from(
    new Set([inv.companyOwnerEmail, userEmail, ...currentMembers])
  ).slice(0, 50);

  const currentBusAllowed = Array.isArray(existingBus.allowedEmails)
    ? existingBus.allowedEmails.map((e) => String(e).toLowerCase())
    : [];
  const nextBusAllowed = Array.from(
    new Set([OWNER_ADMIN_EMAIL, inv.companyOwnerEmail, userEmail, ...currentBusAllowed])
  ).slice(0, 50);

  const batch = writeBatch(db);
  batch.update(inviteRef, {
    status: 'CLAIMED',
    claimedByEmail: userEmail,
    updatedAt: serverTimestamp(),
  });
  batch.update(companyRef, {
    memberEmails: nextMembers,
    lastDriverInviteCode: code,
    updatedAt: serverTimestamp(),
  });
  batch.update(busRef, {
    allowedEmails: nextBusAllowed,
    driverEmail: clampStr(
      String(existingBus.driverEmail || userEmail).trim().toLowerCase() || userEmail,
      120
    ),
    lastDriverInviteCode: code,
    updatedAt: serverTimestamp(),
  });

  const baseGrantFields = {
    email: userEmail,
    displayName: clampStr(inv.driverName || params.user.displayName || userEmail, 80, userEmail),
    role: 'chofer' as const,
    active: true,
    canScan: true,
    canViewControl: true,
    canExportGarita: true,
    canSendWhatsapp: false,
    canEditRoster: true,
    canManageBuses: false,
    allowedBusIds: [sanitizeId(inv.busId)],
    companyId: sanitizeId(inv.companyId),
    companyOwnerEmail: clampStr(inv.companyOwnerEmail, 120),
    driverInviteCode: code,
    updatedAt: serverTimestamp(),
  };

  if (grantSnap.exists()) {
    batch.update(grantRef, baseGrantFields);
  } else {
    batch.set(grantRef, {
      ...baseGrantFields,
      ownerUid: sanitizeId(params.user.uid),
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return {
      busId: inv.busId,
      busPlate: inv.busPlate,
      companyId: inv.companyId,
      companyName: inv.companyName,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `driver_invites/${code}`);
  }
}

export function subscribeAllAccessGrants(
  userEmail: string,
  isCreatorUser: boolean,
  onUpdate: (grants: AccessGrant[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'access_grants';
  const normalized = userEmail.trim().toLowerCase();
  const q = isCreatorUser
    ? collection(db, path)
    : query(collection(db, path), where('companyOwnerEmail', '==', normalized));

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => mapGrantDoc(d.id, d.data() as Record<string, unknown>));
      list.sort((a, b) => a.displayName.localeCompare(b.displayName));
      onUpdate(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeMyAccessGrant(
  email: string,
  onUpdate: (grant: AccessGrant | null) => void,
  onError?: (err: Error) => void
): () => void {
  const normalized = email.trim().toLowerCase();
  const path = 'access_grants';
  const q = query(collection(db, path), where('email', '==', normalized));
  return onSnapshot(
    q,
    (snapshot) => {
      if (snapshot.empty) {
        onUpdate(null);
        return;
      }
      const d = snapshot.docs[0];
      onUpdate(mapGrantDoc(d.id, d.data() as Record<string, unknown>));
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function upsertAccessGrant(
  adminUid: string,
  input: Omit<AccessGrant, 'id' | 'ownerUid'>,
  allBuses: BusUnit[],
  currentGrants: AccessGrant[],
  designatedOwnerEmail?: string,
  companyContext?: CompanyLicense | null
): Promise<void> {
  const normalizedEmail = clampStr(input.email.toLowerCase(), 120);
  if (normalizedEmail.length < 5 || !normalizedEmail.includes('@')) {
    throw new Error('Ingresa un correo Google válido.');
  }

  const grantId = emailToGrantId(normalizedEmail);
  const path = `access_grants/${grantId}`;
  const docRef = doc(db, 'access_grants', grantId);

  try {
    const existingSnap = await getDoc(docRef);
    const allowedBusIds = (input.allowedBusIds || []).map((id) => sanitizeId(id)).slice(0, 30);
    const companyId = clampStr(
      input.companyId || companyContext?.id || '',
      128
    );
    const companyOwnerEmail = clampStr(
      (input.companyOwnerEmail || companyContext?.ownerEmail || '').toLowerCase(),
      120
    );

    const optionalFields: Record<string, string> = {};
    if (companyId) optionalFields.companyId = companyId;
    if (companyOwnerEmail) optionalFields.companyOwnerEmail = companyOwnerEmail;

    if (existingSnap.exists()) {
      await updateDoc(docRef, {
        email: normalizedEmail,
        displayName: clampStr(input.displayName, 80, normalizedEmail),
        role: input.role,
        active: Boolean(input.active),
        canScan: Boolean(input.canScan),
        canViewControl: Boolean(input.canViewControl),
        canExportGarita: Boolean(input.canExportGarita),
        canSendWhatsapp: Boolean(input.canSendWhatsapp),
        canEditRoster: Boolean(input.canEditRoster),
        canManageBuses: Boolean(input.canManageBuses),
        allowedBusIds,
        ...optionalFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        email: normalizedEmail,
        displayName: clampStr(input.displayName, 80, normalizedEmail),
        role: input.role,
        active: Boolean(input.active),
        canScan: Boolean(input.canScan),
        canViewControl: Boolean(input.canViewControl),
        canExportGarita: Boolean(input.canExportGarita),
        canSendWhatsapp: Boolean(input.canSendWhatsapp),
        canEditRoster: Boolean(input.canEditRoster),
        canManageBuses: Boolean(input.canManageBuses),
        allowedBusIds,
        ...optionalFields,
        ownerUid: sanitizeId(adminUid),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const mergedGrants: AccessGrant[] = [
      ...currentGrants.filter((g) => g.id !== grantId),
      {
        ...input,
        id: grantId,
        email: normalizedEmail,
        allowedBusIds,
        companyId: companyId || undefined,
        companyOwnerEmail: companyOwnerEmail || undefined,
        ownerUid: adminUid,
      },
    ];

    if (companyContext && input.active) {
      const nextEmails = mergedGrants
        .filter((g) => g.active && (!g.companyId || g.companyId === companyContext.id))
        .map((g) => g.email);
      await updateCompanyMemberEmails(companyContext, nextEmails);
    }

    await syncAllBusesToFirestore(
      allBuses,
      adminUid,
      mergedGrants,
      undefined,
      designatedOwnerEmail,
      companyContext?.ownerEmail
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeAccessGrant(
  adminUid: string,
  grantId: string,
  allBuses: BusUnit[],
  currentGrants: AccessGrant[],
  designatedOwnerEmail?: string,
  companyContext?: CompanyLicense | null
): Promise<void> {
  const safeId = sanitizeId(grantId);
  const path = `access_grants/${safeId}`;
  try {
    await deleteDoc(doc(db, 'access_grants', safeId));
    const remaining = currentGrants.filter((g) => g.id !== safeId);
    if (companyContext) {
      const nextEmails = remaining
        .filter((g) => g.active && (!g.companyId || g.companyId === companyContext.id))
        .map((g) => g.email);
      await updateCompanyMemberEmails(companyContext, nextEmails);
    }
    await syncAllBusesToFirestore(
      allBuses,
      adminUid,
      remaining,
      undefined,
      designatedOwnerEmail,
      companyContext?.ownerEmail
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- SHARED BUSES ---

export const BUS_DRIVER_EDITABLE_FIELDS = [
  'plate',
  'route',
  'vehicleType',
  'clientCompany',
  'companyRuc',
  'serviceCompany',
  'serviceRuc',
  'driverName',
  'driverDni',
  'driverLicense',
  'driverEmail',
  'shift',
  'garitaCheckpoint',
  'garitaDepartureTime',
  'garitaManualDepartureTime',
  'garitaNotes',
] as const;

function buildBusAuditPayload(params: {
  eventId: string;
  busId: string;
  targetType: BusAuditTargetType;
  targetId: string;
  action: 'CREATED' | 'EDITED' | 'DELETED';
  changedFields: string[];
  summary?: string;
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  companyId?: string;
  companyOwnerEmail?: string;
  allowedEmails: string[];
}): Record<string, unknown> {
  const cleanFields = Array.from(
    new Set(params.changedFields.map((f) => clampStr(f, 48)).filter(Boolean))
  ).slice(0, 25);
  const safeFields = cleanFields.length > 0 ? cleanFields : ['bus'];
  const payload: Record<string, unknown> = {
    id: sanitizeId(params.eventId),
    busId: sanitizeId(params.busId),
    targetType: params.targetType,
    targetId: clampStr(params.targetId, 128, sanitizeId(params.busId)),
    action: params.action,
    changedFields: safeFields,
    actorUid: sanitizeId(params.actorUid),
    actorEmail: clampStr(params.actorEmail.toLowerCase(), 120, OWNER_ADMIN_EMAIL),
    actorRole: clampStr(params.actorRole || 'chofer', 40, 'chofer'),
    allowedEmails: Array.from(
      new Set([
        OWNER_ADMIN_EMAIL,
        ...params.allowedEmails.map((e) => e.toLowerCase()),
        params.actorEmail.toLowerCase(),
      ])
    )
      .filter((e) => e.includes('@'))
      .slice(0, 50),
    createdAt: serverTimestamp(),
  };
  if (params.summary) {
    payload.summary = clampStr(params.summary, 240);
  }
  if (params.companyId) {
    payload.companyId = clampStr(params.companyId, 128);
  }
  if (params.companyOwnerEmail) {
    payload.companyOwnerEmail = clampStr(params.companyOwnerEmail.toLowerCase(), 120);
  }
  return payload;
}

export async function recordBusAuditEvent(params: {
  busId: string;
  targetType: BusAuditTargetType;
  targetId: string;
  action: 'CREATED' | 'EDITED' | 'DELETED';
  changedFields: string[];
  summary?: string;
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  companyId?: string;
  companyOwnerEmail?: string;
  allowedEmails?: string[];
}): Promise<void> {
  const safeBusId = sanitizeId(params.busId);
  const eventId = sanitizeId(
    `aud_bus_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
  );
  const path = `buses/${safeBusId}/audit_events/${eventId}`;
  try {
    await setDoc(
      doc(db, 'buses', safeBusId, 'audit_events', eventId),
      buildBusAuditPayload({
        ...params,
        eventId,
        busId: safeBusId,
        allowedEmails: params.allowedEmails || [],
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncBusToFirestore(
  bus: BusUnit,
  actorUid: string,
  grants: AccessGrant[],
  actorEmail?: string,
  designatedOwnerEmail?: string,
  companyOwnerEmail?: string,
  options?: {driverRestrictedEdit?: boolean; actorRole?: string}
): Promise<void> {
  const busId = sanitizeId(bus.id);
  const path = `buses/${busId}`;
  const docRef = doc(db, 'buses', busId);
  const callerEmail = clampStr(
    (actorEmail || auth.currentUser?.email || OWNER_ADMIN_EMAIL).toLowerCase(),
    120,
    OWNER_ADMIN_EMAIL
  );
  const resolvedCreatorEmail = clampStr(
    (bus.creatorEmail || callerEmail).toLowerCase(),
    120,
    OWNER_ADMIN_EMAIL
  );
  const resolvedCompanyOwner = clampStr(
    (bus.companyOwnerEmail || companyOwnerEmail || '').toLowerCase(),
    120
  );
  const normalizedBus: BusUnit = {
    ...bus,
    creatorEmail: resolvedCreatorEmail,
    companyOwnerEmail: resolvedCompanyOwner || undefined,
    driverEmail: (bus.driverEmail || '').trim().toLowerCase(),
  };
  const allowedEmails = computeAllowedEmailsForBus(
    normalizedBus,
    grants,
    designatedOwnerEmail,
    resolvedCompanyOwner
  );

  try {
    const snap = await getDoc(docRef);
    const existingData = snap.exists() ? (snap.data() as Record<string, unknown>) : null;
    if (options?.driverRestrictedEdit && (!snap.exists() || !existingData)) {
      throw new Error('Solo el administrador puede registrar unidades nuevas.');
    }

    const preservedCreatorEmail = clampStr(
      String(existingData?.creatorEmail || resolvedCreatorEmail).toLowerCase(),
      120,
      OWNER_ADMIN_EMAIL
    );
    const resolvedCompanyId = clampStr(
      bus.companyId || String(existingData?.companyId || ''),
      128
    );
    const resolvedEffectiveCompanyOwner = clampStr(
      (
        bus.companyOwnerEmail ||
        companyOwnerEmail ||
        String(existingData?.companyOwnerEmail || '')
      ).toLowerCase(),
      120
    );
    const optionalCompanyFields: Record<string, string> = {};
    if (resolvedCompanyId) optionalCompanyFields.companyId = resolvedCompanyId;
    if (resolvedEffectiveCompanyOwner) {
      optionalCompanyFields.companyOwnerEmail = resolvedEffectiveCompanyOwner;
    }

    const editablePayload: Record<string, unknown> = {
      plate: clampMinStr(normalizedBus.plate.toUpperCase(), 2, 20, 'BUS-01'),
      driverName: clampMinStr(normalizedBus.driverName, 2, 80, 'Conductor'),
      driverDni: clampStr(normalizedBus.driverDni || '', 16),
      driverLicense: clampStr(normalizedBus.driverLicense || '', 30),
      driverEmail: clampStr(normalizedBus.driverEmail || '', 120),
      route: clampMinStr(normalizedBus.route, 2, 120, 'Ruta Principal'),
      clientCompany: clampMinStr(normalizedBus.clientCompany, 2, 120, 'Empresa Cliente'),
      companyRuc: clampStr(normalizedBus.companyRuc || '', 20),
      serviceCompany: clampStr(normalizedBus.serviceCompany || '', 120),
      serviceRuc: clampStr(normalizedBus.serviceRuc || '', 20),
      vehicleType: clampStr(normalizedBus.vehicleType || '', 60),
      garitaCheckpoint: clampStr(normalizedBus.garitaCheckpoint || '', 80),
      garitaDepartureTime: clampStr(normalizedBus.garitaDepartureTime || '', 16),
      garitaManualDepartureTime: clampStr(normalizedBus.garitaManualDepartureTime || '', 20),
      garitaNotes: clampStr(normalizedBus.garitaNotes || '', 240),
      shift: normalizedBus.shift,
    };

    const fullPayload = {
      ...editablePayload,
      ...optionalCompanyFields,
      spreadsheetId: clampStr(normalizedBus.spreadsheetId || '', 160),
      spreadsheetTitle: clampStr(normalizedBus.spreadsheetTitle || '', 160),
      allowedEmails,
      updatedAt: serverTimestamp(),
    };

    if (snap.exists() && existingData) {
      const changedFields = BUS_DRIVER_EDITABLE_FIELDS.filter(
        (key) => String(existingData[key] ?? '') !== String(editablePayload[key] ?? '')
      );
      const existingAllowed = Array.isArray(existingData.allowedEmails)
        ? existingData.allowedEmails.map((x) => String(x).toLowerCase())
        : allowedEmails;
      const auditAllowed = Array.from(
        new Set([
          OWNER_ADMIN_EMAIL,
          ...existingAllowed,
          ...(resolvedEffectiveCompanyOwner ? [resolvedEffectiveCompanyOwner] : []),
          callerEmail,
        ])
      ).slice(0, 50);

      if (options?.driverRestrictedEdit) {
        if (changedFields.length === 0) return;
        const driverUpdatePayload: Record<string, unknown> = {
          updatedAt: serverTimestamp(),
        };
        for (const field of changedFields) {
          driverUpdatePayload[field] = editablePayload[field];
        }
        const batch = writeBatch(db);
        batch.update(docRef, driverUpdatePayload);
        const eventId = sanitizeId(
          `aud_bus_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
        );
        batch.set(
          doc(db, 'buses', busId, 'audit_events', eventId),
          buildBusAuditPayload({
            eventId,
            busId,
            targetType: 'bus',
            targetId: busId,
            action: 'EDITED',
            changedFields: [...changedFields],
            summary: `Edición de unidad: ${changedFields.join(', ')}`,
            actorUid,
            actorEmail: callerEmail,
            actorRole: options.actorRole || 'chofer',
            companyId: resolvedCompanyId || undefined,
            companyOwnerEmail: resolvedEffectiveCompanyOwner || undefined,
            allowedEmails: auditAllowed,
          })
        );
        await batch.commit();
        return;
      }

      const updatePayload = existingData.creatorEmail
        ? fullPayload
        : {...fullPayload, creatorEmail: preservedCreatorEmail};
      if (changedFields.length > 0) {
        const batch = writeBatch(db);
        batch.update(docRef, updatePayload);
        const eventId = sanitizeId(
          `aud_bus_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
        );
        batch.set(
          doc(db, 'buses', busId, 'audit_events', eventId),
          buildBusAuditPayload({
            eventId,
            busId,
            targetType: 'bus',
            targetId: busId,
            action: 'EDITED',
            changedFields: [...changedFields],
            summary: `Edición de unidad: ${changedFields.join(', ')}`,
            actorUid,
            actorEmail: callerEmail,
            actorRole: options?.actorRole || 'empresa',
            companyId: resolvedCompanyId || undefined,
            companyOwnerEmail: resolvedEffectiveCompanyOwner || undefined,
            allowedEmails: auditAllowed,
          })
        );
        await batch.commit();
      } else {
        await updateDoc(docRef, updatePayload);
      }
    } else {
      await setDoc(docRef, {
        ...fullPayload,
        creatorEmail: resolvedCreatorEmail,
        ownerUid: sanitizeId(actorUid),
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncAllBusesToFirestore(
  buses: BusUnit[],
  actorUid: string,
  grants: AccessGrant[],
  actorEmail?: string,
  designatedOwnerEmail?: string,
  companyOwnerEmail?: string,
  options?: {driverRestrictedEdit?: boolean; actorRole?: string}
): Promise<void> {
  if (buses.length === 0) return;
  const path = 'buses';
  const fallbackActorEmail = (actorEmail || auth.currentUser?.email || OWNER_ADMIN_EMAIL).toLowerCase();
  try {
    const batch = writeBatch(db);
    let hasWrites = false;
    for (const bus of buses) {
      const busId = sanitizeId(bus.id);
      const docRef = doc(db, 'buses', busId);
      const snap = await getDoc(docRef);
      const existingData = snap.exists() ? (snap.data() as Record<string, unknown>) : null;
      if (options?.driverRestrictedEdit && (!snap.exists() || !existingData)) {
        continue;
      }
      const resolvedCreatorEmail = clampStr(
        String(existingData?.creatorEmail || bus.creatorEmail || fallbackActorEmail).toLowerCase(),
        120,
        OWNER_ADMIN_EMAIL
      );
      const resolvedCompanyOwner = clampStr(
        (bus.companyOwnerEmail || companyOwnerEmail || String(existingData?.companyOwnerEmail || '')).toLowerCase(),
        120
      );
      const normalizedBus: BusUnit = {
        ...bus,
        creatorEmail: resolvedCreatorEmail,
        companyOwnerEmail: resolvedCompanyOwner || undefined,
        driverEmail: (bus.driverEmail || '').trim().toLowerCase(),
      };
      const allowedEmails = computeAllowedEmailsForBus(
        normalizedBus,
        grants,
        designatedOwnerEmail,
        resolvedCompanyOwner
      );
      const optionalCompanyFields: Record<string, string> = {};
      if (bus.companyId) optionalCompanyFields.companyId = clampStr(bus.companyId, 128);
      if (resolvedCompanyOwner) optionalCompanyFields.companyOwnerEmail = resolvedCompanyOwner;

      const editableFields: Record<string, unknown> = {
        plate: clampMinStr(normalizedBus.plate.toUpperCase(), 2, 20, 'BUS-01'),
        driverName: clampMinStr(normalizedBus.driverName, 2, 80, 'Conductor'),
        driverDni: clampStr(normalizedBus.driverDni || '', 16),
        driverLicense: clampStr(normalizedBus.driverLicense || '', 30),
        driverEmail: clampStr(normalizedBus.driverEmail || '', 120),
        route: clampMinStr(normalizedBus.route, 2, 120, 'Ruta Principal'),
        clientCompany: clampMinStr(normalizedBus.clientCompany, 2, 120, 'Empresa Cliente'),
        companyRuc: clampStr(normalizedBus.companyRuc || '', 20),
        serviceCompany: clampStr(normalizedBus.serviceCompany || '', 120),
        serviceRuc: clampStr(normalizedBus.serviceRuc || '', 20),
        vehicleType: clampStr(normalizedBus.vehicleType || '', 60),
        garitaCheckpoint: clampStr(normalizedBus.garitaCheckpoint || '', 80),
        garitaDepartureTime: clampStr(normalizedBus.garitaDepartureTime || '', 16),
        garitaManualDepartureTime: clampStr(normalizedBus.garitaManualDepartureTime || '', 20),
        garitaNotes: clampStr(normalizedBus.garitaNotes || '', 240),
        shift: normalizedBus.shift,
      };

      const common = {
        ...editableFields,
        ...optionalCompanyFields,
        spreadsheetId: clampStr(normalizedBus.spreadsheetId || '', 160),
        spreadsheetTitle: clampStr(normalizedBus.spreadsheetTitle || '', 160),
        allowedEmails,
        updatedAt: serverTimestamp(),
      };
      if (snap.exists() && existingData) {
        if (options?.driverRestrictedEdit) {
          const changedFields = BUS_DRIVER_EDITABLE_FIELDS.filter(
            (key) => String(existingData[key] ?? '') !== String(editableFields[key] ?? '')
          );
          if (changedFields.length === 0) continue;
          const driverUpdatePayload: Record<string, unknown> = {
            updatedAt: serverTimestamp(),
          };
          for (const field of changedFields) {
            driverUpdatePayload[field] = editableFields[field];
          }
          batch.update(docRef, driverUpdatePayload);
          const existingAllowed = Array.isArray(existingData.allowedEmails)
            ? existingData.allowedEmails.map((x) => String(x).toLowerCase())
            : [];
          const eventId = sanitizeId(
            `aud_bus_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
          );
          batch.set(
            doc(db, 'buses', busId, 'audit_events', eventId),
            buildBusAuditPayload({
              eventId,
              busId,
              targetType: 'bus',
              targetId: busId,
              action: 'EDITED',
              changedFields: [...changedFields],
              summary: `Sincronización de edición: ${changedFields.join(', ')}`,
              actorUid,
              actorEmail: fallbackActorEmail,
              actorRole: options.actorRole || 'chofer',
              companyId: bus.companyId || (existingData.companyId ? String(existingData.companyId) : undefined),
              companyOwnerEmail: resolvedCompanyOwner || undefined,
              allowedEmails: [OWNER_ADMIN_EMAIL, ...existingAllowed, fallbackActorEmail],
            })
          );
          hasWrites = true;
          continue;
        }
        const updatePayload = existingData?.creatorEmail
          ? common
          : {...common, creatorEmail: resolvedCreatorEmail};
        batch.update(docRef, updatePayload);
        hasWrites = true;
      } else {
        batch.set(docRef, {
          ...common,
          creatorEmail: resolvedCreatorEmail,
          ownerUid: sanitizeId(actorUid),
          createdAt: serverTimestamp(),
        });
        hasWrites = true;
      }
    }
    if (hasWrites) {
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteBusFromFirestore(busId: string): Promise<void> {
  const safeId = sanitizeId(busId);
  const path = `buses/${safeId}`;
  const docRef = doc(db, 'buses', safeId);
  try {
    const snap = await getDoc(docRef);
    if (!snap.exists()) return;
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeSharedBuses(
  userEmail: string,
  isAdminUser: boolean,
  onUpdate: (buses: BusUnit[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'buses';
  const normalized = userEmail.trim().toLowerCase();
  const q = isAdminUser
    ? collection(db, path)
    : query(collection(db, path), where('allowedEmails', 'array-contains', normalized));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: BusUnit[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          plate: String(data.plate || 'BUS'),
          driverName: String(data.driverName || 'Conductor'),
          driverDni: String(data.driverDni || ''),
          driverLicense: String(data.driverLicense || ''),
          driverEmail: String(data.driverEmail || '').toLowerCase(),
          creatorEmail: String(data.creatorEmail || '').toLowerCase(),
          companyId: data.companyId ? String(data.companyId) : undefined,
          companyOwnerEmail: data.companyOwnerEmail
            ? String(data.companyOwnerEmail).toLowerCase()
            : undefined,
          ownerUid: String(data.ownerUid || ''),
          route: String(data.route || 'Ruta'),
          clientCompany: String(data.clientCompany || 'Empresa'),
          companyRuc: String(data.companyRuc || ''),
          serviceCompany: String(data.serviceCompany || ''),
          serviceRuc: String(data.serviceRuc || ''),
          vehicleType: String(data.vehicleType || ''),
          garitaCheckpoint: String(data.garitaCheckpoint || ''),
          garitaDepartureTime: String(data.garitaDepartureTime || ''),
          garitaManualDepartureTime: String(data.garitaManualDepartureTime || ''),
          garitaNotes: String(data.garitaNotes || ''),
          shift:
            data.shift === 'TARDE' || data.shift === 'NOCHE' ? data.shift : 'MAÑANA',
          spreadsheetId: String(data.spreadsheetId || ''),
          spreadsheetTitle: String(data.spreadsheetTitle || ''),
          createdAt: new Date().toISOString(),
        };
      });
      onUpdate(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

// --- REAL-TIME DAILY RECORDS (Driver -> Company Owner & Creator live sync) ---

export function buildRecordAllowedEmails(
  record: DailyRecord,
  bus: BusUnit | undefined,
  grants: AccessGrant[],
  actorEmail?: string,
  designatedOwnerEmail?: string,
  companyOwnerEmail?: string
): string[] {
  const emails = new Set<string>([OWNER_ADMIN_EMAIL]);
  const add = (e?: string | null) => {
    const clean = (e || '').trim().toLowerCase();
    if (clean.length >= 5 && clean.includes('@')) emails.add(clean);
  };
  add(actorEmail);
  add(record.driverEmail);
  add(record.companyOwnerEmail);
  add(companyOwnerEmail);
  add(designatedOwnerEmail);
  if (bus) {
    for (const em of computeAllowedEmailsForBus(bus, grants, designatedOwnerEmail, companyOwnerEmail)) {
      emails.add(em);
    }
  }
  return [...emails].slice(0, 50);
}

const VALID_SCAN_SOURCES: ScanSource[] = [
  'camera_pdf417',
  'bluetooth_hid',
  'manual_dni',
  'voice_dni',
  'manual_control',
];

export interface DailyRecordAuditContext {
  action: ScanAuditAction;
  actorEmail?: string;
  actorRole: string;
  previousStatus?: string;
  nextStatus?: string;
  previousName?: string;
  nextName?: string;
  previousMode?: ScanMode;
  nextMode?: ScanMode;
  reason?: string;
  eventId?: string;
}

function buildScanAuditPayload(params: {
  eventId: string;
  recordId: string;
  dni: string;
  busId: string;
  plate: string;
  date: string;
  action: ScanAuditAction;
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  allowedEmails: string[];
  deviceId?: string;
  scanSource?: ScanSource;
  payloadHash?: string;
  previousStatus?: string;
  nextStatus?: string;
  previousName?: string;
  nextName?: string;
  previousMode?: ScanMode;
  nextMode?: ScanMode;
  reason?: string;
  companyId?: string;
  companyOwnerEmail?: string;
}): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    id: sanitizeId(params.eventId),
    recordId: sanitizeId(params.recordId),
    dni: clampStr(params.dni, 12, '00000000'),
    busId: clampStr(params.busId || 'bus_principal', 128, 'bus_principal'),
    plate: clampStr(params.plate || 'BUS-01', 20, 'BUS-01'),
    date: /^\d{4}-\d{2}-\d{2}$/.test(params.date)
      ? params.date
      : new Date().toISOString().slice(0, 10),
    action: params.action,
    actorUid: sanitizeId(params.actorUid),
    actorEmail: clampStr(params.actorEmail.toLowerCase(), 120, OWNER_ADMIN_EMAIL),
    actorRole: clampStr(params.actorRole || 'chofer', 40, 'chofer'),
    allowedEmails: params.allowedEmails.slice(0, 50),
    createdAt: serverTimestamp(),
  };
  if (params.deviceId) payload.deviceId = clampStr(params.deviceId, 80);
  if (params.scanSource && VALID_SCAN_SOURCES.includes(params.scanSource)) {
    payload.scanSource = params.scanSource;
  }
  if (params.payloadHash && /^[a-f0-9]{64}$/.test(params.payloadHash)) {
    payload.payloadHash = params.payloadHash;
  }
  if (params.previousStatus) payload.previousStatus = clampStr(params.previousStatus, 32);
  if (params.nextStatus) payload.nextStatus = clampStr(params.nextStatus, 32);
  if (params.previousName) payload.previousName = clampStr(params.previousName, 140);
  if (params.nextName) payload.nextName = clampStr(params.nextName, 140);
  if (params.previousMode) payload.previousMode = params.previousMode;
  if (params.nextMode) payload.nextMode = params.nextMode;
  if (params.reason) payload.reason = clampStr(params.reason, 240);
  if (params.companyId) payload.companyId = clampStr(params.companyId, 128);
  if (params.companyOwnerEmail) {
    payload.companyOwnerEmail = clampStr(params.companyOwnerEmail.toLowerCase(), 120);
  }
  return payload;
}

export async function pushDailyRecordToFirestore(
  record: DailyRecord,
  actorUid: string,
  allowedEmails: string[],
  options?: {createOnly?: boolean; audit?: DailyRecordAuditContext}
): Promise<void> {
  const recordId = sanitizeId(record.id);
  const path = `daily_records/${recordId}`;
  const docRef = doc(db, 'daily_records', recordId);
  const safeEmails = Array.from(new Set([OWNER_ADMIN_EMAIL, ...allowedEmails])).slice(0, 50);

  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(record.date)
    ? record.date
    : new Date().toISOString().slice(0, 10);
  const safeTime = clampStr(record.time, 12, '00:00:00');
  const safeDni = clampStr(record.dni, 12, '00000000').padStart(8, '0').slice(0, 12);
  const tripNumber = Math.max(1, Math.min(20, Math.round(Number(record.tripNumber || 1))));
  const cleanTripLabel = record.tripLabel ? clampStr(record.tripLabel, 60) : '';
  const validHash =
    record.payloadHash && /^[a-f0-9]{64}$/.test(record.payloadHash)
      ? record.payloadHash
      : undefined;
  const validScanSource =
    record.scanSource && VALID_SCAN_SOURCES.includes(record.scanSource)
      ? record.scanSource
      : undefined;
  const callerEmail = (
    options?.audit?.actorEmail ||
    auth.currentUser?.email ||
    record.driverEmail ||
    OWNER_ADMIN_EMAIL
  )
    .trim()
    .toLowerCase();

  try {
    const existingSnap = await getDoc(docRef);
    const optFields: Record<string, string | number | boolean> = {tripNumber};
    if (cleanTripLabel) optFields.tripLabel = cleanTripLabel;
    if (record.companyId) optFields.companyId = clampStr(record.companyId, 128);
    if (record.companyOwnerEmail) {
      optFields.companyOwnerEmail = clampStr(record.companyOwnerEmail.toLowerCase(), 120);
    }
    if (record.driverEmail) optFields.driverEmail = clampStr(record.driverEmail.toLowerCase(), 120);
    if (record.supervisorNote !== undefined) {
      optFields.supervisorNote = clampStr(record.supervisorNote, 240);
    }
    if (record.pendingLookup !== undefined) {
      optFields.pendingLookup = Boolean(record.pendingLookup);
    }
    if (record.deviceId) {
      optFields.deviceId = clampStr(record.deviceId, 80);
    }
    if (validScanSource) {
      optFields.scanSource = validScanSource;
    }
    if (validHash) {
      optFields.payloadHash = validHash;
    }

    const batch = writeBatch(db);
    const auditEventId = sanitizeId(
      options?.audit?.eventId ||
        `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
    );
    const auditDocRef = doc(db, 'daily_records', recordId, 'audit_events', auditEventId);

    if (existingSnap.exists()) {
      if (options?.createOnly) {
        return;
      }
      const prev = existingSnap.data() as Record<string, unknown>;
      const prevCount = typeof prev.correctionCount === 'number' ? Number(prev.correctionCount) : 0;
      const detectedEdit =
        String(prev.workerStatus || '') !== record.workerStatus ||
        String(prev.fullName || '') !== clampStr(record.fullName, 140, 'SIN NOMBRE') ||
        String(prev.mode || '') !== record.mode ||
        String(prev.supervisorNote || '') !== String(optFields.supervisorNote || '');
      const shouldWriteAudit = Boolean(options?.audit || detectedEdit);

      const updatePayload: Record<string, unknown> = {
        mode: record.mode,
        fullName: clampStr(record.fullName, 140, 'SIN NOMBRE'),
        workerStatus: record.workerStatus,
        syncedToSheets: Boolean(record.syncedToSheets),
        tokenSpent: Boolean(record.tokenSpent),
        allowedEmails: safeEmails,
        updatedAt: serverTimestamp(),
      };
      if (optFields.companyId) updatePayload.companyId = optFields.companyId;
      if (optFields.companyOwnerEmail) updatePayload.companyOwnerEmail = optFields.companyOwnerEmail;
      if (optFields.supervisorNote !== undefined) updatePayload.supervisorNote = optFields.supervisorNote;
      if (optFields.pendingLookup !== undefined) updatePayload.pendingLookup = optFields.pendingLookup;
      if (optFields.deviceId) updatePayload.deviceId = optFields.deviceId;
      if (!prev.payloadHash && validHash) updatePayload.payloadHash = validHash;
      if (!prev.scanSource && validScanSource) updatePayload.scanSource = validScanSource;

      if (shouldWriteAudit) {
        const nextCount = Math.min(
          500,
          Math.max(
            prevCount + 1,
            typeof record.correctionCount === 'number' ? record.correctionCount : prevCount + 1
          )
        );
        updatePayload.correctionCount = nextCount;
        updatePayload.lastCorrectedAt = serverTimestamp();
        updatePayload.lastCorrectedByEmail = clampStr(callerEmail, 120);
      }

      batch.update(docRef, updatePayload);

      if (shouldWriteAudit) {
        const editedFieldNames: string[] = [];
        if (String(prev.workerStatus || '') !== record.workerStatus) editedFieldNames.push('workerStatus');
        if (String(prev.fullName || '') !== clampStr(record.fullName, 140, 'SIN NOMBRE')) {
          editedFieldNames.push('fullName');
        }
        if (String(prev.mode || '') !== record.mode) editedFieldNames.push('mode');
        if (String(prev.supervisorNote || '') !== String(optFields.supervisorNote || '')) {
          editedFieldNames.push('supervisorNote');
        }
        const rawReason = options?.audit?.reason || optFields.supervisorNote?.toString() || 'Edición';
        const detailedReason =
          editedFieldNames.length > 0 && !rawReason.includes('Campos:')
            ? `${rawReason} [Campos: ${editedFieldNames.join(', ')}]`
            : rawReason;
        const action: ScanAuditAction =
          options?.audit?.action ||
          (String(prev.workerStatus || '') !== record.workerStatus &&
          String(prev.fullName || '') === clampStr(record.fullName, 140, 'SIN NOMBRE')
            ? 'STATUS_CHANGED'
            : 'EDITED');
        batch.set(
          auditDocRef,
          buildScanAuditPayload({
            eventId: auditEventId,
            recordId,
            dni: safeDni,
            busId: record.busId || String(prev.busId || 'bus_principal'),
            plate: record.plate || String(prev.plate || 'BUS-01'),
            date: safeDate,
            action,
            actorUid,
            actorEmail: callerEmail,
            actorRole: options?.audit?.actorRole || 'usuario',
            allowedEmails: safeEmails,
            deviceId: record.deviceId,
            scanSource: validScanSource || (prev.scanSource as ScanSource | undefined),
            payloadHash: validHash || (prev.payloadHash ? String(prev.payloadHash) : undefined),
            previousStatus: options?.audit?.previousStatus || String(prev.workerStatus || ''),
            nextStatus: options?.audit?.nextStatus || record.workerStatus,
            previousName: options?.audit?.previousName || String(prev.fullName || ''),
            nextName: options?.audit?.nextName || clampStr(record.fullName, 140, 'SIN NOMBRE'),
            previousMode: options?.audit?.previousMode || (prev.mode as ScanMode | undefined),
            nextMode: options?.audit?.nextMode || record.mode,
            reason: detailedReason,
            companyId: record.companyId || (prev.companyId ? String(prev.companyId) : undefined),
            companyOwnerEmail:
              record.companyOwnerEmail ||
              (prev.companyOwnerEmail ? String(prev.companyOwnerEmail) : undefined),
          })
        );
      }

      await batch.commit();
    } else {
      batch.set(docRef, {
        ...optFields,
        busId: clampStr(record.busId || 'bus_principal', 128, 'bus_principal'),
        date: safeDate,
        time: safeTime.length >= 5 ? safeTime : '00:00:00',
        mode: record.mode,
        dni: safeDni,
        fullName: clampStr(record.fullName, 140, 'SIN NOMBRE'),
        workerStatus: record.workerStatus,
        route: clampMinStr(record.route || '', 2, 120, 'Ruta Principal'),
        plate: clampMinStr(record.plate || '', 2, 20, 'BUS-01'),
        driverName: clampMinStr(record.driverName || '', 2, 80, 'Conductor'),
        company: clampMinStr(record.company || '', 2, 120, 'Empresa Cliente'),
        syncedToSheets: Boolean(record.syncedToSheets),
        tokenSpent: Boolean(record.tokenSpent),
        correctionCount: Math.max(0, Math.min(500, Math.round(Number(record.correctionCount || 0)))),
        allowedEmails: safeEmails,
        createdByUid: sanitizeId(actorUid),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(
        auditDocRef,
        buildScanAuditPayload({
          eventId: auditEventId,
          recordId,
          dni: safeDni,
          busId: record.busId || 'bus_principal',
          plate: record.plate || 'BUS-01',
          date: safeDate,
          action: options?.audit?.action || 'CREATED',
          actorUid,
          actorEmail: callerEmail,
          actorRole: options?.audit?.actorRole || 'chofer',
          allowedEmails: safeEmails,
          deviceId: record.deviceId,
          scanSource: validScanSource,
          payloadHash: validHash,
          nextStatus: record.workerStatus,
          nextName: clampStr(record.fullName, 140, 'SIN NOMBRE'),
          nextMode: record.mode,
          reason: options?.audit?.reason || record.supervisorNote,
          companyId: record.companyId,
          companyOwnerEmail: record.companyOwnerEmail,
        })
      );
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteDailyRecordFromFirestore(
  recordId: string,
  auditCtx?: {
    actorUid: string;
    actorEmail: string;
    actorRole: string;
    recordSnapshot?: DailyRecord;
    reason?: string;
    eventId?: string;
  }
): Promise<void> {
  const safeId = sanitizeId(recordId);
  const path = `daily_records/${safeId}`;
  try {
    const docRef = doc(db, 'daily_records', safeId);
    const existingSnap = await getDoc(docRef);
    if (!existingSnap.exists()) return;

    if (auditCtx) {
      const prev = existingSnap.data() as Record<string, unknown>;
      const prevAllowed = Array.isArray(prev.allowedEmails)
        ? prev.allowedEmails.map((x) => String(x).toLowerCase())
        : [];
      const safeEmails = Array.from(
        new Set([OWNER_ADMIN_EMAIL, auditCtx.actorEmail.toLowerCase(), ...prevAllowed])
      )
        .filter((e) => e.includes('@'))
        .slice(0, 50);
      const eventId = sanitizeId(
        auditCtx.eventId ||
          `aud_del_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
      );
      const batch = writeBatch(db);
      batch.set(
        doc(db, 'daily_records', safeId, 'audit_events', eventId),
        buildScanAuditPayload({
          eventId,
          recordId: safeId,
          dni: auditCtx.recordSnapshot?.dni || String(prev.dni || '00000000'),
          busId: auditCtx.recordSnapshot?.busId || String(prev.busId || 'bus_principal'),
          plate: auditCtx.recordSnapshot?.plate || String(prev.plate || 'BUS-01'),
          date:
            auditCtx.recordSnapshot?.date ||
            String(prev.date || new Date().toISOString().slice(0, 10)),
          action: 'DELETED',
          actorUid: auditCtx.actorUid,
          actorEmail: auditCtx.actorEmail,
          actorRole: auditCtx.actorRole,
          allowedEmails: safeEmails,
          deviceId:
            auditCtx.recordSnapshot?.deviceId ||
            (prev.deviceId ? String(prev.deviceId) : undefined),
          scanSource:
            auditCtx.recordSnapshot?.scanSource ||
            (prev.scanSource as ScanSource | undefined),
          payloadHash:
            auditCtx.recordSnapshot?.payloadHash ||
            (prev.payloadHash ? String(prev.payloadHash) : undefined),
          previousStatus:
            auditCtx.recordSnapshot?.workerStatus || String(prev.workerStatus || ''),
          previousName: auditCtx.recordSnapshot?.fullName || String(prev.fullName || ''),
          previousMode:
            auditCtx.recordSnapshot?.mode || (prev.mode as ScanMode | undefined),
          reason: auditCtx.reason || 'Eliminado por usuario autorizado',
          companyId:
            auditCtx.recordSnapshot?.companyId ||
            (prev.companyId ? String(prev.companyId) : undefined),
          companyOwnerEmail:
            auditCtx.recordSnapshot?.companyOwnerEmail ||
            (prev.companyOwnerEmail ? String(prev.companyOwnerEmail) : undefined),
        })
      );
      batch.delete(docRef);
      await batch.commit();
      return;
    }

    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchScanAuditEventsForRecordIds(
  recordIds: string[]
): Promise<ScanAuditEvent[]> {
  const uniqueIds = Array.from(new Set(recordIds.map((id) => sanitizeId(id)).filter(Boolean))).slice(
    0,
    120
  );
  if (uniqueIds.length === 0) return [];

  const results: ScanAuditEvent[] = [];
  const chunkSize = 10;
  for (let i = 0; i < uniqueIds.length; i += chunkSize) {
    const chunk = uniqueIds.slice(i, i + chunkSize);
    const settled = await Promise.all(
      chunk.map(async (rid) => {
        try {
          const snap = await getDocs(collection(db, 'daily_records', rid, 'audit_events'));
          return snap.docs.map((docSnap) => {
            const d = docSnap.data() as Record<string, unknown>;
            return {
              id: String(d.id || docSnap.id),
              recordId: String(d.recordId || rid),
              dni: String(d.dni || ''),
              busId: String(d.busId || 'bus_principal'),
              plate: String(d.plate || ''),
              date: String(d.date || ''),
              action: (d.action as ScanAuditAction) || 'CREATED',
              actorUid: d.actorUid ? String(d.actorUid) : undefined,
              actorEmail: d.actorEmail ? String(d.actorEmail).toLowerCase() : undefined,
              actorRole: String(d.actorRole || 'usuario'),
              deviceId: d.deviceId ? String(d.deviceId) : undefined,
              scanSource: d.scanSource ? (String(d.scanSource) as ScanSource) : undefined,
              payloadHash: d.payloadHash ? String(d.payloadHash) : undefined,
              previousStatus: d.previousStatus ? String(d.previousStatus) : undefined,
              nextStatus: d.nextStatus ? String(d.nextStatus) : undefined,
              previousName: d.previousName ? String(d.previousName) : undefined,
              nextName: d.nextName ? String(d.nextName) : undefined,
              previousMode: d.previousMode ? (String(d.previousMode) as ScanMode) : undefined,
              nextMode: d.nextMode ? (String(d.nextMode) as ScanMode) : undefined,
              reason: d.reason ? String(d.reason) : undefined,
              companyId: d.companyId ? String(d.companyId) : undefined,
              companyOwnerEmail: d.companyOwnerEmail
                ? String(d.companyOwnerEmail).toLowerCase()
                : undefined,
              allowedEmails: Array.isArray(d.allowedEmails)
                ? d.allowedEmails.map((x) => String(x).toLowerCase())
                : undefined,
              createdAtMs: tsToMs(d.createdAt),
              syncedToCloud: true,
            } satisfies ScanAuditEvent;
          });
        } catch {
          return [] as ScanAuditEvent[];
        }
      })
    );
    for (const group of settled) {
      results.push(...group);
    }
  }

  return results.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
}

export function subscribeDailyRecords(
  userEmail: string,
  isCreatorUser: boolean,
  onUpdate: (records: DailyRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'daily_records';
  const normalized = userEmail.trim().toLowerCase();
  const q = isCreatorUser
    ? collection(db, path)
    : query(collection(db, path), where('allowedEmails', 'array-contains', normalized));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: DailyRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          companyId: data.companyId ? String(data.companyId) : undefined,
          companyOwnerEmail: data.companyOwnerEmail
            ? String(data.companyOwnerEmail).toLowerCase()
            : undefined,
          busId: String(data.busId || 'bus_principal'),
          date: String(data.date || ''),
          time: String(data.time || ''),
          tripNumber: data.tripNumber ? Math.max(1, Math.min(20, Number(data.tripNumber))) : 1,
          tripLabel: data.tripLabel ? String(data.tripLabel) : undefined,
          mode: (data.mode as ScanMode) || 'ingreso_manana',
          dni: String(data.dni || ''),
          fullName: String(data.fullName || ''),
          workerStatus: (data.workerStatus as WorkerStatus) || 'LABORANDO',
          route: String(data.route || ''),
          plate: String(data.plate || ''),
          driverName: String(data.driverName || ''),
          driverEmail: data.driverEmail ? String(data.driverEmail).toLowerCase() : undefined,
          company: String(data.company || ''),
          supervisorNote: data.supervisorNote ? String(data.supervisorNote) : '',
          syncedToSheets: Boolean(data.syncedToSheets),
          syncedToCloud: true,
          tokenSpent: Boolean(data.tokenSpent),
          pendingLookup:
            data.pendingLookup === undefined
              ? String(data.fullName || '').startsWith('PENDIENTE DE DATOS')
              : Boolean(data.pendingLookup),
          deviceId: data.deviceId ? String(data.deviceId) : undefined,
          scanSource: data.scanSource ? (String(data.scanSource) as ScanSource) : undefined,
          payloadHash: data.payloadHash ? String(data.payloadHash) : undefined,
          correctionCount:
            typeof data.correctionCount === 'number' ? Number(data.correctionCount) : 0,
          lastCorrectedAtMs: tsToMs(data.lastCorrectedAt) || undefined,
          lastCorrectedByEmail: data.lastCorrectedByEmail
            ? String(data.lastCorrectedByEmail).toLowerCase()
            : undefined,
          updatedAtMs: tsToMs(data.updatedAt) || tsToMs(data.createdAt) || undefined,
        };
      });
      list.sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
      onUpdate(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

// --- REAL-TIME GARITA SIGNATURES ---

export async function pushGaritaSignaturesToFirestore(
  sig: GaritaSignatures,
  actorUid: string,
  allowedEmails: string[]
): Promise<void> {
  const tripNumber = Math.max(1, Math.min(20, Math.round(Number(sig.tripNumber || 1))));
  const sigId = sanitizeId(
    tripNumber > 1 ? `${sig.busId}__${sig.date}__v${tripNumber}` : `${sig.busId}__${sig.date}`
  );
  const path = `garita_signatures/${sigId}`;
  const docRef = doc(db, 'garita_signatures', sigId);
  const safeEmails = Array.from(new Set([OWNER_ADMIN_EMAIL, ...allowedEmails])).slice(0, 50);

  const payload: Record<string, unknown> = {
    busId: clampStr(sig.busId, 128),
    date: /^\d{4}-\d{2}-\d{2}$/.test(sig.date) ? sig.date : new Date().toISOString().slice(0, 10),
    tripNumber,
    allowedEmails: safeEmails,
    updatedByUid: sanitizeId(actorUid),
    updatedAt: serverTimestamp(),
  };

  if (sig.tripLabel) payload.tripLabel = clampStr(sig.tripLabel, 60);
  if (sig.plate) payload.plate = clampStr(sig.plate, 24);
  if (sig.clientCompany) payload.clientCompany = clampStr(sig.clientCompany, 140);
  if (sig.route) payload.route = clampStr(sig.route, 140);
  if (sig.driverName) payload.driverName = clampStr(sig.driverName, 80);
  if (sig.garitaCheckpoint) payload.garitaCheckpoint = clampStr(sig.garitaCheckpoint, 100);
  if (sig.garitaControlTime) payload.garitaControlTime = clampStr(sig.garitaControlTime, 20);
  if (sig.manualDepartureTime) payload.manualDepartureTime = clampStr(sig.manualDepartureTime, 20);
  if (typeof sig.passengerCount === 'number' && Number.isFinite(sig.passengerCount)) {
    payload.passengerCount = Math.max(0, Math.min(1000, Math.round(sig.passengerCount)));
  }
  if (sig.companyId) payload.companyId = clampStr(sig.companyId, 128);
  if (sig.companyOwnerEmail) {
    payload.companyOwnerEmail = clampStr(sig.companyOwnerEmail.toLowerCase(), 120);
  }
  if (sig.driver) {
    payload.driverSignerName = clampStr(sig.driver.signerName, 100);
    if (sig.driver.signerDni) payload.driverSignerDni = clampStr(sig.driver.signerDni, 16);
    payload.driverDataUrl = sig.driver.dataUrl.slice(0, 340000);
    payload.driverSignedAt = clampStr(sig.driver.signedAt, 40);
  }
  if (sig.garita) {
    payload.garitaSignerName = clampStr(sig.garita.signerName, 100);
    if (sig.garita.signerDni) payload.garitaSignerDni = clampStr(sig.garita.signerDni, 16);
    payload.garitaDataUrl = sig.garita.dataUrl.slice(0, 340000);
    payload.garitaSignedAt = clampStr(sig.garita.signedAt, 40);
  }
  if (sig.returnReceipt) {
    payload.returnStatus = clampStr(sig.returnReceipt.status, 20);
    payload.returnFormat = clampStr(sig.returnReceipt.format, 40);
    payload.returnByName = clampStr(sig.returnReceipt.returnedByName, 100);
    payload.returnAt = clampStr(sig.returnReceipt.returnedAt, 40);
    if (sig.returnReceipt.notes) payload.returnNotes = clampStr(sig.returnReceipt.notes, 240);
    if (sig.returnReceipt.photoDataUrl) {
      payload.returnPhotoDataUrl = sig.returnReceipt.photoDataUrl.slice(0, 390000);
    }
  }

  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const {busId: _b, date: _d, ...updateFields} = payload;
      if (!sig.returnReceipt) {
        updateFields.returnStatus = deleteField();
        updateFields.returnFormat = deleteField();
        updateFields.returnByName = deleteField();
        updateFields.returnAt = deleteField();
        updateFields.returnNotes = deleteField();
        updateFields.returnPhotoDataUrl = deleteField();
      }
      await updateDoc(docRef, updateFields);
    } else {
      await setDoc(docRef, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeGaritaSignatures(
  userEmail: string,
  isCreatorUser: boolean,
  onUpdate: (sigs: GaritaSignatures[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'garita_signatures';
  const normalized = userEmail.trim().toLowerCase();
  const q = isCreatorUser
    ? collection(db, path)
    : query(collection(db, path), where('allowedEmails', 'array-contains', normalized));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: GaritaSignatures[] = snapshot.docs.map((d) => {
        const data = d.data();
        const busId = String(data.busId || '');
        const date = String(data.date || '');
        const tripNumber = data.tripNumber ? Math.max(1, Math.min(20, Number(data.tripNumber))) : 1;
        const item: GaritaSignatures = {
          key: tripNumber > 1 ? `${busId}__${date}__v${tripNumber}` : `${busId}__${date}`,
          companyId: data.companyId ? String(data.companyId) : undefined,
          companyOwnerEmail: data.companyOwnerEmail
            ? String(data.companyOwnerEmail).toLowerCase()
            : undefined,
          busId,
          date,
          tripNumber,
          tripLabel: data.tripLabel ? String(data.tripLabel) : undefined,
          plate: data.plate ? String(data.plate) : undefined,
          clientCompany: data.clientCompany ? String(data.clientCompany) : undefined,
          route: data.route ? String(data.route) : undefined,
          driverName: data.driverName ? String(data.driverName) : undefined,
          garitaCheckpoint: data.garitaCheckpoint ? String(data.garitaCheckpoint) : undefined,
          garitaControlTime: data.garitaControlTime ? String(data.garitaControlTime) : undefined,
          manualDepartureTime: data.manualDepartureTime
            ? String(data.manualDepartureTime)
            : undefined,
          passengerCount:
            typeof data.passengerCount === 'number' ? Number(data.passengerCount) : undefined,
        };
        if (data.driverDataUrl && data.driverSignerName) {
          item.driver = {
            signerName: String(data.driverSignerName),
            signerDni: data.driverSignerDni ? String(data.driverSignerDni) : undefined,
            dataUrl: String(data.driverDataUrl),
            signedAt: String(data.driverSignedAt || ''),
          };
        }
        if (data.garitaDataUrl && data.garitaSignerName) {
          item.garita = {
            signerName: String(data.garitaSignerName),
            signerDni: data.garitaSignerDni ? String(data.garitaSignerDni) : undefined,
            dataUrl: String(data.garitaDataUrl),
            signedAt: String(data.garitaSignedAt || ''),
          };
        }
        if (data.returnStatus && data.returnByName) {
          item.returnReceipt = {
            status: data.returnStatus === 'OBSERVADO' ? 'OBSERVADO' : 'CONFORME',
            format:
              data.returnFormat === 'impresa_devuelta'
                ? 'impresa_devuelta'
                : 'digital_firmada',
            returnedByName: String(data.returnByName),
            returnedAt: String(data.returnAt || ''),
            notes: data.returnNotes ? String(data.returnNotes) : undefined,
            photoDataUrl: data.returnPhotoDataUrl ? String(data.returnPhotoDataUrl) : undefined,
          };
        }
        return item;
      });
      onUpdate(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

// =========================================================================
// PAGOS REPORTADOS Y ACTIVACIÓN CENTRALIZADA (MANUAL + CONEXIÓN BOT FUTURO)
// =========================================================================

function mapPaymentDoc(id: string, d: Record<string, unknown>): PaymentRequest {
  const rawEstado = String(d.estado || 'pendiente').toLowerCase();
  const estado: PaymentStatus =
    rawEstado === 'aprobado' || rawEstado === 'rechazado' || rawEstado === 'pendiente_revision'
      ? rawEstado
      : 'pendiente';
  const rawMetodo = String(d.metodo_pago || 'Yape');
  const metodo_pago: PaymentMethod =
    rawMetodo === 'Plin' || rawMetodo === 'Transferencia' || rawMetodo === 'Pasarela'
      ? rawMetodo
      : 'Yape';
  const rawAprobadoPor =
    d.aprobado_por === 'bot' || d.aprobado_por === 'manual' || d.aprobado_por === 'pasarela'
      ? d.aprobado_por
      : undefined;
  const rawOp = String(d.tipo_operacion || 'renovacion');
  const tipo_operacion: PaymentOperationType =
    rawOp === 'buses_extra' || rawOp === 'mejora_plan' || rawOp === 'bajar_plan'
      ? rawOp
      : 'renovacion';
  const rawCiclo = String(d.ciclo || 'mensual');
  const ciclo: BillingCycle =
    rawCiclo === 'trimestral' || rawCiclo === 'anual' ? rawCiclo : 'mensual';
  const rawProv = String(d.proveedor || 'manual');
  const proveedor = rawProv || 'manual';

  return {
    id: String(d.id || id),
    usuario_id: String(d.usuario_id || ''),
    usuario_nombre: String(d.usuario_nombre || 'Usuario'),
    usuario_email: String(d.usuario_email || '').toLowerCase(),
    empresa_id: d.empresa_id ? String(d.empresa_id) : undefined,
    tipo: d.tipo === 'empresa' ? 'empresa' : 'chofer',
    tipo_operacion,
    ciclo,
    dias_prorrateados:
      typeof d.dias_prorrateados === 'number' ? Number(d.dias_prorrateados) : undefined,
    plan_solicitado_id: String(d.plan_solicitado_id || ''),
    plan_solicitado_nombre: String(d.plan_solicitado_nombre || 'Plan KRONOS'),
    buses_plan: Math.max(1, Math.round(Number(d.buses_plan || 1))),
    buses_adicionales: Math.max(0, Math.round(Number(d.buses_adicionales || 0))),
    monto: roundCurrency(Number(d.monto || 0)),
    comision: typeof d.comision === 'number' ? roundCurrency(Number(d.comision)) : undefined,
    monto_neto: typeof d.monto_neto === 'number' ? roundCurrency(Number(d.monto_neto)) : undefined,
    metodo_pago,
    proveedor,
    codigo_operacion: String(d.codigo_operacion || '').toUpperCase(),
    comprobante: d.comprobante ? String(d.comprobante) : undefined,
    fecha_reporte_ms: tsToMs(d.fecha_reporte) || tsToMs(d.createdAt),
    inicio_periodo_ms: tsToMs(d.inicio_periodo) || undefined,
    fin_periodo_ms: tsToMs(d.fin_periodo) || undefined,
    estado,
    motivo_rechazo: d.motivo_rechazo ? String(d.motivo_rechazo) : undefined,
    fecha_aprobacion_ms: tsToMs(d.fecha_aprobacion) || undefined,
    aprobado_por: rawAprobadoPor,
    codigo_transaccion_externa: d.codigo_transaccion_externa
      ? String(d.codigo_transaccion_externa)
      : undefined,
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt),
  };
}

export async function logAuditAction(params: {
  quien: string;
  accion: string;
  objetivo: string;
  detalle: string;
}): Promise<void> {
  const auditId = sanitizeId(`aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`);
  const path = `auditoria/${auditId}`;
  try {
    await setDoc(doc(db, 'auditoria', auditId), {
      id: auditId,
      quien: clampStr(params.quien.toLowerCase(), 120, OWNER_ADMIN_EMAIL),
      accion: clampStr(params.accion, 80, 'ACCION'),
      objetivo: clampStr(params.objetivo, 160, 'sistema'),
      detalle: clampStr(params.detalle, 400),
      fecha: serverTimestamp(),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeAuditLogs(
  onUpdate: (logs: AuditLogEntry[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'auditoria';
  return onSnapshot(
    collection(db, path),
    (snapshot) => {
      const list: AuditLogEntry[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        return {
          id: String(d.id || docSnap.id),
          quien: String(d.quien || OWNER_ADMIN_EMAIL),
          accion: String(d.accion || ''),
          objetivo: String(d.objetivo || ''),
          detalle: String(d.detalle || ''),
          fechaMs: tsToMs(d.fecha) || tsToMs(d.createdAt),
        };
      });
      list.sort((a, b) => (b.fechaMs || 0) - (a.fechaMs || 0));
      onUpdate(list.slice(0, 150));
    },
    (error) => {
      const code = (error as {code?: string})?.code;
      if (code === 'permission-denied') {
        onUpdate([]);
        return;
      }
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeAllPayments(
  onUpdate: (payments: PaymentRequest[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'pagos';
  return onSnapshot(
    collection(db, path),
    (snapshot) => {
      const list = snapshot.docs.map((docSnap) =>
        mapPaymentDoc(docSnap.id, docSnap.data() as Record<string, unknown>)
      );
      list.sort((a, b) => (b.fecha_reporte_ms || 0) - (a.fecha_reporte_ms || 0));
      onUpdate(list);
    },
    (error) => {
      const code = (error as {code?: string})?.code;
      if (code === 'permission-denied') {
        onUpdate([]);
        return;
      }
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeMyPayments(
  uid: string,
  onUpdate: (payments: PaymentRequest[]) => void,
  onError?: (err: Error) => void
): () => void {
  const safeUid = sanitizeId(uid);
  const path = 'pagos';
  const q = query(collection(db, path), where('usuario_id', '==', safeUid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((docSnap) =>
        mapPaymentDoc(docSnap.id, docSnap.data() as Record<string, unknown>)
      );
      list.sort((a, b) => (b.fecha_reporte_ms || 0) - (a.fecha_reporte_ms || 0));
      onUpdate(list);
    },
    (error) => {
      const code = (error as {code?: string})?.code;
      if (code === 'permission-denied') {
        onUpdate([]);
        return;
      }
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createPaymentReport(params: {
  user: User;
  usuarioNombre: string;
  empresaId?: string;
  tipo: 'chofer' | 'empresa';
  tipoOperacion?: PaymentOperationType;
  ciclo?: BillingCycle;
  diasProrrateados?: number;
  plan: PricingPackage;
  busesAdicionales: number;
  monto: number;
  comision?: number;
  montoNeto?: number;
  metodoPago: PaymentMethod;
  proveedor?: string;
  codigoOperacion: string;
  comprobante?: string;
  inicioPeriodoMs?: number;
  finPeriodoMs?: number;
  estadoInicial?: 'pendiente' | 'pendiente_revision';
  codigoTransaccionExterna?: string;
}): Promise<PaymentRequest> {
  const email = (params.user.email || '').trim().toLowerCase();
  if (!email || !params.user.uid) {
    throw new Error('Debes iniciar sesión para reportar un pago.');
  }
  const cleanCode = params.codigoOperacion.trim().toUpperCase().replace(/\s+/g, '');
  if (cleanCode.length < 2) {
    throw new Error('Ingresa el código de operación o número de constancia.');
  }

  const safeUid = sanitizeId(params.user.uid);
  try {
    const existingSnap = await getDocs(
      query(collection(db, 'pagos'), where('usuario_id', '==', safeUid))
    );
    const duplicate = existingSnap.docs
      .map((d) => mapPaymentDoc(d.id, d.data() as Record<string, unknown>))
      .find((p) => p.codigo_operacion === cleanCode && p.estado !== 'rechazado');
    if (duplicate) {
      throw new Error(
        `El código de operación ${cleanCode} ya fue reportado (${duplicate.estado.toUpperCase()}).`
      );
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('ya fue reportado')) {
      throw err;
    }
  }

  const pagoId = sanitizeId(`pago_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`);
  const path = `pagos/${pagoId}`;
  const cleanExtra = params.tipo === 'chofer' ? 0 : Math.max(0, Math.round(params.busesAdicionales || 0));
  const cleanBusesPlan = Math.max(1, Math.round(params.plan.includedBuses || 1));
  const cleanMonto = Math.max(0, roundCurrency(params.monto));
  const tipoOperacion: PaymentOperationType = params.tipoOperacion || 'renovacion';
  const ciclo: BillingCycle = params.ciclo || 'mensual';
  const proveedor = params.proveedor || 'manual';
  const estadoInicial = params.estadoInicial === 'pendiente_revision' ? 'pendiente_revision' : 'pendiente';
  const comision =
    params.comision !== undefined ? Math.max(0, roundCurrency(params.comision)) : undefined;
  const montoNeto =
    params.montoNeto !== undefined
      ? Math.max(0, roundCurrency(params.montoNeto))
      : comision !== undefined
      ? Math.max(0, roundCurrency(cleanMonto - comision))
      : cleanMonto;

  const payload: Record<string, unknown> = {
    id: pagoId,
    usuario_id: safeUid,
    usuario_nombre: clampStr(params.usuarioNombre || params.user.displayName || email, 100, email),
    usuario_email: clampStr(email, 120),
    tipo: params.tipo,
    tipo_operacion: tipoOperacion,
    ciclo,
    plan_solicitado_id: sanitizeId(params.plan.id),
    plan_solicitado_nombre: clampStr(params.plan.name, 80, 'Plan KRONOS'),
    buses_plan: cleanBusesPlan,
    buses_adicionales: cleanExtra,
    monto: cleanMonto,
    monto_neto: montoNeto,
    metodo_pago: params.metodoPago,
    proveedor,
    codigo_operacion: clampStr(cleanCode, 80),
    fecha_reporte: serverTimestamp(),
    estado: estadoInicial,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (comision !== undefined) payload.comision = comision;
  if (params.diasProrrateados !== undefined) {
    payload.dias_prorrateados = Math.max(0, Math.round(params.diasProrrateados));
  }
  if (params.inicioPeriodoMs) {
    payload.inicio_periodo = Timestamp.fromMillis(params.inicioPeriodoMs);
  }
  if (params.finPeriodoMs) {
    payload.fin_periodo = Timestamp.fromMillis(params.finPeriodoMs);
  }
  if (params.codigoTransaccionExterna) {
    payload.codigo_transaccion_externa = clampStr(params.codigoTransaccionExterna, 120);
  }
  if (params.empresaId) payload.empresa_id = clampStr(params.empresaId, 128);
  if (params.comprobante && params.comprobante.trim()) {
    payload.comprobante = params.comprobante.trim().slice(0, 340000);
  }

  try {
    await setDoc(doc(db, 'pagos', pagoId), payload);
    await updateDoc(doc(db, 'driver_licenses', safeUid), {
      renewalRequestedAt: serverTimestamp(),
      renewalNote: clampStr(
        `Pago reportado (${params.metodoPago} · Op: ${cleanCode} · S/ ${cleanMonto.toFixed(2)})`,
        200
      ),
      updatedAt: serverTimestamp(),
    }).catch(() => {});

    return {
      id: pagoId,
      usuario_id: safeUid,
      usuario_nombre: String(payload.usuario_nombre),
      usuario_email: email,
      empresa_id: params.empresaId,
      tipo: params.tipo,
      tipo_operacion: tipoOperacion,
      ciclo,
      dias_prorrateados: params.diasProrrateados,
      plan_solicitado_id: String(payload.plan_solicitado_id),
      plan_solicitado_nombre: String(payload.plan_solicitado_nombre),
      buses_plan: cleanBusesPlan,
      buses_adicionales: cleanExtra,
      monto: cleanMonto,
      comision,
      monto_neto: montoNeto,
      metodo_pago: params.metodoPago,
      proveedor,
      codigo_operacion: cleanCode,
      comprobante: params.comprobante,
      fecha_reporte_ms: Date.now(),
      inicio_periodo_ms: params.inicioPeriodoMs,
      fin_periodo_ms: params.finPeriodoMs,
      estado: estadoInicial,
      codigo_transaccion_externa: params.codigoTransaccionExterna,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function activarPlan(
  pagoId: string,
  aprobadoPor: PaymentApprover,
  actorEmail = OWNER_ADMIN_EMAIL
): Promise<{
  pago: PaymentRequest;
  newEndsAtMs: number;
  allowedBuses: number;
  allowedUsers: number;
}> {
  const safePagoId = sanitizeId(pagoId);
  const pagoRef = doc(db, 'pagos', safePagoId);
  let pagoSnap;
  try {
    pagoSnap = await getDoc(pagoRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `pagos/${safePagoId}`);
  }

  if (!pagoSnap.exists()) {
    throw new Error('El reporte de pago no existe o fue eliminado.');
  }

  const pago = mapPaymentDoc(pagoSnap.id, pagoSnap.data() as Record<string, unknown>);
  if (pago.estado === 'aprobado') {
    throw new Error('Este pago ya fue aprobado y activado previamente.');
  }

  const cleanCode = pago.codigo_operacion.trim().toUpperCase();
  const sameCodeSnap = await getDocs(
    query(collection(db, 'pagos'), where('codigo_operacion', '==', cleanCode))
  );
  const alreadyApproved = sameCodeSnap.docs
    .map((d) => mapPaymentDoc(d.id, d.data() as Record<string, unknown>))
    .find((other) => other.id !== pago.id && other.estado === 'aprobado');
  if (alreadyApproved) {
    throw new Error(
      `Código duplicado: la operación ${cleanCode} ya fue aprobada para ${alreadyApproved.usuario_email}.`
    );
  }

  let matchedPkg = DEFAULT_PRICING_PACKAGES.find((p) => p.id === pago.plan_solicitado_id);
  let basePeriodDays = 30;
  let commissionPct = 3.5;
  try {
    const [pkgSnap, settingsSnap] = await Promise.all([
      getDoc(doc(db, 'pricing_packages', sanitizeId(pago.plan_solicitado_id))),
      getDoc(doc(db, 'platform_settings', 'yape_plin')),
    ]);
    if (pkgSnap.exists()) {
      const pd = pkgSnap.data() as Record<string, unknown>;
      matchedPkg = {
        id: pkgSnap.id,
        name: String(pd.name || pago.plan_solicitado_nombre),
        target: pd.target === 'conductor' ? 'conductor' : 'empresa',
        pricePen: Number(pd.pricePen ?? pago.monto),
        includedBuses: Math.max(1, Math.round(Number(pd.includedBuses ?? pago.buses_plan))),
        extraBusFeePen: Number(pd.extraBusFeePen ?? 5),
        billingDays: Math.max(1, Math.round(Number(pd.billingDays ?? 30))),
        active: true,
      };
    }
    if (settingsSnap.exists()) {
      const sd = settingsSnap.data() as Record<string, unknown>;
      if (typeof sd.billingPeriodDays === 'number') {
        basePeriodDays = Math.max(1, Math.round(sd.billingPeriodDays));
      }
      if (typeof sd.financeCommissionPct === 'number') {
        commissionPct = Math.max(0, Number(sd.financeCommissionPct));
      }
    }
  } catch {
    // usar fallback
  }

  const ciclo: BillingCycle = pago.ciclo || 'mensual';
  const tipoOp: PaymentOperationType = pago.tipo_operacion || 'renovacion';
  const daysToAdd = getBillingDaysForCycle(
    ciclo,
    matchedPkg?.billingDays || basePeriodDays
  );

  const nowMs = Date.now();
  let currentSubEndsAtMs = 0;
  let currentTrialEndsAtMs = 0;
  let existingExtraBuses = 0;
  let existingIncludedBuses = Math.max(1, pago.buses_plan);

  const targetUid = sanitizeId(pago.usuario_id);
  const driverRef = doc(db, 'driver_licenses', targetUid);
  const driverSnap = await getDoc(driverRef).catch(() => null);
  const companyRef = pago.empresa_id ? doc(db, 'companies', sanitizeId(pago.empresa_id)) : null;
  const companySnap = companyRef ? await getDoc(companyRef).catch(() => null) : null;

  if (companySnap && companySnap.exists()) {
    const cd = companySnap.data() as Record<string, unknown>;
    currentSubEndsAtMs = Math.max(currentSubEndsAtMs, tsToMs(cd.subscriptionEndsAt));
    currentTrialEndsAtMs = Math.max(currentTrialEndsAtMs, tsToMs(cd.trialEndsAt));
    if (typeof cd.extraBusesPurchased === 'number') {
      existingExtraBuses = Math.max(existingExtraBuses, Math.round(cd.extraBusesPurchased));
    }
    if (typeof cd.includedBuses === 'number') {
      existingIncludedBuses = Math.max(1, Math.round(cd.includedBuses));
    }
  }
  if (driverSnap && driverSnap.exists()) {
    const dd = driverSnap.data() as Record<string, unknown>;
    currentSubEndsAtMs = Math.max(currentSubEndsAtMs, tsToMs(dd.subscriptionEndsAt));
    currentTrialEndsAtMs = Math.max(currentTrialEndsAtMs, tsToMs(dd.trialEndsAt));
  }

  const wasPaidActive = currentSubEndsAtMs > nowMs && currentSubEndsAtMs > currentTrialEndsAtMs + 60_000;
  const effectiveAnchorMs = wasPaidActive ? currentSubEndsAtMs : nowMs;
  const {inicioMs, finMs} = calcularNuevoVencimiento({
    nowMs,
    currentEndsAtMs: effectiveAnchorMs,
    operationType: tipoOp,
    daysToAdd,
  });

  const includedBuses =
    pago.tipo === 'chofer'
      ? 1
      : tipoOp === 'buses_extra'
      ? existingIncludedBuses
      : Math.max(1, pago.buses_plan);
  const extraBusesPurchased =
    pago.tipo === 'chofer'
      ? 0
      : tipoOp === 'buses_extra'
      ? existingExtraBuses + Math.max(0, pago.buses_adicionales)
      : Math.max(0, pago.buses_adicionales);
  const allowedBuses = pago.tipo === 'chofer' ? 1 : includedBuses + extraBusesPurchased;
  const allowedUsers = pago.tipo === 'chofer' ? 1 : allowedBuses + 1;
  const extraBusFeePen = pago.tipo === 'chofer' ? 0 : roundCurrency(matchedPkg?.extraBusFeePen ?? 5);

  const computedCommission =
    pago.comision !== undefined
      ? roundCurrency(pago.comision)
      : pago.metodo_pago === 'Pasarela'
      ? roundCurrency(pago.monto * (commissionPct / 100))
      : 0;
  const computedNet = roundCurrency(Math.max(0, pago.monto - computedCommission));

  const newEndsAtMs = finMs;
  const scheduledStartMs =
    tipoOp !== 'buses_extra' && wasPaidActive ? inicioMs : undefined;

  const batch = writeBatch(db);

  batch.update(pagoRef, {
    estado: 'aprobado',
    aprobado_por: aprobadoPor,
    fecha_aprobacion: serverTimestamp(),
    inicio_periodo: Timestamp.fromMillis(inicioMs),
    fin_periodo: Timestamp.fromMillis(finMs),
    comision: computedCommission,
    monto_neto: computedNet,
    motivo_rechazo: '',
    updatedAt: serverTimestamp(),
  });

  const monthlyRatePen =
    pago.tipo === 'chofer'
      ? roundCurrency(matchedPkg?.pricePen ?? pago.monto)
      : roundCurrency((matchedPkg?.pricePen ?? 30) + extraBusesPurchased * extraBusFeePen);

  const planActivationFields: Record<string, unknown> = {
    packageId: sanitizeId(pago.plan_solicitado_id),
    packageName: clampStr(pago.plan_solicitado_nombre, 80, 'Plan KRONOS'),
    includedBuses,
    extraBusesPurchased,
    allowedUsers,
    extraBusFeePen,
    monthlyFeePen: monthlyRatePen,
    subscriptionEndsAt: Timestamp.fromMillis(newEndsAtMs),
    manualSuspended: false,
    suspensionReason: '',
    lastActivatedAt: serverTimestamp(),
    lastActivatedPlanName: clampStr(pago.plan_solicitado_nombre, 80, 'Plan KRONOS'),
    updatedAt: serverTimestamp(),
  };

  if (scheduledStartMs) {
    planActivationFields.renewalScheduledStart = Timestamp.fromMillis(scheduledStartMs);
    planActivationFields.renewalScheduledEnd = Timestamp.fromMillis(newEndsAtMs);
    planActivationFields.scheduledPlanId = sanitizeId(pago.plan_solicitado_id);
    planActivationFields.scheduledPlanName = clampStr(pago.plan_solicitado_nombre, 80, 'Plan KRONOS');
  } else {
    planActivationFields.renewalScheduledStart = deleteField();
    planActivationFields.renewalScheduledEnd = deleteField();
    planActivationFields.scheduledPlanId = deleteField();
    planActivationFields.scheduledPlanName = deleteField();
  }

  if (companyRef && companySnap && companySnap.exists()) {
    batch.update(companyRef, {
      ...planActivationFields,
      pendingDowngradePackageId: deleteField(),
      pendingDowngradePackageName: deleteField(),
      pendingBusReduction: deleteField(),
      lastPaymentClaimId: safePagoId,
      lastPaymentAmount: roundCurrency(pago.monto),
      lastPaymentAt: serverTimestamp(),
    });
  }

  if (driverSnap && driverSnap.exists()) {
    batch.update(driverRef, {
      ...planActivationFields,
      renewalRequestedAt: deleteField(),
      renewalNote: '',
    });
  }

  try {
    await batch.commit();
    await logAuditAction({
      quien:
        aprobadoPor === 'bot'
          ? 'bot_yape_plin'
          : aprobadoPor === 'pasarela'
          ? 'pasarela_automatica'
          : actorEmail,
      accion: `APROBAR_PAGO_${aprobadoPor.toUpperCase()}`,
      objetivo: `${pago.usuario_email} (${pago.plan_solicitado_nombre})`,
      detalle: `Op:${tipoOp} (${ciclo}) ${pago.metodo_pago} Ref:${cleanCode} S/${pago.monto.toFixed(2)} (neto S/${computedNet.toFixed(2)}). Vigencia hasta ${formatLimaCutoffDateFull(getLimaYmd(newEndsAtMs))} · ${allowedBuses} bus(es) · ${allowedUsers} usr.`,
    }).catch(() => {});

    return {
      pago: {
        ...pago,
        estado: 'aprobado',
        aprobado_por: aprobadoPor,
        fecha_aprobacion_ms: nowMs,
        inicio_periodo_ms: inicioMs,
        fin_periodo_ms: finMs,
        comision: computedCommission,
        monto_neto: computedNet,
      },
      newEndsAtMs,
      allowedBuses,
      allowedUsers,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `pagos/${safePagoId}`);
  }
}

export async function rejectPaymentRequest(
  pagoId: string,
  motivoRechazo: string,
  actorEmail = OWNER_ADMIN_EMAIL
): Promise<void> {
  const safePagoId = sanitizeId(pagoId);
  const cleanReason = clampStr(motivoRechazo, 240);
  if (cleanReason.length < 3) {
    throw new Error('Debes indicar el motivo del rechazo para el usuario.');
  }
  const pagoRef = doc(db, 'pagos', safePagoId);
  try {
    const snap = await getDoc(pagoRef);
    if (!snap.exists()) {
      throw new Error('El pago no existe.');
    }
    const pago = mapPaymentDoc(snap.id, snap.data() as Record<string, unknown>);
    await updateDoc(pagoRef, {
      estado: 'rechazado',
      motivo_rechazo: cleanReason,
      updatedAt: serverTimestamp(),
    });
    await logAuditAction({
      quien: actorEmail,
      accion: 'RECHAZAR_PAGO',
      objetivo: `${pago.usuario_email} (${pago.codigo_operacion})`,
      detalle: `Motivo: ${cleanReason}`,
    }).catch(() => {});
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `pagos/${safePagoId}`);
  }
}

export async function schedulePlanDowngradeOrBusReduction(params: {
  company: CompanyLicense;
  targetPackageId?: string;
  targetPackageName?: string;
  busReductionCount?: number;
}): Promise<void> {
  const safeId = sanitizeId(params.company.id);
  const path = `companies/${safeId}`;
  const updates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (params.targetPackageId && params.targetPackageName) {
    updates.pendingDowngradePackageId = sanitizeId(params.targetPackageId);
    updates.pendingDowngradePackageName = clampStr(params.targetPackageName, 80);
  }
  if (params.busReductionCount !== undefined) {
    updates.pendingBusReduction = Math.max(0, Math.round(params.busReductionCount));
  }
  try {
    await updateDoc(doc(db, 'companies', safeId), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adjustCompanyUnitsAndRenewal(params: {
  company: CompanyLicense;
  creatorEmail: string;
  extraDays?: number;
  deltaExtraBuses?: number;
  newPackage?: PricingPackage;
  reasonDetail?: string;
}): Promise<void> {
  const safeId = sanitizeId(params.company.id);
  const path = `companies/${safeId}`;
  const nowMs = Date.now();
  const baseMs = Math.max(
    nowMs,
    params.company.subscriptionEndsAtMs || 0,
    params.company.trialEndsAtMs || 0
  );
  const nextDays = Math.max(0, Math.round(params.extraDays || 0));
  const nextEndMs = nextDays > 0 ? baseMs + nextDays * DAY_MS : baseMs;

  const includedBuses = params.newPackage
    ? Math.max(1, params.newPackage.includedBuses)
    : Math.max(1, params.company.includedBuses ?? 3);
  const currentExtra = Math.max(0, params.company.extraBusesPurchased ?? 0);
  const nextExtra = Math.max(0, currentExtra + Math.round(params.deltaExtraBuses || 0));
  const allowedBuses = includedBuses + nextExtra;
  const allowedUsers = allowedBuses + 1;
  const extraFee = params.newPackage
    ? params.newPackage.extraBusFeePen
    : params.company.extraBusFeePen ?? 5;
  const matchedDefaultPkg = params.company.packageId
    ? DEFAULT_PRICING_PACKAGES.find((p) => p.id === params.company.packageId)
    : undefined;
  const currentMonthly = params.company.monthlyFeePen ?? matchedDefaultPkg?.pricePen ?? 30;
  const extraDelta = nextExtra - currentExtra;
  const monthlyFeePen = params.newPackage
    ? roundCurrency(params.newPackage.pricePen + nextExtra * extraFee)
    : roundCurrency(Math.max(0, currentMonthly + extraDelta * extraFee));

  const updates: Record<string, unknown> = {
    includedBuses,
    extraBusesPurchased: nextExtra,
    allowedUsers,
    extraBusFeePen: extraFee,
    monthlyFeePen,
    manualSuspended: false,
    suspensionReason: '',
    updatedAt: serverTimestamp(),
  };
  if (params.newPackage) {
    updates.packageId = sanitizeId(params.newPackage.id);
    updates.packageName = clampStr(params.newPackage.name, 80);
  }
  if (nextDays > 0) {
    updates.subscriptionEndsAt = Timestamp.fromMillis(nextEndMs);
    updates.lastActivatedAt = serverTimestamp();
    updates.lastActivatedPlanName = clampStr(
      params.newPackage?.name || params.company.packageName || 'Plan Empresa',
      80
    );
  }

  try {
    await updateDoc(doc(db, 'companies', safeId), updates);
    await logAuditAction({
      quien: params.creatorEmail,
      accion: nextDays > 0 ? 'RENOVAR_AJUSTAR_EMPRESA' : 'AJUSTAR_UNIDADES_EMPRESA',
      objetivo: params.company.companyName || safeId,
      detalle:
        params.reasonDetail ||
        `Buses: ${allowedBuses} (${allowedUsers} usuarios) · +${nextDays}d · S/${monthlyFeePen.toFixed(2)}/mes`,
    }).catch(() => {});
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCompanyOwnerProfile(params: {
  company: CompanyLicense;
  companyName: string;
  ruc?: string;
  ownerName: string;
  ownerPhone?: string;
}): Promise<void> {
  const safeId = sanitizeId(params.company.id);
  const path = `companies/${safeId}`;
  const cleanCompanyName = clampMinStr(
    params.companyName,
    2,
    120,
    params.company.companyName || 'Mi Empresa'
  );
  const cleanOwnerName = clampMinStr(
    params.ownerName,
    1,
    80,
    params.company.ownerName || 'Responsable'
  );
  const cleanRuc = clampStr((params.ruc || '').replace(/[^0-9A-Za-z-]/g, ''), 20);
  const cleanPhone = clampStr(params.ownerPhone || '', 24);

  try {
    await updateDoc(doc(db, 'companies', safeId), {
      companyName: cleanCompanyName,
      ruc: cleanRuc,
      ownerName: cleanOwnerName,
      ownerPhone: cleanPhone,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

