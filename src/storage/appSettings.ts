export type ResolutionScaleSetting = 'native' | '1x' | '0.75x';
export type TerrainDetailSetting = 'base' | 'rounded' | 'full';
export type CombatParticlesSetting = 'full' | 'reduced' | 'off';
export type FpsCapSetting = 'uncapped' | '60' | '30';
export type TouchControlsSetting = 'auto' | 'on' | 'off';

export interface AppSettings {
  // Graphics & Performance
  resolutionScale: ResolutionScaleSetting;
  terrainDetail: TerrainDetailSetting;
  ambientLighting: boolean;
  ambientParticles: boolean;
  combatParticles: CombatParticlesSetting;
  screenShake: boolean;
  floatingDamageNumbers: boolean;
  showFpsCounter: boolean;
  fpsCap: FpsCapSetting;

  // Audio
  soundEnabled: boolean;
  masterVolume: number; // 0..100

  // Gameplay & Interface
  autoPauseOnBlur: boolean;
  showControlHints: boolean;
  touchControls: TouchControlsSetting;
  globalDropRate: number; // 0.25 .. 4.00 in 0.25 steps
  currencyDropRate: number; // 0.25 .. 4.00 in 0.25 steps
  difficultyMult: number; // 0.25 .. 4.00 in 0.25 steps
}

const SETTINGS_STORAGE_KEY = 'millward-app-settings-v1';

export const DEFAULT_APP_SETTINGS: AppSettings = {
  resolutionScale: 'native',
  terrainDetail: 'full',
  ambientLighting: true,
  ambientParticles: true,
  combatParticles: 'full',
  screenShake: true,
  floatingDamageNumbers: true,
  showFpsCounter: false,
  fpsCap: 'uncapped',
  soundEnabled: true,
  masterVolume: 80,
  autoPauseOnBlur: true,
  showControlHints: true,
  touchControls: 'auto',
  globalDropRate: 1,
  currencyDropRate: 1,
  difficultyMult: 1,
};

export const LOW_SPEC_GRAPHICS_PRESET: Partial<AppSettings> = {
  resolutionScale: '0.75x',
  terrainDetail: 'base',
  ambientLighting: false,
  ambientParticles: false,
  combatParticles: 'reduced',
  screenShake: false,
  floatingDamageNumbers: true,
  fpsCap: '30',
};

export const HIGH_QUALITY_GRAPHICS_PRESET: Partial<AppSettings> = {
  resolutionScale: 'native',
  terrainDetail: 'full',
  ambientLighting: true,
  ambientParticles: true,
  combatParticles: 'full',
  screenShake: true,
  floatingDamageNumbers: true,
  showFpsCounter: false,
  fpsCap: 'uncapped',
};

function sanitizeDropRate(val: unknown, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(0.25, Math.min(4, Math.round(val * 4) / 4));
}

function sanitizeSettings(raw: unknown): AppSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_APP_SETTINGS };
  const r = raw as Record<string, unknown>;
  return {
    resolutionScale:
      r.resolutionScale === 'native' || r.resolutionScale === '1x' || r.resolutionScale === '0.75x'
        ? r.resolutionScale
        : DEFAULT_APP_SETTINGS.resolutionScale,
    terrainDetail:
      r.terrainDetail === 'base' || r.terrainDetail === 'rounded' || r.terrainDetail === 'full'
        ? r.terrainDetail
        : DEFAULT_APP_SETTINGS.terrainDetail,
    ambientLighting:
      typeof r.ambientLighting === 'boolean'
        ? r.ambientLighting
        : DEFAULT_APP_SETTINGS.ambientLighting,
    ambientParticles:
      typeof r.ambientParticles === 'boolean'
        ? r.ambientParticles
        : DEFAULT_APP_SETTINGS.ambientParticles,
    combatParticles:
      r.combatParticles === 'full' || r.combatParticles === 'reduced' || r.combatParticles === 'off'
        ? r.combatParticles
        : DEFAULT_APP_SETTINGS.combatParticles,
    screenShake:
      typeof r.screenShake === 'boolean' ? r.screenShake : DEFAULT_APP_SETTINGS.screenShake,
    floatingDamageNumbers:
      typeof r.floatingDamageNumbers === 'boolean'
        ? r.floatingDamageNumbers
        : DEFAULT_APP_SETTINGS.floatingDamageNumbers,
    showFpsCounter:
      typeof r.showFpsCounter === 'boolean'
        ? r.showFpsCounter
        : DEFAULT_APP_SETTINGS.showFpsCounter,
    fpsCap:
      r.fpsCap === 'uncapped' || r.fpsCap === '60' || r.fpsCap === '30'
        ? r.fpsCap
        : DEFAULT_APP_SETTINGS.fpsCap,
    soundEnabled:
      typeof r.soundEnabled === 'boolean' ? r.soundEnabled : DEFAULT_APP_SETTINGS.soundEnabled,
    masterVolume:
      typeof r.masterVolume === 'number' && Number.isFinite(r.masterVolume)
        ? Math.max(0, Math.min(100, Math.round(r.masterVolume)))
        : DEFAULT_APP_SETTINGS.masterVolume,
    autoPauseOnBlur:
      typeof r.autoPauseOnBlur === 'boolean'
        ? r.autoPauseOnBlur
        : DEFAULT_APP_SETTINGS.autoPauseOnBlur,
    showControlHints:
      typeof r.showControlHints === 'boolean'
        ? r.showControlHints
        : DEFAULT_APP_SETTINGS.showControlHints,
    touchControls:
      r.touchControls === 'auto' || r.touchControls === 'on' || r.touchControls === 'off'
        ? r.touchControls
        : DEFAULT_APP_SETTINGS.touchControls,
    globalDropRate: sanitizeDropRate(r.globalDropRate, DEFAULT_APP_SETTINGS.globalDropRate),
    currencyDropRate: sanitizeDropRate(r.currencyDropRate, DEFAULT_APP_SETTINGS.currencyDropRate),
    difficultyMult: sanitizeDropRate(r.difficultyMult, DEFAULT_APP_SETTINGS.difficultyMult),
  };
}

function isCoarseTouchDevice(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(pointer: coarse)').matches;
}

export function loadAppSettings(): AppSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_APP_SETTINGS };
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return isCoarseTouchDevice()
        ? { ...DEFAULT_APP_SETTINGS, ...LOW_SPEC_GRAPHICS_PRESET }
        : { ...DEFAULT_APP_SETTINGS };
    }
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return isCoarseTouchDevice()
      ? { ...DEFAULT_APP_SETTINGS, ...LOW_SPEC_GRAPHICS_PRESET }
      : { ...DEFAULT_APP_SETTINGS };
  }
}

export function saveAppSettings(settings: AppSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota / private-browsing errors
  }
}

export function clearAppSettingsStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SETTINGS_STORAGE_KEY);
  } catch {
    // Ignore
  }
}
