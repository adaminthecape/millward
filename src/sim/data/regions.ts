export interface RegionPalette {
  background: number;
  floorTop: number;
  floorAlt: number;
  floorLeft: number;
  floorRight: number;
  floorStroke: number;
  pathTop: number;
  pathAlt: number;
  pathGrout: number;
  wallTop: number;
  wallLeft: number;
  wallRight: number;
  wallStroke: number;
  wallCapAccent: number;
  pillarTop: number;
  pillarLeft: number;
  pillarRight: number;
  pillarStroke: number;
  blockerTop: number;
  blockerLeft: number;
  blockerRight: number;
  blockerStroke: number;
  hazardBase: number;
  hazardGlow: number;
  hazardStyle: 'abyss' | 'water' | 'lava';
  brazierGlow: number;
  mossColor: number;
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
      background: 0x0b0e14,
      floorTop: 0x2a2e38,
      floorAlt: 0x242832,
      floorLeft: 0x1b1f28,
      floorRight: 0x14171f,
      floorStroke: 0x353c4a,
      pathTop: 0x3a3e48,
      pathAlt: 0x333741,
      pathGrout: 0x1a1d24,
      wallTop: 0x4b515e,
      wallLeft: 0x333845,
      wallRight: 0x232732,
      wallStroke: 0x626a7d,
      wallCapAccent: 0x3d4f3f, // weathered moss/lichen on ruin tops
      pillarTop: 0x62697a,
      pillarLeft: 0x434959,
      pillarRight: 0x2e3340,
      pillarStroke: 0x80899e,
      blockerTop: 0x523c2c,
      blockerLeft: 0x3b2a1e,
      blockerRight: 0x2a1d14,
      blockerStroke: 0x8a6443,
      hazardBase: 0x090c12,
      hazardGlow: 0x1e293b,
      hazardStyle: 'abyss',
      brazierGlow: 0xf59e0b,
      mossColor: 0x3c5240,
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
      background: 0x071215,
      floorTop: 0x1d3035,
      floorAlt: 0x18282d,
      floorLeft: 0x132226,
      floorRight: 0x0d181b,
      floorStroke: 0x2a454d,
      pathTop: 0x284148,
      pathAlt: 0x233940,
      pathGrout: 0x111e22,
      wallTop: 0x355359,
      wallLeft: 0x22393e,
      wallRight: 0x16272b,
      wallStroke: 0x4b747d,
      wallCapAccent: 0x2c6b63, // bioluminescent damp moss
      pillarTop: 0x44686f,
      pillarLeft: 0x2d484d,
      pillarRight: 0x1e3236,
      pillarStroke: 0x618f98,
      blockerTop: 0x3d4d32,
      blockerLeft: 0x2b3823,
      blockerRight: 0x1e2618,
      blockerStroke: 0x6b8558,
      hazardBase: 0x0b252c,
      hazardGlow: 0x14b8a6,
      hazardStyle: 'water',
      brazierGlow: 0x2dd4bf,
      mossColor: 0x275d52,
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
      background: 0x12080a,
      floorTop: 0x2c2024,
      floorAlt: 0x251b1e,
      floorLeft: 0x1d1417,
      floorRight: 0x150e10,
      floorStroke: 0x453138,
      pathTop: 0x3d2c31,
      pathAlt: 0x35252a,
      pathGrout: 0x1a1013,
      wallTop: 0x52363c,
      wallLeft: 0x382328,
      wallRight: 0x25161a,
      wallStroke: 0x754e57,
      wallCapAccent: 0x7c2d12, // scorched ember crust
      pillarTop: 0x66434a,
      pillarLeft: 0x462c32,
      pillarRight: 0x2f1c20,
      pillarStroke: 0x915e68,
      blockerTop: 0x6b3a1e,
      blockerLeft: 0x4d2814,
      blockerRight: 0x361b0d,
      blockerStroke: 0xb45309,
      hazardBase: 0x3a1209,
      hazardGlow: 0xf97316,
      hazardStyle: 'lava',
      brazierGlow: 0xf97316,
      mossColor: 0x5c2b1e,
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
