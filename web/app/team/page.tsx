'use client';
import { PageShell, Pill, Waiting } from '@/components/PageShell';
import { useYardStream } from '@/lib/useYardStream';
import { SITES } from '../../../shared/constants';

// Office and gate staff are fixed placeholder people (invented names); forklift drivers come from the live yard.
const STAFF = [
  { name: 'Jordan Ellis', role: 'Operations Manager', area: 'Office', shift: 'Day' },
  { name: 'Priya Natarajan', role: 'Yard Supervisor', area: 'Yard', shift: 'Day' },
  { name: 'Marcus Webb', role: 'Gate Officer', area: 'Gate', shift: 'Day' },
  { name: 'Elena Soto', role: 'Inventory Controller', area: 'Office', shift: 'Day' },
  { name: 'Tom Okafor', role: 'Maintenance Technician', area: 'Workshop', shift: 'Night' },
];

export default function TeamPage() {
  const { snap, online } = useYardStream();
  return (
    <PageShell title="Team" subtitle={snap ? `People on site at ${SITES[snap.siteIndex].code} ${SITES[snap.siteIndex].name}.` : 'People on site.'} online={online}>
      {!snap && <Waiting online={online} />}
      {snap && (
        <>
          <h2 className="section-title">Forklift drivers</h2>
          <div className="card tbl-wrap">
            <table className="tbl">
              <thead><tr>{['Name', 'Shift', 'Forklift', 'Doing now', 'Moves today'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {snap.forklifts.map((f) => {
                  const [name, shift] = f.driver.split(' · ');
                  return (
                    <tr key={f.i}>
                      <td className="strong">{name}</td><td>{shift ?? '—'}</td><td>{f.name}</td>
                      <td><Pill tone={f.status === 'Idle' ? 'idle' : f.status === 'Stopped' || f.status === 'Charging' ? 'warn' : 'ok'}>{f.status}</Pill></td>
                      <td>{f.moves}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <h2 className="section-title">Site staff</h2>
          <div className="card tbl-wrap">
            <table className="tbl">
              <thead><tr>{['Name', 'Role', 'Area', 'Shift', 'Status'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {STAFF.map((s) => (
                  <tr key={s.name}>
                    <td className="strong">{s.name}</td><td>{s.role}</td><td>{s.area}</td><td>{s.shift}</td>
                    <td>{s.shift === 'Day' ? <Pill tone="ok">On duty</Pill> : <Pill tone="idle">Off shift</Pill>}</td>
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
