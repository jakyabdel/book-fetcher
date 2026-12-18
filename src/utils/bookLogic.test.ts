import test from 'node:test';
import assert from 'node:assert/strict';
import {
  inferFormatFromUrlAndContentType,
  isDirectFileContentType,
  isPrivateOrBlockedIp,
  parseSafePublicUrl,
  sanitizeHref,
} from './urlSafety.ts';
import {
  buildCandidateLinks,
  extractDownloadCandidatesFromHtml,
  extractHtmlTitle,
  filterAndSortLinks,
  formatLinksAsMarkdown,
  selectVerifiedDirectUrl,
} from './linkExtractor.ts';
import type { BookLinkRecord } from '../types/books.ts';

test('SSRF guard blocks loopback, private, metadata, and dangerous schemes', () => {
  assert.equal(isPrivateOrBlockedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrBlockedIp('10.0.0.5'), true);
  assert.equal(isPrivateOrBlockedIp('172.16.4.1'), true);
  assert.equal(isPrivateOrBlockedIp('192.168.1.10'), true);
  assert.equal(isPrivateOrBlockedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrBlockedIp('::1'), true);
  assert.equal(isPrivateOrBlockedIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrBlockedIp('93.184.216.34'), false);

  assert.equal(parseSafePublicUrl('javascript:alert(1)'), null);
  assert.equal(parseSafePublicUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(parseSafePublicUrl('http://localhost:3000/api'), null);
  assert.equal(parseSafePublicUrl('http://metadata.google.internal/computeMetadata/v1/'), null);
  assert.equal(parseSafePublicUrl('https://user:pass@gutenberg.org/ebooks/84'), null);
  assert.equal(sanitizeHref('https://www.gutenberg.org/ebooks/84'), 'https://www.gutenberg.org/ebooks/84');
});

test('format detection infers PDF, EPUB, TXT, and direct file headers accurately', () => {
  assert.equal(
    inferFormatFromUrlAndContentType('https://example.org/book/file.pdf'),
    'pdf'
  );
  assert.equal(
    inferFormatFromUrlAndContentType('https://example.org/download?id=1', 'application/epub+zip'),
    'epub'
  );
  assert.equal(
    inferFormatFromUrlAndContentType('https://example.org/download?id=2', 'application/octet-stream', 'attachment; filename="book.txt"'),
    'txt'
  );
  assert.equal(isDirectFileContentType('application/pdf'), true);
  assert.equal(isDirectFileContentType('text/html; charset=utf-8'), false);
  assert.equal(isDirectFileContentType('text/html', 'attachment; filename="book.html"'), true);
});

test('HTML extraction captures title and prioritizes direct download links', () => {
  const html = `
    <html>
      <head><title>Frankenstein by Mary Shelley - Free Ebook</title></head>
      <body>
        <a href="/about">About</a>
        <a href="/login">Sign In</a>
        <a href="/ebooks/84">Read Page</a>
        <a href="/cache/epub/84/pg84-images.epub">EPUB3 (with images)</a>
        <a href="https://example.org/files/frankenstein.pdf">Download PDF</a>
      </body>
    </html>
  `;
  assert.equal(extractHtmlTitle(html), 'Frankenstein by Mary Shelley - Free Ebook');
  const candidates = extractDownloadCandidatesFromHtml(html, 'https://www.gutenberg.org/ebooks/84');
  assert.equal(candidates.length, 2);
  assert.equal(candidates[0].url, 'https://www.gutenberg.org/cache/epub/84/pg84-images.epub');
  assert.equal(candidates[0].format, 'epub');
  assert.equal(candidates[1].url, 'https://example.org/files/frankenstein.pdf');
  assert.equal(candidates[1].format, 'pdf');
});

test('buildCandidateLinks deduplicates URLs and ignores invalid entries', () => {
  const list = buildCandidateLinks(
    [
      { url: 'https://www.gutenberg.org/ebooks/84/', title: 'Gutenberg' },
      { url: 'https://www.gutenberg.org/ebooks/84#top', title: 'Duplicate' },
      { url: 'javascript:void(0)', title: 'Bad' },
      { url: 'https://standardebooks.org/ebooks/mary-shelley/frankenstein', title: 'Standard Ebooks' },
    ],
    'Frankenstein',
    'Mary Shelley'
  );
  assert.equal(list.length, 2);
  assert.equal(list[0].domain, 'gutenberg.org');
  assert.equal(list[1].domain, 'standardebooks.org');
});

test('selectVerifiedDirectUrl blocks hallucinated URLs not in probe allowlist', () => {
  const allowlist = [
    'https://www.gutenberg.org/ebooks/84',
    'https://www.gutenberg.org/cache/epub/84/pg84.epub',
  ];
  assert.equal(
    selectVerifiedDirectUrl('https://www.gutenberg.org/cache/epub/84/pg84.epub', allowlist),
    'https://www.gutenberg.org/cache/epub/84/pg84.epub'
  );
  assert.equal(
    selectVerifiedDirectUrl('https://evil.example.com/fake.pdf', allowlist),
    ''
  );
});

test('filterAndSortLinks and markdown export return clean verified downloads', () => {
  const make = (overrides: Partial<BookLinkRecord>): BookLinkRecord => ({
    id: 'l1',
    ownerId: 'u1',
    searchId: 's1',
    bookTitle: 'Frankenstein',
    author: 'Mary Shelley',
    sourceTitle: 'Source',
    sourceUrl: 'https://example.org/book',
    domain: 'example.org',
    snippet: '',
    format: 'epub',
    status: 'verified',
    directDownloadUrl: 'https://example.org/book.epub',
    verifiedBookMatch: true,
    isDirectDownload: true,
    requiresAuthOrPaywall: false,
    httpStatus: 200,
    contentType: 'application/epub+zip',
    confidence: 'high',
    verificationNote: 'Direct EPUB verified.',
    createdAtMs: 1000,
    updatedAtMs: 2000,
    ...overrides,
  });

  const links = [
    make({ id: 'a', status: 'rejected', directDownloadUrl: '', format: 'pdf', confidence: 'none' }),
    make({ id: 'b', status: 'verified', domain: 'gutenberg.org', format: 'epub', confidence: 'high' }),
    make({ id: 'c', status: 'partial', directDownloadUrl: '', format: 'html', confidence: 'medium' }),
  ];

  const verifiedOnly = filterAndSortLinks(links, { onlyVerified: true });
  assert.equal(verifiedOnly.length, 1);
  assert.equal(verifiedOnly[0].id, 'b');

  const md = formatLinksAsMarkdown(links);
  assert.match(md, /gutenberg\.org/);
  assert.doesNotMatch(md, /rejected/);
});
