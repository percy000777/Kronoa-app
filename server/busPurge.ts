import type {Auth} from 'firebase-admin/auth';
import {FieldValue, type DocumentReference, type Firestore} from 'firebase-admin/firestore';
import {writeServerAuditLog} from './firebaseAdmin.ts';

export const BUS_ARCHIVE_RETENTION_DAYS = 28;
export const BUS_ARCHIVE_RETENTION_MS = BUS_ARCHIVE_RETENTION_DAYS * 24 * 60 * 60 * 1000;
export const DAILY_PURGE_START_HOUR_LIMA = 3;
export const PURGE_CHECK_INTERVAL_MS = 60 * 60 * 1000; // 1 hora
const PURGE_LOCK_TIMEOUT_MS = 10 * 60 * 1000;

export interface BusPurgeAuthClient {
  updateUser: Auth['updateUser'];
  revokeRefreshTokens: Auth['revokeRefreshTokens'];
  deleteUser: Auth['deleteUser'];
}

export interface BusPurgeDeps {
  auth: BusPurgeAuthClient;
  db: Firestore;
  arrayRemove?: (...values: string[]) => unknown;
}

export interface LimaClockInfo {
  ymd: string;
  hour: number;
  minute: number;
  isoLima: string;
}

export function getLimaClockInfo(nowMs = Date.now()): LimaClockInfo {
  const shifted = new Date(nowMs - 5 * 60 * 60 * 1000);
  const iso = shifted.toISOString();
  return {
    ymd: iso.slice(0, 10),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    isoLima: iso.replace('Z', '-05:00'),
  };
}

export function shouldRunDailyPurge(nowMs: number, lastRunYmd?: string | null): boolean {
  const lima = getLimaClockInfo(nowMs);
  if (lima.hour < DAILY_PURGE_START_HOUR_LIMA) return false;
  return String(lastRunYmd || '').trim() !== lima.ymd;
}

export function isDriverExclusiveToBus(
  grantData: Record<string, unknown> | undefined | null,
  busId: string
): boolean {
  if (!grantData || grantData.role !== 'chofer') return false;
  const raw = Array.isArray(grantData.allowedBusIds) ? grantData.allowedBusIds : [];
  const allowed = raw.map((v) => String(v || '').trim()).filter(Boolean);
  if (allowed.length === 0 || allowed.includes('*')) return false;
  if (!allowed.includes(busId)) return false;
  return allowed.filter((id) => id !== busId).length === 0;
}

function isAuthUserNotFound(err: unknown): boolean {
  const code = String((err as {code?: string})?.code || '');
  return code === 'auth/user-not-found' || code.includes('user-not-found');
}

async function deleteDocsWithRecursiveDelete(
  db: Firestore,
  refs: DocumentReference[]
): Promise<number> {
  if (refs.length === 0) return 0;
  const chunkSize = 20;
  for (let i = 0; i < refs.length; i += chunkSize) {
    const slice = refs.slice(i, i + chunkSize);
    await Promise.all(slice.map((ref) => db.recursiveDelete(ref)));
  }
  return refs.length;
}

export interface ArchiveBusResult {
  ok: true;
  busId: string;
  plate: string;
  archivedAtMs: number;
  purgeAtMs: number;
  deactivatedDriverUids: string[];
}

export async function archiveBusWithDrivers(
  deps: BusPurgeDeps,
  params: {
    companyId: string;
    busId: string;
    actorUid: string;
    actorEmail: string;
    nowMs?: number;
  }
): Promise<ArchiveBusResult> {
  const nowMs = params.nowMs ?? Date.now();
  const {auth, db} = deps;
  const busRef = db.collection('buses').doc(params.busId);
  const busSnap = await busRef.get();

  if (!busSnap.exists) {
    throw Object.assign(new Error('Bus no encontrado.'), {status: 404, code: 'BUS_NOT_FOUND'});
  }

  const bus = (busSnap.data() || {}) as Record<string, unknown>;
  if (String(bus.companyId || '') !== params.companyId) {
    throw Object.assign(new Error('No puedes archivar un bus de otra empresa.'), {
      status: 403,
      code: 'FORBIDDEN_COMPANY',
    });
  }

  const plate = String(bus.plate || params.busId);
  const archivedAtMs =
    bus.archived === true && typeof bus.archivedAtMs === 'number' ? bus.archivedAtMs : nowMs;
  const purgeAtMs =
    bus.archived === true && typeof bus.purgeAtMs === 'number'
      ? bus.purgeAtMs
      : nowMs + BUS_ARCHIVE_RETENTION_MS;

  await busRef.set(
    {
      archived: true,
      archivedAtMs,
      archivedByUid: String(bus.archivedByUid || params.actorUid),
      purgeAtMs,
      updatedAtMs: nowMs,
    },
    {merge: true}
  );

  // Desactivar únicamente choferes activos asignados SOLO a este bus
  const grantsSnap = await db
    .collection('access_grants')
    .where('companyId', '==', params.companyId)
    .get();

  const deactivatedDriverUids: string[] = [];
  for (const grantDoc of grantsSnap.docs) {
    const g = (grantDoc.data() || {}) as Record<string, unknown>;
    if (g.active !== true) continue;
    if (!isDriverExclusiveToBus(g, params.busId)) continue;

    const choferUid = String(g.uid || grantDoc.id);
    try {
      await auth.updateUser(choferUid, {disabled: true});
    } catch (err) {
      if (!isAuthUserNotFound(err)) throw err;
    }
    try {
      await auth.revokeRefreshTokens(choferUid);
    } catch (err) {
      if (!isAuthUserNotFound(err)) throw err;
    }

    await grantDoc.ref.set(
      {
        active: false,
        status: 'DISABLED',
        updatedAtMs: nowMs,
      },
      {merge: true}
    );
    deactivatedDriverUids.push(choferUid);
  }

  await writeServerAuditLog(db, {
    quien: params.actorEmail,
    actorUid: params.actorUid,
    actorRole: 'empresa',
    companyId: params.companyId,
    accion: 'BUS_ARCHIVADO',
    objetivo: params.busId,
    detalle: `Unidad ${plate} archivada por ${BUS_ARCHIVE_RETENTION_DAYS} días (${deactivatedDriverUids.length} chofer(es) desactivado(s)).`,
  });

  return {
    ok: true,
    busId: params.busId,
    plate,
    archivedAtMs,
    purgeAtMs,
    deactivatedDriverUids,
  };
}

export interface RestoreBusResult {
  ok: true;
  busId: string;
  plate: string;
  activeBusCount: number;
  picoBusesCiclo: number;
}

export async function restoreBusAndUpdatePeak(
  deps: Pick<BusPurgeDeps, 'db'>,
  params: {
    companyId: string;
    busId: string;
    actorUid: string;
    actorEmail: string;
    nowMs?: number;
  }
): Promise<RestoreBusResult> {
  const nowMs = params.nowMs ?? Date.now();
  const {db} = deps;
  const busRef = db.collection('buses').doc(params.busId);
  const busSnap = await busRef.get();

  if (!busSnap.exists) {
    throw Object.assign(new Error('Bus no encontrado.'), {status: 404, code: 'BUS_NOT_FOUND'});
  }

  const bus = (busSnap.data() || {}) as Record<string, unknown>;
  if (String(bus.companyId || '') !== params.companyId) {
    throw Object.assign(new Error('No puedes restaurar un bus de otra empresa.'), {
      status: 403,
      code: 'FORBIDDEN_COMPANY',
    });
  }

  const plate = String(bus.plate || params.busId);

  // Restaurar NO reactiva choferes
  await busRef.set(
    {
      archived: false,
      archivedAtMs: null,
      archivedByUid: null,
      purgeAtMs: null,
      updatedAtMs: nowMs,
    },
    {merge: true}
  );

  // Recalcular buses activos y actualizar picoBusesCiclo si subió
  const companyBusesSnap = await db
    .collection('buses')
    .where('companyId', '==', params.companyId)
    .get();
  const activeBusCount = companyBusesSnap.docs.filter(
    (d) => (d.data() as Record<string, unknown>)?.archived !== true
  ).length;

  const compRef = db.collection('companies').doc(params.companyId);
  const compSnap = await compRef.get();
  let picoBusesCiclo = activeBusCount;
  if (compSnap.exists) {
    const prevPeak = Number((compSnap.data() as Record<string, unknown>)?.picoBusesCiclo || 0);
    picoBusesCiclo = Math.max(prevPeak, activeBusCount);
    if (activeBusCount > prevPeak) {
      await compRef.set(
        {
          picoBusesCiclo: activeBusCount,
          updatedAtMs: nowMs,
        },
        {merge: true}
      );
    }
  }

  await writeServerAuditLog(db, {
    quien: params.actorEmail,
    actorUid: params.actorUid,
    actorRole: 'empresa',
    companyId: params.companyId,
    accion: 'BUS_RESTAURADO',
    objetivo: params.busId,
    detalle: `Unidad ${plate} restaurada al servicio activo. Choferes previos permanecen desactivados.`,
  });

  return {
    ok: true,
    busId: params.busId,
    plate,
    activeBusCount,
    picoBusesCiclo,
  };
}

export interface PurgeSingleBusResult {
  purged: boolean;
  alreadyGone?: boolean;
  busId: string;
  companyId: string;
  plate: string;
  deletedRecords: number;
  deletedSignatures: number;
  deletedAuditEvents: number;
  deletedDrivers: number;
}

export async function purgeSingleBusWithData(
  deps: BusPurgeDeps,
  params: {
    companyId?: string;
    busId: string;
    actorUid: string;
    actorEmail: string;
    actorRole: 'empresa' | 'creador' | 'sistema';
    requireArchived?: boolean;
    nowMs?: number;
  }
): Promise<PurgeSingleBusResult> {
  const nowMs = params.nowMs ?? Date.now();
  const {auth, db} = deps;
  const removeEmailsOp = deps.arrayRemove || ((...vals: string[]) => FieldValue.arrayRemove(...vals));

  const busRef = db.collection('buses').doc(params.busId);
  const busSnap = await busRef.get();
  if (!busSnap.exists) {
    return {
      purged: false,
      alreadyGone: true,
      busId: params.busId,
      companyId: params.companyId || '',
      plate: '',
      deletedRecords: 0,
      deletedSignatures: 0,
      deletedAuditEvents: 0,
      deletedDrivers: 0,
    };
  }

  const busData = (busSnap.data() || {}) as Record<string, unknown>;
  const busCompanyId = String(busData.companyId || '').trim();
  const plate = String(busData.plate || params.busId);

  if (params.companyId && busCompanyId !== params.companyId) {
    throw Object.assign(new Error('No puedes eliminar un bus de otra empresa.'), {
      status: 403,
      code: 'FORBIDDEN_COMPANY',
    });
  }

  if (params.requireArchived && busData.archived !== true) {
    throw Object.assign(
      new Error('Solo se pueden eliminar definitivamente buses que ya estén archivados.'),
      {status: 400, code: 'BUS_NOT_ARCHIVED'}
    );
  }

  // Aislamiento estricto por companyId y busId
  const [recordsSnap, sigsSnap, scanAuditSnap, busAuditSnap, grantsSnap] = await Promise.all([
    db.collection('daily_records').where('busId', '==', params.busId).get(),
    db.collection('garita_signatures').where('busId', '==', params.busId).get(),
    db.collection('scan_audit_events').where('busId', '==', params.busId).get(),
    db.collection('bus_audit_events').where('busId', '==', params.busId).get(),
    busCompanyId
      ? db.collection('access_grants').where('companyId', '==', busCompanyId).get()
      : Promise.resolve({docs: []} as unknown as Awaited<ReturnType<ReturnType<Firestore['collection']>['get']>>),
  ]);

  const belongsToSameCompany = (docData: Record<string, unknown>) =>
    !busCompanyId || String(docData.companyId || '') === busCompanyId;

  const recordRefs = recordsSnap.docs
    .filter((d) => belongsToSameCompany(d.data() as Record<string, unknown>))
    .map((d) => d.ref);
  const sigRefs = sigsSnap.docs
    .filter((d) => belongsToSameCompany(d.data() as Record<string, unknown>))
    .map((d) => d.ref);
  const scanAuditRefs = scanAuditSnap.docs
    .filter((d) => belongsToSameCompany(d.data() as Record<string, unknown>))
    .map((d) => d.ref);
  const busAuditRefs = busAuditSnap.docs
    .filter((d) => belongsToSameCompany(d.data() as Record<string, unknown>))
    .map((d) => d.ref);

  const deletedRecords = await deleteDocsWithRecursiveDelete(db, recordRefs);
  const deletedSignatures = await deleteDocsWithRecursiveDelete(db, sigRefs);
  const deletedAuditEvents =
    (await deleteDocsWithRecursiveDelete(db, scanAuditRefs)) +
    (await deleteDocsWithRecursiveDelete(db, busAuditRefs));

  let deletedDrivers = 0;
  const removedEmails: string[] = [];

  for (const grantDoc of grantsSnap.docs) {
    const g = (grantDoc.data() || {}) as Record<string, unknown>;
    if (g.role !== 'chofer') continue;
    const allowed = Array.isArray(g.allowedBusIds)
      ? g.allowedBusIds.map((v) => String(v || '').trim()).filter(Boolean)
      : [];
    if (!allowed.includes(params.busId)) continue;

    if (isDriverExclusiveToBus(g, params.busId)) {
      const choferUid = String(g.uid || grantDoc.id);
      try {
        await auth.deleteUser(choferUid);
      } catch (err) {
        if (!isAuthUserNotFound(err)) throw err;
      }
      await db.recursiveDelete(grantDoc.ref);
      const internalEmail = String(g.email || '').trim().toLowerCase();
      if (internalEmail) removedEmails.push(internalEmail);
      deletedDrivers += 1;
    } else {
      const nextAllowed = allowed.filter((id) => id !== params.busId);
      await grantDoc.ref.set(
        {allowedBusIds: nextAllowed, updatedAtMs: nowMs},
        {merge: true}
      );
    }
  }

  if (busCompanyId && removedEmails.length > 0) {
    await db
      .collection('companies')
      .doc(busCompanyId)
      .set(
        {
          memberEmails: removeEmailsOp(...removedEmails),
          updatedAtMs: nowMs,
        },
        {merge: true}
      );
  }

  await db.recursiveDelete(busRef);

  await writeServerAuditLog(db, {
    quien: params.actorEmail,
    actorUid: params.actorUid,
    actorRole: params.actorRole,
    companyId: busCompanyId,
    accion: 'BUS_PURGADO',
    objetivo: params.busId,
    detalle: `Purga del bus ${plate}: ${deletedRecords} registros`,
  });

  return {
    purged: true,
    busId: params.busId,
    companyId: busCompanyId,
    plate,
    deletedRecords,
    deletedSignatures,
    deletedAuditEvents,
    deletedDrivers,
  };
}

export interface PurgeRunSummary {
  executed: boolean;
  skippedReason?: string;
  mode: 'scheduled' | 'manual';
  limaYmd: string;
  lastRun: string;
  purgedBuses: number;
  totalDeletedRecords: number;
  totalDeletedSignatures: number;
  totalDeletedDrivers: number;
  details: PurgeSingleBusResult[];
}

export async function runBusPurgeTask(
  deps: BusPurgeDeps,
  options: {
    mode: 'scheduled' | 'manual';
    actor?: {uid: string; email: string; role: 'creador' | 'sistema'};
    nowMs?: number;
  }
): Promise<PurgeRunSummary> {
  const nowMs = options.nowMs ?? Date.now();
  const lima = getLimaClockInfo(nowMs);
  const {db} = deps;
  const purgeDocRef = db.collection('system').doc('purge');
  const actor = options.actor || {
    uid: 'system_cron',
    email: 'sistema@kronos.internal',
    role: 'sistema' as const,
  };

  let existingLastRun = '';
  let acquired = false;
  let skippedReason: string | undefined;

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(purgeDocRef);
    const data = snap.exists ? ((snap.data() || {}) as Record<string, unknown>) : {};
    existingLastRun = String(data.lastRun || '').trim();
    const inProgress = data.inProgress === true;
    const startedAtMs = Number(data.startedAtMs || 0);

    if (inProgress && nowMs - startedAtMs < PURGE_LOCK_TIMEOUT_MS) {
      skippedReason = 'PURGE_IN_PROGRESS';
      return;
    }

    if (options.mode === 'scheduled' && !shouldRunDailyPurge(nowMs, existingLastRun)) {
      skippedReason = lima.hour < DAILY_PURGE_START_HOUR_LIMA ? 'BEFORE_0300_LIMA' : 'ALREADY_RAN_TODAY';
      return;
    }

    acquired = true;
    tx.set(
      purgeDocRef,
      {
        lastRun: existingLastRun,
        inProgress: true,
        startedAtMs: nowMs,
        lastTrigger: options.mode,
        updatedAtMs: nowMs,
      },
      {merge: true}
    );
  });

  if (!acquired) {
    return {
      executed: false,
      skippedReason,
      mode: options.mode,
      limaYmd: lima.ymd,
      lastRun: existingLastRun,
      purgedBuses: 0,
      totalDeletedRecords: 0,
      totalDeletedSignatures: 0,
      totalDeletedDrivers: 0,
      details: [],
    };
  }

  const details: PurgeSingleBusResult[] = [];
  let succeeded = false;

  try {
    const archivedSnap = await db.collection('buses').where('archived', '==', true).get();
    const expiredDocs = archivedSnap.docs.filter((docSnap) => {
      const d = (docSnap.data() || {}) as Record<string, unknown>;
      return (
        d.archived === true &&
        typeof d.purgeAtMs === 'number' &&
        d.purgeAtMs <= nowMs
      );
    });

    for (const busDoc of expiredDocs) {
      const busData = (busDoc.data() || {}) as Record<string, unknown>;
      const res = await purgeSingleBusWithData(deps, {
        companyId: String(busData.companyId || '').trim() || undefined,
        busId: String(busData.id || busDoc.id),
        actorUid: actor.uid,
        actorEmail: actor.email,
        actorRole: actor.role,
        requireArchived: true,
        nowMs,
      });
      if (res.purged) {
        details.push(res);
      }
    }
    succeeded = true;
  } finally {
    const nextLastRun =
      succeeded && (options.mode === 'scheduled' || lima.hour >= DAILY_PURGE_START_HOUR_LIMA)
        ? lima.ymd
        : existingLastRun;

    const totalDeletedRecords = details.reduce((s, d) => s + d.deletedRecords, 0);
    const totalDeletedSignatures = details.reduce((s, d) => s + d.deletedSignatures, 0);
    const totalDeletedDrivers = details.reduce((s, d) => s + d.deletedDrivers, 0);

    await purgeDocRef.set(
      {
        lastRun: nextLastRun,
        lastRunAtMs: nowMs,
        lastTrigger: options.mode,
        inProgress: false,
        lastPurgedBuses: details.length,
        lastPurgedRecords: totalDeletedRecords,
        lastPurgedSignatures: totalDeletedSignatures,
        lastPurgedDrivers: totalDeletedDrivers,
        updatedAtMs: nowMs,
      },
      {merge: true}
    );
  }

  const finalLastRun =
    options.mode === 'scheduled' || lima.hour >= DAILY_PURGE_START_HOUR_LIMA
      ? lima.ymd
      : existingLastRun;

  return {
    executed: true,
    mode: options.mode,
    limaYmd: lima.ymd,
    lastRun: finalLastRun,
    purgedBuses: details.length,
    totalDeletedRecords: details.reduce((s, d) => s + d.deletedRecords, 0),
    totalDeletedSignatures: details.reduce((s, d) => s + d.deletedSignatures, 0),
    totalDeletedDrivers: details.reduce((s, d) => s + d.deletedDrivers, 0),
    details,
  };
}

export interface PendingPurgeBusSummary {
  busId: string;
  plate: string;
  route: string;
  companyId: string;
  companyName: string;
  archivedAtMs: number;
  purgeAtMs: number;
  daysRemaining: number;
  hoursRemaining: number;
  expiredNow: boolean;
}

export interface BusPurgeStatusOverview {
  lastRun: string;
  lastRunAtMs: number | null;
  lastTrigger: string | null;
  inProgress: boolean;
  lastPurgedBuses: number;
  lastPurgedRecords: number;
  limaYmd: string;
  limaTimeLabel: string;
  totalArchivedCount: number;
  expiredCount: number;
  pendingBuses: PendingPurgeBusSummary[];
}

export async function getBusPurgeStatus(
  deps: Pick<BusPurgeDeps, 'db'>,
  nowMs = Date.now()
): Promise<BusPurgeStatusOverview> {
  const {db} = deps;
  const lima = getLimaClockInfo(nowMs);

  const [purgeSnap, archivedSnap, companiesSnap] = await Promise.all([
    db.collection('system').doc('purge').get(),
    db.collection('buses').where('archived', '==', true).get(),
    db.collection('companies').get(),
  ]);

  const companyNameById = new Map<string, string>();
  for (const c of companiesSnap.docs) {
    const cd = (c.data() || {}) as Record<string, unknown>;
    companyNameById.set(c.id, String(cd.companyName || c.id));
  }

  const pendingBuses: PendingPurgeBusSummary[] = archivedSnap.docs
    .map((d) => {
      const b = (d.data() || {}) as Record<string, unknown>;
      const companyId = String(b.companyId || '');
      const archivedAtMs = typeof b.archivedAtMs === 'number' ? b.archivedAtMs : 0;
      const purgeAtMs =
        typeof b.purgeAtMs === 'number'
          ? b.purgeAtMs
          : archivedAtMs > 0
          ? archivedAtMs + BUS_ARCHIVE_RETENTION_MS
          : nowMs + BUS_ARCHIVE_RETENTION_MS;
      const diffMs = Math.max(0, purgeAtMs - nowMs);
      const daysRemaining = Math.floor(diffMs / (24 * 60 * 60 * 1000));
      const hoursRemaining = Math.floor((diffMs % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
      return {
        busId: String(b.id || d.id),
        plate: String(b.plate || d.id),
        route: String(b.route || ''),
        companyId,
        companyName: companyNameById.get(companyId) || companyId || 'Sin empresa',
        archivedAtMs,
        purgeAtMs,
        daysRemaining,
        hoursRemaining,
        expiredNow: purgeAtMs <= nowMs,
      };
    })
    .sort((a, b) => a.purgeAtMs - b.purgeAtMs);

  const pData = purgeSnap.exists ? ((purgeSnap.data() || {}) as Record<string, unknown>) : {};

  return {
    lastRun: String(pData.lastRun || ''),
    lastRunAtMs: typeof pData.lastRunAtMs === 'number' ? pData.lastRunAtMs : null,
    lastTrigger: typeof pData.lastTrigger === 'string' ? pData.lastTrigger : null,
    inProgress: pData.inProgress === true,
    lastPurgedBuses: Number(pData.lastPurgedBuses || 0),
    lastPurgedRecords: Number(pData.lastPurgedRecords || 0),
    limaYmd: lima.ymd,
    limaTimeLabel: `${String(lima.hour).padStart(2, '0')}:${String(lima.minute).padStart(2, '0')} Lima`,
    totalArchivedCount: pendingBuses.length,
    expiredCount: pendingBuses.filter((b) => b.expiredNow).length,
    pendingBuses,
  };
}
