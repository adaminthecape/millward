/**
 * Lightweight Web Audio API Procedural SFX Engine.
 * Zero external audio assets needed; initializes lazily on first user gesture.
 */
class SfxEngine {
  private ctx: AudioContext | null = null;
  muted = false;
  masterVolume = 0.8;

  private ensureContext(): AudioContext | null {
    if (this.muted || this.masterVolume <= 0 || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

    const scaledVolume = Math.max(0.0001, volume * this.masterVolume);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(scaledVolume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playSkill(slot: 'primary' | 'secondary' | 'heavy' | 'dash'): void {
    switch (slot) {
      case 'primary':
        this.playTone(460, 220, 0.09, 'triangle', 0.07);
        break;
      case 'secondary':
        this.playTone(320, 140, 0.18, 'sawtooth', 0.08);
        break;
      case 'heavy':
        this.playTone(240, 75, 0.28, 'sawtooth', 0.11);
        break;
      case 'dash':
        this.playTone(540, 260, 0.11, 'sine', 0.07);
        break;
    }
  }

  playHit(heavy = false): void {
    this.playTone(heavy ? 160 : 210, 65, heavy ? 0.12 : 0.07, 'square', heavy ? 0.07 : 0.045);
  }

  playCrit(): void {
    this.playTone(340, 120, 0.11, 'triangle', 0.075);
    this.playTone(680, 960, 0.09, 'sine', 0.05, 0.015);
  }

  playLevelUp(): void {
    this.playTone(523.25, 523.25, 0.14, 'triangle', 0.095, 0);
    this.playTone(659.25, 659.25, 0.14, 'triangle', 0.095, 0.08);
    this.playTone(783.99, 783.99, 0.16, 'triangle', 0.1, 0.16);
    this.playTone(1046.5, 1046.5, 0.34, 'sine', 0.11, 0.24);
  }

  playQuestComplete(): void {
    this.playTone(392.0, 392.0, 0.13, 'triangle', 0.09, 0);
    this.playTone(493.88, 493.88, 0.13, 'triangle', 0.09, 0.09);
    this.playTone(587.33, 587.33, 0.15, 'triangle', 0.095, 0.18);
    this.playTone(783.99, 783.99, 0.32, 'sine', 0.11, 0.27);
  }

  playShrine(): void {
    this.playTone(330, 495, 0.24, 'sine', 0.085, 0);
    this.playTone(495, 740, 0.28, 'triangle', 0.075, 0.06);
  }

  playBossAlert(): void {
    this.playTone(130, 98, 0.32, 'sawtooth', 0.09, 0);
    this.playTone(196, 147, 0.38, 'triangle', 0.08, 0.08);
  }

  playUiClick(): void {
    this.playTone(640, 480, 0.045, 'sine', 0.04);
  }

  playEnemyDeath(isEliteOrBoss = false): void {
    if (isEliteOrBoss) {
      this.playTone(260, 520, 0.18, 'triangle', 0.1);
      this.playTone(390, 780, 0.24, 'sine', 0.09, 0.08);
    } else {
      this.playTone(190, 70, 0.11, 'triangle', 0.06);
    }
  }

  playPlayerHit(): void {
    this.playTone(140, 55, 0.16, 'sawtooth', 0.11);
  }

  playLootDrop(highRarity: boolean): void {
    if (highRarity) {
      this.playTone(660, 990, 0.18, 'sine', 0.09);
      this.playTone(880, 1320, 0.24, 'triangle', 0.08, 0.09);
    } else {
      this.playTone(520, 680, 0.09, 'sine', 0.045);
    }
  }

  playPickup(): void {
    this.playTone(580, 860, 0.1, 'sine', 0.07);
  }

  playChestOpen(): void {
    this.playTone(440, 660, 0.14, 'triangle', 0.09);
    this.playTone(660, 880, 0.18, 'sine', 0.09, 0.09);
  }

  playCraft(success: boolean): void {
    if (success) {
      this.playTone(523, 784, 0.15, 'triangle', 0.1);
      this.playTone(784, 1046, 0.22, 'sine', 0.09, 0.1);
    } else {
      this.playTone(210, 105, 0.22, 'sawtooth', 0.08);
    }
  }

  playPortal(): void {
    this.playTone(280, 620, 0.28, 'sine', 0.1);
    this.playTone(420, 840, 0.32, 'triangle', 0.08, 0.08);
  }
}

export const sfx = new SfxEngine();
