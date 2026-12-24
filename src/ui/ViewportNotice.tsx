import { useEffect, useState } from 'react';

function isPortraitTouchViewport(): boolean {
  if (typeof window === 'undefined') return false;
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return coarsePointer && window.innerHeight > window.innerWidth;
}

export function ViewportNotice() {
  const [visible, setVisible] = useState<boolean>(() => isPortraitTouchViewport());
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const onResize = () => setVisible(isPortraitTouchViewport());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  if (!visible || dismissed) return null;

  return (
    <div className="viewport-notice ornate-panel" role="status">
      <span>
        <strong>Rotate to Landscape:</strong> Millward plays best sideways with the virtual
        thumbstick and skill buttons.
      </span>
      <button type="button" className="hud-small-btn" onClick={() => setDismissed(true)}>
        Dismiss
      </button>
    </div>
  );
}
