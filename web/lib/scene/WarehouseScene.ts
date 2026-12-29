import * as THREE from 'three';
import { WH, RACK_SLOTS, type WhSnapshot, type WhAgentDTO, type WhPalletDTO, type WhTruckDTO } from '../../../shared/wh';
import { bx, fontStack } from './primitives';
import { makeForklift, makeWorker, makeCrate, crateMats, makeTruck } from './models';
import { buildWhWorld, rackSlotPos, WH_CENTER, type WhWorld } from './whworld';
import { SceneBase, VIEW, lerp, lerpAngle, byId } from './SceneBase';

/** What a click on the interior selects: an agent id (FL-01, PK-02, PA-01 ...). */
export type WhPick = string;

const H = Math.PI / 2;
const SHIRTS = ['shirtA', 'shirtB', 'shirtC'];

interface ForkView { kind: 'forklift'; g: THREE.Group; wheels: THREE.Object3D[]; forks: THREE.Object3D; crate: THREE.Object3D; inner: THREE.Object3D; lx: number; lz: number; tag: Tag }
interface Tag { sprite: THREE.Sprite; ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture; text: string }

/** Floating "what is it doing" tag over each forklift; the texture is only redrawn when the text changes. */
function makeTag(): Tag {
  const c = document.createElement('canvas'); c.width = 640; c.height = 96;
  const tex = new THREE.CanvasTexture(c); tex.anisotropy = 4;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, sizeAttenuation: false }));
  sprite.scale.set(0.105, 0.016, 1); // constant size on screen (about 170 x 26 px), readable at any zoom sprite.renderOrder = 5;
  return { sprite, ctx: c.getContext('2d')!, tex, text: '' };
}
function drawTag(t: Tag, name: string, status: string, color: string) {
  const text = name + '|' + status + '|' + color; if (text === t.text) return; t.text = text;
  const g = t.ctx, W = 640, Hh = 96;
  g.clearRect(0, 0, W, Hh);
  g.font = fontStack(700, 40); const nw = g.measureText(name).width; g.font = fontStack(500, 38);
  const sw = g.measureText(status).width, w = Math.min(W - 4, 56 + nw + 18 + sw + 28), x0 = (W - w) / 2;
  g.fillStyle = 'rgba(36,23,12,0.86)'; g.beginPath(); g.roundRect(x0, 10, w, 76, 38); g.fill();
  g.fillStyle = color; g.beginPath(); g.arc(x0 + 34, 48, 11, 0, Math.PI * 2); g.fill();
  g.textBaseline = 'middle'; g.fillStyle = '#ffffff'; g.font = fontStack(700, 40); g.fillText(name, x0 + 56, 50);
  g.fillStyle = '#FFD2AE'; g.font = fontStack(500, 38); g.fillText(status, x0 + 56 + nw + 18, 50);
  t.tex.needsUpdate = true;
}
interface PickerView { kind: 'picker'; g: THREE.Group; cart: THREE.Group; boxes: THREE.Object3D[]; held: THREE.Object3D; lx: number; lz: number; stride: number }
interface PackerView { kind: 'packer'; g: THREE.Group; held: THREE.Object3D }
type AgentView = ForkView | PickerView | PackerView;
interface TruckView { g: THREE.Group; wheels: THREE.Object3D[]; loads: THREE.Object3D[][]; lx: number; lz: number }

/**
 * The warehouse interior in 3D: a cutaway building with racks, shelving, packing and the conveyor (whworld.ts),
 * plus the live agents, pallets and boxes from the server's warehouse simulation (10 Hz snapshots, interpolated).
 * Same camera, controls and selection look as the yard (SceneBase).
 */
export class WarehouseScene extends SceneBase<WhSnapshot, WhPick> {
  private w: WhWorld;
  private agents = new Map<string, AgentView>();
  private boxes = new Map<string, THREE.Object3D>();
  private pallets = new Map<string, { g: THREE.Group; boxes: THREE.Object3D[] }>();
  private trucks = new Map<string, TruckView>();
  private rackKey = '';
  private selected: string | null = null;

  private pin: THREE.Group;
  private route: THREE.Mesh;
  private routeDots: THREE.InstancedMesh;
  private routeEnd: THREE.Mesh;

  constructor(canvas: HTMLCanvasElement, box: HTMLElement) {
    super(canvas, box);
    this.w = buildWhWorld(this.scene);

    // selection pin floating over the selected agent
    this.pin = new THREE.Group();
    const pinMat = new THREE.MeshBasicMaterial({ color: 0xff8f3a });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.0, 16), pinMat); cone.rotation.x = Math.PI; cone.position.y = 0.5;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 16), pinMat); ball.position.y = 1.25;
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 12), new THREE.MeshBasicMaterial({ color: 0xffffff })); dot.position.set(0, 1.3, 0.38);
    this.pin.add(cone, ball, dot); this.pin.visible = false; this.scene.add(this.pin);

    // route line on the floor for the selected picker / forklift
    const routeMat = new THREE.MeshBasicMaterial({ color: 0xff8f3a, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
    this.route = new THREE.Mesh(new THREE.BufferGeometry(), routeMat); this.route.renderOrder = 2; this.route.visible = false;
    this.routeDots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.28, 16).rotateX(-H), routeMat, 48); this.routeDots.count = 0; this.routeDots.renderOrder = 2;
    this.routeEnd = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.7, 24).rotateX(-H), routeMat); this.routeEnd.visible = false; this.routeEnd.renderOrder = 2;
    this.scene.add(this.route, this.routeDots, this.routeEnd);

    this.start();
  }

  /* ---------------------------------------------------------------- public API */
  setSelected(id: string | null) { this.selected = id; }

  /** Same angle, lens and zoom as the yard screen; centred on the warehouse floor. */
  protected fitCamera() {
    // shifted east of the building centre so the trucks at the shipping docks are in the opening view too
    this.frameOn(new THREE.Vector3(WH_CENTER.x + 10, 0, WH_CENTER.z - 2), VIEW.refSpan);
  }
  protected pickTargets() {
    const out: THREE.Object3D[] = [];
    for (const v of this.agents.values()) { out.push(v.g); if (v.kind === 'picker') out.push(v.cart); }
    return out;
  }
  protected pickOf(o: THREE.Object3D): WhPick | null { return o.userData.agentId ?? null; }

  /* ------------------------------------------------------------------ models */
  private addAgent(a: WhAgentDTO): AgentView {
    let v: AgentView;
    if (a.kind === 'forklift') {
      const m = makeForklift();
      // telescoping inner mast: rises with the forks once they pass the top of the outer mast
      const inner = new THREE.Group(); inner.position.set(1.2, 0, 0);
      bx(inner, 0.08, 2.3, 0.1, 'forklift', 0, 1.3, 0.38, true); bx(inner, 0.08, 2.3, 0.1, 'forklift', 0, 1.3, -0.38, true);
      bx(inner, 0.08, 0.1, 0.86, 'forklift', 0, 2.45, 0, true);
      m.group.add(inner);
      const tag = makeTag(); this.scene.add(tag.sprite);
      v = { kind: 'forklift', g: m.group, wheels: m.wheels, forks: m.forks, crate: m.crate, inner, lx: a.x, lz: a.z, tag };
    } else {
      const g = makeWorker(a.kind === 'picker' ? SHIRTS[a.i % 3] : 'orange');
      const held = bx(g, 0.5, 0.36, 0.4, crateMats(), 0, 1.05, 0.42); held.visible = false;
      if (a.kind === 'picker') {
        // a two-deck picking cart pushed in front (model faces +x, like the vehicles)
        const cart = new THREE.Group();
        bx(cart, 1.0, 0.06, 0.66, 'pole', 0, 0.32, 0); bx(cart, 1.0, 0.05, 0.66, 'pole', 0, 0.86, 0, true);
        for (const x of [-0.47, 0.47]) for (const z of [-0.3, 0.3]) {
          bx(cart, 0.05, 0.86, 0.05, 'pole', x, 0.6, z, true);
          bx(cart, 0.14, 0.14, 0.06, 'tire', x, 0.08, z, true);
        }
        bx(cart, 0.05, 0.05, 0.66, 'orange', -0.6, 1.1, 0, true); bx(cart, 0.15, 0.05, 0.05, 'orange', -0.54, 1.1, 0.3, true); bx(cart, 0.15, 0.05, 0.05, 'orange', -0.54, 1.1, -0.3, true);
        const boxes: THREE.Object3D[] = [];
        for (const y of [0.35, 0.89]) for (const x of [-0.24, 0.24]) for (const z of [-0.16, 0.16]) {
          const b = bx(cart, 0.44, 0.3, 0.28, crateMats(), x, y + 0.15, z, true); b.visible = false; boxes.push(b);
        }
        cart.userData.agentId = a.id; this.w.world.add(cart);
        v = { kind: 'picker', g, cart, boxes, held, lx: a.x, lz: a.z, stride: 0 };
      } else v = { kind: 'packer', g, held };
    }
    v.g.userData.agentId = a.id;
    this.w.world.add(v.g);
    this.agents.set(a.id, v);
    return v;
  }

  private addPallet(p: WhPalletDTO) {
    const g = new THREE.Group(), boxes: THREE.Object3D[] = [];
    if (p.kind === 'inbound') g.add(makeCrate());
    else {
      bx(g, 1.3, 0.16, 1.1, 'wood', 0, 0.08, 0);
      for (let k = 0; k < 8; k++) {
        const b = bx(g, 0.6, 0.42, 0.5, crateMats(), (k % 2 ? 0.31 : -0.31), 0.37 + Math.floor(k / 4) * 0.43, ((k >> 1) % 2 ? 0.26 : -0.26));
        b.visible = false; boxes.push(b);
      }
    }
    this.w.world.add(g);
    const e = { g, boxes }; this.pallets.set(p.id, e); return e;
  }

  /* ------------------------------------------------------------- per-frame pose */
  protected pose(now: number, al: number) {
    const c = this.curr!, p = this.prev || c;
    const pa = byId(p.agents);

    for (const a of c.agents) {
      const o = pa.get(a.id) || a, v = this.agents.get(a.id) || this.addAgent(a);
      const x = lerp(o.x, a.x, al), z = lerp(o.z, a.z, al), ang = lerpAngle(o.a, a.a, al);
      if (v.kind === 'forklift') {
        const dist = (x - v.lx) * Math.cos(ang) + (z - v.lz) * Math.sin(ang);
        if (Math.abs(dist) < 5) v.wheels.forEach((wh) => { wh.rotation.z -= dist / 0.34; });
        v.lx = x; v.lz = z;
        v.g.position.set(x, 0, z); v.g.rotation.y = -ang;
        const fy = lerp(o.forkY, a.forkY, al);
        v.forks.position.y = 0.1 + fy;
        v.inner.position.y = Math.max(0, fy - 1.4);
        v.crate.visible = !!a.carrying;
        // the selected forklift shows the big orange label instead
        v.tag.sprite.visible = a.id !== this.selected;
        v.tag.sprite.position.set(x, Math.max(3.9, fy + 3.0), z);
        const col = a.paused || a.charging ? '#F5C542' : a.status === 'Idle' ? '#B39C86' : a.status === 'Giving way' ? '#8FA9FF' : '#2FD0A0';
        drawTag(v.tag, a.name, a.paused ? 'Stopped' : a.status, col);
      } else if (v.kind === 'picker') {
        const d = Math.hypot(x - v.lx, z - v.lz);
        if (d < 3) v.stride += d * 2.6;
        v.lx = x; v.lz = z;
        const moving = Math.abs(a.v) > 0.05;
        v.g.position.set(x, moving ? Math.abs(Math.sin(v.stride)) * 0.06 : 0, z);
        v.g.rotation.y = H - ang;
        v.g.userData.l1.rotation.x = moving ? Math.sin(v.stride) * 0.6 : 0; v.g.userData.l2.rotation.x = moving ? -Math.sin(v.stride) * 0.6 : 0;
        v.held.visible = a.holding;
        const ca = lerpAngle(o.ca ?? o.a, a.ca ?? a.a, al);
        v.cart.position.set(x + Math.cos(ca) * 1.0, 0, z + Math.sin(ca) * 1.0); v.cart.rotation.y = -ca;
        v.boxes.forEach((b, k) => { b.visible = k < a.cart; });
      } else {
        v.g.position.set(x, 0, z);
        // packers sway while boxing an order
        v.g.rotation.y = H - ang + (a.holding ? Math.sin(now / 320) * 0.35 : 0);
        v.held.visible = a.holding;
      }
    }

    // pallets in the racks: only rebuilt when the occupancy string changes
    if (c.rack !== this.rackKey) {
      this.rackKey = c.rack;
      const m = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
      for (let i = 0; i < RACK_SLOTS; i++) {
        if (c.rack[i] === '1') {
          const s = rackSlotPos(i);
          this.w.rackPallets.setMatrixAt(i, m.makeTranslation(s.x, s.y + 0.08, s.z));
          this.w.rackCartons.setMatrixAt(i, m.makeTranslation(s.x, s.y + 0.64, s.z));
        } else { this.w.rackPallets.setMatrixAt(i, zero); this.w.rackCartons.setMatrixAt(i, zero); }
      }
      this.w.rackPallets.instanceMatrix.needsUpdate = true; this.w.rackCartons.instanceMatrix.needsUpdate = true;
    }

    // boxes on the tables and conveyor
    const pb = byId(p.boxes), seenB = new Set<string>();
    for (const b of c.boxes) {
      seenB.add(b.id);
      let m = this.boxes.get(b.id);
      if (!m) { m = new THREE.Group(); bx(m, 0.6, 0.42, 0.5, crateMats(), 0, 0.21, 0); this.w.world.add(m); this.boxes.set(b.id, m); }
      const o = pb.get(b.id) || b;
      m.position.set(lerp(o.x, b.x, al), b.y, lerp(o.z, b.z, al)); m.scale.setScalar(Math.max(0.001, lerp(o.s, b.s, al)));
    }
    for (const [id, m] of this.boxes) if (!seenB.has(id)) { this.w.world.remove(m); this.boxes.delete(id); }

    // pallets on the floor: inbound at Receiving, outbound at Shipping
    const pp = byId(p.pallets), seenP = new Set<string>();
    for (const q of c.pallets) {
      seenP.add(q.id);
      const e = this.pallets.get(q.id) || this.addPallet(q), o = pp.get(q.id) || q;
      e.g.position.set(lerp(o.x, q.x, al), 0, lerp(o.z, q.z, al));
      e.g.rotation.y = q.kind === 'inbound' ? H : 0;
      e.g.scale.setScalar(Math.max(0.001, lerp(o.s, q.s, al)));
      e.boxes.forEach((b, k) => { b.visible = k < q.boxes; });
    }
    for (const [id, e] of this.pallets) if (!seenP.has(id)) { this.w.world.remove(e.g); this.pallets.delete(id); }

    // totes waiting at the packing tables, door and charger lamps
    c.stations.forEach((st) => this.w.totes[st.i]?.forEach((t, k) => { t.visible = k < st.totes; }));
    WH.recvDoors.forEach((dx, i) => {
      const busy = c.pallets.some((q) => q.kind === 'inbound' && Math.abs(q.x - dx) < 1 && q.z < WH.recvZ - 0.05);
      (this.w.doorLamps[i].material as THREE.MeshBasicMaterial).color.setHex(busy ? 0xf0b53a : 0x2fd0a0);
    });
    // shipping dock lamps: green = truck docked, amber = truck manoeuvring, red = no truck
    WH.shipDocks.forEach((_, i) => {
      const t = (c.trucks || []).find((k) => k.dock === i && k.state !== 'Leaving');
      const col = !t ? 0xe5484d : t.state === 'Arriving' ? 0xf0b53a : 0x2fd0a0;
      (this.w.doorLamps[WH.recvDoors.length + i].material as THREE.MeshBasicMaterial).color.setHex(col);
    });
    this.poseTrucks(c.trucks || [], p.trucks || [], al);
    c.agents.filter((a) => a.kind === 'forklift').forEach((a) => {
      const l = this.w.chargers[a.i]; if (!l) return;
      (l.material as THREE.MeshBasicMaterial).color.setHex(a.charging ? (Math.sin(now / 250) > 0 ? 0xf0b53a : 0x6b5a2a) : 0x2fd0a0);
    });

    this.w.tick(now);

    // camera follow, selection ring + pin + label, route line
    if (typeof this.followId === 'string') {
      const v = this.agents.get(this.followId);
      if (v) this.followPoint(v.g.position.x, v.g.position.z);
    }
    const sel = this.selected ? c.agents.find((a) => a.id === this.selected) : undefined, sv = sel ? this.agents.get(sel.id) : undefined;
    if (sel && sv) {
      const pos = sv.g.position, top = sel.kind === 'forklift' ? Math.max(3.4, sel.forkY + 2.6) : 2.3;
      this.pin.visible = true; this.pin.position.set(pos.x, top + 0.4 + Math.sin(now / 420) * 0.25, pos.z); this.pin.rotation.y = now / 900;
      this.showSelection({ x: pos.x, z: pos.z }, `${sel.name}  ${sel.status}`, now, top + 2.2, sel.kind === 'forklift' ? 0.62 : 0.4);
      this.drawRoute(sel, pos.x, pos.z);
    } else {
      this.pin.visible = false; this.showSelection(null, '', now); this.drawRoute(null, 0, 0);
    }
  }

  /** Trucks outside the shipping docks, with the loaded pallets showing through the open side. */
  private poseTrucks(now: WhTruckDTO[], before: WhTruckDTO[], al: number) {
    const pb = byId(before), seen = new Set<string>();
    for (const t of now) {
      seen.add(t.id);
      let v = this.trucks.get(t.id);
      if (!v) {
        const m = makeTruck({ name: t.brand, col: t.color });
        // mirrored so the open curtain side faces the camera (south) and the pallets inside can be seen
        m.group.scale.z = -1;
        const loads: THREE.Object3D[][] = [];
        for (let n = 0; n < t.cap; n++) {
          const r = 5 - n, pair: THREE.Object3D[] = [];
          for (const side of [-0.65, 0.65]) { const cr = makeCrate(); cr.position.set(-5.7 + r * 1.55, WH.truck.bedY, side); cr.visible = false; m.group.add(cr); pair.push(cr); }
          loads.push(pair);
        }
        this.w.world.add(m.group);
        v = { g: m.group, wheels: m.wheels, loads, lx: t.x, lz: t.z }; this.trucks.set(t.id, v);
      }
      const o = pb.get(t.id) || t, x = lerp(o.x, t.x, al), z = lerp(o.z, t.z, al), a = lerpAngle(o.a, t.a, al);
      const dist = (x - v.lx) * Math.cos(a) + (z - v.lz) * Math.sin(a);
      if (Math.abs(dist) < 5) v.wheels.forEach((w) => { w.rotation.z -= dist / 0.62; });
      v.lx = x; v.lz = z;
      v.g.position.set(x, 0, z); v.g.rotation.y = -a;
      v.loads.forEach((pair, n) => pair.forEach((cr) => { cr.visible = n < t.loaded; }));
    }
    for (const [id, v] of this.trucks) if (!seen.has(id)) { this.w.world.remove(v.g); this.trucks.delete(id); }
  }

  /** Flat ribbon from the agent along its remaining waypoints, with a dot at each turn and a ring at the end. */
  private drawRoute(a: WhAgentDTO | null, x: number, z: number) {
    const r = a?.route;
    if (!r || r.length < 4) { this.route.visible = false; this.routeDots.count = 0; this.routeEnd.visible = false; return; }
    const pts: [number, number][] = [[x, z]];
    for (let k = 2; k < r.length; k += 2) pts.push([r[k], r[k + 1]]);
    const pos: number[] = [], wd = 0.11, y = 0.05;
    for (let k = 1; k < pts.length; k++) {
      const [x0, z0] = pts[k - 1], [x1, z1] = pts[k], len = Math.hypot(x1 - x0, z1 - z0); if (len < 0.01) continue;
      const nx = (-(z1 - z0) / len) * wd, nz = ((x1 - x0) / len) * wd;
      pos.push(x0 + nx, y, z0 + nz, x1 + nx, y, z1 + nz, x1 - nx, y, z1 - nz, x0 + nx, y, z0 + nz, x1 - nx, y, z1 - nz, x0 - nx, y, z0 - nz);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.route.geometry.dispose(); this.route.geometry = g; this.route.visible = true;
    const m = new THREE.Matrix4(), n = Math.min(pts.length - 2, 48);
    for (let k = 0; k < n; k++) this.routeDots.setMatrixAt(k, m.makeTranslation(pts[k + 1][0], y + 0.005, pts[k + 1][1]));
    this.routeDots.count = Math.max(0, n); this.routeDots.instanceMatrix.needsUpdate = true;
    const e = pts[pts.length - 1]; this.routeEnd.position.set(e[0], y + 0.01, e[1]); this.routeEnd.visible = true;
  }
}
