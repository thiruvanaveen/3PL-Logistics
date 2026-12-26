'use client';
import { PageShell, Pill, Waiting } from '@/components/PageShell';
import { useYardStream } from '@/lib/useYardStream';
import { api } from '@/lib/api';

export default function ForkliftsPage() {
  const { snap, online } = useYardStream();
  const fl = snap?.forklifts ?? [];
  const avg = fl.length ? Math.round(fl.reduce((n, f) => n + f.battery, 0) / fl.length) : 0;

  return (
    <PageShell title="Forklifts" subtitle="Fleet status, battery and today's moves. Controls act on the live yard." online={online}>
      {!snap && <Waiting online={online} />}
      {snap && (
        <>
          <div className="grid">
            <div className="card stat"><small>Working</small><strong>{fl.filter((f) => /truck/.test(f.status)).length}/{fl.length}</strong><span className="sub">loading or unloading</span></div>
            <div className="card stat"><small>Average battery</small><strong>{avg}%</strong><span className="sub">{fl.filter((f) => f.charging).length} on charger</span></div>
            <div className="card stat"><small>Moves today</small><strong>{fl.reduce((n, f) => n + f.moves, 0)}</strong><span className="sub">all forklifts</span></div>
          </div>
          <div className="card tbl-wrap">
            <table className="tbl">
              <thead><tr>{['Forklift', 'Driver', 'Status', 'Current task', 'Battery', 'Moves', 'Carrying', ''].map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {fl.map((f) => (
                  <tr key={f.i}>
                    <td className="strong">{f.name}</td>
                    <td>{f.driver}</td>
                    <td><Pill tone={f.status === 'Idle' ? 'idle' : f.status === 'Stopped' || f.status === 'Charging' ? 'warn' : 'ok'}>{f.status}</Pill></td>
                    <td>{f.task}</td>
                    <td><div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <div className={`bar ${f.battery < 25 ? 'danger' : f.battery < 50 ? 'warn' : 'ok'}`}><i style={{ width: `${f.battery}%` }} /></div>{Math.round(f.battery)}%
                    </div></td>
                    <td>{f.moves}</td>
                    <td>{f.carrying ? 'Pallet' : 'Empty'}</td>
                    <td style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                      <button className="btn" aria-pressed={f.paused} onClick={() => api.toggleStop(f.i)}>{f.paused ? 'Resume' : 'Stop'}</button>
                      <button className="btn" aria-pressed={f.charging} onClick={() => api.toggleCharge(f.i)}>{f.charging ? 'Stop charging' : 'Send to charge'}</button>
                    </td>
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
