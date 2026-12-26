'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon } from './IconSprite';
import { SideRail } from './SideRail';
import { useTheme } from '@/lib/useTheme';

/** Layout for every page except the 3D yard: top bar, sidebar, and a scrolling content area. */
export function PageShell({ title, subtitle, online, actions, children }: {
  title: string; subtitle?: string; online?: boolean; actions?: ReactNode; children: ReactNode;
}) {
  const { theme, toggle } = useTheme();
  return (
    <div className="app">
      <header className="topbar">
        <Link href="/" className="logo"><div className="logo-mark"><Icon name="logo" size={20} /></div>Yardflow</Link>
        <div className="top-right">
          {online !== undefined && (
            <div className="live" style={online ? undefined : { background: 'var(--warning-bg)', color: 'var(--warning)' }}>
              <span className="dot" /><span>{online ? 'Live' : 'Connecting…'}</span>
            </div>
          )}
          <button className="round" aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`} onClick={toggle}>
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
          </button>
          <div className="profile"><div className="avatar" /><div><b>Jordan Ellis</b><span>Operations Manager</span></div></div>
        </div>
      </header>
      <div className="body">
        <SideRail />
        <main className="page">
          <div className="page-head">
            <div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>
            {actions && <div className="page-actions">{actions}</div>}
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}

/** Small status pill used in tables. */
export function Pill({ tone, children }: { tone: 'ok' | 'info' | 'warn' | 'idle' | 'danger'; children: ReactNode }) {
  return <span className={`pill ${tone}`}>{children}</span>;
}

/** Message shown while the live stream has not delivered its first snapshot. */
export function Waiting({ online }: { online: boolean }) {
  return <p className="muted">{online ? 'Loading live data…' : 'Connecting to the API on port 4000…'}</p>;
}
