(() => {
  'use strict';

  let ctx = null;
  let muted = false;

  try {
    muted = localStorage.getItem('augment_mahjong_muted_v1') === '1';
  } catch {
    muted = false;
  }

  function ensureCtx() {
    if (muted) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playTone(freq, duration, type = 'sine', gain = 0.08, delay = 0, freqEnd = null) {
    const c = ensureCtx();
    if (!c) return;
    const t = c.currentTime + delay;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (freqEnd) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + duration);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g);
    g.connect(c.destination);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  function playClick() {
    playTone(540, 0.045, 'triangle', 0.05, 0, 320);
  }

  function playDraw() {
    playTone(280, 0.06, 'sine', 0.04, 0, 420);
  }

  function playDiscard() {
    // Crisp tile clack
    playTone(760, 0.038, 'triangle', 0.11, 0, 220);
    playTone(1240, 0.025, 'sine', 0.06, 0.005, 580);
  }

  function playCall() {
    playTone(440, 0.08, 'triangle', 0.12, 0, 660);
    playTone(660, 0.09, 'triangle', 0.10, 0.05, 880);
  }

  function playRiichi() {
    playTone(587.3, 0.14, 'triangle', 0.12, 0);
    playTone(880, 0.18, 'sine', 0.12, 0.08);
    playTone(1174.6, 0.25, 'sine', 0.10, 0.16);
  }

  function playWin() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      playTone(n, 0.22, 'triangle', 0.12, idx * 0.08);
    });
  }

  function playAugment() {
    playTone(587.3, 0.12, 'sine', 0.09, 0);
    playTone(880, 0.14, 'sine', 0.09, 0.06);
    playTone(1318.5, 0.2, 'triangle', 0.08, 0.12);
  }

  function playReroll() {
    playTone(420, 0.09, 'sawtooth', 0.05, 0, 840);
  }

  function playAlert() {
    // Attention-grabbing double bell for Chii / Pon / Kan / Riichi opportunity
    playTone(880, 0.11, 'triangle', 0.12, 0);
    playTone(1174.6, 0.16, 'sine', 0.13, 0.085);
  }

  function playWinAlert() {
    // Urgent bright triple chime for Ron / Tsumo opportunity
    playTone(1046.5, 0.1, 'triangle', 0.14, 0);
    playTone(1318.5, 0.1, 'triangle', 0.14, 0.075);
    playTone(1567.98, 0.2, 'sine', 0.15, 0.15);
  }

  function isMuted() {
    return muted;
  }

  function toggleMute() {
    muted = !muted;
    try {
      localStorage.setItem('augment_mahjong_muted_v1', muted ? '1' : '0');
    } catch { /* noop */ }
    return muted;
  }

  window.MjAudio = {
    playClick,
    playDraw,
    playDiscard,
    playCall,
    playRiichi,
    playWin,
    playAugment,
    playReroll,
    playAlert,
    playWinAlert,
    isMuted,
    toggleMute,
  };
})();
