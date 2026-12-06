import React from 'react';
import {Check, KeyRound, Plus, ShieldCheck, Trash2, X} from 'lucide-react';
import type {
  DailyRecord,
  PendingConfirmation,
  RosterMember,
  ScanAuditEvent,
  UserRole,
} from '../types';
import {scanSourceLabel} from '../utils/scanCrypto';

interface ControlRosterPanelProps {
  role: UserRole;
  isPadronUnlocked: boolean;
  canLockPadron?: boolean;
  adminPinConfigured: boolean | null;
  pinInput: string;
  pinError: string | null;
  verifyingPin: boolean;
  filteredRoster: RosterMember[];
  newDni: string;
  newName: string;
  newStatus: RosterMember['status'];
  newRoute: string;
  onChangePinInput: (val: string) => void;
  onVerifyPin: (e: React.FormEvent) => void;
  onLockPadron: () => void;
  onChangeNewDni: (val: string) => void;
  onChangeNewName: (val: string) => void;
  onChangeNewStatus: (val: RosterMember['status']) => void;
  onChangeNewRoute: (val: string) => void;
  onAddMember: (e: React.FormEvent) => void;
  onSaveRosterMember: (member: RosterMember) => Promise<void>;
  onDeleteRosterMember: (dni: string) => Promise<void>;
  onRequestConfirm: (conf: PendingConfirmation) => void;
  statusBadgeClass: (status: string) => string;
  statusLabel: (status: string) => string;
}

export const ControlRosterPanel: React.FC<ControlRosterPanelProps> = ({
  role,
  isPadronUnlocked,
  canLockPadron = true,
  adminPinConfigured,
  pinInput,
  pinError,
  verifyingPin,
  filteredRoster,
  newDni,
  newName,
  newStatus,
  newRoute,
  onChangePinInput,
  onVerifyPin,
  onLockPadron,
  onChangeNewDni,
  onChangeNewName,
  onChangeNewStatus,
  onChangeNewRoute,
  onAddMember,
  onSaveRosterMember,
  onDeleteRosterMember,
  onRequestConfirm,
  statusBadgeClass,
  statusLabel,
}) => {
  return (
    <div className="space-y-4">
      {!isPadronUnlocked ? (
        <form
          onSubmit={onVerifyPin}
          className="rounded-2xl border border-slate-200 bg-white p-6 max-w-lg mx-auto text-center space-y-4"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-white">
            <KeyRound className="h-6 w-6" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Padrón Maestro — Clave de Acceso Total
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              {adminPinConfigured === false
                ? 'El desbloqueo por clave numérica está desactivado en este servidor. Inicia sesión como Empresa o Creador para administrar el padrón.'
                : 'Ingresa tu clave maestra para editar el padrón (Trabajando / Nuevo) en tiempo real.'}
            </p>
          </div>

          <div className="flex gap-2">
            <input
              type="password"
              value={pinInput}
              onChange={(e) => onChangePinInput(e.target.value)}
              placeholder="Ingresa tu clave..."
              className="min-h-[48px] flex-1 rounded-xl border border-slate-300 px-4 text-center font-mono text-base tracking-widest focus:border-blue-700 focus:outline-none"
            />
            <button
              type="submit"
              disabled={verifyingPin || !pinInput.trim()}
              className="min-h-[48px] rounded-xl bg-slate-900 px-5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {verifyingPin ? 'Validando...' : 'Desbloquear'}
            </button>
          </div>

          {pinError && <p className="text-sm font-semibold text-red-600">{pinError}</p>}
        </form>
      ) : (
        <>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-emerald-800 uppercase">
                EDICIÓN MANUAL DESBLOQUEADA ({role})
              </div>
              <p className="text-sm text-emerald-800">
                Cambia estados entre Trabajando (Verde) o Nuevo (Amarillo) en tiempo real.
              </p>
            </div>
            {canLockPadron && (
              <button
                type="button"
                onClick={onLockPadron}
                className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Bloquear
              </button>
            )}
          </div>

          <form
            onSubmit={onAddMember}
            className="rounded-2xl border border-slate-200 bg-white p-4 grid grid-cols-1 gap-3 sm:grid-cols-12 items-end"
          >
            <label className="sm:col-span-2 block">
              <span className="text-xs font-bold text-slate-600">DNI (8 dígitos)</span>
              <input
                type="text"
                required
                maxLength={8}
                value={newDni}
                onChange={(e) => onChangeNewDni(e.target.value.replace(/\D/g, ''))}
                placeholder="71234567"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm focus:border-blue-600 focus:outline-none"
              />
            </label>
            <label className="sm:col-span-4 block">
              <span className="text-xs font-bold text-slate-600">Apellidos y Nombres</span>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => onChangeNewName(e.target.value)}
                placeholder="APELLIDOS Y NOMBRES"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm uppercase focus:border-blue-600 focus:outline-none"
              />
            </label>
            <label className="sm:col-span-2 block">
              <span className="text-xs font-bold text-slate-600">Estado</span>
              <select
                value={newStatus}
                onChange={(e) => onChangeNewStatus(e.target.value as RosterMember['status'])}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-sm focus:border-blue-600 focus:outline-none"
              >
                <option value="LABORANDO">TRABAJANDO (Verde)</option>
                <option value="NUEVO">NUEVO (Amarillo)</option>
              </select>
            </label>
            <label className="sm:col-span-2 block">
              <span className="text-xs font-bold text-slate-600">Ruta</span>
              <input
                type="text"
                value={newRoute}
                onChange={(e) => onChangeNewRoute(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm focus:border-blue-600 focus:outline-none"
              />
            </label>
            <div className="sm:col-span-2">
              <button
                type="submit"
                className="min-h-[48px] w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-sm font-bold text-white hover:bg-slate-800"
              >
                <Plus className="h-4 w-4" />
                <span>Agregar</span>
              </button>
            </div>
          </form>
        </>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        {filteredRoster.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-base font-semibold text-slate-700">Padrón de personal vacío</p>
            <p className="mt-1 text-sm text-slate-500">
              Al escanear DNIs nuevos o agregar trabajadores manualmente, el padrón se actualiza aquí.
            </p>
          </div>
        ) : (
          <>
            <div className="md:hidden divide-y divide-slate-100">
              {filteredRoster.map((m) => (
                <div key={m.dni} className="p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900">{m.fullName}</div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        <span className="font-mono font-bold tabular-nums text-slate-800">
                          DNI {m.dni}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span>{m.route}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono tabular-nums">{m.firstSeenAt}</span>
                      </div>
                    </div>

                    {isPadronUnlocked ? (
                      <select
                        value={m.status}
                        onChange={(e) =>
                          void onSaveRosterMember({
                            ...m,
                            status: e.target.value as RosterMember['status'],
                          })
                        }
                        className={`min-h-[44px] shrink-0 rounded-xl px-2.5 py-1 text-xs font-bold ${statusBadgeClass(
                          m.status
                        )}`}
                      >
                        <option value="LABORANDO">TRABAJANDO</option>
                        <option value="NUEVO">NUEVO</option>
                      </select>
                    ) : (
                      <span
                        className={`inline-block shrink-0 rounded-md px-2.5 py-1 text-xs font-bold ${statusBadgeClass(
                          m.status
                        )}`}
                      >
                        {statusLabel(m.status)}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">DNI</th>
                    <th className="px-4 py-3">Nombres Completos</th>
                    <th className="px-4 py-3">Estado Laboral</th>
                    <th className="px-4 py-3">Ruta</th>
                    <th className="px-4 py-3">Primer Registro</th>
                    {isPadronUnlocked && <th className="px-4 py-3 text-right">Acción</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRoster.map((m) => (
                    <tr key={m.dni} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 font-mono text-sm font-bold tabular-nums text-slate-900">
                        {m.dni}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900">{m.fullName}</td>
                      <td className="px-4 py-3">
                        {isPadronUnlocked ? (
                          <select
                            value={m.status}
                            onChange={(e) =>
                              void onSaveRosterMember({
                                ...m,
                                status: e.target.value as RosterMember['status'],
                              })
                            }
                            className={`min-h-[44px] rounded-xl px-2.5 py-1 text-xs font-bold ${statusBadgeClass(
                              m.status
                            )}`}
                          >
                            <option value="LABORANDO">TRABAJANDO (Verde)</option>
                            <option value="NUEVO">NUEVO (Amarillo)</option>
                          </select>
                        ) : (
                          <span
                            className={`inline-block rounded-md px-2 py-0.5 text-xs font-bold ${statusBadgeClass(
                              m.status
                            )}`}
                          >
                            {statusLabel(m.status)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm text-slate-600">{m.route}</td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-500">
                        {m.firstSeenAt}
                      </td>
                      {isPadronUnlocked && (
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              onRequestConfirm({
                                title: 'Eliminar trabajador del padrón',
                                description: `¿Eliminar a ${m.fullName} (DNI ${m.dni}) del padrón local?`,
                                confirmLabel: 'Eliminar',
                                destructive: true,
                                onConfirm: () => onDeleteRosterMember(m.dni),
                              })
                            }
                            aria-label={`Eliminar a ${m.fullName} del padrón`}
                            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

interface ControlEditRecordModalProps {
  record: DailyRecord | null;
  editFullName: string;
  editMode: 'ingreso_manana' | 'salida_bus';
  editStatus: 'NUEVO' | 'LABORANDO';
  editNote: string;
  saving: boolean;
  auditEvents?: ScanAuditEvent[];
  onChangeName: (val: string) => void;
  onChangeMode: (val: 'ingreso_manana' | 'salida_bus') => void;
  onChangeStatus: (val: 'NUEVO' | 'LABORANDO') => void;
  onChangeNote: (val: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const ControlEditRecordModal: React.FC<ControlEditRecordModalProps> = ({
  record,
  editFullName,
  editMode,
  editStatus,
  editNote,
  saving,
  auditEvents = [],
  onChangeName,
  onChangeMode,
  onChangeStatus,
  onChangeNote,
  onClose,
  onSubmit,
}) => {
  if (!record) return null;
  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/75 p-4"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={onSubmit}
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-3.5"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-extrabold text-slate-900">Editar Pasajero en Bus</h3>
            <p className="text-xs text-slate-500 font-mono">
              DNI {record.dni} · {record.plate} · Viaje {record.tripNumber ?? 1}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Cerrar edición"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <label className="block">
          <span className="text-xs font-bold text-slate-700">Apellidos y Nombres</span>
          <input
            type="text"
            required
            value={editFullName}
            onChange={(e) => onChangeName(e.target.value)}
            className="mt-1 min-h-[46px] w-full rounded-xl border border-slate-300 px-3 text-sm uppercase text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </label>

        <div className="grid grid-cols-2 gap-2.5">
          <label className="block">
            <span className="text-xs font-bold text-slate-700">Modo</span>
            <select
              value={editMode}
              onChange={(e) => onChangeMode(e.target.value as 'ingreso_manana' | 'salida_bus')}
              className="mt-1 min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-sm font-bold text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="ingreso_manana">Subida</option>
              <option value="salida_bus">Bajada</option>
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-bold text-slate-700">Estado</span>
            <select
              value={editStatus}
              onChange={(e) => onChangeStatus(e.target.value as 'NUEVO' | 'LABORANDO')}
              className="mt-1 min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-sm font-bold text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="LABORANDO">TRABAJANDO (Verde)</option>
              <option value="NUEVO">NUEVO (Amarillo)</option>
            </select>
          </label>
        </div>

        <label className="block">
          <span className="text-xs font-bold text-slate-700">Nota / Paradero (opcional)</span>
          <input
            type="text"
            maxLength={140}
            value={editNote}
            onChange={(e) => onChangeNote(e.target.value)}
            placeholder="Ej. Corregido manualmente por conductor"
            className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </label>

        <p className="text-xs text-slate-500">
          Si el DNI se digitó mal, elimina este registro y vuelve a agregarlo con el DNI correcto.
        </p>

        <details className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
          <summary className="cursor-pointer font-bold text-slate-800 inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
            <span>
              Auditoría inmutable ({auditEvents.length}) ·{' '}
              {scanSourceLabel(record.scanSource)}
            </span>
          </summary>
          <div className="mt-2 space-y-1.5 max-h-36 overflow-y-auto">
            {record.payloadHash && (
              <div className="font-mono text-[11px] text-slate-600 break-all">
                SHA-256: {record.payloadHash}
              </div>
            )}
            {auditEvents.length === 0 ? (
              <p className="text-slate-500">Sin eventos locales cargados aún.</p>
            ) : (
              auditEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2 font-bold text-slate-900">
                    <span>{ev.action}</span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {ev.createdAtMs ? new Date(ev.createdAtMs).toLocaleString('es-PE') : ev.date}
                    </span>
                  </div>
                  <div className="text-slate-600">
                    {ev.actorEmail || 'local'} ({ev.actorRole})
                    {ev.previousStatus ? ` · ${ev.previousStatus} → ${ev.nextStatus || '—'}` : ''}
                  </div>
                </div>
              ))
            )}
          </div>
        </details>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[48px] inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 text-sm font-extrabold text-white hover:bg-blue-800 disabled:opacity-60"
          >
            <Check className="h-4 w-4" />
            <span>{saving ? 'Guardando...' : 'Guardar Cambios'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
