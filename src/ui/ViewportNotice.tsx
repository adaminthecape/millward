import { useEffect, useState } from 'react';

function isSmallOrTouchViewport(): boolean {
  if (typeof window === 'undefined') return false;
  const narrow = window.innerWidth <= 820;
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return narrow || coarsePointer;
}

export function ViewportNotice() {
  const [visible, setVisible] = useState<boolean>(() => isSmallOrTouchViewport());
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const onResize = () => setVisible(isSmallOrTouchViewport());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  if (!visible || dismissed) return null;

  return (
    <div className="viewport-notice ornate-panel" role="status">
      <span>
        <strong>Desktop or Controller Recommended:</strong> Millward is built for Mouse & Keyboard
        or a connected Xbox/handheld gamepad.
      </span>
      <button type="button" className="hud-small-btn" onClick={() => setDismissed(true)}>
        Dismiss
      </button>
    </div>
  );
}
