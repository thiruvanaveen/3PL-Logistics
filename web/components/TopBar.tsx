'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Snapshot } from '../../shared/types';
import { SITES } from '../../shared/constants';
import { Icon } from './IconSprite';
import { SpeedControl } from './SpeedControl';
import { clock } from '@/lib/format';

interface Props {
  theme: 'light' | 'dark'; online: boolean;
  speed: number; speedLabel?: string;
  placeholder: string;
  site: ReactNode;                       // the site picker (yard) or a fixed site chip (warehouse inside)
  onTheme: () => void; onSearch: (q: string) => boolean; onSpeed: (s: number) => void;
}

/** Top bar shared by the two 3D screens: logo, search, site, Yard | Warehouse inside switch, speed, clock, theme. */
export function TopBar({ theme, online, speed, speedLabel, placeholder, site, onTheme, onSearch, onSpeed }: Props) {
  const [bad, setBad] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const q = useRef<HTMLInputElement>(null);
  const paused = speed === 0;

  useEffect(() => { const id = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(id); }, []);
  useEffect(() => {
    const slash = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement)?.tagName;
      if (e.key === '/' && tag !== 'INPUT' && tag !== 'SELECT') { e.preventDefault(); q.current?.focus(); }
    };
    document.addEventListener('keydown', slash);
    return () => document.removeEventListener('keydown', slash);
  }, []);

  return (
    <header className="topbar">
      <div className="logo"><div className="logo-mark"><Icon name="logo" size={20} /></div>Yardflow</div>
      <div className="top-mid">
        <label className={`search${bad ? ' bad' : ''}`}>
          <Icon name="search" />
          <input ref={q} type="text" placeholder={placeholder} aria-label={placeholder} autoComplete="off"
            onKeyDown={(e) => { if (e.key === 'Enter') setBad(!onSearch(e.currentTarget.value)); }} />
          <span className="kbd">/</span>
        </label>
        {site}
        <ModeSwitch />
      </div>
      <div className="top-right">
        <SpeedControl speed={speed} onSpeed={onSpeed} label={speedLabel} />
        <div className="live" style={paused || !online ? { background: 'var(--warning-bg)', color: 'var(--warning)' } : undefined}>
          <span className="dot" /><span>{!online ? 'Connecting… ' : paused ? 'Paused ' : 'Live '}{clock(now)}</span>
        </div>
        <button className="round" aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`} onClick={onTheme}><Icon name={theme === 'dark' ? 'sun' : 'moon'} /></button>
        <button className="round" aria-label="Notifications"><Icon name="bell" /><i className="unread" /></button>
        <div className="profile"><div className="avatar" /><div><b>Jordan Ellis</b><span>Operations Manager</span></div><Icon name="chev" size={16} style={{ color: 'var(--muted)' }} /></div>
      </div>
    </header>
  );
}

/** Yard | Warehouse inside: switches between the two 3D screens. */
export function ModeSwitch() {
  const path = usePathname();
  const inside = path.startsWith('/warehouse');
  return (
    <nav className="mode-switch" aria-label="View">
      <Link href="/" aria-current={!inside ? 'page' : undefined}><Icon name="home" size={14} /><span>Yard</span></Link>
      <Link href="/warehouse" aria-current={inside ? 'page' : undefined}><Icon name="warehouse" size={14} /><span>Warehouse inside</span></Link>
    </nav>
  );
}

/** Site picker for the yard: switching rebuilds the 3D yard for that site. */
export function SiteMenu({ snap, onSite }: { snap: Snapshot; onSite: (i: number) => void }) {
  const [open, setOpen] = useState(false);
  const site = SITES[snap.siteIndex];
  const docked = snap.docks.filter((d) => d.truckId).length;
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('.site')) setOpen(false); };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);
  return (
    <div className="site">
      <button className="site-btn" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="code">{site.code}</span>
        <span><span className="site-name" style={{ display: 'block' }}>{site.name}</span><span className="site-meta">{site.fill}% full · {docked}/3 docked</span></span>
        <Icon name="chev" size={16} style={{ color: 'var(--muted)' }} />
      </button>
      <div className={`menu${open ? ' open' : ''}`} role="menu">
        {SITES.map((s, i) => (
          <button key={s.code} role="menuitemradio" aria-checked={i === snap.siteIndex} onClick={() => { onSite(i); setOpen(false); }}>
            <span className="code">{s.code}</span>
            <span><b style={{ display: 'block', fontSize: 14 }}>{s.name}</b>
              <span className="site-meta2" style={{ fontSize: 11, color: 'var(--muted)' }}>{s.city} · {s.fill}% full · 3 docks</span>
            </span>
            {i === snap.siteIndex && <Icon name="check" size={16} className="check" />}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Fixed site chip for the warehouse-inside screen (the interior simulation is WH-01). */
export function SiteChip({ meta }: { meta: string }) {
  const site = SITES[0];
  return (
    <div className="site">
      <div className="site-btn" style={{ cursor: 'default' }}>
        <span className="code">{site.code}</span>
        <span><span className="site-name" style={{ display: 'block' }}>{site.name}</span><span className="site-meta">{meta}</span></span>
      </div>
    </div>
  );
}
