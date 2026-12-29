'use client';
// Cards for the Warehouse inside screen. They reuse the yard dashboard's card classes (kpis, tracker, docks,
// fl-panel) so both screens look the same, and only add what is new: movement chips and order lines.
import { useEffect, useRef, useState } from 'react';
import { ORDER_STEPS, WH, type WhSnapshot, type WhAgentDTO, type WhOrderDTO, type WhMoveDTO, type MoveType } from '../../shared/wh';
import { SITES } from '../../shared/constants';
import { Icon } from './IconSprite';
import { clock, fmt, clamp } from '@/lib/format';

const CODE = SITES[0].code;
type Tone = 'ok' | 'info' | 'warn' | 'idle' | 'danger';
const Pill = ({ tone, children }: { tone: Tone; children: React.ReactNode }) => <span className={`pill ${tone}`}>{children}</span>;

export const orderTone = (s: string): Tone => (s === 'Queued' ? 'idle' : s === 'Shipped' ? 'ok' : s === 'Packed' ? 'info' : 'warn');
export const agentTone = (a: WhAgentDTO): Tone =>
  a.paused || a.charging ? 'warn' : a.status === 'Idle' ? 'idle' : a.status === 'Giving way' ? 'info' : 'ok';
const KIND: Record<string, { label: string; icon: string }> = {
  forklift: { label: 'Forklift', icon: 'fork' }, picker: { label: 'Picker', icon: 'cart' }, packer: { label: 'Packer', icon: 'tote' },
};
const secs = (t: number) => { const d = new Date(t); return clock(d) + ':' + String(d.getSeconds()).padStart(2, '0'); };

/* ------------------------------------------------------------------ KPIs (top left) */
export function WhKpiRow({ snap }: { snap: WhSnapshot }) {
  const k = snap.kpi;
  const first = useRef(k.unitsToday);
  const du = k.unitsToday - first.current, dp = k.pph - 180, da = k.accuracy - 99.5;
  const delta = (v: number, unit = '') => <span className={`delta ${v > 0 ? 'up' : v < 0 ? 'down' : 'flat'}`}>{v === 0 ? '±0' : (v > 0 ? '▲ +' : '▼ −') + Math.abs(+v.toFixed(1)) + unit}</span>;
  return (
    <div className="kpis">
      <div className="card kpi"><div className="kpi-ico"><Icon name="clip" /></div><div><small>Orders open</small>
        <div className="row"><strong>{k.open}</strong><span className={`delta ${k.shippedToday ? 'up' : 'flat'}`}>{k.shippedToday} shipped</span></div>
        <div className="sub">today · {CODE}</div></div></div>
      <div className="card kpi"><div className="kpi-ico"><Icon name="cart" /></div><div><small>Units picked today</small>
        <div className="row"><strong>{fmt(k.unitsToday)}</strong>{delta(du)}</div>
        <div className="sub">since you opened · {CODE}</div></div></div>
      <div className="card kpi"><div className="kpi-ico"><Icon name="clock" /></div><div><small>Picks per hour</small>
        <div className="row"><strong>{fmt(k.pph)}</strong>{delta(dp)}</div>
        <div className="sub">vs target 180 · last 10 min</div></div></div>
      <div className="card kpi"><div className="kpi-ico"><Icon name="check" /></div><div><small>Pick accuracy</small>
        <div className="row"><strong>{k.accuracy.toFixed(1)}%</strong>{delta(da, '%')}</div>
        <div className="sub">vs target 99.5% · {CODE}</div></div></div>
    </div>
  );
}

/* --------------------------------------------------------- order tracker (bottom left) */
const STEP_ICONS = ['clip', 'cart', 'tote', 'box', 'truck'];

export function WhTracker({ snap, orderId, onSelect }: { snap: WhSnapshot; orderId: string | null; onSelect: (id: string) => void }) {
  const o = snap.orders.find((x) => x.id === orderId) ?? snap.orders.find((x) => x.status !== 'Shipped') ?? snap.orders[0];
  let body: React.ReactNode, side: React.ReactNode = null;
  if (!o) body = <div style={{ color: 'var(--muted)', padding: '8px 0' }}>Waiting for the next order…</div>;
  else {
    const cur = o.step, pos = o.status === 'Shipped' ? 4 : clamp(cur + o.prog, 0, 4);
    const moving = o.status !== 'Shipped' && o.status !== 'Queued';
    const t = snap.trucks.find((k) => k.state !== 'Arriving');
    const names = ['Queued', `Picking ${o.picked}/${o.units}`, 'Packing', 'Packed', 'Shipped'];
    const at = (i: number) => {
      if (i < cur || (i === cur && o.status === 'Shipped')) return o.ts[i] ? clock(new Date(o.ts[i]!)) : '';
      if (i === cur) return 'now';
      return 'ETA ' + clock(new Date(Date.now() + (i - cur) * 75000));
    };
    body = (
      <div className="steps2" key={o.id}>
        <div className="rail2"><i className={`rfill${moving ? ' go' : ''}`} style={{ width: `${(pos / 4) * 100}%` }} /></div>
        <div className={`rider${moving ? ' go' : ''}`} style={{ left: `${10 + (pos / 4) * 80}%` }}><Icon name={cur >= 3 ? 'truck' : 'tote'} size={14} /></div>
        {STEP_ICONS.map((n, i) => (
          <div key={n} className={`step ${i < cur || o.status === 'Shipped' ? 'done' : i === cur ? 'active' : 'todo'}`}>
            <div className="sd"><Icon name={n} size={14} /></div>
            <b>{names[i]}</b>
            <small>{at(i)}</small>
          </div>
        ))}
      </div>
    );
    const who = o.status === 'Picking' ? o.picker : o.status === 'Packing' ? o.packer : null;
    side = (
      <>
        <div className="tile"><Icon name={cur >= 3 ? 'truck' : 'tote'} size={24} /></div>
        <div>
          <b>{o.id}</b><small>To: {o.customer}</small>
          <Pill tone={orderTone(o.status)}>{o.status}</Pill>
          <div className="meta">{o.units} unit{o.units > 1 ? 's' : ''} · {o.lines.length} line{o.lines.length > 1 ? 's' : ''}{who ? ` · ${who}` : o.status === 'Packed' && t ? ` · next truck ${t.id}` : ''}</div>
        </div>
      </>
    );
  }
  return (
    <section className="card tracker" aria-label="Order tracking">
      <div className="tr-main">
        <div className="tr-head">
          <Icon name="tote" style={{ color: 'var(--primary)' }} />Order Tracking
          <select aria-label="Choose an order" value={o?.id ?? ''} onChange={(e) => onSelect(e.target.value)}>
            {snap.orders.length ? snap.orders.map((x) => <option key={x.id} value={x.id}>{x.id} · {x.status}</option>) : <option>No orders</option>}
          </select>
        </div>
        {body}
      </div>
      <div className="ship">{side}</div>
    </section>
  );
}

/* ------------------------------------------- Orders / Pickers / Movements (bottom right) */
type Tab = 'orders' | 'team' | 'forks' | 'moves';

export function MoveChip({ type }: { type: MoveType }) { return <span className={`mchip m-${type.toLowerCase()}`}>{type}</span>; }

export function MoveRow({ m }: { m: WhMoveDTO }) {
  return (
    <div className="mrow">
      <span className="t">{secs(m.t)}</span>
      <MoveChip type={m.type} />
      <span className="sku"><b>{m.sku}</b> ×{m.qty}</span>
      <span className="ft" title={`${m.from} → ${m.to}`}>{m.from} → {m.to}</span>
      <span className="op">{m.operator}</span>
    </div>
  );
}

export function WhListPanel({ snap, onOrder, onAgent }: { snap: WhSnapshot; onOrder: (id: string) => void; onAgent: (id: string) => void }) {
  const [tab, setTab] = useState<Tab>('orders');
  // collapsed to just its header so the whole 3D warehouse is visible; remembered between visits
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => { setCollapsed(localStorage.getItem('yf-wh-list') === 'collapsed'); }, []);
  const toggle = () => setCollapsed((c) => { localStorage.setItem('yf-wh-list', c ? 'open' : 'collapsed'); return !c; });
  const open = snap.orders.filter((o) => o.status !== 'Shipped');
  const people = snap.agents.filter((a) => a.kind !== 'forklift');
  const forks = snap.agents.filter((a) => a.kind === 'forklift');
  const busy = people.filter((a) => a.status !== 'Idle').length, forksBusy = forks.filter((a) => a.status !== 'Idle').length;

  let rows: React.ReactNode;
  if (tab === 'orders') {
    rows = snap.orders.length ? snap.orders.map((o) => (
      <button className="drow" key={o.id} onClick={() => onOrder(o.id)}>
        <div className="l"><div className="n"><b>{o.id}</b><small>{o.customer}</small></div></div>
        <div className="r"><Pill tone={orderTone(o.status)}>{o.status}</Pill>
          <span className="mini"><i style={{ width: `${o.status === 'Shipped' ? 100 : ((o.step + o.prog) / 4) * 100}%` }} /></span>
          <span>{o.picked}/{o.units}</span></div>
      </button>
    )) : <div style={{ color: 'var(--muted)', padding: '10px 4px' }}>No orders yet</div>;
  } else if (tab === 'team') {
    rows = people.map((a) => (
      <button className="drow" key={a.id} onClick={() => onAgent(a.id)}>
        <div className="l"><div className="n"><b>{a.name}</b><small>{KIND[a.kind].label} · {a.operator}</small></div></div>
        <div className="r"><Pill tone={agentTone(a)}>{a.status}</Pill><span>{Math.round(a.battery)}%</span><Icon name="right" size={14} /></div>
      </button>
    ));
  } else if (tab === 'forks') {
    rows = forks.map((a) => (
      <button className="drow frow" key={a.id} onClick={() => onAgent(a.id)}>
        <div className="l"><div className="n"><b>{a.name} · {a.operator}</b><small>{a.task || (a.status === 'Idle' ? (a.i < WH.recvDoors.length ? 'Parked at receiving, waiting for an inbound pallet' : 'Parked at shipping, waiting for a full pallet') : a.status)}</small></div></div>
        <div className="r"><Pill tone={agentTone(a)}>{a.status}</Pill>{a.carrying && <Icon name="box" size={14} />}<span>{Math.round(a.battery)}%</span></div>
      </button>
    ));
  } else {
    rows = snap.moves.length ? snap.moves.map((m) => <MoveRow key={m.id} m={m} />) : <div style={{ color: 'var(--muted)', padding: '10px 4px' }}>No movements yet</div>;
  }

  const tabs: [Tab, string][] = [['orders', `Orders ${open.length}`], ['team', `Pickers ${busy}/${people.length}`], ['forks', `Forklifts ${forksBusy}/${forks.length}`], ['moves', 'Movements']];
  return (
    <section className={`card docks wh-list${collapsed ? ' collapsed' : ''}`} aria-label="Orders, pickers, forklifts and stock movements">
      <div className="dk-head">
        <Icon name="warehouse" style={{ color: 'var(--primary)' }} />
        <div className="tabs" role="tablist">
          {tabs.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); if (collapsed) toggle(); }}>{label}{k === 'moves' && <i className="livedot" />}</button>)}
        </div>
        <button className="icon-btn collapse-btn" aria-expanded={!collapsed} aria-label={collapsed ? 'Expand panel' : 'Collapse panel'} title={collapsed ? 'Expand' : 'Collapse'} onClick={toggle}><Icon name="chev" size={15} /></button>
      </div>
      <div className={`rows rows-${tab}`}>{rows}</div>
    </section>
  );
}

/* ------------------------------------------------------- selected agent or order (right) */
interface AgentProps { a: WhAgentDTO; following: boolean; onFollow: () => void; onClose: () => void; onStop: () => void; onCharge: () => void }

export function WhAgentPanel({ a, following, onFollow, onClose, onStop, onCharge }: AgentProps) {
  const k = KIND[a.kind];
  const where = a.kind === 'forklift' ? (a.i < WH.recvDoors.length ? `Receiving · door R${a.i + 1}` : 'Shipping · docks S1–S2') : a.kind === 'picker' ? `Pick aisle ${a.i + 1}` : `Packing table ${a.i + 1}`;
  return (
    <section className="card fl-panel" aria-label={`Selected ${k.label.toLowerCase()}`}>
      <div className="fl-head">
        <div className="fl-tile"><Icon name={k.icon} size={24} /></div>
        <div className="t"><div className="eyebrow">{k.label} · {CODE}</div><h2>{a.name}</h2><div className="d">{a.operator}</div></div>
        {a.kind !== 'packer' && <button className="icon-btn" aria-label={`Follow ${k.label.toLowerCase()}`} aria-pressed={following} onClick={onFollow}><Icon name="locate" size={15} /></button>}
        <button className="icon-btn" aria-label="Close panel" onClick={onClose}><Icon name="close" size={15} /></button>
      </div>
      <div className="status-row"><Pill tone={agentTone(a)}>{a.status}</Pill><span>{a.task || '—'}</span></div>
      <div className="bat"><div className="bar"><i style={{ width: `${a.battery.toFixed(0)}%`, background: a.battery < 25 ? 'var(--danger)' : 'var(--success)' }} /></div><span>{a.kind === 'forklift' ? 'Battery' : 'Scanner'} {Math.round(a.battery)}%</span></div>
      <div className="kv"><span>Carrying</span><b>{a.carrying ?? (a.holding ? '1 carton in hand' : 'Empty')}</b></div>
      <div className="kv"><span>{a.kind === 'packer' ? 'Orders packed today' : 'Moves today'}</span><b>{a.moves}</b></div>
      {a.kind !== 'packer' && <div className="kv"><span>Speed</span><b>{(Math.abs(a.v) * 3.6).toFixed(1)} km/h</b></div>}
      <div className="kv"><span>Order</span><b>{a.orderId ?? '—'}</b></div>
      <div className="kv"><span>Works at</span><b>{where}</b></div>
      <div className="actions">
        <button className="btn" aria-pressed={a.paused} onClick={onStop}><Icon name={a.paused ? 'play' : 'pause'} size={14} /><span>{a.paused ? 'Resume' : 'Stop'}</span></button>
        <button className="btn" aria-pressed={a.charging} onClick={onCharge}><Icon name="bolt" size={14} /><span>{a.kind === 'forklift' ? 'Send to charge' : 'Send on break'}</span></button>
      </div>
    </section>
  );
}

export function WhOrderPanel({ o, onClose, onAgent }: { o: WhOrderDTO; onClose: () => void; onAgent: (id: string) => void }) {
  const who = o.status === 'Picking' ? o.picker : o.status === 'Packing' ? o.packer : null;
  return (
    <section className="card fl-panel" aria-label="Selected order">
      <div className="fl-head">
        <div className="fl-tile"><Icon name="tote" size={24} /></div>
        <div className="t"><div className="eyebrow">Order · {CODE}</div><h2>{o.id}</h2><div className="d">{o.customer}</div></div>
        <button className="icon-btn" aria-label="Close panel" onClick={onClose}><Icon name="close" size={15} /></button>
      </div>
      <div className="status-row"><Pill tone={orderTone(o.status)}>{o.status}</Pill><span>Step {Math.min(o.step + 1, 5)} of 5 · {ORDER_STEPS.slice(o.step + 1).join(' → ') || 'on the truck'}</span></div>
      <div className="bat"><div className="bar"><i style={{ width: `${(o.picked / o.units) * 100}%`, background: 'var(--primary)' }} /></div><span>Picked {o.picked}/{o.units}</span></div>
      <div className="olines">
        {o.lines.map((l) => (
          <div className="kv" key={l.sku}><span><b style={{ color: 'var(--text)' }}>{l.sku}</b> {l.name}<small>{l.loc}</small></span><b>{l.picked}/{l.qty}</b></div>
        ))}
      </div>
      <div className="kv"><span>Picker</span><b>{o.picker ?? '—'}</b></div>
      <div className="kv"><span>Packer</span><b>{o.packer ?? '—'}</b></div>
      {who && (
        <div className="actions">
          <button className="btn" onClick={() => onAgent(who)}><Icon name="locate" size={14} /><span>Show {o.status === 'Picking' ? 'picker' : 'packer'} {who}</span></button>
        </div>
      )}
    </section>
  );
}
