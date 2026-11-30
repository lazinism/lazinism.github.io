(() => {
  'use strict';

  const { PLAYER_COLORS, THROW_TYPES, GOAL_POS, HOME_POS } = window.YutConst;
  const { NODES, BOARD_EDGES } = window.YutBoard;

  // Goal gate virtual coordinates near node 0 (bottom-right)
  const GOAL_GATE_POS = { x: 0.94, y: 0.945 };

  class YutRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.size = 600;
      this.dpr = 1;
      this.time = 0;

      // Visual animations state
      this.yutAnim = null;     // { active, startAt, duration, resultType, sticks: [...] }
      this.particles = [];     // { x, y, vx, vy, color, size, life, maxLife }
      this.banner = null;      // { text, sub, color, startAt, duration }
      this.shakeTime = 0;
      this.pieceAnim = null;   // { pieceIds, fromPos, path, startAt, stepMs }
      this.lastFrame = performance.now();
    }

    resize() {
      const rect = this.canvas.parentElement.getBoundingClientRect();
      const side = Math.max(240, Math.floor(Math.min(rect.width, rect.height)));
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.size = side;
      this.canvas.width = Math.floor(side * this.dpr);
      this.canvas.height = Math.floor(side * this.dpr);
      this.canvas.style.width = `${side}px`;
      this.canvas.style.height = `${side}px`;
    }

    px(norm) {
      return norm * this.size;
    }

    triggerYutAnim(throwTypeId) {
      const typeInfo = THROW_TYPES[throwTypeId] || THROW_TYPES.DO;
      // Determine stick faces (0 = rounded back, 1 = flat belly, 2 = flat belly with X mark)
      // Stick 0 is the marked Backdo stick.
      let faces = [0, 0, 0, 0];
      if (throwTypeId === 'DO') faces = [0, 1, 0, 0];
      else if (throwTypeId === 'BACKDO') faces = [2, 0, 0, 0];
      else if (throwTypeId === 'GAE') faces = [1, 1, 0, 0];
      else if (throwTypeId === 'GEOL') faces = [1, 1, 1, 0];
      else if (throwTypeId === 'YUT') faces = [1, 1, 1, 1];
      else if (throwTypeId === 'MO') faces = [0, 0, 0, 0];
      else if (throwTypeId === 'NAK') faces = [0, 1, 0, 1];

      // Shuffle sticks except keeping Backdo stick index deterministic visually
      const sticks = faces.map((face, i) => ({
        isMarkedStick: i === 0,
        face,
        angle: (Math.random() - 0.5) * 0.45,
        spin: (Math.random() > 0.5 ? 1 : -1) * (10 + Math.random() * 6),
        offsetX: (i - 1.5) * 0.095 + (Math.random() - 0.5) * 0.018,
        offsetY: (Math.random() - 0.5) * 0.04,
      }));
      if (throwTypeId === 'NAK') {
        sticks[3].offsetX += 0.16;
        sticks[3].offsetY += 0.12;
        sticks[3].angle += 0.9;
      }

      this.yutAnim = {
        active: true,
        startAt: performance.now(),
        duration: 1150,
        resultType: throwTypeId,
        typeInfo,
        sticks,
      };
    }

    triggerBanner(text, sub = '', color = '#fbbf24', duration = 1500) {
      this.banner = {
        text,
        sub,
        color,
        startAt: performance.now(),
        duration,
      };
    }

    triggerBurst(normX, normY, color = '#fbbf24', count = 24, shake = false) {
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const spd = 0.12 + Math.random() * 0.35;
        this.particles.push({
          x: normX,
          y: normY,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          color,
          size: 2.5 + Math.random() * 4.5,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.35,
        });
      }
      if (shake) {
        this.shakeTime = 0.32;
      }
    }

    triggerPieceSlide(pieceIds, fromPos, path) {
      if (!path || path.length === 0) return;
      this.pieceAnim = {
        pieceIds: new Set(pieceIds),
        fromPos,
        path,
        startAt: performance.now(),
        stepMs: 95,
      };
    }

    hitTest(clientX, clientY, renderState) {
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      const nx = (clientX - rect.left) / rect.width;
      const ny = (clientY - rect.top) / rect.height;

      // 1. Check Goal Gate if any preview isFinish
      if (renderState && renderState.movePreviews) {
        const finishOpt = renderState.movePreviews.find((m) => m.isFinish);
        if (finishOpt) {
          const dx = nx - GOAL_GATE_POS.x;
          const dy = ny - GOAL_GATE_POS.y;
          if (dx * dx + dy * dy <= 0.068 * 0.068) {
            return { type: 'goal', optionIdx: finishOpt.optionIdx };
          }
        }

        // 2. Check destination preview nodes first (so clicking highlighted destination moves!)
        for (const prev of renderState.movePreviews) {
          if (prev.dest === GOAL_POS) continue;
          const node = NODES[prev.dest];
          if (!node) continue;
          const dx = nx - node.x;
          const dy = ny - node.y;
          if (dx * dx + dy * dy <= 0.062 * 0.062) {
            return { type: 'dest', nodeId: prev.dest, optionIdx: prev.optionIdx };
          }
        }
      }

      // 3. Check board nodes (also catches pieces on board!)
      let closestNode = -1;
      let bestDist = 0.058 * 0.058;
      for (let i = 0; i < NODES.length; i++) {
        const dx = nx - NODES[i].x;
        const dy = ny - NODES[i].y;
        const d = dx * dx + dy * dy;
        if (d < bestDist) {
          bestDist = d;
          closestNode = i;
        }
      }

      if (closestNode >= 0) {
        return { type: 'node', nodeId: closestNode };
      }

      return null;
    }

    render(renderState) {
      const now = performance.now();
      const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
      this.lastFrame = now;
      this.time += dt;

      const ctx = this.ctx;
      const s = this.size;

      ctx.save();
      ctx.scale(this.dpr, this.dpr);

      // Screen shake
      if (this.shakeTime > 0) {
        this.shakeTime = Math.max(0, this.shakeTime - dt);
        const mag = (this.shakeTime / 0.32) * 7;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      ctx.clearRect(-20, -20, s + 40, s + 40);

      this.drawBoardSurface(ctx, s, renderState);
      this.drawEdges(ctx, s);
      this.drawNodes(ctx, s, renderState);
      this.drawObjects(ctx, s, renderState);
      this.drawPieces(ctx, s, renderState, now);
      this.drawMovePreviews(ctx, s, renderState);
      this.drawParticles(ctx, s, dt);
      this.drawYutOverlay(ctx, s, now);
      this.drawBannerOverlay(ctx, s, now);

      ctx.restore();
    }

    drawBoardSurface(ctx, s, renderState) {
      const pad = s * 0.03;
      const w = s - pad * 2;
      const rad = s * 0.05;

      // Lacquer wood & night sky backdrop
      const grad = ctx.createRadialGradient(s * 0.5, s * 0.45, s * 0.05, s * 0.5, s * 0.5, s * 0.68);
      grad.addColorStop(0, '#13203d');
      grad.addColorStop(0.65, '#0b1326');
      grad.addColorStop(1, '#060a16');

      this.roundRect(ctx, pad, pad, w, w, rad);
      ctx.fillStyle = grad;
      ctx.fill();

      // Subtle concentric traditional pattern in center
      ctx.save();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.06)';
      ctx.lineWidth = 1.5;
      for (let r = 0.14; r <= 0.38; r += 0.12) {
        ctx.beginPath();
        ctx.arc(s * 0.5, s * 0.5, s * r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // Outer Dancheong gold border
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.34)';
      ctx.lineWidth = 2;
      this.roundRect(ctx, pad, pad, w, w, rad);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(34, 211, 238, 0.16)';
      ctx.lineWidth = 1;
      this.roundRect(ctx, pad + 6, pad + 6, w - 12, w - 12, Math.max(6, rad - 4));
      ctx.stroke();

      // Board fold flash tint if active
      if (renderState && renderState.foldNoticeAt && performance.now() - renderState.foldNoticeAt < 900) {
        ctx.fillStyle = 'rgba(232, 121, 249, 0.14)';
        this.roundRect(ctx, pad, pad, w, w, rad);
        ctx.fill();
      }
    }

    drawEdges(ctx, s) {
      ctx.save();
      // Outer lines
      ctx.lineCap = 'round';
      BOARD_EDGES.forEach(([a, b]) => {
        const na = NODES[a];
        const nb = NODES[b];
        const isDiag = na.isDiag || nb.isDiag || (a === 22 || b === 22);
        ctx.beginPath();
        ctx.moveTo(na.x * s, na.y * s);
        ctx.lineTo(nb.x * s, nb.y * s);
        ctx.strokeStyle = isDiag ? 'rgba(56, 189, 248, 0.25)' : 'rgba(226, 232, 240, 0.22)';
        ctx.lineWidth = isDiag ? Math.max(2, s * 0.005) : Math.max(2.5, s * 0.0065);
        ctx.stroke();
      });

      // Subtle directional flow indicators at start (0->1) and shortcut corners
      this.drawArrowHint(ctx, NODES[0], NODES[1], s, 'rgba(34, 211, 238, 0.45)');
      this.drawArrowHint(ctx, NODES[5], NODES[20], s, 'rgba(251, 191, 36, 0.42)');
      this.drawArrowHint(ctx, NODES[10], NODES[25], s, 'rgba(251, 191, 36, 0.42)');
      this.drawArrowHint(ctx, NODES[22], NODES[27], s, 'rgba(244, 114, 182, 0.5)');
      ctx.restore();
    }

    drawArrowHint(ctx, from, to, s, color) {
      const mx = (from.x * 0.55 + to.x * 0.45) * s;
      const my = (from.y * 0.55 + to.y * 0.45) * s;
      const ang = Math.atan2(to.y - from.y, to.x - from.x);
      const sz = Math.max(4, s * 0.011);
      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(ang);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(sz, 0);
      ctx.lineTo(-sz * 0.7, -sz * 0.65);
      ctx.lineTo(-sz * 0.7, sz * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    drawNodes(ctx, s, renderState) {
      const targetTileMode = renderState && renderState.promptMode === 'TARGET_TILE';

      NODES.forEach((n) => {
        const cx = n.x * s;
        const cy = n.y * s;
        const r = n.isCorner ? s * 0.036 : n.isDiag ? s * 0.022 : s * 0.024;

        // Outer halo for key corners
        if (n.isCorner) {
          ctx.beginPath();
          ctx.arc(cx, cy, r * 1.24, 0, Math.PI * 2);
          ctx.fillStyle = n.id === 0
            ? 'rgba(34, 211, 238, 0.16)'
            : n.isCenter
              ? 'rgba(244, 114, 182, 0.16)'
              : 'rgba(251, 191, 36, 0.13)';
          ctx.fill();
        }

        // Main circle
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fillStyle = n.isCorner ? '#182647' : '#101a34';
        ctx.fill();

        ctx.lineWidth = n.isCorner ? 2.2 : 1.5;
        if (n.id === 0) ctx.strokeStyle = '#22d3ee';
        else if (n.isCenter) ctx.strokeStyle = '#f472b6';
        else if (n.isShortcut) ctx.strokeStyle = '#fbbf24';
        else if (n.isCorner) ctx.strokeStyle = '#94a3b8';
        else ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
        ctx.stroke();

        // Target tile mode pulsing ring
        if (targetTileMode) {
          const pulse = 0.5 + 0.5 * Math.sin(this.time * 6);
          ctx.beginPath();
          ctx.arc(cx, cy, r + 4 + pulse * 3, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(244, 63, 94, 0.55)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        // Corner labels
        if (n.isCorner) {
          ctx.fillStyle = n.id === 0 ? '#67e8f9' : n.isCenter ? '#f9a8d4' : '#fde68a';
          ctx.font = `800 ${Math.max(9, Math.round(s * 0.021))}px Pretendard, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          if (n.id === 0) {
            ctx.fillText('출발', cx, cy);
          } else if (n.id === 22) {
            ctx.fillText('방', cx, cy);
          } else if (n.id === 5 || n.id === 10) {
            ctx.fillText('⚡', cx, cy + 1);
          } else {
            ctx.fillText('모', cx, cy);
          }
        }
      });

      // Draw subtle "참먹이" helper tag under node 0
      ctx.fillStyle = 'rgba(103, 232, 249, 0.72)';
      ctx.font = `700 ${Math.max(9, Math.round(s * 0.018))}px Pretendard, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('참먹이(도착)', NODES[0].x * s - s * 0.01, NODES[0].y * s + s * 0.058);
    }

    drawObjects(ctx, s, renderState) {
      if (!renderState) return;
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 5);

      // Bombs (mine_layer)
      (renderState.traps || []).forEach((t) => {
        const node = NODES[t.pos];
        if (!node) return;
        const cx = node.x * s;
        const cy = node.y * s;
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, s * 0.032 + pulse * 2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(244, 63, 94, 0.22)';
        ctx.fill();
        ctx.font = `${Math.round(s * 0.034)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('💣', cx, cy - s * 0.024);
        ctx.restore();
      });

      // Sharpshooter crosshairs
      (renderState.shots || []).forEach((sh) => {
        const node = NODES[sh.pos];
        if (!node) return;
        const cx = node.x * s;
        const cy = node.y * s;
        const col = PLAYER_COLORS[sh.owner]?.primary || '#f43f5e';
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(cx, cy, s * 0.043 + pulse * 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = `${Math.round(s * 0.03)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🎯', cx + s * 0.024, cy - s * 0.026);
        ctx.restore();
      });

      // Summoned Demon (마신)
      if (renderState.demon && renderState.demon.pos >= 0 && renderState.demon.pos < 29) {
        const node = NODES[renderState.demon.pos];
        const cx = node.x * s;
        const cy = node.y * s;
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, s * 0.042 + pulse * 4, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(168, 85, 247, 0.28)';
        ctx.fill();
        ctx.strokeStyle = '#e879f9';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.font = `${Math.round(s * 0.044)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('😈', cx, cy);
        ctx.restore();
      }
    }

    drawPieces(ctx, s, renderState, now) {
      if (!renderState || !renderState.players) return;

      // Collect visible stacks grouped by node
      const byNode = new Map();
      const viewerIdx = renderState.viewerIndex;
      const teamMode = !!renderState.teamMode;
      const viewerTeam = viewerIdx >= 0 ? renderState.players[viewerIdx]?.team : -1;

      renderState.players.forEach((pl) => {
        const isFogged = pl.fogTurns > 0 && pl.index !== viewerIdx && !(teamMode && pl.team === viewerTeam);
        if (isFogged) return;

        // Group own pieces on same board node
        const nodeMap = new Map();
        pl.pieces.forEach((p) => {
          if (p.pos < 0 || p.pos >= GOAL_POS) return;
          if (!nodeMap.has(p.pos)) nodeMap.set(p.pos, []);
          nodeMap.get(p.pos).push(p);
        });

        nodeMap.forEach((pieces, pos) => {
          if (!byNode.has(pos)) byNode.set(pos, []);
          byNode.get(pos).push({ player: pl, pieces });
        });
      });

      const selectedId = renderState.selectedPieceId;

      byNode.forEach((stacks, pos) => {
        const node = NODES[pos];
        if (!node) return;
        const totalStacks = stacks.length;

        stacks.forEach((stk, idx) => {
          let drawX = node.x;
          let drawY = node.y;

          // If multiple players share a node (rare), spread them
          if (totalStacks > 1) {
            const ang = (Math.PI * 2 * idx) / totalStacks;
            drawX += Math.cos(ang) * 0.024;
            drawY += Math.sin(ang) * 0.024;
          }

          // Piece slide animation override
          if (this.pieceAnim && stk.pieces.some((p) => this.pieceAnim.pieceIds.has(p.id))) {
            const elapsed = now - this.pieceAnim.startAt;
            const totalSteps = this.pieceAnim.path.length;
            const stepFloat = elapsed / this.pieceAnim.stepMs;
            if (stepFloat >= totalSteps) {
              this.pieceAnim = null;
            } else {
              const stepIdx = Math.floor(stepFloat);
              const t = stepFloat - stepIdx;
              const prevId = stepIdx === 0 ? this.pieceAnim.fromPos : this.pieceAnim.path[stepIdx - 1];
              const nextId = this.pieceAnim.path[stepIdx];
              const pA = prevId < 0 ? NODES[0] : (NODES[prevId] || NODES[0]);
              const pB = nextId === GOAL_POS ? GOAL_GATE_POS : (NODES[nextId] || NODES[0]);
              drawX = pA.x + (pB.x - pA.x) * t;
              drawY = pA.y + (pB.y - pA.y) * t - Math.sin(t * Math.PI) * 0.025;
            }
          }

          const cx = drawX * s;
          const cy = drawY * s;
          const col = PLAYER_COLORS[stk.player.index] || PLAYER_COLORS[0];
          const isSelected = stk.pieces.some((p) => p.id === selectedId);
          const rad = s * 0.032;

          ctx.save();

          // Clean selection ring (no glow or pulsing light)
          if (isSelected) {
            ctx.beginPath();
            ctx.arc(cx, cy, rad * 1.32, 0, Math.PI * 2);
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2.5;
            ctx.stroke();
          }

          // Subtle drop shadow
          ctx.beginPath();
          ctx.arc(cx, cy + 2, rad, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
          ctx.fill();

          // Solid flat player-color token body (no specular glow)
          const hasGhost = stk.pieces.some((p) => p.ghostShield);
          ctx.globalAlpha = hasGhost ? 0.8 : 1;
          ctx.beginPath();
          ctx.arc(cx, cy, rad, 0, Math.PI * 2);
          ctx.fillStyle = col.primary;
          ctx.fill();

          // Crisp inner recess border for clear piece silhouette
          ctx.beginPath();
          ctx.arc(cx, cy, rad * 0.72, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.24)';
          ctx.lineWidth = 1.6;
          ctx.stroke();

          // Outer rim
          const hasGolden = stk.pieces.some((p) => p.isGolden);
          const hasShield = stk.pieces.some((p) => p.shield > 0);
          ctx.beginPath();
          ctx.arc(cx, cy, rad, 0, Math.PI * 2);
          ctx.lineWidth = hasGolden ? 3 : 2.2;
          ctx.strokeStyle = hasGolden ? '#fde047' : hasShield ? '#e0f2fe' : '#f8fafc';
          ctx.stroke();
          ctx.globalAlpha = 1;

          // Only show cat curse icon inside token (no piece numbers)
          if (stk.player.catTurns > 0) {
            ctx.font = `${Math.max(11, Math.round(rad * 0.98))}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('🐱', cx, cy + 0.5);
          }

          // Stack count badge (업기: ×2, ×3, ×4)
          if (stk.pieces.length > 1) {
            const bx = cx + rad * 0.82;
            const by = cy - rad * 0.78;
            ctx.beginPath();
            ctx.arc(bx, by, rad * 0.58, 0, Math.PI * 2);
            ctx.fillStyle = '#0f172a';
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.6;
            ctx.stroke();
            ctx.fillStyle = '#ffffff';
            ctx.font = `900 ${Math.max(9, Math.round(rad * 0.64))}px Pretendard, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(`×${stk.pieces.length}`, bx, by + 0.5);
          }

          // Crown / Shield / Ghost mini icon
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          if (hasGolden) {
            ctx.font = `${Math.round(rad * 0.78)}px sans-serif`;
            ctx.fillText('👑', cx - rad * 0.78, cy - rad * 0.9);
          } else if (hasShield) {
            ctx.font = `${Math.round(rad * 0.72)}px sans-serif`;
            ctx.fillText('🛡️', cx - rad * 0.78, cy - rad * 0.85);
          } else if (hasGhost) {
            ctx.font = `${Math.round(rad * 0.72)}px sans-serif`;
            ctx.fillText('👻', cx - rad * 0.78, cy - rad * 0.85);
          }

          ctx.restore();
        });
      });
    }

    drawMovePreviews(ctx, s, renderState) {
      if (!renderState || !renderState.movePreviews || renderState.movePreviews.length === 0) return;
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 7);

      renderState.movePreviews.forEach((prev) => {
        const pt = prev.isFinish ? GOAL_GATE_POS : NODES[prev.dest];
        if (!pt) return;
        const cx = pt.x * s;
        const cy = pt.y * s;
        const rad = prev.isFinish ? s * 0.048 : s * 0.042;

        ctx.save();

        // Highlight ring
        ctx.beginPath();
        ctx.arc(cx, cy, rad + pulse * 4, 0, Math.PI * 2);
        const ringColor = prev.isFinish
          ? '#fbbf24'
          : prev.isCapture
            ? '#f43f5e'
            : prev.isStack
              ? '#34d399'
              : '#22d3ee';
        ctx.strokeStyle = ringColor;
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(cx, cy, rad * 0.88, 0, Math.PI * 2);
        ctx.fillStyle = prev.isFinish ? 'rgba(251, 191, 36, 0.28)' : 'rgba(34, 211, 238, 0.18)';
        ctx.fill();

        if (prev.isFinish) {
          ctx.font = `900 ${Math.max(10, Math.round(s * 0.023))}px Pretendard, sans-serif`;
          ctx.fillStyle = '#fde68a';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('🏁완주', cx, cy);
        }

        // Badge above destination
        let badge = '';
        if (prev.isCapture) badge = '⚔️잡기!';
        else if (prev.isStack) badge = '🤝업기';
        else if (prev.hasBomb) badge = '💣주의';
        else if (prev.isShortcut) badge = '⚡지름길';
        else if (prev.isFinish) badge = '✨골인!';

        if (badge) {
          const bw = s * 0.105;
          const bh = s * 0.038;
          const bx = Math.min(s - bw - 4, Math.max(4, cx - bw / 2));
          const by = Math.max(4, cy - rad - bh - 5);
          this.roundRect(ctx, bx, by, bw, bh, 8);
          ctx.fillStyle = 'rgba(6, 11, 22, 0.92)';
          ctx.fill();
          ctx.strokeStyle = ringColor;
          ctx.lineWidth = 1.4;
          ctx.stroke();

          ctx.fillStyle = '#f8fafc';
          ctx.font = `800 ${Math.max(9, Math.round(s * 0.02))}px Pretendard, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(badge, bx + bw / 2, by + bh / 2);
        }

        ctx.restore();
      });
    }

    drawParticles(ctx, s, dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          this.particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.95;
        p.vy *= 0.95;
        const alpha = 1 - p.life / p.maxLife;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x * s, p.y * s, p.size * (s / 550), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    drawYutOverlay(ctx, s, now) {
      if (!this.yutAnim) return;
      const elapsed = now - this.yutAnim.startAt;
      if (elapsed > this.yutAnim.duration) {
        this.yutAnim = null;
        return;
      }

      const t = elapsed / this.yutAnim.duration;
      const dropT = Math.min(1, t / 0.38);
      const easeOut = 1 - Math.pow(1 - dropT, 3);
      const alpha = t > 0.8 ? (1 - t) / 0.2 : 1;

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

      // Straw mat backdrop (멍석)
      const mw = s * 0.56;
      const mh = s * 0.36;
      const mx = (s - mw) / 2;
      const my = (s - mh) / 2;
      this.roundRect(ctx, mx, my, mw, mh, 18);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.fill();
      ctx.strokeStyle = this.yutAnim.typeInfo.color;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Draw 4 wooden Yut sticks
      this.yutAnim.sticks.forEach((st) => {
        const sx = s * (0.5 + st.offsetX);
        const bounce = dropT < 1 ? Math.abs(Math.sin(dropT * Math.PI * 2.5)) * s * 0.08 * (1 - dropT) : 0;
        const sy = s * (0.455 + st.offsetY) - bounce;
        const ang = st.angle + (1 - easeOut) * st.spin;
        const w = s * 0.044;
        const h = s * 0.18;

        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(ang);

        this.roundRect(ctx, -w / 2, -h / 2, w, h, w * 0.35);
        if (st.face === 0) {
          // Curved wooden back (darker bark with wood stripes)
          ctx.fillStyle = '#92400e';
          ctx.fill();
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.fillStyle = 'rgba(254, 243, 199, 0.3)';
          ctx.fillRect(-w * 0.12, -h * 0.35, w * 0.24, h * 0.7);
        } else {
          // Flat belly (bright cream wood)
          ctx.fillStyle = '#fef3c7';
          ctx.fill();
          ctx.strokeStyle = '#d97706';
          ctx.lineWidth = 1.6;
          ctx.stroke();

          if (st.face === 2) {
            // Backdo X mark!
            ctx.strokeStyle = '#e11d48';
            ctx.lineWidth = 2.8;
            ctx.beginPath();
            ctx.moveTo(-w * 0.25, -w * 0.25);
            ctx.lineTo(w * 0.25, w * 0.25);
            ctx.moveTo(w * 0.25, -w * 0.25);
            ctx.lineTo(-w * 0.25, w * 0.25);
            ctx.stroke();
          } else {
            // Traditional 3 dots/crosses
            ctx.fillStyle = '#78350f';
            for (let k = -1; k <= 1; k++) {
              ctx.beginPath();
              ctx.arc(0, k * h * 0.24, w * 0.13, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
        ctx.restore();
      });

      // Outcome label when landed
      if (dropT >= 0.85) {
        const info = this.yutAnim.typeInfo;
        const pop = Math.min(1, (t - 0.32) / 0.14);
        ctx.save();
        ctx.translate(s * 0.5, my + mh - s * 0.055);
        ctx.scale(0.85 + 0.15 * pop, 0.85 + 0.15 * pop);
        ctx.fillStyle = info.color;
        ctx.font = `900 ${Math.round(s * 0.056)}px Pretendard, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const extra = info.extraRoll ? ' · 한 번 더!' : '';
        ctx.fillText(`${info.emoji} ${info.label}!${extra}`, 0, 0);
        ctx.restore();
      }

      ctx.restore();
    }

    drawBannerOverlay(ctx, s, now) {
      if (!this.banner) return;
      const elapsed = now - this.banner.startAt;
      if (elapsed > this.banner.duration) {
        this.banner = null;
        return;
      }
      const t = elapsed / this.banner.duration;
      const alpha = t < 0.12 ? t / 0.12 : t > 0.78 ? (1 - t) / 0.22 : 1;

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      const bw = s * 0.72;
      const bh = s * 0.14;
      const bx = (s - bw) / 2;
      const by = s * 0.15;

      this.roundRect(ctx, bx, by, bw, bh, 14);
      ctx.fillStyle = 'rgba(6, 11, 22, 0.92)';
      ctx.fill();
      ctx.strokeStyle = this.banner.color;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.fillStyle = this.banner.color;
      ctx.font = `900 ${Math.round(s * 0.042)}px Pretendard, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.banner.text, s * 0.5, by + bh * (this.banner.sub ? 0.38 : 0.5));

      if (this.banner.sub) {
        ctx.fillStyle = '#e2e8f0';
        ctx.font = `700 ${Math.round(s * 0.025)}px Pretendard, sans-serif`;
        ctx.fillText(this.banner.sub, s * 0.5, by + bh * 0.72);
      }

      ctx.restore();
    }

    roundRect(ctx, x, y, w, h, r) {
      const rr = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + rr, y);
      ctx.arcTo(x + w, y, x + w, y + h, rr);
      ctx.arcTo(x + w, y + h, x, y + h, rr);
      ctx.arcTo(x, y + h, x, y, rr);
      ctx.arcTo(x, y, x + w, y, rr);
      ctx.closePath();
    }
  }

  window.YutRenderer = YutRenderer;
})();
