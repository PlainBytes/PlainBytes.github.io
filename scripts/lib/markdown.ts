import { posix } from 'node:path';
import type { Element, Root } from 'hast';
import rehypeShiki from '@shikijs/rehype';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import rehypeSlug from 'rehype-slug';
import rehypeStringify from 'rehype-stringify';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import { unified } from 'unified';
import { visit } from 'unist-util-visit';
import { url } from '../../src/lib/url.ts';

export type LinkContext = {
  repo: string;
  tag: string;
  slug: string;
  /** Repo path of the file being rendered, e.g. "docs/guides/advanced.md". */
  sourcePath: string;
  /** Repo path of each listed doc → site path, e.g. "docs/getting-started.md" → "demo/docs/getting-started/". */
  docRoutes: Map<string, string>;
  base: string;
};

/** GitHub-like sanitising: raw HTML from READMEs, docs and release notes (PR titles) is untrusted. */
const schema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), 'picture', 'source'],
  attributes: {
    ...defaultSchema.attributes,
    img: [...(defaultSchema.attributes?.img ?? []), 'srcSet', 'width', 'height', 'align', 'loading'],
    source: ['srcSet', 'media', 'type', 'width', 'height'],
    p: [...(defaultSchema.attributes?.p ?? []), 'align'],
    div: [...(defaultSchema.attributes?.div ?? []), 'align'],
  },
};

const EXTERNAL = /^([a-z][a-z0-9+.-]*:|\/\/|#)/i;

/** Resolve a relative reference against the source file; returns null for links left as they are. */
function resolve(ref: string, sourcePath: string): { path: string; suffix: string } | null {
  if (!ref || EXTERNAL.test(ref)) return null;
  const cut = ref.search(/[?#]/);
  const raw = cut === -1 ? ref : ref.slice(0, cut);
  const suffix = cut === -1 ? '' : ref.slice(cut);
  if (!raw) return null;
  let path = raw.startsWith('/') ? raw.slice(1) : posix.join(posix.dirname(sourcePath), raw);
  path = posix.normalize(path).replace(/^(\.\.\/)+/, '');
  return { path: decodeURI(path), suffix };
}

function rewriteLinks(ctx: LinkContext, images: Set<string>) {
  const asset = (ref: string): string => {
    const r = resolve(ref, ctx.sourcePath);
    if (!r) return ref;
    images.add(r.path);
    return url(`_projects/${ctx.slug}/${r.path}`, ctx.base);
  };
  const link = (ref: string): string => {
    const r = resolve(ref, ctx.sourcePath);
    if (!r) return ref;
    const route = ctx.docRoutes.get(r.path);
    if (route !== undefined) return url(route, ctx.base) + r.suffix;
    return `https://github.com/${ctx.repo}/blob/${encodeURIComponent(ctx.tag)}/${r.path}${r.suffix}`;
  };
  const srcset = (value: string): string =>
    value.split(',').map((part) => {
      const [ref, ...descriptors] = part.trim().split(/\s+/);
      return [asset(ref), ...descriptors].join(' ');
    }).join(', ');

  return (tree: Root) => {
    visit(tree, 'element', (node: Element) => {
      const p = node.properties;
      if (node.tagName === 'a' && typeof p.href === 'string') p.href = link(p.href);
      if ((node.tagName === 'img' || node.tagName === 'source') && typeof p.src === 'string') p.src = asset(p.src);
      if ((node.tagName === 'img' || node.tagName === 'source') && p.srcSet !== undefined) {
        const value = Array.isArray(p.srcSet) ? p.srcSet.join(', ') : String(p.srcSet);
        p.srcSet = srcset(value);
      }
    });
  };
}

export async function renderMarkdown(md: string, ctx: LinkContext): Promise<{ html: string; images: string[] }> {
  const images = new Set<string>();
  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRaw)
    .use(rehypeSanitize, schema)
    .use(rehypeSlug)
    .use(() => rewriteLinks(ctx, images))
    .use(rehypeShiki, { themes: { light: 'github-light', dark: 'github-dark' }, defaultColor: false, fallbackLanguage: 'text' })
    .use(rehypeStringify)
    .process(md);
  return { html: String(file), images: [...images] };
}

const BADGE_LINE = /^(\s*(\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)|!\[[^\]]*\]\([^)]*\))\s*)+$/;

/** Drop a leading "# Title" and the badge-only lines and blank lines right after it. */
export function stripReadmeHeader(md: string): string {
  const lines = md.split('\n');
  if (!/^#\s/.test(lines[0] ?? '')) return md;
  let i = 1;
  while (i < lines.length && (lines[i].trim() === '' || BADGE_LINE.test(lines[i]))) i++;
  return lines.slice(i).join('\n');
}
