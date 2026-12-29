// Static geometry of the warehouse interior (cutaway): floor and zones, walls with dock doors, pallet racks,
// carton shelving, packing tables, the conveyor, chargers and a few ambient walkers.
// Everything is placed from the shared floor plan in shared/wh.ts, so it lines up with the server simulation.
import * as THREE from 'three';
import { WH, RACK_SLOTS, bayZ, pickZ } from '../../../shared/wh';
import { mk } from './materials';
import { bx, flat, canvasTex, fontStack } from './primitives';
import { makeWorker, crateMats } from './models';

export interface Walker { m: THREE.Group; x0: number; x1: number; z: number; t: number; sp: number }
export interface WhWorld {
  world: THREE.Group;
  rackPallets: THREE.InstancedMesh; rackCartons: THREE.InstancedMesh;
  totes: THREE.Object3D[][];          // per packing station, tote meshes shown by queue length
  doorLamps: THREE.Mesh[];            // receiving doors then shipping doors
  chargers: THREE.Mesh[];             // charger lamps, one per forklift
  walkers: Walker[];
  tick(now: number): void;
}

const F = WH.floor;
export const WH_CENTER = { x: (F.x0 + F.x1) / 2, z: (F.z0 + F.z1) / 2 };
const H = Math.PI / 2;

/** World position of a rack slot (pallet base), matching where a forklift sets it down in the simulation. */
export function rackSlotPos(idx: number) {
  const L = WH.levels.length, l = idx % L, b = Math.floor(idx / L) % WH.bays, as = Math.floor(idx / (L * WH.bays));
  const a = Math.floor(as / 2), s = as % 2;
  // the forklift stops 1.3 m off the aisle centre; the pallet sits 2.05 m ahead of the forklift centre
  return { x: WH.aisles[a] + (s ? 1 : -1) * 3.35, y: WH.levels[l], z: bayZ(b) };
}

function label(text: string, w: number, h: number, color: string, size = 120) {
  const tex = canvasTex(1024, Math.round((1024 * h) / w), (g: CanvasRenderingContext2D, cw: number, ch: number) => {
    g.clearRect(0, 0, cw, ch);
    g.fillStyle = color; g.font = fontStack(800, size); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, cw / 2, ch / 2);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  m.rotation.x = -H;
  return m;
}

export function buildWhWorld(scene: THREE.Scene): WhWorld {
  const world = new THREE.Group(); scene.add(world);
  const W = F.x1 - F.x0, D = F.z1 - F.z0, cx = WH_CENTER.x, cz = WH_CENTER.z;

  /* ---------- slab, floor, zones, markings ---------- */
  bx(world, W + 3, 0.6, D + 3, 'wallShade', cx, -0.31, cz, true);
  flat(world, W, D, 'floorIn', cx, 0.005, cz);
  // painted zone names, placed where nothing drives over them
  const namePos: Record<string, [number, number]> = {
    zoneRecv: [-55.5, -19.5], zoneStore: [-35.5, 15.2], zonePick: [3.75, 15.2], zonePack: [33.5, 3.7], zoneShip: [33, -14.4],
  };
  for (const z of WH.zones) {
    flat(world, z.x1 - z.x0, z.z1 - z.z0, z.key, (z.x0 + z.x1) / 2, 0.012, (z.z0 + z.z1) / 2);
    const lw = Math.min(13, z.name.length * 1.9), t = label(z.name, lw, 2.5, 'rgba(96,72,50,0.75)', 150);
    const [lx, lz] = namePos[z.key] || [(z.x0 + z.x1) / 2, (z.z0 + z.z1) / 2];
    t.position.set(lx, 0.03, lz); world.add(t);
  }
  const lineM = mk('bay');
  const dash = (x0: number, z0: number, x1: number, z1: number, w = 0.14, gap = 0) => {
    const len = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(z1 - z0, x1 - x0);
    if (!gap) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(len, w), lineM); m.rotation.set(-H, 0, -ang);
      m.position.set((x0 + x1) / 2, 0.025, (z0 + z1) / 2); world.add(m); return;
    }
    for (let d = 0; d < len; d += gap * 2) {
      const l = Math.min(gap, len - d), mx = x0 + Math.cos(ang) * (d + l / 2), mz = z0 + Math.sin(ang) * (d + l / 2);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(l, w), lineM); m.rotation.set(-H, 0, -ang); m.position.set(mx, 0.025, mz); world.add(m);
    }
  };
  // cross aisle: edge lines and a dashed centre line between the two lanes
  dash(F.x0 + 1, WH.crossZ - 2.4, -9, WH.crossZ - 2.4); dash(F.x0 + 1, WH.crossZ + 2.4, -9, WH.crossZ + 2.4);
  dash(F.x0 + 1, WH.crossZ, -9, WH.crossZ, 0.12, 1.2);
  // forklift aisles: dashed centre lines
  for (const ax of WH.aisles) dash(ax, WH.crossZ + 2.6, ax, bayZ(WH.bays - 1) + 1.6, 0.1, 0.9);
  // pick corridors and drop boxes
  dash(-7, WH.pickNorthZ - 1.3, 15, WH.pickNorthZ - 1.3); dash(-7, WH.pickSouthZ + 1.3, 38, WH.pickSouthZ + 1.3);
  // receiving bays (pallet set-down squares) and shipping lanes
  const square = (x: number, z: number, w: number, d: number) => {
    dash(x - w / 2, z - d / 2, x + w / 2, z - d / 2, 0.1); dash(x - w / 2, z + d / 2, x + w / 2, z + d / 2, 0.1);
    dash(x - w / 2, z - d / 2, x - w / 2, z + d / 2, 0.1); dash(x + w / 2, z - d / 2, x + w / 2, z + d / 2, 0.1);
  };
  WH.recvDoors.forEach((x) => square(x, WH.recvZ, 2.2, 2.0));
  WH.shipLanes.forEach((s) => square(s.x, s.z, 2.4, 2.2));

  /* ---------- walls: tall at the back (north + west), low at the front so the camera sees in ---------- */
  const TH = 0.4, WHt = WH.wallH, DW = 4.6, DH = 5.2;
  const doors = [...WH.recvDoors];
  let x = F.x0;
  for (const dx of doors) {
    const a = dx - DW / 2;
    if (a > x) bx(world, a - x, WHt, TH, 'wallIn', (x + a) / 2, WHt / 2, F.z0 - TH / 2, true);
    bx(world, DW, WHt - DH, TH, 'wallIn', dx, DH + (WHt - DH) / 2, F.z0 - TH / 2, true);
    x = dx + DW / 2;
  }
  bx(world, F.x1 + TH - x, WHt, TH, 'wallIn', (x + F.x1 + TH) / 2, WHt / 2, F.z0 - TH / 2, true);
  bx(world, TH, WHt, D + TH, 'wallIn', F.x0 - TH / 2, WHt / 2, cz - TH / 2, true);
  // low east wall with gaps for the shipping docks
  {
    const gaps = WH.shipDocks.map((z) => [z - 1.75, z + 1.75]).sort((a, b) => a[0] - b[0]);
    let z = F.z0 - TH;
    for (const [g0, g1] of [...gaps, [F.z1 + TH, F.z1 + TH]]) {
      if (g0 > z) bx(world, TH, 1.1, g0 - z, 'wallShade', F.x1 + TH / 2, 0.55, (z + g0) / 2, true);
      z = g1;
    }
  }
  bx(world, W + TH * 2, 1.1, TH, 'wallShade', cx, 0.55, F.z1 + TH / 2, true);
  // columns along the back walls and a top rail, so the cut walls read as a building
  for (let cxx = F.x0 + 6; cxx < F.x1; cxx += 12) if (!doors.some((d) => Math.abs(d - cxx) < 3.2)) bx(world, 0.7, WHt, 0.5, 'wallShade', cxx, WHt / 2, F.z0 + 0.2, true);
  for (let czz = F.z0 + 8; czz < F.z1; czz += 12) bx(world, 0.5, WHt, 0.7, 'wallShade', F.x0 + 0.2, WHt / 2, czz, true);
  bx(world, W + TH, 0.35, 0.6, 'roof', cx, WHt + 0.17, F.z0 - TH / 2, true);
  bx(world, 0.6, 0.35, D + TH, 'roof', F.x0 - TH / 2, WHt + 0.17, cz, true);
  // dock doors: dark opening, roller door half up, signal lamp, door number
  const doorLamps: THREE.Mesh[] = [];
  const dockSign = (dx: number, txt: string) => {
    bx(world, DW - 0.2, DH, 0.1, 'doorDark', dx, DH / 2, F.z0 - TH + 0.02, true);
    bx(world, DW - 0.1, DH * 0.42, 0.18, 'doorPanel', dx, DH - DH * 0.21, F.z0 + 0.05, true);
    for (let k = 1; k < 5; k++) bx(world, DW - 0.1, 0.05, 0.2, 'wallShade', dx, DH - k * DH * 0.084, F.z0 + 0.06, true);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12), new THREE.MeshBasicMaterial({ color: 0x2fd0a0 }));
    lamp.position.set(dx + DW / 2 + 0.5, DH - 0.4, F.z0 + 0.3); world.add(lamp); doorLamps.push(lamp);
    const t = label(txt, 3.2, 1.2, '#ffffff', 300); t.rotation.set(0, 0, 0);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.2), mk('roof')); back.position.set(dx, DH + 1.1, F.z0 + 0.02); world.add(back);
    t.position.set(dx, DH + 1.1, F.z0 + 0.04); world.add(t);
  };
  WH.recvDoors.forEach((dx, i) => dockSign(dx, `R${i + 1}`));
  // shipping docks in the east wall: door frame with the roller door up, bumpers, dock plate, lamp and sign (facing outside)
  WH.shipDocks.forEach((dz, i) => {
    const ex = F.x1 + TH / 2, FH = 4.6;
    for (const s of [-1, 1]) {
      bx(world, 0.5, FH, 0.3, 'wallShade', ex, FH / 2, dz + s * 1.9);
      bx(world, 0.35, 0.6, 0.35, 'doorDark', F.x1 + TH + 0.18, 1.0, dz + s * 1.35, true);    // rubber bumpers
    }
    bx(world, 0.5, 0.5, 4.1, 'wallShade', ex, FH + 0.25, dz);
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 3.6, 14), mk('doorPanel')); roll.rotation.x = H; roll.position.set(ex - 0.2, FH - 0.3, dz); world.add(roll);
    bx(world, 1.6, 0.06, 3.3, 'pole', F.x1 - 0.6, 0.04, dz, true);                             // dock leveller plate
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12), new THREE.MeshBasicMaterial({ color: 0x2fd0a0 }));
    lamp.position.set(F.x1 + TH + 0.2, FH - 0.6, dz - 2.3); world.add(lamp); doorLamps.push(lamp);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.0), mk('roof')); back.rotation.y = H; back.position.set(F.x1 + TH + 0.27, FH + 0.25, dz); world.add(back);
    const t = label(`S${i + 1}`, 2.4, 1.0, '#ffffff', 300); t.rotation.set(0, H, 0); t.position.set(F.x1 + TH + 0.29, FH + 0.25, dz); world.add(t);
  });

  /* ---------- outside the shipping docks: apron, truck bays and the two roads ---------- */
  {
    const T = WH.truck, ax0 = F.x1 + TH, ax1 = T.outX + 8, az0 = T.spawnZ - 6, az1 = F.z1 - 14;
    flat(world, ax1 - ax0, az1 - az0, 'asphalt', (ax0 + ax1) / 2, -0.01, (az0 + az1) / 2);
    WH.shipDocks.forEach((dz) => { dash(ax0, dz - 1.75, T.dockX + 7, dz - 1.75, 0.12); dash(ax0, dz + 1.75, T.dockX + 7, dz + 1.75, 0.12); });
    for (const rx of [T.inX, T.outX]) dash(rx, az0 + 1, rx, -30, 0.14, 1.6);
    const tIn = label('TRUCKS IN', 9, 1.6, 'rgba(255,255,255,0.75)', 150); tIn.rotation.set(-H, 0, H); tIn.position.set(T.inX - 2.4, 0.03, -48); world.add(tIn);
    const tOut = label('TRUCKS OUT', 9, 1.6, 'rgba(255,255,255,0.75)', 150); tOut.rotation.set(-H, 0, -H); tOut.position.set(T.outX + 2.4, 0.03, -48); world.add(tOut);
  }

  /* ---------- pallet racks ---------- */
  const zA = WH.bayZ0 - WH.bayDZ / 2, zB = bayZ(WH.bays - 1) + WH.bayDZ / 2, RL = zB - zA, RH = WH.rackH, rh = WH.rackHalf;
  for (const rx of WH.rackRows) {
    for (const fx of [rx - rh + 0.06, rx + rh - 0.06]) {
      for (let k = 0; k <= WH.bays; k++) bx(world, 0.12, RH, 0.12, 'rackBlue', fx, RH / 2, zA + k * WH.bayDZ);
      for (let l = 1; l < WH.levels.length; l++) bx(world, 0.1, 0.16, RL, 'rackBeam', fx, WH.levels[l] - 0.08, (zA + zB) / 2);
      bx(world, 0.1, 0.12, RL, 'rackBlue', fx, RH, (zA + zB) / 2, true);
    }
    // cross ties between the two faces, and an end guard where the aisle meets the cross aisle
    for (let k = 0; k <= WH.bays; k += 3) for (const y of [2.2, 5.0, 7.8]) bx(world, rh * 2 - 0.12, 0.06, 0.06, 'rackBlue', rx, y, zA + k * WH.bayDZ, true);
    bx(world, rh * 2 + 0.2, 0.5, 0.25, 'bay', rx, 0.25, zA - 0.3);
  }
  // pallets in the racks: one instance per slot, hidden (scale 0) when the slot is empty
  const palletGeo = new THREE.BoxGeometry(1.1, 0.16, 1.3), cartonGeo = new THREE.BoxGeometry(0.95, 0.95, 1.15);
  const rackPallets = new THREE.InstancedMesh(palletGeo, mk('wood'), RACK_SLOTS);
  const rackCartons = new THREE.InstancedMesh(cartonGeo, crateMats(), RACK_SLOTS);
  rackPallets.castShadow = rackCartons.castShadow = true; rackCartons.receiveShadow = true;
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < RACK_SLOTS; i++) { rackPallets.setMatrixAt(i, zero); rackCartons.setMatrixAt(i, zero); }
  world.add(rackPallets, rackCartons);

  /* ---------- carton shelving in the pick zone ---------- */
  const pA = WH.pickZ0 - WH.pickDZ / 2, pB = pickZ(WH.pickBays - 1) + WH.pickDZ / 2, PL = pB - pA, sh = WH.shelfHalf, SH = 2.4;
  const cartonSpots: number[][] = [];
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const rx of WH.shelfRows) {
    for (const fx of [rx - sh + 0.05, rx + sh - 0.05]) for (let k = 0; k <= WH.pickBays; k += 3) bx(world, 0.08, SH, 0.08, 'rackBlue', fx, SH / 2, pA + k * WH.pickDZ);
    for (const y of [...WH.pickLevels, SH]) bx(world, sh * 2, 0.06, PL, 'shelf', rx, y - 0.05, (pA + pB) / 2, y === SH);
    for (let b = 0; b < WH.pickBays; b++) for (const y of WH.pickLevels) for (const s of [-1, 1]) {
      if (rnd() < 0.85) cartonSpots.push([rx + s * 0.4, y + 0.2, pickZ(b) + (rnd() - 0.5) * 0.5]);
      if (rnd() < 0.6) cartonSpots.push([rx + s * 0.4, y + 0.2, pickZ(b) + (rnd() < 0.5 ? -0.6 : 0.6)]);
    }
  }
  const pickCartons = new THREE.InstancedMesh(new THREE.BoxGeometry(0.62, 0.4, 0.5), crateMats(), cartonSpots.length);
  const m4 = new THREE.Matrix4();
  cartonSpots.forEach((p, i) => pickCartons.setMatrixAt(i, m4.makeTranslation(p[0], p[1], p[2])));
  pickCartons.castShadow = true; world.add(pickCartons);

  /* ---------- packing tables, totes ---------- */
  const totes: THREE.Object3D[][] = [];
  WH.stations.forEach((s) => {
    const tw = WH.tableW, td = WH.tableD, th = WH.tableH;
    bx(world, tw, 0.08, td, 'wallWhite', s.x, th - 0.04, s.z);
    for (const lx of [-1, 1]) for (const lz of [-1, 1]) bx(world, 0.08, th - 0.08, 0.08, 'pole', s.x + lx * (tw / 2 - 0.1), (th - 0.08) / 2, s.z + lz * (td / 2 - 0.1), true);
    bx(world, 0.5, 0.35, 0.05, 'glass', s.x - 1.0, th + 0.45, s.z - td / 2 + 0.15, true);           // screen
    bx(world, 0.05, 0.3, 0.05, 'pole', s.x - 1.0, th + 0.15, s.z - td / 2 + 0.15, true);
    bx(world, tw, 0.05, 0.05, 'pole', s.x, th + 1.4, s.z - td / 2 + 0.05, true);                    // tape / label rail
    const st: THREE.Object3D[] = [];
    for (let k = 0; k < 4; k++) {
      const t = bx(world, 0.6, 0.32, 0.42, 'tote', s.x - 1.1 + k * 0.66, th + 0.16, s.z + td / 2 - 0.26);
      t.visible = false; st.push(t);
    }
    totes.push(st);
    // a stack of flat cardboard beside the table
    bx(world, 1.0, 0.6, 0.8, 'boxSide', s.x + tw / 2 + 0.9, 0.3, s.z - 0.2);
  });

  /* ---------- feeder belts and the conveyor to Shipping ---------- */
  const beltTex = canvasTex(64, 256, (g: CanvasRenderingContext2D, w: number, h: number) => {
    g.fillStyle = '#3a3f4e'; g.fillRect(0, 0, w, h); g.fillStyle = '#555b6e';
    for (let y = 0; y < h; y += 32) g.fillRect(0, y, w, 10);
  });
  beltTex.wrapS = beltTex.wrapT = THREE.RepeatWrapping;
  const belts: THREE.Texture[] = [];
  const conveyor = (x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0), alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, y = WH.tableH;
    const t = beltTex.clone(); t.needsUpdate = true; t.repeat.set(1, len / 1.2);
    belts.push(t);
    // the plane's length runs along its local +y; spin it so +y points to the end of the belt (the stripes move that way)
    const top = new THREE.Mesh(new THREE.PlaneGeometry(0.9, len), new THREE.MeshLambertMaterial({ map: t }));
    top.rotation.set(-H, 0, Math.atan2(-(x1 - x0), -(z1 - z0)));
    top.position.set(mx, y - 0.02, mz); top.receiveShadow = true; world.add(top);
    bx(world, alongX ? len : 1.1, 0.16, alongX ? 1.1 : len, 'belt', mx, y - 0.11, mz, true);
    for (const s of [-1, 1]) bx(world, alongX ? len : 0.06, 0.12, alongX ? 0.06 : len, 'pole', mx + (alongX ? 0 : s * 0.55), y + 0.03, mz + (alongX ? s * 0.55 : 0), true);
    for (let d = 0; d <= len; d += 2.4) {
      const px = alongX ? Math.min(x0, x1) + d : mx, pz = alongX ? mz : Math.min(z0, z1) + d;
      bx(world, 0.08, y - 0.2, 0.08, 'pole', px + (alongX ? 0 : 0.45), (y - 0.2) / 2, pz + (alongX ? 0.45 : 0), true);
      bx(world, 0.08, y - 0.2, 0.08, 'pole', px - (alongX ? 0 : 0.45), (y - 0.2) / 2, pz - (alongX ? 0.45 : 0), true);
    }
  };
  WH.stations.forEach((s, i) => { const sx = s.x + (i === 0 ? 1.0 : -1.0); conveyor(sx + (i === 0 ? 0.6 : -0.6), WH.feederZ, WH.conveyorX + (i === 0 ? -0.45 : 0.45), WH.feederZ); });
  conveyor(WH.conveyorX, WH.feederZ + 0.55, WH.conveyorX, WH.conveyorEndZ - 0.3);
  // end stop
  bx(world, 1.2, 0.3, 0.12, 'bay', WH.conveyorX, WH.tableH + 0.1, WH.conveyorEndZ - 0.9);

  /* ---------- chargers in Receiving (one per forklift, beside its parking spot) ---------- */
  const chargers: THREE.Mesh[] = [];
  WH.recvDoors.forEach((dx, i) => {
    const px = dx + 2.6, pz = WH.forkHomeZ + 0.3;
    bx(world, 0.6, 1.5, 0.45, 'truckShade', px, 0.75, pz);
    bx(world, 0.45, 0.3, 0.05, 'glass', px, 1.2, pz + 0.24, true);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), new THREE.MeshBasicMaterial({ color: 0x2fd0a0 }));
    lamp.position.set(px, 1.6, pz); world.add(lamp); chargers.push(lamp);
    const t = label(`C${i + 1}`, 1.6, 0.8, 'rgba(47,160,110,0.9)', 400); t.position.set(px, 0.03, pz + 1.1); world.add(t);
  });
  // C4 for the shipping forklift, beside its parking spot
  {
    const SH = WH.shipForkHome, px = SH.x + 2.6, pz = SH.z + 0.3;
    bx(world, 0.6, 1.5, 0.45, 'truckShade', px, 0.75, pz);
    bx(world, 0.45, 0.3, 0.05, 'glass', px, 1.2, pz + 0.24, true);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), new THREE.MeshBasicMaterial({ color: 0x2fd0a0 }));
    lamp.position.set(px, 1.6, pz); world.add(lamp); chargers.push(lamp);
    const t = label('C4', 1.6, 0.8, 'rgba(47,160,110,0.9)', 400); t.position.set(px, 0.03, pz + 1.1); world.add(t);
  }

  /* ---------- south strip: office, empty-pallet stacks, ambient walkers ---------- */
  const OX = F.x0 + 7, OZ = F.z1 - 5;
  bx(world, 12, 3.2, 7, 'wallWhite', OX, 1.6, OZ);
  bx(world, 12.4, 0.2, 7.4, 'roof', OX, 3.3, OZ, true);
  for (let k = 0; k < 4; k++) bx(world, 1.8, 1.0, 0.06, 'glass', OX - 4.2 + k * 2.8, 2.0, OZ - 3.52, true);
  bx(world, 1.0, 2.1, 0.06, 'doorDark', OX + 5.2, 1.05, OZ - 3.52, true);
  const ot = label('OFFICE', 6, 1.4, 'rgba(120,96,72,0.55)'); ot.position.set(OX, 0.03, OZ - 5.2); world.add(ot);
  for (let k = 0; k < 5; k++) for (let n = 0; n < 4 + (k % 3); n++) bx(world, 1.2, 0.15, 1.0, 'wood', -40 + k * 3.2, 0.08 + n * 0.17, F.z1 - 2.2);
  // stretch-wrap machine at Shipping
  const wrapX = 17.5, wrapZ = -21.5;
  bx(world, 2.6, 0.12, 2.6, 'pole', wrapX, 0.06, wrapZ);
  bx(world, 0.2, 3, 0.2, 'orange', wrapX + 1.4, 1.5, wrapZ);
  bx(world, 0.6, 0.5, 0.4, 'wrap', wrapX + 1.4, 1.4, wrapZ - 0.3);

  const walkers: Walker[] = [];
  [[-44, 34, 17.6, 0.0, 1.1, 'shirtB'], [-30, 20, 19.4, 2.1, 0.9, 'shirtC'], [-50, 10, 21.2, 4.0, 1.0, 'orange']].forEach((w: any[]) => {
    const m = makeWorker(w[5]); world.add(m);
    walkers.push({ m, x0: w[0], x1: w[1], z: w[2], t: w[3], sp: w[4] * 0.12 });
  });

  const tick = (now: number) => {
    const secs = now / 1000;
    for (const t of belts) t.offset.y = (-secs * 1.5) / 1.2; // same 1.5 m/s as the boxes
    for (const w of walkers) {
      const ph = w.t + secs * w.sp, u = (Math.sin(ph) + 1) / 2, dir = Math.cos(ph) >= 0 ? 1 : -1;
      const x = w.x0 + (w.x1 - w.x0) * u, stride = (x - w.x0) * 2.6;
      w.m.position.set(x, Math.abs(Math.sin(stride)) * 0.06, w.z);
      w.m.rotation.y = dir > 0 ? H : -H;
      w.m.userData.l1.rotation.x = Math.sin(stride) * 0.6; w.m.userData.l2.rotation.x = -Math.sin(stride) * 0.6;
    }
  };

  return { world, rackPallets, rackCartons, totes, doorLamps, chargers, walkers, tick };
}
