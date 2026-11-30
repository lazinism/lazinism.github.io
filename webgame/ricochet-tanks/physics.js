(() => {
  'use strict';

  const C = window.RicochetConst;
  const M = window.RicochetMaze;

  const ZONE_MAX_RADIUS = Math.hypot(C.ARENA_W * 0.5, C.ARENA_H * 0.5) + 8;

  function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function createRoundState(maze, spawns, slotConfigs) {
    const tanks = slotConfigs.map((cfg, idx) => {
      const sp = spawns[idx] || { x: C.ARENA_W * 0.5, y: C.ARENA_H * 0.5, angle: 0 };
      return {
        slot: idx,
        name: cfg.name,
        isBot: !!cfg.isBot,
        aiProfile: cfg.aiProfile || 'balanced',
        active: cfg.active !== false,
        alive: cfg.active !== false,
        hp: cfg.active !== false ? C.TANK_MAX_HP : 0,
        maxHp: C.TANK_MAX_HP,
        hitFlashTimer: 0,
        invulnTimer: 0,
        x: sp.x,
        y: sp.y,
        angle: sp.angle,
        vx: 0,
        vy: 0,
        stunTimer: 0,
        cooldownTimer: 0,
        fireBufferTimer: 0,
        recoilAnim: 0,
        treadOffset: 0,
        zoneExposure: 0,
        bulletsActive: 0,
        aiState: {
          stuckTimer: 0,
          unstickTimer: 0,
          unstickTurn: 1,
          lastX: sp.x,
          lastY: sp.y,
          thinkTimer: Math.random() * 0.12,
          cachedFire: false,
          cachedTurn: 0,
          cachedMove: 0,
        },
      };
    });

    return {
      maze,
      tanks,
      bullets: [],
      nextBulletId: 1,
      roundElapsed: 0,
      zoneRadius: ZONE_MAX_RADIUS,
      zoneMaxRadius: ZONE_MAX_RADIUS,
      zoneWarned: false,
      zoneActive: false,
      roundEndTimer: -1,
    };
  }

  function resolveTankWalls(tank, maze) {
    const minDist = C.WALL_HALF + C.TANK_RADIUS;
    const minDistSq = minDist * minDist;
    const segs = maze.segments;

    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (
          tank.x < s.minX - minDist ||
          tank.x > s.maxX + minDist ||
          tank.y < s.minY - minDist ||
          tank.y > s.maxY + minDist
        ) {
          continue;
        }
        const hit = M.closestPointOnSegment(tank.x, tank.y, s);
        if (hit.distSq < minDistSq) {
          const dist = Math.sqrt(hit.distSq);
          const push = minDist - dist;
          tank.x += hit.nx * push;
          tank.y += hit.ny * push;
        }
      }
      tank.x = clamp(tank.x, minDist, C.ARENA_W - minDist);
      tank.y = clamp(tank.y, minDist, C.ARENA_H - minDist);
    }
  }

  function resolveTankCollisions(tanks, maze) {
    const minDist = C.TANK_RADIUS * 2;
    const minDistSq = minDist * minDist;
    for (let i = 0; i < tanks.length; i++) {
      const a = tanks[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < tanks.length; j++) {
        const b = tanks[j];
        if (!b.alive) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < minDistSq && dSq > 1e-6) {
          const d = Math.sqrt(dSq);
          const overlap = (minDist - d) * 0.5;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;
        }
      }
    }
    for (let i = 0; i < tanks.length; i++) {
      if (tanks[i].alive) resolveTankWalls(tanks[i], maze);
    }
  }

  function checkBulletWallBounce(bullet, maze, events) {
    const minDist = C.WALL_HALF + C.BULLET_RADIUS;
    const minDistSq = minDist * minDist;
    const segs = maze.segments;

    let bestHit = null;
    let bestDistSq = minDistSq;

    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      if (
        bullet.x < s.minX - minDist ||
        bullet.x > s.maxX + minDist ||
        bullet.y < s.minY - minDist ||
        bullet.y > s.maxY + minDist
      ) {
        continue;
      }
      const hit = M.closestPointOnSegment(bullet.x, bullet.y, s);
      if (hit.distSq < bestDistSq) {
        const vn = bullet.vx * hit.nx + bullet.vy * hit.ny;
        if (vn < 0) {
          bestDistSq = hit.distSq;
          bestHit = hit;
        }
      }
    }

    if (!bestHit) return false;

    bullet.x = bestHit.cx + bestHit.nx * (minDist + 0.06);
    bullet.y = bestHit.cy + bestHit.ny * (minDist + 0.06);

    const vn = bullet.vx * bestHit.nx + bullet.vy * bestHit.ny;
    bullet.vx -= 2 * vn * bestHit.nx;
    bullet.vy -= 2 * vn * bestHit.ny;

    // 속도 정규화로 부동소수점 오차 방지
    const spd = Math.hypot(bullet.vx, bullet.vy) || 1;
    bullet.vx = (bullet.vx / spd) * C.BULLET_SPEED;
    bullet.vy = (bullet.vy / spd) * C.BULLET_SPEED;

    bullet.bounces += 1;
    events.push({
      kind: 'bounce',
      x: bestHit.cx + bestHit.nx * C.WALL_HALF,
      y: bestHit.cy + bestHit.ny * C.WALL_HALF,
      nx: bestHit.nx,
      ny: bestHit.ny,
      bounces: bullet.bounces,
      ownerSlot: bullet.ownerSlot,
    });
    return true;
  }

  function spawnBullet(state, tank, events) {
    const dx = Math.cos(tank.angle);
    const dy = Math.sin(tank.angle);
    const bullet = {
      id: state.nextBulletId++,
      ownerSlot: tank.slot,
      x: tank.x,
      y: tank.y,
      vx: dx * C.BULLET_SPEED,
      vy: dy * C.BULLET_SPEED,
      bounces: 0,
      traveledDist: 0,
      life: C.BULLET_LIFETIME,
    };

    // 포신 끝까지 서브스테핑 전진 (벽 밀착 시 벽 관통 방지 & 즉시 도탄 처리)
    const emergenceSteps = Math.ceil(C.MUZZLE_OFFSET / C.BULLET_SUBSTEP_MAX);
    const stepLen = C.MUZZLE_OFFSET / emergenceSteps;
    for (let s = 0; s < emergenceSteps; s++) {
      const spd = Math.hypot(bullet.vx, bullet.vy) || C.BULLET_SPEED;
      bullet.x += (bullet.vx / spd) * stepLen;
      bullet.y += (bullet.vy / spd) * stepLen;
      bullet.traveledDist += stepLen;
      checkBulletWallBounce(bullet, state.maze, events);
      if (bullet.bounces > C.BULLET_MAX_BOUNCES) return;
    }

    state.bullets.push(bullet);
    events.push({
      kind: 'fire',
      slot: tank.slot,
      x: tank.x + dx * C.MUZZLE_OFFSET,
      y: tank.y + dy * C.MUZZLE_OFFSET,
      angle: tank.angle,
    });
  }

  function stepTank(state, tank, input, dt, events) {
    if (!tank.alive) {
      tank.vx = 0;
      tank.vy = 0;
      return;
    }

    tank.stunTimer = Math.max(0, tank.stunTimer - dt);
    tank.cooldownTimer = Math.max(0, tank.cooldownTimer - dt);
    tank.fireBufferTimer = Math.max(0, tank.fireBufferTimer - dt);
    tank.recoilAnim = Math.max(0, tank.recoilAnim - dt * 4.4);
    tank.hitFlashTimer = Math.max(0, tank.hitFlashTimer - dt);
    tank.invulnTimer = Math.max(0, tank.invulnTimer - dt);

    if (input.fireEdge) {
      tank.fireBufferTimer = C.FIRE_BUFFER_SEC;
    }

    // 발사 반동 경직 중에는 이동 및 회전 불가
    if (tank.stunTimer > 0) {
      tank.vx = 0;
      tank.vy = 0;
    } else if (input.direct) {
      const dx = input.dx || 0;
      const dy = input.dy || 0;
      const mag = Math.min(1, Math.hypot(dx, dy));
      const aimTurn = clamp(input.aimTurn || 0, -1, 1);

      if (aimTurn !== 0) {
        tank.angle = normalizeAngle(tank.angle + aimTurn * C.TANK_FINE_TURN_SPEED * dt);
      } else if (mag > 0.05) {
        const targetAng = Math.atan2(dy, dx);
        const diff = normalizeAngle(targetAng - tank.angle);
        const maxStep = C.TANK_DIRECT_TURN_SPEED * dt;
        tank.angle =
          Math.abs(diff) <= maxStep
            ? targetAng
            : normalizeAngle(tank.angle + (diff > 0 ? maxStep : -maxStep));
      }

      if (mag > 0.05 && !input.aimOnly) {
        const inv = 1 / Math.hypot(dx, dy);
        const speed = C.TANK_FORWARD_SPEED * mag;
        tank.vx = dx * inv * speed;
        tank.vy = dy * inv * speed;
        tank.x += tank.vx * dt;
        tank.y += tank.vy * dt;
        tank.treadOffset += speed * dt;
        resolveTankWalls(tank, state.maze);
      } else {
        tank.vx = 0;
        tank.vy = 0;
      }
    } else {
      const move = clamp(input.move || 0, -1, 1);
      const turn = clamp(input.turn || 0, -1, 1);

      tank.angle = normalizeAngle(tank.angle + turn * C.TANK_TURN_SPEED * dt);
      const speed = move >= 0 ? move * C.TANK_FORWARD_SPEED : move * C.TANK_REVERSE_SPEED;
      tank.vx = Math.cos(tank.angle) * speed;
      tank.vy = Math.sin(tank.angle) * speed;
      tank.x += tank.vx * dt;
      tank.y += tank.vy * dt;
      tank.treadOffset += speed * dt;
      resolveTankWalls(tank, state.maze);
    }

    // 현재 살아있는 본인 탄 수 계산
    let ownedCount = 0;
    for (let i = 0; i < state.bullets.length; i++) {
      if (state.bullets[i].ownerSlot === tank.slot) ownedCount++;
    }
    tank.bulletsActive = ownedCount;

    if (
      tank.fireBufferTimer > 0 &&
      tank.cooldownTimer <= 0 &&
      tank.stunTimer <= 0 &&
      ownedCount < C.MAX_ACTIVE_BULLETS
    ) {
      tank.fireBufferTimer = 0;
      tank.stunTimer = C.FIRE_STUN_SEC;
      tank.cooldownTimer = C.FIRE_COOLDOWN_SEC;
      tank.recoilAnim = 1;
      spawnBullet(state, tank, events);
    }
  }

  function applyDamage(tank, killerSlot, cause, events) {
    tank.hp = Math.max(0, tank.hp - 1);
    if (tank.hp > 0) {
      tank.hitFlashTimer = 0.24;
      tank.invulnTimer = cause === 'zone' ? 0 : C.TANK_HIT_INVULN_SEC;
      events.push({
        kind: 'hit',
        victimSlot: tank.slot,
        killerSlot,
        cause,
        hp: tank.hp,
        x: tank.x,
        y: tank.y,
      });
      return;
    }
    tank.alive = false;
    tank.vx = 0;
    tank.vy = 0;
    events.push({
      kind: 'kill',
      victimSlot: tank.slot,
      killerSlot,
      cause,
      x: tank.x,
      y: tank.y,
    });
  }

  function stepBullets(state, dt, events) {
    const hitRadius = C.TANK_RADIUS + C.BULLET_RADIUS - 1.5;
    const hitRadiusSq = hitRadius * hitRadius;
    const moveStep = C.BULLET_SPEED * dt;
    const substeps = Math.max(1, Math.ceil(moveStep / C.BULLET_SUBSTEP_MAX));
    const subDt = dt / substeps;

    for (let i = state.bullets.length - 1; i >= 0; i--) {
      const b = state.bullets[i];
      b.life -= dt;
      if (b.life <= 0) {
        events.push({ kind: 'expire', x: b.x, y: b.y, ownerSlot: b.ownerSlot });
        state.bullets.splice(i, 1);
        continue;
      }

      let removed = false;
      for (let s = 0; s < substeps; s++) {
        b.x += b.vx * subDt;
        b.y += b.vy * subDt;
        b.traveledDist += C.BULLET_SPEED * subDt;

        if (checkBulletWallBounce(b, state.maze, events)) {
          if (b.bounces > C.BULLET_MAX_BOUNCES) {
            events.push({ kind: 'expire', x: b.x, y: b.y, ownerSlot: b.ownerSlot });
            state.bullets.splice(i, 1);
            removed = true;
            break;
          }
        }

        // 탱크 피격 판정
        for (let t = 0; t < state.tanks.length; t++) {
          const tank = state.tanks[t];
          if (!tank.alive || tank.invulnTimer > 0) continue;
          // 1회 이상 도탄 + 최소 이동 거리 이후에만 본인 피격 허용
          if (tank.slot === b.ownerSlot && (b.bounces < 1 || b.traveledDist < 32)) {
            continue;
          }
          const dx = tank.x - b.x;
          const dy = tank.y - b.y;
          if (dx * dx + dy * dy <= hitRadiusSq) {
            applyDamage(tank, b.ownerSlot, tank.slot === b.ownerSlot ? 'self' : 'bullet', events);
            state.bullets.splice(i, 1);
            removed = true;
            break;
          }
        }
        if (removed) break;
      }
    }

    // 탄 개수 재동기화
    for (let t = 0; t < state.tanks.length; t++) {
      state.tanks[t].bulletsActive = 0;
    }
    for (let i = 0; i < state.bullets.length; i++) {
      const owner = state.tanks[state.bullets[i].ownerSlot];
      if (owner) owner.bulletsActive++;
    }
  }

  function stepZone(state, dt, events) {
    state.roundElapsed += dt;
    if (!state.zoneWarned && state.roundElapsed >= C.ZONE_WARN_START_SEC) {
      state.zoneWarned = true;
      events.push({ kind: 'zoneWarn' });
    }
    if (state.roundElapsed >= C.ZONE_SHRINK_START_SEC) {
      if (!state.zoneActive) {
        state.zoneActive = true;
        events.push({ kind: 'zoneStart' });
      }
      const progress = clamp((state.roundElapsed - C.ZONE_SHRINK_START_SEC) / C.ZONE_SHRINK_DURATION, 0, 1);
      state.zoneRadius = state.zoneMaxRadius + (C.ZONE_MIN_RADIUS - state.zoneMaxRadius) * progress;
    }

    const cx = C.ARENA_W * 0.5;
    const cy = C.ARENA_H * 0.5;
    for (let i = 0; i < state.tanks.length; i++) {
      const tank = state.tanks[i];
      if (!tank.alive) continue;
      const dist = Math.hypot(tank.x - cx, tank.y - cy);
      if (state.zoneActive && dist > state.zoneRadius - C.TANK_RADIUS * 0.35) {
        tank.zoneExposure += dt;
        if (tank.zoneExposure >= C.ZONE_GRACE_SEC) {
          applyDamage(tank, -1, 'zone', events);
          if (tank.alive) {
            tank.zoneExposure = C.ZONE_GRACE_SEC * 0.5;
          }
        }
      } else {
        tank.zoneExposure = Math.max(0, tank.zoneExposure - dt * 1.4);
      }
    }
  }

  function stepRound(state, inputsBySlot, dt) {
    const events = [];

    for (let i = 0; i < state.tanks.length; i++) {
      const tank = state.tanks[i];
      const inp = inputsBySlot[tank.slot] || { move: 0, turn: 0, fireEdge: false };
      stepTank(state, tank, inp, dt, events);
    }

    resolveTankCollisions(state.tanks, state.maze);
    stepBullets(state, dt, events);
    stepZone(state, dt, events);

    // 생존 탱크 집계
    const aliveTanks = [];
    for (let i = 0; i < state.tanks.length; i++) {
      if (state.tanks[i].alive) aliveTanks.push(state.tanks[i]);
    }

    let roundWinner = null; // null = 진행중, -1 = 무승부, 0..3 = 승자 슬롯
    if (aliveTanks.length <= 1) {
      if (state.roundEndTimer < 0) {
        state.roundEndTimer = aliveTanks.length === 0 ? 0.35 : C.ROUND_END_SUSPENSE_SEC;
      } else {
        state.roundEndTimer -= dt;
      }
      if (state.roundEndTimer <= 0) {
        roundWinner = aliveTanks.length === 1 ? aliveTanks[0].slot : -1;
      }
    } else {
      state.roundEndTimer = -1;
    }

    return { events, roundWinner };
  }

  window.RicochetPhysics = {
    ZONE_MAX_RADIUS,
    normalizeAngle,
    createRoundState,
    stepRound,
  };
})();
