// Per-site visual configuration for the 3D yard. Dock/forklift counts stay fixed because the
// simulation (server/src/sim.ts) and DOCK_X (shared/constants.ts) assume exactly three of each
// across every site — everything else (accent colour, container count/branding, tree density,
// rack, background skyline) varies per site so each yard reads as a distinct layout.
export interface BgBlock { x: number; z: number; w: number; h: number; d: number }
export interface ContainerSpec { x: number; z: number; rotY?: number; label: string; color: number; colorDark: number }
export interface TreeSpec { x: number; z: number; s?: number }
export interface YardTheme {
  // The roof uses the Yardflow brand orange on every site — only the building
  // itself, its camera framing, and its contents vary per site.
  accent: number; accentDark: number;
  buildingW: number; hasWing: boolean;
  camMargin: number; // bounding-box multiplier for camera auto-fit: smaller = tighter/closer framing
  containers: ContainerSpec[];
  trees: TreeSpec[];
  showRack: boolean;
  rack?: { x: number; z: number }; // defaults to the yard right of the docks
  bg: BgBlock[];
}

const BRAND_ACCENT = 0xF07A1A, BRAND_ACCENT_DARK = 0xC25A0A;

export const YARD_THEMES: YardTheme[] = [
  { // WH-01 Millbrook Hub — largest building, with the secondary wing annex, dense tree cover, rack
    // visible, tight/close camera framing (matches the close-up reference screenshot)
    accent: BRAND_ACCENT, accentDark: BRAND_ACCENT_DARK,
    buildingW: 34, hasWing: true, camMargin: 2.2, // bounding box includes the left section, so a smaller margin
    containers: [
      { x: -30, z: 16.8, label: 'YARDFLOW', color: 0x1F8A72, colorDark: 0x176B58 },
    ],
    trees: [
      { x: -33, z: -15 }, { x: -22, z: -17 }, { x: -6, z: -18 }, { x: 14, z: -19 }, { x: 24, z: -3 },
      { x: 34, z: 6 }, { x: 28, z: -12 }, { x: -30, z: 44 }, { x: 34, z: 46 }, { x: -26, z: 50 },
    ],
    showRack: true, rack: { x: 2, z: -13 },
    bg: [
      { x: -150, z: -55, w: 26, h: 16, d: 18 }, { x: 165, z: -45, w: 22, h: 13, d: 16 },
    ],
  },
  { // WH-02 Eastgate Cold Store — smaller single-gable building, no wing annex, rack kept, a touch
    // more distant framing than WH-01
    accent: BRAND_ACCENT, accentDark: BRAND_ACCENT_DARK,
    buildingW: 28, hasWing: false, camMargin: 3.2,
    containers: [
      { x: -27, z: 12, label: 'YARDFLOW', color: 0x2F8FBE, colorDark: 0x24708F },
    ],
    trees: [
      { x: -33, z: -2 }, { x: -24, z: -8 }, { x: 24, z: -3 }, { x: 34, z: 6 },
      { x: -30, z: 44 }, { x: 34, z: 46 }, { x: -26, z: 50 }, { x: 24, z: 48 },
    ],
    showRack: true,
    bg: [
      { x: -155, z: -60, w: 32, h: 22, d: 20 }, { x: 160, z: -50, w: 28, h: 19, d: 18 },
      { x: -150, z: 95, w: 24, h: 15, d: 16 }, { x: 150, z: 95, w: 30, h: 21, d: 20 },
      { x: -40, z: -70, w: 20, h: 12, d: 14 },
    ],
  },
  { // WH-03 Harbor Point — smallest single-gable building, no wing annex, two stacked port containers,
    // open yard, most distant framing (matches the wide/zoomed-out reference screenshot)
    accent: BRAND_ACCENT, accentDark: BRAND_ACCENT_DARK,
    buildingW: 24, hasWing: false, camMargin: 4.0,
    containers: [
      { x: -27, z: 12, label: 'YARDFLOW', color: 0x6A42D6, colorDark: 0x4F2FA8 },
      { x: -27, z: 16.4, rotY: Math.PI, label: 'YARDFLOW', color: 0x1F8A72, colorDark: 0x176B58 },
    ],
    trees: [
      { x: -33, z: -2 }, { x: 24, z: -3 }, { x: 34, z: 6 }, { x: -30, z: 44 }, { x: 34, z: 46 }, { x: -20, z: -14 },
    ],
    showRack: false,
    bg: [
      { x: -150, z: -60, w: 20, h: 13, d: 16 }, { x: 165, z: -40, w: 34, h: 24, d: 20 },
      { x: -145, z: 95, w: 28, h: 17, d: 18 }, { x: 150, z: 100, w: 18, h: 11, d: 15 },
    ],
  },
];
