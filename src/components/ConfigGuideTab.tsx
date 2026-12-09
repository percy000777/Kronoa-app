import React, {useEffect, useMemo, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  AlertTriangle,
  Building2,
  Bus,
  CheckCircle2,
  Cloud,
  CreditCard,
  Download,
  FileSpreadsheet,
  LogOut,
  MessageCircle,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  formatLimaCutoffDateFull,
  getBillingState,
} from '../services/billingState';
import {
  submitCompanyDataDeletionRequest,
  updateCompanyOwnerProfile,
} from '../services/firebaseDb';
import type {
  AccessGrant,
  AuditLogEntry,
  BusUnit,
  CompanyLicense,
  DailyRecord,
  PaymentRequest,
  PendingConfirmation,
  PlatformSettingsConfig,
  SheetConfig,
  UserRole,
} from '../types';
import {ConfigFleetSecuritySection} from './ConfigFleetSecuritySection';
import {ConfigSystemSection} from './ConfigSystemSection';
import {EmpresaDriversSection} from './EmpresaDriversSection';
import {EmpresaFleetSection} from './EmpresaFleetSection';
import {PaymentHistoryList} from './PaymentHistoryList';
import {PaymentReportModal} from './PaymentReportModal';
import {ProviderContactCard} from './ProviderContactCard';

interface ConfigGuideTabProps {
  role: UserRole;
  user: User | null;
  isCreator: boolean;
  isEmpresaOwner: boolean;
  canManageBuses: boolean;
  canEditBus: (bus: BusUnit) => boolean;
  canExport?: boolean;
  accessGrants: AccessGrant[];
  auditLogs?: AuditLogEntry[];
  myPayments?: PaymentRequest[];
  isOnline: boolean;
  onGoogleSignOut: () => Promise<void>;
  buses: BusUnit[];
  activeBus: BusUnit;
  records: DailyRecord[];
  onSelectBus: (busId: string) => void;
  onOpenNewBus: () => void;
  onOpenEditBus: (bus: BusUnit) => void;
  onArchiveBus: (bus: BusUnit) => void;
  onRestoreBus: (bus: BusUnit) => void;
  onExportArchivedBusExcel?: (bus: BusUnit) => Promise<void> | void;
  onPermanentDeleteBus?: (bus: BusUnit) => void;
  onExportCompanyExcel?: () => Promise<void> | void;
  sheetConfig: SheetConfig;
  onUpdateSheetConfig: (next: SheetConfig) => Promise<void>;
  onActivateOnlineTransfer: () => Promise<void>;
  onExportOfflineBackup: () => Promise<void>;
  onImportOfflineBackup: (file: File) => Promise<void>;
  sharedAppUrl?: string;
  cachedDniCount: number;
  pendingSyncCount: number;
  totalRecordsCount: number;
  activeCompany: CompanyLicense | null;
  platformSettings: PlatformSettingsConfig;
  initialSection?: 'flota' | 'cuota' | 'sistema';
  onRequestConfirm?: (conf: PendingConfirmation) => void;
  onNotify: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}

export const ConfigGuideTab: React.FC<ConfigGuideTabProps> = ({
  role,
  user,
  isCreator,
  isEmpresaOwner,
  canManageBuses,
  canEditBus,
  canExport = true,
  accessGrants,
  auditLogs = [],
  myPayments = [],
  isOnline,
  onGoogleSignOut,
  buses,
  activeBus,
  records,
  onSelectBus,
  onOpenNewBus,
  onOpenEditBus,
  onArchiveBus,
  onRestoreBus,
  onExportArchivedBusExcel,
  onPermanentDeleteBus,
  onExportCompanyExcel,
  sheetConfig,
  onUpdateSheetConfig,
  onActivateOnlineTransfer,
  onExportOfflineBackup,
  onImportOfflineBackup,
  sharedAppUrl,
  cachedDniCount,
  pendingSyncCount,
  totalRecordsCount,
  activeCompany,
  platformSettings,
  initialSection = 'flota',
  onRequestConfirm,
  onNotify,
}) => {
  const [section, setSection] = useState<'flota' | 'cuota' | 'sistema'>(
    isCreator ? 'sistema' : initialSection
  );
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [deletionReason, setDeletionReason] = useState('');
  const [sendingDeletionRequest, setSendingDeletionRequest] = useState(false);

  useEffect(() => {
    setSection(isCreator ? 'sistema' : initialSection);
  }, [initialSection, isCreator]);

  // Company profile editor
  const [companyName, setCompanyName] = useState(activeCompany?.companyName || '');
  const [companyRuc, setCompanyRuc] = useState(activeCompany?.ruc || '');
  const [ownerPhone, setOwnerPhone] = useState(activeCompany?.ownerPhone || '');
  const [garitaAlertHour, setGaritaAlertHour] = useState(activeCompany?.garitaAlertHour || '21:00');
  const [savingCompany, setSavingCompany] = useState(false);

  // WhatsApp notification phones
  const [waOwnerPhone, setWaOwnerPhone] = useState(sheetConfig.whatsappOwnerPhone || '');
  const [waAdminPhone, setWaAdminPhone] = useState(sheetConfig.whatsappAdminPhone || '');
  const [waGaritaPhone, setWaGaritaPhone] = useState(sheetConfig.whatsappGaritaPhone || '');
  const [savingWa, setSavingWa] = useState(false);

  useEffect(() => {
    setCompanyName(activeCompany?.companyName || '');
    setCompanyRuc(activeCompany?.ruc || '');
    setOwnerPhone(activeCompany?.ownerPhone || '');
    setGaritaAlertHour(activeCompany?.garitaAlertHour || '21:00');
  }, [activeCompany]);

  useEffect(() => {
    setWaOwnerPhone(sheetConfig.whatsappOwnerPhone || '');
    setWaAdminPhone(sheetConfig.whatsappAdminPhone || '');
    setWaGaritaPhone(sheetConfig.whatsappGaritaPhone || '');
  }, [sheetConfig]);

  const billing = useMemo(
    () =>
      getBillingState({
        manualSuspended: activeCompany?.manualSuspended,
        subscriptionEndsAtMs: activeCompany?.subscriptionEndsAtMs,
        alertDaysBefore: platformSettings.alertDaysBefore || 3,
      }),
    [
      activeCompany?.manualSuspended,
      activeCompany?.subscriptionEndsAtMs,
      platformSettings.alertDaysBefore,
    ]
  );

  const cutoffLabel = formatLimaCutoffDateFull(
    activeCompany?.fechaVencimiento || billing.cutoffDateYmd
  );

  const companyAuditLogs = useMemo(() => {
    if (!activeCompany) return auditLogs;
    return auditLogs.filter((l) => !l.companyId || l.companyId === activeCompany.id);
  }, [auditLogs, activeCompany]);

  const handleSaveCompanyProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompany) return;
    if (!isOnline) {
      onNotify('Necesitas conexión a internet para actualizar los datos de la empresa.', 'err');
      return;
    }
    setSavingCompany(true);
    try {
      await updateCompanyOwnerProfile(activeCompany.id, {
        companyName: companyName.trim(),
        ruc: companyRuc.replace(/\D/g, '').slice(0, 11),
        ownerPhone: ownerPhone.trim(),
        garitaAlertHour: garitaAlertHour.trim() || '21:00',
      });
      onNotify('Datos de empresa actualizados.', 'ok');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudieron actualizar los datos.',
        'err'
      );
    } finally {
      setSavingCompany(false);
    }
  };

  const handleSaveWhatsappPhones = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingWa(true);
    try {
      await onUpdateSheetConfig({
        ...sheetConfig,
        whatsappOwnerPhone: waOwnerPhone.trim(),
        whatsappAdminPhone: waAdminPhone.trim(),
        whatsappGaritaPhone: waGaritaPhone.trim(),
      });
      onNotify('Teléfonos de reportes WhatsApp guardados.', 'ok');
    } finally {
      setSavingWa(false);
    }
  };

  const handleBlockedExportNotice = () => {
    onNotify(
      'Exportación PDF/Excel pausada por mensualidad vencida. Reporta tu pago en "Mi cuota y pagos".',
      'err'
    );
  };

  return (
    <div className="space-y-4">
      {/* Header + Sections */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-zinc-950">Ajustes</h2>
          <p className="text-xs text-zinc-500">
            {isCreator
              ? 'Configuración de dispositivo, PWA y respaldos locales.'
              : 'Mis buses, buses archivados, mis choferes, mi cuota y pagos, auditoría y exportación.'}
          </p>
        </div>

        {!isCreator && (
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSection('flota')}
              className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold transition-colors ${
                section === 'flota'
                  ? 'bg-zinc-950 text-white'
                  : 'border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50'
              }`}
            >
              <Bus className="h-4 w-4" />
              <span>Buses y Choferes</span>
            </button>
            <button
              type="button"
              onClick={() => setSection('cuota')}
              className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold transition-colors ${
                section === 'cuota'
                  ? 'bg-zinc-950 text-white'
                  : 'border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50'
              }`}
            >
              <CreditCard className="h-4 w-4" />
              <span>Mi cuota y Empresa</span>
            </button>
            <button
              type="button"
              onClick={() => setSection('sistema')}
              className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold transition-colors ${
                section === 'sistema'
                  ? 'bg-zinc-950 text-white'
                  : 'border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50'
              }`}
            >
              <Cloud className="h-4 w-4" />
              <span>Auditoría y Datos</span>
            </button>
          </div>
        )}
      </div>

      {section === 'flota' && !isCreator && (
        <div className="space-y-4">
          <EmpresaFleetSection
            role={role}
            isCreator={isCreator}
            isEmpresaOwner={isEmpresaOwner}
            canManageBuses={canManageBuses}
            canEditBus={canEditBus}
            canExport={canExport}
            onBlockedExport={handleBlockedExportNotice}
            buses={buses}
            activeBus={activeBus}
            accessGrants={accessGrants}
            records={records}
            onSelectBus={onSelectBus}
            onOpenNewBus={onOpenNewBus}
            onOpenEditBus={onOpenEditBus}
            onArchiveBus={onArchiveBus}
            onRestoreBus={onRestoreBus}
            onExportArchivedBusExcel={onExportArchivedBusExcel}
            onPermanentDeleteBus={onPermanentDeleteBus}
          />

          <EmpresaDriversSection
            isEmpresaOwner={isEmpresaOwner}
            isOnline={isOnline}
            buses={buses}
            accessGrants={accessGrants}
            maxChoferesPorBus={activeCompany?.maxChoferesPorBus || 2}
            sharedAppUrl={sharedAppUrl}
            onRequestConfirm={onRequestConfirm}
            onNotify={onNotify}
          />

          <ConfigFleetSecuritySection
            isEmpresaOwner={isEmpresaOwner}
            maxChoferesPorBus={activeCompany?.maxChoferesPorBus || 2}
            onUpdateMaxChoferesPorBus={
              activeCompany
                ? async (nextMax) => {
                    await updateCompanyOwnerProfile(activeCompany.id, {
                      maxChoferesPorBus: nextMax,
                    });
                  }
                : undefined
            }
            onNotify={onNotify}
          />
        </div>
      )}

      {section === 'cuota' && !isCreator && (
        <div className="space-y-4">
          {/* Mi cuota y pagos */}
          {activeCompany && (
            <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-2xs space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shrink-0">
                    <CreditCard className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-zinc-950">Mi cuota y pagos</h3>
                    <p className="text-xs text-zinc-500">
                      Tarifa acordada, fecha de vencimiento e instrucciones de pago manual.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReportModalOpen(true)}
                  className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-extrabold text-white hover:bg-emerald-700"
                >
                  <CreditCard className="h-4 w-4" />
                  <span>Reportar pago</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
                  <div className="text-[11px] font-bold text-zinc-500">Cuota mensual</div>
                  <div className="mt-1 font-mono text-xl font-black text-zinc-950">
                    S/ {Number(activeCompany.tarifaMensualPen || 0).toFixed(2)}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
                  <div className="text-[11px] font-bold text-zinc-500">Fecha de vencimiento</div>
                  <div className="mt-1 font-mono text-xl font-black text-zinc-950">{cutoffLabel}</div>
                </div>
                <div
                  className={`rounded-xl border p-3 ${
                    billing.state === 'ACTIVE'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                      : billing.state === 'WARNING' || billing.state === 'GRACE'
                      ? 'border-amber-300 bg-amber-50 text-amber-950'
                      : 'border-rose-300 bg-rose-50 text-rose-950'
                  }`}
                >
                  <div className="text-[11px] font-bold opacity-80">Estado</div>
                  <div className="mt-1 flex items-center gap-1.5 text-sm font-extrabold">
                    {billing.state === 'ACTIVE' ? (
                      <>
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        <span>Al día</span>
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="h-4 w-4" />
                        <span>
                          {billing.state === 'WARNING'
                            ? `Por vencer (${billing.daysUntilCutoff}d)`
                            : billing.state === 'GRACE'
                            ? 'En gracia'
                            : billing.state === 'EXPORT_LOCKED'
                            ? 'Exportación pausada'
                            : 'Suspendida'}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-950 space-y-1">
                <div className="font-extrabold">Cómo pagar por Yape, Plin o transferencia</div>
                <p>
                  1. Transfiere el monto exacto de{' '}
                  <strong>S/ {Number(activeCompany.tarifaMensualPen || 0).toFixed(2)}</strong> al
                  Yape / Plin:{' '}
                  <strong className="font-mono">
                    {platformSettings.providerWhatsapp || 'Consultar con administrador'}
                  </strong>{' '}
                  {platformSettings.providerName ? `(${platformSettings.providerName})` : ''}.
                </p>
                <p>
                  2. Toca <strong>&quot;Reportar pago&quot;</strong> e ingresa el código de
                  operación para que el administrador renueve tu vencimiento +30 días.
                </p>
              </div>
            </section>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <PaymentHistoryList payments={myPayments} title="Historial de mis pagos" />
            <ProviderContactCard
              platformSettings={platformSettings}
              companyName={activeCompany?.companyName}
              userEmail={user?.email || ''}
            />
          </div>

          {/* Datos de la empresa */}
          {isEmpresaOwner && activeCompany && (
            <form
              onSubmit={handleSaveCompanyProfile}
              className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-2xs space-y-3"
            >
              <div className="flex items-center gap-2">
                <Building2 className="h-5 w-5 text-zinc-800" />
                <div>
                  <h3 className="text-base font-extrabold text-zinc-950">Datos de la empresa</h3>
                  <p className="text-xs text-zinc-500">
                    Información visible en manifiestos de garita y reportes.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <label className="block sm:col-span-2">
                  <span className="text-xs font-bold text-zinc-700">Nombre de empresa</span>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-bold text-zinc-700">RUC</span>
                  <input
                    type="text"
                    maxLength={11}
                    value={companyRuc}
                    onChange={(e) => setCompanyRuc(e.target.value.replace(/\D/g, ''))}
                    placeholder="20..."
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 text-sm font-mono"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-bold text-zinc-700">Hora alerta garita</span>
                  <input
                    type="time"
                    value={garitaAlertHour}
                    onChange={(e) => setGaritaAlertHour(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 text-sm"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <label className="block">
                  <span className="text-xs font-bold text-zinc-700">WhatsApp del responsable</span>
                  <input
                    type="text"
                    maxLength={24}
                    value={ownerPhone}
                    onChange={(e) => setOwnerPhone(e.target.value)}
                    placeholder="999888777"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 text-sm font-mono"
                  />
                </label>
                <div>
                  <button
                    type="submit"
                    disabled={savingCompany || !isOnline}
                    className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-4 text-xs font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50"
                  >
                    <Save className="h-4 w-4" />
                    <span>{savingCompany ? 'Guardando...' : 'Guardar datos de empresa'}</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Reportes por WhatsApp */}
          <form
            onSubmit={handleSaveWhatsappPhones}
            className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-2xs space-y-3"
          >
            <div className="flex items-center gap-2">
              <MessageCircle className="h-5 w-5 text-emerald-600" />
              <div>
                <h3 className="text-base font-extrabold text-zinc-950">Reportes por WhatsApp</h3>
                <p className="text-xs text-zinc-500">
                  Destinatarios rápidos en alertas y hojas de garita.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block">
                <span className="text-xs font-bold text-zinc-700">WhatsApp Gerencia / Dueño</span>
                <input
                  type="text"
                  maxLength={24}
                  value={waOwnerPhone}
                  onChange={(e) => setWaOwnerPhone(e.target.value)}
                  placeholder="999888777"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-zinc-300 px-3 text-sm font-mono"
                />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-zinc-700">WhatsApp Administración</span>
                <input
                  type="text"
                  maxLength={24}
                  value={waAdminPhone}
                  onChange={(e) => setWaAdminPhone(e.target.value)}
                  placeholder="999888777"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-zinc-300 px-3 text-sm font-mono"
                />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-zinc-700">WhatsApp Garita</span>
                <input
                  type="text"
                  maxLength={24}
                  value={waGaritaPhone}
                  onChange={(e) => setWaGaritaPhone(e.target.value)}
                  placeholder="999888777"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-zinc-300 px-3 text-sm font-mono"
                />
              </label>
            </div>
            <button
              type="submit"
              disabled={savingWa}
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-4 text-xs font-extrabold text-zinc-900 hover:bg-zinc-50"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{savingWa ? 'Guardando...' : 'Guardar números WhatsApp'}</span>
            </button>
          </form>
        </div>
      )}

      {(section === 'sistema' || isCreator) && (
        <div className="space-y-4">
          {!isCreator && (
            <>
              {/* Exportar mis datos */}
              <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-2xs space-y-3">
                <div className="flex items-center gap-2">
                  <Download className="h-5 w-5 text-emerald-600" />
                  <div>
                    <h3 className="text-base font-extrabold text-zinc-950">Exportar mis datos</h3>
                    <p className="text-xs text-zinc-500">
                      Descarga todos los registros de tu flota en Excel o genera un respaldo completo del dispositivo.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {onExportCompanyExcel && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!canExport) {
                          handleBlockedExportNotice();
                          return;
                        }
                        void onExportCompanyExcel();
                      }}
                      className={`min-h-[44px] inline-flex items-center gap-2 rounded-xl px-4 text-xs font-extrabold text-white ${
                        canExport ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-zinc-500 opacity-80'
                      }`}
                    >
                      <FileSpreadsheet className="h-4 w-4" />
                      <span>Exportar toda la flota (Excel)</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void onExportOfflineBackup()}
                    className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 text-xs font-bold text-zinc-800 hover:bg-zinc-50"
                  >
                    <Download className="h-4 w-4" />
                    <span>Respaldo completo (.kronos.json)</span>
                  </button>
                </div>

                {activeCompany && (
                  <div className="mt-3 pt-3 border-t border-zinc-200 space-y-2">
                    <div className="text-xs font-extrabold text-zinc-900">
                      Derechos ARCO · Solicitar eliminación de datos
                    </div>
                    <p className="text-xs text-zinc-600 leading-relaxed">
                      Antes de solicitar la baja definitiva, te recomendamos exportar tu historial en
                      Excel. La solicitud queda registrada en tu auditoría para atención por el
                      operador (Ley N° 29733).
                    </p>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        maxLength={160}
                        value={deletionReason}
                        onChange={(e) => setDeletionReason(e.target.value)}
                        placeholder="Motivo opcional (ej. Cierre de operación o baja de servicio)"
                        className="min-h-[42px] flex-1 rounded-xl border border-zinc-300 bg-zinc-50 px-3 text-xs text-zinc-900"
                      />
                      <button
                        type="button"
                        disabled={!isOnline || sendingDeletionRequest}
                        onClick={() => {
                          const exec = async () => {
                            if (!user) return;
                            setSendingDeletionRequest(true);
                            try {
                              await submitCompanyDataDeletionRequest({
                                companyId: activeCompany.id,
                                companyName: activeCompany.companyName,
                                actorUid: user.uid,
                                actorEmail: user.email || activeCompany.ownerEmail,
                                motivo: deletionReason,
                              });
                              setDeletionReason('');
                              onNotify(
                                'Solicitud de eliminación registrada en auditoría. El operador procesará la baja tras confirmar tu respaldo.',
                                'ok'
                              );
                            } catch (err: unknown) {
                              onNotify(
                                err instanceof Error
                                  ? err.message
                                  : 'No se pudo registrar la solicitud de eliminación.',
                                'err'
                              );
                            } finally {
                              setSendingDeletionRequest(false);
                            }
                          };
                          if (onRequestConfirm) {
                            onRequestConfirm({
                              title: '¿Solicitar eliminación de datos?',
                              description: `Se registrará una solicitud oficial de baja y eliminación de datos para ${activeCompany.companyName}. Asegúrate de haber exportado tu historial en Excel primero.`,
                              confirmLabel: 'Registrar solicitud',
                              destructive: true,
                              onConfirm: exec,
                            });
                          } else {
                            void exec();
                          }
                        }}
                        className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-4 text-xs font-extrabold text-rose-800 hover:bg-rose-100 disabled:opacity-50 shrink-0 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>
                          {sendingDeletionRequest
                            ? 'Registrando...'
                            : 'Solicitar eliminación de datos'}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {/* Auditoría completa */}
              <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-2xs space-y-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-zinc-800" />
                  <div>
                    <h3 className="text-base font-extrabold text-zinc-950">Auditoría de la empresa</h3>
                    <p className="text-xs text-zinc-500">
                      Incluye altas/bajas de choferes, cambios en buses y los accesos de soporte del Creador en solo lectura.
                    </p>
                  </div>
                </div>
                {companyAuditLogs.length === 0 ? (
                  <p className="text-xs text-zinc-500">Aún no hay eventos registrados.</p>
                ) : (
                  <div className="divide-y divide-zinc-100 max-h-80 overflow-y-auto">
                    {companyAuditLogs.slice(0, 60).map((log) => (
                      <div
                        key={log.id}
                        className={`py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs ${
                          log.accion === 'VISTA_CREADOR_SOLO_LECTURA'
                            ? 'bg-sky-50/70 px-2 rounded-lg'
                            : ''
                        }`}
                      >
                        <div className="min-w-0">
                          <span className="font-mono font-bold text-zinc-900">{log.accion}</span>{' '}
                          <span className="text-zinc-700">{log.detalle}</span>
                        </div>
                        <div className="text-[11px] text-zinc-500 shrink-0">
                          {log.quien} ·{' '}
                          {new Date(log.fechaMs).toLocaleString('es-PE', {
                            timeZone: 'America/Lima',
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}

          <ConfigSystemSection
            isOnline={isOnline}
            sheetConfig={sheetConfig}
            cachedDniCount={cachedDniCount}
            pendingSyncCount={pendingSyncCount}
            totalRecordsCount={totalRecordsCount}
            sharedAppUrl={sharedAppUrl}
            customPublicUrl={platformSettings.publicAppUrl}
            onUpdateSheetConfig={onUpdateSheetConfig}
            onActivateOnlineTransfer={onActivateOnlineTransfer}
            onExportOfflineBackup={onExportOfflineBackup}
            onImportOfflineBackup={onImportOfflineBackup}
            onNotify={onNotify}
          />

          {!isCreator && (
            <ProviderContactCard
              platformSettings={platformSettings}
              companyName={activeCompany?.companyName}
              userEmail={user?.email || ''}
            />
          )}
        </div>
      )}

      {/* Session Card */}
      {user && (
        <section className="rounded-2xl border border-zinc-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="h-5 w-5 text-emerald-600 shrink-0" />
            <div className="min-w-0 text-xs">
              <div className="font-extrabold text-zinc-950 truncate">{user.email}</div>
              <div className="text-zinc-500">
                Rol: {isCreator ? 'Creador' : isEmpresaOwner ? 'Empresa' : 'Chofer'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void onGoogleSignOut()}
            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-4 text-xs font-bold text-rose-800 hover:bg-rose-100"
          >
            <LogOut className="h-4 w-4" />
            <span>Cerrar sesión</span>
          </button>
        </section>
      )}

      {!isCreator && user && activeCompany && (
        <PaymentReportModal
          open={reportModalOpen}
          user={user}
          usuarioNombre={activeCompany.ownerName || user.displayName || user.email || 'Empresa'}
          empresaId={activeCompany.id}
          empresaName={activeCompany.companyName}
          tarifaMensualPen={activeCompany.tarifaMensualPen || 0}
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
