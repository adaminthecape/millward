import { useEffect, useMemo, useRef } from 'react';
import { buildPlayerSpriteCanvas } from '../render/entityTextures';
import { createStarterWeapon } from '../sim/items/lootGenerator';
import type { ClassId, EquipSlot, EquipmentItem } from '../sim/types';

interface ClassPreviewSceneProps {
  classId: ClassId;
  accentColor: string;
}

const EMPTY_EQUIPPED: Record<EquipSlot, EquipmentItem | null> = {
  helmet: null,
  body: null,
  pants: null,
  gloves: null,
  boots: null,
  leftHand: null,
  rightHand: null,
  amulet: null,
  ring: null,
};

const SPRITE_CACHE = new Map<ClassId, HTMLCanvasElement>();

function getCachedHeroCanvas(classId: ClassId): HTMLCanvasElement {
  const cached = SPRITE_CACHE.get(classId);
  if (cached) return cached;
  const equipped: Record<EquipSlot, EquipmentItem | null> = {
    ...EMPTY_EQUIPPED,
    leftHand: createStarterWeapon(classId),
  };
  const canvas = buildPlayerSpriteCanvas(classId, equipped);
  SPRITE_CACHE.set(classId, canvas);
  return canvas;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
}

function createParticles(count: number): Particle[] {
  const list: Particle[] = [];
  for (let i = 0; i < count; i++) {
    list.push({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.018,
      vy: -(0.02 + Math.random() * 0.045),
      size: 1 + Math.random() * 2.2,
      alpha: 0.25 + Math.random() * 0.6,
      phase: Math.random() * Math.PI * 2,
    });
  }
  return list;
}

const SCENE_THEMES: Record<
  ClassId,
  {
    skyTop: string;
    skyBottom: string;
    fogColor: string;
    beamColor: string;
    particleColor: string;
    floorTop: string;
    floorBottom: string;
    stoneEdge: string;
    rimColor: string;
  }
> = {
  ranger: {
    skyTop: '#071116',
    skyBottom: '#10221d',
    fogColor: 'rgba(20, 62, 50, 0.32)',
    beamColor: 'rgba(110, 231, 183, 0.09)',
    particleColor: '#6ee7b7',
    floorTop: '#16221e',
    floorBottom: '#0b1113',
    stoneEdge: 'rgba(52, 211, 153, 0.22)',
    rimColor: '#34d399',
  },
  warrior: {
    skyTop: '#140b0b',
    skyBottom: '#26140e',
    fogColor: 'rgba(92, 34, 16, 0.32)',
    beamColor: 'rgba(251, 146, 60, 0.1)',
    particleColor: '#fb923c',
    floorTop: '#241916',
    floorBottom: '#100b0c',
    stoneEdge: 'rgba(245, 158, 11, 0.24)',
    rimColor: '#f59e0b',
  },
  mage: {
    skyTop: '#080c1c',
    skyBottom: '#121b38',
    fogColor: 'rgba(37, 65, 138, 0.32)',
    beamColor: 'rgba(147, 197, 253, 0.1)',
    particleColor: '#93c5fd',
    floorTop: '#171f33',
    floorBottom: '#0a0e18',
    stoneEdge: 'rgba(96, 165, 250, 0.26)',
    rimColor: '#60a5fa',
  },
};

export function ClassPreviewScene({ classId, accentColor }: ClassPreviewSceneProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const heroCanvas = useMemo(() => getCachedHeroCanvas(classId), [classId]);
  const particlesRef = useRef<Particle[]>(createParticles(26));

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastNow = performance.now();
    const start = lastNow;
    const theme = SCENE_THEMES[classId];

    const draw = (now: number) => {
      const dt = Math.min((now - lastNow) / 1000, 0.05);
      lastNow = now;
      const t = (now - start) / 1000;

      const rect = host.getBoundingClientRect();
      const W = Math.max(240, Math.round(rect.width));
      const H = Math.max(140, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
        canvas.width = W * dpr;
        canvas.height = H * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      // 1. Deep atmospheric sky/cavern backdrop
      const skyGrad = ctx.createLinearGradient(0, 0, 0, H);
      skyGrad.addColorStop(0, theme.skyTop);
      skyGrad.addColorStop(0.68, theme.skyBottom);
      skyGrad.addColorStop(1, '#090b10');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, W, H);

      // Stage focal point: right side on wide/landscape, slightly higher on narrow
      const isNarrow = W < 440;
      const heroX = isNarrow ? W * 0.74 : W * 0.77;
      const groundY = isNarrow ? H * 0.72 : H * 0.8;

      // 2. Distant silhouettes (ruined arches / pines / obelisks)
      ctx.save();
      ctx.fillStyle = 'rgba(7, 10, 15, 0.62)';
      if (classId === 'ranger') {
        // Moonlit pine & ruined arch silhouettes
        const trees = [0.46, 0.56, 0.64, 0.89, 0.95];
        for (const tx of trees) {
          const x = W * tx;
          const th = H * (0.45 + ((tx * 17) % 0.25));
          ctx.beginPath();
          ctx.moveTo(x, groundY + 4);
          ctx.lineTo(x - 16, groundY + 4);
          ctx.lineTo(x - 5, groundY - th * 0.55);
          ctx.lineTo(x - 12, groundY - th * 0.55);
          ctx.lineTo(x, groundY - th);
          ctx.lineTo(x + 12, groundY - th * 0.55);
          ctx.lineTo(x + 5, groundY - th * 0.55);
          ctx.lineTo(x + 16, groundY + 4);
          ctx.closePath();
          ctx.fill();
        }
      } else if (classId === 'warrior') {
        // Ruined gothic bastion pillars
        const pillars = [0.52, 0.65, 0.91];
        for (const px of pillars) {
          const x = W * px;
          const pw = 18;
          ctx.fillRect(x - pw / 2, H * 0.14, pw, groundY - H * 0.14 + 4);
          ctx.fillRect(x - pw * 0.75, H * 0.12, pw * 1.5, 8);
        }
      } else {
        // Astral obelisk spires
        const spires = [0.54, 0.66, 0.9];
        for (const sx of spires) {
          const x = W * sx;
          ctx.beginPath();
          ctx.moveTo(x - 11, groundY + 4);
          ctx.lineTo(x - 6, H * 0.22);
          ctx.lineTo(x, H * 0.11);
          ctx.lineTo(x + 6, H * 0.22);
          ctx.lineTo(x + 11, groundY + 4);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.restore();

      // 3. Volumetric diagonal light shafts
      ctx.save();
      for (let i = 0; i < 3; i++) {
        const bx = heroX - 90 + i * 58 + Math.sin(t * 0.4 + i) * 6;
        ctx.beginPath();
        ctx.moveTo(bx, 0);
        ctx.lineTo(bx + 36, 0);
        ctx.lineTo(bx + 110, groundY + 20);
        ctx.lineTo(bx + 38, groundY + 20);
        ctx.closePath();
        const beamGrad = ctx.createLinearGradient(bx, 0, bx + 70, groundY);
        beamGrad.addColorStop(0, theme.beamColor);
        beamGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = beamGrad;
        ctx.fill();
      }
      ctx.restore();

      // 4. Perspective stone ground plane
      const floorGrad = ctx.createLinearGradient(0, groundY - 22, 0, H);
      floorGrad.addColorStop(0, theme.floorTop);
      floorGrad.addColorStop(1, theme.floorBottom);
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, groundY - 14, W, H - (groundY - 14));

      // Perspective stone flagstone lines
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
      ctx.lineWidth = 1;
      for (let row = 0; row < 4; row++) {
        const ry = groundY - 10 + row * 14;
        ctx.beginPath();
        ctx.moveTo(0, ry);
        ctx.lineTo(W, ry);
        ctx.stroke();
      }
      for (let col = -4; col <= 6; col++) {
        const topX = heroX + col * 42;
        const botX = heroX + col * 68;
        ctx.beginPath();
        ctx.moveTo(topX, groundY - 14);
        ctx.lineTo(botX, H);
        ctx.stroke();
      }
      ctx.restore();

      // 5. Dramatic backlit aura + ground rune/glow behind hero
      const flicker = 0.92 + Math.sin(t * 4.5) * 0.08;
      const aura = ctx.createRadialGradient(
        heroX,
        groundY - 46,
        6,
        heroX,
        groundY - 46,
        105 * flicker,
      );
      aura.addColorStop(0, `${accentColor}44`);
      aura.addColorStop(0.45, `${accentColor}18`);
      aura.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = aura;
      ctx.fillRect(heroX - 130, 0, 260, H);

      // Carved stone/runic ring under hero
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(heroX, groundY + 2, 42, 13, 0, 0, Math.PI * 2);
      ctx.strokeStyle = theme.stoneEdge;
      ctx.lineWidth = 1.25;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(heroX, groundY + 2, 26, 8, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `${accentColor}30`;
      ctx.stroke();
      ctx.restore();

      // 6. Ground fog band
      const fogGrad = ctx.createLinearGradient(0, groundY - 26, 0, groundY + 24);
      fogGrad.addColorStop(0, 'rgba(0,0,0,0)');
      fogGrad.addColorStop(0.5, theme.fogColor);
      fogGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = fogGrad;
      ctx.fillRect(0, groundY - 26, W, 50);

      // 7. Contact shadow under hero boots
      ctx.beginPath();
      ctx.ellipse(heroX, groundY + 2, 22, 7.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
      ctx.fill();

      // 8. Hero sprite (source 160x192, foot anchor at 80,168) scaled prominently
      const breath = Math.sin(t * 2.1) * 0.012;
      const targetHeroH = Math.min(H * 0.78, 156);
      const scale = targetHeroH / 192;
      const drawW = 160 * scale;
      const drawH = 192 * scale * (1 + breath);
      const footOffset = (168 / 192) * drawH;

      ctx.save();
      ctx.shadowColor = theme.rimColor;
      ctx.shadowBlur = 10;
      // Flip horizontally so the hero faces left toward the class description
      ctx.translate(heroX, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(
        heroCanvas,
        -drawW / 2,
        groundY - footOffset + 3,
        drawW,
        drawH,
      );
      ctx.restore();

      // 9. Drifting embers / forest motes / arcane sparks
      for (const p of particlesRef.current) {
        p.x += (p.vx + Math.sin(t * 1.4 + p.phase) * 0.008) * dt;
        p.y += p.vy * dt;
        if (p.y < -0.05) {
          p.y = 1.05;
          p.x = 0.35 + Math.random() * 0.65;
        }
        if (p.x < 0) p.x = 1;
        if (p.x > 1) p.x = 0;

        const px = p.x * W;
        const py = p.y * H;
        const pulse = 0.55 + 0.45 * Math.sin(t * 3 + p.phase);
        ctx.beginPath();
        ctx.arc(px, py, p.size, 0, Math.PI * 2);
        ctx.fillStyle = theme.particleColor;
        ctx.globalAlpha = p.alpha * pulse;
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // 10. Path of Exile–style left & bottom dark vignette scrim for crisp UI legibility
      const leftScrim = ctx.createLinearGradient(0, 0, W * 0.72, 0);
      leftScrim.addColorStop(0, 'rgba(11, 14, 22, 0.92)');
      leftScrim.addColorStop(0.62, 'rgba(11, 14, 22, 0.72)');
      leftScrim.addColorStop(1, 'rgba(11, 14, 22, 0)');
      ctx.fillStyle = leftScrim;
      ctx.fillRect(0, 0, W, H);

      const botScrim = ctx.createLinearGradient(0, H * 0.62, 0, H);
      botScrim.addColorStop(0, 'rgba(10, 12, 18, 0)');
      botScrim.addColorStop(1, 'rgba(10, 12, 18, 0.88)');
      ctx.fillStyle = botScrim;
      ctx.fillRect(0, H * 0.62, W, H * 0.38);

      ctx.restore();
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [classId, heroCanvas, accentColor]);

  return (
    <div ref={hostRef} className="tiny-cs-scene-backdrop" aria-hidden="true">
      <canvas ref={canvasRef} className="tiny-cs-scene-canvas" />
    </div>
  );
}
