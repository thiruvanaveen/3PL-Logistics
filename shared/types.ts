// The JSON the server streams to the client. Everything the UI and the 3D scene need is in here.
export type TruckState = 'ENTER' | 'WAIT' | 'BACK' | 'DOCKED' | 'WORK' | 'CLOSING' | 'LEAVEWAIT' | 'EXIT';
export type Tone = 'ok' | 'info' | 'idle' | 'warn';

export interface SiteDTO { code: string; name: string; city: string; fill: number; stock: number }

export interface TruckDTO {
  id: string; ship: string; party: string;
  brand: string; brandColor: string;
  dock: number; kind: 'load' | 'unload'; total: number; done: number;
  state: TruckState; label: string; tone: Tone; step: number;
  x: number; z: number; a: number; v: number; ang: number;
  t0: number;                 // wall-clock ms when the truck appeared
  slots: boolean[];           // near-side pallets (the ones forklifts work on)
  far: boolean[];             // static far-side load
}

export interface ForkliftDTO {
  i: number; name: string; driver: string;
  x: number; z: number; a: number; v: number; forkY: number;
  carrying: boolean; status: string; task: string;
  battery: number; moves: number; paused: boolean; charging: boolean;
}

export interface CarDTO { id: string; type: 'car' | 'van'; color: string; x: number; z: number; a: number; v: number }
export interface CrateDTO { id: string; x: number; z: number; ry: number; y: number; s: number }

export interface DockDTO { i: number; truckId: string | null; occupied: boolean }

export interface Snapshot {
  time: number; speed: number; siteIndex: number;
  stock: number; stock0: number; onTime: number; served: number;
  trucks: TruckDTO[]; forklifts: ForkliftDTO[]; cars: CarDTO[];
  crates: CrateDTO[]; pads: CrateDTO[];
  docks: DockDTO[]; doors: number[]; boom: number;
}
