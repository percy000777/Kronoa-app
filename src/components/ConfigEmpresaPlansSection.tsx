import React, {useState} from 'react';
import type {User} from 'firebase/auth';
import {AlertTriangle, ChevronDown, ChevronUp, CreditCard, Plus, Sparkles} from 'lucide-react';
import {schedulePlanDowngradeOrBusReduction} from '../services/firebaseDb';
import type {
  BillingCycle,
  BusUnit,
  CompanyLicense,
  DriverLicense,
  LicenseStatusInfo,
  PaymentOperationType,
  PaymentRequest,
  PlanQuotaStatus,
  PlatformSettingsConfig,
  PricingPackage,
} from '../types';
import {PaymentHistoryList, PaymentReportModal} from './PaymentReportModal';
import {PricingCardsSection} from './PricingCardsSection';
import {ProviderContactCard} from './ProviderContactCard';

interface BillingSummarySnapshot {
  packageName: string;
  includedBuses: number;
  extraBusFeePen?: number;
}

interface ConfigEmpresaPlansSectionProps {
  user: User | null;
  isOnline: boolean;
  activeBus: BusUnit;
  activeBusesCount: number;
  activeCompany: CompanyLicense | null;
  myDriverLicense: DriverLicense | null;
  myPayments: PaymentRequest[];
  quotaStatus?: PlanQuotaStatus;
  licenseStatus?: LicenseStatusInfo;
  activeCatalog: PricingPackage[];
  platformSettings: PlatformSettingsConfig;
  myBillingSummary: BillingSummarySnapshot;
  requestingRenewal: boolean;
  onRequestPlanRenewal?: () => Promise<void>;
  onNotify?: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}

export const ConfigEmpresaPlansSection: React.FC<ConfigEmpresaPlansSectionProps> = ({
  user,
  isOnline,
  activeBus,
  activeBusesCount: fallbackBusesCount,
  activeCompany,
  myDriverLicense,
  myPayments,
  quotaStatus,
  licenseStatus,
  activeCatalog,
  platformSettings,
  myBillingSummary,
  requestingRenewal,
  onRequestPlanRenewal,
  onNotify,
}) => {
  const [showMoreEmpresaBilling, setShowMoreEmpresaBilling] = useState(false);

  // Estados del modal de reporte de pago y programación de plan menor
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [selectedPlanForModal, setSelectedPlanForModal] = useState<PricingPackage | null>(null);
  const [selectedExtraForModal, setSelectedExtraForModal] = useState<number>(0);
  const [paymentModalOpType, setPaymentModalOpType] = useState<PaymentOperationType>('renovacion');
  const [selectedCycleForModal, setSelectedCycleForModal] = useState<BillingCycle>('mensual');
  const [downgradeTargetPkg, setDowngradeTargetPkg] = useState<PricingPackage | null>(null);
  const [downgradeReductionCount, setDowngradeReductionCount] = useState<string>('0');
  const [savingDowngrade, setSavingDowngrade] = useState(false);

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
  const allowedBusesCount = quotaStatus?.allowedBuses ?? myBillingSummary.includedBuses;
  const allowedUsersCount = quotaStatus?.allowedUsers ?? allowedBusesCount + 1;
  const activeBusesCount = quotaStatus?.activeBuses ?? fallbackBusesCount;
  const activeUsersCount = quotaStatus?.activeUsers ?? 1 + fallbackBusesCount;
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
    <div className="space-y-4">
      {recentlyActivated && licenseStatus?.active && (
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 flex items-center gap-3 text-sm text-emerald-950">
          <Sparkles className="h-5 w-5 text-emerald-700 shrink-0" />
          <div>
            <div className="font-extrabold">
              ¡Tu plan fue activado! (
              {activeCompany?.lastActivatedPlanName || myBillingSummary.packageName})
            </div>
            <div className="text-xs sm:text-sm text-emerald-800">
              Tienes {allowedBusesCount} bus(es) y {allowedUsersCount} usuario(s) habilitados hasta
              el {endsDateLabel}.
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
              <div className="text-xs sm:text-sm">
                Tus buses siguen guardados. Amplía tu plan para registrar nuevas unidades.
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

      {licenseStatus && (!licenseStatus.active || licenseStatus.daysRemaining <= alertThreshold) && (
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
              <div className="text-xs sm:text-sm">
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
            <div className="text-xs font-bold uppercase text-zinc-500">Vence ({daysLeft}d)</div>
            <div className="font-mono text-base font-extrabold tabular-nums text-zinc-950">
              {endsDateLabel}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-sm">
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5">
            <div className="text-xs font-bold uppercase text-zinc-500">Usuarios Incl.</div>
            <div className="mt-0.5 font-mono text-base font-extrabold tabular-nums text-zinc-950">
              {allowedUsersCount}
            </div>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5">
            <div className="text-xs font-bold uppercase text-zinc-500">En Uso</div>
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
              setSelectedExtraForModal(Math.max(0, activeCompany?.extraBusesPurchased ?? 0));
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
          {!isOnline && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs sm:text-sm font-bold text-amber-950">
              Sin conexión a internet. Conéctate para confirmar el cambio de plan.
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm">
            <label className="block">
              <span className="font-bold text-zinc-700">Plan destino</span>
              <select
                value={downgradeTargetPkg.id}
                onChange={(e) => {
                  const found = smallerPackages.find((p) => p.id === e.target.value);
                  if (found) setDowngradeTargetPkg(found);
                }}
                className="mt-1 min-h-[48px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-bold text-zinc-900"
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
                className="mt-1 min-h-[48px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono font-bold text-zinc-900"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setDowngradeTargetPkg(null)}
              className="min-h-[44px] rounded-xl border border-zinc-300 bg-white px-4 text-sm font-bold text-zinc-800 hover:bg-zinc-100"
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
                    err instanceof Error ? err.message : 'No se pudo programar el cambio.',
                    'err'
                  );
                } finally {
                  setSavingDowngrade(false);
                }
              }}
              className="min-h-[48px] rounded-xl bg-zinc-900 px-4 text-sm font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50"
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
              currentEmpresaPkg && pkg.id !== currentEmpresaPkg.id ? 'mejora_plan' : 'renovacion'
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
            <div className="text-xs sm:text-sm text-zinc-600">
              {myPayments.length} pago(s) registrado(s) · Contacto directo
            </div>
          </div>
          {showMoreEmpresaBilling ? (
            <ChevronUp className="h-5 w-5 text-zinc-600 shrink-0" />
          ) : (
            <ChevronDown className="h-5 w-5 text-zinc-600 shrink-0" />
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
          isOnline={isOnline}
          onClose={() => setPaymentModalOpen(false)}
          onSubmitted={() => setPaymentModalOpen(false)}
          onNotify={(text, tone) => onNotify?.(text, tone)}
        />
      )}
    </div>
  );
};
