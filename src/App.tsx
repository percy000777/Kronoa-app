import React, {Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  BellRing,
  Building2,
  Bus,
  CheckCircle2,
  ClipboardList,
  Clock,
  Cloud,
  FileText,
  KeyRound,
  LogOut,
  MessageCircle,
  Plus,
  QrCode,
  RefreshCw,
  Settings,
  ShieldCheck,
  Users,
  Webhook,
  WifiOff,
} from 'lucide-react';
import {BusModal} from './components/BusModal';
import {ConfirmationModal} from './components/ConfirmationModal';
import {LegalModal, type LegalTab} from './components/LegalModal';
import {ProviderContactCard} from './components/ProviderContactCard';
import {PWAInstallButton} from './components/PWAInstallButton';
import {RegisterTab} from './components/RegisterTab';
import {SupportBotDrawer} from './components/SupportBotDrawer';
import {useOnlineStatus} from './hooks/useOnlineStatus';
import {usePWAInstall} from './hooks/usePWAInstall';
import {isEmbeddedInAppBrowser} from './utils/appUrls';

function lazyWithRetry<T extends React.ComponentType<any>>(
  importer: () => Promise<{default: T}>
) {
  return lazy(async () => {
    try {
      return await importer();
    } catch (err) {
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        const key = 'kronos_chunk_autoreload';
        const last = Number(sessionStorage.getItem(key) || '0');
        if (Date.now() - last > 15000) {
          sessionStorage.setItem(key, String(Date.now()));
          if ('serviceWorker' in navigator) {
            const regs = await navigator.serviceWorker.getRegistrations().catch(() => []);
            await Promise.all(regs.map((r) => r.unregister().catch(() => {})));
          }
          if ('caches' in window) {
            const keys = await caches.keys().catch(() => []);
            await Promise.all(keys.map((k) => caches.delete(k).catch(() => {})));
          }
          window.location.reload();
          return new Promise<never>(() => {});
        }
      }
      throw err;
    }
  });
}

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
const GaritaTab = lazyWithRetry(() =>
  import('./components/GaritaTab').then((m) => ({default: m.GaritaTab}))
);
const WhatsAppTab = lazyWithRetry(() =>
  import('./components/WhatsAppTab').then((m) => ({default: m.WhatsAppTab}))
);
import {
  DEFAULT_PLATFORM_SETTINGS,
  OWNER_ADMIN_EMAIL,
  buildRecordAllowedEmails,
  checkIsDelegatedAdmin,
  claimDriverKey,
  clearOwnerDesignation,
  computeCompanyLicenseStatus,
  confirmCompanyPurchase,
  createDriverInvite,
  deleteBusFromFirestore,
  deleteDailyRecordFromFirestore,
  deleteDriverInvite,
  isOwnerAdminUser,
  pushDailyRecordToFirestore,
  pushGaritaSignaturesToFirestore,
  removeAccessGrant,
  sanitizeId,
  subscribeAccessRequests,
  subscribeAllAccessGrants,
  subscribeCompanies,
  subscribeDailyRecords,
  subscribeDriverInvites,
  subscribeGaritaSignatures,
  subscribeMyAccessGrant,
  subscribeOwnerDesignation,
  subscribePlatformSettings,
  subscribeSharedBuses,
  syncAllBusesToFirestore,
  syncBusToFirestore,
  testFirestoreConnection,
  upsertAccessGrant,
  upsertMyAccessRequest,
  upsertOwnerDesignation,
} from './services/firebaseDb';
import {
  googleSignIn,
  initAuth,
  logout,
} from './services/googleAuth';
import {
  bulkPutCachedDnisLocal,
  bulkPutDailyRecordsLocal,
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
  getAllRosterLocal,
  getGaritaSignaturesLocal,
  getMeta,
  importOfflineSnapshot,
  putBusLocal,
  putDailyRecordLocal,
  putGaritaSignaturesLocal,
  putRosterMemberLocal,
  setMeta,
} from './services/offlineDb';
import {buildGaritaRows} from './services/pdfExport';
import type {
  AccessGrant,
  AccessPermissions,
  AccessRequest,
  BusUnit,
  CachedDniRecord,
  CompanyLicense,
  DailyRecord,
  DriverInvite,
  GaritaPartySignature,
  GaritaReturnReceipt,
  GaritaSignatures,
  MakeIntegrationStatus,
  OwnerDesignation,
  PendingConfirmation,
  PlatformSettingsConfig,
  RosterMember,
  SheetConfig,
  TripConfig,
  UserRole,
} from './types';

type ActiveTab = 'registro' | 'control' | 'garita' | 'whatsapp' | 'empresas' | 'make' | 'config';
type PortalMode = 'default' | 'empresa' | 'chofer';

function getInitialPortalMode(): PortalMode {
  if (typeof window === 'undefined') return 'default';
  const raw = (new URLSearchParams(window.location.search).get('modo') || '').trim().toLowerCase();
  if (raw === 'empresa' || raw === 'chofer') {
    try {
      sessionStorage.setItem('kronos_portal_mode', raw);
    } catch {
      // ignore
    }
    return raw;
  }
  try {
    const saved = sessionStorage.getItem('kronos_portal_mode');
    if (saved === 'empresa' || saved === 'chofer') return saved;
  } catch {
    // ignore
  }
  return 'default';
}

function getInitialTabFromUrl(): ActiveTab {
  if (typeof window === 'undefined') return 'registro';
  const param = new URLSearchParams(window.location.search).get('tab');
  if (param === 'make') return 'make';
  if (
    param === 'registro' ||
    param === 'control' ||
    param === 'garita' ||
    param === 'whatsapp' ||
    param === 'empresas' ||
    param === 'config'
  ) {
    return param;
  }
  return 'registro';
}

function getTodayStr(): string {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 10);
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
  const todayStr = useMemo(() => getTodayStr(), []);

  const [activeTab, setActiveTab] = useState<ActiveTab>(getInitialTabFromUrl);
  const [legalModalTab, setLegalModalTab] = useState<LegalTab | null>(null);
  const [portalMode, setPortalMode] = useState<PortalMode>(getInitialPortalMode);
  const [role, setRole] = useState<UserRole>('chofer');
  const [buses, setBuses] = useState<BusUnit[]>([createDefaultBusUnit()]);
  const [activeBusId, setActiveBusId] = useState<string>('bus_principal');
  const [sheetConfig, setSheetConfig] = useState<SheetConfig>(DEFAULT_SHEET_CONFIG);

  const [busModalOpen, setBusModalOpen] = useState(false);
  const [editingBus, setEditingBus] = useState<BusUnit | null>(null);

  const [roster, setRoster] = useState<RosterMember[]>([]);
  const [records, setRecords] = useState<DailyRecord[]>([]);
  const [cachedDniCount, setCachedDniCount] = useState(0);
  const [loadingLocal, setLoadingLocal] = useState(true);

  const [user, setUser] = useState<User | null>(null);
  const [authInitialized, setAuthInitialized] = useState(false);
  const [signingInGate, setSigningInGate] = useState(false);
  const [authGateError, setAuthGateError] = useState<string | null>(null);
  const [isDelegatedAdmin, setIsDelegatedAdmin] = useState(false);
  const [ownerDesignation, setOwnerDesignation] = useState<OwnerDesignation | null>(null);
  const [accessGrants, setAccessGrants] = useState<AccessGrant[]>([]);
  const [myGrant, setMyGrant] = useState<AccessGrant | null>(null);
  const [grantResolved, setGrantResolved] = useState(false);

  const [platformSettings, setPlatformSettings] = useState<PlatformSettingsConfig>(
    DEFAULT_PLATFORM_SETTINGS
  );
  const [companies, setCompanies] = useState<CompanyLicense[]>([]);
  const [companiesLoaded, setCompaniesLoaded] = useState(false);
  const [driverInvites, setDriverInvites] = useState<DriverInvite[]>([]);
  const [accessRequests, setAccessRequests] = useState<AccessRequest[]>([]);
  const [accessRequestsLoaded, setAccessRequestsLoaded] = useState(false);
  const [reqCompanyInput, setReqCompanyInput] = useState('');
  const [reqPhoneInput, setReqPhoneInput] = useState('');
  const [savingAccessReq, setSavingAccessReq] = useState(false);
  const [accessReqSaved, setAccessReqSaved] = useState(false);

  // Confirmación de compra del Dueño Comprador (correo Google + código emitido por el Creador)
  const [confirmEmailInput, setConfirmEmailInput] = useState('');
  const [confirmCodeInput, setConfirmCodeInput] = useState('');
  const [confirmingPurchase, setConfirmingPurchase] = useState(false);
  const [confirmPurchaseError, setConfirmPurchaseError] = useState<string | null>(null);
  // Activación rápida de Chofer por Bus (código DRXXXXXX emitido por el Dueño o Creador)
  const [driverKeyInput, setDriverKeyInput] = useState('');
  const [claimingDriverKey, setClaimingDriverKey] = useState(false);
  const [driverClaimError, setDriverClaimError] = useState<string | null>(null);
  const [cloudBusesLoaded, setCloudBusesLoaded] = useState(false);

  const [toast, setToast] = useState<{text: string; tone: 'ok' | 'err' | 'info'} | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation | null>(null);
  const [apisperuOk, setApisPeruOk] = useState<boolean | null>(null);
  const [unlockedPinLevel, setUnlockedPinLevel] = useState<'none' | 'chofer' | 'admin'>('none');
  const [garitaSignatures, setGaritaSignatures] = useState<GaritaSignatures>({
    busId: 'bus_principal',
    date: todayStr,
  });
  const [makeStatus, setMakeStatus] = useState<MakeIntegrationStatus | null>(null);
  const [manualTransferring, setManualTransferring] = useState(false);
  const [sharedAppUrl, setSharedAppUrl] = useState<string>('');
  const [serverCustomDomain, setServerCustomDomain] = useState<string>('');
  const isInAppBrowser = useMemo(() => isEmbeddedInAppBrowser(), []);
  const isCloudFlushingRef = useRef(false);
  const initialBusCloudPushRef = useRef(false);
  const activeBusIdRef = useRef(activeBusId);
  activeBusIdRef.current = activeBusId;

  const isCreator = useMemo(() => isOwnerAdminUser(user), [user]);

  const ownedCompany = useMemo(
    () =>
      companies.find(
        (c) => Boolean(user?.email) && c.ownerEmail === user!.email!.toLowerCase()
      ) || null,
    [companies, user]
  );

  const activeCompany = useMemo(
    () =>
      ownedCompany ||
      (myGrant?.companyId ? companies.find((c) => c.id === myGrant.companyId) : null) ||
      (isCreator ? null : companies[0] || null),
    [ownedCompany, myGrant, companies, isCreator]
  );

  const activeLicenseStatus = useMemo(
    () => computeCompanyLicenseStatus(activeCompany),
    [activeCompany]
  );

  const isLicenseBlocked = useMemo(
    () => Boolean(user && !isCreator && activeCompany && !activeLicenseStatus.active),
    [user, isCreator, activeCompany, activeLicenseStatus.active]
  );

  const isPendingBuyerConfirmation = useMemo(
    () => Boolean(user && !isCreator && ownedCompany && ownedCompany.buyerConfirmed === false),
    [user, isCreator, ownedCompany]
  );

  const alertDaysThreshold = Math.max(1, Math.min(29, platformSettings.alertDaysBefore || 2));

  const isExpiringSoon = useMemo(
    () =>
      Boolean(
        user &&
          !isCreator &&
          ownedCompany &&
          activeLicenseStatus.active &&
          activeLicenseStatus.daysRemaining <= alertDaysThreshold
      ),
    [user, isCreator, ownedCompany, activeLicenseStatus.active, activeLicenseStatus.daysRemaining, alertDaysThreshold]
  );

  const isDesignatedOwner = useMemo(
    () =>
      Boolean(
        user?.email &&
          user.emailVerified &&
          ownerDesignation?.ownerEmail &&
          user.email.toLowerCase() === ownerDesignation.ownerEmail.toLowerCase()
      ),
    [user, ownerDesignation]
  );

  // En nube (Google Auth): el Creador, 1 Dueño designado, Dueño comprador de empresa o admin delegado tienen gestión total de su empresa
  const isAdmin = useMemo(
    () => isCreator || isDesignatedOwner || isDelegatedAdmin || Boolean(ownedCompany),
    [isCreator, isDesignatedOwner, isDelegatedAdmin, ownedCompany]
  );

  // Acceso exclusivo a TODAS las funciones (Make y Bots, Control de Accesos, Claves Maestras, Eliminar Buses)
  const isCreatorOrOwner = useMemo(
    () => (user ? isAdmin : role === 'duena'),
    [user, isAdmin, role]
  );

  const effectiveRole: UserRole = useMemo(() => {
    if (isAdmin) return 'duena';
    if (user && myGrant?.active) {
      return myGrant.role === 'chofer' ? 'chofer' : 'supervisor';
    }
    return role;
  }, [user, isAdmin, myGrant, role]);

  const isSingleBusScoped = useMemo(
    () => effectiveRole === 'chofer' && !isAdmin && unlockedPinLevel !== 'admin',
    [effectiveRole, isAdmin, unlockedPinLevel]
  );

  // Permisos efectivos:
  // - Creador y Dueño de Empresa = Acceso al 100% de su empresa
  // - Administradores Limitados (Supervisor) = solo módulos y buses marcados
  // - Chofer = EXCLUSIVAMENTE Escaneo (Registro), Control Diario y Garita PDF de su bus (sin WhatsApp, sin Config/Guía)
  const effectivePermissions: AccessPermissions = useMemo(() => {
    if (isCreatorOrOwner || (!user && unlockedPinLevel === 'admin' && role === 'duena')) {
      return {
        canScan: true,
        canViewControl: true,
        canExportGarita: true,
        canSendWhatsapp: true,
        canEditRoster: true,
        canManageBuses: true,
      };
    }

    if (user) {
      if (!myGrant || !myGrant.active) {
        return {
          canScan: false,
          canViewControl: false,
          canExportGarita: false,
          canSendWhatsapp: false,
          canEditRoster: false,
          canManageBuses: false,
        };
      }
      if (myGrant.role === 'chofer') {
        return {
          canScan: myGrant.canScan,
          canViewControl: myGrant.canViewControl,
          canExportGarita: myGrant.canExportGarita,
          canSendWhatsapp: false,
          canEditRoster: false,
          canManageBuses: false,
        };
      }
      return {
        canScan: myGrant.canScan,
        canViewControl: myGrant.canViewControl,
        canExportGarita: myGrant.canExportGarita,
        canSendWhatsapp: myGrant.canSendWhatsapp,
        canEditRoster: myGrant.canEditRoster,
        canManageBuses: myGrant.canManageBuses,
      };
    }

    if (isSingleBusScoped) {
      return {
        canScan: true,
        canViewControl: true,
        canExportGarita: true,
        canSendWhatsapp: false,
        canEditRoster: false,
        canManageBuses: false,
      };
    }

    return {
      canScan: true,
      canViewControl: true,
      canExportGarita: true,
      canSendWhatsapp: true,
      canEditRoster: true,
      canManageBuses: true,
    };
  }, [user, role, isCreatorOrOwner, myGrant, unlockedPinLevel, isSingleBusScoped]);

  const scopedAccessGrants = useMemo(() => {
    if (!user || isCreator || !activeCompany) return accessGrants;
    const ownerEm = (user.email || '').toLowerCase();
    return accessGrants.filter(
      (g) =>
        g.companyId === activeCompany.id ||
        (g.companyOwnerEmail || '').toLowerCase() === ownerEm
    );
  }, [user, isCreator, activeCompany, accessGrants]);

  const scopedDriverInvites = useMemo(() => {
    if (!user || isCreator || !activeCompany) return driverInvites;
    const ownerEm = (user.email || '').toLowerCase();
    return driverInvites.filter(
      (d) =>
        d.companyId === activeCompany.id ||
        d.companyOwnerEmail.toLowerCase() === ownerEm
    );
  }, [user, isCreator, activeCompany, driverInvites]);

  const visibleBuses = useMemo(() => {
    if (!user || isCreator) return buses;
    const userEmail = (user.email || '').toLowerCase();
    if (isAdmin) {
      if (!activeCompany) return [];
      const companyOwner = activeCompany.ownerEmail.toLowerCase();
      return buses.filter(
        (b) =>
          b.companyId === activeCompany.id ||
          (b.companyOwnerEmail || '').toLowerCase() === companyOwner ||
          (!b.companyId && (b.creatorEmail || '').toLowerCase() === userEmail)
      );
    }
    if (!myGrant || !myGrant.active) return [];
    const companyScoped = myGrant.companyId
      ? buses.filter(
          (b) =>
            b.companyId === myGrant.companyId ||
            (!b.companyId &&
              Boolean(myGrant.companyOwnerEmail) &&
              (b.companyOwnerEmail || '').toLowerCase() ===
                myGrant.companyOwnerEmail!.toLowerCase())
        )
      : buses;
    if (!myGrant.allowedBusIds || myGrant.allowedBusIds.length === 0) {
      return companyScoped;
    }
    return companyScoped.filter(
      (b) =>
        myGrant.allowedBusIds.includes(b.id) ||
        (Boolean(userEmail) && (b.driverEmail || '').toLowerCase() === userEmail)
    );
  }, [user, isCreator, isAdmin, activeCompany, myGrant, buses]);

  const activeBus = useMemo(() => {
    const matched = visibleBuses.find((b) => b.id === activeBusId) || visibleBuses[0];
    if (matched) return matched;
    if (!user || isCreator) {
      return buses[0] || createDefaultBusUnit();
    }
    return {
      ...createDefaultBusUnit({
        driverName: user.displayName || 'Sin Bus',
        plate: 'SIN-BUS',
        route: 'Sin Asignar',
        company: activeCompany?.companyName || 'KRONOS',
        shift: 'MAÑANA',
      }),
      id: 'placeholder_empty',
      companyId: activeCompany?.id,
      companyOwnerEmail: activeCompany?.ownerEmail,
    };
  }, [visibleBuses, activeBusId, user, isCreator, buses, activeCompany]);

  const visibleRecords = useMemo(() => {
    if (!user || isCreator) return records;
    const allowedBusIdSet = new Set(visibleBuses.map((b) => b.id));
    const allowedPlateSet = new Set(visibleBuses.map((b) => b.plate.toUpperCase()));
    return records.filter((r) => {
      // Para el Dueño de Empresa, conservar 100% de sus registros históricos aunque haya eliminado un bus
      if (isAdmin && activeCompany) {
        const ownerEm = activeCompany.ownerEmail.toLowerCase();
        const compLower = activeCompany.companyName.trim().toLowerCase();
        return (
          r.companyId === activeCompany.id ||
          (r.companyOwnerEmail || '').toLowerCase() === ownerEm ||
          (!r.companyId && compLower.length > 0 && r.company.trim().toLowerCase() === compLower) ||
          (r.busId ? allowedBusIdSet.has(r.busId) : false)
        );
      }
      return (
        (r.busId ? allowedBusIdSet.has(r.busId) : false) ||
        (!r.busId && allowedPlateSet.has(r.plate.toUpperCase()))
      );
    });
  }, [user, isCreator, isAdmin, activeCompany, visibleBuses, records]);

  const isAuthenticatedDriver = useMemo(
    () => Boolean(user && effectiveRole === 'chofer' && myGrant?.active),
    [user, effectiveRole, myGrant?.active]
  );

  const canCreateBus = effectivePermissions.canManageBuses;

  const canEditBus = useCallback(
    (bus: BusUnit) => {
      if (effectivePermissions.canManageBuses) return true;
      if (isAuthenticatedDriver || effectiveRole === 'chofer') {
        return unlockedPinLevel === 'admin';
      }
      const userEmail = (user?.email || '').toLowerCase();
      if (
        user &&
        myGrant?.active &&
        userEmail &&
        (bus.creatorEmail || '').toLowerCase() === userEmail
      ) {
        return true;
      }
      return false;
    },
    [
      effectivePermissions.canManageBuses,
      isAuthenticatedDriver,
      effectiveRole,
      user,
      myGrant,
      unlockedPinLevel,
    ]
  );

  const showToast = useCallback((text: string, tone: 'ok' | 'err' | 'info' = 'info') => {
    setToast({text, tone});
    setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  }, []);

  // Probar conexión a Firestore solo cuando el usuario haya iniciado sesión
  useEffect(() => {
    if (!user) return;
    testFirestoreConnection();
  }, [user]);

  // Cargar datos offline desde IndexedDB en 2 fases para arranque ultra rápido
  useEffect(() => {
    let mounted = true;
    async function loadInitial() {
      try {
        const [savedRole, savedTrip, savedSheet, savedBuses, savedActiveBusId] = await Promise.all([
          getMeta<UserRole>('user_role', 'chofer'),
          getMeta<TripConfig>('trip_config', DEFAULT_TRIP_CONFIG),
          getMeta<SheetConfig>('sheet_config', DEFAULT_SHEET_CONFIG),
          getAllBusesLocal(),
          getMeta<string>('active_bus_id', ''),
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
        if (mounted) setLoadingLocal(false);

        // Hidratación secundaria en segundo plano sin bloquear el primer pintado
        Promise.all([
          getAllRosterLocal(),
          getAllDailyRecordsLocal(),
          getAllCachedDnisLocal(),
        ])
          .then(([localRoster, localRecords, localCache]) => {
            if (!mounted) return;
            setRoster(localRoster);
            setRecords(localRecords);
            setCachedDniCount(localCache.length);
          })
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

  // Cargar firmas digitales de Garita para el bus activo y fecha actual
  useEffect(() => {
    let mounted = true;
    getGaritaSignaturesLocal(activeBus.id, todayStr)
      .then((saved) => {
        if (!mounted) return;
        setGaritaSignatures(
          saved || {
            busId: activeBus.id,
            date: todayStr,
          }
        );
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [activeBus.id, todayStr]);

  // Estado ligero del servidor (URL compartible, dominio Render e icono PWA) cuando hay red
  useEffect(() => {
    if (!isOnline) return;
    const timer = setTimeout(() => {
      fetch('/api/health', {signal: AbortSignal.timeout(4500)})
        .then((r) => r.json())
        .then((d: {apisperuConfigured?: boolean; sharedAppUrl?: string; customPublicUrl?: string}) => {
          setApisPeruOk(Boolean(d.apisperuConfigured));
          if (d.sharedAppUrl) setSharedAppUrl(d.sharedAppUrl);
          if (d.customPublicUrl) setServerCustomDomain(d.customPublicUrl);
        })
        .catch(() => {});
    }, 100);
    return () => clearTimeout(timer);
  }, [isOnline]);

  // Pre-sincronizar caché DNI (solo usuarios autorizados con token Bearer) y Make (solo Creador)
  useEffect(() => {
    if (!isOnline || !user || isLicenseBlocked) return;
    const isAuthorized = isAdmin || Boolean(myGrant?.active);
    if (!isAuthorized) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const idToken = await user.getIdToken();
        if (cancelled) return;
        const authHeaders = {Authorization: `Bearer ${idToken}`};

        fetch('/api/cache/dni', {
          headers: authHeaders,
          signal: AbortSignal.timeout(4500),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then(async (data: {records?: CachedDniRecord[]} | null) => {
            if (!cancelled && data?.records && data.records.length > 0) {
              await bulkPutCachedDnisLocal(data.records);
              const allLocal = await getAllCachedDnisLocal();
              if (!cancelled) setCachedDniCount(allLocal.length);
            }
          })
          .catch(() => {});

        if (isCreator) {
          fetch('/api/integrations/make', {signal: AbortSignal.timeout(4500)})
            .then((r) => r.json())
            .then((data: MakeIntegrationStatus) => {
              if (!cancelled) setMakeStatus(data);
            })
            .catch(() => {});
        }
      } catch {
        // ignore token error
      }
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOnline, user, isAdmin, myGrant?.active, isLicenseBlocked, isCreator]);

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
            setAccessGrants([]);
            setDriverInvites([]);
            setSheetConfig(DEFAULT_SHEET_CONFIG);
            initialBusCloudPushRef.current = false;
          }
          if (prevEmail !== nextEmail) {
            await setMeta('last_auth_email', nextEmail).catch(() => {});
          }
          setConfirmEmailInput((prev) => prev || nextEmail);
        }
        setUser(u);
        setAuthInitialized(true);
        setAuthGateError(null);
      },
      () => {
        setUser(null);
        setAuthInitialized(true);
        setIsDelegatedAdmin(false);
        setOwnerDesignation(null);
        setAccessGrants([]);
        setDriverInvites([]);
        setAccessRequests([]);
        setAccessRequestsLoaded(false);
        setReqCompanyInput('');
        setReqPhoneInput('');
        setAccessReqSaved(false);
        setMyGrant(null);
        setGrantResolved(false);
        setCompanies([]);
        setCompaniesLoaded(false);
        setCloudBusesLoaded(false);
        setConfirmEmailInput('');
        setConfirmCodeInput('');
        setConfirmPurchaseError(null);
        setDriverKeyInput('');
        setDriverClaimError(null);
        initialBusCloudPushRef.current = false;
      }
    );
    return () => unsub();
  }, []);

  // Verificar si el usuario autenticado es admin delegado o Dueño designado
  useEffect(() => {
    if (!user || isCreator) {
      setIsDelegatedAdmin(false);
      return;
    }
    checkIsDelegatedAdmin(user.uid)
      .then(setIsDelegatedAdmin)
      .catch(() => setIsDelegatedAdmin(false));
  }, [user, isCreator]);

  useEffect(() => {
    if (!user || !user.email) {
      setOwnerDesignation(null);
      return;
    }
    return subscribeOwnerDesignation(isCreator, setOwnerDesignation, () => {});
  }, [user, isCreator]);

  // Hidratar caché local de permisos inmediatamente (tanto offline como en señal lenta para que nunca se cuelgue al abrir)
  useEffect(() => {
    if (!user?.email || grantResolved) return;
    let cancelled = false;
    const email = user.email.toLowerCase();
    getMeta<{
      myGrant?: AccessGrant | null;
      isDelegatedAdmin?: boolean;
      ownerDesignation?: OwnerDesignation | null;
      companies?: CompanyLicense[];
    } | null>(`auth_snapshot_${email}`, null)
      .then((snap) => {
        if (cancelled || !snap) return;
        if (snap.isDelegatedAdmin) setIsDelegatedAdmin(true);
        if (snap.ownerDesignation) setOwnerDesignation(snap.ownerDesignation);
        if (snap.companies && snap.companies.length > 0) setCompanies(snap.companies);
        if (snap.myGrant !== undefined) setMyGrant(snap.myGrant);
        setGrantResolved(true);
      })
      .catch(() => {});

    const fallbackTimer = setTimeout(() => {
      if (!cancelled) {
        setGrantResolved(true);
      }
    }, 3500);

    return () => {
      cancelled = true;
      clearTimeout(fallbackTimer);
    };
  }, [user, grantResolved]);

  // Guardar snapshot ligero de permisos en IndexedDB cuando esté resuelto en línea
  useEffect(() => {
    if (!user?.email || !grantResolved || !isOnline) return;
    const email = user.email.toLowerCase();
    setMeta(`auth_snapshot_${email}`, {
      myGrant,
      isDelegatedAdmin,
      ownerDesignation,
      companies,
    }).catch(() => {});
  }, [user, grantResolved, isOnline, myGrant, isDelegatedAdmin, ownerDesignation, companies]);

  // Suscripción en tiempo real a licencias multi-empresa, accesos, buses, registros y firmas
  useEffect(() => {
    if (!user || !user.email) {
      setGrantResolved(false);
      return;
    }

    const unsubs: Array<() => void> = [];
    const email = user.email.toLowerCase();

    unsubs.push(subscribePlatformSettings(setPlatformSettings, () => {}));
    unsubs.push(
      subscribeAccessRequests(
        user.uid,
        isCreator,
        (nextReqs) => {
          setAccessRequests(nextReqs);
          setAccessRequestsLoaded(true);
        },
        () => {
          setAccessRequestsLoaded(true);
        }
      )
    );
    unsubs.push(
      subscribeCompanies(
        email,
        isCreator,
        (nextCompanies) => {
          setCompanies(nextCompanies);
          setCompaniesLoaded(true);
        },
        () => {
          setCompaniesLoaded(true);
        }
      )
    );

    unsubs.push(
      subscribeDailyRecords(
        email,
        isCreator,
        async (cloudRecords) => {
          if (cloudRecords.length > 0) {
            await bulkPutDailyRecordsLocal(cloudRecords).catch(() => {});
          }
          const localAll = await getAllDailyRecordsLocal().catch(() => [] as DailyRecord[]);
          const cloudById = new Map(cloudRecords.map((r) => [r.id, r]));
          const mergedMap = new Map<string, DailyRecord>();
          for (const cr of cloudRecords) mergedMap.set(cr.id, cr);
          for (const lr of localAll) {
            if (!cloudById.has(lr.id) && !lr.syncedToCloud) {
              mergedMap.set(lr.id, lr);
            }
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
            const local = await getGaritaSignaturesLocal(sig.busId, sig.date).catch(() => undefined);
            const mergedSig: GaritaSignatures = {
              ...(local || {}),
              ...sig,
              driver: sig.driver || local?.driver,
              garita: sig.garita || local?.garita,
              returnReceipt: sig.returnReceipt || local?.returnReceipt,
            };
            await putGaritaSignaturesLocal(mergedSig).catch(() => {});
            if (sig.busId === activeBusIdRef.current && sig.date === todayStr) {
              setGaritaSignatures(mergedSig);
            }
          }
        },
        () => {}
      )
    );

    if (isAdmin) {
      setGrantResolved(true);
      unsubs.push(
        subscribeAllAccessGrants(
          email,
          isCreator,
          (grants) => {
            setAccessGrants(grants);
          },
          () => {}
        )
      );
      unsubs.push(
        subscribeDriverInvites(
          email,
          isCreator,
          (invites) => {
            setDriverInvites(invites);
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
    } else {
      unsubs.push(
        subscribeMyAccessGrant(
          email,
          (grant) => {
            setMyGrant(grant);
            setGrantResolved(true);
          },
          () => {
            setGrantResolved(true);
          }
        )
      );
      unsubs.push(
        subscribeSharedBuses(
          email,
          false,
          async (cloudBuses) => {
            if (cloudBuses.length > 0) {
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
    }

    return () => {
      for (const u of unsubs) u();
    };
  }, [user, isCreator, isAdmin, todayStr]);

  // Registrar automáticamente a cualquier usuario Gmail nuevo en "Solicitudes de Acceso Gmail"
  useEffect(() => {
    if (
      !user ||
      !user.email ||
      !user.emailVerified ||
      !isOnline ||
      !grantResolved ||
      !companiesLoaded ||
      !accessRequestsLoaded ||
      isCreator ||
      isAdmin ||
      Boolean(myGrant) ||
      Boolean(ownedCompany) ||
      accessRequests.length > 0
    ) {
      return;
    }
    upsertMyAccessRequest(user).catch(() => {});
  }, [
    user,
    isOnline,
    grantResolved,
    companiesLoaded,
    accessRequestsLoaded,
    isCreator,
    isAdmin,
    myGrant,
    ownedCompany,
    accessRequests.length,
  ]);

  const myAccessRequest = useMemo(() => {
    if (!user || isCreator) return null;
    return accessRequests.find((r) => r.uid === user.uid) || accessRequests[0] || null;
  }, [user, isCreator, accessRequests]);

  const pendingAccessRequestsCount = useMemo(
    () => accessRequests.filter((r) => r.status === 'PENDING').length,
    [accessRequests]
  );

  // Empujar buses locales iniciales a Firestore (aislando bus_principal para cada empresa compradora)
  useEffect(() => {
    if (
      loadingLocal ||
      !cloudBusesLoaded ||
      !companiesLoaded ||
      !user ||
      !isAdmin ||
      !isOnline ||
      isPendingBuyerConfirmation ||
      buses.length === 0 ||
      initialBusCloudPushRef.current
    ) {
      return;
    }
    if (!isCreator && !activeCompany?.id) {
      return;
    }
    initialBusCloudPushRef.current = true;
    (async () => {
      try {
        let busesToPush = buses;
        if (activeCompany && !isCreator) {
          const needsMigration =
            buses.length === 1 && buses[0].id === 'bus_principal' && !buses[0].companyId;
          if (needsMigration) {
            const scopedId = `bus_${sanitizeId(activeCompany.id)}_01`;
            const migratedBus: BusUnit = {
              ...buses[0],
              id: scopedId,
              clientCompany: activeCompany.companyName,
              companyRuc: activeCompany.ruc || buses[0].companyRuc || '',
              companyId: activeCompany.id,
              companyOwnerEmail: activeCompany.ownerEmail,
              creatorEmail: (user.email || activeCompany.ownerEmail || OWNER_ADMIN_EMAIL).toLowerCase(),
            };
            await deleteBusLocal('bus_principal').catch(() => {});
            await putBusLocal(migratedBus);
            await setMeta('active_bus_id', scopedId);
            setBuses([migratedBus]);
            setActiveBusId(scopedId);
            busesToPush = [migratedBus];
          } else {
            busesToPush = buses
              .filter((b) => b.id !== 'bus_principal' || Boolean(b.companyId))
              .map((b) => ({
                ...b,
                companyId: b.companyId || activeCompany.id,
                companyOwnerEmail: b.companyOwnerEmail || activeCompany.ownerEmail,
              }));
          }
        }
        if (busesToPush.length === 0) return;
        await syncAllBusesToFirestore(
          busesToPush,
          user.uid,
          scopedAccessGrants,
          user.email || OWNER_ADMIN_EMAIL,
          ownerDesignation?.ownerEmail,
          activeCompany?.ownerEmail
        );
      } catch {
        initialBusCloudPushRef.current = false;
      }
    })();
  }, [
    loadingLocal,
    cloudBusesLoaded,
    companiesLoaded,
    user,
    isAdmin,
    isCreator,
    isOnline,
    isPendingBuyerConfirmation,
    buses,
    scopedAccessGrants,
    ownerDesignation?.ownerEmail,
    activeCompany,
  ]);

  // Alerta automática previa al vencimiento de licencia / prueba gratis
  useEffect(() => {
    if (
      !user ||
      !isExpiringSoon ||
      !activeCompany ||
      isPendingBuyerConfirmation ||
      isLicenseBlocked
    ) {
      return;
    }
    const storageKey = `kronos_expiry_alert_${activeCompany.id}_${todayStr}`;
    try {
      if (localStorage.getItem(storageKey)) return;
      localStorage.setItem(storageKey, '1');
    } catch {
      // ignore storage quota errors
    }

    if (
      ownedCompany &&
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      try {
        new Notification(`KRONOS · Quedan ${activeLicenseStatus.daysRemaining} día(s)`, {
          body: `Tu licencia de ${activeCompany.companyName} vence pronto. Comunícate con ${OWNER_ADMIN_EMAIL} para renovarla.`,
          icon: '/kronos-icon-192.png',
        });
      } catch {
        // ignore notification errors on unsupported browsers
      }
    }

    if (isOnline) {
      fetch('/api/integrations/make/dispatch', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          event: 'license_expiring_soon',
          silentIfUnconfigured: true,
          payload: {
            companyId: activeCompany.id,
            companyName: activeCompany.companyName,
            ownerEmail: activeCompany.ownerEmail,
            ownerPhone: activeCompany.ownerPhone || '',
            daysRemaining: activeLicenseStatus.daysRemaining,
            effectiveEndsAtMs: activeLicenseStatus.effectiveEndsAtMs,
          },
        }),
      }).catch(() => {});
    }
  }, [
    user,
    isExpiringSoon,
    activeCompany,
    ownedCompany,
    isPendingBuyerConfirmation,
    isLicenseBlocked,
    todayStr,
    isOnline,
    activeLicenseStatus.daysRemaining,
    activeLicenseStatus.effectiveEndsAtMs,
  ]);

  // Vaciar cola de registros locales hacia Firestore en tiempo real (Chofer -> Dueño y Creador)
  useEffect(() => {
    if (loadingLocal || !user || !isOnline || isLicenseBlocked || isCloudFlushingRef.current) {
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
            companyId: rec.companyId || targetBus.companyId || activeCompany?.id,
            companyOwnerEmail:
              rec.companyOwnerEmail || targetBus.companyOwnerEmail || activeCompany?.ownerEmail,
            driverEmail: rec.driverEmail || targetBus.driverEmail || actorEmail,
          };
          const allowedEmails = buildRecordAllowedEmails(
            enriched,
            targetBus,
            scopedAccessGrants,
            actorEmail,
            ownerDesignation?.ownerEmail,
            enriched.companyOwnerEmail
          );
          await pushDailyRecordToFirestore(enriched, user.uid, allowedEmails, {
            createOnly: isAuthenticatedDriver || effectiveRole === 'chofer',
          });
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
    isLicenseBlocked,
    records,
    buses,
    activeBus,
    activeCompany,
    scopedAccessGrants,
    ownerDesignation?.ownerEmail,
  ]);

  const handleRoleChange = async (nextRole: UserRole) => {
    setRole(nextRole);
    await setMeta('user_role', nextRole);
    showToast(
      `Modo cambiado a ${
        nextRole === 'duena'
          ? 'Dueño / Creador (Acceso Total 100%)'
          : nextRole === 'supervisor'
          ? 'Supervisor (Administrador Limitado)'
          : 'Chofer (Solo su Bus)'
      }`,
      'info'
    );
  };

  const handleSelectBus = async (busId: string) => {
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

  const handleGoogleSignIn = async () => {
    setSigningInGate(true);
    setAuthGateError(null);
    try {
      const res = await googleSignIn();
      setUser(res.user);
      showToast('Sesión de Google conectada', 'ok');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo iniciar sesión con Google. Verifica ventanas emergentes o conexión.';
      setAuthGateError(msg);
      showToast(msg, 'err');
    } finally {
      setSigningInGate(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await logout();
    await clearTenantDataLocal().catch(() => {});
    setUser(null);
    setMyGrant(null);
    setIsDelegatedAdmin(false);
    setAccessGrants([]);
      setDriverInvites([]);
      setAccessRequests([]);
      setAccessRequestsLoaded(false);
      setReqCompanyInput('');
      setReqPhoneInput('');
      setAccessReqSaved(false);
      setCompanies([]);
      setRecords([]);
      setRoster([]);
      setBuses([createDefaultBusUnit()]);
      setActiveBusId('bus_principal');
      setSheetConfig(DEFAULT_SHEET_CONFIG);
      setUnlockedPinLevel('none');
      setAuthGateError(null);
      setCloudBusesLoaded(false);
      setConfirmCodeInput('');
      setConfirmPurchaseError(null);
      setDriverKeyInput('');
      setDriverClaimError(null);
      initialBusCloudPushRef.current = false;
      showToast('Sesión cerrada', 'info');
    };

    const handleSubmitAccessRequestDetails = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!user) return;
      setSavingAccessReq(true);
      try {
        await upsertMyAccessRequest(user, {
          companyName: reqCompanyInput.trim(),
          phone: reqPhoneInput.trim(),
        });
        setAccessReqSaved(true);
        showToast('Datos enviados al proveedor para activar tus 7 días de acceso.', 'ok');
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'No se pudo actualizar tu solicitud.',
          'err'
        );
      } finally {
        setSavingAccessReq(false);
      }
    };

  const handleConfirmPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setConfirmPurchaseError(null);
    setConfirmingPurchase(true);
    try {
      const res = await confirmCompanyPurchase({
        user,
        enteredEmail: confirmEmailInput || user.email || '',
        activationCode: confirmCodeInput,
        existingCompany: ownedCompany,
      });
      setConfirmCodeInput('');
      showToast(
        `¡Cuenta activada para ${res.companyName}! Tu acceso inicial quedó activo.`,
        'ok'
      );
    } catch (err) {
      setConfirmPurchaseError(
        err instanceof Error ? err.message : 'No se pudo confirmar el código de activación.'
      );
    } finally {
      setConfirmingPurchase(false);
    }
  };

  const handleCreateDriverInvite = async (
    bus: BusUnit,
    driverName: string,
    expectedEmail?: string
  ): Promise<DriverInvite> => {
    if (!user || !isAdmin) {
      throw new Error('Solo el Dueño o Creador pueden generar claves de chofer.');
    }
    const targetCompany =
      (bus.companyId ? companies.find((c) => c.id === bus.companyId) : null) ||
      activeCompany ||
      (isCreator
        ? {
            id: bus.companyId || 'kronos_master',
            companyName: bus.clientCompany || 'KRONOS Flotas',
            ownerEmail: (user.email || OWNER_ADMIN_EMAIL).toLowerCase(),
            ownerName: user.displayName || 'Creador KRONOS',
            trialStartedAtMs: Date.now(),
            trialEndsAtMs: Date.now() + 30 * 24 * 60 * 60 * 1000,
            subscriptionEndsAtMs: Date.now() + 30 * 24 * 60 * 60 * 1000,
            manualSuspended: false,
            memberEmails: [],
            createdByEmail: (user.email || OWNER_ADMIN_EMAIL).toLowerCase(),
          }
        : null);
    if (!targetCompany) {
      throw new Error('Primero confirma la empresa del Dueño para generar claves de chofer.');
    }
    const invite = await createDriverInvite({
      actorUid: user.uid,
      company: targetCompany,
      bus,
      driverName,
      expectedEmail,
    });
    showToast(
      `Clave ${invite.inviteCode} creada para chofer de ${invite.busPlate}. Compártela por WhatsApp o SMS.`,
      'ok'
    );
    return invite;
  };

  const handleDeleteDriverInvite = async (inviteCode: string) => {
    if (!user || !isAdmin) return;
    await deleteDriverInvite(inviteCode);
    showToast(`Clave de chofer ${inviteCode} eliminada.`, 'info');
  };

  const handleClaimDriverKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setDriverClaimError(null);
    setClaimingDriverKey(true);
    try {
      const res = await claimDriverKey({user, inviteCode: driverKeyInput});
      setActiveBusId(res.busId);
      await setMeta('active_bus_id', res.busId);
      setDriverKeyInput('');
      showToast(
        `¡Acceso de Chofer activado para el bus ${res.busPlate} (${res.companyName})!`,
        'ok'
      );
    } catch (err) {
      setDriverClaimError(
        err instanceof Error ? err.message : 'No se pudo validar la clave de chofer.'
      );
    } finally {
      setClaimingDriverKey(false);
    }
  };

  const persistBusUpdate = async (savedBus: BusUnit, makeActive = true) => {
    const canManageBusInfo =
      isAdmin ||
      Boolean(myGrant?.active && myGrant.canManageBuses) ||
      unlockedPinLevel === 'admin' ||
      (!user && !isSingleBusScoped);
    if (!canManageBusInfo) {
      showToast('Solo la Empresa puede editar la información de los buses.', 'err');
      return;
    }
    const resolvedCompanyId = savedBus.companyId || activeCompany?.id || myGrant?.companyId;
    const resolvedCompanyOwner =
      savedBus.companyOwnerEmail || activeCompany?.ownerEmail || myGrant?.companyOwnerEmail;
    const taggedBus: BusUnit = {
      ...savedBus,
      ownerUid: savedBus.ownerUid || user?.uid || '',
      creatorEmail: savedBus.creatorEmail || user?.email?.toLowerCase() || OWNER_ADMIN_EMAIL,
      companyId: resolvedCompanyId,
      companyOwnerEmail: resolvedCompanyOwner,
    };
    if (user && isOnline && !isLicenseBlocked) {
      const hasPermissionToPush =
        isAdmin || Boolean(myGrant?.active && myGrant.canManageBuses && user.email);
      if (hasPermissionToPush) {
        await syncBusToFirestore(
          taggedBus,
          user.uid,
          scopedAccessGrants,
          user.email || OWNER_ADMIN_EMAIL,
          ownerDesignation?.ownerEmail,
          resolvedCompanyOwner
        );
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
    const existing = editingId ? buses.find((b) => b.id === editingId) : undefined;
    const currentUserEmail = (user?.email || '').trim().toLowerCase();
    const resolvedCompanyId = existing?.companyId || activeCompany?.id || myGrant?.companyId;
    const resolvedCompanyOwner =
      existing?.companyOwnerEmail || activeCompany?.ownerEmail || myGrant?.companyOwnerEmail;
    const newBusId =
      resolvedCompanyId && !isCreator
        ? `bus_${sanitizeId(resolvedCompanyId).slice(0, 24)}_${Date.now().toString(36)}`
        : `bus_${Date.now()}`;

    const nextBus: BusUnit = {
      id: existing?.id || newBusId,
      plate: data.plate,
      vehicleType: data.vehicleType ?? existing?.vehicleType ?? '',
      driverName: data.driverName,
      driverDni: data.driverDni ?? existing?.driverDni ?? '',
      driverLicense: data.driverLicense ?? existing?.driverLicense ?? '',
      driverEmail: data.driverEmail,
      creatorEmail: existing?.creatorEmail || currentUserEmail || OWNER_ADMIN_EMAIL,
      companyId: resolvedCompanyId,
      companyOwnerEmail: resolvedCompanyOwner,
      ownerUid: existing?.ownerUid || user?.uid || '',
      route: data.route,
      clientCompany: data.clientCompany,
      companyRuc: data.companyRuc ?? existing?.companyRuc ?? '',
      serviceCompany: data.serviceCompany ?? existing?.serviceCompany ?? 'KRONOS Flotas',
      serviceRuc: data.serviceRuc ?? existing?.serviceRuc ?? '',
      garitaCheckpoint: data.garitaCheckpoint ?? existing?.garitaCheckpoint ?? '',
      garitaDepartureTime: data.garitaDepartureTime ?? existing?.garitaDepartureTime ?? '',
      garitaNotes: existing?.garitaNotes || '',
      shift: data.shift,
      spreadsheetId: existing?.spreadsheetId || '',
      spreadsheetTitle: existing?.spreadsheetTitle || '',
      createdAt: existing?.createdAt || new Date().toISOString(),
    };

    await persistBusUpdate(nextBus, true);
    showToast(`Bus ${nextBus.plate} guardado correctamente.`, 'ok');
  };

  const handleDeleteBus = (bus: BusUnit) => {
    const canDelete = isCreator
      ? buses.length > 1
      : (isCreatorOrOwner || Boolean(myGrant?.active && myGrant.canManageBuses)) &&
        visibleBuses.length > 1;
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
        if (user && (isAdmin || Boolean(myGrant?.active && myGrant.canManageBuses)) && isOnline) {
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
          for (const inv of scopedDriverInvites) {
            if (inv.busId === bus.id) {
              deleteDriverInvite(inv.inviteCode).catch(() => {});
            }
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

  const handleSaveOwnerDesignation = async (ownerEmail: string, ownerName: string) => {
    if (!user || !isCreator || !user.email) return;
    await upsertOwnerDesignation(
      user.email,
      user.uid,
      ownerEmail,
      ownerName,
      buses,
      scopedAccessGrants
    );
    showToast(`Dueño designado con acceso total: ${ownerName} (${ownerEmail})`, 'ok');
  };

  const handleClearOwnerDesignation = async () => {
    if (!user || !isCreator || !user.email) return;
    await clearOwnerDesignation(user.uid, user.email, buses, scopedAccessGrants);
    setOwnerDesignation(null);
    showToast('Designación de Dueño removida.', 'info');
  };

  const handleSaveGrant = async (grantData: Omit<AccessGrant, 'id' | 'ownerUid'>) => {
    if (!user || !isAdmin) return;
    const enrichedGrant: Omit<AccessGrant, 'id' | 'ownerUid'> = {
      ...grantData,
      companyId: grantData.companyId || activeCompany?.id,
      companyOwnerEmail: grantData.companyOwnerEmail || activeCompany?.ownerEmail,
    };
    await upsertAccessGrant(
      user.uid,
      enrichedGrant,
      buses,
      scopedAccessGrants,
      ownerDesignation?.ownerEmail,
      activeCompany
    );

    showToast(`Acceso limitado actualizado para ${grantData.email}`, 'ok');
  };

  const handleDeleteGrant = (grant: AccessGrant) => {
    if (!user || !isAdmin) return;
    setPendingConfirm({
      title: `Revocar acceso de ${grant.displayName}`,
      description: `¿Seguro que deseas quitar el acceso a ${grant.email}? Ya no podrá entrar ni ver los buses en su dispositivo.`,
      confirmLabel: 'Revocar Acceso',
      destructive: true,
      onConfirm: async () => {
        await removeAccessGrant(
          user.uid,
          grant.id,
          buses,
          scopedAccessGrants,
          ownerDesignation?.ownerEmail,
          activeCompany
        );
        showToast(`Acceso revocado para ${grant.email}`, 'info');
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
      if (user && (isAdmin || Boolean(myGrant?.active && myGrant.canManageBuses)) && visibleBuses.length > 0) {
        await syncAllBusesToFirestore(
          visibleBuses,
          user.uid,
          scopedAccessGrants,
          user.email || OWNER_ADMIN_EMAIL,
          ownerDesignation?.ownerEmail,
          activeCompany?.ownerEmail || myGrant?.companyOwnerEmail
        ).catch(() => {});
      }

      let syncedCloudCount = 0;
      if (user && !isLicenseBlocked) {
        const actorEmail = (user.email || '').toLowerCase();
        const unsyncedCloud = records.filter((r) => !r.syncedToCloud);
        if (unsyncedCloud.length > 0) {
          const pushedIds = new Set<string>();
          for (const rec of unsyncedCloud) {
            const targetBus = resolveBusForRecord(rec, buses) || activeBus;
            const enriched: DailyRecord = {
              ...rec,
              companyId: rec.companyId || targetBus.companyId || activeCompany?.id,
              companyOwnerEmail:
                rec.companyOwnerEmail || targetBus.companyOwnerEmail || activeCompany?.ownerEmail,
              driverEmail: rec.driverEmail || targetBus.driverEmail || actorEmail,
            };
            const allowedEmails = buildRecordAllowedEmails(
              enriched,
              targetBus,
              scopedAccessGrants,
              actorEmail,
              ownerDesignation?.ownerEmail,
              enriched.companyOwnerEmail
            );
            await pushDailyRecordToFirestore(enriched, user.uid, allowedEmails, {
              createOnly: isAuthenticatedDriver || effectiveRole === 'chofer',
            });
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
            companyId: garitaSignatures.companyId || activeBus.companyId || activeCompany?.id,
            companyOwnerEmail:
              garitaSignatures.companyOwnerEmail ||
              activeBus.companyOwnerEmail ||
              activeCompany?.ownerEmail,
          };
          const sigAllowed = buildRecordAllowedEmails(
            {
              id: sigPayload.busId,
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
              companyId: sigPayload.companyId,
              companyOwnerEmail: sigPayload.companyOwnerEmail,
              syncedToSheets: false,
              tokenSpent: false,
            },
            activeBus,
            scopedAccessGrants,
            actorEmail,
            ownerDesignation?.ownerEmail,
            sigPayload.companyOwnerEmail
          );
          await pushGaritaSignaturesToFirestore(sigPayload, user.uid, sigAllowed).catch(() => {});
        }
      }

      showToast(
        syncedCloudCount > 0
          ? `Sincronización en nube completada (${syncedCloudCount} registro(s)) visibles para Dueño y Creador.`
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
      payload: Record<string, unknown>
    ): Promise<{delivered: boolean; error?: string; httpStatus?: number}> => {
      if (!isOnline) {
        return {delivered: false, error: 'Sin conexión a internet'};
      }
      try {
        const res = await fetch('/api/integrations/make/dispatch', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({event, payload}),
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
    sig: GaritaPartySignature
  ) => {
    const updated: GaritaSignatures = {
      ...garitaSignatures,
      companyId: activeBus.companyId || activeCompany?.id,
      companyOwnerEmail: activeBus.companyOwnerEmail || activeCompany?.ownerEmail,
      busId: activeBus.id,
      date: todayStr,
      [party]: sig,
    };
    await putGaritaSignaturesLocal(updated);
    setGaritaSignatures(updated);

    showToast(
      `Firma digital ${party === 'driver' ? 'del Chofer' : 'de Garita'} registrada correctamente.`,
      'ok'
    );

    if (user && isOnline && !isLicenseBlocked) {
      const actorEmail = (user.email || '').toLowerCase();
      const sigAllowed = buildRecordAllowedEmails(
        {
          id: updated.busId,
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
          companyId: updated.companyId,
          companyOwnerEmail: updated.companyOwnerEmail,
          syncedToSheets: false,
          tokenSpent: false,
        },
        activeBus,
        scopedAccessGrants,
        actorEmail,
        ownerDesignation?.ownerEmail,
        updated.companyOwnerEmail
      );
      pushGaritaSignaturesToFirestore(updated, user.uid, sigAllowed).catch(() => {});
    }

    if (
      isOnline &&
      makeStatus?.configured &&
      makeStatus.autoSendGarita &&
      updated.driver &&
      updated.garita
    ) {
      const garitaRows = buildGaritaRows(records, todayStr, activeBus.id, activeBus.plate);
      dispatchToMake('garita_signed', {
        busId: activeBus.id,
        plate: activeBus.plate,
        company: activeBus.clientCompany,
        route: activeBus.route,
        driverName: activeBus.driverName,
        date: todayStr,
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

  const handleSaveReturnReceipt = async (receipt: GaritaReturnReceipt | undefined) => {
    const updated: GaritaSignatures = {
      ...garitaSignatures,
      companyId: activeBus.companyId || activeCompany?.id,
      companyOwnerEmail: activeBus.companyOwnerEmail || activeCompany?.ownerEmail,
      busId: activeBus.id,
      date: todayStr,
      returnReceipt: receipt,
    };
    await putGaritaSignaturesLocal(updated);
    setGaritaSignatures(updated);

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

    if (user && isOnline && !isLicenseBlocked) {
      const actorEmail = (user.email || '').toLowerCase();
      const sigAllowed = buildRecordAllowedEmails(
        {
          id: updated.busId,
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
          companyId: updated.companyId,
          companyOwnerEmail: updated.companyOwnerEmail,
          syncedToSheets: false,
          tokenSpent: false,
        },
        activeBus,
        scopedAccessGrants,
        actorEmail,
        ownerDesignation?.ownerEmail,
        updated.companyOwnerEmail
      );
      pushGaritaSignaturesToFirestore(updated, user.uid, sigAllowed).catch(() => {});
    }

    if (receipt && isOnline && makeStatus?.configured && makeStatus.autoSendGarita) {
      const garitaRows = buildGaritaRows(records, todayStr, activeBus.id, activeBus.plate);
      dispatchToMake('garita_returned', {
        busId: activeBus.id,
        plate: activeBus.plate,
        company: activeBus.clientCompany,
        route: activeBus.route,
        driverName: activeBus.driverName,
        date: todayStr,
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
    const garitaRows = buildGaritaRows(records, todayStr, activeBus.id, activeBus.plate);
    const result = await dispatchToMake('garita_signed', {
      busId: activeBus.id,
      plate: activeBus.plate,
      company: activeBus.clientCompany,
      route: activeBus.route,
      driverName: activeBus.driverName,
      date: todayStr,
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
  }) => {
    const res = await fetch('/api/integrations/make', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(cfg),
    });
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as {error?: string};
      throw new Error(errData.error || 'Error guardando configuración de Make');
    }
    const updated = (await res.json()) as MakeIntegrationStatus;
    setMakeStatus(updated);
    showToast('Conexión con Make y Bots actualizada correctamente.', 'ok');
  };

  const handleRecordAdded = async (record: DailyRecord, newRosterMember?: RosterMember) => {
    const targetBus = resolveBusForRecord(record, buses) || activeBus;
    const actorEmail = (user?.email || '').toLowerCase();
    let finalRecord: DailyRecord = {
      ...record,
      companyId: record.companyId || targetBus.companyId || activeCompany?.id,
      companyOwnerEmail:
        record.companyOwnerEmail || targetBus.companyOwnerEmail || activeCompany?.ownerEmail,
      driverEmail: record.driverEmail || targetBus.driverEmail || actorEmail || undefined,
    };

    if (user && isOnline && !isLicenseBlocked) {
      try {
        const allowedEmails = buildRecordAllowedEmails(
          finalRecord,
          targetBus,
          scopedAccessGrants,
          actorEmail,
          ownerDesignation?.ownerEmail,
          finalRecord.companyOwnerEmail
        );
        await pushDailyRecordToFirestore(finalRecord, user.uid, allowedEmails, {
          createOnly: isAuthenticatedDriver || effectiveRole === 'chofer',
        });
        finalRecord = {...finalRecord, syncedToCloud: true};
      } catch {
        // Queda en cola para sincronizar apenas vuelva señal
      }
    }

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

  const canEditRecordsInApp =
    effectivePermissions.canEditRoster || isAdmin || unlockedPinLevel === 'admin';

  const handleQuickChangeStatus = async (
    recordId: string,
    dni: string,
    nextStatus: 'NUEVO' | 'LABORANDO'
  ) => {
    if (!canEditRecordsInApp) {
      showToast('Solo la Empresa o Supervisor pueden editar registros existentes.', 'err');
      return;
    }
    const targetRecord = records.find((r) => r.id === recordId);
    if (targetRecord) {
      const updatedRecord: DailyRecord = {...targetRecord, workerStatus: nextStatus};
      await putDailyRecordLocal(updatedRecord);
      setRecords((prev) => prev.map((r) => (r.id === recordId ? updatedRecord : r)));
      if (user && isOnline && !isLicenseBlocked) {
        const targetBus = resolveBusForRecord(updatedRecord, buses) || activeBus;
        const actorEmail = (user.email || '').toLowerCase();
        const allowed = buildRecordAllowedEmails(
          updatedRecord,
          targetBus,
          scopedAccessGrants,
          actorEmail,
          ownerDesignation?.ownerEmail,
          updatedRecord.companyOwnerEmail || targetBus.companyOwnerEmail || activeCompany?.ownerEmail
        );
        pushDailyRecordToFirestore(updatedRecord, user.uid, allowed).catch(() => {});
      }
    }

    const existingMember = roster.find((m) => m.dni === dni);
    if (existingMember) {
      const updatedMember: RosterMember = {...existingMember, status: nextStatus};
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

  const handleDeleteRecord = async (id: string) => {
    if (!canEditRecordsInApp) {
      showToast('Solo la Empresa o Supervisor pueden eliminar registros.', 'err');
      return;
    }
    await deleteDailyRecordLocal(id);
    setRecords((prev) => prev.filter((r) => r.id !== id));
    if (user && isOnline) {
      deleteDailyRecordFromFirestore(id).catch(() => {});
    }
    showToast('Registro eliminado de la lista local', 'info');
  };

  const handleSaveRosterMember = async (member: RosterMember) => {
    await putRosterMemberLocal(member);
    setRoster((prev) => {
      const exists = prev.some((m) => m.dni === member.dni);
      return exists
        ? prev.map((m) => (m.dni === member.dni ? member : m))
        : [member, ...prev];
    });
    showToast(`Padrón actualizado: ${member.fullName}`, 'ok');
  };

  const handleDeleteRosterMember = async (dni: string) => {
    await deleteRosterMemberLocal(dni);
    setRoster((prev) => prev.filter((m) => m.dni !== dni));
    showToast('Trabajador eliminado del padrón local', 'info');
  };

  const pendingSyncCount = useMemo(
    () => visibleRecords.filter((r) => !r.syncedToCloud).length,
    [visibleRecords]
  );

  const effectiveCustomDomain = platformSettings.publicAppUrl || serverCustomDomain;
  const effectivePlatformSettings = useMemo(
    () =>
      platformSettings.publicAppUrl
        ? platformSettings
        : {...platformSettings, publicAppUrl: serverCustomDomain},
    [platformSettings, serverCustomDomain]
  );

  const handleSelectPortalMode = useCallback((nextMode: 'empresa' | 'chofer') => {
    setPortalMode(nextMode);
    try {
      sessionStorage.setItem('kronos_portal_mode', nextMode);
    } catch {
      // ignore
    }
  }, []);

  const fleetTodayStats = useMemo(() => {
    const todayRecs = visibleRecords.filter((r) => r.date === todayStr);
    const activePax = new Set(
      todayRecs
        .filter((r) => r.workerStatus !== 'NO_PERTENECE' && r.workerStatus !== 'CESADO')
        .map((r) => r.dni)
    );
    const busPax = new Set(
      todayRecs
        .filter(
          (r) =>
            (r.busId ? r.busId === activeBus.id : r.plate.toUpperCase() === activeBus.plate.toUpperCase()) &&
            r.workerStatus !== 'NO_PERTENECE' &&
            r.workerStatus !== 'CESADO'
        )
        .map((r) => r.dni)
    );
    const alertsToday = todayRecs.filter(
      (r) => r.workerStatus === 'NO_PERTENECE' || r.workerStatus === 'CESADO'
    ).length;
    return {
      totalPaxToday: activePax.size,
      busPaxToday: busPax.size,
      alertsToday,
    };
  }, [visibleRecords, todayStr, activeBus.id, activeBus.plate]);

  const navItems = useMemo(() => {
    const isDriverNav = effectiveRole === 'chofer';
    const isEmpresaNav = !isCreator && !isDriverNav;
    const items: Array<{id: ActiveTab; label: string; mobileLabel: string; icon: React.ReactNode}> = [];
    if (effectivePermissions.canScan) {
      items.push({
        id: 'registro',
        label: isDriverNav ? 'Escanear DNI' : isEmpresaNav ? 'Flota y Escáner' : 'Registro',
        mobileLabel: isDriverNav ? 'Escanear' : isEmpresaNav ? 'Flota' : 'Registro',
        icon: <QrCode className="h-5 w-5" />,
      });
    }
    if (effectivePermissions.canViewControl) {
      items.push({
        id: 'control',
        label: isDriverNav ? 'Pasajeros Bus' : 'Control Histórico',
        mobileLabel: isDriverNav ? 'Pasajeros' : 'Control',
        icon: <ClipboardList className="h-5 w-5" />,
      });
    }
    if (effectivePermissions.canExportGarita) {
      items.push({
        id: 'garita',
        label: isDriverNav ? 'Hoja Garita' : 'Garita PDF',
        mobileLabel: 'Garita',
        icon: <FileText className="h-5 w-5" />,
      });
    }
    if (effectivePermissions.canSendWhatsapp) {
      items.push({
        id: 'whatsapp',
        label: 'WhatsApp',
        mobileLabel: 'WhatsApp',
        icon: <MessageCircle className="h-5 w-5" />,
      });
    }
    if (isCreator) {
      items.push({
        id: 'empresas',
        label:
          pendingAccessRequestsCount > 0
            ? `Empresas (${pendingAccessRequestsCount})`
            : 'Empresas',
        mobileLabel:
          pendingAccessRequestsCount > 0
            ? `Emp (${pendingAccessRequestsCount})`
            : 'Empresas',
        icon: <Building2 className="h-5 w-5" />,
      });
      items.push({
        id: 'make',
        label: 'Make y Bots',
        mobileLabel: 'Make',
        icon: <Webhook className="h-5 w-5" />,
      });
    }
    if (!isDriverNav) {
      items.push({
        id: 'config',
        label: isCreator ? 'Creador y Config' : isCreatorOrOwner ? 'Mi Empresa' : 'Mi Unidad',
        mobileLabel: isCreator ? 'Creador' : isCreatorOrOwner ? 'Empresa' : 'Config',
        icon: <Settings className="h-5 w-5" />,
      });
    }
    return items;
  }, [effectivePermissions, isCreator, isCreatorOrOwner, effectiveRole, pendingAccessRequestsCount]);

  // Asegurar que activeTab siempre esté permitido
  useEffect(() => {
    if (!navItems.some((item) => item.id === activeTab) && navItems[0]) {
      setActiveTab(navItems[0].id);
    }
  }, [navItems, activeTab]);

  const {isInstalled} = usePWAInstall();

  // Puerta de acceso privado KRONOS: solo Dueños confirmados, Administradores y Choferes autorizados
  const isUnauthenticated = authInitialized && !user;
  const isWaitingAuth = !authInitialized || (Boolean(user) && !isAdmin && !grantResolved);
  const isBlockedUnauthorized =
    Boolean(user) && !isAdmin && grantResolved && (!myGrant || !myGrant.active);
  const isBlocked =
    isUnauthenticated ||
    isWaitingAuth ||
    isPendingBuyerConfirmation ||
    isBlockedUnauthorized ||
    isLicenseBlocked;

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden kronos-canvas text-zinc-900 pb-22 md:pb-10">
      {/* Top Bar Contract: identidad visual diferenciada por rol (Creador / Empresa / Chofer) */}
      <header
        className={`no-print sticky top-0 z-30 border-b text-white backdrop-blur-md pt-safe shadow-md ${
          !isBlocked && effectiveRole === 'chofer'
            ? 'border-amber-500/40 bg-[#14110a]/95'
            : !isBlocked && !isCreator
            ? 'border-emerald-500/35 bg-[#09120f]/95'
            : 'border-zinc-800/90 bg-zinc-950/92'
        }`}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 sm:gap-4 px-2.5 sm:px-6 py-2.5">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              if (navItems[0]) setActiveTab(navItems[0].id);
            }}
            className="flex items-center gap-2 sm:gap-2.5 font-display text-base sm:text-lg font-extrabold tracking-tight text-white min-w-0"
          >
            <img
              src="/kronos-icon-192.png"
              alt="Logo KRONOS"
              className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl border border-zinc-700/80 shadow-sm shrink-0"
            />
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="tracking-wider shrink-0">KRONOS</span>
              {!isBlocked && (
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider shrink-0 ${
                    isCreator
                      ? 'bg-zinc-200 text-zinc-950'
                      : effectiveRole === 'chofer'
                      ? 'bg-amber-400 text-zinc-950'
                      : 'bg-emerald-500 text-zinc-950'
                  }`}
                >
                  {isCreator
                    ? 'Creador'
                    : effectiveRole === 'chofer'
                    ? `Chofer · ${activeBus.plate}`
                    : 'Empresa'}
                </span>
              )}
              {activeCompany && !isCreator && effectiveRole !== 'chofer' && !isBlocked && (
                <span className="hidden lg:inline text-xs font-semibold text-zinc-300 truncate max-w-[150px]">
                  {activeCompany.companyName}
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
                        : !isCreator
                        ? 'border-emerald-400 font-bold text-emerald-300'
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
            <PWAInstallButton
              compactMobile
              sharedAppUrl={sharedAppUrl}
              customPublicUrl={effectiveCustomDomain}
            />
            {!isBlocked && (
              <>
                <button
                  type="button"
                  disabled={manualTransferring}
                  onClick={handleActivateOnlineTransfer}
                  className={`min-h-[34px] sm:min-h-[36px] inline-flex items-center gap-1 sm:gap-1.5 rounded-lg px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold transition-all active:scale-[0.98] whitespace-nowrap shrink-0 ${
                    pendingSyncCount > 0
                      ? 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400 shadow-xs'
                      : 'border border-zinc-700 bg-zinc-900 text-zinc-100 hover:bg-zinc-800'
                  }`}
                  title="Activar transferencia en línea y sincronizar cola offline"
                >
                  <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${manualTransferring ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">
                    {manualTransferring
                      ? 'Transfiriendo...'
                      : pendingSyncCount > 0
                      ? `Transferir (${pendingSyncCount})`
                      : 'Transferir'}
                  </span>
                  <span className="sm:hidden">
                    {manualTransferring
                      ? 'Sync...'
                      : pendingSyncCount > 0
                      ? `(${pendingSyncCount})`
                      : 'Sync'}
                  </span>
                </button>
                {user && effectiveRole === 'chofer' && (
                  <button
                    type="button"
                    onClick={handleGoogleSignOut}
                    className="min-h-[34px] sm:min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2 sm:px-2.5 py-1.5 text-xs font-bold text-zinc-200 hover:bg-zinc-800 shrink-0"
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
      <main className="mx-auto w-full max-w-7xl overflow-x-hidden px-2.5 py-3 sm:px-6 sm:py-5 space-y-3 sm:space-y-4">
        {isBlocked ? (
          isWaitingAuth ? (
            <div className="mx-auto max-w-md rounded-2xl border border-zinc-800/90 bg-zinc-950/92 p-7 text-center text-white shadow-2xl backdrop-blur-md space-y-4 mt-8">
              <img
                src="/kronos-icon-192.png"
                alt="KRONOS"
                className="mx-auto h-20 w-20 rounded-2xl border border-zinc-700 shadow-lg"
              />
              <div className="flex items-center justify-center gap-2 text-sm font-bold text-zinc-200">
                <RefreshCw className="h-4 w-4 animate-spin" />
                <span>Verificando acceso autorizado KRONOS...</span>
              </div>
              <p className="text-xs text-zinc-400">
                Validando credenciales de Dueño, Administrador o Chofer.
              </p>
            </div>
          ) : isUnauthenticated ? (
            <div
              className={`mx-auto max-w-md rounded-3xl border p-6 sm:p-7 text-center text-white shadow-2xl backdrop-blur-md space-y-5 mt-6 ${
                portalMode === 'chofer'
                  ? 'border-amber-500/45 bg-gradient-to-b from-[#1a150b]/95 to-zinc-950/95'
                  : portalMode === 'empresa'
                  ? 'border-emerald-500/45 bg-gradient-to-b from-[#0b1914]/95 to-zinc-950/95'
                  : 'border-zinc-700/80 bg-zinc-950/90'
              }`}
            >
              {/* Selector claro de Portal: Empresas vs Choferes */}
              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/90 p-1">
                <button
                  type="button"
                  onClick={() => handleSelectPortalMode('empresa')}
                  className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-extrabold transition-colors ${
                    portalMode === 'empresa'
                      ? 'bg-emerald-500 text-zinc-950 shadow-xs'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  <Building2 className="h-3.5 w-3.5" />
                  <span>Soy Empresa</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectPortalMode('chofer')}
                  className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-extrabold transition-colors ${
                    portalMode === 'chofer'
                      ? 'bg-amber-400 text-zinc-950 shadow-xs'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  <Bus className="h-3.5 w-3.5" />
                  <span>Soy Chofer</span>
                </button>
              </div>

              <img
                src="/kronos-icon-192.png"
                alt="KRONOS"
                className={`mx-auto h-24 w-24 rounded-2xl border shadow-lg ${
                  portalMode === 'chofer'
                    ? 'border-amber-500/60'
                    : portalMode === 'empresa'
                    ? 'border-emerald-500/60'
                    : 'border-zinc-600/80'
                }`}
              />
              <div>
                <div
                  className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider mb-2 ${
                    portalMode === 'chofer'
                      ? 'border-amber-400/50 bg-amber-400/15 text-amber-300'
                      : portalMode === 'empresa'
                      ? 'border-emerald-400/50 bg-emerald-400/15 text-emerald-300'
                      : 'border-zinc-600 bg-zinc-900 text-zinc-200'
                  }`}
                >
                  {portalMode === 'empresa'
                    ? 'Panel Gerencial Empresas'
                    : portalMode === 'chofer'
                    ? 'Cabina de Choferes'
                    : 'Control de Flotas'}
                </div>
                <h1 className="font-display text-2xl font-extrabold tracking-tight text-white">
                  {portalMode === 'empresa'
                    ? 'KRONOS Empresas'
                    : portalMode === 'chofer'
                    ? 'KRONOS Choferes'
                    : 'KRONOS Acceso Privado'}
                </h1>
                <p className="mt-2 text-xs leading-relaxed text-zinc-300">
                  {portalMode === 'empresa'
                    ? 'Panel administrativo para Dueños de flota: gestiona tus buses, claves de choferes, reportes por WhatsApp, PDF y Excel en tiempo real.'
                    : portalMode === 'chofer'
                    ? 'Cabina rápida para Choferes: escanea DNI de pasajeros y genera la Hoja de Garita únicamente de tu bus asignado.'
                    : 'Elige arriba si ingresas como Empresa o como Chofer e inicia sesión con Google.'}
                </p>
              </div>

              {isInAppBrowser && (
                <div className="rounded-xl border border-amber-400/50 bg-amber-500/15 px-3.5 py-2.5 text-left text-xs text-amber-200">
                  <strong>Abre en Chrome o Safari:</strong> toca el menú <strong>⋮</strong> o{' '}
                  <strong>Compartir</strong> y selecciona <strong>Abrir en navegador</strong> para iniciar
                  sesión correctamente.
                </div>
              )}

              {authGateError && (
                <div className="rounded-xl border border-red-400/50 bg-red-500/15 px-3.5 py-2.5 text-xs text-red-200">
                  {authGateError}
                </div>
              )}

              <button
                type="button"
                disabled={signingInGate || !isOnline}
                onClick={() => {
                  void handleGoogleSignIn();
                }}
                className={`min-h-[48px] w-full inline-flex items-center justify-center gap-2.5 rounded-xl px-5 py-3 text-sm font-extrabold shadow-lg disabled:opacity-50 transition-all active:scale-[0.98] ${
                  portalMode === 'chofer'
                    ? 'bg-amber-400 text-zinc-950 hover:bg-amber-300'
                    : portalMode === 'empresa'
                    ? 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
                    : 'bg-zinc-100 text-zinc-950 hover:bg-white'
                }`}
              >
                <ShieldCheck className="h-5 w-5" />
                <span>
                  {signingInGate
                    ? 'Conectando...'
                    : portalMode === 'empresa'
                    ? 'Ingresar con Gmail (Empresa)'
                    : portalMode === 'chofer'
                    ? 'Ingresar con Gmail (Chofer)'
                    : 'Ingresar con Gmail'}
                </span>
              </button>

              {!isOnline && (
                <div className="rounded-xl border border-amber-400/50 bg-amber-500/15 px-3.5 py-2 text-left text-[11px] text-amber-200">
                  <strong>Sin señal de internet:</strong> solo el primer ingreso con Gmail necesita red.
                  Una vez iniciada tu sesión e instalada la app, KRONOS abre y escanea totalmente Offline.
                </div>
              )}

              <PWAInstallButton
                variant="card"
                sharedAppUrl={sharedAppUrl}
                customPublicUrl={effectiveCustomDomain}
              />

              <p className="text-[11px] leading-relaxed text-zinc-400">
                Ingresa con tu cuenta Gmail para solicitar autorización por {effectivePlatformSettings.trialDays || 7} días o acceder a tu flota.
              </p>
            </div>
          ) : isPendingBuyerConfirmation && ownedCompany ? (
            <div className="mx-auto max-w-md rounded-3xl border border-emerald-500/40 bg-gradient-to-b from-[#131924] to-[#0b0f16] p-7 text-white shadow-2xl space-y-5 mt-6">
              <div className="text-center space-y-2">
                <img
                  src="/kronos-icon-192.png"
                  alt="KRONOS"
                  className="mx-auto h-20 w-20 rounded-2xl border border-emerald-500/40 shadow-lg"
                />
                <div className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1 text-[10px] font-extrabold uppercase text-emerald-300">
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Confirmar Compra · {ownedCompany.companyName}</span>
                </div>
                <h1 className="font-display text-xl font-extrabold tracking-tight text-white">
                  Activa tu Cuenta de Dueño
                </h1>
                <p className="text-xs leading-relaxed text-zinc-300">
                  Para activar tu acceso inicial de {effectivePlatformSettings.trialDays || 7} días y administrar tu flota en tiempo real, confirma tu correo Gmail y el código enviado por el proveedor.
                </p>
              </div>

              <form onSubmit={handleConfirmPurchase} className="space-y-3">
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-zinc-300">Tu Correo Google</span>
                  <input
                    type="email"
                    required
                    value={confirmEmailInput}
                    onChange={(e) => setConfirmEmailInput(e.target.value)}
                    placeholder={user?.email || 'tucorreo@gmail.com'}
                    className="min-h-[42px] w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-xs text-white focus:border-emerald-400 focus:outline-none"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-zinc-300">
                    Código de Confirmación (enviado por SMS, WhatsApp o Correo)
                  </span>
                  <input
                    type="text"
                    required
                    value={confirmCodeInput}
                    onChange={(e) => setConfirmCodeInput(e.target.value.toUpperCase())}
                    placeholder="Ej. KR7X9P2M"
                    className="min-h-[42px] w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 font-mono text-sm font-extrabold tracking-widest text-emerald-300 uppercase focus:border-emerald-400 focus:outline-none"
                  />
                </label>

                {confirmPurchaseError && (
                  <p className="rounded-xl border border-red-400/50 bg-red-500/15 px-3 py-2 text-xs text-red-200">
                    {confirmPurchaseError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={confirmingPurchase || !isOnline}
                  className="min-h-[46px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-extrabold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>{confirmingPurchase ? 'Confirmando...' : 'Confirmar Compra y Entrar'}</span>
                </button>
              </form>

              <button
                type="button"
                onClick={handleGoogleSignOut}
                className="min-h-[40px] w-full inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-bold text-zinc-300 hover:bg-zinc-800"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Cambiar Cuenta Google</span>
              </button>
            </div>
          ) : isLicenseBlocked && activeCompany ? (
            ownedCompany && user ? (
              <div className="mx-auto max-w-md rounded-3xl border border-zinc-300 bg-white p-6 text-center shadow-xl space-y-4 mt-6">
                <img
                  src="/kronos-icon-192.png"
                  alt="KRONOS"
                  className="mx-auto h-20 w-20 rounded-2xl border border-zinc-200 shadow-md"
                />
                <div className="inline-flex items-center gap-1.5 rounded-md bg-red-100 border border-red-200 px-2.5 py-1 text-[10px] font-extrabold uppercase text-red-800">
                  <Clock className="h-3.5 w-3.5" />
                  <span>
                    {activeCompany.manualSuspended
                      ? 'Servicio Pausado'
                      : 'Acceso de 7 Días Finalizado · 0 Días Restantes'}
                  </span>
                </div>
                <div>
                  <h1 className="text-lg font-extrabold text-zinc-950">
                    {activeCompany.manualSuspended
                      ? 'Licencia Suspendida'
                      : 'Tu Acceso de 7 Días Ha Finalizado'}
                  </h1>
                  <p className="mt-1 text-xs font-bold text-zinc-700">
                    {activeCompany.companyName} · <span className="font-mono">{user.email}</span>
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-600">
                    {activeCompany.suspensionReason ||
                      'Tu período autorizado ha culminado. Comunícate ahora con el proveedor para renovar y reactivar tu acceso en tiempo real.'}
                  </p>
                </div>

                <ProviderContactCard
                  platformSettings={effectivePlatformSettings}
                  userEmail={user.email}
                  companyName={activeCompany.companyName}
                  context="expired"
                />

                <button
                  type="button"
                  onClick={handleGoogleSignOut}
                  className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-zinc-800"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Cerrar Sesión / Cambiar Gmail</span>
                </button>
              </div>
            ) : (
              <div className="mx-auto max-w-md rounded-3xl border border-amber-300 bg-white p-6 text-center shadow-xl space-y-4 mt-6">
                <img
                  src="/kronos-icon-192.png"
                  alt="KRONOS"
                  className="mx-auto h-20 w-20 rounded-2xl border border-zinc-200 shadow-md"
                />
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                  <Clock className="h-5 w-5" />
                </div>
                <div>
                  <h1 className="text-lg font-extrabold text-zinc-900">
                    Unidad Temporalmente Pausada
                  </h1>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-600">
                    El acceso de <strong>{activeCompany.companyName}</strong> se encuentra pausado o
                    vencido. Comunícate con el administrador responsable de tu empresa (
                    <strong>{activeCompany.ownerName}</strong>) o con el proveedor para renovar.
                  </p>
                </div>

                <ProviderContactCard
                  platformSettings={effectivePlatformSettings}
                  userEmail={user?.email}
                  companyName={activeCompany.companyName}
                  context="expired"
                />

                <button
                  type="button"
                  onClick={handleGoogleSignOut}
                  className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-zinc-800"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Cerrar Sesión</span>
                </button>
              </div>
            )
          ) : (
            <div className="mx-auto max-w-md rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl space-y-4 mt-4 sm:mt-6">
              <div className="text-center space-y-2.5">
                <img
                  src="/kronos-icon-192.png"
                  alt="KRONOS"
                  className="mx-auto h-20 w-20 rounded-2xl border border-slate-200 shadow-md"
                />
                <div className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider bg-amber-50 border-amber-300 text-amber-900">
                  <Clock className="h-3.5 w-3.5" />
                  <span>
                    {myGrant && !myGrant.active
                      ? 'Acceso Suspendido'
                      : myAccessRequest?.status === 'REJECTED'
                      ? 'Solicitud No Autorizada'
                      : 'Gmail Registrado · Esperando Acceso 7 Días'}
                  </span>
                </div>
                <div>
                  <h1 className="text-lg font-extrabold text-slate-900">
                    {myGrant && !myGrant.active
                      ? 'Acceso Suspendido por el Dueño / Creador'
                      : myAccessRequest?.status === 'REJECTED'
                      ? 'Acceso Pendiente de Validación'
                      : 'Solicitud Enviada al Proveedor'}
                  </h1>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 break-words">
                    Ingresaste con tu Gmail <strong className="text-slate-900">{user?.email}</strong>.{' '}
                    {myGrant && !myGrant.active
                      ? 'Tu acceso fue suspendido temporalmente. Comunícate con el Dueño de tu flota o el proveedor.'
                      : myAccessRequest?.status === 'REJECTED'
                      ? myAccessRequest.notes || 'Comunícate con el proveedor para habilitar tu acceso por 7 días.'
                      : `El proveedor ya recibió tu correo para habilitarte acceso por ${effectivePlatformSettings.trialDays || 7} días. Si ya tienes un código, ingrésalo abajo.`}
                  </p>
                </div>
              </div>

              {!myGrant && (
                <div className="space-y-4">
                  <form
                    onSubmit={handleSubmitAccessRequestDetails}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5"
                  >
                    <div className="text-xs font-extrabold text-slate-900">
                      Completa tus datos (opcional para activar más rápido)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={reqCompanyInput}
                        onChange={(e) => setReqCompanyInput(e.target.value)}
                        placeholder={myAccessRequest?.companyName || 'Nombre de Empresa'}
                        className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                      />
                      <input
                        type="tel"
                        value={reqPhoneInput}
                        onChange={(e) => setReqPhoneInput(e.target.value)}
                        placeholder={myAccessRequest?.phone || 'Tu WhatsApp / Celular'}
                        className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={savingAccessReq || !isOnline || myAccessRequest?.status === 'REJECTED'}
                      className="min-h-[40px] w-full rounded-xl bg-slate-900 px-3 text-xs font-extrabold text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      {savingAccessReq
                        ? 'Enviando datos...'
                        : accessReqSaved
                        ? 'Datos Actualizados para el Proveedor'
                        : 'Enviar Empresa / Teléfono al Proveedor'}
                    </button>
                  </form>

                  <ProviderContactCard
                    platformSettings={effectivePlatformSettings}
                    userEmail={user?.email}
                    companyName={reqCompanyInput || myAccessRequest?.companyName}
                    context="pending"
                  />
                  {portalMode === 'empresa' ? (
                    <>
                      <form
                        onSubmit={handleConfirmPurchase}
                        className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3"
                      >
                        <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-950">
                          <KeyRound className="h-4 w-4 text-emerald-700 shrink-0" />
                          <span>Activar mi Empresa (Código KRONOS)</span>
                        </div>
                        <label className="block space-y-1">
                          <span className="text-[11px] font-bold text-slate-700">Correo Google</span>
                          <input
                            type="email"
                            required
                            value={confirmEmailInput}
                            onChange={(e) => setConfirmEmailInput(e.target.value)}
                            placeholder={user?.email || 'tucorreo@gmail.com'}
                            className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-[11px] font-bold text-slate-700">
                            Código de Confirmación (SMS / WhatsApp)
                          </span>
                          <input
                            type="text"
                            required
                            value={confirmCodeInput}
                            onChange={(e) => setConfirmCodeInput(e.target.value.toUpperCase())}
                            placeholder="Ej. KR7X9P2M"
                            className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm font-bold tracking-widest text-slate-900 uppercase focus:border-emerald-600 focus:outline-none"
                          />
                        </label>
                        {confirmPurchaseError && (
                          <p className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-700">
                            {confirmPurchaseError}
                          </p>
                        )}
                        <button
                          type="submit"
                          disabled={confirmingPurchase || !isOnline}
                          className="min-h-[42px] w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <ShieldCheck className="h-4 w-4" />
                          <span>
                            {confirmingPurchase ? 'Validando código...' : 'Confirmar Compra y Activar'}
                          </span>
                        </button>
                      </form>

                      <form
                        onSubmit={handleClaimDriverKey}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5"
                      >
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                          <KeyRound className="h-3.5 w-3.5 text-slate-600 shrink-0" />
                          <span>¿Eres Chofer? Ingresa la clave de tu Bus</span>
                        </div>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            required
                            value={driverKeyInput}
                            onChange={(e) => setDriverKeyInput(e.target.value.toUpperCase())}
                            placeholder="Ej. DR8K4P2M"
                            className="min-h-[40px] flex-1 rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs font-bold tracking-widest text-slate-900 uppercase focus:border-slate-900 focus:outline-none"
                          />
                          <button
                            type="submit"
                            disabled={claimingDriverKey || !isOnline}
                            className="min-h-[40px] rounded-lg bg-slate-900 px-3.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                          >
                            {claimingDriverKey ? '...' : 'Entrar'}
                          </button>
                        </div>
                        {driverClaimError && (
                          <p className="text-xs font-semibold text-red-700">{driverClaimError}</p>
                        )}
                      </form>
                    </>
                  ) : (
                    <>
                      <form
                        onSubmit={handleClaimDriverKey}
                        className="rounded-xl border border-indigo-200 bg-indigo-50/75 p-4 space-y-3"
                      >
                        <div className="flex items-center gap-1.5 text-xs font-extrabold text-indigo-950">
                          <KeyRound className="h-4 w-4 text-indigo-700 shrink-0" />
                          <span>Soy Chofer (Clave de mi Bus)</span>
                        </div>
                        <p className="text-[11px] leading-relaxed text-indigo-900">
                          Ingresa la clave única (ej. <strong>DRXXXXXX</strong>) que te envió tu empresa
                          para abrir únicamente el escáner y los datos de tu bus asignado.
                        </p>
                        <input
                          type="text"
                          required
                          value={driverKeyInput}
                          onChange={(e) => setDriverKeyInput(e.target.value.toUpperCase())}
                          placeholder="Ej. DR8K4P2M"
                          className="min-h-[42px] w-full rounded-lg border border-indigo-300 bg-white px-3 font-mono text-sm font-extrabold tracking-widest text-slate-900 uppercase focus:border-indigo-600 focus:outline-none"
                        />
                        {driverClaimError && (
                          <p className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-700">
                            {driverClaimError}
                          </p>
                        )}
                        <button
                          type="submit"
                          disabled={claimingDriverKey || !isOnline}
                          className="min-h-[42px] w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-extrabold text-white hover:bg-indigo-700 disabled:opacity-50"
                        >
                          <ShieldCheck className="h-4 w-4" />
                          <span>
                            {claimingDriverKey ? 'Validando clave...' : 'Entrar a mi Bus'}
                          </span>
                        </button>
                      </form>

                      {portalMode !== 'chofer' && (
                        <form
                          onSubmit={handleConfirmPurchase}
                          className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3"
                        >
                          <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-950">
                            <KeyRound className="h-4 w-4 text-emerald-700 shrink-0" />
                            <span>Soy Dueño Comprador (Código KRONOS)</span>
                          </div>
                          <label className="block space-y-1">
                            <span className="text-[11px] font-bold text-slate-700">Correo Google</span>
                            <input
                              type="email"
                              required
                              value={confirmEmailInput}
                              onChange={(e) => setConfirmEmailInput(e.target.value)}
                              placeholder={user?.email || 'tucorreo@gmail.com'}
                              className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                            />
                          </label>
                          <label className="block space-y-1">
                            <span className="text-[11px] font-bold text-slate-700">
                              Código de Confirmación (SMS / WhatsApp)
                            </span>
                            <input
                              type="text"
                              required
                              value={confirmCodeInput}
                              onChange={(e) => setConfirmCodeInput(e.target.value.toUpperCase())}
                              placeholder="Ej. KR7X9P2M"
                              className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm font-bold tracking-widest text-slate-900 uppercase focus:border-emerald-600 focus:outline-none"
                            />
                          </label>
                          {confirmPurchaseError && (
                            <p className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-700">
                              {confirmPurchaseError}
                            </p>
                          )}
                          <button
                            type="submit"
                            disabled={confirmingPurchase || !isOnline}
                            className="min-h-[42px] w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <ShieldCheck className="h-4 w-4" />
                            <span>
                              {confirmingPurchase ? 'Validando código...' : 'Confirmar Compra y Activar'}
                            </span>
                          </button>
                        </form>
                      )}
                    </>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={handleGoogleSignOut}
                className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800"
              >
                <LogOut className="h-4 w-4" />
                <span>Cerrar Sesión</span>
              </button>
            </div>
          )
        ) : (
          <>
            {/* Barra / Panel Diferenciado por Rol: Creador vs Empresa vs Chofer */}
            {effectiveRole === 'chofer' ? (
              <div className="no-print rounded-2xl border border-amber-500/40 bg-zinc-950/92 px-3.5 py-2.5 text-xs text-zinc-100 shadow-md backdrop-blur-md flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
                  <span className="inline-flex items-center gap-1 rounded-md bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold uppercase text-zinc-950 shrink-0">
                    <Bus className="h-3 w-3" />
                    <span>Cabina Chofer</span>
                  </span>
                  <span className="font-mono font-extrabold text-amber-300">{activeBus.plate}</span>
                  <span className="text-zinc-400 truncate max-w-[200px] sm:max-w-sm">
                    {activeBus.route} · Turno {activeBus.shift}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0 text-[11px]">
                  <span className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-bold text-zinc-200">
                    Hoy: {fleetTodayStats.busPaxToday} pax
                  </span>
                  <span
                    className={`rounded-md px-2 py-0.5 font-bold ${
                      isOnline
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        : 'bg-amber-400/20 text-amber-300 border border-amber-400/30'
                    }`}
                  >
                    {isOnline ? 'En Línea' : 'Modo Offline'}
                  </span>
                </div>
              </div>
            ) : !isCreator ? (
              <div className="no-print rounded-2xl border border-emerald-300/80 bg-white/95 p-3 sm:p-3.5 shadow-sm backdrop-blur-xs space-y-2.5 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-extrabold uppercase text-white shrink-0">
                      <Building2 className="h-3 w-3" />
                      <span>Panel Empresa</span>
                    </span>
                    <span className="text-sm font-extrabold text-zinc-950 truncate">
                      {activeCompany?.companyName || activeBus.clientCompany}
                    </span>
                    {activeCompany?.ruc && (
                      <span className="font-mono text-[11px] text-zinc-500">
                        RUC {activeCompany.ruc}
                      </span>
                    )}
                    {ownedCompany && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-900">
                        <Clock className="h-3 w-3 shrink-0" />
                        <span>
                          {activeLicenseStatus.inTrial
                            ? `Prueba Gratis: ${activeLicenseStatus.daysRemaining}d`
                            : `Licencia: ${activeLicenseStatus.daysRemaining}d`}
                        </span>
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        const nextVal = !sheetConfig.autoSyncOnScan;
                        await handleSheetConfigUpdate({...sheetConfig, autoSyncOnScan: nextVal});
                        showToast(
                          nextVal
                            ? 'Transferencia en línea ACTIVADA automáticamente.'
                            : 'Modo Solo Offline activado: registros en espera local.',
                          'info'
                        );
                      }}
                      className={`min-h-[30px] inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                        !isOnline
                          ? 'border-amber-300 bg-amber-100 text-amber-950'
                          : sheetConfig.autoSyncOnScan
                          ? 'border-zinc-300 bg-zinc-50 text-zinc-800 hover:bg-zinc-100'
                          : 'border-zinc-300 bg-zinc-200 text-zinc-800'
                      }`}
                    >
                      <Cloud className="h-3 w-3 shrink-0" />
                      <span>
                        {!isOnline ? 'Offline' : sheetConfig.autoSyncOnScan ? 'Sync: Auto' : 'Solo Local'}
                      </span>
                    </button>
                    {canCreateBus && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingBus(null);
                          setBusModalOpen(true);
                        }}
                        className="min-h-[30px] inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-emerald-700"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Bus</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveTab('config')}
                      className="min-h-[30px] inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-bold text-zinc-800 hover:bg-zinc-100"
                    >
                      <Users className="h-3.5 w-3.5 text-emerald-700" />
                      <span>Claves Chofer</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-2 py-1.5">
                    <div className="text-zinc-500 font-medium">Buses Activos</div>
                    <div className="font-mono text-sm font-extrabold text-zinc-950 tabular-nums">
                      {visibleBuses.length}
                    </div>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-2 py-1.5">
                    <div className="text-emerald-800 font-medium">Pasajeros Hoy</div>
                    <div className="font-mono text-sm font-extrabold text-emerald-950 tabular-nums">
                      {fleetTodayStats.totalPaxToday}
                    </div>
                  </div>
                  <div
                    className={`rounded-xl border px-2 py-1.5 ${
                      fleetTodayStats.alertsToday > 0
                        ? 'border-red-300 bg-red-50 text-red-900'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-700'
                    }`}
                  >
                    <div className="font-medium">Alertas Hoy</div>
                    <div className="font-mono text-sm font-extrabold tabular-nums">
                      {fleetTodayStats.alertsToday}
                    </div>
                  </div>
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

            {!isInstalled && (
              <div className="no-print">
                <PWAInstallButton
                  variant="card"
                  dismissible
                  sharedAppUrl={sharedAppUrl}
                  customPublicUrl={effectiveCustomDomain}
                />
              </div>
            )}

            {isInAppBrowser && (
              <div className="no-print rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
                <strong>Abriste el link dentro de WhatsApp o Messenger:</strong> para que cargue rápido,
                funcione en la nube e instales la app en tu celular, toca el menú <strong>⋮</strong> o{' '}
                <strong>Compartir</strong> arriba/abajo y elige <strong>Abrir en Chrome / Safari</strong>.
              </div>
            )}

            {isExpiringSoon && activeCompany && (
              <div className="no-print rounded-2xl border border-amber-400 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950 shadow-2xs">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <BellRing className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="font-extrabold">
                      Aviso: Tu{' '}
                      {activeLicenseStatus.inTrial ? 'acceso de prueba' : 'licencia'} vence en{' '}
                      <span className="tabular-nums">{activeLicenseStatus.daysRemaining}</span> día(s)
                    </div>
                    <p className="text-[11px] text-amber-900/90 mt-0.5">
                      {ownedCompany
                        ? 'Comunícate con el proveedor para renovar y evitar cortes al terminar el período.'
                        : `Informa al Dueño (${activeCompany.ownerName}) para renovar y mantener activa la flota.`}
                    </p>
                  </div>
                </div>
                {ownedCompany && (
                  <ProviderContactCard
                    platformSettings={effectivePlatformSettings}
                    userEmail={user?.email}
                    companyName={activeCompany.companyName}
                    context="expiring"
                    daysRemaining={activeLicenseStatus.daysRemaining}
                    compact
                  />
                )}
              </div>
            )}

            {loadingLocal ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
                Cargando base local de KRONOS...
              </div>
            ) : (
              <>
                {activeTab === 'registro' && effectivePermissions.canScan && (
                  <RegisterTab
                    role={effectiveRole}
                    canManageBuses={canCreateBus}
                    canEditActiveBus={canEditBus(activeBus)}
                    canQuickAdjustStatus={canEditRecordsInApp}
                    isSingleBusScoped={isSingleBusScoped}
                    busSelectionLocked={Boolean(
                      isSingleBusScoped &&
                        (isAuthenticatedDriver || unlockedPinLevel === 'chofer' || visibleBuses.length <= 1)
                    )}
                    buses={visibleBuses}
                    activeBus={activeBus}
                    sheetConfig={sheetConfig}
                    onSelectBus={handleSelectBus}
                    onOpenNewBus={() => {
                      setEditingBus(null);
                      setBusModalOpen(true);
                    }}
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
                    onOpenGarita={() =>
                      setActiveTab(effectivePermissions.canExportGarita ? 'garita' : 'control')
                    }
                  />
                )}

                <Suspense
                  fallback={
                    <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs font-semibold text-slate-500">
                      Cargando módulo...
                    </div>
                  }
                >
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
                          showToast('Acceso Total desbloqueado (Dueño / Supervisor)', 'ok');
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
                      onDeleteRecord={handleDeleteRecord}
                      onQuickChangeStatus={handleQuickChangeStatus}
                      onSaveRosterMember={handleSaveRosterMember}
                      onDeleteRosterMember={handleDeleteRosterMember}
                      onRequestConfirm={setPendingConfirm}
                    />
                  )}

                  {activeTab === 'garita' && effectivePermissions.canExportGarita && (
                    <GaritaTab
                      records={visibleRecords}
                      activeBus={activeBus}
                      todayStr={todayStr}
                      isOnline={isOnline}
                      canEditBusDetails={canEditBus(activeBus)}
                      garitaPhone={sheetConfig.whatsappGaritaPhone || ''}
                      ownerPhone={
                        sheetConfig.whatsappOwnerPhone || sheetConfig.whatsappAdminPhone || ''
                      }
                      signatures={garitaSignatures}
                      makeConfigured={isCreator && Boolean(makeStatus?.configured)}
                      onUpdateGaritaPhone={(phone) =>
                        handleSheetConfigUpdate({
                          ...sheetConfig,
                          whatsappGaritaPhone: phone,
                        })
                      }
                      onUpdateBusDetails={async (patch) => {
                        const updatedBus: BusUnit = {
                          ...activeBus,
                          ...patch,
                        };
                        await persistBusUpdate(updatedBus, false);
                        showToast('Datos de Garita guardados en el bus.', 'ok');
                      }}
                      onSaveSignature={handleSaveSignature}
                      onSaveReturnReceipt={handleSaveReturnReceipt}
                      onSendGaritaToMake={handleSendGaritaToMake}
                      onNotify={showToast}
                    />
                  )}

                  {activeTab === 'whatsapp' && effectivePermissions.canSendWhatsapp && (
                    <WhatsAppTab
                      records={visibleRecords}
                      activeBus={activeBus}
                      sheetConfig={sheetConfig}
                      todayStr={todayStr}
                      allowAllBusesToggle={!isSingleBusScoped}
                      onUpdatePhones={(owner, admin) =>
                        handleSheetConfigUpdate({
                          ...sheetConfig,
                          whatsappOwnerPhone: owner,
                          whatsappAdminPhone: admin,
                        })
                      }
                    />
                  )}

                  {activeTab === 'empresas' && isCreator && user && (
                    <CreatorCompaniesTab
                      creatorEmail={OWNER_ADMIN_EMAIL}
                      platformSettings={effectivePlatformSettings}
                      companies={companies}
                      accessRequests={accessRequests}
                      buses={buses}
                      records={records}
                      todayStr={todayStr}
                      isOnline={isOnline}
                      sharedAppUrl={sharedAppUrl}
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

                  {activeTab === 'config' && effectiveRole !== 'chofer' && (
                    <ConfigGuideTab
                      role={effectiveRole}
                      canSwitchRole={!user || isAdmin}
                      onChangeRole={handleRoleChange}
                      user={user}
                      isAdmin={isAdmin}
                      isCreator={isCreator}
                      isCreatorOrOwner={isCreatorOrOwner}
                      adminEmail={OWNER_ADMIN_EMAIL}
                      ownerDesignation={ownerDesignation}
                      onSaveOwnerDesignation={handleSaveOwnerDesignation}
                      onClearOwnerDesignation={handleClearOwnerDesignation}
                      canManageBuses={effectivePermissions.canManageBuses}
                      canCreateBus={canCreateBus}
                      canEditBus={canEditBus}
                      isSingleBusScoped={isSingleBusScoped}
                      unlockedPinLevel={unlockedPinLevel}
                      onPinUnlockChange={setUnlockedPinLevel}
                      accessGrants={scopedAccessGrants}
                      driverInvites={scopedDriverInvites}
                      myGrant={myGrant}
                      onSaveGrant={handleSaveGrant}
                      onDeleteGrant={handleDeleteGrant}
                      onCreateDriverInvite={handleCreateDriverInvite}
                      onDeleteDriverInvite={handleDeleteDriverInvite}
                      isOnline={isOnline}
                      onGoogleSignIn={handleGoogleSignIn}
                      onGoogleSignOut={handleGoogleSignOut}
                      buses={visibleBuses}
                      activeBus={activeBus}
                      onSelectBus={handleSelectBus}
                      onOpenNewBus={() => {
                        setEditingBus(null);
                        setBusModalOpen(true);
                      }}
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
                      companies={companies}
                      activeCompany={activeCompany}
                      licenseStatus={activeLicenseStatus}
                      platformSettings={effectivePlatformSettings}
                      onNotify={showToast}
                    />
                  )}
                </Suspense>
              </>
            )}
          </>
        )}

        {/* Pie legal discreto (Política de Privacidad y Términos) */}
        <footer className="no-print pt-3 pb-2 text-center text-[11px] text-zinc-300 flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
          <span>KRONOS Control de Flotas</span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => setLegalModalTab('privacidad')}
            className="font-semibold text-zinc-200 hover:text-white underline underline-offset-2"
          >
            Política de Privacidad
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => setLegalModalTab('terminos')}
            className="font-semibold text-zinc-200 hover:text-white underline underline-offset-2"
          >
            Términos y Condiciones
          </button>
        </footer>
      </main>

      {/* Mobile Bottom Tab Bar (Thumb-Zone Ergonomics) */}
      {!isBlocked && (
        <nav
          aria-label="Navegación principal móvil"
          className="no-print md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-zinc-800/90 bg-zinc-950/95 text-zinc-400 backdrop-blur-md pb-safe"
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
                  className={`relative flex flex-col items-center justify-center min-h-[44px] min-w-0 py-1 px-0.5 transition-colors ${
                    active ? 'text-white font-extrabold' : 'text-zinc-500 hover:text-zinc-200'
                  }`}
                >
                  {active && (
                    <span className="absolute top-0 h-0.5 w-8 rounded-full bg-zinc-100" />
                  )}
                  {item.icon}
                  <span className="mt-0.5 truncate max-w-full px-0.5 text-[10px] tracking-tight">
                    {item.mobileLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Bot de Soporte Técnico KRONOS (Online + Offline) */}
      <SupportBotDrawer
        role={effectiveRole}
        isCreator={isCreator}
        companyName={activeCompany?.companyName}
        isOnline={isOnline}
        isInstalled={isInstalled}
      />

      {/* Indicador de Modo Offline (PWA) */}
      {!isOnline && (
        <div className="no-print fixed bottom-20 left-3 z-40 md:bottom-5 flex items-center gap-2 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-lg">
          <WifiOff className="h-4 w-4 shrink-0" />
          <span>Modo Offline — Guardando en caché local</span>
        </div>
      )}

      {/* Toast de feedback */}
      {toast && (
        <div
          className={`no-print fixed top-16 right-4 z-50 max-w-sm rounded-xl px-4 py-3 text-xs font-semibold shadow-xl ${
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
          canDelete={Boolean(
            editingBus &&
              (isCreator
                ? buses.length > 1
                : (isCreatorOrOwner || effectivePermissions.canManageBuses) &&
                  visibleBuses.length > 1)
          )}
          onDelete={handleDeleteBus}
          currentUserEmail={user?.email || ''}
          defaultCompanyName={activeCompany && !isCreator ? activeCompany.companyName : ''}
          defaultCompanyRuc={activeCompany && !isCreator ? activeCompany.ruc || '' : ''}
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

      {/* Modal de Política de Privacidad y Términos y Condiciones */}
      <LegalModal
        tab={legalModalTab}
        onChangeTab={setLegalModalTab}
        onClose={() => setLegalModalTab(null)}
      />
    </div>
  );
}
