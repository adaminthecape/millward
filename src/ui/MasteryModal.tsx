import { useEffect, useState } from 'react';
import { MASTERY_LIST } from '../sim/data/masteries';
import { aggregateMilestoneBonuses, PROGRESSION_MILESTONES } from '../sim/data/milestones';
import type { MasteryId, UiSnapshot } from '../sim/types';

interface MasteryModalProps {
  snapshot: UiSnapshot;
  initialTab?: 'masteries' | 'milestones';
  onAllocate: (id: MasteryId) => void;
  onClose: () => void;
}

export function MasteryModal({
  snapshot,
  initialTab = 'masteries',
  onAllocate,
  onClose,
}: MasteryModalProps) {
  const isGamepad = snapshot.inputMode === 'gamepad';
  const [activeTab, setActiveTab] = useState<'masteries' | 'milestones'>(initialTab);
  const [selectedIdx, setSelectedIdx] = useState(0);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyK') {
        e.preventDefault();
        onClose();
      } else if (e.code === 'Tab') {
        e.preventDefault();
        setActiveTab((t) => (t === 'masteries' ? 'milestones' : 'masteries'));
      } else if (activeTab === 'masteries') {
        if (e.code === 'ArrowRight') {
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
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, onAllocate, onClose, selectedIdx]);

  useEffect(() => {
    const onPadNav = (e: Event) => {
      const nav = (e as CustomEvent<{
        left: boolean;
        right: boolean;
        up: boolean;
        down: boolean;
        confirm: boolean;
      }>).detail;
      if (!nav || activeTab !== 'masteries') return;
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
  }, [activeTab, onAllocate, selectedIdx]);

  const unspent = snapshot.unspentMasteryPoints;
  const claimedSet = new Set(snapshot.claimedMilestones);
  const milestoneCtx = {
    level: snapshot.playerLevel,
    discoveredZones: snapshot.discoveredOverworldZones.length,
    claimedBounties: snapshot.claimedBounties.length,
    campaignCleared: snapshot.campaignCleared,
    highestWaystoneTier: snapshot.highestWaystoneTier,
    pinnacleClears: snapshot.pinnacleClears,
  };
  const activeBonuses = aggregateMilestoneBonuses(snapshot.claimedMilestones);
  const bonusParts: string[] = [];
  if (activeBonuses.powerPct > 0) bonusParts.push(`+${activeBonuses.powerPct}% Power`);
  if (activeBonuses.maxHpPct > 0) bonusParts.push(`+${activeBonuses.maxHpPct}% Max Life`);
  if (activeBonuses.armorPct > 0) bonusParts.push(`+${activeBonuses.armorPct}% Armor`);
  if (activeBonuses.moveSpeedPct > 0) bonusParts.push(`+${activeBonuses.moveSpeedPct}% Move Speed`);
  if (activeBonuses.critChancePct > 0) bonusParts.push(`+${activeBonuses.critChancePct}% Crit`);
  if (activeBonuses.cooldownReductionPct > 0) {
    bonusParts.push(`+${activeBonuses.cooldownReductionPct}% Cooldown Speed`);
  }
  if (activeBonuses.lootRarityBonus > 0) {
    bonusParts.push(`+${activeBonuses.lootRarityBonus}% Loot Rarity`);
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="mastery-modal ornate-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Character Mastery and Milestones"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="stash-header">
          <div>
            <h2>PROGRESSION · LV.{snapshot.playerLevel}</h2>
            <p className="stash-sub">
              Unspent Mastery Points:{' '}
              <strong style={{ color: unspent > 0 ? '#fde047' : '#94a3b8' }}>{unspent}</strong> ·
              Milestones:{' '}
              <strong style={{ color: '#fbbf24' }}>
                {claimedSet.size}/{PROGRESSION_MILESTONES.length}
              </strong>{' '}
              · Crit: <strong>{Math.round(snapshot.critChance * 100)}%</strong> (
              <strong>{Math.round(snapshot.critMultiplier * 100)}%</strong> dmg)
            </p>
          </div>
          <button type="button" className="inv-close-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className="mastery-tabs" role="tablist" aria-label="Progression Tabs">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'masteries'}
            className={`mastery-tab-btn ${activeTab === 'masteries' ? 'active' : ''}`}
            onClick={() => setActiveTab('masteries')}
          >
            Masteries
            {unspent > 0 && <span className="mastery-tab-badge">+{unspent}</span>}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'milestones'}
            className={`mastery-tab-btn ${activeTab === 'milestones' ? 'active' : ''}`}
            onClick={() => setActiveTab('milestones')}
          >
            Milestones
            <span className="mastery-tab-count">
              {claimedSet.size}/{PROGRESSION_MILESTONES.length}
            </span>
          </button>
        </div>

        {activeTab === 'masteries' ? (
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
        ) : (
          <div className="milestones-scroll">
            <div className="milestones-bonus-summary">
              <span className="milestones-bonus-label">ACTIVE MILESTONE BONUSES:</span>
              <span className="milestones-bonus-values">
                {bonusParts.length > 0 ? bonusParts.join(' · ') : 'None yet — level up or explore Millward!'}
              </span>
            </div>

            {(['level', 'world'] as const).map((cat) => {
              const items = PROGRESSION_MILESTONES.filter((m) => m.category === cat);
              return (
                <div key={cat} className="milestones-group">
                  <div className="milestones-group-title">
                    {cat === 'level' ? 'Level Milestones' : 'World & Expedition Milestones'}
                  </div>
                  <div className="milestones-list">
                    {items.map((m) => {
                      const unlocked = claimedSet.has(m.id);
                      const cur = Math.min(m.targetValue, m.getProgress(milestoneCtx));
                      const pct = Math.max(0, Math.min(100, (cur / m.targetValue) * 100));
                      return (
                        <div
                          key={m.id}
                          className={`milestone-card ${unlocked ? 'is-unlocked' : ''}`}
                        >
                          <div className="milestone-card-top">
                            <span className="milestone-icon">{m.icon}</span>
                            <div className="milestone-title-wrap">
                              <span className="milestone-title">{m.title}</span>
                              <span className="milestone-req">{m.requirementLabel}</span>
                            </div>
                            <span className={`milestone-status ${unlocked ? 'done' : ''}`}>
                              {unlocked ? 'UNLOCKED' : `${cur}/${m.targetValue}`}
                            </span>
                          </div>
                          <p className="milestone-desc">{m.description}</p>
                          <div className="milestone-progress-track">
                            <div
                              className="milestone-progress-fill"
                              style={{ width: `${unlocked ? 100 : pct}%` }}
                            />
                          </div>
                          <div className="milestone-reward">{m.rewardSummary}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="worldmap-footer">
          <span>
            {activeTab === 'masteries'
              ? `Earn +1 Mastery Point every level up · ${
                  isGamepad ? 'D-Pad to select · A to invest' : 'Click any Mastery to invest · Tab for Milestones'
                }`
              : 'Permanent account-run bonuses & crafting caches unlocked automatically · Tab for Masteries'}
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
