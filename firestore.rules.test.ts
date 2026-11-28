/**
 * Security Rule Verification Scenarios (Dirty Dozen) for KRONO
 * Validates that unauthorized / malformed payloads are denied by firestore.rules.
 */
export const DIRTY_DOZEN_CASES = [
  {name: 'Unauthenticated read on companies or daily_records', expected: 'PERMISSION_DENIED'},
  {name: 'Unverified Creator email spoof', expected: 'PERMISSION_DENIED'},
  {name: 'Non-Creator overwriting /platform_settings/yape_plin', expected: 'PERMISSION_DENIED'},
  {name: 'Company Owner extending subscriptionEndsAt without atomic payment_claims write', expected: 'PERMISSION_DENIED'},
  {name: 'Company Owner submitting underpaid payment_claims below monthlyFeePen', expected: 'PERMISSION_DENIED'},
  {name: 'Company Owner mutating or deleting immutable payment_claims', expected: 'PERMISSION_DENIED'},
  {name: 'Driver creating or escalating own access_grants role', expected: 'PERMISSION_DENIED'},
  {name: 'Cross-company read on another owner buses or daily_records', expected: 'PERMISSION_DENIED'},
  {name: 'Ghost field injection on companies, payment_claims, or daily_records', expected: 'PERMISSION_DENIED'},
  {name: 'Removing Creator email acunaalachep@gmail.com from allowedEmails', expected: 'PERMISSION_DENIED'},
  {name: 'Forged createdAt timestamp instead of request.time', expected: 'PERMISSION_DENIED'},
  {name: 'Oversized memberEmails or allowedEmails (>50) array', expected: 'PERMISSION_DENIED'},
  {name: 'Non-creator listing /activation_invites or claiming mismatched expectedEmail', expected: 'PERMISSION_DENIED'},
  {name: 'Driver claiming /driver_invites for multiple buses or mutating companyId/spreadsheetId', expected: 'PERMISSION_DENIED'},
  {name: 'Driver attempting to update buses/{busId} or existing daily_records/{recordId}', expected: 'PERMISSION_DENIED'},
  {name: 'User self-approving /access_requests/{uid} or reading another user request', expected: 'PERMISSION_DENIED'},
] as const;

