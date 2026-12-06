import React, {useEffect, useState} from 'react';
import {
  BellRing,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Globe,
  Mail,
  MessageCircle,
  MessageSquare,
  Plus,
} from 'lucide-react';
import {createClientCompany, savePlatformSettings} from '../services/firebaseDb';
import {auth} from '../services/googleAuth';
import type {PlatformSettingsConfig} from '../types';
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
  sharedAppUrl?: string;
  onNotify?: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}

export const CompanyLicensesPanel: React.FC<CompanyLicensesPanelProps> = ({
  creatorEmail,
  platformSettings,
  sharedAppUrl,
  onNotify,
}) => {
  const [defaultTrialDays, setDefaultTrialDays] = useState(String(platformSettings.trialDays || 7));
  const [alertDaysBefore, setAlertDaysBefore] = useState(
    String(platformSettings.alertDaysBefore || 3)
  );
  const [publicAppUrl, setPublicAppUrl] = useState(platformSettings.publicAppUrl || '');
  const [providerName, setProviderName] = useState(
    platformSettings.providerName || 'Desarrollador KRONOS'
  );
  const [providerWhatsapp, setProviderWhatsapp] = useState(
    platformSettings.providerWhatsapp || ''
  );
  const [providerEmail, setProviderEmail] = useState(
    platformSettings.providerEmail || creatorEmail
  );
  const [savingSettings, setSavingSettings] = useState(false);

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
    ownerName: string;
    code: string;
    email?: string;
    phone?: string;
  } | null>(null);
  const [copiedRoleLink, setCopiedRoleLink] = useState<'empresa' | 'chofer' | null>(null);
  const [copiedInviteMsg, setCopiedInviteMsg] = useState(false);

  useEffect(() => {
    setDefaultTrialDays(String(platformSettings.trialDays || 7));
    setAlertDaysBefore(String(platformSettings.alertDaysBefore || 3));
    setPublicAppUrl(platformSettings.publicAppUrl || '');
    setProviderName(platformSettings.providerName || 'Desarrollador KRONOS');
    setProviderWhatsapp(platformSettings.providerWhatsapp || '');
    setProviderEmail(platformSettings.providerEmail || creatorEmail);
  }, [platformSettings, creatorEmail]);

  const effectivePublicUrl = getPublicShareUrl(
    sharedAppUrl,
    publicAppUrl.trim() || platformSettings.publicAppUrl
  );
  const empresaShareUrl = getRoleShareUrl(effectivePublicUrl, 'empresa');
  const choferShareUrl = getRoleShareUrl(effectivePublicUrl, 'chofer');
  const isUsingAiStudioDomain = isAiStudioUrl(effectivePublicUrl);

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
        providerName: providerName.trim() || 'Desarrollador KRONOS',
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
          ? `Dominio (${normalizedUrl}) y configuración global guardados.`
          : 'Configuración global actualizada.',
        'ok'
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'No se pudo guardar la configuración.',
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
        'Ingresa el correo Google o celular/WhatsApp del comprador para generar su código.',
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
        ownerName: newOwnerName.trim(),
        code: activationCode,
        email: cleanEmail || undefined,
        phone: cleanPhone || undefined,
      });
      onNotify?.(
        `Empresa "${newCompanyName.trim()}" creada (${newCompanyTrialDays}d gratis). Código: ${activationCode}`,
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

  const invitePreviewText = lastCreatedInvite
    ? `Hola ${lastCreatedInvite.ownerName}, ya está lista tu empresa "${
        lastCreatedInvite.companyName
      }" en KRONOS.\n\n1. Abre el enlace para Empresas: ${empresaShareUrl}\n2. Inicia sesión con Google${
        lastCreatedInvite.email ? ` (${lastCreatedInvite.email})` : ''
      }.\n3. Ingresa tu código de confirmación: ${lastCreatedInvite.code}`
    : '';

  const inviteDigits = (lastCreatedInvite?.phone || '').replace(/\D/g, '');
  const inviteWaDigits =
    inviteDigits.length === 9 && inviteDigits.startsWith('9')
      ? `51${inviteDigits}`
      : inviteDigits;

  return (
    <div className="space-y-5">
      {/* Bloque 1: Registrar nueva empresa compradora */}
      <form
        onSubmit={handleCreateCompany}
        className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-4"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shrink-0">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-zinc-950">
              Registrar nueva empresa cliente
            </h2>
            <p className="text-xs sm:text-sm text-zinc-600">
              Crea el panel aislado del dueño con {platformSettings.trialDays || 7} días gratis y genera su código de confirmación.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block">
            <span className="text-xs font-bold text-zinc-700">Nombre de empresa</span>
            <input
              type="text"
              required
              value={newCompanyName}
              onChange={(e) => setNewCompanyName(e.target.value)}
              placeholder="Ej. Transportes Sol"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-bold text-zinc-700">RUC (opcional)</span>
            <input
              type="text"
              maxLength={15}
              value={newCompanyRuc}
              onChange={(e) => setNewCompanyRuc(e.target.value.replace(/\D/g, ''))}
              placeholder="20XXXXXXXXX"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-bold text-zinc-700">Nombre del dueño</span>
            <input
              type="text"
              required
              value={newOwnerName}
              onChange={(e) => setNewOwnerName(e.target.value)}
              placeholder="Nombre completo"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-bold text-zinc-700">Correo Google (opcional si SMS)</span>
            <input
              type="email"
              value={newOwnerEmail}
              onChange={(e) => setNewOwnerEmail(e.target.value)}
              placeholder="dueno@gmail.com"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-bold text-zinc-700">Celular / WhatsApp</span>
            <input
              type="tel"
              value={newOwnerPhone}
              onChange={(e) => setNewOwnerPhone(e.target.value)}
              placeholder="987654321"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-bold text-zinc-700">Días gratis iniciales</span>
            <input
              type="number"
              min="1"
              max="365"
              value={newCompanyTrialDays}
              onChange={(e) => setNewCompanyTrialDays(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-sm font-bold text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={creatingCompany}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-5 text-sm font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span>{creatingCompany ? 'Creando...' : 'Crear empresa y código'}</span>
          </button>
        </div>

        {lastCreatedInvite && (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 space-y-2.5 text-xs sm:text-sm text-emerald-950">
            <div>
              <strong>{lastCreatedInvite.companyName}</strong> registrada. Código de activación:{' '}
              <code className="rounded bg-white border border-emerald-300 px-2 py-0.5 font-mono font-extrabold text-emerald-900">
                {lastCreatedInvite.code}
              </code>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={
                  inviteWaDigits
                    ? `https://wa.me/${inviteWaDigits}?text=${encodeURIComponent(invitePreviewText)}`
                    : `https://wa.me/?text=${encodeURIComponent(invitePreviewText)}`
                }
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-xs font-bold text-white hover:bg-emerald-800"
              >
                <MessageCircle className="h-4 w-4" />
                <span>Enviar por WhatsApp</span>
              </a>
              {inviteDigits && (
                <a
                  href={`sms:${inviteDigits}?body=${encodeURIComponent(invitePreviewText)}`}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
                >
                  <MessageSquare className="h-4 w-4" />
                  <span>SMS</span>
                </a>
              )}
              {lastCreatedInvite.email && (
                <a
                  href={`mailto:${encodeURIComponent(
                    lastCreatedInvite.email
                  )}?subject=${encodeURIComponent(
                    `KRONOS - Acceso y Código (${lastCreatedInvite.companyName})`
                  )}&body=${encodeURIComponent(invitePreviewText)}`}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
                >
                  <Mail className="h-4 w-4" />
                  <span>Correo</span>
                </a>
              )}
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(invitePreviewText);
                    setCopiedInviteMsg(true);
                    window.setTimeout(() => setCopiedInviteMsg(false), 1800);
                    onNotify?.('Mensaje y código copiados al portapapeles.', 'ok');
                  } catch {
                    // ignore
                  }
                }}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
              >
                {copiedInviteMsg ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>{copiedInviteMsg ? 'Copiado' : 'Copiar invitación'}</span>
              </button>
            </div>
          </div>
        )}
      </form>

      {/* Bloque 2: Dominio Render, Prueba Gratuita y Enlaces Públicos */}
      <form
        onSubmit={handleSavePlatformConfig}
        className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 text-emerald-400 shrink-0">
              <Globe className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-zinc-950">
                Dominio Render, prueba gratuita y enlaces públicos
              </h2>
              <p className="text-xs sm:text-sm text-zinc-600 mt-0.5">
                {isUsingAiStudioDomain
                  ? 'Enlace temporal detectado · Configura tu URL oficial de Render para enlaces PWA'
                  : 'Dominio propio / Render activo'}
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block">
            <span className="text-xs font-bold text-zinc-700">Días gratis por defecto</span>
            <input
              type="number"
              min="1"
              max="365"
              value={defaultTrialDays}
              onChange={(e) => setDefaultTrialDays(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-bold text-zinc-700 inline-flex items-center gap-1">
              <BellRing className="h-3.5 w-3.5 text-amber-600" />
              <span>Alerta previa al corte (días)</span>
            </span>
            <input
              type="number"
              min="1"
              max="29"
              value={alertDaysBefore}
              onChange={(e) => setAlertDaysBefore(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-bold text-zinc-700">Titular / Proveedor</span>
            <input
              type="text"
              maxLength={80}
              value={providerName}
              onChange={(e) => setProviderName(e.target.value)}
              placeholder="Ej. Percy Acuña"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-bold text-zinc-700">WhatsApp / Yape / Plin</span>
            <input
              type="tel"
              maxLength={24}
              value={providerWhatsapp}
              onChange={(e) => setProviderWhatsapp(e.target.value)}
              placeholder="Ej. 987654321"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="text-xs font-bold text-zinc-700">Correo Gmail del proveedor</span>
            <input
              type="email"
              maxLength={120}
              value={providerEmail}
              onChange={(e) => setProviderEmail(e.target.value)}
              placeholder={creatorEmail}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-end gap-2.5">
          <label className="flex-1 min-w-[240px] block">
            <span className="text-xs font-bold text-zinc-700">
              URL oficial de Render o dominio propio
            </span>
            <input
              type="text"
              value={publicAppUrl}
              onChange={(e) => setPublicAppUrl(e.target.value)}
              placeholder="https://tu-servicio.onrender.com"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>
          {typeof window !== 'undefined' && !isAiStudioUrl(window.location.origin) && (
            <button
              type="button"
              onClick={() => setPublicAppUrl(`${window.location.origin}/`)}
              className="min-h-[44px] rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
            >
              Usar dominio actual
            </button>
          )}
          <button
            type="submit"
            disabled={savingSettings}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-5 text-sm font-bold text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>{savingSettings ? 'Guardando...' : 'Guardar dominio y config'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <div className="font-bold text-emerald-900">Enlace Empresas</div>
              <div className="font-mono text-zinc-700 truncate">{empresaShareUrl}</div>
            </div>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(empresaShareUrl);
                  setCopiedRoleLink('empresa');
                  window.setTimeout(() => setCopiedRoleLink(null), 1800);
                } catch {
                  // ignore
                }
              }}
              className="min-h-[40px] shrink-0 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
            >
              {copiedRoleLink === 'empresa' ? 'Copiado' : 'Copiar'}
            </button>
          </div>
          <div className="flex items-center justify-between gap-2 min-w-0 border-t sm:border-t-0 sm:border-l border-zinc-200 pt-2 sm:pt-0 sm:pl-3">
            <div className="min-w-0">
              <div className="font-bold text-amber-900">Enlace Conductores</div>
              <div className="font-mono text-zinc-700 truncate">{choferShareUrl}</div>
            </div>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(choferShareUrl);
                  setCopiedRoleLink('chofer');
                  window.setTimeout(() => setCopiedRoleLink(null), 1800);
                } catch {
                  // ignore
                }
              }}
              className="min-h-[40px] shrink-0 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
            >
              {copiedRoleLink === 'chofer' ? 'Copiado' : 'Copiar'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
