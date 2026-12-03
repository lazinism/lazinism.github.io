(() => {
  'use strict';

  const RG = (window.RG = window.RG || {});

  class BattleRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.tileSize = 64;
      this.offsetX = 0;
      this.offsetY = 0;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.time = 0;
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = Math.round(rect.width * this.dpr);
      this.canvas.height = Math.round(rect.height * this.dpr);

      const padX = 14;
      const padY = 12;
      const availW = rect.width - padX * 2;
      const availH = rect.height - padY * 2;
      this.tileSize = Math.floor(Math.min(availW / RG.GRID.COLS, availH / RG.GRID.ROWS));
      const boardW = this.tileSize * RG.GRID.COLS;
      const boardH = this.tileSize * RG.GRID.ROWS;
      this.offsetX = Math.floor((rect.width - boardW) / 2);
      this.offsetY = Math.floor((rect.height - boardH) / 2);
    }

    screenToGrid(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const col = Math.floor((x - this.offsetX) / this.tileSize);
      const row = Math.floor((y - this.offsetY) / this.tileSize);
      const gx = (x - this.offsetX) / this.tileSize;
      const gy = (y - this.offsetY) / this.tileSize;
      return { col, row, gx, gy, inside: col >= 0 && col < RG.GRID.COLS && row >= 0 && row < RG.GRID.ROWS };
    }

    gx(x) { return this.offsetX + x * this.tileSize; }
    gy(y) { return this.offsetY + y * this.tileSize; }

    render(engine, dt) {
      this.time += dt || 0.016;
      this.resize();
      const ctx = this.ctx;
      const w = this.canvas.width / this.dpr;
      const h = this.canvas.height / this.dpr;

      ctx.save();
      ctx.scale(this.dpr, this.dpr);

      // Background
      const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.4, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
      if (engine.floor === 1) {
        bgGrad.addColorStop(0, '#171f33');
        bgGrad.addColorStop(1, '#070b14');
      } else if (engine.floor === 2) {
        bgGrad.addColorStop(0, '#0f253c');
        bgGrad.addColorStop(1, '#060c18');
      } else {
        bgGrad.addColorStop(0, '#1f1638');
        bgGrad.addColorStop(1, '#070812');
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      this.drawGrid(ctx, engine);
      this.drawPaths(ctx, engine);
      this.drawPlacementOverlay(ctx, engine);
      this.drawSelectedRange(ctx, engine);
      this.drawUnits(ctx, engine);
      this.drawEnemies(ctx, engine);
      this.drawProjectiles(ctx, engine);
      this.drawEffects(ctx, engine);
      this.drawFloatTexts(ctx, engine);

      ctx.restore();
    }

    drawGrid(ctx, engine) {
      const ts = this.tileSize;
      const grid = engine.mapDef.grid;
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 3.4);

      for (let r = 0; r < RG.GRID.ROWS; r += 1) {
        for (let c = 0; c < RG.GRID.COLS; c += 1) {
          const tile = grid[r][c];
          const x = this.offsetX + c * ts;
          const y = this.offsetY + r * ts;
          const pad = 2;

          if (tile === RG.GRID.TILE_WALL) {
            ctx.fillStyle = '#0c1220';
            this.roundRect(ctx, x + pad, y + pad, ts - pad * 2, ts - pad * 2, 7);
            ctx.fill();
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
            ctx.lineWidth = 1;
            ctx.stroke();
            continue;
          }

          if (tile === RG.GRID.TILE_HIGH) {
            // Elevated platform shadow + bevel
            ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
            this.roundRect(ctx, x + pad + 1, y + pad + 4, ts - pad * 2, ts - pad * 2, 8);
            ctx.fill();

            ctx.fillStyle = '#1e2c48';
            this.roundRect(ctx, x + pad, y + pad, ts - pad * 2, ts - pad * 2, 8);
            ctx.fill();
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.34)';
            ctx.lineWidth = 1.4;
            ctx.stroke();

            // Subtle high-ground diamond mark
            ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
            ctx.beginPath();
            ctx.moveTo(x + ts * 0.5, y + ts * 0.32);
            ctx.lineTo(x + ts * 0.68, y + ts * 0.5);
            ctx.lineTo(x + ts * 0.5, y + ts * 0.68);
            ctx.lineTo(x + ts * 0.32, y + ts * 0.5);
            ctx.closePath();
            ctx.fill();
          } else if (tile === RG.GRID.TILE_GROUND || tile === RG.GRID.TILE_ROAD) {
            ctx.fillStyle = tile === RG.GRID.TILE_GROUND ? '#131d31' : '#1b1628';
            this.roundRect(ctx, x + pad, y + pad, ts - pad * 2, ts - pad * 2, 6);
            ctx.fill();
            ctx.strokeStyle = tile === RG.GRID.TILE_GROUND ? 'rgba(245, 158, 11, 0.22)' : 'rgba(244, 63, 94, 0.22)';
            ctx.lineWidth = 1;
            ctx.stroke();

            if (tile === RG.GRID.TILE_GROUND) {
              // Corner deployable ticks
              ctx.strokeStyle = 'rgba(251, 191, 36, 0.28)';
              ctx.lineWidth = 1.4;
              const m = 7;
              ctx.beginPath();
              ctx.moveTo(x + m, y + m + 5);
              ctx.lineTo(x + m, y + m);
              ctx.lineTo(x + m + 5, y + m);
              ctx.moveTo(x + ts - m - 5, y + ts - m);
              ctx.lineTo(x + ts - m, y + ts - m);
              ctx.lineTo(x + ts - m, y + ts - m - 5);
              ctx.stroke();
            }
          } else if (tile === RG.GRID.TILE_SPAWN) {
            ctx.fillStyle = '#2a0f1c';
            this.roundRect(ctx, x + pad, y + pad, ts - pad * 2, ts - pad * 2, 8);
            ctx.fill();
            ctx.strokeStyle = `rgba(244, 63, 94, ${0.5 + pulse * 0.4})`;
            ctx.lineWidth = 2;
            ctx.stroke();

            const cx = x + ts * 0.5;
            const cy = y + ts * 0.5;
            ctx.beginPath();
            ctx.arc(cx, cy, ts * (0.22 + pulse * 0.06), 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(244, 63, 94, 0.35)';
            ctx.fill();
            ctx.font = `700 ${Math.max(10, Math.round(ts * 0.2))}px sans-serif`;
            ctx.fillStyle = '#fda4af';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('IN', cx, cy);
          } else if (tile === RG.GRID.TILE_GOAL) {
            ctx.fillStyle = '#0c2744';
            this.roundRect(ctx, x + pad, y + pad, ts - pad * 2, ts - pad * 2, 8);
            ctx.fill();
            ctx.strokeStyle = `rgba(34, 211, 238, ${0.55 + pulse * 0.38})`;
            ctx.lineWidth = 2.2;
            ctx.stroke();

            const cx = x + ts * 0.5;
            const cy = y + ts * 0.5;
            ctx.beginPath();
            ctx.arc(cx, cy, ts * 0.28, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(34, 211, 238, 0.26)';
            ctx.fill();
            ctx.font = `${Math.round(ts * 0.38)}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('💠', cx, cy);
          }
        }
      }
    }

    drawPaths(ctx, engine) {
      const ts = this.tileSize;
      engine.mapDef.paths.forEach((path) => {
        ctx.save();
        ctx.strokeStyle = 'rgba(248, 113, 113, 0.24)';
        ctx.lineWidth = Math.max(2, ts * 0.06);
        ctx.setLineDash([6, 8]);
        ctx.lineDashOffset = -this.time * 26;
        ctx.beginPath();
        path.forEach(([c, r], idx) => {
          const px = this.gx(c + 0.5);
          const py = this.gy(r + 0.5);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
        ctx.setLineDash([]);

        // Animated directional chevrons along segments
        for (let i = 0; i < path.length - 1; i += 1) {
          const [c1, r1] = path[i];
          const [c2, r2] = path[i + 1];
          const dx = c2 - c1;
          const dy = r2 - r1;
          const angle = Math.atan2(dy, dx);
          const mx = this.gx((c1 + c2) * 0.5 + 0.5);
          const my = this.gy((r1 + r2) * 0.5 + 0.5);
          ctx.save();
          ctx.translate(mx, my);
          ctx.rotate(angle);
          ctx.strokeStyle = 'rgba(251, 146, 60, 0.52)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-4, -4);
          ctx.lineTo(4, 0);
          ctx.lineTo(-4, 4);
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
      });
    }

    drawPlacementOverlay(ctx, engine) {
      if (!engine.selectedBenchUid) return;
      const inst = engine.squad.find((u) => u.uid === engine.selectedBenchUid);
      if (!inst) return;
      const def = RG.UNIT_MAP[inst.unitId];
      if (!def) return;
      const ts = this.tileSize;
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 6);

      for (let r = 0; r < RG.GRID.ROWS; r += 1) {
        for (let c = 0; c < RG.GRID.COLS; c += 1) {
          if (engine.canDeployAt(inst, c, r)) {
            const x = this.offsetX + c * ts;
            const y = this.offsetY + r * ts;
            ctx.fillStyle = `rgba(34, 211, 238, ${0.14 + pulse * 0.14})`;
            this.roundRect(ctx, x + 3, y + 3, ts - 6, ts - 6, 7);
            ctx.fill();
            ctx.strokeStyle = `rgba(34, 211, 238, ${0.65 + pulse * 0.3})`;
            ctx.lineWidth = 2;
            ctx.stroke();
          }
        }
      }

      if (engine.hoverTile && engine.hoverTile.inside) {
        const { col, row } = engine.hoverTile;
        const ok = engine.canDeployAt(inst, col, row);
        const cx = this.gx(col + 0.5);
        const cy = this.gy(row + 0.5);
        const st = engine.computeAllyCombatStats(inst);
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, st.range * ts, 0, Math.PI * 2);
        ctx.fillStyle = ok ? 'rgba(56, 189, 248, 0.14)' : 'rgba(239, 68, 68, 0.12)';
        ctx.fill();
        ctx.strokeStyle = ok ? 'rgba(56, 189, 248, 0.7)' : 'rgba(239, 68, 68, 0.6)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([5, 5]);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.globalAlpha = 0.75;
        ctx.font = `${Math.round(ts * 0.44)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(def.icon, cx, cy);
        ctx.restore();
      }
    }

    drawSelectedRange(ctx, engine) {
      if (!engine.selectedFieldUid) return;
      const ally = engine.deployed.find((u) => u.uid === engine.selectedFieldUid);
      if (!ally) return;
      const cx = this.gx(ally.x);
      const cy = this.gy(ally.y);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, ally.range * this.tileSize, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(251, 191, 36, 0.08)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.restore();
    }

    drawUnits(ctx, engine) {
      const ts = this.tileSize;
      engine.deployed.forEach((ally) => {
        const cx = this.gx(ally.x);
        const cy = this.gy(ally.y);
        const r = ts * 0.34;
        const recoil = ally.attackAnim * 0.08 * ts * ally.facing;
        const ready = ally.energy >= ally.maxEnergy;

        ctx.save();
        ctx.translate(cx + recoil, cy);

        // ★3 Awakened rotating halo
        if (ally.star >= 3) {
          ctx.save();
          ctx.rotate(this.time * 1.4);
          ctx.strokeStyle = ally.route === 'A' ? 'rgba(56, 189, 248, 0.8)' : 'rgba(244, 114, 182, 0.8)';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 5]);
          ctx.beginPath();
          ctx.arc(0, 0, r + 7, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Skill ready pulse ring
        if (ready) {
          const p = 0.5 + 0.5 * Math.sin(this.time * 7);
          ctx.beginPath();
          ctx.arc(0, 0, r + 4 + p * 4, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(250, 204, 21, ${0.45 + p * 0.45})`;
          ctx.lineWidth = 2.4;
          ctx.stroke();
        }

        // Base body circle/badge
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fillStyle = ally.star === 3 ? '#281d45' : ally.star === 2 ? '#1c2848' : '#131f38';
        ctx.fill();
        ctx.lineWidth = ally.star === 3 ? 2.6 : ally.star === 2 ? 2.1 : 1.6;
        ctx.strokeStyle = ally.def.color;
        ctx.stroke();

        // Icon
        ctx.font = `${Math.round(ts * 0.38)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(ally.def.icon, 0, 1);

        // Stars badge top
        const starStr = ally.star === 3 ? '★★★' : ally.star === 2 ? '★★' : '★';
        ctx.font = `800 ${Math.max(9, Math.round(ts * 0.16))}px sans-serif`;
        ctx.fillStyle = ally.star === 3 ? '#fef08a' : ally.star === 2 ? '#38bdf8' : '#cbd5e1';
        ctx.fillText(starStr, 0, -r - 4);

        // Block counter badge for ground
        if (ally.maxBlock > 0) {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
          ctx.beginPath();
          ctx.arc(r * 0.85, -r * 0.55, ts * 0.12, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#60a5fa';
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.font = `800 ${Math.max(8, Math.round(ts * 0.14))}px sans-serif`;
          ctx.fillStyle = '#e0f2fe';
          ctx.fillText(`${ally.blockedIds.length}/${ally.maxBlock}`, r * 0.85, -r * 0.55);
        }

        // HP Bar & Energy Bar
        const bw = ts * 0.72;
        const bx = -bw / 2;
        const by = r + 3;
        ctx.fillStyle = 'rgba(6, 11, 22, 0.85)';
        ctx.fillRect(bx, by, bw, 5);
        const hpRatio = Math.max(0, Math.min(1, ally.hp / ally.maxHp));
        ctx.fillStyle = hpRatio > 0.4 ? '#22c55e' : '#ef4444';
        ctx.fillRect(bx, by, bw * hpRatio, 5);
        if (ally.shield > 0) {
          const shRatio = Math.min(1, ally.shield / ally.maxHp);
          ctx.fillStyle = '#e0f2fe';
          ctx.fillRect(bx, by, bw * shRatio, 2);
        }

        // Energy bar
        ctx.fillStyle = 'rgba(6, 11, 22, 0.85)';
        ctx.fillRect(bx, by + 6, bw, 3.5);
        const enRatio = Math.max(0, Math.min(1, ally.energy / ally.maxEnergy));
        ctx.fillStyle = ready ? '#facc15' : '#38bdf8';
        ctx.fillRect(bx, by + 6, bw * enRatio, 3.5);

        ctx.restore();
      });
    }

    drawEnemies(ctx, engine) {
      const ts = this.tileSize;
      engine.enemies.forEach((e) => {
        const cx = this.gx(e.x);
        const cy = this.gy(e.y);
        const r = e.radius * ts;

        ctx.save();
        ctx.translate(cx, cy);

        // Status aura
        if (e.frozenTimer > 0) {
          ctx.beginPath();
          ctx.arc(0, 0, r + 4, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(103, 232, 249, 0.35)';
          ctx.fill();
        }
        if (e.burnTimer > 0) {
          ctx.beginPath();
          ctx.arc(0, 0, r + 3, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(249, 115, 22, 0.8)';
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        // Body
        ctx.fillStyle = e.hitFlash > 0 ? '#ffffff' : e.frozenTimer > 0 ? '#7dd3fc' : e.color;
        ctx.strokeStyle = e.isBoss ? '#fef08a' : e.isElite ? '#fb7185' : '#0f172a';
        ctx.lineWidth = e.isBoss ? 3 : 1.8;

        ctx.beginPath();
        if (e.shape === 'diamond') {
          ctx.moveTo(0, -r);
          ctx.lineTo(r, 0);
          ctx.lineTo(0, r);
          ctx.lineTo(-r, 0);
          ctx.closePath();
        } else if (e.shape === 'tri') {
          ctx.moveTo(r, 0);
          ctx.lineTo(-r * 0.8, -r * 0.8);
          ctx.lineTo(-r * 0.8, r * 0.8);
          ctx.closePath();
        } else if (e.shape === 'hex' || e.shape === 'boss') {
          for (let k = 0; k < 6; k += 1) {
            const ang = (Math.PI / 3) * k;
            const px = Math.cos(ang) * r;
            const py = Math.sin(ang) * r;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
        } else {
          ctx.arc(0, 0, r, 0, Math.PI * 2);
        }
        ctx.fill();
        ctx.stroke();

        if (e.isBoss) {
          ctx.font = `${Math.round(ts * 0.34)}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('💀', 0, 1);
        } else if (e.isElite) {
          ctx.font = `${Math.round(ts * 0.24)}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('⚔', 0, 1);
        }

        // Enemy HP Bar
        const bw = Math.max(ts * 0.56, r * 2.1);
        const bx = -bw / 2;
        const by = -r - 8;
        ctx.fillStyle = 'rgba(6, 11, 22, 0.88)';
        ctx.fillRect(bx, by, bw, e.isBoss ? 6 : 4);
        ctx.fillStyle = e.isBoss ? '#f43f5e' : '#fb7185';
        ctx.fillRect(bx, by, bw * Math.max(0, Math.min(1, e.hp / e.maxHp)), e.isBoss ? 6 : 4);

        ctx.restore();
      });
    }

    drawProjectiles(ctx, engine) {
      engine.projectiles.forEach((p) => {
        const px = this.gx(p.x);
        const py = this.gy(p.y);
        ctx.save();
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(px, py, p.type === 'aoe_blast' ? 5.5 : 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
    }

    drawEffects(ctx, engine) {
      const ts = this.tileSize;
      engine.effects.forEach((ef) => {
        const t = ef.age / ef.life;
        const alpha = Math.max(0, 1 - t);
        ctx.save();
        ctx.globalAlpha = alpha;
        if (ef.type === 'ring' || ef.type === 'blast') {
          const cx = this.gx(ef.x);
          const cy = this.gy(ef.y);
          const rad = ef.r * ts * (ef.type === 'blast' ? 0.4 + 0.6 * t : 0.35 + 0.65 * t);
          ctx.beginPath();
          ctx.arc(cx, cy, rad, 0, Math.PI * 2);
          if (ef.type === 'blast') {
            ctx.fillStyle = ef.color;
            ctx.globalAlpha = alpha * 0.28;
            ctx.fill();
            ctx.globalAlpha = alpha;
          }
          ctx.strokeStyle = ef.color;
          ctx.lineWidth = 2.4;
          ctx.stroke();
        } else if (ef.type === 'vortex') {
          const cx = this.gx(ef.x);
          const cy = this.gy(ef.y);
          const rad = ef.r * ts * (1 - t * 0.4);
          ctx.beginPath();
          ctx.arc(cx, cy, rad, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(139, 92, 246, 0.25)';
          ctx.fill();
          ctx.strokeStyle = '#c084fc';
          ctx.lineWidth = 2.5;
          ctx.stroke();
        } else if (ef.type === 'beam') {
          ctx.strokeStyle = ef.color;
          ctx.lineWidth = ef.width || 4;
          ctx.beginPath();
          ctx.moveTo(this.gx(ef.x1), this.gy(ef.y1));
          ctx.lineTo(this.gx(ef.x2), this.gy(ef.y2));
          ctx.stroke();
        }
        ctx.restore();
      });
    }

    drawFloatTexts(ctx, engine) {
      engine.floatTexts.forEach((ft) => {
        const alpha = Math.max(0, 1 - ft.age / ft.life);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = `800 ${Math.round(13 * (ft.scale || 1))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#050811';
        ctx.fillText(ft.text, this.gx(ft.x) + 1, this.gy(ft.y) + 1);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, this.gx(ft.x), this.gy(ft.y));
        ctx.restore();
      });
    }

    roundRect(ctx, x, y, w, h, r) {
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
  }

  RG.BattleRenderer = BattleRenderer;
})();
