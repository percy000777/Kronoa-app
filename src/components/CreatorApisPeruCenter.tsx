import React from 'react';
import {AlertTriangle, ChevronDown, ChevronUp, Cpu, RefreshCw} from 'lucide-react';
import {updateApisPeruAdminSettings} from '../services/dniResolver';
import {auth} from '../services/googleAuth';
import type {ApisPeruAdminTelemetry} from '../types';
import {apiUrl} from '../utils/appUrls';
import {StatusChip} from './ui';

interface CreatorApisPeruCenterProps {
  open: boolean;
  onToggle: () => void;
  apisperuTelemetry: ApisPeruAdminTelemetry | null;
  loadingApisAdmin: boolean;
  isOnline: boolean;
  editMonthlyLimit: string;
  onChangeEditMonthlyLimit: (val: string) => void;
  savingApisAdmin: boolean;
  onSetSavingApisAdmin: (val: boolean) => void;
  testRucInput: string;
  onChangeTestRucInput: (val: string) => void;
  testingRuc: boolean;
  onSetTestingRuc: (val: boolean) => void;
  testRucMsg: {ok: boolean; text: string} | null;
  onSetTestRucMsg: (val: {ok: boolean; text: string} | null) => void;
  onReload: () => Promise<void>;
  onNotify?: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}

export const CreatorApisPeruCenter: React.FC<CreatorApisPeruCenterProps> = ({
  open,
  onToggle,
  apisperuTelemetry,
  loadingApisAdmin,
  isOnline,
  editMonthlyLimit,
  onChangeEditMonthlyLimit,
  savingApisAdmin,
  onSetSavingApisAdmin,
  testRucInput,
  onChangeTestRucInput,
  testingRuc,
  onSetTestingRuc,
  testRucMsg,
  onSetTestRucMsg,
  onReload,
  onNotify,
}) => {
  const [testDniInput, setTestDniInput] = React.useState('');
  const [testingDni, setTestingDni] = React.useState(false);
  const [testDniMsg, setTestDniMsg] = React.useState<{ok: boolean; text: string} | null>(null);

  return (
    <div className="kronos-surface rounded-2xl border border-zinc-300 overflow-hidden bg-white">
      <button
        type="button"
        onClick={onToggle}
        className="w-full min-h-[56px] px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-zinc-50 transition-colors"
      >
        <span className="inline-flex items-center gap-2.5 min-w-0">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-900 text-emerald-400 shrink-0">
            <Cpu className="h-4 w-4" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-extrabold text-zinc-950 truncate">
              APISPERU y Caché Centralizada (Servidor Único)
            </span>
            <span className="block text-xs text-zinc-500">
              {apisperuTelemetry
                ? `Créditos mes: ${apisperuTelemetry.monthUsed} / ${apisperuTelemetry.monthLimit} (${apisperuTelemetry.percentUsed}%) · Ahorro caché: ${apisperuTelemetry.cacheHitsSaved}`
                : 'Token APISPERU_TOKEN del servidor y consumo global'}
            </span>
          </span>
        </span>
        <span className="inline-flex items-center gap-2 shrink-0">
          {apisperuTelemetry && (
            <StatusChip
              tone={
                apisperuTelemetry.percentUsed >= 90
                  ? 'rose'
                  : apisperuTelemetry.percentUsed >= 80
                  ? 'amber'
                  : 'emerald'
              }
              className="font-mono tabular-nums"
            >
              {apisperuTelemetry.monthUsed}/{apisperuTelemetry.monthLimit}
            </StatusChip>
          )}
          {open ? (
            <ChevronUp className="h-4 w-4 text-zinc-500" />
          ) : (
            <ChevronDown className="h-4 w-4 text-zinc-500" />
          )}
        </span>
      </button>

      <div
        className={`grid transition-all duration-300 ease-out ${
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="overflow-hidden">
          <div className="border-t border-zinc-200 p-4 space-y-4 bg-zinc-50/70">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-zinc-700">
                Estado variable <code className="font-mono">APISPERU_TOKEN</code>:{' '}
                <span
                  className={
                    apisperuTelemetry?.configured ? 'text-emerald-700' : 'text-red-600'
                  }
                >
                  {apisperuTelemetry?.configured ? 'Configurado en servidor' : 'No configurado'}
                </span>
              </div>
              <button
                type="button"
                disabled={loadingApisAdmin || !isOnline}
                onClick={() => void onReload()}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingApisAdmin ? 'animate-spin' : ''}`} />
                <span>Actualizar</span>
              </button>
            </div>

            {apisperuTelemetry && apisperuTelemetry.percentUsed >= 80 && (
              <div
                className={`rounded-xl border p-3 text-xs flex items-start gap-2.5 ${
                  apisperuTelemetry.percentUsed >= 100
                    ? 'border-rose-300 bg-rose-50 text-rose-950'
                    : 'border-amber-300 bg-amber-50 text-amber-950'
                }`}
              >
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-extrabold">
                    {apisperuTelemetry.percentUsed >= 100
                      ? 'Tope mensual global de APISPERU alcanzado (100%)'
                      : `Alerta: consumo mensual global al ${apisperuTelemetry.percentUsed}% (umbral 80%)`}
                  </div>
                  <p className="mt-0.5 opacity-90">
                    Las consultas con padrón y caché local siguen activas; aumenta el límite mensual si necesitas más margen este mes.
                  </p>
                </div>
              </div>
            )}

            {apisperuTelemetry && (
              <div className="rounded-xl border border-zinc-200 bg-white p-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span>
                    Consultas reales este mes: {apisperuTelemetry.monthUsed} de{' '}
                    {apisperuTelemetry.monthLimit}
                  </span>
                  <span className="font-mono">{apisperuTelemetry.percentUsed}%</span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-zinc-200 overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      apisperuTelemetry.percentUsed >= 90
                        ? 'bg-red-600'
                        : apisperuTelemetry.percentUsed >= 70
                        ? 'bg-amber-500'
                        : 'bg-emerald-600'
                    }`}
                    style={{width: `${Math.min(100, apisperuTelemetry.percentUsed)}%`}}
                  />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1 text-center text-xs">
                  <div className="rounded-lg bg-zinc-50 p-2">
                    <div className="font-mono font-extrabold text-zinc-950">
                      {apisperuTelemetry.todayUsed}
                    </div>
                    <div className="text-[11px] text-zinc-500">Hoy</div>
                  </div>
                  <div className="rounded-lg bg-zinc-50 p-2">
                    <div className="font-mono font-extrabold text-zinc-950">
                      {apisperuTelemetry.weekUsed}
                    </div>
                    <div className="text-[11px] text-zinc-500">Semana</div>
                  </div>
                  <div className="rounded-lg bg-zinc-50 p-2">
                    <div className="font-mono font-extrabold text-emerald-700">
                      {apisperuTelemetry.cacheHitsSaved}
                    </div>
                    <div className="text-[11px] text-zinc-500">Ahorradas caché</div>
                  </div>
                  <div className="rounded-lg bg-zinc-50 p-2">
                    <div className="font-mono font-extrabold text-zinc-950">
                      {apisperuTelemetry.cachedDniCount}
                    </div>
                    <div className="text-[11px] text-zinc-500">DNIs en caché</div>
                  </div>
                  <div className="rounded-lg bg-zinc-50 p-2">
                    <div className="font-mono font-extrabold text-zinc-950">
                      {apisperuTelemetry.cachedRucCount}
                    </div>
                    <div className="text-[11px] text-zinc-500">RUCs en caché</div>
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="rounded-xl border border-zinc-200 bg-white p-3.5 space-y-2.5 text-xs">
                <div className="font-extrabold text-zinc-950">Probar consulta RUC en vivo</div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={11}
                    value={testRucInput}
                    onChange={(e) => onChangeTestRucInput(e.target.value.replace(/\D/g, ''))}
                    placeholder="Ingresa RUC (11 dígitos)"
                    className="min-h-[40px] flex-1 rounded-lg border border-zinc-300 px-3 font-mono text-xs"
                  />
                  <button
                    type="button"
                    disabled={testingRuc || testRucInput.length !== 11 || !isOnline}
                    onClick={async () => {
                      onSetTestingRuc(true);
                      onSetTestRucMsg(null);
                      try {
                        const idToken = await auth.currentUser?.getIdToken().catch(() => '');
                        const headers: Record<string, string> = {};
                        if (idToken) headers.Authorization = `Bearer ${idToken}`;
                        const r = await fetch(apiUrl(`/api/apisperu/ruc/${testRucInput}`), {
                          headers,
                        });
                        const d = (await r.json()) as {
                          success?: boolean;
                          razonSocial?: string;
                          message?: string;
                        };
                        if (r.ok && d.success && d.razonSocial) {
                          onSetTestRucMsg({ok: true, text: `RUC OK: ${d.razonSocial}`});
                          await onReload();
                        } else {
                          onSetTestRucMsg({ok: false, text: d.message || 'No encontrado.'});
                        }
                      } catch {
                        onSetTestRucMsg({ok: false, text: 'Error consultando servidor.'});
                      } finally {
                        onSetTestingRuc(false);
                      }
                    }}
                    className="min-h-[40px] rounded-lg border border-zinc-300 bg-zinc-50 px-3 font-bold text-zinc-800 disabled:opacity-50"
                  >
                    {testingRuc ? '...' : 'Probar RUC'}
                  </button>
                </div>
                {testRucMsg && (
                  <p
                    className={`text-xs font-semibold ${
                      testRucMsg.ok ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {testRucMsg.text}
                  </p>
                )}

                <div className="border-t border-zinc-100 pt-2.5 space-y-2">
                  <div className="font-extrabold text-zinc-950">Probar consulta DNI en vivo</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={8}
                      value={testDniInput}
                      onChange={(e) => setTestDniInput(e.target.value.replace(/\D/g, ''))}
                      placeholder="Ingresa DNI (8 dígitos)"
                      className="min-h-[40px] flex-1 rounded-lg border border-zinc-300 px-3 font-mono text-xs"
                    />
                    <button
                      type="button"
                      disabled={testingDni || testDniInput.length !== 8 || !isOnline}
                      onClick={async () => {
                        setTestingDni(true);
                        setTestDniMsg(null);
                        try {
                          const idToken = await auth.currentUser?.getIdToken().catch(() => '');
                          const headers: Record<string, string> = {};
                          if (idToken) headers.Authorization = `Bearer ${idToken}`;
                          const r = await fetch(apiUrl(`/api/dni/${testDniInput}`), {
                            headers,
                          });
                          const d = (await r.json().catch(() => ({}))) as {
                            success?: boolean;
                            fullName?: string;
                            source?: string;
                            message?: string;
                            error?: string;
                          };
                          if (r.ok && d.success && d.fullName) {
                            setTestDniMsg({
                              ok: true,
                              text: `DNI OK (${d.source || 'apisperu'}): ${d.fullName}`,
                            });
                            await onReload();
                          } else {
                            setTestDniMsg({
                              ok: false,
                              text: d.message || d.error || `Error HTTP ${r.status}`,
                            });
                          }
                        } catch {
                          setTestDniMsg({ok: false, text: 'Error consultando servidor.'});
                        } finally {
                          setTestingDni(false);
                        }
                      }}
                      className="min-h-[40px] rounded-lg border border-zinc-300 bg-zinc-50 px-3 font-bold text-zinc-800 disabled:opacity-50"
                    >
                      {testingDni ? '...' : 'Probar DNI'}
                    </button>
                  </div>
                  {testDniMsg && (
                    <p
                      className={`text-xs font-semibold ${
                        testDniMsg.ok ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {testDniMsg.text}
                    </p>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-white p-3.5 space-y-2.5 text-xs">
                <div className="font-extrabold text-zinc-950">Tope Mensual Global</div>
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex-1 min-w-[140px] block">
                    <span className="text-[11px] font-bold text-zinc-600">Límite mensual</span>
                    <input
                      type="number"
                      min="100"
                      value={editMonthlyLimit}
                      onChange={(e) => onChangeEditMonthlyLimit(e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-zinc-300 px-3 font-mono font-bold"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={savingApisAdmin || !isOnline}
                    onClick={async () => {
                      onSetSavingApisAdmin(true);
                      try {
                        const res = await updateApisPeruAdminSettings({resetMonthCounter: true});
                        if (res.ok) {
                          onNotify?.('Contador mensual APISPERU reiniciado.', 'info');
                          await onReload();
                        } else {
                          onNotify?.(res.error || 'Error reiniciando contador.', 'err');
                        }
                      } finally {
                        onSetSavingApisAdmin(false);
                      }
                    }}
                    className="min-h-[40px] rounded-xl border border-amber-300 bg-amber-50 px-3 font-bold text-amber-950"
                  >
                    Resetear mes
                  </button>
                  <button
                    type="button"
                    disabled={savingApisAdmin || !isOnline}
                    onClick={async () => {
                      onSetSavingApisAdmin(true);
                      try {
                        const res = await updateApisPeruAdminSettings({
                          monthLimit: Math.max(100, Number(editMonthlyLimit) || 10000),
                        });
                        if (res.ok) {
                          onNotify?.('Tope mensual APISPERU guardado.', 'ok');
                          await onReload();
                        } else {
                          onNotify?.(res.error || 'Error guardando tope.', 'err');
                        }
                      } finally {
                        onSetSavingApisAdmin(false);
                      }
                    }}
                    className="min-h-[40px] rounded-xl bg-emerald-600 px-4 font-extrabold text-white"
                  >
                    Guardar tope
                  </button>
                </div>
              </div>
            </div>

            {apisperuTelemetry && apisperuTelemetry.recentRealLookups.length > 0 && (
              <div className="rounded-xl border border-zinc-200 bg-white p-3 space-y-2 text-xs">
                <div className="font-extrabold text-zinc-900">
                  Últimas Consultas Reales APISPERU ({apisperuTelemetry.recentRealLookups.length})
                </div>
                <div className="max-h-48 overflow-y-auto divide-y divide-zinc-100">
                  {apisperuTelemetry.recentRealLookups.slice(0, 20).map((q) => (
                    <div key={q.id} className="py-1.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-bold text-zinc-950">
                          {q.type} {q.value}
                        </span>{' '}
                        <span className="text-zinc-700">· {q.resultName}</span>
                      </div>
                      <span className="text-[11px] font-mono text-zinc-500">
                        {q.userEmail} · {new Date(q.at).toLocaleTimeString('es-PE')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
