(() => {
  'use strict';

  const { MUTE_KEY } = window.AstraConstants;

  class SoundManager {
    constructor() {
      this.ctx = null;
      this.muted = false;
      try {
        this.muted = localStorage.getItem(MUTE_KEY) === '1';
      } catch {
        this.muted = false;
      }
    }

    init() {
      if (!this.ctx && (window.AudioContext || window.webkitAudioContext)) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        try {
          this.ctx = new Ctx();
        } catch {
          this.ctx = null;
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      try {
        localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
      } catch {
        // Ignore storage restrictions
      }
      return this.muted;
    }

    playTone(freq, duration = 0.1, type = 'sine', volume = 0.12, slideTo = null, delay = 0) {
      if (this.muted) return;
      this.init();
      if (!this.ctx) return;

      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + duration);
      }

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    click() {
      this.playTone(540, 0.055, 'triangle', 0.09, 680);
    }

    dice() {
      this.playTone(320, 0.05, 'square', 0.06, 460, 0);
      this.playTone(430, 0.05, 'square', 0.06, 590, 0.055);
      this.playTone(580, 0.08, 'triangle', 0.08, 740, 0.11);
    }

    step() {
      this.playTone(480, 0.055, 'sine', 0.08, 620);
    }

    coin() {
      this.playTone(880, 0.08, 'sine', 0.1, 1046, 0);
      this.playTone(1318, 0.14, 'sine', 0.11, 1568, 0.07);
    }

    loseCoin() {
      this.playTone(440, 0.11, 'sawtooth', 0.07, 260, 0);
      this.playTone(300, 0.14, 'sawtooth', 0.07, 180, 0.09);
    }

    card() {
      this.playTone(620, 0.07, 'triangle', 0.08, 860);
    }

    skill() {
      this.playTone(523, 0.1, 'triangle', 0.1, 784, 0);
      this.playTone(784, 0.16, 'sine', 0.11, 1174, 0.08);
    }

    attack() {
      this.playTone(260, 0.14, 'sawtooth', 0.12, 110);
      this.playTone(520, 0.09, 'square', 0.08, 220, 0.03);
    }

    defend() {
      this.playTone(420, 0.12, 'triangle', 0.1, 630);
    }

    evade() {
      this.playTone(620, 0.14, 'sine', 0.1, 1240);
    }

    ko() {
      this.playTone(240, 0.18, 'sawtooth', 0.13, 95, 0);
      this.playTone(160, 0.28, 'sawtooth', 0.13, 65, 0.12);
    }

    promote() {
      const notes = [523, 659, 784, 1046];
      notes.forEach((n, idx) => this.playTone(n, 0.16, 'triangle', 0.11, null, idx * 0.09));
    }

    victory() {
      const notes = [523, 659, 784, 1046, 1318];
      notes.forEach((n, idx) => this.playTone(n, 0.22, 'triangle', 0.12, null, idx * 0.1));
    }
  }

  window.AstraAudio = new SoundManager();
})();
