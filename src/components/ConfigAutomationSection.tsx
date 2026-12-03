import React, {useEffect, useState} from 'react';
import type {User} from 'firebase/auth';
import {Activity, ChevronDown, ChevronUp, Globe, Send, Webhook} from 'lucide-react';
import {savePlatformSettings} from '../services/firebaseDb';
import {auth} from '../services/googleAuth';
import type {MakeIntegrationStatus, PlatformSettingsConfig} from '../types';
import {apiUrl, normalizeDomainUrl} from '../utils/appUrls';

const AUTOMATION_EVENTS: Array<{
  event: string;
  title: string;
  description: string;
  sample: Record<string, unknown>;
}> = [
  {
    event: 'bus_added_billing',
    title: 'Alta de Bus y Cobro Extra',
    description:
      'Se dispara cuando una Empresa implementa un bus adicional y recalcula su total mensual.',
    sample: {
      companyId: 'emp_cliente',
      companyName: 'Transportes Demo',
      plate: 'ABC-123',
      includedBuses: 2,
      activeBuses: 3,
      extraBuses: 1,
      extraBusFeePen: 5,
      totalMonthlyPen: 35,
    },
  },
  {
    event: 'package_assigned',
    title: 'Asignación de Paquete',
    description:
      'Se dispara cuando el Creador asigna o cambia el paquete a una Empresa o Conductor directo.',
    sample: {
      targetType: 'empresa',
      targetId: 'emp_cliente',
      packageId: 'pkg_empresa_5',
      packageName: 'Empresa Flota (5 Buses)',
      pricePen: 50,
      includedBuses: 5,
      extraBusFeePen: 5,
    },
  },
  {
    event: 'renewal_requested',
    title: 'Solicitud de Renovación',
    description:
      'Se dispara cuando una Empresa o Conductor solicita renovar o ampliar su paquete.',
    sample: {
      requesterEmail: 'flota@empresa.pe',
      accountType: 'empresa',
      totalMonthlyPen: 35,
    },
  },
  {
    event: 'garita_signed',
    title: 'Conformidad de Garita Sellada',
    description:
      'Se dispara al firmar y sellar la devolución de Garita para envío automático de PDF/Excel.',
    sample: {
      plate: 'ABC-123',
      tripNumber: 1,
      garitaControlTime: '22:04',
    },
  },
];

interface ConfigAutomationSectionProps {
  user: User | null;
  adminEmail: string;
  isOnline: boolean;
  cachedDniCount: number;
  apisperuConfigured: boolean | null;
  platformSettings: PlatformSettingsConfig;
  makeStatus: MakeIntegrationStatus | null;
  onOpenMakeTab?: () => void;
  onSaveMakeConfig?: (cfg: {
    makeWebhookUrl: string;
    makeSecret?: string;
    clearSecret?: boolean;
    autoSendScan: boolean;
    autoSendCritical: boolean;
    autoSendGarita: boolean;
    autoSendBilling?: boolean;
  }) => Promise<void>;
  onDispatchAutomation?: (
    event: string,
    payload: Record<string, unknown>,
    silentIfUnconfigured?: boolean
  ) => Promise<{delivered: boolean; error?: string; httpStatus?: number}>;
  onNotify?: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}

export const ConfigAutomationSection: React.FC<ConfigAutomationSectionProps> = ({
  user,
  adminEmail,
  isOnline,
  cachedDniCount,
  apisperuConfigured,
  platformSettings,
  makeStatus,
  onOpenMakeTab,
  onSaveMakeConfig,
  onDispatchAutomation,
  onNotify,
}) => {
  const [automationWebhookInput, setAutomationWebhookInput] = useState(
    makeStatus?.makeWebhookUrl || platformSettings.automationWebhookUrl || ''
  );
  const [automationSecretInput, setAutomationSecretInput] = useState('');
  const [autoSendBilling, setAutoSendBilling] = useState(makeStatus?.autoSendBilling !== false);
  const [autoSendGarita, setAutoSendGarita] = useState(makeStatus?.autoSendGarita !== false);
  const [autoSendCritical, setAutoSendCritical] = useState(makeStatus?.autoSendCritical !== false);
  const [publicDomainInput, setPublicDomainInput] = useState(platformSettings.publicAppUrl || '');
  const [providerNameInput, setProviderNameInput] = useState(
    platformSettings.providerName || 'Proveedor KRONOS'
  );
  const [providerWhatsappInput, setProviderWhatsappInput] = useState(
    platformSettings.providerWhatsapp || ''
  );
  const [providerEmailInput] = useState(platformSettings.providerEmail || adminEmail);
  const [savingAutomation, setSavingAutomation] = useState(false);

  const [showTechnicalExtras, setShowTechnicalExtras] = useState(false);
  const [testingEvent, setTestingEvent] = useState<string | null>(null);
  const [testDni, setTestDni] = useState('');
  const [testingApi, setTestingApi] = useState(false);
  const [testResult, setTestResult] = useState<{ok: boolean; text: string} | null>(null);

  useEffect(() => {
    setPublicDomainInput(platformSettings.publicAppUrl || '');
    setProviderNameInput(platformSettings.providerName || 'Proveedor KRONOS');
    setProviderWhatsappInput(platformSettings.providerWhatsapp || '');
    if (!makeStatus?.makeWebhookUrl && platformSettings.automationWebhookUrl) {
      setAutomationWebhookInput(platformSettings.automationWebhookUrl);
    }
  }, [platformSettings, makeStatus?.makeWebhookUrl]);

  useEffect(() => {
    if (makeStatus) {
      if (makeStatus.makeWebhookUrl) setAutomationWebhookInput(makeStatus.makeWebhookUrl);
      setAutoSendBilling(makeStatus.autoSendBilling !== false);
      setAutoSendGarita(makeStatus.autoSendGarita !== false);
      setAutoSendCritical(makeStatus.autoSendCritical !== false);
    }
  }, [makeStatus]);

  const handleSaveAutomationAndDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAutomation(true);
    const normalizedUrl = publicDomainInput.trim() ? normalizeDomainUrl(publicDomainInput) : '';
    const cleanWebhook = automationWebhookInput.trim();
    try {
      await savePlatformSettings(adminEmail, {
        ...platformSettings,
        publicAppUrl: normalizedUrl,
        providerName: providerNameInput.trim() || 'Proveedor KRONOS',
        providerWhatsapp: providerWhatsappInput.trim(),
        providerEmail: providerEmailInput.trim().toLowerCase() || adminEmail,
        automationWebhookUrl: cleanWebhook,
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

      if (onSaveMakeConfig) {
        await onSaveMakeConfig({
          makeWebhookUrl: cleanWebhook,
          makeSecret: automationSecretInput.trim() || undefined,
          autoSendScan: makeStatus?.autoSendScan ?? false,
          autoSendCritical,
          autoSendGarita,
          autoSendBilling,
        });
      }

      setPublicDomainInput(normalizedUrl);
      setAutomationSecretInput('');
      onNotify?.('Automatización, Webhook y dominio público actualizados.', 'ok');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'No se pudo guardar la configuración del sistema.',
        'err'
      );
    } finally {
      setSavingAutomation(false);
    }
  };

  const handleTestAutomationEvent = async (
    eventName: string,
    samplePayload: Record<string, unknown>
  ) => {
    if (!onDispatchAutomation) return;
    setTestingEvent(eventName);
    try {
      const res = await onDispatchAutomation(eventName, {
        ...samplePayload,
        testMode: true,
        triggeredBy: user?.email || adminEmail,
      });
      if (res.delivered) {
        onNotify?.(`Evento "${eventName}" entregado correctamente al webhook.`, 'ok');
      } else {
        onNotify?.(res.error || 'Configura primero la URL del Webhook arriba.', 'err');
      }
    } finally {
      setTestingEvent(null);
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
        onSubmit={handleSaveAutomationAndDomain}
        className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-amber-400">
              <Webhook className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-zinc-950">
                Dominio Público, Soporte y Automatización
              </h2>
              <p className="text-sm text-zinc-600">
                Configura tu dominio oficial, número de WhatsApp para clientes y webhook de Make.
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

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-sm font-bold text-zinc-800">Webhook Make / n8n (Opcional)</span>
            <input
              type="url"
              value={automationWebhookInput}
              onChange={(e) => setAutomationWebhookInput(e.target.value)}
              placeholder="https://hook.us1.make.com/..."
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-sm text-zinc-900"
            />
          </label>
          <label className="block">
            <span className="text-sm font-bold text-zinc-800">
              Clave Webhook {makeStatus?.hasSecret ? '(Configurada)' : '(Opcional)'}
            </span>
            <input
              type="password"
              value={automationSecretInput}
              onChange={(e) => setAutomationSecretInput(e.target.value)}
              placeholder={
                makeStatus?.hasSecret
                  ? 'Dejar vacío para mantener la clave actual'
                  : 'Header x-krono-secret'
              }
              className="mt-1 min-h-[44px] w-full rounded-xl border border-zinc-300 px-3 font-mono text-sm text-zinc-900"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-sm">
          <label className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 font-semibold text-zinc-800 cursor-pointer">
            <input
              type="checkbox"
              checked={autoSendBilling}
              onChange={(e) => setAutoSendBilling(e.target.checked)}
              className="h-4 w-4 rounded border-zinc-300"
            />
            <span>Eventos de cobro y buses</span>
          </label>
          <label className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 font-semibold text-zinc-800 cursor-pointer">
            <input
              type="checkbox"
              checked={autoSendGarita}
              onChange={(e) => setAutoSendGarita(e.target.checked)}
              className="h-4 w-4 rounded border-zinc-300"
            />
            <span>Garita sellada automática</span>
          </label>
          <label className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 font-semibold text-zinc-800 cursor-pointer">
            <input
              type="checkbox"
              checked={autoSendCritical}
              onChange={(e) => setAutoSendCritical(e.target.checked)}
              className="h-4 w-4 rounded border-zinc-300"
            />
            <span>Alertas de seguridad</span>
          </label>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingAutomation || !isOnline}
            className="min-h-[48px] w-full sm:w-auto rounded-xl bg-zinc-900 px-5 py-2.5 text-sm font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            {savingAutomation ? 'Guardando...' : 'Guardar Dominio y Automatización'}
          </button>
        </div>
      </form>

      {/* Más opciones técnicas: Contratos JSON y Prueba ApisPeru */}
      <div className="rounded-2xl border border-zinc-200 bg-white overflow-hidden">
        <button
          type="button"
          onClick={() => setShowTechnicalExtras((v) => !v)}
          className="min-h-[48px] w-full px-4 sm:px-5 py-3 flex items-center justify-between text-left hover:bg-zinc-50"
        >
          <div>
            <div className="text-sm font-extrabold text-zinc-950">
              Más opciones técnicas (Pruebas ApisPeru y Contratos Webhook JSON)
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
                    Endpoint entrante disponible: <code className="font-mono">/api/bot/inbound</code>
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

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {AUTOMATION_EVENTS.map((item) => (
                <div
                  key={item.event}
                  className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-mono text-xs font-extrabold text-zinc-950">
                        {item.event}
                      </div>
                      <div className="text-xs font-bold text-zinc-600">{item.title}</div>
                    </div>
                    {onDispatchAutomation && (
                      <button
                        type="button"
                        disabled={testingEvent === item.event || !isOnline}
                        onClick={() => void handleTestAutomationEvent(item.event, item.sample)}
                        className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>{testingEvent === item.event ? '...' : 'Probar'}</span>
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-zinc-600">{item.description}</p>
                  <pre className="overflow-x-auto rounded-lg bg-zinc-950 p-2 font-mono text-[11px] text-emerald-300">
                    {JSON.stringify(item.sample, null, 2)}
                  </pre>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
