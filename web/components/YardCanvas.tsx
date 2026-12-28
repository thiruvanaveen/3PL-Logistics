'use client';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { YardScene, type Pick, type ScreenLabel } from '@/lib/scene/YardScene';
import type { Snapshot } from '../../shared/types';
import { SITES } from '../../shared/constants';

export interface YardHandle {
  push(s: Snapshot): void;
  zoomBy(f: number): void; rotateBy(d: number): void; reset(): void;
  follow(i: number | null): void;
}
interface Props {
  theme: 'light' | 'dark'; siteIndex: number; selectedForklift: number | null;
  onPick: (p: Pick | null) => void;
}

/** React wrapper around the imperative Three.js scene. All per-frame work stays in the scene; React only sees clicks. */
export const YardCanvas = forwardRef<YardHandle, Props>(function YardCanvas({ theme, siteIndex, selectedForklift, onPick }, ref) {
  const box = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const scene = useRef<YardScene | null>(null);
  const pickRef = useRef(onPick); pickRef.current = onPick;
  const [label, setLabel] = useState<ScreenLabel | null>(null);
  const [failed, setFailed] = useState(false);
  const last = useRef<Snapshot | null>(null);

  useEffect(() => {
    let s: YardScene;
    try { s = new YardScene(cv.current!, box.current!, siteIndex); } catch { setFailed(true); return; }
    scene.current = s;
    s.onPick = (p) => pickRef.current(p);
    // the label moves every frame, so write it straight to the DOM instead of re-rendering React
    s.onLabel = (l) => setLabel((prev) => (!l ? (prev ? null : prev) : (prev && Math.abs(prev.x - l.x) < 0.5 && Math.abs(prev.y - l.y) < 0.5 && prev.text === l.text ? prev : l)));
    if (last.current) s.setSnapshot(last.current);
    return () => { s.dispose(); scene.current = null; };
  }, []);

  useEffect(() => { scene.current?.setTheme(theme); }, [theme]);
  useEffect(() => { scene.current?.setSite(siteIndex, SITES[siteIndex].code); }, [siteIndex]);
  useEffect(() => { scene.current?.setSelectedForklift(selectedForklift); }, [selectedForklift]);

  useImperativeHandle(ref, () => ({
    push: (s) => { last.current = s; scene.current?.setSnapshot(s); },
    zoomBy: (f) => scene.current?.zoomBy(f),
    rotateBy: (d) => scene.current?.rotateBy(d),
    reset: () => scene.current?.reset(),
    follow: (i) => scene.current?.follow(i),
  }), []);

  return (
    <div ref={box} style={{ position: 'absolute', inset: 0 }}>
      <canvas ref={cv} id="gl" aria-label="3D view of the warehouse yard. Drag to rotate, scroll to zoom, click a truck or forklift to inspect it." />
      {failed && <div className="nogl show"><div>The 3D view could not start in this browser. The dashboard still shows the live numbers.</div></div>}
      {label && <div className="flabel" style={{ left: label.x, top: label.y }}>{label.text}</div>}
    </div>
  );
});
