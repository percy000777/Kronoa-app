import React, {useEffect, useMemo, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  ArrowUpRight,
  Building2,
  Bus,
  Check,
  Edit3,
  Layers,
  Lock,
  LogOut,
  Package,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_PLATFORM_SETTINGS,
  DEFAULT_PRICING_PACKAGES,
  computePackageBillingSummary,
  updateCompanyOwnerProfile,
} from '../services/firebaseDb';
import {readGaritaAlertHour, writeGaritaAlertHour} from '../utils/operationalDate';
import type {
  AccessGrant,
  BusUnit,
  CompanyLicense,
  DriverInvite,
  DriverLicense,
  LicenseStatusInfo,
  MakeIntegrationStatus,
  OwnerDesignation,
  PaymentRequest,
  PendingConfirmation,
  PlatformSettingsConfig,
  PlanQuotaStatus,
  PricingPackage,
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
import {ConfigEmpresaPlansSection} from './ConfigEmpresaPlansSection';
import {ConfigFleetSecuritySection} from './ConfigFleetSecuritySection';
import {ConfigPricingCatalogSection} from './ConfigPricingCatalogSection';
import {ConfigSystemSection} from './ConfigSystemSection';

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
  const [section, setSection] = useState<SettingsSection>(initialSection);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  // Estados de sesión, salud API y enlaces compartibles
  const [apisperuConfigured, setApisPeruConfigured] = useState<boolean | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [detectedSharedUrl, setDetectedSharedUrl] = useState('');
  const [detectedCustomUrl, setDetectedCustomUrl] = useState('');
  const [twaConfigured, setTwaConfigured] = useState<boolean | null>(null);
  const [twaPackage, setTwaPackage] = useState('com.kronos.flotas');

  // Filtro de flota para Creador
  const [fleetFilterOwner, setFleetFilterOwner] = useState<string>('ALL');
  const [fleetSearch, setFleetSearch] = useState('');

  // Datos de empresa y garita para el dueño
  const [companyNameInput, setCompanyNameInput] = useState(
    activeCompany?.companyName || activeBus?.clientCompany || ''
  );
  const [companyRucInput, setCompanyRucInput] = useState(
    activeCompany?.ruc || activeBus?.companyRuc || ''
  );
  const [ownerNameInput, setOwnerNameInput] = useState(
    activeCompany?.ownerName || user?.displayName || ''
  );
  const [ownerPhoneInput, setOwnerPhoneInput] = useState(
    activeCompany?.ownerPhone || sheetConfig.whatsappOwnerPhone || ''
  );
  const [garitaPhoneInput, setGaritaPhoneInput] = useState(
    sheetConfig.whatsappGaritaPhone || ''
  );
  const [garitaAlertHourInput, setGaritaAlertHourInput] = useState(() =>
    readGaritaAlertHour(activeCompany?.id)
  );
  const [savingCompanyProfile, setSavingCompanyProfile] = useState(false);
  const [companyProfileSaved, setCompanyProfileSaved] = useState<string | null>(null);

  useEffect(() => {
    setCompanyNameInput(activeCompany?.companyName || activeBus?.clientCompany || '');
    setCompanyRucInput(activeCompany?.ruc || activeBus?.companyRuc || '');
    setOwnerNameInput(activeCompany?.ownerName || user?.displayName || '');
    setOwnerPhoneInput(activeCompany?.ownerPhone || sheetConfig.whatsappOwnerPhone || '');
  }, [
    activeCompany?.id,
    activeCompany?.companyName,
    activeCompany?.ruc,
    activeCompany?.ownerName,
    activeCompany?.ownerPhone,
    activeBus?.clientCompany,
    activeBus?.companyRuc,
    user?.displayName,
    sheetConfig.whatsappOwnerPhone,
  ]);

  useEffect(() => {
    setGaritaPhoneInput(sheetConfig.whatsappGaritaPhone || '');
  }, [sheetConfig.whatsappGaritaPhone]);

  useEffect(() => {
    setGaritaAlertHourInput(readGaritaAlertHour(activeCompany?.id));
  }, [activeCompany?.id]);

  const handleSaveCompanyAndGarita = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCompany = companyNameInput.trim();
    const cleanOwner = ownerNameInput.trim();
    const cleanRuc = companyRucInput.replace(/[^0-9A-Za-z-]/g, '').slice(0, 20);
    const cleanOwnerPhone = ownerPhoneInput.trim().slice(0, 24);
    const cleanGaritaPhone = garitaPhoneInput.trim().slice(0, 24);

    if (cleanCompany.length < 2) {
      onNotify?.('Ingresa el nombre de tu empresa (mínimo 2 caracteres).', 'err');
      return;
    }
    if (!cleanOwner) {
      onNotify?.('Ingresa el nombre del responsable o dueño.', 'err');
      return;
    }

    setSavingCompanyProfile(true);
    setCompanyProfileSaved(null);
    try {
      const normalizedHour = writeGaritaAlertHour(activeCompany?.id, garitaAlertHourInput);
      setGaritaAlertHourInput(normalizedHour);

      onUpdateSheetConfig({
        ...sheetConfig,
        whatsappOwnerPhone: cleanOwnerPhone,
        whatsappGaritaPhone: cleanGaritaPhone,
      });

      if (activeCompany && isOnline) {
        await updateCompanyOwnerProfile({
          company: activeCompany,
          companyName: cleanCompany,
          ruc: cleanRuc,
          ownerName: cleanOwner,
          ownerPhone: cleanOwnerPhone,
        });
      }

      const msg =
        activeCompany && !isOnline
          ? 'Datos de garita guardados localmente. Conéctate para sincronizar el nombre/RUC en la nube.'
          : 'Datos de empresa y garita guardados correctamente.';
      setCompanyProfileSaved(msg);
      onNotify?.(msg, 'ok');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'No se pudieron guardar los datos de empresa.',
        'err'
      );
    } finally {
      setSavingCompanyProfile(false);
    }
  };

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
                  ? 'Administra buses, conductores, datos de empresa y garita.'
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
            <SlidersHorizontal className="h-4 w-4 shrink-0" />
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
                  className="min-h-[44px] rounded-xl px-3 text-sm font-bold text-emerald-700 hover:bg-emerald-50 hover:text-emerald-900 underline underline-offset-2"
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

          {/* Datos de Empresa y Garita (Dueño) */}
          {isEmpresaOwner && (
            <form
              onSubmit={handleSaveCompanyAndGarita}
              className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-emerald-400">
                  <Building2 className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-extrabold text-zinc-950">
                    Datos de Empresa y Garita
                  </h2>
                  <p className="text-sm text-zinc-600">
                    Actualiza los datos fiscales de tu empresa, teléfonos de WhatsApp y hora límite
                    para alertas de garita en Resumen.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <label className="block">
                  <span className="text-xs font-bold text-zinc-700">Nombre de Empresa</span>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    value={companyNameInput}
                    onChange={(e) => setCompanyNameInput(e.target.value)}
                    placeholder="Ej. Transportes Los Andes S.A.C."
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 text-sm text-zinc-950 focus:border-zinc-900 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-bold text-zinc-700">RUC (Opcional)</span>
                  <input
                    type="text"
                    maxLength={20}
                    value={companyRucInput}
                    onChange={(e) => setCompanyRucInput(e.target.value)}
                    placeholder="20XXXXXXXXX"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-sm text-zinc-950 focus:border-zinc-900 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-bold text-zinc-700">Nombre del Dueño</span>
                  <input
                    type="text"
                    required
                    minLength={1}
                    maxLength={80}
                    value={ownerNameInput}
                    onChange={(e) => setOwnerNameInput(e.target.value)}
                    placeholder="Nombre del responsable"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 text-sm text-zinc-950 focus:border-zinc-900 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-bold text-zinc-700">
                    WhatsApp Dueño / Alertas
                  </span>
                  <input
                    type="tel"
                    maxLength={24}
                    value={ownerPhoneInput}
                    onChange={(e) => setOwnerPhoneInput(e.target.value)}
                    placeholder="9XXXXXXXX"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-sm text-zinc-950 focus:border-zinc-900 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-bold text-zinc-700">
                    WhatsApp Control de Garita
                  </span>
                  <input
                    type="tel"
                    maxLength={24}
                    value={garitaPhoneInput}
                    onChange={(e) => setGaritaPhoneInput(e.target.value)}
                    placeholder="9XXXXXXXX"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-sm text-zinc-950 focus:border-zinc-900 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-bold text-zinc-700">
                    Alerta garita sin firmar desde (Lima)
                  </span>
                  <input
                    type="time"
                    value={garitaAlertHourInput}
                    onChange={(e) => setGaritaAlertHourInput(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-sm font-bold text-zinc-950 focus:border-zinc-900 focus:outline-none"
                  />
                </label>
              </div>

              {companyProfileSaved && (
                <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-emerald-700">
                  <Check className="h-4 w-4 shrink-0" />
                  <span>{companyProfileSaved}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="submit"
                  disabled={savingCompanyProfile}
                  className="min-h-[48px] w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-zinc-900 px-5 py-2 text-sm font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  <span>
                    {savingCompanyProfile ? 'Guardando...' : 'Guardar Datos de Empresa y Garita'}
                  </span>
                </button>
              </div>
            </form>
          )}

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
          <ConfigFleetSecuritySection
            role={role}
            canSwitchRole={canSwitchRole}
            onChangeRole={onChangeRole}
            isAdmin={isAdmin}
            isCreator={isCreator}
            isCreatorOrOwner={isCreatorOrOwner}
            isOnline={isOnline}
            unlockedPinLevel={unlockedPinLevel}
            onPinUnlockChange={onPinUnlockChange}
            buses={buses}
            activeBus={activeBus}
            onNotify={onNotify}
          />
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
            <ConfigEmpresaPlansSection
              user={user}
              isOnline={isOnline}
              activeBus={activeBus}
              activeBusesCount={buses.length}
              activeCompany={activeCompany}
              myDriverLicense={myDriverLicense}
              myPayments={myPayments}
              quotaStatus={quotaStatus}
              licenseStatus={licenseStatus}
              activeCatalog={activeCatalog}
              platformSettings={platformSettings}
              myBillingSummary={myBillingSummary}
              requestingRenewal={requestingRenewal}
              onRequestPlanRenewal={onRequestPlanRenewal}
              onNotify={onNotify}
            />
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
              adminEmail={adminEmail}
              isOnline={isOnline}
              cachedDniCount={cachedDniCount}
              apisperuConfigured={apisperuConfigured}
              platformSettings={platformSettings}
              onOpenMakeTab={onOpenMakeTab}
              onNotify={onNotify}
            />
          )}

          <ConfigSystemSection
            isCreator={isCreator}
            isEmpresaOwner={isEmpresaOwner}
            isOnline={isOnline}
            pendingSyncCount={pendingSyncCount}
            totalRecordsCount={totalRecordsCount}
            cachedDniCount={cachedDniCount}
            appOriginUrl={appOriginUrl}
            customPublicUrl={platformSettings.publicAppUrl || detectedCustomUrl}
            choferShareUrl={choferShareUrl}
            empresaShareUrl={empresaShareUrl}
            onPrivatePreview={onPrivatePreview}
            twaConfigured={twaConfigured}
            twaPackage={twaPackage}
            sheetConfig={sheetConfig}
            onUpdateSheetConfig={onUpdateSheetConfig}
            onActivateOnlineTransfer={onActivateOnlineTransfer}
            onExportOfflineBackup={onExportOfflineBackup}
            onImportOfflineBackup={onImportOfflineBackup}
          />
        </div>
      )}
    </div>
  );
};
