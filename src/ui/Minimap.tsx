import { useEffect, useRef } from 'react';
import { gameEngine } from './store';

interface MinimapProps {
  visible: boolean;
  isGamepad?: boolean;
  onOpenWorldMap?: () => void;
}

/**
 * Translucent Fog-of-War Minimap drawn in 2:1 isometric orientation.
 * Reads directly from gameEngine at ~15Hz so React never re-renders on tile exploration.
 */
export function Minimap({ visible, isGamepad = false, onOpenWorldMap }: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!visible) return;
    let rafId = 0;
    let lastDraw = 0;
    let lastSig = '';
    const isCoarse =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;
    const minIntervalMs = isCoarse ? 180 : 65;

    const draw = (now: number) => {
      if (now - lastDraw >= minIntervalMs) {
        lastDraw = now;
        const p = gameEngine.player.pos;
        const sig = `${gameEngine.map.id}:${Math.round(p.x * 5)}:${Math.round(p.y * 5)}:${gameEngine.enemies.length}`;
        if (sig !== lastSig) {
          lastSig = sig;
          const canvas = canvasRef.current;
          if (canvas) {
            const ctx = canvas.getContext('2d');
            if (ctx) {
              renderMinimap(ctx, canvas.width, canvas.height);
            }
          }
        }
      }
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [visible]);

  if (!visible) return null;

  return (
    <div className="minimap-frame">
      <div className="minimap-header">
        <span>MAP</span>
        {onOpenWorldMap && (
          <button
            type="button"
            className="minimap-world-btn"
            onClick={onOpenWorldMap}
            title={isGamepad ? 'Open World Map (View)' : 'Open World Map (M)'}
          >
            World ({isGamepad ? 'View' : 'M'})
          </button>
        )}
        <span className="minimap-nw">NW ↖</span>
      </div>
      <canvas ref={canvasRef} width={220} height={154} className="minimap-canvas" />
    </div>
  );
}

function renderMinimap(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const map = gameEngine.map;
  const explored = gameEngine.explored;
  const player = gameEngine.player;

  ctx.clearRect(0, 0, w, h);

  // Isometric scale: fit organic map around player in a PoE-style centered radar
  const tileW = 4.2;
  const tileH = 2.1;
  const centerX = w / 2;
  const centerY = h / 2;

  const toMini = (tx: number, ty: number) => {
    const dx = tx - player.pos.x;
    const dy = ty - player.pos.y;
    return {
      x: centerX + (dx - dy) * (tileW / 2),
      y: centerY + (dx + dy) * (tileH / 2),
    };
  };

  // Draw explored tiles (tightly bounded to the rotated minimap viewport so 112x112+ maps stay instant)
  const maxDiffX = (w + 16) / tileW;
  const maxSumY = (h + 16) / tileH;
  const maxDy = Math.ceil((maxDiffX + maxSumY) * 0.5) + 1;
  const minY = Math.max(0, Math.floor(player.pos.y - maxDy));
  const maxY = Math.min(map.height - 1, Math.ceil(player.pos.y + maxDy));

  for (let y = minY; y <= maxY; y++) {
    const expRow = explored[y];
    if (!expRow) continue;
    const dy = y + 0.5 - player.pos.y;
    const minDx = Math.max(dy - maxDiffX, -dy - maxSumY);
    const maxDx = Math.min(dy + maxDiffX, -dy + maxSumY);
    const minX = Math.max(0, Math.floor(player.pos.x + minDx));
    const maxX = Math.min(map.width - 1, Math.ceil(player.pos.x + maxDx));

    for (let x = minX; x <= maxX; x++) {
      if (!expRow[x]) continue;
      const kind = map.tiles[y][x];
      if (kind === 'void') continue;

      const p = toMini(x + 0.5, y + 0.5);
      if (p.x < -8 || p.x > w + 8 || p.y < -8 || p.y > h + 8) continue;

      if (kind === 'wall' || kind === 'pillar') {
        ctx.fillStyle = 'rgba(186, 162, 122, 0.34)';
      } else if (kind === 'hazard') {
        ctx.fillStyle =
          map.regionIndex === 2
            ? 'rgba(234, 88, 12, 0.42)'
            : map.regionIndex === 1
              ? 'rgba(20, 184, 166, 0.32)'
              : 'rgba(15, 23, 42, 0.45)';
      } else if (kind === 'blocker') {
        ctx.fillStyle = 'rgba(180, 92, 52, 0.65)';
      } else if (kind === 'portal') {
        ctx.fillStyle = 'rgba(167, 139, 250, 0.95)';
      } else if (kind === 'path') {
        ctx.fillStyle = 'rgba(180, 194, 212, 0.38)';
      } else {
        ctx.fillStyle = 'rgba(100, 116, 139, 0.24)';
      }

      ctx.beginPath();
      ctx.moveTo(p.x, p.y - tileH / 2);
      ctx.lineTo(p.x + tileW / 2, p.y);
      ctx.lineTo(p.x, p.y + tileH / 2);
      ctx.lineTo(p.x - tileW / 2, p.y);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Draw discovered unopened chests (gold diamonds)
  for (const chest of gameEngine.chests) {
    if (chest.opened) continue;
    const tx = Math.floor(chest.pos.x);
    const ty = Math.floor(chest.pos.y);
    if (!explored[ty]?.[tx]) continue;
    const p = toMini(chest.pos.x, chest.pos.y);
    ctx.fillStyle = chest.tier === 'ornate' ? '#facc15' : '#f59e0b';
    ctx.fillRect(p.x - 2.5, p.y - 2.5, 5, 5);
  }

  // Draw discovered unused Shrines (colored diamonds)
  for (const shrine of gameEngine.shrines) {
    if (shrine.used) continue;
    const tx = Math.floor(shrine.pos.x);
    const ty = Math.floor(shrine.pos.y);
    if (!explored[ty]?.[tx]) continue;
    const p = toMini(shrine.pos.x, shrine.pos.y);
    ctx.fillStyle =
      shrine.kind === 'haste'
        ? '#34d399'
        : shrine.kind === 'frenzy'
          ? '#f87171'
          : shrine.kind === 'aegis'
            ? '#60a5fa'
            : '#facc15';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 4);
    ctx.lineTo(p.x + 3.5, p.y);
    ctx.lineTo(p.x, p.y + 4);
    ctx.lineTo(p.x - 3.5, p.y);
    ctx.closePath();
    ctx.fill();
  }

  // Draw discovered Cursed Obelisks (crimson markers)
  for (const obelisk of gameEngine.obelisks) {
    if (obelisk.status === 'completed') continue;
    const tx = Math.floor(obelisk.pos.x);
    const ty = Math.floor(obelisk.pos.y);
    if (!explored[ty]?.[tx]) continue;
    const p = toMini(obelisk.pos.x, obelisk.pos.y);
    ctx.fillStyle = obelisk.status === 'active' ? '#fb923c' : '#ef4444';
    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 4.5);
    ctx.lineTo(p.x + 4, p.y + 3);
    ctx.lineTo(p.x - 4, p.y + 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Draw discovered ready gathering resource nodes (subtle sky/green/amber dots)
  for (const r of gameEngine.resourceNodes) {
    if (r.cooldown > 0) continue;
    const tx = Math.floor(r.pos.x);
    const ty = Math.floor(r.pos.y);
    if (!explored[ty]?.[tx]) continue;
    const p = toMini(r.pos.x, r.pos.y);
    if (p.x < -8 || p.x > w + 8 || p.y < -8 || p.y > h + 8) continue;
    ctx.fillStyle =
      r.kind === 'fishing' ? '#38bdf8' : r.kind === 'foraging' ? '#4ade80' : '#fbbf24';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Draw Overworld Waypoint Pedestals (sky-blue rings)
  const mapWaypoints = map.waypoints ?? (map.waypoint ? [map.waypoint] : []);
  for (const wp of mapWaypoints) {
    const tx = Math.floor(wp.pos.x);
    const ty = Math.floor(wp.pos.y);
    if (explored[ty]?.[tx] || gameEngine.discoveredWaypoints.has(wp.zoneId)) {
      const p = toMini(wp.pos.x, wp.pos.y);
      if (p.x < -8 || p.x > w + 8 || p.y < -8 || p.y > h + 8) continue;
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#bae6fd';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Draw nearby Rare Elites (bright yellow dots) & Magic enemies (blue)
  for (const enemy of gameEngine.enemies) {
    if (enemy.hp <= 0) continue;
    const tx = Math.floor(enemy.pos.x);
    const ty = Math.floor(enemy.pos.y);
    if (!explored[ty]?.[tx]) continue;
    if (enemy.tier === 'normal') continue;
    const p = toMini(enemy.pos.x, enemy.pos.y);
    ctx.fillStyle =
      enemy.tier === 'boss' ? '#f97316' : enemy.tier === 'rare' ? '#fde047' : '#60a5fa';
    ctx.beginPath();
    ctx.arc(p.x, p.y, enemy.tier === 'boss' ? 4.4 : enemy.tier === 'rare' ? 3.2 : 2.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Draw Zone Exits (emerald chevrons) & Overworld Dungeon Entrances (violet rings)
  for (const exit of map.zoneExits ?? []) {
    const p = toMini(exit.markerPos.x, exit.markerPos.y);
    ctx.fillStyle = '#34d399';
    ctx.strokeStyle = '#064e3b';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  for (const entrance of map.dungeonEntrances ?? []) {
    const tx = Math.floor(entrance.pos.x);
    const ty = Math.floor(entrance.pos.y);
    if (!explored[ty]?.[tx]) continue;
    const p = toMini(entrance.pos.x, entrance.pos.y);
    ctx.strokeStyle = '#c4b5fd';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4.6, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Always show NW Exit Portal directional pip in procedural dungeons if discovered
  if (map.mode !== 'sanctuary' && map.mode !== 'overworld') {
    const ex = map.exitTile.x;
    const ey = map.exitTile.y;
    if (explored[ey]?.[ex]) {
      const p = toMini(ex + 0.5, ey + 0.5);
      drawWayfindingPip(ctx, p.x, p.y, w, h, centerX, centerY, '#c4b5fd', 'portal');
    }
  }

  // Quest & current-zone Bounty wayfinding pins (edge-clamped directional arrows when off-radar)
  for (const target of gameEngine.getWayfindingTargets()) {
    const p = toMini(target.pos.x, target.pos.y);
    const color =
      target.kind === 'quest-ready'
        ? '#fde047'
        : target.kind === 'quest-active'
          ? '#38bdf8'
          : '#f87171';
    drawWayfindingPip(ctx, p.x, p.y, w, h, centerX, centerY, color, target.kind);
  }

  // Player center marker
  ctx.fillStyle = '#34d399';
  ctx.strokeStyle = '#090d16';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(centerX, centerY, 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function drawWayfindingPip(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  w: number,
  h: number,
  cx: number,
  cy: number,
  color: string,
  kind: 'quest-ready' | 'quest-active' | 'bounty' | 'portal',
): void {
  const pad = 9;
  const offRadar = px < pad || px > w - pad || py < pad || py > h - pad;

  if (!offRadar) {
    if (kind === 'portal') {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(px, py, 4.5, 0, Math.PI * 2);
      ctx.stroke();
      return;
    }
    ctx.fillStyle = color;
    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(px, py - 5);
    ctx.lineTo(px + 4.5, py);
    ctx.lineTo(px, py + 5);
    ctx.lineTo(px - 4.5, py);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    return;
  }

  // Clamp along radar border as a directional chevron pointing toward the objective
  const dx = px - cx;
  const dy = py - cy;
  const halfW = w / 2 - pad;
  const halfH = h / 2 - pad;
  const scale = Math.max(Math.abs(dx) / halfW, Math.abs(dy) / halfH, 1);
  const ex = cx + dx / scale;
  const ey = cy + dy / scale;
  const angle = Math.atan2(dy, dx);

  ctx.save();
  ctx.translate(ex, ey);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.strokeStyle = '#090d16';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(5.5, 0);
  ctx.lineTo(-4, -4);
  ctx.lineTo(-2.2, 0);
  ctx.lineTo(-4, 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
