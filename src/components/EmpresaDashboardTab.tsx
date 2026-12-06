import React, {useMemo, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  AlertTriangle,
  Building2,
  CreditCard,
  Lock,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Stamp,
  Users,
} from 'lucide-react';
import {
  computeCompanyLicenseStatus,
  computePackageBillingSummary,
  computePlanQuotaStatus,
  createDriverInvite,
  schedulePlanDowngradeOrBusReduction,
  syncBusToFirestore,
  upsertAccessGrant,
} from '../services/firebaseDb';
import {sugerirMejorPlan} from '../services/billingMath';
import type {
  AccessGrant,
  BusUnit,
  CompanyLicense,
  DailyRecord,
  DriverInvite,
  DriverLicense,
  GaritaSignatures,
  LicenseStatusInfo,
  PaymentOperationType,
  PaymentRequest,
  PlatformSettingsConfig,
  PlanQuotaStatus,
  PricingPackage,
} from '../types';
import {getPublicShareUrl} from '../utils/appUrls';
import {EmpresaDriversSection} from './EmpresaDriversSection';
import {EmpresaDowngradeModal, EmpresaFleetSection} from './EmpresaFleetSection';
import {GaritaArchiveSection} from './GaritaArchiveSection';
import {PaymentHistoryList, PaymentReportModal} from './PaymentReportModal';
import {ProviderContactCard} from './ProviderContactCard';

function readSessionBool(key: string, fallback: boolean): boolean {
  try {
    const raw = sessionStorage.getItem(key);
    if (raw === '1' || raw === 'true') return true;
    if (raw === '0' || raw === 'false') return false;
  } catch {
    // ignore storage restriction
  }
  return fallback;
}

function writeSessionBool(key: string, value: boolean): void {
  try {
    sessionStorage.setItem(key, value ? '1' : '0');
  } catch {
    // ignore storage restriction
  }
}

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
  myPayments?: PaymentRequest[];
  quotaStatus?: PlanQuotaStatus;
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
  myPayments = [],
  quotaStatus: externalQuotaStatus,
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
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [panelView, setPanelView] = useState<'main' | 'vault'>('main');

  // Acordeones desplegables persistentes en sessionStorage
  const [driversAccordionOpen, setDriversAccordionOpen] = useState<boolean>(() =>
    readSessionBool('kronos_acc_emp_drivers', true)
  );
  const [busesAccordionOpen, setBusesAccordionOpen] = useState<boolean>(() =>
    readSessionBool('kronos_acc_emp_buses', true)
  );
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentModalExtraBuses, setPaymentModalExtraBuses] = useState(0);
  const [paymentModalOpType, setPaymentModalOpType] = useState<PaymentOperationType>('renovacion');
  const [paymentModalInitialPkg, setPaymentModalInitialPkg] = useState<PricingPackage | null>(null);
  const [downgradeModalOpen, setDowngradeModalOpen] = useState(false);
  const [downgradeTargetPkgId, setDowngradeTargetPkgId] = useState('');
  const [downgradeBusReduction, setDowngradeBusReduction] = useState(0);
  const [savingDowngrade, setSavingDowngrade] = useState(false);

  const toggleDriversAccordion = () => {
    setDriversAccordionOpen((prev) => {
      const next = !prev;
      writeSessionBool('kronos_acc_emp_drivers', next);
      return next;
    });
  };

  const toggleBusesAccordion = () => {
    setBusesAccordionOpen((prev) => {
      const next = !prev;
      writeSessionBool('kronos_acc_emp_buses', next);
      return next;
    });
  };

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

  // Usuarios únicos en uso = 1 cuenta dueño + conductores activos/invitados pendientes
  const activeDriverSeats = useMemo(() => {
    const keys = new Set<string>();
    for (const g of companyConductoresGrants) {
      if (g.active) keys.add(g.email.toLowerCase());
    }
    for (const inv of driverInvites) {
      const em = (inv.claimedByEmail || inv.expectedEmail || '').toLowerCase();
      keys.add(em || `invite:${inv.inviteCode}`);
    }
    return keys.size;
  }, [companyConductoresGrants, driverInvites]);

  const activeUsersInUse = 1 + activeDriverSeats;

  const quotaStatus = useMemo(() => {
    if (externalQuotaStatus) return externalQuotaStatus;
    return computePlanQuotaStatus({
      accountType: 'empresa',
      company: effectiveCompany,
      driverLicense,
      packages: pricingPackages,
      activeBusesCount: buses.length,
      activeUsersCount: activeUsersInUse,
    });
  }, [
    externalQuotaStatus,
    effectiveCompany,
    driverLicense,
    pricingPackages,
    buses.length,
    activeUsersInUse,
  ]);

  const alertThresholdDays = Math.max(1, Number(platformSettings.alertDaysBefore ?? 3));
  const endsDateStr =
    quotaStatus.effectiveEndsAtMs > 0
      ? new Date(quotaStatus.effectiveEndsAtMs).toLocaleDateString('es-PE', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        })
      : 'Por confirmar';

  const lastActivatedMs = company?.lastActivatedAtMs || driverLicense?.lastActivatedAtMs || 0;
  const recentlyActivated = Boolean(
    lastActivatedMs > 0 && Date.now() - lastActivatedMs <= 72 * 60 * 60 * 1000
  );

  const todayScans = useMemo(
    () => records.filter((r) => r.date === todayStr).length,
    [records, todayStr]
  );

  const baseAppUrl = getPublicShareUrl(sharedAppUrl, platformSettings.publicAppUrl);

  const openReportPayment = (
    extraBuses = quotaStatus.extraBuses,
    opType: PaymentOperationType = 'renovacion',
    initialPkg: PricingPackage | null = null
  ) => {
    setPaymentModalExtraBuses(Math.max(0, extraBuses));
    setPaymentModalOpType(opType);
    setPaymentModalInitialPkg(initialPkg);
    setPaymentModalOpen(true);
  };

  const empresaPackages = useMemo(
    () => pricingPackages.filter((p) => p.active && p.target === 'empresa'),
    [pricingPackages]
  );

  const currentCompanyPackage = useMemo(
    () =>
      empresaPackages.find((p) => p.id === (effectiveCompany.packageId || quotaStatus.packageId)) ||
      empresaPackages[0] ||
      null,
    [empresaPackages, effectiveCompany.packageId, quotaStatus.packageId]
  );

  const betterPlanHint = useMemo(() => {
    if (empresaPackages.length === 0) return null;
    const totalNeeded = Math.max(buses.length, quotaStatus.allowedBuses);
    const res = sugerirMejorPlan({
      target: 'empresa',
      currentPackageId: currentCompanyPackage?.id,
      desiredTotalBuses: totalNeeded,
      packages: empresaPackages,
      extraBusFeePen: Number(platformSettings.extraBusFeePen ?? 5),
    });
    return res.recommendedPackage && res.monthlySavingsPen > 0 ? res : null;
  }, [empresaPackages, buses.length, quotaStatus.allowedBuses, currentCompanyPackage?.id, platformSettings.extraBusFeePen]);

  const handleConfirmDowngrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company) {
      onNotify?.('Primero registra o confirma tu empresa en la nube.', 'err');
      return;
    }
    const targetPkg = empresaPackages.find((p) => p.id === downgradeTargetPkgId);
    setSavingDowngrade(true);
    try {
      await schedulePlanDowngradeOrBusReduction({
        company,
        targetPackageId: targetPkg?.id,
        targetPackageName: targetPkg?.name,
        busReductionCount: Math.max(0, downgradeBusReduction),
      });
      onNotify?.(
        'Cambio programado para tu próxima renovación. Tus buses y registros actuales permanecen intactos.',
        'ok'
      );
      setDowngradeModalOpen(false);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'No se pudo programar el cambio.', 'err');
    } finally {
      setSavingDowngrade(false);
    }
  };

  const handleOpenAddBusGuarded = () => {
    if (!quotaStatus.active) {
      onNotify?.(
        'Tu prueba o plan venció. Contrata o renueva tu plan para agregar nuevas unidades.',
        'err'
      );
      openReportPayment(quotaStatus.extraBuses);
      return;
    }
    if (!quotaStatus.canAddBus) {
      onNotify?.(
        `Límite alcanzado (${quotaStatus.activeBuses} de ${quotaStatus.allowedBuses} buses). Agrega más unidades o mejora tu plan.`,
        'err'
      );
      openReportPayment(quotaStatus.extraBuses + 1);
      return;
    }
    onOpenNewBus();
  };

  const handleRegisterConductor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quotaStatus.active) {
      onNotify?.(
        'Tu prueba gratuita o plan venció. Contrata un plan para registrar nuevos conductores.',
        'err'
      );
      openReportPayment(quotaStatus.extraBuses);
      return;
    }
    if (!quotaStatus.canAddUser) {
      onNotify?.(
        `Límite de usuarios alcanzado (${quotaStatus.activeUsers} de ${quotaStatus.allowedUsers}). Agrega más unidades o mejora tu plan.`,
        'err'
      );
      openReportPayment(quotaStatus.extraBuses + 1);
      return;
    }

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
    const {getRoleShareUrl} = await import('../utils/appUrls');
    const directUrl = getRoleShareUrl(baseAppUrl, 'chofer', invite.inviteCode);
    const text = `Hola ${invite.driverName}, te damos acceso a KRONOS (${companyName}).\nBus: ${invite.busPlate}\n1) Abre este enlace (ya incluye tu clave ${invite.inviteCode}): ${directUrl}\n2) Entra con Google o tu correo.`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCode(invite.inviteCode);
      setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-4">
      {recentlyActivated && quotaStatus.active && (
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 flex items-center gap-3 text-emerald-950 shadow-xs">
          <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="text-xs">
            <p className="font-black">¡Tu plan fue activado!</p>
            <p className="text-emerald-800">
              {company?.lastActivatedPlanName || quotaStatus.packageName} · Cupo:{' '}
              <strong>{quotaStatus.allowedBuses} buses</strong> ({quotaStatus.allowedUsers} usuarios
              totales) · Vence el <strong>{endsDateStr}</strong>.
            </p>
          </div>
        </div>
      )}

      {quotaStatus.active && quotaStatus.daysRemaining <= alertThresholdDays && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-amber-950">
          <div className="flex items-center gap-2.5 text-xs">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
            <div>
              <p className="font-extrabold">
                Tu {quotaStatus.inTrial ? 'prueba gratuita' : 'plan empresarial'} vence en{' '}
                {quotaStatus.daysRemaining} día{quotaStatus.daysRemaining === 1 ? '' : 's'} (
                {endsDateStr})
              </p>
              <p className="text-[11px] text-amber-800">
                Renueva ahora para mantener activos a todos tus conductores y buses sin bloqueos.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => openReportPayment(quotaStatus.extraBuses)}
            className="rounded-xl bg-amber-600 hover:bg-amber-700 px-3.5 py-2 text-xs font-extrabold text-white"
          >
            Ya pagué / Reportar pago
          </button>
        </div>
      )}

      {effectiveCompany.renewalScheduledStartMs && effectiveCompany.renewalScheduledEndMs && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-950">
          <div>
            <p className="font-extrabold">
              Renovación anticipada programada ({effectiveCompany.scheduledPlanName || quotaStatus.packageName})
            </p>
            <p className="text-[11px] text-blue-800">
              Inicia el{' '}
              <strong>
                {new Date(effectiveCompany.renewalScheduledStartMs).toLocaleDateString('es-PE')}
              </strong>{' '}
              y vence el{' '}
              <strong>
                {new Date(effectiveCompany.renewalScheduledEndMs).toLocaleDateString('es-PE')}
              </strong>{' '}
              (conservarás todos tus días vigentes).
            </p>
          </div>
        </div>
      )}

      {effectiveCompany.pendingDowngradePackageName && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <p className="font-extrabold">
            Cambio programado para próxima renovación: {effectiveCompany.pendingDowngradePackageName}
            {effectiveCompany.pendingBusReduction
              ? ` (-${effectiveCompany.pendingBusReduction} bus(es) extra)`
              : ''}
          </p>
          <p className="text-[11px] text-amber-800">
            No se eliminan buses ni registros históricos; al renovar aplicará el nuevo cupo sin reembolso por días restantes.
          </p>
        </div>
      )}

      {betterPlanHint?.recommendedPackage && (
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-950">
          <div>
            <p className="font-extrabold">Sugerencia de ahorro para tu flota</p>
            <p className="text-[11px] text-emerald-800">{betterPlanHint.reason}</p>
          </div>
          <button
            type="button"
            onClick={() => openReportPayment(0, 'mejora_plan', betterPlanHint.recommendedPackage)}
            className="min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs sm:text-sm font-extrabold text-white whitespace-nowrap"
          >
            Cambiar a {betterPlanHint.recommendedPackage.name}
          </button>
        </div>
      )}

      {quotaStatus.exceedsPostTrialLimit && (
        <div className="rounded-2xl border border-amber-400 bg-amber-50 px-4 py-4 flex flex-wrap items-center justify-between gap-3 text-amber-950">
          <div className="flex items-start gap-2.5 text-xs sm:text-sm max-w-2xl">
            <Lock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-extrabold">
                Superas el cupo de tu plan actual tras terminar la prueba gratuita
              </p>
              <p className="text-xs sm:text-sm text-amber-900 mt-0.5">
                Tus buses y registros existentes se mantienen intactos (no se borra nada), pero el
                registro de nuevas unidades o conductores está bloqueado hasta ampliar tu plan.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                openReportPayment(
                  Math.max(1, quotaStatus.activeBuses - quotaStatus.includedPlanBuses),
                  'buses_extra'
                )
              }
              className="min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs sm:text-sm font-extrabold text-white"
            >
              Agregar más unidades
            </button>
            {onOpenPackagesSettings && (
              <button
                type="button"
                onClick={onOpenPackagesSettings}
                className="min-h-[44px] rounded-xl border border-amber-400 bg-white hover:bg-amber-100 px-4 py-2 text-xs sm:text-sm font-extrabold text-amber-950"
              >
                Mejorar plan
              </button>
            )}
          </div>
        </div>
      )}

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
                  <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-xs font-bold text-zinc-300">
                    RUC {companyRuc}
                  </span>
                )}
              </div>
              <p className="text-sm text-zinc-300">
                {quotaStatus.packageName} · Vence: <strong className="text-white">{endsDateStr}</strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => openReportPayment(quotaStatus.extraBuses)}
              className="min-h-[48px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2 text-sm font-black text-zinc-950 whitespace-nowrap cursor-pointer"
            >
              <CreditCard className="h-4 w-4 shrink-0" />
              <span>Ya pagué / Reportar pago</span>
            </button>
            <button
              type="button"
              onClick={() => setShowMoreOptions((v) => !v)}
              className={`min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-bold whitespace-nowrap ${
                showMoreOptions
                  ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
              }`}
            >
              <SlidersHorizontal className="h-4 w-4 shrink-0" />
              <span>{showMoreOptions ? 'Menos opciones' : 'Más opciones'}</span>
            </button>
          </div>
        </div>

        {/* KPIs claros de flota y cupo (Usuarios = Buses + 1 Dueño) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
            <div className="font-mono text-xl font-extrabold tabular-nums text-white">
              {quotaStatus.activeBuses} / {quotaStatus.allowedBuses}
            </div>
            <div className="text-xs font-semibold text-zinc-300">Buses Registrados</div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
            <div className="font-mono text-xl font-extrabold tabular-nums text-emerald-400">
              {quotaStatus.activeUsers} / {quotaStatus.allowedUsers}
            </div>
            <div className="text-xs font-semibold text-zinc-300">Usuarios (Dueño + Buses)</div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
            <div className="font-mono text-xl font-extrabold tabular-nums text-amber-300">
              {todayScans}
            </div>
            <div className="text-xs font-semibold text-zinc-300">Escaneos Hoy</div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
            <div className="font-mono text-xl font-extrabold tabular-nums text-sky-300">
              {sealedCount}
            </div>
            <div className="text-xs font-semibold text-zinc-300">Garitas Selladas</div>
          </div>
        </div>

        {/* Opciones secundarias de plan y soporte bajo "Más opciones" */}
        {showMoreOptions && (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-3.5 space-y-3 text-sm">
            <div className="min-w-0">
              <span className="text-zinc-400">Plan actual: </span>
              <span className="font-bold text-white">{quotaStatus.packageName}</span>
              <span className="text-zinc-300">
                {' '}· Cupo:{' '}
                <strong className="font-mono text-white">
                  {quotaStatus.allowedUsers} usuarios ({quotaStatus.allowedBuses} buses + 1 dueño)
                </strong>
                {quotaStatus.inTrial
                  ? ' · Prueba 7 días (máx. 3 buses)'
                  : ` · S/ ${billingSummary.totalMonthlyPen.toFixed(2)}/mes`}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openReportPayment(quotaStatus.extraBuses + 1, 'buses_extra')}
                className="min-h-[44px] rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25"
              >
                + Agregar unidades
              </button>
              <button
                type="button"
                onClick={() => {
                  setDowngradeTargetPkgId(currentCompanyPackage?.id || empresaPackages[0]?.id || '');
                  setDowngradeBusReduction(0);
                  setDowngradeModalOpen(true);
                }}
                className="min-h-[44px] rounded-xl border border-zinc-700 bg-zinc-800 px-3.5 py-2 text-xs font-bold text-zinc-200 hover:bg-zinc-700"
              >
                Reducir buses / Cambiar a plan menor
              </button>
              {onOpenPackagesSettings && (
                <button
                  type="button"
                  onClick={onOpenPackagesSettings}
                  className="min-h-[44px] rounded-xl border border-zinc-700 bg-zinc-800 px-3.5 py-2 text-xs font-bold text-zinc-100 hover:bg-zinc-700"
                >
                  Tarifario y Ajustes
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowPlanContact((v) => !v)}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-400/15 px-3.5 py-2 text-xs font-extrabold text-amber-300 hover:bg-amber-400/25"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>
                  {effectiveLicenseStatus.inTrial
                    ? `Prueba: ${effectiveLicenseStatus.daysRemaining}d · Soporte`
                    : `Plan: ${effectiveLicenseStatus.daysRemaining}d · Soporte`}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Selector exclusivo de Empresa: Gestión vs Repositorio PDF y Excel Sellados */}
        <div className="grid grid-cols-2 gap-2 rounded-xl border border-zinc-800 bg-zinc-900 p-1">
          <button
            type="button"
            onClick={() => setPanelView('main')}
            className={`min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-extrabold transition-colors ${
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
            className={`min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-extrabold transition-colors ${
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
              : effectiveLicenseStatus.daysRemaining <= alertThresholdDays
              ? 'expiring'
              : 'upgrade'
          }
          daysRemaining={effectiveLicenseStatus.daysRemaining}
          onRequestPlanRenewal={onRequestPlanRenewal}
          renewalRequestedAtMs={driverLicense?.renewalRequestedAtMs}
          requestingRenewal={requestingRenewal}
        />
      )}

      {myPayments.length > 0 && panelView === 'main' && (
        <div className="kronos-surface rounded-2xl border border-zinc-300 p-4">
          <PaymentHistoryList payments={myPayments} />
        </div>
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
          <EmpresaDriversSection
            user={user}
            effectiveCompany={effectiveCompany}
            companyName={companyName}
            buses={buses}
            driverInvites={driverInvites}
            companyConductoresGrants={companyConductoresGrants}
            accessGrants={accessGrants}
            activeDriverSeats={activeDriverSeats}
            quotaStatus={quotaStatus}
            isOnline={isOnline}
            baseAppUrl={baseAppUrl}
            open={driversAccordionOpen}
            onToggleOpen={toggleDriversAccordion}
            driverName={driverName}
            driverEmail={driverEmail}
            driverDni={driverDni}
            driverLicenseNo={driverLicenseNo}
            driverPhone={driverPhone}
            selectedBusId={selectedBusId}
            savingDriver={savingDriver}
            copiedCode={copiedCode}
            onChangeDriverName={setDriverName}
            onChangeDriverEmail={setDriverEmail}
            onChangeDriverDni={setDriverDni}
            onChangeDriverLicenseNo={setDriverLicenseNo}
            onChangeDriverPhone={setDriverPhone}
            onChangeSelectedBusId={setSelectedBusId}
            onSubmitDriver={handleRegisterConductor}
            onCopyInvite={(inv) => void handleCopyInvite(inv)}
            onOpenReportPayment={openReportPayment}
            onOpenPackagesSettings={onOpenPackagesSettings}
          />

          <EmpresaFleetSection
            buses={buses}
            activeBus={activeBus}
            quotaStatus={quotaStatus}
            open={busesAccordionOpen}
            onToggleOpen={toggleBusesAccordion}
            onSelectBus={onSelectBus}
            onOpenEditBus={onOpenEditBus}
            onOpenAddBusGuarded={handleOpenAddBusGuarded}
            onOpenReportPayment={openReportPayment}
            onOpenPackagesSettings={onOpenPackagesSettings}
          />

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

      <PaymentReportModal
        open={paymentModalOpen}
        user={user}
        usuarioNombre={effectiveCompany.ownerName || user.displayName || companyName}
        empresaId={effectiveCompany.id}
        tipo="empresa"
        packages={pricingPackages}
        initialPackage={paymentModalInitialPkg}
        currentPackage={currentCompanyPackage}
        initialExtraBuses={paymentModalExtraBuses}
        initialOperationType={paymentModalOpType}
        effectiveEndsAtMs={quotaStatus.effectiveEndsAtMs}
        inTrial={quotaStatus.inTrial}
        activeBusesCount={buses.length}
        currentExtraBuses={quotaStatus.extraBuses}
        platformSettings={platformSettings}
        isOnline={isOnline}
        onClose={() => setPaymentModalOpen(false)}
        onSubmitted={() => {
          onNotify?.(
            'Pago reportado correctamente. El desarrollador verificará y activará tu plan.',
            'ok'
          );
        }}
        onNotify={(text, tone) => onNotify?.(text, tone)}
      />

      <EmpresaDowngradeModal
        open={downgradeModalOpen}
        empresaPackages={empresaPackages}
        targetPkgId={downgradeTargetPkgId}
        busReduction={downgradeBusReduction}
        saving={savingDowngrade}
        isOnline={isOnline}
        onChangeTargetPkgId={setDowngradeTargetPkgId}
        onChangeBusReduction={setDowngradeBusReduction}
        onClose={() => setDowngradeModalOpen(false)}
        onSubmit={handleConfirmDowngrade}
      />
    </div>
  );
};
