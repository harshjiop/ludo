class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(next: boolean): void {
    this.muted = next;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  public activate(): void {
    this.ensureContext();
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainValue = 0.08,
    delay = 0,
    endFreq?: number
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainValue, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public diceRoll(): void {
    // Rapid wooden dice rattle ending in a soft tabletop knock
    for (let i = 0; i < 5; i++) {
      const pitch = 240 + (i % 3) * 85 + Math.random() * 45;
      this.tone(pitch, 0.045, 'triangle', 0.055, i * 0.058, pitch * 0.65);
    }
    this.tone(150, 0.09, 'sine', 0.09, 0.31, 95);
  }

  public step(rapid = false): void {
    this.tone(520, rapid ? 0.032 : 0.075, 'triangle', rapid ? 0.035 : 0.07, 0, 380);
  }

  public unlock(): void {
    this.tone(440, 0.1, 'triangle', 0.08, 0);
    this.tone(660, 0.14, 'triangle', 0.09, 0.08);
  }

  public capture(): void {
    this.tone(210, 0.16, 'sawtooth', 0.075, 0, 75);
    this.tone(330, 0.12, 'triangle', 0.06, 0.04, 140);
  }

  public reachHome(): void {
    this.tone(523.25, 0.14, 'triangle', 0.085, 0);
    this.tone(659.25, 0.14, 'triangle', 0.085, 0.09);
    this.tone(783.99, 0.24, 'triangle', 0.09, 0.18);
  }

  public yourTurn(): void {
    this.tone(587.33, 0.12, 'sine', 0.06, 0);
    this.tone(880, 0.16, 'sine', 0.045, 0.07);
  }

  public error(): void {
    this.tone(175, 0.11, 'triangle', 0.07, 0, 125);
  }

  public victory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.tone(n, idx === notes.length - 1 ? 0.48 : 0.18, 'triangle', 0.09, idx * 0.11);
    });
  }
}

export const soundEngine = new SoundEngine();
