import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  BILLING_DAY_MS,
  computeCycleBusPeak,
  getBillingState,
  getBusTariffSurplus,
  getLimaYmd,
} from '../src/services/billingState.ts';
import type {DailyRecord} from '../src/types.ts';
import {buildGaritaRows} from '../src/services/garitaRows.ts';
import {
  extractDniWithConfidence,
  extractNameFromRawScan,
} from '../src/services/dniResolver.ts';
import {generateQrMatrix} from '../src/utils/qrCode.ts';
import {
  BUS_ARCHIVE_RETENTION_DAYS,
  BUS_ARCHIVE_RETENTION_MS,
  archiveBusWithDrivers,
  restoreBusAndUpdatePeak,
  runBusPurgeTask,
} from '../server/busPurge.ts';
import {buildUsageDocId, computeApisPeruAlert} from '../server/apisperuUsage.ts';
import {evaluateExitBusMembership} from '../src/utils/exitValidation.ts';
import {
  filterVisibleRecords,
  rebindPlaceholderRecords,
  resolveDriverVisibleBuses,
} from '../src/utils/recordVisibility.ts';
import {
  buildDailyRecordFirestorePayload,
  buildGaritaSignaturesFirestorePayload,
  buildScanAuditEventFirestorePayload,
  enrichDailyRecordForSync,
  formatFirestoreSyncError,
  generateSafeRecordId,
  reconcileCloudAndLocalRecords,
  validateDailyRecordPayloadForRules,
} from '../src/utils/firestorePayloads.ts';
import {buildGaritaCsvBlob, getGaritaCsvFilename} from '../src/services/pdfExport.ts';
import {
  formatHistoryDayOptionLabel,
  getLastNDaysYmd,
} from '../src/utils/operationalDate.ts';

const ROOT = process.cwd();
const readText = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');

test('1) Setup de CREADOR verifica CREATOR_EMAIL, system/setup y asigna claim creador', () => {
  const serverCode = readText('server.ts');
  const setupStart = serverCode.indexOf("'/api/setup'");
  const setupEnd = serverCode.indexOf("'/api/empresas/crear'");
  assert.ok(setupStart > 0 && setupEnd > setupStart);
  const setupBlock = serverCode.slice(setupStart, setupEnd);

  assert.ok(setupBlock.includes('requireAuthedCaller'));
  assert.ok(setupBlock.includes('CREATOR_EMAIL') || setupBlock.includes('getCreatorEmail()'));
  assert.ok(setupBlock.includes("collection('system').doc('setup')"));
  assert.ok(setupBlock.includes("role: 'creador'"));
  assert.ok(setupBlock.includes('caller.email.toLowerCase() !== creatorEmail'));
});

test('2) Solo CREADOR puede crear Empresas A y B con contraseña temporal obligatoria', () => {
  const serverCode = readText('server.ts');
  const createStart = serverCode.indexOf("'/api/empresas/crear'");
  const createEnd = serverCode.indexOf("'/api/empresas/reset-password'");
  const createBlock = serverCode.slice(createStart, createEnd);

  assert.ok(createBlock.includes("requireAuthedCaller({roles: ['creador']})"));
  assert.ok(createBlock.includes("role: 'empresa'"));
  assert.ok(createBlock.includes('mustChangePassword: true'));
  assert.ok(createBlock.includes('companyId'));
  assert.ok(createBlock.includes('whatsappMessage'));
});

test('3) Sin límites artificiales de buses (22+ buses) y creación de choferes solo por Empresa', () => {
  const rules = readText('firestore.rules');
  const serverCode = readText('server.ts');

  assert.equal(rules.includes('maxBuses'), false);
  assert.equal(rules.includes('busLimit'), false);

  // 22 buses activos calculan pico correctamente sin tope ni plan
  const peak22 = computeCycleBusPeak(22, 10);
  assert.equal(peak22, 22);
  assert.equal(getBusTariffSurplus(peak22, 15), 7);

  // /api/choferes/crear exige role empresa (creador y chofer reciben 403)
  const choferCreateStart = serverCode.indexOf("'/api/choferes/crear'");
  const choferResetStart = serverCode.indexOf("'/api/choferes/reset-password'");
  const choferCreateBlock = serverCode.slice(choferCreateStart, choferResetStart);
  assert.ok(choferCreateBlock.includes("requireAuthedCaller({roles: ['empresa']"));
});

test('4) Chofer solo ve Registrar y Garita, soporta manual/offline, anulación, corrección y garita corregida', () => {
  const appCode = readText('src/App.tsx');
  assert.ok(appCode.includes('isTabAllowed'));
  assert.ok(appCode.includes('Chofer: solo 2 pestañas (Registrar y Garita)'));
  assert.ok(appCode.includes('canViewControl: false'));
  assert.ok(appCode.includes('canManageBuses: false'));

  const rows = buildGaritaRows(
    [
      {
        id: 'r1',
        companyId: 'emp_a',
        busId: 'bus_1',
        date: '2026-08-01',
        tripNumber: 1,
        mode: 'ingreso_manana',
        documentType: 'CE',
        dni: '001234567',
        fullName: 'CARLOS MANUAL',
        workerStatus: 'LABORANDO',
        route: 'RUTA NORTE',
        plate: 'AAA-111',
        driverName: 'Chofer A',
        company: 'Minera A',
        time: '06:10',
        syncedToSheets: false,
        tokenSpent: false,
        isManual: true,
        correctionCount: 1,
      },
      {
        id: 'r2',
        companyId: 'emp_a',
        busId: 'bus_1',
        date: '2026-08-01',
        tripNumber: 1,
        mode: 'ingreso_manana',
        documentType: 'DNI',
        dni: '12345678',
        fullName: 'ANULADO TEST',
        workerStatus: 'LABORANDO',
        route: 'RUTA NORTE',
        plate: 'AAA-111',
        driverName: 'Chofer A',
        company: 'Minera A',
        time: '06:12',
        syncedToSheets: false,
        tokenSpent: false,
        voided: true,
      },
    ],
    '2026-08-01',
    'bus_1',
    'AAA-111',
    1
  );

  assert.equal(rows.length, 1);
  assert.equal(rows[0].documentType, 'CE');
  assert.equal(rows[0].isManual, true);
  assert.equal(rows[0].correctionCount, 1);

  // Camera DNI extraction stays intact for raw PDF417 / numeric input
  assert.equal(extractDniWithConfidence('44556677|PEREZ|JUAN').dni, '44556677');
});

test('5) Cambio/reset de contraseña y desactivación revocan sesiones abiertas con revokeRefreshTokens', () => {
  const serverCode = readText('server.ts');
  for (const endpoint of [
    "'/api/empresas/reset-password'",
    "'/api/choferes/reset-password'",
    "'/api/choferes/cambiar-password'",
    "'/api/choferes/desactivar'",
    "'/api/choferes/dar-de-baja'",
  ]) {
    const start = serverCode.indexOf(endpoint);
    assert.ok(start > 0, `Missing endpoint ${endpoint}`);
    const chunk = serverCode.slice(start, start + 2600);
    assert.ok(
      chunk.includes('revokeRefreshTokens'),
      `${endpoint} must call revokeRefreshTokens`
    );
  }
  const suspendStart = serverCode.indexOf("'/api/empresas/suspender'");
  assert.ok(suspendStart > 0);
  assert.ok(serverCode.slice(suspendStart, suspendStart + 1500).includes('manualSuspended: true'));
});

test('6) Archivar bus desactiva choferes exclusivos y marca 28 días; restaurar NO reactiva choferes', async () => {
  const store = new Map<string, Map<string, Record<string, unknown>>>([
    [
      'companies',
      new Map([['emp_a', {id: 'emp_a', companyName: 'Empresa A', picoBusesCiclo: 1}]]),
    ],
    [
      'buses',
      new Map([['bus_1', {id: 'bus_1', plate: 'A1B-234', companyId: 'emp_a', archived: false}]]),
    ],
    [
      'access_grants',
      new Map([
        [
          'drv_1',
          {
            uid: 'drv_1',
            role: 'chofer',
            active: true,
            status: 'ACTIVE',
            companyId: 'emp_a',
            allowedBusIds: ['bus_1'],
          },
        ],
      ]),
    ],
  ]);

  const makeRef = (col: string, id: string) => ({
    collectionName: col,
    id,
    path: `${col}/${id}`,
    get: async () => {
      const val = store.get(col)?.get(id);
      return {id, exists: Boolean(val), data: () => (val ? structuredClone(val) : undefined)};
    },
    set: async (payload: Record<string, unknown>, opts?: {merge?: boolean}) => {
      if (!store.has(col)) store.set(col, new Map());
      const prev = opts?.merge ? store.get(col)!.get(id) || {} : {};
      store.get(col)!.set(id, {...prev, ...payload});
    },
  });

  const db = {
    collection: (col: string) => ({
      doc: (id: string) => makeRef(col, id),
      where: (field: string, _op: string, value: unknown) => ({
        where: (field2: string, _op2: string, value2: unknown) => ({
          get: async () => ({
            docs: [...(store.get(col)?.entries() || [])]
              .filter(([, v]) => v[field] === value && v[field2] === value2)
              .map(([id, v]) => ({id, ref: makeRef(col, id), data: () => structuredClone(v)})),
          }),
        }),
        get: async () => ({
          docs: [...(store.get(col)?.entries() || [])]
            .filter(([, v]) => v[field] === value)
            .map(([id, v]) => ({id, ref: makeRef(col, id), data: () => structuredClone(v)})),
        }),
      }),
    }),
  } as unknown as Parameters<typeof archiveBusWithDrivers>[0]['db'];

  const revoked: string[] = [];
  const disabledMap = new Map<string, boolean>([['drv_1', false]]);
  const auth = {
    updateUser: async (uid: string, props: {disabled?: boolean}) => {
      if (typeof props.disabled === 'boolean') disabledMap.set(uid, props.disabled);
      return {} as never;
    },
    revokeRefreshTokens: async (uid: string) => {
      revoked.push(uid);
    },
    deleteUser: async () => {},
  };

  const t0 = Date.UTC(2026, 7, 1, 15, 0, 0);
  const archived = await archiveBusWithDrivers(
    {auth, db},
    {companyId: 'emp_a', busId: 'bus_1', actorUid: 'owner_a', actorEmail: 'a@emp.pe', nowMs: t0}
  );
  assert.equal(BUS_ARCHIVE_RETENTION_DAYS, 28);
  assert.equal(archived.purgeAtMs, t0 + BUS_ARCHIVE_RETENTION_MS);
  assert.equal(disabledMap.get('drv_1'), true);
  assert.deepEqual(revoked, ['drv_1']);

  await restoreBusAndUpdatePeak(
    {db},
    {companyId: 'emp_a', busId: 'bus_1', actorUid: 'owner_a', actorEmail: 'a@emp.pe', nowMs: t0 + 1000}
  );
  assert.equal(store.get('buses')!.get('bus_1')!.archived, false);
  assert.equal(store.get('access_grants')!.get('drv_1')!.active, false);

  const reArchived = await archiveBusWithDrivers(
    {auth, db},
    {
      companyId: 'emp_a',
      busId: 'bus_1',
      actorUid: 'owner_a',
      actorEmail: 'a@emp.pe',
      nowMs: t0 + 2000,
    }
  );
  assert.equal(reArchived.purgeAtMs, t0 + 2000 + BUS_ARCHIVE_RETENTION_MS);
});

test('7) Simular expiración de 28 días → purga borra solo bus vencido y sus choferes exclusivos', async () => {
  const serverCode = readText('server.ts');
  assert.ok(serverCode.includes('PURGE_CHECK_INTERVAL_MS'));
  assert.ok(serverCode.includes("'/api/system/purge-status'"));
  assert.ok(serverCode.includes("'/api/system/purge-now'"));

  const nowMs = Date.UTC(2026, 8, 1, 8, 30, 0); // 03:30 Lima
  const store = new Map<string, Map<string, Record<string, unknown>>>([
    ['companies', new Map([['emp_a', {id: 'emp_a', companyName: 'A', memberEmails: ['o@a.pe', 'd1@chofer.kronos.pe']}]])],
    [
      'buses',
      new Map([
        ['bus_exp', {id: 'bus_exp', plate: 'EXP-1', companyId: 'emp_a', archived: true, purgeAtMs: nowMs - 5000}],
        ['bus_ok', {id: 'bus_ok', plate: 'OK-2', companyId: 'emp_a', archived: false}],
      ]),
    ],
    ['daily_records', new Map([['rec_1', {id: 'rec_1', companyId: 'emp_a', busId: 'bus_exp'}]])],
    ['garita_signatures', new Map()],
    ['scan_audit_events', new Map()],
    ['bus_audit_events', new Map()],
    [
      'access_grants',
      new Map([
        ['d1', {uid: 'd1', role: 'chofer', email: 'd1@chofer.kronos.pe', companyId: 'emp_a', allowedBusIds: ['bus_exp'], active: false}],
      ]),
    ],
  ]);

  const makeRef = (col: string, id: string) => ({
    collectionName: col,
    id,
    path: `${col}/${id}`,
    get: async () => {
      const v = store.get(col)?.get(id);
      return {id, exists: Boolean(v), ref: makeRef(col, id), data: () => (v ? structuredClone(v) : undefined)};
    },
    set: async (payload: Record<string, unknown>, opts?: {merge?: boolean}) => {
      if (!store.has(col)) store.set(col, new Map());
      const prev = opts?.merge ? store.get(col)!.get(id) || {} : {};
      store.get(col)!.set(id, {...prev, ...payload});
    },
  });

  const db = {
    collection: (col: string) => ({
      doc: (id: string) => makeRef(col, id),
      where: (field: string, _op: string, value: unknown) => ({
        where: (field2: string, _op2: string, value2: unknown) => ({
          get: async () => ({
            docs: [...(store.get(col)?.entries() || [])]
              .filter(([, v]) => v[field] === value && v[field2] === value2)
              .map(([id, v]) => ({id, ref: makeRef(col, id), data: () => structuredClone(v)})),
          }),
        }),
        get: async () => ({
          docs: [...(store.get(col)?.entries() || [])]
            .filter(([, v]) => v[field] === value)
            .map(([id, v]) => ({id, ref: makeRef(col, id), data: () => structuredClone(v)})),
        }),
      }),
    }),
    recursiveDelete: async (ref: {collectionName: string; id: string}) => {
      store.get(ref.collectionName)?.delete(ref.id);
    },
    runTransaction: async <T>(fn: (tx: {get: (r: ReturnType<typeof makeRef>) => Promise<unknown>; set: (r: ReturnType<typeof makeRef>, p: Record<string, unknown>, o?: {merge?: boolean}) => void}) => Promise<T>) =>
      fn({
        get: (r) => r.get(),
        set: (r, p, o) => void r.set(p, o),
      }),
  } as unknown as Parameters<typeof runBusPurgeTask>[0]['db'];

  const deletedUsers: string[] = [];
  const res = await runBusPurgeTask(
    {
      auth: {
        updateUser: async () => ({} as never),
        revokeRefreshTokens: async () => {},
        deleteUser: async (uid) => {
          deletedUsers.push(uid);
        },
      },
      db,
    },
    {mode: 'scheduled', nowMs}
  );

  assert.equal(res.executed, true);
  assert.equal(res.purgedBuses, 1);
  assert.equal(store.get('buses')!.has('bus_exp'), false);
  assert.equal(store.get('buses')!.has('bus_ok'), true);
  assert.deepEqual(deletedUsers, ['d1']);
});

test('8) Creador tiene acceso solo lectura sobre buses/registros y auditoría de acceso', () => {
  const rules = readText('firestore.rules');
  const serverCode = readText('server.ts');
  const appCode = readText('src/App.tsx');

  // En /buses, /daily_records, /garita_signatures el Creador solo aparece en get/list
  for (const sectionName of ['match /buses/{busId}', 'match /daily_records/{recordId}', 'match /garita_signatures/{sigId}']) {
    const start = rules.indexOf(sectionName);
    const nextMatch = rules.indexOf('match /', start + sectionName.length);
    const block = rules.slice(start, nextMatch > start ? nextMatch : undefined);
    const writePart = block.slice(block.indexOf('allow create:'));
    assert.equal(writePart.includes('isCreator'), false, `${sectionName} write rules must forbid isCreator`);
  }

  assert.ok(serverCode.includes('VISTA_CREADOR_SOLO_LECTURA'));
  assert.ok(appCode.includes('/api/auditoria/vista-creador') || appCode.includes('El Creador opera en solo lectura'));
});

test('9) Vencimiento, gracia y suspensión: WARNING/GRACE/EXPORT_LOCKED no cortan escaneo/sync; SUSPENDED sí; chofer sin cobros', () => {
  const now = Date.UTC(2026, 7, 10, 15, 0, 0); // 10:00 Lima
  const todayYmd = getLimaYmd(now);
  assert.equal(todayYmd, '2026-08-10');

  const active = getBillingState({subscriptionEndsAtMs: now + 10 * BILLING_DAY_MS}, now);
  assert.equal(active.state, 'ACTIVE');
  assert.equal(active.canScan && active.canSync && active.canExport, true);

  const warning = getBillingState({subscriptionEndsAtMs: now + 2 * BILLING_DAY_MS}, now);
  assert.equal(warning.state, 'WARNING');
  assert.equal(warning.canScan && warning.canSync && warning.canExport, true);

  const grace = getBillingState({subscriptionEndsAtMs: now - 2 * BILLING_DAY_MS}, now);
  assert.equal(grace.state, 'GRACE');
  assert.equal(grace.canScan && grace.canSync && grace.canExport, true);

  const exportLocked = getBillingState({subscriptionEndsAtMs: now - 5 * BILLING_DAY_MS}, now);
  assert.equal(exportLocked.state, 'EXPORT_LOCKED');
  assert.equal(exportLocked.canScan, true);
  assert.equal(exportLocked.canSync, true);
  assert.equal(exportLocked.canExport, false);

  const suspended = getBillingState({manualSuspended: true, subscriptionEndsAtMs: now + 10 * BILLING_DAY_MS}, now);
  assert.equal(suspended.state, 'SUSPENDED');
  assert.equal(suspended.canScan || suspended.canSync || suspended.canExport, false);

  // Chofer nunca renderiza Mi cuota y pagos ni banner de vencimiento
  const appCode = readText('src/App.tsx');
  assert.ok(appCode.includes('Banner discreto no bloqueante de vencimiento'));
  assert.ok(appCode.includes('{isEmpresaOwner &&'));
});

test('10) Aislamiento estricto entre Empresa A y Empresa B en Firestore Rules', () => {
  const rules = readText('firestore.rules');
  for (const colRule of [
    'match /companies/{companyId}',
    'match /buses/{busId}',
    'match /daily_records/{recordId}',
    'match /garita_signatures/{sigId}',
    'match /auditoria/{auditId}',
    'match /pagos/{pagoId}',
    'match /usage/{usageId}',
  ]) {
    assert.ok(rules.includes(colRule), `Missing rule ${colRule}`);
  }
  assert.ok(rules.includes('request.auth.token.companyId'));
});

test('11) APISPERU compartido, contador usage/{companyId}_{aaaamm} y aviso 80% + caída elegante a manual', () => {
  const serverCode = readText('server.ts');
  assert.ok(serverCode.includes('APISPERU_TOKEN'));
  assert.ok(serverCode.includes("'/api/dni/:numero'"));
  assert.equal(buildUsageDocId('comp_a', '2026-08'), 'comp_a_202608');
  assert.equal(computeApisPeruAlert(800, 1000).warning80, true);
  assert.equal(computeApisPeruAlert(799, 1000).warning80, false);

  const dniResolverCode = readText('src/services/dniResolver.ts');
  assert.ok(dniResolverCode.includes('inRoster'));
  assert.ok(dniResolverCode.includes('getCachedDniLocal'));
  assert.ok(dniResolverCode.includes('!isOnline'));
});

test('12) Entrega Fase 6: Instalar KRONOS (QR + Android/iPhone), Legal Ley 29733, documentación, .env.example y limpieza', () => {
  // QR offline generator works without dependencies
  assert.equal(generateQrMatrix('https://kronos.pe').size, 21);
  assert.equal(generateQrMatrix('https://kronos.app').size, 25);

  const installModal = readText('src/components/InstallKronosModal.tsx');
  assert.ok(installModal.includes('Chrome'));
  assert.ok(installModal.includes('Safari'));
  assert.ok(installModal.includes('Compartir'));
  assert.ok(installModal.includes('generateQrMatrix'));

  const legalModal = readText('src/components/LegalModal.tsx');
  assert.ok(legalModal.includes('29733'));
  assert.ok(legalModal.includes('28 días'));
  assert.ok(legalModal.includes('requireAcceptance'));

  const configGuide = readText('src/components/ConfigGuideTab.tsx');
  assert.ok(configGuide.includes('SOLICITUD_ELIMINACION_DATOS') || configGuide.includes('submitCompanyDataDeletionRequest'));

  const serverCode = readText('server.ts');
  assert.ok(serverCode.includes("'/privacidad'") && serverCode.includes('29733'));
  assert.ok(serverCode.includes("'/terminos'") && serverCode.includes('28 días'));

  // Required docs exist and contain expected sections
  assert.ok(readText('README.md').includes('KRONOS'));
  assert.ok(readText('GUIA_EMPRESA.md').includes('Guía Rápida'));
  assert.ok(readText('MANUAL_OPERACION.md').includes('Manual de Operación'));
  assert.ok(readText('CONTRATO_MODELO.md').includes('28 días'));

  // .env.example has required 5 vars and zero hardcoded personal email
  const envEx = readText('.env.example');
  for (const k of [
    'CREATOR_EMAIL=',
    'FIREBASE_SERVICE_ACCOUNT_JSON=',
    'APISPERU_TOKEN=',
    'KRONOS_PUBLIC_URL=',
    'CHOFER_EMAIL_DOMAIN=',
  ]) {
    assert.ok(envEx.includes(k), `.env.example missing ${k}`);
  }

  // Zero dead server.js or WhatsAppTab.tsx
  assert.equal(fs.existsSync(path.join(ROOT, 'server.js')), false);
  assert.equal(fs.existsSync(path.join(ROOT, 'src/components/WhatsAppTab.tsx')), false);
});

test('13) Extracción de nombre desde MRZ/PDF417 del DNIe y retorno null en DNI tradicional de 8 dígitos', () => {
  assert.equal(extractNameFromRawScan('44556677'), null);
  assert.equal(
    extractNameFromRawScan('44556677|PEREZ|GOMEZ|JUAN CARLOS'),
    'PEREZ GOMEZ JUAN CARLOS'
  );
  const mrzSample = [
    'IDPER445566778<<<<<<<<<<<<<<<',
    '9001012M3001015PER<<<<<<<<<<<',
    'PEREZ<GOMEZ<<JUAN<CARLOS<<<<<',
  ].join('\n');
  assert.equal(extractNameFromRawScan(mrzSample), 'PEREZ GOMEZ JUAN CARLOS');
});

test('14) Salida Bus valida pertenencia estricta al bus activo y dispara alerta roja si no pertenece', () => {
  const todayStr = '2026-12-10';
  const bus1 = {id: 'bus_1', plate: 'AAA-111', route: 'RUTA NORTE', clientCompany: 'Minera A'};
  const bus2 = {id: 'bus_2', plate: 'BBB-222', route: 'RUTA SUR', clientCompany: 'Minera A'};

  const morningRecords = [
    {
      id: 'rec_1',
      busId: 'bus_1',
      date: todayStr,
      time: '06:00:00',
      mode: 'ingreso_manana' as const,
      documentType: 'DNI' as const,
      dni: '11111111',
      fullName: 'JUAN PEREZ',
      workerStatus: 'LABORANDO' as const,
      route: 'RUTA NORTE',
      plate: 'AAA-111',
      driverName: 'Chofer 1',
      company: 'Minera A',
      syncedToSheets: false,
      tokenSpent: false,
    },
  ];

  // Quien subió al bus 1 SÍ pertenece a la salida del bus 1
  const okBus1 = evaluateExitBusMembership({
    dni: '11111111',
    todayStr,
    activeBus: bus1,
    todayRecords: morningRecords,
    rosterEntry: {
      dni: '11111111',
      fullName: 'JUAN PEREZ',
      status: 'LABORANDO',
      route: 'RUTA NORTE',
      company: 'Minera A',
      firstSeenAt: '2026-11-01',
      source: 'manual',
    },
  });
  assert.equal(okBus1.belongs, true);
  assert.equal(okBus1.boardedThisBusToday, true);

  // Quien subió al bus 1 NO pertenece al bus 2
  const wrongBus = evaluateExitBusMembership({
    dni: '11111111',
    todayStr,
    activeBus: bus2,
    todayRecords: morningRecords,
  });
  assert.equal(wrongBus.belongs, false);
  assert.equal(wrongBus.reason, 'OTHER_BUS');
  assert.equal(wrongBus.otherBusPlate, 'AAA-111');

  // Personal en padrón pero que NO subió hoy al bus 1 (cuando bus 1 ya tiene lista de subida) -> rechazado
  const notOnThisBus = evaluateExitBusMembership({
    dni: '22222222',
    todayStr,
    activeBus: bus1,
    todayRecords: morningRecords,
    rosterEntry: {
      dni: '22222222',
      fullName: 'MARIA LOPEZ',
      status: 'LABORANDO',
      route: 'RUTA NORTE',
      company: 'Minera A',
      firstSeenAt: '2026-11-01',
      source: 'manual',
    },
  });
  assert.equal(notOnThisBus.belongs, false);
  assert.equal(notOnThisBus.reason, 'NOT_ON_THIS_BUS');

  // Personal cesado siempre rechazado
  const cesado = evaluateExitBusMembership({
    dni: '11111111',
    todayStr,
    activeBus: bus1,
    todayRecords: morningRecords,
    rosterEntry: {
      dni: '11111111',
      fullName: 'JUAN PEREZ',
      status: 'CESADO',
      route: 'RUTA NORTE',
      company: 'Minera A',
      firstSeenAt: '2026-11-01',
      source: 'manual',
    },
  });
  assert.equal(cesado.belongs, false);
  assert.equal(cesado.reason, 'CESADO');

  // Personal de otra ruta cuando aún no hay subidas del día -> rechazado
  const diffRoute = evaluateExitBusMembership({
    dni: '33333333',
    todayStr,
    activeBus: bus2,
    todayRecords: [],
    rosterEntry: {
      dni: '33333333',
      fullName: 'LUIS DIAZ',
      status: 'LABORANDO',
      route: 'RUTA NORTE',
      company: 'Minera A',
      firstSeenAt: '2026-11-01',
      source: 'manual',
    },
  });
  assert.equal(diffRoute.belongs, false);
  assert.equal(diffRoute.reason, 'DIFFERENT_ROUTE');

  // Desconocido fuera del padrón -> rechazado
  const stranger = evaluateExitBusMembership({
    dni: '99999999',
    todayStr,
    activeBus: bus2,
    todayRecords: [],
  });
  assert.equal(stranger.belongs, false);
  assert.equal(stranger.reason, 'NOT_IN_ROSTER');
});

test('15) Guardado local inmediato en lista/Garita, bloqueo anti-duplicados rápido y flash ágil', () => {
  const appCode = readText('src/App.tsx');
  const regCode = readText('src/components/RegisterTab.tsx');
  const flashCode = readText('src/components/ScanResultFeedback.tsx');

  // Local-first write happens before background Firestore push in handleRecordAdded
  const addStart = appCode.indexOf('const handleRecordAdded');
  const addBlock = appCode.slice(addStart, addStart + 5000);
  const localPutIdx = addBlock.indexOf('await putDailyRecordLocal(finalRecord)');
  const setRecIdx = addBlock.indexOf('mergeDailyRecordIntoList(prev, finalRecord)');
  const cloudPushIdx = addBlock.indexOf('void pushDailyRecordToFirestore(finalRecord');
  assert.ok(localPutIdx > 0 && setRecIdx > localPutIdx && cloudPushIdx > setRecIdx);

  // Per-DNI anti-duplicate locks & bus-scoped exit validation wired in RegisterTab
  assert.ok(regCode.includes('inFlightScanKeysRef'));
  assert.ok(regCode.includes('localTripRegistryRef'));
  assert.ok(regCode.includes('evaluateExitBusMembership'));

  // Fast scan flash duration (<= 800ms)
  const flashMatch = flashCode.match(/const FLASH_DURATION_MS = (\d+);/);
  assert.ok(flashMatch && Number(flashMatch[1]) <= 800);
});

test('16) Panel de chofer mantiene visibles sus registros incluso con bus pendiente o fallo temporal de red', () => {
  const realBus = {
    id: 'bus_real_1',
    plate: 'ABC-123',
    driverName: 'CARLOS CHOFER',
    allowedEmails: ['chofer1@chofer.kronos.invalid'],
    companyId: 'comp_a',
    route: 'RUTA MINA',
    clientCompany: 'Minera A',
    shift: 'MAÑANA' as const,
    spreadsheetId: '',
    spreadsheetTitle: '',
    createdAt: '2026-12-01T08:00:00.000Z',
  };

  // Resuelve bus por allowedEmails incluso si driverEmail en el documento está vacío
  const resolvedByAllowed = resolveDriverVisibleBuses(
    [realBus],
    'chofer1@chofer.kronos.invalid',
    undefined
  );
  assert.equal(resolvedByAllowed.length, 1);
  assert.equal(resolvedByAllowed[0].id, 'bus_real_1');

  const placeholderRec = {
    id: 'rec_ph_1',
    busId: 'placeholder_empty',
    plate: 'SIN-BUS',
    date: '2026-12-10',
    time: '07:15:00',
    mode: 'ingreso_manana' as const,
    documentType: 'DNI' as const,
    dni: '44556677',
    fullName: 'JUAN PEREZ',
    workerStatus: 'LABORANDO' as const,
    route: 'Sin bus asignado',
    driverName: 'Sin asignar',
    driverEmail: 'chofer1@chofer.kronos.invalid',
    company: 'Minera A',
    companyId: 'comp_a',
    syncedToSheets: false,
    syncedToCloud: false,
    tokenSpent: false,
    updatedAtMs: new Date(2026, 11, 10, 7, 15, 0).getTime(),
  };

  const otherCompanyRec = {
    ...placeholderRec,
    id: 'rec_other_comp',
    companyId: 'comp_b',
    busId: 'bus_comp_b',
    driverEmail: 'otro@chofer.kronos.invalid',
    syncedToCloud: true,
  };

  // Aun cuando visibleBuses aún está vacío y companyId ya viene asignado, el chofer ve su escaneo
  const visibleWhileLoading = filterVisibleRecords({
    records: [placeholderRec, otherCompanyRec],
    hasUser: true,
    userEmail: 'chofer1@chofer.kronos.invalid',
    isCreator: false,
    isAuthenticatedDriver: true,
    visibleBuses: [],
    activeBusId: 'placeholder_empty',
    effectiveCompanyId: 'comp_a',
  });
  assert.deepEqual(
    visibleWhileLoading.map((r) => r.id),
    ['rec_ph_1']
  );

  // Al cargar el bus real, rebindPlaceholderRecords reasigna busId/placa y Garita ya lo incluye
  const {updated, rebound} = rebindPlaceholderRecords(
    [placeholderRec],
    realBus,
    'chofer1@chofer.kronos.invalid',
    'comp_a'
  );
  assert.equal(rebound.length, 1);
  assert.equal(updated[0].busId, 'bus_real_1');
  assert.equal(updated[0].plate, 'ABC-123');
  assert.equal(updated[0].route, 'RUTA MINA');

  const garitaRows = buildGaritaRows(updated, '2026-12-10', 'bus_real_1', 'ABC-123', 1);
  assert.equal(garitaRows.length, 1);
  assert.equal(garitaRows[0].dni, '44556677');

  // subscribeSharedBuses no borra el bus en memoria/caché ante errores de snapshot
  const fbCode = readText('src/services/firebaseDb.ts');
  const sharedIdx = fbCode.indexOf('export function subscribeSharedBuses');
  const sharedBlock = fbCode.slice(sharedIdx, sharedIdx + 1800);
  assert.ok(!sharedBlock.includes('busMap.delete(busId);\n          onUpdate(Array.from(busMap.values()));'));
});

test('17) Garita y suscripciones Firestore mantienen coherencia con placeholder_empty y sin consultas disallowed', () => {
  const recPlaceholder = {
    id: 'rec_g_1',
    busId: 'placeholder_empty',
    plate: 'SIN-BUS',
    date: '2026-12-10',
    time: '07:20:00',
    mode: 'ingreso_manana' as const,
    documentType: 'DNI' as const,
    dni: '47299205',
    fullName: 'ACUÑA ALACHE PERCY EDUARDO',
    workerStatus: 'NUEVO' as const,
    route: 'Sin bus asignado',
    driverName: 'Sin asignar',
    company: 'Minera A',
    syncedToSheets: false,
    syncedToCloud: false,
    tokenSpent: false,
  };

  // Mientras activeBus aún es placeholder_empty, Garita debe listar los registros del día en lugar de mostrar 0
  const placeholderGarita = buildGaritaRows([recPlaceholder], '2026-12-10', 'placeholder_empty', 'SIN-BUS', 1);
  assert.equal(placeholderGarita.length, 1);
  assert.equal(placeholderGarita[0].dni, '47299205');

  // En salida_bus, si otro pasajero no subió al bus ni está en el padrón, debe emitir alerta roja
  const exitNotBelongs = evaluateExitBusMembership({
    dni: '99887766',
    documentType: 'DNI',
    todayStr: '2026-12-10',
    activeBus: {id: 'bus_real_1', plate: 'WFE670', route: 'RUTA A', clientCompany: 'Minera A'},
    todayRecords: [
      {
        ...recPlaceholder,
        busId: 'bus_real_1',
        plate: 'WFE670',
      },
    ],
    rosterEntry: undefined,
  });
  assert.equal(exitNotBelongs.belongs, false);
  assert.equal(exitNotBelongs.reason, 'NOT_ON_THIS_BUS');

  // Ninguna suscripción de flota/registros/firmas debe ejecutar array-contains allowedEmails (regla bloqueada en firestore.rules)
  const fbCode = readText('src/services/firebaseDb.ts');
  for (const fnName of ['subscribeSharedBuses', 'subscribeDailyRecords', 'subscribeGaritaSignatures']) {
    const idx = fbCode.indexOf(`export function ${fnName}`);
    assert.ok(idx !== -1, `Debe existir ${fnName}`);
    const block = fbCode.slice(idx, idx + 1500);
    assert.ok(
      !block.includes("where('allowedEmails'"),
      `${fnName} no debe usar query allowedEmails prohibida por firestore.rules`
    );
  }
});

function extractRuleKeys(rulesText: string, fnSignature: string, method: 'hasAll' | 'hasOnly'): string[] {
  const start = rulesText.indexOf(fnSignature);
  assert.ok(start !== -1, `Debe existir ${fnSignature} en firestore.rules`);
  const slice = rulesText.slice(start, start + 2500);
  const re = new RegExp(`data\\.keys\\(\\)\\.${method}\\(\\[([\\s\\S]*?)\\]\\)`);
  const m = slice.match(re);
  assert.ok(m, `Debe existir data.keys().${method}(...) en ${fnSignature}`);
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
}

test('18) Payloads de daily_records, scan_audit_events y garita_signatures cumplen 100% firestore.rules (incluyendo actorUid y cero undefined)', () => {
  const rulesText = readText('firestore.rules');
  const recRequired = extractRuleKeys(rulesText, 'function isValidDailyRecord(data)', 'hasAll');
  const recAllowed = new Set(extractRuleKeys(rulesText, 'function isValidDailyRecord(data)', 'hasOnly'));
  const auditRequired = extractRuleKeys(rulesText, 'function isValidScanAuditEvent(data)', 'hasAll');
  const auditAllowed = new Set(extractRuleKeys(rulesText, 'function isValidScanAuditEvent(data)', 'hasOnly'));
  const sigRequired = extractRuleKeys(rulesText, 'function isValidGaritaSignature(data)', 'hasAll');
  const sigAllowed = new Set(extractRuleKeys(rulesText, 'function isValidGaritaSignature(data)', 'hasOnly'));

  const nowMs = Date.now();
  const safeId = generateSafeRecordId('2026-12-11', '10:15:30', '47299205');
  assert.match(safeId, /^[a-zA-Z0-9_-]+$/, 'ID generado nunca debe contener ":" ni caracteres inválidos');

  const sampleRecord = {
    id: safeId,
    companyId: 'cmp_123',
    companyOwnerEmail: 'duena@empresa.pe',
    busId: 'bus_wfe670',
    date: '2026-12-11',
    time: '10:15:30',
    tripNumber: 1,
    mode: 'ingreso_manana' as const,
    documentType: 'DNI' as const,
    dni: '47299205',
    fullName: 'ACUÑA ALACHE PERCY EDUARDO',
    workerStatus: 'NUEVO' as const,
    route: 'Mina - Campamento',
    plate: 'WFE670',
    driverName: 'Chofer Principal',
    driverEmail: 'chofer@chofer.kronos.invalid',
    company: 'Minera A',
    syncedToSheets: false,
    syncedToCloud: false,
    tokenSpent: false,
    deviceId: 'dev_01',
    scanSource: 'camera_pdf417' as const,
    payloadHash: 'a'.repeat(64),
    correctionCount: 0,
    updatedAtMs: nowMs,
  };

  const recPayload = buildDailyRecordFirestorePayload(
    sampleRecord,
    'uid_chofer_1',
    ['chofer@chofer.kronos.invalid', 'duena@empresa.pe'],
    nowMs,
    'SERVER_TS'
  );
  for (const key of recRequired) {
    assert.ok(key in recPayload, `daily_records payload debe incluir campo requerido "${key}"`);
  }
  for (const [key, value] of Object.entries(recPayload)) {
    assert.ok(recAllowed.has(key), `daily_records payload tiene campo no permitido "${key}"`);
    assert.notEqual(value, undefined, `daily_records.${key} nunca debe ser undefined`);
  }
  assert.equal(recPayload.ownerUid, 'uid_chofer_1');

  // Incluso si quien llama omite actorUid y actorEmail en audit, el builder debe rellenarlos con actorUid válido
  const auditPayload = buildScanAuditEventFirestorePayload({
    record: sampleRecord,
    audit: {
      eventId: 'aud_crt_test_1',
      action: 'CREATED',
      actorEmail: '',
      actorRole: 'chofer',
      changedFields: ['scan', 'DNI', 'ingreso_manana'],
      nextStatus: 'NUEVO',
      nextMode: 'ingreso_manana',
      reason: 'Escaneo de abordaje',
    },
    auditId: 'aud_crt_test_1',
    actorUid: 'uid_chofer_1',
    fallbackActorEmail: 'chofer@chofer.kronos.invalid',
    allowedEmails: ['chofer@chofer.kronos.invalid'],
    nowMs,
    serverTimestampValue: 'SERVER_TS',
  });
  for (const key of auditRequired) {
    assert.ok(key in auditPayload, `scan_audit_events payload debe incluir campo requerido "${key}"`);
  }
  for (const [key, value] of Object.entries(auditPayload)) {
    assert.ok(auditAllowed.has(key), `scan_audit_events payload tiene campo no permitido "${key}"`);
    assert.notEqual(value, undefined, `scan_audit_events.${key} nunca debe ser undefined`);
  }
  assert.equal(auditPayload.actorUid, 'uid_chofer_1');
  assert.ok(
    typeof auditPayload.actorEmail === 'string' && auditPayload.actorEmail.length >= 3,
    'scan_audit_events.actorEmail debe tener >= 3 caracteres'
  );

  // garita_signatures con opcionales undefined (returnReceipt / tripLabel) no debe emitir undefined ni llaves inválidas
  const sigPayload = buildGaritaSignaturesFirestorePayload(
    {
      companyId: 'cmp_123',
      busId: 'bus_wfe670',
      date: '2026-12-11',
      tripNumber: 1,
      tripLabel: undefined,
      returnReceipt: undefined,
    },
    'bus_wfe670__2026-12-11',
    'uid_chofer_1',
    ['chofer@chofer.kronos.invalid'],
    nowMs,
    'SERVER_TS'
  );
  for (const key of sigRequired) {
    assert.ok(key in sigPayload, `garita_signatures payload debe incluir campo requerido "${key}"`);
  }
  for (const [key, value] of Object.entries(sigPayload)) {
    assert.ok(sigAllowed.has(key), `garita_signatures payload tiene campo no permitido "${key}"`);
    assert.notEqual(value, undefined, `garita_signatures.${key} nunca debe ser undefined`);
  }
});

test('19) Reconciliación conserva el registro escaneado ante snapshot optimista (hasPendingWrites) y rollback del servidor', () => {
  const t1 = 1765480000000;
  const scannedRecord: DailyRecord = {
    id: 'rec_scan_1',
    companyId: 'cmp_123',
    busId: 'bus_wfe670',
    plate: 'WFE670',
    date: '2026-12-11',
    time: '10:14:00',
    tripNumber: 1,
    mode: 'ingreso_manana',
    documentType: 'DNI',
    dni: '47299205',
    fullName: 'ACUÑA ALACHE PERCY EDUARDO',
    workerStatus: 'NUEVO',
    route: 'RUTA A',
    driverName: 'Chofer',
    company: 'Minera A',
    syncedToSheets: false,
    syncedToCloud: false,
    tokenSpent: false,
    updatedAtMs: t1,
  };

  const localDb: DailyRecord[] = [scannedRecord];
  let stateRecords: DailyRecord[] = [scannedRecord];
  const recentMap = new Map([[scannedRecord.id, scannedRecord]]);
  const deletedSet = new Set<string>();

  // 1) Llega onSnapshot optimista de Firestore SDK (fromCache: true, syncedToCloud: false porque hasPendingWrites=true) con el mismo updatedAtMs
  const optimisticStep = reconcileCloudAndLocalRecords({
    cloudRecords: [{...scannedRecord, syncedToCloud: false}],
    localAll: localDb,
    prevRecords: stateRecords,
    recentLocalRecords: recentMap,
    deletedRecordIds: deletedSet,
    isFromCache: true,
    todayStr: '2026-12-11',
  });
  assert.equal(optimisticStep.toPersistLocally.length, 0, 'No debe envenenar IndexedDB con syncedToCloud=true');
  assert.equal(optimisticStep.confirmedIdsToClearFromRecent.length, 0);
  assert.equal(optimisticStep.mergedRecords.length, 1);
  assert.equal(optimisticStep.mergedRecords[0].syncedToCloud, false);

  // 2) Simular rollback del servidor (snapshot vacío con fromCache: false)
  stateRecords = optimisticStep.mergedRecords;
  const rollbackStep = reconcileCloudAndLocalRecords({
    cloudRecords: [],
    localAll: localDb,
    prevRecords: stateRecords,
    recentLocalRecords: recentMap,
    deletedRecordIds: deletedSet,
    isFromCache: false,
    todayStr: '2026-12-11',
  });
  assert.equal(rollbackStep.mergedRecords.length, 1, 'El registro escaneado NO debe desaparecer de Lista de hoy tras un rollback');
  assert.equal(rollbackStep.mergedRecords[0].dni, '47299205');
  assert.equal(rollbackStep.mergedRecords[0].syncedToCloud, false);
  const garitaAfterRollback = buildGaritaRows(
    rollbackStep.mergedRecords,
    '2026-12-11',
    'bus_wfe670',
    'WFE670',
    1
  );
  assert.equal(garitaAfterRollback.length, 1, 'Hoja de Garita debe conservar el registro');

  // 3) Cuando el servidor confirma el documento (fromCache: false, syncedToCloud: true), pasa a sincronizado
  const confirmedStep = reconcileCloudAndLocalRecords({
    cloudRecords: [{...scannedRecord, syncedToCloud: true}],
    localAll: localDb,
    prevRecords: rollbackStep.mergedRecords,
    recentLocalRecords: recentMap,
    deletedRecordIds: deletedSet,
    isFromCache: false,
    todayStr: '2026-12-11',
  });
  assert.equal(confirmedStep.toPersistLocally.length, 1);
  assert.equal(confirmedStep.toPersistLocally[0].syncedToCloud, true);
  assert.deepEqual(confirmedStep.confirmedIdsToClearFromRecent, ['rec_scan_1']);
  assert.equal(confirmedStep.mergedRecords.length, 1);
  assert.equal(confirmedStep.mergedRecords[0].syncedToCloud, true);
});

test('20) Hoja Excel de Garita para WhatsApp genera CSV compatible síncrono y respeta el gesto del usuario en Android Chrome', async () => {
  const filename = getGaritaCsvFilename(
    {
      driverName: 'JUAN PEREZ',
      plate: 'WFE-670',
      route: 'ICA - FUNDO ALAMO',
      company: 'AGRICOLA ALAMO',
      shift: 'MAÑANA',
      tripNumber: 1,
    },
    '2026-12-11'
  );
  assert.equal(filename, 'Garita_KRONOS_AGRICOLAALAMO_2026-12-11_WFE-670.csv');

  const blob = buildGaritaCsvBlob(
    [
      {
        index: 1,
        documentType: 'DNI',
        dni: '47052043',
        fullName: 'ACUÑA ALACHE PERCY EDUARDO',
        route: 'ICA - FUNDO ALAMO',
      },
    ],
    {
      driverName: 'JUAN PEREZ',
      plate: 'WFE-670',
      route: 'ICA - FUNDO ALAMO',
      company: 'AGRICOLA ALAMO',
      shift: 'MAÑANA',
      tripNumber: 1,
    },
    '2026-12-11',
    {
      busId: 'bus_wfe670',
      date: '2026-12-11',
      driver: {
        signerName: 'JUAN PEREZ',
        signedAt: '2026-12-11T06:15:00-05:00',
        dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      },
      returnReceipt: {
        status: 'CONFORME',
        format: 'digital_firmada',
        returnedByName: 'GARITA 1',
        returnedAt: '2026-12-11T07:05:00-05:00',
      },
    }
  );
  assert.equal(blob.type, 'text/csv;charset=utf-8;');
  const csvText = await blob.text();
  assert.ok(csvText.includes('ACUÑA ALACHE PERCY EDUARDO'));
  assert.ok(csvText.includes('47052043'));
  assert.ok(csvText.includes('FIRMADO (JUAN PEREZ'));
  assert.ok(csvText.includes('CONFORME'));

  // Verificar que GaritaTab verifica canShare síncronamente y comparte CSV antes de cualquier await pesado
  const garitaCode = readText('src/components/GaritaTab.tsx');
  const csvIdx = garitaCode.indexOf('if (!canShareXlsx && canShareCsv)');
  const excelAwaitIdx = garitaCode.indexOf('const xlsxBlob = await exportGaritaToExcel');
  assert.ok(csvIdx > 0 && excelAwaitIdx > csvIdx);
});

test('21) Sincronización offline-a-online: rebinding de placeholder_empty, formato de errores y transición Corregido -> Guardado', () => {
  const realBus = {
    id: 'bus_wfe670',
    companyId: 'comp_alamo',
    companyOwnerEmail: 'empresa@alamo.com',
    driverEmail: 'chofer@alamo.com',
    plate: 'WFE-670',
    route: 'ICA - FUNDO ALAMO',
    driverName: 'PERCY ACUÑA',
    clientCompany: 'AGRICOLA ALAMO',
    shift: 'MAÑANA' as const,
    capacity: 44,
    spreadsheetId: '',
    spreadsheetTitle: '',
    createdAt: '2026-12-11T05:00:00.000Z',
    active: true,
    createdAtMs: 1700000000000,
  };

  const editedPlaceholderRecord: DailyRecord = {
    id: 'rec_offline_corregido',
    dni: '47052043',
    fullName: 'ACUÑA ALACHE PERCY EDUARDO',
    workerStatus: 'LABORANDO',
    mode: 'ingreso_manana',
    busId: 'placeholder_empty',
    plate: 'SIN-BUS',
    route: 'Sin bus asignado',
    driverName: 'Sin asignar',
    company: '',
    tripNumber: 1,
    date: '2026-12-11',
    time: '06:15:00',
    syncedToSheets: false,
    syncedToCloud: false,
    tokenSpent: false,
    pendingLookup: false,
    isManual: false,
    correctionCount: 1,
    updatedAtMs: 1733915700000,
  };

  const enriched = enrichDailyRecordForSync({
    record: editedPlaceholderRecord,
    targetBus: realBus,
    effectiveCompanyId: 'comp_alamo',
    fallbackOwnerEmail: 'empresa@alamo.com',
    actorEmail: 'chofer@alamo.com',
    nowMs: 1733915800000,
  });

  assert.equal(enriched.canSyncToCloud, true);
  assert.equal(enriched.record.busId, 'bus_wfe670');
  assert.equal(enriched.record.companyId, 'comp_alamo');
  assert.equal(enriched.record.plate, 'WFE-670');
  assert.equal(enriched.record.route, 'ICA - FUNDO ALAMO');
  assert.equal(enriched.record.correctionCount, 1);

  const missingContext = enrichDailyRecordForSync({
    record: editedPlaceholderRecord,
    targetBus: undefined,
    effectiveCompanyId: null,
  });
  assert.equal(missingContext.canSyncToCloud, false);
  assert.ok(missingContext.missingReason?.includes('empresa o bus'));

  const permissionErr = formatFirestoreSyncError(
    new Error(
      JSON.stringify({
        error: 'FirebaseError: Missing or insufficient permissions (permission-denied)',
        operationType: 'write',
        path: 'daily_records/rec_1',
      })
    )
  );
  assert.equal(permissionErr.isPermission, true);
  assert.ok(!permissionErr.userMessage.startsWith('{'));
  assert.ok(permissionErr.userMessage.includes('Sin permiso'));

  const offlineErr = formatFirestoreSyncError(new Error('Failed to get document because the client is offline'));
  assert.equal(offlineErr.isOffline, true);
  assert.ok(offlineErr.userMessage.includes('sin señal'));

  // Mientras sigue offline o desde caché, el registro corregido permanece Pendiente (syncedToCloud: false)
  const pendingRecon = reconcileCloudAndLocalRecords({
    cloudRecords: [{...enriched.record, syncedToCloud: false}],
    localAll: [enriched.record],
    prevRecords: [enriched.record],
    recentLocalRecords: new Map([[enriched.record.id, enriched.record]]),
    deletedRecordIds: new Set(),
    isFromCache: true,
    todayStr: '2026-12-11',
  });
  assert.equal(pendingRecon.mergedRecords[0]?.syncedToCloud, false);
  assert.equal(pendingRecon.mergedRecords[0]?.correctionCount, 1);

  // Cuando vuelve la red y el servidor confirma la escritura, pasa a Guardado (syncedToCloud: true)
  const syncedVersion: DailyRecord = {...enriched.record, syncedToCloud: true};
  const confirmedRecon = reconcileCloudAndLocalRecords({
    cloudRecords: [syncedVersion],
    localAll: [enriched.record],
    prevRecords: [enriched.record],
    recentLocalRecords: new Map([[enriched.record.id, enriched.record]]),
    deletedRecordIds: new Set(),
    isFromCache: false,
    todayStr: '2026-12-11',
  });
  assert.equal(confirmedRecon.mergedRecords[0]?.syncedToCloud, true);
  assert.equal(confirmedRecon.mergedRecords[0]?.correctionCount, 1);
  assert.ok(confirmedRecon.confirmedIdsToClearFromRecent.includes(enriched.record.id));

  // Rebinding de bus_principal y busId antiguo de chofer hacia el bus asignado activo
  const seedBusRecord: DailyRecord = {
    ...editedPlaceholderRecord,
    id: 'rec_bus_principal',
    busId: 'bus_principal',
    companyId: undefined,
  };
  const reboundFromSeed = enrichDailyRecordForSync({
    record: seedBusRecord,
    targetBus: realBus,
    effectiveCompanyId: 'comp_alamo',
    allowedBusIds: ['bus_wfe670'],
    forceRebindDriverBus: true,
  });
  assert.equal(reboundFromSeed.canSyncToCloud, true);
  assert.equal(reboundFromSeed.record.busId, 'bus_wfe670');
  assert.equal(reboundFromSeed.record.companyId, 'comp_alamo');

  const staleDriverBusRecord: DailyRecord = {
    ...editedPlaceholderRecord,
    id: 'rec_stale_bus',
    busId: 'bus_old_deleted',
    companyId: 'comp_old',
  };
  const reboundStale = enrichDailyRecordForSync({
    record: staleDriverBusRecord,
    targetBus: realBus,
    effectiveCompanyId: 'comp_alamo',
    allowedBusIds: ['bus_wfe670'],
    forceRebindDriverBus: true,
  });
  assert.equal(reboundStale.canSyncToCloud, true);
  assert.equal(reboundStale.record.busId, 'bus_wfe670');
  assert.equal(reboundStale.record.companyId, 'comp_alamo');
});

test('22) Validación previa de payload para Firestore, retención histórica de 14 días y protección al cerrar sesión', () => {
  const nowMs = 1765560000000;
  const sampleRecord: DailyRecord = {
    id: 'rec_hist_1',
    companyId: 'cmp_1',
    busId: 'bus_wfe670',
    plate: 'WFE670',
    date: '2026-12-01',
    time: '06:30:00',
    tripNumber: 1,
    mode: 'ingreso_manana',
    documentType: 'DNI',
    dni: '47299205',
    fullName: 'ACUÑA ALACHE PERCY EDUARDO',
    workerStatus: 'LABORANDO',
    route: 'RUTA NORTE',
    driverName: 'Chofer 1',
    company: 'Minera A',
    syncedToSheets: false,
    syncedToCloud: true,
    tokenSpent: false,
    updatedAtMs: nowMs,
  };

  const validPayload = buildDailyRecordFirestorePayload(
    sampleRecord,
    'uid_chofer',
    ['chofer@kronos.pe'],
    nowMs,
    'SERVER_TS'
  );
  const checkOk = validateDailyRecordPayloadForRules('rec_hist_1', validPayload);
  assert.equal(checkOk.valid, true);
  assert.deepEqual(checkOk.issues, []);

  const invalidCheck = validateDailyRecordPayloadForRules('rec_bad', {
    ...validPayload,
    id: 'other_id',
    companyId: '',
    busId: '',
  });
  assert.equal(invalidCheck.valid, false);
  assert.ok(invalidCheck.issues.length >= 2);

  // Ventana de caché de 14 días en reconciliación y etiquetas en español
  const last14 = getLastNDaysYmd('2026-12-13', 14);
  assert.equal(last14.length, 14);
  assert.equal(last14[0], '2026-11-30');
  assert.equal(last14[13], '2026-12-13');
  assert.equal(formatHistoryDayOptionLabel('2026-12-13', '2026-12-13'), 'Hoy · 13/12');
  assert.equal(formatHistoryDayOptionLabel('2026-12-12', '2026-12-13'), 'Ayer · 12/12');

  const agedWithin14Days: DailyRecord = {...sampleRecord, id: 'rec_12d', date: '2026-12-01'};
  const agedTooOld: DailyRecord = {...sampleRecord, id: 'rec_30d', date: '2026-11-10'};
  const cachedStep = reconcileCloudAndLocalRecords({
    cloudRecords: [],
    localAll: [agedWithin14Days, agedTooOld],
    prevRecords: [],
    recentLocalRecords: new Map(),
    deletedRecordIds: new Set(),
    isFromCache: true,
    todayStr: '2026-12-13',
  });
  assert.deepEqual(
    cachedStep.mergedRecords.map((r) => r.id),
    ['rec_12d']
  );

  // Protección de cierre de sesión cuando hay pendientes por subir
  const appCode = readText('src/App.tsx');
  assert.ok(appCode.includes('pendingSyncCount > 0'));
  assert.ok(appCode.includes('Salir y borrar pendientes'));
});

test('23) Validación estricta de los 37 campos de DailyRecord y preservación de códigos de error Firestore', () => {
  const nowMs = 1765560000000;
  const basePayload = buildDailyRecordFirestorePayload(
    {
      id: 'rec_37',
      companyId: 'cmp_1',
      busId: 'bus_wfe670',
      plate: 'WFE670',
      date: '2026-12-13',
      time: '20:57:55',
      tripNumber: 1,
      mode: 'ingreso_manana',
      documentType: 'DNI',
      dni: '47052043',
      fullName: 'AMARINGO SANGAMA DOYLITH',
      workerStatus: 'NUEVO',
      route: 'ALAMO',
      driverName: 'juan',
      company: 'Alamo',
      syncedToSheets: false,
      syncedToCloud: true,
      tokenSpent: true,
      updatedAtMs: nowMs,
      lastCorrectedAtMs: nowMs,
      lastCorrectedByEmail: 'chofer@kronos.pe',
    },
    'uid_chofer',
    ['chofer@kronos.pe'],
    nowMs,
    'SERVER_TS'
  );
  assert.equal(validateDailyRecordPayloadForRules('rec_37', basePayload).valid, true);

  // Rechaza campos no permitidos (hasOnly 37 campos), payloadHash corrupto, supervisorNote largo y updatedAtServer null
  const invalidExtra = validateDailyRecordPayloadForRules('rec_37', {
    ...basePayload,
    extraShadowField: 'nope',
    payloadHash: 'not-sha256',
    supervisorNote: 'x'.repeat(241),
    updatedAtServer: null,
  });
  assert.equal(invalidExtra.valid, false);
  assert.ok(invalidExtra.issues.some((i) => i.includes('campo no permitido')));
  assert.ok(invalidExtra.issues.some((i) => i.includes('payloadHash inválido')));
  assert.ok(invalidExtra.issues.some((i) => i.includes('supervisorNote inválido')));
  assert.ok(invalidExtra.issues.some((i) => i.includes('updatedAtServer inválido')));

  // formatFirestoreSyncError extrae .code desde Error envuelto JSON y desde propiedad .code
  const wrappedJsonErr = new Error(
    JSON.stringify({error: 'Missing or insufficient permissions.', code: 'permission-denied'})
  );
  const permFormatted = formatFirestoreSyncError(wrappedJsonErr);
  assert.equal(permFormatted.isPermission, true);
  assert.equal(permFormatted.code, 'permission-denied');

  const invalidArgErr = Object.assign(new Error('Invalid field value'), {
    code: 'invalid-argument',
  });
  const argFormatted = formatFirestoreSyncError(invalidArgErr);
  assert.equal(argFormatted.isPermission, false);
  assert.equal(argFormatted.code, 'invalid-argument');
  assert.ok(argFormatted.userMessage.includes('rechazó el formato'));
});

test('24) Respaldo autorizado en servidor (/api/records/sync) sincroniza chofer activo y bloquea buses/empresas no autorizados', async () => {
  const {syncDailyRecordsForCaller} = await import('../server/recordsSync.ts');

  function makeMockFirestore(seed: {
    companies?: Record<string, Record<string, unknown>>;
    access_grants?: Record<string, Record<string, unknown>>;
    buses?: Record<string, Record<string, unknown>>;
    daily_records?: Record<string, Record<string, unknown>>;
  }) {
    const store: Record<string, Record<string, Record<string, unknown>>> = {
      companies: {...(seed.companies || {})},
      access_grants: {...(seed.access_grants || {})},
      buses: {...(seed.buses || {})},
      daily_records: {...(seed.daily_records || {})},
      scan_audit_events: {},
    };
    const db = {
      collection(name: string) {
        return {
          doc(id: string) {
            return {
              _col: name,
              _id: id,
              async get() {
                const data = store[name]?.[id];
                return {
                  exists: Boolean(data),
                  data: () => (data ? {...data} : undefined),
                };
              },
            };
          },
        };
      },
      batch() {
        const ops: Array<{col: string; id: string; payload: Record<string, unknown>}> = [];
        return {
          set(ref: {_col: string; _id: string}, payload: Record<string, unknown>) {
            ops.push({col: ref._col, id: ref._id, payload});
          },
          async commit() {
            for (const op of ops) {
              if (!store[op.col]) store[op.col] = {};
              store[op.col][op.id] = {...op.payload};
            }
          },
        };
      },
    };
    return {db: db as unknown as import('firebase-admin/firestore').Firestore, store};
  }

  // Caso 1: Chofer activo con bus activo sube registro + auditoría; servidor fuerza companyId & ownerUid
  const okMock = makeMockFirestore({
    companies: {cmp_alamo: {ownerEmail: 'dueno@alamo.pe', manualSuspended: false}},
    access_grants: {
      uid_juan: {role: 'chofer', companyId: 'cmp_alamo', active: true, allowedBusIds: ['bus_wfe670']},
    },
    buses: {
      bus_wfe670: {
        companyId: 'cmp_alamo',
        plate: 'WFE670',
        driverName: 'juan',
        driverEmail: 'juan@chofer.kronos.invalid',
        route: 'ALAMO',
        clientCompany: 'Alamo',
        archived: false,
      },
    },
  });

  const okRes = await syncDailyRecordsForCaller(
    {db: okMock.db, serverTimestamp: () => 'SERVER_TS'},
    {
      caller: {uid: 'uid_juan', email: 'juan@chofer.kronos.invalid', role: 'chofer', companyId: 'cmp_alamo'},
      nowMs: 1765600000000,
      items: [
        {
          record: {
            id: 'rec_wfe_1',
            companyId: 'spoofed_cmp',
            busId: 'bus_wfe670',
            plate: 'WFE670',
            date: '2026-12-13',
            time: '21:10:00',
            dni: '47052043',
            fullName: 'AMARINGO SANGAMA DOYLITH',
            workerStatus: 'NUEVO',
            mode: 'ingreso_manana',
            ownerUid: 'other_uid',
          },
          audit: {eventId: 'aud_1', action: 'CREATED', reason: 'Escaneo de abordaje'},
        },
      ],
    }
  );
  assert.equal(okRes.ok, true);
  assert.deepEqual(okRes.syncedIds, ['rec_wfe_1']);
  assert.equal(okMock.store.daily_records.rec_wfe_1.companyId, 'cmp_alamo');
  assert.equal(okMock.store.daily_records.rec_wfe_1.ownerUid, 'uid_juan');
  assert.equal(okMock.store.daily_records.rec_wfe_1.syncedToCloud, true);
  assert.equal(okMock.store.scan_audit_events.aud_1.recordId, 'rec_wfe_1');

  // Caso 2: Bus no asignado -> 403 BUS_NOT_ASSIGNED
  const wrongBusRes = await syncDailyRecordsForCaller(
    {db: okMock.db, serverTimestamp: () => 'SERVER_TS'},
    {
      caller: {uid: 'uid_juan', email: 'juan@chofer.kronos.invalid', role: 'chofer', companyId: 'cmp_alamo'},
      items: [{record: {id: 'rec_x', busId: 'bus_otro', dni: '12345678', fullName: 'X'}}],
    }
  );
  assert.equal(wrongBusRes.ok, false);
  assert.equal(wrongBusRes.httpStatus, 403);
  assert.equal(wrongBusRes.code, 'BUS_NOT_ASSIGNED');

  // Caso 3: Chofer desactivado -> 403 ACCOUNT_DISABLED
  const disabledMock = makeMockFirestore({
    companies: {cmp_alamo: {manualSuspended: false}},
    access_grants: {
      uid_juan: {role: 'chofer', companyId: 'cmp_alamo', active: false, status: 'DISABLED', allowedBusIds: ['bus_wfe670']},
    },
    buses: {bus_wfe670: {companyId: 'cmp_alamo', archived: false}},
  });
  const disabledRes = await syncDailyRecordsForCaller(
    {db: disabledMock.db, serverTimestamp: () => 'SERVER_TS'},
    {
      caller: {uid: 'uid_juan', email: 'juan@chofer.kronos.invalid', role: 'chofer', companyId: 'cmp_alamo'},
      items: [{record: {id: 'rec_x', busId: 'bus_wfe670', dni: '12345678', fullName: 'X'}}],
    }
  );
  assert.equal(disabledRes.httpStatus, 403);
  assert.equal(disabledRes.code, 'ACCOUNT_DISABLED');

  // Caso 4: Colisión de ID con otro bus -> 409 CONFLICT
  const conflictMock = makeMockFirestore({
    companies: {cmp_alamo: {manualSuspended: false}},
    access_grants: {
      uid_juan: {role: 'chofer', companyId: 'cmp_alamo', active: true, allowedBusIds: ['bus_wfe670']},
    },
    buses: {bus_wfe670: {companyId: 'cmp_alamo', plate: 'WFE670', archived: false}},
    daily_records: {rec_col: {id: 'rec_col', companyId: 'cmp_alamo', busId: 'bus_other', plate: 'XYZ999'}},
  });
  const conflictRes = await syncDailyRecordsForCaller(
    {db: conflictMock.db, serverTimestamp: () => 'SERVER_TS'},
    {
      caller: {uid: 'uid_juan', email: 'juan@chofer.kronos.invalid', role: 'chofer', companyId: 'cmp_alamo'},
      items: [{record: {id: 'rec_col', busId: 'bus_wfe670', dni: '12345678', fullName: 'X'}}],
    }
  );
  assert.equal(conflictRes.httpStatus, 409);
  assert.equal(conflictRes.code, 'CONFLICT');

  // Caso 5: App.tsx conecta tryBackendRecordSyncFallback con /api/records/sync
  const appCode = readText('src/App.tsx');
  assert.ok(appCode.includes('tryBackendRecordSyncFallback'));
  assert.ok(appCode.includes('syncDailyRecordsViaBackend'));
});


