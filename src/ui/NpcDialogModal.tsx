import { useEffect, useRef } from 'react';
import type { MenuNavEvents } from '../sim/input/inputManager';
import type { WorldNpc } from '../sim/types';
import { registerNpcNavHandler } from './store';

interface NpcDialogModalProps {
  npc: WorldNpc;
  isGamepad: boolean;
  onService: () => void;
  onClose: () => void;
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

export function NpcDialogModal({
  npc,
  isGamepad,
  onService,
  onClose,
}: NpcDialogModalProps) {
  const serviceLabel = getServiceLabel(npc.role);
  const stateRef = useRef({ onService, onClose, hasService: Boolean(serviceLabel) });
  stateRef.current = { onService, onClose, hasService: Boolean(serviceLabel) };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        stateRef.current.onClose();
      } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        if (stateRef.current.hasService) stateRef.current.onService();
        else stateRef.current.onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const handleNav = (ev: MenuNavEvents) => {
      if (ev.cancel || ev.toggleInventory) {
        stateRef.current.onClose();
      } else if (ev.confirm) {
        if (stateRef.current.hasService) stateRef.current.onService();
        else stateRef.current.onClose();
      }
    };
    registerNpcNavHandler(handleNav);
    return () => registerNpcNavHandler(null);
  }, []);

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
          {npc.dialogue.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </div>

        <div className="npc-dialog-actions">
          {serviceLabel && (
            <button type="button" className="primary-btn" onClick={onService}>
              {serviceLabel}
              <span className="btn-glyph">{isGamepad ? 'A' : 'Enter'}</span>
            </button>
          )}
          <button type="button" className="secondary-btn" onClick={onClose}>
            Farewell
            <span className="btn-glyph">{isGamepad ? 'B' : 'Esc'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
