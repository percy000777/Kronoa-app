import React, {useEffect, useMemo, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  AlertTriangle,
  Bus,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Edit3,
  Info,
  Lock,
  LogOut,
  MessageCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import type {
  ApisPeruQuotaInfo,
  BillingCycle,
  BusUnit,
  DriverLicense,
  LicenseStatusInfo,
  PackageBillingSummary,
  PaymentRequest,
  PlatformSettingsConfig,
  PricingPackage,
} from '../types';
import {
  EXPORT_LOCKED_OWNER_MESSAGE,
  formatLimaCutoffDateFull,
  getBillingState,
  getLimaYmd,
} from '../services/billingState';
import {fetchMyApisPeruQuota} from '../services/dniResolver';
import {DEFAULT_PRICING_PACKAGES, OWNER_ADMIN_EMAIL} from '../services/firebaseDb';
import {PaymentHistoryList, PaymentReportModal} from './PaymentReportModal';
import {PricingCardsSection} from './PricingCardsSection';
import {ProviderContactCard} from './ProviderContactCard';

interface DriverPlanTabProps {
  user: User | null;
  license: DriverLicense | null;
  licenseStatus: LicenseStatusInfo;
  platformSettings: PlatformSettingsConfig;
  pricingPackages?: PricingPackage[];
  myPayments?: PaymentRequest[];
  buses: BusUnit[];
  activeBus: BusUnit;
  pendingSyncCount: number;
  isOnline: boolean;
  isExpiredGate?: boolean;
  isCompanyAssignedDriver?: boolean;
  accountType?: 'conductor' | 'empresa';
  empresaId?: string;
  companyName?: string;
  canCreateBus?: boolean;
  isSingleBusScoped?: boolean;
  billingSummary?: PackageBillingSummary;
  syncing?: boolean;
  refreshing?: boolean;
  requestingRenewal?: boolean;
  onSelectBus: (busId: string) => void;
  onOpenNewBus: () => void;
  onOpenEditBus: (bus: BusUnit) => void;
  onSyncNow: () => Promise<void>;
  onRefreshStatus: () => Promise<void>;
  onRequestPlanRenewal?: () => Promise<void>;
  onNotify?: (text: string, tone?: 'ok' | 'err' | 'info') => void;
  onSignOut: () => Promise<void>;
}

function normalizeWaDigits(raw?: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 9 && digits.startsWith('9')) {
    return `51${digits}`;
  }
  return digits;
}

export const DriverPlanTab: React.FC<DriverPlanTabProps> = ({
  user,
  license,
  licenseStatus,
  platformSettings,
  pricingPackages = [],
  myPayments = [],
  buses,
  activeBus,
  pendingSyncCount,
  isOnline,
  isExpiredGate = false,
  isCompanyAssignedDriver = false,
  accountType = 'conductor',
  empresaId,
  companyName,
  canCreateBus = false,
  isSingleBusScoped = true,
  billingSummary,
  syncing = false,
  refreshing = false,
  requestingRenewal = false,
  onSelectBus,
  onOpenNewBus,
  onOpenEditBus,
  onSyncNow,
  onRefreshStatus,
  onRequestPlanRenewal,
  onNotify,
  onSignOut,
}) => {
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [selectedPlanForModal, setSelectedPlanForModal] = useState<PricingPackage | null>(null);
  const [selectedExtraBuses, setSelectedExtraBuses] = useState<number>(0);
  const [selectedCycle, setSelectedCycle] = useState<BillingCycle>('mensual');
  const [showHowToPay, setShowHowToPay] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [apisPeruQuota, setApisPeruQuota] = useState<ApisPeruQuotaInfo | null>(null);

  useEffect(() => {
    if (!isOnline || isCompanyAssignedDriver || !user) return;
    let cancelled = false;
    void fetchMyApisPeruQuota().then((q) => {
      if (!cancelled && q) setApisPeruQuota(q);
    });
    return () => {
      cancelled = true;
    };
  }, [isOnline, isCompanyAssignedDriver, user]);

  const isEmpresaMode = accountType === 'empresa';
  const driverEmail = user?.email || license?.email || '';
  const driverName =
    (isEmpresaMode && companyName) ||
    license?.displayName ||
    user?.displayName ||
    activeBus.driverName ||
    'Conductor';

  const billingState = useMemo(() => {
    if (license) {
      return getBillingState({
        manualSuspended: Boolean(license.manualSuspended),
        trialEndsAtMs: Number(license.trialEndsAtMs || 0),
        subscriptionEndsAtMs: Number(license.subscriptionEndsAtMs || 0),
      });
    }
    return getBillingState({
      manualSuspended: licenseStatus.status === 'SUSPENDED',
      trialEndsAtMs: licenseStatus.inTrial ? licenseStatus.effectiveEndsAtMs : 0,
      subscriptionEndsAtMs:
        !licenseStatus.inTrial && licenseStatus.effectiveEndsAtMs > 0
          ? licenseStatus.effectiveEndsAtMs
          : 0,
    });
  }, [license, licenseStatus]);

  const endsDateStr = billingState.cutoffDateYmd
    ? formatLimaCutoffDateFull(billingState.cutoffDateYmd)
    : 'Por confirmar';

  const recentlyActivated = Boolean(
    license?.lastActivatedAtMs &&
      Date.now() - license.lastActivatedAtMs <= 72 * 60 * 60 * 1000 &&
      billingState.state === 'ACTIVE' &&
      !billingState.inTrial
  );

  const driverPackages = useMemo(() => {
    const source = pricingPackages.length > 0 ? pricingPackages : DEFAULT_PRICING_PACKAGES;
    const filtered = source.filter((p) => p.active && p.target === accountType);
    return filtered.length > 0
      ? filtered
      : DEFAULT_PRICING_PACKAGES.filter((p) => p.target === accountType);
  }, [pricingPackages, accountType]);

  const currentPackage = useMemo(
    () =>
      driverPackages.find((p) => p.id === (license?.packageId || billingSummary?.packageId)) ||
      driverPackages[0] ||
      null,
    [driverPackages, license?.packageId, billingSummary?.packageId]
  );

  const exactPlanAmountPen =
    billingSummary?.totalMonthlyPen ??
    currentPackage?.pricePen ??
    Number(platformSettings.driverMonthlyFeePen ?? 10);

  const providerPhone = (platformSettings.providerWhatsapp || '').trim();
  const providerName = (platformSettings.providerName || 'Desarrollador KRONOS').trim();
  const providerEmail = (platformSettings.providerEmail || OWNER_ADMIN_EMAIL).trim().toLowerCase();
  const providerWaDigits = normalizeWaDigits(providerPhone);

  const waPayMessage = `Hola ${providerName}, quiero pagar mi plan personal de KRONOS (${
    activeBus.plate || 'Mi Bus'
  }).\nPlan: ${currentPackage?.name || billingSummary?.packageName || 'Conductor'}\nMonto: S/ ${exactPlanAmountPen.toFixed(
    2
  )}\nMi correo: ${driverEmail}`;
  const waPayHref = providerWaDigits
    ? `https://wa.me/${providerWaDigits}?text=${encodeURIComponent(waPayMessage)}`
    : `https://wa.me/?text=${encodeURIComponent(waPayMessage)}`;

  // Seguridad estricta: Un chofer asignado por una empresa NO ve tarifario, planes ni pagos.
  if (isCompanyAssignedDriver) {
    return (
      <div className="mx-auto max-w-lg mt-4 space-y-4">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-5 text-white shadow-xl space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-extrabold text-red-400">Acceso suspendido</div>
              <h1 className="mt-0.5 font-display text-lg font-extrabold text-white">
                Acceso pausado temporalmente
              </h1>
            </div>
          </div>
          <p className="text-sm leading-relaxed text-zinc-200">
            Tu cuenta pertenece a una flota ({activeBus.clientCompany || 'Empresa'}) y el acceso
            se encuentra suspendido temporalmente. Comunícate con tu administrador para restablecerlo.
          </p>
          {!isOnline && (
            <div className="rounded-xl border border-amber-400/50 bg-amber-500/15 px-3.5 py-2.5 text-xs sm:text-sm text-amber-100">
              Sin señal de internet: conecta el equipo para verificar si el acceso fue restablecido.
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={refreshing || !isOnline}
              onClick={() => void onRefreshStatus()}
              className="min-h-[48px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Verificando...' : 'Verificar acceso'}</span>
            </button>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-sm font-bold text-zinc-200 hover:bg-zinc-800"
            >
              <LogOut className="h-4 w-4" />
              <span>Cerrar Sesión</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const daysRemaining = billingState.state === 'ACTIVE' || billingState.state === 'WARNING'
    ? Math.max(0, billingState.daysUntilCutoff)
    : 0;

  const statusConfig =
    billingState.state === 'SUSPENDED'
      ? {
          kicker: 'Cuenta suspendida',
          kickerColor: 'text-rose-400',
          iconBg: 'bg-red-600 text-white',
          shortLabel: 'Suspendida',
          shortColor: 'text-rose-400',
          title: 'Tu cuenta fue suspendida manualmente',
          desc:
            license?.suspensionReason ||
            `El acceso para (${driverEmail}) está pausado temporalmente. Comunícate con el proveedor o reporta tu pago por Yape o Transferencia para reactivarlo.`,
        }
      : billingState.state === 'EXPORT_LOCKED'
      ? {
          kicker: 'Exportación PDF y Excel pausada',
          kickerColor: 'text-amber-300',
          iconBg: 'bg-amber-500 text-zinc-950',
          shortLabel: 'Exportación pausada',
          shortColor: 'text-amber-300',
          title: 'Plan vencido (puedes seguir escaneando)',
          desc: `Tu periodo para (${driverEmail}) venció el ${endsDateStr} (23:59 hora Lima). Tu escáner y sincronización siguen funcionando con normalidad; las descargas PDF y Excel están pausadas hasta renovar.`,
        }
      : billingState.state === 'GRACE'
      ? {
          kicker: `En período de gracia · ${billingState.daysOverdue} día(s) tras el corte`,
          kickerColor: 'text-amber-300',
          iconBg: 'bg-amber-400 text-zinc-950',
          shortLabel: `En gracia (+${billingState.daysOverdue}d)`,
          shortColor: 'text-amber-300',
          title: 'Renueva hoy para mantener tus descargas',
          desc: `Tu ${billingState.inTrial ? 'prueba gratis' : 'plan'} venció el ${endsDateStr} (23:59 hora Lima). Tienes días de gracia con todas las funciones activas; reporta tu pago por Yape o Transferencia.`,
        }
      : billingState.state === 'WARNING'
      ? {
          kicker: `${billingState.inTrial ? 'Prueba gratis' : 'Plan activo'} · Por vencer`,
          kickerColor: 'text-amber-300',
          iconBg: 'bg-amber-400 text-zinc-950',
          shortLabel: `Vence en ${daysRemaining}d`,
          shortColor: 'text-amber-300',
          title:
            daysRemaining === 0
              ? 'Tu plan vence hoy a las 23:59 (hora Lima)'
              : `Tu ${billingState.inTrial ? 'prueba gratis' : 'plan'} vence en ${daysRemaining} día${
                  daysRemaining === 1 ? '' : 's'
                }`,
          desc: `Fecha límite: ${endsDateStr} (23:59 hora Lima). Reporta tu pago por Yape, Plin o Transferencia para renovar sin interrupciones.`,
        }
      : billingState.inTrial
      ? {
          kicker: 'Prueba gratuita activa',
          kickerColor: 'text-emerald-400',
          iconBg: 'bg-emerald-500 text-zinc-950',
          shortLabel: `Prueba (${daysRemaining}d)`,
          shortColor: 'text-emerald-400',
          title: `Tienes ${daysRemaining} día${daysRemaining === 1 ? '' : 's'} gratis restantes`,
          desc: `Tu prueba gratuita vence el ${endsDateStr} (23:59 hora Lima). Puedes activar tu plan mensual por Yape o Transferencia en cualquier momento.`,
        }
      : {
          kicker: 'Plan al día',
          kickerColor: 'text-emerald-400',
          iconBg: 'bg-emerald-500 text-zinc-950',
          shortLabel: `Al día (${daysRemaining}d)`,
          shortColor: 'text-emerald-400',
          title: `Plan activo por ${daysRemaining} día${daysRemaining === 1 ? '' : 's'}`,
          desc: `Vigente hasta el ${endsDateStr} (23:59 hora Lima). Si renuevas antes, los días nuevos se suman a tu fecha vigente.`,
        };

  const handleOpenPaymentModal = (
    pkg?: PricingPackage,
    extraBuses = 0,
    cycleOverride?: BillingCycle
  ) => {
    setSelectedPlanForModal(pkg || currentPackage || driverPackages[0] || null);
    setSelectedExtraBuses(isEmpresaMode ? Math.max(0, extraBuses) : 0);
    if (cycleOverride) setSelectedCycle(cycleOverride);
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

  return (
    <div className={isExpiredGate ? 'mx-auto max-w-2xl mt-4 space-y-4' : 'space-y-4 min-w-0'}>
      {recentlyActivated && (
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 flex items-center gap-3 text-emerald-950 shadow-xs">
          <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="text-xs sm:text-sm">
            <p className="font-black text-emerald-950">¡Tu plan fue activado!</p>
            <p className="text-emerald-800">
              {license?.lastActivatedPlanName || billingSummary?.packageName || 'Plan Conductor'}{' '}
              vigente hasta el <strong>{endsDateStr}</strong> (23:59 Lima).
            </p>
          </div>
        </div>
      )}

      {license?.renewalScheduledStartMs && license?.renewalScheduledEndMs && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs sm:text-sm text-blue-950">
          <p className="font-extrabold">
            Renovación anticipada programada ({license.scheduledPlanName || billingSummary?.packageName || 'Plan Conductor'})
          </p>
          <p className="text-xs text-blue-800 tabular-nums">
            Inicia el{' '}
            <strong>{formatLimaCutoffDateFull(getLimaYmd(license.renewalScheduledStartMs))}</strong>{' '}
            y vence el{' '}
            <strong>{formatLimaCutoffDateFull(getLimaYmd(license.renewalScheduledEndMs))}</strong>.
          </p>
        </div>
      )}

      {(billingState.state === 'WARNING' ||
        billingState.state === 'GRACE' ||
        billingState.state === 'EXPORT_LOCKED') && (
        <div
          className={`rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 ${
            billingState.state === 'EXPORT_LOCKED'
              ? 'border-rose-300 bg-rose-50 text-rose-950'
              : 'border-amber-300 bg-amber-50 text-amber-950'
          }`}
        >
          <div className="flex items-start gap-2.5 text-xs sm:text-sm min-w-0 flex-1">
            <AlertTriangle
              className={`w-5 h-5 shrink-0 mt-0.5 ${
                billingState.state === 'EXPORT_LOCKED' ? 'text-rose-700' : 'text-amber-700'
              }`}
            />
            <div>
              <p className="font-extrabold">
                {billingState.state === 'EXPORT_LOCKED'
                  ? `Exportación PDF y Excel pausada (corte ${endsDateStr})`
                  : billingState.state === 'GRACE'
                  ? `Plan vencido hace ${billingState.daysOverdue} día(s) · En período de gracia`
                  : daysRemaining === 0
                  ? `Tu plan vence hoy (${endsDateStr}, 23:59 Lima)`
                  : `Tu plan vence en ${daysRemaining} día(s) (${endsDateStr})`}
              </p>
              <p className="text-xs mt-0.5">
                {billingState.state === 'EXPORT_LOCKED'
                  ? EXPORT_LOCKED_OWNER_MESSAGE
                  : 'Reporta tu pago por Yape, Plin o Transferencia para mantener tus reportes activos.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleOpenPaymentModal()}
            className={`min-h-[44px] rounded-xl px-4 py-2 text-xs sm:text-sm font-extrabold text-white shrink-0 ${
              billingState.state === 'EXPORT_LOCKED'
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-amber-600 hover:bg-amber-700'
            }`}
          >
            Ya pagué / Reportar pago
          </button>
        </div>
      )}

      {/* Tarjeta Principal de Estado del Plan + Cómo Pagar */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 sm:p-5 text-white shadow-xl space-y-4 overflow-hidden min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 min-w-0">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${statusConfig.iconBg}`}
            >
              {billingState.isSuspended ? (
                <Lock className="h-5 w-5" />
              ) : (
                <CalendarClock className="h-5 w-5" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className={`text-xs font-extrabold ${statusConfig.kickerColor}`}>
                {statusConfig.kicker}
              </div>
              <h1 className="mt-0.5 font-display text-lg font-extrabold text-white break-words">
                {statusConfig.title}
              </h1>
            </div>
          </div>

          {!billingState.isSuspended && (
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 flex sm:block items-center justify-between sm:text-right shrink-0">
              <div className="text-xs font-semibold text-zinc-400 sm:hidden">Días restantes</div>
              <div className="font-mono text-xl font-extrabold tabular-nums text-amber-300">
                {daysRemaining}d
              </div>
              <div className="hidden sm:block text-xs font-medium text-zinc-400">Restantes</div>
            </div>
          )}
        </div>

        <p className="text-sm leading-relaxed text-zinc-200">{statusConfig.desc}</p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-sm">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 px-3.5 py-2.5">
            <div className="text-xs font-medium text-zinc-400">
              {isEmpresaMode ? 'Empresa' : 'Conductor Independiente'}
            </div>
            <div className="mt-0.5 font-bold text-white truncate">{driverName}</div>
            <div className="font-mono text-xs text-zinc-300 truncate">{driverEmail}</div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 px-3.5 py-2.5">
            <div className="text-xs font-medium text-zinc-400">Estado actual</div>
            <div className={`mt-0.5 font-extrabold ${statusConfig.shortColor}`}>
              {statusConfig.shortLabel}
            </div>
            <div className="text-xs text-zinc-300">
              {isEmpresaMode ? 'Flota empresarial' : '1 usuario · 1 bus único'}
            </div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 px-3.5 py-2.5">
            <div className="text-xs font-medium text-zinc-400">Corte (23:59 hora Lima)</div>
            <div className="mt-0.5 font-mono text-base font-extrabold tabular-nums text-white">
              {endsDateStr}
            </div>
            <div className="text-xs text-zinc-300 tabular-nums">
              {billingState.state === 'SUSPENDED'
                ? 'Reactivación manual'
                : billingState.state === 'EXPORT_LOCKED'
                ? 'Escáner activo · PDF/Excel pausado'
                : `Plan: S/ ${exactPlanAmountPen.toFixed(2)}/mes`}
            </div>
          </div>
        </div>

        {!isOnline && (
          <div className="rounded-xl border border-amber-400/50 bg-amber-500/15 px-3.5 py-2.5 text-xs sm:text-sm text-amber-100">
            Sin señal de internet: «Verificar activación» y el envío de pagos requieren conexión. Tus escaneos previos siguen seguros en el celular.
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => handleOpenPaymentModal()}
            className="min-h-[48px] flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2 text-sm font-black text-zinc-950 shadow-sm cursor-pointer"
          >
            <CreditCard className="h-4 w-4 shrink-0" />
            <span>Ya pagué / Reportar pago</span>
          </button>
          <button
            type="button"
            onClick={() => setShowHowToPay((v) => !v)}
            className={`min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-xl border px-4 py-2 text-sm font-extrabold transition-colors ${
              showHowToPay
                ? 'border-amber-400 bg-amber-400 text-zinc-950'
                : 'border-zinc-700 bg-zinc-900 text-white hover:bg-zinc-800'
            }`}
          >
            <Wallet className="h-4 w-4 shrink-0" />
            <span>{showHowToPay ? 'Ocultar cómo pagar' : 'Cómo pagar'}</span>
          </button>
          <button
            type="button"
            disabled={refreshing || !isOnline}
            onClick={() => void onRefreshStatus()}
            className="min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-sm font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 shrink-0 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Verificando...' : 'Verificar activación'}</span>
          </button>
        </div>

        {/* Instrucciones inline Cómo pagar (Yape / Plin / Transferencia) */}
        {showHowToPay && (
          <div className="rounded-2xl border border-emerald-400/50 bg-white text-zinc-950 p-4 space-y-3">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold text-zinc-950">
                  Pago directo por Yape, Plin o Transferencia bancaria
                </h2>
                <p className="text-xs sm:text-sm text-zinc-700 mt-0.5">
                  Realiza el pago al proveedor con el monto de tu plan y luego registra tu número de
                  operación en «Ya pagué / Reportar pago».
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 space-y-1">
                <div className="text-xs font-medium text-zinc-600">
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
                      className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800 hover:bg-zinc-100 shrink-0"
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

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 space-y-1">
                <div className="text-xs font-medium text-zinc-600">Monto mensual del plan</div>
                <div className="font-mono text-lg font-extrabold tabular-nums text-emerald-700">
                  S/ {exactPlanAmountPen.toFixed(2)}
                </div>
                <div className="text-xs text-zinc-600">
                  {currentPackage?.name || billingSummary?.packageName || 'Plan Conductor'} · 1 bus único
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2 text-xs text-zinc-700">
              <Info className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
              <span>
                Para transferencia interbancaria o CCI, solicita el número de cuenta por WhatsApp o al
                correo <strong className="font-mono">{providerEmail}</strong>.
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleOpenPaymentModal()}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-sm font-extrabold text-white"
              >
                <CreditCard className="h-4 w-4 shrink-0" />
                <span>Ya pagué · Llenar formulario</span>
              </button>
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
      </div>

      {/* Tarifario de Planes para Choferes */}
      <div className="kronos-surface rounded-2xl border border-zinc-300 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="h-5 w-5 text-emerald-600 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-zinc-950">
                {isEmpresaMode
                  ? 'Tarifario de Planes — Empresa'
                  : 'Tarifario de Planes — Chofer Independiente'}
              </h2>
              <p className="text-xs sm:text-sm text-zinc-600">
                {isEmpresaMode
                  ? 'Elige o renueva el plan de tu flota (incluye dueño + buses). Reporta tu pago para reactivar al instante.'
                  : 'Elige o renueva tu plan personal por Yape, Plin o Transferencia. Al aprobarse, tus días se suman automáticamente.'}
              </p>
            </div>
          </div>
          {apisPeruQuota && (
            <span
              className={`font-mono text-xs font-extrabold tabular-nums ${
                apisPeruQuota.userBlocked || apisPeruQuota.globalBlocked
                  ? 'text-amber-800'
                  : 'text-emerald-800'
              }`}
            >
              Consultas DNI: {apisPeruQuota.used} de {apisPeruQuota.limit}
            </span>
          )}
        </div>

        <PricingCardsSection
          target={accountType}
          packages={driverPackages}
          currentPackageId={license?.packageId || billingSummary?.packageId}
          billingCycle={selectedCycle}
          onBillingCycleChange={setSelectedCycle}
          platformSettings={platformSettings}
          desiredTotalBuses={isEmpresaMode ? buses.length : 1}
          actionLabelOverride={
            billingState.state === 'ACTIVE' || billingState.state === 'WARNING'
              ? 'Renovar o elegir plan'
              : 'Elegir plan y reportar pago'
          }
          onSelectPlan={(pkg, extraBuses, _totalPen, cycle) =>
            handleOpenPaymentModal(pkg, extraBuses, cycle)
          }
        />

        {myPayments.length > 0 && (
          <div className="pt-2 border-t border-zinc-200">
            <PaymentHistoryList payments={myPayments} />
          </div>
        )}
      </div>

      {/* Contacto directo con el Proveedor */}
      <div className="kronos-surface rounded-2xl border border-zinc-300 p-4 sm:p-5 space-y-3">
        <h3 className="text-xs font-extrabold text-zinc-700">
          Soporte y Contacto Directo del Desarrollador
        </h3>
        <ProviderContactCard
          platformSettings={platformSettings}
          userEmail={driverEmail}
          companyName={`${activeBus.clientCompany} (${activeBus.plate})`}
          inTrial={billingState.inTrial}
          context={
            isExpiredGate ||
            billingState.state === 'EXPORT_LOCKED' ||
            billingState.state === 'SUSPENDED' ||
            billingState.state === 'GRACE'
              ? 'expired'
              : billingState.state === 'WARNING'
              ? 'expiring'
              : 'upgrade'
          }
          daysRemaining={daysRemaining}
          onRequestPlanRenewal={onRequestPlanRenewal}
          renewalRequestedAtMs={license?.renewalRequestedAtMs}
          requestingRenewal={requestingRenewal}
        />

        {isExpiredGate && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-4 py-2 text-sm font-bold text-zinc-700 hover:bg-zinc-100"
            >
              <LogOut className="h-4 w-4" />
              <span>Cerrar Sesión</span>
            </button>
          </div>
        )}
      </div>

      {/* Configuración de Unidad del Conductor (solo cuando el plan está activo) */}
      {!isExpiredGate && (
        <div className="kronos-surface rounded-2xl border border-zinc-300 p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400 text-zinc-950 shrink-0">
                <Bus className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-zinc-950">
                  {isSingleBusScoped ? 'Mi Unidad Asignada' : 'Mis Buses'}
                </h2>
                <p className="text-xs sm:text-sm text-zinc-600">
                  {isSingleBusScoped
                    ? 'Acceso exclusivo a tu bus propio sin visibilidad de otras unidades.'
                    : 'Cambia el nombre, placa o ruta de tus buses en cualquier momento.'}
                </p>
              </div>
            </div>

            {canCreateBus && !isSingleBusScoped && (
              <button
                type="button"
                onClick={onOpenNewBus}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs sm:text-sm font-extrabold text-white hover:bg-zinc-800 whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                <span>Agregar Bus</span>
              </button>
            )}
          </div>

          <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white overflow-hidden">
            {(isSingleBusScoped ? buses.slice(0, 1) : buses).map((bus) => {
              const isSelected = bus.id === activeBus.id;
              return (
                <div
                  key={bus.id}
                  className={`p-3.5 flex flex-wrap items-center justify-between gap-2.5 ${
                    isSelected ? 'bg-amber-50/70' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectBus(bus.id)}
                    className="min-h-[44px] min-w-0 flex-1 text-left space-y-0.5"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-extrabold text-zinc-950">
                        {bus.plate}
                      </span>
                      <span className="text-zinc-400" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-sm font-extrabold text-zinc-900 truncate">
                        {bus.clientCompany}
                      </span>
                      {isSelected && (
                        <span className="inline-flex items-center gap-1 text-xs font-extrabold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>En uso</span>
                        </span>
                      )}
                    </div>
                    <div className="text-xs sm:text-sm text-zinc-600 truncate">
                      {bus.route} · Turno {bus.shift} · {bus.driverName}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenEditBus(bus)}
                    className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-bold text-zinc-800 hover:bg-zinc-100 shrink-0"
                  >
                    <Edit3 className="h-4 w-4" />
                    <span>Editar Datos del Bus</span>
                  </button>
                </div>
              );
            })}
          </div>

          {!isOnline && pendingSyncCount > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs sm:text-sm text-amber-950">
              Tienes {pendingSyncCount} registro(s) en el celular esperando señal para subir a la nube.
            </div>
          )}

          {/* Sincronización y Salida */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-200">
            <button
              type="button"
              disabled={syncing || !isOnline}
              onClick={() => void onSyncNow()}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-bold text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
              <span>
                {syncing
                  ? 'Guardando en la nube...'
                  : pendingSyncCount > 0
                  ? `Subir ${pendingSyncCount} pendiente(s)`
                  : 'Todo sincronizado'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void onSignOut()}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs sm:text-sm font-bold text-red-700 hover:bg-red-100"
            >
              <LogOut className="h-4 w-4" />
              <span>Cerrar Sesión</span>
            </button>
          </div>
        </div>
      )}

      {user && (
        <PaymentReportModal
          open={paymentModalOpen}
          user={user}
          usuarioNombre={driverName}
          empresaId={isEmpresaMode ? empresaId : undefined}
          tipo={isEmpresaMode ? 'empresa' : 'chofer'}
          packages={driverPackages}
          initialPackage={selectedPlanForModal}
          initialExtraBuses={isEmpresaMode ? selectedExtraBuses : 0}
          initialCycle={selectedCycle}
          effectiveEndsAtMs={billingState.effectiveEndsAtMs}
          inTrial={billingState.inTrial}
          activeBusesCount={isEmpresaMode ? buses.length : 1}
          platformSettings={platformSettings}
          isOnline={isOnline}
          onClose={() => setPaymentModalOpen(false)}
          onSubmitted={() => {
            onNotify?.(
              'Pago reportado correctamente. Queda pendiente de aprobación por el desarrollador.',
              'ok'
            );
          }}
          onNotify={(text, tone) => onNotify?.(text, tone)}
        />
      )}
    </div>
  );
};
