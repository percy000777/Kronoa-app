import React, {useMemo, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  AlertTriangle,
  Building2,
  Bus,
  Calendar,
  CheckCircle2,
  CreditCard,
  Eye,
  FileText,
  QrCode,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  formatLimaCutoffDateFull,
  getBillingState,
} from '../services/billingState';
import type {
  AccessGrant,
  ApisPeruQuotaInfo,
  AuditLogEntry,
  BusUnit,
  CompanyLicense,
  DailyRecord,
  GaritaSignatures,
  PaymentRequest,
  PlatformSettingsConfig,
} from '../types';
import {PaymentHistoryList} from './PaymentHistoryList';
import {PaymentReportModal} from './PaymentReportModal';
import {ProviderContactCard} from './ProviderContactCard';

interface EmpresaDashboardTabProps {
  user: User;
  company: CompanyLicense | null;
  platformSettings: PlatformSettingsConfig;
  buses: BusUnit[];
  activeBus: BusUnit;
  records: DailyRecord[];
  signatures: GaritaSignatures[];
  accessGrants: AccessGrant[];
  auditLogs: AuditLogEntry[];
  myPayments: PaymentRequest[];
  apisperuQuota?: ApisPeruQuotaInfo | null;
  todayStr: string;
  isOnline: boolean;
  readOnlyPreview?: boolean;
  onSelectBus: (busId: string) => void;
  onOpenConfigTab?: () => void;
  onNotify: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}

export const EmpresaDashboardTab: React.FC<EmpresaDashboardTabProps> = ({
  user,
  company,
  platformSettings,
  buses,
  activeBus,
  records,
  signatures,
  accessGrants,
  auditLogs,
  myPayments,
  apisperuQuota,
  todayStr,
  isOnline,
  readOnlyPreview = false,
  onSelectBus,
  onOpenConfigTab,
  onNotify,
}) => {
  const [reportModalOpen, setReportModalOpen] = useState(false);

  const activeBuses = useMemo(() => buses.filter((b) => !b.archived), [buses]);
  const archivedCount = useMemo(() => buses.filter((b) => b.archived).length, [buses]);

  const billing = useMemo(
    () =>
      getBillingState({
        manualSuspended: company?.manualSuspended,
        subscriptionEndsAtMs: company?.subscriptionEndsAtMs,
      }),
    [company?.manualSuspended, company?.subscriptionEndsAtMs]
  );

  const activeDrivers = useMemo(
    () => accessGrants.filter((g) => g.role === 'chofer' && g.active && g.status !== 'BAJA'),
    [accessGrants]
  );

  const todayStats = useMemo(() => {
    const boardedDnis = new Set<string>();
    let alerts = 0;
    for (const r of records) {
      if (r.date !== todayStr || r.voided) continue;
      if (r.workerStatus === 'NO_PERTENECE') {
        alerts += 1;
      } else if (r.mode === 'ingreso_manana' && r.workerStatus !== 'CESADO') {
        boardedDnis.add(r.dni);
      }
    }
    const todaySigs = signatures.filter((s) => s.date === todayStr && (s.driver || s.garita || s.returnReceipt));
    return {
      uniqueBoarded: boardedDnis.size,
      alerts,
      garitasCount: todaySigs.length,
    };
  }, [records, signatures, todayStr]);

  const companyAuditLogs = useMemo(() => {
    if (!company) return auditLogs;
    return auditLogs.filter((l) => !l.companyId || l.companyId === company.id);
  }, [auditLogs, company]);

  const cutoffLabel = formatLimaCutoffDateFull(
    company?.fechaVencimiento || billing.cutoffDateYmd
  );

  return (
    <div className="space-y-4">
      {readOnlyPreview && (
        <div className="rounded-2xl border border-sky-300 bg-sky-50 px-4 py-3 text-xs sm:text-sm text-sky-950 flex items-center gap-2.5">
          <Eye className="h-4 w-4 text-sky-700 shrink-0" />
          <span>
            <strong>Modo Solo Lectura (Creador):</strong> estás viendo el resumen operativo de{' '}
            <strong>{company?.companyName}</strong>. Este acceso quedó registrado en su auditoría.
          </span>
        </div>
      )}

      {/* Company Hero */}
      <div className="rounded-2xl border border-emerald-500/35 bg-gradient-to-br from-zinc-950 via-[#0d1915] to-black p-4 sm:p-5 text-white shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-emerald-400">
              <Building2 className="h-4 w-4" />
              <span>Panel de Empresa</span>
            </div>
            <h1 className="mt-1 text-xl font-black text-white truncate">
              {company?.companyName || activeBus.clientCompany}
            </h1>
            <p className="text-xs text-zinc-400">
              {company?.ruc ? `RUC ${company.ruc} · ` : ''}
              Responsable: {company?.ownerName || user.displayName || user.email}
            </p>
          </div>

          {!readOnlyPreview && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setReportModalOpen(true)}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs sm:text-sm font-extrabold text-zinc-950 hover:bg-emerald-400 transition-colors"
              >
                <CreditCard className="h-4 w-4" />
                <span>Reportar pago</span>
              </button>
              {onOpenConfigTab && (
                <button
                  type="button"
                  onClick={onOpenConfigTab}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 text-xs font-bold text-zinc-200 hover:bg-zinc-800"
                >
                  <Bus className="h-4 w-4" />
                  <span>Gestionar flota y choferes</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-3">
            <div className="text-[11px] font-semibold text-zinc-400">Buses activos</div>
            <div className="mt-1 flex items-baseline gap-1.5 text-xl font-black text-white tabular-nums">
              <span>{activeBuses.length}</span>
              {archivedCount > 0 && !readOnlyPreview && onOpenConfigTab && (
                <button
                  type="button"
                  onClick={onOpenConfigTab}
                  className="text-xs font-bold text-amber-300 hover:text-amber-200 underline underline-offset-2"
                >
                  ({archivedCount} arch.)
                </button>
              )}
              {archivedCount > 0 && (readOnlyPreview || !onOpenConfigTab) && (
                <span className="text-xs font-medium text-zinc-400">({archivedCount} arch.)</span>
              )}
            </div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-3">
            <div className="text-[11px] font-semibold text-zinc-400">Choferes activos</div>
            <div className="mt-1 text-xl font-black text-white tabular-nums">{activeDrivers.length}</div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-3">
            <div className="text-[11px] font-semibold text-zinc-400">Pasajeros hoy</div>
            <div className="mt-1 text-xl font-black text-emerald-400 tabular-nums">
              {todayStats.uniqueBoarded}
            </div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-3">
            <div className="text-[11px] font-semibold text-zinc-400">Garitas firmadas hoy</div>
            <div className="mt-1 text-xl font-black text-amber-300 tabular-nums">
              {todayStats.garitasCount}
            </div>
          </div>
        </div>
      </div>

      {/* Billing & Commercial Status */}
      <section
        className={`rounded-2xl border p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
          billing.state === 'SUSPENDED'
            ? 'border-rose-300 bg-rose-50 text-rose-950'
            : billing.state === 'GRACE' || billing.state === 'WARNING'
            ? 'border-amber-300 bg-amber-50 text-amber-950'
            : 'border-emerald-200 bg-white text-zinc-900'
        }`}
      >
        <div className="flex items-start gap-3 min-w-0">
          {billing.state === 'ACTIVE' ? (
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          )}
          <div className="space-y-0.5 text-xs sm:text-sm">
            <div className="font-extrabold">
              {billing.state === 'SUSPENDED'
                ? 'Servicio suspendido'
                : billing.state === 'GRACE'
                ? `Mensualidad vencida (corte ${cutoffLabel} · en gracia)`
                : billing.state === 'WARNING'
                ? `Próximo vencimiento: ${cutoffLabel} (faltan ${billing.daysUntilCutoff} día(s))`
                : `Servicio al día · Vence el ${cutoffLabel}`}
            </div>
            <p className="text-xs opacity-85">
              Tarifa acordada: <strong>S/ {Number(company?.tarifaMensualPen || 0).toFixed(2)} / mes</strong> ·
              Pico del ciclo: <strong>{company?.picoBusesCiclo || activeBuses.length} bus(es)</strong> · Sin límite de buses.
            </p>
          </div>
        </div>

        {!readOnlyPreview && (
          <button
            type="button"
            onClick={() => setReportModalOpen(true)}
            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-4 text-xs font-extrabold text-white hover:bg-zinc-800 shrink-0"
          >
            <Calendar className="h-3.5 w-3.5" />
            <span>Reportar Yape / Plin / Transferencia</span>
          </button>
        )}
      </section>

      {apisperuQuota &&
        (apisperuQuota.warning80 ||
          (apisperuQuota.globalMonthLimit > 0 &&
            apisperuQuota.globalMonthUsed / apisperuQuota.globalMonthLimit >= 0.8)) && (
          <section className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950 flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm space-y-0.5">
              <div className="font-extrabold">
                Alerta APISPERU al {apisperuQuota.percentUsed ?? Math.round((apisperuQuota.globalMonthUsed / Math.max(1, apisperuQuota.globalMonthLimit)) * 100)}% del tope mensual
              </div>
              <p className="text-xs opacity-90">
                Consultas del mes: {apisperuQuota.globalMonthUsed} / {apisperuQuota.globalMonthLimit}. El padrón de empresa y caché local continúan operando sin límite; para DNIs nuevos puedes usar ingreso manual o coordinar con el proveedor.
              </p>
            </div>
          </section>
        )}

      {/* Active Fleet Summary */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-2xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bus className="h-5 w-5 text-zinc-800" />
            <h2 className="text-base font-extrabold text-zinc-950">Estado de flota hoy ({todayStr})</h2>
          </div>
          {todayStats.alerts > 0 && (
            <span className="rounded-lg bg-rose-100 px-2.5 py-1 text-xs font-extrabold text-rose-800">
              {todayStats.alerts} alerta(s) seguridad
            </span>
          )}
        </div>

        {activeBuses.length === 0 ? (
          <p className="text-sm text-zinc-500 py-4 text-center">
            Aún no hay buses activos registrados en tu flota.
          </p>
        ) : (
          <div className="divide-y divide-zinc-100">
            {activeBuses.map((b) => {
              const busPax = new Set(
                records
                  .filter(
                    (r) =>
                      r.date === todayStr &&
                      !r.voided &&
                      (r.busId ? r.busId === b.id : r.plate === b.plate) &&
                      r.mode === 'ingreso_manana' &&
                      r.workerStatus !== 'NO_PERTENECE' &&
                      r.workerStatus !== 'CESADO'
                  )
                  .map((r) => r.dni)
              ).size;
              const busDrivers = accessGrants.filter(
                (g) => g.role === 'chofer' && g.active && g.allowedBusIds.includes(b.id)
              );
              const sigToday = signatures.find((s) => s.busId === b.id && s.date === todayStr);

              return (
                <div
                  key={b.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-black text-zinc-950">{b.plate}</span>
                      <span className="text-xs font-semibold text-zinc-600">{b.route}</span>
                      <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-bold text-zinc-700">
                        {b.shift}
                      </span>
                    </div>
                    <div className="text-xs text-zinc-500 mt-0.5 flex flex-wrap gap-x-3">
                      <span>Conductor: {b.driverName}</span>
                      <span>
                        <Users className="inline h-3 w-3 mr-0.5" />
                        {busDrivers.length} chofer(es)
                      </span>
                      <span>
                        <FileText className="inline h-3 w-3 mr-0.5" />
                        Garita:{' '}
                        {sigToday?.returnReceipt
                          ? `Devuelta (${sigToday.returnReceipt.status})`
                          : sigToday?.driver || sigToday?.garita
                          ? 'Firmada'
                          : 'Pendiente'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-extrabold text-emerald-800 tabular-nums">
                      {busPax} pasajero(s)
                    </span>
                    {!readOnlyPreview && (
                      <button
                        type="button"
                        onClick={() => onSelectBus(b.id)}
                        className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800 hover:bg-zinc-50"
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        <span>Seleccionar</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Payments & Provider Contact */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <PaymentHistoryList payments={myPayments} title="Mis pagos reportados" />
        <ProviderContactCard
          platformSettings={platformSettings}
          companyName={company?.companyName}
          userEmail={user.email || ''}
        />
      </div>

      {/* Company Audit Log (visible to Owner, shows Creador read-only accesses & changes) */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-2xs space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-zinc-800" />
          <div>
            <h2 className="text-base font-extrabold text-zinc-950">Auditoría de tu cuenta</h2>
            <p className="text-xs text-zinc-500">
              Registro de altas, cambios y accesos de soporte en modo solo lectura.
            </p>
          </div>
        </div>
        {companyAuditLogs.length === 0 ? (
          <p className="text-xs text-zinc-500">Aún no hay eventos registrados.</p>
        ) : (
          <div className="divide-y divide-zinc-100 max-h-72 overflow-y-auto">
            {companyAuditLogs.slice(0, 30).map((log) => (
              <div key={log.id} className="py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs">
                <div className="min-w-0">
                  <span className="font-mono font-bold text-zinc-900">{log.accion}</span>{' '}
                  <span className="text-zinc-700">{log.detalle}</span>
                </div>
                <div className="text-[11px] text-zinc-500 shrink-0">
                  {log.quien} · {new Date(log.fechaMs).toLocaleString('es-PE', {timeZone: 'America/Lima'})}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {!readOnlyPreview && company && (
        <PaymentReportModal
          open={reportModalOpen}
          user={user}
          usuarioNombre={company.ownerName || user.displayName || user.email || 'Empresa'}
          empresaId={company.id}
          empresaName={company.companyName}
          tarifaMensualPen={company.tarifaMensualPen || 0}
          platformSettings={platformSettings}
          isOnline={isOnline}
          onClose={() => setReportModalOpen(false)}
          onSubmitted={() => {
            setReportModalOpen(false);
            onNotify('Pago reportado. El administrador lo revisará y confirmará en breve.', 'ok');
          }}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
