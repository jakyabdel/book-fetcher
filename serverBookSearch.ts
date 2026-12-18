import { buildCandidateLinks } from './src/utils/linkExtractor.ts';
import type { BookFormat, BookFormatFilter, CandidateLink } from './src/types/books.ts';

export interface CatalogCandidateInput {
  url: string;
  title: string;
  snippet: string;
  format: BookFormat;
}

export interface CatalogSearchResult {
  summary: string;
  links: CandidateLink[];
  sources: {
    gutenberg: number;
    openLibrary: number;
    internetArchive: number;
  };
}

function decodeEntities(text: string): string {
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

function stripTags(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, ' '));
}

function sanitizeSolrTerm(raw: string): string {
  return raw
    .replace(/[+\-&|!(){}[\]^"~*?:\\/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

/**
 * Parses Project Gutenberg search HTML into clean catalog candidate entries.
 */
export function parseGutenbergSearchHtml(
  html: string,
  maxItems = 6
): CatalogCandidateInput[] {
  const results: CatalogCandidateInput[] = [];
  const seenIds = new Set<string>();
  const itemRegex = /<li[^>]*class=["'][^"']*booklink[^"']*["'][^>]*>([\s\S]*?)<\/li>/gi;

  let match: RegExpExecArray | null;
  while ((match = itemRegex.exec(html)) !== null) {
    if (results.length >= maxItems) break;
    const block = match[1];
    const idMatch = /href=["']\/ebooks\/(\d+)["']/i.exec(block);
    if (!idMatch) continue;
    const ebookId = idMatch[1];
    if (seenIds.has(ebookId)) continue;
    seenIds.add(ebookId);

    const titleMatch = /<span[^>]*class=["'][^"']*title[^"']*["'][^>]*>([\s\S]*?)<\/span>/i.exec(block);
    const authorMatch = /<span[^>]*class=["'][^"']*subtitle[^"']*["'][^>]*>([\s\S]*?)<\/span>/i.exec(block);
    const extraMatch = /<span[^>]*class=["'][^"']*extra[^"']*["'][^>]*>([\s\S]*?)<\/span>/i.exec(block);

    const title = titleMatch ? stripTags(titleMatch[1]) : `Project Gutenberg #${ebookId}`;
    const author = authorMatch ? stripTags(authorMatch[1]) : '';
    const extra = extraMatch ? stripTags(extraMatch[1]) : '';

    results.push({
      url: `https://www.gutenberg.org/ebooks/${ebookId}`,
      title: `Project Gutenberg — ${title}`.slice(0, 220),
      snippet: [
        author ? `By ${author}.` : '',
        'Public-domain edition offering free EPUB, TXT, and HTML downloads.',
        extra,
      ]
        .filter(Boolean)
        .join(' ')
        .slice(0, 500),
      format: 'epub',
    });
  }

  return results;
}

export interface OpenLibraryDoc {
  key?: string;
  title?: string;
  author_name?: string[];
  ia?: string[];
  ebook_access?: string;
  public_scan_b?: boolean;
  first_publish_year?: number;
}

/**
 * Parses Open Library search docs, prioritizing publicly readable/downloadable items.
 */
export function parseOpenLibraryDocs(
  docs: OpenLibraryDoc[],
  maxItems = 5
): { candidates: CatalogCandidateInput[]; publicArchiveIds: string[] } {
  const candidates: CatalogCandidateInput[] = [];
  const publicArchiveIds: string[] = [];
  const seenIa = new Set<string>();

  for (const doc of docs) {
    if (candidates.length >= maxItems) break;
    const workKey = typeof doc.key === 'string' && doc.key.startsWith('/works/') ? doc.key : '';
    const title = typeof doc.title === 'string' ? doc.title.trim() : '';
    if (!title) continue;

    const author = Array.isArray(doc.author_name) && doc.author_name[0]
      ? String(doc.author_name[0]).trim()
      : '';
    const year = typeof doc.first_publish_year === 'number' ? String(doc.first_publish_year) : '';
    const isPublic = doc.ebook_access === 'public' || doc.public_scan_b === true;

    if (isPublic && Array.isArray(doc.ia)) {
      for (const iaId of doc.ia.slice(0, 2)) {
        const cleanId = String(iaId).trim();
        if (cleanId && /^[a-zA-Z0-9._-]+$/.test(cleanId) && !seenIa.has(cleanId)) {
          seenIa.add(cleanId);
          publicArchiveIds.push(cleanId);
          if (candidates.length < maxItems) {
            candidates.push({
              url: `https://archive.org/details/${encodeURIComponent(cleanId)}`,
              title: `Internet Archive — ${title}`.slice(0, 220),
              snippet: [
                author ? `By ${author}.` : '',
                year ? `First published ${year}.` : '',
                'Public-access digitized text listed via Open Library.',
              ]
                .filter(Boolean)
                .join(' ')
                .slice(0, 500),
              format: 'unknown',
            });
          }
        }
      }
    }

    if (workKey && candidates.length < maxItems) {
      const accessLabel = isPublic
        ? 'Public-access edition available.'
        : doc.ebook_access === 'borrowable'
          ? 'Digital borrowing catalog record (login usually required).'
          : 'Open Library catalog record.';
      candidates.push({
        url: `https://openlibrary.org${workKey}`,
        title: `Open Library — ${title}`.slice(0, 220),
        snippet: [
          author ? `By ${author}.` : '',
          year ? `(${year})` : '',
          accessLabel,
        ]
          .filter(Boolean)
          .join(' ')
          .slice(0, 500),
        format: 'unknown',
      });
    }
  }

  return { candidates, publicArchiveIds };
}

export interface InternetArchiveDoc {
  identifier?: string;
  title?: string | string[];
  creator?: string | string[];
  format?: string[];
}

/**
 * Parses Internet Archive advanced search docs into candidate entries.
 */
export function parseInternetArchiveDocs(
  docs: InternetArchiveDoc[],
  preferredFormat: BookFormatFilter = 'any',
  maxItems = 5
): { candidates: CatalogCandidateInput[]; identifiers: string[] } {
  const candidates: CatalogCandidateInput[] = [];
  const identifiers: string[] = [];

  for (const doc of docs) {
    if (candidates.length >= maxItems) break;
    const id = typeof doc.identifier === 'string' ? doc.identifier.trim() : '';
    if (!id || !/^[a-zA-Z0-9._-]+$/.test(id)) continue;

    const rawTitle = Array.isArray(doc.title) ? doc.title[0] : doc.title;
    const title = typeof rawTitle === 'string' ? rawTitle.trim() : id;
    const rawCreator = Array.isArray(doc.creator) ? doc.creator[0] : doc.creator;
    const creator = typeof rawCreator === 'string' ? rawCreator.trim() : '';
    const formats = Array.isArray(doc.format) ? doc.format.map((f) => String(f).toLowerCase()) : [];

    const hasPdf = formats.some((f) => f.includes('pdf'));
    const hasEpub = formats.some((f) => f.includes('epub'));
    const hasTxt = formats.some((f) => f.includes('text') || f.includes('djvu'));

    let detected: BookFormat = 'unknown';
    if (preferredFormat === 'pdf' && hasPdf) detected = 'pdf';
    else if (preferredFormat === 'epub' && hasEpub) detected = 'epub';
    else if (preferredFormat === 'txt' && hasTxt) detected = 'txt';
    else if (hasEpub) detected = 'epub';
    else if (hasPdf) detected = 'pdf';
    else if (hasTxt) detected = 'txt';

    const formatList = [hasPdf ? 'PDF' : '', hasEpub ? 'EPUB' : '', hasTxt ? 'TXT' : '']
      .filter(Boolean)
      .join(', ');

    identifiers.push(id);
    candidates.push({
      url: `https://archive.org/details/${encodeURIComponent(id)}`,
      title: `Internet Archive — ${title}`.slice(0, 220),
      snippet: [
        creator ? `By ${creator}.` : '',
        formatList ? `Listed formats: ${formatList}.` : 'Digitized text archive item.',
      ]
        .filter(Boolean)
        .join(' ')
        .slice(0, 500),
      format: detected,
    });
  }

  return { candidates, identifiers };
}

export interface ArchiveFileEntry {
  name?: string;
  format?: string;
  private?: string | boolean;
}

/**
 * Picks the best non-private direct download URL from an Internet Archive metadata files list.
 */
export function pickBestArchiveFileUrl(
  identifier: string,
  files: ArchiveFileEntry[],
  preferredFormat: BookFormatFilter = 'any'
): { url: string; format: BookFormat } | null {
  const usable = files.filter((f) => {
    if (!f.name || typeof f.name !== 'string') return false;
    if (f.private === true || f.private === 'true') return false;
    return /\.(epub|pdf|txt)$/i.test(f.name);
  });

  if (usable.length === 0) return null;

  const score = (name: string): number => {
    const lower = name.toLowerCase();
    if (preferredFormat !== 'any' && lower.endsWith(`.${preferredFormat}`)) return 100;
    if (lower.endsWith('.epub')) return 80;
    if (lower.endsWith('.pdf')) return 70;
    if (lower.endsWith('_djvu.txt')) return 50;
    if (lower.endsWith('.txt')) return 55;
    return 10;
  };

  usable.sort((a, b) => score(b.name ?? '') - score(a.name ?? ''));
  const bestName = usable[0].name ?? '';
  const lower = bestName.toLowerCase();
  const format: BookFormat = lower.endsWith('.epub')
    ? 'epub'
    : lower.endsWith('.pdf')
      ? 'pdf'
      : 'txt';

  return {
    url: `https://archive.org/download/${encodeURIComponent(identifier)}/${bestName
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`,
    format,
  };
}

async function fetchWithTimeout(
  url: string,
  timeoutMs = 7000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'FolioIndex/1.0 (+open-access-book-search)',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function searchGutenberg(
  query: string,
  author: string
): Promise<CatalogCandidateInput[]> {
  const combined = author ? `${query} ${author}` : query;
  const url = `https://www.gutenberg.org/ebooks/search/?query=${encodeURIComponent(combined)}`;
  const res = await fetchWithTimeout(url, 7000);
  if (!res.ok) return [];
  const html = await res.text();
  return parseGutenbergSearchHtml(html, 6);
}

async function searchOpenLibrary(
  query: string,
  author: string
): Promise<{ candidates: CatalogCandidateInput[]; publicArchiveIds: string[] }> {
  const params = new URLSearchParams({
    title: query,
    limit: '6',
    fields: 'key,title,author_name,ia,ebook_access,public_scan_b,first_publish_year',
  });
  if (author) params.set('author', author);
  const res = await fetchWithTimeout(`https://openlibrary.org/search.json?${params.toString()}`, 7000);
  if (!res.ok) return { candidates: [], publicArchiveIds: [] };
  const data = (await res.json()) as { docs?: OpenLibraryDoc[] };
  return parseOpenLibraryDocs(Array.isArray(data.docs) ? data.docs : [], 5);
}

async function searchInternetArchive(
  query: string,
  author: string,
  preferredFormat: BookFormatFilter
): Promise<{ candidates: CatalogCandidateInput[]; identifiers: string[] }> {
  const safeTitle = sanitizeSolrTerm(query);
  if (!safeTitle) return { candidates: [], identifiers: [] };
  const parts = [`title:(${safeTitle})`, 'mediatype:texts'];
  if (author) {
    const safeAuthor = sanitizeSolrTerm(author);
    if (safeAuthor) parts.push(`creator:(${safeAuthor})`);
  }
  const solrQuery = parts.join(' AND ');
  const url =
    `https://archive.org/advancedsearch.php?q=${encodeURIComponent(solrQuery)}` +
    '&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=creator&fl%5B%5D=format' +
    '&sort%5B%5D=downloads+desc&rows=6&page=1&output=json';
  const res = await fetchWithTimeout(url, 7000);
  if (!res.ok) return { candidates: [], identifiers: [] };
  const data = (await res.json()) as {
    response?: { docs?: InternetArchiveDoc[] };
  };
  return parseInternetArchiveDocs(
    Array.isArray(data.response?.docs) ? data.response.docs : [],
    preferredFormat,
    5
  );
}

async function resolveDirectArchiveFile(
  identifier: string,
  preferredFormat: BookFormatFilter
): Promise<CatalogCandidateInput | null> {
  try {
    const res = await fetchWithTimeout(
      `https://archive.org/metadata/${encodeURIComponent(identifier)}/files`,
      4500
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: ArchiveFileEntry[] };
    const picked = pickBestArchiveFileUrl(
      identifier,
      Array.isArray(data.result) ? data.result : [],
      preferredFormat
    );
    if (!picked) return null;
    return {
      url: picked.url,
      title: `Archive.org Direct ${picked.format.toUpperCase()} — ${identifier}`.slice(0, 220),
      snippet: `Direct public ${picked.format.toUpperCase()} file from Internet Archive item "${identifier}".`,
      format: picked.format,
    };
  } catch {
    return null;
  }
}

/**
 * Searches free, no-key public book catalogs in parallel (Project Gutenberg,
 * Open Library, and Internet Archive) with zero AI rate-limit consumption.
 */
export async function searchOpenBookCatalogs(
  query: string,
  author: string,
  preferredFormat: BookFormatFilter
): Promise<CatalogSearchResult> {
  const [pgRes, olRes, iaRes] = await Promise.allSettled([
    searchGutenberg(query, author),
    searchOpenLibrary(query, author),
    searchInternetArchive(query, author, preferredFormat),
  ]);

  const pgLinks = pgRes.status === 'fulfilled' ? pgRes.value : [];
  const olData =
    olRes.status === 'fulfilled'
      ? olRes.value
      : { candidates: [], publicArchiveIds: [] };
  const iaData =
    iaRes.status === 'fulfilled'
      ? iaRes.value
      : { candidates: [], identifiers: [] };

  // Resolve real direct .epub/.pdf/.txt file URLs for top 3 public Internet Archive items
  const archiveIdsToResolve = Array.from(
    new Set([...olData.publicArchiveIds, ...iaData.identifiers])
  ).slice(0, 3);

  const directFileResults = await Promise.all(
    archiveIdsToResolve.map((id) => resolveDirectArchiveFile(id, preferredFormat))
  );
  const directArchiveLinks = directFileResults.filter(
    (item): item is CatalogCandidateInput => item !== null
  );

  // Order: Project Gutenberg + direct Archive files + Archive listings + Open Library catalog
  const combined = [
    ...pgLinks,
    ...directArchiveLinks,
    ...iaData.candidates,
    ...olData.candidates,
  ];

  const links = buildCandidateLinks(combined, query, author, 18);

  const parts: string[] = [];
  if (pgLinks.length > 0) parts.push(`${pgLinks.length} from Project Gutenberg`);
  if (iaData.candidates.length + directArchiveLinks.length > 0) {
    parts.push(`${iaData.candidates.length + directArchiveLinks.length} from Internet Archive`);
  }
  if (olData.candidates.length > 0) parts.push(`${olData.candidates.length} from Open Library`);

  const summary =
    links.length > 0
      ? `Found ${links.length} free catalog links for "${query}" (${parts.join(', ')}). Run AI verification to confirm which sites serve a direct download.`
      : `No open-access catalog entries were found for "${query}". Try a shorter title or remove the author filter.`;

  return {
    summary,
    links,
    sources: {
      gutenberg: pgLinks.length,
      openLibrary: olData.candidates.length,
      internetArchive: iaData.candidates.length + directArchiveLinks.length,
    },
  };
}
