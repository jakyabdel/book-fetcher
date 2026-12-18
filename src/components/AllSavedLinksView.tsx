import { useMemo, useState } from 'react';
import {
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { filterAndSortLinks } from '../utils/linkExtractor';
import { sanitizeHref } from '../utils/urlSafety';
import { LinkStatusLabel } from './LinkStatusLabel';
import type { BookLinkRecord, LinkStatus } from '../types/books';

interface AllSavedLinksViewProps {
  links: BookLinkRecord[];
  verifyingLinkId: string | null;
  onVerifySingle: (link: BookLinkRecord) => Promise<void>;
  onDeleteLink: (link: BookLinkRecord) => Promise<void>;
  onGoToSearch: () => void;
}

const STATUS_FILTERS: Array<{ value: 'all' | LinkStatus; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'verified', label: 'Verified' },
  { value: 'partial', label: 'Page only' },
  { value: 'pending', label: 'Unverified' },
  { value: 'unreachable', label: 'Unreachable' },
  { value: 'rejected', label: 'Not a match' },
];

export function AllSavedLinksView({
  links,
  verifyingLinkId,
  onVerifySingle,
  onDeleteLink,
  onGoToSearch,
}: AllSavedLinksViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | LinkStatus>('all');
  const [searchText, setSearchText] = useState('');
  const [sortBy, setSortBy] = useState<'recent' | 'confidence' | 'domain'>('recent');

  const filtered = useMemo(() => {
    const base = statusFilter === 'all' ? links : links.filter((l) => l.status === statusFilter);
    return filterAndSortLinks(base, { searchText, sortBy });
  }, [links, statusFilter, searchText, sortBy]);

  return (
    <section className="space-y-6" aria-labelledby="saved-links-heading">
      <div className="border-b border-[#E2E8F0] pb-6">
        <p className="text-xs text-[#64748B]">
          <span className="font-mono tabular-nums text-[#0F172A]">{links.length}</span>{' '}
          total stored {links.length === 1 ? 'link' : 'links'}
        </p>
        <h1
          id="saved-links-heading"
          className="mt-2 font-serif text-3xl font-medium text-[#0F172A]"
        >
          All saved links
        </h1>
        <p className="mt-2 text-sm text-[#475569] max-w-[65ch]">
          Inspect every candidate link saved from your web searches, re-run verification
          on individual sites, or remove links you no longer need.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div
          role="group"
          aria-label="Filter by verification status"
          className="flex flex-wrap items-center gap-1 p-1 bg-[#F3F4F6] border border-[#E2E8F0]"
        >
          {STATUS_FILTERS.map((f) => {
            const active = statusFilter === f.value;
            return (
              <button
                key={f.value}
                type="button"
                onClick={() => setStatusFilter(f.value)}
                aria-pressed={active}
                className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          <label htmlFor="all-links-filter" className="sr-only">
            Filter saved links
          </label>
          <input
            id="all-links-filter"
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search links..."
            className="flex-1 sm:w-56 h-9 px-3 text-xs bg-white border border-[#CBD5E1] text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#1E3A8A]"
          />
          <label htmlFor="all-links-sort" className="sr-only">
            Sort links
          </label>
          <select
            id="all-links-sort"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'recent' | 'confidence' | 'domain')}
            className="h-9 px-2.5 text-xs bg-white border border-[#CBD5E1] text-[#0F172A] focus:outline-none focus:border-[#1E3A8A]"
          >
            <option value="recent">Sort: Recent</option>
            <option value="confidence">Sort: Confidence</option>
            <option value="domain">Sort: Domain</option>
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-[#E2E8F0] p-10 text-center">
          <p className="font-serif text-xl font-medium text-[#0F172A]">
            {links.length === 0 ? 'No links saved yet' : 'No links match the current filter'}
          </p>
          <p className="mt-2 text-sm text-[#475569]">
            {links.length === 0
              ? 'Run a book search to collect and archive web results here.'
              : 'Try changing the status filter or clearing the search box.'}
          </p>
          {links.length === 0 ? (
            <button
              type="button"
              onClick={onGoToSearch}
              className="mt-5 h-10 px-5 text-xs font-medium bg-[#1E3A8A] text-white hover:bg-[#172554] transition-colors cursor-pointer"
            >
              Start a book search
            </button>
          ) : null}
        </div>
      ) : (
        <div className="bg-white border border-[#E2E8F0] overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#FAFBFC] text-xs font-medium text-[#64748B]">
                <th className="py-2.5 px-4">Book & Source</th>
                <th className="py-2.5 px-4">Format</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">HTTP</th>
                <th className="py-2.5 px-4">AI Verification Note</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] text-sm">
              {filtered.map((link) => {
                const safeSource = sanitizeHref(link.sourceUrl);
                const safeDownload = sanitizeHref(link.directDownloadUrl);
                const isBusy = verifyingLinkId === link.id;
                return (
                  <tr key={`${link.searchId}_${link.id}`} className="hover:bg-[#FAFBFC] align-top">
                    <td className="py-3.5 px-4 max-w-[260px]">
                      <p className="text-xs text-[#64748B] truncate">{link.bookTitle}</p>
                      {safeSource ? (
                        <a
                          href={safeSource}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-[#0F172A] hover:text-[#1E3A8A] hover:underline underline-offset-4 block truncate"
                        >
                          {link.sourceTitle}
                        </a>
                      ) : (
                        <span className="font-medium text-[#0F172A] block truncate">
                          {link.sourceTitle}
                        </span>
                      )}
                      <span className="text-xs text-[#64748B] block truncate">{link.domain}</span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs uppercase text-[#475569] whitespace-nowrap">
                      {link.format}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <LinkStatusLabel status={isBusy ? 'verifying' : link.status} />
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs tabular-nums text-[#475569] whitespace-nowrap">
                      {link.httpStatus > 0 ? link.httpStatus : '—'}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#475569] max-w-[300px]">
                      {link.verificationNote || 'Not verified yet.'}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {safeDownload ? (
                          <a
                            href={safeDownload}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Download ${link.bookTitle} from ${link.domain}`}
                            title="Direct download"
                            className="w-8 h-8 inline-flex items-center justify-center border border-[#E2E8F0] text-[#1E3A8A] hover:bg-[#1E3A8A] hover:text-white transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          </a>
                        ) : safeSource ? (
                          <a
                            href={safeSource}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open source page for ${link.bookTitle}`}
                            title="Open source page"
                            className="w-8 h-8 inline-flex items-center justify-center border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A] hover:bg-[#F3F4F6] transition-colors"
                          >
                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          </a>
                        ) : null}

                        {!link.isSample ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void onVerifySingle(link)}
                              aria-label={`Verify ${link.sourceTitle}`}
                              title="Re-verify with AI"
                              className="w-8 h-8 inline-flex items-center justify-center border border-[#E2E8F0] text-[#475569] hover:text-[#1E3A8A] hover:bg-[#F3F4F6] disabled:opacity-50 transition-colors cursor-pointer"
                            >
                              {isBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeleteLink(link)}
                              aria-label={`Delete link ${link.sourceTitle}`}
                              title="Delete link"
                              className="w-8 h-8 inline-flex items-center justify-center border border-[#E2E8F0] text-[#64748B] hover:text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
