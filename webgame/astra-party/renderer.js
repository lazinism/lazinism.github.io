(() => {
  'use strict';

  const { PLAYER_COLORS, TILE_META, PHASES } = window.AstraConstants;
  const { BOARD_W, BOARD_H, TILES, getTile } = window.AstraBoard;
  const { getCharacterById } = window.AstraCharacters;

  const MIN_ZOOM = 0.42;
  const MAX_ZOOM = 1.65;

  class BoardRenderer {
    constructor(canvas, onTileClick) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.onTileClick = onTileClick;

      this.dpr = 1;
      this.width = 800;
      this.height = 600;
      this.time = 0;

      this.cam = { x: BOARD_W / 2, y: BOARD_H / 2, zoom: 0.9 };
      this.targetZoom = 0.95;
      this.followMode = 'auto'; // 'auto' | 'overview' | 'manual'
      this.drag = { active: false, moved: false, id: null, startX: 0, startY: 0, camX: 0, camY: 0 };
      this.pointers = new Map();
      this.pinchStartDist = 0;
      this.pinchStartZoom = 1;
      this.hoverTileId = null;

      this.tokenPos = {};
      this.popups = [];
      this.bindEvents();
      this.resize();
    }

    bindEvents() {
      const c = this.canvas;

      c.addEventListener('wheel', (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        this.zoomBy(factor);
      }, { passive: false });

      c.addEventListener('pointerdown', (e) => {
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.pointers.size === 2) {
          const pts = [...this.pointers.values()];
          this.pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
          this.pinchStartZoom = this.cam.zoom;
          this.drag.active = false;
          return;
        }
        this.drag.active = true;
        this.drag.moved = false;
        this.drag.id = e.pointerId;
        this.drag.startX = e.clientX;
        this.drag.startY = e.clientY;
        this.drag.camX = this.cam.x;
        this.drag.camY = this.cam.y;
      });

      c.addEventListener('pointermove', (e) => {
        if (this.pointers.has(e.pointerId)) {
          this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }
        if (this.pointers.size === 2) {
          const pts = [...this.pointers.values()];
          const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          if (this.pinchStartDist > 0) {
            this.followMode = 'manual';
            this.cam.zoom = this.clampZoom(this.pinchStartZoom * (dist / this.pinchStartDist));
            this.targetZoom = this.cam.zoom;
          }
          return;
        }

        const hit = this.hitTestTile(e.clientX, e.clientY);
        this.hoverTileId = hit ? hit.id : null;
        c.style.cursor = hit ? 'pointer' : (this.drag.active ? 'grabbing' : 'grab');

        if (!this.drag.active || e.pointerId !== this.drag.id) return;
        const dx = e.clientX - this.drag.startX;
        const dy = e.clientY - this.drag.startY;
        if (Math.hypot(dx, dy) > 7) {
          this.drag.moved = true;
          this.followMode = 'manual';
          this.cam.x = Math.max(60, Math.min(BOARD_W - 60, this.drag.camX - dx / this.cam.zoom));
          this.cam.y = Math.max(60, Math.min(BOARD_H - 60, this.drag.camY - dy / this.cam.zoom));
        }
      });

      const endPtr = (e) => {
        this.pointers.delete(e.pointerId);
        if (!this.drag.active || e.pointerId !== this.drag.id) return;
        const wasClick = !this.drag.moved;
        this.drag.active = false;
        this.drag.id = null;
        if (wasClick) {
          const hit = this.hitTestTile(e.clientX, e.clientY);
          if (hit && this.onTileClick) this.onTileClick(hit);
        }
      };

      c.addEventListener('pointerup', endPtr);
      c.addEventListener('pointercancel', endPtr);
    }

    clampZoom(z) {
      return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
    }

    zoomBy(factor) {
      this.targetZoom = this.clampZoom((this.followMode === 'overview' ? this.cam.zoom : this.targetZoom) * factor);
      if (this.followMode === 'overview') this.followMode = 'auto';
      this.cam.zoom = this.targetZoom;
    }

    focusActive() {
      this.followMode = 'auto';
      this.targetZoom = Math.max(this.getFitZoom() * 1.15, this.width < 640 ? 0.88 : 0.98);
    }

    toggleOverview() {
      if (this.followMode === 'overview') {
        this.focusActive();
      } else {
        this.followMode = 'overview';
      }
      return this.followMode;
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = rect.width;
      this.height = rect.height;
      this.canvas.width = Math.round(rect.width * this.dpr);
      this.canvas.height = Math.round(rect.height * this.dpr);
    }

    pushPopup(tileId, text, color = '#fbbf24') {
      const t = getTile(tileId);
      if (t) this.popups.push({ x: t.x, y: t.y - 30, text, color, life: 1.45, maxLife: 1.45 });
    }

    getFitZoom() {
      return this.clampZoom(Math.min((this.width - 48) / BOARD_W, (this.height - 48) / BOARD_H, 1.15));
    }

    screenToWorld(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: (clientX - rect.left - this.width / 2) / this.cam.zoom + this.cam.x,
        y: (clientY - rect.top - this.height / 2) / this.cam.zoom + this.cam.y,
      };
    }

    hitTestTile(clientX, clientY) {
      const pt = this.screenToWorld(clientX, clientY);
      let best = null;
      let bestDist = 38;
      for (const tile of TILES) {
        const d = Math.hypot(pt.x - tile.x, pt.y - tile.y);
        if (d < bestDist) { bestDist = d; best = tile; }
      }
      return best;
    }

    update(dt, state) {
      this.time += dt;
      for (let i = this.popups.length - 1; i >= 0; i--) {
        this.popups[i].life -= dt;
        this.popups[i].y -= 24 * dt;
        if (this.popups[i].life <= 0) this.popups.splice(i, 1);
      }
      if (!state || !state.players) return;

      state.players.forEach((p, idx) => {
        const t = getTile(p.tileId);
        if (!this.tokenPos[idx]) {
          this.tokenPos[idx] = { x: t.x, y: t.y };
        } else {
          const cur = this.tokenPos[idx];
          const lerp = Math.min(1, dt * 13);
          cur.x += (t.x - cur.x) * lerp;
          cur.y += (t.y - cur.y) * lerp;
        }
      });

      const fitZoom = this.getFitZoom();
      if (this.followMode === 'overview') {
        const l = Math.min(1, dt * 7);
        this.cam.x += (BOARD_W / 2 - this.cam.x) * l;
        this.cam.y += (BOARD_H / 2 - this.cam.y) * l;
        this.cam.zoom += (fitZoom - this.cam.zoom) * l;
      } else if (this.followMode === 'auto') {
        const pos = this.tokenPos[state.turnIdx] || { x: BOARD_W / 2, y: BOARD_H / 2 };
        const z = Math.max(fitZoom, this.targetZoom);
        const l = Math.min(1, dt * 6);
        this.cam.x += (pos.x - this.cam.x) * l;
        this.cam.y += (pos.y - this.cam.y) * l;
        this.cam.zoom += (z - this.cam.zoom) * l;
      }
    }

    render(state) {
      const ctx = this.ctx;
      ctx.save();
      ctx.scale(this.dpr, this.dpr);

      ctx.fillStyle = '#090e1c';
      ctx.fillRect(0, 0, this.width, this.height);

      ctx.translate(this.width / 2, this.height / 2);
      ctx.scale(this.cam.zoom, this.cam.zoom);
      ctx.translate(-this.cam.x, -this.cam.y);

      this.drawBoardSurface(ctx);
      this.drawEdges(ctx, state);
      this.drawSoulLinks(ctx, state);
      this.drawTiles(ctx, state);
      if (state && state.players && state.players.length > 0) this.drawPlayers(ctx, state);
      this.drawPopups(ctx);

      ctx.restore();
    }

    drawBoardSurface(ctx) {
      ctx.fillStyle = '#0e1629';
      ctx.strokeStyle = 'rgba(148, 189, 255, 0.1)';
      ctx.lineWidth = 2;
      this.roundRect(ctx, 32, 32, BOARD_W - 64, BOARD_H - 64, 30);
      ctx.fill();
      ctx.stroke();
    }

    drawEdges(ctx, state) {
      const activeTile = state && state.phase === PHASES.CHOOSE_BRANCH ? getTile(state.players[state.turnIdx].tileId) : null;
      TILES.forEach((tile) => {
        tile.next.forEach((nid) => {
          const target = getTile(nid);
          const isBranch = activeTile && activeTile.id === tile.id;
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(tile.x, tile.y);
          ctx.lineTo(target.x, target.y);
          ctx.strokeStyle = isBranch ? '#22d3ee' : 'rgba(148, 189, 255, 0.14)';
          ctx.lineWidth = isBranch ? 8 : 12;
          ctx.lineCap = 'round';
          if (isBranch) { ctx.shadowColor = '#22d3ee'; ctx.shadowBlur = 14; }
          ctx.stroke();

          // Subtle direction chevron (prominent on branch choices)
          ctx.translate((tile.x + target.x) * 0.5, (tile.y + target.y) * 0.5);
          ctx.rotate(Math.atan2(target.y - tile.y, target.x - tile.x));
          ctx.fillStyle = isBranch ? '#a5f3fc' : 'rgba(148, 189, 255, 0.28)';
          ctx.beginPath();
          const s = isBranch ? 7 : 4.5;
          ctx.moveTo(s, 0); ctx.lineTo(-s * 0.7, -s * 0.7); ctx.lineTo(-s * 0.2, 0); ctx.lineTo(-s * 0.7, s * 0.7);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        });
      });
    }

    drawSoulLinks(ctx, state) {
      if (!state || !state.players) return;
      const drawn = new Set();
      state.players.forEach((p, idx) => {
        if (!p.soulLink) return;
        const key = [idx, p.soulLink.partnerIdx].sort().join('-');
        if (drawn.has(key)) return;
        drawn.add(key);
        const a = this.tokenPos[idx];
        const b = this.tokenPos[p.soulLink.partnerIdx];
        if (!a || !b) return;
        ctx.save();
        ctx.setLineDash([7, 6]);
        ctx.lineDashOffset = -this.time * 28;
        ctx.strokeStyle = '#e879f9';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.restore();
      });
    }

    drawTiles(ctx, state) {
      const branchSet = new Set();
      if (state && state.phase === PHASES.CHOOSE_BRANCH) {
        getTile(state.players[state.turnIdx].tileId).next.forEach((id) => branchSet.add(id));
      }
      const isTileSelect = state && state.phase === PHASES.SELECT_TARGET &&
        state.pendingTarget && state.pendingTarget.targetType === 'tile';

      TILES.forEach((tile) => {
        const meta = TILE_META[tile.type] || TILE_META.coin;
        const isBranch = branchSet.has(tile.id);
        const isTargetable = isTileSelect && tile.type !== 'home';
        const isHover = this.hoverTileId === tile.id;
        const size = tile.type === 'checkpoint' ? 66 : tile.type === 'home' ? 62 : 54;
        const half = size / 2;
        const accent = tile.type === 'home' && tile.homeOwner !== undefined ? PLAYER_COLORS[tile.homeOwner].main : meta.stroke;

        ctx.save();
        if (isBranch || isTargetable) {
          ctx.shadowColor = isBranch ? '#22d3ee' : '#fbbf24';
          ctx.shadowBlur = 12 + 8 * Math.sin(this.time * 6);
        }
        ctx.fillStyle = meta.fill;
        this.roundRect(ctx, tile.x - half, tile.y - half, size, size, 14);
        ctx.fill();

        ctx.strokeStyle = isBranch ? '#67e8f9' : (isHover ? '#ffffff' : accent);
        ctx.lineWidth = isBranch || isTargetable ? 3.2 : (tile.type === 'home' ? 2.8 : 1.7);
        ctx.stroke();
        ctx.restore();

        // Clean vector symbol (no noisy text or OS emojis)
        this.drawTileSymbol(ctx, tile, accent);

        // Hazards
        const haz = state && state.hazards ? state.hazards[tile.id] : null;
        if (haz) {
          ctx.save();
          ctx.fillStyle = haz.type === 'barricade' ? '#fb923c' : '#f43f5e';
          ctx.beginPath();
          ctx.arc(tile.x + half - 5, tile.y - half + 5, 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#090e1c';
          ctx.font = '900 10px Pretendard, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(haz.type === 'barricade' ? '!' : '$', tile.x + half - 5, tile.y - half + 5.5);
          ctx.restore();
        }
      });
    }

    drawTileSymbol(ctx, tile, color) {
      const { x, y, type } = tile;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (type === 'home') {
        ctx.beginPath(); ctx.moveTo(x - 12, y); ctx.lineTo(x, y - 12); ctx.lineTo(x + 12, y); ctx.stroke();
        ctx.strokeRect(x - 8, y, 16, 11);
        ctx.font = '900 9px Pretendard, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(`P${tile.homeOwner + 1}`, x, y + 6);
      } else if (type === 'checkpoint') {
        this.drawStarPath(ctx, x, y, 5, 14, 6); ctx.fill();
      } else if (type === 'coin') {
        ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
      } else if (type === 'drop') {
        ctx.beginPath(); ctx.moveTo(x, y - 10); ctx.lineTo(x, y + 9);
        ctx.moveTo(x - 7, y + 2); ctx.lineTo(x, y + 10); ctx.lineTo(x + 7, y + 2); ctx.stroke();
      } else if (type === 'draw') {
        ctx.strokeRect(x - 9, y - 9, 12, 16); ctx.fillStyle = '#0e1629';
        ctx.fillRect(x - 3, y - 5, 12, 16); ctx.strokeRect(x - 3, y - 5, 12, 16);
      } else if (type === 'shop') {
        ctx.strokeRect(x - 10, y - 3, 20, 14); ctx.beginPath(); ctx.arc(x, y - 3, 6, Math.PI, 0); ctx.stroke();
      } else if (type === 'event') {
        ctx.font = '900 20px Pretendard, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('?', x, y + 1);
      } else if (type === 'portal') {
        ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI * 1.5); ctx.stroke();
        ctx.beginPath(); ctx.arc(x, y, 6, Math.PI * 0.5, Math.PI * 2); ctx.stroke();
      } else if (type === 'monster') {
        ctx.beginPath(); ctx.moveTo(x - 9, y - 9); ctx.lineTo(x + 9, y + 9);
        ctx.moveTo(x + 9, y - 9); ctx.lineTo(x - 9, y + 9); ctx.stroke();
      }
      ctx.restore();
    }

    drawStarPath(ctx, cx, cy, spikes, outerR, innerR) {
      ctx.beginPath();
      for (let i = 0; i < spikes * 2; i++) {
        const a = -Math.PI / 2 + i * (Math.PI / spikes);
        const r = i % 2 === 0 ? outerR : innerR;
        if (i === 0) ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        else ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
      ctx.closePath();
    }

    drawPlayers(ctx, state) {
      const groups = new Map();
      state.players.forEach((p, idx) => {
        if (!groups.has(p.tileId)) groups.set(p.tileId, []);
        groups.get(p.tileId).push(idx);
      });

      const offsets = [
        [{ dx: 0, dy: 0 }],
        [{ dx: -15, dy: 0 }, { dx: 15, dy: 0 }],
        [{ dx: 0, dy: -14 }, { dx: -14, dy: 12 }, { dx: 14, dy: 12 }],
        [{ dx: -14, dy: -12 }, { dx: 14, dy: -12 }, { dx: -14, dy: 12 }, { dx: 14, dy: 12 }],
      ];

      state.players.forEach((p, idx) => {
        const pos = this.tokenPos[idx] || getTile(p.tileId);
        const group = groups.get(p.tileId) || [idx];
        const pat = offsets[Math.min(group.length, 4) - 1][group.indexOf(idx)] || { dx: 0, dy: 0 };
        const x = pos.x + pat.dx;
        const y = pos.y + pat.dy;
        const isTurn = state.turnIdx === idx;
        const pCol = PLAYER_COLORS[idx];
        const ch = getCharacterById(p.charId);
        const radius = isTurn ? 19 : 16;

        ctx.save();
        if (p.koTurns > 0) ctx.globalAlpha = 0.42;

        if (isTurn) {
          ctx.beginPath();
          ctx.arc(x, y, radius + 4 + 2.5 * Math.sin(this.time * 5.5), 0, Math.PI * 2);
          ctx.strokeStyle = pCol.main;
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }

        ctx.fillStyle = pCol.dark;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = isTurn ? 2.6 : 1.8;
        ctx.stroke();

        // Clean player badge text (P1~P4) inside token
        ctx.fillStyle = '#ffffff';
        ctx.font = `900 ${isTurn ? 12 : 10.5}px Pretendard, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(p.koTurns > 0 ? 'KO' : ch.name.slice(0, 2), x, y + 0.5);

        // Shield / Bomb crisp indicator dot
        if (p.shieldCount > 0) {
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(x, y, radius + 3, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (p.hasBomb) {
          ctx.fillStyle = '#fb7185';
          ctx.beginPath();
          ctx.arc(x + radius - 2, y - radius + 2, 5.5, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();
      });
    }

    drawPopups(ctx) {
      this.popups.forEach((pop) => {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, pop.life / pop.maxLife));
        ctx.font = '900 15px Pretendard, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(6, 11, 22, 0.9)';
        ctx.strokeText(pop.text, pop.x, pop.y);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
        ctx.restore();
      });
    }

    roundRect(ctx, x, y, w, h, r) {
      if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); return; }
      ctx.beginPath();
      ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r);
      ctx.lineTo(x + w, y + h - r); ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
      ctx.lineTo(x + r, y + h); ctx.arcTo(x, y + h, x, y + h - r, r);
      ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r);
      ctx.closePath();
    }
  }

  window.AstraRenderer = { BoardRenderer };
})();
