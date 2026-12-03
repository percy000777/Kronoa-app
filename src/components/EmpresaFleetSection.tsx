import React from 'react';
import {Bus, CheckCircle2, ChevronDown, Edit3, Plus} from 'lucide-react';
import type {
  BusUnit,
  PaymentOperationType,
  PlanQuotaStatus,
  PricingPackage,
} from '../types';

interface EmpresaFleetSectionProps {
  buses: BusUnit[];
  activeBus: BusUnit;
  quotaStatus: PlanQuotaStatus;
  open: boolean;
  onToggleOpen: () => void;
  onSelectBus: (busId: string) => void;
  onOpenEditBus: (bus: BusUnit) => void;
  onOpenAddBusGuarded: () => void;
  onOpenReportPayment: (
    extraBuses?: number,
    opType?: PaymentOperationType,
    initialPkg?: PricingPackage | null
  ) => void;
  onOpenPackagesSettings?: () => void;
}

export const EmpresaFleetSection: React.FC<EmpresaFleetSectionProps> = ({
  buses,
  activeBus,
  quotaStatus,
  open,
  onToggleOpen,
  onSelectBus,
  onOpenEditBus,
  onOpenAddBusGuarded,
  onOpenReportPayment,
  onOpenPackagesSettings,
}) => {
  return (
    <div className="kronos-surface rounded-2xl border border-zinc-300 overflow-hidden">
      <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={onToggleOpen}
          aria-expanded={open}
          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-400 text-zinc-950 shrink-0">
            <Bus className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold text-zinc-950">Unidades de flota</h2>
              <span
                className={`px-2.5 py-0.5 rounded-md text-xs font-extrabold tabular-nums ${
                  quotaStatus.activeBuses >= quotaStatus.allowedBuses
                    ? 'bg-amber-100 text-amber-900'
                    : 'bg-emerald-100 text-emerald-900'
                }`}
              >
                {quotaStatus.activeBuses} de {quotaStatus.allowedBuses} buses
              </span>
            </div>
            <p className="text-sm text-zinc-600 truncate">
              Selecciona o edita cualquier unidad de tu empresa.
            </p>
          </div>
          <ChevronDown
            className={`h-5 w-5 text-zinc-600 shrink-0 ml-1 transition-transform duration-300 ${
              open ? 'rotate-180' : ''
            }`}
          />
        </button>

        <button
          type="button"
          onClick={onOpenAddBusGuarded}
          className={`min-h-[48px] inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-extrabold whitespace-nowrap ${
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
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="overflow-hidden">
          <div className="px-4 sm:px-5 pb-4 pt-2 space-y-3 border-t border-zinc-200">
            {(!quotaStatus.active || !quotaStatus.canAddBus) && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 flex flex-wrap items-center justify-between gap-2 text-sm text-amber-950">
                <span className="font-bold">
                  {!quotaStatus.active
                    ? 'Plan vencido: no puedes registrar nuevas unidades hasta renovar.'
                    : `Cupo completo (${quotaStatus.activeBuses} de ${quotaStatus.allowedBuses} buses).`}
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenReportPayment(quotaStatus.extraBuses + 1, 'buses_extra')}
                    className="min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 text-xs font-extrabold text-white"
                  >
                    Agregar más unidades
                  </button>
                  {onOpenPackagesSettings && (
                    <button
                      type="button"
                      onClick={onOpenPackagesSettings}
                      className="min-h-[44px] rounded-xl border border-amber-400 bg-white px-3.5 py-2 text-xs font-extrabold text-amber-950"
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
                    className={`p-3.5 flex flex-wrap items-center justify-between gap-2.5 ${
                      isSelected ? 'bg-amber-50/70' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectBus(bus.id)}
                      className="min-w-0 flex-1 text-left space-y-1"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono rounded bg-zinc-900 px-2.5 py-0.5 text-sm font-extrabold text-white">
                          {bus.plate}
                        </span>
                        <span className="text-sm font-extrabold text-zinc-950 truncate">
                          {bus.route}
                        </span>
                        {isSelected && (
                          <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-xs font-extrabold text-emerald-800">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Activo</span>
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-zinc-600 truncate">
                        Conductor: {bus.driverName}
                        {bus.driverEmail ? ` · ${bus.driverEmail}` : ''} · Turno {bus.shift}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenEditBus(bus)}
                      className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-sm font-bold text-zinc-800 hover:bg-zinc-100"
                    >
                      <Edit3 className="h-4 w-4" />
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
  );
};

interface EmpresaDowngradeModalProps {
  open: boolean;
  empresaPackages: PricingPackage[];
  targetPkgId: string;
  busReduction: number;
  saving: boolean;
  isOnline: boolean;
  onChangeTargetPkgId: (val: string) => void;
  onChangeBusReduction: (val: number) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const EmpresaDowngradeModal: React.FC<EmpresaDowngradeModalProps> = ({
  open,
  empresaPackages,
  targetPkgId,
  busReduction,
  saving,
  isOnline,
  onChangeTargetPkgId,
  onChangeBusReduction,
  onClose,
  onSubmit,
}) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-zinc-950/75 backdrop-blur-xs flex items-center justify-center p-4">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 bg-zinc-900 text-white">
          <h3 className="text-base font-black">Reducir buses / Cambiar a plan menor</h3>
          <p className="text-xs text-zinc-300 mt-0.5">
            Se aplicará en tu próxima renovación (sin pérdida de registros).
          </p>
        </div>
        <div className="p-5 space-y-3 text-sm">
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
            <p className="font-bold">Cómo funciona el cambio:</p>
            <ul className="list-disc pl-4 mt-1 space-y-0.5 text-xs">
              <li>No hay reembolso por días ya pagados del ciclo actual.</li>
              <li>No se borran tus buses ni los registros de garita o asistencias.</li>
              <li>
                Si tienes más buses que el nuevo límite al renovar, solo se bloquea agregar más.
              </li>
            </ul>
          </div>
          <label className="block">
            <span className="text-xs font-bold text-zinc-700">Plan para próxima renovación</span>
            <select
              value={targetPkgId}
              onChange={(e) => onChangeTargetPkgId(e.target.value)}
              className="mt-1 min-h-[48px] w-full rounded-xl border border-zinc-300 bg-white px-3 text-sm font-bold text-zinc-900"
            >
              {empresaPackages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.includedBuses} buses (S/ {p.pricePen.toFixed(2)}/mes)
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-bold text-zinc-700">Reducir buses adicionales (opcional)</span>
            <input
              type="number"
              min={0}
              max={50}
              value={busReduction}
              onChange={(e) => onChangeBusReduction(Math.max(0, Number(e.target.value) || 0))}
              className="mt-1 min-h-[48px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-sm font-bold"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2 border-t border-zinc-100">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] rounded-xl border border-zinc-300 px-4 text-sm font-bold text-zinc-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || !isOnline}
              className="min-h-[48px] rounded-xl bg-zinc-900 px-4 text-sm font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50"
            >
              {saving ? 'Guardando...' : 'Programar para renovación'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
