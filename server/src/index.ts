import express from 'express';
import cors from 'cors';
import { Sim } from './sim';
import { SITES } from '../../shared/constants';
import { shipments } from './shipments';
import { WhSim, whQueries } from './whsim';

const PORT = Number(process.env.PORT || 4000);
const ORIGIN = process.env.CORS_ORIGIN || 'http://localhost:3000';

const sim = new Sim();
const wh = new WhSim(); // warehouse interior (picking, packing, inventory movements)

// Fixed 20 Hz simulation steps, driven by wall-clock time. Speed scales how much sim time passes per real second.
// The yard and the warehouse interior each have their own speed.
const STEP = 0.05;
let last = performance.now(), acc = 0, accWh = 0;
setInterval(() => {
  const now = performance.now(), real = Math.min(0.25, (now - last) / 1000);
  last = now;
  acc += real * sim.speed; accWh += real * wh.speed;
  while (acc >= STEP) { sim.step(STEP); acc -= STEP; }
  while (accWh >= STEP) { wh.step(STEP); accWh -= STEP; }
}, 25);
setInterval(() => whQueries.pruneMovements(), 10 * 60 * 1000); // keep the movement log to the latest 20,000 rows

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

/* ---------------- warehouse interior ---------------- */
app.get('/api/wh/stream', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  const send = () => res.write(`data: ${JSON.stringify(wh.snapshot())}\n\n`);
  send();
  const id = setInterval(send, 100);
  req.on('close', () => clearInterval(id));
});
const limit = (v: unknown, def: number) => Math.min(500, Math.max(1, Number(v) || def));
app.get('/api/wh/summary', (_req, res) => res.json({ ...wh.summary(), speed: wh.speed, byStatus: whQueries.counts() }));
app.get('/api/wh/orders', (req, res) => res.json(whQueries.orders(limit(req.query.limit, 50))));
app.get('/api/wh/movements', (req, res) => {
  const type = typeof req.query.type === 'string' ? req.query.type.toUpperCase() : undefined;
  if (type && !['RECEIVE', 'PUTAWAY', 'REPLEN', 'PICK', 'PACK', 'SHIP'].includes(type)) return res.status(400).json({ error: 'unknown movement type' });
  res.json(whQueries.movements(limit(req.query.limit, 100), type));
});
app.get('/api/wh/stock', (req, res) => res.json(whQueries.stock(typeof req.query.sku === 'string' ? req.query.sku : undefined)));
app.post('/api/wh/speed', (req, res) => {
  const s = Number(req.body?.speed);
  if (![0, 1, 2, 4].includes(s)) return res.status(400).json({ error: 'speed must be 0, 1, 2 or 4' });
  wh.speed = s; res.json({ speed: s });
});
app.post('/api/wh/agents/:id/stop', (req, res) => {
  const a = wh.agent(req.params.id); if (!a) return res.status(404).json({ error: 'unknown forklift, picker or packer' });
  a.paused = !a.paused; res.json({ paused: a.paused });
});
app.post('/api/wh/agents/:id/charge', (req, res) => {
  const a = wh.agent(req.params.id); if (!a) return res.status(404).json({ error: 'unknown forklift, picker or packer' });
  a.chargeUntil = wh.time < a.chargeUntil ? 0 : wh.time + 25;
  res.json({ charging: wh.time < a.chargeUntil });
});

app.listen(PORT, () => console.log(`Yardflow API on http://localhost:${PORT}`));
