import React from 'react';

export type CardVariant = 'light' | 'muted' | 'dark' | 'amberTint' | 'emeraldTint';

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const VARIANT_CLASSES: Record<CardVariant, string> = {
  light: 'border border-zinc-200/90 bg-white text-zinc-900 shadow-xs',
  muted: 'border border-zinc-200 bg-zinc-50/90 text-zinc-900',
  dark: 'border border-zinc-800 bg-zinc-900/95 text-zinc-100 shadow-xl',
  amberTint: 'border border-amber-300 bg-amber-50/90 text-amber-950',
  emeraldTint: 'border border-emerald-200 bg-emerald-50/80 text-emerald-950',
};

const PAD_CLASSES: Record<'none' | 'sm' | 'md' | 'lg', string> = {
  none: '',
  sm: 'p-3',
  md: 'p-4 sm:p-5',
  lg: 'p-5 sm:p-6',
};

export const Card: React.FC<CardProps> = ({
  variant = 'light',
  padding = 'md',
  className = '',
  children,
  ...rest
}) => {
  return (
    <div
      className={`rounded-2xl ${VARIANT_CLASSES[variant]} ${PAD_CLASSES[padding]} ${className}`.trim()}
      {...rest}
    >
      {children}
    </div>
  );
};
