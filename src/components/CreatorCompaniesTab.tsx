import React, {useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  Ban,
  BellRing,
  Bot,
  Building2,
  Bus,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CreditCard,
  Eye,
  History,
  MessageCircle,
  PhoneCall,
  Save,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Stamp,
  Trash2,
  Users,
  Webhook,
  X,
  XCircle,
} from 'lucide-react';
import {
  activarPlan,
  computeDriverLicenseStatus,
  deleteDriverLicense,
  grantDriverLicenseDays,
  rejectPaymentRequest,
  savePlatformSettings,
  setAutoActivationEnabled,
  toggleDriverLicenseSuspension,
} from '../services/firebaseDb';
import type {
  AccessRequest,
  AuditLogEntry,
  BusUnit,
  CompanyLicense,
  DailyRecord,
  DriverLicense,
  GaritaSignatures,
  PaymentRequest,
  PendingConfirmation,
  PlatformSettingsConfig,
  PricingPackage,
} from '../types';
import {CompanyLicensesPanel} from './CompanyLicensesPanel';
import {GaritaArchiveSection} from './GaritaArchiveSection';

interface CreatorCompaniesTabProps {
  creatorEmail: string;
  platformSettings: PlatformSettingsConfig;
  driverLicenses?: DriverLicense[];
  companies?: CompanyLicense[];
  accessRequests?: AccessRequest[];
  payments?: PaymentRequest[];
  auditLogs?: AuditLogEntry[];
  pricingPackages?: PricingPackage[];
  buses: BusUnit[];
  records: DailyRecord[];
  garitaSignatures?: GaritaSignatures[];
  todayStr: string;
  isOnline: boolean;
  sharedAppUrl?: string;
  onOpenTab?: (tab: 'make' | 'config') => void;
  onRequestConfirm?: (conf: PendingConfirmation) => void;
  onNotify?: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}

function normalizeWaPhone(raw?: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 9 && digits.startsWith('9')) {
    return `51${digits}`;
  }
  return digits;
}

export const CreatorCompaniesTab: React.FC<CreatorCompaniesTabProps> = ({
  creatorEmail,
  platformSettings,
  driverLicenses = [],
  companies = [],
  payments = [],
  auditLogs = [],
  buses,
  records,
  garitaSignatures = [],
  todayStr,
  isOnline,
  sharedAppUrl,
  onOpenTab,
  onRequestConfirm,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'TRIAL' | 'ACTIVE' | 'EXPIRING' | 'BLOCKED'>('ALL');
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [showContactCard, setShowContactCard] = useState(false);
  const [showRenewalPanel, setShowRenewalPanel] = useState(false);
  const [showPaymentsPanel, setShowPaymentsPanel] = useState(true);
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<'pendiente' | 'aprobado' | 'rechazado' | 'todos'>('pendiente');
  const [paymentTypeFilter, setPaymentTypeFilter] = useState<'todos' | 'chofer' | 'empresa'>('todos');
  const [paymentSearch, setPaymentSearch] = useState('');
  const [busyPaymentId, setBusyPaymentId] = useState<string | null>(null);
  const [rejectingPagoId, setRejectingPagoId] = useState<string | null>(null);
  const [rejectReasonInput, setRejectReasonInput] = useState('');
  const [previewComprobante, setPreviewComprobante] = useState<{title: string; value: string} | null>(null);
  const [togglingAuto, setTogglingAuto] = useState(false);
  const [expandedDriverPaymentsUid, setExpandedDriverPaymentsUid] = useState<string | null>(null);
  const [showAuditPanel, setShowAuditPanel] = useState(false);
  const [showDirectory, setShowDirectory] = useState(false);
  const [directoryTab, setDirectoryTab] = useState<'drivers' | 'companies'>('drivers');
  const [showHistoryArchive, setShowHistoryArchive] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const sealedCount = useMemo(
    () => garitaSignatures.filter((s) => Boolean(s.driver || s.garita || s.returnReceipt)).length,
    [garitaSignatures]
  );

  const renewalRequests = useMemo(
    () =>
      driverLicenses
        .filter((lic) => Boolean(lic.renewalRequestedAtMs && lic.renewalRequestedAtMs > 0))
        .sort((a, b) => (b.renewalRequestedAtMs || 0) - (a.renewalRequestedAtMs || 0)),
    [driverLicenses]
  );

  const pendingPayments = useMemo(
    () => payments.filter((p) => p.estado === 'pendiente'),
    [payments]
  );

  const operationCodeCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of payments) {
      const code = p.codigo_operacion.trim().toUpperCase();
      if (!code) continue;
      counts.set(code, (counts.get(code) || 0) + 1);
    }
    return counts;
  }, [payments]);

  const filteredPayments = useMemo(() => {
    const q = paymentSearch.trim().toLowerCase();
    return payments.filter((p) => {
      if (paymentStatusFilter !== 'todos' && p.estado !== paymentStatusFilter) return false;
      if (paymentTypeFilter !== 'todos' && p.tipo !== paymentTypeFilter) return false;
      if (q) {
        const hay = `${p.usuario_nombre} ${p.usuario_email} ${p.codigo_operacion} ${p.plan_solicitado_nombre} ${p.metodo_pago}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [payments, paymentStatusFilter, paymentTypeFilter, paymentSearch]);

  useEffect(() => {
    if (renewalRequests.length === 0) {
      setShowRenewalPanel(false);
    }
  }, [renewalRequests.length]);

  // Configuración simple de contacto del Creador
  const [providerName, setProviderName] = useState(
    platformSettings.providerName || 'Desarrollador KRONOS'
  );
  const [providerWhatsapp, setProviderWhatsapp] = useState(
    platformSettings.providerWhatsapp || ''
  );
  const [providerEmail, setProviderEmail] = useState(
    platformSettings.providerEmail || creatorEmail
  );
  const [trialDays, setTrialDays] = useState(String(platformSettings.trialDays || 7));
  const [savingContact, setSavingContact] = useState(false);

  useEffect(() => {
    setProviderName(platformSettings.providerName || 'Desarrollador KRONOS');
    setProviderWhatsapp(platformSettings.providerWhatsapp || '');
    setProviderEmail(platformSettings.providerEmail || creatorEmail);
    setTrialDays(String(platformSettings.trialDays || 7));
  }, [platformSettings, creatorEmail]);

  const alertDays = platformSettings.alertDaysBefore || 3;

  const driverAnalytics = useMemo(() => {
    const map = new Map<
      string,
      {
        buses: BusUnit[];
        todayScans: number;
        totalScans: number;
      }
    >();

    for (const lic of driverLicenses) {
      const emailLower = lic.email.toLowerCase();
      const matchedBuses = buses.filter(
        (b) =>
          b.ownerUid === lic.uid ||
          (b.driverEmail || '').toLowerCase() === emailLower ||
          (b.creatorEmail || '').toLowerCase() === emailLower
      );
      const busIdSet = new Set(matchedBuses.map((b) => b.id));
      const matchedRecords = records.filter(
        (r) =>
          (r.busId ? busIdSet.has(r.busId) : false) ||
          (r.driverEmail || '').toLowerCase() === emailLower
      );
      const todayScans = matchedRecords.filter((r) => r.date === todayStr).length;
      map.set(lic.uid, {
        buses: matchedBuses,
        todayScans,
        totalScans: matchedRecords.length,
      });
    }
    return map;
  }, [driverLicenses, buses, records, todayStr]);

  const kpis = useMemo(() => {
    let trialCount = 0;
    let paidActiveCount = 0;
    let blockedCount = 0;
    for (const lic of driverLicenses) {
      const st = computeDriverLicenseStatus(lic);
      if (!st.active) {
        blockedCount += 1;
      } else if (st.inTrial) {
        trialCount += 1;
      } else {
        paidActiveCount += 1;
      }
    }
    return {
      total: driverLicenses.length,
      trialCount,
      paidActiveCount,
      blockedCount,
    };
  }, [driverLicenses]);

  const filteredDrivers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return driverLicenses
      .filter((lic) => {
        const st = computeDriverLicenseStatus(lic);
        if (statusFilter === 'TRIAL' && (!st.active || !st.inTrial)) return false;
        if (statusFilter === 'ACTIVE' && !st.active) return false;
        if (statusFilter === 'EXPIRING' && (!st.active || st.daysRemaining > alertDays)) return false;
        if (statusFilter === 'BLOCKED' && st.active) return false;
        if (q) {
          const analytics = driverAnalytics.get(lic.uid);
          const busText = (analytics?.buses || [])
            .map((b) => `${b.clientCompany} ${b.plate} ${b.route}`)
            .join(' ');
          const hay = `${lic.displayName} ${lic.email} ${lic.busName || ''} ${lic.renewalNote || ''} ${busText}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (b.renewalRequestedAtMs || 0) - (a.renewalRequestedAtMs || 0));
  }, [driverLicenses, statusFilter, search, alertDays, driverAnalytics]);

  const handleGrantDays = async (lic: DriverLicense, days: number) => {
    setBusyUid(lic.uid);
    try {
      await grantDriverLicenseDays(lic, days);
      onNotify?.(`Se agregaron +${days} días a ${lic.displayName}.`, 'ok');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'No se pudieron agregar días.', 'err');
    } finally {
      setBusyUid(null);
    }
  };

  const handleToggleSuspend = async (lic: DriverLicense, suspend: boolean) => {
    setBusyUid(lic.uid);
    try {
      await toggleDriverLicenseSuspension(
        lic,
        suspend,
        suspend ? 'Acceso pausado por el desarrollador de KRONOS.' : ''
      );
      onNotify?.(
        suspend
          ? `Acceso pausado para ${lic.displayName}.`
          : `Acceso reactivado para ${lic.displayName}.`,
        suspend ? 'info' : 'ok'
      );
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'No se pudo cambiar el estado.', 'err');
    } finally {
      setBusyUid(null);
    }
  };

  const handleDeleteDriver = (lic: DriverLicense) => {
    const execute = async () => {
      setBusyUid(lic.uid);
      try {
        await deleteDriverLicense(lic.uid);
        onNotify?.(`Registro de ${lic.displayName} eliminado.`, 'info');
      } catch (err) {
        onNotify?.(err instanceof Error ? err.message : 'No se pudo eliminar.', 'err');
      } finally {
        setBusyUid(null);
      }
    };

    if (onRequestConfirm) {
      onRequestConfirm({
        title: `Eliminar a ${lic.displayName}`,
        description: `Se quitará la licencia de ${lic.email} de tu lista. Si vuelve a iniciar sesión recibirá una nueva prueba gratis.`,
        confirmLabel: 'Eliminar',
        destructive: true,
        onConfirm: execute,
      });
    } else {
      void execute();
    }
  };

  const handleToggleAutoActivation = async () => {
    setTogglingAuto(true);
    const next = !platformSettings.autoActivationEnabled;
    try {
      await setAutoActivationEnabled(creatorEmail, next, platformSettings);
      onNotify?.(
        next
          ? 'Activación automática ACTIVADA (bot /api/webhook-pagos habilitado).'
          : 'Activación automática DESACTIVADA (modo aprobación manual).',
        'info'
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'No se pudo cambiar la activación automática.',
        'err'
      );
    } finally {
      setTogglingAuto(false);
    }
  };

  const handleApprovePayment = (pago: PaymentRequest) => {
    const execute = async () => {
      setBusyPaymentId(pago.id);
      try {
        const res = await activarPlan(pago.id, 'manual', creatorEmail);
        onNotify?.(
          `Pago aprobado para ${pago.usuario_nombre}. Plan activado (${res.allowedBuses} bus(es) · ${res.allowedUsers} usuario(s)).`,
          'ok'
        );
      } catch (err) {
        onNotify?.(
          err instanceof Error ? err.message : 'No se pudo aprobar y activar el plan.',
          'err'
        );
      } finally {
        setBusyPaymentId(null);
      }
    };

    if (onRequestConfirm) {
      onRequestConfirm({
        title: `Aprobar pago S/ ${pago.monto.toFixed(2)}`,
        description: `Se activará "${pago.plan_solicitado_nombre}" para ${pago.usuario_nombre} (${pago.usuario_email}) con código ${pago.codigo_operacion}.`,
        confirmLabel: 'Aprobar y Activar Plan',
        onConfirm: execute,
      });
    } else {
      void execute();
    }
  };

  const handleConfirmRejectPayment = async (pago: PaymentRequest) => {
    if (rejectReasonInput.trim().length < 3) {
      onNotify?.('Indica un motivo de rechazo (mínimo 3 caracteres).', 'err');
      return;
    }
    setBusyPaymentId(pago.id);
    try {
      await rejectPaymentRequest(pago.id, rejectReasonInput.trim(), creatorEmail);
      onNotify?.(`Pago ${pago.codigo_operacion} marcado como rechazado.`, 'info');
      setRejectingPagoId(null);
      setRejectReasonInput('');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'No se pudo rechazar el pago.', 'err');
    } finally {
      setBusyPaymentId(null);
    }
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingContact(true);
    try {
      await savePlatformSettings(creatorEmail, {
        ...platformSettings,
        trialDays: Math.max(1, Math.min(30, Math.round(Number(trialDays) || 7))),
        alertDaysBefore: platformSettings.alertDaysBefore || 3,
        publicAppUrl: platformSettings.publicAppUrl || '',
        providerName: providerName.trim() || 'Desarrollador KRONOS',
        providerWhatsapp: providerWhatsapp.trim(),
        providerEmail: providerEmail.trim().toLowerCase() || creatorEmail,
      });
      onNotify?.('Tu contacto de renovaciones se guardó correctamente.', 'ok');
      setShowContactCard(false);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'No se pudo guardar.', 'err');
    } finally {
      setSavingContact(false);
    }
  };

  const renderDriverCard = (lic: DriverLicense) => {
    const st = computeDriverLicenseStatus(lic);
    const analytics = driverAnalytics.get(lic.uid);
    const busy = busyUid === lic.uid;
    const endDateLabel =
      st.effectiveEndsAtMs > 0
        ? new Date(st.effectiveEndsAtMs).toLocaleDateString('es-PE', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          })
        : '---';

    const busSummaryText =
      analytics && analytics.buses.length > 0
        ? analytics.buses.map((b) => `${b.clientCompany} (${b.plate})`).join(' · ')
        : lic.busName || 'Sin bus configurado aún';

    const statusBadge =
      st.status === 'SUSPENDED'
        ? {label: 'PAUSADO', cls: 'bg-red-600 text-white'}
        : st.status === 'EXPIRED'
        ? {label: 'VENCIDO · 0 DÍAS', cls: 'bg-red-600 text-white'}
        : st.daysRemaining <= alertDays
        ? {label: `POR VENCER · ${st.daysRemaining}D`, cls: 'bg-amber-400 text-zinc-950'}
        : st.inTrial
        ? {label: `PRUEBA GRATIS · ${st.daysRemaining}D`, cls: 'bg-zinc-900 text-white'}
        : {label: `PLAN ACTIVO · ${st.daysRemaining}D`, cls: 'bg-emerald-600 text-white'};

    const driverWa = normalizeWaPhone(lic.phone);
    const waMsg = encodeURIComponent(
      `Hola ${lic.displayName}, te saluda ${providerName} de KRONOS. Tu cuenta (${lic.email}) tiene estado: ${statusBadge.label}.`
    );
    const waHref = driverWa ? `https://wa.me/${driverWa}?text=${waMsg}` : '';
    const driverPayments = payments.filter(
      (p) => p.usuario_id === lic.uid || p.usuario_email === lic.email.toLowerCase()
    );
    const showDriverPayments = expandedDriverPaymentsUid === lic.uid;

    return (
      <div
        key={lic.uid}
        className="kronos-surface rounded-2xl border border-zinc-300 p-4 sm:p-5 space-y-3 bg-white"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-display text-base font-extrabold text-zinc-950">
                {lic.displayName}
              </span>
              {lic.accountType === 'empresa' && (
                <span className="rounded-md bg-blue-100 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-blue-900">
                  EMPRESA
                </span>
              )}
              <span
                className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide tabular-nums ${statusBadge.cls}`}
              >
                {statusBadge.label}
              </span>
              {lic.renewalRequestedAtMs && lic.renewalRequestedAtMs > 0 && (
                <span className="rounded-md bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-zinc-950 animate-pulse">
                  SOLICITA RENOVACIÓN
                </span>
              )}
            </div>

            <div className="text-xs text-zinc-600 flex flex-wrap items-center gap-x-3 gap-y-0.5">
              <span className="font-mono font-semibold text-zinc-800">{lic.email}</span>
              <span className="inline-flex items-center gap-1 text-zinc-700">
                <Clock className="h-3.5 w-3.5 text-zinc-500" />
                <span>Vence: {endDateLabel}</span>
              </span>
              {lic.packageName && (
                <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-bold text-zinc-700">
                  {lic.packageName}
                </span>
              )}
            </div>

            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-800 pt-0.5">
              <Bus className="h-3.5 w-3.5 text-amber-600 shrink-0" />
              <span>{busSummaryText}</span>
            </div>

            {lic.renewalRequestedAtMs && lic.renewalRequestedAtMs > 0 && (
              <div className="mt-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-950">
                {lic.renewalNote || 'El conductor o empresa solicitó actualización o renovación de su plan.'}
              </div>
            )}
          </div>

          <div className="flex items-center gap-3 text-right text-xs shrink-0">
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5">
              <div className="font-mono text-sm font-extrabold tabular-nums text-zinc-950">
                {analytics?.todayScans || 0}
              </div>
              <div className="text-[10px] text-zinc-500">Hoy</div>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5">
              <div className="font-mono text-sm font-extrabold tabular-nums text-zinc-950">
                {analytics?.totalScans || 0}
              </div>
              <div className="text-[10px] text-zinc-500">Total</div>
            </div>
          </div>
        </div>

        {/* Acciones en 1 clic */}
        <div className="border-t border-zinc-200 pt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy || !isOnline}
              onClick={() => void handleGrantDays(lic, 7)}
              className="min-h-[38px] inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
            >
              <CalendarPlus className="h-3.5 w-3.5" />
              <span>+7 días</span>
            </button>

            <button
              type="button"
              disabled={busy || !isOnline}
              onClick={() => void handleGrantDays(lic, 30)}
              className="min-h-[38px] inline-flex items-center gap-1 rounded-xl bg-zinc-900 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50 whitespace-nowrap"
            >
              <CalendarPlus className="h-3.5 w-3.5" />
              <span>+30 días</span>
            </button>

            <button
              type="button"
              disabled={busy || !isOnline}
              onClick={() => void handleGrantDays(lic, 365)}
              className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs font-bold text-zinc-800 hover:bg-zinc-100 disabled:opacity-50 whitespace-nowrap"
            >
              <CalendarPlus className="h-3.5 w-3.5" />
              <span>+1 año</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setExpandedDriverPaymentsUid((prev) => (prev === lic.uid ? null : lic.uid))
              }
              className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs font-bold text-zinc-800 hover:bg-zinc-100 whitespace-nowrap"
            >
              <CreditCard className="h-3.5 w-3.5 text-zinc-600" />
              <span>Pagos ({driverPayments.length})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {waHref && (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>WhatsApp</span>
              </a>
            )}

            {!lic.manualSuspended && st.active ? (
              <button
                type="button"
                disabled={busy || !isOnline}
                onClick={() => void handleToggleSuspend(lic, true)}
                className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50 whitespace-nowrap"
              >
                <Ban className="h-3.5 w-3.5" />
                <span>Pausar</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={busy || !isOnline}
                onClick={() => void handleToggleSuspend(lic, false)}
                className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 whitespace-nowrap"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Activar</span>
              </button>
            )}

            <button
              type="button"
              disabled={busy || !isOnline}
              onClick={() => handleDeleteDriver(lic)}
              title="Eliminar de la lista"
              className="min-h-[38px] inline-flex items-center justify-center rounded-xl border border-red-200 bg-red-50 px-2.5 text-red-700 hover:bg-red-100 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {showDriverPayments && (
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 space-y-1.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wide text-zinc-700">
              Historial de Pagos ({driverPayments.length})
            </div>
            {driverPayments.length === 0 ? (
              <p className="text-xs text-zinc-500">Sin pagos reportados.</p>
            ) : (
              driverPayments.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-bold text-zinc-900">{p.plan_solicitado_nombre}</span>{' '}
                    <span className="font-mono text-zinc-600">
                      · {p.metodo_pago} Op: {p.codigo_operacion}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-extrabold text-zinc-950">
                      S/ {p.monto.toFixed(2)}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${
                        p.estado === 'aprobado'
                          ? 'bg-emerald-100 text-emerald-800'
                          : p.estado === 'rechazado'
                          ? 'bg-red-100 text-red-800'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {p.estado}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Encabezado Intuitivo del Creador */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 sm:p-5 text-white shadow-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900 shrink-0">
              <Users className="h-5 w-5 text-emerald-400" />
            </div>
            <div>
              <h1 className="font-display text-lg font-extrabold tracking-tight text-white">
                Panel del Creador · Empresas, Conductores y Planes
              </h1>
              <p className="text-xs text-zinc-400">
                Cada empresa o conductor nuevo recibe 7 días gratis. Gestiona licencias, automatización y archivo de garita.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Switch maestro de activación automática (Bot futuro Yape/Plin) */}
            <button
              type="button"
              disabled={togglingAuto || !isOnline}
              onClick={handleToggleAutoActivation}
              className={`min-h-[40px] inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition-colors disabled:opacity-50 whitespace-nowrap ${
                platformSettings.autoActivationEnabled
                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
              }`}
              title="Habilita o desactiva el modo automático para la conexión futura con bot de pagos"
            >
              <Bot className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>
                Activación automática:{' '}
                <strong className={platformSettings.autoActivationEnabled ? 'text-emerald-300' : 'text-amber-300'}>
                  {platformSettings.autoActivationEnabled ? 'ON' : 'OFF'}
                </strong>
              </span>
            </button>

            {onOpenTab && (
              <button
                type="button"
                onClick={() => onOpenTab('make')}
                className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-400/15 px-3.5 py-2 text-xs font-extrabold text-amber-200 hover:bg-amber-400/25 whitespace-nowrap"
              >
                <Webhook className="h-4 w-4" />
                <span>Automatización</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowContactCard((v) => !v)}
              className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-extrabold text-emerald-300 hover:bg-emerald-500/25 whitespace-nowrap"
            >
              <PhoneCall className="h-4 w-4" />
              <span>{showContactCard ? 'Ocultar Mi Contacto' : 'Mi WhatsApp / Contacto'}</span>
            </button>
          </div>
        </div>

        {/* 5 Indicadores Claros */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
            <div className="font-mono text-xl font-extrabold tabular-nums text-white">
              {kpis.total}
            </div>
            <div className="text-[11px] font-semibold text-zinc-400">Conductores</div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
            <div className="font-mono text-xl font-extrabold tabular-nums text-amber-300">
              {kpis.trialCount}
            </div>
            <div className="text-[11px] font-semibold text-zinc-400">Prueba 7d</div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
            <div className="font-mono text-xl font-extrabold tabular-nums text-emerald-400">
              {kpis.paidActiveCount}
            </div>
            <div className="text-[11px] font-semibold text-zinc-400">Activos</div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
            <div className="font-mono text-xl font-extrabold tabular-nums text-red-400">
              {kpis.blockedCount}
            </div>
            <div className="text-[11px] font-semibold text-zinc-400">Vencidos</div>
          </div>
          <div className="col-span-2 sm:col-span-1 rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
            <div className="font-mono text-xl font-extrabold tabular-nums text-amber-400">
              {pendingPayments.length}
            </div>
            <div className="text-[11px] font-semibold text-zinc-400">Pagos por Aprobar</div>
          </div>
        </div>

        {/* Alerta Principal: Pagos Reportados Pendientes de Validación */}
        {pendingPayments.length > 0 && (
          <button
            type="button"
            onClick={() => setShowPaymentsPanel(true)}
            className="w-full min-h-[46px] flex items-center justify-between gap-3 rounded-xl border-2 border-emerald-400 bg-emerald-500/20 px-4 py-2.5 text-left text-emerald-100 hover:bg-emerald-500/30 transition-colors"
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-400" />
              </span>
              <CreditCard className="h-4 w-4 text-emerald-300 shrink-0" />
              <span className="text-xs sm:text-sm font-extrabold truncate">
                {pendingPayments.length}{' '}
                {pendingPayments.length === 1
                  ? 'pago reportado pendiente de aprobación'
                  : 'pagos reportados pendientes de aprobación'}
              </span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-400 px-2.5 py-1 text-[11px] font-extrabold text-zinc-950 shrink-0">
              Revisar Ahora
            </span>
          </button>
        )}

        {/* Botón de Alerta: Solicitudes de renovación simples */}
        {renewalRequests.length > 0 && (
          <button
            type="button"
            onClick={() => setShowRenewalPanel((v) => !v)}
            className="w-full min-h-[46px] flex items-center justify-between gap-3 rounded-xl border-2 border-amber-400 bg-amber-400/20 px-4 py-2.5 text-left text-amber-100 hover:bg-amber-400/30 transition-colors"
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-400" />
              </span>
              <BellRing className="h-4 w-4 text-amber-300 shrink-0" />
              <span className="text-xs sm:text-sm font-extrabold truncate">
                Alerta de Renovación: {renewalRequests.length}{' '}
                {renewalRequests.length === 1 ? 'solicitud pendiente' : 'solicitudes pendientes'}
              </span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-extrabold text-zinc-950 shrink-0">
              <span>{showRenewalPanel ? 'Ocultar' : 'Renovar Plan'}</span>
              {showRenewalPanel ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </span>
          </button>
        )}
      </div>

      {/* Cola Centralizada de Aprobación de Pagos (`pagos`) */}
      <div className="kronos-surface rounded-2xl border border-zinc-300 overflow-hidden bg-white">
        <button
          type="button"
          onClick={() => setShowPaymentsPanel((v) => !v)}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-zinc-50 transition-colors"
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-800 shrink-0">
              <CreditCard className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-xs sm:text-sm font-extrabold text-zinc-950 truncate">
                Cola de Pagos Reportados y Activación de Planes
              </span>
              <span className="block text-[11px] text-zinc-500">
                {pendingPayments.length} pendiente(s) · {payments.length} total · Webhook futuro: POST /api/webhook-pagos
              </span>
            </span>
          </span>
          <span className="inline-flex items-center gap-2 shrink-0">
            {pendingPayments.length > 0 && (
              <span className="rounded-full bg-amber-400 px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-zinc-950">
                {pendingPayments.length}
              </span>
            )}
            {showPaymentsPanel ? (
              <ChevronUp className="h-4 w-4 text-zinc-500" />
            ) : (
              <ChevronDown className="h-4 w-4 text-zinc-500" />
            )}
          </span>
        </button>

        {showPaymentsPanel && (
          <div className="border-t border-zinc-200 p-4 space-y-3 bg-zinc-50/70">
            {/* Filtros */}
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={paymentSearch}
                  onChange={(e) => setPaymentSearch(e.target.value)}
                  placeholder="Buscar por usuario, correo, plan o código de operación..."
                  className="min-h-[40px] w-full rounded-xl border border-zinc-300 bg-white pl-9 pr-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <select
                value={paymentStatusFilter}
                onChange={(e) => setPaymentStatusFilter(e.target.value as typeof paymentStatusFilter)}
                className="min-h-[40px] rounded-xl border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-800"
              >
                <option value="pendiente">Pendientes ({pendingPayments.length})</option>
                <option value="aprobado">
                  Aprobados ({payments.filter((p) => p.estado === 'aprobado').length})
                </option>
                <option value="rechazado">
                  Rechazados ({payments.filter((p) => p.estado === 'rechazado').length})
                </option>
                <option value="todos">Todos ({payments.length})</option>
              </select>
              <select
                value={paymentTypeFilter}
                onChange={(e) => setPaymentTypeFilter(e.target.value as typeof paymentTypeFilter)}
                className="min-h-[40px] rounded-xl border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-800"
              >
                <option value="todos">Todos los roles</option>
                <option value="empresa">Empresas</option>
                <option value="chofer">Choferes</option>
              </select>
            </div>

            {filteredPayments.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-6 text-center text-xs text-zinc-500">
                No hay pagos reportados en el filtro seleccionado.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredPayments.map((pago) => {
                  const isBusy = busyPaymentId === pago.id;
                  const codeNorm = pago.codigo_operacion.trim().toUpperCase();
                  const isDuplicateCode = (operationCodeCounts.get(codeNorm) || 0) > 1;
                  const totalAllowedUsers =
                    pago.tipo === 'chofer' ? 1 : pago.buses_plan + pago.buses_adicionales + 1;
                  const reportDate = pago.fecha_reporte_ms
                    ? new Date(pago.fecha_reporte_ms).toLocaleString('es-PE', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : 'Reciente';
                  const isImageProof = Boolean(
                    pago.comprobante && pago.comprobante.startsWith('data:image/')
                  );
                  const isRejecting = rejectingPagoId === pago.id;

                  return (
                    <div
                      key={pago.id}
                      className={`rounded-2xl border p-4 space-y-3 bg-white ${
                        pago.estado === 'pendiente'
                          ? 'border-amber-300 shadow-xs'
                          : 'border-zinc-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-extrabold text-zinc-950">
                              {pago.usuario_nombre}
                            </span>
                            <span
                              className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                                pago.tipo === 'empresa'
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : 'bg-amber-100 text-amber-900'
                              }`}
                            >
                              {pago.tipo === 'empresa' ? 'Empresa' : 'Chofer'}
                            </span>
                            <span
                              className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                                pago.estado === 'aprobado'
                                  ? 'bg-emerald-600 text-white'
                                  : pago.estado === 'rechazado'
                                  ? 'bg-red-600 text-white'
                                  : 'bg-amber-400 text-zinc-950'
                              }`}
                            >
                              {pago.estado}
                              {pago.estado === 'aprobado' && pago.aprobado_por
                                ? ` · ${pago.aprobado_por}`
                                : ''}
                            </span>
                            {isDuplicateCode && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-red-100 border border-red-300 px-2 py-0.5 text-[10px] font-extrabold text-red-800 uppercase">
                                <AlertTriangle className="h-3 w-3" />
                                <span>Código repetido</span>
                              </span>
                            )}
                          </div>

                          <div className="text-xs text-zinc-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="font-mono">{pago.usuario_email}</span>
                            <span>· Reportado: {reportDate}</span>
                          </div>

                          <div className="text-xs text-zinc-800 pt-0.5">
                            Plan: <strong>{pago.plan_solicitado_nombre}</strong> ·{' '}
                            <span className="font-semibold">
                              {pago.tipo === 'chofer'
                                ? '1 bus · 1 usuario'
                                : `${pago.buses_plan} + ${pago.buses_adicionales} extra = ${
                                    pago.buses_plan + pago.buses_adicionales
                                  } buses (${totalAllowedUsers} usuarios)`}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-xs pt-0.5">
                            <span className="rounded-lg bg-zinc-100 px-2.5 py-1 font-semibold text-zinc-800">
                              Método: {pago.metodo_pago}
                            </span>
                            <span className="rounded-lg bg-zinc-100 px-2.5 py-1 font-mono font-bold text-zinc-900">
                              Op: {pago.codigo_operacion}
                            </span>
                            {pago.comprobante && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewComprobante({
                                    title: `Comprobante · ${pago.usuario_nombre} (Op: ${pago.codigo_operacion})`,
                                    value: pago.comprobante || '',
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                <span>{isImageProof ? 'Ver Captura' : 'Ver Nota'}</span>
                              </button>
                            )}
                          </div>

                          {pago.estado === 'rechazado' && pago.motivo_rechazo && (
                            <div className="mt-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-900">
                              Motivo: {pago.motivo_rechazo}
                            </div>
                          )}
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-[10px] font-bold uppercase text-zinc-500">
                            Monto Reportado
                          </div>
                          <div className="font-mono text-lg font-extrabold tabular-nums text-emerald-700">
                            S/ {pago.monto.toFixed(2)}
                          </div>
                        </div>
                      </div>

                      {pago.estado === 'pendiente' && (
                        <div className="border-t border-zinc-200 pt-3 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy || !isOnline}
                              onClick={() => handleApprovePayment(pago)}
                              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              <span>{isBusy ? 'Activando...' : 'Aprobar y activar plan'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy || !isOnline}
                              onClick={() => {
                                setRejectingPagoId(isRejecting ? null : pago.id);
                                setRejectReasonInput('');
                              }}
                              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-extrabold text-red-800 hover:bg-red-100 disabled:opacity-50"
                            >
                              <XCircle className="h-4 w-4" />
                              <span>Rechazar</span>
                            </button>
                          </div>

                          {isRejecting && (
                            <div className="flex flex-col sm:flex-row gap-2 pt-1">
                              <input
                                type="text"
                                value={rejectReasonInput}
                                onChange={(e) => setRejectReasonInput(e.target.value)}
                                placeholder="Escribe el motivo del rechazo (ej. código no encontrado o monto incompleto)..."
                                className="min-h-[38px] flex-1 rounded-xl border border-red-300 bg-white px-3 text-xs text-zinc-900 focus:border-red-500 focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleConfirmRejectPayment(pago)}
                                className="min-h-[38px] rounded-xl bg-red-600 px-4 text-xs font-extrabold text-white hover:bg-red-700 disabled:opacity-50"
                              >
                                Confirmar Rechazo
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Panel de Solicitudes de Renovación (desplegado al tocar el botón de alerta) */}
      {showRenewalPanel && renewalRequests.length > 0 && (
        <div className="rounded-2xl border-2 border-amber-400 bg-amber-50/90 p-4 space-y-3 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BellRing className="h-4 w-4 text-amber-700 shrink-0" />
              <h2 className="text-xs sm:text-sm font-extrabold text-amber-950">
                Solicitudes de Renovación de Plan ({renewalRequests.length})
              </h2>
            </div>
            <span className="text-[11px] font-semibold text-amber-900">
              Al otorgar días (+7, +30 o +1 año), la alerta se cerrará automáticamente.
            </span>
          </div>
          <div className="space-y-3">{renewalRequests.map((lic) => renderDriverCard(lic))}</div>
        </div>
      )}

      {/* Mi Contacto para Renovaciones (desplegable) */}
      {showContactCard && (
        <form
          onSubmit={handleSaveContact}
          className="kronos-surface rounded-2xl border border-zinc-300 p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-600 shrink-0" />
            <div>
              <h2 className="text-sm font-extrabold text-zinc-950">
                Tu Contacto para que Conductores y Empresas Renueven su Plan
              </h2>
              <p className="text-xs text-zinc-600">
                Cuando terminen sus 7 días gratis, los conductores y empresas verán estos datos para escribirte.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="block">
              <span className="text-xs font-bold text-zinc-700">Tu Nombre</span>
              <input
                type="text"
                value={providerName}
                onChange={(e) => setProviderName(e.target.value)}
                placeholder="Ej. Percy Acuña"
                className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 bg-white px-3 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-zinc-700">Tu WhatsApp</span>
              <input
                type="tel"
                value={providerWhatsapp}
                onChange={(e) => setProviderWhatsapp(e.target.value)}
                placeholder="Ej. 987654321"
                className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-zinc-700">Tu Correo Gmail</span>
              <input
                type="email"
                value={providerEmail}
                onChange={(e) => setProviderEmail(e.target.value)}
                placeholder={creatorEmail}
                className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 bg-white px-3 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-zinc-700">Días Gratis Iniciales</span>
              <input
                type="number"
                min={1}
                max={30}
                value={trialDays}
                onChange={(e) => setTrialDays(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
              />
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingContact || !isOnline}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>{savingContact ? 'Guardando...' : 'Guardar Contacto'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Ventana Desplegable 1: Lista de Conductores y Empresas */}
      <div className="kronos-surface rounded-2xl border border-zinc-300 overflow-hidden bg-white">
        <button
          type="button"
          onClick={() => setShowDirectory((v) => !v)}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-zinc-50 transition-colors"
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-800 shrink-0">
              <Users className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-xs sm:text-sm font-extrabold text-zinc-950 truncate">
                Lista de Conductores y Empresas
              </span>
              <span className="block text-[11px] text-zinc-500">
                {driverLicenses.length} conductor{driverLicenses.length === 1 ? '' : 'es'} ·{' '}
                {companies.length} empresa{companies.length === 1 ? '' : 's'}
              </span>
            </span>
          </span>
          <span className="inline-flex items-center gap-2 shrink-0">
            <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 font-mono text-[11px] font-bold text-zinc-700">
              {driverLicenses.length + companies.length}
            </span>
            {showDirectory ? (
              <ChevronUp className="h-4 w-4 text-zinc-500" />
            ) : (
              <ChevronDown className="h-4 w-4 text-zinc-500" />
            )}
          </span>
        </button>

        {showDirectory && (
          <div className="border-t border-zinc-200 p-4 space-y-4 bg-zinc-50/70">
            {/* Selector interno: Conductores vs Empresas */}
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-zinc-200 bg-white p-1">
              <button
                type="button"
                onClick={() => setDirectoryTab('drivers')}
                className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition-colors ${
                  directoryTab === 'drivers'
                    ? 'bg-zinc-900 text-white shadow-xs'
                    : 'text-zinc-700 hover:bg-zinc-100'
                }`}
              >
                <Users className="h-3.5 w-3.5 shrink-0" />
                <span>Conductores ({driverLicenses.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setDirectoryTab('companies')}
                className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition-colors ${
                  directoryTab === 'companies'
                    ? 'bg-zinc-900 text-white shadow-xs'
                    : 'text-zinc-700 hover:bg-zinc-100'
                }`}
              >
                <Building2 className="h-3.5 w-3.5 shrink-0" />
                <span>Empresas ({companies.length})</span>
              </button>
            </div>

            {directoryTab === 'drivers' ? (
              <div className="space-y-3">
                {/* Buscador y Filtros */}
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Buscar conductor o empresa por nombre, correo, bus o placa..."
                      className="min-h-[40px] w-full rounded-xl border border-zinc-300 bg-white pl-9 pr-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                    className="min-h-[40px] rounded-xl border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-800 focus:border-emerald-600 focus:outline-none"
                  >
                    <option value="ALL">Todos ({driverLicenses.length})</option>
                    <option value="TRIAL">En Prueba 7d ({kpis.trialCount})</option>
                    <option value="ACTIVE">Activos ({kpis.trialCount + kpis.paidActiveCount})</option>
                    <option value="EXPIRING">Por Vencer</option>
                    <option value="BLOCKED">Vencidos / Pausados ({kpis.blockedCount})</option>
                  </select>
                </div>

                {filteredDrivers.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-8 text-center space-y-2">
                    <Users className="mx-auto h-8 w-8 text-zinc-400" />
                    <p className="text-sm font-bold text-zinc-800">
                      {driverLicenses.length === 0
                        ? 'Aún no hay conductores ni empresas registradas'
                        : 'No hay conductores que coincidan con tu búsqueda'}
                    </p>
                    <p className="text-xs text-zinc-500">
                      Apenas un conductor o empresa inicie sesión en KRONOS, aparecerá aquí automáticamente con sus 7 días gratis.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredDrivers.map((lic) => renderDriverCard(lic))}
                  </div>
                )}
              </div>
            ) : (
              <CompanyLicensesPanel
                creatorEmail={creatorEmail}
                platformSettings={platformSettings}
                companies={companies}
                payments={payments}
                sharedAppUrl={sharedAppUrl}
                onNotify={onNotify}
              />
            )}
          </div>
        )}
      </div>

      {/* Ventana Desplegable 2: Archivos Históricos de Garita (PDF y Excel Sellados) */}
      <div className="kronos-surface rounded-2xl border border-zinc-300 overflow-hidden bg-white">
        <button
          type="button"
          onClick={() => setShowHistoryArchive((v) => !v)}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-zinc-50 transition-colors"
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-800 shrink-0">
              <Stamp className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-xs sm:text-sm font-extrabold text-zinc-950 truncate">
                Archivos Históricos de Garita (PDF y Excel Sellados)
              </span>
              <span className="block text-[11px] text-zinc-500">
                Historial de 6 meses con manifiestos firmados y sellados de toda la flota
              </span>
            </span>
          </span>
          <span className="inline-flex items-center gap-2 shrink-0">
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-mono text-[11px] font-bold text-amber-900">
              {sealedCount}
            </span>
            {showHistoryArchive ? (
              <ChevronUp className="h-4 w-4 text-zinc-500" />
            ) : (
              <ChevronDown className="h-4 w-4 text-zinc-500" />
            )}
          </span>
        </button>

        {showHistoryArchive && (
          <div className="border-t border-zinc-200 p-3 sm:p-4 bg-zinc-50/70">
            <GaritaArchiveSection
              signatures={garitaSignatures}
              buses={buses}
              records={records}
              todayStr={todayStr}
              title="PDF y Excel Sellados de Garita — Creador"
              subtitle="Repositorio completo de manifiestos de garita firmados y sellados de todas las empresas (últimos 6 meses)."
            />
          </div>
        )}
      </div>

      {/* Ventana Desplegable 3: Auditoría de Activaciones y Cambios */}
      <div className="kronos-surface rounded-2xl border border-zinc-300 overflow-hidden bg-white">
        <button
          type="button"
          onClick={() => setShowAuditPanel((v) => !v)}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-zinc-50 transition-colors"
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-100 text-zinc-800 shrink-0">
              <History className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-xs sm:text-sm font-extrabold text-zinc-950 truncate">
                Registro de Auditoría (Quién aprobó, cambió unidades o activó planes)
              </span>
              <span className="block text-[11px] text-zinc-500">
                Bitácora inmutable de acciones manuales y automáticas del sistema
              </span>
            </span>
          </span>
          <span className="inline-flex items-center gap-2 shrink-0">
            <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 font-mono text-[11px] font-bold text-zinc-700">
              {auditLogs.length}
            </span>
            {showAuditPanel ? (
              <ChevronUp className="h-4 w-4 text-zinc-500" />
            ) : (
              <ChevronDown className="h-4 w-4 text-zinc-500" />
            )}
          </span>
        </button>

        {showAuditPanel && (
          <div className="border-t border-zinc-200 p-4 bg-zinc-50/70">
            {auditLogs.length === 0 ? (
              <p className="text-xs text-zinc-500 text-center py-4">
                Aún no hay eventos de auditoría registrados.
              </p>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-xs space-y-0.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-extrabold text-zinc-900">
                        {log.accion}
                      </span>
                      <span className="text-[11px] text-zinc-500">
                        {log.fechaMs
                          ? new Date(log.fechaMs).toLocaleString('es-PE', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : 'Reciente'}
                      </span>
                    </div>
                    <div className="text-zinc-800 font-semibold">
                      Objetivo: {log.objetivo} · Por: <span className="font-mono">{log.quien}</span>
                    </div>
                    {log.detalle && <p className="text-zinc-600">{log.detalle}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Herramientas Avanzadas Plegadas por Defecto */}
      <div className="kronos-surface rounded-2xl border border-zinc-300 overflow-hidden bg-white">
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold text-zinc-700 hover:bg-zinc-50 transition-colors"
        >
          <span className="inline-flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-zinc-500" />
            <span>Opciones Avanzadas (Dominio, ApisPeru y Automatización)</span>
          </span>
          {showAdvanced ? (
            <ChevronUp className="h-4 w-4 text-zinc-500" />
          ) : (
            <ChevronDown className="h-4 w-4 text-zinc-500" />
          )}
        </button>

        {showAdvanced && (
          <div className="border-t border-zinc-200 p-4 space-y-4 bg-zinc-50/70">
            {onOpenTab && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onOpenTab('config')}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                >
                  <Settings className="h-4 w-4" />
                  <span>Dominio, ApisPeru y Respaldos</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenTab('make')}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                >
                  <Webhook className="h-4 w-4" />
                  <span>Automatización (Make, Zapier, n8n, Webhook)</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Visor inline de comprobante */}
      {previewComprobante && (
        <div className="fixed inset-0 z-50 bg-zinc-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white shadow-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-zinc-200 flex items-center justify-between gap-2 bg-zinc-50">
              <span className="text-xs font-extrabold text-zinc-900 truncate">
                {previewComprobante.title}
              </span>
              <button
                type="button"
                onClick={() => setPreviewComprobante(null)}
                className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-4 max-h-[75vh] overflow-y-auto">
              {previewComprobante.value.startsWith('data:image/') ? (
                <img
                  src={previewComprobante.value}
                  alt="Comprobante de pago"
                  className="w-full rounded-xl border border-zinc-200 object-contain"
                />
              ) : (
                <pre className="whitespace-pre-wrap rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-800 font-mono">
                  {previewComprobante.value}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
