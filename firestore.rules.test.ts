import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

/**
 * Security Rule Verification Specification & Static Rule Assertions for KRONOS (Fase 2)
 */
export const FASE_2_SECURITY_CASES = [
  {name: 'Unauthenticated read or write on any collection', expected: 'PERMISSION_DENIED'},
  {name: 'Client SDK write on /system/setup or /access_grants/{uid}', expected: 'PERMISSION_DENIED'},
  {name: 'Non-creador writing /platform_settings/global or approving /pagos/{pagoId}', expected: 'PERMISSION_DENIED'},
  {name: 'Creador mutating /buses, /daily_records, or /garita_signatures (must stay read-only)', expected: 'PERMISSION_DENIED'},
  {name: 'Empresa altering manualSuspended, tarifaMensualPen, or subscriptionEndsAtMs on /companies/{companyId}', expected: 'PERMISSION_DENIED'},
  {name: 'Cross-company read or write between different companyId claims', expected: 'PERMISSION_DENIED'},
  {name: 'Chofer creating/deleting buses or updating non-whitelisted fields on assigned bus', expected: 'PERMISSION_DENIED'},
  {name: 'Chofer reading or writing daily_records for another bus in the same company', expected: 'PERMISSION_DENIED'},
  {name: 'Suspended company (manualSuspended == true) writing buses, daily_records, or garita_signatures', expected: 'PERMISSION_DENIED'},
  {name: 'Overdue company (manualSuspended == false) writing daily_records and garita_signatures', expected: 'ALLOW'},
  {name: 'Suspended company reporting manual Yape/Plin/Transferencia payment in /pagos (estado: pendiente_revision)', expected: 'ALLOW'},
  {name: 'Updating or deleting immutable /auditoria, /scan_audit_events, or /bus_audit_events', expected: 'PERMISSION_DENIED'},
  {name: 'Deactivated chofer (access_grants/{uid}.active == false) writing daily_records with phone open', expected: 'PERMISSION_DENIED'},
  {name: 'Chofer reading/writing archived bus (buses/{busId}.archived == true) or listing /buses', expected: 'PERMISSION_DENIED'},
  {name: 'Client SDK reading or writing /system/purge', expected: 'PERMISSION_DENIED'},
] as const;

const RULES_PATH = path.resolve(process.cwd(), 'firestore.rules');
const BLUEPRINT_PATH = path.resolve(process.cwd(), 'firebase-blueprint.json');

test('firestore.rules removes legacy plans/trials/PIN collections and uses strict Custom Claims', () => {
  const rules = fs.readFileSync(RULES_PATH, 'utf-8');

  // Legacy symbols & collections must be absent
  for (const legacyToken of [
    'pricing_packages',
    'driver_licenses',
    'activation_invites',
    'driver_invites',
    'payment_claims',
    'access_requests',
    'owner_designation',
    'isBootstrapCreatorEmailFallback',
    'hasActiveDriverLicense',
    "docId == 'yape_plin'",
    '/admins/',
  ]) {
    assert.equal(
      rules.includes(legacyToken),
      false,
      `Legacy token "${legacyToken}" should not exist in firestore.rules`
    );
  }

  // Required Fase 2-4 patterns must exist
  for (const requiredToken of [
    "request.auth.token.role == 'creador'",
    "request.auth.token.role == 'empresa'",
    "request.auth.token.role == 'chofer'",
    'match /system/{docId}',
    "docId == 'global'",
    'match /companies/{companyId}',
    'match /access_grants/{uid}',
    'match /buses/{busId}',
    'match /daily_records/{recordId}',
    'match /scan_audit_events/{eventId}',
    'match /bus_audit_events/{eventId}',
    'match /garita_signatures/{sigId}',
    'match /pagos/{pagoId}',
    'match /auditoria/{auditId}',
    'match /usage/{usageId}',
  ]) {
    assert.equal(
      rules.includes(requiredToken),
      true,
      `Missing required security rule fragment: ${requiredToken}`
    );
  }
});

test('firestore.rules keeps all allow list rules free of get() and exists() calls (Pillar 8)', () => {
  const rules = fs.readFileSync(RULES_PATH, 'utf-8');
  const listMatches = [...rules.matchAll(/allow list:[^;]+;/g)].map((m) => m[0]);
  assert.ok(listMatches.length >= 10, 'Expected allow list rules for main collections');
  for (const ruleBlock of listMatches) {
    assert.equal(ruleBlock.includes('get('), false, `allow list must not call get(): ${ruleBlock}`);
    assert.equal(
      ruleBlock.includes('exists('),
      false,
      `allow list must not call exists(): ${ruleBlock}`
    );
  }
});

test('firebase-blueprint.json documents active Fase 4 collections including /usage/{usageId}', () => {
  const raw = fs.readFileSync(BLUEPRINT_PATH, 'utf-8');
  const parsed = JSON.parse(raw) as {
    entities: Record<string, unknown>;
    firestore: Record<string, unknown>;
  };

  const paths = Object.keys(parsed.firestore).sort();
  assert.deepEqual(paths, [
    '/access_grants/{uid}',
    '/auditoria/{auditId}',
    '/bus_audit_events/{eventId}',
    '/buses/{busId}',
    '/companies/{companyId}',
    '/daily_records/{recordId}',
    '/garita_signatures/{sigId}',
    '/pagos/{pagoId}',
    '/platform_settings/{docId}',
    '/scan_audit_events/{eventId}',
    '/system/{docId}',
    '/usage/{usageId}',
  ]);
  assert.ok('SystemPurge' in parsed.entities, 'SystemPurge entity must be documented in blueprint');
  assert.ok('UsageMonth' in parsed.entities, 'UsageMonth entity must be documented in blueprint');
});

test('firestore.rules blocks deactivated choferes and archived buses even when phone session token is active', () => {
  const rules = fs.readFileSync(RULES_PATH, 'utf-8');

  // isActiveChoferForBus debe verificar tanto grant activo como bus no archivado (sin lecturas repetidas)
  assert.ok(
    rules.includes('grantData.active == true') &&
      rules.includes('/databases/$(database)/documents/access_grants/$(request.auth.uid)'),
    'isActiveChoferForBus must enforce grant.active == true'
  );
  assert.ok(
    rules.includes('busData.archived != true') &&
      rules.includes('/databases/$(database)/documents/buses/$(busId)'),
    'isActiveChoferForBus must block archived buses'
  );

  // Todas las escrituras operacionales de chofer deben pasar por isActiveChoferForBus
  const requiredChoferGuards = [
    'isActiveChoferForBus(existing().companyId, busId)',
    'isActiveChoferForBus(incoming().companyId, incoming().busId)',
    'isActiveChoferForBus(existing().companyId, existing().busId)',
  ];
  for (const guard of requiredChoferGuards) {
    assert.ok(rules.includes(guard), `Missing chofer guard: ${guard}`);
  }

  // Choferes no pueden listar /buses (oculta archivados y otros buses)
  const busesSectionStart = rules.indexOf('match /buses/{busId}');
  const dailySectionStart = rules.indexOf('match /daily_records/{recordId}');
  const busesBlock = rules.slice(busesSectionStart, dailySectionStart);
  const busesListRule = busesBlock.match(/allow list:[^;]+;/)?.[0] || '';
  assert.ok(busesListRule.length > 0, 'Missing allow list rule in /buses/{busId}');
  assert.equal(
    busesListRule.includes('isChoferClaim()'),
    false,
    'Choferes must not appear in /buses allow list rule'
  );

  // /system/purge protegido bajo /system/{docId}
  assert.ok(
    rules.includes('match /system/{docId}') && rules.includes('allow read, write: if false;'),
    '/system/{docId} must deny all client read/write'
  );
});

test('firestore.rules supports Fase 4 manual docs, voiding, PII-free scan_audit_events, and /usage isolation', () => {
  const rules = fs.readFileSync(RULES_PATH, 'utf-8');

  // daily_records fields for manual document types & void/unvoid
  for (const field of ['documentType', 'isManual', 'voided', 'voidedAtMs', 'voidedByEmail', 'correctionCount']) {
    assert.ok(rules.includes(`'${field}'`), `daily_records schema must include ${field}`);
  }
  assert.ok(
    rules.includes('data.dni is string && data.dni.size() >= 4 && data.dni.size() <= 20'),
    'daily_records must support CE/Passport/Other manual document numbers (4..20 chars)'
  );

  // scan_audit_events allows PII-free creation without requiring dni
  const scanAuditStart = rules.indexOf('function isValidScanAuditEvent(data)');
  const busAuditStart = rules.indexOf('function isValidBusAuditEvent(data)');
  const scanAuditBlock = rules.slice(scanAuditStart, busAuditStart);
  assert.ok(
    scanAuditBlock.includes("!('dni' in data)"),
    'scan_audit_events must keep dni optional for PII-free auditing'
  );

  // garita_signatures tracks corrected state
  for (const field of ['corrected', 'correctedAtMs', 'correctedByEmail']) {
    assert.ok(rules.includes(`'${field}'`), `garita_signatures schema must include ${field}`);
  }

  // /usage/{usageId}: client read-only for Creador & own companyId, zero client writes
  const usageStart = rules.indexOf('match /usage/{usageId}');
  const usageBlock = rules.slice(usageStart);
  assert.ok(usageBlock.includes('allow create, update, delete: if false;'), '/usage must forbid client writes');
  assert.ok(
    usageBlock.includes("usageId.matches('^' + request.auth.token.companyId + '_[0-9]{6}$')"),
    '/usage get must match own companyId_{aaaamm}'
  );

  // /auditoria/{auditId}: Chofer can create PII-free audit events scoped to own companyId & actorUid
  const auditoriaStart = rules.indexOf('match /auditoria/{auditId}');
  const auditoriaBlock = rules.slice(auditoriaStart, usageStart);
  assert.ok(
    auditoriaBlock.includes('isChoferOf(incoming().companyId)') &&
      auditoriaBlock.includes('incoming().actorUid == request.auth.uid'),
    '/auditoria must allow Chofer create scoped by companyId and actorUid'
  );
  assert.equal(
    auditoriaBlock.includes('isChoferClaim()'),
    false,
    'Chofer must NOT list or read company-wide /auditoria'
  );
});

test('firestore.rules guards allow get for non-existent documents (resource == null) and missing optional fields', () => {
  const rules = fs.readFileSync(RULES_PATH, 'utf-8');

  // Helper predicates must guard against missing keys with `'key' in data`
  for (const predicateToken of [
    "function isActiveCompanyData(compData)",
    "!('manualSuspended' in compData) || compData.manualSuspended != true",
    "function isActiveBusDataForCompany(busData, companyId)",
    "'companyId' in busData &&",
    "!('archived' in busData) || busData.archived != true",
    "function isActiveChoferGrantForBus(grantData, companyId, busId)",
    "'allowedBusIds' in grantData &&",
  ]) {
    assert.ok(
      rules.includes(predicateToken),
      `Expected field-presence guard fragment in firestore.rules: ${predicateToken}`
    );
  }

  // Every tenant allow get rule that inspects existing() must short-circuit when resource == null
  for (const sectionHeader of [
    'match /access_grants/{uid}',
    'match /buses/{busId}',
    'match /daily_records/{recordId}',
    'match /scan_audit_events/{eventId}',
    'match /bus_audit_events/{eventId}',
    'match /garita_signatures/{sigId}',
    'match /pagos/{pagoId}',
    'match /auditoria/{auditId}',
  ]) {
    const start = rules.indexOf(sectionHeader);
    assert.ok(start >= 0, `Missing section ${sectionHeader}`);
    const allowGetMatch = rules.slice(start, start + 500).match(/allow get:[\s\S]*?;/);
    assert.ok(allowGetMatch, `Missing allow get rule in ${sectionHeader}`);
    assert.ok(
      allowGetMatch[0].includes('resource == null'),
      `${sectionHeader} allow get must guard against resource == null before reading existing()`
    );
  }
});

test('firestore.rules tolerates float/nullable telemetry fields and legacy docs missing existing().id on update', () => {
  const rules = fs.readFileSync(RULES_PATH, 'utf-8');

  assert.ok(
    rules.includes("optNumRange(data, 'tripNumber', 1, 20)"),
    'isValidDailyRecord must use optNumRange for tripNumber'
  );
  assert.ok(
    rules.includes("optNumRange(data, 'correctionCount', 0, 500)"),
    'isValidDailyRecord must use optNumRange for correctionCount'
  );
  assert.ok(
    rules.includes("optNullableNum(data, 'lastCorrectedAtMs')") &&
      rules.includes("optNullableStr(data, 'lastCorrectedByEmail', 120)"),
    'isValidDailyRecord must accept null for lastCorrectedAtMs and lastCorrectedByEmail'
  );
  assert.ok(
    rules.includes("(!('id' in existing()) || incoming().id == existing().id)"),
    '/daily_records update must tolerate legacy docs missing id field'
  );
});


