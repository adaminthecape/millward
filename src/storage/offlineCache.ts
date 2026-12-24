export type OfflineCacheStatus = 'unsupported' | 'uncached' | 'cached';

const CACHE_PREFIX = 'millward-offline-';

export function isOfflineCacheSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'caches' in window &&
    window.isSecureContext
  );
}

export async function getOfflineCacheStatus(): Promise<OfflineCacheStatus> {
  if (!isOfflineCacheSupported()) return 'unsupported';
  try {
    const reg = await navigator.serviceWorker.getRegistration('./');
    if (!reg) return 'uncached';
    const keys = await caches.keys();
    return keys.some((k) => k.startsWith(CACHE_PREFIX)) ? 'cached' : 'uncached';
  } catch {
    return 'uncached';
  }
}

export async function enableOfflineCache(): Promise<boolean> {
  if (!isOfflineCacheSupported()) return false;
  try {
    const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
    await navigator.serviceWorker.ready;

    // Collect current origin JS/CSS assets already loaded in this session
    const urls = new Set<string>(['./', './index.html', './favicon.svg', './manifest.webmanifest']);
    if (typeof performance !== 'undefined' && performance.getEntriesByType) {
      for (const entry of performance.getEntriesByType('resource')) {
        if (entry.name.startsWith(window.location.origin)) {
          urls.add(entry.name);
        }
      }
    }

    const sw = reg.active || reg.waiting || reg.installing;
    sw?.postMessage({ type: 'CACHE_URLS', urls: Array.from(urls) });
    return true;
  } catch {
    return false;
  }
}

export async function clearOfflineCache(): Promise<void> {
  if (!isOfflineCacheSupported()) return;
  try {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map((r) => r.unregister()));
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX)).map((k) => caches.delete(k)));
  } catch {
    // Ignore cleanup errors
  }
}
