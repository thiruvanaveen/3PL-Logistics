// Geometry and static data shared by the simulation (server) and the 3D scene (web).
// World units are metres. x runs east, z runs south (towards the main street).
export const DOCK_X = [-8, 0, 8];
export const R = 10;                 // backing-in radius
export const DZ = 13.9;              // z of a truck's centre when docked
export const ZL = DZ + R;            // near lane (trucks arrive)
export const ZF = ZL + 4.7;          // far lane (trucks leave)
export const ZC = (ZL + ZF) / 2;     // centre of the main street
export const RT = 8;                 // exit turn radius
export const WALL = 7;               // z of the warehouse front wall
export const XS = [-44, 50];         // x of the two cross streets
export const RW = 12.8;              // main street width
export const CW = 11;                // cross street width
export const BZ0 = ZC - RW / 2 - 0.6; // junction box (cars give way here)
export const BZ1 = ZC + RW / 2 + 0.6;
export const X_IN = -104;            // trucks spawn here
export const X_OUT = -112;           // and are removed here
export const BX = -62;               // x of the gate booth

export const SITES = [
  { code: 'WH-01', name: 'Millbrook Hub', city: 'Columbus, OH', fill: 71, stock: 1290 },
  { code: 'WH-02', name: 'Eastgate Cold Store', city: 'Newark, NJ', fill: 72, stock: 1604 },
  { code: 'WH-03', name: 'Harbor Point', city: 'Savannah, GA', fill: 71, stock: 866 },
];

export const BRANDS = [
  { name: 'Northline', col: '#6A42D6' },
  { name: 'Haulco', col: '#1FA38A' },
  { name: 'Stowline', col: '#2F5BE8' },
  { name: 'Cargoly', col: '#E5671E' },
  { name: 'Juniper', col: '#8A3FD0' },
];

export const PARTIES = ['Kettle & Finch', 'Harlow Market', 'Greenmark', 'Casa Orlano', 'Loom Street', 'Plainware', 'Voltary', 'Norrhem'];
export const DRIVERS = ['Sam Farouk', 'Maya Chen', 'Luis Ortega'];
