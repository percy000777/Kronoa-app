import React, {useEffect, useState} from 'react';
import {
  BellRing,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Globe,
  KeyRound,
  MessageCircle,
  Plus,
} from 'lucide-react';
import {createEmpresaAccount, type CreateEmpresaResult} from '../services/accountsApi';
import {getLimaYmd} from '../services/billingState';
import {savePlatformSettings} from '../services/firebaseDb';
import type {PlatformSettingsConfig} from '../types';
import {getPublicShareUrl, isAiStudioUrl, normalizeDomainUrl} from '../utils/appUrls';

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
  const [alertDaysBefore, setAlertDaysBefore] = useState(
    String(platformSettings.alertDaysBefore || 3)
  );
  const [publicAppUrl, setPublicAppUrl] = useState(platformSettings.publicAppUrl || '');
  const [providerName, setProviderName] = useState(
    platformSettings.providerName || 'Operador KRONOS'
  );
  const [providerWhatsapp, setProviderWhatsapp] = useState(
    platformSettings.providerWhatsapp || ''
  );
  const [providerEmail, setProviderEmail] = useState(
    platformSettings.providerEmail || creatorEmail
  );
  const [savingSettings, setSavingSettings] = useState(false);

  const defaultDueYmd = getLimaYmd(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const [newCompanyName, setNewCompanyName] = useState('');
  const [newCompanyRuc, setNewCompanyRuc] = useState('');
  const [newOwnerName, setNewOwnerName] = useState('');
  const [newOwnerEmail, setNewOwnerEmail] = useState('');
  const [newOwnerWhatsapp, setNewOwnerWhatsapp] = useState('');
  const [newTarifaPen, setNewTarifaPen] = useState('150');
  const [newFechaVencimiento, setNewFechaVencimiento] = useState(defaultDueYmd);
  const [creatingCompany, setCreatingCompany] = useState(false);
  const [lastCreatedEmpresa, setLastCreatedEmpresa] = useState<
    (CreateEmpresaResult & {companyName: string}) | null
  >(null);
  const [copiedCreds, setCopiedCreds] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    setAlertDaysBefore(String(platformSettings.alertDaysBefore || 3));
    setPublicAppUrl(platformSettings.publicAppUrl || '');
    setProviderName(platformSettings.providerName || 'Operador KRONOS');
    setProviderWhatsapp(platformSettings.providerWhatsapp || '');
    setProviderEmail(platformSettings.providerEmail || creatorEmail);
  }, [platformSettings, creatorEmail]);

  const effectivePublicUrl = getPublicShareUrl(
    sharedAppUrl,
    publicAppUrl.trim() || platformSettings.publicAppUrl
  );
  const isUsingAiStudioDomain = isAiStudioUrl(effectivePublicUrl);

  const handleSavePlatformConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    const normalizedUrl = publicAppUrl.trim() ? normalizeDomainUrl(publicAppUrl) : '';
    try {
      await savePlatformSettings(
        {
          ...platformSettings,
          alertDaysBefore: Math.max(1, Math.min(15, Math.round(Number(alertDaysBefore) || 3))),
          publicAppUrl: normalizedUrl,
          providerName: providerName.trim() || 'Operador KRONOS',
          providerWhatsapp: providerWhatsapp.replace(/\D/g, ''),
          providerEmail: providerEmail.trim().toLowerCase() || creatorEmail,
        },
        creatorEmail
      );
      setPublicAppUrl(normalizedUrl);
      onNotify?.('Configuración global del servicio guardada.', 'ok');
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
    const companyName = newCompanyName.trim();
    const ownerEmail = newOwnerEmail.trim().toLowerCase();
    const ownerWhatsapp = newOwnerWhatsapp.trim();
    if (!companyName || !ownerEmail || !ownerWhatsapp) {
      onNotify?.('Completa nombre de empresa, WhatsApp y correo del dueño.', 'err');
      return;
    }

    setCreatingCompany(true);
    try {
      const created = await createEmpresaAccount({
        companyName,
        ruc: newCompanyRuc.trim() || undefined,
        ownerName: newOwnerName.trim() || companyName,
        ownerEmail,
        ownerWhatsapp,
        tarifaMensualPen: Number(newTarifaPen) || 0,
        fechaVencimiento: newFechaVencimiento,
      });

      setLastCreatedEmpresa({...created, companyName});
      onNotify?.(`Empresa "${companyName}" creada y cuenta de dueño habilitada.`, 'ok');
      setNewCompanyName('');
      setNewCompanyRuc('');
      setNewOwnerName('');
      setNewOwnerEmail('');
      setNewOwnerWhatsapp('');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'No se pudo crear la empresa.',
        'err'
      );
    } finally {
      setCreatingCompany(false);
    }
  };

  const waDigits = (lastCreatedEmpresa?.whatsappPhone || '').replace(/\D/g, '');
  const waNormalized =
    waDigits.length === 9 && waDigits.startsWith('9') ? `51${waDigits}` : waDigits;

  return (
    <div className="space-y-5">
      {/* Alta de nueva empresa cliente */}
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
              Crear nueva empresa y dueño
            </h2>
            <p className="text-xs sm:text-sm text-zinc-600">
              Crea el panel aislado por <code className="font-mono">companyId</code> y genera una contraseña temporal única (el dueño deberá cambiarla en su primer ingreso).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block">
            <span className="text-xs font-bold text-zinc-700">Nombre de empresa *</span>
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
            <span className="text-xs font-bold text-zinc-700">RUC (opcional, 11 dígitos)</span>
            <input
              type="text"
              maxLength={11}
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
              value={newOwnerName}
              onChange={(e) => setNewOwnerName(e.target.value)}
              placeholder="Nombre y apellido"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-bold text-zinc-700">Correo del dueño *</span>
            <input
              type="email"
              required
              value={newOwnerEmail}
              onChange={(e) => setNewOwnerEmail(e.target.value)}
              placeholder="dueno@empresa.com"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-bold text-zinc-700">WhatsApp *</span>
            <input
              type="tel"
              required
              value={newOwnerWhatsapp}
              onChange={(e) => setNewOwnerWhatsapp(e.target.value)}
              placeholder="987654321"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-xs font-bold text-zinc-700">Tarifa S/</span>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={newTarifaPen}
                onChange={(e) => setNewTarifaPen(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-3 font-mono text-sm font-bold text-zinc-900 focus:border-zinc-900 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold text-zinc-700">Vencimiento</span>
              <input
                type="date"
                required
                value={newFechaVencimiento}
                onChange={(e) => setNewFechaVencimiento(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-2.5 font-mono text-xs font-bold text-zinc-900 focus:border-zinc-900 focus:outline-none"
              />
            </label>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={creatingCompany}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-5 text-sm font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span>{creatingCompany ? 'Creando empresa...' : 'Crear empresa y credenciales'}</span>
          </button>
        </div>

        {lastCreatedEmpresa && (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 space-y-3 text-xs sm:text-sm text-emerald-950">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 font-extrabold">
                <KeyRound className="h-4 w-4 text-emerald-700 shrink-0" />
                <span>
                  Credenciales generadas (visibles solo esta vez) · {lastCreatedEmpresa.companyName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setLastCreatedEmpresa(null)}
                className="text-xs font-bold text-emerald-800 underline"
              >
                Ocultar
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-lg border border-emerald-200 bg-white p-3 font-mono text-xs">
              <div>
                <span className="text-zinc-500">Correo dueño: </span>
                <strong className="text-zinc-950">{lastCreatedEmpresa.ownerEmail}</strong>
              </div>
              <div>
                <span className="text-zinc-500">Clave temporal: </span>
                <strong className="text-emerald-700 select-all">{lastCreatedEmpresa.tempPassword}</strong>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={
                  waNormalized
                    ? `https://wa.me/${waNormalized}?text=${encodeURIComponent(
                        lastCreatedEmpresa.whatsappMessage
                      )}`
                    : `https://wa.me/?text=${encodeURIComponent(lastCreatedEmpresa.whatsappMessage)}`
                }
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 text-xs font-bold text-white hover:bg-emerald-800"
              >
                <MessageCircle className="h-4 w-4" />
                <span>Enviar credenciales por WhatsApp</span>
              </a>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(lastCreatedEmpresa.whatsappMessage);
                    setCopiedCreds(true);
                    window.setTimeout(() => setCopiedCreds(false), 1800);
                    onNotify?.('Mensaje de acceso copiado.', 'ok');
                  } catch {
                    // ignore
                  }
                }}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
              >
                {copiedCreds ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>{copiedCreds ? 'Copiado' : 'Copiar mensaje'}</span>
              </button>
            </div>
          </div>
        )}
      </form>

      {/* Configuración global del servicio */}
      <form
        onSubmit={handleSavePlatformConfig}
        className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-4"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 text-emerald-400 shrink-0">
            <Globe className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-zinc-950">
              Dominio oficial y datos de cobranza manual
            </h2>
            <p className="text-xs sm:text-sm text-zinc-600 mt-0.5">
              {isUsingAiStudioDomain
                ? 'URL temporal detectada · Configura la URL pública oficial de tu servidor.'
                : 'Dominio público activo para accesos PWA.'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block">
            <span className="text-xs font-bold text-zinc-700 inline-flex items-center gap-1">
              <BellRing className="h-3.5 w-3.5 text-amber-600" />
              <span>Alerta antes de vencer (días)</span>
            </span>
            <input
              type="number"
              min="1"
              max="15"
              value={alertDaysBefore}
              onChange={(e) => setAlertDaysBefore(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-bold text-zinc-700">Titular cobranza</span>
            <input
              type="text"
              maxLength={80}
              value={providerName}
              onChange={(e) => setProviderName(e.target.value)}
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
              placeholder="987654321"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-bold text-zinc-700">Correo contacto</span>
            <input
              type="email"
              maxLength={120}
              value={providerEmail}
              onChange={(e) => setProviderEmail(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-end gap-2.5">
          <label className="flex-1 min-w-[240px] block">
            <span className="text-xs font-bold text-zinc-700">URL pública oficial de KRONOS</span>
            <input
              type="text"
              value={publicAppUrl}
              onChange={(e) => setPublicAppUrl(e.target.value)}
              placeholder="https://tu-servicio.onrender.com"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
          </label>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(effectivePublicUrl);
                setCopiedUrl(true);
                window.setTimeout(() => setCopiedUrl(false), 1800);
              } catch {
                // ignore
              }
            }}
            className="min-h-[44px] rounded-xl border border-zinc-300 bg-zinc-50 px-3.5 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
          >
            {copiedUrl ? 'Enlace copiado' : 'Copiar URL'}
          </button>
          <button
            type="submit"
            disabled={savingSettings}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-5 text-sm font-bold text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>{savingSettings ? 'Guardando...' : 'Guardar configuración'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
