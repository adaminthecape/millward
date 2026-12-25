import { useEffect, useRef, useState } from 'react';
import { CLASS_BY_ID, CLASS_LIST } from '../sim/data/classes';
import type { ClassId, InputMode } from '../sim/types';
import {
  buildSaveExportBundle,
  loadGlobalStashFromDb,
  parseSaveImportJson,
  type RunSaveData,
} from '../storage/saveDb';
import { ClassPreviewScene } from './ClassPreviewScene';
import { ConfirmDialog } from './ConfirmDialog';
import { registerClassSelectNavHandler } from './store';
import { useTinyScreen } from './useTinyScreen';

interface ClassSelectProps {
  selectedClassId: ClassId;
  inputMode: InputMode;
  gamepadConnected: boolean;
  savedRuns: RunSaveData[];
  mapRunsCount: number;
  onSelect: (id: ClassId) => void;
  onConfirm: (id: ClassId, characterName?: string) => void;
  onContinueSave: (saveId: string) => void;
  onDeleteSave: (saveId: string) => void;
  onRenameSave: (saveId: string, name: string) => void;
  onImportSaves: (saves: RunSaveData[]) => number;
  onOpenMapStats: () => void;
  onOpenControls: () => void;
  onOpenSettings: () => void;
}

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(timestamp).toLocaleDateString();
}

export function ClassSelect({
  selectedClassId,
  inputMode,
  gamepadConnected,
  savedRuns,
  mapRunsCount,
  onSelect,
  onConfirm,
  onContinueSave,
  onDeleteSave,
  onRenameSave,
  onImportSaves,
  onOpenMapStats,
  onOpenControls,
  onOpenSettings,
}: ClassSelectProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [transferFeedback, setTransferFeedback] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [activeTab, setActiveTab] = useState<'saves' | 'new-char'>(
    savedRuns.length > 0 ? 'saves' : 'new-char',
  );
  const [selectedSaveIndex, setSelectedSaveIndex] = useState(0);
  const [newCharName, setNewCharName] = useState('');
  const [renamingSaveId, setRenamingSaveId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [pendingDeleteSave, setPendingDeleteSave] = useState<RunSaveData | null>(null);
  const prevSavesCountRef = useRef(savedRuns.length);
  const selectedSaveRowRef = useRef<HTMLDivElement | null>(null);

  const isTiny = useTinyScreen();
  const isGamepad = inputMode === 'gamepad';
  const hasSaves = savedRuns.length > 0;
  const clampedSaveIndex = hasSaves ? Math.min(selectedSaveIndex, savedRuns.length - 1) : 0;
  const resolvedTab: 'saves' | 'new-char' = hasSaves ? activeTab : 'new-char';

  useEffect(() => {
    if (savedRuns.length === 0) {
      setActiveTab('new-char');
      setSelectedSaveIndex(0);
    } else if (prevSavesCountRef.current === 0) {
      setActiveTab('saves');
      setSelectedSaveIndex(0);
    } else if (selectedSaveIndex >= savedRuns.length) {
      setSelectedSaveIndex(savedRuns.length - 1);
    }
    prevSavesCountRef.current = savedRuns.length;
  }, [savedRuns.length, selectedSaveIndex]);

  useEffect(() => {
    if (resolvedTab === 'saves') {
      selectedSaveRowRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [clampedSaveIndex, resolvedTab]);

  useEffect(() => {
    registerClassSelectNavHandler((nav) => {
      if (pendingDeleteSave) {
        if (nav.cancel) {
          setPendingDeleteSave(null);
        }
        return;
      }

      // Let native text inputs handle keyboard typing cleanly
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
        if (nav.cancel && renamingSaveId) {
          setRenamingSaveId(null);
        }
        return;
      }

      if (nav.actionY && savedRuns.length > 0) {
        onContinueSave(savedRuns[0].id);
        return;
      }

      if ((nav.lb || nav.rb) && savedRuns.length > 0) {
        setActiveTab((prev) => (prev === 'saves' ? 'new-char' : 'saves'));
        return;
      }

      if (resolvedTab === 'saves' && savedRuns.length > 0) {
        if (nav.up) {
          setSelectedSaveIndex((i) => Math.max(0, i - 1));
        } else if (nav.down) {
          setSelectedSaveIndex((i) => Math.min(savedRuns.length - 1, i + 1));
        } else if (nav.confirm) {
          const target = savedRuns[clampedSaveIndex];
          if (target) onContinueSave(target.id);
        } else if (nav.actionX) {
          const target = savedRuns[clampedSaveIndex];
          if (target) setPendingDeleteSave(target);
        }
      } else {
        if (nav.left || nav.right) {
          const idx = CLASS_LIST.findIndex((c) => c.id === selectedClassId);
          const delta = nav.right ? 1 : -1;
          const next = CLASS_LIST[(idx + delta + CLASS_LIST.length) % CLASS_LIST.length];
          onSelect(next.id);
        } else if (nav.confirm) {
          onConfirm(selectedClassId, newCharName.trim() || undefined);
        }
      }
    });

    return () => registerClassSelectNavHandler(null);
  }, [
    resolvedTab,
    clampedSaveIndex,
    newCharName,
    onConfirm,
    onContinueSave,
    onSelect,
    pendingDeleteSave,
    renamingSaveId,
    savedRuns,
    selectedClassId,
  ]);

  const startNewCharacter = (classId: ClassId) => {
    onConfirm(classId, newCharName.trim() || undefined);
    setNewCharName('');
  };

  const commitRename = (saveId: string) => {
    const trimmed = renameDraft.trim();
    if (trimmed) {
      onRenameSave(saveId, trimmed);
    }
    setRenamingSaveId(null);
  };

  const downloadJson = (filename: string, payload: unknown) => {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportAll = async () => {
    if (savedRuns.length === 0) return;
    const stash = await loadGlobalStashFromDb();
    const bundle = buildSaveExportBundle(savedRuns, stash);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadJson(`millward-backup-${stamp}.json`, bundle);
    setTransferFeedback({
      kind: 'ok',
      text: `Exported ${savedRuns.length} character${savedRuns.length === 1 ? '' : 's'} to JSON.`,
    });
  };

  const handleExportSingle = (save: RunSaveData) => {
    const safeName = (save.name || save.classId).toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadJson(`millward-${safeName}.json`, buildSaveExportBundle([save]));
    setTransferFeedback({ kind: 'ok', text: `Exported "${save.name || save.classId}".` });
  };

  const handleImportFile = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const result = parseSaveImportJson(text);
      if ('error' in result) {
        setTransferFeedback({ kind: 'err', text: result.error });
        return;
      }
      const count = onImportSaves(result.saves);
      setActiveTab('saves');
      setSelectedSaveIndex(0);
      setTransferFeedback({
        kind: 'ok',
        text: `Imported ${count} character${count === 1 ? '' : 's'}.`,
      });
    } catch {
      setTransferFeedback({ kind: 'err', text: 'Failed to read the selected file.' });
    }
  };

  const selectedClassDef = CLASS_LIST.find((c) => c.id === selectedClassId) ?? CLASS_LIST[0];
  const selectedSave = hasSaves ? savedRuns[clampedSaveIndex] : null;
  const selectedSaveCls = selectedSave ? CLASS_BY_ID[selectedSave.classId] : null;

  if (isTiny) {
    return (
      <div className="class-select-backdrop class-select-tiny-backdrop">
        <div className="class-select-tiny-panel">
          <header className="tiny-cs-topbar">
            <div className="tiny-cs-brand">
              <h1>Millward</h1>
              {hasSaves && (
                <div className="tiny-cs-tabs" role="tablist" aria-label="Character Screen">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={resolvedTab === 'saves'}
                    className={`tiny-cs-tab ${resolvedTab === 'saves' ? 'active' : ''}`}
                    onClick={() => setActiveTab('saves')}
                  >
                    Saves ({savedRuns.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={resolvedTab === 'new-char'}
                    className={`tiny-cs-tab ${resolvedTab === 'new-char' ? 'active' : ''}`}
                    onClick={() => setActiveTab('new-char')}
                  >
                    + New
                  </button>
                </div>
              )}
            </div>

            <div className="tiny-cs-utils">
              {!hasSaves && (
                <button
                  type="button"
                  className="hud-small-btn"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Import
                </button>
              )}
              <button type="button" className="hud-small-btn" onClick={onOpenControls}>
                Controls
              </button>
              <button type="button" className="hud-small-btn accent-btn" onClick={onOpenSettings}>
                Settings
              </button>
              {mapRunsCount > 0 && (
                <button type="button" className="hud-small-btn" onClick={onOpenMapStats}>
                  Log ({mapRunsCount})
                </button>
              )}
            </div>
          </header>

          {transferFeedback && (
            <div className={`save-transfer-feedback ${transferFeedback.kind}`} role="status">
              <span>{transferFeedback.text}</span>
              <button
                type="button"
                className="hud-small-btn"
                onClick={() => setTransferFeedback(null)}
              >
                ×
              </button>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              void handleImportFile(file);
              e.target.value = '';
            }}
          />

          <div className="tiny-cs-body">
            {hasSaves && resolvedTab === 'saves' && (
              <section className="tiny-cs-saves" aria-label="Saved Characters">
                <div className="tiny-cs-saves-bar">
                  <span className="saved-run-eyebrow">
                    SAVED ({savedRuns.length}) · LOCAL
                  </span>
                  <div className="tiny-cs-saves-tools">
                    <button
                      type="button"
                      className="hud-small-btn"
                      onClick={() => void handleExportAll()}
                    >
                      Export All
                    </button>
                    <button
                      type="button"
                      className="hud-small-btn"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Import
                    </button>
                  </div>
                </div>

                <div className="tiny-cs-saves-list" role="listbox" aria-label="Saved Characters">
                  {savedRuns.map((save, idx) => {
                    const cls = CLASS_BY_ID[save.classId];
                    if (!cls) return null;
                    const equipCount = Object.values(save.equipped).filter(Boolean).length;
                    const isSelected = idx === clampedSaveIndex;
                    const isRenaming = renamingSaveId === save.id;

                    return (
                      <div
                        key={save.id}
                        ref={isSelected ? selectedSaveRowRef : null}
                        role="option"
                        aria-selected={isSelected}
                        className={`tiny-cs-save-row ${isSelected ? 'selected' : ''}`}
                        style={{ '--accent': cls.accentColor } as React.CSSProperties}
                        onClick={() => setSelectedSaveIndex(idx)}
                      >
                        <div className="tiny-cs-save-main">
                          <span className="saved-run-dot" style={{ background: cls.accentColor }} />
                          {isRenaming ? (
                            <input
                              type="text"
                              className="saved-run-rename-input"
                              value={renameDraft}
                              maxLength={24}
                              autoFocus
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onBlur={() => commitRename(save.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  commitRename(save.id);
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  setRenamingSaveId(null);
                                }
                              }}
                            />
                          ) : (
                            <strong className="tiny-cs-save-name">{save.name || cls.name}</strong>
                          )}
                          <span className="saved-run-class-tag" style={{ color: cls.accentColor }}>
                            Lv.{save.level ?? 1} {cls.name}
                          </span>
                          <span className="tiny-cs-save-meta">
                            {save.mapName} · Fl.{save.mapIndex} · {equipCount} Gear ·{' '}
                            {formatRelativeTime(save.savedAt)}
                          </span>
                        </div>
                        <div className="tiny-cs-save-actions" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="primary-btn tiny-cs-row-play"
                            onClick={() => onContinueSave(save.id)}
                          >
                            Play
                          </button>
                          <button
                            type="button"
                            className="hud-small-btn"
                            onClick={() => {
                              setRenamingSaveId(save.id);
                              setRenameDraft(save.name || cls.name);
                            }}
                          >
                            Rename
                          </button>
                          <button
                            type="button"
                            className="hud-small-btn"
                            onClick={() => handleExportSingle(save)}
                          >
                            Export
                          </button>
                          <button
                            type="button"
                            className="hud-small-btn saved-run-delete-btn"
                            onClick={() => setPendingDeleteSave(save)}
                          >
                            Del
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {resolvedTab === 'new-char' && (
              <section className="tiny-cs-new" aria-label="New Character">
                <div className="tiny-cs-selector-row">
                  <div className="tiny-cs-class-pills" role="radiogroup" aria-label="Choose Class">
                    {CLASS_LIST.map((cls) => {
                      const isSelected = cls.id === selectedClassId;
                      return (
                        <button
                          key={cls.id}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          className={`tiny-cs-class-pill ${isSelected ? 'selected' : ''}`}
                          style={{ '--accent': cls.accentColor } as React.CSSProperties}
                          onClick={() => onSelect(cls.id)}
                        >
                          <span className="tiny-cs-pill-dot" style={{ background: cls.accentColor }} />
                          <span className="tiny-cs-pill-name">{cls.name}</span>
                        </button>
                      );
                    })}
                  </div>

                  <input
                    type="text"
                    aria-label="Character Name"
                    className="char-name-input tiny-cs-name-input"
                    maxLength={24}
                    placeholder={`Name (${selectedClassDef.name})`}
                    value={newCharName}
                    onChange={(e) => setNewCharName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        startNewCharacter(selectedClassId);
                      }
                    }}
                  />
                </div>

                <div
                  className="tiny-cs-detail-card"
                  style={{ '--accent': selectedClassDef.accentColor } as React.CSSProperties}
                >
                  <ClassPreviewScene
                    classId={selectedClassDef.id}
                    accentColor={selectedClassDef.accentColor}
                  />

                  <div className="tiny-cs-detail-overlay">
                    <div className="tiny-cs-detail-info">
                      <div className="tiny-cs-detail-title">
                        <span
                          className="tiny-cs-detail-bar"
                          style={{ background: selectedClassDef.accentColor }}
                        />
                        <div>
                          <h2>{selectedClassDef.name}</h2>
                          <span className="class-title">{selectedClassDef.title}</span>
                        </div>
                      </div>

                      <div className="tiny-cs-stats">
                        <div>
                          <span>HP</span>
                          <strong>{selectedClassDef.baseStats.maxHp}</strong>
                        </div>
                        <div>
                          <span>ARM</span>
                          <strong>{selectedClassDef.baseStats.armor}</strong>
                        </div>
                        <div>
                          <span>PWR</span>
                          <strong>{selectedClassDef.baseStats.power}</strong>
                        </div>
                        <div>
                          <span>SPD</span>
                          <strong>{selectedClassDef.baseStats.moveSpeed.toFixed(1)}</strong>
                        </div>
                      </div>

                      <p className="tiny-cs-desc">{selectedClassDef.description}</p>
                    </div>

                    <div className="tiny-cs-skills">
                      {Object.values(selectedClassDef.skills).map((skill) => (
                        <div key={skill.id} className="tiny-cs-skill-chip">
                          <span className="skill-pill-name">{skill.name}</span>
                          <span className="skill-pill-tags">{skill.tags.join(' · ')}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </section>
            )}
          </div>

          <footer className="tiny-cs-footer">
            <div className="tiny-cs-footer-meta">
              {gamepadConnected && <span className="pad-pill">Controller Ready</span>}
              {!gamepadConnected && (
                <span className="tiny-cs-stash-hint">Global Stash shared across all saves</span>
              )}
            </div>

            {resolvedTab === 'saves' && selectedSave && selectedSaveCls ? (
              <button
                type="button"
                className="primary-btn tiny-cs-cta"
                onClick={() => onContinueSave(selectedSave.id)}
              >
                Continue {selectedSave.name || selectedSaveCls.name}
                {isGamepad && <span className="btn-glyph">A</span>}
              </button>
            ) : (
              <button
                type="button"
                className="primary-btn tiny-cs-cta"
                onClick={() => startNewCharacter(selectedClassId)}
              >
                Create {newCharName.trim() || selectedClassDef.name}
                {isGamepad && <span className="btn-glyph">A</span>}
              </button>
            )}
          </footer>
        </div>

        {pendingDeleteSave && CLASS_BY_ID[pendingDeleteSave.classId] && (
          <ConfirmDialog
            title="Delete Saved Character?"
            message={`This will permanently delete "${pendingDeleteSave.name || CLASS_BY_ID[pendingDeleteSave.classId].name}" (Lv.${pendingDeleteSave.level ?? 1} ${CLASS_BY_ID[pendingDeleteSave.classId].name}, Floor ${pendingDeleteSave.mapIndex}), including all equipped gear, backpack items, and currencies. Your Global Stash will not be affected.`}
            confirmLabel="Delete Save"
            onCancel={() => setPendingDeleteSave(null)}
            onConfirm={() => {
              const id = pendingDeleteSave.id;
              setPendingDeleteSave(null);
              onDeleteSave(id);
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="class-select-backdrop">
      <div className="class-select-panel">
        <header className="class-select-header">
          <p className="eyebrow">ISOMETRIC ACTION RPG</p>
          <h1>Millward</h1>
          <p className="subtitle">
            Continue an existing character or create a new one. Global Stash is shared across all
            saves.
          </p>
        </header>

        {hasSaves && (
          <div className="class-select-tabs" role="tablist" aria-label="Character Screen">
            <button
              type="button"
              role="tab"
              aria-selected={resolvedTab === 'saves'}
              className={`class-select-tab-btn ${resolvedTab === 'saves' ? 'active' : ''}`}
              onClick={() => setActiveTab('saves')}
            >
              Saved Characters ({savedRuns.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={resolvedTab === 'new-char'}
              className={`class-select-tab-btn ${resolvedTab === 'new-char' ? 'active' : ''}`}
              onClick={() => setActiveTab('new-char')}
            >
              + New Character
            </button>
            {isGamepad && (
              <span className="class-select-tab-hint">
                <kbd>LB / RB</kbd> Switch Tab
              </span>
            )}
          </div>
        )}

        <div className="class-select-body">
          {hasSaves && resolvedTab === 'saves' && (
            <section
              className="saved-runs-section ornate-panel section-focused"
              aria-label="Saved Characters"
            >
              <div className="saved-runs-header">
                <div className="saved-run-eyebrow">
                  SAVED CHARACTERS ({savedRuns.length}) · STORED LOCALLY
                </div>
                <div className="saved-runs-tools">
                  {isGamepad && (
                    <div className="saved-runs-hint">
                      <kbd>A</kbd> Continue · <kbd>X</kbd> Delete
                    </div>
                  )}
                  <button
                    type="button"
                    className="hud-small-btn"
                    onClick={() => void handleExportAll()}
                  >
                    Export All
                  </button>
                  <button
                    type="button"
                    className="hud-small-btn"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Import JSON
                  </button>
                </div>
              </div>

              <div className="saved-runs-list" role="listbox" aria-label="Saved Characters">
                {savedRuns.map((save, idx) => {
                  const cls = CLASS_BY_ID[save.classId];
                  if (!cls) return null;
                  const equipCount = Object.values(save.equipped).filter(Boolean).length;
                  const stoneCount = Object.values(save.currencies).reduce(
                    (sum, n) => sum + (n ?? 0),
                    0,
                  );
                  const isSelected = idx === clampedSaveIndex;
                  const isRenaming = renamingSaveId === save.id;

                  return (
                    <div
                      key={save.id}
                      ref={isSelected ? selectedSaveRowRef : null}
                      role="option"
                      aria-selected={isSelected}
                      className={`saved-run-row ${isSelected ? 'selected' : ''}`}
                      style={{ '--accent': cls.accentColor } as React.CSSProperties}
                      onClick={() => setSelectedSaveIndex(idx)}
                      onDoubleClick={() => {
                        if (!isRenaming) onContinueSave(save.id);
                      }}
                    >
                      <div className="saved-run-info">
                        <div className="saved-run-title">
                          <span className="saved-run-dot" style={{ background: cls.accentColor }} />
                          {isRenaming ? (
                            <input
                              type="text"
                              className="saved-run-rename-input"
                              value={renameDraft}
                              maxLength={24}
                              autoFocus
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onBlur={() => commitRename(save.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  commitRename(save.id);
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  setRenamingSaveId(null);
                                }
                              }}
                            />
                          ) : (
                            <strong>{save.name || cls.name}</strong>
                          )}
                          <span className="saved-run-class-tag" style={{ color: cls.accentColor }}>
                            Lv.{save.level ?? 1} {cls.name}
                          </span>
                          <span className="saved-run-time">{formatRelativeTime(save.savedAt)}</span>
                        </div>
                        <div className="saved-run-meta">
                          {save.regionName} ({save.mapName}) · Floor {save.mapIndex} · {equipCount}{' '}
                          Equipped · {save.backpack.length} Bag · {stoneCount} Stones
                        </div>
                      </div>

                      <div className="saved-run-actions" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="primary-btn saved-run-continue-btn"
                          onClick={() => onContinueSave(save.id)}
                        >
                          Continue
                          {idx === 0 && <span className="btn-glyph">Y</span>}
                        </button>
                        <button
                          type="button"
                          className="hud-small-btn"
                          title="Export character JSON"
                          onClick={() => handleExportSingle(save)}
                        >
                          Export
                        </button>
                        <button
                          type="button"
                          className="hud-small-btn"
                          title="Rename character"
                          onClick={() => {
                            setRenamingSaveId(save.id);
                            setRenameDraft(save.name || cls.name);
                          }}
                        >
                          Rename
                        </button>
                        <button
                          type="button"
                          className="hud-small-btn saved-run-delete-btn"
                          title="Delete save"
                          onClick={() => setPendingDeleteSave(save)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {transferFeedback && (
            <div className={`save-transfer-feedback ${transferFeedback.kind}`} role="status">
              <span>{transferFeedback.text}</span>
              <button
                type="button"
                className="hud-small-btn"
                onClick={() => setTransferFeedback(null)}
              >
                ×
              </button>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              void handleImportFile(file);
              e.target.value = '';
            }}
          />

          {resolvedTab === 'new-char' && (
            <section className="new-char-section" aria-label="New Character">
              <div className="new-char-header">
                <div className="saved-run-eyebrow">NEW CHARACTER</div>
                <label className="char-name-field">
                  <span>Name</span>
                  <input
                    type="text"
                    className="char-name-input"
                    maxLength={24}
                    placeholder={`Optional (defaults to ${selectedClassDef.name})`}
                    value={newCharName}
                    onChange={(e) => setNewCharName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        startNewCharacter(selectedClassId);
                      }
                    }}
                  />
                </label>
              </div>

              <div className="class-grid section-focused" role="radiogroup" aria-label="Choose Class">
                {CLASS_LIST.map((cls) => {
                  const isSelected = cls.id === selectedClassId;
                  return (
                    <button
                      key={cls.id}
                      type="button"
                      className={`class-card ${isSelected ? 'selected' : ''}`}
                      style={{ '--accent': cls.accentColor } as React.CSSProperties}
                      onClick={() => onSelect(cls.id)}
                      onDoubleClick={() => startNewCharacter(cls.id)}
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
            </section>
          )}
        </div>

        <footer className="class-select-footer">
          <div className="control-hints">
            {isGamepad ? (
              <span>
                <kbd>{resolvedTab === 'saves' ? 'D-Pad ↑ / ↓' : 'D-Pad ← / →'}</kbd> Navigate
                &nbsp;·&nbsp; <kbd>A</kbd>{' '}
                {resolvedTab === 'saves' ? 'Continue' : 'Create'}
                {hasSaves ? (
                  <>
                    {' '}
                    &nbsp;·&nbsp; <kbd>Y</kbd> Quick Continue
                  </>
                ) : null}
              </span>
            ) : (
              <span>
                <kbd>{resolvedTab === 'saves' ? '↑ / ↓' : '← / →'}</kbd> Navigate &nbsp;·&nbsp;{' '}
                <kbd>Enter</kbd> {resolvedTab === 'saves' ? 'Continue' : 'Create'}
              </span>
            )}
            {gamepadConnected && <span className="pad-pill">Controller Connected</span>}
            {!hasSaves && (
              <button
                type="button"
                className="hud-small-btn"
                onClick={() => fileInputRef.current?.click()}
              >
                Import Save
              </button>
            )}
            <button type="button" className="hud-small-btn" onClick={onOpenControls}>
              Controls (?)
            </button>
            <button type="button" className="hud-small-btn accent-btn" onClick={onOpenSettings}>
              Settings
            </button>
            {mapRunsCount > 0 && (
              <button type="button" className="hud-small-btn" onClick={onOpenMapStats}>
                Map Log ({mapRunsCount})
              </button>
            )}
          </div>

          {resolvedTab === 'saves' && selectedSave && selectedSaveCls ? (
            <button
              type="button"
              className="primary-btn"
              onClick={() => onContinueSave(selectedSave.id)}
            >
              Continue {selectedSave.name || selectedSaveCls.name}
              <span className="btn-glyph">{isGamepad ? 'A' : 'Enter'}</span>
            </button>
          ) : (
            <button
              type="button"
              className="primary-btn"
              onClick={() => startNewCharacter(selectedClassId)}
            >
              Create {newCharName.trim() || selectedClassDef.name}
              <span className="btn-glyph">{isGamepad ? 'A' : 'Enter'}</span>
            </button>
          )}
        </footer>
      </div>

      {pendingDeleteSave && CLASS_BY_ID[pendingDeleteSave.classId] && (
        <ConfirmDialog
          title="Delete Saved Character?"
          message={`This will permanently delete "${pendingDeleteSave.name || CLASS_BY_ID[pendingDeleteSave.classId].name}" (Lv.${pendingDeleteSave.level ?? 1} ${CLASS_BY_ID[pendingDeleteSave.classId].name}, Floor ${pendingDeleteSave.mapIndex}), including all equipped gear, backpack items, and currencies. Your Global Stash will not be affected.`}
          confirmLabel="Delete Save"
          onCancel={() => setPendingDeleteSave(null)}
          onConfirm={() => {
            const id = pendingDeleteSave.id;
            setPendingDeleteSave(null);
            onDeleteSave(id);
          }}
        />
      )}
    </div>
  );
}
