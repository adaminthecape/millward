import { useEffect, useRef, useState } from 'react';
import type { MenuNavEvents } from '../sim/input/inputManager';
import { getSpiritStoneRate } from '../sim/items/crafting';
import {
  CURRENCY_BY_ID,
  CURRENCY_LIST,
  CURRENCY_MAX_STACK,
  SLOT_LABELS,
} from '../sim/items/itemData';
import { getEnhancedBaseStats, getEnhancedModifiers } from '../sim/items/itemStats';
import { getSalvageYield } from '../sim/items/lootGenerator';
import type {
  CurrencyId,
  EquipmentItem,
  EquipSlot,
  UiSnapshot,
} from '../sim/types';
import { ConfirmDialog } from './ConfirmDialog';
import { ItemIcon } from './ItemIcon';
import { registerInventoryNavHandler } from './store';

export type DockTab = 'backpack' | 'gear';

interface RightDockProps {
  snapshot: UiSnapshot;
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

type FocusSection = 'backpack' | 'gear' | 'currency';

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
  const [salvagePending, setSalvagePending] = useState<EquipmentItem | null>(null);
  const [hoveredTarget, setHoveredTarget] = useState<FocusTarget | null>(null);
  const [padFocus, setPadFocus] = useState<FocusTarget>({ section: 'backpack', index: 0 });

  // Sync destructive salvage confirmation modal state to pause simulation cleanly
  useEffect(() => {
    onSetConfirmDialogOpen(Boolean(salvagePending));
    return () => onSetConfirmDialogOpen(false);
  }, [salvagePending, onSetConfirmDialogOpen]);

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
    salvagePending,
    onSetControllerFocused,
    onEquip,
    onUnequip,
    onSalvage,
    onCraft,
  };

  useEffect(() => {
    const handleNav = (ev: MenuNavEvents) => {
      const {
        snapshot: snap,
        activeTab: tab,
        padFocus: cur,
        armedCurrency: armed,
        salvagePending: pending,
        onSetControllerFocused: setFocused,
        onEquip: equip,
        onUnequip: unequip,
        onSalvage: salvage,
        onCraft: craft,
      } = stateRef.current;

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
        setFocused(false);
        return;
      }

      if (ev.cancel) {
        if (armed) {
          setArmedCurrency(null);
        } else {
          setFocused(false);
        }
        return;
      }

      // LB / RB: Switch between Backpack and Worn Gear tabs
      if (ev.lb || ev.rb) {
        const nextTab: DockTab = tab === 'backpack' ? 'gear' : 'backpack';
        setActiveTab(nextTab);
        setPadFocus({ section: nextTab, index: 0 });
        return;
      }

      // Y: Quick jump between Currency Pouch and active tab
      if (ev.actionY) {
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
          if (armed) craft(armed, item.id);
          else equip(item.id);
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

  // On controller focus, tooltip follows padFocus; on KB/M, tooltip follows live hover only
  const activeTooltipTarget: FocusTarget | null = isPadFocused ? padFocus : hoveredTarget;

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

  const handleEquipSlotClick = (slot: EquipSlot) => {
    releasePadFocusOnMouse();
    const item = snapshot.equipped[slot];
    if (!item) return;
    if (armedCurrency) {
      onCraft(armedCurrency, item.id);
      return;
    }
    onUnequip(slot);
  };

  const handleBackpackClick = (item: EquipmentItem) => {
    releasePadFocusOnMouse();
    if (armedCurrency) {
      onCraft(armedCurrency, item.id);
      return;
    }
    onEquip(item.id);
  };

  const renderPaperDollSlot = (slot: EquipSlot, extraClass = '') => {
    const item = snapshot.equipped[slot];
    const navIndex = EQUIP_NAV_ORDER.indexOf(slot);
    const isFocused = isPadFocused && padFocus.section === 'gear' && padFocus.index === navIndex;

    return (
      <button
        key={slot}
        type="button"
        className={`equip-slot ${extraClass} ${item ? `has-item rarity-${item.rarity}` : ''} ${
          armedCurrency && item ? 'craft-target' : ''
        } ${isFocused ? 'pad-focused' : ''}`}
        style={item ? enhancementGlowStyle(item.enhancementLevel) : undefined}
        onMouseEnter={() => setHoveredTarget({ section: 'gear', index: navIndex })}
        onMouseLeave={() => setHoveredTarget(null)}
        onClick={() => handleEquipSlotClick(slot)}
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
        {/* Left-Anchored PoE-Style Floating Item or Currency Tooltip */}
        {!snapshot.dockCollapsed && (focusedItemInfo || focusedCurrency) && (
          <div className="right-dock-tooltip-slot">
            {focusedItemInfo ? (
              <ItemTooltip
                item={focusedItemInfo.item}
                isEquipped={focusedItemInfo.isEquipped}
                compareWith={equippedCompare}
                armedCurrency={armedCurrency}
                isGamepad={isGamepad}
              />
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
              className={`dock-tab-btn ${
                !snapshot.dockCollapsed && activeTab === 'backpack' ? 'active' : ''
              }`}
              onClick={() => {
                releasePadFocusOnMouse();
                setActiveTab('backpack');
                if (snapshot.dockCollapsed) onSetCollapsed(false);
              }}
            >
              <span className="dock-tab-icon" aria-hidden="true">
                🎒
              </span>
              <span>Bag</span>
              <span className="dock-tab-count">
                {snapshot.backpack.length}/{BACKPACK_SLOTS}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={!snapshot.dockCollapsed && activeTab === 'gear'}
              className={`dock-tab-btn ${
                !snapshot.dockCollapsed && activeTab === 'gear' ? 'active' : ''
              }`}
              onClick={() => {
                releasePadFocusOnMouse();
                setActiveTab('gear');
                if (snapshot.dockCollapsed) onSetCollapsed(false);
              }}
            >
              <span className="dock-tab-icon" aria-hidden="true">
                🛡
              </span>
              <span>Gear</span>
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

              {/* Active Currency Banner (persists across Bag & Gear tabs) */}
              {armedCurrency && (
                <div className="craft-armed-banner">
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

              {/* Tab Panel: Backpack (4x6 OSRS Grid) */}
              {activeTab === 'backpack' ? (
                <div className="dock-tab-panel" role="tabpanel" aria-label="Backpack">
                  <div className="dock-backpack-grid">
                    {Array.from({ length: BACKPACK_SLOTS }, (_, idx) => {
                      const item = snapshot.backpack[idx];
                      const isFocused =
                        isPadFocused && padFocus.section === 'backpack' && padFocus.index === idx;
                      return (
                        <button
                          key={idx}
                          type="button"
                          className={`bp-cell ${item ? `has-item rarity-${item.rarity}` : ''} ${
                            armedCurrency && item ? 'craft-target' : ''
                          } ${isFocused ? 'pad-focused' : ''}`}
                          style={item ? enhancementGlowStyle(item.enhancementLevel) : undefined}
                          onMouseEnter={() => setHoveredTarget({ section: 'backpack', index: idx })}
                          onMouseLeave={() => setHoveredTarget(null)}
                          onClick={() => item && handleBackpackClick(item)}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            releasePadFocusOnMouse();
                            if (armedCurrency) {
                              setArmedCurrency(null);
                            } else if (item) {
                              setSalvagePending(item);
                            }
                          }}
                        >
                          {item && (
                            <>
                              <ItemIcon item={item} size="sm" />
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
              ) : (
                /* Tab Panel: Worn Gear (Paper-Doll + Stats) */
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

              {/* Dedicated Icon-Centric Currency Pouch (scalable for future currencies) */}
              <div className="dock-currency-section">
                <div
                  className={`inv-section-title ${
                    isPadFocused && padFocus.section === 'currency' ? 'active-sec' : ''
                  }`}
                >
                  <span>CURRENCIES</span>
                  <span>{isPadFocused ? 'Y · Jump' : 'HOVER FOR INFO'}</span>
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
                    <kbd>LMB</kbd> Equip / Craft · <kbd>RMB</kbd> Salvage / Unequip ·{' '}
                    <kbd>I</kbd> Collapse
                  </>
                )}
              </div>
            </div>
          )}
        </aside>
      </div>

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

interface ItemTooltipProps {
  item: EquipmentItem;
  isEquipped: boolean;
  compareWith: EquipmentItem | null;
  armedCurrency: CurrencyId | null;
  isGamepad: boolean;
}

function ItemTooltip({
  item,
  isEquipped,
  compareWith,
  armedCurrency,
  isGamepad,
}: ItemTooltipProps) {
  const stats = getEnhancedBaseStats(item);
  const enhancedMods = getEnhancedModifiers(item);
  const cmpStats = compareWith ? getEnhancedBaseStats(compareWith) : null;

  const renderStatLine = (label: string, val?: number, cmpVal?: number) => {
    if (!val) return null;
    const diff = cmpStats ? Number((val - (cmpVal ?? 0)).toFixed(2)) : 0;
    return (
      <div className="tt-stat-line">
        <span>{label}:</span>
        <strong>
          {val}
          {cmpStats && diff !== 0 && (
            <em className={diff > 0 ? 'diff-pos' : 'diff-neg'}>
              {' '}
              ({diff > 0 ? `+${diff}` : diff})
            </em>
          )}
        </strong>
      </div>
    );
  };

  const spiritRate =
    armedCurrency === 'spiritStone' ? getSpiritStoneRate(item.enhancementLevel) : null;

  return (
    <div className={`poe-tooltip rarity-${item.rarity}`}>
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

        <div className="tt-divider" />
        <div className="tt-hint">
          {armedCurrency
            ? `${isGamepad ? 'Press A' : 'Click'} to apply ${CURRENCY_BY_ID[armedCurrency].name}`
            : isEquipped
              ? `${isGamepad ? 'A' : 'Click'} to Unequip`
              : isGamepad
                ? `A to Equip · X to Salvage (+${getSalvageYield(item).amount} ${
                    CURRENCY_BY_ID[getSalvageYield(item).currencyId].shortName
                  })`
                : `Click to Equip · Right-Click to Salvage (+${getSalvageYield(item).amount} ${
                    CURRENCY_BY_ID[getSalvageYield(item).currencyId].shortName
                  })`}
        </div>
      </div>
    </div>
  );
}
