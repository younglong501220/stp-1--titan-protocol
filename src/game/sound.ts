export class SciFiSoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private windSource: AudioBufferSourceNode | null = null;
  private windLfo: OscillatorNode | null = null;
  private windGain: GainNode | null = null;
  private enabled = true;
  private unlocked = false;
  private lastShotTimes = { ion: 0, bow: 0, funnel: 0, hit: 0, boss: 0 };

  public isEnabled(): boolean {
    return this.enabled;
  }

  public init(): void {
    if (this.unlocked) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -16;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 6;
    this.compressor.attack.value = 0.003;
    this.compressor.release.value = 0.15;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.enabled ? 0.55 : 0;

    this.compressor.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    const sr = this.ctx.sampleRate;
    this.noiseBuffer = this.ctx.createBuffer(1, sr * 2, sr);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    this.startWastelandWind();
    this.unlocked = true;
  }

  public unlock(): void {
    if (!this.unlocked) {
      this.init();
    } else if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setEnabled(flag: boolean): void {
    this.enabled = flag;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(flag ? 0.55 : 0, this.ctx.currentTime, 0.03);
    }
  }

  private startWastelandWind(): void {
    if (!this.ctx || !this.noiseBuffer || !this.compressor) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;
    filter.Q.value = 1.8;

    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.14;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 130;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    const wGain = this.ctx.createGain();
    wGain.gain.value = 0.065;

    src.connect(filter);
    filter.connect(wGain);
    wGain.connect(this.compressor);

    src.start();
    lfo.start();
    this.windSource = src;
    this.windLfo = lfo;
    this.windGain = wGain;
  }

  public playIonLaser(tier = 1): void {
    if (!this.unlocked || !this.enabled || !this.ctx || !this.compressor) return;
    const now = this.ctx.currentTime;
    if (now - this.lastShotTimes.ion < 0.05) return;
    this.lastShotTimes.ion = now;

    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    const startFreq = tier === 3 ? 1280 : 1100;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.12);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1500, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.12);
    filter.Q.value = 2.6;

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor);

    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playLightBow(): void {
    if (!this.unlocked || !this.enabled || !this.ctx || !this.compressor) return;
    const now = this.ctx.currentTime;
    if (now - this.lastShotTimes.bow < 0.08) return;
    this.lastShotTimes.bow = now;

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(1600, now);
    osc1.frequency.exponentialRampToValueAtTime(600, now + 0.16);

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(2400, now);
    osc2.frequency.exponentialRampToValueAtTime(900, now + 0.12);

    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(this.compressor);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.18);
    osc2.stop(now + 0.18);
  }

  public playFunnelLaser(): void {
    if (!this.unlocked || !this.enabled || !this.ctx || !this.compressor) return;
    const now = this.ctx.currentTime;
    if (now - this.lastShotTimes.funnel < 0.08) return;
    this.lastShotTimes.funnel = now;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1900, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.07);

    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  public playUpgradeChord(): void {
    if (!this.unlocked || !this.enabled || !this.ctx || !this.compressor) return;
    const now = this.ctx.currentTime;
    const freqs = [523.25, 659.25, 783.99, 1046.5, 1318.5];

    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.compressor) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';
      const t = now + idx * 0.065;
      osc.frequency.setValueAtTime(f * 0.85, t);
      osc.frequency.exponentialRampToValueAtTime(f, t + 0.08);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(4200, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.compressor);

      osc.start(t);
      osc.stop(t + 0.58);
    });
  }

  public playOrbitalCharge(): void {
    if (!this.unlocked || !this.enabled || !this.ctx || !this.compressor) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(200, now);
    osc.frequency.exponentialRampToValueAtTime(1200, now + 1.0);

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(400, now);
    osc2.frequency.exponentialRampToValueAtTime(2400, now + 1.0);

    gain.gain.setValueAtTime(0.04, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.96);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.05);

    osc.connect(gain);
    osc2.connect(gain);
    gain.connect(this.compressor);

    osc.start(now);
    osc2.start(now);
    osc.stop(now + 1.06);
    osc2.stop(now + 1.06);
  }

  public playOrbitalBoom(): void {
    if (!this.unlocked || !this.enabled || !this.ctx || !this.compressor || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(55, now);
    sub.frequency.exponentialRampToValueAtTime(22, now + 1.3);
    subGain.gain.setValueAtTime(0.65, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
    sub.connect(subGain);
    subGain.connect(this.compressor);
    sub.start(now);
    sub.stop(now + 1.45);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1800, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + 1.6);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.55, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 1.65);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.compressor);
    noise.start(now);
    noise.stop(now + 1.7);
  }

  public playExplosion(power = 1): void {
    if (!this.unlocked || !this.enabled || !this.ctx || !this.compressor || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    if (now - this.lastShotTimes.hit < 0.055) return;
    this.lastShotTimes.hit = now;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900 * power, now);
    filter.frequency.exponentialRampToValueAtTime(90, now + 0.35);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.22 * Math.min(power, 1.5), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor);
    noise.start(now);
    noise.stop(now + 0.38);
  }

  public playBossLaser(): void {
    if (!this.unlocked || !this.enabled || !this.ctx || !this.compressor) return;
    const now = this.ctx.currentTime;
    if (now - this.lastShotTimes.boss < 0.15) return;
    this.lastShotTimes.boss = now;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.24);

    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(now);
    osc.stop(now + 0.27);
  }

  public dispose(): void {
    try {
      this.windSource?.stop();
      this.windLfo?.stop();
      this.windGain?.disconnect();
      if (this.ctx && this.ctx.state !== 'closed') {
        void this.ctx.close();
      }
    } catch {
      // Ignore audio teardown errors if context was never resumed
    }
    this.unlocked = false;
  }
}
