import * as THREE from 'three';
import { PAL, setPalette, type ThemeName } from './materials';

export interface ScreenLabel { x: number; y: number; text: string }

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export function lerpAngle(a: number, b: number, t: number) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
export function byId<T extends { id: string }>(list: T[] | undefined) {
  const m = new Map<string, T>();
  (list || []).forEach((e) => m.set(e.id, e));
  return m;
}

/** The one camera both 3D screens use, so the yard and the warehouse interior look and feel the same. */
export const VIEW = {
  az: Math.PI / 4, el: 0.6,          // 45° around, ~34° down
  fovWide: 32, fovNarrow: 44,        // narrow screens (< 900 px) get a wider lens
  // The yard frames WH-01 from its building width (34 m + the 14.6 m wing) × its 2.2 margin.
  // The interior uses the same span, so both screens open at the same zoom level.
  refSpan: 107.21, // measured: WH-01 bounding box 48.73 m x camMargin 2.2
};

/**
 * Shared Three.js setup for the 3D screens: renderer, lights and shadows, camera, drag / pinch / scroll controls,
 * framing that keeps the subject clear of the floating cards on phones, snapshot interpolation, and the selection
 * ring + floating label. Subclasses build their world, then call start(); every frame they pose it in pose().
 */
export abstract class SceneBase<S, P> {
  protected renderer: THREE.WebGLRenderer;
  protected scene = new THREE.Scene();
  protected cam = new THREE.PerspectiveCamera(VIEW.fovWide, 1.6, 2, 700);
  protected hemi = new THREE.HemisphereLight(0xffffff, 0xc9cff3, 0.95);
  protected sun = new THREE.DirectionalLight(0xffffff, 0.75);
  protected ring: THREE.Mesh;

  protected az0 = VIEW.az; protected el0 = VIEW.el;
  protected az = this.az0; protected el = this.el0; protected zoom = 1;
  protected target = new THREE.Vector3(); protected home = new THREE.Vector3();
  protected baseDist = 96; protected span = 60;
  protected followId: string | number | null = null;

  protected prev: S | null = null; protected curr: S | null = null;
  protected tCurr = 0; protected interval = 100;

  private raf = 0; private disposed = false;
  private downX = 0; private downY = 0; private dragging = false; private moved = false;
  private vis = { x0: 0, x1: 1, y0: 0, y1: 1 }; private visKey = ''; private visAt = 0;
  private pointers = new Map<number, { x: number; y: number }>(); private pinch = 0;
  private ro: ResizeObserver;

  onPick: (p: P | null) => void = () => {};
  onLabel: (l: ScreenLabel | null) => void = () => {};

  constructor(protected canvas: HTMLCanvasElement, protected box: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.sun.position.set(-40, 70, 30); this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera; sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 10; sc.far = 220;
    this.sun.shadow.bias = -0.0006;
    this.scene.add(this.hemi, this.sun);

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
  }

  /** Call once the world is built: applies the theme, sizes the canvas, frames the camera and starts the loop. */
  protected start() {
    this.setTheme('light');
    this.resize();
    this.fitCamera();
    this.raf = requestAnimationFrame(this.frame);
  }

  /* ---------------------------------------------------------- for subclasses */
  protected abstract fitCamera(): void;
  protected abstract pose(now: number, alpha: number): void;
  protected abstract pickTargets(): THREE.Object3D[];
  protected abstract pickOf(o: THREE.Object3D): P | null;
  protected afterTheme(_t: ThemeName) {}

  /** Points the shared camera at `center`, framing `span` metres, at the shared angle. */
  protected frameOn(center: THREE.Vector3, span: number) {
    this.span = span; this.updateDist();
    this.az0 = VIEW.az; this.el0 = VIEW.el;
    this.az = this.az0; this.el = this.el0; this.zoom = 1; this.followId = null;
    this.home.copy(center); this.target.copy(center);
    this.placeCam();
  }
  /** Moves the camera target towards a followed object a little each frame. */
  protected followPoint(x: number, z: number) {
    this.target.x += (x - this.target.x) * 0.06; this.target.z += (z - this.target.z) * 0.06; this.placeCam();
  }
  private v3 = new THREE.Vector3();
  /** Ring on the floor and a label above the selected object (or hides both when pos is null). */
  protected showSelection(pos: { x: number; z: number } | null, text: string, now: number, height = 3.6, ringScale = 0.62) {
    if (!pos) { this.ring.visible = false; this.onLabel(null); return; }
    this.v3.set(pos.x, height, pos.z).project(this.cam);
    const w = this.box.clientWidth, h = this.box.clientHeight;
    this.onLabel({ x: (this.v3.x * 0.5 + 0.5) * w, y: (-this.v3.y * 0.5 + 0.5) * h, text });
    this.ring.visible = true; this.ring.position.x = pos.x; this.ring.position.z = pos.z;
    this.ring.scale.setScalar(ringScale * (1 + Math.sin(now / 260) * 0.06));
  }

  /* ---------------------------------------------------------------- public API */
  setSnapshot(s: S) {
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
    this.afterTheme(t);
  }
  follow(id: string | number | null) { this.followId = id; if (id === null) { this.target.copy(this.home); this.placeCam(); } }
  zoomBy(f: number) { this.zoom = clamp(this.zoom * f, 0.6, 2.4); this.placeCam(); }
  rotateBy(d: number) { this.az += d; this.placeCam(); }
  reset() { this.az = this.az0; this.el = this.el0; this.zoom = 1; this.followId = null; this.target.copy(this.home); this.placeCam(); }
  dispose() {
    this.disposed = true; cancelAnimationFrame(this.raf); this.ro.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onDown); this.canvas.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('pointerup', this.onUp); this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('pointercancel', this.onCancel);
    this.renderer.dispose();
  }

  /* ------------------------------------------------------------------- camera */
  protected placeCam() {
    const d = this.baseDist / this.zoom, t = this.target;
    this.cam.position.set(t.x + d * Math.cos(this.el) * Math.sin(this.az), t.y + d * Math.sin(this.el), t.z + d * Math.cos(this.el) * Math.cos(this.az));
    this.cam.lookAt(t); this.cam.updateProjectionMatrix();
  }
  /** Camera distance that fits `span` in whichever view angle is narrower, so tall phone screens
   * (portrait) still show the whole subject instead of cropping its sides. */
  private updateDist() {
    const h = this.box.clientHeight || 1;
    const t = Math.tan((this.cam.fov * Math.PI) / 360);
    // fit inside the part of the canvas the cards leave uncovered (never planning for less than 55% of the height)
    const visH = Math.max(this.vis.y1 - this.vis.y0, h * 0.55), visW = this.vis.x1 - this.vis.x0;
    this.baseDist = this.span / 2 / Math.min((t * visH) / h, (t * visW) / h);
  }
  /** On phones and tablets the cards cover the bottom (portrait) or the right (landscape) of the canvas.
   * This finds the uncovered area and shifts the camera image so the subject is centred in it, not behind the cards. */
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
    this.cam.aspect = w / h; this.cam.fov = w < 900 ? VIEW.fovNarrow : VIEW.fovWide;
    this.vis = { x0: 0, x1: w, y0: 0, y1: h };
    this.applyInsets(true);
  }

  /* ----------------------------------------------------------------- controls */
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
    const hits = ray.intersectObjects(this.pickTargets(), true);
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object;
      while (o) { const p = this.pickOf(o); if (p) { this.onPick(p); return; } o = o.parent; }
    }
  };
  private onCancel = (e: PointerEvent) => { this.pointers.delete(e.pointerId); this.pinch = 0; this.dragging = false; };
  private onWheel = (e: WheelEvent) => { e.preventDefault(); this.zoomBy(Math.exp(-e.deltaY * 0.0012)); };

  /* ------------------------------------------------------------------- loop */
  private frame = (now: number) => {
    if (this.disposed) return;
    // the cards can change size (tab switch, data arriving), so re-check the uncovered area twice a second
    if (now - this.visAt > 500) { this.visAt = now; this.applyInsets(); }
    if (this.curr) this.pose(now, clamp((now - this.tCurr) / this.interval, 0, 1));
    this.renderer.render(this.scene, this.cam);
    this.raf = requestAnimationFrame(this.frame);
  };
}
