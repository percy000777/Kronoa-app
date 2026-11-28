import React, {useMemo, useState} from 'react';
import {
  Archive,
  Ban,
  Building2,
  Bus,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  History,
  MailCheck,
  Plus,
  Search,
  Trash2,
  UserPlus,
  XCircle,
} from 'lucide-react';
import {
  approveAccessRequestWithDays,
  computeCompanyLicenseStatus,
  deleteAccessRequest,
  extendCompanyDays,
  rejectAccessRequest,
  toggleCompanySuspension,
} from '../services/firebaseDb';
import type {
  AccessRequest,
  BusUnit,
  CompanyLicense,
  DailyRecord,
  PlatformSettingsConfig,
} from '../types';
import {CompanyLicensesPanel} from './CompanyLicensesPanel';

interface CreatorCompaniesTabProps {
  creatorEmail: string;
  platformSettings: PlatformSettingsConfig;
  companies: CompanyLicense[];
  accessRequests?: AccessRequest[];
  buses: BusUnit[];
  records: DailyRecord[];
  todayStr: string;
  isOnline: boolean;
  sharedAppUrl?: string;
  onNotify?: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}

interface CompanyBusHistorySummary {
  busId: string;
  plate: string;
  deleted: boolean;
  totalScans: number;
  monthScans: number;
  uniquePassengers: number;
  lastDate: string;
}

export const CreatorCompaniesTab: React.FC<CreatorCompaniesTabProps> = ({
  creatorEmail,
  platformSettings,
  companies,
  accessRequests = [],
  buses,
  records,
  todayStr,
  isOnline,
  sharedAppUrl,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'EXPIRING' | 'BLOCKED'>('ALL');
  const [expandedCompanyId, setExpandedCompanyId] = useState<string | null>(
    companies[0]?.id || null
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyReqUid, setBusyReqUid] = useState<string | null>(null);
  const [showGlobalSetup, setShowGlobalSetup] = useState(false);

  const currentMonthPrefix = todayStr.slice(0, 7);
  const alertDays = platformSettings.alertDaysBefore || 2;
  const defaultAccessDays = platformSettings.trialDays || 7;
  const pendingRequests = useMemo(
    () => accessRequests.filter((r) => r.status === 'PENDING'),
    [accessRequests]
  );

  const activeBusById = useMemo(() => new Map(buses.map((b) => [b.id, b])), [buses]);

  const companyAnalytics = useMemo(() => {
    const map = new Map<
      string,
      {
        activeBuses: BusUnit[];
        deletedBusesCount: number;
        busSummaries: CompanyBusHistorySummary[];
        totalScans: number;
        monthScans: number;
        uniqueDnis: number;
        lastRecordDate: string;
      }
    >();

    for (const c of companies) {
      const ownerEm = c.ownerEmail.toLowerCase();
      const compNameLower = c.companyName.trim().toLowerCase();

      const compActiveBuses = buses.filter(
        (b) =>
          b.companyId === c.id ||
          (b.companyOwnerEmail || '').toLowerCase() === ownerEm ||
          (!b.companyId && b.clientCompany.trim().toLowerCase() === compNameLower)
      );
      const compActiveIds = new Set(compActiveBuses.map((b) => b.id));

      // Conservar TODOS los registros históricos incluso si la empresa eliminó el bus
      const compRecords = records.filter(
        (r) =>
          r.companyId === c.id ||
          (r.companyOwnerEmail || '').toLowerCase() === ownerEm ||
          (r.busId ? compActiveIds.has(r.busId) : false) ||
          (!r.companyId && r.company.trim().toLowerCase() === compNameLower)
      );

      const perBusMap = new Map<
        string,
        {
          busId: string;
          plate: string;
          deleted: boolean;
          totalScans: number;
          monthScans: number;
          dnis: Set<string>;
          lastDate: string;
        }
      >();

      for (const b of compActiveBuses) {
        perBusMap.set(b.id, {
          busId: b.id,
          plate: b.plate,
          deleted: false,
          totalScans: 0,
          monthScans: 0,
          dnis: new Set<string>(),
          lastDate: '',
        });
      }

      const uniqueAll = new Set<string>();
      let monthScans = 0;
      let lastRecordDate = '';

      for (const r of compRecords) {
        if (r.dni) uniqueAll.add(r.dni);
        if (r.date && r.date.startsWith(currentMonthPrefix)) monthScans += 1;
        if (r.date && r.date > lastRecordDate) lastRecordDate = r.date;

        const key = r.busId || `plate_${r.plate.toUpperCase()}`;
        const existingActive = r.busId ? activeBusById.get(r.busId) : undefined;
        let entry = perBusMap.get(key);
        if (!entry) {
          entry = {
            busId: key,
            plate: existingActive?.plate || r.plate || 'SIN-PLACA',
            deleted: !existingActive,
            totalScans: 0,
            monthScans: 0,
            dnis: new Set<string>(),
            lastDate: '',
          };
          perBusMap.set(key, entry);
        }
        entry.totalScans += 1;
        if (r.date && r.date.startsWith(currentMonthPrefix)) entry.monthScans += 1;
        if (r.dni) entry.dnis.add(r.dni);
        if (r.date && r.date > entry.lastDate) entry.lastDate = r.date;
      }

      const busSummaries: CompanyBusHistorySummary[] = [...perBusMap.values()]
        .map((item) => ({
          busId: item.busId,
          plate: item.plate,
          deleted: item.deleted,
          totalScans: item.totalScans,
          monthScans: item.monthScans,
          uniquePassengers: item.dnis.size,
          lastDate: item.lastDate,
        }))
        .sort((a, b) => Number(a.deleted) - Number(b.deleted) || b.totalScans - a.totalScans);

      map.set(c.id, {
        activeBuses: compActiveBuses,
        deletedBusesCount: busSummaries.filter((b) => b.deleted).length,
        busSummaries,
        totalScans: compRecords.length,
        monthScans,
        uniqueDnis: uniqueAll.size,
        lastRecordDate,
      });
    }
    return map;
  }, [companies, buses, records, activeBusById, currentMonthPrefix]);

  const kpis = useMemo(() => {
    let activeCount = 0;
    let expiringCount = 0;
    let blockedCount = 0;
    for (const c of companies) {
      const st = computeCompanyLicenseStatus(c);
      if (!st.active) blockedCount += 1;
      else {
        activeCount += 1;
        if (st.daysRemaining <= alertDays) expiringCount += 1;
      }
    }
    return {
      total: companies.length,
      activeCount,
      expiringCount,
      blockedCount,
    };
  }, [companies, alertDays]);

  const filteredCompanies = useMemo(() => {
    const q = search.trim().toLowerCase();
    return companies.filter((c) => {
      const st = computeCompanyLicenseStatus(c);
      if (statusFilter === 'ACTIVE' && !st.active) return false;
      if (statusFilter === 'EXPIRING' && (!st.active || st.daysRemaining > alertDays)) return false;
      if (statusFilter === 'BLOCKED' && st.active) return false;
      if (q) {
        const hay = `${c.companyName} ${c.ownerName} ${c.ownerEmail} ${c.ruc || ''} ${
          c.activationCode || ''
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [companies, search, statusFilter, alertDays]);

  const handleToggleSuspend = async (c: CompanyLicense, suspend: boolean) => {
    setBusyId(c.id);
    try {
      await toggleCompanySuspension(
        c,
        suspend,
        suspend
          ? 'Servicio suspendido por el administrador de KRONOS.'
          : ''
      );
      onNotify?.(
        suspend
          ? `Servicio cortado a "${c.companyName}" (Dueño y Choferes bloqueados).`
          : `Servicio reactivado para "${c.companyName}".`,
        suspend ? 'info' : 'ok'
      );
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Error cambiando estado.', 'err');
    } finally {
      setBusyId(null);
    }
  };

  const handleExtendDays = async (c: CompanyLicense, days: number) => {
    setBusyId(c.id);
    try {
      await extendCompanyDays(c, days);
      onNotify?.(`Se sumaron +${days} días y se reactivó el servicio para "${c.companyName}".`, 'ok');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Error renovando días.', 'err');
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveRequest = async (req: AccessRequest, days: number) => {
    setBusyReqUid(req.uid);
    try {
      const res = await approveAccessRequestWithDays(creatorEmail, req, days, companies);
      onNotify?.(
        `Acceso por ${res.days} días activado para ${req.email} (${res.companyName}).`,
        'ok'
      );
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Error aprobando solicitud.', 'err');
    } finally {
      setBusyReqUid(null);
    }
  };

  const handleRejectRequest = async (req: AccessRequest) => {
    setBusyReqUid(req.uid);
    try {
      await rejectAccessRequest(creatorEmail, req.uid);
      onNotify?.(`Solicitud de ${req.email} marcada como rechazada.`, 'info');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Error rechazando solicitud.', 'err');
    } finally {
      setBusyReqUid(null);
    }
  };

  const handleDeleteRequest = async (req: AccessRequest) => {
    setBusyReqUid(req.uid);
    try {
      await deleteAccessRequest(req.uid);
      onNotify?.(`Solicitud de ${req.email} eliminada.`, 'info');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Error eliminando solicitud.', 'err');
    } finally {
      setBusyReqUid(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Encabezado Creador: Explorador Multi-Empresa y Contingencia Histórica */}
      <div className="rounded-2xl border border-zinc-700/80 bg-zinc-950/92 p-4 sm:p-5 text-white shadow-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900">
              <Building2 className="h-5 w-5 text-zinc-100" />
            </div>
            <div>
              <h1 className="font-display text-lg font-extrabold tracking-tight text-white">
                Empresas Compradoras · Control del Creador
              </h1>
              <p className="text-xs text-zinc-400">
                Desglosa cada empresa, revisa su historial (incluso de buses eliminados) y activa o suspende el servicio en 1 clic.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowGlobalSetup((v) => !v)}
            className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-bold text-zinc-100 hover:bg-zinc-800"
          >
            <Plus className="h-4 w-4 text-zinc-300" />
            <span>{showGlobalSetup ? 'Ocultar Configuración y Alta' : 'Nueva Empresa / Config Prueba'}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
            <div className="font-mono text-xl font-extrabold tabular-nums text-white">{kpis.total}</div>
            <div className="text-[11px] font-semibold text-zinc-400">Empresas</div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
            <div className="font-mono text-xl font-extrabold tabular-nums text-emerald-400">
              {kpis.activeCount}
            </div>
            <div className="text-[11px] font-semibold text-zinc-400">Activas</div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
            <div className="font-mono text-xl font-extrabold tabular-nums text-amber-400">
              {kpis.expiringCount}
            </div>
            <div className="text-[11px] font-semibold text-zinc-400">Por Vencer</div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
            <div className="font-mono text-xl font-extrabold tabular-nums text-red-400">
              {kpis.blockedCount}
            </div>
            <div className="text-[11px] font-semibold text-zinc-400">Cortadas / Vencidas</div>
          </div>
        </div>

        {/* Buscador y filtro rápido */}
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar empresa, dueño, correo, RUC o código..."
              className="min-h-[42px] w-full rounded-xl border border-zinc-700 bg-zinc-900 pl-9 pr-3 text-xs text-white placeholder:text-zinc-500 focus:border-zinc-400 focus:outline-none"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="min-h-[42px] rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-xs font-semibold text-white focus:border-zinc-400 focus:outline-none"
          >
            <option value="ALL">Todas ({companies.length})</option>
            <option value="ACTIVE">Activas ({kpis.activeCount})</option>
            <option value="EXPIRING">Por Vencer ({kpis.expiringCount})</option>
            <option value="BLOCKED">Suspendidas / Vencidas ({kpis.blockedCount})</option>
          </select>
        </div>
      </div>

      {/* Bandeja en vivo: Usuarios Gmail esperando autorización por 7 días */}
      <div className="kronos-surface rounded-2xl border border-zinc-300 p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white shrink-0">
              <UserPlus className="h-4 w-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-extrabold text-zinc-950">
                  Solicitudes de Acceso Gmail ({accessRequests.length})
                </h2>
                {pendingRequests.length > 0 && (
                  <span className="rounded-md bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold uppercase text-zinc-950 tabular-nums">
                    {pendingRequests.length} Pendiente{pendingRequests.length === 1 ? '' : 's'}
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-600">
                Quien ingrese con su cuenta Gmail aparece aquí para que le des acceso por {defaultAccessDays} días en 1 clic.
              </p>
            </div>
          </div>
        </div>

        {accessRequests.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50 px-4 py-4 text-center text-xs text-zinc-500">
            Cuando un usuario nuevo inicie sesión con Gmail, aparecerá aquí al instante para aprobarle 7 días de acceso.
          </div>
        ) : (
          <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white overflow-hidden">
            {accessRequests.map((req) => {
              const busyReq = busyReqUid === req.uid;
              return (
                <div
                  key={req.uid}
                  className="p-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-zinc-50/70"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-zinc-950">
                        {req.displayName}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                          req.status === 'PENDING'
                            ? 'bg-amber-400 text-zinc-950'
                            : req.status === 'APPROVED'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-red-600 text-white'
                        }`}
                      >
                        {req.status === 'PENDING'
                          ? 'ESPERANDO ACCESO'
                          : req.status === 'APPROVED'
                          ? `AUTORIZADO · ${req.grantedDays || 7}D`
                          : 'RECHAZADO'}
                      </span>
                    </div>
                    <div className="text-xs text-zinc-600 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                      <span className="font-mono font-semibold text-zinc-900">{req.email}</span>
                      {req.companyName && <span>Empresa: <strong>{req.companyName}</strong></span>}
                      {req.phone && <span className="font-mono">Tel: {req.phone}</span>}
                      {req.updatedAtMs ? (
                        <span className="text-[11px] text-zinc-500">
                          {new Date(req.updatedAtMs).toLocaleDateString('es-PE')}
                        </span>
                      ) : null}
                    </div>
                    {req.notes && (
                      <p className="text-[11px] text-zinc-500 italic">{req.notes}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busyReq || !isOnline}
                      onClick={() => handleApproveRequest(req, 7)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
                    >
                      <MailCheck className="h-3.5 w-3.5" />
                      <span>{req.status === 'APPROVED' ? 'Renovar +7 Días' : 'Dar Acceso 7 Días'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyReq || !isOnline}
                      onClick={() => handleApproveRequest(req, 30)}
                      className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-bold text-zinc-800 hover:bg-zinc-100 disabled:opacity-50 whitespace-nowrap"
                    >
                      <CalendarPlus className="h-3.5 w-3.5" />
                      <span>30d</span>
                    </button>
                    {req.status === 'PENDING' && (
                      <button
                        type="button"
                        disabled={busyReq || !isOnline}
                        onClick={() => handleRejectRequest(req)}
                        className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50 whitespace-nowrap"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>Rechazar</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyReq || !isOnline}
                      onClick={() => handleDeleteRequest(req)}
                      title="Eliminar registro de solicitud"
                      className="min-h-[38px] rounded-xl border border-zinc-200 p-2 text-zinc-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Panel Global de Alta + Configuración cuando se despliega */}
      {showGlobalSetup && (
        <CompanyLicensesPanel
          creatorEmail={creatorEmail}
          platformSettings={platformSettings}
          companies={companies}
          sharedAppUrl={sharedAppUrl}
          onNotify={onNotify}
        />
      )}

      {/* Desglose Individual Expandible por Empresa */}
      <div className="space-y-3">
        {filteredCompanies.length === 0 ? (
          <div className="kronos-surface rounded-2xl border border-zinc-300 p-8 text-center space-y-2">
            <Building2 className="mx-auto h-8 w-8 text-zinc-400" />
            <p className="text-sm font-bold text-zinc-800">
              {companies.length === 0
                ? 'Aún no has registrado empresas activas'
                : 'No hay empresas que coincidan con tu filtro'}
            </p>
            <p className="text-xs text-zinc-500">
              Aprueba una solicitud Gmail arriba con 7 días de acceso o usa &quot;Nueva Empresa / Config Prueba&quot;.
            </p>
          </div>
        ) : (
          filteredCompanies.map((c) => {
            const st = computeCompanyLicenseStatus(c);
            const isExpanded = expandedCompanyId === c.id;
            const analytics = companyAnalytics.get(c.id);
            const busy = busyId === c.id;

            const statusBadge = st.status === 'SUSPENDED'
              ? {label: 'SUSPENDIDO', cls: 'bg-red-600 text-white'}
              : st.status === 'EXPIRED'
              ? {label: 'VENCIDO', cls: 'bg-red-600 text-white'}
              : st.daysRemaining <= alertDays
              ? {label: `POR VENCER (${st.daysRemaining}d)`, cls: 'bg-amber-400 text-zinc-950'}
              : st.inTrial
              ? {label: `PRUEBA GRATIS (${st.daysRemaining}d)`, cls: 'bg-zinc-900 text-white'}
              : {label: `ACTIVA (${st.daysRemaining}d)`, cls: 'bg-emerald-600 text-white'};

            return (
              <div
                key={c.id}
                className="kronos-surface rounded-2xl border border-zinc-300 overflow-hidden transition-all"
              >
                {/* Fila Principal de la Empresa (1 clic para desglosar) */}
                <button
                  type="button"
                  onClick={() => setExpandedCompanyId(isExpanded ? null : c.id)}
                  className="w-full p-4 sm:p-5 text-left flex flex-wrap items-center justify-between gap-3 hover:bg-zinc-100/70 transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-base font-extrabold text-zinc-950">
                        {c.companyName}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${statusBadge.cls}`}
                      >
                        {statusBadge.label}
                      </span>
                      {c.ruc && (
                        <span className="font-mono text-[11px] text-zinc-600">RUC {c.ruc}</span>
                      )}
                    </div>
                    <div className="text-xs text-zinc-600 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                      <span>Dueño: <strong>{c.ownerName}</strong> ({c.ownerEmail})</span>
                      {c.activationCode && (
                        <span className="font-mono text-[11px] font-bold text-zinc-800">
                          Código: {c.activationCode}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="hidden sm:flex items-center gap-3 text-right text-xs">
                      <div>
                        <div className="font-mono font-extrabold tabular-nums text-zinc-900">
                          {analytics?.activeBuses.length || 0} activos
                          {analytics && analytics.deletedBusesCount > 0
                            ? ` · ${analytics.deletedBusesCount} elim.`
                            : ''}
                        </div>
                        <div className="text-[10px] text-zinc-500">Flota</div>
                      </div>
                      <div>
                        <div className="font-mono font-extrabold tabular-nums text-zinc-900">
                          {analytics?.totalScans || 0} reg.
                        </div>
                        <div className="text-[10px] text-zinc-500">Histórico</div>
                      </div>
                    </div>

                    <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-300 bg-white text-zinc-700">
                      {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </div>
                  </div>
                </button>

                {/* Desglose Completo al Expandir */}
                {isExpanded && (
                  <div className="border-t border-zinc-200 bg-zinc-50/90 p-4 sm:p-5 space-y-4">
                    {/* Controles Rápidos de Suspensión / Reactivación */}
                    <div className="rounded-xl border border-zinc-200 bg-white p-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {!c.manualSuspended && st.active ? (
                          <button
                            type="button"
                            disabled={busy || !isOnline}
                            onClick={() => handleToggleSuspend(c, true)}
                            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-red-700 disabled:opacity-50"
                          >
                            <Ban className="h-4 w-4" />
                            <span>Suspender Servicio</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy || !isOnline}
                            onClick={() => handleToggleSuspend(c, false)}
                            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            <span>Reactivar Servicio</span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={busy || !isOnline}
                          onClick={() => handleExtendDays(c, 7)}
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
                        >
                          <CalendarPlus className="h-4 w-4" />
                          <span>+7 Días</span>
                        </button>

                        <button
                          type="button"
                          disabled={busy || !isOnline}
                          onClick={() => handleExtendDays(c, 30)}
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-zinc-800 disabled:opacity-50 whitespace-nowrap"
                        >
                          <CalendarPlus className="h-4 w-4" />
                          <span>+30 Días</span>
                        </button>
                      </div>
                    </div>

                    {/* Resumen de Contingencia Histórica */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className="rounded-xl border border-zinc-200 bg-white p-3">
                        <div className="text-[10px] font-bold uppercase text-zinc-500">
                          Registros Este Mes
                        </div>
                        <div className="mt-0.5 font-mono text-lg font-extrabold tabular-nums text-zinc-950">
                          {analytics?.monthScans || 0}
                        </div>
                      </div>
                      <div className="rounded-xl border border-zinc-200 bg-white p-3">
                        <div className="text-[10px] font-bold uppercase text-zinc-500">
                          Histórico Total
                        </div>
                        <div className="mt-0.5 font-mono text-lg font-extrabold tabular-nums text-zinc-950">
                          {analytics?.totalScans || 0}
                        </div>
                      </div>
                      <div className="rounded-xl border border-zinc-200 bg-white p-3">
                        <div className="text-[10px] font-bold uppercase text-zinc-500">
                          Pasajeros Únicos
                        </div>
                        <div className="mt-0.5 font-mono text-lg font-extrabold tabular-nums text-zinc-950">
                          {analytics?.uniqueDnis || 0}
                        </div>
                      </div>
                      <div className="rounded-xl border border-zinc-200 bg-white p-3">
                        <div className="text-[10px] font-bold uppercase text-zinc-500">
                          Vencimiento Ciclo
                        </div>
                        <div className="mt-0.5 font-mono text-xs font-extrabold text-zinc-950 flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-zinc-500" />
                          <span>
                            {st.effectiveEndsAtMs > 0
                              ? new Date(st.effectiveEndsAtMs).toLocaleDateString('es-PE')
                              : 'Sin fecha'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Desglose por Bus (Activos + Eliminados con Historial Conservado) */}
                    <div className="rounded-xl border border-zinc-200 bg-white p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-extrabold text-zinc-900">
                          <History className="h-4 w-4 text-zinc-700" />
                          <span>
                            Desglose por Bus (Activos y Eliminados — Respaldo Histórico)
                          </span>
                        </div>
                        {analytics && analytics.deletedBusesCount > 0 && (
                          <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                            {analytics.deletedBusesCount} bus(es) eliminado(s) con historial intacto
                          </span>
                        )}
                      </div>

                      {!analytics || analytics.busSummaries.length === 0 ? (
                        <p className="text-xs text-zinc-500 py-2">
                          Esta empresa aún no registra buses ni escaneos diarios.
                        </p>
                      ) : (
                        <div className="divide-y divide-zinc-100">
                          {analytics.busSummaries.map((b) => (
                            <div
                              key={b.busId}
                              className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {b.deleted ? (
                                  <Archive className="h-4 w-4 text-amber-600 shrink-0" />
                                ) : (
                                  <Bus className="h-4 w-4 text-zinc-800 shrink-0" />
                                )}
                                <span className="font-mono font-extrabold text-zinc-900">
                                  {b.plate}
                                </span>
                                {b.deleted ? (
                                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                                    Bus eliminado · Historial conservado
                                  </span>
                                ) : (
                                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                                    Activo
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-3 font-mono text-[11px] text-zinc-700 tabular-nums">
                                <span>Mes: <strong>{b.monthScans}</strong></span>
                                <span>Total: <strong>{b.totalScans}</strong></span>
                                <span>DNIs: <strong>{b.uniquePassengers}</strong></span>
                                {b.lastDate && <span className="text-zinc-500">Últ: {b.lastDate}</span>}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
