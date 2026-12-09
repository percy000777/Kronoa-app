import React from 'react';

export type StatusChipTone =
  | 'neutral'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'sky'
  | 'dark';

interface StatusChipProps {
  tone?: StatusChipTone;
  children: React.ReactNode;
  className?: string;
  title?: string;
}

const TONE_CLASSES: Record<StatusChipTone, string> = {
  neutral: 'border-zinc-200 bg-zinc-100 text-zinc-800',
  emerald: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  amber: 'border-amber-300 bg-amber-50 text-amber-900',
  rose: 'border-rose-300 bg-rose-50 text-rose-800',
  sky: 'border-sky-300 bg-sky-50 text-sky-900',
  dark: 'border-zinc-700 bg-zinc-900 text-zinc-100',
};

export const StatusChip: React.FC<StatusChipProps> = ({
  tone = 'neutral',
  children,
  className = '',
  title,
}) => {
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-bold tracking-tight whitespace-nowrap ${TONE_CLASSES[tone]} ${className}`.trim()}
    >
      {children}
    </span>
  );
};
