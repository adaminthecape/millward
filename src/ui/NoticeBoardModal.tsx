import { useEffect } from 'react';
import type { UiSnapshot } from '../sim/types';

interface NoticeBoardModalProps {
  snapshot: UiSnapshot;
  onClaimBounty: (bountyId: string) => void;
  onClose: () => void;
}

const FRONTIER_BOUNTIES = [
  {
    id: 'bounty-grimfang',
    name: 'Grimfang, Timberstalker',
    location: 'Southeast Whispering Woods (Tier I–II)',
    reward: '2 Spirit Stones · 1 Transmutation · 180 XP',
  },
  {
    id: 'bounty-morrik',
    name: 'Captain Morrik, Ironclad',
    location: 'Southeast Old Millwatch (Tier II–III)',
    reward: '2 Spirit Stones · 1 Transmutation · 180 XP',
  },
  {
    id: 'bounty-vex',
    name: 'Broodmother Vex',
    location: 'Southwest Mistfen Bog (Tier II–III)',
    reward: '2 Spirit Stones · 1 Transmutation · 180 XP',
  },
  {
    id: 'bounty-kaelgor',
    name: 'Kaelgor, Runestone Colossus',
    location: 'Grand Sunken Plaza · Sunken Causeway (Tier III–IV)',
    reward: '2 Spirit Stones · 1 Transmutation · 180 XP',
  },
  {
    id: 'bounty-varkor',
    name: 'Varkor, Cragbreaker',
    location: 'East Ridge · Cragspire Pass (Tier IV)',
    reward: '2 Spirit Stones · 1 Transmutation · 180 XP',
  },
];

export function NoticeBoardModal({
  snapshot,
  onClaimBounty,
  onClose,
}: NoticeBoardModalProps) {
  const isGamepad = snapshot.inputMode === 'gamepad';
  const slain = new Set(snapshot.slainBounties);
  const claimed = new Set(snapshot.claimedBounties);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="mastery-modal ornate-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Havenbrook Notice Board"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="stash-header">
          <div>
            <h2>HAVENBROOK NOTICE BOARD · FRONTIER BOUNTIES</h2>
            <p className="stash-sub">
              Claimed{' '}
              <strong>
                {claimed.size} / {FRONTIER_BOUNTIES.length}
              </strong>{' '}
              Named Elite Bounties
            </p>
          </div>
          <button type="button" className="inv-close-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className="quest-list">
          {FRONTIER_BOUNTIES.map((b) => {
            const isSlain = slain.has(b.id);
            const isClaimed = claimed.has(b.id);
            return (
              <div
                key={b.id}
                className={`quest-card ${
                  isClaimed ? 'status-completed' : isSlain ? 'status-ready' : 'status-available'
                }`}
              >
                <div className="quest-card-top">
                  <span className="quest-title">☠ {b.name}</span>
                  {isClaimed ? (
                    <span className="quest-badge status-completed">✓ Claimed</span>
                  ) : isSlain ? (
                    <button
                      type="button"
                      className="primary-btn"
                      style={{ padding: '4px 10px', fontSize: '11px' }}
                      onClick={() => onClaimBounty(b.id)}
                    >
                      Claim Bounty
                    </button>
                  ) : (
                    <span className="quest-badge">Wanted</span>
                  )}
                </div>
                <div className="quest-meta">
                  <span>
                    <strong>Sighting:</strong> {b.location}
                  </span>
                  <span className="quest-reward">
                    <strong>Bounty:</strong> {b.reward}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="worldmap-footer">
          <span>
            Rumor: Hidden ornate caches rest north along Havenbrook’s brook and in a secluded
            Whispering Woods grove.
          </span>
          <button type="button" className="secondary-btn" onClick={onClose}>
            Close
            <span className="btn-glyph">{isGamepad ? 'B' : 'Esc'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
