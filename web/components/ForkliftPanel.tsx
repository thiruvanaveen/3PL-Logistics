import type { ForkliftDTO } from '../../shared/types';
import { SITES } from '../../shared/constants';
import { Icon } from './IconSprite';

interface Props {
  f: ForkliftDTO; siteIndex: number; following: boolean;
  onFollow: () => void; onClose: () => void; onStop: () => void; onCharge: () => void;
}

export function ForkliftPanel({ f, siteIndex, following, onFollow, onClose, onStop, onCharge }: Props) {
  const site = SITES[siteIndex];
  const cls = f.status === 'Idle' ? 'idle' : f.status === 'Stopped' || f.status === 'Charging' ? 'warn' : 'ok';
  return (
    <section className="card fl-panel" aria-label="Selected forklift">
      <div className="fl-head">
        <div className="fl-tile"><Icon name="fork" size={24} /></div>
        <div className="t"><div className="eyebrow">Forklift · {site.code}</div><h2>{f.name}</h2><div className="d">{f.driver}</div></div>
        <button className="icon-btn" aria-label="Follow forklift" aria-pressed={following} onClick={onFollow}><Icon name="locate" size={15} /></button>
        <button className="icon-btn" aria-label="Close panel" onClick={onClose}><Icon name="close" size={15} /></button>
      </div>
      <div className="status-row"><span className={`pill ${cls}`}>{f.status}</span><span>{f.task}</span></div>
      <div className="bat"><div className="bar"><i style={{ width: `${f.battery.toFixed(0)}%`, background: f.battery < 25 ? 'var(--danger)' : 'var(--success)' }} /></div><span>Battery {Math.round(f.battery)}%</span></div>
      <div className="kv"><span>Carrying</span><b>{f.carrying ? '1 pallet' : 'Empty'}</b></div>
      <div className="kv"><span>Moves today</span><b>{f.moves}</b></div>
      <div className="kv"><span>Speed</span><b>{(Math.abs(f.v) * 3.6).toFixed(1)} km/h</b></div>
      <div className="kv"><span>Charger</span><b>C{f.i + 1}</b></div>
      <div className="kv"><span>Site</span><b>{site.name}</b></div>
      <div className="actions">
        <button className="btn" aria-pressed={f.paused} onClick={onStop}><Icon name={f.paused ? 'play' : 'pause'} size={14} /><span>{f.paused ? 'Resume' : 'Stop'}</span></button>
        <button className="btn" aria-pressed={f.charging} onClick={onCharge}><Icon name="bolt" size={14} /><span>Send to charge</span></button>
      </div>
    </section>
  );
}
