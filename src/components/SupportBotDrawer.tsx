import React, {useRef, useState} from 'react';
import {Bot, Send, WifiOff, X} from 'lucide-react';
import type {UserRole} from '../types';
import {apiUrl} from '../utils/appUrls';

interface SupportMessage {
  id: string;
  sender: 'bot' | 'user';
  text: string;
  source?: string;
}

interface SupportBotDrawerProps {
  role: UserRole;
  isCreator: boolean;
  companyName?: string;
  isOnline: boolean;
  isInstalled: boolean;
}

const QUICK_PROMPTS = [
  '¿Cómo instalo el ícono sin barra de Chrome?',
  '¿Qué necesito para trabajar offline sin colgarse?',
  '¿Se borra el historial si eliminan un bus?',
  '¿Cómo registro o doy clave a mi conductor?',
];

function getOfflineAnswer(question: string): string {
  const q = question.toLowerCase();
  if (q.includes('icono') || q.includes('chrome') || q.includes('barra') || q.includes('instalar')) {
    return (
      'Para instalar KRONOS en tu celular SIN barra de Chrome:\n' +
      '1) Abre el enlace público en Google Chrome (Android) o Safari (iPhone) — nunca dentro de WhatsApp.\n' +
      '2) En Android toca menú (⋮) → "Agregar a la pantalla principal" → "Instalar aplicación" (NO "Crear acceso directo").\n' +
      '3) En iPhone toca Compartir → "Agregar a inicio".'
    );
  }
  if (q.includes('offline') || q.includes('colg') || q.includes('internet')) {
    return (
      'Para que KRONOS funcione Offline sin colgarse:\n' +
      '1) Abre la app con señal al menos 1 vez para guardar el caché IndexedDB, Firestore y HTML.\n' +
      '2) En ruta sin señal o con red lenta, los DNIs en caché responden al instante (0 tokens) y los nuevos se registran localmente.\n' +
      '3) Al volver la señal, "Sync: Auto" o el botón "Transferir" suben todo a la nube.'
    );
  }
  if (q.includes('elimin') || q.includes('borr') || q.includes('histor')) {
    return (
      'Los registros diarios NO se pierden al eliminar un bus: quedan guardados en Control Histórico y en Cobranza del Creador como respaldo operativo.'
    );
  }
  if (q.includes('conductor') || q.includes('chofer') || q.includes('clave') || q.includes('key')) {
    return (
      'Para registrar o dar acceso a un conductor: entra a Ajustes → Flota, elige el bus, genera su clave DR y compártela por WhatsApp. El conductor solo verá ese bus asignado.'
    );
  }
  return (
    'Modo Offline activo en el Bot KRONOS. Tus escaneos y hojas de Garita siguen guardándose localmente en este equipo. Cuando recuperes señal te daré soporte en línea completo.'
  );
}

export const SupportBotDrawer: React.FC<SupportBotDrawerProps> = ({
  role,
  isCreator,
  companyName,
  isOnline,
  isInstalled,
}) => {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<SupportMessage[]>([
    {
      id: 'welcome',
      sender: 'bot',
      text: `Hola, soy el Bot de Soporte KRONOS. ${
        isInstalled ? 'Tu app está instalada en modo independiente.' : 'Puedo ayudarte a instalar el ícono sin barra de Chrome, configurar modo offline o gestionar tu flota.'
      }`,
    },
  ]);

  const listEndRef = useRef<HTMLDivElement | null>(null);

  const sendQuestion = async (rawText: string) => {
    const clean = rawText.trim();
    if (!clean || sending) return;

    const userMsg: SupportMessage = {
      id: `u_${Date.now()}`,
      sender: 'user',
      text: clean,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setSending(true);

    setTimeout(() => listEndRef.current?.scrollIntoView({behavior: 'smooth'}), 40);

    if (!isOnline) {
      setMessages((prev) => [
        ...prev,
        {
          id: `b_${Date.now()}`,
          sender: 'bot',
          text: getOfflineAnswer(clean),
          source: 'offline',
        },
      ]);
      setSending(false);
      return;
    }

    try {
      const res = await fetch(apiUrl('/api/support/chat'), {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          question: clean,
          role: isCreator ? 'Creador' : role,
          companyName: companyName || 'KRONOS',
          history: nextHistory.slice(-6).map((m) => ({sender: m.sender, text: m.text})),
        }),
        signal:
          typeof AbortSignal !== 'undefined' && AbortSignal.timeout
            ? AbortSignal.timeout(6500)
            : undefined,
      });
      const data = (await res.json()) as {ok?: boolean; answer?: string; source?: string};
      setMessages((prev) => [
        ...prev,
        {
          id: `b_${Date.now()}`,
          sender: 'bot',
          text: data.answer || getOfflineAnswer(clean),
          source: data.source,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `b_${Date.now()}`,
          sender: 'bot',
          text: getOfflineAnswer(clean),
          source: 'offline_fallback',
        },
      ]);
    } finally {
      setSending(false);
      setTimeout(() => listEndRef.current?.scrollIntoView({behavior: 'smooth'}), 60);
    }
  };

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Abrir Bot de Soporte KRONOS"
          className="no-print fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] right-3 md:bottom-5 md:right-5 z-30 inline-flex min-h-[42px] items-center gap-2 rounded-2xl border border-zinc-600/80 bg-zinc-950 px-3.5 py-2 text-xs font-extrabold text-zinc-100 shadow-2xl hover:bg-zinc-900 active:scale-[0.98] transition-all touch-manipulation"
        >
          <Bot className="h-4 w-4 text-zinc-200 shrink-0 pointer-events-none" />
          <span>Soporte KRONOS</span>
        </button>
      )}

      {open && (
        <div className="no-print fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] right-3 left-3 sm:left-auto sm:w-[370px] md:bottom-5 md:right-5 z-50 flex max-h-[70vh] flex-col overflow-hidden rounded-2xl border border-zinc-700 bg-zinc-950 text-zinc-100 shadow-2xl">
          <div className="flex items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900 px-4 py-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-zinc-800 border border-zinc-700 shrink-0">
                <Bot className="h-4 w-4 text-zinc-100" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-extrabold tracking-wide text-white truncate">
                  Soporte Técnico KRONOS
                </div>
                <div className="flex items-center gap-1 text-[10px] text-zinc-400">
                  {!isOnline ? (
                    <>
                      <WifiOff className="h-3 w-3 text-amber-400" />
                      <span>Modo Guía Offline Instantánea</span>
                    </>
                  ) : (
                    <span>Asistente en línea · Ayuda inmediata</span>
                  )}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Cerrar soporte"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-zinc-950">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.sender === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                    m.sender === 'user'
                      ? 'bg-zinc-200 text-zinc-950 font-semibold'
                      : 'border border-zinc-800 bg-zinc-900 text-zinc-100'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            ))}
            {sending && (
              <div className="flex justify-start">
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs text-zinc-400">
                  Consultando asistente KRONOS...
                </div>
              </div>
            )}
            <div ref={listEndRef} />
          </div>

          {/* Preguntas frecuentes de 1 toque */}
          <div className="border-t border-zinc-800/80 bg-zinc-900/70 px-3 py-2 flex gap-1.5 overflow-x-auto">
            {QUICK_PROMPTS.map((qp) => (
              <button
                key={qp}
                type="button"
                disabled={sending}
                onClick={() => sendQuestion(qp)}
                className="min-h-[36px] shrink-0 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-semibold text-zinc-200 hover:bg-zinc-800 whitespace-nowrap"
              >
                {qp}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendQuestion(input);
            }}
            className="flex items-center gap-2 border-t border-zinc-800 bg-zinc-900 p-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Escribe tu duda sobre KRONOS..."
              className="min-h-[44px] flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs text-white placeholder:text-zinc-500 focus:border-zinc-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Enviar consulta"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-zinc-100 text-zinc-950 hover:bg-white disabled:opacity-45"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
};
