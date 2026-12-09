import React from 'react';

interface SkeletonProps {
  className?: string;
}

export const Skeleton: React.FC<SkeletonProps> = ({className = 'h-4 w-full'}) => (
  <div
    aria-hidden="true"
    className={`animate-pulse rounded-lg bg-zinc-200/80 ${className}`.trim()}
  />
);

export const SkeletonCard: React.FC<{lines?: number}> = ({lines = 3}) => (
  <div className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-3">
    <Skeleton className="h-5 w-1/3" />
    {Array.from({length: lines}).map((_, idx) => (
      <Skeleton key={idx} className={idx === lines - 1 ? 'h-4 w-2/3' : 'h-4 w-full'} />
    ))}
  </div>
);
