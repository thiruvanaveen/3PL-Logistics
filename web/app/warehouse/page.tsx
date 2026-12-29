'use client';
// Warehouse inside: the same layout as the yard dashboard, set inside WH-01 (picking, packing, stock movements,
// and trucks loading at the shipping docks). Live data comes from the server's warehouse simulation over SSE.
import { useCallback, useRef, useState } from 'react';
import { TopBar, SiteChip, ModeSwitch } from '@/components/TopBar';
import { SideRail } from '@/components/SideRail';
import { MapControls } from '@/components/MapControls';
import { WarehouseCanvas, type WarehouseHandle } from '@/components/WarehouseCanvas';
import { WhKpiRow, WhTracker, WhListPanel, WhAgentPanel, WhOrderPanel } from '@/components/WhCards';
import { useStream } from '@/lib/useYardStream';
import { useTheme } from '@/lib/useTheme';
import { whApi } from '@/lib/api';
import { Icon } from '@/components/IconSprite';
import type { WhSnapshot } from '../../../shared/wh';

type Sel = { kind: 'agent'; id: string } | { kind: 'order'; id: string } | null;

export default function WarehousePage() {
  const wh = useRef<WarehouseHandle>(null);
  const { snap, online } = useStream<WhSnapshot>('/api/wh/stream', useCallback((s: WhSnapshot) => wh.current?.push(s), []));
  const { theme, toggle } = useTheme();
  const [sel, setSel] = useState<Sel>(null);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [following, setFollowing] = useState(false);

  const pick = (s: Sel) => { setSel(s); setFollowing(false); wh.current?.follow(null); };
  const openOrder = (id: string) => { setOrderId(id); pick({ kind: 'order', id }); };

  const agent = snap && sel?.kind === 'agent' ? snap.agents.find((a) => a.id === sel.id) : undefined;
  const order = snap && sel?.kind === 'order' ? snap.orders.find((o) => o.id === sel.id) : undefined;
  // in 3D, an order highlights whoever is working on it right now
  const highlight = agent?.id ?? (order ? (order.status === 'Picking' ? order.picker : order.status === 'Packing' ? order.packer : null) : null);

  const search = (raw: string) => {
    const v = raw.trim().toUpperCase();
    if (!v || !snap) return true;
    const a = snap.agents.find((x) => x.id.includes(v) || x.operator.toUpperCase().includes(v));
    const o = snap.orders.find((x) => x.id.includes(v) || x.customer.toUpperCase().includes(v) || x.lines.some((l) => l.sku.includes(v)));
    if (a) pick({ kind: 'agent', id: a.id }); else if (o) openOrder(o.id);
    return !!(a || o);
  };

  const docked = snap ? snap.trucks.filter((t) => t.state === 'Docked' || t.state === 'Loading').length : 0;

  return (
    <div className="app">
      {snap ? (
        <TopBar theme={theme} online={online} speed={snap.speed} speedLabel="Warehouse speed"
          placeholder="Search orders, SKUs, pickers, forklifts..."
          site={<SiteChip meta={`Warehouse inside · ${docked}/2 trucks at docks`} />}
          onTheme={toggle} onSearch={search} onSpeed={(s) => whApi.setSpeed(s)} />
      ) : (
        <header className="topbar">
          <div className="logo"><div className="logo-mark"><Icon name="logo" size={20} /></div>Yardflow</div>
          <div className="top-mid"><ModeSwitch /></div>
          <div className="top-right"><div className="live" style={{ background: 'var(--warning-bg)', color: 'var(--warning)' }}><span className="dot" /><span>{online ? 'Loading…' : 'Connecting to the API…'}</span></div></div>
        </header>
      )}

      <div className="body">
        <SideRail />
        <main className="stage wh-stage">
          <WarehouseCanvas ref={wh} theme={theme} selected={highlight}
            onPick={(id) => { if (id) pick(sel?.kind === 'agent' && sel.id === id ? null : { kind: 'agent', id }); }} />
          {snap && (
            <>
              <WhKpiRow snap={snap} />
              <MapControls yard={wh} stacked={!!(agent || order)} />
              {agent && (
                <WhAgentPanel a={agent} following={following}
                  onFollow={() => { const on = !following; setFollowing(on); wh.current?.follow(on ? agent.id : null); }}
                  onClose={() => pick(null)}
                  onStop={() => whApi.toggleStop(agent.id)} onCharge={() => whApi.toggleCharge(agent.id)} />
              )}
              {order && <WhOrderPanel o={order} onClose={() => pick(null)} onAgent={(id) => pick({ kind: 'agent', id })} />}
              <div className="panels">
                <WhTracker snap={snap} orderId={orderId} onSelect={openOrder} />
                <WhListPanel snap={snap} onOrder={openOrder} onAgent={(id) => pick({ kind: 'agent', id })} />
              </div>
            </>
          )}
          {!online && snap && <div className="notice show" role="status" style={{ top: 80 }}>Lost connection to the API. Reconnecting…</div>}
        </main>
      </div>
    </div>
  );
}
