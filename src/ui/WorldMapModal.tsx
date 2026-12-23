import { useEffect } from 'react';
import type { OverworldBiomeId, OverworldZoneId, UiSnapshot } from '../sim/types';
import { OVERWORLD_ZONE_LIST, OVERWORLD_ZONES } from '../sim/world/overworld';

interface WorldMapModalProps {
  snapshot: UiSnapshot;
  onClose: () => void;
}

const BIOME_COLORS: Record<OverworldBiomeId, { bg: string; border: string; label: string }> = {
  meadow: { bg: '#22361f', border: '#4ade80', label: 'Meadow' },
  marsh: { bg: '#162b26', border: '#2dd4bf', label: 'Marsh' },
  ruins: { bg: '#222b29', border: '#94a3b8', label: 'Ruins' },
  highlands: { bg: '#282a30', border: '#f97316', label: 'Highlands' },
};

export function WorldMapModal({ snapshot, onClose }: WorldMapModalProps) {
  const isGamepad = snapshot.inputMode === 'gamepad';
  const discovered = new Set<OverworldZoneId>(snapshot.discoveredOverworldZones);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyM') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // Grid coordinates span gx: -1..2 (4 cols), gy: -1..1 (3 rows)
  const cellW = 166;
  const cellH = 104;
  const padX = 28;
  const padY = 24;
  const mapW = padX * 2 + cellW * 4;
  const mapH = padY * 2 + cellH * 3;

  const nodeCenter = (gx: number, gy: number) => ({
    x: padX + (gx + 1) * cellW + cellW / 2,
    y: padY + (gy + 1) * cellH + cellH / 2,
  });

  // Deduplicated road edges between zones
  const edges: Array<{ from: OverworldZoneId; to: OverworldZoneId }> = [];
  const seen = new Set<string>();
  for (const z of OVERWORLD_ZONE_LIST) {
    for (const n of z.neighbors) {
      const key = [z.id, n].sort().join('|');
      if (!seen.has(key)) {
        seen.add(key);
        edges.push({ from: z.id, to: n });
      }
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="worldmap-modal ornate-panel"
        role="dialog"
        aria-modal="true"
        aria-label="World Map"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="stash-header">
          <div>
            <h2>ASHEN FRONTIER · WORLD MAP</h2>
            <p className="stash-sub">
              Discovered {discovered.size} / {OVERWORLD_ZONE_LIST.length} Overworld Zones ·{' '}
              {snapshot.mapMode === 'sanctuary'
                ? 'Currently in Personal Sanctuary'
                : snapshot.mapMode === 'overworld'
                  ? `Currently in ${snapshot.mapName}`
                  : `Currently inside ${snapshot.mapName} (Instance)`}
            </p>
          </div>
          <button type="button" className="inv-close-btn" onClick={onClose} aria-label="Close Map">
            ✕
          </button>
        </div>

        <div className="worldmap-canvas-wrap">
          <div className="worldmap-board" style={{ width: mapW, height: mapH }}>
            {/* Road connection lines */}
            <svg className="worldmap-roads" width={mapW} height={mapH} aria-hidden="true">
              {edges.map(({ from, to }) => {
                const a = OVERWORLD_ZONES[from];
                const b = OVERWORLD_ZONES[to];
                const ca = nodeCenter(a.gridCoord.gx, a.gridCoord.gy);
                const cb = nodeCenter(b.gridCoord.gx, b.gridCoord.gy);
                const bothKnown = discovered.has(from) && discovered.has(to);
                return (
                  <line
                    key={`${from}-${to}`}
                    x1={ca.x}
                    y1={ca.y}
                    x2={cb.x}
                    y2={cb.y}
                    stroke={bothKnown ? '#c59f63' : '#475569'}
                    strokeWidth={bothKnown ? 3.5 : 2}
                    strokeDasharray={bothKnown ? undefined : '6 5'}
                    opacity={bothKnown ? 0.85 : 0.45}
                  />
                );
              })}
            </svg>

            {/* Zone Cards */}
            {OVERWORLD_ZONE_LIST.map((z) => {
              const isKnown = discovered.has(z.id);
              const isAdjacent = z.neighbors.some((n) => discovered.has(n));
              const isHere = snapshot.currentOverworldZoneId === z.id;
              const center = nodeCenter(z.gridCoord.gx, z.gridCoord.gy);
              const biome = BIOME_COLORS[z.biomeId];

              if (!isKnown && !isAdjacent) return null;

              return (
                <div
                  key={z.id}
                  className={`worldmap-node ${isKnown ? 'known' : 'unknown'} ${
                    isHere ? 'is-here' : ''
                  } ${z.isSettlement ? 'is-settlement' : ''}`}
                  style={{
                    left: center.x - 68,
                    top: center.y - 36,
                    background: isKnown ? biome.bg : 'rgba(15, 17, 24, 0.85)',
                    borderColor: isHere ? '#fde047' : isKnown ? biome.border : '#334155',
                  }}
                >
                  {isKnown ? (
                    <>
                      <div className="wm-node-top">
                        <span className="wm-node-name">
                          {z.isSettlement ? '⚑ ' : ''}
                          {z.name}
                        </span>
                        {isHere && <span className="wm-here-pill">YOU</span>}
                      </div>
                      <div className="wm-node-meta">
                        <span>{biome.label}</span>
                        <span>·</span>
                        <span>{z.tierLabel}</span>
                      </div>
                      {z.sideDungeonName && (
                        <div className="wm-node-dungeon">◈ {z.sideDungeonName}</div>
                      )}
                    </>
                  ) : (
                    <div className="wm-unknown-label">? Unexplored</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="worldmap-footer">
          <span>
            Walk across zone roads to explore · Recall to Sanctuary any time for Waygate &amp;
            Return Portal
          </span>
          <button type="button" className="secondary-btn" onClick={onClose}>
            Close
            <span className="btn-glyph">{isGamepad ? 'B' : 'M / Esc'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
