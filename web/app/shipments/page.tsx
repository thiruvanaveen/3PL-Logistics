'use client';
import { useEffect, useState } from 'react';
import { PageShell, Pill } from '@/components/PageShell';
import { shipmentsApi, type Shipment } from '@/lib/api';
import { SITES, PARTIES } from '../../../shared/constants';

const TONE: Record<string, 'ok' | 'info' | 'warn' | 'idle'> = { completed: 'ok', 'in progress': 'info', scheduled: 'idle', cancelled: 'warn' };

export default function ShipmentsPage() {
  const [rows, setRows] = useState<Shipment[] | null>(null);
  const [error, setError] = useState('');
  const [site, setSite] = useState('all');
  const [form, setForm] = useState({ kind: 'unload', party: PARTIES[0], site: SITES[0].code, pallets: 4 });

  const load = () => shipmentsApi.list().then((r) => { setRows(r); setError(''); })
    .catch(() => setError('Could not reach the API. Is the server running on port 4000?'));
  useEffect(() => { load(); }, []);

  const run = (p: Promise<unknown>) => p.then(load).catch((e: Error) => setError(e.message));
  const shown = rows?.filter((s) => site === 'all' || s.site === site) ?? [];

  return (
    <PageShell title="Shipments" subtitle="Scheduled, active and completed shipments, stored in the server database."
      actions={
        <select className="btn" value={site} onChange={(e) => setSite(e.target.value)} aria-label="Filter by site">
          <option value="all">All sites</option>
          {SITES.map((s) => <option key={s.code} value={s.code}>{s.code} · {s.name}</option>)}
        </select>
      }>
      <form className="card form" onSubmit={(e) => { e.preventDefault(); run(shipmentsApi.create(form)); }}>
        <label>Type
          <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
            <option value="unload">Unloading</option><option value="load">Loading</option>
          </select>
        </label>
        <label>Party
          <input list="parties" value={form.party} onChange={(e) => setForm({ ...form, party: e.target.value })} required />
          <datalist id="parties">{PARTIES.map((p) => <option key={p} value={p} />)}</datalist>
        </label>
        <label>Site
          <select value={form.site} onChange={(e) => setForm({ ...form, site: e.target.value })}>
            {SITES.map((s) => <option key={s.code} value={s.code}>{s.code}</option>)}
          </select>
        </label>
        <label>Pallets
          <input type="number" min={1} value={form.pallets} onChange={(e) => setForm({ ...form, pallets: Number(e.target.value) })} />
        </label>
        <button className="btn primary" type="submit">Add shipment</button>
      </form>

      {error && <p className="err">{error}</p>}
      {!rows && !error && <p className="muted">Loading…</p>}
      {rows && (
        <div className="card tbl-wrap">
          <table className="tbl">
            <thead><tr>{['Reference', 'Type', 'Party', 'Site', 'Progress', 'Status', ''].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {shown.map((s) => (
                <tr key={s.id}>
                  <td className="strong">{s.ref}</td>
                  <td>{s.kind === 'load' ? 'Loading' : 'Unloading'}</td>
                  <td>{s.party}</td>
                  <td>{s.site}</td>
                  <td><div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                    <div className="bar ok"><i style={{ width: `${(s.done / s.pallets) * 100}%` }} /></div>{s.done}/{s.pallets}
                  </div></td>
                  <td><Pill tone={TONE[s.status] ?? 'idle'}>{s.status}</Pill></td>
                  <td style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                    <button className="btn" disabled={s.done >= s.pallets}
                      onClick={() => { const done = s.done + 1; run(shipmentsApi.update(s.ref, { done, status: done >= s.pallets ? 'completed' : 'in progress' })); }}>
                      +1 pallet
                    </button>
                    <button className="btn" onClick={() => { if (confirm(`Delete ${s.ref}?`)) run(shipmentsApi.remove(s.ref)); }}>Delete</button>
                  </td>
                </tr>
              ))}
              {!shown.length && <tr><td colSpan={7} className="muted">No shipments for this site yet.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </PageShell>
  );
}
