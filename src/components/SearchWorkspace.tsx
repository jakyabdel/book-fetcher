import { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { QUICK_SEARCH_SUGGESTIONS } from '../data/sampleBooks';
import { sanitizeHref } from '../utils/urlSafety';
import { LinkStatusLabel } from './LinkStatusLabel';
import type {
  BookFormatFilter,
  BookLinkRecord,
  BookSearchRecord,
} from '../types/books';

const HERO_IMAGE_PATH = '/src/assets/images/hero_archive_library_1797622562621.jpg';

const FORMAT_OPTIONS: Array<{ value: BookFormatFilter; label: string }> = [
  { value: 'any', label: 'Any format' },
  { value: 'pdf', label: 'PDF' },
  { value: 'epub', label: 'EPUB' },
  { value: 'txt', label: 'TXT' },
  { value: 'html', label: 'HTML' },
];

interface SearchWorkspaceProps {
  activeSearch: BookSearchRecord | null;
  activeLinks: BookLinkRecord[];
  isSearching: boolean;
  isVerifying: boolean;
  isSignedIn: boolean;
  errorMessage: string;
  onSearch: (query: string, author: string, format: BookFormatFilter) => Promise<void>;
  onVerifyLinks: (search: BookSearchRecord, links: BookLinkRecord[]) => Promise<void>;
  onOpenAllVerified: () => void;
  onOpenSavedLinks: () => void;
  onSignIn: () => void;
}

export function SearchWorkspace({
  activeSearch,
  activeLinks,
  isSearching,
  isVerifying,
  isSignedIn,
  errorMessage,
  onSearch,
  onVerifyLinks,
  onOpenAllVerified,
  onOpenSavedLinks,
  onSignIn,
}: SearchWorkspaceProps) {
  const [bookQuery, setBookQuery] = useState('');
  const [authorQuery, setAuthorQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState<BookFormatFilter>('any');
  const [validationError, setValidationError] = useState('');
  const [imgFailed, setImgFailed] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const verifiedLinks = activeLinks.filter(
    (l) => l.status === 'verified' && l.directDownloadUrl
  );
  const unverifiedCount = activeLinks.filter(
    (l) => l.status === 'pending' || l.status === 'unreachable'
  ).length;
  const displayError = validationError || errorMessage;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = bookQuery.trim();
    if (clean.length < 2) {
      setValidationError('Enter a book title of at least 2 characters.');
      return;
    }
    setValidationError('');
    await onSearch(clean, authorQuery.trim(), formatFilter);
  };

  const handleQuickFill = async (title: string, author: string) => {
    setBookQuery(title);
    setAuthorQuery(author);
    setValidationError('');
    await onSearch(title, author, formatFilter);
  };

  const handleCopy = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  };

  return (
    <div className="space-y-12">
      {/* Editorial Hero & Search Workbench */}
      <section className="bg-white border border-[#E2E8F0] grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-8">
          <div>
            <p className="text-xs font-medium tracking-wide text-[#475569]">
              Web discovery · Database archive · AI download verification
            </p>
            <h1 className="mt-3 font-serif text-3xl sm:text-4xl font-medium tracking-tight text-[#0F172A] leading-[1.15]">
              Find real, downloadable copies of any book.
            </h1>
            <p className="mt-3 text-[15px] leading-relaxed text-[#475569] max-w-[58ch]">
              Search the web for open-access and public-domain editions, store every
              discovered link in your archive, and let the verifier inspect each site
              to isolate genuine direct downloads.
            </p>

            <form onSubmit={handleSubmit} className="mt-7 space-y-4" noValidate>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-7">
                  <label
                    htmlFor="book-title-input"
                    className="block text-xs font-medium text-[#475569] mb-1.5"
                  >
                    Book title
                  </label>
                  <input
                    id="book-title-input"
                    type="text"
                    value={bookQuery}
                    onChange={(e) => {
                      setBookQuery(e.target.value);
                      if (validationError) setValidationError('');
                    }}
                    placeholder="e.g. Frankenstein, Meditations"
                    maxLength={200}
                    className="w-full h-11 px-3.5 text-sm bg-white border border-[#CBD5E1] text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#1E3A8A] focus:ring-1 focus:ring-[#1E3A8A]"
                  />
                </div>
                <div className="sm:col-span-5">
                  <label
                    htmlFor="book-author-input"
                    className="block text-xs font-medium text-[#475569] mb-1.5"
                  >
                    Author (optional)
                  </label>
                  <input
                    id="book-author-input"
                    type="text"
                    value={authorQuery}
                    onChange={(e) => setAuthorQuery(e.target.value)}
                    placeholder="e.g. Mary Shelley"
                    maxLength={120}
                    className="w-full h-11 px-3.5 text-sm bg-white border border-[#CBD5E1] text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#1E3A8A] focus:ring-1 focus:ring-[#1E3A8A]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                <div
                  role="group"
                  aria-label="Preferred file format"
                  className="inline-flex items-center p-1 bg-[#F3F4F6] border border-[#E2E8F0]"
                >
                  {FORMAT_OPTIONS.map((opt) => {
                    const active = formatFilter === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setFormatFilter(opt.value)}
                        aria-pressed={active}
                        className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-white text-[#0F172A] shadow-xs'
                            : 'text-[#475569] hover:text-[#0F172A]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="submit"
                  disabled={isSearching || isVerifying}
                  className="h-11 px-6 inline-flex items-center justify-center gap-2 text-sm font-medium bg-[#1E3A8A] text-white hover:bg-[#172554] disabled:opacity-60 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isSearching ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Searching web...</span>
                    </>
                  ) : (
                    <>
                      <Search className="w-4 h-4" aria-hidden="true" />
                      <span>Search & fetch links</span>
                    </>
                  )}
                </button>
              </div>

              {displayError ? (
                <div role="alert" className="py-2.5 px-3.5 bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] leading-relaxed">
                  {displayError}
                </div>
              ) : null}
            </form>
          </div>

          <div className="pt-4 border-t border-[#E2E8F0] flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#64748B]">
            <span>Try:</span>
            {QUICK_SEARCH_SUGGESTIONS.map((item) => (
              <button
                key={item.title}
                type="button"
                disabled={isSearching || isVerifying}
                onClick={() => void handleQuickFill(item.title, item.author)}
                className="text-[#475569] hover:text-[#1E3A8A] underline underline-offset-4 decoration-[#CBD5E1] hover:decoration-[#1E3A8A] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                {item.title}
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 relative min-h-[240px] lg:min-h-0 bg-[#E2E8F0] overflow-hidden">
          {!imgFailed ? (
            <img
              src={HERO_IMAGE_PATH}
              alt="Linen-bound archival books and library index cards on a pale stone desk"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover object-center"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-[#F1F5F9] to-[#E2E8F0]">
              <p className="font-serif text-lg text-[#0F172A]">Folio Archive</p>
              <p className="mt-1 text-xs text-[#475569]">
                Verified public-domain and open-access catalog
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Sign-in persistence notice when browsing anonymously */}
      {!isSignedIn ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5 px-5 bg-white border border-[#E2E8F0] text-sm">
          <p className="text-[#475569]">
            Sign in with Google to save every discovered link and verification report to your database.
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="self-start sm:self-auto text-xs font-medium text-[#1E3A8A] hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Sign in to save searches
          </button>
        </div>
      ) : null}

      {/* Active Search Workflow Results */}
      {activeSearch ? (
        <section className="space-y-8" aria-labelledby="active-search-heading">
          {/* Workflow header & summary */}
          <div className="bg-white border border-[#E2E8F0] p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-6">
              <div className="min-w-0 max-w-2xl">
                <p className="text-xs text-[#64748B]">
                  {activeSearch.isSample ? 'Example archive record' : isSignedIn ? 'Saved in database' : 'Session search (not yet saved to cloud)'}
                  <span className="mx-2" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{activeLinks.length}</span> links fetched
                  <span className="mx-2" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-[#15803D]">{verifiedLinks.length}</span> verified direct
                </p>
                <h2
                  id="active-search-heading"
                  className="mt-2 font-serif text-2xl sm:text-3xl font-medium text-[#0F172A]"
                >
                  {activeSearch.query}
                  {activeSearch.authorFilter ? (
                    <span className="text-[#64748B] font-normal"> — {activeSearch.authorFilter}</span>
                  ) : null}
                </h2>
                {activeSearch.summary ? (
                  <p className="mt-2.5 text-sm leading-relaxed text-[#475569]">
                    {activeSearch.summary}
                  </p>
                ) : null}
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  disabled={isVerifying || activeLinks.length === 0 || activeSearch.isSample}
                  onClick={() => void onVerifyLinks(activeSearch, activeLinks)}
                  className="h-10 px-5 inline-flex items-center gap-2 text-xs font-medium bg-[#1E3A8A] text-white hover:bg-[#172554] disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isVerifying ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      <span>Verifying {activeLinks.length} links...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {unverifiedCount > 0 ? 'Verify all with AI' : 'Re-verify all links'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* 3-stage workflow strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 border-t border-[#E2E8F0] pt-5 gap-6">
              <div>
                <p className="text-xs font-medium text-[#0F172A]">01. Catalog search</p>
                <p className="mt-1 text-xs text-[#64748B]">
                  <span className="font-mono tabular-nums text-[#0F172A]">{activeLinks.length}</span>{' '}
                  links fetched from Gutenberg, Open Library &amp; Internet Archive.
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-[#0F172A]">02. Stored in archive</p>
                <p className="mt-1 text-xs text-[#64748B]">
                  {activeSearch.isSample
                    ? 'Showing preloaded sample data.'
                    : isSignedIn
                      ? 'Every fetched URL saved in your Firestore database.'
                      : 'Held in session — sign in to persist to Firestore.'}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-[#0F172A]">03. AI download verification</p>
                <p className="mt-1 text-xs text-[#64748B]">
                  {isVerifying
                    ? 'Probing sites and checking direct downloads via Gemini...'
                    : `${verifiedLinks.length} confirmed direct ${verifiedLinks.length === 1 ? 'download' : 'downloads'} ready.`}
                </p>
              </div>
            </div>
          </div>

          {/* Clean list of Verified Direct Downloads */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-4">
              <div>
                <h3 className="font-serif text-xl font-medium text-[#0F172A]">
                  Verified direct downloads
                </h3>
                <p className="mt-1 text-xs text-[#64748B]">
                  Only links confirmed reachable with the requested book and a direct downloadable file appear here.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenAllVerified}
                className="text-xs font-medium text-[#1E3A8A] hover:underline underline-offset-4 whitespace-nowrap cursor-pointer"
              >
                Open full verified library
              </button>
            </div>

            {verifiedLinks.length === 0 ? (
              <div className="bg-white border border-[#E2E8F0] p-8 text-center">
                <p className="text-sm font-medium text-[#0F172A]">
                  {isVerifying
                    ? 'Inspecting candidate sites for direct download files...'
                    : unverifiedCount > 0
                      ? 'Fetched links have not been verified yet.'
                      : 'No verified direct downloads were found for this search.'}
                </p>
                <p className="mt-1.5 text-xs text-[#64748B] max-w-md mx-auto">
                  {unverifiedCount > 0
                    ? 'Run AI verification above to probe every saved link and filter down to real downloadable files.'
                    : 'Review the full saved link table below to see partial reading pages and verification notes.'}
                </p>
              </div>
            ) : (
              <div className="bg-white border border-[#E2E8F0] divide-y divide-[#E2E8F0]">
                {verifiedLinks.map((link) => {
                  const safeDownload = sanitizeHref(link.directDownloadUrl);
                  const safeSource = sanitizeHref(link.sourceUrl);
                  return (
                    <div
                      key={link.id}
                      className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-[#FAFBFC] transition-colors"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <span className="font-serif text-lg font-medium text-[#0F172A] truncate">
                            {link.sourceTitle}
                          </span>
                          <span className="font-mono text-xs uppercase text-[#1E3A8A]">
                            {link.format}
                          </span>
                        </div>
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

                      <div className="flex items-center gap-2 shrink-0">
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
                              onClick={() => void handleCopy(link.id, safeDownload)}
                              aria-label={`Copy download URL for ${link.sourceTitle}`}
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
                                  <span>Copy</span>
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
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Compact overview of ALL fetched links in this search */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-4">
              <h3 className="font-serif text-lg font-medium text-[#0F172A]">
                All fetched links ({activeLinks.length})
              </h3>
              <button
                type="button"
                onClick={onOpenSavedLinks}
                className="text-xs font-medium text-[#1E3A8A] hover:underline underline-offset-4 whitespace-nowrap cursor-pointer"
              >
                Manage all saved links
              </button>
            </div>

            <div className="bg-white border border-[#E2E8F0] overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#FAFBFC] text-xs font-medium text-[#64748B]">
                    <th className="py-2.5 px-4">Source</th>
                    <th className="py-2.5 px-4">Format</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">Verification note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] text-sm">
                  {activeLinks.map((link) => {
                    const safeUrl = sanitizeHref(link.sourceUrl);
                    return (
                      <tr key={link.id} className="hover:bg-[#FAFBFC]">
                        <td className="py-3 px-4 max-w-[260px]">
                          {safeUrl ? (
                            <a
                              href={safeUrl}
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
                          <span className="text-xs text-[#64748B] block truncate">
                            {link.domain}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs uppercase text-[#475569] whitespace-nowrap">
                          {link.format}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <LinkStatusLabel status={link.status} />
                        </td>
                        <td className="py-3 px-4 text-xs text-[#475569] max-w-[360px]">
                          {link.verificationNote || 'Awaiting AI verification.'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
