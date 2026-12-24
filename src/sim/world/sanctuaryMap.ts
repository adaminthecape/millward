import { EMPTY_MAP_MOD_SUMMARY } from '../data/mapMods';
import type { MapProp, SanctuaryStation, TileKind, WorldMap } from '../types';

const SIZE = 38;

export interface SanctuaryMapOptions {
  returnPortalZoneName?: string | null;
  nextCampaignStage?: number;
}

/**
 * Handcrafted + organically randomized personal Hideout: The Ashen Sanctuary.
 * Surfaces every expedition mode as its own stylized peninsula alcove:
 * - NW Alcove: Campaign Trail (ruined archways, stone pillars, rubble)
 * - N/NE Alcove: Havenbrook Portal (mossy meadow terrace, welcoming braziers)
 * - SW Alcove: Sunken Descent (water-rimmed crypt peninsula, moss & cracks)
 * - SE Alcove: Waystone Map Device (arcane flagstones, flanking pillars)
 * - East Dais: Pinnacle Altar (obsidian-rimmed dais with ember hazard border)
 * - West Alcove: The Ashen Forge & Global Stash (warm workshop terrace)
 * - South Approach: Dynamic Return Portal (when recalled from the Overworld)
 */
export function createSanctuaryMap(
  optionsOrReturnName?: string | null | SanctuaryMapOptions,
): WorldMap {
  const opts: SanctuaryMapOptions =
    typeof optionsOrReturnName === 'object' && optionsOrReturnName !== null
      ? optionsOrReturnName
      : { returnPortalZoneName: optionsOrReturnName };
  const returnPortalZoneName = opts.returnPortalZoneName ?? null;
  const nextCampaignStage = Math.max(1, Math.min(6, opts.nextCampaignStage ?? 1));

  // Per-visit organic seed for subtle island shape & prop variation
  const seed = Math.random() * 1000;
  const rng = (i: number) => {
    const x = Math.sin(seed + i * 12.9898) * 43758.5453;
    return x - Math.floor(x);
  };

  const tiles: TileKind[][] = Array.from({ length: SIZE }, () =>
    Array.from({ length: SIZE }, (): TileKind => 'void'),
  );
  const noise: number[][] = Array.from({ length: SIZE }, (_, y) =>
    Array.from({ length: SIZE }, (_, x) => {
      const v = Math.sin(x * 0.45 + seed * 0.1) * Math.cos(y * 0.42 + 0.7);
      return 0.5 + v * 0.25;
    }),
  );

  // Helper to carve organic blobs (peninsula alcoves + connecting causeways)
  const carveBlob = (
    bx: number,
    by: number,
    rx: number,
    ry: number,
    tile: TileKind = 'floor',
    wobbleAmp = 0.7,
    wobbleFreq = 5,
  ) => {
    for (let y = 2; y < SIZE - 2; y++) {
      for (let x = 2; x < SIZE - 2; x++) {
        const dx = (x + 0.5 - bx) / rx;
        const dy = (y + 0.5 - by) / ry;
        const ang = Math.atan2(dy, dx);
        const wobble =
          (Math.sin(ang * wobbleFreq + seed * 0.3) * 0.5 +
            Math.cos(ang * (wobbleFreq - 2) - seed * 0.2) * 0.5) *
          (wobbleAmp / Math.max(rx, ry));
        if (Math.hypot(dx, dy) + wobble <= 1.0) {
          if (tile === 'floor' || tiles[y][x] === 'floor') {
            tiles[y][x] = tile;
          }
        }
      }
    }
  };

  const carveBridge = (ax: number, ay: number, bx: number, by: number, floorR = 2.1, pathR = 1.15) => {
    const steps = 28;
    const midOffX = (rng(ax + ay) - 0.5) * 1.4;
    const midOffY = (rng(bx + by) - 0.5) * 1.4;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const curve = Math.sin(t * Math.PI);
      const px = ax + (bx - ax) * t + midOffX * curve;
      const py = ay + (by - ay) * t + midOffY * curve;
      carveBlob(px, py, floorR, floorR, 'floor', 0.25, 3);
      carveBlob(px, py, pathR, pathR, 'path', 0.15, 3);
    }
  };

  // Jitter alcove centers slightly each visit for an organic, non-circular silhouette
  const jitter = (idx: number, mag = 0.8) => (rng(idx) - 0.5) * 2 * mag;

  const plaza = { x: 18.5, y: 18.5 };
  const campaignPos = { x: 11.5 + jitter(1), y: 10.5 + jitter(2) };
  const overworldPos = { x: 24.5 + jitter(3), y: 10.0 + jitter(4) };
  const descentPos = { x: 11.0 + jitter(5), y: 26.0 + jitter(6) };
  const waystonePos = { x: 25.5 + jitter(7), y: 26.0 + jitter(8) };
  const altarPos = { x: 28.5 + jitter(9, 0.5), y: 18.5 + jitter(10, 0.6) };
  const forgePos = { x: 9.5 + jitter(11, 0.5), y: 17.5 + jitter(12, 0.5) };
  const stashPos = { x: 12.0 + jitter(13, 0.5), y: 21.0 + jitter(14, 0.5) };
  const returnPos = { x: 18.5, y: 28.5 };

  // 1. Carve Central Hearth Plaza + Organic Peninsula Alcoves
  carveBlob(plaza.x, plaza.y, 6.2, 5.6, 'floor', 1.1, 6);
  carveBlob(plaza.x, plaza.y, 3.2, 3.0, 'path', 0.5, 4);

  carveBlob(campaignPos.x, campaignPos.y, 4.4, 4.0, 'floor', 0.8, 5);
  carveBlob(overworldPos.x, overworldPos.y, 4.5, 4.0, 'floor', 0.8, 5);
  carveBlob(descentPos.x, descentPos.y, 4.4, 4.2, 'floor', 0.9, 6);
  carveBlob(waystonePos.x, waystonePos.y, 4.4, 4.0, 'floor', 0.8, 5);
  carveBlob(altarPos.x, altarPos.y, 4.2, 4.0, 'floor', 0.7, 5);
  carveBlob(forgePos.x, forgePos.y, 4.2, 4.5, 'floor', 0.8, 5);
  carveBlob(stashPos.x, stashPos.y, 3.6, 3.6, 'floor', 0.6, 4);

  if (returnPortalZoneName) {
    carveBlob(returnPos.x, returnPos.y, 3.8, 3.6, 'floor', 0.6, 4);
  }

  // 2. Carve Winding Flagstone Causeways connecting Plaza -> Alcoves
  carveBridge(plaza.x, plaza.y, campaignPos.x, campaignPos.y);
  carveBridge(plaza.x, plaza.y, overworldPos.x, overworldPos.y);
  carveBridge(plaza.x, plaza.y, descentPos.x, descentPos.y);
  carveBridge(plaza.x, plaza.y, waystonePos.x, waystonePos.y);
  carveBridge(plaza.x, plaza.y, altarPos.x, altarPos.y);
  carveBridge(plaza.x, plaza.y, forgePos.x, forgePos.y);
  carveBridge(forgePos.x, forgePos.y, stashPos.x, stashPos.y, 2.0, 1.0);
  if (returnPortalZoneName) {
    carveBridge(plaza.x, plaza.y, returnPos.x, returnPos.y);
  }

  // Clear crisp circular landings around each station
  for (const p of [campaignPos, overworldPos, descentPos, waystonePos, altarPos, forgePos, stashPos]) {
    carveBlob(p.x, p.y, 2.1, 2.1, 'path', 0.2, 4);
  }
  if (returnPortalZoneName) {
    carveBlob(returnPos.x, returnPos.y, 2.0, 2.0, 'path', 0.2, 4);
  }

  // 3. Rim the entire organic island with cliff walls + atmospheric outer mist/hazard
  const snapshotFloor = tiles.map((row) => [...row]);
  const hasNeighbor = (x: number, y: number, kind: TileKind, radius: number) => {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const ny = y + dy;
        const nx = x + dx;
        if (ny >= 0 && ny < SIZE && nx >= 0 && nx < SIZE && snapshotFloor[ny][nx] === kind) {
          return true;
        }
      }
    }
    return false;
  };

  for (let y = 1; y < SIZE - 1; y++) {
    for (let x = 1; x < SIZE - 1; x++) {
      if (tiles[y][x] !== 'void') continue;
      if (hasNeighbor(x, y, 'floor', 1) || hasNeighbor(x, y, 'path', 1)) {
        tiles[y][x] = 'wall';
      } else if (hasNeighbor(x, y, 'floor', 2) || hasNeighbor(x, y, 'path', 2)) {
        tiles[y][x] = 'hazard';
      }
    }
  }

  // 4. Stylized alcove border accents (e.g. Pinnacle Altar obsidian/ember rim, Descent crypt-water rim)
  for (let y = 2; y < SIZE - 2; y++) {
    for (let x = 2; x < SIZE - 2; x++) {
      if (tiles[y][x] !== 'wall') continue;
      const dAltar = Math.hypot(x + 0.5 - altarPos.x, y + 0.5 - altarPos.y);
      if (dAltar <= 5.2 && rng(x * 31 + y) > 0.45) {
        tiles[y][x] = 'hazard';
      }
    }
  }

  // Architectural framing pillars around alcoves (kept clear of station centers)
  const candidatePillars: Array<[number, number]> = [
    [Math.round(campaignPos.x - 2.6), Math.round(campaignPos.y + 1.8)],
    [Math.round(campaignPos.x + 2.4), Math.round(campaignPos.y - 2.2)],
    [Math.round(waystonePos.x - 2.4), Math.round(waystonePos.y + 2.0)],
    [Math.round(waystonePos.x + 2.2), Math.round(waystonePos.y - 2.0)],
    [Math.round(altarPos.x - 1.8), Math.round(altarPos.y - 2.4)],
    [Math.round(altarPos.x - 1.8), Math.round(altarPos.y + 2.4)],
  ];
  for (const [px, py] of candidatePillars) {
    if (tiles[py]?.[px] === 'floor') {
      tiles[py][px] = 'pillar';
    }
  }

  const startTile = { x: Math.round(plaza.x), y: Math.round(plaza.y) };
  tiles[startTile.y][startTile.x] = 'start';

  const stations: SanctuaryStation[] = [
    {
      id: 'campaign_portal',
      name: 'Campaign Trail',
      subtitle: 'Story Regions & Bosses',
      badge: nextCampaignStage <= 6 ? `STAGE ${nextCampaignStage} · STORY` : 'CAMPAIGN COMPLETE',
      tier: 'starter',
      pos: campaignPos,
      color: 0x8b5cf6,
    },
    {
      id: 'overworld_portal',
      name: 'Havenbrook Portal',
      subtitle: 'Open Frontier, Towns & Quests',
      badge: 'OVERWORLD · QUESTS',
      tier: 'starter',
      pos: overworldPos,
      color: 0x34d399,
    },
    {
      id: 'descent_portal',
      name: 'Sunken Descent',
      subtitle: 'Endless Scaling Dungeon Delve',
      badge: 'ENDLESS DELVE',
      tier: 'starter',
      pos: descentPos,
      color: 0x14b8a6,
    },
    {
      id: 'waystone_portal',
      name: 'Waystone Device',
      subtitle: 'Craft & Run Endgame Maps',
      badge: 'CRAFTED MAPS',
      tier: 'starter',
      pos: waystonePos,
      color: 0x6366f1,
    },
    {
      id: 'altar',
      name: 'Pinnacle Altar',
      subtitle: 'Boss Fragments & The Sovereign',
      badge: 'PINNACLE BOSS',
      tier: 'endgame',
      pos: altarPos,
      color: 0xef4444,
    },
    {
      id: 'forge',
      name: 'The Ashen Forge',
      subtitle: 'Enhance & Salvage Gear',
      badge: 'CRAFT & SALVAGE',
      tier: 'utility',
      pos: forgePos,
      color: 0xf59e0b,
    },
    {
      id: 'stash',
      name: 'Global Stash',
      subtitle: 'Shared Equipment Vault',
      badge: 'SHARED VAULT',
      tier: 'utility',
      pos: stashPos,
      color: 0xeab308,
    },
  ];

  if (returnPortalZoneName) {
    stations.push({
      id: 'return_portal',
      name: 'Return Portal',
      subtitle: `Back to ${returnPortalZoneName}`,
      badge: 'RETURN TO FRONTIER',
      tier: 'starter',
      pos: returnPos,
      color: 0x38bdf8,
    });
  }

  // Stylized alcove atmosphere props
  const props: MapProp[] = [
    // Central hearth braziers
    { x: plaza.x - 2.3, y: plaza.y - 2.0, kind: 'brazier', variant: 0 },
    { x: plaza.x + 2.3, y: plaza.y - 2.0, kind: 'brazier', variant: 1 },
    { x: plaza.x - 2.3, y: plaza.y + 2.0, kind: 'brazier', variant: 2 },
    { x: plaza.x + 2.3, y: plaza.y + 2.0, kind: 'brazier', variant: 0 },
    // Campaign alcove: ancient rubble & warm torches
    { x: campaignPos.x - 2.1, y: campaignPos.y - 1.4, kind: 'brazier', variant: 1 },
    { x: campaignPos.x + 2.0, y: campaignPos.y + 1.4, kind: 'rubble', variant: 0 },
    { x: campaignPos.x - 1.4, y: campaignPos.y + 2.2, kind: 'cracks', variant: 1 },
    // Havenbrook alcove: lush moss & welcoming braziers
    { x: overworldPos.x + 2.1, y: overworldPos.y - 1.3, kind: 'brazier', variant: 2 },
    { x: overworldPos.x - 1.8, y: overworldPos.y - 1.8, kind: 'moss', variant: 0 },
    { x: overworldPos.x + 1.9, y: overworldPos.y + 1.6, kind: 'moss', variant: 1 },
    { x: overworldPos.x - 2.0, y: overworldPos.y + 1.4, kind: 'moss', variant: 2 },
    // Sunken Descent alcove: mossy crypt stones & cracks
    { x: descentPos.x - 2.1, y: descentPos.y + 1.2, kind: 'brazier', variant: 0 },
    { x: descentPos.x + 1.9, y: descentPos.y + 1.7, kind: 'moss', variant: 1 },
    { x: descentPos.x - 1.5, y: descentPos.y - 2.0, kind: 'cracks', variant: 0 },
    // Waystone alcove: arcane cracks & brazier
    { x: waystonePos.x + 2.1, y: waystonePos.y + 1.2, kind: 'brazier', variant: 1 },
    { x: waystonePos.x - 1.8, y: waystonePos.y - 1.6, kind: 'cracks', variant: 1 },
    { x: waystonePos.x + 1.4, y: waystonePos.y - 2.1, kind: 'rubble', variant: 2 },
    // Pinnacle Altar: twin crimson-lit braziers & shattered stone
    { x: altarPos.x + 1.8, y: altarPos.y - 1.8, kind: 'brazier', variant: 2 },
    { x: altarPos.x + 1.8, y: altarPos.y + 1.8, kind: 'brazier', variant: 0 },
    { x: altarPos.x - 2.0, y: altarPos.y + 1.5, kind: 'cracks', variant: 0 },
    // Forge & Stash workshop
    { x: forgePos.x - 2.0, y: forgePos.y - 1.4, kind: 'brazier', variant: 0 },
    { x: forgePos.x - 2.0, y: forgePos.y + 1.6, kind: 'rubble', variant: 1 },
  ];

  return {
    id: `sanctuary-${returnPortalZoneName ? 'ret' : 'base'}-${Math.floor(Math.random() * 1e6)}`,
    name: 'The Ashen Sanctuary',
    mode: 'sanctuary',
    regionId: 'ashen-ruins',
    regionName: 'Personal Hideout · Safe Haven',
    regionIndex: 0,
    mapInRegion: 1,
    isBossMap: false,
    mapIndex: 1,
    width: SIZE,
    height: SIZE,
    tiles,
    noise,
    props,
    stations,
    mapMods: [],
    modSummary: { ...EMPTY_MAP_MOD_SUMMARY },
    startTile,
    exitTile: { x: Math.round(campaignPos.x), y: Math.round(campaignPos.y) },
    sectors: [],
  };
}
