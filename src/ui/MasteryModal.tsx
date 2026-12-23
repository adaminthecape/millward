import { useEffect, useState } from 'react';
import { MASTERY_LIST } from '../sim/data/masteries';
import type { MasteryId, UiSnapshot } from '../sim/types';

interface MasteryModalProps {
  snapshot: UiSnapshot;
  onAllocate: (id: MasteryId) => void;
  onClose: () => void;
}

export function MasteryModal({ snapshot, onAllocate, onClose }: MasteryModalProps) {
  const isGamepad = snapshot.inputMode === 'gamepad';
  const [selectedIdx, setSelectedIdx] = useState(0);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyK') {
        e.preventDefault();
        onClose();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        setSelectedIdx((i) => (i + 1) % MASTERY_LIST.length);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        setSelectedIdx((i) => (i - 1 + MASTERY_LIST.length) % MASTERY_LIST.length);
      } else if (e.code === 'ArrowDown') {
        e.preventDefault();
        setSelectedIdx((i) => (i + 2) % MASTERY_LIST.length);
      } else if (e.code === 'ArrowUp') {
        e.preventDefault();
        setSelectedIdx((i) => (i - 2 + MASTERY_LIST.length) % MASTERY_LIST.length);
      } else if (e.code === 'Enter') {
        e.preventDefault();
        onAllocate(MASTERY_LIST[selectedIdx].id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onAllocate, onClose, selectedIdx]);

  useEffect(() => {
    const onPadNav = (e: Event) => {
      const nav = (e as CustomEvent<{
        left: boolean;
        right: boolean;
        up: boolean;
        down: boolean;
        confirm: boolean;
      }>).detail;
      if (!nav) return;
      if (nav.confirm) {
        onAllocate(MASTERY_LIST[selectedIdx].id);
      } else if (nav.right) {
        setSelectedIdx((i) => (i + 1) % MASTERY_LIST.length);
      } else if (nav.left) {
        setSelectedIdx((i) => (i - 1 + MASTERY_LIST.length) % MASTERY_LIST.length);
      } else if (nav.down) {
        setSelectedIdx((i) => (i + 2) % MASTERY_LIST.length);
      } else if (nav.up) {
        setSelectedIdx((i) => (i - 2 + MASTERY_LIST.length) % MASTERY_LIST.length);
      }
    };
    window.addEventListener('millward:mastery-nav', onPadNav);
    return () => window.removeEventListener('millward:mastery-nav', onPadNav);
  }, [onAllocate, selectedIdx]);

  const unspent = snapshot.unspentMasteryPoints;

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="mastery-modal ornate-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Character Mastery"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="stash-header">
          <div>
            <h2>CHARACTER MASTERY · LV.{snapshot.playerLevel}</h2>
            <p className="stash-sub">
              Unspent Mastery Points:{' '}
              <strong style={{ color: unspent > 0 ? '#fde047' : '#94a3b8' }}>{unspent}</strong> ·
              Crit: <strong>{Math.round(snapshot.critChance * 100)}%</strong> (
              <strong>{Math.round(snapshot.critMultiplier * 100)}%</strong> dmg)
            </p>
          </div>
          <button type="button" className="inv-close-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className="mastery-grid">
          {MASTERY_LIST.map((m, idx) => {
            const rank = snapshot.masteryRanks[m.id] ?? 0;
            const maxed = rank >= m.maxRank;
            const canBuy = unspent > 0 && !maxed;
            const isSelected = idx === selectedIdx;

            return (
              <button
                type="button"
                key={m.id}
                className={`mastery-card cat-${m.category} ${isSelected ? 'is-selected' : ''} ${
                  canBuy ? 'can-buy' : ''
                } ${maxed ? 'is-maxed' : ''}`}
                onMouseEnter={() => setSelectedIdx(idx)}
                onClick={() => canBuy && onAllocate(m.id)}
              >
                <div className="mastery-card-top">
                  <span className="mastery-icon">{m.icon}</span>
                  <span className="mastery-name">{m.name}</span>
                  <span className="mastery-rank">
                    {rank}/{m.maxRank}
                  </span>
                </div>
                <p className="mastery-summary">{m.summary}</p>
                <div className="mastery-detail">{m.perRankDetail}</div>
              </button>
            );
          })}
        </div>

        <div className="worldmap-footer">
          <span>
            Earn +1 Mastery Point every level up ·{' '}
            {isGamepad ? 'D-Pad to select · A to invest' : 'Click any Mastery to invest a point'}
          </span>
          <button type="button" className="secondary-btn" onClick={onClose}>
            Close
            <span className="btn-glyph">{isGamepad ? 'B' : 'K / Esc'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
