'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { WarehouseCanvas, type WarehouseHandle } from './WarehouseCanvas';
import { MapControls } from './MapControls';
import { MoveRow } from './WhCards';
import { Icon } from './IconSprite';
import { useStream } from '@/lib/useYardStream';
import { useTheme } from '@/lib/useTheme';
import { fmt } from '@/lib/format';
import type { WhSnapshot } from '../../shared/wh';

/**
 * Pop-up with the live 3D warehouse interior (picking, packing, trucks loading), opened from the Inventory page.
 * The stream only runs while the pop-up is open.
 */
export function WarehouseModal({ onClose }: { onClose: () => void }) {
  const wh = useRef<WarehouseHandle>(null);
  const { snap, online } = useStream<WhSnapshot>('/api/wh/stream', useCallback((s: WhSnapshot) => wh.current?.push(s), []));
  const { theme } = useTheme();
  const [sel, setSel] = useState<string | null>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeBtn.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = prev; };
  }, [onClose]);

  const a = snap && sel ? snap.agents.find((x) => x.id === sel) : undefined;
  return (
    <div className="modal-back" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="card modal" role="dialog" aria-modal="true" aria-labelledby="whm-title">
        <div className="modal-head">
          <div className="kpi-ico"><Icon name="warehouse" /></div>
          <div className="t">
            <h2 id="whm-title">Warehouse inside · live</h2>
            <p>{snap ? `${snap.kpi.open} orders open · ${fmt(snap.kpi.unitsToday)} units picked today · ${snap.trucks.length} trucks outside` : online ? 'Loading…' : 'Connecting to the API…'}</p>
          </div>
          <Link className="btn" href="/warehouse"><Icon name="swap" size={14} /><span>Open full screen</span></Link>
          <button ref={closeBtn} className="icon-btn" aria-label="Close" onClick={onClose}><Icon name="close" size={16} /></button>
        </div>
        <div className="modal-stage">
          <WarehouseCanvas ref={wh} theme={theme} selected={sel} onPick={(id) => setSel((c) => (id && id !== c ? id : null))} />
          <MapControls yard={wh} />
          {a && <div className="card modal-sel"><b>{a.name}</b> · {a.operator}<br /><span className="pill ok">{a.status}</span> {a.task}</div>}
        </div>
        {snap && <div className="modal-feed" aria-label="Latest stock movements">{snap.moves.slice(0, 3).map((m) => <MoveRow key={m.id} m={m} />)}</div>}
      </div>
    </div>
  );
}
