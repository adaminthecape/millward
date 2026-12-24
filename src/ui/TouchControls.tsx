import { useEffect, useRef, useState } from 'react';
import { touchInputBridge } from '../sim/input/inputManager';
import type { UiSnapshot } from '../sim/types';
import { SkillIcon } from './SkillIcon';

interface TouchControlsProps {
  snapshot: UiSnapshot;
}

const STICK_RADIUS = 46;

export function TouchControls({ snapshot }: TouchControlsProps) {
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [stickActive, setStickActive] = useState(false);
  const [primaryActive, setPrimaryActive] = useState(false);
  const stickPointerIdRef = useRef<number | null>(null);
  const stickCenterRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    return () => {
      touchInputBridge.moveX = 0;
      touchInputBridge.moveY = 0;
      touchInputBridge.primaryHeld = false;
      touchInputBridge.interactHeld = false;
    };
  }, []);

  const updateStickFromClient = (clientX: number, clientY: number) => {
    const dx = clientX - stickCenterRef.current.x;
    const dy = clientY - stickCenterRef.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(STICK_RADIUS, dist);
    const angle = Math.atan2(dy, dx);
    const ox = dist > 0 ? Math.cos(angle) * clamped : 0;
    const oy = dist > 0 ? Math.sin(angle) * clamped : 0;
    setKnobOffset({ x: ox, y: oy });

    const norm = clamped / STICK_RADIUS;
    if (norm < 0.14) {
      touchInputBridge.moveX = 0;
      touchInputBridge.moveY = 0;
    } else {
      touchInputBridge.moveX = (ox / STICK_RADIUS);
      touchInputBridge.moveY = (oy / STICK_RADIUS);
    }
  };

  const resetStick = () => {
    stickPointerIdRef.current = null;
    setStickActive(false);
    setKnobOffset({ x: 0, y: 0 });
    touchInputBridge.moveX = 0;
    touchInputBridge.moveY = 0;
  };

  const hasInteractTarget = Boolean(
    snapshot.nearLootLabel ||
      snapshot.nearChest ||
      snapshot.nearShrine ||
      snapshot.nearObelisk ||
      snapshot.nearWaypoint ||
      snapshot.nearResourceNode ||
      snapshot.nearInspectable ||
      snapshot.nearDungeonEntrance ||
      snapshot.nearNpc ||
      snapshot.nearStation ||
      snapshot.nearPortal,
  );

  const primarySkill = snapshot.skills.find((s) => s.slot === 'primary');
  const secondarySkill = snapshot.skills.find((s) => s.slot === 'secondary');
  const heavySkill = snapshot.skills.find((s) => s.slot === 'heavy');
  const dashSkill = snapshot.skills.find((s) => s.slot === 'dash');

  const renderSkillBtn = (
    skill: UiSnapshot['skills'][number] | undefined,
    extraClass: string,
    isPrimary = false,
  ) => {
    if (!skill) return null;
    const onCd = skill.remainingCooldown > 0.01;
    return (
      <button
        type="button"
        className={`touch-skill-btn ${extraClass} ${onCd ? 'on-cd' : ''} ${
          isPrimary && primaryActive ? 'is-held' : ''
        }`}
        style={{ '--skill-accent': skill.accentColor } as React.CSSProperties}
        aria-label={skill.name}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          touchInputBridge.active = true;
          if (isPrimary) {
            setPrimaryActive(true);
            touchInputBridge.primaryHeld = true;
          } else if (skill.slot === 'secondary') {
            touchInputBridge.secondaryJustPressed = true;
          } else if (skill.slot === 'heavy') {
            touchInputBridge.heavyJustPressed = true;
          } else if (skill.slot === 'dash') {
            touchInputBridge.dashJustPressed = true;
          }
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          if (isPrimary) {
            setPrimaryActive(false);
            touchInputBridge.primaryHeld = false;
          }
        }}
        onPointerCancel={(e) => {
          e.stopPropagation();
          if (isPrimary) {
            setPrimaryActive(false);
            touchInputBridge.primaryHeld = false;
          }
        }}
      >
        <SkillIcon skillId={skill.id} color={skill.accentColor} size={isPrimary ? 30 : 22} />
        {onCd && <span className="touch-cd-num">{skill.remainingCooldown.toFixed(1)}</span>}
      </button>
    );
  };

  return (
    <div className="touch-controls-layer" aria-label="Touch Controls">
      {/* Left Virtual Movement Thumbstick */}
      <div
        className={`touch-stick-zone ${stickActive ? 'active' : ''}`}
        onPointerDown={(e) => {
          e.stopPropagation();
          if (stickPointerIdRef.current !== null) return;
          stickPointerIdRef.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          const rect = e.currentTarget.getBoundingClientRect();
          stickCenterRef.current = {
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
          };
          touchInputBridge.active = true;
          setStickActive(true);
          updateStickFromClient(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (e.pointerId !== stickPointerIdRef.current) return;
          e.stopPropagation();
          updateStickFromClient(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (e.pointerId !== stickPointerIdRef.current) return;
          e.stopPropagation();
          resetStick();
        }}
        onPointerCancel={(e) => {
          if (e.pointerId !== stickPointerIdRef.current) return;
          e.stopPropagation();
          resetStick();
        }}
      >
        <div className="touch-stick-base">
          <div
            className="touch-stick-knob"
            style={{
              transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
            }}
          />
        </div>
      </div>

      {/* Right Ergonomic Skill & Interact Arc */}
      <div className="touch-action-pad">
        <button
          type="button"
          className={`touch-interact-btn ${hasInteractTarget ? 'has-target' : ''}`}
          aria-label="Loot or Interact"
          onPointerDown={(e) => {
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            touchInputBridge.active = true;
            touchInputBridge.interactJustPressed = true;
            touchInputBridge.interactHeld = true;
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            touchInputBridge.interactHeld = false;
          }}
          onPointerCancel={(e) => {
            e.stopPropagation();
            touchInputBridge.interactHeld = false;
          }}
        >
          <span>{hasInteractTarget ? '⚡' : '🖐'}</span>
        </button>

        {renderSkillBtn(dashSkill, 'slot-dash')}
        {renderSkillBtn(secondarySkill, 'slot-secondary')}
        {renderSkillBtn(heavySkill, 'slot-heavy')}
        {renderSkillBtn(primarySkill, 'slot-primary', true)}
      </div>
    </div>
  );
}
