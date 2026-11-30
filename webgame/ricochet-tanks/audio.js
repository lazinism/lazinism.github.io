(() => {
  'use strict';

  const C = window.RicochetConst;

  let ctx = null;
  let noiseBuffer = null;
  let muted = false;

  try {
    muted = localStorage.getItem(C.STORAGE_KEYS.MUTED) === '1';
  } catch {
    muted = false;
  }

  function ensureContext() {
    if (muted) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (!noiseBuffer && ctx) {
      const sampleRate = ctx.sampleRate;
      const len = Math.floor(sampleRate * 0.5);
      noiseBuffer = ctx.createBuffer(1, len, sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }
    return ctx;
  }

  function unlock() {
    if (muted) return;
    ensureContext();
  }

  function setMuted(next) {
    muted = !!next;
    try {
      localStorage.setItem(C.STORAGE_KEYS.MUTED, muted ? '1' : '0');
    } catch {
      /* noop */
    }
  }

  function isMuted() {
    return muted;
  }

  function playTone(freqStart, freqEnd, duration, type = 'sine', gainPeak = 0.14, delay = 0) {
    const c = ensureContext();
    if (!c) return;
    const t0 = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freqStart), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + duration);

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(gainPeak, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  function playNoise(duration, filterFreq, filterType = 'bandpass', gainPeak = 0.16, delay = 0) {
    const c = ensureContext();
    if (!c || !noiseBuffer) return;
    const t0 = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = noiseBuffer;

    const filter = c.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, t0);

    const gain = c.createGain();
    gain.gain.setValueAtTime(gainPeak, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
  }

  function playFire() {
    playTone(190, 58, 0.14, 'triangle', 0.22);
    playNoise(0.09, 950, 'lowpass', 0.16);
  }

  function playRicochet(bounces = 1) {
    const pitchBoost = Math.min(5, Math.max(0, bounces - 1)) * 75;
    playTone(760 + pitchBoost, 1280 + pitchBoost, 0.065, 'triangle', 0.085);
    playTone(540 + pitchBoost * 0.6, 390, 0.055, 'sine', 0.055, 0.01);
  }

  function playHit(isSelf = false) {
    playTone(isSelf ? 320 : 260, 110, 0.14, 'sawtooth', 0.16);
    playNoise(0.1, 1400, 'bandpass', 0.14);
  }

  function playExplosion(isSelf = false) {
    playTone(135, 32, 0.36, 'sawtooth', 0.24);
    playNoise(0.34, 620, 'lowpass', 0.28);
    if (isSelf) {
      // 자폭 시 살짝 코믹한 하강 톤 추가
      playTone(460, 150, 0.24, 'square', 0.08, 0.1);
    }
  }

  function playZoneWarning() {
    playTone(620, 620, 0.11, 'sine', 0.11, 0);
    playTone(840, 840, 0.12, 'sine', 0.11, 0.14);
  }

  function playRoundWin() {
    playTone(523.25, 523.25, 0.11, 'triangle', 0.12, 0);
    playTone(659.25, 659.25, 0.11, 'triangle', 0.12, 0.09);
    playTone(783.99, 783.99, 0.2, 'triangle', 0.14, 0.18);
  }

  function playDraw() {
    playTone(392, 349.23, 0.16, 'triangle', 0.1, 0);
    playTone(349.23, 293.66, 0.22, 'triangle', 0.1, 0.15);
  }

  function playMatchWin() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      playTone(f, f, idx === notes.length - 1 ? 0.34 : 0.12, 'triangle', 0.14, idx * 0.1);
    });
  }

  function playClick() {
    playTone(640, 480, 0.045, 'sine', 0.07);
  }

  window.RicochetAudio = {
    unlock,
    setMuted,
    isMuted,
    playFire,
    playRicochet,
    playHit,
    playExplosion,
    playZoneWarning,
    playRoundWin,
    playDraw,
    playMatchWin,
    playClick,
  };
})();
