# Security Specification — KRONO Firestore Rules

## 1. Data Invariants
1. Only the KRONO Creator (`acunaalachep@gmail.com`, verified email) may write `/platform_settings/yape_plin`, create or delete `/companies/{companyId}`, toggle `manualSuspended` via Creator controls, or update/delete `/payment_claims/{claimId}`.
2. Verified Company Owners (`companies/{companyId}.ownerEmail == request.auth.token.email`) may read their own `/companies/{companyId}` and list their company's `/access_grants`, `/buses`, `/daily_records`, `/garita_signatures`, and `/payment_claims`. Drivers (`chofer`) may read their `/companies/{companyId}` license status only if listed in `memberEmails`, and can never write `/companies`, `/platform_settings`, or `/access_grants`.
3. A Company Owner may unlock or renew their own `/companies/{companyId}` ONLY via an atomic batch that simultaneously creates `/payment_claims/{claimId}` where `lastPaymentClaimId == claimId`, `companyId` matches, `payerEmail == request.auth.token.email`, `amount >= existing().monthlyFeePen`, and a 64-char server HMAC `verificationSignature` is present; all other `companies` mutations require the Creator.
4. Every `/buses/{busId}`, `/daily_records/{recordId}`, and `/garita_signatures/{sigId}` document must contain `'acunaalachep@gmail.com'` in `allowedEmails` and preserve immutable `createdAt` and creator/owner attribution, allowing real-time driver-to-owner-and-creator sync without exposing Google Sheets access to drivers.
5. Zero `get()` or `exists()` calls are permitted inside `allow list` rules (Pillar 8): list access relies solely on direct `resource.data` predicates (`isOwnerAdminEmail()`, `companyOwnerEmail`, `memberEmails`, `allowedEmails`).
6. All document IDs must satisfy `^[a-zA-Z0-9_\-]+$` with length `1..128`.

7. Creator-issued `/activation_invites/{inviteCode}` documents cannot be listed by non-creators, contain no phone PII, and can only transition once from `PENDING` to `CLAIMED` atomically with confirming the matching `/companies/{companyId}` record for the authenticated email.
8. Owner-issued `/driver_invites/{inviteCode}` documents scope a driver to strictly one bus (`allowedBusIds: [busId]`, `role: 'chofer'`, zero WhatsApp/Roster/ManageBuses permissions), and drivers only have read access to their assigned bus info (`buses`) and existing records (`daily_records`)—they can create new boarding scans but cannot edit bus details, edit records, or see other buses or companies.
9. Verified Gmail users may create and update only their own `PENDING` `/access_requests/{uid}` doc (`displayName`, `companyName`, `phone`, `notes`), and can never self-approve (`status: 'APPROVED'`) or grant themselves days—only the Creator (`acunaalachep@gmail.com`) may approve, reject, or delete access requests.

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated read on `/companies` or `/daily_records`**: `request.auth == null` attempts `getDoc` or `getDocs`.
2. **Unverified email spoofing Creator**: `auth.token.email == 'acunaalachep@gmail.com'` with `email_verified == false` attempts to suspend or create a company.
3. **Privilege escalation on `/platform_settings/yape_plin`**: Company Owner or Driver attempts to overwrite Creator's Yape/Plin receiver phone number.
4. **Company Owner self-extending trial without payment**: Company Owner attempts to update `companies/{companyId}.subscriptionEndsAt` or `manualSuspended: false` without an atomic `/payment_claims/{claimId}` batch.
5. **Underpaid or mismatched payment claim batch**: Company Owner submits a `/payment_claims` doc with `amount < monthlyFeePen` or mismatched `companyId` to unlock `/companies/{companyId}`.
6. **Payment claim replay/tamper**: Company Owner attempts to update or delete an existing `/payment_claims/{claimId}` document.
7. **Driver mutating `/access_grants`**: Driver creates/updates `/access_grants/{id}` to grant themselves `duena` role, `canManageBuses: true`, or additional buses without a valid pending `/driver_invites/{inviteCode}` batch.
8. **Cross-company tenant leak**: Owner B queries or reads `/companies/{companyA}`, `/buses/{busA}`, or `/daily_records/{recordA}` belonging to Owner A.
9. **Ghost field injection**: Caller injects `isSuperRoot: true` in `/companies`, `/payment_claims`, `/daily_records`, or `/buses`.
10. **Removing Creator from `allowedEmails`**: Driver or Owner removes `'acunaalachep@gmail.com'` from `/daily_records/{id}.allowedEmails` or `/buses/{id}.allowedEmails`.
11. **Client timestamp forgery**: Create payload sets `createdAt` to a backdated timestamp instead of `request.time`.
12. **Oversized resource / array DoW**: Payload pushes 51 emails into `allowedEmails` or `memberEmails`, or injects >250 char strings into bounded fields.
13. **Activation / Driver invite enumeration or hijacking**: Non-creator attempts `list` on `/activation_invites`, non-owner attempts to list `/driver_invites` of another company, or a third party attempts to claim an invite with a mismatched `expectedEmail` or escalate bus access.
14. **Self-approval or reading other users' `/access_requests`**: User creates or updates `/access_requests/{uid}` with `status: 'APPROVED'` or lists/reads another user's request.

