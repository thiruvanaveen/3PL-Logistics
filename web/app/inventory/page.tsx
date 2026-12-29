'use client';
import { useState } from 'react';
import { WarehouseModal } from '@/components/WarehouseModal';
import { Icon } from '@/components/IconSprite';
import { PageShell, Pill, Waiting } from '@/components/PageShell';
import { useYardStream } from '@/lib/useYardStream';
import { fmt } from '@/lib/format';
import { SITES } from '../../../shared/constants';

export default function InventoryPage() {
  const { snap, online } = useYardStream();
  const [inside, setInside] = useState(false);
  const active = snap?.siteIndex ?? 0;
  const pallets = snap ? snap.trucks.reduce((n, t) => n + t.slots.filter(Boolean).length, 0) : 0;

  return (
    <PageShell title="Inventory" subtitle="Stock levels across all warehouses. The active site updates live." online={online}
      actions={<a href="/warehouse" className="btn primary" onClick={(e) => { e.preventDefault(); setInside(true); }}><Icon name="warehouse" size={14} /><span>See inside the warehouse (3D)</span></a>}>
      {inside && <WarehouseModal onClose={() => setInside(false)} />}
      {!snap && <Waiting online={online} />}
      {snap && (
        <>
          <div className="grid">
            <div className="card stat"><small>Stock at {SITES[active].code}</small><strong>{fmt(snap.stock)}</strong>
              <span className="sub">{snap.stock - snap.stock0 >= 0 ? '+' : ''}{fmt(snap.stock - snap.stock0)} since this shift started</span></div>
            <div className="card stat"><small>Total stock, all sites</small>
              <strong>{fmt(SITES.reduce((n, s, i) => n + (i === active ? snap.stock : s.stock), 0))}</strong><span className="sub">{SITES.length} warehouses</span></div>
            <div className="card stat"><small>Pallets on trucks in the yard</small><strong>{pallets}</strong><span className="sub">{snap.trucks.length} trucks</span></div>
            <div className="card stat"><small>Crates being moved</small><strong>{snap.crates.length}</strong><span className="sub">by {snap.forklifts.length} forklifts</span></div>
          </div>
          <h2 className="section-title">Warehouses</h2>
          <div className="card tbl-wrap">
            <table className="tbl">
              <thead><tr>{['Site', 'Name', 'City', 'Capacity used', 'Stock', 'Status'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {SITES.map((s, i) => (
                  <tr key={s.code}>
                    <td className="strong">{s.code}</td><td>{s.name}</td><td>{s.city}</td>
                    <td><div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <div className={`bar ${s.fill > 85 ? 'danger' : s.fill > 70 ? 'warn' : 'ok'}`}><i style={{ width: `${s.fill}%` }} /></div>{s.fill}%
                    </div></td>
                    <td>{fmt(i === active ? snap.stock : s.stock)}</td>
                    <td>{i === active ? <Pill tone="info">Live</Pill> : <Pill tone="idle">Last count</Pill>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </PageShell>
  );
}
