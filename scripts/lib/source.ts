import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export type RawRelease = {
  tag_name: string;
  name: string | null;
  body: string | null;
  published_at: string;
  html_url: string;
  draft: boolean;
  prerelease: boolean;
};

export interface Source {
  /** All releases, in API order; callers sort by published_at. */
  releases(repo: string): Promise<RawRelease[]>;
  defaultBranch(repo: string): Promise<string>;
  /** File contents at ref, or null when it doesn't exist. */
  file(repo: string, path: string, ref: string): Promise<Buffer | null>;
}

const API = 'https://api.github.com';

export class GitHubSource implements Source {
  private readonly token?: string;
  private readonly fetchImpl: typeof fetch;

  constructor(opts: { token?: string; fetch?: typeof fetch } = {}) {
    this.token = opts.token;
    this.fetchImpl = opts.fetch ?? fetch;
  }

  private headers(accept: string): Record<string, string> {
    const h: Record<string, string> = { Accept: accept, 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'plainbytes-site' };
    if (this.token) h.Authorization = `Bearer ${this.token}`;
    return h;
  }

  private async get(url: string, accept: string, what: string): Promise<Response> {
    const res = await this.fetchImpl(url, { headers: this.headers(accept) });
    if (!res.ok && res.status !== 404) {
      const detail = await res.text().catch(() => '');
      throw new Error(`GitHub ${res.status} for ${what}${detail ? `: ${detail.slice(0, 200)}` : ''}`);
    }
    return res;
  }

  async releases(repo: string): Promise<RawRelease[]> {
    const out: RawRelease[] = [];
    let next: string | null = `${API}/repos/${repo}/releases?per_page=100`;
    while (next) {
      const res = await this.get(next, 'application/vnd.github+json', `${repo} releases`);
      if (res.status === 404) throw new Error(`GitHub 404 for ${repo} releases: repository not found`);
      out.push(...((await res.json()) as RawRelease[]));
      next = /<([^>]+)>;\s*rel="next"/.exec(res.headers.get('link') ?? '')?.[1] ?? null;
    }
    return out;
  }

  async defaultBranch(repo: string): Promise<string> {
    const res = await this.get(`${API}/repos/${repo}`, 'application/vnd.github+json', repo);
    if (res.status === 404) throw new Error(`GitHub 404 for ${repo}: repository not found`);
    return ((await res.json()) as { default_branch: string }).default_branch;
  }

  async file(repo: string, path: string, ref: string): Promise<Buffer | null> {
    const encoded = path.split('/').map(encodeURIComponent).join('/');
    const res = await this.get(`${API}/repos/${repo}/contents/${encoded}?ref=${encodeURIComponent(ref)}`, 'application/vnd.github.raw', `${repo} ${path} at ${ref}`);
    if (res.status === 404) return null;
    return Buffer.from(await res.arrayBuffer());
  }
}

/** Reads a fake repo from disk: <dir>/<name>/releases.json, repo.json, files/<ref>/<path>. */
export class FixtureSource implements Source {
  private readonly dir: string;

  constructor(dir: string) {
    this.dir = dir;
  }

  private repoDir(repo: string): string {
    return join(this.dir, repo.split('/')[1]);
  }

  async releases(repo: string): Promise<RawRelease[]> {
    return JSON.parse(await readFile(join(this.repoDir(repo), 'releases.json'), 'utf8')) as RawRelease[];
  }

  async defaultBranch(repo: string): Promise<string> {
    return (JSON.parse(await readFile(join(this.repoDir(repo), 'repo.json'), 'utf8')) as { default_branch: string }).default_branch;
  }

  async file(repo: string, path: string, ref: string): Promise<Buffer | null> {
    try {
      return await readFile(join(this.repoDir(repo), 'files', ref, path));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e;
    }
  }
}
