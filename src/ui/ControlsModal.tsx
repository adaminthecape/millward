import { useEffect } from 'react';

interface ControlsModalProps {
  isGamepad: boolean;
  onClose: () => void;
}

const CONTROL_ROWS: Array<{ action: string; mk: string; pad: string }> = [
  { action: 'Move', mk: 'Click / Hold or WASD', pad: 'Left Stick' },
  { action: 'Primary Skill', mk: 'Q or Left Click', pad: 'X' },
  { action: 'Secondary Skill', mk: 'W', pad: 'Y' },
  { action: 'Heavy Skill', mk: 'E', pad: 'RB' },
  { action: 'Dash / Movement Skill', mk: 'Space', pad: 'B' },
  { action: 'Interact / Loot / Open Chest', mk: 'F (or Click)', pad: 'A' },
  { action: 'Enter Area Exit Portal', mk: 'G (or Hold F)', pad: 'Hold A' },
  { action: 'Bag & Gear Dock', mk: 'I (live / non-pausing)', pad: 'Menu (pauses combat)' },
  { action: 'Quick Options Menu', mk: 'Click Options (bottom-left)', pad: 'LT' },
  { action: 'Switch Dock Tab', mk: 'Click Bag / Gear', pad: 'LB / RB' },
  { action: 'World Map', mk: 'M', pad: '—' },
  { action: 'Camera Zoom', mk: 'Mouse Wheel / + / -', pad: '—' },
  { action: 'Controls Help', mk: 'H or ?', pad: '—' },
  { action: 'Close Modal / Cancel', mk: 'Esc', pad: 'B' },
];

export function ControlsModal({ isGamepad, onClose }: ControlsModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyH' || e.key === '?') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  return (
    <div
      className="stats-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="controls-modal-title"
      onClick={onClose}
    >
      <div className="controls-modal ornate-panel" onClick={(e) => e.stopPropagation()}>
        <header className="controls-modal-header">
          <div>
            <p className="eyebrow">REFERENCE</p>
            <h2 id="controls-modal-title">Controls & Shortcuts</h2>
          </div>
          <button type="button" className="hud-small-btn" onClick={onClose}>
            Close ({isGamepad ? 'B' : 'Esc'})
          </button>
        </header>

        <div className="controls-table-wrap">
          <table className="controls-table">
            <thead>
              <tr>
                <th>Action</th>
                <th>Mouse & Keyboard</th>
                <th>Xbox / Gamepad</th>
              </tr>
            </thead>
            <tbody>
              {CONTROL_ROWS.map((row) => (
                <tr key={row.action}>
                  <td>{row.action}</td>
                  <td>
                    <kbd>{row.mk}</kbd>
                  </td>
                  <td>
                    <kbd>{row.pad}</kbd>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <footer className="controls-modal-footer">
          <span>
            Gameplay pauses automatically while modals are open or if you switch browser tabs.
          </span>
        </footer>
      </div>
    </div>
  );
}
