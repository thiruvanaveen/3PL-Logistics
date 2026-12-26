import express from 'express';
import cors from 'cors';
import { Sim } from './sim';
import { SITES } from '../../shared/constants';
import { shipments } from './shipments';

const PORT = Number(process.env.PORT || 4000);
const ORIGIN = process.env.CORS_ORIGIN || 'http://localhost:3000';

const sim = new Sim();

// Fixed 20 Hz simulation steps, driven by wall-clock time. Speed scales how much sim time passes per real second.
const STEP = 0.05;
let last = performance.now(), acc = 0;
setInterval(() => {
  const now = performance.now();
  acc += Math.min(0.25, (now - last) / 1000) * sim.speed;
  last = now;
  while (acc >= STEP) { sim.step(STEP); acc -= STEP; }
}, 25);

const app = express();
// CORS_ORIGIN is a comma-separated list; `*` inside an entry matches any characters (for Vercel preview URLs).
const ORIGINS = ORIGIN.split(',').map((o) => o.trim()).filter(Boolean)
  .map((o) => (o.includes('*') ? new RegExp('^' + o.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*') + '$') : o));
app.use(cors({ origin: ORIGINS }));
app.use(express.json());

app.get('/api/health', (_req, res) => res.json({ ok: true, time: sim.time, trucks: sim.trucks.length }));
app.get('/api/sites', (_req, res) => res.json(SITES));
app.use('/api/shipments', shipments); // stored in SQLite (server/yardflow.db)
app.get('/api/snapshot',(_req, res) => res.json(sim.snapshot()));

// Live state: one Server-Sent Events stream at 10 Hz. The client interpolates between messages.
app.get('/api/stream', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  const send = () => res.write(`data: ${JSON.stringify(sim.snapshot())}\n\n`);
  send();
  const id = setInterval(send, 100);
  req.on('close', () => clearInterval(id));
});

app.post('/api/speed', (req, res) => {
  const s = Number(req.body?.speed);
  if (![0, 1, 2, 4].includes(s)) return res.status(400).json({ error: 'speed must be 0, 1, 2 or 4' });
  sim.speed = s; res.json({ speed: s });
});
app.post('/api/site', (req, res) => {
  const i = Number(req.body?.index);
  if (!Number.isInteger(i) || i < 0 || i >= SITES.length) return res.status(400).json({ error: 'unknown site' });
  sim.setSite(i); res.json({ siteIndex: i });
});
function forklift(req: express.Request, res: express.Response) {
  const f = sim.fls[Number(req.params.i)];
  if (!f) { res.status(404).json({ error: 'unknown forklift' }); return null; }
  return f;
}
app.post('/api/forklifts/:i/stop', (req, res) => {
  const f = forklift(req, res); if (!f) return;
  f.paused = !f.paused; res.json({ paused: f.paused });
});
app.post('/api/forklifts/:i/charge', (req, res) => {
  const f = forklift(req, res); if (!f) return;
  f.chargeUntil = sim.time < f.chargeUntil ? 0 : sim.time + 25;
  res.json({ charging: sim.time < f.chargeUntil });
});

app.listen(PORT, () => console.log(`Yardflow API on http://localhost:${PORT}`));
