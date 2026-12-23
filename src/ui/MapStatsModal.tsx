import { useState } from 'react';
import { CLASS_BY_ID } from '../sim/data/classes';
import { CURRENCY_LIST } from '../sim/items/itemData';
import type { MapRunRecord } from '../sim/types';
import { ConfirmDialog } from './ConfirmDialog';

interface MapStatsModalProps {
  runs: MapRunRecord[];
  isGamepad: boolean;
  onClose: () => void;
  onClear: () => void;
}

function formatDuration(sec: number): string {
  const total = Math.max(0, Math.round(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function formatTime(ts: number | null): string {
  if (!ts) return '—';
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function MapStatsModal({
  runs,
  isGamepad,
  onClose,
  onClear,
}: MapStatsModalProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const totals = runs.reduce(
    (acc, r) => {
      acc.unpaused += r.unpausedSeconds;
      acc.xp += r.xpGained;
      acc.kills +=
        r.killsByTier.normal +
        r.killsByTier.magic +
        r.killsByTier.rare +
        r.killsByTier.boss;
      if (r.outcome === 'completed') acc.completed += 1;
      for (const cur of CURRENCY_LIST) {
        acc.currency[cur.id] += r.currencyGained[cur.id] ?? 0;
      }
      return acc;
    },
    {
      unpaused: 0,
      xp: 0,
      kills: 0,
      completed: 0,
      currency: {
        spiritStone: 0,
        rejuvenationStone: 0,
        transmutationStone: 0,
        prayerStone: 0,
      },
    },
  );

  return (
    <div className="stats-backdrop">
      <div className="stats-modal ornate-panel">
        <header className="stats-header">
          <div>
            <div className="hud-region">INDEXEDDB MAP HISTORY</div>
            <h2>Map Statistics Log</h2>
          </div>
          <div className="stats-header-actions">
            {runs.length > 0 && (
              <button
                type="button"
                className="hud-small-btn"
                onClick={() => setConfirmClear(true)}
              >
                Clear Log
              </button>
            )}
            <button type="button" className="hud-small-btn" onClick={onClose}>
              Close ({isGamepad ? 'B' : 'Esc'})
            </button>
          </div>
        </header>

        {/* Lifetime Summary Totals */}
        <div className="stats-summary-row">
          <div className="stats-kpi">
            <span>Maps Run</span>
            <strong>
              {runs.length} ({totals.completed} cleared)
            </strong>
          </div>
          <div className="stats-kpi">
            <span>Unpaused Time</span>
            <strong>{formatDuration(totals.unpaused)}</strong>
          </div>
          <div className="stats-kpi">
            <span>Total XP</span>
            <strong>{totals.xp.toLocaleString()}</strong>
          </div>
          <div className="stats-kpi">
            <span>Total Kills</span>
            <strong>{totals.kills.toLocaleString()}</strong>
          </div>
          <div className="stats-kpi stats-kpi-cur">
            <span>Currency Found</span>
            <div className="stats-cur-row">
              {CURRENCY_LIST.map((c) => (
                <span key={c.id} style={{ color: c.color }} title={c.name}>
                  {c.glyph} {totals.currency[c.id]}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Per-Map Run Table */}
        <div className="stats-table-wrap">
          {runs.length === 0 ? (
            <div className="stats-empty">
              No maps recorded yet. Enter a map to begin tracking runs!
            </div>
          ) : (
            <table className="stats-table">
              <thead>
                <tr>
                  <th>Map / Region</th>
                  <th>Status</th>
                  <th>Started → Ended</th>
                  <th>Active Time</th>
                  <th>XP</th>
                  <th>Currency</th>
                  <th>Kills (R/B)</th>
                  <th>Caches</th>
                  <th>Dmg Dealt / Taken</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => {
                  const cls = CLASS_BY_ID[r.classId];
                  const totalKills =
                    r.killsByTier.normal +
                    r.killsByTier.magic +
                    r.killsByTier.rare +
                    r.killsByTier.boss;
                  return (
                    <tr key={r.id}>
                      <td>
                        <div className="st-map-title">{r.mapName}</div>
                        <div className="st-map-sub">
                          <span style={{ color: cls.accentColor }}>{cls.name}</span> ·{' '}
                          {r.regionName} (F{r.mapIndex})
                        </div>
                      </td>
                      <td>
                        <span className={`outcome-pill outcome-${r.outcome}`}>
                          {r.outcome.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="st-mono">
                        {formatTime(r.startedAt)} → {formatTime(r.endedAt)}
                      </td>
                      <td className="st-mono">{formatDuration(r.unpausedSeconds)}</td>
                      <td className="st-xp">+{r.xpGained}</td>
                      <td>
                        <div className="stats-cur-row">
                          {CURRENCY_LIST.map((c) => {
                            const amt = r.currencyGained[c.id] ?? 0;
                            return (
                              <span
                                key={c.id}
                                style={{ color: amt > 0 ? c.color : '#4b5563' }}
                                title={c.name}
                              >
                                {c.glyph}
                                {amt}
                              </span>
                            );
                          })}
                        </div>
                      </td>
                      <td className="st-mono">
                        {totalKills}
                        {(r.killsByTier.rare > 0 || r.killsByTier.boss > 0) && (
                          <span className="st-elites">
                            {' '}
                            ({r.killsByTier.rare}R
                            {r.killsByTier.boss > 0 ? `/${r.killsByTier.boss}B` : ''})
                          </span>
                        )}
                      </td>
                      <td className="st-mono">
                        {r.chestsOpened}/{r.chestsTotal}
                      </td>
                      <td className="st-mono">
                        {r.damageDealt.toLocaleString()} /{' '}
                        <span className="st-taken">{r.damageTaken.toLocaleString()}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {confirmClear && (
        <ConfirmDialog
          title="Clear Map Statistics Log?"
          message={`This will permanently delete all ${runs.length} recorded map run(s) from IndexedDB. This action cannot be undone.`}
          confirmLabel="Clear Log"
          onCancel={() => setConfirmClear(false)}
          onConfirm={() => {
            setConfirmClear(false);
            onClear();
          }}
        />
      )}
    </div>
  );
}
