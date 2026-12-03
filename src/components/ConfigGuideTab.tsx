import React, {useEffect, useMemo, useRef, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Bluetooth,
  Building2,
  Bus,
  Camera,
  Check,
  CheckCircle2,
  CloudUpload,
  Copy,
  CreditCard,
  Download,
  Edit3,
  Globe,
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
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Webhook,
} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';
import {
  DEFAULT_PLATFORM_SETTINGS,
  DEFAULT_PRICING_PACKAGES,
  assignPackageToCompany,
  assignPackageToDriver,
  computePackageBillingSummary,
  deletePricingPackage,
  savePlatformSettings,
  schedulePlanDowngradeOrBusReduction,
  seedDefaultPricingPackages,
  upsertPricingPackage,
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
  PackageTarget,
  PaymentGatewayProvider,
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
  normalizeDomainUrl,
} from '../utils/appUrls';
import {AccessControlSection} from './AccessControlSection';
import {KronosLogoMark} from './KronosLogoMark';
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

const AUTOMATION_EVENTS: Array<{
  event: string;
  title: string;
  description: string;
  sample: Record<string, unknown>;
}> = [
  {
    event: 'bus_added_billing',
    title: 'Alta de Bus y Cobro Extra',
    description:
      'Se dispara cuando una Empresa implementa un bus adicional y recalcula su total mensual.',
    sample: {
      companyId: 'emp_cliente',
      companyName: 'Transportes Demo',
      plate: 'ABC-123',
      includedBuses: 2,
      activeBuses: 3,
      extraBuses: 1,
      extraBusFeePen: 5,
      totalMonthlyPen: 35,
    },
  },
  {
    event: 'package_assigned',
    title: 'Asignación de Paquete',
    description:
      'Se dispara cuando el Creador asigna o cambia el paquete a una Empresa o Conductor directo.',
    sample: {
      targetType: 'empresa',
      targetId: 'emp_cliente',
      packageId: 'pkg_empresa_5',
      packageName: 'Empresa Flota (5 Buses)',
      pricePen: 50,
      includedBuses: 5,
      extraBusFeePen: 5,
    },
  },
  {
    event: 'renewal_requested',
    title: 'Solicitud de Renovación',
    description:
      'Se dispara cuando una Empresa o Conductor solicita renovar o ampliar su paquete.',
    sample: {
      requesterEmail: 'flota@empresa.pe',
      accountType: 'empresa',
      totalMonthlyPen: 35,
    },
  },
  {
    event: 'garita_signed',
    title: 'Conformidad de Garita Sellada',
    description:
      'Se dispara al firmar y sellar la devolución de Garita para envío automático de PDF/Excel.',
    sample: {
      plate: 'ABC-123',
      tripNumber: 1,
      garitaControlTime: '22:04',
    },
  },
];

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
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [copiedAppUrl, setCopiedAppUrl] = useState(false);
  const [copiedEmpresaUrl, setCopiedEmpresaUrl] = useState(false);
  const [detectedSharedUrl, setDetectedSharedUrl] = useState('');
  const [detectedCustomUrl, setDetectedCustomUrl] = useState('');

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

  // Prueba ApisPeru
  const [testDni, setTestDni] = useState('');
  const [testingApi, setTestingApi] = useState(false);
  const [testResult, setTestResult] = useState<{ok: boolean; text: string} | null>(null);

  // Paquetes y tarifas (Creador)
  const activeCatalog = useMemo(
    () => (pricingPackages.length > 0 ? pricingPackages : DEFAULT_PRICING_PACKAGES),
    [pricingPackages]
  );

  const [driverFeeInput, setDriverFeeInput] = useState(
    String(platformSettings.driverMonthlyFeePen ?? 10)
  );
  const [extraBusFeeInput, setExtraBusFeeInput] = useState(
    String(platformSettings.extraBusFeePen ?? 5)
  );
  const [minOpFeeInput, setMinOpFeeInput] = useState(
    String(platformSettings.minOperationFeePen ?? 2)
  );
  const [billingPeriodDaysInput, setBillingPeriodDaysInput] = useState(
    String(platformSettings.billingPeriodDays ?? 30)
  );
  const [trialDaysInput, setTrialDaysInput] = useState(String(platformSettings.trialDays ?? 7));
  const [alertDaysInput, setAlertDaysInput] = useState(
    String(platformSettings.alertDaysBefore ?? 3)
  );
  const [longPeriodsEnabledInput, setLongPeriodsEnabledInput] = useState(
    platformSettings.longPeriodsEnabled !== false
  );
  const [quarterlyDiscountInput, setQuarterlyDiscountInput] = useState(
    String(platformSettings.quarterlyDiscountPct ?? 10)
  );
  const [annualDiscountInput, setAnnualDiscountInput] = useState(
    String(platformSettings.annualDiscountPct ?? 20)
  );
  const [autoBillOnBusAdd, setAutoBillOnBusAdd] = useState(
    platformSettings.autoBillOnBusAdd !== false
  );
  const [autoGatewayEnabledInput, setAutoGatewayEnabledInput] = useState(
    Boolean(platformSettings.automaticGatewayEnabled)
  );
  const [manualPaymentEnabledInput, setManualPaymentEnabledInput] = useState(
    platformSettings.manualPaymentEnabled !== false
  );
  const [autoActivationEnabledInput, setAutoActivationEnabledInput] = useState(
    Boolean(platformSettings.autoActivationEnabled)
  );
  const [gatewayProviderInput, setGatewayProviderInput] = useState<PaymentGatewayProvider>(
    platformSettings.gatewayProvider || 'yape_directo'
  );
  const [savingGlobalRates, setSavingGlobalRates] = useState(false);

  // Formulario Crear / Editar Paquete
  const [editingPkgId, setEditingPkgId] = useState<string | null>(null);
  const [pkgName, setPkgName] = useState('');
  const [pkgTarget, setPkgTarget] = useState<PackageTarget>('empresa');
  const [pkgPricePen, setPkgPricePen] = useState('30');
  const [pkgIncludedBuses, setPkgIncludedBuses] = useState('3');
  const [pkgExtraBusFeePen, setPkgExtraBusFeePen] = useState('5');
  const [pkgBillingDays, setPkgBillingDays] = useState('30');
  const [pkgAutomationCode, setPkgAutomationCode] = useState('');
  const [pkgDescription, setPkgDescription] = useState('');
  const [pkgActive, setPkgActive] = useState(true);
  const [pkgIsPopular, setPkgIsPopular] = useState(false);
  const [savingPkg, setSavingPkg] = useState(false);
  const [seedingPkgs, setSeedingPkgs] = useState(false);

  // Asignación rápida de paquetes a empresas y conductores
  const [companyPkgSelection, setCompanyPkgSelection] = useState<Record<string, string>>({});
  const [driverPkgSelection, setDriverPkgSelection] = useState<Record<string, string>>({});
  const [assigningId, setAssigningId] = useState<string | null>(null);

  // Automatización y Dominio (Creador)
  const [automationWebhookInput, setAutomationWebhookInput] = useState(
    makeStatus?.makeWebhookUrl || platformSettings.automationWebhookUrl || ''
  );
  const [automationSecretInput, setAutomationSecretInput] = useState('');
  const [autoSendBilling, setAutoSendBilling] = useState(makeStatus?.autoSendBilling !== false);
  const [autoSendGarita, setAutoSendGarita] = useState(makeStatus?.autoSendGarita !== false);
  const [autoSendCritical, setAutoSendCritical] = useState(makeStatus?.autoSendCritical !== false);
  const [publicDomainInput, setPublicDomainInput] = useState(platformSettings.publicAppUrl || '');
  const [providerNameInput, setProviderNameInput] = useState(
    platformSettings.providerName || 'Proveedor KRONOS'
  );
  const [providerWhatsappInput, setProviderWhatsappInput] = useState(
    platformSettings.providerWhatsapp || ''
  );
  const [providerEmailInput, setProviderEmailInput] = useState(
    platformSettings.providerEmail || adminEmail
  );
  const [savingAutomation, setSavingAutomation] = useState(false);
  const [testingEvent, setTestingEvent] = useState<string | null>(null);

  useEffect(() => {
    setDriverFeeInput(String(platformSettings.driverMonthlyFeePen ?? 10));
    setExtraBusFeeInput(String(platformSettings.extraBusFeePen ?? 5));
    setMinOpFeeInput(String(platformSettings.minOperationFeePen ?? 2));
    setBillingPeriodDaysInput(String(platformSettings.billingPeriodDays ?? 30));
    setTrialDaysInput(String(platformSettings.trialDays ?? 7));
    setAlertDaysInput(String(platformSettings.alertDaysBefore ?? 3));
    setLongPeriodsEnabledInput(platformSettings.longPeriodsEnabled !== false);
    setQuarterlyDiscountInput(String(platformSettings.quarterlyDiscountPct ?? 10));
    setAnnualDiscountInput(String(platformSettings.annualDiscountPct ?? 20));
    setAutoBillOnBusAdd(platformSettings.autoBillOnBusAdd !== false);
    setAutoGatewayEnabledInput(Boolean(platformSettings.automaticGatewayEnabled));
    setManualPaymentEnabledInput(platformSettings.manualPaymentEnabled !== false);
    setAutoActivationEnabledInput(Boolean(platformSettings.autoActivationEnabled));
    setGatewayProviderInput(platformSettings.gatewayProvider || 'yape_directo');
    setPublicDomainInput(platformSettings.publicAppUrl || '');
    setProviderNameInput(platformSettings.providerName || 'Proveedor KRONOS');
    setProviderWhatsappInput(platformSettings.providerWhatsapp || '');
    setProviderEmailInput(platformSettings.providerEmail || adminEmail);
    if (!makeStatus?.makeWebhookUrl && platformSettings.automationWebhookUrl) {
      setAutomationWebhookInput(platformSettings.automationWebhookUrl);
    }
  }, [platformSettings, adminEmail, makeStatus?.makeWebhookUrl]);

  useEffect(() => {
    if (makeStatus) {
      if (makeStatus.makeWebhookUrl) setAutomationWebhookInput(makeStatus.makeWebhookUrl);
      setAutoSendBilling(makeStatus.autoSendBilling !== false);
      setAutoSendGarita(makeStatus.autoSendGarita !== false);
      setAutoSendCritical(makeStatus.autoSendCritical !== false);
    }
  }, [makeStatus]);

  useEffect(() => {
    fetch(apiUrl('/api/health'))
      .then((r) => r.json())
      .then((d: {apisperuConfigured?: boolean; sharedAppUrl?: string; customPublicUrl?: string}) => {
        setApisPeruConfigured(Boolean(d.apisperuConfigured));
        if (d.sharedAppUrl) setDetectedSharedUrl(d.sharedAppUrl);
        if (d.customPublicUrl) setDetectedCustomUrl(d.customPublicUrl);
      })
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

  // Resumen de facturación para Empresa o Conductor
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

  // Conductores directos (sin empresa propietaria) para asignación de paquete S/ 19.90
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

  const handleTestApisPeru = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = testDni.replace(/\D/g, '').trim();
    if (!/^\d{8}$/.test(cleaned)) {
      setTestResult({ok: false, text: 'Ingresa un DNI válido de 8 dígitos para probar.'});
      return;
    }
    setTestingApi(true);
    setTestResult(null);
    try {
      const idToken = await auth.currentUser?.getIdToken().catch(() => '');
      const headers: Record<string, string> = {};
      if (idToken) headers.Authorization = `Bearer ${idToken}`;
      const res = await fetch(apiUrl(`/api/dni/${cleaned}?refresh=1`), {headers});
      const data = (await res.json()) as {
        found?: boolean;
        error?: string;
        record?: {fullName: string; dni: string};
      };
      if (res.ok && data.found && data.record) {
        setTestResult({
          ok: true,
          text: `ApisPeru OK: ${data.record.fullName} (DNI ${data.record.dni}) guardado en caché.`,
        });
      } else {
        setTestResult({
          ok: false,
          text: data.error || 'No se pudo consultar ApisPeru.',
        });
      }
    } catch {
      setTestResult({ok: false, text: 'Error de red consultando el servidor.'});
    } finally {
      setTestingApi(false);
    }
  };

  const handleSaveGlobalRates = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCreator) return;
    setSavingGlobalRates(true);
    try {
      const nextDriverFee = Math.max(0, Number(driverFeeInput) || 10);
      const nextExtraBusFee = Math.max(0, Number(extraBusFeeInput) || 5);
      const nextMinOpFee = Math.max(0, Number(minOpFeeInput) || 2);
      const nextBillingPeriodDays = Math.max(
        1,
        Math.min(365, Math.round(Number(billingPeriodDaysInput) || 30))
      );
      const nextTrialDays = Math.max(1, Math.min(365, Math.round(Number(trialDaysInput) || 7)));
      const nextAlertDays = Math.max(1, Math.min(29, Math.round(Number(alertDaysInput) || 3)));
      const nextQuarterlyDiscount = Math.max(
        0,
        Math.min(80, Number(quarterlyDiscountInput) || 0)
      );
      const nextAnnualDiscount = Math.max(0, Math.min(80, Number(annualDiscountInput) || 0));

      if (!autoGatewayEnabledInput && !manualPaymentEnabledInput) {
        onNotify?.('Debes mantener al menos un método de pago activo (manual o pasarela).', 'err');
        setSavingGlobalRates(false);
        return;
      }

      await savePlatformSettings(adminEmail, {
        ...platformSettings,
        trialDays: nextTrialDays,
        alertDaysBefore: nextAlertDays,
        driverMonthlyFeePen: nextDriverFee,
        extraBusFeePen: nextExtraBusFee,
        minOperationFeePen: nextMinOpFee,
        billingPeriodDays: nextBillingPeriodDays,
        longPeriodsEnabled: longPeriodsEnabledInput,
        quarterlyDiscountPct: nextQuarterlyDiscount,
        annualDiscountPct: nextAnnualDiscount,
        autoBillOnBusAdd,
        automaticGatewayEnabled: autoGatewayEnabledInput,
        manualPaymentEnabled: manualPaymentEnabledInput,
        autoActivationEnabled: autoActivationEnabledInput,
        gatewayProvider: gatewayProviderInput,
      });
      onNotify?.('Tarifas globales, descuentos y pasarela guardados.', 'ok');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'No se pudieron guardar las tarifas.',
        'err'
      );
    } finally {
      setSavingGlobalRates(false);
    }
  };

  const handleSeedDefaultPackages = async () => {
    if (!isCreator) return;
    setSeedingPkgs(true);
    try {
      await seedDefaultPricingPackages(adminEmail);
      onNotify?.(
        'Paquetes base cargados: Conductor S/ 10 · Planes Empresa S/ 30 a S/ 180 (+S/ 5 adicional).',
        'ok'
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'No se pudieron cargar los paquetes base.',
        'err'
      );
    } finally {
      setSeedingPkgs(false);
    }
  };

  const handleEditPackage = (pkg: PricingPackage) => {
    setEditingPkgId(pkg.id);
    setPkgName(pkg.name);
    setPkgTarget(pkg.target);
    setPkgPricePen(String(pkg.pricePen));
    setPkgIncludedBuses(String(pkg.includedBuses));
    setPkgExtraBusFeePen(String(pkg.extraBusFeePen));
    setPkgBillingDays(String(pkg.billingDays || 30));
    setPkgAutomationCode(pkg.automationCode || pkg.id.toUpperCase());
    setPkgDescription(pkg.description || '');
    setPkgActive(pkg.active);
    setPkgIsPopular(Boolean(pkg.isPopular));
  };

  const resetPackageForm = () => {
    setEditingPkgId(null);
    setPkgName('');
    setPkgTarget('empresa');
    setPkgPricePen('30');
    setPkgIncludedBuses('3');
    setPkgExtraBusFeePen(String(platformSettings.extraBusFeePen ?? 5));
    setPkgBillingDays(String(platformSettings.billingPeriodDays ?? 30));
    setPkgAutomationCode('');
    setPkgDescription('');
    setPkgActive(true);
    setPkgIsPopular(false);
  };

  const handleSavePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCreator) return;
    if (!pkgName.trim()) {
      onNotify?.('Ingresa el nombre del paquete.', 'err');
      return;
    }
    setSavingPkg(true);
    try {
      const targetId =
        editingPkgId ||
        `pkg_${pkgTarget}_${pkgName
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .slice(0, 24)}_${Date.now().toString(36).slice(-4)}`;

      await upsertPricingPackage(adminEmail, {
        id: targetId,
        name: pkgName.trim(),
        target: pkgTarget,
        pricePen: Math.max(0, Number(pkgPricePen) || 0),
        includedBuses:
          pkgTarget === 'conductor' ? 1 : Math.max(1, Math.round(Number(pkgIncludedBuses) || 1)),
        extraBusFeePen:
          pkgTarget === 'conductor' ? 0 : Math.max(0, Number(pkgExtraBusFeePen) || 0),
        billingDays: Math.max(1, Math.round(Number(pkgBillingDays) || 30)),
        active: pkgActive,
        isPopular: pkgTarget === 'empresa' ? pkgIsPopular : false,
        automationCode: pkgAutomationCode.trim() || undefined,
        description: pkgDescription.trim() || undefined,
        sortOrder: editingPkgId
          ? activeCatalog.find((p) => p.id === editingPkgId)?.sortOrder ?? 10
          : activeCatalog.length + 1,
      });
      onNotify?.(
        editingPkgId ? `Paquete "${pkgName.trim()}" actualizado.` : `Paquete "${pkgName.trim()}" creado.`,
        'ok'
      );
      resetPackageForm();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'No se pudo guardar el paquete.', 'err');
    } finally {
      setSavingPkg(false);
    }
  };

  const handleDeletePackage = (pkg: PricingPackage) => {
    if (!isCreator) return;
    const executeDelete = async () => {
      try {
        await deletePricingPackage(pkg.id);
        if (editingPkgId === pkg.id) resetPackageForm();
        onNotify?.(`Paquete "${pkg.name}" eliminado.`, 'info');
      } catch (err) {
        onNotify?.(err instanceof Error ? err.message : 'No se pudo eliminar el paquete.', 'err');
      }
    };
    if (onRequestConfirm) {
      onRequestConfirm({
        title: `Eliminar paquete ${pkg.name}`,
        description:
          'Los clientes actuales conservarán su tarifa asignada hasta que les asignes otro paquete.',
        confirmLabel: 'Eliminar Paquete',
        destructive: true,
        onConfirm: executeDelete,
      });
    } else {
      void executeDelete();
    }
  };

  const handleAssignCompanyPkg = async (company: CompanyLicense) => {
    const selectedId =
      companyPkgSelection[company.id] ||
      company.packageId ||
      activeCatalog.find((p) => p.target === 'empresa' && p.active)?.id ||
      'pkg_empresa_basico';
    const pkg = activeCatalog.find((p) => p.id === selectedId);
    if (!pkg) return;

    setAssigningId(company.id);
    try {
      await assignPackageToCompany(company.id, pkg);
      onNotify?.(`Paquete "${pkg.name}" asignado a ${company.companyName}.`, 'ok');
      if (onDispatchAutomation && isOnline) {
        onDispatchAutomation(
          'package_assigned',
          {
            targetType: 'empresa',
            targetId: company.id,
            targetName: company.companyName,
            ownerEmail: company.ownerEmail,
            packageId: pkg.id,
            packageName: pkg.name,
            automationCode: pkg.automationCode || pkg.id.toUpperCase(),
            pricePen: pkg.pricePen,
            includedBuses: pkg.includedBuses,
            extraBusFeePen: pkg.extraBusFeePen,
          },
          true
        ).catch(() => {});
      }
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'No se pudo asignar el paquete.', 'err');
    } finally {
      setAssigningId(null);
    }
  };

  const handleAssignDriverPkg = async (driver: DriverLicense) => {
    const selectedId =
      driverPkgSelection[driver.uid] ||
      driver.packageId ||
      activeCatalog.find((p) => p.target === 'conductor' && p.active)?.id ||
      'pkg_conductor_1';
    const pkg = activeCatalog.find((p) => p.id === selectedId);
    if (!pkg) return;

    setAssigningId(driver.uid);
    try {
      await assignPackageToDriver(driver.uid, pkg);
      onNotify?.(`Paquete "${pkg.name}" asignado a ${driver.displayName}.`, 'ok');
      if (onDispatchAutomation && isOnline) {
        onDispatchAutomation(
          'package_assigned',
          {
            targetType: 'conductor',
            targetId: driver.uid,
            targetName: driver.displayName,
            email: driver.email,
            packageId: pkg.id,
            packageName: pkg.name,
            automationCode: pkg.automationCode || pkg.id.toUpperCase(),
            pricePen: pkg.pricePen,
            includedBuses: pkg.includedBuses,
            extraBusFeePen: 0,
          },
          true
        ).catch(() => {});
      }
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'No se pudo asignar el paquete.', 'err');
    } finally {
      setAssigningId(null);
    }
  };

  const handleSaveAutomationAndDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCreator) return;
    setSavingAutomation(true);
    const normalizedUrl = publicDomainInput.trim() ? normalizeDomainUrl(publicDomainInput) : '';
    const cleanWebhook = automationWebhookInput.trim();
    try {
      await savePlatformSettings(adminEmail, {
        ...platformSettings,
        publicAppUrl: normalizedUrl,
        providerName: providerNameInput.trim() || 'Proveedor KRONOS',
        providerWhatsapp: providerWhatsappInput.trim(),
        providerEmail: providerEmailInput.trim().toLowerCase() || adminEmail,
        automationWebhookUrl: cleanWebhook,
        autoBillOnBusAdd,
      });

      const idToken = await auth.currentUser?.getIdToken().catch(() => '');
      if (idToken) {
        await fetch(apiUrl('/api/domain'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({publicAppUrl: normalizedUrl}),
        }).catch(() => {});
      }

      if (onSaveMakeConfig) {
        await onSaveMakeConfig({
          makeWebhookUrl: cleanWebhook,
          makeSecret: automationSecretInput.trim() || undefined,
          autoSendScan: makeStatus?.autoSendScan ?? false,
          autoSendCritical,
          autoSendGarita,
          autoSendBilling,
        });
      }

      setPublicDomainInput(normalizedUrl);
      setAutomationSecretInput('');
      onNotify?.('Automatización, Webhook y dominio público actualizados.', 'ok');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'No se pudo guardar la configuración del sistema.',
        'err'
      );
    } finally {
      setSavingAutomation(false);
    }
  };

  const handleTestAutomationEvent = async (
    eventName: string,
    samplePayload: Record<string, unknown>
  ) => {
    if (!onDispatchAutomation) return;
    setTestingEvent(eventName);
    try {
      const res = await onDispatchAutomation(eventName, {
        ...samplePayload,
        testMode: true,
        triggeredBy: user?.email || adminEmail,
      });
      if (res.delivered) {
        onNotify?.(`Evento "${eventName}" entregado correctamente al webhook.`, 'ok');
      } else {
        onNotify?.(res.error || 'Configura primero la URL del Webhook arriba.', 'err');
      }
    } finally {
      setTestingEvent(null);
    }
  };

  return (
    <div className="space-y-4 min-w-0">
      {/* Cabecera Ejecutiva con Jerarquía Activa */}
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
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Nivel {tierLevel} de 3 ·{' '}
                {tierLevel === 1
                  ? 'Creador (Control Absoluto)'
                  : tierLevel === 2
                  ? 'Empresa (Gestión de Flota Propia)'
                  : 'Conductor (Unidad Única Aislada)'}
              </div>
              <h1 className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-white">
                Ajustes KRONOS
              </h1>
              <p className="text-xs text-zinc-400 mt-0.5">
                {tierLevel === 1
                  ? 'Control total sobre flotas, empresas, conductores directos, paquetes de precios y webhooks.'
                  : tierLevel === 2
                  ? 'Implementa nuevos buses y administra tu flota propia sin visibilidad de otras empresas.'
                  : `Acceso aislado exclusivamente para tu unidad ${activeBus.plate}. Sin visibilidad de otros buses.`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isCreator && onOpenCreatorTab && (
              <button
                type="button"
                onClick={onOpenCreatorTab}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-bold text-zinc-100 hover:bg-zinc-800"
              >
                <Building2 className="h-3.5 w-3.5 text-emerald-400" />
                <span>Panel Creador</span>
                <ArrowUpRight className="h-3.5 w-3.5 text-zinc-400" />
              </button>
            )}
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-right">
              <div className="text-[10px] font-bold uppercase text-zinc-400">
                {isCreator ? 'Flota Global' : isEmpresaOwner ? 'Tu Flota' : 'Unidad'}
              </div>
              <div className="font-mono text-sm font-extrabold tabular-nums text-white">
                {displayedBuses.length} {displayedBuses.length === 1 ? 'bus' : 'buses'}
              </div>
            </div>
          </div>
        </div>

        {/* Matriz Compacta de Jerarquía (3 Niveles) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
          <div
            className={`rounded-xl border px-3 py-2.5 ${
              tierLevel === 1
                ? 'border-emerald-500/60 bg-emerald-500/10 text-white'
                : 'border-zinc-800 bg-zinc-900/70 text-zinc-400'
            }`}
          >
            <div className="font-bold flex items-center justify-between gap-2">
              <span>1. Creador</span>
              <span className="font-mono text-[10px] uppercase">
                {tierLevel === 1 ? 'Activo' : 'Total'}
              </span>
            </div>
            <div className="text-[11px] opacity-85 mt-0.5">
              Control absoluto · Empresas · Paquetes · Webhooks
            </div>
          </div>

          <div
            className={`rounded-xl border px-3 py-2.5 ${
              tierLevel === 2
                ? 'border-emerald-500/60 bg-emerald-500/10 text-white'
                : 'border-zinc-800 bg-zinc-900/70 text-zinc-400'
            }`}
          >
            <div className="font-bold flex items-center justify-between gap-2">
              <span>2. Empresa</span>
              <span className="font-mono text-[10px] uppercase">
                {tierLevel === 2 ? 'Activo' : 'Flota'}
              </span>
            </div>
            <div className="text-[11px] opacity-85 mt-0.5">
              Crea y edita solo buses propios + asigna conductores
            </div>
          </div>

          <div
            className={`rounded-xl border px-3 py-2.5 ${
              tierLevel === 3
                ? 'border-amber-400/60 bg-amber-400/10 text-white'
                : 'border-zinc-800 bg-zinc-900/70 text-zinc-400'
            }`}
          >
            <div className="font-bold flex items-center justify-between gap-2">
              <span>3. Conductor</span>
              <span className="font-mono text-[10px] uppercase">
                {tierLevel === 3 ? 'Activo' : '1 Bus'}
              </span>
            </div>
            <div className="text-[11px] opacity-85 mt-0.5">
              Ve solo su unidad · Cero acceso a otros buses
            </div>
          </div>
        </div>

        {/* Navegador de Secciones de Ajustes */}
        <div
          className={`grid ${
            isCompanyAssignedDriver ? 'grid-cols-2' : 'grid-cols-3'
          } gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 p-1`}
        >
          <button
            type="button"
            onClick={() => setSection('flota')}
            className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-extrabold transition-colors ${
              section === 'flota'
                ? 'bg-white text-zinc-950'
                : 'text-zinc-300 hover:bg-zinc-800 hover:text-white'
            }`}
          >
            <Layers className="h-4 w-4 shrink-0" />
            <span className="truncate">Flota y Accesos</span>
          </button>
          {!isCompanyAssignedDriver && (
            <button
              type="button"
              onClick={() => setSection('paquetes')}
              className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-extrabold transition-colors ${
                section === 'paquetes'
                  ? 'bg-emerald-500 text-zinc-950'
                  : 'text-zinc-300 hover:bg-zinc-800 hover:text-white'
              }`}
            >
              <Package className="h-4 w-4 shrink-0" />
              <span className="truncate">Paquetes y Tarifas</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setSection('sistema')}
            className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-extrabold transition-colors ${
              section === 'sistema'
                ? 'bg-amber-400 text-zinc-950'
                : 'text-zinc-300 hover:bg-zinc-800 hover:text-white'
            }`}
          >
            <Webhook className="h-4 w-4 shrink-0" />
            <span className="truncate">
              {isCreator ? 'Automatización' : 'Nube y App'}
            </span>
          </button>
        </div>
      </div>

      {/* ============================================================
          SECCIÓN 1: FLOTA, JERARQUÍA Y ACCESOS
         ============================================================ */}
      {section === 'flota' && (
        <div className="space-y-4">
          {/* Gestión de Flota según Jerarquía */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-white">
                  <Bus className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-extrabold text-zinc-950">
                    {effectiveDriverScoped
                      ? 'Mi Unidad Asignada'
                      : isEmpresaOwner
                      ? `Flota Propia de Empresa (${buses.length})`
                      : `Todas las Flotas KRONOS (${buses.length})`}
                  </h2>
                  <p className="text-xs text-zinc-600">
                    {effectiveDriverScoped
                      ? 'Solo tienes acceso a este bus. No puedes ver ni agregar otras unidades.'
                      : isEmpresaOwner
                      ? `Implementa y edita buses de tu flota. Cupo incluido: ${myBillingSummary.includedBuses} buses · Bus extra: S/ ${myBillingSummary.extraBusFeePen.toFixed(2)}/mes.`
                      : 'Vista global del Creador: filtra y administra buses de cualquier empresa o conductor directo.'}
                  </p>
                </div>
              </div>

              {canCreateBus && !effectiveDriverScoped && (
                <button
                  type="button"
                  onClick={onOpenNewBus}
                  className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-extrabold text-white hover:bg-zinc-800 whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" />
                  <span>{isEmpresaOwner ? 'Implementar Nuevo Bus' : 'Nuevo Bus'}</span>
                </button>
              )}
            </div>

            {isEmpresaOwner && (
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-700">
                <div className="space-y-0.5">
                  <div>
                    Plan activo:{' '}
                    <strong className="text-zinc-950">
                      {quotaStatus?.packageName || myBillingSummary.packageName}
                    </strong>
                    {' · '}
                    Buses:{' '}
                    <strong className="font-mono tabular-nums text-zinc-950">
                      {quotaStatus?.activeBuses ?? myBillingSummary.activeBuses} de{' '}
                      {quotaStatus?.allowedBuses ?? myBillingSummary.includedBuses}
                    </strong>
                    {' · '}
                    Usuarios:{' '}
                    <strong className="font-mono tabular-nums text-zinc-950">
                      {quotaStatus?.activeUsers ?? 1 + myBillingSummary.activeBuses} de{' '}
                      {quotaStatus?.allowedUsers ?? myBillingSummary.includedBuses + 1}
                    </strong>
                  </div>
                  {quotaStatus && !quotaStatus.canAddBus && (
                    <div className="text-[11px] font-bold text-amber-800">
                      {quotaStatus.isExpired
                        ? 'Prueba o plan vencido: renueva o contrata un plan para registrar nuevas unidades.'
                        : 'Cupo de buses completo: agrega más unidades o mejora tu plan para registrar nuevos buses.'}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSection('paquetes')}
                  className="font-bold text-emerald-700 hover:text-emerald-900 underline underline-offset-2"
                >
                  {quotaStatus && !quotaStatus.canAddBus
                    ? 'Agregar más unidades / Mejorar plan'
                    : `Ver planes y pagos (S/ ${myBillingSummary.totalMonthlyPen.toFixed(2)}/mes)`}
                </button>
              </div>
            )}

            {isCreator && buses.length > 1 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <select
                  value={fleetFilterOwner}
                  onChange={(e) => setFleetFilterOwner(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-900 focus:border-zinc-900 focus:outline-none"
                >
                  <option value="ALL">Todas las empresas y conductores ({buses.length} buses)</option>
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
                  placeholder="Buscar por placa, empresa, ruta o conductor..."
                  className="min-h-[40px] rounded-xl border border-zinc-300 bg-white px-3 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </div>
            )}

            <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white overflow-hidden">
              {displayedBuses.length === 0 ? (
                <div className="p-6 text-center text-xs text-zinc-500">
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
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono font-extrabold text-zinc-950">
                            {bus.plate}
                          </span>
                          <span className="text-zinc-400">·</span>
                          <span className="font-bold text-zinc-900 truncate">
                            {bus.clientCompany}
                          </span>
                          {isActive && (
                            <span className="text-[11px] font-extrabold text-emerald-700">
                              · ACTIVO
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-zinc-600 truncate">
                          Conductor: <strong className="text-zinc-900">{bus.driverName}</strong> ·
                          Ruta: {bus.route} · Turno {bus.shift}
                          {isCreator && (bus.companyOwnerEmail || bus.driverEmail)
                            ? ` · ${bus.companyOwnerEmail || bus.driverEmail}`
                            : ''}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {!isActive && !effectiveDriverScoped && (
                          <button
                            type="button"
                            onClick={() => onSelectBus(bus.id)}
                            className="min-h-[36px] rounded-xl bg-zinc-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-zinc-800"
                          >
                            Usar Bus
                          </button>
                        )}
                        {userCanEditThisBus && (
                          <button
                            type="button"
                            onClick={() => onOpenEditBus(bus)}
                            className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>Editar</span>
                          </button>
                        )}
                        {isCreatorOrOwner && !effectiveDriverScoped && buses.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onDeleteBus(bus)}
                            className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100"
                            title="Quitar bus de la flota"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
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

          {/* Sesión Activa y Claves Operativas */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div
              className={`${
                isCreatorOrOwner ? 'lg:col-span-6' : 'lg:col-span-12'
              } rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-3`}
            >
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-5 w-5 text-emerald-600 shrink-0" />
                <div>
                  <h3 className="text-sm font-extrabold text-zinc-950">Sesión en la Nube</h3>
                  <p className="text-xs text-zinc-600">
                    Cuenta vinculada para sincronizar escaneos y reportes en tiempo real.
                  </p>
                </div>
              </div>

              {!user ? (
                <button
                  type="button"
                  onClick={handleSignIn}
                  disabled={loggingIn}
                  className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 py-2 text-xs font-bold text-zinc-800 hover:bg-zinc-50"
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
                      {user.email} ·{' '}
                      {isCreator ? 'Creador' : isEmpresaOwner ? 'Empresa' : 'Conductor'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onGoogleSignOut}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Cerrar Sesión</span>
                  </button>
                </div>
              )}
              {authError && <p className="text-xs font-semibold text-red-600">{authError}</p>}

              {myGrant && !isCreator && !isEmpresaOwner && (
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs text-zinc-700">
                  <Lock className="inline h-3.5 w-3.5 mr-1 text-zinc-500" />
                  Unidad vinculada por tu empresa:{' '}
                  <strong className="font-mono text-zinc-950">{activeBus.plate}</strong>
                </div>
              )}
            </div>

            {isCreatorOrOwner && (
              <div className="lg:col-span-6 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-3">
                <div className="flex items-center gap-2.5">
                  <KeyRound className="h-5 w-5 text-zinc-900 shrink-0" />
                  <div>
                    <h3 className="text-sm font-extrabold text-zinc-950">
                      {isCreator ? 'Modo de Vista y Claves PIN' : 'Claves PIN de Flota'}
                    </h3>
                    <p className="text-xs text-zinc-600">
                      {adminPinConfigured === false
                        ? 'Sin PIN maestro definido en entorno (KRONOS_SHEET_EDIT_PIN). El Creador autenticado puede fijar uno abajo o usar variables de servidor.'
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
                        className={`min-h-[44px] rounded-xl border px-2 py-1.5 text-center transition-colors ${
                          role === r.id
                            ? 'border-zinc-900 bg-zinc-900 text-white'
                            : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100'
                        }`}
                      >
                        <div className="text-xs font-bold leading-tight">{r.label}</div>
                        <div className="text-[10px] opacity-80">{r.sub}</div>
                      </button>
                    ))}
                  </div>
                )}

                {pendingRoleTarget && (
                  <form
                    onSubmit={handleVerifyRoleUnlock}
                    className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2"
                  >
                    <p className="text-xs font-bold text-amber-950">
                      Ingresa Clave Maestra para activar vista {pendingRoleTarget}:
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="password"
                        value={roleUnlockPin}
                        onChange={(e) => setRoleUnlockPin(e.target.value)}
                        placeholder="Clave maestra"
                        className="min-h-[36px] flex-1 rounded-lg border border-amber-300 bg-white px-3 font-mono text-xs"
                      />
                      <button
                        type="submit"
                        disabled={verifyingRolePin || !roleUnlockPin.trim()}
                        className="min-h-[36px] rounded-lg bg-zinc-900 px-3 text-xs font-bold text-white"
                      >
                        {verifyingRolePin ? '...' : 'Activar'}
                      </button>
                    </div>
                    {roleUnlockErr && (
                      <p className="text-[11px] font-semibold text-red-600">{roleUnlockErr}</p>
                    )}
                  </form>
                )}

                <form onSubmit={handleUpdatePin} className="space-y-2.5 pt-1 border-t border-zinc-100">
                  <select
                    value={pinTarget}
                    onChange={(e) => {
                      setPinTarget(e.target.value as 'admin' | 'chofer' | 'bus');
                      setPinMsg(null);
                    }}
                    className="w-full min-h-[38px] rounded-xl border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-900"
                  >
                    <option value="admin">Clave Maestra (Administración)</option>
                    <option value="chofer">Clave General de Conductores</option>
                    <option value="bus">Clave Exclusiva para un Bus</option>
                  </select>

                  {pinTarget === 'bus' && (
                    <select
                      value={targetBusId}
                      onChange={(e) => setTargetBusId(e.target.value)}
                      className="w-full min-h-[38px] rounded-xl border border-zinc-300 bg-zinc-50 px-3 text-xs font-semibold text-zinc-900"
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
                      className="min-h-[38px] rounded-xl border border-zinc-300 px-3 font-mono text-xs"
                    />
                    <input
                      type="password"
                      placeholder={pinTarget === 'bus' ? 'Nueva (o vacío)' : 'Nueva (mín. 4)'}
                      value={newPin}
                      onChange={(e) => setNewPin(e.target.value)}
                      className="min-h-[38px] rounded-xl border border-zinc-300 px-3 font-mono text-xs"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={!currentPin || (pinTarget !== 'bus' && newPin.length < 4)}
                    className="min-h-[38px] w-full rounded-xl bg-zinc-900 px-4 text-xs font-bold text-white hover:bg-zinc-800 disabled:opacity-50"
                  >
                    Guardar Clave PIN
                  </button>
                  {pinMsg && (
                    <p className={`text-xs font-semibold ${pinMsg.ok ? 'text-emerald-700' : 'text-red-600'}`}>
                      {pinMsg.text}
                    </p>
                  )}
                </form>
              </div>
            )}
          </div>

          {/* Método de Escaneo en este dispositivo (Cámara vs Escáner Bluetooth 2D HID) */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-amber-400 shrink-0">
                  <ScanBarcode className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-zinc-950">
                    Método de Escaneo en este Dispositivo
                  </h3>
                  <p className="text-xs text-zinc-600">
                    Elige si en este equipo usarás Cámara, Escáner Bluetooth 2D (HID) o ambos.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowBluetoothGuide((v) => !v)}
                className="min-h-[34px] rounded-lg border border-zinc-300 bg-zinc-50 px-3 text-[11px] font-bold text-zinc-800 hover:bg-zinc-100"
              >
                {showBluetoothGuide ? 'Ocultar guía Bluetooth' : 'Cómo emparejar escáner 2D'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  {
                    id: 'auto',
                    label: 'Automático',
                    desc: 'Cámara + Escáner Bluetooth activos',
                    Icon: ScanBarcode,
                  },
                  {
                    id: 'camera',
                    label: 'Solo Cámara',
                    desc: 'Lectura PDF417 con la cámara',
                    Icon: Camera,
                  },
                  {
                    id: 'bluetooth',
                    label: 'Escáner Bluetooth',
                    desc: 'Lector físico 2D en segundo plano',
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
                    <div className="flex items-center justify-between gap-2 text-xs font-extrabold">
                      <span className="inline-flex items-center gap-1.5">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{label}</span>
                      </span>
                      {active && (
                        <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[9px] uppercase text-white">
                          Activo
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] opacity-80 mt-0.5">{desc}</div>
                  </button>
                );
              })}
            </div>

            {showBluetoothGuide && (
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-700 space-y-1">
                <div className="font-extrabold text-zinc-950">
                  Guía rápida para lector 2D Bluetooth (HID):
                </div>
                <p>1. Enciende el lector en modo <strong>Bluetooth HID (teclado)</strong> y emparéjalo desde los ajustes Bluetooth del celular o laptop.</p>
                <p>2. Verifica que el lector envíe sufijo <strong>Enter</strong> después de leer el código PDF417 del DNI.</p>
                <p>3. En KRONOS verás el indicador <strong>&ldquo;Escáner listo&rdquo;</strong>; solo apunta al reverso del DNI sin tocar ningún campo.</p>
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
            <>
              {/* Tarifas Base, Descuentos & Pasarelas */}
              <form
                onSubmit={handleSaveGlobalRates}
                className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm sm:text-base font-extrabold text-zinc-950">
                      Tarifas Base, Ciclos, Descuentos y Pasarelas
                    </h2>
                    <p className="text-xs text-zinc-600">
                      Configura todos los precios, límites de prueba, descuentos Trimestral/Anual, comisión mínima y modos de pago.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={seedingPkgs || !isOnline}
                    onClick={handleSeedDefaultPackages}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-zinc-50 px-3 py-1.5 text-xs font-bold text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${seedingPkgs ? 'animate-spin' : ''}`} />
                    <span>Cargar Paquetes Base (S/ 10 Chofer · S/ 30 a S/ 180 Empresas)</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  <label className="block">
                    <span className="text-xs font-bold text-zinc-700">Conductor (S/)</span>
                    <input
                      type="number"
                      step="0.50"
                      min="0"
                      value={driverFeeInput}
                      onChange={(e) => setDriverFeeInput(e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-sm font-bold text-zinc-950"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-bold text-zinc-700">Bus Extra (S/)</span>
                    <input
                      type="number"
                      step="0.50"
                      min="0"
                      value={extraBusFeeInput}
                      onChange={(e) => setExtraBusFeeInput(e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-sm font-bold text-zinc-950"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-bold text-zinc-700">Mínimo Op. (S/)</span>
                    <input
                      type="number"
                      step="0.50"
                      min="0"
                      value={minOpFeeInput}
                      onChange={(e) => setMinOpFeeInput(e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-sm font-bold text-zinc-950"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-bold text-zinc-700">Período (Días)</span>
                    <input
                      type="number"
                      min="1"
                      max="365"
                      value={billingPeriodDaysInput}
                      onChange={(e) => setBillingPeriodDaysInput(e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-sm font-bold text-zinc-950"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-bold text-zinc-700">Prueba (Días)</span>
                    <input
                      type="number"
                      min="1"
                      max="365"
                      value={trialDaysInput}
                      onChange={(e) => setTrialDaysInput(e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-sm font-bold text-zinc-950"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-bold text-zinc-700">Alerta Venc. (Días)</span>
                    <input
                      type="number"
                      min="1"
                      max="29"
                      value={alertDaysInput}
                      onChange={(e) => setAlertDaysInput(e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-sm font-bold text-zinc-950"
                    />
                  </label>
                </div>

                {/* Descuentos Trimestral/Anual + Pasarela Intercambiable */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-zinc-100">
                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-zinc-900">
                        Ciclos Largos y Descuentos
                      </span>
                      <label className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={longPeriodsEnabledInput}
                          onChange={(e) => setLongPeriodsEnabledInput(e.target.checked)}
                          className="h-4 w-4 rounded border-zinc-300"
                        />
                        <span>Habilitar Trimestral / Anual</span>
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="block">
                        <span className="text-[11px] font-bold text-zinc-700">Dcto Trimestral (%)</span>
                        <input
                          type="number"
                          min="0"
                          max="80"
                          step="1"
                          value={quarterlyDiscountInput}
                          onChange={(e) => setQuarterlyDiscountInput(e.target.value)}
                          className="mt-1 min-h-[38px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-xs font-bold text-zinc-950"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] font-bold text-zinc-700">Dcto Anual (%)</span>
                        <input
                          type="number"
                          min="0"
                          max="80"
                          step="1"
                          value={annualDiscountInput}
                          onChange={(e) => setAnnualDiscountInput(e.target.value)}
                          className="mt-1 min-h-[38px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-xs font-bold text-zinc-950"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 space-y-2.5">
                    <div className="text-xs font-extrabold text-zinc-900">
                      Pasarela y Flujo de Activación
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      <label className="inline-flex items-center gap-2 font-semibold text-zinc-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={autoGatewayEnabledInput}
                          onChange={(e) => setAutoGatewayEnabledInput(e.target.checked)}
                          className="h-4 w-4 rounded border-zinc-300"
                        />
                        <span>Pago automático (Pasarela)</span>
                      </label>
                      <label className="inline-flex items-center gap-2 font-semibold text-zinc-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={manualPaymentEnabledInput}
                          onChange={(e) => setManualPaymentEnabledInput(e.target.checked)}
                          className="h-4 w-4 rounded border-zinc-300"
                        />
                        <span>Pago manual (Yape/Plin)</span>
                      </label>
                      <label className="inline-flex items-center gap-2 font-semibold text-zinc-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={autoActivationEnabledInput}
                          onChange={(e) => setAutoActivationEnabledInput(e.target.checked)}
                          className="h-4 w-4 rounded border-zinc-300"
                        />
                        <span>Activación automática</span>
                      </label>
                      <label className="block">
                        <select
                          value={gatewayProviderInput}
                          onChange={(e) =>
                            setGatewayProviderInput(e.target.value as PaymentGatewayProvider)
                          }
                          className="min-h-[34px] w-full rounded-lg border border-zinc-300 bg-white px-2.5 text-xs font-bold text-zinc-900"
                        >
                          <option value="yape_directo">Proveedor: Yape Directo</option>
                          <option value="culqi">Proveedor: Culqi</option>
                          <option value="niubiz">Proveedor: Niubiz</option>
                          <option value="kushki">Proveedor: Kushki</option>
                        </select>
                      </label>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-100">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoBillOnBusAdd}
                      onChange={(e) => setAutoBillOnBusAdd(e.target.checked)}
                      className="h-4 w-4 rounded border-zinc-300"
                    />
                    <span>
                      Emitir evento automático <code className="font-mono text-emerald-700">bus_added_billing</code> cuando una Empresa implemente un bus adicional
                    </span>
                  </label>
                  <button
                    type="submit"
                    disabled={savingGlobalRates || !isOnline}
                    className="min-h-[40px] rounded-xl bg-zinc-900 px-4 py-2 text-xs font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50"
                  >
                    {savingGlobalRates ? 'Guardando...' : 'Guardar Reglas Globales'}
                  </button>
                </div>
              </form>

              {/* Catálogo + Editor de Paquetes */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-7 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-3">
                  <div>
                    <h2 className="text-sm sm:text-base font-extrabold text-zinc-950">
                      Paquetes Configurados ({activeCatalog.length})
                    </h2>
                    <p className="text-xs text-zinc-600">
                      Modelos de venta editables listos para Conductores independientes y Empresas.
                    </p>
                  </div>

                  <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 overflow-hidden">
                    {activeCatalog.map((pkg) => (
                      <div
                        key={pkg.id}
                        className={`p-3.5 flex flex-wrap items-center justify-between gap-3 ${
                          !pkg.active ? 'bg-zinc-50 opacity-75' : 'bg-white'
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-extrabold text-zinc-950">{pkg.name}</span>
                            <span className="text-[11px] font-bold uppercase text-zinc-500">
                              · {pkg.target === 'conductor' ? 'Conductor' : `Empresa (${pkg.includedBuses + 1} usuarios)`}
                            </span>
                            {pkg.isPopular && (
                              <span className="rounded bg-amber-300 px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-zinc-950">
                                Más popular
                              </span>
                            )}
                            {!pkg.active && (
                              <span className="text-[11px] font-bold text-amber-700">· Pausado</span>
                            )}
                          </div>
                          <div className="text-xs text-zinc-600 font-mono tabular-nums">
                            <strong className="text-emerald-700">S/ {pkg.pricePen.toFixed(2)}</strong>
                            {' · '}
                            {pkg.includedBuses} {pkg.includedBuses === 1 ? 'bus' : 'buses'}
                            {pkg.target === 'empresa' &&
                              ` · +S/ ${pkg.extraBusFeePen.toFixed(2)} bus extra`}
                            {' · '}
                            {pkg.billingDays}d
                            {pkg.automationCode ? ` · ${pkg.automationCode}` : ''}
                          </div>
                          {pkg.description && (
                            <div className="text-[11px] text-zinc-500">{pkg.description}</div>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleEditPackage(pkg)}
                            className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>Editar</span>
                          </button>
                          <button
                            type="button"
                            disabled={!isOnline}
                            onClick={() => handleDeletePackage(pkg)}
                            className="min-h-[34px] inline-flex items-center justify-center rounded-lg border border-red-200 bg-red-50 px-2.5 text-red-700 hover:bg-red-100 disabled:opacity-50"
                            title="Eliminar paquete"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Formulario Crear / Editar Paquete */}
                <form
                  onSubmit={handleSavePackage}
                  className="lg:col-span-5 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-extrabold text-zinc-950">
                      {editingPkgId ? 'Editar Paquete' : 'Crear Nuevo Paquete'}
                    </h3>
                    {editingPkgId && (
                      <button
                        type="button"
                        onClick={resetPackageForm}
                        className="text-xs font-bold text-zinc-600 hover:text-zinc-950 underline"
                      >
                        Nuevo
                      </button>
                    )}
                  </div>

                  <label className="block">
                    <span className="text-xs font-bold text-zinc-700">Nombre del Paquete *</span>
                    <input
                      type="text"
                      required
                      value={pkgName}
                      onChange={(e) => setPkgName(e.target.value)}
                      placeholder="Ej. Plan Estándar"
                      className="mt-1 min-h-[38px] w-full rounded-xl border border-zinc-300 px-3 text-xs text-zinc-900"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="block">
                      <span className="text-xs font-bold text-zinc-700">Dirigido a</span>
                      <select
                        value={pkgTarget}
                        onChange={(e) => setPkgTarget(e.target.value as PackageTarget)}
                        className="mt-1 min-h-[38px] w-full rounded-xl border border-zinc-300 bg-white px-2.5 text-xs font-bold text-zinc-900"
                      >
                        <option value="empresa">Empresa (Flota)</option>
                        <option value="conductor">Conductor Directo</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className="text-xs font-bold text-zinc-700">Precio Mensual (S/)</span>
                      <input
                        type="number"
                        step="0.10"
                        min="0"
                        required
                        value={pkgPricePen}
                        onChange={(e) => setPkgPricePen(e.target.value)}
                        className="mt-1 min-h-[38px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-xs font-bold text-zinc-950"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <label className="block">
                      <span className="text-xs font-bold text-zinc-700">Buses Incl.</span>
                      <input
                        type="number"
                        min="1"
                        max="500"
                        disabled={pkgTarget === 'conductor'}
                        value={pkgTarget === 'conductor' ? '1' : pkgIncludedBuses}
                        onChange={(e) => setPkgIncludedBuses(e.target.value)}
                        className="mt-1 min-h-[38px] w-full rounded-xl border border-zinc-300 px-2.5 font-mono text-xs font-bold text-zinc-950 disabled:bg-zinc-100"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-bold text-zinc-700">Extra / Bus (S/)</span>
                      <input
                        type="number"
                        step="0.50"
                        min="0"
                        disabled={pkgTarget === 'conductor'}
                        value={pkgTarget === 'conductor' ? '0' : pkgExtraBusFeePen}
                        onChange={(e) => setPkgExtraBusFeePen(e.target.value)}
                        className="mt-1 min-h-[38px] w-full rounded-xl border border-zinc-300 px-2.5 font-mono text-xs font-bold text-zinc-950 disabled:bg-zinc-100"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-bold text-zinc-700">Ciclo (Días)</span>
                      <input
                        type="number"
                        min="1"
                        max="365"
                        value={pkgBillingDays}
                        onChange={(e) => setPkgBillingDays(e.target.value)}
                        className="mt-1 min-h-[38px] w-full rounded-xl border border-zinc-300 px-2.5 font-mono text-xs font-bold text-zinc-950"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="block">
                      <span className="text-xs font-bold text-zinc-700">Código Automatización</span>
                      <input
                        type="text"
                        value={pkgAutomationCode}
                        onChange={(e) => setPkgAutomationCode(e.target.value.toUpperCase())}
                        placeholder="KRONOS_EMP_ESTANDAR"
                        className="mt-1 min-h-[38px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-xs uppercase text-zinc-900"
                      />
                    </label>
                    <div className="flex flex-col justify-end gap-1.5 pb-1">
                      <label className="flex items-center gap-2 text-xs font-bold text-zinc-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={pkgActive}
                          onChange={(e) => setPkgActive(e.target.checked)}
                          className="h-4 w-4 rounded border-zinc-300"
                        />
                        <span>Paquete visible y activo</span>
                      </label>
                      {pkgTarget === 'empresa' && (
                        <label className="flex items-center gap-2 text-xs font-bold text-amber-900 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={pkgIsPopular}
                            onChange={(e) => setPkgIsPopular(e.target.checked)}
                            className="h-4 w-4 rounded border-zinc-300"
                          />
                          <span>Destacar como &ldquo;Más popular&rdquo;</span>
                        </label>
                      )}
                    </div>
                  </div>

                  <label className="block">
                    <span className="text-xs font-bold text-zinc-700">Descripción breve</span>
                    <input
                      type="text"
                      value={pkgDescription}
                      onChange={(e) => setPkgDescription(e.target.value)}
                      placeholder="Ej. 7 usuarios totales (1 dueño + 6 buses)."
                      className="mt-1 min-h-[38px] w-full rounded-xl border border-zinc-300 px-3 text-xs text-zinc-900"
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={savingPkg || !isOnline}
                    className="min-h-[40px] w-full rounded-xl bg-emerald-600 px-4 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {savingPkg
                      ? 'Guardando...'
                      : editingPkgId
                      ? 'Actualizar Paquete'
                      : 'Crear Paquete'}
                  </button>
                </form>
              </div>

              {/* Asignación en Vivo a Empresas y Conductores Directos */}
              <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-4">
                <div>
                  <h2 className="text-sm sm:text-base font-extrabold text-zinc-950">
                    Asignación de Paquetes y Cálculo Mensual en Vivo
                  </h2>
                  <p className="text-xs text-zinc-600">
                    Asigna un paquete a cada Empresa o Conductor directo; KRONOS calcula automáticamente los buses extras.
                  </p>
                </div>

                {/* Empresas */}
                <div className="space-y-2">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-500">
                    Empresas ({companies.length})
                  </div>
                  {companies.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-zinc-300 p-4 text-center text-xs text-zinc-500">
                      Aún no hay empresas registradas.
                    </div>
                  ) : (
                    <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 overflow-hidden">
                      {companies.map((comp) => {
                        const compBusCount = buses.filter(
                          (b) =>
                            b.companyId === comp.id ||
                            (b.companyOwnerEmail &&
                              comp.ownerEmail &&
                              b.companyOwnerEmail.toLowerCase() === comp.ownerEmail.toLowerCase())
                        ).length;
                        const summary = computePackageBillingSummary({
                          company: comp,
                          packages: activeCatalog,
                          platformSettings,
                          activeBusesCount: compBusCount,
                          target: 'empresa',
                        });
                        const selectedPkgId =
                          companyPkgSelection[comp.id] ||
                          comp.packageId ||
                          summary.packageId ||
                          'pkg_empresa_2';

                        return (
                          <div
                            key={comp.id}
                            className="p-3.5 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="text-sm font-extrabold text-zinc-950 truncate">
                                {comp.companyName}
                              </div>
                              <div className="text-xs text-zinc-600 font-mono tabular-nums">
                                Flota: <strong>{summary.activeBuses}</strong> bus(es) · Incluidos:{' '}
                                <strong>{summary.includedBuses}</strong>
                                {summary.extraBuses > 0
                                  ? ` · +${summary.extraBuses} extra (S/ ${summary.extraTotalPen.toFixed(2)})`
                                  : ''}
                                {' · '}
                                <strong className="text-emerald-700">
                                  Total S/ {summary.totalMonthlyPen.toFixed(2)}/mes
                                </strong>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <select
                                value={selectedPkgId}
                                onChange={(e) =>
                                  setCompanyPkgSelection((prev) => ({
                                    ...prev,
                                    [comp.id]: e.target.value,
                                  }))
                                }
                                className="min-h-[36px] rounded-xl border border-zinc-300 bg-white px-2.5 text-xs font-bold text-zinc-900"
                              >
                                {activeCatalog
                                  .filter((p) => p.target === 'empresa')
                                  .map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.name} · S/ {p.pricePen.toFixed(2)} ({p.includedBuses}b)
                                    </option>
                                  ))}
                              </select>
                              <button
                                type="button"
                                disabled={assigningId === comp.id || !isOnline}
                                onClick={() => void handleAssignCompanyPkg(comp)}
                                className="min-h-[36px] rounded-xl bg-zinc-900 px-3 text-xs font-bold text-white hover:bg-zinc-800 disabled:opacity-50"
                              >
                                {assigningId === comp.id ? '...' : 'Asignar'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Conductores Directos */}
                <div className="space-y-2 pt-2">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-500">
                    Conductores Directos ({directDriverLicenses.length})
                  </div>
                  {directDriverLicenses.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-zinc-300 p-4 text-center text-xs text-zinc-500">
                      No hay conductores directos registrados todavía.
                    </div>
                  ) : (
                    <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 overflow-hidden">
                      {directDriverLicenses.map((drv) => {
                        const drvSummary = computePackageBillingSummary({
                          driverLicense: drv,
                          packages: activeCatalog,
                          platformSettings,
                          activeBusesCount: 1,
                          target: 'conductor',
                        });
                        const selectedPkgId =
                          driverPkgSelection[drv.uid] ||
                          drv.packageId ||
                          drvSummary.packageId ||
                          'pkg_conductor_1';

                        return (
                          <div
                            key={drv.uid}
                            className="p-3.5 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="text-sm font-extrabold text-zinc-950 truncate">
                                {drv.displayName}
                              </div>
                              <div className="text-xs text-zinc-600 font-mono tabular-nums truncate">
                                {drv.email} · {drvSummary.packageName} ·{' '}
                                <strong className="text-emerald-700">
                                  S/ {drvSummary.totalMonthlyPen.toFixed(2)}/mes
                                </strong>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <select
                                value={selectedPkgId}
                                onChange={(e) =>
                                  setDriverPkgSelection((prev) => ({
                                    ...prev,
                                    [drv.uid]: e.target.value,
                                  }))
                                }
                                className="min-h-[36px] rounded-xl border border-zinc-300 bg-white px-2.5 text-xs font-bold text-zinc-900"
                              >
                                {activeCatalog
                                  .filter((p) => p.target === 'conductor')
                                  .map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.name} · S/ {p.pricePen.toFixed(2)}
                                    </option>
                                  ))}
                              </select>
                              <button
                                type="button"
                                disabled={assigningId === drv.uid || !isOnline}
                                onClick={() => void handleAssignDriverPkg(drv)}
                                className="min-h-[36px] rounded-xl bg-zinc-900 px-3 text-xs font-bold text-white hover:bg-zinc-800 disabled:opacity-50"
                              >
                                {assigningId === drv.uid ? '...' : 'Asignar'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            /* Vista Empresa: Estado de Suscripción, Tarifario SaaS, Reportar Pago e Historial */
            <div className="space-y-4">
              {(() => {
                const endsAtMs = quotaStatus?.effectiveEndsAtMs ?? licenseStatus?.effectiveEndsAtMs ?? 0;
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
                const allowedUsersCount =
                  quotaStatus?.allowedUsers ?? allowedBusesCount + 1;
                const activeBusesCount = quotaStatus?.activeBuses ?? buses.length;
                const activeUsersCount = quotaStatus?.activeUsers ?? 1 + buses.length;
                const extraBusFee =
                  activeCompany?.extraBusFeePen ??
                  platformSettings.extraBusFeePen ??
                  myBillingSummary.extraBusFeePen ??
                  5;

                const empresaPkgs = activeCatalog.filter((p) => p.active && p.target === 'empresa');
                const currentEmpresaPkg =
                  empresaPkgs.find((p) => p.id === (activeCompany?.packageId || quotaStatus?.packageId)) ||
                  empresaPkgs[0] ||
                  null;
                const smallerPackages = currentEmpresaPkg
                  ? empresaPkgs.filter((p) => p.includedBuses < currentEmpresaPkg.includedBuses)
                  : [];

                return (
                  <>
                    {recentlyActivated && licenseStatus?.active && (
                      <div className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 flex items-center gap-3 text-xs text-emerald-950">
                        <Sparkles className="h-5 w-5 text-emerald-700 shrink-0" />
                        <div>
                          <div className="font-extrabold">
                            ¡Tu plan fue activado! ({activeCompany?.lastActivatedPlanName || myBillingSummary.packageName})
                          </div>
                          <div className="text-[11px] text-emerald-800">
                            Tienes {allowedBusesCount} bus(es) y {allowedUsersCount} usuario(s) habilitados hasta el {endsDateLabel}.
                          </div>
                        </div>
                      </div>
                    )}

                    {quotaStatus?.exceedsPostTrialLimit && (
                      <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
                        <div className="flex items-start gap-2.5">
                          <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                          <div>
                            <div className="font-extrabold">
                              Tu flota registrada supera el cupo de tu plan actual
                            </div>
                            <div className="text-[11px]">
                              Conservamos todos tus buses y datos intactos, pero no podrás registrar nuevas unidades hasta ampliar o renovar tu plan.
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
                          className="min-h-[36px] rounded-xl bg-amber-500 px-3 text-xs font-extrabold text-zinc-950 hover:bg-amber-400"
                        >
                          Agregar más unidades
                        </button>
                      </div>
                    )}

                    {licenseStatus && (!licenseStatus.active || licenseStatus.daysRemaining <= alertThreshold) && (
                      <div
                        className={`rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs ${
                          !licenseStatus.active
                            ? 'border-red-300 bg-red-50 text-red-950'
                            : 'border-amber-300 bg-amber-50 text-amber-950'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                          <div>
                            <div className="font-extrabold">
                              {!licenseStatus.active
                                ? 'Tu periodo de prueba o plan venció'
                                : `Tu ${licenseStatus.inTrial ? 'prueba gratis' : 'plan'} vence en ${daysLeft} día(s)`}
                            </div>
                            <div className="text-[11px]">
                              Elige un plan o reporta tu pago para evitar bloqueos de nuevas unidades y mantener la sincronización en la nube.
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                            Suscripción de Flota Empresarial
                          </div>
                          <h2 className="text-base sm:text-lg font-extrabold text-zinc-950">
                            {quotaStatus?.packageName || myBillingSummary.packageName}
                          </h2>
                          <p className="text-xs text-zinc-600 mt-0.5">
                            Fórmula de usuarios incluidos: <strong>{allowedBusesCount} buses + 1 dueño = {allowedUsersCount} usuarios</strong>. Bus adicional: +S/ {extraBusFee.toFixed(2)}/mes.
                          </p>
                        </div>
                        <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-right shrink-0">
                          <div className="text-[10px] font-bold uppercase text-zinc-500">
                            Vence ({daysLeft}d)
                          </div>
                          <div className="font-mono text-sm sm:text-base font-extrabold tabular-nums text-zinc-950">
                            {endsDateLabel}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                        <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5">
                          <div className="text-[10px] font-bold uppercase text-zinc-500">
                            Usuarios Contratados
                          </div>
                          <div className="mt-0.5 font-mono text-sm font-extrabold tabular-nums text-zinc-950">
                            {allowedUsersCount} usuarios
                          </div>
                        </div>
                        <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5">
                          <div className="text-[10px] font-bold uppercase text-zinc-500">
                            Usuarios en Uso
                          </div>
                          <div className="mt-0.5 font-mono text-sm font-extrabold tabular-nums text-zinc-950">
                            {activeUsersCount} de {allowedUsersCount}
                          </div>
                        </div>
                        <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5">
                          <div className="text-[10px] font-bold uppercase text-zinc-500">
                            Buses Registrados
                          </div>
                          <div className="mt-0.5 font-mono text-sm font-extrabold tabular-nums text-zinc-950">
                            {activeBusesCount} de {allowedBusesCount}
                          </div>
                        </div>
                        <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5">
                          <div className="text-[10px] font-bold uppercase text-zinc-500">
                            Estado
                          </div>
                          <div
                            className={`mt-0.5 font-mono text-sm font-extrabold tabular-nums ${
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
                          className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 shadow-xs"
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
                          className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 py-2 text-xs font-extrabold text-zinc-900 hover:bg-zinc-100"
                        >
                          <Plus className="h-4 w-4 text-emerald-700" />
                          <span>Agregar más unidades (+S/ {extraBusFee.toFixed(2)}/bus)</span>
                        </button>

                        {smallerPackages.length > 0 && activeCompany && (
                          <button
                            type="button"
                            onClick={() => {
                              setDowngradeTargetPkg(smallerPackages[0]);
                              setDowngradeReductionCount('0');
                            }}
                            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-bold text-zinc-700 hover:bg-zinc-100"
                          >
                            <span>Cambiar a plan menor</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Modal confirmación para bajar de plan o reducir buses */}
                    {downgradeTargetPkg && activeCompany && (
                      <div className="rounded-2xl border-2 border-zinc-300 bg-zinc-50 p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h4 className="text-xs sm:text-sm font-extrabold text-zinc-950">
                              Programar cambio a plan menor para tu próxima renovación
                            </h4>
                            <p className="text-xs text-zinc-600 mt-0.5">
                              Sin reembolso automático y conservando todos tus buses y registros. Si superas el límite del nuevo plan, solo se bloqueará agregar unidades nuevas.
                            </p>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                          <label className="block">
                            <span className="font-bold text-zinc-700">Plan destino</span>
                            <select
                              value={downgradeTargetPkg.id}
                              onChange={(e) => {
                                const found = smallerPackages.find((p) => p.id === e.target.value);
                                if (found) setDowngradeTargetPkg(found);
                              }}
                              className="mt-1 min-h-[38px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-bold text-zinc-900"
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
                              className="mt-1 min-h-[38px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono font-bold text-zinc-900"
                            />
                          </label>
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setDowngradeTargetPkg(null)}
                            className="min-h-[36px] rounded-xl border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800"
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
                            className="min-h-[36px] rounded-xl bg-zinc-900 px-4 text-xs font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50"
                          >
                            {savingDowngrade ? 'Guardando...' : 'Programar para próxima renovación'}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Tarifario SaaS de Empresas */}
                    <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-4">
                      <div>
                        <h3 className="text-sm sm:text-base font-extrabold text-zinc-950">
                          Planes y Tarifas para Empresas
                        </h3>
                        <p className="text-xs text-zinc-600 mt-0.5">
                          Elige o renueva tu plan. Todos incluyen 1 cuenta extra para el dueño sin costo adicional.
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

                    {/* Historial de Pagos Reportados */}
                    <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-3">
                      <h3 className="text-sm font-extrabold text-zinc-950">
                        Mis Pagos Reportados ({myPayments.length})
                      </h3>
                      <PaymentHistoryList payments={myPayments} />
                    </div>

                    {/* Contacto directo opcional */}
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
          SECCIÓN 3: AUTOMATIZACIÓN, DOMINIO, APISPERU, PWA Y NUBE
         ============================================================ */}
      {section === 'sistema' && (
        <div className="space-y-4">
          {isCreator && (
            <>
              {/* Centro Listo para Automatización Futura */}
              <form
                onSubmit={handleSaveAutomationAndDomain}
                className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-amber-400">
                      <Webhook className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-sm sm:text-base font-extrabold text-zinc-950">
                        Centro de Automatización y Dominio Público
                      </h2>
                      <p className="text-xs text-zinc-600">
                        Conecta Make, n8n, Zapier o tu pasarela futura. Todos los eventos operativos y de cobro por bus quedan listos.
                      </p>
                    </div>
                  </div>
                  {onOpenMakeTab && (
                    <button
                      type="button"
                      onClick={onOpenMakeTab}
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                    >
                      <Activity className="h-3.5 w-3.5" />
                      <span>Consola Make y Bots</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-xs font-bold text-zinc-700">
                      Webhook de Automatización (Make / n8n / Zapier)
                    </span>
                    <input
                      type="url"
                      value={automationWebhookInput}
                      onChange={(e) => setAutomationWebhookInput(e.target.value)}
                      placeholder="https://hook.us1.make.com/..."
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-xs text-zinc-900"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-bold text-zinc-700">
                      Token Secreto Webhook {makeStatus?.hasSecret ? '(Configurado)' : '(Opcional)'}
                    </span>
                    <input
                      type="password"
                      value={automationSecretInput}
                      onChange={(e) => setAutomationSecretInput(e.target.value)}
                      placeholder={
                        makeStatus?.hasSecret
                          ? 'Dejar vacío para mantener el secreto actual'
                          : 'Header x-krono-secret'
                      }
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-xs text-zinc-900"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <label className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 font-semibold text-zinc-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoSendBilling}
                      onChange={(e) => setAutoSendBilling(e.target.checked)}
                      className="h-4 w-4 rounded border-zinc-300"
                    />
                    <span>Eventos de Facturación y Buses</span>
                  </label>
                  <label className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 font-semibold text-zinc-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoSendGarita}
                      onChange={(e) => setAutoSendGarita(e.target.checked)}
                      className="h-4 w-4 rounded border-zinc-300"
                    />
                    <span>Garita Sellada Automática</span>
                  </label>
                  <label className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 font-semibold text-zinc-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoSendCritical}
                      onChange={(e) => setAutoSendCritical(e.target.checked)}
                      className="h-4 w-4 rounded border-zinc-300"
                    />
                    <span>Alertas Críticas de Seguridad</span>
                  </label>
                </div>

                {/* Dominio Público y Contacto Proveedor */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-zinc-100">
                  <label className="sm:col-span-2 block">
                    <span className="text-xs font-bold text-zinc-700 inline-flex items-center gap-1">
                      <Globe className="h-3.5 w-3.5 text-zinc-500" />
                      <span>Dominio Público (Render / Hosting)</span>
                    </span>
                    <input
                      type="url"
                      value={publicDomainInput}
                      onChange={(e) => setPublicDomainInput(e.target.value)}
                      placeholder="https://kronos-flotas.onrender.com"
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-xs text-zinc-900"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-bold text-zinc-700">WhatsApp Proveedor</span>
                    <input
                      type="tel"
                      value={providerWhatsappInput}
                      onChange={(e) => setProviderWhatsappInput(e.target.value)}
                      placeholder="9XXXXXXXX"
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-xs text-zinc-900"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-bold text-zinc-700">Nombre / Correo Soporte</span>
                    <input
                      type="text"
                      value={providerNameInput}
                      onChange={(e) => setProviderNameInput(e.target.value)}
                      placeholder="Proveedor KRONOS"
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 px-3 text-xs text-zinc-900"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] text-zinc-500 font-mono">
                    Endpoint entrante disponible: <code className="text-zinc-800">/api/bot/inbound</code>
                  </div>
                  <button
                    type="submit"
                    disabled={savingAutomation || !isOnline}
                    className="min-h-[40px] rounded-xl bg-zinc-900 px-4 py-2 text-xs font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50"
                  >
                    {savingAutomation ? 'Guardando...' : 'Guardar Automatización y Dominio'}
                  </button>
                </div>
              </form>

              {/* Contratos JSON de Eventos para Automatización Futura */}
              <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-3">
                <div>
                  <h3 className="text-sm font-extrabold text-zinc-950">
                    Eventos Preparados para Automatización Futura
                  </h3>
                  <p className="text-xs text-zinc-600">
                    Cada evento envía un JSON uniforme listo para facturación automática, WhatsApp o CRM.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {AUTOMATION_EVENTS.map((item) => (
                    <div
                      key={item.event}
                      className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="font-mono text-xs font-extrabold text-zinc-950">
                            {item.event}
                          </div>
                          <div className="text-[11px] font-bold text-zinc-600">{item.title}</div>
                        </div>
                        {onDispatchAutomation && (
                          <button
                            type="button"
                            disabled={testingEvent === item.event || !isOnline}
                            onClick={() => void handleTestAutomationEvent(item.event, item.sample)}
                            className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 text-[11px] font-bold text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
                          >
                            <Send className="h-3 w-3" />
                            <span>{testingEvent === item.event ? '...' : 'Probar'}</span>
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-600">{item.description}</p>
                      <pre className="overflow-x-auto rounded-lg bg-zinc-950 p-2 font-mono text-[10px] text-emerald-300">
                        {JSON.stringify(item.sample, null, 2)}
                      </pre>
                    </div>
                  ))}
                </div>

                {makeStatus?.recentLogs && makeStatus.recentLogs.length > 0 && (
                  <div className="pt-2 border-t border-zinc-100 space-y-1.5">
                    <div className="text-xs font-bold text-zinc-700">Últimos envíos de Webhook</div>
                    <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 overflow-hidden text-xs">
                      {makeStatus.recentLogs.slice(0, 5).map((log) => (
                        <div
                          key={log.id}
                          className="px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <span className="font-mono font-bold text-zinc-900">{log.event}</span>
                          <span
                            className={`font-mono text-[11px] font-bold ${
                              log.delivered ? 'text-emerald-700' : 'text-red-600'
                            }`}
                          >
                            {log.delivered
                              ? `OK ${log.httpStatus || 200}`
                              : log.error || 'Error'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* ApisPeru RENIEC (Solo Creador) */}
              <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-extrabold text-zinc-950">
                      ApisPeru RENIEC y Caché Global
                    </h3>
                    <p className="text-xs text-zinc-600">
                      Caché local: <strong className="font-mono">{cachedDniCount}</strong> DNIs · Estado:{' '}
                      <strong className={apisperuConfigured ? 'text-emerald-700' : 'text-amber-700'}>
                        {apisperuConfigured === null
                          ? 'Verificando...'
                          : apisperuConfigured
                          ? 'Token Activo'
                          : 'Pendiente en .env'}
                      </strong>
                    </p>
                  </div>

                  <form onSubmit={handleTestApisPeru} className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={8}
                      value={testDni}
                      onChange={(e) => setTestDni(e.target.value.replace(/\D/g, ''))}
                      placeholder="DNI 8 dígitos"
                      className="min-h-[38px] w-40 rounded-xl border border-zinc-300 px-3 font-mono text-xs"
                    />
                    <button
                      type="submit"
                      disabled={testingApi || testDni.length !== 8}
                      className="min-h-[38px] rounded-xl bg-zinc-900 px-3.5 text-xs font-bold text-white hover:bg-zinc-800 disabled:opacity-50"
                    >
                      {testingApi ? 'Probando...' : 'Probar ApisPeru'}
                    </button>
                  </form>
                </div>

                {testResult && (
                  <div
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                      testResult.ok
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-red-200 bg-red-50 text-red-900'
                    }`}
                  >
                    {testResult.text}
                  </div>
                )}
              </div>
            </>
          )}

          {/* Sincronización en la Nube, Enlaces PWA y Respaldo */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <KronosLogoMark className="h-11 w-11 rounded-xl border border-zinc-200" />
                <div>
                  <h2 className="text-sm sm:text-base font-extrabold text-zinc-950">
                    Sincronización Nube y App Instalable
                  </h2>
                  <p className="text-xs text-zinc-600">
                    {isInstalled
                      ? 'Aplicación instalada en modo pantalla completa.'
                      : isIOS
                      ? 'Safari → Compartir → Agregar a inicio para instalar sin barra.'
                      : 'Instala KRONOS en tu celular o PC con caché offline automática.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isInstallable && !isInstalled && (
                  <button
                    type="button"
                    onClick={install}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-emerald-700"
                  >
                    <Download className="h-4 w-4" />
                    <span>Instalar App</span>
                  </button>
                )}
                <a
                  href={appOriginUrl || '/'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                >
                  <Smartphone className="h-4 w-4 text-emerald-600" />
                  <span>Abrir PWA</span>
                </a>
              </div>
            </div>

            {/* Enlaces de Acceso (solo Creador o Empresa) */}
            {(isCreator || isEmpresaOwner) && (
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-zinc-800">Enlace para Conductores:</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="break-all rounded bg-white border border-zinc-200 px-2 py-1 font-mono text-[11px] text-zinc-900">
                      {choferShareUrl}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopyAppUrl}
                      className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 text-[11px] font-bold text-zinc-800"
                    >
                      {copiedAppUrl ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedAppUrl ? 'Copiado' : 'Copiar'}</span>
                    </button>
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(
                        `Instala KRONOS Conductores:\n${choferShareUrl}`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[32px] inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-[11px] font-bold text-white"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>WhatsApp</span>
                    </a>
                  </div>
                </div>

                {isCreator && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-200">
                    <span className="font-bold text-zinc-800">Enlace para Empresas Compradoras:</span>
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="break-all rounded bg-white border border-zinc-200 px-2 py-1 font-mono text-[11px] text-zinc-900">
                        {empresaShareUrl}
                      </code>
                      <button
                        type="button"
                        onClick={handleCopyEmpresaUrl}
                        className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 text-[11px] font-bold text-zinc-800"
                      >
                        {copiedEmpresaUrl ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                        <span>{copiedEmpresaUrl ? 'Copiado' : 'Copiar'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {isCreator && onPrivatePreview && (
                  <p className="text-[11px] text-amber-800 pt-1">
                    Si estás en vista previa privada, configura un Dominio Público arriba para compartir e instalar la app móvil sin restricciones.
                  </p>
                )}
              </div>
            )}

            {/* Estado de Transferencia */}
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 py-2.5 px-2">
                <div className="text-[11px] text-zinc-500">Pendientes</div>
                <div
                  className={`font-mono text-base font-extrabold tabular-nums ${
                    pendingSyncCount > 0 ? 'text-amber-700' : 'text-emerald-700'
                  }`}
                >
                  {pendingSyncCount}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 py-2.5 px-2">
                <div className="text-[11px] text-zinc-500">Registros</div>
                <div className="font-mono text-base font-extrabold tabular-nums text-zinc-950">
                  {totalRecordsCount}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 py-2.5 px-2">
                <div className="text-[11px] text-zinc-500">DNIs Offline</div>
                <div className="font-mono text-base font-extrabold tabular-nums text-zinc-950">
                  {cachedDniCount}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-100">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSheetConfig({
                      ...sheetConfig,
                      autoSyncOnScan: !sheetConfig.autoSyncOnScan,
                    })
                  }
                  className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-bold ${
                    sheetConfig.autoSyncOnScan
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                      : 'border-amber-300 bg-amber-50 text-amber-950'
                  }`}
                >
                  {sheetConfig.autoSyncOnScan ? 'Sync Auto: ACTIVADO' : 'Solo Offline (Pausado)'}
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
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  <CloudUpload className="h-3.5 w-3.5" />
                  <span>{transferringData ? 'Sincronizando...' : `Sincronizar (${pendingSyncCount})`}</span>
                </button>
              </div>

              {(isCreator || isEmpresaOwner) && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onExportOfflineBackup}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                  >
                    <HardDriveDownload className="h-3.5 w-3.5" />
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
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Cargar</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
