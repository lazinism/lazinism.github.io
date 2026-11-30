(() => {
  'use strict';

  const C = window.RicochetConst;
  const M = window.RicochetMaze;
  const P = window.RicochetPhysics;

  function toCell(val, maxIdx) {
    return Math.max(0, Math.min(maxIdx, Math.floor(val / C.CELL_SIZE)));
  }

  function findBfsPath(maze, startC, startR, goalC, goalR) {
    if (startC === goalC && startR === goalR) return [];
    const { cols, rows } = maze;
    const total = cols * rows;
    const visited = new Uint8Array(total);
    const parent = new Int16Array(total).fill(-1);
    const queue = [];
    const startIdx = startR * cols + startC;
    const goalIdx = goalR * cols + goalC;

    visited[startIdx] = 1;
    queue.push(startIdx);

    let head = 0;
    let found = false;
    while (head < queue.length) {
      const cur = queue[head++];
      if (cur === goalIdx) {
        found = true;
        break;
      }
      const cr = Math.floor(cur / cols);
      const cc = cur % cols;
      const neighbors = M.getOpenNeighbors(maze, cc, cr);
      for (let i = 0; i < neighbors.length; i++) {
        const n = neighbors[i];
        const nIdx = n.r * cols + n.c;
        if (!visited[nIdx]) {
          visited[nIdx] = 1;
          parent[nIdx] = cur;
          queue.push(nIdx);
        }
      }
    }

    if (!found) return [];
    const path = [];
    let cur = goalIdx;
    while (cur !== -1 && cur !== startIdx) {
      path.push({ c: cur % cols, r: Math.floor(cur / cols) });
      cur = parent[cur];
    }
    path.reverse();
    return path;
  }

  // 탄도 예측(최대 2회 도탄)으로 적 명중 여부 및 아슬아슬한 자폭 위험 검사
  function traceShot(state, shooter, angle, maxBounces = 2, maxDist = 460) {
    const step = 6;
    let x = shooter.x;
    let y = shooter.y;
    let vx = Math.cos(angle);
    let vy = Math.sin(angle);
    let bounces = 0;
    let traveled = 0;
    const minWallDist = C.WALL_HALF + C.BULLET_RADIUS;
    const minWallDistSq = minWallDist * minWallDist;

    while (traveled < maxDist) {
      x += vx * step;
      y += vy * step;
      traveled += step;

      // 벽 반사 검사
      for (let i = 0; i < state.maze.segments.length; i++) {
        const s = state.maze.segments[i];
        if (
          x < s.minX - minWallDist ||
          x > s.maxX + minWallDist ||
          y < s.minY - minWallDist ||
          y > s.maxY + minWallDist
        ) {
          continue;
        }
        const hit = M.closestPointOnSegment(x, y, s);
        if (hit.distSq < minWallDistSq && vx * hit.nx + vy * hit.ny < 0) {
          // 포신 코앞(30px 이내) 수직 반사 시 자폭 위험 회피
          if (traveled < 30 && Math.abs(vx * hit.nx + vy * hit.ny) > 0.65) {
            return { hitEnemy: false, selfRisk: true, bounces };
          }
          x = hit.cx + hit.nx * (minWallDist + 0.1);
          y = hit.cy + hit.ny * (minWallDist + 0.1);
          const vn = vx * hit.nx + vy * hit.ny;
          vx -= 2 * vn * hit.nx;
          vy -= 2 * vn * hit.ny;
          bounces++;
          if (bounces > maxBounces) {
            return { hitEnemy: false, selfRisk: false, bounces };
          }
          break;
        }
      }

      // 자폭 여부 검사
      if (bounces >= 1 && traveled >= 32) {
        const sdx = shooter.x - x;
        const sdy = shooter.y - y;
        if (sdx * sdx + sdy * sdy < (C.TANK_RADIUS + 8) * (C.TANK_RADIUS + 8)) {
          return { hitEnemy: false, selfRisk: true, bounces };
        }
      }

      // 적 명중 여부 검사
      for (let t = 0; t < state.tanks.length; t++) {
        const enemy = state.tanks[t];
        if (!enemy.alive || enemy.slot === shooter.slot) continue;
        const edx = enemy.x - x;
        const edy = enemy.y - y;
        if (edx * edx + edy * edy < (C.TANK_RADIUS + 4) * (C.TANK_RADIUS + 4)) {
          return { hitEnemy: true, selfRisk: false, bounces, dist: traveled };
        }
      }
    }

    return { hitEnemy: false, selfRisk: false, bounces };
  }

  function findThreatBullet(state, tank, prof) {
    let worst = null;
    let bestTime = prof.evadeTime;
    for (let i = 0; i < state.bullets.length; i++) {
      const b = state.bullets[i];
      if (b.ownerSlot === tank.slot && (b.bounces < 1 || b.traveledDist < 32)) continue;
      const dx = tank.x - b.x;
      const dy = tank.y - b.y;
      const dist = Math.hypot(dx, dy);
      if (dist > prof.evadeDist) continue;
      const dot = dx * b.vx + dy * b.vy;
      if (dot <= 0) continue;
      const t = dot / (C.BULLET_SPEED * C.BULLET_SPEED);
      if (t > bestTime) continue;
      const px = b.x + b.vx * t - tank.x;
      const py = b.y + b.vy * t - tank.y;
      if (px * px + py * py < (C.TANK_RADIUS + 14) * (C.TANK_RADIUS + 14)) {
        bestTime = t;
        worst = b;
      }
    }
    return worst;
  }

  function computeInput(state, tank, dt) {
    if (!tank.alive) return { move: 0, turn: 0, fireEdge: false };

    const prof = C.AI_PROFILES[tank.aiProfile] || C.AI_PROFILES.balanced;
    const ai = tank.aiState;
    ai.thinkTimer -= dt;

    // 끼임 감지 및 탈출
    if (ai.unstickTimer > 0) {
      ai.unstickTimer -= dt;
      return { move: -0.9, turn: ai.unstickTurn, fireEdge: false };
    }

    if (tank.stunTimer <= 0 && Math.abs(ai.cachedMove) > 0.25) {
      const moved = Math.hypot(tank.x - ai.lastX, tank.y - ai.lastY);
      if (moved < 18 * dt) {
        ai.stuckTimer += dt;
        if (ai.stuckTimer > 0.45) {
          ai.stuckTimer = 0;
          ai.unstickTimer = 0.38;
          ai.unstickTurn = Math.random() < 0.5 ? -1 : 1;
        }
      } else {
        ai.stuckTimer = Math.max(0, ai.stuckTimer - dt * 2);
      }
    }
    ai.lastX = tank.x;
    ai.lastY = tank.y;

    if (ai.thinkTimer > 0) {
      const fire = ai.cachedFire;
      ai.cachedFire = false;
      return { move: ai.cachedMove, turn: ai.cachedTurn, fireEdge: fire };
    }
    ai.thinkTimer = 0.1 + Math.random() * 0.05;

    // 1. 위험 탄환 회피 우선
    const threat = findThreatBullet(state, tank, prof);
    if (threat) {
      const bx = threat.vx / C.BULLET_SPEED;
      const by = threat.vy / C.BULLET_SPEED;
      const cross = bx * (tank.y - threat.y) - by * (tank.x - threat.x);
      const evadeAngle = Math.atan2(by, bx) + (cross >= 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
      const diff = P.normalizeAngle(evadeAngle - tank.angle);
      ai.cachedTurn = Math.abs(diff) < 0.15 ? 0 : diff > 0 ? 1 : -1;
      ai.cachedMove = Math.abs(diff) > Math.PI * 0.55 ? -1 : 1;
      ai.cachedFire = false;
      return { move: ai.cachedMove, turn: ai.cachedTurn, fireEdge: false };
    }

    // 2. 성격에 따른 타겟 선정 (가장 가까운 적 vs 체력 낮은 어부지리 타겟)
    let target = null;
    let bestScore = Infinity;
    let bestDist = Infinity;
    let aliveEnemies = 0;
    for (let i = 0; i < state.tanks.length; i++) {
      const other = state.tanks[i];
      if (!other.alive || other.slot === tank.slot) continue;
      aliveEnemies++;
      const d = Math.hypot(other.x - tank.x, other.y - tank.y);
      const score = prof.targetMode === 'weakest' ? other.hp * 260 + d : d;
      if (score < bestScore) {
        bestScore = score;
        bestDist = d;
        target = other;
      }
    }

    if (!target) {
      ai.cachedMove = 0;
      ai.cachedTurn = 0;
      ai.cachedFire = false;
      return { move: 0, turn: 0, fireEdge: false };
    }

    // 3. 사격 가능 판정 (성격별 도탄 사거리·탄 상한 반영)
    let wantFire = false;
    if (tank.cooldownTimer <= 0 && tank.bulletsActive < prof.maxBullets) {
      const currentTrace = traceShot(state, tank, tank.angle, 2, prof.traceDist);
      if (currentTrace.hitEnemy && !currentTrace.selfRisk) {
        wantFire = true;
      } else {
        const directAngle = Math.atan2(target.y - tank.y, target.x - tank.x);
        const hasDirect = M.hasLineOfSight(state.maze, tank.x, tank.y, target.x, target.y, C.BULLET_RADIUS + 1);
        if (hasDirect && Math.abs(P.normalizeAngle(directAngle - tank.angle)) < prof.aimTol) {
          wantFire = true;
        }
      }
    }

    // 4. 이동 목표 결정 (자기장 안전 구역 우선 -> 성격별 거리 유지/추격)
    const cx = C.ARENA_W * 0.5;
    const cy = C.ARENA_H * 0.5;
    const distCenter = Math.hypot(tank.x - cx, tank.y - cy);
    const needZone =
      (state.zoneActive || state.zoneWarned) && distCenter > state.zoneRadius * prof.zoneRatio;

    const myC = toCell(tank.x, state.maze.cols - 1);
    const myR = toCell(tank.y, state.maze.rows - 1);
    const goalC = needZone
      ? Math.floor(state.maze.cols / 2)
      : toCell(target.x, state.maze.cols - 1);
    const goalR = needZone
      ? Math.floor(state.maze.rows / 2)
      : toCell(target.y, state.maze.rows - 1);

    let aimX = target.x;
    let aimY = target.y;
    let desiredMove = 1;

    const hasDirectSight =
      !needZone &&
      bestDist < 330 &&
      M.hasLineOfSight(state.maze, tank.x, tank.y, target.x, target.y, C.TANK_RADIUS + 2);

    if (hasDirectSight) {
      aimX = target.x;
      aimY = target.y;
      const passiveHold = prof.targetMode === 'weakest' && aliveEnemies >= 2 && target.hp >= C.TANK_MAX_HP;
      if (prof.retreatDist > 0 && bestDist < prof.retreatDist) {
        desiredMove = -0.85;
      } else if (bestDist < prof.stopDist || (passiveHold && bestDist < prof.stopDist + 45)) {
        desiredMove = passiveHold ? -0.45 : 0;
      }
    } else {
      const path = findBfsPath(state.maze, myC, myR, goalC, goalR);
      if (path.length >= 2) {
        const p2 = M.cellCenter(state.maze, path[1].c, path[1].r);
        if (M.hasLineOfSight(state.maze, tank.x, tank.y, p2.x, p2.y, C.TANK_RADIUS + 2)) {
          aimX = p2.x;
          aimY = p2.y;
        } else {
          const p1 = M.cellCenter(state.maze, path[0].c, path[0].r);
          aimX = p1.x;
          aimY = p1.y;
        }
      } else if (path.length === 1) {
        const p1 = M.cellCenter(state.maze, path[0].c, path[0].r);
        aimX = p1.x;
        aimY = p1.y;
      }
    }

    // 적에게 막혔거나 도탄각 조준 기회 탐색
    let targetAngle = Math.atan2(aimY - tank.y, aimX - tank.x);
    if (!hasDirectSight && !needZone && bestDist < prof.traceDist - 40) {
      const probes = prof.bankProbes;
      for (let i = 0; i < probes.length; i++) {
        const probeAng = P.normalizeAngle(targetAngle + probes[i]);
        const tr = traceShot(state, tank, probeAng, 2, prof.traceDist - 30);
        if (tr.hitEnemy && !tr.selfRisk) {
          targetAngle = probeAng;
          desiredMove = prof.retreatDist > 0 ? 0.1 : 0.35;
          break;
        }
      }
    }

    const diff = P.normalizeAngle(targetAngle - tank.angle);
    let turn = 0;
    if (Math.abs(diff) > 0.08) {
      turn = diff > 0 ? 1 : -1;
    }
    if (Math.abs(diff) > 1.15 && desiredMove > 0) {
      desiredMove = 0.15; // 급회전 시 제자리 회전 우선
    }

    ai.cachedTurn = turn;
    ai.cachedMove = desiredMove;
    ai.cachedFire = wantFire;

    const fireNow = ai.cachedFire;
    ai.cachedFire = false;
    return { move: ai.cachedMove, turn: ai.cachedTurn, fireEdge: fireNow };
  }

  window.RicochetAI = {
    computeInput,
  };
})();
