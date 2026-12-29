import { Icon } from './IconSprite';
/** The camera part of YardHandle / WarehouseHandle, so both 3D screens share these buttons. */
interface CameraHandle { zoomBy(f: number): void; rotateBy(d: number): void; reset(): void }

export function MapControls({ yard, stacked }: { yard: React.RefObject<CameraHandle | null>; stacked?: boolean }) {
  const y = () => yard.current;
  return (
    <div className={`card mapctl${stacked ? ' stacked' : ''}`} role="group" aria-label="Camera">
      <button aria-label="Zoom in" onClick={() => y()?.zoomBy(1.2)}><Icon name="plus" /></button>
      <button aria-label="Zoom out" onClick={() => y()?.zoomBy(1 / 1.2)}><Icon name="minus" /></button>
      <div className="sep" />
      <button aria-label="Rotate left" onClick={() => y()?.rotateBy(-0.26)}><Icon name="undo" /></button>
      <button aria-label="Rotate right" onClick={() => y()?.rotateBy(0.26)}><Icon name="redo" /></button>
      <button aria-label="Reset camera" onClick={() => y()?.reset()}><Icon name="home" /></button>
    </div>
  );
}
