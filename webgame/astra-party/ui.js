(() => {
  'use strict';

  const { APP_VERSION, PLAYER_COLORS, STAR_COSTS, PHASES, MAX_HAND, TILE_META } = window.AstraConstants;
  const { CHARACTERS, getCharacterById } = window.AstraCharacters;
  const { getCardDef } = window.AstraCards;
  const { getTile } = window.AstraBoard;
  const modals = window.AstraUIModals;

  const $ = (id) => document.getElementById(id);

  class AstraUI {
    constructor(actions) {
      this.actions = actions;
      this.inspectedCardIdx = null;
      this.combatPickedCards = new Set();
      this.toastTimer = null;
      this.bindStaticEvents();
      this.syncVersion();
    }

    syncVersion() {
      document.querySelectorAll('.version-tag').forEach((el) => {
        el.textContent = APP_VERSION;
      });
    }

    bindStaticEvents() {
      $('btn-start-single').addEventListener('click', () => this.actions.startSingle());
      $('btn-create-room').addEventListener('click', () => this.actions.createRoom());
      $('btn-join-room').addEventListener('click', () => this.actions.joinRoom());
      $('input-room-code').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') this.actions.joinRoom();
      });

      $('btn-copy-code').addEventListener('click', () => this.actions.copyRoomCode());
      $('btn-copy-link').addEventListener('click', () => this.actions.copyInviteLink());
      $('btn-lobby-start').addEventListener('click', () => this.actions.startMultiplayer());
      $('btn-lobby-leave').addEventListener('click', () => this.actions.leaveLobby());

      $('btn-cam-mode').addEventListener('click', () => this.actions.toggleCamera());
      $('btn-zoom-in').addEventListener('click', () => this.actions.zoomIn());
      $('btn-zoom-out').addEventListener('click', () => this.actions.zoomOut());
      $('btn-zoom-focus').addEventListener('click', () => this.actions.focusActive());
      $('btn-log-toggle').addEventListener('click', () => $('log-panel').classList.toggle('open'));
      $('btn-log-close').addEventListener('click', () => $('log-panel').classList.remove('open'));
      $('btn-mute').addEventListener('click', () => this.actions.toggleMute());
      $('btn-pause').addEventListener('click', () => this.actions.openPause());
      $('btn-resume').addEventListener('click', () => this.actions.closePause());
      $('btn-exit-match').addEventListener('click', () => this.actions.exitToTitle());

      $('btn-main-action').addEventListener('click', () => this.actions.onPrimaryAction());
      $('btn-skill').addEventListener('click', () => this.actions.useSkill());
      $('btn-insp-close').addEventListener('click', () => this.closeInspector());
      $('btn-insp-action').addEventListener('click', () => {
        if (this.inspectedCardIdx !== null) {
          this.actions.handleCardAction(this.inspectedCardIdx);
          this.closeInspector();
        }
      });

      $('btn-shop-close').addEventListener('click', () => this.actions.closeShop());
      $('btn-play-again').addEventListener('click', () => this.actions.playAgain());
      $('btn-gameover-home').addEventListener('click', () => this.actions.exitToTitle());
    }

    showScreen(name) {
      $('overlay-start').classList.toggle('hidden', name !== 'start');
      $('overlay-lobby').classList.toggle('hidden', name !== 'lobby');
      $('game-screen').classList.toggle('hidden', name !== 'game' && name !== 'pause' && name !== 'gameover');
      $('overlay-pause').classList.toggle('hidden', name !== 'pause');
      $('overlay-gameover').classList.toggle('hidden', name !== 'gameover');
    }

    setStartError(msg) {
      const el = $('start-net-error');
      el.textContent = msg || '';
      el.classList.toggle('hidden', !msg);
    }

    renderStartScreen(selectedCharId, stats) {
      const grid = $('start-char-grid');
      grid.innerHTML = '';
      CHARACTERS.forEach((c) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `char-pick-btn ${c.id === selectedCharId ? 'active' : ''}`;
        btn.innerHTML = `<span>${c.icon}</span><span>${c.name}</span>`;
        btn.addEventListener('click', () => this.actions.selectStartChar(c.id));
        grid.appendChild(btn);
      });

      const ch = getCharacterById(selectedCharId);
      $('start-char-detail').innerHTML = `
        <strong>${ch.icon} ${ch.name} (${ch.title})</strong> · HP ${ch.maxHp} / ATK +${ch.atk} / DEF +${ch.def}<br/>
        <b>액티브(${ch.cooldown}턴):</b> ${ch.activeName} — ${ch.activeDesc}<br/>
        <b>패시브:</b> ${ch.passiveName} — ${ch.passiveDesc}
      `;

      $('start-best-score').textContent = `${(stats.bestScore || 0).toLocaleString()}점 · ${stats.wins || 0}승`;
    }

    renderLobby(lobbyState, isHost, mySlotIdx) {
      modals.renderLobby(lobbyState, isHost, mySlotIdx, this.actions);
    }

    showCopyConfirm() {
      const el = $('lobby-copy-msg');
      el.classList.remove('hidden');
      clearTimeout(this.copyTimer);
      this.copyTimer = setTimeout(() => el.classList.add('hidden'), 2000);
    }

    showToast(msg) {
      const el = $('toast-banner');
      el.textContent = msg;
      el.classList.remove('hidden');
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => el.classList.add('hidden'), 2400);
    }

    setMuteIcon(muted) {
      $('btn-mute').textContent = muted ? '🔇' : '🔊';
    }

    showTileInfo(tile, state) {
      const el = $('tile-info-pill');
      if (!tile) {
        el.classList.add('hidden');
        return;
      }
      const meta = TILE_META[tile.type] || TILE_META.coin;
      const haz = state && state.hazards && state.hazards[tile.id];
      const hazStr = haz ? (haz.type === 'barricade' ? ' · 🚧 통행차단' : ' · 🪤 코인함정') : '';
      const ownerStr = tile.type === 'home' ? ` (P${tile.homeOwner + 1})` : '';
      el.textContent = `${meta.icon} ${meta.label}${ownerStr}${hazStr}`;
      el.classList.remove('hidden');
    }

    closeInspector() {
      this.inspectedCardIdx = null;
      $('card-inspector').classList.add('hidden');
    }

    renderGame(state, viewerIdx, netRole, roomCode) {
      if (!state || !state.players || !state.players.length) return;
      const turnPlayer = state.players[state.turnIdx];
      const viewer = state.players[viewerIdx] || state.players[0];

      $('hud-round').textContent = `R${state.round}`;
      $('hud-turn-banner').textContent = `${turnPlayer.name}의 턴${turnPlayer.koTurns > 0 ? ' (기절)' : ''}`;
      const netBadge = $('hud-net-badge');
      if (netRole !== 'offline' && roomCode) {
        netBadge.textContent = `${netRole === 'host' ? 'HOST' : 'P2P'} · ${roomCode}`;
        netBadge.classList.remove('hidden');
      } else {
        netBadge.classList.add('hidden');
      }

      // Players strip
      const strip = $('players-strip');
      strip.innerHTML = '';
      state.players.forEach((p, idx) => {
        const ch = getCharacterById(p.charId);
        const col = PLAYER_COLORS[idx];
        const chip = document.createElement('div');
        chip.className = `p-chip ${idx === state.turnIdx ? 'active-turn' : ''} ${p.koTurns > 0 ? 'is-ko' : ''}`;
        chip.style.borderLeft = `3px solid ${col.main}`;
        const buffs = `${p.shieldCount > 0 ? '🛡' : ''}${p.hasBomb ? '💣' : ''}${p.soulLink ? '🔗' : ''}${p.charId === 'alana' && p.alanaPassiveReady ? '⚡' : ''}`;
        chip.innerHTML = `
          <div class="p-chip-top">
            <span class="p-chip-name">${ch.icon} ${p.name}${idx === viewerIdx ? '(나)' : ''}</span>
            <span>${buffs}</span>
          </div>
          <div class="p-chip-stats">
            <span class="p-stars">★${p.stars}/3</span>
            <span class="p-coins">🪙${p.coins}</span>
            <span class="p-hp">♥${p.hp}/${p.maxHp}</span>
          </div>
        `;
        strip.appendChild(chip);
      });

      // Log
      const logList = $('log-list');
      logList.innerHTML = '';
      state.logs.slice(0, 28).forEach((entry) => {
        const li = document.createElement('li');
        li.textContent = entry;
        logList.appendChild(li);
      });

      this.renderDock(state, viewerIdx);
      this.renderPromptBar(state, viewerIdx);
      this.renderCombatModal(state, viewerIdx);
      this.renderShopModal(state, viewerIdx);
    }

    renderDock(state, viewerIdx) {
      const viewer = state.players[viewerIdx];
      const isMyTurn = state.turnIdx === viewerIdx && !viewer.isBot;
      const canActPreRoll = isMyTurn && state.phase === PHASES.TURN_ACTION && viewer.koTurns === 0;

      const mainBtn = $('btn-main-action');
      if (canActPreRoll) {
        mainBtn.disabled = false;
        mainBtn.innerHTML = viewer.forcedRoll
          ? `🎯 이동 (${viewer.forcedRoll}칸) <kbd>Space</kbd>`
          : `🎲 굴리기 <kbd>Space</kbd>`;
      } else if (state.phase === PHASES.COMBAT_RESULT) {
        mainBtn.disabled = false;
        mainBtn.innerHTML = `확인 <kbd>Space</kbd>`;
      } else {
        mainBtn.disabled = true;
        mainBtn.textContent = isMyTurn ? '진행 중...' : `${state.players[state.turnIdx].name} 대기`;
      }

      // Skill button
      const ch = getCharacterById(viewer.charId);
      const skillBtn = $('btn-skill');
      $('btn-skill-icon').textContent = ch.icon;
      $('btn-skill-name').textContent = `${ch.activeName} (E)`;
      $('btn-skill-cd').textContent = viewer.skillCd === 0 ? '준비됨' : `쿨타임 ${viewer.skillCd}턴`;
      skillBtn.disabled = !(canActPreRoll && viewer.skillCd === 0);

      // Hand cards
      const handEl = $('hand-cards');
      handEl.innerHTML = '';
      viewer.hand.forEach((cid, idx) => {
        const def = getCardDef(cid);
        if (!def) return;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `hand-card cat-${def.category} ${this.inspectedCardIdx === idx ? 'selected' : ''}`;
        btn.innerHTML = `
          <div class="hc-top">
            <span>${def.icon}</span>
            <span class="hc-key">${idx + 1}</span>
          </div>
          <div class="hc-name">${def.name}</div>
        `;
        btn.addEventListener('click', () => this.inspectCard(state, viewerIdx, idx));
        handEl.appendChild(btn);
      });

      if (this.inspectedCardIdx !== null && this.inspectedCardIdx >= viewer.hand.length) {
        this.closeInspector();
      }
    }

    inspectCard(state, viewerIdx, idx) {
      const viewer = state.players[viewerIdx];
      const cid = viewer.hand[idx];
      const def = getCardDef(cid);
      if (!def) return;

      this.inspectedCardIdx = idx;
      $('insp-icon').textContent = def.icon;
      $('insp-name').textContent = def.name;
      const catNames = { attack: '공격', defense: '방어', effect: '효과', counter: '카운터' };
      $('insp-badge').textContent = def.cost ? `${catNames[def.category]} · 코스트 ${def.cost}` : catNames[def.category];
      $('insp-desc').textContent = def.desc;

      const btn = $('btn-insp-action');
      const isMyTurn = state.turnIdx === viewerIdx && !viewer.isBot;
      if (isMyTurn && state.phase === PHASES.DISCARD) {
        btn.classList.remove('hidden');
        btn.textContent = '버리기';
      } else if (isMyTurn && state.phase === PHASES.TURN_ACTION && def.category === 'effect' && viewer.effectPlaysLeft > 0) {
        btn.classList.remove('hidden');
        btn.textContent = '사용하기';
      } else {
        btn.classList.add('hidden');
      }

      $('card-inspector').classList.remove('hidden');
      this.renderDock(state, viewerIdx);
    }

    renderPromptBar(state, viewerIdx) {
      const bar = $('prompt-bar');
      const titleEl = $('prompt-title');
      const descEl = $('prompt-desc');
      const actEl = $('prompt-actions');
      actEl.innerHTML = '';

      const p = state.players[state.turnIdx];
      const isMyTurn = state.turnIdx === viewerIdx && !p.isBot;

      if (state.phase === PHASES.CHOOSE_BRANCH && isMyTurn) {
        const tile = getTile(p.tileId);
        titleEl.textContent = '🔀 갈림길 선택';
        descEl.textContent = `남은 이동: ${state.moving ? state.moving.stepsLeft : 0}칸 · 보드에서 빛나는 칸을 탭하거나 버튼 선택`;
        tile.next.forEach((nid, i) => {
          const lbl = (tile.branchLabels && tile.branchLabels[i]) || `경로 ${i + 1}`;
          const btn = this.makeBtn(`${lbl} (${i + 1})`, 'primary-btn sm-btn', () => this.actions.chooseBranch(nid));
          actEl.appendChild(btn);
        });
        bar.classList.remove('hidden');
        return;
      }

      if (state.phase === PHASES.PROMPT_HOME && isMyTurn) {
        const cost = p.stars < 3 ? STAR_COSTS[p.stars] : 999;
        const canProm = p.stars < 3 && p.coins >= cost;
        const isLanding = state.moving && state.moving.landingCheck;
        titleEl.textContent = '🏠 내 스타트 홈!';
        descEl.textContent = canProm
          ? `스타 승급 가능! (${cost}🪙 소모 → ★${p.stars + 1})`
          : '홈에서 쉬어 HP +2 회복하거나 계속 지나갈 수 있습니다.';
        if (canProm) {
          actEl.appendChild(this.makeBtn(`⭐ 승급하고 정지 (${cost}🪙)`, 'primary-btn sm-btn', () => this.actions.respondHome('PROMOTE')));
        }
        if (!isLanding) {
          actEl.appendChild(this.makeBtn('💚 정지 (+2HP)', 'accent-btn sm-btn', () => this.actions.respondHome('REST')));
          actEl.appendChild(this.makeBtn('💨 계속 이동', 'secondary-btn sm-btn', () => this.actions.respondHome('PASS')));
        } else {
          actEl.appendChild(this.makeBtn('다음에 승급', 'secondary-btn sm-btn', () => this.actions.respondHome('PASS')));
        }
        bar.classList.remove('hidden');
        return;
      }

      if (state.phase === PHASES.PROMPT_DUEL && isMyTurn && state.pendingDuel) {
        const rival = state.players[state.pendingDuel.defenderIdx];
        titleEl.textContent = `⚔️ ${rival.name}와(과) 마주쳤습니다!`;
        descEl.textContent = `상대 HP ${rival.hp}/${rival.maxHp} · 🪙${rival.coins} — 결투를 신청할까요?`;
        actEl.appendChild(this.makeBtn('⚔️ 결투 신청', 'primary-btn sm-btn', () => this.actions.respondDuel(true)));
        actEl.appendChild(this.makeBtn('💨 지나가기', 'secondary-btn sm-btn', () => this.actions.respondDuel(false)));
        bar.classList.remove('hidden');
        return;
      }

      if (state.phase === PHASES.PROMPT_COUNTER && state.pendingCounter && state.pendingCounter.targetIdx === viewerIdx) {
        const target = state.players[viewerIdx];
        const cardDef = getCardDef(state.pendingCounter.cardId);
        titleEl.textContent = `⚡ 카운터 발동 기회!`;
        descEl.textContent = `상대가 [${cardDef.name}] 카드를 사용했습니다!`;
        target.hand.forEach((cid, idx) => {
          if (cid === 'barrier' || cid === 'eye_for_eye') {
            const d = getCardDef(cid);
            actEl.appendChild(this.makeBtn(`${d.icon} ${d.name}`, 'accent-btn sm-btn', () => this.actions.respondCounter(idx)));
          }
        });
        actEl.appendChild(this.makeBtn('그냥 맞기', 'secondary-btn sm-btn', () => this.actions.respondCounter(null)));
        bar.classList.remove('hidden');
        return;
      }

      if (state.phase === PHASES.SELECT_SMART_DICE && isMyTurn) {
        titleEl.textContent = '🎯 정밀 주사위';
        descEl.textContent = '이번 턴 이동할 주사위 눈(1~6)을 선택하세요.';
        for (let n = 1; n <= 6; n++) {
          actEl.appendChild(this.makeBtn(`🎲 ${n}`, 'primary-btn sm-btn', () => this.actions.confirmSmartDice(n)));
        }
        actEl.appendChild(this.makeBtn('취소', 'secondary-btn sm-btn', () => this.actions.cancelTarget()));
        bar.classList.remove('hidden');
        return;
      }

      if (state.phase === PHASES.SELECT_TARGET && isMyTurn && state.pendingTarget) {
        const pt = state.pendingTarget;
        const d = getCardDef(pt.cardId);
        titleEl.textContent = `${d ? d.icon : '⚡'} 대상 선택`;
        if (pt.targetType === 'tile') {
          descEl.textContent = '보드판에서 설치할 칸을 직접 클릭/탭하세요.';
        } else {
          descEl.textContent = '대상 플레이어를 선택하세요.';
          state.players.forEach((pl, idx) => {
            if (pt.targetType === 'enemy_player' && idx === viewerIdx) return;
            if (pl.koTurns > 0) return;
            actEl.appendChild(
              this.makeBtn(`${getCharacterById(pl.charId).icon} ${pl.name} (♥${pl.hp})`, 'primary-btn sm-btn', () =>
                this.actions.confirmPlayerTarget(idx)
              )
            );
          });
        }
        actEl.appendChild(this.makeBtn('취소', 'secondary-btn sm-btn', () => this.actions.cancelTarget()));
        bar.classList.remove('hidden');
        return;
      }

      if (state.phase === PHASES.DISCARD && isMyTurn) {
        const over = p.hand.length - MAX_HAND;
        titleEl.textContent = `🃏 손패 한도 초과 (${p.hand.length}/${MAX_HAND})`;
        descEl.textContent = `아래 손패에서 ${over}장을 선택해 버리세요.`;
        bar.classList.remove('hidden');
        return;
      }

      bar.classList.add('hidden');
    }

    renderCombatModal(state, viewerIdx) {
      modals.renderCombatModal(state, viewerIdx, this.combatPickedCards, this.actions);
    }

    renderShopModal(state, viewerIdx) {
      modals.renderShopModal(state, viewerIdx, this.actions);
    }

    renderGameOver(state, viewerIdx, isNewBest) {
      modals.renderGameOver(state, viewerIdx, isNewBest);
    }

    makeBtn(label, cls, onClick) {
      return modals.makeBtn(label, cls, onClick);
    }
  }

  window.AstraUI = { AstraUI };
})();
