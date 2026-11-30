(() => {
  'use strict';

  const { APP_VERSION, PLAYER_COLORS, THROW_TYPES, AUGMENT_TIERS, GOAL_POS, HOME_POS } = window.YutConst;
  const { getAugment } = window.YutAugments;

  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  class YutUI {
    constructor() {
      this.toastTimer = null;
      this.els = {
        overlayStart: $('overlay-start'),
        overlayLobby: $('overlay-lobby'),
        overlayPause: $('overlay-pause'),
        overlayGameover: $('overlay-gameover'),
        gameScreen: $('game-screen'),
        modalAugment: $('modal-augment'),
        modalAugView: $('modal-augments-view'),
        modalRules: $('modal-rules'),
        toast: $('toast-banner'),
      };
    }

    showScreen(name) {
      this.els.overlayStart.classList.toggle('hidden', name !== 'start');
      this.els.overlayLobby.classList.toggle('hidden', name !== 'lobby');
      this.els.gameScreen.classList.toggle('hidden', name !== 'game');
      if (name !== 'game') {
        this.els.overlayPause.classList.add('hidden');
        this.els.modalAugment.classList.add('hidden');
        this.els.modalAugView.classList.add('hidden');
      }
      this.els.overlayGameover.classList.toggle('hidden', name !== 'gameover');
    }

    showPause(show, isOnline = false) {
      this.els.overlayPause.classList.toggle('hidden', !show);
      if (show) {
        $('pause-title').textContent = isOnline ? '게임 메뉴' : '일시정지';
        $('pause-subtitle').textContent = isOnline
          ? '온라인 대전 중에는 메뉴를 열어도 게임이 계속 진행됩니다.'
          : '잠시 숨을 고르고 판으로 복귀하세요.';
        $('btn-restart-pause').classList.toggle('hidden', isOnline);
      }
    }

    showRules(show) {
      this.els.modalRules.classList.toggle('hidden', !show);
    }

    showAugmentsInspector(show, state) {
      this.els.modalAugView.classList.toggle('hidden', !show);
      if (!show || !state) return;

      const body = $('aug-view-body');
      body.innerHTML = state.players.map((pl) => {
        const col = PLAYER_COLORS[pl.index] || PLAYER_COLORS[0];
        const augHtml = pl.augments.length === 0
          ? '<span class="aug-empty">보유 증강 없음</span>'
          : pl.augments.map((id) => {
              const a = getAugment(id);
              if (!a) return '';
              const tier = AUGMENT_TIERS[a.tier] || AUGMENT_TIERS.silver;
              const cd = pl.cooldowns[id] || 0;
              const uses = pl.uses[id] || 0;
              let status = '';
              if (a.kind === 'active') {
                if (a.maxUses && uses >= a.maxUses) status = ' (사용 완료)';
                else if (cd > 0) status = ` (쿨 ${cd}턴)`;
                else status = ' (준비됨)';
              }
              return `
                <div class="aug-insp-item tier-${a.tier}" style="border-color:${tier.border}">
                  <div class="aug-insp-head">
                    <span>${a.icon} <strong>${escapeHtml(a.name)}</strong></span>
                    <span class="tier-pill tier-${a.tier}">${tier.label}${status}</span>
                  </div>
                  <p>${escapeHtml(a.desc)}</p>
                </div>
              `;
            }).join('');

        return `
          <div class="aug-insp-player">
            <div class="aug-insp-ptitle" style="color:${col.primary}">
              ● ${escapeHtml(pl.nickname)} ${pl.isAI ? '(AI)' : ''} ${state.teamMode ? `[${pl.team === 0 ? '청팀' : '홍팀'}]` : ''}
            </div>
            <div class="aug-insp-list">${augHtml}</div>
          </div>
        `;
      }).join('');
    }

    showToast(msg, duration = 2200) {
      const t = this.els.toast;
      t.textContent = msg;
      t.classList.remove('hidden');
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => t.classList.add('hidden'), duration);
    }

    updateStartStats(bestScore, stats) {
      $('start-best-score').textContent = bestScore > 0 ? bestScore.toLocaleString() : '0';
      const wins = stats?.wins || 0;
      const games = stats?.games || 0;
      $('start-win-record').textContent = games > 0 ? `${wins}승 ${games - wins}패` : '첫 출격 대기';
      document.querySelectorAll('.version-tag').forEach((el) => {
        el.textContent = `v${APP_VERSION}`;
      });
    }

    renderLobby(lobbyState, isHost) {
      $('lobby-room-code').textContent = lobbyState.roomCode || '-----';
      const slotsEl = $('lobby-slots');
      slotsEl.innerHTML = lobbyState.slots.map((slot, idx) => {
        const col = PLAYER_COLORS[idx] || PLAYER_COLORS[0];
        let badge = '';
        let actionBtn = '';
        if (slot.kind === 'human') {
          badge = slot.isHost ? '<span class="slot-tag host">방장</span>' : '<span class="slot-tag ready">참가</span>';
        } else if (slot.kind === 'ai') {
          badge = '<span class="slot-tag ai">AI 봇</span>';
          if (isHost) {
            actionBtn = `<button class="mini-btn" data-lobby-toggle="${idx}" type="button">비우기</button>`;
          }
        } else {
          badge = '<span class="slot-tag empty">빈 자리</span>';
          if (isHost) {
            actionBtn = `<button class="mini-btn" data-lobby-toggle="${idx}" type="button">+ 봇 추가</button>`;
          }
        }
        const teamBadge = lobbyState.teamMode
          ? `<span class="slot-team team-${idx % 2}">${idx % 2 === 0 ? '청팀' : '홍팀'}</span>`
          : '';
        return `
          <div class="lobby-slot ${slot.kind === 'empty' ? 'is-empty' : ''}" style="border-color:${slot.kind === 'empty' ? 'rgba(148,163,184,0.2)' : col.border}">
            <div class="slot-left">
              <span class="slot-dot" style="background:${col.primary}"></span>
              <div>
                <strong>${escapeHtml(slot.nickname || '대기 중...')}</strong>
                <div class="slot-sub">${badge} ${teamBadge}</div>
              </div>
            </div>
            ${actionBtn}
          </div>
        `;
      }).join('');

      // Sync host options UI
      const optBox = $('lobby-host-options');
      optBox.classList.toggle('disabled-box', !isHost);
      $('lobby-team-mode').value = lobbyState.teamMode ? 'team' : 'ffa';
      $('lobby-chaos-mode').value = lobbyState.chaosMode ? 'chaos' : 'standard';
      $('lobby-nak-mode').value = lobbyState.nakEnabled ? 'on' : 'off';

      const activeCount = lobbyState.slots.filter((s) => s.kind !== 'empty').length;
      const startBtn = $('btn-lobby-start');
      startBtn.classList.toggle('hidden', !isHost);
      startBtn.disabled = activeCount < 2 || (lobbyState.teamMode && activeCount < 4);
      $('lobby-wait-note').classList.toggle('hidden', isHost);
      if (lobbyState.teamMode && activeCount < 4) {
        $('lobby-status-hint').textContent = '2:2 팀전은 4명이 모두 채워져야 시작할 수 있습니다 (봇 포함 가능).';
      } else {
        $('lobby-status-hint').textContent = `현재 ${activeCount}/4명 준비됨 · 초대 링크를 공유하세요!`;
      }
    }

    renderHUD(state, localViewerIdx, uiCtx) {
      if (!state) return;
      $('hud-round').textContent = `R${state.round}`;
      const cur = state.players[state.turnIndex];
      const curCol = PLAYER_COLORS[cur?.index || 0];
      const isMyTurn = uiCtx.canControlCurrentTurn;

      const turnBanner = $('hud-turn-banner');
      if (state.phase === 'AUGMENT_DRAFT') {
        turnBanner.textContent = '✨ 증강 선택 시간!';
        turnBanner.style.color = '#f0abfc';
      } else if (cur) {
        const colorName = curCol.name || '';
        turnBanner.innerHTML = isMyTurn
          ? `<span class="turn-color-dot" style="background:${curCol.primary}"></span>내 차례! (${escapeHtml(cur.nickname)} · ${colorName})`
          : `<span class="turn-color-dot" style="background:${curCol.primary}"></span>${escapeHtml(cur.nickname)} (${colorName}) 차례`;
        turnBanner.style.color = curCol.primary;
      }

      const netPill = $('hud-net-badge');
      if (uiCtx.isOnline) {
        netPill.classList.remove('hidden');
        netPill.textContent = `🌐 ${uiCtx.roomCode}`;
      } else {
        netPill.classList.add('hidden');
      }

      // Mobile compact player summary strip
      const miniStrip = $('mobile-mini-players');
      if (miniStrip) {
        miniStrip.innerHTML = state.players.map((pl) => {
          const col = PLAYER_COLORS[pl.index] || PLAYER_COLORS[0];
          const isCur = state.phase !== 'AUGMENT_DRAFT' && pl.index === state.turnIndex;
          const finCount = pl.pieces.filter((p) => p.pos === GOAL_POS).length;
          return `
            <div class="mini-p-chip ${isCur ? 'is-turn' : ''}" style="--pcol:${col.primary}">
              <span class="mini-p-dot" style="background:${col.primary}"></span>
              <span>${escapeHtml(pl.nickname)}</span>
              <strong>${finCount}/${pl.pieces.length}</strong>
            </div>
          `;
        }).join('');
      }

      // Players strip
      const strip = $('players-strip');
      strip.innerHTML = state.players.map((pl) => {
        const col = PLAYER_COLORS[pl.index] || PLAYER_COLORS[0];
        const isCur = state.phase !== 'AUGMENT_DRAFT' && pl.index === state.turnIndex;
        const isMe = pl.index === localViewerIdx;
        const finCount = pl.pieces.filter((p) => p.pos === GOAL_POS).length;
        const dots = pl.pieces.map((p) => {
          if (p.pos === GOAL_POS) return '<span class="p-dot done" title="완주">🏁</span>';
          if (p.pos === HOME_POS) return '<span class="p-dot home" title="대기">○</span>';
          return `<span class="p-dot active" style="background:${col.primary}" title="진행 중인 말"></span>`;
        }).join('');

        const tags = [];
        if (pl.isAI) tags.push('<span class="mini-tag ai">AI</span>');
        if (isMe && !pl.isAI) tags.push(`<span class="mini-tag me" style="background:${col.bg};color:${col.primary};border:1px solid ${col.border}">내 말 (${col.name})</span>`);
        if (state.teamMode) tags.push(`<span class="mini-tag team-${pl.team}">${pl.team === 0 ? '청팀' : '홍팀'}</span>`);
        if (pl.fogTurns > 0) tags.push(`<span class="mini-tag buff">🌫️${pl.fogTurns}</span>`);
        if (pl.catTurns > 0) tags.push(`<span class="mini-tag curse">🐱${pl.catTurns}</span>`);
        if (pl.duelAgainstMe) tags.push(`<span class="mini-tag duel">🔥결투${pl.duelTurns}</span>`);

        const augIcons = pl.augments.map((id) => {
          const a = getAugment(id);
          return a ? `<span class="aug-chip tier-${a.tier}" title="${escapeHtml(a.name)}: ${escapeHtml(a.summary)}">${a.icon}</span>` : '';
        }).join('');

        return `
          <div class="player-card ${isCur ? 'is-turn' : ''}" style="--pcol:${col.primary}; --pbg:${col.bg}; --pborder:${col.border}">
            <div class="pc-head">
              <span class="pc-name"><span class="pc-color-dot" style="background:${col.primary}"></span>${escapeHtml(pl.nickname)}</span>
              <span class="pc-score">${finCount}/${pl.pieces.length}</span>
            </div>
            <div class="pc-sub">${tags.join('')}</div>
            <div class="pc-dots">${dots}</div>
            ${augIcons ? `<div class="pc-augs">${augIcons}</div>` : ''}
          </div>
        `;
      }).join('');

      // Turn logs
      const logList = $('log-list');
      const logs = (state.logs || []).slice(-35).reverse();
      logList.innerHTML = logs.map((entry) => `<li class="log-item ${entry.kind || ''}">${escapeHtml(entry.text)}</li>`).join('');

      // Bottom Dock
      this.renderBottomDock(state, cur, uiCtx);
    }

    renderBottomDock(state, cur, uiCtx) {
      const canAct = uiCtx.canControlCurrentTurn && state.phase !== 'AUGMENT_DRAFT' && state.phase !== 'GAMEOVER';
      const handEl = $('hand-pills');
      const pieceEl = $('piece-btns');
      const skillsEl = $('active-skills');
      const throwBtn = $('btn-throw');

      // Hand pills
      if (!cur || cur.hand.length === 0) {
        handEl.innerHTML = '<span class="hand-empty">보유 윷 패 없음</span>';
      } else {
        handEl.innerHTML = cur.hand.map((t, idx) => {
          const info = THROW_TYPES[t.type] || THROW_TYPES.DO;
          const active = idx === uiCtx.selectedHandIdx;
          return `
            <button class="hand-pill ${active ? 'selected' : ''}" data-hand-idx="${idx}" style="border-color:${info.color}" type="button" ${canAct ? '' : 'disabled'}>
              <span>${info.emoji}</span>
              <strong>${info.label}</strong>
              <small>${info.steps > 0 ? `+${info.steps}` : info.steps}</small>
            </button>
          `;
        }).join('');
      }

      // Piece quick buttons (no piece numbers shown, identified by player color + position/stack)
      if (!cur) {
        pieceEl.innerHTML = '';
      } else {
        const curCol = PLAYER_COLORS[cur.index] || PLAYER_COLORS[0];
        pieceEl.innerHTML = cur.pieces.map((p) => {
          const isFin = p.pos === GOAL_POS;
          const isHome = p.pos === HOME_POS;
          const isMovable = canAct && uiCtx.movablePieceIds.has(p.id);
          const isSel = canAct && uiCtx.selectedPieceId === p.id;
          const stackCount = !isFin && !isHome
            ? cur.pieces.filter((x) => x.pos === p.pos).length
            : 1;

          let posLabel = '대기';
          if (isFin) posLabel = '완주';
          else if (p.pos === 0) posLabel = '참먹이';
          else if (p.pos === 22) posLabel = '중앙방';
          else if (!isHome) posLabel = `${p.pos}칸`;

          const badges = [];
          if (p.isGolden) badges.push('👑');
          if (stackCount > 1) badges.push(`×${stackCount}`);

          return `
            <button class="piece-btn ${isSel ? 'selected' : ''} ${isMovable ? 'movable' : ''} ${isFin ? 'finished' : ''}"
                    data-piece-id="${p.id}" type="button" ${!canAct || isFin ? 'disabled' : ''}>
              <span class="pb-visual">
                <span class="pb-token ${isHome ? 'is-home' : ''}" style="background:${isFin ? '#64748b' : curCol.primary}"></span>
                ${badges.length ? `<span class="pb-badge">${badges.join('')}</span>` : ''}
              </span>
              <small>${posLabel}</small>
            </button>
          `;
        }).join('');
      }

      // Active augment skills & throw reroll
      const skillBtns = [];
      if (cur && canAct) {
        if (cur.augments.includes('reroll_hoarder') && !cur.rerollThrowUsed && cur.hand.length > 0 && state.phase === 'MOVE') {
          skillBtns.push(`
            <button class="skill-btn" id="btn-reroll-throw" type="button" title="마지막 윷 결과를 다시 던집니다">
              🎲 재던지기
            </button>
          `);
        }

        cur.augments.forEach((id) => {
          const a = getAugment(id);
          if (!a || a.kind !== 'active') return;
          const cd = cur.cooldowns[id] || 0;
          const uses = cur.uses[id] || 0;
          const exhausted = a.maxUses && uses >= a.maxUses;
          const disabled = exhausted || cd > 0 || uiCtx.busyAnim;
          const sub = exhausted ? '완료' : cd > 0 ? `${cd}턴` : '사용';
          skillBtns.push(`
            <button class="skill-btn tier-${a.tier}" data-active-aug="${id}" type="button" ${disabled ? 'disabled' : ''} title="${escapeHtml(a.desc)}">
              ${a.icon} ${escapeHtml(a.name)} <small>(${sub})</small>
            </button>
          `);
        });
      }
      skillsEl.innerHTML = skillBtns.join('');

      // Main Throw button
      const throwsLeft = cur ? cur.throwsLeft : 0;
      const canThrow = canAct && throwsLeft > 0 && !uiCtx.busyAnim;
      throwBtn.disabled = !canThrow;
      if (!cur) {
        throwBtn.innerHTML = '🎲 윷 던지기';
      } else if (!canAct) {
        throwBtn.innerHTML = `⏳ ${escapeHtml(cur.nickname)} 진행 중`;
      } else if (throwsLeft > 0) {
        throwBtn.innerHTML = `🎲 윷 던지기 <span class="throw-count">×${throwsLeft}</span> <kbd>Space</kbd>`;
      } else if (cur.hand.length > 0) {
        throwBtn.innerHTML = '👆 말 이동 선택';
      } else {
        throwBtn.innerHTML = '턴 정리 중...';
      }
    }

    renderPromptBar(promptInfo) {
      const bar = $('prompt-bar');
      if (!promptInfo) {
        bar.classList.add('hidden');
        return;
      }
      bar.classList.remove('hidden');
      $('prompt-title').textContent = promptInfo.title;
      $('prompt-desc').textContent = promptInfo.desc || '';
      const actions = $('prompt-actions');
      actions.innerHTML = (promptInfo.buttons || []).map((b, i) => `
        <button class="prompt-btn ${b.primary ? 'primary' : ''}" data-prompt-idx="${i}" type="button">${escapeHtml(b.label)}</button>
      `).join('');
    }

    renderAugmentModal(draftInfo, player, rerollsLeft, waitingCount, totalHumans) {
      if (!draftInfo) {
        this.els.modalAugment.classList.add('hidden');
        return;
      }
      this.els.modalAugment.classList.remove('hidden');
      $('aug-modal-title').textContent = draftInfo.title || '증강 선택';
      $('aug-modal-sub').textContent = `${player.nickname}님의 증강 1개를 선택하세요!`;

      const waitEl = $('aug-wait-msg');
      if (draftInfo.picked) {
        waitEl.classList.remove('hidden');
        waitEl.textContent = `⏳ 다른 플레이어 선택 대기 중... (${totalHumans - waitingCount}/${totalHumans})`;
      } else {
        waitEl.classList.add('hidden');
      }

      const cardsEl = $('aug-cards-grid');
      if (draftInfo.picked) {
        cardsEl.innerHTML = '<div class="aug-picked-done">✅ 증강 선택 완료! 다른 플레이어를 기다리는 중입니다...</div>';
        $('btn-aug-reroll').classList.add('hidden');
        return;
      }

      cardsEl.innerHTML = draftInfo.choices.map((id) => {
        const a = getAugment(id);
        if (!a) return '';
        const tier = AUGMENT_TIERS[a.tier] || AUGMENT_TIERS.silver;
        return `
          <button class="aug-card tier-${a.tier}" data-pick-aug="${a.id}" type="button" style="background:${tier.bg}; border-color:${tier.border}">
            <div class="aug-card-top">
              <span class="tier-pill tier-${a.tier}">${tier.label}</span>
              <span class="aug-kind">${a.kind === 'active' ? '액티브' : '패시브'}</span>
            </div>
            <div class="aug-card-icon">${a.icon}</div>
            <h3 class="aug-card-name">${escapeHtml(a.name)}</h3>
            <p class="aug-card-summary">${escapeHtml(a.summary)}</p>
            <p class="aug-card-desc">${escapeHtml(a.desc)}</p>
            <span class="aug-pick-cta">선택하기</span>
          </button>
        `;
      }).join('');

      const rerollBtn = $('btn-aug-reroll');
      rerollBtn.classList.remove('hidden');
      rerollBtn.disabled = rerollsLeft <= 0;
      rerollBtn.textContent = `🎲 리롤 (${rerollsLeft}회 남음)`;
    }

    renderGameOver(result, isNewBest, isOnlineHostOrOffline) {
      $('gameover-winner-title').textContent = result.winnerTitle;
      $('gameover-subtitle').textContent = result.subtitle;
      $('new-record-tag').classList.toggle('hidden', !isNewBest);

      $('gameover-rankings').innerHTML = result.rankings.map((r, idx) => {
        const col = PLAYER_COLORS[r.index] || PLAYER_COLORS[0];
        const augTags = r.augments.map((id) => {
          const a = getAugment(id);
          return a ? `${a.icon} ${a.name}` : '';
        }).filter(Boolean).join(' · ');
        return `
          <div class="rank-row ${idx === 0 ? 'rank-1' : ''}">
            <div class="rank-left">
              <span class="rank-num">${idx === 0 ? '👑' : `${idx + 1}위`}</span>
              <div>
                <strong style="color:${col.primary}">${escapeHtml(r.nickname)}</strong>
                <div class="rank-sub">완주 ${r.finished}/${r.totalPieces} · 잡기 ${r.captures}회 · 점수 ${r.score.toLocaleString()}</div>
                ${augTags ? `<div class="rank-augs">${escapeHtml(augTags)}</div>` : ''}
              </div>
            </div>
          </div>
        `;
      }).join('');

      $('btn-play-again').classList.toggle('hidden', !isOnlineHostOrOffline);
    }
  }

  window.YutUI = YutUI;
})();
