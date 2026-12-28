'use client';
import { PageShell, Pill, Waiting } from '@/components/PageShell';
import { useYardStream } from '@/lib/useYardStream';
import { SITES } from '../../../shared/constants';

export default function DockPlanPage() {
  const { snap, online } = useYardStream();
  const queue = snap?.trucks.filter((t) => t.state === 'ENTER' || t.state === 'WAIT') ?? [];
  const leaving = snap?.trucks.filter((t) => t.state === 'LEAVEWAIT' || t.state === 'EXIT') ?? [];

  return (
    <PageShell title="Dock plan" subtitle={snap ? `Dock doors at ${SITES[snap.siteIndex].code} ${SITES[snap.siteIndex].name}, updated live.` : 'Dock doors, updated live.'} online={online}>
      {!snap && <Waiting online={online} />}
      {snap && (
        <>
          <div className="grid">
            {snap.docks.map((d) => {
              const t = snap.trucks.find((x) => x.id === d.truckId);
              return (
                <div key={d.i} className="card stat">
                  <small>Dock D{d.i + 1}</small>
                  <strong>{t ? t.id : 'Free'}</strong>
                  {t ? (
                    <>
                      <span className="sub">{t.brand} · {t.kind === 'load' ? 'Loading' : 'Unloading'} for {t.party}</span>
                      <div style={{ display: 'flex', gap: 10, alignItems: 'center', margin: '10px 0 8px' }}>
                        <div className="bar ok" style={{ flex: 1 }}><i style={{ width: `${(t.done / t.total) * 100}%` }} /></div>
                        <span className="sub">{t.done}/{t.total}</span>
                      </div>
                      <Pill tone={t.tone}>{t.label}</Pill>
                    </>
                  ) : <span className="sub">Ready for the next truck</span>}
                </div>
              );
            })}
          </div>
          <h2 className="section-title">Waiting at the gate ({queue.length})</h2>
          <div className="card tbl-wrap">
            <table className="tbl">
              <thead><tr>{['Truck', 'Carrier', 'Shipment', 'Job', 'Assigned dock', 'Status'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {queue.map((t) => (
                  <tr key={t.id}>
                    <td className="strong">{t.id}</td><td>{t.brand}</td><td>{t.ship}</td>
                    <td>{t.kind === 'load' ? 'Loading' : 'Unloading'} · {t.total} pallets</td>
                    <td>D{t.dock + 1}</td><td><Pill tone={t.tone}>{t.label}</Pill></td>
                  </tr>
                ))}
                {!queue.length && <tr><td colSpan={6} className="muted">No trucks waiting.</td></tr>}
              </tbody>
            </table>
          </div>
          <h2 className="section-title">Leaving ({leaving.length})</h2>
          <div className="card tbl-wrap">
            <table className="tbl">
              <tbody>
                {leaving.map((t) => (
                  <tr key={t.id}><td className="strong">{t.id}</td><td>{t.brand}</td><td>{t.ship}</td><td><Pill tone={t.tone}>{t.label}</Pill></td></tr>
                ))}
                {!leaving.length && <tr><td className="muted">No trucks leaving right now.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </PageShell>
  );
}
