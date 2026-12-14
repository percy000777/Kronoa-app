import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import dotenv from 'dotenv';
import express from 'express';
import {FieldValue, type Firestore} from 'firebase-admin/firestore';
import type {Auth} from 'firebase-admin/auth';
import {createServer as createViteServer} from 'vite';
import {
  CHOFER_EMAIL_DOMAIN,
  generateReadablePassword,
  getCreatorEmail,
  getFirebaseAdminState,
  getLimaEndOfDayMsFromYmdServer,
  initFirebaseAdminSafe,
  requireFirebaseAdmin,
  requireVerifiedBearerCaller,
  slugifyPart,
  writeServerAuditLog,
  type VerifiedAdminCaller as VerifiedCaller,
} from './server/firebaseAdmin.ts';
import {consumeRateLimit, extractClientIp} from './server/rateLimiter.ts';
import {
  archiveBusWithDrivers,
  getBusPurgeStatus,
  PURGE_CHECK_INTERVAL_MS,
  purgeSingleBusWithData,
  restoreBusAndUpdatePeak,
  runBusPurgeTask,
} from './server/busPurge.ts';
import {
  computeApisPeruAlert,
  readGlobalMonthlyLimitFromFirestore,
  recordCompanyMonthUsageInFirestore,
  saveGlobalMonthlyLimitToFirestore,
} from './server/apisperuUsage.ts';
import {
  syncDailyRecordsForCaller,
  type SyncRecordItemInput,
} from './server/recordsSync.ts';

dotenv.config({path: '.env.local'});
dotenv.config();

const app = express();
const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.KRONOS_DATA_DIR || path.resolve(process.cwd(), 'data');
const TELEMETRY_FILE = path.join(DATA_DIR, 'apisperu-telemetry.json');
const SHARED_CACHE_FILE = path.join(DATA_DIR, 'kronos-shared-cache.json');

app.set('trust proxy', 1);
app.use(express.json({limit: '256kb'}));

// Inicializar Firebase Admin de forma segura (no bloquea el arranque si falta env var)
initFirebaseAdminSafe();

const getLimaNow = () => {
  const limaMs = Date.now() - 5 * 60 * 60 * 1000;
  const d = new Date(limaMs);
  return {
    date: d.toISOString().slice(0, 10),
    time: d.toISOString().slice(11, 19),
    monthKey: d.toISOString().slice(0, 7),
    isoLima: d.toISOString().replace('Z', '-05:00'),
  };
};

const sanitizeEnvValue = (raw?: string): string => {
  let val = String(raw || '').trim();
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'")) ||
    (val.startsWith('(') && val.endsWith(')'))
  ) {
    val = val.slice(1, -1).trim();
  }
  return val;
};

const getApisPeruToken = (): string => {
  const raw = sanitizeEnvValue(process.env.APISPERU_TOKEN);
  return raw.replace(/^Bearer\s+/i, '').trim();
};

const getPublicBaseUrl = (req?: express.Request): string => {
  const fromEnv = sanitizeEnvValue(
    process.env.KRONOS_PUBLIC_URL ||
      process.env.PUBLIC_APP_URL ||
      process.env.RENDER_EXTERNAL_URL ||
      ''
  ).replace(/\/+$/, '');
  if (fromEnv) return fromEnv;
  if (!req) return '';
  const protoHeader = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
  const proto = protoHeader.split(',')[0].trim();
  const hostHeader = (req.headers['x-forwarded-host'] as string) || req.headers.host || '';
  const host = hostHeader.split(',')[0].trim();
  return host ? `${proto}://${host}` : '';
};

const ensureDataDir = () => {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, {recursive: true});
  }
};

// =========================================================================
// RATE LIMIT HELPERS (server/rateLimiter.ts)
// =========================================================================
const rateLimitIpMiddleware = (maxRequests: number, windowMs: number, scope: string) => {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const ip = extractClientIp(req);
    const result = consumeRateLimit(`ip:${scope}:${ip}`, maxRequests, windowMs);
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSeconds));
      return res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: `Demasiadas solicitudes. Intenta de nuevo en ${result.retryAfterSeconds}s.`,
      });
    }
    return next();
  };
};

const checkUidRateLimit = (uid: string, scope: string, maxRequests: number, windowMs: number) => {
  return consumeRateLimit(`uid:${scope}:${uid}`, maxRequests, windowMs);
};

// =========================================================================
// AUTH & AUTHORIZATION MIDDLEWARE
// =========================================================================
interface AuthedRequest extends express.Request {
  caller?: VerifiedCaller;
  firebaseAdmin?: NonNullable<ReturnType<typeof requireFirebaseAdmin>>;
}

const requireAuthedCaller = (options?: {
  roles?: Array<'creador' | 'empresa' | 'chofer'>;
  requireActiveCompany?: boolean;
}) => {
  return async (req: AuthedRequest, res: express.Response, next: express.NextFunction) => {
    try {
      const verified = await requireVerifiedBearerCaller(req, res);
      if (!verified) return;
      const {admin, caller} = verified;

      const uidLimit = checkUidRateLimit(caller.uid, 'api_user', 120, 60_000);
      if (!uidLimit.allowed) {
        res.setHeader('Retry-After', String(uidLimit.retryAfterSeconds));
        return res.status(429).json({
          ok: false,
          code: 'RATE_LIMITED',
          error: `Límite de velocidad excedido. Espera ${uidLimit.retryAfterSeconds}s.`,
        });
      }

      if (options?.roles && options.roles.length > 0) {
        if (!caller.role || !options.roles.includes(caller.role)) {
          return res.status(403).json({
            ok: false,
            code: 'FORBIDDEN_ROLE',
            error: 'No tienes permisos para ejecutar esta acción.',
          });
        }
      }

      if (options?.requireActiveCompany && caller.role !== 'creador') {
        if (!caller.companyId) {
          return res.status(403).json({
            ok: false,
            code: 'MISSING_COMPANY',
            error: 'Tu cuenta no tiene una empresa asignada.',
          });
        }
        const {db} = admin;
        const [compSnap, grantSnap] = await Promise.all([
          db.collection('companies').doc(caller.companyId).get(),
          db.collection('access_grants').doc(caller.uid).get(),
        ]);
        if (!compSnap.exists) {
          return res.status(403).json({
            ok: false,
            code: 'COMPANY_NOT_FOUND',
            error: 'La empresa asociada no existe.',
          });
        }
        const compData = compSnap.data() || {};
        if (compData.manualSuspended === true) {
          return res.status(403).json({
            ok: false,
            code: 'COMPANY_SUSPENDED',
            error: 'Tu empresa se encuentra suspendida temporalmente.',
          });
        }
        if (grantSnap.exists) {
          const g = grantSnap.data() || {};
          if (g.active === false || g.status === 'DISABLED' || g.status === 'BAJA') {
            return res.status(403).json({
              ok: false,
              code: 'ACCOUNT_DISABLED',
              error: 'Tu acceso se encuentra desactivado o dado de baja.',
            });
          }
        }
      }

      req.caller = caller;
      req.firebaseAdmin = admin;
      return next();
    } catch (err: unknown) {
      const e = err as {status?: number; code?: string; message?: string};
      const status = e.status || 401;
      return res.status(status).json({
        ok: false,
        code: e.code || 'AUTH_ERROR',
        error: e.message || 'No autorizado.',
      });
    }
  };
};

// =========================================================================
// CACHE LOCAL DE DNI/RUC Y TELEMETRÍA CENTRALIZADA DE APISPERU
// =========================================================================
interface SharedDniCacheItem {
  dni: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  fullName: string;
  codVerifica?: string;
  cachedAt: string;
  updatedAtMs: number;
  hitsCount: number;
}

interface SharedRucCacheItem {
  ruc: string;
  razonSocial: string;
  nombreComercial?: string;
  estado?: string;
  condicion?: string;
  direccion?: string;
  departamento?: string;
  provincia?: string;
  distrito?: string;
  cachedAt: string;
  updatedAtMs: number;
  hitsCount: number;
}

interface ApisPeruQueryLog {
  id: string;
  type: 'DNI' | 'RUC';
  value: string;
  resultName: string;
  userEmail: string;
  at: string;
  httpStatus?: number;
}

interface ApisPeruTelemetryState {
  monthKey: string;
  monthLimit: number;
  monthUsed: number;
  totalRealQueries: number;
  cacheHitsSaved: number;
  dailyCounts: Record<string, number>;
  companyDailyCounts: Record<string, Record<string, number>>;
  recentRealLookups: ApisPeruQueryLog[];
  lastResetAt: string;
  updatedAt: string;
}

const DEFAULT_GLOBAL_MONTH_LIMIT = 10000;
const DAILY_COMPANY_SAFE_CAP = 800;
const PER_MINUTE_COMPANY_LIMIT = 60;
const companyMinuteHits = new Map<string, number[]>();
let syncedLimitCache: {value: number; fetchedAtMs: number} | null = null;

const readJsonSafe = <T>(filePath: string, fallback: T): T => {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
};

const writeJsonAtomic = (filePath: string, payload: unknown) => {
  ensureDataDir();
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
};

interface SharedCacheStore {
  dnis: Record<string, SharedDniCacheItem>;
  rucs: Record<string, SharedRucCacheItem>;
}

const readSharedCache = (): SharedCacheStore => {
  const data = readJsonSafe<Partial<SharedCacheStore>>(SHARED_CACHE_FILE, {});
  return {
    dnis: data.dnis && typeof data.dnis === 'object' ? data.dnis : {},
    rucs: data.rucs && typeof data.rucs === 'object' ? data.rucs : {},
  };
};

const writeSharedCache = (cache: SharedCacheStore) => {
  writeJsonAtomic(SHARED_CACHE_FILE, cache);
};

const createEmptyTelemetry = (): ApisPeruTelemetryState => {
  const {monthKey, isoLima} = getLimaNow();
  return {
    monthKey,
    monthLimit: DEFAULT_GLOBAL_MONTH_LIMIT,
    monthUsed: 0,
    totalRealQueries: 0,
    cacheHitsSaved: 0,
    dailyCounts: {},
    companyDailyCounts: {},
    recentRealLookups: [],
    lastResetAt: isoLima,
    updatedAt: isoLima,
  };
};

const readTelemetry = (): ApisPeruTelemetryState => {
  const stored = readJsonSafe<Partial<ApisPeruTelemetryState>>(TELEMETRY_FILE, {});
  const base = createEmptyTelemetry();
  const merged: ApisPeruTelemetryState = {
    ...base,
    ...stored,
    dailyCounts:
      stored.dailyCounts && typeof stored.dailyCounts === 'object' ? stored.dailyCounts : {},
    companyDailyCounts:
      stored.companyDailyCounts && typeof stored.companyDailyCounts === 'object'
        ? stored.companyDailyCounts
        : {},
    recentRealLookups: Array.isArray(stored.recentRealLookups)
      ? stored.recentRealLookups.slice(0, 60)
      : [],
  };

  if (merged.monthKey !== base.monthKey) {
    merged.monthKey = base.monthKey;
    merged.monthUsed = 0;
    merged.lastResetAt = getLimaNow().isoLima;
    const cutoffMs = Date.now() - 35 * 24 * 60 * 60 * 1000;
    const cleanedDays: Record<string, number> = {};
    const cleanedCompanies: Record<string, Record<string, number>> = {};
    for (const [dayKey, count] of Object.entries(merged.dailyCounts)) {
      if (Date.parse(dayKey) >= cutoffMs) {
        cleanedDays[dayKey] = count;
        if (merged.companyDailyCounts[dayKey]) {
          cleanedCompanies[dayKey] = merged.companyDailyCounts[dayKey];
        }
      }
    }
    merged.dailyCounts = cleanedDays;
    merged.companyDailyCounts = cleanedCompanies;
    writeJsonAtomic(TELEMETRY_FILE, merged);
  }
  return merged;
};

const writeTelemetry = (state: ApisPeruTelemetryState) => {
  state.updatedAt = getLimaNow().isoLima;
  writeJsonAtomic(TELEMETRY_FILE, state);
};

const recordCacheHitSaved = () => {
  const t = readTelemetry();
  t.cacheHitsSaved += 1;
  writeTelemetry(t);
};

const recordRealLookup = (entry: Omit<ApisPeruQueryLog, 'id' | 'at'>, quotaKey: string) => {
  const t = readTelemetry();
  const {date, isoLima} = getLimaNow();
  t.monthUsed += 1;
  t.totalRealQueries += 1;
  t.dailyCounts[date] = (t.dailyCounts[date] || 0) + 1;
  if (!t.companyDailyCounts[date]) t.companyDailyCounts[date] = {};
  t.companyDailyCounts[date][quotaKey] = (t.companyDailyCounts[date][quotaKey] || 0) + 1;

  t.recentRealLookups.unshift({
    id: `q_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`,
    type: entry.type,
    value: entry.value,
    resultName: entry.resultName,
    userEmail: entry.userEmail,
    at: isoLima,
    httpStatus: entry.httpStatus,
  });
  t.recentRealLookups = t.recentRealLookups.slice(0, 60);
  writeTelemetry(t);
};

const checkCompanyRateLimit = (quotaKey: string): boolean => {
  const now = Date.now();
  const prev = companyMinuteHits.get(quotaKey) || [];
  const valid = prev.filter((ts) => now - ts < 60_000);
  if (valid.length >= PER_MINUTE_COMPANY_LIMIT) {
    companyMinuteHits.set(quotaKey, valid);
    return false;
  }
  valid.push(now);
  companyMinuteHits.set(quotaKey, valid);
  return true;
};

const getSyncedMonthLimit = async (db?: Firestore | null): Promise<number | undefined> => {
  if (!db) return undefined;
  const now = Date.now();
  if (syncedLimitCache && now - syncedLimitCache.fetchedAtMs < 30_000) {
    return syncedLimitCache.value;
  }
  const currentLocal = readTelemetry().monthLimit;
  const fromFs = await readGlobalMonthlyLimitFromFirestore(db, currentLocal);
  syncedLimitCache = {value: fromFs, fetchedAtMs: now};
  if (fromFs !== currentLocal) {
    const t = readTelemetry();
    t.monthLimit = fromFs;
    writeTelemetry(t);
  }
  return fromFs;
};

const buildQuotaResponse = (
  quotaKey: string,
  isCreator: boolean,
  overrideMonthLimit?: number
) => {
  const token = getApisPeruToken();
  const t = readTelemetry();
  const monthLimit =
    typeof overrideMonthLimit === 'number' && overrideMonthLimit >= 100
      ? overrideMonthLimit
      : t.monthLimit;
  const {date} = getLimaNow();
  const usedToday = t.companyDailyCounts[date]?.[quotaKey] || 0;
  const globalBlocked = t.monthUsed >= monthLimit;
  const userBlocked = !isCreator && usedToday >= DAILY_COMPANY_SAFE_CAP;
  const {percentUsed, warning80} = computeApisPeruAlert(t.monthUsed, monthLimit);

  return {
    configured: Boolean(token),
    unlimited: isCreator,
    used: usedToday,
    limit: isCreator ? 999999 : DAILY_COMPANY_SAFE_CAP,
    remaining: isCreator ? 999999 : Math.max(0, DAILY_COMPANY_SAFE_CAP - usedToday),
    globalMonthUsed: t.monthUsed,
    globalMonthLimit: monthLimit,
    monthKey: t.monthKey,
    percentUsed,
    warning80,
    globalBlocked,
    userBlocked,
  };
};

// =========================================================================
// ENDPOINTS PÚBLICOS BÁSICOS Y PRIVACIDAD/TÉRMINOS
// =========================================================================
app.get('/api/health', rateLimitIpMiddleware(60, 60_000, 'health'), async (req, res) => {
  const adminState = getFirebaseAdminState();
  let setupCompleted = false;
  if (adminState.configured && adminState.db) {
    try {
      const setupSnap = await adminState.db.collection('system').doc('setup').get();
      setupCompleted = setupSnap.exists;
    } catch {
      setupCompleted = false;
    }
  }
  const sharedUrl = getPublicBaseUrl(req);
  const cleanCustomUrl = sanitizeEnvValue(process.env.KRONOS_PUBLIC_URL).replace(/\/+$/, '');
  return res.json({
    ok: true,
    version: process.env.npm_package_version || '1.0.0',
    adminConfigured: adminState.configured,
    adminError: adminState.configured ? null : adminState.error,
    setupCompleted,
    apisperuConfigured: Boolean(getApisPeruToken()),
    choferEmailDomain: CHOFER_EMAIL_DOMAIN,
    sharedAppUrl: sharedUrl || null,
    customPublicUrl: cleanCustomUrl || null,
    timeLima: getLimaNow().isoLima,
    uptimeSec: Math.round(process.uptime()),
  });
});

app.get('/api/domain', rateLimitIpMiddleware(60, 60_000, 'domain'), (req, res) => {
  const sharedUrl = getPublicBaseUrl(req);
  const cleanCustomUrl = sanitizeEnvValue(process.env.KRONOS_PUBLIC_URL).replace(/\/+$/, '');
  return res.json({
    ok: true,
    sharedAppUrl: sharedUrl || null,
    customPublicUrl: cleanCustomUrl || null,
    choferEmailDomain: CHOFER_EMAIL_DOMAIN,
  });
});

app.get('/privacidad', (_req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(`<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Política de Privacidad — KRONOS</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; background: #f8fafc; margin: 0; padding: 24px; line-height: 1.6; }
    main { max-width: 760px; margin: 0 auto; background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 28px; }
    h1 { margin-top: 0; font-size: 24px; }
    h2 { font-size: 18px; margin-top: 22px; }
    .muted { color: #64748b; font-size: 14px; }
  </style>
</head>
<body>
  <main>
    <h1>Política de Privacidad — KRONOS (Ley N° 29733)</h1>
    <p class="muted">Versión 2026.1 · Horario de operación: America/Lima (UTC-5)</p>
    <p><strong>KRONOS</strong> cumple con la Ley N° 29733 (Ley de Protección de Datos Personales del Perú). Cada <strong>Empresa</strong> es responsable de los datos de sus pasajeros y conductores; el operador de KRONOS los trata únicamente por encargo para proveer el servicio.</p>
    <h2>1. Datos recolectados y minimización</h2>
    <ul>
      <li><strong>Datos de embarque:</strong> Número de documento (DNI/CE u otro), nombres completos y bus/hora de embarque. KRONOS no almacena fotografías del DNI ni texto bruto; utiliza huella SHA-256.</li>
      <li><strong>Cuentas de acceso:</strong> Correo de empresa o usuario de chofer asignado en Firebase Authentication.</li>
      <li><strong>Firmas de garita:</strong> Firmas y conformidades trazadas para constancia operativa.</li>
    </ul>
    <h2>2. Aislamiento, retención (28 días) y solo lectura de soporte</h2>
    <p>Cada empresa opera aislada por su identificador (<code>companyId</code>). Al archivar un bus, su historial permanece exportable durante <strong>28 días calendario</strong> antes de su eliminación definitiva automática. El Creador solo puede revisar flotas en modo <strong>solo lectura</strong> con registro en la bitácora de auditoría.</p>
    <h2>3. Exportación y derechos ARCO</h2>
    <p>La empresa puede exportar toda su información desde la aplicación o solicitar la eliminación definitiva de sus datos a través de su panel o contactando al operador del servicio.</p>
  </main>
</body>
</html>`);
});

app.get('/terminos', (_req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(`<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Términos y Condiciones — KRONOS</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; background: #f8fafc; margin: 0; padding: 24px; line-height: 1.6; }
    main { max-width: 760px; margin: 0 auto; background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 28px; }
    h1 { margin-top: 0; font-size: 24px; }
    h2 { font-size: 18px; margin-top: 22px; }
    .muted { color: #64748b; font-size: 14px; }
  </style>
</head>
<body>
  <main>
    <h1>Términos y Condiciones de Uso — KRONOS</h1>
    <p class="muted">Versión 2026.1 · Horario de operación: America/Lima (UTC-5)</p>
    <h2>1. Servicio B2B y responsabilidad sobre datos</h2>
    <p>KRONOS se presta por habilitación directa por empresa. Cada empresa es responsable de los datos de sus pasajeros, de los choferes que crea y de las unidades registradas; el operador trata la información por encargo.</p>
    <h2>2. Mensualidad, cobranza manual y suspensión</h2>
    <p>La cuota mensual se coordina por Yape, Plin o transferencia bancaria. Ante falta de pago prolongada, el operador puede suspender temporalmente el acceso hasta su regularización.</p>
    <h2>3. Retención de 28 días, offline y exportación</h2>
    <p>La app guarda registros offline y sincroniza al reconectar. Un bus archivado se conserva 28 días antes de su purga definitiva. La empresa puede exportar su historial en cualquier momento.</p>
  </main>
</body>
</html>`);
});

// =========================================================================
// SETUP INICIAL DEL CREADOR (UNA SOLA VEZ)
// =========================================================================
app.post(
  '/api/setup',
  rateLimitIpMiddleware(15, 60_000, 'setup'),
  requireAuthedCaller(),
  async (req: AuthedRequest, res) => {
    try {
      const caller = req.caller!;
      const creatorEmail = getCreatorEmail();
      if (!creatorEmail) {
        return res.status(503).json({
          ok: false,
          code: 'CREATOR_EMAIL_NOT_CONFIGURED',
          error: 'CREATOR_EMAIL no está configurado en las variables de entorno del servidor.',
        });
      }
      if (!caller.email || caller.email.toLowerCase() !== creatorEmail) {
        return res.status(403).json({
          ok: false,
          code: 'NOT_CREATOR_EMAIL',
          error: 'Tu correo no está autorizado para inicializar KRONOS como Creador.',
        });
      }

      const admin = req.firebaseAdmin || requireFirebaseAdmin(res);
      if (!admin) return;
      const {auth, db} = admin;
      const setupRef = db.collection('system').doc('setup');

      let alreadyInitialized = false;
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(setupRef);
        if (snap.exists) {
          const existingEmail = String(snap.data()?.creatorEmail || '')
            .trim()
            .toLowerCase();
          if (existingEmail && existingEmail !== creatorEmail) {
            throw Object.assign(new Error('El sistema ya fue inicializado con otro correo creador.'), {
              status: 409,
              code: 'ALREADY_INITIALIZED',
            });
          }
          alreadyInitialized = true;
          return;
        }
        tx.set(setupRef, {
          initializedAtMs: Date.now(),
          creatorUid: caller.uid,
          creatorEmail: caller.email,
        });
      });

      await auth.setCustomUserClaims(caller.uid, {role: 'creador'});
      if (!alreadyInitialized) {
        await writeServerAuditLog(db, {
          quien: caller.email,
          actorUid: caller.uid,
          actorRole: 'creador',
          accion: 'SETUP_CREADOR',
          objetivo: 'system/setup',
          detalle: 'Inicialización única del rol creador completada.',
        });
      }

      return res.json({
        ok: true,
        role: 'creador',
        message: 'Cuenta Creador configurada correctamente.',
      });
    } catch (err: unknown) {
      const e = err as {status?: number; code?: string; message?: string};
      return res.status(e.status || 500).json({
        ok: false,
        code: e.code || 'SETUP_ERROR',
        error: e.message || 'No se pudo completar el setup inicial.',
      });
    }
  }
);

// =========================================================================
// CUENTAS DE EMPRESA (SOLO CREADOR)
// =========================================================================
app.post(
  '/api/empresas/crear',
  rateLimitIpMiddleware(20, 60_000, 'empresas_crear'),
  requireAuthedCaller({roles: ['creador']}),
  async (req: AuthedRequest, res) => {
    const caller = req.caller!;
    const body = (req.body || {}) as {
      companyName?: string;
      ruc?: string;
      ownerWhatsapp?: string;
      ownerEmail?: string;
      ownerName?: string;
      tarifaMensualPen?: number | string;
      fechaVencimiento?: string;
    };

    const companyName = (body.companyName || '').trim().slice(0, 120);
    const ruc = (body.ruc || '').replace(/\D/g, '').slice(0, 11);
    const ownerWhatsapp = (body.ownerWhatsapp || '').replace(/[^\d+]/g, '').slice(0, 20);
    const ownerEmail = (body.ownerEmail || '').trim().toLowerCase();
    const ownerName = (body.ownerName || '').trim().slice(0, 80) || companyName;
    const tarifaNum = Number(body.tarifaMensualPen);
    const tarifaMensualPen = Number.isFinite(tarifaNum) && tarifaNum >= 0 ? Math.round(tarifaNum * 100) / 100 : 0;

    if (!companyName || companyName.length < 2) {
      return res.status(400).json({ok: false, error: 'Ingresa el nombre de la empresa.'});
    }
    if (ruc && ruc.length !== 11) {
      return res.status(400).json({ok: false, error: 'El RUC debe tener exactamente 11 dígitos.'});
    }
    if (!ownerWhatsapp || ownerWhatsapp.replace(/\D/g, '').length < 7) {
      return res.status(400).json({ok: false, error: 'Ingresa un número de WhatsApp válido.'});
    }
    if (!ownerEmail || !ownerEmail.includes('@') || ownerEmail.endsWith(`@${CHOFER_EMAIL_DOMAIN}`)) {
      return res.status(400).json({ok: false, error: 'Ingresa un correo electrónico válido para el dueño.'});
    }
    if (ownerEmail === getCreatorEmail()) {
      return res.status(400).json({
        ok: false,
        error: 'El correo del dueño no puede coincidir con el correo del Creador.',
      });
    }

    const defaultDueYmd = (() => {
      const futureMs = Date.now() + 30 * 24 * 60 * 60 * 1000;
      const limaMs = futureMs - 5 * 60 * 60 * 1000;
      return new Date(limaMs).toISOString().slice(0, 10);
    })();
    const fechaVencimiento =
      typeof body.fechaVencimiento === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.fechaVencimiento.trim())
        ? body.fechaVencimiento.trim()
        : defaultDueYmd;
    const subscriptionEndsAtMs = getLimaEndOfDayMsFromYmdServer(fechaVencimiento);

    const admin = req.firebaseAdmin || requireFirebaseAdmin(res);
    if (!admin) return;
    const {auth, db} = admin;

    // Evitar correos duplicados si ya tiene rol activo en KRONOS o una empresa asignada;
    // si solo existe en Auth sin claims (ej. probó entrar con Google antes del alta), se reutiliza su UID.
    let existingUnclaimedUid = '';
    try {
      const existingUser = await auth.getUserByEmail(ownerEmail);
      const existingRole = String(existingUser.customClaims?.role || '').trim();
      const existingCompanySnap = await db
        .collection('companies')
        .where('ownerEmail', '==', ownerEmail)
        .limit(1)
        .get();
      if (existingRole || !existingCompanySnap.empty) {
        return res.status(409).json({
          ok: false,
          code: 'EMAIL_EXISTS',
          error: `Ya existe una cuenta activa en KRONOS con el correo ${ownerEmail}.`,
        });
      }
      existingUnclaimedUid = existingUser.uid;
    } catch (lookupErr: unknown) {
      const code = (lookupErr as {code?: string}).code;
      if (code && code !== 'auth/user-not-found') {
        return res.status(500).json({ok: false, error: 'Error validando el correo en Firebase Auth.'});
      }
    }

    const companyId = `comp_${slugifyPart(companyName, 18)}_${crypto.randomBytes(3).toString('hex')}`;
    const tempPassword = generateReadablePassword(8);
    let createdUid = '';
    let createdNewAuthUser = false;

    try {
      if (existingUnclaimedUid) {
        const updatedRecord = await auth.updateUser(existingUnclaimedUid, {
          password: tempPassword,
          displayName: ownerName,
          emailVerified: true,
          disabled: false,
        });
        createdUid = updatedRecord.uid;
        await auth.revokeRefreshTokens(createdUid).catch(() => {});
      } else {
        const userRecord = await auth.createUser({
          email: ownerEmail,
          password: tempPassword,
          displayName: ownerName,
          emailVerified: true,
          disabled: false,
        });
        createdUid = userRecord.uid;
        createdNewAuthUser = true;
      }

      await auth.setCustomUserClaims(createdUid, {
        role: 'empresa',
        companyId,
      });

      const nowMs = Date.now();
      const batch = db.batch();
      batch.set(db.collection('companies').doc(companyId), {
        id: companyId,
        companyName,
        ruc,
        ownerUid: createdUid,
        ownerEmail,
        ownerName,
        ownerPhone: ownerWhatsapp,
        tarifaMensualPen,
        fechaVencimiento,
        subscriptionEndsAtMs,
        busesAlFijarTarifa: 0,
        picoBusesCiclo: 0,
        maxChoferesPorBus: 3,
        manualSuspended: false,
        suspensionReason: '',
        internalNote: '',
        mustChangePassword: true,
        lastActivatedAtMs: nowMs,
        memberEmails: [ownerEmail],
        createdByEmail: caller.email,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
      });

      batch.set(db.collection('access_grants').doc(createdUid), {
        id: createdUid,
        uid: createdUid,
        email: ownerEmail,
        displayName: ownerName,
        role: 'duena',
        active: true,
        status: 'ACTIVE',
        allowedBusIds: ['*'],
        companyId,
        companyOwnerEmail: ownerEmail,
        mustChangePassword: true,
        canScan: true,
        canViewControl: true,
        canExportGarita: true,
        canSendWhatsapp: true,
        canEditRoster: true,
        canManageBuses: true,
        ownerUid: createdUid,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
      });

      await batch.commit();

      await writeServerAuditLog(db, {
        quien: caller.email,
        actorUid: caller.uid,
        actorRole: 'creador',
        companyId,
        accion: 'EMPRESA_CREADA',
        objetivo: companyId,
        detalle: `Empresa ${companyName} creada. Tarifa S/ ${tarifaMensualPen}. Vencimiento ${fechaVencimiento}.`,
      });

      const appUrl = getPublicBaseUrl(req);
      const whatsappMessage = [
        `Hola ${ownerName}, tu acceso a KRONOS para *${companyName}* ya está activo.`,
        appUrl ? `Ingresa aquí: ${appUrl}` : '',
        `Correo: ${ownerEmail}`,
        `Contraseña temporal: ${tempPassword}`,
        `Por seguridad, al ingresar por primera vez el sistema te pedirá crear tu propia contraseña.`,
      ]
        .filter(Boolean)
        .join('\n');

      return res.json({
        ok: true,
        companyId,
        ownerUid: createdUid,
        ownerEmail,
        tempPassword,
        fechaVencimiento,
        tarifaMensualPen,
        whatsappPhone: ownerWhatsapp,
        whatsappMessage,
      });
    } catch (err: unknown) {
      if (createdNewAuthUser && createdUid) {
        await auth.deleteUser(createdUid).catch(() => {});
      }
      const message = err instanceof Error ? err.message : 'Error creando empresa.';
      return res.status(500).json({ok: false, error: message});
    }
  }
);

app.post(
  '/api/empresas/reset-password',
  rateLimitIpMiddleware(20, 60_000, 'empresas_reset_pw'),
  requireAuthedCaller({roles: ['creador']}),
  async (req: AuthedRequest, res) => {
    try {
      const caller = req.caller!;
      const companyId = String(req.body?.companyId || '').trim();
      if (!companyId) {
        return res.status(400).json({ok: false, error: 'Falta companyId.'});
      }

      const admin = req.firebaseAdmin || requireFirebaseAdmin(res);
      if (!admin) return;
      const {auth, db} = admin;
      const compRef = db.collection('companies').doc(companyId);
      const compSnap = await compRef.get();
      if (!compSnap.exists) {
        return res.status(404).json({ok: false, error: 'Empresa no encontrada.'});
      }
      const comp = compSnap.data() || {};
      let ownerUid = String(comp.ownerUid || '').trim();
      const ownerEmail = String(comp.ownerEmail || '').trim().toLowerCase();

      if (!ownerUid && ownerEmail) {
        const u = await auth.getUserByEmail(ownerEmail);
        ownerUid = u.uid;
      }
      if (!ownerUid) {
        return res.status(400).json({ok: false, error: 'La empresa no tiene ownerUid vinculado.'});
      }

      const targetUser = await auth.getUser(ownerUid);
      const targetRole = targetUser.customClaims?.role;
      if (targetRole === 'creador' || targetRole === 'chofer') {
        return res.status(403).json({
          ok: false,
          error: 'El Creador solo puede restablecer la contraseña del dueño de la empresa.',
        });
      }

      const tempPassword = generateReadablePassword(8);
      await auth.updateUser(ownerUid, {
        password: tempPassword,
        emailVerified: true,
        disabled: false,
      });
      await auth.revokeRefreshTokens(ownerUid);

      const nowMs = Date.now();
      const batch = db.batch();
      batch.set(compRef, {mustChangePassword: true, ownerUid, updatedAtMs: nowMs}, {merge: true});
      batch.set(
        db.collection('access_grants').doc(ownerUid),
        {mustChangePassword: true, updatedAtMs: nowMs},
        {merge: true}
      );
      await batch.commit();

      await writeServerAuditLog(db, {
        quien: caller.email,
        actorUid: caller.uid,
        actorRole: 'creador',
        companyId,
        accion: 'RESET_PASSWORD_DUENO',
        objetivo: companyId,
        detalle: `Se generó una nueva contraseña temporal para el dueño de ${comp.companyName || companyId}.`,
      });

      const appUrl = getPublicBaseUrl(req);
      const whatsappMessage = [
        `Hola ${comp.ownerName || 'Administrador'}, restablecimos tu acceso a KRONOS para *${comp.companyName || companyId}*.`,
        appUrl ? `Ingresa aquí: ${appUrl}` : '',
        `Correo: ${ownerEmail}`,
        `Nueva contraseña temporal: ${tempPassword}`,
        `Al entrar deberás elegir una contraseña nueva.`,
      ]
        .filter(Boolean)
        .join('\n');

      return res.json({
        ok: true,
        companyId,
        ownerEmail,
        tempPassword,
        whatsappPhone: comp.ownerPhone || '',
        whatsappMessage,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'No se pudo restablecer la contraseña.';
      return res.status(500).json({ok: false, error: message});
    }
  }
);

app.post(
  '/api/empresas/suspender',
  rateLimitIpMiddleware(20, 60_000, 'empresas_suspender'),
  requireAuthedCaller({roles: ['creador']}),
  async (req: AuthedRequest, res) => {
    try {
      const caller = req.caller!;
      const companyId = String(req.body?.companyId || '').trim();
      const reason = String(req.body?.reason || '').trim().slice(0, 240);
      if (!companyId) {
        return res.status(400).json({ok: false, error: 'Falta companyId.'});
      }

      const admin = req.firebaseAdmin || requireFirebaseAdmin(res);
      if (!admin) return;
      const {db} = admin;
      const compRef = db.collection('companies').doc(companyId);
      const compSnap = await compRef.get();
      if (!compSnap.exists) {
        return res.status(404).json({ok: false, error: 'Empresa no encontrada.'});
      }
      const comp = compSnap.data() || {};

      await compRef.set(
        {
          manualSuspended: true,
          suspensionReason: reason || 'Suspendida administrativamente',
          updatedAtMs: Date.now(),
        },
        {merge: true}
      );

      await writeServerAuditLog(db, {
        quien: caller.email,
        actorUid: caller.uid,
        actorRole: 'creador',
        companyId,
        accion: 'EMPRESA_SUSPENDIDA',
        objetivo: companyId,
        detalle: `Empresa ${comp.companyName || companyId} suspendida. Motivo: ${reason || 'Administrativo'}.`,
      });

      return res.json({ok: true, companyId, manualSuspended: true});
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error suspendiendo empresa.';
      return res.status(500).json({ok: false, error: message});
    }
  }
);

app.post(
  '/api/empresas/reactivar',
  rateLimitIpMiddleware(20, 60_000, 'empresas_reactivar'),
  requireAuthedCaller({roles: ['creador']}),
  async (req: AuthedRequest, res) => {
    try {
      const caller = req.caller!;
      const companyId = String(req.body?.companyId || '').trim();
      if (!companyId) {
        return res.status(400).json({ok: false, error: 'Falta companyId.'});
      }

      const admin = req.firebaseAdmin || requireFirebaseAdmin(res);
      if (!admin) return;
      const {db} = admin;
      const compRef = db.collection('companies').doc(companyId);
      const compSnap = await compRef.get();
      if (!compSnap.exists) {
        return res.status(404).json({ok: false, error: 'Empresa no encontrada.'});
      }
      const comp = compSnap.data() || {};

      await compRef.set(
        {
          manualSuspended: false,
          suspensionReason: '',
          updatedAtMs: Date.now(),
        },
        {merge: true}
      );

      await writeServerAuditLog(db, {
        quien: caller.email,
        actorUid: caller.uid,
        actorRole: 'creador',
        companyId,
        accion: 'EMPRESA_REACTIVADA',
        objetivo: companyId,
        detalle: `Empresa ${comp.companyName || companyId} reactivada.`,
      });

      return res.json({ok: true, companyId, manualSuspended: false});
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error reactivando empresa.';
      return res.status(500).json({ok: false, error: message});
    }
  }
);

app.post(
  '/api/auditoria/vista-creador',
  rateLimitIpMiddleware(40, 60_000, 'auditoria_vista'),
  requireAuthedCaller({roles: ['creador']}),
  async (req: AuthedRequest, res) => {
    try {
      const caller = req.caller!;
      const companyId = String(req.body?.companyId || '').trim();
      const moduleName = String(req.body?.moduleName || 'Panel solo lectura').trim().slice(0, 80);
      if (!companyId) {
        return res.status(400).json({ok: false, error: 'Falta companyId.'});
      }
      const admin = req.firebaseAdmin || requireFirebaseAdmin(res);
      if (!admin) return;
      const {db} = admin;
      const compSnap = await db.collection('companies').doc(companyId).get();
      if (!compSnap.exists) {
        return res.status(404).json({ok: false, error: 'Empresa no encontrada.'});
      }
      const comp = compSnap.data() || {};

      await writeServerAuditLog(db, {
        quien: caller.email,
        actorUid: caller.uid,
        actorRole: 'creador',
        companyId,
        accion: 'VISTA_CREADOR_SOLO_LECTURA',
        objetivo: companyId,
        detalle: `Soporte/revisión en solo lectura sobre ${comp.companyName || companyId} (${moduleName}).`,
      });

      return res.json({ok: true});
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error registrando auditoría de visita.';
      return res.status(500).json({ok: false, error: message});
    }
  }
);

app.post(
  '/api/empresas/completar-cambio-clave',
  rateLimitIpMiddleware(20, 60_000, 'completar_clave'),
  requireAuthedCaller({roles: ['empresa', 'creador']}),
  async (req: AuthedRequest, res) => {
    try {
      const caller = req.caller!;
      const admin = req.firebaseAdmin || requireFirebaseAdmin(res);
      if (!admin) return;
      const {db} = admin;
      const nowMs = Date.now();
      const batch = db.batch();

      const grantRef = db.collection('access_grants').doc(caller.uid);
      const grantSnap = await grantRef.get();
      if (grantSnap.exists) {
        batch.set(grantRef, {mustChangePassword: false, updatedAtMs: nowMs}, {merge: true});
      }

      if (caller.companyId) {
        const compRef = db.collection('companies').doc(caller.companyId);
        const compSnap = await compRef.get();
        if (compSnap.exists) {
          batch.set(compRef, {mustChangePassword: false, updatedAtMs: nowMs}, {merge: true});
        }
      }

      await batch.commit();

      await writeServerAuditLog(db, {
        quien: caller.email,
        actorUid: caller.uid,
        actorRole: caller.role || 'empresa',
        companyId: caller.companyId,
        accion: 'CAMBIO_CLAVE_DUENO',
        objetivo: caller.companyId || caller.uid,
        detalle: 'Contraseña inicial actualizada correctamente.',
      });

      return res.json({ok: true});
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error actualizando bandera de clave.';
      return res.status(500).json({ok: false, error: message});
    }
  }
);

// =========================================================================
// CUENTAS DE CHOFERES (EXCLUSIVO EMPRESA DUEÑA; CREADOR Y CHOFER RECIBEN 403)
// =========================================================================
const loadVerifiedChoferForCompany = async (
  auth: Auth,
  db: Firestore,
  choferUid: string,
  companyId: string
) => {
  const grantRef = db.collection('access_grants').doc(choferUid);
  const grantSnap = await grantRef.get();
  if (!grantSnap.exists) {
    throw Object.assign(new Error('Cuenta de chofer no encontrada.'), {status: 404});
  }
  const grant = grantSnap.data() || {};
  if (grant.companyId !== companyId) {
    throw Object.assign(new Error('No puedes administrar choferes de otra empresa.'), {status: 403});
  }
  if (grant.role !== 'chofer') {
    throw Object.assign(new Error('Solo se pueden gestionar cuentas con rol chofer aquí.'), {
      status: 403,
    });
  }
  const authUser = await auth.getUser(choferUid).catch(() => null);
  return {grantRef, grant, authUser};
};

const countActiveDriversForBus = async (
  db: Firestore,
  companyId: string,
  busId: string,
  excludeUid?: string
): Promise<number> => {
  const snap = await db
    .collection('access_grants')
    .where('companyId', '==', companyId)
    .where('role', '==', 'chofer')
    .where('active', '==', true)
    .get();
  let count = 0;
  for (const d of snap.docs) {
    if (excludeUid && d.id === excludeUid) continue;
    const data = d.data() || {};
    const buses: string[] = Array.isArray(data.allowedBusIds) ? data.allowedBusIds : [];
    if (buses.includes(busId)) count += 1;
  }
  return count;
};

app.post(
  '/api/choferes/crear',
  rateLimitIpMiddleware(30, 60_000, 'choferes_crear'),
  requireAuthedCaller({roles: ['empresa'], requireActiveCompany: true}),
  async (req: AuthedRequest, res) => {
    const caller = req.caller!;
    const companyId = caller.companyId!;
    const busId = String(req.body?.busId || '').trim();
    const displayName = String(req.body?.nombre || '').trim().slice(0, 60);
    const customPassword = typeof req.body?.customPassword === 'string' ? req.body.customPassword.trim() : '';

    if (!busId) {
      return res.status(400).json({ok: false, error: 'Selecciona el bus asignado al chofer.'});
    }
    if (!displayName || displayName.length < 2) {
      return res.status(400).json({ok: false, error: 'Ingresa el nombre o alias del chofer.'});
    }
    if (customPassword && customPassword.length < 8) {
      return res.status(400).json({
        ok: false,
        error: 'La contraseña personalizada debe tener al menos 8 caracteres.',
      });
    }

    const admin = req.firebaseAdmin || requireFirebaseAdmin(res);
    if (!admin) return;
    const {auth, db} = admin;

    try {
      const [compSnap, busSnap] = await Promise.all([
        db.collection('companies').doc(companyId).get(),
        db.collection('buses').doc(busId).get(),
      ]);
      if (!compSnap.exists) {
        return res.status(404).json({ok: false, error: 'Empresa no encontrada.'});
      }
      if (!busSnap.exists) {
        return res.status(404).json({ok: false, error: 'El bus seleccionado no existe.'});
      }
      const comp = compSnap.data() || {};
      const bus = busSnap.data() || {};
      if (bus.companyId !== companyId) {
        return res.status(403).json({ok: false, error: 'El bus pertenece a otra empresa.'});
      }
      if (bus.archived === true) {
        return res.status(400).json({ok: false, error: 'No puedes asignar choferes a un bus archivado.'});
      }

      const rawCap = Number(comp.maxChoferesPorBus ?? 3);
      const maxPerBus = Math.min(5, Math.max(1, Number.isFinite(rawCap) ? Math.floor(rawCap) : 3));
      const activeCount = await countActiveDriversForBus(db, companyId, busId);
      if (activeCount >= maxPerBus) {
        return res.status(409).json({
          ok: false,
          code: 'BUS_DRIVER_CAP_REACHED',
          error: `Este bus ya alcanzó el límite de ${maxPerBus} chofer(es) activos.`,
        });
      }

      const companySlug = slugifyPart(String(comp.companyName || 'empresa'), 12);
      const firstWord = displayName.split(/\s+/)[0] || 'chofer';
      const nombreSlug = slugifyPart(firstWord, 12);
      const existingGrantsSnap = await db
        .collection('access_grants')
        .where('companyId', '==', companyId)
        .get();
      const usedUsernames = new Set(
        existingGrantsSnap.docs
          .map((d) => String(d.data()?.username || '').toLowerCase())
          .filter(Boolean)
      );

      let username = '';
      let internalEmail = '';
      for (let n = 1; n <= 999; n += 1) {
        const candidate = `${companySlug}-${nombreSlug}${n}`;
        if (usedUsernames.has(candidate)) continue;
        const candidateEmail = `${candidate}@${CHOFER_EMAIL_DOMAIN}`;
        try {
          await auth.getUserByEmail(candidateEmail);
          // Ya existe en Auth, probar siguiente n
        } catch (err: unknown) {
          if ((err as {code?: string}).code === 'auth/user-not-found') {
            username = candidate;
            internalEmail = candidateEmail;
            break;
          }
          throw err;
        }
      }

      if (!username || !internalEmail) {
        return res.status(409).json({
          ok: false,
          error: 'No se pudo generar un usuario único para este chofer.',
        });
      }

      const password = customPassword || generateReadablePassword(8);
      let choferUid = '';

      try {
        const userRecord = await auth.createUser({
          email: internalEmail,
          password,
          displayName,
          emailVerified: false,
          disabled: false,
        });
        choferUid = userRecord.uid;

        await auth.setCustomUserClaims(choferUid, {
          role: 'chofer',
          companyId,
        });

        const nowMs = Date.now();
        const batch = db.batch();
        batch.set(db.collection('access_grants').doc(choferUid), {
          id: choferUid,
          uid: choferUid,
          username,
          email: internalEmail,
          displayName,
          role: 'chofer',
          active: true,
          status: 'ACTIVE',
          allowedBusIds: [busId],
          companyId,
          companyOwnerEmail: comp.ownerEmail || caller.email,
          mustChangePassword: false,
          canScan: true,
          canViewControl: true,
          canExportGarita: true,
          canSendWhatsapp: false,
          canEditRoster: false,
          canManageBuses: false,
          ownerUid: caller.uid,
          createdAtMs: nowMs,
          updatedAtMs: nowMs,
        });

        batch.set(
          db.collection('buses').doc(busId),
          {allowedEmails: FieldValue.arrayUnion(internalEmail), updatedAtMs: nowMs},
          {merge: true}
        );

        batch.set(
          db.collection('companies').doc(companyId),
          {memberEmails: FieldValue.arrayUnion(internalEmail), updatedAtMs: nowMs},
          {merge: true}
        );

        await batch.commit();

        await writeServerAuditLog(db, {
          quien: caller.email,
          actorUid: caller.uid,
          actorRole: 'empresa',
          companyId,
          accion: 'CHOFER_CREADO',
          objetivo: busId,
          detalle: `Usuario ${username} creado para unidad ${bus.plate || busId}.`,
        });

        return res.json({
          ok: true,
          uid: choferUid,
          username,
          email: internalEmail,
          tempPassword: password,
          busId,
          plate: bus.plate || '',
        });
      } catch (innerErr: unknown) {
        if (choferUid) {
          await auth.deleteUser(choferUid).catch(() => {});
        }
        throw innerErr;
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error creando cuenta de chofer.';
      return res.status(500).json({ok: false, error: message});
    }
  }
);

app.post(
  '/api/choferes/reset-password',
  rateLimitIpMiddleware(30, 60_000, 'choferes_reset_pw'),
  requireAuthedCaller({roles: ['empresa'], requireActiveCompany: true}),
  async (req: AuthedRequest, res) => {
    try {
      const caller = req.caller!;
      const choferUid = String(req.body?.choferUid || '').trim();
      if (!choferUid) return res.status(400).json({ok: false, error: 'Falta choferUid.'});

      const admin = req.firebaseAdmin || requireFirebaseAdmin(res);
      if (!admin) return;
      const {auth, db} = admin;
      const {grantRef, grant} = await loadVerifiedChoferForCompany(auth, db, choferUid, caller.companyId!);
      const tempPassword = generateReadablePassword(8);

      await auth.updateUser(choferUid, {password: tempPassword});
      await auth.revokeRefreshTokens(choferUid);
      await grantRef.set({updatedAtMs: Date.now()}, {merge: true});

      await writeServerAuditLog(db, {
        quien: caller.email,
        actorUid: caller.uid,
        actorRole: 'empresa',
        companyId: caller.companyId,
        accion: 'CHOFER_RESET_PASSWORD',
        objetivo: choferUid,
        detalle: `Contraseña restablecida para usuario ${grant.username || grant.email}.`,
      });

      return res.json({
        ok: true,
        choferUid,
        username: grant.username || '',
        tempPassword,
      });
    } catch (err: unknown) {
      const e = err as {status?: number; message?: string};
      return res.status(e.status || 500).json({
        ok: false,
        error: e.message || 'No se pudo restablecer la contraseña del chofer.',
      });
    }
  }
);

app.post(
  '/api/choferes/cambiar-password',
  rateLimitIpMiddleware(30, 60_000, 'choferes_change_pw'),
  requireAuthedCaller({roles: ['empresa'], requireActiveCompany: true}),
  async (req: AuthedRequest, res) => {
    try {
      const caller = req.caller!;
      const choferUid = String(req.body?.choferUid || '').trim();
      const newPassword = String(req.body?.newPassword || '').trim();
      if (!choferUid) return res.status(400).json({ok: false, error: 'Falta choferUid.'});
      if (newPassword.length < 8) {
        return res.status(400).json({
          ok: false,
          error: 'La nueva contraseña debe tener al menos 8 caracteres.',
        });
      }

      const admin = req.firebaseAdmin || requireFirebaseAdmin(res);
      if (!admin) return;
      const {auth, db} = admin;
      const {grantRef, grant} = await loadVerifiedChoferForCompany(auth, db, choferUid, caller.companyId!);

      await auth.updateUser(choferUid, {password: newPassword});
      await auth.revokeRefreshTokens(choferUid);
      await grantRef.set({updatedAtMs: Date.now()}, {merge: true});

      await writeServerAuditLog(db, {
        quien: caller.email,
        actorUid: caller.uid,
        actorRole: 'empresa',
        companyId: caller.companyId,
        accion: 'CHOFER_CAMBIO_PASSWORD',
        objetivo: choferUid,
        detalle: `Contraseña cambiada manualmente para usuario ${grant.username || grant.email}.`,
      });

      return res.json({ok: true, choferUid});
    } catch (err: unknown) {
      const e = err as {status?: number; message?: string};
      return res.status(e.status || 500).json({
        ok: false,
        error: e.message || 'No se pudo cambiar la contraseña del chofer.',
      });
    }
  }
);

app.post(
  '/api/choferes/desactivar',
  rateLimitIpMiddleware(30, 60_000, 'choferes_desactivar'),
  requireAuthedCaller({roles: ['empresa'], requireActiveCompany: true}),
  async (req: AuthedRequest, res) => {
    try {
      const caller = req.caller!;
      const choferUid = String(req.body?.choferUid || '').trim();
      if (!choferUid) return res.status(400).json({ok: false, error: 'Falta choferUid.'});

      const admin = req.firebaseAdmin || requireFirebaseAdmin(res);
      if (!admin) return;
      const {auth, db} = admin;
      const {grantRef, grant} = await loadVerifiedChoferForCompany(auth, db, choferUid, caller.companyId!);

      await auth.updateUser(choferUid, {disabled: true});
      await auth.revokeRefreshTokens(choferUid);
      await grantRef.set(
        {active: false, status: 'DISABLED', updatedAtMs: Date.now()},
        {merge: true}
      );

      await writeServerAuditLog(db, {
        quien: caller.email,
        actorUid: caller.uid,
        actorRole: 'empresa',
        companyId: caller.companyId,
        accion: 'CHOFER_DESACTIVADO',
        objetivo: choferUid,
        detalle: `Usuario ${grant.username || grant.email} desactivado temporalmente.`,
      });

      return res.json({ok: true, choferUid, status: 'DISABLED'});
    } catch (err: unknown) {
      const e = err as {status?: number; message?: string};
      return res.status(e.status || 500).json({
        ok: false,
        error: e.message || 'No se pudo desactivar al chofer.',
      });
    }
  }
);

app.post(
  '/api/choferes/reactivar',
  rateLimitIpMiddleware(30, 60_000, 'choferes_reactivar'),
  requireAuthedCaller({roles: ['empresa'], requireActiveCompany: true}),
  async (req: AuthedRequest, res) => {
    try {
      const caller = req.caller!;
      const companyId = caller.companyId!;
      const choferUid = String(req.body?.choferUid || '').trim();
      if (!choferUid) return res.status(400).json({ok: false, error: 'Falta choferUid.'});

      const admin = req.firebaseAdmin || requireFirebaseAdmin(res);
      if (!admin) return;
      const {auth, db} = admin;
      const {grantRef, grant} = await loadVerifiedChoferForCompany(auth, db, choferUid, companyId);

      const compSnap = await db.collection('companies').doc(companyId).get();
      const rawCap = Number(compSnap.data()?.maxChoferesPorBus ?? 3);
      const maxPerBus = Math.min(5, Math.max(1, Number.isFinite(rawCap) ? Math.floor(rawCap) : 3));
      const busIds: string[] = Array.isArray(grant.allowedBusIds) ? grant.allowedBusIds : [];
      if (busIds.length > 0 && busIds[0] !== '*') {
        const currentCount = await countActiveDriversForBus(db, companyId, busIds[0], choferUid);
        if (currentCount >= maxPerBus) {
          return res.status(409).json({
            ok: false,
            code: 'BUS_DRIVER_CAP_REACHED',
            error: `El bus asignado ya tiene ${maxPerBus} chofer(es) activos.`,
          });
        }
      }

      await auth.updateUser(choferUid, {disabled: false});
      await grantRef.set(
        {active: true, status: 'ACTIVE', archivedAtMs: FieldValue.delete(), updatedAtMs: Date.now()},
        {merge: true}
      );

      if (busIds.length > 0 && busIds[0] !== '*' && grant.email) {
        await db
          .collection('buses')
          .doc(busIds[0])
          .set({allowedEmails: FieldValue.arrayUnion(grant.email)}, {merge: true})
          .catch(() => {});
      }

      await writeServerAuditLog(db, {
        quien: caller.email,
        actorUid: caller.uid,
        actorRole: 'empresa',
        companyId,
        accion: 'CHOFER_REACTIVADO',
        objetivo: choferUid,
        detalle: `Usuario ${grant.username || grant.email} reactivado.`,
      });

      return res.json({ok: true, choferUid, status: 'ACTIVE'});
    } catch (err: unknown) {
      const e = err as {status?: number; message?: string};
      return res.status(e.status || 500).json({
        ok: false,
        error: e.message || 'No se pudo reactivar al chofer.',
      });
    }
  }
);

app.post(
  '/api/choferes/dar-de-baja',
  rateLimitIpMiddleware(30, 60_000, 'choferes_baja'),
  requireAuthedCaller({roles: ['empresa'], requireActiveCompany: true}),
  async (req: AuthedRequest, res) => {
    try {
      const caller = req.caller!;
      const companyId = caller.companyId!;
      const choferUid = String(req.body?.choferUid || '').trim();
      if (!choferUid) return res.status(400).json({ok: false, error: 'Falta choferUid.'});

      const admin = req.firebaseAdmin || requireFirebaseAdmin(res);
      if (!admin) return;
      const {auth, db} = admin;
      const {grantRef, grant} = await loadVerifiedChoferForCompany(auth, db, choferUid, companyId);

      await auth.updateUser(choferUid, {disabled: true});
      await auth.revokeRefreshTokens(choferUid);
      const nowMs = Date.now();
      await grantRef.set(
        {active: false, status: 'BAJA', archivedAtMs: nowMs, updatedAtMs: nowMs},
        {merge: true}
      );

      const email = String(grant.email || '').toLowerCase();
      if (email) {
        const busesSnap = await db.collection('buses').where('companyId', '==', companyId).get();
        const batch = db.batch();
        for (const b of busesSnap.docs) {
          batch.set(b.ref, {allowedEmails: FieldValue.arrayRemove(email)}, {merge: true});
        }
        batch.set(
          db.collection('companies').doc(companyId),
          {memberEmails: FieldValue.arrayRemove(email), updatedAtMs: nowMs},
          {merge: true}
        );
        await batch.commit();
      }

      await writeServerAuditLog(db, {
        quien: caller.email,
        actorUid: caller.uid,
        actorRole: 'empresa',
        companyId,
        accion: 'CHOFER_BAJA',
        objetivo: choferUid,
        detalle: `Usuario ${grant.username || grant.email} dado de baja (histórico conservado).`,
      });

      return res.json({ok: true, choferUid, status: 'BAJA'});
    } catch (err: unknown) {
      const e = err as {status?: number; message?: string};
      return res.status(e.status || 500).json({
        ok: false,
        error: e.message || 'No se pudo dar de baja al chofer.',
      });
    }
  }
);

app.post(
  '/api/choferes/reasignar-bus',
  rateLimitIpMiddleware(30, 60_000, 'choferes_reasignar'),
  requireAuthedCaller({roles: ['empresa'], requireActiveCompany: true}),
  async (req: AuthedRequest, res) => {
    try {
      const caller = req.caller!;
      const companyId = caller.companyId!;
      const choferUid = String(req.body?.choferUid || '').trim();
      const newBusId = String(req.body?.newBusId || '').trim();
      if (!choferUid || !newBusId) {
        return res.status(400).json({ok: false, error: 'Faltan choferUid y newBusId.'});
      }

      const admin = req.firebaseAdmin || requireFirebaseAdmin(res);
      if (!admin) return;
      const {auth, db} = admin;
      const {grantRef, grant} = await loadVerifiedChoferForCompany(auth, db, choferUid, companyId);

      const [compSnap, newBusSnap] = await Promise.all([
        db.collection('companies').doc(companyId).get(),
        db.collection('buses').doc(newBusId).get(),
      ]);
      if (!newBusSnap.exists) {
        return res.status(404).json({ok: false, error: 'Bus destino no encontrado.'});
      }
      const newBus = newBusSnap.data() || {};
      if (newBus.companyId !== companyId) {
        return res.status(403).json({ok: false, error: 'El bus destino pertenece a otra empresa.'});
      }
      if (newBus.archived === true) {
        return res.status(400).json({ok: false, error: 'El bus destino está archivado.'});
      }

      if (grant.active === true) {
        const rawCap = Number(compSnap.data()?.maxChoferesPorBus ?? 3);
        const maxPerBus = Math.min(5, Math.max(1, Number.isFinite(rawCap) ? Math.floor(rawCap) : 3));
        const activeCount = await countActiveDriversForBus(db, companyId, newBusId, choferUid);
        if (activeCount >= maxPerBus) {
          return res.status(409).json({
            ok: false,
            code: 'BUS_DRIVER_CAP_REACHED',
            error: `El bus destino ya tiene ${maxPerBus} chofer(es) activos.`,
          });
        }
      }

      const prevBusIds: string[] = Array.isArray(grant.allowedBusIds) ? grant.allowedBusIds : [];
      const email = String(grant.email || '').toLowerCase();
      const nowMs = Date.now();
      const batch = db.batch();

      for (const oldBusId of prevBusIds) {
        if (oldBusId && oldBusId !== '*' && oldBusId !== newBusId && email) {
          batch.set(
            db.collection('buses').doc(oldBusId),
            {allowedEmails: FieldValue.arrayRemove(email), updatedAtMs: nowMs},
            {merge: true}
          );
        }
      }
      if (email) {
        batch.set(
          db.collection('buses').doc(newBusId),
          {allowedEmails: FieldValue.arrayUnion(email), updatedAtMs: nowMs},
          {merge: true}
        );
      }
      batch.set(
        grantRef,
        {allowedBusIds: [newBusId], updatedAtMs: nowMs},
        {merge: true}
      );
      await batch.commit();

      await writeServerAuditLog(db, {
        quien: caller.email,
        actorUid: caller.uid,
        actorRole: 'empresa',
        companyId,
        accion: 'CHOFER_REASIGNADO',
        objetivo: newBusId,
        detalle: `Usuario ${grant.username || grant.email} reasignado a unidad ${newBus.plate || newBusId}.`,
      });

      return res.json({ok: true, choferUid, busId: newBusId});
    } catch (err: unknown) {
      const e = err as {status?: number; message?: string};
      return res.status(e.status || 500).json({
        ok: false,
        error: e.message || 'No se pudo reasignar el bus del chofer.',
      });
    }
  }
);

app.post(
  '/api/choferes/eliminar',
  rateLimitIpMiddleware(30, 60_000, 'choferes_eliminar'),
  requireAuthedCaller({roles: ['empresa'], requireActiveCompany: true}),
  async (req: AuthedRequest, res) => {
    try {
      const caller = req.caller!;
      const companyId = caller.companyId!;
      const choferUid = String(req.body?.choferUid || '').trim();
      if (!choferUid) return res.status(400).json({ok: false, error: 'Falta choferUid.'});

      const admin = req.firebaseAdmin || requireFirebaseAdmin(res);
      if (!admin) return;
      const {auth, db} = admin;
      const {grantRef, grant} = await loadVerifiedChoferForCompany(auth, db, choferUid, companyId);

      const email = String(grant.email || '').toLowerCase();
      if (email) {
        const busesSnap = await db.collection('buses').where('companyId', '==', companyId).get();
        const batch = db.batch();
        for (const b of busesSnap.docs) {
          batch.set(b.ref, {allowedEmails: FieldValue.arrayRemove(email)}, {merge: true});
        }
        batch.set(
          db.collection('companies').doc(companyId),
          {memberEmails: FieldValue.arrayRemove(email), updatedAtMs: Date.now()},
          {merge: true}
        );
        await batch.commit();
      }

      await grantRef.delete();
      await auth.deleteUser(choferUid).catch((err: unknown) => {
        if ((err as {code?: string}).code !== 'auth/user-not-found') throw err;
      });

      await writeServerAuditLog(db, {
        quien: caller.email,
        actorUid: caller.uid,
        actorRole: 'empresa',
        companyId,
        accion: 'CHOFER_ELIMINADO',
        objetivo: choferUid,
        detalle: `Cuenta ${grant.username || grant.email} eliminada permanentemente.`,
      });

      return res.json({ok: true, choferUid});
    } catch (err: unknown) {
      const e = err as {status?: number; message?: string};
      return res.status(e.status || 500).json({
        ok: false,
        error: e.message || 'No se pudo eliminar la cuenta del chofer.',
      });
    }
  }
);

// =========================================================================
// BUSES: ARCHIVADO (28 DÍAS), RESTAURACIÓN Y PURGA DEFINITIVA
// =========================================================================
const isValidBusDocId = (id: string) => /^[a-zA-Z0-9_-]{1,128}$/.test(id);

app.post(
  '/api/buses/archivar',
  rateLimitIpMiddleware(30, 60_000, 'buses_archivar'),
  requireAuthedCaller({roles: ['empresa'], requireActiveCompany: true}),
  async (req: AuthedRequest, res) => {
    try {
      const caller = req.caller!;
      const companyId = caller.companyId!;
      const busId = String(req.body?.busId || '').trim();
      if (!isValidBusDocId(busId)) {
        return res.status(400).json({ok: false, error: 'busId inválido.'});
      }

      const admin = req.firebaseAdmin || requireFirebaseAdmin(res);
      if (!admin) return;
      const result = await archiveBusWithDrivers(
        {auth: admin.auth, db: admin.db},
        {
          companyId,
          busId,
          actorUid: caller.uid,
          actorEmail: caller.email,
        }
      );
      return res.json(result);
    } catch (err: unknown) {
      const e = err as {status?: number; code?: string; message?: string};
      return res.status(e.status || 500).json({
        ok: false,
        code: e.code,
        error: e.message || 'No se pudo archivar el bus.',
      });
    }
  }
);

app.post(
  '/api/buses/restaurar',
  rateLimitIpMiddleware(30, 60_000, 'buses_restaurar'),
  requireAuthedCaller({roles: ['empresa'], requireActiveCompany: true}),
  async (req: AuthedRequest, res) => {
    try {
      const caller = req.caller!;
      const companyId = caller.companyId!;
      const busId = String(req.body?.busId || '').trim();
      if (!isValidBusDocId(busId)) {
        return res.status(400).json({ok: false, error: 'busId inválido.'});
      }

      const admin = req.firebaseAdmin || requireFirebaseAdmin(res);
      if (!admin) return;
      const result = await restoreBusAndUpdatePeak(
        {db: admin.db},
        {
          companyId,
          busId,
          actorUid: caller.uid,
          actorEmail: caller.email,
        }
      );
      return res.json(result);
    } catch (err: unknown) {
      const e = err as {status?: number; code?: string; message?: string};
      return res.status(e.status || 500).json({
        ok: false,
        code: e.code,
        error: e.message || 'No se pudo restaurar el bus.',
      });
    }
  }
);

app.post(
  '/api/buses/eliminar-definitivo',
  rateLimitIpMiddleware(20, 60_000, 'buses_eliminar_definitivo'),
  requireAuthedCaller({roles: ['empresa'], requireActiveCompany: true}),
  async (req: AuthedRequest, res) => {
    try {
      const caller = req.caller!;
      const companyId = caller.companyId!;
      const busId = String(req.body?.busId || '').trim();
      if (!isValidBusDocId(busId)) {
        return res.status(400).json({ok: false, error: 'busId inválido.'});
      }

      const admin = req.firebaseAdmin || requireFirebaseAdmin(res);
      if (!admin) return;
      const result = await purgeSingleBusWithData(
        {auth: admin.auth, db: admin.db},
        {
          companyId,
          busId,
          actorUid: caller.uid,
          actorEmail: caller.email,
          actorRole: 'empresa',
          requireArchived: true,
        }
      );
      return res.json({ok: true, ...result});
    } catch (err: unknown) {
      const e = err as {status?: number; code?: string; message?: string};
      return res.status(e.status || 500).json({
        ok: false,
        code: e.code,
        error: e.message || 'No se pudo eliminar definitivamente el bus.',
      });
    }
  }
);

app.get(
  '/api/system/purge-status',
  rateLimitIpMiddleware(30, 60_000, 'system_purge_status'),
  requireAuthedCaller({roles: ['creador']}),
  async (req: AuthedRequest, res) => {
    try {
      const admin = req.firebaseAdmin || requireFirebaseAdmin(res);
      if (!admin) return;
      const status = await getBusPurgeStatus({db: admin.db});
      return res.json({ok: true, ...status});
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'No se pudo leer el estado de purga.';
      return res.status(500).json({ok: false, error: message});
    }
  }
);

app.post(
  '/api/system/purge-now',
  rateLimitIpMiddleware(10, 60_000, 'system_purge_now'),
  requireAuthedCaller({roles: ['creador']}),
  async (req: AuthedRequest, res) => {
    try {
      const caller = req.caller!;
      const admin = req.firebaseAdmin || requireFirebaseAdmin(res);
      if (!admin) return;
      const summary = await runBusPurgeTask(
        {auth: admin.auth, db: admin.db},
        {
          mode: 'manual',
          actor: {uid: caller.uid, email: caller.email, role: 'creador'},
        }
      );
      return res.json({ok: true, ...summary});
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'No se pudo ejecutar la purga.';
      return res.status(500).json({ok: false, error: message});
    }
  }
);

// =========================================================================
// APISPERU PROXY + CACHE + TELEMETRÍA (AUTH VERIFICADO + RATE LIMITER)
// =========================================================================
app.get(
  '/api/apisperu/quota',
  rateLimitIpMiddleware(60, 60_000, 'apisperu_quota'),
  requireAuthedCaller({requireActiveCompany: true}),
  async (req: AuthedRequest, res) => {
    const caller = req.caller!;
    const quotaKey = caller.companyId || caller.uid;
    const syncedLimit = await getSyncedMonthLimit(req.firebaseAdmin?.db);
    return res.json(buildQuotaResponse(quotaKey, caller.role === 'creador', syncedLimit));
  }
);

app.get(
  '/api/apisperu/admin/telemetry',
  rateLimitIpMiddleware(30, 60_000, 'apisperu_telemetry'),
  requireAuthedCaller({roles: ['creador']}),
  async (req: AuthedRequest, res) => {
    await getSyncedMonthLimit(req.firebaseAdmin?.db);
    const t = readTelemetry();
    const shared = readSharedCache();
    const {date} = getLimaNow();
    const todayUsed = t.dailyCounts[date] || 0;

    let weekUsed = 0;
    const nowDate = new Date(`${date}T00:00:00Z`).getTime();
    for (const [dayStr, cnt] of Object.entries(t.dailyCounts)) {
      const dayMs = Date.parse(`${dayStr}T00:00:00Z`);
      if (Number.isFinite(dayMs) && nowDate - dayMs >= 0 && nowDate - dayMs <= 6 * 86400000) {
        weekUsed += cnt;
      }
    }

    const {percentUsed, warning80, alertLevel} = computeApisPeruAlert(t.monthUsed, t.monthLimit);

    return res.json({
      configured: Boolean(getApisPeruToken()),
      monthKey: t.monthKey,
      monthUsed: t.monthUsed,
      monthLimit: t.monthLimit,
      percentUsed,
      warning80,
      alertLevel,
      todayUsed,
      weekUsed,
      totalRealQueries: t.totalRealQueries,
      cacheHitsSaved: t.cacheHitsSaved,
      cachedDniCount: Object.keys(shared.dnis).length,
      cachedRucCount: Object.keys(shared.rucs).length,
      perMinuteCompanyLimit: PER_MINUTE_COMPANY_LIMIT,
      dailyCompanyLimit: DAILY_COMPANY_SAFE_CAP,
      lastResetAt: t.lastResetAt,
      updatedAt: t.updatedAt,
      recentRealLookups: t.recentRealLookups,
    });
  }
);

app.post(
  '/api/apisperu/admin/update-settings',
  rateLimitIpMiddleware(15, 60_000, 'apisperu_settings'),
  requireAuthedCaller({roles: ['creador']}),
  async (req: AuthedRequest, res) => {
    const t = readTelemetry();
    const rawLimit = Number(req.body?.monthLimit);
    if (Number.isFinite(rawLimit) && rawLimit >= 100 && rawLimit <= 1000000) {
      t.monthLimit = Math.floor(rawLimit);
      syncedLimitCache = {value: t.monthLimit, fetchedAtMs: Date.now()};
      await saveGlobalMonthlyLimitToFirestore(
        req.firebaseAdmin?.db,
        t.monthLimit,
        req.caller?.email || ''
      );
    }
    if (req.body?.resetMonthCounter === true) {
      t.monthUsed = 0;
      t.lastResetAt = getLimaNow().isoLima;
    }
    writeTelemetry(t);
    return res.json({ok: true, monthLimit: t.monthLimit, monthUsed: t.monthUsed});
  }
);

const handleSharedDniLookup = async (req: AuthedRequest, res: express.Response) => {
  const caller = req.caller!;
  const rawNumero = String(req.params.numero ?? req.params.dni ?? '').trim();
  if (!/^\d{8}$/.test(rawNumero)) {
    return res.status(400).json({success: false, message: 'DNI inválido. Debe tener 8 dígitos.'});
  }
  const cleanDni = rawNumero;
  const quotaKey = caller.companyId || caller.uid;
  const syncedLimit = await getSyncedMonthLimit(req.firebaseAdmin?.db);

  const shared = readSharedCache();
  const cached = shared.dnis[cleanDni];
  if (cached && cached.fullName) {
    cached.hitsCount = (cached.hitsCount || 1) + 1;
    shared.dnis[cleanDni] = cached;
    writeSharedCache(shared);
    recordCacheHitSaved();
    return res.json({
      success: true,
      source: 'shared_cache',
      dni: cached.dni,
      nombres: cached.nombres,
      apellidoPaterno: cached.apellidoPaterno,
      apellidoMaterno: cached.apellidoMaterno,
      fullName: cached.fullName,
      codVerifica: cached.codVerifica || '',
      quota: buildQuotaResponse(quotaKey, caller.role === 'creador', syncedLimit),
    });
  }

  const token = getApisPeruToken();
  if (!token) {
    return res.status(503).json({
      success: false,
      needsToken: true,
      code: 'APISPERU_NOT_CONFIGURED',
      message: 'APISPERU_TOKEN no configurado en el servidor.',
    });
  }

  if (!checkCompanyRateLimit(quotaKey)) {
    return res.status(429).json({
      success: false,
      message: `Límite por minuto excedido (${PER_MINUTE_COMPANY_LIMIT}/min). Espera unos segundos.`,
    });
  }

  const quota = buildQuotaResponse(quotaKey, caller.role === 'creador', syncedLimit);
  if (quota.globalBlocked) {
    return res.status(429).json({
      success: false,
      message: 'Se alcanzó el límite mensual global de consultas DNI/RUC.',
      quota,
    });
  }
  if (quota.userBlocked) {
    return res.status(429).json({
      success: false,
      message: 'Se alcanzó el límite diario de protección para tu empresa.',
      quota,
    });
  }

  try {
    const upstream = await fetch(
      `https://dniruc.apisperu.com/api/v1/dni/${cleanDni}?token=${encodeURIComponent(token)}`,
      {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'KRONOS-Fleet/1.0',
        },
        signal: AbortSignal.timeout(10000),
      }
    );
    const rawJson = (await upstream.json().catch(() => ({}))) as Record<string, unknown>;
    const payload =
      rawJson && typeof rawJson.data === 'object' && rawJson.data !== null
        ? (rawJson.data as Record<string, unknown>)
        : rawJson;

    const nombres = String(payload?.nombres || '').trim();
    const apellidoPaterno = String(
      payload?.apellidoPaterno || payload?.apellido_paterno || ''
    ).trim();
    const apellidoMaterno = String(
      payload?.apellidoMaterno || payload?.apellido_materno || ''
    ).trim();
    const combinedParts = [apellidoPaterno, apellidoMaterno, nombres]
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    const fullName =
      combinedParts ||
      String(payload?.nombreCompleto || payload?.nombre_completo || payload?.fullName || '')
        .replace(/\s+/g, ' ')
        .trim();

    if (upstream.status === 401 || upstream.status === 403) {
      return res.status(502).json({
        success: false,
        needsToken: true,
        code: 'APISPERU_TOKEN_ERROR',
        message:
          String(rawJson?.message || '') ||
          'Token de APIsPERU inválido o sin saldo. Revisa APISPERU_TOKEN en el servidor.',
        quota: buildQuotaResponse(quotaKey, caller.role === 'creador', syncedLimit),
      });
    }

    if (!upstream.ok || !fullName) {
      const upstreamMsg = String(rawJson?.message || '');
      const isTokenErr = /token|unauthenticated|unauthorized|invalid/i.test(upstreamMsg);
      return res.status(isTokenErr ? 502 : upstream.ok ? 404 : 502).json({
        success: false,
        ...(isTokenErr ? {needsToken: true} : {}),
        code: isTokenErr
          ? 'APISPERU_TOKEN_ERROR'
          : upstream.ok
          ? 'DNI_NOT_FOUND'
          : 'APISPERU_UPSTREAM_ERROR',
        message:
          upstreamMsg ||
          (isTokenErr
            ? 'Token de APIsPERU inválido o sin saldo. Revisa APISPERU_TOKEN en el servidor.'
            : 'DNI no encontrado en RENIEC.'),
        quota: buildQuotaResponse(quotaKey, caller.role === 'creador', syncedLimit),
      });
    }

    const {date, monthKey} = getLimaNow();
    const item: SharedDniCacheItem = {
      dni: cleanDni,
      nombres,
      apellidoPaterno,
      apellidoMaterno,
      fullName,
      codVerifica: payload?.codVerifica ? String(payload.codVerifica) : undefined,
      cachedAt: date,
      updatedAtMs: Date.now(),
      hitsCount: 1,
    };
    const nextShared = readSharedCache();
    nextShared.dnis[cleanDni] = item;
    writeSharedCache(nextShared);

    recordRealLookup(
      {
        type: 'DNI',
        value: cleanDni,
        resultName: fullName,
        userEmail: caller.email,
        httpStatus: upstream.status,
      },
      quotaKey
    );

    if (caller.companyId) {
      await recordCompanyMonthUsageInFirestore(req.firebaseAdmin?.db, {
        companyId: caller.companyId,
        monthKey,
        dateYmd: date,
        queryType: 'DNI',
      });
    }

    return res.json({
      success: true,
      source: 'apisperu',
      ...item,
      quota: buildQuotaResponse(quotaKey, caller.role === 'creador', syncedLimit),
    });
  } catch {
    return res.status(502).json({
      success: false,
      code: 'APISPERU_NETWORK_ERROR',
      message: 'No se pudo conectar con APIsPERU.',
    });
  }
};

app.get(
  '/api/dni/:numero',
  rateLimitIpMiddleware(90, 60_000, 'apisperu_dni_v2'),
  requireAuthedCaller({requireActiveCompany: true}),
  handleSharedDniLookup
);

app.get(
  '/api/apisperu/dni/:dni',
  rateLimitIpMiddleware(90, 60_000, 'apisperu_dni'),
  requireAuthedCaller({requireActiveCompany: true}),
  handleSharedDniLookup
);

app.get(
  '/api/apisperu/ruc/:ruc',
  rateLimitIpMiddleware(60, 60_000, 'apisperu_ruc'),
  requireAuthedCaller({requireActiveCompany: true}),
  async (req: AuthedRequest, res) => {
    const caller = req.caller!;
    const rawRuc = String(req.params.ruc || '').trim();
    if (!/^\d{11}$/.test(rawRuc)) {
      return res.status(400).json({success: false, message: 'RUC inválido. Debe tener 11 dígitos.'});
    }
    const cleanRuc = rawRuc;
    const quotaKey = caller.companyId || caller.uid;
    const syncedLimit = await getSyncedMonthLimit(req.firebaseAdmin?.db);

    const shared = readSharedCache();
    const cached = shared.rucs[cleanRuc];
    if (cached && cached.razonSocial) {
      cached.hitsCount = (cached.hitsCount || 1) + 1;
      shared.rucs[cleanRuc] = cached;
      writeSharedCache(shared);
      recordCacheHitSaved();
      return res.json({
        success: true,
        source: 'shared_cache',
        ...cached,
        quota: buildQuotaResponse(quotaKey, caller.role === 'creador', syncedLimit),
      });
    }

    const token = getApisPeruToken();
    if (!token) {
      return res.status(503).json({
        success: false,
        needsToken: true,
        message: 'APISPERU_TOKEN no configurado en el servidor.',
      });
    }

    if (!checkCompanyRateLimit(quotaKey)) {
      return res.status(429).json({
        success: false,
        message: `Límite por minuto excedido (${PER_MINUTE_COMPANY_LIMIT}/min). Espera unos segundos.`,
      });
    }

    const quota = buildQuotaResponse(quotaKey, caller.role === 'creador', syncedLimit);
    if (quota.globalBlocked || quota.userBlocked) {
      return res.status(429).json({
        success: false,
        message: 'Se alcanzó el límite de consultas RUC disponible.',
        quota,
      });
    }

    try {
      const upstream = await fetch(
        `https://dniruc.apisperu.com/api/v1/ruc/${cleanRuc}?token=${encodeURIComponent(token)}`,
        {
          headers: {Accept: 'application/json', 'User-Agent': 'KRONOS-Fleet/1.0'},
          signal: AbortSignal.timeout(10000),
        }
      );
      const data = (await upstream.json().catch(() => ({}))) as {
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

      const razonSocial = (data.razonSocial || '').trim();
      if (!upstream.ok || !razonSocial) {
        return res.status(upstream.ok ? 404 : upstream.status).json({
          success: false,
          message: data.message || 'RUC no encontrado en SUNAT.',
          quota: buildQuotaResponse(quotaKey, caller.role === 'creador', syncedLimit),
        });
      }

      const {date, monthKey} = getLimaNow();
      const item: SharedRucCacheItem = {
        ruc: cleanRuc,
        razonSocial,
        nombreComercial: (data.nombreComercial || '').trim() || undefined,
        estado: (data.estado || '').trim() || undefined,
        condicion: (data.condicion || '').trim() || undefined,
        direccion: (data.direccion || '').trim() || undefined,
        departamento: (data.departamento || '').trim() || undefined,
        provincia: (data.provincia || '').trim() || undefined,
        distrito: (data.distrito || '').trim() || undefined,
        cachedAt: date,
        updatedAtMs: Date.now(),
        hitsCount: 1,
      };
      const nextShared = readSharedCache();
      nextShared.rucs[cleanRuc] = item;
      writeSharedCache(nextShared);

      recordRealLookup(
        {
          type: 'RUC',
          value: cleanRuc,
          resultName: razonSocial,
          userEmail: caller.email,
          httpStatus: upstream.status,
        },
        quotaKey
      );

      if (caller.companyId) {
        await recordCompanyMonthUsageInFirestore(req.firebaseAdmin?.db, {
          companyId: caller.companyId,
          monthKey,
          dateYmd: date,
          queryType: 'RUC',
        });
      }

      return res.json({
        success: true,
        source: 'apisperu',
        ...item,
        quota: buildQuotaResponse(quotaKey, caller.role === 'creador', syncedLimit),
      });
    } catch {
      return res.status(502).json({
        success: false,
        message: 'No se pudo conectar con APIsPERU.',
      });
    }
  }
);

app.get(
  '/api/cache/dni/:dni',
  rateLimitIpMiddleware(90, 60_000, 'cache_dni_get'),
  requireAuthedCaller({requireActiveCompany: true}),
  (req, res) => {
    const cleanDni = String(req.params.dni || '').replace(/\D/g, '');
    if (cleanDni.length !== 8) {
      return res.status(400).json({found: false, error: 'DNI inválido.'});
    }
    const shared = readSharedCache();
    const hit = shared.dnis[cleanDni];
    if (!hit) return res.json({found: false});
    return res.json({found: true, record: hit});
  }
);

app.post(
  '/api/cache/dni',
  rateLimitIpMiddleware(90, 60_000, 'cache_dni_post'),
  requireAuthedCaller({requireActiveCompany: true}),
  (req, res) => {
    const body = (req.body || {}) as Partial<SharedDniCacheItem>;
    const cleanDni = String(body.dni || '').replace(/\D/g, '');
    const fullName = String(body.fullName || '').trim().slice(0, 120);
    if (cleanDni.length !== 8 || !fullName) {
      return res.status(400).json({ok: false, error: 'DNI o nombre inválido.'});
    }
    const shared = readSharedCache();
    shared.dnis[cleanDni] = {
      dni: cleanDni,
      nombres: String(body.nombres || '').trim(),
      apellidoPaterno: String(body.apellidoPaterno || '').trim(),
      apellidoMaterno: String(body.apellidoMaterno || '').trim(),
      fullName,
      codVerifica: body.codVerifica ? String(body.codVerifica) : undefined,
      cachedAt: getLimaNow().date,
      updatedAtMs: Date.now(),
      hitsCount: (shared.dnis[cleanDni]?.hitsCount || 0) + 1,
    };
    writeSharedCache(shared);
    return res.json({ok: true});
  }
);

app.get(
  '/api/cache/ruc/:ruc',
  rateLimitIpMiddleware(60, 60_000, 'cache_ruc_get'),
  requireAuthedCaller({requireActiveCompany: true}),
  (req, res) => {
    const cleanRuc = String(req.params.ruc || '').replace(/\D/g, '');
    if (cleanRuc.length !== 11) {
      return res.status(400).json({found: false, error: 'RUC inválido.'});
    }
    const shared = readSharedCache();
    const hit = shared.rucs[cleanRuc];
    if (!hit) return res.json({found: false});
    return res.json({found: true, record: hit});
  }
);

interface ServerDeviceSyncState {
  deviceId: string;
  uid: string;
  companyId?: string;
  userEmail: string;
  displayName?: string;
  role: string;
  plate?: string;
  pendingSyncCount: number;
  pendingLookupCount: number;
  isOnline: boolean;
  lastSeenAt: string;
  lastSeenAtMs: number;
}

const deviceSyncStore = new Map<string, ServerDeviceSyncState>();
const lastAccessWriteByUid = new Map<string, number>();
const LAST_ACCESS_THROTTLE_MS = 5 * 60 * 1000;

app.post(
  '/api/sync/heartbeat',
  rateLimitIpMiddleware(120, 60_000, 'heartbeat'),
  requireAuthedCaller({requireActiveCompany: true}),
  (req: AuthedRequest, res) => {
    const caller = req.caller!;
    const body = (req.body || {}) as {
      deviceId?: string;
      plate?: string;
      displayName?: string;
      pendingSyncCount?: number;
      pendingLookupCount?: number;
      isOnline?: boolean;
    };

    const nowMs = Date.now();
    const limaIso = getLimaNow().isoLima;
    const cleanDeviceId = String(body.deviceId || caller.uid).trim().slice(0, 80) || caller.uid;
    const pendingSyncCount = Number.isFinite(Number(body.pendingSyncCount))
      ? Math.max(0, Math.floor(Number(body.pendingSyncCount)))
      : 0;
    const pendingLookupCount = Number.isFinite(Number(body.pendingLookupCount))
      ? Math.max(0, Math.floor(Number(body.pendingLookupCount)))
      : 0;

    deviceSyncStore.set(`${caller.uid}:${cleanDeviceId}`, {
      deviceId: cleanDeviceId,
      uid: caller.uid,
      companyId: caller.companyId,
      userEmail: caller.email,
      displayName: body.displayName ? String(body.displayName).trim().slice(0, 80) : undefined,
      role: caller.role || 'chofer',
      plate: body.plate ? String(body.plate).trim().slice(0, 20) : undefined,
      pendingSyncCount,
      pendingLookupCount,
      isOnline: body.isOnline !== false,
      lastSeenAt: limaIso,
      lastSeenAtMs: nowMs,
    });

    // Purga entradas antiguas (> 7 días)
    if (deviceSyncStore.size > 300) {
      const cutoff = nowMs - 7 * 24 * 60 * 60 * 1000;
      for (const [k, v] of deviceSyncStore.entries()) {
        if (v.lastSeenAtMs < cutoff) deviceSyncStore.delete(k);
      }
    }

    // Actualizar lastAccessAtMs en access_grants/{uid} con throttle de 5 min para ahorrar escrituras
    const lastWritten = lastAccessWriteByUid.get(caller.uid) || 0;
    if (nowMs - lastWritten >= LAST_ACCESS_THROTTLE_MS) {
      const adminState = getFirebaseAdminState();
      if (adminState.configured && adminState.db) {
        lastAccessWriteByUid.set(caller.uid, nowMs);
        adminState.db
          .collection('access_grants')
          .doc(caller.uid)
          .set({lastAccessAtMs: nowMs}, {merge: true})
          .catch(() => {});
      }
    }

    return res.json({
      ok: true,
      uid: caller.uid,
      role: caller.role,
      companyId: caller.companyId || null,
      serverTimeLima: limaIso,
    });
  }
);

app.post(
  '/api/records/sync',
  rateLimitIpMiddleware(120, 60_000, 'records_sync'),
  requireAuthedCaller({roles: ['empresa', 'chofer'], requireActiveCompany: true}),
  async (req: AuthedRequest, res) => {
    try {
      const caller = req.caller!;
      if (caller.role !== 'empresa' && caller.role !== 'chofer') {
        return res.status(403).json({
          ok: false,
          code: 'FORBIDDEN_ROLE',
          error: 'Tu rol no permite sincronizar registros operativos.',
        });
      }
      if (!caller.companyId) {
        return res.status(403).json({
          ok: false,
          code: 'MISSING_COMPANY',
          error: 'Tu cuenta no tiene empresa asignada.',
        });
      }
      const syncUidLimit = checkUidRateLimit(caller.uid, 'records_sync_uid', 120, 60_000);
      if (!syncUidLimit.allowed) {
        res.setHeader('Retry-After', String(syncUidLimit.retryAfterSeconds));
        return res.status(429).json({
          ok: false,
          code: 'RATE_LIMITED',
          error: `Demasiadas sincronizaciones seguidas. Espera ${syncUidLimit.retryAfterSeconds}s.`,
        });
      }

      const admin = req.firebaseAdmin || requireFirebaseAdmin(res);
      if (!admin) return;

      const rawItems = Array.isArray(req.body?.items) ? (req.body.items as SyncRecordItemInput[]) : [];
      const result = await syncDailyRecordsForCaller(
        {db: admin.db},
        {
          caller: {
            uid: caller.uid,
            email: caller.email,
            role: caller.role,
            companyId: caller.companyId,
          },
          items: rawItems,
        }
      );

      return res.status(result.httpStatus).json({
        ok: result.ok,
        code: result.code,
        error: result.error,
        syncedIds: result.syncedIds,
        failed: result.failed,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'No se pudieron guardar los registros en el servidor.';
      return res.status(500).json({
        ok: false,
        code: 'SERVER_SYNC_ERROR',
        error: message,
      });
    }
  }
);

app.get(
  '/api/system/sync-status',
  rateLimitIpMiddleware(40, 60_000, 'system_sync_status'),
  requireAuthedCaller({roles: ['creador']}),
  (_req: AuthedRequest, res) => {
    const nowMs = Date.now();
    const recentCutoffMs = nowMs - 24 * 60 * 60 * 1000;
    const devices = Array.from(deviceSyncStore.values())
      .filter((d) => d.lastSeenAtMs >= recentCutoffMs)
      .sort((a, b) => b.lastSeenAtMs - a.lastSeenAtMs);
    const totalPendingSync = devices.reduce((sum, d) => sum + (d.pendingSyncCount || 0), 0);
    const totalPendingLookup = devices.reduce((sum, d) => sum + (d.pendingLookupCount || 0), 0);
    return res.json({
      ok: true,
      devices,
      totalPendingSync,
      totalPendingLookup,
      serverTimeLima: getLimaNow().isoLima,
    });
  }
);

// =========================================================================
// VITE MIDDLEWARE (DEV) / STATIC DIST (PROD)
// =========================================================================
async function startServer() {
  const httpServer = http.createServer(app);
  const enableHmr = process.env.ENABLE_HMR === 'true';

  const distDir = path.resolve(process.cwd(), 'dist');
  const distIndexPath = path.join(distDir, 'index.html');
  const hasDistBuild = fs.existsSync(distIndexPath);
  const shouldServeDist =
    hasDistBuild &&
    (process.env.NODE_ENV === 'production' ||
      Boolean(process.env.RENDER) ||
      process.env.KRONOS_SERVE_DIST === 'true');

  if (shouldServeDist) {
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          const baseName = path.basename(filePath);
          if (baseName === 'index.html' || baseName === 'sw.js' || baseName === 'registerSW.js') {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      return res.sendFile(distIndexPath);
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: enableHmr ? {server: httpServer} : false,
        ws: enableHmr ? {server: httpServer} : false,
      },
      appType: 'spa',
    });
    if (!enableHmr) {
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const transformed = await vite.transformRequest('/@vite/client');
          if (!transformed?.code) return next();
          const safeCode = transformed.code
            .replace('transport.connect(createHMRHandler(handleMessage))', '/* HMR disabled */')
            .replace('throw new SendBeforeConnectError("send was called before connect")', 'return')
            .replace('throw new SendBeforeConnectError("invoke was called before connect")', 'return');
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache');
          return res.send(safeCode);
        } catch {
          return next();
        }
      });
    }
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`KRONOS server escuchando en http://0.0.0.0:${PORT}`);

    const adminState = getFirebaseAdminState();
    if (adminState.configured && adminState.auth && adminState.db) {
      const runScheduledCheck = () => {
        const current = getFirebaseAdminState();
        if (!current.configured || !current.auth || !current.db) return;
        runBusPurgeTask({auth: current.auth, db: current.db}, {mode: 'scheduled'}).catch((err) => {
          console.error('Error en tarea programada de purga de buses:', err);
        });
      };
      setTimeout(runScheduledCheck, 15_000).unref?.();
      setInterval(runScheduledCheck, PURGE_CHECK_INTERVAL_MS).unref?.();
    }
  });
}

startServer().catch((err) => {
  console.error('Error fatal al iniciar servidor KRONOS:', err);
  process.exit(1);
});
