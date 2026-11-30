(() => {
  'use strict';

  const C = window.RicochetConst;

  const particles = [];
  const shockwaves = [];
  const craters = [];
  let shakeMag = 0;
  let pulseTime = 0;

  function clearRoundFx() {
    particles.length = 0;
    shockwaves.length = 0;
    craters.length = 0;
    shakeMag = 0;
  }

  function addMuzzleFx(x, y, angle, slot) {
    const preset = C.TANK_PRESETS[slot] || C.TANK_PRESETS[0];
    shockwaves.push({
      x,
      y,
      r: 3,
      maxR: 16,
      alpha: 0.85,
      color: '#fef08a',
      width: 2.5,
      speed: 95,
    });
    for (let i = 0; i < 6; i++) {
      const spread = (Math.random() - 0.5) * 0.7;
      const spd = 70 + Math.random() * 110;
      particles.push({
        x,
        y,
        vx: Math.cos(angle + spread) * spd,
        vy: Math.sin(angle + spread) * spd,
        size: 2 + Math.random() * 2.5,
        life: 0.16 + Math.random() * 0.12,
        maxLife: 0.28,
        color: i % 2 === 0 ? '#fef08a' : preset.trim,
        drag: 0.9,
      });
    }
  }

  function addBounceFx(x, y, nx, ny, bounces, ownerSlot) {
    const preset = C.TANK_PRESETS[ownerSlot] || C.TANK_PRESETS[0];
    const baseAng = Math.atan2(ny, nx);
    for (let i = 0; i < 7; i++) {
      const ang = baseAng + (Math.random() - 0.5) * 1.6;
      const spd = 65 + Math.random() * 130;
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 1.8 + Math.random() * 2,
        life: 0.18 + Math.random() * 0.14,
        maxLife: 0.32,
        color: i % 2 === 0 ? '#fde047' : preset.trim,
        drag: 0.92,
      });
    }
    if (bounces >= 2) {
      shockwaves.push({
        x,
        y,
        r: 2,
        maxR: 13,
        alpha: 0.65,
        color: '#fde047',
        width: 1.8,
        speed: 85,
      });
    }
  }

  function addExpireFx(x, y, ownerSlot) {
    const preset = C.TANK_PRESETS[ownerSlot] || C.TANK_PRESETS[0];
    for (let i = 0; i < 5; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 30 + Math.random() * 60;
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 1.6 + Math.random() * 1.5,
        life: 0.2,
        maxLife: 0.2,
        color: preset.trim,
        drag: 0.9,
      });
    }
  }

  function addHitFx(x, y, slot, isSelf = false) {
    const preset = C.TANK_PRESETS[slot] || C.TANK_PRESETS[0];
    shakeMag = Math.min(10, shakeMag + 4.2);
    shockwaves.push({
      x,
      y,
      r: 4,
      maxR: 28,
      alpha: 0.9,
      color: isSelf ? '#fb7185' : '#ffffff',
      width: 3,
      speed: 140,
    });
    for (let i = 0; i < 12; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 65 + Math.random() * 145;
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 2 + Math.random() * 2.5,
        life: 0.22 + Math.random() * 0.18,
        maxLife: 0.4,
        color: i % 2 === 0 ? '#ffffff' : preset.trim,
        drag: 0.91,
      });
    }
  }

  function addExplosionFx(x, y, slot, isSelf = false) {
    const preset = C.TANK_PRESETS[slot] || C.TANK_PRESETS[0];
    shakeMag = Math.min(14, shakeMag + 9.5);

    if (craters.length < 24) {
      craters.push({ x, y, r: 22 + Math.random() * 6, color: preset.dark });
    }

    shockwaves.push({
      x,
      y,
      r: 6,
      maxR: 54,
      alpha: 0.95,
      color: isSelf ? '#fb7185' : '#fde047',
      width: 4,
      speed: 190,
    });
    shockwaves.push({
      x,
      y,
      r: 4,
      maxR: 38,
      alpha: 0.85,
      color: preset.body,
      width: 3,
      speed: 145,
    });

    for (let i = 0; i < 28; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 50 + Math.random() * 210;
      const palette = ['#ffffff', '#fde047', '#fb923c', preset.body, '#475569'];
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 2.5 + Math.random() * 4,
        life: 0.35 + Math.random() * 0.4,
        maxLife: 0.75,
        color: palette[i % palette.length],
        drag: 0.93,
      });
    }
  }

  function updateFx(dt) {
    pulseTime += dt;
    shakeMag = Math.max(0, shakeMag - dt * 28);

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const damp = Math.pow(p.drag, dt * 60);
      p.vx *= damp;
      p.vy *= damp;
    }

    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const s = shockwaves[i];
      s.r += s.speed * dt;
      if (s.r >= s.maxR) {
        shockwaves.splice(i, 1);
      }
    }
  }

  window.RicochetFX = {
    particles,
    shockwaves,
    craters,
    getShakeMag: () => shakeMag,
    getPulseTime: () => pulseTime,
    clearRoundFx,
    addMuzzleFx,
    addBounceFx,
    addExpireFx,
    addHitFx,
    addExplosionFx,
    updateFx,
  };
})();
