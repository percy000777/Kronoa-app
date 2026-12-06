import React from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Edit3,
  ShieldAlert,
  Trash2,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import type {DailyRecord, PendingConfirmation} from '../types';

interface RegisterRecentScansSectionProps {
  recentToday: DailyRecord[];
  activeBusPlate: string;
  activeTripNumber: number;
  isDriverView: boolean;
  recentScansOpen: boolean;
  onToggleAccordion: () => void;
  canQuickAdjustStatus?: boolean;
  onQuickChangeStatus: (
    recordId: string,
    dni: string,
    nextStatus: 'NUEVO' | 'LABORANDO'
  ) => Promise<void>;
  onUpdateRecord?: (
    recordId: string,
    updates: {
      fullName: string;
      workerStatus: 'NUEVO' | 'LABORANDO';
      mode: 'ingreso_manana' | 'salida_bus';
      supervisorNote?: string;
    }
  ) => Promise<void>;
  onDeleteRecord?: (id: string) => Promise<void>;
  onRequestConfirm?: (conf: PendingConfirmation) => void;
  editingRecent: DailyRecord | null;
  onOpenEditModal: (record: DailyRecord) => void;
  onCloseEditModal: () => void;
  editRecentName: string;
  onEditRecentNameChange: (val: string) => void;
  editRecentMode: 'ingreso_manana' | 'salida_bus';
  onEditRecentModeChange: (val: 'ingreso_manana' | 'salida_bus') => void;
  editRecentStatus: 'NUEVO' | 'LABORANDO';
  onEditRecentStatusChange: (val: 'NUEVO' | 'LABORANDO') => void;
  editRecentNote: string;
  onEditRecentNoteChange: (val: string) => void;
  savingRecentEdit: boolean;
  onSaveRecentEdit: (e: React.FormEvent) => Promise<void>;
}

export const RegisterRecentScansSection: React.FC<RegisterRecentScansSectionProps> = ({
  recentToday,
  activeBusPlate,
  activeTripNumber,
  isDriverView,
  recentScansOpen,
  onToggleAccordion,
  canQuickAdjustStatus,
  onQuickChangeStatus,
  onUpdateRecord,
  onDeleteRecord,
  onRequestConfirm,
  editingRecent,
  onOpenEditModal,
  onCloseEditModal,
  editRecentName,
  onEditRecentNameChange,
  editRecentMode,
  onEditRecentModeChange,
  editRecentStatus,
  onEditRecentStatusChange,
  editRecentNote,
  onEditRecentNoteChange,
  savingRecentEdit,
  onSaveRecentEdit,
}) => {
  return (
    <>
      <div className="rounded-2xl border border-zinc-300/80 bg-white/95 shadow-xs overflow-hidden">
        <button
          type="button"
          onClick={onToggleAccordion}
          aria-expanded={recentScansOpen}
          className="min-h-[48px] w-full flex items-center justify-between gap-2 px-3.5 sm:px-4 py-3 text-left hover:bg-zinc-50/80 transition-colors"
        >
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-sm font-extrabold text-zinc-900 truncate">
              Últimos scaneos ({recentToday.length})
            </h3>
            <span className="text-xs font-medium text-zinc-500 truncate hidden sm:inline">
              · {activeBusPlate} · Viaje {activeTripNumber}
            </span>
          </div>
          <ChevronDown
            className={`h-4 w-4 text-zinc-500 shrink-0 transition-transform duration-200 ${
              recentScansOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        <div
          className={`grid transition-[grid-template-rows] duration-200 ease-out ${
            recentScansOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
          }`}
        >
          <div className="overflow-hidden">
            <div className="border-t border-zinc-100 p-3.5 sm:p-4">
              {recentToday.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 py-8 px-4 text-center">
                  <ClipboardCheck className="mx-auto h-7 w-7 text-slate-400" />
                  <p className="mt-2 text-sm font-semibold text-slate-700">
                    Aún no hay scaneos
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    Escanea un DNI con cámara, lector Bluetooth o ingrésalo arriba para comenzar la lista de garita.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {recentToday.map((rec) => {
                    const colorDot =
                      rec.workerStatus === 'LABORANDO'
                        ? 'bg-emerald-600 text-white'
                        : rec.workerStatus === 'NUEVO'
                        ? 'bg-amber-400 text-slate-950'
                        : rec.workerStatus === 'CESADO'
                        ? 'bg-slate-950 text-white'
                        : 'bg-red-600 text-white';

                    const statusText =
                      rec.workerStatus === 'LABORANDO'
                        ? 'TRABAJANDO'
                        : rec.workerStatus.replace('_', ' ');

                    return (
                      <div
                        key={rec.id}
                        className="flex flex-wrap items-center justify-between gap-2.5 py-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${colorDot}`}
                          >
                            {rec.workerStatus === 'LABORANDO' ? (
                              <CheckCircle2 className="h-4 w-4" />
                            ) : rec.workerStatus === 'NUEVO' ? (
                              <UserPlus className="h-4 w-4" />
                            ) : rec.workerStatus === 'CESADO' ? (
                              <UserMinus className="h-4 w-4" />
                            ) : (
                              <ShieldAlert className="h-4 w-4" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900">
                                {rec.fullName}
                              </p>
                              {!rec.syncedToCloud && (
                                <span className="rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-xs font-bold text-amber-800 whitespace-nowrap">
                                  pendiente
                                </span>
                              )}
                              {rec.pendingLookup && (
                                <span className="rounded-md border border-blue-300 bg-blue-50 px-1.5 py-0.5 text-xs font-bold text-blue-800 whitespace-nowrap">
                                  pendiente de datos
                                </span>
                              )}
                            </div>
                            <p className="text-xs sm:text-sm text-slate-600 break-words">
                              <span className="font-mono">{rec.dni}</span>
                              {' · '}
                              <span>
                                {rec.mode === 'salida_bus' ? 'Salida Bus' : 'Ingreso'}
                              </span>
                              {' · '}
                              <span className="font-semibold text-slate-800">{statusText}</span>
                              {rec.supervisorNote ? ` · ${rec.supervisorNote}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {canQuickAdjustStatus &&
                            (rec.workerStatus === 'NUEVO' || rec.workerStatus === 'LABORANDO') && (
                              <button
                                type="button"
                                onClick={() =>
                                  onQuickChangeStatus(
                                    rec.id,
                                    rec.dni,
                                    rec.workerStatus === 'NUEVO' ? 'LABORANDO' : 'NUEVO'
                                  )
                                }
                                className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 transition-colors"
                                title="Cambiar manualmente entre Nuevo y Trabajando"
                              >
                                {rec.workerStatus === 'NUEVO' ? 'Trabajando' : 'Nuevo'}
                              </button>
                            )}
                          {onUpdateRecord && (
                            <button
                              type="button"
                              onClick={() => onOpenEditModal(rec)}
                              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-blue-50 hover:text-blue-700 transition-colors"
                              title="Editar pasajero"
                              aria-label={`Editar a ${rec.fullName}`}
                            >
                              <Edit3 className="h-4 w-4" />
                            </button>
                          )}
                          {onDeleteRecord && onRequestConfirm && (
                            <button
                              type="button"
                              onClick={() =>
                                onRequestConfirm({
                                  title: 'Quitar pasajero del viaje',
                                  description: `¿Seguro que deseas quitar a ${rec.fullName} (DNI ${rec.dni}) de este viaje?`,
                                  confirmLabel: 'Quitar',
                                  destructive: true,
                                  onConfirm: () => onDeleteRecord(rec.id),
                                })
                              }
                              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-red-50 hover:text-red-600 transition-colors"
                              title="Quitar pasajero"
                              aria-label={`Quitar a ${rec.fullName}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                          <div className="text-right pl-1">
                            <div className="font-mono text-xs font-semibold tabular-nums text-slate-700">
                              {rec.time}
                            </div>
                            {!isDriverView && (
                              <div className="text-xs text-slate-500">
                                {rec.syncedToCloud ? 'En Nube' : 'Local'}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {editingRecent && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/75 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={onSaveRecentEdit}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Editar Pasajero
                </h3>
                <p className="text-xs font-mono text-slate-500 mt-0.5">
                  DNI {editingRecent.dni} · {editingRecent.plate}
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseEditModal}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                aria-label="Cerrar edición de pasajero"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <label className="block">
              <span className="text-sm font-bold text-slate-700">Apellidos y Nombres</span>
              <input
                type="text"
                required
                value={editRecentName}
                onChange={(e) => onEditRecentNameChange(e.target.value)}
                className="mt-1.5 min-h-[48px] w-full rounded-xl border border-slate-300 px-3 text-sm uppercase text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-sm font-bold text-slate-700">Modo</span>
                <select
                  value={editRecentMode}
                  onChange={(e) =>
                    onEditRecentModeChange(e.target.value as 'ingreso_manana' | 'salida_bus')
                  }
                  className="mt-1.5 min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  <option value="ingreso_manana">Ingreso (Subida)</option>
                  <option value="salida_bus">Salida Bus</option>
                </select>
              </label>
              <label className="block">
                <span className="text-sm font-bold text-slate-700">Estado</span>
                <select
                  value={editRecentStatus}
                  onChange={(e) =>
                    onEditRecentStatusChange(e.target.value as 'NUEVO' | 'LABORANDO')
                  }
                  className="mt-1.5 min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  <option value="LABORANDO">Trabajando</option>
                  <option value="NUEVO">Nuevo</option>
                </select>
              </label>
            </div>
            <label className="block">
              <span className="text-sm font-bold text-slate-700">Nota / Paradero (opcional)</span>
              <input
                type="text"
                maxLength={140}
                value={editRecentNote}
                onChange={(e) => onEditRecentNoteChange(e.target.value)}
                className="mt-1.5 min-h-[48px] w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onCloseEditModal}
                className="min-h-[48px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingRecentEdit}
                className="min-h-[48px] inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-5 text-sm font-extrabold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                <Check className="h-4 w-4" />
                <span>{savingRecentEdit ? 'Guardando...' : 'Guardar'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
