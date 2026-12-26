'use client';
import { useEffect, useRef, useState } from 'react';
import type { Snapshot } from '../../shared/types';
import { SITES } from '../../shared/constants';
import { Icon } from './IconSprite';
import { SpeedControl } from './SpeedControl';
import { clock } from '@/lib/format';

interface Props {
  snap: Snapshot; theme: 'light' | 'dark'; online: boolean;
  onTheme: () => void; onSite: (i: number) => void; onSearch: (q: string) => boolean; onSpeed: (s: number) => void;
}

export function TopBar({ snap, theme, online, onTheme, onSite, onSearch, onSpeed }: Props) {
  const [open, setOpen] = useState(false);
  const [bad, setBad] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const q = useRef<HTMLInputElement>(null);
  const site = SITES[snap.siteIndex];
  const docked = snap.docks.filter((d) => d.truckId).length;
  const paused = snap.speed === 0;

  useEffect(() => { const id = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(id); }, []);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('.site')) setOpen(false); };
    const slash = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement)?.tagName;
      if (e.key === '/' && tag !== 'INPUT' && tag !== 'SELECT') { e.preventDefault(); q.current?.focus(); }
    };
    document.addEventListener('click', close); document.addEventListener('keydown', slash);
    return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', slash); };
  }, []);

  return (
    <header className="topbar">
      <div className="logo"><div className="logo-mark"><Icon name="logo" size={20} /></div>Yardflow</div>
      <div className="top-mid">
        <label className={`search${bad ? ' bad' : ''}`}>
          <Icon name="search" />
          <input ref={q} type="text" placeholder="Search trucks, forklifts, pallets, shipments..." aria-label="Search trucks and forklifts" autoComplete="off"
            onKeyDown={(e) => { if (e.key === 'Enter') setBad(!onSearch(e.currentTarget.value)); }} />
          <span className="kbd">/</span>
        </label>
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
      </div>
      <div className="top-right">
        <SpeedControl speed={snap.speed} onSpeed={onSpeed} />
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
