import {
  Timestamp,
  collection,
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { OperationType, db, handleFirestoreError } from './firebase';
import {
  BLUEPRINT_LIMITS,
  clampHttpStatus,
  clampOptionalUrl,
  clampText,
  normalizeBookFormat,
  normalizeConfidence,
  normalizeFormatFilter,
  sanitizeFirestoreId,
} from '../utils/validation';
import type {
  BookFormatFilter,
  BookLinkRecord,
  BookSearchRecord,
  CandidateLink,
  SearchStatus,
  VerificationResultPayload,
} from '../types/books';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const displayName = clampText(user.displayName || user.email?.split('@')[0] || 'Reader', BLUEPRINT_LIMITS.MAX_DISPLAY_NAME);
  const email = clampText(user.email || '', BLUEPRINT_LIMITS.MAX_EMAIL);
  const photoUrl = clampOptionalUrl(user.photoURL || '', BLUEPRINT_LIMITS.MAX_PHOTO_URL);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        email,
        ...(photoUrl ? { photoUrl } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName,
        email,
        ...(photoUrl ? { photoUrl } : {}),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchUserSearches(uid: string): Promise<BookSearchRecord[]> {
  const path = 'searches';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId ?? uid),
        query: String(data.query ?? ''),
        authorFilter: String(data.authorFilter ?? ''),
        formatFilter: normalizeFormatFilter(data.formatFilter),
        status: (data.status === 'verifying' || data.status === 'completed'
          ? data.status
          : 'fetched') as SearchStatus,
        totalLinks: Number(data.totalLinks ?? 0),
        verifiedCount: Number(data.verifiedCount ?? 0),
        summary: String(data.summary ?? ''),
        createdAtMs: toMillis(data.createdAt),
        updatedAtMs: toMillis(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllUserLinks(uid: string): Promise<BookLinkRecord[]> {
  const path = 'links';
  try {
    const q = query(
      collectionGroup(db, 'links'),
      where('ownerId', '==', uid),
      limit(150)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => mapLinkDoc(d.id, d.data(), uid));
    return items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchLinksForSearch(
  uid: string,
  searchId: string
): Promise<BookLinkRecord[]> {
  const path = `searches/${searchId}/links`;
  try {
    const q = query(
      collection(db, 'searches', searchId, 'links'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapLinkDoc(d.id, d.data(), uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

function mapLinkDoc(id: string, data: Record<string, unknown>, fallbackUid: string): BookLinkRecord {
  return {
    id,
    ownerId: String(data.ownerId ?? fallbackUid),
    searchId: String(data.searchId ?? ''),
    bookTitle: String(data.bookTitle ?? ''),
    author: String(data.author ?? ''),
    sourceTitle: String(data.sourceTitle ?? ''),
    sourceUrl: String(data.sourceUrl ?? ''),
    domain: String(data.domain ?? ''),
    snippet: String(data.snippet ?? ''),
    format: normalizeBookFormat(data.format),
    status: (data.status === 'verifying' ||
    data.status === 'verified' ||
    data.status === 'partial' ||
    data.status === 'rejected' ||
    data.status === 'unreachable'
      ? data.status
      : 'pending') as BookLinkRecord['status'],
    directDownloadUrl: String(data.directDownloadUrl ?? ''),
    verifiedBookMatch: Boolean(data.verifiedBookMatch),
    isDirectDownload: Boolean(data.isDirectDownload),
    requiresAuthOrPaywall: Boolean(data.requiresAuthOrPaywall),
    httpStatus: clampHttpStatus(data.httpStatus),
    contentType: String(data.contentType ?? ''),
    confidence: normalizeConfidence(data.confidence),
    verificationNote: String(data.verificationNote ?? ''),
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
    verifiedAtMs: data.verifiedAt ? toMillis(data.verifiedAt) : undefined,
  };
}

export async function saveSearchAndLinks(
  uid: string,
  payload: {
    query: string;
    authorFilter: string;
    formatFilter: BookFormatFilter;
    summary: string;
    candidates: CandidateLink[];
  }
): Promise<{ search: BookSearchRecord; links: BookLinkRecord[] }> {
  const searchId = sanitizeFirestoreId(`srch_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`);
  const cleanQuery = clampText(payload.query, BLUEPRINT_LIMITS.MAX_QUERY);
  const cleanAuthor = clampText(payload.authorFilter, BLUEPRINT_LIMITS.MAX_AUTHOR_FILTER);
  const cleanFormat = normalizeFormatFilter(payload.formatFilter);
  const cleanSummary = clampText(payload.summary, BLUEPRINT_LIMITS.MAX_SUMMARY);
  const boundedCandidates = payload.candidates.slice(0, 30);

  const searchRef = doc(db, 'searches', searchId);
  try {
    await setDoc(searchRef, {
      ownerId: uid,
      query: cleanQuery,
      authorFilter: cleanAuthor,
      formatFilter: cleanFormat,
      status: 'fetched',
      totalLinks: boundedCandidates.length,
      verifiedCount: 0,
      summary: cleanSummary,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `searches/${searchId}`);
  }

  const savedLinks: BookLinkRecord[] = [];
  if (boundedCandidates.length > 0) {
    const batch = writeBatch(db);
    const nowMs = Date.now();
    for (const item of boundedCandidates) {
      const linkId = sanitizeFirestoreId(item.id, 'lnk');
      const sourceUrl = clampOptionalUrl(item.sourceUrl, BLUEPRINT_LIMITS.MAX_URL);
      if (!sourceUrl) continue;

      const linkRef = doc(db, 'searches', searchId, 'links', linkId);
      const bookTitle = clampText(item.bookTitle, BLUEPRINT_LIMITS.MAX_BOOK_TITLE) || cleanQuery;
      const author = clampText(item.author, BLUEPRINT_LIMITS.MAX_AUTHOR);
      const sourceTitle = clampText(item.sourceTitle, BLUEPRINT_LIMITS.MAX_SOURCE_TITLE) || item.domain;
      const domain = clampText(item.domain, BLUEPRINT_LIMITS.MAX_DOMAIN) || 'unknown';
      const snippet = clampText(item.snippet, BLUEPRINT_LIMITS.MAX_SNIPPET);
      const format = normalizeBookFormat(item.format);

      batch.set(linkRef, {
        ownerId: uid,
        searchId,
        bookTitle,
        author,
        sourceTitle,
        sourceUrl,
        domain,
        snippet,
        format,
        status: 'pending',
        directDownloadUrl: '',
        verifiedBookMatch: false,
        isDirectDownload: false,
        requiresAuthOrPaywall: false,
        httpStatus: 0,
        contentType: '',
        confidence: 'none',
        verificationNote: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      savedLinks.push({
        id: linkId,
        ownerId: uid,
        searchId,
        bookTitle,
        author,
        sourceTitle,
        sourceUrl,
        domain,
        snippet,
        format,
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
      });
    }

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `searches/${searchId}/links`);
    }
  }

  const nowMs = Date.now();
  return {
    search: {
      id: searchId,
      ownerId: uid,
      query: cleanQuery,
      authorFilter: cleanAuthor,
      formatFilter: cleanFormat,
      status: 'fetched',
      totalLinks: savedLinks.length,
      verifiedCount: 0,
      summary: cleanSummary,
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    },
    links: savedLinks,
  };
}

export async function updateSearchStatus(
  searchId: string,
  updates: { status: SearchStatus; verifiedCount: number; totalLinks: number; summary?: string }
): Promise<void> {
  const path = `searches/${searchId}`;
  try {
    const payload: Record<string, unknown> = {
      status: updates.status,
      verifiedCount: Math.max(0, Math.min(BLUEPRINT_LIMITS.MAX_TOTAL_LINKS, Math.round(updates.verifiedCount))),
      totalLinks: Math.max(0, Math.min(BLUEPRINT_LIMITS.MAX_TOTAL_LINKS, Math.round(updates.totalLinks))),
      updatedAt: serverTimestamp(),
    };
    if (updates.summary !== undefined) {
      payload.summary = clampText(updates.summary, BLUEPRINT_LIMITS.MAX_SUMMARY);
    }
    await updateDoc(doc(db, 'searches', searchId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveVerificationResults(
  searchId: string,
  results: VerificationResultPayload[]
): Promise<void> {
  if (results.length === 0) return;
  const path = `searches/${searchId}/links`;
  const batch = writeBatch(db);

  for (const res of results) {
    const linkRef = doc(db, 'searches', searchId, 'links', res.id);
    batch.update(linkRef, {
      status: res.status,
      directDownloadUrl: clampOptionalUrl(res.directDownloadUrl, BLUEPRINT_LIMITS.MAX_URL),
      verifiedBookMatch: Boolean(res.verifiedBookMatch),
      isDirectDownload: Boolean(res.isDirectDownload),
      requiresAuthOrPaywall: Boolean(res.requiresAuthOrPaywall),
      httpStatus: clampHttpStatus(res.httpStatus),
      contentType: clampText(res.contentType, BLUEPRINT_LIMITS.MAX_CONTENT_TYPE),
      confidence: normalizeConfidence(res.confidence),
      verificationNote: clampText(res.verificationNote, BLUEPRINT_LIMITS.MAX_NOTE),
      format: normalizeBookFormat(res.format),
      verifiedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSearchWithLinks(
  uid: string,
  searchId: string
): Promise<void> {
  const path = `searches/${searchId}`;
  try {
    const links = await fetchLinksForSearch(uid, searchId);
    const batch = writeBatch(db);
    for (const l of links) {
      batch.delete(doc(db, 'searches', searchId, 'links', l.id));
    }
    batch.delete(doc(db, 'searches', searchId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteSingleLink(
  searchId: string,
  linkId: string,
  updatedTotal: number,
  updatedVerified: number
): Promise<void> {
  const path = `searches/${searchId}/links/${linkId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'searches', searchId, 'links', linkId));
    batch.update(doc(db, 'searches', searchId), {
      totalLinks: Math.max(0, updatedTotal),
      verifiedCount: Math.max(0, updatedVerified),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
