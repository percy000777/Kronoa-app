import React, {useEffect, useMemo, useState} from 'react';
import {
  Archive,
  Bus,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  Edit3,
  Eye,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {BUS_ARCHIVE_RETENTION_DAYS} from '../services/firebaseDb';
import type {AccessGrant, BusUnit, DailyRecord, UserRole} from '../types';

interface EmpresaFleetSectionProps {
  role: UserRole;
  isCreator: boolean;
  isEmpresaOwner: boolean;
  canManageBuses: boolean;
  canEditBus: (bus: BusUnit) => boolean;
  buses: BusUnit[];
  activeBus: BusUnit;
  accessGrants: AccessGrant[];
  records: DailyRecord[];
  onSelectBus: (busId: string) => void;
  onOpenNewBus: () => void;
  onOpenEditBus: (bus: BusUnit) => void;
  onArchiveBus: (bus: BusUnit) => void;
  onRestoreBus: (bus: BusUnit) => void;
  onExportArchivedBusExcel?: (bus: BusUnit) => Promise<void> | void;
  onPermanentDeleteBus?: (bus: BusUnit) => void;
  canExport?: boolean;
  onBlockedExport?: () => void;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const RETENTION_MS = BUS_ARCHIVE_RETENTION_DAYS * DAY_MS;

function formatArchiveCountdown(bus: BusUnit, nowMs: number) {
  const purgeAtMs =
    typeof bus.purgeAtMs === 'number' && bus.purgeAtMs > 0
      ? bus.purgeAtMs
      : (bus.archivedAtMs || nowMs) + RETENTION_MS;
  const remainingMs = purgeAtMs - nowMs;
  const purgeDateLabel = new Date(purgeAtMs).toLocaleString('es-PE', {
    timeZone: 'America/Lima',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  if (remainingMs <= 0) {
    return {
      expired: true,
      countdownText: 'Listo para purga automática (03:00 Lima)',
      purgeDateLabel,
    };
  }

  const days = Math.floor(remainingMs / DAY_MS);
  const hours = Math.floor((remainingMs % DAY_MS) / HOUR_MS);
  const mins = Math.floor((remainingMs % HOUR_MS) / 60_000);
  const parts: string[] = [];
  if (days > 0) parts.push(`${days} día${days === 1 ? '' : 's'}`);
  if (hours > 0 || days > 0) parts.push(`${hours} h`);
  if (days === 0 && hours === 0) parts.push(`${Math.max(1, mins)} min`);

  return {
    expired: false,
    countdownText: `Faltan ${parts.join(', ')}`,
    purgeDateLabel,
  };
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
  records,
  onSelectBus,
  onOpenNewBus,
  onOpenEditBus,
  onArchiveBus,
  onRestoreBus,
  onExportArchivedBusExcel,
  onPermanentDeleteBus,
  canExport = true,
  onBlockedExport,
}) => {
  const [showArchived, setShowArchived] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [exportingBusId, setExportingBusId] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const activeBuses = useMemo(() => buses.filter((b) => !b.archived), [buses]);
  const archivedBuses = useMemo(
    () =>
      buses
        .filter((b) => Boolean(b.archived))
        .sort((a, b) => (a.purgeAtMs || 0) - (b.purgeAtMs || 0)),
    [buses]
  );

  // Invisible para choferes (solo dueño/empresa o vista Creador)
  if (!isEmpresaOwner && !isCreator && role !== 'duena') {
    return null;
  }

  const handleExportClick = async (bus: BusUnit) => {
    if (!canExport) {
      onBlockedExport?.();
      return;
    }
    if (!onExportArchivedBusExcel) return;
    setExportingBusId(bus.id);
    try {
      await onExportArchivedBusExcel(bus);
    } finally {
      setExportingBusId(null);
    }
  };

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
                : `Sin límite de unidades. Archiva buses fuera de servicio por ${BUS_ARCHIVE_RETENTION_DAYS} días o restáuralos cuando vuelvan.`}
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
                  {canManageBuses && !isCreator && (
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

      {/* Pantalla Buses Archivados (retención 28 días, solo lectura dueño / invisible choferes) */}
      <div className="pt-3 border-t border-zinc-200 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className="min-h-[40px] inline-flex items-center gap-1.5 text-sm font-extrabold text-zinc-800 hover:text-zinc-950"
          >
            {showArchived ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            <Archive className="h-4 w-4 text-amber-700" />
            <span>Buses archivados ({archivedBuses.length})</span>
          </button>

          <span className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-bold text-zinc-600">
            <Eye className="h-3 w-3" />
            <span>Solo lectura · Retención {BUS_ARCHIVE_RETENTION_DAYS} días</span>
          </span>
        </div>

        {showArchived && (
          archivedBuses.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-200 bg-zinc-50/70 px-4 py-3 text-xs text-zinc-500">
              No hay buses archivados. Al archivar un bus se desactivan sus choferes exclusivos y su
              historial queda disponible en solo lectura por {BUS_ARCHIVE_RETENTION_DAYS} días antes de la purga definitiva.
            </div>
          ) : (
            <div className="space-y-2.5">
              {archivedBuses.map((bus) => {
                const {expired, countdownText, purgeDateLabel} = formatArchiveCountdown(bus, nowMs);
                const busRecordCount = records.filter((r) =>
                  r.busId ? r.busId === bus.id : r.plate.toUpperCase() === bus.plate.toUpperCase()
                ).length;

                return (
                  <div
                    key={bus.id}
                    className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5 space-y-2.5"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-black text-zinc-950">
                            {bus.plate}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-extrabold ${
                              expired
                                ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                : 'bg-amber-100 text-amber-900 border border-amber-300'
                            }`}
                          >
                            <Clock className="h-3 w-3" />
                            <span>{countdownText}</span>
                          </span>
                          <span className="rounded-md bg-white border border-zinc-200 px-2 py-0.5 text-[11px] font-bold text-zinc-700">
                            {busRecordCount} registro(s)
                          </span>
                        </div>

                        <div className="text-xs text-zinc-600">
                          {bus.route} · Turno {bus.shift} · Eliminación programada:{' '}
                          <strong className="text-zinc-900">{purgeDateLabel} Lima</strong>
                        </div>
                        <p className="text-[11px] text-zinc-500">
                          Historial en modo solo lectura. Restaurar el bus lo vuelve operativo pero{' '}
                          <strong>no reactiva</strong> automáticamente a los choferes desactivados.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {onExportArchivedBusExcel && (
                        <button
                          type="button"
                          disabled={exportingBusId === bus.id}
                          onClick={() => void handleExportClick(bus)}
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-xs font-extrabold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>
                            {exportingBusId === bus.id
                              ? 'Exportando...'
                              : 'Exportar historial (Excel)'}
                          </span>
                        </button>
                      )}

                      {canManageBuses && !isCreator && (
                        <button
                          type="button"
                          onClick={() => onRestoreBus(bus)}
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3 text-xs font-bold text-white hover:bg-zinc-800"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Restaurar bus</span>
                        </button>
                      )}

                      {isEmpresaOwner && !isCreator && onPermanentDeleteBus && (
                        <button
                          type="button"
                          onClick={() => onPermanentDeleteBus(bus)}
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 text-xs font-bold text-rose-800 hover:bg-rose-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Eliminar definitivamente</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}
      </div>
    </section>
  );
};
