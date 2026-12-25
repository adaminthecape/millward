import { useEffect, useState } from 'react';

const TINY_SCREEN_QUERY = '(max-height: 750px), (max-width: 840px)';

function checkTinyScreen(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia(TINY_SCREEN_QUERY).matches;
  }
  return window.innerHeight <= 750 || window.innerWidth <= 840;
}

/**
 * Returns true on compact/tiny viewports (<= 750px tall or <= 840px wide,
 * where the full 3-column desktop modal would clip or scroll) so UI screens can
 * render a dedicated compact layout without altering full desktop views.
 */
export function useTinyScreen(): boolean {
  const [isTiny, setIsTiny] = useState<boolean>(() => checkTinyScreen());

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq =
      typeof window.matchMedia === 'function' ? window.matchMedia(TINY_SCREEN_QUERY) : null;
    const update = () => setIsTiny(checkTinyScreen());
    update();
    mq?.addEventListener?.('change', update);
    window.addEventListener('resize', update);
    return () => {
      mq?.removeEventListener?.('change', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  return isTiny;
}
