import type { ActiveTab } from '../types/books';
import type { User } from '../lib/firebase';

interface TopNavProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  user: User | null;
  authReady: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  verifiedCount: number;
}

const NAV_ITEMS: Array<{ id: ActiveTab; label: string }> = [
  { id: 'search', label: 'Search' },
  { id: 'verified', label: 'Verified' },
  { id: 'all', label: 'Saved Links' },
  { id: 'history', label: 'History' },
];

export function TopNav({
  activeTab,
  onSelectTab,
  user,
  authReady,
  onSignIn,
  onSignOut,
  verifiedCount,
}: TopNavProps) {
  const firstName = user?.displayName?.trim().split(' ')[0] || 'Account';

  return (
    <header className="bg-white border-b border-[#E2E8F0] sticky top-0 z-30">
      <div className="max-w-[1200px] mx-auto px-5 md:px-8 h-16 flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={() => onSelectTab('search')}
          className="font-serif text-xl font-semibold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1E3A8A]"
        >
          Folio Index
        </button>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            const showCount = item.id === 'verified' && verifiedCount > 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1E3A8A] ${
                  isActive
                    ? 'text-[#1E3A8A]'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {item.label}
                {showCount ? (
                  <span className="ml-1.5 font-mono text-xs tabular-nums text-[#15803D]">
                    {verifiedCount}
                  </span>
                ) : null}
                {isActive ? (
                  <span className="absolute left-0 right-0 -bottom-[21px] h-[2px] bg-[#1E3A8A]" />
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0">
          {!authReady ? (
            <span className="text-sm text-[#64748B] whitespace-nowrap shrink-0">
              Loading...
            </span>
          ) : user ? (
            <button
              type="button"
              onClick={onSignOut}
              aria-label={`Sign out ${user.displayName || user.email || 'user'}`}
              className="px-4 py-2 text-xs font-medium border border-[#CBD5E1] text-[#0F172A] hover:bg-[#F3F4F6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign out · {firstName}
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="px-4 py-2 text-xs font-medium bg-[#1E3A8A] text-white hover:bg-[#172554] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign in
            </button>
          )}
        </div>
      </div>

      {/* Compact mobile navigation row */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden border-t border-[#E2E8F0] px-4 flex items-center justify-between overflow-x-auto"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`py-2.5 px-2 text-xs font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                isActive
                  ? 'border-[#1E3A8A] text-[#1E3A8A]'
                  : 'border-transparent text-[#475569]'
              }`}
            >
              {item.label}
              {item.id === 'verified' && verifiedCount > 0 ? (
                <span className="ml-1 font-mono tabular-nums text-[#15803D]">
                  {verifiedCount}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
