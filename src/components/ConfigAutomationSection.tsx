import React, {useEffect, useState} from 'react';
import {Activity, ChevronDown, ChevronUp, Globe} from 'lucide-react';
import {savePlatformSettings} from '../services/firebaseDb';
import {auth} from '../services/googleAuth';
import type {PlatformSettingsConfig} from '../types';
import {apiUrl, normalizeDomainUrl} from '../utils/appUrls';

interface ConfigAutomationSectionProps {
  adminEmail: string;
  isOnline: boolean;
  cachedDniCount: number;
  apisperuConfigured: boolean | null;
  platformSettings: PlatformSettingsConfig;
  onOpenMakeTab?: () => void;
  onNotify?: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}

export const ConfigAutomationSection: React.FC<ConfigAutomationSectionProps> = ({
  adminEmail,
  isOnline,
  cachedDniCount,
  apisperuConfigured,
  platformSettings,
  onOpenMakeTab,
  onNotify,
}) => {
  const [publicDomainInput, setPublicDomainInput] = useState(platformSettings.publicAppUrl || '');
  const [providerNameInput, setProviderNameInput] = useState(
    platformSettings.providerName || 'Proveedor KRONOS'
  );
  const [providerWhatsappInput, setProviderWhatsappInput] = useState(
    platformSettings.providerWhatsapp || ''
  );
  const [providerEmailInput] = useState(platformSettings.providerEmail || adminEmail);
  const [savingConfig, setSavingConfig] = useState(false);

  const [showTechnicalExtras, setShowTechnicalExtras] = useState(false);
  const [testDni, setTestDni] = useState('');
  const [testingApi, setTestingApi] = useState(false);
  const [testResult, setTestResult] = useState<{ok: boolean; text: string} | null>(null);

  useEffect(() => {
    setPublicDomainInput(platformSettings.publicAppUrl || '');
    setProviderNameInput(platformSettings.providerName || 'Proveedor KRONOS');
    setProviderWhatsappInput(platformSettings.providerWhatsapp || '');
  }, [platformSettings]);

  const handleSaveDomainAndSupport = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    const normalizedUrl = publicDomainInput.trim() ? normalizeDomainUrl(publicDomainInput) : '';
    try {
      await savePlatformSettings(adminEmail, {
        ...platformSettings,
        publicAppUrl: normalizedUrl,
        providerName: providerNameInput.trim() || 'Proveedor KRONOS',
        providerWhatsapp: providerWhatsappInput.trim(),
        providerEmail: providerEmailInput.trim().toLowerCase() || adminEmail,
      });

      const idToken = await auth.currentUser?.getIdToken().catch(() => '');
      if (idToken) {
        await fetch(apiUrl('/api/domain'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({publicAppUrl: normalizedUrl}),
        }).catch(() => {});
      }

      setPublicDomainInput(normalizedUrl);
      onNotify?.('Dominio público y datos de soporte actualizados.', 'ok');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'No se pudo guardar la configuración del sistema.',
        'err'
      );
    } finally {
      setSavingConfig(false);
    }
  };

  const handleTestApisPeru = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = testDni.replace(/\D/g, '').trim();
    if (!/^\d{8}$/.test(cleaned)) {
      setTestResult({ok: false, text: 'Ingresa un DNI válido de 8 dígitos para probar.'});
      return;
    }
    setTestingApi(true);
    setTestResult(null);
    try {
      const idToken = await auth.currentUser?.getIdToken().catch(() => '');
      const headers: Record<string, string> = {};
      if (idToken) headers.Authorization = `Bearer ${idToken}`;
      const res = await fetch(apiUrl(`/api/dni/${cleaned}?refresh=1`), {headers});
      const data = (await res.json()) as {
        found?: boolean;
        error?: string;
        record?: {fullName: string; dni: string};
      };
      if (res.ok && data.found && data.record) {
        setTestResult({
          ok: true,
          text: `ApisPeru OK: ${data.record.fullName} (DNI ${data.record.dni}) guardado en caché.`,
        });
      } else {
        setTestResult({
          ok: false,
          text: data.error || 'No se pudo consultar ApisPeru.',
        });
      }
    } catch {
      setTestResult({ok: false, text: 'Error de red consultando el servidor.'});
    } finally {
      setTestingApi(false);
    }
  };

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleSaveDomainAndSupport}
        className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-amber-400">
              <Globe className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-zinc-950">
                Dominio Público y Soporte
              </h2>
              <p className="text-sm text-zinc-600">
                Configura tu dominio oficial y número de WhatsApp para cobranza manual y soporte.
              </p>
            </div>
          </div>
          {onOpenMakeTab && (
            <button
              type="button"
              onClick={onOpenMakeTab}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-sm font-bold text-zinc-800 hover:bg-zinc-100"
            >
              <Activity className="h-4 w-4" />
              <span>Consola Make</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="sm:col-span-2 block">
            <span className="text-sm font-bold text-zinc-800 inline-flex items-center gap-1.5">
              <Globe className="h-4 w-4 text-zinc-500" />
              <span>Dominio Público Oficial</span>
            </span>
            <input
              type="url"
              value={publicDomainInput}
              onChange={(e) => setPublicDomainInput(e.target.value)}
              placeholder="https://kronos-flotas.onrender.com"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-sm text-zinc-900"
            />
          </label>
          <label className="block">
            <span className="text-sm font-bold text-zinc-800">WhatsApp Soporte</span>
            <input
              type="tel"
              value={providerWhatsappInput}
              onChange={(e) => setProviderWhatsappInput(e.target.value)}
              placeholder="9XXXXXXXX"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-sm text-zinc-900"
            />
          </label>
          <label className="block">
            <span className="text-sm font-bold text-zinc-800">Nombre Soporte</span>
            <input
              type="text"
              value={providerNameInput}
              onChange={(e) => setProviderNameInput(e.target.value)}
              placeholder="Proveedor KRONOS"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 text-sm text-zinc-900"
            />
          </label>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingConfig || !isOnline}
            className="min-h-[48px] w-full sm:w-auto rounded-xl bg-zinc-900 px-5 py-2.5 text-sm font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            {savingConfig ? 'Guardando...' : 'Guardar Dominio y Soporte'}
          </button>
        </div>
      </form>

      {/* Más opciones técnicas: Prueba ApisPeru */}
      <div className="rounded-2xl border border-zinc-200 bg-white overflow-hidden">
        <button
          type="button"
          onClick={() => setShowTechnicalExtras((v) => !v)}
          className="min-h-[48px] w-full px-4 sm:px-5 py-3 flex items-center justify-between text-left hover:bg-zinc-50"
        >
          <div>
            <div className="text-sm font-extrabold text-zinc-950">
              Más opciones técnicas (Prueba ApisPeru RENIEC)
            </div>
            <div className="text-xs text-zinc-600">
              Caché local: {cachedDniCount} DNIs · ApisPeru:{' '}
              {apisperuConfigured === null
                ? 'Verificando...'
                : apisperuConfigured
                ? 'Token Activo'
                : 'Pendiente'}
            </div>
          </div>
          {showTechnicalExtras ? (
            <ChevronUp className="h-5 w-5 text-zinc-600" />
          ) : (
            <ChevronDown className="h-5 w-5 text-zinc-600" />
          )}
        </button>

        {showTechnicalExtras && (
          <div className="p-4 sm:p-5 pt-2 border-t border-zinc-200 space-y-4">
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-extrabold text-zinc-950">
                    Probar ApisPeru RENIEC
                  </h3>
                  <p className="text-xs text-zinc-600">
                    Consulta directa al servicio RENIEC y caché compartido.
                  </p>
                </div>
                <form onSubmit={handleTestApisPeru} className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={8}
                    value={testDni}
                    onChange={(e) => setTestDni(e.target.value.replace(/\D/g, ''))}
                    placeholder="DNI 8 dígitos"
                    className="min-h-[44px] w-40 rounded-xl border border-zinc-300 bg-white px-3 font-mono text-sm"
                  />
                  <button
                    type="submit"
                    disabled={testingApi || testDni.length !== 8}
                    className="min-h-[44px] rounded-xl bg-zinc-900 px-4 text-sm font-bold text-white hover:bg-zinc-800 disabled:opacity-50"
                  >
                    {testingApi ? 'Probando...' : 'Probar ApisPeru'}
                  </button>
                </form>
              </div>
              {testResult && (
                <div
                  className={`rounded-xl border px-3 py-2 text-sm font-semibold ${
                    testResult.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                      : 'border-red-200 bg-red-50 text-red-900'
                  }`}
                >
                  {testResult.text}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
