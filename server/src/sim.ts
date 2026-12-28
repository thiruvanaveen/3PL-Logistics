// Yard simulation. Pure TypeScript, no rendering: the server runs it and streams snapshots.
import {
  DOCK_X, R, DZ, ZL, ZF, RT, XS, BZ0, BZ1, X_IN, X_OUT, BX, SITES, BRANDS, PARTIES, DRIVERS,
} from '../../shared/constants';
import type {
  Snapshot, TruckDTO, TruckState, Tone, ForkliftDTO, CarDTO, CrateDTO,
} from '../../shared/types';

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const approach = (v: number, vT: number, dt: number, acc: number, dec: number) =>
  vT > v ? Math.min(vT, v + acc * dt) : Math.max(vT, v - dec * dt);
function angDiff(to: number, from: number) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Every vehicle is a few circles laid along its heading; that is all the collision model needs. */
interface Circle { lx: number; r: number }
interface Vehicle {
  x: number; z: number; a: number; v: number;
  circles: Circle[]; front: number; halfW: number;
  isCar?: boolean; state?: TruckState;
}

function blocked(sim: Sim, me: Vehicle, gap: number, filter: (o: Vehicle) => boolean) {
  const ca = Math.cos(me.a), sa = Math.sin(me.a);
  const all: Vehicle[] = [...sim.trucks, ...sim.cars];
  for (const o of all) {
    if (o === me || !filter(o)) continue;
    const oc = Math.cos(o.a), os = Math.sin(o.a);
    for (const c of o.circles) {
      const dx = o.x + oc * c.lx - me.x, dz = o.z + os * c.lx - me.z;
      const lx = dx * ca + dz * sa, lz = -dx * sa + dz * ca;
      if (lx > -1 && lx - c.r < me.front + gap && Math.abs(lz) < me.halfW + c.r + 0.4) return true;
    }
  }
  return false;
}
// What trucks give way to (the same-lane queue is handled by stopX instead).
const fTruckSide = (o: Vehicle) => !!o.isCar || o.state === 'EXIT';
const fCarSide = (o: Vehicle) => !!o.isCar;
const truckNear = (sim: Sim, xs: number) =>
  sim.trucks.some((t) => (t.state === 'ENTER' || (t.state === 'EXIT' && t.z > 19)) && Math.abs(t.x - xs) < 44);

/* ------------------------------------------------------------------ trucks */
export class Truck implements Vehicle {
  id: string; ship: string; party: string;
  brand = pick(BRANDS);
  kind: 'load' | 'unload' = Math.random() < 0.62 ? 'unload' : 'load';
  total = 4 + Math.floor(Math.random() * 3);
  done = 0; busy = false;
  state: TruckState = 'ENTER';
  x = X_IN; z = ZL; a = 0; v = 0; ang = 0; phaseT = 0;
  exitX = 0; dead = false;
  circles = [{ lx: -5, r: 1.9 }, { lx: -1.7, r: 1.9 }, { lx: 1.7, r: 1.9 }, { lx: 5, r: 1.9 }];
  front = 6.8; halfW = 1.45;
  onTime = Math.random() < 0.92;
  t0 = Date.now();
  slots: boolean[] = []; far: boolean[] = [];

  constructor(private sim: Sim, public dock: number) {
    this.id = 'TRK-' + (sim.tid += Math.floor(rnd(3, 40)));
    this.ship = '#SHP-' + (sim.sid += Math.floor(rnd(2, 30)));
    this.party = pick(PARTIES);
    for (let r = 0; r < 6; r++) {
      this.slots.push(this.kind === 'unload' && r < this.total);
      this.far.push(this.kind === 'unload' ? r < this.total : r < 2);
    }
  }
  get label() {
    switch (this.state) {
      case 'ENTER': return 'En route';
      case 'WAIT': return 'Waiting';
      case 'BACK': return 'Backing up';
      case 'DOCKED': case 'CLOSING': return 'Docked';
      case 'WORK': return this.kind === 'unload' ? 'Unloading' : 'Loading';
      case 'LEAVEWAIT': return 'Ready';
      case 'EXIT': return 'Leaving';
    }
  }
  get tone(): Tone { return this.state === 'WORK' ? 'ok' : this.state === 'EXIT' || this.state === 'LEAVEWAIT' ? 'idle' : 'info'; }
  get step() {
    return { ENTER: 1, WAIT: 1, BACK: 2, DOCKED: 2, WORK: 3, CLOSING: 3, LEAVEWAIT: 4, EXIT: 4 }[this.state];
  }

  update(dt: number) {
    const sim = this.sim, d = sim.docks[this.dock], DX = DOCK_X[this.dock], s = this.state;
    this.phaseT += dt;
    if (s === 'ENTER') {
      // east along the near lane, never closer than one truck length to the one ahead
      let stopX = DX + R;
      for (const o of sim.trucks) {
        if (o !== this && (o.state === 'ENTER' || o.state === 'WAIT' || o.state === 'BACK') && o.x > this.x) stopX = Math.min(stopX, o.x - 16.5);
      }
      const L = sim.lock;
      if (L && L.state === 'EXIT' && this.x < L.exitX) stopX = Math.min(stopX, L.exitX - 30); // keep clear of a truck swinging out
      const dist = stopX - this.x;
      let vT = Math.min(9, Math.sqrt(Math.max(0, 8 * dist)) + 0.5);
      if (dist <= 0.02) vT = 0;
      if (blocked(sim, this, 2 + (this.v * this.v) / 14, fTruckSide)) vT = 0;
      this.v = approach(this.v, vT, dt, 6, 12);
      let nx = this.x + this.v * dt;
      if (nx > stopX) nx = Math.max(this.x, stopX);
      this.x = nx;
      if (Math.abs(this.x - (DX + R)) < 0.05 && this.v < 0.3) { this.x = DX + R; this.v = 0; this.state = 'WAIT'; this.phaseT = 0; }
    } else if (s === 'WAIT') {
      this.v = 0;
      if (!sim.lock) { sim.lock = this; this.state = 'BACK'; this.ang = 0; this.phaseT = 0; }
    } else if (s === 'BACK') {
      const sp = 1.4 + 3.2 * Math.sin(Math.min(this.ang, Math.PI / 2) * 2);
      this.ang += (sp / R) * dt; this.v = -sp;
      if (this.ang >= Math.PI / 2) {
        this.ang = Math.PI / 2; this.x = DX; this.z = DZ; this.a = Math.PI / 2; this.v = 0;
        this.state = 'DOCKED'; this.phaseT = 0; sim.lock = null; d.truck = this;
      } else {
        this.a = this.ang; this.x = DX + R - R * Math.sin(this.ang); this.z = ZL - R * (1 - Math.cos(this.ang));
      }
    } else if (s === 'DOCKED') {
      this.v = 0; sim.doors[this.dock].target = 1;
      if (this.phaseT > 1.6) { this.state = 'WORK'; this.phaseT = 0; }
    } else if (s === 'WORK') {
      this.v = 0;
      if (this.done >= this.total && !this.busy) { this.state = 'CLOSING'; this.phaseT = 0; sim.doors[this.dock].target = 0; }
    } else if (s === 'CLOSING') {
      if (this.phaseT > 1.4) { this.state = 'LEAVEWAIT'; this.phaseT = 0; }
    } else if (s === 'LEAVEWAIT') {
      this.v = 0;
      let clear = !sim.lock;
      if (clear) {
        for (const q of sim.trucks) {
          if (q === this) continue;
          if (q.state === 'ENTER') { if (q.x > DX - 30 && q.x < DX + 11.5) clear = false; }
          else if ((q.state === 'WAIT' || q.state === 'BACK') && Math.abs(q.x - DX) < 11.5) clear = false;
        }
      }
      if (clear) { sim.lock = this; this.exitX = DX; this.state = 'EXIT'; this.phaseT = 0; this.v = 0; }
    } else if (s === 'EXIT') {
      // out of the bay, one wide turn onto the far lane, then west and away
      const vE = blocked(sim, this, 2 + (this.v * this.v) / 14, fTruckSide) ? 0 : 8;
      this.v = approach(this.v, vE, dt, 2.6, 12);
      if (this.a < Math.PI - 1e-4) {
        if (this.z < ZF - RT) this.z += this.v * dt;
        else {
          this.a = Math.min(Math.PI, this.a + (this.v * dt) / RT);
          this.x += Math.cos(this.a) * this.v * dt; this.z += Math.sin(this.a) * this.v * dt;
          if (this.a >= Math.PI - 1e-4) {
            this.a = Math.PI; this.z = ZF; d.truck = null; d.reserved = false;
            sim.served++; sim.onTime = sim.onTime * 0.96 + (this.onTime ? 100 : 86) * 0.04;
            if (sim.lock === this) sim.lock = null;
          }
        }
      } else this.x -= this.v * dt;
      if (this.x < X_OUT) this.dead = true;
    }
  }

  dto(): TruckDTO {
    return {
      id: this.id, ship: this.ship, party: this.party, brand: this.brand.name, brandColor: this.brand.col,
      dock: this.dock, kind: this.kind, total: this.total, done: this.done,
      state: this.state, label: this.label, tone: this.tone, step: this.step,
      x: this.x, z: this.z, a: this.a, v: this.v, ang: this.ang, t0: this.t0,
      slots: [...this.slots], far: [...this.far],
    };
  }
}

/* -------------------------------------------------------------------- cars */
let carSeq = 1;
export class Car implements Vehicle {
  id = 'car-' + carSeq++;
  isCar = true;
  type: 'car' | 'van' = Math.random() < 0.3 ? 'van' : 'car';
  color = pick(['carA', 'carB', 'carC', 'carD', 'truckShade']);
  xs: number; x: number; z: number; a: number; v: number; vmax = rnd(8, 12);
  circles: Circle[]; front: number; halfW: number; dead = false;
  constructor(private sim: Sim, public si: number, public dir: number) {
    this.xs = XS[si]; this.x = this.xs + (dir > 0 ? -2.4 : 2.4); this.z = dir > 0 ? -96 : 140;
    this.a = dir > 0 ? Math.PI / 2 : -Math.PI / 2; this.v = this.vmax;
    if (this.type === 'van') { this.circles = [{ lx: -1.5, r: 1.35 }, { lx: 1.5, r: 1.35 }]; this.front = 2.6; this.halfW = 1.0; }
    else { this.circles = [{ lx: -1.1, r: 1.25 }, { lx: 1.1, r: 1.25 }]; this.front = 2.2; this.halfW = 0.95; }
  }
  update(dt: number) {
    let vT = this.vmax;
    // give way to trucks on the main street, but never stop inside the junction
    const dist = this.dir > 0 ? (BZ0 - 0.4) - (this.z + this.front) : (this.z - this.front) - (BZ1 + 0.4);
    if (dist > -0.3 && dist < 60 && truckNear(this.sim, this.xs)) vT = Math.min(vT, Math.sqrt(2 * 5 * Math.max(dist, 0)));
    if (blocked(this.sim, this, 1.5 + (this.v * this.v) / 12, fCarSide)) vT = 0;
    this.v = approach(this.v, vT, dt, 4, 10);
    this.z += this.dir * this.v * dt;
    if (this.z > 142 || this.z < -98) this.dead = true;
  }
  dto(): CarDTO { return { id: this.id, type: this.type, color: this.color, x: this.x, z: this.z, a: this.a, v: this.v }; }
}

/* --------------------------------------------------------------- forklifts */
interface Step {
  t: 'goto' | 'face' | 'fork' | 'lift';
  x?: number; z?: number; a?: number; h?: number; d?: number;
  rev?: boolean; revFn?: (f: Forklift) => boolean; wait?: boolean; st?: number; el?: number;
  fn0?: () => void; fn?: () => void;
}
export class Forklift {
  name: string; driver: string; gx: number;
  x: number; z = 10.6; a = -Math.PI / 2; v = 0;
  queue: Step[] = []; battery: number; moves = 0; carrying = false; paused = false; chargeUntil = 0;
  status = 'Idle'; task = 'Waiting for a truck'; forkY = 0; forkT = 0;
  pad: CrateDTO | null = null;
  constructor(private sim: Sim, public i: number) {
    this.name = 'FL-0' + (i + 1); this.driver = DRIVERS[i] + ' · Shift E' + (18 + i);
    this.gx = DOCK_X[i] + 4; this.x = this.gx; this.battery = 82 - i * 9;
  }
  isFree() { return !this.queue.length && !this.paused && this.sim.time >= this.chargeUntil; }

  startCycle(t: Truck) {
    const sim = this.sim, self = this, g = this.gx, pX = DOCK_X[this.i] + 2.7, zPad = 10.0, HOME = 10.6, H = Math.PI / 2;
    t.busy = true;
    const fin = () => { t.busy = false; };
    const n = t.done, row = t.kind === 'unload' ? n : t.total - 1 - n, zRow = DZ - 5.7 + row * 1.55;
    const padX = g, padZ = zPad - 2.05;
    let q: Step[];
    if (t.kind === 'unload') {
      this.status = 'Unloading truck'; this.task = 'Unloading ' + t.id + ' at D' + (this.i + 1);
      q = [
        { t: 'fork', h: 0.9 }, { t: 'face', a: -H },
        { t: 'goto', x: g, z: zRow, revFn: (f) => zRow > f.z },
        { t: 'face', a: Math.PI }, { t: 'fork', h: 0.9, wait: true },
        { t: 'goto', x: pX, z: zRow },                       // forks slide in through the open side
        { t: 'fork', h: 1.1, wait: true, fn0: () => { t.slots[row] = false; self.carrying = true; } },
        { t: 'goto', x: g, z: zRow, rev: true }, { t: 'fork', h: 0.3 }, { t: 'face', a: -H },
        { t: 'goto', x: g, z: zPad, revFn: () => zRow < zPad },
        { t: 'fork', h: 0, wait: true, fn: () => {
          self.carrying = false;
          sim.placeCrate(self.x + Math.cos(self.a) * 2.05, self.z + Math.sin(self.a) * 2.05, -self.a + H, 0.06);
          t.done++; sim.stock++; self.moves++;
        } },
        { t: 'goto', x: g, z: HOME, rev: true }, { t: 'lift', d: 0.01, fn: fin },
      ];
    } else {
      this.status = 'Loading truck'; this.task = 'Loading ' + t.id + ' at D' + (this.i + 1);
      q = [
        { t: 'face', a: -H }, { t: 'lift', d: 0.01, fn: () => { self.pad = { id: sim.nextId('pad'), x: padX, z: padZ, ry: Math.PI, y: 0.06, s: 0.01 }; } },
        { t: 'fork', h: 0, wait: true },
        { t: 'goto', x: g, z: zPad },
        { t: 'fork', h: 0.3, wait: true, fn0: () => { self.pad = null; self.carrying = true; } },
        { t: 'goto', x: g, z: zRow, revFn: (f) => zRow > f.z },
        { t: 'face', a: Math.PI }, { t: 'fork', h: 1.1, wait: true },
        { t: 'goto', x: pX, z: zRow },
        { t: 'fork', h: 0.95, wait: true, fn: () => { self.carrying = false; t.slots[row] = true; t.done++; sim.stock--; self.moves++; } },
        { t: 'goto', x: g, z: zRow, rev: true }, { t: 'fork', h: 0 }, { t: 'face', a: -H },
        { t: 'goto', x: g, z: HOME, revFn: (f) => HOME > f.z }, { t: 'lift', d: 0.01, fn: fin },
      ];
    }
    this.queue = q;
  }

  update(dt: number) {
    const sim = this.sim;
    let moving = false;
    this.forkY += clamp(this.forkT - this.forkY, -1.5 * dt, 1.5 * dt);
    if (this.paused) { this.v = 0; this.status = 'Stopped'; return; }
    const s = this.queue[0];
    if (!s) {
      // idle: head home and recharge
      const home = Math.hypot(this.x - this.gx, this.z - 10.6);
      if (sim.time < this.chargeUntil) { this.status = 'Charging'; this.task = 'On charger C' + (this.i + 1); this.battery = Math.min(100, this.battery + dt * 2.4); }
      else if (home > 0.1) { this.queue.push({ t: 'goto', x: this.gx, z: 10.6 }); this.status = 'Idle'; this.task = 'Back to its place'; }
      else {
        this.status = 'Idle'; this.task = 'Waiting for a truck'; this.battery = Math.min(100, this.battery + dt * 0.35);
        const df = angDiff(-Math.PI / 2, this.a); if (Math.abs(df) > 0.02) this.a += clamp(df, -3 * dt, 3 * dt);
      }
      this.forkT = 0; this.v = 0; return;
    }
    if (s.t === 'fork') {
      if (!s.st) { s.st = 1; if (s.fn0) s.fn0(); }
      this.forkT = s.h!;
      if (!s.wait || Math.abs(this.forkY - s.h!) < 0.02) { this.queue.shift(); if (s.fn) s.fn(); } else this.v = 0;
      return;
    }
    if (s.t === 'goto') {
      if (s.revFn && s.rev === undefined) s.rev = s.revFn(this);
      const dx = s.x! - this.x, dz = s.z! - this.z, dist = Math.hypot(dx, dz);
      if (dist < 0.06) { this.x = s.x!; this.z = s.z!; this.queue.shift(); this.v = 0; }
      else if (s.rev) {
        const v = Math.min(2.8, 0.7 + dist * 1.4), st = Math.min(v * dt, dist);
        this.x += (dx / dist) * st; this.z += (dz / dist) * st; this.v = -v; moving = true;
      } else {
        const want = Math.atan2(dz, dx), df = angDiff(want, this.a);
        if (Math.abs(df) > 0.2) { this.a += clamp(df, -4.2 * dt, 4.2 * dt); this.v = 0; }
        else {
          this.a += clamp(df, -4.2 * dt, 4.2 * dt);
          const v2 = Math.min(4.4, 0.8 + dist * 1.5), st2 = Math.min(v2 * dt, dist);
          this.x += Math.cos(this.a) * st2; this.z += Math.sin(this.a) * st2; this.v = v2; moving = true;
        }
      }
    } else if (s.t === 'face') {
      const d2 = angDiff(s.a!, this.a);
      if (Math.abs(d2) < 0.03) { this.a = s.a!; this.queue.shift(); } else this.a += clamp(d2, -4.2 * dt, 4.2 * dt);
      this.v = 0;
    } else if (s.t === 'lift') {
      s.el = (s.el || 0) + dt; this.v = 0;
      if (s.el >= s.d!) { this.queue.shift(); if (s.fn) s.fn(); }
    }
    if (moving) this.battery = Math.max(2, this.battery - dt * 0.12);
  }

  dto(): ForkliftDTO {
    return {
      i: this.i, name: this.name, driver: this.driver, x: this.x, z: this.z, a: this.a, v: this.v, forkY: this.forkY,
      carrying: this.carrying, status: this.status, task: this.task, battery: this.battery, moves: this.moves,
      paused: this.paused, charging: this.sim.time < this.chargeUntil,
    };
  }
}

/* --------------------------------------------------------------------- sim */
interface Dock { i: number; truck: Truck | null; reserved: boolean }
interface CrateRec { id: string; x: number; z: number; ry: number; y: number; born: number }

export class Sim {
  time = 0; speed = 1;
  trucks: Truck[] = []; cars: Car[] = []; fls: Forklift[] = [];
  docks: Dock[] = DOCK_X.map((_, i) => ({ i, truck: null, reserved: false }));
  doors = DOCK_X.map(() => ({ open: 0, target: 0 }));
  boom = 0;
  lock: Truck | null = null;
  spawnT = 1; carT = [1, 3, 2, 4];
  siteIndex = 0; stock = SITES[0].stock; stock0 = SITES[0].stock;
  onTime = 96.0; served = 0; tid = 2500; sid = 78400;
  private crates: CrateRec[] = [];
  private seq = 1;

  constructor() {
    for (let i = 0; i < 3; i++) this.fls.push(new Forklift(this, i));
    this.spawnT = 0.1;
    for (let i = 0; i < 1100; i++) this.step(0.05); // warm up so the first client sees a working yard
  }
  nextId(p: string) { return p + '-' + this.seq++; }
  placeCrate(x: number, z: number, ry: number, y: number) { this.crates.push({ id: this.nextId('crate'), x, z, ry, y, born: this.time }); }

  setSite(i: number) {
    if (i < 0 || i >= SITES.length) return;
    this.siteIndex = i;
    this.stock += SITES[i].stock - this.stock0; this.stock0 = SITES[i].stock;
  }

  private trySpawn() {
    const free = this.docks.filter((d) => !d.reserved); if (!free.length) return;
    for (const t of this.trucks) if (t.state === 'ENTER' && t.x < X_IN + 22) return;
    const d = pick(free); d.reserved = true; this.trucks.push(new Truck(this, d.i));
  }
  private spawnCars(dt: number) {
    for (let i = 0; i < 4; i++) {
      this.carT[i] -= dt; if (this.carT[i] > 0) continue;
      const si = i >> 1, dir = i & 1 ? -1 : 1, zS = dir > 0 ? -96 : 140;
      if (!this.cars.some((c) => c.si === si && c.dir === dir && Math.abs(c.z - zS) < 16)) this.cars.push(new Car(this, si, dir));
      this.carT[i] = rnd(3.5, 8);
    }
  }

  step(dt: number) {
    this.time += dt; this.spawnT -= dt;
    if (this.spawnT <= 0) { this.trySpawn(); this.spawnT = rnd(6, 12); }
    this.spawnCars(dt);
    const bNear = this.trucks.some((t) => t.state === 'ENTER' && t.x > BX - 24 && t.x < BX + 9);
    this.boom += ((bNear ? 1 : 0) - this.boom) * Math.min(1, dt * 2.6);
    for (const t of this.trucks) t.update(dt);
    for (const c of this.cars) c.update(dt);
    this.cars = this.cars.filter((c) => !c.dead);
    this.trucks = this.trucks.filter((t) => !t.dead);
    // dispatch: one forklift per dock
    this.fls.forEach((f, k) => {
      const tr = this.docks[k].truck;
      if (tr && tr.state === 'WORK' && tr.done < tr.total && !tr.busy && f.isFree()) f.startCycle(tr);
      f.update(dt);
      if (f.pad && f.pad.s < 1) f.pad.s = Math.min(1, f.pad.s + dt * 2.2);
    });
    this.doors.forEach((dr, idx) => { dr.open += (dr.target - dr.open) * Math.min(1, dt * 3.2); void idx; });
    // pallets are put away after a few seconds
    this.crates = this.crates.filter((c) => this.time - c.born < 6.2);
  }

  snapshot(): Snapshot {
    const crates: CrateDTO[] = this.crates.map((c) => {
      const age = this.time - c.born;
      return { id: c.id, x: c.x, z: c.z, ry: c.ry, y: c.y, s: age > 5 ? Math.max(0, 1 - (age - 5) / 1.2) : 1 };
    });
    return {
      time: this.time, speed: this.speed, siteIndex: this.siteIndex,
      stock: this.stock, stock0: this.stock0, onTime: this.onTime, served: this.served,
      trucks: this.trucks.map((t) => t.dto()),
      forklifts: this.fls.map((f) => f.dto()),
      cars: this.cars.map((c) => c.dto()),
      crates,
      pads: this.fls.filter((f) => f.pad).map((f) => ({ ...f.pad! })),
      docks: this.docks.map((d) => ({ i: d.i, truckId: d.truck ? d.truck.id : null, occupied: !!d.truck && d.truck.state !== 'EXIT' })),
      doors: this.doors.map((d) => d.open),
      boom: this.boom,
    };
  }
}
