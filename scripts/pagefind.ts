// Indexes the built site with Pagefind, writing the bundle to dist/pagefind/.
// Page URLs in the index are relative to dist/ (e.g. /demo/docs/), so they carry no base path:
// the search box adds it as baseUrl. Pagefind has no dev server mode, so `astro dev` has no index.
import { fileURLToPath } from 'node:url';
import * as pagefind from 'pagefind';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));

function fail(errors: string[]): never {
  console.error(`pagefind: ${errors.join('\n')}`);
  process.exit(1);
}

const { index, errors } = await pagefind.createIndex();
if (!index) fail(errors);
const added = await index.addDirectory({ path: dist });
if (added.errors.length) fail(added.errors);
const written = await index.writeFiles({ outputPath: `${dist}pagefind` });
if (written.errors.length) fail(written.errors);
await pagefind.close();
// added.page_count counts every HTML file scanned, not the pages indexed, so it is not reported.
console.log(`wrote the Pagefind index to ${written.outputPath}`);
