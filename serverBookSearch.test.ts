import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseGutenbergSearchHtml,
  parseInternetArchiveDocs,
  parseOpenLibraryDocs,
  pickBestArchiveFileUrl,
} from './serverBookSearch.ts';

test('parseGutenbergSearchHtml extracts ebook IDs, titles, and authors cleanly', () => {
  const html = `
    <ul>
      <li class="booklink">
        <a class="link" href="/ebooks/84">
          <span class="title">Frankenstein; Or, The Modern Prometheus</span>
          <span class="subtitle">Mary Wollstonecraft Shelley</span>
          <span class="extra">12345 downloads</span>
        </a>
      </li>
      <li class="booklink">
        <a class="link" href="/ebooks/84">Duplicate</a>
      </li>
    </ul>
  `;
  const items = parseGutenbergSearchHtml(html, 5);
  assert.equal(items.length, 1);
  assert.equal(items[0].url, 'https://www.gutenberg.org/ebooks/84');
  assert.match(items[0].title, /Frankenstein/);
  assert.equal(items[0].format, 'epub');
});

test('parseOpenLibraryDocs extracts public Internet Archive IDs and work records', () => {
  const { candidates, publicArchiveIds } = parseOpenLibraryDocs([
    {
      key: '/works/OL450063W',
      title: 'Frankenstein',
      author_name: ['Mary Shelley'],
      ia: ['frankensteinormo00shel_8'],
      ebook_access: 'public',
      public_scan_b: true,
      first_publish_year: 1818,
    },
  ]);
  assert.deepEqual(publicArchiveIds, ['frankensteinormo00shel_8']);
  assert.equal(candidates.length, 2);
  assert.equal(candidates[0].url, 'https://archive.org/details/frankensteinormo00shel_8');
  assert.equal(candidates[1].url, 'https://openlibrary.org/works/OL450063W');
});

test('parseInternetArchiveDocs infers preferred formats safely', () => {
  const { candidates, identifiers } = parseInternetArchiveDocs(
    [
      {
        identifier: 'meditations_marcus',
        title: 'Meditations',
        creator: 'Marcus Aurelius',
        format: ['Text PDF', 'EPUB'],
      },
    ],
    'pdf'
  );
  assert.deepEqual(identifiers, ['meditations_marcus']);
  assert.equal(candidates[0].format, 'pdf');
  assert.equal(candidates[0].url, 'https://archive.org/details/meditations_marcus');
});

test('pickBestArchiveFileUrl skips private files and honors preferred format', () => {
  const picked = pickBestArchiveFileUrl(
    'sample_book',
    [
      { name: 'locked.epub', private: 'true' },
      { name: 'sample_book.epub', private: false },
      { name: 'sample_book.pdf' },
    ],
    'pdf'
  );
  assert.deepEqual(picked, {
    url: 'https://archive.org/download/sample_book/sample_book.pdf',
    format: 'pdf',
  });
});
