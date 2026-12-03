import React from 'react';
import type {User} from 'firebase/auth';
import {
  Check,
  ChevronDown,
  Copy,
  KeyRound,
  Lock,
  MessageCircle,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {deleteDriverInvite, removeAccessGrant} from '../services/firebaseDb';
import type {
  AccessGrant,
  BusUnit,
  CompanyLicense,
  DriverInvite,
  PaymentOperationType,
  PlanQuotaStatus,
  PricingPackage,
} from '../types';
import {getRoleShareUrl} from '../utils/appUrls';

interface EmpresaDriversSectionProps {
  user: User;
  effectiveCompany: CompanyLicense;
  companyName: string;
  buses: BusUnit[];
  driverInvites: DriverInvite[];
  companyConductoresGrants: AccessGrant[];
  accessGrants: AccessGrant[];
  activeDriverSeats: number;
  quotaStatus: PlanQuotaStatus;
  isOnline: boolean;
  baseAppUrl: string;
  open: boolean;
  onToggleOpen: () => void;
  driverName: string;
  driverEmail: string;
  driverDni: string;
  driverLicenseNo: string;
  driverPhone: string;
  selectedBusId: string;
  savingDriver: boolean;
  copiedCode: string | null;
  onChangeDriverName: (val: string) => void;
  onChangeDriverEmail: (val: string) => void;
  onChangeDriverDni: (val: string) => void;
  onChangeDriverLicenseNo: (val: string) => void;
  onChangeDriverPhone: (val: string) => void;
  onChangeSelectedBusId: (val: string) => void;
  onSubmitDriver: (e: React.FormEvent) => void;
  onCopyInvite: (invite: DriverInvite) => void;
  onOpenReportPayment: (
    extraBuses?: number,
    opType?: PaymentOperationType,
    initialPkg?: PricingPackage | null
  ) => void;
  onOpenPackagesSettings?: () => void;
}

export const EmpresaDriversSection: React.FC<EmpresaDriversSectionProps> = ({
  user,
  effectiveCompany,
  companyName,
  buses,
  driverInvites,
  companyConductoresGrants,
  accessGrants,
  activeDriverSeats,
  quotaStatus,
  isOnline,
  baseAppUrl,
  open,
  onToggleOpen,
  driverName,
  driverEmail,
  driverDni,
  driverLicenseNo,
  driverPhone,
  selectedBusId,
  savingDriver,
  copiedCode,
  onChangeDriverName,
  onChangeDriverEmail,
  onChangeDriverDni,
  onChangeDriverLicenseNo,
  onChangeDriverPhone,
  onChangeSelectedBusId,
  onSubmitDriver,
  onCopyInvite,
  onOpenReportPayment,
  onOpenPackagesSettings,
}) => {
  const buildWhatsappHref = (invite: DriverInvite) => {
    const phoneDigits = (invite.driverPhone || '').replace(/\D/g, '');
    const waPhone =
      phoneDigits.length === 9 && phoneDigits.startsWith('9') ? `51${phoneDigits}` : phoneDigits;
    const directUrl = getRoleShareUrl(baseAppUrl, 'chofer', invite.inviteCode);
    const msg = encodeURIComponent(
      `Hola ${invite.driverName}, aquí tienes tu acceso a KRONOS (${companyName}) para el bus ${invite.busPlate}:\n1. Entra aquí (tu código *${invite.inviteCode}* ya va listo): ${directUrl}\n2. Toca "Validar código con Google" o usa tu correo.`
    );
    return waPhone ? `https://wa.me/${waPhone}?text=${msg}` : `https://wa.me/?text=${msg}`;
  };

  return (
    <div className="kronos-surface rounded-2xl border border-zinc-300 overflow-hidden">
      <button
        type="button"
        onClick={onToggleOpen}
        aria-expanded={open}
        className="w-full min-h-[64px] p-4 sm:p-5 flex items-center justify-between gap-3 text-left hover:bg-zinc-50/80 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-emerald-400">
            <UserPlus className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold text-zinc-950">Registrar conductores</h2>
              <span
                className={`px-2.5 py-0.5 rounded-md text-xs font-extrabold tabular-nums ${
                  quotaStatus.activeUsers >= quotaStatus.allowedUsers
                    ? 'bg-amber-100 text-amber-900'
                    : 'bg-emerald-100 text-emerald-900'
                }`}
              >
                {activeDriverSeats} de {Math.max(0, quotaStatus.allowedUsers - 1)} choferes ·{' '}
                {quotaStatus.activeUsers}/{quotaStatus.allowedUsers} usuarios
              </span>
            </div>
            <p className="text-sm text-zinc-600 truncate">
              1 cuenta dueño + {quotaStatus.allowedBuses} buses permitidos.
            </p>
          </div>
        </div>
        <ChevronDown
          className={`h-5 w-5 text-zinc-600 shrink-0 transition-transform duration-300 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      <div
        className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="overflow-hidden">
          <div className="px-4 sm:px-5 pb-5 pt-2 space-y-4 border-t border-zinc-200">
            {(!quotaStatus.active || !quotaStatus.canAddUser) && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 flex flex-wrap items-center justify-between gap-3 text-sm text-amber-950">
                <div className="flex items-start gap-2">
                  <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-1" />
                  <div>
                    <p className="font-extrabold">
                      {!quotaStatus.active
                        ? 'Plan vencido: registro de conductores bloqueado.'
                        : `Límite de usuarios alcanzado (${quotaStatus.activeUsers} de ${quotaStatus.allowedUsers}).`}
                    </p>
                    <p className="text-xs text-amber-800 mt-0.5">
                      Agrega más unidades o mejora tu plan para habilitar más conductores.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenReportPayment(quotaStatus.extraBuses + 1, 'buses_extra')}
                    className="min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 text-sm font-extrabold text-white"
                  >
                    Agregar más unidades
                  </button>
                  {onOpenPackagesSettings && (
                    <button
                      type="button"
                      onClick={onOpenPackagesSettings}
                      className="min-h-[48px] rounded-xl border border-amber-400 bg-white hover:bg-amber-100 px-4 text-sm font-extrabold text-amber-950"
                    >
                      Mejorar plan
                    </button>
                  )}
                </div>
              </div>
            )}

            <form
              onSubmit={onSubmitDriver}
              className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-1"
            >
              <label className="sm:col-span-4 block">
                <span className="text-xs font-bold text-zinc-700">Nombre del Conductor *</span>
                <input
                  type="text"
                  required
                  value={driverName}
                  onChange={(e) => onChangeDriverName(e.target.value)}
                  placeholder="Ej. Juan Pérez Quispe"
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-zinc-300 bg-white px-3 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </label>

              <label className="sm:col-span-4 block">
                <span className="text-xs font-bold text-zinc-700">
                  Correo de Acceso (Opcional)
                </span>
                <input
                  type="email"
                  value={driverEmail}
                  onChange={(e) => onChangeDriverEmail(e.target.value)}
                  placeholder="conductor@gmail.com"
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-zinc-300 bg-white px-3 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </label>

              <label className="sm:col-span-4 block">
                <span className="text-xs font-bold text-zinc-700">Bus Asignado *</span>
                <select
                  value={selectedBusId}
                  onChange={(e) => onChangeSelectedBusId(e.target.value)}
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-zinc-300 bg-white px-3 text-sm font-bold text-zinc-900 focus:border-zinc-900 focus:outline-none"
                >
                  {buses.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.plate} · {b.route}
                    </option>
                  ))}
                </select>
              </label>

              <label className="sm:col-span-3 block">
                <span className="text-xs font-bold text-zinc-700">DNI (Opcional)</span>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={8}
                  value={driverDni}
                  onChange={(e) => onChangeDriverDni(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  placeholder="45678912"
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </label>

              <label className="sm:col-span-3 block">
                <span className="text-xs font-bold text-zinc-700">N° Brevete / Lic.</span>
                <input
                  type="text"
                  maxLength={24}
                  value={driverLicenseNo}
                  onChange={(e) => onChangeDriverLicenseNo(e.target.value)}
                  placeholder="Q45678912"
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-sm uppercase text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </label>

              <label className="sm:col-span-3 block">
                <span className="text-xs font-bold text-zinc-700">Celular / WhatsApp</span>
                <input
                  type="tel"
                  maxLength={18}
                  value={driverPhone}
                  onChange={(e) => onChangeDriverPhone(e.target.value)}
                  placeholder="987654321"
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </label>

              <div className="sm:col-span-3 flex items-end">
                <button
                  type="submit"
                  disabled={savingDriver || !quotaStatus.canAddUser}
                  className="min-h-[48px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <UserPlus className="h-4 w-4" />
                  <span>{savingDriver ? 'Registrando...' : 'Registrar Conductor'}</span>
                </button>
              </div>
            </form>

            <div className="space-y-2 pt-2 border-t border-zinc-200">
              <div className="flex items-center justify-between text-sm font-bold text-zinc-700">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-zinc-500" />
                  <span>Conductores y Claves Activas ({driverInvites.length})</span>
                </span>
              </div>

              {driverInvites.length === 0 && companyConductoresGrants.length === 0 ? (
                <p className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50 px-4 py-4 text-center text-sm text-zinc-500">
                  Aún no has registrado conductores. Completa los datos arriba para crear el primero.
                </p>
              ) : (
                <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white overflow-hidden">
                  {driverInvites.map((inv) => (
                    <div
                      key={inv.inviteCode}
                      className="p-3.5 flex flex-wrap items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-extrabold text-zinc-950">
                            {inv.driverName}
                          </span>
                          <span className="font-mono rounded bg-zinc-900 px-2 py-0.5 text-xs font-bold text-white">
                            {inv.busPlate}
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono rounded bg-amber-100 px-2 py-0.5 text-xs font-extrabold text-amber-950">
                            <KeyRound className="h-3 w-3" />
                            <span>{inv.inviteCode}</span>
                          </span>
                          <span
                            className={`rounded px-2 py-0.5 text-xs font-extrabold ${
                              inv.status === 'CLAIMED'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-zinc-100 text-zinc-700'
                            }`}
                          >
                            {inv.status === 'CLAIMED' ? 'VINCULADO' : 'PENDIENTE'}
                          </span>
                        </div>
                        <div className="text-xs text-zinc-600 flex flex-wrap gap-x-3">
                          {inv.claimedByEmail || inv.expectedEmail ? (
                            <span className="font-mono">
                              Correo: {inv.claimedByEmail || inv.expectedEmail}
                            </span>
                          ) : null}
                          {inv.driverDni && <span className="font-mono">DNI: {inv.driverDni}</span>}
                          {inv.driverLicense && (
                            <span className="font-mono">Lic: {inv.driverLicense}</span>
                          )}
                          {inv.driverPhone && (
                            <span className="font-mono">Tel: {inv.driverPhone}</span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void onCopyInvite(inv)}
                          className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                        >
                          {copiedCode === inv.inviteCode ? (
                            <Check className="h-4 w-4 text-emerald-600" />
                          ) : (
                            <Copy className="h-4 w-4" />
                          )}
                          <span>{copiedCode === inv.inviteCode ? 'Copiado' : 'Copiar'}</span>
                        </button>
                        <a
                          href={buildWhatsappHref(inv)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700"
                        >
                          <MessageCircle className="h-4 w-4" />
                          <span>WhatsApp</span>
                        </a>
                        {isOnline && (
                          <button
                            type="button"
                            onClick={() => void deleteDriverInvite(inv.inviteCode)}
                            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-red-200 bg-red-50 px-2.5 text-red-700 hover:bg-red-100"
                            title="Eliminar invitación"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}

                  {companyConductoresGrants
                    .filter(
                      (g) =>
                        !driverInvites.some(
                          (i) =>
                            (i.claimedByEmail || '').toLowerCase() === g.email.toLowerCase() ||
                            (i.expectedEmail || '').toLowerCase() === g.email.toLowerCase()
                        )
                    )
                    .map((grant) => (
                      <div
                        key={grant.id}
                        className="p-3.5 flex flex-wrap items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-extrabold text-zinc-950">
                            {grant.displayName}
                          </div>
                          <div className="font-mono text-xs text-zinc-600">{grant.email}</div>
                        </div>
                        {isOnline && (
                          <button
                            type="button"
                            onClick={() =>
                              void removeAccessGrant(
                                user.uid,
                                grant.id,
                                buses,
                                accessGrants,
                                undefined,
                                effectiveCompany
                              )
                            }
                            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 text-xs font-bold text-red-700 hover:bg-red-100"
                          >
                            <Trash2 className="h-4 w-4" />
                            <span>Revocar</span>
                          </button>
                        )}
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
