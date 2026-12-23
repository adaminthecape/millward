import { useEffect, useRef, useState } from 'react';
import type { MenuNavEvents } from '../sim/input/inputManager';
import { SLOT_LABELS } from '../sim/items/itemData';
import { getEnhancedBaseStats, getEnhancedModifiers } from '../sim/items/itemStats';
import type { EquipmentItem, UiSnapshot } from '../sim/types';
import { ItemIcon } from './ItemIcon';
import { registerStashNavHandler } from './store';

interface StashModalProps {
  snapshot: UiSnapshot;
  onClose: () => void;
  onDeposit: (itemId: string, tabIndex: number) => void;
  onWithdraw: (tabIndex: number, itemId: string) => void;
}

const SLOTS_PER_PANEL = 24;
const COLS = 6;
const TAB_LABELS = ['Vault I', 'Vault II', 'Vault III'];

type StashPane = 'stash' | 'bag';

export function StashModal({
  snapshot,
  onClose,
  onDeposit,
  onWithdraw,
}: StashModalProps) {
  const [activeTab, setActiveTab] = useState(0);
  const [focusPane, setFocusPane] = useState<StashPane>('stash');
  const [focusIdx, setFocusIdx] = useState(0);
  const [hovered, setHovered] = useState<{ pane: StashPane; item: EquipmentItem } | null>(null);

  const isGamepad = snapshot.inputMode === 'gamepad';
  const currentStashItems = snapshot.stashTabs[activeTab] ?? [];

  const stateRef = useRef({
    snapshot,
    activeTab,
    focusPane,
    focusIdx,
    onClose,
    onDeposit,
    onWithdraw,
  });
  stateRef.current = {
    snapshot,
    activeTab,
    focusPane,
    focusIdx,
    onClose,
    onDeposit,
    onWithdraw,
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        stateRef.current.onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const handleNav = (ev: MenuNavEvents) => {
      const {
        snapshot: snap,
        activeTab: tab,
        focusPane: pane,
        focusIdx: idx,
        onClose: close,
        onDeposit: deposit,
        onWithdraw: withdraw,
      } = stateRef.current;

      if (ev.cancel || ev.toggleInventory) {
        close();
        return;
      }

      if (ev.lb || ev.rb) {
        setActiveTab((prev) => (prev + (ev.rb ? 1 : -1) + TAB_LABELS.length) % TAB_LABELS.length);
        return;
      }

      if (ev.actionY) {
        setFocusPane((prev) => (prev === 'stash' ? 'bag' : 'stash'));
        setFocusIdx(0);
        return;
      }

      if (ev.left || ev.right || ev.up || ev.down) {
        const col = idx % COLS;
        const row = Math.floor(idx / COLS);
        const rows = SLOTS_PER_PANEL / COLS;
        if (ev.left) {
          if (col > 0) setFocusIdx(row * COLS + col - 1);
          else {
            setFocusPane((p) => (p === 'stash' ? 'bag' : 'stash'));
            setFocusIdx(row * COLS + (COLS - 1));
          }
        } else if (ev.right) {
          if (col < COLS - 1) setFocusIdx(row * COLS + col + 1);
          else {
            setFocusPane((p) => (p === 'stash' ? 'bag' : 'stash'));
            setFocusIdx(row * COLS);
          }
        } else if (ev.up) {
          setFocusIdx(((row + rows - 1) % rows) * COLS + col);
        } else if (ev.down) {
          setFocusIdx(((row + 1) % rows) * COLS + col);
        }
        return;
      }

      if (ev.confirm) {
        if (pane === 'stash') {
          const item = (snap.stashTabs[tab] ?? [])[idx];
          if (item) withdraw(tab, item.id);
        } else {
          const item = snap.backpack[idx];
          if (item) deposit(item.id, tab);
        }
      }
    };

    registerStashNavHandler(handleNav);
    return () => registerStashNavHandler(null);
  }, []);

  const padItem: { pane: StashPane; item: EquipmentItem } | null = (() => {
    if (!isGamepad) return null;
    const list = focusPane === 'stash' ? currentStashItems : snapshot.backpack;
    const it = list[focusIdx];
    return it ? { pane: focusPane, item: it } : null;
  })();

  const inspected = hovered ?? padItem;
  const inspectedStats = inspected ? getEnhancedBaseStats(inspected.item) : null;
  const inspectedMods = inspected ? getEnhancedModifiers(inspected.item) : [];

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="stash-modal ornate-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Global Stash"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="stash-header">
          <div>
            <h2>GLOBAL STASH</h2>
            <p className="stash-sub">
              Equipment-only vault shared across all characters · Currencies &amp; Waystones stay
              per-character
            </p>
          </div>
          <button type="button" className="inv-close-btn" onClick={onClose} aria-label="Close Stash">
            ✕
          </button>
        </div>

        <div className="stash-tabs">
          {TAB_LABELS.map((label, i) => (
            <button
              key={label}
              type="button"
              className={`stash-tab-btn ${activeTab === i ? 'active' : ''}`}
              onClick={() => setActiveTab(i)}
            >
              <span>{label}</span>
              <span className="stash-tab-count">
                {(snapshot.stashTabs[i] ?? []).length}/{SLOTS_PER_PANEL}
              </span>
            </button>
          ))}
        </div>

        <div className="stash-columns">
          {/* Left: Global Stash Grid */}
          <div className="stash-pane">
            <div className={`inv-section-title ${focusPane === 'stash' ? 'active-sec' : ''}`}>
              <span>{TAB_LABELS[activeTab].toUpperCase()}</span>
              <span>CLICK TO WITHDRAW</span>
            </div>
            <div className="stash-grid">
              {Array.from({ length: SLOTS_PER_PANEL }, (_, idx) => {
                const item = currentStashItems[idx];
                const isPadFocused = isGamepad && focusPane === 'stash' && focusIdx === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    className={`bp-cell ${item ? `has-item rarity-${item.rarity}` : ''} ${
                      isPadFocused ? 'pad-focused' : ''
                    }`}
                    onMouseEnter={() => item && setHovered({ pane: 'stash', item })}
                    onMouseLeave={() => setHovered(null)}
                    onClick={() => item && onWithdraw(activeTab, item.id)}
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

          {/* Right: Character Backpack Grid */}
          <div className="stash-pane">
            <div className={`inv-section-title ${focusPane === 'bag' ? 'active-sec' : ''}`}>
              <span>CHARACTER BAG ({snapshot.backpack.length}/24)</span>
              <span>CLICK TO DEPOSIT</span>
            </div>
            <div className="stash-grid">
              {Array.from({ length: SLOTS_PER_PANEL }, (_, idx) => {
                const item = snapshot.backpack[idx];
                const isPadFocused = isGamepad && focusPane === 'bag' && focusIdx === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    className={`bp-cell ${item ? `has-item rarity-${item.rarity}` : ''} ${
                      isPadFocused ? 'pad-focused' : ''
                    }`}
                    onMouseEnter={() => item && setHovered({ pane: 'bag', item })}
                    onMouseLeave={() => setHovered(null)}
                    onClick={() => item && onDeposit(item.id, activeTab)}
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
        </div>

        {/* Bottom Item Preview Strip */}
        <div className="stash-preview">
          {inspected && inspectedStats ? (
            <div className="stash-preview-content">
              <div className={`stash-preview-name rarity-text-${inspected.item.rarity}`}>
                {inspected.item.name}
                {inspected.item.enhancementLevel > 0 ? ` +${inspected.item.enhancementLevel}` : ''}{' '}
                <span className="stash-preview-base">
                  ({inspected.item.baseType} · {SLOT_LABELS[inspected.item.slot]} · iLvl{' '}
                  {inspected.item.itemLevel ?? 1})
                </span>
              </div>
              <div className="stash-preview-mods">
                {inspectedStats.power ? <span>PWR {inspectedStats.power}</span> : null}
                {inspectedStats.maxHp ? <span>HP {inspectedStats.maxHp}</span> : null}
                {inspectedStats.armor ? <span>ARM {inspectedStats.armor}</span> : null}
                {inspectedMods.map((m) => (
                  <span key={m.id} className="stash-mod-tag">
                    {m.label}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <div className="stash-preview-empty">
              {isGamepad ? (
                <>
                  <kbd>LB/RB</kbd> Vault Tab · <kbd>Y</kbd> Switch Stash/Bag · <kbd>A</kbd> Transfer ·{' '}
                  <kbd>B</kbd> Close
                </>
              ) : (
                <>
                  Hover any item to inspect · Click an item in your Bag to deposit, or in the Vault
                  to withdraw · <kbd>Esc</kbd> Close
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
