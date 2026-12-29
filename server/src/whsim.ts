// Warehouse interior simulation: receiving, putaway, picking, packing and shipping.
// Same pattern as the yard (sim.ts): pure TypeScript, no rendering, the server steps it at 20 Hz and streams snapshots.
// Every stock movement is written to SQLite (tables products, locations, stock, orders, order_lines, movements).
import { db } from './db';
import {
  WH, rackIndex, RACK_SLOTS, bayZ, pickZ,
  type OrderStatus, type MoveType, type AgentKind,
  type WhSnapshot, type WhAgentDTO, type WhOrderDTO, type WhMoveDTO, type WhBoxDTO, type WhPalletDTO,
  type WhTruckDTO, type WhTruckState,
} from '../../shared/wh';
import { BRANDS } from '../../shared/constants';

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
function angDiff(to: number, from: number) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
const H = Math.PI / 2; // facing: north -H, south +H, west PI, east 0

/* ------------------------------------------------------------------ database */
db.exec(`
  CREATE TABLE IF NOT EXISTS products (
    sku TEXT PRIMARY KEY, name TEXT NOT NULL, pick_loc TEXT NOT NULL, pallet_qty INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS locations (
    code TEXT PRIMARY KEY, zone TEXT NOT NULL, kind TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS stock (
    sku TEXT NOT NULL, loc TEXT NOT NULL, qty INTEGER NOT NULL, PRIMARY KEY (sku, loc)
  );
  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY, customer TEXT NOT NULL, status TEXT NOT NULL, units INTEGER NOT NULL,
    picker TEXT, packer TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), shipped_at TEXT
  );
  CREATE TABLE IF NOT EXISTS order_lines (
    order_id TEXT NOT NULL, sku TEXT NOT NULL, qty INTEGER NOT NULL, picked INTEGER NOT NULL DEFAULT 0, loc TEXT NOT NULL,
    PRIMARY KEY (order_id, sku)
  );
  CREATE TABLE IF NOT EXISTS movements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    type TEXT NOT NULL, sku TEXT NOT NULL, qty INTEGER NOT NULL,
    from_loc TEXT NOT NULL, to_loc TEXT NOT NULL, operator TEXT NOT NULL, order_id TEXT
  );
  CREATE INDEX IF NOT EXISTS movements_ts ON movements (ts);
`);

const side = (s: number) => (s ? 'E' : 'W');
const two = (n: number) => String(n).padStart(2, '0');
export const rackLoc = (a: number, s: number, b: number, l: number) => `R${a + 1}${side(s)}-${two(b + 1)}-${l + 1}`;
export const pickLoc = (a: number, s: number, b: number, l: number) => `P${a + 1}${side(s)}-${two(b + 1)}-${l + 1}`;

// Invented, generic catalogue (no real brands).
const CATALOGUE = [
  'Ceramic mug 350 ml', 'Steel water bottle', 'Cotton tea towel', 'Bamboo cutting board', 'Glass storage jar', 'LED desk lamp',
  'Wool throw blanket', 'Scented candle', 'Notebook A5 dotted', 'Gel pen pack', 'Phone stand', 'USB-C cable 1 m',
  'Wireless mouse', 'Laptop sleeve 14"', 'Yoga mat', 'Resistance bands', 'Running socks', 'Travel pillow',
  'Plant pot 15 cm', 'Garden gloves', 'Spice rack', 'Chef knife 20 cm', 'Kids puzzle 100 pc', 'Board game classic',
];
const SKUS = CATALOGUE.map((_, k) => 'SKU-' + (1001 + k));
// each product lives in one pick slot, spread over the three pick aisles
const PICK_OF = SKUS.map((_, k) => {
  const idx = (k * 7 + (k % 3)) % (WH.pickAisles.length * 2 * WH.pickBays * WH.pickLevels.length);
  const l = idx % 3, b = Math.floor(idx / 3) % WH.pickBays, as = Math.floor(idx / (3 * WH.pickBays)), a = as >> 1, s = as & 1;
  return { a, s, b, l, loc: pickLoc(a, s, b, l) };
});

function seed() {
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM products').get() as { n: number };
  if (n > 0) return;
  let r = 7;
  const srnd = () => ((r = (r * 16807) % 2147483647) / 2147483647); // seeded so every fresh install looks the same
  const tx = db.transaction(() => {
    const loc = db.prepare('INSERT OR IGNORE INTO locations (code, zone, kind) VALUES (?,?,?)');
    for (let a = 0; a < WH.aisles.length; a++) for (let s = 0; s < 2; s++) for (let b = 0; b < WH.bays; b++) for (let l = 0; l < WH.levels.length; l++) loc.run(rackLoc(a, s, b, l), 'Storage', 'rack');
    for (let a = 0; a < 3; a++) for (let s = 0; s < 2; s++) for (let b = 0; b < WH.pickBays; b++) for (let l = 0; l < WH.pickLevels.length; l++) loc.run(pickLoc(a, s, b, l), 'Pick', 'shelf');
    WH.recvDoors.forEach((_, i) => loc.run(`RCV-0${i + 1}`, 'Receiving', 'dock'));
    [1, 2, 3].forEach((i) => loc.run(`TOTE-0${i}`, 'Pick', 'tote'));
    [1, 2].forEach((i) => { loc.run(`PACK-0${i}`, 'Pack', 'station'); loc.run(`SHIP-0${i}`, 'Shipping', 'dock'); });

    const prod = db.prepare('INSERT INTO products (sku, name, pick_loc, pallet_qty) VALUES (?,?,?,?)');
    const st = db.prepare('INSERT INTO stock (sku, loc, qty) VALUES (?,?,?) ON CONFLICT(sku, loc) DO UPDATE SET qty = qty + excluded.qty');
    SKUS.forEach((sku, k) => {
      const qty = [24, 36, 48, 60][k % 4];
      prod.run(sku, CATALOGUE[k], PICK_OF[k].loc, qty);
      st.run(sku, PICK_OF[k].loc, 40 + Math.floor(srnd() * 80));
    });
    // racks start a little over half full
    for (let a = 0; a < WH.aisles.length; a++) for (let s = 0; s < 2; s++) for (let b = 0; b < WH.bays; b++) for (let l = 0; l < WH.levels.length; l++) {
      if (srnd() < 0.55) { const k = Math.floor(srnd() * SKUS.length); st.run(SKUS[k], rackLoc(a, s, b, l), [24, 36, 48, 60][k % 4]); }
    }
  });
  tx();
}
seed();

const stmt = {
  dec: db.prepare('UPDATE stock SET qty = qty - ? WHERE sku = ? AND loc = ?'),
  inc: db.prepare('INSERT INTO stock (sku, loc, qty) VALUES (?,?,?) ON CONFLICT(sku, loc) DO UPDATE SET qty = qty + excluded.qty'),
  clean: db.prepare('DELETE FROM stock WHERE qty <= 0'),
  move: db.prepare('INSERT INTO movements (type, sku, qty, from_loc, to_loc, operator, order_id) VALUES (?,?,?,?,?,?,?)'),
  order: db.prepare('INSERT INTO orders (id, customer, status, units) VALUES (?,?,?,?)'),
  line: db.prepare('INSERT INTO order_lines (order_id, sku, qty, loc) VALUES (?,?,?,?)'),
  status: db.prepare('UPDATE orders SET status = ?, picker = ?, packer = ?, shipped_at = CASE WHEN ? = \'Shipped\' THEN datetime(\'now\') ELSE shipped_at END WHERE id = ?'),
  picked: db.prepare('UPDATE order_lines SET picked = ? WHERE order_id = ? AND sku = ?'),
};
/** Rack slot index back to aisle, side, bay and level (inverse of rackIndex). */
export function rackSlot(idx: number) {
  const L = WH.levels.length, l = idx % L, b = Math.floor(idx / L) % WH.bays, as = Math.floor(idx / (L * WH.bays));
  return { a: as >> 1, s: as & 1, b, l };
}
/** Locations outside the building (no stock row): suppliers, carriers and the trucks at the shipping docks. */
const isExternal = (loc: string) => loc === 'SUPPLIER' || loc === 'CARRIER' || loc.startsWith('TRK-');

/* ---------------------------------------------------------------- agents */
interface Step {
  t: 'goto' | 'face' | 'fork' | 'wait';
  x?: number; z?: number; a?: number; h?: number; d?: number;
  rev?: boolean; hold?: boolean; status?: string;
  st?: number; el?: number; fn0?: () => void; fn?: () => void;
}
interface Circle { lx: number; r: number; cart?: boolean }

export class Agent {
  id: string; name: string; operator: string;
  x: number; z: number; a: number; v = 0;
  ca: number;                      // pickers: heading of the cart (it only turns while walking)
  forkY = 0; forkT = 0;
  queue: Step[] = [];
  carrying: string | null = null; cart = 0; holding = false;
  status = 'Idle'; task = ''; battery: number; moves = 0;
  paused = false; chargeUntil = 0; waitT = 0; blockedBy: Agent | null = null;
  order: Order | null = null;
  aisle = -1;                      // forklifts: the rack aisle it is working in (one forklift per aisle)
  circles: Circle[]; front: number; rear: number; halfW: number; speed: number; prio: number; lastDir: number;
  homeX: number; homeZ: number; homeA: number;

  constructor(public sim: WhSim, public kind: AgentKind, public i: number, x: number, z: number, a: number, operator: string) {
    const pre = kind === 'forklift' ? 'FL' : kind === 'picker' ? 'PK' : 'PA';
    this.id = `${pre}-0${i + 1}`; this.name = this.id; this.operator = operator;
    this.x = this.homeX = x; this.z = this.homeZ = z; this.a = this.ca = this.homeA = a;
    this.battery = 92 - i * 11;
    if (kind === 'forklift') { this.circles = [{ lx: -0.4, r: 0.95 }, { lx: 1.5, r: 0.8 }]; this.front = 2.7; this.rear = 1.45; this.halfW = 0.75; this.speed = 3.2; }
    else { this.circles = [{ lx: 0, r: 0.35 }, { lx: 1.0, r: 0.45, cart: true }]; this.front = 1.55; this.rear = 0.45; this.halfW = 0.35; this.speed = 1.35; }
    this.prio = (kind === 'forklift' ? 0 : 10) + i; this.lastDir = a;
  }
  get charging() { return this.sim.time < this.chargeUntil; }
  isFree() { return !this.queue.length && !this.paused && !this.charging && !this.order && !this.carrying; }

  /** Same idea as the yard: something is ahead of me inside my path and closer than my stopping gap. */
  private blocked(gap: number, rev: boolean, dist: number): Agent | null {
    // look along the direction of travel: forwards, or behind when reversing
    const dir = rev ? this.a + Math.PI : this.a, reach = rev ? this.rear : this.front;
    const ca = Math.cos(dir), sa = Math.sin(dir);
    for (const o of this.sim.agents) {
      if (o === this || o.kind === 'packer') continue;
      for (const c of o.circles) {
        const ang = c.cart ? o.ca : o.a;
        const cx = o.x + Math.cos(ang) * c.lx, cz = o.z + Math.sin(ang) * c.lx;
        const dx = cx - this.x, dz = cz - this.z;
        const lx = dx * ca + dz * sa, lz = -dx * sa + dz * ca;
        // only look as far as this leg actually goes (plus the body), so a parked vehicle beyond the waypoint does not stop us
        if (lx > -0.2 && lx - c.r < Math.min(reach + gap, reach + dist + 0.15) && Math.abs(lz) < this.halfW + c.r + 0.1) {
          // stand-off (we are waiting on each other): whoever is moving away from the other goes first;
          // if neither is, the lower number goes first
          if (o.blockedBy === this) {
            const d0 = Math.hypot(o.x - this.x, o.z - this.z), d1 = Math.hypot(o.x - (this.x + ca * 0.3), o.z - (this.z + sa * 0.3));
            if (d1 > d0 + 0.05) continue;
            const od = o.lastDir, oAway = Math.hypot(this.x - (o.x + Math.cos(od) * 0.3), this.z - (o.z + Math.sin(od) * 0.3)) > d0 + 0.05;
            if (!oAway && this.prio < o.prio) continue;
          }
          return o;
        }
      }
    }
    return null;
  }

  update(dt: number) {
    this.forkY += clamp(this.forkT - this.forkY, -1.6 * dt, 1.6 * dt);
    this.v = 0; this.blockedBy = null;
    if (this.paused) { this.status = 'Stopped'; this.task = 'Stopped by supervisor'; return; }
    const s = this.queue[0];
    if (!s) { this.idle(dt); return; }
    if (s.status) this.status = s.status;
    if (!s.st) { s.st = 1; s.fn0?.(); }
    if (s.t === 'fork') {
      this.forkT = s.h!;
      if (!s.d || Math.abs(this.forkY - s.h!) < 0.02) this.done();
      return;
    }
    if (s.t === 'wait') {
      this.holding = !!s.hold;
      s.el = (s.el || 0) + dt;
      if (s.el >= s.d!) { this.holding = false; this.done(); }
      return;
    }
    if (s.t === 'face') {
      const d = angDiff(s.a!, this.a);
      if (Math.abs(d) < 0.03) { this.a = s.a!; this.done(); } else this.a += clamp(d, -4 * dt, 4 * dt);
      return;
    }
    // goto
    const dx = s.x! - this.x, dz = s.z! - this.z, dist = Math.hypot(dx, dz);
    if (dist < 0.05) { this.x = s.x!; this.z = s.z!; this.done(); return; }
    const want = s.rev ? Math.atan2(-dz, -dx) : Math.atan2(dz, dx);
    const df = angDiff(want, this.a);
    if (Math.abs(df) > 0.25) { this.a += clamp(df, -4 * dt, 4 * dt); return; }
    this.a += clamp(df, -4 * dt, 4 * dt);
    this.lastDir = s.rev ? this.a + Math.PI : this.a;
    const b = this.blocked(this.kind === 'forklift' ? 0.9 : 0.45, !!s.rev, dist);
    if (b) { this.blockedBy = b; this.waitT += dt; this.status = 'Giving way'; return; }
    this.waitT = 0;
    const vmax = s.rev ? this.speed * 0.6 : this.speed;
    const v = Math.min(vmax, 0.5 + dist * 1.6), st = Math.min(v * dt, dist);
    this.x += (dx / dist) * st; this.z += (dz / dist) * st; this.v = s.rev ? -v : v;
    if (!s.rev) this.ca = this.a;
    this.battery = Math.max(3, this.battery - dt * (this.kind === 'forklift' ? 0.1 : 0.03));
  }
  private done() { const s = this.queue.shift(); s?.fn?.(); }

  private idle(dt: number) {
    this.holding = false;
    const home = Math.hypot(this.x - this.homeX, this.z - this.homeZ);
    if (this.kind !== 'packer' && home > 0.1) { this.queue.push({ t: 'goto', x: this.homeX, z: this.homeZ }, { t: 'face', a: this.homeA }); return; }
    if (this.charging) {
      this.status = this.kind === 'forklift' ? 'Charging' : 'On break';
      this.task = this.kind === 'forklift' ? `On charger C${this.i + 1}` : 'Scanner charging';
      this.battery = Math.min(100, this.battery + dt * 2.5);
      return;
    }
    this.battery = Math.min(100, this.battery + dt * 0.3);
    if (this.battery < 18) { this.chargeUntil = this.sim.time + 30; return; }
    this.status = 'Idle';
    this.task = this.kind === 'forklift' ? 'Waiting for an inbound pallet' : this.kind === 'picker' ? 'Waiting for an order' : 'Waiting for totes';
  }

  /** Where it is going next: its position followed by the remaining waypoints, flattened [x, z, x, z, ...]. */
  route(): number[] {
    if (this.kind === 'packer') return [];
    const r = [this.x, this.z];
    for (const s of this.queue) if (s.t === 'goto') r.push(s.x!, s.z!);
    return r.length > 2 ? r.map((v) => Math.round(v * 100) / 100) : [];
  }
  dto(): WhAgentDTO {
    return {
      id: this.id, kind: this.kind, i: this.i, name: this.name, operator: this.operator,
      x: this.x, z: this.z, a: this.a, ca: this.ca, v: this.v, forkY: this.forkY,
      carrying: this.kind === 'picker' ? (this.cart ? `${this.cart} carton${this.cart > 1 ? 's' : ''}` : null) : this.carrying, cart: this.cart, holding: this.holding,
      status: this.status, task: this.task, battery: this.battery, moves: this.moves,
      paused: this.paused, charging: this.charging, orderId: this.order?.id ?? null,
      route: this.route(),
    };
  }
}

/* ---------------------------------------------------------------- orders */
interface Line { sku: string; name: string; qty: number; picked: number; slot: { a: number; s: number; b: number; l: number; loc: string } }
export class Order {
  status: OrderStatus = 'Queued';
  picked = 0; prog = 0;
  picker: Agent | null = null; packer: Agent | null = null; station = -1;
  ts: (number | null)[] = [Date.now(), null, null, null, null];
  t0: number; units: number;
  constructor(public id: string, public customer: string, public lines: Line[], sim: WhSim) {
    this.units = lines.reduce((n, l) => n + l.qty, 0); this.t0 = sim.time;
  }
  setStatus(s: OrderStatus) {
    this.status = s; this.prog = 0;
    const k = ['Queued', 'Picking', 'Packing', 'Packed', 'Shipped'].indexOf(s); this.ts[k] = Date.now();
    stmt.status.run(s, this.picker?.id ?? null, this.packer?.id ?? null, s, this.id);
  }
  dto(): WhOrderDTO {
    return {
      id: this.id, customer: this.customer, status: this.status,
      step: ['Queued', 'Picking', 'Packing', 'Packed', 'Shipped'].indexOf(this.status), prog: this.prog,
      units: this.units, picked: this.picked,
      lines: this.lines.map((l) => ({ sku: l.sku, name: l.name, qty: l.qty, picked: l.picked, loc: l.slot.loc })),
      picker: this.picker?.id ?? null, packer: this.packer?.id ?? null, ts: [...this.ts],
    };
  }
}

interface Box { id: string; order: Order; pts: [number, number][]; d: number; len: number; s: number }
// ready: full (or waited long enough) and waiting for FL-04; taken: FL-04 is on its way to lift it
interface OutPallet { id: string; lane: number; boxes: number; orders: Order[]; firstAt: number; ready: boolean; taken: boolean; x: number; z: number; s: number }
interface PathPt { x: number; z: number; a: number; rev: boolean; d: number }
interface Truck {
  id: string; brand: string; color: string; dock: number;
  path: PathPt[]; d: number; x: number; z: number; a: number; v: number;
  state: WhTruckState; loaded: number; pending: number; firstLoadAt: number; orders: Order[];
}
interface InPallet { id: string; door: number; sku: string; qty: number; z: number; s: number }
interface Station { i: number; queue: Order[]; current: Order | null; prog: number; dur: number }

const CUSTOMERS = ['Harlow Market', 'Greenmark', 'Casa Orlano', 'Loom Street', 'Plainware', 'Voltary', 'Norrhem', 'Kettle & Finch', 'Bayridge Home', 'Millstone Co'];
const FORK_DRIVERS = ['Sam Farouk', 'Maya Chen', 'Leo Brandt', 'Rui Costa'];
const PICKERS = ['Ana Ruiz', 'Kofi Mensah', 'Iris Novak'];
const PACKERS = ['Dev Patel', 'Lena Fischer'];

/* ------------------------------------------------------------------- sim */
export class WhSim {
  time = 0; speed = 1;
  agents: Agent[] = [];
  forklifts: Agent[] = []; pickers: Agent[] = []; packers: Agent[] = [];
  orders: Order[] = []; shipped: Order[] = [];
  rack: (string | null)[] = new Array(RACK_SLOTS).fill(null);
  pickQty = new Map<string, number>();          // pick slot location -> units
  inbound: (InPallet | null)[] = WH.recvDoors.map(() => null);
  out: OutPallet[] = [];
  trucks: Truck[] = []; truckT = 1; truckSeq = 4810;
  shipFork!: Agent;                             // FL-04: moves full pallets from Shipping into the trucks
  boxes: Box[] = [];
  stations: Station[] = WH.stations.map((_, i) => ({ i, queue: [], current: null, prog: 0, dur: 1 }));
  moves: WhMoveDTO[] = [];
  orderT = 0.5; inboundT = 2; seq = 1; orderSeq = 10420; laneNext = 0;
  unitsToday = 0; shippedToday = 0; accuracy = 99.6; pickTimes: number[] = [];
  names = new Map<string, string>();

  constructor() {
    const prods = db.prepare('SELECT sku, name FROM products').all() as { sku: string; name: string }[];
    prods.forEach((p) => this.names.set(p.sku, p.name));
    // racks and pick faces come back exactly as the database left them
    const rows = db.prepare('SELECT sku, loc, qty FROM stock WHERE qty > 0').all() as { sku: string; loc: string; qty: number }[];
    for (const r of rows) {
      const m = /^R(\d)([WE])-(\d\d)-(\d)$/.exec(r.loc);
      if (m) this.rack[rackIndex(+m[1] - 1, m[2] === 'E' ? 1 : 0, +m[3] - 1, +m[4] - 1)] = r.sku;
      else if (r.loc.startsWith('P')) this.pickQty.set(r.loc, r.qty);
    }
    // anything that was half-way through the process when the server stopped is cleared, and open orders are cancelled
    db.prepare("DELETE FROM stock WHERE loc LIKE 'RCV-%' OR loc LIKE 'TOTE-%' OR loc LIKE 'PACK-%' OR loc LIKE 'SHIP-%'").run();
    db.prepare("UPDATE orders SET status = 'Cancelled' WHERE status NOT IN ('Shipped', 'Cancelled')").run();
    const today = db.prepare("SELECT COALESCE(SUM(qty), 0) AS u FROM movements WHERE type = 'PICK' AND ts >= strftime('%Y-%m-%dT00:00:00Z','now')").get() as { u: number };
    this.unitsToday = today.u;
    const sh = db.prepare("SELECT COUNT(*) AS n FROM orders WHERE status = 'Shipped' AND shipped_at >= date('now')").get() as { n: number };
    this.shippedToday = sh.n;
    const last = db.prepare("SELECT MAX(CAST(SUBSTR(id, 5) AS INTEGER)) AS m FROM orders").get() as { m: number | null };
    if (last.m) this.orderSeq = last.m;
    this.moves = (db.prepare('SELECT id, ts, type, sku, qty, from_loc, to_loc, operator FROM movements ORDER BY id DESC LIMIT 15').all() as
      { id: number; ts: string; type: MoveType; sku: string; qty: number; from_loc: string; to_loc: string; operator: string }[])
      .map((m) => ({ id: m.id, t: Date.parse(m.ts), type: m.type, sku: m.sku, qty: m.qty, from: m.from_loc, to: m.to_loc, operator: m.operator }));

    WH.recvDoors.forEach((x, i) => this.forklifts.push(new Agent(this, 'forklift', i, x, WH.forkHomeZ, -H, FORK_DRIVERS[i])));
    WH.pickAisles.forEach((x, i) => this.pickers.push(new Agent(this, 'picker', i, x + this.lane(i), WH.pickNorthZ + this.lane(i), H, PICKERS[i])));
    WH.stations.forEach((s, i) => this.packers.push(new Agent(this, 'packer', i, s.x, s.z - 1.45, H, PACKERS[i])));
    const SH = WH.shipForkHome;
    this.shipFork = new Agent(this, 'forklift', WH.recvDoors.length, SH.x, SH.z, -H, FORK_DRIVERS[3]);
    this.agents = [...this.forklifts, this.shipFork, ...this.pickers, ...this.packers];
    WH.shipLanes.forEach((_, k) => this.newOutPallet(k));

    for (let k = 0; k < 3; k++) this.newOrder();
    for (let k = 0; k < 400; k++) this.step(0.05); // warm up so the first visitor sees work in progress
  }
  nextId(p: string) { return p + '-' + this.seq++; }
  /** pickers keep to their own lane (left, middle, right) so they can pass each other in aisles and corridors */
  lane(i: number) { return (i - 1) * 1.0; }
  agent(id: string) { return this.agents.find((a) => a.id === id); }

  /** One stock movement: updates stock, writes the movement row, and adds it to the live feed. */
  move(type: MoveType, sku: string, qty: number, from: string, to: string, operator: string, orderId: string | null = null) {
    const tx = db.transaction(() => {
      if (!isExternal(from)) stmt.dec.run(qty, sku, from);
      if (!isExternal(to)) stmt.inc.run(sku, to, qty);
      stmt.clean.run();
      return stmt.move.run(type, sku, qty, from, to, operator, orderId).lastInsertRowid as number;
    });
    const id = tx();
    this.moves.unshift({ id, t: Date.now(), type, sku, qty, from, to, operator });
    if (this.moves.length > 15) this.moves.length = 15;
  }

  /* ---------- orders ---------- */
  private newOrder() {
    const n = 1 + Math.floor(Math.random() * 3), used = new Set<number>(), lines: Line[] = [];
    while (lines.length < n) {
      const k = Math.floor(Math.random() * SKUS.length); if (used.has(k)) continue; used.add(k);
      lines.push({ sku: SKUS[k], name: this.names.get(SKUS[k]) ?? SKUS[k], qty: 1 + Math.floor(Math.random() * 3), picked: 0, slot: PICK_OF[k] });
    }
    const o = new Order('ORD-' + ++this.orderSeq, pick(CUSTOMERS), lines, this);
    stmt.order.run(o.id, o.customer, o.status, o.units);
    lines.forEach((l) => stmt.line.run(o.id, l.sku, l.qty, l.slot.loc));
    this.orders.push(o);
  }

  /** Picker route: through the north corridor into each aisle, pick, then the south corridor to a packing table. */
  private startPicking(p: Agent, o: Order) {
    o.picker = p; p.order = o; o.setStatus('Picking');
    p.task = `Picking ${o.id}`; p.status = 'Picking';
    const L = this.lane(p.i), zN = WH.pickNorthZ + L, zS = WH.pickSouthZ + L;
    const lines = [...o.lines].sort((a, b) => a.slot.a - b.slot.a || a.slot.b - b.slot.b);
    const q: Step[] = [];
    let inAisle = -1;
    for (const ln of lines) {
      const ax = WH.pickAisles[ln.slot.a] + L, z = pickZ(ln.slot.b);
      if (inAisle !== ln.slot.a) {
        if (inAisle >= 0) q.push({ t: 'goto', x: WH.pickAisles[inAisle] + L, z: zN, status: 'Walking' });
        q.push({ t: 'goto', x: ax, z: zN, status: 'Walking' });
        inAisle = ln.slot.a;
      }
      q.push({ t: 'goto', x: ax, z, status: 'Walking' }, { t: 'face', a: ln.slot.s ? 0 : Math.PI });
      for (let u = 0; u < ln.qty; u++) {
        const last = u === ln.qty - 1;
        q.push({
          t: 'wait', d: 0.9, hold: true, status: 'Picking',
          fn: () => {
            ln.picked++; o.picked++; p.cart++; p.moves++; o.prog = o.picked / o.units;
            stmt.picked.run(ln.picked, o.id, ln.sku);
            if (last) this.pickLine(p, o, ln);
          },
        });
      }
      if (Math.random() < 0.006) q.push({ t: 'wait', d: 2.2, status: 'Rechecking item', fn: () => { this.accuracy = this.accuracy * 0.995; } });
    }
    const st = this.stations[0].queue.length + (this.stations[0].current ? 1 : 0) <= this.stations[1].queue.length + (this.stations[1].current ? 1 : 0) ? 0 : 1;
    const S = WH.stations[st], dropX = S.x + (p.i - 1) * 1.1, dropZ = S.z + 2.3;
    q.push(
      { t: 'goto', x: WH.pickAisles[inAisle] + L, z: zS, status: 'To packing' },
      { t: 'goto', x: dropX, z: zS, status: 'To packing' },
      { t: 'goto', x: dropX, z: dropZ, status: 'To packing' },
      { t: 'face', a: -H },
      { t: 'wait', d: 1.2, hold: true, status: 'Dropping tote', fn: () => { p.cart = 0; this.dropTote(p, o, st); } },
      { t: 'goto', x: dropX, z: zS, rev: true, status: 'Walking' },
      { t: 'goto', x: p.homeX, z: zS, status: 'Walking' },
      { t: 'goto', x: p.homeX, z: p.homeZ, status: 'Walking' },
      { t: 'face', a: p.homeA, fn: () => { p.task = ''; } },
    );
    p.queue = q;
  }
  private pickLine(p: Agent, o: Order, ln: Line) {
    this.accuracy = this.accuracy * 0.995 + 100 * 0.005;
    this.unitsToday += ln.qty; this.pickTimes.push(this.time);
    this.move('PICK', ln.sku, ln.qty, ln.slot.loc, `TOTE-0${p.i + 1}`, p.operator, o.id);
    const left = (this.pickQty.get(ln.slot.loc) ?? 0) - ln.qty;
    this.pickQty.set(ln.slot.loc, left);
    if (left < 12) this.replenish(ln.sku, ln.slot.loc, p.operator);
  }
  /** Pick face running low: a pallet of that product comes down from the racks (frees a rack slot). */
  private replenish(sku: string, loc: string, operator: string, fromIdx?: number) {
    let idx = fromIdx ?? this.rack.findIndex((s) => s === sku);
    const qty = 48;
    if (idx >= 0) {
      const { a, s, b, l } = rackSlot(idx);
      const from = rackLoc(a, s, b, l);
      const have = (db.prepare('SELECT qty FROM stock WHERE sku = ? AND loc = ?').get(sku, from) as { qty: number } | undefined)?.qty ?? qty;
      this.move('REPLEN', sku, have, from, loc, operator);
      this.rack[idx] = null;
      this.pickQty.set(loc, (this.pickQty.get(loc) ?? 0) + have);
    } else {
      idx = -1;
      this.move('RECEIVE', sku, qty, 'SUPPLIER', loc, operator); // no reserve stock: a direct top-up from the supplier
      this.pickQty.set(loc, (this.pickQty.get(loc) ?? 0) + qty);
    }
  }
  private dropTote(p: Agent, o: Order, st: number) {
    p.order = null;
    o.station = st; o.setStatus('Packing');
    this.stations[st].queue.push(o);
    p.task = 'Walking back';
  }

  /* ---------- packing, conveyor and shipping ---------- */
  private updateStations(dt: number) {
    this.stations.forEach((st, i) => {
      const pk = this.packers[i];
      if (pk.paused) { pk.status = 'Stopped'; return; }
      if (!st.current) {
        if (pk.charging) return;
        const o = st.queue.shift();
        if (!o) { pk.order = null; return; }
        st.current = o; st.prog = 0; st.dur = 3 + o.units * 0.8; o.packer = pk; pk.order = o;
        stmt.status.run('Packing', o.picker?.id ?? null, pk.id, 'Packing', o.id);
        pk.status = 'Packing'; pk.task = `Packing ${o.id}`;
      }
      const o = st.current!;
      st.prog = Math.min(1, st.prog + dt / st.dur); o.prog = st.prog; pk.holding = st.prog < 0.85;
      if (st.prog >= 1) {
        o.lines.forEach((l) => this.move('PACK', l.sku, l.qty, `TOTE-0${(o.picker?.i ?? 0) + 1}`, `PACK-0${i + 1}`, pk.operator, o.id));
        pk.moves++; o.setStatus('Packed');
        const S = WH.stations[i], sx = S.x + (i === 0 ? 1.0 : -1.0);
        const pts: [number, number][] = [[sx, WH.feederZ], [WH.conveyorX, WH.feederZ], [WH.conveyorX, WH.conveyorEndZ]];
        let len = 0; for (let k = 1; k < pts.length; k++) len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
        this.boxes.push({ id: this.nextId('box'), order: o, pts, d: 0, len, s: 0.01 });
        st.current = null; pk.order = null; pk.holding = false; pk.status = 'Idle'; pk.task = 'Waiting for totes';
      }
    });
  }
  private boxPos(b: Box): [number, number] {
    let d = b.d;
    for (let k = 1; k < b.pts.length; k++) {
      const [x0, z0] = b.pts[k - 1], [x1, z1] = b.pts[k], seg = Math.hypot(x1 - x0, z1 - z0);
      if (d <= seg) return [x0 + ((x1 - x0) * d) / seg, z0 + ((z1 - z0) * d) / seg];
      d -= seg;
    }
    return b.pts[b.pts.length - 1];
  }
  private updateBoxes(dt: number) {
    for (const b of this.boxes) {
      b.s = Math.min(1, b.s + dt * 3);
      const [x, z] = this.boxPos(b);
      // boxes queue on the belt: stop when another box is just ahead (closer to the end)
      const ahead = this.boxes.some((o) => {
        if (o === b || o.len - o.d >= b.len - b.d) return false;
        const [ox, oz] = this.boxPos(o);
        return Math.hypot(ox - x, oz - z) < 0.95;
      });
      if (!ahead) b.d = Math.min(b.len, b.d + dt * 1.5);
      b.order.prog = 0.7 * (b.d / b.len);
      if (b.d >= b.len) {
        const pl = this.out.find((p) => p.lane === this.laneNext % 2 && !p.ready) ?? this.out.find((p) => !p.ready);
        if (!pl) continue; // both pallets are full and waiting for a truck: wait at the end of the belt
        this.laneNext++;
        if (!pl.boxes) pl.firstAt = this.time;
        pl.boxes++; pl.orders.push(b.order); b.d = -1;
      }
    }
    this.boxes = this.boxes.filter((b) => b.d >= 0);
  }
  private newOutPallet(lane: number) {
    const L = WH.shipLanes[lane];
    this.out.push({ id: this.nextId('opal'), lane, boxes: 0, orders: [], firstAt: 0, ready: false, taken: false, x: L.x, z: L.z, s: 0.01 });
  }
  /** Outbound pallets fill up at Shipping; a full one waits for FL-04 and a truck at its dock. */
  private updateOut(dt: number) {
    for (const p of this.out) {
      p.s = Math.min(1, p.s + dt * 2);
      if (!p.ready) {
        p.orders.forEach((o) => { o.prog = 0.7 + 0.15 * Math.min(1, Math.max(p.boxes / 6, (this.time - p.firstAt) / 40)); });
        if (p.boxes >= 6 || (p.boxes > 0 && this.time - p.firstAt > 40)) p.ready = true;
      }
    }
    const f = this.shipFork;
    if (!f.isFree()) return;
    for (const p of this.out) {
      if (!p.ready || p.taken) continue;
      const t = this.trucks.find((k) => k.dock === WH.shipLanes[p.lane].dock && (k.state === 'Docked' || k.state === 'Loading') && k.loaded + k.pending < WH.truck.cap);
      if (t) { this.startLoading(f, p, t); return; }
    }
  }

  /**
   * FL-04 lifts a full pallet from its shipping lane (approaching from the east, clear of the conveyor), backs out,
   * drives to the dock door, raises the forks to the truck bed and pushes the pallet into the trailer.
   */
  private startLoading(f: Agent, p: OutPallet, t: Truck) {
    const L = WH.shipLanes[p.lane], z = L.z, SH = WH.shipForkHome, T = WH.truck, n = p.boxes;
    const doorX = WH.floor.x1 - 2.8;                // forklift centre when its forks reach into the trailer
    p.taken = true; t.pending++; t.state = 'Loading';
    f.task = `Load ${n} box${n > 1 ? 'es' : ''} into ${t.id} at dock S${t.dock + 1}`;
    f.queue = [
      { t: 'fork', h: 0.02, d: 1, status: 'To shipping lane' },
      { t: 'goto', x: SH.x, z, status: 'To shipping lane' }, { t: 'face', a: Math.PI },
      { t: 'goto', x: L.x + 2.05, z, status: 'To shipping lane' },
      { t: 'fork', h: 0.25, d: 1, status: 'Lifting pallet', fn: () => { this.out = this.out.filter((q) => q !== p); f.carrying = `1 pallet · ${n} boxes`; } },
      { t: 'goto', x: SH.x, z, rev: true, status: `To dock S${t.dock + 1}`, fn: () => this.newOutPallet(p.lane) },
      { t: 'face', a: 0 },
      { t: 'goto', x: doorX - 1.2, z, status: `To dock S${t.dock + 1}` },
      { t: 'fork', h: T.bedY - 0.02, d: 1, status: 'Raising to truck bed' },
      { t: 'goto', x: doorX, z, status: 'Loading truck' },
      {
        t: 'fork', h: T.bedY - 0.12, d: 1, status: 'Setting down',
        fn: () => {
          t.pending--; t.loaded++; if (t.loaded === 1) t.firstLoadAt = this.time;
          t.orders.push(...p.orders); f.carrying = null; f.moves++;
          for (const o of p.orders) {
            o.prog = 0.9;
            o.lines.forEach((l) => this.move('SHIP', l.sku, l.qty, `PACK-0${o.station + 1}`, t.id, f.operator, o.id));
          }
        },
      },
      { t: 'goto', x: SH.x, z, rev: true, status: 'Returning' },
      { t: 'fork', h: 0, d: 1, status: 'Lowering forks' },
      { t: 'goto', x: SH.x, z: SH.z, status: 'Returning' }, { t: 'face', a: -H, fn: () => { f.task = ''; } },
    ];
  }

  /* ---------- trucks outside the shipping docks ---------- */
  /** Arrive: down the road at x = inX, turn towards the docks, pull past, back up to the door. Leave: pull out, turn north. */
  private truckPath(dock: number, arriving: boolean): PathPt[] {
    const T = WH.truck, zD = WH.shipDocks[dock], R = T.turnR, pts: PathPt[] = [];
    const add = (x: number, z: number, a: number, rev = false) => {
      const p = pts[pts.length - 1];
      pts.push({ x, z, a, rev, d: p ? p.d + Math.hypot(x - p.x, z - p.z) : 0 });
    };
    // quarter turns to the left, angle on the circle going down from t0 to t1
    const arc = (cx: number, cz: number, t0: number, t1: number) => {
      for (let k = 1; k <= 14; k++) { const t = t0 + ((t1 - t0) * k) / 14; add(cx + R * Math.cos(t), cz + R * Math.sin(t), Math.atan2(-Math.cos(t), Math.sin(t))); }
    };
    if (arriving) {
      add(T.inX, T.spawnZ, H); add(T.inX, zD - R, H);
      arc(T.inX + R, zD - R, Math.PI, H);
      add(T.inX + R + 4, zD, 0);
      add(T.dockX, zD, 0, true);                  // reverse onto the dock
    } else {
      add(T.dockX, zD, 0); add(T.outX - R, zD, 0);
      arc(T.outX - R, zD - R, H, 0);
      add(T.outX, T.spawnZ, -H);
    }
    return pts;
  }
  private moveTruck(t: Truck, dt: number) {
    const P = t.path, end = P[P.length - 1].d;
    let k = 1; while (k < P.length - 1 && P[k].d <= t.d) k++;
    const rev = P[k].rev;
    // slow down before stopping: at the end of the path, or where it changes to reverse
    const r = P.findIndex((p) => p.rev), stopAt = !rev && r > 0 && P[r - 1].d > t.d ? P[r - 1].d : end;
    const v = Math.min(rev ? 1.8 : 4.5, 0.5 + (stopAt - t.d) * 0.8);
    t.d = Math.min(end, t.d + v * dt);
    while (k < P.length - 1 && P[k].d <= t.d) k++;
    const a = P[k - 1], b = P[k], u = b.d > a.d ? clamp((t.d - a.d) / (b.d - a.d), 0, 1) : 1;
    t.x = a.x + (b.x - a.x) * u; t.z = a.z + (b.z - a.z) * u; t.a = a.a + angDiff(b.a, a.a) * u;
    t.v = b.rev ? -v : v;
  }
  private updateTrucks(dt: number) {
    const T = WH.truck;
    // only one truck manoeuvres outside the docks at a time (their arrival and departure paths cross)
    const busy = () => this.trucks.some((t) => t.state === 'Arriving' || (t.state === 'Leaving' && t.z > -34));
    for (const t of this.trucks) {
      if (t.state === 'Arriving' || t.state === 'Leaving') {
        this.moveTruck(t, dt);
        if (t.d >= t.path[t.path.length - 1].d) {
          if (t.state === 'Arriving') { t.state = 'Docked'; t.v = 0; } else t.d = -1;
        }
        continue;
      }
      // at the dock: leave when full, or after a while with something on board (never in the middle of a load)
      if (t.pending === 0 && (t.loaded >= T.cap || (t.loaded > 0 && this.time - t.firstLoadAt > 120)) && !busy()) {
        t.state = 'Leaving'; t.path = this.truckPath(t.dock, false); t.d = 0;
        for (const o of t.orders) {
          o.setStatus('Shipped'); this.shippedToday++;
          this.orders = this.orders.filter((x) => x !== o);
          this.shipped.unshift(o); if (this.shipped.length > 6) this.shipped.length = 6;
        }
      }
    }
    this.trucks = this.trucks.filter((t) => t.d >= 0);
    // one truck manoeuvres at a time; the next one comes in for an empty dock
    this.truckT -= dt;
    if (busy() || this.truckT > 0) return;
    const free = WH.shipDocks.map((_, k) => k).filter((k) => !this.trucks.some((t) => t.dock === k && t.state !== 'Leaving'));
    if (!free.length) return;
    const k = pick(free), b = BRANDS[this.truckSeq % BRANDS.length];
    this.trucks.push({
      id: `TRK-${++this.truckSeq}`, brand: b.name, color: b.col, dock: k, path: this.truckPath(k, true), d: 0,
      x: T.inX, z: T.spawnZ, a: H, v: 0, state: 'Arriving', loaded: 0, pending: 0, firstLoadAt: 0, orders: [],
    });
    this.truckT = rnd(4, 9);
  }

  /* ---------- receiving and putaway ---------- */
  private updateInbound(dt: number) {
    this.inboundT -= dt;
    if (this.inboundT <= 0) {
      this.inboundT = rnd(22, 38);
      const free = this.inbound.map((p, i) => (p ? -1 : i)).filter((i) => i >= 0);
      if (free.length) {
        const door = pick(free), k = Math.floor(Math.random() * SKUS.length), qty = [24, 36, 48, 60][k % 4];
        this.inbound[door] = { id: this.nextId('ipal'), door, sku: SKUS[k], qty, z: WH.floor.z0 + 0.5, s: 1 };
        this.move('RECEIVE', SKUS[k], qty, 'SUPPLIER', `RCV-0${door + 1}`, 'Receiving');
      }
    }
    this.inbound.forEach((p) => { if (p && p.z < WH.recvZ) p.z = Math.min(WH.recvZ, p.z + dt * 2.5); });
    this.forklifts.forEach((f, i) => {
      const p = this.inbound[i];
      if (p && p.z >= WH.recvZ && f.isFree()) this.startPutaway(f, p);
    });
  }
  /** Lane of the cross aisle for a trip in direction dir (east +1 / west -1): two lanes so forklifts never meet head-on. */
  private crossLane(dir: number) { return WH.crossZ + (dir > 0 ? 1.1 : dir < 0 ? -1.1 : 0); }

  /**
   * Putaway: pick the pallet up at the receiving door, back out onto the cross aisle, drive along it to a rack aisle
   * that no other forklift is using, turn into the aisle, lift to the level and set the pallet down. Forklifts only
   * ever travel along the cross aisle and the rack aisles, never through the racks.
   */
  private startPutaway(f: Agent, p: InPallet) {
    const L = WH.levels.length, dx = WH.recvDoors[f.i];
    const freeIn = (a: number) => {
      const out: number[] = [];
      for (let s = 0; s < 2; s++) for (let b = 0; b < WH.bays; b++) for (let l = 0; l < L; l++) if (!this.rack[rackIndex(a, s, b, l)]) out.push(rackIndex(a, s, b, l));
      return out;
    };
    const taken = new Set(this.forklifts.filter((o) => o !== f).map((o) => o.aisle));
    const open = WH.aisles.map((_, a) => a).filter((a) => !taken.has(a)).sort((a, b) => Math.abs(WH.aisles[a] - dx) - Math.abs(WH.aisles[b] - dx));
    if (!open.length) return; // every aisle busy: try again next step
    // nearest open aisles first, with a little variety so all aisles get used
    let a = open.find((k) => freeIn(k).length && Math.random() < 0.6) ?? open.find((k) => freeIn(k).length) ?? open[0];
    let free = freeIn(a);
    if (!free.length) {
      // aisle full: send one pallet down to its pick face to make room
      const occ = this.rack.map((s, i) => (s && s !== 'reserved' && rackSlot(i).a === a ? i : -1)).filter((i) => i >= 0);
      const i0 = pick(occ), sku = this.rack[i0]!;
      this.replenish(sku, PICK_OF[SKUS.indexOf(sku)].loc, f.operator, i0);
      free = [i0];
    }
    const idx = pick(free), { s, b, l } = rackSlot(idx);
    a = rackSlot(idx).a;
    const ax = WH.aisles[a], z = bayZ(b), side = s ? 1 : -1, lv = WH.levels[l], loc = rackLoc(a, s, b, l);
    this.rack[idx] = 'reserved'; f.aisle = a;
    const zf = WH.recvZ + 2.05;                   // forks under the pallet
    const out = Math.sign(ax - dx), back = -out;  // direction along the cross aisle there and back
    const lane1 = this.crossLane(out), lane2 = this.crossLane(back);
    f.task = `Putaway ${p.sku} to ${loc}`;
    const q: Step[] = [
      { t: 'fork', h: 0.02, d: 1, status: 'To receiving' }, { t: 'face', a: -H },
      { t: 'goto', x: dx, z: zf, status: 'To receiving' },
      { t: 'fork', h: 0.25, d: 1, status: 'Lifting pallet', fn: () => { this.inbound[f.i] = null; f.carrying = `1 pallet · ${p.sku}`; } },
      { t: 'goto', x: dx, z: lane1, rev: true, status: 'Putaway' },
    ];
    if (out) q.push({ t: 'face', a: out > 0 ? 0 : Math.PI }, { t: 'goto', x: ax, z: lane1, status: `To aisle ${a + 1}` });
    q.push(
      { t: 'face', a: H }, { t: 'goto', x: ax, z, status: `Aisle ${a + 1}` },
      { t: 'face', a: s ? 0 : Math.PI },
      { t: 'fork', h: lv + 0.12, d: 1, status: `Raising to level ${l + 1}` },
      { t: 'goto', x: ax + side * 1.3, z, status: 'Putaway' },
      {
        t: 'fork', h: Math.max(0.02, lv - 0.08), d: 1, status: 'Setting down',
        fn: () => {
          this.rack[idx] = p.sku; f.carrying = null; f.moves++;
          this.move('PUTAWAY', p.sku, p.qty, `RCV-0${f.i + 1}`, loc, f.operator);
        },
      },
      { t: 'goto', x: ax, z, rev: true, status: 'Returning' },
      { t: 'fork', h: 0, d: 1, status: 'Lowering forks' }, { t: 'face', a: -H },
      { t: 'goto', x: ax, z: lane2, status: 'Returning', fn: () => { f.aisle = -1; } },
    );
    if (back) q.push({ t: 'face', a: back > 0 ? 0 : Math.PI }, { t: 'goto', x: dx, z: lane2, status: 'Returning' });
    q.push({ t: 'goto', x: dx, z: WH.forkHomeZ, status: 'Returning' }, { t: 'face', a: -H, fn: () => { f.task = ''; } });
    f.queue = q;
  }

  /* ---------- main step ---------- */
  step(dt: number) {
    this.time += dt;
    this.orderT -= dt;
    if (this.orderT <= 0) { if (this.orders.length < 9) this.newOrder(); this.orderT = rnd(7, 13); }
    for (const p of this.pickers) {
      if (!p.isFree()) continue;
      const o = this.orders.find((x) => x.status === 'Queued');
      if (o) this.startPicking(p, o);
    }
    for (const o of this.orders) if (o.status === 'Queued') o.prog = Math.min(0.9, (this.time - o.t0) / 20);
    this.updateInbound(dt);
    for (const a of this.agents) if (a.kind !== 'packer') a.update(dt);
    this.updateStations(dt);
    this.updateBoxes(dt);
    this.updateOut(dt);
    this.updateTrucks(dt);
    this.pickTimes = this.pickTimes.filter((t) => this.time - t < 600);
  }

  summary() {
    const open = this.orders.length;
    const span = Math.min(600, Math.max(60, this.time));
    return {
      open, unitsToday: this.unitsToday, shippedToday: this.shippedToday,
      pph: Math.round((this.pickTimes.length / span) * 3600), accuracy: Math.round(this.accuracy * 10) / 10,
    };
  }

  snapshot(): WhSnapshot {
    const pallets: WhPalletDTO[] = [];
    this.inbound.forEach((p, i) => { if (p) pallets.push({ id: p.id, x: WH.recvDoors[i], z: p.z, boxes: 0, s: p.s, sku: p.sku, kind: 'inbound' }); });
    this.out.forEach((p) => pallets.push({ id: p.id, x: p.x, z: p.z, boxes: p.boxes, s: Math.max(0, p.s), kind: 'outbound' }));
    const boxes: WhBoxDTO[] = this.boxes.map((b) => { const [x, z] = this.boxPos(b); return { id: b.id, x, y: WH.tableH, z, s: b.s, orderId: b.order.id }; });
    this.stations.forEach((st, i) => {
      if (st.current && st.prog > 0.15) { const S = WH.stations[i]; boxes.push({ id: 'pack-' + st.current.id, x: S.x, y: WH.tableH, z: S.z, s: Math.min(1, st.prog * 1.2), orderId: st.current.id }); }
    });
    return {
      time: this.time, speed: this.speed,
      kpi: this.summary(),
      agents: this.agents.map((a) => a.dto()),
      orders: [...this.orders, ...this.shipped].map((o) => o.dto()),
      moves: this.moves,
      rack: this.rack.map((s) => (s && s !== 'reserved' ? '1' : '0')).join(''),
      pallets, boxes,
      stations: this.stations.map((st) => ({ i: st.i, totes: st.queue.length, packing: st.current?.id ?? null, prog: st.prog })),
      trucks: this.trucks.map((t): WhTruckDTO => ({
        id: t.id, brand: t.brand, color: t.color, x: t.x, z: t.z, a: t.a, v: t.v,
        dock: t.dock, loaded: t.loaded, cap: WH.truck.cap, state: t.state,
      })),
    };
  }
}

/* ------------------------------------------------------------ read models for the REST endpoints */
export const whQueries = {
  orders: (limit: number) => {
    const orders = db.prepare('SELECT id, customer, status, units, picker, packer, created_at AS createdAt, shipped_at AS shippedAt FROM orders ORDER BY created_at DESC, id DESC LIMIT ?').all(limit) as { id: string }[];
    const lines = db.prepare('SELECT l.sku, p.name, l.qty, l.picked, l.loc FROM order_lines l JOIN products p ON p.sku = l.sku WHERE l.order_id = ?');
    return orders.map((o) => ({ ...o, lines: lines.all(o.id) }));
  },
  movements: (limit: number, type?: string) => type
    ? db.prepare('SELECT id, ts, type, sku, qty, from_loc AS "from", to_loc AS "to", operator, order_id AS orderId FROM movements WHERE type = ? ORDER BY id DESC LIMIT ?').all(type, limit)
    : db.prepare('SELECT id, ts, type, sku, qty, from_loc AS "from", to_loc AS "to", operator, order_id AS orderId FROM movements ORDER BY id DESC LIMIT ?').all(limit),
  stock: (sku?: string) => sku
    ? db.prepare('SELECT s.sku, p.name, s.loc, l.zone, s.qty FROM stock s JOIN products p ON p.sku = s.sku LEFT JOIN locations l ON l.code = s.loc WHERE s.sku = ? ORDER BY s.loc').all(sku)
    : db.prepare('SELECT s.sku, p.name, SUM(s.qty) AS qty, SUM(CASE WHEN l.zone = \'Pick\' THEN s.qty ELSE 0 END) AS pick, SUM(CASE WHEN l.zone = \'Storage\' THEN s.qty ELSE 0 END) AS storage, COUNT(*) AS locations FROM stock s JOIN products p ON p.sku = s.sku LEFT JOIN locations l ON l.code = s.loc GROUP BY s.sku ORDER BY s.sku').all(),
  counts: () => db.prepare('SELECT status, COUNT(*) AS n FROM orders GROUP BY status').all(),
  pruneMovements: () => db.prepare('DELETE FROM movements WHERE id < (SELECT MAX(id) - 20000 FROM movements)').run(),
};
