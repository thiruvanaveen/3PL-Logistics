import type { Snapshot } from '../../shared/types';
import { SITES } from '../../shared/constants';
import { Icon } from './IconSprite';
import { fmt } from '@/lib/format';

export function KpiRow({ snap }: { snap: Snapshot }) {
  const code = SITES[snap.siteIndex].code;
  const inbound = snap.trucks.filter((t) => ['ENTER', 'WAIT', 'BACK'].includes(t.state)).length;
  const ds = Math.round(snap.stock - snap.stock0), od = snap.onTime - 96;
  return (
    <div className="kpis">
      <div className="card kpi"><div className="kpi-ico"><Icon name="box" /></div><div><small>Stock on hand</small>
        <div className="row"><strong>{fmt(Math.round(snap.stock))}</strong>
          <span className={`delta ${ds > 0 ? 'up' : ds < 0 ? 'down' : 'flat'}`}>{ds === 0 ? '±0' : (ds > 0 ? '▲ +' : '▼ −') + Math.abs(ds)}</span></div>
        <div className="sub">pallets · {code}</div></div></div>
      <div className="card kpi"><div className="kpi-ico"><Icon name="truck" /></div><div><small>Trucks on site</small>
        <div className="row"><strong>{snap.trucks.length}</strong>
          <span className={`delta ${snap.served ? 'up' : 'flat'}`}>{snap.served ? `+${snap.served} served` : '±0'}</span></div>
        <div className="sub">{inbound} inbound · {code}</div></div></div>
      <div className="card kpi"><div className="kpi-ico"><Icon name="clock" /></div><div><small>On-time delivery</small>
        <div className="row"><strong>{snap.onTime.toFixed(1)}%</strong>
          <span className={`delta ${od >= 0 ? 'up' : 'down'}`}>{(od >= 0 ? '▲ +' : '▼ −') + Math.abs(od).toFixed(1)}%</span></div>
        <div className="sub">last 30 days · {code}</div></div></div>
    </div>
  );
}
