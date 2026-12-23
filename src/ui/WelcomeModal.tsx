import { useEffect, useRef } from 'react';
import type { MenuNavEvents } from '../sim/input/inputManager';
import { registerWelcomeNavHandler } from './store';

interface WelcomeModalProps {
  playerName: string;
  isGamepad: boolean;
  onBegin: () => void;
  onSkipAll: () => void;
}

export function WelcomeModal({
  playerName,
  isGamepad,
  onBegin,
  onSkipAll,
}: WelcomeModalProps) {
  const actionsRef = useRef({ onBegin, onSkipAll });
  actionsRef.current = { onBegin, onSkipAll };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space' || e.code === 'Escape') {
        e.preventDefault();
        actionsRef.current.onBegin();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const handleNav = (ev: MenuNavEvents) => {
      if (ev.confirm || ev.cancel || ev.toggleInventory) {
        actionsRef.current.onBegin();
      } else if (ev.actionX) {
        actionsRef.current.onSkipAll();
      }
    };
    registerWelcomeNavHandler(handleNav);
    return () => registerWelcomeNavHandler(null);
  }, []);

  return (
    <div className="modal-backdrop" onMouseDown={onBegin}>
      <div
        className="welcome-modal ornate-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-modal-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="welcome-header">
          <div>
            <p className="eyebrow">THE ASHEN SANCTUARY · SAFE HIDEOUT</p>
            <h2 id="welcome-modal-title">Welcome, {playerName}</h2>
          </div>
          <button
            type="button"
            className="inv-close-btn"
            onClick={onBegin}
            aria-label="Close welcome banner"
          >
            ✕
          </button>
        </div>

        <p className="welcome-lead">
          The Sanctuary is your personal base between runs. Pick either glowing portal to jump
          straight into combat and loot:
        </p>

        <div className="welcome-paths">
          <div className="welcome-path-card path-overworld">
            <div className="welcome-path-badge">START HERE · EAST</div>
            <h3>Havenbrook Portal</h3>
            <p>
              Step into the connected Overworld—meet villagers in Havenbrook, roam frontier roads,
              and discover side dungeons.
            </p>
          </div>
          <div className="welcome-path-card path-waygate">
            <div className="welcome-path-badge">DUNGEONS · NORTHWEST</div>
            <h3>The Waygate</h3>
            <p>
              Launch instanced Campaign stages, endless Sunken Descent floors, and craftable
              Waystone maps directly.
            </p>
          </div>
        </div>

        <div className="welcome-controls-strip">
          {isGamepad ? (
            <>
              <span>
                <kbd>LS</kbd> Move
              </span>
              <span>
                <kbd>X / Y / RB</kbd> Skills
              </span>
              <span>
                <kbd>B</kbd> Dash
              </span>
              <span>
                <kbd>A</kbd> Interact / Loot
              </span>
              <span>
                <kbd>Menu</kbd> Bag &amp; Gear
              </span>
            </>
          ) : (
            <>
              <span>
                <kbd>LMB</kbd> Move
              </span>
              <span>
                <kbd>Q / W / E</kbd> Skills
              </span>
              <span>
                <kbd>Space</kbd> Dash
              </span>
              <span>
                <kbd>F</kbd> Interact / Loot
              </span>
              <span>
                <kbd>I</kbd> Bag &amp; Gear
              </span>
            </>
          )}
        </div>

        <div className="welcome-actions">
          <button type="button" className="secondary-btn" onClick={onSkipAll}>
            Skip Guide Tips
            {isGamepad && <span className="btn-glyph">X</span>}
          </button>
          <button type="button" className="primary-btn" onClick={onBegin} autoFocus>
            Begin Adventure
            <span className="btn-glyph">{isGamepad ? 'A' : 'Enter'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
