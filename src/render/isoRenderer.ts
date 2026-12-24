import { Application, Container, Graphics, Sprite, Text } from 'pixi.js';
import {
  ASSET_MANIFEST,
  getLoadedTexture,
  loadManifestSprites,
} from '../assets/manifest';
import { CLASS_BY_ID } from '../sim/data/classes';
import { OVERWORLD_BIOMES } from '../sim/data/biomes';
import { getRegionForMapIndex, type RegionPalette } from '../sim/data/regions';
import { DEFAULT_APP_SETTINGS, type AppSettings, type ResolutionScaleSetting } from '../storage/appSettings';
import type { GameEngine } from '../sim/gameEngine';
import { CURRENCY_BY_ID } from '../sim/items/itemData';
import { BOSS_FRAGMENTS } from '../sim/items/waystones';
import type {
  BuildingDef,
  ChestState,
  ClassId,
  EnemyState,
  EquipmentItem,
  EquipSlot,
  GroundLoot,
  ObeliskState,
  OverworldBiomeId,
  OverworldZoneId,
  ResourceNodeState,
  SanctuaryStation,
  ShrineState,
  TileKind,
  Vec2,
  WildlifeEntity,
  WorldMap,
} from '../sim/types';
import {
  ELEVATION_STEP_PX,
  getTileElevation,
  HALF_TILE_H,
  HALF_TILE_W,
  isoDepth,
  isoToTile,
  tileToIso,
} from '../sim/world/iso';
import { isTileWalkable } from '../sim/world/pathfinding';
import {
  createEntityAnimState,
  triggerOneShotAnim,
  updateEntityAnim,
  type EntityAnimState,
} from './entityAnimations';
import {
  getEnemySpriteTexture,
  getPlayerSpriteTexture,
  getSoftGlowTexture,
} from './entityTextures';
import { getAutotiledWallTextures, getRegionTextureAtlas, type EdgeDir } from './terrainTextures';

function tileKindToAssetId(kind: TileKind): string {
  switch (kind) {
    case 'wall':
      return 'ashen.wall';
    case 'blocker':
      return 'ashen.blocker';
    case 'pillar':
      return 'ashen.pillar';
    case 'path':
      return 'ashen.path';
    case 'hazard':
      return 'ashen.hazard';
    case 'start':
      return 'ashen.start';
    case 'portal':
      return 'ashen.portal';
    default:
      return 'ashen.floor';
  }
}

interface EnemyVisualNode {
  container: Container;
  rig: Container;
  bodySprite: Sprite;
  auraSprite: Sprite | null;
  hpBar: Graphics;
  anim: EntityAnimState;
  lastHpSig?: string;
}

interface AmbientMote {
  x: number; // normalized 0..1 screen coords
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  speed: number;
}

const CHUNK_SIZE = 16;

interface MapChunk {
  cx: number;
  cy: number;
  minIsoX: number;
  maxIsoX: number;
  minIsoY: number;
  maxIsoY: number;
  floorContainer: Container;
  staticEntities: Array<Sprite | Graphics>;
  attached: boolean;
}

/**
 * PixiJS v8 2:1 Isometric Renderer:
 * - Renders floor tiles, ground telegraphs/AoEs, depth-sorted walls/pillars/enemies/player,
 *   projectiles, particles, and floating damage numbers.
 * - Safe under React StrictMode async init/destroy.
 */
export class IsoRenderer {
  private app: Application;
  private worldContainer: Container;
  private floorLayer: Container;
  private overlayLayer: Container;
  private entityLayer: Container;
  private roofLayer: Container;
  private vfxLayer: Container;
  private textLayer: Container;

  private pathGraphics: Graphics;
  private portalGlow: Graphics;
  private ambientLightLayer: Container;
  private telegraphGraphics: Graphics;
  private vfxGraphics: Graphics;
  private ambientMotesContainer: Container;
  private ambientMoteSprites: Sprite[] = [];
  private ambientMotes: AmbientMote[] = [];
  private playerLightSprite: Sprite | null = null;
  private activeAtmosphere: 'meadow' | 'marsh' | 'ruins' | 'volcanic' | 'ashen' = 'ashen';

  private braziers: Array<{ x: number; y: number; phase: number; lightSprite: Sprite }> = [];
  private mapChunks: MapChunk[] = [];
  private roofNodes: Array<{ building: BuildingDef; container: Container }> = [];
  private stationVisuals: Array<{ station: SanctuaryStation; iso: Vec2 }> = [];
  private overworldBeacons: Array<{ iso: Vec2; color: number; radius: number }> = [];
  private stationLabels: Container[] = [];

  private playerContainer: Container;
  private playerRig: Container;
  private playerAnim: EntityAnimState = createEntityAnimState(0, false);
  private playerGearSignature: string | null = null;
  private enemyNodes = new Map<number, EnemyVisualNode>();
  private dyingEnemies: EnemyVisualNode[] = [];
  private chestNodes = new Map<number, { g: Graphics; sig: string }>();
  private chestLabels = new Map<number, { container: Container; bg: Graphics; label: Text; sig: string }>();
  private shrineNodes = new Map<number, { g: Graphics; sig: string }>();
  private obeliskNodes = new Map<number, { g: Graphics; sig: string }>();
  private resourceGraphicsNodes = new Map<number, { g: Graphics; sig: string }>();
  private waypointNodes: Array<{ zoneId: OverworldZoneId; g: Graphics; discovered: boolean | null }> = [];
  private npcNodes = new Map<string, { body: Graphics; label: Container; beaconIdx: number }>();
  private wildlifeNodes = new Map<number, { g: Graphics; kind: string }>();
  private barkNodes = new Map<string, { container: Container; bg: Graphics; label: Text }>();
  private lootNodes = new Map<number, { container: Container; bg: Graphics; label: Text; sig: string }>();
  private textNodes = new Map<number, Text>();
  private textPool: Text[] = [];

  private cameraIso: Vec2 = { x: 0, y: 0 };
  private zoom = 1;
  private targetZoom = 1;
  private builtMapId: string | null = null;
  private currentMap: WorldMap | null = null;
  private activePalette: RegionPalette = getRegionForMapIndex(1).region.palette;
  private elapsed = 0;
  private initialized = false;
  private destroyed = false;
  private hostElement: HTMLElement | null = null;
  private graphicsSettings: AppSettings = { ...DEFAULT_APP_SETTINGS };
  private appliedResolutionScale: ResolutionScaleSetting = DEFAULT_APP_SETTINGS.resolutionScale;

  constructor() {
    this.app = new Application();
    this.worldContainer = new Container();
    this.floorLayer = new Container();
    this.overlayLayer = new Container();
    this.entityLayer = new Container();
    this.entityLayer.sortableChildren = true;
    this.roofLayer = new Container();
    this.vfxLayer = new Container();
    this.textLayer = new Container();

    this.pathGraphics = new Graphics();
    this.portalGlow = new Graphics();
    this.ambientLightLayer = new Container();
    this.telegraphGraphics = new Graphics();
    this.vfxGraphics = new Graphics();
    this.ambientMotesContainer = new Container();
    this.playerContainer = new Container();
    this.playerRig = new Container();

    for (let i = 0; i < 52; i++) {
      this.ambientMotes.push({
        x: Math.random(),
        y: Math.random(),
        vx: (Math.random() - 0.5) * 0.018,
        vy: -(0.008 + Math.random() * 0.022),
        size: 1.2 + Math.random() * 2.2,
        phase: Math.random() * Math.PI * 2,
        speed: 1.2 + Math.random() * 2.2,
      });
    }
  }

  private getTargetResolution(scale: ResolutionScaleSetting): number {
    if (scale === '0.75x') return 0.75;
    if (scale === '1x') return 1;
    return Math.min(window.devicePixelRatio || 1, 2);
  }

  applySettings(settings: AppSettings): void {
    const terrainChanged = this.graphicsSettings.terrainDetail !== settings.terrainDetail;
    this.graphicsSettings = settings;
    if (terrainChanged) {
      this.builtMapId = null;
    }
    this.ambientLightLayer.visible = settings.ambientLighting;
    this.ambientMotesContainer.visible = settings.ambientParticles;
    if (this.initialized && !this.destroyed && settings.resolutionScale !== this.appliedResolutionScale) {
      this.appliedResolutionScale = settings.resolutionScale;
      const nextRes = this.getTargetResolution(settings.resolutionScale);
      if (this.app.renderer.resolution !== nextRes) {
        this.app.renderer.resolution = nextRes;
        this.app.resize();
      }
    }
  }

  async init(host: HTMLElement): Promise<HTMLCanvasElement | null> {
    this.hostElement = host;
    this.appliedResolutionScale = this.graphicsSettings.resolutionScale;
    const isCoarse =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;
    await this.app.init({
      resizeTo: host,
      background: 0x0d1017,
      antialias: !isCoarse,
      resolution: this.getTargetResolution(this.graphicsSettings.resolutionScale),
      autoDensity: true,
    });

    if (this.destroyed) {
      this.app.destroy(true, { children: true });
      return null;
    }

    this.initialized = true;

    await loadManifestSprites();

    if (this.destroyed) {
      this.app.destroy(true, { children: true });
      return null;
    }

    host.appendChild(this.app.canvas);

    this.worldContainer.addChild(this.floorLayer);
    this.worldContainer.addChild(this.overlayLayer);
    this.worldContainer.addChild(this.entityLayer);
    this.worldContainer.addChild(this.roofLayer);
    this.worldContainer.addChild(this.vfxLayer);
    this.worldContainer.addChild(this.textLayer);

    this.overlayLayer.addChild(this.ambientLightLayer);
    this.overlayLayer.addChild(this.pathGraphics);
    this.overlayLayer.addChild(this.portalGlow);
    this.overlayLayer.addChild(this.telegraphGraphics);
    this.entityLayer.addChild(this.playerContainer);
    this.vfxLayer.addChild(this.vfxGraphics);

    this.app.stage.addChild(this.worldContainer);
    this.ambientMotesContainer.visible = this.graphicsSettings.ambientParticles;
    this.app.stage.addChild(this.ambientMotesContainer);

    return this.app.canvas;
  }

  attachToHost(nextHost: HTMLElement): void {
    if (!this.initialized || this.destroyed) return;
    nextHost.appendChild(this.app.canvas);
    this.app.resizeTo = nextHost;
    this.app.resize();
  }

  restoreMainHost(): void {
    if (this.hostElement) {
      this.attachToHost(this.hostElement);
    }
  }

  forceRebuildMap(): void {
    this.builtMapId = null;
  }

  renderFrameNow(): void {
    if (this.initialized && !this.destroyed) {
      this.app.render();
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.initialized) {
      this.app.destroy(true, { children: true });
    }
  }

  setTargetZoom(zoom: number): void {
    this.targetZoom = Math.max(0.6, Math.min(1.8, zoom));
  }

  private projectPos(x: number, y: number): Vec2 {
    const z =
      this.graphicsSettings.terrainDetail === 'full' && this.currentMap
        ? getTileElevation(this.currentMap, x, y)
        : 0;
    return tileToIso(x, y, z);
  }

  screenToTile(clientX: number, clientY: number): Vec2 | null {
    const rect = this.app.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;

    const worldIsoX = (localX - this.worldContainer.x) / this.zoom;
    const worldIsoY = (localY - this.worldContainer.y) / this.zoom;
    if (this.graphicsSettings.terrainDetail === 'full' && this.currentMap) {
      for (let z = 3; z >= 1; z--) {
        const cand = isoToTile(worldIsoX, worldIsoY, z);
        if (
          cand.x >= 0 &&
          cand.x < this.currentMap.width &&
          cand.y >= 0 &&
          cand.y < this.currentMap.height &&
          getTileElevation(this.currentMap, cand.x, cand.y) === z
        ) {
          return cand;
        }
      }
    }
    return isoToTile(worldIsoX, worldIsoY, 0);
  }

  private buildMapVisuals(map: WorldMap): void {
    this.currentMap = map;
    const region = map.biomeId
      ? OVERWORLD_BIOMES[map.biomeId]
      : getRegionForMapIndex(map.mapIndex).region;
    this.activePalette = region.palette;
    this.app.renderer.background.color = this.activePalette.background;
    if (map.biomeId === 'meadow') {
      this.activeAtmosphere = 'meadow';
    } else if (map.biomeId === 'marsh') {
      this.activeAtmosphere = 'marsh';
    } else if (map.biomeId === 'highlands' || map.regionIndex === 2) {
      this.activeAtmosphere = 'volcanic';
    } else if (map.biomeId === 'ruins' || map.regionIndex === 1) {
      this.activeAtmosphere = 'ruins';
    } else {
      this.activeAtmosphere = 'ashen';
    }
    const atlas = getRegionTextureAtlas(region);
    const biomeAtlases: Record<OverworldBiomeId, ReturnType<typeof getRegionTextureAtlas>> | null =
      map.tileBiomes
        ? {
            meadow: getRegionTextureAtlas(OVERWORLD_BIOMES.meadow),
            marsh: getRegionTextureAtlas(OVERWORLD_BIOMES.marsh),
            ruins: getRegionTextureAtlas(OVERWORLD_BIOMES.ruins),
            highlands: getRegionTextureAtlas(OVERWORLD_BIOMES.highlands),
          }
        : null;
    const atlasFor = (x: number, y: number) =>
      biomeAtlases && map.tileBiomes?.[y]?.[x] ? biomeAtlases[map.tileBiomes[y][x]] : atlas;
    const regionFor = (x: number, y: number) =>
      map.tileBiomes?.[y]?.[x] ? OVERWORLD_BIOMES[map.tileBiomes[y][x]] : region;
    const isArchitecturalWall = (x: number, y: number): boolean =>
      map.mode !== 'overworld' ||
      map.tileBiomes?.[y]?.[x] === 'ruins' ||
      map.biomeId === 'ruins';

    // Clean up previous map chunks (including detached static entities)
    for (const chunk of this.mapChunks) {
      for (const ent of chunk.staticEntities) {
        if (ent.parent) ent.parent.removeChild(ent);
        ent.destroy();
      }
      chunk.floorContainer.destroy({ children: true });
    }
    this.mapChunks = [];
    for (const rn of this.roofNodes) {
      this.roofLayer.removeChild(rn.container);
      rn.container.destroy({ children: true });
    }
    this.roofNodes = [];
    this.floorLayer.removeChildren();
    for (const child of [...this.entityLayer.children]) {
      if (child !== this.playerContainer) {
        this.entityLayer.removeChild(child);
        child.destroy({ children: true });
      }
    }
    this.enemyNodes.clear();
    this.dyingEnemies = [];
    this.chestNodes.clear();
    for (const [, cl] of this.chestLabels) {
      this.textLayer.removeChild(cl.container);
      cl.container.destroy({ children: true });
    }
    this.chestLabels.clear();
    this.shrineNodes.clear();
    this.obeliskNodes.clear();
    this.resourceGraphicsNodes.clear();
    this.waypointNodes = [];
    this.npcNodes.clear();
    this.wildlifeNodes.clear();
    for (const [, bn] of this.barkNodes) {
      this.textLayer.removeChild(bn.container);
      bn.container.destroy({ children: true });
    }
    this.barkNodes.clear();
    this.ambientLightLayer.removeChildren();
    this.braziers = [];
    this.stationVisuals = [];
    this.overworldBeacons = [];
    for (const lbl of this.stationLabels) {
      this.textLayer.removeChild(lbl);
      lbl.destroy({ children: true });
    }
    this.stationLabels = [];
    for (const [, node] of this.lootNodes) {
      this.textLayer.removeChild(node.container);
      node.container.destroy({ children: true });
    }
    this.lootNodes.clear();

    const chunkMap = new Map<string, MapChunk>();
    const getChunk = (tx: number, ty: number): MapChunk => {
      const cx = Math.floor(tx / CHUNK_SIZE);
      const cy = Math.floor(ty / CHUNK_SIZE);
      const key = `${cx},${cy}`;
      let chunk = chunkMap.get(key);
      if (!chunk) {
        const x0 = cx * CHUNK_SIZE;
        const y0 = cy * CHUNK_SIZE;
        const x1 = x0 + CHUNK_SIZE;
        const y1 = y0 + CHUNK_SIZE;
        const cTop = tileToIso(x0, y0);
        const cRight = tileToIso(x1, y0);
        const cBottom = tileToIso(x1, y1);
        const cLeft = tileToIso(x0, y1);
        const floorContainer = new Container();
        floorContainer.visible = false;
        this.floorLayer.addChild(floorContainer);
        chunk = {
          cx,
          cy,
          minIsoX: Math.min(cTop.x, cRight.x, cBottom.x, cLeft.x) - 120,
          maxIsoX: Math.max(cTop.x, cRight.x, cBottom.x, cLeft.x) + 120,
          minIsoY: Math.min(cTop.y, cRight.y, cBottom.y, cLeft.y) - 140,
          maxIsoY: Math.max(cTop.y, cRight.y, cBottom.y, cLeft.y) + 100,
          floorContainer,
          staticEntities: [],
          attached: false,
        };
        chunkMap.set(key, chunk);
        this.mapChunks.push(chunk);
      }
      return chunk;
    };

    const tileHash = (x: number, y: number) => ((x * 73856093) ^ (y * 19349663)) >>> 0;

    // Pass 1: Recessed hazards (lava/water/abyss) so overhanging floor skirts draw on top
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        if (map.tiles[y][x] !== 'hazard') continue;
        const tileAtlas = atlasFor(x, y);
        const iso = tileToIso(x + 0.5, y + 0.5);
        const hTex = tileAtlas.hazardVariants[tileHash(x, y) % tileAtlas.hazardVariants.length];
        const sprite = new Sprite(hTex);
        sprite.anchor.set(0.5, 18 / 48);
        sprite.position.set(iso.x, iso.y);
        getChunk(x, y).floorContainer.addChild(sprite);
      }
    }

    const detail = this.graphicsSettings.terrainDetail;
    const isFull3d = detail === 'full';
    const isRounded = detail === 'rounded' || isFull3d;
    const cardinalDirs: Array<{ dir: EdgeDir; dx: number; dy: number }> = [
      { dir: 'n', dx: 0, dy: -1 },
      { dir: 'e', dx: 1, dy: 0 },
      { dir: 's', dx: 0, dy: 1 },
      { dir: 'w', dx: -1, dy: 0 },
    ];

    // Pass 2: Textured ground floor, worn stone path, start/portal dais, & solid structures
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const kind = map.tiles[y][x];
        if (kind === 'void' || kind === 'hazard') continue;

        const tileAtlas = atlasFor(x, y);
        const chunk = getChunk(x, y);
        const elev = getTileElevation(map, x, y);
        const zRender = isFull3d ? elev : 0;
        const iso = tileToIso(x + 0.5, y + 0.5, zRender);
        const h = tileHash(x, y);
        const n = map.noise?.[y]?.[x] ?? 0.5;
        const isSolid = kind === 'wall' || kind === 'pillar' || kind === 'blocker';
        const effectiveKind = isSolid ? 'floor' : kind;

        // Floor base (honors external ASSET_MANIFEST spriteUrl if present, else procedural atlas)
        const floorAssetId = tileKindToAssetId(effectiveKind);
        const overrideTex = getLoadedTexture(floorAssetId);
        let floorSprite: Sprite;
        let placedInEntityLayer = false;
        if (overrideTex) {
          const entry = ASSET_MANIFEST[floorAssetId];
          floorSprite = new Sprite(overrideTex);
          floorSprite.anchor.set(entry.anchor.x, entry.anchor.y);
          if (entry.scale) floorSprite.scale.set(entry.scale);
        } else if (
          isFull3d &&
          elev > 0 &&
          effectiveKind !== 'start' &&
          effectiveKind !== 'portal'
        ) {
          const tex =
            effectiveKind === 'path'
              ? tileAtlas.terracePath[elev - 1][h % tileAtlas.terracePath[elev - 1].length]
              : tileAtlas.terraceFloor[elev - 1][h % tileAtlas.terraceFloor[elev - 1].length];
          floorSprite = new Sprite(tex);
          floorSprite.anchor.set(0.5, 18 / (48 + elev * ELEVATION_STEP_PX));
          const tone = Math.round(230 + n * 16 + elev * 3);
          floorSprite.tint = (tone << 16) | (tone << 8) | tone;
          floorSprite.zIndex = isoDepth(x + 0.5, y + 0.5, -50);
          placedInEntityLayer = true;
        } else {
          const tex =
            kind === 'start'
              ? tileAtlas.startTile
              : kind === 'portal'
                ? tileAtlas.portalTile
                : kind === 'path'
                  ? tileAtlas.pathVariants[h % tileAtlas.pathVariants.length]
                  : tileAtlas.floorVariants[h % tileAtlas.floorVariants.length];
          floorSprite = new Sprite(tex);
          floorSprite.anchor.set(0.5, 18 / 48);
          // Subtle organic tonal shading from map noise + elevation level
          const tone = Math.round(224 + n * 16 + elev * 5);
          floorSprite.tint = (tone << 16) | (tone << 8) | tone;
        }
        floorSprite.position.set(iso.x, iso.y);
        if (placedInEntityLayer) {
          chunk.staticEntities.push(floorSprite);
        } else {
          chunk.floorContainer.addChild(floorSprite);
        }

        // Heightmap contours & rounded edge/corner transitions
        for (const { dir, dx, dy } of cardinalDirs) {
          const nx = x + dx;
          const ny = y + dy;
          const nKind =
            ny >= 0 && ny < map.height && nx >= 0 && nx < map.width
              ? map.tiles[ny][nx]
              : 'void';
          const nElev =
            ny >= 0 && ny < map.height && nx >= 0 && nx < map.width
              ? getTileElevation(map, nx, ny)
              : 0;

          // Elevation step indicator for Base (crisp step line) & Rounded (soft contour shadow)
          if (!isFull3d && elev > nElev && nKind !== 'void') {
            const stepTex =
              detail === 'base' ? tileAtlas.stepLines[dir] : tileAtlas.roundedEdges.contour[dir];
            const stepSprite = new Sprite(stepTex);
            stepSprite.anchor.set(0.5, 18 / 48);
            stepSprite.position.set(iso.x, iso.y);
            chunk.floorContainer.addChild(stepSprite);
          }

          // Rounded edge transition overlap between floor/path/hazard borders (Rounded & Full 3D)
          if (isRounded && !isSolid && (effectiveKind === 'floor' || effectiveKind === 'path')) {
            const nEffective =
              nKind === 'wall' || nKind === 'pillar' || nKind === 'blocker' ? 'floor' : nKind;
            const shouldBlend =
              (effectiveKind === 'path' && nEffective === 'floor' && elev >= nElev) ||
              (effectiveKind === 'floor' && nEffective === 'hazard');
            if (shouldBlend) {
              const blendTex =
                effectiveKind === 'path'
                  ? tileAtlas.roundedEdges.path[dir]
                  : tileAtlas.roundedEdges.floor[dir];
              const blendSprite = new Sprite(blendTex);
              blendSprite.anchor.set(0.5, 18 / 48);
              blendSprite.position.set(iso.x, iso.y);
              if (placedInEntityLayer) {
                blendSprite.zIndex = isoDepth(x + 0.5, y + 0.5, -45);
                chunk.staticEntities.push(blendSprite);
              } else {
                chunk.floorContainer.addChild(blendSprite);
              }
            }
          }
        }

        // Ambient occlusion shadow on walkable floor bordering walls/pillars
        if (isTileWalkable(kind)) {
          const wallNW =
            (y > 0 && (map.tiles[y - 1][x] === 'wall' || map.tiles[y - 1][x] === 'pillar')) ||
            (x > 0 && (map.tiles[y][x - 1] === 'wall' || map.tiles[y][x - 1] === 'pillar'));
          const wallSE =
            (y < map.height - 1 && map.tiles[y + 1][x] === 'wall') ||
            (x < map.width - 1 && map.tiles[y][x + 1] === 'wall');
          if (wallNW || wallSE) {
            const ao = new Sprite(tileAtlas.aoShadow);
            ao.anchor.set(0.5, 0.5);
            ao.position.set(iso.x, iso.y + (wallNW ? -2 : 2));
            ao.alpha = wallNW ? 0.58 : 0.32;
            if (placedInEntityLayer) {
              ao.zIndex = isoDepth(x + 0.5, y + 0.5, -42);
              chunk.staticEntities.push(ao);
            } else {
              chunk.floorContainer.addChild(ao);
            }
          }
        }

        // Depth-sorted organic walls & ruined columns (chunk-culled in render)
        if (isSolid) {
          const wallAssetId = tileKindToAssetId(kind);
          const wallOverride = getLoadedTexture(wallAssetId);
          let wallSprite: Sprite;
          if (wallOverride) {
            const entry = ASSET_MANIFEST[wallAssetId];
            wallSprite = new Sprite(wallOverride);
            wallSprite.anchor.set(entry.anchor.x, entry.anchor.y);
            if (entry.scale) wallSprite.scale.set(entry.scale);
          } else if (kind === 'pillar') {
            const pTex = tileAtlas.pillarVariants[h % tileAtlas.pillarVariants.length];
            wallSprite = new Sprite(pTex);
            wallSprite.anchor.set(0.5, 68 / 90);
          } else if (kind === 'wall' && isArchitecturalWall(x, y)) {
            if (isRounded) {
              const autoWalls = getAutotiledWallTextures(regionFor(x, y));
              let mask = 0;
              if (map.tiles[y - 1]?.[x] === 'wall') mask |= 1; // N
              if (map.tiles[y]?.[x + 1] === 'wall') mask |= 2; // E
              if (map.tiles[y + 1]?.[x] === 'wall') mask |= 4; // S
              if (map.tiles[y]?.[x - 1] === 'wall') mask |= 8; // W
              wallSprite = new Sprite(autoWalls[mask]);
              wallSprite.anchor.set(0.5, 68 / 90);
              const wTone = Math.round(246 + (n - 0.5) * 8);
              wallSprite.tint = (wTone << 16) | (wTone << 8) | wTone;
            } else {
              // Base (low-spec): uniform mid-height architectural wall with zero extra VRAM
              const variants = tileAtlas.wallTiers[1];
              wallSprite = new Sprite(variants[h % variants.length]);
              wallSprite.anchor.set(0.5, 68 / 90);
              const wTone = Math.round(242 + (n - 0.5) * 10);
              wallSprite.tint = (wTone << 16) | (wTone << 8) | wTone;
            }
          } else {
            // Vary wall height organically via noise (natural cliffs / caverns & blockers)
            const tierIdx = n < 0.42 ? 0 : n < 0.64 ? 1 : 2;
            const variants = tileAtlas.wallTiers[tierIdx];
            wallSprite = new Sprite(variants[h % variants.length]);
            wallSprite.anchor.set(0.5, 68 / 90);
            const wTone = Math.round(234 + n * 21);
            wallSprite.tint = (wTone << 16) | (wTone << 8) | wTone;
          }
          wallSprite.position.set(iso.x, iso.y);
          wallSprite.zIndex = isoDepth(x + 0.5, y + 0.5, kind === 'pillar' ? 2 : 0);
          chunk.staticEntities.push(wallSprite);
        }
      }
    }

    // Pass 3: Atmospheric environmental props (ground decals + depth-sorted braziers + soft additive light pools)
    const glowTex = getSoftGlowTexture();

    // Soft dynamic lantern/torch light pool following the player (stronger in dark dungeons)
    const pLight = new Sprite(glowTex);
    pLight.anchor.set(0.5, 0.5);
    pLight.blendMode = 'add';
    pLight.tint =
      this.activeAtmosphere === 'marsh'
        ? 0x5eead4
        : this.activeAtmosphere === 'meadow'
          ? 0xfef08a
          : this.activePalette.brazierGlow;
    pLight.alpha = this.activeAtmosphere === 'meadow' ? 0.12 : 0.24;
    pLight.scale.set(3.4, 1.7);
    this.ambientLightLayer.addChild(pLight);
    this.playerLightSprite = pLight;
    for (const prop of map.props ?? []) {
      const propChunk = getChunk(Math.floor(prop.x), Math.floor(prop.y));
      const iso = this.projectPos(prop.x, prop.y);
      if (prop.kind === 'brazier') {
        const bSprite = new Sprite(atlas.brazierBase);
        bSprite.anchor.set(0.5, 44 / 56);
        bSprite.position.set(iso.x, iso.y);
        bSprite.zIndex = isoDepth(prop.x, prop.y, 4);
        propChunk.staticEntities.push(bSprite);

        const lightSprite = new Sprite(glowTex);
        lightSprite.anchor.set(0.5, 0.5);
        lightSprite.position.set(iso.x, iso.y - 4);
        lightSprite.tint = this.activePalette.brazierGlow;
        lightSprite.blendMode = 'add';
        lightSprite.alpha = 0.28;
        lightSprite.scale.set(2.15, 1.08);
        this.ambientLightLayer.addChild(lightSprite);

        this.braziers.push({
          x: iso.x,
          y: iso.y,
          phase: prop.x * 1.7 + prop.y * 2.3,
          lightSprite,
        });
      } else if (prop.kind === 'campfire') {
        const g = new Graphics();
        g.ellipse(0, 2, 16, 8).fill({ color: 0x000000, alpha: 0.42 });
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          g.poly([
            Math.cos(a) * 11 - 3, Math.sin(a) * 5.5 - 2,
            Math.cos(a) * 11 + 3, Math.sin(a) * 5.5 - 2,
            Math.cos(a) * 11 + 2, Math.sin(a) * 5.5 + 3,
            Math.cos(a) * 11 - 2, Math.sin(a) * 5.5 + 3,
          ]).fill(0x64748b).stroke({ color: 0x0b0c10, width: 1.1 });
        }
        g.poly([-8, 2, 8, -4, 9, -1, -7, 5]).fill(0x5c381c).stroke({ color: 0x0b0c10, width: 1 });
        g.poly([-8, -4, 8, 2, 7, 5, -9, -1]).fill(0x784824).stroke({ color: 0x0b0c10, width: 1 });
        g.poly([0, -18, 6, -4, 0, 1, -6, -4]).fill(0xf97316);
        g.poly([0, -13, 3.5, -4, 0, -1, -3.5, -4]).fill(0xfde047);
        g.position.set(iso.x, iso.y);
        g.zIndex = isoDepth(prop.x, prop.y, 4);
        propChunk.staticEntities.push(g);

        const lightSprite = new Sprite(glowTex);
        lightSprite.anchor.set(0.5, 0.5);
        lightSprite.position.set(iso.x, iso.y - 4);
        lightSprite.tint = 0xf97316;
        lightSprite.blendMode = 'add';
        lightSprite.alpha = 0.34;
        lightSprite.scale.set(2.5, 1.25);
        this.ambientLightLayer.addChild(lightSprite);
        this.braziers.push({ x: iso.x, y: iso.y, phase: prop.x * 1.3 + prop.y, lightSprite });
      } else if (prop.kind === 'tree_pine') {
        const s = prop.scale ?? 1;
        const g = new Graphics();
        g.ellipse(0, 4, 22 * s, 11 * s).fill({ color: 0x000000, alpha: 0.42 });
        g.poly([-4 * s, 2, 4 * s, 2, 3 * s, -22 * s, -3 * s, -22 * s])
          .fill(0x593a22)
          .stroke({ color: 0x0a0b0f, width: 1.5 });
        const tiers = [
          { y: -18 * s, w: 24 * s, h: 24 * s },
          { y: -34 * s, w: 19 * s, h: 22 * s },
          { y: -48 * s, w: 13 * s, h: 18 * s },
        ];
        for (const t of tiers) {
          g.poly([0, t.y - t.h, -t.w, t.y, 0, t.y + 5 * s])
            .fill(0x365934)
            .stroke({ color: 0x0a0b0f, width: 1.4 });
          g.poly([0, t.y - t.h, t.w, t.y, 0, t.y + 5 * s])
            .fill(0x213a21)
            .stroke({ color: 0x0a0b0f, width: 1.4 });
        }
        g.position.set(iso.x, iso.y);
        g.zIndex = isoDepth(prop.x, prop.y, 6);
        propChunk.staticEntities.push(g);
      } else if (prop.kind === 'tree_dead') {
        const s = prop.scale ?? 1;
        const g = new Graphics();
        g.ellipse(0, 3, 18 * s, 9 * s).fill({ color: 0x000000, alpha: 0.4 });
        g.poly([-5 * s, 2, 5 * s, 2, 2 * s, -44 * s, -3 * s, -44 * s])
          .fill(0x473a32)
          .stroke({ color: 0x0a0b0f, width: 1.5 });
        g.poly([-2 * s, -26 * s, -18 * s, -42 * s, -14 * s, -45 * s, 0, -31 * s])
          .fill(0x382d27)
          .stroke({ color: 0x0a0b0f, width: 1.4 });
        g.poly([2 * s, -30 * s, 17 * s, -46 * s, 14 * s, -49 * s, 0, -35 * s])
          .fill(0x52433a)
          .stroke({ color: 0x0a0b0f, width: 1.4 });
        g.position.set(iso.x, iso.y);
        g.zIndex = isoDepth(prop.x, prop.y, 6);
        propChunk.staticEntities.push(g);
      } else if (prop.kind === 'cottage') {
        const g = new Graphics();
        g.ellipse(0, 8, 56, 28).fill({ color: 0x000000, alpha: 0.45 });
        g.poly([-42, -6, 0, 14, 0, -28, -42, -48])
          .fill(0x948772)
          .stroke({ color: 0x0a0b0f, width: 2 });
        g.poly([0, 14, 42, -6, 42, -48, 0, -28])
          .fill(0x695e4f)
          .stroke({ color: 0x0a0b0f, width: 2 });
        g.poly([-26, 2, -14, 8, -14, -14, -26, -20])
          .fill(0x4f331c)
          .stroke({ color: 0x0a0b0f, width: 1.6 });
        g.poly([12, -10, 28, -18, 28, -30, 12, -22])
          .fill(0xfbbf24)
          .stroke({ color: 0x291c12, width: 1.8 });
        g.poly([-48, -46, 0, -22, 0, -68, -28, -76])
          .fill(0x594235)
          .stroke({ color: 0x0a0b0f, width: 2 });
        g.poly([0, -22, 48, -46, 28, -76, 0, -68])
          .fill(0x3d2c22)
          .stroke({ color: 0x0a0b0f, width: 2 });
        g.poly([16, -64, 26, -64, 26, -84, 16, -84])
          .fill(0x64748b)
          .stroke({ color: 0x0a0b0f, width: 1.6 });
        g.position.set(iso.x, iso.y);
        g.zIndex = isoDepth(prop.x, prop.y, 8);
        propChunk.staticEntities.push(g);
      } else if (prop.kind === 'stall') {
        const g = new Graphics();
        g.ellipse(0, 4, 30, 15).fill({ color: 0x000000, alpha: 0.4 });
        g.poly([-24, 0, 0, 10, 24, 0, 24, -14, 0, -4, -24, -14])
          .fill(0x6b4423)
          .stroke({ color: 0x0a0b0f, width: 1.6 });
        g.rect(-22, -38, 4, 26).fill(0x4a2e17).stroke({ color: 0x0a0b0f, width: 1.2 });
        g.rect(18, -38, 4, 26).fill(0x4a2e17).stroke({ color: 0x0a0b0f, width: 1.2 });
        const canopyColor = prop.variant % 2 === 0 ? 0x991b1b : 0x1d4ed8;
        g.poly([-28, -34, 0, -22, 28, -34, 22, -48, 0, -38, -22, -48])
          .fill(canopyColor)
          .stroke({ color: 0x0a0b0f, width: 1.8 });
        g.poly([-10, -43, 0, -38, 10, -43, 12, -27, 0, -22, -12, -27])
          .fill(0xe8dcc8)
          .stroke({ color: 0x0a0b0f, width: 1.2 });
        g.position.set(iso.x, iso.y);
        g.zIndex = isoDepth(prop.x, prop.y, 7);
        propChunk.staticEntities.push(g);
      } else if (prop.kind === 'monolith') {
        const g = new Graphics();
        g.ellipse(0, 4, 20, 10).fill({ color: 0x000000, alpha: 0.45 });
        g.poly([-11, 2, 0, 6, 11, 2, 8, -46, 0, -56, -8, -46])
          .fill(0x475569)
          .stroke({ color: 0x0a0b0f, width: 1.8 });
        g.poly([-11, 2, 0, 6, 0, -56, -8, -46]).fill(0x64748b);
        g.poly([0, -36, 4, -26, 0, -16, -4, -26]).fill(this.activePalette.portalGlow);
        g.position.set(iso.x, iso.y);
        g.zIndex = isoDepth(prop.x, prop.y, 7);
        propChunk.staticEntities.push(g);
      } else if (prop.kind === 'rug') {
        const g = new Graphics();
        const rugCol = prop.variant % 2 === 0 ? 0x7f1d1d : 0x1e3a5f;
        const trimCol = prop.variant % 2 === 0 ? 0xd97706 : 0x60a5fa;
        g.poly([0, -18, 36, 0, 0, 18, -36, 0])
          .fill({ color: rugCol, alpha: 0.85 })
          .stroke({ color: trimCol, width: 1.6 });
        g.poly([0, -12, 24, 0, 0, 12, -24, 0]).stroke({ color: trimCol, width: 1, alpha: 0.65 });
        g.position.set(iso.x, iso.y);
        propChunk.floorContainer.addChild(g);
      } else if (prop.kind === 'table') {
        const g = new Graphics();
        g.ellipse(0, 3, 20, 10).fill({ color: 0x000000, alpha: 0.4 });
        g.rect(-13, -10, 4, 12).fill(0x4a2e17);
        g.rect(9, -10, 4, 12).fill(0x4a2e17);
        g.poly([0, -20, 20, -10, 0, 0, -20, -10])
          .fill(0x784824)
          .stroke({ color: 0x1c1108, width: 1.5 });
        g.circle(-4, -12, 2.5).fill(0xfbbf24);
        g.position.set(iso.x, iso.y);
        g.zIndex = isoDepth(prop.x, prop.y, 6);
        propChunk.staticEntities.push(g);
      } else if (prop.kind === 'bookshelf') {
        const g = new Graphics();
        g.ellipse(0, 3, 18, 9).fill({ color: 0x000000, alpha: 0.4 });
        g.poly([-14, 0, 14, 0, 14, -34, -14, -34])
          .fill(0x59381e)
          .stroke({ color: 0x0b0c10, width: 1.6 });
        g.rect(-11, -30, 6, 7).fill(0x991b1b);
        g.rect(-4, -30, 5, 7).fill(0x1d4ed8);
        g.rect(2, -30, 8, 7).fill(0x15803d);
        g.rect(-11, -19, 9, 7).fill(0xb45309);
        g.rect(0, -19, 10, 7).fill(0x6b21a8);
        g.position.set(iso.x, iso.y);
        g.zIndex = isoDepth(prop.x, prop.y, 7);
        propChunk.staticEntities.push(g);
      } else if (prop.kind === 'crate') {
        const g = new Graphics();
        g.ellipse(0, 3, 14, 7).fill({ color: 0x000000, alpha: 0.4 });
        g.poly([-12, -4, 0, 2, 12, -4, 12, -16, 0, -10, -12, -16])
          .fill(0x6e4726)
          .stroke({ color: 0x1c1108, width: 1.4 });
        g.poly([-12, -16, 0, -22, 12, -16, 0, -10])
          .fill(0x8a5a32)
          .stroke({ color: 0x1c1108, width: 1.3 });
        g.position.set(iso.x, iso.y);
        g.zIndex = isoDepth(prop.x, prop.y, 6);
        propChunk.staticEntities.push(g);
      } else {
        const decalAtlas = atlasFor(Math.floor(prop.x), Math.floor(prop.y));
        const list = decalAtlas.decals[prop.kind as keyof typeof decalAtlas.decals];
        if (!list || list.length === 0) continue;
        const dSprite = new Sprite(list[prop.variant % list.length]);
        dSprite.anchor.set(0.5, 0.5);
        dSprite.position.set(iso.x, iso.y);
        if (prop.scale) dSprite.scale.set(prop.scale);
        propChunk.floorContainer.addChild(dSprite);
      }
    }

    // Pass 4: Interactive Sanctuary Hub Stations (Waygate, Forge, Ashen Altar)
    for (const station of map.stations ?? []) {
      const iso = this.projectPos(station.pos.x, station.pos.y);
      this.stationVisuals.push({ station, iso });

      const g = new Graphics();
      if (
        station.id === 'waygate' ||
        station.id === 'campaign_portal' ||
        station.id === 'descent_portal' ||
        station.id === 'waystone_portal' ||
        station.id === 'overworld_portal' ||
        station.id === 'return_portal'
      ) {
        // Ornate stone portal archway (Waygate, Overworld Portal, or Dynamic Return Portal)
        g.ellipse(0, 4, 28, 14).fill({ color: 0x000000, alpha: 0.45 });
        g.poly([-20, 0, -20, -44, -8, -56, 8, -56, 20, -44, 20, 0, 12, 0, 12, -38, 5, -46, -5, -46, -12, -38, -12, 0])
          .fill(0x3a404f)
          .stroke({ color: station.color, width: 2 });
        g.ellipse(0, -24, 11, 20).fill({ color: station.color, alpha: 0.44 });
      } else if (station.id === 'stash') {
        // Heavy iron-bound Global Stash Vault Chest
        g.ellipse(0, 4, 24, 12).fill({ color: 0x000000, alpha: 0.45 });
        g.poly([-18, 2, 18, 2, 18, -20, -18, -20])
          .fill(0x4a311e)
          .stroke({ color: 0x0b0a0d, width: 1.8 });
        g.poly([-20, -18, 20, -18, 16, -30, -16, -30])
          .fill(0x69462b)
          .stroke({ color: 0xeab308, width: 1.8 });
        g.rect(-4, -22, 8, 10).fill(0xfacc15).stroke({ color: 0x0b0a0d, width: 1.2 });
      } else if (station.id === 'forge') {
        // Heavy iron forge anvil & glowing ember base
        g.ellipse(0, 4, 24, 12).fill({ color: 0x000000, alpha: 0.45 });
        g.roundRect(-14, -14, 28, 16, 3).fill(0x2d2a32).stroke({ color: 0x78716c, width: 1.5 });
        g.poly([-20, -24, 18, -24, 24, -18, 12, -14, -14, -14, -22, -19])
          .fill(0x44403c)
          .stroke({ color: 0xf59e0b, width: 1.8 });
        g.ellipse(0, -24, 10, 4).fill({ color: 0xf97316, alpha: 0.78 });
      } else {
        // Obsidian Ashen Altar monolith
        g.ellipse(0, 4, 26, 13).fill({ color: 0x000000, alpha: 0.48 });
        g.poly([-14, 2, -10, -44, 0, -54, 10, -44, 14, 2])
          .fill(0x23171b)
          .stroke({ color: 0xef4444, width: 2 });
        g.poly([-4, -36, 0, -44, 4, -36, 0, -28]).fill(0xfacc15);
      }
      g.position.set(iso.x, iso.y);
      g.zIndex = isoDepth(station.pos.x, station.pos.y, 8);
      this.entityLayer.addChild(g);

      // Floating dark-fantasy nameplate above each Sanctuary station
      const container = new Container();
      const bg = new Graphics();
      const isEndgame = station.tier === 'endgame';
      const title = new Text({
        text: station.name.toUpperCase(),
        style: {
          fontFamily: 'Cinzel, Georgia, serif',
          fontSize: 11,
          fontWeight: '700',
          fill: isEndgame ? '#d6c3c3' : '#f5e6c8',
        },
      });
      title.anchor.set(0.5);

      const badgeText = station.badge
        ? new Text({
            text: station.badge,
            style: {
              fontFamily: 'Inter, system-ui, sans-serif',
              fontSize: 8.5,
              fontWeight: '700',
              letterSpacing: 0.6,
              fill:
                station.tier === 'starter'
                  ? station.id === 'overworld_portal'
                    ? '#6ee7b7'
                    : station.id === 'descent_portal'
                      ? '#5eead4'
                      : station.id === 'waystone_portal'
                        ? '#a5b4fc'
                        : station.id === 'return_portal'
                          ? '#7dd3fc'
                          : '#c4b5fd'
                  : isEndgame
                    ? '#fca5a5'
                    : '#d6c7ae',
            },
          })
        : null;
      if (badgeText) {
        badgeText.anchor.set(0.5);
      }

      const padX = 10;
      const padY = 4;
      const innerW = badgeText ? Math.max(title.width, badgeText.width) : title.width;
      const bw = innerW + padX * 2;
      const bh = badgeText ? title.height + badgeText.height + padY * 2 + 2 : title.height + padY * 2;

      bg.roundRect(-bw / 2, -bh / 2, bw, bh, 4)
        .fill({ color: 0x0b0a0d, alpha: isEndgame ? 0.78 : 0.92 })
        .stroke({ color: station.color, width: station.tier === 'starter' ? 1.8 : 1.3, alpha: isEndgame ? 0.55 : 0.92 });
      container.addChild(bg);
      if (badgeText) {
        title.position.set(0, -badgeText.height / 2 - 1);
        badgeText.position.set(0, title.height / 2 + 1);
        container.addChild(title);
        container.addChild(badgeText);
      } else {
        container.addChild(title);
      }
      container.position.set(
        iso.x,
        iso.y - (station.id === 'forge' || station.id === 'stash' ? 46 : 74),
      );
      this.textLayer.addChild(container);
      this.stationLabels.push(container);
    }

    // Pass 4b: Interactive Non-Combat NPCs (tracked dynamically so patrolling NPCs move smoothly)
    for (const npc of map.npcs ?? []) {
      const iso = this.projectPos(npc.pos.x, npc.pos.y);
      const beaconIdx = this.overworldBeacons.length;
      this.overworldBeacons.push({ iso, color: npc.accentColor, radius: 18 });

      const g = new Graphics();
      // Ground shadow
      g.ellipse(0, 3, 15, 7.5).fill({ color: 0x000000, alpha: 0.45 });
      // Faceted cloak/robes
      g.poly([-11, -34, 11, -34, 14, 0, -14, 0])
        .fill(npc.robeColor)
        .stroke({ color: 0x0a0b0f, width: 1.8 });
      // Shoulder mantle
      g.poly([-14, -30, -8, -38, 8, -38, 14, -30, 8, -25, -8, -25])
        .fill(npc.accentColor)
        .stroke({ color: 0x0a0b0f, width: 1.5 });
      // Faceted head & hood
      g.poly([-7, -48, 0, -53, 7, -48, 6, -37, -6, -37])
        .fill(0xd9b08c)
        .stroke({ color: 0x0a0b0f, width: 1.6 });
      g.poly([-8, -46, 0, -55, 8, -46, 6, -44, -6, -44])
        .fill(npc.robeColor)
        .stroke({ color: 0x0a0b0f, width: 1.4 });
      g.position.set(iso.x, iso.y);
      g.zIndex = isoDepth(npc.pos.x, npc.pos.y, 10);
      this.entityLayer.addChild(g);

      const container = new Container();
      const bg = new Graphics();
      const title = new Text({
        text: `${npc.name.toUpperCase()} · ${npc.title.toUpperCase()}`,
        style: {
          fontFamily: 'Cinzel, Georgia, serif',
          fontSize: 10,
          fontWeight: '700',
          fill: '#fef3c7',
        },
      });
      title.anchor.set(0.5);
      const bw = title.width + 16;
      const bh = title.height + 6;
      bg.roundRect(-bw / 2, -bh / 2, bw, bh, 4)
        .fill({ color: 0x0b0a0d, alpha: 0.9 })
        .stroke({ color: npc.accentColor, width: 1.3, alpha: 0.9 });
      container.addChild(bg);
      container.addChild(title);
      container.position.set(iso.x, iso.y - 64);
      this.textLayer.addChild(container);
      this.stationLabels.push(container);
      this.npcNodes.set(npc.id, { body: g, label: container, beaconIdx });
    }

    // Pass 5: Overworld Zone Exits (roadside border signposts & pulsing threshold beacons)
    for (const exit of map.zoneExits ?? []) {
      const iso = this.projectPos(exit.markerPos.x, exit.markerPos.y);
      this.overworldBeacons.push({ iso, color: 0x34d399, radius: 26 });

      const post = new Graphics();
      post.ellipse(0, 2, 14, 7).fill({ color: 0x000000, alpha: 0.4 });
      post.roundRect(-3, -28, 6, 30, 2).fill(0x5c432c).stroke({ color: 0x261a10, width: 1.2 });
      post.roundRect(-16, -32, 32, 10, 2).fill(0x785636).stroke({ color: 0x34d399, width: 1.3 });
      post.position.set(iso.x, iso.y);
      post.zIndex = isoDepth(exit.markerPos.x, exit.markerPos.y, 7);
      this.entityLayer.addChild(post);

      const container = new Container();
      const bg = new Graphics();
      const title = new Text({
        text: exit.label.toUpperCase(),
        style: {
          fontFamily: 'Cinzel, Georgia, serif',
          fontSize: 10,
          fontWeight: '700',
          fill: '#a7f3d0',
        },
      });
      title.anchor.set(0.5);
      const bw = title.width + 16;
      const bh = title.height + 6;
      bg.roundRect(-bw / 2, -bh / 2, bw, bh, 4)
        .fill({ color: 0x0b0f12, alpha: 0.9 })
        .stroke({ color: 0x34d399, width: 1.2, alpha: 0.85 });
      container.addChild(bg);
      container.addChild(title);
      container.position.set(iso.x, iso.y - 44);
      this.textLayer.addChild(container);
      this.stationLabels.push(container);
    }

    // Pass 6: Overworld World-Space Dungeon Entrances (launching procedural dungeons)
    for (const entrance of map.dungeonEntrances ?? []) {
      const iso = this.projectPos(entrance.pos.x, entrance.pos.y);
      this.overworldBeacons.push({ iso, color: entrance.color, radius: 32 });

      const g = new Graphics();
      g.ellipse(0, 4, 28, 14).fill({ color: 0x000000, alpha: 0.48 });
      g.poly([-20, 0, -20, -42, -8, -54, 8, -54, 20, -42, 20, 0, 12, 0, 12, -36, 5, -44, -5, -44, -12, -36, -12, 0])
        .fill(0x313644)
        .stroke({ color: entrance.color, width: 2 });
      g.ellipse(0, -22, 11, 19).fill({ color: entrance.color, alpha: 0.42 });
      g.position.set(iso.x, iso.y);
      g.zIndex = isoDepth(entrance.pos.x, entrance.pos.y, 8);
      this.entityLayer.addChild(g);

      const container = new Container();
      const bg = new Graphics();
      const title = new Text({
        text: entrance.name.toUpperCase(),
        style: {
          fontFamily: 'Cinzel, Georgia, serif',
          fontSize: 11,
          fontWeight: '700',
          fill: '#f5e6c8',
        },
      });
      title.anchor.set(0.5);
      const bw = title.width + 20;
      const bh = title.height + 8;
      bg.roundRect(-bw / 2, -bh / 2, bw, bh, 4)
        .fill({ color: 0x0b0a0d, alpha: 0.92 })
        .stroke({ color: entrance.color, width: 1.5, alpha: 0.92 });
      container.addChild(bg);
      container.addChild(title);
      container.position.set(iso.x, iso.y - 66);
      this.textLayer.addChild(container);
      this.stationLabels.push(container);
    }

    // Pass 7: Overworld Waypoint Pedestals (supports single or multi-region continuous frontier)
    const mapWaypoints = map.waypoints ?? (map.waypoint ? [map.waypoint] : []);
    for (const wp of mapWaypoints) {
      const iso = this.projectPos(wp.pos.x, wp.pos.y);
      this.overworldBeacons.push({ iso, color: 0x38bdf8, radius: 28 });

      const g = new Graphics();
      g.position.set(iso.x, iso.y);
      g.zIndex = isoDepth(wp.pos.x, wp.pos.y, 7);
      this.entityLayer.addChild(g);
      this.waypointNodes.push({ zoneId: wp.zoneId, g, discovered: null });

      const container = new Container();
      const bg = new Graphics();
      const title = new Text({
        text: `✦ WAYPOINT · ${wp.name.toUpperCase()}`,
        style: {
          fontFamily: 'Cinzel, Georgia, serif',
          fontSize: 10,
          fontWeight: '700',
          fill: '#bae6fd',
        },
      });
      title.anchor.set(0.5);
      const bw = title.width + 18;
      const bh = title.height + 6;
      bg.roundRect(-bw / 2, -bh / 2, bw, bh, 4)
        .fill({ color: 0x08101c, alpha: 0.9 })
        .stroke({ color: 0x38bdf8, width: 1.4, alpha: 0.9 });
      container.addChild(bg);
      container.addChild(title);
      container.position.set(iso.x, iso.y - 54);
      this.textLayer.addChild(container);
      this.stationLabels.push(container);
    }

    // Pass 7b: Havenbrook Notice Board & Roadside Signposts
    for (const ins of map.inspectables ?? []) {
      if (ins.kind !== 'notice_board' && ins.kind !== 'signpost') continue;
      const iso = this.projectPos(ins.pos.x, ins.pos.y);
      const g = new Graphics();
      if (ins.kind === 'notice_board') {
        g.ellipse(0, 3, 22, 11).fill({ color: 0x000000, alpha: 0.42 });
        g.rect(-18, -38, 4, 40).fill(0x4a2e17).stroke({ color: 0x0b0c10, width: 1.2 });
        g.rect(14, -38, 4, 40).fill(0x4a2e17).stroke({ color: 0x0b0c10, width: 1.2 });
        g.roundRect(-20, -40, 40, 26, 2)
          .fill(0x6b4423)
          .stroke({ color: 0xc59f63, width: 1.6 });
        // Pinned parchment flyers
        g.rect(-15, -35, 9, 10).fill(0xfef3c7);
        g.rect(-3, -36, 10, 12).fill(0xfde68a);
        g.rect(9, -34, 8, 9).fill(0xfecaca);
        g.position.set(iso.x, iso.y);
        g.zIndex = isoDepth(ins.pos.x, ins.pos.y, 7);
        this.entityLayer.addChild(g);

        const container = new Container();
        const bg = new Graphics();
        const title = new Text({
          text: '⚑ NOTICE BOARD · BOUNTIES',
          style: {
            fontFamily: 'Cinzel, Georgia, serif',
            fontSize: 10,
            fontWeight: '700',
            fill: '#fde68a',
          },
        });
        title.anchor.set(0.5);
        const bw = title.width + 16;
        const bh = title.height + 6;
        bg.roundRect(-bw / 2, -bh / 2, bw, bh, 4)
          .fill({ color: 0x0b0a0d, alpha: 0.9 })
          .stroke({ color: 0xf59e0b, width: 1.3, alpha: 0.9 });
        container.addChild(bg);
        container.addChild(title);
        container.position.set(iso.x, iso.y - 54);
        this.textLayer.addChild(container);
        this.stationLabels.push(container);
      } else {
        g.ellipse(0, 2, 12, 6).fill({ color: 0x000000, alpha: 0.38 });
        g.roundRect(-2.5, -28, 5, 30, 1).fill(0x5c432c).stroke({ color: 0x1c1108, width: 1.2 });
        g.poly([-15, -28, 12, -28, 17, -23, 12, -18, -15, -18])
          .fill(0x785636)
          .stroke({ color: 0xc59f63, width: 1.2 });
        g.position.set(iso.x, iso.y);
        g.zIndex = isoDepth(ins.pos.x, ins.pos.y, 7);
        this.entityLayer.addChild(g);
      }
    }

    // Pass 8: Walkable Building Cutaway Roofs (smoothly fade when player steps inside)
    for (const building of map.buildings ?? []) {
      const { minX, minY, maxX, maxY } = building.bounds;
      const top = tileToIso(minX, minY);
      const right = tileToIso(maxX + 1, minY);
      const bottom = tileToIso(maxX + 1, maxY + 1);
      const left = tileToIso(minX, maxY + 1);
      const cx = (top.x + bottom.x) * 0.5;
      const cy = (top.y + bottom.y) * 0.5;
      const wallLift = 48;
      const peakLift = 92;

      const roofColorA =
        building.roofStyle === 'slate'
          ? 0x3b4454
          : building.roofStyle === 'thatch'
            ? 0x8a6d3b
            : 0x614231;
      const roofColorB =
        building.roofStyle === 'slate'
          ? 0x262d3a
          : building.roofStyle === 'thatch'
            ? 0x6b532b
            : 0x452d20;
      const trimColor =
        building.roofStyle === 'slate'
          ? 0x94a3b8
          : building.roofStyle === 'thatch'
            ? 0xd4b475
            : 0xc59f63;

      const container = new Container();
      const g = new Graphics();
      // 4 pitched roof slopes meeting at central peak
      g.poly([left.x, left.y - wallLift, top.x, top.y - wallLift, cx, cy - peakLift])
        .fill(roofColorA)
        .stroke({ color: 0x0b0c10, width: 2 });
      g.poly([top.x, top.y - wallLift, right.x, right.y - wallLift, cx, cy - peakLift])
        .fill(roofColorB)
        .stroke({ color: 0x0b0c10, width: 2 });
      g.poly([left.x, left.y - wallLift, bottom.x, bottom.y - wallLift, cx, cy - peakLift])
        .fill(roofColorA)
        .stroke({ color: 0x0b0c10, width: 2 });
      g.poly([right.x, right.y - wallLift, bottom.x, bottom.y - wallLift, cx, cy - peakLift])
        .fill(roofColorB)
        .stroke({ color: 0x0b0c10, width: 2 });
      // Subtle eave trim highlight
      g.moveTo(left.x, left.y - wallLift)
        .lineTo(bottom.x, bottom.y - wallLift)
        .lineTo(right.x, right.y - wallLift)
        .stroke({ color: trimColor, width: 1.8, alpha: 0.75 });
      container.addChild(g);

      const lbl = new Text({
        text: building.name.toUpperCase(),
        style: {
          fontFamily: 'Cinzel, Georgia, serif',
          fontSize: 10.5,
          fontWeight: '700',
          fill: '#f5e6c8',
          stroke: { color: 0x090b10, width: 3 },
        },
      });
      lbl.anchor.set(0.5);
      lbl.position.set(cx, cy - peakLift - 12);
      container.addChild(lbl);

      this.roofLayer.addChild(container);
      this.roofNodes.push({ building, container });
    }

    this.builtMapId = map.id;
  }

  private computeGearSignature(
    classId: string,
    equipped: Record<EquipSlot, EquipmentItem | null>,
  ): string {
    const parts = [classId];
    for (const slot of Object.keys(equipped) as EquipSlot[]) {
      const it = equipped[slot];
      parts.push(it ? `${slot}:${it.id}:${it.enhancementLevel}` : `${slot}:none`);
    }
    return parts.join('|');
  }

  private rebuildPlayerVisual(
    classId: ClassId,
    equipped: Record<EquipSlot, EquipmentItem | null>,
    gearSignature: string,
  ): void {
    this.playerContainer.removeChildren();
    this.playerRig.removeChildren();

    const cls = CLASS_BY_ID[classId];
    const assetId = cls.spriteId;
    const entry = ASSET_MANIFEST[assetId];
    const overrideTex = getLoadedTexture(assetId);

    // Grounded contact shadow (does not flip)
    const shadow = new Graphics();
    shadow.ellipse(0, 3, 18, 9).fill({ color: 0x000000, alpha: 0.48 });
    this.playerContainer.addChild(shadow);

    // Subtle soft class aura under feet
    const footGlow = new Sprite(getSoftGlowTexture());
    footGlow.anchor.set(0.5, 0.5);
    footGlow.position.set(0, 1);
    footGlow.tint =
      classId === 'warrior' ? 0xd97706 : classId === 'mage' ? 0x3b82f6 : 0x10b981;
    footGlow.blendMode = 'add';
    footGlow.alpha = 0.22;
    footGlow.scale.set(0.75, 0.38);
    this.playerContainer.addChild(footGlow);

    if (overrideTex) {
      const sprite = new Sprite(overrideTex);
      sprite.anchor.set(entry.anchor.x, entry.anchor.y);
      if (entry.scale) sprite.scale.set(entry.scale);
      this.playerRig.addChild(sprite);
    } else {
      const bakedTex = getPlayerSpriteTexture(classId, equipped, gearSignature);
      const sprite = new Sprite(bakedTex);
      sprite.anchor.set(0.5, 0.875);
      sprite.scale.set(0.54);
      this.playerRig.addChild(sprite);
    }

    this.playerContainer.addChild(this.playerRig);
  }

  private getOrCreateEnemyNode(enemy: EnemyState): EnemyVisualNode {
    const existing = this.enemyNodes.get(enemy.id);
    if (existing) return existing;

    const container = new Container();
    const isBoss = enemy.tier === 'boss';
    const scale = isBoss ? 1.18 : enemy.tier === 'rare' ? 1.16 : enemy.tier === 'magic' ? 1.06 : 1.0;

    const shadow = new Graphics();
    shadow.ellipse(0, 3, (isBoss ? 26 : 16) * scale, (isBoss ? 13 : 8) * scale).fill({
      color: 0x000000,
      alpha: 0.48,
    });
    container.addChild(shadow);

    // Soft additive ground aura for Magic / Rare / Boss enemies
    let auraSprite: Sprite | null = null;
    if (enemy.tier !== 'normal') {
      auraSprite = new Sprite(getSoftGlowTexture());
      auraSprite.anchor.set(0.5, 0.5);
      auraSprite.position.set(0, 1);
      auraSprite.tint = isBoss ? 0xf97316 : enemy.tier === 'rare' ? 0xfacc15 : 0x60a5fa;
      auraSprite.blendMode = 'add';
      auraSprite.alpha = isBoss ? 0.42 : enemy.tier === 'rare' ? 0.32 : 0.22;
      const aScale = isBoss ? 1.45 : enemy.tier === 'rare' ? 1.0 : 0.8;
      auraSprite.scale.set(aScale, aScale * 0.5);
      container.addChild(auraSprite);
    }

    const rig = new Container();
    const overrideTex = getLoadedTexture(enemy.spriteId);
    const tex = overrideTex ?? getEnemySpriteTexture(enemy.archetype, enemy.tier);
    const bodySprite = new Sprite(tex);
    bodySprite.anchor.set(0.5, 0.875);
    bodySprite.scale.set(overrideTex ? 1.0 : 0.54 * scale);
    rig.addChild(bodySprite);
    container.addChild(rig);

    const hpBar = new Graphics();
    container.addChild(hpBar);

    this.entityLayer.addChild(container);
    const anim = createEntityAnimState((enemy.id * 1.37) % (Math.PI * 2), true);
    const node: EnemyVisualNode = { container, rig, bodySprite, auraSprite, hpBar, anim };
    this.enemyNodes.set(enemy.id, node);
    return node;
  }

  private drawEnemyBody(node: EnemyVisualNode, enemy: EnemyState, dt: number): void {
    const isBoss = enemy.tier === 'boss';
    const scale = isBoss ? 1.18 : enemy.tier === 'rare' ? 1.16 : enemy.tier === 'magic' ? 1.06 : 1.0;

    // Horizontal facing & shared rig animation
    const faceDir = Math.cos(enemy.facingAngle) - Math.sin(enemy.facingAngle) >= 0 ? 1 : -1;
    const moving = Math.hypot(enemy.vel.x, enemy.vel.y) > 0.2;
    const windupProgress = enemy.telegraph
      ? enemy.telegraph.elapsed / Math.max(0.01, enemy.telegraph.duration)
      : null;
    const pose = updateEntityAnim(node.anim, dt, {
      moving,
      windupProgress,
      chilled: enemy.chillTimer > 0,
      trigger: enemy.animTrigger,
      strideSpeed: 11,
    });
    node.rig.scale.set(faceDir * pose.scaleX, pose.scaleY);
    node.rig.rotation = faceDir * pose.rotation;
    node.rig.position.set(faceDir * pose.offsetX, pose.offsetY);
    node.rig.alpha = pose.alpha;

    // Hit flash / Chill / Burn tint feedback
    if (enemy.hitFlashTimer > 0) {
      node.bodySprite.tint = 0xffffff;
      node.bodySprite.alpha = 0.72;
    } else if (enemy.chillTimer > 0) {
      node.bodySprite.tint = 0x7dd3fc;
      node.bodySprite.alpha = 1.0;
    } else if (enemy.burnTimer > 0) {
      node.bodySprite.tint = 0xfdba74;
      node.bodySprite.alpha = 1.0;
    } else {
      node.bodySprite.tint = 0xffffff;
      node.bodySprite.alpha = 1.0;
    }

    if (node.auraSprite) {
      const pulse = 0.92 + Math.sin(this.elapsed * 4.2 + enemy.id) * 0.08;
      const base = isBoss ? 1.45 : enemy.tier === 'rare' ? 1.0 : 0.8;
      node.auraSprite.scale.set(base * pulse, base * 0.5 * pulse);
    }

    // Overhead HP bar (always for Boss/Rare/Magic, or when damaged; dirty-checked)
    const hpSig =
      enemy.tier !== 'normal' || enemy.hp < enemy.maxHp
        ? `${enemy.tier}:${Math.round(enemy.hp)}:${enemy.maxHp}`
        : 'hidden';
    if (node.lastHpSig !== hpSig) {
      node.lastHpSig = hpSig;
      const hpG = node.hpBar;
      hpG.clear();
      if (hpSig !== 'hidden') {
        const barW = isBoss ? 72 : enemy.tier === 'rare' ? 48 : 34;
        const barH = isBoss ? 7 : enemy.tier === 'rare' ? 5.5 : 4;
        const topY = isBoss ? -112 : -Math.round(78 * scale);
        const pct = Math.max(0, Math.min(1, enemy.hp / enemy.maxHp));
        hpG.rect(-barW / 2 - 1, topY - 1, barW + 2, barH + 2).fill({ color: 0x090d16, alpha: 0.85 });
        hpG.rect(-barW / 2, topY, barW * pct, barH).fill(
          isBoss ? 0xf97316 : enemy.tier === 'rare' ? 0xfacc15 : enemy.tier === 'magic' ? 0x60a5fa : 0xef4444,
        );
      }
    }
  }

  render(engine: GameEngine, dt: number): void {
    this.elapsed += dt;

    if (this.builtMapId !== engine.map.id) {
      this.buildMapVisuals(engine.map);
      const startIso = this.projectPos(engine.player.pos.x, engine.player.pos.y);
      this.cameraIso = { ...startIso };
    }

    // Dynamically shift ambient atmosphere when crossing biomes in the continuous overworld
    if (engine.map.mode === 'overworld' && engine.map.biomeId) {
      const nextAtm =
        engine.map.biomeId === 'meadow'
          ? 'meadow'
          : engine.map.biomeId === 'marsh'
            ? 'marsh'
            : engine.map.biomeId === 'highlands'
              ? 'volcanic'
              : 'ruins';
      if (this.activeAtmosphere !== nextAtm) {
        this.activeAtmosphere = nextAtm;
        if (this.playerLightSprite) {
          this.playerLightSprite.tint =
            nextAtm === 'marsh' ? 0x5eead4 : nextAtm === 'meadow' ? 0xfef08a : 0xf59e0b;
          this.playerLightSprite.alpha = nextAtm === 'meadow' ? 0.12 : 0.24;
        }
      }
    }

    const gearSig = this.computeGearSignature(engine.player.classId, engine.equipped);
    if (this.playerGearSignature !== gearSig) {
      this.rebuildPlayerVisual(engine.player.classId, engine.equipped, gearSig);
      this.playerGearSignature = gearSig;
    }

    // Flip player rig horizontally + shared rig animation
    const moving = Math.hypot(engine.player.vel.x, engine.player.vel.y) > 0.2;
    const playerScreenDir =
      Math.cos(engine.player.facingAngle) - Math.sin(engine.player.facingAngle);
    const playerFaceDir = playerScreenDir >= 0 ? 1 : -1;
    const playerPose = updateEntityAnim(this.playerAnim, dt, {
      moving,
      chilled: engine.player.chillTimer > 0,
      trigger: engine.player.animTrigger,
      strideSpeed: 14,
    });
    this.playerRig.scale.set(playerFaceDir * playerPose.scaleX, playerPose.scaleY);
    this.playerRig.rotation = playerFaceDir * playerPose.rotation;
    this.playerRig.position.set(playerFaceDir * playerPose.offsetX, playerPose.offsetY);

    // Update player position, hit flash, & depth sorting
    const playerIso = this.projectPos(engine.player.pos.x, engine.player.pos.y);

    this.playerContainer.visible = !engine.player.isDead;
    this.playerContainer.alpha =
      (engine.player.hitFlashTimer > 0 ? 0.55 : 1.0) * playerPose.alpha;
    this.playerContainer.position.set(playerIso.x, playerIso.y - 6);
    this.playerContainer.zIndex = isoDepth(engine.player.pos.x, engine.player.pos.y, 10);

    if (this.playerLightSprite) {
      const pFlicker = 0.95 + Math.sin(this.elapsed * 6.4) * 0.05;
      this.playerLightSprite.visible = !engine.player.isDead;
      this.playerLightSprite.position.set(playerIso.x, playerIso.y - 4);
      this.playerLightSprite.scale.set(3.4 * pFlicker, 1.7 * pFlicker);
    }

    // Smooth camera follow + screen shake
    const lerp = 1 - Math.exp(-8.5 * Math.min(dt, 0.05));
    this.cameraIso.x += (playerIso.x - this.cameraIso.x) * lerp;
    this.cameraIso.y += (playerIso.y - this.cameraIso.y) * lerp;

    const shakeMag = this.graphicsSettings.screenShake ? engine.screenShake * 10 : 0;
    const shakeX = shakeMag > 0.1 ? (Math.random() - 0.5) * shakeMag : 0;
    const shakeY = shakeMag > 0.1 ? (Math.random() - 0.5) * shakeMag : 0;

    // Smooth camera zoom interpolation
    const zoomLerp = 1 - Math.exp(-12 * Math.min(dt, 0.05));
    this.zoom += (this.targetZoom - this.zoom) * zoomLerp;
    if (Math.abs(this.targetZoom - this.zoom) < 0.001) {
      this.zoom = this.targetZoom;
    }

    const screenW = this.app.screen.width;
    const screenH = this.app.screen.height;
    this.worldContainer.scale.set(this.zoom);
    this.worldContainer.position.set(
      Math.round(screenW / 2 - this.cameraIso.x * this.zoom + shakeX),
      Math.round(screenH / 2 - this.cameraIso.y * this.zoom + shakeY),
    );

    // Viewport-cull 16x16 map chunks so entityLayer only sorts & draws visible walls/props
    const halfViewW = screenW / (2 * this.zoom) + 180;
    const halfViewH = screenH / (2 * this.zoom) + 200;
    const viewMinX = this.cameraIso.x - halfViewW;
    const viewMaxX = this.cameraIso.x + halfViewW;
    const viewMinY = this.cameraIso.y - halfViewH;
    const viewMaxY = this.cameraIso.y + halfViewH;

    for (const chunk of this.mapChunks) {
      const inView =
        chunk.maxIsoX >= viewMinX &&
        chunk.minIsoX <= viewMaxX &&
        chunk.maxIsoY >= viewMinY &&
        chunk.minIsoY <= viewMaxY;
      chunk.floorContainer.visible = inView;
      if (inView && !chunk.attached) {
        for (const ent of chunk.staticEntities) {
          this.entityLayer.addChild(ent);
        }
        chunk.attached = true;
      } else if (!inView && chunk.attached) {
        for (const ent of chunk.staticEntities) {
          this.entityLayer.removeChild(ent);
        }
        chunk.attached = false;
      }
    }

    // Sync treasure chests (viewport-culled) + hover/proximity labels & pointer cursor
    if (this.app.canvas) {
      this.app.canvas.style.cursor = engine.hoveredChestId !== null ? 'pointer' : 'default';
    }
    const activeChestIds = new Set<number>();
    const activeChestLabelIds = new Set<number>();
    for (const chest of engine.chests) {
      activeChestIds.add(chest.id);
      const cIso = this.projectPos(chest.pos.x, chest.pos.y);
      const inView =
        cIso.x >= viewMinX && cIso.x <= viewMaxX && cIso.y >= viewMinY && cIso.y <= viewMaxY;
      let entry = this.chestNodes.get(chest.id);
      if (!inView) {
        if (entry) entry.g.visible = false;
        continue;
      }
      if (!entry) {
        const g = new Graphics();
        this.entityLayer.addChild(g);
        entry = { g, sig: '' };
        this.chestNodes.set(chest.id, entry);
      }
      const isHovered = !chest.opened && engine.hoveredChestId === chest.id;
      entry.g.visible = true;
      entry.g.position.set(cIso.x, cIso.y - 4);
      entry.g.zIndex = isoDepth(chest.pos.x, chest.pos.y, 6);
      const chestSig = `${chest.opened}:${isHovered}:${chest.tier}:${this.graphicsSettings.combatParticles}`;
      if (entry.sig !== chestSig || (!chest.opened && this.graphicsSettings.combatParticles === 'full')) {
        entry.sig = chestSig;
        this.drawChest(entry.g, chest, isHovered);
      }

      // Show a crisp floating nameplate on unopened chests when hovered or nearby
      const playerDist = Math.hypot(
        chest.pos.x - engine.player.pos.x,
        chest.pos.y - engine.player.pos.y,
      );
      if (!chest.opened && (isHovered || playerDist < 4.5)) {
        activeChestLabelIds.add(chest.id);
        let node = this.chestLabels.get(chest.id);
        if (!node) {
          const container = new Container();
          const bg = new Graphics();
          const isOrnate = chest.tier === 'ornate';
          const label = new Text({
            text: isOrnate ? 'ORNATE CACHE' : 'TREASURE CHEST',
            style: {
              fontFamily: 'Cinzel, Georgia, serif',
              fontSize: 10.5,
              fontWeight: '700',
              fill: isOrnate ? '#fef08a' : '#f5d08a',
            },
          });
          label.anchor.set(0.5);
          container.addChild(bg, label);
          this.textLayer.addChild(container);
          node = { container, bg, label, sig: '' };
          this.chestLabels.set(chest.id, node);
        }
        const labelSig = `${isHovered}:${chest.tier}`;
        if (node.sig !== labelSig) {
          node.sig = labelSig;
          const padX = 8;
          const w = Math.max(88, node.label.width + padX * 2);
          const h = 19;
          const isOrnate = chest.tier === 'ornate';
          node.bg.clear();
          node.bg
            .roundRect(-w / 2, -h / 2, w, h, 4)
            .fill({ color: isHovered ? 0x1c1509 : 0x0b0c10, alpha: isHovered ? 0.94 : 0.82 })
            .stroke({
              color: isHovered ? 0xfef08a : isOrnate ? 0xfacc15 : 0xc08457,
              width: isHovered ? 1.8 : 1.2,
            });
        }
        node.container.position.set(cIso.x, cIso.y - 52);
        node.container.visible = true;
      }
    }
    for (const [id, entry] of this.chestNodes) {
      if (!activeChestIds.has(id)) {
        this.entityLayer.removeChild(entry.g);
        entry.g.destroy();
        this.chestNodes.delete(id);
      }
    }
    for (const [id, node] of this.chestLabels) {
      if (!activeChestLabelIds.has(id)) {
        this.textLayer.removeChild(node.container);
        node.container.destroy({ children: true });
        this.chestLabels.delete(id);
      }
    }

    // Sync Shrines (viewport-culled)
    const activeShrineIds = new Set<number>();
    for (const shrine of engine.shrines) {
      activeShrineIds.add(shrine.id);
      const sIso = this.projectPos(shrine.pos.x, shrine.pos.y);
      const inView =
        sIso.x >= viewMinX && sIso.x <= viewMaxX && sIso.y >= viewMinY && sIso.y <= viewMaxY;
      let entry = this.shrineNodes.get(shrine.id);
      if (!inView) {
        if (entry) entry.g.visible = false;
        continue;
      }
      if (!entry) {
        const g = new Graphics();
        this.entityLayer.addChild(g);
        entry = { g, sig: '' };
        this.shrineNodes.set(shrine.id, entry);
      }
      entry.g.visible = true;
      entry.g.position.set(sIso.x, sIso.y);
      entry.g.zIndex = isoDepth(shrine.pos.x, shrine.pos.y, 7);
      const shrineSig = `${shrine.kind}:${shrine.used}`;
      if (entry.sig !== shrineSig) {
        entry.sig = shrineSig;
        this.drawShrine(entry.g, shrine);
      }
    }
    for (const [id, entry] of this.shrineNodes) {
      if (!activeShrineIds.has(id)) {
        this.entityLayer.removeChild(entry.g);
        entry.g.destroy();
        this.shrineNodes.delete(id);
      }
    }

    // Sync Cursed Obelisks (viewport-culled)
    const activeObeliskIds = new Set<number>();
    for (const obelisk of engine.obelisks) {
      activeObeliskIds.add(obelisk.id);
      const oIso = this.projectPos(obelisk.pos.x, obelisk.pos.y);
      const inView =
        oIso.x >= viewMinX && oIso.x <= viewMaxX && oIso.y >= viewMinY && oIso.y <= viewMaxY;
      let entry = this.obeliskNodes.get(obelisk.id);
      if (!inView) {
        if (entry) entry.g.visible = false;
        continue;
      }
      if (!entry) {
        const g = new Graphics();
        this.entityLayer.addChild(g);
        entry = { g, sig: '' };
        this.obeliskNodes.set(obelisk.id, entry);
      }
      entry.g.visible = true;
      entry.g.position.set(oIso.x, oIso.y);
      entry.g.zIndex = isoDepth(obelisk.pos.x, obelisk.pos.y, 8);
      const obeliskSig = `${obelisk.rarity}:${obelisk.status}`;
      if (entry.sig !== obeliskSig) {
        entry.sig = obeliskSig;
        this.drawObelisk(entry.g, obelisk);
      }
    }
    for (const [id, entry] of this.obeliskNodes) {
      if (!activeObeliskIds.has(id)) {
        this.entityLayer.removeChild(entry.g);
        entry.g.destroy();
        this.obeliskNodes.delete(id);
      }
    }

    // Smoothly fade walkable building cutaway roofs when player enters a building footprint
    const roofLerp = 1 - Math.exp(-10 * Math.min(dt, 0.05));
    const px = engine.player.pos.x;
    const py = engine.player.pos.y;
    for (const rn of this.roofNodes) {
      const b = rn.building.bounds;
      const isInside =
        px >= b.minX - 0.6 &&
        px <= b.maxX + 1.6 &&
        py >= b.minY - 0.6 &&
        py <= b.maxY + 1.6;
      const targetAlpha = isInside ? 0.06 : 1.0;
      rn.container.alpha += (targetAlpha - rn.container.alpha) * roofLerp;
    }

    // Sync patrolling NPCs (smooth movement, depth sorting, & moving beacons/nameplates)
    for (const npc of engine.map.npcs ?? []) {
      const node = this.npcNodes.get(npc.id);
      if (!node) continue;
      const nIso = this.projectPos(npc.pos.x, npc.pos.y);
      const inView =
        nIso.x >= viewMinX && nIso.x <= viewMaxX && nIso.y >= viewMinY && nIso.y <= viewMaxY;
      node.body.visible = inView;
      node.label.visible = inView;
      if (this.overworldBeacons[node.beaconIdx]) {
        this.overworldBeacons[node.beaconIdx].iso = nIso;
      }
      if (!inView) continue;
      node.body.position.set(nIso.x, nIso.y);
      node.body.zIndex = isoDepth(npc.pos.x, npc.pos.y, 10);
      node.label.position.set(nIso.x, nIso.y - 64);
    }

    // Sync ambient passive wildlife (viewport-culled)
    const activeWildlifeIds = new Set<number>();
    for (const w of engine.wildlife) {
      activeWildlifeIds.add(w.id);
      const wIso = this.projectPos(w.pos.x, w.pos.y);
      const inView =
        wIso.x >= viewMinX && wIso.x <= viewMaxX && wIso.y >= viewMinY && wIso.y <= viewMaxY;
      let entry = this.wildlifeNodes.get(w.id);
      if (!inView) {
        if (entry) entry.g.visible = false;
        continue;
      }
      if (!entry) {
        const g = new Graphics();
        this.drawWildlife(g, w);
        this.entityLayer.addChild(g);
        entry = { g, kind: w.kind };
        this.wildlifeNodes.set(w.id, entry);
      }
      entry.g.visible = true;
      const moving = Math.hypot(w.vel.x, w.vel.y) > 0.1;
      const hop = moving ? Math.abs(Math.sin(w.hopPhase)) * (w.kind === 'sheep' ? 2.5 : 5.5) : 0;
      const dir = Math.cos(w.facingAngle) - Math.sin(w.facingAngle) >= 0 ? 1 : -1;
      entry.g.scale.x = dir;
      entry.g.position.set(wIso.x, wIso.y - hop);
      entry.g.zIndex = isoDepth(w.pos.x, w.pos.y, 6);
    }
    for (const [id, entry] of this.wildlifeNodes) {
      if (!activeWildlifeIds.has(id)) {
        this.entityLayer.removeChild(entry.g);
        entry.g.destroy();
        this.wildlifeNodes.delete(id);
      }
    }

    // Sync overhead NPC speech barks
    const activeBarkKeys = new Set<string>();
    for (const bark of engine.npcBarks) {
      const key = `${bark.npcId}:${bark.text}`;
      activeBarkKeys.add(key);
      let node = this.barkNodes.get(key);
      if (!node) {
        const container = new Container();
        const bg = new Graphics();
        const label = new Text({
          text: `"${bark.text}"`,
          style: {
            fontFamily: 'Inter, system-ui, sans-serif',
            fontSize: 10.5,
            fontStyle: 'italic',
            fontWeight: '600',
            fill: '#fef3c7',
          },
        });
        label.anchor.set(0.5);
        const bw = label.width + 14;
        const bh = label.height + 8;
        bg.roundRect(-bw / 2, -bh / 2, bw, bh, 6)
          .fill({ color: 0x0f121a, alpha: 0.9 })
          .stroke({ color: 0xc59f63, width: 1.2, alpha: 0.85 });
        container.addChild(bg);
        container.addChild(label);
        this.textLayer.addChild(container);
        node = { container, bg, label };
        this.barkNodes.set(key, node);
      }
      const bIso = this.projectPos(bark.pos.x, bark.pos.y);
      const pct = bark.age / bark.maxAge;
      node.container.position.set(bIso.x, bIso.y - 84);
      node.container.alpha = pct < 0.12 ? pct / 0.12 : pct > 0.8 ? (1 - pct) / 0.2 : 1;
    }
    for (const [key, node] of this.barkNodes) {
      if (!activeBarkKeys.has(key)) {
        this.textLayer.removeChild(node.container);
        node.container.destroy({ children: true });
        this.barkNodes.delete(key);
      }
    }

    // Sync Skilling-Lite Resource Nodes (viewport-culled)
    const activeResIds = new Set<number>();
    for (const node of engine.resourceNodes) {
      activeResIds.add(node.id);
      const rIso = this.projectPos(node.pos.x, node.pos.y);
      const inView =
        rIso.x >= viewMinX && rIso.x <= viewMaxX && rIso.y >= viewMinY && rIso.y <= viewMaxY;
      let entry = this.resourceGraphicsNodes.get(node.id);
      if (!inView) {
        if (entry) entry.g.visible = false;
        continue;
      }
      if (!entry) {
        const g = new Graphics();
        this.entityLayer.addChild(g);
        entry = { g, sig: '' };
        this.resourceGraphicsNodes.set(node.id, entry);
      }
      entry.g.visible = true;
      entry.g.position.set(rIso.x, rIso.y);
      entry.g.zIndex = isoDepth(node.pos.x, node.pos.y, 5);
      const resSig = `${node.kind}:${node.cooldown <= 0}`;
      if (entry.sig !== resSig) {
        entry.sig = resSig;
        this.drawResourceNode(entry.g, node);
      }
    }
    for (const [id, entry] of this.resourceGraphicsNodes) {
      if (!activeResIds.has(id)) {
        this.entityLayer.removeChild(entry.g);
        entry.g.destroy();
        this.resourceGraphicsNodes.delete(id);
      }
    }

    // Sync Overworld Waypoint Pedestals (lit once discovered)
    for (const wpNode of this.waypointNodes) {
      const inView =
        wpNode.g.x >= viewMinX &&
        wpNode.g.x <= viewMaxX &&
        wpNode.g.y >= viewMinY &&
        wpNode.g.y <= viewMaxY;
      wpNode.g.visible = inView;
      if (inView) {
        const disc = engine.discoveredWaypoints.has(wpNode.zoneId);
        if (wpNode.discovered !== disc) {
          wpNode.discovered = disc;
          this.drawWaypoint(wpNode.g, disc);
        }
      }
    }

    // Sync enemy visuals (viewport-culled so offscreen monsters on 4x maps cost zero render work)
    const aliveIds = new Set<number>();
    for (const enemy of engine.enemies) {
      aliveIds.add(enemy.id);
      const eIso = this.projectPos(enemy.pos.x, enemy.pos.y);
      const inView =
        eIso.x >= viewMinX && eIso.x <= viewMaxX && eIso.y >= viewMinY && eIso.y <= viewMaxY;
      if (!inView) {
        const existing = this.enemyNodes.get(enemy.id);
        if (existing) existing.container.visible = false;
        continue;
      }
      const node = this.getOrCreateEnemyNode(enemy);
      node.container.visible = true;
      node.container.position.set(eIso.x, eIso.y - 6);
      node.container.zIndex = isoDepth(enemy.pos.x, enemy.pos.y, 10);
      this.drawEnemyBody(node, enemy, dt);
    }

    for (const [id, node] of this.enemyNodes) {
      if (!aliveIds.has(id)) {
        this.enemyNodes.delete(id);
        if (node.container.visible) {
          node.hpBar.visible = false;
          triggerOneShotAnim(node.anim, 'death');
          this.dyingEnemies.push(node);
        } else {
          this.entityLayer.removeChild(node.container);
          node.container.destroy({ children: true });
        }
      }
    }

    // Advance dying enemy collapse/fade animations before cleanup
    for (let i = this.dyingEnemies.length - 1; i >= 0; i--) {
      const dying = this.dyingEnemies[i];
      const pose = updateEntityAnim(dying.anim, dt, { moving: false });
      const faceDir = dying.rig.scale.x >= 0 ? 1 : -1;
      dying.rig.scale.set(faceDir * pose.scaleX, pose.scaleY);
      dying.rig.rotation = faceDir * pose.rotation;
      dying.rig.position.set(faceDir * pose.offsetX, pose.offsetY);
      dying.container.alpha = pose.alpha;
      if (dying.anim.oneShotTime >= dying.anim.oneShotDuration) {
        this.entityLayer.removeChild(dying.container);
        dying.container.destroy({ children: true });
        this.dyingEnemies.splice(i, 1);
      }
    }

    // Smooth additive flickering brazier light pools (viewport-culled)
    const glowColor = this.activePalette.brazierGlow;
    for (const b of this.braziers) {
      const inView =
        b.x >= viewMinX && b.x <= viewMaxX && b.y >= viewMinY && b.y <= viewMaxY;
      b.lightSprite.visible = inView;
      if (!inView) continue;
      const flicker =
        0.92 +
        Math.sin(this.elapsed * 7.5 + b.phase) * 0.05 +
        Math.sin(this.elapsed * 13.2 + b.phase * 1.7) * 0.03;
      b.lightSprite.scale.set(2.2 * flicker, 1.1 * flicker);
      b.lightSprite.alpha = 0.26 * flicker;
    }

    // Draw click-to-move path + click ripple
    this.pathGraphics.clear();
    if (engine.player.path.length > 0) {
      this.pathGraphics.moveTo(playerIso.x, playerIso.y - 6);
      for (const wp of engine.player.path) {
        const p = this.projectPos(wp.x, wp.y);
        this.pathGraphics.lineTo(p.x, p.y - 6);
      }
      this.pathGraphics.stroke({ color: 0x34d399, width: 2, alpha: 0.45 });

      const last = engine.player.path[engine.player.path.length - 1];
      const lastIso = this.projectPos(last.x, last.y);
      this.pathGraphics
        .ellipse(lastIso.x, lastIso.y - 6, 10, 5)
        .stroke({ color: 0x6ee7b7, width: 2, alpha: 0.8 });
    }

    if (engine.clickRipplePos && engine.clickRippleAge < 1) {
      const rIso = this.projectPos(engine.clickRipplePos.x, engine.clickRipplePos.y);
      const scale = 0.4 + engine.clickRippleAge * 1.4;
      const alpha = (1 - engine.clickRippleAge) * 0.85;
      this.pathGraphics
        .ellipse(rIso.x, rIso.y - 6, 14 * scale, 7 * scale)
        .stroke({ color: 0xa7f3d0, width: 2, alpha });
    }

    // Animated NW Exit Portal beacon OR Sanctuary/Overworld pulsing rings
    this.portalGlow.clear();
    if (engine.map.mode === 'sanctuary' || engine.map.mode === 'overworld') {
      const pulse = 0.85 + Math.sin(this.elapsed * 3.2) * 0.15;
      const guidePulse = 0.9 + Math.sin(this.elapsed * 4.5) * 0.22;
      const needsFrontierGuide =
        engine.map.mode === 'sanctuary' && !engine.getOnboardingProgress().steps.enterFrontier;
      const hasAnyFragment =
        engine.bossFragments.emberCrown > 0 ||
        engine.bossFragments.abyssalCore > 0 ||
        engine.bossFragments.voidKey > 0;
      for (const sv of this.stationVisuals) {
        const isEndgameLocked = sv.station.tier === 'endgame' && !hasAnyFragment;
        const isStarterSpotlight =
          needsFrontierGuide &&
          (sv.station.id === 'overworld_portal' || sv.station.id === 'waygate');
        this.portalGlow
          .ellipse(sv.iso.x, sv.iso.y + 2, 34 * pulse, 17 * pulse)
          .fill({ color: sv.station.color, alpha: isEndgameLocked ? 0.06 : isStarterSpotlight ? 0.22 : 0.14 })
          .stroke({
            color: sv.station.color,
            width: isStarterSpotlight ? 2.4 : 1.8,
            alpha: isEndgameLocked ? 0.35 : isStarterSpotlight ? 0.95 : 0.72,
          });
        if (isStarterSpotlight) {
          this.portalGlow
            .ellipse(sv.iso.x, sv.iso.y + 2, 46 * guidePulse, 23 * guidePulse)
            .stroke({ color: sv.station.color, width: 1.5, alpha: 0.5 });
        }
      }
      for (const b of this.overworldBeacons) {
        this.portalGlow
          .ellipse(b.iso.x, b.iso.y + 2, b.radius * pulse, (b.radius * 0.5) * pulse)
          .fill({ color: b.color, alpha: 0.15 })
          .stroke({ color: b.color, width: 1.8, alpha: 0.78 });
      }
    } else {
      const portalIso = this.projectPos(engine.map.exitTile.x + 0.5, engine.map.exitTile.y + 0.5);
      const portalStatus = engine.getPortalStatus();
      const pulse = 0.78 + Math.sin(this.elapsed * 3.5) * 0.22;
      if (portalStatus.locked && portalStatus.stabilizeProgress <= 0) {
        // Sealed exit portal (boss alive or nearby enemies)
        this.portalGlow
          .ellipse(portalIso.x, portalIso.y - 10, 22 * pulse, 11 * pulse)
          .fill({ color: 0xef4444, alpha: 0.16 })
          .stroke({ color: 0xfca5a5, width: 1.8, alpha: 0.65 });
        this.portalGlow
          .moveTo(portalIso.x - 8, portalIso.y - 14)
          .lineTo(portalIso.x + 8, portalIso.y - 6)
          .moveTo(portalIso.x + 8, portalIso.y - 14)
          .lineTo(portalIso.x - 8, portalIso.y - 6)
          .stroke({ color: 0xf87171, width: 2, alpha: 0.75 });
      } else if (portalStatus.locked && portalStatus.stabilizeProgress > 0) {
        // Stabilizing countdown ring (grace period before portal can be entered)
        const p = portalStatus.stabilizeProgress;
        this.portalGlow
          .ellipse(portalIso.x, portalIso.y - 10, 22, 11)
          .fill({ color: 0xf59e0b, alpha: 0.18 + p * 0.14 })
          .stroke({ color: 0xfde68a, width: 1.6, alpha: 0.75 });
        const startA = -Math.PI / 2;
        const endA = startA + Math.PI * 2 * p;
        this.portalGlow
          .arc(portalIso.x, portalIso.y - 10, 16, startA, endA)
          .stroke({ color: 0x38bdf8, width: 3, alpha: 0.95 });
      } else {
        // Unlocked & Ready Exit Portal beacon
        const portalColor = this.activePalette.portalGlow;
        this.portalGlow
          .ellipse(portalIso.x, portalIso.y - 10, 28 * pulse, 14 * pulse)
          .fill({ color: portalColor, alpha: 0.16 })
          .stroke({ color: portalColor, width: 1.5, alpha: 0.6 });
        this.portalGlow
          .ellipse(portalIso.x, portalIso.y - 10, 20 * pulse, 10 * pulse)
          .fill({ color: portalColor, alpha: 0.34 })
          .stroke({ color: 0xf8fafc, width: 2, alpha: 0.9 });
      }
    }

    // Ground telegraphs (enemy slams/novas) & player AoE zones
    this.telegraphGraphics.clear();
    for (const enemy of engine.enemies) {
      if (!enemy.telegraph) continue;
      const tg = enemy.telegraph;
      const tIso = this.projectPos(tg.targetPos.x, tg.targetPos.y);
      const rx = tg.radius * HALF_TILE_W * 1.35;
      const ry = tg.radius * HALF_TILE_H * 1.35;
      const progress = Math.min(1, tg.elapsed / tg.duration);

      // Outer warning ring
      this.telegraphGraphics
        .ellipse(tIso.x, tIso.y - 6, rx, ry)
        .fill({ color: 0xef4444, alpha: 0.14 })
        .stroke({ color: 0xf87171, width: 2, alpha: 0.85 });

      // Inner filling progress ring
      this.telegraphGraphics
        .ellipse(tIso.x, tIso.y - 6, rx * progress, ry * progress)
        .fill({ color: 0xef4444, alpha: 0.34 });
    }

    for (const zone of engine.aoeZones) {
      const zIso = this.projectPos(zone.pos.x, zone.pos.y);
      const progress = Math.min(1, zone.elapsed / zone.duration);
      const rx = zone.radius * HALF_TILE_W * 1.35;
      const ry = zone.radius * HALF_TILE_H * 1.35;

      if (zone.kind === 'delayed') {
        const impactPct = Math.min(1, zone.elapsed / (zone.duration * 0.72));
        this.telegraphGraphics
          .ellipse(zIso.x, zIso.y - 6, rx, ry)
          .fill({ color: zone.color, alpha: zone.triggered ? (1 - progress) * 0.55 : 0.14 })
          .stroke({ color: zone.color, width: 2, alpha: 0.9 });
        if (!zone.triggered) {
          this.telegraphGraphics
            .ellipse(zIso.x, zIso.y - 6, rx * impactPct, ry * impactPct)
            .fill({ color: zone.color, alpha: 0.32 });
        }
      } else if (zone.kind === 'cone' && zone.visualStyle === 'cleave') {
        // Sweeping blade-slash crescent at torso height (-16px)
        const segs = 12;
        const startA = zone.angle - zone.coneHalfAngle;
        const sweepEnd = startA + zone.coneHalfAngle * 2 * Math.min(1, progress * 1.35 + 0.15);
        const outerPts: number[] = [];
        const innerPts: number[] = [];
        for (let s = 0; s <= segs; s++) {
          const a = startA + (s / segs) * (sweepEnd - startA);
          const pOut = tileToIso(
            zone.pos.x + Math.cos(a) * zone.radius,
            zone.pos.y + Math.sin(a) * zone.radius,
          );
          const pIn = tileToIso(
            zone.pos.x + Math.cos(a) * (zone.radius * 0.52),
            zone.pos.y + Math.sin(a) * (zone.radius * 0.52),
          );
          outerPts.push(pOut.x, pOut.y - 16);
          innerPts.unshift(pIn.x, pIn.y - 16);
        }
        const alphaFade = Math.max(0, 1 - progress);
        this.telegraphGraphics
          .poly([...outerPts, ...innerPts])
          .fill({ color: zone.color, alpha: alphaFade * 0.52 })
          .stroke({ color: 0xfef3c7, width: 2.2, alpha: alphaFade * 0.95 });

        // Bright steel leading edge at the current sweep tip
        const tipX = outerPts[outerPts.length - 2];
        const tipY = outerPts[outerPts.length - 1];
        const baseX = innerPts[0];
        const baseY = innerPts[1];
        this.telegraphGraphics
          .moveTo(baseX, baseY)
          .lineTo(tipX, tipY)
          .stroke({ color: 0xffffff, width: 2.6, alpha: alphaFade });
      } else if (zone.kind === 'cone') {
        // Draw isometric slash arc polygon
        const pts: number[] = [zIso.x, zIso.y - 6];
        const segs = 10;
        for (let s = 0; s <= segs; s++) {
          const a = zone.angle - zone.coneHalfAngle + (s / segs) * zone.coneHalfAngle * 2;
          const p = tileToIso(
            zone.pos.x + Math.cos(a) * zone.radius,
            zone.pos.y + Math.sin(a) * zone.radius,
          );
          pts.push(p.x, p.y - 6);
        }
        this.telegraphGraphics
          .poly(pts)
          .fill({ color: zone.color, alpha: (1 - progress) * 0.45 })
          .stroke({ color: 0xfef3c7, width: 2, alpha: (1 - progress) * 0.9 });
      } else {
        // Instant expanding ring
        const expand = 0.35 + progress * 0.65;
        this.telegraphGraphics
          .ellipse(zIso.x, zIso.y - 6, rx * expand, ry * expand)
          .fill({ color: zone.color, alpha: (1 - progress) * 0.28 })
          .stroke({ color: zone.color, width: 3, alpha: (1 - progress) * 0.95 });
      }
    }

    // Projectiles, Brazier Flames & Particles
    this.vfxGraphics.clear();
    for (const b of this.braziers) {
      if (
        Math.abs(b.x - this.cameraIso.x) > screenW * 0.65 ||
        Math.abs(b.y - this.cameraIso.y) > screenH * 0.65
      ) {
        continue;
      }
      const sway = Math.sin(this.elapsed * 9.5 + b.phase) * 1.8;
      const flameH = 12 + Math.sin(this.elapsed * 14 + b.phase * 1.3) * 3;
      const fx = b.x;
      const fy = b.y - 18;
      this.vfxGraphics
        .poly([fx - 5, fy, fx + sway, fy - flameH, fx + 5, fy, fx, fy + 2])
        .fill({ color: glowColor, alpha: 0.9 })
        .poly([fx - 2.6, fy, fx + sway * 0.6, fy - flameH * 0.62, fx + 2.6, fy])
        .fill({ color: 0xfef08a, alpha: 0.95 });
    }
    for (const proj of engine.projectiles) {
      const pIso = this.projectPos(proj.pos.x, proj.pos.y);
      const aheadIso = this.projectPos(
        proj.pos.x + proj.vel.x * 0.05,
        proj.pos.y + proj.vel.y * 0.05,
      );
      const sdx = aheadIso.x - pIso.x;
      const sdy = aheadIso.y - pIso.y;
      const sLen = Math.hypot(sdx, sdy) || 1;
      const ux = sdx / sLen;
      const uy = sdy / sLen;
      const px = -uy;
      const py = ux;

      if (proj.visualStyle === 'arrow') {
        const yOff = -18;
        const tipX = pIso.x + ux * 8;
        const tipY = pIso.y + yOff + uy * 8;
        const tailX = pIso.x - ux * 11;
        const tailY = pIso.y + yOff - uy * 11;

        // Subtle wind trail
        this.vfxGraphics
          .moveTo(tailX - ux * 10, tailY - uy * 10)
          .lineTo(tailX, tailY)
          .stroke({ color: proj.color, width: 1.8, alpha: 0.35 });

        // Wooden arrow shaft
        this.vfxGraphics
          .moveTo(tailX, tailY)
          .lineTo(tipX, tipY)
          .stroke({ color: 0xd9b084, width: 2.2 });

        // Fletching feathers at tail
        this.vfxGraphics
          .moveTo(tailX, tailY)
          .lineTo(tailX - ux * 4 + px * 3.5, tailY - uy * 4 + py * 3.5)
          .moveTo(tailX, tailY)
          .lineTo(tailX - ux * 4 - px * 3.5, tailY - uy * 4 - py * 3.5)
          .stroke({ color: 0x34d399, width: 1.8 });

        // Sharp steel/emerald arrowhead
        this.vfxGraphics
          .poly([
            tipX + ux * 4,
            tipY + uy * 4,
            tipX - ux * 3 + px * 3.2,
            tipY - uy * 3 + py * 3.2,
            tipX - ux * 3 - px * 3.2,
            tipY - uy * 3 - py * 3.2,
          ])
          .fill(0xf8fafc)
          .stroke({ color: proj.color, width: 1.1 });
      } else if (proj.visualStyle === 'firebolt') {
        const yOff = -18;
        const cx = pIso.x;
        const cy = pIso.y + yOff;
        const tailX = cx - ux * 14;
        const tailY = cy - uy * 14;

        // Blazing flame wake
        this.vfxGraphics
          .poly([
            cx + px * 5,
            cy + py * 5,
            tailX - ux * 4,
            tailY - uy * 4,
            cx - px * 5,
            cy - py * 5,
          ])
          .fill({ color: 0xef4444, alpha: 0.72 });

        this.vfxGraphics
          .circle(cx, cy, 6.2)
          .fill({ color: 0xf97316, alpha: 0.85 })
          .circle(cx + ux * 1.5, cy + uy * 1.5, 3.4)
          .fill(0xfef08a);
      } else {
        const tailIso = tileToIso(
          proj.pos.x - proj.vel.x * 0.035,
          proj.pos.y - proj.vel.y * 0.035,
        );

        this.vfxGraphics
          .moveTo(tailIso.x, tailIso.y - 18)
          .lineTo(pIso.x, pIso.y - 18)
          .stroke({ color: proj.color, width: proj.radius > 0.25 ? 5 : 3, alpha: 0.85 });

        this.vfxGraphics
          .circle(pIso.x, pIso.y - 18, proj.radius > 0.25 ? 5.5 : 4)
          .fill(0xffffff)
          .stroke({ color: proj.color, width: 2 });
      }
    }

    if (this.graphicsSettings.combatParticles !== 'off') {
      const step = this.graphicsSettings.combatParticles === 'reduced' ? 2 : 1;
      for (let i = 0; i < engine.particles.length; i += step) {
        const part = engine.particles[i];
        const pIso = this.projectPos(part.pos.x, part.pos.y);
        const alpha = Math.max(0, 1 - part.age / part.maxAge);
        this.vfxGraphics
          .circle(pIso.x, pIso.y - 6 - part.z, part.size * alpha)
          .fill({ color: part.color, alpha });
      }
    }

    // Ground loot beams & PoE-style rarity labels
    const nearestLoot = engine.findNearestLoot(2.4);
    const activeLootIds = new Set<number>();
    for (const loot of engine.groundLoot) {
      activeLootIds.add(loot.id);
      const lIso = this.projectPos(loot.pos.x, loot.pos.y);
      const isHighlighted = nearestLoot?.id === loot.id;

      // Ground sparkle + vertical rarity light beam for Rare / Unique / Currency / Waystone / Fragment
      const beamColor = this.getLootColorHex(loot);
      const showBeam =
        loot.kind === 'currency' ||
        loot.kind === 'waystone' ||
        loot.kind === 'fragment' ||
        loot.item?.rarity === 'rare' ||
        loot.item?.rarity === 'unique';
      if (showBeam) {
        const beamH =
          loot.kind === 'fragment'
            ? 64
            : loot.item?.rarity === 'unique'
              ? 54
              : loot.kind === 'waystone'
                ? 44
                : 34;
        this.vfxGraphics
          .moveTo(lIso.x, lIso.y - 6)
          .lineTo(lIso.x, lIso.y - 6 - beamH)
          .stroke({
            color: beamColor,
            width: loot.kind === 'fragment' || loot.item?.rarity === 'unique' ? 4 : 2.5,
            alpha: 0.5,
          });
      }
      this.vfxGraphics
        .ellipse(lIso.x, lIso.y - 6, 8, 4)
        .fill({ color: beamColor, alpha: 0.45 })
        .stroke({ color: 0xffffff, width: 1, alpha: 0.65 });

      let node = this.lootNodes.get(loot.id);
      if (!node) {
        const container = new Container();
        const bg = new Graphics();
        const textStr =
          loot.kind === 'currency' && loot.currencyId
            ? `${CURRENCY_BY_ID[loot.currencyId].glyph} ${CURRENCY_BY_ID[loot.currencyId].name}`
            : loot.kind === 'waystone' && loot.waystone
              ? `◆ T${loot.waystone.tier} ${loot.waystone.name}`
              : loot.kind === 'fragment' && loot.fragmentId
                ? `${BOSS_FRAGMENTS[loot.fragmentId].glyph} ${BOSS_FRAGMENTS[loot.fragmentId].name}`
                : loot.item?.name ?? 'Item';
        const label = new Text({
          text: textStr,
          style: {
            fontFamily: 'Cinzel, Georgia, serif',
            fontSize: 11,
            fontWeight: '700',
            fill: this.getLootColorCss(loot),
          },
        });
        label.anchor.set(0.5);
        container.addChild(bg);
        container.addChild(label);
        this.textLayer.addChild(container);
        node = { container, bg, label, sig: '' };
        this.lootNodes.set(loot.id, node);
      }

      const lootSig = `${isHighlighted}:${beamColor}`;
      if (node.sig !== lootSig) {
        node.sig = lootSig;
        const padX = 8;
        const padY = 4;
        const bw = node.label.width + padX * 2;
        const bh = node.label.height + padY * 2;
        node.bg.clear();
        node.bg
          .roundRect(-bw / 2, -bh / 2, bw, bh, 4)
          .fill({ color: 0x0b0a0d, alpha: isHighlighted ? 0.96 : 0.86 })
          .stroke({
            color: isHighlighted ? 0xffffff : beamColor,
            width: isHighlighted ? 2 : 1.2,
            alpha: isHighlighted ? 1 : 0.85,
          });
      }

      const bobY = Math.sin(this.elapsed * 3 + loot.id) * 1.5;
      node.container.position.set(lIso.x, lIso.y - 26 + bobY);
    }

    for (const [id, node] of this.lootNodes) {
      if (!activeLootIds.has(id)) {
        this.textLayer.removeChild(node.container);
        node.container.destroy({ children: true });
        this.lootNodes.delete(id);
      }
    }

    // Floating Damage Numbers (pooled Text objects to avoid GC churn during AoE)
    const activeTextIds = new Set<number>();
    if (this.graphicsSettings.floatingDamageNumbers) {
      for (const ft of engine.floatingTexts) {
        activeTextIds.add(ft.id);
        let txt = this.textNodes.get(ft.id);
        if (!txt) {
          txt = this.textPool.pop();
          if (txt) {
            txt.text = ft.text;
            txt.style.fontSize = Math.round(15 * ft.scale);
            txt.style.fill = ft.color;
            txt.visible = true;
          } else {
            txt = new Text({
              text: ft.text,
              style: {
                fontFamily: 'Inter, system-ui, sans-serif',
                fontSize: Math.round(15 * ft.scale),
                fontWeight: '800',
                fill: ft.color,
                stroke: { color: 0x090d16, width: 3 },
              },
            });
            txt.anchor.set(0.5);
            this.textLayer.addChild(txt);
          }
          this.textNodes.set(ft.id, txt);
        }
        const fIso = this.projectPos(ft.pos.x, ft.pos.y);
        const progress = ft.age / ft.maxAge;
        txt.position.set(fIso.x, fIso.y - 38 - progress * 28);
        txt.alpha = progress > 0.65 ? Math.max(0, 1 - (progress - 0.65) / 0.35) : 1;
      }
    }

    for (const [id, txt] of this.textNodes) {
      if (!activeTextIds.has(id)) {
        this.textNodes.delete(id);
        if (this.textPool.length < 48) {
          txt.visible = false;
          this.textPool.push(txt);
        } else {
          this.textLayer.removeChild(txt);
          txt.destroy();
        }
      }
    }

    // Screen-space biome ambient particles (pooled Sprites)
    if (this.graphicsSettings.ambientParticles) {
      this.ambientMotesContainer.visible = true;
      this.renderAmbientMotes(dt, screenW, screenH);
    } else {
      this.ambientMotesContainer.visible = false;
    }
  }

  private renderAmbientMotes(dt: number, screenW: number, screenH: number): void {
    if (screenW <= 0 || screenH <= 0) return;

    const atm = this.activeAtmosphere;
    const colorA =
      atm === 'meadow'
        ? 0xfef08a
        : atm === 'marsh'
          ? 0x2dd4bf
          : atm === 'volcanic'
            ? 0xf97316
            : atm === 'ruins'
              ? 0x94a3b8
              : 0xfbbf24;
    const colorB =
      atm === 'meadow'
        ? 0x86efac
        : atm === 'marsh'
          ? 0x99f6e4
          : atm === 'volcanic'
            ? 0xfde047
            : atm === 'ruins'
              ? 0x5eead4
              : 0xfdba74;
    const vyScale = atm === 'volcanic' ? 1.55 : atm === 'meadow' ? 0.55 : 0.85;

    if (this.ambientMoteSprites.length !== this.ambientMotes.length) {
      const glowTex = getSoftGlowTexture();
      while (this.ambientMoteSprites.length < this.ambientMotes.length) {
        const s = new Sprite(glowTex);
        s.anchor.set(0.5);
        this.ambientMotesContainer.addChild(s);
        this.ambientMoteSprites.push(s);
      }
    }

    for (let i = 0; i < this.ambientMotes.length; i++) {
      const m = this.ambientMotes[i];
      m.x += (m.vx + Math.sin(this.elapsed * m.speed + m.phase) * 0.008) * dt;
      m.y += m.vy * vyScale * dt;
      if (m.y < -0.03) {
        m.y = 1.03;
        m.x = Math.random();
      } else if (m.y > 1.05) {
        m.y = -0.02;
      }
      if (m.x < -0.03) m.x = 1.03;
      else if (m.x > 1.03) m.x = -0.03;

      const twinkle = 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(this.elapsed * m.speed * 1.4 + m.phase));
      const sprite = this.ambientMoteSprites[i];
      sprite.position.set(m.x * screenW, m.y * screenH);
      const sScale = (m.size / 14) * 1.2;
      sprite.scale.set(sScale);
      sprite.tint = i % 3 === 0 ? colorB : colorA;
      sprite.alpha = twinkle * 0.65;
    }
  }

  private getLootColorHex(loot: GroundLoot): number {
    if (loot.kind === 'currency' && loot.currencyId) {
      return CURRENCY_BY_ID[loot.currencyId].hexColor;
    }
    if (loot.kind === 'fragment' && loot.fragmentId) {
      return BOSS_FRAGMENTS[loot.fragmentId].hexColor;
    }
    if (loot.kind === 'waystone') {
      return loot.waystone?.rarity === 'rare' ? 0xc084fc : 0x38bdf8;
    }
    switch (loot.item?.rarity) {
      case 'unique':
        return 0xfb923c;
      case 'rare':
        return 0xfacc15;
      case 'magic':
        return 0x60a5fa;
      default:
        return 0xd1d5db;
    }
  }

  private getLootColorCss(loot: GroundLoot): string {
    if (loot.kind === 'currency' && loot.currencyId) {
      return CURRENCY_BY_ID[loot.currencyId].color;
    }
    if (loot.kind === 'fragment' && loot.fragmentId) {
      return BOSS_FRAGMENTS[loot.fragmentId].color;
    }
    if (loot.kind === 'waystone') {
      return loot.waystone?.rarity === 'rare' ? '#d8b4fe' : '#7dd3fc';
    }
    switch (loot.item?.rarity) {
      case 'unique':
        return '#fb923c';
      case 'rare':
        return '#fde047';
      case 'magic':
        return '#93c5fd';
      default:
        return '#e5e7eb';
    }
  }

  private drawChest(g: Graphics, chest: ChestState, isHovered: boolean): void {
    g.clear();
    const isOrnate = chest.tier === 'ornate';
    const trim = isHovered
      ? 0xfef08a
      : isOrnate
        ? 0xfacc15
        : 0xd99b52;
    const metalBand = chest.opened ? 0x3b3532 : isOrnate ? 0xeab308 : 0x78716c;
    const woodFront = chest.opened ? 0x2b2420 : isOrnate ? 0x6b3818 : 0x613c1f;
    const woodSide = chest.opened ? 0x211b18 : isOrnate ? 0x4a2510 : 0x452914;
    const lidTop = chest.opened ? 0x26201c : isOrnate ? 0x7c431d : 0x704725;
    const outline = isHovered ? 0xfef08a : 0x140f0a;

    // Ground drop shadow
    g.ellipse(0, 5, 25, 12.5).fill({ color: 0x000000, alpha: 0.48 });

    // Unopened aura ring + subtle vertical beacon beam so chests stand out clearly
    if (!chest.opened) {
      const pulse = 0.88 + Math.sin(this.elapsed * 3.8 + chest.id) * 0.12;
      const beamAlpha = isHovered ? 0.2 : isOrnate ? 0.14 : 0.08;
      g.poly([-14, -6, 14, -6, 20, -56, -20, -56]).fill({ color: trim, alpha: beamAlpha });

      g.ellipse(0, 3, (isHovered ? 33 : 29) * pulse, (isHovered ? 16.5 : 14.5) * pulse)
        .fill({ color: trim, alpha: isHovered ? 0.26 : isOrnate ? 0.2 : 0.13 })
        .stroke({
          color: trim,
          width: isHovered ? 2.4 : 1.7,
          alpha: isHovered ? 0.98 : 0.82,
        });
    }

    // Isometric wooden chest base: left (front-facing) face & right (side) face
    g.poly([-20, -2, -2, 8, -2, -11, -20, -21])
      .fill(woodFront)
      .stroke({ color: outline, width: isHovered ? 2.0 : 1.6 });
    g.poly([-2, 8, 20, -2, 20, -21, -2, -11])
      .fill(woodSide)
      .stroke({ color: outline, width: isHovered ? 2.0 : 1.6 });

    // Wood plank horizontal grooves
    g.moveTo(-20, -11).lineTo(-2, -1).lineTo(20, -11).stroke({ color: 0x1b120b, width: 1, alpha: 0.55 });

    // Iron / Gold corner & vertical reinforcing bands on body
    g.poly([-20, -2, -15, 1, -15, -18, -20, -21]).fill(metalBand);
    g.poly([-6, 6, -2, 8, -2, -11, -6, -13]).fill(metalBand);
    g.poly([15, 0, 20, -2, 20, -21, 15, -19]).fill(metalBand);
    // Bottom metal rim
    g.moveTo(-20, -2).lineTo(-2, 8).lineTo(20, -2).stroke({ color: metalBand, width: 2.2 });

    if (chest.opened) {
      // Dark open chest interior cavity
      g.poly([-18, -21, 0, -29, 18, -21, -2, -11])
        .fill(0x120e0c)
        .stroke({ color: 0x3b3532, width: 1.2 });
      // Hinged arched lid swung open behind the chest
      g.poly([-19, -22, -23, -36, -5, -44, 15, -35, 19, -22, 0, -29])
        .fill(lidTop)
        .stroke({ color: 0x140f0a, width: 1.6 });
    } else {
      // Rounded / domed barrel lid (distinctly chest-shaped, not a flat cube!)
      // Front-left arched slope
      g.poly([-21, -20, -16, -29, 2, -20, -2, -11])
        .fill(lidTop)
        .stroke({ color: outline, width: 1.5 });
      // Crown of the arched lid
      g.poly([-16, -29, 5, -36, 20, -28, 2, -20])
        .fill(isOrnate ? 0x925224 : 0x82542c)
        .stroke({ color: outline, width: 1.5 });
      // Right arched end-cap
      g.poly([-2, -11, 2, -20, 20, -28, 21, -20])
        .fill(woodSide)
        .stroke({ color: outline, width: 1.5 });

      // Metal straps curving over the domed lid
      g.poly([-17, -18, -13, -27, -9, -25, -13, -16]).fill(metalBand);
      g.poly([-13, -27, 8, -34, 12, -32, -9, -25]).fill(metalBand);
      g.poly([0, -10, 4, -19, 8, -17, 4, -8]).fill(metalBand);

      // Ornate gold/brass trim along lid lip
      g.moveTo(-21, -20).lineTo(-2, -11).lineTo(21, -20).stroke({ color: trim, width: 2.2 });

      // Prominent front brass/gold lockplate & keyhole clasp
      g.poly([-14, -15, -7, -11, -7, -2, -14, -6])
        .fill(isOrnate ? 0xfacc15 : 0xeab308)
        .stroke({ color: 0x1c140d, width: 1.2 });
      // Keyhole dot (or ruby gem on ornate chests)
      g.circle(-10.5, -8.5, 1.8).fill(isOrnate ? 0xef4444 : 0x1c140d);

      // Subtle rising golden sparkles on unopened chests
      if (this.graphicsSettings.combatParticles === 'full') {
        for (let i = 0; i < 2; i++) {
          const phase = (this.elapsed * 0.9 + chest.id * 0.7 + i * 0.5) % 1;
          const sx = (i === 0 ? -9 : 8) + Math.sin(this.elapsed * 2.5 + i * 3) * 3;
          const sy = -22 - phase * 24;
          const sa = Math.sin(phase * Math.PI) * (isHovered ? 0.95 : 0.75);
          g.circle(sx, sy, isOrnate ? 2.2 : 1.7).fill({ color: 0xfef08a, alpha: sa });
        }
      }
    }
  }

  private drawShrine(g: Graphics, shrine: ShrineState): void {
    g.clear();
    const color =
      shrine.kind === 'haste'
        ? 0x34d399
        : shrine.kind === 'frenzy'
          ? 0xf87171
          : shrine.kind === 'aegis'
            ? 0x60a5fa
            : 0xfacc15;
    const pulse = 0.86 + Math.sin(this.elapsed * 3.8 + shrine.id) * 0.14;
    const bob = shrine.used ? 0 : Math.sin(this.elapsed * 3.2 + shrine.id) * 3;

    g.ellipse(0, 4, 22, 11).fill({ color: 0x000000, alpha: 0.45 });
    if (!shrine.used) {
      g.ellipse(0, 2, 26 * pulse, 13 * pulse)
        .fill({ color, alpha: 0.16 })
        .stroke({ color, width: 1.6, alpha: 0.85 });
    }
    // Stone altar base
    g.poly([-14, 2, 0, 8, 14, 2, 11, -14, 0, -9, -11, -14])
      .fill(0x3f434e)
      .stroke({ color: 0x0b0c10, width: 1.6 });
    // Floating crystal / lantern
    g.poly([0, -40 + bob, 9, -27 + bob, 0, -15 + bob, -9, -27 + bob])
      .fill(shrine.used ? 0x2b2f38 : color)
      .stroke({ color: shrine.used ? 0x475569 : 0xffffff, width: 1.4, alpha: shrine.used ? 0.6 : 0.9 });
  }

  private drawObelisk(g: Graphics, obelisk: ObeliskState): void {
    g.clear();
    const isActive = obelisk.status === 'active';
    const isDone = obelisk.status === 'completed';
    const rarityColor =
      obelisk.rarity === 'unique'
        ? 0xf97316
        : obelisk.rarity === 'rare'
          ? 0xfacc15
          : 0x60a5fa;
    const runeColor = isDone ? 0x94a3b8 : isActive ? 0xef4444 : rarityColor;
    const pulse = 0.85 + Math.sin(this.elapsed * (isActive ? 8.5 : 3.2) + obelisk.id) * 0.18;

    g.ellipse(0, 4, 24, 12).fill({ color: 0x000000, alpha: 0.5 });
    if (!isDone) {
      g.ellipse(0, 2, (isActive ? 36 : 26) * pulse, (isActive ? 18 : 13) * pulse)
        .fill({ color: runeColor, alpha: isActive ? 0.24 : 0.14 })
        .stroke({ color: runeColor, width: isActive ? 2.4 : 1.6, alpha: 0.9 });
    }
    // Jagged dark-obsidian obelisk
    g.poly([-12, 2, 0, 7, 12, 2, 8, -46, 0, -60, -8, -46])
      .fill(0x1f1924)
      .stroke({ color: isDone ? 0x475569 : runeColor, width: 1.8 });
    g.poly([-12, 2, 0, 7, 0, -60, -8, -46]).fill(0x2d2336);
    // Glowing rune sigil
    if (!isDone) {
      g.poly([0, -42, 4.5, -28, 0, -16, -4.5, -28]).fill(runeColor);
    }
  }

  private drawWaypoint(g: Graphics, discovered: boolean): void {
    g.clear();
    const pulse = 0.88 + Math.sin(this.elapsed * 3.0) * 0.12;
    g.ellipse(0, 2, 28, 14).fill({ color: 0x000000, alpha: 0.45 });
    g.ellipse(0, 0, 24, 12)
      .fill(0x283244)
      .stroke({ color: discovered ? 0x38bdf8 : 0x64748b, width: 2 });
    if (discovered) {
      g.ellipse(0, -1, 18 * pulse, 9 * pulse)
        .fill({ color: 0x38bdf8, alpha: 0.28 })
        .stroke({ color: 0xbae6fd, width: 1.6, alpha: 0.9 });
      g.poly([0, -34, 6, -18, 0, -8, -6, -18])
        .fill({ color: 0x38bdf8, alpha: 0.78 })
        .stroke({ color: 0xe0f2fe, width: 1.2 });
    } else {
      g.ellipse(0, -1, 15, 7.5).stroke({ color: 0x475569, width: 1.2, alpha: 0.7 });
    }
  }

  private drawWildlife(g: Graphics, w: WildlifeEntity): void {
    g.clear();
    const dir = Math.cos(w.facingAngle) - Math.sin(w.facingAngle) >= 0 ? 1 : -1;
    if (w.kind === 'sheep') {
      g.ellipse(0, 2, 11, 5.5).fill({ color: 0x000000, alpha: 0.35 });
      g.ellipse(0, -6, 10, 7).fill(0xf1f5f9).stroke({ color: 0x1e293b, width: 1.3 });
      g.circle(dir * 8, -8, 4).fill(0x334155).stroke({ color: 0x0f172a, width: 1.1 });
    } else if (w.kind === 'chicken') {
      g.ellipse(0, 2, 6, 3).fill({ color: 0x000000, alpha: 0.35 });
      g.ellipse(0, -4, 5.5, 4).fill(0xfef3c7).stroke({ color: 0x1e293b, width: 1.1 });
      g.circle(dir * 4, -8, 2.6).fill(0xfef3c7);
      g.circle(dir * 4.5, -10.5, 1.3).fill(0xef4444);
    } else if (w.kind === 'rabbit') {
      g.ellipse(0, 2, 6, 3).fill({ color: 0x000000, alpha: 0.32 });
      g.ellipse(0, -4, 5.5, 3.8).fill(0xcbd5e1).stroke({ color: 0x1e293b, width: 1 });
      g.ellipse(dir * 3, -9, 1.4, 3.5).fill(0xe2e8f0);
    } else if (w.kind === 'frog') {
      g.ellipse(0, 2, 5.5, 2.8).fill({ color: 0x000000, alpha: 0.32 });
      g.ellipse(0, -3, 5, 3.2).fill(0x22c55e).stroke({ color: 0x064e3b, width: 1.1 });
      g.circle(dir * 2.5, -5.5, 1.2).fill(0xfef08a);
    } else {
      // Raven
      g.ellipse(0, 2, 6, 3).fill({ color: 0x000000, alpha: 0.35 });
      g.ellipse(0, -5, 6.5, 3.8).fill(0x1e293b).stroke({ color: 0x020617, width: 1.1 });
      g.poly([dir * 5, -6, dir * 10, -5, dir * 5, -4]).fill(0xf59e0b);
    }
  }

  private drawResourceNode(g: Graphics, node: ResourceNodeState): void {
    g.clear();
    const ready = node.cooldown <= 0;
    const pulse = 0.86 + Math.sin(this.elapsed * 3.4 + node.id) * 0.14;

    if (node.kind === 'fishing') {
      if (!ready) {
        g.ellipse(0, 0, 12, 6).stroke({ color: 0x38bdf8, width: 1, alpha: 0.25 });
        return;
      }
      g.ellipse(0, 0, 18 * pulse, 9 * pulse).stroke({ color: 0x38bdf8, width: 1.6, alpha: 0.78 });
      g.ellipse(0, 0, 10 * pulse, 5 * pulse).stroke({ color: 0xbae6fd, width: 1.2, alpha: 0.85 });
      const glint = Math.sin(this.elapsed * 5 + node.id) * 4;
      g.circle(glint, -2, 2.2).fill(0xe0f2fe);
    } else if (node.kind === 'foraging') {
      g.ellipse(0, 3, 14, 7).fill({ color: 0x000000, alpha: 0.32 });
      const leafCol = ready ? 0x22c55e : 0x334155;
      g.poly([-10, 2, -4, -10, 0, 2]).fill(leafCol).stroke({ color: 0x064e3b, width: 1 });
      g.poly([0, 2, 5, -12, 10, 2]).fill(leafCol).stroke({ color: 0x064e3b, width: 1 });
      if (ready) {
        g.circle(-4, -10, 3 * pulse).fill(0xfef08a);
        g.circle(5, -12, 3 * pulse).fill(0x34d399);
      }
    } else {
      // Mining ore vein
      g.ellipse(0, 3, 16, 8).fill({ color: 0x000000, alpha: 0.4 });
      g.poly([-14, 2, -9, -15, 2, -19, 13, -10, 14, 2, 0, 6])
        .fill(0x475569)
        .stroke({ color: 0x0f172a, width: 1.5 });
      if (ready) {
        g.poly([-6, -8, -1, -13, 3, -9, -2, -5]).fill(0xf59e0b);
        g.poly([4, -6, 9, -8, 8, -2, 3, -2]).fill(0xfde047);
      }
    }
  }
}
