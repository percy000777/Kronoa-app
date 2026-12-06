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
  {name: 'Driver attempting to update non-whitelisted fields on buses/{busId} or edit another bus', expected: 'PERMISSION_DENIED'},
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

export const FASE_2_DRIVER_BUS_EDIT_CASES = [
  {
    name: 'Assigned driver (access_grants.allowedBusIds includes bus_1) updates whitelisted fields (plate, route, vehicleType, clientCompany, garitaCheckpoint) on buses/bus_1 alongside atomic /buses/bus_1/audit_events/{eventId}',
    expected: 'ALLOW',
  },
  {
    name: 'Assigned driver attempts to read or update another bus (buses/bus_2 not in allowedBusIds)',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Assigned driver attempts to change companyId, ownerUid, allowedEmails, or spreadsheetId on buses/bus_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Assigned driver attempts to create a new bus or delete buses/bus_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Assigned driver updates daily_records and garita_signatures of bus_1 keeping createdAt immutable',
    expected: 'ALLOW',
  },
  {
    name: 'Assigned driver attempts to alter createdAt on daily_records or garita_signatures of bus_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Any caller attempts to update or delete immutable /buses/{busId}/audit_events/{eventId}',
    expected: 'PERMISSION_DENIED',
  },
] as const;

export const FASE_3_BILLING_GRACE_CASES = [
  {
    name: 'Company Owner or assigned driver with expired trialEndsAt/subscriptionEndsAt and manualSuspended == false creates daily_records and garita_signatures',
    expected: 'ALLOW',
  },
  {
    name: 'Company Owner with companies/{companyId}.manualSuspended == true attempts to write daily_records or garita_signatures',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Assigned driver inherits companies/{companyId}.manualSuspended == true and is blocked from reading/writing daily_records even if driver_licenses/{uid}.manualSuspended == false',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Creator suspends or reactivates company via companies/{companyId}.manualSuspended; non-creator cannot alter manualSuspended',
    expected: 'PERMISSION_DENIED',
  },
] as const;
