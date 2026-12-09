import React, {useMemo, useState} from 'react';
import {
  AlertCircle,
  Bus,
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  MessageCircle,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  changeChoferPassword,
  createChoferAccount,
  decommissionChoferAccount,
  deleteChoferAccount,
  disableChoferAccount,
  reactivateChoferAccount,
  reassignChoferBus,
  resetChoferPassword,
} from '../services/accountsApi';
import type {AccessGrant, BusUnit, PendingConfirmation} from '../types';
import {buildWhatsappUrl} from '../utils/appUrls';
import {Button, Field, Modal, SelectInput, TextInput} from './ui';

interface EmpresaDriversSectionProps {
  isEmpresaOwner: boolean;
  isOnline: boolean;
  buses: BusUnit[];
  accessGrants: AccessGrant[];
  maxChoferesPorBus: number;
  sharedAppUrl?: string;
  onRequestConfirm?: (conf: PendingConfirmation) => void;
  onNotify: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}

function formatLastAccess(ms?: number): string {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return 'Sin ingresos aún';
  return new Date(ms).toLocaleString('es-PE', {
    timeZone: 'America/Lima',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const EmpresaDriversSection: React.FC<EmpresaDriversSectionProps> = ({
  isEmpresaOwner,
  isOnline,
  buses,
  accessGrants,
  maxChoferesPorBus,
  sharedAppUrl,
  onRequestConfirm,
  onNotify,
}) => {
  const activeBuses = useMemo(() => buses.filter((b) => !b.archived), [buses]);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [selectedBusId, setSelectedBusId] = useState<string>(() => activeBuses[0]?.id || '');
  const [driverName, setDriverName] = useState('');
  const [passwordMode, setPasswordMode] = useState<'auto' | 'custom'>('auto');
  const [customPassword, setCustomPassword] = useState('');
  const [creating, setCreating] = useState(false);
  const [busyUid, setBusyUid] = useState<string | null>(null);

  // One-time credential modal after creation or reset
  const [credentialCard, setCredentialCard] = useState<{
    title: string;
    username: string;
    password: string;
    plate?: string;
    driverName?: string;
  } | null>(null);

  // Per-row action editors
  const [changingPassUid, setChangingPassUid] = useState<string | null>(null);
  const [newPassValue, setNewPassValue] = useState('');
  const [reassignUid, setReassignUid] = useState<string | null>(null);
  const [reassignBusId, setReassignBusId] = useState('');

  const choferGrants = useMemo(
    () => accessGrants.filter((g) => g.role === 'chofer'),
    [accessGrants]
  );

  const effectiveBusId = useMemo(() => {
    if (activeBuses.some((b) => b.id === selectedBusId)) return selectedBusId;
    return activeBuses[0]?.id || '';
  }, [activeBuses, selectedBusId]);

  const activeDriversForSelectedBus = useMemo(
    () =>
      choferGrants.filter(
        (g) => g.active && g.status !== 'BAJA' && g.allowedBusIds.includes(effectiveBusId)
      ),
    [choferGrants, effectiveBusId]
  );

  if (!isEmpresaOwner) {
    return null;
  }

  const resolvedAppLink =
    sharedAppUrl || (typeof window !== 'undefined' ? window.location.origin : '');

  const buildCredentialShareText = (card: NonNullable<typeof credentialCard>) =>
    [
      `Hola${card.driverName ? ` ${card.driverName}` : ''}, aquí tienes tu acceso a KRONOS${
        card.plate ? ` (Bus ${card.plate})` : ''
      }:`,
      `• Enlace de la app: ${resolvedAppLink}`,
      `• Entra en: "Soy chofer"`,
      `• Usuario: ${card.username}`,
      `• Contraseña: ${card.password}`,
    ].join('\n');

  const handleOpenCreateModal = () => {
    setDriverName('');
    setPasswordMode('auto');
    setCustomPassword('');
    setCreateModalOpen(true);
  };

  const handleCreateChofer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      onNotify('Necesitas conexión a internet para crear una cuenta de chofer.', 'err');
      return;
    }
    if (!effectiveBusId) {
      onNotify('Crea primero al menos 1 bus activo antes de crear choferes.', 'err');
      return;
    }
    if (driverName.trim().length < 2) {
      onNotify('Escribe el nombre del chofer (mínimo 2 caracteres).', 'err');
      return;
    }
    if (passwordMode === 'custom' && customPassword.trim().length < 8) {
      onNotify('La contraseña personalizada debe tener al menos 8 caracteres.', 'err');
      return;
    }
    if (activeDriversForSelectedBus.length >= maxChoferesPorBus) {
      onNotify(
        `Este bus ya alcanzó el máximo configurado (${maxChoferesPorBus} choferes activos por bus).`,
        'err'
      );
      return;
    }

    setCreating(true);
    try {
      const cleanName = driverName.trim();
      const res = await createChoferAccount({
        busId: effectiveBusId,
        nombre: cleanName,
        customPassword: passwordMode === 'custom' ? customPassword.trim() : undefined,
      });
      const plate = activeBuses.find((b) => b.id === effectiveBusId)?.plate;
      setCreateModalOpen(false);
      setCredentialCard({
        title: `Chofer creado: ${cleanName}`,
        username: res.username,
        password: res.tempPassword,
        plate,
        driverName: cleanName,
      });
      setDriverName('');
      setCustomPassword('');
      onNotify(`Usuario ${res.username} creado correctamente.`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo crear el chofer.', 'err');
    } finally {
      setCreating(false);
    }
  };

  const handleResetPassword = async (grant: AccessGrant) => {
    const targetUid = grant.uid || grant.id;
    if (!isOnline) {
      onNotify('Necesitas conexión para restablecer la contraseña.', 'err');
      return;
    }
    setBusyUid(targetUid);
    try {
      const res = await resetChoferPassword(targetUid);
      const plate = activeBuses.find((b) => grant.allowedBusIds.includes(b.id))?.plate;
      setCredentialCard({
        title: `Nueva contraseña para ${grant.displayName}`,
        username: grant.username || res.username || grant.email.split('@')[0],
        password: res.tempPassword,
        plate,
        driverName: grant.displayName,
      });
      onNotify('Nueva clave temporal generada.', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo restablecer la clave.', 'err');
    } finally {
      setBusyUid(null);
    }
  };

  const handleSaveCustomPassword = async (grant: AccessGrant) => {
    const targetUid = grant.uid || grant.id;
    const cleanPass = newPassValue.trim();
    if (cleanPass.length < 8) {
      onNotify('La contraseña debe tener al menos 8 caracteres.', 'err');
      return;
    }
    setBusyUid(targetUid);
    try {
      await changeChoferPassword(targetUid, cleanPass);
      const plate = activeBuses.find((b) => grant.allowedBusIds.includes(b.id))?.plate;
      setChangingPassUid(null);
      setNewPassValue('');
      setCredentialCard({
        title: `Contraseña actualizada: ${grant.displayName}`,
        username: grant.username || grant.email.split('@')[0],
        password: cleanPass,
        plate,
        driverName: grant.displayName,
      });
      onNotify(`Contraseña actualizada para ${grant.displayName}.`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo cambiar la contraseña.', 'err');
    } finally {
      setBusyUid(null);
    }
  };

  const handleSaveReassign = async (grant: AccessGrant) => {
    const targetUid = grant.uid || grant.id;
    if (!reassignBusId) return;
    setBusyUid(targetUid);
    try {
      await reassignChoferBus(targetUid, reassignBusId);
      setReassignUid(null);
      onNotify(`Chofer ${grant.displayName} reasignado.`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo reasignar el bus.', 'err');
    } finally {
      setBusyUid(null);
    }
  };

  const handleToggleDisabled = async (grant: AccessGrant) => {
    const targetUid = grant.uid || grant.id;
    setBusyUid(targetUid);
    try {
      if (grant.active) {
        await disableChoferAccount(targetUid);
        onNotify(`Cuenta de ${grant.displayName} desactivada.`, 'info');
      } else {
        await reactivateChoferAccount(targetUid);
        onNotify(`Cuenta de ${grant.displayName} reactivada.`, 'ok');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo actualizar el estado.', 'err');
    } finally {
      setBusyUid(null);
    }
  };

  const handleDecommission = (grant: AccessGrant) => {
    const targetUid = grant.uid || grant.id;
    const exec = async () => {
      setBusyUid(targetUid);
      try {
        await decommissionChoferAccount(targetUid);
        onNotify(`${grant.displayName} dado de baja (registros preservados).`, 'info');
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'No se pudo dar de baja.', 'err');
      } finally {
        setBusyUid(null);
      }
    };
    if (onRequestConfirm) {
      onRequestConfirm({
        title: `Dar de baja a ${grant.displayName}`,
        description:
          'Se bloqueará su acceso al instante manteniendo el historial de escaneos y garitas intacto.',
        confirmLabel: 'Dar de baja',
        destructive: true,
        onConfirm: exec,
      });
    } else {
      void exec();
    }
  };

  const handleDelete = (grant: AccessGrant) => {
    const targetUid = grant.uid || grant.id;
    const exec = async () => {
      setBusyUid(targetUid);
      try {
        await deleteChoferAccount(targetUid);
        onNotify(`Cuenta ${grant.username || grant.displayName} eliminada.`, 'info');
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'No se pudo eliminar.', 'err');
      } finally {
        setBusyUid(null);
      }
    };
    if (onRequestConfirm) {
      onRequestConfirm({
        title: `Eliminar cuenta de ${grant.displayName}`,
        description:
          'Esta acción elimina las credenciales del chofer. Los registros históricos de viajes no se borran.',
        confirmLabel: 'Eliminar cuenta',
        destructive: true,
        onConfirm: exec,
      });
    } else {
      void exec();
    }
  };

  const copyCredentials = async () => {
    if (!credentialCard) return;
    try {
      await navigator.clipboard.writeText(buildCredentialShareText(credentialCard));
      onNotify('Usuario, contraseña y enlace copiados al portapapeles.', 'ok');
    } catch {
      onNotify('No se pudo copiar al portapapeles.', 'err');
    }
  };

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-2xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shrink-0">
            <Users className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-extrabold text-zinc-950">
              Mis choferes ({choferGrants.filter((g) => g.status !== 'BAJA').length})
            </h3>
            <p className="text-xs text-zinc-500">
              Máximo {maxChoferesPorBus} chofer(es) activos por bus. Ingresan en &quot;Soy chofer&quot; sin correo personal.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleOpenCreateModal}
          disabled={!isOnline || activeBuses.length === 0}
          className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50 shrink-0"
        >
          <UserPlus className="h-4 w-4" />
          <span>Crear chofer</span>
        </button>
      </div>

      {activeBuses.length === 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          Primero registra al menos 1 bus activo en &quot;Mis buses&quot; para poder crear cuentas de chofer.
        </div>
      )}

      {/* Drivers list */}
      {choferGrants.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50 px-4 py-6 text-center text-xs text-zinc-500">
          Aún no has creado cuentas de choferes. Toca &quot;Crear chofer&quot; para generar su usuario y clave.
        </div>
      ) : (
        <div className="space-y-2.5">
          {choferGrants.map((grant) => {
            const targetUid = grant.uid || grant.id;
            const isBusy = busyUid === targetUid;
            const assignedBus = buses.find((b) => grant.allowedBusIds.includes(b.id));
            const statusLabel =
              grant.status === 'BAJA'
                ? 'De baja'
                : grant.active
                ? 'Activo'
                : 'Desactivado';
            const statusCls =
              grant.status === 'BAJA'
                ? 'border-zinc-300 bg-zinc-100 text-zinc-600'
                : grant.active
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-amber-300 bg-amber-50 text-amber-800';

            return (
              <div
                key={grant.id}
                className="rounded-xl border border-zinc-200 bg-white p-3.5 space-y-2.5"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-zinc-950">
                        {grant.displayName}
                      </span>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[10px] font-extrabold ${statusCls}`}
                      >
                        {statusLabel}
                      </span>
                      {assignedBus && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-zinc-900 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                          <Bus className="h-3 w-3" />
                          <span>{assignedBus.plate}</span>
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-zinc-600">
                      <span className="font-mono">
                        Usuario: <strong className="text-zinc-900">{grant.username || grant.email.split('@')[0]}</strong>
                      </span>
                      <span className="inline-flex items-center gap-1 text-zinc-500">
                        <Clock className="h-3 w-3" />
                        <span>Último acceso: {formatLastAccess(grant.lastAccessAtMs)}</span>
                      </span>
                    </div>
                  </div>

                  {grant.status !== 'BAJA' && (
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleResetPassword(grant)}
                        className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs font-bold text-zinc-800 hover:bg-zinc-50 disabled:opacity-50"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Restablecer clave</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setChangingPassUid((p) => (p === targetUid ? null : targetUid));
                          setNewPassValue('');
                        }}
                        className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs font-bold text-zinc-800 hover:bg-zinc-50 disabled:opacity-50"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        <span>Escribir clave</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setReassignUid((p) => (p === targetUid ? null : targetUid));
                          setReassignBusId(grant.allowedBusIds[0] || activeBuses[0]?.id || '');
                        }}
                        className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs font-bold text-zinc-800 hover:bg-zinc-50 disabled:opacity-50"
                      >
                        <Bus className="h-3.5 w-3.5" />
                        <span>Cambiar de bus</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleDisabled(grant)}
                        className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                      >
                        {grant.active ? (
                          <>
                            <PauseCircle className="h-3.5 w-3.5" />
                            <span>Desactivar</span>
                          </>
                        ) : (
                          <>
                            <PlayCircle className="h-3.5 w-3.5" />
                            <span>Reactivar</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDecommission(grant)}
                        className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2.5 text-xs font-bold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                      >
                        <UserMinus className="h-3.5 w-3.5" />
                        <span>Dar de baja</span>
                      </button>
                    </div>
                  )}

                  {grant.status === 'BAJA' && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDelete(grant)}
                        className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-3 text-xs font-bold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Eliminar</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Inline change password */}
                {changingPassUid === targetUid && (
                  <div className="rounded-xl border border-zinc-300 bg-zinc-50 p-3 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      minLength={8}
                      value={newPassValue}
                      onChange={(e) => setNewPassValue(e.target.value)}
                      placeholder="Nueva contraseña (mín. 8 caracteres)"
                      className="min-h-[38px] flex-1 min-w-[200px] rounded-lg border border-zinc-300 bg-white px-3 text-xs"
                    />
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleSaveCustomPassword(grant)}
                      className="min-h-[38px] inline-flex items-center gap-1 rounded-lg bg-zinc-950 px-3 text-xs font-bold text-white"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Guardar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setChangingPassUid(null)}
                      className="min-h-[38px] rounded-lg border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-700"
                    >
                      Cancelar
                    </button>
                  </div>
                )}

                {/* Inline reassign bus */}
                {reassignUid === targetUid && (
                  <div className="rounded-xl border border-zinc-300 bg-zinc-50 p-3 flex flex-wrap items-center gap-2">
                    <select
                      value={reassignBusId}
                      onChange={(e) => setReassignBusId(e.target.value)}
                      className="min-h-[38px] flex-1 min-w-[200px] rounded-lg border border-zinc-300 bg-white px-3 text-xs font-semibold"
                    >
                      {activeBuses.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.plate} · {b.route}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleSaveReassign(grant)}
                      className="min-h-[38px] inline-flex items-center gap-1 rounded-lg bg-zinc-950 px-3 text-xs font-bold text-white"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Reasignar bus</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setReassignUid(null)}
                      className="min-h-[38px] rounded-lg border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-700"
                    >
                      Cancelar
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Crear chofer */}
      <Modal
        open={createModalOpen}
        title="Crear chofer"
        subtitle="El chofer solo verá la unidad que selecciones."
        onClose={() => setCreateModalOpen(false)}
      >
        <form onSubmit={handleCreateChofer} className="space-y-4">
          <Field label="Bus asignado">
            <SelectInput
              value={effectiveBusId}
              onChange={(e) => setSelectedBusId(e.target.value)}
            >
              {activeBuses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.plate} · {b.route}
                </option>
              ))}
            </SelectInput>
          </Field>

          <Field label="Nombre o alias del chofer">
            <TextInput
              type="text"
              required
              minLength={2}
              maxLength={60}
              value={driverName}
              onChange={(e) => setDriverName(e.target.value)}
              placeholder="Ej. Juan Pérez"
            />
          </Field>

          <div className="space-y-2">
            <span className="block text-xs font-bold text-zinc-700">Contraseña de ingreso</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setPasswordMode('auto');
                  setCustomPassword('');
                }}
                className={`min-h-[42px] rounded-xl border px-3 text-xs font-bold ${
                  passwordMode === 'auto'
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                    : 'border-zinc-300 bg-white text-zinc-700'
                }`}
              >
                Generar automática
              </button>
              <button
                type="button"
                onClick={() => setPasswordMode('custom')}
                className={`min-h-[42px] rounded-xl border px-3 text-xs font-bold ${
                  passwordMode === 'custom'
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                    : 'border-zinc-300 bg-white text-zinc-700'
                }`}
              >
                Escribir contraseña
              </button>
            </div>
            {passwordMode === 'custom' && (
              <TextInput
                type="text"
                required
                minLength={8}
                maxLength={60}
                value={customPassword}
                onChange={(e) => setCustomPassword(e.target.value)}
                placeholder="Mínimo 8 caracteres"
              />
            )}
          </div>

          {activeDriversForSelectedBus.length >= maxChoferesPorBus && effectiveBusId && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>
                Este bus ya alcanzó {activeDriversForSelectedBus.length}/{maxChoferesPorBus}{' '}
                chofer(es) activos. Sube el límite en &quot;Control de cuentas por bus&quot; o da de
                baja a uno.
              </span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setCreateModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={creating || !effectiveBusId}>
              <UserPlus className="h-4 w-4" />
              <span>{creating ? 'Creando...' : 'Generar credenciales'}</span>
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Credenciales mostradas UNA SOLA VEZ (Copiar + Enviar por WhatsApp) */}
      <Modal
        open={Boolean(credentialCard)}
        title={credentialCard?.title || 'Credenciales del chofer'}
        subtitle="Guarda o envía estos datos ahora: la contraseña no volverá a mostrarse."
        onClose={() => setCredentialCard(null)}
      >
        {credentialCard && (
          <div className="space-y-4">
            <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-4 font-mono text-xs sm:text-sm space-y-1.5 text-zinc-900">
              {credentialCard.plate && (
                <div>
                  <span className="text-zinc-500">Bus asignado:</span>{' '}
                  <strong className="text-zinc-950">{credentialCard.plate}</strong>
                </div>
              )}
              <div>
                <span className="text-zinc-500">Usuario:</span>{' '}
                <strong className="text-zinc-950">{credentialCard.username}</strong>
              </div>
              <div>
                <span className="text-zinc-500">Contraseña:</span>{' '}
                <strong className="text-emerald-700">{credentialCard.password}</strong>
              </div>
              <div className="text-[11px] text-zinc-600 break-all pt-1">
                Enlace: {resolvedAppLink}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void copyCredentials()}
                className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-zinc-950 px-4 text-xs font-extrabold text-white hover:bg-zinc-800"
              >
                <Copy className="h-4 w-4" />
                <span>Copiar</span>
              </button>

              <a
                href={buildWhatsappUrl('', buildCredentialShareText(credentialCard))}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-extrabold text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-4 w-4" />
                <span>Enviar por WhatsApp</span>
              </a>
            </div>

            <div className="flex justify-end">
              <Button variant="secondary" onClick={() => setCredentialCard(null)}>
                Listo
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </section>
  );
};
