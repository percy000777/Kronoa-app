# Security Specification — KRONO Firestore Rules

## 1. Data Invariants
1. **Super Admin / Creador por Custom Claims y `/admins/{uid}`**: El acceso de Creador / Super Admin en `firestore.rules` y `server.ts` se evalúa mediante:
   - Custom Claims de Firebase Auth (`request.auth.token.admin == true` o `request.auth.token.role == 'creator'`), válidos tanto en `allow get/create/update/delete` como en `allow list` (`hasAdminClaim()`).
   - Documento de administrador delegado `/admins/{uid}` en Firestore (`isCreatorSuperAdmin()` para `get/write`). Solo un Super Admin autenticado por Custom Claim o bootstrap puede crear, actualizar o eliminar `/admins/{uid}` (los dueños designados de empresa no pueden auto-promoverse).
   - Respaldo temporal de bootstrap (`isBootstrapCreatorEmailFallback()` con `acunaalachep@gmail.com`): mantenido únicamente mientras todos los entornos asignan Custom Claims o `/admins/{uid}`; una vez verificados los claims en producción, debe retirarse esa línea de `firestore.rules`, `server.ts` y `firebaseDb.ts`.
2. Verified Company Owners (`companies/{companyId}.ownerEmail == request.auth.token.email`) may read their own `/companies/{companyId}` and list their company's `/access_grants`, `/buses`, `/daily_records`, `/garita_signatures`, and `/payment_claims`. Drivers (`chofer`) may read their `/companies/{companyId}` license status only if listed in `memberEmails`, and can never write `/companies`, `/platform_settings`, or `/access_grants`.
3. A Company Owner may unlock or renew their own `/companies/{companyId}` ONLY via an atomic batch that simultaneously creates `/payment_claims/{claimId}` where `lastPaymentClaimId == claimId`, `companyId` matches, `payerEmail == request.auth.token.email`, `amount >= existing().monthlyFeePen`, and a 64-char server HMAC `verificationSignature` is present; all other `companies` mutations require the Creator.
4. Every `/buses/{busId}`, `/daily_records/{recordId}`, and `/garita_signatures/{sigId}` document created/updated by non-creator roles must retain `'acunaalachep@gmail.com'` in `allowedEmails` (while creators authenticated via Custom Claims / `/admins/{uid}` bypass that literal email constraint) and preserve immutable `createdAt` and creator/owner attribution.
5. Zero `get()` or `exists()` calls are permitted inside `allow list` rules (Pillar 8): list access relies solely on direct `request.auth.token` claims (`isCreatorListAllowed()`) and `resource.data` predicates (`companyOwnerEmail`, `memberEmails`, `allowedEmails`).
6. All document IDs must satisfy `^[a-zA-Z0-9_\-]+$` with length `1..128`.
7. Creator-issued `/activation_invites/{inviteCode}` documents cannot be listed by non-creators, contain no phone PII, and can only transition once from `PENDING` to `CLAIMED` atomically with confirming the matching `/companies/{companyId}` record for the authenticated email.
8. Owner-issued `/driver_invites/{inviteCode}` documents scope a driver to strictly one bus (`allowedBusIds: [busId]`, `role: 'chofer'`, `canManageBuses: false`, `canSendWhatsapp: false`, `canEditRoster: true`). Assigned drivers (`access_grants` con `role == 'chofer'` y `busId in allowedBusIds`) pueden editar libremente los datos básicos y de garita de SU bus mediante un whitelist estricto en `/buses/{busId}` (`affectedKeys().hasOnly([...])`), así como editar su padrón local/remoto, `daily_records` y `garita_signatures` de su bus (conservando `createdAt` inmutable). Tienen estrictamente prohibido crear o borrar buses, ver o editar otros buses/empresas, o modificar `companyId`, `ownerUid`, `allowedEmails`, planes, límites o licencias. Cada edición del chofer queda registrada en `audit_events` (`buses/{busId}/audit_events` o `daily_records/{recordId}/audit_events`, ambos append-only con actor, campos modificados y timestamp).
9. Verified users may create and update only their own `PENDING` `/access_requests/{uid}` doc (`displayName`, `companyName`, `phone`, `notes`), and can never self-approve (`status: 'APPROVED'`) or grant themselves days—only a verified Super Admin (`isCreatorSuperAdmin()`) may approve, reject, or delete access requests.
10. Every `/daily_records/{recordId}/audit_events/{eventId}` and `/buses/{busId}/audit_events/{eventId}` document is strictly append-only (`allow update, delete: if false`), verifies caller identity (`actorUid == request.auth.uid`, `actorEmail`, `createdAt == request.time`), and enforces batch/parent consistency (`existsAfter`). For scan audit events, plaintext barcode fields are rejected via strict `hasOnly`, `payloadHash` must be 64-char lowercase hex SHA-256 (`^[a-f0-9]{64}$`), and `DELETED` requires atomic parent deletion (`exists && !existsAfter`).
11. **Grace & Suspension Isolation (FASE 3)**: Expired `trialEndsAt` or `subscriptionEndsAt` timestamps do NOT revoke `hasActiveDriverLicense()` on Firestore reads/writes for scans, buses, daily records, or garita signatures (`WARNING` -> `GRACE` -> `EXPORT_LOCKED` only disables PDF/Excel export in the UI). Only `manualSuspended == true` (on `/driver_licenses/{uid}` or inherited from the caller's `/companies/{companyId}` via `companyId` or `/access_grants`) blocks operational access.

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated read on `/companies` or `/daily_records`**: `request.auth == null` attempts `getDoc` or `getDocs`.
2. **Unverified / non-claim user spoofing Creator**: Usuario sin `token.admin == true`, sin `token.role == 'creator'`, sin `/admins/{uid}` y sin correo bootstrap intenta suspender una empresa o editar `/platform_settings/yape_plin`.
3. **Delegated owner self-promoting into `/admins/{uid}`**: Usuario listado en `/owner_designation/primary` intenta escribir `/admins/{uid}` para escalar a Super Admin.
4. **Privilege escalation on `/platform_settings/yape_plin`**: Company Owner or Driver attempts to overwrite Creator's Yape/Plin receiver phone number.
5. **Company Owner self-extending trial without payment**: Company Owner attempts to update `companies/{companyId}.subscriptionEndsAt` or `manualSuspended: false` without an atomic `/payment_claims/{claimId}` batch.
6. **Underpaid or mismatched payment claim batch**: Company Owner submits a `/payment_claims` doc with `amount < monthlyFeePen` or mismatched `companyId` to unlock `/companies/{companyId}`.
7. **Payment claim replay/tamper**: Company Owner attempts to update or delete an existing `/payment_claims/{claimId}` document.
8. **Driver mutating `/access_grants`**: Driver creates/updates `/access_grants/{id}` to grant themselves `duena` role, `canManageBuses: true`, or additional buses without a valid pending `/driver_invites/{inviteCode}` batch.
9. **Cross-company tenant leak**: Owner B queries or reads `/companies/{companyA}`, `/buses/{busA}`, or `/daily_records/{recordA}` belonging to Owner A.
10. **Ghost field injection**: Caller injects `isSuperRoot: true` in `/companies`, `/payment_claims`, `/daily_records`, or `/buses`.
11. **Removing Creator from `allowedEmails`**: Driver or Owner removes `'acunaalachep@gmail.com'` from `/daily_records/{id}.allowedEmails` or `/buses/{id}.allowedEmails`.
12. **Client timestamp forgery**: Create payload sets `createdAt` to a backdated timestamp instead of `request.time`.
13. **Oversized resource / array DoW**: Payload pushes 51 emails into `allowedEmails` or `memberEmails`, or injects >250 char strings into bounded fields.
14. **Activation / Driver invite enumeration or hijacking**: Non-creator attempts `list` on `/activation_invites`, non-owner attempts to list `/driver_invites` of another company, or a third party attempts to claim an invite with a mismatched `expectedEmail` or escalate bus access.
15. **Self-approval or reading other users' `/access_requests`**: User creates or updates `/access_requests/{uid}` with `status: 'APPROVED'` or lists/reads another user's request.
16. **Mutating/deleting scan audit history or injecting raw barcode payload**: Caller attempts `update`/`delete` on `/daily_records/{recordId}/audit_events/{eventId}`, writes `rawPayload` field, supplies invalid non-64-hex `payloadHash`, or writes a `DELETED` event without atomically deleting the parent document.

## 3. Cómo probar `firestore.rules` con Firebase Emulator
1. **Validación estática de reglas (ESLint)**:
   ```bash
   npx eslint firestore.rules
   ```
2. **Levantar emulador local de Auth + Firestore**:
   ```bash
   firebase emulators:start --only firestore,auth
   ```
3. **Casos mínimos a probar en el Emulador**:
   - **Caso A (Custom Claim `admin: true` o `role: 'creator'`)**: Crear token de prueba con claim `{ "admin": true }` y correo distinto al de bootstrap; verificar que puede hacer `get`/`list` en `/platform_settings/yape_plin`, `/pagos`, `/auditoria` y escribir `/admins/{uid}`.
   - **Caso B (`/admins/{uid}`)**: Crear doc `/admins/<uid>` como Super Admin; verificar que ese `<uid>` puede leer/actualizar `/driver_licenses`, `/companies`, `/pagos` y `/auditoria`, pero no puede crear nuevos `/admins/*`.
   - **Caso C (Escalada bloqueada)**: Como usuario en `/owner_designation/primary` sin Custom Claim, intentar crear `/admins/<otroUid>` -> debe responder `PERMISSION_DENIED`.
   - **Caso D (Chofer / Empresa aislados)**: Como chofer con `access_grants`, intentar leer otro bus o actualizar `/companies/{id}` -> debe responder `PERMISSION_DENIED`.
