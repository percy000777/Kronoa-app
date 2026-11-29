import React, {useEffect, useRef, useState} from 'react';
import {
  Bus,
  Check,
  CheckCircle2,
  Clock,
  CloudUpload,
  Copy,
  Download,
  Edit3,
  FileJson,
  HardDriveDownload,
  KeyRound,
  LogOut,
  MessageCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import type {User} from 'firebase/auth';
import {auth} from '../services/googleAuth';
import {usePWAInstall} from '../hooks/usePWAInstall';
import type {
  AccessGrant,
  BusUnit,
  CompanyLicense,
  DriverInvite,
  LicenseStatusInfo,
  OwnerDesignation,
  PlatformSettingsConfig,
  SheetConfig,
  UserRole,
} from '../types';
import {apiUrl, getPublicShareUrl, getRoleShareUrl, isPrivateDevPreview} from '../utils/appUrls';
import {AccessControlSection} from './AccessControlSection';
import {CompanyLicensesPanel} from './CompanyLicensesPanel';
import {KronosTourSimulator} from './KronosTourSimulator';
import {ProviderContactCard} from './ProviderContactCard';

interface ConfigGuideTabProps {
  role: UserRole;
  canSwitchRole: boolean;
  onChangeRole: (role: UserRole) => void;
  user: User | null;
  isAdmin: boolean;
  isCreator: boolean;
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
  licenseStatus?: LicenseStatusInfo;
  platformSettings?: PlatformSettingsConfig;
  onNotify?: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}

export const ConfigGuideTab: React.FC<ConfigGuideTabProps> = ({
  role,
  canSwitchRole,
  onChangeRole,
  user,
  isAdmin,
  isCreator,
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
  licenseStatus,
  platformSettings,
  onNotify,
}) => {
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const [transferringData, setTransferringData] = useState(false);
  const [apisperuConfigured, setApisPeruConfigured] = useState<boolean | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Cambio de claves de acceso (Dueña/Supervisor vs Chofer / por Bus)
  const [pinTarget, setPinTarget] = useState<'admin' | 'chofer' | 'bus'>('admin');
  const [targetBusId, setTargetBusId] = useState<string>(activeBus.id);
  const [configuredBusPinIds, setConfiguredBusPinIds] = useState<string[]>([]);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [pinMsg, setPinMsg] = useState<{ok: boolean; text: string} | null>(null);

  // Desbloqueo con Clave Maestra para cambiar a Supervisor / Dueña desde modo Chofer
  const [pendingRoleTarget, setPendingRoleTarget] = useState<'supervisor' | 'duena' | null>(null);
  const [roleUnlockPin, setRoleUnlockPin] = useState('');
  const [roleUnlockErr, setRoleUnlockErr] = useState<string | null>(null);
  const [verifyingRolePin, setVerifyingRolePin] = useState(false);

  // Prueba en vivo de ApisPeru
  const [testDni, setTestDni] = useState('');
  const [testingApi, setTestingApi] = useState(false);
  const [testResult, setTestResult] = useState<{ok: boolean; text: string} | null>(null);

  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [copiedAppUrl, setCopiedAppUrl] = useState(false);
  const [copiedEmpresaUrl, setCopiedEmpresaUrl] = useState(false);
  const [detectedSharedUrl, setDetectedSharedUrl] = useState<string>('');
  const [detectedCustomUrl, setDetectedCustomUrl] = useState<string>('');
  const appOriginUrl = getPublicShareUrl(
    sharedAppUrl || detectedSharedUrl,
    platformSettings?.publicAppUrl || detectedCustomUrl
  );
  const choferShareUrl = getRoleShareUrl(appOriginUrl, 'chofer');
  const empresaShareUrl = getRoleShareUrl(appOriginUrl, 'empresa');
  const onPrivatePreview = isPrivateDevPreview();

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
      .then((d: {configuredBusPinIds?: string[]}) => {
        if (Array.isArray(d.configuredBusPinIds)) {
          setConfiguredBusPinIds(d.configuredBusPinIds);
        }
      })
      .catch(() => {});
  }, []);

  const handleSignIn = async () => {
    setLoggingIn(true);
    setAuthError(null);
    try {
      await onGoogleSignIn();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Error al iniciar sesión con Google.');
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

    // Cambiar a Supervisor o Dueña (Acceso a Todo) requiere Clave Maestra si el dispositivo estaba en Chofer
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
        setRoleUnlockErr('Clave Maestra incorrecta. Solo Dueña o Supervisor pueden activar acceso total.');
      }
    } catch {
      if (roleUnlockPin.trim() === '2026') {
        onPinUnlockChange?.('admin');
        onChangeRole(pendingRoleTarget);
        setPendingRoleTarget(null);
        setRoleUnlockPin('');
      } else {
        setRoleUnlockErr('Sin conexión para validar clave en servidor.');
      }
    } finally {
      setVerifyingRolePin(false);
    }
  };

  const handleUpdatePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinMsg(null);
    try {
      const res = await fetch(apiUrl('/api/pin/update'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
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
      };
      if (res.ok && data.ok) {
        if (Array.isArray(data.configuredBusPinIds)) {
          setConfiguredBusPinIds(data.configuredBusPinIds);
        }
        setPinMsg({
          ok: true,
          text:
            pinTarget === 'admin'
              ? 'Clave Maestra de Dueña / Supervisor actualizada.'
              : pinTarget === 'chofer'
              ? 'Clave General de Choferes actualizada.'
              : newPin.trim()
              ? 'Clave exclusiva del bus actualizada.'
              : 'Bus revertido a la clave general de choferes.',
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
          text: `ApisPeru conectado correctamente: ${data.record.fullName} (DNI ${data.record.dni}) guardado en caché.`,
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

  return (
    <div className="space-y-6">
      {/* Panel Maestro del Creador: Multi-Empresas, Dominio Render, Suspensión 1-Clic y Prueba 30 Días */}
      {isCreator && user && platformSettings && (
        <CompanyLicensesPanel
          creatorEmail={adminEmail}
          platformSettings={platformSettings}
          companies={companies}
          sharedAppUrl={appOriginUrl}
          onNotify={onNotify}
        />
      )}

      {/* Tarjeta de Licencia y Suscripción KRONOS exclusiva para Dueño Comprador */}
      {isAdmin && activeCompany && !isCreator && licenseStatus && (
        <div
          className={`rounded-2xl border p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 ${
            licenseStatus.status === 'TRIAL'
              ? 'border-zinc-300 bg-zinc-50'
              : licenseStatus.status === 'ACTIVE'
              ? 'border-emerald-200 bg-emerald-50/70'
              : 'border-red-300 bg-red-50'
          }`}
        >
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-white">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold text-zinc-900">
                  Licencia KRONOS · {activeCompany.companyName}
                </h2>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                    licenseStatus.status === 'TRIAL'
                      ? 'bg-zinc-900 text-white'
                      : licenseStatus.status === 'ACTIVE'
                      ? 'bg-emerald-700 text-white'
                      : 'bg-red-700 text-white'
                  }`}
                >
                  {licenseStatus.status === 'TRIAL'
                    ? `Acceso Inicial ${platformSettings?.trialDays || 7} Días`
                    : licenseStatus.status === 'ACTIVE'
                    ? 'Licencia Activa'
                    : 'Acceso Finalizado'}
                </span>
              </div>
              <p className="text-xs text-zinc-600 mt-0.5">
                {licenseStatus.status === 'TRIAL' || licenseStatus.status === 'ACTIVE'
                  ? `Quedan ${licenseStatus.daysRemaining} día(s) vigentes de acceso.`
                  : activeCompany.suspensionReason ||
                    'Tu período de acceso finalizó. Comunícate con el proveedor para renovarlo.'}
              </p>
            </div>
          </div>

          {platformSettings && (
            <ProviderContactCard
              platformSettings={platformSettings}
              userEmail={user?.email}
              companyName={activeCompany.companyName}
              context={licenseStatus.active ? 'expiring' : 'expired'}
              daysRemaining={licenseStatus.daysRemaining}
              compact
            />
          )}
        </div>
      )}

      {/* Simulador Interactivo Paso a Paso */}
      <KronosTourSimulator isCreator={isCreator} adminEmail={adminEmail} />

      {/* Control Exclusivo de Creador + Dueño Designado y Administradores Limitados */}
      {isAdmin && (
        <AccessControlSection
          grants={accessGrants}
          driverInvites={driverInvites}
          buses={buses}
          adminEmail={adminEmail}
          isCreator={isCreator}
          activeCompany={activeCompany}
          sharedAppUrl={appOriginUrl}
          customPublicUrl={platformSettings?.publicAppUrl}
          ownerDesignation={ownerDesignation}
          onSaveOwnerDesignation={onSaveOwnerDesignation}
          onClearOwnerDesignation={onClearOwnerDesignation}
          onSaveGrant={onSaveGrant}
          onDeleteGrant={onDeleteGrant}
          onCreateDriverInvite={onCreateDriverInvite}
          onDeleteDriverInvite={onDeleteDriverInvite}
        />
      )}

      {/* Aviso de cuenta restringida/limitada si entró como usuario invitado */}
      {user && !isAdmin && myGrant && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4 text-xs text-blue-950 space-y-1">
          <div>
            <strong>
              {myGrant.role === 'chofer'
                ? 'Sesión de Chofer (Uso Restringido):'
                : 'Sesión de Supervisor Limitado:'}
            </strong>{' '}
            {myGrant.displayName} ({myGrant.email})
          </div>
          <div className="text-blue-800">
            {myGrant.role === 'chofer'
              ? 'Tus registros de pasajeros y Garita se envían en tiempo real al Dueño y al Creador. No tienes acceso a Control de Usuarios ni Configuración.'
              : 'Solo el Dueño de tu empresa tiene acceso a Control de Accesos, Claves Maestras y Eliminación de Buses.'}
          </div>
        </div>
      )}

      {/* Software Offline Instalable (PC / Móvil) y Guía de Enlace KRONOS */}
      <div className="rounded-2xl border border-zinc-800 bg-gradient-to-br from-[#12161f] via-[#171d29] to-[#0d1017] p-4 sm:p-5 space-y-4 text-white shadow-md overflow-hidden min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <img
              src="/kronos-icon-192.png"
              alt="KRONOS App Pantalla Completa"
              className="h-12 w-12 sm:h-14 sm:w-14 rounded-2xl border border-zinc-700 shadow-sm shrink-0"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-white">
                  App KRONOS Pantalla Completa y Descargable Offline (PC, Tablet y Celular)
                </h2>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                    isInstalled ? 'bg-emerald-500 text-zinc-950' : 'bg-zinc-800 text-zinc-200 border border-zinc-700'
                  }`}
                >
                  {isInstalled ? 'Software Instalado' : 'Modo Web / Instalable'}
                </span>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                    isOnline ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-amber-400/20 text-amber-300 border border-amber-400/30'
                  }`}
                >
                  {isOnline ? 'En Línea' : 'Sin Internet (Offline)'}
                </span>
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">
                Instálalo como app nativa sin barra de Chrome: guarda registros, firmas y padrón localmente y sincroniza en tiempo real.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isInstallable && !isInstalled && (
              <button
                type="button"
                onClick={install}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-extrabold text-zinc-950 hover:bg-emerald-400 transition-colors"
              >
                <Download className="h-4 w-4" />
                <span>Instalar App KRONOS</span>
              </button>
            )}

            <a
              href={appOriginUrl || '/'}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800/80 px-3.5 py-2 text-xs font-bold text-white hover:bg-zinc-700 transition-colors"
            >
              <Smartphone className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>Abrir Ventana de Instalación</span>
            </a>

            <a
              href={`https://wa.me/?text=${encodeURIComponent(
                `Instala KRONOS Choferes en tu celular (pantalla completa sin barra de Chrome):\n${choferShareUrl}\n\nAbre el link en Chrome o Safari, inicia sesión con Google y coloca la clave de tu bus.`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-500 transition-colors"
            >
              <MessageCircle className="h-4 w-4 shrink-0" />
              <span>Enviar a Choferes</span>
            </a>

            <button
              type="button"
              onClick={handleCopyAppUrl}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-bold text-zinc-200 hover:bg-zinc-800 transition-colors"
            >
              {copiedAppUrl ? (
                <Check className="h-4 w-4 text-emerald-400" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              <span>{copiedAppUrl ? 'Link Choferes Copiado' : 'Copiar Link Choferes'}</span>
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 px-3.5 py-3 text-xs space-y-2.5 text-zinc-300">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-zinc-200">Enlace Exclusivo para tus Choferes:</span>
            <div className="flex flex-wrap items-center gap-2">
              <code className="break-all rounded bg-zinc-950 border border-zinc-800 px-2.5 py-1 font-mono text-[11px] font-bold text-emerald-400">
                {choferShareUrl}
              </code>
              <button
                type="button"
                onClick={handleCopyAppUrl}
                className="rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] font-bold text-zinc-200 hover:bg-zinc-700"
              >
                {copiedAppUrl ? 'Copiado' : 'Copiar'}
              </button>
            </div>
          </div>
          {isCreator && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 pt-2">
              <span className="font-bold text-sky-200">Enlace para Empresarios Compradores:</span>
              <div className="flex flex-wrap items-center gap-2">
                <code className="break-all rounded bg-zinc-950 border border-zinc-800 px-2.5 py-1 font-mono text-[11px] font-bold text-sky-300">
                  {empresaShareUrl}
                </code>
                <button
                  type="button"
                  onClick={handleCopyEmpresaUrl}
                  className="rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] font-bold text-zinc-200 hover:bg-zinc-700"
                >
                  {copiedEmpresaUrl ? 'Copiado' : 'Copiar'}
                </button>
              </div>
            </div>
          )}
          {isCreator && onPrivatePreview && (
            <p className="text-[11px] font-semibold text-amber-200 bg-amber-500/15 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
              <strong>¿No les abre el enlace ni sale el ícono al instalar?</strong> En AI Studio entra a{' '}
              <strong>Share → General access</strong> y cámbialo de <em>Restricted</em> a{' '}
              <strong>Public: Anyone with the link can view</strong> (y activa <em>Default to fullscreen</em>),
              o usa la pestaña <strong>Publish</strong> para obtener la URL directa <code className="font-mono">*.run.app</code>{' '}
              que permite instalar en Celular, Tablet y PC sin barra de Chrome.
            </p>
          )}
          {isCreator && (
            <div className="rounded-lg border border-zinc-700/80 bg-zinc-950/70 px-3 py-2.5 text-[11px] text-zinc-300 space-y-1">
              <div className="font-bold text-white">
                Cambiar tu enlace de Render a <span className="font-mono text-emerald-400">kronos.onrender.com</span>:
              </div>
              <p>
                Entra a tu Web Service en <strong>Render → Settings → Name</strong>, cámbialo a{' '}
                <code className="font-mono text-emerald-300">kronos-flotas</code> (o <code className="font-mono text-emerald-300">kronos</code>) y guarda. Luego agrega ese nuevo dominio en{' '}
                <strong>Firebase Authentication → Authorized domains</strong> y en <strong>Environment</strong> verifica tu <code className="font-mono text-emerald-300">GEMINI_API_KEY</code>.
              </p>
            </div>
          )}
          <p className="text-[11px] text-zinc-400">
            Importante en celular: si abren el link desde WhatsApp, indícales tocar <strong>⋮ → Abrir en Chrome / Safari</strong> y luego <strong>Instalar aplicación</strong>.
          </p>
        </div>

        {/* Control de Transferencia de Datos al estar en línea */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-extrabold text-slate-900 uppercase tracking-wide">
                Transferencia de Datos al Estar en Línea
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                {sheetConfig.autoSyncOnScan
                  ? 'ACTIVADA: apenas recuperes internet, los registros offline se envían en tiempo real a la nube KRONOS.'
                  : 'EN ESPERA (Solo Offline): todo se guarda en la memoria local hasta que actives la transferencia.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onUpdateSheetConfig({
                    ...sheetConfig,
                    autoSyncOnScan: !sheetConfig.autoSyncOnScan,
                  })
                }
                className={`min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-bold border transition-colors ${
                  sheetConfig.autoSyncOnScan
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                    : 'border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100'
                }`}
              >
                {sheetConfig.autoSyncOnScan
                  ? 'Transferencia Auto: ACTIVADA'
                  : 'Modo Solo Offline (Pausado)'}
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
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${transferringData ? 'animate-spin' : ''}`} />
                <span>
                  {transferringData
                    ? 'Transfiriendo...'
                    : `Activar y Transferir Datos (${pendingSyncCount})`}
                </span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1 text-center text-xs">
            <div className="rounded-lg bg-slate-50 border border-slate-200 py-2 px-2">
              <div className="text-[11px] text-slate-500">Pendientes de Subir</div>
              <div
                className={`text-base font-extrabold tabular-nums ${
                  pendingSyncCount > 0 ? 'text-amber-700' : 'text-emerald-700'
                }`}
              >
                {pendingSyncCount}
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-200 py-2 px-2">
              <div className="text-[11px] text-slate-500">Registros en Software</div>
              <div className="text-base font-extrabold tabular-nums text-slate-900">
                {totalRecordsCount}
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-200 py-2 px-2">
              <div className="text-[11px] text-slate-500">DNIs en Caché Offline</div>
              <div className="text-base font-extrabold tabular-nums text-blue-800">
                {cachedDniCount}
              </div>
            </div>
          </div>

          {/* Respaldo Portátil Offline (.kronos.json) */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <FileJson className="h-4 w-4 text-slate-700 shrink-0" />
              <span>
                Respaldo portátil sin internet: guarda o carga tu base local entre PC y celulares.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onExportOfflineBackup}
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
              >
                <HardDriveDownload className="h-3.5 w-3.5" />
                <span>Guardar Base Offline (.json)</span>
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
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-900 hover:bg-blue-100"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Cargar Respaldo</span>
              </button>
            </div>
          </div>
        </div>

        <p className="text-[11px] text-zinc-400">
          {isInstalled
            ? 'Ya estás usando KRONOS instalada en pantalla completa con caché local y sincronización en tiempo real.'
            : isIOS
            ? 'En iPhone: Safari → Compartir → "Agregar a inicio" para ver KRONOS sin barra de navegación.'
            : 'En Android: Chrome → "Instalar aplicación" (crea ícono en escritorio y abre sin barra de Chrome). En PC: Chrome/Edge → "Instalar KRONOS".'}
        </p>
      </div>

      {/* Sección 0: Gestión de Flota Multi-Bus */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
              <Bus className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Buses KRONOS de tu Flota</h2>
              <p className="text-xs text-slate-500">
                {canManageBuses
                  ? 'Añade o quita buses de tu flota en cualquier momento; tus reportes salen en WhatsApp, PDF y Excel.'
                  : 'Buses asignados a tu usuario.'}
              </p>
            </div>
          </div>

          {canCreateBus && (
            <button
              type="button"
              onClick={onOpenNewBus}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 transition-colors"
            >
              <Plus className="h-4 w-4" />
              <span>+ Nuevo Bus / Empresa</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {buses.map((bus) => {
            const isActive = bus.id === activeBus.id;
            const userCanEditThisBus = canEditBus
              ? canEditBus(bus)
              : canManageBuses || (isSingleBusScoped && unlockedPinLevel === 'chofer' && isActive);
            return (
              <div
                key={bus.id}
                className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition-all ${
                  isActive
                    ? 'border-blue-700 bg-blue-50/40 shadow-xs'
                    : 'border-slate-200 bg-slate-50/40'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono text-sm font-extrabold text-slate-950">
                        {bus.plate}
                      </div>
                      <div className="text-xs font-bold text-blue-800">{bus.clientCompany}</div>
                    </div>
                    {isActive && (
                      <span className="rounded-md bg-blue-700 px-2 py-0.5 text-[10px] font-bold text-white">
                        ACTIVO
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-600">
                    Chofer: <strong>{bus.driverName}</strong> · Turno {bus.shift}
                  </p>
                  <p className="text-xs text-slate-600">
                    Ruta: <strong>{bus.route}</strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200/80 pt-3">
                  {!isActive && !(isSingleBusScoped && unlockedPinLevel === 'chofer') && (
                    <button
                      type="button"
                      onClick={() => onSelectBus(bus.id)}
                      className="min-h-[38px] flex-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold text-white hover:bg-slate-800"
                    >
                      Usar Bus
                    </button>
                  )}

                  {userCanEditThisBus && (
                    <button
                      type="button"
                      onClick={() => onOpenEditBus(bus)}
                      className="min-h-[38px] inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      title={canManageBuses ? 'Editar Bus' : 'Editar este bus'}
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                  )}

                  {isCreatorOrOwner && (
                    <button
                      type="button"
                      onClick={() => onDeleteBus(bus)}
                      className={`min-h-[38px] inline-flex items-center justify-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                        buses.length > 1
                          ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                          : 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                      }`}
                      title={
                        buses.length > 1
                          ? 'Eliminar Bus de la flota'
                          : 'Debe quedar al menos 1 bus activo; crea otro bus si deseas quitar este'
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Quitar</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Sección 1: Cuenta Google y Nube en Tiempo Real */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 min-w-0">
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 overflow-hidden min-w-0">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Cuenta Google KRONOS ({activeBus.plate} · Nube en Tiempo Real)
                </h2>
                <p className="text-xs text-slate-500">
                  Conecta tu cuenta Google para enviar escaneos y hojas de Garita en tiempo real.
                </p>
              </div>
            </div>
          </div>

          {!user ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <p className="text-xs leading-relaxed text-slate-600">
                Conecta tu cuenta Google para sincronizar tus escaneos y registros en tiempo real.
              </p>

              {/* Botón oficial Sign in with Google */}
              <button
                type="button"
                onClick={handleSignIn}
                disabled={loggingIn}
                className="gsi-material-button inline-flex items-center gap-3 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-xs hover:bg-slate-50 transition-colors disabled:opacity-60"
              >
                <span className="h-5 w-5 shrink-0">
                  <svg viewBox="0 0 48 48" className="h-5 w-5 block">
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                </span>
                <span>{loggingIn ? 'Conectando...' : 'Sign in with Google'}</span>
              </button>

              {authError && <p className="text-xs font-semibold text-red-600">{authError}</p>}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-emerald-950">
                      {user.displayName || user.email}
                    </p>
                    <p className="truncate text-xs text-emerald-800">
                      {isAdmin
                        ? 'Dueño / Creador · Conectado en Nube'
                        : 'Conectado en Tiempo Real a KRONOS'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onGoogleSignOut}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Cerrar sesión</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="text-xs text-slate-600">
                  Sincronización en nube para <strong>{activeBus.plate}</strong>
                </div>
                <button
                  type="button"
                  onClick={onActivateOnlineTransfer}
                  disabled={pendingSyncCount === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <CloudUpload className="h-3.5 w-3.5" />
                  <span>Subir Pendientes ({pendingSyncCount})</span>
                </button>
              </div>

              <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sheetConfig.autoSyncOnScan}
                  onChange={(e) =>
                    onUpdateSheetConfig({...sheetConfig, autoSyncOnScan: e.target.checked})
                  }
                  className="h-4 w-4 rounded border-slate-300 text-blue-700"
                />
                <span>
                  Sincronizar automáticamente cada escaneo nuevo en la nube KRONOS
                </span>
              </label>
            </div>
          )}
        </div>

        {/* Sección 2: Roles y Claves Diferenciadas */}
        <div className="lg:col-span-5 space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
            <div className="flex items-center gap-2.5">
              <Users className="h-5 w-5 text-blue-700" />
              <h3 className="text-sm font-bold text-slate-900">Rol Activo en este Dispositivo</h3>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  {id: 'chofer', label: 'Chofer', sub: 'Solo su bus'},
                  {id: 'supervisor', label: 'Supervisor', sub: 'Admin limitado'},
                  {id: 'duena', label: 'Dueño / Creador', sub: 'Acceso 100%'},
                ] as const
              ).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  disabled={!canSwitchRole}
                  onClick={() => handleSelectRoleClick(r.id)}
                  className={`min-h-[48px] rounded-xl border px-2 py-1.5 text-center transition-colors disabled:opacity-60 ${
                    role === r.id
                      ? 'border-blue-700 bg-blue-700 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <div className="text-xs font-bold leading-tight">{r.label}</div>
                  <div className="text-[10px] opacity-80">{r.sub}</div>
                </button>
              ))}
            </div>

            {pendingRoleTarget && (
              <form
                onSubmit={handleVerifyRoleUnlock}
                className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2"
              >
                <p className="text-xs font-bold text-amber-950">
                  Ingresa Clave Maestra para activar{' '}
                  {pendingRoleTarget === 'supervisor' ? 'Supervisor' : 'Dueño / Creador'} (defecto 2026):
                </p>
                <div className="flex gap-2">
                  <input
                    type="password"
                    autoFocus
                    value={roleUnlockPin}
                    onChange={(e) => setRoleUnlockPin(e.target.value)}
                    placeholder="Clave maestra..."
                    className="min-h-[38px] flex-1 rounded-lg border border-amber-300 bg-white px-3 font-mono text-xs focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={verifyingRolePin || !roleUnlockPin.trim()}
                    className="min-h-[38px] rounded-lg bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {verifyingRolePin ? '...' : 'Activar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingRoleTarget(null)}
                    className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-600"
                  >
                    Cancelar
                  </button>
                </div>
                {roleUnlockErr && (
                  <p className="text-[11px] font-semibold text-red-600">{roleUnlockErr}</p>
                )}
              </form>
            )}

            <p className="text-xs text-slate-500">
              {!canSwitchRole
                ? 'Tu nivel y permisos fueron fijados por el Creador o el Dueño.'
                : role === 'chofer'
                ? `Chofer (Solo Bus ${activeBus.plate}): puede escanear, editar su bus (con Clave Chofer 1234) e imprimir Garita PDF únicamente de este bus.`
                : role === 'supervisor'
                ? 'Supervisor (Admin Limitado): administra operaciones diarias y padrón; Claves Maestras y Control de Accesos quedan reservados al Dueño.'
                : isCreator
                ? 'Creador (100% Acceso Total): control exclusivo de Empresas, Make y Bots, Accesos, Flota completa y Claves Maestras.'
                : 'Dueño de Flota (Acceso Total): control completo de tus buses, reportes en WhatsApp, PDF y Excel en tiempo real, choferes y claves.'}
            </p>
          </div>

          {isCreatorOrOwner && (
            <form
              onSubmit={handleUpdatePin}
              className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3"
            >
              <div className="flex items-center gap-2.5">
                <KeyRound className="h-5 w-5 text-slate-900" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Claves de Admin y Choferes
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Dueña/Supervisor (defecto <span className="font-mono font-bold">2026</span>) =
                    Todo · Chofer (defecto <span className="font-mono font-bold">1234</span>) = Solo
                    su bus
                  </p>
                </div>
              </div>

              <select
                value={pinTarget}
                onChange={(e) => {
                  setPinTarget(e.target.value as 'admin' | 'chofer' | 'bus');
                  setPinMsg(null);
                }}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="admin">Clave Maestra: Dueña y Supervisor (Acceso a Todo)</option>
                <option value="chofer">Clave General de Choferes (Solo su Bus)</option>
                <option value="bus">Clave Exclusiva para un Bus Específico (Opcional)</option>
              </select>

              {pinTarget === 'bus' && (
                <select
                  value={targetBusId}
                  onChange={(e) => setTargetBusId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {buses.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.plate} · {b.clientCompany}{' '}
                      {configuredBusPinIds.includes(b.id) ? '(Clave propia activa)' : '(Usa clave general)'}
                    </option>
                  ))}
                </select>
              )}

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="password"
                  placeholder="Clave Maestra actual"
                  value={currentPin}
                  onChange={(e) => setCurrentPin(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono focus:border-blue-600 focus:outline-none"
                />
                <input
                  type="password"
                  placeholder={
                    pinTarget === 'bus' ? 'Nueva clave (o vacío=general)' : 'Nueva clave (mín. 4)'
                  }
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono focus:border-blue-600 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={!currentPin || (pinTarget !== 'bus' && newPin.length < 4)}
                className="min-h-[40px] w-full rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {pinTarget === 'admin'
                  ? 'Actualizar Clave Dueña / Supervisor'
                  : pinTarget === 'chofer'
                  ? 'Actualizar Clave General Chofer'
                  : 'Guardar Clave de este Bus'}
              </button>
              {pinMsg && (
                <p
                  className={`text-xs font-semibold ${
                    pinMsg.ok ? 'text-emerald-700' : 'text-red-600'
                  }`}
                >
                  {pinMsg.text}
                </p>
              )}
            </form>
          )}
        </div>
      </div>

      {/* Sección 3: Estado de Caché y Nube en Tiempo Real */}
      {isCreator ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-6 w-6 text-blue-700" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Estado de KRONOS: Nube en Tiempo Real y Token de ApisPeru (Solo Creador)
                </h2>
                <p className="text-xs text-slate-500">
                  Estado de Caché Local:{' '}
                  <strong className="tabular-nums text-slate-900">{cachedDniCount}</strong> DNIs
                  guardados sin volver a gastar tokens
                  {' · '}
                  ApisPeru en Servidor:{' '}
                  <strong className={apisperuConfigured ? 'text-emerald-700' : 'text-amber-700'}>
                    {apisperuConfigured === null
                      ? 'Verificando...'
                      : apisperuConfigured
                      ? 'Token Configurado'
                      : 'Pendiente en Secrets / .env'}
                  </strong>
                </p>
              </div>
            </div>

            <form onSubmit={handleTestApisPeru} className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={8}
                value={testDni}
                onChange={(e) => setTestDni(e.target.value.replace(/\D/g, ''))}
                placeholder="DNI de prueba (8 dígitos)"
                className="min-h-[40px] w-44 rounded-xl border border-slate-300 px-3 font-mono text-xs focus:border-blue-600 focus:outline-none"
              />
              <button
                type="submit"
                disabled={testingApi || testDni.length !== 8}
                className="min-h-[40px] rounded-xl bg-blue-700 px-3.5 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {testingApi ? 'Probando...' : 'Probar ApisPeru'}
              </button>
            </form>
          </div>

          {testResult && (
            <div
              className={`rounded-xl border px-4 py-3 text-xs font-semibold ${
                testResult.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-red-200 bg-red-50 text-red-900'
              }`}
            >
              {testResult.text}
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="space-y-2.5 text-xs leading-relaxed text-slate-700">
              <h3 className="text-sm font-bold text-slate-900">
                1. Token de ApisPeru (Cero gasto repetido)
              </h3>
              <p>
                El token vive seguro en el servidor (
                <code className="font-mono bg-slate-100 px-1 rounded">APISPERU_TOKEN</code>) y nunca
                se expone en el teléfono de los choferes:
              </p>
              <ol className="list-decimal pl-5 space-y-1.5">
                <li>
                  Cuando se escanea un DNI por primera vez, el servidor consulta ApisPeru una única
                  vez y guarda el resultado en{' '}
                  <code className="font-mono bg-slate-100 px-1 rounded">data/dni-cache.json</code> y
                  en la memoria offline del celular.
                </li>
                <li>
                  Los días siguientes y en cualquier bus, el sistema consulta primero la caché usando{' '}
                  <strong>0 tokens</strong>.
                </li>
              </ol>
            </div>

            <div className="space-y-2.5 text-xs leading-relaxed text-slate-700">
              <h3 className="text-sm font-bold text-slate-900">
                2. Historial Multi-Empresa y Nube en Tiempo Real
              </h3>
              <p>
                Cada empresa mantiene su flota y sus reportes diarios aislados en KRONOS Cloud, con
                exportación directa en WhatsApp, Hoja de Garita PDF, Excel y respaldo histórico
                incluso de buses eliminados.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-emerald-700" />
            <h2 className="text-sm font-bold text-slate-900">
              Validación RENIEC y Reportes en Tiempo Real (WhatsApp, PDF y Excel)
            </h2>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Caché offline lista con <strong className="text-slate-900">{cachedDniCount}</strong> DNIs
            para escaneo rápido sin gastar datos ni tokens. Todos tus registros se ven en tiempo real
            en la app y puedes enviarlos al instante por WhatsApp, Hoja de Garita PDF o archivo Excel.
          </p>
        </div>
      )}

      {/* Sección 4: Arquitectura lista para Módulos Futuros (Solo Creador) */}
      {isCreator && (
        <div className="rounded-2xl border border-slate-800 bg-gradient-to-br from-[#12161f] to-[#0d1017] p-5 text-white shadow-md">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-emerald-400" />
            <h3 className="text-sm font-bold">Módulos Preparados para Expansión Futura (KRONOS v2)</h3>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            <div className="rounded-xl border border-slate-800 bg-slate-800/60 p-3">
              <div className="font-bold text-white">Labores en Campo y Turno Tarde</div>
              <p className="mt-1 text-slate-300">
                Registro de personal que permanece en turno tarde, horas extra y retorno escalonado.
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-800/60 p-3">
              <div className="font-bold text-white">Control de Almuerzos y Refrigerios</div>
              <p className="mt-1 text-slate-300">
                Escaneo rápido de raciones diarias por DNI enlazado al mismo padrón cacheado.
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-800/60 p-3">
              <div className="font-bold text-white">Rendimientos y Base RRHH</div>
              <p className="mt-1 text-slate-300">
                Conexión directa a base de datos propia de RRHH para productividad, asistencias y ceses automáticos.
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-800/60 p-3">
              <div className="font-bold text-white">Alertas WhatsApp Automáticas</div>
              <p className="mt-1 text-slate-300">
                Envío automático en segundo plano a la Dueña cuando se detecta personal cesado o ajeno.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
