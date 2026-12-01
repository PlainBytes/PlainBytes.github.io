import type { RawRelease } from './source.ts';

export type Release = {
  tag: string;
  /** Release name, or null when it just repeats the tag. */
  name: string | null;
  date: string;
  html: string;
  compareUrl: string | null;
  url: string;
};

/** Tidy GitHub's auto-generated release notes into short Markdown. Hand-written notes pass through. */
export function tidyReleaseNotes(body: string | null, repo: string): string {
  if (!body) return '';
  const pr = new RegExp(`^(\\s*[*-]\\s+.*?) by @[\\w-]+(?:\\[bot\\])? in (https://github\\.com/${repo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/pull/(\\d+))\\s*$`);
  const out: string[] = [];
  let skipping = false;
  for (const line of body.replace(/\r\n/g, '\n').split('\n')) {
    if (/^#{1,6}\s+What's Changed\s*$/i.test(line)) continue;
    if (/^#{1,6}\s+New Contributors\s*$/i.test(line)) { skipping = true; continue; }
    if (skipping) {
      if (/^#{1,6}\s/.test(line) || /^\*\*Full Changelog\*\*/.test(line)) skipping = false;
      else continue;
    }
    if (/^\*\*Full Changelog\*\*:/.test(line.trim())) continue;
    const m = pr.exec(line);
    out.push(m ? `${m[1]} ([#${m[3]}](${m[2]}))` : line);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function compareUrl(repo: string, prevTag: string | null, tag: string): string | null {
  if (!prevTag) return null;
  return `https://github.com/${repo}/compare/${encodeURIComponent(prevTag)}...${encodeURIComponent(tag)}`;
}

const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function formatDate(iso: string): string {
  return DATE.format(new Date(iso));
}

export async function toReleases(raw: RawRelease[], repo: string, render: (md: string) => Promise<string>): Promise<Release[]> {
  const published = raw.filter((r) => !r.draft && !r.prerelease);
  return Promise.all(published.map(async (r, i) => {
    const notes = tidyReleaseNotes(r.body, repo);
    return {
      tag: r.tag_name,
      name: r.name && r.name.trim() !== r.tag_name ? r.name.trim() : null,
      date: r.published_at,
      html: notes ? await render(notes) : '<p>No notes for this release.</p>',
      compareUrl: compareUrl(repo, published[i + 1]?.tag_name ?? null, r.tag_name),
      url: r.html_url,
    };
  }));
}
