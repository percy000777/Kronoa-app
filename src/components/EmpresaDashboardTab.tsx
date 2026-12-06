import React, {useEffect, useMemo, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Info,
  MessageCircle,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import {
  EXPORT_LOCKED_OWNER_MESSAGE,
  formatLimaCutoffDateFull,
  getBillingState,
} from '../services/billingState';
import {
  computePackageBillingSummary,
  computePlanQuotaStatus,
  OWNER_ADMIN_EMAIL,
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
  PaymentOperationType,
  PaymentRequest,
  PlatformSettingsConfig,
  PlanQuotaStatus,
  PricingPackage,
} from '../types';
import {
  formatDayMonthShort,
  formatShortDmy,
  GARITA_ALERT_HOUR_EVENT,
  getLastNDaysYmd,
  getLimaCurrentHhMm,
  readGaritaAlertHour,
  writeGaritaAlertHour,
} from '../utils/operationalDate';
import {PaymentHistoryList, PaymentReportModal} from './PaymentReportModal';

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
  readOnlyPreview?: boolean;
  onOpenPackagesSettings?: () => void;
  onSelectBus?: (busId: string) => void;
  onUpdateBusLocal?: (bus: BusUnit) => Promise<void>;
  onOpenNewBus?: () => void;
  onOpenEditBus?: (bus: BusUnit) => void;
  onRequestPlanRenewal?: () => Promise<void>;
  onNotify?: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}

function normalizeWaDigits(raw?: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 9 && digits.startsWith('9')) {
    return `51${digits}`;
  }
  return digits;
}

function recordMatchesBus(record: DailyRecord, bus: BusUnit): boolean {
  if (record.busId) return record.busId === bus.id;
  return record.plate.trim().toUpperCase() === bus.plate.trim().toUpperCase();
}

function signatureMatchesBus(sig: GaritaSignatures, bus: BusUnit): boolean {
  if (sig.busId) return sig.busId === bus.id;
  return (sig.plate || '').trim().toUpperCase() === bus.plate.trim().toUpperCase();
}

export const EmpresaDashboardTab: React.FC<EmpresaDashboardTabProps> = ({
  user,
  company,
  driverLicense,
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
  pricingPackages = [],
  readOnlyPreview = false,
  onNotify,
}) => {
  const [showHowToPay, setShowHowToPay] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentModalExtraBuses, setPaymentModalExtraBuses] = useState(0);
  const [paymentModalOpType, setPaymentModalOpType] = useState<PaymentOperationType>('renovacion');
  const [paymentModalInitialPkg, setPaymentModalInitialPkg] = useState<PricingPackage | null>(null);
  const [limaClockTick, setLimaClockTick] = useState(() => Date.now());

  const companyName =
    company?.companyName ||
    driverLicense?.companyName ||
    activeBus?.clientCompany ||
    'Mi Empresa de Transportes';
  const companyRuc = company?.ruc || driverLicense?.ruc || activeBus?.companyRuc || '';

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

  const [garitaAlertHour, setGaritaAlertHour] = useState<string>(() =>
    readGaritaAlertHour(effectiveCompany.id)
  );

  useEffect(() => {
    setGaritaAlertHour(readGaritaAlertHour(effectiveCompany.id));
    const syncAlertHour = () => {
      setGaritaAlertHour(readGaritaAlertHour(effectiveCompany.id));
    };
    window.addEventListener(GARITA_ALERT_HOUR_EVENT, syncAlertHour);
    return () => window.removeEventListener(GARITA_ALERT_HOUR_EVENT, syncAlertHour);
  }, [effectiveCompany.id]);

  useEffect(() => {
    const timer = window.setInterval(() => setLimaClockTick(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const handleChangeAlertHour = (nextRaw: string) => {
    const saved = writeGaritaAlertHour(effectiveCompany.id, nextRaw);
    setGaritaAlertHour(saved);
  };

  const currentLimaHhMm = useMemo(
    () => getLimaCurrentHhMm(new Date(limaClockTick)),
    [limaClockTick]
  );

  const companyConductoresGrants = useMemo(
    () => accessGrants.filter((g) => g.role === 'chofer'),
    [accessGrants]
  );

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

  const billingState = useMemo(
    () =>
      getBillingState({
        manualSuspended: effectiveCompany.manualSuspended,
        trialEndsAtMs: effectiveCompany.trialEndsAtMs,
        subscriptionEndsAtMs: effectiveCompany.subscriptionEndsAtMs,
      }),
    [
      effectiveCompany.manualSuspended,
      effectiveCompany.trialEndsAtMs,
      effectiveCompany.subscriptionEndsAtMs,
    ]
  );

  const endsDateStr = billingState.cutoffDateYmd
    ? formatLimaCutoffDateFull(billingState.cutoffDateYmd)
    : 'Por confirmar';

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

  // Tarjetas de hoy por bus
  const todayBusSummaries = useMemo(() => {
    const todayRecords = records.filter((r) => r.date === todayStr);
    const todaySigs = signatures.filter((s) => s.date === todayStr);

    return buses.map((bus) => {
      const busRecs = todayRecords.filter((r) => recordMatchesBus(r, bus));
      let lastScanTime = '';
      for (const rec of busRecs) {
        if (rec.time && rec.time > lastScanTime) {
          lastScanTime = rec.time;
        }
      }

      const busSigs = todaySigs.filter((s) => signatureMatchesBus(s, bus));
      const signedSig = busSigs.find((s) => Boolean(s.driver || s.garita || s.returnReceipt));
      const garitaSigned = Boolean(signedSig);

      return {
        bus,
        passengersToday: busRecs.length,
        lastScanLabel: lastScanTime ? lastScanTime.slice(0, 5) : 'Sin escaneos',
        hasScansToday: busRecs.length > 0,
        garitaSigned,
        signedAtLabel:
          signedSig?.garita?.signedAt ||
          signedSig?.driver?.signedAt ||
          signedSig?.returnReceipt?.returnedAt ||
          '',
      };
    });
  }, [buses, records, signatures, todayStr]);

  const totalPassengersToday = useMemo(
    () => todayBusSummaries.reduce((acc, item) => acc + item.passengersToday, 0),
    [todayBusSummaries]
  );

  const signedGaritasToday = useMemo(
    () => todayBusSummaries.filter((item) => item.garitaSigned).length,
    [todayBusSummaries]
  );

  // Alertas simples de hoy
  const busesWithoutScansToday = useMemo(
    () => todayBusSummaries.filter((item) => !item.hasScansToday),
    [todayBusSummaries]
  );

  const isPastGaritaAlertHour = currentLimaHhMm >= garitaAlertHour;
  const busesWithPendingGaritaAlert = useMemo(
    () => (isPastGaritaAlertHour ? todayBusSummaries.filter((item) => !item.garitaSigned) : []),
    [isPastGaritaAlertHour, todayBusSummaries]
  );

  // Historial últimos 7 días por bus
  const last7Days = useMemo(() => getLastNDaysYmd(todayStr, 7), [todayStr]);

  const historyMatrix = useMemo(() => {
    const daySet = new Set(last7Days);
    const countsByBusAndDay = new Map<string, Map<string, number>>();
    for (const bus of buses) {
      const m = new Map<string, number>();
      for (const d of last7Days) m.set(d, 0);
      countsByBusAndDay.set(bus.id, m);
    }

    for (const rec of records) {
      if (!daySet.has(rec.date)) continue;
      const matchedBus = buses.find((b) => recordMatchesBus(rec, b));
      if (!matchedBus) continue;
      const dayMap = countsByBusAndDay.get(matchedBus.id);
      if (!dayMap) continue;
      dayMap.set(rec.date, (dayMap.get(rec.date) || 0) + 1);
    }

    const rows = buses.map((bus) => {
      const dayMap = countsByBusAndDay.get(bus.id);
      const counts = last7Days.map((d) => dayMap?.get(d) || 0);
      const total = counts.reduce((sum, n) => sum + n, 0);
      return {bus, counts, total};
    });

    const dailyTotals = last7Days.map((_, idx) =>
      rows.reduce((sum, row) => sum + row.counts[idx], 0)
    );
    const grandTotal = dailyTotals.reduce((sum, n) => sum + n, 0);
    const maxCell = Math.max(1, ...rows.flatMap((r) => r.counts));

    return {rows, dailyTotals, grandTotal, maxCell};
  }, [buses, records, last7Days]);

  const providerPhone = (platformSettings.providerWhatsapp || '').trim();
  const providerName = (platformSettings.providerName || 'Desarrollador KRONOS').trim();
  const providerEmail = (platformSettings.providerEmail || OWNER_ADMIN_EMAIL).trim().toLowerCase();
  const providerWaDigits = normalizeWaDigits(providerPhone);
  const exactPlanAmountPen = billingSummary.totalMonthlyPen;

  const billingStatusCopy = useMemo(() => {
    switch (billingState.state) {
      case 'SUSPENDED':
        return {
          label: 'Cuenta suspendida',
          toneClass: 'text-red-700',
          boxClass: 'border-red-300 bg-red-50 text-red-950',
          detail: 'Comunícate con el proveedor para regularizar tu suscripción.',
        };
      case 'EXPORT_LOCKED':
        return {
          label: 'Exportación pausada',
          toneClass: 'text-amber-800',
          boxClass: 'border-amber-300 bg-amber-50 text-amber-950',
          detail: EXPORT_LOCKED_OWNER_MESSAGE,
        };
      case 'GRACE':
        return {
          label: 'En período de gracia',
          toneClass: 'text-amber-800',
          boxClass: 'border-amber-300 bg-amber-50 text-amber-950',
          detail: `Plan vencido hace ${billingState.daysOverdue} día(s). Reporta tu pago para evitar pausa de PDF y Excel.`,
        };
      case 'WARNING':
        return {
          label: `Vence en ${billingState.daysUntilCutoff} día(s)`,
          toneClass: 'text-amber-800',
          boxClass: 'border-amber-300 bg-amber-50 text-amber-950',
          detail: `Tu ${billingState.inTrial ? 'prueba gratuita' : 'plan'} vence el ${endsDateStr}.`,
        };
      default:
        return {
          label: billingState.inTrial ? 'Prueba activa' : 'Plan al día',
          toneClass: 'text-emerald-700',
          boxClass: 'border-zinc-200 bg-zinc-50 text-zinc-900',
          detail: `Vigente hasta el ${endsDateStr}.`,
        };
    }
  }, [billingState, endsDateStr]);

  const openReportPayment = (
    extraBuses = quotaStatus.extraBuses,
    opType: PaymentOperationType = 'renovacion',
    initialPkg: PricingPackage | null = currentCompanyPackage
  ) => {
    if (readOnlyPreview) return;
    setPaymentModalExtraBuses(Math.max(0, extraBuses));
    setPaymentModalOpType(opType);
    setPaymentModalInitialPkg(initialPkg);
    setPaymentModalOpen(true);
  };

  const handleCopyProviderPhone = async () => {
    if (!providerPhone) return;
    try {
      await navigator.clipboard.writeText(providerPhone);
      setCopiedPhone(true);
      window.setTimeout(() => setCopiedPhone(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const waPayMessage = `Hola ${providerName}, quiero pagar mi plan de KRONOS para ${companyName}${
    companyRuc ? ` (RUC ${companyRuc})` : ''
  }.\nPlan: ${quotaStatus.packageName} (${quotaStatus.allowedBuses} buses)\nMonto: S/ ${exactPlanAmountPen.toFixed(
    2
  )}\nMi correo: ${user.email || effectiveCompany.ownerEmail}`;

  const waPayHref = providerWaDigits
    ? `https://wa.me/${providerWaDigits}?text=${encodeURIComponent(waPayMessage)}`
    : `https://wa.me/?text=${encodeURIComponent(waPayMessage)}`;

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      {/* 1. Cabecera Limpia del Resumen (Solo Lectura, Móvil Primero) */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 sm:p-5 text-white space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900 text-emerald-400">
              <Building2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-white truncate">
                {companyName}
              </h1>
              <p className="text-xs sm:text-sm text-zinc-300 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                {companyRuc && <span className="font-mono">RUC {companyRuc}</span>}
                {companyRuc && <span aria-hidden="true">·</span>}
                <span>Hoy {formatShortDmy(todayStr)}</span>
                <span aria-hidden="true">·</span>
                <span>Hora Lima {currentLimaHhMm}</span>
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right text-xs text-zinc-400">
            <div>Resumen operativo</div>
            <div className="font-semibold text-zinc-200">Solo lectura en vivo</div>
          </div>
        </div>

        {/* 3 Indicadores rápidos del día */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-3">
            <div className="text-xs font-medium text-zinc-400">Pasajeros hoy</div>
            <div className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-white">
              {totalPassengersToday}
            </div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-3">
            <div className="text-xs font-medium text-zinc-400">Garitas firmadas</div>
            <div className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-emerald-400">
              {signedGaritasToday} / {buses.length}
            </div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-3">
            <div className="text-xs font-medium text-zinc-400">Buses activos</div>
            <div className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-zinc-100">
              {buses.length}
            </div>
          </div>
        </div>
      </section>

      {/* Aviso de cobranza si requiere atención */}
      {billingState.state !== 'ACTIVE' && (
        <section
          className={`rounded-2xl border px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 ${billingStatusCopy.boxClass}`}
        >
          <div className="flex items-start gap-2.5 text-sm min-w-0 flex-1">
            <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="font-extrabold">{billingStatusCopy.label}</div>
              <p className="text-xs sm:text-sm mt-0.5">{billingStatusCopy.detail}</p>
            </div>
          </div>
          {!readOnlyPreview && (
            <button
              type="button"
              onClick={() => setShowHowToPay(true)}
              className="min-h-[44px] rounded-xl bg-zinc-900 px-4 py-2 text-xs sm:text-sm font-extrabold text-white hover:bg-zinc-800 whitespace-nowrap shrink-0"
            >
              Ver cómo pagar
            </button>
          )}
        </section>
      )}

      {/* 2. Alertas Simples (Bus sin escaneos + Garita sin firmar según hora configurable) */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-zinc-950">Alertas de hoy</h2>
            <p className="text-xs sm:text-sm text-zinc-600">
              Detecta buses sin movimiento o garitas pendientes según tu hora de corte.
            </p>
          </div>

          <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-zinc-700">
            <span>Alerta garita desde</span>
            <input
              type="time"
              value={garitaAlertHour}
              disabled={readOnlyPreview}
              onChange={(e) => handleChangeAlertHour(e.target.value)}
              aria-label="Hora de alerta de garita sin firmar"
              className="min-h-[44px] rounded-xl border border-zinc-300 bg-white px-2.5 font-mono text-sm font-bold text-zinc-950 focus:border-zinc-900 focus:outline-none disabled:opacity-60"
            />
          </label>
        </div>

        <div className="space-y-2.5">
          {busesWithoutScansToday.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-1.5 text-amber-950">
              <div className="flex items-center gap-2 text-sm font-extrabold">
                <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" />
                <span>
                  {busesWithoutScansToday.length}{' '}
                  {busesWithoutScansToday.length === 1
                    ? 'bus sin escaneos hoy'
                    : 'buses sin escaneos hoy'}
                </span>
              </div>
              <ul className="text-xs sm:text-sm text-amber-900 space-y-1 pl-6 list-disc">
                {busesWithoutScansToday.map(({bus}) => (
                  <li key={bus.id}>
                    <span className="font-mono font-bold text-zinc-950">{bus.plate}</span> ·{' '}
                    {bus.route} · Conductor: {bus.driverName || 'Sin asignar'}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {busesWithPendingGaritaAlert.length > 0 && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 p-3.5 space-y-1.5 text-rose-950">
              <div className="flex items-center gap-2 text-sm font-extrabold">
                <Clock className="h-4 w-4 text-rose-700 shrink-0" />
                <span>
                  Garita sin firmar después de las {garitaAlertHour} (Lima)
                </span>
              </div>
              <ul className="text-xs sm:text-sm text-rose-900 space-y-1 pl-6 list-disc">
                {busesWithPendingGaritaAlert.map(({bus}) => (
                  <li key={bus.id}>
                    <span className="font-mono font-bold text-zinc-950">{bus.plate}</span> ·{' '}
                    {bus.route} · Conductor: {bus.driverName || 'Sin asignar'}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {busesWithoutScansToday.length === 0 && busesWithPendingGaritaAlert.length === 0 && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 flex items-start gap-2.5 text-sm text-emerald-950">
              <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Operación sin alertas pendientes</div>
                <div className="text-xs sm:text-sm text-emerald-900">
                  {buses.length === 0
                    ? 'Aún no registras buses en Ajustes.'
                    : isPastGaritaAlertHour
                    ? 'Todos los buses registraron escaneos y tienen su garita firmada hoy.'
                    : `Todos los buses tienen escaneos hoy. La alerta de garita se activará desde las ${garitaAlertHour}.`}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 3. Tarjetas de Hoy por Bus */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2 px-1">
          <h2 className="text-base font-extrabold text-zinc-950">Estado de hoy por bus</h2>
          <span className="text-xs font-semibold text-zinc-600">
            {buses.length} {buses.length === 1 ? 'unidad' : 'unidades'}
          </span>
        </div>

        {todayBusSummaries.length === 0 ? (
          <div className="rounded-2xl border border-zinc-200 bg-white p-6 text-center text-sm text-zinc-600">
            No tienes buses registrados todavía. Registra tus unidades en la pestaña{' '}
            <strong className="text-zinc-900">Ajustes</strong>.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {todayBusSummaries.map(
              ({bus, passengersToday, lastScanLabel, hasScansToday, garitaSigned}) => (
                <article
                  key={bus.id}
                  className="rounded-2xl border border-zinc-200 bg-white p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="font-mono text-base font-extrabold text-zinc-950 truncate">
                        {bus.plate}
                      </h3>
                      <span className="text-xs font-semibold text-zinc-500 shrink-0">
                        Turno {bus.shift}
                      </span>
                    </div>
                    <div className="text-sm font-medium text-zinc-800 truncate">{bus.route}</div>
                    <div className="text-xs text-zinc-600 truncate">
                      Conductor: {bus.driverName || 'Sin asignar'}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-zinc-100">
                    <div>
                      <div className="text-[11px] font-medium text-zinc-500">Embarcados</div>
                      <div className="font-mono text-lg font-extrabold tabular-nums text-zinc-950">
                        {passengersToday}
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] font-medium text-zinc-500">Últ. escaneo</div>
                      <div
                        className={`font-mono text-sm font-bold tabular-nums mt-1 ${
                          hasScansToday ? 'text-zinc-900' : 'text-amber-700'
                        }`}
                      >
                        {lastScanLabel}
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] font-medium text-zinc-500">Garita</div>
                      <div
                        className={`mt-1 inline-flex items-center gap-1 text-xs sm:text-sm font-bold ${
                          garitaSigned ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {garitaSigned ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <Clock className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span>{garitaSigned ? 'Firmada' : 'Pendiente'}</span>
                      </div>
                    </div>
                  </div>
                </article>
              )
            )}
          </div>
        )}
      </section>

      {/* 4. Historial de 7 Días por Bus */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-zinc-700 shrink-0" />
            <h2 className="text-base font-extrabold text-zinc-950">
              Historial de últimos 7 días por bus
            </h2>
          </div>
          <span className="text-xs font-semibold text-zinc-600 tabular-nums">
            Total 7 días: <strong className="text-zinc-950">{historyMatrix.grandTotal}</strong>{' '}
            pasajeros
          </span>
        </div>

        {buses.length === 0 ? (
          <p className="text-sm text-zinc-600 py-2">
            Registra al menos un bus para ver la evolución de los últimos 7 días.
          </p>
        ) : (
          <div className="overflow-x-auto -mx-1 px-1">
            <table className="w-full min-w-[540px] border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-zinc-200 text-zinc-500">
                  <th className="py-2 pr-3 font-semibold sticky left-0 bg-white">Bus</th>
                  {last7Days.map((ymd, idx) => {
                    const isTodayCol = idx === last7Days.length - 1;
                    return (
                      <th
                        key={ymd}
                        className={`py-2 px-2 text-right font-mono tabular-nums ${
                          isTodayCol ? 'font-extrabold text-zinc-950' : 'font-semibold'
                        }`}
                      >
                        {isTodayCol ? 'Hoy' : formatDayMonthShort(ymd)}
                      </th>
                    );
                  })}
                  <th className="py-2 pl-3 text-right font-semibold text-zinc-800">7d</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {historyMatrix.rows.map(({bus, counts, total}) => (
                  <tr key={bus.id} className="hover:bg-zinc-50">
                    <td className="py-2.5 pr-3 sticky left-0 bg-white">
                      <div className="font-mono font-bold text-zinc-950">{bus.plate}</div>
                      <div className="text-[11px] text-zinc-500 truncate max-w-[140px]">
                        {bus.route}
                      </div>
                    </td>
                    {counts.map((count, idx) => {
                      const ratio = Math.round((count / historyMatrix.maxCell) * 100);
                      const isTodayCol = idx === counts.length - 1;
                      return (
                        <td key={last7Days[idx]} className="py-2 px-2 text-right align-middle">
                          <div
                            className={`font-mono tabular-nums font-bold ${
                              count > 0
                                ? isTodayCol
                                  ? 'text-emerald-700'
                                  : 'text-zinc-900'
                                : 'text-zinc-400 font-normal'
                            }`}
                          >
                            {count}
                          </div>
                          <div className="mt-1 h-1 w-full rounded-full bg-zinc-100 overflow-hidden">
                            {count > 0 && (
                              <div
                                className={`h-full rounded-full ${
                                  isTodayCol ? 'bg-emerald-600' : 'bg-zinc-700'
                                }`}
                                style={{width: `${Math.max(12, ratio)}%`}}
                              />
                            )}
                          </div>
                        </td>
                      );
                    })}
                    <td className="py-2.5 pl-3 text-right font-mono font-extrabold tabular-nums text-zinc-950">
                      {total}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-zinc-200 bg-zinc-50 font-bold text-zinc-900">
                  <td className="py-2 pr-3 sticky left-0 bg-zinc-50">Total flota</td>
                  {historyMatrix.dailyTotals.map((sum, idx) => (
                    <td
                      key={last7Days[idx]}
                      className="py-2 px-2 text-right font-mono tabular-nums"
                    >
                      {sum}
                    </td>
                  ))}
                  <td className="py-2 pl-3 text-right font-mono tabular-nums text-zinc-950">
                    {historyMatrix.grandTotal}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      {/* 5. Tarjeta "Mi Plan" + Cómo Pagar (Yape / Plin / Transferencia) */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="text-xs font-semibold text-zinc-500">Mi plan</div>
            <h2 className="text-lg font-extrabold text-zinc-950">
              {quotaStatus.packageName}
            </h2>
            <p className="text-xs sm:text-sm text-zinc-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className={`font-bold ${billingStatusCopy.toneClass}`}>
                {billingStatusCopy.label}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Vence: <strong className="text-zinc-900">{endsDateStr}</strong>
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setShowHowToPay((v) => !v)}
              className={`min-h-[44px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-extrabold transition-colors whitespace-nowrap ${
                showHowToPay
                  ? 'border-zinc-900 bg-zinc-900 text-white'
                  : 'border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-100'
              }`}
            >
              <Wallet className="h-4 w-4 shrink-0" />
              <span>{showHowToPay ? 'Ocultar cómo pagar' : 'Cómo pagar'}</span>
            </button>
            {!readOnlyPreview && (
              <button
                type="button"
                onClick={() => openReportPayment(quotaStatus.extraBuses)}
                className="min-h-[44px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-sm font-extrabold text-white whitespace-nowrap"
              >
                <CreditCard className="h-4 w-4 shrink-0" />
                <span>Reportar pago</span>
              </button>
            )}
          </div>
        </div>

        {/* Datos clave del plan */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-sm">
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5">
            <div className="text-xs font-medium text-zinc-600">Buses usados vs permitidos</div>
            <div className="mt-0.5 font-mono text-base font-extrabold tabular-nums text-zinc-950">
              {quotaStatus.activeBuses} / {quotaStatus.allowedBuses} buses
            </div>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5">
            <div className="text-xs font-medium text-zinc-600">Fecha de vencimiento</div>
            <div className="mt-0.5 font-mono text-base font-extrabold tabular-nums text-zinc-950">
              {endsDateStr}
            </div>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5">
            <div className="text-xs font-medium text-zinc-600">Monto mensual del plan</div>
            <div className="mt-0.5 font-mono text-base font-extrabold tabular-nums text-emerald-700">
              S/ {exactPlanAmountPen.toFixed(2)}
            </div>
          </div>
        </div>

        {/* Instrucciones claras de pago manual Yape / Plin / Transferencia */}
        {showHowToPay && (
          <div className="rounded-2xl border border-emerald-300 bg-emerald-50/70 p-4 space-y-3">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-zinc-950">
                  Pago directo por Yape, Plin o Transferencia bancaria
                </h3>
                <p className="text-xs sm:text-sm text-zinc-700 mt-0.5">
                  Realiza el pago al proveedor con el monto exacto de tu plan y luego registra tu
                  número de operación para activar tu período.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl border border-emerald-200 bg-white p-3 space-y-1">
                <div className="text-xs font-medium text-zinc-500">
                  Número Yape / Plin del proveedor
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-base font-extrabold text-zinc-950">
                    {providerPhone || 'Solicitar por WhatsApp'}
                  </span>
                  {providerPhone && (
                    <button
                      type="button"
                      onClick={handleCopyProviderPhone}
                      className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-zinc-50 px-2.5 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                    >
                      {copiedPhone ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedPhone ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  )}
                </div>
                <div className="text-xs text-zinc-600">Titular: {providerName}</div>
              </div>

              <div className="rounded-xl border border-emerald-200 bg-white p-3 space-y-1">
                <div className="text-xs font-medium text-zinc-500">Monto exacto a pagar</div>
                <div className="font-mono text-lg font-extrabold tabular-nums text-emerald-700">
                  S/ {exactPlanAmountPen.toFixed(2)}
                </div>
                <div className="text-xs text-zinc-600">
                  {quotaStatus.packageName} · {quotaStatus.allowedBuses} bus(es)
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2 text-xs text-zinc-700">
              <Info className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
              <span>
                Para pago por transferencia interbancaria o CCI, solicita el número de cuenta por
                WhatsApp o al correo <strong className="font-mono">{providerEmail}</strong>.
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {!readOnlyPreview && (
                <button
                  type="button"
                  onClick={() => openReportPayment(quotaStatus.extraBuses)}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-sm font-extrabold text-white"
                >
                  <CreditCard className="h-4 w-4 shrink-0" />
                  <span>Ya pagué · Llenar formulario</span>
                </button>
              )}
              <a
                href={waPayHref}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-white hover:bg-zinc-100 px-4 py-2 text-sm font-bold text-zinc-900"
              >
                <MessageCircle className="h-4 w-4 text-emerald-700 shrink-0" />
                <span>Consultar por WhatsApp</span>
              </a>
            </div>
          </div>
        )}

        {myPayments.length > 0 && (
          <div className="pt-3 border-t border-zinc-200">
            <PaymentHistoryList payments={myPayments} />
          </div>
        )}
      </section>

      {!readOnlyPreview && (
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
              'Pago reportado correctamente. El proveedor verificará tu comprobante y activará tu plan.',
              'ok'
            );
          }}
          onNotify={(text, tone) => onNotify?.(text, tone)}
        />
      )}
    </div>
  );
};
