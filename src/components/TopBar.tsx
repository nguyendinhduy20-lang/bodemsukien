import React from 'react';
import type { User } from 'firebase/auth';
import type { AppSection } from '../types/countdown';

interface TopBarProps {
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  user: User | null;
  onSignIn: () => void;
  onSignOut: () => void;
}

const NAV_ITEMS: { id: AppSection; label: string }[] = [
  { id: 'events', label: 'Sự kiện' },
  { id: 'notifications', label: 'Thông báo' },
  { id: 'architecture', label: 'Kiến trúc' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeSection,
  onSelectSection,
  user,
  onSignIn,
  onSignOut,
}) => {
  return (
    <header className="sticky top-0 z-30 border-b border-[#E5E5E5] bg-white/95 backdrop-blur-sm dark:border-[#262626] dark:bg-[#0A0A0A]/95">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:h-16 sm:gap-8 sm:px-8">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => onSelectSection('events')}
          className="shrink-0 whitespace-nowrap text-xl font-bold tracking-tight text-[#0A0A0A] transition-opacity hover:opacity-75 dark:text-[#FAFAFA]"
        >
          Mốc
        </button>

        {/* Zone 2: Clean single-line text navigation */}
        <nav aria-label="Điều hướng chính" className="flex items-center gap-4 sm:gap-8">
          {NAV_ITEMS.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative min-h-[44px] shrink-0 whitespace-nowrap text-sm font-medium transition-colors ${
                  isActive
                    ? 'text-[#0A0A0A] dark:text-[#FAFAFA]'
                    : 'text-[#525252] hover:text-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:text-[#FAFAFA]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2px] bg-[#0A0A0A] dark:bg-[#FAFAFA]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action (Google Sync Auth) */}
        <div className="flex shrink-0 items-center gap-3">
          {user ? (
            <>
              <span className="hidden max-w-[160px] truncate text-xs font-medium text-[#525252] md:inline dark:text-[#A3A3A3]">
                {user.displayName || user.email}
              </span>
              <button
                type="button"
                onClick={onSignOut}
                aria-label={`Đăng xuất tài khoản ${user.email || user.displayName || ''}`}
                className="min-h-[40px] shrink-0 whitespace-nowrap rounded-xl border border-[#E5E5E5] px-3 py-2 text-xs font-semibold text-[#0A0A0A] transition-colors hover:bg-[#F7F7F7] sm:px-3.5 dark:border-[#262626] dark:text-[#FAFAFA] dark:hover:bg-[#141414]"
              >
                Đăng xuất
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="min-h-[40px] shrink-0 whitespace-nowrap rounded-xl bg-[#0A0A0A] px-3 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-85 sm:px-4 dark:bg-[#FAFAFA] dark:text-[#0A0A0A]"
            >
              Đăng nhập
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
