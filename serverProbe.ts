import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import {
  inferFormatFromUrlAndContentType,
  isDirectFileContentType,
  isPrivateOrBlockedIp,
  parseSafePublicUrl,
} from './src/utils/urlSafety.ts';
import {
  extractDownloadCandidatesFromHtml,
  extractHtmlTextExcerpt,
  extractHtmlTitle,
} from './src/utils/linkExtractor.ts';
import type { ExtractedDownloadCandidate } from './src/utils/linkExtractor.ts';
import type { BookFormat } from './src/types/books.ts';

async function resolvePublicAddress(targetUrl: URL): Promise<string | null> {
  const host = targetUrl.hostname.replace(/^\[|\]$/g, '');
  if (!host || isPrivateOrBlockedIp(host)) return null;

  try {
    const entries = await dns.lookup(host, { all: true, verbatim: true });
    if (!entries || entries.length === 0) return null;
    for (const entry of entries) {
      if (isPrivateOrBlockedIp(entry.address)) return null;
    }
    return entries[0].address;
  } catch {
    return null;
  }
}

interface HttpSnapshot {
  status: number;
  contentType: string;
  contentDisposition: string;
  location: string;
  bodyText: string;
}

function requestPinned(
  targetUrl: URL,
  pinnedIp: string,
  method: 'GET' | 'HEAD',
  timeoutMs: number,
  maxBytes: number
): Promise<HttpSnapshot> {
  return new Promise((resolve, reject) => {
    const isHttps = targetUrl.protocol === 'https:';
    const transport = isHttps ? https : http;
    const isIpv6 = pinnedIp.includes(':');
    const port = targetUrl.port ? Number(targetUrl.port) : isHttps ? 443 : 80;

    const req = transport.request(
      {
        protocol: targetUrl.protocol,
        hostname: isIpv6 ? `[${pinnedIp}]` : pinnedIp,
        port,
        path: `${targetUrl.pathname}${targetUrl.search}`,
        method,
        servername: isHttps ? targetUrl.hostname : undefined,
        headers: {
          Host: targetUrl.host,
          'User-Agent': 'FolioIndexLinkChecker/1.0',
          Accept: 'text/html,application/pdf,application/epub+zip,text/plain;q=0.9,*/*;q=0.5',
          ...(method === 'GET' ? { Range: `bytes=0-${maxBytes - 1}` } : {}),
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const contentType = String(res.headers['content-type'] ?? '');
        const contentDisposition = String(res.headers['content-disposition'] ?? '');
        const location = String(res.headers['location'] ?? '');

        if (
          method === 'HEAD' ||
          (status >= 300 && status < 400) ||
          isDirectFileContentType(contentType, contentDisposition)
        ) {
          res.resume();
          req.destroy();
          resolve({ status, contentType, contentDisposition, location, bodyText: '' });
          return;
        }

        const chunks: Buffer[] = [];
        let bytes = 0;
        let done = false;

        const finish = () => {
          if (done) return;
          done = true;
          resolve({
            status,
            contentType,
            contentDisposition,
            location,
            bodyText: Buffer.concat(chunks).toString('utf8'),
          });
        };

        res.on('data', (chunk: Buffer) => {
          chunks.push(chunk);
          bytes += chunk.length;
          if (bytes >= maxBytes) {
            res.destroy();
            finish();
          }
        });
        res.on('end', finish);
        res.on('error', finish);
      }
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error('Request timed out'));
    });
    req.on('error', (err) => reject(err));
    req.end();
  });
}

export interface SiteProbeResult {
  id: string;
  sourceUrl: string;
  finalUrl: string;
  reachable: boolean;
  httpStatus: number;
  contentType: string;
  contentDisposition: string;
  isDirectFile: boolean;
  detectedFormat: BookFormat;
  pageTitle: string;
  excerpt: string;
  downloadCandidates: ExtractedDownloadCandidate[];
  topCandidateCheck: {
    url: string;
    httpStatus: number;
    contentType: string;
    isDirectFile: boolean;
  } | null;
  error: string;
}

export async function probeBookLink(
  id: string,
  rawUrl: string,
  maxRedirects = 4,
  timeoutMs = 7000
): Promise<SiteProbeResult> {
  const result: SiteProbeResult = {
    id,
    sourceUrl: rawUrl,
    finalUrl: rawUrl,
    reachable: false,
    httpStatus: 0,
    contentType: '',
    contentDisposition: '',
    isDirectFile: false,
    detectedFormat: inferFormatFromUrlAndContentType(rawUrl),
    pageTitle: '',
    excerpt: '',
    downloadCandidates: [],
    topCandidateCheck: null,
    error: '',
  };

  let current = parseSafePublicUrl(rawUrl);
  if (!current) {
    result.error = 'Blocked or invalid URL';
    return result;
  }

  let snap: HttpSnapshot | null = null;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const pinnedIp = await resolvePublicAddress(current);
    if (!pinnedIp) {
      result.error = 'Host did not resolve to a public address';
      return result;
    }

    try {
      snap = await requestPinned(current, pinnedIp, 'GET', timeoutMs, 65536);
    } catch (err) {
      result.error = err instanceof Error ? err.message : 'Network error';
      return result;
    }

    result.finalUrl = current.toString();
    result.httpStatus = snap.status;

    if (snap.status >= 300 && snap.status < 400 && snap.location) {
      if (hop === maxRedirects) {
        result.error = 'Too many redirects';
        return result;
      }
      let nextUrlStr: string;
      try {
        nextUrlStr = new URL(snap.location, current.toString()).toString();
      } catch {
        result.error = 'Invalid redirect target';
        return result;
      }
      const nextParsed = parseSafePublicUrl(nextUrlStr);
      if (!nextParsed) {
        result.error = 'Redirect target blocked';
        return result;
      }
      current = nextParsed;
      continue;
    }
    break;
  }

  if (!snap) return result;

  result.reachable = snap.status >= 200 && snap.status < 500;
  result.contentType = snap.contentType.split(';')[0].trim().slice(0, 160);
  result.contentDisposition = snap.contentDisposition.slice(0, 200);
  result.isDirectFile =
    snap.status >= 200 &&
    snap.status < 300 &&
    isDirectFileContentType(result.contentType, result.contentDisposition);
  result.detectedFormat = inferFormatFromUrlAndContentType(
    result.finalUrl,
    result.contentType,
    result.contentDisposition
  );

  if (snap.bodyText && result.contentType.toLowerCase().includes('html')) {
    result.pageTitle = extractHtmlTitle(snap.bodyText);
    result.excerpt = extractHtmlTextExcerpt(snap.bodyText, 1200);
    result.downloadCandidates = extractDownloadCandidatesFromHtml(
      snap.bodyText,
      result.finalUrl,
      10
    );

    const topFile = result.downloadCandidates.find(
      (c) => c.format !== 'html' && c.format !== 'unknown'
    );
    if (topFile) {
      const candidateUrl = parseSafePublicUrl(topFile.url);
      if (candidateUrl) {
        const pinnedIp = await resolvePublicAddress(candidateUrl);
        if (pinnedIp) {
          try {
            const check = await requestPinned(candidateUrl, pinnedIp, 'HEAD', 4500, 512);
            const cType = check.contentType.split(';')[0].trim();
            result.topCandidateCheck = {
              url: topFile.url,
              httpStatus: check.status,
              contentType: cType,
              isDirectFile:
                check.status >= 200 &&
                check.status < 400 &&
                (isDirectFileContentType(cType, check.contentDisposition) ||
                  check.status === 301 ||
                  check.status === 302),
            };
          } catch {
            // Optional secondary check; keep candidate list intact
          }
        }
      }
    }
  }

  return result;
}
