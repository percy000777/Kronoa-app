/**
 * Security Rule Verification Scenarios (Dirty Dozen) for KRONO
 * Validates that unauthorized / malformed payloads are denied by firestore.rules,
 * and documents Custom Claims ({ admin: true } / { role: 'creator' }) + /admins/{uid} tests
 * for Firebase Emulator (`firebase emulators:start --only firestore,auth`).
 */
export const DIRTY_DOZEN_CASES = [
  {name: 'Unauthenticated read on companies or daily_records', expected: 'PERMISSION_DENIED'},
  {name: 'Non-claim / non-admin user spoofing Creator on /platform_settings/yape_plin', expected: 'PERMISSION_DENIED'},
  {name: 'Designated owner attempting to mint /admins/{uid} privilege escalation', expected: 'PERMISSION_DENIED'},
  {name: 'Company Owner extending subscriptionEndsAt without atomic payment_claims write', expected: 'PERMISSION_DENIED'},
  {name: 'Company Owner submitting underpaid payment_claims below monthlyFeePen', expected: 'PERMISSION_DENIED'},
  {name: 'Company Owner mutating or deleting immutable payment_claims', expected: 'PERMISSION_DENIED'},
  {name: 'Driver creating or escalating own access_grants role', expected: 'PERMISSION_DENIED'},
  {name: 'Cross-company read on another owner buses or daily_records', expected: 'PERMISSION_DENIED'},
  {name: 'Ghost field injection on companies, payment_claims, or daily_records', expected: 'PERMISSION_DENIED'},
  {name: 'Non-creator removing bootstrap Creator email from allowedEmails', expected: 'PERMISSION_DENIED'},
  {name: 'Forged createdAt timestamp instead of request.time', expected: 'PERMISSION_DENIED'},
  {name: 'Oversized memberEmails or allowedEmails (>50) array', expected: 'PERMISSION_DENIED'},
  {name: 'Non-creator listing /activation_invites or claiming mismatched expectedEmail', expected: 'PERMISSION_DENIED'},
  {name: 'Driver claiming /driver_invites for multiple buses or mutating companyId/spreadsheetId', expected: 'PERMISSION_DENIED'},
  {name: 'Driver attempting to update buses/{busId} or existing daily_records/{recordId}', expected: 'PERMISSION_DENIED'},
  {name: 'User self-approving /access_requests/{uid} or reading another user request', expected: 'PERMISSION_DENIED'},
  {name: 'Updating or deleting immutable /daily_records/{recordId}/audit_events/{eventId}', expected: 'PERMISSION_DENIED'},
  {name: 'Injecting rawPayload or malformed non-SHA256 payloadHash into daily_records or audit_events', expected: 'PERMISSION_DENIED'},
  {name: 'Creating DELETED audit_events entry without atomically deleting parent daily_records doc', expected: 'PERMISSION_DENIED'},
] as const;

export const CUSTOM_CLAIM_EMULATOR_CASES = [
  {
    name: 'Token with custom claim { admin: true } lists /pagos and writes /platform_settings/yape_plin without bootstrap email',
    expected: 'ALLOW',
  },
  {
    name: 'Token with custom claim { role: "creator" } writes /admins/{uid} and reads /auditoria',
    expected: 'ALLOW',
  },
  {
    name: 'User present in /admins/{uid} (without custom claim) reads /auditoria and approves /pagos/{id}',
    expected: 'ALLOW',
  },
  {
    name: 'User present in /admins/{uid} (without custom claim) attempts to write another /admins/{otherUid}',
    expected: 'PERMISSION_DENIED',
  },
] as const;

export const FASE_0_MANUAL_PAYMENT_CASES = [
  {
    name: 'Creator writes /platform_settings/yape_plin without gatewayProvider, automaticGatewayEnabled, autoActivationEnabled, manualPaymentEnabled or automationWebhookUrl',
    expected: 'ALLOW',
  },
  {
    name: 'Creator updates legacy /platform_settings/yape_plin document that still includes optional gatewayProvider',
    expected: 'ALLOW',
  },
  {
    name: 'Company Owner cannot extend companies/{companyId}.subscriptionEndsAt without valid payment_claims flow',
    expected: 'PERMISSION_DENIED',
  },
] as const;

