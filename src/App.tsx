import { useEffect, useRef } from 'react';
import { IsoRenderer } from './render/isoRenderer';
import { CLASS_LIST } from './sim/data/classes';
import { InputManager } from './sim/input/inputManager';
import { ClassSelect } from './ui/ClassSelect';
import { GameHud } from './ui/GameHud';
import { MapStatsModal } from './ui/MapStatsModal';
import {
  dispatchInventoryNav,
  dispatchNpcNav,
  dispatchStashNav,
  dispatchWaygateNav,
  gameEngine,
  useGameStore,
} from './ui/store';

export function App() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const snapshot = useGameStore((s) => s.snapshot);
  const savedRun = useGameStore((s) => s.savedRun);
  const mapRuns = useGameStore((s) => s.mapRuns);
  const showMapStats = useGameStore((s) => s.showMapStats);
  const setShowMapStats = useGameStore((s) => s.setShowMapStats);
  const cameraZoom = useGameStore((s) => s.cameraZoom);
  const adjustCameraZoom = useGameStore((s) => s.adjustCameraZoom);
  const resetCameraZoom = useGameStore((s) => s.resetCameraZoom);
  const clearMapRuns = useGameStore((s) => s.clearMapRuns);
  const selectClass = useGameStore((s) => s.selectClass);
  const startGame = useGameStore((s) => s.startGame);
  const continueSavedRun = useGameStore((s) => s.continueSavedRun);
  const deleteSavedRun = useGameStore((s) => s.deleteSavedRun);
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
  const depositToStash = useGameStore((s) => s.depositToStash);
  const withdrawFromStash = useGameStore((s) => s.withdrawFromStash);
  const closeNpcDialog = useGameStore((s) => s.closeNpcDialog);
  const triggerNpcService = useGameStore((s) => s.triggerNpcService);
  const launchCampaign = useGameStore((s) => s.launchCampaign);
  const launchDescent = useGameStore((s) => s.launchDescent);
  const launchWaystone = useGameStore((s) => s.launchWaystone);
  const craftWaystone = useGameStore((s) => s.craftWaystone);
  const launchPinnacle = useGameStore((s) => s.launchPinnacle);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const renderer = new IsoRenderer();
    const input = new InputManager();
    let rafId = 0;
    let disposed = false;
    let lastTime = performance.now();

    void renderer.init(host).then((canvas) => {
      if (disposed || !canvas) {
        renderer.destroy();
        return;
      }

      input.attach(canvas, (cx, cy) => renderer.screenToTile(cx, cy));

      const loop = (now: number) => {
        if (disposed) return;
        const dt = Math.min((now - lastTime) / 1000, 0.1);
        lastTime = now;

        if (useGameStore.getState().showMapStats) {
          const nav = input.pollMenuNav(dt);
          if (nav.cancel) {
            useGameStore.getState().setShowMapStats(false);
          }
        } else if (gameEngine.screen === 'class-select') {
          const nav = input.pollMenuNav(dt);
          if (nav.left || nav.right) {
            const idx = CLASS_LIST.findIndex((c) => c.id === gameEngine.selectedClassId);
            const delta = nav.right ? 1 : -1;
            const next = CLASS_LIST[(idx + delta + CLASS_LIST.length) % CLASS_LIST.length];
            gameEngine.selectClass(next.id);
          }
          if (nav.confirm && !useGameStore.getState().savedRun) {
            gameEngine.startGame(gameEngine.selectedClassId);
          }
          if (nav.actionY && useGameStore.getState().savedRun) {
            useGameStore.getState().continueSavedRun();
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
        } else if (gameEngine.isWorldMapOpen()) {
          const nav = input.pollMenuNav(dt);
          if (nav.cancel || nav.toggleInventory) {
            gameEngine.closeWorldMap();
          }
        } else if (gameEngine.isNpcDialogOpen()) {
          const nav = input.pollMenuNav(dt);
          if (nav.confirm || nav.cancel || nav.toggleInventory) {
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
        } else if (gameEngine.isDockControllerFocused() || useGameStore.getState().confirmDialogOpen) {
          // Pause gameplay movement/combat while controller focuses the dock or a ConfirmDialog is open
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
          if (intent.zoomReset) {
            useGameStore.getState().resetCameraZoom();
          } else if (intent.zoomDelta !== 0) {
            useGameStore.getState().adjustCameraZoom(intent.zoomDelta);
          }
          gameEngine.step(dt, intent);
        }

        renderer.setTargetZoom(useGameStore.getState().cameraZoom);
        renderer.render(gameEngine, dt);
        rafId = requestAnimationFrame(loop);
      };

      rafId = requestAnimationFrame(loop);
    });

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      input.detach();
      renderer.destroy();
    };
  }, []);

  return (
    <div className="app-shell">
      <div ref={hostRef} className="canvas-host" />

      {snapshot.screen === 'class-select' ? (
        <ClassSelect
          selectedClassId={snapshot.selectedClassId}
          inputMode={snapshot.inputMode}
          gamepadConnected={snapshot.gamepadConnected}
          savedRun={savedRun}
          mapRunsCount={mapRuns.length}
          onSelect={selectClass}
          onConfirm={startGame}
          onContinueSave={continueSavedRun}
          onDeleteSave={deleteSavedRun}
          onOpenMapStats={() => setShowMapStats(true)}
        />
      ) : (
        <GameHud
          snapshot={snapshot}
          mapRunsCount={mapRuns.length}
          cameraZoom={cameraZoom}
          onZoomIn={() => adjustCameraZoom(1)}
          onZoomOut={() => adjustCameraZoom(-1)}
          onResetZoom={resetCameraZoom}
          onRespawn={respawn}
          onContinueEndless={continueEndless}
          onToggleMute={toggleMute}
          onOpenMapStats={() => setShowMapStats(true)}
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
          onDepositToStash={depositToStash}
          onWithdrawFromStash={withdrawFromStash}
          onCloseNpcDialog={closeNpcDialog}
          onTriggerNpcService={triggerNpcService}
          onLaunchCampaign={launchCampaign}
          onLaunchDescent={launchDescent}
          onLaunchWaystone={launchWaystone}
          onCraftWaystone={craftWaystone}
          onLaunchPinnacle={launchPinnacle}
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
    </div>
  );
}
