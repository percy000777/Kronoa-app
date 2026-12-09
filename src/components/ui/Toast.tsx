import React from 'react';
import {AlertCircle, CheckCircle2, Info} from 'lucide-react';

export interface ToastMessage {
  text: string;
  tone: 'ok' | 'err' | 'info';
}

interface ToastProps {
  toast: ToastMessage | null;
}

export const Toast: React.FC<ToastProps> = ({toast}) => {
  if (!toast) return null;
  const isOk = toast.tone === 'ok';
  const isErr = toast.tone === 'err';
  return (
    <div
      role="status"
      aria-live="polite"
      className={`no-print fixed top-16 left-3 right-3 sm:left-auto sm:right-4 z-50 mx-auto sm:mx-0 max-w-sm rounded-xl px-4 py-3 text-xs sm:text-sm font-semibold shadow-xl pointer-events-none flex items-start gap-2.5 ${
        isOk
          ? 'bg-emerald-600 text-white'
          : isErr
          ? 'bg-rose-600 text-white'
          : 'bg-zinc-900 text-white border border-zinc-700'
      }`}
    >
      {isOk ? (
        <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
      ) : isErr ? (
        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
      ) : (
        <Info className="h-4 w-4 shrink-0 mt-0.5 text-sky-300" />
      )}
      <span className="leading-snug">{toast.text}</span>
    </div>
  );
};
