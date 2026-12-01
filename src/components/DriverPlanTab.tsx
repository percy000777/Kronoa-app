import React from 'react';
import type {User} from 'firebase/auth';
import {
  Bus,
  CalendarClock,
  CheckCircle2,
  Edit3,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type {
  BusUnit,
  DriverLicense,
  LicenseStatusInfo,
  PackageBillingSummary,
  PlatformSettingsConfig,
} from '../types';
import {ProviderContactCard} from './ProviderContactCard';

interface DriverPlanTabProps {
  user: User | null;
  license: DriverLicense | null;
  licenseStatus: LicenseStatusInfo;
  platformSettings: PlatformSettingsConfig;
  buses: BusUnit[];
  activeBus: BusUnit;
  pendingSyncCount: number;
  isOnline: boolean;
  isExpiredGate?: boolean;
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
  onSignOut: () => Promise<void>;
}

export const DriverPlanTab: React.FC<DriverPlanTabProps> = ({
  user,
  license,
  licenseStatus,
  platformSettings,
  buses,
  activeBus,
  pendingSyncCount,
  isOnline,
  isExpiredGate = false,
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
  onSignOut,
}) => {
  const driverEmail = user?.email || license?.email || '';
  const driverName = license?.displayName || user?.displayName || activeBus.driverName || 'Conductor';
  const endsDateStr =
    licenseStatus.effectiveEndsAtMs > 0
      ? new Date(licenseStatus.effectiveEndsAtMs).toLocaleDateString('es-PE', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        })
      : 'Por confirmar';

  const statusConfig = !licenseStatus.active
    ? {
        badge: licenseStatus.status === 'SUSPENDED' ? 'CUENTA PAUSADA' : 'ACCESO BLOQUEADO · 7 DÍAS',
        badgeCls: 'bg-red-600 text-white',
        title:
          licenseStatus.status === 'SUSPENDED'
            ? 'Tu cuenta fue pausada temporalmente'
            : 'Tu prueba gratis de 7 días terminó',
        desc:
          license?.suspensionReason ||
          `El acceso para tu correo (${driverEmail}) está bloqueado hasta renovar tu licencia. Comunícate con el desarrollador para reactivar Escanear, Control y Garita.`,
      }
    : licenseStatus.inTrial
    ? {
        badge: `PRUEBA GRATIS · ${licenseStatus.daysRemaining} DÍA${licenseStatus.daysRemaining === 1 ? '' : 'S'}`,
        badgeCls: licenseStatus.daysRemaining <= 2 ? 'bg-amber-400 text-zinc-950' : 'bg-emerald-500 text-zinc-950',
        title: `Tienes ${licenseStatus.daysRemaining} día${licenseStatus.daysRemaining === 1 ? '' : 's'} gratis restantes`,
        desc: `Tu acceso gratuito vence el ${endsDateStr}. Al terminar los 7 días el correo se bloqueará hasta que renueves tu licencia con el desarrollador.`,
      }
    : {
        badge: `LICENCIA ACTIVA · ${licenseStatus.daysRemaining} DÍA${licenseStatus.daysRemaining === 1 ? '' : 'S'}`,
        badgeCls: 'bg-emerald-500 text-zinc-950',
        title: `Licencia activa por ${licenseStatus.daysRemaining} día${licenseStatus.daysRemaining === 1 ? '' : 's'}`,
        desc: `Vence el ${endsDateStr}. Puedes renovar o ampliar tu tiempo directamente con el desarrollador.`,
      };

  return (
    <div className={isExpiredGate ? 'mx-auto max-w-lg mt-4 space-y-4' : 'space-y-4 min-w-0'}>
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
              <div className="text-[11px] font-semibold text-zinc-400 sm:hidden">Días disponibles</div>
              <div className="font-mono text-xl font-extrabold tabular-nums text-amber-300">
                {licenseStatus.daysRemaining}d
              </div>
              <div className="hidden sm:block text-[10px] font-semibold text-zinc-400">Disponibles</div>
            </div>
          )}
        </div>

        <p className="text-xs leading-relaxed text-zinc-300">{statusConfig.desc}</p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 px-3.5 py-2.5">
            <div className="text-[10px] font-bold uppercase text-zinc-400">Cuenta</div>
            <div className="mt-0.5 font-bold text-white truncate">{driverName}</div>
            <div className="font-mono text-[11px] text-zinc-400 truncate">{driverEmail}</div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 px-3.5 py-2.5">
            <div className="text-[10px] font-bold uppercase text-zinc-400">Vencimiento</div>
            <div className="mt-0.5 font-mono text-sm font-extrabold tabular-nums text-white">
              {endsDateStr}
            </div>
            <div className="text-[11px] text-zinc-400">
              {licenseStatus.active ? 'Acceso completo activo' : 'Renovación requerida'}
            </div>
          </div>
        </div>

        {billingSummary && (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <span className="text-zinc-400">Paquete asignado: </span>
              <span className="font-bold text-white">{billingSummary.packageName}</span>
              <span className="text-zinc-400"> · {billingSummary.includedBuses} bus único</span>
            </div>
            <div className="font-mono font-extrabold tabular-nums text-emerald-400">
              S/ {billingSummary.totalMonthlyPen.toFixed(2)} / mes
            </div>
          </div>
        )}
      </div>

      {/* Tarjeta para Actualizar Plan / Contactar al Desarrollador */}
      <div className="kronos-surface rounded-2xl border border-zinc-300 p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-emerald-600 shrink-0" />
          <div>
            <h2 className="text-sm font-extrabold text-zinc-950">
              {isExpiredGate ? 'Renovar Licencia para Desbloquear' : 'Renovar o Ampliar Licencia'}
            </h2>
            <p className="text-xs text-zinc-600">
              Comunícate directo con el desarrollador indicando tu correo para activar más días.
            </p>
          </div>
        </div>

        <ProviderContactCard
          platformSettings={platformSettings}
          userEmail={driverEmail}
          companyName={`${activeBus.clientCompany} (${activeBus.plate})`}
          context={
            isExpiredGate
              ? 'expired'
              : licenseStatus.daysRemaining <= 2
              ? 'expiring'
              : 'upgrade'
          }
          daysRemaining={licenseStatus.daysRemaining}
          onRequestPlanRenewal={onRequestPlanRenewal}
          renewalRequestedAtMs={license?.renewalRequestedAtMs}
          requestingRenewal={requestingRenewal}
        />

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            disabled={refreshing || !isOnline}
            onClick={() => void onRefreshStatus()}
            className="min-h-[42px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Verificando...' : 'Ya renové / Verificar acceso'}</span>
          </button>

          {isExpiredGate && (
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-4 py-2 text-xs font-bold text-zinc-700 hover:bg-zinc-100"
            >
              <LogOut className="h-4 w-4" />
              <span>Cerrar Sesión</span>
            </button>
          )}
        </div>
      </div>

      {/* Configuración de Buses del Conductor (solo cuando el plan está activo) */}
      {!isExpiredGate && (
        <div className="kronos-surface rounded-2xl border border-zinc-300 p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400 text-zinc-950 shrink-0">
                <Bus className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-zinc-950">
                  {isSingleBusScoped ? 'Mi Unidad Asignada' : 'Mis Buses'}
                </h2>
                <p className="text-xs text-zinc-600">
                  {isSingleBusScoped
                    ? 'Acceso exclusivo a tu bus asignado sin visibilidad de otras unidades.'
                    : 'Cambia el nombre, placa o ruta de tus buses en cualquier momento.'}
                </p>
              </div>
            </div>

            {canCreateBus && !isSingleBusScoped && (
              <button
                type="button"
                onClick={onOpenNewBus}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-zinc-800 whitespace-nowrap"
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
                    className="min-w-0 flex-1 text-left space-y-0.5"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono rounded-md bg-zinc-900 px-2 py-0.5 text-xs font-extrabold text-white">
                        {bus.plate}
                      </span>
                      <span className="text-sm font-extrabold text-zinc-950 truncate">
                        {bus.clientCompany}
                      </span>
                      {isSelected && (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" />
                          <span>En uso</span>
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-zinc-600 truncate">
                      {bus.route} · Turno {bus.shift} · {bus.driverName}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenEditBus(bus)}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs font-bold text-zinc-800 hover:bg-zinc-100 shrink-0"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>Cambiar Nombre</span>
                  </button>
                </div>
              );
            })}
          </div>

          {/* Sincronización y Salida */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-200">
            <button
              type="button"
              disabled={syncing || !isOnline}
              onClick={() => void onSyncNow()}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs font-bold text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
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
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-bold text-red-700 hover:bg-red-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Cerrar Sesión</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
