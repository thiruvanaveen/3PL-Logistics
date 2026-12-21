'use client';
import { useRef, useState } from 'react';
import { Icon } from './IconSprite';

const PAGES = [
  ['Yard', 'home'], ['Inventory', 'box'], ['Shipments', 'truck'], ['Dock plan', 'clip'],
  ['Forklifts', 'fork'], ['Team', 'users'], ['Reports', 'chart'], ['Settings', 'gear'],
] as const;

export function SideRail() {
  const [note, setNote] = useState('');
  const t = useRef<ReturnType<typeof setTimeout>>();
  return (
    <>
      <nav className="card rail" aria-label="Pages">
        {PAGES.map(([name, icon], i) => (
          <button key={name} title={name} aria-label={name} aria-current={i === 0 ? 'page' : undefined}
            onClick={i === 0 ? undefined : () => { setNote(`${name} is not built yet. Only the Yard view is.`); clearTimeout(t.current); t.current = setTimeout(() => setNote(''), 2600); }}>
            <Icon name={icon} />
          </button>
        ))}
      </nav>
      <div className={`notice${note ? ' show' : ''}`} role="status">{note}</div>
    </>
  );
}
