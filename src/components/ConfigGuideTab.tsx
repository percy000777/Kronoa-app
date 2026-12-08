import React, {useEffect, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  Building2,
  Bus,
  Cloud,
  LogOut,
  MessageCircle,
  Save,
  ShieldCheck,
} from 'lucide-react';
import {updateCompanyOwnerProfile} from '../services/firebaseDb';
import type {
  AccessGrant,
  BusUnit,
  CompanyLicense,
  DailyRecord,
  PendingConfirmation,
  PlatformSettingsConfig,
  SheetConfig,
  UserRole,
} from '../types';
import {ConfigFleetSecuritySection} from './ConfigFleetSecuritySection';
import {ConfigSystemSection} from './ConfigSystemSection';
import {EmpresaDriversSection} from './EmpresaDriversSection';
import {EmpresaFleetSection} from './EmpresaFleetSection';
import {ProviderContactCard} from './ProviderContactCard';

interface ConfigGuideTabProps {
  role: UserRole;
  user: User | null;
  isCreator: boolean;
  isEmpresaOwner: boolean;
  canManageBuses: boolean;
  canEditBus: (bus: BusUnit) => boolean;
  accessGrants: AccessGrant[];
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
  initialSection?: 'flota' | 'sistema';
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
  accessGrants,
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
  const [section, setSection] = useState<'flota' | 'sistema'>(initialSection);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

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

  return (
    <div className="space-y-4">
      {/* Header + 2 sections */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-zinc-950">Ajustes</h2>
          <p className="text-xs text-zinc-500">
            {isCreator
              ? 'Configuración de dispositivo, PWA y respaldos locales.'
              : 'Gestiona tu flota, cuentas de choferes, WhatsApp y aplicación.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSection('flota')}
            className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-xl px-4 text-xs font-extrabold transition-colors ${
              section === 'flota'
                ? 'bg-zinc-950 text-white'
                : 'border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50'
            }`}
          >
            <Bus className="h-4 w-4" />
            <span>Flota y Choferes</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('sistema')}
            className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-xl px-4 text-xs font-extrabold transition-colors ${
              section === 'sistema'
                ? 'bg-zinc-950 text-white'
                : 'border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50'
            }`}
          >
            <Cloud className="h-4 w-4" />
            <span>App y Nube</span>
          </button>
        </div>
      </div>

      {section === 'flota' ? (
        <div className="space-y-4">
          {isEmpresaOwner && activeCompany && (
            <form
              onSubmit={handleSaveCompanyProfile}
              className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-2xs space-y-3"
            >
              <div className="flex items-center gap-2">
                <Building2 className="h-5 w-5 text-zinc-800" />
                <div>
                  <h3 className="text-base font-extrabold text-zinc-950">Datos de la Empresa</h3>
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

          <EmpresaFleetSection
            role={role}
            isCreator={isCreator}
            isEmpresaOwner={isEmpresaOwner}
            canManageBuses={canManageBuses}
            canEditBus={canEditBus}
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

          <form
            onSubmit={handleSaveWhatsappPhones}
            className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-2xs space-y-3"
          >
            <div className="flex items-center gap-2">
              <MessageCircle className="h-5 w-5 text-emerald-600" />
              <div>
                <h3 className="text-base font-extrabold text-zinc-950">
                  Números para Reportes por WhatsApp
                </h3>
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
      ) : (
        <div className="space-y-4">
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
    </div>
  );
};
