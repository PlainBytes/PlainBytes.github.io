// Find the Pagefind search index a project's own website publishes, so the site's search can merge it.
// Every PlainBytes site publishes its index at <site root>/pagefind/, but a project's `site` link can point
// below that root (e.g. /PlainBytes.Ui/components/), so walk up the path until pagefind-entry.json answers.

export type SearchIndexOptions = {
  /** Origin of this site, e.g. https://plainbytes.github.io. Only sites on it are probed. */
  origin: string;
  fetch?: typeof fetch;
  /** Per-request timeout. */
  timeoutMs?: number;
  warn?: (msg: string) => void;
};

/**
 * Bundle URLs to try for a site URL, nearest first: the URL's directory, then each parent,
 * never the origin root (that /pagefind/ is this site's own index).
 * Sites on another origin get none: pb-search could merge them with CORS, but we keep to one origin for now.
 */
export function searchIndexCandidates(siteUrl: string, origin: string): string[] {
  let url: URL;
  try {
    url = new URL(siteUrl);
  } catch {
    return [];
  }
  if (url.origin !== new URL(origin).origin) return [];
  const segments = url.pathname.slice(0, url.pathname.lastIndexOf('/') + 1).split('/').filter(Boolean);
  const out: string[] = [];
  for (let i = segments.length; i > 0; i--) out.push(`${url.origin}/${segments.slice(0, i).join('/')}/pagefind/`);
  return out;
}

/**
 * URL of the Pagefind bundle for a project's site, or null when it has none.
 * A network error or timeout warns and gives null: a library site being down must not break the deploy.
 */
export async function findSearchIndex(project: string, siteUrl: string, opts: SearchIndexOptions): Promise<string | null> {
  const fetchImpl = opts.fetch ?? fetch;
  const warn = opts.warn ?? ((m: string) => console.warn(m));
  for (const bundle of searchIndexCandidates(siteUrl, opts.origin)) {
    const entry = `${bundle}pagefind-entry.json`;
    let text: string;
    try {
      const res = await fetchImpl(entry, { signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000) });
      if (!res.ok) {
        await res.body?.cancel();
        continue;
      }
      text = await res.text();
    } catch (e) {
      warn(`${project}: search index not checked, ${entry} failed (${e instanceof Error ? e.message : String(e)}); skipped`);
      return null;
    }
    try {
      JSON.parse(text);
    } catch {
      continue;
    }
    return bundle;
  }
  return null;
}
