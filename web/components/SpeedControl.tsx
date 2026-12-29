'use client';
import { useState } from 'react';
import { Icon } from './IconSprite';

const SPEEDS: [number, string][] = [[0, 'Pause'], [1, '1×'], [2, '2×'], [4, '4×']];

export function SpeedControl({ speed, onSpeed, label = 'Yard speed' }: { speed: number; onSpeed: (s: number) => void; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`card speed${open ? ' open' : ''}`} role="group" aria-label="Simulation speed">
      <button className="speed-toggle" aria-label={`${open ? 'Hide' : 'Show'} ${label.toLowerCase()} controls`}
        aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Icon name="bolt" />
      </button>
      {open && (
        // inline next to the toggle on wide screens; a small drop-down under it on phones and tablets
        <div className="speed-pop">
          <span className="lbl">{label}</span>
          {SPEEDS.map(([s, label]) => (
            <button key={s} aria-pressed={speed === s} onClick={() => onSpeed(s)}>{label}</button>
          ))}
        </div>
      )}
    </div>
  );
}
