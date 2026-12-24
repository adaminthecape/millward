import { useEffect, useRef, useState } from 'react';
import { IsoRenderer } from './render/isoRenderer';
import { InputManager } from './sim/input/inputManager';
import { ClassSelect } from './ui/ClassSelect';
import { ControlsModal } from './ui/ControlsModal';
import { GameHud } from './ui/GameHud';
import { MapStatsModal } from './ui/MapStatsModal';
import { SettingsModal } from './ui/SettingsModal';
import { ViewportNotice } from './ui/ViewportNotice';
import {
  dispatchClassSelectNav,
  dispatchInventoryNav,
  dispatchNpcNav,
  dispatchOptionsMenuNav,
  dispatchStashNav,
  dispatchWaygateNav,
  dispatchWelcomeNav,
  gameEngine,
  useGameStore,
} from './ui/store';

export function App() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<IsoRenderer | null>(null);
  const benchmarkActiveRef = useRef(false);
  const [rendererError, setRendererError] = useState<string | null>(null);
  const snapshot = useGameStore((s) => s.snapshot);
  const savedRuns = useGameStore((s) => s.savedRuns);
  const mapRuns = useGameStore((s) => s.mapRuns);
  const showMapStats = useGameStore((s) => s.showMapStats);
  const setShowMapStats = useGameStore((s) => s.setShowMapStats);
  const showControls = useGameStore((s) => s.showControls);
  const setShowControls = useGameStore((s) => s.setShowControls);
  const showSettings = useGameStore((s) => s.showSettings);
  const setShowSettings = useGameStore((s) => s.setShowSettings);
  const showOptionsMenu = useGameStore((s) => s.showOptionsMenu);
  const setShowOptionsMenu = useGameStore((s) => s.setShowOptionsMenu);
  const appSettings = useGameStore((s) => s.appSettings);
  const updateAppSettings = useGameStore((s) => s.updateAppSettings);
  const resetAppSettings = useGameStore((s) => s.resetAppSettings);
  const deleteAllAppData = useGameStore((s) => s.deleteAllAppData);
  const tabPaused = useGameStore((s) => s.tabPaused);
  const setTabPaused = useGameStore((s) => s.setTabPaused);
  const importSavedRuns = useGameStore((s) => s.importSavedRuns);
  const cameraZoom = useGameStore((s) => s.cameraZoom);
  const adjustCameraZoom = useGameStore((s) => s.adjustCameraZoom);
  const resetCameraZoom = useGameStore((s) => s.resetCameraZoom);
  const clearMapRuns = useGameStore((s) => s.clearMapRuns);
  const selectClass = useGameStore((s) => s.selectClass);
  const startGame = useGameStore((s) => s.startGame);
  const continueSavedRun = useGameStore((s) => s.continueSavedRun);
  const deleteSavedRun = useGameStore((s) => s.deleteSavedRun);
  const renameSavedRun = useGameStore((s) => s.renameSavedRun);
  const respawn = useGameStore((s) => s.respawn);
  const continueEndless = useGameStore((s) => s.continueEndless);
  const toggleMute = useGameStore((s) => s.toggleMute);
  const returnToClassSelect = useGameStore((s) => s.returnToClassSelect);
  const toggleDockCollapsed = useGameStore((s) => s.toggleDockCollapsed);
  const setDockCollapsed = useGameStore((s) => s.setDockCollapsed);
  const setDockControllerFocused = useGameStore((s) => s.setDockControllerFocused);
  const setConfirmDialogOpen = useGameStore((s) => s.setConfirmDialogOpen);
  const equipItem = useGameStore((s) => s.equipItem);
  const unequipSlot = useGameStore((s) => s.unequipSlot);
  const dropItem = useGameStore((s) => s.dropItem);
  const salvageItem = useGameStore((s) => s.salvageItem);
  const craftItem = useGameStore((s) => s.craftItem);
  const enterSanctuary = useGameStore((s) => s.enterSanctuary);
  const completeAndReturnToSanctuary = useGameStore((s) => s.completeAndReturnToSanctuary);
  const openWaygate = useGameStore((s) => s.openWaygate);
  const closeWaygate = useGameStore((s) => s.closeWaygate);
  const openStash = useGameStore((s) => s.openStash);
  const closeStash = useGameStore((s) => s.closeStash);
  const toggleWorldMap = useGameStore((s) => s.toggleWorldMap);
  const closeWorldMap = useGameStore((s) => s.closeWorldMap);
  const fastTravelToWaypoint = useGameStore((s) => s.fastTravelToWaypoint);
  const toggleMastery = useGameStore((s) => s.toggleMastery);
  const closeMastery = useGameStore((s) => s.closeMastery);
  const allocateMastery = useGameStore((s) => s.allocateMastery);
  const toggleQuestJournal = useGameStore((s) => s.toggleQuestJournal);
  const closeQuestJournal = useGameStore((s) => s.closeQuestJournal);
  const acceptQuest = useGameStore((s) => s.acceptQuest);
  const completeQuest = useGameStore((s) => s.completeQuest);
  const useRation = useGameStore((s) => s.useRation);
  const useTonic = useGameStore((s) => s.useTonic);
  const closeNoticeBoard = useGameStore((s) => s.closeNoticeBoard);
  const closeInspectable = useGameStore((s) => s.closeInspectable);
  const claimBounty = useGameStore((s) => s.claimBounty);
  const depositToStash = useGameStore((s) => s.depositToStash);
  const withdrawFromStash = useGameStore((s) => s.withdrawFromStash);
  const closeNpcDialog = useGameStore((s) => s.closeNpcDialog);
  const triggerNpcService = useGameStore((s) => s.triggerNpcService);
  const launchCampaign = useGameStore((s) => s.launchCampaign);
  const launchDescent = useGameStore((s) => s.launchDescent);
  const launchWaystone = useGameStore((s) => s.launchWaystone);
  const craftWaystone = useGameStore((s) => s.craftWaystone);
  const launchPinnacle = useGameStore((s) => s.launchPinnacle);
  const dismissWelcome = useGameStore((s) => s.dismissWelcome);
  const dismissOnboardingTracker = useGameStore((s) => s.dismissOnboardingTracker);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const renderer = new IsoRenderer();
    rendererRef.current = renderer;
    renderer.applySettings(useGameStore.getState().appSettings);
    const input = new InputManager();
    let rafId = 0;
    let disposed = false;
    let lastTime = performance.now();

    void renderer
      .init(host)
      .then((canvas) => {
        if (disposed || !canvas) {
          renderer.destroy();
          return;
        }

        input.attach(canvas, (cx, cy) => renderer.screenToTile(cx, cy));

        const coarseQuery =
          typeof window !== 'undefined' && typeof window.matchMedia === 'function'
            ? window.matchMedia('(pointer: coarse)')
            : null;
        const isTouchHudActive = () => {
          const touchSetting = useGameStore.getState().appSettings.touchControls;
          return (
            touchSetting === 'on' ||
            (touchSetting === 'auto' && Boolean(coarseQuery?.matches) && input.getMode() !== 'gamepad')
          );
        };

        let perfWindowStart = performance.now();
        let perfFrames = 0;
        let perfWorkSumMs = 0;
        let perfWorkMaxMs = 0;

        const loop = (now: number) => {
          if (disposed) return;
          const storeState = useGameStore.getState();
          const cap = storeState.appSettings.fpsCap;
          const minIntervalMs = cap === '30' ? 1000 / 30 : cap === '60' ? 1000 / 60 : 0;
          const elapsedMs = now - lastTime;
          if (minIntervalMs > 0 && elapsedMs < minIntervalMs - 1) {
            rafId = requestAnimationFrame(loop);
            return;
          }
          const trackPerf = storeState.appSettings.showFpsCounter;
          const workStart = trackPerf ? performance.now() : 0;
          const dt = Math.min(elapsedMs / 1000, 0.1);
          lastTime = now;

          if (useGameStore.getState().showSettings) {
            const nav = input.pollMenuNav(dt);
            if (nav.cancel) {
              useGameStore.getState().setShowSettings(false);
            }
          } else if (useGameStore.getState().showOptionsMenu && gameEngine.screen === 'playing') {
            const nav = input.pollMenuNav(dt);
            if (nav.up || nav.down || nav.confirm || nav.cancel) {
              dispatchOptionsMenuNav(nav);
            }
          } else if (useGameStore.getState().showControls) {
            const nav = input.pollMenuNav(dt);
            if (nav.cancel) {
              useGameStore.getState().setShowControls(false);
            }
          } else if (useGameStore.getState().showMapStats) {
            const nav = input.pollMenuNav(dt);
            if (nav.cancel) {
              useGameStore.getState().setShowMapStats(false);
            }
          } else if (useGameStore.getState().tabPaused && gameEngine.screen === 'playing') {
            const nav = input.pollMenuNav(dt);
            if (nav.confirm || nav.cancel || nav.toggleInventory) {
              useGameStore.getState().setTabPaused(false);
            }
          } else if (gameEngine.screen === 'class-select') {
          const nav = input.pollMenuNav(dt);
          if (
            nav.left ||
            nav.right ||
            nav.up ||
            nav.down ||
            nav.confirm ||
            nav.cancel ||
            nav.actionX ||
            nav.actionY ||
            nav.lb ||
            nav.rb
          ) {
            dispatchClassSelectNav(nav);
          }
          const pads = navigator.getGamepads ? navigator.getGamepads() : [];
          const activePad = Array.from(pads).find((p) => p && p.connected) ?? null;
          gameEngine.setInputMeta(
            input.getMode(),
            Boolean(activePad),
            activePad ? activePad.id : null,
          );
        } else if (gameEngine.player.isDead) {
          const nav = input.pollMenuNav(dt);
          if (nav.confirm) {
            gameEngine.respawn();
          } else if (nav.cancel) {
            gameEngine.returnToClassSelect();
          }
        } else if (gameEngine.getSnapshot().runVictory) {
          const nav = input.pollMenuNav(dt);
          if (nav.confirm) {
            gameEngine.continueEndless();
          } else if (nav.cancel) {
            gameEngine.returnToClassSelect();
          }
        } else if (gameEngine.isWelcomeOpen()) {
          const nav = input.pollMenuNav(dt);
          if (nav.confirm || nav.cancel || nav.actionX || nav.toggleInventory) {
            dispatchWelcomeNav(nav);
          }
        } else if (gameEngine.isNoticeBoardOpen()) {
          const nav = input.pollMenuNav(dt);
          if (nav.cancel || nav.toggleInventory) {
            gameEngine.closeNoticeBoard();
          }
        } else if (gameEngine.isInspectableOpen()) {
          const nav = input.pollMenuNav(dt);
          if (nav.cancel || nav.confirm || nav.toggleInventory) {
            gameEngine.closeInspectable();
          }
        } else if (gameEngine.isQuestJournalOpen()) {
          const nav = input.pollMenuNav(dt);
          if (nav.cancel || nav.toggleInventory) {
            gameEngine.closeQuestJournal();
          }
        } else if (gameEngine.isMasteryOpen()) {
          const nav = input.pollMenuNav(dt);
          if (nav.cancel || nav.toggleInventory) {
            gameEngine.closeMastery();
          } else if (nav.left || nav.right || nav.up || nav.down || nav.confirm) {
            window.dispatchEvent(new CustomEvent('millward:mastery-nav', { detail: nav }));
          }
        } else if (gameEngine.isWorldMapOpen()) {
          const nav = input.pollMenuNav(dt);
          if (nav.cancel || nav.toggleInventory) {
            gameEngine.closeWorldMap();
          } else if (nav.left || nav.right || nav.up || nav.down || nav.confirm) {
            window.dispatchEvent(new CustomEvent('millward:worldmap-nav', { detail: nav }));
          }
        } else if (gameEngine.isNpcDialogOpen()) {
          const nav = input.pollMenuNav(dt);
          if (nav.up || nav.down || nav.confirm || nav.cancel || nav.toggleInventory) {
            dispatchNpcNav(nav);
          }
        } else if (gameEngine.isStashOpen()) {
          const nav = input.pollMenuNav(dt);
          if (
            nav.left ||
            nav.right ||
            nav.up ||
            nav.down ||
            nav.confirm ||
            nav.cancel ||
            nav.actionY ||
            nav.lb ||
            nav.rb ||
            nav.toggleInventory
          ) {
            dispatchStashNav(nav);
          }
        } else if (gameEngine.isWaygateOpen()) {
          // Pause gameplay movement/combat while Waygate Modal is open
          const nav = input.pollMenuNav(dt);
          if (
            nav.left ||
            nav.right ||
            nav.up ||
            nav.down ||
            nav.confirm ||
            nav.cancel ||
            nav.lb ||
            nav.rb
          ) {
            dispatchWaygateNav(nav);
          }
        } else if (
          gameEngine.isDockControllerFocused() ||
          useGameStore.getState().confirmDialogOpen ||
          (isTouchHudActive() && !gameEngine.isDockCollapsed())
        ) {
          // Pause gameplay movement/combat while controller focuses the dock, a ConfirmDialog is open, or touch bag/gear is expanded
          const nav = input.pollMenuNav(dt);
          const pads = navigator.getGamepads ? navigator.getGamepads() : [];
          const activePad = Array.from(pads).find((p) => p && p.connected) ?? null;
          gameEngine.setInputMeta(
            input.getMode(),
            Boolean(activePad),
            activePad ? activePad.id : null,
          );
          if (
            nav.left ||
            nav.right ||
            nav.up ||
            nav.down ||
            nav.confirm ||
            nav.cancel ||
            nav.actionX ||
            nav.actionY ||
            nav.lb ||
            nav.rb ||
            nav.toggleInventory
          ) {
            dispatchInventoryNav(nav);
          }
        } else {
          const intent = input.pollGameplay();
          if (intent.toggleOptionsMenuPressed) {
            useGameStore.getState().setShowOptionsMenu(true);
          } else {
            if (intent.zoomReset) {
              useGameStore.getState().resetCameraZoom();
            } else if (intent.zoomDelta !== 0) {
              useGameStore.getState().adjustCameraZoom(intent.zoomDelta);
            }
            gameEngine.step(dt, intent);
          }
        }

        if (!benchmarkActiveRef.current) {
          renderer.setTargetZoom(useGameStore.getState().cameraZoom);
          renderer.render(gameEngine, dt);
        }

        if (trackPerf) {
          const workMs = performance.now() - workStart;
          perfFrames += 1;
          perfWorkSumMs += workMs;
          if (workMs > perfWorkMaxMs) perfWorkMaxMs = workMs;
          const windowMs = now - perfWindowStart;
          if (windowMs >= 500) {
            const fps = Math.round((perfFrames * 1000) / windowMs);
            const frameMs = Number((perfWorkSumMs / perfFrames).toFixed(1));
            const maxMs = Number(perfWorkMaxMs.toFixed(1));
            useGameStore.getState().setPerfMetrics({ fps, frameMs, maxMs });
            perfWindowStart = now;
            perfFrames = 0;
            perfWorkSumMs = 0;
            perfWorkMaxMs = 0;
          }
        } else if (storeState.perfMetrics !== null) {
          storeState.setPerfMetrics(null);
        }

        rafId = requestAnimationFrame(loop);
      };

      rafId = requestAnimationFrame(loop);
    })
      .catch((err: unknown) => {
        if (disposed) return;
        const msg =
          err instanceof Error
            ? err.message
            : 'WebGL / WebGPU graphics context could not be initialized.';
        setRendererError(msg);
      });

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      input.detach();
      renderer.destroy();
      if (rendererRef.current === renderer) {
        rendererRef.current = null;
      }
    };
  }, []);

  // Push graphics setting updates into the active PixiJS renderer
  useEffect(() => {
    rendererRef.current?.applySettings(appSettings);
  }, [appSettings]);

  // Auto-pause active gameplay when switching browser tabs or losing window focus
  useEffect(() => {
    const pauseIfPlaying = () => {
      if (!useGameStore.getState().appSettings.autoPauseOnBlur) return;
      if (
        gameEngine.screen === 'playing' &&
        !gameEngine.player.isDead &&
        !gameEngine.getSnapshot().runVictory
      ) {
        useGameStore.getState().setTabPaused(true);
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        pauseIfPlaying();
      }
    };
    window.addEventListener('blur', pauseIfPlaying);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('blur', pauseIfPlaying);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  // Global H / ? shortcut to toggle Controls reference modal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'KeyH' || e.key === '?') {
        e.preventDefault();
        const cur = useGameStore.getState().showControls;
        useGameStore.getState().setShowControls(!cur);
      } else if (e.code === 'Escape' && gameEngine.isInspectableOpen()) {
        e.preventDefault();
        gameEngine.closeInspectable();
      } else if (e.code === 'KeyK' && gameEngine.screen === 'playing' && !gameEngine.player.isDead) {
        e.preventDefault();
        gameEngine.toggleMastery();
      } else if (e.code === 'KeyJ' && gameEngine.screen === 'playing' && !gameEngine.player.isDead) {
        e.preventDefault();
        gameEngine.toggleQuestJournal();
      } else if (e.code === 'KeyR' && gameEngine.screen === 'playing' && !gameEngine.player.isDead) {
        e.preventDefault();
        gameEngine.useRation();
      } else if (e.code === 'KeyV' && gameEngine.screen === 'playing' && !gameEngine.player.isDead) {
        e.preventDefault();
        gameEngine.useTonic();
      } else if (
        useGameStore.getState().tabPaused &&
        (e.code === 'Escape' || e.code === 'Enter' || e.code === 'Space')
      ) {
        e.preventDefault();
        useGameStore.getState().setTabPaused(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="app-shell">
      <div ref={hostRef} className="canvas-host" />

      <ViewportNotice />

      {rendererError && (
        <div className="fallback-backdrop" role="alert">
          <div className="fallback-card ornate-panel">
            <p className="eyebrow">GRAPHICS INITIALIZATION FAILED</p>
            <h2>Unable to start WebGL renderer</h2>
            <p className="fallback-body">
              Millward requires hardware-accelerated WebGL or WebGPU in your browser. Check that
              hardware acceleration is enabled in browser settings and reload.
            </p>
            <pre className="fallback-detail">{rendererError}</pre>
            <div className="fallback-actions">
              <button
                type="button"
                className="primary-btn"
                onClick={() => window.location.reload()}
              >
                Reload
              </button>
            </div>
          </div>
        </div>
      )}

      {snapshot.screen === 'class-select' ? (
        <ClassSelect
          selectedClassId={snapshot.selectedClassId}
          inputMode={snapshot.inputMode}
          gamepadConnected={snapshot.gamepadConnected}
          savedRuns={savedRuns}
          mapRunsCount={mapRuns.length}
          onSelect={selectClass}
          onConfirm={startGame}
          onContinueSave={continueSavedRun}
          onDeleteSave={deleteSavedRun}
          onRenameSave={renameSavedRun}
          onImportSaves={importSavedRuns}
          onOpenMapStats={() => setShowMapStats(true)}
          onOpenControls={() => setShowControls(true)}
          onOpenSettings={() => setShowSettings(true)}
        />
      ) : (
        <GameHud
          snapshot={snapshot}
          mapRunsCount={mapRuns.length}
          cameraZoom={cameraZoom}
          showControlHints={appSettings.showControlHints}
          optionsMenuOpen={showOptionsMenu}
          onSetOptionsMenuOpen={setShowOptionsMenu}
          onZoomIn={() => adjustCameraZoom(1)}
          onZoomOut={() => adjustCameraZoom(-1)}
          onResetZoom={resetCameraZoom}
          onRespawn={respawn}
          onContinueEndless={continueEndless}
          onToggleMute={toggleMute}
          onOpenMapStats={() => setShowMapStats(true)}
          onOpenControls={() => setShowControls(true)}
          onOpenSettings={() => setShowSettings(true)}
          onChangeClass={returnToClassSelect}
          onToggleDockCollapsed={toggleDockCollapsed}
          onSetDockCollapsed={setDockCollapsed}
          onSetDockControllerFocused={setDockControllerFocused}
          onSetConfirmDialogOpen={setConfirmDialogOpen}
          onEquip={equipItem}
          onUnequip={unequipSlot}
          onDrop={dropItem}
          onSalvage={salvageItem}
          onCraft={craftItem}
          onEnterSanctuary={enterSanctuary}
          onCompleteAndReturnToSanctuary={completeAndReturnToSanctuary}
          onOpenWaygate={openWaygate}
          onCloseWaygate={closeWaygate}
          onOpenStash={openStash}
          onCloseStash={closeStash}
          onToggleWorldMap={toggleWorldMap}
          onCloseWorldMap={closeWorldMap}
          onFastTravelWaypoint={fastTravelToWaypoint}
          onToggleMastery={toggleMastery}
          onCloseMastery={closeMastery}
          onAllocateMastery={allocateMastery}
          onToggleQuestJournal={toggleQuestJournal}
          onCloseQuestJournal={closeQuestJournal}
          onAcceptQuest={acceptQuest}
          onCompleteQuest={completeQuest}
          onUseRation={useRation}
          onUseTonic={useTonic}
          onCloseNoticeBoard={closeNoticeBoard}
          onCloseInspectable={closeInspectable}
          onClaimBounty={claimBounty}
          onDepositToStash={depositToStash}
          onWithdrawFromStash={withdrawFromStash}
          onCloseNpcDialog={closeNpcDialog}
          onTriggerNpcService={triggerNpcService}
          onLaunchCampaign={launchCampaign}
          onLaunchDescent={launchDescent}
          onLaunchWaystone={launchWaystone}
          onCraftWaystone={craftWaystone}
          onLaunchPinnacle={launchPinnacle}
          onDismissWelcome={dismissWelcome}
          onDismissOnboardingTracker={dismissOnboardingTracker}
        />
      )}

      {tabPaused && snapshot.screen === 'playing' && !showControls && !showMapStats && !showSettings && (
        <div
          className="stats-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tab-paused-title"
          onClick={() => setTabPaused(false)}
        >
          <div className="pause-modal ornate-panel" onClick={(e) => e.stopPropagation()}>
            <p className="eyebrow">GAME PAUSED</p>
            <h2 id="tab-paused-title">Paused while tab was inactive</h2>
            <p className="fallback-body">
              Combat and timers were frozen when you switched away.
            </p>
            <div className="pause-actions">
              <button
                type="button"
                className="primary-btn"
                onClick={() => setTabPaused(false)}
                autoFocus
              >
                Resume
                <span className="btn-glyph">
                  {snapshot.inputMode === 'gamepad' ? 'A' : 'Esc'}
                </span>
              </button>
              <button
                type="button"
                className="hud-small-btn"
                onClick={() => {
                  setTabPaused(false);
                  setShowControls(true);
                }}
              >
                Controls (?)
              </button>
            </div>
          </div>
        </div>
      )}

      {showControls && (
        <ControlsModal
          isGamepad={snapshot.inputMode === 'gamepad'}
          onClose={() => setShowControls(false)}
        />
      )}

      {showMapStats && (
        <MapStatsModal
          runs={mapRuns}
          isGamepad={snapshot.inputMode === 'gamepad'}
          onClose={() => setShowMapStats(false)}
          onClear={clearMapRuns}
        />
      )}

      {showSettings && (
        <SettingsModal
          settings={appSettings}
          renderer={rendererRef.current}
          onBenchmarkActiveChange={(active) => {
            benchmarkActiveRef.current = active;
          }}
          isGamepad={snapshot.inputMode === 'gamepad'}
          savedRuns={savedRuns}
          mapRunsCount={mapRuns.length}
          stashItemCount={snapshot.stashTabs.reduce((sum, tab) => sum + tab.length, 0)}
          onUpdateSettings={updateAppSettings}
          onResetSettings={resetAppSettings}
          onDeleteAllData={deleteAllAppData}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
