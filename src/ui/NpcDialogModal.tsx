import { useEffect, useMemo, useRef, useState } from 'react';
import type { MenuNavEvents } from '../sim/input/inputManager';
import { getQuestForNpc, getQuestStatus } from '../sim/quests/quests';
import type { QuestId, QuestProgressMap, WorldNpc } from '../sim/types';
import { registerNpcNavHandler } from './store';

interface NpcDialogModalProps {
  npc: WorldNpc;
  questProgress: QuestProgressMap;
  isGamepad: boolean;
  onService: () => void;
  onAcceptQuest: (id: QuestId) => void;
  onCompleteQuest: (id: QuestId) => void;
  onClose: () => void;
}

interface DialogueOption {
  id: string;
  label: string;
  accent?: 'quest' | 'service' | 'lore' | 'close';
  run: () => void;
}

function getServiceLabel(role: WorldNpc['role']): string | null {
  switch (role) {
    case 'stash':
      return 'Open Global Stash';
    case 'healer':
      return 'Restore Full Health';
    case 'waygate':
      return 'Open Waygate';
    case 'smith':
      return 'Manage Gear & Crafting';
    case 'sanctuary':
      return 'Portal to Sanctuary';
    default:
      return null;
  }
}

function getFrontierLoreForNpc(npc: WorldNpc): string[] {
  if (npc.id === 'npc-mara-innkeeper') {
    return [
      'Folks say the Hearth & Hound has stood longer than Havenbrook itself. If you head east across the brook, watch out for Cinder Hounds near the Shattered Barrow.',
    ];
  }
  if (npc.id === 'npc-maren-healer') {
    return [
      'The glowing shrines scattered across the frontier channel old Sanctuary magic—touching one can turn the tide against a tough elite pack.',
    ];
  }
  if (npc.id === 'npc-garrick-guard') {
    return [
      'Every major crossroads along the frontier has an ancient Waypoint stone. Once you discover one, open your World Map (M) to travel straight back.',
    ];
  }
  if (npc.id === 'npc-alden-ranger') {
    return [
      'Old Millwatch used to guard the king’s road. The cellar beneath the northeastern courtyard still hides rare relics if you’re ready for a fight.',
    ];
  }
  return [
    'The frontier stretches unbroken from Mistfen Bog in the west to Old Millwatch in the east, with Cragspire Pass towering to the north and Sunken Causeway to the south.',
  ];
}

export function NpcDialogModal({
  npc,
  questProgress,
  isGamepad,
  onService,
  onAcceptQuest,
  onCompleteQuest,
  onClose,
}: NpcDialogModalProps) {
  const [customLines, setCustomLines] = useState<string[] | null>(null);
  const [selectedIdx, setSelectedIdx] = useState(0);

  const quest = useMemo(() => getQuestForNpc(npc.id), [npc.id]);
  const questStatus = quest ? getQuestStatus(questProgress, quest.id) : null;
  const serviceLabel = getServiceLabel(npc.role);

  const options = useMemo<DialogueOption[]>(() => {
    const list: DialogueOption[] = [];

    if (quest && questStatus === 'ready') {
      list.push({
        id: 'quest-complete',
        label: `✦ Turn in: ${quest.title} (${quest.rewardSummary})`,
        accent: 'quest',
        run: () => {
          onCompleteQuest(quest.id);
          setCustomLines(quest.completeLines);
        },
      });
    } else if (quest && questStatus === 'available') {
      list.push({
        id: 'quest-accept',
        label: `✦ Quest: ${quest.title} — "I can help with that."`,
        accent: 'quest',
        run: () => {
          onAcceptQuest(quest.id);
          setCustomLines(quest.acceptLines);
        },
      });
    } else if (quest && questStatus === 'active') {
      const curCount = questProgress[quest.id]?.count ?? 0;
      list.push({
        id: 'quest-progress',
        label: `◇ About "${quest.title}" (${curCount}/${quest.targetCount})`,
        accent: 'lore',
        run: () => setCustomLines(quest.progressLines),
      });
    }

    if (serviceLabel) {
      list.push({
        id: 'service',
        label: serviceLabel,
        accent: 'service',
        run: onService,
      });
    }

    list.push({
      id: 'lore',
      label: '"Tell me about the surrounding frontier."',
      accent: 'lore',
      run: () => setCustomLines(getFrontierLoreForNpc(npc)),
    });

    list.push({
      id: 'close',
      label: 'Farewell',
      accent: 'close',
      run: onClose,
    });

    return list;
  }, [npc, onAcceptQuest, onClose, onCompleteQuest, onService, quest, questProgress, questStatus, serviceLabel]);

  const safeIdx = Math.min(selectedIdx, Math.max(0, options.length - 1));
  const stateRef = useRef({ options, safeIdx, onClose });
  stateRef.current = { options, safeIdx, onClose };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        stateRef.current.onClose();
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        setSelectedIdx((i) => (i + 1) % stateRef.current.options.length);
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        setSelectedIdx(
          (i) => (i - 1 + stateRef.current.options.length) % stateRef.current.options.length,
        );
      } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        stateRef.current.options[stateRef.current.safeIdx]?.run();
      } else if (e.key >= '1' && e.key <= '4') {
        const idx = Number(e.key) - 1;
        if (stateRef.current.options[idx]) {
          e.preventDefault();
          stateRef.current.options[idx].run();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const handleNav = (ev: MenuNavEvents) => {
      if (ev.cancel || ev.toggleInventory) {
        stateRef.current.onClose();
      } else if (ev.down) {
        setSelectedIdx((i) => (i + 1) % stateRef.current.options.length);
      } else if (ev.up) {
        setSelectedIdx(
          (i) => (i - 1 + stateRef.current.options.length) % stateRef.current.options.length,
        );
      } else if (ev.confirm) {
        stateRef.current.options[stateRef.current.safeIdx]?.run();
      }
    };
    registerNpcNavHandler(handleNav);
    return () => registerNpcNavHandler(null);
  }, []);

  const displayedLines = customLines ?? npc.dialogue;

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="npc-dialog ornate-panel"
        role="dialog"
        aria-modal="true"
        aria-label={npc.name}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="npc-dialog-header">
          <div>
            <h2>{npc.name}</h2>
            <span className="npc-dialog-title">{npc.title}</span>
          </div>
          <button type="button" className="inv-close-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className="npc-dialog-body">
          {displayedLines.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </div>

        <div className="npc-choices-list">
          {options.map((opt, idx) => (
            <button
              key={opt.id}
              type="button"
              className={`npc-choice-btn accent-${opt.accent ?? 'lore'} ${
                idx === safeIdx ? 'is-selected' : ''
              }`}
              onMouseEnter={() => setSelectedIdx(idx)}
              onClick={opt.run}
            >
              <span className="npc-choice-num">{isGamepad ? (idx === safeIdx ? '▸' : '·') : `${idx + 1}.`}</span>
              <span className="npc-choice-label">{opt.label}</span>
              {idx === safeIdx && (
                <span className="btn-glyph">{isGamepad ? 'A' : 'Enter'}</span>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
