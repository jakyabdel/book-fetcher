import type { BookFormat } from '../types/books.ts';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
  '0.0.0.0',
  '::1',
  '[::1]',
]);

/**
 * Checks whether an IPv4 or IPv6 literal falls inside a private, loopback,
 * link-local, multicast, or cloud-metadata address range.
 */
export function isPrivateOrBlockedIp(rawIp: string): boolean {
  const ip = rawIp.replace(/^\[|\]$/g, '').trim().toLowerCase();
  if (!ip) return true;

  // Handle IPv4-mapped IPv6 addresses such as ::ffff:127.0.0.1
  if (ip.startsWith('::ffff:')) {
    const mapped = ip.slice('::ffff:'.length);
    if (mapped.includes('.')) {
      return isPrivateOrBlockedIp(mapped);
    }
  }

  // IPv4 checks
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    const c = Number(ipv4Match[3]);
    const d = Number(ipv4Match[4]);
    if (a > 255 || b > 255 || c > 255 || d > 255) return true;

    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
    if (a >= 224) return true; // multicast & reserved
    return false;
  }

  // IPv6 checks
  if (ip.includes(':')) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // unique local fc00::/7
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
      return true; // link-local fe80::/10
    }
    if (ip.startsWith('ff')) return true; // multicast
    return false;
  }

  return false;
}

/**
 * Validates that a URL is a safe public http/https URL (blocking javascript:,
 * data:, credentials in URL, loopback, local hostnames, and private IP literals).
 */
export function parseSafePublicUrl(rawUrl: string): URL | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 1000) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }
  if (parsed.username || parsed.password) {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || BLOCKED_HOSTNAMES.has(host)) return null;
  if (host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.localhost')) {
    return null;
  }
  if (isPrivateOrBlockedIp(host)) return null;

  return parsed;
}

/**
 * Safe URL sanitizer for rendering clickable href attributes in the UI.
 */
export function sanitizeHref(rawUrl: string): string | null {
  const parsed = parseSafePublicUrl(rawUrl);
  return parsed ? parsed.toString() : null;
}

export function extractDomain(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.replace(/^www\./i, '').slice(0, 160);
  } catch {
    return 'unknown';
  }
}

export function normalizeUrlKey(rawUrl: string): string {
  const parsed = parseSafePublicUrl(rawUrl);
  if (!parsed) return '';
  parsed.hash = '';
  const path = parsed.pathname.length > 1 ? parsed.pathname.replace(/\/+$/, '') : parsed.pathname;
  return `${parsed.protocol}//${parsed.hostname.toLowerCase()}${path}${parsed.search}`;
}

export function inferFormatFromUrlAndContentType(
  rawUrl: string,
  contentType = '',
  contentDisposition = ''
): BookFormat {
  const ct = contentType.toLowerCase();
  const cd = contentDisposition.toLowerCase();
  const urlLower = rawUrl.toLowerCase();

  if (ct.includes('application/pdf') || cd.includes('.pdf') || /\.pdf(\?|$|#)/.test(urlLower)) {
    return 'pdf';
  }
  if (
    ct.includes('application/epub+zip') ||
    cd.includes('.epub') ||
    /\.epub(\?|$|#)/.test(urlLower) ||
    /\.epub3?(\.|$|\?|#)/.test(urlLower)
  ) {
    return 'epub';
  }
  if (
    ct.includes('mobipocket') ||
    ct.includes('x-mobipocket') ||
    cd.includes('.mobi') ||
    /\.mobi(\?|$|#)/.test(urlLower) ||
    /\.azw3?(\?|$|#)/.test(urlLower)
  ) {
    return 'mobi';
  }
  if (ct.includes('text/plain') || cd.includes('.txt') || /\.txt(\?|$|#)/.test(urlLower)) {
    return 'txt';
  }
  if (
    ct.includes('audio/') ||
    /\.(mp3|m4b|ogg|zip)(\?|$|#)/.test(urlLower) && (urlLower.includes('audio') || urlLower.includes('librivox'))
  ) {
    return 'audio';
  }
  if (ct.includes('text/html') || /\.html?(\?|$|#)/.test(urlLower)) {
    return 'html';
  }

  return 'unknown';
}

export function isDirectFileContentType(contentType: string, contentDisposition = ''): boolean {
  const ct = contentType.toLowerCase();
  const cd = contentDisposition.toLowerCase();
  if (cd.includes('attachment')) return true;
  return (
    ct.includes('application/pdf') ||
    ct.includes('application/epub+zip') ||
    ct.includes('application/x-mobipocket-ebook') ||
    ct.includes('application/octet-stream') ||
    ct.includes('application/zip') ||
    (ct.includes('text/plain') && !ct.includes('robots'))
  );
}
