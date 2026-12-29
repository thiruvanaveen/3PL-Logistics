'use client';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { WarehouseScene, type WhPick } from '@/lib/scene/WarehouseScene';
import type { ScreenLabel } from '@/lib/scene/SceneBase';
import type { WhSnapshot } from '../../shared/wh';

export interface WarehouseHandle {
  push(s: WhSnapshot): void;
  zoomBy(f: number): void; rotateBy(d: number): void; reset(): void;
  follow(id: string | null): void;
}
interface Props {
  theme: 'light' | 'dark'; selected: string | null;
  onPick: (id: WhPick | null) => void;
}

/** React wrapper around the warehouse-interior scene, the same way YardCanvas wraps the yard. */
export const WarehouseCanvas = forwardRef<WarehouseHandle, Props>(function WarehouseCanvas({ theme, selected, onPick }, ref) {
  const box = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const scene = useRef<WarehouseScene | null>(null);
  const pickRef = useRef(onPick); pickRef.current = onPick;
  const [label, setLabel] = useState<ScreenLabel | null>(null);
  const [failed, setFailed] = useState(false);
  const last = useRef<WhSnapshot | null>(null);

  useEffect(() => {
    let s: WarehouseScene;
    try { s = new WarehouseScene(cv.current!, box.current!); } catch { setFailed(true); return; }
    scene.current = s;
    s.onPick = (p) => pickRef.current(p);
    s.onLabel = (l) => setLabel((prev) => (!l ? (prev ? null : prev) : (prev && Math.abs(prev.x - l.x) < 0.5 && Math.abs(prev.y - l.y) < 0.5 && prev.text === l.text ? prev : l)));
    if (last.current) s.setSnapshot(last.current);
    return () => { s.dispose(); scene.current = null; };
  }, []);

  useEffect(() => { scene.current?.setTheme(theme); }, [theme]);
  useEffect(() => { scene.current?.setSelected(selected); }, [selected]);

  useImperativeHandle(ref, () => ({
    push: (s) => { last.current = s; scene.current?.setSnapshot(s); },
    zoomBy: (f) => scene.current?.zoomBy(f),
    rotateBy: (d) => scene.current?.rotateBy(d),
    reset: () => scene.current?.reset(),
    follow: (id) => scene.current?.follow(id),
  }), []);

  return (
    <div ref={box} style={{ position: 'absolute', inset: 0 }}>
      <canvas ref={cv} id="gl" aria-label="3D view inside the warehouse. Drag to rotate, scroll to zoom, click a forklift, picker or packer to inspect it." />
      {failed && <div className="nogl show"><div>The 3D view could not start in this browser. The dashboard still shows the live numbers.</div></div>}
      {label && <div className="flabel" style={{ left: label.x, top: label.y }}>{label.text}</div>}
    </div>
  );
});
