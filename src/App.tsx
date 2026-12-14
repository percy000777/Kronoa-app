import React, {Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  AlertTriangle,
  Building2,
  ClipboardList,
  Cloud,
  Edit3,
  FileText,
  LogOut,
  QrCode,
  RefreshCw,
  Settings,
  ShieldAlert,
  WifiOff,
  X,
} from 'lucide-react';
import {
  formatLimaCutoffDateFull,
  formatLimaCutoffDayLabel,
  getBillingState,
  getLimaYmd,
  type BillingCompanyInput,
} from './services/billingState';
import {AuthGateScreen} from './components/AuthGateScreen';
import {BusModal} from './components/BusModal';
import {ConfirmationModal} from './components/ConfirmationModal';
import {KronosLogoMark} from './components/KronosLogoMark';
import {LegalModal, type LegalTab} from './components/LegalModal';
import {PWAInstallButton} from './components/PWAInstallButton';
import {ProviderContactCard} from './components/ProviderContactCard';
import {BottomBar, Toast} from './components/ui';
import {useOnlineStatus} from './hooks/useOnlineStatus';
import {usePWAInstall} from './hooks/usePWAInstall';
import {
  CURRENT_APP_VERSION,
  applyPendingPwaUpdate,
  getAppUpdateState,
  subscribeAppUpdates,
  type AppUpdateState,
} from './services/appUpdater';
import {
  archiveBusAccount,
  claimCreatorSetup,
  completeForcedPasswordChange,
  fetchBackendHealth,
  permanentlyDeleteBusAccount,
  restoreBusAccount,
  syncDailyRecordsViaBackend,
} from './services/accountsApi';
import {
  fetchMyApisPeruQuota,
  postDeviceSyncHeartbeat,
  resolveDniZeroToken,
  saveDniEverywhere,
} from './services/dniResolver';
import {
  acceptCompanyLegalTerms,
  buildRecordAllowedEmails,
  deleteDailyRecordFromFirestore,
  diagnoseDailyRecordSyncPermission,
  fetchServerBusById,
  logAuditAction,
  pushDailyRecordToFirestore,
  pushGaritaSignaturesToFirestore,
  recordBusAuditEvent,
  sanitizeId,
  subscribeAllAccessGrants,
  subscribeAllPayments,
  subscribeAuditLogs,
  subscribeCompanies,
  subscribeDailyRecords,
  subscribeGaritaSignatures,
  subscribeMonthlyUsageForMonth,
  subscribeMyAccessGrant,
  subscribeMyPayments,
  subscribePlatformSettings,
  subscribeSharedBuses,
  syncAllBusesToFirestore,
  syncBusToFirestore,
  testFirestoreConnection,
  type DailyRecordPermissionDiagnostic,
} from './services/firebaseDb';
import {
  initAuth,
  logout,
  readCurrentUserClaims,
  updateCurrentUserPassword,
} from './services/googleAuth';
import {
  DEFAULT_SHEET_CONFIG,
  DEFAULT_TRIP_CONFIG,
  bulkPutDailyRecordsLocal,
  clearSensitiveDataOnLogout,
  clearTenantDataLocal,
  createDefaultBusUnit,
  deleteBusDataLocal,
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
import {exportHistoryToExcel, getDeviceHhMm} from './services/pdfExport';
import {isEmbeddedInAppBrowser, setRemoteApiFallbackUrl} from './utils/appUrls';
import {getLocalYmd, getOperationalDateInfo} from './utils/operationalDate';
import {
  filterVisibleRecords,
  rebindPlaceholderRecords,
  resolveDriverVisibleBuses,
} from './utils/recordVisibility';
import {
  enrichDailyRecordForSync,
  formatFirestoreSyncError,
  generateSafeRecordId,
  reconcileCloudAndLocalRecords,
  sanitizeFirestoreId,
} from './utils/firestorePayloads';
import {computeScanPayloadHash} from './utils/scanCrypto';
import type {
  AccessGrant,
  ApisPeruQuotaInfo,
  AuditLogEntry,
  BusUnit,
  CachedPlanSnapshot,
  CompanyLicense,
  DailyRecord,
  GaritaPartySignature,
  GaritaReturnReceipt,
  GaritaSignatures,
  KronosClaimRole,
  MonthlyUsageRecord,
  PassengerDocumentType,
  PaymentRequest,
  PendingConfirmation,
  PlatformSettingsConfig,
  RosterMember,
  ScanAuditAction,
  ScanAuditEvent,
  SheetConfig,
  TripConfig,
  UserRole,
} from './types';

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
const ConfigGuideTab = lazyWithRetry(() =>
  import('./components/ConfigGuideTab').then((m) => ({default: m.ConfigGuideTab}))
);
const ControlTab = lazyWithRetry(() =>
  import('./components/ControlTab').then((m) => ({default: m.ControlTab}))
);
const CreatorCompaniesTab = lazyWithRetry(() =>
  import('./components/CreatorCompaniesTab').then((m) => ({default: m.CreatorCompaniesTab}))
);
const GaritaTab = lazyWithRetry(() =>
  import('./components/GaritaTab').then((m) => ({default: m.GaritaTab}))
);
const EmpresaDashboardTab = lazyWithRetry(() =>
  import('./components/EmpresaDashboardTab').then((m) => ({default: m.EmpresaDashboardTab}))
);

type ActiveTab = 'registro' | 'control' | 'garita' | 'empresa' | 'empresas' | 'config';

function isGlobalSyncBlocker(diag: DailyRecordPermissionDiagnostic | null): boolean {
  return Boolean(
    diag &&
      (diag.companySuspended ||
        diag.rulesMismatchSuspected ||
        !diag.tokenRole ||
        (diag.tokenRole !== 'creador' && !diag.tokenCompanyId))
  );
}

function hasExplicitTabInUrl(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(new URLSearchParams(window.location.search).get('tab'));
}

function getInitialTabFromUrl(): ActiveTab {
  if (typeof window === 'undefined') return 'registro';
  const param = new URLSearchParams(window.location.search).get('tab');
  if (
    param === 'registro' ||
    param === 'control' ||
    param === 'garita' ||
    param === 'empresa' ||
    param === 'empresas' ||
    param === 'config'
  ) {
    return param;
  }
  return 'registro';
}

function resolveBusForRecord(record: DailyRecord, buses: BusUnit[]): BusUnit | undefined {
  if (record.busId && record.busId !== 'placeholder_empty') {
    const byId = buses.find((b) => b.id === record.busId);
    if (byId) return byId;
  }
  const plateUpper = (record.plate || '').trim().toUpperCase();
  if (!plateUpper || plateUpper === 'SIN-BUS') return undefined;
  return (
    buses.find((b) => !b.archived && (b.plate || '').trim().toUpperCase() === plateUpper) ||
    buses.find((b) => (b.plate || '').trim().toUpperCase() === plateUpper)
  );
}

type BackendSyncFallbackResult =
  | {status: 'synced'; syncedId: string}
  | {status: 'conflict'; conflictPlate?: string; message: string}
  | {status: 'blocked'; code?: string; message: string}
  | {status: 'unavailable'; message?: string};

type DailyRecordAuditOption = NonNullable<Parameters<typeof pushDailyRecordToFirestore>[3]>['audit'];

async function tryBackendRecordSyncFallback(
  record: DailyRecord,
  allowedEmails: string[],
  audit?: DailyRecordAuditOption
): Promise<BackendSyncFallbackResult> {
  try {
    const res = await syncDailyRecordsViaBackend([
      {
        record: record as unknown as Record<string, unknown>,
        allowedEmails,
        audit: audit ? ({...audit} as unknown as Record<string, unknown>) : undefined,
      },
    ]);
    const canonicalId = sanitizeFirestoreId(record.id, 'rec');
    if (res.ok && (res.syncedIds.includes(canonicalId) || res.syncedIds.includes(record.id))) {
      return {status: 'synced', syncedId: canonicalId};
    }
    const itemErr = res.failed[0];
    if (itemErr?.code === 'CONFLICT') {
      return {
        status: 'conflict',
        conflictPlate: itemErr.conflictPlate,
        message: itemErr.error || 'Conflicto con registro previo en la nube.',
      };
    }
    if (
      res.status === 401 ||
      res.status === 403 ||
      res.status === 400 ||
      itemErr?.code === 'ACCOUNT_DISABLED' ||
      itemErr?.code === 'BUS_ARCHIVED' ||
      itemErr?.code === 'BUS_NOT_ASSIGNED' ||
      itemErr?.code === 'COMPANY_SUSPENDED' ||
      itemErr?.code === 'WRONG_COMPANY' ||
      itemErr?.code === 'GRANT_NOT_FOUND'
    ) {
      return {
        status: 'blocked',
        code: itemErr?.code || res.code,
        message: itemErr?.error || res.error || 'El servidor rechazó el guardado.',
      };
    }
    return {
      status: 'unavailable',
      message: itemErr?.error || res.error,
    };
  } catch (err) {
    return {
      status: 'unavailable',
      message: err instanceof Error ? err.message : undefined,
    };
  }
}

export default function App() {
  const isOnline = useOnlineStatus();
  const isOnlineRef = useRef(isOnline);
  isOnlineRef.current = isOnline;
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
  const [buses, setBuses] = useState<BusUnit[]>([]);
  const [activeBusId, setActiveBusId] = useState<string>('');
  const [sheetConfig, setSheetConfig] = useState<SheetConfig>(DEFAULT_SHEET_CONFIG);
  const [busModalOpen, setBusModalOpen] = useState(false);
  const [editingBus, setEditingBus] = useState<BusUnit | null>(null);
  const [roster, setRoster] = useState<RosterMember[]>([]);
  const [records, setRecords] = useState<DailyRecord[]>([]);
  const [cachedDniCount, setCachedDniCount] = useState(0);
  const [loadingLocal, setLoadingLocal] = useState(true);

  const [user, setUser] = useState<User | null>(null);
  const [authInitialized, setAuthInitialized] = useState(false);
  const [claimsLoading, setClaimsLoading] = useState(false);
  const [claimRole, setClaimRole] = useState<KronosClaimRole | null>(null);
  const [claimCompanyId, setClaimCompanyId] = useState<string | null>(null);
  const [authExternalNotice, setAuthExternalNotice] = useState<string | null>(null);

  const [platformSettings, setPlatformSettings] = useState<PlatformSettingsConfig>({});
  const [configInitialSection, setConfigInitialSection] = useState<'flota' | 'cuota' | 'sistema'>('flota');
  const [companies, setCompanies] = useState<CompanyLicense[]>([]);
  const [companyDataLoaded, setCompanyDataLoaded] = useState(false);
  const [accessGrants, setAccessGrants] = useState<AccessGrant[]>([]);
  const [myGrant, setMyGrant] = useState<AccessGrant | null>(null);
  const [grantLoaded, setGrantLoaded] = useState(false);
  const [offlineCachedBusIds, setOfflineCachedBusIds] = useState<string[]>([]);
  const [allPayments, setAllPayments] = useState<PaymentRequest[]>([]);
  const [myPayments, setMyPayments] = useState<PaymentRequest[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [monthlyUsage, setMonthlyUsage] = useState<MonthlyUsageRecord[]>([]);
  const [cloudBusesLoaded, setCloudBusesLoaded] = useState(false);
  const [verifyingAccount, setVerifyingAccount] = useState(false);

  const [toast, setToast] = useState<{text: string; tone: 'ok' | 'err' | 'info'} | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation | null>(null);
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
  const [manualTransferring, setManualTransferring] = useState(false);
  const [sharedAppUrl, setSharedAppUrl] = useState<string>('');
  const [serverCustomDomain, setServerCustomDomain] = useState<string>('');
  const [choferEmailDomain, setChoferEmailDomain] = useState<string>('chofer.kronos.invalid');
  const [appUpdateState, setAppUpdateState] = useState<AppUpdateState>(getAppUpdateState);
  const isInAppBrowser = useMemo(() => isEmbeddedInAppBrowser(), []);
  const [offlinePlanSnapshot, setOfflinePlanSnapshot] = useState<CachedPlanSnapshot | null>(null);
  const [dismissedBillingBannerKey, setDismissedBillingBannerKey] = useState<string>('');
  const [empresaApisQuota, setEmpresaApisQuota] = useState<ApisPeruQuotaInfo | null>(null);
  const [dismissedApisBanner, setDismissedApisBanner] = useState(false);
  const [isAutoSyncing, setIsAutoSyncing] = useState(false);
  const [healthSlowNotice, setHealthSlowNotice] = useState(false);

  const isCloudFlushingRef = useRef(false);
  const isReconnectSyncingRef = useRef(false);
  const prevOnlineRef = useRef(isOnline);
  const initialBusCloudPushRef = useRef(false);
  const creatorDefaultTabRef = useRef(false);
  const empresaDefaultTabRef = useRef(false);
  const activeBusIdRef = useRef(activeBusId);
  activeBusIdRef.current = activeBusId;
  const activeTripNumberRef = useRef(activeTripNumber);
  activeTripNumberRef.current = activeTripNumber;
  const rosterRef = useRef(roster);
  rosterRef.current = roster;
  const recordsRef = useRef(records);
  recordsRef.current = records;
  const busesRef = useRef(buses);
  busesRef.current = buses;
  const accessGrantsRef = useRef(accessGrants);
  accessGrantsRef.current = accessGrants;
  const recentLocalRecordsRef = useRef<Map<string, DailyRecord>>(new Map());
  const deletedRecordIdsRef = useRef<Set<string>>(new Set());
  const inFlightCloudIdsRef = useRef<Set<string>>(new Set());
  const lastCloudWarnAtRef = useRef<number>(0);
  const autoFlushPauseUntilRef = useRef<number>(0);
  const pendingSyncCountRef = useRef<number>(0);

  const mergeDailyRecordIntoList = useCallback((list: DailyRecord[], incoming: DailyRecord): DailyRecord[] => {
    const map = new Map<string, DailyRecord>();
    for (const item of list) {
      map.set(item.id, item);
    }
    map.set(incoming.id, incoming);
    return [...map.values()].sort(
      (a, b) =>
        `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`) ||
        (b.updatedAtMs || 0) - (a.updatedAtMs || 0)
    );
  }, []);

  const showToast = useCallback((text: string, tone: 'ok' | 'err' | 'info' = 'info') => {
    setToast({text, tone});
    setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  }, []);

  const isCreator = claimRole === 'creador';
  const isEmpresaOwner = claimRole === 'empresa';
  const isAuthenticatedDriver = claimRole === 'chofer';

  const ownedCompany = useMemo(() => {
    if (!user || !isEmpresaOwner) return null;
    if (claimCompanyId) {
      const byId = companies.find((c) => c.id === claimCompanyId);
      if (byId) return byId;
    }
    const email = (user.email || '').toLowerCase();
    return companies.find((c) => (c.ownerEmail || '').toLowerCase() === email) || null;
  }, [user, isEmpresaOwner, claimCompanyId, companies]);

  const assignedCompany = useMemo(() => {
    if (!user || !isAuthenticatedDriver) return null;
    const targetId = claimCompanyId || myGrant?.companyId;
    if (targetId) {
      const byId = companies.find((c) => c.id === targetId);
      if (byId) return byId;
    }
    return companies[0] || null;
  }, [user, isAuthenticatedDriver, claimCompanyId, myGrant?.companyId, companies]);

  const activeCompany = ownedCompany || assignedCompany;
  const effectiveCompanyId = claimCompanyId || activeCompany?.id || null;

  const billingInput = useMemo<BillingCompanyInput | null>(() => {
    const userEmail = (user?.email || '').trim().toLowerCase();
    if (activeCompany) {
      return {
        manualSuspended: Boolean(activeCompany.manualSuspended),
        subscriptionEndsAtMs: Number(activeCompany.subscriptionEndsAtMs || 0),
        alertDaysBefore: platformSettings.alertDaysBefore || 3,
      };
    }
    if (offlinePlanSnapshot && userEmail && offlinePlanSnapshot.userEmail === userEmail) {
      return {
        manualSuspended: Boolean(offlinePlanSnapshot.manualSuspended),
        subscriptionEndsAtMs: Number(
          offlinePlanSnapshot.subscriptionEndsAtMs ?? offlinePlanSnapshot.effectiveEndsAtMs ?? 0
        ),
        alertDaysBefore: platformSettings.alertDaysBefore || 3,
      };
    }
    return null;
  }, [
    user?.email,
    activeCompany,
    offlinePlanSnapshot,
    platformSettings.alertDaysBefore,
  ]);

  const effectiveBillingState = useMemo(
    () => getBillingState(billingInput, clockTick),
    [billingInput, clockTick]
  );

  const isGrantDisabled = Boolean(
    isAuthenticatedDriver &&
      myGrant &&
      (!myGrant.active || myGrant.status === 'DISABLED' || myGrant.status === 'BAJA')
  );

  // Solo la suspensión manual de empresa o desactivación del chofer bloquea la operación
  const isSuspendedBlocked = Boolean(
    user &&
      !isCreator &&
      (isGrantDisabled ||
        (effectiveBillingState.isSuspended &&
          (companyDataLoaded || grantLoaded || Boolean(offlinePlanSnapshot?.manualSuspended))))
  );

  const mustChangePassword = Boolean(
    user &&
      !isCreator &&
      ((isEmpresaOwner && (ownedCompany?.mustChangePassword || myGrant?.mustChangePassword)) ||
        (isAuthenticatedDriver && myGrant?.mustChangePassword))
  );

  const effectiveRole: UserRole = useMemo(() => {
    if (isCreator || isEmpresaOwner) return 'duena';
    return 'chofer';
  }, [isCreator, isEmpresaOwner]);

  const isSingleBusScoped = isAuthenticatedDriver;

  // Todas las unidades de la empresa (activas + archivadas) para Configuración / Papelera
  const companyAllBuses = useMemo(() => {
    if (!user) return [];
    if (isCreator) return buses;
    const email = (user.email || '').toLowerCase();
    return buses.filter(
      (b) =>
        (Boolean(effectiveCompanyId) && b.companyId === effectiveCompanyId) ||
        (Boolean(email) && (b.companyOwnerEmail || '').toLowerCase() === email) ||
        (Boolean(b.ownerUid) && b.ownerUid === user.uid)
    );
  }, [user, isCreator, buses, effectiveCompanyId]);

  // Unidades operativas activas (excluye archivadas)
  const visibleBuses = useMemo(() => {
    if (!user) return [];
    if (isCreator) return buses.filter((b) => !b.archived);
    const activeCompanyBuses = companyAllBuses.filter((b) => !b.archived);
    if (isAuthenticatedDriver) {
      return resolveDriverVisibleBuses(
        activeCompanyBuses,
        user.email || '',
        myGrant?.allowedBusIds ?? (offlineCachedBusIds.length > 0 ? offlineCachedBusIds : undefined)
      );
    }
    return activeCompanyBuses;
  }, [
    user,
    isCreator,
    buses,
    companyAllBuses,
    isAuthenticatedDriver,
    myGrant?.allowedBusIds,
    offlineCachedBusIds,
  ]);

  const activeBus = useMemo(() => {
    const matched = visibleBuses.find((b) => b.id === activeBusId) || visibleBuses[0];
    if (matched) return matched;
    return {
      ...createDefaultBusUnit({
        driverName: user?.displayName || 'Sin asignar',
        plate: 'SIN-BUS',
        route: isEmpresaOwner ? 'Agrega un bus en Ajustes' : 'Sin bus asignado',
        company: activeCompany?.companyName || 'KRONOS',
        shift: 'MAÑANA',
      }),
      id: 'placeholder_empty',
    };
  }, [visibleBuses, activeBusId, user?.displayName, isEmpresaOwner, activeCompany?.companyName]);

  const operationalDateInfo = useMemo(
    () => getOperationalDateInfo(activeBus.shift, new Date(clockTick)),
    [activeBus.shift, clockTick]
  );
  const todayStr = operationalDateInfo.operationalDateStr;
  const todayStrRef = useRef(todayStr);
  todayStrRef.current = todayStr;

  const visibleRecords = useMemo(
    () =>
      filterVisibleRecords({
        records,
        hasUser: Boolean(user),
        userEmail: (user?.email || '').toLowerCase(),
        isCreator,
        isAuthenticatedDriver,
        visibleBuses,
        activeBusId: activeBus.id,
        effectiveCompanyId,
      }),
    [user, isCreator, isAuthenticatedDriver, visibleBuses, activeBus.id, records, effectiveCompanyId]
  );

  const visibleGaritaSignatures = useMemo(() => {
    if (!user) return [];
    if (isCreator) return allGaritaSignatures;
    const allowedBusIds = new Set(visibleBuses.map((b) => b.id));
    if (isAuthenticatedDriver) {
      return allGaritaSignatures.filter((s) => allowedBusIds.has(s.busId));
    }
    return allGaritaSignatures.filter(
      (s) =>
        allowedBusIds.has(s.busId) ||
        (Boolean(effectiveCompanyId) && s.companyId === effectiveCompanyId)
    );
  }, [user, isCreator, isAuthenticatedDriver, allGaritaSignatures, visibleBuses, effectiveCompanyId]);

  const effectivePermissions = useMemo(() => {
    if (isCreator) {
      return {
        canScan: false,
        canViewControl: false,
        canExportGarita: true,
        canSendWhatsapp: false,
        canEditRoster: false,
        canManageBuses: false,
      };
    }
    if (isEmpresaOwner) {
      return {
        canScan: true,
        canViewControl: true,
        canExportGarita: true,
        canSendWhatsapp: true,
        canEditRoster: true,
        canManageBuses: true,
      };
    }
    // Chofer: solo 2 pestañas (Registrar y Garita), nunca Control ni Ajustes
    return {
      canScan: myGrant?.canScan !== false,
      canViewControl: false,
      canExportGarita: myGrant?.canExportGarita !== false,
      canSendWhatsapp: Boolean(myGrant?.canSendWhatsapp),
      canEditRoster: false,
      canManageBuses: false,
    };
  }, [isCreator, isEmpresaOwner, myGrant]);

  useEffect(() => {
    if (isSingleBusScoped && visibleBuses.length > 0 && activeBusId !== visibleBuses[0].id) {
      setActiveBusId(visibleBuses[0].id);
    }
  }, [isSingleBusScoped, visibleBuses, activeBusId]);

  const currentAuditRole = isCreator ? 'creador' : isEmpresaOwner ? 'empresa' : 'chofer';

  const canEditBus = useCallback(
    (bus: BusUnit) => {
      if (!user || isCreator) return false;
      if (bus.id === 'placeholder_empty') return false;
      if (isAuthenticatedDriver) {
        return visibleBuses.some((vb) => vb.id === bus.id);
      }
      if (isEmpresaOwner) {
        return (
          (Boolean(effectiveCompanyId) && bus.companyId === effectiveCompanyId) ||
          bus.ownerUid === user.uid
        );
      }
      return false;
    },
    [user, isCreator, isAuthenticatedDriver, isEmpresaOwner, visibleBuses, effectiveCompanyId]
  );

  // Cargar datos offline desde IndexedDB
  useEffect(() => {
    let mounted = true;
    async function loadInitial() {
      try {
        const [savedSheet, savedBuses, savedActiveBusId, savedTripLabels] = await Promise.all([
          getMeta<SheetConfig>('sheet_config', DEFAULT_SHEET_CONFIG),
          getAllBusesLocal(),
          getMeta<string>('active_bus_id', ''),
          getMeta<Record<string, Record<number, string>>>('trip_labels_by_bus_date', {}),
        ]);
        if (!mounted) return;
        setBuses(savedBuses);
        if (savedActiveBusId && savedBuses.some((b) => b.id === savedActiveBusId)) {
          setActiveBusId(savedActiveBusId);
        } else if (savedBuses[0]) {
          setActiveBusId(savedBuses[0].id);
        }
        setSheetConfig(savedSheet);
        if (savedTripLabels && typeof savedTripLabels === 'object') {
          setTripLabelsByBusDate(savedTripLabels);
        }
        setLoadingLocal(false);

        Promise.all([
          getAllRosterLocal(),
          getAllDailyRecordsLocal(),
          getAllCachedDnisLocal(),
          getAllGaritaSignaturesLocal(),
          getCachedPlanSnapshotLocal(),
          getOrCreateDeviceId(),
        ])
          .then(
            ([localRoster, localRecords, localCache, localSignatures, localPlanSnap]) => {
              if (!mounted) return;
              setRoster(localRoster);
              setRecords(localRecords);
              setCachedDniCount(localCache.length);
              setAllGaritaSignatures(localSignatures);
              setOfflinePlanSnapshot(localPlanSnap);
            }
          )
          .catch(() => {});
      } catch {
        if (mounted) setLoadingLocal(false);
      }
    }
    void loadInitial();
    return () => {
      mounted = false;
    };
  }, []);

  // Cargar firmas locales para bus, fecha y viaje activos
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

  useEffect(() => {
    testFirestoreConnection().catch(() => {});
  }, []);

  useEffect(() => {
    const candidate = platformSettings.publicAppUrl || serverCustomDomain || sharedAppUrl || '';
    if (candidate) setRemoteApiFallbackUrl(candidate);
  }, [platformSettings.publicAppUrl, serverCustomDomain, sharedAppUrl]);

  // Salud del backend (/api/health) con aviso "Conectando..." si demora > 900ms
  useEffect(() => {
    if (!isOnline) {
      setHealthSlowNotice(false);
      return;
    }
    let cancelled = false;
    const slowTimer = window.setTimeout(() => {
      if (!cancelled) setHealthSlowNotice(true);
    }, 900);
    fetchBackendHealth()
      .then((d) => {
        if (cancelled) return;
        setHealthSlowNotice(false);
        if (!d) return;
        if (d.sharedAppUrl) setSharedAppUrl(d.sharedAppUrl);
        if (d.customPublicUrl) setServerCustomDomain(d.customPublicUrl);
        if (d.choferEmailDomain) setChoferEmailDomain(d.choferEmailDomain);
        const fallbackUrl = d.customPublicUrl || d.sharedAppUrl;
        if (fallbackUrl) setRemoteApiFallbackUrl(fallbackUrl);
      })
      .catch(() => {
        if (!cancelled) setHealthSlowNotice(false);
      })
      .finally(() => {
        window.clearTimeout(slowTimer);
      });
    return () => {
      cancelled = true;
      window.clearTimeout(slowTimer);
    };
  }, [isOnline]);

  const activeBusRef = useRef(activeBus);
  activeBusRef.current = activeBus;

  // Reasignar automáticamente registros guardados antes de que cargue el bus real del chofer
  useEffect(() => {
    if (loadingLocal || !user || isCreator) return;
    if (!activeBus.id || activeBus.id === 'placeholder_empty') return;
    const {rebound} = rebindPlaceholderRecords(
      records,
      activeBus,
      user.email || '',
      effectiveCompanyId
    );
    if (rebound.length === 0) return;

    for (const r of rebound) {
      recentLocalRecordsRef.current.set(r.id, r);
    }
    void bulkPutDailyRecordsLocal(rebound).catch(() => {});
    setRecords((prev) =>
      rebindPlaceholderRecords(prev, activeBus, user.email || '', effectiveCompanyId).updated
    );
  }, [loadingLocal, user, isCreator, activeBus, effectiveCompanyId, records]);

  // Cachear estado de facturación para operar offline con fidelidad
  useEffect(() => {
    if (!user || isCreator || (!companyDataLoaded && !grantLoaded)) return;
    if (!isOnline && !activeCompany) return;
    const emailLower = (user.email || '').trim().toLowerCase();
    if (!emailLower) return;

    const snap: CachedPlanSnapshot = {
      userEmail: emailLower,
      active: !isSuspendedBlocked,
      status: effectiveBillingState.state,
      billingState: effectiveBillingState.state,
      manualSuspended: Boolean(activeCompany?.manualSuspended || isGrantDisabled),
      subscriptionEndsAtMs: activeCompany?.subscriptionEndsAtMs || 0,
      effectiveEndsAtMs: effectiveBillingState.effectiveEndsAtMs,
      companyId: effectiveCompanyId || undefined,
      companyName: activeCompany?.companyName,
      cachedDate: calendarTodayStr,
      cachedAtMs: Date.now(),
    };
    setOfflinePlanSnapshot(snap);
    setCachedPlanSnapshotLocal(snap).catch(() => {});
  }, [
    user,
    isCreator,
    isOnline,
    companyDataLoaded,
    grantLoaded,
    activeCompany,
    effectiveCompanyId,
    isSuspendedBlocked,
    isGrantDisabled,
    effectiveBillingState.state,
    effectiveBillingState.effectiveEndsAtMs,
    calendarTodayStr,
  ]);

  const runFullReconnectSync = useCallback(
    async (showFeedback = true) => {
      if (!user || !isOnline || isReconnectSyncingRef.current) return;
      if (!isCreator && isSuspendedBlocked) return;

      isReconnectSyncingRef.current = true;
      setIsAutoSyncing(true);
      let pushedCount = 0;
      let completedDataCount = 0;

      try {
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

        for (const rec of sortedChronological) {
          const needsNameCompletion =
            Boolean(rec.pendingLookup) ||
            /^PENDIENTE DE DATOS/i.test(String(rec.fullName || '').trim());
          if (!needsNameCompletion || !/^\d{8}$/.test(rec.dni)) continue;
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
            // continuar con siguiente pendiente
          }
        }

        if (newRosterAdditions.length > 0) {
          setRoster((prev) => {
            const byDni = new Map(prev.map((m) => [m.dni, m]));
            for (const m of newRosterAdditions) byDni.set(m.dni, m);
            return [...byDni.values()];
          });
        }

        let firstPushError = '';
        const replacedLocalIds = new Set<string>();
        if (!isCreator) {
          const refreshedClaims = await readCurrentUserClaims(user, true).catch(() => null);
          if (refreshedClaims?.role && refreshedClaims.role !== claimRole) {
            setClaimRole(refreshedClaims.role);
          }
          if (refreshedClaims?.companyId && refreshedClaims.companyId !== claimCompanyId) {
            setClaimCompanyId(refreshedClaims.companyId);
          }
          const effectiveSyncCompanyId = refreshedClaims?.companyId || effectiveCompanyId;
          const actorEmail = (user.email || '').toLowerCase();
          const unsyncedChrono = [...workingMap.values()]
            .filter((r) => !r.syncedToCloud)
            .sort(
              (a, b) =>
                `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`) ||
                (a.updatedAtMs || 0) - (b.updatedAtMs || 0)
            );

          const pushedBatch: DailyRecord[] = [];
          const driverAllowedBusIds = isAuthenticatedDriver
            ? myGrant?.allowedBusIds ??
              (offlineCachedBusIds.length > 0 ? offlineCachedBusIds : undefined)
            : undefined;
          let cachedGlobalDiag: DailyRecordPermissionDiagnostic | null = null;
          let repairedServerBus: BusUnit | null = null;
          let backendBlockedMsg = '';

          for (const rec of unsyncedChrono) {
            if (inFlightCloudIdsRef.current.has(rec.id)) continue;
            const targetBus =
              repairedServerBus || resolveBusForRecord(rec, busesRef.current) || activeBusRef.current;
            const {record: enriched, canSyncToCloud, missingReason} = enrichDailyRecordForSync({
              record: rec,
              targetBus,
              effectiveCompanyId: effectiveSyncCompanyId,
              fallbackOwnerEmail: activeCompany?.ownerEmail,
              actorEmail,
              allowedBusIds: repairedServerBus ? [repairedServerBus.id] : driverAllowedBusIds,
              forceRebindDriverBus: isAuthenticatedDriver,
            });
            if (!canSyncToCloud) {
              if (!firstPushError && missingReason) firstPushError = missingReason;
              continue;
            }
            inFlightCloudIdsRef.current.add(rec.id);
            try {
              const allowedEmails = buildRecordAllowedEmails(
                enriched,
                targetBus,
                accessGrantsRef.current,
                actorEmail,
                undefined,
                targetBus.companyOwnerEmail || activeCompany?.ownerEmail
              );
              await pushDailyRecordToFirestore(enriched, user.uid, allowedEmails, {
                createOnly: false,
              });
              await markScanAuditSyncedForRecordLocal(rec.id).catch(() => {});
              const synced = {...enriched, syncedToCloud: true};
              workingMap.set(rec.id, synced);
              recentLocalRecordsRef.current.set(rec.id, synced);
              pushedBatch.push(synced);
              pushedCount += 1;
            } catch (pushErr) {
              const info = formatFirestoreSyncError(pushErr);
              let retriedOk = false;
              let recordDiag: DailyRecordPermissionDiagnostic | null = cachedGlobalDiag;
              let fallbackRecord = enriched;
              let fallbackAllowed = buildRecordAllowedEmails(
                enriched,
                targetBus,
                accessGrantsRef.current,
                actorEmail,
                undefined,
                targetBus.companyOwnerEmail || activeCompany?.ownerEmail
              );
              let fallbackBus = targetBus;
              let fallbackComp = effectiveSyncCompanyId;

              if (info.isPermission) {
                if (!recordDiag) {
                  recordDiag = await diagnoseDailyRecordSyncPermission({
                    record: enriched,
                    fallbackCompanyId: effectiveSyncCompanyId,
                    pushError: pushErr,
                  }).catch(() => null);
                  if (isGlobalSyncBlocker(recordDiag)) {
                    cachedGlobalDiag = recordDiag;
                  }
                }
                const diag = recordDiag;
                if (diag) {
                  const diagBusId = diag.serverAllowedBusIds?.find((id) => id && id !== '*');
                  if (!repairedServerBus && diag.serverActiveBus && !diag.serverActiveBus.archived) {
                    repairedServerBus = diag.serverActiveBus;
                  } else if (!repairedServerBus && diagBusId && diagBusId !== enriched.busId) {
                    repairedServerBus = await fetchServerBusById(diagBusId).catch(() => null);
                  }
                  const repairComp = diag.tokenCompanyId || effectiveSyncCompanyId;
                  const repairBus =
                    repairedServerBus && !repairedServerBus.archived ? repairedServerBus : targetBus;
                  fallbackBus = repairBus;
                  fallbackComp = repairComp;
                  const needsNewIdForCollision = Boolean(diag.existingServerRecordMismatch);
                  const canRepairAndRetry =
                    !diag.companySuspended &&
                    !diag.busArchived &&
                    !diag.rulesMismatchSuspected &&
                    Boolean(
                      needsNewIdForCollision ||
                        (repairedServerBus && !repairedServerBus.archived && repairedServerBus.id !== enriched.busId) ||
                        (repairComp && repairComp !== enriched.companyId)
                    );
                  if (canRepairAndRetry) {
                    const candidateRec = needsNewIdForCollision
                      ? {...rec, id: generateSafeRecordId(rec.date, rec.time, rec.dni)}
                      : rec;
                    const repaired = enrichDailyRecordForSync({
                      record: candidateRec,
                      targetBus: repairBus,
                      effectiveCompanyId: repairComp,
                      fallbackOwnerEmail: activeCompany?.ownerEmail,
                      actorEmail,
                      allowedBusIds: repairBus?.id ? [repairBus.id] : diag.serverAllowedBusIds,
                      forceRebindDriverBus: true,
                    });
                    if (repaired.canSyncToCloud) {
                      const repairedAllowed = buildRecordAllowedEmails(
                        repaired.record,
                        repairBus,
                        accessGrantsRef.current,
                        actorEmail,
                        undefined,
                        repairBus.companyOwnerEmail || activeCompany?.ownerEmail
                      );
                      fallbackRecord = repaired.record;
                      fallbackAllowed = repairedAllowed;
                      try {
                        await pushDailyRecordToFirestore(
                          repaired.record,
                          user.uid,
                          repairedAllowed,
                          {createOnly: false}
                        );
                        await markScanAuditSyncedForRecordLocal(repaired.record.id).catch(() => {});
                        const synced = {...repaired.record, syncedToCloud: true};
                        if (synced.id !== rec.id) {
                          replacedLocalIds.add(rec.id);
                          workingMap.delete(rec.id);
                          recentLocalRecordsRef.current.delete(rec.id);
                          await deleteDailyRecordLocal(rec.id).catch(() => {});
                        }
                        workingMap.set(synced.id, synced);
                        recentLocalRecordsRef.current.set(synced.id, synced);
                        pushedBatch.push(synced);
                        pushedCount += 1;
                        retriedOk = true;
                      } catch (retryErr) {
                        if (!firstPushError) {
                          firstPushError =
                            diag.reason || formatFirestoreSyncError(retryErr).userMessage;
                        }
                      }
                    }
                  } else if (!firstPushError && diag.reason) {
                    firstPushError = diag.reason;
                  }
                }
              }

              if (
                !retriedOk &&
                !info.isOffline &&
                !backendBlockedMsg &&
                !recordDiag?.companySuspended &&
                !recordDiag?.busArchived
              ) {
                let fb = await tryBackendRecordSyncFallback(fallbackRecord, fallbackAllowed);
                let committedRec = fallbackRecord;
                if (fb.status === 'conflict') {
                  const reidRec = {...rec, id: generateSafeRecordId(rec.date, rec.time, rec.dni)};
                  const reidEnriched = enrichDailyRecordForSync({
                    record: reidRec,
                    targetBus: fallbackBus,
                    effectiveCompanyId: fallbackComp,
                    fallbackOwnerEmail: activeCompany?.ownerEmail,
                    actorEmail,
                    allowedBusIds: fallbackBus?.id ? [fallbackBus.id] : recordDiag?.serverAllowedBusIds,
                    forceRebindDriverBus: true,
                  });
                  if (reidEnriched.canSyncToCloud) {
                    const reidAllowed = buildRecordAllowedEmails(
                      reidEnriched.record,
                      fallbackBus,
                      accessGrantsRef.current,
                      actorEmail,
                      undefined,
                      fallbackBus.companyOwnerEmail || activeCompany?.ownerEmail
                    );
                    committedRec = reidEnriched.record;
                    fb = await tryBackendRecordSyncFallback(committedRec, reidAllowed);
                  }
                }
                if (fb.status === 'synced') {
                  await markScanAuditSyncedForRecordLocal(committedRec.id).catch(() => {});
                  const synced: DailyRecord = {...committedRec, id: fb.syncedId || committedRec.id, syncedToCloud: true};
                  if (synced.id !== rec.id) {
                    replacedLocalIds.add(rec.id);
                    workingMap.delete(rec.id);
                    recentLocalRecordsRef.current.delete(rec.id);
                    await deleteDailyRecordLocal(rec.id).catch(() => {});
                  }
                  workingMap.set(synced.id, synced);
                  recentLocalRecordsRef.current.set(synced.id, synced);
                  pushedBatch.push(synced);
                  pushedCount += 1;
                  retriedOk = true;
                  firstPushError = '';
                } else if (fb.status === 'blocked') {
                  backendBlockedMsg = fb.message;
                  if (!firstPushError) firstPushError = fb.message;
                }
              }

              if (!retriedOk && !firstPushError && !info.isOffline) {
                firstPushError = backendBlockedMsg || recordDiag?.reason || info.userMessage;
              }
            } finally {
              inFlightCloudIdsRef.current.delete(rec.id);
            }
          }

          if (repairedServerBus && !repairedServerBus.archived) {
            await putBusLocal(repairedServerBus).catch(() => {});
            setBuses((prev) =>
              prev.some((b) => b.id === repairedServerBus!.id)
                ? prev.map((b) => (b.id === repairedServerBus!.id ? repairedServerBus! : b))
                : [...prev, repairedServerBus!]
            );
          }

          if (pushedBatch.length > 0) {
            await bulkPutDailyRecordsLocal(pushedBatch).catch(() => {});
            autoFlushPauseUntilRef.current = 0;
          }
        }

        if (completedDataCount > 0 || pushedCount > 0) {
          setRecords((prev) => {
            const mergedMap = new Map<string, DailyRecord>();
            for (const r of prev) {
              if (!deletedRecordIdsRef.current.has(r.id)) {
                mergedMap.set(r.id, r);
              }
            }
            for (const r of workingMap.values()) {
              if (deletedRecordIdsRef.current.has(r.id)) continue;
              const existing = mergedMap.get(r.id);
              if (
                !existing ||
                (r.updatedAtMs || 0) > (existing.updatedAtMs || 0) ||
                (!existing.syncedToCloud && Boolean(r.syncedToCloud))
              ) {
                mergedMap.set(r.id, r);
              }
            }
            for (const oldId of replacedLocalIds) {
              mergedMap.delete(oldId);
            }
            return [...mergedMap.values()].sort(
              (a, b) =>
                `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`) ||
                (b.updatedAtMs || 0) - (a.updatedAtMs || 0)
            );
          });
        }

        if (showFeedback && (pushedCount > 0 || completedDataCount > 0)) {
          showToast(
            `Sincronizado: ${pushedCount} escaneo(s), ${completedDataCount} dato(s) completado(s).`,
            'ok'
          );
        } else if (showFeedback && pushedCount === 0 && firstPushError) {
          showToast(firstPushError, 'info');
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
      claimRole,
      claimCompanyId,
      isAuthenticatedDriver,
      myGrant?.allowedBusIds,
      offlineCachedBusIds,
      isSuspendedBlocked,
      effectiveCompanyId,
      activeCompany?.ownerEmail,
      todayStr,
      showToast,
    ]
  );

  // Sync al reconectar o volver a la app con pendientes locales
  useEffect(() => {
    const cameOnline = !prevOnlineRef.current && isOnline;
    prevOnlineRef.current = isOnline;
    if (!isOnline || !user || !claimRole) return;
    if (!isCreator && isSuspendedBlocked) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      if (!cancelled) void runFullReconnectSync(cameOnline);
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOnline, user, claimRole, isCreator, isSuspendedBlocked, runFullReconnectSync]);

  useEffect(() => {
    if (!user || !claimRole || isCreator || isSuspendedBlocked) return;
    const triggerForegroundSync = () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden'
      ) {
        return;
      }
      if (!navigator.onLine || pendingSyncCountRef.current === 0 || isReconnectSyncingRef.current) {
        return;
      }
      window.setTimeout(() => {
        if (navigator.onLine && pendingSyncCountRef.current > 0 && !isReconnectSyncingRef.current) {
          void runFullReconnectSync(false);
        }
      }, 250);
    };
    document.addEventListener('visibilitychange', triggerForegroundSync);
    window.addEventListener('focus', triggerForegroundSync);
    return () => {
      document.removeEventListener('visibilitychange', triggerForegroundSync);
      window.removeEventListener('focus', triggerForegroundSync);
    };
  }, [user, claimRole, isCreator, isSuspendedBlocked, runFullReconnectSync]);

  // Inicializar Firebase Auth + verificación estricta de Custom Claims
  useEffect(() => {
    let cancelled = false;
    const unsub = initAuth(
      async (u) => {
        const nextEmail = (u?.email || '').trim().toLowerCase();
        if (nextEmail) {
          const prevEmail = await getMeta<string>('last_auth_email', '').catch(() => '');
          if (prevEmail && prevEmail !== nextEmail) {
            await clearTenantDataLocal().catch(() => {});
            await setMeta('last_auth_claims', null).catch(() => {});
            setOfflineCachedBusIds([]);
            setBuses([]);
            setActiveBusId('');
            setRecords([]);
            setRoster([]);
            setSheetConfig(DEFAULT_SHEET_CONFIG);
            initialBusCloudPushRef.current = false;
          }
          if (prevEmail !== nextEmail) {
            await setMeta('last_auth_claims', null).catch(() => {});
            await setMeta('last_auth_email', nextEmail).catch(() => {});
          }
        }

        setUser(u);
        setAuthInitialized(true);
        setClaimsLoading(true);

        type CachedAuthClaimsMeta = {
          uid?: string;
          email?: string;
          role?: KronosClaimRole;
          companyId?: string | null;
          allowedBusIds?: string[];
        } | null;

        try {
          let resolved = await readCurrentUserClaims(u, false).catch(
            () => ({role: null, companyId: null})
          );
          if (!resolved.role && navigator.onLine) {
            resolved = await readCurrentUserClaims(u, true).catch(
              () => ({role: null, companyId: null})
            );
          }
          let setupErrorDetail: {code?: string; error?: string} | null = null;
          if (!resolved.role && navigator.onLine) {
            const setupRes = await claimCreatorSetup().catch(() => ({
              ok: false,
              code: undefined,
              error: undefined,
            }));
            if (setupRes.ok) {
              resolved = await readCurrentUserClaims(u, true).catch(
                () => ({role: null, companyId: null})
              );
            } else {
              setupErrorDetail = {code: setupRes.code, error: setupRes.error};
            }
          }

          const cachedAuth = await getMeta<CachedAuthClaimsMeta>('last_auth_claims', null).catch(
            () => null
          );
          const cachedMatchesUser = Boolean(
            cachedAuth &&
              cachedAuth.role &&
              ((cachedAuth.uid && cachedAuth.uid === u.uid) ||
                (nextEmail && cachedAuth.email === nextEmail))
          );

          if (!resolved.role && !navigator.onLine && cachedMatchesUser && cachedAuth?.role) {
            resolved = {
              role: cachedAuth.role,
              companyId: cachedAuth.companyId ?? null,
            };
          }

          if (cancelled) return;
          if (!resolved.role) {
            setClaimRole(null);
            setClaimCompanyId(null);
            setOfflineCachedBusIds([]);
            setClaimsLoading(false);
            const showServerConfigMsg =
              setupErrorDetail?.code === 'CREATOR_EMAIL_NOT_CONFIGURED' ||
              setupErrorDetail?.code === 'ADMIN_NOT_CONFIGURED';
            setAuthExternalNotice(
              showServerConfigMsg && setupErrorDetail?.error
                ? setupErrorDetail.error
                : !navigator.onLine
                ? 'Sin conexión a internet para verificar la sesión por primera vez. Conéctate e intenta de nuevo.'
                : 'Este correo aún no tiene una empresa habilitada en KRONOS. El Creador debe crear la empresa primero en Empresas (con un correo distinto al del Creador) o escribir por WhatsApp.'
            );
            if (navigator.onLine) {
              await logout().catch(() => {});
              setUser(null);
            }
            return;
          }

          const preservedBusIds =
            cachedMatchesUser && Array.isArray(cachedAuth?.allowedBusIds)
              ? cachedAuth.allowedBusIds
              : [];
          if (preservedBusIds.length > 0) {
            setOfflineCachedBusIds(preservedBusIds);
          }
          await setMeta('last_auth_claims', {
            uid: u.uid,
            email: nextEmail,
            role: resolved.role,
            companyId: resolved.companyId,
            allowedBusIds: preservedBusIds,
          }).catch(() => {});

          setAuthExternalNotice(null);
          setClaimRole(resolved.role);
          setClaimCompanyId(resolved.companyId);
        } catch {
          if (!cancelled) {
            setClaimRole(null);
            setClaimCompanyId(null);
          }
        } finally {
          if (!cancelled) setClaimsLoading(false);
        }
      },
      () => {
        if (cancelled) return;
        setUser(null);
        setAuthInitialized(true);
        setClaimsLoading(false);
        setClaimRole(null);
        setClaimCompanyId(null);
        setOfflineCachedBusIds([]);
        setCompanies([]);
        setCompanyDataLoaded(false);
        setAccessGrants([]);
        setMyGrant(null);
        setGrantLoaded(false);
        setAllPayments([]);
        setMyPayments([]);
        setAuditLogs([]);
        setMonthlyUsage([]);
        setCloudBusesLoaded(false);
        creatorDefaultTabRef.current = false;
        empresaDefaultTabRef.current = false;
        initialBusCloudPushRef.current = false;
      }
    );
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  // Posicionar pestaña inicial según rol
  useEffect(() => {
    if (isCreator && !creatorDefaultTabRef.current) {
      creatorDefaultTabRef.current = true;
      if (!hasExplicitTabInUrl()) setActiveTab('empresas');
    }
  }, [isCreator]);

  useEffect(() => {
    if (isEmpresaOwner && !empresaDefaultTabRef.current) {
      empresaDefaultTabRef.current = true;
      if (!hasExplicitTabInUrl()) setActiveTab('empresa');
    }
  }, [isEmpresaOwner]);

  // 1) Suscripción administrativa / comercial aislada por rol y companyId
  useEffect(() => {
    if (!user || !claimRole) return;
    const emailLower = (user.email || '').trim().toLowerCase();
    const unsubs: Array<() => void> = [];

    unsubs.push(subscribePlatformSettings(setPlatformSettings));

    if (isCreator) {
      setCompanyDataLoaded(true);
      setGrantLoaded(true);
      const currentLimaMonth = getLimaYmd(Date.now()).slice(0, 7).replace('-', '');
      unsubs.push(subscribeCompanies({isCreator: true}, setCompanies));
      unsubs.push(subscribeAllAccessGrants({isCreator: true}, setAccessGrants));
      unsubs.push(subscribeAllPayments(setAllPayments));
      unsubs.push(subscribeAuditLogs({isCreator: true, maxItems: 150}, setAuditLogs));
      unsubs.push(subscribeMonthlyUsageForMonth(currentLimaMonth, setMonthlyUsage));
    } else {
      unsubs.push(
        subscribeCompanies(
          {isCreator: false, companyId: claimCompanyId, userEmail: emailLower},
          (list) => {
            setCompanies(list);
            setCompanyDataLoaded(true);
          }
        )
      );
      unsubs.push(
        subscribeMyAccessGrant(user.uid, (g) => {
          setMyGrant(g);
          setGrantLoaded(true);
          if (g && Array.isArray(g.allowedBusIds) && g.allowedBusIds.length > 0) {
            setOfflineCachedBusIds(g.allowedBusIds);
            void setMeta('last_auth_claims', {
              uid: user.uid,
              email: emailLower,
              role: claimRole,
              companyId: claimCompanyId || g.companyId || null,
              allowedBusIds: g.allowedBusIds,
            }).catch(() => {});
          }
        })
      );

      if (isEmpresaOwner && claimCompanyId) {
        unsubs.push(
          subscribeAllAccessGrants({isCreator: false, companyId: claimCompanyId}, setAccessGrants)
        );
        unsubs.push(subscribeMyPayments(claimCompanyId, setMyPayments));
        unsubs.push(
          subscribeAuditLogs(
            {isCreator: false, companyId: claimCompanyId, maxItems: 100},
            setAuditLogs
          )
        );
      }
    }

    return () => {
      for (const u of unsubs) u();
    };
  }, [user, claimRole, claimCompanyId, isCreator, isEmpresaOwner]);

  // Cuota APISPERU mensual solo para Empresa (nunca para Chofer)
  useEffect(() => {
    if (!user || !isOnline || !isEmpresaOwner) {
      if (!isEmpresaOwner) setEmpresaApisQuota(null);
      return;
    }
    let cancelled = false;
    fetchMyApisPeruQuota()
      .then((q) => {
        if (!cancelled) setEmpresaApisQuota(q);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user, isOnline, isEmpresaOwner]);

  // 2) Suscripción operativa en tiempo real (buses, registros y firmas de garita)
  useEffect(() => {
    if (!user || !claimRole || mustChangePassword) return;
    if (!isCreator && isSuspendedBlocked) return;

    const unsubs: Array<() => void> = [];
    const emailLower = (user.email || '').trim().toLowerCase();

    unsubs.push(
      subscribeDailyRecords(
        {userEmail: emailLower, isCreator, companyId: effectiveCompanyId},
        async (cloudRecords, meta) => {
          const isFromCache = Boolean(meta?.fromCache);
          const localAll = await getAllDailyRecordsLocal().catch(() => [] as DailyRecord[]);
          const previewReconcile = reconcileCloudAndLocalRecords({
            cloudRecords,
            localAll,
            prevRecords: [],
            recentLocalRecords: recentLocalRecordsRef.current,
            deletedRecordIds: deletedRecordIdsRef.current,
            isFromCache,
            todayStr: todayStrRef.current,
          });

          for (const id of previewReconcile.confirmedIdsToClearFromRecent) {
            recentLocalRecordsRef.current.delete(id);
          }
          for (const conf of previewReconcile.conflicts) {
            logSyncConflictLocal({
              id: `conf_${conf.recordId}_${Date.now()}`,
              ...conf,
              resolvedAt: new Date().toISOString(),
            }).catch(() => {});
          }
          if (previewReconcile.toPersistLocally.length > 0) {
            await bulkPutDailyRecordsLocal(previewReconcile.toPersistLocally).catch(() => {});
          }

          setRecords((prev) =>
            reconcileCloudAndLocalRecords({
              cloudRecords,
              localAll,
              prevRecords: prev,
              recentLocalRecords: recentLocalRecordsRef.current,
              deletedRecordIds: deletedRecordIdsRef.current,
              isFromCache,
              todayStr: todayStrRef.current,
            }).mergedRecords
          );
        }
      )
    );

    unsubs.push(
      subscribeGaritaSignatures(
        {userEmail: emailLower, isCreator, companyId: effectiveCompanyId},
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
              sig.date === todayStrRef.current &&
              sigTrip === activeTripNumberRef.current
            ) {
              setGaritaSignatures(mergedSig);
            }
          }
          const refreshedAll = await getAllGaritaSignaturesLocal().catch(
            () => [] as GaritaSignatures[]
          );
          setAllGaritaSignatures(refreshedAll);
        }
      )
    );

    return () => {
      for (const u of unsubs) u();
    };
  }, [user, claimRole, isCreator, effectiveCompanyId, mustChangePassword, isSuspendedBlocked]);

  // 2b) Suscripción en tiempo real de buses (choferes solo leen sus buses activos por ID)
  const allowedBusIdsKey = (myGrant?.allowedBusIds || []).join(',');
  useEffect(() => {
    if (!user || !claimRole || mustChangePassword) return;
    if (!isCreator && isSuspendedBlocked) return;
    if (claimRole === 'chofer' && !grantLoaded) return;

    const emailLower = (user.email || '').trim().toLowerCase();
    return subscribeSharedBuses(
      {
        userEmail: emailLower,
        isCreator,
        isChofer: claimRole === 'chofer',
        allowedBusIds: myGrant?.allowedBusIds,
        companyId: effectiveCompanyId,
      },
      async (cloudBuses, meta) => {
        const localBuses = await getAllBusesLocal().catch(() => [] as BusUnit[]);
        const shouldPreserveLocalCache =
          cloudBuses.length === 0 &&
          localBuses.length > 0 &&
          (!isOnlineRef.current || !meta?.authoritative);
        if (shouldPreserveLocalCache) {
          setBuses((prev) => (prev.length > 0 ? prev : localBuses));
          setCloudBusesLoaded(true);
          return;
        }

        const cloudIds = new Set(cloudBuses.map((b) => b.id));
        if (meta?.authoritative && (isOnlineRef.current || cloudBuses.length > 0)) {
          for (const lb of localBuses) {
            if (!cloudIds.has(lb.id)) {
              await deleteBusLocal(lb.id).catch(() => {});
            }
          }
        }
        for (const b of cloudBuses) {
          await putBusLocal(b).catch(() => {});
        }
        setBuses(cloudBuses);
        const firstActive = cloudBuses.find((b) => !b.archived) || cloudBuses[0];
        if (firstActive) {
          setActiveBusId((prev) =>
            cloudBuses.some((b) => b.id === prev && !b.archived) ? prev : firstActive.id
          );
        }
        setCloudBusesLoaded(true);
      }
    );
  }, [
    user,
    claimRole,
    isCreator,
    effectiveCompanyId,
    mustChangePassword,
    isSuspendedBlocked,
    grantLoaded,
    allowedBusIdsKey,
  ]);

  // Vaciar cola local de registros pendientes hacia Firestore
  useEffect(() => {
    if (
      loadingLocal ||
      !user ||
      isCreator ||
      !isOnline ||
      isSuspendedBlocked ||
      mustChangePassword ||
      isCloudFlushingRef.current ||
      Date.now() < autoFlushPauseUntilRef.current
    ) {
      return;
    }
    const unsyncedCloud = records.filter(
      (r) => !r.syncedToCloud && !inFlightCloudIdsRef.current.has(r.id)
    );
    if (unsyncedCloud.length === 0) return;

    isCloudFlushingRef.current = true;
    (async () => {
      try {
        const pushedMap = new Map<string, DailyRecord>();
        let nonOfflineErrorMsg = '';
        let eligibleTried = 0;
        const actorEmail = (user.email || '').toLowerCase();
        const driverAllowedBusIds = isAuthenticatedDriver
          ? myGrant?.allowedBusIds ??
            (offlineCachedBusIds.length > 0 ? offlineCachedBusIds : undefined)
          : undefined;
        let diagnosedPermissionReason = '';
        let cachedGlobalDiag: DailyRecordPermissionDiagnostic | null = null;
        let repairedServerBus: BusUnit | null = null;
        let backendBlockedMsg = '';
        for (const rec of unsyncedCloud.slice(0, 40)) {
          if (inFlightCloudIdsRef.current.has(rec.id)) continue;
          const targetBus =
            repairedServerBus || resolveBusForRecord(rec, busesRef.current) || activeBusRef.current;
          const {record: enriched, canSyncToCloud} = enrichDailyRecordForSync({
            record: rec,
            targetBus,
            effectiveCompanyId,
            fallbackOwnerEmail: activeCompany?.ownerEmail,
            actorEmail,
            allowedBusIds: repairedServerBus ? [repairedServerBus.id] : driverAllowedBusIds,
            forceRebindDriverBus: isAuthenticatedDriver,
          });
          if (!canSyncToCloud) {
            continue;
          }
          eligibleTried += 1;
          inFlightCloudIdsRef.current.add(rec.id);
          try {
            const allowedEmails = buildRecordAllowedEmails(
              enriched,
              targetBus,
              accessGrantsRef.current,
              actorEmail,
              undefined,
              targetBus.companyOwnerEmail || activeCompany?.ownerEmail
            );
            await pushDailyRecordToFirestore(enriched, user.uid, allowedEmails, {createOnly: false});
            await markScanAuditSyncedForRecordLocal(rec.id).catch(() => {});
            const syncedRec: DailyRecord = {...enriched, syncedToCloud: true};
            pushedMap.set(rec.id, syncedRec);
            recentLocalRecordsRef.current.set(rec.id, syncedRec);
          } catch (flushErr) {
            const info = formatFirestoreSyncError(flushErr);
            let retriedOk = false;
            let recordDiag: DailyRecordPermissionDiagnostic | null = cachedGlobalDiag;
            let fallbackRecord = enriched;
            let fallbackAllowed = buildRecordAllowedEmails(
              enriched,
              targetBus,
              accessGrantsRef.current,
              actorEmail,
              undefined,
              targetBus.companyOwnerEmail || activeCompany?.ownerEmail
            );
            let fallbackBus = targetBus;
            let fallbackComp = effectiveCompanyId;

            if (info.isPermission) {
              if (!recordDiag) {
                recordDiag = await diagnoseDailyRecordSyncPermission({
                  record: enriched,
                  fallbackCompanyId: effectiveCompanyId,
                  pushError: flushErr,
                }).catch(() => null);
                if (isGlobalSyncBlocker(recordDiag)) {
                  cachedGlobalDiag = recordDiag;
                }
              }
              const diag = recordDiag;
              if (diag) {
                diagnosedPermissionReason = diag.reason || info.userMessage;
                const diagBusId = diag.serverAllowedBusIds?.find((id) => id && id !== '*');
                if (!repairedServerBus && diag.serverActiveBus && !diag.serverActiveBus.archived) {
                  repairedServerBus = diag.serverActiveBus;
                } else if (!repairedServerBus && diagBusId && diagBusId !== enriched.busId) {
                  repairedServerBus = await fetchServerBusById(diagBusId).catch(() => null);
                }
                const repairComp = diag.tokenCompanyId || effectiveCompanyId;
                const repairBus =
                  repairedServerBus && !repairedServerBus.archived ? repairedServerBus : targetBus;
                fallbackBus = repairBus;
                fallbackComp = repairComp;
                const needsNewIdForCollision = Boolean(diag.existingServerRecordMismatch);
                const canRepairAndRetry =
                  !diag.companySuspended &&
                  !diag.busArchived &&
                  !diag.rulesMismatchSuspected &&
                  Boolean(
                    needsNewIdForCollision ||
                      (repairedServerBus && !repairedServerBus.archived && repairedServerBus.id !== enriched.busId) ||
                      (repairComp && repairComp !== enriched.companyId)
                  );
                if (canRepairAndRetry) {
                  const candidateRec = needsNewIdForCollision
                    ? {...rec, id: generateSafeRecordId(rec.date, rec.time, rec.dni)}
                    : rec;
                  const repaired = enrichDailyRecordForSync({
                    record: candidateRec,
                    targetBus: repairBus,
                    effectiveCompanyId: repairComp,
                    fallbackOwnerEmail: activeCompany?.ownerEmail,
                    actorEmail,
                    allowedBusIds: repairBus?.id ? [repairBus.id] : diag.serverAllowedBusIds,
                    forceRebindDriverBus: true,
                  });
                  if (repaired.canSyncToCloud) {
                    const repairedAllowed = buildRecordAllowedEmails(
                      repaired.record,
                      repairBus,
                      accessGrantsRef.current,
                      actorEmail,
                      undefined,
                      repairBus.companyOwnerEmail || activeCompany?.ownerEmail
                    );
                    fallbackRecord = repaired.record;
                    fallbackAllowed = repairedAllowed;
                    try {
                      await pushDailyRecordToFirestore(
                        repaired.record,
                        user.uid,
                        repairedAllowed,
                        {createOnly: false}
                      );
                      await markScanAuditSyncedForRecordLocal(repaired.record.id).catch(() => {});
                      const syncedRec: DailyRecord = {...repaired.record, syncedToCloud: true};
                      if (syncedRec.id !== rec.id) {
                        recentLocalRecordsRef.current.delete(rec.id);
                        await deleteDailyRecordLocal(rec.id).catch(() => {});
                      }
                      pushedMap.set(rec.id, syncedRec);
                      recentLocalRecordsRef.current.set(syncedRec.id, syncedRec);
                      retriedOk = true;
                    } catch {
                      // fallback below handles remaining rejection
                    }
                  }
                }
              }
            }

            if (
              !retriedOk &&
              !info.isOffline &&
              !backendBlockedMsg &&
              !recordDiag?.companySuspended &&
              !recordDiag?.busArchived
            ) {
              let fb = await tryBackendRecordSyncFallback(fallbackRecord, fallbackAllowed);
              let committedRec = fallbackRecord;
              if (fb.status === 'conflict') {
                const reidRec = {...rec, id: generateSafeRecordId(rec.date, rec.time, rec.dni)};
                const reidEnriched = enrichDailyRecordForSync({
                  record: reidRec,
                  targetBus: fallbackBus,
                  effectiveCompanyId: fallbackComp,
                  fallbackOwnerEmail: activeCompany?.ownerEmail,
                  actorEmail,
                  allowedBusIds: fallbackBus?.id ? [fallbackBus.id] : recordDiag?.serverAllowedBusIds,
                  forceRebindDriverBus: true,
                });
                if (reidEnriched.canSyncToCloud) {
                  const reidAllowed = buildRecordAllowedEmails(
                    reidEnriched.record,
                    fallbackBus,
                    accessGrantsRef.current,
                    actorEmail,
                    undefined,
                    fallbackBus.companyOwnerEmail || activeCompany?.ownerEmail
                  );
                  committedRec = reidEnriched.record;
                  fb = await tryBackendRecordSyncFallback(committedRec, reidAllowed);
                }
              }
              if (fb.status === 'synced') {
                await markScanAuditSyncedForRecordLocal(committedRec.id).catch(() => {});
                const syncedRec: DailyRecord = {...committedRec, id: fb.syncedId || committedRec.id, syncedToCloud: true};
                if (syncedRec.id !== rec.id) {
                  recentLocalRecordsRef.current.delete(rec.id);
                  await deleteDailyRecordLocal(rec.id).catch(() => {});
                }
                pushedMap.set(rec.id, syncedRec);
                recentLocalRecordsRef.current.set(syncedRec.id, syncedRec);
                retriedOk = true;
                nonOfflineErrorMsg = '';
              } else if (fb.status === 'blocked') {
                backendBlockedMsg = fb.message;
                nonOfflineErrorMsg = fb.message;
              }
            }

            if (!retriedOk && !info.isOffline && !nonOfflineErrorMsg) {
              nonOfflineErrorMsg =
                backendBlockedMsg || diagnosedPermissionReason || recordDiag?.reason || info.userMessage;
            }
          } finally {
            inFlightCloudIdsRef.current.delete(rec.id);
          }
        }
        if (repairedServerBus && !repairedServerBus.archived) {
          await putBusLocal(repairedServerBus).catch(() => {});
          setBuses((prev) =>
            prev.some((b) => b.id === repairedServerBus!.id)
              ? prev.map((b) => (b.id === repairedServerBus!.id ? repairedServerBus! : b))
              : [...prev, repairedServerBus!]
          );
        }
        if (pushedMap.size > 0) {
          autoFlushPauseUntilRef.current = 0;
          await bulkPutDailyRecordsLocal([...pushedMap.values()]).catch(() => {});
          setRecords((prev) => prev.map((r) => pushedMap.get(r.id) || r));
        } else if (eligibleTried > 0) {
          autoFlushPauseUntilRef.current = Date.now() + 12000;
          if (nonOfflineErrorMsg && Date.now() - lastCloudWarnAtRef.current > 15_000) {
            lastCloudWarnAtRef.current = Date.now();
            showToast(nonOfflineErrorMsg, 'info');
          }
        }
      } finally {
        isCloudFlushingRef.current = false;
      }
    })();
  }, [
    loadingLocal,
    user,
    isCreator,
    claimRole,
    isAuthenticatedDriver,
    myGrant?.allowedBusIds,
    offlineCachedBusIds,
    isOnline,
    isSuspendedBlocked,
    mustChangePassword,
    records,
    buses,
    activeBus,
    effectiveCompanyId,
    activeCompany?.ownerEmail,
    accessGrants,
    showToast,
  ]);

  const handleSelectBus = async (busId: string) => {
    if (isSingleBusScoped) {
      const allowedId = visibleBuses[0]?.id;
      if (!allowedId || busId !== allowedId) return;
    }
    setActiveBusId(busId);
    await setMeta('active_bus_id', busId);
    const chosen = visibleBuses.find((b) => b.id === busId);
    if (chosen) {
      showToast(`Bus activo: ${chosen.plate} (${chosen.clientCompany})`, 'info');
    }
  };

  const handleSheetConfigUpdate = async (next: SheetConfig) => {
    setSheetConfig(next);
    await setMeta('sheet_config', next);
  };

  const performSignOut = async () => {
    await logout().catch(() => {});
    await clearSensitiveDataOnLogout().catch(() => {});
    await setMeta('last_auth_claims', null).catch(() => {});
    setOfflinePlanSnapshot(null);
    setOfflineCachedBusIds([]);
    setUser(null);
    setClaimRole(null);
    setClaimCompanyId(null);
    setCompanies([]);
    setCompanyDataLoaded(false);
    setAccessGrants([]);
    setMyGrant(null);
    setGrantLoaded(false);
    setAllPayments([]);
    setMyPayments([]);
    setAuditLogs([]);
    setMonthlyUsage([]);
    setAllGaritaSignatures([]);
    setRecords([]);
    setRoster([]);
    setCachedDniCount(0);
    setBuses([]);
    setActiveBusId('');
    setActiveTab('registro');
    setSheetConfig(DEFAULT_SHEET_CONFIG);
    setAuthExternalNotice(null);
    setCloudBusesLoaded(false);
    setEmpresaApisQuota(null);
    setDismissedApisBanner(false);
    creatorDefaultTabRef.current = false;
    empresaDefaultTabRef.current = false;
    initialBusCloudPushRef.current = false;
    showToast('Sesión cerrada y caché sensible limpiado.', 'info');
  };

  const handleGoogleSignOut = async () => {
    if (
      pendingSyncCount > 0 &&
      !mustChangePassword &&
      !requiresLegalAcceptance
    ) {
      setPendingConfirm({
        title: `Tienes ${pendingSyncCount} registro${pendingSyncCount === 1 ? '' : 's'} sin subir a la nube`,
        description: isOnline
          ? 'Los registros marcados como "Pendiente" aún viven solo en este celular. Al cerrar sesión, el sistema limpia los datos locales y esos pendientes se perderán si no los subes antes.'
          : 'Estás sin internet y tienes registros guardados solo en este celular. Si cierras sesión ahora, esos registros pendientes se borrarán.',
        details: isOnline
          ? [
              'Recomendación: toca "Cancelar" y luego "Sincronizar ahora" para subirlos antes de salir.',
              'Los registros que ya figuran como guardados en la nube no se pierden.',
            ]
          : [
              'Recomendación: toca "Cancelar", recupera conexión y sincroniza antes de cerrar sesión.',
              'Los registros que ya figuran como guardados en la nube no se pierden.',
            ],
        confirmLabel: 'Salir y borrar pendientes',
        destructive: true,
        onConfirm: () => performSignOut(),
      });
      return;
    }
    await performSignOut();
  };

  const handleCompleteForcedPasswordChange = async (newPassword: string) => {
    await updateCurrentUserPassword(newPassword);
    await completeForcedPasswordChange();
    setCompanies((prev) =>
      prev.map((c) => (c.id === ownedCompany?.id ? {...c, mustChangePassword: false} : c))
    );
    setMyGrant((prev) => (prev ? {...prev, mustChangePassword: false} : prev));
    if (user) {
      await readCurrentUserClaims(user, true).catch(() => {});
    }
    showToast('Contraseña actualizada. ¡Bienvenido a KRONOS!', 'ok');
  };

  const handleVerifySuspendedAccount = async () => {
    if (!user || !isOnline) {
      showToast('Conéctate a internet para verificar tu estado.', 'info');
      return;
    }
    setVerifyingAccount(true);
    try {
      const updated = await readCurrentUserClaims(user, true);
      setClaimRole(updated.role);
      setClaimCompanyId(updated.companyId);
      showToast('Estado verificado con el servidor.', 'info');
    } catch {
      showToast('No se pudo verificar el estado en este momento.', 'err');
    } finally {
      setVerifyingAccount(false);
    }
  };

  const persistBusUpdate = async (
    savedBus: BusUnit,
    options?: {
      makeActive?: boolean;
      action?: 'CREATED' | 'EDITED';
      changedFields?: string[];
    }
  ) => {
    if (isCreator) {
      throw new Error('El Creador opera en solo lectura sobre las unidades.');
    }
    if (isAuthenticatedDriver && (savedBus.id === 'placeholder_empty' || !canEditBus(savedBus))) {
      throw new Error('Solo puedes modificar los datos operativos de tu bus asignado.');
    }
    const currentUserEmail = (user?.email || '').trim().toLowerCase();
    const taggedBus: BusUnit = {
      ...savedBus,
      ownerUid: savedBus.ownerUid || user?.uid || '',
      companyId: savedBus.companyId || effectiveCompanyId || undefined,
      companyOwnerEmail:
        savedBus.companyOwnerEmail ||
        activeCompany?.ownerEmail ||
        (isEmpresaOwner ? currentUserEmail : undefined),
      driverEmail: (savedBus.driverEmail || currentUserEmail).toLowerCase(),
      creatorEmail: (savedBus.creatorEmail || currentUserEmail || '').toLowerCase(),
    };

    if (user && isOnline && !isSuspendedBlocked) {
      await syncBusToFirestore(taggedBus, user.uid, accessGrants, {
        actorEmail: currentUserEmail,
        actorRole: currentAuditRole,
        companyId: taggedBus.companyId,
        companyOwnerEmail: taggedBus.companyOwnerEmail,
        action: options?.action,
        changedFields: options?.changedFields,
        onlyDriverEditableFields: isAuthenticatedDriver,
      });
    }

    await putBusLocal(taggedBus);
    setBuses((prev) => {
      const exists = prev.some((b) => b.id === taggedBus.id);
      return exists ? prev.map((b) => (b.id === taggedBus.id ? taggedBus : b)) : [...prev, taggedBus];
    });
    if (options?.makeActive !== false && !taggedBus.archived) {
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
      capacity?: number;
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
      throw new Error('Solo la Empresa puede crear nuevas unidades.');
    }
    const existing = realEditingId ? buses.find((b) => b.id === realEditingId) : undefined;
    if (realEditingId && (!existing || !canEditBus(existing))) {
      throw new Error('No tienes permisos para editar esta unidad.');
    }

    const currentUserEmail = (user?.email || '').trim().toLowerCase();
    const resolvedDriverEmail = (data.driverEmail || existing?.driverEmail || '').trim().toLowerCase();
    const newBusId = `bus_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    const nextBus: BusUnit = {
      id: existing?.id || newBusId,
      plate: data.plate,
      vehicleType: data.vehicleType ?? existing?.vehicleType ?? 'Bus',
      capacity: data.capacity ?? existing?.capacity ?? 48,
      driverName: data.driverName,
      driverDni: data.driverDni ?? existing?.driverDni ?? '',
      driverLicense: data.driverLicense ?? existing?.driverLicense ?? '',
      driverEmail: resolvedDriverEmail,
      creatorEmail: existing?.creatorEmail || currentUserEmail || '',
      companyId: existing?.companyId || effectiveCompanyId || undefined,
      companyOwnerEmail:
        existing?.companyOwnerEmail ||
        activeCompany?.ownerEmail ||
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
      archived: existing?.archived || false,
      createdAt: existing?.createdAt || new Date().toISOString(),
    };

    await persistBusUpdate(nextBus, {
      makeActive: true,
      action: existing ? 'EDITED' : 'CREATED',
      changedFields: existing ? ['unidad'] : ['alta_bus'],
    });
    showToast(`Bus ${nextBus.plate} guardado correctamente.`, 'ok');
  };

  const handleArchiveBus = (bus: BusUnit) => {
    if (!effectivePermissions.canManageBuses || !isEmpresaOwner) {
      showToast('Solo la Empresa puede archivar buses.', 'err');
      return;
    }
    if (!isOnline) {
      showToast(
        'Necesitas conexión a internet para archivar el bus y desactivar a sus choferes.',
        'err'
      );
      return;
    }
    const isLastActiveBus = visibleBuses.length <= 1;
    setPendingConfirm({
      title: `Archivar bus ${bus.plate}`,
      description: `El bus ${bus.plate} pasará a Buses archivados durante 28 días (solo lectura para el dueño, invisible para choferes). Se desactivarán los choferes exclusivos de esta unidad y restaurar el bus NO los reactivará.${
        isLastActiveBus ? ' Nota: es tu último bus activo actual.' : ''
      }`,
      confirmLabel: 'Archivar bus',
      destructive: true,
      onConfirm: async () => {
        try {
          const result = await archiveBusAccount(bus.id);
          const archivedBus: BusUnit = {
            ...bus,
            archived: true,
            archivedAtMs: result.archivedAtMs,
            archivedByUid: user?.uid,
            purgeAtMs: result.purgeAtMs,
          };
          await putBusLocal(archivedBus);
          setBuses((prev) => prev.map((b) => (b.id === bus.id ? archivedBus : b)));

          if (result.deactivatedDriverUids.length > 0) {
            const deactivatedSet = new Set(result.deactivatedDriverUids);
            setAccessGrants((prev) =>
              prev.map((g) => {
                const key = g.uid || g.id;
                return key && deactivatedSet.has(key)
                  ? {...g, active: false, status: 'DISABLED'}
                  : g;
              })
            );
          }

          if (activeBusId === bus.id) {
            const next = visibleBuses.find((b) => b.id !== bus.id);
            if (next) {
              setActiveBusId(next.id);
              await setMeta('active_bus_id', next.id);
            } else {
              setActiveBusId('');
              await setMeta('active_bus_id', '');
            }
          }

          const driverInfo =
            result.deactivatedDriverUids.length > 0
              ? ` y ${result.deactivatedDriverUids.length} chofer(es) desactivado(s)`
              : '';
          showToast(`Bus ${bus.plate} archivado por 28 días${driverInfo}.`, 'info');
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'No se pudo archivar el bus.', 'err');
        }
      },
    });
  };

  const handleRestoreBus = async (bus: BusUnit) => {
    if (!effectivePermissions.canManageBuses || !isEmpresaOwner) {
      showToast('Solo la Empresa puede restaurar buses.', 'err');
      return;
    }
    if (!isOnline) {
      showToast('Necesitas conexión a internet para restaurar el bus.', 'err');
      return;
    }
    try {
      const result = await restoreBusAccount(bus.id);
      const restoredBus: BusUnit = {
        ...bus,
        archived: false,
        archivedAtMs: undefined,
        archivedByUid: undefined,
        purgeAtMs: undefined,
      };
      await putBusLocal(restoredBus);
      setBuses((prev) => prev.map((b) => (b.id === bus.id ? restoredBus : b)));
      if (bus.companyId) {
        setCompanies((prev) =>
          prev.map((c) =>
            c.id === bus.companyId ? {...c, picoBusesCiclo: result.picoBusesCiclo} : c
          )
        );
      }
      showToast(
        `Bus ${bus.plate} restaurado. Los choferes anteriores permanecen desactivados.`,
        'ok'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo restaurar el bus.', 'err');
    }
  };

  const handlePermanentDeleteBus = (bus: BusUnit) => {
    if (!isEmpresaOwner || isCreator) {
      showToast('Solo el dueño de la empresa puede eliminar definitivamente un bus.', 'err');
      return;
    }
    if (!isOnline) {
      showToast('Necesitas conexión a internet para eliminar definitivamente el bus.', 'err');
      return;
    }
    setPendingConfirm({
      title: `Eliminar definitivamente bus ${bus.plate}`,
      description: `Acción irreversible: se eliminarán el bus ${bus.plate}, todos sus registros de embarque, hojas de garita, auditorías de escaneo y las cuentas de chofer exclusivas de esta unidad. Exporta el historial a Excel antes si lo necesitas.`,
      confirmLabel: 'Sí, eliminar definitivamente',
      destructive: true,
      onConfirm: async () => {
        try {
          const result = await permanentlyDeleteBusAccount(bus.id);
          await deleteBusDataLocal(bus.id, bus.plate);

          setBuses((prev) => prev.filter((b) => b.id !== bus.id));
          setRecords((prev) =>
            prev.filter((r) =>
              r.busId ? r.busId !== bus.id : r.plate.toUpperCase() !== bus.plate.toUpperCase()
            )
          );
          setAllGaritaSignatures((prev) => prev.filter((s) => s.busId !== bus.id));
          setAccessGrants((prev) =>
            prev
              .filter((g) => {
                if (g.role !== 'chofer') return true;
                const allowed = g.allowedBusIds.filter((id) => id && id !== bus.id);
                return !(g.allowedBusIds.includes(bus.id) && allowed.length === 0);
              })
              .map((g) =>
                g.role === 'chofer' && g.allowedBusIds.includes(bus.id)
                  ? {...g, allowedBusIds: g.allowedBusIds.filter((id) => id !== bus.id)}
                  : g
              )
          );

          if (activeBusId === bus.id) {
            const next = visibleBuses.find((b) => b.id !== bus.id);
            setActiveBusId(next ? next.id : '');
            await setMeta('active_bus_id', next ? next.id : '');
          }

          showToast(
            `Bus ${bus.plate} eliminado definitivamente (${result.deletedRecords} registro(s), ${result.deletedDrivers} chofer(es)).`,
            'ok'
          );
        } catch (err) {
          showToast(
            err instanceof Error ? err.message : 'No se pudo eliminar definitivamente el bus.',
            'err'
          );
        }
      },
    });
  };

  const handleExportArchivedBusExcel = async (bus: BusUnit) => {
    if (!effectiveBillingState.canExport && !isCreator) {
      showToast(
        isAuthenticatedDriver
          ? 'Exportación no disponible. Avisa al administrador.'
          : 'Exportación pausada por vencimiento prolongado. Reporta tu pago en Ajustes > Mi cuota y pagos.',
        'err'
      );
      return;
    }
    try {
      const busRecords = visibleRecords
        .filter((r) =>
          r.busId ? r.busId === bus.id : r.plate.toUpperCase() === bus.plate.toUpperCase()
        )
        .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
      const dates = busRecords.map((r) => r.date).filter(Boolean).sort();
      const fromDate = dates[0] || todayStr;
      const toDate = dates[dates.length - 1] || todayStr;
      await exportHistoryToExcel(busRecords, `${bus.plate} (Archivado)`, fromDate, toDate);
      showToast(`Historial Excel del bus ${bus.plate} descargado.`, 'ok');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo exportar el historial a Excel.',
        'err'
      );
    }
  };

  const handleExportCompanyExcel = async () => {
    if (!effectiveBillingState.canExport && !isCreator) {
      showToast(
        'Exportación pausada por vencimiento prolongado. Reporta tu pago en Mi cuota y pagos para habilitarla.',
        'err'
      );
      return;
    }
    try {
      const sorted = [...visibleRecords].sort((a, b) =>
        `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)
      );
      const dates = sorted.map((r) => r.date).filter(Boolean).sort();
      const fromDate = dates[0] || todayStr;
      const toDate = dates[dates.length - 1] || todayStr;
      const label = ownedCompany?.companyName || activeBus.clientCompany || 'Empresa';
      await exportHistoryToExcel(sorted, label, fromDate, toDate);
      showToast(`Datos completos exportados (${sorted.length} registros).`, 'ok');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo exportar los datos de la empresa.',
        'err'
      );
    }
  };

  const handleActivateOnlineTransfer = async () => {
    const nextConfig: SheetConfig = {...sheetConfig, autoSyncOnScan: true};
    await handleSheetConfigUpdate(nextConfig);

    if (!isOnline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      const pendingNow = pendingSyncCountRef.current;
      showToast(
        pendingNow > 0
          ? `Sin señal de internet: ${pendingNow} registro(s) guardado(s) en el celular subirán solos apenas vuelva la señal.`
          : 'Transferencia ACTIVADA en espera: apenas tengas internet se subirán los datos pendientes.',
        'info'
      );
      return;
    }

    if (!user) {
      showToast('Inicia sesión con internet para subir los registros pendientes a la nube.', 'err');
      return;
    }

    if (isSuspendedBlocked) {
      showToast(
        'Cuenta o unidad suspendida temporalmente; regulariza el acceso antes de subir datos.',
        'err'
      );
      return;
    }

    setManualTransferring(true);
    autoFlushPauseUntilRef.current = 0;
    try {
      // Esperar brevemente si hay una subida automática en curso para no omitir registros en vuelo
      let waitSteps = 0;
      while (
        (isCloudFlushingRef.current ||
          isReconnectSyncingRef.current ||
          inFlightCloudIdsRef.current.size > 0) &&
        waitSteps < 18
      ) {
        await new Promise((resolve) => setTimeout(resolve, 200));
        waitSteps += 1;
      }

      if (!isCreator && visibleBuses.length > 0 && !isAuthenticatedDriver) {
        await syncAllBusesToFirestore(visibleBuses, user.uid, accessGrantsRef.current).catch(
          () => {}
        );
      }

      let syncedCloudCount = 0;
      let failedCloudCount = 0;
      let completedNamesCount = 0;
      let firstCloudError = '';
      const updatedMap = new Map<string, DailyRecord>();

      if (!isCreator) {
        const refreshedClaims = await readCurrentUserClaims(user, true).catch(() => null);
        if (refreshedClaims?.role && refreshedClaims.role !== claimRole) {
          setClaimRole(refreshedClaims.role);
        }
        if (refreshedClaims?.companyId && refreshedClaims.companyId !== claimCompanyId) {
          setClaimCompanyId(refreshedClaims.companyId);
        }

        const effectiveSyncCompanyId = refreshedClaims?.companyId || effectiveCompanyId;
        const actorEmail = (user.email || '').toLowerCase();
        const latestRecords = recordsRef.current;
        const unsyncedCloud = latestRecords
          .filter((r) => !r.syncedToCloud)
          .sort(
            (a, b) =>
              `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`) ||
              (a.updatedAtMs || 0) - (b.updatedAtMs || 0)
          );
        const driverAllowedBusIds = isAuthenticatedDriver
          ? myGrant?.allowedBusIds ??
            (offlineCachedBusIds.length > 0 ? offlineCachedBusIds : undefined)
          : undefined;
        let cachedGlobalDiag: DailyRecordPermissionDiagnostic | null = null;
        let repairedServerBus: BusUnit | null = null;
        let backendBlockedMsg = '';

        for (const rec of unsyncedCloud) {
          let workingRec = rec;
          const needsLookup =
            Boolean(workingRec.pendingLookup) ||
            /^PENDIENTE DE DATOS/i.test(String(workingRec.fullName || '').trim());
          if (needsLookup && /^\d{8}$/.test(workingRec.dni)) {
            try {
              const lookup = await resolveDniZeroToken(workingRec.dni, rosterRef.current, true);
              if (lookup.found && lookup.fullName && !lookup.fullName.startsWith('PENDIENTE')) {
                workingRec = {
                  ...workingRec,
                  fullName: lookup.fullName,
                  pendingLookup: false,
                  tokenSpent: workingRec.tokenSpent || lookup.tokenSpent,
                  updatedAtMs: Date.now(),
                };
                completedNamesCount += 1;
              }
            } catch {
              // continuar con subida del registro con datos actuales
            }
          }

          if (inFlightCloudIdsRef.current.has(workingRec.id)) {
            failedCloudCount += 1;
            if (!firstCloudError) {
              firstCloudError = 'Hay una subida en curso; intenta de nuevo en unos segundos.';
            }
            continue;
          }

          const targetBus =
            repairedServerBus ||
            resolveBusForRecord(workingRec, busesRef.current) ||
            activeBusRef.current;
          const {record: enriched, canSyncToCloud, missingReason} = enrichDailyRecordForSync({
            record: workingRec,
            targetBus,
            effectiveCompanyId: effectiveSyncCompanyId,
            fallbackOwnerEmail: activeCompany?.ownerEmail,
            actorEmail,
            allowedBusIds: repairedServerBus
              ? [repairedServerBus.id]
              : driverAllowedBusIds,
            forceRebindDriverBus: isAuthenticatedDriver,
          });

          if (!canSyncToCloud) {
            failedCloudCount += 1;
            if (!firstCloudError && missingReason) {
              firstCloudError = missingReason;
            }
            continue;
          }

          const allowedEmails = buildRecordAllowedEmails(
            enriched,
            targetBus,
            accessGrantsRef.current,
            actorEmail,
            undefined,
            targetBus.companyOwnerEmail || activeCompany?.ownerEmail
          );

          inFlightCloudIdsRef.current.add(enriched.id);
          try {
            await pushDailyRecordToFirestore(enriched, user.uid, allowedEmails, {
              createOnly: false,
            });
            await markScanAuditSyncedForRecordLocal(enriched.id).catch(() => {});
            const syncedRecord: DailyRecord = {...enriched, syncedToCloud: true};
            updatedMap.set(workingRec.id, syncedRecord);
            recentLocalRecordsRef.current.set(syncedRecord.id, syncedRecord);
          } catch (pushErr) {
            const info = formatFirestoreSyncError(pushErr);
            let retriedOk = false;
            let recordDiag: DailyRecordPermissionDiagnostic | null = cachedGlobalDiag;
            let fallbackRecord = enriched;
            let fallbackAllowed = allowedEmails;
            let fallbackBus = targetBus;
            let fallbackComp = effectiveSyncCompanyId;

            if (info.isPermission) {
              if (!recordDiag) {
                recordDiag = await diagnoseDailyRecordSyncPermission({
                  record: enriched,
                  fallbackCompanyId: effectiveSyncCompanyId,
                  pushError: pushErr,
                }).catch(() => null);
                if (isGlobalSyncBlocker(recordDiag)) {
                  cachedGlobalDiag = recordDiag;
                }
              }
              const diag = recordDiag;
              if (diag) {
                const diagBusId = diag.serverAllowedBusIds?.find((id) => id && id !== '*');
                if (!repairedServerBus && diag.serverActiveBus && !diag.serverActiveBus.archived) {
                  repairedServerBus = diag.serverActiveBus;
                } else if (!repairedServerBus && diagBusId && diagBusId !== enriched.busId) {
                  repairedServerBus = await fetchServerBusById(diagBusId).catch(() => null);
                }

                const repairComp = diag.tokenCompanyId || effectiveSyncCompanyId;
                const repairBus =
                  repairedServerBus && !repairedServerBus.archived ? repairedServerBus : targetBus;
                fallbackBus = repairBus;
                fallbackComp = repairComp;
                const needsNewIdForCollision = Boolean(diag.existingServerRecordMismatch);
                const canRepairAndRetry =
                  !diag.companySuspended &&
                  !diag.busArchived &&
                  !diag.rulesMismatchSuspected &&
                  Boolean(
                    needsNewIdForCollision ||
                      (repairedServerBus && !repairedServerBus.archived && repairedServerBus.id !== enriched.busId) ||
                      (repairComp && repairComp !== enriched.companyId)
                  );

                if (canRepairAndRetry) {
                  const candidateRec = needsNewIdForCollision
                    ? {
                        ...workingRec,
                        id: generateSafeRecordId(workingRec.date, workingRec.time, workingRec.dni),
                      }
                    : workingRec;
                  const repaired = enrichDailyRecordForSync({
                    record: candidateRec,
                    targetBus: repairBus,
                    effectiveCompanyId: repairComp,
                    fallbackOwnerEmail: activeCompany?.ownerEmail,
                    actorEmail,
                    allowedBusIds: repairBus?.id ? [repairBus.id] : diag.serverAllowedBusIds,
                    forceRebindDriverBus: true,
                  });
                  if (repaired.canSyncToCloud) {
                    const repairedAllowed = buildRecordAllowedEmails(
                      repaired.record,
                      repairBus,
                      accessGrantsRef.current,
                      actorEmail,
                      undefined,
                      repairBus.companyOwnerEmail || activeCompany?.ownerEmail
                    );
                    fallbackRecord = repaired.record;
                    fallbackAllowed = repairedAllowed;
                    try {
                      await pushDailyRecordToFirestore(
                        repaired.record,
                        user.uid,
                        repairedAllowed,
                        {createOnly: false}
                      );
                      await markScanAuditSyncedForRecordLocal(repaired.record.id).catch(() => {});
                      const syncedRecord: DailyRecord = {...repaired.record, syncedToCloud: true};
                      if (syncedRecord.id !== workingRec.id) {
                        recentLocalRecordsRef.current.delete(workingRec.id);
                        await deleteDailyRecordLocal(workingRec.id).catch(() => {});
                      }
                      updatedMap.set(workingRec.id, syncedRecord);
                      recentLocalRecordsRef.current.set(syncedRecord.id, syncedRecord);
                      retriedOk = true;
                    } catch (retryErr) {
                      if (!firstCloudError) {
                        firstCloudError =
                          diag.reason || formatFirestoreSyncError(retryErr).userMessage;
                      }
                    }
                  }
                } else if (!firstCloudError && diag.reason) {
                  firstCloudError = diag.reason;
                }
              }
            }

            if (
              !retriedOk &&
              !info.isOffline &&
              !backendBlockedMsg &&
              !recordDiag?.companySuspended &&
              !recordDiag?.busArchived
            ) {
              let fb = await tryBackendRecordSyncFallback(fallbackRecord, fallbackAllowed);
              let committedRec = fallbackRecord;
              if (fb.status === 'conflict') {
                const reidRec = {
                  ...workingRec,
                  id: generateSafeRecordId(workingRec.date, workingRec.time, workingRec.dni),
                };
                const reidEnriched = enrichDailyRecordForSync({
                  record: reidRec,
                  targetBus: fallbackBus,
                  effectiveCompanyId: fallbackComp,
                  fallbackOwnerEmail: activeCompany?.ownerEmail,
                  actorEmail,
                  allowedBusIds: fallbackBus?.id ? [fallbackBus.id] : recordDiag?.serverAllowedBusIds,
                  forceRebindDriverBus: true,
                });
                if (reidEnriched.canSyncToCloud) {
                  const reidAllowed = buildRecordAllowedEmails(
                    reidEnriched.record,
                    fallbackBus,
                    accessGrantsRef.current,
                    actorEmail,
                    undefined,
                    fallbackBus.companyOwnerEmail || activeCompany?.ownerEmail
                  );
                  committedRec = reidEnriched.record;
                  fb = await tryBackendRecordSyncFallback(committedRec, reidAllowed);
                }
              }
              if (fb.status === 'synced') {
                await markScanAuditSyncedForRecordLocal(committedRec.id).catch(() => {});
                const syncedRecord: DailyRecord = {
                  ...committedRec,
                  id: fb.syncedId || committedRec.id,
                  syncedToCloud: true,
                };
                if (syncedRecord.id !== workingRec.id) {
                  recentLocalRecordsRef.current.delete(workingRec.id);
                  await deleteDailyRecordLocal(workingRec.id).catch(() => {});
                }
                updatedMap.set(workingRec.id, syncedRecord);
                recentLocalRecordsRef.current.set(syncedRecord.id, syncedRecord);
                retriedOk = true;
                firstCloudError = '';
              } else if (fb.status === 'blocked') {
                backendBlockedMsg = fb.message;
                if (!firstCloudError) firstCloudError = fb.message;
              }
            }

            if (!retriedOk) {
              failedCloudCount += 1;
              if (!firstCloudError) {
                firstCloudError = backendBlockedMsg || recordDiag?.reason || info.userMessage;
              }
            }
          } finally {
            inFlightCloudIdsRef.current.delete(enriched.id);
          }
        }

        if (repairedServerBus && !repairedServerBus.archived) {
          await putBusLocal(repairedServerBus).catch(() => {});
          setBuses((prev) =>
            prev.some((b) => b.id === repairedServerBus!.id)
              ? prev.map((b) => (b.id === repairedServerBus!.id ? repairedServerBus! : b))
              : [...prev, repairedServerBus!]
          );
        }

        if (updatedMap.size > 0) {
          syncedCloudCount = updatedMap.size;
          await bulkPutDailyRecordsLocal([...updatedMap.values()]).catch(() => {});
          setRecords((prev) => prev.map((r) => updatedMap.get(r.id) || r));
        }

        if (garitaSignatures.driver || garitaSignatures.garita || garitaSignatures.returnReceipt) {
          const sigPayload: GaritaSignatures = {
            ...garitaSignatures,
            companyId:
              garitaSignatures.companyId ||
              activeBusRef.current.companyId ||
              effectiveCompanyId ||
              undefined,
            companyOwnerEmail:
              garitaSignatures.companyOwnerEmail ||
              activeBusRef.current.companyOwnerEmail ||
              activeCompany?.ownerEmail,
            plate: garitaSignatures.plate || activeBusRef.current.plate,
            clientCompany: garitaSignatures.clientCompany || activeBusRef.current.clientCompany,
            route: garitaSignatures.route || activeBusRef.current.route,
            driverName: garitaSignatures.driverName || activeBusRef.current.driverName,
            garitaCheckpoint:
              garitaSignatures.garitaCheckpoint ||
              activeBusRef.current.garitaCheckpoint ||
              'Garita Principal',
            garitaControlTime:
              garitaSignatures.garitaControlTime || activeBusRef.current.garitaDepartureTime || '',
            manualDepartureTime:
              garitaSignatures.manualDepartureTime ||
              activeBusRef.current.garitaManualDepartureTime ||
              '',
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
              route: activeBusRef.current.route,
              plate: activeBusRef.current.plate,
              driverName: activeBusRef.current.driverName,
              driverEmail: activeBusRef.current.driverEmail,
              company: activeBusRef.current.clientCompany,
              syncedToSheets: false,
              tokenSpent: false,
            },
            activeBusRef.current,
            accessGrantsRef.current,
            actorEmail,
            undefined,
            activeBusRef.current.companyOwnerEmail || activeCompany?.ownerEmail
          );
          await pushGaritaSignaturesToFirestore(sigPayload, user.uid, sigAllowed).catch((sigErr) => {
            if (!firstCloudError) {
              firstCloudError = formatFirestoreSyncError(sigErr).userMessage;
            }
          });
        }
      }

      const remainingAfter = recordsRef.current.filter(
        (r) => !r.syncedToCloud && !updatedMap.has(r.id)
      ).length;

      if (failedCloudCount > 0) {
        showToast(
          `Se subieron ${syncedCloudCount} registro(s), pero ${failedCloudCount} siguen pendientes (${firstCloudError || 'revisa tu conexión'}).`,
          'err'
        );
      } else if (remainingAfter > 0) {
        showToast(
          `Aún quedan ${remainingAfter} registro(s) pendientes por confirmar. Intenta sincronizar nuevamente en unos segundos.`,
          'info'
        );
      } else {
        const extraLookup =
          completedNamesCount > 0 ? ` y ${completedNamesCount} nombre(s) completado(s)` : '';
        showToast(
          syncedCloudCount > 0
            ? `Sincronización en nube completada (${syncedCloudCount} registro(s)${extraLookup}).`
            : 'Sincronización en nube al día.',
          'ok'
        );
      }
    } catch (err) {
      showToast(formatFirestoreSyncError(err).userMessage, 'err');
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
      showToast(err instanceof Error ? err.message : 'No se pudo exportar el respaldo.', 'err');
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
      showToast(err instanceof Error ? err.message : 'Archivo de respaldo inválido.', 'err');
    }
  };

  const markClosedGaritaAsCorrected = async (
    busId: string,
    dateStr: string,
    tripNumber: number | undefined,
    reasonSummary: string
  ) => {
    if (!busId || busId === 'placeholder_empty') return;
    const tripNo = tripNumber ?? 1;
    const existingSig =
      allGaritaSignatures.find(
        (s) => s.busId === busId && s.date === dateStr && (s.tripNumber ?? 1) === tripNo
      ) ||
      (garitaSignatures.busId === busId &&
      garitaSignatures.date === dateStr &&
      (garitaSignatures.tripNumber ?? 1) === tripNo
        ? garitaSignatures
        : undefined);

    if (
      !existingSig ||
      !(existingSig.driver || existingSig.garita || existingSig.returnReceipt)
    ) {
      return;
    }

    const nowMs = Date.now();
    const actorEmail = (user?.email || '').toLowerCase() || 'usuario';
    const targetBus = buses.find((b) => b.id === busId) || activeBus;
    const updatedSig: GaritaSignatures = {
      ...existingSig,
      tripNumber: tripNo,
      corrected: true,
      correctedAtMs: nowMs,
      correctedByEmail: actorEmail,
    };

    await putGaritaSignaturesLocal(updatedSig).catch(() => {});
    if (
      activeBus.id === busId &&
      todayStr === dateStr &&
      activeTripNumber === tripNo
    ) {
      setGaritaSignatures(updatedSig);
    }
    const refreshedAll = await getAllGaritaSignaturesLocal().catch(() => [] as GaritaSignatures[]);
    if (refreshedAll.length > 0) {
      setAllGaritaSignatures(refreshedAll);
    } else {
      setAllGaritaSignatures((prev) =>
        prev.map((s) =>
          s.busId === busId && s.date === dateStr && (s.tripNumber ?? 1) === tripNo
            ? updatedSig
            : s
        )
      );
    }

    if (user && isOnline && !isSuspendedBlocked) {
      const sigAllowed = buildRecordAllowedEmails(
        {
          id: updatedSig.busId,
          companyId: updatedSig.companyId || targetBus.companyId || effectiveCompanyId || undefined,
          companyOwnerEmail:
            updatedSig.companyOwnerEmail ||
            targetBus.companyOwnerEmail ||
            activeCompany?.ownerEmail,
          busId: updatedSig.busId,
          date: updatedSig.date,
          time: '00:00:00',
          mode: 'ingreso_manana',
          dni: '00000000',
          fullName: 'GARITA',
          workerStatus: 'LABORANDO',
          route: targetBus.route,
          plate: targetBus.plate,
          driverName: targetBus.driverName,
          driverEmail: targetBus.driverEmail,
          company: targetBus.clientCompany,
          syncedToSheets: false,
          tokenSpent: false,
        },
        targetBus,
        accessGrants,
        actorEmail,
        undefined,
        targetBus.companyOwnerEmail || activeCompany?.ownerEmail
      );
      pushGaritaSignaturesToFirestore(updatedSig, user.uid, sigAllowed).catch(() => {});
      recordBusAuditEvent({
        busId,
        targetType: 'garita_signature',
        targetId: updatedSig.key || `${busId}__${dateStr}`,
        action: 'EDITED',
        changedFields: ['corrected'],
        summary: reasonSummary,
        actorUid: user.uid,
        actorEmail: actorEmail || 'usuario',
        actorRole: currentAuditRole,
        companyId: updatedSig.companyId || targetBus.companyId || effectiveCompanyId || undefined,
        companyOwnerEmail:
          updatedSig.companyOwnerEmail || targetBus.companyOwnerEmail || activeCompany?.ownerEmail,
        allowedEmails: sigAllowed,
      }).catch(() => {});
      logAuditAction({
        quien: actorEmail,
        actorUid: user.uid,
        actorRole: currentAuditRole,
        companyId: updatedSig.companyId || targetBus.companyId || effectiveCompanyId || undefined,
        accion: 'GARITA_CORREGIDA',
        objetivo: targetBus.plate || busId,
        detalle: reasonSummary,
      }).catch(() => {});
    }
  };

  const handleSaveSignature = async (
    party: 'driver' | 'garita',
    sig: GaritaPartySignature,
    meta?: {garitaControlTime?: string; manualDepartureTime?: string; dateStr?: string; tripNumber?: number}
  ) => {
    if (isCreator) {
      showToast('El Creador tiene acceso de solo lectura.', 'err');
      return;
    }
    const targetDate = meta?.dateStr || todayStr;
    const targetTripNumber =
      typeof meta?.tripNumber === 'number' && meta.tripNumber >= 1
        ? meta.tripNumber
        : activeTripNumber;
    const baseSignatures =
      allGaritaSignatures.find(
        (s) =>
          s.busId === activeBus.id &&
          s.date === targetDate &&
          (s.tripNumber ?? 1) === targetTripNumber
      ) ||
      (garitaSignatures.busId === activeBus.id &&
      garitaSignatures.date === targetDate &&
      (garitaSignatures.tripNumber ?? 1) === targetTripNumber
        ? garitaSignatures
        : {busId: activeBus.id, date: targetDate, tripNumber: targetTripNumber});
    const activeTripLabel = (
      tripLabelsByBusDate[`${activeBus.id}__${targetDate}`]?.[targetTripNumber] || ''
    ).trim();
    const passengerCount = buildGaritaRows(
      visibleRecords,
      targetDate,
      activeBus.id,
      activeBus.plate,
      targetTripNumber
    ).length;
    const stampedControlTime = meta?.garitaControlTime || getDeviceHhMm();
    const stampedDepartureTime =
      meta?.manualDepartureTime ?? activeBus.garitaManualDepartureTime ?? '';
    const wasAlreadyClosed = Boolean(
      baseSignatures.driver || baseSignatures.garita || baseSignatures.returnReceipt
    );
    const actorEmail = (user?.email || '').toLowerCase();
    const updated: GaritaSignatures = {
      ...baseSignatures,
      companyId: activeBus.companyId || effectiveCompanyId || baseSignatures.companyId,
      companyOwnerEmail:
        activeBus.companyOwnerEmail ||
        activeCompany?.ownerEmail ||
        baseSignatures.companyOwnerEmail,
      busId: activeBus.id,
      date: targetDate,
      tripNumber: targetTripNumber,
      tripLabel: activeTripLabel || baseSignatures.tripLabel,
      plate: activeBus.plate,
      clientCompany: activeBus.clientCompany,
      route: activeBus.route,
      driverName: activeBus.driverName,
      garitaCheckpoint: activeBus.garitaCheckpoint || 'Garita Principal',
      garitaControlTime: stampedControlTime,
      manualDepartureTime: stampedDepartureTime,
      passengerCount,
      ...(wasAlreadyClosed
        ? {
            corrected: true,
            correctedAtMs: Date.now(),
            correctedByEmail: actorEmail || 'usuario',
          }
        : {}),
      [party]: sig,
    };
    await putGaritaSignaturesLocal(updated);
    if (targetDate === todayStr && targetTripNumber === activeTripNumber) {
      setGaritaSignatures(updated);
    }
    const refreshedAll = await getAllGaritaSignaturesLocal().catch(() => [] as GaritaSignatures[]);
    setAllGaritaSignatures(refreshedAll);

    showToast(
      `Firma digital ${party === 'driver' ? 'del Conductor' : 'de Garita'} registrada correctamente.`,
      'ok'
    );

    if (user && isOnline && !isSuspendedBlocked) {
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
        activeBus.companyOwnerEmail || activeCompany?.ownerEmail
      );
      pushGaritaSignaturesToFirestore(updated, user.uid, sigAllowed)
        .then(() => {
          if (activeBus.id !== 'placeholder_empty') {
            recordBusAuditEvent({
              busId: activeBus.id,
              targetType: 'garita_signature',
              targetId: updated.key || `${activeBus.id}__${targetDate}`,
              action: 'EDITED',
              changedFields: [
                party === 'driver' ? 'firma_conductor' : 'firma_garita',
                'garitaControlTime',
                'manualDepartureTime',
                ...(wasAlreadyClosed ? ['corrected'] : []),
              ],
              summary: `Firma de garita (${party === 'driver' ? 'Conductor' : 'Garita'}) · Viaje ${targetTripNumber} (${targetDate})`,
              actorUid: user.uid,
              actorEmail: actorEmail || 'usuario',
              actorRole: currentAuditRole,
              companyId: updated.companyId,
              companyOwnerEmail: updated.companyOwnerEmail,
              allowedEmails: sigAllowed,
            }).catch(() => {});
          }
        })
        .catch(() => {});
    }
  };

  const handleSaveReturnReceipt = async (
    receipt: GaritaReturnReceipt | undefined,
    meta?: {garitaControlTime?: string; manualDepartureTime?: string; dateStr?: string; tripNumber?: number}
  ) => {
    if (isCreator) {
      showToast('El Creador tiene acceso de solo lectura.', 'err');
      return;
    }
    const targetDate = meta?.dateStr || todayStr;
    const targetTripNumber =
      typeof meta?.tripNumber === 'number' && meta.tripNumber >= 1
        ? meta.tripNumber
        : activeTripNumber;
    const baseSignatures =
      allGaritaSignatures.find(
        (s) =>
          s.busId === activeBus.id &&
          s.date === targetDate &&
          (s.tripNumber ?? 1) === targetTripNumber
      ) ||
      (garitaSignatures.busId === activeBus.id &&
      garitaSignatures.date === targetDate &&
      (garitaSignatures.tripNumber ?? 1) === targetTripNumber
        ? garitaSignatures
        : {busId: activeBus.id, date: targetDate, tripNumber: targetTripNumber});
    const activeTripLabel = (
      tripLabelsByBusDate[`${activeBus.id}__${targetDate}`]?.[targetTripNumber] || ''
    ).trim();
    const passengerCount = buildGaritaRows(
      visibleRecords,
      targetDate,
      activeBus.id,
      activeBus.plate,
      targetTripNumber
    ).length;
    const stampedControlTime = receipt
      ? meta?.garitaControlTime || getDeviceHhMm()
      : baseSignatures.garitaControlTime || '';
    const stampedDepartureTime =
      meta?.manualDepartureTime ?? activeBus.garitaManualDepartureTime ?? '';
    const wasAlreadyClosed = Boolean(
      baseSignatures.returnReceipt ||
        (!receipt && (baseSignatures.driver || baseSignatures.garita))
    );
    const actorEmail = (user?.email || '').toLowerCase();
    const updated: GaritaSignatures = {
      ...baseSignatures,
      companyId: activeBus.companyId || effectiveCompanyId || baseSignatures.companyId,
      companyOwnerEmail:
        activeBus.companyOwnerEmail ||
        activeCompany?.ownerEmail ||
        baseSignatures.companyOwnerEmail,
      busId: activeBus.id,
      date: targetDate,
      tripNumber: targetTripNumber,
      tripLabel: activeTripLabel || baseSignatures.tripLabel,
      plate: activeBus.plate,
      clientCompany: activeBus.clientCompany,
      route: activeBus.route,
      driverName: activeBus.driverName,
      garitaCheckpoint: activeBus.garitaCheckpoint || 'Garita Principal',
      garitaControlTime: stampedControlTime,
      manualDepartureTime: stampedDepartureTime,
      passengerCount,
      ...(wasAlreadyClosed
        ? {
            corrected: true,
            correctedAtMs: Date.now(),
            correctedByEmail: actorEmail || 'usuario',
          }
        : {}),
      returnReceipt: receipt,
    };
    await putGaritaSignaturesLocal(updated);
    if (targetDate === todayStr && targetTripNumber === activeTripNumber) {
      setGaritaSignatures(updated);
    }
    const refreshedAll = await getAllGaritaSignaturesLocal().catch(() => [] as GaritaSignatures[]);
    setAllGaritaSignatures(refreshedAll);

    if (receipt) {
      showToast(
        `Conformidad de Garita registrada como ${receipt.status}.`,
        'ok'
      );
    } else {
      showToast('Constancia de devolución de Garita limpiada.', 'info');
    }

    if (user && isOnline && !isSuspendedBlocked) {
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
        activeBus.companyOwnerEmail || activeCompany?.ownerEmail
      );
      pushGaritaSignaturesToFirestore(updated, user.uid, sigAllowed)
        .then(() => {
          if (activeBus.id !== 'placeholder_empty') {
            recordBusAuditEvent({
              busId: activeBus.id,
              targetType: 'garita_signature',
              targetId: updated.key || `${activeBus.id}__${targetDate}`,
              action: 'EDITED',
              changedFields: [
                'returnReceipt',
                'garitaControlTime',
                ...(wasAlreadyClosed ? ['corrected'] : []),
              ],
              summary: receipt
                ? `Conformidad de garita (${receipt.status}) · Viaje ${targetTripNumber} (${targetDate})`
                : `Constancia de garita limpiada · Viaje ${targetTripNumber} (${targetDate})`,
              actorUid: user.uid,
              actorEmail: actorEmail || 'usuario',
              actorRole: currentAuditRole,
              companyId: updated.companyId,
              companyOwnerEmail: updated.companyOwnerEmail,
              allowedEmails: sigAllowed,
            }).catch(() => {});
          }
        })
        .catch(() => {});
    }
  };

  const makeAuditEventId = (prefix: string) =>
    `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

  const handleRecordAdded = async (record: DailyRecord, newRosterMember?: RosterMember) => {
    if (isCreator) {
      showToast('El Creador opera en solo lectura.', 'err');
      return;
    }
    const resolvedActive = activeBusRef.current;
    const targetBus =
      (resolvedActive.id &&
      resolvedActive.id !== 'placeholder_empty' &&
      resolvedActive.id !== 'bus_principal' &&
      resolvedActive.id === record.busId
        ? resolvedActive
        : resolveBusForRecord(record, busesRef.current)) || resolvedActive;
    const actorEmail = (user?.email || '').toLowerCase();
    const auditEventId = makeAuditEventId('aud_crt');
    const driverAllowedBusIds = isAuthenticatedDriver
      ? myGrant?.allowedBusIds ??
        (offlineCachedBusIds.length > 0 ? offlineCachedBusIds : undefined)
      : undefined;
    const {record: enrichedNewRecord} = enrichDailyRecordForSync({
      record: {
        ...record,
        correctionCount: record.correctionCount ?? 0,
        syncedToCloud: false,
      },
      targetBus,
      effectiveCompanyId,
      fallbackOwnerEmail: activeCompany?.ownerEmail,
      actorEmail,
      allowedBusIds: driverAllowedBusIds,
      forceRebindDriverBus: isAuthenticatedDriver,
    });
    const finalRecord: DailyRecord = {
      ...enrichedNewRecord,
      correctionCount: record.correctionCount ?? 0,
      syncedToCloud: false,
    };

    const allowedEmails = buildRecordAllowedEmails(
      finalRecord,
      targetBus,
      accessGrantsRef.current,
      actorEmail,
      undefined,
      targetBus.companyOwnerEmail || activeCompany?.ownerEmail
    );

    const createChangedFields = [
      finalRecord.isManual ? 'manual' : 'scan',
      finalRecord.documentType || 'DNI',
      finalRecord.mode,
    ];

    deletedRecordIdsRef.current.delete(finalRecord.id);
    recentLocalRecordsRef.current.set(finalRecord.id, finalRecord);

    // 1) Guardado local inmediato en lista y Garita sin bloquear el escaneo rápido
    await putDailyRecordLocal(finalRecord).catch(() => {});
    setRecords((prev) => mergeDailyRecordIntoList(prev, finalRecord));

    const localAudit: ScanAuditEvent = {
      id: auditEventId,
      recordId: finalRecord.id,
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
      changedFields: createChangedFields,
      nextStatus: finalRecord.workerStatus,
      nextMode: finalRecord.mode,
      reason: finalRecord.isManual ? 'Registro manual' : 'Escaneo de abordaje',
      companyId: finalRecord.companyId,
      companyOwnerEmail: finalRecord.companyOwnerEmail,
      allowedEmails,
      createdAtMs: Date.now(),
      syncedToCloud: false,
    };
    await putScanAuditEventLocal(localAudit).catch(() => {});

    if (newRosterMember) {
      await putRosterMemberLocal(newRosterMember).catch(() => {});
      setRoster((prev) => {
        const exists = prev.some((m) => m.dni === newRosterMember.dni);
        return exists
          ? prev.map((m) => (m.dni === newRosterMember.dni ? newRosterMember : m))
          : [newRosterMember, ...prev];
      });
    }

    await markClosedGaritaAsCorrected(
      finalRecord.busId || targetBus.id,
      finalRecord.date,
      finalRecord.tripNumber,
      'Pasajero agregado en garita cerrada'
    ).catch(() => {});

    getAllCachedDnisLocal()
      .then((allCache) => setCachedDniCount(allCache.length))
      .catch(() => {});

    // 2) Sincronización con la nube en segundo plano (no frena el siguiente escaneo)
    if (
      user &&
      isOnline &&
      !isSuspendedBlocked &&
      finalRecord.companyId &&
      finalRecord.busId &&
      finalRecord.busId !== 'placeholder_empty' &&
      finalRecord.busId !== 'bus_principal'
    ) {
      inFlightCloudIdsRef.current.add(finalRecord.id);
      void pushDailyRecordToFirestore(finalRecord, user.uid, allowedEmails, {
        createOnly: false,
        audit: {
          eventId: auditEventId,
          action: 'CREATED',
          actorUid: user.uid,
          actorEmail: actorEmail || 'local@kronos',
          actorRole: currentAuditRole,
          changedFields: createChangedFields,
          nextStatus: finalRecord.workerStatus,
          nextMode: finalRecord.mode,
          reason: finalRecord.isManual ? 'Registro manual' : 'Escaneo de abordaje',
        },
      })
        .then(async () => {
          const syncedRecord: DailyRecord = {...finalRecord, syncedToCloud: true};
          recentLocalRecordsRef.current.set(syncedRecord.id, syncedRecord);
          await putDailyRecordLocal(syncedRecord).catch(() => {});
          await putScanAuditEventLocal({...localAudit, syncedToCloud: true}).catch(() => {});
          setRecords((prev) => prev.map((r) => (r.id === syncedRecord.id ? syncedRecord : r)));
        })
        .catch(async (err) => {
          const info = formatFirestoreSyncError(err);
          const createAuditPayload: DailyRecordAuditOption = {
            eventId: auditEventId,
            action: 'CREATED',
            actorUid: user.uid,
            actorEmail: actorEmail || 'local@kronos',
            actorRole: currentAuditRole,
            changedFields: createChangedFields,
            nextStatus: finalRecord.workerStatus,
            nextMode: finalRecord.mode,
            reason: finalRecord.isManual ? 'Registro manual' : 'Escaneo de abordaje',
          };
          let fallbackRecord = finalRecord;
          let fallbackAllowed = allowedEmails;
          let fallbackBus = targetBus;
          let fallbackComp = effectiveCompanyId;
          let diag: DailyRecordPermissionDiagnostic | null = null;

          if (info.isPermission) {
            diag = await diagnoseDailyRecordSyncPermission({
              record: finalRecord,
              fallbackCompanyId: effectiveCompanyId,
              pushError: err,
            }).catch(() => null);

            if (diag && !diag.companySuspended && !diag.busArchived && !diag.rulesMismatchSuspected) {
              const diagBusId = diag.serverAllowedBusIds?.find((id) => id && id !== '*');
              const repairBus =
                diag.serverActiveBus && !diag.serverActiveBus.archived
                  ? diag.serverActiveBus
                  : diagBusId && diagBusId !== finalRecord.busId
                  ? await fetchServerBusById(diagBusId).catch(() => null)
                  : targetBus;
              const repairComp = diag.tokenCompanyId || effectiveCompanyId;
              fallbackBus = repairBus || targetBus;
              fallbackComp = repairComp;
              const needsNewIdForCollision = Boolean(diag.existingServerRecordMismatch);
              const shouldRetryRepair = Boolean(
                needsNewIdForCollision ||
                  (repairBus && !repairBus.archived && repairBus.id !== finalRecord.busId) ||
                  (repairComp && repairComp !== finalRecord.companyId)
              );
              if (shouldRetryRepair) {
                const candidateRec = needsNewIdForCollision
                  ? {
                      ...finalRecord,
                      id: generateSafeRecordId(
                        finalRecord.date,
                        finalRecord.time,
                        finalRecord.dni
                      ),
                    }
                  : finalRecord;
                const repaired = enrichDailyRecordForSync({
                  record: candidateRec,
                  targetBus: repairBus || targetBus,
                  effectiveCompanyId: repairComp,
                  fallbackOwnerEmail: activeCompany?.ownerEmail,
                  actorEmail,
                  allowedBusIds: repairBus?.id ? [repairBus.id] : diag.serverAllowedBusIds,
                  forceRebindDriverBus: true,
                });
                if (repaired.canSyncToCloud) {
                  const repairedAllowed = buildRecordAllowedEmails(
                    repaired.record,
                    repairBus || targetBus,
                    accessGrantsRef.current,
                    actorEmail,
                    undefined,
                    (repairBus || targetBus).companyOwnerEmail || activeCompany?.ownerEmail
                  );
                  fallbackRecord = repaired.record;
                  fallbackAllowed = repairedAllowed;
                  const retried = await pushDailyRecordToFirestore(
                    repaired.record,
                    user.uid,
                    repairedAllowed,
                    {createOnly: false}
                  )
                    .then(() => true)
                    .catch(() => false);
                  if (retried) {
                    const syncedRecord: DailyRecord = {...repaired.record, syncedToCloud: true};
                    if (syncedRecord.id !== finalRecord.id) {
                      recentLocalRecordsRef.current.delete(finalRecord.id);
                      await deleteDailyRecordLocal(finalRecord.id).catch(() => {});
                    }
                    recentLocalRecordsRef.current.set(syncedRecord.id, syncedRecord);
                    await putDailyRecordLocal(syncedRecord).catch(() => {});
                    await putScanAuditEventLocal({...localAudit, syncedToCloud: true}).catch(
                      () => {}
                    );
                    setRecords((prev) =>
                      prev.map((r) => (r.id === finalRecord.id ? syncedRecord : r))
                    );
                    return;
                  }
                }
              }
            }
          }

          if (!info.isOffline && !diag?.companySuspended && !diag?.busArchived) {
            let fb = await tryBackendRecordSyncFallback(
              fallbackRecord,
              fallbackAllowed,
              createAuditPayload
            );
            let committedRec = fallbackRecord;
            if (fb.status === 'conflict') {
              const reidRec = {
                ...finalRecord,
                id: generateSafeRecordId(finalRecord.date, finalRecord.time, finalRecord.dni),
              };
              const reidEnriched = enrichDailyRecordForSync({
                record: reidRec,
                targetBus: fallbackBus,
                effectiveCompanyId: fallbackComp,
                fallbackOwnerEmail: activeCompany?.ownerEmail,
                actorEmail,
                allowedBusIds: fallbackBus?.id ? [fallbackBus.id] : diag?.serverAllowedBusIds,
                forceRebindDriverBus: true,
              });
              if (reidEnriched.canSyncToCloud) {
                const reidAllowed = buildRecordAllowedEmails(
                  reidEnriched.record,
                  fallbackBus,
                  accessGrantsRef.current,
                  actorEmail,
                  undefined,
                  fallbackBus.companyOwnerEmail || activeCompany?.ownerEmail
                );
                committedRec = reidEnriched.record;
                fb = await tryBackendRecordSyncFallback(committedRec, reidAllowed, {
                  ...createAuditPayload,
                  eventId: makeAuditEventId('aud_reg'),
                });
              }
            }
            if (fb.status === 'synced') {
              const syncedRecord: DailyRecord = {
                ...committedRec,
                id: fb.syncedId || committedRec.id,
                syncedToCloud: true,
              };
              if (syncedRecord.id !== finalRecord.id) {
                recentLocalRecordsRef.current.delete(finalRecord.id);
                await deleteDailyRecordLocal(finalRecord.id).catch(() => {});
              }
              recentLocalRecordsRef.current.set(syncedRecord.id, syncedRecord);
              await putDailyRecordLocal(syncedRecord).catch(() => {});
              await putScanAuditEventLocal({
                ...localAudit,
                recordId: syncedRecord.id,
                syncedToCloud: true,
              }).catch(() => {});
              setRecords((prev) =>
                prev.map((r) => (r.id === finalRecord.id ? syncedRecord : r))
              );
              return;
            }
            if (fb.status === 'blocked') {
              const nowWarn = Date.now();
              if (nowWarn - lastCloudWarnAtRef.current > 12_000) {
                lastCloudWarnAtRef.current = nowWarn;
                showToast(fb.message, 'info');
              }
              return;
            }
          }

          const nowWarn = Date.now();
          if (!info.isOffline && nowWarn - lastCloudWarnAtRef.current > 12_000) {
            lastCloudWarnAtRef.current = nowWarn;
            showToast(diag?.reason || info.userMessage, 'info');
          }
        })
        .finally(() => {
          inFlightCloudIdsRef.current.delete(finalRecord.id);
        });

      if (finalRecord.isManual) {
        logAuditAction({
          quien: actorEmail || 'usuario',
          actorUid: user.uid,
          actorRole: currentAuditRole,
          companyId: finalRecord.companyId,
          accion: 'REGISTRO_MANUAL',
          objetivo: finalRecord.plate,
          detalle: `Documento ${finalRecord.documentType || 'DNI'} agregado manualmente (${finalRecord.mode})`,
        }).catch(() => {});
      }
    }
  };

  const canEditRecordsInApp = Boolean(user && isEmpresaOwner);

  const canModifyRecordItem = (targetRecord: DailyRecord) => {
    if (!user || isCreator) return false;
    if (isEmpresaOwner) return true;
    if (isAuthenticatedDriver) {
      const targetBus = resolveBusForRecord(targetRecord, buses) || activeBus;
      return canEditBus(targetBus) && targetRecord.date === todayStr;
    }
    return false;
  };

  const handleQuickChangeStatus = async (
    recordId: string,
    dni: string,
    nextStatus: 'NUEVO' | 'LABORANDO'
  ) => {
    if (isCreator) return;
    const targetRecord = recordsRef.current.find((r) => r.id === recordId);
    if (targetRecord) {
      const actorEmail = (user?.email || '').toLowerCase();
      const nowMs = Date.now();
      const auditEventId = makeAuditEventId('aud_sts');
      const nextCount = (targetRecord.correctionCount || 0) + 1;
      const targetBus = resolveBusForRecord(targetRecord, busesRef.current) || activeBusRef.current;
      const driverAllowedBusIds = isAuthenticatedDriver
        ? myGrant?.allowedBusIds ??
          (offlineCachedBusIds.length > 0 ? offlineCachedBusIds : undefined)
        : undefined;
      const {record: enrichedRecord, canSyncToCloud} = enrichDailyRecordForSync({
        record: {
          ...targetRecord,
          workerStatus: nextStatus,
          correctionCount: nextCount,
          lastCorrectedAtMs: nowMs,
          lastCorrectedByEmail: actorEmail || 'usuario',
          updatedAtMs: nowMs,
          syncedToCloud: false,
        },
        targetBus,
        effectiveCompanyId,
        fallbackOwnerEmail: activeCompany?.ownerEmail,
        actorEmail,
        allowedBusIds: driverAllowedBusIds,
        forceRebindDriverBus: isAuthenticatedDriver,
        nowMs,
      });

      recentLocalRecordsRef.current.set(enrichedRecord.id, enrichedRecord);
      await putDailyRecordLocal(enrichedRecord);
      setRecords((prev) => prev.map((r) => (r.id === recordId ? enrichedRecord : r)));

      const localAudit: ScanAuditEvent = {
        id: auditEventId,
        recordId: enrichedRecord.id,
        busId: enrichedRecord.busId || targetBus.id,
        plate: enrichedRecord.plate,
        date: enrichedRecord.date,
        action: 'STATUS_CHANGED',
        actorUid: user?.uid,
        actorEmail: actorEmail || 'usuario',
        actorRole: currentAuditRole,
        deviceId: enrichedRecord.deviceId,
        scanSource: enrichedRecord.scanSource,
        payloadHash: enrichedRecord.payloadHash,
        changedFields: ['workerStatus'],
        previousStatus: targetRecord.workerStatus,
        nextStatus,
        reason: `Campo workerStatus (${targetRecord.workerStatus} -> ${nextStatus})`,
        companyId: enrichedRecord.companyId,
        companyOwnerEmail: enrichedRecord.companyOwnerEmail,
        createdAtMs: nowMs,
        syncedToCloud: false,
      };
      await putScanAuditEventLocal(localAudit).catch(() => {});

      if (user && isOnline && !isSuspendedBlocked && canSyncToCloud) {
        const allowed = buildRecordAllowedEmails(
          enrichedRecord,
          targetBus,
          accessGrantsRef.current,
          actorEmail,
          undefined,
          targetBus.companyOwnerEmail || activeCompany?.ownerEmail
        );
        inFlightCloudIdsRef.current.add(enrichedRecord.id);
        const statusAuditPayload: DailyRecordAuditOption = {
          eventId: auditEventId,
          action: 'STATUS_CHANGED',
          actorUid: user.uid,
          actorEmail: actorEmail || 'usuario@kronos',
          actorRole: currentAuditRole,
          changedFields: ['workerStatus'],
          previousStatus: targetRecord.workerStatus,
          nextStatus,
          reason: `Campo workerStatus (${targetRecord.workerStatus} -> ${nextStatus})`,
        };
        pushDailyRecordToFirestore(enrichedRecord, user.uid, allowed, {
          audit: statusAuditPayload,
        })
          .then(async () => {
            await putScanAuditEventLocal({...localAudit, syncedToCloud: true}).catch(() => {});
            const synced = {...enrichedRecord, syncedToCloud: true};
            recentLocalRecordsRef.current.set(synced.id, synced);
            await putDailyRecordLocal(synced).catch(() => {});
            setRecords((prev) => prev.map((r) => (r.id === recordId ? synced : r)));
          })
          .catch(async (err) => {
            const info = formatFirestoreSyncError(err);
            if (!info.isOffline) {
              const fb = await tryBackendRecordSyncFallback(
                enrichedRecord,
                allowed,
                statusAuditPayload
              );
              if (fb.status === 'synced') {
                await putScanAuditEventLocal({...localAudit, syncedToCloud: true}).catch(() => {});
                const synced = {...enrichedRecord, syncedToCloud: true};
                recentLocalRecordsRef.current.set(synced.id, synced);
                await putDailyRecordLocal(synced).catch(() => {});
                setRecords((prev) => prev.map((r) => (r.id === recordId ? synced : r)));
                return;
              }
              const nowWarn = Date.now();
              if (nowWarn - lastCloudWarnAtRef.current > 12_000) {
                lastCloudWarnAtRef.current = nowWarn;
                showToast(fb.status === 'blocked' ? fb.message : info.userMessage, 'info');
              }
            }
          })
          .finally(() => {
            inFlightCloudIdsRef.current.delete(enrichedRecord.id);
          });
        logAuditAction({
          quien: actorEmail || 'usuario',
          actorUid: user.uid,
          actorRole: currentAuditRole,
          companyId: enrichedRecord.companyId,
          accion: 'ESTADO_ACTUALIZADO',
          objetivo: enrichedRecord.plate,
          detalle: `Estado cambiado (${targetRecord.workerStatus} -> ${nextStatus})`,
        }).catch(() => {});
      }

      await markClosedGaritaAsCorrected(
        enrichedRecord.busId || targetBus.id,
        enrichedRecord.date,
        enrichedRecord.tripNumber,
        'Cambio de estado en garita cerrada'
      );
    }

    if (/^\d{8}$/.test(dni)) {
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
    }

    showToast(
      `Estado actualizado manualmente a ${nextStatus === 'NUEVO' ? 'NUEVO (Amarillo)' : 'TRABAJANDO (Verde)'}.`,
      'ok'
    );
  };

  const handleUpdateRecord = async (
    recordId: string,
    updates: {
      documentType?: PassengerDocumentType;
      dni?: string;
      fullName: string;
      workerStatus: 'NUEVO' | 'LABORANDO';
      mode: 'ingreso_manana' | 'salida_bus';
      supervisorNote?: string;
    }
  ) => {
    const targetRecord = recordsRef.current.find((r) => r.id === recordId);
    if (!targetRecord) return;
    if (!canModifyRecordItem(targetRecord)) {
      showToast('Solo puedes editar registros de tu bus en el día actual.', 'err');
      return;
    }

    const nextDocType: PassengerDocumentType =
      updates.documentType || targetRecord.documentType || 'DNI';
    const nextDocNum =
      updates.dni !== undefined
        ? nextDocType === 'DNI'
          ? updates.dni.replace(/\D/g, '').slice(0, 8)
          : updates.dni.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20)
        : targetRecord.dni;
    const cleanName =
      updates.fullName.replace(/\s+/g, ' ').trim().toUpperCase() || targetRecord.fullName;
    const cleanNote = (updates.supervisorNote ?? '').trim();
    const actorEmail = (user?.email || '').toLowerCase();
    const nowMs = Date.now();
    const auditEventId = makeAuditEventId('aud_edt');
    const targetBus = resolveBusForRecord(targetRecord, busesRef.current) || activeBusRef.current;

    const driverAllowedBusIds = isAuthenticatedDriver
      ? myGrant?.allowedBusIds ??
        (offlineCachedBusIds.length > 0 ? offlineCachedBusIds : undefined)
      : undefined;
    const {record: updatedRecord, canSyncToCloud} = enrichDailyRecordForSync({
      record: {
        ...targetRecord,
        documentType: nextDocType,
        dni: nextDocNum || targetRecord.dni,
        fullName: cleanName,
        workerStatus: updates.workerStatus,
        mode: updates.mode,
        supervisorNote: cleanNote,
        pendingLookup: false,
        correctionCount: (targetRecord.correctionCount || 0) + 1,
        lastCorrectedAtMs: nowMs,
        lastCorrectedByEmail: actorEmail || 'usuario',
        updatedAtMs: nowMs,
        syncedToCloud: false,
      },
      targetBus,
      effectiveCompanyId,
      fallbackOwnerEmail: activeCompany?.ownerEmail,
      actorEmail,
      allowedBusIds: driverAllowedBusIds,
      forceRebindDriverBus: isAuthenticatedDriver,
      nowMs,
    });

    recentLocalRecordsRef.current.set(updatedRecord.id, updatedRecord);
    await putDailyRecordLocal(updatedRecord);
    setRecords((prev) => prev.map((r) => (r.id === recordId ? updatedRecord : r)));

    const action: ScanAuditAction =
      (targetRecord.documentType || 'DNI') === nextDocType &&
      targetRecord.dni === updatedRecord.dni &&
      targetRecord.fullName === cleanName &&
      targetRecord.mode === updates.mode &&
      targetRecord.workerStatus !== updates.workerStatus
        ? 'STATUS_CHANGED'
        : 'EDITED';

    const changedFields: string[] = [];
    if ((targetRecord.documentType || 'DNI') !== nextDocType) changedFields.push('documentType');
    if (targetRecord.dni !== updatedRecord.dni) changedFields.push('documentNumber');
    if (targetRecord.fullName !== cleanName) changedFields.push('fullName');
    if (targetRecord.workerStatus !== updates.workerStatus) changedFields.push('workerStatus');
    if (targetRecord.mode !== updates.mode) changedFields.push('mode');
    if ((targetRecord.supervisorNote || '') !== cleanNote) changedFields.push('supervisorNote');
    const editAuditReason = `Corrección manual [Campos: ${changedFields.join(', ') || 'ajuste'}]`;

    const localAudit: ScanAuditEvent = {
      id: auditEventId,
      recordId: updatedRecord.id,
      busId: updatedRecord.busId || targetBus.id,
      plate: updatedRecord.plate,
      date: updatedRecord.date,
      action,
      actorUid: user?.uid,
      actorEmail: actorEmail || 'usuario',
      actorRole: currentAuditRole,
      deviceId: updatedRecord.deviceId,
      scanSource: updatedRecord.scanSource,
      payloadHash: updatedRecord.payloadHash,
      changedFields,
      previousStatus: targetRecord.workerStatus,
      nextStatus: updates.workerStatus,
      previousMode: targetRecord.mode,
      nextMode: updates.mode,
      reason: editAuditReason,
      companyId: updatedRecord.companyId,
      companyOwnerEmail: updatedRecord.companyOwnerEmail,
      createdAtMs: nowMs,
      syncedToCloud: false,
    };
    await putScanAuditEventLocal(localAudit).catch(() => {});

    if (nextDocType === 'DNI' && /^\d{8}$/.test(updatedRecord.dni)) {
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
          route: updatedRecord.route || targetBus.route,
          company: updatedRecord.company || targetBus.clientCompany,
          firstSeenAt: updatedRecord.date || todayStr,
          lastSeenAt: updatedRecord.date || todayStr,
          source: 'manual',
        };
        await putRosterMemberLocal(createdMember);
        setRoster((prev) => [createdMember, ...prev]);
      }
    }

    let syncErrorNote = '';
    if (user && isOnline && !isSuspendedBlocked && canSyncToCloud) {
      inFlightCloudIdsRef.current.add(updatedRecord.id);
      const editAuditPayload: DailyRecordAuditOption = {
        eventId: auditEventId,
        action,
        actorUid: user.uid,
        actorEmail: actorEmail || 'usuario@kronos',
        actorRole: currentAuditRole,
        changedFields,
        previousStatus: targetRecord.workerStatus,
        nextStatus: updates.workerStatus,
        previousMode: targetRecord.mode,
        nextMode: updates.mode,
        reason: editAuditReason,
      };
      const allowed = buildRecordAllowedEmails(
        updatedRecord,
        targetBus,
        accessGrantsRef.current,
        actorEmail,
        undefined,
        targetBus.companyOwnerEmail || activeCompany?.ownerEmail
      );
      try {
        await pushDailyRecordToFirestore(updatedRecord, user.uid, allowed, {
          audit: editAuditPayload,
        });
        await putScanAuditEventLocal({...localAudit, syncedToCloud: true}).catch(() => {});
        const syncedRecord: DailyRecord = {...updatedRecord, syncedToCloud: true};
        recentLocalRecordsRef.current.set(syncedRecord.id, syncedRecord);
        await putDailyRecordLocal(syncedRecord);
        setRecords((prev) => prev.map((r) => (r.id === recordId ? syncedRecord : r)));
        logAuditAction({
          quien: actorEmail || 'usuario',
          actorUid: user.uid,
          actorRole: currentAuditRole,
          companyId: updatedRecord.companyId,
          accion: 'REGISTRO_EDITADO',
          objetivo: updatedRecord.plate,
          detalle: `Campos modificados: ${changedFields.join(', ') || 'ajuste'}`,
        }).catch(() => {});
      } catch (err) {
        const info = formatFirestoreSyncError(err);
        if (!info.isOffline) {
          const fb = await tryBackendRecordSyncFallback(
            updatedRecord,
            allowed,
            editAuditPayload
          );
          if (fb.status === 'synced') {
            await putScanAuditEventLocal({...localAudit, syncedToCloud: true}).catch(() => {});
            const syncedRecord: DailyRecord = {...updatedRecord, syncedToCloud: true};
            recentLocalRecordsRef.current.set(syncedRecord.id, syncedRecord);
            await putDailyRecordLocal(syncedRecord);
            setRecords((prev) => prev.map((r) => (r.id === recordId ? syncedRecord : r)));
            logAuditAction({
              quien: actorEmail || 'usuario',
              actorUid: user.uid,
              actorRole: currentAuditRole,
              companyId: updatedRecord.companyId,
              accion: 'REGISTRO_EDITADO',
              objetivo: updatedRecord.plate,
              detalle: `Campos modificados: ${changedFields.join(', ') || 'ajuste'}`,
            }).catch(() => {});
          } else {
            syncErrorNote =
              fb.status === 'blocked' || fb.status === 'conflict' ? fb.message : info.userMessage;
          }
        }
      } finally {
        inFlightCloudIdsRef.current.delete(updatedRecord.id);
      }
    }

    await markClosedGaritaAsCorrected(
      updatedRecord.busId || targetBus.id,
      updatedRecord.date,
      updatedRecord.tripNumber,
      'Edición de registro en garita cerrada'
    );

    if (syncErrorNote) {
      showToast(`Guardado en el celular como Corregido (${syncErrorNote}).`, 'info');
    } else {
      showToast('Registro actualizado y marcado como Corregido.', 'ok');
    }
  };

  const handleToggleVoidRecord = async (recordId: string, voided: boolean) => {
    const targetRecord = recordsRef.current.find((r) => r.id === recordId);
    if (!targetRecord) return;
    if (!canModifyRecordItem(targetRecord)) {
      showToast('Solo puedes anular o deshacer registros del día actual en tu bus.', 'err');
      return;
    }
    if (!voided && targetRecord.date !== todayStr && !isEmpresaOwner) {
      showToast('Solo se puede deshacer la anulación en el mismo día.', 'err');
      return;
    }

    const actorEmail = (user?.email || '').toLowerCase();
    const nowMs = Date.now();
    const auditEventId = makeAuditEventId(voided ? 'aud_nul' : 'aud_und');
    const targetBus = resolveBusForRecord(targetRecord, busesRef.current) || activeBusRef.current;

    const driverAllowedBusIds = isAuthenticatedDriver
      ? myGrant?.allowedBusIds ??
        (offlineCachedBusIds.length > 0 ? offlineCachedBusIds : undefined)
      : undefined;
    const {record: updatedRecord, canSyncToCloud} = enrichDailyRecordForSync({
      record: {
        ...targetRecord,
        voided,
        voidedAtMs: voided ? nowMs : undefined,
        voidedByEmail: voided ? actorEmail || 'usuario' : undefined,
        correctionCount: (targetRecord.correctionCount || 0) + 1,
        lastCorrectedAtMs: nowMs,
        lastCorrectedByEmail: actorEmail || 'usuario',
        updatedAtMs: nowMs,
        syncedToCloud: false,
      },
      targetBus,
      effectiveCompanyId,
      fallbackOwnerEmail: activeCompany?.ownerEmail,
      actorEmail,
      allowedBusIds: driverAllowedBusIds,
      forceRebindDriverBus: isAuthenticatedDriver,
      nowMs,
    });

    recentLocalRecordsRef.current.set(updatedRecord.id, updatedRecord);
    await putDailyRecordLocal(updatedRecord);
    setRecords((prev) => prev.map((r) => (r.id === recordId ? updatedRecord : r)));

    const reasonText = voided ? 'Registro anulado' : 'Anulación revertida (mismo día)';
    const localAudit: ScanAuditEvent = {
      id: auditEventId,
      recordId: updatedRecord.id,
      busId: updatedRecord.busId || targetBus.id,
      plate: updatedRecord.plate,
      date: updatedRecord.date,
      action: 'EDITED',
      actorUid: user?.uid,
      actorEmail: actorEmail || 'usuario',
      actorRole: currentAuditRole,
      deviceId: updatedRecord.deviceId,
      scanSource: updatedRecord.scanSource,
      payloadHash: updatedRecord.payloadHash,
      changedFields: ['voided'],
      reason: reasonText,
      companyId: updatedRecord.companyId,
      companyOwnerEmail: updatedRecord.companyOwnerEmail,
      createdAtMs: nowMs,
      syncedToCloud: false,
    };
    await putScanAuditEventLocal(localAudit).catch(() => {});

    let syncErrorNote = '';
    if (user && isOnline && !isSuspendedBlocked && canSyncToCloud) {
      inFlightCloudIdsRef.current.add(updatedRecord.id);
      const voidAuditPayload: DailyRecordAuditOption = {
        eventId: auditEventId,
        action: 'EDITED',
        actorUid: user.uid,
        actorEmail: actorEmail || 'usuario@kronos',
        actorRole: currentAuditRole,
        changedFields: ['voided'],
        reason: reasonText,
      };
      const allowed = buildRecordAllowedEmails(
        updatedRecord,
        targetBus,
        accessGrantsRef.current,
        actorEmail,
        undefined,
        targetBus.companyOwnerEmail || activeCompany?.ownerEmail
      );
      try {
        await pushDailyRecordToFirestore(updatedRecord, user.uid, allowed, {
          audit: voidAuditPayload,
        });
        await putScanAuditEventLocal({...localAudit, syncedToCloud: true}).catch(() => {});
        const syncedRecord: DailyRecord = {...updatedRecord, syncedToCloud: true};
        recentLocalRecordsRef.current.set(syncedRecord.id, syncedRecord);
        await putDailyRecordLocal(syncedRecord);
        setRecords((prev) => prev.map((r) => (r.id === recordId ? syncedRecord : r)));
        logAuditAction({
          quien: actorEmail || 'usuario',
          actorUid: user.uid,
          actorRole: currentAuditRole,
          companyId: updatedRecord.companyId,
          accion: voided ? 'REGISTRO_ANULADO' : 'REGISTRO_RESTAURADO',
          objetivo: updatedRecord.plate,
          detalle: reasonText,
        }).catch(() => {});
      } catch (err) {
        const info = formatFirestoreSyncError(err);
        if (!info.isOffline) {
          const fb = await tryBackendRecordSyncFallback(
            updatedRecord,
            allowed,
            voidAuditPayload
          );
          if (fb.status === 'synced') {
            await putScanAuditEventLocal({...localAudit, syncedToCloud: true}).catch(() => {});
            const syncedRecord: DailyRecord = {...updatedRecord, syncedToCloud: true};
            recentLocalRecordsRef.current.set(syncedRecord.id, syncedRecord);
            await putDailyRecordLocal(syncedRecord);
            setRecords((prev) => prev.map((r) => (r.id === recordId ? syncedRecord : r)));
            logAuditAction({
              quien: actorEmail || 'usuario',
              actorUid: user.uid,
              actorRole: currentAuditRole,
              companyId: updatedRecord.companyId,
              accion: voided ? 'REGISTRO_ANULADO' : 'REGISTRO_RESTAURADO',
              objetivo: updatedRecord.plate,
              detalle: reasonText,
            }).catch(() => {});
          } else {
            syncErrorNote =
              fb.status === 'blocked' || fb.status === 'conflict' ? fb.message : info.userMessage;
          }
        }
      } finally {
        inFlightCloudIdsRef.current.delete(updatedRecord.id);
      }
    }

    await markClosedGaritaAsCorrected(
      updatedRecord.busId || targetBus.id,
      updatedRecord.date,
      updatedRecord.tripNumber,
      voided ? 'Pasajero anulado en garita cerrada' : 'Anulación revertida en garita cerrada'
    );

    showToast(
      syncErrorNote
        ? `${voided ? 'Anulado' : 'Restaurado'} en el celular (${syncErrorNote}).`
        : voided
        ? 'Registro anulado. Puedes deshacerlo hoy desde Lista de hoy.'
        : 'Anulación revertida. El registro vuelve a estar activo.',
      syncErrorNote ? 'info' : voided ? 'info' : 'ok'
    );
  };

  const handleDeleteRecord = async (id: string) => {
    if (!canEditRecordsInApp) {
      showToast('Solo la Empresa puede eliminar registros.', 'err');
      return;
    }
    const targetRecord = records.find((r) => r.id === id);
    const actorEmail = (user?.email || '').toLowerCase();
    const auditEventId = makeAuditEventId('aud_del');
    if (targetRecord) {
      await putScanAuditEventLocal({
        id: auditEventId,
        recordId: targetRecord.id,
        busId: targetRecord.busId || activeBus.id,
        plate: targetRecord.plate,
        date: targetRecord.date,
        action: 'DELETED',
        actorUid: user?.uid,
        actorEmail: actorEmail || 'empresa',
        actorRole: currentAuditRole,
        deviceId: targetRecord.deviceId,
        scanSource: targetRecord.scanSource,
        payloadHash: targetRecord.payloadHash,
        changedFields: ['deleted'],
        previousStatus: targetRecord.workerStatus,
        previousMode: targetRecord.mode,
        reason: 'Eliminado por empresa',
        companyId: targetRecord.companyId,
        companyOwnerEmail: targetRecord.companyOwnerEmail,
        createdAtMs: Date.now(),
        syncedToCloud: false,
      }).catch(() => {});
    }

    deletedRecordIdsRef.current.add(id);
    recentLocalRecordsRef.current.delete(id);
    await deleteDailyRecordLocal(id);
    setRecords((prev) => prev.filter((r) => r.id !== id));
    if (user && isOnline) {
      deleteDailyRecordFromFirestore(id).catch(() => {});
    }
    showToast('Registro eliminado de la lista.', 'info');
  };

  const handleSaveRosterMember = async (member: RosterMember) => {
    if (!effectivePermissions.canEditRoster) {
      showToast('Solo la Empresa puede modificar el padrón.', 'err');
      return;
    }
    await putRosterMemberLocal(member);
    setRoster((prev) => {
      const exists = prev.some((m) => m.dni === member.dni);
      return exists ? prev.map((m) => (m.dni === member.dni ? member : m)) : [member, ...prev];
    });
    if (user && isOnline && !isSuspendedBlocked && activeBus.id !== 'placeholder_empty') {
      const actorEmail = (user.email || '').toLowerCase();
      const allowed = buildRecordAllowedEmails(
        {
          id: activeBus.id,
          companyId: activeBus.companyId || effectiveCompanyId || undefined,
          companyOwnerEmail: activeBus.companyOwnerEmail || activeCompany?.ownerEmail,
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
        activeBus.companyOwnerEmail || activeCompany?.ownerEmail
      );
      recordBusAuditEvent({
        busId: activeBus.id,
        targetType: 'roster',
        targetId: member.dni,
        action: 'EDITED',
        changedFields: ['roster', 'workerStatus', 'fullName', 'route'],
        summary: `Padrón actualizado (${member.status})`,
        actorUid: user.uid,
        actorEmail: actorEmail || 'empresa',
        actorRole: currentAuditRole,
        companyId: activeBus.companyId || effectiveCompanyId || undefined,
        companyOwnerEmail: activeBus.companyOwnerEmail || activeCompany?.ownerEmail,
        allowedEmails: allowed,
      }).catch(() => {});
    }
    showToast(`Padrón actualizado: ${member.fullName}`, 'ok');
  };

  const handleDeleteRosterMember = async (dni: string) => {
    if (!effectivePermissions.canEditRoster) {
      showToast('Solo la Empresa puede eliminar del padrón.', 'err');
      return;
    }
    await deleteRosterMemberLocal(dni);
    setRoster((prev) => prev.filter((m) => m.dni !== dni));
    if (user && isOnline && !isSuspendedBlocked && activeBus.id !== 'placeholder_empty') {
      const actorEmail = (user.email || '').toLowerCase();
      const allowed = buildRecordAllowedEmails(
        {
          id: activeBus.id,
          companyId: activeBus.companyId || effectiveCompanyId || undefined,
          companyOwnerEmail: activeBus.companyOwnerEmail || activeCompany?.ownerEmail,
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
        activeBus.companyOwnerEmail || activeCompany?.ownerEmail
      );
      recordBusAuditEvent({
        busId: activeBus.id,
        targetType: 'roster',
        targetId: dni,
        action: 'DELETED',
        changedFields: ['roster'],
        summary: 'Trabajador retirado del padrón local',
        actorUid: user.uid,
        actorEmail: actorEmail || 'empresa',
        actorRole: currentAuditRole,
        companyId: activeBus.companyId || effectiveCompanyId || undefined,
        companyOwnerEmail: activeBus.companyOwnerEmail || activeCompany?.ownerEmail,
        allowedEmails: allowed,
      }).catch(() => {});
    }
    showToast('Trabajador eliminado del padrón local.', 'info');
  };

  const pendingSyncCount = useMemo(
    () => visibleRecords.filter((r) => !r.syncedToCloud).length,
    [visibleRecords]
  );
  pendingSyncCountRef.current = pendingSyncCount;

  const pendingLookupCount = useMemo(
    () => visibleRecords.filter((r) => r.pendingLookup).length,
    [visibleRecords]
  );

  // Heartbeat periódico de sincronización
  useEffect(() => {
    if (!user || !isOnline || !claimRole) return;
    if (!isCreator && isSuspendedBlocked) return;

    const sendBeat = () =>
      postDeviceSyncHeartbeat({
        deviceId: getOrCreateDeviceIdSync(),
        plate: activeBus.id !== 'placeholder_empty' ? activeBus.plate : undefined,
        displayName: user.displayName || undefined,
        pendingSyncCount,
        pendingLookupCount,
        isOnline,
      }).catch(() => {});

    const initialTimer = setTimeout(() => {
      void sendBeat();
    }, 1200);
    const interval = setInterval(() => {
      void sendBeat();
    }, 45_000);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [
    user,
    isOnline,
    claimRole,
    isCreator,
    isSuspendedBlocked,
    activeBus.id,
    activeBus.plate,
    pendingSyncCount,
    pendingLookupCount,
  ]);

  const activeBusDateKey = `${activeBus.id}__${todayStr}`;
  const activeTripLabels = useMemo(
    () => tripLabelsByBusDate[activeBusDateKey] || {},
    [tripLabelsByBusDate, activeBusDateKey]
  );

  const availableTrips = useMemo(() => {
    const nums = new Set<number>([1]);
    const isPlaceholderDriver = isAuthenticatedDriver && activeBus.id === 'placeholder_empty';
    for (const r of visibleRecords) {
      if (r.date !== todayStr) continue;
      const sameBus = isPlaceholderDriver
        ? true
        : r.busId && r.busId !== 'placeholder_empty'
        ? r.busId === activeBus.id
        : isAuthenticatedDriver || r.plate.toUpperCase() === activeBus.plate.toUpperCase();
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
  }, [
    visibleRecords,
    todayStr,
    activeBus.id,
    activeBus.plate,
    activeTripLabels,
    extraTripsByBusDate,
    activeBusDateKey,
  ]);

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
      showToast('Solo la Empresa puede registrar nuevas unidades.', 'err');
      return;
    }
    setEditingBus(null);
    setBusModalOpen(true);
  }, [effectivePermissions.canManageBuses, showToast]);

  const navItems = useMemo(() => {
    const items: Array<{id: ActiveTab; label: string; mobileLabel: string; icon: React.ReactNode}> = [];

    if (isCreator) {
      items.push({
        id: 'empresas',
        label: 'Cobranza',
        mobileLabel: 'Cobranza',
        icon: <Building2 className="h-5 w-5 shrink-0 pointer-events-none" />,
      });
      items.push({
        id: 'config',
        label: 'Ajustes',
        mobileLabel: 'Ajustes',
        icon: <Settings className="h-5 w-5 shrink-0 pointer-events-none" />,
      });
      return items;
    }

    if (isEmpresaOwner) {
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
        label: 'Registrar',
        mobileLabel: 'Registrar',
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
    if (isEmpresaOwner) {
      items.push({
        id: 'config',
        label: 'Ajustes',
        mobileLabel: 'Ajustes',
        icon: <Settings className="h-5 w-5 shrink-0 pointer-events-none" />,
      });
    }
    return items;
  }, [effectivePermissions, isCreator, isEmpresaOwner]);

  const isTabAllowed = useCallback(
    (tab: ActiveTab): boolean => navItems.some((item) => item.id === tab),
    [navItems]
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

  useEffect(() => {
    if (!authInitialized || claimsLoading) return;
    if (user && !claimRole) return;
    if (!isTabAllowed(activeTab) && navItems[0]) {
      setActiveTab(navItems[0].id);
    }
  }, [authInitialized, claimsLoading, user, claimRole, isTabAllowed, activeTab, navItems]);

  const {isStandalone, isNativeApp} = usePWAInstall();

  useEffect(() => {
    return subscribeAppUpdates(setAppUpdateState);
  }, []);

  const isWaitingAuth = !authInitialized || (Boolean(user) && claimsLoading);
  const isUnauthenticated = authInitialized && (!user || (!claimsLoading && !claimRole));
  const currentLegalVersion = (platformSettings.legalVersion || '').trim() || '2026.1';
  const requiresLegalAcceptance = Boolean(
    user &&
      isEmpresaOwner &&
      !mustChangePassword &&
      !isSuspendedBlocked &&
      companyDataLoaded &&
      ownedCompany &&
      (!ownedCompany.legalAcceptedAtMs ||
        ownedCompany.legalAcceptedVersion !== currentLegalVersion)
  );
  const isBlocked =
    isWaitingAuth || isUnauthenticated || mustChangePassword || isSuspendedBlocked;

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip kronos-canvas text-zinc-900 pb-28 md:pb-10">
      <header
        className={`no-print sticky top-0 z-40 border-b text-white md:backdrop-blur-md pt-safe shadow-md ${
          !isBlocked && isAuthenticatedDriver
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
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider truncate max-w-[130px] sm:max-w-[220px] ${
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
                        Empresa · {ownedCompany?.companyName || activeBus.clientCompany}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="sm:hidden">Chofer</span>
                      <span className="hidden sm:inline">Chofer · {activeBus.plate}</span>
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
                      ? isAuthenticatedDriver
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
                      ? `Sincronizando (${pendingSyncCount})`
                      : 'En línea'}
                  </span>
                </span>
                {(!isCreator && (pendingSyncCount > 0 || !isOnline)) && (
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
                    <RefreshCw
                      className={`h-3.5 w-3.5 shrink-0 ${manualTransferring ? 'animate-spin' : ''}`}
                    />
                    <span className="hidden sm:inline">
                      {manualTransferring
                        ? 'Sincronizando...'
                        : pendingSyncCount > 0
                        ? `Subir (${pendingSyncCount})`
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
              <div className="font-extrabold text-emerald-300">Nueva versión de KRONOS lista</div>
              <div className="text-sm text-zinc-300">
                Toca para aplicar la actualización sin perder tus datos guardados.
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                void applyPendingPwaUpdate(appUpdateState.remoteBuildId || undefined, {
                  manual: true,
                })
              }
              className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-extrabold text-zinc-950 hover:bg-emerald-400 transition-colors shrink-0"
            >
              <RefreshCw className="h-4 w-4 shrink-0" />
              <span>Actualizar ahora</span>
            </button>
          </div>
        )}

        {isOnline && healthSlowNotice && !isBlocked && (
          <div
            role="status"
            className="no-print flex items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 shadow-sm"
          >
            <RefreshCw className="h-3.5 w-3.5 animate-spin text-amber-400 shrink-0" />
            <span>Conectando… preparando respuesta del servidor</span>
          </div>
        )}

        {!isOnline && (
          <div className="no-print flex items-center justify-between gap-2 rounded-xl border border-amber-500 bg-amber-400 px-4 py-2.5 text-sm font-bold text-slate-950 shadow-sm">
            <div className="flex items-center gap-2 min-w-0">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>
                Sin señal de internet — Guardando registros en tu celular; subirán solos al volver
                la señal.
              </span>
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
          ) : mustChangePassword ? (
            <AuthGateScreen
              sharedAppUrl={sharedAppUrl}
              customPublicUrl={effectiveCustomDomain}
              choferEmailDomain={choferEmailDomain}
              providerWhatsapp={platformSettings.providerWhatsapp}
              mustChangePasswordUserEmail={user?.email || ''}
              onCompleteForcedPasswordChange={handleCompleteForcedPasswordChange}
              onCancelForcedPasswordChange={handleGoogleSignOut}
              onSuccessToast={showToast}
            />
          ) : isUnauthenticated ? (
            <AuthGateScreen
              sharedAppUrl={sharedAppUrl}
              customPublicUrl={effectiveCustomDomain}
              choferEmailDomain={choferEmailDomain}
              providerWhatsapp={platformSettings.providerWhatsapp}
              healthConnecting={isOnline && healthSlowNotice}
              externalNotice={authExternalNotice}
              onClearExternalNotice={() => setAuthExternalNotice(null)}
              onSuccessToast={showToast}
            />
          ) : isSuspendedBlocked ? (
            <div className="mx-auto max-w-lg rounded-3xl border border-rose-200 bg-white p-6 sm:p-8 shadow-xl space-y-5 mt-6">
              <div className="flex items-start gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-rose-100 text-rose-600">
                  <ShieldAlert className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-xl font-extrabold text-zinc-950">
                    {isGrantDisabled ? 'Acceso de chofer desactivado' : 'Servicio suspendido'}
                  </h2>
                  <p className="mt-1 text-sm text-zinc-600">
                    {isGrantDisabled
                      ? 'Tu usuario de chofer fue desactivado o dado de baja por el administrador de tu empresa.'
                      : activeCompany?.suspensionReason ||
                        'Esta empresa fue suspendida temporalmente. Regulariza el pago o comunícate con soporte.'}
                  </p>
                </div>
              </div>

              {!isGrantDisabled && (
                <ProviderContactCard
                  platformSettings={effectivePlatformSettings}
                  userEmail={user?.email}
                  companyName={activeCompany?.companyName}
                  context="expired"
                />
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  disabled={verifyingAccount}
                  onClick={handleVerifySuspendedAccount}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-zinc-950 px-4 py-2 text-xs font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${verifyingAccount ? 'animate-spin' : ''}`} />
                  <span>{verifyingAccount ? 'Verificando...' : 'Verificar de nuevo'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleGoogleSignOut}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 py-2 text-xs font-bold text-zinc-700 hover:bg-zinc-100"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Cerrar sesión</span>
                </button>
              </div>
            </div>
          ) : null
        ) : (
          <>
            {/* Barra de contexto por rol */}
            {isAuthenticatedDriver ? (
              <div className="no-print rounded-2xl border border-amber-500/35 bg-zinc-950/92 px-3.5 py-2.5 text-xs text-zinc-100 shadow-sm backdrop-blur-md flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between overflow-hidden min-w-0">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="font-mono text-xs font-extrabold text-amber-300 shrink-0">
                    {activeBus.plate}
                  </span>
                  <span className="text-zinc-500" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-semibold text-zinc-200 truncate max-w-[180px] sm:max-w-xs">
                    {activeBus.clientCompany}
                  </span>
                </div>
                <div className="text-xs font-semibold text-zinc-300 shrink-0">
                  Flota: {assignedCompany?.companyName || activeBus.clientCompany}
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
                    {ownedCompany?.companyName || activeBus.clientCompany}
                  </span>
                  {activeBus.id !== 'placeholder_empty' && (
                    <>
                      <span className="font-mono rounded bg-zinc-800 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                        {activeBus.plate}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingBus(activeBus);
                          setBusModalOpen(true);
                        }}
                        className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:bg-zinc-800 shrink-0"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>Editar Bus</span>
                      </button>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      if (effectiveBillingState.state === 'ACTIVE') {
                        setActiveTab('empresa');
                      } else {
                        setConfigInitialSection('cuota');
                        setActiveTab('config');
                      }
                    }}
                    className={`min-h-[40px] rounded-lg px-3 py-1.5 font-extrabold tabular-nums transition-colors ${
                      effectiveBillingState.state === 'EXPORT_LOCKED'
                        ? 'bg-rose-500 text-white hover:bg-rose-400'
                        : effectiveBillingState.state === 'WARNING' ||
                          effectiveBillingState.state === 'GRACE'
                        ? 'bg-amber-400 text-zinc-950 hover:bg-amber-300'
                        : 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                    }`}
                  >
                    {effectiveBillingState.state === 'EXPORT_LOCKED'
                      ? `Vencida · Reporta pago`
                      : effectiveBillingState.state === 'GRACE'
                      ? `En gracia · Corte ${formatLimaCutoffDayLabel(effectiveBillingState.cutoffDateYmd)}`
                      : effectiveBillingState.state === 'WARNING'
                      ? `Vence ${formatLimaCutoffDayLabel(effectiveBillingState.cutoffDateYmd)} · ${visibleBuses.length} bus(es)`
                      : `Al día · ${visibleBuses.length} bus(es) · S/ ${(ownedCompany?.tarifaMensualPen || 0).toFixed(2)}/mes`}
                  </button>
                </div>
              </div>
            ) : (
              <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-white/85 px-3 py-2 text-[11px] text-slate-700 shadow-2xs backdrop-blur-xs overflow-hidden">
                <div className="flex items-center gap-2 font-semibold text-zinc-800">
                  <Building2 className="h-3.5 w-3.5 text-zinc-600" />
                  <span>
                    Panel del Creador · {companies.length} empresa(s) · Solo lectura en flotas
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('config')}
                  className="inline-flex items-center gap-1 font-bold text-zinc-700 hover:text-zinc-950"
                >
                  <Cloud className="h-3.5 w-3.5" />
                  <span>Ajustes</span>
                </button>
              </div>
            )}

            {/* Banner discreto no bloqueante de vencimiento / gracia / exportación pausada solo para Empresa */}
            {isEmpresaOwner &&
              (() => {
                const billingBannerKey = `${effectiveBillingState.state}_${effectiveBillingState.cutoffDateYmd}`;
                const showNotice =
                  (effectiveBillingState.state === 'WARNING' ||
                    effectiveBillingState.state === 'GRACE' ||
                    effectiveBillingState.state === 'EXPORT_LOCKED') &&
                  dismissedBillingBannerKey !== billingBannerKey;
                if (!showNotice) return null;
                const cutoffFull = formatLimaCutoffDateFull(effectiveBillingState.cutoffDateYmd);
                const isExportLocked = effectiveBillingState.state === 'EXPORT_LOCKED';
                return (
                  <div
                    className={`no-print rounded-xl border px-3.5 py-2 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2 ${
                      isExportLocked
                        ? 'border-rose-300 bg-rose-50 text-rose-950'
                        : 'border-amber-300 bg-amber-50 text-amber-950'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <AlertTriangle
                        className={`h-4 w-4 shrink-0 ${
                          isExportLocked ? 'text-rose-600' : 'text-amber-600'
                        }`}
                      />
                      <span>
                        {isExportLocked
                          ? `Tu mensualidad venció el ${cutoffFull}. El escaneo y la sincronización siguen activos, pero la exportación PDF/Excel está pausada hasta reportar tu pago.`
                          : effectiveBillingState.state === 'GRACE'
                          ? `Tu mensualidad venció el ${cutoffFull}. Reporta tu pago por Yape, Plin o transferencia (la operación sigue activa).`
                          : `Tu mensualidad vence el ${cutoffFull}. Puedes reportar tu pago desde Mi cuota y pagos.`}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setConfigInitialSection('cuota');
                          setActiveTab('config');
                        }}
                        className={`min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-bold text-white ${
                          isExportLocked
                            ? 'bg-rose-600 hover:bg-rose-700'
                            : 'bg-amber-600 hover:bg-amber-700'
                        }`}
                      >
                        Reportar pago
                      </button>
                      <button
                        type="button"
                        aria-label="Cerrar aviso de vencimiento"
                        onClick={() => setDismissedBillingBannerKey(billingBannerKey)}
                        className={`min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg ${
                          isExportLocked
                            ? 'text-rose-800 hover:bg-rose-200/70'
                            : 'text-amber-800 hover:bg-amber-200/70'
                        }`}
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })()}

            {isEmpresaOwner &&
              empresaApisQuota?.warning80 &&
              !dismissedApisBanner && (
                <div className="no-print rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs sm:text-sm text-amber-950 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                    <span>
                      Uso de consultas RENIEC/APISPERU al{' '}
                      <strong>{empresaApisQuota.percentUsed ?? 80}%</strong> este mes (
                      {empresaApisQuota.globalMonthUsed}/{empresaApisQuota.globalMonthLimit}). Los DNIs ya escaneados siguen funcionando sin costo desde caché.
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveTab('empresa')}
                      className="min-h-[40px] rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700"
                    >
                      Ver detalle
                    </button>
                    <button
                      type="button"
                      aria-label="Cerrar aviso de consultas RENIEC"
                      onClick={() => setDismissedApisBanner(true)}
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-amber-800 hover:bg-amber-200/70"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}

            {isInAppBrowser && (
              <div className="no-print rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs sm:text-sm leading-relaxed text-amber-950">
                <strong>Abriste el link dentro de WhatsApp o Messenger:</strong> para que cargue
                rápido e instales la app en tu celular, toca el menú <strong>⋮</strong> o{' '}
                <strong>Compartir</strong> y elige <strong>Abrir en Chrome / Safari</strong>.
              </div>
            )}

            {loadingLocal ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm font-medium text-slate-600">
                Cargando datos guardados en el dispositivo...
              </div>
            ) : (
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
                    canQuickAdjustStatus={!isCreator}
                    isSingleBusScoped={isSingleBusScoped}
                    busSelectionLocked={Boolean(isSingleBusScoped && visibleBuses.length <= 1)}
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
                    onToggleVoidRecord={handleToggleVoidRecord}
                    onDeleteRecord={canEditRecordsInApp ? handleDeleteRecord : undefined}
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
                    canExport={effectiveBillingState.canExport}
                    isSingleBusScoped={isSingleBusScoped}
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
                    onNotify={showToast}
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
                    canExport={effectiveBillingState.canExport}
                    garitaPhone={sheetConfig.whatsappGaritaPhone || ''}
                    ownerPhone={
                      sheetConfig.whatsappOwnerPhone || sheetConfig.whatsappAdminPhone || ''
                    }
                    signatures={garitaSignatures}
                    activeTripNumber={activeTripNumber}
                    availableTrips={availableTrips}
                    tripLabels={activeTripLabels}
                    onSelectTrip={setActiveTripNumber}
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
                      await persistBusUpdate(updatedBus, {
                        makeActive: false,
                        action: 'EDITED',
                        changedFields: Object.keys(patch),
                      });
                      await markClosedGaritaAsCorrected(
                        activeBus.id,
                        todayStr,
                        activeTripNumber,
                        'Edición de datos de bus en garita cerrada'
                      );
                      if (!options?.silent) {
                        showToast('Datos de Garita guardados en el bus.', 'ok');
                      }
                    }}
                    onSaveSignature={handleSaveSignature}
                    onSaveReturnReceipt={handleSaveReturnReceipt}
                    onUpdateRecord={handleUpdateRecord}
                    onToggleVoidRecord={handleToggleVoidRecord}
                    onAddManualPassenger={async (input) => {
                      const now = new Date();
                      const timeStr = now.toTimeString().slice(0, 8);
                      const cleanDoc = input.dni.trim().toUpperCase();
                      const cleanName = input.fullName.replace(/\s+/g, ' ').trim().toUpperCase();
                      const existingDup = visibleRecords.find(
                        (r) =>
                          !r.voided &&
                          r.date === todayStr &&
                          (r.busId ? r.busId === activeBus.id : r.plate.toUpperCase() === activeBus.plate.toUpperCase()) &&
                          (r.tripNumber ?? 1) === activeTripNumber &&
                          r.mode === 'ingreso_manana' &&
                          (r.documentType || 'DNI') === input.documentType &&
                          r.dni === cleanDoc
                      );
                      if (existingDup) {
                        showToast(
                          `${cleanName} (${input.documentType} ${cleanDoc}) ya figura en este viaje.`,
                          'info'
                        );
                        return;
                      }
                      const payloadHash = await computeScanPayloadHash(
                        `${input.documentType}:${cleanDoc}`
                      );
                      const recordId = generateSafeRecordId(todayStr, timeStr, cleanDoc);
                      const activeTripLabel = (activeTripLabels[activeTripNumber] || '').trim();
                      const manualRecord: DailyRecord = {
                        id: recordId,
                        busId: activeBus.id,
                        date: todayStr,
                        time: timeStr,
                        mode: 'ingreso_manana',
                        documentType: input.documentType,
                        dni: cleanDoc,
                        fullName: cleanName,
                        workerStatus: input.workerStatus,
                        route: activeBus.route,
                        plate: activeBus.plate,
                        driverName: activeBus.driverName,
                        company: activeBus.clientCompany,
                        supervisorNote: (input.note || '').trim() || 'Agregado manual en Garita',
                        tripNumber: activeTripNumber,
                        tripLabel: activeTripLabel || undefined,
                        syncedToSheets: false,
                        tokenSpent: false,
                        isManual: true,
                        deviceId: getOrCreateDeviceIdSync(),
                        scanSource: 'manual_control',
                        payloadHash,
                        correctionCount: 0,
                        updatedAtMs: Date.now(),
                      };
                      await handleRecordAdded(manualRecord);
                      showToast(`Pasajero manual agregado a Garita: ${cleanName}`, 'ok');
                    }}
                    onRequestConfirm={setPendingConfirm}
                    onNotify={showToast}
                    archiveSignatures={visibleGaritaSignatures}
                    buses={visibleBuses}
                  />
                )}

                {activeTab === 'empresa' && isEmpresaOwner && user && (
                  <EmpresaDashboardTab
                    user={user}
                    company={ownedCompany}
                    platformSettings={effectivePlatformSettings}
                    apisperuQuota={empresaApisQuota}
                    buses={companyAllBuses}
                    activeBus={activeBus}
                    records={visibleRecords}
                    signatures={visibleGaritaSignatures}
                    accessGrants={accessGrants}
                    auditLogs={auditLogs}
                    myPayments={myPayments}
                    todayStr={todayStr}
                    isOnline={isOnline}
                    onSelectBus={handleSelectBus}
                    onOpenConfigTab={() => {
                      setConfigInitialSection('flota');
                      setActiveTab('config');
                    }}
                    onNotify={showToast}
                  />
                )}

                {activeTab === 'empresas' && isCreator && user && (
                  <CreatorCompaniesTab
                    creatorEmail={(user.email || '').toLowerCase()}
                    platformSettings={effectivePlatformSettings}
                    companies={companies}
                    payments={allPayments}
                    auditLogs={auditLogs}
                    buses={buses}
                    records={records}
                    garitaSignatures={allGaritaSignatures}
                    accessGrants={accessGrants}
                    monthlyUsage={monthlyUsage}
                    todayStr={todayStr}
                    isOnline={isOnline}
                    sharedAppUrl={sharedAppUrl}
                    onOpenTab={(tab) => setAllowedTab(tab)}
                    onRequestConfirm={setPendingConfirm}
                    onNotify={showToast}
                  />
                )}

                {activeTab === 'config' && (isCreator || isEmpresaOwner) && (
                  <ConfigGuideTab
                    role={effectiveRole}
                    user={user}
                    isCreator={isCreator}
                    isEmpresaOwner={isEmpresaOwner}
                    canManageBuses={effectivePermissions.canManageBuses}
                    canEditBus={canEditBus}
                    canExport={effectiveBillingState.canExport}
                    accessGrants={accessGrants}
                    auditLogs={auditLogs}
                    myPayments={myPayments}
                    isOnline={isOnline}
                    onGoogleSignOut={handleGoogleSignOut}
                    buses={companyAllBuses}
                    activeBus={activeBus}
                    records={visibleRecords}
                    onSelectBus={handleSelectBus}
                    onOpenNewBus={handleRequestNewBus}
                    onOpenEditBus={(bus) => {
                      setEditingBus(bus);
                      setBusModalOpen(true);
                    }}
                    onArchiveBus={handleArchiveBus}
                    onRestoreBus={handleRestoreBus}
                    onExportArchivedBusExcel={handleExportArchivedBusExcel}
                    onPermanentDeleteBus={handlePermanentDeleteBus}
                    onExportCompanyExcel={handleExportCompanyExcel}
                    sheetConfig={sheetConfig}
                    onUpdateSheetConfig={handleSheetConfigUpdate}
                    onActivateOnlineTransfer={handleActivateOnlineTransfer}
                    onExportOfflineBackup={handleExportOfflineBackup}
                    onImportOfflineBackup={handleImportOfflineBackup}
                    sharedAppUrl={sharedAppUrl}
                    cachedDniCount={cachedDniCount}
                    pendingSyncCount={pendingSyncCount}
                    totalRecordsCount={visibleRecords.length}
                    activeCompany={ownedCompany}
                    platformSettings={effectivePlatformSettings}
                    initialSection={configInitialSection}
                    onRequestConfirm={setPendingConfirm}
                    onNotify={showToast}
                  />
                )}
              </Suspense>
            )}
          </>
        )}

        <footer className="no-print pt-3 pb-2 text-center text-xs text-zinc-400 flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
          <span>KRONOS Control de Flotas · v{CURRENT_APP_VERSION}</span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => setLegalModalTab('privacidad')}
            className="min-h-[40px] px-2 font-semibold text-zinc-300 hover:text-white underline underline-offset-2"
          >
            Política de Privacidad (Ley N° 29733)
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => setLegalModalTab('terminos')}
            className="min-h-[40px] px-2 font-semibold text-zinc-300 hover:text-white underline underline-offset-2"
          >
            Términos y Condiciones
          </button>
        </footer>
      </main>

      {!isBlocked && (
        <BottomBar
          items={navItems}
          activeId={activeTab}
          onSelect={(id) => setActiveTab(id as ActiveTab)}
          accentTone={isAuthenticatedDriver ? 'amber' : isEmpresaOwner ? 'emerald' : 'zinc'}
        />
      )}

      <Toast toast={toast} />

      {busModalOpen && (
        <BusModal
          open={busModalOpen}
          editingBus={editingBus}
          isDriverSimple={isAuthenticatedDriver}
          defaultDriverName={user?.displayName || activeBus.driverName || ''}
          canArchive={Boolean(
            effectivePermissions.canManageBuses &&
              isEmpresaOwner &&
              editingBus &&
              !editingBus.archived
          )}
          onArchive={handleArchiveBus}
          currentUserEmail={user?.email || ''}
          defaultCompanyName={ownedCompany?.companyName || ''}
          defaultCompanyRuc={ownedCompany?.ruc || ''}
          isOnline={isOnline}
          onClose={() => {
            setBusModalOpen(false);
            setEditingBus(null);
          }}
          onSave={handleSaveBusModal}
        />
      )}

      <ConfirmationModal
        confirmation={pendingConfirm}
        onClose={() => setPendingConfirm(null)}
      />

      <LegalModal
        tab={requiresLegalAcceptance ? legalModalTab || 'privacidad' : legalModalTab}
        platformSettings={effectivePlatformSettings}
        requireAcceptance={requiresLegalAcceptance}
        companyName={ownedCompany?.companyName}
        onAccept={
          requiresLegalAcceptance && ownedCompany && user
            ? async () => {
                const acceptedAtMs = await acceptCompanyLegalTerms({
                  companyId: ownedCompany.id,
                  version: currentLegalVersion,
                  actorUid: user.uid,
                  actorEmail: user.email || ownedCompany.ownerEmail,
                });
                setCompanies((prev) =>
                  prev.map((c) =>
                    c.id === ownedCompany.id
                      ? {
                          ...c,
                          legalAcceptedAtMs: acceptedAtMs,
                          legalAcceptedVersion: currentLegalVersion,
                        }
                      : c
                  )
                );
                setLegalModalTab(null);
                showToast(`Términos ${currentLegalVersion} aceptados correctamente.`, 'ok');
              }
            : undefined
        }
        onSignOut={requiresLegalAcceptance ? handleGoogleSignOut : undefined}
        onChangeTab={(nextTab) => setLegalModalTab(nextTab)}
        onClose={() => {
          if (!requiresLegalAcceptance) setLegalModalTab(null);
        }}
      />
    </div>
  );
}
