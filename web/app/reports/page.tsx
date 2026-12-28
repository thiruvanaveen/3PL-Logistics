'use client';
import { useEffect, useState } from 'react';
import { PageShell, Waiting } from '@/components/PageShell';
import { useYardStream } from '@/lib/useYardStream';
import { shipmentsApi, type Shipment } from '@/lib/api';
import { fmt } from '@/lib/format';

const STATES: [string, string[]][] = [
  ['Arriving', ['ENTER', 'WAIT']], ['Docking', ['BACK']], ['At dock', ['DOCKED', 'WORK', 'CLOSING']], ['Leaving', ['LEAVEWAIT', 'EXIT']],
];

function Bars({ rows, unit = '' }: { rows: [string, number][]; unit?: string }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <div className="card hbars">
      {rows.map(([k, v]) => (
        <div key={k} className="row"><span>{k}</span><div className="bar ok" style={{ minWidth: 0 }}><i style={{ width: `${(v / max) * 100}%` }} /></div><b>{fmt(v)}{unit}</b></div>
      ))}
    </div>
  );
}

export default function ReportsPage() {
  const { snap, online } = useYardStream();
  const [ships, setShips] = useState<Shipment[] | null>(null);
  useEffect(() => { shipmentsApi.list().then(setShips).catch(() => setShips([])); }, []);

  return (
    <PageShell title="Reports" subtitle="Performance for the active site this shift, plus shipment totals." online={online}>
      {!snap && <Waiting online={online} />}
      {snap && (
        <>
          <div className="grid">
            <div className="card stat"><small>On-time rate</small><strong>{snap.onTime.toFixed(1)}%</strong><span className="sub">trucks served on schedule</span></div>
            <div className="card stat"><small>Trucks served</small><strong>{fmt(snap.served)}</strong><span className="sub">this shift</span></div>
            <div className="card stat"><small>Stock change</small><strong>{snap.stock - snap.stock0 >= 0 ? '+' : ''}{fmt(snap.stock - snap.stock0)}</strong><span className="sub">pallets since shift start</span></div>
            <div className="card stat"><small>Docks in use</small><strong>{snap.docks.filter((d) => d.occupied).length}/{snap.docks.length}</strong><span className="sub">right now</span></div>
          </div>
          <h2 className="section-title">Moves per forklift</h2>
          <Bars rows={snap.forklifts.map((f) => [f.name, f.moves])} />
          <h2 className="section-title" style={{ marginTop: 18 }}>Trucks by stage</h2>
          <Bars rows={STATES.map(([k, s]) => [k, snap.trucks.filter((t) => s.includes(t.state)).length])} />
          <h2 className="section-title" style={{ marginTop: 18 }}>Shipments by status</h2>
          {ships ? (
            <Bars rows={['scheduled', 'in progress', 'completed', 'cancelled'].map((s) => [s[0].toUpperCase() + s.slice(1), ships.filter((x) => x.status === s).length])} />
          ) : <p className="muted">Loading shipments…</p>}
        </>
      )}
    </PageShell>
  );
}
