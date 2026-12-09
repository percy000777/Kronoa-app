import React from 'react';

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
  className = '',
}) => {
  return (
    <div
      className={`rounded-xl border border-dashed border-zinc-300 bg-zinc-50/70 py-8 px-4 text-center ${className}`.trim()}
    >
      <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-white border border-zinc-200 text-zinc-500">
        {icon}
      </div>
      <p className="mt-2.5 text-sm font-bold text-zinc-800">{title}</p>
      <p className="mt-1 text-xs sm:text-sm text-zinc-500 max-w-md mx-auto leading-relaxed">
        {description}
      </p>
      {action && <div className="mt-3.5 flex justify-center">{action}</div>}
    </div>
  );
};
