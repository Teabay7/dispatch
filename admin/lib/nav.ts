// Which sidebar link is the current page. Pure (unit tested with node:test).

/** "/" matches only itself; other links also match their sub-pages ("/riders/abc"). */
export function isCurrentPath(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}
