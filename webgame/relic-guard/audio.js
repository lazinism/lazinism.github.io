(() => {
  'use strict';

  const RG = (window.RG = window.RG || {});

  let ctx = null;
  let lastPlay = {};

  function getCtx() {
    if (RG.isMuted()) return null;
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

  function throttled(key, minGapMs) {
    const now = performance.now();
    if (lastPlay[key] && now - lastPlay[key] < minGapMs) return false;
    lastPlay[key] = now;
    return true;
  }

  function tone(freq, dur, type, vol, delay, slideTo) {
    const ac = getCtx();
    if (!ac) return;
    const t0 = ac.currentTime + (delay || 0);
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t0 + dur);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol || 0.08, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  RG.isMuted = function () {
    const save = RG.getSave ? RG.getSave() : null;
    return save && save.settings ? !!save.settings.muted : false;
  };

  RG.toggleMute = function () {
    const save = RG.getSave();
    save.settings.muted = !save.settings.muted;
    RG.writeSave();
    if (!save.settings.muted) RG.Audio.click();
    return save.settings.muted;
  };

  RG.Audio = {
    click() {
      if (!throttled('click', 45)) return;
      tone(620, 0.055, 'triangle', 0.05, 0, 740);
    },
    deploy() {
      tone(220, 0.11, 'triangle', 0.1, 0, 440);
      tone(520, 0.09, 'sine', 0.06, 0.04, 660);
    },
    retreat() {
      tone(420, 0.12, 'sine', 0.07, 0, 220);
    },
    hit(element) {
      if (!throttled(`hit_${element}`, 75)) return;
      if (element === 'fire') tone(260, 0.07, 'sawtooth', 0.032, 0, 140);
      else if (element === 'ice') tone(920, 0.06, 'sine', 0.032, 0, 1180);
      else if (element === 'lightning') tone(740, 0.05, 'square', 0.026, 0, 420);
      else if (element === 'void') tone(190, 0.08, 'triangle', 0.04, 0, 120);
      else tone(580, 0.06, 'sine', 0.032, 0, 720);
    },
    skill() {
      if (!throttled('skill', 120)) return;
      tone(440, 0.14, 'triangle', 0.08, 0, 880);
      tone(660, 0.18, 'sine', 0.07, 0.06, 990);
    },
    merge() {
      tone(523, 0.12, 'triangle', 0.09, 0);
      tone(659, 0.12, 'triangle', 0.09, 0.08);
      tone(784, 0.16, 'triangle', 0.1, 0.16);
      tone(1046, 0.28, 'sine', 0.11, 0.24);
    },
    awaken() {
      [523, 659, 784, 1046, 1318].forEach((f, idx) => {
        tone(f, 0.26, idx % 2 ? 'triangle' : 'sine', 0.11, idx * 0.075);
      });
    },
    gacha(hasSsr) {
      if (hasSsr) {
        [523, 659, 784, 987, 1318, 1568].forEach((f, i) => {
          tone(f, 0.24, 'triangle', 0.1, i * 0.065);
        });
      } else {
        tone(440, 0.12, 'sine', 0.08, 0);
        tone(659, 0.18, 'triangle', 0.08, 0.08);
      }
    },
    bossWarn() {
      tone(180, 0.22, 'sawtooth', 0.09, 0, 140);
      tone(180, 0.24, 'sawtooth', 0.09, 0.28, 130);
    },
    win() {
      [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.09, i * 0.09));
    },
    leak() {
      tone(200, 0.22, 'sawtooth', 0.1, 0, 110);
    },
    lose() {
      [392, 349, 311, 261].forEach((f, i) => tone(f, 0.24, 'sawtooth', 0.08, i * 0.11));
    },
  };
})();
