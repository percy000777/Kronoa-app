import React, {useMemo, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  AlertTriangle,
  Building2,
  Bus,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  CreditCard,
  Edit3,
  KeyRound,
  Lock,
  MessageCircle,
  Plus,
  ShieldCheck,
  Sparkles,
  Stamp,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  computeCompanyLicenseStatus,
  computePackageBillingSummary,
  computePlanQuotaStatus,
  createDriverInvite,
  deleteDriverInvite,
  removeAccessGrant,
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
import {getPublicShareUrl, getRoleShareUrl} from '../utils/appUrls';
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
  const driverShareUrl = getRoleShareUrl(baseAppUrl, 'chofer');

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
            className="rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 text-xs font-extrabold text-white whitespace-nowrap"
          >
            Cambiar a {betterPlanHint.recommendedPackage.name}
          </button>
        </div>
      )}

      {quotaStatus.exceedsPostTrialLimit && (
        <div className="rounded-2xl border border-amber-400 bg-amber-50 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-amber-950">
          <div className="flex items-start gap-2.5 text-xs max-w-2xl">
            <Lock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-extrabold">
                Superas el cupo de tu plan actual tras terminar la prueba gratuita
              </p>
              <p className="text-[11px] text-amber-900 mt-0.5">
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
              className="rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 text-xs font-extrabold text-white"
            >
              Agregar más unidades
            </button>
            {onOpenPackagesSettings && (
              <button
                type="button"
                onClick={onOpenPackagesSettings}
                className="rounded-xl border border-amber-400 bg-white hover:bg-amber-100 px-3.5 py-2 text-xs font-extrabold text-amber-950"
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
                  <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-[11px] font-bold text-zinc-300">
                    RUC {companyRuc}
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-400">
                {quotaStatus.packageName} · Vence: <strong className="text-zinc-200">{endsDateStr}</strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openReportPayment(quotaStatus.extraBuses)}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-3.5 py-2 text-xs font-black text-zinc-950 whitespace-nowrap cursor-pointer"
            >
              <CreditCard className="h-4 w-4" />
              <span>Ya pagué / Reportar pago</span>
            </button>
            <button
              type="button"
              onClick={() => setShowPlanContact((v) => !v)}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-400/15 px-3.5 py-2 text-xs font-extrabold text-amber-300 hover:bg-amber-400/25 whitespace-nowrap"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>
                {effectiveLicenseStatus.inTrial
                  ? `Prueba: ${effectiveLicenseStatus.daysRemaining}d · Soporte`
                  : `Plan: ${effectiveLicenseStatus.daysRemaining}d`}
              </span>
            </button>
          </div>
        </div>

        {/* KPIs claros de flota y cupo (Usuarios = Buses + 1 Dueño) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
            <div className="font-mono text-xl font-extrabold tabular-nums text-white">
              {quotaStatus.activeBuses} / {quotaStatus.allowedBuses}
            </div>
            <div className="text-[11px] font-semibold text-zinc-400">Buses Registrados</div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
            <div className="font-mono text-xl font-extrabold tabular-nums text-emerald-400">
              {quotaStatus.activeUsers} / {quotaStatus.allowedUsers}
            </div>
            <div className="text-[11px] font-semibold text-zinc-400">Usuarios (Dueño + Buses)</div>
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

        {/* Resumen de Plan y Acciones Rápidas */}
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="min-w-0">
            <span className="text-zinc-400">Plan actual: </span>
            <span className="font-bold text-white">{quotaStatus.packageName}</span>
            <span className="text-zinc-400">
              {' '}· Cupo:{' '}
              <strong className="font-mono text-white">
                {quotaStatus.allowedUsers} usuarios ({quotaStatus.allowedBuses} buses + 1 dueño)
              </strong>
              {quotaStatus.inTrial
                ? ' · Prueba 7 días (máx. 3 buses)'
                : ` · S/ ${billingSummary.totalMonthlyPen.toFixed(2)}/mes`}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openReportPayment(quotaStatus.extraBuses + 1, 'buses_extra')}
              className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/25"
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
              className="rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-[11px] font-bold text-zinc-200 hover:bg-zinc-700"
            >
              Reducir buses / Cambiar a plan menor
            </button>
            {onOpenPackagesSettings && (
              <button
                type="button"
                onClick={onOpenPackagesSettings}
                className="rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-[11px] font-bold text-zinc-100 hover:bg-zinc-700"
              >
                Tarifario y Ajustes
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
          {/* SECCIÓN ACORDEÓN 1: Registrar Conductores de la Empresa */}
          <div className="kronos-surface rounded-2xl border border-zinc-300 overflow-hidden">
            <button
              type="button"
              onClick={toggleDriversAccordion}
              aria-expanded={driversAccordionOpen}
              className="w-full p-4 sm:p-5 flex items-center justify-between gap-3 text-left hover:bg-zinc-50/80 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-emerald-400">
                  <UserPlus className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm sm:text-base font-extrabold text-zinc-950">
                      Registrar conductores
                    </h2>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold tabular-nums ${
                        quotaStatus.activeUsers >= quotaStatus.allowedUsers
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-emerald-100 text-emerald-900'
                      }`}
                    >
                      Conductores: {activeDriverSeats} de {Math.max(0, quotaStatus.allowedUsers - 1)} · Usuarios: {quotaStatus.activeUsers} de {quotaStatus.allowedUsers}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-600 truncate">
                    Asigna conductores a tus buses (1 cuenta dueño + {quotaStatus.allowedBuses}{' '}
                    buses permitidos).
                  </p>
                </div>
              </div>
              <ChevronDown
                className={`h-5 w-5 text-zinc-600 shrink-0 transition-transform duration-300 ${
                  driversAccordionOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            <div
              className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
                driversAccordionOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
              }`}
            >
              <div className="overflow-hidden">
                <div className="px-4 sm:px-5 pb-5 pt-1 space-y-4 border-t border-zinc-200">
                  {(!quotaStatus.active || !quotaStatus.canAddUser) && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
                      <div className="flex items-start gap-2">
                        <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-extrabold">
                            {!quotaStatus.active
                              ? 'Prueba o plan vencido: registro de conductores bloqueado.'
                              : `Has alcanzado el límite de usuarios (${quotaStatus.activeUsers} de ${quotaStatus.allowedUsers}).`}
                          </p>
                          <p className="text-[11px] text-amber-800 mt-0.5">
                            Agrega más unidades o mejora tu plan para habilitar cupos adicionales sin perder tus datos.
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => openReportPayment(quotaStatus.extraBuses + 1)}
                          className="rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-[11px] font-extrabold text-white"
                        >
                          Agregar más unidades
                        </button>
                        {onOpenPackagesSettings && (
                          <button
                            type="button"
                            onClick={onOpenPackagesSettings}
                            className="rounded-lg border border-amber-400 bg-white hover:bg-amber-100 px-3 py-1.5 text-[11px] font-extrabold text-amber-950"
                          >
                            Mejorar plan
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <form
                    onSubmit={handleRegisterConductor}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-2"
                  >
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
                      <span className="text-xs font-bold text-zinc-700">
                        Correo de Acceso (Opcional)
                      </span>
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
                        disabled={savingDriver || !quotaStatus.canAddUser}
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
                                {inv.driverLicense && (
                                  <span className="font-mono">Lic: {inv.driverLicense}</span>
                                )}
                                {inv.driverPhone && (
                                  <span className="font-mono">Tel: {inv.driverPhone}</span>
                                )}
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
                                <div className="text-xs font-extrabold text-zinc-950">
                                  {grant.displayName}
                                </div>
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
              </div>
            </div>
          </div>

          {/* SECCIÓN ACORDEÓN 2: Unidades de Flota */}
          <div className="kronos-surface rounded-2xl border border-zinc-300 overflow-hidden">
            <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={toggleBusesAccordion}
                aria-expanded={busesAccordionOpen}
                className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400 text-zinc-950 shrink-0">
                  <Bus className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm sm:text-base font-extrabold text-zinc-950">
                      Unidades de flota
                    </h2>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold tabular-nums ${
                        quotaStatus.activeBuses >= quotaStatus.allowedBuses
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-emerald-100 text-emerald-900'
                      }`}
                    >
                      Buses: {quotaStatus.activeBuses} de {quotaStatus.allowedBuses}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-600 truncate">
                    Selecciona o edita cualquier unidad de tu empresa.
                  </p>
                </div>
                <ChevronDown
                  className={`h-5 w-5 text-zinc-600 shrink-0 ml-1 transition-transform duration-300 ${
                    busesAccordionOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              <button
                type="button"
                onClick={handleOpenAddBusGuarded}
                className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold whitespace-nowrap ${
                  quotaStatus.canAddBus
                    ? 'bg-zinc-900 text-white hover:bg-zinc-800'
                    : 'bg-amber-100 border border-amber-300 text-amber-950 hover:bg-amber-200'
                }`}
              >
                <Plus className="h-4 w-4" />
                <span>{quotaStatus.canAddBus ? 'Agregar Bus' : 'Agregar más unidades'}</span>
              </button>
            </div>

            <div
              className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
                busesAccordionOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
              }`}
            >
              <div className="overflow-hidden">
                <div className="px-4 sm:px-5 pb-4 pt-2 space-y-3 border-t border-zinc-200">
                  {(!quotaStatus.active || !quotaStatus.canAddBus) && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
                      <span className="font-bold">
                        {!quotaStatus.active
                          ? 'Plan vencido: no puedes registrar nuevas unidades hasta renovar.'
                          : `Cupo completo (${quotaStatus.activeBuses} de ${quotaStatus.allowedBuses} buses).`}
                      </span>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => openReportPayment(quotaStatus.extraBuses + 1)}
                          className="rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-[11px] font-extrabold text-white"
                        >
                          Agregar más unidades
                        </button>
                        {onOpenPackagesSettings && (
                          <button
                            type="button"
                            onClick={onOpenPackagesSettings}
                            className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-[11px] font-extrabold text-amber-950"
                          >
                            Mejorar plan
                          </button>
                        )}
                      </div>
                    </div>
                  )}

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
              </div>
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
        onClose={() => setPaymentModalOpen(false)}
        onSubmitted={() => {
          onNotify?.(
            'Pago reportado correctamente. El desarrollador verificará y activará tu plan.',
            'ok'
          );
        }}
        onNotify={(text, tone) => onNotify?.(text, tone)}
      />

      {downgradeModalOpen && (
        <div className="fixed inset-0 z-50 bg-zinc-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmDowngrade}
            className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 bg-zinc-900 text-white">
              <h3 className="text-sm font-black">Reducir buses / Cambiar a plan menor</h3>
              <p className="text-[11px] text-zinc-300 mt-0.5">
                Se aplicará en tu próxima renovación (sin reembolso ni pérdida de registros).
              </p>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
                <p className="font-bold">Cómo funciona el cambio:</p>
                <ul className="list-disc pl-4 mt-1 space-y-0.5 text-[11px]">
                  <li>No hay devolución ni reembolso por días ya pagados del ciclo actual.</li>
                  <li>No se borran tus buses ni los registros de garita o asistencias.</li>
                  <li>
                    Si en la próxima renovación tienes más buses que el nuevo límite, se bloqueará crear nuevos buses hasta ajustar o ampliar.
                  </li>
                </ul>
              </div>
              <label className="block">
                <span className="font-bold text-zinc-700">Plan deseado para próxima renovación</span>
                <select
                  value={downgradeTargetPkgId}
                  onChange={(e) => setDowngradeTargetPkgId(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-900"
                >
                  {empresaPackages.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {p.includedBuses} buses (S/ {p.pricePen.toFixed(2)}/mes)
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="font-bold text-zinc-700">Reducir buses adicionales (opcional)</span>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={downgradeBusReduction}
                  onChange={(e) => setDowngradeBusReduction(Math.max(0, Number(e.target.value) || 0))}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-xs font-bold"
                />
              </label>
              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-100">
                <button
                  type="button"
                  onClick={() => setDowngradeModalOpen(false)}
                  className="min-h-[38px] rounded-xl border border-zinc-300 px-4 text-xs font-bold text-zinc-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingDowngrade || !isOnline}
                  className="min-h-[38px] rounded-xl bg-zinc-900 px-4 text-xs font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  {savingDowngrade ? 'Guardando...' : 'Programar para renovación'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
