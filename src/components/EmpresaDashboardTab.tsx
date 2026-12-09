import React, {useMemo, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  AlertTriangle,
  BookOpen,
  Building2,
  Bus,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  CreditCard,
  Eye,
  FileText,
  History,
  QrCode,
  ShieldCheck,
  Sparkles,
  Users,
  X,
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

function addDaysYmd(ymd: string, delta: number): string {
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return ymd;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function formatDayShortLabel(ymd: string, todayStr: string): string {
  if (ymd === todayStr) return `Hoy (${ymd.slice(5).split('-').reverse().join('/')})`;
  const parsed = new Date(`${ymd}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return ymd;
  const wd = new Intl.DateTimeFormat('es-PE', {weekday: 'short', timeZone: 'UTC'})
    .format(parsed)
    .replace('.', '');
  return `${wd.charAt(0).toUpperCase() + wd.slice(1)} ${ymd.slice(5).split('-').reverse().join('/')}`;
}

const SHORT_GUIDES: Array<{id: string; title: string; summary: string; steps: string[]}> = [
  {
    id: 'create_driver',
    title: '1. Crear un chofer',
    summary: 'Asigna un usuario único por bus para que solo opere su unidad.',
    steps: [
      'Ve a Ajustes > Mis choferes y presiona "Crear chofer".',
      'Elige el bus asignado, escribe el nombre o alias y define si deseas clave automática o personalizada.',
      'Copia las credenciales o envíalas directo por WhatsApp con el enlace de la app desde la ventana única.',
    ],
  },
  {
    id: 'reset_password',
    title: '2. Restablecer una contraseña',
    summary: 'Genera una nueva clave en segundos si el chofer cambió de equipo o la olvidó.',
    steps: [
      'Entra a Ajustes > Mis choferes y ubica la cuenta del chofer.',
      'Pulsa "Restablecer clave" para generar una contraseña temporal y cerrar sus sesiones anteriores.',
      'Copia o comparte la nueva clave por WhatsApp al chofer.',
    ],
  },
  {
    id: 'archive_bus',
    title: '3. Archivar un bus y exportar su historial',
    summary: 'Libera choferes exclusivos y conserva sus registros por 28 días antes de la purga.',
    steps: [
      'En Ajustes > Mis buses presiona "Archivar" en la unidad que sale de servicio.',
      'Sus choferes exclusivos quedan desactivados al instante y puedes restaurar el bus si regresa antes de 28 días.',
      'Desde la sección "Buses archivados" usa "Exportar historial (Excel)" para descargar todos sus registros.',
    ],
  },
  {
    id: 'offline_ops',
    title: '4. Qué hacer sin internet',
    summary: 'El escaneo, registro manual y garita siguen funcionando en ruta sin señal.',
    steps: [
      'El chofer puede escanear o registrar manualmente; todo se guarda en la memoria del teléfono.',
      'Los DNIs del padrón o ya escaneados muestran el nombre al instante; los DNIs nuevos quedan pendientes y se completan solos al volver la señal.',
      'Si el chofer queda sin acceso por cambio de bus o cobertura, al reconectarse la sincronización automática sube todo sin duplicar filas.',
    ],
  },
];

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
  const [openGuideId, setOpenGuideId] = useState<string | null>(null);
  const onboardingStorageKey = `kronos_onboarding_dismissed_${company?.id || 'default'}`;
  const [onboardingDismissed, setOnboardingDismissed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(onboardingStorageKey) === '1';
    } catch {
      return false;
    }
  });

  const activeBuses = useMemo(() => buses.filter((b) => !b.archived), [buses]);
  const archivedCount = useMemo(() => buses.filter((b) => b.archived).length, [buses]);

  const billing = useMemo(
    () =>
      getBillingState({
        manualSuspended: company?.manualSuspended,
        subscriptionEndsAtMs: company?.subscriptionEndsAtMs,
        alertDaysBefore: platformSettings.alertDaysBefore || 3,
      }),
    [company?.manualSuspended, company?.subscriptionEndsAtMs, platformSettings.alertDaysBefore]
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
    const todaySigs = signatures.filter(
      (s) => s.date === todayStr && (s.driver || s.garita || s.returnReceipt)
    );
    return {
      uniqueBoarded: boardedDnis.size,
      alerts,
      garitasCount: todaySigs.length,
    };
  }, [records, signatures, todayStr]);

  // Resumen por bus activo hoy: embarcados, último escaneo, estado de garita y alerta "bus sin escaneos hoy"
  const busTodaySummaries = useMemo(() => {
    return activeBuses.map((b) => {
      const busRecordsToday = records.filter(
        (r) =>
          r.date === todayStr &&
          !r.voided &&
          (r.busId ? r.busId === b.id : r.plate.toUpperCase() === b.plate.toUpperCase())
      );
      const busPax = new Set(
        busRecordsToday
          .filter(
            (r) =>
              r.mode === 'ingreso_manana' &&
              r.workerStatus !== 'NO_PERTENECE' &&
              r.workerStatus !== 'CESADO'
          )
          .map((r) => r.dni)
      ).size;

      let lastScanTime = '';
      for (const rec of busRecordsToday) {
        if (rec.time && rec.time > lastScanTime) {
          lastScanTime = rec.time;
        }
      }

      const busDrivers = accessGrants.filter(
        (g) => g.role === 'chofer' && g.active && g.status !== 'BAJA' && g.allowedBusIds.includes(b.id)
      );
      const sigToday = signatures.find((s) => s.busId === b.id && s.date === todayStr);
      const garitaStatus = sigToday?.returnReceipt
        ? `Devuelta (${sigToday.returnReceipt.status})`
        : sigToday?.driver || sigToday?.garita
        ? 'Firmada'
        : 'Pendiente';

      return {
        bus: b,
        busPax,
        scansCount: busRecordsToday.length,
        lastScanTime,
        hasNoScansToday: busRecordsToday.length === 0,
        driversCount: busDrivers.length,
        garitaStatus,
        isGaritaSigned: Boolean(sigToday?.returnReceipt || sigToday?.driver || sigToday?.garita),
      };
    });
  }, [activeBuses, records, todayStr, accessGrants, signatures]);

  const busesWithoutScansCount = useMemo(
    () => busTodaySummaries.filter((item) => item.hasNoScansToday).length,
    [busTodaySummaries]
  );

  // Historial de últimos 7 días (America/Lima)
  const last7DaysHistory = useMemo(() => {
    const days: Array<{
      date: string;
      label: string;
      boardedCount: number;
      totalScans: number;
      signedGaritas: number;
      alerts: number;
    }> = [];

    for (let offset = 0; offset < 7; offset += 1) {
      const ymd = addDaysYmd(todayStr, -offset);
      const dayRecords = records.filter((r) => r.date === ymd && !r.voided);
      const uniqueBoarded = new Set(
        dayRecords
          .filter(
            (r) =>
              r.mode === 'ingreso_manana' &&
              r.workerStatus !== 'NO_PERTENECE' &&
              r.workerStatus !== 'CESADO'
          )
          .map((r) => `${r.busId || r.plate}::${r.dni}`)
      ).size;
      const alerts = dayRecords.filter((r) => r.workerStatus === 'NO_PERTENECE').length;
      const signedGaritas = signatures.filter(
        (s) => s.date === ymd && (s.driver || s.garita || s.returnReceipt)
      ).length;

      days.push({
        date: ymd,
        label: formatDayShortLabel(ymd, todayStr),
        boardedCount: uniqueBoarded,
        totalScans: dayRecords.length,
        signedGaritas,
        alerts,
      });
    }
    return days;
  }, [todayStr, records, signatures]);

  // Checklist primer inicio guiado
  const onboardingSteps = useMemo(() => {
    const hasBus = activeBuses.length > 0;
    const hasDriver = activeDrivers.length > 0;
    const hasScan = records.some((r) => !r.voided);
    const hasSignedGarita = signatures.some(
      (s) => Boolean(s.driver || s.garita || s.returnReceipt)
    );
    const steps = [
      {id: 'bus', label: 'Crear tu primer bus en Ajustes', done: hasBus},
      {id: 'driver', label: 'Crear un chofer y enviarle sus credenciales', done: hasDriver},
      {id: 'scan', label: 'Realizar el primer escaneo o registro manual', done: hasScan},
      {id: 'garita', label: 'Firmar y cerrar la hoja de Garita', done: hasSignedGarita},
    ];
    return {
      steps,
      completedCount: steps.filter((s) => s.done).length,
      allDone: steps.every((s) => s.done),
    };
  }, [activeBuses.length, activeDrivers.length, records, signatures]);

  const companyAuditLogs = useMemo(() => {
    if (!company) return auditLogs;
    return auditLogs.filter((l) => !l.companyId || l.companyId === company.id);
  }, [auditLogs, company]);

  const cutoffLabel = formatLimaCutoffDateFull(
    company?.fechaVencimiento || billing.cutoffDateYmd
  );

  const handleDismissOnboarding = () => {
    setOnboardingDismissed(true);
    try {
      window.localStorage.setItem(onboardingStorageKey, '1');
    } catch {
      // ignore storage errors
    }
  };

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
            <div className="text-[11px] font-semibold text-zinc-400">Embarcados hoy</div>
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

      {/* Primer inicio guiado */}
      {!readOnlyPreview && !onboardingDismissed && !onboardingSteps.allDone && (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-emerald-700 shrink-0" />
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-emerald-950">
                  Primer inicio guiado ({onboardingSteps.completedCount}/4 pasos)
                </h2>
                <p className="text-xs text-emerald-800">
                  Completa estos pasos para dejar tu flota operando en campo.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {onOpenConfigTab && (
                <button
                  type="button"
                  onClick={onOpenConfigTab}
                  className="min-h-[36px] rounded-lg bg-emerald-700 px-3 text-xs font-bold text-white hover:bg-emerald-800"
                >
                  Ir a Ajustes
                </button>
              )}
              <button
                type="button"
                aria-label="Ocultar guía inicial"
                onClick={handleDismissOnboarding}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-emerald-800 hover:bg-emerald-200/70"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {onboardingSteps.steps.map((step) => (
              <div
                key={step.id}
                className={`rounded-xl border px-3 py-2 flex items-center gap-2 text-xs font-semibold ${
                  step.done
                    ? 'border-emerald-300 bg-white text-emerald-900 line-through opacity-75'
                    : 'border-emerald-200 bg-white text-zinc-900'
                }`}
              >
                {step.done ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                ) : (
                  <Circle className="h-4 w-4 text-zinc-400 shrink-0" />
                )}
                <span>{step.label}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Billing & Commercial Status */}
      <section
        className={`rounded-2xl border p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
          billing.state === 'SUSPENDED' || billing.state === 'EXPORT_LOCKED'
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
            <AlertTriangle
              className={`h-5 w-5 shrink-0 mt-0.5 ${
                billing.state === 'SUSPENDED' || billing.state === 'EXPORT_LOCKED'
                  ? 'text-rose-600'
                  : 'text-amber-600'
              }`}
            />
          )}
          <div className="space-y-0.5 text-xs sm:text-sm">
            <div className="font-extrabold">
              {billing.state === 'SUSPENDED'
                ? 'Servicio suspendido'
                : billing.state === 'EXPORT_LOCKED'
                ? `Exportación PDF/Excel pausada (vencido desde ${cutoffLabel})`
                : billing.state === 'GRACE'
                ? `Mensualidad vencida (corte ${cutoffLabel} · en gracia)`
                : billing.state === 'WARNING'
                ? `Próximo vencimiento: ${cutoffLabel} (faltan ${billing.daysUntilCutoff} día(s))`
                : `Servicio al día · Vence el ${cutoffLabel}`}
            </div>
            <p className="text-xs opacity-85">
              Cuota: <strong>S/ {Number(company?.tarifaMensualPen || 0).toFixed(2)} / mes</strong> ·
              Pico del ciclo: <strong>{company?.picoBusesCiclo || activeBuses.length} bus(es)</strong>
              {billing.state === 'EXPORT_LOCKED'
                ? ' · El escaneo y la sincronización siguen activos.'
                : ' · Sin límite de buses.'}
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
            <span>Reportar pago</span>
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
                Alerta APISPERU al{' '}
                {apisperuQuota.percentUsed ??
                  Math.round(
                    (apisperuQuota.globalMonthUsed / Math.max(1, apisperuQuota.globalMonthLimit)) *
                      100
                  )}
                % del tope mensual
              </div>
              <p className="text-xs opacity-90">
                Consultas del mes: {apisperuQuota.globalMonthUsed} / {apisperuQuota.globalMonthLimit}.
                El padrón de empresa y caché local continúan operando sin límite; para DNIs nuevos
                puedes usar ingreso manual.
              </p>
            </div>
          </section>
        )}

      {/* Alertas operativas simples + Estado de flota hoy */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bus className="h-5 w-5 text-zinc-800" />
            <h2 className="text-base font-extrabold text-zinc-950">
              Embarcados y garitas de hoy ({todayStr})
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {busesWithoutScansCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-extrabold text-amber-900">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-700" />
                <span>{busesWithoutScansCount} bus(es) sin escaneos hoy</span>
              </span>
            )}
            {todayStats.alerts > 0 && (
              <span className="rounded-lg bg-rose-100 px-2.5 py-1 text-xs font-extrabold text-rose-800">
                {todayStats.alerts} alerta(s) seguridad
              </span>
            )}
          </div>
        </div>

        {activeBuses.length === 0 ? (
          <p className="text-sm text-zinc-500 py-4 text-center">
            Aún no hay buses activos registrados en tu flota.
          </p>
        ) : (
          <div className="divide-y divide-zinc-100">
            {busTodaySummaries.map((item) => {
              const b = item.bus;
              return (
                <div
                  key={b.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-black text-zinc-950">{b.plate}</span>
                      <span className="text-xs font-semibold text-zinc-600">{b.route}</span>
                      <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-bold text-zinc-700">
                        {b.shift}
                      </span>
                      {item.hasNoScansToday && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-extrabold text-amber-900">
                          <AlertTriangle className="h-3 w-3 text-amber-600" />
                          <span>Bus sin escaneos hoy</span>
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-zinc-500 flex flex-wrap gap-x-3 gap-y-1">
                      <span>Conductor: {b.driverName}</span>
                      <span>
                        <Users className="inline h-3 w-3 mr-0.5" />
                        {item.driversCount} chofer(es)
                      </span>
                      <span
                        className={
                          item.isGaritaSigned
                            ? 'font-bold text-emerald-700'
                            : 'font-semibold text-amber-700'
                        }
                      >
                        <FileText className="inline h-3 w-3 mr-0.5" />
                        Garita: {item.garitaStatus}
                      </span>
                      <span className="font-mono">
                        <Clock className="inline h-3 w-3 mr-0.5" />
                        Último escaneo: {item.lastScanTime || 'Sin escaneos'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-extrabold text-emerald-800 tabular-nums">
                      {item.busPax} embarcado(s)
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

      {/* Historial de 7 días */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-2xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-zinc-800" />
            <div>
              <h2 className="text-base font-extrabold text-zinc-950">Historial de 7 días</h2>
              <p className="text-xs text-zinc-500">
                Resumen diario de pasajeros embarcados, garitas firmadas y alertas en la última semana.
              </p>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-200 text-[11px] font-bold uppercase text-zinc-500">
                <th className="py-2 pr-3">Fecha</th>
                <th className="py-2 px-3 text-right">Embarcados</th>
                <th className="py-2 px-3 text-right">Escaneos</th>
                <th className="py-2 px-3 text-right">Garitas firmadas</th>
                <th className="py-2 pl-3 text-right">Alertas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {last7DaysHistory.map((day) => (
                <tr key={day.date} className={day.date === todayStr ? 'bg-emerald-50/40' : ''}>
                  <td className="py-2.5 pr-3 font-bold text-zinc-900 whitespace-nowrap">
                    {day.label}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-extrabold text-emerald-700 tabular-nums">
                    {day.boardedCount}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono text-zinc-700 tabular-nums">
                    {day.totalScans}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold text-zinc-800 tabular-nums">
                    {day.signedGaritas}
                  </td>
                  <td className="py-2.5 pl-3 text-right font-mono tabular-nums">
                    {day.alerts > 0 ? (
                      <span className="rounded bg-rose-100 px-1.5 py-0.5 font-bold text-rose-800">
                        {day.alerts}
                      </span>
                    ) : (
                      <span className="text-zinc-400">0</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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

      {/* 4 guías cortas */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-2xs space-y-3">
        <div className="flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-zinc-800" />
          <div>
            <h2 className="text-base font-extrabold text-zinc-950">Guías rápidas (4)</h2>
            <p className="text-xs text-zinc-500">
              Pasos breves para las tareas más comunes del dueño.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {SHORT_GUIDES.map((g) => {
            const isOpen = openGuideId === g.id;
            return (
              <div key={g.id} className="rounded-xl border border-zinc-200 bg-zinc-50/70 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenGuideId((prev) => (prev === g.id ? null : g.id))}
                  className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-zinc-100/80 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-extrabold text-zinc-950">{g.title}</div>
                    <div className="text-[11px] text-zinc-600">{g.summary}</div>
                  </div>
                  {isOpen ? (
                    <ChevronUp className="h-4 w-4 text-zinc-500 shrink-0" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-zinc-500 shrink-0" />
                  )}
                </button>
                {isOpen && (
                  <ol className="px-4 pb-3 pt-1 space-y-1.5 text-xs text-zinc-700 list-decimal pl-7 border-t border-zinc-200/80 bg-white">
                    {g.steps.map((s, idx) => (
                      <li key={idx}>{s}</li>
                    ))}
                  </ol>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Company Audit Log */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-2xs space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-zinc-800" />
          <div>
            <h2 className="text-base font-extrabold text-zinc-950">Auditoría de tu cuenta</h2>
            <p className="text-xs text-zinc-500">
              Registro de altas, cambios y accesos del administrador en modo solo lectura.
            </p>
          </div>
        </div>
        {companyAuditLogs.length === 0 ? (
          <p className="text-xs text-zinc-500">Aún no hay eventos registrados.</p>
        ) : (
          <div className="divide-y divide-zinc-100 max-h-72 overflow-y-auto">
            {companyAuditLogs.slice(0, 30).map((log) => (
              <div
                key={log.id}
                className="py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-mono font-bold text-zinc-900">{log.accion}</span>{' '}
                  <span className="text-zinc-700">{log.detalle}</span>
                </div>
                <div className="text-[11px] text-zinc-500 shrink-0">
                  {log.quien} ·{' '}
                  {new Date(log.fechaMs).toLocaleString('es-PE', {timeZone: 'America/Lima'})}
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
