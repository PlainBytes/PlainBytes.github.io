/** Site-internal URL honouring the configured base path (SITE_BASE). */
export function url(path: string, base?: string): string {
  const b = base ?? (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  const joined = `/${b}/${path}`.replace(/\/{2,}/g, '/');
  return joined;
}
