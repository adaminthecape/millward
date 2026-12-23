import { useState } from 'react';
import { CLASS_BY_ID, CLASS_LIST } from '../sim/data/classes';
import type { ClassId, InputMode } from '../sim/types';
import type { RunSaveData } from '../storage/saveDb';
import { ConfirmDialog } from './ConfirmDialog';

interface ClassSelectProps {
  selectedClassId: ClassId;
  inputMode: InputMode;
  gamepadConnected: boolean;
  savedRun: RunSaveData | null;
  mapRunsCount: number;
  onSelect: (id: ClassId) => void;
  onConfirm: (id: ClassId) => void;
  onContinueSave: () => void;
  onDeleteSave: () => void;
  onOpenMapStats: () => void;
}

export function ClassSelect({
  selectedClassId,
  inputMode,
  gamepadConnected,
  savedRun,
  mapRunsCount,
  onSelect,
  onConfirm,
  onContinueSave,
  onDeleteSave,
  onOpenMapStats,
}: ClassSelectProps) {
  const [pendingAction, setPendingAction] = useState<
    null | { kind: 'delete-save' } | { kind: 'overwrite-save'; classId: ClassId }
  >(null);

  const isGamepad = inputMode === 'gamepad';
  const savedClass = savedRun ? CLASS_BY_ID[savedRun.classId] : null;
  const savedEquipCount = savedRun
    ? Object.values(savedRun.equipped).filter(Boolean).length
    : 0;
  const savedStoneCount = savedRun
    ? Object.values(savedRun.currencies).reduce((sum, n) => sum + (n ?? 0), 0)
    : 0;

  const requestStartNewRun = (classId: ClassId) => {
    if (savedRun) {
      setPendingAction({ kind: 'overwrite-save', classId });
    } else {
      onConfirm(classId);
    }
  };

  return (
    <div className="class-select-backdrop">
      <div className="class-select-panel">
        <header className="class-select-header">
          <p className="eyebrow">ISOMETRIC ACTION RPG</p>
          <h1>Ashen Path</h1>
          <p className="subtitle">
            Choose your class to begin a new run, or resume your saved progress across the
            three regions.
          </p>
        </header>

        {savedRun && savedClass && (
          <div className="saved-run-banner ornate-panel">
            <div className="saved-run-info">
              <div className="saved-run-eyebrow">SAVED PROGRESS (INDEXEDDB)</div>
              <div className="saved-run-title">
                <strong style={{ color: savedClass.accentColor }}>{savedClass.name}</strong> ·{' '}
                {savedRun.regionName} ({savedRun.mapName})
              </div>
              <div className="saved-run-meta">
                Floor {savedRun.mapIndex} · {savedEquipCount} Equipped · {savedRun.backpack.length}{' '}
                in Backpack · {savedStoneCount} Stones
              </div>
            </div>
            <div className="saved-run-actions">
              <button type="button" className="primary-btn" onClick={onContinueSave}>
                Continue Run
                <span className="btn-glyph">{isGamepad ? 'Y' : 'Y'}</span>
              </button>
              <button
                type="button"
                className="hud-small-btn"
                onClick={() => setPendingAction({ kind: 'delete-save' })}
              >
                Clear Save
              </button>
            </div>
          </div>
        )}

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
                onDoubleClick={() => requestStartNewRun(cls.id)}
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
            {mapRunsCount > 0 && (
              <button type="button" className="hud-small-btn" onClick={onOpenMapStats}>
                Map Log ({mapRunsCount})
              </button>
            )}
          </div>

          <button
            type="button"
            className="primary-btn"
            onClick={() => requestStartNewRun(selectedClassId)}
          >
            Enter as {CLASS_LIST.find((c) => c.id === selectedClassId)?.name}
            <span className="btn-glyph">{isGamepad ? 'A' : 'Enter'}</span>
          </button>
        </footer>
      </div>

      {pendingAction?.kind === 'delete-save' && savedRun && savedClass && (
        <ConfirmDialog
          title="Delete Saved Progress?"
          message={`This will permanently delete your saved Lv.${savedRun.level ?? 1} ${savedClass.name} run on Floor ${savedRun.mapIndex}, including all equipped gear, backpack items, and currencies.`}
          confirmLabel="Delete Save"
          onCancel={() => setPendingAction(null)}
          onConfirm={() => {
            setPendingAction(null);
            onDeleteSave();
          }}
        />
      )}

      {pendingAction?.kind === 'overwrite-save' && savedRun && savedClass && (
        <ConfirmDialog
          title="Overwrite Saved Progress?"
          message={`Starting a new run as ${CLASS_BY_ID[pendingAction.classId].name} will overwrite your saved Lv.${savedRun.level ?? 1} ${savedClass.name} progress on Floor ${savedRun.mapIndex}.`}
          confirmLabel="Start New Run"
          onCancel={() => setPendingAction(null)}
          onConfirm={() => {
            const targetClass = pendingAction.classId;
            setPendingAction(null);
            onConfirm(targetClass);
          }}
        />
      )}
    </div>
  );
}
