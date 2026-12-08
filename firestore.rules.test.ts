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

  // Required Fase 2 patterns must exist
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
  assert.ok(listMatches.length >= 9, 'Expected allow list rules for main collections');
  for (const ruleBlock of listMatches) {
    assert.equal(ruleBlock.includes('get('), false, `allow list must not call get(): ${ruleBlock}`);
    assert.equal(
      ruleBlock.includes('exists('),
      false,
      `allow list must not call exists(): ${ruleBlock}`
    );
  }
});

test('firebase-blueprint.json documents only active Fase 2 collections', () => {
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
  ]);
});
