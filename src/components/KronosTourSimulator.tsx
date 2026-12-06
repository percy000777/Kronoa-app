import React, {useEffect, useState} from 'react';
import {
  Building2,
  Bus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cloud,
  FileText,
  KeyRound,
  Pause,
  Play,
  QrCode,
  RotateCcw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';

import {X} from 'lucide-react';

interface KronosTourSimulatorProps {
  isCreator: boolean;
  adminEmail: string;
  onboardingMode?: boolean;
  userRoleKind?: 'chofer' | 'empresa' | 'creator';
  onFinishTour?: () => void;
}

interface StageDef {
  id: number;
  tag: string;
  title: string;
  actor: string;
  summary: string;
  bullets: string[];
  sheetHighlight?: string;
}

const ONBOARDING_STEPS_DRIVER = [
  {
    id: 1,
    title: 'Escanea DNI al subir o bajar',
    summary:
      'Apunta la cámara al código de barras del DNI o escribe los 8 dígitos. También funciona sin señal de internet.',
    tip: 'El botón grande verde o rojo marca si el pasajero sube o baja.',
  },
  {
    id: 2,
    title: 'Revisa el Control del día',
    summary:
      'Mira cuántas personas subieron, bajaron o tienen alguna observación en tu viaje actual.',
    tip: 'Todo se guarda en tu celular y se envía a la nube cuando vuelve la señal.',
  },
  {
    id: 3,
    title: 'Firma y envía la Hoja de Garita',
    summary:
      'Al llegar a garita, firma con tu dedo, genera el PDF o Excel y envíalo por WhatsApp en un toque.',
    tip: 'Tus hojas quedan guardadas 6 meses como respaldo.',
  },
];

const ONBOARDING_STEPS_EMPRESA = [
  {
    id: 1,
    title: 'Registra tus buses y claves de chofer',
    summary:
      'En Ajustes → Flota crea cada bus y genera una clave DR para que cada chofer entre directo a su unidad.',
    tip: 'Cada chofer solo ve su bus y no puede ver otros buses ni datos de pago.',
  },
  {
    id: 2,
    title: 'Mira tu flota en Resumen y Control',
    summary:
      'Resumen muestra el estado en vivo de toda tu flota, y en Control revisas los pasajeros escaneados y alertas al instante.',
    tip: 'Filtra por fecha, viaje o placa cuando quieras.',
  },
  {
    id: 3,
    title: 'Descarga PDF, Excel y reportes',
    summary:
      'Desde Garita obtienes las hojas firmadas, el Excel formal de la jornada y el envío directo por WhatsApp.',
    tip: 'Tu plan y reportes de pago Yape/Transferencia están siempre en Ajustes → Planes.',
  },
];

const STAGES: StageDef[] = [
  {
    id: 1,
    tag: 'Etapa 1 · Activación',
    title: 'Creador registra a la Empresa y genera Clave Maestra',
    actor: 'Edición Creador',
    summary:
      'Cuando un cliente ingresa con su cuenta o activas una empresa, puedes darle 7 días de prueba o renovar por Yape/Transferencia desde la pestaña Cobranza.',
    bullets: [
      'Creas la empresa en "Cobranza" con 1 clic.',
      'Envías por WhatsApp su enlace exclusivo (?modo=empresa) + código KRXXXXXX.',
      'El cliente nunca ve a otras empresas ni tus configuraciones internas.',
    ],
  },
  {
    id: 2,
    title: 'Dueño supervisa su Flota en Resumen y Control',
    tag: 'Etapa 2 · Activación y Nube',
    actor: 'Edición Empresa',
    summary:
      'El Dueño entra con Google o correo y confirma su código KRXXXXXX. Ve su resumen de flota en vivo con aislamiento total y respaldos en la nube.',
    bullets: [
      'Para el Dueño: Resumen en vivo de buses, conductores, alertas de garita y reportes PDF/Excel.',
      'Para el Creador: panel central en Cobranza con vencimientos hora Lima y revisión de pagos.',
      'Cada empresa está aislada y nunca ve información ni clientes de otras empresas.',
    ],
    sheetHighlight: 'Control_En_Vivo',
  },
  {
    id: 3,
    tag: 'Etapa 3 · Flota y Conductores',
    title: 'Dueño genera claves únicas DRXXXXXX por cada Bus',
    actor: 'Edición Empresa',
    summary:
      'Desde Ajustes → Flota, el dueño crea sus buses, registra sus conductores y genera una clave DRXXXXXX por cada unidad.',
    bullets: [
      'Cada clave DRXXXXXX queda amarrada estrictamente a 1 solo bus.',
      'El conductor NO puede agregar buses nuevos ni ver unidades de otros compañeros.',
      'El dueño puede revocar o suspender a un conductor o quitar buses en cualquier momento.',
    ],
  },
  {
    id: 4,
    tag: 'Etapa 4 · Operación en Vivo',
    title: 'Conductor escanea en campo → Dueño descarga PDF, Excel o WhatsApp',
    actor: 'Edición Conductor',
    summary:
      'El conductor abre su app (Escanear, Control y Garita). Cada DNI escaneado viaja en tiempo real al tablero del Dueño y se respalda en la nube.',
    bullets: [
      'Validación instantánea RENIEC con caché cero-tokens repetidos y dictado por voz solo para DNI.',
      'El Dueño recibe listas por WhatsApp, PDF firmado y Excel descargable en 1 clic.',
      'Funciona incluso sin internet y sincroniza al recuperar señal.',
    ],
    sheetHighlight: 'Control_Diario',
  },
  {
    id: 5,
    tag: 'Etapa 5 · Garita y Cobranza Lima',
    title: 'Garita PDF / Excel y renovación manual por Yape o Transferencia',
    actor: 'Cierre + Cobranza',
    summary:
      'Conductor y Garita firman el manifiesto digital del día en PDF, Excel o WhatsApp. Los cortes vencen a las 23:59 hora Lima con 3 días de gracia.',
    bullets: [
      'Hoja de Garita imprimible en PDF y Excel (.xlsx) con firma digital y envío a WhatsApp.',
      'Si vence la gracia, solo se pausan PDF/Excel mientras el escaneo en ruta sigue operativo.',
      'El Creador aprueba pagos Yape/Plin/Transferencia y puede suspender o reactivar en 1 clic.',
    ],
    sheetHighlight: 'Garita_PDF_Excel',
  },
];

export const KronosTourSimulator: React.FC<KronosTourSimulatorProps> = ({
  isCreator,
  adminEmail,
  onboardingMode = false,
  userRoleKind = 'chofer',
  onFinishTour,
}) => {
  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [sheetPreviewTab, setSheetPreviewTab] = useState<'resumen' | 'control' | 'garita'>('resumen');

  useEffect(() => {
    if (!playing || onboardingMode) return;
    const timer = setInterval(() => {
      setStepIndex((prev) => {
        if (prev >= STAGES.length - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 4800);
    return () => clearInterval(timer);
  }, [playing, onboardingMode]);

  useEffect(() => {
    if (stepIndex === 1) setSheetPreviewTab('resumen');
    if (stepIndex === 3) setSheetPreviewTab('control');
    if (stepIndex === 4) setSheetPreviewTab('garita');
  }, [stepIndex]);

  if (onboardingMode) {
    const steps =
      userRoleKind === 'empresa' ? ONBOARDING_STEPS_EMPRESA : ONBOARDING_STEPS_DRIVER;
    const currentOnboarding = steps[Math.min(stepIndex, steps.length - 1)];
    const isLast = stepIndex >= steps.length - 1;

    return (
      <div className="w-full max-w-md rounded-3xl border border-zinc-800 bg-zinc-950 p-5 sm:p-6 text-white shadow-2xl space-y-5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-extrabold text-amber-400">
            Guía rápida · Paso {currentOnboarding.id} de {steps.length}
          </span>
          <button
            type="button"
            onClick={onFinishTour}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 text-sm font-bold text-zinc-200 hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
            <span>Saltar tour</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {steps.map((s, idx) => (
            <div
              key={s.id}
              className={`h-2 rounded-full transition-colors ${
                idx <= stepIndex ? 'bg-emerald-400' : 'bg-zinc-800'
              }`}
            />
          ))}
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 sm:p-5 space-y-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-400 text-zinc-950">
            {stepIndex === 0 ? (
              userRoleKind === 'empresa' ? (
                <Building2 className="h-6 w-6" />
              ) : (
                <QrCode className="h-6 w-6" />
              )
            ) : stepIndex === 1 ? (
              <Bus className="h-6 w-6" />
            ) : (
              <FileText className="h-6 w-6" />
            )}
          </div>
          <h3 className="text-lg font-extrabold text-white leading-snug">
            {currentOnboarding.title}
          </h3>
          <p className="text-sm leading-relaxed text-zinc-200">
            {currentOnboarding.summary}
          </p>
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2.5 text-sm text-emerald-100">
            {currentOnboarding.tip}
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {stepIndex > 0 && (
            <button
              type="button"
              onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
              className="min-h-[48px] inline-flex items-center justify-center gap-1 rounded-2xl border border-zinc-700 bg-zinc-900 px-4 text-sm font-bold text-white hover:bg-zinc-800"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Atrás</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (isLast) {
                onFinishTour?.();
              } else {
                setStepIndex((i) => Math.min(steps.length - 1, i + 1));
              }
            }}
            className="min-h-[50px] flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-5 text-base font-extrabold text-zinc-950 hover:bg-emerald-400"
          >
            <span>{isLast ? 'Empezar a usar KRONOS' : 'Siguiente'}</span>
            {!isLast && <ChevronRight className="h-5 w-5" />}
          </button>
        </div>
      </div>
    );
  }

  const current = STAGES[stepIndex];
  const progressPct = Math.round(((stepIndex + 1) / STAGES.length) * 100);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 shadow-xs overflow-hidden min-w-0">
      {/* Encabezado y controles tipo reproductor */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-emerald-400">
            <Play className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
              Simulación Interactiva: Flujo Completo KRONOS (Creador · Empresa · Conductor)
            </h2>
            <p className="text-xs text-slate-500">
              Reproduce paso a paso cómo opera el Dueño desde la app y cómo supervisas en tiempo real.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (!playing && stepIndex === STAGES.length - 1) {
                setStepIndex(0);
              }
              setPlaying((p) => !p);
            }}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-emerald-700 transition-colors"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{playing ? 'Pausar Demo' : stepIndex === STAGES.length - 1 ? 'Repetir Demo' : 'Reproducir Demo'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setStepIndex(0);
            }}
            className="min-h-[38px] inline-flex items-center justify-center rounded-xl border border-slate-300 bg-slate-50 px-2.5 text-slate-700 hover:bg-slate-100"
            title="Reiniciar al paso 1"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Línea de tiempo / selector de etapas */}
      <div className="space-y-2">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-emerald-500 transition-all duration-500"
            style={{width: `${progressPct}%`}}
          />
        </div>

        <div className="grid grid-cols-5 gap-1.5">
          {STAGES.map((st, idx) => {
            const active = idx === stepIndex;
            const done = idx < stepIndex;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setStepIndex(idx);
                }}
                className={`rounded-xl border px-2 py-2 text-left transition-all min-w-0 ${
                  active
                    ? 'border-zinc-900 bg-zinc-900 text-white shadow-xs'
                    : done
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <div className="text-[10px] font-extrabold uppercase tracking-wide truncate">
                  Paso {st.id}
                </div>
                <div className="hidden sm:block text-[11px] font-semibold truncate opacity-90">
                  {st.actor}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Escenario visual animado de la etapa activa */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-stretch">
        {/* Columna izquierda: Explicación clara */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col justify-between space-y-4">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-900 uppercase">
                {current.tag}
              </span>
              <span className="text-[11px] font-bold text-slate-500">{current.actor}</span>
            </div>

            <h3 className="text-base font-extrabold text-slate-950 leading-snug">
              {current.title}
            </h3>

            <p className="text-xs leading-relaxed text-slate-700">{current.summary}</p>

            <ul className="space-y-1.5 pt-1">
              {current.bullets.map((b) => (
                <li key={b} className="flex items-start gap-2 text-xs text-slate-700">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex items-center justify-between border-t border-slate-200 pt-3">
            <button
              type="button"
              disabled={stepIndex === 0}
              onClick={() => {
                setPlaying(false);
                setStepIndex((i) => Math.max(0, i - 1));
              }}
              className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Anterior</span>
            </button>
            <span className="font-mono text-[11px] font-bold text-slate-500">
              {stepIndex + 1} / {STAGES.length}
            </span>
            <button
              type="button"
              disabled={stepIndex === STAGES.length - 1}
              onClick={() => {
                setPlaying(false);
                setStepIndex((i) => Math.min(STAGES.length - 1, i + 1));
              }}
              className="min-h-[36px] inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-3 text-xs font-bold text-white hover:bg-zinc-800 disabled:opacity-40"
            >
              <span>Siguiente</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Columna derecha: Pantalla simulada + Vista en tiempo real en la nube */}
        <div className="lg:col-span-7 rounded-2xl border border-zinc-800 bg-gradient-to-br from-[#0f141d] via-[#151c28] to-[#0b0e14] p-4 text-white flex flex-col justify-between space-y-3">
          {stepIndex === 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs border-b border-zinc-800 pb-2">
                <span className="font-bold text-emerald-400 flex items-center gap-1.5">
                  <Building2 className="h-4 w-4" />
                  <span>Vista Creador · Nueva Empresa Compradora</span>
                </span>
                <span className="font-mono text-[11px] text-zinc-400">?modo=empresa</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-zinc-700 bg-zinc-900/90 p-3 space-y-1">
                  <div className="text-[10px] text-zinc-400 uppercase font-bold">Empresa Cliente</div>
                  <div className="font-bold text-white">Transportes Horizonte S.A.C.</div>
                  <div className="text-[11px] text-zinc-400">Dueño: Carlos Mendoza · carlos@gmail.com</div>
                </div>
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 space-y-1">
                  <div className="text-[10px] text-emerald-300 uppercase font-bold">Código Generado</div>
                  <div className="font-mono text-lg font-extrabold tracking-widest text-emerald-400">
                    KR9M4P2X
                  </div>
                  <div className="text-[11px] text-emerald-200">Acceso autorizado: 7 días</div>
                </div>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-zinc-300">
                  Envías por WhatsApp o SMS su enlace + código <strong className="font-mono text-white">KR9M4P2X</strong>.
                </span>
                <span className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-extrabold text-zinc-950">
                  Listo para Activar
                </span>
              </div>
            </div>
          )}

          {(stepIndex === 1 || stepIndex === 3 || stepIndex === 4) && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-2 text-xs">
                <div className="flex items-center gap-2 font-bold text-emerald-400">
                  <FileText className="h-4 w-4" />
                  <span>Simulación Tablero en Vivo · Bus ABC-123</span>
                </div>
                <div className="flex items-center gap-1.5 text-[10px] text-zinc-300">
                  <Cloud className="h-3 w-3 text-sky-400" />
                  <span>
                    {isCreator
                      ? `Respaldo Nube Creador (${adminEmail})`
                      : 'Nube KRONOS · PDF / Excel / WA'}
                  </span>
                </div>
              </div>

              {/* Pestañas interactivas simulando el tablero en vivo */}
              <div className="flex flex-wrap gap-1.5">
                {[
                  {id: 'resumen', label: '1. Control_En_Vivo'},
                  {id: 'control', label: '2. Control_Diario'},
                  {id: 'garita', label: '3. Garita_PDF_Excel'},
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSheetPreviewTab(t.id as 'resumen' | 'control' | 'garita')}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                      sheetPreviewTab === t.id
                        ? 'bg-emerald-500 text-zinc-950'
                        : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {sheetPreviewTab === 'resumen' && (
                <div className="rounded-xl border border-zinc-700 bg-white p-3 text-slate-900 space-y-2.5">
                  <div className="rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-extrabold text-white flex justify-between">
                    <span>KRONOS — TABLERO EN VIVO (HORIZONTE S.A.C.)</span>
                    <span className="text-emerald-400">Fórmulas Automáticas</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                      <div className="text-[10px] text-slate-500 font-bold">HOY</div>
                      <div className="font-mono text-lg font-extrabold text-slate-950">38</div>
                    </div>
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2">
                      <div className="text-[10px] text-emerald-800 font-bold">TRABAJANDO</div>
                      <div className="font-mono text-lg font-extrabold text-emerald-700">34</div>
                    </div>
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-2">
                      <div className="text-[10px] text-amber-800 font-bold">NUEVOS</div>
                      <div className="font-mono text-lg font-extrabold text-amber-700">3</div>
                    </div>
                    <div className="rounded-lg border border-red-200 bg-red-50 p-2">
                      <div className="text-[10px] text-red-800 font-bold">ALERTAS</div>
                      <div className="font-mono text-lg font-extrabold text-red-700">1</div>
                    </div>
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Solo muestra indicadores clave del negocio. Las columnas internas técnicas quedan ocultas automáticamente.
                  </p>
                </div>
              )}

              {sheetPreviewTab === 'control' && (
                <div className="rounded-xl border border-zinc-700 bg-white p-3 text-slate-900 overflow-x-auto">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-900 text-white">
                      <tr>
                        <th className="px-2 py-1">Hora</th>
                        <th className="px-2 py-1">DNI</th>
                        <th className="px-2 py-1">Nombres</th>
                        <th className="px-2 py-1">Estado</th>
                        <th className="px-2 py-1">Placa</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      <tr>
                        <td className="px-2 py-1 font-mono">05:42</td>
                        <td className="px-2 py-1 font-mono">45821904</td>
                        <td className="px-2 py-1 font-semibold">QUISPE MAMANI LUIS</td>
                        <td className="px-2 py-1">
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-bold text-emerald-800">
                            LABORANDO
                          </span>
                        </td>
                        <td className="px-2 py-1 font-mono">ABC-123</td>
                      </tr>
                      <tr>
                        <td className="px-2 py-1 font-mono">05:44</td>
                        <td className="px-2 py-1 font-mono">72910455</td>
                        <td className="px-2 py-1 font-semibold">ROJAS PEREZ ANDREA</td>
                        <td className="px-2 py-1">
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 font-bold text-amber-800">
                            NUEVO
                          </span>
                        </td>
                        <td className="px-2 py-1 font-mono">ABC-123</td>
                      </tr>
                      <tr>
                        <td className="px-2 py-1 font-mono">05:45</td>
                        <td className="px-2 py-1 font-mono">10928374</td>
                        <td className="px-2 py-1 font-semibold">TORRES VEGA MARIO</td>
                        <td className="px-2 py-1">
                          <span className="rounded bg-red-100 px-1.5 py-0.5 font-bold text-red-800">
                            NO_PERTENECE
                          </span>
                        </td>
                        <td className="px-2 py-1 font-mono">ABC-123</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}

              {sheetPreviewTab === 'garita' && (
                <div className="rounded-xl border border-zinc-700 bg-white p-3 text-slate-900 space-y-2 text-[11px]">
                  <div className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-white font-bold flex justify-between">
                    <span>HOJA DE GARITA IMPRIMIBLE · ABC-123</span>
                    <span className="text-amber-400">Firmada Digital</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded bg-slate-50 border border-slate-200 p-2">
                      <div className="text-[10px] text-slate-500">Firma Conductor</div>
                      <div className="font-bold text-emerald-700">✓ Raúl Gómez (05:50)</div>
                    </div>
                    <div className="rounded bg-slate-50 border border-slate-200 p-2">
                      <div className="text-[10px] text-slate-500">V°B° Garita</div>
                      <div className="font-bold text-emerald-700">✓ Garita Norte (05:53)</div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {stepIndex === 2 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs border-b border-zinc-800 pb-2">
                <span className="font-bold text-emerald-400 flex items-center gap-1.5">
                  <KeyRound className="h-4 w-4" />
                  <span>Dueño genera Claves de Conductor (1 Bus = 1 Clave)</span>
                </span>
                <span className="font-mono text-[11px] text-zinc-400">Acceso Conductor</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-zinc-700 bg-zinc-900 p-3 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-white flex items-center gap-1.5">
                      <Bus className="h-3.5 w-3.5 text-emerald-400" />
                      <span>ABC-123</span>
                    </span>
                    <span className="rounded bg-emerald-500/20 px-2 py-0.5 font-mono font-bold text-emerald-300">
                      DR8K4P2M
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    Conductor: Raúl · Solo accede a ABC-123 (Registro, Control y Garita).
                  </p>
                </div>
                <div className="rounded-xl border border-zinc-700 bg-zinc-900 p-3 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-white flex items-center gap-1.5">
                      <Bus className="h-3.5 w-3.5 text-sky-400" />
                      <span>XYZ-789</span>
                    </span>
                    <span className="rounded bg-sky-500/20 px-2 py-0.5 font-mono font-bold text-sky-300">
                      DR5T9W3Q
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    Conductor: Marco · Totalmente aislado de ABC-123.
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 pt-2.5 text-[11px] text-zinc-400">
            <span className="flex items-center gap-1.5">
              {stepIndex === 3 ? (
                <QrCode className="h-3.5 w-3.5 text-emerald-400" />
              ) : stepIndex === 4 ? (
                <FileText className="h-3.5 w-3.5 text-amber-400" />
              ) : (
                <Smartphone className="h-3.5 w-3.5 text-emerald-400" />
              )}
              <span>
                {stepIndex === 3
                  ? 'Conductor escanea en 1 segundo -> Dueño lo ve en vivo.'
                  : stepIndex === 4
                  ? 'Solo el Dueño visualiza alertas de licencia y renovación.'
                  : 'Instalable en Android / iPhone / PC en pantalla completa.'}
              </span>
            </span>
            <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Aislamiento multi-empresa activo</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
