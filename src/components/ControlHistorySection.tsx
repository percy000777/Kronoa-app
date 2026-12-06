import React from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Edit3,
  FileSpreadsheet,
  Lock,
  Send,
  Trash2,
} from 'lucide-react';
import type {DailyRecord, PendingConfirmation} from '../types';

export interface HistoryDayGroup {
  date: string;
  items: DailyRecord[];
  nuevos: number;
}

export interface RecentDayStat {
  date: string;
  total: number;
  uniqueCount: number;
  nuevos: number;
}

interface ControlHistorySectionProps {
  isAuthenticatedDriver: boolean;
  todayStr: string;
  oneYearAgoStr: string;
  effectiveHistoryFrom: string;
  effectiveHistoryTo: string;
  historyPreset: '15d' | '30d' | '90d' | '180d' | '365d' | 'custom';
  spotlightDate: string | null;
  filteredCount: number;
  historySummary: {
    daysCount: number;
    totalRecords: number;
    uniquePax: number;
    nuevos: number;
    alerts: number;
  };
  recentRegisteredDays: RecentDayStat[];
  groupedHistoryDays: HistoryDayGroup[];
  collapsedDays: Record<string, boolean>;
  canEditDailyRecords: boolean;
  onExportHistoryExcel: () => void | Promise<void>;
  onShareHistoryExcel: () => void | Promise<void>;
  exportLocked?: boolean;
  onApplyPreset: (preset: '15d' | '30d' | '90d' | '180d' | '365d') => void;
  onClearSpotlight: () => void;
  onSelectSpotlight: (date: string) => void;
  onHistoryFromChange: (val: string) => void;
  onHistoryToChange: (val: string) => void;
  onToggleCollapseDay: (date: string) => void;
  onQuickChangeStatus: (
    recordId: string,
    dni: string,
    nextStatus: 'NUEVO' | 'LABORANDO'
  ) => Promise<void>;
  onEditRecord?: (rec: DailyRecord) => void;
  onDeleteRecord: (id: string) => Promise<void>;
  onRequestConfirm: (conf: PendingConfirmation) => void;
  formatDayChip: (ymd: string, todayStr: string) => {top: string; bottom: string};
  formatFullDayTitle: (ymd: string, todayStr: string) => string;
  modeLabel: (mode: DailyRecord['mode']) => string;
  statusBadgeClass: (status: string) => string;
  statusLabel: (status: string) => string;
}

export const ControlHistorySection: React.FC<ControlHistorySectionProps> = ({
  isAuthenticatedDriver,
  todayStr,
  oneYearAgoStr,
  effectiveHistoryFrom,
  effectiveHistoryTo,
  historyPreset,
  spotlightDate,
  filteredCount,
  historySummary,
  recentRegisteredDays,
  groupedHistoryDays,
  collapsedDays,
  canEditDailyRecords,
  onExportHistoryExcel,
  onShareHistoryExcel,
  exportLocked = false,
  onApplyPreset,
  onClearSpotlight,
  onSelectSpotlight,
  onHistoryFromChange,
  onHistoryToChange,
  onToggleCollapseDay,
  onQuickChangeStatus,
  onEditRecord,
  onDeleteRecord,
  onRequestConfirm,
  formatDayChip,
  formatFullDayTitle,
  modeLabel,
  statusBadgeClass,
  statusLabel,
}) => {
  const presets = isAuthenticatedDriver
    ? ([
        {id: '15d', label: '15 días'},
        {id: '30d', label: '30 días'},
        {id: '365d', label: 'Todo (1 año)'},
      ] as const)
    : ([
        {id: '15d', label: 'Últimos 15 días'},
        {id: '30d', label: '30 días'},
        {id: '90d', label: '3 meses'},
        {id: '180d', label: '6 meses'},
        {id: '365d', label: '1 Año (365 días)'},
      ] as const);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {isAuthenticatedDriver
                ? `Historial (${effectiveHistoryFrom} al ${effectiveHistoryTo})`
                : `Histórico de Asistencia (${effectiveHistoryFrom} al ${effectiveHistoryTo})`}
            </h3>
            {!isAuthenticatedDriver && (
              <p className="text-xs sm:text-sm text-slate-600">
                Desliza los días registrados o filtra hasta 1 año atrás ({oneYearAgoStr}).
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void onExportHistoryExcel()}
              disabled={!exportLocked && filteredCount === 0}
              className={`min-h-[48px] inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-sm font-bold disabled:opacity-50 ${
                exportLocked
                  ? 'border-zinc-300 bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                  : 'border-emerald-600 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
              }`}
            >
              {exportLocked ? <Lock className="h-4 w-4" /> : <FileSpreadsheet className="h-4 w-4" />}
              <span>Descargar Excel</span>
            </button>

            {!isAuthenticatedDriver && (
              <button
                type="button"
                onClick={() => void onShareHistoryExcel()}
                disabled={!exportLocked && filteredCount === 0}
                className={`min-h-[48px] inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold disabled:opacity-50 ${
                  exportLocked
                    ? 'bg-zinc-200 text-zinc-700 hover:bg-zinc-300'
                    : 'bg-emerald-600 text-white hover:bg-emerald-700'
                }`}
              >
                {exportLocked ? <Lock className="h-4 w-4" /> : <Send className="h-4 w-4" />}
                <span>Enviar Excel</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onApplyPreset(p.id)}
              className={`min-h-[44px] rounded-xl border px-3.5 py-1.5 text-xs sm:text-sm font-bold transition-colors ${
                historyPreset === p.id && !spotlightDate
                  ? 'border-blue-700 bg-blue-700 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {p.label}
            </button>
          ))}
          {spotlightDate && (
            <button
              type="button"
              onClick={onClearSpotlight}
              className="min-h-[44px] rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-1.5 text-xs sm:text-sm font-bold text-amber-900 hover:bg-amber-100"
            >
              Viendo {spotlightDate} · Mostrar todo
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-4 items-end">
          <label className="block">
            <span className="text-xs font-bold text-slate-600">Desde (máx. 1 año)</span>
            <input
              type="date"
              min={oneYearAgoStr}
              max={todayStr}
              value={effectiveHistoryFrom}
              onChange={(e) => onHistoryFromChange(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm font-mono text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="text-xs font-bold text-slate-600">Hasta</span>
            <input
              type="date"
              min={oneYearAgoStr}
              max={todayStr}
              value={effectiveHistoryTo}
              onChange={(e) => onHistoryToChange(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm font-mono text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <div className="sm:col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-2 py-2">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Días</div>
              <div className="font-mono text-base font-extrabold text-slate-900 tabular-nums">
                {historySummary.daysCount}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-2 py-2">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Registros</div>
              <div className="font-mono text-base font-extrabold text-blue-700 tabular-nums">
                {historySummary.totalRecords}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-2 py-2">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Personas</div>
              <div className="font-mono text-base font-extrabold text-slate-900 tabular-nums">
                {historySummary.uniquePax}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-2 py-2">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Nuevos/Obs</div>
              <div className="font-mono text-base font-extrabold text-amber-700 tabular-nums">
                {historySummary.nuevos + historySummary.alerts}
              </div>
            </div>
          </div>
        </div>

        {!isAuthenticatedDriver && recentRegisteredDays.length > 0 && (
          <div className="border-t border-slate-100 pt-3">
            <div className="mb-2 flex items-center justify-between text-xs font-bold text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-4 w-4 text-blue-700" />
                <span>Días recientes (toca para enfocar)</span>
              </span>
            </div>
            <div className="flex items-stretch gap-2.5 overflow-x-auto pb-2 snap-x">
              {recentRegisteredDays.map((d) => {
                const isSpot = spotlightDate === d.date;
                const {top, bottom} = formatDayChip(d.date, todayStr);
                return (
                  <button
                    key={d.date}
                    type="button"
                    onClick={() => onSelectSpotlight(d.date)}
                    className={`snap-start shrink-0 min-w-[128px] rounded-xl border p-2.5 text-left transition-all ${
                      isSpot
                        ? 'border-blue-700 bg-blue-700 text-white shadow-sm'
                        : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-blue-300 hover:bg-blue-50/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold uppercase">{top}</span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 font-mono text-xs font-bold tabular-nums ${
                          isSpot
                            ? 'bg-white/20 text-white'
                            : 'bg-white text-slate-900 border border-slate-200'
                        }`}
                      >
                        {d.total} reg.
                      </span>
                    </div>
                    <div
                      className={`mt-0.5 text-xs font-semibold ${
                        isSpot ? 'text-blue-100' : 'text-slate-500'
                      }`}
                    >
                      {bottom}
                    </div>
                    <div
                      className={`mt-1 flex items-center gap-2 text-xs font-bold ${
                        isSpot ? 'text-blue-50' : 'text-slate-600'
                      }`}
                    >
                      <span>{d.uniqueCount} pax</span>
                      {d.nuevos > 0 && (
                        <span className={isSpot ? 'text-amber-200' : 'text-amber-700'}>
                          · {d.nuevos} nuevo(s)
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        {groupedHistoryDays.length === 0 ? (
          <div className="p-10 text-center space-y-1.5">
            <p className="text-base font-semibold text-slate-700">
              No hay registros históricos en el rango seleccionado
            </p>
            <p className="text-sm text-slate-500">
              Amplía el rango de fechas o revisa el filtro activo.
            </p>
          </div>
        ) : (
          <div className="max-h-[600px] overflow-y-auto divide-y divide-slate-200">
            {groupedHistoryDays.map((group) => {
              const isCollapsed = Boolean(collapsedDays[group.date]);
              return (
                <div key={group.date} className="bg-white">
                  <button
                    type="button"
                    onClick={() => onToggleCollapseDay(group.date)}
                    className="sticky top-0 z-10 min-h-[48px] w-full flex flex-wrap items-center justify-between gap-2 bg-slate-100/95 backdrop-blur-xs px-4 py-2.5 text-left hover:bg-slate-200/70 transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Calendar className="h-4 w-4 text-blue-700 shrink-0" />
                      <span className="text-sm font-extrabold text-slate-900">
                        {formatFullDayTitle(group.date, todayStr)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                      <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-slate-800 font-mono tabular-nums">
                        {group.items.length} reg.
                      </span>
                      {group.nuevos > 0 && (
                        <span className="rounded-md bg-amber-100 px-2 py-0.5 text-amber-900">
                          {group.nuevos} Nuevo(s)
                        </span>
                      )}
                      {isCollapsed ? (
                        <ChevronDown className="h-4 w-4 text-slate-500" />
                      ) : (
                        <ChevronUp className="h-4 w-4 text-slate-500" />
                      )}
                    </div>
                  </button>

                  {!isCollapsed && (
                    <div className="divide-y divide-slate-100">
                      {group.items.map((rec) => (
                        <div
                          key={rec.id}
                          className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs text-slate-500 tabular-nums">
                                {rec.time}
                              </span>
                              <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                                {rec.dni}
                              </span>
                              <span className="text-sm font-bold text-slate-900">{rec.fullName}</span>
                            </div>
                            <div className="text-xs text-slate-600">
                              <span className="font-semibold text-slate-800">
                                {modeLabel(rec.mode)}
                              </span>
                              {' · '}
                              <span className="font-semibold text-slate-800">
                                Viaje {rec.tripNumber ?? 1}
                                {rec.tripLabel ? ` (${rec.tripLabel})` : ''}
                              </span>
                              {' · '}
                              <span className="font-mono font-semibold">{rec.plate}</span>
                              {(rec.correctionCount || 0) > 0 && (
                                <span
                                  className="ml-1.5 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-amber-900"
                                  title="Correcciones auditadas"
                                >
                                  Editado x{rec.correctionCount}
                                </span>
                              )}
                              {rec.supervisorNote && (
                                <span className="text-slate-500"> · {rec.supervisorNote}</span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {(rec.workerStatus === 'NUEVO' || rec.workerStatus === 'LABORANDO') &&
                            canEditDailyRecords ? (
                              <select
                                value={rec.workerStatus}
                                onChange={(e) =>
                                  void onQuickChangeStatus(
                                    rec.id,
                                    rec.dni,
                                    e.target.value as 'NUEVO' | 'LABORANDO'
                                  )
                                }
                                aria-label={`Cambiar estado histórico de ${rec.fullName}`}
                                className={`min-h-[44px] rounded-xl px-2.5 py-1 text-xs font-bold cursor-pointer ${statusBadgeClass(
                                  rec.workerStatus
                                )}`}
                              >
                                <option value="LABORANDO">TRABAJANDO</option>
                                <option value="NUEVO">NUEVO</option>
                              </select>
                            ) : (
                              <span
                                className={`inline-block rounded-md px-2.5 py-1 text-xs font-bold ${statusBadgeClass(
                                  rec.workerStatus
                                )}`}
                              >
                                {statusLabel(rec.workerStatus)}
                              </span>
                            )}

                            {canEditDailyRecords && (
                              <div className="inline-flex items-center gap-1">
                                {onEditRecord && (
                                  <button
                                    type="button"
                                    onClick={() => onEditRecord(rec)}
                                    className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-600 hover:bg-blue-50 hover:text-blue-700"
                                    title="Editar pasajero"
                                    aria-label={`Editar registro de ${rec.fullName}`}
                                  >
                                    <Edit3 className="h-4 w-4" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    onRequestConfirm({
                                      title: 'Eliminar registro histórico',
                                      description: `¿Eliminar el registro de ${rec.fullName} (${rec.date} ${rec.time})?`,
                                      confirmLabel: 'Eliminar',
                                      destructive: true,
                                      onConfirm: () => onDeleteRecord(rec.id),
                                    })
                                  }
                                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-600"
                                  title="Eliminar registro"
                                  aria-label={`Eliminar registro de ${rec.fullName}`}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
