// Pull release data, manifests, docs and images for every project into .content/ and public/_projects/.
// Usage: node scripts/fetch-content.ts [--fixtures]
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildAll } from './lib/build-content.ts';
import { parseProjectsFile } from './lib/manifest.ts';
import { findSearchIndex } from './lib/search-index.ts';
import { FixtureSource, GitHubSource, type Source } from './lib/source.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const fixtures = process.argv.includes('--fixtures');

function githubToken(): string | undefined {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  try {
    return execFileSync('gh', ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || undefined;
  } catch {
    return undefined;
  }
}

async function main(): Promise<void> {
  let source: Source;
  let projectsFile: string;
  if (fixtures) {
    source = new FixtureSource(`${root}scripts/fixtures`);
    projectsFile = `${root}scripts/fixtures/projects.yml`;
  } else {
    const token = githubToken();
    if (!token) console.warn('No GitHub token: using unauthenticated API (60 requests/hour)');
    source = new GitHubSource({ token });
    projectsFile = `${root}projects.yml`;
  }
  const entries = parseProjectsFile(readFileSync(projectsFile, 'utf8'));
  await buildAll(entries, source, {
    outDir: `${root}.content`,
    publicDir: `${root}public`,
    base: process.env.SITE_BASE ?? '/',
    log: (m) => console.log(m),
    // Fixtures stay offline: no project gets a search index.
    findSearchIndex: fixtures ? undefined : (project, siteUrl) =>
      findSearchIndex(project, siteUrl, { origin: process.env.SITE_URL ?? 'https://plainbytes.github.io' }),
  });
  console.log(`Content for ${entries.length} projects written to .content/${fixtures ? ' (fixtures)' : ''}`);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
