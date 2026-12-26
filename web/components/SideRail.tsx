'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon } from './IconSprite';
import { ROUTES } from '@/lib/routes';

export function SideRail() {
  const path = usePathname();
  return (
    <nav className="sidebar" aria-label="Pages">
      {ROUTES.map((r) => {
        const active = r.href === '/' ? path === '/' : path.startsWith(r.href);
        return (
          <Link key={r.href} href={r.href} title={r.name} aria-label={r.name} aria-current={active ? 'page' : undefined}>
            <Icon name={r.icon} />
          </Link>
        );
      })}
    </nav>
  );
}
