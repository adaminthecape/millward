import { useEffect, useRef, useState } from 'react';
import { PROGRESSION_MILESTONES } from '../sim/data/milestones';
import type { CurrencyId, EquipSlot, MasteryId, OverworldZoneId, QuestId, UiSnapshot } from '../sim/types';
import { MasteryModal } from './MasteryModal';
import { NoticeBoardModal } from './NoticeBoardModal';
import { QuestJournalModal } from './QuestJournalModal';
import { Minimap } from './Minimap';
import { NpcDialogModal } from './NpcDialogModal';
import { OnboardingTracker } from './OnboardingTracker';
import { RightDock } from './RightDock';
import { SkillIcon } from './SkillIcon';
import { StashModal } from './StashModal';
import { TouchControls } from './TouchControls';
import { MAX_CAMERA_ZOOM, MIN_CAMERA_ZOOM, registerOptionsMenuNavHandler, useGameStore } from './store';
import { WaygateModal } from './WaygateModal';
import { WelcomeModal } from './WelcomeModal';
import { WorldMapModal } from './WorldMapModal';

interface GameHudProps {
  snapshot: UiSnapshot;
  mapRunsCount: number;
  cameraZoom: number;
  showControlHints: boolean;
  optionsMenuOpen: boolean;
  onSetOptionsMenuOpen: (open: boolean) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onRespawn: () => void;
  onContinueEndless: () => void;
  onToggleMute: () => void;
  onOpenMapStats: () => void;
  onOpenControls: () => void;
  onOpenSettings: () => void;
  onChangeClass: () => void;
  onToggleDockCollapsed: () => void;
  onSetDockCollapsed: (collapsed: boolean) => void;
  onSetDockControllerFocused: (focused: boolean) => void;
  onSetConfirmDialogOpen: (open: boolean) => void;
  onEquip: (itemId: string) => void;
  onUnequip: (slot: EquipSlot) => void;
  onDrop: (itemId: string) => void;
  onSalvage: (itemId: string) => void;
  onCraft: (currencyId: CurrencyId, itemId: string) => void;
  onEnterSanctuary: () => void;
  onCompleteAndReturnToSanctuary: () => void;
  onOpenWaygate: (tab?: 'campaign' | 'descent' | 'waystone' | 'pinnacle') => void;
  onCloseWaygate: () => void;
  onOpenStash: () => void;
  onCloseStash: () => void;
  onToggleWorldMap: () => void;
  onCloseWorldMap: () => void;
  onFastTravelWaypoint: (zoneId: OverworldZoneId) => void;
  onToggleMastery: () => void;
  onCloseMastery: () => void;
  onAllocateMastery: (id: MasteryId) => void;
  onToggleQuestJournal: () => void;
  onCloseQuestJournal: () => void;
  onAcceptQuest: (id: QuestId) => void;
  onCompleteQuest: (id: QuestId) => void;
  onUseRation: () => void;
  onUseTonic: () => void;
  onCloseNoticeBoard: () => void;
  onCloseInspectable: () => void;
  onClaimBounty: (bountyId: string) => void;
  onDepositToStash: (itemId: string, tabIndex: number) => void;
  onWithdrawFromStash: (tabIndex: number, itemId: string) => void;
  onCloseNpcDialog: () => void;
  onTriggerNpcService: () => void;
  onLaunchCampaign: (stage: number) => void;
  onLaunchDescent: (depth: number) => void;
  onLaunchWaystone: (waystoneId: string) => void;
  onCraftWaystone: (currencyId: CurrencyId, waystoneId: string) => void;
  onLaunchPinnacle: () => void;
  onDismissWelcome: (alsoHideTracker?: boolean) => void;
  onDismissOnboardingTracker: () => void;
}

export function GameHud({
  snapshot,
  mapRunsCount,
  cameraZoom,
  showControlHints,
  optionsMenuOpen,
  onSetOptionsMenuOpen,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onRespawn,
  onContinueEndless,
  onToggleMute,
  onOpenMapStats,
  onOpenControls,
  onOpenSettings,
  onChangeClass,
  onToggleDockCollapsed,
  onSetDockCollapsed,
  onSetDockControllerFocused,
  onSetConfirmDialogOpen,
  onEquip,
  onUnequip,
  onDrop: _onDrop,
  onSalvage,
  onCraft,
  onEnterSanctuary,
  onCompleteAndReturnToSanctuary,
  onOpenWaygate,
  onCloseWaygate,
  onOpenStash,
  onCloseStash,
  onToggleWorldMap,
  onCloseWorldMap,
  onFastTravelWaypoint,
  onToggleMastery,
  onCloseMastery,
  onAllocateMastery,
  onToggleQuestJournal,
  onCloseQuestJournal,
  onAcceptQuest,
  onCompleteQuest,
  onUseRation,
  onUseTonic,
  onCloseNoticeBoard,
  onCloseInspectable,
  onClaimBounty,
  onDepositToStash,
  onWithdrawFromStash,
  onCloseNpcDialog,
  onTriggerNpcService,
  onLaunchCampaign,
  onLaunchDescent,
  onLaunchWaystone,
  onCraftWaystone,
  onLaunchPinnacle,
  onDismissWelcome,
  onDismissOnboardingTracker,
}: GameHudProps) {
  const isGamepad = snapshot.inputMode === 'gamepad';
  const touchControlsSetting = useGameStore((s) => s.appSettings.touchControls);
  const showFpsCounter = useGameStore((s) => s.appSettings.showFpsCounter);
  const perfMetrics = useGameStore((s) => s.perfMetrics);
  const isTouchDevice =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const showTouchControls =
    touchControlsSetting === 'on' ||
    (touchControlsSetting === 'auto' && isTouchDevice && !isGamepad);
  const anyModalOpen =
    snapshot.playerDead ||
    snapshot.runVictory ||
    snapshot.showWaygate ||
    snapshot.showStash ||
    snapshot.showWorldMap ||
    snapshot.showMastery ||
    snapshot.showQuestJournal ||
    snapshot.showNoticeBoard ||
    Boolean(snapshot.activeInspectable) ||
    Boolean(snapshot.activeNpc);
  const touchControlsVisible = showTouchControls && !anyModalOpen && snapshot.dockCollapsed;
  const hpPct = Math.max(0, Math.min(100, (snapshot.playerHp / snapshot.playerMaxHp) * 100));
  const target = snapshot.focusedEnemy;

  const [dismissedToastSeq, setDismissedToastSeq] = useState<number | null>(null);
  const [dismissedRegionSeq, setDismissedRegionSeq] = useState<number | null>(null);
  const [dismissedMilestoneSeq, setDismissedMilestoneSeq] = useState<number | null>(null);
  const [masteryInitialTab, setMasteryInitialTab] = useState<'masteries' | 'milestones'>('masteries');
  const [menuFocusIdx, setMenuFocusIdx] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(
    () => typeof document !== 'undefined' && Boolean(document.fullscreenElement),
  );
  const optionsMenuRef = useRef<HTMLDivElement | null>(null);

  const canFullscreen =
    typeof document !== 'undefined' &&
    Boolean(
      document.documentElement?.requestFullscreen ||
        (document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> })
          ?.webkitRequestFullscreen,
    );

  useEffect(() => {
    const onFsChange = () =>
      setIsFullscreen(
        Boolean(
          document.fullscreenElement ||
            (document as Document & { webkitFullscreenElement?: Element | null })
              .webkitFullscreenElement,
        ),
      );
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  const toggleFullscreen = async () => {
    if (!canFullscreen) return;
    try {
      const docEl = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void>;
      };
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
        webkitExitFullscreen?: () => Promise<void>;
      };
      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        if (doc.exitFullscreen) await doc.exitFullscreen();
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
      } else {
        if (docEl.requestFullscreen) {
          await docEl.requestFullscreen({ navigationUI: 'hide' }).catch(() => docEl.requestFullscreen());
        } else if (docEl.webkitRequestFullscreen) {
          await docEl.webkitRequestFullscreen();
        }
        if (isTouchDevice) {
          const ori = screen.orientation as ScreenOrientation & {
            lock?: (orientation: string) => Promise<void>;
          };
          await ori?.lock?.('landscape').catch(() => undefined);
        }
      }
    } catch {
      // Ignore browser fullscreen/orientation restrictions
    }
  };

  const hasReadyQuest = Object.values(snapshot.questProgress).some((q) => q?.status === 'ready');
  const hasMenuAlert = snapshot.unspentMasteryPoints > 0 || hasReadyQuest;

  const optionsMenuItems: Array<{
    id: string;
    label: string;
    meta?: string;
    metaTone?: 'on' | 'muted' | 'alert';
    accent?: boolean;
    dividerBefore?: boolean;
    keepOpen?: boolean;
    action: () => void;
  }> = [
    ...(snapshot.mapMode === 'sanctuary'
      ? [
          {
            id: 'waygate',
            label: 'Waygate',
            meta: 'Portal',
            accent: true,
            action: () => onOpenWaygate('campaign'),
          },
          {
            id: 'stash',
            label: 'Global Stash',
            meta: 'Vault',
            action: onOpenStash,
          },
        ]
      : [
          {
            id: 'return-sanctuary',
            label: 'Return to Sanctuary',
            meta: 'Home',
            action:
              snapshot.nearPortal && !snapshot.portalLockReason
                ? onCompleteAndReturnToSanctuary
                : onEnterSanctuary,
          },
        ]),
    {
      id: 'mastery',
      label: 'Mastery',
      meta: snapshot.unspentMasteryPoints > 0 ? `+${snapshot.unspentMasteryPoints}` : 'K',
      metaTone: snapshot.unspentMasteryPoints > 0 ? 'alert' : undefined,
      accent: snapshot.unspentMasteryPoints > 0,
      action: onToggleMastery,
    },
    {
      id: 'quests',
      label: 'Quests',
      meta: hasReadyQuest ? 'Ready' : 'J',
      metaTone: hasReadyQuest ? 'alert' : undefined,
      accent: hasReadyQuest,
      action: onToggleQuestJournal,
    },
    {
      id: 'world-map',
      label: 'World Map',
      meta: 'M',
      action: onToggleWorldMap,
    },
    {
      id: 'map-log',
      label: 'Map Log',
      meta: String(mapRunsCount),
      action: onOpenMapStats,
    },
    {
      id: 'settings',
      label: 'Settings',
      meta: 'App',
      accent: true,
      dividerBefore: true,
      action: onOpenSettings,
    },
    {
      id: 'controls',
      label: 'Controls',
      meta: '?',
      action: onOpenControls,
    },
    {
      id: 'sound',
      label: 'Sound Effects',
      meta: snapshot.sfxMuted ? 'Off' : 'On',
      metaTone: snapshot.sfxMuted ? 'muted' : 'on',
      keepOpen: true,
      action: onToggleMute,
    },
    ...(canFullscreen
      ? [
          {
            id: 'fullscreen',
            label: isFullscreen ? 'Exit Fullscreen' : 'Fullscreen',
            meta: isFullscreen ? 'On' : '⛶',
            keepOpen: true,
            action: () => void toggleFullscreen(),
          },
        ]
      : []),
    {
      id: 'dock',
      label: snapshot.dockCollapsed ? 'Show Gear Dock' : 'Hide Gear Dock',
      meta: isGamepad ? 'Menu' : 'I',
      action: onToggleDockCollapsed,
    },
    {
      id: 'characters',
      label: 'Characters / Title',
      meta: 'Exit',
      dividerBefore: true,
      action: onChangeClass,
    },
  ];

  useEffect(() => {
    if (!optionsMenuOpen) {
      registerOptionsMenuNavHandler(null);
      return;
    }
    setMenuFocusIdx(0);
    const onPointerDown = (e: MouseEvent) => {
      if (optionsMenuRef.current && !optionsMenuRef.current.contains(e.target as Node)) {
        onSetOptionsMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        onSetOptionsMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      registerOptionsMenuNavHandler(null);
    };
  }, [optionsMenuOpen, onSetOptionsMenuOpen]);

  useEffect(() => {
    if (!optionsMenuOpen) return;
    registerOptionsMenuNavHandler((nav) => {
      if (nav.cancel) {
        onSetOptionsMenuOpen(false);
        return;
      }
      if (nav.up) {
        setMenuFocusIdx((i) => (i - 1 + optionsMenuItems.length) % optionsMenuItems.length);
      } else if (nav.down) {
        setMenuFocusIdx((i) => (i + 1) % optionsMenuItems.length);
      } else if (nav.confirm) {
        const item = optionsMenuItems[menuFocusIdx];
        if (item) {
          if (!item.keepOpen) onSetOptionsMenuOpen(false);
          item.action();
        }
      }
    });
  });
  const activeToast =
    snapshot.craftFeedback && snapshot.craftFeedback.seq !== dismissedToastSeq
      ? snapshot.craftFeedback
      : null;
  const activeRegionBanner =
    snapshot.regionBanner && snapshot.regionBanner.seq !== dismissedRegionSeq
      ? snapshot.regionBanner
      : null;
  const activeMilestoneBanner =
    snapshot.milestoneBanner && snapshot.milestoneBanner.seq !== dismissedMilestoneSeq
      ? snapshot.milestoneBanner
      : null;

  const activeToastSeq = activeToast?.seq ?? null;
  useEffect(() => {
    if (activeToastSeq === null) return;
    const timer = window.setTimeout(() => {
      setDismissedToastSeq((cur) => (cur === activeToastSeq ? cur : activeToastSeq));
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [activeToastSeq]);

  const activeRegionSeq = activeRegionBanner?.seq ?? null;
  useEffect(() => {
    if (activeRegionSeq === null) return;
    const timer = window.setTimeout(() => {
      setDismissedRegionSeq((cur) => (cur === activeRegionSeq ? cur : activeRegionSeq));
    }, 3400);
    return () => window.clearTimeout(timer);
  }, [activeRegionSeq]);

  const activeMilestoneSeq = activeMilestoneBanner?.seq ?? null;
  useEffect(() => {
    if (activeMilestoneSeq === null) return;
    const timer = window.setTimeout(() => {
      setDismissedMilestoneSeq((cur) => (cur === activeMilestoneSeq ? cur : activeMilestoneSeq));
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [activeMilestoneSeq]);

  const xpPct = Math.max(
    0,
    Math.min(100, Math.round((snapshot.playerXp / Math.max(1, snapshot.playerXpToNext)) * 100)),
  );
  const claimedSet = new Set(snapshot.claimedMilestones);
  const nextLevelMilestone = PROGRESSION_MILESTONES.find(
    (m) => m.category === 'level' && !claimedSet.has(m.id),
  );

  return (
    <div
      className={`hud-layer atmosphere-region-${snapshot.regionIndex} ${
        showTouchControls ? 'touch-hud-active' : ''
      }`}
    >
      <div className="viewport-vignette" aria-hidden="true" />
      {/* Top-Left Region & Floor Info */}
      <div className="hud-top-left">
        {isTouchDevice && canFullscreen && !isFullscreen && (
          <button
            type="button"
            className="mobile-fullscreen-btn ornate-panel"
            onClick={() => void toggleFullscreen()}
          >
            ⛶ Fullscreen
          </button>
        )}
        <div className="hud-zone-card ornate-panel">
          <div className="hud-region">{snapshot.regionName}</div>
          <div className="hud-map-name">{snapshot.mapName}</div>
          {(snapshot.mapMode === 'sanctuary' ||
            snapshot.mapMode === 'overworld' ||
            snapshot.mapMods.length === 0) && (
            <div className="hud-coords">
              {snapshot.mapMode === 'sanctuary' ? (
                <>
                  Fragments:{' '}
                  <strong>
                    ♛{snapshot.bossFragments.emberCrown} ◈{snapshot.bossFragments.abyssalCore} ⚷
                    {snapshot.bossFragments.voidKey}
                  </strong>{' '}
                  · Ore: <strong>{snapshot.supplies.oreShards}/4</strong>
                </>
              ) : snapshot.mapMode === 'overworld' ? (
                <>
                  Overworld · Nearby Foes: <strong>{snapshot.enemiesRemaining}</strong> · Ore:{' '}
                  <strong>{snapshot.supplies.oreShards}/4</strong>
                </>
              ) : (
                <>
                  Foes:{' '}
                  <strong>
                    {snapshot.enemiesRemaining}/{snapshot.enemiesTotal}
                  </strong>{' '}
                  · Caches:{' '}
                  <strong>
                    {snapshot.chestsOpened}/{snapshot.chestsTotal}
                  </strong>{' '}
                  · Ore: <strong>{snapshot.supplies.oreShards}/4</strong>
                </>
              )}
            </div>
          )}
        </div>

        {/* PoE-Style Active Map Modifiers & Risk-Reward Summary */}
        {snapshot.mapMods.length > 0 && (
          <div className="hud-map-mods ornate-panel">
            <div className="map-mods-header">
              <span>MAP MODIFIERS · FLOOR {snapshot.mapIndex}</span>
              <span className="map-mods-rewards">
                +{snapshot.mapQuantityBonus}% Qty · +{snapshot.mapCurrencyBonus}% Cur
                {snapshot.mapPackSizeBonus > 0 ? ` · +${snapshot.mapPackSizeBonus}% Pack` : ''}
              </span>
            </div>
            <ul className="map-mods-list">
              {snapshot.mapMods.map((mod) => (
                <li key={mod.id} className={`map-mod-item cat-${mod.category}`}>
                  <span className="map-mod-dot" />
                  <span>{mod.label}</span>
                </li>
              ))}
            </ul>
            {snapshot.mapMode !== 'sanctuary' && snapshot.mapMode !== 'overworld' && (
              <div className="map-mods-footer">
                Foes:{' '}
                <strong>
                  {snapshot.enemiesRemaining}/{snapshot.enemiesTotal}
                </strong>{' '}
                · Caches:{' '}
                <strong>
                  {snapshot.chestsOpened}/{snapshot.chestsTotal}
                </strong>{' '}
                · Ore: <strong>{snapshot.supplies.oreShards}/4</strong>
              </div>
            )}
          </div>
        )}

        {/* Active Shrine Buffs & Cursed Obelisk Ambush Status */}
        {snapshot.activeBuffs.length > 0 && (
          <div className="hud-buffs-row">
            {snapshot.activeBuffs.map((buff) => (
              <div
                key={buff.kind}
                className="hud-buff-pill ornate-panel"
                style={{ borderColor: buff.color }}
                title={buff.description}
              >
                <span className="buff-dot" style={{ background: buff.color }} />
                <span className="buff-name">{buff.name.replace('Shrine of ', '')}</span>
                <span className="buff-timer">{Math.ceil(buff.remaining)}s</span>
              </div>
            ))}
          </div>
        )}

        {snapshot.activeObeliskEvent && (
          <div className="hud-obelisk-banner ornate-panel">
            <span className="obelisk-pulse-dot" />
            <span>
              CURSED AMBUSH · WAVE {snapshot.activeObeliskEvent.wave}/2 ·{' '}
              <strong>{snapshot.activeObeliskEvent.remainingEnemies}</strong> FOES LEFT
            </span>
          </div>
        )}

        {/* New-Player 5-Step Objective Tracker */}
        {snapshot.onboarding.welcomeDismissed && !snapshot.onboarding.trackerDismissed && (
          <OnboardingTracker
            onboarding={snapshot.onboarding}
            isGamepad={isGamepad}
            onDismiss={onDismissOnboardingTracker}
          />
        )}
      </div>

      {/* Seamless Overworld Region Entry Banner */}
      {activeRegionBanner && !snapshot.playerDead && !target && (
        <div key={activeRegionBanner.seq} className="region-entry-banner ornate-panel">
          <div className="region-entry-eyebrow">{activeRegionBanner.tierLabel}</div>
          <div className="region-entry-name">{activeRegionBanner.name}</div>
          <div className="region-entry-sub">{activeRegionBanner.subtitle}</div>
        </div>
      )}

      {/* Progression Milestone Unlocked Banner */}
      {activeMilestoneBanner && !activeRegionBanner && !snapshot.playerDead && !target && (
        <div key={activeMilestoneBanner.seq} className="milestone-unlock-banner ornate-panel">
          <div className="milestone-banner-eyebrow">MILESTONE UNLOCKED</div>
          <div className="milestone-banner-title">{activeMilestoneBanner.title}</div>
          <div className="milestone-banner-reward">{activeMilestoneBanner.rewardSummary}</div>
        </div>
      )}

      {/* Top-Center Player HP (Touch) + XP Bar & Compact Stylized Enemy Target Frame */}
      <div className="hud-top-center">
        {touchControlsVisible && (
          <div className="hud-touch-hp-bar-wrap ornate-panel" aria-label="Player Health">
            <span className="touch-hp-badge">HP</span>
            <div className="touch-hp-track">
              <div className="touch-hp-fill" style={{ width: `${hpPct}%` }} />
              <span className="touch-hp-label">
                {Math.round(snapshot.playerHp).toLocaleString()} /{' '}
                {snapshot.playerMaxHp.toLocaleString()} ({Math.round(hpPct)}%)
              </span>
            </div>
          </div>
        )}
        <div className="hud-xp-bar-wrap ornate-panel">
          <span className="xp-level-badge">LV.{snapshot.playerLevel}</span>
          <div
            className="xp-track"
            title={`${snapshot.playerXp.toLocaleString()} / ${snapshot.playerXpToNext.toLocaleString()} XP (${xpPct}%)${
              nextLevelMilestone
                ? ` · Next Milestone: Lv.${nextLevelMilestone.levelReq} (${nextLevelMilestone.rewardSummary})`
                : ''
            }`}
          >
            <div className="xp-fill" style={{ width: `${xpPct}%` }} />
            <div className="xp-ticks" aria-hidden="true" />
            <span className="xp-label">
              {snapshot.playerXp.toLocaleString()} / {snapshot.playerXpToNext.toLocaleString()} XP (
              {xpPct}%)
            </span>
          </div>
          <button
            type="button"
            className={`xp-milestone-pill ${snapshot.unspentMasteryPoints > 0 ? 'has-points' : ''}`}
            onClick={() => {
              setMasteryInitialTab(snapshot.unspentMasteryPoints > 0 ? 'masteries' : 'milestones');
              if (!snapshot.showMastery) onToggleMastery();
            }}
            title={
              snapshot.unspentMasteryPoints > 0
                ? 'Open Masteries to spend Mastery Points (K)'
                : 'View Progression Milestones (K)'
            }
          >
            {snapshot.unspentMasteryPoints > 0
              ? `+${snapshot.unspentMasteryPoints} Mastery`
              : nextLevelMilestone
                ? `Next: Lv.${nextLevelMilestone.levelReq}`
                : `Milestones ${claimedSet.size}/${PROGRESSION_MILESTONES.length}`}
          </button>
        </div>

        {target && !snapshot.playerDead && (
          <div className={`hud-target-card ornate-panel tier-${target.tier}`}>
            <div className="target-header">
              <span className="target-name">
                {target.tier === 'boss'
                  ? '♛ '
                  : target.tier === 'rare'
                    ? '✦ '
                    : target.tier === 'magic'
                      ? '❖ '
                      : ''}
                {target.name}
              </span>
              <span className="target-hp-num">
                {target.hp.toLocaleString()} / {target.maxHp.toLocaleString()}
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
      </div>

      {/* Top-Right Always-Visible Minimap & Optional Perf Overlay */}
      <div className="hud-top-right">
        <Minimap visible isGamepad={isGamepad} onOpenWorldMap={onToggleWorldMap} />
        {showFpsCounter && perfMetrics && (
          <div className="hud-perf-overlay" aria-label="Performance Metrics">
            <span
              className={`perf-fps ${
                perfMetrics.fps >= 50 ? 'good' : perfMetrics.fps >= 30 ? 'warn' : 'low'
              }`}
            >
              {perfMetrics.fps} FPS
            </span>
            <span className="perf-sep">·</span>
            <span>{perfMetrics.frameMs.toFixed(1)}ms</span>
            <span className="perf-max">max {perfMetrics.maxMs.toFixed(1)}ms</span>
          </div>
        )}
      </div>

      {/* Interact Prompt (Sanctuary Station -> NPC -> Overworld Dungeon Entrance -> Loot -> Chest -> NW Portal) */}
      {!snapshot.playerDead &&
        !snapshot.runVictory &&
        !snapshot.dockControllerFocused &&
        !snapshot.showWaygate &&
        !snapshot.showStash &&
        !snapshot.activeNpc &&
        (snapshot.nearStation ||
          snapshot.nearNpc ||
          snapshot.nearDungeonEntrance ||
          snapshot.nearShrine ||
          snapshot.nearObelisk ||
          snapshot.nearWaypoint ||
          snapshot.nearResourceNode ||
          snapshot.nearInspectable ||
          snapshot.nearLootLabel ||
          snapshot.nearChest ||
          snapshot.nearPortal) &&
        (() => {
          const isObeliskPrompt =
            !snapshot.nearStation &&
            !snapshot.nearNpc &&
            !snapshot.nearDungeonEntrance &&
            !snapshot.nearShrine &&
            Boolean(snapshot.nearObelisk);
          const isPortalPrompt =
            !snapshot.nearStation &&
            !snapshot.nearNpc &&
            !snapshot.nearDungeonEntrance &&
            !snapshot.nearShrine &&
            !snapshot.nearObelisk &&
            !snapshot.nearWaypoint &&
            !snapshot.nearResourceNode &&
            !snapshot.nearInspectable &&
            !snapshot.nearLootLabel &&
            !snapshot.nearChest &&
            snapshot.nearPortal;
          const portalLocked = isPortalPrompt && Boolean(snapshot.portalLockReason);
          return (
            <div className={`hud-portal-prompt ${portalLocked ? 'portal-locked' : ''}`}>
              <span className={`prompt-key ${portalLocked ? 'locked' : ''}`}>
                {isPortalPrompt
                  ? portalLocked
                    ? snapshot.portalStabilizeRemaining > 0 && !snapshot.bossAlive
                      ? '⏳'
                      : '🔒'
                    : isGamepad
                      ? 'Hold A'
                      : 'G'
                  : isObeliskPrompt
                    ? isGamepad
                      ? 'Hold A'
                      : 'Hold F'
                    : isGamepad
                      ? 'A'
                      : 'F'}
              </span>
              <span className="portal-prompt-text">
                {snapshot.nearStation
                  ? `Use ${snapshot.nearStation.name} (${snapshot.nearStation.subtitle})`
                  : snapshot.nearNpc
                    ? `Talk to ${snapshot.nearNpc.name} (${snapshot.nearNpc.title})`
                    : snapshot.nearDungeonEntrance
                      ? `Enter ${snapshot.nearDungeonEntrance.name} (${snapshot.nearDungeonEntrance.subtitle})`
                      : snapshot.nearShrine
                        ? `Claim ${snapshot.nearShrine.name} (or click)`
                        : snapshot.nearObelisk
                          ? `Activate ${snapshot.nearObelisk.name} (+${snapshot.nearObelisk.lootRarityBonus}% Rarity)`
                          : snapshot.nearWaypoint
                            ? `Open Waypoint Map · ${snapshot.nearWaypoint.name}`
                            : snapshot.nearResourceNode
                              ? `${
                                  snapshot.nearResourceNode.kind === 'fishing'
                                    ? 'Fish'
                                    : snapshot.nearResourceNode.kind === 'mining'
                                      ? 'Mine'
                                      : 'Forage'
                                } ${snapshot.nearResourceNode.name} (or click)`
                              : snapshot.nearInspectable
                                ? `Examine ${snapshot.nearInspectable.title} (or click)`
                                : snapshot.nearLootLabel
                                  ? `Pick up ${snapshot.nearLootLabel}`
                                  : snapshot.nearChest
                                    ? 'Open Treasure Chest (or click)'
                                    : snapshot.portalLockReason
                                      ? snapshot.portalLockReason
                                      : `${snapshot.portalLabel}${isGamepad ? '' : ' (or Hold F)'}`}
                {isObeliskPrompt && snapshot.obeliskHoldProgress > 0 && (
                  <span className="portal-hold-track">
                    <span
                      className="portal-hold-fill obelisk-hold-fill"
                      style={{ width: `${Math.round(snapshot.obeliskHoldProgress * 100)}%` }}
                    />
                  </span>
                )}
                {isPortalPrompt && !portalLocked && snapshot.portalHoldProgress > 0 && (
                  <span className="portal-hold-track">
                    <span
                      className="portal-hold-fill"
                      style={{ width: `${Math.round(snapshot.portalHoldProgress * 100)}%` }}
                    />
                  </span>
                )}
              </span>
              {isPortalPrompt && !portalLocked && snapshot.portalAllowsSanctuaryReturn && (
                <button
                  type="button"
                  className="portal-secondary-btn"
                  onClick={onCompleteAndReturnToSanctuary}
                >
                  <span className="prompt-key secondary">{isGamepad ? 'LB' : 'T'}</span>
                  <span>Return to Sanctuary</span>
                </button>
              )}
            </div>
          );
        })()}

      {(() => {
        const displayObelisk = snapshot.hoveredObelisk ?? snapshot.nearObelisk;
        if (!displayObelisk) return null;
        const rarityLabel =
          displayObelisk.rarity === 'unique'
            ? 'Unique'
            : displayObelisk.rarity === 'rare'
              ? 'Rare'
              : 'Magic';
        return (
          <div className={`poe-tooltip obelisk-poe-card rarity-${displayObelisk.rarity}`}>
            <div className="tt-banner">
              <div className="tt-name">{displayObelisk.name}</div>
              <div className="tt-basetype">
                {rarityLabel} · {displayObelisk.spawnMult}x Enemies · +
                {displayObelisk.lootRarityBonus}% Loot Rarity
              </div>
            </div>
            <div className="tt-body">
              <div className="tt-mods">
                {displayObelisk.modifiers.map((mod) => (
                  <div key={mod} className="tt-mod">
                    {mod}
                  </div>
                ))}
              </div>
              <div className="obelisk-hover-hint">
                {snapshot.nearObelisk?.id === displayObelisk.id
                  ? isGamepad
                    ? 'Hold A to Activate'
                    : 'Hold F or Hold Click to Activate'
                  : isGamepad
                    ? 'Approach & Hold A to Activate'
                    : 'Approach & Hold F or Hold Click to Activate'}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Active Gathering Channeling Progress Bar */}
      {snapshot.activeGather && !snapshot.playerDead && (
        <div className="gather-progress-wrap ornate-panel">
          <div className="gather-progress-label">
            {snapshot.activeGather.kind === 'fishing'
              ? 'Fishing'
              : snapshot.activeGather.kind === 'mining'
                ? 'Mining'
                : 'Foraging'}{' '}
            {snapshot.activeGather.name}...
          </div>
          <div className="gather-progress-track">
            <div
              className="gather-progress-fill"
              style={{
                width: `${Math.min(
                  100,
                  (snapshot.activeGather.elapsed / snapshot.activeGather.duration) * 100,
                )}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Bottom-Left Glowing Glass Health Orb + Field Supplies Belt */}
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
        <div className="supplies-belt">
          <div className="supply-gather-lvl" title="Gathering Level (boosts double harvest chance)">
            Gather Lv.{snapshot.gatheringLevel}
          </div>
          <button
            type="button"
            className="supply-pill ornate-panel"
            disabled={snapshot.supplies.rations <= 0 || snapshot.rationCooldown > 0}
            onClick={onUseRation}
            title="Hearty Ration (R): Restore 40% HP immediately (10s CD)"
          >
            <span className="supply-key">R</span>
            <span>Ration ×{snapshot.supplies.rations}</span>
            {snapshot.rationCooldown > 0 && (
              <span className="supply-cd">{Math.ceil(snapshot.rationCooldown)}s</span>
            )}
          </button>
          <button
            type="button"
            className={`supply-pill ornate-panel ${snapshot.tonicTimer > 0 ? 'is-active' : ''}`}
            disabled={snapshot.supplies.tonics <= 0}
            onClick={onUseTonic}
            title="Herbal Tonic (V): +15% Speed & Power for 45s"
          >
            <span className="supply-key">V</span>
            <span>Tonic ×{snapshot.supplies.tonics}</span>
            {snapshot.tonicTimer > 0 && (
              <span className="supply-cd">{Math.ceil(snapshot.tonicTimer)}s</span>
            )}
          </button>
        </div>
      </div>

      {/* Virtual Touch Thumbstick & Action Buttons (Auto-hidden when a Gamepad is active, Off in Settings, or Bag/Gear is expanded) */}
      {touchControlsVisible && <TouchControls snapshot={snapshot} />}

      {/* Bottom-Center Compact SVG Skill Bar */}
      <div className="hud-bottom">
        {!snapshot.onboarding.steps.castSkill &&
          !snapshot.onboarding.trackerDismissed &&
          !snapshot.playerDead && (
            <div className="autofire-callout ornate-panel" role="status">
              <span className="autofire-badge">TIP</span>
              <span>
                {isGamepad ? (
                  <>
                    Hold <kbd>X</kbd> to auto-fire{' '}
                    <strong>{snapshot.skills[0]?.name ?? 'Primary'}</strong> · <kbd>LS</kbd> Move
                    · <kbd>B</kbd> Dash
                  </>
                ) : (
                  <>
                    Hold <kbd>Q</kbd> or <kbd>RMB</kbd> to auto-fire{' '}
                    <strong>{snapshot.skills[0]?.name ?? 'Primary'}</strong> · <kbd>LMB</kbd> Move
                    · <kbd>Space</kbd> Dash
                  </>
                )}
              </span>
            </div>
          )}
        <div className="skill-bar ornate-panel">
          {snapshot.skills.map((skill) => {
            const onCd = skill.remainingCooldown > 0.01;
            const cdPct = onCd ? (skill.remainingCooldown / skill.cooldown) * 100 : 0;
            const rawKey = isGamepad ? skill.xboxLabel : skill.keyLabel;
            const compactKey =
              rawKey === 'Q / RMB' ? 'Q' : rawKey === 'Space' ? 'Spc' : rawKey;
            return (
              <div
                key={skill.id}
                className={`skill-slot ${onCd ? 'on-cd' : ''}`}
                style={{ '--skill-accent': skill.accentColor } as React.CSSProperties}
                title={`${skill.name} (${rawKey}) · ${skill.cooldown}s CD`}
              >
                <div className="skill-icon-wrap">
                  <SkillIcon skillId={skill.id} color={skill.accentColor} size={28} />
                </div>
                <span className="skill-glyph">{compactKey}</span>
                {onCd && (
                  <>
                    <div className="skill-cd-overlay" style={{ height: `${cdPct}%` }} />
                    <span className="skill-cd-num">
                      {skill.remainingCooldown.toFixed(1)}
                    </span>
                  </>
                )}
                <div className="skill-tooltip ornate-panel" role="tooltip">
                  <strong>{skill.name}</strong>
                  <span>
                    {skill.slot === 'primary'
                      ? `Hold ${rawKey} to auto-fire · ${skill.cooldown}s CD`
                      : `${rawKey} · ${skill.cooldown}s CD`}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {showControlHints && (
          <div className="hud-move-tip">
            {isGamepad ? (
              <>
                <kbd>LS</kbd> Move · Hold <kbd>X</kbd> Auto-Fire · <kbd>Y/RB</kbd> Skills ·{' '}
                <kbd>B</kbd> Dash · <kbd>A</kbd> Loot · <kbd>Menu</kbd> Gear
              </>
            ) : (
              <>
                <kbd>LMB</kbd> Move · Hold <kbd>Q/RMB</kbd> Auto-Fire · <kbd>W/E</kbd> Skills ·{' '}
                <kbd>Space</kbd> Dash · <kbd>F</kbd> Loot · <kbd>I</kbd> Gear
              </>
            )}
          </div>
        )}
      </div>

      {/* Bottom-Right OSRS-Style Tabbed Backpack, Worn Gear & Currency Dock */}
      {!snapshot.playerDead &&
        !snapshot.runVictory &&
        !snapshot.showWaygate &&
        !snapshot.showStash &&
        !snapshot.showWorldMap &&
        !snapshot.activeNpc && (
          <RightDock
            snapshot={snapshot}
            optionsMenuRef={optionsMenuRef}
            optionsButton={
              <button
                type="button"
                className={`dock-options-btn ${optionsMenuOpen ? 'open' : ''} ${
                  hasMenuAlert ? 'has-alert' : ''
                }`}
                aria-expanded={optionsMenuOpen}
                aria-haspopup="menu"
                aria-label="Options"
                onClick={() => onSetOptionsMenuOpen(!optionsMenuOpen)}
                title={
                  isGamepad
                    ? 'Options (LT) — Mastery, Quests, Settings & Controls'
                    : 'Options — Mastery, Quests, Settings & Controls'
                }
              >
                <span className="dock-options-cog" aria-hidden="true">
                  ⚙
                </span>
              </button>
            }
            optionsPopover={
              optionsMenuOpen ? (
                <div
                  className="hud-bottom-menu-popover dock-options-popover ornate-panel"
                  role="menu"
                  aria-label="Game Options Menu"
                >
                  {optionsMenuItems.map((item, idx) => (
                    <div key={item.id}>
                      {item.dividerBefore && <div className="hud-bottom-menu-divider" />}
                      <button
                        type="button"
                        role="menuitem"
                        className={`hud-bottom-menu-item ${item.accent ? 'accent' : ''} ${
                          isGamepad && idx === menuFocusIdx ? 'focused' : ''
                        }`}
                        onMouseEnter={() => setMenuFocusIdx(idx)}
                        onClick={() => {
                          if (!item.keepOpen) onSetOptionsMenuOpen(false);
                          item.action();
                        }}
                      >
                        <span>{item.label}</span>
                        {item.meta && (
                          <span className={`menu-item-meta ${item.metaTone ?? ''}`}>
                            {item.meta}
                          </span>
                        )}
                      </button>
                    </div>
                  ))}
                  <div className="hud-bottom-menu-divider" />
                  <div className="hud-menu-zoom-row" aria-label="Camera Zoom">
                    <span className="hud-menu-zoom-label">Zoom</span>
                    <div className="hud-menu-zoom-controls">
                      <button
                        type="button"
                        className="hud-menu-zoom-btn"
                        onClick={onZoomOut}
                        disabled={cameraZoom <= MIN_CAMERA_ZOOM}
                        title={isGamepad ? 'Zoom Out (D-Pad Down)' : 'Zoom Out (Scroll Down / -)'}
                      >
                        −
                      </button>
                      <button
                        type="button"
                        className="hud-menu-zoom-pct"
                        onClick={onResetZoom}
                        title="Reset Zoom to 100% (0)"
                      >
                        {Math.round(cameraZoom * 100)}%
                      </button>
                      <button
                        type="button"
                        className="hud-menu-zoom-btn"
                        onClick={onZoomIn}
                        disabled={cameraZoom >= MAX_CAMERA_ZOOM}
                        title={isGamepad ? 'Zoom In (D-Pad Up)' : 'Zoom In (Scroll Up / +)'}
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              ) : null
            }
            onToggleCollapse={onToggleDockCollapsed}
            onSetCollapsed={onSetDockCollapsed}
            onSetControllerFocused={onSetDockControllerFocused}
            onSetConfirmDialogOpen={onSetConfirmDialogOpen}
            onEquip={onEquip}
            onUnequip={onUnequip}
            onSalvage={onSalvage}
            onCraft={onCraft}
          />
      )}

      {/* Havenbrook Notice Board Modal */}
      {snapshot.showNoticeBoard && !snapshot.playerDead && (
        <NoticeBoardModal
          snapshot={snapshot}
          onClaimBounty={onClaimBounty}
          onClose={onCloseNoticeBoard}
        />
      )}

      {/* World Examine / Lore Plaque Overlay */}
      {snapshot.activeInspectable && !snapshot.playerDead && (
        <div className="modal-backdrop" onMouseDown={onCloseInspectable}>
          <div
            className="npc-dialog ornate-panel"
            role="dialog"
            aria-modal="true"
            aria-label={snapshot.activeInspectable.title}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="npc-dialog-header">
              <div>
                <h2>{snapshot.activeInspectable.title}</h2>
                <span className="npc-dialog-title">World Examination</span>
              </div>
              <button
                type="button"
                className="inv-close-btn"
                onClick={onCloseInspectable}
                aria-label="Close"
              >
                ✕
              </button>
            </div>
            <div className="npc-dialog-body">
              {snapshot.activeInspectable.lines.map((line, idx) => (
                <p key={idx}>{line}</p>
              ))}
            </div>
            <div className="npc-dialog-actions">
              <button type="button" className="primary-btn" onClick={onCloseInspectable}>
                Close
                <span className="btn-glyph">{isGamepad ? 'A / B' : 'Esc'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quest Journal Modal */}
      {snapshot.showQuestJournal && !snapshot.playerDead && (
        <QuestJournalModal snapshot={snapshot} onClose={onCloseQuestJournal} />
      )}

      {/* Character Mastery Modal */}
      {snapshot.showMastery && !snapshot.playerDead && (
        <MasteryModal
          snapshot={snapshot}
          initialTab={masteryInitialTab}
          onAllocate={onAllocateMastery}
          onClose={() => {
            setMasteryInitialTab('masteries');
            onCloseMastery();
          }}
        />
      )}

      {/* World Map Modal */}
      {snapshot.showWorldMap && !snapshot.playerDead && (
        <WorldMapModal
          snapshot={snapshot}
          onClose={onCloseWorldMap}
          onFastTravel={onFastTravelWaypoint}
        />
      )}

      {/* Global Stash Modal (Equipment-only shared vault) */}
      {snapshot.showStash && !snapshot.playerDead && (
        <StashModal
          snapshot={snapshot}
          onClose={onCloseStash}
          onDeposit={onDepositToStash}
          onWithdraw={onWithdrawFromStash}
        />
      )}

      {/* Welcome / Orientation Banner (New Character First Spawn) */}
      {!snapshot.onboarding.welcomeDismissed && !snapshot.playerDead && (
        <WelcomeModal
          playerName={snapshot.playerName}
          isGamepad={isGamepad}
          onBegin={() => onDismissWelcome(false)}
          onSkipAll={() => onDismissWelcome(true)}
        />
      )}

      {/* NPC Dialogue Modal */}
      {snapshot.activeNpc && !snapshot.playerDead && (
        <NpcDialogModal
          npc={snapshot.activeNpc}
          questProgress={snapshot.questProgress}
          isGamepad={isGamepad}
          onService={onTriggerNpcService}
          onAcceptQuest={onAcceptQuest}
          onCompleteQuest={onCompleteQuest}
          onClose={onCloseNpcDialog}
        />
      )}

      {/* Waygate & Expedition Modal */}
      {snapshot.showWaygate && !snapshot.playerDead && (
        <WaygateModal
          snapshot={snapshot}
          onClose={onCloseWaygate}
          onLaunchCampaign={onLaunchCampaign}
          onLaunchDescent={onLaunchDescent}
          onLaunchWaystone={onLaunchWaystone}
          onCraftWaystone={onCraftWaystone}
          onLaunchPinnacle={onLaunchPinnacle}
        />
      )}

      {/* Run Victory Overlay (Campaign Region III or Pinnacle Sovereign) */}
      {snapshot.runVictory && (
        <div className="death-backdrop">
          <div className="victory-panel ornate-panel">
            <p className="eyebrow">
              {snapshot.mapMode === 'pinnacle'
                ? 'THE SOVEREIGN HAS FALLEN'
                : 'ALL THREE REGIONS CONQUERED'}
            </p>
            <h2>{snapshot.mapMode === 'pinnacle' ? 'Pinnacle Victory' : 'Campaign Victory'}</h2>
            <p>
              {snapshot.mapMode === 'pinnacle'
                ? `You have vanquished The Ashen Sovereign (${snapshot.pinnacleClears} total clears)! Return to the Sanctuary to forge your spoils and challenge deeper tiers.`
                : 'You have conquered the Ashen Ruins, Sunken Crypt, and Obsidian Citadel! Return to the Sanctuary to delve the Sunken Descent, craft Waystones, and gather Boss Fragments.'}
            </p>
            {snapshot.currentRunSummary && (
              <RunSummaryStrip run={snapshot.currentRunSummary} />
            )}
            <div className="death-actions">
              <button type="button" className="primary-btn" onClick={onContinueEndless}>
                Return to Sanctuary
                <span className="btn-glyph">{isGamepad ? 'A' : 'Enter'}</span>
              </button>
              <button type="button" className="secondary-btn" onClick={onChangeClass}>
                New Class
                <span className="btn-glyph">{isGamepad ? 'B' : 'Esc'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dismissable Bottom-Right Craft / Salvage Notification Popup */}
      {activeToast && (
        <div
          key={activeToast.seq}
          className={`hud-toast-popup ornate-panel ${activeToast.success ? 'ok' : 'fail'}`}
          role="status"
          aria-live="polite"
        >
          <span className="hud-toast-text">{activeToast.text}</span>
          <button
            type="button"
            className="hud-toast-close"
            onClick={() => setDismissedToastSeq(activeToast.seq)}
            aria-label="Dismiss notification"
          >
            ✕
          </button>
        </div>
      )}

      {/* Death / Respawn Overlay */}
      {snapshot.playerDead && (
        <div className="death-backdrop">
          <div className="death-panel ornate-panel">
            <h2>You Have Fallen</h2>
            <p>
              The guardians of {snapshot.mapName} overwhelmed you. Your gear and currencies
              are safe — respawn and try again.
            </p>
            {snapshot.currentRunSummary && (
              <RunSummaryStrip run={snapshot.currentRunSummary} />
            )}
            {snapshot.unspentMasteryPoints > 0 && (
              <p className="run-summary-tip">
                Tip: You have {snapshot.unspentMasteryPoints} unspent Mastery{' '}
                {snapshot.unspentMasteryPoints === 1 ? 'point' : 'points'} — press{' '}
                <kbd>{isGamepad ? 'RB / Mastery' : 'K'}</kbd> after respawning!
              </p>
            )}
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

function RunSummaryStrip({ run }: { run: NonNullable<UiSnapshot['currentRunSummary']> }) {
  const totalKills =
    run.killsByTier.normal + run.killsByTier.magic + run.killsByTier.rare + run.killsByTier.boss;
  const totalCurrencies = Object.values(run.currencyGained).reduce((a, b) => a + b, 0);
  const secs = Math.max(0, Math.round(run.unpausedSeconds));
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  const timeStr = `${mins}:${String(rem).padStart(2, '0')}`;

  return (
    <div className="run-summary-grid" aria-label="Run Summary">
      <div className="run-summary-stat">
        <span>Time</span>
        <strong>{timeStr}</strong>
      </div>
      <div className="run-summary-stat">
        <span>Foes Slain</span>
        <strong>{totalKills}</strong>
      </div>
      <div className="run-summary-stat">
        <span>XP Gained</span>
        <strong>+{run.xpGained}</strong>
      </div>
      <div className="run-summary-stat">
        <span>Chests</span>
        <strong>
          {run.chestsOpened}/{run.chestsTotal}
        </strong>
      </div>
      <div className="run-summary-stat">
        <span>Orbs Found</span>
        <strong>+{totalCurrencies}</strong>
      </div>
    </div>
  );
}
