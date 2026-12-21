'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { TopBar } from '@/components/TopBar';
import { KpiRow } from '@/components/KpiRow';
import { SideRail } from '@/components/SideRail';
import { MapControls } from '@/components/MapControls';
import { ForkliftPanel } from '@/components/ForkliftPanel';
import { TrackerCard } from '@/components/TrackerCard';
import { DocksPanel } from '@/components/DocksPanel';
import { SpeedControl } from '@/components/SpeedControl';
import { YardCanvas, type YardHandle } from '@/components/YardCanvas';
import { useYardStream } from '@/lib/useYardStream';
import { api } from '@/lib/api';
import type { Snapshot } from '../../shared/types';

export default function YardPage() {
  const yard = useRef<YardHandle>(null);
  const { snap, online } = useYardStream(useCallback((s: Snapshot) => yard.current?.push(s), []));
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [truckId, setTruckId] = useState<string | null>(null);
  const [fl, setFl] = useState<number | null>(null);
  const [following, setFollowing] = useState(false);

  useEffect(() => { document.documentElement.setAttribute('data-theme', theme); }, [theme]);

  const openForklift = (i: number | null) => {
    setFl(i); setFollowing(false); yard.current?.follow(null);
  };

  const search = (raw: string) => {
    const v = raw.trim().toUpperCase();
    if (!v || !snap) return true;
    const f = snap.forklifts.find((x) => x.name.includes(v));
    const t = snap.trucks.find((x) => x.id.includes(v) || x.ship.includes(v) || x.brand.toUpperCase().includes(v));
    if (f) openForklift(f.i); else if (t) setTruckId(t.id);
    return !!(f || t);
  };

  const selected = snap && fl !== null ? snap.forklifts[fl] : null;

  return (
    <div className="app">
      {snap && (
        <TopBar snap={snap} theme={theme} online={online}
          onTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          onSite={(i) => api.setSite(i)} onSearch={search} />
      )}
      {!snap && <header className="topbar"><div className="logo">Stowbay</div><div className="top-right"><div className="live" style={{ background: 'var(--warning-bg)', color: 'var(--warning)' }}><span className="dot" /><span>{online ? 'Loading…' : 'Connecting to the API…'}</span></div></div></header>}

      <main className="stage">
        <YardCanvas ref={yard} theme={theme} siteIndex={snap?.siteIndex ?? 0} selectedForklift={fl}
          onPick={(p) => { if (!p) return; if (p.kind === 'truck') setTruckId(p.id); else openForklift(p.index); }} />
        {snap && (
          <>
            <KpiRow snap={snap} />
            <SideRail />
            <MapControls yard={yard} />
            {selected && (
              <ForkliftPanel f={selected} siteIndex={snap.siteIndex} following={following}
                onFollow={() => { const on = !following; setFollowing(on); yard.current?.follow(on ? selected.i : null); }}
                onClose={() => openForklift(null)}
                onStop={() => api.toggleStop(selected.i)} onCharge={() => api.toggleCharge(selected.i)} />
            )}
            <TrackerCard snap={snap} truckId={truckId} onSelect={setTruckId} />
            <DocksPanel snap={snap} onTruck={setTruckId} onForklift={openForklift} />
            <SpeedControl speed={snap.speed} onSpeed={(s) => api.setSpeed(s)} />
          </>
        )}
        {!online && snap && <div className="notice show" role="status" style={{ top: 80 }}>Lost connection to the API. Reconnecting…</div>}
      </main>
    </div>
  );
}
