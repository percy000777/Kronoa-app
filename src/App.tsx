import React, {Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ClipboardList,
  Clock,
  Cloud,
  CreditCard,
  Edit3,
  FileText,
  KeyRound,
  LogOut,
  QrCode,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import {
  EXPORT_LOCKED_DRIVER_MESSAGE,
  EXPORT_LOCKED_OWNER_MESSAGE,
  formatLimaCutoffDateFull,
  formatLimaCutoffDayLabel,
  getBillingState,
  type BillingCompanyInput,
} from './services/billingState';
import {AuthGateScreen, type AuthSignupPayload} from './components/AuthGateScreen';
import {BusModal} from './components/BusModal';
import {ConfirmationModal} from './components/ConfirmationModal';
import {KronosLogoMark} from './components/KronosLogoMark';
import {LegalModal, type LegalTab} from './components/LegalModal';
import {
  NewAccountRoleModal,
  type NewGoogleSetupResult,
} from './components/NewAccountRoleModal';
import {PWAInstallButton} from './components/PWAInstallButton';
import {SupportBotDrawer} from './components/SupportBotDrawer';
import {useOnlineStatus} from './hooks/useOnlineStatus';
import {usePWAInstall} from './hooks/usePWAInstall';
import {
  CURRENT_APP_VERSION,
  applyPendingPwaUpdate,
  getAppUpdateState,
  resolveDirectApkUrl,
  subscribeAppUpdates,
  type AppUpdateState,
} from './services/appUpdater';
import {
  postDeviceSyncHeartbeat,
  resolveDniZeroToken,
  saveDniEverywhere,
  syncCentralCacheIncremental,
} from './services/dniResolver';
import {
  DEFAULT_APK_BACKEND_URL,
  apiUrl,
  isEmbeddedInAppBrowser,
  remoteFallbackApiUrl,
  setRemoteApiFallbackUrl,
} from './utils/appUrls';

function lazyWithRetry<T extends React.ComponentType<any>>(
  importer: () => Promise<{default: T}>
) {
  return lazy(async () => {
    try {
      return await importer();
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 300));
      return importer();
    }
  });
}

const RegisterTab = lazyWithRetry(() =>
  import('./components/RegisterTab').then((m) => ({default: m.RegisterTab}))
);
const MakeBotsTab = lazyWithRetry(() =>
  import('./components/MakeBotsTab').then((m) => ({default: m.MakeBotsTab}))
);
const ConfigGuideTab = lazyWithRetry(() =>
  import('./components/ConfigGuideTab').then((m) => ({default: m.ConfigGuideTab}))
);
const ControlTab = lazyWithRetry(() =>
  import('./components/ControlTab').then((m) => ({default: m.ControlTab}))
);
const CreatorCompaniesTab = lazyWithRetry(() =>
  import('./components/CreatorCompaniesTab').then((m) => ({default: m.CreatorCompaniesTab}))
);
const DriverPlanTab = lazyWithRetry(() =>
  import('./components/DriverPlanTab').then((m) => ({default: m.DriverPlanTab}))
);
const GaritaTab = lazyWithRetry(() =>
  import('./components/GaritaTab').then((m) => ({default: m.GaritaTab}))
);
const EmpresaDashboardTab = lazyWithRetry(() =>
  import('./components/EmpresaDashboardTab').then((m) => ({default: m.EmpresaDashboardTab}))
);
const KronosTourSimulator = lazyWithRetry(() =>
  import('./components/KronosTourSimulator').then((m) => ({default: m.KronosTourSimulator}))
);
import {
  DEFAULT_PLATFORM_SETTINGS,
  DEFAULT_PRICING_PACKAGES,
  OWNER_ADMIN_EMAIL,
  buildRecordAllowedEmails,
  checkIsDelegatedAdmin,
  claimDriverKey,
  computeCompanyLicenseStatus,
  computePackageBillingSummary,
  computePlanQuotaStatus,
  confirmCompanyPurchase,
  createDriverInvite,
  deleteBusFromFirestore,
  deleteDailyRecordFromFirestore,
  deleteDriverInvite,
  ensureDriverTrialOnLogin,
  ensureSelfCompanyForOwner,
  isOwnerAdminUser,
  pushDailyRecordToFirestore,
  pushGaritaSignaturesToFirestore,
  recordBusAuditEvent,
  refreshMyDriverLicenseFromServer,
  removeAccessGrant,
  requestDriverLicenseRenewal,
  sanitizeId,
  subscribeAllAccessGrants,
  subscribeAllDriverLicenses,
  subscribeAllPayments,
  subscribeAuditLogs,
  subscribeCompanies,
  subscribeDailyRecords,
  subscribeDriverInvites,
  subscribeGaritaSignatures,
  subscribeMyAccessGrant,
  subscribeMyDriverLicense,
  subscribeMyPayments,
  subscribePlatformSettings,
  subscribePricingPackages,
  subscribeSharedBuses,
  syncAllBusesToFirestore,
  syncBusToFirestore,
  testFirestoreConnection,
  updateMyDriverProfile,
  upsertAccessGrant,
} from './services/firebaseDb';
import {
  auth,
  emailSignIn,
  googleSignIn,
  initAuth,
  logout,
} from './services/googleAuth';
import {
  bulkPutDailyRecordsLocal,
  clearSensitiveDataOnLogout,
  clearTenantDataLocal,
  createDefaultBusUnit,
  DEFAULT_SHEET_CONFIG,
  DEFAULT_TRIP_CONFIG,
  deleteBusLocal,
  deleteDailyRecordLocal,
  deleteRosterMemberLocal,
  exportOfflineSnapshot,
  getAllBusesLocal,
  getAllCachedDnisLocal,
  getAllDailyRecordsLocal,
  getAllGaritaSignaturesLocal,
  getAllRosterLocal,
  getCachedPlanSnapshotLocal,
  getGaritaSignaturesLocal,
  getMeta,
  getOrCreateDeviceId,
  getOrCreateDeviceIdSync,
  importOfflineSnapshot,
  logSyncConflictLocal,
  markScanAuditSyncedForRecordLocal,
  putBusLocal,
  putDailyRecordLocal,
  putGaritaSignaturesLocal,
  putRosterMemberLocal,
  putScanAuditEventLocal,
  setCachedPlanSnapshotLocal,
  setMeta,
} from './services/offlineDb';
import {buildGaritaRows} from './services/garitaRows';
import {getDeviceHhMm} from './services/pdfExport';
import {getLocalYmd, getOperationalDateInfo} from './utils/operationalDate';
import type {
  AccessGrant,
  AccessPermissions,
  AccountType,
  AuditLogEntry,
  BusUnit,
  CachedPlanSnapshot,
  CompanyLicense,
  DailyRecord,
  DriverInvite,
  DriverLicense,
  GaritaPartySignature,
  GaritaReturnReceipt,
  GaritaSignatures,
  MakeIntegrationStatus,
  PaymentRequest,
  PendingConfirmation,
  PlatformSettingsConfig,
  PlanQuotaStatus,
  PricingPackage,
  RosterMember,
  ScanAuditAction,
  ScanAuditEvent,
  SheetConfig,
  TripConfig,
  UserRole,
} from './types';

type ActiveTab =
  | 'registro'
  | 'control'
  | 'garita'
  | 'plan'
  | 'empresa'
  | 'empresas'
  | 'make'
  | 'config';

function hasExplicitTabInUrl(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(new URLSearchParams(window.location.search).get('tab'));
}

function getInitialTabFromUrl(): ActiveTab {
  if (typeof window === 'undefined') return 'registro';
  const param = new URLSearchParams(window.location.search).get('tab');
  if (param === 'make') return 'make';
  if (
    param === 'registro' ||
    param === 'control' ||
    param === 'garita' ||
    param === 'plan' ||
    param === 'empresa' ||
    param === 'empresas' ||
    param === 'config'
  ) {
    return param;
  }
  return 'registro';
}

function resolveBusForRecord(record: DailyRecord, buses: BusUnit[]): BusUnit | undefined {
  if (record.busId) {
    const byId = buses.find((b) => b.id === record.busId);
    if (byId) return byId;
  }
  return buses.find((b) => b.plate.toUpperCase() === record.plate.toUpperCase());
}

export default function App() {
  const isOnline = useOnlineStatus();
  const [clockTick, setClockTick] = useState<number>(() => Date.now());
  const calendarTodayStr = useMemo(() => getLocalYmd(new Date(clockTick)), [clockTick]);

  useEffect(() => {
    const refreshClockIfChanged = () => {
      const nowMs = Date.now();
      const nowDate = new Date(nowMs);
      setClockTick((prevMs) => {
        const prevDate = new Date(prevMs);
        if (
          getLocalYmd(prevDate) !== getLocalYmd(nowDate) ||
          prevDate.getHours() !== nowDate.getHours()
        ) {
          return nowMs;
        }
        return prevMs;
      });
    };

    const intervalId = window.setInterval(refreshClockIfChanged, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshClockIfChanged();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', refreshClockIfChanged);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', refreshClockIfChanged);
    };
  }, []);

  const [activeTab, setActiveTab] = useState<ActiveTab>(getInitialTabFromUrl);
  const [legalModalTab, setLegalModalTab] = useState<LegalTab | null>(null);
  const [role, setRole] = useState<UserRole>('chofer');
  const [buses, setBuses] = useState<BusUnit[]>([]);
  const [activeBusId, setActiveBusId] = useState<string>('');
  const [sheetConfig, setSheetConfig] = useState<SheetConfig>(DEFAULT_SHEET_CONFIG);
  const [busModalOpen, setBusModalOpen] = useState(false);
  const [editingBus, setEditingBus] = useState<BusUnit | null>(null);
  const [roster, setRoster] = useState<RosterMember[]>([]);
  const [records, setRecords] = useState<DailyRecord[]>([]);
  const [cachedDniCount, setCachedDniCount] = useState(0);
  const [loadingLocal, setLoadingLocal] = useState(true);

  const initialInviteCode = useMemo(() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('invite') || params.get('codigo') || '';
    return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  }, []);

  const [user, setUser] = useState<User | null>(null);
  const [authInitialized, setAuthInitialized] = useState(false);
  const [signingInGate, setSigningInGate] = useState(false);
  const [authGateError, setAuthGateError] = useState<string | null>(null);
  const [authAccountType] = useState<AccountType>(() => {
    if (typeof window !== 'undefined') {
      const modo = new URLSearchParams(window.location.search).get('modo');
      if (modo === 'empresa') return 'empresa';
    }
    if (initialInviteCode.startsWith('DR')) return 'conductor';
    return 'empresa';
  });
  const [needsGoogleRoleSetup, setNeedsGoogleRoleSetup] = useState(false);
  const [savingGoogleRoleSetup, setSavingGoogleRoleSetup] = useState(false);
  const [showOnboardingTour, setShowOnboardingTour] = useState(false);
  const [hasAdminClaim, setHasAdminClaim] = useState(false);
  const [isDelegatedAdmin, setIsDelegatedAdmin] = useState(false);

  const [platformSettings, setPlatformSettings] = useState<PlatformSettingsConfig>(
    DEFAULT_PLATFORM_SETTINGS
  );
  const [pricingPackages, setPricingPackages] = useState<PricingPackage[]>(
    DEFAULT_PRICING_PACKAGES
  );
  const [configInitialSection, setConfigInitialSection] = useState<
    'flota' | 'paquetes' | 'sistema'
  >('flota');
  const [driverLicenses, setDriverLicenses] = useState<DriverLicense[]>([]);
  const [myDriverLicense, setMyDriverLicense] = useState<DriverLicense | null>(null);
  const [driverLicenseLoaded, setDriverLicenseLoaded] = useState(false);
  const [companies, setCompanies] = useState<CompanyLicense[]>([]);
  const [driverInvites, setDriverInvites] = useState<DriverInvite[]>([]);
  const [accessGrants, setAccessGrants] = useState<AccessGrant[]>([]);
  const [myGrant, setMyGrant] = useState<AccessGrant | null>(null);
  const [allPayments, setAllPayments] = useState<PaymentRequest[]>([]);
  const [myPayments, setMyPayments] = useState<PaymentRequest[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [refreshingLicense, setRefreshingLicense] = useState(false);
  const [requestingRenewal, setRequestingRenewal] = useState(false);
  const [cloudBusesLoaded, setCloudBusesLoaded] = useState(false);

  const [toast, setToast] = useState<{text: string; tone: 'ok' | 'err' | 'info'} | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation | null>(null);
  const [apisperuOk, setApisPeruOk] = useState<boolean | null>(null);
  const [unlockedPinLevel, setUnlockedPinLevel] = useState<'none' | 'chofer' | 'admin'>('none');
  const [activeTripNumber, setActiveTripNumber] = useState<number>(1);
  const [tripLabelsByBusDate, setTripLabelsByBusDate] = useState<
    Record<string, Record<number, string>>
  >({});
  const [extraTripsByBusDate, setExtraTripsByBusDate] = useState<Record<string, number[]>>({});
  const [garitaSignatures, setGaritaSignatures] = useState<GaritaSignatures>({
    busId: 'bus_principal',
    date: calendarTodayStr,
    tripNumber: 1,
  });
  const [allGaritaSignatures, setAllGaritaSignatures] = useState<GaritaSignatures[]>([]);
  const [makeStatus, setMakeStatus] = useState<MakeIntegrationStatus | null>(null);
  const [manualTransferring, setManualTransferring] = useState(false);
  const [sharedAppUrl, setSharedAppUrl] = useState<string>('');
  const [serverCustomDomain, setServerCustomDomain] = useState<string>('');
  const [apkDownloadUrl, setApkDownloadUrl] = useState<string>('');
  const [appUpdateState, setAppUpdateState] = useState<AppUpdateState>(getAppUpdateState);
  const isInAppBrowser = useMemo(() => isEmbeddedInAppBrowser(), []);
  const [deviceId, setDeviceId] = useState<string>(() => getOrCreateDeviceIdSync());
  const [offlinePlanSnapshot, setOfflinePlanSnapshot] = useState<CachedPlanSnapshot | null>(null);
  const [dismissedBillingBannerKey, setDismissedBillingBannerKey] = useState<string>('');
  const [isAutoSyncing, setIsAutoSyncing] = useState(false);
  const isCloudFlushingRef = useRef(false);
  const isReconnectSyncingRef = useRef(false);
  const lastForceResyncRef = useRef<string | null>(null);
  const prevOnlineRef = useRef(isOnline);
  const initialBusCloudPushRef = useRef(false);
  const creatorDefaultTabRef = useRef(false);
  const empresaDefaultTabRef = useRef(false);
  const pendingSignupBusRef = useRef<{
    accountType?: AccountType;
    driverName?: string;
    busName?: string;
    plate?: string;
    companyName?: string;
    ruc?: string;
    ownerPhone?: string;
    driverInviteCode?: string;
  } | null>(null);
  const activeBusIdRef = useRef(activeBusId);
  activeBusIdRef.current = activeBusId;
  const activeTripNumberRef = useRef(activeTripNumber);
  activeTripNumberRef.current = activeTripNumber;
  const rosterRef = useRef(roster);
  rosterRef.current = roster;
  const busesRef = useRef(buses);
  busesRef.current = buses;
  const accessGrantsRef = useRef(accessGrants);
  accessGrantsRef.current = accessGrants;

  // Prioriza custom claims de Firebase y colección /admins/{uid}; OWNER_ADMIN_EMAIL queda como respaldo temporal
  const isCreator = useMemo(
    () => hasAdminClaim || isDelegatedAdmin || isOwnerAdminUser(user),
    [hasAdminClaim, isDelegatedAdmin, user]
  );

  const ownedCompany = useMemo(() => {
    if (!user || !user.email || isCreator) return null;
    const email = user.email.toLowerCase();
    return (
      companies.find(
        (c) =>
          (c.ownerEmail || '').toLowerCase() === email ||
          (c.buyerConfirmedEmail || '').toLowerCase() === email
      ) || null
    );
  }, [user, isCreator, companies]);

  const isEmpresaOwner = useMemo(
    () =>
      Boolean(
        user &&
          !isCreator &&
          (myDriverLicense?.accountType === 'empresa' || ownedCompany)
      ),
    [user, isCreator, myDriverLicense?.accountType, ownedCompany]
  );

  const activeLicenseStatus = useMemo(
    () => computeCompanyLicenseStatus(ownedCompany),
    [ownedCompany]
  );

  const assignedCompany = useMemo(() => {
    if (!user || isCreator || isEmpresaOwner) return null;
    const targetId = myGrant?.companyId || myDriverLicense?.companyId;
    const targetOwner = (myGrant?.companyOwnerEmail || '').toLowerCase();
    return (
      companies.find(
        (c) =>
          (Boolean(targetId) && c.id === targetId) ||
          (Boolean(targetOwner) && (c.ownerEmail || '').toLowerCase() === targetOwner)
      ) || null
    );
  }, [
    user,
    isCreator,
    isEmpresaOwner,
    myGrant?.companyId,
    myGrant?.companyOwnerEmail,
    myDriverLicense?.companyId,
    companies,
  ]);

  const billingInput = useMemo<BillingCompanyInput | null>(() => {
    const userEmail = (user?.email || '').trim().toLowerCase();
    const effectiveCompany = ownedCompany || assignedCompany;
    if (effectiveCompany || myDriverLicense) {
      return {
        manualSuspended: Boolean(
          effectiveCompany?.manualSuspended || myDriverLicense?.manualSuspended
        ),
        trialEndsAtMs: Math.max(
          Number(effectiveCompany?.trialEndsAtMs || 0),
          Number(myDriverLicense?.trialEndsAtMs || 0)
        ),
        subscriptionEndsAtMs: Math.max(
          Number(effectiveCompany?.subscriptionEndsAtMs || 0),
          Number(myDriverLicense?.subscriptionEndsAtMs || 0)
        ),
      };
    }
    if (offlinePlanSnapshot && userEmail && offlinePlanSnapshot.userEmail === userEmail) {
      return {
        manualSuspended: Boolean(
          offlinePlanSnapshot.manualSuspended ??
            (!offlinePlanSnapshot.active && offlinePlanSnapshot.status === 'SUSPENDED')
        ),
        trialEndsAtMs:
          offlinePlanSnapshot.trialEndsAtMs ?? offlinePlanSnapshot.effectiveEndsAtMs,
        subscriptionEndsAtMs:
          offlinePlanSnapshot.subscriptionEndsAtMs ?? offlinePlanSnapshot.effectiveEndsAtMs,
      };
    }
    return null;
  }, [user?.email, ownedCompany, assignedCompany, myDriverLicense, offlinePlanSnapshot]);

  const effectiveBillingState = useMemo(
    () => getBillingState(billingInput, clockTick),
    [billingInput, clockTick]
  );

  const driverLicenseStatus = useMemo(() => {
    const isStillWithinCutoff =
      !effectiveBillingState.isSuspended && clockTick <= effectiveBillingState.cutoffAtMs;
    const daysRemaining = isStillWithinCutoff
      ? Math.max(1, Math.ceil((effectiveBillingState.cutoffAtMs - clockTick) / 86400000))
      : 0;
    return {
      active: isStillWithinCutoff,
      status: effectiveBillingState.isSuspended
        ? ('SUSPENDED' as const)
        : !isStillWithinCutoff
        ? ('EXPIRED' as const)
        : effectiveBillingState.inTrial
        ? ('TRIAL' as const)
        : ('ACTIVE' as const),
      daysRemaining,
      effectiveEndsAtMs: effectiveBillingState.effectiveEndsAtMs,
      inTrial: effectiveBillingState.inTrial,
    };
  }, [effectiveBillingState, clockTick]);

  // Solo la suspensión manual (SUSPENDED) bloquea la app y el escáner.
  // El vencimiento de prueba/plan pasa a WARNING -> GRACE -> EXPORT_LOCKED sin cortar escaneo ni sincronización.
  const isSuspendedBlocked = Boolean(
    user &&
      !isCreator &&
      effectiveBillingState.isSuspended &&
      (driverLicenseLoaded || Boolean(offlinePlanSnapshot?.manualSuspended))
  );

  const exportLocked = Boolean(
    user && !isCreator && effectiveBillingState.state === 'EXPORT_LOCKED'
  );

  const isAdmin = useMemo(
    () => isCreator || isDelegatedAdmin,
    [isCreator, isDelegatedAdmin]
  );

  const isCreatorOrOwner = useMemo(
    () => (user ? isAdmin : role === 'duena'),
    [user, isAdmin, role]
  );

  const effectiveRole: UserRole = useMemo(() => {
    if (isAdmin) return 'duena';
    if (isEmpresaOwner) return 'duena';
    if (user) return 'chofer';
    return role;
  }, [user, isAdmin, isEmpresaOwner, role]);

  const isAuthenticatedDriver = useMemo(
    () => Boolean(user && !isCreator && !isEmpresaOwner),
    [user, isCreator, isEmpresaOwner]
  );

  // Jerarquía estricta:
  // Nivel 1: Creador (control total)
  // Nivel 2: Empresa (su propia flota, puede crear/editar sus buses)
  // Nivel 3: Conductor (solo su bus asignado, sin acceso a otros buses ni alta de unidades)
  const isSingleBusScoped = isAuthenticatedDriver;

  const canCreateBus = isCreator || isEmpresaOwner;

  const visibleBuses = useMemo(() => {
    if (!user) return [];
    if (isCreator) return buses;
    const userEmail = (user.email || '').toLowerCase();
    const grantedIds = myGrant?.allowedBusIds || [];
    if (isAuthenticatedDriver && grantedIds.length > 0) {
      const granted = buses.filter((b) => grantedIds.includes(b.id));
      return granted.length > 0 ? [granted[0]] : [];
    }
    const matched = buses.filter(
      (b) =>
        (Boolean(b.ownerUid) && b.ownerUid === user.uid) ||
        (Boolean(ownedCompany?.id) && b.companyId === ownedCompany?.id) ||
        (Boolean(userEmail) &&
          ((b.driverEmail || '').toLowerCase() === userEmail ||
            (b.creatorEmail || '').toLowerCase() === userEmail ||
            (b.companyOwnerEmail || '').toLowerCase() === userEmail)) ||
        (grantedIds.length > 0 && grantedIds.includes(b.id))
    );
    if (isAuthenticatedDriver) {
      return matched.length > 0 ? [matched[0]] : [];
    }
    return matched;
  }, [user, isCreator, isAuthenticatedDriver, buses, ownedCompany?.id, myGrant]);

  const activeBus = useMemo(() => {
    const matched = visibleBuses.find((b) => b.id === activeBusId) || visibleBuses[0];
    if (matched) return matched;
    if (!user || isCreator) {
      return buses[0] || createDefaultBusUnit();
    }
    return {
      ...createDefaultBusUnit({
        driverName: user.displayName || 'Conductor KRONOS',
        plate: 'SIN-BUS',
        route: 'Sin Asignar',
        company: ownedCompany?.companyName || myDriverLicense?.companyName || 'KRONOS',
        shift: 'MAÑANA',
      }),
      id: 'placeholder_empty',
    };
  }, [
    visibleBuses,
    activeBusId,
    user,
    isCreator,
    buses,
    ownedCompany?.companyName,
    myDriverLicense?.companyName,
  ]);

  const operationalDateInfo = useMemo(
    () => getOperationalDateInfo(activeBus.shift, new Date(clockTick)),
    [activeBus.shift, clockTick]
  );
  const todayStr = operationalDateInfo.operationalDateStr;

  const visibleRecords = useMemo(() => {
    if (!user || isCreator) return records;
    const allowedBusIdSet = new Set(visibleBuses.map((b) => b.id));
    const allowedPlateSet = new Set(visibleBuses.map((b) => b.plate.toUpperCase()));
    const userEmail = (user.email || '').toLowerCase();
    return records.filter(
      (r) =>
        (r.busId ? allowedBusIdSet.has(r.busId) : false) ||
        (!r.busId && allowedPlateSet.has(r.plate.toUpperCase())) ||
        (Boolean(ownedCompany?.id) && r.companyId === ownedCompany?.id) ||
        (Boolean(userEmail) &&
          ((r.driverEmail || '').toLowerCase() === userEmail ||
            (r.companyOwnerEmail || '').toLowerCase() === userEmail))
    );
  }, [user, isCreator, visibleBuses, records, ownedCompany?.id]);

  const visibleGaritaSignatures = useMemo(() => {
    if (!user) return [];
    if (isCreator) return allGaritaSignatures;
    const allowedBusIdSet = new Set(visibleBuses.map((b) => b.id));
    const userEmail = (user.email || '').toLowerCase();
    return allGaritaSignatures.filter(
      (s) =>
        allowedBusIdSet.has(s.busId) ||
        (Boolean(ownedCompany?.id) && s.companyId === ownedCompany?.id) ||
        (Boolean(userEmail) && (s.companyOwnerEmail || '').toLowerCase() === userEmail)
    );
  }, [user, isCreator, allGaritaSignatures, visibleBuses, ownedCompany?.id]);

  const empresaBillingSummary = useMemo(
    () =>
      computePackageBillingSummary({
        company: ownedCompany,
        driverLicense: myDriverLicense,
        packages: pricingPackages,
        platformSettings,
        activeBusesCount: visibleBuses.length,
        target: 'empresa',
      }),
    [visibleBuses.length, pricingPackages, ownedCompany, myDriverLicense, platformSettings]
  );

  const driverBillingSummary = useMemo(
    () =>
      computePackageBillingSummary({
        driverLicense: myDriverLicense,
        packages: pricingPackages,
        platformSettings,
        activeBusesCount: Math.max(1, visibleBuses.length),
        target: 'conductor',
      }),
    [visibleBuses.length, pricingPackages, myDriverLicense, platformSettings]
  );

  const isCompanyAssignedDriver = useMemo(() => {
    if (!isAuthenticatedDriver) return false;
    const myEmail = (user?.email || '').trim().toLowerCase();
    const firstBus = visibleBuses[0];
    return Boolean(
      myGrant ||
        assignedCompany ||
        myDriverLicense?.companyId ||
        (firstBus?.companyOwnerEmail &&
          firstBus.companyOwnerEmail.trim().toLowerCase() !== myEmail)
    );
  }, [isAuthenticatedDriver, user?.email, visibleBuses, myGrant, assignedCompany, myDriverLicense]);

  const isIndependentDriver = useMemo(
    () => Boolean(isAuthenticatedDriver && !isCompanyAssignedDriver),
    [isAuthenticatedDriver, isCompanyAssignedDriver]
  );

  const effectivePermissions: AccessPermissions = useMemo(() => {
    if (isCreator || isEmpresaOwner) {
      return {
        canScan: true,
        canViewControl: true,
        canExportGarita: true,
        canSendWhatsapp: true,
        canEditRoster: true,
        canManageBuses: true,
      };
    }
    if (isCompanyAssignedDriver) {
      return {
        canScan: true,
        canViewControl: false,
        canExportGarita: true,
        canSendWhatsapp: false,
        canEditRoster: true,
        canManageBuses: false,
      };
    }
    // Respaldo para cuentas heredadas de chofer independiente
    return {
      canScan: true,
      canViewControl: true,
      canExportGarita: true,
      canSendWhatsapp: false,
      canEditRoster: false,
      canManageBuses: false,
    };
  }, [isCreator, isEmpresaOwner, isCompanyAssignedDriver]);

  useEffect(() => {
    if (isSingleBusScoped && visibleBuses.length > 0 && activeBusId !== visibleBuses[0].id) {
      setActiveBusId(visibleBuses[0].id);
    }
  }, [isSingleBusScoped, visibleBuses, activeBusId]);

  const empresaUsedDriverSeats = useMemo(() => {
    if (!isEmpresaOwner) return 0;
    const ownerLower = (user?.email || '').trim().toLowerCase();
    const uniqueSeats = new Set<string>();
    for (const grant of accessGrants) {
      const ge = (grant.email || '').trim().toLowerCase();
      if (ge && ge !== ownerLower) uniqueSeats.add(ge);
    }
    for (const inv of driverInvites) {
      const key =
        (inv.claimedByEmail || inv.expectedEmail || '').trim().toLowerCase() ||
        `invite:${inv.inviteCode}`;
      if (key !== ownerLower) uniqueSeats.add(key);
    }
    for (const bus of visibleBuses) {
      const de = (bus.driverEmail || '').trim().toLowerCase();
      if (de && de !== ownerLower) uniqueSeats.add(de);
    }
    return uniqueSeats.size;
  }, [isEmpresaOwner, user?.email, accessGrants, driverInvites, visibleBuses]);

  const empresaQuotaStatus: PlanQuotaStatus = useMemo(
    () =>
      computePlanQuotaStatus({
        accountType: isEmpresaOwner ? 'empresa' : 'conductor',
        company: ownedCompany || assignedCompany,
        driverLicense: myDriverLicense,
        packages: pricingPackages,
        activeBusesCount: isEmpresaOwner ? visibleBuses.length : Math.min(1, visibleBuses.length),
        activeUsersCount: isEmpresaOwner ? 1 + empresaUsedDriverSeats : 1,
      }),
    [
      isEmpresaOwner,
      ownedCompany,
      assignedCompany,
      myDriverLicense,
      pricingPackages,
      visibleBuses.length,
      empresaUsedDriverSeats,
    ]
  );

  const currentAuditRole = isCreator ? 'creador' : isEmpresaOwner ? 'empresa' : 'chofer';

  const canEditBus = useCallback(
    (bus: BusUnit) => {
      if (!user) return false;
      if (isCreator) return true;
      if (isAuthenticatedDriver) {
        return bus.id !== 'placeholder_empty' && visibleBuses.some((vb) => vb.id === bus.id);
      }
      if (bus.id === 'placeholder_empty' || bus.id === 'bus_principal') return true;
      const userEmail = (user.email || '').toLowerCase();
      return (
        (Boolean(bus.ownerUid) && bus.ownerUid === user.uid) ||
        (Boolean(ownedCompany?.id) && bus.companyId === ownedCompany?.id) ||
        (Boolean(userEmail) &&
          ((bus.driverEmail || '').toLowerCase() === userEmail ||
            (bus.creatorEmail || '').toLowerCase() === userEmail ||
            (bus.companyOwnerEmail || '').toLowerCase() === userEmail)) ||
        (Boolean(myGrant?.allowedBusIds?.length) && myGrant!.allowedBusIds.includes(bus.id))
      );
    },
    [user, isCreator, isAuthenticatedDriver, visibleBuses, ownedCompany?.id, myGrant]
  );

  const showToast = useCallback((text: string, tone: 'ok' | 'err' | 'info' = 'info') => {
    setToast({text, tone});
    setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  }, []);

  // Cargar datos offline desde IndexedDB en 2 fases para arranque ultra rápido
  useEffect(() => {
    let mounted = true;
    async function loadInitial() {
      try {
        const [savedRole, savedTrip, savedSheet, savedBuses, savedActiveBusId, savedTripLabels] =
          await Promise.all([
            getMeta<UserRole>('user_role', 'chofer'),
            getMeta<TripConfig>('trip_config', DEFAULT_TRIP_CONFIG),
            getMeta<SheetConfig>('sheet_config', DEFAULT_SHEET_CONFIG),
            getAllBusesLocal(),
            getMeta<string>('active_bus_id', ''),
            getMeta<Record<string, Record<number, string>>>('trip_labels_by_bus_date', {}),
          ]);

        if (!mounted) return;

        let effectiveBuses = savedBuses;
        if (effectiveBuses.length === 0) {
          const initialBus = createDefaultBusUnit(savedTrip, savedSheet);
          await putBusLocal(initialBus);
          effectiveBuses = [initialBus];
        }

        const effectiveActiveId =
          savedActiveBusId && effectiveBuses.some((b) => b.id === savedActiveBusId)
            ? savedActiveBusId
            : effectiveBuses[0].id;

        setRole(savedRole);
        setBuses(effectiveBuses);
        setActiveBusId(effectiveActiveId);
        setSheetConfig(savedSheet);
        if (savedTripLabels && typeof savedTripLabels === 'object') {
          setTripLabelsByBusDate(savedTripLabels);
        }
        if (mounted) setLoadingLocal(false);

        // Hidratación secundaria en segundo plano sin bloquear el primer pintado
        Promise.all([
          getAllRosterLocal(),
          getAllDailyRecordsLocal(),
          getAllCachedDnisLocal(),
          getAllGaritaSignaturesLocal(),
          getCachedPlanSnapshotLocal(),
          getOrCreateDeviceId(),
        ])
          .then(
            ([
              localRoster,
              localRecords,
              localCache,
              localSignatures,
              localPlanSnap,
              resolvedDeviceId,
            ]) => {
              if (!mounted) return;
              setRoster(localRoster);
              setRecords(localRecords);
              setCachedDniCount(localCache.length);
              setAllGaritaSignatures(localSignatures);
              setOfflinePlanSnapshot(localPlanSnap);
              if (resolvedDeviceId) setDeviceId(resolvedDeviceId);
            }
          )
          .catch(() => {});
      } catch {
        if (mounted) setLoadingLocal(false);
      }
    }
    loadInitial();
    return () => {
      mounted = false;
    };
  }, []);

  // Cargar firmas digitales de Garita para el bus, fecha y viaje activos
  useEffect(() => {
    let mounted = true;
    getGaritaSignaturesLocal(activeBus.id, todayStr, activeTripNumber)
      .then((saved) => {
        if (!mounted) return;
        setGaritaSignatures(
          saved || {
            busId: activeBus.id,
            date: todayStr,
            tripNumber: activeTripNumber,
          }
        );
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [activeBus.id, todayStr, activeTripNumber]);

  // Verificar conexión inicial a Firestore
  useEffect(() => {
    testFirestoreConnection().catch(() => {});
  }, []);

  // Mantener actualizado el backend remoto de respaldo (para APKs, PWAs y Firebase Hosting)
  useEffect(() => {
    const candidate =
      platformSettings.publicAppUrl ||
      serverCustomDomain ||
      sharedAppUrl ||
      DEFAULT_APK_BACKEND_URL;
    setRemoteApiFallbackUrl(candidate);
  }, [platformSettings.publicAppUrl, serverCustomDomain, sharedAppUrl]);

  // Estado ligero del servidor (URL compartible, dominio Render, APK y ApisPeru) cuando hay red
  useEffect(() => {
    if (!isOnline) return;
    let cancelled = false;
    const applyHealth = (d: {
      apisperuConfigured?: boolean;
      sharedAppUrl?: string;
      customPublicUrl?: string;
      apkDownloadUrl?: string;
    }) => {
      if (cancelled) return;
      setApisPeruOk(Boolean(d.apisperuConfigured));
      if (d.sharedAppUrl) setSharedAppUrl(d.sharedAppUrl);
      if (d.customPublicUrl) setServerCustomDomain(d.customPublicUrl);
      if (d.apkDownloadUrl) setApkDownloadUrl(d.apkDownloadUrl);
      const fallbackUrl = d.customPublicUrl || d.sharedAppUrl;
      if (fallbackUrl) setRemoteApiFallbackUrl(fallbackUrl);
    };

    const timer = setTimeout(async () => {
      const candidates = [apiUrl('/api/health')];
      const fallbackHealth = remoteFallbackApiUrl('/api/health');
      if (fallbackHealth && !candidates.includes(fallbackHealth)) {
        candidates.push(fallbackHealth);
      }
      for (const endpoint of candidates) {
        try {
          const r = await fetch(endpoint, {signal: AbortSignal.timeout(4500)});
          const ctype = (r.headers.get('content-type') || '').toLowerCase();
          if (r.ok && ctype.includes('application/json')) {
            const d = await r.json();
            applyHealth(d);
            break;
          }
        } catch {
          // try fallback
        }
      }
    }, 100);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOnline]);

  const activeBusRef = useRef(activeBus);
  activeBusRef.current = activeBus;

  // Guardar estado de cobro en caché local para operar y evaluar regla de corte/gracia sin internet
  useEffect(() => {
    if (!user || isCreator || !driverLicenseLoaded) return;
    if (!isOnline && !ownedCompany && !assignedCompany && !myDriverLicense) return;
    const emailLower = (user.email || '').trim().toLowerCase();
    if (!emailLower) return;
    const effectiveComp = ownedCompany || assignedCompany;
    const snap: CachedPlanSnapshot = {
      userEmail: emailLower,
      active: driverLicenseStatus.active,
      status: driverLicenseStatus.status,
      effectiveEndsAtMs: effectiveBillingState.effectiveEndsAtMs,
      billingState: effectiveBillingState.state,
      manualSuspended: effectiveBillingState.isSuspended,
      trialEndsAtMs: billingInput?.trialEndsAtMs || 0,
      subscriptionEndsAtMs: billingInput?.subscriptionEndsAtMs || 0,
      companyId: effectiveComp?.id || myDriverLicense?.companyId,
      companyName: effectiveComp?.companyName || myDriverLicense?.companyName,
      packageName: effectiveComp?.packageName || myDriverLicense?.packageName,
      cachedDate: calendarTodayStr,
      cachedAtMs: Date.now(),
    };
    setOfflinePlanSnapshot(snap);
    setCachedPlanSnapshotLocal(snap).catch(() => {});
  }, [
    user,
    isCreator,
    isOnline,
    driverLicenseLoaded,
    ownedCompany,
    assignedCompany,
    myDriverLicense,
    driverLicenseStatus.active,
    driverLicenseStatus.status,
    effectiveBillingState.effectiveEndsAtMs,
    effectiveBillingState.state,
    effectiveBillingState.isSuspended,
    billingInput?.trialEndsAtMs,
    billingInput?.subscriptionEndsAtMs,
    calendarTodayStr,
  ]);

  const runFullReconnectSync = useCallback(
    async (showFeedback = true) => {
      if (!user || !isOnline || isReconnectSyncingRef.current) return;
      if (!isCreator && (!driverLicenseLoaded || isSuspendedBlocked)) return;

      isReconnectSyncingRef.current = true;
      setIsAutoSyncing(true);
      let pushedCount = 0;
      let completedDataCount = 0;

      try {
        await syncCentralCacheIncremental().catch(() => ({syncedDnis: 0, syncedRucs: 0}));
        const allCached = await getAllCachedDnisLocal().catch(() => []);
        setCachedDniCount(allCached.length);

        const localAll = await getAllDailyRecordsLocal().catch(() => [] as DailyRecord[]);
        const sortedChronological = [...localAll].sort(
          (a, b) =>
            `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`) ||
            (a.updatedAtMs || 0) - (b.updatedAtMs || 0)
        );
        const workingMap = new Map<string, DailyRecord>(
          sortedChronological.map((r) => [r.id, r])
        );
        const newRosterAdditions: RosterMember[] = [];
        const resolvedRosterDnis = new Set(
          rosterRef.current
            .filter((m) => m.fullName && !m.fullName.startsWith('PENDIENTE'))
            .map((m) => m.dni)
        );

        // 1) Completar DNIs escaneados offline que quedaron con pendingLookup
        for (const rec of sortedChronological) {
          if (!rec.pendingLookup || !/^\d{8}$/.test(rec.dni)) continue;
          try {
            const lookup = await resolveDniZeroToken(rec.dni, rosterRef.current, true);
            if (lookup.found && lookup.fullName && !lookup.fullName.startsWith('PENDIENTE')) {
              const updatedRec: DailyRecord = {
                ...rec,
                fullName: lookup.fullName,
                pendingLookup: false,
                tokenSpent: rec.tokenSpent || lookup.tokenSpent,
                updatedAtMs: Date.now(),
                syncedToCloud: false,
              };
              await putDailyRecordLocal(updatedRec).catch(() => {});
              workingMap.set(rec.id, updatedRec);
              completedDataCount += 1;

              if (!resolvedRosterDnis.has(rec.dni)) {
                resolvedRosterDnis.add(rec.dni);
                const member: RosterMember = {
                  dni: rec.dni,
                  fullName: lookup.fullName,
                  nombres: lookup.nombres,
                  apellidoPaterno: lookup.apellidoPaterno,
                  apellidoMaterno: lookup.apellidoMaterno,
                  status: rec.workerStatus === 'NUEVO' ? 'NUEVO' : 'LABORANDO',
                  route: rec.route || activeBusRef.current.route,
                  company: rec.company || activeBusRef.current.clientCompany,
                  firstSeenAt: rec.date || todayStr,
                  lastSeenAt: rec.date || todayStr,
                  source: lookup.source === 'apisperu' ? 'apisperu' : 'manual',
                };
                await putRosterMemberLocal(member).catch(() => {});
                newRosterAdditions.push(member);
              }
            }
          } catch {
            // sigue con el siguiente registro pendiente
          }
        }

        if (newRosterAdditions.length > 0) {
          setRoster((prev) => {
            const byDni = new Map(prev.map((m) => [m.dni, m]));
            for (const m of newRosterAdditions) {
              byDni.set(m.dni, m);
            }
            return [...byDni.values()];
          });
        }

        // 2) Subir en orden cronológico todos los escaneos pendientes a Firestore
        const actorEmail = (user.email || '').toLowerCase();
        const unsyncedChrono = [...workingMap.values()]
          .filter((r) => !r.syncedToCloud)
          .sort(
            (a, b) =>
              `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`) ||
              (a.updatedAtMs || 0) - (b.updatedAtMs || 0)
          );

        const pushedBatch: DailyRecord[] = [];
        for (const rec of unsyncedChrono) {
          try {
            const targetBus = resolveBusForRecord(rec, busesRef.current) || activeBusRef.current;
            const enriched: DailyRecord = {
              ...rec,
              companyId: rec.companyId || targetBus.companyId || ownedCompany?.id,
              companyOwnerEmail:
                rec.companyOwnerEmail || targetBus.companyOwnerEmail || ownedCompany?.ownerEmail,
              driverEmail: rec.driverEmail || targetBus.driverEmail || actorEmail,
            };
            const allowedEmails = buildRecordAllowedEmails(
              enriched,
              targetBus,
              accessGrantsRef.current,
              actorEmail,
              undefined,
              targetBus.companyOwnerEmail || ownedCompany?.ownerEmail
            );
            await pushDailyRecordToFirestore(enriched, user.uid, allowedEmails, {
              createOnly: false,
            });
            await markScanAuditSyncedForRecordLocal(rec.id).catch(() => {});
            const synced = {...enriched, syncedToCloud: true};
            workingMap.set(rec.id, synced);
            pushedBatch.push(synced);
            pushedCount += 1;
          } catch {
            // se reintentará en el siguiente ciclo de sincronización
          }
        }

        if (pushedBatch.length > 0) {
          await bulkPutDailyRecordsLocal(pushedBatch).catch(() => {});
        }

        if (completedDataCount > 0 || pushedCount > 0) {
          const refreshed = [...workingMap.values()].sort((a, b) =>
            `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`)
          );
          setRecords(refreshed);
        }

        if (showFeedback && (pushedCount > 0 || completedDataCount > 0)) {
          showToast(
            `Sincronizado: ${pushedCount} escaneos, ${completedDataCount} datos completados`,
            'ok'
          );
        }
      } finally {
        isReconnectSyncingRef.current = false;
        setIsAutoSyncing(false);
      }
    },
    [
      user,
      isOnline,
      isCreator,
      driverLicenseLoaded,
      isSuspendedBlocked,
      ownedCompany?.id,
      ownedCompany?.ownerEmail,
      todayStr,
      showToast,
    ]
  );

  // Sincronización incremental de caché central, Make (solo Creador) y auto-completado al reconectar
  useEffect(() => {
    const cameOnline = !prevOnlineRef.current && isOnline;
    prevOnlineRef.current = isOnline;

    if (!isOnline || !user) return;
    if (!isCreator && (!driverLicenseLoaded || isSuspendedBlocked)) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled) return;
      void runFullReconnectSync(cameOnline);

      if (isCreator) {
        user
          .getIdToken()
          .then((tok) => {
            if (!tok || cancelled) return null;
            return fetch(apiUrl('/api/integrations/make'), {
              headers: {Authorization: `Bearer ${tok}`},
              signal: AbortSignal.timeout(4500),
            });
          })
          .then((r) => {
            if (!r) return null;
            const ctype = (r.headers.get('content-type') || '').toLowerCase();
            return r.ok && ctype.includes('application/json') ? r.json() : null;
          })
          .then((data: MakeIntegrationStatus | null) => {
            if (!cancelled && data) setMakeStatus(data);
          })
          .catch(() => {});
      }
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOnline, user, isCreator, driverLicenseLoaded, isSuspendedBlocked, runFullReconnectSync]);

  // Inicializar Firebase Auth listener + aislamiento al cambiar de cuenta
  useEffect(() => {
    const unsub = initAuth(
      async (u) => {
        const nextEmail = (u?.email || '').trim().toLowerCase();
        if (nextEmail) {
          const prevEmail = await getMeta<string>('last_auth_email', '').catch(() => '');
          if (prevEmail && prevEmail !== nextEmail) {
            await clearTenantDataLocal().catch(() => {});
            setBuses([createDefaultBusUnit()]);
            setActiveBusId('bus_principal');
            setRecords([]);
            setRoster([]);
            setSheetConfig(DEFAULT_SHEET_CONFIG);
            initialBusCloudPushRef.current = false;
          }
          if (prevEmail !== nextEmail) {
            await setMeta('last_auth_email', nextEmail).catch(() => {});
          }
        }
        setUser(u);
        setAuthInitialized(true);
        setAuthGateError(null);
      },
      () => {
        setUser(null);
        setAuthInitialized(true);
        setHasAdminClaim(false);
        setIsDelegatedAdmin(false);
        setDriverLicenses([]);
        setMyDriverLicense(null);
        setDriverLicenseLoaded(false);
        setCompanies([]);
        setDriverInvites([]);
        setAccessGrants([]);
        setMyGrant(null);
        setAllPayments([]);
        setMyPayments([]);
        setAuditLogs([]);
        setCloudBusesLoaded(false);
        creatorDefaultTabRef.current = false;
        empresaDefaultTabRef.current = false;
        initialBusCloudPushRef.current = false;
      }
    );
    return () => unsub();
  }, []);

  // Leer custom claims de Firebase (admin / role=creator) y colección /admins/{uid}
  useEffect(() => {
    if (!user) {
      setHasAdminClaim(false);
      setIsDelegatedAdmin(false);
      return;
    }
    let cancelled = false;
    user
      .getIdTokenResult()
      .then((res) => {
        if (cancelled) return;
        const claims = (res.claims || {}) as Record<string, unknown>;
        setHasAdminClaim(claims.admin === true || claims.role === 'creator');
      })
      .catch(() => {
        if (!cancelled) setHasAdminClaim(false);
      });

    checkIsDelegatedAdmin(user.uid)
      .then((flag) => {
        if (!cancelled) setIsDelegatedAdmin(flag);
      })
      .catch(() => {
        if (!cancelled) setIsDelegatedAdmin(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user]);

  // Posicionar al Creador en su Panel Principal intuitivo al iniciar sesión
  useEffect(() => {
    if (isCreator && !creatorDefaultTabRef.current) {
      creatorDefaultTabRef.current = true;
      if (!hasExplicitTabInUrl()) {
        setActiveTab('empresas');
      }
    }
  }, [isCreator]);

  // Posicionar a la Empresa en su Panel Empresa al iniciar sesión
  useEffect(() => {
    if (isEmpresaOwner && !empresaDefaultTabRef.current) {
      empresaDefaultTabRef.current = true;
      if (!hasExplicitTabInUrl()) {
        setActiveTab('empresa');
      }
    }
  }, [isEmpresaOwner]);

  // 1) Suscripción a configuración global, empresas, permisos y licencias de 7 días
  useEffect(() => {
    if (!user || !user.email) {
      setMyDriverLicense(null);
      setDriverLicenseLoaded(false);
      setCompanies([]);
      setMyGrant(null);
      setAllPayments([]);
      setMyPayments([]);
      setAuditLogs([]);
      return;
    }

    let cancelled = false;
    let trialBootstrapped = false;
    const unsubs: Array<() => void> = [];
    const emailLower = user.email.trim().toLowerCase();

    unsubs.push(subscribePlatformSettings(setPlatformSettings, () => {}));
    unsubs.push(
      subscribePricingPackages(
        (pkgs) => setPricingPackages(pkgs.length > 0 ? pkgs : DEFAULT_PRICING_PACKAGES),
        () => {}
      )
    );

    if (isCreator) {
      setDriverLicenseLoaded(true);
      unsubs.push(subscribeAllDriverLicenses(setDriverLicenses, () => {}));
      unsubs.push(subscribeCompanies(emailLower, true, setCompanies, () => {}));
      unsubs.push(subscribeDriverInvites(emailLower, true, setDriverInvites, () => {}));
      unsubs.push(subscribeAllAccessGrants(emailLower, true, setAccessGrants, () => {}));
      unsubs.push(subscribeAllPayments(setAllPayments, () => {}));
      unsubs.push(subscribeAuditLogs(setAuditLogs, () => {}));
    } else {
      const pending = pendingSignupBusRef.current;
      const pendingBusName = pending?.busName
        ? `${pending.busName}${pending.plate ? ` (${pending.plate})` : ''}`
        : pending?.companyName || undefined;

      (async () => {
        const existingLic = await refreshMyDriverLicenseFromServer(user.uid).catch(() => null);

        // Si es cuenta nueva por Google sin rol/código preseleccionado y con internet,
        // pedimos elegir en 2 tarjetas grandes (Chofer / Bus propio o Empresa).
        if (
          !existingLic &&
          isOnline &&
          !pending?.accountType &&
          !pending?.driverInviteCode
        ) {
          setNeedsGoogleRoleSetup(true);
          if (!cancelled) setDriverLicenseLoaded(true);
          return;
        }

        const effectivePendingInvite = pending?.driverInviteCode?.trim().toUpperCase() || '';
        const inviteIsCompany = effectivePendingInvite.startsWith('KR');

        let trialBlockedDuplicate = false;
        let idTokenForTrial = '';
        const trialIdentifierPayload = {
          ruc: pending?.ruc || undefined,
          phone: pending?.ownerPhone || user.phoneNumber || undefined,
          accountType:
            pending?.accountType ||
            (inviteIsCompany ? 'empresa' : existingLic?.accountType || 'conductor'),
        };

        if (
          !existingLic &&
          isOnline &&
          (trialIdentifierPayload.ruc || trialIdentifierPayload.phone)
        ) {
          try {
            idTokenForTrial = await user.getIdToken();
            const checkRes = await fetch(apiUrl('/api/trial/check'), {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idTokenForTrial}`,
              },
              body: JSON.stringify(trialIdentifierPayload),
              signal: AbortSignal.timeout(6000),
            });
            const ctype = (checkRes.headers.get('content-type') || '').toLowerCase();
            if (checkRes.ok && ctype.includes('application/json')) {
              const checkData = (await checkRes.json()) as {
                eligible?: boolean;
                reason?: string;
              };
              if (checkData.eligible === false) {
                trialBlockedDuplicate = true;
                if (!cancelled) {
                  showToast(
                    checkData.reason ||
                      'Prueba gratuita ya utilizada en este RUC/DNI/teléfono. Elige un plan para continuar.',
                    'err'
                  );
                }
              }
            }
          } catch {
            // no bloquear arranque si hay latencia de red
          }
        }

        const lic = await ensureDriverTrialOnLogin(user, platformSettings.trialDays || 7, {
          busName: pendingBusName,
          displayName: pending?.driverName,
          phone: pending?.ownerPhone,
          accountType: inviteIsCompany ? 'empresa' : pending?.accountType,
          companyName: pending?.companyName,
          ruc: pending?.ruc,
          trialBlockedDuplicate,
        });
        if (cancelled) return;
        trialBootstrapped = true;
        const resolvedAccountType = inviteIsCompany
          ? 'empresa'
          : pending?.accountType || lic?.accountType || 'conductor';

        if (effectivePendingInvite && inviteIsCompany) {
          try {
            const linkedCompany = await confirmCompanyPurchase({
              user,
              enteredEmail: emailLower,
              activationCode: effectivePendingInvite,
            });
            await updateMyDriverProfile(user.uid, {
              accountType: 'empresa',
              companyId: linkedCompany.companyId,
              companyName: linkedCompany.companyName,
            }).catch(() => {});
            if (!cancelled) {
              showToast(`Empresa "${linkedCompany.companyName}" activada`, 'ok');
            }
          } catch (err) {
            if (!cancelled) {
              showToast(
                err instanceof Error ? err.message : 'No se pudo activar el código de empresa.',
                'err'
              );
            }
          }
        } else if (resolvedAccountType === 'empresa') {
          const comp = await ensureSelfCompanyForOwner(user, {
            companyName:
              pending?.companyName ||
              lic?.companyName ||
              `Flota ${user.displayName || emailLower.split('@')[0]}`,
            ruc: pending?.ruc || lic?.ruc || '',
            ownerName:
              pending?.driverName || lic?.displayName || user.displayName || 'Responsable Empresa',
            ownerPhone: pending?.ownerPhone || lic?.phone || '',
            trialDays: platformSettings.trialDays || 7,
            trialBlockedDuplicate,
          });
          if (comp && !cancelled) {
            setCompanies((prev) =>
              prev.some((c) => c.id === comp.id) ? prev : [comp, ...prev]
            );
          }
        } else if (effectivePendingInvite) {
          try {
            const linked = await claimDriverKey({
              user,
              inviteCode: effectivePendingInvite,
            });
            if (!cancelled) {
              showToast(
                `Vinculado a ${linked.companyName} · Bus ${linked.busPlate}`,
                'ok'
              );
            }
          } catch (err) {
            if (!cancelled) {
              showToast(
                err instanceof Error ? err.message : 'No se pudo vincular la clave de empresa.',
                'err'
              );
            }
          }
        }

        if (
          !existingLic &&
          !trialBlockedDuplicate &&
          lic &&
          isOnline &&
          (trialIdentifierPayload.ruc || trialIdentifierPayload.phone)
        ) {
          try {
            const tok = idTokenForTrial || (await user.getIdToken());
            await fetch(apiUrl('/api/trial/claim'), {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${tok}`,
              },
              body: JSON.stringify({
                ...trialIdentifierPayload,
                accountType: resolvedAccountType,
              }),
              signal: AbortSignal.timeout(5000),
            });
          } catch {
            // registro anti-abuso mejor esfuerzo
          }
        }

        if (!cancelled && lic) {
          setMyDriverLicense((prev) => prev || lic);
        }
        if (!cancelled) setDriverLicenseLoaded(true);
      })().catch(() => {
        if (cancelled) return;
        trialBootstrapped = true;
        setDriverLicenseLoaded(true);
      });

      unsubs.push(
        subscribeMyDriverLicense(
          user.uid,
          (lic) => {
            if (cancelled) return;
            if (lic) {
              trialBootstrapped = true;
              setMyDriverLicense(lic);
              setDriverLicenseLoaded(true);
            } else if (trialBootstrapped) {
              setMyDriverLicense(null);
              setDriverLicenseLoaded(true);
            }
          },
          () => {
            if (!cancelled && trialBootstrapped) {
              setDriverLicenseLoaded(true);
            }
          }
        )
      );
      unsubs.push(subscribeCompanies(emailLower, false, setCompanies, () => {}));
      unsubs.push(subscribeMyAccessGrant(emailLower, setMyGrant, () => {}));
      unsubs.push(subscribeMyPayments(user.uid, setMyPayments, () => {}));
    }

    return () => {
      cancelled = true;
      for (const u of unsubs) u();
    };
  }, [user, isCreator, platformSettings.trialDays, showToast]);

  // Suscripción a Conductores e Invitaciones cuando el usuario es Empresa
  useEffect(() => {
    if (!user || !user.email || isCreator || !isEmpresaOwner) {
      setDriverInvites([]);
      setAccessGrants([]);
      return;
    }
    const emailLower = user.email.trim().toLowerCase();
    const unsubs: Array<() => void> = [];
    unsubs.push(subscribeDriverInvites(emailLower, false, setDriverInvites, () => {}));
    unsubs.push(subscribeAllAccessGrants(emailLower, false, setAccessGrants, () => {}));
    return () => {
      for (const u of unsubs) u();
    };
  }, [user, isCreator, isEmpresaOwner]);

  // 2) Suscripción en tiempo real a buses, registros y firmas (solo bloqueada ante suspensión manual)
  useEffect(() => {
    if (!user || !user.email) return;
    if (!isCreator && (!driverLicenseLoaded || isSuspendedBlocked)) {
      return;
    }

    const unsubs: Array<() => void> = [];
    const email = user.email.toLowerCase();

    unsubs.push(
      subscribeDailyRecords(
        email,
        isCreator,
        async (cloudRecords) => {
          const localAll = await getAllDailyRecordsLocal().catch(() => [] as DailyRecord[]);
          const localById = new Map(localAll.map((r) => [r.id, r]));
          const mergedMap = new Map<string, DailyRecord>();
          const toPersistLocally: DailyRecord[] = [];

          for (const cr of cloudRecords) {
            const lr = localById.get(cr.id);
            if (!lr) {
              mergedMap.set(cr.id, cr);
              toPersistLocally.push(cr);
              continue;
            }
            const localTs = lr.updatedAtMs || 0;
            const cloudTs = cr.updatedAtMs || 0;
            const differs =
              lr.fullName !== cr.fullName ||
              lr.workerStatus !== cr.workerStatus ||
              lr.mode !== cr.mode ||
              (lr.supervisorNote || '') !== (cr.supervisorNote || '');

            if (!lr.syncedToCloud && localTs > cloudTs) {
              mergedMap.set(cr.id, lr);
              if (differs) {
                logSyncConflictLocal({
                  id: `conf_${cr.id}_${Date.now()}`,
                  recordId: cr.id,
                  dni: lr.dni,
                  winner: 'local',
                  localUpdatedAtMs: localTs,
                  cloudUpdatedAtMs: cloudTs,
                  reason: 'Edición local más reciente conservada frente a versión de nube',
                  resolvedAt: new Date().toISOString(),
                }).catch(() => {});
              }
            } else {
              mergedMap.set(cr.id, cr);
              toPersistLocally.push(cr);
              if (!lr.syncedToCloud && differs) {
                logSyncConflictLocal({
                  id: `conf_${cr.id}_${Date.now()}`,
                  recordId: cr.id,
                  dni: lr.dni,
                  winner: 'cloud',
                  localUpdatedAtMs: localTs,
                  cloudUpdatedAtMs: cloudTs,
                  reason: 'Versión en nube más reciente aplicada sobre pendiente local',
                  resolvedAt: new Date().toISOString(),
                }).catch(() => {});
              }
            }
          }

          for (const lr of localAll) {
            if (!mergedMap.has(lr.id) && !lr.syncedToCloud) {
              mergedMap.set(lr.id, lr);
            }
          }

          if (toPersistLocally.length > 0) {
            await bulkPutDailyRecordsLocal(toPersistLocally).catch(() => {});
          }

          const merged = [...mergedMap.values()].sort((a, b) =>
            `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`)
          );
          setRecords(merged);
        },
        () => {}
      )
    );

    unsubs.push(
      subscribeGaritaSignatures(
        email,
        isCreator,
        async (cloudSigs) => {
          for (const sig of cloudSigs) {
            const sigTrip = sig.tripNumber ?? 1;
            const local = await getGaritaSignaturesLocal(sig.busId, sig.date, sigTrip).catch(
              () => undefined
            );
            const mergedSig: GaritaSignatures = {
              ...(local || {}),
              ...sig,
              tripNumber: sigTrip,
              driver: sig.driver || local?.driver,
              garita: sig.garita || local?.garita,
              returnReceipt: sig.returnReceipt || local?.returnReceipt,
            };
            await putGaritaSignaturesLocal(mergedSig).catch(() => {});
            if (
              sig.busId === activeBusIdRef.current &&
              sig.date === todayStr &&
              sigTrip === activeTripNumberRef.current
            ) {
              setGaritaSignatures(mergedSig);
            }
          }
          const refreshedAll = await getAllGaritaSignaturesLocal().catch(() => [] as GaritaSignatures[]);
          setAllGaritaSignatures(refreshedAll);
        },
        () => {}
      )
    );

    unsubs.push(
      subscribeSharedBuses(
        email,
        isCreator,
        async (cloudBuses) => {
          if (cloudBuses.length > 0) {
            const cloudIds = new Set(cloudBuses.map((b) => b.id));
            const localBuses = await getAllBusesLocal();
            for (const lb of localBuses) {
              if (!cloudIds.has(lb.id) && (lb.ownerUid || lb.creatorEmail || !isCreator || lb.id !== 'bus_principal')) {
                await deleteBusLocal(lb.id).catch(() => {});
              }
            }
            for (const b of cloudBuses) {
              await putBusLocal(b);
            }
            setBuses(cloudBuses);
            setActiveBusId((prev) =>
              cloudBuses.some((b) => b.id === prev) ? prev : cloudBuses[0].id
            );
          }
          setCloudBusesLoaded(true);
        },
        () => {
          setCloudBusesLoaded(true);
        }
      )
    );

    return () => {
      for (const u of unsubs) u();
    };
  }, [user, isCreator, driverLicenseLoaded, isSuspendedBlocked, todayStr]);

  // Garantizar de inmediato (incluso offline o antes de Firestore) que cada cuenta tenga su propio bus editable
  useEffect(() => {
    if (loadingLocal || !user || isCreator) return;
    const email = (user.email || '').trim().toLowerCase();
    const scopedId = `bus_${sanitizeId(user.uid).slice(0, 20)}_01`;
    const signupDefaults = pendingSignupBusRef.current;

    // Si es Conductor asignado por una Empresa y aún esperamos los buses de nube, esperar a cloudBusesLoaded
    if (myGrant && !isEmpresaOwner && !cloudBusesLoaded) return;

    const alreadyHasOwned = buses.some(
      (b) =>
        (b.ownerUid && b.ownerUid === user.uid) ||
        (Boolean(ownedCompany?.id) && b.companyId === ownedCompany?.id) ||
        (email &&
          ((b.driverEmail || '').toLowerCase() === email ||
            (b.creatorEmail || '').toLowerCase() === email ||
            (b.companyOwnerEmail || '').toLowerCase() === email)) ||
        (Boolean(myGrant?.allowedBusIds?.length) && myGrant!.allowedBusIds.includes(b.id))
    );
    if (alreadyHasOwned) {
      pendingSignupBusRef.current = null;
      return;
    }

    const baseBus = buses.find((b) => b.id === 'bus_principal' && !b.ownerUid) || buses[0];
    if (!baseBus && !cloudBusesLoaded) return;

    const resolvedCompany =
      signupDefaults?.companyName ||
      ownedCompany?.companyName ||
      myDriverLicense?.companyName ||
      signupDefaults?.busName ||
      baseBus?.clientCompany ||
      'Mi Bus';

    const ownedBus: BusUnit = {
      ...(baseBus || createDefaultBusUnit()),
      id: scopedId,
      driverName:
        signupDefaults?.driverName || user.displayName || baseBus?.driverName || 'Conductor KRONOS',
      clientCompany: resolvedCompany,
      companyRuc: signupDefaults?.ruc || ownedCompany?.ruc || baseBus?.companyRuc || '',
      companyId: ownedCompany?.id || myDriverLicense?.companyId,
      companyOwnerEmail:
        ownedCompany?.ownerEmail || (isEmpresaOwner ? email : undefined),
      plate: (signupDefaults?.plate || baseBus?.plate || 'MI-BUS-01').toUpperCase(),
      driverEmail: email,
      creatorEmail: email || OWNER_ADMIN_EMAIL,
      ownerUid: user.uid,
    };
    pendingSignupBusRef.current = null;
    (async () => {
      if (baseBus?.id === 'bus_principal') {
        await deleteBusLocal('bus_principal').catch(() => {});
      }
      await putBusLocal(ownedBus).catch(() => {});
      await setMeta('active_bus_id', scopedId).catch(() => {});
      setBuses((prev) => {
        const cleaned = prev.filter((b) => b.id !== 'bus_principal' && b.id !== scopedId);
        return [ownedBus, ...cleaned];
      });
      setActiveBusId(scopedId);
    })();
  }, [
    loadingLocal,
    user,
    isCreator,
    buses,
    cloudBusesLoaded,
    myGrant,
    isEmpresaOwner,
    ownedCompany?.id,
    ownedCompany?.companyName,
    ownedCompany?.ruc,
    ownedCompany?.ownerEmail,
    myDriverLicense?.companyId,
    myDriverLicense?.companyName,
  ]);

  // Empujar buses locales iniciales a Firestore (aislando cada Conductor o Empresa)
  useEffect(() => {
    if (
      loadingLocal ||
      !cloudBusesLoaded ||
      !user ||
      !isOnline ||
      (!isCreator && (!driverLicenseLoaded || isSuspendedBlocked)) ||
      buses.length === 0 ||
      initialBusCloudPushRef.current
    ) {
      return;
    }
    initialBusCloudPushRef.current = true;
    const email = (user.email || '').trim().toLowerCase();
    (async () => {
      try {
        const busesToPush = isCreator
          ? buses
          : buses.map((b) => ({
              ...b,
              driverEmail: (b.driverEmail || email).toLowerCase(),
              creatorEmail: (b.creatorEmail || email || OWNER_ADMIN_EMAIL).toLowerCase(),
              companyId: b.companyId || ownedCompany?.id,
              companyOwnerEmail:
                b.companyOwnerEmail ||
                ownedCompany?.ownerEmail ||
                (isEmpresaOwner ? email : undefined),
              ownerUid: b.ownerUid || user.uid,
            }));
        if (busesToPush.length === 0) return;
        await syncAllBusesToFirestore(
          busesToPush,
          user.uid,
          accessGrants,
          email || OWNER_ADMIN_EMAIL,
          undefined,
          ownedCompany?.ownerEmail || (isEmpresaOwner ? email : undefined)
        );
      } catch {
        initialBusCloudPushRef.current = false;
      }
    })();
  }, [
    loadingLocal,
    cloudBusesLoaded,
    user,
    isCreator,
    isEmpresaOwner,
    ownedCompany?.id,
    ownedCompany?.ownerEmail,
    accessGrants,
    driverLicenseLoaded,
    isSuspendedBlocked,
    isOnline,
    buses,
  ]);

  // Vaciar cola de registros locales hacia Firestore en tiempo real (Conductor -> Empresa -> Creador)
  useEffect(() => {
    if (loadingLocal || !user || !isOnline || isSuspendedBlocked || isCloudFlushingRef.current) {
      return;
    }
    const unsyncedCloud = records.filter((r) => !r.syncedToCloud);
    if (unsyncedCloud.length === 0) return;

    isCloudFlushingRef.current = true;
    (async () => {
      try {
        const pushedIds = new Set<string>();
        const actorEmail = (user.email || '').toLowerCase();
        for (const rec of unsyncedCloud.slice(0, 20)) {
          const targetBus = resolveBusForRecord(rec, buses) || activeBus;
          const enriched: DailyRecord = {
            ...rec,
            companyId: rec.companyId || targetBus.companyId || ownedCompany?.id,
            companyOwnerEmail:
              rec.companyOwnerEmail ||
              targetBus.companyOwnerEmail ||
              ownedCompany?.ownerEmail,
            driverEmail: rec.driverEmail || targetBus.driverEmail || actorEmail,
          };
          const allowedEmails = buildRecordAllowedEmails(
            enriched,
            targetBus,
            accessGrants,
            actorEmail,
            undefined,
            targetBus.companyOwnerEmail || ownedCompany?.ownerEmail
          );
          await pushDailyRecordToFirestore(enriched, user.uid, allowedEmails, {
            createOnly: false,
          });
          await markScanAuditSyncedForRecordLocal(rec.id).catch(() => {});
          pushedIds.add(rec.id);
        }
        if (pushedIds.size > 0) {
          const updatedAll = records.map((r) =>
            pushedIds.has(r.id) ? {...r, syncedToCloud: true} : r
          );
          await bulkPutDailyRecordsLocal(updatedAll);
          setRecords(updatedAll);
        }
      } catch {
        // Reintenta en el siguiente ciclo de red
      } finally {
        isCloudFlushingRef.current = false;
      }
    })();
  }, [
    loadingLocal,
    user,
    isOnline,
    isSuspendedBlocked,
    records,
    buses,
    activeBus,
    ownedCompany?.id,
    ownedCompany?.ownerEmail,
    accessGrants,
  ]);
    const handleRoleChange = async (nextRole: UserRole) => {
    setRole(nextRole);
    await setMeta('user_role', nextRole);
    showToast(
      `Modo cambiado a ${
        nextRole === 'duena'
          ? 'Creador (Acceso Total 100%)'
          : nextRole === 'supervisor'
          ? 'Supervisor'
          : 'Conductor (Solo su Bus)'
      }`,
      'info'
    );
  };

  const handleSelectBus = async (busId: string) => {
    if (isSingleBusScoped) {
      const allowedId = visibleBuses[0]?.id;
      if (!allowedId || busId !== allowedId) {
        return;
      }
    }
    if (busId !== activeBusId && !isAdmin && unlockedPinLevel === 'chofer') {
      setUnlockedPinLevel('none');
    }
    setActiveBusId(busId);
    await setMeta('active_bus_id', busId);
    const chosen = buses.find((b) => b.id === busId);
    if (chosen) {
      showToast(`Bus activo: ${chosen.plate} (${chosen.clientCompany})`, 'info');
    }
  };

  const handleSheetConfigUpdate = async (next: SheetConfig) => {
    setSheetConfig(next);
    await setMeta('sheet_config', next);
  };

  const handleGoogleSignIn = async (opts?: {
    accountType?: AccountType;
    inviteCode?: string;
  }) => {
    setSigningInGate(true);
    setAuthGateError(null);
    pendingSignupBusRef.current = opts?.inviteCode
      ? {
          accountType: opts.inviteCode.startsWith('KR')
            ? 'empresa'
            : opts.accountType || 'conductor',
          driverInviteCode: opts.inviteCode.trim().toUpperCase(),
        }
      : typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('modo') === 'empresa'
      ? {accountType: 'empresa'}
      : null;
    try {
      const res = await googleSignIn();
      setUser(res.user);
      showToast('Sesión de Google conectada', 'ok');
    } catch (err) {
      pendingSignupBusRef.current = null;
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo iniciar sesión con Google. Revisa ventanas emergentes o conexión.';
      setAuthGateError(msg);
      showToast(msg, 'err');
    } finally {
      setSigningInGate(false);
    }
  };

  const handleEmailAuthSubmit = async (
    payload: AuthSignupPayload
  ): Promise<{code?: string} | void> => {
    setSigningInGate(true);
    setAuthGateError(null);
    try {
      const cleanName = (payload.displayName || '').trim();
      const cleanPlate = (payload.plate || '').trim().toUpperCase();
      const cleanCompany = (payload.companyName || '').trim();
      const cleanInvite = (payload.inviteCode || '').trim().toUpperCase();
      if (payload.isRegister || cleanInvite || payload.accountType === 'empresa') {
        pendingSignupBusRef.current = {
          accountType: cleanInvite.startsWith('KR') ? 'empresa' : payload.accountType,
          driverName: cleanName || undefined,
          plate: cleanPlate || undefined,
          companyName: cleanCompany || undefined,
          driverInviteCode: cleanInvite || undefined,
        };
      } else {
        pendingSignupBusRef.current = null;
      }
      const res = await emailSignIn(
        payload.email,
        payload.password,
        payload.isRegister,
        payload.isRegister ? cleanName : undefined
      );
      setUser(res.user);
      showToast(
        payload.isRegister
          ? payload.accountType === 'empresa'
            ? 'Cuenta de Empresa creada (7 días gratis)'
            : 'Cuenta de Conductor creada (7 días gratis)'
          : 'Sesión iniciada correctamente',
        'ok'
      );
    } catch (err) {
      pendingSignupBusRef.current = null;
      const code = (err as {code?: string})?.code;
      const msg =
        err instanceof Error ? err.message : 'No se pudo iniciar sesión con correo y contraseña.';
      setAuthGateError(msg);
      if (code !== 'auth/email-already-in-use') {
        showToast(msg, 'err');
      }
      return {code};
    } finally {
      setSigningInGate(false);
    }
  };

  const handleCompleteNewGoogleSetup = async (result: NewGoogleSetupResult) => {
    if (!user || !user.email) return;
    setSavingGoogleRoleSetup(true);
    const emailLower = user.email.trim().toLowerCase();
    try {
      pendingSignupBusRef.current = {
        accountType: result.accountType,
        driverName: result.displayName,
        plate: result.plate,
        companyName: result.companyName,
      };
      const lic = await ensureDriverTrialOnLogin(user, platformSettings.trialDays || 7, {
        displayName: result.displayName,
        busName: result.companyName || result.plate,
        accountType: result.accountType,
        companyName: result.companyName,
      });
      if (result.accountType === 'empresa') {
        const comp = await ensureSelfCompanyForOwner(user, {
          companyName:
            result.companyName || `Flota ${result.displayName || emailLower.split('@')[0]}`,
          ownerName: result.displayName,
          trialDays: platformSettings.trialDays || 7,
        });
        if (comp) {
          setCompanies((prev) =>
            prev.some((c) => c.id === comp.id) ? prev : [comp, ...prev]
          );
        }
      }
      if (lic) setMyDriverLicense(lic);
      setNeedsGoogleRoleSetup(false);
      setDriverLicenseLoaded(true);
      showToast('¡Cuenta lista! Tienes 7 días gratis.', 'ok');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No pudimos guardar tu configuración.',
        'err'
      );
    } finally {
      setSavingGoogleRoleSetup(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await logout();
    await clearSensitiveDataOnLogout().catch(() => {});
    setOfflinePlanSnapshot(null);
    setUser(null);
    setNeedsGoogleRoleSetup(false);
    setShowOnboardingTour(false);
    setIsDelegatedAdmin(false);
    setDriverLicenses([]);
    setMyDriverLicense(null);
    setDriverLicenseLoaded(false);
    setCompanies([]);
    setDriverInvites([]);
    setAccessGrants([]);
    setMyGrant(null);
    setAllGaritaSignatures([]);
    setRecords([]);
    setRoster([]);
    setCachedDniCount(0);
    setBuses([createDefaultBusUnit()]);
    setActiveBusId('bus_principal');
    setActiveTab('registro');
    setSheetConfig(DEFAULT_SHEET_CONFIG);
    setUnlockedPinLevel('none');
    setAuthGateError(null);
    setCloudBusesLoaded(false);
    creatorDefaultTabRef.current = false;
    empresaDefaultTabRef.current = false;
    initialBusCloudPushRef.current = false;
    pendingSignupBusRef.current = null;
    showToast('Sesión cerrada y caché sensible limpiado', 'info');
  };

  const handleRefreshDriverLicense = async () => {
    if (!user || isCreator || !isOnline) return;
    setRefreshingLicense(true);
    try {
      const lic =
        (await refreshMyDriverLicenseFromServer(user.uid)) ||
        (await ensureDriverTrialOnLogin(user, platformSettings.trialDays || 7));
      if (lic) {
        setMyDriverLicense(lic);
        const st = getBillingState({
          manualSuspended: Boolean(lic.manualSuspended || ownedCompany?.manualSuspended || assignedCompany?.manualSuspended),
          trialEndsAtMs: Math.max(Number(lic.trialEndsAtMs || 0), Number(ownedCompany?.trialEndsAtMs || assignedCompany?.trialEndsAtMs || 0)),
          subscriptionEndsAtMs: Math.max(Number(lic.subscriptionEndsAtMs || 0), Number(ownedCompany?.subscriptionEndsAtMs || assignedCompany?.subscriptionEndsAtMs || 0)),
        });
        if (isCompanyAssignedDriver || !isEmpresaOwner) {
          showToast(
            st.isSuspended
              ? 'Tu acceso sigue suspendido. Avisa al administrador.'
              : 'Acceso verificado correctamente.',
            st.isSuspended ? 'info' : 'ok'
          );
        } else if (!st.isSuspended) {
          showToast('Estado de cuenta actualizado.', 'ok');
        } else {
          showToast('Tu cuenta sigue suspendida manualmente. Comunícate con el administrador.', 'info');
        }
      }
    } finally {
      setRefreshingLicense(false);
    }
  };

  const handleRequestPlanRenewal = async () => {
    if (!user || isCreator) return;
    if (!isOnline) {
      showToast('Conéctate a internet para enviar la solicitud en el sistema o usa WhatsApp.', 'info');
      return;
    }
    setRequestingRenewal(true);
    try {
      const busText = `${activeBus.clientCompany} (${activeBus.plate})`;
      await requestDriverLicenseRenewal(
        user.uid,
        busText,
        `Solicita renovar o actualizar plan desde ${activeBus.plate} (${user.email || ''}).`
      );
      setMyDriverLicense((prev) =>
        prev
          ? {
              ...prev,
              renewalRequestedAtMs: Date.now(),
              renewalNote: `Solicita renovar o actualizar plan desde ${activeBus.plate}.`,
            }
          : prev
      );
      dispatchToMake(
        'renewal_requested',
        {
          accountType: isEmpresaOwner ? 'empresa' : 'conductor',
          userEmail: user.email || '',
          companyId: ownedCompany?.id || '',
          companyName: ownedCompany?.companyName || activeBus.clientCompany,
          plate: activeBus.plate,
          activeBuses: visibleBuses.length,
          packageName: isEmpresaOwner
            ? empresaBillingSummary.packageName
            : driverBillingSummary.packageName,
          totalMonthlyPen: isEmpresaOwner
            ? empresaBillingSummary.totalMonthlyPen
            : driverBillingSummary.totalMonthlyPen,
          requestedAt: new Date().toISOString(),
        },
        true
      ).catch(() => {});
      showToast(
        'Solicitud enviada al desarrollador. También puedes escribirle directo por WhatsApp.',
        'ok'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo enviar la solicitud al sistema.',
        'err'
      );
    } finally {
      setRequestingRenewal(false);
    }
  };

  const persistBusUpdate = async (savedBus: BusUnit, makeActive = true) => {
    if (isAuthenticatedDriver && (savedBus.id === 'placeholder_empty' || !canEditBus(savedBus))) {
      throw new Error('Solo puedes modificar los datos de tu bus asignado.');
    }
    const currentUserEmail = (user?.email || '').trim().toLowerCase();
    const taggedBus: BusUnit = {
      ...savedBus,
      ownerUid: savedBus.ownerUid || user?.uid || '',
      companyId: savedBus.companyId || ownedCompany?.id,
      companyOwnerEmail:
        savedBus.companyOwnerEmail ||
        ownedCompany?.ownerEmail ||
        (isEmpresaOwner ? currentUserEmail : undefined),
      driverEmail: (savedBus.driverEmail || currentUserEmail).toLowerCase(),
      creatorEmail: (savedBus.creatorEmail || currentUserEmail || OWNER_ADMIN_EMAIL).toLowerCase(),
    };
    if (user && isOnline && !isSuspendedBlocked) {
      await syncBusToFirestore(
        taggedBus,
        user.uid,
        accessGrants,
        currentUserEmail || OWNER_ADMIN_EMAIL,
        undefined,
        taggedBus.companyOwnerEmail,
        {
          driverRestrictedEdit: isAuthenticatedDriver,
          actorRole: currentAuditRole,
        }
      );
      if (!isCreator) {
        updateMyDriverProfile(user.uid, {
          busName: `${taggedBus.clientCompany} (${taggedBus.plate})`,
          displayName: taggedBus.driverName,
        }).catch(() => {});
      }
    }
    await putBusLocal(taggedBus);
    setBuses((prev) => {
      const exists = prev.some((b) => b.id === taggedBus.id);
      return exists ? prev.map((b) => (b.id === taggedBus.id ? taggedBus : b)) : [...prev, taggedBus];
    });
    if (makeActive) {
      setActiveBusId(taggedBus.id);
      await setMeta('active_bus_id', taggedBus.id);
    }
  };

  const handleSaveBusModal = async (
    data: {
      clientCompany: string;
      companyRuc?: string;
      serviceCompany?: string;
      serviceRuc?: string;
      plate: string;
      vehicleType?: string;
      driverName: string;
      driverDni?: string;
      driverLicense?: string;
      driverEmail: string;
      route: string;
      garitaCheckpoint?: string;
      garitaDepartureTime?: string;
      shift: BusUnit['shift'];
    },
    editingId?: string
  ) => {
    const realEditingId =
      editingId && editingId !== 'placeholder_empty' ? editingId : undefined;
    if (!realEditingId && !effectivePermissions.canManageBuses) {
      throw new Error('Tu cuenta no tiene permiso para crear unidades nuevas.');
    }
    if (!realEditingId && isEmpresaOwner && !empresaQuotaStatus.canAddBus) {
      showToast(
        `Límite alcanzado (${empresaQuotaStatus.activeBuses} de ${empresaQuotaStatus.allowedBuses} buses en tu plan). Agrega más unidades o mejora tu plan en Ajustes.`,
        'err'
      );
      return;
    }
    const existing = realEditingId ? buses.find((b) => b.id === realEditingId) : undefined;
    if (realEditingId && (!existing || !canEditBus(existing))) {
      throw new Error('Solo puedes editar los datos de tu bus asignado.');
    }
    const currentUserEmail = (user?.email || '').trim().toLowerCase();
    const resolvedDriverEmail = (data.driverEmail || currentUserEmail).trim().toLowerCase();
    const scopedFallbackId =
      user && !isCreator
        ? `bus_${sanitizeId(user.uid).slice(0, 20)}_01`
        : `bus_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const newBusId =
      editingId === 'placeholder_empty'
        ? scopedFallbackId
        : `bus_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    const nextBus: BusUnit = {
      id: existing?.id || newBusId,
      plate: data.plate,
      vehicleType: data.vehicleType ?? existing?.vehicleType ?? '',
      driverName: data.driverName,
      driverDni: data.driverDni ?? existing?.driverDni ?? '',
      driverLicense: data.driverLicense ?? existing?.driverLicense ?? '',
      driverEmail: resolvedDriverEmail,
      creatorEmail: existing?.creatorEmail || currentUserEmail || OWNER_ADMIN_EMAIL,
      companyId: existing?.companyId || ownedCompany?.id,
      companyOwnerEmail:
        existing?.companyOwnerEmail ||
        ownedCompany?.ownerEmail ||
        (isEmpresaOwner ? currentUserEmail : undefined),
      ownerUid: existing?.ownerUid || user?.uid || '',
      route: data.route,
      clientCompany: data.clientCompany,
      companyRuc: data.companyRuc ?? existing?.companyRuc ?? '',
      serviceCompany: data.serviceCompany ?? existing?.serviceCompany ?? 'KRONOS Flotas',
      serviceRuc: data.serviceRuc ?? existing?.serviceRuc ?? '',
      garitaCheckpoint: data.garitaCheckpoint ?? existing?.garitaCheckpoint ?? '',
      garitaDepartureTime: data.garitaDepartureTime ?? existing?.garitaDepartureTime ?? '',
      garitaManualDepartureTime: existing?.garitaManualDepartureTime || '',
      garitaNotes: existing?.garitaNotes || '',
      shift: data.shift,
      spreadsheetId: existing?.spreadsheetId || '',
      spreadsheetTitle: existing?.spreadsheetTitle || '',
      createdAt: existing?.createdAt || new Date().toISOString(),
    };

    await persistBusUpdate(nextBus, true);
    if (!existing && isEmpresaOwner && (platformSettings.autoBillOnBusAdd ?? true)) {
      const nextCount = visibleBuses.some((b) => b.id === nextBus.id)
        ? visibleBuses.length
        : visibleBuses.length + 1;
      const nextBilling = computePackageBillingSummary({
        company: ownedCompany,
        driverLicense: myDriverLicense,
        packages: pricingPackages,
        platformSettings,
        activeBusesCount: nextCount,
        target: 'empresa',
      });
      dispatchToMake(
        'bus_added_billing',
        {
          companyId: ownedCompany?.id || '',
          companyName: ownedCompany?.companyName || nextBus.clientCompany,
          ownerEmail: user?.email || '',
          plate: nextBus.plate,
          packageName: nextBilling.packageName,
          includedBuses: nextBilling.includedBuses,
          activeBuses: nextBilling.activeBuses,
          extraBuses: nextBilling.extraBuses,
          extraBusFeePen: nextBilling.extraBusFeePen,
          totalMonthlyPen: nextBilling.totalMonthlyPen,
          addedAt: new Date().toISOString(),
        },
        true
      ).catch(() => {});
    }
    showToast(`Bus ${nextBus.plate} guardado correctamente.`, 'ok');
  };

  const handleSaveAccessGrant = async (grant: Omit<AccessGrant, 'id' | 'ownerUid'>) => {
    if (!user) return;
    await upsertAccessGrant(
      user.uid,
      grant,
      visibleBuses,
      accessGrants,
      undefined,
      ownedCompany
    );
    showToast(`Acceso actualizado para ${grant.email}.`, 'ok');
  };

  const handleDeleteAccessGrant = (grant: AccessGrant) => {
    if (!user) return;
    setPendingConfirm({
      title: `Revocar acceso a ${grant.displayName || grant.email}`,
      description: `¿Deseas quitar el permiso de acceso de ${grant.email} en esta flota?`,
      confirmLabel: 'Revocar acceso',
      destructive: true,
      onConfirm: async () => {
        await removeAccessGrant(
          user.uid,
          grant.id,
          visibleBuses,
          accessGrants,
          undefined,
          ownedCompany
        );
        showToast(`Acceso revocado para ${grant.email}.`, 'info');
      },
    });
  };

  const handleCreateDriverInviteConfig = async (
    bus: BusUnit,
    driverName: string,
    expectedEmail?: string
  ): Promise<DriverInvite> => {
    if (!user) {
      throw new Error('Debes iniciar sesión para generar claves de conductor.');
    }
    const matchedCompany: CompanyLicense =
      ownedCompany ||
      companies.find((c) => c.id === bus.companyId) || {
        id: bus.companyId || `emp_${sanitizeId(user.uid)}`,
        companyName: bus.clientCompany || 'KRONOS Flotas',
        ruc: bus.companyRuc || '',
        ownerName: user.displayName || 'Administrador KRONOS',
        ownerEmail: (user.email || OWNER_ADMIN_EMAIL).toLowerCase(),
        ownerPhone: '',
        trialStartedAtMs: Date.now(),
        trialEndsAtMs: Date.now() + 365 * 86400000,
        subscriptionEndsAtMs: Date.now() + 365 * 86400000,
        manualSuspended: false,
        memberEmails: [(user.email || OWNER_ADMIN_EMAIL).toLowerCase()],
        createdByEmail: (user.email || OWNER_ADMIN_EMAIL).toLowerCase(),
      };
    const invite = await createDriverInvite({
      actorUid: user.uid,
      company: matchedCompany,
      bus,
      driverName,
      expectedEmail,
    });
    showToast(`Clave ${invite.inviteCode} creada para ${bus.plate}.`, 'ok');
    return invite;
  };

  const handleDeleteDriverInviteConfig = async (inviteCode: string) => {
    await deleteDriverInvite(inviteCode);
    showToast(`Clave ${inviteCode} eliminada.`, 'info');
  };

  const handleDeleteBus = (bus: BusUnit) => {
    if (!effectivePermissions.canManageBuses) {
      showToast('Tu cuenta no tiene permiso para eliminar buses.', 'err');
      return;
    }
    const canDelete = isCreator ? buses.length > 1 : visibleBuses.length > 1;
    if (!canDelete) {
      showToast(
        'Debe quedar al menos 1 bus activo en tu flota. Crea otro bus primero si deseas quitar este.',
        'info'
      );
      return;
    }
    setPendingConfirm({
      title: `Eliminar bus ${bus.plate}`,
      description: `¿Deseas eliminar el bus ${bus.plate} (${bus.clientCompany}) de la flota? Sus registros históricos se conservarán en la nube.`,
      confirmLabel: 'Eliminar Bus',
      destructive: true,
      onConfirm: async () => {
        if (user && isOnline) {
          try {
            await deleteBusFromFirestore(bus.id);
          } catch (err) {
            showToast(
              err instanceof Error
                ? `No se pudo eliminar en la nube: ${err.message}`
                : 'No se pudo eliminar el bus en la nube.',
              'err'
            );
            return;
          }
        }
        await deleteBusLocal(bus.id);
        const remainingAll = buses.filter((b) => b.id !== bus.id);
        const remainingVisible = visibleBuses.filter((b) => b.id !== bus.id);
        setBuses(remainingAll);
        if (activeBusId === bus.id) {
          const nextId = remainingVisible[0]?.id || remainingAll[0]?.id || '';
          if (nextId) {
            setActiveBusId(nextId);
            await setMeta('active_bus_id', nextId);
          }
        }
        showToast(`Bus ${bus.plate} eliminado correctamente`, 'info');
      },
    });
  };

  const handleActivateOnlineTransfer = async () => {
    const nextConfig: SheetConfig = {...sheetConfig, autoSyncOnScan: true};
    await handleSheetConfigUpdate(nextConfig);

    if (!isOnline) {
      showToast(
        'Transferencia ACTIVADA en espera: apenas tengas internet se transferirán los datos pendientes.',
        'info'
      );
      return;
    }

    setManualTransferring(true);
    try {
      if (user && visibleBuses.length > 0) {
        await syncAllBusesToFirestore(
          visibleBuses,
          user.uid,
          accessGrants,
          user.email || OWNER_ADMIN_EMAIL,
          undefined,
          ownedCompany?.ownerEmail,
          {
            driverRestrictedEdit: isAuthenticatedDriver,
            actorRole: currentAuditRole,
          }
        ).catch(() => {});
      }

      let syncedCloudCount = 0;
      if (user && !isSuspendedBlocked) {
        const actorEmail = (user.email || '').toLowerCase();
        const unsyncedCloud = records.filter((r) => !r.syncedToCloud);
        if (unsyncedCloud.length > 0) {
          const pushedIds = new Set<string>();
          for (const rec of unsyncedCloud) {
            const targetBus = resolveBusForRecord(rec, buses) || activeBus;
            const enriched: DailyRecord = {
              ...rec,
              companyId: rec.companyId || targetBus.companyId || ownedCompany?.id,
              companyOwnerEmail:
                rec.companyOwnerEmail ||
                targetBus.companyOwnerEmail ||
                ownedCompany?.ownerEmail,
              driverEmail: rec.driverEmail || targetBus.driverEmail || actorEmail,
            };
            const allowedEmails = buildRecordAllowedEmails(
              enriched,
              targetBus,
              accessGrants,
              actorEmail,
              undefined,
              targetBus.companyOwnerEmail || ownedCompany?.ownerEmail
            );
            await pushDailyRecordToFirestore(enriched, user.uid, allowedEmails, {
              createOnly: false,
            });
            await markScanAuditSyncedForRecordLocal(rec.id).catch(() => {});
            pushedIds.add(rec.id);
          }
          if (pushedIds.size > 0) {
            syncedCloudCount = pushedIds.size;
            const nextCloudUpdated = records.map((r) =>
              pushedIds.has(r.id) ? {...r, syncedToCloud: true} : r
            );
            await bulkPutDailyRecordsLocal(nextCloudUpdated);
            setRecords(nextCloudUpdated);
          }
        }

        if (garitaSignatures.driver || garitaSignatures.garita || garitaSignatures.returnReceipt) {
          const sigPayload: GaritaSignatures = {
            ...garitaSignatures,
            companyId: garitaSignatures.companyId || activeBus.companyId || ownedCompany?.id,
            companyOwnerEmail:
              garitaSignatures.companyOwnerEmail ||
              activeBus.companyOwnerEmail ||
              ownedCompany?.ownerEmail,
            plate: garitaSignatures.plate || activeBus.plate,
            clientCompany: garitaSignatures.clientCompany || activeBus.clientCompany,
            route: garitaSignatures.route || activeBus.route,
            driverName: garitaSignatures.driverName || activeBus.driverName,
            garitaCheckpoint:
              garitaSignatures.garitaCheckpoint || activeBus.garitaCheckpoint || 'Garita Principal',
            garitaControlTime:
              garitaSignatures.garitaControlTime || activeBus.garitaDepartureTime || '',
            manualDepartureTime:
              garitaSignatures.manualDepartureTime || activeBus.garitaManualDepartureTime || '',
          };
          const sigAllowed = buildRecordAllowedEmails(
            {
              id: sigPayload.busId,
              companyId: sigPayload.companyId,
              companyOwnerEmail: sigPayload.companyOwnerEmail,
              busId: sigPayload.busId,
              date: sigPayload.date,
              time: '00:00:00',
              mode: 'ingreso_manana',
              dni: '00000000',
              fullName: 'GARITA',
              workerStatus: 'LABORANDO',
              route: activeBus.route,
              plate: activeBus.plate,
              driverName: activeBus.driverName,
              driverEmail: activeBus.driverEmail,
              company: activeBus.clientCompany,
              syncedToSheets: false,
              tokenSpent: false,
            },
            activeBus,
            accessGrants,
            actorEmail,
            undefined,
            activeBus.companyOwnerEmail || ownedCompany?.ownerEmail
          );
          await pushGaritaSignaturesToFirestore(sigPayload, user.uid, sigAllowed).catch(() => {});
        }
      }

      showToast(
        syncedCloudCount > 0
          ? `Sincronización en nube completada (${syncedCloudCount} registro(s)).`
          : 'Sincronización en nube al día.',
        'ok'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Error transfiriendo datos en línea',
        'err'
      );
    } finally {
      setManualTransferring(false);
    }
  };

  const handleExportOfflineBackup = async () => {
    try {
      const snapshot = await exportOfflineSnapshot();
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], {type: 'application/json'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `KRONOS_respaldo_offline_${todayStr}.kronos.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('Respaldo offline (.kronos.json) descargado en tu equipo.', 'ok');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo exportar el respaldo', 'err');
    }
  };

  const handleImportOfflineBackup = async (file: File) => {
    try {
      const text = await file.text();
      const restored = await importOfflineSnapshot(text);
      setBuses(restored.buses);
      setRoster(restored.roster);
      setRecords(restored.dailyRecords);
      setCachedDniCount(restored.cachedDniCount);
      setSheetConfig(restored.sheetConfig);
      setActiveBusId(restored.activeBusId);
      showToast(
        `Respaldo cargado: ${restored.buses.length} bus(es) y ${restored.dailyRecords.length} registro(s).`,
        'ok'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Archivo de respaldo inválido', 'err');
    }
  };

    const dispatchToMake = useCallback(
    async (
      event: string,
      payload: Record<string, unknown>,
      silentIfUnconfigured = false
    ): Promise<{delivered: boolean; error?: string; httpStatus?: number}> => {
      if (!isOnline) {
        return {delivered: false, error: 'Sin conexión a internet'};
      }
      try {
        const tok = await auth.currentUser?.getIdToken().catch(() => '');
        if (!tok) {
          return {delivered: false, error: 'Inicia sesión para enviar eventos a Make.'};
        }
        const res = await fetch(apiUrl('/api/integrations/make/dispatch'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${tok}`,
          },
          body: JSON.stringify({event, payload, silentIfUnconfigured}),
        });
        const data = (await res.json()) as {
          delivered?: boolean;
          error?: string;
          httpStatus?: number;
          recentLogs?: MakeIntegrationStatus['recentLogs'];
        };

        if (data.recentLogs) {
          setMakeStatus((prev) => (prev ? {...prev, recentLogs: data.recentLogs!} : prev));
        }
        return {
          delivered: Boolean(data.delivered),
          error: data.error,
          httpStatus: data.httpStatus,
        };
      } catch (err) {
        return {
          delivered: false,
          error: err instanceof Error ? err.message : 'Error enviando a Make',
        };
      }
    },
    [isOnline]
  );

  const handleSaveSignature = async (
    party: 'driver' | 'garita',
    sig: GaritaPartySignature,
    meta?: {garitaControlTime?: string; manualDepartureTime?: string}
  ) => {
    const activeTripLabel = (
      tripLabelsByBusDate[`${activeBus.id}__${todayStr}`]?.[activeTripNumber] || ''
    ).trim();
    const passengerCount = buildGaritaRows(
      visibleRecords,
      todayStr,
      activeBus.id,
      activeBus.plate,
      activeTripNumber
    ).length;
    const stampedControlTime =
      meta?.garitaControlTime || getDeviceHhMm();
    const stampedDepartureTime =
      meta?.manualDepartureTime ?? activeBus.garitaManualDepartureTime ?? '';
    const updated: GaritaSignatures = {
      ...garitaSignatures,
      companyId: activeBus.companyId || ownedCompany?.id || garitaSignatures.companyId,
      companyOwnerEmail:
        activeBus.companyOwnerEmail ||
        ownedCompany?.ownerEmail ||
        garitaSignatures.companyOwnerEmail,
      busId: activeBus.id,
      date: todayStr,
      tripNumber: activeTripNumber,
      tripLabel: activeTripLabel || garitaSignatures.tripLabel,
      plate: activeBus.plate,
      clientCompany: activeBus.clientCompany,
      route: activeBus.route,
      driverName: activeBus.driverName,
      garitaCheckpoint: activeBus.garitaCheckpoint || 'Garita Principal',
      garitaControlTime: stampedControlTime,
      manualDepartureTime: stampedDepartureTime,
      passengerCount,
      [party]: sig,
    };
    await putGaritaSignaturesLocal(updated);
    setGaritaSignatures(updated);
    const refreshedAll = await getAllGaritaSignaturesLocal().catch(() => [] as GaritaSignatures[]);
    setAllGaritaSignatures(refreshedAll);

    showToast(
      `Firma digital ${party === 'driver' ? 'del Conductor' : 'de Garita'} registrada correctamente.`,
      'ok'
    );

    if (user && isOnline && !isSuspendedBlocked) {
      const actorEmail = (user.email || '').toLowerCase();
      const sigAllowed = buildRecordAllowedEmails(
        {
          id: updated.busId,
          companyId: updated.companyId,
          companyOwnerEmail: updated.companyOwnerEmail,
          busId: updated.busId,
          date: updated.date,
          time: '00:00:00',
          mode: 'ingreso_manana',
          dni: '00000000',
          fullName: 'GARITA',
          workerStatus: 'LABORANDO',
          route: activeBus.route,
          plate: activeBus.plate,
          driverName: activeBus.driverName,
          driverEmail: activeBus.driverEmail,
          company: activeBus.clientCompany,
          syncedToSheets: false,
          tokenSpent: false,
        },
        activeBus,
        accessGrants,
        actorEmail,
        undefined,
        activeBus.companyOwnerEmail || ownedCompany?.ownerEmail
      );
      pushGaritaSignaturesToFirestore(updated, user.uid, sigAllowed)
        .then(() => {
          if (activeBus.id !== 'placeholder_empty') {
            recordBusAuditEvent({
              busId: activeBus.id,
              targetType: 'garita_signature',
              targetId: updated.key || `${activeBus.id}__${todayStr}`,
              action: 'EDITED',
              changedFields: [
                party === 'driver' ? 'firma_conductor' : 'firma_garita',
                'garitaControlTime',
                'manualDepartureTime',
              ],
              summary: `Firma de garita (${party === 'driver' ? 'Conductor' : 'Garita'}) · Viaje ${activeTripNumber}`,
              actorUid: user.uid,
              actorEmail: actorEmail || OWNER_ADMIN_EMAIL,
              actorRole: currentAuditRole,
              companyId: updated.companyId,
              companyOwnerEmail: updated.companyOwnerEmail,
              allowedEmails: sigAllowed,
            }).catch(() => {});
          }
        })
        .catch(() => {});
    }

    if (
      isOnline &&
      makeStatus?.configured &&
      makeStatus.autoSendGarita &&
      updated.driver &&
      updated.garita
    ) {
      const garitaRows = buildGaritaRows(
        records,
        todayStr,
        activeBus.id,
        activeBus.plate,
        activeTripNumber
      );
      dispatchToMake('garita_signed', {
        busId: activeBus.id,
        plate: activeBus.plate,
        company: activeBus.clientCompany,
        route: activeBus.route,
        driverName: activeBus.driverName,
        date: todayStr,
        tripNumber: activeTripNumber,
        totalPassengers: garitaRows.length,
        driverSignature: {
          signerName: updated.driver.signerName,
          signedAt: updated.driver.signedAt,
        },
        garitaSignature: {
          signerName: updated.garita.signerName,
          signedAt: updated.garita.signedAt,
        },
        passengers: garitaRows,
      }).catch(() => {});
    }
  };

  const handleSaveReturnReceipt = async (
    receipt: GaritaReturnReceipt | undefined,
    meta?: {garitaControlTime?: string; manualDepartureTime?: string}
  ) => {
    const activeTripLabel = (
      tripLabelsByBusDate[`${activeBus.id}__${todayStr}`]?.[activeTripNumber] || ''
    ).trim();
    const passengerCount = buildGaritaRows(
      visibleRecords,
      todayStr,
      activeBus.id,
      activeBus.plate,
      activeTripNumber
    ).length;
    const stampedControlTime = receipt
      ? meta?.garitaControlTime || getDeviceHhMm()
      : garitaSignatures.garitaControlTime || '';
    const stampedDepartureTime =
      meta?.manualDepartureTime ?? activeBus.garitaManualDepartureTime ?? '';
    const updated: GaritaSignatures = {
      ...garitaSignatures,
      companyId: activeBus.companyId || ownedCompany?.id || garitaSignatures.companyId,
      companyOwnerEmail:
        activeBus.companyOwnerEmail ||
        ownedCompany?.ownerEmail ||
        garitaSignatures.companyOwnerEmail,
      busId: activeBus.id,
      date: todayStr,
      tripNumber: activeTripNumber,
      tripLabel: activeTripLabel || garitaSignatures.tripLabel,
      plate: activeBus.plate,
      clientCompany: activeBus.clientCompany,
      route: activeBus.route,
      driverName: activeBus.driverName,
      garitaCheckpoint: activeBus.garitaCheckpoint || 'Garita Principal',
      garitaControlTime: stampedControlTime,
      manualDepartureTime: stampedDepartureTime,
      passengerCount,
      returnReceipt: receipt,
    };
    await putGaritaSignaturesLocal(updated);
    setGaritaSignatures(updated);
    const refreshedAll = await getAllGaritaSignaturesLocal().catch(() => [] as GaritaSignatures[]);
    setAllGaritaSignatures(refreshedAll);

    if (receipt) {
      showToast(
        `Devolución de Garita registrada como ${receipt.status} (${
          receipt.format === 'impresa_devuelta' ? 'Hoja Impresa' : 'Hoja Digital Firmada'
        }).`,
        'ok'
      );
    } else {
      showToast('Constancia de devolución de Garita limpiada.', 'info');
    }

    if (user && isOnline && !isSuspendedBlocked) {
      const actorEmail = (user.email || '').toLowerCase();
      const sigAllowed = buildRecordAllowedEmails(
        {
          id: updated.busId,
          companyId: updated.companyId,
          companyOwnerEmail: updated.companyOwnerEmail,
          busId: updated.busId,
          date: updated.date,
          time: '00:00:00',
          mode: 'ingreso_manana',
          dni: '00000000',
          fullName: 'GARITA',
          workerStatus: 'LABORANDO',
          route: activeBus.route,
          plate: activeBus.plate,
          driverName: activeBus.driverName,
          driverEmail: activeBus.driverEmail,
          company: activeBus.clientCompany,
          syncedToSheets: false,
          tokenSpent: false,
        },
        activeBus,
        accessGrants,
        actorEmail,
        undefined,
        activeBus.companyOwnerEmail || ownedCompany?.ownerEmail
      );
      pushGaritaSignaturesToFirestore(updated, user.uid, sigAllowed)
        .then(() => {
          if (activeBus.id !== 'placeholder_empty') {
            recordBusAuditEvent({
              busId: activeBus.id,
              targetType: 'garita_signature',
              targetId: updated.key || `${activeBus.id}__${todayStr}`,
              action: 'EDITED',
              changedFields: ['returnReceipt', 'garitaControlTime'],
              summary: receipt
                ? `Conformidad de garita (${receipt.status}) · Viaje ${activeTripNumber}`
                : `Constancia de garita limpiada · Viaje ${activeTripNumber}`,
              actorUid: user.uid,
              actorEmail: actorEmail || OWNER_ADMIN_EMAIL,
              actorRole: currentAuditRole,
              companyId: updated.companyId,
              companyOwnerEmail: updated.companyOwnerEmail,
              allowedEmails: sigAllowed,
            }).catch(() => {});
          }
        })
        .catch(() => {});
    }

    if (receipt && isOnline && makeStatus?.configured && makeStatus.autoSendGarita) {
      const garitaRows = buildGaritaRows(
        records,
        todayStr,
        activeBus.id,
        activeBus.plate,
        activeTripNumber
      );
      dispatchToMake('garita_returned', {
        busId: activeBus.id,
        plate: activeBus.plate,
        company: activeBus.clientCompany,
        route: activeBus.route,
        driverName: activeBus.driverName,
        date: todayStr,
        tripNumber: activeTripNumber,
        totalPassengers: garitaRows.length,
        returnReceipt: {
          status: receipt.status,
          format: receipt.format,
          returnedByName: receipt.returnedByName,
          returnedAt: receipt.returnedAt,
          notes: receipt.notes || '',
        },
      }).catch(() => {});
    }
  };

  const handleSendGaritaToMake = async () => {
    if (!makeStatus?.configured) {
      showToast('Configura primero tu Webhook URL de Make en Make y Bots.', 'err');
      if (isCreator) setActiveTab('make');
      return;
    }
    const garitaRows = buildGaritaRows(
      records,
      todayStr,
      activeBus.id,
      activeBus.plate,
      activeTripNumber
    );
    const result = await dispatchToMake('garita_signed', {
      busId: activeBus.id,
      plate: activeBus.plate,
      company: activeBus.clientCompany,
      route: activeBus.route,
      driverName: activeBus.driverName,
      date: todayStr,
      tripNumber: activeTripNumber,
      totalPassengers: garitaRows.length,
      driverSignature: garitaSignatures.driver
        ? {
            signerName: garitaSignatures.driver.signerName,
            signedAt: garitaSignatures.driver.signedAt,
          }
        : null,
      garitaSignature: garitaSignatures.garita
        ? {
            signerName: garitaSignatures.garita.signerName,
            signedAt: garitaSignatures.garita.signedAt,
          }
        : null,
      passengers: garitaRows,
    });
    if (result.delivered) {
      showToast(`Hoja de Garita (${activeBus.plate}) enviada a Make.`, 'ok');
    } else {
      showToast(result.error || 'No se pudo entregar el webhook a Make.', 'err');
    }
  };

  const handleSaveMakeConfig = async (cfg: {
    makeWebhookUrl: string;
    makeSecret?: string;
    clearSecret?: boolean;
    autoSendScan: boolean;
    autoSendCritical: boolean;
    autoSendGarita: boolean;
    autoSendBilling?: boolean;
  }) => {
    const tok = await auth.currentUser?.getIdToken().catch(() => '');
    if (!tok) {
      throw new Error('Debes iniciar sesión como Creador para guardar la configuración de Make.');
    }
    const res = await fetch(apiUrl('/api/integrations/make'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tok}`,
      },
      body: JSON.stringify(cfg),
    });
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as {error?: string};
      throw new Error(errData.error || 'Error guardando configuración de Make');
    }
    const updated = (await res.json()) as MakeIntegrationStatus;
    setMakeStatus(updated);
    showToast('Conexión de automatización y webhooks actualizada correctamente.', 'ok');
  };

  const makeAuditEventId = (prefix: string) =>
    `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

  const handleRecordAdded = async (record: DailyRecord, newRosterMember?: RosterMember) => {
    const targetBus = resolveBusForRecord(record, buses) || activeBus;
    const actorEmail = (user?.email || '').toLowerCase();
    const auditEventId = makeAuditEventId('aud_crt');
    let finalRecord: DailyRecord = {
      ...record,
      companyId: record.companyId || targetBus.companyId || ownedCompany?.id,
      companyOwnerEmail:
        record.companyOwnerEmail || targetBus.companyOwnerEmail || ownedCompany?.ownerEmail,
      driverEmail: record.driverEmail || targetBus.driverEmail || actorEmail || undefined,
      correctionCount: record.correctionCount ?? 0,
    };

    const allowedEmails = buildRecordAllowedEmails(
      finalRecord,
      targetBus,
      accessGrants,
      actorEmail,
      undefined,
      targetBus.companyOwnerEmail || ownedCompany?.ownerEmail
    );

    if (user && isOnline && !isSuspendedBlocked) {
      try {
        await pushDailyRecordToFirestore(finalRecord, user.uid, allowedEmails, {
          createOnly: false,
          audit: {
            eventId: auditEventId,
            action: 'CREATED',
            actorEmail,
            actorRole: currentAuditRole,
            nextStatus: finalRecord.workerStatus,
            nextName: finalRecord.fullName,
            nextMode: finalRecord.mode,
            reason: finalRecord.supervisorNote || undefined,
          },
        });
        finalRecord = {...finalRecord, syncedToCloud: true};
      } catch {
        // Queda en cola para sincronizar apenas vuelva señal
      }
    }

    const localAudit: ScanAuditEvent = {
      id: auditEventId,
      recordId: finalRecord.id,
      dni: finalRecord.dni,
      busId: finalRecord.busId || targetBus.id,
      plate: finalRecord.plate,
      date: finalRecord.date,
      action: 'CREATED',
      actorUid: user?.uid,
      actorEmail: actorEmail || 'local',
      actorRole: currentAuditRole,
      deviceId: finalRecord.deviceId,
      scanSource: finalRecord.scanSource,
      payloadHash: finalRecord.payloadHash,
      nextStatus: finalRecord.workerStatus,
      nextName: finalRecord.fullName,
      nextMode: finalRecord.mode,
      reason: finalRecord.supervisorNote || undefined,
      companyId: finalRecord.companyId,
      companyOwnerEmail: finalRecord.companyOwnerEmail,
      allowedEmails,
      createdAtMs: Date.now(),
      syncedToCloud: Boolean(finalRecord.syncedToCloud),
    };
    await putScanAuditEventLocal(localAudit).catch(() => {});

    await putDailyRecordLocal(finalRecord);
    const nextRecords = [finalRecord, ...records];
    setRecords(nextRecords);

    if (isOnline && makeStatus?.configured) {
      const isCritical =
        finalRecord.workerStatus === 'NO_PERTENECE' ||
        finalRecord.workerStatus === 'CESADO';

      if (isCritical && makeStatus.autoSendCritical) {
        dispatchToMake('security_alert', {
          record: finalRecord,
          busPlate: targetBus.plate,
          company: targetBus.clientCompany,
          ownerPhone: sheetConfig.whatsappOwnerPhone,
          adminPhone: sheetConfig.whatsappAdminPhone,
        }).catch(() => {});
      } else if (!isCritical && makeStatus.autoSendScan) {
        dispatchToMake('passenger_scan', {
          record: finalRecord,
          busPlate: targetBus.plate,
          company: targetBus.clientCompany,
        }).catch(() => {});
      }
    }

    if (newRosterMember) {
      await putRosterMemberLocal(newRosterMember);
      setRoster((prev) => {
        const exists = prev.some((m) => m.dni === newRosterMember.dni);
        return exists
          ? prev.map((m) => (m.dni === newRosterMember.dni ? newRosterMember : m))
          : [newRosterMember, ...prev];
      });
    }

    const allCache = await getAllCachedDnisLocal();
    setCachedDniCount(allCache.length);
  };

  const canEditRecordsInApp = Boolean(user) || unlockedPinLevel === 'admin';

  const handleQuickChangeStatus = async (
    recordId: string,
    dni: string,
    nextStatus: 'NUEVO' | 'LABORANDO'
  ) => {
    if (!canEditRecordsInApp) {
      showToast('Inicia sesión para editar registros existentes.', 'err');
      return;
    }
    const targetRecord = records.find((r) => r.id === recordId);
    if (targetRecord) {
      const actorEmail = (user?.email || '').toLowerCase();
      const nowMs = Date.now();
      const auditEventId = makeAuditEventId('aud_sts');
      const nextCount = (targetRecord.correctionCount || 0) + 1;
      const updatedRecord: DailyRecord = {
        ...targetRecord,
        workerStatus: nextStatus,
        correctionCount: nextCount,
        lastCorrectedAtMs: nowMs,
        lastCorrectedByEmail: actorEmail || 'pin_admin',
        updatedAtMs: nowMs,
        syncedToCloud: false,
      };
      await putDailyRecordLocal(updatedRecord);
      setRecords((prev) => prev.map((r) => (r.id === recordId ? updatedRecord : r)));

      const localAudit: ScanAuditEvent = {
        id: auditEventId,
        recordId: updatedRecord.id,
        dni: updatedRecord.dni,
        busId: updatedRecord.busId || activeBus.id,
        plate: updatedRecord.plate,
        date: updatedRecord.date,
        action: 'STATUS_CHANGED',
        actorUid: user?.uid,
        actorEmail: actorEmail || 'pin_admin',
        actorRole: currentAuditRole,
        deviceId: updatedRecord.deviceId,
        scanSource: updatedRecord.scanSource,
        payloadHash: updatedRecord.payloadHash,
        previousStatus: targetRecord.workerStatus,
        nextStatus,
        reason: `Campo workerStatus (${targetRecord.workerStatus} -> ${nextStatus})`,
        companyId: updatedRecord.companyId,
        companyOwnerEmail: updatedRecord.companyOwnerEmail,
        createdAtMs: nowMs,
        syncedToCloud: false,
      };
      await putScanAuditEventLocal(localAudit).catch(() => {});

      if (user && isOnline && !isSuspendedBlocked) {
        const targetBus = resolveBusForRecord(updatedRecord, buses) || activeBus;
        const allowed = buildRecordAllowedEmails(
          updatedRecord,
          targetBus,
          accessGrants,
          actorEmail,
          undefined,
          targetBus.companyOwnerEmail || ownedCompany?.ownerEmail
        );
        pushDailyRecordToFirestore(updatedRecord, user.uid, allowed, {
          audit: {
            eventId: auditEventId,
            action: 'STATUS_CHANGED',
            actorEmail,
            actorRole: currentAuditRole,
            previousStatus: targetRecord.workerStatus,
            nextStatus,
            reason: `Campo workerStatus (${targetRecord.workerStatus} -> ${nextStatus})`,
          },
        })
          .then(async () => {
            await putScanAuditEventLocal({...localAudit, syncedToCloud: true}).catch(() => {});
            const synced = {...updatedRecord, syncedToCloud: true};
            await putDailyRecordLocal(synced).catch(() => {});
            setRecords((prev) => prev.map((r) => (r.id === recordId ? synced : r)));
          })
          .catch(() => {});
      }
    }

    const existingMember = roster.find((m) => m.dni === dni);
    if (existingMember) {
      const updatedMember: RosterMember = {
        ...existingMember,
        status: nextStatus,
        lastSeenAt: existingMember.lastSeenAt || targetRecord?.date || todayStr,
      };
      await putRosterMemberLocal(updatedMember);
      setRoster((prev) => prev.map((m) => (m.dni === dni ? updatedMember : m)));
    } else if (targetRecord) {
      const createdMember: RosterMember = {
        dni,
        fullName: targetRecord.fullName,
        status: nextStatus,
        route: targetRecord.route || activeBus.route,
        company: targetRecord.company || activeBus.clientCompany,
        firstSeenAt: targetRecord.date || todayStr,
        source: 'manual',
      };
      await putRosterMemberLocal(createdMember);
      setRoster((prev) => [createdMember, ...prev]);
    }

    showToast(
      `Estado actualizado manualmente a ${nextStatus === 'NUEVO' ? 'NUEVO (Amarillo)' : 'TRABAJANDO (Verde)'}.`,
      'ok'
    );
  };

  const handleUpdateRecord = async (
    recordId: string,
    updates: {
      fullName: string;
      workerStatus: 'NUEVO' | 'LABORANDO';
      mode: 'ingreso_manana' | 'salida_bus';
      supervisorNote?: string;
    }
  ) => {
    if (!canEditRecordsInApp) {
      showToast('Inicia sesión para editar registros existentes.', 'err');
      return;
    }
    const targetRecord = records.find((r) => r.id === recordId);
    if (!targetRecord) return;

    const cleanName =
      updates.fullName.replace(/\s+/g, ' ').trim().toUpperCase() || targetRecord.fullName;
    const cleanNote = (updates.supervisorNote ?? '').trim();
    const actorEmail = (user?.email || '').toLowerCase();
    const nowMs = Date.now();
    const auditEventId = makeAuditEventId('aud_edt');

    const updatedRecord: DailyRecord = {
      ...targetRecord,
      fullName: cleanName,
      workerStatus: updates.workerStatus,
      mode: updates.mode,
      supervisorNote: cleanNote,
      correctionCount: (targetRecord.correctionCount || 0) + 1,
      lastCorrectedAtMs: nowMs,
      lastCorrectedByEmail: actorEmail || 'pin_admin',
      updatedAtMs: nowMs,
      syncedToCloud: false,
    };
    await putDailyRecordLocal(updatedRecord);
    setRecords((prev) => prev.map((r) => (r.id === recordId ? updatedRecord : r)));

    const action: ScanAuditAction =
      targetRecord.fullName === cleanName &&
      targetRecord.mode === updates.mode &&
      targetRecord.workerStatus !== updates.workerStatus
        ? 'STATUS_CHANGED'
        : 'EDITED';

    const changedFields: string[] = [];
    if (targetRecord.fullName !== cleanName) changedFields.push('fullName');
    if (targetRecord.workerStatus !== updates.workerStatus) changedFields.push('workerStatus');
    if (targetRecord.mode !== updates.mode) changedFields.push('mode');
    if ((targetRecord.supervisorNote || '') !== cleanNote) changedFields.push('supervisorNote');
    const editAuditReason = `${cleanNote || 'Edición manual de pasajero'}${
      changedFields.length > 0 ? ` [Campos: ${changedFields.join(', ')}]` : ''
    }`;

    const localAudit: ScanAuditEvent = {
      id: auditEventId,
      recordId: updatedRecord.id,
      dni: updatedRecord.dni,
      busId: updatedRecord.busId || activeBus.id,
      plate: updatedRecord.plate,
      date: updatedRecord.date,
      action,
      actorUid: user?.uid,
      actorEmail: actorEmail || 'pin_admin',
      actorRole: currentAuditRole,
      deviceId: updatedRecord.deviceId,
      scanSource: updatedRecord.scanSource,
      payloadHash: updatedRecord.payloadHash,
      previousStatus: targetRecord.workerStatus,
      nextStatus: updates.workerStatus,
      previousName: targetRecord.fullName,
      nextName: cleanName,
      previousMode: targetRecord.mode,
      nextMode: updates.mode,
      reason: editAuditReason,
      companyId: updatedRecord.companyId,
      companyOwnerEmail: updatedRecord.companyOwnerEmail,
      createdAtMs: nowMs,
      syncedToCloud: false,
    };
    await putScanAuditEventLocal(localAudit).catch(() => {});

    await saveDniEverywhere(
      {
        dni: updatedRecord.dni,
        nombres: cleanName,
        apellidoPaterno: '',
        apellidoMaterno: '',
        fullName: cleanName,
        source: 'manual',
        cachedAt: new Date().toISOString(),
      },
      isOnline
    ).catch(() => {});

    const existingMember = roster.find((m) => m.dni === updatedRecord.dni);
    if (existingMember) {
      const updatedMember: RosterMember = {
        ...existingMember,
        fullName: cleanName,
        status: updates.workerStatus,
        lastSeenAt: existingMember.lastSeenAt || updatedRecord.date || todayStr,
      };
      await putRosterMemberLocal(updatedMember);
      setRoster((prev) => prev.map((m) => (m.dni === updatedRecord.dni ? updatedMember : m)));
    } else {
      const createdMember: RosterMember = {
        dni: updatedRecord.dni,
        fullName: cleanName,
        status: updates.workerStatus,
        route: updatedRecord.route || activeBus.route,
        company: updatedRecord.company || activeBus.clientCompany,
        firstSeenAt: updatedRecord.date || todayStr,
        lastSeenAt: updatedRecord.date || todayStr,
        source: 'manual',
      };
      await putRosterMemberLocal(createdMember);
      setRoster((prev) => [createdMember, ...prev]);
    }

    if (user && isOnline && !isSuspendedBlocked) {
      try {
        const targetBus = resolveBusForRecord(updatedRecord, buses) || activeBus;
        const allowed = buildRecordAllowedEmails(
          updatedRecord,
          targetBus,
          accessGrants,
          actorEmail,
          undefined,
          targetBus.companyOwnerEmail || ownedCompany?.ownerEmail
        );
        await pushDailyRecordToFirestore(updatedRecord, user.uid, allowed, {
          audit: {
            eventId: auditEventId,
            action,
            actorEmail,
            actorRole: currentAuditRole,
            previousStatus: targetRecord.workerStatus,
            nextStatus: updates.workerStatus,
            previousName: targetRecord.fullName,
            nextName: cleanName,
            previousMode: targetRecord.mode,
            nextMode: updates.mode,
            reason: editAuditReason,
          },
        });
        await putScanAuditEventLocal({...localAudit, syncedToCloud: true}).catch(() => {});
        const syncedRecord: DailyRecord = {...updatedRecord, syncedToCloud: true};
        await putDailyRecordLocal(syncedRecord);
        setRecords((prev) => prev.map((r) => (r.id === recordId ? syncedRecord : r)));
      } catch {
        // Queda en cola para sincronizar apenas vuelva señal
      }
    }

    showToast(`Pasajero actualizado: ${cleanName}`, 'ok');
  };

  const handleDeleteRecord = async (id: string) => {
    if (!canEditRecordsInApp) {
      showToast('Inicia sesión para eliminar registros.', 'err');
      return;
    }
    const targetRecord = records.find((r) => r.id === id);
    const actorEmail = (user?.email || '').toLowerCase();
    const auditEventId = makeAuditEventId('aud_del');
    let localDeleteAudit: ScanAuditEvent | null = null;
    if (targetRecord) {
      localDeleteAudit = {
        id: auditEventId,
        recordId: targetRecord.id,
        dni: targetRecord.dni,
        busId: targetRecord.busId || activeBus.id,
        plate: targetRecord.plate,
        date: targetRecord.date,
        action: 'DELETED',
        actorUid: user?.uid,
        actorEmail: actorEmail || 'pin_admin',
        actorRole: currentAuditRole,
        deviceId: targetRecord.deviceId,
        scanSource: targetRecord.scanSource,
        payloadHash: targetRecord.payloadHash,
        previousStatus: targetRecord.workerStatus,
        previousName: targetRecord.fullName,
        previousMode: targetRecord.mode,
        reason: 'Eliminado por usuario autorizado',
        companyId: targetRecord.companyId,
        companyOwnerEmail: targetRecord.companyOwnerEmail,
        createdAtMs: Date.now(),
        syncedToCloud: false,
      };
      await putScanAuditEventLocal(localDeleteAudit).catch(() => {});
    }

    await deleteDailyRecordLocal(id);
    setRecords((prev) => prev.filter((r) => r.id !== id));
    if (user && isOnline) {
      deleteDailyRecordFromFirestore(id, {
        actorUid: user.uid,
        actorEmail: actorEmail || OWNER_ADMIN_EMAIL,
        actorRole: currentAuditRole,
        recordSnapshot: targetRecord,
        eventId: auditEventId,
      })
        .then(async () => {
          if (localDeleteAudit) {
            await putScanAuditEventLocal({...localDeleteAudit, syncedToCloud: true}).catch(
              () => {}
            );
          }
        })
        .catch(() => {});
    }
    showToast('Registro eliminado de la lista local (auditoría guardada)', 'info');
  };

  const handleSaveRosterMember = async (member: RosterMember) => {
    await putRosterMemberLocal(member);
    setRoster((prev) => {
      const exists = prev.some((m) => m.dni === member.dni);
      return exists
        ? prev.map((m) => (m.dni === member.dni ? member : m))
        : [member, ...prev];
    });
    if (user && isOnline && !isSuspendedBlocked && activeBus.id !== 'placeholder_empty') {
      const actorEmail = (user.email || '').toLowerCase();
      const allowed = buildRecordAllowedEmails(
        {
          id: activeBus.id,
          companyId: activeBus.companyId || ownedCompany?.id,
          companyOwnerEmail: activeBus.companyOwnerEmail || ownedCompany?.ownerEmail,
          busId: activeBus.id,
          date: todayStr,
          time: '00:00:00',
          mode: 'ingreso_manana',
          dni: member.dni,
          fullName: member.fullName,
          workerStatus: member.status,
          route: activeBus.route,
          plate: activeBus.plate,
          driverName: activeBus.driverName,
          driverEmail: activeBus.driverEmail,
          company: activeBus.clientCompany,
          syncedToSheets: false,
          tokenSpent: false,
        },
        activeBus,
        accessGrants,
        actorEmail,
        undefined,
        activeBus.companyOwnerEmail || ownedCompany?.ownerEmail
      );
      recordBusAuditEvent({
        busId: activeBus.id,
        targetType: 'roster',
        targetId: member.dni,
        action: 'EDITED',
        changedFields: ['roster', 'workerStatus', 'fullName', 'route'],
        summary: `Padrón actualizado: ${member.fullName} (DNI ${member.dni} · ${member.status})`,
        actorUid: user.uid,
        actorEmail: actorEmail || OWNER_ADMIN_EMAIL,
        actorRole: currentAuditRole,
        companyId: activeBus.companyId || ownedCompany?.id,
        companyOwnerEmail: activeBus.companyOwnerEmail || ownedCompany?.ownerEmail,
        allowedEmails: allowed,
      }).catch(() => {});
    }
    showToast(`Padrón actualizado: ${member.fullName}`, 'ok');
  };

  const handleDeleteRosterMember = async (dni: string) => {
    await deleteRosterMemberLocal(dni);
    setRoster((prev) => prev.filter((m) => m.dni !== dni));
    if (user && isOnline && !isSuspendedBlocked && activeBus.id !== 'placeholder_empty') {
      const actorEmail = (user.email || '').toLowerCase();
      const allowed = buildRecordAllowedEmails(
        {
          id: activeBus.id,
          companyId: activeBus.companyId || ownedCompany?.id,
          companyOwnerEmail: activeBus.companyOwnerEmail || ownedCompany?.ownerEmail,
          busId: activeBus.id,
          date: todayStr,
          time: '00:00:00',
          mode: 'ingreso_manana',
          dni,
          fullName: 'PADRÓN',
          workerStatus: 'LABORANDO',
          route: activeBus.route,
          plate: activeBus.plate,
          driverName: activeBus.driverName,
          driverEmail: activeBus.driverEmail,
          company: activeBus.clientCompany,
          syncedToSheets: false,
          tokenSpent: false,
        },
        activeBus,
        accessGrants,
        actorEmail,
        undefined,
        activeBus.companyOwnerEmail || ownedCompany?.ownerEmail
      );
      recordBusAuditEvent({
        busId: activeBus.id,
        targetType: 'roster',
        targetId: dni,
        action: 'DELETED',
        changedFields: ['roster'],
        summary: `Trabajador eliminado del padrón (DNI ${dni})`,
        actorUid: user.uid,
        actorEmail: actorEmail || OWNER_ADMIN_EMAIL,
        actorRole: currentAuditRole,
        companyId: activeBus.companyId || ownedCompany?.id,
        companyOwnerEmail: activeBus.companyOwnerEmail || ownedCompany?.ownerEmail,
        allowedEmails: allowed,
      }).catch(() => {});
    }
    showToast('Trabajador eliminado del padrón local', 'info');
  };

  const pendingSyncCount = useMemo(
    () => visibleRecords.filter((r) => !r.syncedToCloud).length,
    [visibleRecords]
  );

  const pendingLookupCount = useMemo(
    () => visibleRecords.filter((r) => Boolean(r.pendingLookup)).length,
    [visibleRecords]
  );

  // Heartbeat de sincronización de dispositivo y recepción de "Forzar resincronización" del Creador
  useEffect(() => {
    if (!user || !isOnline || !deviceId) return;
    if (!isCreator && (!driverLicenseLoaded || isSuspendedBlocked)) return;

    let cancelled = false;
    const sendHeartbeat = async () => {
      if (cancelled) return;
      try {
        const res = await postDeviceSyncHeartbeat({
          deviceId,
          displayName: user.displayName || user.email || '',
          role: isCreator ? 'creador' : isEmpresaOwner ? 'empresa' : 'chofer',
          plate: activeBus.plate,
          pendingSyncCount,
          pendingLookupCount,
          isOnline,
        });
        if (!cancelled && res.forceResyncRequestedAt) {
          const prevHandled =
            lastForceResyncRef.current ?? (await getMeta<string>('last_force_resync_iso', ''));
          if (res.forceResyncRequestedAt !== prevHandled) {
            lastForceResyncRef.current = res.forceResyncRequestedAt;
            await setMeta('last_force_resync_iso', res.forceResyncRequestedAt).catch(() => {});
            await runFullReconnectSync(true);
          }
        }
      } catch {
        // non-fatal heartbeat error
      }
    };

    const initialTimer = setTimeout(() => {
      void sendHeartbeat();
    }, 1200);
    const interval = setInterval(() => {
      void sendHeartbeat();
    }, 45000);

    return () => {
      cancelled = true;
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [
    user,
    isOnline,
    deviceId,
    isCreator,
    isEmpresaOwner,
    driverLicenseLoaded,
    isSuspendedBlocked,
    activeBus.plate,
    pendingSyncCount,
    pendingLookupCount,
    runFullReconnectSync,
  ]);

  const activeBusDateKey = `${activeBus.id}__${todayStr}`;
  const activeTripLabels = useMemo(
    () => tripLabelsByBusDate[activeBusDateKey] || {},
    [tripLabelsByBusDate, activeBusDateKey]
  );

  const availableTrips = useMemo(() => {
    const nums = new Set<number>([1]);
    for (const r of visibleRecords) {
      if (r.date !== todayStr) continue;
      const sameBus = r.busId
        ? r.busId === activeBus.id
        : r.plate.toUpperCase() === activeBus.plate.toUpperCase();
      if (sameBus && r.tripNumber && r.tripNumber >= 1) {
        nums.add(r.tripNumber);
      }
    }
    for (const k of Object.keys(activeTripLabels)) {
      const n = Number(k);
      if (Number.isFinite(n) && n >= 1) nums.add(n);
    }
    for (const n of extraTripsByBusDate[activeBusDateKey] || []) {
      if (Number.isFinite(n) && n >= 1) nums.add(n);
    }
    return [...nums].sort((a, b) => a - b);
  }, [visibleRecords, todayStr, activeBus.id, activeBus.plate, activeTripLabels, extraTripsByBusDate, activeBusDateKey]);

  const handleCreateTrip = () => {
    const nextTrip = Math.max(1, ...availableTrips) + 1;
    setExtraTripsByBusDate((prev) => ({
      ...prev,
      [activeBusDateKey]: [...(prev[activeBusDateKey] || []), nextTrip],
    }));
    setActiveTripNumber(nextTrip);
    showToast(
      `Viaje ${nextTrip} iniciado en ${activeBus.plate}. Sus escaneos y Hoja de Garita irán en un reporte propio.`,
      'ok'
    );
  };

  const handleUpdateTripLabel = (tripNum: number, label: string) => {
    setTripLabelsByBusDate((prev) => {
      const updated = {
        ...prev,
        [activeBusDateKey]: {
          ...(prev[activeBusDateKey] || {}),
          [tripNum]: label,
        },
      };
      setMeta('trip_labels_by_bus_date', updated).catch(() => {});
      return updated;
    });
  };

  const effectiveCustomDomain = platformSettings.publicAppUrl || serverCustomDomain;
  const effectivePlatformSettings = useMemo(
    () =>
      platformSettings.publicAppUrl
        ? platformSettings
        : {...platformSettings, publicAppUrl: serverCustomDomain},
    [platformSettings, serverCustomDomain]
  );

  const handleRequestNewBus = useCallback(() => {
    if (!effectivePermissions.canManageBuses) {
      showToast('Tu cuenta no tiene permisos para registrar unidades.', 'err');
      return;
    }
    if (isEmpresaOwner && !empresaQuotaStatus.canAddBus) {
      showToast(
        `Tu plan actual permite hasta ${empresaQuotaStatus.allowedBuses} bus(es). Agrega más unidades o mejora tu plan para registrar nuevos buses.`,
        'err'
      );
      setConfigInitialSection('paquetes');
      setActiveTab('config');
      return;
    }
    setEditingBus(null);
    setBusModalOpen(true);
  }, [
    effectivePermissions.canManageBuses,
    isEmpresaOwner,
    empresaQuotaStatus.canAddBus,
    empresaQuotaStatus.allowedBuses,
    showToast,
  ]);

  const navItems = useMemo(() => {
    const items: Array<{id: ActiveTab; label: string; mobileLabel: string; icon: React.ReactNode}> = [];

    if (isCreator) {
      items.push({
        id: 'empresas',
        label: 'Cobranza',
        mobileLabel: 'Cobranza',
        icon: <Building2 className="h-5 w-5 shrink-0 pointer-events-none" />,
      });
    } else if (isEmpresaOwner) {
      items.push({
        id: 'empresa',
        label: 'Resumen',
        mobileLabel: 'Resumen',
        icon: <Building2 className="h-5 w-5 shrink-0 pointer-events-none" />,
      });
    }

    if (effectivePermissions.canScan) {
      items.push({
        id: 'registro',
        label: isCreator ? 'Registro' : 'Escanear',
        mobileLabel: isCreator ? 'Registro' : 'Escanear',
        icon: <QrCode className="h-5 w-5 shrink-0 pointer-events-none" />,
      });
    }
    if (effectivePermissions.canViewControl) {
      items.push({
        id: 'control',
        label: 'Control',
        mobileLabel: 'Control',
        icon: <ClipboardList className="h-5 w-5 shrink-0 pointer-events-none" />,
      });
    }
    if (effectivePermissions.canExportGarita) {
      items.push({
        id: 'garita',
        label: 'Garita',
        mobileLabel: 'Garita',
        icon: <FileText className="h-5 w-5 shrink-0 pointer-events-none" />,
      });
    }

    if (isIndependentDriver) {
      items.push({
        id: 'plan',
        label: 'Mi Plan',
        mobileLabel: 'Plan',
        icon: <CreditCard className="h-5 w-5 shrink-0 pointer-events-none" />,
      });
    } else if (isCreator || isEmpresaOwner) {
      items.push({
        id: 'config',
        label: 'Ajustes',
        mobileLabel: 'Ajustes',
        icon: <Settings className="h-5 w-5 shrink-0 pointer-events-none" />,
      });
    }
    return items;
  }, [effectivePermissions, isCreator, isEmpresaOwner, isIndependentDriver]);

  const isTabAllowed = useCallback(
    (tab: ActiveTab): boolean => {
      if (tab === 'make') return isCreator;
      return navItems.some((item) => item.id === tab);
    },
    [navItems, isCreator]
  );

  const setAllowedTab = useCallback(
    (tab: ActiveTab) => {
      if (isTabAllowed(tab)) {
        setActiveTab(tab);
      } else if (navItems[0]) {
        setActiveTab(navItems[0].id);
      }
    },
    [isTabAllowed, navItems]
  );

  // Asegurar que activeTab y rutas ?tab= siempre respeten los permisos del rol
  useEffect(() => {
    if (!authInitialized) return;
    if (user && !isCreator && !driverLicenseLoaded) return;
    if (!isTabAllowed(activeTab) && navItems[0]) {
      setActiveTab(navItems[0].id);
    }
  }, [authInitialized, user, isCreator, driverLicenseLoaded, isTabAllowed, activeTab, navItems]);

  const {isInstalled, isStandalone, isNativeApp} = usePWAInstall();

  useEffect(() => {
    return subscribeAppUpdates(setAppUpdateState);
  }, []);

  const handleBlockedExport = useCallback(() => {
    if (isEmpresaOwner || isIndependentDriver) {
      showToast(EXPORT_LOCKED_OWNER_MESSAGE, 'err');
    } else {
      showToast(EXPORT_LOCKED_DRIVER_MESSAGE, 'err');
    }
  }, [isEmpresaOwner, isIndependentDriver, showToast]);

  // Puerta de acceso KRONOS: solo bloquea sin sesión o con suspensión manual
  const isUnauthenticated = authInitialized && !user;
  const isWaitingAuth = !authInitialized;
  const isBlocked =
    isUnauthenticated || isWaitingAuth || needsGoogleRoleSetup || isSuspendedBlocked;

  // Si una cuenta existente de Google ya tenía Empresa o Permiso asignado, omitir selección inicial
  useEffect(() => {
    if (!needsGoogleRoleSetup || !user) return;
    if (isCreator || ownedCompany || myGrant || myDriverLicense) {
      setNeedsGoogleRoleSetup(false);
    }
  }, [needsGoogleRoleSetup, user, isCreator, ownedCompany, myGrant, myDriverLicense]);

  // Tour rápido de 3 pasos en la primera entrada (saltable y persistido por cuenta)
  useEffect(() => {
    if (!user || isBlocked || isCreator || !driverLicenseLoaded) return;
    try {
      const doneKey = `kronos_onboarding_tour_done_${user.uid}`;
      if (localStorage.getItem(doneKey) !== '1') {
        setShowOnboardingTour(true);
      }
    } catch {
      // ignore storage errors
    }
  }, [user, isBlocked, isCreator, driverLicenseLoaded]);

  const handleDismissOnboardingTour = () => {
    setShowOnboardingTour(false);
    if (!user) return;
    try {
      localStorage.setItem(`kronos_onboarding_tour_done_${user.uid}`, '1');
    } catch {
      // ignore
    }
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip kronos-canvas text-zinc-900 pb-28 md:pb-10">
      {/* Top Bar: identidad visual diferenciada por rol (Creador / Empresa / Conductor) */}
      <header
        className={`no-print sticky top-0 z-40 border-b text-white md:backdrop-blur-md pt-safe shadow-md ${
          !isBlocked && effectiveRole === 'chofer'
            ? 'border-amber-500/40 bg-[#14110a]'
            : 'border-zinc-800/90 bg-zinc-950'
        }`}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 sm:gap-4 px-2.5 sm:px-6 py-2.5 min-w-0">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              if (navItems[0]) setActiveTab(navItems[0].id);
            }}
            className="flex items-center gap-2 sm:gap-2.5 font-display text-base sm:text-lg font-extrabold tracking-tight text-white min-w-0 flex-1 md:flex-initial overflow-hidden touch-manipulation"
          >
            <KronosLogoMark className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl border border-zinc-700/80 shadow-sm" />
            <div className="flex items-center gap-1.5 min-w-0 overflow-hidden">
              <span className="tracking-wider shrink-0">KRONOS</span>
              {!isBlocked && (
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider truncate max-w-[125px] sm:max-w-[210px] ${
                    isCreator
                      ? 'bg-zinc-200 text-zinc-950'
                      : isEmpresaOwner
                      ? 'bg-emerald-400 text-zinc-950'
                      : 'bg-amber-400 text-zinc-950'
                  }`}
                >
                  {isCreator ? (
                    'Creador'
                  ) : isEmpresaOwner ? (
                    <>
                      <span className="sm:hidden">Empresa</span>
                      <span className="hidden sm:inline">
                        Empresa · {ownedCompany?.companyName || myDriverLicense?.companyName || activeBus.clientCompany}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="sm:hidden">Conductor</span>
                      <span className="hidden sm:inline">Conductor · {activeBus.plate}</span>
                    </>
                  )}
                </span>
              )}
            </div>
          </a>

          {!isBlocked && (
            <nav className="hidden md:flex items-center gap-4 lg:gap-5 text-sm font-medium text-zinc-400">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors ${
                    activeTab === item.id
                      ? effectiveRole === 'chofer'
                        ? 'border-amber-400 font-bold text-amber-300'
                        : 'border-zinc-100 font-bold text-white'
                      : 'border-transparent hover:text-zinc-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </nav>
          )}

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {!isStandalone && !isNativeApp && (
              <PWAInstallButton
                compactMobile
                alwaysShowInBrowser
                label="Instalar app"
                apkDownloadUrl={apkDownloadUrl}
                sharedAppUrl={sharedAppUrl}
                customPublicUrl={effectiveCustomDomain}
              />
            )}
            {!isBlocked && (
              <>
                <span
                  className={`hidden sm:inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold whitespace-nowrap tabular-nums shrink-0 ${
                    !isOnline
                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                      : isAutoSyncing || manualTransferring || pendingSyncCount > 0
                      ? 'border-sky-500/40 bg-sky-500/15 text-sky-200'
                      : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                  }`}
                  title={
                    !isOnline
                      ? 'Sin conexión a internet: guardando localmente'
                      : pendingSyncCount > 0
                      ? `Sincronizando ${pendingSyncCount} registros pendientes`
                      : 'Conectado y sincronizado en tiempo real'
                  }
                >
                  <span
                    className={`h-2 w-2 rounded-full shrink-0 ${
                      !isOnline
                        ? 'bg-amber-400'
                        : isAutoSyncing || manualTransferring || pendingSyncCount > 0
                        ? 'bg-sky-400'
                        : 'bg-emerald-400'
                    }`}
                  />
                  <span>
                    {!isOnline
                      ? 'Sin conexión'
                      : isAutoSyncing || manualTransferring || pendingSyncCount > 0
                      ? `Sincronizando (${pendingSyncCount} pendientes)`
                      : 'En línea'}
                  </span>
                </span>
                {(isCreator || pendingSyncCount > 0 || !isOnline) && (
                  <button
                    type="button"
                    disabled={manualTransferring}
                    onClick={handleActivateOnlineTransfer}
                    className={`min-h-[44px] inline-flex items-center gap-1.5 rounded-lg px-2.5 sm:px-3.5 py-2 text-xs font-bold transition-all active:scale-[0.98] whitespace-nowrap shrink-0 ${
                      pendingSyncCount > 0
                        ? 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400 shadow-xs'
                        : 'border border-zinc-700 bg-zinc-900 text-zinc-100 hover:bg-zinc-800'
                    }`}
                    title="Sincronizar registros pendientes con la nube"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${manualTransferring ? 'animate-spin' : ''}`} />
                    <span className="hidden sm:inline">
                      {manualTransferring
                        ? 'Sincronizando...'
                        : pendingSyncCount > 0
                        ? `Subir (${pendingSyncCount})`
                        : isCreator
                        ? 'Transferir'
                        : 'En espera'}
                    </span>
                    <span className="sm:hidden">
                      {manualTransferring
                        ? '...'
                        : pendingSyncCount > 0
                        ? `(${pendingSyncCount})`
                        : 'Sync'}
                    </span>
                  </button>
                )}
                {user && (
                  <button
                    type="button"
                    onClick={handleGoogleSignOut}
                    className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 sm:px-3 py-2 text-xs font-bold text-zinc-200 hover:bg-zinc-800 shrink-0"
                    title="Cerrar sesión"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Salir</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </header>

           {/* Main Content Container */}
      <main className="relative z-10 mx-auto w-full max-w-7xl overflow-x-clip px-2.5 py-3 sm:px-6 sm:py-5 space-y-3 sm:space-y-4">
        {appUpdateState.updatingNow && (
          <div className="no-print flex items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/90 px-3.5 py-2 text-xs font-bold text-emerald-200 shadow-sm">
            <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0 text-emerald-400" />
            <span>Actualizando KRONOS a la última versión...</span>
          </div>
        )}

        {appUpdateState.hasPwaUpdate && !appUpdateState.updatingNow && (
          <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-400/60 bg-zinc-950 px-4 py-3 text-sm text-white shadow-md">
            <div className="min-w-0">
              <div className="font-extrabold text-emerald-300">
                Nueva versión de KRONOS lista
              </div>
              <div className="text-sm text-zinc-300">
                Toca para aplicar la actualización sin perder tus datos guardados.
              </div>
            </div>
            <button
              type="button"
              onClick={() => void applyPendingPwaUpdate(appUpdateState.remoteBuildId || undefined, {manual: true})}
              className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-extrabold text-zinc-950 hover:bg-emerald-400 transition-colors shrink-0"
            >
              <RefreshCw className="h-4 w-4 shrink-0" />
              <span>Actualizar ahora</span>
            </button>
          </div>
        )}

        {appUpdateState.hasNativeUpdate && (
          <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-500/45 bg-zinc-950/95 px-4 py-3 text-sm text-white shadow-md">
            <div className="min-w-0">
              <div className="font-extrabold text-emerald-300">
                Nueva actualización KRONOS disponible
              </div>
              <div className="text-sm text-zinc-300 truncate">
                Descarga la última versión para mantener el único ícono y tus funciones al día.
              </div>
            </div>
            <a
              href={resolveDirectApkUrl(apkDownloadUrl || appUpdateState.apkDownloadUrl)}
              download="KRONOS-Android.apk"
              className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-extrabold text-zinc-950 hover:bg-emerald-400 transition-colors shrink-0"
            >
              <RefreshCw className="h-4 w-4 shrink-0" />
              <span>Actualizar App</span>
            </a>
          </div>
        )}
        {!isOnline && (
          <div className="no-print flex items-center justify-between gap-2 rounded-xl border border-amber-500 bg-amber-400 px-4 py-2.5 text-sm font-bold text-slate-950 shadow-sm">
            <div className="flex items-center gap-2 min-w-0">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>Sin señal de internet — Guardando registros en tu celular; subirán solos al volver la señal.</span>
            </div>
          </div>
        )}
        {isBlocked ? (
          isWaitingAuth ? (
            <div className="mx-auto max-w-md rounded-2xl border border-zinc-800/90 bg-zinc-950 p-7 text-center text-white shadow-2xl space-y-4 mt-8">
              <KronosLogoMark className="mx-auto h-20 w-20 rounded-2xl border border-zinc-700 shadow-lg" />
              <div className="flex items-center justify-center gap-2 text-sm font-bold text-zinc-200">
                <RefreshCw className="h-4 w-4 animate-spin" />
                <span>Verificando acceso autorizado KRONOS...</span>
              </div>
              <p className="text-sm text-zinc-300">
                Cargando cabina de control y datos sincronizados.
              </p>
            </div>
          ) : isUnauthenticated ? (
            <AuthGateScreen
              initialInviteCode={initialInviteCode}
              initialAccountType={authAccountType}
              isOnline={isOnline}
              isStandalone={isStandalone}
              isNativeApp={isNativeApp}
              isInAppBrowser={isInAppBrowser}
              signingInGate={signingInGate}
              authGateError={authGateError}
              apkDownloadUrl={apkDownloadUrl}
              sharedAppUrl={sharedAppUrl}
              effectiveCustomDomain={effectiveCustomDomain}
              onClearError={() => setAuthGateError(null)}
              onGoogleLogin={handleGoogleSignIn}
              onEmailAuthSubmit={handleEmailAuthSubmit}
            />
          ) : needsGoogleRoleSetup ? (
            <NewAccountRoleModal
              defaultName={user?.displayName || ''}
              submitting={savingGoogleRoleSetup}
              onComplete={handleCompleteNewGoogleSetup}
              onBackToLogin={handleGoogleSignOut}
            />
          ) : isSuspendedBlocked ? (
            <Suspense
              fallback={
                <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm font-semibold text-slate-600">
                  Verificando acceso...
                </div>
              }
            >
              <DriverPlanTab
                user={user}
                license={myDriverLicense}
                licenseStatus={driverLicenseStatus}
                platformSettings={effectivePlatformSettings}
                pricingPackages={pricingPackages}
                myPayments={myPayments}
                buses={visibleBuses}
                activeBus={activeBus}
                pendingSyncCount={pendingSyncCount}
                isOnline={isOnline}
                isExpiredGate
                isCompanyAssignedDriver={isCompanyAssignedDriver}
                accountType={isEmpresaOwner ? 'empresa' : 'conductor'}
                empresaId={ownedCompany?.id || assignedCompany?.id}
                companyName={ownedCompany?.companyName || assignedCompany?.companyName}
                refreshing={refreshingLicense}
                requestingRenewal={requestingRenewal}
                onSelectBus={handleSelectBus}
                onOpenNewBus={() => {}}
                onOpenEditBus={() => {}}
                onSyncNow={handleActivateOnlineTransfer}
                onRefreshStatus={handleRefreshDriverLicense}
                onRequestPlanRenewal={handleRequestPlanRenewal}
                onNotify={showToast}
                onSignOut={handleGoogleSignOut}
              />
            </Suspense>
          ) : null
        ) : (
          <>
            {/* Barra / Panel Diferenciado por Rol: Creador vs Empresa vs Conductor */}
            {!isCreator && !isEmpresaOwner ? (
              <div className="no-print rounded-2xl border border-amber-500/35 bg-zinc-950/92 px-3.5 py-2.5 text-xs text-zinc-100 shadow-sm backdrop-blur-md flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between overflow-hidden min-w-0">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="font-mono text-xs font-extrabold text-amber-300 shrink-0">
                    {activeBus.plate}
                  </span>
                  <span className="text-zinc-500" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-semibold text-zinc-200 truncate max-w-[170px] sm:max-w-xs">
                    {activeBus.clientCompany}
                  </span>
                  {!isCompanyAssignedDriver && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingBus(activeBus);
                        setBusModalOpen(true);
                      }}
                      className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:bg-zinc-800 shrink-0"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Editar Bus</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0 text-xs">
                  {isCompanyAssignedDriver ? (
                    <span className="text-xs font-semibold text-zinc-300">
                      Flota: {assignedCompany?.companyName || activeBus.clientCompany}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAllowedTab('plan')}
                      className={`min-h-[44px] rounded-lg px-3 py-1.5 font-extrabold tabular-nums transition-colors ${
                        effectiveBillingState.state === 'EXPORT_LOCKED'
                          ? 'bg-rose-500 text-white hover:bg-rose-400'
                          : effectiveBillingState.state === 'WARNING' ||
                            effectiveBillingState.state === 'GRACE'
                          ? 'bg-amber-400 text-zinc-950 hover:bg-amber-300'
                          : 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                      }`}
                    >
                      {effectiveBillingState.state === 'EXPORT_LOCKED'
                        ? 'Exportación pausada · Renovar'
                        : effectiveBillingState.state === 'GRACE'
                        ? `En gracia · Corte ${formatLimaCutoffDayLabel(effectiveBillingState.cutoffDateYmd)} · Renovar`
                        : effectiveBillingState.state === 'WARNING'
                        ? `Vence el ${formatLimaCutoffDayLabel(effectiveBillingState.cutoffDateYmd)} · Mi Plan`
                        : effectiveBillingState.inTrial
                        ? `Prueba: ${driverLicenseStatus.daysRemaining}d · Mi Plan`
                        : `Plan: ${driverLicenseStatus.daysRemaining}d · Al día`}
                    </button>
                  )}
                </div>
              </div>
            ) : isEmpresaOwner ? (
              <div className="no-print rounded-2xl border border-emerald-500/35 bg-zinc-950/92 px-3.5 py-2.5 text-xs text-zinc-100 shadow-sm backdrop-blur-md flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between overflow-hidden min-w-0">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-400 px-2 py-0.5 text-[10px] font-extrabold uppercase text-zinc-950 shrink-0">
                    <Building2 className="h-3 w-3" />
                    <span>Empresa</span>
                  </span>
                  <span className="font-bold text-white truncate max-w-[180px] sm:max-w-xs">
                    {ownedCompany?.companyName || myDriverLicense?.companyName || activeBus.clientCompany}
                  </span>
                  <span className="font-mono rounded bg-zinc-800 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                    {activeBus.plate}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingBus(activeBus);
                      setBusModalOpen(true);
                    }}
                    className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:bg-zinc-800 shrink-0"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>Editar Bus</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setConfigInitialSection('paquetes');
                      setActiveTab('config');
                    }}
                    className={`min-h-[44px] rounded-lg px-3 py-1.5 font-extrabold tabular-nums transition-colors ${
                      effectiveBillingState.state === 'EXPORT_LOCKED'
                        ? 'bg-rose-500 text-white hover:bg-rose-400'
                        : effectiveBillingState.state === 'WARNING' ||
                          effectiveBillingState.state === 'GRACE'
                        ? 'bg-amber-400 text-zinc-950 hover:bg-amber-300'
                        : 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                    }`}
                  >
                    {effectiveBillingState.state === 'EXPORT_LOCKED'
                      ? `Exportación pausada · Renovar`
                      : effectiveBillingState.state === 'GRACE'
                      ? `En gracia · Corte ${formatLimaCutoffDayLabel(effectiveBillingState.cutoffDateYmd)} · Renovar`
                      : effectiveBillingState.state === 'WARNING'
                      ? `Vence el ${formatLimaCutoffDayLabel(effectiveBillingState.cutoffDateYmd)} · ${empresaQuotaStatus.activeBuses}/${empresaQuotaStatus.allowedBuses} buses`
                      : effectiveBillingState.inTrial
                      ? `Prueba: ${driverLicenseStatus.daysRemaining}d · ${empresaQuotaStatus.activeBuses}/${empresaQuotaStatus.allowedBuses} buses`
                      : `Plan: ${driverLicenseStatus.daysRemaining}d · S/ ${empresaBillingSummary.totalMonthlyPen.toFixed(2)}/mes`}
                  </button>
                </div>
              </div>
            ) : (
              <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-white/85 px-3 py-2 text-[11px] text-slate-700 shadow-2xs backdrop-blur-xs overflow-hidden">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                  <button
                    type="button"
                    onClick={() => setActiveTab('config')}
                    className="inline-flex items-center gap-1.5 font-semibold text-zinc-700 hover:text-zinc-950 transition-colors min-w-0"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span className="truncate max-w-[190px] sm:max-w-xs">
                      Nube KRONOS · {activeBus.plate}
                    </span>
                  </button>

                  <span className="text-zinc-400" aria-hidden="true">
                    ·
                  </span>

                                  <button
                    type="button"
                    onClick={async () => {
                      const nextVal = !sheetConfig.autoSyncOnScan;
                      await handleSheetConfigUpdate({...sheetConfig, autoSyncOnScan: nextVal});
                      showToast(
                        nextVal
                          ? 'Transferencia en línea ACTIVADA automáticamente.'
                          : 'Modo Solo Offline activado: registros en espera local hasta que reactives la transferencia.',
                        'info'
                      );
                    }}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-bold transition-colors shrink-0 ${
                      !isOnline
                        ? 'bg-amber-200/80 text-amber-950'
                        : sheetConfig.autoSyncOnScan
                        ? 'bg-white/90 text-zinc-800 border border-zinc-300/80 hover:bg-white'
                        : 'bg-zinc-300/80 text-zinc-800 hover:bg-zinc-300'
                    }`}
                    title="Toca para activar o pausar la transferencia automática en línea"
                  >
                    <Cloud className="h-3 w-3 shrink-0" />
                    <span>
                      {!isOnline
                        ? 'Offline'
                        : sheetConfig.autoSyncOnScan
                        ? 'Sync: Auto'
                        : 'Solo Local'}
                    </span>
                  </button>

                  {apisperuOk === false && (
                    <>
                      <span className="text-zinc-400" aria-hidden="true">
                        ·
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('config')}
                        className="inline-flex items-center gap-1 font-semibold text-amber-800 hover:text-amber-950 shrink-0"
                      >
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                        <span>Configurar ApisPeru</span>
                      </button>
                    </>
                  )}
                </div>

                {user && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('config')}
                    className="hidden sm:inline-flex items-center gap-1 font-semibold text-zinc-600 hover:text-zinc-950 shrink-0"
                  >
                    <span>Creador (Control Total)</span>
                  </button>
                )}
              </div>
            )}

            {(isEmpresaOwner || isIndependentDriver) &&
              (() => {
                const activatedAtMs =
                  ownedCompany?.lastActivatedAtMs || myDriverLicense?.lastActivatedAtMs || 0;
                const recentlyActivated =
                  activatedAtMs > 0 &&
                  Date.now() - activatedAtMs < 72 * 3600000 &&
                  effectiveBillingState.state === 'ACTIVE' &&
                  !effectiveBillingState.inTrial;

                const billingBannerKey = `${effectiveBillingState.state}_${effectiveBillingState.cutoffDateYmd}`;
                const showWarningOrGrace =
                  (effectiveBillingState.state === 'WARNING' ||
                    effectiveBillingState.state === 'GRACE') &&
                  dismissedBillingBannerKey !== billingBannerKey;
                const cutoffDay = formatLimaCutoffDayLabel(effectiveBillingState.cutoffDateYmd);
                const cutoffFull = formatLimaCutoffDateFull(effectiveBillingState.cutoffDateYmd);
                const openBillingScreen = () => {
                  if (isEmpresaOwner) {
                    setConfigInitialSection('paquetes');
                    setActiveTab('config');
                  } else {
                    setAllowedTab('plan');
                  }
                };

                return (
                  <>
                    {recentlyActivated && (
                      <div className="no-print rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs sm:text-sm text-emerald-950 flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <Sparkles className="h-4 w-4 text-emerald-600 shrink-0" />
                          <span>
                            <strong>¡Tu plan fue activado!</strong> Vigente hasta el{' '}
                            <strong className="tabular-nums">{cutoffFull}</strong> (23:59 Lima).
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={openBillingScreen}
                          className="min-h-[44px] rounded-xl bg-emerald-600 px-3.5 py-2 text-xs sm:text-sm font-bold text-white hover:bg-emerald-700 shrink-0"
                        >
                          Ver mi plan
                        </button>
                      </div>
                    )}

                    {showWarningOrGrace && (
                      <div className="no-print rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs sm:text-sm text-amber-950 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                          <span>
                            {effectiveBillingState.state === 'GRACE'
                              ? `Tu plan venció el ${cutoffDay} (en gracia). Renueva por Yape/Transferencia.`
                              : `Tu plan vence el ${cutoffDay}. Renueva por Yape/Transferencia.`}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={openBillingScreen}
                            className="min-h-[44px] rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700"
                          >
                            Ver cómo pagar
                          </button>
                          <button
                            type="button"
                            aria-label="Cerrar aviso de vencimiento"
                            onClick={() => setDismissedBillingBannerKey(billingBannerKey)}
                            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-amber-800 hover:bg-amber-200/70"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    )}

                    {effectiveBillingState.state === 'EXPORT_LOCKED' && (
                      <div className="no-print rounded-2xl border-2 border-rose-400 bg-rose-50 px-4 py-3 text-xs sm:text-sm text-rose-950 flex flex-wrap items-center justify-between gap-2.5 shadow-sm">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
                          <div>
                            <div className="font-extrabold">
                              Exportación PDF y Excel pausada (corte el {cutoffDay})
                            </div>
                            <p className="text-rose-900">
                              Tu escáner y sincronización siguen funcionando con normalidad. Renueva por Yape o Transferencia para volver a descargar manifiestos y reportes.
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={openBillingScreen}
                          className="min-h-[44px] rounded-xl bg-rose-600 px-3.5 py-2 text-xs sm:text-sm font-extrabold text-white hover:bg-rose-700 shrink-0"
                        >
                          Renovar ahora
                        </button>
                      </div>
                    )}

                    {isEmpresaOwner && empresaQuotaStatus.exceedsPostTrialLimit && (
                      <div className="no-print rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs sm:text-sm text-rose-950 flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                          <span>
                            <strong>Límite de buses superado tras la prueba:</strong> tienes{' '}
                            {empresaQuotaStatus.activeBuses} buses registrados y tu plan actual
                            cubre {empresaQuotaStatus.allowedBuses}. Tus datos están intactos, pero
                            necesitas agregar unidades para registrar más.
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setConfigInitialSection('paquetes');
                            setActiveTab('config');
                          }}
                          className="min-h-[44px] rounded-xl bg-rose-600 px-3.5 py-2 text-xs sm:text-sm font-bold text-white hover:bg-rose-700 shrink-0"
                        >
                          Agregar unidades
                        </button>
                      </div>
                    )}
                  </>
                );
              })()}

            {isInAppBrowser && (
              <div className="no-print rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs sm:text-sm leading-relaxed text-amber-950">
                <strong>Abriste el link dentro de WhatsApp o Messenger:</strong> para que cargue rápido,
                funcione en la nube e instales la app en tu celular, toca el menú <strong>⋮</strong> o{' '}
                <strong>Compartir</strong> arriba/abajo y elige <strong>Abrir en Chrome / Safari</strong>.
              </div>
            )}

            {loadingLocal ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm font-medium text-slate-600">
                Cargando datos guardados en el dispositivo...
              </div>
            ) : (
              <>
                <Suspense
                  fallback={
                    <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm font-semibold text-slate-600">
                      Cargando pantalla...
                    </div>
                  }
                >
                  {activeTab === 'registro' && effectivePermissions.canScan && (
                    <RegisterTab
                      role={effectiveRole}
                      canManageBuses={effectivePermissions.canManageBuses}
                      canEditActiveBus={canEditBus(activeBus)}
                      canQuickAdjustStatus={Boolean(user)}
                      isSingleBusScoped={isSingleBusScoped}
                      busSelectionLocked={Boolean(
                        isSingleBusScoped &&
                          (isAuthenticatedDriver || unlockedPinLevel === 'chofer' || visibleBuses.length <= 1)
                      )}
                      buses={visibleBuses}
                      activeBus={activeBus}
                      sheetConfig={sheetConfig}
                      activeTripNumber={activeTripNumber}
                      availableTrips={availableTrips}
                      tripLabels={activeTripLabels}
                      onSelectTrip={setActiveTripNumber}
                      onCreateTrip={handleCreateTrip}
                      onUpdateTripLabel={handleUpdateTripLabel}
                      onSelectBus={handleSelectBus}
                      onOpenNewBus={handleRequestNewBus}
                      onOpenEditBus={(bus) => {
                        setEditingBus(bus);
                        setBusModalOpen(true);
                      }}
                      roster={roster}
                      todayRecords={visibleRecords}
                      todayStr={todayStr}
                      isOnline={isOnline}
                      onRecordAdded={handleRecordAdded}
                      onQuickChangeStatus={handleQuickChangeStatus}
                      onUpdateRecord={handleUpdateRecord}
                      onDeleteRecord={handleDeleteRecord}
                      onRequestConfirm={setPendingConfirm}
                      onNotify={showToast}
                      onOpenGarita={() =>
                        setAllowedTab(
                          effectivePermissions.canExportGarita
                            ? 'garita'
                            : effectivePermissions.canViewControl
                            ? 'control'
                            : 'registro'
                        )
                      }
                      onOpenPrivacyPolicy={() => setLegalModalTab('privacidad')}
                      pendingSyncCount={pendingSyncCount}
                      syncedCount={Math.max(0, visibleRecords.length - pendingSyncCount)}
                      isSyncing={isAutoSyncing || manualTransferring}
                      onSyncNow={handleActivateOnlineTransfer}
                    />
                  )}

                  {activeTab === 'control' && effectivePermissions.canViewControl && (
                    <ControlTab
                      role={effectiveRole}
                      isAuthenticatedDriver={isAuthenticatedDriver}
                      canEditRoster={effectivePermissions.canEditRoster}
                      canEditRecords={canEditRecordsInApp}
                      isSingleBusScoped={isSingleBusScoped}
                      unlockedPinLevel={unlockedPinLevel}
                      onPinUnlockChange={(lvl) => {
                        setUnlockedPinLevel(lvl);
                        if (lvl === 'admin') {
                          showToast('Acceso Total desbloqueado (Creador)', 'ok');
                        } else if (lvl === 'chofer') {
                          showToast(`Vista Solo Lectura activa para bus ${activeBus.plate}`, 'ok');
                        } else {
                          showToast('Clave bloqueada', 'info');
                        }
                      }}
                      buses={visibleBuses}
                      activeBus={activeBus}
                      records={visibleRecords}
                      roster={roster}
                      todayStr={todayStr}
                      activeTripNumber={activeTripNumber}
                      tripLabels={activeTripLabels}
                      onAddManualRecord={handleRecordAdded}
                      onUpdateRecord={handleUpdateRecord}
                      onDeleteRecord={handleDeleteRecord}
                      onQuickChangeStatus={handleQuickChangeStatus}
                      onSaveRosterMember={handleSaveRosterMember}
                      onDeleteRosterMember={handleDeleteRosterMember}
                      onRequestConfirm={setPendingConfirm}
                      exportLocked={exportLocked}
                      onBlockedExport={handleBlockedExport}
                    />
                  )}

                  {activeTab === 'garita' && effectivePermissions.canExportGarita && (
                    <GaritaTab
                      records={visibleRecords}
                      activeBus={activeBus}
                      todayStr={todayStr}
                      isOnline={isOnline}
                      currentUserKey={(user?.email || user?.uid || 'local').toLowerCase()}
                      canEditBusDetails={canEditBus(activeBus)}
                      isDriverSimple={isAuthenticatedDriver}
                      exportLocked={exportLocked}
                      onBlockedExport={handleBlockedExport}
                      garitaPhone={sheetConfig.whatsappGaritaPhone || ''}
                      ownerPhone={
                        sheetConfig.whatsappOwnerPhone || sheetConfig.whatsappAdminPhone || ''
                      }
                      signatures={garitaSignatures}
                      activeTripNumber={activeTripNumber}
                      availableTrips={availableTrips}
                      tripLabels={activeTripLabels}
                      onSelectTrip={setActiveTripNumber}
                      makeConfigured={isCreator && Boolean(makeStatus?.configured)}
                      onUpdateGaritaPhone={(phone) =>
                        handleSheetConfigUpdate({
                          ...sheetConfig,
                          whatsappGaritaPhone: phone,
                        })
                      }
                      onUpdateBusDetails={async (patch, options) => {
                        const updatedBus: BusUnit = {
                          ...activeBus,
                          ...patch,
                        };
                        await persistBusUpdate(updatedBus, false);
                        if (!options?.silent) {
                          showToast('Datos de Garita guardados en el bus.', 'ok');
                        }
                      }}
                      onSaveSignature={handleSaveSignature}
                      onSaveReturnReceipt={handleSaveReturnReceipt}
                      onSendGaritaToMake={handleSendGaritaToMake}
                      onNotify={showToast}
                      archiveSignatures={visibleGaritaSignatures}
                      buses={visibleBuses}
                    />
                  )}

                  {activeTab === 'plan' && isIndependentDriver && (
                    <DriverPlanTab
                      user={user}
                      license={myDriverLicense}
                      licenseStatus={driverLicenseStatus}
                      platformSettings={effectivePlatformSettings}
                      pricingPackages={pricingPackages}
                      myPayments={myPayments}
                      buses={visibleBuses}
                      activeBus={activeBus}
                      pendingSyncCount={pendingSyncCount}
                      isOnline={isOnline}
                      isCompanyAssignedDriver={isCompanyAssignedDriver}
                      accountType="conductor"
                      canCreateBus={canCreateBus}
                      isSingleBusScoped={isSingleBusScoped}
                      billingSummary={driverBillingSummary}
                      syncing={manualTransferring}
                      refreshing={refreshingLicense}
                      requestingRenewal={requestingRenewal}
                      onSelectBus={handleSelectBus}
                      onOpenNewBus={handleRequestNewBus}
                      onOpenEditBus={(bus) => {
                        setEditingBus(bus);
                        setBusModalOpen(true);
                      }}
                      onSyncNow={handleActivateOnlineTransfer}
                      onRefreshStatus={handleRefreshDriverLicense}
                      onRequestPlanRenewal={handleRequestPlanRenewal}
                      onNotify={showToast}
                      onSignOut={handleGoogleSignOut}
                    />
                  )}

                  {activeTab === 'empresa' && isEmpresaOwner && user && (
                    <EmpresaDashboardTab
                      user={user}
                      company={ownedCompany}
                      driverLicense={myDriverLicense}
                      licenseStatus={driverLicenseStatus}
                      platformSettings={effectivePlatformSettings}
                      buses={visibleBuses}
                      activeBus={activeBus}
                      records={visibleRecords}
                      signatures={visibleGaritaSignatures}
                      driverInvites={driverInvites}
                      accessGrants={accessGrants}
                      myPayments={myPayments}
                      quotaStatus={empresaQuotaStatus}
                      todayStr={todayStr}
                      isOnline={isOnline}
                      sharedAppUrl={sharedAppUrl}
                      requestingRenewal={requestingRenewal}
                      pricingPackages={pricingPackages}
                      onOpenPackagesSettings={() => {
                        setConfigInitialSection('paquetes');
                        setActiveTab('config');
                      }}
                      onSelectBus={handleSelectBus}
                      onUpdateBusLocal={async (bus) => {
                        await persistBusUpdate(bus, false);
                      }}
                      onOpenNewBus={handleRequestNewBus}
                      onOpenEditBus={(bus) => {
                        setEditingBus(bus);
                        setBusModalOpen(true);
                      }}
                      onRequestPlanRenewal={handleRequestPlanRenewal}
                      onNotify={showToast}
                    />
                  )}

                  {activeTab === 'empresas' && isCreator && user && (
                    <CreatorCompaniesTab
                      creatorEmail={(user.email || OWNER_ADMIN_EMAIL).toLowerCase()}
                      platformSettings={effectivePlatformSettings}
                      driverLicenses={driverLicenses}
                      companies={companies}
                      payments={allPayments}
                      auditLogs={auditLogs}
                      pricingPackages={pricingPackages}
                      buses={buses}
                      records={records}
                      garitaSignatures={allGaritaSignatures}
                      driverInvites={driverInvites}
                      accessGrants={accessGrants}
                      todayStr={todayStr}
                      isOnline={isOnline}
                      sharedAppUrl={sharedAppUrl}
                      onOpenTab={(tab) => setAllowedTab(tab)}
                      onRequestConfirm={setPendingConfirm}
                      onNotify={showToast}
                    />
                  )}

                  {activeTab === 'make' && isCreator && (
                    <MakeBotsTab
                      buses={visibleBuses}
                      todayStr={todayStr}
                      isOnline={isOnline}
                      makeStatus={makeStatus}
                      onSaveMakeConfig={handleSaveMakeConfig}
                      onDispatchMake={dispatchToMake}
                    />
                  )}

                  {activeTab === 'config' && (isCreator || isEmpresaOwner) && (
                    <ConfigGuideTab
                      role={effectiveRole}
                      canSwitchRole={isCreator}
                      onChangeRole={handleRoleChange}
                      user={user}
                      isAdmin={isAdmin}
                      isCreator={isCreator}
                      isEmpresaOwner={isEmpresaOwner}
                      isCreatorOrOwner={isCreatorOrOwner}
                      adminEmail={(user?.email || OWNER_ADMIN_EMAIL).toLowerCase()}
                      ownerDesignation={null}
                      onSaveOwnerDesignation={async () => {}}
                      onClearOwnerDesignation={async () => {}}
                      canManageBuses={effectivePermissions.canManageBuses}
                      canCreateBus={canCreateBus}
                      canEditBus={canEditBus}
                      isSingleBusScoped={isSingleBusScoped}
                      unlockedPinLevel={unlockedPinLevel}
                      onPinUnlockChange={setUnlockedPinLevel}
                      accessGrants={accessGrants}
                      driverInvites={driverInvites}
                      myGrant={myGrant}
                      onSaveGrant={handleSaveAccessGrant}
                      onDeleteGrant={handleDeleteAccessGrant}
                      onCreateDriverInvite={handleCreateDriverInviteConfig}
                      onDeleteDriverInvite={handleDeleteDriverInviteConfig}
                      isOnline={isOnline}
                      onGoogleSignIn={handleGoogleSignIn}
                      onGoogleSignOut={handleGoogleSignOut}
                      buses={visibleBuses}
                      activeBus={activeBus}
                      onSelectBus={handleSelectBus}
                      onOpenNewBus={handleRequestNewBus}
                      onOpenEditBus={(bus) => {
                        setEditingBus(bus);
                        setBusModalOpen(true);
                      }}
                      onDeleteBus={handleDeleteBus}
                      sheetConfig={sheetConfig}
                      onUpdateSheetConfig={handleSheetConfigUpdate}
                      onActivateOnlineTransfer={handleActivateOnlineTransfer}
                      onExportOfflineBackup={handleExportOfflineBackup}
                      onImportOfflineBackup={handleImportOfflineBackup}
                      sharedAppUrl={sharedAppUrl}
                      cachedDniCount={cachedDniCount}
                      pendingSyncCount={pendingSyncCount}
                      totalRecordsCount={visibleRecords.length}
                      companies={isCreator ? companies : ownedCompany ? [ownedCompany] : []}
                      activeCompany={ownedCompany}
                      driverLicenses={isCreator ? driverLicenses : []}
                      myDriverLicense={myDriverLicense}
                      myPayments={myPayments}
                      quotaStatus={empresaQuotaStatus}
                      pricingPackages={pricingPackages}
                      initialSection={configInitialSection}
                      licenseStatus={isEmpresaOwner ? activeLicenseStatus : driverLicenseStatus}
                      platformSettings={effectivePlatformSettings}
                      makeStatus={makeStatus}
                      requestingRenewal={requestingRenewal}
                      onRequestPlanRenewal={handleRequestPlanRenewal}
                      onOpenMakeTab={() => setAllowedTab('make')}
                      onOpenCreatorTab={() => setAllowedTab('empresas')}
                      onSaveMakeConfig={handleSaveMakeConfig}
                      onDispatchAutomation={dispatchToMake}
                      onRequestConfirm={setPendingConfirm}
                      onNotify={showToast}
                    />
                  )}
                </Suspense>
              </>
            )}
          </>
        )}

        {/* Pie legal discreto (Política de Privacidad Ley N° 29733 y Términos) */}
        <footer className="no-print pt-3 pb-2 text-center text-xs text-zinc-300 flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
          <span>KRONOS Control de Flotas · v{CURRENT_APP_VERSION}</span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => setLegalModalTab('privacidad')}
            className="min-h-[44px] px-2 font-semibold text-zinc-200 hover:text-white underline underline-offset-2"
          >
            Política de Privacidad (Ley N° 29733)
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => setLegalModalTab('terminos')}
            className="min-h-[44px] px-2 font-semibold text-zinc-200 hover:text-white underline underline-offset-2"
          >
            Términos y Condiciones
          </button>
        </footer>
      </main>

      {/* Mobile Bottom Tab Bar (Thumb-Zone Ergonomics) */}
      {!isBlocked && (
        <nav
          aria-label="Navegación principal móvil"
          className="no-print md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-zinc-800/90 bg-zinc-950 text-zinc-400 md:backdrop-blur-md pb-safe"
        >
          <div
            className="grid items-center h-16 px-1"
            style={{gridTemplateColumns: `repeat(${navItems.length}, minmax(0, 1fr))`}}
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative flex flex-col items-center justify-center min-h-[44px] min-w-0 py-1 px-0.5 transition-colors touch-manipulation cursor-pointer select-none ${
                    active ? 'text-white font-extrabold' : 'text-zinc-500 hover:text-zinc-200'
                  }`}
                >
                   {active && (
                    <span className="pointer-events-none absolute top-0 h-0.5 w-8 rounded-full bg-zinc-100" />
                  )}
                  {item.icon}
                  <span className="pointer-events-none mt-0.5 truncate max-w-full px-0.5 text-[10px] tracking-tight">
                    {item.mobileLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Bot de Soporte Técnico KRONOS (solo Creador) */}
      {isCreator && (
        <SupportBotDrawer
          role={effectiveRole}
          isCreator={isCreator}
          companyName={activeBus.clientCompany}
          isOnline={isOnline}
          isInstalled={isInstalled}
        />
      )}

      {/* Toast de feedback */}
      {toast && (
        <div
          className={`no-print fixed top-16 left-3 right-3 sm:left-auto sm:right-4 z-50 mx-auto sm:mx-0 max-w-sm rounded-xl px-4 py-3 text-xs font-semibold shadow-xl pointer-events-none ${
            toast.tone === 'ok'
              ? 'bg-emerald-600 text-white'
              : toast.tone === 'err'
              ? 'bg-red-600 text-white'
              : 'bg-slate-900 text-white'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Modal para Agregar / Editar Bus */}
      {busModalOpen && (
        <BusModal
          open={busModalOpen}
          editingBus={editingBus}
          isDriverSimple={isAuthenticatedDriver}
          defaultDriverName={user?.displayName || activeBus.driverName || ''}
          canDelete={Boolean(
            effectivePermissions.canManageBuses &&
              editingBus &&
              (isCreator ? buses.length > 1 : visibleBuses.length > 1)
          )}
          onDelete={handleDeleteBus}
          currentUserEmail={user?.email || ''}
          defaultCompanyName={ownedCompany?.companyName || myDriverLicense?.companyName || ''}
          defaultCompanyRuc={ownedCompany?.ruc || myDriverLicense?.ruc || ''}
          quotaNotice={
            isEmpresaOwner && !editingBus
              ? visibleBuses.length >= empresaBillingSummary.includedBuses
                ? `Tu paquete ${empresaBillingSummary.packageName} incluye ${empresaBillingSummary.includedBuses} bus(es). Al agregar una nueva unidad se aplicará +S/ ${empresaBillingSummary.extraBusFeePen.toFixed(2)}/mes por bus adicional (total proyectado: S/ ${(empresaBillingSummary.totalMonthlyPen + empresaBillingSummary.extraBusFeePen).toFixed(2)}/mes).`
                : `Cupo incluido en ${empresaBillingSummary.packageName}: ${visibleBuses.length} de ${empresaBillingSummary.includedBuses} bus(es) ocupados (sin cargo adicional).`
              : undefined
          }
          onClose={() => {
            setBusModalOpen(false);
            setEditingBus(null);
          }}
          onSave={handleSaveBusModal}
        />
      )}

      {/* Modal de Confirmación para operaciones destructivas */}
      <ConfirmationModal
        confirmation={pendingConfirm}
        onClose={() => setPendingConfirm(null)}
      />

      {/* Tour rápido de 3 pasos en el primer ingreso (saltable) */}
      {showOnboardingTour && !isBlocked && !isCreator && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Guía rápida de KRONOS"
          className="no-print fixed inset-0 z-[80] flex items-center justify-center bg-zinc-950/80 p-4 backdrop-blur-sm"
        >
          <Suspense fallback={null}>
            <KronosTourSimulator
              onboardingMode
              isCreator={false}
              adminEmail={OWNER_ADMIN_EMAIL}
              userRoleKind={isEmpresaOwner ? 'empresa' : 'chofer'}
              onFinishTour={handleDismissOnboardingTour}
            />
          </Suspense>
        </div>
      )}

      {/* Modal de Política de Privacidad y Términos y Condiciones */}
      <LegalModal
        tab={legalModalTab}
        onChangeTab={setLegalModalTab}
        onClose={() => setLegalModalTab(null)}
      />
    </div>
  );
}

