# Security Specification — KRONOS Firestore Rules (Fase 3)

## 1. Data Invariants
1. **Autenticación estricta por Firebase Custom Claims (Admin SDK en `server.ts`)**:
   - **CREADOR** (`request.auth.token.role == 'creador'`): asignado exclusivamente por `POST /api/setup` cuando el correo verificado coincide con `CREATOR_EMAIL` y `/system/setup` aún no existe. Lee empresas, cobranza, pagos y auditoría global; **solo lectura** en `/buses`, `/daily_records`, `/garita_signatures`, `/scan_audit_events` y `/bus_audit_events`. Opera `GET /api/system/purge-status` y `POST /api/system/purge-now`.
   - **EMPRESA** (`request.auth.token.role == 'empresa'`, `request.auth.token.companyId`): asignado únicamente por `POST /api/empresas/crear` (Admin SDK). Tiene control operativo total sobre su propio `companyId`: buses ilimitados (crear, editar, archivar 28 días, restaurar y eliminación definitiva anticipada), gestión de cuentas de choferes mediante endpoints de servidor, registros diarios, firmas de garita, reportes manuales en `/pagos` y lectura de su `/auditoria`.
   - **CHOFER** (`request.auth.token.role == 'chofer'`, `request.auth.token.companyId`): asignado únicamente por `POST /api/choferes/crear` (Admin SDK). Requiere `access_grants/{uid}.active == true`, `busId in allowedBusIds` y `buses/{busId}.archived != true`. No puede listar `/buses` ni ver buses archivados; solo puede leer/crear registros y firmas de SU bus activo asignado y editar únicamente campos permitidos de garita/ruta/turno en `/buses/{busId}`.
2. **Aislamiento total por `companyId` y cero `get()`/`exists()` en `allow list`**:
   - Todas las reglas `allow list` filtran exclusivamente por `isCreator()` o `resource.data.companyId == request.auth.token.companyId` (`empresa_id` en `/pagos`).
   - Las operaciones `get`, `create`, `update`, `delete` validan aislamiento por `companyId`, vigencia operativa (`manualSuspended != true`), vigencia de grant/bus para `chofer` (`active == true` y `archived != true`).
3. **Cobranza manual sin pasarelas ni planes**:
   - El vencimiento por fecha (`WARNING` / `GRACE`) nunca bloquea Firestore para escaneo, control, garita, sincronización o exportación PDF/Excel.
   - Únicamente `companies/{companyId}.manualSuspended == true` bloquea la operación de Empresa y de sus Choferes.
   - Solo CREADOR puede modificar `tarifaMensualPen`, `fechaVencimiento`, `subscriptionEndsAtMs`, `manualSuspended`, `suspensionReason` y `internalNote` en `/companies/{companyId}`, así como aprobar o rechazar `/pagos/{pagoId}`.
   - Empresa puede crear reportes de pago en `/pagos/{pagoId}` únicamente en estado `pendiente_revision` para su propia `empresa_id` (incluso si está suspendida, para poder regularizar su cuenta).
4. **Control servidor de cuentas y auditoría inmutable**:
   - `/system/{docId}` y `/access_grants/{uid}` no permiten escrituras desde el SDK cliente (`allow write: if false`).
   - `/scan_audit_events`, `/bus_audit_events` y `/auditoria` son estrictamente `append-only` (`allow update, delete: if false`) y no almacenan texto crudo de códigos de barras ni contraseñas.
5. **Integridad de IDs y esquemas**:
   - Todos los `docId` deben cumplir `^[a-zA-Z0-9_\-]+$` (1..128 caracteres).
   - Todos los documentos validan `keys().hasAll(...)` y `keys().hasOnly(...)` para bloquear campos fantasma o inyecciones.

## 2. Adversarial Scenarios (Must Return PERMISSION_DENIED)
1. **Unauthenticated read/write** on any collection (`/companies`, `/buses`, `/daily_records`, `/pagos`, `/auditoria`).
2. **Non-claim user or Empresa/Chofer spoofing CREADOR** on `/platform_settings/global` or approving `/pagos/{pagoId}`.
3. **Client SDK write to `/system/setup` or `/access_grants/{uid}`** (privilege escalation).
4. **CREADOR mutating operational fleet data**: creating, editing, or deleting `/buses`, `/daily_records`, or `/garita_signatures`.
5. **Empresa self-reactivating or editing billing dates**: updating `manualSuspended`, `subscriptionEndsAtMs`, `fechaVencimiento`, or `tarifaMensualPen` on `/companies/{companyId}`.
6. **Cross-company tenant leak**: Empresa A or Chofer A reading or writing docs of `companyB`.
7. **Chofer cross-bus escalation, bus creation/deletion, or archived bus**: Chofer reading/writing archived buses (`archived == true`), editing a bus outside `allowedBusIds`, modifying non-garita bus fields (`plate`, `companyId`, `allowedEmails`), creating buses, or deleting records.
8. **Suspended company or deactivated chofer write block**: Empresa or Chofer writing `/buses`, `/daily_records`, or `/garita_signatures` while `companies/{companyId}.manualSuspended == true` or `access_grants/{uid}.active == false` (even with an already-open phone session).
9. **Empresa auto-approving `/pagos/{pagoId}`**: submitting `estado: 'aprobado'` or `aprobado_por: 'manual'` on create, or mutating an existing payment.
10. **Mutating or deleting immutable audit logs**: `update` or `delete` on `/auditoria`, `/scan_audit_events`, or `/bus_audit_events`.
11. **Client SDK write/read on `/system/purge`**: denied for all client users.

## 3. Verificación estática y con Emulador
```bash
npx eslint firestore.rules
npx tsx --test firestore.rules.test.ts
```
