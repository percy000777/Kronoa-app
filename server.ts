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
const SETTINGS_FILE = path.join(DATA_DIR, 'server-settings.json');
const INTEGRATIONS_FILE = path.join(DATA_DIR, 'integrations.json');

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

const CREATOR_ADMIN_EMAIL = 'acunaalachep@gmail.com';
const AUTH_CACHE_TTL_MS = 20 * 1000;
const MAX_DAILY_UNCACHED_LOOKUPS_PER_USER = 150;
const authorizedUserCache = new Map<
  string,
  {allowed: boolean; isCreator: boolean; isDriver: boolean; expiresAt: number}
>();
const dailyUncachedUsage = new Map<string, {day: string; count: number}>();

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  isCreator?: boolean;
  isDriver?: boolean;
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
      users?: Array<{localId?: string; email?: string; emailVerified?: boolean}>;
    };
    const u = data.users?.[0];
    if (!u || !u.localId || !u.email) return null;
    return {
      uid: u.localId,
      email: u.email.toLowerCase(),
      emailVerified: Boolean(u.emailVerified),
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
): Promise<{allowed: boolean; isCreator: boolean; isDriver: boolean}> {
  if (verified.email === CREATOR_ADMIN_EMAIL) {
    if (!verified.emailVerified) return {allowed: false, isCreator: false, isDriver: false};
    return {allowed: true, isCreator: true, isDriver: false};
  }

  const cacheKey = `${verified.uid}:${verified.email}`;
  const cached = authorizedUserCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return {allowed: cached.allowed, isCreator: cached.isCreator, isDriver: cached.isDriver};
  }

  const {projectId, firestoreDatabaseId} = getFirebaseConfig();
  if (!projectId) return {allowed: false, isCreator: false, isDriver: false};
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
  let isDriver = false;

  if (adminDoc.exists && verified.emailVerified) {
    allowed = true;
  } else if (
    verified.emailVerified &&
    ownerDoc.exists &&
    String(ownerDoc.fields?.ownerEmail?.stringValue || '').toLowerCase() === verified.email
  ) {
    allowed = true;
  } else if (driverLicDoc.exists) {
    allowed = isFirestoreCompanyActive(driverLicDoc.fields);
    isDriver = true;
  } else {
    // Fallback for newly signed-in drivers with buses before driver_licenses doc finishes syncing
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
        }
      }
    } catch {
      // ignore query failure
    }
  }

  if (allowed) {
    authorizedUserCache.set(cacheKey, {
      allowed: true,
      isCreator: false,
      isDriver,
      expiresAt: Date.now() + AUTH_CACHE_TTL_MS,
    });
  } else {
    authorizedUserCache.delete(cacheKey);
  }
  return {allowed, isCreator: false, isDriver};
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

  return {...verified, isCreator: authz.isCreator, isDriver: authz.isDriver};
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
    adminPin: envAdminPin || '2026',
    choferPin: envChoferPin || '1234',
    busPins: {},
    publicAppUrl: (process.env.RENDER_EXTERNAL_URL || process.env.KRONOS_PUBLIC_URL || '').trim(),
    updatedAt: new Date().toISOString(),
  };

  if (!fs.existsSync(SETTINGS_FILE)) return defaults;
  try {
    const parsed = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8')) as Partial<ServerSettings>;
    return {
      adminPin: parsed.adminPin || parsed.sheetEditPin || defaults.adminPin,
      choferPin: parsed.choferPin || defaults.choferPin,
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
  app.use(express.json({limit: '8mb'}));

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

  // Play Store TWA Digital Asset Links
  app.get('/.well-known/assetlinks.json', (_req, res) => {
    const pkg = String(process.env.ANDROID_TWA_PACKAGE || 'com.kronos.flotas').trim();
    const rawFps = String(process.env.ANDROID_TWA_SHA256_FINGERPRINTS || '').trim();
    const fingerprints = rawFps
      ? rawFps.split(',').map((s) => s.trim()).filter(Boolean)
      : [];
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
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

  const getApisPeruToken = (): string => {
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
        return val;
      }
    }
    return '';
  };

  // Health & token status (never exposes actual token or API keys)
  app.get('/api/health', (_req, res) => {
    const cache = readDniCache();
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
      cachedCount: Object.keys(cache).length,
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

  // Single-use ApisPeru lookup with permanent server-side cache (authorized KRONOS users only)
  app.get('/api/dni/:dni', async (req, res) => {
    const authUser = await requireAuthorizedKronosUser(req, res);
    if (!authUser) return;

    const dni = String(req.params.dni || '').trim();
    const forceRefresh = req.query.refresh === '1';
    if (!/^\d{8}$/.test(dni)) {
      res.status(400).json({error: 'El DNI debe tener exactamente 8 dígitos numéricos.'});
      return;
    }

    const cache = readDniCache();
    // Protección estricta de tokens ApisPeru: si ya existe en caché, nunca volver a gastar token (salvo prueba manual del Creador)
    if (cache[dni] && !(forceRefresh && authUser.isCreator)) {
      res.json({
        found: true,
        cached: true,
        tokenSpent: false,
        record: cache[dni],
      });
      return;
    }

    // Límite diario anti-abuso de consultas externas no cacheadas por usuario (Creador sin límite)
    if (!authUser.isCreator) {
      const todayKey = new Date().toISOString().slice(0, 10);
      const usage = dailyUncachedUsage.get(authUser.email);
      if (usage && usage.day === todayKey && usage.count >= MAX_DAILY_UNCACHED_LOOKUPS_PER_USER) {
        res.status(429).json({
          found: false,
          cached: false,
          tokenSpent: false,
          error:
            'Límite diario de consultas nuevas RENIEC alcanzado para este usuario. Usa registro manual o caché offline.',
        });
        return;
      }
      dailyUncachedUsage.set(authUser.email, {
        day: todayKey,
        count: usage && usage.day === todayKey ? usage.count + 1 : 1,
      });
    }

    const token = getApisPeruToken();
    if (!token) {
      res.status(404).json({
        found: false,
        cached: false,
        tokenSpent: false,
        needsToken: true,
        error:
          'APISPERU_TOKEN no configurado en Render → Environment. Registra los nombres manualmente una vez para guardarlos en caché.',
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
        res.status(apiRes.status).json({
          found: false,
          cached: false,
          tokenSpent: false,
          error: `ApisPeru respondió con estado ${apiRes.status}. Verifique su token o registre manualmente.`,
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
        res.status(404).json({
          found: false,
          cached: false,
          tokenSpent: true,
          error: data.message || 'DNI no encontrado en RENIEC / ApisPeru.',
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

      res.json({
        found: true,
        cached: false,
        tokenSpent: true,
        record,
      });
    } catch (err) {
      res.status(502).json({
        found: false,
        cached: false,
        tokenSpent: false,
        error: err instanceof Error ? err.message : 'Error de red al consultar ApisPeru.',
      });
    }
  });

  // Safe PIN metadata
  app.get('/api/pin/meta', (_req, res) => {
    const settings = readSettings();
    const configuredBusPinIds = Object.keys(settings.busPins).filter((id) =>
      Boolean(settings.busPins[id])
    );
    res.json({configuredBusPinIds});
  });

  app.post('/api/pin/verify', (req, res) => {
    const {pin, requiredLevel, busId} = req.body as {
      pin?: string;
      requiredLevel?: 'any' | 'admin';
      busId?: string;
    };
    const cleaned = String(pin || '').trim();
    const settings = readSettings();

    if (cleaned && cleaned === settings.adminPin) {
      res.json({valid: true, accessLevel: 'admin'});
      return;
    }

    if (requiredLevel !== 'admin' && cleaned) {
      const customBusPin = busId ? settings.busPins[busId] : undefined;
      const expectedChoferPin = customBusPin || settings.choferPin;
      if (cleaned === expectedChoferPin) {
        res.json({valid: true, accessLevel: 'chofer', scopedBusId: busId || null});
        return;
      }
    }

    res.json({valid: false, accessLevel: 'none'});
  });

  app.post('/api/pin/update', (req, res) => {
    const {currentPin, currentAdminPin, target, busId, newPin} = req.body as {
      currentPin?: string;
      currentAdminPin?: string;
      target?: 'admin' | 'chofer' | 'bus';
      busId?: string;
      newPin?: string;
    };
    const settings = readSettings();
    const authPin = String(currentAdminPin ?? currentPin ?? '').trim();

    if (authPin !== settings.adminPin) {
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
      res.json({ok: true});
      return;
    }

    writeSettings({
      ...settings,
      adminPin: cleaned,
      sheetEditPin: cleaned,
      updatedAt: new Date().toISOString(),
    });
    res.json({ok: true});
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
        ? `<h2>1. Datos Recopilados</h2>
    <p>KRONOS recopila exclusivamente los datos necesarios para el control operativo del transporte de personal: correo y nombre de cuenta Google (Firebase Auth), DNI y nombres de trabajadores consultados o registrados por la empresa, datos de unidades (placa, ruta, conductor, RUC), firmas de conformidad de garita y transcripción local de DNI cuando el usuario activa el dictado por voz.</p>
    <h2>2. Aislamiento Multi-Empresa</h2>
    <p>Cada empresa compradora visualiza únicamente su propia flota, sus conductores y sus reportes (WhatsApp, PDF y Excel). Cada conductor accede exclusivamente al bus asignado mediante su clave. KRONOS no vende ni comercializa datos personales con terceros.</p>
    <h2>3. Solicitud de Eliminación</h2>
    <p>Para solicitar acceso, rectificación o eliminación definitiva de registros, escriba a acunaalachep@gmail.com.</p>`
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
