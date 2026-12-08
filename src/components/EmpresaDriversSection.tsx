import React, {useMemo, useState} from 'react';
import {
  AlertCircle,
  Bus,
  CheckCircle2,
  Copy,
  KeyRound,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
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
  const [selectedBusId, setSelectedBusId] = useState<string>(() => activeBuses[0]?.id || '');
  const [driverName, setDriverName] = useState('');
  const [customPassword, setCustomPassword] = useState('');
  const [creating, setCreating] = useState(false);
  const [busyUid, setBusyUid] = useState<string | null>(null);

  // One-time credential card after creation or reset
  const [credentialCard, setCredentialCard] = useState<{
    title: string;
    username: string;
    password: string;
    plate?: string;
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
    if (customPassword.trim() && customPassword.trim().length < 8) {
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
      const res = await createChoferAccount({
        busId: effectiveBusId,
        nombre: driverName.trim(),
        customPassword: customPassword.trim() || undefined,
      });
      const plate = activeBuses.find((b) => b.id === effectiveBusId)?.plate;
      setCredentialCard({
        title: `Chofer creado: ${driverName.trim()}`,
        username: res.username,
        password: res.tempPassword,
        plate,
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
        title: `Nueva clave temporal: ${grant.displayName}`,
        username: grant.username || res.username || grant.email,
        password: res.tempPassword,
        plate,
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
    if (newPassValue.trim().length < 8) {
      onNotify('La contraseña debe tener al menos 8 caracteres.', 'err');
      return;
    }
    setBusyUid(targetUid);
    try {
      await changeChoferPassword(targetUid, newPassValue.trim());
      setChangingPassUid(null);
      setNewPassValue('');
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
    const appLink = sharedAppUrl || window.location.origin;
    const msg = [
      `KRONOS - Acceso Chofer${credentialCard.plate ? ` (Bus ${credentialCard.plate})` : ''}`,
      `Usuario: ${credentialCard.username}`,
      `Contraseña: ${credentialCard.password}`,
      `Ingresa en: ${appLink}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(msg);
      onNotify('Credenciales copiadas al portapapeles.', 'ok');
    } catch {
      onNotify('No se pudo copiar al portapapeles.', 'err');
    }
  };

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-2xs space-y-4">
      <div className="flex items-start gap-2.5">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shrink-0">
          <Users className="h-5 w-5" />
        </div>
        <div>
          <h3 className="text-base font-extrabold text-zinc-950">
            Cuentas de Choferes ({choferGrants.filter((g) => g.status !== 'BAJA').length})
          </h3>
          <p className="text-xs text-zinc-500">
            Crea usuarios de chofer por bus (máximo {maxChoferesPorBus} activos por bus). El chofer entra en la pestaña &quot;Soy chofer&quot; sin correo personal.
          </p>
        </div>
      </div>

      {credentialCard && (
        <div className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h4 className="text-sm font-extrabold text-amber-950">{credentialCard.title}</h4>
              <p className="text-xs text-amber-900">
                Copia y entrega estos datos al chofer. La contraseña no vuelve a mostrarse.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCredentialCard(null)}
              className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg text-amber-900 hover:bg-amber-200/70"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="rounded-xl border border-amber-300 bg-white p-3 font-mono text-xs text-zinc-900 space-y-1">
            <div>
              <span className="text-zinc-500">Usuario:</span>{' '}
              <strong className="text-zinc-950">{credentialCard.username}</strong>
            </div>
            <div>
              <span className="text-zinc-500">Contraseña:</span>{' '}
              <strong className="text-emerald-700">{credentialCard.password}</strong>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void copyCredentials()}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-3.5 text-xs font-bold text-white hover:bg-zinc-800"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>Copiar usuario y contraseña</span>
          </button>
        </div>
      )}

      {/* Create Chofer Form */}
      <form
        onSubmit={handleCreateChofer}
        className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 space-y-3"
      >
        <div className="text-xs font-extrabold text-zinc-900 flex items-center gap-1.5">
          <UserPlus className="h-4 w-4 text-emerald-600" />
          <span>Nuevo chofer</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <label className="block">
            <span className="text-[11px] font-bold text-zinc-600">Bus asignado</span>
            <select
              value={effectiveBusId}
              onChange={(e) => setSelectedBusId(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 text-sm font-semibold text-zinc-900"
            >
              {activeBuses.length === 0 ? (
                <option value="">Sin buses activos</option>
              ) : (
                activeBuses.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.plate} · {b.route}
                  </option>
                ))
              )}
            </select>
          </label>

          <label className="block">
            <span className="text-[11px] font-bold text-zinc-600">Nombre del chofer</span>
            <input
              type="text"
              required
              minLength={2}
              maxLength={60}
              value={driverName}
              onChange={(e) => setDriverName(e.target.value)}
              placeholder="Ej. Juan Pérez"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 text-sm text-zinc-900"
            />
          </label>

          <label className="block">
            <span className="text-[11px] font-bold text-zinc-600">Contraseña (opcional)</span>
            <input
              type="text"
              minLength={8}
              maxLength={60}
              value={customPassword}
              onChange={(e) => setCustomPassword(e.target.value)}
              placeholder="Dejar vacío para generar clave"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 text-sm text-zinc-900"
            />
          </label>
        </div>

        {activeDriversForSelectedBus.length >= maxChoferesPorBus && effectiveBusId && (
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-800">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>
              Este bus tiene {activeDriversForSelectedBus.length}/{maxChoferesPorBus} choferes activos.
              Sube el máximo por bus o da de baja a uno para crear otro.
            </span>
          </div>
        )}

        <button
          type="submit"
          disabled={creating || !isOnline || !effectiveBusId}
          className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          <UserPlus className="h-4 w-4" />
          <span>{creating ? 'Creando usuario...' : 'Crear usuario chofer'}</span>
        </button>
      </form>

      {/* Drivers list */}
      {choferGrants.length === 0 ? (
        <p className="text-xs text-zinc-500 text-center py-3">
          Aún no has creado cuentas de choferes.
        </p>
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
                    <div className="text-xs text-zinc-600 font-mono mt-0.5">
                      Usuario: <strong>{grant.username || grant.email.split('@')[0]}</strong>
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
                        <span>Reset clave</span>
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
                        <span>Cambiar clave</span>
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
                        <span>Cambiar bus</span>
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
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDelete(grant)}
                      className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-3 text-xs font-bold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Eliminar</span>
                    </button>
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
    </section>
  );
};
