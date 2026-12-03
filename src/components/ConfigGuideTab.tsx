import React, {useEffect, useMemo, useRef, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  AlertTriangle,
  ArrowUpRight,
  Bluetooth,
  Building2,
  Bus,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  Copy,
  CreditCard,
  Download,
  Edit3,
  HardDriveDownload,
  KeyRound,
  Layers,
  Lock,
  LogOut,
  MessageCircle,
  Package,
  Plus,
  RefreshCw,
  ScanBarcode,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  Webhook,
} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';
import {
  CURRENT_APP_VERSION,
  applyPendingPwaUpdate,
  checkForAppUpdate,
} from '../services/appUpdater';
import {
  DEFAULT_PLATFORM_SETTINGS,
  DEFAULT_PRICING_PACKAGES,
  computePackageBillingSummary,
  schedulePlanDowngradeOrBusReduction,
} from '../services/firebaseDb';
import {auth} from '../services/googleAuth';
import {getOrCreateDeviceIdSync} from '../services/offlineDb';
import type {
  AccessGrant,
  BillingCycle,
  BusUnit,
  CompanyLicense,
  DriverInvite,
  DriverLicense,
  LicenseStatusInfo,
  MakeIntegrationStatus,
  OwnerDesignation,
  PaymentOperationType,
  PaymentRequest,
  PendingConfirmation,
  PlatformSettingsConfig,
  PlanQuotaStatus,
  PricingPackage,
  ScannerPreferenceMode,
  SheetConfig,
  UserRole,
} from '../types';
import {
  apiUrl,
  getPublicShareUrl,
  getRoleShareUrl,
  isPrivateDevPreview,
} from '../utils/appUrls';
import {AccessControlSection} from './AccessControlSection';
import {ConfigAutomationSection} from './ConfigAutomationSection';
import {ConfigPricingCatalogSection} from './ConfigPricingCatalogSection';
import {KronosLogoMark} from './KronosLogoMark';
import {PWAInstallButton} from './PWAInstallButton';
import {PaymentHistoryList, PaymentReportModal} from './PaymentReportModal';
import {PricingCardsSection} from './PricingCardsSection';
import {ProviderContactCard} from './ProviderContactCard';

type SettingsSection = 'flota' | 'paquetes' | 'sistema';

interface ConfigGuideTabProps {
  role: UserRole;
  canSwitchRole: boolean;
  onChangeRole: (role: UserRole) => void;
  user: User | null;
  isAdmin: boolean;
  isCreator: boolean;
  isEmpresaOwner?: boolean;
  isCreatorOrOwner: boolean;
  adminEmail: string;
  ownerDesignation: OwnerDesignation | null;
  onSaveOwnerDesignation: (ownerEmail: string, ownerName: string) => Promise<void>;
  onClearOwnerDesignation: () => Promise<void>;
  canManageBuses: boolean;
  canCreateBus?: boolean;
  canEditBus?: (bus: BusUnit) => boolean;
  isSingleBusScoped?: boolean;
  unlockedPinLevel?: 'none' | 'chofer' | 'admin';
  onPinUnlockChange?: (level: 'none' | 'chofer' | 'admin') => void;
  accessGrants: AccessGrant[];
  driverInvites?: DriverInvite[];
  myGrant: AccessGrant | null;
  onSaveGrant: (grant: Omit<AccessGrant, 'id' | 'ownerUid'>) => Promise<void>;
  onDeleteGrant: (grant: AccessGrant) => void;
  onCreateDriverInvite?: (
    bus: BusUnit,
    driverName: string,
    expectedEmail?: string
  ) => Promise<DriverInvite>;
  onDeleteDriverInvite?: (inviteCode: string) => Promise<void>;
  isOnline: boolean;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  buses: BusUnit[];
  activeBus: BusUnit;
  onSelectBus: (busId: string) => void;
  onOpenNewBus: () => void;
  onOpenEditBus: (bus: BusUnit) => void;
  onDeleteBus: (bus: BusUnit) => void;
  sheetConfig: SheetConfig;
  onUpdateSheetConfig: (next: SheetConfig) => void;
  onActivateOnlineTransfer: () => Promise<void>;
  onExportOfflineBackup: () => Promise<void>;
  onImportOfflineBackup: (file: File) => Promise<void>;
  sharedAppUrl?: string;
  cachedDniCount: number;
  pendingSyncCount: number;
  totalRecordsCount: number;
  companies?: CompanyLicense[];
  activeCompany?: CompanyLicense | null;
  driverLicenses?: DriverLicense[];
  myDriverLicense?: DriverLicense | null;
  myPayments?: PaymentRequest[];
  quotaStatus?: PlanQuotaStatus;
  pricingPackages?: PricingPackage[];
  initialSection?: SettingsSection;
  licenseStatus?: LicenseStatusInfo;
  platformSettings?: PlatformSettingsConfig;
  makeStatus?: MakeIntegrationStatus | null;
  requestingRenewal?: boolean;
  onRequestPlanRenewal?: () => Promise<void>;
  onOpenMakeTab?: () => void;
  onOpenCreatorTab?: () => void;
  onSaveMakeConfig?: (cfg: {
    makeWebhookUrl: string;
    makeSecret?: string;
    clearSecret?: boolean;
    autoSendScan: boolean;
    autoSendCritical: boolean;
    autoSendGarita: boolean;
    autoSendBilling?: boolean;
  }) => Promise<void>;
  onDispatchAutomation?: (
    event: string,
    payload: Record<string, unknown>,
    silentIfUnconfigured?: boolean
  ) => Promise<{delivered: boolean; error?: string; httpStatus?: number}>;
  onRequestConfirm?: (confirm: PendingConfirmation) => void;
  onNotify?: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}

export const ConfigGuideTab: React.FC<ConfigGuideTabProps> = ({
  role,
  canSwitchRole,
  onChangeRole,
  user,
  isAdmin,
  isCreator,
  isEmpresaOwner = false,
  isCreatorOrOwner,
  adminEmail,
  ownerDesignation,
  onSaveOwnerDesignation,
  onClearOwnerDesignation,
  canManageBuses,
  canCreateBus = canManageBuses,
  canEditBus,
  isSingleBusScoped = false,
  unlockedPinLevel = 'none',
  onPinUnlockChange,
  accessGrants,
  driverInvites = [],
  myGrant,
  onSaveGrant,
  onDeleteGrant,
  onCreateDriverInvite,
  onDeleteDriverInvite,
  isOnline,
  onGoogleSignIn,
  onGoogleSignOut,
  buses,
  activeBus,
  onSelectBus,
  onOpenNewBus,
  onOpenEditBus,
  onDeleteBus,
  sheetConfig,
  onUpdateSheetConfig,
  onActivateOnlineTransfer,
  onExportOfflineBackup,
  onImportOfflineBackup,
  sharedAppUrl,
  cachedDniCount,
  pendingSyncCount,
  totalRecordsCount,
  companies = [],
  activeCompany = null,
  driverLicenses = [],
  myDriverLicense = null,
  myPayments = [],
  quotaStatus,
  pricingPackages = [],
  initialSection = 'flota',
  licenseStatus,
  platformSettings = DEFAULT_PLATFORM_SETTINGS,
  makeStatus = null,
  requestingRenewal = false,
  onRequestPlanRenewal,
  onOpenMakeTab,
  onOpenCreatorTab,
  onSaveMakeConfig,
  onDispatchAutomation,
  onRequestConfirm,
  onNotify,
}) => {
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const [section, setSection] = useState<SettingsSection>(initialSection);

  // Acordeones de «Más opciones»
  const [showMoreFlotaSecurity, setShowMoreFlotaSecurity] = useState(false);
  const [showMoreEmpresaBilling, setShowMoreEmpresaBilling] = useState(false);
  const [showMoreSistemaBackup, setShowMoreSistemaBackup] = useState(false);

  // Pagos Empresa
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [selectedPlanForModal, setSelectedPlanForModal] = useState<PricingPackage | null>(null);
  const [selectedExtraForModal, setSelectedExtraForModal] = useState<number>(0);
  const [paymentModalOpType, setPaymentModalOpType] = useState<PaymentOperationType>('renovacion');
  const [selectedCycleForModal, setSelectedCycleForModal] = useState<BillingCycle>('mensual');
  const [downgradeTargetPkg, setDowngradeTargetPkg] = useState<PricingPackage | null>(null);
  const [downgradeReductionCount, setDowngradeReductionCount] = useState<string>('0');
  const [savingDowngrade, setSavingDowngrade] = useState(false);

  const deviceId = useMemo(() => getOrCreateDeviceIdSync(), []);
  const scannerStorageKey = `kronos_scanner_mode_${deviceId}`;
  const [scannerMode, setScannerMode] = useState<ScannerPreferenceMode>(() => {
    try {
      const saved = localStorage.getItem(`kronos_scanner_mode_${getOrCreateDeviceIdSync()}`);
      if (saved === 'camera' || saved === 'bluetooth' || saved === 'auto') return saved;
    } catch {
      // ignore
    }
    return 'auto';
  });
  const [showBluetoothGuide, setShowBluetoothGuide] = useState(false);

  const handleChangeScannerMode = (nextMode: ScannerPreferenceMode) => {
    setScannerMode(nextMode);
    try {
      localStorage.setItem(scannerStorageKey, nextMode);
      window.dispatchEvent(new Event('kronos:scanner-mode-changed'));
    } catch {
      // ignore
    }
    onNotify?.(
      nextMode === 'bluetooth'
        ? 'Método de escaneo fijado en Escáner Bluetooth 2D.'
        : nextMode === 'camera'
        ? 'Método de escaneo fijado en Cámara.'
        : 'Método de escaneo en modo Automático (Cámara + Bluetooth).',
      'info'
    );
  };

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  // Estados de sesión, transferencia y PWA
  const [transferringData, setTransferringData] = useState(false);
  const [apisperuConfigured, setApisPeruConfigured] = useState<boolean | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const {isStandalone, isNativeApp, isIOS} = usePWAInstall();
  const [copiedAppUrl, setCopiedAppUrl] = useState(false);
  const [copiedEmpresaUrl, setCopiedEmpresaUrl] = useState(false);
  const [detectedSharedUrl, setDetectedSharedUrl] = useState('');
  const [detectedCustomUrl, setDetectedCustomUrl] = useState('');
  const [twaConfigured, setTwaConfigured] = useState<boolean | null>(null);
  const [twaPackage, setTwaPackage] = useState('com.kronos.flotas');
  const [checkingAppUpdate, setCheckingAppUpdate] = useState(false);
  const [updateFeedback, setUpdateFeedback] = useState<string | null>(null);

  // Filtro de flota para Creador
  const [fleetFilterOwner, setFleetFilterOwner] = useState<string>('ALL');
  const [fleetSearch, setFleetSearch] = useState('');

  // PINs y desbloqueo
  const [pinTarget, setPinTarget] = useState<'admin' | 'chofer' | 'bus'>('admin');
  const [targetBusId, setTargetBusId] = useState<string>(activeBus.id);
  const [configuredBusPinIds, setConfiguredBusPinIds] = useState<string[]>([]);
  const [adminPinConfigured, setAdminPinConfigured] = useState<boolean | null>(null);
  const [choferPinConfigured, setChoferPinConfigured] = useState<boolean | null>(null);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [pinMsg, setPinMsg] = useState<{ok: boolean; text: string} | null>(null);
  const [pendingRoleTarget, setPendingRoleTarget] = useState<'supervisor' | 'duena' | null>(null);
  const [roleUnlockPin, setRoleUnlockPin] = useState('');
  const [roleUnlockErr, setRoleUnlockErr] = useState<string | null>(null);
  const [verifyingRolePin, setVerifyingRolePin] = useState(false);

  const activeCatalog = useMemo(
    () => (pricingPackages.length > 0 ? pricingPackages : DEFAULT_PRICING_PACKAGES),
    [pricingPackages]
  );

  useEffect(() => {
    fetch(apiUrl('/api/health'))
      .then((r) => r.json())
      .then(
        (d: {
          apisperuConfigured?: boolean;
          sharedAppUrl?: string;
          customPublicUrl?: string;
          twaConfigured?: boolean;
          twaPackage?: string;
        }) => {
          setApisPeruConfigured(Boolean(d.apisperuConfigured));
          if (d.sharedAppUrl) setDetectedSharedUrl(d.sharedAppUrl);
          if (d.customPublicUrl) setDetectedCustomUrl(d.customPublicUrl);
          if (typeof d.twaConfigured === 'boolean') setTwaConfigured(d.twaConfigured);
          if (d.twaPackage) setTwaPackage(d.twaPackage);
        }
      )
      .catch(() => setApisPeruConfigured(null));

    fetch(apiUrl('/api/pin/meta'))
      .then((r) => r.json())
      .then(
        (d: {
          configuredBusPinIds?: string[];
          adminPinConfigured?: boolean;
          choferPinConfigured?: boolean;
        }) => {
          if (Array.isArray(d.configuredBusPinIds)) {
            setConfiguredBusPinIds(d.configuredBusPinIds);
          }
          if (typeof d.adminPinConfigured === 'boolean') {
            setAdminPinConfigured(d.adminPinConfigured);
          }
          if (typeof d.choferPinConfigured === 'boolean') {
            setChoferPinConfigured(d.choferPinConfigured);
          }
        }
      )
      .catch(() => {});
  }, []);

  const appOriginUrl = getPublicShareUrl(
    sharedAppUrl || detectedSharedUrl,
    platformSettings.publicAppUrl || detectedCustomUrl
  );
  const choferShareUrl = getRoleShareUrl(appOriginUrl, 'chofer');
  const empresaShareUrl = getRoleShareUrl(appOriginUrl, 'empresa');
  const onPrivatePreview = isPrivateDevPreview();

  const tierLevel = isCreator ? 1 : isEmpresaOwner ? 2 : 3;
  const effectiveDriverScoped = !isCreator && !isEmpresaOwner && isSingleBusScoped;
  const isCompanyAssignedDriver =
    !isCreator &&
    !isEmpresaOwner &&
    Boolean(myGrant?.companyId || myDriverLicense?.companyId || activeCompany?.id);

  useEffect(() => {
    if (isCompanyAssignedDriver && section === 'paquetes') {
      setSection('flota');
    }
  }, [isCompanyAssignedDriver, section]);

  const displayedBuses = useMemo(() => {
    if (effectiveDriverScoped) {
      return buses.slice(0, 1);
    }
    let list = buses;
    if (isCreator && fleetFilterOwner !== 'ALL') {
      list = list.filter(
        (b) =>
          b.companyId === fleetFilterOwner ||
          (b.companyOwnerEmail || '').toLowerCase() === fleetFilterOwner ||
          (b.driverEmail || '').toLowerCase() === fleetFilterOwner
      );
    }
    if (fleetSearch.trim()) {
      const q = fleetSearch.trim().toLowerCase();
      list = list.filter(
        (b) =>
          b.plate.toLowerCase().includes(q) ||
          b.clientCompany.toLowerCase().includes(q) ||
          b.driverName.toLowerCase().includes(q) ||
          b.route.toLowerCase().includes(q)
      );
    }
    return list;
  }, [buses, effectiveDriverScoped, isCreator, fleetFilterOwner, fleetSearch]);

  const myBillingSummary = useMemo(
    () =>
      computePackageBillingSummary({
        company: activeCompany,
        driverLicense: myDriverLicense,
        packages: activeCatalog,
        platformSettings,
        activeBusesCount: effectiveDriverScoped ? 1 : buses.length,
        target: isEmpresaOwner ? 'empresa' : 'conductor',
      }),
    [
      activeCompany,
      myDriverLicense,
      activeCatalog,
      platformSettings,
      effectiveDriverScoped,
      buses.length,
      isEmpresaOwner,
    ]
  );

  const directDriverLicenses = useMemo(
    () => driverLicenses.filter((d) => d.accountType !== 'empresa' && !d.companyId),
    [driverLicenses]
  );

  const creatorFleetFilters = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of companies) {
      map.set(c.id, `${c.companyName} (Empresa)`);
    }
    for (const b of buses) {
      if (b.companyId && map.has(b.companyId)) continue;
      const emailKey = (b.companyOwnerEmail || b.driverEmail || '').toLowerCase();
      if (emailKey && !map.has(emailKey)) {
        map.set(emailKey, `${b.clientCompany} · ${emailKey}`);
      }
    }
    return [...map.entries()].map(([id, label]) => ({id, label}));
  }, [companies, buses]);

  const handleCopyAppUrl = async () => {
    try {
      await navigator.clipboard.writeText(choferShareUrl);
      setCopiedAppUrl(true);
      setTimeout(() => setCopiedAppUrl(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleCopyEmpresaUrl = async () => {
    try {
      await navigator.clipboard.writeText(empresaShareUrl);
      setCopiedEmpresaUrl(true);
      setTimeout(() => setCopiedEmpresaUrl(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleSignIn = async () => {
    setLoggingIn(true);
    setAuthError(null);
    try {
      await onGoogleSignIn();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Error al iniciar sesión.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleSelectRoleClick = (nextRole: UserRole) => {
    if (!canSwitchRole) return;
    if (nextRole === 'chofer') {
      setPendingRoleTarget(null);
      setRoleUnlockErr(null);
      setRoleUnlockPin('');
      onPinUnlockChange?.('none');
      onChangeRole('chofer');
      return;
    }
    if (role === 'chofer' && !isAdmin && unlockedPinLevel !== 'admin') {
      setPendingRoleTarget(nextRole);
      setRoleUnlockErr(null);
      setRoleUnlockPin('');
      return;
    }
    setPendingRoleTarget(null);
    onChangeRole(nextRole);
  };

  const handleVerifyRoleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingRoleTarget) return;
    setRoleUnlockErr(null);
    setVerifyingRolePin(true);
    try {
      const res = await fetch(apiUrl('/api/pin/verify'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({pin: roleUnlockPin, requiredLevel: 'admin'}),
      });
      const data = (await res.json()) as {valid?: boolean; accessLevel?: string};
      if (data.valid && data.accessLevel === 'admin') {
        onPinUnlockChange?.('admin');
        onChangeRole(pendingRoleTarget);
        setPendingRoleTarget(null);
        setRoleUnlockPin('');
      } else {
        setRoleUnlockErr('Clave Maestra incorrecta.');
      }
    } catch {
      setRoleUnlockErr('Sin conexión para validar clave en servidor.');
    } finally {
      setVerifyingRolePin(false);
    }
  };

  const handleUpdatePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinMsg(null);
    try {
      const headers: Record<string, string> = {'Content-Type': 'application/json'};
      const idToken = await auth.currentUser?.getIdToken().catch(() => '');
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }
      const res = await fetch(apiUrl('/api/pin/update'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          currentAdminPin: currentPin,
          target: pinTarget,
          busId: pinTarget === 'bus' ? targetBusId : undefined,
          newPin,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        configuredBusPinIds?: string[];
        adminPinConfigured?: boolean;
        choferPinConfigured?: boolean;
      };
      if (res.ok && data.ok) {
        if (Array.isArray(data.configuredBusPinIds)) {
          setConfiguredBusPinIds(data.configuredBusPinIds);
        }
        if (typeof data.adminPinConfigured === 'boolean') {
          setAdminPinConfigured(data.adminPinConfigured);
        }
        if (typeof data.choferPinConfigured === 'boolean') {
          setChoferPinConfigured(data.choferPinConfigured);
        }
        setPinMsg({
          ok: true,
          text:
            pinTarget === 'admin'
              ? 'Clave Maestra actualizada.'
              : pinTarget === 'chofer'
              ? 'Clave General de Conductores actualizada.'
              : newPin.trim()
              ? 'Clave exclusiva del bus actualizada.'
              : 'Bus revertido a la clave general.',
        });
        setCurrentPin('');
        setNewPin('');
      } else {
        setPinMsg({ok: false, text: data.error || 'No se pudo actualizar la clave.'});
      }
    } catch {
      setPinMsg({ok: false, text: 'Error de conexión al actualizar la clave.'});
    }
  };

  return (
    <div className="space-y-4 min-w-0">
      {/* Cabecera Clara con Navegador de Secciones */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 sm:p-5 text-white space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900 text-emerald-400">
              {tierLevel === 1 ? (
                <ShieldCheck className="h-5 w-5" />
              ) : tierLevel === 2 ? (
                <Building2 className="h-5 w-5" />
              ) : (
                <Bus className="h-5 w-5 text-amber-400" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                {tierLevel === 1
                  ? 'Creador (Control Total)'
                  : tierLevel === 2
                  ? 'Empresa (Tu Flota)'
                  : 'Conductor (1 Unidad)'}
              </div>
              <h1 className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-white">
                Ajustes KRONOS
              </h1>
              <p className="text-sm text-zinc-300 mt-0.5">
                {tierLevel === 1
                  ? 'Administra flotas, precios, paquetes y enlaces del sistema.'
                  : tierLevel === 2
                  ? 'Agrega buses, asigna conductores y revisa tu plan.'
                  : `Acceso exclusivo para tu unidad ${activeBus.plate}.`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isCreator && onOpenCreatorTab && (
              <button
                type="button"
                onClick={onOpenCreatorTab}
                className="min-h-[48px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-sm font-bold text-zinc-100 hover:bg-zinc-800"
              >
                <Building2 className="h-4 w-4 text-emerald-400" />
                <span>Panel Creador</span>
                <ArrowUpRight className="h-4 w-4 text-zinc-400" />
              </button>
            )}
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-right">
              <div className="text-xs font-bold uppercase text-zinc-400">
                {isCreator ? 'Flota Global' : isEmpresaOwner ? 'Tu Flota' : 'Unidad'}
              </div>
              <div className="font-mono text-base font-extrabold tabular-nums text-white">
                {displayedBuses.length} {displayedBuses.length === 1 ? 'bus' : 'buses'}
              </div>
            </div>
          </div>
        </div>

        {/* Navegador de Secciones de Ajustes (>=48px tap targets) */}
        <div
          className={`grid ${
            isCompanyAssignedDriver ? 'grid-cols-2' : 'grid-cols-3'
          } gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 p-1`}
        >
          <button
            type="button"
            onClick={() => setSection('flota')}
            className={`min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg px-2 py-2 text-sm font-extrabold transition-colors ${
              section === 'flota'
                ? 'bg-white text-zinc-950'
                : 'text-zinc-300 hover:bg-zinc-800 hover:text-white'
            }`}
          >
            <Layers className="h-4 w-4 shrink-0" />
            <span className="truncate">Flota</span>
          </button>
          {!isCompanyAssignedDriver && (
            <button
              type="button"
              onClick={() => setSection('paquetes')}
              className={`min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg px-2 py-2 text-sm font-extrabold transition-colors ${
                section === 'paquetes'
                  ? 'bg-emerald-500 text-zinc-950'
                  : 'text-zinc-300 hover:bg-zinc-800 hover:text-white'
              }`}
            >
              <Package className="h-4 w-4 shrink-0" />
              <span className="truncate">Planes</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setSection('sistema')}
            className={`min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg px-2 py-2 text-sm font-extrabold transition-colors ${
              section === 'sistema'
                ? 'bg-amber-400 text-zinc-950'
                : 'text-zinc-300 hover:bg-zinc-800 hover:text-white'
            }`}
          >
            <Webhook className="h-4 w-4 shrink-0" />
            <span className="truncate">{isCreator ? 'Sistema' : 'App y Nube'}</span>
          </button>
        </div>
      </div>

      {/* ============================================================
          SECCIÓN 1: FLOTA Y ACCESOS
         ============================================================ */}
      {section === 'flota' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-white">
                  <Bus className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-extrabold text-zinc-950">
                    {effectiveDriverScoped
                      ? 'Mi Unidad Asignada'
                      : isEmpresaOwner
                      ? `Flota Propia (${buses.length})`
                      : `Todas las Flotas (${buses.length})`}
                  </h2>
                  <p className="text-sm text-zinc-600">
                    {effectiveDriverScoped
                      ? 'Solo tienes acceso a este bus.'
                      : isEmpresaOwner
                      ? `Incluye ${myBillingSummary.includedBuses} buses · Adicional: S/ ${myBillingSummary.extraBusFeePen.toFixed(2)}/mes.`
                      : 'Filtra y administra buses de cualquier empresa o conductor.'}
                  </p>
                </div>
              </div>

              {canCreateBus && !effectiveDriverScoped && (
                <button
                  type="button"
                  onClick={onOpenNewBus}
                  className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-2 text-sm font-extrabold text-white hover:bg-zinc-800 whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" />
                  <span>{isEmpresaOwner ? 'Agregar Nuevo Bus' : 'Nuevo Bus'}</span>
                </button>
              )}
            </div>

            {isEmpresaOwner && (
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-3 flex flex-wrap items-center justify-between gap-2 text-sm text-zinc-700">
                <div className="space-y-0.5">
                  <div>
                    Plan:{' '}
                    <strong className="text-zinc-950">
                      {quotaStatus?.packageName || myBillingSummary.packageName}
                    </strong>
                    {' · '}
                    Buses:{' '}
                    <strong className="font-mono tabular-nums text-zinc-950">
                      {quotaStatus?.activeBuses ?? myBillingSummary.activeBuses}/
                      {quotaStatus?.allowedBuses ?? myBillingSummary.includedBuses}
                    </strong>
                    {' · '}
                    Usuarios:{' '}
                    <strong className="font-mono tabular-nums text-zinc-950">
                      {quotaStatus?.activeUsers ?? 1 + myBillingSummary.activeBuses}/
                      {quotaStatus?.allowedUsers ?? myBillingSummary.includedBuses + 1}
                    </strong>
                  </div>
                  {quotaStatus && !quotaStatus.canAddBus && (
                    <div className="text-xs font-bold text-amber-800">
                      {quotaStatus.isExpired
                        ? 'Plan o prueba vencida: renueva para agregar nuevas unidades.'
                        : 'Cupo lleno: agrega más unidades o mejora tu plan.'}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSection('paquetes')}
                  className="min-h-[40px] rounded-lg px-2 text-sm font-bold text-emerald-700 hover:text-emerald-900 underline underline-offset-2"
                >
                  {quotaStatus && !quotaStatus.canAddBus ? 'Ampliar plan' : 'Ver mi plan'}
                </button>
              </div>
            )}

            {isCreator && buses.length > 1 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <select
                  value={fleetFilterOwner}
                  onChange={(e) => setFleetFilterOwner(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-zinc-300 bg-white px-3 text-sm font-semibold text-zinc-900 focus:border-zinc-900 focus:outline-none"
                >
                  <option value="ALL">Todas las empresas ({buses.length} buses)</option>
                  {creatorFleetFilters.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
                <input
                  type="search"
                  value={fleetSearch}
                  onChange={(e) => setFleetSearch(e.target.value)}
                  placeholder="Buscar por placa, empresa o conductor..."
                  className="min-h-[44px] rounded-xl border border-zinc-300 bg-white px-3 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </div>
            )}

            <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white overflow-hidden">
              {displayedBuses.length === 0 ? (
                <div className="p-6 text-center text-sm text-zinc-500">
                  No se encontraron unidades con el filtro actual.
                </div>
              ) : (
                displayedBuses.map((bus) => {
                  const isActive = bus.id === activeBus.id;
                  const userCanEditThisBus = canEditBus
                    ? canEditBus(bus)
                    : canManageBuses || (effectiveDriverScoped && isActive);
                  return (
                    <div
                      key={bus.id}
                      className={`p-3.5 flex flex-wrap items-center justify-between gap-3 ${
                        isActive ? 'bg-zinc-50' : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="font-mono font-extrabold text-zinc-950">
                            {bus.plate}
                          </span>
                          <span className="text-zinc-400">·</span>
                          <span className="font-bold text-zinc-900 truncate">
                            {bus.clientCompany}
                          </span>
                          {isActive && (
                            <span className="text-xs font-extrabold text-emerald-700">
                              · ACTIVO
                            </span>
                          )}
                        </div>
                        <div className="text-sm text-zinc-600 truncate">
                          Conductor: <strong className="text-zinc-900">{bus.driverName}</strong> ·{' '}
                          {bus.route} · Turno {bus.shift}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {!isActive && !effectiveDriverScoped && (
                          <button
                            type="button"
                            onClick={() => onSelectBus(bus.id)}
                            className="min-h-[44px] rounded-xl bg-zinc-900 px-3.5 py-2 text-sm font-bold text-white hover:bg-zinc-800"
                          >
                            Usar Bus
                          </button>
                        )}
                        {userCanEditThisBus && (
                          <button
                            type="button"
                            onClick={() => onOpenEditBus(bus)}
                            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-sm font-bold text-zinc-800 hover:bg-zinc-100"
                          >
                            <Edit3 className="h-4 w-4" />
                            <span>Editar</span>
                          </button>
                        )}
                        {isCreatorOrOwner && !effectiveDriverScoped && buses.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onDeleteBus(bus)}
                            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-red-700 hover:bg-red-100"
                            title="Quitar bus de la flota"
                          >
                            <Trash2 className="h-4 w-4" />
                            <span>Quitar</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Control de Conductores y Accesos (Solo Creador o Empresa) */}
          {(isCreator || isEmpresaOwner) && (
            <AccessControlSection
              grants={accessGrants}
              driverInvites={driverInvites}
              buses={buses}
              adminEmail={adminEmail}
              isCreator={isCreator}
              activeCompany={activeCompany}
              sharedAppUrl={appOriginUrl}
              customPublicUrl={platformSettings.publicAppUrl}
              ownerDesignation={ownerDesignation}
              onSaveOwnerDesignation={onSaveOwnerDesignation}
              onClearOwnerDesignation={onClearOwnerDesignation}
              onSaveGrant={onSaveGrant}
              onDeleteGrant={onDeleteGrant}
              onCreateDriverInvite={onCreateDriverInvite}
              onDeleteDriverInvite={onDeleteDriverInvite}
            />
          )}

          {/* Sesión Activa */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-5 w-5 text-emerald-600 shrink-0" />
              <div>
                <h3 className="text-base font-extrabold text-zinc-950">Sesión en la Nube</h3>
                <p className="text-sm text-zinc-600">
                  Tu cuenta guarda y sincroniza los registros automáticamente.
                </p>
              </div>
            </div>

            {!user ? (
              <button
                type="button"
                onClick={handleSignIn}
                disabled={loggingIn}
                className="min-h-[48px] inline-flex items-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 py-2 text-sm font-bold text-zinc-800 hover:bg-zinc-50"
              >
                <span>{loggingIn ? 'Conectando...' : 'Iniciar Sesión con Google'}</span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-zinc-950 truncate">
                    {user.displayName || user.email}
                  </div>
                  <div className="font-mono text-xs text-zinc-600 truncate">
                    {user.email} · {isCreator ? 'Creador' : isEmpresaOwner ? 'Empresa' : 'Conductor'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onGoogleSignOut}
                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-sm font-bold text-zinc-800 hover:bg-zinc-100"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Cerrar Sesión</span>
                </button>
              </div>
            )}
            {authError && <p className="text-sm font-semibold text-red-600">{authError}</p>}

            {myGrant && !isCreator && !isEmpresaOwner && (
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-700">
                <Lock className="inline h-4 w-4 mr-1.5 text-zinc-500" />
                Unidad vinculada:{' '}
                <strong className="font-mono text-zinc-950">{activeBus.plate}</strong>
              </div>
            )}
          </div>

          {/* Acordeón Más Opciones: Claves PIN y Modo de Escáner */}
          <div className="rounded-2xl border border-zinc-200 bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => setShowMoreFlotaSecurity((v) => !v)}
              className="min-h-[48px] w-full px-4 sm:px-5 py-3 flex items-center justify-between text-left hover:bg-zinc-50"
            >
              <div>
                <div className="text-sm font-extrabold text-zinc-950">
                  Más opciones (Escáner Bluetooth y Claves PIN)
                </div>
                <div className="text-xs text-zinc-600">
                  Modo actual:{' '}
                  {scannerMode === 'bluetooth'
                    ? 'Escáner Bluetooth 2D'
                    : scannerMode === 'camera'
                    ? 'Solo Cámara'
                    : 'Automático (Cámara + Bluetooth)'}
                </div>
              </div>
              {showMoreFlotaSecurity ? (
                <ChevronUp className="h-5 w-5 text-zinc-600" />
              ) : (
                <ChevronDown className="h-5 w-5 text-zinc-600" />
              )}
            </button>

            {showMoreFlotaSecurity && (
              <div className="p-4 sm:p-5 pt-2 border-t border-zinc-200 space-y-4">
                {/* Método de Escaneo */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-amber-400 shrink-0">
                        <ScanBarcode className="h-4 w-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-extrabold text-zinc-950">
                          Método de Escaneo en este Equipo
                        </h3>
                        <p className="text-xs text-zinc-600">
                          Elige Cámara, Escáner Bluetooth 2D o ambos.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowBluetoothGuide((v) => !v)}
                      className="min-h-[40px] rounded-xl border border-zinc-300 bg-zinc-50 px-3 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                    >
                      {showBluetoothGuide ? 'Ocultar guía' : 'Cómo conectar escáner'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(
                      [
                        {
                          id: 'auto',
                          label: 'Automático',
                          desc: 'Cámara + Bluetooth activos',
                          Icon: ScanBarcode,
                        },
                        {
                          id: 'camera',
                          label: 'Solo Cámara',
                          desc: 'Lectura PDF417 con cámara',
                          Icon: Camera,
                        },
                        {
                          id: 'bluetooth',
                          label: 'Escáner Bluetooth',
                          desc: 'Lector físico 2D',
                          Icon: Bluetooth,
                        },
                      ] as const
                    ).map(({id, label, desc, Icon}) => {
                      const active = scannerMode === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => handleChangeScannerMode(id)}
                          className={`min-h-[56px] rounded-xl border p-3 text-left transition-colors ${
                            active
                              ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                              : 'border-zinc-200 bg-zinc-50 text-zinc-800 hover:bg-zinc-100'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-sm font-extrabold">
                            <span className="inline-flex items-center gap-1.5">
                              <Icon className="h-4 w-4 shrink-0" />
                              <span>{label}</span>
                            </span>
                            {active && (
                              <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] uppercase text-white">
                                Activo
                              </span>
                            )}
                          </div>
                          <div className="text-xs opacity-80 mt-0.5">{desc}</div>
                        </button>
                      );
                    })}
                  </div>

                  {showBluetoothGuide && (
                    <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-sm text-zinc-700 space-y-1">
                      <div className="font-extrabold text-zinc-950">
                        Cómo usar lector 2D Bluetooth:
                      </div>
                      <p>1. Emparéjalo desde el Bluetooth de tu celular en modo teclado (HID).</p>
                      <p>2. Asegúrate de que envíe Enter automático al terminar de leer el DNI.</p>
                      <p>3. En Registro verás &ldquo;Escáner listo&rdquo; y podrás disparar directo.</p>
                    </div>
                  )}
                </div>

                {/* Claves PIN y Vista Previa de Rol */}
                {isCreatorOrOwner && (
                  <div className="pt-4 border-t border-zinc-200 space-y-3">
                    <div className="flex items-center gap-2.5">
                      <KeyRound className="h-5 w-5 text-zinc-900 shrink-0" />
                      <div>
                        <h3 className="text-sm font-extrabold text-zinc-950">
                          {isCreator ? 'Modo de Vista y Claves PIN' : 'Claves PIN de Flota'}
                        </h3>
                        <p className="text-xs text-zinc-600">
                          {adminPinConfigured === false
                            ? 'Sin PIN maestro en entorno. Define uno abajo o usa variables de servidor.'
                            : `Maestra: ${adminPinConfigured ? 'Activa' : 'Verificando...'} · Conductores: ${
                                choferPinConfigured ? 'Activa' : 'Sin clave general'
                              }`}
                        </p>
                      </div>
                    </div>

                    {canSwitchRole && (
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            {id: 'chofer', label: 'Conductor', sub: '1 bus'},
                            {id: 'supervisor', label: 'Supervisor', sub: 'Operativo'},
                            {id: 'duena', label: 'Creador', sub: 'Total'},
                          ] as const
                        ).map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => handleSelectRoleClick(r.id)}
                            className={`min-h-[48px] rounded-xl border px-2 py-1.5 text-center transition-colors ${
                              role === r.id
                                ? 'border-zinc-900 bg-zinc-900 text-white'
                                : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100'
                            }`}
                          >
                            <div className="text-sm font-bold leading-tight">{r.label}</div>
                            <div className="text-xs opacity-80">{r.sub}</div>
                          </button>
                        ))}
                      </div>
                    )}

                    {pendingRoleTarget && (
                      <form
                        onSubmit={handleVerifyRoleUnlock}
                        className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2"
                      >
                        <p className="text-sm font-bold text-amber-950">
                          Ingresa Clave Maestra para activar vista {pendingRoleTarget}:
                        </p>
                        <div className="flex gap-2">
                          <input
                            type="password"
                            value={roleUnlockPin}
                            onChange={(e) => setRoleUnlockPin(e.target.value)}
                            placeholder="Clave maestra"
                            className="min-h-[44px] flex-1 rounded-xl border border-amber-300 bg-white px-3 font-mono text-sm"
                          />
                          <button
                            type="submit"
                            disabled={verifyingRolePin || !roleUnlockPin.trim()}
                            className="min-h-[44px] rounded-xl bg-zinc-900 px-4 text-sm font-bold text-white"
                          >
                            {verifyingRolePin ? '...' : 'Activar'}
                          </button>
                        </div>
                        {roleUnlockErr && (
                          <p className="text-xs font-semibold text-red-600">{roleUnlockErr}</p>
                        )}
                      </form>
                    )}

                    <form onSubmit={handleUpdatePin} className="space-y-2.5 pt-1">
                      <select
                        value={pinTarget}
                        onChange={(e) => {
                          setPinTarget(e.target.value as 'admin' | 'chofer' | 'bus');
                          setPinMsg(null);
                        }}
                        className="w-full min-h-[44px] rounded-xl border border-zinc-300 bg-white px-3 text-sm font-bold text-zinc-900"
                      >
                        <option value="admin">Clave Maestra (Administración)</option>
                        <option value="chofer">Clave General de Conductores</option>
                        <option value="bus">Clave Exclusiva para un Bus</option>
                      </select>

                      {pinTarget === 'bus' && (
                        <select
                          value={targetBusId}
                          onChange={(e) => setTargetBusId(e.target.value)}
                          className="w-full min-h-[44px] rounded-xl border border-zinc-300 bg-zinc-50 px-3 text-sm font-semibold text-zinc-900"
                        >
                          {buses.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.plate} · {b.clientCompany}{' '}
                              {configuredBusPinIds.includes(b.id) ? '(Propia)' : '(General)'}
                            </option>
                          ))}
                        </select>
                      )}

                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="password"
                          placeholder="Clave actual"
                          value={currentPin}
                          onChange={(e) => setCurrentPin(e.target.value)}
                          className="min-h-[44px] rounded-xl border border-zinc-300 px-3 font-mono text-sm"
                        />
                        <input
                          type="password"
                          placeholder={pinTarget === 'bus' ? 'Nueva (o vacío)' : 'Nueva (mín. 4)'}
                          value={newPin}
                          onChange={(e) => setNewPin(e.target.value)}
                          className="min-h-[44px] rounded-xl border border-zinc-300 px-3 font-mono text-sm"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={!currentPin || (pinTarget !== 'bus' && newPin.length < 4)}
                        className="min-h-[48px] w-full rounded-xl bg-zinc-900 px-4 text-sm font-bold text-white hover:bg-zinc-800 disabled:opacity-50"
                      >
                        Guardar Clave PIN
                      </button>
                      {pinMsg && (
                        <p
                          className={`text-sm font-semibold ${
                            pinMsg.ok ? 'text-emerald-700' : 'text-red-600'
                          }`}
                        >
                          {pinMsg.text}
                        </p>
                      )}
                    </form>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================
          SECCIÓN 2: PAQUETES Y TARIFAS POR BUS
         ============================================================ */}
      {section === 'paquetes' && !isCompanyAssignedDriver && (
        <div className="space-y-4">
          {isCreator ? (
            <ConfigPricingCatalogSection
              adminEmail={adminEmail}
              isOnline={isOnline}
              activeCatalog={activeCatalog}
              platformSettings={platformSettings}
              companies={companies}
              directDriverLicenses={directDriverLicenses}
              buses={buses}
              onDispatchAutomation={onDispatchAutomation}
              onRequestConfirm={onRequestConfirm}
              onNotify={onNotify}
            />
          ) : (
            /* Vista Empresa */
            <div className="space-y-4">
              {(() => {
                const endsAtMs =
                  quotaStatus?.effectiveEndsAtMs ?? licenseStatus?.effectiveEndsAtMs ?? 0;
                const endsDateLabel =
                  endsAtMs > 0
                    ? new Date(endsAtMs).toLocaleDateString('es-PE', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })
                    : 'Por confirmar';
                const daysLeft = quotaStatus?.daysRemaining ?? licenseStatus?.daysRemaining ?? 0;
                const alertThreshold = Math.max(1, Number(platformSettings.alertDaysBefore ?? 3));
                const recentlyActivated = Boolean(
                  activeCompany?.lastActivatedAtMs &&
                    Date.now() - activeCompany.lastActivatedAtMs <= 72 * 60 * 60 * 1000
                );
                const allowedBusesCount =
                  quotaStatus?.allowedBuses ?? myBillingSummary.includedBuses;
                const allowedUsersCount = quotaStatus?.allowedUsers ?? allowedBusesCount + 1;
                const activeBusesCount = quotaStatus?.activeBuses ?? buses.length;
                const activeUsersCount = quotaStatus?.activeUsers ?? 1 + buses.length;
                const extraBusFee =
                  activeCompany?.extraBusFeePen ??
                  platformSettings.extraBusFeePen ??
                  myBillingSummary.extraBusFeePen ??
                  5;

                const empresaPkgs = activeCatalog.filter((p) => p.active && p.target === 'empresa');
                const currentEmpresaPkg =
                  empresaPkgs.find(
                    (p) => p.id === (activeCompany?.packageId || quotaStatus?.packageId)
                  ) ||
                  empresaPkgs[0] ||
                  null;
                const smallerPackages = currentEmpresaPkg
                  ? empresaPkgs.filter((p) => p.includedBuses < currentEmpresaPkg.includedBuses)
                  : [];

                return (
                  <>
                    {recentlyActivated && licenseStatus?.active && (
                      <div className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 flex items-center gap-3 text-sm text-emerald-950">
                        <Sparkles className="h-5 w-5 text-emerald-700 shrink-0" />
                        <div>
                          <div className="font-extrabold">
                            ¡Tu plan fue activado! (
                            {activeCompany?.lastActivatedPlanName || myBillingSummary.packageName})
                          </div>
                          <div className="text-xs text-emerald-800">
                            Tienes {allowedBusesCount} bus(es) y {allowedUsersCount} usuario(s)
                            habilitados hasta el {endsDateLabel}.
                          </div>
                        </div>
                      </div>
                    )}

                    {quotaStatus?.exceedsPostTrialLimit && (
                      <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm text-amber-950">
                        <div className="flex items-start gap-2.5">
                          <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
                          <div>
                            <div className="font-extrabold">
                              Tu flota registrada supera el cupo de tu plan actual
                            </div>
                            <div className="text-xs">
                              Tus buses siguen guardados. Amplía tu plan para registrar nuevas
                              unidades.
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setPaymentModalOpType('buses_extra');
                            setSelectedPlanForModal(currentEmpresaPkg);
                            setSelectedExtraForModal(
                              Math.max(1, activeBusesCount - (currentEmpresaPkg?.includedBuses || 3))
                            );
                            setPaymentModalOpen(true);
                          }}
                          className="min-h-[44px] rounded-xl bg-amber-500 px-3.5 text-sm font-extrabold text-zinc-950 hover:bg-amber-400"
                        >
                          Agregar más unidades
                        </button>
                      </div>
                    )}

                    {licenseStatus &&
                      (!licenseStatus.active || licenseStatus.daysRemaining <= alertThreshold) && (
                        <div
                          className={`rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm ${
                            !licenseStatus.active
                              ? 'border-red-300 bg-red-50 text-red-950'
                              : 'border-amber-300 bg-amber-50 text-amber-950'
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
                            <div>
                              <div className="font-extrabold">
                                {!licenseStatus.active
                                  ? 'Tu periodo de prueba o plan venció'
                                  : `Tu ${licenseStatus.inTrial ? 'prueba gratis' : 'plan'} vence en ${daysLeft} día(s)`}
                              </div>
                              <div className="text-xs">
                                Elige un plan o reporta tu pago para mantener tu cuenta activa.
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                    {/* Resumen Plan Actual + 1 CTA Principal */}
                    <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                            Tu Plan Actual
                          </div>
                          <h2 className="text-lg font-extrabold text-zinc-950">
                            {quotaStatus?.packageName || myBillingSummary.packageName}
                          </h2>
                          <p className="text-sm text-zinc-600 mt-0.5">
                            <strong>
                              {allowedBusesCount} buses + 1 dueño = {allowedUsersCount} usuarios
                            </strong>{' '}
                            · Bus extra: +S/ {extraBusFee.toFixed(2)}/mes.
                          </p>
                        </div>
                        <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-right shrink-0">
                          <div className="text-xs font-bold uppercase text-zinc-500">
                            Vence ({daysLeft}d)
                          </div>
                          <div className="font-mono text-base font-extrabold tabular-nums text-zinc-950">
                            {endsDateLabel}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-sm">
                        <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5">
                          <div className="text-xs font-bold uppercase text-zinc-500">
                            Usuarios Incl.
                          </div>
                          <div className="mt-0.5 font-mono text-base font-extrabold tabular-nums text-zinc-950">
                            {allowedUsersCount}
                          </div>
                        </div>
                        <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5">
                          <div className="text-xs font-bold uppercase text-zinc-500">
                            En Uso
                          </div>
                          <div className="mt-0.5 font-mono text-base font-extrabold tabular-nums text-zinc-950">
                            {activeUsersCount} de {allowedUsersCount}
                          </div>
                        </div>
                        <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5">
                          <div className="text-xs font-bold uppercase text-zinc-500">Buses</div>
                          <div className="mt-0.5 font-mono text-base font-extrabold tabular-nums text-zinc-950">
                            {activeBusesCount} de {allowedBusesCount}
                          </div>
                        </div>
                        <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5">
                          <div className="text-xs font-bold uppercase text-zinc-500">Estado</div>
                          <div
                            className={`mt-0.5 font-mono text-base font-extrabold tabular-nums ${
                              licenseStatus?.active ? 'text-emerald-700' : 'text-red-600'
                            }`}
                          >
                            {!licenseStatus?.active
                              ? 'VENCIDO'
                              : quotaStatus?.inTrial
                              ? `PRUEBA (${daysLeft}d)`
                              : `ACTIVO (${daysLeft}d)`}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setPaymentModalOpType('renovacion');
                            setSelectedPlanForModal(currentEmpresaPkg);
                            setSelectedExtraForModal(
                              Math.max(0, activeCompany?.extraBusesPurchased ?? 0)
                            );
                            setPaymentModalOpen(true);
                          }}
                          className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-extrabold text-white hover:bg-emerald-700 shadow-xs"
                        >
                          <CreditCard className="h-4 w-4" />
                          <span>Ya pagué / Reportar pago</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setPaymentModalOpType('buses_extra');
                            setSelectedPlanForModal(currentEmpresaPkg);
                            setSelectedExtraForModal(1);
                            setPaymentModalOpen(true);
                          }}
                          className="min-h-[48px] inline-flex items-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-sm font-extrabold text-zinc-900 hover:bg-zinc-100"
                        >
                          <Plus className="h-4 w-4 text-emerald-700" />
                          <span>Agregar buses (+S/ {extraBusFee.toFixed(2)})</span>
                        </button>
                      </div>
                    </div>

                    {/* Modal confirmación para bajar de plan o reducir buses */}
                    {downgradeTargetPkg && activeCompany && (
                      <div className="rounded-2xl border-2 border-zinc-300 bg-zinc-50 p-4 space-y-3">
                        <div>
                          <h4 className="text-sm font-extrabold text-zinc-950">
                            Programar cambio a plan menor para tu próxima renovación
                          </h4>
                          <p className="text-sm text-zinc-600 mt-0.5">
                            Conservas todos tus buses y registros actuales.
                          </p>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm">
                          <label className="block">
                            <span className="font-bold text-zinc-700">Plan destino</span>
                            <select
                              value={downgradeTargetPkg.id}
                              onChange={(e) => {
                                const found = smallerPackages.find((p) => p.id === e.target.value);
                                if (found) setDowngradeTargetPkg(found);
                              }}
                              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-bold text-zinc-900"
                            >
                              {smallerPackages.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name} ({p.includedBuses} buses · S/ {p.pricePen.toFixed(2)})
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="block">
                            <span className="font-bold text-zinc-700">Reducir buses extra</span>
                            <input
                              type="number"
                              min="0"
                              max={Math.max(0, activeCompany.extraBusesPurchased ?? 0)}
                              value={downgradeReductionCount}
                              onChange={(e) => setDowngradeReductionCount(e.target.value)}
                              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono font-bold text-zinc-900"
                            />
                          </label>
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setDowngradeTargetPkg(null)}
                            className="min-h-[44px] rounded-xl border border-zinc-300 bg-white px-4 text-sm font-bold text-zinc-800"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            disabled={savingDowngrade || !isOnline}
                            onClick={async () => {
                              setSavingDowngrade(true);
                              try {
                                await schedulePlanDowngradeOrBusReduction({
                                  company: activeCompany,
                                  targetPackageId: downgradeTargetPkg.id,
                                  targetPackageName: downgradeTargetPkg.name,
                                  busReductionCount: Math.max(
                                    0,
                                    Math.round(Number(downgradeReductionCount) || 0)
                                  ),
                                });
                                onNotify?.(
                                  `Cambio a ${downgradeTargetPkg.name} programado para tu próxima renovación.`,
                                  'ok'
                                );
                                setDowngradeTargetPkg(null);
                              } catch (err) {
                                onNotify?.(
                                  err instanceof Error
                                    ? err.message
                                    : 'No se pudo programar el cambio.',
                                  'err'
                                );
                              } finally {
                                setSavingDowngrade(false);
                              }
                            }}
                            className="min-h-[44px] rounded-xl bg-zinc-900 px-4 text-sm font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50"
                          >
                            {savingDowngrade ? 'Guardando...' : 'Confirmar cambio'}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Tarifario SaaS de Empresas */}
                    <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-4">
                      <div>
                        <h3 className="text-base font-extrabold text-zinc-950">
                          Planes y Tarifas para Empresas
                        </h3>
                        <p className="text-sm text-zinc-600 mt-0.5">
                          Elige o renueva tu plan. Todos incluyen 1 cuenta extra para el dueño.
                        </p>
                      </div>

                      <PricingCardsSection
                        target="empresa"
                        packages={activeCatalog}
                        currentPackageId={activeCompany?.packageId}
                        currentExtraBuses={activeCompany?.extraBusesPurchased ?? 0}
                        defaultExtraBusFeePen={extraBusFee}
                        billingCycle={selectedCycleForModal}
                        onBillingCycleChange={setSelectedCycleForModal}
                        platformSettings={platformSettings}
                        desiredTotalBuses={activeBusesCount}
                        onSelectPlan={(pkg, extraBuses, _totalPen, cycle) => {
                          if (cycle) setSelectedCycleForModal(cycle);
                          if (
                            currentEmpresaPkg &&
                            pkg.includedBuses < currentEmpresaPkg.includedBuses &&
                            activeCompany
                          ) {
                            setDowngradeTargetPkg(pkg);
                            setDowngradeReductionCount('0');
                            return;
                          }
                          setPaymentModalOpType(
                            currentEmpresaPkg && pkg.id !== currentEmpresaPkg.id
                              ? 'mejora_plan'
                              : 'renovacion'
                          );
                          setSelectedPlanForModal(pkg);
                          setSelectedExtraForModal(extraBuses);
                          setPaymentModalOpen(true);
                        }}
                      />
                    </div>

                    {/* Más opciones: Cambio menor, Historial y Soporte */}
                    <div className="rounded-2xl border border-zinc-200 bg-white overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setShowMoreEmpresaBilling((v) => !v)}
                        className="min-h-[48px] w-full px-4 sm:px-5 py-3 flex items-center justify-between text-left hover:bg-zinc-50"
                      >
                        <div>
                          <div className="text-sm font-extrabold text-zinc-950">
                            Más opciones (Mis pagos reportados, plan menor y soporte)
                          </div>
                          <div className="text-xs text-zinc-600">
                            {myPayments.length} pago(s) registrado(s) · Contacto directo
                          </div>
                        </div>
                        {showMoreEmpresaBilling ? (
                          <ChevronUp className="h-5 w-5 text-zinc-600" />
                        ) : (
                          <ChevronDown className="h-5 w-5 text-zinc-600" />
                        )}
                      </button>

                      {showMoreEmpresaBilling && (
                        <div className="p-4 sm:p-5 pt-2 border-t border-zinc-200 space-y-4">
                          {smallerPackages.length > 0 && activeCompany && (
                            <button
                              type="button"
                              onClick={() => {
                                setDowngradeTargetPkg(smallerPackages[0]);
                                setDowngradeReductionCount('0');
                              }}
                              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-zinc-300 bg-zinc-50 px-4 py-2 text-sm font-bold text-zinc-800 hover:bg-zinc-100"
                            >
                              <span>Programar cambio a plan menor</span>
                            </button>
                          )}

                          <div className="space-y-2">
                            <h3 className="text-sm font-extrabold text-zinc-950">
                              Mis Pagos Reportados ({myPayments.length})
                            </h3>
                            <PaymentHistoryList payments={myPayments} />
                          </div>

                          <ProviderContactCard
                            platformSettings={platformSettings}
                            userEmail={user?.email}
                            companyName={`${activeCompany?.companyName || activeBus.clientCompany} (${myBillingSummary.packageName})`}
                            context={
                              licenseStatus && !licenseStatus.active
                                ? 'expired'
                                : licenseStatus && licenseStatus.daysRemaining <= alertThreshold
                                ? 'expiring'
                                : 'upgrade'
                            }
                            daysRemaining={licenseStatus?.daysRemaining}
                            onRequestPlanRenewal={onRequestPlanRenewal}
                            renewalRequestedAtMs={myDriverLicense?.renewalRequestedAtMs}
                            requestingRenewal={requestingRenewal}
                          />
                        </div>
                      )}
                    </div>

                    {user && (
                      <PaymentReportModal
                        open={paymentModalOpen}
                        user={user}
                        usuarioNombre={
                          activeCompany?.companyName ||
                          activeCompany?.ownerName ||
                          user.displayName ||
                          user.email ||
                          'Empresa'
                        }
                        empresaId={activeCompany?.id}
                        tipo="empresa"
                        packages={activeCatalog}
                        initialPackage={selectedPlanForModal}
                        currentPackage={currentEmpresaPkg}
                        initialExtraBuses={selectedExtraForModal}
                        initialOperationType={paymentModalOpType}
                        initialCycle={selectedCycleForModal}
                        effectiveEndsAtMs={endsAtMs}
                        inTrial={Boolean(quotaStatus?.inTrial)}
                        activeBusesCount={activeBusesCount}
                        currentExtraBuses={activeCompany?.extraBusesPurchased ?? 0}
                        platformSettings={platformSettings}
                        onClose={() => setPaymentModalOpen(false)}
                        onSubmitted={() => setPaymentModalOpen(false)}
                        onNotify={(text, tone) => onNotify?.(text, tone)}
                      />
                    )}
                  </>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* ============================================================
          SECCIÓN 3: SISTEMA, PWA Y NUBE
         ============================================================ */}
      {section === 'sistema' && (
        <div className="space-y-4">
          {isCreator && (
            <ConfigAutomationSection
              user={user}
              adminEmail={adminEmail}
              isOnline={isOnline}
              cachedDniCount={cachedDniCount}
              apisperuConfigured={apisperuConfigured}
              platformSettings={platformSettings}
              makeStatus={makeStatus}
              onOpenMakeTab={onOpenMakeTab}
              onSaveMakeConfig={onSaveMakeConfig}
              onDispatchAutomation={onDispatchAutomation}
              onNotify={onNotify}
            />
          )}

          {/* Sincronización en la Nube, App Instalable y Enlaces */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <KronosLogoMark className="h-12 w-12 rounded-xl border border-zinc-200" />
                <div>
                  <h2 className="text-base font-extrabold text-zinc-950">
                    Sincronización y App en Celular
                  </h2>
                  <p className="text-sm text-zinc-700">
                    {isNativeApp
                      ? `App Android instalada · Versión ${CURRENT_APP_VERSION}`
                      : isStandalone
                      ? `App KRONOS instalada (ícono único) · Versión ${CURRENT_APP_VERSION}`
                      : isIOS
                      ? 'En iPhone: Safari → Compartir → Agregar a inicio.'
                      : 'Funciona sin señal de internet y sube los datos al volver.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={checkingAppUpdate || !isOnline}
                  onClick={async () => {
                    setCheckingAppUpdate(true);
                    setUpdateFeedback(null);
                    try {
                      const hasUpdate = await checkForAppUpdate({forceReloadIfNew: false});
                      if (hasUpdate) {
                        setUpdateFeedback('Nueva versión encontrada. Aplicando actualización...');
                        await applyPendingPwaUpdate(undefined, {manual: true});
                      } else {
                        setUpdateFeedback(`Ya tienes la última versión (v${CURRENT_APP_VERSION}).`);
                      }
                    } catch {
                      setUpdateFeedback('No se pudo verificar actualizaciones. Reintenta con señal.');
                    } finally {
                      setCheckingAppUpdate(false);
                    }
                  }}
                  className="min-h-[48px] inline-flex items-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 py-2 text-sm font-bold text-zinc-900 hover:bg-zinc-100 disabled:opacity-50"
                >
                  <RefreshCw className={`h-4 w-4 ${checkingAppUpdate ? 'animate-spin' : ''}`} />
                  <span>{checkingAppUpdate ? 'Buscando...' : 'Buscar actualización'}</span>
                </button>
                <button
                  type="button"
                  disabled={transferringData}
                  onClick={async () => {
                    setTransferringData(true);
                    try {
                      await onActivateOnlineTransfer();
                    } finally {
                      setTransferringData(false);
                    }
                  }}
                  className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-2 text-sm font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  <CloudUpload className="h-4 w-4" />
                  <span>
                    {transferringData ? 'Sincronizando...' : `Sincronizar (${pendingSyncCount})`}
                  </span>
                </button>
              </div>
            </div>

            {updateFeedback && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-semibold text-emerald-950">
                {updateFeedback}
              </div>
            )}

            {!isStandalone && !isNativeApp && (
              <PWAInstallButton
                variant="card"
                alwaysShowInBrowser
                sharedAppUrl={appOriginUrl}
                customPublicUrl={platformSettings.publicAppUrl || detectedCustomUrl}
              />
            )}

            {/* Estado de Transferencia */}
            <div className="grid grid-cols-3 gap-2 text-center text-sm">
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 py-2.5 px-2">
                <div className="text-xs text-zinc-500">Pendientes</div>
                <div
                  className={`font-mono text-base font-extrabold tabular-nums ${
                    pendingSyncCount > 0 ? 'text-amber-700' : 'text-emerald-700'
                  }`}
                >
                  {pendingSyncCount}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 py-2.5 px-2">
                <div className="text-xs text-zinc-500">Registros</div>
                <div className="font-mono text-base font-extrabold tabular-nums text-zinc-950">
                  {totalRecordsCount}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 py-2.5 px-2">
                <div className="text-xs text-zinc-500">DNIs Offline</div>
                <div className="font-mono text-base font-extrabold tabular-nums text-zinc-950">
                  {cachedDniCount}
                </div>
              </div>
            </div>

            {/* Más opciones: Enlaces compartibles, Modo offline y Respaldo JSON */}
            <div className="rounded-xl border border-zinc-200 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowMoreSistemaBackup((v) => !v)}
                className="min-h-[48px] w-full px-3.5 py-2.5 bg-zinc-50 flex items-center justify-between text-left hover:bg-zinc-100"
              >
                <span className="text-sm font-bold text-zinc-800">
                  Más opciones (Enlaces PWA, modo solo offline y respaldo .json)
                </span>
                {showMoreSistemaBackup ? (
                  <ChevronUp className="h-4 w-4 text-zinc-600" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-zinc-600" />
                )}
              </button>

              {showMoreSistemaBackup && (
                <div className="p-3.5 space-y-3 border-t border-zinc-200 bg-white">
                  {(isCreator || isEmpresaOwner) && (
                    <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 space-y-2.5 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-zinc-800">Enlace Conductores:</span>
                        <div className="flex flex-wrap items-center gap-2">
                          <code className="break-all rounded bg-white border border-zinc-200 px-2 py-1 font-mono text-xs text-zinc-900">
                            {choferShareUrl}
                          </code>
                          <button
                            type="button"
                            onClick={handleCopyAppUrl}
                            className="min-h-[40px] inline-flex items-center gap-1 rounded-xl border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800"
                          >
                            {copiedAppUrl ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            <span>{copiedAppUrl ? 'Copiado' : 'Copiar'}</span>
                          </button>
                          <a
                            href={`https://wa.me/?text=${encodeURIComponent(
                              `Instala KRONOS Conductores:\n${choferShareUrl}`
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[40px] inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            <span>WhatsApp</span>
                          </a>
                        </div>
                      </div>

                      {isCreator && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-200">
                          <span className="font-bold text-zinc-800">Enlace Empresas:</span>
                          <div className="flex flex-wrap items-center gap-2">
                            <code className="break-all rounded bg-white border border-zinc-200 px-2 py-1 font-mono text-xs text-zinc-900">
                              {empresaShareUrl}
                            </code>
                            <button
                              type="button"
                              onClick={handleCopyEmpresaUrl}
                              className="min-h-[40px] inline-flex items-center gap-1 rounded-xl border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800"
                            >
                              {copiedEmpresaUrl ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                              <span>{copiedEmpresaUrl ? 'Copiado' : 'Copiar'}</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {isCreator && onPrivatePreview && (
                        <p className="text-sm text-amber-900 pt-1">
                          Configura arriba tu Dominio Público para compartir la app sin restricciones.
                        </p>
                      )}

                      {isCreator && (
                        <div className="pt-2.5 border-t border-zinc-200 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-zinc-900">
                              Play Store (TWA) y Paquete Android:
                            </span>
                            <span
                              className={`rounded-lg px-2.5 py-1 text-xs font-extrabold ${
                                twaConfigured
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : 'bg-amber-100 text-amber-950'
                              }`}
                            >
                              {twaConfigured
                                ? 'Huella SHA-256 lista'
                                : 'Falta ANDROID_TWA_SHA256_FINGERPRINTS'}
                            </span>
                          </div>
                          <div className="text-xs text-zinc-700">
                            Paquete: <code className="font-mono font-bold">{twaPackage}</code> · Verificación:{' '}
                            <code className="font-mono">/.well-known/assetlinks.json</code>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSheetConfig({
                            ...sheetConfig,
                            autoSyncOnScan: !sheetConfig.autoSyncOnScan,
                          })
                        }
                        className={`min-h-[44px] rounded-xl border px-3.5 py-2 text-sm font-bold ${
                          sheetConfig.autoSyncOnScan
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                            : 'border-amber-300 bg-amber-50 text-amber-950'
                        }`}
                      >
                        {sheetConfig.autoSyncOnScan ? 'Sync Auto: ACTIVADO' : 'Solo Offline'}
                      </button>
                      <a
                        href={appOriginUrl || '/'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-sm font-bold text-zinc-800 hover:bg-zinc-100"
                      >
                        <Smartphone className="h-4 w-4 text-emerald-600" />
                        <span>Abrir PWA</span>
                      </a>
                    </div>

                    {(isCreator || isEmpresaOwner) && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={onExportOfflineBackup}
                          className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-sm font-bold text-zinc-800 hover:bg-zinc-100"
                        >
                          <HardDriveDownload className="h-4 w-4" />
                          <span>Respaldo .json</span>
                        </button>
                        <input
                          ref={backupInputRef}
                          type="file"
                          accept=".json,.kronos.json"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) await onImportOfflineBackup(f);
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => backupInputRef.current?.click()}
                          className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-sm font-bold text-zinc-800 hover:bg-zinc-100"
                        >
                          <Upload className="h-4 w-4" />
                          <span>Cargar</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
