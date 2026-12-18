import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  auth,
  onAuthStateChanged,
  signInWithGoogle,
  signOutUser,
} from './lib/firebase';
import type { User } from './lib/firebase';
import {
  deleteSearchWithLinks,
  deleteSingleLink,
  ensureUserProfile,
  fetchAllUserLinks,
  fetchUserSearches,
  saveSearchAndLinks,
  saveVerificationResults,
  updateSearchStatus,
} from './lib/firestoreRepo';
import { SAMPLE_LINKS, SAMPLE_SEARCHES } from './data/sampleBooks';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TopNav } from './components/TopNav';
import { SearchWorkspace } from './components/SearchWorkspace';
import { VerifiedLinksView } from './components/VerifiedLinksView';
import { AllSavedLinksView } from './components/AllSavedLinksView';
import { HistoryView } from './components/HistoryView';
import type {
  ActiveTab,
  BookFormatFilter,
  BookLinkRecord,
  BookSearchRecord,
  SearchApiResponse,
  VerifyApiResponse,
} from './types/books';

function AppShell() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('search');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [searches, setSearches] = useState<BookSearchRecord[]>(SAMPLE_SEARCHES);
  const [links, setLinks] = useState<BookLinkRecord[]>(SAMPLE_LINKS);
  const [activeSearchId, setActiveSearchId] = useState<string | null>(
    SAMPLE_SEARCHES[0]?.id ?? null
  );

  const [isSearching, setIsSearching] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [verifyingLinkId, setVerifyingLinkId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState('');

  // Load Firestore archive when authenticated; fall back to curated sample when signed out
  const loadCloudData = useCallback(async (uid: string) => {
    const [cloudSearches, cloudLinks] = await Promise.all([
      fetchUserSearches(uid),
      fetchAllUserLinks(uid),
    ]);
    if (cloudSearches.length > 0) {
      setSearches(cloudSearches);
      setLinks(cloudLinks);
      setActiveSearchId(cloudSearches[0].id);
    } else {
      setSearches(SAMPLE_SEARCHES);
      setLinks(SAMPLE_LINKS);
      setActiveSearchId(SAMPLE_SEARCHES[0]?.id ?? null);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      setErrorMessage('');
      if (nextUser) {
        try {
          await ensureUserProfile(nextUser);
          await loadCloudData(nextUser.uid);
        } catch (err) {
          setErrorMessage(
            err instanceof Error ? err.message : 'Unable to load saved searches.'
          );
        }
      } else {
        setSearches(SAMPLE_SEARCHES);
        setLinks(SAMPLE_LINKS);
        setActiveSearchId(SAMPLE_SEARCHES[0]?.id ?? null);
      }
    });
    return unsub;
  }, [loadCloudData]);

  const activeSearch = useMemo(
    () => searches.find((s) => s.id === activeSearchId) ?? searches[0] ?? null,
    [searches, activeSearchId]
  );

  const activeLinks = useMemo(
    () =>
      activeSearch
        ? links.filter((l) => l.searchId === activeSearch.id)
        : [],
    [links, activeSearch]
  );

  const totalVerifiedCount = useMemo(
    () => links.filter((l) => l.status === 'verified' && l.directDownloadUrl).length,
    [links]
  );

  const handleSignIn = async () => {
    setErrorMessage('');
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in was canceled.';
      if (!msg.includes('popup-closed-by-user')) {
        setErrorMessage(msg);
      }
    }
  };

  const handleSignOut = async () => {
    setErrorMessage('');
    try {
      await signOutUser();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Sign-out failed.');
    }
  };

  const handleVerifyLinks = useCallback(
    async (search: BookSearchRecord, targetLinks: BookLinkRecord[]) => {
      if (targetLinks.length === 0 || search.isSample) return;
      setIsVerifying(true);
      setErrorMessage('');

      // Mark links verifying locally
      setLinks((prev) =>
        prev.map((l) =>
          l.searchId === search.id && targetLinks.some((t) => t.id === l.id)
            ? { ...l, status: 'verifying' }
            : l
        )
      );

      if (user && !search.isSample) {
        try {
          await updateSearchStatus(search.id, {
            status: 'verifying',
            totalLinks: links.filter((l) => l.searchId === search.id).length,
            verifiedCount: links.filter(
              (l) => l.searchId === search.id && l.status === 'verified'
            ).length,
          });
        } catch {
          // Proceed with verification call
        }
      }

      try {
        const response = await fetch('/api/books/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: search.query,
            author: search.authorFilter,
            links: targetLinks.slice(0, 20).map((l) => ({
              id: l.id,
              sourceUrl: l.sourceUrl,
              sourceTitle: l.sourceTitle,
              snippet: l.snippet,
              format: l.format,
            })),
          }),
        });

        const data = (await response.json()) as VerifyApiResponse & { error?: string };
        if (!response.ok) {
          throw new Error(data.error || 'Verification request failed.');
        }

        const resultMap = new Map(data.results.map((r) => [r.id, r]));
        const nowMs = Date.now();

        let nextVerifiedForSearch = 0;
        let nextTotalForSearch = 0;

        setLinks((prev) => {
          const updated = prev.map((l) => {
            if (l.searchId !== search.id) return l;
            const res = resultMap.get(l.id);
            if (!res) return l;
            return {
              ...l,
              status: res.status,
              directDownloadUrl: res.directDownloadUrl,
              verifiedBookMatch: res.verifiedBookMatch,
              isDirectDownload: res.isDirectDownload,
              requiresAuthOrPaywall: res.requiresAuthOrPaywall,
              httpStatus: res.httpStatus,
              contentType: res.contentType,
              confidence: res.confidence,
              verificationNote: res.verificationNote,
              format: res.format,
              updatedAtMs: nowMs,
              verifiedAtMs: nowMs,
            };
          });
          nextTotalForSearch = updated.filter((l) => l.searchId === search.id).length;
          nextVerifiedForSearch = updated.filter(
            (l) => l.searchId === search.id && l.status === 'verified' && l.directDownloadUrl
          ).length;
          return updated;
        });

        setSearches((prev) =>
          prev.map((s) =>
            s.id === search.id
              ? {
                  ...s,
                  status: 'completed',
                  totalLinks: nextTotalForSearch,
                  verifiedCount: nextVerifiedForSearch,
                  updatedAtMs: nowMs,
                }
              : s
          )
        );

        if (user && !search.isSample) {
          await saveVerificationResults(search.id, data.results);
          await updateSearchStatus(search.id, {
            status: 'completed',
            totalLinks: nextTotalForSearch,
            verifiedCount: nextVerifiedForSearch,
          });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Verification failed.';
        setErrorMessage(message);
        setLinks((prev) =>
          prev.map((l) =>
            l.searchId === search.id && l.status === 'verifying'
              ? { ...l, status: 'pending' }
              : l
          )
        );
      } finally {
        setIsVerifying(false);
      }
    },
    [user, links]
  );

  const handleSearch = async (
    queryText: string,
    author: string,
    format: BookFormatFilter
  ) => {
    setIsSearching(true);
    setErrorMessage('');

    try {
      const response = await fetch('/api/books/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: queryText, author, format }),
      });

      const data = (await response.json()) as SearchApiResponse & { error?: string };
      if (!response.ok) {
        throw new Error(data.error || 'Web search failed.');
      }

      const candidates = Array.isArray(data.links) ? data.links : [];
      let newSearch: BookSearchRecord;
      let newLinks: BookLinkRecord[];

      if (user) {
        const saved = await saveSearchAndLinks(user.uid, {
          query: queryText,
          authorFilter: author,
          formatFilter: format,
          summary: data.summary || '',
          candidates,
        });
        newSearch = saved.search;
        newLinks = saved.links;
      } else {
        const nowMs = Date.now();
        const tempSearchId = `session_${nowMs.toString(36)}`;
        newSearch = {
          id: tempSearchId,
          ownerId: 'session',
          query: queryText,
          authorFilter: author,
          formatFilter: format,
          status: 'fetched',
          totalLinks: candidates.length,
          verifiedCount: 0,
          summary: data.summary || '',
          createdAtMs: nowMs,
          updatedAtMs: nowMs,
        };
        newLinks = candidates.map((c) => ({
          ...c,
          ownerId: 'session',
          searchId: tempSearchId,
          status: 'pending',
          directDownloadUrl: '',
          verifiedBookMatch: false,
          isDirectDownload: false,
          requiresAuthOrPaywall: false,
          httpStatus: 0,
          contentType: '',
          confidence: 'none',
          verificationNote: '',
          createdAtMs: nowMs,
          updatedAtMs: nowMs,
        }));
      }

      setSearches((prev) => [newSearch, ...prev.filter((s) => !s.isSample)]);
      setLinks((prev) => [...newLinks, ...prev.filter((l) => !l.isSample)]);
      setActiveSearchId(newSearch.id);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to complete search.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleVerifySingle = async (link: BookLinkRecord) => {
    const parent = searches.find((s) => s.id === link.searchId);
    if (!parent || link.isSample) return;
    setVerifyingLinkId(link.id);
    setErrorMessage('');
    try {
      const response = await fetch('/api/books/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: parent.query,
          author: parent.authorFilter,
          links: [
            {
              id: link.id,
              sourceUrl: link.sourceUrl,
              sourceTitle: link.sourceTitle,
              snippet: link.snippet,
              format: link.format,
            },
          ],
        }),
      });
      const data = (await response.json()) as VerifyApiResponse & { error?: string };
      if (!response.ok) {
        throw new Error(data.error || 'Verification failed.');
      }
      const res = data.results[0];
      if (!res) return;

      const nowMs = Date.now();
      let updatedTotal = 0;
      let updatedVerified = 0;

      setLinks((prev) => {
        const next = prev.map((item) =>
          item.searchId === link.searchId && item.id === link.id
            ? {
                ...item,
                status: res.status,
                directDownloadUrl: res.directDownloadUrl,
                verifiedBookMatch: res.verifiedBookMatch,
                isDirectDownload: res.isDirectDownload,
                requiresAuthOrPaywall: res.requiresAuthOrPaywall,
                httpStatus: res.httpStatus,
                contentType: res.contentType,
                confidence: res.confidence,
                verificationNote: res.verificationNote,
                format: res.format,
                updatedAtMs: nowMs,
                verifiedAtMs: nowMs,
              }
            : item
        );
        updatedTotal = next.filter((i) => i.searchId === link.searchId).length;
        updatedVerified = next.filter(
          (i) => i.searchId === link.searchId && i.status === 'verified' && i.directDownloadUrl
        ).length;
        return next;
      });

      setSearches((prev) =>
        prev.map((s) =>
          s.id === link.searchId
            ? { ...s, totalLinks: updatedTotal, verifiedCount: updatedVerified, updatedAtMs: nowMs }
            : s
        )
      );

      if (user && !parent.isSample) {
        await saveVerificationResults(link.searchId, [res]);
        await updateSearchStatus(link.searchId, {
          status: 'completed',
          totalLinks: updatedTotal,
          verifiedCount: updatedVerified,
        });
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to verify link.');
    } finally {
      setVerifyingLinkId(null);
    }
  };

  const handleDeleteLink = async (link: BookLinkRecord) => {
    if (link.isSample) return;
    const remaining = links.filter(
      (l) => !(l.searchId === link.searchId && l.id === link.id)
    );
    const updatedTotal = remaining.filter((l) => l.searchId === link.searchId).length;
    const updatedVerified = remaining.filter(
      (l) => l.searchId === link.searchId && l.status === 'verified' && l.directDownloadUrl
    ).length;

    setLinks(remaining);
    setSearches((prev) =>
      prev.map((s) =>
        s.id === link.searchId
          ? { ...s, totalLinks: updatedTotal, verifiedCount: updatedVerified }
          : s
      )
    );

    if (user) {
      await deleteSingleLink(link.searchId, link.id, updatedTotal, updatedVerified);
    }
  };

  const handleDeleteSearch = async (search: BookSearchRecord) => {
    if (search.isSample) return;
    const remainingSearches = searches.filter((s) => s.id !== search.id);
    setSearches(remainingSearches);
    setLinks((prev) => prev.filter((l) => l.searchId !== search.id));
    if (activeSearchId === search.id) {
      setActiveSearchId(remainingSearches[0]?.id ?? null);
    }
    if (user) {
      await deleteSearchWithLinks(user.uid, search.id);
    }
  };

  const handleOpenSearch = (search: BookSearchRecord) => {
    setActiveSearchId(search.id);
    setActiveTab('search');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFBFC] text-[#0F172A]">
      <TopNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        user={user}
        authReady={authReady}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
        verifiedCount={totalVerifiedCount}
      />

      <main className="flex-1 w-full max-w-[1200px] mx-auto px-5 md:px-8 py-8 md:py-10">
        {activeTab === 'search' ? (
          <SearchWorkspace
            activeSearch={activeSearch}
            activeLinks={activeLinks}
            isSearching={isSearching}
            isVerifying={isVerifying}
            isSignedIn={Boolean(user)}
            errorMessage={errorMessage}
            onSearch={handleSearch}
            onVerifyLinks={handleVerifyLinks}
            onOpenAllVerified={() => setActiveTab('verified')}
            onOpenSavedLinks={() => setActiveTab('all')}
            onSignIn={() => void handleSignIn()}
          />
        ) : null}

        {activeTab === 'verified' ? (
          <VerifiedLinksView
            links={links}
            onGoToSearch={() => setActiveTab('search')}
          />
        ) : null}

        {activeTab === 'all' ? (
          <AllSavedLinksView
            links={links}
            verifyingLinkId={verifyingLinkId}
            onVerifySingle={handleVerifySingle}
            onDeleteLink={handleDeleteLink}
            onGoToSearch={() => setActiveTab('search')}
          />
        ) : null}

        {activeTab === 'history' ? (
          <HistoryView
            searches={searches}
            onOpenSearch={handleOpenSearch}
            onDeleteSearch={handleDeleteSearch}
            onGoToSearch={() => setActiveTab('search')}
          />
        ) : null}
      </main>

      <footer className="border-t border-[#E2E8F0] bg-white">
        <div className="max-w-[1200px] mx-auto px-5 md:px-8 py-5 flex flex-wrap items-center justify-between gap-4 text-xs text-[#64748B]">
          <span>Folio Index — Open-access &amp; public-domain book link verifier</span>
          <span>Links are checked against live HTTP headers before appearing as verified.</span>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
