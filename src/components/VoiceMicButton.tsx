import React, {useEffect, useRef, useState} from 'react';
import {Mic, MicOff} from 'lucide-react';
import {
  getSpeechRecognitionCtor,
  type SpeechRecognitionInstanceLike,
} from '../services/voiceInput';

interface VoiceMicButtonProps {
  onResult: (transcript: string) => void;
  onError?: (msg: string) => void;
  label?: string;
  listeningLabel?: string;
  compact?: boolean;
  disabled?: boolean;
  className?: string;
  title?: string;
}

export const VoiceMicButton: React.FC<VoiceMicButtonProps> = ({
  onResult,
  onError,
  label = 'Dictar',
  listeningLabel = 'Escuchando...',
  compact = false,
  disabled = false,
  className = '',
  title = 'Dictar por voz en español',
}) => {
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const onResultRef = useRef(onResult);
  const onErrorRef = useRef(onError);
  onResultRef.current = onResult;
  onErrorRef.current = onError;

  const stopListening = () => {
    const inst = recognitionRef.current;
    recognitionRef.current = null;
    if (inst) {
      try {
        inst.stop();
      } catch {
        // ignore
      }
    }
    setListening(false);
  };

  useEffect(() => {
    return () => {
      const inst = recognitionRef.current;
      if (inst) {
        try {
          inst.abort();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const handleToggle = () => {
    if (disabled) return;
    if (listening) {
      stopListening();
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      onErrorRef.current?.(
        'Tu navegador actual no soporta micrófono por voz. Usa Google Chrome (en PC o Android) o escribe en el cuadro.'
      );
      return;
    }

    try {
      const recognition = new Ctor();
      recognition.lang = 'es-PE';
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onresult = (event) => {
        const parts: string[] = [];
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const item = event.results[i];
          if (item && item[0]?.transcript) {
            parts.push(item[0].transcript);
          }
        }
        const text = parts.join(' ').trim();
        if (text) {
          onResultRef.current(text);
        }
      };

      recognition.onerror = (event) => {
        const code = event?.error || '';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          onErrorRef.current?.(
            'Permiso de micrófono denegado. Activa el micrófono en tu navegador para dictar por voz.'
          );
        } else if (code === 'no-speech') {
          onErrorRef.current?.('No se escuchó voz. Intenta hablar más cerca del micrófono.');
        } else if (code !== 'aborted') {
          onErrorRef.current?.('No se pudo completar el dictado por voz. Intenta nuevamente.');
        }
        setListening(false);
        recognitionRef.current = null;
      };

      recognition.onend = () => {
        setListening(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      setListening(true);
      recognition.start();
    } catch {
      setListening(false);
      recognitionRef.current = null;
      onErrorRef.current?.('No se pudo iniciar el micrófono. Verifica permisos en Chrome.');
    }
  };

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={handleToggle}
      title={title}
      className={`inline-flex items-center justify-center gap-1.5 font-bold transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed ${
        compact
          ? 'min-h-[36px] min-w-[36px] rounded-lg px-2.5 py-1 text-[11px]'
          : 'min-h-[42px] rounded-xl px-3.5 py-2 text-xs'
      } ${
        listening
          ? 'bg-red-600 text-white hover:bg-red-700 shadow-xs'
          : 'border border-zinc-300 bg-zinc-900 text-white hover:bg-zinc-800 shadow-xs'
      } ${className}`}
    >
      {listening ? <MicOff className="h-3.5 w-3.5 shrink-0" /> : <Mic className="h-3.5 w-3.5 shrink-0" />}
      {(!compact || label) && <span>{listening ? listeningLabel : label}</span>}
    </button>
  );
};
