import type { UiSnapshot } from '../sim/types';
import { Minimap } from './Minimap';

interface GameHudProps {
  snapshot: UiSnapshot;
  onRespawn: () => void;
  onChangeClass: () => void;
}

export function GameHud({ snapshot, onRespawn, onChangeClass }: GameHudProps) {
  const isGamepad = snapshot.inputMode === 'gamepad';
  const hpPct = Math.max(0, Math.min(100, (snapshot.playerHp / snapshot.playerMaxHp) * 100));
  const target = snapshot.focusedEnemy;

  return (
    <div className="hud-layer">
      {/* Top-Left Region & Floor Info */}
      <div className="hud-top-left">
        <div className="hud-zone-card ornate-panel">
          <div className="hud-region">{snapshot.regionName}</div>
          <div className="hud-map-name">{snapshot.mapName}</div>
          <div className="hud-coords">
            {snapshot.playerName} · Foes:{' '}
            <strong>
              {snapshot.enemiesRemaining}/{snapshot.enemiesTotal}
            </strong>{' '}
            · Caches:{' '}
            <strong>
              {snapshot.chestsOpened}/{snapshot.chestsTotal}
            </strong>
          </div>
        </div>

        <button type="button" className="hud-small-btn" onClick={onChangeClass}>
          Switch Class
        </button>
      </div>

      {/* Top-Center PoE-style Enemy Target Frame */}
      {target && !snapshot.playerDead && (
        <div className={`hud-target-card ornate-panel tier-${target.tier}`}>
          <div className="target-header">
            <span className="target-name">{target.name}</span>
            <span className="target-hp-num">
              {target.hp} / {target.maxHp}
            </span>
          </div>
          <div className="target-hp-track">
            <div
              className="target-hp-fill"
              style={{
                width: `${Math.max(0, Math.min(100, (target.hp / target.maxHp) * 100))}%`,
              }}
            />
          </div>
          {target.modifiers.length > 0 && (
            <div className="target-mods">
              {target.modifiers.map((mod) => (
                <span key={mod} className="target-mod-pill">
                  {mod}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Top-Right Minimap & Input Mode */}
      <div className="hud-top-right">
        <Minimap visible={snapshot.showMinimap} />
        <div className="hud-mode-badge">
          <span className={`mode-dot ${isGamepad ? 'pad' : 'kb'}`} />
          {isGamepad ? 'Xbox / Controller' : 'Mouse & Keyboard'} ·{' '}
          <kbd>{isGamepad ? 'View' : 'M'}</kbd> Map
        </div>
      </div>

      {/* Interact Prompt (Chest or NW Portal) */}
      {!snapshot.playerDead && (snapshot.nearChest || snapshot.nearPortal) && (
        <div className="hud-portal-prompt">
          <span className="prompt-key">{isGamepad ? 'A' : 'F'}</span>
          <span>
            {snapshot.nearChest
              ? 'Open Treasure Cache (or click)'
              : `Enter Ashen Portal → Floor ${snapshot.mapIndex + 1}`}
          </span>
        </div>
      )}

      {/* Bottom-Left Glowing Glass Health Orb (PoE style) */}
      <div className="orb-corner-left">
        <div className="health-orb-frame">
          <div className="health-orb-glass">
            <div className="health-orb-liquid" style={{ height: `${hpPct}%` }} />
            <div className="health-orb-gloss" />
            <div className="health-orb-readout">
              <strong>{Math.round(snapshot.playerHp)}</strong>
              <span>/{snapshot.playerMaxHp}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom-Center Ornate Skill Bar */}
      <div className="hud-bottom">
        <div className="skill-bar ornate-panel">
          {snapshot.skills.map((skill) => {
            const onCd = skill.remainingCooldown > 0.01;
            const cdPct = onCd ? (skill.remainingCooldown / skill.cooldown) * 100 : 0;
            return (
              <div
                key={skill.id}
                className={`skill-slot ${onCd ? 'on-cd' : ''}`}
                style={{ '--skill-accent': skill.accentColor } as React.CSSProperties}
              >
                <span className="skill-glyph">
                  {isGamepad ? skill.xboxLabel : skill.keyLabel}
                </span>
                <span className="skill-name">{skill.name}</span>
                {onCd && (
                  <>
                    <div className="skill-cd-overlay" style={{ height: `${cdPct}%` }} />
                    <span className="skill-cd-num">
                      {skill.remainingCooldown.toFixed(1)}
                    </span>
                  </>
                )}
              </div>
            );
          })}
        </div>

        <div className="hud-move-tip">
          {isGamepad ? (
            <>
              <kbd>LS</kbd> Move · <kbd>RS</kbd> Aim · <kbd>X/Y/RB</kbd> Skills ·{' '}
              <kbd>B</kbd> Dash · <kbd>A</kbd> Interact
            </>
          ) : (
            <>
              <kbd>LMB</kbd> Move · <kbd>Shift</kbd> Stand Still · <kbd>Q/W/E</kbd> Skills ·{' '}
              <kbd>Space</kbd> Dash · <kbd>F</kbd> Interact
            </>
          )}
        </div>
      </div>

      {/* Death / Respawn Overlay */}
      {snapshot.playerDead && (
        <div className="death-backdrop">
          <div className="death-panel ornate-panel">
            <h2>You Have Fallen</h2>
            <p>
              The guardians of {snapshot.mapName} overwhelmed you. Dodge crimson floor
              telegraphs with {isGamepad ? 'B' : 'Space'} and try again.
            </p>
            <div className="death-actions">
              <button type="button" className="primary-btn" onClick={onRespawn}>
                Respawn
                <span className="btn-glyph">{isGamepad ? 'A' : 'Enter'}</span>
              </button>
              <button type="button" className="secondary-btn" onClick={onChangeClass}>
                Switch Class
                <span className="btn-glyph">{isGamepad ? 'B' : 'Esc'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
