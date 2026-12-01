import React, {useMemo, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  Building2,
  Bus,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  KeyRound,
  MessageCircle,
  Plus,
  ShieldCheck,
  Stamp,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  computeCompanyLicenseStatus,
  computePackageBillingSummary,
  createDriverInvite,
  deleteDriverInvite,
  removeAccessGrant,
  syncBusToFirestore,
  upsertAccessGrant,
} from '../services/firebaseDb';
import type {
  AccessGrant,
  BusUnit,
  CompanyLicense,
  DailyRecord,
  DriverInvite,
  DriverLicense,
  GaritaSignatures,
  LicenseStatusInfo,
  PlatformSettingsConfig,
  PricingPackage,
} from '../types';
import {getPublicShareUrl, getRoleShareUrl} from '../utils/appUrls';
import {GaritaArchiveSection} from './GaritaArchiveSection';
import {ProviderContactCard} from './ProviderContactCard';

interface EmpresaDashboardTabProps {
  user: User;
  company: CompanyLicense | null;
  driverLicense: DriverLicense | null;
  licenseStatus: LicenseStatusInfo;
  platformSettings: PlatformSettingsConfig;
  buses: BusUnit[];
  activeBus: BusUnit;
  records: DailyRecord[];
  signatures: GaritaSignatures[];
  driverInvites: DriverInvite[];
  accessGrants: AccessGrant[];
  todayStr: string;
  isOnline: boolean;
  sharedAppUrl?: string;
  requestingRenewal?: boolean;
  pricingPackages?: PricingPackage[];
  onOpenPackagesSettings?: () => void;
  onSelectBus: (busId: string) => void;
  onUpdateBusLocal: (bus: BusUnit) => Promise<void>;
  onOpenNewBus: () => void;
  onOpenEditBus: (bus: BusUnit) => void;
  onRequestPlanRenewal?: () => Promise<void>;
  onNotify?: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}

export const EmpresaDashboardTab: React.FC<EmpresaDashboardTabProps> = ({
  user,
  company,
  driverLicense,
  licenseStatus,
  platformSettings,
  buses,
  activeBus,
  records,
  signatures,
  driverInvites,
  accessGrants,
  todayStr,
  isOnline,
  sharedAppUrl,
  requestingRenewal = false,
  pricingPackages = [],
  onOpenPackagesSettings,
  onSelectBus,
  onUpdateBusLocal,
  onOpenNewBus,
  onOpenEditBus,
  onRequestPlanRenewal,
  onNotify,
}) => {
  const [driverName, setDriverName] = useState('');
  const [driverEmail, setDriverEmail] = useState('');
  const [driverDni, setDriverDni] = useState('');
  const [driverLicenseNo, setDriverLicenseNo] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [selectedBusId, setSelectedBusId] = useState(activeBus?.id || buses[0]?.id || '');
  const [savingDriver, setSavingDriver] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [showPlanContact, setShowPlanContact] = useState(false);
  const [panelView, setPanelView] = useState<'main' | 'vault'>('main');

  const sealedCount = useMemo(
    () => signatures.filter((s) => Boolean(s.driver || s.garita || s.returnReceipt)).length,
    [signatures]
  );

  const companyName =
    company?.companyName ||
    driverLicense?.companyName ||
    activeBus?.clientCompany ||
    'Mi Empresa de Transportes';
  const companyRuc = company?.ruc || driverLicense?.ruc || activeBus?.companyRuc || '';

  const effectiveLicenseStatus = useMemo(() => {
    if (company) {
      return computeCompanyLicenseStatus(company);
    }
    return licenseStatus;
  }, [company, licenseStatus]);

  const effectiveCompany: CompanyLicense = useMemo(() => {
    if (company) return company;
    const emailLower = (user.email || '').trim().toLowerCase();
    return {
      id: driverLicense?.companyId || `emp_self_${user.uid.slice(0, 28)}`,
      companyName,
      ruc: companyRuc,
      ownerEmail: emailLower,
      ownerName: driverLicense?.displayName || user.displayName || 'Responsable Empresa',
      ownerPhone: driverLicense?.phone || '',
      buyerConfirmed: true,
      trialStartedAtMs: driverLicense?.trialStartedAtMs || Date.now(),
      trialEndsAtMs: driverLicense?.trialEndsAtMs || Date.now() + 7 * 86400000,
      subscriptionEndsAtMs: driverLicense?.subscriptionEndsAtMs || Date.now() + 7 * 86400000,
      manualSuspended: false,
      memberEmails: [emailLower],
      createdByEmail: emailLower,
    };
  }, [company, user, driverLicense, companyName, companyRuc]);

  const billingSummary = useMemo(
    () =>
      computePackageBillingSummary({
        company: effectiveCompany,
        driverLicense,
        packages: pricingPackages,
        platformSettings,
        activeBusesCount: buses.length,
        target: 'empresa',
      }),
    [effectiveCompany, driverLicense, pricingPackages, platformSettings, buses.length]
  );

  const companyConductoresGrants = useMemo(
    () => accessGrants.filter((g) => g.role === 'chofer'),
    [accessGrants]
  );

  const todayScans = useMemo(
    () => records.filter((r) => r.date === todayStr).length,
    [records, todayStr]
  );

  const baseAppUrl = getPublicShareUrl(sharedAppUrl, platformSettings.publicAppUrl);
  const driverShareUrl = getRoleShareUrl(baseAppUrl, 'chofer');

  const handleRegisterConductor = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = driverName.trim();
    const cleanEmail = driverEmail.trim().toLowerCase();
    const cleanDni = driverDni.replace(/\D/g, '').slice(0, 8);
    const cleanLic = driverLicenseNo.trim().toUpperCase();
    const cleanPhone = driverPhone.trim();

    if (cleanName.length < 2) {
      onNotify?.('Ingresa el nombre completo del Conductor.', 'err');
      return;
    }
    if (cleanEmail && !cleanEmail.includes('@')) {
      onNotify?.('El correo del Conductor no es válido.', 'err');
      return;
    }

    const targetBus = buses.find((b) => b.id === selectedBusId) || activeBus;
    if (!targetBus) {
      onNotify?.('Primero crea o selecciona un bus para asignar al Conductor.', 'err');
      return;
    }

    setSavingDriver(true);
    try {
      const updatedBus: BusUnit = {
        ...targetBus,
        driverName: cleanName,
        driverDni: cleanDni || targetBus.driverDni || '',
        driverLicense: cleanLic || targetBus.driverLicense || '',
        driverEmail: cleanEmail || targetBus.driverEmail || '',
        companyId: effectiveCompany.id,
        companyOwnerEmail: effectiveCompany.ownerEmail,
        clientCompany: companyName,
      };
      await onUpdateBusLocal(updatedBus);

      if (isOnline && user.email) {
        await syncBusToFirestore(
          updatedBus,
          user.uid,
          accessGrants,
          user.email,
          undefined,
          effectiveCompany.ownerEmail
        );

        const invite = await createDriverInvite({
          actorUid: user.uid,
          company: effectiveCompany,
          bus: updatedBus,
          driverName: cleanName,
          driverDni: cleanDni,
          driverLicense: cleanLic,
          driverPhone: cleanPhone,
          route: updatedBus.route,
          expectedEmail: cleanEmail || undefined,
        });

        if (cleanEmail) {
          await upsertAccessGrant(
            user.uid,
            {
              email: cleanEmail,
              displayName: cleanName,
              role: 'chofer',
              active: true,
              canScan: true,
              canViewControl: true,
              canExportGarita: true,
              canSendWhatsapp: false,
              canEditRoster: false,
              canManageBuses: false,
              allowedBusIds: [updatedBus.id],
              companyId: effectiveCompany.id,
              companyOwnerEmail: effectiveCompany.ownerEmail,
              driverInviteCode: invite.inviteCode,
            },
            buses.map((b) => (b.id === updatedBus.id ? updatedBus : b)),
            accessGrants,
            undefined,
            effectiveCompany
          );
        }

        onNotify?.(
          cleanEmail
            ? `Conductor ${cleanName} registrado y habilitado con clave ${invite.inviteCode}.`
            : `Conductor ${cleanName} registrado con clave ${invite.inviteCode}.`,
          'ok'
        );
      } else {
        onNotify?.(`Conductor ${cleanName} asignado al bus ${updatedBus.plate} localmente.`, 'info');
      }

      setDriverName('');
      setDriverEmail('');
      setDriverDni('');
      setDriverLicenseNo('');
      setDriverPhone('');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'No se pudo registrar al Conductor.',
        'err'
      );
    } finally {
      setSavingDriver(false);
    }
  };

  const handleCopyInvite = async (invite: DriverInvite) => {
    const text = `Hola ${invite.driverName}, te damos acceso a KRONOS (${companyName}).\nBus: ${invite.busPlate}\n1) Abre: ${driverShareUrl}\n2) Ingresa con tu cuenta e introduce tu clave de Conductor: ${invite.inviteCode}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCode(invite.inviteCode);
      setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      // ignore
    }
  };

  const buildWhatsappHref = (invite: DriverInvite) => {
    const phoneDigits = (invite.driverPhone || '').replace(/\D/g, '');
    const waPhone =
      phoneDigits.length === 9 && phoneDigits.startsWith('9') ? `51${phoneDigits}` : phoneDigits;
    const msg = encodeURIComponent(
      `Hola ${invite.driverName}, aquí tienes tu acceso a KRONOS (${companyName}) para el bus ${invite.busPlate}:\n1. Entra aquí: ${driverShareUrl}\n2. Regístrate como Conductor e ingresa la clave: *${invite.inviteCode}*`
    );
    return waPhone ? `https://wa.me/${waPhone}?text=${msg}` : `https://wa.me/?text=${msg}`;
  };

  return (
    <div className="space-y-4">
      {/* Encabezado Ejecutivo de Empresa */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 sm:p-5 text-white shadow-xl space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900">
              <Building2 className="h-5 w-5 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-lg font-extrabold tracking-tight text-white truncate">
                  {companyName}
                </h1>
                {companyRuc && (
                  <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-[11px] font-bold text-zinc-300">
                    RUC {companyRuc}
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-400">
                Panel Empresa · Registra tus conductores, administra buses y consulta reportes de garita (6 meses).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPlanContact((v) => !v)}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-400/15 px-3.5 py-2 text-xs font-extrabold text-amber-300 hover:bg-amber-400/25 whitespace-nowrap"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>
                {effectiveLicenseStatus.inTrial
                  ? `Prueba: ${effectiveLicenseStatus.daysRemaining}d · Actualizar`
                  : `Plan: ${effectiveLicenseStatus.daysRemaining}d`}
              </span>
            </button>
          </div>
        </div>

        {/* KPIs claros de flota */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
            <div className="font-mono text-xl font-extrabold tabular-nums text-white">
              {buses.length}
            </div>
            <div className="text-[11px] font-semibold text-zinc-400">Buses Activos</div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
            <div className="font-mono text-xl font-extrabold tabular-nums text-emerald-400">
              {Math.max(companyConductoresGrants.length, driverInvites.length)}
            </div>
            <div className="text-[11px] font-semibold text-zinc-400">Conductores</div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
            <div className="font-mono text-xl font-extrabold tabular-nums text-amber-300">
              {todayScans}
            </div>
            <div className="text-[11px] font-semibold text-zinc-400">Escaneos Hoy</div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
            <div className="font-mono text-xl font-extrabold tabular-nums text-sky-300">
              {sealedCount}
            </div>
            <div className="text-[11px] font-semibold text-zinc-400">Garitas Selladas</div>
          </div>
        </div>

        {/* Resumen de Paquete y Tarifa Mensual de la Flota */}
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="min-w-0">
            <span className="text-zinc-400">Paquete: </span>
            <span className="font-bold text-white">{billingSummary.packageName}</span>
            <span className="text-zinc-400">
              {' '}· Cupo <strong className="font-mono text-white">{billingSummary.activeBuses}/{billingSummary.includedBuses}</strong> buses
              {billingSummary.extraBuses > 0
                ? ` · +${billingSummary.extraBuses} adicional(es) (+S/ ${billingSummary.extraTotalPen.toFixed(2)})`
                : ` · Bus extra S/ ${billingSummary.extraBusFeePen.toFixed(2)}`}
            </span>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="font-mono font-extrabold tabular-nums text-emerald-400">
              S/ {billingSummary.totalMonthlyPen.toFixed(2)}/mes
            </span>
            {onOpenPackagesSettings && (
              <button
                type="button"
                onClick={onOpenPackagesSettings}
                className="rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-[11px] font-bold text-zinc-100 hover:bg-zinc-700"
              >
                Paquetes
              </button>
            )}
          </div>
        </div>

        {/* Selector exclusivo de Empresa: Gestión vs Repositorio PDF y Excel Sellados */}
        <div className="grid grid-cols-2 gap-2 rounded-xl border border-zinc-800 bg-zinc-900 p-1">
          <button
            type="button"
            onClick={() => setPanelView('main')}
            className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-extrabold transition-colors ${
              panelView === 'main'
                ? 'bg-emerald-500 text-zinc-950 shadow-sm'
                : 'text-zinc-300 hover:bg-zinc-800 hover:text-white'
            }`}
          >
            <Users className="h-4 w-4 shrink-0" />
            <span>Conductores y Flota</span>
          </button>
          <button
            type="button"
            onClick={() => setPanelView('vault')}
            className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-extrabold transition-colors ${
              panelView === 'vault'
                ? 'bg-amber-400 text-zinc-950 shadow-sm'
                : 'text-zinc-300 hover:bg-zinc-800 hover:text-white'
            }`}
          >
            <Stamp className="h-4 w-4 shrink-0" />
            <span>PDF y Excel Sellados ({sealedCount})</span>
          </button>
        </div>
      </div>

      {showPlanContact && (
        <ProviderContactCard
          platformSettings={platformSettings}
          userEmail={user.email}
          companyName={companyName}
          context={
            !effectiveLicenseStatus.active
              ? 'expired'
              : effectiveLicenseStatus.daysRemaining <= 2
              ? 'expiring'
              : 'upgrade'
          }
          daysRemaining={effectiveLicenseStatus.daysRemaining}
          onRequestPlanRenewal={onRequestPlanRenewal}
          renewalRequestedAtMs={driverLicense?.renewalRequestedAtMs}
          requestingRenewal={requestingRenewal}
        />
      )}

      {panelView === 'vault' ? (
        <GaritaArchiveSection
          signatures={signatures}
          buses={buses}
          records={records}
          todayStr={todayStr}
          title="PDF y Excel Sellados de Garita — Mi Empresa"
          subtitle="Repositorio exclusivo para Empresa con todos los manifiestos sellados y firmados (últimos 6 meses)."
        />
      ) : (
        <>
          {/* Registrar Conductores de la Empresa */}
      <div className="kronos-surface rounded-2xl border border-zinc-300 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-emerald-400">
              <UserPlus className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-zinc-950">
                Registrar Conductores de la Empresa
              </h2>
              <p className="text-xs text-zinc-600">
                Asigna un Conductor a un bus. Si colocas su correo, entrará directo a ese bus; también se genera su clave DRXXXXXX.
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleRegisterConductor} className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <label className="sm:col-span-4 block">
            <span className="text-xs font-bold text-zinc-700">Nombre del Conductor *</span>
            <input
              type="text"
              required
              value={driverName}
              onChange={(e) => setDriverName(e.target.value)}
              placeholder="Ej. Juan Pérez Quispe"
              className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 bg-white px-3 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>

          <label className="sm:col-span-4 block">
            <span className="text-xs font-bold text-zinc-700">Correo de Acceso (Opcional)</span>
            <input
              type="email"
              value={driverEmail}
              onChange={(e) => setDriverEmail(e.target.value)}
              placeholder="conductor@gmail.com"
              className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 bg-white px-3 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>

          <label className="sm:col-span-4 block">
            <span className="text-xs font-bold text-zinc-700">Bus Asignado *</span>
            <select
              value={selectedBusId}
              onChange={(e) => setSelectedBusId(e.target.value)}
              className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-900 focus:border-zinc-900 focus:outline-none"
            >
              {buses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.plate} · {b.route}
                </option>
              ))}
            </select>
          </label>

          <label className="sm:col-span-3 block">
            <span className="text-xs font-bold text-zinc-700">DNI (Opcional)</span>
            <input
              type="text"
              inputMode="numeric"
              maxLength={8}
              value={driverDni}
              onChange={(e) => setDriverDni(e.target.value.replace(/\D/g, '').slice(0, 8))}
              placeholder="45678912"
              className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>

          <label className="sm:col-span-3 block">
            <span className="text-xs font-bold text-zinc-700">N° Brevete / Lic.</span>
            <input
              type="text"
              maxLength={24}
              value={driverLicenseNo}
              onChange={(e) => setDriverLicenseNo(e.target.value)}
              placeholder="Q45678912"
              className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-xs uppercase text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>

          <label className="sm:col-span-3 block">
            <span className="text-xs font-bold text-zinc-700">Celular / WhatsApp</span>
            <input
              type="tel"
              maxLength={18}
              value={driverPhone}
              onChange={(e) => setDriverPhone(e.target.value)}
              placeholder="987654321"
              className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>

          <div className="sm:col-span-3 flex items-end">
            <button
              type="submit"
              disabled={savingDriver}
              className="min-h-[40px] w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <UserPlus className="h-4 w-4" />
              <span>{savingDriver ? 'Registrando...' : 'Registrar Conductor'}</span>
            </button>
          </div>
        </form>

        {/* Lista de Conductores / Claves registradas */}
        <div className="space-y-2 pt-2 border-t border-zinc-200">
          <div className="flex items-center justify-between text-xs font-bold text-zinc-700">
            <span className="inline-flex items-center gap-1.5">
              <Users className="h-4 w-4 text-zinc-500" />
              <span>Conductores y Claves Activas ({driverInvites.length})</span>
            </span>
          </div>

          {driverInvites.length === 0 && companyConductoresGrants.length === 0 ? (
            <p className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50 px-4 py-4 text-center text-xs text-zinc-500">
              Aún no has registrado conductores desde este formulario. Completa los datos arriba para crear el primero.
            </p>
          ) : (
            <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white overflow-hidden">
              {driverInvites.map((inv) => (
                <div
                  key={inv.inviteCode}
                  className="p-3 flex flex-wrap items-center justify-between gap-2.5"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs sm:text-sm font-extrabold text-zinc-950">
                        {inv.driverName}
                      </span>
                      <span className="font-mono rounded bg-zinc-900 px-2 py-0.5 text-[11px] font-bold text-white">
                        {inv.busPlate}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono rounded bg-amber-100 px-2 py-0.5 text-[11px] font-extrabold text-amber-950">
                        <KeyRound className="h-3 w-3" />
                        <span>{inv.inviteCode}</span>
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold ${
                          inv.status === 'CLAIMED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-zinc-100 text-zinc-700'
                        }`}
                      >
                        {inv.status === 'CLAIMED' ? 'VINCULADO' : 'PENDIENTE'}
                      </span>
                    </div>
                    <div className="text-[11px] text-zinc-600 flex flex-wrap gap-x-3">
                      {inv.claimedByEmail || inv.expectedEmail ? (
                        <span className="font-mono">
                          Correo: {inv.claimedByEmail || inv.expectedEmail}
                        </span>
                      ) : null}
                      {inv.driverDni && <span className="font-mono">DNI: {inv.driverDni}</span>}
                      {inv.driverLicense && <span className="font-mono">Lic: {inv.driverLicense}</span>}
                      {inv.driverPhone && <span className="font-mono">Tel: {inv.driverPhone}</span>}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopyInvite(inv)}
                      className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 text-[11px] font-bold text-zinc-800 hover:bg-zinc-100"
                    >
                      {copiedCode === inv.inviteCode ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedCode === inv.inviteCode ? 'Copiado' : 'Copiar'}</span>
                    </button>
                    <a
                      href={buildWhatsappHref(inv)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>WhatsApp</span>
                    </a>
                    {isOnline && (
                      <button
                        type="button"
                        onClick={() => void deleteDriverInvite(inv.inviteCode)}
                        className="min-h-[34px] inline-flex items-center justify-center rounded-lg border border-red-200 bg-red-50 px-2 text-red-700 hover:bg-red-100"
                        title="Eliminar invitación"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}

              {companyConductoresGrants
                .filter(
                  (g) =>
                    !driverInvites.some(
                      (i) =>
                        (i.claimedByEmail || '').toLowerCase() === g.email.toLowerCase() ||
                        (i.expectedEmail || '').toLowerCase() === g.email.toLowerCase()
                    )
                )
                .map((grant) => (
                  <div
                    key={grant.id}
                    className="p-3 flex flex-wrap items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-zinc-950">{grant.displayName}</div>
                      <div className="font-mono text-[11px] text-zinc-600">{grant.email}</div>
                    </div>
                    {isOnline && (
                      <button
                        type="button"
                        onClick={() =>
                          void removeAccessGrant(
                            user.uid,
                            grant.id,
                            buses,
                            accessGrants,
                            undefined,
                            effectiveCompany
                          )
                        }
                        className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 text-[11px] font-bold text-red-700 hover:bg-red-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Revocar</span>
                      </button>
                    )}
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>

      {/* Flota de Buses de la Empresa */}
      <div className="kronos-surface rounded-2xl border border-zinc-300 p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400 text-zinc-950 shrink-0">
              <Bus className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-zinc-950">Unidades de Flota ({buses.length})</h2>
              <p className="text-xs text-zinc-600">
                Selecciona o edita cualquier unidad de tu empresa.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenNewBus}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-zinc-800"
          >
            <Plus className="h-4 w-4" />
            <span>Agregar Bus</span>
          </button>
        </div>

        <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white overflow-hidden">
          {buses.map((bus) => {
            const isSelected = bus.id === activeBus.id;
            return (
              <div
                key={bus.id}
                className={`p-3 flex flex-wrap items-center justify-between gap-2.5 ${
                  isSelected ? 'bg-amber-50/70' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectBus(bus.id)}
                  className="min-w-0 flex-1 text-left space-y-0.5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono rounded bg-zinc-900 px-2 py-0.5 text-xs font-extrabold text-white">
                      {bus.plate}
                    </span>
                    <span className="text-xs sm:text-sm font-extrabold text-zinc-950 truncate">
                      {bus.route}
                    </span>
                    {isSelected && (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-800">
                        <CheckCircle2 className="h-3 w-3" />
                        <span>Activo</span>
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-zinc-600 truncate">
                    Conductor: {bus.driverName}
                    {bus.driverEmail ? ` · ${bus.driverEmail}` : ''} · Turno {bus.shift}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenEditBus(bus)}
                  className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>Editar</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Reportes de Garita Firmados y Sellados (Últimos 6 Meses) */}
      <GaritaArchiveSection
        signatures={signatures}
        buses={buses}
        records={records}
        todayStr={todayStr}
        title="Historial de Garita Firmados y Sellados — Mi Empresa (6 Meses)"
        subtitle="Consulta todos los manifiestos de tus conductores firmados y sellados en los últimos 180 días."
      />
        </>
      )}
    </div>
  );
};
