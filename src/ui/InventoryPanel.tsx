import { useEffect, useState } from 'react';
import { getSpiritStoneRate } from '../sim/items/crafting';
import {
  CURRENCY_BY_ID,
  CURRENCY_LIST,
  CURRENCY_MAX_STACK,
  SLOT_LABELS,
} from '../sim/items/itemData';
import { getEnhancedBaseStats } from '../sim/items/itemStats';
import type {
  CurrencyId,
  EquipmentItem,
  EquipSlot,
  UiSnapshot,
} from '../sim/types';

interface InventoryPanelProps {
  snapshot: UiSnapshot;
  onClose: () => void;
  onEquip: (itemId: string) => void;
  onUnequip: (slot: EquipSlot) => void;
  onDrop: (itemId: string) => void;
  onCraft: (currencyId: CurrencyId, itemId: string) => void;
}

const BACKPACK_SLOTS = 24;

function enhancementGlowStyle(level: number): React.CSSProperties | undefined {
  if (level <= 0) return undefined;
  const t = level / 9; // 0.11 .. 1.0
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
  onCraft,
}: InventoryPanelProps) {
  const [armedCurrency, setArmedCurrency] = useState<CurrencyId | null>(null);
  const [hoveredItem, setHoveredItem] = useState<{
    item: EquipmentItem;
    isEquipped: boolean;
  } | null>(null);

  // Clear armed currency if count hits 0
  useEffect(() => {
    if (armedCurrency && (snapshot.currencies[armedCurrency] ?? 0) <= 0) {
      setArmedCurrency(null);
    }
  }, [armedCurrency, snapshot.currencies]);

  // Keep hovered item reference fresh after crafting mutations
  const activeTooltip = (() => {
    if (!hoveredItem) return null;
    const eq = Object.values(snapshot.equipped).find((i) => i?.id === hoveredItem.item.id);
    if (eq) return { item: eq, isEquipped: true };
    const bp = snapshot.backpack.find((i) => i.id === hoveredItem.item.id);
    if (bp) return { item: bp, isEquipped: false };
    return null;
  })();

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
    return (
      <button
        key={slot}
        type="button"
        className={`equip-slot ${extraClass} ${item ? `has-item rarity-${item.rarity}` : ''} ${
          armedCurrency && item ? 'craft-target' : ''
        }`}
        style={item ? enhancementGlowStyle(item.enhancementLevel) : undefined}
        onMouseEnter={() => item && setHoveredItem({ item, isEquipped: true })}
        onFocus={() => item && setHoveredItem({ item, isEquipped: true })}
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
            <span className="slot-glyph">{item.iconGlyph}</span>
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
    activeTooltip && !activeTooltip.isEquipped
      ? snapshot.equipped[activeTooltip.item.slot]
      : null;

  return (
    <div className="inventory-overlay">
      {/* PoE-Style Floating Item Tooltip docked to left of Inventory */}
      {activeTooltip && (
        <ItemTooltip
          item={activeTooltip.item}
          isEquipped={activeTooltip.isEquipped}
          compareWith={equippedCompare}
          armedCurrency={armedCurrency}
          isGamepad={snapshot.inputMode === 'gamepad'}
        />
      )}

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
          <span>HP <strong>{snapshot.playerMaxHp}</strong></span>
          <span>ARM <strong>{snapshot.playerArmor}</strong></span>
          <span>PWR <strong>{snapshot.playerPower}</strong></span>
          <span>SPD <strong>{snapshot.playerMoveSpeed.toFixed(1)}</strong></span>
          {snapshot.activeModifiers.extraProjectiles > 0 && (
            <span className="mod-chip">+{snapshot.activeModifiers.extraProjectiles} Proj</span>
          )}
          {snapshot.activeModifiers.extraChain > 0 && (
            <span className="mod-chip">Chain +{snapshot.activeModifiers.extraChain}</span>
          )}
          {snapshot.activeModifiers.explodeOnDeath && (
            <span className="mod-chip">Explode</span>
          )}
        </div>

        {/* 9-Slot Paper-Doll Silhouette */}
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

        {/* Active Currency Banner / Crafting Feedback */}
        {armedCurrency && (
          <div className="craft-armed-banner">
            <span>
              Using <strong style={{ color: CURRENCY_BY_ID[armedCurrency].color }}>
                {CURRENCY_BY_ID[armedCurrency].name}
              </strong>{' '}
              — click any valid item to apply
            </span>
            <button type="button" onClick={() => setArmedCurrency(null)}>
              Cancel
            </button>
          </div>
        )}

        {snapshot.craftFeedback && (
          <div
            key={snapshot.craftFeedback.seq}
            className={`craft-toast ${snapshot.craftFeedback.success ? 'ok' : 'fail'}`}
          >
            {snapshot.craftFeedback.text}
          </div>
        )}

        {/* 24-Slot Backpack Grid */}
        <div className="inv-section-title">
          <span>BACKPACK</span>
          <span>
            {snapshot.backpack.length} / {BACKPACK_SLOTS}
          </span>
        </div>

        <div className="backpack-grid">
          {Array.from({ length: BACKPACK_SLOTS }, (_, idx) => {
            const item = snapshot.backpack[idx];
            return (
              <button
                key={item ? item.id : `empty-${idx}`}
                type="button"
                className={`bp-cell ${item ? `has-item rarity-${item.rarity}` : ''} ${
                  armedCurrency && item ? 'craft-target' : ''
                }`}
                style={item ? enhancementGlowStyle(item.enhancementLevel) : undefined}
                onMouseEnter={() => item && setHoveredItem({ item, isEquipped: false })}
                onFocus={() => item && setHoveredItem({ item, isEquipped: false })}
                onClick={() => item && handleBackpackClick(item)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  if (armedCurrency) {
                    setArmedCurrency(null);
                  } else if (item) {
                    onDrop(item.id);
                  }
                }}
              >
                {item && (
                  <>
                    <span className="slot-glyph">{item.iconGlyph}</span>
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
        <div className="inv-section-title">
          <span>CURRENCY POUCH</span>
          <span>MAX {CURRENCY_MAX_STACK}</span>
        </div>

        <div className="currency-pouch">
          {CURRENCY_LIST.map((cur) => {
            const count = snapshot.currencies[cur.id] ?? 0;
            const isArmed = armedCurrency === cur.id;
            return (
              <button
                key={cur.id}
                type="button"
                className={`currency-slot ${isArmed ? 'armed' : ''} ${
                  count === 0 ? 'empty' : ''
                }`}
                style={{ '--cur-color': cur.color } as React.CSSProperties}
                title={`${cur.name}: ${cur.description}`}
                disabled={count === 0}
                onClick={() => setArmedCurrency(isArmed ? null : cur.id)}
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
          {snapshot.inputMode === 'gamepad' ? (
            <>
              <kbd>A</kbd> Equip / Apply Stone · <kbd>Menu</kbd> Close
            </>
          ) : (
            <>
              <kbd>Click</kbd> Equip / Apply Stone · <kbd>RMB</kbd> Drop (Backpack) / Unequip
            </>
          )}
        </div>
      </aside>
    </div>
  );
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
          {item.baseType} · {SLOT_LABELS[item.slot]}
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

        {item.modifiers.length > 0 && (
          <>
            <div className="tt-divider" />
            <div className="tt-mods">
              {item.modifiers.map((mod) => (
                <div key={mod.id} className="tt-mod-line">
                  <span>{mod.label}</span>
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
            ? `Click / ${isGamepad ? 'A' : 'LMB'} to apply ${CURRENCY_BY_ID[armedCurrency].name}`
            : isEquipped
              ? 'Click to Unequip'
              : 'Click to Equip · Right-Click to Drop'}
        </div>
      </div>
    </div>
  );
}
