import { useEffect, useState } from 'react';
import type { OverworldBiomeId, OverworldZoneId, UiSnapshot } from '../sim/types';
import { BOUNTY_WAYFINDING, QUEST_LIST, QUEST_WAYFINDING } from '../sim/quests/quests';
import { OVERWORLD_ZONE_LIST, OVERWORLD_ZONES } from '../sim/world/overworld';

interface WorldMapModalProps {
  snapshot: UiSnapshot;
  onClose: () => void;
  onFastTravel: (zoneId: OverworldZoneId) => void;
}

const BIOME_COLORS: Record<OverworldBiomeId, { bg: string; border: string; label: string }> = {
  meadow: { bg: '#22361f', border: '#4ade80', label: 'Meadow' },
  marsh: { bg: '#162b26', border: '#2dd4bf', label: 'Marsh' },
  ruins: { bg: '#222b29', border: '#94a3b8', label: 'Ruins' },
  highlands: { bg: '#282a30', border: '#f97316', label: 'Highlands' },
};

export function WorldMapModal({ snapshot, onClose, onFastTravel }: WorldMapModalProps) {
  const isGamepad = snapshot.inputMode === 'gamepad';
  const discovered = new Set<OverworldZoneId>(snapshot.discoveredOverworldZones);
  const waypoints = new Set<OverworldZoneId>(snapshot.discoveredWaypoints);
  const slainBounties = new Set<string>(snapshot.slainBounties);
  const travelableZones = OVERWORLD_ZONE_LIST.filter((z) => waypoints.has(z.id));

  const [selectedZoneId, setSelectedZoneId] = useState<OverworldZoneId>(
    snapshot.currentOverworldZoneId && waypoints.has(snapshot.currentOverworldZoneId)
      ? snapshot.currentOverworldZoneId
      : (travelableZones[0]?.id ?? 'havenbrook'),
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyM') {
        e.preventDefault();
        onClose();
      } else if (e.code === 'Enter' && waypoints.has(selectedZoneId)) {
        e.preventDefault();
        onFastTravel(selectedZoneId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, onFastTravel, selectedZoneId, waypoints]);

  // Xbox / Gamepad D-pad & stick navigation across discovered Waypoints
  useEffect(() => {
    const onPadNav = (e: Event) => {
      const nav = (e as CustomEvent<{
        left: boolean;
        right: boolean;
        up: boolean;
        down: boolean;
        confirm: boolean;
      }>).detail;
      if (!nav) return;
      if (nav.confirm && waypoints.has(selectedZoneId)) {
        onFastTravel(selectedZoneId);
        return;
      }
      if (travelableZones.length <= 1) return;
      const idx = travelableZones.findIndex((z) => z.id === selectedZoneId);
      const cur = idx === -1 ? 0 : idx;
      if (nav.right || nav.down) {
        setSelectedZoneId(travelableZones[(cur + 1) % travelableZones.length].id);
      } else if (nav.left || nav.up) {
        setSelectedZoneId(
          travelableZones[(cur - 1 + travelableZones.length) % travelableZones.length].id,
        );
      }
    };
    window.addEventListener('millward:worldmap-nav', onPadNav);
    return () => window.removeEventListener('millward:worldmap-nav', onPadNav);
  }, [onFastTravel, selectedZoneId, travelableZones, waypoints]);

  // Grid coordinates span gx: -1..2 (4 cols), gy: -1..1 (3 rows)
  const cellW = 166;
  const cellH = 108;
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
              Zones: {discovered.size}/{OVERWORLD_ZONE_LIST.length} · Waypoints:{' '}
              <strong>
                {waypoints.size}/{OVERWORLD_ZONE_LIST.length}
              </strong>{' '}
              ·{' '}
              {snapshot.mapMode === 'sanctuary'
                ? 'In Personal Sanctuary'
                : snapshot.mapMode === 'overworld'
                  ? `In ${snapshot.mapName}`
                  : `Inside ${snapshot.mapName}`}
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
              const hasWaypoint = waypoints.has(z.id);
              const isAdjacent = z.neighbors.some((n) => discovered.has(n));
              const isHere = snapshot.currentOverworldZoneId === z.id;
              const isSelected = hasWaypoint && selectedZoneId === z.id;
              const center = nodeCenter(z.gridCoord.gx, z.gridCoord.gy);
              const biome = BIOME_COLORS[z.biomeId];

              if (!isKnown && !isAdjacent) return null;

              return (
                <button
                  type="button"
                  key={z.id}
                  disabled={!hasWaypoint}
                  onClick={() => hasWaypoint && onFastTravel(z.id)}
                  onMouseEnter={() => hasWaypoint && setSelectedZoneId(z.id)}
                  className={`worldmap-node ${isKnown ? 'known' : 'unknown'} ${
                    isHere ? 'is-here' : ''
                  } ${z.isSettlement ? 'is-settlement' : ''} ${
                    hasWaypoint ? 'can-travel' : ''
                  } ${isSelected ? 'is-selected' : ''}`}
                  style={{
                    left: center.x - 70,
                    top: center.y - 40,
                    background: isKnown ? biome.bg : 'rgba(15, 17, 24, 0.85)',
                    borderColor: isSelected
                      ? '#38bdf8'
                      : isHere
                        ? '#fde047'
                        : isKnown
                          ? biome.border
                          : '#334155',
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
                      <div className="wm-node-bottom">
                        {hasWaypoint ? (
                          <span className="wm-waypoint-pill">✦ Fast Travel</span>
                        ) : (
                          <span className="wm-waypoint-locked">◇ Find Waypoint</span>
                        )}
                      </div>
                      {z.sideDungeonName && (
                        <div className="wm-node-dungeon">◈ {z.sideDungeonName}</div>
                      )}
                      {(() => {
                        const hasReadyTurnIn = QUEST_LIST.some(
                          (q) =>
                            snapshot.questProgress[q.id]?.status === 'ready' &&
                            QUEST_WAYFINDING[q.id]?.turnInZoneId === z.id,
                        );
                        const hasActiveQuest = QUEST_LIST.some(
                          (q) =>
                            snapshot.questProgress[q.id]?.status === 'active' &&
                            QUEST_WAYFINDING[q.id]?.objectiveZoneId === z.id,
                        );
                        const hasBounty = BOUNTY_WAYFINDING.some(
                          (b) => b.zoneId === z.id && !slainBounties.has(b.id),
                        );
                        if (!hasReadyTurnIn && !hasActiveQuest && !hasBounty) return null;
                        return (
                          <div className="wm-node-markers">
                            {hasReadyTurnIn && <span className="wm-marker turnin">★ Turn In</span>}
                            {hasActiveQuest && <span className="wm-marker quest">✦ Quest</span>}
                            {hasBounty && <span className="wm-marker bounty">☠ Bounty</span>}
                          </div>
                        );
                      })()}
                    </>
                  ) : (
                    <div className="wm-unknown-label">? Unexplored</div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="worldmap-footer">
          <span>
            {isGamepad
              ? 'D-Pad to choose a discovered Waypoint · Press A to Fast Travel'
              : 'Click any discovered ✦ Waypoint to Fast Travel directly across the frontier'}
          </span>
          <div style={{ display: 'flex', gap: '8px' }}>
            {waypoints.has(selectedZoneId) && (
              <button
                type="button"
                className="primary-btn"
                onClick={() => onFastTravel(selectedZoneId)}
              >
                Travel to {OVERWORLD_ZONES[selectedZoneId].name}
                <span className="btn-glyph">{isGamepad ? 'A' : 'Enter'}</span>
              </button>
            )}
            <button type="button" className="secondary-btn" onClick={onClose}>
              Close
              <span className="btn-glyph">{isGamepad ? 'B' : 'M / Esc'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
