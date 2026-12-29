import type { Snapshot } from '../../shared/types';
import { SITES } from '../../shared/constants';
import { Icon } from './IconSprite';
import { Pill } from './Pill';
import { clock } from '@/lib/format';
import { trackerPos } from '@/lib/tracker';

const ICONS = ['clip', 'truck', 'box', 'fork', 'home'];

export function TrackerCard({ snap, truckId, onSelect }: { snap: Snapshot; truckId: string | null; onSelect: (id: string) => void }) {
  const t = snap.trucks.find((x) => x.id === truckId) ?? snap.trucks[0];
  const code = SITES[snap.siteIndex].code;

  let body: React.ReactNode, ship: React.ReactNode = null;
  if (!t) {
    body = <div style={{ color: 'var(--muted)', padding: '8px 0' }}>Waiting for the next truck…</div>;
  } else {
    const cur = t.step, pos = trackerPos(t), simMs = t.t0 + snap.time * 1000;
    const names = ['Confirmed', 'En route', `Docked D${t.dock + 1}`, `${t.kind === 'unload' ? 'Unloading' : 'Loading'} ${t.done}/${t.total}`, 'Departed'];
    const moving = Math.abs(t.v) > 0.3;
    const left = Math.max(1, (t.total - t.done) * 2);
    // keyed by truck id so the rail restarts cleanly for a new truck; inside, the same nodes live on and CSS transitions animate them
    body = (
      <div className="steps2" key={t.id}>
        {/* five equal columns: the rail runs from the centre of the first (10%) to the centre of the last (90%) */}
        <div className="rail2"><i className={`rfill${moving || t.state === 'WORK' ? ' go' : ''}`} style={{ width: `${(pos / 4) * 100}%` }} /></div>
        <div className={`rider${moving ? ' go' : ''}`} style={{ left: `${10 + (pos / 4) * 80}%` }}><Icon name="truck" size={14} /></div>
        {ICONS.map((n, i) => (
          <div key={n} className={`step ${i < cur ? 'done' : i === cur ? 'active' : 'todo'}`}>
            <div className="sd"><Icon name={n} size={14} /></div>
            <b>{names[i]}</b>
            <small>{i < cur ? clock(new Date(t.t0 + i * 180000)) : i === cur ? 'now' : 'ETA ' + clock(new Date(simMs + (i - cur) * 240000))}</small>
          </div>
        ))}
      </div>
    );
    ship = (
      <>
        <div className="tile"><Icon name="truck" size={24} /></div>
        <div>
          <b>{t.ship}</b><small>{t.kind === 'unload' ? 'From: ' : 'To: '}{t.party}</small>
          <Pill tone={t.tone}>{t.label}</Pill>
          <div className="meta">{code} · D{t.dock + 1} · {t.state === 'WORK' ? `${left} min left` : t.state === 'EXIT' ? 'departing' : 'on schedule'}</div>
        </div>
      </>
    );
  }

  return (
    <section className="card tracker" aria-label="Shipment tracking">
      <div className="tr-main">
        <div className="tr-head">
          <Icon name="truck" style={{ color: 'var(--primary)' }} />Shipment Tracking
          <select aria-label="Choose a truck" value={t?.id ?? ''} onChange={(e) => onSelect(e.target.value)}>
            {snap.trucks.length ? snap.trucks.map((x) => <option key={x.id} value={x.id}>{x.id} · {x.brand}</option>) : <option>No trucks on site</option>}
          </select>
        </div>
        {body}
      </div>
      <div className="ship">{ship}</div>
    </section>
  );
}
