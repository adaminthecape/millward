import type { InputIntent, InputMode, SkillSlotKey, Vec2 } from '../types';
import { screenDirToTileDir } from '../world/iso';

const STICK_DEADZONE = 0.16;

export type ScreenToTileFn = (clientX: number, clientY: number) => Vec2 | null;

export interface MenuNavEvents {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  confirm: boolean;
  cancel: boolean;
  actionX: boolean;
  actionY: boolean;
  lb: boolean;
  rb: boolean;
  toggleInventory: boolean;
}

export const touchInputBridge = {
  moveX: 0,
  moveY: 0,
  primaryHeld: false,
  secondaryJustPressed: false,
  heavyJustPressed: false,
  dashJustPressed: false,
  interactJustPressed: false,
  interactHeld: false,
  active: false,
};

/**
 * Unified Input Intent Layer:
 * Polls Mouse, Keyboard, Touch, and HTML5 Gamepad API every frame and auto-switches HUD glyphs.
 */
export class InputManager {
  private mode: InputMode = 'keyboard';
  private keysDown = new Set<string>();
  private keysJustPressed = new Set<string>();

  private mouseLeftDown = false;
  private mouseLeftJustPressed = false;
  private mouseRightDown = false;
  private mouseRightJustPressed = false;
  private mouseClientPos: Vec2 | null = null;
  private wheelZoomSteps = 0;

  private prevGamepadButtons: boolean[] = [];
  private navRepeatTimer = 0;
  private lastNavDir: 'left' | 'right' | 'up' | 'down' | null = null;

  private canvas: HTMLCanvasElement | null = null;
  private screenToTile: ScreenToTileFn = () => null;

  private onKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      e.preventDefault();
    }
    if (!this.keysDown.has(code)) {
      this.keysJustPressed.add(code);
    }
    this.keysDown.add(code);
    touchInputBridge.active = false;
    this.mode = 'keyboard';
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keysDown.delete(e.code);
  };

  private syncMouseButtons(buttons: number): void {
    const leftDown = (buttons & 1) !== 0;
    const rightDown = (buttons & 2) !== 0;
    if (leftDown && !this.mouseLeftDown) {
      this.mouseLeftJustPressed = true;
    }
    if (rightDown && !this.mouseRightDown) {
      this.mouseRightJustPressed = true;
    }
    this.mouseLeftDown = leftDown;
    this.mouseRightDown = rightDown;
  }

  private onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'touch') {
      touchInputBridge.active = true;
      this.mouseClientPos = null;
      this.mouseLeftDown = false;
      this.mouseRightDown = false;
      return;
    }
    touchInputBridge.active = false;
    this.syncMouseButtons(e.buttons);
    this.mouseClientPos = { x: e.clientX, y: e.clientY };
    this.mode = 'keyboard';
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    this.syncMouseButtons(e.buttons);
  };

  private onPointerMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    this.syncMouseButtons(e.buttons);
    this.mouseClientPos = { x: e.clientX, y: e.clientY };
  };

  private onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private onWheel = (e: WheelEvent) => {
    if (e.deltaY === 0) return;
    e.preventDefault();
    this.wheelZoomSteps += e.deltaY < 0 ? 1 : -1;
    this.mode = 'keyboard';
  };

  private onBlur = () => {
    this.keysDown.clear();
    this.mouseLeftDown = false;
    this.mouseRightDown = false;
  };

  attach(canvas: HTMLCanvasElement, screenToTile: ScreenToTileFn): void {
    this.detach();
    this.canvas = canvas;
    this.screenToTile = screenToTile;

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('blur', this.onBlur);

    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('contextmenu', this.onContextMenu);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
  }

  detach(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('blur', this.onBlur);

    if (this.canvas) {
      this.canvas.removeEventListener('pointerdown', this.onPointerDown);
      this.canvas.removeEventListener('pointermove', this.onPointerMove);
      this.canvas.removeEventListener('contextmenu', this.onContextMenu);
      this.canvas.removeEventListener('wheel', this.onWheel);
      this.canvas = null;
    }
  }

  getMode(): InputMode {
    return this.mode;
  }

  private getActiveGamepad(): Gamepad | null {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    for (const pad of pads) {
      if (pad && pad.connected) return pad;
    }
    return null;
  }

  private applyDeadzone(x: number, y: number): Vec2 {
    const mag = Math.hypot(x, y);
    if (mag < STICK_DEADZONE) return { x: 0, y: 0 };
    const scaled = (mag - STICK_DEADZONE) / (1 - STICK_DEADZONE);
    const clamped = Math.min(1, scaled);
    return {
      x: (x / mag) * clamped,
      y: (y / mag) * clamped,
    };
  }

  private isPadButtonJustPressed(pad: Gamepad, idx: number): boolean {
    const pressed = Boolean(pad.buttons[idx]?.pressed);
    const wasPressed = Boolean(this.prevGamepadButtons[idx]);
    return pressed && !wasPressed;
  }

  private updatePrevGamepadButtons(pad: Gamepad | null): void {
    if (!pad) {
      this.prevGamepadButtons = [];
      return;
    }
    this.prevGamepadButtons = pad.buttons.map((b) => b.pressed);
  }

  /** Poll gameplay input intent for the current frame */
  pollGameplay(): InputIntent {
    const pad = this.getActiveGamepad();
    let moveVector: Vec2 = { x: 0, y: 0 };
    let aimStickVector: Vec2 | null = null;

    const skillsPressed: Record<SkillSlotKey, boolean> = {
      primary:
        this.keysDown.has('KeyQ') ||
        this.keysJustPressed.has('KeyQ') ||
        this.mouseRightDown ||
        this.mouseRightJustPressed,
      secondary: this.keysJustPressed.has('KeyW'),
      heavy: this.keysJustPressed.has('KeyE'),
      dash: this.keysJustPressed.has('Space'),
    };

    let interactPressed = this.keysJustPressed.has('KeyF');
    let interactHeld = this.keysDown.has('KeyF');
    const portalEnterPressed = this.keysJustPressed.has('KeyG');
    let returnToSanctuaryPressed = this.keysJustPressed.has('KeyT');
    let toggleInventoryPressed =
      this.keysJustPressed.has('KeyI') || this.keysJustPressed.has('Tab');
    let toggleMinimapPressed = this.keysJustPressed.has('KeyM');
    let toggleOptionsMenuPressed = false;
    let zoomDelta = this.wheelZoomSteps;
    if (this.keysJustPressed.has('Equal') || this.keysJustPressed.has('NumpadAdd')) {
      zoomDelta += 1;
    }
    if (this.keysJustPressed.has('Minus') || this.keysJustPressed.has('NumpadSubtract')) {
      zoomDelta -= 1;
    }
    const zoomReset =
      this.keysJustPressed.has('Digit0') || this.keysJustPressed.has('Numpad0');

    // Merge Virtual Touch Controls (Thumbstick + Action Pad)
    if (touchInputBridge.moveX !== 0 || touchInputBridge.moveY !== 0) {
      moveVector = screenDirToTileDir(touchInputBridge.moveX, touchInputBridge.moveY);
    }
    if (touchInputBridge.primaryHeld) {
      skillsPressed.primary = true;
    }
    if (touchInputBridge.secondaryJustPressed) {
      skillsPressed.secondary = true;
      touchInputBridge.secondaryJustPressed = false;
    }
    if (touchInputBridge.heavyJustPressed) {
      skillsPressed.heavy = true;
      touchInputBridge.heavyJustPressed = false;
    }
    if (touchInputBridge.dashJustPressed) {
      skillsPressed.dash = true;
      touchInputBridge.dashJustPressed = false;
    }
    if (touchInputBridge.interactJustPressed) {
      interactPressed = true;
      touchInputBridge.interactJustPressed = false;
    }
    if (touchInputBridge.interactHeld) {
      interactHeld = true;
    }

    if (pad) {
      const ls = this.applyDeadzone(pad.axes[0] ?? 0, pad.axes[1] ?? 0);
      const rs = this.applyDeadzone(pad.axes[2] ?? 0, pad.axes[3] ?? 0);

      const anyBtn = pad.buttons.some((b) => b.pressed);
      if (ls.x !== 0 || ls.y !== 0 || rs.x !== 0 || rs.y !== 0 || anyBtn) {
        this.mode = 'gamepad';
      }

      if (ls.x !== 0 || ls.y !== 0) {
        moveVector = screenDirToTileDir(ls.x, ls.y);
      }
      if (rs.x !== 0 || rs.y !== 0) {
        aimStickVector = screenDirToTileDir(rs.x, rs.y);
      }

      // Standard Xbox layout: A=0, B=1, X=2, Y=3, LB=4, RB=5, LT=6, RT=7, View=8, Menu=9
      if (Boolean(pad.buttons[2]?.pressed) || Boolean(pad.buttons[7]?.pressed)) {
        skillsPressed.primary = true;
      }
      if (this.isPadButtonJustPressed(pad, 3)) {
        skillsPressed.secondary = true;
      }
      if (this.isPadButtonJustPressed(pad, 5)) {
        skillsPressed.heavy = true;
      }
      if (this.isPadButtonJustPressed(pad, 1)) {
        skillsPressed.dash = true;
      }
      if (this.isPadButtonJustPressed(pad, 0)) {
        interactPressed = true;
      }
      if (Boolean(pad.buttons[0]?.pressed)) {
        interactHeld = true;
      }
      if (this.isPadButtonJustPressed(pad, 4)) {
        returnToSanctuaryPressed = true;
      }
      if (this.isPadButtonJustPressed(pad, 9)) {
        toggleInventoryPressed = true;
      }
      if (this.isPadButtonJustPressed(pad, 6)) {
        toggleOptionsMenuPressed = true;
      }
      if (this.isPadButtonJustPressed(pad, 8)) {
        toggleMinimapPressed = true;
      }
      // D-Pad Up (12) = Zoom In, D-Pad Down (13) = Zoom Out
      if (this.isPadButtonJustPressed(pad, 12)) {
        zoomDelta += 1;
      }
      if (this.isPadButtonJustPressed(pad, 13)) {
        zoomDelta -= 1;
      }
    }

    const mouseWorldPos =
      !touchInputBridge.active && this.mouseClientPos
        ? this.screenToTile(this.mouseClientPos.x, this.mouseClientPos.y)
        : null;

    const standStill = this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight');

    const clickMoveWorldPos =
      this.mouseLeftDown && !standStill && mouseWorldPos ? mouseWorldPos : null;

    const intent: InputIntent = {
      mode: this.mode,
      gamepadConnected: Boolean(pad),
      gamepadName: pad ? pad.id : null,
      moveVector,
      clickMoveWorldPos,
      clickMoveJustPressed: this.mouseLeftJustPressed && !standStill,
      aimStickVector,
      mouseWorldPos,
      touchActive: touchInputBridge.active,
      standStill,
      skillsPressed,
      interactPressed,
      interactHeld,
      portalEnterPressed,
      returnToSanctuaryPressed,
      toggleInventoryPressed,
      toggleMinimapPressed,
      toggleOptionsMenuPressed,
      zoomDelta,
      zoomReset,
    };

    // Reset edge-triggered states
    this.keysJustPressed.clear();
    this.mouseLeftJustPressed = false;
    this.mouseRightJustPressed = false;
    this.wheelZoomSteps = 0;
    this.updatePrevGamepadButtons(pad);

    return intent;
  }

  /** Poll menu navigation (for Class Select, Death/Victory, and Inventory/Crafting panels) */
  pollMenuNav(dt: number): MenuNavEvents {
    this.wheelZoomSteps = 0;
    const pad = this.getActiveGamepad();
    const events: MenuNavEvents = {
      left: this.keysJustPressed.has('ArrowLeft') || this.keysJustPressed.has('KeyA'),
      right: this.keysJustPressed.has('ArrowRight') || this.keysJustPressed.has('KeyD'),
      up: this.keysJustPressed.has('ArrowUp') || this.keysJustPressed.has('KeyW'),
      down: this.keysJustPressed.has('ArrowDown') || this.keysJustPressed.has('KeyS'),
      confirm: this.keysJustPressed.has('Enter') || this.keysJustPressed.has('Space'),
      cancel: this.keysJustPressed.has('Escape'),
      actionX: this.keysJustPressed.has('KeyX') || this.keysJustPressed.has('Delete'),
      actionY: this.keysJustPressed.has('KeyY'),
      lb: this.keysJustPressed.has('KeyQ') || this.keysJustPressed.has('BracketLeft'),
      rb: this.keysJustPressed.has('KeyE') || this.keysJustPressed.has('BracketRight'),
      toggleInventory:
        this.keysJustPressed.has('KeyI') || this.keysJustPressed.has('Tab'),
    };

    if (pad) {
      const ls = this.applyDeadzone(pad.axes[0] ?? 0, pad.axes[1] ?? 0);
      const dpadLeft = Boolean(pad.buttons[14]?.pressed);
      const dpadRight = Boolean(pad.buttons[15]?.pressed);
      const dpadUp = Boolean(pad.buttons[12]?.pressed);
      const dpadDown = Boolean(pad.buttons[13]?.pressed);

      let dir: 'left' | 'right' | 'up' | 'down' | null = null;
      if (dpadLeft || ls.x < -0.5) dir = 'left';
      else if (dpadRight || ls.x > 0.5) dir = 'right';
      else if (dpadUp || ls.y < -0.5) dir = 'up';
      else if (dpadDown || ls.y > 0.5) dir = 'down';

      if (dir) {
        this.mode = 'gamepad';
        if (dir !== this.lastNavDir) {
          events[dir] = true;
          this.lastNavDir = dir;
          this.navRepeatTimer = 0.28;
        } else {
          this.navRepeatTimer -= dt;
          if (this.navRepeatTimer <= 0) {
            events[dir] = true;
            this.navRepeatTimer = 0.14;
          }
        }
      } else {
        this.lastNavDir = null;
        this.navRepeatTimer = 0;
      }

      // Xbox: A=0, B=1, X=2, Y=3, LB=4, RB=5, Menu=9
      if (this.isPadButtonJustPressed(pad, 0)) {
        this.mode = 'gamepad';
        events.confirm = true;
      }
      if (this.isPadButtonJustPressed(pad, 1)) {
        this.mode = 'gamepad';
        events.cancel = true;
      }
      if (this.isPadButtonJustPressed(pad, 2)) {
        this.mode = 'gamepad';
        events.actionX = true;
      }
      if (this.isPadButtonJustPressed(pad, 3)) {
        this.mode = 'gamepad';
        events.actionY = true;
      }
      if (this.isPadButtonJustPressed(pad, 4)) {
        this.mode = 'gamepad';
        events.lb = true;
      }
      if (this.isPadButtonJustPressed(pad, 5)) {
        this.mode = 'gamepad';
        events.rb = true;
      }
      if (this.isPadButtonJustPressed(pad, 9)) {
        this.mode = 'gamepad';
        events.toggleInventory = true;
      }
    }

    this.keysJustPressed.clear();
    this.updatePrevGamepadButtons(pad);
    return events;
  }
}
