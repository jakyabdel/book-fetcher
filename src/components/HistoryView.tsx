import { ArrowUpRight, Trash2 } from 'lucide-react';
import type { BookSearchRecord } from '../types/books';

interface HistoryViewProps {
  searches: BookSearchRecord[];
  onOpenSearch: (search: BookSearchRecord) => void;
  onDeleteSearch: (search: BookSearchRecord) => Promise<void>;
  onGoToSearch: () => void;
}

function formatDate(ms: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(ms));
  } catch {
    return '';
  }
}

export function HistoryView({
  searches,
  onOpenSearch,
  onDeleteSearch,
  onGoToSearch,
}: HistoryViewProps) {
  return (
    <section className="space-y-6" aria-labelledby="history-heading">
      <div className="border-b border-[#E2E8F0] pb-6">
        <p className="text-xs text-[#64748B]">
          <span className="font-mono tabular-nums text-[#0F172A]">{searches.length}</span>{' '}
          recorded {searches.length === 1 ? 'search' : 'searches'}
        </p>
        <h1
          id="history-heading"
          className="mt-2 font-serif text-3xl font-medium text-[#0F172A]"
        >
          Search history
        </h1>
        <p className="mt-2 text-sm text-[#475569] max-w-[65ch]">
          Reopen previous book searches to inspect fetched links, re-run verification,
          or copy direct download URLs.
        </p>
      </div>

      {searches.length === 0 ? (
        <div className="bg-white border border-[#E2E8F0] p-10 text-center">
          <p className="font-serif text-xl font-medium text-[#0F172A]">
            No searches recorded yet
          </p>
          <p className="mt-2 text-sm text-[#475569]">
            Every book search you run will appear here with its saved link counts.
          </p>
          <button
            type="button"
            onClick={onGoToSearch}
            className="mt-5 h-10 px-5 text-xs font-medium bg-[#1E3A8A] text-white hover:bg-[#172554] transition-colors cursor-pointer"
          >
            Search for a book
          </button>
        </div>
      ) : (
        <div className="bg-white border border-[#E2E8F0] divide-y divide-[#E2E8F0]">
          {searches.map((search) => (
            <div
              key={search.id}
              className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#FAFBFC] transition-colors"
            >
              <div className="min-w-0 space-y-1">
                <p className="text-xs text-[#64748B]">
                  <span>{formatDate(search.createdAtMs)}</span>
                  <span className="mx-2" aria-hidden="true">·</span>
                  <span className="font-mono uppercase">{search.formatFilter}</span>
                  <span className="mx-2" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{search.totalLinks}</span> fetched
                  <span className="mx-2" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-[#15803D]">
                    {search.verifiedCount}
                  </span>{' '}
                  verified
                  {search.isSample ? (
                    <>
                      <span className="mx-2" aria-hidden="true">·</span>
                      <span>Example</span>
                    </>
                  ) : null}
                </p>
                <h2 className="font-serif text-xl font-medium text-[#0F172A] truncate">
                  {search.query}
                  {search.authorFilter ? (
                    <span className="text-[#64748B] font-normal"> — {search.authorFilter}</span>
                  ) : null}
                </h2>
                {search.summary ? (
                  <p className="text-xs text-[#475569] line-clamp-2 max-w-2xl">
                    {search.summary}
                  </p>
                ) : null}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenSearch(search)}
                  className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-medium bg-[#1E3A8A] text-white hover:bg-[#172554] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>Open results</span>
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                {!search.isSample ? (
                  <button
                    type="button"
                    onClick={() => void onDeleteSearch(search)}
                    aria-label={`Delete search ${search.query}`}
                    className="w-9 h-9 inline-flex items-center justify-center border border-[#E2E8F0] text-[#64748B] hover:text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
