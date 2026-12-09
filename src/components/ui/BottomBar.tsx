import React from 'react';

export interface BottomBarItem {
  id: string;
  mobileLabel: string;
  icon: React.ReactNode;
}

interface BottomBarProps {
  items: BottomBarItem[];
  activeId: string;
  onSelect: (id: string) => void;
  accentTone?: 'amber' | 'emerald' | 'zinc';
}

export const BottomBar: React.FC<BottomBarProps> = ({
  items,
  activeId,
  onSelect,
  accentTone = 'zinc',
}) => {
  if (items.length === 0) return null;
  const indicatorBg =
    accentTone === 'amber'
      ? 'bg-amber-400'
      : accentTone === 'emerald'
      ? 'bg-emerald-400'
      : 'bg-zinc-100';

  return (
    <nav
      aria-label="Navegación principal móvil"
      className="no-print md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-zinc-800/90 bg-zinc-950 text-zinc-400 pb-safe"
    >
      <div
        className="grid items-center h-16 px-1"
        style={{gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`}}
      >
        {items.map((item) => {
          const active = activeId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              className={`relative flex flex-col items-center justify-center min-h-[44px] min-w-0 py-1 px-0.5 transition-colors touch-manipulation cursor-pointer select-none ${
                active ? 'text-white font-extrabold' : 'text-zinc-500 hover:text-zinc-200'
              }`}
            >
              {active && (
                <span
                  className={`pointer-events-none absolute top-0 h-0.5 w-8 rounded-full ${indicatorBg}`}
                />
              )}
              {item.icon}
              <span className="pointer-events-none mt-0.5 truncate max-w-full px-0.5 text-[10px] tracking-tight">
                {item.mobileLabel}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
