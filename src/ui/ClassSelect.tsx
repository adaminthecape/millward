import { CLASS_LIST } from '../sim/data/classes';
import type { ClassId, InputMode } from '../sim/types';

interface ClassSelectProps {
  selectedClassId: ClassId;
  inputMode: InputMode;
  gamepadConnected: boolean;
  onSelect: (id: ClassId) => void;
  onConfirm: (id: ClassId) => void;
}

export function ClassSelect({
  selectedClassId,
  inputMode,
  gamepadConnected,
  onSelect,
  onConfirm,
}: ClassSelectProps) {
  const isGamepad = inputMode === 'gamepad';

  return (
    <div className="class-select-backdrop">
      <div className="class-select-panel">
        <header className="class-select-header">
          <p className="eyebrow">PHASE 1 · ISOMETRIC ARPG</p>
          <h1>Ashen Path</h1>
          <p className="subtitle">
            Choose your class to enter the Ashen Courtyard. Navigate northwest toward the
            portal using click-to-move or an Xbox / handheld controller.
          </p>
        </header>

        <div className="class-grid" role="radiogroup" aria-label="Choose Class">
          {CLASS_LIST.map((cls) => {
            const isSelected = cls.id === selectedClassId;
            return (
              <button
                key={cls.id}
                type="button"
                className={`class-card ${isSelected ? 'selected' : ''}`}
                style={{ '--accent': cls.accentColor } as React.CSSProperties}
                onClick={() => onSelect(cls.id)}
                onDoubleClick={() => onConfirm(cls.id)}
              >
                <div className="class-card-top">
                  <span className="class-badge" style={{ background: cls.accentColor }} />
                  <div>
                    <h2>{cls.name}</h2>
                    <span className="class-title">{cls.title}</span>
                  </div>
                </div>

                <p className="class-desc">{cls.description}</p>

                <div className="stat-row">
                  <div>
                    <span>HP</span>
                    <strong>{cls.baseStats.maxHp}</strong>
                  </div>
                  <div>
                    <span>ARMOR</span>
                    <strong>{cls.baseStats.armor}</strong>
                  </div>
                  <div>
                    <span>POWER</span>
                    <strong>{cls.baseStats.power}</strong>
                  </div>
                  <div>
                    <span>SPEED</span>
                    <strong>{cls.baseStats.moveSpeed.toFixed(1)}</strong>
                  </div>
                </div>

                <div className="class-skills-preview">
                  {Object.values(cls.skills).map((skill) => (
                    <div key={skill.id} className="skill-pill">
                      <span className="skill-pill-name">{skill.name}</span>
                      <span className="skill-pill-tags">{skill.tags.join(' · ')}</span>
                    </div>
                  ))}
                </div>
              </button>
            );
          })}
        </div>

        <footer className="class-select-footer">
          <div className="control-hints">
            {isGamepad ? (
              <span>
                <kbd>D-Pad / Stick</kbd> Choose &nbsp;·&nbsp; <kbd>A</kbd> Enter Courtyard
              </span>
            ) : (
              <span>
                <kbd>Click</kbd> or <kbd>← / →</kbd> Choose &nbsp;·&nbsp; <kbd>Enter</kbd> Start
              </span>
            )}
            {gamepadConnected && <span className="pad-pill">Controller Connected</span>}
          </div>

          <button
            type="button"
            className="primary-btn"
            onClick={() => onConfirm(selectedClassId)}
          >
            Enter as {CLASS_LIST.find((c) => c.id === selectedClassId)?.name}
            <span className="btn-glyph">{isGamepad ? 'A' : 'Enter'}</span>
          </button>
        </footer>
      </div>
    </div>
  );
}
