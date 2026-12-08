import React, {useMemo, useState} from 'react';
import {Archive, Bus, ChevronDown, ChevronRight, Edit3, Plus, RotateCcw} from 'lucide-react';
import type {AccessGrant, BusUnit, UserRole} from '../types';

interface EmpresaFleetSectionProps {
  role: UserRole;
  isCreator: boolean;
  isEmpresaOwner: boolean;
  canManageBuses: boolean;
  canEditBus: (bus: BusUnit) => boolean;
  buses: BusUnit[];
  activeBus: BusUnit;
  accessGrants: AccessGrant[];
  onSelectBus: (busId: string) => void;
  onOpenNewBus: () => void;
  onOpenEditBus: (bus: BusUnit) => void;
  onArchiveBus: (bus: BusUnit) => void;
  onRestoreBus: (bus: BusUnit) => void;
}

export const EmpresaFleetSection: React.FC<EmpresaFleetSectionProps> = ({
  role,
  isCreator,
  isEmpresaOwner,
  canManageBuses,
  canEditBus,
  buses,
  activeBus,
  accessGrants,
  onSelectBus,
  onOpenNewBus,
  onOpenEditBus,
  onArchiveBus,
  onRestoreBus,
}) => {
  const [showArchived, setShowArchived] = useState(false);

  const activeBuses = useMemo(() => buses.filter((b) => !b.archived), [buses]);
  const archivedBuses = useMemo(() => buses.filter((b) => Boolean(b.archived)), [buses]);

  if (!isEmpresaOwner && !isCreator && role !== 'duena') {
    return null;
  }

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-2xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-950 text-white shrink-0">
            <Bus className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-extrabold text-zinc-950">
              Flota de Buses ({activeBuses.length})
            </h3>
            <p className="text-xs text-zinc-500">
              {isCreator
                ? 'Vista de unidades. Solo la empresa crea, archiva o restaura buses.'
                : 'Sin límite de unidades. Puedes archivar buses fuera de servicio y restaurarlos cuando vuelvan.'}
            </p>
          </div>
        </div>

        {canManageBuses && !isCreator && (
          <button
            type="button"
            onClick={onOpenNewBus}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-4 text-xs font-extrabold text-white hover:bg-zinc-800 shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Agregar bus</span>
          </button>
        )}
      </div>

      {activeBuses.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-6 text-center text-sm text-zinc-500">
          No hay buses activos registrados todavía.
        </div>
      ) : (
        <div className="space-y-2.5">
          {activeBuses.map((bus) => {
            const isSelected = bus.id === activeBus.id;
            const assignedCount = accessGrants.filter(
              (g) => g.role === 'chofer' && g.active && g.allowedBusIds.includes(bus.id)
            ).length;

            return (
              <div
                key={bus.id}
                className={`rounded-xl border p-3.5 transition-colors flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                  isSelected
                    ? 'border-emerald-500 bg-emerald-50/60'
                    : 'border-zinc-200 bg-white hover:border-zinc-300'
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-black text-zinc-950">{bus.plate}</span>
                    {isSelected && (
                      <span className="rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-extrabold uppercase text-white">
                        Activo
                      </span>
                    )}
                    <span className="rounded-md bg-zinc-100 px-2 py-0.5 text-[10px] font-bold text-zinc-700">
                      {bus.shift}
                    </span>
                    <span className="text-xs font-semibold text-zinc-600">
                      {assignedCount} chofer(es)
                    </span>
                  </div>
                  <div className="text-xs text-zinc-600 truncate">
                    {bus.route} · Conductor: <strong className="text-zinc-900">{bus.driverName}</strong>
                    {bus.capacity ? ` · Cap. ${bus.capacity}` : ''}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {!isSelected && (
                    <button
                      type="button"
                      onClick={() => onSelectBus(bus.id)}
                      className="min-h-[40px] rounded-xl border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800 hover:bg-zinc-50"
                    >
                      Seleccionar
                    </button>
                  )}
                  {canEditBus(bus) && !isCreator && (
                    <button
                      type="button"
                      onClick={() => onOpenEditBus(bus)}
                      className="min-h-[40px] inline-flex items-center gap-1 rounded-xl border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800 hover:bg-zinc-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Editar</span>
                    </button>
                  )}
                  {canManageBuses && !isCreator && activeBuses.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onArchiveBus(bus)}
                      className="min-h-[40px] inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 text-xs font-bold text-amber-900 hover:bg-amber-100"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      <span>Archivar</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {archivedBuses.length > 0 && (
        <div className="pt-2 border-t border-zinc-200">
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className="min-h-[40px] inline-flex items-center gap-1.5 text-xs font-extrabold text-zinc-700 hover:text-zinc-950"
          >
            {showArchived ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            <span>Buses archivados ({archivedBuses.length})</span>
          </button>

          {showArchived && (
            <div className="mt-2.5 space-y-2">
              {archivedBuses.map((bus) => (
                <div
                  key={bus.id}
                  className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                >
                  <div className="min-w-0 text-xs">
                    <div className="font-mono font-bold text-zinc-800">{bus.plate}</div>
                    <div className="text-zinc-500 truncate">
                      {bus.route} · {bus.driverName}
                    </div>
                  </div>
                  {canManageBuses && !isCreator && (
                    <button
                      type="button"
                      onClick={() => onRestoreBus(bus)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3 text-xs font-bold text-white hover:bg-zinc-800 shrink-0"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Restaurar bus</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
