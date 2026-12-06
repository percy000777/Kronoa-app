import React, {useEffect, useMemo, useState} from 'react';
import {AlertTriangle, Check, Copy, MessageCircle, Send} from 'lucide-react';
import type {BusUnit, DailyRecord, SheetConfig} from '../types';

interface WhatsAppTabProps {
  records: DailyRecord[];
  activeBus: BusUnit;
  sheetConfig: SheetConfig;
  todayStr: string;
  allowAllBusesToggle?: boolean;
  onUpdatePhones: (ownerPhone: string, adminPhone: string) => void;
}

function formatWaPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 9 && digits.startsWith('9')) {
    return `51${digits}`;
  }
  return digits;
}

export const WhatsAppTab: React.FC<WhatsAppTabProps> = ({
  records,
  activeBus,
  sheetConfig,
  todayStr,
  allowAllBusesToggle = true,
  onUpdatePhones,
}) => {
  const [ownerPhone, setOwnerPhone] = useState(sheetConfig.whatsappOwnerPhone);
  const [adminPhone, setAdminPhone] = useState(sheetConfig.whatsappAdminPhone);
  const [includeAllBuses, setIncludeAllBuses] = useState(false);
  const [copied, setCopied] = useState(false);

  const effectiveIncludeAllBuses = allowAllBusesToggle && includeAllBuses;

  const busRecordsToday = useMemo(() => {
    return records.filter((r) => {
      if (r.date !== todayStr) return false;
      if (effectiveIncludeAllBuses) return true;
      if (r.busId) return r.busId === activeBus.id;
      return r.plate.toUpperCase() === activeBus.plate.toUpperCase();
    });
  }, [records, todayStr, effectiveIncludeAllBuses, activeBus]);

  const criticalEvents = useMemo(() => {
    return busRecordsToday.filter(
      (r) => r.workerStatus === 'NO_PERTENECE' || r.workerStatus === 'CESADO'
    );
  }, [busRecordsToday]);

  const generatedReport = useMemo(() => {
    const morningByDni = new Map<string, DailyRecord>();
    for (const r of busRecordsToday) {
      if (r.mode === 'ingreso_manana') {
        morningByDni.set(r.dni, r);
      }
    }

    const laborando = [...morningByDni.values()].filter((r) => r.workerStatus === 'LABORANDO');
    const nuevos = [...morningByDni.values()].filter((r) => r.workerStatus === 'NUEVO');
    const cesados = busRecordsToday.filter((r) => r.workerStatus === 'CESADO');
    const noPertenecen = busRecordsToday.filter((r) => r.workerStatus === 'NO_PERTENECE');

    const lines: string[] = [
      `*REPORTE DIARIO KRONOS*${effectiveIncludeAllBuses ? ' (TODA LA FLOTA)' : ''}`,
      `Empresa: *${activeBus.clientCompany}*`,
      `Fecha: ${todayStr} | Turno: ${activeBus.shift}`,
      `Conductor: ${activeBus.driverName} | Placa: ${activeBus.plate}`,
      `Ruta: ${activeBus.route}`,
      `Total Embarcados (Garita): *${laborando.length + nuevos.length}*`,
      '',
      `*PERSONAL TRABAJANDO / LABORANDO (${laborando.length}):*`,
      ...(laborando.length > 0
        ? laborando.map((r, i) => `${i + 1}. ${r.fullName} (DNI ${r.dni}) - TRABAJANDO`)
        : ['- Ninguno registrado']),
      '',
      `*PERSONAL NUEVO (${nuevos.length}):*`,
      ...(nuevos.length > 0
        ? nuevos.map((r, i) => `${i + 1}. ${r.fullName} (DNI ${r.dni}) - NUEVO`)
        : ['- Ninguno registrado']),
    ];

    if (cesados.length > 0 || noPertenecen.length > 0) {
      lines.push('', `*ALERTAS DE SEGURIDAD:*`);
      for (const c of cesados) {
        lines.push(`- CESADO DETECTADO: ${c.fullName} (DNI ${c.dni}) ${c.time}`);
      }
      for (const n of noPertenecen) {
        lines.push(`- NO PERTENECE A KRONOS: DNI ${n.dni} (${n.time})`);
      }
    }

    return lines.join('\n');
  }, [busRecordsToday, activeBus, todayStr, effectiveIncludeAllBuses]);

  const [messageText, setMessageText] = useState(generatedReport);

  useEffect(() => {
    setMessageText(generatedReport);
  }, [generatedReport]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(messageText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore
    }
  };

  const encodedMsg = encodeURIComponent(messageText);
  const ownerWa = formatWaPhone(ownerPhone);
  const adminWa = formatWaPhone(adminPhone);

  const criticalMsg = useMemo(() => {
    const lines = [
      `*ALERTA CRÍTICA KRONOS (${todayStr})*`,
      `Empresa: ${activeBus.clientCompany} · Bus: ${activeBus.plate} · Conductor: ${activeBus.driverName}`,
      `Ruta: ${activeBus.route}`,
      '',
      ...(criticalEvents.length > 0
        ? criticalEvents.map(
            (ev) =>
              `- *${ev.workerStatus.replace('_', ' ')}*: ${ev.fullName} (DNI ${ev.dni}) a las ${ev.time}${ev.supervisorNote ? ` — ${ev.supervisorNote}` : ''}`
          )
        : ['- Notificación urgente de incidente en ruta / garita.']),
    ];
    return encodeURIComponent(lines.join('\n'));
  }, [criticalEvents, activeBus, todayStr]);

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 min-w-0">
      <div className="lg:col-span-5 space-y-4 min-w-0">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 overflow-hidden min-w-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <MessageCircle className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900">Envío de Reporte por WhatsApp</h2>
              <p className="text-xs sm:text-sm text-slate-600 truncate">
                Bus activo: <strong>{activeBus.plate}</strong> ({activeBus.clientCompany})
              </p>
            </div>
          </div>

          {allowAllBusesToggle && (
            <label className="min-h-[44px] flex items-center gap-2.5 text-sm font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={includeAllBuses}
                onChange={(e) => setIncludeAllBuses(e.target.checked)}
                className="h-5 w-5 rounded border-slate-300 text-blue-700"
              />
              <span>Incluir registros de todos los buses de KRONOS</span>
            </label>
          )}

          <div className="space-y-3">
            <label className="block">
              <span className="text-xs sm:text-sm font-semibold text-slate-700">
                WhatsApp de la Dueña (Perú 9 dígitos o con +51)
              </span>
              <input
                type="tel"
                value={ownerPhone}
                onChange={(e) => {
                  setOwnerPhone(e.target.value);
                  onUpdatePhones(e.target.value, adminPhone);
                }}
                placeholder="Ej. 987654321"
                className="mt-1 min-h-[48px] w-full rounded-xl border border-slate-300 px-3 py-2.5 font-mono text-sm focus:border-emerald-600 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs sm:text-sm font-semibold text-slate-700">
                WhatsApp Encargado / Administrador (Opcional)
              </span>
              <input
                type="tel"
                value={adminPhone}
                onChange={(e) => {
                  setAdminPhone(e.target.value);
                  onUpdatePhones(ownerPhone, e.target.value);
                }}
                placeholder="Ej. 912345678"
                className="mt-1 min-h-[48px] w-full rounded-xl border border-slate-300 px-3 py-2.5 font-mono text-sm focus:border-emerald-600 focus:outline-none"
              />
            </label>
          </div>

          <div className="space-y-2 pt-2">
            <a
              href={ownerWa ? `https://wa.me/${ownerWa}?text=${encodedMsg}` : `https://wa.me/?text=${encodedMsg}`}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[48px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 transition-colors"
            >
              <Send className="h-4 w-4" />
              <span>{ownerWa ? 'Enviar Reporte a WhatsApp Dueña' : 'Enviar Reporte a WhatsApp'}</span>
            </a>

            {adminWa && (
              <a
                href={`https://wa.me/${adminWa}?text=${encodedMsg}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[48px] w-full inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-600 bg-emerald-50 px-4 py-2.5 text-sm font-bold text-emerald-800 hover:bg-emerald-100 transition-colors"
              >
                <Send className="h-4 w-4" />
                <span>Enviar Reporte a Administrador</span>
              </a>
            )}

            <button
              type="button"
              onClick={handleCopy}
              className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-50 transition-colors"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
              <span>{copied ? 'Reporte Copiado' : 'Copiar Texto del Reporte'}</span>
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-5 w-5 shrink-0 text-red-600 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-red-950">
                Alerta Crítica Inmediata ({criticalEvents.length} hoy)
              </h3>
              <p className="text-xs sm:text-sm text-red-800">
                Envía solo eventos críticos (no autorizados o cesados) a la Dueña o Administradores.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href={ownerWa ? `https://wa.me/${ownerWa}?text=${criticalMsg}` : `https://wa.me/?text=${criticalMsg}`}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-3.5 py-2 text-xs sm:text-sm font-bold text-white hover:bg-red-700 transition-colors"
            >
              <AlertTriangle className="h-4 w-4" />
              <span>Alertar a Dueña</span>
            </a>
            {adminWa && (
              <a
                href={`https://wa.me/${adminWa}?text=${criticalMsg}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-2 rounded-xl border border-red-600 bg-white px-3.5 py-2 text-xs sm:text-sm font-bold text-red-700 hover:bg-red-100 transition-colors"
              >
                <AlertTriangle className="h-4 w-4" />
                <span>Alertar a Admin</span>
              </a>
            )}
          </div>
        </div>
      </div>

      <div className="lg:col-span-7 min-w-0">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3 overflow-hidden min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">Vista Previa Editable del Mensaje</h3>
            <button
              type="button"
              onClick={() => setMessageText(generatedReport)}
              className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs sm:text-sm font-bold text-blue-700 hover:bg-blue-50"
            >
              Restaurar automático
            </button>
          </div>
          <textarea
            rows={18}
            value={messageText}
            onChange={(e) => setMessageText(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3.5 font-mono text-xs sm:text-sm leading-relaxed text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
          />
        </div>
      </div>
    </div>
  );
};
