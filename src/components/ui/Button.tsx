import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'dark' | 'light';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400 shadow-xs font-extrabold',
  secondary: 'bg-zinc-900 text-white hover:bg-zinc-800 shadow-xs font-extrabold',
  dark: 'border border-zinc-700 bg-zinc-900 text-zinc-100 hover:bg-zinc-800 font-bold',
  light: 'bg-white text-zinc-950 hover:bg-zinc-200 shadow-xs font-extrabold',
  outline: 'border border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-50 font-bold',
  ghost: 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 font-semibold',
  danger: 'bg-rose-600 text-white hover:bg-rose-700 shadow-xs font-extrabold',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[44px] px-3 py-1.5 text-xs rounded-xl gap-1.5',
  md: 'min-h-[46px] px-4 py-2 text-sm rounded-xl gap-2',
  lg: 'min-h-[50px] px-5 py-2.5 text-sm sm:text-base rounded-xl gap-2',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className = '',
  type = 'button',
  children,
  ...rest
}) => {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center transition-colors active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer touch-manipulation whitespace-nowrap ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${
        fullWidth ? 'w-full' : ''
      } ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
};
