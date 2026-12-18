import { useMemo, useState } from 'react';
import { Check, Copy, Download, ExternalLink } from 'lucide-react';
import { filterAndSortLinks, formatLinksAsMarkdown } from '../utils/linkExtractor';
import { sanitizeHref } from '../utils/urlSafety';
import type { BookLinkRecord } from '../types/books';

const EMPTY_IMAGE_PATH = '/src/assets/images/archive_stacks_wide_1797622563741.jpg';

interface VerifiedLinksViewProps {
  links: BookLinkRecord[];
  onGoToSearch: () => void;
}

const FORMAT_TABS = [
  { value: 'any', label: 'All' },
  { value: 'pdf', label: 'PDF' },
  { value: 'epub', label: 'EPUB' },
  { value: 'txt', label: 'TXT' },
  { value: 'mobi', label: 'MOBI' },
];

export function VerifiedLinksView({ links, onGoToSearch }: VerifiedLinksViewProps) {
  const [filterText, setFilterText] = useState('');
  const [formatFilter, setFormatFilter] = useState('any');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedMd, setCopiedMd] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const verifiedLinks = useMemo(
    () =>
      filterAndSortLinks(links, {
        onlyVerified: true,
        formatFilter,
        searchText: filterText,
        sortBy: 'confidence',
      }),
    [links, formatFilter, filterText]
  );

  const totalVerified = useMemo(
    () => links.filter((l) => l.status === 'verified' && l.directDownloadUrl).length,
    [links]
  );

  const copySingle = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const copyAllMarkdown = async () => {
    const md = formatLinksAsMarkdown(verifiedLinks);
    if (!md) return;
    try {
      await navigator.clipboard.writeText(md);
      setCopiedMd(true);
      setTimeout(() => setCopiedMd(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <section className="space-y-8" aria-labelledby="verified-heading">
      <div className="flex flex-wrap items-end justify-between gap-6 border-b border-[#E2E8F0] pb-6">
        <div>
          <p className="text-xs text-[#64748B]">
            <span className="font-mono tabular-nums text-[#15803D]">{totalVerified}</span>{' '}
            confirmed direct {totalVerified === 1 ? 'download' : 'downloads'}
          </p>
          <h1
            id="verified-heading"
            className="mt-2 font-serif text-3xl font-medium text-[#0F172A]"
          >
            Verified download library
          </h1>
          <p className="mt-2 text-sm text-[#475569] max-w-[60ch]">
            A clean list of direct book download links confirmed reachable and free of
            login or purchase barriers.
          </p>
        </div>

        {verifiedLinks.length > 0 ? (
          <button
            type="button"
            onClick={() => void copyAllMarkdown()}
            className="h-9 px-4 inline-flex items-center gap-2 text-xs font-medium border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#F3F4F6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedMd ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#15803D]" aria-hidden="true" />
                <span>Markdown copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copy list as Markdown</span>
              </>
            )}
          </button>
        ) : null}
      </div>

      {/* Filter toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="w-full sm:w-80">
          <label htmlFor="verified-filter-input" className="sr-only">
            Filter verified books
          </label>
          <input
            id="verified-filter-input"
            type="search"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter by book title, author, or site"
            className="w-full h-10 px-3.5 text-sm bg-white border border-[#CBD5E1] text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#1E3A8A] focus:ring-1 focus:ring-[#1E3A8A]"
          />
        </div>

        <div
          role="group"
          aria-label="Filter by format"
          className="inline-flex items-center p-1 bg-[#F3F4F6] border border-[#E2E8F0]"
        >
          {FORMAT_TABS.map((tab) => {
            const active = formatFilter === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                onClick={() => setFormatFilter(tab.value)}
                aria-pressed={active}
                className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {verifiedLinks.length === 0 ? (
        <div className="bg-white border border-[#E2E8F0] overflow-hidden">
          {!imgFailed ? (
            <div className="h-48 w-full bg-[#E2E8F0] overflow-hidden">
              <img
                src={EMPTY_IMAGE_PATH}
                alt="Sunlit modern archive reading room with tall oak bookshelves"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover object-center"
              />
            </div>
          ) : null}
          <div className="p-8 text-center">
            <h2 className="font-serif text-xl font-medium text-[#0F172A]">
              {totalVerified === 0
                ? 'No verified download links yet'
                : 'No verified links match these filters'}
            </h2>
            <p className="mt-2 text-sm text-[#475569] max-w-md mx-auto">
              {totalVerified === 0
                ? 'Search for a book, save its web links, and run AI verification to populate your direct download library.'
                : 'Clear the search text or select a different file format to see all confirmed downloads.'}
            </p>
            <button
              type="button"
              onClick={
                totalVerified === 0
                  ? onGoToSearch
                  : () => {
                      setFilterText('');
                      setFormatFilter('any');
                    }
              }
              className="mt-5 h-10 px-5 text-xs font-medium bg-[#1E3A8A] text-white hover:bg-[#172554] transition-colors cursor-pointer"
            >
              {totalVerified === 0 ? 'Search for a book' : 'Clear filters'}
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-[#E2E8F0] divide-y divide-[#E2E8F0]">
          {verifiedLinks.map((link) => {
            const safeDownload = sanitizeHref(link.directDownloadUrl);
            const safeSource = sanitizeHref(link.sourceUrl);
            return (
              <article
                key={`${link.searchId}_${link.id}`}
                className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5 hover:bg-[#FAFBFC] transition-colors"
              >
                <div className="min-w-0 space-y-1.5">
                  <p className="text-xs text-[#64748B]">
                    <span>{link.bookTitle}</span>
                    {link.author ? (
                      <>
                        <span className="mx-2" aria-hidden="true">·</span>
                        <span>{link.author}</span>
                      </>
                    ) : null}
                    <span className="mx-2" aria-hidden="true">·</span>
                    <span className="font-mono uppercase text-[#1E3A8A]">{link.format}</span>
                  </p>
                  <h2 className="font-serif text-xl font-medium text-[#0F172A] truncate">
                    {link.sourceTitle}
                  </h2>
                  <p className="text-xs text-[#475569]">
                    <span>{link.domain}</span>
                    <span className="mx-2" aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">HTTP {link.httpStatus || 200}</span>
                    <span className="mx-2" aria-hidden="true">·</span>
                    <span>{link.confidence} confidence</span>
                  </p>
                  <p className="text-xs text-[#64748B] max-w-2xl">
                    {link.verificationNote}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {safeSource ? (
                    <a
                      href={safeSource}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#475569] border border-[#E2E8F0] hover:text-[#0F172A] hover:bg-[#F3F4F6] transition-colors whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Source</span>
                    </a>
                  ) : null}
                  {safeDownload ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void copySingle(link.id, safeDownload)}
                        aria-label={`Copy link for ${link.bookTitle} from ${link.domain}`}
                        className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#475569] border border-[#E2E8F0] hover:text-[#0F172A] hover:bg-[#F3F4F6] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        {copiedId === link.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#15803D]" aria-hidden="true" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Copy URL</span>
                          </>
                        )}
                      </button>
                      <a
                        href={safeDownload}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-medium bg-[#1E3A8A] text-white hover:bg-[#172554] transition-colors whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Download {link.format.toUpperCase()}</span>
                      </a>
                    </>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
