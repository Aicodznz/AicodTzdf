import React from 'react';

export interface CurvedBottomNavItem<T extends string = string> {
  id: T;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface CurvedBottomNavProps<T extends string = string> {
  items: CurvedBottomNavItem<T>[];
  activeId: T;
  onSelect: (id: T) => void;
  ariaLabel?: string;
  flat?: boolean;
}

export function CurvedBottomNav<T extends string = string>({
  items,
  activeId,
  onSelect,
  ariaLabel = 'Mobile Bottom Navigation',
  flat = false,
}: CurvedBottomNavProps<T>) {
  const count = Math.max(1, items.length);
  const foundIndex = items.findIndex((item) => item.id === activeId);
  const activeIndex = foundIndex >= 0 ? foundIndex : 0;
  const activeItem = items[activeIndex];
  const shiftPercent = ((activeIndex + 0.5) / count - 0.5) * 100;

  const gridColsClass =
    count === 2
      ? 'grid-cols-2'
      : count === 3
        ? 'grid-cols-3'
        : count === 4
          ? 'grid-cols-4'
          : 'grid-cols-5';

  const ActiveIcon = activeItem?.icon;

  if (flat) {
    return (
      <nav
        aria-label={ariaLabel}
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 select-none bg-white dark:bg-[#0B1326] border-t border-neutral-200/90 dark:border-blue-900/90 shadow-[0_-4px_16px_rgba(8,26,75,0.08)]"
      >
        <div className={`grid ${gridColsClass} h-[56px] items-stretch`}>
          {items.map((item) => {
            const Icon = item.icon;
            const active = item.id === activeItem?.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelect(item.id)}
                aria-current={active ? 'page' : undefined}
                className="relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] min-w-[44px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0B2A6F]"
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 inset-x-4 h-[2.5px] rounded-b-full bg-[#D92027] dark:bg-[#F5B800]"
                  />
                )}
                <Icon
                  className={`w-5 h-5 transition-colors ${
                    active
                      ? 'text-[#D92027] dark:text-[#F5B800] stroke-[2.2]'
                      : 'text-neutral-400 dark:text-blue-200/60 stroke-[1.85]'
                  }`}
                />
                <span
                  className={`text-[10px] leading-none whitespace-nowrap truncate max-w-[92%] px-0.5 transition-colors ${
                    active
                      ? 'font-extrabold text-[#D92027] dark:text-[#F5B800]'
                      : 'font-semibold text-neutral-500 dark:text-blue-200/75'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
        <div className="bg-white dark:bg-[#0B1326] h-[env(safe-area-inset-bottom)]" />
      </nav>
    );
  }

  return (
    <nav
      aria-label={ariaLabel}
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 select-none pointer-events-none"
    >
      <div className="relative w-full h-[56px] pointer-events-auto bg-white dark:bg-[#0B1326] border-t border-neutral-200/85 dark:border-blue-900/90 shadow-[0_-4px_18px_rgba(8,26,75,0.10)]">
        {/* Smooth Upward Wave Arch Cradling the Active Floating Circle (Zero corner or dip gaps) */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 -top-[20px] h-[21px] flex justify-center pointer-events-none z-10 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
          style={{ transform: `translateX(${shiftPercent}%)` }}
        >
          <svg
            viewBox="0 0 96 21"
            width="96"
            height="21"
            className="block w-[96px] h-[21px] overflow-visible"
            style={{
              filter: 'drop-shadow(0 -3px 6px rgba(8, 26, 75, 0.08))',
            }}
          >
            <path
              d="M 0 21 C 20 21, 24 1, 48 1 C 72 1, 76 21, 96 21 Z"
              className="fill-white dark:fill-[#0B1326]"
            />
            <path
              d="M 0 20 C 20 20, 24 1, 48 1 C 72 1, 76 20, 96 20"
              fill="none"
              strokeWidth="1"
              className="stroke-neutral-200/85 dark:stroke-blue-900/90"
            />
          </svg>
        </div>

        {/* Elevated Floating Active Circle */}
        {activeItem && ActiveIcon && (
          <div
            className="absolute inset-x-0 top-0 h-[56px] flex justify-center pointer-events-none z-20 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
            style={{ transform: `translateX(${shiftPercent}%)` }}
          >
            <button
              type="button"
              onClick={() => onSelect(activeItem.id)}
              aria-label={activeItem.label}
              className="-mt-[15px] w-10 h-10 rounded-full bg-white dark:bg-[#0E172E] border border-neutral-200/90 dark:border-blue-800/85 shadow-[0_4px_14px_rgba(8,26,75,0.18)] flex items-center justify-center pointer-events-auto cursor-pointer active:scale-95 transition-transform"
            >
              <ActiveIcon className="w-[19px] h-[19px] text-[#081A4B] dark:text-[#F5B800] stroke-[2.2]" />
            </button>
          </div>
        )}

        {/* Interactive Tab Slots */}
        <div className={`relative z-10 grid ${gridColsClass} h-[56px] items-stretch`}>
          {items.map((item) => {
            const Icon = item.icon;
            const active = item.id === activeItem?.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelect(item.id)}
                aria-current={active ? 'page' : undefined}
                className="relative flex flex-col items-center justify-end pb-1.5 min-h-[44px] min-w-[44px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0B2A6F]"
              >
                <span
                  aria-hidden="true"
                  className={`flex items-center justify-center transition-all duration-200 ${
                    active
                      ? 'opacity-0 scale-75 h-[22px]'
                      : 'opacity-100 scale-100 mb-0.5 text-neutral-400 dark:text-blue-200/55'
                  }`}
                >
                  <Icon className="w-5 h-5 stroke-[1.85]" />
                </span>
                <span
                  className={`text-[10px] leading-none whitespace-nowrap truncate max-w-[92%] px-0.5 transition-colors duration-200 ${
                    active
                      ? 'font-extrabold text-[#D92027] dark:text-[#F5B800]'
                      : 'font-semibold text-neutral-500 dark:text-blue-200/75'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* iOS/Android Safe Area Bottom Fill */}
      <div className="bg-white dark:bg-[#0B1326] h-[env(safe-area-inset-bottom)] pointer-events-auto" />
    </nav>
  );
}
