import assert from 'node:assert/strict';
import test from 'node:test';
import type {DocumentReference, Firestore} from 'firebase-admin/firestore';
import {
  BUS_ARCHIVE_RETENTION_DAYS,
  BUS_ARCHIVE_RETENTION_MS,
  archiveBusWithDrivers,
  getBusPurgeStatus,
  getLimaClockInfo,
  purgeSingleBusWithData,
  restoreBusAndUpdatePeak,
  runBusPurgeTask,
  shouldRunDailyPurge,
} from './busPurge.ts';

const ARRAY_REMOVE_SENTINEL = Symbol('arrayRemove');

function fakeArrayRemove(...values: string[]) {
  return {[ARRAY_REMOVE_SENTINEL]: values};
}

class InMemoryDocRef {
  constructor(
    private readonly store: Map<string, Map<string, Record<string, unknown>>>,
    public readonly collectionName: string,
    public readonly id: string
  ) {}

  get path(): string {
    return `${this.collectionName}/${this.id}`;
  }

  async get() {
    const col = this.store.get(this.collectionName);
    const data = col?.get(this.id);
    return {
      id: this.id,
      ref: this,
      exists: Boolean(data),
      data: () => (data ? structuredClone(data) : undefined),
    };
  }

  async set(payload: Record<string, unknown>, options?: {merge?: boolean}) {
    let col = this.store.get(this.collectionName);
    if (!col) {
      col = new Map();
      this.store.set(this.collectionName, col);
    }
    const base = options?.merge && col.has(this.id) ? structuredClone(col.get(this.id)!) : {};
    for (const [k, v] of Object.entries(payload)) {
      if (v && typeof v === 'object' && ARRAY_REMOVE_SENTINEL in v) {
        const toRemove = new Set(
          ((v as Record<symbol, string[]>)[ARRAY_REMOVE_SENTINEL] || []).map((x) =>
            String(x).toLowerCase()
          )
        );
        const existingArr = Array.isArray(base[k]) ? (base[k] as string[]) : [];
        base[k] = existingArr.filter((item) => !toRemove.has(String(item).toLowerCase()));
      } else {
        base[k] = v;
      }
    }
    col.set(this.id, base);
  }
}

function createInMemoryFirestore(seed: Record<string, Record<string, Record<string, unknown>>>) {
  const store = new Map<string, Map<string, Record<string, unknown>>>();
  for (const [colName, docs] of Object.entries(seed)) {
    const map = new Map<string, Record<string, unknown>>();
    for (const [id, data] of Object.entries(docs)) {
      map.set(id, structuredClone(data));
    }
    store.set(colName, map);
  }

  const makeQuery = (colName: string, filters: Array<{field: string; value: unknown}>) => ({
    where: (field: string, _op: string, value: unknown) =>
      makeQuery(colName, [...filters, {field, value}]),
    get: async () => {
      const col = store.get(colName) || new Map<string, Record<string, unknown>>();
      const docs = [];
      for (const [id, data] of col.entries()) {
        const matches = filters.every((f) => data[f.field] === f.value);
        if (matches) {
          docs.push({
            id,
            ref: new InMemoryDocRef(store, colName, id),
            exists: true,
            data: () => structuredClone(data),
          });
        }
      }
      return {docs};
    },
  });

  const db = {
    collection: (colName: string) => ({
      doc: (id: string) => new InMemoryDocRef(store, colName, id),
      where: (field: string, op: string, value: unknown) => makeQuery(colName, [{field, value}]),
      get: () => makeQuery(colName, []).get(),
    }),
    recursiveDelete: async (ref: DocumentReference) => {
      const r = ref as unknown as InMemoryDocRef;
      const col = store.get(r.collectionName);
      if (col) col.delete(r.id);
    },
    runTransaction: async <T>(fn: (tx: {
      get: (ref: InMemoryDocRef) => Promise<unknown>;
      set: (ref: InMemoryDocRef, payload: Record<string, unknown>, opts?: {merge?: boolean}) => void;
    }) => Promise<T>) => {
      const tx = {
        get: (ref: InMemoryDocRef) => ref.get(),
        set: (ref: InMemoryDocRef, payload: Record<string, unknown>, opts?: {merge?: boolean}) => {
          void ref.set(payload, opts);
        },
      };
      return fn(tx);
    },
  };

  return {
    db: db as unknown as Firestore,
    store,
  };
}

function createFakeAuth(initialUsers: Record<string, {disabled: boolean}>) {
  const users = new Map<string, {disabled: boolean}>(
    Object.entries(initialUsers).map(([k, v]) => [k, {...v}])
  );
  const revoked: string[] = [];
  const deleted: string[] = [];

  return {
    users,
    revoked,
    deleted,
    auth: {
      updateUser: async (uid: string, props: {disabled?: boolean}) => {
        const existing = users.get(uid);
        if (!existing) throw Object.assign(new Error('not found'), {code: 'auth/user-not-found'});
        if (typeof props.disabled === 'boolean') existing.disabled = props.disabled;
        return {} as never;
      },
      revokeRefreshTokens: async (uid: string) => {
        if (!users.has(uid)) {
          throw Object.assign(new Error('not found'), {code: 'auth/user-not-found'});
        }
        revoked.push(uid);
      },
      deleteUser: async (uid: string) => {
        if (!users.delete(uid)) {
          throw Object.assign(new Error('not found'), {code: 'auth/user-not-found'});
        }
        deleted.push(uid);
      },
    },
  };
}

test('getLimaClockInfo and shouldRunDailyPurge enforce 03:00 America/Lima threshold and daily lock', () => {
  // 2026-05-10 02:59 America/Lima == 2026-05-10 07:59 UTC
  const before3amMs = Date.UTC(2026, 4, 10, 7, 59, 0);
  const clockBefore = getLimaClockInfo(before3amMs);
  assert.equal(clockBefore.ymd, '2026-05-10');
  assert.equal(clockBefore.hour, 2);
  assert.equal(shouldRunDailyPurge(before3amMs, ''), false);

  // 2026-05-10 03:00 America/Lima == 2026-05-10 08:00 UTC
  const at3amMs = Date.UTC(2026, 4, 10, 8, 0, 0);
  const clockAt3 = getLimaClockInfo(at3amMs);
  assert.equal(clockAt3.ymd, '2026-05-10');
  assert.equal(clockAt3.hour, 3);
  assert.equal(shouldRunDailyPurge(at3amMs, ''), true);
  assert.equal(shouldRunDailyPurge(at3amMs, '2026-05-09'), true);
  assert.equal(shouldRunDailyPurge(at3amMs, '2026-05-10'), false);
});

test('archiving a bus sets 28-day purgeAtMs and deactivates ONLY exclusive choferes', async () => {
  const nowMs = Date.UTC(2026, 4, 10, 15, 0, 0);
  const {db, store} = createInMemoryFirestore({
    buses: {
      bus_1: {id: 'bus_1', plate: 'ABC-123', companyId: 'comp_a', archived: false},
      bus_2: {id: 'bus_2', plate: 'DEF-456', companyId: 'comp_a', archived: false},
    },
    access_grants: {
      chofer_excl: {
        uid: 'chofer_excl',
        role: 'chofer',
        active: true,
        status: 'ACTIVE',
        companyId: 'comp_a',
        allowedBusIds: ['bus_1'],
      },
      chofer_multi: {
        uid: 'chofer_multi',
        role: 'chofer',
        active: true,
        status: 'ACTIVE',
        companyId: 'comp_a',
        allowedBusIds: ['bus_1', 'bus_2'],
      },
      chofer_other_co: {
        uid: 'chofer_other_co',
        role: 'chofer',
        active: true,
        status: 'ACTIVE',
        companyId: 'comp_b',
        allowedBusIds: ['bus_1'],
      },
    },
  });
  const fakeAuth = createFakeAuth({
    chofer_excl: {disabled: false},
    chofer_multi: {disabled: false},
    chofer_other_co: {disabled: false},
  });

  const res = await archiveBusWithDrivers(
    {auth: fakeAuth.auth, db},
    {
      companyId: 'comp_a',
      busId: 'bus_1',
      actorUid: 'owner_a',
      actorEmail: 'owner@compa.com',
      nowMs,
    }
  );

  assert.equal(BUS_ARCHIVE_RETENTION_DAYS, 28);
  assert.equal(res.purgeAtMs, nowMs + BUS_ARCHIVE_RETENTION_MS);
  assert.deepEqual(res.deactivatedDriverUids, ['chofer_excl']);

  // Exclusive driver disabled + tokens revoked + grant deactivated
  assert.equal(fakeAuth.users.get('chofer_excl')?.disabled, true);
  assert.deepEqual(fakeAuth.revoked, ['chofer_excl']);
  assert.equal(store.get('access_grants')?.get('chofer_excl')?.active, false);
  assert.equal(store.get('access_grants')?.get('chofer_excl')?.status, 'DISABLED');

  // Multi-bus & other-company drivers remain untouched
  assert.equal(fakeAuth.users.get('chofer_multi')?.disabled, false);
  assert.equal(store.get('access_grants')?.get('chofer_multi')?.active, true);
  assert.equal(fakeAuth.users.get('chofer_other_co')?.disabled, false);
  assert.equal(store.get('access_grants')?.get('chofer_other_co')?.active, true);

  // Bus marked archived
  assert.equal(store.get('buses')?.get('bus_1')?.archived, true);
  assert.equal(store.get('buses')?.get('bus_1')?.purgeAtMs, nowMs + BUS_ARCHIVE_RETENTION_MS);
});

test('restoring a bus does NOT reactivate deactivated choferes and updates picoBusesCiclo', async () => {
  const {db, store} = createInMemoryFirestore({
    companies: {
      comp_a: {id: 'comp_a', companyName: 'Empresa A', picoBusesCiclo: 1},
    },
    buses: {
      bus_1: {
        id: 'bus_1',
        plate: 'ABC-123',
        companyId: 'comp_a',
        archived: true,
        archivedAtMs: 1000,
        purgeAtMs: 2000,
      },
      bus_2: {id: 'bus_2', plate: 'DEF-456', companyId: 'comp_a', archived: false},
    },
    access_grants: {
      chofer_excl: {
        uid: 'chofer_excl',
        role: 'chofer',
        active: false,
        status: 'DISABLED',
        companyId: 'comp_a',
        allowedBusIds: ['bus_1'],
      },
    },
  });

  const restored = await restoreBusAndUpdatePeak(
    {db},
    {
      companyId: 'comp_a',
      busId: 'bus_1',
      actorUid: 'owner_a',
      actorEmail: 'owner@compa.com',
      nowMs: 5000,
    }
  );

  assert.equal(restored.activeBusCount, 2);
  assert.equal(restored.picoBusesCiclo, 2);
  assert.equal(store.get('buses')?.get('bus_1')?.archived, false);
  assert.equal(store.get('buses')?.get('bus_1')?.purgeAtMs, null);
  assert.equal(store.get('companies')?.get('comp_a')?.picoBusesCiclo, 2);

  // Chofer remains deactivated!
  assert.equal(store.get('access_grants')?.get('chofer_excl')?.active, false);
  assert.equal(store.get('access_grants')?.get('chofer_excl')?.status, 'DISABLED');
});

test('daily purge deletes only expired buses within own companyId, removes data & exclusive accounts, writes PII-free audit, and is idempotent', async () => {
  // 2026-06-15 03:15 Lima (08:15 UTC)
  const runNowMs = Date.UTC(2026, 5, 15, 8, 15, 0);
  const expiredPurgeAt = runNowMs - 1000;
  const futurePurgeAt = runNowMs + 5 * 24 * 60 * 60 * 1000;

  const {db, store} = createInMemoryFirestore({
    companies: {
      comp_a: {
        id: 'comp_a',
        companyName: 'Empresa A',
        memberEmails: [
          'owner@a.com',
          'excl-a@chofer.kronos.pe',
          'multi-a@chofer.kronos.pe',
        ],
      },
      comp_b: {
        id: 'comp_b',
        companyName: 'Empresa B',
        memberEmails: ['owner@b.com', 'driver-b@chofer.kronos.pe'],
      },
    },
    buses: {
      bus_expired: {
        id: 'bus_expired',
        plate: 'EXP-111',
        companyId: 'comp_a',
        archived: true,
        archivedAtMs: expiredPurgeAt - BUS_ARCHIVE_RETENTION_MS,
        purgeAtMs: expiredPurgeAt,
      },
      bus_recent_archived: {
        id: 'bus_recent_archived',
        plate: 'REC-222',
        companyId: 'comp_a',
        archived: true,
        archivedAtMs: futurePurgeAt - BUS_ARCHIVE_RETENTION_MS,
        purgeAtMs: futurePurgeAt,
      },
      bus_active: {
        id: 'bus_active',
        plate: 'ACT-333',
        companyId: 'comp_a',
        archived: false,
      },
      bus_b_active: {
        id: 'bus_b_active',
        plate: 'BBB-444',
        companyId: 'comp_b',
        archived: false,
      },
    },
    daily_records: {
      rec_1: {id: 'rec_1', companyId: 'comp_a', busId: 'bus_expired', dni: '12345678'},
      rec_2: {id: 'rec_2', companyId: 'comp_a', busId: 'bus_expired', dni: '87654321'},
      rec_recent: {id: 'rec_recent', companyId: 'comp_a', busId: 'bus_recent_archived'},
      rec_other_co_same_bus_id: {
        id: 'rec_other_co_same_bus_id',
        companyId: 'comp_b',
        busId: 'bus_expired',
      },
    },
    garita_signatures: {
      sig_1: {companyId: 'comp_a', busId: 'bus_expired', date: '2026-05-01'},
      sig_b: {companyId: 'comp_b', busId: 'bus_expired', date: '2026-05-01'},
    },
    scan_audit_events: {
      sa_1: {id: 'sa_1', companyId: 'comp_a', busId: 'bus_expired'},
    },
    bus_audit_events: {
      ba_1: {id: 'ba_1', companyId: 'comp_a', busId: 'bus_expired'},
    },
    access_grants: {
      drv_excl_a: {
        uid: 'drv_excl_a',
        role: 'chofer',
        email: 'excl-a@chofer.kronos.pe',
        active: false,
        companyId: 'comp_a',
        allowedBusIds: ['bus_expired'],
      },
      drv_multi_a: {
        uid: 'drv_multi_a',
        role: 'chofer',
        email: 'multi-a@chofer.kronos.pe',
        active: true,
        companyId: 'comp_a',
        allowedBusIds: ['bus_expired', 'bus_active'],
      },
      drv_b: {
        uid: 'drv_b',
        role: 'chofer',
        email: 'driver-b@chofer.kronos.pe',
        active: true,
        companyId: 'comp_b',
        allowedBusIds: ['bus_b_active'],
      },
    },
  });

  const fakeAuth = createFakeAuth({
    drv_excl_a: {disabled: true},
    drv_multi_a: {disabled: false},
    drv_b: {disabled: false},
  });

  // 1) Before 03:00 Lima -> skipped
  const before3Result = await runBusPurgeTask(
    {auth: fakeAuth.auth, db, arrayRemove: fakeArrayRemove},
    {mode: 'scheduled', nowMs: Date.UTC(2026, 5, 15, 7, 50, 0)}
  );
  assert.equal(before3Result.executed, false);
  assert.equal(before3Result.skippedReason, 'BEFORE_0300_LIMA');
  assert.equal(store.get('buses')?.has('bus_expired'), true);

  // 2) At 03:15 Lima -> runs and deletes ONLY expired bus_expired + its company data + exclusive driver
  const firstRun = await runBusPurgeTask(
    {auth: fakeAuth.auth, db, arrayRemove: fakeArrayRemove},
    {mode: 'scheduled', nowMs: runNowMs}
  );
  assert.equal(firstRun.executed, true);
  assert.equal(firstRun.purgedBuses, 1);
  assert.equal(firstRun.totalDeletedRecords, 2);
  assert.equal(firstRun.totalDeletedSignatures, 1);
  assert.equal(firstRun.totalDeletedDrivers, 1);
  assert.equal(firstRun.lastRun, '2026-06-15');

  assert.equal(store.get('buses')?.has('bus_expired'), false);
  assert.equal(store.get('buses')?.has('bus_recent_archived'), true);
  assert.equal(store.get('buses')?.has('bus_active'), true);

  assert.equal(store.get('daily_records')?.has('rec_1'), false);
  assert.equal(store.get('daily_records')?.has('rec_2'), false);
  assert.equal(store.get('daily_records')?.has('rec_recent'), true);
  // Strict tenant isolation: company B's record is untouched
  assert.equal(store.get('daily_records')?.has('rec_other_co_same_bus_id'), true);
  assert.equal(store.get('garita_signatures')?.has('sig_1'), false);
  assert.equal(store.get('garita_signatures')?.has('sig_b'), true);
  assert.equal(store.get('scan_audit_events')?.has('sa_1'), false);
  assert.equal(store.get('bus_audit_events')?.has('ba_1'), false);

  // Exclusive chofer deleted from Auth, grants, and company.memberEmails
  assert.deepEqual(fakeAuth.deleted, ['drv_excl_a']);
  assert.equal(store.get('access_grants')?.has('drv_excl_a'), false);
  assert.deepEqual(store.get('access_grants')?.get('drv_multi_a')?.allowedBusIds, ['bus_active']);
  assert.deepEqual(store.get('companies')?.get('comp_a')?.memberEmails, [
    'owner@a.com',
    'multi-a@chofer.kronos.pe',
  ]);

  // Audit log created without personal DNI/names
  const audits = [...(store.get('auditoria')?.values() || [])];
  assert.equal(audits.length, 1);
  assert.equal(audits[0].accion, 'BUS_PURGADO');
  assert.equal(audits[0].detalle, 'Purga del bus EXP-111: 2 registros');
  assert.equal(String(audits[0].detalle).includes('12345678'), false);

  // 3) Second scheduled check same Lima day -> idempotent skip
  const secondRunSameDay = await runBusPurgeTask(
    {auth: fakeAuth.auth, db, arrayRemove: fakeArrayRemove},
    {mode: 'scheduled', nowMs: runNowMs + 3600_000}
  );
  assert.equal(secondRunSameDay.executed, false);
  assert.equal(secondRunSameDay.skippedReason, 'ALREADY_RAN_TODAY');

  // 4) Idempotency of purgeSingleBusWithData when bus is already deleted
  const alreadyGone = await purgeSingleBusWithData(
    {auth: fakeAuth.auth, db, arrayRemove: fakeArrayRemove},
    {
      companyId: 'comp_a',
      busId: 'bus_expired',
      actorUid: 'owner_a',
      actorEmail: 'owner@a.com',
      actorRole: 'empresa',
    }
  );
  assert.equal(alreadyGone.purged, false);
  assert.equal(alreadyGone.alreadyGone, true);

  // 5) Status overview reports remaining pending bus accurately
  const status = await getBusPurgeStatus({db}, runNowMs + 3600_000);
  assert.equal(status.lastRun, '2026-06-15');
  assert.equal(status.totalArchivedCount, 1);
  assert.equal(status.expiredCount, 0);
  assert.equal(status.pendingBuses[0].plate, 'REC-222');
  assert.equal(status.pendingBuses[0].daysRemaining, 4);
});
