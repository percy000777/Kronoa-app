# KRONOS · Control de Flotas y Embarque de Personal

Plataforma web instalable (**PWA offline-first**) para empresas de transporte de personal en Perú: escaneo de DNI (PDF417), registro manual multi-documento (DNI, CE, Pasaporte, Otro), hoja de garita digital con firma y exportación PDF/Excel, gestión de flota y operación multi-empresa aislada por `companyId`.

## Arquitectura y Roles

- **Frontend:** React 19, Vite, Tailwind CSS v4, IndexedDB offline (`src/services/offlineDb.ts`), escáner `html5-qrcode`, exportación `jspdf` / `xlsx` / `exceljs`.
- **Backend (`server.ts`):** Node.js >= 22 + Express en puerto `3000`, `firebase-admin` (Custom Claims, gestión de cuentas, purga automática de 28 días), proxy centralizado de APISPERU y `rateLimiter.ts`.
- **Base de datos y reglas (`firestore.rules`):** Firestore con aislamiento estricto por Custom Claims (`role` y `companyId`) sin lecturas con `get()`/`exists()` en reglas `allow list`.

### Roles del sistema

| Rol (`claim.role`) | Pestañas / Acceso | Alcance |
|---|---|---|
| **creador** | Cobranza, Empresas, Configuración, Estado del sistema | Alta/suspensión de empresas, cobro manual, vista de soporte **solo lectura** (con auditoría). No crea/edita buses ni choferes. |
| **empresa** | Resumen, Registrar, Control, Garita, Ajustes | Gestión completa de su flota (buses ilimitados, archivo 28 días, choferes por bus, padrón, reportes y pagos). |
| **chofer** | Registrar, Garita | Operación limitada exclusivamente a su bus asignado. No ve cobros, tarifas ni vencimientos. |

## Requisitos e Inicio Rápido

1. Node.js `>= 22.12.0`
2. Instalar dependencias:
   ```bash
   npm install
   ```
3. Configurar variables de entorno copiando `.env.example` a `.env`:
   - `CREATOR_EMAIL`
   - `FIREBASE_SERVICE_ACCOUNT_JSON`
   - `APISPERU_TOKEN`
   - `KRONOS_PUBLIC_URL`
   - `CHOFER_EMAIL_DOMAIN`
4. Desarrollo local:
   ```bash
   npm run dev
   ```
5. Compilación y producción:
   ```bash
   npm run build
   npm start
   ```

## Verificación y Pruebas

- Chequeo de tipos TypeScript:
  ```bash
  npm run lint
  ```
- Validación de reglas de seguridad Firestore:
  ```bash
  npx eslint firestore.rules
  ```
- Pruebas automatizadas (facturación, purga 28 días, APISPERU, QR offline, reglas Firestore y recorrido completo):
  ```bash
  node --import tsx --test src/services/billingState.test.ts src/utils/qrCode.test.ts firestore.rules.test.ts server/busPurge.test.ts server/apisperuUsage.test.ts tests/walkthrough.test.ts
  ```

## Documentación Incluida

- [`GUIA_EMPRESA.md`](./GUIA_EMPRESA.md) — Guía rápida de uso diario para dueños y administradores de empresa.
- [`MANUAL_OPERACION.md`](./MANUAL_OPERACION.md) — Manual técnico de operación, despliegue, respaldos y rotación de claves para el operador.
- [`CONTRATO_MODELO.md`](./CONTRATO_MODELO.md) — Borrador de contrato B2B de prestación del servicio y encargo de tratamiento (Ley N° 29733).