import type { BookFormat, BookFormatFilter, LinkStatus, SearchStatus, VerificationConfidence } from '../types/books.ts';

// Synchronized verbatim with firebase-blueprint.json and firestore.rules
export const BLUEPRINT_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  URL_PATTERN: /^https?:\/\/.+/,
  MAX_ID_LEN: 128,
  MAX_DISPLAY_NAME: 120,
  MAX_EMAIL: 160,
  MAX_PHOTO_URL: 500,
  MAX_QUERY: 200,
  MAX_AUTHOR: 160,
  MAX_AUTHOR_FILTER: 120,
  MAX_SUMMARY: 1000,
  MAX_BOOK_TITLE: 240,
  MAX_SOURCE_TITLE: 240,
  MAX_URL: 1000,
  MAX_DOMAIN: 160,
  MAX_SNIPPET: 600,
  MAX_CONTENT_TYPE: 160,
  MAX_NOTE: 600,
  MAX_TOTAL_LINKS: 500,
} as const;

export const ALLOWED_FORMAT_FILTERS: readonly BookFormatFilter[] = [
  'any',
  'pdf',
  'epub',
  'txt',
  'html',
];

export const ALLOWED_FORMATS: readonly BookFormat[] = [
  'pdf',
  'epub',
  'mobi',
  'txt',
  'html',
  'audio',
  'multiple',
  'unknown',
];

export const ALLOWED_LINK_STATUSES: readonly LinkStatus[] = [
  'pending',
  'verifying',
  'verified',
  'partial',
  'rejected',
  'unreachable',
];

export const ALLOWED_SEARCH_STATUSES: readonly SearchStatus[] = [
  'fetched',
  'verifying',
  'completed',
];

export const ALLOWED_CONFIDENCE: readonly VerificationConfidence[] = [
  'high',
  'medium',
  'low',
  'none',
];

export function clampText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function sanitizeFirestoreId(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, BLUEPRINT_LIMITS.MAX_ID_LEN);
  if (!cleaned || !BLUEPRINT_LIMITS.ID_PATTERN.test(cleaned)) {
    return `${fallbackPrefix}_${Date.now().toString(36)}`;
  }
  return cleaned;
}

export function clampOptionalUrl(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim().slice(0, maxLen);
  return BLUEPRINT_LIMITS.URL_PATTERN.test(trimmed) ? trimmed : '';
}

export function clampHttpStatus(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(599, Math.round(num)));
}

export function normalizeBookFormat(value: unknown): BookFormat {
  const s = typeof value === 'string' ? value.toLowerCase().trim() : '';
  return (ALLOWED_FORMATS as readonly string[]).includes(s) ? (s as BookFormat) : 'unknown';
}

export function normalizeConfidence(value: unknown): VerificationConfidence {
  const s = typeof value === 'string' ? value.toLowerCase().trim() : '';
  return (ALLOWED_CONFIDENCE as readonly string[]).includes(s)
    ? (s as VerificationConfidence)
    : 'none';
}

export function normalizeFormatFilter(value: unknown): BookFormatFilter {
  const s = typeof value === 'string' ? value.toLowerCase().trim() : '';
  return (ALLOWED_FORMAT_FILTERS as readonly string[]).includes(s)
    ? (s as BookFormatFilter)
    : 'any';
}
