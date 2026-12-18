import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { probeBookLink } from './serverProbe.ts';
import type { SiteProbeResult } from './serverProbe.ts';
import { searchOpenBookCatalogs } from './serverBookSearch.ts';
import { extractVerdictsJson } from './serverVerifier.ts';
import type { VerdictRow } from './serverVerifier.ts';
import {
  extractDomain,
  inferFormatFromUrlAndContentType,
  parseSafePublicUrl,
} from './src/utils/urlSafety.ts';
import { selectVerifiedDirectUrl } from './src/utils/linkExtractor.ts';
import {
  BLUEPRINT_LIMITS,
  clampHttpStatus,
  clampText,
  normalizeBookFormat,
  normalizeConfidence,
  normalizeFormatFilter,
} from './src/utils/validation.ts';
import type {
  BookFormat,
  BookFormatFilter,
  VerificationResultPayload,
} from './src/types/books.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is missing');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let nextIdx = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIdx < items.length) {
      const i = nextIdx++;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}

function mapAiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('GEMINI_API_KEY')) {
    return { status: 500, message: 'Server API key is not configured. Check Settings > Secrets.' };
  }
  if (msg.includes('API_KEY_INVALID') || msg.includes('401')) {
    return { status: 400, message: 'API key is invalid. Please check Settings > Secrets.' };
  }
  if (msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
    return { status: 403, message: 'API permission denied. Please verify your key in Settings > Secrets.' };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return { status: 429, message: 'Rate limit reached. Please wait a moment and try again.' };
  }
  return { status: 502, message: `AI service error: ${msg.slice(0, 180)}` };
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

app.post('/api/books/search', async (req: Request, res: Response) => {
  const queryText = clampText(req.body?.query, BLUEPRINT_LIMITS.MAX_QUERY);
  const authorText = clampText(req.body?.author, BLUEPRINT_LIMITS.MAX_AUTHOR_FILTER);
  const formatFilter: BookFormatFilter = normalizeFormatFilter(req.body?.format);

  if (!queryText || queryText.length < 2) {
    res.status(400).json({ error: 'Please enter a book title of at least 2 characters.' });
    return;
  }

  try {
    const result = await searchOpenBookCatalogs(queryText, authorText, formatFilter);
    res.json({
      query: queryText,
      summary: result.summary,
      links: result.links,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(502).json({ error: `Book catalog search failed: ${msg.slice(0, 180)}` });
  }
});

app.post('/api/books/verify', async (req: Request, res: Response) => {
  const queryText = clampText(req.body?.query, BLUEPRINT_LIMITS.MAX_QUERY);
  const authorText = clampText(req.body?.author, BLUEPRINT_LIMITS.MAX_AUTHOR_FILTER);
  const rawItems = Array.isArray(req.body?.links) ? req.body.links : [];

  if (!queryText) {
    res.status(400).json({ error: 'Book query is required.' });
    return;
  }
  if (rawItems.length === 0 || rawItems.length > 20) {
    res.status(400).json({ error: 'Submit between 1 and 20 links per verification request.' });
    return;
  }

  interface CleanCandidate {
    id: string;
    sourceUrl: string;
    sourceTitle: string;
    snippet: string;
    format: BookFormat;
  }

  const candidates: CleanCandidate[] = [];
  for (const item of rawItems) {
    const id = clampText(item?.id, BLUEPRINT_LIMITS.MAX_ID_LEN);
    const parsed = parseSafePublicUrl(String(item?.sourceUrl ?? ''));
    if (!id || !parsed) continue;
    candidates.push({
      id,
      sourceUrl: parsed.toString(),
      sourceTitle:
        clampText(item?.sourceTitle, BLUEPRINT_LIMITS.MAX_SOURCE_TITLE) ||
        extractDomain(parsed.toString()),
      snippet: clampText(item?.snippet, BLUEPRINT_LIMITS.MAX_SNIPPET),
      format: normalizeBookFormat(item?.format),
    });
  }

  if (candidates.length === 0) {
    res.status(400).json({ error: 'No valid public http/https URLs provided.' });
    return;
  }

  try {
    const probes: SiteProbeResult[] = await mapWithConcurrency(candidates, 4, (c) =>
      probeBookLink(c.id, c.sourceUrl)
    );

    const evidence = probes.map((p) => {
      const orig = candidates.find((c) => c.id === p.id);
      return {
        id: p.id,
        sourceUrl: p.sourceUrl,
        finalUrl: p.finalUrl,
        sourceTitle: orig?.sourceTitle ?? '',
        reachable: p.reachable,
        httpStatus: p.httpStatus,
        contentType: p.contentType,
        isDirectFile: p.isDirectFile,
        detectedFormat: p.detectedFormat,
        pageTitle: p.pageTitle,
        excerpt: p.excerpt.slice(0, 700),
        candidateDownloadLinks: p.downloadCandidates.slice(0, 8),
        topCandidateCheck: p.topCandidateCheck,
        probeError: p.error,
      };
    });

    const schema = {
      type: 'object',
      properties: {
        verdicts: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              status: {
                type: 'string',
                enum: ['verified', 'partial', 'rejected', 'unreachable'],
              },
              verifiedBookMatch: { type: 'boolean' },
              isDirectDownload: { type: 'boolean' },
              requiresAuthOrPaywall: { type: 'boolean' },
              directDownloadUrl: { type: 'string' },
              format: {
                type: 'string',
                enum: ['pdf', 'epub', 'mobi', 'txt', 'html', 'audio', 'multiple', 'unknown'],
              },
              confidence: {
                type: 'string',
                enum: ['high', 'medium', 'low', 'none'],
              },
              verificationNote: { type: 'string' },
            },
            required: [
              'id',
              'status',
              'verifiedBookMatch',
              'isDirectDownload',
              'requiresAuthOrPaywall',
              'directDownloadUrl',
              'format',
              'confidence',
              'verificationNote',
            ],
          },
        },
      },
      required: ['verdicts'],
    };

    const instructions = [
      'Verify whether each probed webpage genuinely hosts the requested book with a free direct download.',
      'Set status="verified" only if reachable (HTTP 200-399), book matches, no login/purchase is required, and either isDirectFile is true or candidateDownloadLinks contains a direct file URL (.pdf, .epub, .mobi, .txt).',
      'Copy directDownloadUrl verbatim from finalUrl, sourceUrl, or candidateDownloadLinks. Never invent URLs.',
      'Set status="partial" if the book matches the page without a confirmed direct free file download (or requires login/borrowing).',
      'Set status="unreachable" if the probe failed or returned 403/5xx/timeout.',
      'Set status="rejected" if unrelated, a store page, or 404.',
      'Keep verificationNote concise and factual (under 160 chars).',
    ].join('\n');

    const ai = getAiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: instructions,
      input: JSON.stringify({
        requestedBook: queryText,
        requestedAuthor: authorText || null,
        probedSites: evidence,
      }),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    const verdictRows: VerdictRow[] = extractVerdictsJson(interaction.output_text ?? '');

    const byId = new Map<string, VerdictRow>();
    for (const row of verdictRows) {
      if (typeof row?.id === 'string') {
        byId.set(row.id, row);
      }
    }

    const results: VerificationResultPayload[] = probes.map((probe) => {
      const allowlist = [
        probe.finalUrl,
        probe.sourceUrl,
        ...probe.downloadCandidates.map((d) => d.url),
      ];
      const v = byId.get(probe.id);
      const rawStatus = typeof v?.status === 'string' ? v.status : '';
      let status: VerificationResultPayload['status'] =
        rawStatus === 'verified' ||
        rawStatus === 'partial' ||
        rawStatus === 'rejected' ||
        rawStatus === 'unreachable'
          ? rawStatus
          : !probe.reachable
            ? 'unreachable'
            : probe.isDirectFile
              ? 'verified'
              : 'partial';

      const verifiedBookMatch = Boolean(v?.verifiedBookMatch);
      const isDirectDownload = Boolean(v?.isDirectDownload);
      const requiresAuthOrPaywall = Boolean(v?.requiresAuthOrPaywall);
      let directDownloadUrl = selectVerifiedDirectUrl(
        typeof v?.directDownloadUrl === 'string' ? v.directDownloadUrl : '',
        allowlist
      );

      if (status === 'verified') {
        if (
          !probe.reachable ||
          probe.httpStatus >= 400 ||
          requiresAuthOrPaywall ||
          !verifiedBookMatch ||
          !isDirectDownload
        ) {
          status = probe.reachable ? 'partial' : 'unreachable';
          directDownloadUrl = '';
        } else if (!directDownloadUrl && probe.isDirectFile) {
          directDownloadUrl = probe.finalUrl;
        } else if (!directDownloadUrl) {
          status = 'partial';
        }
      } else {
        directDownloadUrl = '';
      }

      const fmt = normalizeBookFormat(v?.format);
      const urlDerivedFmt = directDownloadUrl
        ? inferFormatFromUrlAndContentType(
            directDownloadUrl,
            probe.contentType,
            probe.contentDisposition
          )
        : 'unknown';
      const resolvedFormat: BookFormat =
        urlDerivedFmt !== 'unknown' && urlDerivedFmt !== 'html'
          ? urlDerivedFmt
          : fmt !== 'unknown' && fmt !== 'multiple'
            ? fmt
            : probe.detectedFormat !== 'unknown'
              ? probe.detectedFormat
              : fmt;

      const fallbackNote = !probe.reachable
        ? probe.error || `Unreachable (HTTP ${probe.httpStatus || 'timeout'}).`
        : status === 'verified'
          ? `Direct ${resolvedFormat.toUpperCase()} download confirmed (HTTP ${probe.httpStatus}).`
          : status === 'partial'
            ? 'Book matched on page, but no free direct file URL was confirmed.'
            : 'No free downloadable copy confirmed on this site.';

      return {
        id: probe.id,
        status,
        directDownloadUrl: directDownloadUrl.slice(0, BLUEPRINT_LIMITS.MAX_URL),
        verifiedBookMatch,
        isDirectDownload: Boolean(directDownloadUrl),
        requiresAuthOrPaywall,
        httpStatus: clampHttpStatus(probe.httpStatus),
        contentType: clampText(probe.contentType, BLUEPRINT_LIMITS.MAX_CONTENT_TYPE),
        confidence: normalizeConfidence(v?.confidence ?? (status === 'verified' ? 'medium' : 'low')),
        verificationNote: clampText(v?.verificationNote, BLUEPRINT_LIMITS.MAX_NOTE) || fallbackNote,
        format: resolvedFormat,
      };
    });

    res.json({ results, checkedAt: new Date().toISOString() });
  } catch (err) {
    const info = mapAiError(err);
    res.status(info.status).json({ error: info.message });
  }
});

async function start() {
  if (!IS_PROD) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Folio Index server listening on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
