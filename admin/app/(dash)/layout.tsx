import type { ReactNode } from 'react';

import { signOut } from '@/app/login/actions';
import { requireAdmin } from '@/lib/guard';

export const dynamic = 'force-dynamic';

const LINKS = [
  ['/', 'Overview'],
  ['/riders', 'Riders'],
  ['/bank-accounts', 'Bank accounts'],
  ['/orders', 'Orders'],
  ['/disputes', 'Disputes'],
  ['/commission', 'Commission'],
  ['/flags', 'Review flags'],
  ['/settings', 'Settings'],
  ['/audit', 'Audit log'],
] as const;

export default async function DashLayout({ children }: { children: ReactNode }) {
  const { admin } = await requireAdmin();
  return (
    <div className="shell">
      <nav className="nav" aria-label="Dashboard">
        <strong>Dispatch admin</strong>
        <span className="who">Signed in as {admin.name}</span>
        {LINKS.map(([href, label]) => (
          <a key={href} href={href}>
            {label}
          </a>
        ))}
        <form action={signOut}>
          <button className="secondary">Sign out</button>
        </form>
        <form action={signOut}>
          <input type="hidden" name="scope" value="global" />
          <button className="secondary">Sign out everywhere</button>
        </form>
      </nav>
      <main className="main">{children}</main>
    </div>
  );
}
