# Contrato Modelo de Prestación de Servicio SaaS — KRONOS

> **Aviso:** Este documento es un **borrador modelo operativo y comercial** adaptado al funcionamiento técnico de KRONOS en Perú. Antes de suscribirlo formalmente con clientes, revísalo con tu asesor legal.

---

**CONTRATO DE LICENCIA DE USO DE SOFTWARE Y ENCARGO DE TRATAMIENTO DE DATOS (“KRONOS”)**

Conste por el presente documento el Contrato de Prestación de Servicio Digital que celebran:
- **EL OPERADOR:** `[Nombre o Razón Social del Operador de KRONOS]`, con RUC `[N° RUC]`, domicilio en `[Dirección]`, correo `[Correo oficial]` y WhatsApp `[Número oficial]`; y
- **LA EMPRESA CLIENTE:** `[Razón Social de la Empresa de Transporte]`, con RUC `[N° RUC]`, representada por `[Nombre del Representante]`, con cuenta titular `[Correo del Dueño]`.

---

## CLÁUSULA PRIMERA: OBJETO DEL SERVICIO

EL OPERADOR concede a LA EMPRESA CLIENTE acceso no exclusivo e intransferible a la plataforma web y aplicación instalable (PWA) **KRONOS** para el control diario de embarque de personal, emisión de hojas de garita digitales, gestión de unidades de transporte (sin límite de buses) y administración de cuentas de choferes asignadas a cada unidad.

---

## CLÁUSULA SEGUNDA: CUOTA MENSUAL, COBRANZA Y MORA

1. **Tarifa mensual:** LA EMPRESA CLIENTE abonará una cuota mensual fija de **S/ `[MONTO]`** (Soles), pagadera por adelantado o en la fecha de vencimiento registrada en la plataforma.
2. **Medios de pago:** El abono se realiza mediante **Yape, Plin o Transferencia Bancaria** a las cuentas informadas en el módulo *Mi cuota y pagos* de la aplicación, reportando el código de operación para validación manual por EL OPERADOR.
3. **Período de gracia y restricción progresiva:**
   - **Días 1 a 3 posteriores al vencimiento (Gracia):** el servicio continúa plenamente operativo; se muestra un recordatorio de pago al dueño de LA EMPRESA CLIENTE (nunca a los choferes).
   - **Desde el día 4 de vencimiento (Exportación pausada):** el escaneo, registro manual y sincronización de viajes continúan activos para no interrumpir la operación en campo, pausándose únicamente la exportación PDF/Excel hasta registrar o regularizar el pago.
4. **Suspensión por falta de pago prolongada:** A partir del incumplimiento persistente (referencialmente desde el día 7+ o previo aviso), EL OPERADOR podrá suspender manualmente el acceso de escritura de LA EMPRESA CLIENTE hasta la confirmación del abono pendiente, sin pérdida inmediata de la información vigente.

---

## CLÁUSULA TERCERA: PROTECCIÓN DE DATOS PERSONALES (LEY N° 29733)

En estricta observancia de la **Ley N° 29733 (Ley de Protección de Datos Personales del Perú)** y su Reglamento:

1. **Roles legales:**
   - **LA EMPRESA CLIENTE es la única Responsable / Titular** del banco de datos personales de sus pasajeros, trabajadores embarcados y choferes, garantizando contar con la base legal correspondiente para el registro de abordaje.
   - **EL OPERADOR actúa exclusivamente como Encargado del Tratamiento**, limitándose a almacenar, sincronizar y mostrar dicha información por cuenta e instrucción de LA EMPRESA CLIENTE, sin vender, ceder ni explotar comercialmente los datos para fines propios.
2. **Minimización y seguridad:**
   - KRONOS **no almacena fotografías del DNI** ni el texto bruto completo del código PDF417/QR; genera únicamente una huella criptográfica **SHA-256** de respaldo.
   - Los registros de auditoría operativa del sistema no almacenan números de documento ni nombres de pasajeros.
   - Cada empresa opera en un entorno lógicamente aislado por identificador de empresa (`companyId`).
3. **Acceso de soporte en solo lectura:** EL OPERADOR (rol Creador) no puede crear, modificar ni eliminar unidades, choferes o registros de pasajeros de LA EMPRESA CLIENTE. Toda visualización de soporte técnico se ejecuta en **solo lectura** y queda registrada de forma inmutable en la bitácora de auditoría visible para LA EMPRESA CLIENTE.

---

## CLÁUSULA CUARTA: ARCHIVO DE UNIDADES Y RETENCIÓN DE 28 DÍAS

1. Cuando LA EMPRESA CLIENTE archive un bus, los choferes asignados exclusivamente a dicha unidad quedarán desactivados automáticamente y el bus dejará de operar.
2. **Plazo de retención de 28 días:** El historial completo del bus archivado (registros diarios, hojas de garita, firmas y cuentas asociadas) permanecerá disponible en **solo lectura para exportación en Excel o restauración durante veintiocho (28) días calendario**.
3. **Purga definitiva:** Cumplidos los 28 días sin restauración (o antes, si el dueño de LA EMPRESA CLIENTE ejecuta la eliminación definitiva anticipada), el sistema eliminará de manera automática e irreversible el bus, todos sus registros vinculados y las cuentas de chofer exclusivas.

---

## CLÁUSULA QUINTA: DEVOLUCIÓN Y ELIMINACIÓN DE DATOS AL TÉRMINO DEL SERVICIO

1. **Autonomía de exportación:** En cualquier momento durante la vigencia del contrato y antes de su baja, LA EMPRESA CLIENTE puede descargar íntegramente sus registros históricos en formato Excel (`.xlsx`) y su respaldo técnico (`.kronos.json`) desde el módulo *Ajustes → Sistema*.
2. **Solicitud de baja / Derechos ARCO:** Al finalizar la relación contractual o ante solicitud expresa de eliminación registrada en la aplicación o vía correo oficial, EL OPERADOR facilitará un plazo prudencial (hasta 15 días hábiles salvo solicitud inmediata confirmada) para que LA EMPRESA CLIENTE verifique la descarga de su información, tras lo cual procederá con la supresión definitiva de las cuentas y datos de la empresa en los servidores activos.

---

## CLÁUSULA SEXTA: DISPONIBILIDAD Y OPERACIÓN OFFLINE

EL OPERADOR realiza sus mejores esfuerzos para mantener la disponibilidad continua del servicio en la nube. Ante eventuales interrupciones de red móvil o mantenimiento del servidor, la aplicación KRONOS mantiene el registro operativo local (*offline*) en los dispositivos autorizados y sincroniza automáticamente al restablecer la conexión.

---

Suscrito electrónicamente mediante aceptación registrada con fecha y versión dentro de la plataforma KRONOS, o firmado en señal de conformidad en `[Ciudad, Perú]`, el `[Fecha]`.

| Por EL OPERADOR | Por LA EMPRESA CLIENTE |
|---|---|
| Nombre: `____________________` | Nombre: `____________________` |
| Cargo / RUC: `________________` | Cargo / RUC: `________________` |
