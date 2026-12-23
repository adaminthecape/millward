import { Application, Container, Graphics, Sprite } from 'pixi.js';
import {
  ASSET_MANIFEST,
  getLoadedTexture,
  loadManifestSprites,
  type EntityFallbackStyle,
  type TileFallbackStyle,
} from '../assets/manifest';
import { CLASS_BY_ID } from '../sim/data/classes';
import type { GameEngine } from '../sim/gameEngine';
import type { TileKind, Vec2, WorldMap } from '../sim/types';
import {
  HALF_TILE_H,
  HALF_TILE_W,
  isoDepth,
  isoToTile,
  tileToIso,
} from '../sim/world/iso';

function tileKindToAssetId(kind: TileKind): string {
  switch (kind) {
    case 'wall':
      return 'ashen.wall';
    case 'pillar':
      return 'ashen.pillar';
    case 'start':
      return 'ashen.start';
    case 'portal':
      return 'ashen.portal';
    default:
      return 'ashen.floor';
  }
}

/**
 * PixiJS v8 2:1 Isometric Renderer:
 * - Renders floor tiles on a flat layer and extruded walls/pillars + player on a depth-sorted layer.
 * - Supports seamless sprite overrides via ASSET_MANIFEST with crisp procedural fallbacks.
 */
export class IsoRenderer {
  private app: Application;
  private worldContainer: Container;
  private floorLayer: Container;
  private overlayLayer: Container;
  private entityLayer: Container;

  private pathGraphics: Graphics;
  private portalGlow: Graphics;
  private playerContainer: Container;
  private playerVisualClassId: string | null = null;

  private cameraIso: Vec2 = { x: 0, y: 0 };
  private builtMapId: string | null = null;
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

    this.pathGraphics = new Graphics();
    this.portalGlow = new Graphics();
    this.playerContainer = new Container();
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

    this.overlayLayer.addChild(this.pathGraphics);
    this.overlayLayer.addChild(this.portalGlow);
    this.entityLayer.addChild(this.playerContainer);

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

  /** Convert client viewport coordinates into logical tile coordinates */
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
    this.floorLayer.removeChildren();
    // Keep playerContainer, clear old walls/pillars
    for (const child of [...this.entityLayer.children]) {
      if (child !== this.playerContainer) {
        this.entityLayer.removeChild(child);
      }
    }

    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const kind = map.tiles[y][x];
        if (kind === 'void') continue;

        const iso = tileToIso(x + 0.5, y + 0.5);

        // Always draw floor underneath walls/pillars too for clean seams
        const floorEntry = ASSET_MANIFEST[tileKindToAssetId(
          kind === 'wall' || kind === 'pillar' ? 'floor' : kind,
        )];
        const floorSprite = this.createTileDisplay(floorEntry.id, x, y);
        floorSprite.position.set(iso.x, iso.y);
        this.floorLayer.addChild(floorSprite);

        if (kind === 'wall' || kind === 'pillar') {
          const wallAssetId = tileKindToAssetId(kind);
          const wallDisplay = this.createTileDisplay(wallAssetId, x, y);
          wallDisplay.position.set(iso.x, iso.y);
          wallDisplay.zIndex = isoDepth(x + 0.5, y + 0.5, 0);
          this.entityLayer.addChild(wallDisplay);
        }
      }
    }

    this.builtMapId = map.id;
  }

  private createTileDisplay(assetId: string, tx: number, ty: number): Container {
    const entry = ASSET_MANIFEST[assetId] ?? ASSET_MANIFEST['ashen.floor'];
    const texture = getLoadedTexture(assetId);
    if (texture) {
      const sprite = new Sprite(texture);
      sprite.anchor.set(entry.anchor.x, entry.anchor.y);
      if (entry.scale) sprite.scale.set(entry.scale);
      return sprite;
    }

    const style = entry.fallback as TileFallbackStyle;
    const g = new Graphics();

    // Subtle checkerboard variation on floor tiles
    const isAlt = (tx + ty) % 2 === 1;
    const topColor =
      assetId === 'ashen.floor' && isAlt ? 0x2a303d : style.topColor;
    const h = style.elevation;
    const isPillar = assetId === 'ashen.pillar';
    const inset = isPillar ? 0.65 : 1.0;

    const w = HALF_TILE_W * inset;
    const th = HALF_TILE_H * inset;

    // Top diamond face (shifted up by elevation h)
    g.poly([0, -th - h, w, -h, 0, th - h, -w, -h])
      .fill(topColor)
      .stroke({ color: style.strokeColor, width: 1, alpha: 0.65 });

    // Left extruded face
    g.poly([-w, -h, 0, th - h, 0, th, -w, 0]).fill(style.leftColor);

    // Right extruded face
    g.poly([0, th - h, w, -h, w, 0, 0, th]).fill(style.rightColor);

    if (style.accentGlow) {
      g.ellipse(0, -h, w * 0.52, th * 0.52)
        .stroke({ color: style.accentGlow, width: 2, alpha: 0.85 });
    }

    return g;
  }

  private rebuildPlayerVisual(classId: string): void {
    this.playerContainer.removeChildren();
    const cls = CLASS_BY_ID[classId as keyof typeof CLASS_BY_ID];
    const assetId = cls.spriteId;
    const entry = ASSET_MANIFEST[assetId];
    const texture = getLoadedTexture(assetId);

    // Contact shadow
    const shadow = new Graphics();
    shadow.ellipse(0, 2, 16, 8).fill({ color: 0x000000, alpha: 0.45 });
    this.playerContainer.addChild(shadow);

    if (texture) {
      const sprite = new Sprite(texture);
      sprite.anchor.set(entry.anchor.x, entry.anchor.y);
      if (entry.scale) sprite.scale.set(entry.scale);
      this.playerContainer.addChild(sprite);
    } else {
      const style = entry.fallback as EntityFallbackStyle;
      const body = new Graphics();

      // Subtle class aura ring on ground
      body
        .ellipse(0, 0, 18, 9)
        .stroke({ color: style.cloakColor, width: 1.5, alpha: 0.55 });

      // Cloak / torso silhouette
      body
        .poly([
          -11, -6,
          -9, -style.height + 10,
          0, -style.height + 6,
          9, -style.height + 10,
          11, -6,
          0, -1,
        ])
        .fill(style.bodyColor)
        .stroke({ color: style.cloakColor, width: 2 });

      // Shoulder mantle accent
      body
        .poly([-10, -style.height + 13, 0, -style.height + 18, 10, -style.height + 13, 0, -style.height + 8])
        .fill(style.cloakColor);

      // Head
      body
        .circle(0, -style.height + 2, 7.5)
        .fill(style.headColor)
        .stroke({ color: 0x111827, width: 1.5 });

      // Class emblem crest on head/hood
      body
        .poly([-6, -style.height - 2, 0, -style.height - 9, 6, -style.height - 2])
        .fill(style.accentColor);

      this.playerContainer.addChild(body);
    }

    this.playerVisualClassId = classId;
  }

  render(engine: GameEngine, dt: number): void {
    this.elapsed += dt;

    if (this.builtMapId !== engine.map.id) {
      this.buildMapVisuals(engine.map);
      const startIso = tileToIso(engine.player.pos.x, engine.player.pos.y);
      this.cameraIso = { ...startIso };
    }

    if (this.playerVisualClassId !== engine.player.classId) {
      this.rebuildPlayerVisual(engine.player.classId);
    }

    // Update player position & depth sorting
    const playerIso = tileToIso(engine.player.pos.x, engine.player.pos.y);
    const moving = Math.hypot(engine.player.vel.x, engine.player.vel.y) > 0.2;
    const bob = moving ? Math.abs(Math.sin(this.elapsed * 14)) * 3.5 : 0;

    this.playerContainer.position.set(playerIso.x, playerIso.y - 6 - bob);
    this.playerContainer.zIndex = isoDepth(engine.player.pos.x, engine.player.pos.y, 10);

    // Smooth camera follow
    const lerp = 1 - Math.exp(-8.5 * Math.min(dt, 0.05));
    this.cameraIso.x += (playerIso.x - this.cameraIso.x) * lerp;
    this.cameraIso.y += (playerIso.y - this.cameraIso.y) * lerp;

    const screenW = this.app.screen.width;
    const screenH = this.app.screen.height;
    this.worldContainer.position.set(
      Math.round(screenW / 2 - this.cameraIso.x),
      Math.round(screenH / 2 - this.cameraIso.y),
    );

    // Draw active click-to-move path + click ripple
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

    // Animated NW Exit Portal beacon
    this.portalGlow.clear();
    const portalIso = tileToIso(engine.map.exitTile.x + 0.5, engine.map.exitTile.y + 0.5);
    const pulse = 0.75 + Math.sin(this.elapsed * 3.5) * 0.25;
    this.portalGlow
      .ellipse(portalIso.x, portalIso.y - 10, 20 * pulse, 10 * pulse)
      .fill({ color: 0x8b5cf6, alpha: 0.28 })
      .stroke({ color: 0xc4b5fd, width: 2, alpha: 0.9 });
  }
}
