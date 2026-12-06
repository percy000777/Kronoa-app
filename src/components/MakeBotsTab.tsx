import React, {useEffect, useState} from 'react';
import {
  Bot,
  CheckCircle2,
  Copy,
  Webhook,
  Zap,
} from 'lucide-react';
import type {
  BusUnit,
  MakeIntegrationStatus,
} from '../types';

interface MakeBotsTabProps {
  buses: BusUnit[];
  todayStr: string;
  isOnline: boolean;
  makeStatus: MakeIntegrationStatus | null;
  onSaveMakeConfig: (cfg: {
    makeWebhookUrl: string;
    makeSecret?: string;
    clearSecret?: boolean;
    autoSendScan: boolean;
    autoSendCritical: boolean;
    autoSendGarita: boolean;
  }) => Promise<void>;
  onDispatchMake: (
    event: string,
    payload: Record<string, unknown>
  ) => Promise<{delivered: boolean; error?: string; httpStatus?: number}>;
}

export const MakeBotsTab: React.FC<MakeBotsTabProps> = ({
  buses,
  todayStr,
  isOnline,
  makeStatus,
  onSaveMakeConfig,
  onDispatchMake,
}) => {
  const [webhookUrl, setWebhookUrl] = useState(makeStatus?.makeWebhookUrl || '');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [autoSendScan, setAutoSendScan] = useState(makeStatus?.autoSendScan ?? false);
  const [autoSendCritical, setAutoSendCritical] = useState(makeStatus?.autoSendCritical ?? true);
  const [autoSendGarita, setAutoSendGarita] = useState(makeStatus?.autoSendGarita ?? true);
  const [savingMake, setSavingMake] = useState(false);
  const [testingMake, setTestingMake] = useState(false);
  const [makeMsg, setMakeMsg] = useState<{ok: boolean; text: string} | null>(null);
  const [copiedPayload, setCopiedPayload] = useState(false);
  const [copiedInbound, setCopiedInbound] = useState(false);

  useEffect(() => {
    if (!makeStatus) return;
    setWebhookUrl(makeStatus.makeWebhookUrl || '');
    setAutoSendScan(makeStatus.autoSendScan);
    setAutoSendCritical(makeStatus.autoSendCritical);
    setAutoSendGarita(makeStatus.autoSendGarita);
  }, [makeStatus]);

  const handleSaveMakeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      setMakeMsg({
        ok: false,
        text: 'Sin señal de internet: conecta el equipo para guardar la configuración del Webhook.',
      });
      return;
    }
    setSavingMake(true);
    setMakeMsg(null);
    try {
      await onSaveMakeConfig({
        makeWebhookUrl: webhookUrl.trim(),
        makeSecret: webhookSecret.trim() || undefined,
        autoSendScan,
        autoSendCritical,
        autoSendGarita,
      });
      setWebhookSecret('');
      setMakeMsg({ok: true, text: 'Conexión de automatización y disparadores guardados correctamente.'});
    } catch (err) {
      setMakeMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'No se pudo guardar la configuración de automatización.',
      });
    } finally {
      setSavingMake(false);
    }
  };

  const handleTestMakeWebhook = async () => {
    if (!isOnline) {
      setMakeMsg({
        ok: false,
        text: 'Sin señal de internet: conecta el equipo para probar el Webhook de automatización.',
      });
      return;
    }
    setTestingMake(true);
    setMakeMsg(null);
    const res = await onDispatchMake('test_ping', {
      message: 'Prueba oficial desde KRONOS hacia plataforma de automatización (Make / Zapier / n8n / Webhook)',
      activeBuses: buses.length,
      date: todayStr,
    });
    setTestingMake(false);
    setMakeMsg(
      res.delivered
        ? {ok: true, text: `Webhook respondió OK (HTTP ${res.httpStatus || 200}). Automatización conectada.`}
        : {ok: false, text: res.error || 'No se pudo contactar el Webhook de automatización.'}
    );
  };

  const sampleJson = JSON.stringify(
    {
      source: 'KRONOS',
      event: 'garita_signed | security_alert | passenger_scan | garita_returned',
      sentAt: new Date().toISOString(),
      data: {
        plate: buses[0]?.plate || 'BUS-01',
        clientCompany: buses[0]?.clientCompany || 'Empresa',
        driverName: buses[0]?.driverName || 'Conductor',
        totalPassengers: 24,
        signedByDriver: true,
        signedByGarita: true,
      },
    },
    null,
    2
  );

  const inboundUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/api/bot/inbound` : '/api/bot/inbound';

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(sampleJson);
      setCopiedPayload(true);
      setTimeout(() => setCopiedPayload(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleCopyInbound = async () => {
    try {
      await navigator.clipboard.writeText(inboundUrl);
      setCopiedInbound(true);
      setTimeout(() => setCopiedInbound(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-emerald-400">
            <Webhook className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-slate-900">
              Automatización · Make, Zapier, n8n o Webhook Propio
            </h2>
            <p className="text-xs sm:text-sm text-slate-600">
              Conecta KRONOS con Make.com, n8n, Zapier, Google Apps Script o cualquier Webhook para automatizar alertas, reportes de Garita y bots.
            </p>
          </div>
        </div>

        <div className="text-xs sm:text-sm text-slate-600 flex items-center gap-3">
          <span>
            Estado Automatización:{' '}
            <strong className={makeStatus?.configured ? 'text-emerald-700' : 'text-amber-700'}>
              {makeStatus?.configured ? 'Conectado' : 'Sin configurar'}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Flota activa: <strong className="font-mono text-slate-900">{buses.length}</strong>
          </span>
        </div>
      </div>

      {!isOnline && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs sm:text-sm text-amber-950 font-semibold">
          Sin señal de internet: conecta el equipo para guardar cambios o enviar una prueba al Webhook.
        </div>
      )}

      {makeMsg && (
        <div
          className={`rounded-2xl border px-4 py-3 text-xs sm:text-sm font-semibold ${
            makeMsg.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          {makeMsg.text}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-4">
          <form
            onSubmit={handleSaveMakeSubmit}
            className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs"
          >
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                Configuración de Webhook de Automatización
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                Compatible con Make, Zapier, n8n o servidor propio. Los eventos se envían desde el servidor sin exponer tu clave a empresas ni conductores.
              </p>
            </div>

            <label className="block">
              <span className="text-xs sm:text-sm font-bold text-slate-700">
                URL del Webhook (Make, n8n, Zapier u otro)
              </span>
              <input
                type="url"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://hook.us1.make.com/... o URL de n8n / Zapier"
                className="mt-1 min-h-[48px] w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs sm:text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs sm:text-sm font-bold text-slate-700">
                Clave / API Key secreta (Opcional — Header x-make-apikey)
              </span>
              <input
                type="password"
                value={webhookSecret}
                onChange={(e) => setWebhookSecret(e.target.value)}
                placeholder={
                  makeStatus?.hasSecret
                    ? '•••••••• (ya configurada; escribe solo para cambiarla)'
                    : 'Opcional para autenticar tu webhook'
                }
                className="mt-1 min-h-[48px] w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs sm:text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </label>

            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs sm:text-sm">
              <div className="font-bold text-slate-800">
                Disparadores Automáticos hacia tu Plataforma:
              </div>
              <label className="flex items-start gap-2.5 cursor-pointer py-1">
                <input
                  type="checkbox"
                  checked={autoSendCritical}
                  onChange={(e) => setAutoSendCritical(e.target.checked)}
                  className="mt-0.5 h-5 w-5 rounded border-slate-300 text-emerald-600 shrink-0"
                />
                <span>
                  <strong>Alertas Críticas (Bot WhatsApp inmediato):</strong> cuando detecta personal
                  que NO PERTENECE o CESADO.
                </span>
              </label>
              <label className="flex items-start gap-2.5 cursor-pointer py-1">
                <input
                  type="checkbox"
                  checked={autoSendGarita}
                  onChange={(e) => setAutoSendGarita(e.target.checked)}
                  className="mt-0.5 h-5 w-5 rounded border-slate-300 text-emerald-600 shrink-0"
                />
                <span>
                  <strong>Hoja de Garita Firmada:</strong> dispara el manifiesto firmado digitalmente por Conductor y Garita.
                </span>
              </label>
              <label className="flex items-start gap-2.5 cursor-pointer py-1">
                <input
                  type="checkbox"
                  checked={autoSendScan}
                  onChange={(e) => setAutoSendScan(e.target.checked)}
                  className="mt-0.5 h-5 w-5 rounded border-slate-300 text-emerald-600 shrink-0"
                />
                <span>
                  <strong>Cada escaneo de pasajero:</strong> envía cada registro DNI en vivo hacia tu automatización.
                </span>
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={savingMake || !isOnline}
                className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>{savingMake ? 'Guardando...' : 'Guardar Automatización'}</span>
              </button>
              <button
                type="button"
                onClick={handleTestMakeWebhook}
                disabled={testingMake || !webhookUrl.trim() || !isOnline}
                className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-600 bg-emerald-50 px-4 py-2 text-sm font-bold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
              >
                <Zap className="h-4 w-4" />
                <span>{testingMake ? 'Probando...' : 'Probar Webhook'}</span>
              </button>
            </div>
          </form>

          {makeStatus && makeStatus.recentLogs.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2 shadow-xs">
              <h3 className="text-xs font-bold text-slate-700">
                Últimos envíos de Automatización ({makeStatus.recentLogs.length})
              </h3>
              <div className="divide-y divide-slate-100 text-xs">
                {makeStatus.recentLogs.slice(0, 8).map((log) => (
                  <div key={log.id} className="flex items-center justify-between gap-2 py-2">
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-slate-900">{log.event}</span>
                      <span className="text-slate-500">
                        {' '}
                        · {log.timestamp.slice(0, 19).replace('T', ' ')}
                      </span>
                      {log.error && (
                        <div className="text-[11px] text-red-600 truncate">{log.error}</div>
                      )}
                    </div>
                    <span
                      className={`font-bold shrink-0 ${
                        log.delivered ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {log.delivered ? `OK (${log.httpStatus || 200})` : 'Error'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3.5 shadow-xs">
            <div className="flex items-center gap-2.5">
              <Bot className="h-5 w-5 text-emerald-600" />
              <h3 className="text-sm font-bold text-slate-900">
                Guía de Conexión: Make, Zapier, n8n o Webhook
              </h3>
            </div>
            <ol className="list-decimal pl-5 space-y-2 text-xs leading-relaxed text-slate-700">
              <li>
                En <strong>Make.com, Zapier, n8n o Google Apps Script</strong>, crea un Webhook entrante, pega la URL a la izquierda y pulsa{' '}
                <strong>Probar Webhook</strong>.
              </li>
              <li>
                Filtra por{' '}
                <code className="font-mono bg-slate-100 px-1 rounded">event</code>:
                <ul className="list-disc pl-4 mt-1 space-y-1 text-slate-600">
                  <li>
                    <code className="font-mono">security_alert</code> → Notificación inmediata al WhatsApp de flota ante personal no autorizado o cesado.
                  </li>
                  <li>
                    <code className="font-mono">garita_signed</code> → Archiva el manifiesto firmado en tu nube y notifica a Garita por WhatsApp o correo.
                  </li>
                  <li>
                    <code className="font-mono">passenger_scan</code> → Procesa en vivo cada abordaje DNI en tus flujos externos.
                  </li>
                </ul>
              </li>
              <li>
                Para consultar KRONOS desde un bot externo, realiza un HTTP POST hacia:
                <div className="mt-1.5 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2">
                  <code className="flex-1 min-w-0 font-mono text-xs text-slate-800 break-all">
                    {inboundUrl}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyInbound}
                    className="min-h-[44px] shrink-0 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-emerald-700 hover:bg-slate-100"
                  >
                    {copiedInbound ? 'Copiado' : 'Copiar'}
                  </button>
                </div>
              </li>
            </ol>

            <div className="pt-2 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                <span className="font-bold text-slate-700">Estructura JSON enviada al Webhook:</span>
                <button
                  type="button"
                  onClick={handleCopyJson}
                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-emerald-700 hover:bg-slate-100 shrink-0"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>{copiedPayload ? 'Copiado' : 'Copiar JSON'}</span>
                </button>
              </div>
              <pre className="overflow-x-auto rounded-xl bg-slate-900 p-3 font-mono text-xs text-slate-100">
                {sampleJson}
              </pre>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
