export type KronosClaimRole = 'creador' | 'empresa' | 'chofer';

export type UserRole = 'duena' | 'chofer' | 'supervisor';

export type ScanMode = 'ingreso_manana' | 'salida_bus' | 'permiso' | 'abandono';

export type WorkerStatus = 'LABORANDO' | 'NUEVO' | 'CESADO' | 'NO_PERTENECE';

export type ManualStatusOverride = 'AUTO' | 'LABORANDO' | 'NUEVO';

export type PassengerDocumentType = 'DNI' | 'CE' | 'PASAPORTE' | 'OTRO';

export interface AccessPermissions {
  canScan: boolean;
  canViewControl: boolean;
  canExportGarita: boolean;
  canSendWhatsapp: boolean;
  canEditRoster: boolean;
  canManageBuses: boolean;
}

export interface AccessGrant extends AccessPermissions {
  id: string;
  uid?: string;
  username?: string;
  email: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  status?: 'ACTIVE' | 'DISABLED' | 'BAJA';
  allowedBusIds: string[];
  companyId?: string;
  companyOwnerEmail?: string;
  mustChangePassword?: boolean;
  archivedAtMs?: number;
  lastAccessAtMs?: number;
  ownerUid: string;
}

export type ScannerPreferenceMode = 'auto' | 'camera' | 'bluetooth';

export interface PlatformSettingsConfig {
  alertDaysBefore?: number;
  publicAppUrl?: string;
  providerName?: string;
  providerWhatsapp?: string;
  providerEmail?: string;
  apisPeruMonthlyLimit?: number;
  legalVersion?: string;
  legalPrivacyText?: string;
  legalTermsText?: string;
  updatedByEmail?: string;
  updatedAtMs?: number;
}

export interface MonthlyUsageRecord {
  id: string;
  companyId: string;
  monthKey: string;
  queriesCount: number;
  dniCount: number;
  rucCount: number;
  lastDateYmd?: string;
  updatedAtMs?: number;
}

export interface CompanyLicense {
  id: string;
  companyName: string;
  ruc?: string;
  ownerUid?: string;
  ownerEmail: string;
  ownerName: string;
  ownerPhone?: string;
  tarifaMensualPen: number;
  fechaVencimiento: string; // YYYY-MM-DD (America/Lima)
  subscriptionEndsAtMs: number;
  busesAlFijarTarifa: number;
  picoBusesCiclo: number;
  maxChoferesPorBus: number;
  manualSuspended: boolean;
  suspensionReason?: string;
  internalNote?: string;
  mustChangePassword?: boolean;
  lastActivatedAtMs?: number;
  garitaAlertHour?: string;
  legalAcceptedAtMs?: number;
  legalAcceptedVersion?: string;
  memberEmails: string[];
  createdByEmail: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export type LicenseStatusCode =
  | 'ACTIVE'
  | 'WARNING'
  | 'GRACE'
  | 'EXPORT_LOCKED'
  | 'SUSPENDED';

export interface LicenseStatusInfo {
  active: boolean;
  status: LicenseStatusCode;
  daysRemaining: number;
  effectiveEndsAtMs: number;
}

export interface BusUnit {
  id: string;
  plate: string;
  driverName: string;
  driverDni?: string;
  driverLicense?: string;
  driverEmail?: string;
  allowedEmails?: string[];
  creatorEmail?: string;
  companyId?: string;
  companyOwnerEmail?: string;
  ownerUid?: string;
  route: string;
  capacity?: number;
  clientCompany: string;
  companyRuc?: string;
  serviceCompany?: string;
  serviceRuc?: string;
  vehicleType?: string;
  garitaCheckpoint?: string;
  garitaDepartureTime?: string;
  garitaManualDepartureTime?: string;
  garitaNotes?: string;
  shift: 'MAÑANA' | 'TARDE' | 'NOCHE';
  spreadsheetId: string;
  spreadsheetTitle: string;
  archived?: boolean;
  archivedAtMs?: number;
  archivedByUid?: string;
  purgeAtMs?: number;
  createdAt: string;
  updatedAtMs?: number;
}

export interface CachedDniRecord {
  dni: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  fullName: string;
  codVerifica?: string;
  source: 'apisperu' | 'manual';
  cachedAt: string;
}

export interface CachedRucRecord {
  ruc: string;
  razonSocial: string;
  nombreComercial?: string;
  estado?: string;
  condicion?: string;
  direccion?: string;
  departamento?: string;
  provincia?: string;
  distrito?: string;
  source: 'apisperu' | 'manual';
  cachedAt: string;
}

export interface RosterMember {
  dni: string;
  fullName: string;
  nombres?: string;
  apellidoPaterno?: string;
  apellidoMaterno?: string;
  status: 'LABORANDO' | 'NUEVO' | 'CESADO';
  route: string;
  company: string;
  phone?: string;
  firstSeenAt: string;
  lastSeenAt?: string;
  source: 'apisperu' | 'manual';
  notes?: string;
}

export type ScanSource =
  | 'camera_pdf417'
  | 'bluetooth_hid'
  | 'manual_dni'
  | 'voice_dni'
  | 'manual_control';

export type ScanAuditAction = 'CREATED' | 'STATUS_CHANGED' | 'EDITED' | 'DELETED';

export interface ScanAuditEvent {
  id: string;
  recordId: string;
  dni?: string;
  busId: string;
  plate: string;
  date: string;
  action: ScanAuditAction;
  actorUid?: string;
  actorEmail?: string;
  actorRole: string;
  deviceId?: string;
  scanSource?: ScanSource;
  payloadHash?: string;
  changedFields?: string[];
  previousStatus?: string;
  nextStatus?: string;
  previousName?: string;
  nextName?: string;
  previousMode?: ScanMode;
  nextMode?: ScanMode;
  reason?: string;
  companyId?: string;
  companyOwnerEmail?: string;
  allowedEmails?: string[];
  createdAtMs: number;
  syncedToCloud?: boolean;
}

export type BusAuditTargetType = 'bus' | 'garita_signature' | 'roster';

export interface BusAuditEvent {
  id: string;
  busId: string;
  targetType: BusAuditTargetType;
  targetId: string;
  action: 'CREATED' | 'EDITED' | 'DELETED' | 'ARCHIVED' | 'RESTORED' | 'PURGED';
  changedFields: string[];
  summary?: string;
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  companyId?: string;
  companyOwnerEmail?: string;
  allowedEmails?: string[];
  createdAtMs?: number;
}

export interface DailyRecord {
  id: string;
  companyId?: string;
  companyOwnerEmail?: string;
  busId?: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm:ss
  tripNumber?: number;
  tripLabel?: string;
  mode: ScanMode;
  documentType?: PassengerDocumentType;
  dni: string;
  fullName: string;
  workerStatus: WorkerStatus;
  route: string;
  plate: string;
  driverName: string;
  driverEmail?: string;
  company: string;
  supervisorNote?: string;
  syncedToSheets: boolean;
  syncedToCloud?: boolean;
  tokenSpent: boolean;
  pendingLookup?: boolean;
  isManual?: boolean;
  voided?: boolean;
  voidedAtMs?: number;
  voidedByEmail?: string;
  deviceId?: string;
  scanSource?: ScanSource;
  payloadHash?: string;
  correctionCount?: number;
  lastCorrectedAtMs?: number;
  lastCorrectedByEmail?: string;
  updatedAtMs?: number;
}

export interface TripConfig {
  driverName: string;
  driverDni?: string;
  driverLicense?: string;
  plate: string;
  route: string;
  capacity?: number;
  company: string;
  companyRuc?: string;
  serviceCompany?: string;
  serviceRuc?: string;
  vehicleType?: string;
  garitaCheckpoint?: string;
  garitaTime?: string;
  garitaManualDepartureTime?: string;
  garitaDayLabel?: string;
  garitaNotes?: string;
  tripNumber?: number;
  tripLabel?: string;
  shift: 'MAÑANA' | 'TARDE' | 'NOCHE';
}

export interface SheetConfig {
  spreadsheetId: string;
  spreadsheetTitle: string;
  autoSyncOnScan: boolean;
  whatsappOwnerPhone: string;
  whatsappAdminPhone: string;
  whatsappGaritaPhone?: string;
}

export interface GaritaPartySignature {
  signerName: string;
  signerDni?: string;
  dataUrl: string;
  signedAt: string;
}

export interface GaritaReturnReceipt {
  status: 'CONFORME' | 'OBSERVADO';
  format: 'digital_firmada' | 'impresa_devuelta';
  returnedByName: string;
  returnedAt: string;
  notes?: string;
  photoDataUrl?: string;
  sealFileName?: string;
}

export interface GaritaSignatures {
  key?: string;
  companyId?: string;
  companyOwnerEmail?: string;
  busId: string;
  date: string;
  tripNumber?: number;
  tripLabel?: string;
  plate?: string;
  clientCompany?: string;
  route?: string;
  capacity?: number;
  driverName?: string;
  garitaCheckpoint?: string;
  garitaControlTime?: string;
  manualDepartureTime?: string;
  passengerCount?: number;
  corrected?: boolean;
  correctedAtMs?: number;
  correctedByEmail?: string;
  driver?: GaritaPartySignature;
  garita?: GaritaPartySignature;
  returnReceipt?: GaritaReturnReceipt;
}

export type PaymentStatus = 'pendiente' | 'pendiente_revision' | 'aprobado' | 'rechazado';

export type PaymentMethod = 'Yape' | 'Plin' | 'Transferencia';

export type PaymentApprover = 'manual';

export interface PaymentRequest {
  id: string;
  usuario_id: string;
  usuario_nombre: string;
  usuario_email: string;
  empresa_id: string;
  monto: number;
  metodo_pago: PaymentMethod;
  codigo_operacion: string;
  comprobante?: string;
  fecha_reporte_ms: number;
  inicio_periodo_ms?: number;
  fin_periodo_ms?: number;
  estado: PaymentStatus;
  motivo_rechazo?: string;
  fecha_aprobacion_ms?: number;
  aprobado_por?: PaymentApprover;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface AuditLogEntry {
  id: string;
  quien: string;
  actorUid?: string;
  actorRole?: string;
  companyId?: string;
  accion: string;
  objetivo: string;
  detalle: string;
  fechaMs: number;
}

export interface ApisPeruQuotaInfo {
  configured: boolean;
  unlimited: boolean;
  used: number;
  limit: number;
  remaining: number;
  globalMonthUsed: number;
  globalMonthLimit: number;
  monthKey?: string;
  percentUsed?: number;
  warning80?: boolean;
  globalBlocked: boolean;
  userBlocked: boolean;
}

export interface ApisPeruQueryLogEntry {
  id: string;
  type: 'DNI' | 'RUC';
  value: string;
  resultName: string;
  userEmail: string;
  at: string;
  httpStatus?: number;
}

export interface ApisPeruAdminTelemetry {
  configured: boolean;
  monthKey: string;
  monthUsed: number;
  monthLimit: number;
  percentUsed: number;
  alertLevel: 'ok' | '70' | '80' | '90' | '100';
  todayUsed: number;
  weekUsed: number;
  totalRealQueries: number;
  cacheHitsSaved: number;
  cachedDniCount: number;
  cachedRucCount: number;
  perMinuteCompanyLimit: number;
  dailyCompanyLimit: number;
  lastResetAt: string;
  updatedAt: string;
  recentRealLookups: ApisPeruQueryLogEntry[];
}

export interface DeviceSyncSummary {
  deviceId: string;
  uid?: string;
  companyId?: string;
  userEmail: string;
  displayName?: string;
  role: string;
  plate?: string;
  pendingSyncCount: number;
  pendingLookupCount: number;
  isOnline: boolean;
  lastSeenAt: string;
  forceResyncRequestedAt?: string;
}

export interface SyncConflictRecord {
  id: string;
  recordId: string;
  dni: string;
  winner: 'local' | 'cloud';
  localUpdatedAtMs: number;
  cloudUpdatedAtMs: number;
  reason: string;
  resolvedAt: string;
}

export interface CachedPlanSnapshot {
  userEmail: string;
  active: boolean;
  status: LicenseStatusCode;
  billingState?: LicenseStatusCode;
  manualSuspended?: boolean;
  subscriptionEndsAtMs?: number;
  effectiveEndsAtMs: number;
  companyId?: string;
  companyName?: string;
  cachedDate: string;
  cachedAtMs: number;
}

export interface PendingConfirmation {
  title: string;
  description: string;
  details?: string[];
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void> | void;
}
