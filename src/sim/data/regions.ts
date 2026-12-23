export interface RegionPalette {
  background: number;
  floorTop: number;
  floorAlt: number;
  floorLeft: number;
  floorRight: number;
  floorStroke: number;
  wallTop: number;
  wallLeft: number;
  wallRight: number;
  wallStroke: number;
  pillarTop: number;
  pillarLeft: number;
  pillarRight: number;
  pillarStroke: number;
  blockerTop: number;
  blockerLeft: number;
  blockerRight: number;
  blockerStroke: number;
  portalGlow: number;
}

export interface RegionDefinition {
  id: string;
  name: string;
  roman: string;
  mapNames: [string, string];
  bossName: string;
  bossTitle: string;
  palette: RegionPalette;
}

export const REGIONS: RegionDefinition[] = [
  {
    id: 'ashen-ruins',
    name: 'Ashen Ruins',
    roman: 'I',
    mapNames: ['Ashen Courtyard', 'Shattered Sanctum'],
    bossName: 'Varkul, the Ashen Warden',
    bossTitle: 'Region I Boss',
    palette: {
      background: 0x0d1017,
      floorTop: 0x262b36,
      floorAlt: 0x2a303d,
      floorLeft: 0x1b1f28,
      floorRight: 0x151821,
      floorStroke: 0x323949,
      wallTop: 0x454d5e,
      wallLeft: 0x313847,
      wallRight: 0x232834,
      wallStroke: 0x586278,
      pillarTop: 0x5a6275,
      pillarLeft: 0x3e4556,
      pillarRight: 0x2b303e,
      pillarStroke: 0x768199,
      blockerTop: 0x523c2c,
      blockerLeft: 0x3b2a1e,
      blockerRight: 0x2a1d14,
      blockerStroke: 0x8a6443,
      portalGlow: 0x8b5cf6,
    },
  },
  {
    id: 'sunken-crypt',
    name: 'Sunken Crypt',
    roman: 'II',
    mapNames: ['Drowned Cloister', 'Ossuary Vault'],
    bossName: 'Morvath, Tidebound Lich',
    bossTitle: 'Region II Boss',
    palette: {
      background: 0x081316,
      floorTop: 0x1c2e33,
      floorAlt: 0x20353b,
      floorLeft: 0x132226,
      floorRight: 0x0e191c,
      floorStroke: 0x2c474f,
      wallTop: 0x324f54,
      wallLeft: 0x22383c,
      wallRight: 0x18282b,
      wallStroke: 0x456b73,
      pillarTop: 0x41646a,
      pillarLeft: 0x2d474c,
      pillarRight: 0x1f3336,
      pillarStroke: 0x5c8991,
      blockerTop: 0x3d4d32,
      blockerLeft: 0x2b3823,
      blockerRight: 0x1e2618,
      blockerStroke: 0x6b8558,
      portalGlow: 0x2dd4bf,
    },
  },
  {
    id: 'obsidian-citadel',
    name: 'Obsidian Citadel',
    roman: 'III',
    mapNames: ['Cinder Causeway', 'Throne of Cinders'],
    bossName: 'Ignis Rex, the Cinder Lord',
    bossTitle: 'Region III Boss',
    palette: {
      background: 0x130a0c,
      floorTop: 0x2b2024,
      floorAlt: 0x32252a,
      floorLeft: 0x1e1518,
      floorRight: 0x160f12,
      floorStroke: 0x47333a,
      wallTop: 0x4f353b,
      wallLeft: 0x382328,
      wallRight: 0x27181c,
      wallStroke: 0x6e4a52,
      pillarTop: 0x634148,
      pillarLeft: 0x452b31,
      pillarRight: 0x301d21,
      pillarStroke: 0x8c5b65,
      blockerTop: 0x6b3a1e,
      blockerLeft: 0x4d2814,
      blockerRight: 0x361b0d,
      blockerStroke: 0xb45309,
      portalGlow: 0xf97316,
    },
  },
];

export function getRegionForMapIndex(mapIndex: number): {
  region: RegionDefinition;
  regionIndex: number;
  mapInRegion: number;
  isBossMap: boolean;
} {
  const zeroBased = Math.max(0, mapIndex - 1);
  const regionIndex = Math.floor(zeroBased / 2) % REGIONS.length;
  const mapInRegion = (zeroBased % 2) + 1;
  return {
    region: REGIONS[regionIndex],
    regionIndex,
    mapInRegion,
    isBossMap: mapInRegion === 2,
  };
}
