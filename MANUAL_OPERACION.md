# Manual de Operación — KRONOS (Para el Creador / Operador)

Documento técnico interno para desplegar, administrar, respaldar y diagnosticar **KRONOS** en producción.

---

## 1. Variables de entorno obligatorias

Configurar en el proveedor de hosting (por ejemplo Render) o en `.env` local. Ver plantilla en `.env.example`:

| Variable | Uso | Obligatoria |
|---|---|---|
| `CREATOR_EMAIL` | Correo verificado autorizado para reclamar `{role: 'creador'}` una única vez vía `POST /api/setup`. | Sí |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | JSON (una línea o base64) de la cuenta de servicio Firebase Admin. Si falta, el servidor arranca pero las rutas `/api/*` admin devuelven `503`. | Sí |
| `APISPERU_TOKEN` | Token único compartido en servidor para consultas DNI/RUC (`GET /api/dni/:numero`). Nunca se expone al navegador. | Recomendada |
| `KRONOS_PUBLIC_URL` | URL pública canónica de la PWA (ej. `https://app.tudominio.com`). Alimenta enlaces de WhatsApp, pantalla Instalar KRONOS y QR. | Recomendada |
| `CHOFER_EMAIL_DOMAIN` | Dominio reservado interno para cuentas de chofer (`{usuario}@chofer.kronos.invalid`). | Opcional (default `chofer.kronos.invalid`) |

> **Nota de zona horaria:** Todos los cálculos de vencimientos, cortes de cobranza, uso mensual APISPERU y ventana diaria de purga usan `America/Lima` (UTC-5).

---

## 2. Primer despliegue y configuración de Firebase

1. Verifica `firebase-applet-config.json` en la raíz con el proyecto Firebase correcto (`projectId`, `apiKey`, `firestoreDatabaseId`).
2. Compila e inicia el servidor unificado (puerto `3000` o `PORT` del entorno):
   ```bash
   npm install
   npm run build
   npm start
   ```
3. **Desplegar y validar reglas Firestore:**
   ```bash
   npx eslint firestore.rules
   firebase deploy --only firestore:rules
   ```
   *(En AI Studio Build también puedes ejecutar `deploy_firebase`).*
4. **Inicializar cuenta Creador:**
   - Inicia sesión en la app con la cuenta cuyo correo coincide exactamente con `CREATOR_EMAIL`.
   - El cliente llama automáticamente a `POST /api/setup`, crea `system/setup` y asigna el Custom Claim `{role: 'creador'}`.
   - A partir de ese instante `POST /api/setup` queda cerrado permanentemente (`409 ALREADY_INITIALIZED`).

---

## 3. Dominio oficial y PWA

1. Apunta tu dominio personalizado (HTTPS obligatorio para Service Worker y cámara) hacia el servicio Node.
2. Configura `KRONOS_PUBLIC_URL` en el servidor **y** actualiza el campo **URL pública oficial** dentro de **Creador → Configuración**.
3. Verifica que `/manifest.webmanifest` responda correctamente y que el icono y título aparezcan al probar **“Instalar KRONOS”** en Chrome Android y Safari iPhone.
4. Las páginas legales públicas están servidas directamente en `/privacidad` y `/terminos`.

---

## 4. Purga automática de 28 días (`system/purge`)

- `server.ts` programa un chequeo cada hora (`PURGE_CHECK_INTERVAL_MS`).
- A partir de las **03:00 America/Lima**, si `system/purge.lastRun` es anterior a la fecha actual de Lima, busca todos los buses con `archived == true` y `purgeAtMs <= ahora`.
- Por cada bus vencido usa `recursiveDelete` / lotes Admin SDK para eliminar:
  - El documento `buses/{busId}` y subcolecciones
  - `daily_records`, `garita_signatures`, `scan_audit_events` y `bus_audit_events` de ese `busId`
  - Cuentas de `chofer` asignadas **exclusivamente** a ese bus (en Firebase Auth y `access_grants`)
  - Registra `"Purga del bus X: N registros"` en `auditoria` sin incluir DNIs ni nombres de pasajeros.
- Desde **Creador → Estado del sistema** puedes ver la última ejecución, buses en espera de purga y forzar **"Ejecutar purga ahora"**.

---

## 5. Respaldos y restauración

### Respaldo periódico recomendado
1. **Firestore (nube):** activar exportaciones programadas en Google Cloud (`gcloud firestore export gs://<bucket-respaldos>`). Conservar al menos 30 días de snapshots.
2. **Estado local del servidor (`data/`):** respaldar `data/apisperu-telemetry.json` y `data/kronos-shared-cache.json` si el hosting usa disco persistente.
3. **Nivel Empresa (cliente):** cada empresa puede exportar toda su flota en Excel y `.kronos.json` desde **Ajustes → Sistema** y restaurar caché offline con **Restaurar respaldo**.

### Procedimiento de restauración
- Ante pérdida accidental de un documento reciente en Firestore: restaurar desde exportación `gcloud firestore import` hacia una base temporal y copiar documentos puntuales, evitando sobrescribir empresas activas.
- Si se borra un bus archivado antes de tiempo: si no ha corrido la purga de 28 días, basta usar **Restaurar** en la app; después de la purga definitiva la eliminación es irreversible.

---

## 6. Rotación de claves y credenciales

1. **Rotar `FIREBASE_SERVICE_ACCOUNT_JSON`:**
   - Genera una nueva clave privada JSON en *Google Cloud Console → IAM y administración → Cuentas de servicio*.
   - Actualiza `FIREBASE_SERVICE_ACCOUNT_JSON` en las variables del servidor y reinicia.
   - Una vez confirmado el arranque (`/api/health` → `adminConfigured: true`), elimina la clave JSON anterior en GCP.
2. **Rotar `APISPERU_TOKEN`:**
   - Genera el nuevo token en el panel de APIsPERU, actualiza `APISPERU_TOKEN` en el servidor y reinicia. No requiere cambios en los celulares de los choferes ni de las empresas.
3. **Rotar contraseñas de Empresa / Chofer:**
   - Empresa: **Creador → Empresas → Restablecer clave** (revoca sesiones activas y fuerza nuevo cambio al entrar).
   - Chofer: lo gestiona directamente su **Empresa** desde **Ajustes → Mis choferes** (`revokeRefreshTokens` incluido).

---

## 7. Guía rápida de diagnóstico ("Qué revisar si algo falla")

1. **`GET /api/health` responde `adminConfigured: false` o endpoints devuelven `503`:**
   - Revisar que `FIREBASE_SERVICE_ACCOUNT_JSON` esté en una sola línea JSON válida (o base64 válido) y coincida con el `projectId` de `firebase-applet-config.json`.
2. **Usuario recibe “Cuenta no activada” al iniciar sesión:**
   - Si es el Creador por primera vez: verificar que el correo ingresado coincide exactamente con `CREATOR_EMAIL` y que `system/setup` no existía previamente.
   - Si es Empresa o Chofer: confirmar en Firebase Auth que tenga Custom Claims `{role, companyId}` asignados (creado desde el flujo oficial, nunca manualmente sin claims).
3. **Consultas DNI devuelven error o pasan a modo manual:**
   - Revisar `Creador → Configuración → APIsPERU` para ver cuota mensual global y posibles HTTP `401`/`429` del proveedor.
   - Revisar `usage/{companyId}_{aaaamm}` y límite por minuto (`60 req/min`) o tope diario (`800/día` por empresa). La app sigue permitiendo registro manual offline sin detener la operación.
4. **Reglas Firestore rechazan lectura/escritura tras un cambio:**
   - Ejecutar `npx eslint firestore.rules` y `node --import tsx --test firestore.rules.test.ts` antes de volver a desplegar reglas.
   - Verificar si el chofer fue desactivado (`access_grants/{uid}.active == false`) o si el bus está archivado (`archived == true`) o la empresa suspendida (`manualSuspended == true`).
5. **Aviso prolongado `"Conectando…"` al abrir:**
   - Normal durante arranque en frío (*cold start*) de servidores gratuitos como Render (15–40 s). Si persiste, revisar logs del proceso Node en el hosting.
