import type { ProjectSummary } from './content.ts';

/** The other sites' Pagefind bundles for the search box's data-merge, space-separated; undefined when there are none. */
export function mergeList(projects: Pick<ProjectSummary, 'searchIndex'>[]): string | undefined {
  const urls = [...new Set(projects.flatMap((p) => (p.searchIndex ? [p.searchIndex] : [])))];
  return urls.length ? urls.join(' ') : undefined;
}
