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

interface InventoryPanelProps {
  snapshot: UiSnapshot;
  onClose: () => void;
  onEquip: (itemId: string) => void;
  onUnequip: (slot: EquipSlot) => void;
  onDrop: (itemId: string) => void;
  onSalvage: (itemId: string) => void;
  onCraft: (currencyId: CurrencyId, itemId: string) => void;
}

const BACKPACK_SLOTS = 24;
const BACKPACK_COLS = 6;

/** Paper-doll slots ordered in visual 3x3 logical rows for smooth D-Pad navigation */
const EQUIP_NAV_ORDER: EquipSlot[] = [
  'leftHand', 'helmet', 'rightHand',
  'amulet',   'body',   'ring',
  'gloves',   'pants',  'boots',
];

type FocusSection = 'equip' | 'backpack' | 'currency';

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

export function InventoryPanel({
  snapshot,
  onClose,
  onEquip,
  onUnequip,
  onDrop,
  onSalvage,
  onCraft,
}: InventoryPanelProps) {
  const [armedCurrency, setArmedCurrency] = useState<CurrencyId | null>(null);
  const [salvagePending, setSalvagePending] = useState<EquipmentItem | null>(null);
  const [focus, setFocus] = useState<FocusTarget>(() =>
    snapshot.backpack.length > 0
      ? { section: 'backpack', index: 0 }
      : { section: 'equip', index: 0 },
  );

  // Clear armed currency if count hits 0
  useEffect(() => {
    if (armedCurrency && (snapshot.currencies[armedCurrency] ?? 0) <= 0) {
      setArmedCurrency(null);
    }
  }, [armedCurrency, snapshot.currencies]);

  // Keep latest state in a ref for the 60Hz controller nav handler
  const stateRef = useRef({
    snapshot,
    focus,
    armedCurrency,
    salvagePending,
    onClose,
    onEquip,
    onUnequip,
    onDrop,
    onSalvage,
    onCraft,
  });
  stateRef.current = {
    snapshot,
    focus,
    armedCurrency,
    salvagePending,
    onClose,
    onEquip,
    onUnequip,
    onDrop,
    onSalvage,
    onCraft,
  };

  useEffect(() => {
    const handleNav = (ev: MenuNavEvents) => {
      const {
        snapshot: snap,
        focus: cur,
        armedCurrency: armed,
        salvagePending: pending,
        onClose: close,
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

      if (ev.toggleInventory) {
        setArmedCurrency(null);
        close();
        return;
      }

      if (ev.cancel) {
        if (armed) {
          setArmedCurrency(null);
        } else {
          close();
        }
        return;
      }

      // LB / RB: Jump cleanly between Equipment <-> Backpack <-> Currency Pouch
      const sections: FocusSection[] = ['equip', 'backpack', 'currency'];
      if (ev.lb || ev.rb) {
        const sIdx = sections.indexOf(cur.section);
        const nextSection = sections[(sIdx + (ev.rb ? 1 : -1) + sections.length) % sections.length];
        setFocus({ section: nextSection, index: 0 });
        return;
      }

      // Y: Quick jump to Currency Pouch (or back to Backpack if already there)
      if (ev.actionY) {
        setFocus(
          cur.section === 'currency'
            ? { section: 'backpack', index: 0 }
            : { section: 'currency', index: 0 },
        );
        return;
      }

      // Directional D-Pad / Left Stick navigation
      if (ev.left || ev.right || ev.up || ev.down) {
        setFocus((prev) => moveFocus(prev, ev));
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
            // Auto-jump focus to Backpack (or Equipment if Backpack is empty) to apply stone immediately!
            setFocus(
              snap.backpack.length > 0
                ? { section: 'backpack', index: 0 }
                : { section: 'equip', index: 0 },
            );
          }
          return;
        }

        if (cur.section === 'equip') {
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

  // Derive active tooltip from the currently focused slot (works identically for Mouse & Controller!)
  const focusedItemInfo: { item: EquipmentItem; isEquipped: boolean } | null = (() => {
    if (focus.section === 'equip') {
      const slot = EQUIP_NAV_ORDER[focus.index];
      const item = snapshot.equipped[slot];
      return item ? { item, isEquipped: true } : null;
    }
    if (focus.section === 'backpack') {
      const item = snapshot.backpack[focus.index];
      return item ? { item, isEquipped: false } : null;
    }
    return null;
  })();

  const focusedCurrency =
    focus.section === 'currency' ? CURRENCY_LIST[focus.index] ?? null : null;

  const handleEquipSlotClick = (slot: EquipSlot) => {
    const item = snapshot.equipped[slot];
    if (!item) return;
    if (armedCurrency) {
      onCraft(armedCurrency, item.id);
      return;
    }
    onUnequip(slot);
  };

  const handleBackpackClick = (item: EquipmentItem) => {
    if (armedCurrency) {
      onCraft(armedCurrency, item.id);
      return;
    }
    onEquip(item.id);
  };

  const renderPaperDollSlot = (slot: EquipSlot, extraClass = '') => {
    const item = snapshot.equipped[slot];
    const navIndex = EQUIP_NAV_ORDER.indexOf(slot);
    const isFocused = focus.section === 'equip' && focus.index === navIndex;

    return (
      <button
        key={slot}
        type="button"
        className={`equip-slot ${extraClass} ${item ? `has-item rarity-${item.rarity}` : ''} ${
          armedCurrency && item ? 'craft-target' : ''
        } ${isFocused ? 'pad-focused' : ''}`}
        style={item ? enhancementGlowStyle(item.enhancementLevel) : undefined}
        onMouseEnter={() => setFocus({ section: 'equip', index: navIndex })}
        onFocus={() => setFocus({ section: 'equip', index: navIndex })}
        onClick={() => handleEquipSlotClick(slot)}
        onContextMenu={(e) => {
          e.preventDefault();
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
              size={slot === 'leftHand' || slot === 'rightHand' ? 'lg' : 'md'}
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

  const equippedCompare =
    focusedItemInfo && !focusedItemInfo.isEquipped
      ? snapshot.equipped[focusedItemInfo.item.slot]
      : null;

  const isGamepad = snapshot.inputMode === 'gamepad';

  return (
    <div className="inventory-overlay">
      {/* PoE-Style Floating Item or Currency Tooltip docked to left of Inventory */}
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
              Press {isGamepad ? 'A' : 'Click'} to arm, then select an item to craft
            </div>
          </div>
        </div>
      ) : null}

      {/* Right-Docked Ornate Inventory Panel */}
      <aside className="inventory-panel ornate-panel" aria-label="Inventory">
        <div className="inv-header">
          <div className="inv-header-ornament" />
          <h2>INVENTORY</h2>
          <button
            type="button"
            className="inv-close-btn"
            onClick={() => {
              setArmedCurrency(null);
              onClose();
            }}
            title="Close Inventory"
          >
            ✕
          </button>
        </div>

        {/* Character Summary Bar */}
        <div className="inv-stats-strip">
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
            <span className="mod-chip">+{snapshot.activeModifiers.extraProjectiles} Proj</span>
          )}
          {snapshot.activeModifiers.extraChain > 0 && (
            <span className="mod-chip">Chain +{snapshot.activeModifiers.extraChain}</span>
          )}
          {snapshot.activeModifiers.explodeOnDeath && (
            <span className="mod-chip">5% Explode</span>
          )}
        </div>

        {/* 9-Slot Paper-Doll Silhouette */}
        <div className={`inv-section-title ${focus.section === 'equip' ? 'active-sec' : ''}`}>
          <span>EQUIPMENT</span>
          <span>{isGamepad ? 'LB / RB' : '9 SLOTS'}</span>
        </div>

        <div className="paper-doll-grid">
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

        {/* Active Currency Banner */}
        {armedCurrency && (
          <div className="craft-armed-banner">
            <span>
              Using{' '}
              <strong style={{ color: CURRENCY_BY_ID[armedCurrency].color }}>
                {CURRENCY_BY_ID[armedCurrency].name}
              </strong>{' '}
              — {isGamepad ? 'select item & press A' : 'click any valid item'}
            </span>
            <button type="button" onClick={() => setArmedCurrency(null)}>
              {isGamepad ? 'B · Cancel' : 'Cancel'}
            </button>
          </div>
        )}

        {/* 24-Slot Backpack Grid */}
        <div className={`inv-section-title ${focus.section === 'backpack' ? 'active-sec' : ''}`}>
          <span>BACKPACK</span>
          <span>
            {snapshot.backpack.length} / {BACKPACK_SLOTS}
          </span>
        </div>

        <div className="backpack-grid">
          {Array.from({ length: BACKPACK_SLOTS }, (_, idx) => {
            const item = snapshot.backpack[idx];
            const isFocused = focus.section === 'backpack' && focus.index === idx;
            return (
              <button
                key={idx}
                type="button"
                className={`bp-cell ${item ? `has-item rarity-${item.rarity}` : ''} ${
                  armedCurrency && item ? 'craft-target' : ''
                } ${isFocused ? 'pad-focused' : ''}`}
                style={item ? enhancementGlowStyle(item.enhancementLevel) : undefined}
                onMouseEnter={() => setFocus({ section: 'backpack', index: idx })}
                onFocus={() => setFocus({ section: 'backpack', index: idx })}
                onClick={() => item && handleBackpackClick(item)}
                onContextMenu={(e) => {
                  e.preventDefault();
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

        {/* Dedicated 4-Currency Pouch (stacks up to 1000) */}
        <div className={`inv-section-title ${focus.section === 'currency' ? 'active-sec' : ''}`}>
          <span>CURRENCY POUCH</span>
          <span>{isGamepad ? 'Y · Jump' : `MAX ${CURRENCY_MAX_STACK}`}</span>
        </div>

        <div className="currency-pouch">
          {CURRENCY_LIST.map((cur, idx) => {
            const count = snapshot.currencies[cur.id] ?? 0;
            const isArmed = armedCurrency === cur.id;
            const isFocused = focus.section === 'currency' && focus.index === idx;
            return (
              <button
                key={cur.id}
                type="button"
                className={`currency-slot ${isArmed ? 'armed' : ''} ${
                  count === 0 ? 'empty' : ''
                } ${isFocused ? 'pad-focused' : ''}`}
                style={{ '--cur-color': cur.color } as React.CSSProperties}
                title={`${cur.name}: ${cur.description}`}
                onMouseEnter={() => setFocus({ section: 'currency', index: idx })}
                onFocus={() => setFocus({ section: 'currency', index: idx })}
                onClick={() => {
                  if (count > 0) setArmedCurrency(isArmed ? null : cur.id);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  if (count > 0) setArmedCurrency(isArmed ? null : cur.id);
                }}
              >
                <span className="cur-glyph">{cur.glyph}</span>
                <span className="cur-name">{cur.shortName}</span>
                <span className="cur-count">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="inv-footer-hint">
          {isGamepad ? (
            <>
              <kbd>D-Pad</kbd> Move · <kbd>LB/RB</kbd> Section · <kbd>A</kbd> Equip/Craft ·{' '}
              <kbd>X</kbd> Salvage · <kbd>B</kbd> Back
            </>
          ) : (
            <>
              <kbd>Click</kbd> Equip / Apply Stone · <kbd>RMB</kbd> Salvage / Unequip ·{' '}
              <kbd>I</kbd> Close
            </>
          )}
        </div>
      </aside>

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
    </div>
  );
}

function moveFocus(prev: FocusTarget, ev: MenuNavEvents): FocusTarget {
  if (prev.section === 'equip') {
    const col = prev.index % 3;
    const row = Math.floor(prev.index / 3);
    if (ev.left) return { section: 'equip', index: row * 3 + ((col + 2) % 3) };
    if (ev.right) return { section: 'equip', index: row * 3 + ((col + 1) % 3) };
    if (ev.up) {
      if (row > 0) return { section: 'equip', index: (row - 1) * 3 + col };
      return { section: 'currency', index: Math.min(3, col) };
    }
    if (ev.down) {
      if (row < 2) return { section: 'equip', index: (row + 1) * 3 + col };
      return { section: 'backpack', index: col * 2 };
    }
  }

  if (prev.section === 'backpack') {
    const col = prev.index % BACKPACK_COLS;
    const row = Math.floor(prev.index / BACKPACK_COLS);
    const totalRows = BACKPACK_SLOTS / BACKPACK_COLS;
    if (ev.left) {
      return { section: 'backpack', index: row * BACKPACK_COLS + ((col + BACKPACK_COLS - 1) % BACKPACK_COLS) };
    }
    if (ev.right) {
      return { section: 'backpack', index: row * BACKPACK_COLS + ((col + 1) % BACKPACK_COLS) };
    }
    if (ev.up) {
      if (row > 0) return { section: 'backpack', index: (row - 1) * BACKPACK_COLS + col };
      return { section: 'equip', index: 6 + Math.min(2, Math.floor(col / 2)) };
    }
    if (ev.down) {
      if (row < totalRows - 1) return { section: 'backpack', index: (row + 1) * BACKPACK_COLS + col };
      return { section: 'currency', index: Math.min(3, Math.floor((col / BACKPACK_COLS) * 4)) };
    }
  }

  if (prev.section === 'currency') {
    if (ev.left) return { section: 'currency', index: (prev.index + 3) % 4 };
    if (ev.right) return { section: 'currency', index: (prev.index + 1) % 4 };
    if (ev.up) {
      const bpCol = Math.min(BACKPACK_COLS - 1, Math.floor((prev.index / 4) * BACKPACK_COLS));
      return { section: 'backpack', index: (BACKPACK_SLOTS - BACKPACK_COLS) + bpCol };
    }
    if (ev.down) {
      return { section: 'equip', index: Math.min(2, prev.index) };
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
