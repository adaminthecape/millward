import type { AnimTrigger, EntityAnimName } from '../sim/types';

export interface AnimPose {
  offsetX: number;
  offsetY: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  alpha: number;
}

export interface EntityAnimState {
  loopTime: number;
  oneShotClip: EntityAnimName | null;
  oneShotTime: number;
  oneShotDuration: number;
  lastSeq: number;
  phaseOffset: number;
}

export interface AnimEvalParams {
  moving: boolean;
  windupProgress?: number | null;
  chilled?: boolean;
  trigger?: AnimTrigger;
  strideSpeed?: number;
}

interface OneShotClipDef {
  duration: number;
  priority: number;
  eval: (p: number) => AnimPose;
}

const NEUTRAL_POSE: AnimPose = {
  offsetX: 0,
  offsetY: 0,
  scaleX: 1,
  scaleY: 1,
  rotation: 0,
  alpha: 1,
};

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Shared stable of 10 reusable rig animations for any entity (player, enemies, wildlife).
 * Operates purely in local rig space around the bottom-center foot anchor (0.5, 0.875).
 */
const ONE_SHOT_CLIPS: Partial<Record<EntityAnimName, OneShotClipDef>> = {
  attack_lunge: {
    duration: 0.2,
    priority: 2,
    eval: (p) => {
      // Crisp forward step + subtle recoil, no exaggerated hip tilt
      const punch = p < 0.25 ? p / 0.25 : 1 - easeOutCubic((p - 0.25) / 0.75);
      return {
        offsetX: 4.5 * punch,
        offsetY: -2.0 * punch,
        scaleX: 1 + 0.06 * punch,
        scaleY: 1 - 0.04 * punch,
        rotation: 0.08 * punch,
        alpha: 1,
      };
    },
  },
  cast: {
    duration: 0.32,
    priority: 2,
    eval: (p) => {
      const arc = Math.sin(p * Math.PI);
      const flourish = p < 0.4 ? -0.14 * (p / 0.4) : 0.18 * Math.sin(((p - 0.4) / 0.6) * Math.PI);
      return {
        offsetX: 0,
        offsetY: -6 * arc,
        scaleX: 1 - 0.1 * arc,
        scaleY: 1 + 0.16 * arc,
        rotation: flourish,
        alpha: 1,
      };
    },
  },
  dash: {
    duration: 0.24,
    priority: 3,
    eval: (p) => {
      const streak = 1 - easeOutCubic(p);
      return {
        offsetX: 6 * streak,
        offsetY: -2 * Math.sin(p * Math.PI),
        scaleX: 1 + 0.24 * streak,
        scaleY: 1 - 0.18 * streak,
        rotation: 0.32 * streak,
        alpha: 1,
      };
    },
  },
  hit_stagger: {
    duration: 0.18,
    priority: 1,
    eval: (p) => {
      const snap = 1 - easeOutCubic(p);
      return {
        offsetX: -4.5 * snap,
        offsetY: 0,
        scaleX: 1 + 0.12 * snap,
        scaleY: 1 - 0.12 * snap,
        rotation: -0.22 * snap,
        alpha: 1,
      };
    },
  },
  knockback: {
    duration: 0.28,
    priority: 3,
    eval: (p) => {
      const arc = Math.sin(p * Math.PI);
      const decay = 1 - p;
      return {
        offsetX: -6 * decay,
        offsetY: -8 * arc,
        scaleX: 1 + 0.08 * arc,
        scaleY: 1 - 0.08 * arc,
        rotation: -0.34 * decay,
        alpha: 1,
      };
    },
  },
  spawn: {
    duration: 0.3,
    priority: 2,
    eval: (p) => {
      const e = easeOutCubic(p);
      const overshoot = Math.sin(p * Math.PI) * 0.12;
      return {
        offsetX: 0,
        offsetY: (1 - e) * 6,
        scaleX: 1.25 - 0.25 * e - overshoot * 0.5,
        scaleY: 0.25 + 0.75 * e + overshoot,
        rotation: 0,
        alpha: Math.min(1, p * 2.2),
      };
    },
  },
  death: {
    duration: 0.42,
    priority: 10,
    eval: (p) => {
      const e = easeOutCubic(p);
      return {
        offsetX: -4 * e,
        offsetY: 6 * e,
        scaleX: 1 + 0.12 * e,
        scaleY: 1 - 0.35 * e,
        rotation: -1.35 * e,
        alpha: Math.max(0, 1 - Math.pow(p, 1.3)),
      };
    },
  },
};

export function createEntityAnimState(phaseOffset = 0, playSpawn = false): EntityAnimState {
  const spawnDef = ONE_SHOT_CLIPS.spawn!;
  return {
    loopTime: phaseOffset,
    oneShotClip: playSpawn ? 'spawn' : null,
    oneShotTime: 0,
    oneShotDuration: playSpawn ? spawnDef.duration : 0,
    lastSeq: 0,
    phaseOffset,
  };
}

export function triggerOneShotAnim(state: EntityAnimState, clip: EntityAnimName): void {
  const def = ONE_SHOT_CLIPS[clip];
  if (!def) return;
  const activePriority = state.oneShotClip ? (ONE_SHOT_CLIPS[state.oneShotClip]?.priority ?? 0) : 0;
  if (state.oneShotClip && def.priority < activePriority) {
    return;
  }
  state.oneShotClip = clip;
  state.oneShotTime = 0;
  state.oneShotDuration = def.duration;
}

function evalIdlePose(t: number): AnimPose {
  const breath = Math.sin(t * 2.6);
  return {
    offsetX: 0,
    offsetY: -0.6 * Math.max(0, breath),
    scaleX: 1 - breath * 0.015,
    scaleY: 1 + breath * 0.024,
    rotation: 0,
    alpha: 1,
  };
}

function evalWalkPose(t: number, strideSpeed: number): AnimPose {
  const phase = t * strideSpeed;
  const bob = Math.abs(Math.sin(phase));
  const squash = Math.cos(phase * 2) * 0.04;
  return {
    offsetX: 0,
    offsetY: -bob * 3.4,
    scaleX: 1 - squash * 0.7,
    scaleY: 1 + squash,
    rotation: Math.sin(phase) * 0.05,
    alpha: 1,
  };
}

function evalWindupPose(t: number, progress: number): AnimPose {
  const p = Math.max(0, Math.min(1, progress));
  const tremor = p > 0.55 ? Math.sin(t * 48) * 0.03 * p : 0;
  return {
    offsetX: -3.5 * p,
    offsetY: 1.5 * p,
    scaleX: 1 + 0.12 * p,
    scaleY: 1 - 0.14 * p,
    rotation: -0.18 * p + tremor,
    alpha: 1,
  };
}

/**
 * Advances the entity's animation state by `dt` (scaled by chill status if active)
 * and returns the resulting local rig pose.
 */
export function updateEntityAnim(
  state: EntityAnimState,
  dt: number,
  params: AnimEvalParams,
): AnimPose {
  const speedMult = params.chilled ? 0.55 : 1.0;
  const scaledDt = dt * speedMult;
  state.loopTime += scaledDt;

  if (params.trigger && params.trigger.seq !== state.lastSeq) {
    state.lastSeq = params.trigger.seq;
    triggerOneShotAnim(state, params.trigger.clip);
  }

  // One-shot clips take precedence over continuous locomotion/idle
  if (state.oneShotClip) {
    state.oneShotTime += scaledDt;
    const def = ONE_SHOT_CLIPS[state.oneShotClip];
    if (!def || state.oneShotTime >= state.oneShotDuration) {
      // Hold final frame for death; otherwise return to base locomotion
      if (state.oneShotClip === 'death' && def) {
        return def.eval(1);
      }
      state.oneShotClip = null;
      state.oneShotTime = 0;
      state.oneShotDuration = 0;
    } else {
      const p = Math.max(0, Math.min(1, state.oneShotTime / state.oneShotDuration));
      return def.eval(p);
    }
  }

  if (params.windupProgress !== null && params.windupProgress !== undefined) {
    return evalWindupPose(state.loopTime, params.windupProgress);
  }

  if (params.moving) {
    return evalWalkPose(state.loopTime, params.strideSpeed ?? 12.5);
  }

  return evalIdlePose(state.loopTime);
}

export { NEUTRAL_POSE };
