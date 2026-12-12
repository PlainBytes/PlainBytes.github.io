import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, posix } from 'node:path';
import { parseManifest, resolveSite, type Manifest, type ProjectEntry, type SiteLink } from './manifest.ts';
import { renderMarkdown, stripReadmeHeader, type LinkContext } from './markdown.ts';
import { toReleases, type Release } from './releases.ts';
import type { Source } from './source.ts';

export type { Release };

export type DocPage = {
  /** Path below /<slug>/docs/, "" for the first page. */
  path: string;
  title: string;
  /** Repo path of the Markdown source. */
  source: string;
  editUrl: string;
};

export type ProjectContent = {
  slug: string;
  repo: string;
  defaultBranch: string;
  fromFallback: boolean;
  manifest: Manifest;
  /** Site-relative URL of the project mark, or null for the PlainBytes logo. */
  markUrl: string | null;
  latest: Release;
  /** Newest first; latest === releases[0]. */
  releases: Release[];
  docs: DocPage[];
  /** The project's own website; projects.yml's `site` wins over the manifest's. */
  site: SiteLink | null;
};

export type ProjectSummary = Pick<ProjectContent, 'slug' | 'repo' | 'manifest' | 'markUrl' | 'latest' | 'site'> & {
  hasDocs: boolean;
  /** URL of the Pagefind bundle the project's own site publishes, for the site search to merge. */
  searchIndex?: string;
};

export type BuildOptions = {
  outDir: string;
  publicDir: string;
  base: string;
  log?: (msg: string) => void;
  /** Finds the search index of a project's site (see search-index.ts); left out, no project gets one. */
  findSearchIndex?: (project: string, siteUrl: string) => Promise<string | null>;
};

function docPagePath(source: string): string {
  return source.replace(/^docs\//, '').replace(/\.md$/i, '');
}

function firstHeading(md: string): string | null {
  return /^#\s+(.+?)\s*#*\s*$/m.exec(md)?.[1] ?? null;
}

async function write(path: string, data: string | Buffer): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, data);
}

export async function buildProjectContent(entry: ProjectEntry, source: Source, opts: BuildOptions): Promise<ProjectContent> {
  const { repo, slug } = entry;
  const log = opts.log ?? (() => {});

  // Newest first by publish date: the API lists by creation, which can differ.
  const releases0 = (await source.releases(repo))
    .filter((r) => !r.draft && !r.prerelease)
    .sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at));
  if (releases0.length === 0) throw new Error(`${repo}: no published releases; the site needs at least one`);
  const tag = releases0[0].tag_name;
  const at = `${repo}@${tag}`;
  const need = async (path: string, what: string): Promise<Buffer> => {
    const buf = await source.file(repo, path, tag);
    if (!buf) throw new Error(`${at}: ${what} not found`);
    return buf;
  };

  // Manifest, else fallback.
  const manifestText = await source.file(repo, 'plainbytes.yml', tag);
  let manifest: Manifest;
  let fromFallback: boolean;
  if (manifestText) {
    manifest = parseManifest(manifestText.toString('utf8'), at);
    fromFallback = false;
    if (entry.fallback) log(`${repo}: manifest found, fallback in projects.yml can be removed`);
  } else if (entry.fallback) {
    manifest = entry.fallback;
    fromFallback = true;
  } else {
    throw new Error(`${at}: no plainbytes.yml and no fallback in projects.yml`);
  }

  // Site link: projects.yml can set it before a release carries it in the manifest.
  const site = resolveSite(entry.site ?? manifest.site);
  const manifestSite = resolveSite(manifest.site);
  if (entry.site && !fromFallback && manifestSite?.url === site?.url && manifestSite?.label === site?.label) {
    log(`${repo}: manifest has the same site, site in projects.yml can be removed`);
  }

  const defaultBranch = await source.defaultBranch(repo);
  const docEntries = (manifest.docs ?? []).map((d) => (typeof d === 'string' ? { path: d } : d));
  const seenPages = new Map<string, string>();
  docEntries.forEach((d, i) => {
    const page = i === 0 ? '' : docPagePath(d.path);
    if (page === 'index') throw new Error(`${at}: docs page ${d.path} maps to the reserved docs landing page; list it first or rename it`);
    const other = seenPages.get(page);
    if (other !== undefined) throw new Error(`${at}: docs pages ${other} and ${d.path} map to the same page /${slug}/docs/${page}`);
    seenPages.set(page, d.path);
  });
  const docRoutes = new Map(docEntries.map((d, i) => [d.path, i === 0 ? `${slug}/docs/` : `${slug}/docs/${docPagePath(d.path)}/`]));
  const images = new Set<string>();
  const render = async (md: string, sourcePath: string): Promise<string> => {
    const ctx: LinkContext = { repo, tag, slug, sourcePath, docRoutes, base: opts.base };
    const out = await renderMarkdown(md, ctx);
    out.images.forEach((i) => images.add(i));
    return out.html;
  };

  const projectDir = join(opts.outDir, slug);

  // README (optional).
  const readme = await source.file(repo, 'README.md', tag);
  await write(join(projectDir, 'readme.html'), readme ? await render(stripReadmeHeader(readme.toString('utf8')), 'README.md') : '');

  // Docs pages, in manifest order.
  const docs: DocPage[] = [];
  for (const [i, d] of docEntries.entries()) {
    const md = (await need(d.path, `docs page ${d.path} listed in plainbytes.yml`)).toString('utf8');
    const path = i === 0 ? '' : docPagePath(d.path);
    docs.push({
      path,
      title: d.title ?? firstHeading(md) ?? posix.basename(d.path, '.md'),
      source: d.path,
      editUrl: `https://github.com/${repo}/edit/${defaultBranch}/${d.path}`,
    });
    await write(join(projectDir, 'docs', `${path || 'index'}.html`), await render(md, d.path));
  }

  // Releases.
  const releases = await toReleases(releases0, repo, (md) => render(md, 'README.md'));

  // Mark.
  let markUrl: string | null = null;
  if (manifest.mark?.startsWith('site:')) markUrl = manifest.mark.slice('site:'.length);
  else if (manifest.mark) {
    images.add(manifest.mark);
    markUrl = `_projects/${slug}/${manifest.mark}`;
  }

  // Images, copied under public/_projects/<slug>/.
  for (const img of images) {
    await write(join(opts.publicDir, '_projects', slug, img), await need(img, `image ${img}`));
  }

  const content: ProjectContent = { slug, repo, defaultBranch, fromFallback, manifest, markUrl, latest: releases[0], releases, docs, site };
  await write(join(projectDir, 'project.json'), JSON.stringify(content, null, 2));
  const n = (c: number, w: string) => `${c} ${w}${c === 1 ? "" : "s"}`;
  log(`${repo}: ${tag}, ${n(releases.length, "release")}, ${n(docs.length, "docs page")}${fromFallback ? ' (fallback metadata)' : ''}`);
  return content;
}

export async function buildAll(entries: ProjectEntry[], source: Source, opts: BuildOptions): Promise<void> {
  await rm(opts.outDir, { recursive: true, force: true });
  await rm(join(opts.publicDir, '_projects'), { recursive: true, force: true });
  const projects: ProjectContent[] = [];
  for (const entry of entries) projects.push(await buildProjectContent(entry, source, opts));
  const find = opts.findSearchIndex;
  const summaries = await Promise.all(projects.map(async (p): Promise<ProjectSummary> => {
    const searchIndex = find && p.site ? await find(p.repo, p.site.url) : null;
    return {
      slug: p.slug, repo: p.repo, manifest: p.manifest, markUrl: p.markUrl, latest: p.latest, site: p.site, hasDocs: p.docs.length > 0,
      ...(searchIndex ? { searchIndex } : {}),
    };
  }));
  await write(join(opts.outDir, 'projects.json'), JSON.stringify(summaries, null, 2));
}
