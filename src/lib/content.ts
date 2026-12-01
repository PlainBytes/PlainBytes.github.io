import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ProjectContent, ProjectSummary } from '../../scripts/lib/build-content.ts';

export type { DocPage, ProjectContent, ProjectSummary, Release } from '../../scripts/lib/build-content.ts';

const dir = join(process.cwd(), '.content');

function read(rel: string): string {
  const path = join(dir, rel);
  if (!existsSync(path)) throw new Error(`${path} is missing. Run "npm run fetch" (or "npm run fetch:fixtures") first.`);
  return readFileSync(path, 'utf8');
}

export function loadProjects(): ProjectSummary[] {
  return JSON.parse(read('projects.json')) as ProjectSummary[];
}

export function loadProject(slug: string): ProjectContent {
  return JSON.parse(read(join(slug, 'project.json'))) as ProjectContent;
}

/** Pre-rendered HTML, e.g. readHtml('demo', 'readme.html') or readHtml('demo', 'docs/index.html'). */
export function readHtml(slug: string, rel: string): string {
  return read(join(slug, rel));
}
