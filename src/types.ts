export type UserRole = 'duena' | 'chofer' | 'supervisor';

export type ScanMode = 'ingreso_manana' | 'salida_bus' | 'permiso' | 'abandono';

export type WorkerStatus = 'LABORANDO' | 'NUEVO' | 'CESADO' | 'NO_PERTENECE';

export type ManualStatusOverride = 'AUTO' | 'LABORANDO' | 'NUEVO';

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
  email: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  allowedBusIds: string[]; // empty = all assigned buses
  companyId?: string;
  companyOwnerEmail?: string;
  driverInviteCode?: string;
  ownerUid: string;
}

export interface OwnerDesignation {
  ownerEmail: string;
  ownerName: string;
  assignedByEmail: string;
  createdAt?: string;
  updatedAt?: string;
}

export type PackageTarget = 'conductor' | 'empresa';

export type BillingCycle = 'mensual' | 'trimestral' | 'anual';

export type PaymentOperationType =
  | 'renovacion'
  | 'buses_extra'
  | 'mejora_plan'
  | 'bajar_plan';

export type ScannerPreferenceMode = 'auto' | 'camera' | 'bluetooth';

export interface PricingPackage {
  id: string;
  name: string;
  target: PackageTarget;
  pricePen: number;
  includedBuses: number;
  extraBusFeePen: number;
  billingDays: number;
  active: boolean;
  isPopular?: boolean;
  description?: string;
  automationCode?: string;
  sortOrder?: number;
  updatedByEmail?: string;
  updatedAtMs?: number;
}

export interface PackageBillingSummary {
  packageId?: string;
  packageName: string;
  includedBuses: number;
  activeBuses: number;
  extraBuses: number;
  basePricePen: number;
  extraBusFeePen: number;
  extraTotalPen: number;
  totalMonthlyPen: number;
}

export interface PlatformSettingsConfig {
  trialDays: number;
  alertDaysBefore?: number;
  publicAppUrl?: string;
  providerName?: string;
  providerWhatsapp?: string;
  providerEmail?: string;
  driverMonthlyFeePen?: number;
  extraBusFeePen?: number;
  minOperationFeePen?: number;
  billingPeriodDays?: number;
  longPeriodsEnabled?: boolean;
  quarterlyDiscountPct?: number;
  annualDiscountPct?: number;
  companyBasicFeePen?: number;
  companyBasicBusLimit?: number;
  companyProFeePen?: number;
  companyProBusLimit?: number;
  autoBillOnBusAdd?: boolean;
  financeServerPen?: number;
  financeFirebasePen?: number;
  financeApisPeruPen?: number;
  financeDomainPen?: number;
  financeOtherPen?: number;
  financeVarBusPen?: number;
  financeCommissionPct?: number;
  financeExchangeRate?: number;
  updatedByEmail?: string;
  updatedAtMs?: number;
}

export type AccessRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface AccessRequest {
  uid: string;
  email: string;
  displayName: string;
  companyName?: string;
  phone?: string;
  notes?: string;
  status: AccessRequestStatus;
  grantedDays?: number;
  companyId?: string;
  grantedByEmail?: string;
  grantedAtMs?: number;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface CompanyLicense {
  id: string;
  companyName: string;
  ruc?: string;
  ownerEmail: string;
  ownerName: string;
  ownerPhone?: string;
  activationCode?: string;
  buyerConfirmed?: boolean;
  buyerConfirmedEmail?: string;
  buyerConfirmedAtMs?: number;
  monthlyFeePen?: number;
  packageId?: string;
  packageName?: string;
  includedBuses?: number;
  extraBusesPurchased?: number;
  allowedUsers?: number;
  extraBusFeePen?: number;
  billingExternalId?: string;
  trialStartedAtMs: number;
  trialEndsAtMs: number;
  subscriptionEndsAtMs: number;
  manualSuspended: boolean;
  suspensionReason?: string;
  lastActivatedAtMs?: number;
  lastActivatedPlanName?: string;
  lastDriverInviteCode?: string;
  pendingDowngradePackageId?: string;
  pendingDowngradePackageName?: string;
  pendingBusReduction?: number;
  renewalScheduledStartMs?: number;
  renewalScheduledEndMs?: number;
  scheduledPlanId?: string;
  scheduledPlanName?: string;
  trialBlockedDuplicate?: boolean;
  memberEmails: string[];
  createdByEmail: string;
}

export interface ActivationInvite {
  code: string;
  companyId: string;
  companyName: string;
  status: 'PENDING' | 'CLAIMED';
  expectedEmail?: string;
  claimedByEmail?: string;
  createdByEmail: string;
}

export interface DriverInvite {
  inviteCode: string;
  companyId: string;
  companyOwnerEmail: string;
  companyName: string;
  busId: string;
  busPlate: string;
  driverName: string;
  driverDni?: string;
  driverLicense?: string;
  driverPhone?: string;
  route?: string;
  expectedEmail?: string;
  status: 'PENDING' | 'CLAIMED';
  claimedByEmail?: string;
  ownerUid: string;
}

export type LicenseStatusCode = 'TRIAL' | 'ACTIVE' | 'EXPIRED' | 'SUSPENDED';

export interface LicenseStatusInfo {
  active: boolean;
  status: LicenseStatusCode;
  daysRemaining: number;
  effectiveEndsAtMs: number;
  inTrial: boolean;
}

export type AccountType = 'conductor' | 'empresa';

export interface DriverLicense {
  uid: string;
  email: string;
  displayName: string;
  phone?: string;
  dni?: string;
  busName?: string;
  accountType?: AccountType;
  companyId?: string;
  companyName?: string;
  ruc?: string;
  packageId?: string;
  packageName?: string;
  includedBuses?: number;
  extraBusesPurchased?: number;
  allowedUsers?: number;
  extraBusFeePen?: number;
  monthlyFeePen?: number;
  billingExternalId?: string;
  trialStartedAtMs: number;
  trialEndsAtMs: number;
  subscriptionEndsAtMs: number;
  manualSuspended: boolean;
  suspensionReason?: string;
  lastActivatedAtMs?: number;
  lastActivatedPlanName?: string;
  renewalRequestedAtMs?: number;
  renewalNote?: string;
  renewalScheduledStartMs?: number;
  renewalScheduledEndMs?: number;
  scheduledPlanId?: string;
  scheduledPlanName?: string;
  trialBlockedDuplicate?: boolean;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface BusUnit {
  id: string;
  plate: string;
  driverName: string;
  driverDni?: string;
  driverLicense?: string;
  driverEmail?: string;
  creatorEmail?: string;
  companyId?: string;
  companyOwnerEmail?: string;
  ownerUid?: string;
  route: string;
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
  lastDriverInviteCode?: string;
  createdAt: string;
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
  dni: string;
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
  action: 'CREATED' | 'EDITED' | 'DELETED';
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
  tripNumber?: number; // 1, 2, 3... para múltiples viajes del mismo bus en el día
  tripLabel?: string; // Ej. "Entrada 06:00 - Salida 14:00" o "Viaje 2 (09:00 - 17:00)"
  mode: ScanMode;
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
  driverName?: string;
  garitaCheckpoint?: string;
  garitaControlTime?: string;
  manualDepartureTime?: string;
  passengerCount?: number;
  driver?: GaritaPartySignature;
  garita?: GaritaPartySignature;
  returnReceipt?: GaritaReturnReceipt;
}

export interface MakeDispatchLog {
  id: string;
  event: string;
  delivered: boolean;
  httpStatus?: number;
  error?: string;
  timestamp: string;
}

export interface MakeIntegrationStatus {
  configured: boolean;
  makeWebhookUrl: string;
  hasSecret: boolean;
  autoSendScan: boolean;
  autoSendCritical: boolean;
  autoSendGarita: boolean;
  autoSendBilling?: boolean;
  recentLogs: MakeDispatchLog[];
}

export type PaymentStatus = 'pendiente' | 'pendiente_revision' | 'aprobado' | 'rechazado';

export type PaymentMethod = 'Yape' | 'Plin' | 'Transferencia' | 'Pasarela';

export type PaymentApprover = 'manual' | 'bot' | 'pasarela';

export interface PaymentRequest {
  id: string;
  usuario_id: string;
  usuario_nombre: string;
  usuario_email: string;
  empresa_id?: string;
  tipo: 'chofer' | 'empresa';
  tipo_operacion?: PaymentOperationType;
  ciclo?: BillingCycle;
  dias_prorrateados?: number;
  plan_solicitado_id: string;
  plan_solicitado_nombre: string;
  buses_plan: number;
  buses_adicionales: number;
  monto: number;
  comision?: number;
  monto_neto?: number;
  metodo_pago: PaymentMethod;
  proveedor?: string;
  codigo_operacion: string;
  comprobante?: string;
  fecha_reporte_ms: number;
  inicio_periodo_ms?: number;
  fin_periodo_ms?: number;
  estado: PaymentStatus;
  motivo_rechazo?: string;
  fecha_aprobacion_ms?: number;
  aprobado_por?: PaymentApprover;
  codigo_transaccion_externa?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface TrialCheckResult {
  eligible: boolean;
  reason?: string;
  matchedField?: 'ruc' | 'dni' | 'phone';
  existingOwnerEmailMasked?: string;
}

export interface TrialAbuseLogEntry {
  id: string;
  matchedField: 'ruc' | 'dni' | 'phone';
  matchedValue: string;
  attemptedEmail: string;
  accountType: AccountType;
  at: string;
}

export interface BillingCalculationResult {
  operationType: PaymentOperationType;
  cycle: BillingCycle;
  baseAmountPen: number;
  proratedDays: number;
  extraBusesAmountPen: number;
  discountPct: number;
  discountAmountPen: number;
  minFeeApplied: boolean;
  totalToPayNowPen: number;
  nextRenewalMonthlyPen: number;
  nextRenewalCyclePen: number;
  inicioPeriodoMs: number;
  finPeriodoMs: number;
  summaryText: string;
}

export interface AuditLogEntry {
  id: string;
  quien: string;
  accion: string;
  objetivo: string;
  detalle: string;
  fechaMs: number;
}

export interface PlanQuotaStatus {
  accountType: AccountType;
  inTrial: boolean;
  isExpired: boolean;
  isSuspended: boolean;
  active: boolean;
  daysRemaining: number;
  effectiveEndsAtMs: number;
  includedPlanBuses: number;
  extraBuses: number;
  allowedBuses: number;
  allowedUsers: number;
  activeBuses: number;
  activeUsers: number;
  canAddBus: boolean;
  canAddUser: boolean;
  exceedsPostTrialLimit: boolean;
  packageId?: string;
  packageName: string;
}

export interface ApisPeruQuotaInfo {
  configured: boolean;
  unlimited: boolean;
  used: number;
  limit: number;
  remaining: number;
  globalMonthUsed: number;
  globalMonthLimit: number;
  globalBlocked: boolean;
  userBlocked: boolean;
  isTrial: boolean;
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
  hasCustomToken: boolean;
  tokenMask: string;
  tokenSource: 'admin' | 'env' | 'none';
  monthKey: string;
  monthUsed: number;
  monthLimit: number;
  percentUsed: number;
  alertLevel: 'ok' | '70' | '90' | '100';
  todayUsed: number;
  weekUsed: number;
  totalRealQueries: number;
  cacheHitsSaved: number;
  cachedDniCount: number;
  cachedRucCount: number;
  trialUserLimit: number;
  paidUserLimit: number;
  perMinuteUserLimit: number;
  lastResetAt: string;
  updatedAt: string;
  recentRealLookups: ApisPeruQueryLogEntry[];
}

export interface DeviceSyncSummary {
  deviceId: string;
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
  billingState?: 'ACTIVE' | 'WARNING' | 'GRACE' | 'EXPORT_LOCKED' | 'SUSPENDED';
  manualSuspended?: boolean;
  trialEndsAtMs?: number;
  subscriptionEndsAtMs?: number;
  effectiveEndsAtMs: number;
  companyId?: string;
  companyName?: string;
  packageName?: string;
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
