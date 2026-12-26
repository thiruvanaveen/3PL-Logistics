'use client';
import { PageShell, Waiting } from '@/components/PageShell';
import { useYardStream } from '@/lib/useYardStream';
import { useTheme } from '@/lib/useTheme';
import { api, API } from '@/lib/api';
import { SITES } from '../../../shared/constants';

const SPEEDS: [number, string][] = [[0, 'Paused'], [1, '1×'], [2, '2×'], [4, '4×']];

export default function SettingsPage() {
  const { snap, online } = useYardStream();
  const { theme, setTheme } = useTheme();

  return (
    <PageShell title="Settings" subtitle="Display preferences and simulation controls." online={online}>
      <h2 className="section-title">Display</h2>
      <div className="card" style={{ marginBottom: 18 }}>
        <div className="setting">
          <div><b>Theme</b><span>Applies to every page and is remembered on this browser.</span></div>
          <div className="seg">
            {(['light', 'dark'] as const).map((t) => (
              <button key={t} aria-pressed={theme === t} onClick={() => setTheme(t)}>{t === 'light' ? 'Light' : 'Dark'}</button>
            ))}
          </div>
        </div>
      </div>

      <h2 className="section-title">Yard</h2>
      {!snap && <Waiting online={online} />}
      {snap && (
        <div className="card" style={{ marginBottom: 18 }}>
          <div className="setting">
            <div><b>Active warehouse</b><span>Switches the live yard, dashboard and reports to this site.</span></div>
            <select className="btn" value={snap.siteIndex} onChange={(e) => api.setSite(Number(e.target.value))} aria-label="Active warehouse">
              {SITES.map((s, i) => <option key={s.code} value={i}>{s.code} · {s.name}</option>)}
            </select>
          </div>
          <div className="setting">
            <div><b>Simulation speed</b><span>How fast yard time runs. Paused freezes trucks and forklifts.</span></div>
            <div className="seg">
              {SPEEDS.map(([v, label]) => <button key={v} aria-pressed={snap.speed === v} onClick={() => api.setSpeed(v)}>{label}</button>)}
            </div>
          </div>
        </div>
      )}

      <h2 className="section-title">Connection</h2>
      <div className="card">
        <div className="setting">
          <div><b>API server</b><span>Set NEXT_PUBLIC_API_URL to point the dashboard at another server.</span></div>
          <code>{API}</code>
        </div>
      </div>
    </PageShell>
  );
}
