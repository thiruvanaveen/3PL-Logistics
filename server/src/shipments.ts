// REST endpoints for the `shipments` table (SQLite, see db.ts).
import { Router } from 'express';
import { db } from './db';
import { SITES } from '../../shared/constants';

export interface Shipment {
  id: number; ref: string; kind: 'load' | 'unload'; party: string; site: string;
  pallets: number; done: number; status: string; createdAt: string;
}

const STATUSES = ['scheduled', 'in progress', 'completed', 'cancelled'];
const SITE_CODES = SITES.map((s) => s.code);

const q = {
  list: db.prepare('SELECT * FROM shipments ORDER BY id DESC'),
  listBySite: db.prepare('SELECT * FROM shipments WHERE site = ? ORDER BY id DESC'),
  byRef: db.prepare('SELECT * FROM shipments WHERE ref = ?'),
  insert: db.prepare('INSERT INTO shipments (ref, kind, party, site, pallets, done, status) VALUES (@ref, @kind, @party, @site, @pallets, @done, @status)'),
  update: db.prepare('UPDATE shipments SET kind=@kind, party=@party, site=@site, pallets=@pallets, done=@done, status=@status WHERE ref=@ref'),
  remove: db.prepare('DELETE FROM shipments WHERE ref = ?'),
  maxRef: db.prepare("SELECT MAX(CAST(SUBSTR(ref, 5) AS INTEGER)) AS n FROM shipments WHERE ref LIKE 'SHP-%'"),
};

/** Checks a full shipment body; returns an error message or null. */
function invalid(s: any): string | null {
  if (!['load', 'unload'].includes(s.kind)) return "kind must be 'load' or 'unload'";
  if (typeof s.party !== 'string' || !s.party.trim()) return 'party is required';
  if (!SITE_CODES.includes(s.site)) return `site must be one of ${SITE_CODES.join(', ')}`;
  if (!Number.isInteger(s.pallets) || s.pallets < 1) return 'pallets must be a positive integer';
  if (!Number.isInteger(s.done) || s.done < 0 || s.done > s.pallets) return 'done must be between 0 and pallets';
  if (!STATUSES.includes(s.status)) return `status must be one of ${STATUSES.join(', ')}`;
  return null;
}

export const shipments = Router();

// GET /api/shipments            all shipments (newest first)
// GET /api/shipments?site=WH-01 only one site
shipments.get('/', (req, res) => {
  const site = req.query.site;
  res.json(typeof site === 'string' ? q.listBySite.all(site) : q.list.all());
});

shipments.get('/:ref', (req, res) => {
  const row = q.byRef.get(req.params.ref);
  if (!row) return res.status(404).json({ error: 'shipment not found' });
  res.json(row);
});

// POST /api/shipments  { kind, party, site, pallets, done?, status?, ref? }  ref is generated when omitted
shipments.post('/', (req, res) => {
  const b = req.body ?? {};
  const s = {
    ref: b.ref ?? `SHP-${((q.maxRef.get() as { n: number | null }).n ?? 78430) + 1}`,
    kind: b.kind, party: typeof b.party === 'string' ? b.party.trim() : b.party, site: b.site,
    pallets: b.pallets, done: b.done ?? 0, status: b.status ?? 'scheduled',
  };
  const err = invalid(s);
  if (err) return res.status(400).json({ error: err });
  if (q.byRef.get(s.ref)) return res.status(409).json({ error: `shipment ${s.ref} already exists` });
  q.insert.run(s);
  res.status(201).json(q.byRef.get(s.ref));
});

// PATCH /api/shipments/:ref  any subset of { kind, party, site, pallets, done, status }
shipments.patch('/:ref', (req, res) => {
  const cur = q.byRef.get(req.params.ref) as Shipment | undefined;
  if (!cur) return res.status(404).json({ error: 'shipment not found' });
  const b = req.body ?? {};
  const s = { ...cur, ...pick(b, ['kind', 'party', 'site', 'pallets', 'done', 'status']), ref: cur.ref };
  const err = invalid(s);
  if (err) return res.status(400).json({ error: err });
  q.update.run(s);
  res.json(q.byRef.get(cur.ref));
});

shipments.delete('/:ref', (req, res) => {
  const r = q.remove.run(req.params.ref);
  if (!r.changes) return res.status(404).json({ error: 'shipment not found' });
  res.status(204).end();
});

function pick(o: any, keys: string[]) {
  const out: any = {};
  for (const k of keys) if (o[k] !== undefined) out[k] = o[k];
  return out;
}
