import { useEffect } from 'react';
import { getQuestStatus, QUEST_LIST } from '../sim/quests/quests';
import type { UiSnapshot } from '../sim/types';

interface QuestJournalModalProps {
  snapshot: UiSnapshot;
  onClose: () => void;
}

export function QuestJournalModal({ snapshot, onClose }: QuestJournalModalProps) {
  const isGamepad = snapshot.inputMode === 'gamepad';
  const completedCount = QUEST_LIST.filter(
    (q) => getQuestStatus(snapshot.questProgress, q.id) === 'completed',
  ).length;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyJ') {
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
        aria-label="Quest Journal"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="stash-header">
          <div>
            <h2>FRONTIER QUEST JOURNAL</h2>
            <p className="stash-sub">
              Completed{' '}
              <strong>
                {completedCount} / {QUEST_LIST.length}
              </strong>{' '}
              Handcrafted Frontier Quests
            </p>
          </div>
          <button type="button" className="inv-close-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className="quest-list">
          {QUEST_LIST.map((q) => {
            const status = getQuestStatus(snapshot.questProgress, q.id);
            const curCount = snapshot.questProgress[q.id]?.count ?? 0;

            return (
              <div key={q.id} className={`quest-card status-${status}`}>
                <div className="quest-card-top">
                  <span className="quest-title">{q.title}</span>
                  <span className={`quest-badge status-${status}`}>
                    {status === 'completed'
                      ? '✓ Completed'
                      : status === 'ready'
                        ? '✦ Ready to Turn In'
                        : status === 'active'
                          ? `Active (${curCount}/${q.targetCount})`
                          : 'Available'}
                  </span>
                </div>
                <p className="quest-summary">{q.summary}</p>
                <div className="quest-meta">
                  <span>
                    <strong>Giver:</strong> {q.giverName} · {q.giverLocation}
                  </span>
                  <span>
                    <strong>Objective:</strong>{' '}
                    {status === 'ready'
                      ? `Return to ${q.giverName} at ${q.giverLocation}`
                      : q.objectiveText}
                  </span>
                  <span className="quest-reward">
                    <strong>Reward:</strong> {q.rewardSummary}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="worldmap-footer">
          <span>Speak with NPCs across Havenbrook and the frontier to accept &amp; turn in quests</span>
          <button type="button" className="secondary-btn" onClick={onClose}>
            Close
            <span className="btn-glyph">{isGamepad ? 'B' : 'J / Esc'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
