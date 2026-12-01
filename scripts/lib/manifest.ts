import { parse } from 'yaml';
import { z } from 'zod';

const PackageSchema = z.strictObject({
  registry: z.enum(['nuget', 'npm']),
  id: z.string().min(1),
});

/** A relative path that stays inside the repo: no leading "/", no "..", no backslashes. */
export function isSafeRelativePath(p: string): boolean {
  return p.length > 0 && !p.startsWith('/') && !p.includes('\\') && !p.split('/').includes('..');
}

const RepoPath = z.string().min(1).refine(isSafeRelativePath, 'path must be relative and stay inside the repo');
const DocPath = RepoPath.refine((p) => /\.md$/i.test(p), 'docs path must point to a .md file');
const MarkPath = z.string().min(1).refine((p) => isSafeRelativePath(p.replace(/^site:/, '')), 'path must be relative and stay inside the repo');

const DocEntrySchema = z.union([
  DocPath,
  z.strictObject({ path: DocPath, title: z.string().min(1).optional() }),
]);

export const ManifestSchema = z.strictObject({
  name: z.string().min(1).describe('Display name'),
  summary: z.string().min(1).describe('One sentence describing the project'),
  language: z.string().min(1).optional(),
  install: z.string().min(1).optional().describe('One shell line'),
  package: PackageSchema.optional(),
  mark: MarkPath.optional().describe('Repo path to a square project mark'),
  docs: z.array(DocEntrySchema).min(1).optional().describe('Docs pages in sidebar order; only these are published'),
});

export type Manifest = z.infer<typeof ManifestSchema>;

const ProjectEntrySchema = z.strictObject({
  repo: z.string().regex(/^[^/\s]+\/[^/\s]+$/, 'expected owner/name'),
  slug: z.string().regex(/^[a-z0-9-]+$/).optional(),
  fallback: ManifestSchema.optional(),
});

export type ProjectEntry = { repo: string; slug: string; fallback?: Manifest };

function issues(error: z.ZodError): string {
  return error.issues.map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}${'keys' in i ? ` (${(i as { keys: string[] }).keys.join(', ')})` : ''}`).join('\n');
}

export function parseManifest(yamlText: string, where: string): Manifest {
  const result = ManifestSchema.safeParse(parse(yamlText));
  if (!result.success) throw new Error(`${where}: invalid plainbytes.yml\n${issues(result.error)}`);
  return result.data;
}

export function defaultSlug(repo: string): string {
  return repo.split('/')[1].toLowerCase().replace(/^plainbytes\./, '').replace(/\./g, '-');
}

export function parseProjectsFile(yamlText: string): ProjectEntry[] {
  const result = z.array(ProjectEntrySchema).safeParse(parse(yamlText));
  if (!result.success) throw new Error(`projects.yml is invalid\n${issues(result.error)}`);
  const seen = new Set<string>();
  return result.data.map((e) => {
    const slug = e.slug ?? defaultSlug(e.repo);
    if (seen.has(slug)) throw new Error(`projects.yml: duplicate slug "${slug}"`);
    seen.add(slug);
    return { repo: e.repo, slug, ...(e.fallback ? { fallback: e.fallback } : {}) };
  });
}

export function packageUrl(p: Manifest['package']): string | null {
  if (!p) return null;
  return p.registry === 'nuget' ? `https://www.nuget.org/packages/${p.id}` : `https://www.npmjs.com/package/${p.id}`;
}
