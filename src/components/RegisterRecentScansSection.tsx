import React from 'react';
import {
  Ban,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Edit3,
  RotateCcw,
  ShieldAlert,
  Trash2,
  UserMinus,
  UserPlus,
} from 'lucide-react';
import type {DailyRecord, PassengerDocumentType, PendingConfirmation} from '../types';
import {formatShortDmy} from '../utils/operationalDate';
import {Button, Field, Modal, SelectInput, StatusChip, TextInput} from './ui';

export interface ScannerHistoryDateOption {
  ymd: string;
  label: string;
  count: number;
}

interface RegisterRecentScansSectionProps {
  recentToday: DailyRecord[];
  activeBusPlate: string;
  activeTripNumber: number;
  isDriverView: boolean;
  recentScansOpen: boolean;
  onToggleAccordion: () => void;
  todayStr?: string;
  selectedListDate?: string;
  historyDateOptions?: ScannerHistoryDateOption[];
  onSelectListDate?: (ymd: string) => void;
  canQuickAdjustStatus?: boolean;
  onQuickChangeStatus: (
    recordId: string,
    dni: string,
    nextStatus: 'NUEVO' | 'LABORANDO'
  ) => Promise<void>;
  onUpdateRecord?: (
    recordId: string,
    updates: {
      documentType?: PassengerDocumentType;
      dni?: string;
      fullName: string;
      workerStatus: 'NUEVO' | 'LABORANDO';
      mode: 'ingreso_manana' | 'salida_bus';
      supervisorNote?: string;
    }
  ) => Promise<void>;
  onToggleVoidRecord?: (recordId: string, voided: boolean) => Promise<void>;
  onDeleteRecord?: (id: string) => Promise<void>;
  onRequestConfirm?: (conf: PendingConfirmation) => void;
  editingRecent: DailyRecord | null;
  onOpenEditModal: (record: DailyRecord) => void;
  onCloseEditModal: () => void;
  editRecentDocType: PassengerDocumentType;
  onEditRecentDocTypeChange: (val: PassengerDocumentType) => void;
  editRecentDni: string;
  onEditRecentDniChange: (val: string) => void;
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
  todayStr,
  selectedListDate,
  historyDateOptions,
  onSelectListDate,
  canQuickAdjustStatus,
  onQuickChangeStatus,
  onUpdateRecord,
  onToggleVoidRecord,
  onDeleteRecord,
  onRequestConfirm,
  editingRecent,
  onOpenEditModal,
  onCloseEditModal,
  editRecentDocType,
  onEditRecentDocTypeChange,
  editRecentDni,
  onEditRecentDniChange,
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
  const activeCount = recentToday.filter((r) => !r.voided).length;
  const isViewingHistory = Boolean(
    selectedListDate && todayStr && selectedListDate !== todayStr
  );
  const currentSelectedDate = selectedListDate || todayStr || '';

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
              {isViewingHistory && currentSelectedDate
                ? `Historial ${formatShortDmy(currentSelectedDate)} (${activeCount})`
                : `Lista de hoy (${activeCount})`}
            </h3>
            <span className="text-xs font-medium text-zinc-500 truncate hidden sm:inline">
              {isViewingHistory
                ? `· ${activeBusPlate} · Todos los viajes`
                : `· ${activeBusPlate} · Viaje ${activeTripNumber} · Guardado para Garita`}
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
            <div className="border-t border-zinc-100 p-3.5 sm:p-4 space-y-3">
              {historyDateOptions && historyDateOptions.length > 0 && onSelectListDate && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/90 px-3 py-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                    <label
                      htmlFor="scanner-history-date-select"
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 whitespace-nowrap"
                    >
                      <Calendar className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                      <span>Historial (14 días):</span>
                    </label>
                    <select
                      id="scanner-history-date-select"
                      value={currentSelectedDate}
                      onChange={(e) => onSelectListDate(e.target.value)}
                      className="min-h-[38px] max-w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
                    >
                      {historyDateOptions.map((opt) => (
                        <option key={opt.ymd} value={opt.ymd}>
                          {opt.label} ({opt.count})
                        </option>
                      ))}
                    </select>
                  </div>

                  {isViewingHistory && todayStr && (
                    <div className="flex items-center gap-2 shrink-0">
                      <StatusChip tone="sky">Historial · Todos los viajes</StatusChip>
                      <button
                        type="button"
                        onClick={() => onSelectListDate(todayStr)}
                        className="min-h-[36px] rounded-lg border border-emerald-600 bg-emerald-600 px-3 py-1 text-xs font-extrabold text-white hover:bg-emerald-700 transition-colors"
                      >
                        Volver a hoy
                      </button>
                    </div>
                  )}
                </div>
              )}

              {recentToday.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 py-8 px-4 text-center">
                  <ClipboardCheck className="mx-auto h-7 w-7 text-slate-400" />
                  <p className="mt-2 text-sm font-semibold text-slate-700">
                    {isViewingHistory && currentSelectedDate
                      ? `No hay registros guardados el ${formatShortDmy(currentSelectedDate)}`
                      : 'Aún no hay registros hoy'}
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    {isViewingHistory
                      ? 'Selecciona otra fecha del historial de 14 días o vuelve a hoy para seguir escaneando.'
                      : 'Escanea un DNI con cámara, lector Bluetooth o usa Registro Manual para comenzar la lista.'}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {recentToday.map((rec) => {
                    const isVoided = Boolean(rec.voided);
                    const isCorrected = (rec.correctionCount || 0) > 0;
                    const docLabel =
                      rec.documentType && rec.documentType !== 'DNI' ? rec.documentType : 'DNI';

                    const colorDot = isVoided
                      ? 'bg-zinc-200 text-zinc-500'
                      : rec.workerStatus === 'LABORANDO'
                      ? 'bg-emerald-600 text-white'
                      : rec.workerStatus === 'NUEVO'
                      ? 'bg-amber-400 text-slate-950'
                      : rec.workerStatus === 'CESADO'
                      ? 'bg-slate-950 text-white'
                      : 'bg-red-600 text-white';

                    const statusText = isVoided
                      ? 'ANULADO'
                      : rec.workerStatus === 'LABORANDO'
                      ? 'TRABAJANDO'
                      : rec.workerStatus.replace('_', ' ');

                    return (
                      <div
                        key={rec.id}
                        className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 py-3 ${
                          isVoided ? 'opacity-70' : ''
                        }`}
                      >
                        <div className="flex items-start sm:items-center gap-2.5 w-full sm:w-auto sm:flex-1 min-w-0">
                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${colorDot}`}
                          >
                            {isVoided ? (
                              <Ban className="h-4 w-4" />
                            ) : rec.workerStatus === 'LABORANDO' ? (
                              <CheckCircle2 className="h-4 w-4" />
                            ) : rec.workerStatus === 'NUEVO' ? (
                              <UserPlus className="h-4 w-4" />
                            ) : rec.workerStatus === 'CESADO' ? (
                              <UserMinus className="h-4 w-4" />
                            ) : (
                              <ShieldAlert className="h-4 w-4" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              <p
                                className={`text-sm font-bold text-slate-900 leading-snug break-words ${
                                  isVoided ? 'line-through text-zinc-500' : ''
                                }`}
                              >
                                {rec.fullName}
                              </p>
                              {rec.isManual && <StatusChip tone="sky">Manual</StatusChip>}
                              {isCorrected && !isVoided && (
                                <StatusChip tone="amber">Corregido</StatusChip>
                              )}
                              {isVoided && <StatusChip tone="rose">Anulado</StatusChip>}
                              {!rec.syncedToCloud && <StatusChip tone="amber">Pendiente</StatusChip>}
                              {rec.pendingLookup && !isVoided && (
                                <StatusChip tone="sky">Sin datos</StatusChip>
                              )}
                            </div>
                            <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs sm:text-sm text-slate-600">
                              <span className="font-mono font-semibold text-slate-800 whitespace-nowrap">
                                {docLabel} {rec.dni}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="whitespace-nowrap">
                                {rec.mode === 'salida_bus' ? 'Salida Bus' : 'Ingreso'}
                              </span>
                              {isViewingHistory && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="whitespace-nowrap font-semibold text-sky-700">
                                    Viaje {rec.tripNumber ?? 1}
                                  </span>
                                </>
                              )}
                              <span aria-hidden="true">·</span>
                              <span
                                className={`font-semibold whitespace-nowrap ${
                                  isVoided ? 'text-rose-700' : 'text-slate-800'
                                }`}
                              >
                                {statusText}
                              </span>
                              {rec.supervisorNote ? (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="break-words">{rec.supervisorNote}</span>
                                </>
                              ) : null}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-1.5 w-full sm:w-auto sm:shrink-0 pl-11 sm:pl-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {!isVoided &&
                              canQuickAdjustStatus &&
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
                                  className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 transition-colors whitespace-nowrap"
                                  title="Cambiar manualmente entre Nuevo y Trabajando"
                                >
                                  {rec.workerStatus === 'NUEVO' ? 'Trabajando' : 'Nuevo'}
                                </button>
                              )}

                            {!isVoided && onUpdateRecord && (
                              <button
                                type="button"
                                onClick={() => onOpenEditModal(rec)}
                                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-blue-50 hover:text-blue-700 transition-colors whitespace-nowrap"
                                title="Editar registro"
                                aria-label={`Editar a ${rec.fullName}`}
                              >
                                <Edit3 className="h-4 w-4" />
                                <span className="hidden sm:inline">Editar</span>
                              </button>
                            )}

                            {onToggleVoidRecord && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (isVoided) {
                                    void onToggleVoidRecord(rec.id, false);
                                  } else if (onRequestConfirm) {
                                    onRequestConfirm({
                                      title: 'Anular registro del día',
                                      description: `¿Anular el registro de ${rec.fullName} (${docLabel} ${rec.dni})? No aparecerá en la Garita y podrás deshacerlo hoy mismo si fue un error.`,
                                      confirmLabel: 'Anular registro',
                                      destructive: true,
                                      onConfirm: () => onToggleVoidRecord(rec.id, true),
                                    });
                                  } else {
                                    void onToggleVoidRecord(rec.id, true);
                                  }
                                }}
                                className={`inline-flex min-h-[44px] items-center gap-1 rounded-xl border px-3 text-xs font-bold transition-colors whitespace-nowrap ${
                                  isVoided
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                    : 'border-rose-200 bg-white text-rose-700 hover:bg-rose-50'
                                }`}
                                title={isVoided ? 'Deshacer anulación' : 'Anular registro'}
                                aria-label={
                                  isVoided
                                    ? `Deshacer anulación de ${rec.fullName}`
                                    : `Anular a ${rec.fullName}`
                                }
                              >
                                {isVoided ? (
                                  <>
                                    <RotateCcw className="h-4 w-4" />
                                    <span>Deshacer</span>
                                  </>
                                ) : (
                                  <>
                                    <Ban className="h-4 w-4" />
                                    <span className="hidden sm:inline">Anular</span>
                                  </>
                                )}
                              </button>
                            )}

                            {!isDriverView && onDeleteRecord && onRequestConfirm && (
                              <button
                                type="button"
                                onClick={() =>
                                  onRequestConfirm({
                                    title: 'Quitar registro definitivamente',
                                    description: `¿Seguro que deseas borrar a ${rec.fullName} (${docLabel} ${rec.dni}) de este viaje?`,
                                    confirmLabel: 'Quitar',
                                    destructive: true,
                                    onConfirm: () => onDeleteRecord(rec.id),
                                  })
                                }
                                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-red-50 hover:text-red-600 transition-colors"
                                title="Quitar registro"
                                aria-label={`Quitar a ${rec.fullName}`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>

                          <div className="text-right pl-1 shrink-0">
                            <div className="font-mono text-xs font-semibold tabular-nums text-slate-700 whitespace-nowrap">
                              {rec.time}
                            </div>
                            {!isDriverView && (
                              <div className="text-xs text-slate-500 whitespace-nowrap">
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

      <Modal
        open={Boolean(editingRecent)}
        title="Editar registro"
        subtitle={
          editingRecent
            ? `${editingRecent.documentType || 'DNI'} ${editingRecent.dni} · ${editingRecent.plate}`
            : undefined
        }
        onClose={onCloseEditModal}
      >
        {editingRecent && (
          <form onSubmit={onSaveRecentEdit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Tipo de documento">
                <SelectInput
                  value={editRecentDocType}
                  onChange={(e) =>
                    onEditRecentDocTypeChange(e.target.value as PassengerDocumentType)
                  }
                >
                  <option value="DNI">DNI</option>
                  <option value="CE">CE</option>
                  <option value="PASAPORTE">Pasaporte</option>
                  <option value="OTRO">Otro</option>
                </SelectInput>
              </Field>
              <Field label="Número de documento">
                <TextInput
                  type="text"
                  required
                  inputMode={editRecentDocType === 'DNI' ? 'numeric' : 'text'}
                  maxLength={editRecentDocType === 'DNI' ? 8 : 20}
                  value={editRecentDni}
                  onChange={(e) => onEditRecentDniChange(e.target.value)}
                  className="font-mono uppercase"
                />
              </Field>
            </div>

            <Field label="Apellidos y Nombres">
              <TextInput
                type="text"
                required
                value={editRecentName}
                onChange={(e) => onEditRecentNameChange(e.target.value)}
                className="uppercase"
              />
            </Field>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Modo">
                <SelectInput
                  value={editRecentMode}
                  onChange={(e) =>
                    onEditRecentModeChange(e.target.value as 'ingreso_manana' | 'salida_bus')
                  }
                >
                  <option value="ingreso_manana">Ingreso (Subida)</option>
                  <option value="salida_bus">Salida Bus</option>
                </SelectInput>
              </Field>
              <Field label="Estado">
                <SelectInput
                  value={editRecentStatus}
                  onChange={(e) =>
                    onEditRecentStatusChange(e.target.value as 'NUEVO' | 'LABORANDO')
                  }
                >
                  <option value="LABORANDO">Trabajando</option>
                  <option value="NUEVO">Nuevo</option>
                </SelectInput>
              </Field>
            </div>

            <Field label="Nota / Paradero (opcional)">
              <TextInput
                type="text"
                maxLength={140}
                value={editRecentNote}
                onChange={(e) => onEditRecentNoteChange(e.target.value)}
              />
            </Field>

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button type="button" variant="secondary" onClick={onCloseEditModal}>
                Cancelar
              </Button>
              <Button type="submit" disabled={savingRecentEdit}>
                <Check className="h-4 w-4" />
                <span>{savingRecentEdit ? 'Guardando...' : 'Guardar corrección'}</span>
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
};
