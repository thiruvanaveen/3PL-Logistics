// Warehouse interior: floor plan shared by the server simulation and the 3D scene, plus the streamed JSON.
// World units are metres, same scale as the yard (a forklift is about 2.6 long).
//
//   north wall (z = -26): receiving doors; east wall (x = 42): shipping docks S1 / S2 with trucks outside
//   Receiving  x -62..-12, z -25..-13   pallets arrive at three doors, one forklift per door
//   Cross aisle            z ~ -10.8    the only way between Receiving and the rack aisles
//   Storage    x -62..-10, z  -9..13    six aisles of tall pallet racks (6 levels); forklifts drive only along aisles
//   Pick       x  -6..14,  z  -9..13    carton shelving; pickers walk the aisles with carts
//   Pack       x  16..38,  z   2..12    two packing tables, a feeder and a conveyor running north
//   Shipping   x  14..40,  z -25..-13   boxes are stacked on pallets; forklift FL-04 loads them into the trucks
//   Outside    x  42..80                trucks arrive on the road at x = 60, back up to a dock, leave on the road at x = 74

export const WH = {
  floor: { x0: -64, x1: 42, z0: -26, z1: 26 },
  wallH: 10,
  recvDoors: [-48, -36, -24],
  zones: [
    { key: 'zoneRecv', name: 'RECEIVING', x0: -62, x1: -12, z0: -25, z1: -13.6 },
    { key: 'zoneStore', name: 'STORAGE', x0: -62, x1: -9, z0: -9.5, z1: 13.5 },
    { key: 'zonePick', name: 'PICK', x0: -7, x1: 14.5, z0: -9.5, z1: 13.5 },
    { key: 'zonePack', name: 'PACK', x0: 16, x1: 38, z0: 2.5, z1: 12.5 },
    { key: 'zoneShip', name: 'SHIPPING', x0: 14, x1: 40, z0: -25, z1: -13 },
  ],

  // storage racks: double-sided rows along z with forklift aisles between them (8 m pitch)
  aisles: [-56, -48, -40, -32, -24, -16],
  rackRows: [-60, -52, -44, -36, -28, -20, -12],
  rackHalf: 1.3,            // half depth of a double-sided rack row (two pallets back to back)
  bays: 9, bayZ0: -7, bayDZ: 2.2,
  levels: [0.12, 1.5, 2.88, 4.26, 5.64, 7.02],
  rackH: 8.5,
  recvZ: -21,               // where inbound pallets are set down
  crossZ: -10.8,            // centre of the cross aisle; eastbound lane crossZ + 1.1, westbound crossZ - 1.1
  forkHomeZ: -16.6,         // forklifts park inside Receiving in front of their door, clear of the cross aisle (forks included)

  // pick shelving: lower carton shelves, one aisle per picker lane
  pickAisles: [-2, 4, 10],
  shelfRows: [-5, 1, 7, 13],
  shelfHalf: 0.8,
  pickBays: 9, pickZ0: -7, pickDZ: 2.1,
  pickLevels: [0.35, 1.05, 1.75],
  pickNorthZ: -11.5,        // corridor north of the shelves (picker start)
  pickSouthZ: 12.4,         // corridor south of the shelves (route to packing)

  // packing: tables along x, packers stand on the north side, pickers drop totes on the south side
  stations: [{ x: 21, z: 7.6 }, { x: 31, z: 7.6 }],
  tableW: 3.2, tableD: 1.4, tableH: 0.9,
  conveyorX: 26, feederZ: 7.6, conveyorEndZ: -14.5,
  // shipping: outbound pallets east of the conveyor end, one lane per dock; FL-04 picks them up from the east side
  shipDocks: [-22, -17],                    // z of dock doors S1 and S2 in the east wall
  shipLanes: [{ x: 28.6, z: -22, dock: 0 }, { x: 28.6, z: -17, dock: 1 }],
  shipForkHome: { x: 35, z: -11 },
  truck: { dockX: 48.9, inX: 60, outX: 74, spawnZ: -80, turnR: 6, cap: 4, bedY: 1.1 },
} as const;

/** Rack slot index: aisle a (0..2), side s (0 = west face, 1 = east face), bay b, level l. */
export const rackIndex = (a: number, s: number, b: number, l: number) => ((a * 2 + s) * WH.bays + b) * WH.levels.length + l;
export const RACK_SLOTS = WH.aisles.length * 2 * WH.bays * WH.levels.length;
export const pickIndex = (a: number, s: number, b: number, l: number) => ((a * 2 + s) * WH.pickBays + b) * WH.pickLevels.length + l;
export const PICK_SLOTS = WH.pickAisles.length * 2 * WH.pickBays * WH.pickLevels.length;
export const bayZ = (b: number) => WH.bayZ0 + b * WH.bayDZ;
export const pickZ = (b: number) => WH.pickZ0 + b * WH.pickDZ;

export type OrderStatus = 'Queued' | 'Picking' | 'Packing' | 'Packed' | 'Shipped';
export const ORDER_STEPS: OrderStatus[] = ['Queued', 'Picking', 'Packing', 'Packed', 'Shipped'];
export type MoveType = 'RECEIVE' | 'PUTAWAY' | 'REPLEN' | 'PICK' | 'PACK' | 'SHIP';
export type AgentKind = 'forklift' | 'picker' | 'packer';

export interface WhAgentDTO {
  id: string; kind: AgentKind; i: number; name: string; operator: string;
  x: number; z: number; a: number; v: number;
  ca: number;               // pickers: heading of the cart pushed in front (it only turns while walking)
  forkY: number;            // forklifts: fork height
  carrying: string | null;  // what it holds, e.g. "1 pallet · SKU-1004" or "3 cartons"
  cart: number;             // pickers: cartons in the cart (drawn on the cart)
  holding: boolean;         // pickers/packers: has a carton in hand right now
  status: string; task: string;
  battery: number; moves: number; paused: boolean; charging: boolean;
  orderId: string | null;
  route: number[];          // next waypoints [x, z, x, z, ...] starting at its position (for the floor path line)
}
export interface WhLineDTO { sku: string; name: string; qty: number; picked: number; loc: string }
export interface WhOrderDTO {
  id: string; customer: string; status: OrderStatus;
  step: number;             // index in ORDER_STEPS
  prog: number;             // 0..1 progress inside the current step
  units: number; picked: number;
  lines: WhLineDTO[];
  picker: string | null; packer: string | null;
  ts: (number | null)[];    // wall-clock ms when each step was reached
}
export interface WhMoveDTO { id: number; t: number; type: MoveType; sku: string; qty: number; from: string; to: string; operator: string }
export interface WhBoxDTO { id: string; x: number; y: number; z: number; s: number; orderId: string }
export interface WhPalletDTO { id: string; x: number; z: number; boxes: number; s: number; sku?: string; kind: 'inbound' | 'outbound' }
export interface WhStationDTO { i: number; totes: number; packing: string | null; prog: number }
export type WhTruckState = 'Arriving' | 'Docked' | 'Loading' | 'Leaving';
export interface WhTruckDTO {
  id: string; brand: string; color: string;
  x: number; z: number; a: number; v: number;
  dock: number;             // 0 = S1, 1 = S2
  loaded: number; cap: number;
  state: WhTruckState;
}
export interface WhKpiDTO { open: number; unitsToday: number; pph: number; accuracy: number; shippedToday: number }

export interface WhSnapshot {
  time: number; speed: number;
  kpi: WhKpiDTO;
  agents: WhAgentDTO[];
  orders: WhOrderDTO[];     // open orders plus the most recently shipped
  moves: WhMoveDTO[];       // newest first
  rack: string;             // one char per rack slot: '1' = pallet in place
  pallets: WhPalletDTO[];   // inbound pallets on the floor and outbound pallets at Shipping
  boxes: WhBoxDTO[];        // boxes on the packing tables and conveyor
  stations: WhStationDTO[];
  trucks: WhTruckDTO[];     // trucks outside the shipping docks
}
