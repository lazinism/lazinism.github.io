(() => {
  'use strict';

  // Pentatonic scale spanning 2.5 octaves for euphoric cascading brick hits
  const COMBO_SCALE = [
    261.63, 293.66, 329.63, 392.00, 440.00,
    523.25, 587.33, 659.25, 783.99, 880.00,
    1046.50, 1174.66, 1318.51, 1567.98, 1760.00,
  ];

  class SoundFX {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.muted = false;
      this.lastTime = Object.create(null);
      this.noiseBuffer = null;
    }

    init() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();

        // Subtle compressor prevents clipping during 30-ball chamber explosions
        if (this.ctx.createDynamicsCompressor) {
          const comp = this.ctx.createDynamicsCompressor();
          comp.threshold.setValueAtTime(-16, this.ctx.currentTime);
          comp.knee.setValueAtTime(18, this.ctx.currentTime);
          comp.ratio.setValueAtTime(6, this.ctx.currentTime);
          comp.attack.setValueAtTime(0.003, this.ctx.currentTime);
          comp.release.setValueAtTime(0.12, this.ctx.currentTime);
          const master = this.ctx.createGain();
          master.gain.setValueAtTime(0.85, this.ctx.currentTime);
          master.connect(comp);
          comp.connect(this.ctx.destination);
          this.master = master;
        } else {
          this.master = this.ctx.destination;
        }
        this._buildNoiseBuffer();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    _buildNoiseBuffer() {
      if (!this.ctx) return;
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * 0.4);
      const buf = this.ctx.createBuffer(1, len, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * 0.11));
      }
      this.noiseBuffer = buf;
    }

    toggleMute() {
      this.muted = !this.muted;
      return this.muted;
    }

    _canPlay(key, minGap) {
      if (this.muted || !this.ctx || this.ctx.state !== 'running') return false;
      const now = this.ctx.currentTime;
      const prev = this.lastTime[key] || 0;
      if (now - prev < minGap) return false;
      this.lastTime[key] = now;
      return true;
    }

    _tone(type, freqStart, freqEnd, dur, vol, delay = 0) {
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const attack = Math.min(0.004, dur * 0.15);
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      if (freqEnd && freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + dur);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(vol, now + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      gain.gain.linearRampToValueAtTime(0, now + dur + 0.008);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + dur + 0.014);
    }

    playLaunch() {
      if (!this._canPlay('launch', 0.06)) return;
      this._tone('triangle', 260, 740, 0.11, 0.11);
      this._tone('sine', 520, 1040, 0.09, 0.07, 0.02);
    }

    playWallBounce() {
      if (!this._canPlay('wall', 0.038)) return;
      this._tone('sine', 330, 230, 0.055, 0.042);
    }

    playPaddleHit(offsetNorm = 0) {
      if (!this._canPlay('paddle', 0.055)) return;
      const pitchBoost = Math.abs(offsetNorm) * 95;
      const base = 265 + pitchBoost;
      // Clean elastic neon bounce (pure sine body + soft octave shimmer, zero harsh cutoff)
      this._tone('sine', base, base * 1.42, 0.095, 0.105);
      this._tone('sine', base * 2, base * 2.5, 0.06, 0.036, 0.004);
    }

    playBrickHit(combo = 1, destroyed = true, isOverdrive = false) {
      if (!this._canPlay('brick', 0.024)) return;
      const step = Math.min(COMBO_SCALE.length - 1, Math.floor((combo - 1) * 0.55));
      const base = COMBO_SCALE[Math.max(0, step)] * (isOverdrive ? 1.122 : 1);
      if (destroyed) {
        this._tone('triangle', base, base * 1.18, 0.085, 0.085);
        this._tone('sine', base * 1.5, base * 2, 0.065, 0.045, 0.01);
      } else {
        this._tone('square', base * 0.65, base * 0.52, 0.05, 0.04);
      }
    }

    playArmorClink() {
      if (!this._canPlay('armor', 0.032)) return;
      this._tone('square', 980, 620, 0.04, 0.032);
      this._tone('triangle', 1480, 1220, 0.035, 0.028);
    }

    playBumper() {
      if (!this._canPlay('bumper', 0.036)) return;
      this._tone('sine', 420, 1180, 0.11, 0.09);
      this._tone('triangle', 840, 1680, 0.085, 0.055, 0.015);
    }

    playSplit(mult = 2) {
      if (!this._canPlay('split', 0.05)) return;
      const notes = mult >= 3 ? [523.25, 659.25, 783.99, 1046.5] : [440, 587.33, 880];
      notes.forEach((f, idx) => {
        this._tone('triangle', f, f * 1.15, 0.1, 0.085, idx * 0.028);
      });
    }

    playBomb() {
      if (!this._canPlay('bomb', 0.045)) return;
      const now = this.ctx.currentTime;
      if (this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(920, now);
        filter.frequency.exponentialRampToValueAtTime(95, now + 0.28);
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.18, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.master);
        src.start(now);
        src.stop(now + 0.31);
      }
      this._tone('sawtooth', 145, 42, 0.22, 0.13);
    }

    playCoreBreach() {
      if (!this._canPlay('core', 0.08)) return;
      this.playBomb();
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, idx) => {
        this._tone('triangle', f, f * 1.05, 0.22, 0.085, idx * 0.032);
      });
    }

    playPowerup() {
      if (!this._canPlay('powerup', 0.06)) return;
      [587.33, 739.99, 880, 1174.66].forEach((f, idx) => {
        this._tone('sine', f, f * 1.06, 0.13, 0.085, idx * 0.04);
      });
    }

    playOverdrive() {
      if (!this._canPlay('overdrive', 0.2)) return;
      [392, 523.25, 659.25, 783.99, 1046.5, 1567.98].forEach((f, idx) => {
        this._tone('sawtooth', f, f * 1.08, 0.18, 0.06, idx * 0.035);
      });
    }

    playLaser() {
      if (!this._canPlay('laser', 0.06)) return;
      this._tone('sawtooth', 1240, 360, 0.065, 0.045);
    }

    playShieldSave() {
      if (!this._canPlay('shield', 0.08)) return;
      this._tone('sine', 330, 880, 0.14, 0.1);
      this._tone('triangle', 660, 1320, 0.12, 0.06, 0.03);
    }

    playLifeLost() {
      if (!this._canPlay('lifeLost', 0.2)) return;
      [340, 255, 180].forEach((f, idx) => {
        this._tone('sawtooth', f, f * 0.72, 0.16, 0.09, idx * 0.09);
      });
    }

    playStageClear() {
      if (!this._canPlay('clear', 0.3)) return;
      [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, idx) => {
        this._tone('triangle', f, f * 1.02, 0.22, 0.095, idx * 0.065);
      });
    }

    playGameOver() {
      if (!this._canPlay('gameOver', 0.4)) return;
      [392, 329.63, 261.63, 196].forEach((f, idx) => {
        this._tone('triangle', f, f * 0.9, 0.24, 0.1, idx * 0.12);
      });
    }
  }

  window.SoundFX = SoundFX;
})();
