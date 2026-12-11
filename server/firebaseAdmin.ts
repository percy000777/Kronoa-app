import crypto from 'crypto';
import type express from 'express';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {cert, getApp, getApps, initializeApp, type App, type ServiceAccount} from 'firebase-admin/app';
import {getAuth, type Auth, type DecodedIdToken} from 'firebase-admin/auth';
import {FieldValue, getFirestore, type Firestore} from 'firebase-admin/firestore';

const __filename =
  typeof import.meta?.url === 'string' ? fileURLToPath(import.meta.url) : path.resolve(process.cwd(), 'server/firebaseAdmin.ts');
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

// Dominio reservado RFC 2606 para cuentas internas de chofer ({usuario}@CHOFER_EMAIL_DOMAIN).
export const DEFAULT_CHOFER_EMAIL_DOMAIN = 'chofer.kronos.invalid';
export const CHOFER_EMAIL_DOMAIN = (
  process.env.CHOFER_EMAIL_DOMAIN || DEFAULT_CHOFER_EMAIL_DOMAIN
)
  .trim()
  .toLowerCase();

export function getCreatorEmail(): string {
  let val = String(process.env.CREATOR_EMAIL || '').trim();
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'")) ||
    (val.startsWith('(') && val.endsWith(')'))
  ) {
    val = val.slice(1, -1).trim();
  }
  return val.toLowerCase();
}

export interface FirebaseProjectConfig {
  apiKey: string;
  projectId: string;
  firestoreDatabaseId: string;
}

export function getFirebaseProjectConfig(): FirebaseProjectConfig {
  try {
    const cfgPath = path.resolve(ROOT_DIR, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as {
        apiKey?: string;
        projectId?: string;
        firestoreDatabaseId?: string;
      };
      return {
        apiKey: String(parsed.apiKey || '').trim(),
        projectId: String(parsed.projectId || '').trim(),
        firestoreDatabaseId: String(parsed.firestoreDatabaseId || '(default)').trim() || '(default)',
      };
    }
  } catch {
    // ignore
  }
  return {apiKey: '', projectId: '', firestoreDatabaseId: '(default)'};
}

interface AdminInitState {
  initialized: boolean;
  configured: boolean;
  error: string | null;
  app: App | null;
  auth: Auth | null;
  db: Firestore | null;
  projectId: string;
  databaseId: string;
}

const adminState: AdminInitState = {
  initialized: false,
  configured: false,
  error: null,
  app: null,
  auth: null,
  db: null,
  projectId: '',
  databaseId: '(default)',
};

function parseServiceAccountJson(raw: string): ServiceAccount | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidates = [trimmed];
  if (!trimmed.startsWith('{')) {
    try {
      candidates.push(Buffer.from(trimmed, 'base64').toString('utf-8').trim());
    } catch {
      // ignore invalid base64
    }
  }
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as Record<string, unknown>;
      if (
        parsed &&
        typeof parsed === 'object' &&
        typeof parsed.project_id === 'string' &&
        typeof parsed.client_email === 'string' &&
        typeof parsed.private_key === 'string'
      ) {
        return {
          projectId: parsed.project_id,
          clientEmail: parsed.client_email,
          privateKey: parsed.private_key.replace(/\\n/g, '\n'),
        };
      }
    } catch {
      // try next candidate
    }
  }
  return null;
}

export function initFirebaseAdminSafe(): AdminInitState {
  if (adminState.initialized) return adminState;
  adminState.initialized = true;

  const projectCfg = getFirebaseProjectConfig();
  adminState.projectId = projectCfg.projectId;
  adminState.databaseId = projectCfg.firestoreDatabaseId || '(default)';

  const rawServiceAccount = String(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (!rawServiceAccount) {
    adminState.configured = false;
    adminState.error =
      'FIREBASE_SERVICE_ACCOUNT_JSON no está configurado en el servidor. Configura esa variable de entorno para habilitar cuentas y administración.';
    return adminState;
  }

  const serviceAccount = parseServiceAccountJson(rawServiceAccount);
  if (!serviceAccount) {
    adminState.configured = false;
    adminState.error =
      'FIREBASE_SERVICE_ACCOUNT_JSON no tiene un JSON de cuenta de servicio válido.';
    return adminState;
  }

  try {
    const app = getApps().length
      ? getApp()
      : initializeApp({
          credential: cert(serviceAccount),
          projectId: projectCfg.projectId || serviceAccount.projectId,
        });
    const auth = getAuth(app);
    const db =
      adminState.databaseId && adminState.databaseId !== '(default)'
        ? getFirestore(app, adminState.databaseId)
        : getFirestore(app);

    adminState.app = app;
    adminState.auth = auth;
    adminState.db = db;
    adminState.configured = true;
    adminState.error = null;
  } catch (err) {
    adminState.configured = false;
    adminState.error =
      err instanceof Error
        ? `No se pudo iniciar firebase-admin: ${err.message}`
        : 'No se pudo iniciar firebase-admin en el servidor.';
  }

  return adminState;
}

export function getFirebaseAdminState(): AdminInitState {
  return initFirebaseAdminSafe();
}

export function requireFirebaseAdmin(
  res: express.Response
): {app: App; auth: Auth; db: Firestore; projectId: string; databaseId: string} | null {
  const state = initFirebaseAdminSafe();
  if (!state.configured || !state.app || !state.auth || !state.db) {
    res.status(503).json({
      ok: false,
      code: 'ADMIN_NOT_CONFIGURED',
      error:
        state.error ||
        'Servicio administrativo no disponible: falta FIREBASE_SERVICE_ACCOUNT_JSON.',
    });
    return null;
  }
  return {
    app: state.app,
    auth: state.auth,
    db: state.db,
    projectId: state.projectId,
    databaseId: state.databaseId,
  };
}

export type KronosAuthRole = 'creador' | 'empresa' | 'chofer';

export interface VerifiedAdminCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
  role: KronosAuthRole | '';
  companyId: string;
  decoded: DecodedIdToken;
}

export async function requireVerifiedBearerCaller(
  req: express.Request,
  res: express.Response,
  opts: {checkRevoked?: boolean} = {}
): Promise<{
  admin: {app: App; auth: Auth; db: Firestore; projectId: string; databaseId: string};
  caller: VerifiedAdminCaller;
} | null> {
  const admin = requireFirebaseAdmin(res);
  if (!admin) return null;

  const authHeader = String(req.headers.authorization || '').trim();
  const idToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  if (!idToken) {
    res.status(401).json({
      ok: false,
      error: 'Falta token de autenticación (Authorization: Bearer).',
    });
    return null;
  }

  try {
    const checkRevoked = opts.checkRevoked !== false;
    const decoded = await admin.auth.verifyIdToken(idToken, checkRevoked);
    const email = String(decoded.email || '')
      .trim()
      .toLowerCase();
    const roleRaw = String((decoded as Record<string, unknown>).role || '').trim();
    const role: KronosAuthRole | '' =
      roleRaw === 'creador' || roleRaw === 'empresa' || roleRaw === 'chofer'
        ? roleRaw
        : '';
    const companyId = String((decoded as Record<string, unknown>).companyId || '').trim();

    return {
      admin,
      caller: {
        uid: decoded.uid,
        email,
        emailVerified: Boolean(decoded.email_verified),
        role,
        companyId,
        decoded,
      },
    };
  } catch (err: unknown) {
    const code = String((err as {code?: string})?.code || '');
    if (
      code.includes('id-token-revoked') ||
      code.includes('user-disabled') ||
      code.includes('user-not-found')
    ) {
      res.status(401).json({
        ok: false,
        code: 'SESSION_REVOKED',
        error: 'Tu sesión fue cerrada o desactivada. Inicia sesión nuevamente.',
      });
      return null;
    }
    res.status(401).json({
      ok: false,
      error: 'Token de sesión inválido o vencido.',
    });
    return null;
  }
}

export function slugifyPart(raw: string, maxLen = 14): string {
  const normalized = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, maxLen);
  return normalized || 'kronos';
}

// Excluye 0, O, o, 1, l, I para evitar errores de lectura en campo
const READABLE_UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const READABLE_LOWER = 'abcdefghjkmnpqrstuvwxyz';
const READABLE_DIGIT = '23456789';
const READABLE_ALL = READABLE_UPPER + READABLE_LOWER + READABLE_DIGIT;

export function generateReadablePassword(length = 8): string {
  const safeLen = Math.max(8, Math.min(24, length));
  const chars: string[] = [
    READABLE_UPPER[crypto.randomInt(READABLE_UPPER.length)],
    READABLE_LOWER[crypto.randomInt(READABLE_LOWER.length)],
    READABLE_DIGIT[crypto.randomInt(READABLE_DIGIT.length)],
  ];
  while (chars.length < safeLen) {
    chars.push(READABLE_ALL[crypto.randomInt(READABLE_ALL.length)]);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

export function getLimaYmdServer(ms = Date.now()): string {
  const shifted = new Date(ms - 5 * 60 * 60 * 1000);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getLimaEndOfDayMsFromYmdServer(ymd: string): number {
  const match = ymd.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return 0;
  return (
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 23, 59, 59, 999) +
    5 * 60 * 60 * 1000
  );
}

export async function writeServerAuditLog(
  db: Firestore,
  entry: {
    quien: string;
    actorUid: string;
    actorRole: string;
    companyId?: string;
    accion: string;
    objetivo: string;
    detalle: string;
  }
): Promise<void> {
  try {
    const id = `aud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    await db.collection('auditoria').doc(id).set({
      quien: String(entry.quien || '').slice(0, 120),
      actorUid: String(entry.actorUid || '').slice(0, 128),
      actorRole: String(entry.actorRole || '').slice(0, 32),
      ...(entry.companyId ? {companyId: String(entry.companyId).slice(0, 120)} : {}),
      accion: String(entry.accion || '').slice(0, 80),
      objetivo: String(entry.objetivo || '').slice(0, 120),
      detalle: String(entry.detalle || '').slice(0, 260),
      fechaMs: Date.now(),
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch {
    // audit log failure must not crash primary request
  }
}
