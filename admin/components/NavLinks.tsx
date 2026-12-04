'use client';

import { usePathname } from 'next/navigation';

import { isCurrentPath } from '@/lib/nav';

/** Sidebar links; the current page gets aria-current (styled with the brand dash). */
export function NavLinks({ links }: { links: readonly (readonly [string, string])[] }) {
  const pathname = usePathname() ?? '/';
  return (
    <div className="nav-links">
      {links.map(([href, label]) => (
        <a
          key={href}
          href={href}
          className="nav-link"
          aria-current={isCurrentPath(pathname, href) ? 'page' : undefined}
        >
          {label}
        </a>
      ))}
    </div>
  );
}
