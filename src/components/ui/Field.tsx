import React from 'react';

interface FieldProps {
  label: string;
  hint?: string;
  error?: string;
  tone?: 'light' | 'dark';
  rightHeader?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export const Field: React.FC<FieldProps> = ({
  label,
  hint,
  error,
  tone = 'light',
  rightHeader,
  children,
  className = '',
}) => {
  const labelColor = tone === 'dark' ? 'text-zinc-300' : 'text-zinc-700';
  const hintColor = tone === 'dark' ? 'text-zinc-400' : 'text-zinc-500';
  return (
    <label className={`block ${className}`.trim()}>
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className={`text-xs font-bold ${labelColor}`}>{label}</span>
        {rightHeader}
      </div>
      {children}
      {error ? (
        <p className="mt-1 text-xs font-semibold text-rose-500">{error}</p>
      ) : hint ? (
        <p className={`mt-1 text-[11px] ${hintColor}`}>{hint}</p>
      ) : null}
    </label>
  );
};

interface TextInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  tone?: 'light' | 'dark';
  leftIcon?: React.ReactNode;
  rightAdornment?: React.ReactNode;
}

export const TextInput = React.forwardRef<HTMLInputElement, TextInputProps>(
  ({tone = 'light', leftIcon, rightAdornment, className = '', ...rest}, ref) => {
    const surfaceClass =
      tone === 'dark'
        ? 'border-zinc-700 bg-zinc-950 text-white placeholder:text-zinc-500 focus:border-emerald-400'
        : 'border-zinc-300 bg-white text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900';

    return (
      <div className="relative">
        {leftIcon && (
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400">
            {leftIcon}
          </span>
        )}
        <input
          ref={ref}
          className={`min-h-[48px] w-full rounded-xl border text-sm focus:outline-none transition-colors ${
            leftIcon ? 'pl-9' : 'px-3'
          } ${rightAdornment ? 'pr-11' : 'pr-3'} ${surfaceClass} ${className}`.trim()}
          {...rest}
        />
        {rightAdornment}
      </div>
    );
  }
);
TextInput.displayName = 'TextInput';

interface SelectInputProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  tone?: 'light' | 'dark';
}

export const SelectInput: React.FC<SelectInputProps> = ({
  tone = 'light',
  className = '',
  children,
  ...rest
}) => {
  const surfaceClass =
    tone === 'dark'
      ? 'border-zinc-700 bg-zinc-950 text-white focus:border-emerald-400'
      : 'border-zinc-300 bg-white text-zinc-900 focus:border-zinc-900';
  return (
    <select
      className={`min-h-[48px] w-full rounded-xl border px-3 text-sm font-bold focus:outline-none transition-colors ${surfaceClass} ${className}`.trim()}
      {...rest}
    >
      {children}
    </select>
  );
};
