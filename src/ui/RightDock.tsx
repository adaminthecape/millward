import { useEffect, useRef, useState } from 'react';
import type { MenuNavEvents } from '../sim/input/inputManager';
import { getSpiritStoneRate } from '../sim/items/crafting';
import {
  canClassEquipItem,
  CURRENCY_BY_ID,
  CURRENCY_LIST,
  CURRENCY_MAX_STACK,
  getRequiredClassForItem,
  SLOT_LABELS,
} from '../sim/items/itemData';
import { getEnhancedBaseStats, getEnhancedModifiers } from '../sim/items/itemStats';
import { getSalvageYield } from '../sim/items/lootGenerator';
import type {
  ClassId,
  CurrencyId,
  EquipmentItem,
  EquipSlot,
  ItemModifier,
  ModifierKind,
  UiSnapshot,
} from '../sim/types';
import { ConfirmDialog } from './ConfirmDialog';
import { ItemIcon } from './ItemIcon';
import { registerInventoryNavHandler, useGameStore } from './store';

export type DockTab = 'backpack' | 'gear' | 'stats' | 'options';

interface RightDockProps {
  snapshot: UiSnapshot;
  optionsMenuOpen?: boolean;
  onSetOptionsMenuOpen?: (open: boolean) => void;
  hasOptionsAlert?: boolean;
  optionsPanelContent?: React.ReactNode;
  onToggleCollapse: () => void;
  onSetCollapsed: (collapsed: boolean) => void;
  onSetControllerFocused: (focused: boolean) => void;
  onSetConfirmDialogOpen: (open: boolean) => void;
  onEquip: (itemId: string) => void;
  onUnequip: (slot: EquipSlot) => void;
  onSalvage: (itemId: string) => void;
  onCraft: (currencyId: CurrencyId, itemId: string) => void;
}

const BACKPACK_SLOTS = 24;
const BACKPACK_COLS = 4;

/** Paper-doll slots ordered in visual 3x3 logical rows for smooth D-Pad navigation */
const EQUIP_NAV_ORDER: EquipSlot[] = [
  'leftHand', 'helmet', 'rightHand',
  'amulet',   'body',   'ring',
  'gloves',   'pants',  'boots',
];

type FocusSection = 'backpack' | 'gear' | 'stats' | 'options' | 'currency';

interface FocusTarget {
  section: FocusSection;
  index: number;
}

function enhancementGlowStyle(level: number): React.CSSProperties | undefined {
  if (level <= 0) return undefined;
  const t = level / 9;
  const blur1 = Math.round(4 + t * 14);
  const blur2 = Math.round(2 + t * 8);
  const alpha1 = (0.22 + t * 0.65).toFixed(2);
  const alpha2 = (0.14 + t * 0.45).toFixed(2);
  return {
    boxShadow: `0 0 ${blur1}px rgba(250, 204, 21, ${alpha1}), inset 0 0 ${blur2}px rgba(253, 224, 71, ${alpha2})`,
    borderColor: `rgba(250, 204, 21, ${(0.45 + t * 0.55).toFixed(2)})`,
  };
}

export function RightDock({
  snapshot,
  optionsMenuOpen,
  onSetOptionsMenuOpen,
  hasOptionsAlert,
  optionsPanelContent,
  onToggleCollapse,
  onSetCollapsed,
  onSetControllerFocused,
  onSetConfirmDialogOpen,
  onEquip,
  onUnequip,
  onSalvage,
  onCraft,
}: RightDockProps) {
  const [activeTab, setActiveTab] = useState<DockTab>('backpack');
  const [armedCurrency, setArmedCurrency] = useState<CurrencyId | null>(null);
  const [salvageMode, setSalvageMode] = useState(false);
  const [confirmEnableSalvageMode, setConfirmEnableSalvageMode] = useState(false);
  const [dontAskSalvageAgain, setDontAskSalvageAgain] = useState(false);
  const dismissSalvageWarning = useGameStore((s) => s.dismissSalvageWarning);
  const [salvagePending, setSalvagePending] = useState<EquipmentItem | null>(null);
  const [hoveredTarget, setHoveredTarget] = useState<FocusTarget | null>(null);
  const [selectedTarget, setSelectedTarget] = useState<FocusTarget | null>(null);
  const [padFocus, setPadFocus] = useState<FocusTarget>({ section: 'backpack', index: 0 });
  const lastTapRef = useRef<{ section: 'backpack' | 'gear'; id: string; time: number } | null>(null);

  // Sync destructive confirmation modal state to pause simulation cleanly
  useEffect(() => {
    onSetConfirmDialogOpen(Boolean(salvagePending || confirmEnableSalvageMode));
    return () => onSetConfirmDialogOpen(false);
  }, [salvagePending, confirmEnableSalvageMode, onSetConfirmDialogOpen]);

  // Auto-exit Salvage Mode when leaving Bag tab, collapsing dock, or arming a crafting stone
  useEffect(() => {
    if (activeTab !== 'backpack' || snapshot.dockCollapsed || armedCurrency) {
      setSalvageMode(false);
    }
    if (snapshot.dockCollapsed) {
      setSelectedTarget(null);
    }
  }, [activeTab, snapshot.dockCollapsed, armedCurrency]);

  // Clear armed currency if count hits 0
  useEffect(() => {
    if (armedCurrency && (snapshot.currencies[armedCurrency] ?? 0) <= 0) {
      setArmedCurrency(null);
    }
  }, [armedCurrency, snapshot.currencies]);

  // When controller focuses the dock, snap focus into the currently visible tab
  useEffect(() => {
    if (snapshot.dockControllerFocused) {
      setPadFocus((prev) =>
        prev.section === 'currency' ? prev : { section: activeTab, index: 0 },
      );
    }
  }, [snapshot.dockControllerFocused, activeTab]);

  // Keep latest state in a ref for the 60Hz controller nav handler
  const stateRef = useRef({
    snapshot,
    activeTab,
    padFocus,
    armedCurrency,
    salvageMode,
    confirmEnableSalvageMode,
    salvagePending,
    onSetControllerFocused,
    onEquip,
    onUnequip,
    onSalvage,
    onCraft,
  });
  stateRef.current = {
    snapshot,
    activeTab,
    padFocus,
    armedCurrency,
    salvageMode,
    confirmEnableSalvageMode,
    salvagePending,
    onSetControllerFocused,
    onEquip,
    onUnequip,
    onSalvage,
    onCraft,
  };

  useEffect(() => {
    if (optionsMenuOpen) {
      setActiveTab('options');
      if (snapshot.dockCollapsed) onSetCollapsed(false);
    }
  }, [optionsMenuOpen, snapshot.dockCollapsed, onSetCollapsed]);

  useEffect(() => {
    const handleNav = (ev: MenuNavEvents) => {
      const {
        snapshot: snap,
        activeTab: tab,
        padFocus: cur,
        armedCurrency: armed,
        salvageMode: isSalvageMode,
        confirmEnableSalvageMode: confirmEnableSalvage,
        salvagePending: pending,
        onSetControllerFocused: setFocused,
        onEquip: equip,
        onUnequip: unequip,
        onSalvage: salvage,
        onCraft: craft,
      } = stateRef.current;

      // When Salvage Mode opt-in confirmation dialog is open: B cancels, Y confirms
      if (confirmEnableSalvage) {
        if (ev.cancel || ev.toggleInventory) {
          setConfirmEnableSalvageMode(false);
        } else if (ev.actionY) {
          setSalvageMode(true);
          setArmedCurrency(null);
          setConfirmEnableSalvageMode(false);
        }
        return;
      }

      // When Salvage confirmation dialog is open: B cancels, Y confirms (never double-tap X/A)
      if (pending) {
        if (ev.cancel || ev.toggleInventory) {
          setSalvagePending(null);
        } else if (ev.actionY) {
          salvage(pending.id);
          setSalvagePending(null);
        }
        return;
      }

      if (!snap.dockControllerFocused) return;

      if (ev.toggleInventory) {
        setArmedCurrency(null);
        setSalvageMode(false);
        setFocused(false);
        return;
      }

      if (ev.cancel) {
        if (armed) {
          setArmedCurrency(null);
        } else if (isSalvageMode) {
          setSalvageMode(false);
        } else {
          setFocused(false);
        }
        return;
      }

      // LB / RB: Cycle between Bag, Gear, Character, and Settings tabs
      if (ev.lb || ev.rb) {
        const order: DockTab[] = ['backpack', 'gear', 'stats', 'options'];
        const curIdx = order.indexOf(tab);
        const nextTab = order[(curIdx + (ev.rb ? 1 : order.length - 1)) % order.length];
        setActiveTab(nextTab);
        setPadFocus({ section: nextTab, index: 0 });
        onSetOptionsMenuOpen?.(nextTab === 'options');
        return;
      }

      // Y: Quick jump between Currency Pouch and active tab
      if (ev.actionY) {
        if (tab === 'stats' || tab === 'options') return;
        setPadFocus(
          cur.section === 'currency'
            ? { section: tab, index: 0 }
            : { section: 'currency', index: 0 },
        );
        return;
      }

      // Directional D-Pad / Left Stick navigation
      if (ev.left || ev.right || ev.up || ev.down) {
        setPadFocus((prev) => moveDockFocus(prev, tab, ev));
        return;
      }

      // A / Enter: Confirm (Equip / Unequip / Arm Stone / Apply Stone)
      if (ev.confirm) {
        if (cur.section === 'currency') {
          const stone = CURRENCY_LIST[cur.index];
          if (!stone || (snap.currencies[stone.id] ?? 0) <= 0) return;
          if (armed === stone.id) {
            setArmedCurrency(null);
          } else {
            setArmedCurrency(stone.id);
            setPadFocus({ section: tab, index: 0 });
          }
          return;
        }

        if (cur.section === 'gear') {
          const slot = EQUIP_NAV_ORDER[cur.index];
          const item = snap.equipped[slot];
          if (!item) return;
          if (armed) craft(armed, item.id);
          else unequip(slot);
          return;
        }

        if (cur.section === 'backpack') {
          const item = snap.backpack[cur.index];
          if (!item) return;
          if (armed) {
            craft(armed, item.id);
          } else if (isSalvageMode) {
            if (item.rarity === 'unique' || item.enhancementLevel > 0) {
              setSalvagePending(item);
            } else {
              salvage(item.id);
            }
          } else {
            equip(item.id);
          }
          return;
        }
      }

      // X / Delete: Request Salvage confirmation for focused Backpack item
      if (ev.actionX) {
        if (cur.section === 'backpack') {
          const item = snap.backpack[cur.index];
          if (item) setSalvagePending(item);
        }
      }
    };

    registerInventoryNavHandler(handleNav);
    return () => registerInventoryNavHandler(null);
  }, []);

  const isGamepad = snapshot.inputMode === 'gamepad';
  const isPadFocused = snapshot.dockControllerFocused;

  // On controller focus, tooltip follows padFocus; otherwise live hover or tapped selection
  const activeTooltipTarget: FocusTarget | null = isPadFocused
    ? padFocus
    : hoveredTarget ?? selectedTarget;

  const focusedItemInfo: { item: EquipmentItem; isEquipped: boolean } | null = (() => {
    if (!activeTooltipTarget || snapshot.dockCollapsed) return null;
    if (activeTooltipTarget.section === 'gear') {
      const slot = EQUIP_NAV_ORDER[activeTooltipTarget.index];
      const item = snapshot.equipped[slot];
      return item ? { item, isEquipped: true } : null;
    }
    if (activeTooltipTarget.section === 'backpack') {
      const item = snapshot.backpack[activeTooltipTarget.index];
      return item ? { item, isEquipped: false } : null;
    }
    return null;
  })();

  const focusedCurrency =
    !snapshot.dockCollapsed && activeTooltipTarget?.section === 'currency'
      ? CURRENCY_LIST[activeTooltipTarget.index] ?? null
      : null;

  const equippedCompare =
    focusedItemInfo && !focusedItemInfo.isEquipped
      ? snapshot.equipped[focusedItemInfo.item.slot]
      : null;

  const releasePadFocusOnMouse = () => {
    if (isPadFocused) {
      onSetControllerFocused(false);
    }
  };

  const handleEquipSlotClick = (slot: EquipSlot, navIndex: number) => {
    releasePadFocusOnMouse();
    const item = snapshot.equipped[slot];
    if (!item) {
      setSelectedTarget(null);
      return;
    }
    if (armedCurrency) {
      onCraft(armedCurrency, item.id);
      return;
    }
    const now = performance.now();
    const last = lastTapRef.current;
    if (last && last.section === 'gear' && last.id === item.id && now - last.time <= 420) {
      lastTapRef.current = null;
      setSelectedTarget(null);
      onUnequip(slot);
    } else {
      lastTapRef.current = { section: 'gear', id: item.id, time: now };
      setSelectedTarget({ section: 'gear', index: navIndex });
    }
  };

  const handleBackpackClick = (item: EquipmentItem, idx: number) => {
    releasePadFocusOnMouse();
    if (armedCurrency) {
      onCraft(armedCurrency, item.id);
      return;
    }
    if (salvageMode) {
      // Unique or enhanced (+1..+9) items always stay protected with confirmation
      if (item.rarity === 'unique' || item.enhancementLevel > 0) {
        setSalvagePending(item);
      } else {
        onSalvage(item.id);
      }
      return;
    }
    const now = performance.now();
    const last = lastTapRef.current;
    if (last && last.section === 'backpack' && last.id === item.id && now - last.time <= 420) {
      lastTapRef.current = null;
      setSelectedTarget(null);
      onEquip(item.id);
    } else {
      lastTapRef.current = { section: 'backpack', id: item.id, time: now };
      setSelectedTarget({ section: 'backpack', index: idx });
    }
  };

  const renderPaperDollSlot = (slot: EquipSlot, extraClass = '') => {
    const item = snapshot.equipped[slot];
    const navIndex = EQUIP_NAV_ORDER.indexOf(slot);
    const isFocused = isPadFocused && padFocus.section === 'gear' && padFocus.index === navIndex;
    const isSelected =
      !isPadFocused && selectedTarget?.section === 'gear' && selectedTarget.index === navIndex;

    return (
      <button
        key={slot}
        type="button"
        className={`equip-slot ${extraClass} ${item ? `has-item rarity-${item.rarity}` : ''} ${
          armedCurrency && item ? 'craft-target' : ''
        } ${isFocused ? 'pad-focused' : ''} ${isSelected ? 'tap-selected' : ''}`}
        style={item ? enhancementGlowStyle(item.enhancementLevel) : undefined}
        onMouseEnter={() => setHoveredTarget({ section: 'gear', index: navIndex })}
        onMouseLeave={() => setHoveredTarget(null)}
        onClick={() => handleEquipSlotClick(slot, navIndex)}
        onContextMenu={(e) => {
          e.preventDefault();
          releasePadFocusOnMouse();
          if (armedCurrency) {
            setArmedCurrency(null);
          } else if (item) {
            onUnequip(slot);
          }
        }}
      >
        {item ? (
          <>
            <ItemIcon
              item={item}
              size={slot === 'leftHand' || slot === 'rightHand' ? 'md' : 'sm'}
            />
            {item.enhancementLevel > 0 && (
              <span className="enhance-badge">+{item.enhancementLevel}</span>
            )}
          </>
        ) : (
          <span className="slot-placeholder">{SLOT_LABELS[slot]}</span>
        )}
      </button>
    );
  };

  const stopCanvasPropagation = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  return (
    <>
      <div
        className={`right-dock-anchor ${snapshot.dockCollapsed ? 'is-collapsed' : ''}`}
        onMouseDown={stopCanvasPropagation}
        onWheel={stopCanvasPropagation}
        onContextMenu={(e) => e.preventDefault()}
      >
        {/* Left-Anchored PoE-Style Floating Item (with Side-by-Side Equipped Comparison) or Currency Tooltip */}
        {!snapshot.dockCollapsed && (focusedItemInfo || focusedCurrency) && (
          <div className="right-dock-tooltip-slot">
            {focusedItemInfo ? (
              <div className="tooltip-compare-pair">
                {equippedCompare && (
                  <ItemTooltip
                    item={equippedCompare}
                    isEquipped
                    compareWith={focusedItemInfo.item}
                    compareRole="equipped"
                    armedCurrency={null}
                    isGamepad={isGamepad}
                  />
                )}
                <ItemTooltip
                  item={focusedItemInfo.item}
                  isEquipped={focusedItemInfo.isEquipped}
                  compareWith={equippedCompare}
                  compareRole={focusedItemInfo.isEquipped ? 'single' : 'candidate'}
                  armedCurrency={armedCurrency}
                  salvageMode={salvageMode && !focusedItemInfo.isEquipped}
                  isGamepad={isGamepad}
                  playerClassId={snapshot.selectedClassId}
                />
              </div>
            ) : focusedCurrency ? (
              <div className="poe-tooltip rarity-rare">
                <div className="tt-banner">
                  <div className="tt-name" style={{ color: focusedCurrency.color }}>
                    {focusedCurrency.glyph} {focusedCurrency.name}
                  </div>
                  <div className="tt-basetype">
                    Crafting Currency · Stack {snapshot.currencies[focusedCurrency.id] ?? 0} /{' '}
                    {CURRENCY_MAX_STACK}
                  </div>
                </div>
                <div className="tt-body">
                  <div className="tt-mods" style={{ color: '#e8dcc8' }}>
                    {focusedCurrency.description}
                  </div>
                  <div className="tt-divider" />
                  <div className="tt-hint">
                    {isGamepad ? 'Press A' : 'Click'} to arm, then select an item in Backpack or
                    Worn Gear
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        )}

        {/* Bottom-Right OSRS-Style Tabbed Dock */}
        <aside
          className={`right-dock ornate-panel ${isPadFocused ? 'pad-active' : ''}`}
          aria-label="Backpack and Worn Gear"
          onMouseLeave={() => setHoveredTarget(null)}
        >
          {/* Tab Strip & Collapse Header */}
          <div className="dock-tab-bar" role="tablist" aria-label="Character Panels">
            <button
              type="button"
              role="tab"
              aria-selected={!snapshot.dockCollapsed && activeTab === 'backpack'}
              aria-label={`Bag (${snapshot.backpack.length}/${BACKPACK_SLOTS})`}
              title={`Bag (${snapshot.backpack.length}/${BACKPACK_SLOTS})`}
              className={`dock-tab-btn ${
                !snapshot.dockCollapsed && activeTab === 'backpack' ? 'active' : ''
              }`}
              onClick={() => {
                releasePadFocusOnMouse();
                setActiveTab('backpack');
                if (optionsMenuOpen) onSetOptionsMenuOpen?.(false);
                if (snapshot.dockCollapsed) onSetCollapsed(false);
              }}
            >
              <span className="dock-tab-icon" aria-hidden="true">
                🎒
              </span>
              {!snapshot.dockCollapsed && activeTab === 'backpack' && <span>Bag</span>}
              <span className="dock-tab-count">
                {snapshot.backpack.length}/{BACKPACK_SLOTS}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={!snapshot.dockCollapsed && activeTab === 'gear'}
              aria-label="Gear"
              title="Worn Gear"
              className={`dock-tab-btn ${
                !snapshot.dockCollapsed && activeTab === 'gear' ? 'active' : ''
              }`}
              onClick={() => {
                releasePadFocusOnMouse();
                setActiveTab('gear');
                if (optionsMenuOpen) onSetOptionsMenuOpen?.(false);
                if (snapshot.dockCollapsed) onSetCollapsed(false);
              }}
            >
              <span className="dock-tab-icon" aria-hidden="true">
                🛡
              </span>
              {!snapshot.dockCollapsed && activeTab === 'gear' && <span>Gear</span>}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={!snapshot.dockCollapsed && activeTab === 'stats'}
              aria-label="Character"
              title="Character Stats"
              className={`dock-tab-btn ${
                !snapshot.dockCollapsed && activeTab === 'stats' ? 'active' : ''
              }`}
              onClick={() => {
                releasePadFocusOnMouse();
                setActiveTab('stats');
                if (optionsMenuOpen) onSetOptionsMenuOpen?.(false);
                if (snapshot.dockCollapsed) onSetCollapsed(false);
              }}
            >
              <span className="dock-tab-icon" aria-hidden="true">
                👤
              </span>
              {!snapshot.dockCollapsed && activeTab === 'stats' && <span>Char</span>}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={!snapshot.dockCollapsed && activeTab === 'options'}
              aria-label="Options"
              title={
                isGamepad
                  ? 'Options (LT) — Mastery, Quests, Settings & Controls'
                  : 'Options — Mastery, Quests, Settings & Controls'
              }
              className={`dock-tab-btn dock-options-tab-btn ${
                !snapshot.dockCollapsed && activeTab === 'options' ? 'active' : ''
              } ${hasOptionsAlert ? 'has-alert' : ''}`}
              onClick={() => {
                releasePadFocusOnMouse();
                setActiveTab('options');
                if (snapshot.dockCollapsed) onSetCollapsed(false);
              }}
            >
              <span className="dock-tab-icon" aria-hidden="true">
                ⚙
              </span>
              {!snapshot.dockCollapsed && activeTab === 'options' && <span>Options</span>}
            </button>

            <button
              type="button"
              className="dock-collapse-btn"
              onClick={() => {
                releasePadFocusOnMouse();
                onToggleCollapse();
              }}
              title={snapshot.dockCollapsed ? 'Expand Dock (I)' : 'Collapse Dock (I)'}
              aria-label={snapshot.dockCollapsed ? 'Expand Dock' : 'Collapse Dock'}
            >
              {snapshot.dockCollapsed ? '▲' : '▼'}
            </button>
          </div>

          {!snapshot.dockCollapsed && (
            <div className="dock-body">
              {isPadFocused && (
                <div className="dock-pad-banner">
                  <span>PAUSED · CONTROLLER DOCK</span>
                  <span>
                    <kbd>LB/RB</kbd> Tab · <kbd>B</kbd> Resume
                  </span>
                </div>
              )}

              {/* Tab Panel: Backpack (4x6 OSRS Grid + Quick Salvage Mode Toggle) */}
              {activeTab === 'backpack' && (
                <div className="dock-tab-panel" role="tabpanel" aria-label="Backpack">
                  <div className="dock-bag-toolbar">
                    <span className="dock-bag-status">
                      {salvageMode ? 'Click items to salvage' : `${snapshot.backpack.length} / ${BACKPACK_SLOTS} slots`}
                    </span>
                    <button
                      type="button"
                      className={`dock-salvage-mode-btn ${salvageMode ? 'active' : ''}`}
                      onClick={() => {
                        releasePadFocusOnMouse();
                        if (salvageMode) {
                          setSalvageMode(false);
                        } else if (snapshot.salvageWarningDismissed) {
                          setArmedCurrency(null);
                          setSalvageMode(true);
                        } else {
                          setDontAskSalvageAgain(false);
                          setConfirmEnableSalvageMode(true);
                        }
                      }}
                    >
                      {salvageMode ? '✕ Exit Salvage' : '⚒ Salvage Mode'}
                    </button>
                  </div>

                  <div className="dock-backpack-grid">
                    {Array.from({ length: BACKPACK_SLOTS }, (_, idx) => {
                      const item = snapshot.backpack[idx];
                      const isFocused =
                        isPadFocused && padFocus.section === 'backpack' && padFocus.index === idx;
                      const isSelected =
                        !isPadFocused &&
                        selectedTarget?.section === 'backpack' &&
                        selectedTarget.index === idx;
                      const isEquippable = item
                        ? canClassEquipItem(snapshot.selectedClassId, item)
                        : false;
                      const slotVerdict =
                        item && isEquippable
                          ? getItemComparisonVerdict(item, snapshot.equipped[item.slot])
                          : null;
                      return (
                        <button
                          key={idx}
                          type="button"
                          className={`bp-cell ${item ? `has-item rarity-${item.rarity}` : ''} ${
                            item && !isEquippable ? 'wrong-class' : ''
                          } ${armedCurrency && item ? 'craft-target' : ''} ${
                            salvageMode && item ? 'salvage-target' : ''
                          } ${isFocused ? 'pad-focused' : ''} ${isSelected ? 'tap-selected' : ''}`}
                          style={item ? enhancementGlowStyle(item.enhancementLevel) : undefined}
                          onMouseEnter={() => setHoveredTarget({ section: 'backpack', index: idx })}
                          onMouseLeave={() => setHoveredTarget(null)}
                          onClick={() => (item ? handleBackpackClick(item, idx) : setSelectedTarget(null))}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            releasePadFocusOnMouse();
                            if (armedCurrency) {
                              setArmedCurrency(null);
                            } else if (salvageMode) {
                              setSalvageMode(false);
                            } else if (item) {
                              setSalvagePending(item);
                            }
                          }}
                        >
                          {item && (
                            <>
                              <ItemIcon item={item} size="sm" />
                              {slotVerdict && (
                                <span
                                  className={`bag-verdict-badge tone-${slotVerdict}`}
                                  aria-hidden="true"
                                >
                                  {slotVerdict === 'up' ? '▲' : slotVerdict === 'down' ? '▼' : '◆'}
                                </span>
                              )}
                              {item.enhancementLevel > 0 && (
                                <span className="enhance-badge">+{item.enhancementLevel}</span>
                              )}
                            </>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Tab Panel: Worn Gear (Paper-Doll + Stats) */}
              {activeTab === 'gear' && (
                <div className="dock-tab-panel" role="tabpanel" aria-label="Worn Gear">
                  <div className="dock-paper-doll-grid">
                    {renderPaperDollSlot('leftHand', 'slot-left-hand')}
                    {renderPaperDollSlot('helmet', 'slot-helmet')}
                    {renderPaperDollSlot('rightHand', 'slot-right-hand')}
                    {renderPaperDollSlot('amulet', 'slot-amulet')}
                    {renderPaperDollSlot('body', 'slot-body')}
                    {renderPaperDollSlot('ring', 'slot-ring')}
                    {renderPaperDollSlot('gloves', 'slot-gloves')}
                    {renderPaperDollSlot('pants', 'slot-pants')}
                    {renderPaperDollSlot('boots', 'slot-boots')}
                  </div>

                  <div className="inv-stats-strip dock-stats-strip">
                    <span>
                      HP <strong>{snapshot.playerMaxHp}</strong>
                    </span>
                    <span>
                      ARM <strong>{snapshot.playerArmor}</strong>
                    </span>
                    <span>
                      PWR <strong>{snapshot.playerPower}</strong>
                    </span>
                    <span>
                      SPD <strong>{snapshot.playerMoveSpeed.toFixed(1)}</strong>
                    </span>
                    {snapshot.activeModifiers.lifeOnHit > 0 && (
                      <span className="mod-chip">+{snapshot.activeModifiers.lifeOnHit} LGOH</span>
                    )}
                    {snapshot.activeModifiers.extraProjectiles > 0 && (
                      <span className="mod-chip">
                        +{snapshot.activeModifiers.extraProjectiles} Proj
                      </span>
                    )}
                    {snapshot.activeModifiers.extraChain > 0 && (
                      <span className="mod-chip">Chain +{snapshot.activeModifiers.extraChain}</span>
                    )}
                    {snapshot.activeModifiers.explodeOnDeath && (
                      <span className="mod-chip">5% Explode</span>
                    )}
                  </div>
                </div>
              )}

              {/* Tab 3: Full Character Stats Breakdown */}
              {activeTab === 'stats' && (
                <div className="dock-char-panel" role="tabpanel" aria-label="Character Stats">
                  <div className="char-stat-header">
                    <strong>{snapshot.playerName}</strong>
                    <span>Lv.{snapshot.playerLevel}</span>
                  </div>

                  <div className="char-stat-group">
                    <div className="char-stat-title">OFFENSE</div>
                    <div className="char-stat-grid">
                      <div className="char-stat-row">
                        <span>Power</span>
                        <strong>{snapshot.playerPower}</strong>
                      </div>
                      <div className="char-stat-row">
                        <span>Damage Mult</span>
                        <strong>{Math.round(snapshot.activeModifiers.damageMultiplier * 100)}%</strong>
                      </div>
                      <div className="char-stat-row">
                        <span>Crit Chance</span>
                        <strong>{Math.round(snapshot.critChance * 100)}%</strong>
                      </div>
                      <div className="char-stat-row">
                        <span>Crit Damage</span>
                        <strong>{Math.round(snapshot.critMultiplier * 100)}%</strong>
                      </div>
                      <div className="char-stat-row">
                        <span>Projectiles</span>
                        <strong>{1 + snapshot.activeModifiers.extraProjectiles}</strong>
                      </div>
                      <div className="char-stat-row">
                        <span>Chain / Pierce</span>
                        <strong>
                          +{snapshot.activeModifiers.extraChain} / +{snapshot.activeModifiers.extraPierce}
                        </strong>
                      </div>
                      <div className="char-stat-row">
                        <span>Cooldown</span>
                        <strong>{Math.round(snapshot.activeModifiers.cooldownMultiplier * 100)}%</strong>
                      </div>
                      <div className="char-stat-row">
                        <span>AoE Size</span>
                        <strong>{Math.round(snapshot.activeModifiers.aoeMultiplier * 100)}%</strong>
                      </div>
                    </div>
                  </div>

                  <div className="char-stat-group">
                    <div className="char-stat-title">DEFENSE &amp; SUSTAIN</div>
                    <div className="char-stat-grid">
                      <div className="char-stat-row">
                        <span>Health</span>
                        <strong>
                          {Math.round(snapshot.playerHp)} / {snapshot.playerMaxHp}
                        </strong>
                      </div>
                      <div className="char-stat-row">
                        <span>Armor</span>
                        <strong>{snapshot.playerArmor}</strong>
                      </div>
                      <div className="char-stat-row">
                        <span>Life on Hit</span>
                        <strong>+{snapshot.activeModifiers.lifeOnHit}</strong>
                      </div>
                      <div className="char-stat-row">
                        <span>Life on Kill</span>
                        <strong>+{snapshot.activeModifiers.lifeOnKill}</strong>
                      </div>
                    </div>
                  </div>

                  <div className="char-stat-group">
                    <div className="char-stat-title">UTILITY &amp; MOBILITY</div>
                    <div className="char-stat-grid">
                      <div className="char-stat-row">
                        <span>Move Speed</span>
                        <strong>{snapshot.playerMoveSpeed.toFixed(1)}</strong>
                      </div>
                      <div className="char-stat-row">
                        <span>Dash CD</span>
                        <strong>{Math.round(snapshot.activeModifiers.dashCooldownMultiplier * 100)}%</strong>
                      </div>
                      <div className="char-stat-row">
                        <span>Loot Rarity</span>
                        <strong>+{snapshot.activeModifiers.lootRarityBonus}%</strong>
                      </div>
                      <div className="char-stat-row">
                        <span>Gathering</span>
                        <strong>Lv.{snapshot.gatheringLevel}</strong>
                      </div>
                    </div>
                  </div>

                  <div className="char-effects-row">
                    {snapshot.activeModifiers.forkProjectiles && (
                      <span className="mod-chip">Fork</span>
                    )}
                    {snapshot.activeModifiers.dashFireTrail && (
                      <span className="mod-chip">Fire Trail</span>
                    )}
                    {snapshot.activeModifiers.explodeOnDeath && (
                      <span className="mod-chip">5% Explode</span>
                    )}
                    {snapshot.activeModifiers.triggerNovaOnHit && (
                      <span className="mod-chip">Nova on Hit</span>
                    )}
                    {snapshot.activeModifiers.hitsApplyBurn && (
                      <span className="mod-chip">Hits Burn</span>
                    )}
                    {snapshot.activeModifiers.hitsApplyChill && (
                      <span className="mod-chip">Hits Chill</span>
                    )}
                  </div>
                </div>
              )}

              {/* Tab 4: Settings & Game Menu */}
              {activeTab === 'options' && (
                <div className="dock-options-panel" role="tabpanel" aria-label="Settings and Menu">
                  {optionsPanelContent}
                </div>
              )}

              {/* Dedicated Icon-Centric Currency Pouch & Item Action Hints (Bag / Gear tabs only) */}
              {(activeTab === 'backpack' || activeTab === 'gear') && (
                <>
                  <div className="dock-currency-section">
                <div className="dock-currency-header-slot">
                  <div
                    className={`inv-section-title ${
                      isPadFocused && padFocus.section === 'currency' ? 'active-sec' : ''
                    }`}
                  >
                    <span>CURRENCIES</span>
                    <span>{isPadFocused ? 'Y · Jump' : 'HOVER FOR INFO'}</span>
                  </div>
                  {armedCurrency && (
                    <div className="craft-armed-banner inline-currency-banner">
                      <span>
                        Using{' '}
                        <strong style={{ color: CURRENCY_BY_ID[armedCurrency].color }}>
                          {CURRENCY_BY_ID[armedCurrency].name}
                        </strong>
                      </span>
                      <button type="button" onClick={() => setArmedCurrency(null)}>
                        {isGamepad ? 'B · Cancel' : 'Cancel'}
                      </button>
                    </div>
                  )}
                </div>

                <div className="dock-currency-grid">
                  {CURRENCY_LIST.map((cur, idx) => {
                    const count = snapshot.currencies[cur.id] ?? 0;
                    const isArmed = armedCurrency === cur.id;
                    const isFocused =
                      isPadFocused && padFocus.section === 'currency' && padFocus.index === idx;
                    return (
                      <button
                        key={cur.id}
                        type="button"
                        className={`dock-currency-slot ${isArmed ? 'armed' : ''} ${
                          count === 0 ? 'empty' : ''
                        } ${isFocused ? 'pad-focused' : ''}`}
                        style={{ '--cur-color': cur.color } as React.CSSProperties}
                        aria-label={`${cur.name}: ${count}`}
                        onMouseEnter={() => setHoveredTarget({ section: 'currency', index: idx })}
                        onMouseLeave={() => setHoveredTarget(null)}
                        onClick={() => {
                          releasePadFocusOnMouse();
                          if (count > 0) setArmedCurrency(isArmed ? null : cur.id);
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          releasePadFocusOnMouse();
                          if (count > 0) setArmedCurrency(isArmed ? null : cur.id);
                        }}
                      >
                        <span className="dock-cur-glyph" aria-hidden="true">
                          {cur.glyph}
                        </span>
                        <span className="dock-cur-count">{count}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="inv-footer-hint dock-footer-hint">
                {isGamepad ? (
                  isPadFocused ? (
                    <>
                      <kbd>A</kbd> Equip/Craft · <kbd>X</kbd> Salvage · <kbd>Y</kbd> Currencies
                    </>
                  ) : (
                    <>
                      Press <kbd>Menu</kbd> to pause &amp; manage gear
                    </>
                  )
                ) : (
                  <>
                    <kbd>Tap</kbd> Inspect · <kbd>2× Tap</kbd> Equip/Unequip · <kbd>RMB</kbd> Salvage
                  </>
                )}
                  </div>
                </>
              )}
            </div>
          )}
        </aside>
      </div>

      {confirmEnableSalvageMode && (
        <ConfirmDialog
          title="Enable Salvage Mode?"
          message="While Salvage Mode is active, clicking any unenhanced Common, Magic, or Rare item in your Bag will immediately destroy it for crafting currency. Unique and enhanced (+1 to +9) items will still ask for confirmation."
          confirmLabel={isGamepad ? 'Enable (Y)' : 'Enable Salvage Mode'}
          cancelLabel={isGamepad ? 'Cancel (B)' : 'Cancel (Esc)'}
          danger
          checkboxLabel="Don't ask again for this character"
          checkboxChecked={dontAskSalvageAgain}
          onCheckboxChange={setDontAskSalvageAgain}
          onConfirm={() => {
            if (dontAskSalvageAgain) {
              dismissSalvageWarning();
            }
            setArmedCurrency(null);
            setSalvageMode(true);
            setConfirmEnableSalvageMode(false);
          }}
          onCancel={() => setConfirmEnableSalvageMode(false)}
        />
      )}

      {salvagePending && (
        <ConfirmDialog
          title={`Salvage ${salvagePending.name}?`}
          message={`This will permanently destroy ${salvagePending.name} and grant +${
            getSalvageYield(salvagePending).amount
          } ${CURRENCY_BY_ID[getSalvageYield(salvagePending).currencyId].name}.`}
          confirmLabel={isGamepad ? 'Salvage (Y)' : 'Salvage Item'}
          cancelLabel={isGamepad ? 'Cancel (B)' : 'Cancel (Esc)'}
          danger
          onConfirm={() => {
            onSalvage(salvagePending.id);
            setSalvagePending(null);
          }}
          onCancel={() => setSalvagePending(null)}
        />
      )}
    </>
  );
}

function moveDockFocus(prev: FocusTarget, activeTab: DockTab, ev: MenuNavEvents): FocusTarget {
  const curCount = CURRENCY_LIST.length;

  if (prev.section === 'gear') {
    const col = prev.index % 3;
    const row = Math.floor(prev.index / 3);
    if (ev.left) return { section: 'gear', index: row * 3 + ((col + 2) % 3) };
    if (ev.right) return { section: 'gear', index: row * 3 + ((col + 1) % 3) };
    if (ev.up) {
      if (row > 0) return { section: 'gear', index: (row - 1) * 3 + col };
      return { section: 'currency', index: Math.min(curCount - 1, col) };
    }
    if (ev.down) {
      if (row < 2) return { section: 'gear', index: (row + 1) * 3 + col };
      return { section: 'currency', index: Math.min(curCount - 1, col) };
    }
  }

  if (prev.section === 'backpack') {
    const col = prev.index % BACKPACK_COLS;
    const row = Math.floor(prev.index / BACKPACK_COLS);
    const totalRows = BACKPACK_SLOTS / BACKPACK_COLS;
    if (ev.left) {
      return {
        section: 'backpack',
        index: row * BACKPACK_COLS + ((col + BACKPACK_COLS - 1) % BACKPACK_COLS),
      };
    }
    if (ev.right) {
      return {
        section: 'backpack',
        index: row * BACKPACK_COLS + ((col + 1) % BACKPACK_COLS),
      };
    }
    if (ev.up) {
      if (row > 0) return { section: 'backpack', index: (row - 1) * BACKPACK_COLS + col };
      return { section: 'currency', index: Math.min(curCount - 1, col) };
    }
    if (ev.down) {
      if (row < totalRows - 1) {
        return { section: 'backpack', index: (row + 1) * BACKPACK_COLS + col };
      }
      return { section: 'currency', index: Math.min(curCount - 1, col) };
    }
  }

  if (prev.section === 'currency') {
    const curCols = Math.min(4, curCount);
    const col = prev.index % curCols;
    const row = Math.floor(prev.index / curCols);
    const totalRows = Math.ceil(curCount / curCols);

    if (ev.left) {
      return { section: 'currency', index: (prev.index + curCount - 1) % curCount };
    }
    if (ev.right) {
      return { section: 'currency', index: (prev.index + 1) % curCount };
    }
    if (ev.up) {
      if (row > 0) {
        return { section: 'currency', index: (row - 1) * curCols + col };
      }
      if (activeTab === 'gear') {
        return { section: 'gear', index: 6 + Math.min(2, col) };
      }
      return {
        section: 'backpack',
        index: BACKPACK_SLOTS - BACKPACK_COLS + Math.min(BACKPACK_COLS - 1, col),
      };
    }
    if (ev.down) {
      const nextIdx = (row + 1) * curCols + col;
      if (row < totalRows - 1 && nextIdx < curCount) {
        return { section: 'currency', index: nextIdx };
      }
      if (activeTab === 'gear') {
        return { section: 'gear', index: Math.min(2, col) };
      }
      return { section: 'backpack', index: Math.min(BACKPACK_COLS - 1, col) };
    }
  }

  return prev;
}

const BOOLEAN_MOD_KINDS = new Set<ModifierKind>([
  'fork',
  'applyBurn',
  'applyChill',
  'explodeOnDeath',
  'dashFireTrail',
  'novaOnHit',
]);

const PERCENT_MOD_KINDS = new Set<ModifierKind>([
  'aoePercent',
  'damagePercent',
  'itemPowerPercent',
  'attackSpeedPercent',
  'moveSpeedPercent',
  'dashCooldownPercent',
  'lootRarityPercent',
]);

function aggregateModsByKind(mods: ItemModifier[]): Map<ModifierKind, number> {
  const map = new Map<ModifierKind, number>();
  for (const m of mods) {
    map.set(m.kind, (map.get(m.kind) ?? 0) + m.value);
  }
  return map;
}

/** Heuristic power score to surface an instant Upgrade / Downgrade / Sidegrade verdict */
function computeItemScore(item: EquipmentItem): number {
  const stats = getEnhancedBaseStats(item);
  const mods = getEnhancedModifiers(item);
  let score =
    (stats.power ?? 0) * 4.5 +
    (stats.maxHp ?? 0) * 0.7 +
    (stats.armor ?? 0) * 1.4 +
    (stats.moveSpeed ?? 0) * 35 +
    (stats.attackSpeed ?? 0) * 140;

  for (const m of mods) {
    switch (m.kind) {
      case 'flatPower':
        if (!item.isWeapon) score += m.value * 4.5;
        break;
      case 'weaponFlatPower':
      case 'itemPowerPercent':
        // Already folded into stats.power via getEnhancedBaseStats
        break;
      case 'damagePercent':
        score += m.value * 2.2;
        break;
      case 'attackSpeedPercent':
        score += m.value * 2.5;
        break;
      case 'extraProjectile':
        score += m.value * 26;
        break;
      case 'pierce':
      case 'chain':
        score += m.value * 16;
        break;
      case 'fork':
      case 'explodeOnDeath':
      case 'novaOnHit':
        score += 24;
        break;
      case 'applyBurn':
      case 'applyChill':
      case 'dashFireTrail':
        score += 18;
        break;
      case 'flatHp':
        score += m.value * 0.7;
        break;
      case 'flatArmor':
        score += m.value * 1.4;
        break;
      case 'lifeOnHit':
        score += m.value * 1.2;
        break;
      case 'lifeOnKill':
        score += m.value * 1.1;
        break;
      case 'aoePercent':
      case 'moveSpeedPercent':
      case 'dashCooldownPercent':
        score += m.value * 1.3;
        break;
      case 'lootRarityPercent':
        score += m.value * 0.6;
        break;
    }
  }
  return score;
}

function getItemComparisonVerdict(
  item: EquipmentItem,
  equipped: EquipmentItem | null | undefined,
): 'up' | 'down' | 'side' {
  if (!equipped) return 'up';
  const diff = computeItemScore(item) - computeItemScore(equipped);
  const base = Math.max(1, computeItemScore(equipped));
  const pct = diff / base;
  if (pct >= 0.04) return 'up';
  if (pct <= -0.04) return 'down';
  return 'side';
}

export interface ItemTooltipProps {
  item: EquipmentItem;
  isEquipped: boolean;
  compareWith: EquipmentItem | null;
  compareRole: 'single' | 'candidate' | 'equipped';
  armedCurrency: CurrencyId | null;
  salvageMode?: boolean;
  isGamepad: boolean;
  actionHintOverride?: string;
  playerClassId?: ClassId;
}

export function ItemTooltip({
  item,
  isEquipped,
  compareWith,
  compareRole,
  armedCurrency,
  salvageMode = false,
  isGamepad,
  actionHintOverride,
  playerClassId,
}: ItemTooltipProps) {
  const requiredClass = getRequiredClassForItem(item);
  const classMismatch = Boolean(playerClassId && requiredClass && requiredClass !== playerClassId);
  const stats = getEnhancedBaseStats(item);
  const enhancedMods = getEnhancedModifiers(item);
  const cmpStats = compareWith ? getEnhancedBaseStats(compareWith) : null;
  const cmpModTotals = compareWith ? aggregateModsByKind(getEnhancedModifiers(compareWith)) : null;

  const verdict: { label: string; tone: 'up' | 'down' | 'side' } | null = (() => {
    if (compareRole === 'candidate') {
      if (!compareWith) return { label: '▲ EMPTY SLOT', tone: 'up' };
      const tone = getItemComparisonVerdict(item, compareWith);
      return {
        label:
          tone === 'up' ? '▲ UPGRADE' : tone === 'down' ? '▼ DOWNGRADE' : '◆ SIDEGRADE',
        tone,
      };
    }
    return null;
  })();

  const renderStatLine = (label: string, val?: number, cmpVal?: number) => {
    const cur = val ?? 0;
    const other = cmpVal ?? 0;
    if (compareRole === 'candidate' && compareWith) {
      if (cur === 0 && other === 0) return null;
    } else if (cur === 0) {
      return null;
    }
    const diff = compareRole === 'candidate' && cmpStats ? Number((cur - other).toFixed(2)) : 0;
    return (
      <div className="tt-stat-line">
        <span>{label}:</span>
        <strong>
          {cur}
          {compareRole === 'candidate' && cmpStats && diff !== 0 && (
            <em className={`tt-delta-pill ${diff > 0 ? 'pos' : 'neg'}`}>
              {diff > 0 ? `▲ +${diff}` : `▼ ${diff}`}
            </em>
          )}
        </strong>
      </div>
    );
  };

  const renderModDelta = (mod: ItemModifier) => {
    if (!cmpModTotals) return null;
    const otherVal = cmpModTotals.get(mod.kind) ?? 0;

    if (compareRole === 'equipped') {
      if (otherVal === 0) {
        return <span className="tt-delta-pill neg">▼ LOST</span>;
      }
      return null;
    }

    if (compareRole === 'candidate') {
      if (BOOLEAN_MOD_KINDS.has(mod.kind)) {
        return otherVal === 0 ? (
          <span className="tt-delta-pill pos">▲ NEW</span>
        ) : (
          <span className="tt-delta-pill eq">=</span>
        );
      }
      const diff = Number((mod.value - otherVal).toFixed(2));
      const unit = PERCENT_MOD_KINDS.has(mod.kind) ? '%' : '';
      if (diff > 0) {
        return <span className="tt-delta-pill pos">{`▲ +${diff}${unit}`}</span>;
      }
      if (diff < 0) {
        return <span className="tt-delta-pill neg">{`▼ ${diff}${unit}`}</span>;
      }
      return <span className="tt-delta-pill eq">=</span>;
    }

    return null;
  };

  const spiritRate =
    armedCurrency === 'spiritStone' ? getSpiritStoneRate(item.enhancementLevel) : null;

  return (
    <div
      className={`poe-tooltip rarity-${item.rarity} ${
        compareRole === 'equipped' ? 'is-compare-equipped' : ''
      }`}
    >
      {compareRole === 'equipped' && (
        <div className="tt-compare-ribbon equipped">CURRENTLY EQUIPPED</div>
      )}
      {compareRole === 'candidate' && verdict && (
        <div className={`tt-compare-ribbon verdict-${verdict.tone}`}>{verdict.label}</div>
      )}

      <div className="tt-banner">
        <div className="tt-name">
          {item.name}
          {item.enhancementLevel > 0 && (
            <span className="tt-enhance"> +{item.enhancementLevel}</span>
          )}
        </div>
        <div className="tt-basetype">
          {item.baseType} · {SLOT_LABELS[item.slot]} · iLvl {item.itemLevel ?? 1}
          {isEquipped ? ' (Equipped)' : ''}
        </div>
      </div>

      <div className="tt-body">
        <div className="tt-stats">
          {renderStatLine('Skill Power', stats.power, cmpStats?.power)}
          {renderStatLine('Maximum Life', stats.maxHp, cmpStats?.maxHp)}
          {renderStatLine('Armor', stats.armor, cmpStats?.armor)}
          {renderStatLine('Move Speed', stats.moveSpeed, cmpStats?.moveSpeed)}
          {renderStatLine('Attack Speed', stats.attackSpeed, cmpStats?.attackSpeed)}
        </div>

        {enhancedMods.length > 0 && (
          <>
            <div className="tt-divider" />
            <div className="tt-mods">
              {enhancedMods.map((mod) => (
                <div key={mod.id} className="tt-mod-line">
                  <span>
                    {mod.tier !== undefined && (
                      <span className="tt-tier-tag">[T{mod.tier}] </span>
                    )}
                    {mod.label}
                  </span>
                  {item.isWeapon && mod.category === 'damage' && (
                    <span className="tt-dmg-tag">DMG</span>
                  )}
                  {renderModDelta(mod)}
                </div>
              ))}
            </div>
          </>
        )}

        {spiritRate !== null && (
          <>
            <div className="tt-divider" />
            <div className="tt-craft-preview">
              {item.enhancementLevel >= 9 ? (
                <span>Maximum Enhancement (+9) Reached</span>
              ) : (
                <span>
                  Spirit Stone (+{item.enhancementLevel} → +{item.enhancementLevel + 1}):{' '}
                  <strong>{spiritRate}%</strong> Success
                </span>
              )}
            </div>
          </>
        )}

        {requiredClass && (
          <div className={`tt-class-req ${classMismatch ? 'mismatch' : ''}`}>
            Class: {requiredClass.charAt(0).toUpperCase() + requiredClass.slice(1)} Only
          </div>
        )}

        {compareRole !== 'equipped' && (
          <>
            <div className="tt-divider" />
            <div className="tt-hint">
              {actionHintOverride ??
                (armedCurrency
                  ? `${isGamepad ? 'Press A' : 'Click'} to apply ${CURRENCY_BY_ID[armedCurrency].name}`
                  : salvageMode
                    ? `${isGamepad ? 'Press A' : 'Click'} to Salvage (+${getSalvageYield(item).amount} ${
                        CURRENCY_BY_ID[getSalvageYield(item).currencyId].shortName
                      })`
                    : isEquipped
                      ? `${isGamepad ? 'A' : 'Click'} to Unequip`
                      : classMismatch
                        ? `Cannot Equip · Right-Click to Salvage (+${getSalvageYield(item).amount} ${
                            CURRENCY_BY_ID[getSalvageYield(item).currencyId].shortName
                          })`
                        : isGamepad
                          ? `A to Equip · X to Salvage (+${getSalvageYield(item).amount} ${
                              CURRENCY_BY_ID[getSalvageYield(item).currencyId].shortName
                            })`
                          : `Click to Equip · Right-Click to Salvage (+${getSalvageYield(item).amount} ${
                              CURRENCY_BY_ID[getSalvageYield(item).currencyId].shortName
                            })`)}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
