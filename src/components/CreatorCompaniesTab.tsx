import React, {useEffect, useMemo, useState} from 'react';
import {
  Activity,
  Archive,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  Globe,
  Play,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  UserPlus,
  XCircle,
} from 'lucide-react';
import {
  fetchSystemPurgeStatus,
  triggerManualBusPurge,
  type SystemPurgeStatusOverview,
} from '../services/accountsApi';
import {
  fetchApisPeruAdminTelemetry,
  updateApisPeruAdminSettings,
} from '../services/dniResolver';
import {
  activarPlan,
  rejectPaymentRequest,
  savePlatformSettings,
} from '../services/firebaseDb';
import {formatLimaCutoffDateFull} from '../services/billingState';
import type {
  AccessGrant,
  ApisPeruAdminTelemetry,
  AuditLogEntry,
  BusUnit,
  CompanyLicense,
  DailyRecord,
  GaritaSignatures,
  PaymentRequest,
  PendingConfirmation,
  PlatformSettingsConfig,
} from '../types';
import {CompanyLicensesPanel} from './CompanyLicensesPanel';
import {CreatorApisPeruCenter} from './CreatorApisPeruCenter';
import {CreatorBillingAccountsList} from './CreatorBillingAccountsList';
import {CreatorCompanyPreviewModal} from './CreatorCompanyPreviewModal';
import {CreatorPaymentReviewModal} from './CreatorPaymentReviewModal';
import {GaritaArchiveSection} from './GaritaArchiveSection';
import {PaymentHistoryList} from './PaymentHistoryList';

interface CreatorCompaniesTabProps {
  creatorEmail: string;
  platformSettings: PlatformSettingsConfig;
  companies: CompanyLicense[];
  payments: PaymentRequest[];
  auditLogs: AuditLogEntry[];
  buses: BusUnit[];
  records: DailyRecord[];
  garitaSignatures: GaritaSignatures[];
  accessGrants: AccessGrant[];
  todayStr: string;
  isOnline: boolean;
  sharedAppUrl?: string;
  onOpenTab?: (tab: 'registro' | 'control' | 'garita' | 'config') => void;
  onRequestConfirm?: (conf: PendingConfirmation) => void;
  onNotify: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}

type CreatorSubTab = 'cobranza' | 'nueva' | 'sistema';

export const CreatorCompaniesTab: React.FC<CreatorCompaniesTabProps> = ({
  creatorEmail,
  platformSettings,
  companies,
  payments,
  auditLogs,
  buses,
  records,
  garitaSignatures,
  accessGrants,
  todayStr,
  isOnline,
  sharedAppUrl,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<CreatorSubTab>('cobranza');
  const [busyPaymentId, setBusyPaymentId] = useState<string | null>(null);
  const [pendingApprovalPago, setPendingApprovalPago] = useState<PaymentRequest | null>(null);
  const [rejectingPago, setRejectingPago] = useState<PaymentRequest | null>(null);
  const [rejectMotivo, setRejectMotivo] = useState('');
  const [previewComprobante, setPreviewComprobante] = useState<{title: string; value: string} | null>(
    null
  );
  const [previewCompany, setPreviewCompany] = useState<CompanyLicense | null>(null);

  // Global contact & domain settings
  const [providerName, setProviderName] = useState(platformSettings.providerName || 'KRONOS Flotas');
  const [providerWhatsapp, setProviderWhatsapp] = useState(platformSettings.providerWhatsapp || '');
  const [providerEmail, setProviderEmail] = useState(platformSettings.providerEmail || creatorEmail);
  const [publicAppUrl, setPublicAppUrl] = useState(platformSettings.publicAppUrl || '');
  const [alertDaysBefore, setAlertDaysBefore] = useState(String(platformSettings.alertDaysBefore || 3));
  const [savingSettings, setSavingSettings] = useState(false);

  // APISPERU admin telemetry
  const [showApisCenter, setShowApisCenter] = useState(false);
  const [apisperuTelemetry, setApisPeruTelemetry] = useState<ApisPeruAdminTelemetry | null>(null);
  const [loadingApisAdmin, setLoadingApisAdmin] = useState(false);
  const [savingApisAdmin, setSavingApisAdmin] = useState(false);
  const [editMonthlyLimit, setEditMonthlyLimit] = useState('4000');
  const [testRucInput, setTestRucInput] = useState('');
  const [testingRuc, setTestingRuc] = useState(false);
  const [testRucMsg, setTestRucMsg] = useState<{ok: boolean; text: string} | null>(null);

  // Estado del sistema: purga diaria de buses (28 días)
  const [purgeStatus, setPurgeStatus] = useState<SystemPurgeStatusOverview | null>(null);
  const [loadingPurgeStatus, setLoadingPurgeStatus] = useState(false);
  const [runningManualPurge, setRunningManualPurge] = useState(false);

  useEffect(() => {
    setProviderName(platformSettings.providerName || 'KRONOS Flotas');
    setProviderWhatsapp(platformSettings.providerWhatsapp || '');
    setProviderEmail(platformSettings.providerEmail || creatorEmail);
    setPublicAppUrl(platformSettings.publicAppUrl || '');
    setAlertDaysBefore(String(platformSettings.alertDaysBefore || 3));
  }, [platformSettings, creatorEmail]);

  const loadApisTelemetry = async () => {
    if (!isOnline) return;
    setLoadingApisAdmin(true);
    try {
      const data = await fetchApisPeruAdminTelemetry();
      if (data) {
        setApisPeruTelemetry(data);
        setEditMonthlyLimit(String(data.monthLimit || 4000));
      }
    } finally {
      setLoadingApisAdmin(false);
    }
  };

  const loadPurgeStatus = async () => {
    if (!isOnline) return;
    setLoadingPurgeStatus(true);
    try {
      const status = await fetchSystemPurgeStatus();
      setPurgeStatus(status);
    } catch {
      // ignore initial offline/server unavailable
    } finally {
      setLoadingPurgeStatus(false);
    }
  };

  const handleRunManualPurge = async () => {
    if (!isOnline) {
      onNotify('Necesitas conexión a internet para ejecutar la purga.', 'err');
      return;
    }
    setRunningManualPurge(true);
    try {
      const result = await triggerManualBusPurge();
      if (!result.executed) {
        onNotify('Ya hay una purga en ejecución en este momento.', 'info');
      } else if (result.purgedBuses === 0) {
        onNotify('Purga ejecutada: no había buses archivados vencidos.', 'info');
      } else {
        onNotify(
          `Purga completada: ${result.purgedBuses} bus(es) y ${result.totalDeletedRecords} registro(s) eliminados.`,
          'ok'
        );
      }
      await loadPurgeStatus();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo ejecutar la purga.', 'err');
    } finally {
      setRunningManualPurge(false);
    }
  };

  useEffect(() => {
    if (subTab === 'sistema' && isOnline) {
      if (!apisperuTelemetry) void loadApisTelemetry();
      void loadPurgeStatus();
    }
  }, [subTab, isOnline]);

  const pendingPayments = useMemo(
    () =>
      payments.filter(
        (p) => p.estado === 'pendiente' || p.estado === 'pendiente_revision'
      ),
    [payments]
  );

  const handleSaveGlobalSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      onNotify('Necesitas conexión a internet para guardar la configuración global.', 'err');
      return;
    }
    setSavingSettings(true);
    try {
      const cleanAlertDays = Math.min(15, Math.max(1, Number(alertDaysBefore) || 3));
      const cleanMonthlyLimit = Math.max(100, Number(editMonthlyLimit) || 4000);
      await savePlatformSettings(
        {
          providerName: providerName.trim() || 'KRONOS Flotas',
          providerWhatsapp: providerWhatsapp.trim(),
          providerEmail: providerEmail.trim() || creatorEmail,
          publicAppUrl: publicAppUrl.trim(),
          alertDaysBefore: cleanAlertDays,
          apisPeruMonthlyLimit: cleanMonthlyLimit,
        },
        creatorEmail
      );
      if (apisperuTelemetry && cleanMonthlyLimit !== apisperuTelemetry.monthLimit) {
        await updateApisPeruAdminSettings({monthLimit: cleanMonthlyLimit}).catch(() => {});
      }
      onNotify('Configuración global guardada en Firestore.', 'ok');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudo guardar la configuración global.',
        'err'
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleExecuteApprovePayment = async (pago: PaymentRequest) => {
    setBusyPaymentId(pago.id);
    try {
      await activarPlan({
        paymentId: pago.id,
        companyId: pago.empresa_id,
        creatorEmail,
        daysToAdd: 30,
      });
      setPendingApprovalPago(null);
      onNotify(`Pago aprobado y empresa extendida +30 días.`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo aprobar el pago.', 'err');
    } finally {
      setBusyPaymentId(null);
    }
  };

  const handleExecuteRejectPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingPago) return;
    setBusyPaymentId(rejectingPago.id);
    try {
      await rejectPaymentRequest({
        paymentId: rejectingPago.id,
        companyId: rejectingPago.empresa_id,
        motivo: rejectMotivo.trim() || 'Comprobante no verificado o monto incompleto',
        creatorEmail,
      });
      setRejectingPago(null);
      setRejectMotivo('');
      onNotify('Pago rechazado y registrado en auditoría.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo rechazar el pago.', 'err');
    } finally {
      setBusyPaymentId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header + Sub-tabs */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 sm:p-5 text-white shadow-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-emerald-400">
            <ShieldCheck className="h-4 w-4" />
            <span>Cabina del Creador KRONOS</span>
          </div>
          <h1 className="mt-1 text-lg sm:text-xl font-black text-white">
            Empresas, Cobranza y Sistema
          </h1>
          <p className="text-xs text-zinc-400">
            {companies.length} empresa(s) · {buses.filter((b) => !b.archived).length} buses activos ·{' '}
            {pendingPayments.length} pago(s) por revisar
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              {
                id: 'cobranza',
                label:
                  pendingPayments.length > 0
                    ? `Cobranza (${pendingPayments.length})`
                    : 'Cobranza',
                icon: <CreditCard className="h-4 w-4" />,
              },
              {
                id: 'nueva',
                label: 'Nueva empresa y dominio',
                icon: <UserPlus className="h-4 w-4" />,
              },
              {
                id: 'sistema',
                label: 'Sistema',
                icon: <Activity className="h-4 w-4" />,
              },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold transition-colors ${
                subTab === t.id
                  ? 'bg-emerald-500 text-zinc-950'
                  : 'border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: COBRANZA */}
      {subTab === 'cobranza' && (
        <div className="space-y-4">
          {pendingPayments.length > 0 && (
            <section className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 space-y-3 shadow-sm">
              <div className="flex items-center gap-2 text-sm font-extrabold text-amber-950">
                <Clock className="h-4 w-4 text-amber-700" />
                <span>Pagos manuales pendientes de verificación ({pendingPayments.length})</span>
              </div>

              <div className="space-y-2.5">
                {pendingPayments.map((pago) => {
                  const comp = companies.find((c) => c.id === pago.empresa_id);
                  const isBusy = busyPaymentId === pago.id;
                  return (
                    <div
                      key={pago.id}
                      className="rounded-xl border border-amber-300 bg-white p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1 text-xs">
                        <div className="font-extrabold text-zinc-950 text-sm">
                          {comp?.companyName || pago.empresa_id} · S/ {Number(pago.monto || 0).toFixed(2)} ({pago.metodo_pago})
                        </div>
                        <div className="text-zinc-600">
                          Reportado por <strong>{pago.usuario_nombre}</strong> ({pago.usuario_email}) · Op:{' '}
                          <span className="font-mono font-bold text-zinc-900">{pago.codigo_operacion}</span>
                        </div>
                        {comp && (
                          <div className="text-zinc-500">
                            Vencimiento actual: {formatLimaCutoffDateFull(comp.fechaVencimiento)}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {pago.comprobante && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewComprobante({
                                title: `Comprobante · ${comp?.companyName || pago.empresa_id}`,
                                value: pago.comprobante || '',
                              })
                            }
                            className="min-h-[40px] rounded-xl border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800 hover:bg-zinc-50"
                          >
                            Ver captura
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setPendingApprovalPago(pago)}
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Aprobar +30d</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setRejectingPago(pago);
                            setRejectMotivo('');
                          }}
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 text-xs font-bold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Rechazar</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {rejectingPago && (
            <form
              onSubmit={handleExecuteRejectPayment}
              className="rounded-2xl border border-rose-300 bg-rose-50 p-4 space-y-3"
            >
              <div className="text-sm font-extrabold text-rose-950">
                Rechazar pago {rejectingPago.codigo_operacion} (S/ {Number(rejectingPago.monto || 0).toFixed(2)})
              </div>
              <input
                type="text"
                required
                maxLength={240}
                value={rejectMotivo}
                onChange={(e) => setRejectMotivo(e.target.value)}
                placeholder="Motivo del rechazo (ej. Código de operación no encontrado en Yape)"
                className="min-h-[44px] w-full rounded-xl border border-rose-300 bg-white px-3 text-sm text-zinc-900"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={busyPaymentId === rejectingPago.id}
                  className="min-h-[42px] rounded-xl bg-rose-600 px-4 text-xs font-extrabold text-white hover:bg-rose-700"
                >
                  Confirmar rechazo
                </button>
                <button
                  type="button"
                  onClick={() => setRejectingPago(null)}
                  className="min-h-[42px] rounded-xl border border-zinc-300 bg-white px-4 text-xs font-bold text-zinc-700"
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}

          <CreatorBillingAccountsList
            companies={companies}
            buses={buses}
            platformSettings={platformSettings}
            creatorEmail={creatorEmail}
            isOnline={isOnline}
            sharedAppUrl={sharedAppUrl}
            onPreviewCompany={(c) => setPreviewCompany(c)}
            onNotify={onNotify}
          />

          <PaymentHistoryList payments={payments} title="Historial de pagos de empresas" />
        </div>
      )}

      {/* TAB 2: NUEVA EMPRESA Y DOMINIO */}
      {subTab === 'nueva' && (
        <div className="space-y-4">
          <CompanyLicensesPanel
            creatorEmail={creatorEmail}
            platformSettings={platformSettings}
            sharedAppUrl={sharedAppUrl}
            onNotify={onNotify}
          />

          <form
            onSubmit={handleSaveGlobalSettings}
            className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-2xs space-y-4"
          >
            <div className="flex items-center gap-2">
              <Globe className="h-5 w-5 text-zinc-800" />
              <div>
                <h3 className="text-base font-extrabold text-zinc-950">
                  Contacto oficial y enlace público de KRONOS
                </h3>
                <p className="text-xs text-zinc-500">
                  Datos visibles para las empresas en soporte, cobranza manual e instalación PWA.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-bold text-zinc-700">Nombre comercial / proveedor</span>
                <input
                  type="text"
                  maxLength={80}
                  value={providerName}
                  onChange={(e) => setProviderName(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 text-sm"
                />
              </label>

              <label className="block">
                <span className="text-xs font-bold text-zinc-700">WhatsApp del Creador (cobros/soporte)</span>
                <input
                  type="text"
                  maxLength={24}
                  value={providerWhatsapp}
                  onChange={(e) => setProviderWhatsapp(e.target.value)}
                  placeholder="999888777"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 text-sm font-mono"
                />
              </label>

              <label className="block">
                <span className="text-xs font-bold text-zinc-700">Correo de contacto / soporte</span>
                <input
                  type="email"
                  maxLength={120}
                  value={providerEmail}
                  onChange={(e) => setProviderEmail(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 text-sm"
                />
              </label>

              <label className="block">
                <span className="text-xs font-bold text-zinc-700">URL pública de la app (PWA)</span>
                <input
                  type="url"
                  maxLength={240}
                  value={publicAppUrl}
                  onChange={(e) => setPublicAppUrl(e.target.value)}
                  placeholder="https://kronos.tudominio.com"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 text-sm font-mono"
                />
              </label>

              <label className="block">
                <span className="text-xs font-bold text-zinc-700">Días de aviso previo al vencimiento</span>
                <input
                  type="number"
                  min={1}
                  max={15}
                  value={alertDaysBefore}
                  onChange={(e) => setAlertDaysBefore(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 text-sm font-bold"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={savingSettings}
              className="min-h-[46px] inline-flex items-center gap-2 rounded-xl bg-zinc-950 px-5 text-sm font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>{savingSettings ? 'Guardando...' : 'Guardar configuración global'}</span>
            </button>
          </form>
        </div>
      )}

      {/* TAB 3: SISTEMA */}
      {subTab === 'sistema' && (
        <div className="space-y-4">
          {/* Estado del sistema: Purga diaria automática de 28 días */}
          <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-2xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-950 text-amber-300 shrink-0">
                  <Archive className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-extrabold text-zinc-950">
                    Estado del Sistema · Purga de Buses (28 días)
                  </h3>
                  <p className="text-xs text-zinc-500">
                    Ejecución automática diaria desde las 03:00 America/Lima (idempotente por día).
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void loadPurgeStatus()}
                  disabled={loadingPurgeStatus || !isOnline}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800 hover:bg-zinc-50 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingPurgeStatus ? 'animate-spin' : ''}`} />
                  <span>Actualizar</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleRunManualPurge()}
                  disabled={runningManualPurge || !isOnline}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-3.5 text-xs font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>{runningManualPurge ? 'Purgando...' : 'Ejecutar purga ahora'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 space-y-0.5">
                <div className="font-semibold text-zinc-500">Última purga</div>
                <div className="font-extrabold text-zinc-950">
                  {purgeStatus?.lastRun ? purgeStatus.lastRun : 'Sin ejecuciones previas'}
                </div>
                <div className="text-[11px] text-zinc-500">
                  {purgeStatus?.lastRunAtMs
                    ? `${new Date(purgeStatus.lastRunAtMs).toLocaleString('es-PE', {timeZone: 'America/Lima'})} (${purgeStatus.lastTrigger === 'manual' ? 'manual' : 'automática'})`
                    : `Hora actual: ${purgeStatus?.limaTimeLabel || 'America/Lima'}`}
                </div>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 space-y-0.5">
                <div className="font-semibold text-zinc-500">Buses por purgarse</div>
                <div className="font-extrabold text-zinc-950 tabular-nums">
                  {purgeStatus ? purgeStatus.totalArchivedCount : buses.filter((b) => b.archived).length} archivado(s)
                </div>
                <div className="text-[11px] text-zinc-500">
                  {purgeStatus
                    ? purgeStatus.expiredCount > 0
                      ? `${purgeStatus.expiredCount} vencido(s) listo(s) para purgar`
                      : 'Ninguno vencido al corte actual'
                    : 'Consultando servidor...'}
                </div>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 space-y-0.5">
                <div className="font-semibold text-zinc-500">Resultado última purga</div>
                <div className="font-extrabold text-zinc-950 tabular-nums">
                  {purgeStatus ? `${purgeStatus.lastPurgedBuses} bus(es)` : '—'}
                </div>
                <div className="text-[11px] text-zinc-500">
                  {purgeStatus
                    ? `${purgeStatus.lastPurgedRecords} registro(s) eliminados`
                    : 'Sin datos'}
                </div>
              </div>
            </div>

            {purgeStatus && purgeStatus.pendingBuses.length > 0 && (
              <div className="rounded-xl border border-zinc-200 divide-y divide-zinc-100 max-h-60 overflow-y-auto">
                {purgeStatus.pendingBuses.map((pb) => (
                  <div
                    key={pb.busId}
                    className="px-3 py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-zinc-950">{pb.plate}</span>{' '}
                      <span className="text-zinc-500">·</span>{' '}
                      <span className="font-semibold text-zinc-700">{pb.companyName}</span>
                      {pb.route && <span className="text-zinc-500"> ({pb.route})</span>}
                    </div>
                    <div className="shrink-0 flex items-center gap-2">
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                          pb.expiredNow
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {pb.expiredNow
                          ? 'Vencido · Listo para purgar'
                          : `Faltan ${pb.daysRemaining}d ${pb.hoursRemaining}h`}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-emerald-600" />
              <div>
                <h3 className="text-sm font-extrabold text-zinc-950">Estado de APISPERU y Caché Central</h3>
                <p className="text-xs text-zinc-500">
                  Límite global de consultas RENIEC/SUNAT y telemetría de caché compartido.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void loadApisTelemetry()}
              disabled={loadingApisAdmin || !isOnline}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800 hover:bg-zinc-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingApisAdmin ? 'animate-spin' : ''}`} />
              <span>Actualizar</span>
            </button>
          </div>

          <CreatorApisPeruCenter
            open={showApisCenter}
            onToggle={() => setShowApisCenter((v) => !v)}
            apisperuTelemetry={apisperuTelemetry}
            loadingApisAdmin={loadingApisAdmin}
            isOnline={isOnline}
            editMonthlyLimit={editMonthlyLimit}
            onChangeEditMonthlyLimit={setEditMonthlyLimit}
            savingApisAdmin={savingApisAdmin}
            onSetSavingApisAdmin={setSavingApisAdmin}
            testRucInput={testRucInput}
            onChangeTestRucInput={setTestRucInput}
            testingRuc={testingRuc}
            onSetTestingRuc={setTestingRuc}
            testRucMsg={testRucMsg}
            onSetTestRucMsg={setTestRucMsg}
            onReload={loadApisTelemetry}
            onNotify={onNotify}
          />

          <GaritaArchiveSection
            signatures={garitaSignatures}
            buses={buses}
            records={records}
            todayStr={todayStr}
          />

          <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-2xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-zinc-700" />
                <h3 className="text-sm font-extrabold text-zinc-950">
                  Auditoría del sistema ({auditLogs.length})
                </h3>
              </div>
              <span className="text-[11px] text-zinc-500">Solo acciones administrativas y accesos</span>
            </div>

            {auditLogs.length === 0 ? (
              <p className="text-xs text-zinc-500">Sin eventos de auditoría todavía.</p>
            ) : (
              <div className="divide-y divide-zinc-100 max-h-96 overflow-y-auto">
                {auditLogs.slice(0, 60).map((log) => (
                  <div key={log.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs">
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-zinc-900">{log.accion}</span>{' '}
                      <span className="text-zinc-500">·</span>{' '}
                      <span className="font-semibold text-zinc-800">{log.objetivo}</span>
                      {log.detalle && <p className="text-zinc-600 truncate">{log.detalle}</p>}
                    </div>
                    <div className="text-[11px] text-zinc-500 shrink-0 sm:text-right">
                      <div>{log.quien}</div>
                      <div>{new Date(log.fechaMs).toLocaleString('es-PE', {timeZone: 'America/Lima'})}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Payment approval / receipt preview modal */}
      <CreatorPaymentReviewModal
        pendingApprovalPago={pendingApprovalPago}
        previewComprobante={previewComprobante}
        companies={companies}
        busyPaymentId={busyPaymentId}
        isOnline={isOnline}
        onCloseApproval={() => setPendingApprovalPago(null)}
        onExecuteApprovePayment={handleExecuteApprovePayment}
        onClosePreview={() => setPreviewComprobante(null)}
      />

      {/* Read-only company preview modal */}
      {previewCompany && (
        <CreatorCompanyPreviewModal
          company={previewCompany}
          platformSettings={platformSettings}
          buses={buses}
          records={records}
          signatures={garitaSignatures}
          accessGrants={accessGrants}
          auditLogs={auditLogs}
          payments={payments}
          todayStr={todayStr}
          isOnline={isOnline}
          onClose={() => setPreviewCompany(null)}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
