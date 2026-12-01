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

export interface PricingPackage {
  id: string;
  name: string;
  target: PackageTarget;
  pricePen: number;
  includedBuses: number;
  extraBusFeePen: number;
  billingDays: number;
  active: boolean;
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
  companyBasicFeePen?: number;
  companyBasicBusLimit?: number;
  companyProFeePen?: number;
  companyProBusLimit?: number;
  autoBillOnBusAdd?: boolean;
  automationWebhookUrl?: string;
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
  extraBusFeePen?: number;
  billingExternalId?: string;
  trialStartedAtMs: number;
  trialEndsAtMs: number;
  subscriptionEndsAtMs: number;
  manualSuspended: boolean;
  suspensionReason?: string;
  lastDriverInviteCode?: string;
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
  busName?: string;
  accountType?: AccountType;
  companyId?: string;
  companyName?: string;
  ruc?: string;
  packageId?: string;
  packageName?: string;
  includedBuses?: number;
  extraBusFeePen?: number;
  monthlyFeePen?: number;
  billingExternalId?: string;
  trialStartedAtMs: number;
  trialEndsAtMs: number;
  subscriptionEndsAtMs: number;
  manualSuspended: boolean;
  suspensionReason?: string;
  renewalRequestedAtMs?: number;
  renewalNote?: string;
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

export interface PendingConfirmation {
  title: string;
  description: string;
  details?: string[];
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void> | void;
}
