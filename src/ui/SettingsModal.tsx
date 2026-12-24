import { useEffect, useState } from 'react';
import { sfx } from '../audio/sfx';
import {
  HIGH_QUALITY_GRAPHICS_PRESET,
  LOW_SPEC_GRAPHICS_PRESET,
  type AppSettings,
  type CombatParticlesSetting,
  type FpsCapSetting,
  type ResolutionScaleSetting,
  type TerrainDetailSetting,
  type TouchControlsSetting,
} from '../storage/appSettings';
import {
  clearOfflineCache,
  enableOfflineCache,
  getOfflineCacheStatus,
  type OfflineCacheStatus,
} from '../storage/offlineCache';
import {
  buildSaveExportBundle,
  loadGlobalStashFromDb,
  type RunSaveData,
} from '../storage/saveDb';
import { ConfirmDialog } from './ConfirmDialog';
import { BenchmarkModal } from './BenchmarkModal';
import type { IsoRenderer } from '../render/isoRenderer';

type SettingsTab = 'graphics' | 'audio' | 'gameplay' | 'account';

interface SettingsModalProps {
  settings: AppSettings;
  renderer: IsoRenderer | null;
  onBenchmarkActiveChange?: (active: boolean) => void;
  isGamepad: boolean;
  savedRuns: RunSaveData[];
  mapRunsCount: number;
  stashItemCount: number;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onResetSettings: () => void;
  onDeleteAllData: () => Promise<void>;
  onClose: () => void;
}

export function SettingsModal({
  settings,
  renderer,
  onBenchmarkActiveChange,
  isGamepad,
  savedRuns,
  mapRunsCount,
  stashItemCount,
  onUpdateSettings,
  onResetSettings,
  onDeleteAllData,
  onClose,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('graphics');
  const [showBenchmark, setShowBenchmark] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmWipeAll, setConfirmWipeAll] = useState(false);
  const [wiping, setWiping] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [offlineStatus, setOfflineStatus] = useState<OfflineCacheStatus>('uncached');
  const [offlineBusy, setOfflineBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    void getOfflineCacheStatus().then(setOfflineStatus);
  }, [open]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (confirmReset || confirmWipeAll || showBenchmark) return;
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose, confirmReset, confirmWipeAll, showBenchmark]);

  const handleExportBackup = async () => {
    const stash = await loadGlobalStashFromDb();
    const bundle = buildSaveExportBundle(savedRuns, stash);
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `millward-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback(`Exported ${savedRuns.length} character(s) and Global Stash.`);
  };

  return (
    <div
      className="stats-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={onClose}
    >
      <div className="settings-modal ornate-panel" onClick={(e) => e.stopPropagation()}>
        <header className="settings-modal-header">
          <div>
            <p className="eyebrow">APPLICATION PREFERENCES</p>
            <h2 id="settings-modal-title">Settings</h2>
          </div>
          <button type="button" className="hud-small-btn" onClick={onClose}>
            Close ({isGamepad ? 'B' : 'Esc'})
          </button>
        </header>

        <div className="settings-tabs" role="tablist" aria-label="Settings Categories">
          {(
            [
              ['graphics', 'Graphics'],
              ['audio', 'Audio'],
              ['gameplay', 'Gameplay'],
              ['account', 'Account & Data'],
            ] as const
          ).map(([tabId, label]) => (
            <button
              key={tabId}
              type="button"
              role="tab"
              aria-selected={activeTab === tabId}
              className={`settings-tab-btn ${activeTab === tabId ? 'active' : ''}`}
              onClick={() => {
                setActiveTab(tabId);
                setFeedback(null);
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="settings-body">
          {activeTab === 'graphics' && (
            <div className="settings-section">
              <div className="settings-preset-bar">
                <span className="settings-preset-label">Quick Presets:</span>
                <div className="settings-preset-actions">
                  <button
                    type="button"
                    className="hud-small-btn"
                    onClick={() => onUpdateSettings(LOW_SPEC_GRAPHICS_PRESET)}
                  >
                    Low-Spec / Battery Saver
                  </button>
                  <button
                    type="button"
                    className="hud-small-btn accent-btn"
                    onClick={() => onUpdateSettings(HIGH_QUALITY_GRAPHICS_PRESET)}
                  >
                    High Quality
                  </button>
                  <button
                    type="button"
                    className="hud-small-btn"
                    onClick={() => setShowBenchmark(true)}
                  >
                    Run Benchmark (8s)
                  </button>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-info">
                  <strong>Render Resolution Scale</strong>
                  <span>Lower resolution reduces GPU load on integrated or older devices.</span>
                </div>
                <div className="setting-segmented">
                  {(
                    [
                      ['native', 'Native'],
                      ['1x', '1x'],
                      ['0.75x', '0.75x (Fast)'],
                    ] as Array<[ResolutionScaleSetting, string]>
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`seg-btn ${settings.resolutionScale === val ? 'active' : ''}`}
                      onClick={() => onUpdateSettings({ resolutionScale: val })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-info">
                  <strong>Terrain &amp; Elevation Detail</strong>
                  <span>
                    Base uses flat tiles with step shading; Rounded adds curved transitions; Full adds 3D terrain height.
                  </span>
                </div>
                <div className="setting-segmented">
                  {(
                    [
                      ['base', 'Base'],
                      ['rounded', 'Rounded'],
                      ['full', 'Full 3D'],
                    ] as Array<[TerrainDetailSetting, string]>
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`seg-btn ${settings.terrainDetail === val ? 'active' : ''}`}
                      onClick={() => onUpdateSettings({ terrainDetail: val })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-info">
                  <strong>Frame Rate Cap</strong>
                  <span>Cap FPS to reduce CPU/GPU heat and battery drain.</span>
                </div>
                <div className="setting-segmented">
                  {(
                    [
                      ['uncapped', 'Uncapped'],
                      ['60', '60 FPS'],
                      ['30', '30 FPS'],
                    ] as Array<[FpsCapSetting, string]>
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`seg-btn ${settings.fpsCap === val ? 'active' : ''}`}
                      onClick={() => onUpdateSettings({ fpsCap: val })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-info">
                  <strong>Ambient Lighting & Glow Pools</strong>
                  <span>Additive lantern, brazier, and torch light blending.</span>
                </div>
                <button
                  type="button"
                  className={`toggle-pill ${settings.ambientLighting ? 'on' : ''}`}
                  onClick={() => onUpdateSettings({ ambientLighting: !settings.ambientLighting })}
                >
                  {settings.ambientLighting ? 'On' : 'Off'}
                </button>
              </div>

              <div className="setting-row">
                <div className="setting-info">
                  <strong>Biome Ambient Particles</strong>
                  <span>Floating embers, marsh spores, and ruin dust across the screen.</span>
                </div>
                <button
                  type="button"
                  className={`toggle-pill ${settings.ambientParticles ? 'on' : ''}`}
                  onClick={() =>
                    onUpdateSettings({ ambientParticles: !settings.ambientParticles })
                  }
                >
                  {settings.ambientParticles ? 'On' : 'Off'}
                </button>
              </div>

              <div className="setting-row">
                <div className="setting-info">
                  <strong>Combat & Chest Particles</strong>
                  <span>Spell impact bursts and chest shimmer sparkles.</span>
                </div>
                <div className="setting-segmented">
                  {(
                    [
                      ['full', 'Full'],
                      ['reduced', 'Reduced'],
                      ['off', 'Off'],
                    ] as Array<[CombatParticlesSetting, string]>
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`seg-btn ${settings.combatParticles === val ? 'active' : ''}`}
                      onClick={() => onUpdateSettings({ combatParticles: val })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-info">
                  <strong>Camera Screen Shake</strong>
                  <span>Subtle camera shake on boss slams and critical kills.</span>
                </div>
                <button
                  type="button"
                  className={`toggle-pill ${settings.screenShake ? 'on' : ''}`}
                  onClick={() => onUpdateSettings({ screenShake: !settings.screenShake })}
                >
                  {settings.screenShake ? 'On' : 'Off'}
                </button>
              </div>

              <div className="setting-row">
                <div className="setting-info">
                  <strong>Floating Damage Numbers</strong>
                  <span>Show hit, crit, and healing popups above targets.</span>
                </div>
                <button
                  type="button"
                  className={`toggle-pill ${settings.floatingDamageNumbers ? 'on' : ''}`}
                  onClick={() =>
                    onUpdateSettings({
                      floatingDamageNumbers: !settings.floatingDamageNumbers,
                    })
                  }
                >
                  {settings.floatingDamageNumbers ? 'On' : 'Off'}
                </button>
              </div>

              <div className="setting-row">
                <div className="setting-info">
                  <strong>FPS &amp; Performance Overlay</strong>
                  <span>Show live FPS, average frame work time, and spike ms in the HUD.</span>
                </div>
                <button
                  type="button"
                  className={`toggle-pill ${settings.showFpsCounter ? 'on' : ''}`}
                  onClick={() =>
                    onUpdateSettings({
                      showFpsCounter: !settings.showFpsCounter,
                    })
                  }
                >
                  {settings.showFpsCounter ? 'On' : 'Off'}
                </button>
              </div>
            </div>
          )}

          {activeTab === 'audio' && (
            <div className="settings-section">
              <div className="setting-row">
                <div className="setting-info">
                  <strong>Sound Effects</strong>
                  <span>Master toggle for all procedural Web Audio sound effects.</span>
                </div>
                <button
                  type="button"
                  className={`toggle-pill ${settings.soundEnabled ? 'on' : ''}`}
                  onClick={() => onUpdateSettings({ soundEnabled: !settings.soundEnabled })}
                >
                  {settings.soundEnabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>

              <div className="setting-row">
                <div className="setting-info">
                  <strong>Master Volume ({settings.masterVolume}%)</strong>
                  <span>Adjust overall loudness of combat, loot, and portal audio.</span>
                </div>
                <div className="setting-slider-wrap">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={settings.masterVolume}
                    disabled={!settings.soundEnabled}
                    onChange={(e) =>
                      onUpdateSettings({ masterVolume: Number(e.target.value) })
                    }
                    className="settings-slider"
                    aria-label="Master Volume"
                  />
                  <button
                    type="button"
                    className="hud-small-btn"
                    disabled={!settings.soundEnabled || settings.masterVolume <= 0}
                    onClick={() => sfx.playChestOpen()}
                  >
                    Test
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'gameplay' && (
            <div className="settings-section">
              <div className="setting-row">
                <div className="setting-info">
                  <strong>Auto-Pause on Tab Switch</strong>
                  <span>Automatically pause combat when the browser tab loses focus.</span>
                </div>
                <button
                  type="button"
                  className={`toggle-pill ${settings.autoPauseOnBlur ? 'on' : ''}`}
                  onClick={() => onUpdateSettings({ autoPauseOnBlur: !settings.autoPauseOnBlur })}
                >
                  {settings.autoPauseOnBlur ? 'On' : 'Off'}
                </button>
              </div>

              <div className="setting-row">
                <div className="setting-info">
                  <strong>Show Control Hints Bar</strong>
                  <span>Display the keybind quick-reference strip below the skill bar.</span>
                </div>
                <button
                  type="button"
                  className={`toggle-pill ${settings.showControlHints ? 'on' : ''}`}
                  onClick={() =>
                    onUpdateSettings({ showControlHints: !settings.showControlHints })
                  }
                >
                  {settings.showControlHints ? 'On' : 'Off'}
                </button>
              </div>

              <div className="setting-row">
                <div className="setting-info">
                  <strong>Touch Controls</strong>
                  <span>
                    Virtual thumbstick &amp; buttons (Auto hides automatically when using a gamepad).
                  </span>
                </div>
                <div className="segmented-group">
                  {(
                    [
                      ['auto', 'Auto'],
                      ['on', 'On'],
                      ['off', 'Off'],
                    ] as Array<[TouchControlsSetting, string]>
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`seg-btn ${settings.touchControls === val ? 'active' : ''}`}
                      onClick={() => onUpdateSettings({ touchControls: val })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-info">
                  <strong>Global Droprate ({settings.globalDropRate.toFixed(2)}×)</strong>
                  <span>Scale equipment &amp; waystone drop frequency (0.25× to 4.00×).</span>
                </div>
                <div className="setting-slider-wrap">
                  <input
                    type="range"
                    min={0.25}
                    max={4}
                    step={0.25}
                    value={settings.globalDropRate}
                    onChange={(e) =>
                      onUpdateSettings({ globalDropRate: Number(e.target.value) })
                    }
                    className="settings-slider"
                    aria-label="Global Droprate"
                  />
                  {settings.globalDropRate !== 1 && (
                    <button
                      type="button"
                      className="hud-small-btn"
                      onClick={() => onUpdateSettings({ globalDropRate: 1 })}
                    >
                      1.00×
                    </button>
                  )}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-info">
                  <strong>Currency Droprate ({settings.currencyDropRate.toFixed(2)}×)</strong>
                  <span>Scale crafting stone &amp; currency drop frequency (0.25× to 4.00×).</span>
                </div>
                <div className="setting-slider-wrap">
                  <input
                    type="range"
                    min={0.25}
                    max={4}
                    step={0.25}
                    value={settings.currencyDropRate}
                    onChange={(e) =>
                      onUpdateSettings({ currencyDropRate: Number(e.target.value) })
                    }
                    className="settings-slider"
                    aria-label="Currency Droprate"
                  />
                  {settings.currencyDropRate !== 1 && (
                    <button
                      type="button"
                      className="hud-small-btn"
                      onClick={() => onUpdateSettings({ currencyDropRate: 1 })}
                    >
                      1.00×
                    </button>
                  )}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-info">
                  <strong>Monster Difficulty ({settings.difficultyMult.toFixed(2)}×)</strong>
                  <span>
                    Scale monster HP &amp; toughness (0.25× to 4.00×) with gentle damage scaling.
                    Applies to newly spawned areas.
                  </span>
                </div>
                <div className="setting-slider-wrap">
                  <input
                    type="range"
                    min={0.25}
                    max={4}
                    step={0.25}
                    value={settings.difficultyMult}
                    onChange={(e) =>
                      onUpdateSettings({ difficultyMult: Number(e.target.value) })
                    }
                    className="settings-slider"
                    aria-label="Monster Difficulty"
                  />
                  {settings.difficultyMult !== 1 && (
                    <button
                      type="button"
                      className="hud-small-btn"
                      onClick={() => onUpdateSettings({ difficultyMult: 1 })}
                    >
                      1.00×
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'account' && (
            <div className="settings-section">
              <div className="settings-summary-card">
                <div className="summary-stat">
                  <span>Saved Characters</span>
                  <strong>{savedRuns.length}</strong>
                </div>
                <div className="summary-stat">
                  <span>Global Stash Items</span>
                  <strong>{stashItemCount}</strong>
                </div>
                <div className="summary-stat">
                  <span>Map Log Entries</span>
                  <strong>{mapRunsCount}</strong>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-info">
                  <strong>Export Local Backup</strong>
                  <span>Download all saved characters and your Global Stash as JSON.</span>
                </div>
                <button
                  type="button"
                  className="hud-small-btn"
                  onClick={() => void handleExportBackup()}
                >
                  Export Backup
                </button>
              </div>

              <div className="setting-row">
                <div className="setting-info">
                  <strong>Offline Play &amp; App Cache</strong>
                  <span>
                    {offlineStatus === 'unsupported'
                      ? 'Requires HTTPS or localhost in a supported browser.'
                      : offlineStatus === 'cached'
                        ? 'Cached locally (~410 kB) — reloads and plays with zero mobile data.'
                        : 'Optional: cache the game locally so it can reload and play offline.'}
                  </span>
                </div>
                {offlineStatus === 'cached' ? (
                  <button
                    type="button"
                    className="hud-small-btn"
                    disabled={offlineBusy}
                    onClick={() => {
                      setOfflineBusy(true);
                      void clearOfflineCache().then(() => {
                        setOfflineStatus('uncached');
                        setOfflineBusy(false);
                        setFeedback('Offline cache cleared.');
                      });
                    }}
                  >
                    {offlineBusy ? 'Clearing...' : 'Clear Cache'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="hud-small-btn"
                    disabled={offlineBusy || offlineStatus === 'unsupported'}
                    onClick={() => {
                      setOfflineBusy(true);
                      void enableOfflineCache().then((ok) => {
                        setOfflineStatus(ok ? 'cached' : 'uncached');
                        setOfflineBusy(false);
                        setFeedback(
                          ok
                            ? 'Cached for offline play (~410 kB).'
                            : 'Could not enable offline cache.',
                        );
                      });
                    }}
                  >
                    {offlineBusy ? 'Caching...' : 'Cache for Offline'}
                  </button>
                )}
              </div>

              <div className="setting-row">
                <div className="setting-info">
                  <strong>Reset Settings to Default</strong>
                  <span>Restore all graphics, audio, and gameplay options to defaults.</span>
                </div>
                <button
                  type="button"
                  className="hud-small-btn"
                  onClick={() => setConfirmReset(true)}
                >
                  Reset Settings
                </button>
              </div>

              <div className="setting-row danger-zone">
                <div className="setting-info">
                  <strong>Delete All Account & Save Data</strong>
                  <span>
                    Permanently erase all characters, Global Stash, Map Log history, and local
                    preferences.
                  </span>
                </div>
                <button
                  type="button"
                  className="danger-btn"
                  disabled={wiping}
                  onClick={() => setConfirmWipeAll(true)}
                >
                  {wiping ? 'Deleting...' : 'Delete All Data'}
                </button>
              </div>

              {feedback && <div className="settings-feedback">{feedback}</div>}
            </div>
          )}
        </div>
      </div>

      {confirmReset && (
        <ConfirmDialog
          title="Reset All Settings?"
          message="This will restore all Graphics, Audio, and Gameplay settings to their default values. Your characters and stash will not be affected."
          confirmLabel="Reset Settings"
          danger={false}
          onCancel={() => setConfirmReset(false)}
          onConfirm={() => {
            setConfirmReset(false);
            onResetSettings();
            setFeedback('Settings restored to defaults.');
          }}
        />
      )}

      {confirmWipeAll && (
        <ConfirmDialog
          title="Delete All Local Data?"
          message={`This will permanently delete ALL ${savedRuns.length} saved character(s), ${stashItemCount} Global Stash item(s), ${mapRunsCount} Map Log record(s), and reset all settings. This action cannot be undone.`}
          confirmLabel="Delete Everything"
          danger
          onCancel={() => setConfirmWipeAll(false)}
          onConfirm={() => {
            setConfirmWipeAll(false);
            setWiping(true);
            void onDeleteAllData().finally(() => setWiping(false));
          }}
        />
      )}
      {showBenchmark && (
        <BenchmarkModal
          initialSettings={settings}
          renderer={renderer}
          onActiveChange={onBenchmarkActiveChange}
          onApplySettings={(patch) => {
            onUpdateSettings(patch);
            setFeedback('Benchmark graphics settings applied.');
          }}
          onClose={() => setShowBenchmark(false)}
        />
      )}
    </div>
  );
}
