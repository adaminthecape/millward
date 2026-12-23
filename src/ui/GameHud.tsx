import type { UiSnapshot } from '../sim/types';

interface GameHudProps {
  snapshot: UiSnapshot;
  onChangeClass: () => void;
}

export function GameHud({ snapshot, onChangeClass }: GameHudProps) {
  const isGamepad = snapshot.inputMode === 'gamepad';
  const hpPct = Math.max(0, Math.min(100, (snapshot.playerHp / snapshot.playerMaxHp) * 100));

  return (
    <div className="hud-layer">
      {/* Top-Left Region & Controls Info */}
      <div className="hud-top-left">
        <div className="hud-zone-card">
          <div className="hud-region">{snapshot.regionName}</div>
          <div className="hud-map-name">{snapshot.mapName}</div>
          <div className="hud-coords">
            Tile ({snapshot.playerPos.x.toFixed(1)}, {snapshot.playerPos.y.toFixed(1)}) ·{' '}
            {snapshot.playerName}
          </div>
        </div>

        <button type="button" className="hud-small-btn" onClick={onChangeClass}>
          Switch Class
        </button>
      </div>

      {/* Top-Right Input Mode & Compass */}
      <div className="hud-top-right">
        <div className="hud-mode-badge">
          <span className={`mode-dot ${isGamepad ? 'pad' : 'kb'}`} />
          {isGamepad ? 'Xbox / Controller' : 'Mouse & Keyboard'}
        </div>
        <div className="hud-objective">
          Head <strong>Northwest (↖)</strong> to the Portal
        </div>
      </div>

      {/* Portal Proximity Banner */}
      {snapshot.nearPortal && (
        <div className="hud-portal-prompt">
          <span className="prompt-key">{isGamepad ? 'A' : 'F'}</span>
          <span>Ashen Portal (Region transitions arrive in Phase 3)</span>
        </div>
      )}

      {/* Bottom Action Bar */}
      <div className="hud-bottom">
        <div className="hp-orb-wrap">
          <div className="hp-bar-track">
            <div className="hp-bar-fill" style={{ width: `${hpPct}%` }} />
          </div>
          <div className="hp-text">
            HP {Math.round(snapshot.playerHp)} / {snapshot.playerMaxHp}
          </div>
        </div>

        <div className="skill-bar">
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
              <kbd>LS</kbd> Move · <kbd>B</kbd> Dash · <kbd>X/Y/RB</kbd> Skills
            </>
          ) : (
            <>
              <kbd>LMB</kbd> Move · <kbd>Space</kbd> Dash · <kbd>Q/W/E</kbd> Skills
            </>
          )}
        </div>
      </div>
    </div>
  );
}
