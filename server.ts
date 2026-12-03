import 'dotenv/config';
import {GoogleGenAI} from '@google/genai';
import compression from 'compression';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import {Readable} from 'stream';
import type {ReadableStream as NodeWebReadableStream} from 'stream/web';
import {fileURLToPath} from 'url';
import {
  calcularCambioDePlan,
  calcularCobroBusesAdicionales,
  sugerirMejorPlan,
} from './src/services/billingMath';
import type {
  BillingCycle,
  PaymentGatewayProvider,
  PaymentOperationType,
  PlatformSettingsConfig,
  PricingPackage,
} from './src/types';
import {
  consultarEstado as consultarEstadoPasarela,
  crearCobro as crearCobroPasarela,
  getConfiguredGatewaysSummary,
  procesarWebhook as procesarWebhookPasarela,
} from './server/paymentGateways';
import {consumeRateLimit, extractClientIp} from './server/rateLimiter';

const __filename =
  typeof import.meta?.url === 'string' ? fileURLToPath(import.meta.url) : __filenameFallback();
const __dirname = path.dirname(__filename);

function __filenameFallback(): string {
  return path.resolve(process.cwd(), 'server.ts');
}

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.KRONOS_DATA_DIR || process.env.KRONO_DATA_DIR || process.env.GABY_DATA_DIR
  ? path.resolve(String(process.env.KRONOS_DATA_DIR || process.env.KRONO_DATA_DIR || process.env.GABY_DATA_DIR))
  : path.resolve(__dirname, 'data');
const DNI_CACHE_FILE = path.join(DATA_DIR, 'dni-cache.json');
const RUC_CACHE_FILE = path.join(DATA_DIR, 'ruc-cache.json');
const APISPERU_CONFIG_FILE = path.join(DATA_DIR, 'apisperu-config.json');
const APISPERU_STATS_FILE = path.join(DATA_DIR, 'apisperu-stats.json');
const DEVICE_SYNC_FILE = path.join(DATA_DIR, 'device-sync-status.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'server-settings.json');
const INTEGRATIONS_FILE = path.join(DATA_DIR, 'integrations.json');
const PAYMENT_WEBHOOKS_FILE = path.join(DATA_DIR, 'payment-webhooks.json');
const PAYMENT_GATEWAY_TX_FILE = path.join(DATA_DIR, 'payment-gateway-tx.json');
const TRIAL_CLAIMS_FILE = path.join(DATA_DIR, 'trial-claims.json');

function getFirebaseConfig(): {apiKey: string; projectId: string; firestoreDatabaseId: string} {
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as {
        apiKey?: string;
        projectId?: string;
        firestoreDatabaseId?: string;
      };
      return {
        apiKey: String(parsed.apiKey || '').trim(),
        projectId: String(parsed.projectId || '').trim(),
        firestoreDatabaseId: String(parsed.firestoreDatabaseId || '(default)').trim(),
      };
    }
  } catch {
    // ignore
  }
  return {apiKey: '', projectId: '', firestoreDatabaseId: '(default)'};
}

// Respaldo temporal de bootstrap mientras se configuran Custom Claims ({ admin: true } / { role: 'creator' }) y /admins/{uid}
const CREATOR_ADMIN_EMAIL = 'acunaalachep@gmail.com';
const AUTH_CACHE_TTL_MS = 20 * 1000;
const authorizedUserCache = new Map<
  string,
  {allowed: boolean; isCreator: boolean; isDriver: boolean; isTrial: boolean; expiresAt: number}
>();
const userMinuteLookupTimestamps = new Map<string, number[]>();

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  hasAdminClaim?: boolean;
  isCreator?: boolean;
  isDriver?: boolean;
  isTrial?: boolean;
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser | null> {
  const cleanToken = String(idToken || '').trim();
  const {apiKey} = getFirebaseConfig();
  if (!cleanToken || !apiKey) return null;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({idToken: cleanToken}),
        signal: AbortSignal.timeout(8000),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        customAttributes?: string;
      }>;
    };
    const u = data.users?.[0];
    if (!u || !u.localId || !u.email) return null;
    let hasAdminClaim = false;
    if (u.customAttributes) {
      try {
        const claims = JSON.parse(u.customAttributes) as Record<string, unknown>;
        hasAdminClaim = claims.admin === true || claims.role === 'creator';
      } catch {
        hasAdminClaim = false;
      }
    }
    return {
      uid: u.localId,
      email: u.email.toLowerCase(),
      emailVerified: Boolean(u.emailVerified),
      hasAdminClaim,
    };
  } catch {
    return null;
  }
}

function sanitizeFirestoreId(raw: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return clean || `id_${Date.now()}`;
}

async function fetchFirestoreDocWithToken(
  baseUrl: string,
  docPath: string,
  idToken: string
): Promise<{exists: boolean; fields?: Record<string, any>}> {
  try {
    const res = await fetch(`${baseUrl}/${docPath}`, {
      headers: {Authorization: `Bearer ${idToken}`},
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return {exists: false};
    const data = (await res.json()) as {fields?: Record<string, any>};
    return {exists: true, fields: data.fields || {}};
  } catch {
    return {exists: false};
  }
}

function parseFirestoreTimestampMs(val: unknown): number {
  const str = String((val as {timestampValue?: string})?.timestampValue || '').trim();
  if (!str) return 0;
  const ms = Date.parse(str);
  return Number.isFinite(ms) ? ms : 0;
}

function isFirestoreCompanyActive(fields: Record<string, any> | undefined): boolean {
  if (!fields) return false;
  if (fields.manualSuspended?.booleanValue === true) return false;
  const trialEnd = parseFirestoreTimestampMs(fields.trialEndsAt);
  const subEnd = parseFirestoreTimestampMs(fields.subscriptionEndsAt);
  const effectiveEnd = Math.max(trialEnd, subEnd);
  if (effectiveEnd <= 0 || Date.now() > effectiveEnd) return false;
  return true;
}

async function isAuthorizedKronosUser(
  verified: VerifiedFirebaseUser,
  idToken: string
): Promise<{allowed: boolean; isCreator: boolean; isDriver: boolean; isTrial: boolean}> {
  if (verified.hasAdminClaim && verified.emailVerified) {
    return {allowed: true, isCreator: true, isDriver: false, isTrial: false};
  }
  if (verified.email === CREATOR_ADMIN_EMAIL) {
    if (!verified.emailVerified) {
      return {allowed: false, isCreator: false, isDriver: false, isTrial: false};
    }
    return {allowed: true, isCreator: true, isDriver: false, isTrial: false};
  }

  const cacheKey = `${verified.uid}:${verified.email}`;
  const cached = authorizedUserCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      allowed: cached.allowed,
      isCreator: cached.isCreator,
      isDriver: cached.isDriver,
      isTrial: cached.isTrial,
    };
  }

  const {projectId, firestoreDatabaseId} = getFirebaseConfig();
  if (!projectId) return {allowed: false, isCreator: false, isDriver: false, isTrial: true};
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents`;

  const safeUid = sanitizeFirestoreId(verified.uid);
  const [driverLicDoc, adminDoc, ownerDoc] = await Promise.all([
    fetchFirestoreDocWithToken(baseUrl, `driver_licenses/${encodeURIComponent(safeUid)}`, idToken),
    fetchFirestoreDocWithToken(baseUrl, `admins/${encodeURIComponent(verified.uid)}`, idToken),
    fetchFirestoreDocWithToken(baseUrl, 'owner_designation/primary', idToken),
  ]);

  let allowed = false;
  let isCreatorResolved = false;
  let isDriver = false;
  let isTrial = true;

  const isDocInTrial = (fields: Record<string, any> | undefined): boolean => {
    if (!fields) return true;
    const trialEnd = parseFirestoreTimestampMs(fields.trialEndsAt);
    const subEnd = parseFirestoreTimestampMs(fields.subscriptionEndsAt);
    const pkgId = String(fields.packageId?.stringValue || '').trim();
    if (subEnd > trialEnd && subEnd > Date.now()) return false;
    if (pkgId && pkgId !== 'trial_7_days' && subEnd > Date.now()) return false;
    return true;
  };

  if (adminDoc.exists && verified.emailVerified) {
    allowed = true;
    isCreatorResolved = true;
    isTrial = false;
  } else if (
    verified.emailVerified &&
    ownerDoc.exists &&
    String(ownerDoc.fields?.ownerEmail?.stringValue || '').toLowerCase() === verified.email
  ) {
    allowed = true;
    isCreatorResolved = true;
    isTrial = false;
  } else if (driverLicDoc.exists) {
    allowed = isFirestoreCompanyActive(driverLicDoc.fields);
    isDriver = true;
    isTrial = isDocInTrial(driverLicDoc.fields);
    const compId = String(driverLicDoc.fields?.companyId?.stringValue || '').trim();
    if (compId) {
      const compDoc = await fetchFirestoreDocWithToken(
        baseUrl,
        `companies/${encodeURIComponent(compId)}`,
        idToken
      );
      if (compDoc.exists && isFirestoreCompanyActive(compDoc.fields)) {
        allowed = true;
        isTrial = isDocInTrial(compDoc.fields);
      }
    }
  } else {
    try {
      const qRes = await fetch(`${baseUrl}:runQuery`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          structuredQuery: {
            from: [{collectionId: 'buses'}],
            where: {
              fieldFilter: {
                field: {fieldPath: 'allowedEmails'},
                op: 'ARRAY_CONTAINS',
                value: {stringValue: verified.email},
              },
            },
            limit: 1,
          },
        }),
        signal: AbortSignal.timeout(6000),
      });
      if (qRes.ok) {
        const rows = (await qRes.json()) as Array<{document?: unknown}>;
        if (Array.isArray(rows) && rows.some((r) => Boolean(r.document))) {
          allowed = true;
          isDriver = true;
          isTrial = false;
        }
      }
    } catch {
      // ignore query failure
    }
  }

  if (allowed) {
    authorizedUserCache.set(cacheKey, {
      allowed: true,
      isCreator: isCreatorResolved,
      isDriver,
      isTrial,
      expiresAt: Date.now() + AUTH_CACHE_TTL_MS,
    });
  } else {
    authorizedUserCache.delete(cacheKey);
  }
  return {allowed, isCreator: isCreatorResolved, isDriver, isTrial};
}

async function requireSignedInFirebaseUser(
  req: express.Request,
  res: express.Response
): Promise<VerifiedFirebaseUser | null> {
  const authHeader = String(req.headers.authorization || '').trim();
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({
      error: 'Acceso exclusivo KRONOS. Inicia sesión con una cuenta autorizada.',
    });
    return null;
  }

  const verified = await verifyFirebaseIdToken(token);
  if (!verified) {
    res.status(401).json({error: 'Sesión inválida o expirada.'});
    return null;
  }

  let isCreator =
    verified.emailVerified &&
    (Boolean(verified.hasAdminClaim) || verified.email === CREATOR_ADMIN_EMAIL);

  if (!isCreator && verified.emailVerified) {
    const {projectId, firestoreDatabaseId} = getFirebaseConfig();
    if (projectId) {
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        projectId
      )}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents`;
      const adminDoc = await fetchFirestoreDocWithToken(
        baseUrl,
        `admins/${encodeURIComponent(verified.uid)}`,
        token
      );
      if (adminDoc.exists) {
        isCreator = true;
      }
    }
  }

  return {
    ...verified,
    isCreator,
  };
}

async function requireAuthorizedKronosUser(
  req: express.Request,
  res: express.Response
): Promise<VerifiedFirebaseUser | null> {
  const authHeader = String(req.headers.authorization || '').trim();
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({
      error: 'Acceso exclusivo KRONOS. Inicia sesión con una cuenta autorizada.',
    });
    return null;
  }

  const verified = await verifyFirebaseIdToken(token);
  if (!verified) {
    res.status(401).json({
      error: 'Sesión inválida o expirada. Vuelve a iniciar sesión en KRONOS.',
    });
    return null;
  }

  const authz = await isAuthorizedKronosUser(verified, token);
  if (!authz.allowed) {
    res.status(403).json({
      error:
        'Tu prueba gratis de 7 días terminó o tu cuenta está bloqueada. Renueva tu licencia con el desarrollador.',
    });
    return null;
  }

  return {
    ...verified,
    isCreator: authz.isCreator,
    isDriver: authz.isDriver,
    isTrial: authz.isTrial,
  };
}

interface CachedDniRecord {
  dni: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  fullName: string;
  codVerifica?: string;
  source: 'apisperu' | 'manual';
  cachedAt: string;
}

interface CachedRucRecord {
  ruc: string;
  razonSocial: string;
  nombreComercial?: string;
  estado?: string;
  condicion?: string;
  direccion?: string;
  departamento?: string;
  provincia?: string;
  distrito?: string;
  source: 'apisperu' | 'manual';
  cachedAt: string;
}

interface ApisPeruConfigStore {
  customToken: string;
  monthlyLimit: number;
  trialUserLimit: number;
  paidUserLimit: number;
  perMinuteUserLimit: number;
  updatedAt: string;
}

interface ApisPeruQueryLogEntry {
  id: string;
  type: 'DNI' | 'RUC';
  value: string;
  resultName: string;
  userEmail: string;
  at: string;
  httpStatus?: number;
}

interface ApisPeruStatsStore {
  monthKey: string;
  monthUsed: number;
  dayKey: string;
  dayUsed: number;
  weekKey: string;
  weekUsed: number;
  totalRealQueries: number;
  cacheHitsSaved: number;
  lastResetAt: string;
  updatedAt: string;
  recentRealLookups: ApisPeruQueryLogEntry[];
  userMonthlyUsage: Record<string, {monthKey: string; count: number}>;
}

interface DeviceSyncSummary {
  deviceId: string;
  userEmail: string;
  displayName?: string;
  role: string;
  plate?: string;
  pendingSyncCount: number;
  pendingLookupCount: number;
  isOnline: boolean;
  lastSeenAt: string;
  forceResyncRequestedAt?: string;
}

interface ServerSettings {
  adminPin: string;
  choferPin: string;
  busPins: Record<string, string>;
  publicAppUrl?: string;
  sheetEditPin?: string;
  updatedAt: string;
}

interface MakeDispatchLogEntry {
  id: string;
  event: string;
  delivered: boolean;
  httpStatus?: number;
  error?: string;
  timestamp: string;
}

interface IntegrationsStore {
  makeWebhookUrl: string;
  makeSecret: string;
  autoSendScan: boolean;
  autoSendCritical: boolean;
  autoSendGarita: boolean;
  autoSendBilling: boolean;
  recentLogs: MakeDispatchLogEntry[];
  updatedAt: string;
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, {recursive: true});
  }
}

function getPeruDateKeys(nowMs = Date.now()): {dayKey: string; weekKey: string; monthKey: string} {
  // Peru standard time UTC-5
  const peru = new Date(nowMs - 5 * 3600 * 1000);
  const y = peru.getUTCFullYear();
  const m = String(peru.getUTCMonth() + 1).padStart(2, '0');
  const d = String(peru.getUTCDate()).padStart(2, '0');
  const dayKey = `${y}-${m}-${d}`;
  const monthKey = `${y}-${m}`;
  // Calculate Monday-start week key in UTC on shifted date
  const temp = new Date(Date.UTC(y, peru.getUTCMonth(), peru.getUTCDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((temp.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  const weekKey = `${temp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
  return {dayKey, weekKey, monthKey};
}

function readDniCache(): Record<string, CachedDniRecord> {
  ensureDataDir();
  if (!fs.existsSync(DNI_CACHE_FILE)) return {};
  try {
    return JSON.parse(fs.readFileSync(DNI_CACHE_FILE, 'utf-8')) as Record<string, CachedDniRecord>;
  } catch {
    return {};
  }
}

function writeDniCache(cache: Record<string, CachedDniRecord>) {
  ensureDataDir();
  fs.writeFileSync(DNI_CACHE_FILE, JSON.stringify(cache, null, 2), 'utf-8');
}

function readRucCache(): Record<string, CachedRucRecord> {
  ensureDataDir();
  if (!fs.existsSync(RUC_CACHE_FILE)) return {};
  try {
    return JSON.parse(fs.readFileSync(RUC_CACHE_FILE, 'utf-8')) as Record<string, CachedRucRecord>;
  } catch {
    return {};
  }
}

function writeRucCache(cache: Record<string, CachedRucRecord>) {
  ensureDataDir();
  fs.writeFileSync(RUC_CACHE_FILE, JSON.stringify(cache, null, 2), 'utf-8');
}

function readApisPeruConfig(): ApisPeruConfigStore {
  ensureDataDir();
  const defaults: ApisPeruConfigStore = {
    customToken: '',
    monthlyLimit: 1000,
    trialUserLimit: 20,
    paidUserLimit: 300,
    perMinuteUserLimit: 12,
    updatedAt: new Date().toISOString(),
  };
  if (!fs.existsSync(APISPERU_CONFIG_FILE)) return defaults;
  try {
    const parsed = JSON.parse(fs.readFileSync(APISPERU_CONFIG_FILE, 'utf-8')) as Partial<ApisPeruConfigStore>;
    return {
      customToken: String(parsed.customToken || '').trim(),
      monthlyLimit: Math.max(10, Math.round(Number(parsed.monthlyLimit) || 1000)),
      trialUserLimit: Math.max(1, Math.round(Number(parsed.trialUserLimit) || 20)),
      paidUserLimit: Math.max(5, Math.round(Number(parsed.paidUserLimit) || 300)),
      perMinuteUserLimit: Math.max(3, Math.round(Number(parsed.perMinuteUserLimit) || 12)),
      updatedAt: String(parsed.updatedAt || defaults.updatedAt),
    };
  } catch {
    return defaults;
  }
}

function writeApisPeruConfig(cfg: ApisPeruConfigStore) {
  ensureDataDir();
  fs.writeFileSync(APISPERU_CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf-8');
}

function readApisPeruStats(): ApisPeruStatsStore {
  ensureDataDir();
  const keys = getPeruDateKeys();
  const defaults: ApisPeruStatsStore = {
    monthKey: keys.monthKey,
    monthUsed: 0,
    dayKey: keys.dayKey,
    dayUsed: 0,
    weekKey: keys.weekKey,
    weekUsed: 0,
    totalRealQueries: 0,
    cacheHitsSaved: 0,
    lastResetAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    recentRealLookups: [],
    userMonthlyUsage: {},
  };
  let stats = defaults;
  if (fs.existsSync(APISPERU_STATS_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(APISPERU_STATS_FILE, 'utf-8')) as Partial<ApisPeruStatsStore>;
      stats = {
        ...defaults,
        ...parsed,
        recentRealLookups: Array.isArray(parsed.recentRealLookups)
          ? parsed.recentRealLookups.slice(0, 20)
          : [],
        userMonthlyUsage:
          parsed.userMonthlyUsage && typeof parsed.userMonthlyUsage === 'object'
            ? parsed.userMonthlyUsage
            : {},
      };
    } catch {
      stats = defaults;
    }
  }
  let rolled = false;
  if (stats.monthKey !== keys.monthKey) {
    stats.monthKey = keys.monthKey;
    stats.monthUsed = 0;
    stats.userMonthlyUsage = {};
    rolled = true;
  }
  if (stats.weekKey !== keys.weekKey) {
    stats.weekKey = keys.weekKey;
    stats.weekUsed = 0;
    rolled = true;
  }
  if (stats.dayKey !== keys.dayKey) {
    stats.dayKey = keys.dayKey;
    stats.dayUsed = 0;
    rolled = true;
  }
  if (rolled) {
    writeApisPeruStats(stats);
  }
  return stats;
}

function writeApisPeruStats(stats: ApisPeruStatsStore) {
  ensureDataDir();
  fs.writeFileSync(
    APISPERU_STATS_FILE,
    JSON.stringify(
      {
        ...stats,
        recentRealLookups: stats.recentRealLookups.slice(0, 20),
        updatedAt: new Date().toISOString(),
      },
      null,
      2
    ),
    'utf-8'
  );
}

function recordRealApisPeruQuery(
  type: 'DNI' | 'RUC',
  value: string,
  resultName: string,
  userEmail: string,
  httpStatus = 200
) {
  const stats = readApisPeruStats();
  const keys = getPeruDateKeys();
  stats.monthUsed += 1;
  stats.dayUsed += 1;
  stats.weekUsed += 1;
  stats.totalRealQueries += 1;
  const emailKey = String(userEmail || 'desconocido').toLowerCase();
  const prevUser = stats.userMonthlyUsage[emailKey];
  stats.userMonthlyUsage[emailKey] = {
    monthKey: keys.monthKey,
    count: prevUser && prevUser.monthKey === keys.monthKey ? prevUser.count + 1 : 1,
  };
  stats.recentRealLookups = [
    {
      id: `ap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type,
      value,
      resultName: String(resultName || '-').slice(0, 120),
      userEmail: emailKey,
      at: new Date().toISOString(),
      httpStatus,
    },
    ...stats.recentRealLookups,
  ].slice(0, 20);
  writeApisPeruStats(stats);
}

function recordApisPeruCacheHit() {
  const stats = readApisPeruStats();
  stats.cacheHitsSaved += 1;
  writeApisPeruStats(stats);
}

function readDeviceSyncMap(): Record<string, DeviceSyncSummary> {
  ensureDataDir();
  if (!fs.existsSync(DEVICE_SYNC_FILE)) return {};
  try {
    return JSON.parse(fs.readFileSync(DEVICE_SYNC_FILE, 'utf-8')) as Record<string, DeviceSyncSummary>;
  } catch {
    return {};
  }
}

function writeDeviceSyncMap(map: Record<string, DeviceSyncSummary>) {
  ensureDataDir();
  fs.writeFileSync(DEVICE_SYNC_FILE, JSON.stringify(map, null, 2), 'utf-8');
}

function readSettings(): ServerSettings {
  ensureDataDir();
  const envAdminPin = (
    process.env.KRONOS_SHEET_EDIT_PIN ||
    process.env.KRONO_SHEET_EDIT_PIN ||
    process.env.GABY_SHEET_EDIT_PIN
  )?.trim();
  const envChoferPin = (
    process.env.KRONOS_CHOFER_PIN ||
    process.env.KRONO_CHOFER_PIN ||
    process.env.GABY_CHOFER_PIN
  )?.trim();
  const defaults: ServerSettings = {
    adminPin: envAdminPin || '',
    choferPin: envChoferPin || '',
    busPins: {},
    publicAppUrl: (process.env.RENDER_EXTERNAL_URL || process.env.KRONOS_PUBLIC_URL || '').trim(),
    updatedAt: new Date().toISOString(),
  };

  if (!fs.existsSync(SETTINGS_FILE)) return defaults;
  try {
    const parsed = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8')) as Partial<ServerSettings>;
    return {
      adminPin: String(parsed.adminPin || parsed.sheetEditPin || defaults.adminPin || '').trim(),
      choferPin: String(parsed.choferPin || defaults.choferPin || '').trim(),
      busPins: parsed.busPins && typeof parsed.busPins === 'object' ? parsed.busPins : {},
      publicAppUrl: String(parsed.publicAppUrl || defaults.publicAppUrl || '').trim(),
      updatedAt: parsed.updatedAt || defaults.updatedAt,
    };
  } catch {
    return defaults;
  }
}

function writeSettings(settings: ServerSettings) {
  ensureDataDir();
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2), 'utf-8');
}

function readIntegrations(): IntegrationsStore {
  ensureDataDir();
  const envMakeUrl = (
    process.env.KRONOS_MAKE_WEBHOOK_URL ||
    process.env.KRONO_MAKE_WEBHOOK_URL ||
    process.env.GABY_MAKE_WEBHOOK_URL ||
    ''
  ).trim();
  const defaults: IntegrationsStore = {
    makeWebhookUrl: envMakeUrl,
    makeSecret: '',
    autoSendScan: false,
    autoSendCritical: true,
    autoSendGarita: true,
    autoSendBilling: true,
    recentLogs: [],
    updatedAt: new Date().toISOString(),
  };

  if (!fs.existsSync(INTEGRATIONS_FILE)) return defaults;
  try {
    const parsed = JSON.parse(fs.readFileSync(INTEGRATIONS_FILE, 'utf-8')) as Partial<IntegrationsStore>;
    return {
      makeWebhookUrl: (parsed.makeWebhookUrl ?? defaults.makeWebhookUrl).trim(),
      makeSecret: String(parsed.makeSecret || ''),
      autoSendScan: Boolean(parsed.autoSendScan),
      autoSendCritical: parsed.autoSendCritical !== undefined ? Boolean(parsed.autoSendCritical) : true,
      autoSendGarita: parsed.autoSendGarita !== undefined ? Boolean(parsed.autoSendGarita) : true,
      autoSendBilling: parsed.autoSendBilling !== undefined ? Boolean(parsed.autoSendBilling) : true,
      recentLogs: Array.isArray(parsed.recentLogs) ? parsed.recentLogs.slice(0, 20) : [],
      updatedAt: parsed.updatedAt || defaults.updatedAt,
    };
  } catch {
    return defaults;
  }
}

function writeIntegrations(store: IntegrationsStore) {
  ensureDataDir();
  fs.writeFileSync(
    INTEGRATIONS_FILE,
    JSON.stringify({...store, recentLogs: store.recentLogs.slice(0, 20)}, null, 2),
    'utf-8'
  );
}

async function startServer() {
  const app = express();
  app.use(
    compression({
      filter: (req, res) => {
        if (req.path.startsWith('/download/') || /\.(?:apk|exe)$/i.test(req.path)) {
          return false;
        }
        return compression.filter(req, res);
      },
    })
  );
  app.use(
    express.json({
      limit: '8mb',
      verify: (req, _res, buf) => {
        (req as express.Request & {rawBody?: string}).rawBody = buf.toString('utf-8');
      },
    })
  );

  // CORS for Capacitor Android/iOS APK, Firebase Hosting, Render, and Web origins
  app.use((req, res, next) => {
    const origin = String(req.headers.origin || '').trim();
    const dynamicOrigins = new Set<string>();
    const rawOriginCandidates = [
      process.env.KRONOS_PUBLIC_URL,
      process.env.RENDER_EXTERNAL_URL,
      process.env.SHARED_APP_URL,
      process.env.APP_URL,
      readSettings().publicAppUrl,
    ];
    for (const candidate of rawOriginCandidates) {
      const clean = String(candidate || '').trim();
      if (!clean) continue;
      try {
        const parsed = new URL(clean);
        dynamicOrigins.add(parsed.origin);
        if (parsed.hostname.startsWith('ais-dev-')) {
          dynamicOrigins.add(`${parsed.protocol}//${parsed.hostname.replace(/^ais-dev-/, 'ais-pre-')}${parsed.port ? `:${parsed.port}` : ''}`);
        } else if (parsed.hostname.startsWith('ais-pre-')) {
          dynamicOrigins.add(`${parsed.protocol}//${parsed.hostname.replace(/^ais-pre-/, 'ais-dev-')}${parsed.port ? `:${parsed.port}` : ''}`);
        }
      } catch {
        // ignore invalid URL candidate
      }
    }

    const allowedOrigin =
      !origin ||
      origin === 'https://localhost' ||
      origin === 'http://localhost' ||
      origin.startsWith('http://localhost:') ||
      origin.startsWith('https://localhost:') ||
      origin.startsWith('http://127.0.0.1:') ||
      origin === 'capacitor://localhost' ||
      origin === 'ionic://localhost' ||
      origin.endsWith('.onrender.com') ||
      origin.endsWith('.run.app') ||
      origin.endsWith('.web.app') ||
      origin.endsWith('.firebaseapp.com') ||
      dynamicOrigins.has(origin);
    if (allowedOrigin && origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type,Authorization,x-kronos-apikey,x-krono-apikey'
      );
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  const resolveAndroidTwaConfig = () => {
    const rawPkg = String(process.env.ANDROID_TWA_PACKAGE || '').trim();
    const pkg = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$/.test(rawPkg)
      ? rawPkg
      : 'com.kronos.flotas';
    const rawFps = String(process.env.ANDROID_TWA_SHA256_FINGERPRINTS || '').trim();
    const fingerprints = rawFps
      ? rawFps
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter((s) => /^[0-9A-F]{2}(:[0-9A-F]{2}){31}$/.test(s))
      : [];
    return {pkg, fingerprints};
  };

  // Play Store TWA Digital Asset Links
  app.get('/.well-known/assetlinks.json', (_req, res) => {
    const {pkg, fingerprints} = resolveAndroidTwaConfig();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.json([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: pkg,
          sha256_cert_fingerprints: fingerprints,
        },
      },
    ]);
  });

  const getApisPeruTokenInfo = (): {
    token: string;
    hasCustomToken: boolean;
    source: 'admin' | 'env' | 'none';
    mask: string;
  } => {
    const cfg = readApisPeruConfig();
    if (cfg.customToken && cfg.customToken !== 'TU_TOKEN_DE_APISPERU_AQUI') {
      const t = cfg.customToken;
      return {
        token: t,
        hasCustomToken: true,
        source: 'admin',
        mask: t.length > 6 ? `••••••${t.slice(-4)}` : '••••',
      };
    }
    const candidates = [
      process.env.APISPERU_TOKEN,
      process.env.APIS_PERU_TOKEN,
      process.env.TOKEN_APISPERU,
      process.env.APISPERU_API_KEY,
      process.env.VITE_APISPERU_TOKEN,
    ];
    for (const raw of candidates) {
      const val = String(raw || '').trim();
      if (val && val !== 'TU_TOKEN_DE_APISPERU_AQUI') {
        return {
          token: val,
          hasCustomToken: false,
          source: 'env',
          mask: val.length > 6 ? `••••••${val.slice(-4)}` : '••••',
        };
      }
    }
    return {token: '', hasCustomToken: false, source: 'none', mask: ''};
  };

  const getApisPeruToken = (): string => getApisPeruTokenInfo().token;

  const checkUserLookupAllowance = (
    authUser: VerifiedFirebaseUser
  ): {ok: true} | {ok: false; status: number; code: string; error: string} => {
    const cfg = readApisPeruConfig();
    const stats = readApisPeruStats();

    if (stats.monthUsed >= cfg.monthlyLimit) {
      return {
        ok: false,
        status: 429,
        code: 'GLOBAL_LIMIT_REACHED',
        error: `Límite mensual global de APISPERU alcanzado (${stats.monthUsed} de ${cfg.monthlyLimit} créditos). Los datos en caché siguen funcionando; usa ingreso manual para nuevos registros.`,
      };
    }

    if (authUser.isCreator) {
      return {ok: true};
    }

    // Per-minute anti-abuse check
    const now = Date.now();
    const recentHits = (userMinuteLookupTimestamps.get(authUser.email) || []).filter(
      (ts) => now - ts < 60_000
    );
    if (recentHits.length >= cfg.perMinuteUserLimit) {
      return {
        ok: false,
        status: 429,
        code: 'RATE_LIMIT_MINUTE',
        error: `Demasiadas consultas en 1 minuto (máx ${cfg.perMinuteUserLimit}/min). Espera unos segundos.`,
      };
    }

    const userLimit = authUser.isTrial ? cfg.trialUserLimit : cfg.paidUserLimit;
    const keys = getPeruDateKeys(now);
    const prev = stats.userMonthlyUsage[authUser.email];
    const used = prev && prev.monthKey === keys.monthKey ? prev.count : 0;
    if (used >= userLimit) {
      return {
        ok: false,
        status: 429,
        code: 'USER_QUOTA_REACHED',
        error: authUser.isTrial
          ? `Alcanzaste tu límite de ${userLimit} consultas nuevas en prueba gratis. Contrata un plan o ingresa manualmente.`
          : `Alcanzaste tu límite mensual de ${userLimit} consultas nuevas a APISPERU. Usa registro manual para DNIs nuevos.`,
      };
    }

    recentHits.push(now);
    userMinuteLookupTimestamps.set(authUser.email, recentHits);
    return {ok: true};
  };

  const buildQuotaPayload = (authUser: VerifiedFirebaseUser) => {
    const cfg = readApisPeruConfig();
    const stats = readApisPeruStats();
    const keys = getPeruDateKeys();
    const userUsed =
      stats.userMonthlyUsage[authUser.email]?.monthKey === keys.monthKey
        ? stats.userMonthlyUsage[authUser.email].count
        : 0;
    const limit = authUser.isCreator
      ? cfg.monthlyLimit
      : authUser.isTrial
      ? cfg.trialUserLimit
      : cfg.paidUserLimit;
    const globalBlocked = stats.monthUsed >= cfg.monthlyLimit;
    const userBlocked = !authUser.isCreator && userUsed >= limit;
    return {
      configured: Boolean(getApisPeruToken()),
      unlimited: Boolean(authUser.isCreator) && !globalBlocked,
      used: authUser.isCreator ? stats.monthUsed : userUsed,
      limit,
      remaining: Math.max(0, limit - (authUser.isCreator ? stats.monthUsed : userUsed)),
      globalMonthUsed: stats.monthUsed,
      globalMonthLimit: cfg.monthlyLimit,
      globalBlocked,
      userBlocked,
      isTrial: Boolean(authUser.isTrial),
    };
  };

  // Health & token status (never exposes actual token or API keys)
  app.get('/api/health', (_req, res) => {
    const cache = readDniCache();
    const rucCache = readRucCache();
    const settings = readSettings();
    const customDomainRaw =
      [process.env.RENDER_EXTERNAL_URL, process.env.KRONOS_PUBLIC_URL, settings.publicAppUrl]
        .map((v) => String(v || '').trim())
        .find((v) => Boolean(v) && /^https?:\/\//i.test(v)) || '';
    const aiStudioRaw =
      [process.env.SHARED_APP_URL, process.env.APP_URL]
        .map((v) => String(v || '').trim())
        .find((v) => Boolean(v) && v !== 'MY_APP_URL' && /^https?:\/\//i.test(v)) || '';
    const rawAppUrl = customDomainRaw || aiStudioRaw;
    const sharedAppUrl = rawAppUrl.startsWith('https://ais-dev-')
      ? rawAppUrl.replace('https://ais-dev-', 'https://ais-pre-')
      : rawAppUrl;
    const aiStudioUrl = aiStudioRaw.startsWith('https://ais-dev-')
      ? aiStudioRaw.replace('https://ais-dev-', 'https://ais-pre-')
      : aiStudioRaw;

    let appVersion = '1.0.0';
    let buildId = '';
    let builtAt = '';
    try {
      const distDir = process.env.KRONOS_DIST_DIR || process.env.KRONO_DIST_DIR || process.env.GABY_DIST_DIR
        ? path.resolve(String(process.env.KRONOS_DIST_DIR || process.env.KRONO_DIST_DIR || process.env.GABY_DIST_DIR))
        : path.resolve(__dirname, 'dist');
      const versionFile = path.join(distDir, 'version.json');
      if (fs.existsSync(versionFile)) {
        const parsed = JSON.parse(fs.readFileSync(versionFile, 'utf-8')) as {
          version?: string;
          buildId?: string;
          builtAt?: string;
        };
        appVersion = String(parsed.version || appVersion);
        buildId = String(parsed.buildId || '');
        builtAt = String(parsed.builtAt || '');
      } else {
        const pkgFile = path.resolve(__dirname, 'package.json');
        if (fs.existsSync(pkgFile)) {
          const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf-8')) as {version?: string};
          appVersion = String(pkg.version || appVersion);
        }
      }
    } catch {
      // ignore version metadata read errors
    }

    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.json({
      ok: true,
      app: 'KRONOS',
      appVersion,
      buildId,
      builtAt,
      apisperuConfigured: Boolean(getApisPeruToken()),
      geminiConfigured: Boolean(
        process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
      ),
      twaConfigured: resolveAndroidTwaConfig().fingerprints.length > 0,
      twaPackage: resolveAndroidTwaConfig().pkg,
      cachedCount: Object.keys(cache).length,
      cachedRucCount: Object.keys(rucCache).length,
      sharedAppUrl,
      customPublicUrl: customDomainRaw,
      aiStudioUrl,
      apkDownloadUrl: '/download/KRONOS-Android.apk',
      isRenderHosted: Boolean(process.env.RENDER_EXTERNAL_URL || process.env.RENDER),
    });
  });

  const APK_UPSTREAM_URL =
    'https://github.com/percy000777/Kronoa-app/releases/latest/download/KRONOS-Android.apk';
  const EXE_UPSTREAM_URL =
    'https://github.com/percy000777/Kronoa-app/releases/latest/download/KRONOS-Windows-Setup.exe';

  const streamDirectInstaller = async (
    req: express.Request,
    res: express.Response,
    opts: {
      filename: string;
      contentType: string;
      localCandidates: string[];
      upstreamUrl: string;
    }
  ) => {
    for (const candidate of opts.localCandidates) {
      if (fs.existsSync(candidate)) {
        const stat = fs.statSync(candidate);
        res.setHeader('Content-Type', opts.contentType);
        res.setHeader('Content-Disposition', `attachment; filename="${opts.filename}"`);
        res.setHeader('Content-Length', String(stat.size));
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        const stream = fs.createReadStream(candidate);
        req.on('close', () => stream.destroy());
        stream.pipe(res);
        return;
      }
    }

    try {
      const upstreamHeaders: Record<string, string> = {
        'User-Agent': 'KRONOS-Flotas-Downloader/1.0',
      };
      if (typeof req.headers.range === 'string' && req.headers.range.trim()) {
        upstreamHeaders.Range = req.headers.range;
      }
      const upstreamRes = await fetch(opts.upstreamUrl, {
        headers: upstreamHeaders,
        redirect: 'follow',
        signal: AbortSignal.timeout(45000),
      });

      if (!upstreamRes.ok || !upstreamRes.body) {
        res.redirect(302, opts.upstreamUrl);
        return;
      }

      res.status(upstreamRes.status);
      res.setHeader('Content-Type', opts.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${opts.filename}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      const len = upstreamRes.headers.get('content-length');
      if (len) res.setHeader('Content-Length', len);
      const contentRange = upstreamRes.headers.get('content-range');
      if (contentRange) res.setHeader('Content-Range', contentRange);
      const acceptRanges = upstreamRes.headers.get('accept-ranges');
      res.setHeader('Accept-Ranges', acceptRanges || 'bytes');

      const nodeStream = Readable.fromWeb(
        upstreamRes.body as unknown as NodeWebReadableStream
      );
      req.on('close', () => {
        nodeStream.destroy();
      });
      nodeStream.on('error', () => {
        if (!res.headersSent) {
          res.redirect(302, opts.upstreamUrl);
        } else {
          res.end();
        }
      });
      nodeStream.pipe(res);
    } catch {
      if (!res.headersSent) {
        res.redirect(302, opts.upstreamUrl);
      } else {
        res.end();
      }
    }
  };

  app.get(['/download/KRONOS-Android.apk', '/KRONOS-Android.apk'], async (req, res) => {
    await streamDirectInstaller(req, res, {
      filename: 'KRONOS-Android.apk',
      contentType: 'application/vnd.android.package-archive',
      localCandidates: [
        path.resolve(__dirname, 'public', 'KRONOS-Android.apk'),
        path.resolve(__dirname, 'public', 'downloads', 'KRONOS-Android.apk'),
        path.resolve(__dirname, 'dist', 'KRONOS-Android.apk'),
      ],
      upstreamUrl: APK_UPSTREAM_URL,
    });
  });

  app.get(['/download/KRONOS-Windows-Setup.exe', '/KRONOS-Windows-Setup.exe'], async (req, res) => {
    await streamDirectInstaller(req, res, {
      filename: 'KRONOS-Windows-Setup.exe',
      contentType: 'application/vnd.microsoft.portable-executable',
      localCandidates: [
        path.resolve(__dirname, 'public', 'KRONOS-Windows-Setup.exe'),
        path.resolve(__dirname, 'public', 'downloads', 'KRONOS-Windows-Setup.exe'),
        path.resolve(__dirname, 'dist', 'KRONOS-Windows-Setup.exe'),
      ],
      upstreamUrl: EXE_UPSTREAM_URL,
    });
  });

  app.post('/api/domain', async (req, res) => {
    const authUser = await requireAuthorizedKronosUser(req, res);
    if (!authUser) return;
    if (!authUser.isCreator) {
      res.status(403).json({ok: false, error: 'Solo el Creador puede configurar el dominio público.'});
      return;
    }

    const raw = String((req.body as {publicAppUrl?: string})?.publicAppUrl || '').trim();
    let normalized = '';
    if (raw) {
      const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      try {
        const parsed = new URL(withScheme);
        normalized = `${parsed.origin}/`;
      } catch {
        res.status(400).json({
          ok: false,
          error: 'Ingresa un dominio válido (ej. https://kronos-flotas.onrender.com).',
        });
        return;
      }
    }

    const settings = readSettings();
    writeSettings({
      ...settings,
      publicAppUrl: normalized,
      updatedAt: new Date().toISOString(),
    });
    res.json({ok: true, publicAppUrl: normalized});
  });

  // --- APISPERU QUOTA & DEVELOPER ADMIN CONTROL (Token never exposed to client) ---
  app.get('/api/apisperu/quota', async (req, res) => {
    const authUser = await requireAuthorizedKronosUser(req, res);
    if (!authUser) return;
    res.json(buildQuotaPayload(authUser));
  });

  app.get('/api/apisperu/admin', async (req, res) => {
    const authUser = await requireAuthorizedKronosUser(req, res);
    if (!authUser) return;
    if (!authUser.isCreator) {
      res.status(403).json({ok: false, error: 'Solo el Desarrollador / Super Admin puede acceder.'});
      return;
    }
    const cfg = readApisPeruConfig();
    const stats = readApisPeruStats();
    const tokenInfo = getApisPeruTokenInfo();
    const dniCache = readDniCache();
    const rucCache = readRucCache();
    const percentUsed =
      cfg.monthlyLimit > 0 ? Math.min(100, Math.round((stats.monthUsed / cfg.monthlyLimit) * 100)) : 0;
    const alertLevel =
      stats.monthUsed >= cfg.monthlyLimit
        ? '100'
        : percentUsed >= 90
        ? '90'
        : percentUsed >= 70
        ? '70'
        : 'ok';

    res.json({
      configured: Boolean(tokenInfo.token),
      hasCustomToken: tokenInfo.hasCustomToken,
      tokenMask: tokenInfo.mask,
      tokenSource: tokenInfo.source,
      monthKey: stats.monthKey,
      monthUsed: stats.monthUsed,
      monthLimit: cfg.monthlyLimit,
      percentUsed,
      alertLevel,
      todayUsed: stats.dayUsed,
      weekUsed: stats.weekUsed,
      totalRealQueries: stats.totalRealQueries,
      cacheHitsSaved: stats.cacheHitsSaved,
      cachedDniCount: Object.keys(dniCache).length,
      cachedRucCount: Object.keys(rucCache).length,
      trialUserLimit: cfg.trialUserLimit,
      paidUserLimit: cfg.paidUserLimit,
      perMinuteUserLimit: cfg.perMinuteUserLimit,
      lastResetAt: stats.lastResetAt,
      updatedAt: cfg.updatedAt,
      recentRealLookups: stats.recentRealLookups,
    });
  });

  app.post('/api/apisperu/admin', async (req, res) => {
    const authUser = await requireAuthorizedKronosUser(req, res);
    if (!authUser) return;
    if (!authUser.isCreator) {
      res.status(403).json({ok: false, error: 'Solo el Desarrollador / Super Admin puede modificar APISPERU.'});
      return;
    }
    const body = (req.body || {}) as {
      action?: 'update_token' | 'clear_token' | 'update_limits' | 'reset_counter';
      token?: string;
      monthlyLimit?: number;
      trialUserLimit?: number;
      paidUserLimit?: number;
      perMinuteUserLimit?: number;
    };

    const cfg = readApisPeruConfig();
    if (body.action === 'update_token') {
      const cleanToken = String(body.token || '').trim();
      if (cleanToken.length < 10) {
        res.status(400).json({ok: false, error: 'El token de APISPERU es demasiado corto.'});
        return;
      }
      writeApisPeruConfig({...cfg, customToken: cleanToken, updatedAt: new Date().toISOString()});
    } else if (body.action === 'clear_token') {
      writeApisPeruConfig({...cfg, customToken: '', updatedAt: new Date().toISOString()});
    } else if (body.action === 'update_limits') {
      writeApisPeruConfig({
        ...cfg,
        monthlyLimit:
          body.monthlyLimit !== undefined
            ? Math.max(10, Math.round(Number(body.monthlyLimit) || 1000))
            : cfg.monthlyLimit,
        trialUserLimit:
          body.trialUserLimit !== undefined
            ? Math.max(1, Math.round(Number(body.trialUserLimit) || 20))
            : cfg.trialUserLimit,
        paidUserLimit:
          body.paidUserLimit !== undefined
            ? Math.max(5, Math.round(Number(body.paidUserLimit) || 300))
            : cfg.paidUserLimit,
        perMinuteUserLimit:
          body.perMinuteUserLimit !== undefined
            ? Math.max(3, Math.round(Number(body.perMinuteUserLimit) || 12))
            : cfg.perMinuteUserLimit,
        updatedAt: new Date().toISOString(),
      });
    } else if (body.action === 'reset_counter') {
      const stats = readApisPeruStats();
      writeApisPeruStats({
        ...stats,
        monthUsed: 0,
        dayUsed: 0,
        weekUsed: 0,
        userMonthlyUsage: {},
        lastResetAt: new Date().toISOString(),
      });
    } else {
      res.status(400).json({ok: false, error: 'Acción no reconocida.'});
      return;
    }

    // Return refreshed telemetry
    const nextCfg = readApisPeruConfig();
    const nextStats = readApisPeruStats();
    const tokenInfo = getApisPeruTokenInfo();
    const dniCache = readDniCache();
    const rucCache = readRucCache();
    const percentUsed =
      nextCfg.monthlyLimit > 0
        ? Math.min(100, Math.round((nextStats.monthUsed / nextCfg.monthlyLimit) * 100))
        : 0;
    const alertLevel =
      nextStats.monthUsed >= nextCfg.monthlyLimit
        ? '100'
        : percentUsed >= 90
        ? '90'
        : percentUsed >= 70
        ? '70'
        : 'ok';
    res.json({
      ok: true,
      telemetry: {
        configured: Boolean(tokenInfo.token),
        hasCustomToken: tokenInfo.hasCustomToken,
        tokenMask: tokenInfo.mask,
        tokenSource: tokenInfo.source,
        monthKey: nextStats.monthKey,
        monthUsed: nextStats.monthUsed,
        monthLimit: nextCfg.monthlyLimit,
        percentUsed,
        alertLevel,
        todayUsed: nextStats.dayUsed,
        weekUsed: nextStats.weekUsed,
        totalRealQueries: nextStats.totalRealQueries,
        cacheHitsSaved: nextStats.cacheHitsSaved,
        cachedDniCount: Object.keys(dniCache).length,
        cachedRucCount: Object.keys(rucCache).length,
        trialUserLimit: nextCfg.trialUserLimit,
        paidUserLimit: nextCfg.paidUserLimit,
        perMinuteUserLimit: nextCfg.perMinuteUserLimit,
        lastResetAt: nextStats.lastResetAt,
        updatedAt: nextCfg.updatedAt,
        recentRealLookups: nextStats.recentRealLookups,
      },
    });
  });

  // Incremental central cache sync (DNIs + RUCs updated since optional ISO timestamp)
  app.get('/api/cache/sync', async (req, res) => {
    const authUser = await requireAuthorizedKronosUser(req, res);
    if (!authUser) return;
    const sinceRaw = String(req.query.since || '').trim();
    const sinceMs = sinceRaw ? Date.parse(sinceRaw) : 0;
    const hasSince = Number.isFinite(sinceMs) && sinceMs > 0;

    const dniCache = readDniCache();
    const rucCache = readRucCache();
    const dnis = Object.values(dniCache).filter((item) => {
      if (!hasSince) return true;
      const ms = Date.parse(String(item.cachedAt || ''));
      return !Number.isFinite(ms) || ms >= sinceMs;
    });
    const rucs = Object.values(rucCache).filter((item) => {
      if (!hasSince) return true;
      const ms = Date.parse(String(item.cachedAt || ''));
      return !Number.isFinite(ms) || ms >= sinceMs;
    });

    res.json({
      ok: true,
      serverTimestamp: new Date().toISOString(),
      dnis,
      rucs,
      totalDnis: Object.keys(dniCache).length,
      totalRucs: Object.keys(rucCache).length,
    });
  });

  // Get entire DNI cache for offline sync (authorized KRONOS users only)
  app.get('/api/cache/dni', async (req, res) => {
    const authUser = await requireAuthorizedKronosUser(req, res);
    if (!authUser) return;
    const cache = readDniCache();
    res.json({records: Object.values(cache)});
  });

  // Save/merge DNI records into persistent server cache (authorized KRONOS users only)
  app.post('/api/cache/dni', async (req, res) => {
    const authUser = await requireAuthorizedKronosUser(req, res);
    if (!authUser) return;
    const body = req.body as {records?: CachedDniRecord[]; record?: CachedDniRecord};
    const list = body.records || (body.record ? [body.record] : []);
    if (!Array.isArray(list) || list.length === 0) {
      res.status(400).json({error: 'Se requiere al menos un registro de DNI.'});
      return;
    }

    const cache = readDniCache();
    let saved = 0;
    for (const item of list) {
      if (!item || !/^\d{8}$/.test(String(item.dni || '').trim())) continue;
      const dni = String(item.dni).trim();
      const fullName = String(
        item.fullName ||
          `${item.apellidoPaterno || ''} ${item.apellidoMaterno || ''} ${item.nombres || ''}`
      )
        .replace(/\s+/g, ' ')
        .trim()
        .toUpperCase();
      if (!fullName) continue;
      cache[dni] = {
        dni,
        nombres: String(item.nombres || '').trim().toUpperCase(),
        apellidoPaterno: String(item.apellidoPaterno || '').trim().toUpperCase(),
        apellidoMaterno: String(item.apellidoMaterno || '').trim().toUpperCase(),
        fullName,
        codVerifica: item.codVerifica,
        source: item.source || 'manual',
        cachedAt: item.cachedAt || new Date().toISOString(),
      };
      saved++;
    }
    writeDniCache(cache);
    res.json({ok: true, saved, totalCached: Object.keys(cache).length});
  });

  // Save/merge RUC records into persistent server cache
  app.post('/api/cache/ruc', async (req, res) => {
    const authUser = await requireAuthorizedKronosUser(req, res);
    if (!authUser) return;
    const body = req.body as {records?: CachedRucRecord[]; record?: CachedRucRecord};
    const list = body.records || (body.record ? [body.record] : []);
    if (!Array.isArray(list) || list.length === 0) {
      res.status(400).json({error: 'Se requiere al menos un registro de RUC.'});
      return;
    }

    const cache = readRucCache();
    let saved = 0;
    for (const item of list) {
      const ruc = String(item?.ruc || '').trim();
      if (!/^\d{11}$/.test(ruc)) continue;
      const razonSocial = String(item.razonSocial || '').trim().toUpperCase();
      if (!razonSocial) continue;
      cache[ruc] = {
        ruc,
        razonSocial,
        nombreComercial: item.nombreComercial ? String(item.nombreComercial).trim().toUpperCase() : undefined,
        estado: item.estado ? String(item.estado).trim().toUpperCase() : undefined,
        condicion: item.condicion ? String(item.condicion).trim().toUpperCase() : undefined,
        direccion: item.direccion ? String(item.direccion).trim().toUpperCase() : undefined,
        departamento: item.departamento ? String(item.departamento).trim().toUpperCase() : undefined,
        provincia: item.provincia ? String(item.provincia).trim().toUpperCase() : undefined,
        distrito: item.distrito ? String(item.distrito).trim().toUpperCase() : undefined,
        source: item.source || 'manual',
        cachedAt: item.cachedAt || new Date().toISOString(),
      };
      saved++;
    }
    writeRucCache(cache);
    res.json({ok: true, saved, totalCached: Object.keys(cache).length});
  });

  // Single-use ApisPeru DNI lookup with 3-tier global cache & credit protection
  app.get('/api/dni/:dni', async (req, res) => {
    const authUser = await requireAuthorizedKronosUser(req, res);
    if (!authUser) return;

    const clientIp = extractClientIp(req);
    const ipLimit = consumeRateLimit(`lookup_ip:${clientIp}`, 60, 60_000);
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds));
      res.status(429).json({
        found: false,
        cached: false,
        tokenSpent: false,
        limitReached: true,
        code: 'IP_RATE_LIMIT',
        error: `Demasiadas consultas desde esta red. Espera ${ipLimit.retryAfterSeconds} segundos e intenta de nuevo.`,
        quota: buildQuotaPayload(authUser),
      });
      return;
    }

    const userLimit = consumeRateLimit(
      `lookup_user:${authUser.uid}`,
      authUser.isCreator ? 120 : 35,
      60_000
    );
    if (!userLimit.allowed) {
      res.setHeader('Retry-After', String(userLimit.retryAfterSeconds));
      res.status(429).json({
        found: false,
        cached: false,
        tokenSpent: false,
        limitReached: true,
        code: 'USER_RATE_LIMIT',
        error: `Demasiadas consultas seguidas. Espera ${userLimit.retryAfterSeconds} segundos e intenta de nuevo.`,
        quota: buildQuotaPayload(authUser),
      });
      return;
    }

    const dni = String(req.params.dni || '').trim();
    const forceRefresh = req.query.refresh === '1';
    if (!/^\d{8}$/.test(dni)) {
      res.status(400).json({error: 'El DNI debe tener exactamente 8 dígitos numéricos.'});
      return;
    }

    const cache = readDniCache();
    if (cache[dni] && !(forceRefresh && authUser.isCreator)) {
      recordApisPeruCacheHit();
      res.json({
        found: true,
        cached: true,
        tokenSpent: false,
        record: cache[dni],
        quota: buildQuotaPayload(authUser),
      });
      return;
    }

    const allowance = checkUserLookupAllowance(authUser);
    if (!allowance.ok) {
      res.status(allowance.status).json({
        found: false,
        cached: false,
        tokenSpent: false,
        limitReached: true,
        code: allowance.code,
        error: allowance.error,
        quota: buildQuotaPayload(authUser),
      });
      return;
    }

    const token = getApisPeruToken();
    if (!token) {
      res.status(404).json({
        found: false,
        cached: false,
        tokenSpent: false,
        needsToken: true,
        error:
          'Token APISPERU aún no configurado por el Desarrollador. Registra los nombres manualmente una vez para guardarlos en caché.',
        quota: buildQuotaPayload(authUser),
      });
      return;
    }

    try {
      const apiUrl = `https://dniruc.apisperu.com/api/v1/dni/${dni}?token=${encodeURIComponent(token)}`;
      const apiRes = await fetch(apiUrl, {
        headers: {Accept: 'application/json'},
        signal: AbortSignal.timeout(9000),
      });

      if (!apiRes.ok) {
        const msg =
          apiRes.status === 401 || apiRes.status === 403
            ? 'Token de APISPERU inválido o expirado. El Administrador debe actualizarlo en Panel Creador.'
            : apiRes.status === 429
            ? 'APISPERU reportó límite de consultas temporalmente excedido. Intenta en unos momentos o registra manualmente.'
            : `APISPERU respondió con estado ${apiRes.status}. Registra los nombres manualmente si es urgente.`;
        res.status(apiRes.status).json({
          found: false,
          cached: false,
          tokenSpent: false,
          error: msg,
          quota: buildQuotaPayload(authUser),
        });
        return;
      }

      const data = (await apiRes.json()) as {
        success?: boolean;
        dni?: string;
        nombres?: string;
        apellidoPaterno?: string;
        apellidoMaterno?: string;
        codVerifica?: string;
        message?: string;
      };

      if (data.success === false || !data.nombres) {
        recordRealApisPeruQuery('DNI', dni, 'NO ENCONTRADO', authUser.email, 404);
        res.status(404).json({
          found: false,
          cached: false,
          tokenSpent: true,
          error: data.message || 'DNI no encontrado en el padrón oficial de APISPERU.',
          quota: buildQuotaPayload(authUser),
        });
        return;
      }

      const nombres = String(data.nombres || '').trim().toUpperCase();
      const apellidoPaterno = String(data.apellidoPaterno || '').trim().toUpperCase();
      const apellidoMaterno = String(data.apellidoMaterno || '').trim().toUpperCase();
      const fullName = `${apellidoPaterno} ${apellidoMaterno} ${nombres}`.replace(/\s+/g, ' ').trim();

      const record: CachedDniRecord = {
        dni,
        nombres,
        apellidoPaterno,
        apellidoMaterno,
        fullName,
        codVerifica: data.codVerifica,
        source: 'apisperu',
        cachedAt: new Date().toISOString(),
      };

      cache[dni] = record;
      writeDniCache(cache);
      recordRealApisPeruQuery('DNI', dni, fullName, authUser.email, 200);

      res.json({
        found: true,
        cached: false,
        tokenSpent: true,
        record,
        quota: buildQuotaPayload(authUser),
      });
    } catch {
      res.status(502).json({
        found: false,
        cached: false,
        tokenSpent: false,
        error: 'Tiempo de espera agotado o error de red con APISPERU. Registra manualmente para guardar en caché.',
        quota: buildQuotaPayload(authUser),
      });
    }
  });

  // Single-use ApisPeru RUC lookup with 3-tier global cache & credit protection
  app.get('/api/ruc/:ruc', async (req, res) => {
    const authUser = await requireAuthorizedKronosUser(req, res);
    if (!authUser) return;

    const clientIp = extractClientIp(req);
    const ipLimit = consumeRateLimit(`lookup_ip:${clientIp}`, 60, 60_000);
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds));
      res.status(429).json({
        found: false,
        cached: false,
        tokenSpent: false,
        limitReached: true,
        code: 'IP_RATE_LIMIT',
        error: `Demasiadas consultas desde esta red. Espera ${ipLimit.retryAfterSeconds} segundos e intenta de nuevo.`,
        quota: buildQuotaPayload(authUser),
      });
      return;
    }

    const userLimit = consumeRateLimit(
      `lookup_user:${authUser.uid}`,
      authUser.isCreator ? 120 : 35,
      60_000
    );
    if (!userLimit.allowed) {
      res.setHeader('Retry-After', String(userLimit.retryAfterSeconds));
      res.status(429).json({
        found: false,
        cached: false,
        tokenSpent: false,
        limitReached: true,
        code: 'USER_RATE_LIMIT',
        error: `Demasiadas consultas seguidas. Espera ${userLimit.retryAfterSeconds} segundos e intenta de nuevo.`,
        quota: buildQuotaPayload(authUser),
      });
      return;
    }

    const ruc = String(req.params.ruc || '').trim();
    const forceRefresh = req.query.refresh === '1';
    if (!/^\d{11}$/.test(ruc)) {
      res.status(400).json({error: 'El RUC debe tener exactamente 11 dígitos numéricos.'});
      return;
    }

    const cache = readRucCache();
    if (cache[ruc] && !(forceRefresh && authUser.isCreator)) {
      recordApisPeruCacheHit();
      res.json({
        found: true,
        cached: true,
        tokenSpent: false,
        record: cache[ruc],
        quota: buildQuotaPayload(authUser),
      });
      return;
    }

    const allowance = checkUserLookupAllowance(authUser);
    if (!allowance.ok) {
      res.status(allowance.status).json({
        found: false,
        cached: false,
        tokenSpent: false,
        limitReached: true,
        code: allowance.code,
        error: allowance.error,
        quota: buildQuotaPayload(authUser),
      });
      return;
    }

    const token = getApisPeruToken();
    if (!token) {
      res.status(404).json({
        found: false,
        cached: false,
        tokenSpent: false,
        needsToken: true,
        error: 'Token APISPERU no configurado por el Desarrollador.',
        quota: buildQuotaPayload(authUser),
      });
      return;
    }

    try {
      const apiUrl = `https://dniruc.apisperu.com/api/v1/ruc/${ruc}?token=${encodeURIComponent(token)}`;
      const apiRes = await fetch(apiUrl, {
        headers: {Accept: 'application/json'},
        signal: AbortSignal.timeout(9000),
      });

      if (!apiRes.ok) {
        const msg =
          apiRes.status === 401 || apiRes.status === 403
            ? 'Token de APISPERU inválido o expirado.'
            : apiRes.status === 429
            ? 'APISPERU reportó límite temporal excedido.'
            : `APISPERU RUC respondió con estado ${apiRes.status}.`;
        res.status(apiRes.status).json({
          found: false,
          cached: false,
          tokenSpent: false,
          error: msg,
          quota: buildQuotaPayload(authUser),
        });
        return;
      }

      const data = (await apiRes.json()) as {
        success?: boolean;
        ruc?: string;
        razonSocial?: string;
        nombreComercial?: string;
        estado?: string;
        condicion?: string;
        direccion?: string;
        departamento?: string;
        provincia?: string;
        distrito?: string;
        message?: string;
      };

      if (data.success === false || !data.razonSocial) {
        recordRealApisPeruQuery('RUC', ruc, 'NO ENCONTRADO', authUser.email, 404);
        res.status(404).json({
          found: false,
          cached: false,
          tokenSpent: true,
          error: data.message || 'RUC no encontrado en SUNAT / APISPERU.',
          quota: buildQuotaPayload(authUser),
        });
        return;
      }

      const razonSocial = String(data.razonSocial || '').trim().toUpperCase();
      const record: CachedRucRecord = {
        ruc,
        razonSocial,
        nombreComercial: data.nombreComercial ? String(data.nombreComercial).trim().toUpperCase() : undefined,
        estado: data.estado ? String(data.estado).trim().toUpperCase() : undefined,
        condicion: data.condicion ? String(data.condicion).trim().toUpperCase() : undefined,
        direccion: data.direccion ? String(data.direccion).trim().toUpperCase() : undefined,
        departamento: data.departamento ? String(data.departamento).trim().toUpperCase() : undefined,
        provincia: data.provincia ? String(data.provincia).trim().toUpperCase() : undefined,
        distrito: data.distrito ? String(data.distrito).trim().toUpperCase() : undefined,
        source: 'apisperu',
        cachedAt: new Date().toISOString(),
      };

      cache[ruc] = record;
      writeRucCache(cache);
      recordRealApisPeruQuery('RUC', ruc, razonSocial, authUser.email, 200);

      res.json({
        found: true,
        cached: false,
        tokenSpent: true,
        record,
        quota: buildQuotaPayload(authUser),
      });
    } catch {
      res.status(502).json({
        found: false,
        cached: false,
        tokenSpent: false,
        error: 'Error de red o tiempo agotado consultando RUC en APISPERU.',
        quota: buildQuotaPayload(authUser),
      });
    }
  });

  // --- DEVICE PENDING SYNC HEARTBEAT & DEVELOPER FORCE RESYNC ---
  app.post('/api/sync/devices', async (req, res) => {
    const authUser = await requireAuthorizedKronosUser(req, res);
    if (!authUser) return;
    const body = (req.body || {}) as {
      deviceId?: string;
      displayName?: string;
      role?: string;
      plate?: string;
      pendingSyncCount?: number;
      pendingLookupCount?: number;
      isOnline?: boolean;
    };
    const deviceId = String(body.deviceId || '').trim().slice(0, 80);
    if (!deviceId) {
      res.status(400).json({ok: false, error: 'deviceId requerido.'});
      return;
    }
    const map = readDeviceSyncMap();
    const existing = map[deviceId];
    map[deviceId] = {
      deviceId,
      userEmail: authUser.email,
      displayName: body.displayName ? String(body.displayName).slice(0, 80) : existing?.displayName,
      role: String(body.role || (authUser.isCreator ? 'creador' : authUser.isDriver ? 'chofer' : 'empresa')).slice(0, 30),
      plate: body.plate ? String(body.plate).slice(0, 24) : existing?.plate,
      pendingSyncCount: Math.max(0, Math.round(Number(body.pendingSyncCount) || 0)),
      pendingLookupCount: Math.max(0, Math.round(Number(body.pendingLookupCount) || 0)),
      isOnline: body.isOnline !== undefined ? Boolean(body.isOnline) : true,
      lastSeenAt: new Date().toISOString(),
      forceResyncRequestedAt: existing?.forceResyncRequestedAt,
    };
    writeDeviceSyncMap(map);
    res.json({
      ok: true,
      forceResyncRequestedAt: map[deviceId].forceResyncRequestedAt || null,
    });
  });

  app.get('/api/sync/devices', async (req, res) => {
    const authUser = await requireAuthorizedKronosUser(req, res);
    if (!authUser) return;
    if (!authUser.isCreator) {
      res.status(403).json({ok: false, error: 'Solo el Desarrollador / Super Admin puede ver los dispositivos.'});
      return;
    }
    const map = readDeviceSyncMap();
    const devices = Object.values(map).sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt));
    res.json({ok: true, devices});
  });

  app.post('/api/sync/force', async (req, res) => {
    const authUser = await requireAuthorizedKronosUser(req, res);
    if (!authUser) return;
    if (!authUser.isCreator) {
      res.status(403).json({ok: false, error: 'Solo el Desarrollador / Super Admin puede forzar resincronización.'});
      return;
    }
    const targetDeviceId = String((req.body as {deviceId?: string})?.deviceId || '').trim();
    const map = readDeviceSyncMap();
    const nowIso = new Date().toISOString();
    let updated = 0;
    for (const key of Object.keys(map)) {
      if (!targetDeviceId || key === targetDeviceId) {
        map[key].forceResyncRequestedAt = nowIso;
        updated += 1;
      }
    }
    writeDeviceSyncMap(map);
    res.json({ok: true, updated, requestedAt: nowIso});
  });

  // Safe PIN metadata
  app.get('/api/pin/meta', (_req, res) => {
    const settings = readSettings();
    const configuredBusPinIds = Object.keys(settings.busPins).filter((id) =>
      Boolean(settings.busPins[id])
    );
    res.json({
      configuredBusPinIds,
      adminPinConfigured: Boolean(settings.adminPin),
      choferPinConfigured: Boolean(settings.choferPin),
    });
  });

  app.post('/api/pin/verify', (req, res) => {
    const clientIp = extractClientIp(req);
    const pinRate = consumeRateLimit(`pin_verify_ip:${clientIp}`, 12, 5 * 60_000);
    if (!pinRate.allowed) {
      res.setHeader('Retry-After', String(pinRate.retryAfterSeconds));
      res.status(429).json({
        valid: false,
        accessLevel: 'none',
        error: `Demasiados intentos de PIN. Espera ${pinRate.retryAfterSeconds} segundos.`,
      });
      return;
    }

    const {pin, requiredLevel, busId} = req.body as {
      pin?: string;
      requiredLevel?: 'any' | 'admin';
      busId?: string;
    };
    const cleaned = String(pin || '').trim();
    const settings = readSettings();

    if (requiredLevel === 'admin' && !settings.adminPin) {
      res.status(403).json({
        valid: false,
        accessLevel: 'none',
        pinNotConfigured: true,
        error:
          'El PIN maestro no está configurado en el servidor (KRONOS_SHEET_EDIT_PIN). Las acciones protegidas por PIN están deshabilitadas.',
      });
      return;
    }

    if (cleaned && settings.adminPin && cleaned === settings.adminPin) {
      res.json({valid: true, accessLevel: 'admin'});
      return;
    }

    if (requiredLevel !== 'admin' && cleaned) {
      const customBusPin = busId ? settings.busPins[busId] : undefined;
      const expectedChoferPin = customBusPin || settings.choferPin;
      if (!expectedChoferPin && !settings.adminPin) {
        res.status(403).json({
          valid: false,
          accessLevel: 'none',
          pinNotConfigured: true,
          error: 'No hay PIN configurado en el servidor (KRONOS_CHOFER_PIN / KRONOS_SHEET_EDIT_PIN).',
        });
        return;
      }
      if (expectedChoferPin && cleaned === expectedChoferPin) {
        res.json({valid: true, accessLevel: 'chofer', scopedBusId: busId || null});
        return;
      }
    }

    res.json({valid: false, accessLevel: 'none'});
  });

  app.post('/api/pin/update', async (req, res) => {
    const {currentPin, currentAdminPin, target, busId, newPin} = req.body as {
      currentPin?: string;
      currentAdminPin?: string;
      target?: 'admin' | 'chofer' | 'bus';
      busId?: string;
      newPin?: string;
    };
    const settings = readSettings();
    const authPin = String(currentAdminPin ?? currentPin ?? '').trim();

    if (!settings.adminPin) {
      const signedUser = await requireSignedInFirebaseUser(req, res);
      if (!signedUser) return;
      if (!signedUser.isCreator) {
        res.status(403).json({
          ok: false,
          error:
            'No hay PIN maestro configurado en el servidor. Solo el Creador autenticado puede definir el PIN inicial o configúralo en KRONOS_SHEET_EDIT_PIN.',
        });
        return;
      }
    } else if (!authPin || authPin !== settings.adminPin) {
      res.status(403).json({
        ok: false,
        error: 'La clave maestra actual de Dueño / Supervisor es incorrecta.',
      });
      return;
    }

    const cleaned = String(newPin || '').trim();
    const effectiveTarget = target || 'admin';

    if (effectiveTarget === 'bus') {
      if (!busId) {
        res.status(400).json({ok: false, error: 'Selecciona el bus a configurar.'});
        return;
      }
      const nextBusPins = {...settings.busPins};
      if (!cleaned) {
        delete nextBusPins[busId];
      } else {
        if (cleaned.length < 4) {
          res.status(400).json({ok: false, error: 'La clave del bus debe tener al menos 4 caracteres.'});
          return;
        }
        nextBusPins[busId] = cleaned;
      }
      writeSettings({
        ...settings,
        busPins: nextBusPins,
        updatedAt: new Date().toISOString(),
      });
      res.json({
        ok: true,
        configuredBusPinIds: Object.keys(nextBusPins).filter((id) => Boolean(nextBusPins[id])),
        adminPinConfigured: Boolean(settings.adminPin),
        choferPinConfigured: Boolean(settings.choferPin),
      });
      return;
    }

    if (cleaned.length < 4) {
      res.status(400).json({ok: false, error: 'La nueva clave debe tener al menos 4 caracteres.'});
      return;
    }

    if (effectiveTarget === 'chofer') {
      writeSettings({
        ...settings,
        choferPin: cleaned,
        updatedAt: new Date().toISOString(),
      });
      res.json({
        ok: true,
        adminPinConfigured: Boolean(settings.adminPin),
        choferPinConfigured: true,
      });
      return;
    }

    writeSettings({
      ...settings,
      adminPin: cleaned,
      sheetEditPin: cleaned,
      updatedAt: new Date().toISOString(),
    });
    res.json({
      ok: true,
      adminPinConfigured: true,
      choferPinConfigured: Boolean(settings.choferPin),
    });
  });

  // --- MAKE (INTEGROMAT) & BOTS ECOSYSTEM ---
  app.get('/api/integrations/make', (_req, res) => {
    const store = readIntegrations();
    res.json({
      configured: Boolean(store.makeWebhookUrl),
      makeWebhookUrl: store.makeWebhookUrl,
      hasSecret: Boolean(store.makeSecret),
      autoSendScan: store.autoSendScan,
      autoSendCritical: store.autoSendCritical,
      autoSendGarita: store.autoSendGarita,
      autoSendBilling: store.autoSendBilling,
      recentLogs: store.recentLogs,
    });
  });

  app.post('/api/integrations/make', (req, res) => {
    const body = req.body as {
      makeWebhookUrl?: string;
      makeSecret?: string;
      clearSecret?: boolean;
      autoSendScan?: boolean;
      autoSendCritical?: boolean;
      autoSendGarita?: boolean;
      autoSendBilling?: boolean;
    };

    const nextUrl = String(body.makeWebhookUrl || '').trim();
    if (nextUrl && !/^https?:\/\/.+/i.test(nextUrl)) {
      res.status(400).json({
        ok: false,
        error: 'El URL del Webhook de Make debe iniciar con https:// o http://',
      });
      return;
    }

    const store = readIntegrations();
    const nextSecret = body.clearSecret
      ? ''
      : body.makeSecret !== undefined && body.makeSecret.trim() !== ''
      ? body.makeSecret.trim()
      : store.makeSecret;

    const updated: IntegrationsStore = {
      ...store,
      makeWebhookUrl: nextUrl,
      makeSecret: nextSecret,
      autoSendScan:
        body.autoSendScan !== undefined ? Boolean(body.autoSendScan) : store.autoSendScan,
      autoSendCritical:
        body.autoSendCritical !== undefined ? Boolean(body.autoSendCritical) : store.autoSendCritical,
      autoSendGarita:
        body.autoSendGarita !== undefined ? Boolean(body.autoSendGarita) : store.autoSendGarita,
      autoSendBilling:
        body.autoSendBilling !== undefined ? Boolean(body.autoSendBilling) : store.autoSendBilling,
      updatedAt: new Date().toISOString(),
    };
    writeIntegrations(updated);
    res.json({
      ok: true,
      configured: Boolean(updated.makeWebhookUrl),
      makeWebhookUrl: updated.makeWebhookUrl,
      hasSecret: Boolean(updated.makeSecret),
      autoSendScan: updated.autoSendScan,
      autoSendCritical: updated.autoSendCritical,
      autoSendGarita: updated.autoSendGarita,
      autoSendBilling: updated.autoSendBilling,
      recentLogs: updated.recentLogs,
    });
  });

  app.post('/api/integrations/make/dispatch', async (req, res) => {
    const {event, payload, silentIfUnconfigured} = req.body as {
      event?: string;
      payload?: Record<string, unknown>;
      silentIfUnconfigured?: boolean;
    };
    const eventName = String(event || 'custom_event').trim();
    const store = readIntegrations();

    if (!store.makeWebhookUrl) {
      if (silentIfUnconfigured) {
        res.json({ok: true, delivered: false, skipped: true});
        return;
      }
      res.status(400).json({
        ok: false,
        delivered: false,
        error: 'No hay Webhook de Make configurado todavía.',
      });
      return;
    }

    const envelope = {
      source: 'KRONOS',
      event: eventName,
      sentAt: new Date().toISOString(),
      data: payload || {},
    };

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (store.makeSecret) {
        headers['x-make-apikey'] = store.makeSecret;
        headers['x-krono-secret'] = store.makeSecret;
      }

      const hookRes = await fetch(store.makeWebhookUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(envelope),
        signal: AbortSignal.timeout(10000),
      });
      const responseText = await hookRes.text().catch(() => '');

      const logItem: MakeDispatchLogEntry = {
        id: `mk_${Date.now()}`,
        event: eventName,
        delivered: hookRes.ok,
        httpStatus: hookRes.status,
        error: hookRes.ok ? undefined : `HTTP ${hookRes.status}: ${responseText.slice(0, 120)}`,
        timestamp: new Date().toISOString(),
      };

      const updated: IntegrationsStore = {
        ...store,
        recentLogs: [logItem, ...store.recentLogs].slice(0, 20),
        updatedAt: new Date().toISOString(),
      };
      writeIntegrations(updated);

      if (!hookRes.ok) {
        res.status(502).json({
          ok: false,
          delivered: false,
          httpStatus: hookRes.status,
          error: logItem.error,
          recentLogs: updated.recentLogs,
        });
        return;
      }

      res.json({
        ok: true,
        delivered: true,
        httpStatus: hookRes.status,
        responsePreview: responseText.slice(0, 200),
        recentLogs: updated.recentLogs,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error de red enviando a Make';
      const logItem: MakeDispatchLogEntry = {
        id: `mk_${Date.now()}`,
        event: eventName,
        delivered: false,
        error: msg,
        timestamp: new Date().toISOString(),
      };
      const updated: IntegrationsStore = {
        ...store,
        recentLogs: [logItem, ...store.recentLogs].slice(0, 20),
        updatedAt: new Date().toISOString(),
      };
      writeIntegrations(updated);
      res.status(502).json({
        ok: false,
        delivered: false,
        error: msg,
        recentLogs: updated.recentLogs,
      });
    }
  });

  // Endpoint entrante para Bots externos / escenarios Make
  app.post('/api/bot/inbound', (req, res) => {
    const expectedKey = (
      process.env.KRONOS_BOT_API_KEY ||
      process.env.KRONO_BOT_API_KEY ||
      process.env.GABY_BOT_API_KEY ||
      ''
    ).trim();
    if (expectedKey) {
      const provided = String(
        req.headers['x-kronos-apikey'] ||
          req.headers['x-krono-apikey'] ||
          req.headers['x-gaby-apikey'] ||
          req.headers['x-api-key'] ||
          ''
      ).trim();
      if (provided !== expectedKey) {
        res.status(401).json({ok: false, error: 'API Key inválida para bot.'});
        return;
      }
    }

    const {action, dni} = (req.body || {}) as {action?: string; dni?: string};
    const cache = readDniCache();

    if (action === 'lookup_dni' && dni) {
      const cleanDni = String(dni).trim();
      res.json({ok: true, found: Boolean(cache[cleanDni]), record: cache[cleanDni] || null});
      return;
    }

    const store = readIntegrations();
    if (action === 'contract' || action === 'events') {
      res.json({
        ok: true,
        app: 'KRONOS',
        version: '2.0',
        events: [
          {
            event: 'bus_added_billing',
            description: 'Se dispara cuando una empresa agrega un bus y actualiza su total mensual.',
            sample: {
              companyId: 'emp_demo',
              companyName: 'Transportes Demo',
              plate: 'ABC-123',
              packageId: 'pkg_empresa_2',
              includedBuses: 2,
              activeBuses: 3,
              extraBuses: 1,
              extraBusFeePen: 5,
              totalMonthlyPen: 35,
            },
          },
          {
            event: 'package_assigned',
            description: 'Se dispara cuando el Creador asigna o cambia el paquete de una empresa o conductor.',
            sample: {
              targetType: 'empresa',
              targetId: 'emp_demo',
              packageId: 'pkg_empresa_5',
              packageName: 'Empresa Flota (5 Buses)',
              pricePen: 50,
              includedBuses: 5,
              extraBusFeePen: 5,
            },
          },
          {
            event: 'renewal_requested',
            description: 'Se dispara cuando una empresa o conductor solicita renovación o cambio de plan.',
            sample: {
              requesterEmail: 'flota@empresa.pe',
              accountType: 'empresa',
              companyId: 'emp_demo',
              totalMonthlyPen: 35,
            },
          },
          {
            event: 'garita_signed',
            description: 'Se dispara al sellar la conformidad digital de garita.',
            sample: {
              busId: 'bus_1',
              plate: 'ABC-123',
              date: '2026-12-01',
              tripNumber: 1,
              garitaControlTime: '22:04',
            },
          },
          {
            event: 'security_alert',
            description: 'Se dispara en alertas de seguridad (CESADO / NO_PERTENECE).',
            sample: {
              dni: '12345678',
              workerStatus: 'NO_PERTENECE',
              plate: 'ABC-123',
            },
          },
        ],
      });
      return;
    }

    res.json({
      ok: true,
      app: 'KRONOS',
      cachedDniCount: Object.keys(cache).length,
      makeConfigured: Boolean(store.makeWebhookUrl),
      autoSendBilling: store.autoSendBilling,
      supportedEvents: [
        'bus_added_billing',
        'package_assigned',
        'renewal_requested',
        'garita_signed',
        'security_alert',
      ],
    });
  });

  // Páginas públicas de Política de Privacidad y Términos y Condiciones (Play Store / Verificación Web)
  const renderLegalPage = (active: 'privacidad' | 'terminos') => {
    const isPrivacy = active === 'privacidad';
    const title = isPrivacy
      ? 'Política de Privacidad — KRONOS Flotas'
      : 'Términos y Condiciones — KRONOS Flotas';
    return `<!doctype html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0b0f17; color: #e4e4e7; margin: 0; padding: 24px 16px; line-height: 1.6; }
    .wrap { max-width: 760px; margin: 0 auto; background: #131924; border: 1px solid #27272a; border-radius: 16px; padding: 28px; }
    h1 { color: #34d399; font-size: 1.4rem; margin: 0 0 6px; }
    h2 { color: #fff; font-size: 1.05rem; margin: 22px 0 6px; }
    p, li { color: #d4d4d8; font-size: 0.92rem; }
    nav { display: flex; gap: 12px; margin-bottom: 18px; border-bottom: 1px solid #27272a; padding-bottom: 12px; flex-wrap: wrap; }
    a { color: #34d399; text-decoration: none; font-weight: 600; font-size: 0.9rem; }
    a:hover { text-decoration: underline; }
    .meta { color: #a1a1aa; font-size: 0.8rem; margin-bottom: 16px; }
  </style>
</head>
<body>
  <div class="wrap">
    <nav>
      <a href="/">← Volver a KRONOS</a>
      <a href="/privacidad">Política de Privacidad</a>
      <a href="/terminos">Términos y Condiciones</a>
    </nav>
    <h1>${title}</h1>
    <div class="meta">KRONOS Control de Flotas y Personal · Contacto: acunaalachep@gmail.com</div>
    ${
      isPrivacy
        ? `<h2>1. Marco Legal (Ley N° 29733 — Perú) y Datos Recopilados</h2>
    <p>KRONOS cumple con la <strong>Ley N° 29733 (Ley de Protección de Datos Personales del Perú)</strong> y recopila exclusivamente los datos mínimos para el control operativo del transporte de personal: correo y nombre de cuenta (Firebase Auth), DNI (8 dígitos) y nombres de trabajadores consultados o registrados, datos de flota (placa, ruta, conductor, RUC), firmas de garita y transcripción local de DNI cuando el usuario activa el dictado por voz.</p>
    <h2>2. Minimización por Huella SHA-256 y Auditoría Inmutable</h2>
    <p>KRONOS <strong>no almacena fotos del DNI ni el texto bruto del código PDF417/QR</strong>. Al escanear, calcula en el dispositivo una huella criptográfica SHA-256 irreversible y registra una bitácora inmutable de creación, edición o eliminación con usuario y hora para respaldo de la empresa.</p>
    <h2>3. Aislamiento Multi-Empresa</h2>
    <p>Cada empresa visualiza únicamente su propia flota, sus conductores y sus reportes (WhatsApp, PDF y Excel). Cada conductor accede exclusivamente al bus asignado. KRONOS no vende ni comercializa datos personales con terceros.</p>
    <h2>4. Derechos ARCO (Acceso, Rectificación, Cancelación y Oposición)</h2>
    <p>Para ejercer sus derechos ARCO o solicitar la eliminación definitiva de registros conforme a la Ley N° 29733, escriba a <a href="mailto:acunaalachep@gmail.com">acunaalachep@gmail.com</a>.</p>`
        : `<h2>1. Uso Autorizado</h2>
    <p>KRONOS es una plataforma privada para empresas de transporte y conductores autorizados mediante códigos de acceso emitidos por el Creador o el Dueño de flota. Se prohíbe el uso automatizado o la extracción masiva de consultas RENIEC fuera de la operación diaria.</p>
    <h2>2. Licencias y Renovación</h2>
    <p>Las cuentas Gmail y empresas autorizadas cuentan con un acceso inicial de 7 días calendario. Al finalizar ese plazo, la app activa la opción directa para comunicarse con el proveedor (acunaalachep@gmail.com) y coordinar la renovación.</p>
    <h2>3. Disponibilidad Offline y Soporte</h2>
    <p>La app almacena datos localmente sin conexión y los sincroniza al recuperar internet. Soporte técnico disponible en acunaalachep@gmail.com.</p>`
    }
  </div>
</body>
</html>`;
  };

  app.get(['/privacidad', '/privacy'], (_req, res) => {
    res.status(200).type('text/html; charset=utf-8').send(renderLegalPage('privacidad'));
  });

  app.get(['/terminos', '/terms'], (_req, res) => {
    res.status(200).type('text/html; charset=utf-8').send(renderLegalPage('terminos'));
  });

  // Bot de Soporte Inteligente KRONOS (con respaldo automático si no hay clave o red)
  app.post('/api/support/chat', async (req, res) => {
    const body = (req.body || {}) as {
      question?: string;
      role?: string;
      companyName?: string;
      history?: Array<{sender?: string; text?: string}>;
    };
    const question = String(body.question || '').trim().slice(0, 800);
    if (!question) {
      res.status(400).json({ok: false, error: 'Escribe tu consulta para el asistente KRONOS.'});
      return;
    }

    const qLower = question.toLowerCase();
    const buildQuickFallback = () => {
      if (qLower.includes('icono') || qLower.includes('chrome') || qLower.includes('barra') || qLower.includes('instalar')) {
        return (
          'Para tener el ícono de KRONOS en tu celular SIN la barra de Chrome:\n' +
          '1) Abre el enlace público (https://ais-pre-...) directamente en Google Chrome (NO dentro de WhatsApp).\n' +
          '2) Toca menú (⋮) arriba a la derecha → "Agregar a la pantalla principal" → elige "Instalar aplicación" (NO "Crear acceso directo").\n' +
          '3) En iPhone abre en Safari → Compartir → "Agregar a inicio".'
        );
      }
      if (qLower.includes('offline') || qLower.includes('internet') || qLower.includes('colg')) {
        return (
          'Para trabajar Offline sin que KRONOS se cuelgue:\n' +
          '1) Abre la app con señal al menos una vez para descargar el caché local e IndexedDB (padrón + DNIs).\n' +
          '2) Cuando no haya señal o sea lenta, los DNIs ya escaneados responden en 0ms sin esperar a ApisPeru ni gastar tokens.\n' +
          '3) Al recuperar señal, toca "Transferir" arriba o deja "Sync: Auto" activo para subir los registros a la nube.'
        );
      }
      if (qLower.includes('bus') && (qLower.includes('elimin') || qLower.includes('borr') || qLower.includes('histor'))) {
        return (
          'Si una empresa elimina un bus, sus registros históricos diarios NO se borran: permanecen guardados en Firestore y en el Control Histórico como respaldo operativo del Creador.'
        );
      }
      if (qLower.includes('licen') || qLower.includes('venc') || qLower.includes('suspend') || qLower.includes('activ')) {
        return (
          'Quien ingresa con su cuenta Gmail solicita acceso al proveedor, quien puede autorizar 7 días en 1 clic desde Empresas. Al vencer los 7 días, la app habilita el botón para comunicarse con el proveedor.'
        );
      }
      return (
        'Soy el Bot de Soporte KRONOS. Puedo ayudarte con:\n' +
        '• Instalación del ícono en celular sin barra de Chrome.\n' +
        '• Operación Offline en ruta sin colgarse ni gastar tokens ApisPeru.\n' +
        '• Claves para Conductores, hojas de Garita PDF/Excel e historial de buses eliminados.\n' +
        '• Activación, suspensión y renovación de licencias de empresas.'
      );
    };

    const geminiApiKey = process.env.GEMINI_API_KEY?.trim();
    if (!geminiApiKey || geminiApiKey === 'MY_GEMINI_API_KEY') {
      res.json({ok: true, source: 'offline_kb', answer: buildQuickFallback()});
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey: geminiApiKey,
        httpOptions: {
          headers: {'User-Agent': 'aistudio-build'},
        },
      });
      const recentHistory = Array.isArray(body.history)
        ? body.history
            .slice(-6)
            .map((m) => `${m.sender === 'bot' ? 'Bot' : 'Usuario'}: ${String(m.text || '').slice(0, 300)}`)
            .join('\n')
        : '';

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          `Rol actual del usuario: ${String(body.role || 'usuario')}`,
          body.companyName ? `Empresa activa: ${String(body.companyName)}` : '',
          recentHistory ? `Historial reciente:\n${recentHistory}` : '',
          `Pregunta actual: ${question}`,
        ]
          .filter(Boolean)
          .join('\n'),
        config: {
          systemInstruction:
            'Eres el Bot Oficial de Soporte Técnico de KRONOS (Control de Flotas y Personal en Perú). Responde SIEMPRE en español claro, práctico y breve (máximo 6 líneas o 4 pasos). Conoces: 1) Roles: Creador/Proveedor (control total, aprueba cuentas Gmail por 7 días en 1 clic, empresas, Automatización/Webhooks y caché ApisPeru), Dueño Empresa (gestiona su flota, registra conductores, Garita PDF/Excel con archivo 6 meses, WhatsApp y al vencer sus 7 días puede comunicarse directo con el proveedor), Conductor (solo escanea DNI en su bus, ve Garita/Control de su bus, sin acceso a config). 2) Si una empresa borra un bus, el historial de pasajeros queda intacto en Control Histórico y en la pestaña Empresas del Creador. 3) Instalación móvil PWA sin barra de Chrome: abrir enlace público en Chrome (Android) -> menú ⋮ -> Instalar aplicación (WebAPK standalone), o Safari -> Agregar a inicio (iOS). 4) Offline sin colgarse: IndexedDB + caché persistente de Firestore + timeouts cortos de red + Service Worker con caché HTML.',
        },
      });

      const answerText = (response.text || '').trim();
      res.json({
        ok: true,
        source: 'gemini',
        answer: answerText || buildQuickFallback(),
      });
    } catch {
      res.json({ok: true, source: 'offline_kb', answer: buildQuickFallback()});
    }
  });

  // =========================================================================
  // REGISTRO ANTI-ABUSO DE PRUEBA GRATUITA (1 prueba por RUC, DNI o teléfono)
  // =========================================================================
  interface TrialClaimsStore {
    rucs: Record<string, {email: string; accountType: string; claimedAt: string}>;
    dnis: Record<string, {email: string; accountType: string; claimedAt: string}>;
    phones: Record<string, {email: string; accountType: string; claimedAt: string}>;
    abuseLogs: Array<{
      id: string;
      matchedField: 'ruc' | 'dni' | 'phone';
      matchedValue: string;
      attemptedEmail: string;
      accountType: 'conductor' | 'empresa';
      at: string;
    }>;
  }

  function readTrialClaims(): TrialClaimsStore {
    const empty: TrialClaimsStore = {rucs: {}, dnis: {}, phones: {}, abuseLogs: []};
    try {
      if (!fs.existsSync(TRIAL_CLAIMS_FILE)) return empty;
      const parsed = JSON.parse(fs.readFileSync(TRIAL_CLAIMS_FILE, 'utf-8')) as Partial<TrialClaimsStore>;
      return {
        rucs: parsed.rucs && typeof parsed.rucs === 'object' ? parsed.rucs : {},
        dnis: parsed.dnis && typeof parsed.dnis === 'object' ? parsed.dnis : {},
        phones: parsed.phones && typeof parsed.phones === 'object' ? parsed.phones : {},
        abuseLogs: Array.isArray(parsed.abuseLogs) ? parsed.abuseLogs.slice(0, 150) : [],
      };
    } catch {
      return empty;
    }
  }

  function writeTrialClaims(store: TrialClaimsStore): void {
    ensureDataDir();
    fs.writeFileSync(
      TRIAL_CLAIMS_FILE,
      JSON.stringify({...store, abuseLogs: store.abuseLogs.slice(0, 150)}, null, 2),
      'utf-8'
    );
  }

  function maskEmailShort(email: string): string {
    const parts = email.split('@');
    if (parts.length !== 2) return '***';
    const user = parts[0];
    return `${user.slice(0, 2)}***@${parts[1]}`;
  }

  app.post('/api/trial/check', async (req, res) => {
    const user = await requireSignedInFirebaseUser(req, res);
    if (!user) return;
    if (user.isCreator) {
      res.json({ok: true, eligible: true});
      return;
    }
    const body = (req.body || {}) as {
      ruc?: string;
      dni?: string;
      phone?: string;
      accountType?: 'conductor' | 'empresa';
    };
    const ruc = String(body.ruc || '').replace(/\D/g, '').slice(0, 20);
    const dni = String(body.dni || '').replace(/\D/g, '').slice(0, 16);
    const phone = String(body.phone || '').replace(/\D/g, '').slice(-9);
    const accountType: 'conductor' | 'empresa' =
      body.accountType === 'empresa' ? 'empresa' : 'conductor';

    const store = readTrialClaims();
    const checkMatch = (
      field: 'ruc' | 'dni' | 'phone',
      value: string,
      map: Record<string, {email: string; accountType: string; claimedAt: string}>
    ) => {
      if (!value || value.length < 6) return null;
      const existing = map[value];
      if (existing && existing.email.toLowerCase() !== user.email.toLowerCase()) {
        return {field, value, ownerEmail: existing.email};
      }
      return null;
    };

    const dup =
      checkMatch('ruc', ruc, store.rucs) ||
      checkMatch('dni', dni, store.dnis) ||
      checkMatch('phone', phone, store.phones);

    if (dup) {
      store.abuseLogs = [
        {
          id: `ab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          matchedField: dup.field,
          matchedValue: dup.value,
          attemptedEmail: user.email,
          accountType,
          at: new Date().toISOString(),
        },
        ...store.abuseLogs,
      ].slice(0, 150);
      writeTrialClaims(store);
      const label =
        dup.field === 'ruc' ? 'RUC' : dup.field === 'dni' ? 'DNI' : 'teléfono';
      res.json({
        ok: true,
        eligible: false,
        matchedField: dup.field,
        existingOwnerEmailMasked: maskEmailShort(dup.ownerEmail),
        reason: `Este ${label} ya utilizó su prueba gratuita de 7 días con otra cuenta (${maskEmailShort(dup.ownerEmail)}). Adquiere un plan para continuar.`,
      });
      return;
    }

    res.json({ok: true, eligible: true});
  });

  app.post('/api/trial/claim', async (req, res) => {
    const user = await requireSignedInFirebaseUser(req, res);
    if (!user || user.isCreator) {
      if (user?.isCreator) res.json({ok: true});
      return;
    }
    const body = (req.body || {}) as {
      ruc?: string;
      dni?: string;
      phone?: string;
      accountType?: 'conductor' | 'empresa';
    };
    const ruc = String(body.ruc || '').replace(/\D/g, '').slice(0, 20);
    const dni = String(body.dni || '').replace(/\D/g, '').slice(0, 16);
    const phone = String(body.phone || '').replace(/\D/g, '').slice(-9);
    const accountType = body.accountType === 'empresa' ? 'empresa' : 'conductor';
    const nowIso = new Date().toISOString();

    const store = readTrialClaims();
    if (ruc.length >= 11 && !store.rucs[ruc]) {
      store.rucs[ruc] = {email: user.email, accountType, claimedAt: nowIso};
    }
    if (dni.length >= 8 && !store.dnis[dni]) {
      store.dnis[dni] = {email: user.email, accountType, claimedAt: nowIso};
    }
    if (phone.length >= 6 && !store.phones[phone]) {
      store.phones[phone] = {email: user.email, accountType, claimedAt: nowIso};
    }
    writeTrialClaims(store);
    res.json({ok: true});
  });

  app.get('/api/trial/abuse-logs', async (req, res) => {
    const user = await requireSignedInFirebaseUser(req, res);
    if (!user) return;
    if (!user.isCreator) {
      res.status(403).json({ok: false, error: 'Solo el Super Admin puede consultar intentos duplicados.'});
      return;
    }
    const store = readTrialClaims();
    res.json({
      ok: true,
      claimedCounts: {
        rucs: Object.keys(store.rucs).length,
        dnis: Object.keys(store.dnis).length,
        phones: Object.keys(store.phones).length,
      },
      abuseLogs: store.abuseLogs,
    });
  });

  // =========================================================================
  // CÁLCULO AUTORITATIVO DE COBRO Y PASARELAS INTERCAMBIABLES
  // =========================================================================
  interface StoredGatewayTx {
    transactionId: string;
    pagoId: string;
    provider: PaymentGatewayProvider;
    userEmail: string;
    amountPen: number;
    commissionPen: number;
    netPen: number;
    status: 'PENDING' | 'PAID' | 'FAILED' | 'REQUIRES_REVIEW';
    createdAt: string;
    updatedAt: string;
  }

  function readGatewayTxMap(): Record<string, StoredGatewayTx> {
    try {
      if (!fs.existsSync(PAYMENT_GATEWAY_TX_FILE)) return {};
      const parsed = JSON.parse(fs.readFileSync(PAYMENT_GATEWAY_TX_FILE, 'utf-8'));
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function writeGatewayTxMap(map: Record<string, StoredGatewayTx>): void {
    ensureDataDir();
    fs.writeFileSync(PAYMENT_GATEWAY_TX_FILE, JSON.stringify(map, null, 2), 'utf-8');
  }

  app.post('/api/pagos/calcular', async (req, res) => {
    const user = await requireSignedInFirebaseUser(req, res);
    if (!user) return;
    const body = (req.body || {}) as {
      operationType?: PaymentOperationType;
      cycle?: BillingCycle;
      effectiveEndsAtMs?: number;
      inTrial?: boolean;
      addBusesCount?: number;
      currentTotalBuses?: number;
      currentExtraBuses?: number;
      extraBusesCount?: number;
      targetPkg?: PricingPackage;
      currentPkg?: PricingPackage | null;
      packages?: PricingPackage[];
      settings?: Partial<PlatformSettingsConfig> | null;
    };

    const op: PaymentOperationType = body.operationType || 'renovacion';
    const cycle: BillingCycle = body.cycle || 'mensual';
    const settings = body.settings || {};
    const targetPkg = body.targetPkg;
    if (!targetPkg || typeof targetPkg.pricePen !== 'number') {
      res.status(400).json({ok: false, error: 'Se requiere targetPkg válido.'});
      return;
    }

    const calculation =
      op === 'buses_extra'
        ? calcularCobroBusesAdicionales({
            effectiveEndsAtMs: Number(body.effectiveEndsAtMs || Date.now()),
            inTrial: Boolean(body.inTrial),
            addBusesCount: Math.max(1, Number(body.addBusesCount || 1)),
            currentTotalBuses: Math.max(1, Number(body.currentTotalBuses || targetPkg.includedBuses)),
            currentExtraBuses: Math.max(0, Number(body.currentExtraBuses || 0)),
            basePlanPricePen: Number(body.currentPkg?.pricePen ?? targetPkg.pricePen),
            extraBusFeePen: Number(settings.extraBusFeePen ?? targetPkg.extraBusFeePen ?? 5),
            minOperationFeePen: Number(settings.minOperationFeePen ?? 2),
            billingPeriodDays: Number(settings.billingPeriodDays ?? 30),
            cycle,
            settings,
          })
        : calcularCambioDePlan({
            currentEndsAtMs: Number(body.effectiveEndsAtMs || Date.now()),
            inTrial: Boolean(body.inTrial),
            operationType: op,
            targetPkg,
            currentPkg: body.currentPkg || null,
            extraBusesCount: Math.max(0, Number(body.extraBusesCount || 0)),
            billingPeriodDays: Number(settings.billingPeriodDays ?? targetPkg.billingDays ?? 30),
            cycle,
            settings,
          });

    const desiredBuses =
      op === 'buses_extra'
        ? Math.max(1, Number(body.currentTotalBuses || 1) + Number(body.addBusesCount || 1))
        : targetPkg.includedBuses + Math.max(0, Number(body.extraBusesCount || 0));

    const suggestion =
      Array.isArray(body.packages) && body.packages.length > 0
        ? sugerirMejorPlan({
            target: targetPkg.target,
            currentPackageId: body.currentPkg?.id || targetPkg.id,
            desiredTotalBuses: desiredBuses,
            packages: body.packages,
            extraBusFeePen: Number(settings.extraBusFeePen ?? 5),
          })
        : null;

    res.json({ok: true, calculation, suggestion});
  });

  app.get('/api/pagos/gateway/providers', async (req, res) => {
    const user = await requireSignedInFirebaseUser(req, res);
    if (!user) return;
    res.json({ok: true, providers: getConfiguredGatewaysSummary()});
  });

  app.post('/api/pagos/gateway/create', async (req, res) => {
    const user = await requireSignedInFirebaseUser(req, res);
    if (!user) return;
    const body = (req.body || {}) as {
      provider?: PaymentGatewayProvider;
      pagoId?: string;
      operationType?: PaymentOperationType;
      cycle?: BillingCycle;
      effectiveEndsAtMs?: number;
      inTrial?: boolean;
      addBusesCount?: number;
      currentTotalBuses?: number;
      currentExtraBuses?: number;
      extraBusesCount?: number;
      targetPkg?: PricingPackage;
      currentPkg?: PricingPackage | null;
      settings?: Partial<PlatformSettingsConfig> | null;
      customerName?: string;
    };

    const provider: PaymentGatewayProvider =
      body.provider === 'culqi' || body.provider === 'niubiz' || body.provider === 'kushki'
        ? body.provider
        : 'yape_directo';
    const targetPkg = body.targetPkg;
    if (!targetPkg || typeof targetPkg.pricePen !== 'number') {
      res.status(400).json({ok: false, error: 'Datos de plan inválidos.'});
      return;
    }

    const op: PaymentOperationType = body.operationType || 'renovacion';
    const cycle: BillingCycle = body.cycle || 'mensual';
    const settings = body.settings || {};

    // El servidor SIEMPRE recalcula el monto real para evitar manipulación en el navegador
    const calc =
      op === 'buses_extra'
        ? calcularCobroBusesAdicionales({
            effectiveEndsAtMs: Number(body.effectiveEndsAtMs || Date.now()),
            inTrial: Boolean(body.inTrial),
            addBusesCount: Math.max(1, Number(body.addBusesCount || 1)),
            currentTotalBuses: Math.max(1, Number(body.currentTotalBuses || targetPkg.includedBuses)),
            currentExtraBuses: Math.max(0, Number(body.currentExtraBuses || 0)),
            basePlanPricePen: Number(body.currentPkg?.pricePen ?? targetPkg.pricePen),
            extraBusFeePen: Number(settings.extraBusFeePen ?? targetPkg.extraBusFeePen ?? 5),
            minOperationFeePen: Number(settings.minOperationFeePen ?? 2),
            billingPeriodDays: Number(settings.billingPeriodDays ?? 30),
            cycle,
            settings,
          })
        : calcularCambioDePlan({
            currentEndsAtMs: Number(body.effectiveEndsAtMs || Date.now()),
            inTrial: Boolean(body.inTrial),
            operationType: op,
            targetPkg,
            currentPkg: body.currentPkg || null,
            extraBusesCount: Math.max(0, Number(body.extraBusesCount || 0)),
            billingPeriodDays: Number(settings.billingPeriodDays ?? targetPkg.billingDays ?? 30),
            cycle,
            settings,
          });

    const pagoId = String(body.pagoId || `pago_${Date.now().toString(36)}`).slice(0, 128);
    const commissionPct = Math.max(0, Number(settings.financeCommissionPct ?? 3.5));

    const charge = await crearCobroPasarela({
      provider,
      pagoId,
      amountPen: calc.totalToPayNowPen,
      commissionPct: provider === 'yape_directo' ? 0 : commissionPct,
      customerEmail: user.email,
      customerName: String(body.customerName || user.email).slice(0, 80),
      description: `KRONOS ${targetPkg.name} (${cycle})`,
    });

    const txMap = readGatewayTxMap();
    txMap[charge.transactionId] = {
      transactionId: charge.transactionId,
      pagoId,
      provider,
      userEmail: user.email,
      amountPen: charge.amountPen,
      commissionPen: charge.commissionPen,
      netPen: charge.netPen,
      status: charge.status,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    writeGatewayTxMap(txMap);

    res.json({ok: true, charge, calculation: calc});
  });

  app.get('/api/pagos/gateway/status/:txId', async (req, res) => {
    const user = await requireSignedInFirebaseUser(req, res);
    if (!user) return;
    const txId = String(req.params.txId || '').trim();
    const txMap = readGatewayTxMap();
    const stored = txMap[txId];
    if (!stored) {
      res.status(404).json({ok: false, error: 'Transacción no encontrada.'});
      return;
    }
    if (!user.isCreator && stored.userEmail !== user.email) {
      res.status(403).json({ok: false, error: 'No autorizado para consultar esta transacción.'});
      return;
    }
    const statusRes = await consultarEstadoPasarela({
      provider: stored.provider,
      transactionId: stored.transactionId,
      storedStatus: stored.status,
      storedAmountPen: stored.amountPen,
    });
    if (statusRes.status !== stored.status) {
      stored.status = statusRes.status;
      stored.updatedAt = new Date().toISOString();
      writeGatewayTxMap(txMap);
    }
    res.json(statusRes);
  });

  // =========================================================================
  // CONEXIÓN BOT FUTURO Y PASARELAS: Webhook receptor de pagos
  // Valida secreto / HMAC, moneda PEN, monto, código duplicado -> pendiente_revision o activarPlan
  // =========================================================================
  interface StoredPaymentWebhook {
    id: string;
    pagoId: string;
    provider?: PaymentGatewayProvider;
    transactionId?: string;
    codigoOperacion: string;
    monto: number;
    metodoPago: string;
    remitente?: string;
    estadoWebhook: 'verificado_listo_para_activar' | 'duplicado' | 'monto_invalido' | 'pendiente_revision';
    autoActivationTriggered: boolean;
    receivedAt: string;
  }

  function readPaymentWebhooks(): StoredPaymentWebhook[] {
    try {
      if (!fs.existsSync(PAYMENT_WEBHOOKS_FILE)) return [];
      const raw = fs.readFileSync(PAYMENT_WEBHOOKS_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function writePaymentWebhooks(items: StoredPaymentWebhook[]): void {
    try {
      fs.mkdirSync(DATA_DIR, {recursive: true});
      fs.writeFileSync(PAYMENT_WEBHOOKS_FILE, JSON.stringify(items.slice(0, 200), null, 2), 'utf-8');
    } catch {
      // ignore disk write error
    }
  }

  app.get('/api/webhook-pagos', async (req, res) => {
    const authUser = await requireAuthorizedKronosUser(req, res);
    if (!authUser) return;
    if (!authUser.isCreator) {
      res.status(403).json({ok: false, error: 'Solo el Desarrollador / Super Admin puede consultar webhooks.'});
      return;
    }
    const items = readPaymentWebhooks();
    res.json({
      ok: true,
      webhookSecretConfigured: Boolean(
        (process.env.KRONOS_PAYMENTS_WEBHOOK_SECRET || process.env.PAYMENTS_WEBHOOK_SECRET || '').trim()
      ),
      endpoint: '/api/webhook-pagos',
      items,
    });
  });

  app.post('/api/webhook-pagos', async (req, res) => {
    const rawBody = (req as express.Request & {rawBody?: string}).rawBody;
    const parsed = procesarWebhookPasarela({
      headers: req.headers,
      body: (req.body || {}) as Record<string, unknown>,
      rawBody,
    });

    if (!parsed.validSignature) {
      res.status(401).json({
        ok: false,
        error: parsed.reason || 'Firma o secreto de webhook inválido (KRONOS_PAYMENTS_WEBHOOK_SECRET).',
      });
      return;
    }

    const body = (req.body || {}) as {
      expectedAmount?: number | string;
      metodo_pago?: string;
      metodoPago?: string;
    };
    const expectedAmount =
      body.expectedAmount !== undefined ? Number(body.expectedAmount) : undefined;
    const metodoPago = String(
      body.metodo_pago || body.metodoPago || (parsed.provider === 'yape_directo' ? 'Yape' : 'Pasarela')
    )
      .trim()
      .slice(0, 40);

    if (!parsed.pagoId || !parsed.codigoOperacion || !Number.isFinite(parsed.monto) || parsed.monto <= 0) {
      res.status(400).json({
        ok: false,
        error: 'Payload incompleto: se requiere pagoId, codigo_operacion y monto positivo.',
      });
      return;
    }

    const history = readPaymentWebhooks();
    const duplicate = history.find(
      (item) =>
        item.codigoOperacion.toUpperCase() === parsed.codigoOperacion &&
        item.estadoWebhook === 'verificado_listo_para_activar'
    );
    if (duplicate) {
      res.status(409).json({
        ok: false,
        code: 'DUPLICATE_OPERATION_CODE',
        error: `El código de operación ${parsed.codigoOperacion} ya fue procesado anteriormente.`,
        existingWebhookId: duplicate.id,
      });
      return;
    }

    const currencyMismatch = parsed.moneda !== 'PEN';
    const amountMismatch =
      expectedAmount !== undefined &&
      Number.isFinite(expectedAmount) &&
      Math.abs(parsed.monto - expectedAmount) > 0.05;

    if (currencyMismatch || amountMismatch || !parsed.paid) {
      const entry: StoredPaymentWebhook = {
        id: `wh_${Date.now().toString(36)}`,
        pagoId: parsed.pagoId,
        provider: parsed.provider,
        transactionId: parsed.transactionId,
        codigoOperacion: parsed.codigoOperacion,
        monto: parsed.monto,
        metodoPago,
        remitente: parsed.remitente,
        estadoWebhook: 'pendiente_revision',
        autoActivationTriggered: false,
        receivedAt: new Date().toISOString(),
      };
      writePaymentWebhooks([entry, ...history]);

      const txMap = readGatewayTxMap();
      if (parsed.transactionId && txMap[parsed.transactionId]) {
        txMap[parsed.transactionId].status = 'REQUIRES_REVIEW';
        txMap[parsed.transactionId].updatedAt = new Date().toISOString();
        writeGatewayTxMap(txMap);
      }

      res.status(422).json({
        ok: false,
        code: currencyMismatch ? 'CURRENCY_MISMATCH' : amountMismatch ? 'AMOUNT_MISMATCH' : 'PAYMENT_NOT_PAID',
        estadoSugerido: 'pendiente_revision',
        error: currencyMismatch
          ? `Moneda ${parsed.moneda} no válida; se requiere PEN.`
          : amountMismatch
          ? `Monto recibido (S/ ${parsed.monto.toFixed(2)}) difiere del esperado (S/ ${expectedAmount?.toFixed(2)}). Marcado para revisión.`
          : 'La transacción no figura como pagada.',
      });
      return;
    }

    const entry: StoredPaymentWebhook = {
      id: `wh_${Date.now().toString(36)}`,
      pagoId: parsed.pagoId,
      provider: parsed.provider,
      transactionId: parsed.transactionId,
      codigoOperacion: parsed.codigoOperacion,
      monto: parsed.monto,
      metodoPago,
      remitente: parsed.remitente,
      estadoWebhook: 'verificado_listo_para_activar',
      autoActivationTriggered: false,
      receivedAt: new Date().toISOString(),
    };
    writePaymentWebhooks([entry, ...history]);

    const txMap = readGatewayTxMap();
    if (parsed.transactionId && txMap[parsed.transactionId]) {
      txMap[parsed.transactionId].status = 'PAID';
      txMap[parsed.transactionId].updatedAt = new Date().toISOString();
      writeGatewayTxMap(txMap);
    }

    res.json({
      ok: true,
      webhookId: entry.id,
      pagoId: parsed.pagoId,
      provider: parsed.provider,
      transactionId: parsed.transactionId,
      codigo_operacion: parsed.codigoOperacion,
      monto: parsed.monto,
      metodo_pago: metodoPago,
      readyForActivation: true,
      nextAction: `activarPlan('${parsed.pagoId}', '${parsed.provider === 'yape_directo' ? 'bot' : 'pasarela'}')`,
    });
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ok: false, error: 'Ruta API no encontrada'});
  });

  const httpServer = http.createServer(app);

  // Vite dev middleware vs static production build
  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        allowedHosts: true,
        ws: {
          server: httpServer,
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = process.env.KRONOS_DIST_DIR || process.env.KRONO_DIST_DIR || process.env.GABY_DIST_DIR
      ? path.resolve(String(process.env.KRONOS_DIST_DIR || process.env.KRONO_DIST_DIR || process.env.GABY_DIST_DIR))
      : path.resolve(__dirname, 'dist');
    app.get('/version.json', (_req, res) => {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      const versionPath = path.join(distDir, 'version.json');
      if (fs.existsSync(versionPath)) {
        res.sendFile(versionPath);
        return;
      }
      res.json({
        app: 'KRONOS',
        version: '1.0.0',
        buildId: 'prod',
        apkDownloadUrl: '/download/KRONOS-Android.apk',
      });
    });
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (base === 'manifest.webmanifest') {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          } else if (
            base === 'index.html' ||
            base === 'sw.js' ||
            base === 'registerSW.js' ||
            base === 'version.json' ||
            /^workbox-.*\.js$/i.test(base)
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    // Nunca devolver index.html (text/html) para chunks JS/CSS faltantes tras un nuevo deploy
    app.use('/assets', (_req, res) => {
      res.status(404).type('text/plain').send('Chunk no encontrado. Recarga para actualizar KRONOS.');
    });
    app.get('*', (req, res) => {
      if (/\.(js|css|map|png|jpg|jpeg|svg|ico|webp|woff|woff2|json|webmanifest)$/i.test(req.path)) {
        res.status(404).type('text/plain').send('Archivo no encontrado');
        return;
      }
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`KRONOS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
