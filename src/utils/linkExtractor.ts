import {
  extractDomain,
  inferFormatFromUrlAndContentType,
  normalizeUrlKey,
  parseSafePublicUrl,
} from './urlSafety.ts';
import type { BookFormat, BookLinkRecord, CandidateLink } from '../types/books.ts';

export interface ExtractedDownloadCandidate {
  url: string;
  label: string;
  format: BookFormat;
}

const DIRECT_EXT_REGEX = /\.(pdf|epub|epub3|mobi|azw3|txt|rtf|djvu|zip)(\?|#|$)/i;
const DOWNLOAD_HINT_REGEX = /(\/download\/|\/ebooks?\/\d+\.|pg\d+\.(epub|txt|pdf)|\.pdf(\?|$)|\.epub(\?|$)|\.mobi(\?|$)|\.txt(\?|$)|download=|format=(pdf|epub|txt))/i;
const IGNORED_PATH_REGEX = /(login|signin|sign-in|register|signup|cart|checkout|privacy|terms|cookie|contact|about|donate|help|faq|mailto:|javascript:)/i;

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractHtmlTitle(html: string): string {
  const match = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  if (!match) return '';
  return decodeHtmlEntities(match[1]).slice(0, 220);
}

export function extractHtmlTextExcerpt(html: string, maxLength = 1800): string {
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  return decodeHtmlEntities(cleaned).slice(0, maxLength);
}

export function extractDownloadCandidatesFromHtml(
  html: string,
  baseUrl: string,
  maxCandidates = 12
): ExtractedDownloadCandidate[] {
  const results: ExtractedDownloadCandidate[] = [];
  const seen = new Set<string>();
  const anchorRegex = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;

  let match: RegExpExecArray | null;
  while ((match = anchorRegex.exec(html)) !== null) {
    if (results.length >= maxCandidates) break;
    const rawHref = decodeHtmlEntities(match[1]).trim();
    if (!rawHref || rawHref.startsWith('#') || IGNORED_PATH_REGEX.test(rawHref)) {
      continue;
    }

    let resolved: string;
    try {
      resolved = new URL(rawHref, baseUrl).toString();
    } catch {
      continue;
    }

    const safe = parseSafePublicUrl(resolved);
    if (!safe) continue;

    const label = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, ' ')).slice(0, 120);
    const labelLower = label.toLowerCase();
    const urlStr = safe.toString();

    const looksLikeFile = DIRECT_EXT_REGEX.test(safe.pathname + safe.search);
    const looksLikeDownloadPath = DOWNLOAD_HINT_REGEX.test(urlStr);
    const looksLikeDownloadText =
      /\b(download|pdf|epub|kindle|mobi|plain text|read online|full text|free ebook)\b/.test(labelLower) &&
      !IGNORED_PATH_REGEX.test(labelLower);

    if (!looksLikeFile && !looksLikeDownloadPath && !looksLikeDownloadText) {
      continue;
    }

    const key = normalizeUrlKey(urlStr);
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const format = inferFormatFromUrlAndContentType(
      urlStr,
      '',
      labelLower.includes('pdf') ? '.pdf' : labelLower.includes('epub') ? '.epub' : ''
    );

    results.push({
      url: urlStr,
      label: label || 'Download link',
      format,
    });
  }

  // Sort direct file extensions ahead of generic download pages
  results.sort((a, b) => {
    const aDirect = DIRECT_EXT_REGEX.test(a.url) ? 0 : 1;
    const bDirect = DIRECT_EXT_REGEX.test(b.url) ? 0 : 1;
    return aDirect - bDirect;
  });

  return results.slice(0, maxCandidates);
}

/**
 * Extracts all http/https URLs mentioned in text (e.g., grounded search responses)
 * and merges with citation annotations, deduplicating safely.
 */
export function buildCandidateLinks(
  citations: Array<{ url: string; title?: string; snippet?: string; format?: BookFormat }>,
  bookTitle: string,
  author: string,
  maxLinks = 20
): CandidateLink[] {
  const seen = new Set<string>();
  const output: CandidateLink[] = [];

  for (const item of citations) {
    if (output.length >= maxLinks) break;
    const safe = parseSafePublicUrl(item.url);
    if (!safe) continue;

    const cleanUrl = safe.toString();
    const key = normalizeUrlKey(cleanUrl);
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const domain = extractDomain(cleanUrl);
    const inferred =
      item.format && item.format !== 'unknown'
        ? item.format
        : inferFormatFromUrlAndContentType(cleanUrl);

    const cleanTitle = (item.title || domain).trim().slice(0, 240) || domain;
    const cleanSnippet = (item.snippet || '').trim().slice(0, 600);

    output.push({
      id: `lnk_${output.length + 1}_${hashString(key)}`,
      bookTitle: bookTitle.trim().slice(0, 240) || 'Untitled Book',
      author: author.trim().slice(0, 160),
      sourceTitle: cleanTitle,
      sourceUrl: cleanUrl,
      domain,
      snippet: cleanSnippet,
      format: inferred,
    });
  }

  return output;
}

export function hashString(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36).slice(0, 8);
}

/**
 * Ensures an AI-returned directDownloadUrl strictly belongs to the allowlist of
 * URLs actually discovered by the server probe, preventing hallucinated links.
 */
export function selectVerifiedDirectUrl(
  proposedUrl: string,
  allowedUrls: string[]
): string {
  const safeProposed = parseSafePublicUrl(proposedUrl);
  if (!safeProposed) return '';

  const proposedKey = normalizeUrlKey(safeProposed.toString());
  if (!proposedKey) return '';

  for (const allowed of allowedUrls) {
    const safeAllowed = parseSafePublicUrl(allowed);
    if (!safeAllowed) continue;
    if (normalizeUrlKey(safeAllowed.toString()) === proposedKey) {
      return safeAllowed.toString();
    }
  }
  return '';
}

export function filterAndSortLinks(
  links: BookLinkRecord[],
  options: {
    onlyVerified?: boolean;
    formatFilter?: string;
    searchText?: string;
    sortBy?: 'confidence' | 'recent' | 'domain';
  }
): BookLinkRecord[] {
  const queryLower = (options.searchText || '').trim().toLowerCase();
  const formatLower = (options.formatFilter || 'any').toLowerCase();

  const filtered = links.filter((link) => {
    if (options.onlyVerified && !(link.status === 'verified' && link.directDownloadUrl)) {
      return false;
    }
    if (formatLower !== 'any' && link.format !== formatLower) {
      return false;
    }
    if (queryLower) {
      const hay = `${link.bookTitle} ${link.author} ${link.sourceTitle} ${link.domain} ${link.verificationNote}`.toLowerCase();
      if (!hay.includes(queryLower)) return false;
    }
    return true;
  });

  const confidenceRank: Record<string, number> = {
    high: 3,
    medium: 2,
    low: 1,
    none: 0,
  };
  const statusRank: Record<string, number> = {
    verified: 5,
    partial: 4,
    verifying: 3,
    pending: 2,
    unreachable: 1,
    rejected: 0,
  };

  return [...filtered].sort((a, b) => {
    if (options.sortBy === 'domain') {
      return a.domain.localeCompare(b.domain);
    }
    if (options.sortBy === 'recent') {
      return b.updatedAtMs - a.updatedAtMs;
    }
    const statusDiff = (statusRank[b.status] ?? 0) - (statusRank[a.status] ?? 0);
    if (statusDiff !== 0) return statusDiff;
    const confDiff = (confidenceRank[b.confidence] ?? 0) - (confidenceRank[a.confidence] ?? 0);
    if (confDiff !== 0) return confDiff;
    return b.updatedAtMs - a.updatedAtMs;
  });
}

export function formatLinksAsMarkdown(links: BookLinkRecord[]): string {
  const verified = links.filter((l) => l.status === 'verified' && l.directDownloadUrl);
  if (verified.length === 0) return '';
  const lines = verified.map(
    (l) =>
      `- **${l.bookTitle}**${l.author ? ` by ${l.author}` : ''} (${l.format.toUpperCase()}) — [${l.domain}](${l.directDownloadUrl})`
  );
  return `# Verified Direct Book Download Links\n\n${lines.join('\n')}\n`;
}
