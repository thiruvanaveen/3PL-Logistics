import * as THREE from 'three';
import type { Snapshot, TruckDTO, ForkliftDTO, CarDTO, CrateDTO } from '../../../shared/types';
import { PAL, setPalette, mk, type ThemeName } from './materials';
import { buildWorld, type World } from './world';
import { makeTruck, makeForklift, makeCar, makeCrate } from './models';
import { YARD_THEMES } from './yards';

export type Pick = { kind: 'truck'; id: string } | { kind: 'forklift'; index: number };
export interface ScreenLabel { x: number; y: number; text: string }

interface TruckView { g: THREE.Group; wheels: THREE.Object3D[]; slots: THREE.Object3D[]; far: THREE.Object3D[]; lx: number; lz: number }
interface ForkView { g: THREE.Group; wheels: THREE.Object3D[]; forks: THREE.Object3D; crate: THREE.Object3D; lx: number; lz: number }
interface CarView { g: THREE.Group; wheels: THREE.Object3D[]; lx: number; lz: number }

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
function lerpAngle(a: number, b: number, t: number) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
function byId<T extends { id: string }>(list: T[] | undefined) {
  const m = new Map<string, T>();
  (list || []).forEach((e) => m.set(e.id, e));
  return m;
}

/**
 * The 3D yard. It owns the WebGL renderer and the camera, builds the static world once, and every frame
 * poses vehicles from the two most recent server snapshots (interpolated, because snapshots arrive at 10 Hz).
 */
export class YardScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(32, 1.6, 2, 700);
  private hemi = new THREE.HemisphereLight(0xffffff, 0xc9cff3, 0.95);
  private sun = new THREE.DirectionalLight(0xffffff, 0.75);
  private w: World;

  private az0 = Math.PI / 4; private el0 = 0.6;
  private az = this.az0; private el = this.el0; private zoom = 1;
  private target = new THREE.Vector3(2, 0, 13);
  private baseDist = 96;
  private siteIndex = 0;
  private followIndex: number | null = null;

  private trucks = new Map<string, TruckView>();
  private forks: ForkView[] = [];
  private cars = new Map<string, CarView>();
  private crates = new Map<string, THREE.Object3D>();
  private pads = new Map<string, THREE.Object3D>();
  private ring: THREE.Mesh;

  private prev: Snapshot | null = null; private curr: Snapshot | null = null;
  private tCurr = 0; private interval = 100;
  private selected: number | null = null;
  private raf = 0; private disposed = false;
  private downX = 0; private downY = 0; private dragging = false; private moved = false;
  private span = 60;
  private vis = { x0: 0, x1: 1, y0: 0, y1: 1 }; private visKey = ''; private visAt = 0;
  private pointers = new Map<number, { x: number; y: number }>(); private pinch = 0;
  private ro: ResizeObserver;

  onPick: (p: Pick | null) => void = () => {};
  onLabel: (l: ScreenLabel | null) => void = () => {};

  constructor(private canvas: HTMLCanvasElement, private box: HTMLElement, initialSite = 0) {
    this.siteIndex = initialSite;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.sun.position.set(-40, 70, 30); this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera; sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 10; sc.far = 220;
    this.sun.shadow.bias = -0.0006;
    this.scene.add(this.hemi, this.sun);

    this.w = buildWorld(this.scene, this.siteIndex);

    for (let i = 0; i < 3; i++) {
      const m = makeForklift();
      this.w.world.add(m.group);
      m.group.userData.forklift = i;
      this.forks.push({ g: m.group, wheels: m.wheels, forks: m.forks, crate: m.crate, lx: 0, lz: 0 });
    }

    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 3.0, 48),
      new THREE.MeshBasicMaterial({ color: 0xFF8F3A, transparent: true, opacity: 0.9, side: THREE.DoubleSide }),
    );
    this.ring.rotation.x = -Math.PI / 2; this.ring.position.y = 0.09; this.ring.visible = false; this.scene.add(this.ring);

    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onCancel);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(box);

    this.setTheme('light');
    this.resize();
    this.fitCameraToWorld();
    this.raf = requestAnimationFrame(this.frame);
  }

  /* ---------------------------------------------------------------- public API */
  setSnapshot(s: Snapshot) {
    const now = performance.now();
    this.interval = this.curr ? clamp(now - this.tCurr, 60, 250) : 100;
    this.prev = this.curr; this.curr = s; this.tCurr = now;
  }
  setTheme(t: ThemeName) {
    setPalette(t);
    const p = PAL[t];
    this.hemi.intensity = p.hemi; this.hemi.color.setHex(p.hemiSky); this.hemi.groundColor.setHex(p.hemiGround);
    this.sun.intensity = p.dir; this.sun.color.setHex(p.dirColor);
    this.renderer.setClearColor(p.bg, 1);
    this.applyAccent();
  }
  /** Switching sites rebuilds the actual 3D yard (not just a label) and re-frames the camera on it. */
  setSite(index: number, code: string) {
    if (index === this.siteIndex && this.w) { this.w.roofDraw(code); return; }
    this.rebuildWorld(index);
    this.w.roofDraw(code);
    this.fitCameraToWorld();
  }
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
  setSelectedForklift(i: number | null) { this.selected = i; }
  follow(i: number | null) { this.followIndex = i; if (i === null) { this.target.set(2, 0, 13); this.placeCam(); } }
  zoomBy(f: number) { this.zoom = clamp(this.zoom * f, 0.6, 2.4); this.placeCam(); }
  rotateBy(d: number) { this.az += d; this.placeCam(); }
  reset() { this.az = this.az0; this.el = this.el0; this.zoom = 1; this.followIndex = null; this.target.set(2, 0, 13); this.placeCam(); }
  dispose() {
    this.disposed = true; cancelAnimationFrame(this.raf); this.ro.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onDown); this.canvas.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('pointerup', this.onUp); this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('pointercancel', this.onCancel);
    this.renderer.dispose();
  }

  /* ------------------------------------------------------------------- camera */
  private placeCam() {
    const d = this.baseDist / this.zoom, t = this.target;
    this.cam.position.set(t.x + d * Math.cos(this.el) * Math.sin(this.az), t.y + d * Math.sin(this.el), t.z + d * Math.cos(this.el) * Math.cos(this.az));
    this.cam.lookAt(t); this.cam.updateProjectionMatrix();
  }
  /** Frames the camera from the actual bounding box of the warehouse building, so the initial (and
   * post site-switch) view is always correctly scaled instead of relying on one hand-tuned distance. */
  private fitCameraToWorld() {
    const theme = YARD_THEMES[this.siteIndex] || YARD_THEMES[0];
    const box = new THREE.Box3().setFromObject(this.w.wh);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    this.span = Math.max(size.x, size.z) * theme.camMargin; // per-site margin: tighter on some sites, looser on others
    this.updateDist();
    this.az0 = Math.PI / 4; this.el0 = 0.6;
    this.az = this.az0; this.el = this.el0; this.zoom = 1; this.followIndex = null;
    this.target.set(center.x + 2, 0, center.z + 13);
    this.placeCam();
  }
  /** Camera distance that fits the yard in whichever view angle is narrower, so tall phone screens
   * (portrait) still show the whole warehouse instead of cropping its sides. */
  private updateDist() {
    const h = this.box.clientHeight || 1;
    const t = Math.tan((this.cam.fov * Math.PI) / 360);
    // fit inside the part of the canvas the cards leave uncovered (never planning for less than 55% of the height)
    const visH = Math.max(this.vis.y1 - this.vis.y0, h * 0.55), visW = this.vis.x1 - this.vis.x0;
    this.baseDist = this.span / 2 / Math.min((t * visH) / h, (t * visW) / h);
  }
  /** On phones and tablets the cards cover the bottom (portrait) or the right (landscape) of the canvas.
   * This finds the uncovered area and shifts the camera image so the yard is centred in it, not behind the cards. */
  private applyInsets(force = false) {
    const w = this.box.clientWidth, h = this.box.clientHeight; if (!w || !h) return;
    const stage = this.box.getBoundingClientRect(), root = this.box.parentElement;
    let x0 = 0, x1 = w, y0 = 0, y1 = h;
    const p = root?.querySelector('.panels') as HTMLElement | null;
    if (p && getComputedStyle(p).display !== 'contents') {
      const r = p.getBoundingClientRect();
      if (r.width && r.height) {
        if (r.width < w * 0.7) x1 = Math.max(w * 0.4, r.left - stage.left); // column on the right
        else {
          y1 = Math.max(h * 0.3, r.top - stage.top); // strip along the bottom
          const k = root?.querySelector('.kpis'); if (k) y0 = Math.min(y1 - 40, k.getBoundingClientRect().bottom - stage.top);
        }
      }
    }
    const key = [w, h, x0, x1, y0, y1].map(Math.round).join(',');
    if (!force && key === this.visKey) return;
    this.visKey = key; this.vis = { x0, x1, y0, y1 };
    const dx = w / 2 - (x0 + x1) / 2, dy = h / 2 - (y0 + y1) / 2;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) this.cam.clearViewOffset();
    else this.cam.setViewOffset(w, h, dx, dy, w, h);
    this.updateDist(); this.placeCam();
  }
  private resize() {
    const w = this.box.clientWidth, h = this.box.clientHeight; if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.cam.aspect = w / h; this.cam.fov = w < 900 ? 44 : 32;
    this.vis = { x0: 0, x1: w, y0: 0, y1: h };
    this.applyInsets(true);
  }
  private pinchDist() {
    const [a, b] = [...this.pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  private onDown = (e: PointerEvent) => {
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.canvas.setPointerCapture(e.pointerId);
    if (this.pointers.size === 2) { this.pinch = this.pinchDist(); this.moved = true; return; } // two fingers: pinch to zoom
    this.dragging = true; this.moved = false; this.downX = e.clientX; this.downY = e.clientY;
  };
  private onMove = (e: PointerEvent) => {
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 2) {
      const d = this.pinchDist();
      if (this.pinch > 0 && d > 0) this.zoomBy(d / this.pinch);
      this.pinch = d; return;
    }
    if (!this.dragging) return;
    const dx = e.clientX - this.downX, dy = e.clientY - this.downY;
    if (Math.abs(dx) + Math.abs(dy) > 4) this.moved = true;
    if (this.moved) {
      this.az -= dx * 0.005; // full 360° drag — no azimuth clamp
      this.el = clamp(this.el + dy * 0.003, 0.15, 1.45);
      this.downX = e.clientX; this.downY = e.clientY; this.placeCam();
    }
  };
  private onUp = (e: PointerEvent) => {
    const wasPinch = this.pointers.size > 1;
    this.pointers.delete(e.pointerId);
    if (wasPinch) { this.pinch = 0; this.dragging = false; return; } // lifting one finger of a pinch is not a tap
    this.dragging = false; if (this.moved) return;
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, this.cam);
    const objs: THREE.Object3D[] = [...this.forks.map((f) => f.g), ...[...this.trucks.values()].map((t) => t.g)];
    const hits = ray.intersectObjects(objs, true);
    if (!hits.length) return;
    let o: THREE.Object3D | null = hits[0].object;
    while (o && o.userData.truckId === undefined && o.userData.forklift === undefined) o = o.parent;
    if (!o) return;
    if (o.userData.truckId !== undefined) this.onPick({ kind: 'truck', id: o.userData.truckId });
    else this.onPick({ kind: 'forklift', index: o.userData.forklift });
  };
  private onCancel = (e: PointerEvent) => { this.pointers.delete(e.pointerId); this.pinch = 0; this.dragging = false; };
  private onWheel = (e: WheelEvent) => { e.preventDefault(); this.zoomBy(Math.exp(-e.deltaY * 0.0012)); };

  /* ------------------------------------------------------------- per-frame pose */
  private frame = (now: number) => {
    if (this.disposed) return;
    // the cards can change size (tab switch, data arriving), so re-check the uncovered area twice a second
    if (now - this.visAt > 500) { this.visAt = now; this.applyInsets(); }
    this.pose(now);
    this.renderer.render(this.scene, this.cam);
    this.raf = requestAnimationFrame(this.frame);
  };

  private pose(now: number) {
    const c = this.curr; if (!c) return;
    const p = this.prev || c;
    const al = clamp((now - this.tCurr) / this.interval, 0, 1);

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
    if (this.followIndex !== null) {
      const f = c.forklifts[this.followIndex];
      if (f) { this.target.x += (f.x - this.target.x) * 0.06; this.target.z += (f.z - this.target.z) * 0.06; this.placeCam(); }
    }
    this.updateLabel(now);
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

  private v3 = new THREE.Vector3();
  private updateLabel(now: number) {
    const c = this.curr, i = this.selected;
    if (!c || i === null) { this.ring.visible = false; this.onLabel(null); return; }
    const f = this.forks[i]; if (!f) return;
    const st = c.forklifts[i];
    this.v3.set(f.g.position.x, 3.6, f.g.position.z).project(this.cam);
    const w = this.box.clientWidth, h = this.box.clientHeight;
    this.onLabel({ x: (this.v3.x * 0.5 + 0.5) * w, y: (-this.v3.y * 0.5 + 0.5) * h, text: `${st.name}  ${st.status}` });
    this.ring.visible = true; this.ring.position.x = f.g.position.x; this.ring.position.z = f.g.position.z;
    this.ring.scale.setScalar(0.62 * (1 + Math.sin(now / 260) * 0.06));
  }
}
