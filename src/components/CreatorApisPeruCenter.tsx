import React from 'react';
import {ChevronDown, ChevronUp, Cpu, KeyRound, RefreshCw, Wifi} from 'lucide-react';
import {postApisPeruAdminAction, triggerForceDeviceResync} from '../services/dniResolver';
import {auth} from '../services/googleAuth';
import type {ApisPeruAdminTelemetry, DeviceSyncSummary} from '../types';
import {apiUrl} from '../utils/appUrls';

interface CreatorApisPeruCenterProps {
  open: boolean;
  onToggle: () => void;
  apisperuTelemetry: ApisPeruAdminTelemetry | null;
  onSetTelemetry: (t: ApisPeruAdminTelemetry) => void;
  devicesSync: DeviceSyncSummary[];
  loadingApisAdmin: boolean;
  isOnline: boolean;
  newApisToken: string;
  onChangeNewApisToken: (val: string) => void;
  editMonthlyLimit: string;
  onChangeEditMonthlyLimit: (val: string) => void;
  editTrialUserLimit: string;
  onChangeEditTrialUserLimit: (val: string) => void;
  editPaidUserLimit: string;
  onChangeEditPaidUserLimit: (val: string) => void;
  editPerMinLimit: string;
  onChangeEditPerMinLimit: (val: string) => void;
  savingApisAdmin: boolean;
  onSetSavingApisAdmin: (val: boolean) => void;
  testRucInput: string;
  onChangeTestRucInput: (val: string) => void;
  testingRuc: boolean;
  onSetTestingRuc: (val: boolean) => void;
  testRucMsg: {ok: boolean; text: string} | null;
  onSetTestRucMsg: (val: {ok: boolean; text: string} | null) => void;
  forcingSyncId: string | null;
  onSetForcingSyncId: (val: string | null) => void;
  onReload: () => Promise<void>;
  onNotify?: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}

export const CreatorApisPeruCenter: React.FC<CreatorApisPeruCenterProps> = ({
  open,
  onToggle,
  apisperuTelemetry,
  onSetTelemetry,
  devicesSync,
  loadingApisAdmin,
  isOnline,
  newApisToken,
  onChangeNewApisToken,
  editMonthlyLimit,
  onChangeEditMonthlyLimit,
  editTrialUserLimit,
  onChangeEditTrialUserLimit,
  editPaidUserLimit,
  onChangeEditPaidUserLimit,
  editPerMinLimit,
  onChangeEditPerMinLimit,
  savingApisAdmin,
  onSetSavingApisAdmin,
  testRucInput,
  onChangeTestRucInput,
  testingRuc,
  onSetTestingRuc,
  testRucMsg,
  onSetTestRucMsg,
  forcingSyncId,
  onSetForcingSyncId,
  onReload,
  onNotify,
}) => {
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
              APISPERU, Caché Global y Dispositivos Offline
            </span>
            <span className="block text-xs text-zinc-500">
              {apisperuTelemetry
                ? `Créditos: ${apisperuTelemetry.monthUsed} de ${apisperuTelemetry.monthLimit} (${apisperuTelemetry.percentUsed}%) · Ahorro caché: ${apisperuTelemetry.cacheHitsSaved}`
                : 'Token servidor, cuotas de consulta y monitoreo de sincronización'}
            </span>
          </span>
        </span>
        <span className="inline-flex items-center gap-2 shrink-0">
          {apisperuTelemetry && (
            <span
              className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums ${
                apisperuTelemetry.percentUsed >= 90
                  ? 'bg-red-100 text-red-800'
                  : apisperuTelemetry.percentUsed >= 70
                  ? 'bg-amber-200 text-amber-950'
                  : 'bg-emerald-100 text-emerald-900'
              }`}
            >
              {apisperuTelemetry.monthUsed}/{apisperuTelemetry.monthLimit}
            </span>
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
                Token actual:{' '}
                <span className="font-mono text-zinc-950">
                  {apisperuTelemetry?.tokenMask || 'Sin configurar'}
                </span>{' '}
                ({apisperuTelemetry?.tokenSource || 'none'})
              </div>
              <button
                type="button"
                disabled={loadingApisAdmin || !isOnline}
                onClick={() => void onReload()}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingApisAdmin ? 'animate-spin' : ''}`} />
                <span>Actualizar telemetría</span>
              </button>
            </div>

            {apisperuTelemetry && (
              <div className="rounded-xl border border-zinc-200 bg-white p-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span>
                    Créditos usados este mes: {apisperuTelemetry.monthUsed} de{' '}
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
                <div className="font-extrabold text-zinc-950 inline-flex items-center gap-1.5">
                  <KeyRound className="h-4 w-4 text-emerald-700" />
                  <span>Token APISPERU Único del Servidor</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="password"
                    value={newApisToken}
                    onChange={(e) => onChangeNewApisToken(e.target.value)}
                    placeholder="Pega nuevo token APISPERU..."
                    className="min-h-[42px] flex-1 rounded-xl border border-zinc-300 px-3 font-mono text-xs"
                  />
                  <button
                    type="button"
                    disabled={savingApisAdmin || !newApisToken.trim() || !isOnline}
                    onClick={async () => {
                      onSetSavingApisAdmin(true);
                      try {
                        const res = await postApisPeruAdminAction({
                          action: 'update_token',
                          token: newApisToken.trim(),
                        });
                        if (res.ok && res.telemetry) {
                          onSetTelemetry(res.telemetry);
                          onChangeNewApisToken('');
                          onNotify?.('Token APISPERU guardado en servidor.', 'ok');
                        } else {
                          onNotify?.(res.error || 'No se pudo guardar token.', 'err');
                        }
                      } finally {
                        onSetSavingApisAdmin(false);
                      }
                    }}
                    className="min-h-[42px] rounded-xl bg-zinc-900 px-3.5 font-bold text-white disabled:opacity-50"
                  >
                    Guardar token
                  </button>
                  {apisperuTelemetry?.hasCustomToken && (
                    <button
                      type="button"
                      disabled={savingApisAdmin || !isOnline}
                      onClick={async () => {
                        onSetSavingApisAdmin(true);
                        try {
                          const res = await postApisPeruAdminAction({action: 'clear_token'});
                          if (res.ok && res.telemetry) {
                            onSetTelemetry(res.telemetry);
                            onNotify?.('Token personalizado removido.', 'info');
                          }
                        } finally {
                          onSetSavingApisAdmin(false);
                        }
                      }}
                      className="min-h-[42px] rounded-xl border border-red-200 bg-red-50 px-3 font-bold text-red-700"
                    >
                      Quitar
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-100">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={11}
                    value={testRucInput}
                    onChange={(e) => onChangeTestRucInput(e.target.value.replace(/\D/g, ''))}
                    placeholder="Probar RUC 11 dígitos"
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
                        const r = await fetch(apiUrl(`/api/ruc/${testRucInput}?refresh=1`), {
                          headers,
                        });
                        const d = (await r.json()) as {
                          found?: boolean;
                          error?: string;
                          record?: {razonSocial?: string};
                        };
                        if (r.ok && d.found && d.record?.razonSocial) {
                          onSetTestRucMsg({ok: true, text: `RUC OK: ${d.record.razonSocial}`});
                        } else {
                          onSetTestRucMsg({ok: false, text: d.error || 'No encontrado.'});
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
              </div>

              <div className="rounded-xl border border-zinc-200 bg-white p-3.5 space-y-2.5 text-xs">
                <div className="font-extrabold text-zinc-950">Cuotas y Protección Anti-Abuso</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <label className="block">
                    <span className="text-[11px] font-bold text-zinc-600">Tope Mes</span>
                    <input
                      type="number"
                      min="1"
                      value={editMonthlyLimit}
                      onChange={(e) => onChangeEditMonthlyLimit(e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-zinc-300 px-2 font-mono font-bold"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-bold text-zinc-600">Prueba/Usr</span>
                    <input
                      type="number"
                      min="1"
                      value={editTrialUserLimit}
                      onChange={(e) => onChangeEditTrialUserLimit(e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-zinc-300 px-2 font-mono font-bold"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-bold text-zinc-600">Pago/Usr</span>
                    <input
                      type="number"
                      min="1"
                      value={editPaidUserLimit}
                      onChange={(e) => onChangeEditPaidUserLimit(e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-zinc-300 px-2 font-mono font-bold"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-bold text-zinc-600">Por Minuto</span>
                    <input
                      type="number"
                      min="1"
                      value={editPerMinLimit}
                      onChange={(e) => onChangeEditPerMinLimit(e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-zinc-300 px-2 font-mono font-bold"
                    />
                  </label>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={savingApisAdmin || !isOnline}
                    onClick={async () => {
                      onSetSavingApisAdmin(true);
                      try {
                        const res = await postApisPeruAdminAction({action: 'reset_counter'});
                        if (res.ok && res.telemetry) {
                          onSetTelemetry(res.telemetry);
                          onNotify?.('Contador mensual APISPERU reiniciado.', 'info');
                        }
                      } finally {
                        onSetSavingApisAdmin(false);
                      }
                    }}
                    className="min-h-[40px] rounded-xl border border-amber-300 bg-amber-50 px-3 font-bold text-amber-950"
                  >
                    Resetear contador
                  </button>
                  <button
                    type="button"
                    disabled={savingApisAdmin || !isOnline}
                    onClick={async () => {
                      onSetSavingApisAdmin(true);
                      try {
                        const res = await postApisPeruAdminAction({
                          action: 'update_limits',
                          monthlyLimit: Math.max(1, Number(editMonthlyLimit) || 1000),
                          trialUserLimit: Math.max(1, Number(editTrialUserLimit) || 50),
                          paidUserLimit: Math.max(1, Number(editPaidUserLimit) || 500),
                          perMinuteUserLimit: Math.max(1, Number(editPerMinLimit) || 15),
                        });
                        if (res.ok && res.telemetry) {
                          onSetTelemetry(res.telemetry);
                          onNotify?.('Límites APISPERU actualizados.', 'ok');
                        }
                      } finally {
                        onSetSavingApisAdmin(false);
                      }
                    }}
                    className="min-h-[40px] rounded-xl bg-emerald-600 px-4 font-extrabold text-white"
                  >
                    Guardar límites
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

            <div className="rounded-xl border border-zinc-200 bg-white p-3.5 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-extrabold text-zinc-950 inline-flex items-center gap-1.5">
                  <Wifi className="h-4 w-4 text-emerald-700" />
                  <span>Dispositivos Conectados y Cola Offline ({devicesSync.length})</span>
                </span>
                <button
                  type="button"
                  disabled={forcingSyncId !== null || !isOnline}
                  onClick={async () => {
                    onSetForcingSyncId('ALL');
                    try {
                      const ok = await triggerForceDeviceResync();
                      onNotify?.(
                        ok
                          ? 'Resincronización general solicitada a todos los dispositivos.'
                          : 'No se pudo solicitar resincronización.',
                        ok ? 'ok' : 'err'
                      );
                      await onReload();
                    } finally {
                      onSetForcingSyncId(null);
                    }
                  }}
                  className="min-h-[40px] rounded-xl bg-zinc-900 px-3.5 text-xs font-bold text-white disabled:opacity-50"
                >
                  {forcingSyncId === 'ALL' ? 'Enviando...' : 'Forzar resincronización'}
                </button>
              </div>

              {devicesSync.length === 0 ? (
                <p className="text-zinc-500">No hay dispositivos reportados recientemente.</p>
              ) : (
                <div className="divide-y divide-zinc-100">
                  {devicesSync.map((dev) => (
                    <div
                      key={dev.deviceId}
                      className="py-2 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <div className="font-bold text-zinc-950">
                          {dev.displayName || dev.userEmail} {dev.plate ? `(${dev.plate})` : ''}
                        </div>
                        <div className="text-[11px] text-zinc-500 font-mono">
                          {dev.deviceId} · {dev.role} · {dev.isOnline ? 'En línea' : 'Sin conexión'} ·
                          Pend: {dev.pendingSyncCount} sync / {dev.pendingLookupCount} datos
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={forcingSyncId !== null || !isOnline}
                        onClick={async () => {
                          onSetForcingSyncId(dev.deviceId);
                          try {
                            const ok = await triggerForceDeviceResync(dev.deviceId);
                            onNotify?.(
                              ok
                                ? `Resincronización enviada a ${dev.displayName || dev.userEmail}.`
                                : 'Error enviando solicitud.',
                              ok ? 'ok' : 'err'
                            );
                          } finally {
                            onSetForcingSyncId(null);
                          }
                        }}
                        className="min-h-[38px] rounded-xl border border-zinc-300 bg-zinc-50 px-3 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                      >
                        {forcingSyncId === dev.deviceId ? '...' : 'Forzar sync'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
