import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MenuNavEvents } from '../sim/input/inputManager';
import type { EquipmentItem, UiSnapshot } from '../sim/types';
import { ItemIcon } from './ItemIcon';
import { ItemTooltip } from './RightDock';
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

interface ActiveCell {
  pane: StashPane;
  idx: number;
}

export function StashModal({
  snapshot,
  onClose,
  onDeposit,
  onWithdraw,
}: StashModalProps) {
  const [activeTab, setActiveTab] = useState(0);
  const [focusPane, setFocusPane] = useState<StashPane>('stash');
  const [focusIdx, setFocusIdx] = useState(0);
  const [hoveredCell, setHoveredCell] = useState<ActiveCell | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ left: number; top: number; ready: boolean }>({
    left: 0,
    top: 0,
    ready: false,
  });

  const cellRefs = useRef<Map<string, HTMLButtonElement | null>>(new Map());
  const tooltipRef = useRef<HTMLDivElement | null>(null);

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

  const activeCell: ActiveCell | null =
    hoveredCell ?? (isGamepad ? { pane: focusPane, idx: focusIdx } : null);

  const inspected: { pane: StashPane; item: EquipmentItem } | null = (() => {
    if (!activeCell) return null;
    const list = activeCell.pane === 'stash' ? currentStashItems : snapshot.backpack;
    const item = list[activeCell.idx];
    return item ? { pane: activeCell.pane, item } : null;
  })();

  const equippedCompare = inspected ? snapshot.equipped[inspected.item.slot] : null;
  const activeCellKey = activeCell ? `${activeCell.pane}-${activeCell.idx}` : null;

  useLayoutEffect(() => {
    if (!inspected || !activeCellKey) {
      setTooltipPos((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }

    const cellEl = cellRefs.current.get(activeCellKey);
    const tipEl = tooltipRef.current;
    if (!cellEl || !tipEl) return;

    const anchor = cellEl.getBoundingClientRect();
    const tipW = tipEl.offsetWidth;
    const tipH = tipEl.offsetHeight;
    const pad = 12;
    const gap = 12;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Prefer opening to the right for left-pane (stash) items and to the left for right-pane (bag) items,
    // flipping automatically if there isn't enough room on the preferred side.
    const preferLeft = activeCell?.pane === 'bag';
    const rightSpace = vw - anchor.right - gap - pad;
    const leftSpace = anchor.left - gap - pad;

    let left: number;
    let top: number;

    if (preferLeft) {
      if (leftSpace >= tipW) {
        left = anchor.left - gap - tipW;
        top = anchor.top + anchor.height / 2 - tipH / 2;
      } else if (rightSpace >= tipW) {
        left = anchor.right + gap;
        top = anchor.top + anchor.height / 2 - tipH / 2;
      } else {
        // Place above or below the cell so we never cover it
        left = anchor.left + anchor.width / 2 - tipW / 2;
        top =
          anchor.top - gap - tipH >= pad ? anchor.top - gap - tipH : anchor.bottom + gap;
      }
    } else {
      if (rightSpace >= tipW) {
        left = anchor.right + gap;
        top = anchor.top + anchor.height / 2 - tipH / 2;
      } else if (leftSpace >= tipW) {
        left = anchor.left - gap - tipW;
        top = anchor.top + anchor.height / 2 - tipH / 2;
      } else {
        left = anchor.left + anchor.width / 2 - tipW / 2;
        top =
          anchor.top - gap - tipH >= pad ? anchor.top - gap - tipH : anchor.bottom + gap;
      }
    }

    left = Math.max(pad, Math.min(vw - tipW - pad, left));
    top = Math.max(pad, Math.min(vh - tipH - pad, top));

    setTooltipPos({ left, top, ready: true });
  }, [inspected?.item.id, activeCellKey, activeCell?.pane, activeTab, equippedCompare?.id]);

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
                const key = `stash-${idx}`;
                return (
                  <button
                    key={idx}
                    ref={(el) => {
                      cellRefs.current.set(key, el);
                    }}
                    type="button"
                    className={`bp-cell ${item ? `has-item rarity-${item.rarity}` : ''} ${
                      isPadFocused ? 'pad-focused' : ''
                    }`}
                    onMouseEnter={() => item && setHoveredCell({ pane: 'stash', idx })}
                    onMouseLeave={() =>
                      setHoveredCell((cur) =>
                        cur && cur.pane === 'stash' && cur.idx === idx ? null : cur,
                      )
                    }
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
                const key = `bag-${idx}`;
                return (
                  <button
                    key={idx}
                    ref={(el) => {
                      cellRefs.current.set(key, el);
                    }}
                    type="button"
                    className={`bp-cell ${item ? `has-item rarity-${item.rarity}` : ''} ${
                      isPadFocused ? 'pad-focused' : ''
                    }`}
                    onMouseEnter={() => item && setHoveredCell({ pane: 'bag', idx })}
                    onMouseLeave={() =>
                      setHoveredCell((cur) =>
                        cur && cur.pane === 'bag' && cur.idx === idx ? null : cur,
                      )
                    }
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

        {/* Fixed-height Controls Footer (no layout shift) */}
        <div className="stash-footer-hint">
          {isGamepad ? (
            <>
              <kbd>LB/RB</kbd> Vault Tab · <kbd>Y</kbd> Switch Stash/Bag · <kbd>A</kbd> Transfer ·{' '}
              <kbd>B</kbd> Close
            </>
          ) : (
            <>
              Click an item in your Bag to deposit, or in the Vault to withdraw · <kbd>Esc</kbd>{' '}
              Close
            </>
          )}
        </div>
      </div>

      {/* Hovering PoE-Style Floating Item Tooltip (consistent with RightDock) */}
      {inspected && (
        <div
          ref={tooltipRef}
          className="stash-floating-tooltip"
          style={{
            left: `${tooltipPos.left}px`,
            top: `${tooltipPos.top}px`,
            opacity: tooltipPos.ready ? 1 : 0,
          }}
        >
          <div className="tooltip-compare-pair">
            {equippedCompare && (
              <ItemTooltip
                item={equippedCompare}
                isEquipped
                compareWith={inspected.item}
                compareRole="equipped"
                armedCurrency={null}
                isGamepad={isGamepad}
              />
            )}
            <ItemTooltip
              item={inspected.item}
              isEquipped={false}
              compareWith={equippedCompare}
              compareRole="candidate"
              armedCurrency={null}
              isGamepad={isGamepad}
              actionHintOverride={
                inspected.pane === 'stash'
                  ? isGamepad
                    ? 'Press A to Withdraw to Bag'
                    : 'Click to Withdraw to Bag'
                  : isGamepad
                    ? `Press A to Deposit into ${TAB_LABELS[activeTab]}`
                    : `Click to Deposit into ${TAB_LABELS[activeTab]}`
              }
            />
          </div>
        </div>
      )}
    </div>
  );
}
