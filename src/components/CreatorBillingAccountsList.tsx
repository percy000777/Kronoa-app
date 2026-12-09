import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  Building2,
  Bus,
  Calendar,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  KeyRound,
  MessageCircle,
  PauseCircle,
  PlayCircle,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  formatLimaCutoffDateFull,
  getBillingState,
  getBusTariffSurplus,
  type BillingStateCode,
} from '../services/billingState';
import {
  activarPlan,
  updateCompanyBillingByCreator,
} from '../services/firebaseDb';
import {
  reactivateEmpresaAccount,
  resetEmpresaOwnerPassword,
  suspendEmpresaAccount,
} from '../services/accountsApi';
import {buildWhatsappUrl} from '../utils/appUrls';
import type {
  AccessGrant,
  BusUnit,
  CompanyLicense,
  MonthlyUsageRecord,
  PendingConfirmation,
  PlatformSettingsConfig,
} from '../types';

interface CreatorBillingAccountsListProps {
  companies: CompanyLicense[];
  buses: BusUnit[];
  accessGrants: AccessGrant[];
  usageRows?: MonthlyUsageRecord[];
  platformSettings: PlatformSettingsConfig;
  creatorEmail: string;
  isOnline: boolean;
  sharedAppUrl?: string;
  onPreviewCompany: (company: CompanyLicense) => void;
  onRequestConfirm?: (conf: PendingConfirmation) => void;
  onNotify: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}

type FilterState = 'ALL' | 'ACTIVE' | 'WARNING' | 'OVERDUE' | 'SUSPENDED';

function badgeForState(state: BillingStateCode): {label: string; cls: string} {
  switch (state) {
    case 'SUSPENDED':
      return {label: 'Suspendida', cls: 'border-rose-300 bg-rose-100 text-rose-900'};
    case 'EXPORT_LOCKED':
      return {label: 'Export. pausada', cls: 'border-rose-300 bg-rose-50 text-rose-800'};
    case 'GRACE':
      return {label: 'En gracia', cls: 'border-amber-400 bg-amber-100 text-amber-950'};
    case 'WARNING':
      return {label: 'Por vencer', cls: 'border-amber-300 bg-amber-50 text-amber-900'};
    case 'ACTIVE':
    default:
      return {label: 'Al día', cls: 'border-emerald-300 bg-emerald-50 text-emerald-800'};
  }
}

export const CreatorBillingAccountsList: React.FC<CreatorBillingAccountsListProps> = ({
  companies,
  buses,
  accessGrants,
  usageRows = [],
  platformSettings,
  creatorEmail,
  isOnline,
  sharedAppUrl,
  onPreviewCompany,
  onRequestConfirm,
  onNotify,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterState, setFilterState] = useState<FilterState>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Inline billing editor state
  const [editingCompanyId, setEditingCompanyId] = useState<string | null>(null);
  const [editTarifa, setEditTarifa] = useState('');
  const [editVencimiento, setEditVencimiento] = useState('');
  const [editBusesBase, setEditBusesBase] = useState('');
  const [editNote, setEditNote] = useState('');

  // Inline suspend prompt state
  const [suspendingId, setSuspendingId] = useState<string | null>(null);
  const [suspendReason, setSuspendReason] = useState('Falta de regularización de pago mensual');

  // One-time owner password reset result
  const [resetResult, setResetResult] = useState<{
    companyId: string;
    companyName: string;
    ownerEmail: string;
    ownerPhone?: string;
    tempPassword: string;
    whatsappMessage: string;
  } | null>(null);

  const busCountsByCompany = useMemo(() => {
    const map = new Map<string, {active: number; archived: number}>();
    for (const b of buses) {
      if (!b.companyId) continue;
      const prev = map.get(b.companyId) || {active: 0, archived: 0};
      if (b.archived) {
        prev.archived += 1;
      } else {
        prev.active += 1;
      }
      map.set(b.companyId, prev);
    }
    return map;
  }, [buses]);

  const driverCountsByCompany = useMemo(() => {
    const map = new Map<string, number>();
    for (const g of accessGrants) {
      if (g.role !== 'chofer' || !g.companyId) continue;
      if (g.active && g.status !== 'BAJA' && g.status !== 'DISABLED') {
        map.set(g.companyId, (map.get(g.companyId) || 0) + 1);
      }
    }
    return map;
  }, [accessGrants]);

  const usageByCompanyId = useMemo(() => {
    const map = new Map<string, MonthlyUsageRecord>();
    for (const row of usageRows) {
      if (row.companyId) map.set(row.companyId, row);
    }
    return map;
  }, [usageRows]);

  const alertDaysBefore = platformSettings.alertDaysBefore || 3;

  const enriched = useMemo(() => {
    return companies.map((company) => {
      const billing = getBillingState({
        manualSuspended: company.manualSuspended,
        subscriptionEndsAtMs: company.subscriptionEndsAtMs,
        alertDaysBefore,
      });
      const counts = busCountsByCompany.get(company.id) || {active: 0, archived: 0};
      const activeDrivers = driverCountsByCompany.get(company.id) || 0;
      const monthUsage = usageByCompanyId.get(company.id);
      const surplusBuses = getBusTariffSurplus(
        Math.max(counts.active, company.picoBusesCiclo || 0),
        company.busesAlFijarTarifa || 0
      );
      return {company, billing, counts, activeDrivers, monthUsage, surplusBuses};
    });
  }, [companies, alertDaysBefore, busCountsByCompany, driverCountsByCompany, usageByCompanyId]);

  const summary = useMemo(() => {
    let active = 0;
    let warning = 0;
    let overdue = 0;
    let suspended = 0;
    let monthlyProjectedPen = 0;
    let totalActiveBuses = 0;
    for (const item of enriched) {
      totalActiveBuses += item.counts.active;
      if (item.billing.state === 'SUSPENDED') suspended += 1;
      else if (item.billing.state === 'GRACE' || item.billing.state === 'EXPORT_LOCKED') overdue += 1;
      else if (item.billing.state === 'WARNING') warning += 1;
      else active += 1;

      if (!item.company.manualSuspended) {
        monthlyProjectedPen += Number(item.company.tarifaMensualPen || 0);
      }
    }
    return {active, warning, overdue, suspended, monthlyProjectedPen, totalActiveBuses};
  }, [enriched]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return enriched.filter(({company, billing}) => {
      if (filterState === 'ACTIVE' && billing.state !== 'ACTIVE') return false;
      if (filterState === 'WARNING' && billing.state !== 'WARNING') return false;
      if (
        filterState === 'OVERDUE' &&
        billing.state !== 'GRACE' &&
        billing.state !== 'EXPORT_LOCKED'
      ) {
        return false;
      }
      if (filterState === 'SUSPENDED' && billing.state !== 'SUSPENDED') return false;
      if (!q) return true;
      return (
        company.companyName.toLowerCase().includes(q) ||
        (company.ruc || '').toLowerCase().includes(q) ||
        company.ownerEmail.toLowerCase().includes(q) ||
        company.ownerName.toLowerCase().includes(q) ||
        (company.ownerPhone || '').toLowerCase().includes(q)
      );
    });
  }, [enriched, filterState, searchTerm]);

  const openEditor = (company: CompanyLicense) => {
    setEditingCompanyId(company.id);
    setEditTarifa(String(company.tarifaMensualPen || 0));
    setEditVencimiento(company.fechaVencimiento || '');
    setEditBusesBase(String(company.busesAlFijarTarifa || 0));
    setEditNote(company.internalNote || '');
  };

  const handleSaveBilling = async (company: CompanyLicense) => {
    const tarifaNum = Number(editTarifa);
    if (!Number.isFinite(tarifaNum) || tarifaNum < 0) {
      onNotify('Ingresa una tarifa mensual válida en soles.', 'err');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(editVencimiento.trim())) {
      onNotify('La fecha de vencimiento debe tener formato AAAA-MM-DD.', 'err');
      return;
    }
    setBusyId(company.id);
    try {
      await updateCompanyBillingByCreator(
        company.id,
        {
          tarifaMensualPen: tarifaNum,
          fechaVencimiento: editVencimiento.trim(),
          busesAlFijarTarifa: Math.max(0, Math.round(Number(editBusesBase || 0))),
          internalNote: editNote.trim(),
        },
        creatorEmail
      );
      setEditingCompanyId(null);
      onNotify(`Cobranza de "${company.companyName}" actualizada.`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo actualizar la cobranza.', 'err');
    } finally {
      setBusyId(null);
    }
  };

  const runExtendDays = async (company: CompanyLicense, daysToAdd: number) => {
    setBusyId(company.id);
    try {
      const res = await activarPlan({
        companyId: company.id,
        creatorEmail,
        daysToAdd,
      });
      onNotify(
        `"${company.companyName}" extendida +${daysToAdd} días (nuevo corte ${res.newFechaVencimiento}).`,
        'ok'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo extender el ciclo.', 'err');
    } finally {
      setBusyId(null);
    }
  };

  const handleRequestExtend = (company: CompanyLicense, daysToAdd: number) => {
    if (!isOnline) {
      onNotify('Conéctate a internet para extender el vencimiento.', 'err');
      return;
    }
    if (onRequestConfirm) {
      onRequestConfirm({
        title: `Extender +${daysToAdd} días · ${company.companyName}`,
        description: `Se sumarán ${daysToAdd} días al vencimiento actual (${formatLimaCutoffDateFull(
          company.fechaVencimiento
        )}), se actualizará la base tarifaria a sus buses activos de hoy y quedará registrado en auditoría.`,
        confirmLabel: `Sí, extender +${daysToAdd} días`,
        onConfirm: () => runExtendDays(company, daysToAdd),
      });
      return;
    }
    void runExtendDays(company, daysToAdd);
  };

  const runResetOwnerPassword = async (company: CompanyLicense) => {
    setBusyId(company.id);
    try {
      const res = await resetEmpresaOwnerPassword(company.id);
      const appUrl = platformSettings.publicAppUrl || sharedAppUrl || window.location.origin;
      const whatsappMessage = [
        `Hola ${company.ownerName || company.companyName}, te comparto tu nueva contraseña temporal para KRONOS:`,
        `Correo: ${res.ownerEmail}`,
        `Contraseña temporal: ${res.tempPassword}`,
        `Acceso: ${appUrl}`,
        `Al ingresar te pedirá crear una contraseña nueva.`,
      ].join('\n');
      setResetResult({
        companyId: company.id,
        companyName: company.companyName,
        ownerEmail: res.ownerEmail,
        ownerPhone: company.ownerPhone,
        tempPassword: res.tempPassword,
        whatsappMessage,
      });
      onNotify(`Contraseña temporal generada para ${res.ownerEmail}.`, 'ok');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudo restablecer la contraseña del dueño.',
        'err'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleResetOwnerPassword = (company: CompanyLicense) => {
    if (!isOnline) {
      onNotify('Necesitas conexión para restablecer la contraseña del dueño.', 'err');
      return;
    }
    if (onRequestConfirm) {
      onRequestConfirm({
        title: `Restablecer clave del dueño · ${company.companyName}`,
        description: `Se generará una nueva contraseña temporal para ${company.ownerEmail} y se invalidará la anterior. El dueño deberá cambiarla en su próximo inicio de sesión.`,
        confirmLabel: 'Generar nueva clave',
        destructive: true,
        onConfirm: () => runResetOwnerPassword(company),
      });
      return;
    }
    void runResetOwnerPassword(company);
  };

  const handleConfirmSuspend = async (company: CompanyLicense) => {
    setBusyId(company.id);
    try {
      await suspendEmpresaAccount(company.id, suspendReason.trim() || 'Suspensión administrativa');
      setSuspendingId(null);
      onNotify(`Empresa "${company.companyName}" suspendida.`, 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo suspender la empresa.', 'err');
    } finally {
      setBusyId(null);
    }
  };

  const handleReactivate = async (company: CompanyLicense) => {
    setBusyId(company.id);
    try {
      await reactivateEmpresaAccount(company.id);
      onNotify(`Empresa "${company.companyName}" reactivada.`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo reactivar la empresa.', 'err');
    } finally {
      setBusyId(null);
    }
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify(`${label} copiado.`, 'ok');
    } catch {
      onNotify('No se pudo copiar al portapapeles.', 'err');
    }
  };

  const yapeLine = platformSettings.providerWhatsapp
    ? `al Yape/Plin ${platformSettings.providerWhatsapp}`
    : 'por Yape, Plin o transferencia';

  return (
    <div className="space-y-4">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <div className="rounded-2xl border border-zinc-900 bg-zinc-950 p-3.5 text-white shadow-sm col-span-2 sm:col-span-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
            Ingreso mensual
          </div>
          <div className="mt-1 text-xl font-black text-emerald-400 tabular-nums">
            S/ {summary.monthlyProjectedPen.toFixed(0)}
          </div>
        </div>
        <div className="rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
            Buses activos
          </div>
          <div className="mt-1 text-2xl font-black text-zinc-950 tabular-nums">
            {summary.totalActiveBuses}
          </div>
        </div>
        <div className="rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Al día</div>
          <div className="mt-1 text-2xl font-black text-emerald-700 tabular-nums">
            {summary.active}
          </div>
        </div>
        <div className="rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
            Por vencer
          </div>
          <div className="mt-1 text-2xl font-black text-amber-600 tabular-nums">
            {summary.warning}
          </div>
        </div>
        <div className="rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
            Vencidos
          </div>
          <div className="mt-1 text-2xl font-black text-orange-600 tabular-nums">
            {summary.overdue}
          </div>
        </div>
        <div className="rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
            Suspendidas
          </div>
          <div className="mt-1 text-2xl font-black text-rose-700 tabular-nums">
            {summary.suspended}
          </div>
        </div>
      </div>

      {/* One-time Reset Owner Password Credential Box */}
      {resetResult && (
        <div className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 space-y-3 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h4 className="text-sm font-extrabold text-amber-950">
                Contraseña temporal generada — {resetResult.companyName}
              </h4>
              <p className="text-xs text-amber-900">
                Se muestra una sola vez. Compártela con el dueño; al entrar deberá cambiarla.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setResetResult(null)}
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-amber-900 hover:bg-amber-200/70"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="rounded-xl border border-amber-300 bg-white p-3 font-mono text-xs text-zinc-900 space-y-1">
            <div>
              <span className="text-zinc-500">Correo:</span> <strong>{resetResult.ownerEmail}</strong>
            </div>
            <div>
              <span className="text-zinc-500">Clave temporal:</span>{' '}
              <strong className="text-emerald-700 select-all">{resetResult.tempPassword}</strong>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void copyText(resetResult.whatsappMessage, 'Mensaje de acceso')}
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 text-xs font-bold text-white hover:bg-zinc-800"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Copiar mensaje</span>
            </button>
            {resetResult.ownerPhone && (
              <a
                href={buildWhatsappUrl(resetResult.ownerPhone, resetResult.whatsappMessage)}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>Enviar por WhatsApp</span>
              </a>
            )}
          </div>
        </div>
      )}

      {/* Search & Filters */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-2xs flex flex-col sm:flex-row gap-2.5 sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar empresa, RUC, dueño, correo o WhatsApp..."
            className="min-h-[44px] w-full rounded-xl border border-zinc-300 bg-zinc-50 pl-9 pr-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:bg-white focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              {id: 'ALL', label: `Todos (${enriched.length})`},
              {id: 'WARNING', label: `Por vencer (${summary.warning})`},
              {id: 'OVERDUE', label: `Vencidos (${summary.overdue})`},
              {id: 'ACTIVE', label: `Al día (${summary.active})`},
              {id: 'SUSPENDED', label: `Suspendidas (${summary.suspended})`},
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterState(f.id)}
              className={`min-h-[38px] rounded-xl px-3 text-xs font-bold transition-colors ${
                filterState === f.id
                  ? 'bg-zinc-950 text-white'
                  : 'border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Company Rows */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-8 text-center text-sm text-zinc-500">
          No hay empresas que coincidan con el filtro actual.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(({company, billing, counts, activeDrivers, monthUsage, surplusBuses}) => {
            const badge = badgeForState(billing.state);
            const isBusy = busyId === company.id;
            const isEditing = editingCompanyId === company.id;
            const isSuspending = suspendingId === company.id;
            const cutoffLabel = formatLimaCutoffDateFull(billing.cutoffDateYmd);
            const cobroWhatsappMsg = `Hola ${company.ownerName || company.companyName}, te recordamos la mensualidad de KRONOS (${company.companyName}) por S/ ${Number(company.tarifaMensualPen || 0).toFixed(2)}, con fecha de corte ${cutoffLabel}. Puedes pagar ${yapeLine} y reportarlo en tu panel Ajustes > Mi cuota y pagos.`;

            return (
              <div
                key={company.id}
                className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xs space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Building2 className="h-4 w-4 text-zinc-700 shrink-0" />
                      <h3 className="text-base font-extrabold text-zinc-950 truncate">
                        {company.companyName}
                      </h3>
                      <span
                        className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-[11px] font-extrabold ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                      {surplusBuses > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-amber-400 bg-amber-100 px-2 py-0.5 text-[11px] font-extrabold text-amber-950">
                          <Bus className="h-3 w-3" />
                          <span>Más buses que cuando fijaste la tarifa (+{surplusBuses})</span>
                        </span>
                      )}
                      {company.mustChangePassword && (
                        <span className="inline-flex items-center rounded-lg border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          Clave temporal pendiente
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-zinc-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>
                        Dueño: <strong className="text-zinc-900">{company.ownerName}</strong> (
                        {company.ownerEmail})
                      </span>
                      {company.ruc && <span className="font-mono">RUC {company.ruc}</span>}
                      {company.ownerPhone && (
                        <span className="font-mono">WhatsApp {company.ownerPhone}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-right">
                      <div className="text-[10px] font-bold uppercase text-zinc-500">
                        Tarifa mensual
                      </div>
                      <div className="text-sm font-black text-zinc-950 tabular-nums">
                        S/ {Number(company.tarifaMensualPen || 0).toFixed(2)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-right">
                      <div className="text-[10px] font-bold uppercase text-zinc-500">
                        Vencimiento
                      </div>
                      <div className="text-sm font-extrabold text-zinc-900 tabular-nums">
                        {cutoffLabel}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Operational, Drivers, DNI Usage & Tariff Metrics */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                  <div className="rounded-xl bg-zinc-50 border border-zinc-200/80 px-3 py-2">
                    <span className="text-zinc-500 block text-[11px]">Buses activos</span>
                    <strong className="text-zinc-900 font-mono">
                      {counts.active} activo(s)
                      {counts.archived > 0 ? ` · ${counts.archived} arch.` : ''}
                    </strong>
                  </div>
                  <div className="rounded-xl bg-zinc-50 border border-zinc-200/80 px-3 py-2">
                    <span className="text-zinc-500 block text-[11px]">Choferes activos</span>
                    <strong className="text-zinc-900 font-mono">{activeDrivers}</strong>
                  </div>
                  <div className="rounded-xl bg-zinc-50 border border-zinc-200/80 px-3 py-2">
                    <span className="text-zinc-500 block text-[11px]">Consultas DNI mes</span>
                    <strong className="text-zinc-900 font-mono">
                      {monthUsage ? monthUsage.queriesCount : 0}
                    </strong>
                  </div>
                  <div className="rounded-xl bg-zinc-50 border border-zinc-200/80 px-3 py-2">
                    <span className="text-zinc-500 block text-[11px]">Pico del ciclo</span>
                    <strong className="text-zinc-900 font-mono">
                      {company.picoBusesCiclo || counts.active} / base{' '}
                      {company.busesAlFijarTarifa || 0}
                    </strong>
                  </div>
                  <div className="rounded-xl bg-zinc-50 border border-zinc-200/80 px-3 py-2">
                    <span className="text-zinc-500 block text-[11px]">Estado / Nota</span>
                    <strong className="text-zinc-900 truncate block">
                      {billing.state === 'SUSPENDED'
                        ? company.suspensionReason || 'Suspendida'
                        : billing.state === 'EXPORT_LOCKED'
                        ? `Vencida (${billing.daysOverdue}d · sin exportar)`
                        : billing.state === 'GRACE'
                        ? `En gracia (${billing.daysOverdue}d)`
                        : company.internalNote || `Faltan ${billing.daysUntilCutoff}d`}
                    </strong>
                  </div>
                </div>

                {/* Action buttons */}
                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-zinc-100">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onPreviewCompany(company)}
                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-3 py-1.5 text-xs font-bold text-white hover:bg-zinc-800 disabled:opacity-50"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Ver como empresa</span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleRequestExtend(company, 30)}
                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-400 bg-emerald-50 px-3 py-1.5 text-xs font-extrabold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
                  >
                    <Calendar className="h-3.5 w-3.5" />
                    <span>+30 días</span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleRequestExtend(company, 90)}
                    className="min-h-[40px] inline-flex items-center gap-1 rounded-xl border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-bold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                  >
                    <span>+90d</span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => (isEditing ? setEditingCompanyId(null) : openEditor(company))}
                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs font-bold text-zinc-800 hover:bg-zinc-50 disabled:opacity-50"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>{isEditing ? 'Cerrar edición' : 'Editar tarifa / nota'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleResetOwnerPassword(company)}
                    className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs font-bold text-zinc-800 hover:bg-zinc-50 disabled:opacity-50"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>Reset clave dueño</span>
                  </button>

                  {company.ownerPhone && (
                    <a
                      href={buildWhatsappUrl(company.ownerPhone, cobroWhatsappMsg)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-50"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>Recordar por WhatsApp</span>
                    </a>
                  )}

                  {company.manualSuspended ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleReactivate(company)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <PlayCircle className="h-3.5 w-3.5" />
                      <span>Reactivar</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        setSuspendingId((prev) => (prev === company.id ? null : company.id))
                      }
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                    >
                      <PauseCircle className="h-3.5 w-3.5" />
                      <span>Suspender</span>
                    </button>
                  )}
                </div>

                {/* Inline Billing Editor */}
                {isEditing && (
                  <div className="rounded-xl border border-zinc-300 bg-zinc-50 p-3.5 space-y-3">
                    <div className="text-xs font-extrabold text-zinc-900">
                      Ajustar tarifa, vencimiento y nota interna
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <label className="block">
                        <span className="text-[11px] font-bold text-zinc-600">
                          Tarifa mensual (S/)
                        </span>
                        <input
                          type="number"
                          min={0}
                          step="1"
                          value={editTarifa}
                          onChange={(e) => setEditTarifa(e.target.value)}
                          className="mt-1 min-h-[42px] w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm font-bold text-zinc-900"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] font-bold text-zinc-600">
                          Vencimiento (Lima)
                        </span>
                        <input
                          type="date"
                          value={editVencimiento}
                          onChange={(e) => setEditVencimiento(e.target.value)}
                          className="mt-1 min-h-[42px] w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm font-bold text-zinc-900"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] font-bold text-zinc-600">
                          Buses base tarifa
                        </span>
                        <input
                          type="number"
                          min={0}
                          value={editBusesBase}
                          onChange={(e) => setEditBusesBase(e.target.value)}
                          className="mt-1 min-h-[42px] w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm font-bold text-zinc-900"
                        />
                      </label>
                    </div>
                    <label className="block">
                      <span className="text-[11px] font-bold text-zinc-600">
                        Nota interna del Creador
                      </span>
                      <input
                        type="text"
                        maxLength={300}
                        value={editNote}
                        onChange={(e) => setEditNote(e.target.value)}
                        placeholder="Ej. Paga los días 5 por Yape · flota minera"
                        className="mt-1 min-h-[42px] w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-900"
                      />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleSaveBilling(company)}
                        className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-4 text-xs font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Guardar cambios</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingCompanyId(null)}
                        className="min-h-[42px] rounded-xl border border-zinc-300 bg-white px-4 text-xs font-bold text-zinc-700"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}

                {/* Inline Suspend Prompt */}
                {isSuspending && (
                  <div className="rounded-xl border border-rose-300 bg-rose-50 p-3.5 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-rose-900">
                      <ShieldAlert className="h-4 w-4 text-rose-600" />
                      <span>
                        Suspender acceso de {company.companyName} (bloquea dueño y choferes)
                      </span>
                    </div>
                    <input
                      type="text"
                      maxLength={180}
                      value={suspendReason}
                      onChange={(e) => setSuspendReason(e.target.value)}
                      placeholder="Motivo visible para la empresa"
                      className="min-h-[42px] w-full rounded-lg border border-rose-300 bg-white px-3 text-sm text-zinc-900"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleConfirmSuspend(company)}
                        className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 text-xs font-extrabold text-white hover:bg-rose-700 disabled:opacity-50"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                        <span>Confirmar suspensión</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSuspendingId(null)}
                        className="min-h-[42px] rounded-xl border border-zinc-300 bg-white px-4 text-xs font-bold text-zinc-700"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
