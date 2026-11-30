(() => {
  'use strict';

  const C = window.RicochetConst;
  const FX = window.RicochetFX;

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function drawFloor(ctx) {
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, C.ARENA_W, C.ARENA_H);

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.065)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 1; c < C.MAZE_COLS; c++) {
      const x = c * C.CELL_SIZE;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, C.ARENA_H);
    }
    for (let r = 1; r < C.MAZE_ROWS; r++) {
      const y = r * C.CELL_SIZE;
      ctx.moveTo(0, y);
      ctx.lineTo(C.ARENA_W, y);
    }
    ctx.stroke();

    const cx = C.ARENA_W * 0.5;
    const cy = C.ARENA_H * 0.5;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.09)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 68, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 18, 0, Math.PI * 2);
    ctx.stroke();

    const craters = FX.craters;
    for (let i = 0; i < craters.length; i++) {
      const cr = craters[i];
      const grad = ctx.createRadialGradient(cr.x, cr.y, 2, cr.x, cr.y, cr.r);
      grad.addColorStop(0, 'rgba(2, 6, 23, 0.78)');
      grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.42)');
      grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cr.x, cr.y, cr.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawSuddenDeathZone(ctx, state) {
    if (!state.zoneWarned && !state.zoneActive) return;
    const cx = C.ARENA_W * 0.5;
    const cy = C.ARENA_H * 0.5;
    const pulseTime = FX.getPulseTime();
    const pulse = 0.5 + 0.5 * Math.sin(pulseTime * 7);

    if (state.zoneActive) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, C.ARENA_W, C.ARENA_H);
      ctx.arc(cx, cy, Math.max(8, state.zoneRadius), 0, Math.PI * 2, true);
      ctx.fillStyle = `rgba(225, 29, 72, ${0.18 + pulse * 0.1})`;
      ctx.fill('evenodd');

      ctx.strokeStyle = `rgba(251, 113, 133, ${0.72 + pulse * 0.28})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 8]);
      ctx.lineDashOffset = -pulseTime * 28;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(8, state.zoneRadius), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.save();
      ctx.strokeStyle = `rgba(251, 191, 36, ${0.45 + pulse * 0.4})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.arc(cx, cy, state.zoneMaxRadius - 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawWalls(ctx, maze) {
    const segs = maze.segments;
    ctx.save();
    ctx.lineCap = 'round';

    ctx.strokeStyle = 'rgba(2, 6, 23, 0.58)';
    ctx.lineWidth = C.WALL_THICKNESS + 2;
    ctx.beginPath();
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      ctx.moveTo(s.x1 + 2, s.y1 + 3.5);
      ctx.lineTo(s.x2 + 2, s.y2 + 3.5);
    }
    ctx.stroke();

    ctx.strokeStyle = '#3b4c66';
    ctx.lineWidth = C.WALL_THICKNESS;
    ctx.beginPath();
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
    }
    ctx.stroke();

    ctx.strokeStyle = '#7b92b2';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      ctx.moveTo(s.x1, s.y1 - 0.8);
      ctx.lineTo(s.x2, s.y2 - 0.8);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawBullets(ctx, bullets) {
    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
      const preset = C.TANK_PRESETS[b.ownerSlot] || C.TANK_PRESETS[0];
      const spd = Math.hypot(b.vx, b.vy) || 1;
      const nx = b.vx / spd;
      const ny = b.vy / spd;

      ctx.strokeStyle = preset.trim;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(b.x - nx * 10, b.y - ny * 10);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      ctx.fillStyle = preset.glow;
      ctx.beginPath();
      ctx.arc(b.x, b.y, C.BULLET_RADIUS + 3.5, 0, Math.PI * 2);
      ctx.fill();

      if (b.bounces >= 1) {
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(b.x, b.y, C.BULLET_RADIUS + 2, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(b.x, b.y, C.BULLET_RADIUS, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawTank(ctx, tank, isHighlightedLocal) {
    if (!tank.alive) return;
    const preset = C.TANK_PRESETS[tank.slot] || C.TANK_PRESETS[0];

    ctx.save();
    ctx.translate(tank.x, tank.y);

    if (isHighlightedLocal) {
      ctx.strokeStyle = preset.trim;
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, C.TANK_RADIUS + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    if (tank.stunTimer > 0) {
      const ratio = Math.min(1, tank.stunTimer / C.FIRE_STUN_SEC);
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, C.TANK_RADIUS + 5, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * ratio);
      ctx.stroke();
    }

    if (tank.zoneExposure > 0) {
      const ratio = Math.min(1, tank.zoneExposure / C.ZONE_GRACE_SEC);
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 0, C.TANK_RADIUS + 8.5, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * ratio);
      ctx.stroke();
    }

    ctx.save();
    ctx.rotate(tank.angle);
    if (tank.invulnTimer > 0 && Math.floor(FX.getPulseTime() * 18) % 2 === 0) {
      ctx.globalAlpha = 0.55;
    }

    ctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
    roundRectPath(ctx, -14, -12, 30, 28, 5);
    ctx.fill();

    ctx.fillStyle = '#1e293b';
    roundRectPath(ctx, -16, -15, 32, 7, 2.5);
    ctx.fill();
    roundRectPath(ctx, -16, 8, 32, 7, 2.5);
    ctx.fill();

    const step = ((tank.treadOffset % 8) + 8) % 8;
    ctx.fillStyle = '#475569';
    for (let tx = -13 + step * 0.8; tx <= 12; tx += 6.5) {
      ctx.fillRect(tx, -14.5, 2, 6);
      ctx.fillRect(tx, 8.5, 2, 6);
    }

    ctx.fillStyle = preset.dark;
    roundRectPath(ctx, -14, -11, 28, 22, 4.5);
    ctx.fill();

    ctx.fillStyle = tank.hitFlashTimer > 0 ? '#ffffff' : tank.stunTimer > 0 ? '#fdba74' : preset.body;
    roundRectPath(ctx, -12, -9.5, 24, 19, 3.5);
    ctx.fill();

    ctx.strokeStyle = preset.trim;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(5, -5);
    ctx.lineTo(10, 0);
    ctx.lineTo(5, 5);
    ctx.stroke();

    const recoilShift = (tank.recoilAnim || 0) * 6.5;
    ctx.fillStyle = '#0f172a';
    roundRectPath(ctx, 2 - recoilShift, -3.5, 20, 7, 2);
    ctx.fill();
    ctx.fillStyle = preset.trim;
    roundRectPath(ctx, 3 - recoilShift, -2.2, 18, 4.4, 1.5);
    ctx.fill();

    ctx.fillStyle = preset.dark;
    ctx.beginPath();
    ctx.arc(-1, 0, 8.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = preset.trim;
    ctx.beginPath();
    ctx.arc(-1, 0, 5.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    ctx.font = '700 10px "Pretendard", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
    const label = tank.name.length > 9 ? `${tank.name.slice(0, 8)}…` : tank.name;
    const tw = ctx.measureText(label).width + 8;
    roundRectPath(ctx, -tw * 0.5, -C.TANK_RADIUS - 23, tw, 13, 4);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(label, 0, -C.TANK_RADIUS - 13);

    // 3칸 라이프 바
    const maxHp = tank.maxHp || C.TANK_MAX_HP;
    const hp = tank.hp !== undefined ? tank.hp : maxHp;
    const pipW = 8;
    const pipGap = 2.5;
    const totalW = maxHp * pipW + (maxHp - 1) * pipGap;
    const startX = -totalW * 0.5;
    const pipY = -C.TANK_RADIUS - 8;
    const hpColor = hp >= 3 ? '#34d399' : hp === 2 ? '#fbbf24' : '#fb7185';
    for (let p = 0; p < maxHp; p++) {
      ctx.fillStyle = p < hp ? hpColor : 'rgba(15, 23, 42, 0.78)';
      roundRectPath(ctx, startX + p * (pipW + pipGap), pipY, pipW, 4, 1.5);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawFx(ctx) {
    const shockwaves = FX.shockwaves;
    for (let i = 0; i < shockwaves.length; i++) {
      const s = shockwaves[i];
      const t = s.r / s.maxR;
      ctx.save();
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = Math.max(0, (1 - t) * s.alpha);
      ctx.lineWidth = s.width * (1 - t * 0.5);
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const particles = FX.particles;
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function resizeCanvas(canvas) {
    const parent = canvas.parentElement;
    if (!parent) return;
    const availW = Math.max(260, parent.clientWidth - 8);
    const availH = Math.max(200, parent.clientHeight - 8);
    const scale = Math.min(availW / C.ARENA_W, availH / C.ARENA_H);
    const drawW = Math.floor(C.ARENA_W * scale);
    const drawH = Math.floor(C.ARENA_H * scale);
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    canvas.style.width = `${drawW}px`;
    canvas.style.height = `${drawH}px`;
    canvas.width = Math.max(1, Math.round(drawW * dpr));
    canvas.height = Math.max(1, Math.round(drawH * dpr));
  }

  function render(canvas, state, localHighlightSlots = []) {
    const ctx = canvas.getContext('2d');
    if (!ctx || !state || !state.maze) return;

    const scaleX = canvas.width / C.ARENA_W;
    const scaleY = canvas.height / C.ARENA_H;
    const shakeMag = FX.getShakeMag();
    const sx = shakeMag > 0.2 ? (Math.random() - 0.5) * shakeMag : 0;
    const sy = shakeMag > 0.2 ? (Math.random() - 0.5) * shakeMag : 0;

    ctx.save();
    ctx.setTransform(scaleX, 0, 0, scaleY, sx * scaleX, sy * scaleY);

    drawFloor(ctx);
    drawSuddenDeathZone(ctx, state);
    drawWalls(ctx, state.maze);
    drawBullets(ctx, state.bullets);

    for (let i = 0; i < state.tanks.length; i++) {
      drawTank(ctx, state.tanks[i], localHighlightSlots.includes(state.tanks[i].slot));
    }

    drawFx(ctx);
    drawSpawnBeacon(ctx, state, localHighlightSlots);
    ctx.restore();
  }

  function drawSpawnBeacon(ctx, state, localHighlightSlots) {
    const duration = 2.4;
    if (!localHighlightSlots || localHighlightSlots.length === 0) return;
    if (state.roundElapsed < 0 || state.roundElapsed >= duration) return;

    const t = state.roundElapsed;
    const fade = t > duration - 0.45 ? Math.max(0, (duration - t) / 0.45) : 1;

    for (let i = 0; i < state.tanks.length; i++) {
      const tank = state.tanks[i];
      if (!tank.alive || !localHighlightSlots.includes(tank.slot)) continue;
      const preset = C.TANK_PRESETS[tank.slot] || C.TANK_PRESETS[0];

      ctx.save();
      ctx.translate(tank.x, tank.y);

      // 2단 확산 레이더 핑 링
      for (let w = 0; w < 2; w++) {
        const phase = (t * 1.15 + w * 0.5) % 1;
        const r = C.TANK_RADIUS + 8 + phase * 54;
        ctx.strokeStyle = w === 0 ? '#fde047' : preset.trim;
        ctx.globalAlpha = (1 - phase) * 0.85 * fade;
        ctx.lineWidth = 3.2 - phase * 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 회전 타겟 브래킷
      ctx.save();
      ctx.rotate(t * 2.2);
      ctx.strokeStyle = '#fde047';
      ctx.globalAlpha = 0.9 * fade;
      ctx.lineWidth = 2.4;
      const br = C.TANK_RADIUS + 14 + Math.sin(t * 9) * 2.5;
      for (let k = 0; k < 4; k++) {
        const a0 = k * (Math.PI * 0.5) - 0.28;
        const a1 = k * (Math.PI * 0.5) + 0.28;
        ctx.beginPath();
        ctx.arc(0, 0, br, a0, a1);
        ctx.stroke();
      }
      ctx.restore();

      // 상단(또는 최상단 스폰 시 하단) 바운싱 위치 안내 배지
      const placeBelow = tank.y < 72;
      const bob = Math.sin(t * 10) * 4;
      const badgeY = placeBelow ? C.TANK_RADIUS + 26 + bob : -C.TANK_RADIUS - 44 + bob;
      const text = placeBelow ? '▲ 내 탱크' : '▼ 내 탱크';

      ctx.globalAlpha = fade;
      ctx.font = '800 11.5px "Pretendard", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      const bw = ctx.measureText(text).width + 14;
      const bh = 20;
      ctx.fillStyle = 'rgba(2, 6, 23, 0.9)';
      roundRectPath(ctx, -bw * 0.5, badgeY - bh * 0.5, bw, bh, 999);
      ctx.fill();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.fillText(text, 0, badgeY + 4);
      ctx.restore();
    }
  }

  window.RicochetRenderer = {
    clearRoundFx: FX.clearRoundFx,
    addMuzzleFx: FX.addMuzzleFx,
    addBounceFx: FX.addBounceFx,
    addExpireFx: FX.addExpireFx,
    addHitFx: FX.addHitFx,
    addExplosionFx: FX.addExplosionFx,
    updateFx: FX.updateFx,
    resizeCanvas,
    render,
  };
})();
