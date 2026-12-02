import React, {useEffect, useState} from 'react';
import {
  Ban,
  BellRing,
  Building2,
  Bus,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  CreditCard,
  Globe,
  Mail,
  MessageCircle,
  MessageSquare,
  Minus,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {auth} from '../services/googleAuth';
import {
  adjustCompanyUnitsAndRenewal,
  computeCompanyLicenseStatus,
  createClientCompany,
  deleteClientCompany,
  extendCompanyDays,
  savePlatformSettings,
  toggleCompanySuspension,
} from '../services/firebaseDb';
import type {
  CompanyLicense,
  PaymentRequest,
  PlatformSettingsConfig,
} from '../types';
import {
  apiUrl,
  getPublicShareUrl,
  getRoleShareUrl,
  isAiStudioUrl,
  normalizeDomainUrl,
} from '../utils/appUrls';

interface CompanyLicensesPanelProps {
  creatorEmail: string;
  platformSettings: PlatformSettingsConfig;
  companies: CompanyLicense[];
  payments?: PaymentRequest[];
  sharedAppUrl?: string;
  onNotify?: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}

export const CompanyLicensesPanel: React.FC<CompanyLicensesPanelProps> = ({
  creatorEmail,
  platformSettings,
  companies,
  payments = [],
  sharedAppUrl,
  onNotify,
}) => {
  // Configuración global de acceso (7 días por defecto), alertas y contacto del proveedor
  const [defaultTrialDays, setDefaultTrialDays] = useState(String(platformSettings.trialDays || 7));
  const [alertDaysBefore, setAlertDaysBefore] = useState(
    String(platformSettings.alertDaysBefore || 3)
  );
  const [publicAppUrl, setPublicAppUrl] = useState(platformSettings.publicAppUrl || '');
  const [providerName, setProviderName] = useState(
    platformSettings.providerName || 'Proveedor KRONOS'
  );
  const [providerWhatsapp, setProviderWhatsapp] = useState(
    platformSettings.providerWhatsapp || ''
  );
  const [providerEmail, setProviderEmail] = useState(
    platformSettings.providerEmail || creatorEmail
  );
  const [savingSettings, setSavingSettings] = useState(false);

  // Registro de nueva empresa compradora (7 días de acceso + código de confirmación)
  const [newCompanyName, setNewCompanyName] = useState('');
  const [newCompanyRuc, setNewCompanyRuc] = useState('');
  const [newOwnerEmail, setNewOwnerEmail] = useState('');
  const [newOwnerName, setNewOwnerName] = useState('');
  const [newOwnerPhone, setNewOwnerPhone] = useState('');
  const [newCompanyTrialDays, setNewCompanyTrialDays] = useState(
    String(platformSettings.trialDays || 7)
  );
  const [creatingCompany, setCreatingCompany] = useState(false);
  const [lastCreatedInvite, setLastCreatedInvite] = useState<{
    companyName: string;
    code: string;
    email?: string;
    phone?: string;
  } | null>(null);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);

  // Acciones en línea por empresa
  const [busyCompanyId, setBusyCompanyId] = useState<string | null>(null);
  const [expandedPaymentsId, setExpandedPaymentsId] = useState<string | null>(null);

  const [copiedRoleLink, setCopiedRoleLink] = useState<'empresa' | 'chofer' | null>(null);

  useEffect(() => {
    setDefaultTrialDays(String(platformSettings.trialDays || 7));
    setAlertDaysBefore(String(platformSettings.alertDaysBefore || 3));
    setPublicAppUrl(platformSettings.publicAppUrl || '');
    setProviderName(platformSettings.providerName || 'Proveedor KRONOS');
    setProviderWhatsapp(platformSettings.providerWhatsapp || '');
    setProviderEmail(platformSettings.providerEmail || creatorEmail);
  }, [platformSettings, creatorEmail]);

  const handleSavePlatformConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    const normalizedUrl = publicAppUrl.trim() ? normalizeDomainUrl(publicAppUrl) : '';
    try {
      await savePlatformSettings(creatorEmail, {
        ...platformSettings,
        trialDays: Math.max(1, Math.min(365, Math.round(Number(defaultTrialDays) || 7))),
        alertDaysBefore: Math.max(1, Math.min(29, Math.round(Number(alertDaysBefore) || 3))),
        publicAppUrl: normalizedUrl,
        providerName: providerName.trim() || 'Proveedor KRONOS',
        providerWhatsapp: providerWhatsapp.trim(),
        providerEmail: providerEmail.trim().toLowerCase() || creatorEmail,
      });

      const idToken = await auth.currentUser?.getIdToken().catch(() => '');
      if (idToken) {
        const res = await fetch(apiUrl('/api/domain'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({publicAppUrl: normalizedUrl}),
        });
        if (!res.ok) {
          const errData = (await res.json().catch(() => ({}))) as {error?: string};
          throw new Error(errData.error || 'No se pudo sincronizar el dominio en el servidor.');
        }
      }

      setPublicAppUrl(normalizedUrl);
      onNotify?.(
        normalizedUrl
          ? `Dominio Render (${normalizedUrl}) y configuración global guardados.`
          : 'Configuración global actualizada (enlace público automático).',
        'ok'
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'No se pudo guardar la configuración global.',
        'err'
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCreateCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = newOwnerEmail.trim().toLowerCase();
    const cleanPhone = newOwnerPhone.trim();
    if (!cleanEmail && !cleanPhone) {
      onNotify?.(
        'Ingresa el Correo Google y/o Celular/WhatsApp del comprador para generar su código de confirmación.',
        'err'
      );
      return;
    }
    setCreatingCompany(true);
    try {
      const {activationCode} = await createClientCompany(creatorEmail, {
        companyName: newCompanyName.trim(),
        ruc: newCompanyRuc.trim(),
        ownerEmail: cleanEmail,
        ownerName: newOwnerName.trim(),
        ownerPhone: cleanPhone,
        trialDays: Math.max(1, Math.min(365, Math.round(Number(newCompanyTrialDays) || 7))),
      });
      setLastCreatedInvite({
        companyName: newCompanyName.trim(),
        code: activationCode,
        email: cleanEmail || undefined,
        phone: cleanPhone || undefined,
      });
      onNotify?.(
        `Empresa "${newCompanyName.trim()}" registrada (${newCompanyTrialDays}d gratis). Código: ${activationCode}`,
        'ok'
      );
      setNewCompanyName('');
      setNewCompanyRuc('');
      setNewOwnerEmail('');
      setNewOwnerName('');
      setNewOwnerPhone('');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Error registrando empresa cliente.',
        'err'
      );
    } finally {
      setCreatingCompany(false);
    }
  };

  const handleToggleSuspend = async (c: CompanyLicense, suspend: boolean) => {
    setBusyCompanyId(c.id);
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
          ? `Acceso quitado en 1 clic a "${c.companyName}" (Dueño y Conductores bloqueados).`
          : `Acceso reactivado para "${c.companyName}".`,
        suspend ? 'info' : 'ok'
      );
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'No se pudo cambiar el estado.', 'err');
    } finally {
      setBusyCompanyId(null);
    }
  };

  const handleExtendDays = async (c: CompanyLicense, days: number) => {
    setBusyCompanyId(c.id);
    try {
      await extendCompanyDays(c, days);
      onNotify?.(`Se agregaron +${days} días de acceso a "${c.companyName}".`, 'ok');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'No se pudo extender la licencia.', 'err');
    } finally {
      setBusyCompanyId(null);
    }
  };

  const handleAdjustExtraBuses = async (c: CompanyLicense, delta: number) => {
    setBusyCompanyId(c.id);
    try {
      await adjustCompanyUnitsAndRenewal({
        company: c,
        creatorEmail,
        deltaExtraBuses: delta,
      });
      onNotify?.(
        delta > 0
          ? `Se agregó +1 bus adicional a "${c.companyName}".`
          : `Se redujo -1 bus adicional a "${c.companyName}".`,
        'ok'
      );
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'No se pudo ajustar las unidades.', 'err');
    } finally {
      setBusyCompanyId(null);
    }
  };

  const handleDeleteCompany = async (c: CompanyLicense) => {
    setBusyCompanyId(c.id);
    try {
      await deleteClientCompany(c.id, c.activationCode);
      onNotify?.(`Empresa "${c.companyName}" eliminada del listado.`, 'info');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'No se pudo eliminar la empresa.', 'err');
    } finally {
      setBusyCompanyId(null);
    }
  };

  const effectivePublicUrl = getPublicShareUrl(
    sharedAppUrl,
    publicAppUrl.trim() || platformSettings.publicAppUrl
  );
  const empresaShareUrl = getRoleShareUrl(effectivePublicUrl, 'empresa');
  const choferShareUrl = getRoleShareUrl(effectivePublicUrl, 'chofer');
  const isUsingAiStudioDomain = isAiStudioUrl(effectivePublicUrl);
  const alertDaysThreshold = Math.max(1, Math.min(29, platformSettings.alertDaysBefore || 3));

  return (
    <div className="space-y-5">
      {/* Bloque 1: Dominio Render, Prueba Gratuita y Alertas del Creador */}
      <form
        onSubmit={handleSavePlatformConfig}
        className="rounded-2xl border-2 border-zinc-900 bg-white p-5 space-y-4 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 text-white">
              <Globe className="h-5 w-5 text-emerald-400" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-extrabold text-zinc-950">
                  Dominio Render, Prueba Gratuita y Enlaces Públicos
                </h2>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                    isUsingAiStudioDomain
                      ? 'bg-amber-100 text-amber-900 border border-amber-300'
                      : 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                  }`}
                >
                  {isUsingAiStudioDomain
                    ? 'Enlace Temporal AI Studio'
                    : 'Dominio Propio / Render Activo'}
                </span>
              </div>
              <p className="text-xs text-zinc-600 mt-0.5">
                Aquí defines el dominio oficial de Render para los enlaces de Empresas, Conductores y la instalación PWA.
              </p>
            </div>
          </div>
          <span className="rounded-md bg-zinc-900 px-2.5 py-1 text-[10px] font-extrabold text-white uppercase">
            Solo Creador
          </span>
        </div>

        {isUsingAiStudioDomain && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 space-y-1.5">
            <div className="font-extrabold">
              ¿Por qué aparece el dominio de AI Studio (ais-pre-...) en lugar de Render?
            </div>
            <p className="leading-relaxed">
              Mientras abres la app desde Google AI Studio, el navegador está en los servidores de Google
              (<code className="font-mono">*.run.app</code>). Para usar tu dominio de Render (ej.{' '}
              <code className="font-mono">https://kronos-flotas.onrender.com</code>):{' '}
              <strong>1)</strong> Pega abajo tu URL de Render y guarda (así todos los enlaces compartidos
              saldrán con tu dominio Render), <strong>2)</strong> Despliega en Render desde tu GitHub, y{' '}
              <strong>3)</strong> En <strong>Firebase Console → Authentication → Authorized domains</strong>{' '}
              agrega ese dominio de Render para permitir el inicio de sesión con Google.
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block">
            <span className="text-xs font-bold text-zinc-700">Días de Acceso / Prueba (por defecto 7)</span>
            <input
              type="number"
              min="1"
              max="365"
              value={defaultTrialDays}
              onChange={(e) => setDefaultTrialDays(e.target.value)}
              className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-bold text-zinc-700 flex items-center gap-1">
              <BellRing className="h-3.5 w-3.5 text-amber-600" />
              <span>Alerta previa al vencer (días)</span>
            </span>
            <input
              type="number"
              min="1"
              max="29"
              value={alertDaysBefore}
              onChange={(e) => setAlertDaysBefore(e.target.value)}
              className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-bold text-zinc-700">Nombre del Proveedor</span>
            <input
              type="text"
              maxLength={80}
              value={providerName}
              onChange={(e) => setProviderName(e.target.value)}
              placeholder="Ej. Proveedor KRONOS"
              className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 px-3 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-bold text-zinc-700 flex items-center gap-1">
              <MessageCircle className="h-3.5 w-3.5 text-emerald-700" />
              <span>WhatsApp del Proveedor (para renovar tras 7d)</span>
            </span>
            <input
              type="tel"
              maxLength={24}
              value={providerWhatsapp}
              onChange={(e) => setProviderWhatsapp(e.target.value)}
              placeholder="Ej. +51 999 888 777"
              className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="text-xs font-bold text-zinc-700 flex items-center gap-1">
              <Mail className="h-3.5 w-3.5 text-zinc-700" />
              <span>Correo Gmail del Proveedor</span>
            </span>
            <input
              type="email"
              maxLength={120}
              value={providerEmail}
              onChange={(e) => setProviderEmail(e.target.value)}
              placeholder={creatorEmail}
              className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 px-3 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-end gap-2.5">
          <label className="flex-1 min-w-[240px] block">
            <span className="text-xs font-bold text-zinc-700 flex items-center gap-1.5">
              <Globe className="h-3.5 w-3.5 text-emerald-700" />
              <span>URL Oficial de Render o Dominio Propio (ej. https://kronos-flotas.onrender.com)</span>
            </span>
            <input
              type="text"
              value={publicAppUrl}
              onChange={(e) => setPublicAppUrl(e.target.value)}
              placeholder="https://tu-servicio.onrender.com"
              className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>
          {typeof window !== 'undefined' && !isAiStudioUrl(window.location.origin) && (
            <button
              type="button"
              onClick={() => setPublicAppUrl(`${window.location.origin}/`)}
              className="min-h-[40px] rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
            >
              Usar dominio actual
            </button>
          )}
          <button
            type="submit"
            disabled={savingSettings}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-5 text-xs font-bold text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>{savingSettings ? 'Guardando...' : 'Guardar Dominio y Config'}</span>
          </button>
        </div>

        {/* Vista previa directa de los 2 enlaces con el dominio configurado */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-emerald-900">Enlace Empresas:</div>
              <div className="font-mono text-[11px] text-zinc-700 truncate">{empresaShareUrl}</div>
            </div>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(empresaShareUrl);
                  setCopiedRoleLink('empresa');
                  setTimeout(() => setCopiedRoleLink(null), 1800);
                } catch {
                  // ignore
                }
              }}
              className="shrink-0 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-zinc-800 hover:bg-zinc-100"
            >
              {copiedRoleLink === 'empresa' ? 'Copiado' : 'Copiar'}
            </button>
          </div>
          <div className="flex items-center justify-between gap-2 min-w-0 border-t sm:border-t-0 sm:border-l border-zinc-200 pt-2 sm:pt-0 sm:pl-3">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-amber-900">Enlace Conductores:</div>
              <div className="font-mono text-[11px] text-zinc-700 truncate">{choferShareUrl}</div>
            </div>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(choferShareUrl);
                  setCopiedRoleLink('chofer');
                  setTimeout(() => setCopiedRoleLink(null), 1800);
                } catch {
                  // ignore
                }
              }}
              className="shrink-0 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-zinc-800 hover:bg-zinc-100"
            >
              {copiedRoleLink === 'chofer' ? 'Copiado' : 'Copiar'}
            </button>
          </div>
        </div>
      </form>

      {/* Bloque 2: Registrar Empresa Compradora + Lista con 1-Clic Quitar Acceso */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-5 overflow-hidden min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-zinc-900">
                Empresas Clientes KRONOS ({companies.length})
              </h3>
              <p className="text-xs text-zinc-500">
                Cada empresa tiene su propio Dueño (panel aislado), conductores limitados, acceso inicial de {platformSettings.trialDays || 7} días y bloqueo/renovación en 1 clic.
              </p>
            </div>
          </div>
        </div>

        <form
          onSubmit={handleCreateCompany}
          className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold text-zinc-800">
            <div className="flex items-center gap-2">
              <Plus className="h-4 w-4 text-emerald-700" />
              <span>Activar Nueva Empresa Cliente (Genera Código de Confirmación)</span>
            </div>
            <span className="text-[11px] font-medium text-zinc-500">
              Ingresa Correo Google y/o Celular para enviarle su enlace y código por SMS, WhatsApp o Email
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <input
              type="text"
              required
              value={newCompanyName}
              onChange={(e) => setNewCompanyName(e.target.value)}
              placeholder="Nombre Empresa (ej. Transportes Sol)"
              className="min-h-[40px] rounded-xl border border-zinc-300 bg-white px-3 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
            <input
              type="text"
              maxLength={15}
              value={newCompanyRuc}
              onChange={(e) => setNewCompanyRuc(e.target.value.replace(/\D/g, ''))}
              placeholder="RUC Empresa (opcional)"
              className="min-h-[40px] rounded-xl border border-zinc-300 bg-white px-3 font-mono text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
            <input
              type="email"
              value={newOwnerEmail}
              onChange={(e) => setNewOwnerEmail(e.target.value)}
              placeholder="Correo Google (o vacío si envías por SMS)"
              className="min-h-[40px] rounded-xl border border-zinc-300 bg-white px-3 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
            <input
              type="text"
              required
              value={newOwnerName}
              onChange={(e) => setNewOwnerName(e.target.value)}
              placeholder="Nombre del Dueño Comprador"
              className="min-h-[40px] rounded-xl border border-zinc-300 bg-white px-3 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
            <input
              type="tel"
              value={newOwnerPhone}
              onChange={(e) => setNewOwnerPhone(e.target.value)}
              placeholder="Celular / WhatsApp (para enviar código SMS)"
              className="min-h-[40px] rounded-xl border border-zinc-300 bg-white px-3 font-mono text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
            <label className="flex items-center gap-2 rounded-xl border border-zinc-300 bg-white px-3 text-xs text-zinc-700">
              <span className="font-bold whitespace-nowrap">Gratis (días):</span>
              <input
                type="number"
                min="1"
                max="365"
                value={newCompanyTrialDays}
                onChange={(e) => setNewCompanyTrialDays(e.target.value)}
                className="w-full font-mono font-bold text-zinc-900 focus:outline-none"
              />
            </label>
            <button
              type="submit"
              disabled={creatingCompany}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              <span>{creatingCompany ? 'Creando...' : 'Crear + Generar Código'}</span>
            </button>
          </div>

          {lastCreatedInvite && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-950">
              <div>
                <strong>{lastCreatedInvite.companyName}</strong> lista. Envía este código al comprador para confirmar su compra:{' '}
                <code className="rounded bg-white border border-emerald-300 px-2 py-0.5 font-mono font-extrabold text-emerald-900">
                  {lastCreatedInvite.code}
                </code>
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      `Enlace KRONOS Empresas: ${empresaShareUrl}\nCódigo de confirmación: ${lastCreatedInvite.code}`
                    );
                    onNotify?.('Enlace para Empresas y código copiados al portapapeles.', 'ok');
                  } catch {
                    // ignore
                  }
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-800"
              >
                <Copy className="h-3 w-3" />
                <span>Copiar Enlace Empresa y Código</span>
              </button>
            </div>
          )}
        </form>

        {companies.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-300 p-6 text-center text-xs text-zinc-500">
            Aún no registraste empresas. Autoriza un usuario Gmail arriba o crea una empresa con 7 días de acceso y código de confirmación.
          </div>
        ) : (
          <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 overflow-hidden">
            {companies.map((c) => {
              const st = computeCompanyLicenseStatus(c);
              const isBusy = busyCompanyId === c.id;
              const isExpiringSoon = st.active && st.daysRemaining <= alertDaysThreshold;
              const endStr = st.effectiveEndsAtMs
                ? new Date(st.effectiveEndsAtMs).toLocaleDateString('es-PE', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })
                : '-';
              const cleanPhone = (c.ownerPhone || '').replace(/\D/g, '');
              const waPhone =
                cleanPhone.length === 9 && cleanPhone.startsWith('9') ? `51${cleanPhone}` : cleanPhone;

              const inviteMessage =
                isExpiringSoon || !st.active
                  ? `Hola ${c.ownerName}, te recordamos que el acceso de *${c.companyName}* en *KRONOS* ${
                      !st.active ? 'ya finalizó' : `vence en ${st.daysRemaining} día(s) (${endStr})`
                    }.\n\nComunícate con el proveedor (${providerEmail}) para coordinar la renovación y mantener activo tu acceso en:\n${empresaShareUrl}`
                  : `Hola ${c.ownerName}, ya está lista tu empresa *${c.companyName}* en *KRONOS* con *${
                      platformSettings.trialDays || 7
                    } días de acceso*.\n\n1. Abre el enlace para Empresas en Chrome o Safari: ${empresaShareUrl}\n2. Toca "Ingresar con Google" usando tu cuenta Gmail${
                      c.ownerEmail ? ` (${c.ownerEmail})` : ''
                    }.${
                      c.activationCode
                        ? `\n3. Activa tu cuenta ingresando tu correo Gmail y este código: ${c.activationCode}`
                        : ''
                    }\n\nPodrás registrar tus buses, registrar a tus conductores y ver tu flota en tiempo real.`;

              const smsHref = cleanPhone ? `sms:${cleanPhone}?body=${encodeURIComponent(inviteMessage)}` : '';
              const waHref = `https://wa.me/${waPhone}?text=${encodeURIComponent(inviteMessage)}`;
              const mailHref = c.ownerEmail
                ? `mailto:${encodeURIComponent(c.ownerEmail)}?subject=${encodeURIComponent(
                    `KRONOS - Acceso y Código de Confirmación (${c.companyName})`
                  )}&body=${encodeURIComponent(inviteMessage)}`
                : '';

              const companyPayments = payments.filter(
                (p) =>
                  (p.empresa_id && p.empresa_id === c.id) ||
                  (c.ownerEmail && p.usuario_email === c.ownerEmail.toLowerCase())
              );
              const includedPlanBuses = Math.max(1, c.includedBuses ?? 2);
              const extraPurchased = Math.max(0, c.extraBusesPurchased ?? 0);
              const allowedBuses = st.inTrial ? 3 : includedPlanBuses + extraPurchased;
              const allowedUsers = st.inTrial ? 4 : allowedBuses + 1;
              const showCompanyPayments = expandedPaymentsId === c.id;

              return (
                <div
                  key={c.id}
                  className="p-3.5 sm:p-4 space-y-3 bg-white hover:bg-zinc-50/70 min-w-0"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-zinc-950">{c.companyName}</span>
                        {c.ruc && (
                          <span className="font-mono text-[11px] text-zinc-500">RUC {c.ruc}</span>
                        )}
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                            st.status === 'SUSPENDED'
                              ? 'bg-red-600 text-white'
                              : st.status === 'EXPIRED'
                              ? 'bg-amber-500 text-zinc-950'
                              : st.status === 'TRIAL'
                              ? 'bg-blue-100 text-blue-900'
                              : 'bg-emerald-100 text-emerald-900'
                          }`}
                        >
                          {st.status === 'SUSPENDED'
                            ? 'SUSPENDIDO'
                            : st.status === 'EXPIRED'
                            ? 'VENCIDO'
                            : st.status === 'TRIAL'
                            ? `PRUEBA GRATIS · ${st.daysRemaining}d`
                            : `ACTIVO · ${st.daysRemaining}d`}
                        </span>
                        {isExpiringSoon && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 border border-amber-300 px-2 py-0.5 text-[10px] font-extrabold text-amber-900 uppercase">
                            <BellRing className="h-3 w-3" />
                            <span>¡Vence pronto!</span>
                          </span>
                        )}
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                            c.buyerConfirmed === false
                              ? 'bg-amber-50 border border-amber-300 text-amber-800'
                              : 'bg-zinc-100 text-zinc-700'
                          }`}
                        >
                          {c.buyerConfirmed === false ? 'Pendiente Confirmar' : 'Compra Confirmada'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-zinc-700">
                        <span className="inline-flex items-center gap-1 rounded bg-zinc-100 px-2 py-0.5 text-zinc-800">
                          <Bus className="h-3 w-3 text-emerald-700" />
                          <span>
                            {c.packageName || (st.inTrial ? 'Prueba 7d' : 'Plan Básico')}: {allowedBuses}{' '}
                            buses · {allowedUsers} usuarios ({allowedBuses} + 1 dueño)
                          </span>
                        </span>
                        {typeof c.monthlyFeePen === 'number' && !st.inTrial && (
                          <span className="font-mono text-emerald-800 font-extrabold">
                            S/ {c.monthlyFeePen.toFixed(2)}/mes
                          </span>
                        )}
                      </div>

                      <div className="text-xs text-zinc-600 flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span>
                          Dueño: <strong className="text-zinc-900">{c.ownerName}</strong> (
                          {c.ownerEmail || 'Pendiente de correo'})
                        </span>
                        {c.ownerPhone && (
                          <span className="font-mono text-zinc-700">· Tel: {c.ownerPhone}</span>
                        )}
                        <span>
                          · Vence: <strong className="font-mono">{endStr}</strong>
                        </span>
                        {c.activationCode && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(c.activationCode || '');
                                setCopiedCodeId(c.id);
                                setTimeout(() => setCopiedCodeId(null), 1800);
                              } catch {
                                // ignore
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded border border-zinc-300 bg-zinc-50 px-1.5 py-0.5 font-mono text-[11px] font-extrabold text-zinc-900 hover:bg-zinc-100"
                            title="Copiar código de confirmación"
                          >
                            <span>Cód: {c.activationCode}</span>
                            {copiedCodeId === c.id ? (
                              <Check className="h-3 w-3 text-emerald-600" />
                            ) : (
                              <Copy className="h-3 w-3 text-zinc-500" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {smsHref && (
                        <a
                          href={smsHref}
                          className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1 text-xs font-bold text-sky-900 hover:bg-sky-100"
                          title="Enviar enlace y código por SMS"
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">SMS</span>
                        </a>
                      )}

                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
                        title={
                          isExpiringSoon || !st.active
                            ? 'Enviar recordatorio de renovación por WhatsApp'
                            : 'Enviar link y código de confirmación por WhatsApp'
                        }
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">
                          {isExpiringSoon || !st.active ? 'Recordar WA' : 'WhatsApp'}
                        </span>
                      </a>

                      {mailHref && (
                        <a
                          href={mailHref}
                          className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                          title="Enviar acceso y código por Correo"
                        >
                          <Mail className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Correo</span>
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(inviteMessage);
                            setCopiedInviteId(c.id);
                            setTimeout(() => setCopiedInviteId(null), 1800);
                            onNotify?.(`Mensaje de invitación copiado para ${c.companyName}.`, 'info');
                          } catch {
                            // ignore
                          }
                        }}
                        className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-xs font-bold text-zinc-700 hover:bg-zinc-100"
                        title="Copiar mensaje completo con enlace y código"
                      >
                        {copiedInviteId === c.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleAdjustExtraBuses(c, 1)}
                        className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-xs font-extrabold text-zinc-800 hover:bg-zinc-100 disabled:opacity-50 whitespace-nowrap"
                        title="Agregar +1 bus/usuario al cupo"
                      >
                        <Plus className="h-3.5 w-3.5 text-emerald-700" />
                        <span>1 Bus</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy || extraPurchased <= 0}
                        onClick={() => handleAdjustExtraBuses(c, -1)}
                        className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-xs font-bold text-zinc-700 hover:bg-zinc-100 disabled:opacity-40 whitespace-nowrap"
                        title="Quitar 1 bus adicional"
                      >
                        <Minus className="h-3.5 w-3.5" />
                        <span>1 Bus</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleExtendDays(c, 7)}
                        className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-extrabold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50 whitespace-nowrap"
                        title="Dar +7 días de acceso"
                      >
                        <CalendarPlus className="h-3.5 w-3.5" />
                        <span>+7 días</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleExtendDays(c, 30)}
                        className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-blue-300 bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-900 hover:bg-blue-100 disabled:opacity-50 whitespace-nowrap"
                        title="Sumar +30 días de licencia"
                      >
                        <CalendarPlus className="h-3.5 w-3.5" />
                        <span>+30 días</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedPaymentsId((prev) => (prev === c.id ? null : c.id))
                        }
                        className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-xs font-bold text-zinc-800 hover:bg-zinc-100 whitespace-nowrap"
                      >
                        <CreditCard className="h-3.5 w-3.5 text-zinc-600" />
                        <span>Pagos ({companyPayments.length})</span>
                        <ChevronDown
                          className={`h-3.5 w-3.5 transition-transform ${
                            showCompanyPayments ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleSuspend(c, !c.manualSuspended)}
                        className={`min-h-[36px] inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-extrabold transition-colors disabled:opacity-50 ${
                          c.manualSuspended
                            ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                            : 'bg-red-600 text-white hover:bg-red-700'
                        }`}
                      >
                        {c.manualSuspended ? (
                          <>
                            <ShieldCheck className="h-3.5 w-3.5" />
                            <span>Reactivar</span>
                          </>
                        ) : (
                          <>
                            <Ban className="h-3.5 w-3.5" />
                            <span>Quitar Acceso</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDeleteCompany(c)}
                        className="min-h-[36px] rounded-lg border border-zinc-200 p-2 text-zinc-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                        title="Eliminar empresa"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {showCompanyPayments && (
                    <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 space-y-2">
                      <div className="text-[11px] font-extrabold uppercase tracking-wide text-zinc-700">
                        Historial de Pagos Reportados ({companyPayments.length})
                      </div>
                      {companyPayments.length === 0 ? (
                        <p className="text-xs text-zinc-500">
                          Aún no registra pagos reportados en el sistema.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {companyPayments.map((p) => (
                            <div
                              key={p.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs"
                            >
                              <div>
                                <span className="font-bold text-zinc-900">
                                  {p.plan_solicitado_nombre}
                                </span>{' '}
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
                          ))}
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
    </div>
  );
};
