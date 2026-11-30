(() => {
  'use strict';

  class YutAudio {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }

    init() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    setMuted(m) {
      this.muted = !!m;
    }

    isMuted() {
      return this.muted;
    }

    playTone(freq, duration = 0.12, type = 'triangle', gainVal = 0.12, delay = 0, slideTo = null) {
      const ctx = this.init();
      if (!ctx || this.muted) return;
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainVal, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    playWoodClack(delay = 0, pitch = 1) {
      const ctx = this.init();
      if (!ctx || this.muted) return;
      const now = ctx.currentTime + delay;
      // Percussive wooden knock using short filtered noise + resonant sine
      this.playTone(340 * pitch, 0.055, 'triangle', 0.13, delay, 180 * pitch);
      this.playTone(790 * pitch, 0.032, 'sine', 0.07, delay, 520 * pitch);

      const bufSize = Math.floor(ctx.sampleRate * 0.035);
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.25));
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1100 * pitch;
      filter.Q.value = 2.2;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(now);
    }

    playYutThrow() {
      const delays = [0, 0.07, 0.14, 0.21, 0.27];
      delays.forEach((d, idx) => {
        this.playWoodClack(d, 0.85 + (idx % 3) * 0.16);
      });
    }

    playThrowOutcome(typeId) {
      if (typeId === 'YUT' || typeId === 'MO') {
        const notes = typeId === 'MO' ? [523, 659, 784, 1046] : [440, 554, 659, 880];
        notes.forEach((n, i) => this.playTone(n, 0.18, 'triangle', 0.14, i * 0.055));
      } else if (typeId === 'NAK') {
        this.playTone(280, 0.16, 'sawtooth', 0.09, 0, 140);
        this.playTone(190, 0.24, 'sawtooth', 0.09, 0.11, 95);
      } else if (typeId === 'BACKDO') {
        this.playTone(420, 0.1, 'triangle', 0.1, 0, 310);
        this.playTone(310, 0.14, 'triangle', 0.1, 0.08, 220);
      } else {
        const freq = typeId === 'GEOL' ? 587 : typeId === 'GAE' ? 523 : 440;
        this.playTone(freq, 0.11, 'sine', 0.11, 0);
        this.playTone(freq * 1.25, 0.12, 'triangle', 0.09, 0.05);
      }
    }

    playStep(idx = 0) {
      this.playTone(460 + idx * 35, 0.055, 'sine', 0.08, 0, 520 + idx * 35);
    }

    playStack() {
      this.playTone(523, 0.1, 'triangle', 0.11, 0);
      this.playTone(659, 0.12, 'triangle', 0.11, 0.06);
      this.playTone(784, 0.16, 'sine', 0.12, 0.12);
    }

    playCapture() {
      this.playTone(150, 0.22, 'sawtooth', 0.16, 0, 65);
      this.playTone(587, 0.14, 'square', 0.1, 0.05, 880);
      this.playTone(880, 0.22, 'triangle', 0.14, 0.12);
    }

    playFinish() {
      [523, 659, 784, 1046].forEach((f, i) => {
        this.playTone(f, 0.22, 'triangle', 0.13, i * 0.065);
      });
    }

    playAugmentOpen(hasPrism = false) {
      if (hasPrism) {
        [523, 659, 784, 987, 1318].forEach((f, i) => {
          this.playTone(f, 0.3, 'sine', 0.11, i * 0.06);
        });
      } else {
        [392, 494, 587, 784].forEach((f, i) => {
          this.playTone(f, 0.2, 'triangle', 0.1, i * 0.055);
        });
      }
    }

    playAugmentPick(tier = 'silver') {
      if (tier === 'prism') {
        [523, 784, 1046, 1318, 1568].forEach((f, i) => this.playTone(f, 0.24, 'triangle', 0.13, i * 0.05));
      } else if (tier === 'gold') {
        [440, 554, 659, 880].forEach((f, i) => this.playTone(f, 0.18, 'triangle', 0.12, i * 0.05));
      } else {
        this.playTone(523, 0.12, 'triangle', 0.11, 0);
        this.playTone(784, 0.18, 'sine', 0.12, 0.07);
      }
    }

    playReroll() {
      [420, 510, 620, 740].forEach((f, i) => this.playTone(f, 0.06, 'sine', 0.08, i * 0.035));
    }

    playSpecialFx() {
      this.playTone(220, 0.28, 'sawtooth', 0.14, 0, 660);
      this.playTone(880, 0.26, 'triangle', 0.12, 0.12, 440);
    }

    playWin() {
      const melody = [523, 659, 784, 1046, 784, 1046, 1318];
      const times = [0, 0.1, 0.2, 0.3, 0.45, 0.58, 0.72];
      melody.forEach((f, i) => {
        this.playTone(f, i === melody.length - 1 ? 0.55 : 0.18, 'triangle', 0.15, times[i]);
      });
    }
  }

  window.YutAudio = new YutAudio();
})();
