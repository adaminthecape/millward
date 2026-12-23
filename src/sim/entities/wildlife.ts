import type { Vec2, WildlifeEntity, WildlifeKind, WorldMap } from '../types';
import { isCellWalkable } from '../world/pathfinding';

interface WildlifeSpawnDef {
  kind: WildlifeKind;
  x: number;
  y: number;
}

const FRONTIER_WILDLIFE: WildlifeSpawnDef[] = [
  // Havenbrook grazing meadows (Lumbridge sheep & chickens vibe!)
  { kind: 'sheep', x: 84, y: 103 },
  { kind: 'sheep', x: 86, y: 108 },
  { kind: 'sheep', x: 83, y: 112 },
  { kind: 'chicken', x: 100, y: 95 },
  { kind: 'chicken', x: 103, y: 94 },
  { kind: 'chicken', x: 114, y: 115 },
  { kind: 'rabbit', x: 117, y: 109 },
  { kind: 'rabbit', x: 96, y: 124 },

  // Whispering Woods rabbits & birds
  { kind: 'rabbit', x: 142, y: 112 },
  { kind: 'rabbit', x: 158, y: 96 },
  { kind: 'rabbit', x: 170, y: 114 },
  { kind: 'sheep', x: 138, y: 96 },
  { kind: 'raven', x: 162, y: 84 },

  // Mistfen Bog frogs
  { kind: 'frog', x: 60, y: 114 },
  { kind: 'frog', x: 46, y: 114 },
  { kind: 'frog', x: 38, y: 104 },
  { kind: 'frog', x: 52, y: 132 },

  // Old Millwatch & Sunken Causeway ravens
  { kind: 'raven', x: 210, y: 102 },
  { kind: 'raven', x: 224, y: 99 },
  { kind: 'raven', x: 112, y: 178 },
  { kind: 'raven', x: 120, y: 188 },
  { kind: 'raven', x: 104, y: 64 },
];

export function spawnOverworldWildlife(map: WorldMap, nextId: () => number): WildlifeEntity[] {
  if (map.mode !== 'overworld' || map.id !== 'overworld-continuous-frontier') {
    return [];
  }
  const out: WildlifeEntity[] = [];
  for (const def of FRONTIER_WILDLIFE) {
    if (!isCellWalkable(map, Math.floor(def.x), Math.floor(def.y))) continue;
    out.push({
      id: nextId(),
      kind: def.kind,
      pos: { x: def.x + 0.5, y: def.y + 0.5 },
      homePos: { x: def.x + 0.5, y: def.y + 0.5 },
      targetPos: null,
      vel: { x: 0, y: 0 },
      facingAngle: Math.random() * Math.PI * 2,
      pauseTimer: 0.5 + Math.random() * 2.5,
      hopPhase: Math.random() * Math.PI * 2,
    });
  }
  return out;
}

const WILDLIFE_ACTIVE_RADIUS_SQ = 24 * 24;

export function updateWildlife(
  dt: number,
  map: WorldMap,
  wildlife: WildlifeEntity[],
  playerPos: Vec2,
): void {
  for (const w of wildlife) {
    const pdx = w.pos.x - playerPos.x;
    const pdy = w.pos.y - playerPos.y;
    const distSq = pdx * pdx + pdy * pdy;
    if (distSq > WILDLIFE_ACTIVE_RADIUS_SQ) {
      w.vel.x = 0;
      w.vel.y = 0;
      continue;
    }

    // Rabbits and ravens playfully hop/flutter away if the player gets very close
    if ((w.kind === 'rabbit' || w.kind === 'raven') && distSq < 3.2 * 3.2 && !w.targetPos) {
      const len = Math.sqrt(distSq) || 1;
      const fleeX = w.pos.x + (pdx / len) * 3.5;
      const fleeY = w.pos.y + (pdy / len) * 3.5;
      if (isCellWalkable(map, Math.floor(fleeX), Math.floor(fleeY))) {
        w.targetPos = { x: fleeX, y: fleeY };
        w.pauseTimer = 1.6;
      }
    }

    if (w.targetPos) {
      const dx = w.targetPos.x - w.pos.x;
      const dy = w.targetPos.y - w.pos.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.2 || w.pauseTimer <= 0) {
        w.targetPos = null;
        w.pauseTimer = 1.6 + Math.random() * 3.4;
        w.vel.x = 0;
        w.vel.y = 0;
      } else {
        const speed =
          w.kind === 'rabbit'
            ? 2.4
            : w.kind === 'raven'
              ? 2.8
              : w.kind === 'chicken'
                ? 1.5
                : w.kind === 'frog'
                  ? 1.6
                  : 0.95;
        const vx = (dx / dist) * speed;
        const vy = (dy / dist) * speed;
        const nx = w.pos.x + vx * dt;
        const ny = w.pos.y + vy * dt;
        if (isCellWalkable(map, Math.floor(nx), Math.floor(ny))) {
          w.pos.x = nx;
          w.pos.y = ny;
          w.vel.x = vx;
          w.vel.y = vy;
          w.facingAngle = Math.atan2(vy, vx);
          w.hopPhase += dt * (w.kind === 'sheep' ? 6 : 12);
        } else {
          w.targetPos = null;
          w.pauseTimer = 1.0 + Math.random() * 2.0;
          w.vel.x = 0;
          w.vel.y = 0;
        }
        w.pauseTimer -= dt;
      }
    } else {
      w.vel.x = 0;
      w.vel.y = 0;
      w.pauseTimer -= dt;
      if (w.pauseTimer <= 0) {
        const roam = w.kind === 'sheep' ? 4.5 : 3.5;
        let picked: Vec2 | null = null;
        for (let attempt = 0; attempt < 6; attempt++) {
          const ang = Math.random() * Math.PI * 2;
          const r = 1.0 + Math.random() * roam;
          const tx = w.homePos.x + Math.cos(ang) * r;
          const ty = w.homePos.y + Math.sin(ang) * r;
          if (isCellWalkable(map, Math.floor(tx), Math.floor(ty))) {
            picked = { x: tx, y: ty };
            break;
          }
        }
        w.targetPos = picked;
        w.pauseTimer = picked ? 2.5 + Math.random() * 2.0 : 1.5 + Math.random() * 2.0;
      }
    }
  }
}
