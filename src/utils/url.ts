/**
 * Prefix an internal path with Astro's configured BASE_URL so links work
 * cleanly whether deployed at https://franken14.github.io/ or a subpath.
 */
export function withBase(path: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const normalizedPath = path.startsWith('/') ? path.slice(1) : path;
  return `${normalizedBase}${normalizedPath}`;
}
