import { Application, Container, Graphics, Sprite, Text } from 'pixi.js';
import {
  ASSET_MANIFEST,
  getLoadedTexture,
  loadManifestSprites,
  type EntityFallbackStyle,
} from '../assets/manifest';
import { CLASS_BY_ID } from '../sim/data/classes';
import { getRegionForMapIndex, type RegionPalette } from '../sim/data/regions';
import type { GameEngine } from '../sim/gameEngine';
import { CURRENCY_BY_ID } from '../sim/items/itemData';
import { BOSS_FRAGMENTS } from '../sim/items/waystones';
import type {
  ChestState,
  EnemyState,
  EquipmentItem,
  EquipSlot,
  GroundLoot,
  SanctuaryStation,
  TileKind,
  Vec2,
  WorldMap,
} from '../sim/types';
import {
  HALF_TILE_H,
  HALF_TILE_W,
  isoDepth,
  isoToTile,
  tileToIso,
} from '../sim/world/iso';
import { isTileWalkable } from '../sim/world/pathfinding';
import { getRegionTextureAtlas } from './terrainTextures';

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
  bodyGraphics: Graphics;
  hpBar: Graphics;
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
  private vfxLayer: Container;
  private textLayer: Container;

  private pathGraphics: Graphics;
  private portalGlow: Graphics;
  private ambientLightGraphics: Graphics;
  private telegraphGraphics: Graphics;
  private vfxGraphics: Graphics;

  private braziers: Array<{ x: number; y: number; phase: number }> = [];
  private stationVisuals: Array<{ station: SanctuaryStation; iso: Vec2 }> = [];
  private stationLabels: Container[] = [];

  private playerContainer: Container;
  private playerRig: Container;
  private playerGearSignature: string | null = null;
  private enemyNodes = new Map<number, EnemyVisualNode>();
  private chestNodes = new Map<number, Graphics>();
  private lootNodes = new Map<number, { container: Container; bg: Graphics; label: Text }>();
  private textNodes = new Map<number, Text>();

  private cameraIso: Vec2 = { x: 0, y: 0 };
  private builtMapId: string | null = null;
  private activePalette: RegionPalette = getRegionForMapIndex(1).region.palette;
  private elapsed = 0;
  private initialized = false;
  private destroyed = false;

  constructor() {
    this.app = new Application();
    this.worldContainer = new Container();
    this.floorLayer = new Container();
    this.overlayLayer = new Container();
    this.entityLayer = new Container();
    this.entityLayer.sortableChildren = true;
    this.vfxLayer = new Container();
    this.textLayer = new Container();

    this.pathGraphics = new Graphics();
    this.portalGlow = new Graphics();
    this.ambientLightGraphics = new Graphics();
    this.telegraphGraphics = new Graphics();
    this.vfxGraphics = new Graphics();
    this.playerContainer = new Container();
    this.playerRig = new Container();
  }

  async init(host: HTMLElement): Promise<HTMLCanvasElement | null> {
    await this.app.init({
      resizeTo: host,
      background: 0x0d1017,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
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
    this.worldContainer.addChild(this.vfxLayer);
    this.worldContainer.addChild(this.textLayer);

    this.overlayLayer.addChild(this.ambientLightGraphics);
    this.overlayLayer.addChild(this.pathGraphics);
    this.overlayLayer.addChild(this.portalGlow);
    this.overlayLayer.addChild(this.telegraphGraphics);
    this.entityLayer.addChild(this.playerContainer);
    this.vfxLayer.addChild(this.vfxGraphics);

    this.app.stage.addChild(this.worldContainer);

    return this.app.canvas;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.initialized) {
      this.app.destroy(true, { children: true });
    }
  }

  screenToTile(clientX: number, clientY: number): Vec2 | null {
    const rect = this.app.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;

    const worldIsoX = localX - this.worldContainer.x;
    const worldIsoY = localY - this.worldContainer.y;
    return isoToTile(worldIsoX, worldIsoY);
  }

  private buildMapVisuals(map: WorldMap): void {
    const { region } = getRegionForMapIndex(map.mapIndex);
    this.activePalette = region.palette;
    this.app.renderer.background.color = this.activePalette.background;
    const atlas = getRegionTextureAtlas(region);

    this.floorLayer.removeChildren();
    for (const child of [...this.entityLayer.children]) {
      if (child !== this.playerContainer) {
        this.entityLayer.removeChild(child);
      }
    }
    this.enemyNodes.clear();
    this.chestNodes.clear();
    this.braziers = [];
    this.stationVisuals = [];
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

    const tileHash = (x: number, y: number) => ((x * 73856093) ^ (y * 19349663)) >>> 0;

    // Pass 1: Recessed hazards (lava/water/abyss) so overhanging floor skirts draw on top
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        if (map.tiles[y][x] !== 'hazard') continue;
        const iso = tileToIso(x + 0.5, y + 0.5);
        const hTex = atlas.hazardVariants[tileHash(x, y) % atlas.hazardVariants.length];
        const sprite = new Sprite(hTex);
        sprite.anchor.set(0.5, 18 / 48);
        sprite.position.set(iso.x, iso.y);
        this.floorLayer.addChild(sprite);
      }
    }

    // Pass 2: Textured ground floor, worn stone path, start/portal dais, & solid structures
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const kind = map.tiles[y][x];
        if (kind === 'void' || kind === 'hazard') continue;

        const iso = tileToIso(x + 0.5, y + 0.5);
        const h = tileHash(x, y);
        const n = map.noise?.[y]?.[x] ?? 0.5;
        const isSolid = kind === 'wall' || kind === 'pillar' || kind === 'blocker';

        // Floor base (honors external ASSET_MANIFEST spriteUrl if present, else procedural atlas)
        const floorAssetId = tileKindToAssetId(isSolid ? 'floor' : kind);
        const overrideTex = getLoadedTexture(floorAssetId);
        let floorSprite: Sprite;
        if (overrideTex) {
          const entry = ASSET_MANIFEST[floorAssetId];
          floorSprite = new Sprite(overrideTex);
          floorSprite.anchor.set(entry.anchor.x, entry.anchor.y);
          if (entry.scale) floorSprite.scale.set(entry.scale);
        } else {
          const tex =
            kind === 'start'
              ? atlas.startTile
              : kind === 'portal'
                ? atlas.portalTile
                : kind === 'path'
                  ? atlas.pathVariants[h % atlas.pathVariants.length]
                  : atlas.floorVariants[h % atlas.floorVariants.length];
          floorSprite = new Sprite(tex);
          floorSprite.anchor.set(0.5, 18 / 48);
          // Subtle organic tonal shading from map noise to break up repetition
          const tone = Math.round(236 + n * 19);
          floorSprite.tint = (tone << 16) | (tone << 8) | tone;
        }
        floorSprite.position.set(iso.x, iso.y);
        this.floorLayer.addChild(floorSprite);

        // Ambient occlusion shadow on walkable floor bordering walls/pillars
        if (isTileWalkable(kind)) {
          const wallNW =
            (y > 0 && (map.tiles[y - 1][x] === 'wall' || map.tiles[y - 1][x] === 'pillar')) ||
            (x > 0 && (map.tiles[y][x - 1] === 'wall' || map.tiles[y][x - 1] === 'pillar'));
          const wallSE =
            (y < map.height - 1 && map.tiles[y + 1][x] === 'wall') ||
            (x < map.width - 1 && map.tiles[y][x + 1] === 'wall');
          if (wallNW || wallSE) {
            const ao = new Sprite(atlas.aoShadow);
            ao.anchor.set(0.5, 0.5);
            ao.position.set(iso.x, iso.y + (wallNW ? -2 : 2));
            ao.alpha = wallNW ? 0.58 : 0.32;
            this.floorLayer.addChild(ao);
          }
        }

        // Depth-sorted organic walls & ruined columns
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
            const pTex = atlas.pillarVariants[h % atlas.pillarVariants.length];
            wallSprite = new Sprite(pTex);
            wallSprite.anchor.set(0.5, 68 / 90);
          } else {
            // Vary wall height organically via noise (outer cliff mass rises taller)
            const tierIdx = n < 0.42 ? 0 : n < 0.64 ? 1 : 2;
            const variants = atlas.wallTiers[tierIdx];
            wallSprite = new Sprite(variants[h % variants.length]);
            wallSprite.anchor.set(0.5, 68 / 90);
            const wTone = Math.round(234 + n * 21);
            wallSprite.tint = (wTone << 16) | (wTone << 8) | wTone;
          }
          wallSprite.position.set(iso.x, iso.y);
          wallSprite.zIndex = isoDepth(x + 0.5, y + 0.5, kind === 'pillar' ? 2 : 0);
          this.entityLayer.addChild(wallSprite);
        }
      }
    }

    // Pass 3: Atmospheric environmental props (ground decals + depth-sorted braziers)
    for (const prop of map.props ?? []) {
      const iso = tileToIso(prop.x, prop.y);
      if (prop.kind === 'brazier') {
        const bSprite = new Sprite(atlas.brazierBase);
        bSprite.anchor.set(0.5, 44 / 56);
        bSprite.position.set(iso.x, iso.y);
        bSprite.zIndex = isoDepth(prop.x, prop.y, 4);
        this.entityLayer.addChild(bSprite);
        this.braziers.push({
          x: iso.x,
          y: iso.y,
          phase: prop.x * 1.7 + prop.y * 2.3,
        });
      } else {
        const list = atlas.decals[prop.kind];
        if (!list || list.length === 0) continue;
        const dSprite = new Sprite(list[prop.variant % list.length]);
        dSprite.anchor.set(0.5, 0.5);
        dSprite.position.set(iso.x, iso.y);
        if (prop.scale) dSprite.scale.set(prop.scale);
        this.floorLayer.addChild(dSprite);
      }
    }

    // Pass 4: Interactive Sanctuary Hub Stations (Waygate, Forge, Ashen Altar)
    for (const station of map.stations ?? []) {
      const iso = tileToIso(station.pos.x, station.pos.y);
      this.stationVisuals.push({ station, iso });

      const g = new Graphics();
      if (station.id === 'waygate') {
        // Ornate stone portal archway
        g.ellipse(0, 4, 28, 14).fill({ color: 0x000000, alpha: 0.45 });
        g.poly([-20, 0, -20, -44, -8, -56, 8, -56, 20, -44, 20, 0, 12, 0, 12, -38, 5, -46, -5, -46, -12, -38, -12, 0])
          .fill(0x3a404f)
          .stroke({ color: 0x8b5cf6, width: 2 });
        g.ellipse(0, -24, 11, 20).fill({ color: 0x8b5cf6, alpha: 0.42 });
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
      const title = new Text({
        text: station.name.toUpperCase(),
        style: {
          fontFamily: 'Cinzel, Georgia, serif',
          fontSize: 11,
          fontWeight: '700',
          fill: '#f5e6c8',
        },
      });
      title.anchor.set(0.5);
      const padX = 10;
      const padY = 4;
      const bw = title.width + padX * 2;
      const bh = title.height + padY * 2;
      bg.roundRect(-bw / 2, -bh / 2, bw, bh, 4)
        .fill({ color: 0x0b0a0d, alpha: 0.9 })
        .stroke({ color: station.color, width: 1.4, alpha: 0.9 });
      container.addChild(bg);
      container.addChild(title);
      container.position.set(iso.x, iso.y - (station.id === 'forge' ? 42 : 68));
      this.textLayer.addChild(container);
      this.stationLabels.push(container);
    }

    this.builtMapId = map.id;
  }

  private rarityColorHex(rarity?: string): number {
    switch (rarity) {
      case 'unique':
        return 0xfb923c;
      case 'rare':
        return 0xfacc15;
      case 'magic':
        return 0x60a5fa;
      default:
        return 0x94a3b8;
    }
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
    classId: string,
    equipped: Record<EquipSlot, EquipmentItem | null>,
  ): void {
    this.playerContainer.removeChildren();
    this.playerRig.removeChildren();

    const cls = CLASS_BY_ID[classId as keyof typeof CLASS_BY_ID];
    const assetId = cls.spriteId;
    const entry = ASSET_MANIFEST[assetId];
    const texture = getLoadedTexture(assetId);

    // Grounded contact shadow (does not flip)
    const shadow = new Graphics();
    shadow.ellipse(0, 3, 17, 8.5).fill({ color: 0x000000, alpha: 0.48 });
    this.playerContainer.addChild(shadow);

    if (texture) {
      const sprite = new Sprite(texture);
      sprite.anchor.set(entry.anchor.x, entry.anchor.y);
      if (entry.scale) sprite.scale.set(entry.scale);
      this.playerRig.addChild(sprite);
      this.playerContainer.addChild(this.playerRig);
      return;
    }

    const style = entry.fallback as EntityFallbackStyle;
    const g = new Graphics();
    const h = style.height + 3;

    const helm = equipped.helmet;
    const body = equipped.body;
    const pants = equipped.pants;
    const gloves = equipped.gloves;
    const boots = equipped.boots;
    const leftHand = equipped.leftHand;
    const rightHand = equipped.rightHand;

    const bodyTrim = body ? this.rarityColorHex(body.rarity) : style.cloakColor;
    const bodyFill =
      body?.rarity === 'unique'
        ? 0x3b1f14
        : body?.rarity === 'rare'
          ? 0x2f2a22
          : style.bodyColor;

    // Subtle feet selection ring
    g.ellipse(0, 1, 18, 9).stroke({ color: style.cloakColor, width: 1.5, alpha: 0.5 });

    // Flowing Cape behind character
    g.poly([-8, -h + 13, -15, -3, -4, -1, 6, -4, 9, -h + 13])
      .fill(style.cloakColor)
      .stroke({ color: 0x0f172a, width: 1.2 });

    // Legs / Greaves
    const legCol = pants ? (pants.rarity === 'unique' ? 0x57331e : 0x3f4654) : 0x252834;
    const legTrim = pants ? this.rarityColorHex(pants.rarity) : 0x475569;
    g.roundRect(-7, -14, 5.5, 11, 2).fill(legCol).stroke({ color: legTrim, width: 1 });
    g.roundRect(1.5, -14, 5.5, 11, 2).fill(legCol).stroke({ color: legTrim, width: 1 });

    // Boots (with fiery ember accent if Cinderstep Treads!)
    const bootCol = boots ? (boots.rarity === 'unique' ? 0x7c2d12 : 0x44392f) : 0x1f1d24;
    const bootTrim = boots ? this.rarityColorHex(boots.rarity) : 0x52525b;
    g.roundRect(-8, -5, 6.5, 5, 2).fill(bootCol).stroke({ color: bootTrim, width: 1.2 });
    g.roundRect(1.5, -5, 6.5, 5, 2).fill(bootCol).stroke({ color: bootTrim, width: 1.2 });
    if (boots?.name === 'Cinderstep Treads') {
      g.ellipse(0, 1, 14, 6).stroke({ color: 0xf97316, width: 1.8, alpha: 0.85 });
    }

    // Armored Torso / Breastplate
    g.poly([-10, -13, -11, -h + 13, 0, -h + 10, 11, -h + 13, 10, -13, 0, -10])
      .fill(bodyFill)
      .stroke({ color: bodyTrim, width: body ? 2.2 : 1.6 });

    // Belt & metallic buckle
    g.rect(-9.5, -16, 19, 3.2).fill(0x1c1917);
    g.rect(-2.5, -16.5, 5, 4.2).fill(0xd97706);

    // Shoulder Pauldrons (more pronounced when body armor is equipped)
    const pauldronR = body ? 6.2 : 4.5;
    g.circle(-11, -h + 14, pauldronR).fill(bodyFill).stroke({ color: bodyTrim, width: 1.6 });
    g.circle(11, -h + 14, pauldronR).fill(bodyFill).stroke({ color: bodyTrim, width: 1.6 });

    // Unique chestplate glowing core sigil
    if (body?.rarity === 'unique') {
      g.poly([0, -h + 16, 4, -h + 21, 0, -h + 26, -4, -h + 21]).fill(0xfacc15);
    }

    // Arms & Gauntlets (Gloves)
    const gloveCol = gloves ? this.rarityColorHex(gloves.rarity) : 0x78716c;
    g.circle(-12, -h + 23, 3.5).fill(gloveCol).stroke({ color: 0x0f172a, width: 1 });
    g.circle(12, -h + 23, 3.5).fill(gloveCol).stroke({ color: 0x0f172a, width: 1 });

    // Head & Helmet / Crown
    g.circle(0, -h + 4, 7.5)
      .fill(style.headColor)
      .stroke({ color: 0x0f172a, width: 1.5 });

    // Glowing determined eyes (facing right by default; rig flips horizontally)
    g.rect(1, -h + 2.5, 2.2, 1.8).fill(0x0f172a);
    g.rect(4.2, -h + 2.5, 2.2, 1.8).fill(0x0f172a);

    if (helm) {
      const hTrim = this.rarityColorHex(helm.rarity);
      const isCrown = helm.name.includes('Crown') || helm.iconGlyph === '👑';
      if (isCrown) {
        g.poly([-7.5, -h + 1, -6, -h - 8, -2, -h - 3, 0, -h - 10, 2, -h - 3, 6, -h - 8, 7.5, -h + 1])
          .fill(helm.name.includes('Frost') ? 0x38bdf8 : 0xfacc15)
          .stroke({ color: 0x0f172a, width: 1.2 });
      } else {
        // Armored visor helm + plume
        g.arc(0, -h + 3, 8.2, Math.PI, 0)
          .lineTo(8.2, -h + 5)
          .lineTo(-8.2, -h + 5)
          .closePath()
          .fill(0x3f4554)
          .stroke({ color: hTrim, width: 1.8 });
        g.poly([-2, -h - 4, 0, -h - 11, 3, -h - 4]).fill(hTrim);
      }
    } else {
      // Class hood / crest
      g.poly([-7, -h + 1, 0, -h - 7, 7, -h + 1]).fill(style.cloakColor);
    }

    // === LEFT-HAND WEAPON (Rendered in front/right hand visually) ===
    if (leftHand) {
      const wTrim = this.rarityColorHex(leftHand.rarity);
      const enhGlow = leftHand.enhancementLevel >= 3;
      const bt = leftHand.baseType.toLowerCase();
      const isBow = bt.includes('bow') || leftHand.iconGlyph === '🏹';
      const isStaff = bt.includes('staff') || bt.includes('wand') || leftHand.iconGlyph === '🪄';

      if (isBow) {
        // Curved recurve bow + taut string + glowing arrow
        if (enhGlow) {
          g.moveTo(14, -h + 6).quadraticCurveTo(25, -h + 22, 14, -h + 38)
            .stroke({ color: 0xfacc15, width: 6, alpha: 0.35 });
        }
        g.moveTo(13, -h + 7)
          .quadraticCurveTo(23, -h + 22, 13, -h + 37)
          .stroke({ color: leftHand.rarity === 'unique' ? 0xf97316 : 0xb45309, width: 3 });
        g.moveTo(13, -h + 7).lineTo(13, -h + 37).stroke({ color: 0xe2e8f0, width: 1, alpha: 0.7 });
        g.moveTo(10, -h + 22).lineTo(24, -h + 22).stroke({ color: wTrim, width: 1.8 });
      } else if (isStaff) {
        // Arcane staff with glowing crystal orb
        g.moveTo(13, -2).lineTo(17, -h - 4).stroke({ color: 0x78350f, width: 3 });
        if (enhGlow) {
          g.circle(17, -h - 6, 7.5).fill({ color: 0xfacc15, alpha: 0.3 });
        }
        g.circle(17, -h - 6, 4.5).fill(wTrim).stroke({ color: 0xffffff, width: 1.2 });
      } else {
        // Gleaming sword / blade held angled upward
        if (enhGlow) {
          g.moveTo(13, -h + 22).lineTo(24, -h - 2).stroke({ color: 0xfacc15, width: 7, alpha: 0.32 });
        }
        g.moveTo(12, -h + 23).lineTo(23, -h - 2).stroke({ color: 0xe2e8f0, width: 3.5 });
        g.moveTo(12, -h + 23).lineTo(23, -h - 2).stroke({ color: wTrim, width: 1.4 });
        g.moveTo(9, -h + 19).lineTo(17, -h + 23).stroke({ color: 0xd97706, width: 2.8 });
      }
    }

    // === RIGHT-HAND OFFHAND (Shield, Arcane Focus, or Offhand Blade) ===
    if (rightHand) {
      const oTrim = this.rarityColorHex(rightHand.rarity);
      const bt = rightHand.baseType.toLowerCase();
      const isFocus = bt.includes('focus') || rightHand.iconGlyph === '🔮';
      const isOffWeapon = rightHand.isWeapon && !isFocus;

      if (isFocus) {
        // Floating glowing arcane focus orb
        g.circle(-16, -h + 19, 6.5).fill({ color: oTrim, alpha: 0.28 });
        g.circle(-16, -h + 19, 4).fill(0x38bdf8).stroke({ color: oTrim, width: 1.6 });
      } else if (isOffWeapon) {
        g.moveTo(-13, -h + 23).lineTo(-22, -h + 4).stroke({ color: 0xe2e8f0, width: 2.8 });
        g.moveTo(-10, -h + 20).lineTo(-16, -h + 23).stroke({ color: oTrim, width: 2.2 });
      } else {
        // Kite Shield on off-hand arm
        g.poly([-19, -h + 14, -9, -h + 14, -10, -h + 27, -14, -h + 33, -18, -h + 27])
          .fill(0x2d323e)
          .stroke({ color: oTrim, width: 2.2 });
        g.circle(-14, -h + 22, 2.5).fill(oTrim);
      }
    }

    this.playerRig.addChild(g);
    this.playerContainer.addChild(this.playerRig);
  }

  private getOrCreateEnemyNode(enemy: EnemyState): EnemyVisualNode {
    const existing = this.enemyNodes.get(enemy.id);
    if (existing) return existing;

    const container = new Container();
    const shadow = new Graphics();
    const scale = enemy.tier === 'rare' ? 1.28 : enemy.tier === 'magic' ? 1.08 : 1.0;
    shadow.ellipse(0, 2, 15 * scale, 7.5 * scale).fill({ color: 0x000000, alpha: 0.45 });
    container.addChild(shadow);

    const bodyGraphics = new Graphics();
    container.addChild(bodyGraphics);

    const hpBar = new Graphics();
    container.addChild(hpBar);

    this.entityLayer.addChild(container);
    const node: EnemyVisualNode = { container, bodyGraphics, hpBar };
    this.enemyNodes.set(enemy.id, node);
    return node;
  }

  private drawEnemyBody(node: EnemyVisualNode, enemy: EnemyState): void {
    const entry = ASSET_MANIFEST[enemy.spriteId] ?? ASSET_MANIFEST['enemy.shambler'];
    const style = entry.fallback as EntityFallbackStyle;
    const isBoss = enemy.tier === 'boss';
    const scale = isBoss ? 1.45 : enemy.tier === 'rare' ? 1.28 : enemy.tier === 'magic' ? 1.08 : 1.0;
    const h = style.height * (isBoss ? 1.15 : scale);
    const w = (isBoss ? 17 : enemy.archetype === 'brute' ? 14 : 10) * (isBoss ? 1.15 : scale);

    const tierColor = isBoss
      ? 0xf97316
      : enemy.tier === 'rare'
        ? 0xfacc15
        : enemy.tier === 'magic'
          ? 0x60a5fa
          : 0x64748b;

    const g = node.bodyGraphics;
    g.clear();

    // Tier aura ring
    if (isBoss) {
      const pulse = 1 + Math.sin(this.elapsed * 4.5) * 0.1;
      g.ellipse(0, 0, 30 * pulse, 15 * pulse)
        .fill({ color: 0xdc2626, alpha: 0.22 })
        .stroke({ color: 0xfacc15, width: 2.5, alpha: 0.95 });
    } else if (enemy.tier === 'rare') {
      const pulse = 1 + Math.sin(this.elapsed * 5) * 0.08;
      g.ellipse(0, 0, 22 * scale * pulse, 11 * scale * pulse)
        .fill({ color: 0xfacc15, alpha: 0.14 })
        .stroke({ color: 0xfacc15, width: 2, alpha: 0.85 });
    } else if (enemy.tier === 'magic') {
      g.ellipse(0, 0, 18 * scale, 9 * scale)
        .stroke({ color: 0x60a5fa, width: 1.5, alpha: 0.7 });
    }

    const isFlash = enemy.hitFlashTimer > 0;
    const isChilled = enemy.chillTimer > 0;
    const fillCol = isFlash ? 0xffffff : isChilled ? 0x38bdf8 : style.bodyColor;
    const trimCol = isFlash ? 0xffffff : enemy.tier === 'normal' ? style.cloakColor : tierColor;

    // Isometric screen-X facing direction (+1 right, -1 left)
    const faceDir = Math.cos(enemy.facingAngle) - Math.sin(enemy.facingAngle) >= 0 ? 1 : -1;

    if (isBoss) {
      // === TOWERING BOSS / ASHEN SOVEREIGN ===
      // Sweeping dark royal cloak
      g.poly([-w * 1.15 * faceDir, -3, -w * 0.7 * faceDir, -h + 12, w * 0.65 * faceDir, -h + 12, w * 0.9 * faceDir, -4])
        .fill(isFlash ? 0xffffff : 0x3b0d14);

      // Armored legs & greaves
      g.roundRect(-w * 0.45, -14, w * 0.36, 13, 2).fill(0x1f1418).stroke({ color: trimCol, width: 1.4 });
      g.roundRect(w * 0.1, -14, w * 0.36, 13, 2).fill(0x1f1418).stroke({ color: trimCol, width: 1.4 });

      // Heavy spiked torso & glowing chest core
      g.poly([-w * 0.9, -12, -w, -h + 14, 0, -h + 9, w, -h + 14, w * 0.9, -12, 0, -9])
        .fill(fillCol)
        .stroke({ color: trimCol, width: 2.8 });
      g.poly([0, -h + 18, 6, -h + 25, 0, -h + 32, -6, -h + 25]).fill(0xf97316);

      // Spiked obsidian pauldrons
      g.poly([-w * 1.25, -h + 12, -w * 0.75, -h + 5, -w * 0.45, -h + 18]).fill(fillCol).stroke({ color: 0xfacc15, width: 1.8 });
      g.poly([w * 1.25, -h + 12, w * 0.75, -h + 5, w * 0.45, -h + 18]).fill(fillCol).stroke({ color: 0xfacc15, width: 1.8 });

      // Massive flaming greatsword
      g.moveTo(w * 0.85 * faceDir, -h + 24)
        .lineTo(w * 1.65 * faceDir, -h - 14)
        .stroke({ color: 0xf97316, width: 6, alpha: 0.4 });
      g.moveTo(w * 0.85 * faceDir, -h + 24)
        .lineTo(w * 1.65 * faceDir, -h - 14)
        .stroke({ color: 0xfef08a, width: 3 });

      // Crowned dark helm + glowing eyes
      g.circle(0, -h + 3, 10.5).fill(isFlash ? 0xffffff : 0x1e1b22).stroke({ color: 0xfacc15, width: 2 });
      g.rect(2 * faceDir - 1, -h + 1, 3, 2.2).fill(0xf97316);
      g.rect(6 * faceDir - 1, -h + 1, 3, 2.2).fill(0xf97316);
      g.poly([-11, -h - 4, -6, -h - 17, 0, -h - 8, 6, -h - 17, 11, -h - 4])
        .fill(0xfacc15)
        .stroke({ color: 0x7f1d1d, width: 1.4 });
    } else if (enemy.archetype === 'brute') {
      // === STONEBOUND BRUTE (Hulking Juggernaut + Two-Handed Maul) ===
      g.roundRect(-w * 0.5, -12, w * 0.4, 11, 2).fill(0x261f1b).stroke({ color: trimCol, width: 1.2 });
      g.roundRect(w * 0.1, -12, w * 0.4, 11, 2).fill(0x261f1b).stroke({ color: trimCol, width: 1.2 });
      g.poly([-w, -10, -w * 1.05, -h + 12, 0, -h + 7, w * 1.05, -h + 12, w, -10])
        .fill(fillCol)
        .stroke({ color: trimCol, width: 2.2 });
      // Broad armored pauldrons
      g.circle(-w * 0.95, -h + 13, 6.5 * scale).fill(fillCol).stroke({ color: trimCol, width: 1.6 });
      g.circle(w * 0.95, -h + 13, 6.5 * scale).fill(fillCol).stroke({ color: trimCol, width: 1.6 });
      // Heavy iron warhammer
      g.moveTo(w * 0.8 * faceDir, -h + 22).lineTo(w * 1.35 * faceDir, -h - 2).stroke({ color: 0x78350f, width: 3.2 });
      g.roundRect(w * 1.15 * faceDir - 6, -h - 8, 12, 8, 2).fill(0x52525b).stroke({ color: trimCol, width: 1.4 });
      // Horned helm
      g.circle(0, -h + 3, 8 * scale).fill(isFlash ? 0xffffff : style.headColor).stroke({ color: 0x0f172a, width: 1.5 });
      g.poly([-8, -h + 1, -13, -h - 8, -5, -h - 2]).fill(0xd6d3d1);
      g.poly([8, -h + 1, 13, -h - 8, 5, -h - 2]).fill(0xd6d3d1);
      g.rect(2 * faceDir - 1, -h + 1.5, 2.5, 2).fill(0xf59e0b);
    } else if (enemy.archetype === 'archer') {
      // === CINDER ARCHER (Hooded Cultist + Drawn Curved Bow) ===
      // Tattered crimson cloak
      g.poly([-w * 0.9, -2, -w * 0.75, -h + 11, 0, -h + 7, w * 0.75, -h + 11, w * 0.9, -2])
        .fill(fillCol)
        .stroke({ color: trimCol, width: 1.8 });
      // Hooded head with shadowed face & glowing eyes
      g.poly([-7.5 * scale, -h + 8, 0, -h - 7 * scale, 7.5 * scale, -h + 8])
        .fill(isFlash ? 0xffffff : style.cloakColor)
        .stroke({ color: 0x0f172a, width: 1.4 });
      g.circle(0, -h + 3, 5.2 * scale).fill(0x111827);
      g.rect(1.5 * faceDir - 1, -h + 2, 2.2, 1.8).fill(0xfca5a5);
      // Drawn recurve bow & glowing arrow
      g.moveTo(w * 0.9 * faceDir, -h + 7)
        .quadraticCurveTo(w * 1.65 * faceDir, -h + 17, w * 0.9 * faceDir, -h + 27)
        .stroke({ color: 0xb45309, width: 2.5 });
      g.moveTo(w * 0.6 * faceDir, -h + 17)
        .lineTo(w * 1.7 * faceDir, -h + 17)
        .stroke({ color: 0xf87171, width: 1.6 });
    } else {
      // === ASHEN SHAMBLER (Hunched Undead Warrior + Rusty Cleaver) ===
      g.roundRect(-5, -10, 4, 9, 1.5).fill(0x1f2430);
      g.roundRect(1, -10, 4, 9, 1.5).fill(0x1f2430);
      // Hunched ragged shroud & rib plates
      g.poly([-w * 0.9, -8, -w * 0.8, -h + 11, 0, -h + 7, w * 0.85, -h + 12, w * 0.8, -8])
        .fill(fillCol)
        .stroke({ color: trimCol, width: 1.8 });
      g.moveTo(-4, -h + 15).lineTo(4, -h + 15).stroke({ color: 0x9ca3af, width: 1.2, alpha: 0.6 });
      g.moveTo(-4, -h + 19).lineTo(4, -h + 19).stroke({ color: 0x9ca3af, width: 1.2, alpha: 0.6 });
      // Rusty jagged cleaver
      g.poly([
        w * 0.8 * faceDir, -h + 20,
        w * 1.55 * faceDir, -h + 11,
        w * 1.35 * faceDir, -h + 21,
      ])
        .fill(0x9ca3af)
        .stroke({ color: 0x374151, width: 1.2 });
      // Skull-like head & red eyes
      g.circle(1.5 * faceDir, -h + 3, 6.2 * scale)
        .fill(isFlash ? 0xffffff : style.headColor)
        .stroke({ color: 0x0f172a, width: 1.4 });
      g.rect(3 * faceDir - 1, -h + 1.8, 2.2, 1.8).fill(0xef4444);
    }

    // Burning ember indicator
    if (enemy.burnTimer > 0) {
      g.circle(0, -h * 0.5, 4).fill({ color: 0xf97316, alpha: 0.85 });
    }

    // Overhead HP bar (always for Boss/Rare/Magic, or when damaged)
    const hpG = node.hpBar;
    hpG.clear();
    if (enemy.tier !== 'normal' || enemy.hp < enemy.maxHp) {
      const barW = isBoss ? 68 : enemy.tier === 'rare' ? 46 : 32;
      const barH = isBoss ? 7 : enemy.tier === 'rare' ? 6 : 4;
      const topY = -h - (isBoss ? 24 : 16);
      const pct = Math.max(0, Math.min(1, enemy.hp / enemy.maxHp));
      hpG.rect(-barW / 2 - 1, topY - 1, barW + 2, barH + 2).fill({ color: 0x090d16, alpha: 0.85 });
      hpG.rect(-barW / 2, topY, barW * pct, barH).fill(
        isBoss ? 0xf97316 : enemy.tier === 'rare' ? 0xfacc15 : enemy.tier === 'magic' ? 0x60a5fa : 0xef4444,
      );
    }
  }

  render(engine: GameEngine, dt: number): void {
    this.elapsed += dt;

    if (this.builtMapId !== engine.map.id) {
      this.buildMapVisuals(engine.map);
      const startIso = tileToIso(engine.player.pos.x, engine.player.pos.y);
      this.cameraIso = { ...startIso };
    }

    const gearSig = this.computeGearSignature(engine.player.classId, engine.equipped);
    if (this.playerGearSignature !== gearSig) {
      this.rebuildPlayerVisual(engine.player.classId, engine.equipped);
      this.playerGearSignature = gearSig;
    }

    // Flip player rig horizontally based on isometric screen-space facing
    const playerScreenDir =
      Math.cos(engine.player.facingAngle) - Math.sin(engine.player.facingAngle);
    this.playerRig.scale.x = playerScreenDir >= 0 ? 1 : -1;

    // Update player position, hit flash, & depth sorting
    const playerIso = tileToIso(engine.player.pos.x, engine.player.pos.y);
    const moving = Math.hypot(engine.player.vel.x, engine.player.vel.y) > 0.2;
    const bob = moving ? Math.abs(Math.sin(this.elapsed * 14)) * 3.5 : 0;

    this.playerContainer.visible = !engine.player.isDead;
    this.playerContainer.alpha = engine.player.hitFlashTimer > 0 ? 0.55 : 1.0;
    this.playerContainer.position.set(playerIso.x, playerIso.y - 6 - bob);
    this.playerContainer.zIndex = isoDepth(engine.player.pos.x, engine.player.pos.y, 10);

    // Smooth camera follow + screen shake
    const lerp = 1 - Math.exp(-8.5 * Math.min(dt, 0.05));
    this.cameraIso.x += (playerIso.x - this.cameraIso.x) * lerp;
    this.cameraIso.y += (playerIso.y - this.cameraIso.y) * lerp;

    const shakeMag = engine.screenShake * 10;
    const shakeX = shakeMag > 0.1 ? (Math.random() - 0.5) * shakeMag : 0;
    const shakeY = shakeMag > 0.1 ? (Math.random() - 0.5) * shakeMag : 0;

    const screenW = this.app.screen.width;
    const screenH = this.app.screen.height;
    this.worldContainer.position.set(
      Math.round(screenW / 2 - this.cameraIso.x + shakeX),
      Math.round(screenH / 2 - this.cameraIso.y + shakeY),
    );

    // Sync treasure chests
    const activeChestIds = new Set<number>();
    for (const chest of engine.chests) {
      activeChestIds.add(chest.id);
      let g = this.chestNodes.get(chest.id);
      if (!g) {
        g = new Graphics();
        this.entityLayer.addChild(g);
        this.chestNodes.set(chest.id, g);
      }
      const cIso = tileToIso(chest.pos.x, chest.pos.y);
      g.position.set(cIso.x, cIso.y - 6);
      g.zIndex = isoDepth(chest.pos.x, chest.pos.y, 6);
      this.drawChest(g, chest);
    }
    for (const [id, g] of this.chestNodes) {
      if (!activeChestIds.has(id)) {
        this.entityLayer.removeChild(g);
        g.destroy();
        this.chestNodes.delete(id);
      }
    }

    // Sync enemy visuals
    const aliveIds = new Set<number>();
    for (const enemy of engine.enemies) {
      aliveIds.add(enemy.id);
      const node = this.getOrCreateEnemyNode(enemy);
      const eIso = tileToIso(enemy.pos.x, enemy.pos.y);
      const eMoving = Math.hypot(enemy.vel.x, enemy.vel.y) > 0.2;
      const eBob = eMoving ? Math.abs(Math.sin(this.elapsed * 11 + enemy.id)) * 2.5 : 0;
      node.container.position.set(eIso.x, eIso.y - 6 - eBob);
      node.container.zIndex = isoDepth(enemy.pos.x, enemy.pos.y, 10);
      this.drawEnemyBody(node, enemy);
    }

    for (const [id, node] of this.enemyNodes) {
      if (!aliveIds.has(id)) {
        this.entityLayer.removeChild(node.container);
        node.container.destroy({ children: true });
        this.enemyNodes.delete(id);
      }
    }

    // Flickering warm brazier light pools on the ground
    this.ambientLightGraphics.clear();
    const glowColor = this.activePalette.brazierGlow;
    for (const b of this.braziers) {
      // Quick screen-bounds cull
      if (
        Math.abs(b.x - this.cameraIso.x) > screenW * 0.65 ||
        Math.abs(b.y - this.cameraIso.y) > screenH * 0.65
      ) {
        continue;
      }
      const flicker =
        0.92 +
        Math.sin(this.elapsed * 7.5 + b.phase) * 0.05 +
        Math.sin(this.elapsed * 13.2 + b.phase * 1.7) * 0.03;
      this.ambientLightGraphics
        .ellipse(b.x, b.y, 74 * flicker, 37 * flicker)
        .fill({ color: glowColor, alpha: 0.09 })
        .ellipse(b.x, b.y, 38 * flicker, 19 * flicker)
        .fill({ color: glowColor, alpha: 0.13 });
    }

    // Draw click-to-move path + click ripple
    this.pathGraphics.clear();
    if (engine.player.path.length > 0) {
      this.pathGraphics.moveTo(playerIso.x, playerIso.y - 6);
      for (const wp of engine.player.path) {
        const p = tileToIso(wp.x, wp.y);
        this.pathGraphics.lineTo(p.x, p.y - 6);
      }
      this.pathGraphics.stroke({ color: 0x34d399, width: 2, alpha: 0.45 });

      const last = engine.player.path[engine.player.path.length - 1];
      const lastIso = tileToIso(last.x, last.y);
      this.pathGraphics
        .ellipse(lastIso.x, lastIso.y - 6, 10, 5)
        .stroke({ color: 0x6ee7b7, width: 2, alpha: 0.8 });
    }

    if (engine.clickRipplePos && engine.clickRippleAge < 1) {
      const rIso = tileToIso(engine.clickRipplePos.x, engine.clickRipplePos.y);
      const scale = 0.4 + engine.clickRippleAge * 1.4;
      const alpha = (1 - engine.clickRippleAge) * 0.85;
      this.pathGraphics
        .ellipse(rIso.x, rIso.y - 6, 14 * scale, 7 * scale)
        .stroke({ color: 0xa7f3d0, width: 2, alpha });
    }

    // Animated NW Exit Portal beacon OR Sanctuary station pulsing rings
    this.portalGlow.clear();
    if (engine.map.mode === 'sanctuary') {
      const pulse = 0.85 + Math.sin(this.elapsed * 3.2) * 0.15;
      for (const sv of this.stationVisuals) {
        this.portalGlow
          .ellipse(sv.iso.x, sv.iso.y + 2, 34 * pulse, 17 * pulse)
          .fill({ color: sv.station.color, alpha: 0.14 })
          .stroke({ color: sv.station.color, width: 1.8, alpha: 0.72 });
      }
    } else {
      const portalIso = tileToIso(engine.map.exitTile.x + 0.5, engine.map.exitTile.y + 0.5);
      const pulse = 0.75 + Math.sin(this.elapsed * 3.5) * 0.25;
      const portalColor = this.activePalette.portalGlow;
      this.portalGlow
        .ellipse(portalIso.x, portalIso.y - 10, 20 * pulse, 10 * pulse)
        .fill({ color: portalColor, alpha: 0.3 })
        .stroke({ color: 0xf8fafc, width: 2, alpha: 0.85 });
    }

    // Ground telegraphs (enemy slams/novas) & player AoE zones
    this.telegraphGraphics.clear();
    for (const enemy of engine.enemies) {
      if (!enemy.telegraph) continue;
      const tg = enemy.telegraph;
      const tIso = tileToIso(tg.targetPos.x, tg.targetPos.y);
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
      const zIso = tileToIso(zone.pos.x, zone.pos.y);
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
      const pIso = tileToIso(proj.pos.x, proj.pos.y);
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

    for (const part of engine.particles) {
      const pIso = tileToIso(part.pos.x, part.pos.y);
      const alpha = Math.max(0, 1 - part.age / part.maxAge);
      this.vfxGraphics
        .circle(pIso.x, pIso.y - 6 - part.z, part.size * alpha)
        .fill({ color: part.color, alpha });
    }

    // Ground loot beams & PoE-style rarity labels
    const nearestLoot = engine.findNearestLoot(2.4);
    const activeLootIds = new Set<number>();
    for (const loot of engine.groundLoot) {
      activeLootIds.add(loot.id);
      const lIso = tileToIso(loot.pos.x, loot.pos.y);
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
        node = { container, bg, label };
        this.lootNodes.set(loot.id, node);
      }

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

    // Floating Damage Numbers
    const activeTextIds = new Set<number>();
    for (const ft of engine.floatingTexts) {
      activeTextIds.add(ft.id);
      let txt = this.textNodes.get(ft.id);
      if (!txt) {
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
        this.textNodes.set(ft.id, txt);
      }
      const fIso = tileToIso(ft.pos.x, ft.pos.y);
      const progress = ft.age / ft.maxAge;
      txt.position.set(fIso.x, fIso.y - 38 - progress * 28);
      txt.alpha = progress > 0.65 ? Math.max(0, 1 - (progress - 0.65) / 0.35) : 1;
    }

    for (const [id, txt] of this.textNodes) {
      if (!activeTextIds.has(id)) {
        this.textLayer.removeChild(txt);
        txt.destroy();
        this.textNodes.delete(id);
      }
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

  private drawChest(g: Graphics, chest: ChestState): void {
    g.clear();
    const isOrnate = chest.tier === 'ornate';
    const trim = isOrnate ? 0xfacc15 : 0xc08457;
    const body = chest.opened ? 0x262220 : isOrnate ? 0x5c3a16 : 0x472d18;

    // Ground shadow
    g.ellipse(0, 3, 15, 7.5).fill({ color: 0x000000, alpha: 0.45 });

    // Golden aura on unopened chests
    if (!chest.opened) {
      const pulse = 0.85 + Math.sin(this.elapsed * 4 + chest.id) * 0.15;
      g.ellipse(0, 1, 19 * pulse, 9.5 * pulse)
        .fill({ color: trim, alpha: isOrnate ? 0.18 : 0.1 })
        .stroke({ color: trim, width: 1.5, alpha: 0.75 });
    }

    // Isometric chest base
    g.poly([-12, -4, 0, 2, 12, -4, 12, -14, 0, -8, -12, -14])
      .fill(body)
      .stroke({ color: trim, width: 1.8 });

    // Lid (raised slightly if opened)
    const lidOffset = chest.opened ? -6 : 0;
    g.poly([-12, -14 + lidOffset, 0, -20 + lidOffset, 12, -14 + lidOffset, 0, -8 + lidOffset])
      .fill(chest.opened ? 0x1a1715 : trim)
      .stroke({ color: 0x1c140d, width: 1.2 });
  }
}
