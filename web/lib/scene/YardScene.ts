import * as THREE from 'three';
import type { Snapshot, TruckDTO, ForkliftDTO, CarDTO, CrateDTO } from '../../../shared/types';
import { mk, type ThemeName } from './materials';
import { buildWorld, type World } from './world';
import { makeTruck, makeForklift, makeCar, makeCrate } from './models';
import { YARD_THEMES } from './yards';
import { SceneBase, lerp, lerpAngle, byId } from './SceneBase';

export type Pick = { kind: 'truck'; id: string } | { kind: 'forklift'; index: number };
export type { ScreenLabel } from './SceneBase';

interface TruckView { g: THREE.Group; wheels: THREE.Object3D[]; slots: THREE.Object3D[]; far: THREE.Object3D[]; lx: number; lz: number }
interface ForkView { g: THREE.Group; wheels: THREE.Object3D[]; forks: THREE.Object3D; crate: THREE.Object3D; lx: number; lz: number }
interface CarView { g: THREE.Group; wheels: THREE.Object3D[]; lx: number; lz: number }

/**
 * The 3D yard. Builds the static world once, and every frame poses vehicles from the two most recent
 * server snapshots (interpolated, because snapshots arrive at 10 Hz). Renderer, camera and controls live in SceneBase.
 */
export class YardScene extends SceneBase<Snapshot, Pick> {
  private w: World;
  private siteIndex = 0;

  private trucks = new Map<string, TruckView>();
  private forks: ForkView[] = [];
  private cars = new Map<string, CarView>();
  private crates = new Map<string, THREE.Object3D>();
  private pads = new Map<string, THREE.Object3D>();
  private selected: number | null = null;

  constructor(canvas: HTMLCanvasElement, box: HTMLElement, initialSite = 0) {
    super(canvas, box);
    this.siteIndex = initialSite;
    this.w = buildWorld(this.scene, this.siteIndex);

    for (let i = 0; i < 3; i++) {
      const m = makeForklift();
      this.w.world.add(m.group);
      m.group.userData.forklift = i;
      this.forks.push({ g: m.group, wheels: m.wheels, forks: m.forks, crate: m.crate, lx: 0, lz: 0 });
    }
    this.start();
  }

  /* ---------------------------------------------------------------- public API */
  /** Switching sites rebuilds the actual 3D yard (not just a label) and re-frames the camera on it. */
  setSite(index: number, code: string) {
    if (index === this.siteIndex && this.w) { this.w.roofDraw(code); return; }
    this.rebuildWorld(index);
    this.w.roofDraw(code);
    this.fitCamera();
  }
  setSelectedForklift(i: number | null) { this.selected = i; }

  protected afterTheme(_t: ThemeName) { this.applyAccent(); }
  /** Tints the shared roof/container materials with the selected site's accent, on top of the light/dark palette. */
  private applyAccent() {
    const theme = YARD_THEMES[this.siteIndex] || YARD_THEMES[0];
    mk('roof').color.setHex(theme.accent);
    mk('roofDark').color.setHex(theme.accentDark);
  }
  private rebuildWorld(index: number) {
    this.siteIndex = index;
    // detach the persistent forklift meshes so only the disposable static geometry gets torn down
    this.forks.forEach((f) => this.w.world.remove(f.g));
    this.w.world.traverse((o) => { const geo = (o as THREE.Mesh).geometry; if (geo) geo.dispose(); });
    this.scene.remove(this.w.world);
    this.trucks.clear(); this.cars.clear(); this.crates.clear(); this.pads.clear();
    this.w = buildWorld(this.scene, index);
    this.forks.forEach((f) => this.w.world.add(f.g));
    this.applyAccent();
  }

  /** Frames the camera from the actual bounding box of the warehouse building, so the initial (and
   * post site-switch) view is always correctly scaled instead of relying on one hand-tuned distance. */
  protected fitCamera() {
    if (!this.w) return;
    const theme = YARD_THEMES[this.siteIndex] || YARD_THEMES[0];
    const box = new THREE.Box3().setFromObject(this.w.wh);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    // per-site margin: tighter on some sites, looser on others
    this.frameOn(new THREE.Vector3(center.x + 2, 0, center.z + 13), Math.max(size.x, size.z) * theme.camMargin);
  }

  protected pickTargets() { return [...this.forks.map((f) => f.g), ...[...this.trucks.values()].map((t) => t.g)]; }
  protected pickOf(o: THREE.Object3D): Pick | null {
    if (o.userData.truckId !== undefined) return { kind: 'truck', id: o.userData.truckId };
    if (o.userData.forklift !== undefined) return { kind: 'forklift', index: o.userData.forklift };
    return null;
  }

  /* ------------------------------------------------------------- per-frame pose */
  protected pose(now: number, al: number) {
    const c = this.curr!;
    const p = this.prev || c;

    // trucks
    const pt = byId(p.trucks), seen = new Set<string>();
    for (const t of c.trucks) {
      seen.add(t.id);
      let v = this.trucks.get(t.id);
      if (!v) v = this.addTruck(t);
      const o: TruckDTO = pt.get(t.id) || t;
      const x = lerp(o.x, t.x, al), z = lerp(o.z, t.z, al), a = lerpAngle(o.a, t.a, al);
      this.placeVehicle(v, x, z, a, 0.62);
      t.slots.forEach((on, i) => { v!.slots[i].visible = on; });
      t.far.forEach((on, i) => { v!.far[i].visible = on; });
    }
    for (const [id, v] of this.trucks) if (!seen.has(id)) { this.w.world.remove(v.g); this.trucks.delete(id); }

    // cars
    const pc = byId(p.cars), seenC = new Set<string>();
    for (const cr of c.cars) {
      seenC.add(cr.id);
      let v = this.cars.get(cr.id);
      if (!v) { const m = makeCar(cr.type, cr.color); this.w.world.add(m.group); v = { g: m.group, wheels: m.wheels, lx: cr.x, lz: cr.z }; this.cars.set(cr.id, v); }
      const o: CarDTO = pc.get(cr.id) || cr;
      this.placeVehicle(v, lerp(o.x, cr.x, al), lerp(o.z, cr.z, al), lerpAngle(o.a, cr.a, al), 0.4);
    }
    for (const [id, v] of this.cars) if (!seenC.has(id)) { this.w.world.remove(v.g); this.cars.delete(id); }

    // forklifts
    c.forklifts.forEach((f, i) => {
      const o: ForkliftDTO = p.forklifts[i] || f, v = this.forks[i];
      this.placeVehicle(v, lerp(o.x, f.x, al), lerp(o.z, f.z, al), lerpAngle(o.a, f.a, al), 0.34);
      v.forks.position.y = 0.1 + lerp(o.forkY, f.forkY, al);
      v.crate.visible = f.carrying;
    });

    // pallets on the ground, and the one a forklift is waiting for
    this.syncCrates(this.crates, c.crates, p.crates, al);
    this.syncCrates(this.pads, c.pads, p.pads, al);

    // doors, boom, pins, workers
    c.doors.forEach((open, i) => {
      const d = this.w.doors[i]; if (!d) return;
      const o = lerp(p.doors[i] ?? open, open, al);
      d.grp.scale.y = 1 - o * 0.88;
      (d.lamp.material as THREE.MeshBasicMaterial).color.setHex(c.docks[i]?.occupied ? 0x2fd0a0 : 0xe5484d);
    });
    if (this.w.boom.pv) this.w.boom.pv.rotation.x = -lerp(p.boom, c.boom, al) * 1.45;
    const secs = now / 1000;
    this.w.pins.forEach((q) => { q.g.position.y = q.y + Math.sin(now / 520 + q.ph) * 0.35; q.g.rotation.y = now / 1400 + q.ph; });
    this.w.workers.forEach((wk) => {
      const t = wk.t + secs * 0.35, u = (Math.sin(t) + 1) / 2, dir = Math.cos(t) >= 0 ? 1 : -1;
      const z = wk.z0 + (wk.z1 - wk.z0) * u;
      // leg phase is driven by actual travelled distance (not a free-running clock), so the stride
      // always tracks real motion and never slides backwards relative to the direction of travel
      const stride = (z - wk.z0) * 2.6;
      const bob = Math.abs(Math.sin(stride)) * 0.06;
      if (wk.ax === 'x') {
        wk.m.position.set(z, bob, wk.x);
        wk.m.rotation.y = (wk.z1 > wk.z0) === (dir > 0) ? Math.PI / 2 : -Math.PI / 2;
      } else {
        wk.m.position.set(wk.x, bob, z);
        wk.m.rotation.y = dir > 0 ? 0 : Math.PI;
      }
      wk.m.userData.l1.rotation.x = Math.sin(stride) * 0.6; wk.m.userData.l2.rotation.x = -Math.sin(stride) * 0.6;
    });
    this.w.tick(now);
    // standing crowds: small idle sway and head-turn so groups look alive without walking
    this.w.crowd.forEach((p) => {
      p.m.rotation.y = p.ry + Math.sin(secs * 0.6 + p.ph) * 0.35;
      p.m.position.y = Math.max(0, Math.sin(secs * 1.3 + p.ph)) * 0.03;
    });

    // camera follow, selection ring and label
    if (typeof this.followId === 'number') {
      const f = c.forklifts[this.followId];
      if (f) this.followPoint(f.x, f.z);
    }
    const i = this.selected, f = i !== null ? this.forks[i] : undefined, st = i !== null ? c.forklifts[i] : undefined;
    this.showSelection(f && st ? { x: f.g.position.x, z: f.g.position.z } : null, st ? `${st.name}  ${st.status}` : '', now);
  }

  private placeVehicle(v: { g: THREE.Group; wheels: THREE.Object3D[]; lx: number; lz: number }, x: number, z: number, a: number, wheelR: number) {
    // wheels turn by the distance actually travelled along the heading
    const dist = (x - v.lx) * Math.cos(a) + (z - v.lz) * Math.sin(a);
    if (Math.abs(dist) < 5) v.wheels.forEach((w) => { w.rotation.z -= dist / wheelR; });
    v.lx = x; v.lz = z;
    v.g.position.set(x, 0, z); v.g.rotation.y = -a;
  }

  private syncCrates(store: Map<string, THREE.Object3D>, now: CrateDTO[], before: CrateDTO[], al: number) {
    const pb = byId(before), seen = new Set<string>();
    for (const cr of now) {
      seen.add(cr.id);
      let m = store.get(cr.id);
      if (!m) { m = makeCrate(); this.w.world.add(m); store.set(cr.id, m); }
      const o = pb.get(cr.id) || cr;
      m.position.set(cr.x, cr.y, cr.z); m.rotation.y = cr.ry; m.scale.setScalar(Math.max(0.001, lerp(o.s, cr.s, al)));
    }
    for (const [id, m] of store) if (!seen.has(id)) { this.w.world.remove(m); store.delete(id); }
  }

  private addTruck(t: TruckDTO): TruckView {
    const m = makeTruck({ name: t.brand, col: t.brandColor });
    m.group.userData.truckId = t.id;
    const slots: THREE.Object3D[] = [], far: THREE.Object3D[] = [];
    for (let r = 0; r < 6; r++) {
      const cn = makeCrate(); cn.position.set(-5.7 + r * 1.55, 1.1, -0.65); m.group.add(cn); slots.push(cn);
      const cf = makeCrate(); cf.position.set(-5.7 + r * 1.55, 1.1, 0.65); m.group.add(cf); far.push(cf);
    }
    this.w.world.add(m.group);
    const v: TruckView = { g: m.group, wheels: m.wheels, slots, far, lx: t.x, lz: t.z };
    this.trucks.set(t.id, v);
    return v;
  }
}
