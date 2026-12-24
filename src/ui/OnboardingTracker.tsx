import { useState } from 'react';
import type { OnboardingProgress } from '../sim/types';

interface OnboardingTrackerProps {
  onboarding: OnboardingProgress;
  isGamepad: boolean;
  onDismiss: () => void;
}

interface TrackerStepDef {
  key: keyof OnboardingProgress['steps'];
  title: string;
  hint: string;
  done: boolean;
}

export function OnboardingTracker({
  onboarding,
  isGamepad,
  onDismiss,
}: OnboardingTrackerProps) {
  const [collapsed, setCollapsed] = useState(false);

  if (onboarding.trackerDismissed) return null;

  const steps: TrackerStepDef[] = [
    {
      key: 'castSkill',
      title: 'Attack & Auto-Fire',
      hint: isGamepad
        ? 'Hold X to auto-fire your primary skill, or press B to dash'
        : 'Hold Q or RMB to auto-fire your primary skill, or Space to dash',
      done: onboarding.steps.castSkill,
    },
    {
      key: 'slayAndLoot',
      title: 'Slay a Foe & Pick Up Loot',
      hint: isGamepad
        ? 'Defeat an enemy and press A near dropped gear'
        : 'Defeat an enemy and press F (or click) dropped gear',
      done: onboarding.steps.slayAndLoot,
    },
    {
      key: 'equipGear',
      title: 'Equip an Upgrade',
      hint: isGamepad
        ? 'Press Menu to focus Bag, then A to equip a green ▲ item'
        : 'Open Bag (I) on the right dock and click a green ▲ item',
      done: onboarding.steps.equipGear,
    },
    {
      key: 'craftOrSalvage',
      title: 'Craft or Salvage Gear',
      hint: 'Click a currency orb in your Pouch to craft, or toggle Salvage Mode',
      done: onboarding.steps.craftOrSalvage,
    },
    {
      key: 'enterFrontier',
      title: 'Reach the Exit Portal',
      hint: isGamepad
        ? 'Follow the purple portal on the minimap and press A to clear Stage 1'
        : 'Follow the purple portal on the minimap and press F to clear Stage 1',
      done: onboarding.steps.enterFrontier,
    },
  ];

  const completedCount = steps.filter((s) => s.done).length;
  const allDone = completedCount === steps.length;
  const activeStepKey = steps.find((s) => !s.done)?.key ?? null;

  return (
    <div className={`onboarding-tracker ornate-panel ${allDone ? 'all-done' : ''}`}>
      <div className="onboarding-header">
        <button
          type="button"
          className="onboarding-toggle-btn"
          onClick={() => setCollapsed((c) => !c)}
          aria-expanded={!collapsed}
        >
          <span className="onboarding-caret">{collapsed ? '▸' : '▾'}</span>
          <span className="onboarding-title">
            {allDone ? 'FIRST STEPS COMPLETE' : `FIRST STEPS (${completedCount}/${steps.length})`}
          </span>
        </button>
        <button
          type="button"
          className="onboarding-dismiss-btn"
          onClick={onDismiss}
          title="Hide guide"
          aria-label="Hide first steps guide"
        >
          ✕
        </button>
      </div>

      {!collapsed && (
        <>
          <ul className="onboarding-list">
            {steps.map((step) => {
              const isActive = step.key === activeStepKey;
              return (
                <li
                  key={step.key}
                  className={`onboarding-step ${step.done ? 'done' : isActive ? 'active' : ''}`}
                >
                  <span className="onboarding-check" aria-hidden="true">
                    {step.done ? '✓' : isActive ? '◆' : '○'}
                  </span>
                  <div className="onboarding-step-copy">
                    <span className="onboarding-step-title">{step.title}</span>
                    {isActive && <span className="onboarding-step-hint">{step.hint}</span>}
                  </div>
                </li>
              );
            })}
          </ul>
          {allDone && (
            <div className="onboarding-complete-footer">
              <span>You&apos;ve mastered the basics of Millward.</span>
              <button type="button" className="hud-small-btn accent-btn" onClick={onDismiss}>
                Dismiss
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
