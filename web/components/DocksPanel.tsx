import { useState } from 'react';
import type { Snapshot } from '../../shared/types';
import { SITES, DOCK_X, R } from '../../shared/constants';
import { Icon } from './IconSprite';
import { Pill } from './Pill';

type Tab = 'docks' | 'forks' | 'trucks';

export function DocksPanel({ snap, onTruck, onForklift }: { snap: Snapshot; onTruck: (id: string) => void; onForklift: (i: number) => void }) {
  const [tab, setTab] = useState<Tab>('docks');
  const site = SITES[snap.siteIndex];
  const docked = snap.docks.filter((d) => d.truckId).length;
  const busy = snap.forklifts.filter((f) => f.status !== 'Idle').length;

  let rows: React.ReactNode;
  if (tab === 'docks') {
    rows = snap.docks.map((d, i) => {
      const t = snap.trucks.find((x) => x.id === d.truckId) ?? snap.trucks.find((x) => x.dock === i);
      if (!t) return (
        <div className="drow" key={i}><div className="l"><div className="n"><b>Dock {i + 1}</b><small>{site.code}</small></div><span style={{ color: 'var(--muted)', fontSize: 12 }}>Free</span></div><div className="r"><Pill tone="idle">Free</Pill></div></div>
      );
      const working = ['WORK', 'CLOSING', 'LEAVEWAIT', 'EXIT'].includes(t.state);
      const prog = working ? `${t.done}/${t.total}` : ['ENTER', 'WAIT'].includes(t.state) ? `${Math.max(1, Math.round((DOCK_X[i] + R - t.x) / 6))} min` : '';
      return (
        <button className="drow" key={i} onClick={() => onTruck(t.id)}>
          <div className="l"><div className="n"><b>Dock {i + 1}</b><small>{site.code}</small></div><span className="dsm" /><span style={{ fontSize: 12, color: 'var(--text)' }}>{t.id} · {t.brand}</span></div>
          <div className="r"><Pill tone={t.tone}>{t.label}</Pill><span className="mini"><i style={{ width: `${(t.done / t.total) * 100}%` }} /></span><span>{prog}</span></div>
        </button>
      );
    });
  } else if (tab === 'forks') {
    rows = snap.forklifts.map((f) => (
      <button className="drow" key={f.i} onClick={() => onForklift(f.i)}>
        <div className="l"><div className="n"><b>{f.name}</b><small>{f.driver.split(' ·')[0]}</small></div></div>
        <div className="r"><Pill tone={f.status === 'Idle' ? 'idle' : f.status === 'Charging' || f.status === 'Stopped' ? 'warn' : 'ok'}>{f.status}</Pill><span>{Math.round(f.battery)}%</span><Icon name="right" size={14} /></div>
      </button>
    ));
  } else {
    rows = snap.trucks.length ? snap.trucks.map((t) => (
      <button className="drow" key={t.id} onClick={() => onTruck(t.id)}>
        <div className="l"><div className="n"><b>{t.id}</b><small>{t.brand}</small></div></div>
        <div className="r"><Pill tone={t.tone}>{t.label}</Pill><span>D{t.dock + 1}</span><Icon name="right" size={14} /></div>
      </button>
    )) : <div style={{ color: 'var(--muted)', padding: '10px 4px' }}>No trucks on site</div>;
  }

  const tabs: [Tab, string][] = [['docks', `Docks ${docked}/3`], ['forks', `Forklifts ${busy}/3`], ['trucks', `Trucks ${snap.trucks.length}`]];
  return (
    <section className="card docks" aria-label="Docks, forklifts and trucks">
      <div className="dk-head">
        <Icon name="clip" style={{ color: 'var(--primary)' }} />
        <div className="tabs" role="tablist">
          {tabs.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{label}</button>)}
        </div>
        <span className="where">{site.name}</span>
      </div>
      <div className="rows">{rows}</div>
    </section>
  );
}
