import React, {useEffect, useMemo, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  AlertTriangle,
  Bus,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Edit3,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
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
import {fetchMyApisPeruQuota} from '../services/dniResolver';
import {DEFAULT_PRICING_PACKAGES} from '../services/firebaseDb';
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
  const alertThresholdDays = Math.max(1, Number(platformSettings.alertDaysBefore ?? 3));
  const endsDateStr =
    licenseStatus.effectiveEndsAtMs > 0
      ? new Date(licenseStatus.effectiveEndsAtMs).toLocaleDateString('es-PE', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        })
      : 'Por confirmar';

  const recentlyActivated = Boolean(
    license?.lastActivatedAtMs && Date.now() - license.lastActivatedAtMs <= 72 * 60 * 60 * 1000
  );

  const driverPackages = useMemo(() => {
    const source = pricingPackages.length > 0 ? pricingPackages : DEFAULT_PRICING_PACKAGES;
    const filtered = source.filter((p) => p.active && p.target === accountType);
    return filtered.length > 0
      ? filtered
      : DEFAULT_PRICING_PACKAGES.filter((p) => p.target === accountType);
  }, [pricingPackages, accountType]);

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
              <span className="inline-block rounded-md bg-red-600 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                ACCESO SUSPENDIDO
              </span>
              <h1 className="mt-1 font-display text-lg font-extrabold text-white">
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

  const statusConfig = !licenseStatus.active
    ? licenseStatus.status === 'SUSPENDED'
      ? {
          badge: 'CUENTA SUSPENDIDA',
          badgeCls: 'bg-red-600 text-white',
          title: 'Tu cuenta fue suspendida manualmente',
          desc:
            license?.suspensionReason ||
            `El acceso para tu correo (${driverEmail}) está pausado temporalmente. Comunícate con administración o reporta tu pago para reactivarlo.`,
        }
      : {
          badge: 'EXPORTACIÓN PAUSADA · RENOVAR PLAN',
          badgeCls: 'bg-amber-600 text-white',
          title: 'Periodo vencido (puedes seguir escaneando)',
          desc: `Tu periodo para (${driverEmail}) venció: el escáner y la sincronización siguen activos, pero las descargas PDF y Excel están pausadas hasta renovar tu plan.`,
        }
    : licenseStatus.inTrial
    ? {
        badge: `PRUEBA GRATIS · ${licenseStatus.daysRemaining} DÍA${licenseStatus.daysRemaining === 1 ? '' : 'S'}`,
        badgeCls:
          licenseStatus.daysRemaining <= alertThresholdDays
            ? 'bg-amber-400 text-zinc-950'
            : 'bg-emerald-500 text-zinc-950',
        title: `Tienes ${licenseStatus.daysRemaining} día${licenseStatus.daysRemaining === 1 ? '' : 's'} gratis restantes`,
        desc: `Tu prueba gratuita de 7 días vence el ${endsDateStr}. Puedes activar tu plan mensual en cualquier momento desde aquí.`,
      }
    : {
        badge: `PLAN ACTIVO · ${licenseStatus.daysRemaining} DÍA${licenseStatus.daysRemaining === 1 ? '' : 'S'}`,
        badgeCls:
          licenseStatus.daysRemaining <= alertThresholdDays
            ? 'bg-amber-400 text-zinc-950'
            : 'bg-emerald-500 text-zinc-950',
        title: `Plan activo por ${licenseStatus.daysRemaining} día${licenseStatus.daysRemaining === 1 ? '' : 's'}`,
        desc: `Vence el ${endsDateStr}. Puedes renovar anticipadamente en cualquier momento; los días nuevos se suman a tu fecha vigente.`,
      };

  const handleOpenPaymentModal = (
    pkg?: PricingPackage,
    extraBuses = 0,
    cycleOverride?: BillingCycle
  ) => {
    setSelectedPlanForModal(pkg || driverPackages[0] || null);
    setSelectedExtraBuses(isEmpresaMode ? Math.max(0, extraBuses) : 0);
    if (cycleOverride) setSelectedCycle(cycleOverride);
    setPaymentModalOpen(true);
  };

  return (
    <div className={isExpiredGate ? 'mx-auto max-w-2xl mt-4 space-y-4' : 'space-y-4 min-w-0'}>
      {recentlyActivated && licenseStatus.active && (
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 flex items-center gap-3 text-emerald-950 shadow-xs">
          <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="text-xs sm:text-sm">
            <p className="font-black text-emerald-950">¡Tu plan fue activado!</p>
            <p className="text-emerald-800">
              {license?.lastActivatedPlanName || billingSummary?.packageName || 'Plan Conductor'}{' '}
              vigente hasta el <strong>{endsDateStr}</strong>.
            </p>
          </div>
        </div>
      )}

      {license?.renewalScheduledStartMs && license?.renewalScheduledEndMs && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs sm:text-sm text-blue-950">
          <p className="font-extrabold">
            Renovación anticipada programada ({license.scheduledPlanName || billingSummary?.packageName || 'Plan Conductor'})
          </p>
          <p className="text-xs text-blue-800">
            Inicia el{' '}
            <strong>{new Date(license.renewalScheduledStartMs).toLocaleDateString('es-PE')}</strong>{' '}
            y vence el{' '}
            <strong>{new Date(license.renewalScheduledEndMs).toLocaleDateString('es-PE')}</strong>.
          </p>
        </div>
      )}

      {licenseStatus.active && licenseStatus.daysRemaining <= alertThresholdDays && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 text-amber-950">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm min-w-0">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
            <div>
              <p className="font-extrabold">
                Tu plan vence en {licenseStatus.daysRemaining} día
                {licenseStatus.daysRemaining === 1 ? '' : 's'} ({endsDateStr})
              </p>
              <p className="text-xs text-amber-800">
                Reporta tu pago antes del vencimiento para no interrumpir tus escaneos ni Garita.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleOpenPaymentModal()}
            className="min-h-[48px] rounded-xl bg-amber-600 hover:bg-amber-700 px-4 py-2 text-sm font-extrabold text-white shrink-0"
          >
            Ya pagué / Reportar pago
          </button>
        </div>
      )}

      {/* Tarjeta Principal de Estado del Plan */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 sm:p-5 text-white shadow-xl space-y-4 overflow-hidden min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 min-w-0">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                isExpiredGate ? 'bg-red-600 text-white' : 'bg-amber-400 text-zinc-950'
              }`}
            >
              {isExpiredGate ? <Lock className="h-5 w-5" /> : <CalendarClock className="h-5 w-5" />}
            </div>
            <div className="min-w-0 flex-1">
              <span
                className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${statusConfig.badgeCls}`}
              >
                {statusConfig.badge}
              </span>
              <h1 className="mt-1 font-display text-lg font-extrabold text-white break-words">
                {statusConfig.title}
              </h1>
            </div>
          </div>

          {!isExpiredGate && (
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 flex sm:block items-center justify-between sm:text-right shrink-0">
              <div className="text-[11px] font-semibold text-zinc-400 sm:hidden">Días restantes</div>
              <div className="font-mono text-xl font-extrabold tabular-nums text-amber-300">
                {licenseStatus.daysRemaining}d
              </div>
              <div className="hidden sm:block text-[10px] font-semibold text-zinc-400">Restantes</div>
            </div>
          )}
        </div>

        <p className="text-sm leading-relaxed text-zinc-200">{statusConfig.desc}</p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-sm">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 px-3.5 py-2.5">
            <div className="text-xs font-bold uppercase text-zinc-400">
              {isEmpresaMode ? 'Empresa' : 'Conductor Independiente'}
            </div>
            <div className="mt-0.5 font-bold text-white truncate">{driverName}</div>
            <div className="font-mono text-xs text-zinc-300 truncate">{driverEmail}</div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 px-3.5 py-2.5">
            <div className="text-xs font-bold uppercase text-zinc-400">Estado Actual</div>
            <div className="mt-0.5 font-extrabold text-emerald-400">
              {licenseStatus.active
                ? licenseStatus.inTrial
                  ? 'Prueba Gratuita Activa'
                  : 'Suscripción Activa'
                : 'Vencida / Suspendida'}
            </div>
            <div className="text-xs text-zinc-300">
              {isEmpresaMode ? 'Flota empresarial (buses + dueño)' : '1 usuario · 1 bus único'}
            </div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 px-3.5 py-2.5">
            <div className="text-xs font-bold uppercase text-zinc-400">Fecha de Vencimiento</div>
            <div className="mt-0.5 font-mono text-base font-extrabold tabular-nums text-white">
              {endsDateStr}
            </div>
            <div className="text-xs text-zinc-300">
              {licenseStatus.active ? `${licenseStatus.daysRemaining} días restantes` : 'Renovación requerida'}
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
            <CreditCard className="h-4 w-4" />
            <span>Ya pagué / Reportar pago</span>
          </button>
          <button
            type="button"
            disabled={refreshing || !isOnline}
            onClick={() => void onRefreshStatus()}
            className="min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-sm font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Verificando...' : 'Verificar activación'}</span>
          </button>
        </div>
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
                  : 'Elige o renueva tu plan personal. Al reportar tu pago, el desarrollador activa tu acceso al instante.'}
              </p>
            </div>
          </div>
          {apisPeruQuota && (
            <span
              className={`rounded-lg border px-2.5 py-1 font-mono text-xs font-extrabold tabular-nums ${
                apisPeruQuota.userBlocked || apisPeruQuota.globalBlocked
                  ? 'border-amber-300 bg-amber-50 text-amber-900'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-900'
              }`}
            >
              Consultas: {apisPeruQuota.used} de {apisPeruQuota.limit}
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
          actionLabelOverride={licenseStatus.active ? 'Renovar o elegir plan' : 'Elegir plan y reportar pago'}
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
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-zinc-700">
          Soporte y Contacto Directo del Desarrollador
        </h3>
        <ProviderContactCard
          platformSettings={platformSettings}
          userEmail={driverEmail}
          companyName={`${activeBus.clientCompany} (${activeBus.plate})`}
          context={
            isExpiredGate
              ? 'expired'
              : licenseStatus.daysRemaining <= alertThresholdDays
              ? 'expiring'
              : 'upgrade'
          }
          daysRemaining={licenseStatus.daysRemaining}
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
                      <span className="font-mono rounded-md bg-zinc-900 px-2 py-0.5 text-xs font-extrabold text-white">
                        {bus.plate}
                      </span>
                      <span className="text-sm font-extrabold text-zinc-950 truncate">
                        {bus.clientCompany}
                      </span>
                      {isSelected && (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-xs font-extrabold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" />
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
          effectiveEndsAtMs={licenseStatus.effectiveEndsAtMs}
          inTrial={licenseStatus.inTrial}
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
