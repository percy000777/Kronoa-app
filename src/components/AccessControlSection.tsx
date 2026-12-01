import React, {useEffect, useState} from 'react';
import {
  Check,
  Copy,
  Crown,
  Edit2,
  KeyRound,
  Lock,
  MessageCircle,
  Send,
  Shield,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
} from 'lucide-react';
import type {
  AccessGrant,
  BusUnit,
  CompanyLicense,
  DriverInvite,
  OwnerDesignation,
  UserRole,
} from '../types';
import {getPublicShareUrl, getRoleShareUrl} from '../utils/appUrls';

interface AccessControlSectionProps {
  grants: AccessGrant[];
  driverInvites?: DriverInvite[];
  buses: BusUnit[];
  adminEmail: string;
  sharedAppUrl?: string;
  customPublicUrl?: string;
  isCreator: boolean;
  activeCompany?: CompanyLicense | null;
  ownerDesignation: OwnerDesignation | null;
  onSaveOwnerDesignation: (ownerEmail: string, ownerName: string) => Promise<void>;
  onClearOwnerDesignation: () => Promise<void>;
  onSaveGrant: (grant: Omit<AccessGrant, 'id' | 'ownerUid'>) => Promise<void>;
  onDeleteGrant: (grant: AccessGrant) => void;
  onCreateDriverInvite?: (
    bus: BusUnit,
    driverName: string,
    expectedEmail?: string
  ) => Promise<DriverInvite>;
  onDeleteDriverInvite?: (inviteCode: string) => Promise<void>;
}

export const AccessControlSection: React.FC<AccessControlSectionProps> = ({
  grants,
  driverInvites = [],
  buses,
  adminEmail,
  sharedAppUrl,
  customPublicUrl,
  isCreator,
  activeCompany = null,
  ownerDesignation,
  onSaveOwnerDesignation,
  onClearOwnerDesignation,
  onSaveGrant,
  onDeleteGrant,
  onCreateDriverInvite,
  onDeleteDriverInvite,
}) => {
  // Designación exclusiva del Dueño (solo editable por el Creador)
  const [ownerEmailInput, setOwnerEmailInput] = useState(ownerDesignation?.ownerEmail || '');
  const [ownerNameInput, setOwnerNameInput] = useState(ownerDesignation?.ownerName || '');
  const [savingOwner, setSavingOwner] = useState(false);
  const [ownerMsg, setOwnerMsg] = useState<{ok: boolean; text: string} | null>(null);

  useEffect(() => {
    setOwnerEmailInput(ownerDesignation?.ownerEmail || '');
    setOwnerNameInput(ownerDesignation?.ownerName || '');
  }, [ownerDesignation?.ownerEmail, ownerDesignation?.ownerName]);

  // Clave rápida por bus para Choferes (1 bus por clave)
  const [quickBusId, setQuickBusId] = useState(buses[0]?.id || '');
  const [quickDriverName, setQuickDriverName] = useState(buses[0]?.driverName || '');
  const [quickDriverEmail, setQuickDriverEmail] = useState('');
  const [creatingDriverKey, setCreatingDriverKey] = useState(false);
  const [driverKeyErr, setDriverKeyErr] = useState<string | null>(null);
  const [latestCreatedInvite, setLatestCreatedInvite] = useState<DriverInvite | null>(null);
  const [copiedDriverCode, setCopiedDriverCode] = useState<string | null>(null);

  useEffect(() => {
    if (buses.length > 0 && !buses.some((b) => b.id === quickBusId)) {
      setQuickBusId(buses[0].id);
      setQuickDriverName(buses[0].driverName || '');
    }
  }, [buses, quickBusId]);

  // Múltiples administradores limitados y choferes (uso restringido)
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<'supervisor' | 'chofer'>('supervisor');
  const [canScan, setCanScan] = useState(true);
  const [canViewControl, setCanViewControl] = useState(true);
  const [canExportGarita, setCanExportGarita] = useState(true);
  const [canSendWhatsapp, setCanSendWhatsapp] = useState(true);
  const [canEditRoster, setCanEditRoster] = useState(true);
  const [canManageBuses, setCanManageBuses] = useState(false);
  const [allBusesAccess, setAllBusesAccess] = useState(false);
  const [selectedBusIds, setSelectedBusIds] = useState<string[]>(
    buses[0] ? [buses[0].id] : []
  );
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const handleSaveOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCreator) return;
    setOwnerMsg(null);
    const cleanEmail = ownerEmailInput.trim().toLowerCase();
    const cleanName = ownerNameInput.trim();
    if (!cleanEmail.includes('@') || cleanEmail.length < 5) {
      setOwnerMsg({ok: false, text: 'Ingresa el correo Google exacto del Dueño.'});
      return;
    }
    if (!cleanName) {
      setOwnerMsg({ok: false, text: 'Ingresa el nombre del Dueño.'});
      return;
    }
    if (cleanEmail === adminEmail.toLowerCase()) {
      setOwnerMsg({
        ok: false,
        text: 'Tu correo ya es el del Creador con acceso 100% permanente.',
      });
      return;
    }
    setSavingOwner(true);
    try {
      await onSaveOwnerDesignation(cleanEmail, cleanName);
      setOwnerMsg({
        ok: true,
        text: `Dueño asignado: ${cleanName} (${cleanEmail}). Comparte acceso 100% total contigo.`,
      });
    } catch (error) {
      setOwnerMsg({
        ok: false,
        text: error instanceof Error ? error.message : 'No se pudo asignar el Dueño.',
      });
    } finally {
      setSavingOwner(false);
    }
  };

  const handleRemoveOwner = async () => {
    if (!isCreator || !ownerDesignation) return;
    setSavingOwner(true);
    setOwnerMsg(null);
    try {
      await onClearOwnerDesignation();
      setOwnerEmailInput('');
      setOwnerNameInput('');
      setOwnerMsg({ok: true, text: 'Designación de Dueño removida.'});
    } catch (error) {
      setOwnerMsg({
        ok: false,
        text: error instanceof Error ? error.message : 'No se pudo quitar la designación.',
      });
    } finally {
      setSavingOwner(false);
    }
  };

  const handleRolePreset = (nextRole: 'supervisor' | 'chofer') => {
    setRole(nextRole);
    if (nextRole === 'chofer') {
      // Chofer: estrictamente escaneo, control y garita PDF de su bus asignado (sin Config ni Guía)
      setCanScan(true);
      setCanViewControl(true);
      setCanExportGarita(true);
      setCanSendWhatsapp(false);
      setCanEditRoster(false);
      setCanManageBuses(false);
      setAllBusesAccess(false);
      if (selectedBusIds.length === 0 && buses[0]) {
        setSelectedBusIds([buses[0].id]);
      }
    } else {
      // Supervisor / Administrador Limitado: módulos operativos configurables
      setCanScan(true);
      setCanViewControl(true);
      setCanExportGarita(true);
      setCanSendWhatsapp(true);
      setCanEditRoster(true);
      setCanManageBuses(true);
      setAllBusesAccess(false);
      if (selectedBusIds.length === 0 && buses[0]) {
        setSelectedBusIds([buses[0].id]);
      }
    }
  };

  const handleEditExistingGrant = (g: AccessGrant) => {
    const targetRole = g.role === 'chofer' ? 'chofer' : 'supervisor';
    setEmail(g.email);
    setDisplayName(g.displayName);
    setRole(targetRole);
    setCanScan(g.canScan);
    setCanViewControl(g.canViewControl);
    setCanExportGarita(g.canExportGarita);
    setCanSendWhatsapp(targetRole === 'chofer' ? false : g.canSendWhatsapp);
    setCanEditRoster(targetRole === 'chofer' ? false : g.canEditRoster);
    setCanManageBuses(targetRole === 'chofer' ? false : g.canManageBuses);
    const isAll = !g.allowedBusIds || g.allowedBusIds.length === 0;
    setAllBusesAccess(isAll);
    setSelectedBusIds(isAll ? [] : g.allowedBusIds);
    setErr(null);
  };

  const toggleBus = (busId: string) => {
    setSelectedBusIds((prev) =>
      prev.includes(busId) ? prev.filter((id) => id !== busId) : [...prev, busId]
    );
  };

  const handleAddPerson = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail.includes('@') || cleanEmail.length < 5) {
      setErr('Ingresa el correo Google exacto de la persona.');
      return;
    }
    if (!displayName.trim()) {
      setErr('Ingresa el nombre o cargo de la persona.');
      return;
    }
    if (!allBusesAccess && selectedBusIds.length === 0) {
      setErr('Selecciona al menos un bus o marca "Todos los buses".');
      return;
    }
    setSaving(true);
    setErr(null);
    try {
      const normalizedRole: UserRole = role;
      const isDriver = normalizedRole === 'chofer';
      await onSaveGrant({
        email: cleanEmail,
        displayName: displayName.trim(),
        role: normalizedRole,
        active: true,
        canScan,
        canViewControl,
        canExportGarita,
        canSendWhatsapp: isDriver ? false : canSendWhatsapp,
        canEditRoster: isDriver ? false : canEditRoster,
        canManageBuses: isDriver ? false : canManageBuses,
        allowedBusIds: allBusesAccess ? [] : selectedBusIds,
        companyId: activeCompany?.id,
        companyOwnerEmail: activeCompany?.ownerEmail,
      });
      setEmail('');
      setDisplayName('');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'No se pudo guardar el permiso.');
    } finally {
      setSaving(false);
    }
  };

  const publicBaseUrl = getPublicShareUrl(sharedAppUrl, customPublicUrl);
  const driverPortalUrl = getRoleShareUrl(publicBaseUrl, 'chofer');

  const handleCopyInvite = async () => {
    const msg = `KRONOS Conductores — Control de Bus:\nIngresa con tu cuenta en este enlace exclusivo para conductores:\n${driverPortalUrl}`;
    try {
      await navigator.clipboard.writeText(msg);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2500);
    } catch {
      // ignore
    }
  };

  const buildDriverKeyMessage = (inv: DriverInvite) => {
    return `Hola ${inv.driverName}, aquí tienes tu clave de Conductor para KRONOS:\n• Empresa: ${inv.companyName}\n• Bus Asignado: ${inv.busPlate}\n• Clave de Conductor: ${inv.inviteCode}\n\n1. Abre este enlace para Conductores en Chrome o Safari: ${driverPortalUrl}\n2. Ingresa con tu cuenta.\n3. Selecciona "Conductor" e ingresa tu clave ${inv.inviteCode}.\n(Solo verás y podrás operar el bus ${inv.busPlate}.)`;
  };

  const handleCopyDriverInvite = async (inv: DriverInvite) => {
    try {
      await navigator.clipboard.writeText(buildDriverKeyMessage(inv));
      setCopiedDriverCode(inv.inviteCode);
      setTimeout(() => setCopiedDriverCode(null), 2400);
    } catch {
      // ignore
    }
  };

  const handleGenerateDriverInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateDriverInvite) return;
    setDriverKeyErr(null);
    const selectedBus = buses.find((b) => b.id === quickBusId) || buses[0];
    if (!selectedBus) {
      setDriverKeyErr('Primero registra al menos un bus en tu flota.');
      return;
    }
    const cleanName = quickDriverName.trim() || selectedBus.driverName || 'Conductor';
    setCreatingDriverKey(true);
    try {
      const created = await onCreateDriverInvite(
        selectedBus,
        cleanName,
        quickDriverEmail.trim().toLowerCase() || undefined
      );
      setLatestCreatedInvite(created);
      setQuickDriverEmail('');
    } catch (error) {
      setDriverKeyErr(
        error instanceof Error ? error.message : 'No se pudo generar la clave para este conductor.'
      );
    } finally {
      setCreatingDriverKey(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-5 overflow-hidden min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-slate-950">
            <Shield className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900">
              {isCreator
                ? 'Control KRONOS · Dueños, Claves y Conductores'
                : 'Mis Conductores, Supervisores y Claves de Bus'}
            </h2>
            <p className="text-xs text-slate-500 break-words">
              {isCreator ? (
                <>
                  Creador: <strong className="text-slate-800 break-all">{adminEmail}</strong>
                  {' · Cada empresa accede solo a sus buses; cada conductor solo a su bus asignado.'}
                </>
              ) : activeCompany ? (
                <>
                  Empresa: <strong className="text-slate-800">{activeCompany.companyName}</strong>
                  {' · Genera claves únicas para que cada conductor acceda solo a su bus.'}
                </>
              ) : (
                'Cada conductor accede únicamente a su bus asignado.'
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleCopyInvite}
          className="min-h-[40px] w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100"
        >
          {copiedInvite ? (
            <Check className="h-4 w-4 text-emerald-600" />
          ) : (
            <Copy className="h-4 w-4" />
          )}
          <span>{copiedInvite ? 'Link Conductores Copiado' : 'Copiar Link Conductores'}</span>
        </button>
      </div>

      {/* Bloque Claves Rápidas por Bus para Conductores */}
      {onCreateDriverInvite && (
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50/70 p-4 space-y-3 overflow-hidden min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-950">
              <KeyRound className="h-4 w-4 text-emerald-700 shrink-0" />
              <span>Generar Clave de Conductor por Bus (1 Bus = 1 Clave)</span>
            </div>
            <span className="rounded-md bg-emerald-800 px-2 py-0.5 text-[10px] font-bold text-white uppercase">
              Aislado por Bus
            </span>
          </div>

          <p className="text-xs text-emerald-950/90 leading-relaxed">
            Genera una clave única (<strong className="font-mono">DRXXXXXX</strong>) para enviar por
            WhatsApp o SMS a cada conductor. Al ingresar, ese conductor solo verá la información de{' '}
            <strong>su bus asignado</strong> ni acceso a otros buses o empresas.
          </p>

          <form onSubmit={handleGenerateDriverInvite} className="space-y-2.5">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
              <select
                value={quickBusId}
                onChange={(e) => {
                  const id = e.target.value;
                  setQuickBusId(id);
                  const found = buses.find((b) => b.id === id);
                  if (found) setQuickDriverName(found.driverName || '');
                }}
                disabled={buses.length === 0}
                className="sm:col-span-4 min-h-[42px] rounded-xl border border-emerald-300 bg-white px-3 text-xs font-bold text-slate-900 focus:border-emerald-700 focus:outline-none"
              >
                {buses.length === 0 ? (
                  <option value="">Primero crea un bus</option>
                ) : (
                  buses.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.plate} · {b.clientCompany}
                    </option>
                  ))
                )}
              </select>
              <input
                type="text"
                value={quickDriverName}
                onChange={(e) => setQuickDriverName(e.target.value)}
                placeholder="Nombre del conductor"
                className="sm:col-span-4 min-h-[42px] rounded-xl border border-emerald-300 bg-white px-3 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
              <input
                type="email"
                value={quickDriverEmail}
                onChange={(e) => setQuickDriverEmail(e.target.value)}
                placeholder="Gmail opcional (o cualquiera)"
                className="sm:col-span-4 min-h-[42px] rounded-xl border border-emerald-300 bg-white px-3 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={creatingDriverKey || buses.length === 0}
                className="min-h-[42px] w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <KeyRound className="h-4 w-4" />
                <span>{creatingDriverKey ? 'Generando Clave...' : 'Generar Clave Conductor'}</span>
              </button>
              {driverKeyErr && (
                <span className="text-xs font-semibold text-red-700">{driverKeyErr}</span>
              )}
            </div>
          </form>

          {latestCreatedInvite && (
            <div className="rounded-xl border border-emerald-400 bg-white p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-900">
                  Clave lista para{' '}
                  <span className="text-emerald-800">{latestCreatedInvite.driverName}</span> (Bus{' '}
                  <span className="font-mono">{latestCreatedInvite.busPlate}</span>):
                </div>
                <span className="font-mono text-sm font-extrabold tracking-wider rounded-lg bg-zinc-900 text-emerald-400 px-2.5 py-1">
                  {latestCreatedInvite.inviteCode}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleCopyDriverInvite(latestCreatedInvite)}
                  className="min-h-[38px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-100"
                >
                  {copiedDriverCode === latestCreatedInvite.inviteCode ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {copiedDriverCode === latestCreatedInvite.inviteCode
                      ? 'Mensaje Copiado'
                      : 'Copiar Invitación'}
                  </span>
                </button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(
                    buildDriverKeyMessage(latestCreatedInvite)
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[38px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>WhatsApp</span>
                </a>
                <a
                  href={`sms:?body=${encodeURIComponent(buildDriverKeyMessage(latestCreatedInvite))}`}
                  className="min-h-[38px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-zinc-800"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>SMS</span>
                </a>
              </div>
            </div>
          )}

          {driverInvites.length > 0 && (
            <div className="divide-y divide-emerald-200 rounded-xl border border-emerald-200 bg-white">
              {driverInvites.map((inv) => (
                <div
                  key={inv.inviteCode}
                  className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-extrabold text-zinc-900 bg-zinc-100 border border-zinc-300 rounded px-2 py-0.5">
                        {inv.inviteCode}
                      </span>
                      <span className="font-bold text-slate-900">{inv.busPlate}</span>
                      <span className="text-slate-600">· {inv.driverName}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                          inv.status === 'CLAIMED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {inv.status === 'CLAIMED' ? 'ENLAZADO' : 'PENDIENTE'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 break-all">
                      {inv.claimedByEmail
                        ? `Usada por: ${inv.claimedByEmail}`
                        : inv.expectedEmail
                        ? `Reservada para: ${inv.expectedEmail}`
                        : 'Lista para que tu conductor la active en su primer ingreso'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {inv.status === 'PENDING' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleCopyDriverInvite(inv)}
                          className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                        >
                          {copiedDriverCode === inv.inviteCode ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>{copiedDriverCode === inv.inviteCode ? 'Copiado' : 'Copiar'}</span>
                        </button>
                        <a
                          href={`https://wa.me/?text=${encodeURIComponent(
                            buildDriverKeyMessage(inv)
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span>WA</span>
                        </a>
                      </>
                    )}
                    {onDeleteDriverInvite && (
                      <button
                        type="button"
                        onClick={() => onDeleteDriverInvite(inv.inviteCode)}
                        className="min-h-[34px] rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                        title="Eliminar clave de conductor"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Bloque 1: Dueño Exclusivo (Solo visible para el Creador) */}
      {isCreator && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50/70 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-amber-950">
              <Crown className="h-4 w-4 text-amber-600 shrink-0" />
              <span>
                {ownerDesignation
                  ? 'Acceso Compartido: Creador + Dueño Designado'
                  : 'Modo Creador Absoluto'}
              </span>
            </div>
            <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-bold text-white uppercase">
              {ownerDesignation ? 'Creador + Dueño 100%' : 'Solo Creador 100%'}
            </span>
          </div>

          <p className="text-xs text-amber-950/90 leading-relaxed">
            Para autorizar cuentas Gmail o vender KRONOS a <strong>distintas empresas</strong> con
            acceso de 7 días y renovación directa con el proveedor, usa la pestaña{' '}
            <strong>Empresas</strong>. Cada empresa gestiona su flota en tiempo real y exporta sus
            reportes por WhatsApp, PDF y Excel.
          </p>

          <form onSubmit={handleSaveOwner} className="space-y-2.5">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
              <input
                type="email"
                value={ownerEmailInput}
                onChange={(e) => setOwnerEmailInput(e.target.value)}
                placeholder="Correo Google del Dueño (ej. dueno@gmail.com)"
                className="sm:col-span-5 min-h-[40px] rounded-xl border border-amber-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
              <input
                type="text"
                value={ownerNameInput}
                onChange={(e) => setOwnerNameInput(e.target.value)}
                placeholder="Nombre del Dueño"
                className="sm:col-span-4 min-h-[40px] rounded-xl border border-amber-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
              <div className="sm:col-span-3 flex gap-1.5">
                <button
                  type="submit"
                  disabled={savingOwner}
                  className="min-h-[40px] flex-1 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {savingOwner ? 'Guardando...' : ownerDesignation ? 'Actualizar Dueño' : 'Designar Dueño'}
                </button>
                {ownerDesignation && (
                  <button
                    type="button"
                    disabled={savingOwner}
                    onClick={handleRemoveOwner}
                    title="Quitar Dueño designado"
                    className="min-h-[40px] rounded-xl border border-red-300 bg-white px-2.5 text-xs font-bold text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
            {ownerMsg && (
              <p
                className={`text-xs font-semibold ${
                  ownerMsg.ok ? 'text-emerald-800' : 'text-red-700'
                }`}
              >
                {ownerMsg.text}
              </p>
            )}
          </form>
        </div>
      )}

      {/* Bloque 2: Formulario para autorizar posibles dueños limitados y conductores */}
      <form
        onSubmit={handleAddPerson}
        className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <UserPlus className="h-4 w-4 text-slate-800" />
            <span>Agregar Conductor o Supervisor Limitado</span>
          </div>
          <span className="text-[11px] font-medium text-slate-500">
            Conductores solo acceden a Escanear, Control y Garita · Suben datos en tiempo real
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="block">
            <span className="text-xs font-semibold text-slate-700">Correo Google del Usuario</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="conductor@gmail.com"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-slate-700">Nombre o Cargo</span>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Ej. Juan Pérez (Conductor Bus C4D)"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-slate-700">Nivel de Acceso</span>
            <select
              value={role}
              onChange={(e) => handleRolePreset(e.target.value as 'supervisor' | 'chofer')}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            >
              <option value="chofer">
                Conductor (Solo Escanear, Control y Garita)
              </option>
              <option value="supervisor">
                Administrador / Supervisor (Operaciones y Buses)
              </option>
            </select>
          </label>
        </div>

        {/* Permisos granulares */}
        <div className="space-y-2">
          <span className="text-xs font-bold text-slate-700 block">
            {role === 'chofer'
              ? 'Módulos Permitidos al Conductor (Configuración y Guía bloqueados):'
              : 'Módulos Permitidos (Marca exactamente qué puede administrar esta persona):'}
          </span>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:grid-cols-6 text-xs">
            {[
              {label: 'Escanear DNIs', checked: canScan, set: setCanScan, driverBlocked: false},
              {label: 'Control / Histórico', checked: canViewControl, set: setCanViewControl, driverBlocked: false},
              {label: 'Hoja Garita PDF', checked: canExportGarita, set: setCanExportGarita, driverBlocked: false},
              {label: 'Enviar WhatsApp', checked: role === 'chofer' ? false : canSendWhatsapp, set: setCanSendWhatsapp, driverBlocked: role === 'chofer'},
              {label: 'Editar Padrón', checked: role === 'chofer' ? false : canEditRoster, set: setCanEditRoster, driverBlocked: role === 'chofer'},
              {label: 'Crear/Editar Buses', checked: role === 'chofer' ? false : canManageBuses, set: setCanManageBuses, driverBlocked: role === 'chofer'},
            ].map((perm) => (
              <label
                key={perm.label}
                className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 min-w-0 ${
                  perm.driverBlocked
                    ? 'border-slate-200 bg-slate-100 opacity-55 cursor-not-allowed'
                    : 'border-slate-200 bg-white cursor-pointer'
                }`}
              >
                <input
                  type="checkbox"
                  disabled={perm.driverBlocked}
                  checked={perm.checked}
                  onChange={(e) => perm.set(e.target.checked)}
                  className="h-4 w-4 shrink-0 rounded border-slate-300 text-blue-700"
                />
                <span className="text-[11px] font-semibold leading-tight text-slate-700 break-words">
                  {perm.label}
                </span>
              </label>
            ))}
          </div>
        </div>

        {/* Buses autorizados */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-700">Buses Autorizados:</span>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-blue-800 cursor-pointer">
              <input
                type="checkbox"
                checked={allBusesAccess}
                onChange={(e) => setAllBusesAccess(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
              <span>Acceso a todos los buses asignados</span>
            </label>
          </div>

          {!allBusesAccess && (
            <div className="flex flex-wrap gap-2">
              {buses.map((b) => {
                const selected = selectedBusIds.includes(b.id);
                return (
                  <div key={b.id} className="inline-flex flex-wrap items-center gap-1 max-w-full">
                    <button
                      type="button"
                      onClick={() => toggleBus(b.id)}
                      className={`min-h-[36px] rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors text-left ${
                        selected
                          ? 'border-blue-700 bg-blue-700 text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {b.plate} · {b.clientCompany}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {err && <p className="text-xs font-semibold text-red-600">{err}</p>}

        <button
          type="submit"
          disabled={saving}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
        >
          <Lock className="h-4 w-4" />
          <span>{saving ? 'Guardando permiso en nube...' : 'Guardar Acceso Limitado'}</span>
        </button>
      </form>

      {/* Lista de Personas con Acceso Limitado */}
      <div className="space-y-2">
        <h3 className="text-xs font-bold text-slate-700">
          Administradores Limitados y Conductores Autorizados ({grants.length})
        </h3>
        {grants.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
            Aún no has agregado administradores limitados ni conductores. Solo el Creador ({adminEmail})
            {ownerDesignation ? ` y el Dueño (${ownerDesignation.ownerEmail})` : ''} tienen acceso.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {grants.map((g) => (
              <div
                key={g.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3.5"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-bold text-slate-900">{g.displayName}</span>
                    <span className="font-mono text-xs text-slate-500 break-all">{g.email}</span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                        g.active
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {g.active
                        ? `ACTIVO · ${
                            g.role === 'chofer' ? 'CONDUCTOR' : 'ADMIN LIMITADO'
                          }`
                        : 'SUSPENDIDO'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Permisos:{' '}
                    {[
                      g.canScan && 'Escáner',
                      g.canViewControl && 'Control',
                      g.canExportGarita && 'Garita PDF',
                      g.canSendWhatsapp && 'WhatsApp',
                      g.canEditRoster && 'Editar Padrón',
                      g.canManageBuses && 'Buses',
                    ]
                      .filter(Boolean)
                      .join(', ') || 'Ninguno'}{' '}
                    · Buses:{' '}
                    {g.allowedBusIds.length === 0
                      ? 'Todos'
                      : g.allowedBusIds
                          .map((id) => buses.find((b) => b.id === id)?.plate || id)
                          .join(', ')}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleEditExistingGrant(g)}
                    className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100"
                    title="Editar módulos o buses de este usuario"
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                    <span>Editar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onSaveGrant({
                        email: g.email,
                        displayName: g.displayName,
                        role: g.role === 'chofer' ? 'chofer' : 'supervisor',
                        active: !g.active,
                        canScan: g.canScan,
                        canViewControl: g.canViewControl,
                        canExportGarita: g.canExportGarita,
                        canSendWhatsapp: g.canSendWhatsapp,
                        canEditRoster: g.canEditRoster,
                        canManageBuses: g.canManageBuses,
                        allowedBusIds: g.allowedBusIds,
                        companyId: g.companyId ?? activeCompany?.id,
                        companyOwnerEmail: g.companyOwnerEmail ?? activeCompany?.ownerEmail,
                      })
                    }
                    className={`min-h-[36px] inline-flex items-center gap-1 rounded-lg border px-3 py-1 text-xs font-bold ${
                      g.active
                        ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                        : 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                    }`}
                  >
                    {g.active ? (
                      <>
                        <UserX className="h-3.5 w-3.5" />
                        <span>Suspender</span>
                      </>
                    ) : (
                      <>
                        <UserCheck className="h-3.5 w-3.5" />
                        <span>Reactivar</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteGrant(g)}
                    className="min-h-[36px] rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-red-50 hover:text-red-600"
                    title="Revocar y eliminar acceso"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
