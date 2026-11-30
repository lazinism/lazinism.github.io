(() => {
  'use strict';

  const { BEST_SCORE_KEY, STATS_KEY, MAX_HAND, PHASES } = window.AstraConstants;
  const { CHARACTERS } = window.AstraCharacters;
  const { getCardDef } = window.AstraCards;
  const { getTile } = window.AstraBoard;
  const sfx = window.AstraAudio;
  const net = window.AstraNet;
  const ai = window.AstraAI;
  const { BoardRenderer } = window.AstraRenderer;
  const { AstraUI } = window.AstraUI;
  const { AstraEngine } = window.AstraEngine;

  const app = {
    screen: 'start',
    selectedCharId: 'mimi',
    mySlotIdx: 0,
    lobby: { roomCode: '', slots: [] },
    state: null,
    stats: loadStats(),
    lastFrame: 0,
  };

  function loadStats() {
    let bestScore = 0;
    let wins = 0;
    try {
      bestScore = parseInt(localStorage.getItem(BEST_SCORE_KEY) || '0', 10) || 0;
      wins = (JSON.parse(localStorage.getItem(STATS_KEY) || '{}')).wins || 0;
    } catch { /* noop */ }
    return { bestScore, wins };
  }

  function saveStats(score, didWin) {
    if (score > app.stats.bestScore) app.stats.bestScore = score;
    if (didWin) app.stats.wins += 1;
    try {
      localStorage.setItem(BEST_SCORE_KEY, String(app.stats.bestScore));
      localStorage.setItem(STATS_KEY, JSON.stringify(app.stats));
    } catch { /* noop */ }
  }

  const canvas = document.getElementById('board-canvas');
  const renderer = new BoardRenderer(canvas, onBoardTileClick);

  const engine = new AstraEngine({
    getState: () => app.state,
    setState: (s) => { app.state = s; },
    onSync: syncAll,
    onGameOver: showGameOverForLocal,
    sfx(name) {
      if (sfx[name]) sfx[name]();
      if (net.getRole() === 'host') net.send({ type: 'SFX', name });
    },
    pushPopup(tileId, text, color) {
      renderer.pushPopup(tileId, text, color);
      if (net.getRole() === 'host') net.send({ type: 'POPUP', tileId, text, color });
    },
  });

  const ui = new AstraUI({
    selectStartChar(id) {
      app.selectedCharId = id;
      sfx.click();
      ui.renderStartScreen(app.selectedCharId, app.stats);
    },
    startSingle() {
      sfx.init();
      sfx.click();
      net.leave();
      const nick = getNickname();
      const aiChars = CHARACTERS.map((c) => c.id).filter((id) => id !== app.selectedCharId);
      app.mySlotIdx = 0;
      app.screen = 'game';
      ui.showScreen('game');
      renderer.resize();
      engine.startMatch([
        { name: nick, charId: app.selectedCharId, isBot: false, peerId: 'HOST' },
        { name: 'AI 루나', charId: aiChars[0], isBot: true, peerId: null },
        { name: 'AI 카이', charId: aiChars[1], isBot: true, peerId: null },
        { name: 'AI 노아', charId: aiChars[2], isBot: true, peerId: null },
      ]);
    },
    async createRoom() {
      sfx.init();
      sfx.click();
      ui.setStartError('');
      const nick = getNickname();
      try {
        const res = await net.createRoom(nick);
        const chars = CHARACTERS.map((c) => c.id);
        app.mySlotIdx = 0;
        app.lobby = {
          roomCode: res.roomCode,
          slots: [
            { name: nick, charId: app.selectedCharId, isBot: false, peerId: 'HOST' },
            { name: 'AI 봇 1', charId: chars[1], isBot: true, peerId: null },
            { name: 'AI 봇 2', charId: chars[2], isBot: true, peerId: null },
            { name: 'AI 봇 3', charId: chars[3], isBot: true, peerId: null },
          ],
        };
        app.screen = 'lobby';
        ui.showScreen('lobby');
        ui.renderLobby(app.lobby, true, 0);
      } catch (err) {
        ui.setStartError(err.message);
      }
    },
    async joinRoom() {
      sfx.init();
      sfx.click();
      ui.setStartError('');
      try {
        await net.joinRoom(document.getElementById('input-room-code').value, getNickname());
      } catch (err) {
        ui.setStartError(err.message);
      }
    },
    copyRoomCode() { copyText(app.lobby.roomCode); ui.showCopyConfirm(); },
    copyInviteLink() { copyText(net.getInviteUrl()); ui.showCopyConfirm(); },
    cycleLobbyChar(slotIdx) {
      sfx.click();
      if (net.getRole() === 'guest') {
        const cur = app.lobby.slots[app.mySlotIdx]?.charId || app.selectedCharId;
        const idx = CHARACTERS.findIndex((c) => c.id === cur);
        net.send({ type: 'LOBBY_CHAR', charId: CHARACTERS[(idx + 1) % CHARACTERS.length].id });
        return;
      }
      const slot = app.lobby.slots[slotIdx];
      if (!slot) return;
      const idx = CHARACTERS.findIndex((c) => c.id === slot.charId);
      slot.charId = CHARACTERS[(idx + 1) % CHARACTERS.length].id;
      broadcastLobby();
    },
    startMultiplayer() {
      if (net.getRole() !== 'host') return;
      sfx.click();
      app.screen = 'game';
      ui.showScreen('game');
      renderer.resize();
      engine.startMatch(app.lobby.slots);
    },
    leaveLobby() {
      sfx.click();
      net.leave();
      app.screen = 'start';
      ui.showScreen('start');
    },
    toggleCamera: () => { sfx.click(); ui.showToast(renderer.toggleOverview() === 'overview' ? '전체 맵 보기' : '현재 플레이어 포커스'); },
    zoomIn: () => renderer.zoomBy(1.18),
    zoomOut: () => renderer.zoomBy(0.84),
    focusActive: () => { sfx.click(); renderer.focusActive(); },
    toggleMute() { ui.setMuteIcon(sfx.toggleMute()); },
    openPause() {
      if (app.screen !== 'game') return;
      if (net.getRole() === 'offline') engine.clearTimers();
      app.screen = 'pause';
      ui.showScreen('pause');
    },
    closePause() {
      if (app.screen !== 'pause') return;
      app.screen = 'game';
      ui.showScreen('game');
      if (app.state && net.getRole() === 'offline') {
        if (app.state.phase === PHASES.MOVING) engine.scheduleMoveStep();
        else scheduleAIIfNeeded();
      }
    },
    exitToTitle() {
      engine.clearTimers();
      net.leave();
      app.state = null;
      app.screen = 'start';
      ui.showScreen('start');
      ui.renderStartScreen(app.selectedCharId, app.stats);
    },
    playAgain() {
      if (net.getRole() === 'guest') { ui.showToast('방장이 새 게임을 시작할 때까지 대기해 주세요.'); return; }
      if (net.getRole() === 'host') this.startMultiplayer();
      else this.startSingle();
    },
    onPrimaryAction() {
      if (!app.state) return;
      if (app.state.phase === PHASES.COMBAT_RESULT) dispatchIntent({ type: 'CONFIRM_COMBAT' });
      else if (app.state.phase === PHASES.TURN_ACTION) dispatchIntent({ type: 'ROLL_DICE' });
    },
    useSkill() {
      if (!app.state) return;
      const p = app.state.players[app.mySlotIdx];
      if (p.charId === 'ren') {
        app.state.pendingTarget = { cardIndex: -1, cardId: '__ren_skill__', targetType: 'player_any', isSkill: true };
        app.state.phase = PHASES.SELECT_TARGET;
        ui.renderGame(app.state, app.mySlotIdx, net.getRole(), net.getRoomCode());
        return;
      }
      dispatchIntent({ type: 'USE_SKILL' });
    },
    handleCardAction(cardIndex) {
      if (!app.state) return;
      const p = app.state.players[app.mySlotIdx];
      if (app.state.phase === PHASES.DISCARD) { dispatchIntent({ type: 'DISCARD_CARD', cardIndex }); return; }
      const cid = p.hand[cardIndex];
      const def = getCardDef(cid);
      if (!def || def.category !== 'effect') return;

      if (def.targetType === 'smart_dice') {
        app.state.pendingTarget = { cardIndex, cardId: cid, targetType: 'smart_dice' };
        app.state.phase = PHASES.SELECT_SMART_DICE;
        ui.renderGame(app.state, app.mySlotIdx, net.getRole(), net.getRoomCode());
      } else if (def.targetType === 'enemy_player' || def.targetType === 'tile') {
        app.state.pendingTarget = { cardIndex, cardId: cid, targetType: def.targetType };
        app.state.phase = PHASES.SELECT_TARGET;
        ui.renderGame(app.state, app.mySlotIdx, net.getRole(), net.getRoomCode());
      } else {
        dispatchIntent({ type: 'PLAY_CARD', cardIndex });
      }
    },
    confirmSmartDice(val) {
      if (!app.state || !app.state.pendingTarget) return;
      const cardIndex = app.state.pendingTarget.cardIndex;
      app.state.pendingTarget = null;
      app.state.phase = PHASES.TURN_ACTION;
      dispatchIntent({ type: 'PLAY_CARD', cardIndex, smartRoll: val });
    },
    confirmPlayerTarget(targetPlayerIdx) {
      if (!app.state || !app.state.pendingTarget) return;
      const pt = app.state.pendingTarget;
      app.state.pendingTarget = null;
      app.state.phase = PHASES.TURN_ACTION;
      if (pt.isSkill) dispatchIntent({ type: 'USE_SKILL', targetIdx: targetPlayerIdx });
      else dispatchIntent({ type: 'PLAY_CARD', cardIndex: pt.cardIndex, targetPlayerIdx });
    },
    cancelTarget() {
      if (!app.state) return;
      app.state.pendingTarget = null;
      app.state.phase = PHASES.TURN_ACTION;
      ui.renderGame(app.state, app.mySlotIdx, net.getRole(), net.getRoomCode());
    },
    chooseBranch: (nextTileId) => dispatchIntent({ type: 'CHOOSE_BRANCH', nextTileId }),
    respondHome: (choice) => dispatchIntent({ type: 'RESPOND_HOME', choice }),
    respondDuel: (accept) => dispatchIntent({ type: 'RESPOND_DUEL', accept }),
    respondCounter: (cardIndex) => dispatchIntent({ type: 'RESPOND_COUNTER', cardIndex }),
    submitAttack: (cardIndices) => dispatchIntent({ type: 'SUBMIT_ATTACK', cardIndices }),
    submitDefend: (choice, cardIndices) => dispatchIntent({ type: 'SUBMIT_DEFEND', choice, cardIndices }),
    confirmCombatResult: () => dispatchIntent({ type: 'CONFIRM_COMBAT' }),
    buyShopItem: (itemIndex) => dispatchIntent({ type: 'BUY_SHOP', itemIndex }),
    closeShop: () => dispatchIntent({ type: 'CLOSE_SHOP' }),
  });

  function getNickname() {
    return (document.getElementById('input-nickname').value || '플레이어').trim().slice(0, 12) || '플레이어';
  }

  function copyText(str) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(str).catch(() => fallbackCopy(str));
    } else { fallbackCopy(str); }
  }

  function fallbackCopy(str) {
    try {
      const ta = Object.assign(document.createElement('textarea'), { value: str });
      ta.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
    } catch { /* noop */ }
  }

  function onBoardTileClick(tile) {
    ui.showTileInfo(tile, app.state);
    if (!app.state || app.screen !== 'game' || app.state.turnIdx !== app.mySlotIdx) return;
    if (app.state.phase === PHASES.CHOOSE_BRANCH) {
      if (getTile(app.state.players[app.mySlotIdx].tileId).next.includes(tile.id)) {
        dispatchIntent({ type: 'CHOOSE_BRANCH', nextTileId: tile.id });
      }
    } else if (app.state.phase === PHASES.SELECT_TARGET && app.state.pendingTarget && app.state.pendingTarget.targetType === 'tile') {
      if (tile.type === 'home') { ui.showToast('스타트 홈 타일에는 설치할 수 없습니다.'); return; }
      const cardIndex = app.state.pendingTarget.cardIndex;
      app.state.pendingTarget = null;
      app.state.phase = PHASES.TURN_ACTION;
      dispatchIntent({ type: 'PLAY_CARD', cardIndex, targetTileId: tile.id });
    }
  }

  function dispatchIntent(action) {
    if (!app.state) return;
    if (net.getRole() === 'guest') {
      if (action.type === 'PLAY_CARD' || action.type === 'USE_SKILL') app.state.pendingTarget = null;
      net.send({ type: 'INTENT', action });
      return;
    }
    engine.executeIntent(app.mySlotIdx, action);
  }

  function sanitizeStateForPeer(state, peerId) {
    const clone = JSON.parse(JSON.stringify(state));
    clone.deck = [];
    clone.players.forEach((pl) => {
      pl.handCount = pl.hand.length;
      if (pl.peerId !== peerId) pl.hand = [];
    });
    return clone;
  }

  function syncAll() {
    if (!app.state) return;
    if (net.getRole() === 'host') {
      app.lobby.slots.forEach((slot, idx) => {
        if (!slot.isBot && slot.peerId && slot.peerId !== 'HOST') {
          net.send({ type: 'STATE_SYNC', yourSlotIdx: idx, state: sanitizeStateForPeer(app.state, slot.peerId) }, slot.peerId);
        }
      });
    }
    ui.renderGame(app.state, app.mySlotIdx, net.getRole(), net.getRoomCode());
    scheduleAIIfNeeded();
  }

  function showGameOverForLocal(s) {
    app.screen = 'gameover';
    const me = s.players[app.mySlotIdx] || s.players[0];
    const score = me.stars * 1000 + me.coins * 30 + me.kos * 150 + me.monstersKilled * 80;
    const prevBest = app.stats.bestScore;
    saveStats(score, s.winnerIdx === app.mySlotIdx);
    ui.showScreen('gameover');
    ui.renderGameOver(s, app.mySlotIdx, score > prevBest && score > 0);
  }

  function scheduleAIIfNeeded() {
    clearTimeout(engine.aiTimer);
    if (net.getRole() === 'guest' || !app.state || (app.screen === 'pause' && net.getRole() === 'offline') || app.state.phase === PHASES.GAME_OVER) return;
    const s = app.state;
    let botIdx = null;
    if (s.phase === PHASES.PROMPT_COUNTER && s.pendingCounter && s.players[s.pendingCounter.targetIdx].isBot) botIdx = s.pendingCounter.targetIdx;
    else if (s.phase === PHASES.COMBAT_DEFEND && s.combat && s.players[s.combat.defenderIdx].isBot) botIdx = s.combat.defenderIdx;
    else if (s.phase === PHASES.COMBAT_RESULT && s.combat && s.players[s.combat.attackerIdx].isBot) {
      if (s.combat.kind === 'monster' || (s.combat.defenderIdx !== null && s.players[s.combat.defenderIdx].isBot)) botIdx = s.combat.attackerIdx;
    } else if (s.phase !== PHASES.MOVING && s.players[s.turnIdx] && s.players[s.turnIdx].isBot) botIdx = s.turnIdx;

    if (botIdx !== null) {
      const delay = s.phase === PHASES.COMBAT_RESULT ? 1150 : 520;
      engine.aiTimer = setTimeout(() => runAIStep(botIdx), delay);
    }
  }

  function runAIStep(botIdx) {
    const s = app.state;
    if (!s || s.phase === PHASES.GAME_OVER || (app.screen === 'pause' && net.getRole() === 'offline')) return;
    const p = s.players[botIdx];
    if (s.phase === PHASES.PROMPT_COUNTER) engine.executeIntent(botIdx, { type: 'RESPOND_COUNTER', cardIndex: ai.decideCounter(p) });
    else if (s.phase === PHASES.COMBAT_ATTACK) engine.executeIntent(botIdx, { type: 'SUBMIT_ATTACK', cardIndices: ai.decideAttackCards(s) });
    else if (s.phase === PHASES.COMBAT_DEFEND) {
      const d = ai.decideDefense(s);
      engine.executeIntent(botIdx, { type: 'SUBMIT_DEFEND', choice: d.choice, cardIndices: d.cardIndices });
    } else if (s.phase === PHASES.COMBAT_RESULT) engine.executeIntent(botIdx, { type: 'CONFIRM_COMBAT' });
    else if (s.phase === PHASES.TURN_ACTION) engine.executeIntent(botIdx, ai.decidePreRollAction(s, botIdx));
    else if (s.phase === PHASES.CHOOSE_BRANCH) engine.executeIntent(botIdx, { type: 'CHOOSE_BRANCH', nextTileId: ai.decideBranch(s, botIdx) });
    else if (s.phase === PHASES.PROMPT_HOME) engine.executeIntent(botIdx, { type: 'RESPOND_HOME', choice: ai.decideHomePrompt(s, botIdx) });
    else if (s.phase === PHASES.PROMPT_DUEL && s.pendingDuel) engine.executeIntent(botIdx, { type: 'RESPOND_DUEL', accept: ai.decideDuel(s, botIdx, s.pendingDuel.defenderIdx) });
    else if (s.phase === PHASES.SHOP) {
      ai.decideShop(s, botIdx).forEach((idx) => engine.handleBuyShop(idx));
      engine.executeIntent(botIdx, { type: 'CLOSE_SHOP' });
    } else if (s.phase === PHASES.DISCARD) {
      engine.executeIntent(botIdx, { type: 'DISCARD_CARD', cardIndex: ai.decideDiscard(p, p.hand.length - MAX_HAND)[0] ?? 0 });
    }
  }

  function broadcastLobby() {
    app.lobby.slots.forEach((slot, idx) => {
      if (!slot.isBot && slot.peerId && slot.peerId !== 'HOST') net.send({ type: 'LOBBY_SYNC', lobby: app.lobby, yourSlotIdx: idx }, slot.peerId);
    });
    ui.renderLobby(app.lobby, true, 0);
  }

  net.onMessage((msg, senderPeerId) => {
    if (!msg || !msg.type) return;
    if (net.getRole() === 'host') {
      if (msg.type === 'HELLO') {
        const freeIdx = app.lobby.slots.findIndex((sl) => sl.isBot);
        if (freeIdx === -1) { net.send({ type: 'ROOM_FULL' }, senderPeerId); return; }
        app.lobby.slots[freeIdx] = { name: String(msg.nickname || '게스트').slice(0, 12), charId: app.lobby.slots[freeIdx].charId, isBot: false, peerId: senderPeerId };
        broadcastLobby();
      } else if (msg.type === 'LOBBY_CHAR') {
        const slot = app.lobby.slots.find((sl) => sl.peerId === senderPeerId);
        if (slot && msg.charId) { slot.charId = msg.charId; broadcastLobby(); }
      } else if (msg.type === 'INTENT') {
        const idx = app.lobby.slots.findIndex((sl) => sl.peerId === senderPeerId);
        if (idx >= 0) engine.executeIntent(idx, msg.action);
      } else if (msg.type === 'PEER_LEFT') {
        const idx = app.lobby.slots.findIndex((sl) => sl.peerId === msg.peerId);
        if (idx >= 0) {
          const prev = app.lobby.slots[idx].name;
          app.lobby.slots[idx].isBot = true;
          app.lobby.slots[idx].peerId = null;
          app.lobby.slots[idx].name = `${prev}(AI)`;
          if (app.screen === 'lobby') broadcastLobby();
          if (app.state && app.state.players[idx]) {
            app.state.players[idx].isBot = true;
            app.state.players[idx].name = `${prev}(AI)`;
            engine.addLog(`🤖 ${prev} 연결 끊김 → AI가 이어서 플레이합니다.`);
            syncAll();
          }
        }
      }
      return;
    }

    if (msg.type === 'ROOM_FULL') {
      net.leave();
      ui.setStartError('방 인원(4명)이 모두 찼습니다.');
      app.screen = 'start';
      ui.showScreen('start');
    } else if (msg.type === 'LOBBY_SYNC') {
      app.lobby = msg.lobby;
      app.mySlotIdx = msg.yourSlotIdx;
      app.screen = 'lobby';
      ui.showScreen('lobby');
      ui.renderLobby(app.lobby, false, app.mySlotIdx);
    } else if (msg.type === 'STATE_SYNC') {
      const prevTarget = app.state && app.state.pendingTarget;
      const prevPhase = app.state && app.state.phase;
      app.mySlotIdx = msg.yourSlotIdx;
      app.state = msg.state;
      if (prevTarget && app.state.phase === PHASES.TURN_ACTION && app.state.turnIdx === app.mySlotIdx) {
        app.state.pendingTarget = prevTarget;
        app.state.phase = prevPhase;
      }
      if (app.state.phase === PHASES.GAME_OVER) { showGameOverForLocal(app.state); return; }
      if (app.screen !== 'pause') { app.screen = 'game'; ui.showScreen('game'); }
      renderer.resize();
      ui.renderGame(app.state, app.mySlotIdx, 'guest', net.getRoomCode());
    } else if (msg.type === 'SFX' && sfx[msg.name]) sfx[msg.name]();
    else if (msg.type === 'POPUP') renderer.pushPopup(msg.tileId, msg.text, msg.color);
    else if (msg.type === 'HOST_DISCONNECTED') {
      ui.showToast('방장과의 연결이 종료되었습니다.');
      setTimeout(() => { net.leave(); app.state = null; app.screen = 'start'; ui.showScreen('start'); }, 1500);
    }
  });

  window.addEventListener('keydown', (e) => {
    if (app.screen === 'game' && (e.key === 'Alt' || e.code === 'AltLeft' || e.code === 'AltRight')) { e.preventDefault(); return; }
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (app.screen === 'game') { e.preventDefault(); ui.actions.openPause(); }
      else if (app.screen === 'pause') { e.preventDefault(); ui.actions.closePause(); }
      return;
    }
    if (app.screen !== 'game' || !app.state) return;

    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      ui.actions.onPrimaryAction();
    } else if (e.code === 'KeyE' && app.state.phase === PHASES.TURN_ACTION && app.state.turnIdx === app.mySlotIdx) {
      e.preventDefault();
      if (app.state.players[app.mySlotIdx].skillCd === 0) ui.actions.useSkill();
    } else if (e.key >= '1' && e.key <= '6') {
      const n = parseInt(e.key, 10);
      if (app.state.phase === PHASES.CHOOSE_BRANCH && app.state.turnIdx === app.mySlotIdx) {
        const tile = getTile(app.state.players[app.mySlotIdx].tileId);
        if (tile.next[n - 1] !== undefined) dispatchIntent({ type: 'CHOOSE_BRANCH', nextTileId: tile.next[n - 1] });
      } else if (app.state.phase === PHASES.SELECT_SMART_DICE && app.state.turnIdx === app.mySlotIdx && app.state.pendingTarget) {
        ui.actions.confirmSmartDice(n);
      } else {
        const viewer = app.state.players[app.mySlotIdx];
        if (viewer && viewer.hand[n - 1]) ui.inspectCard(app.state, app.mySlotIdx, n - 1);
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    if (app.screen === 'game' && (e.key === 'Alt' || e.code === 'AltLeft' || e.code === 'AltRight')) e.preventDefault();
  });

  function handleFocusLoss() {
    renderer.drag.active = false;
    if (app.screen === 'game' && net.getRole() === 'offline') ui.actions.openPause();
  }
  window.addEventListener('blur', handleFocusLoss);
  window.addEventListener('pagehide', handleFocusLoss);
  document.addEventListener('visibilitychange', () => { if (document.hidden) handleFocusLoss(); });
  document.addEventListener('touchmove', (e) => {
    if (!e.target.closest('.modal-card, .log-list, .hand-cards, .overlay')) e.preventDefault();
  }, { passive: false });
  window.addEventListener('resize', () => renderer.resize());

  function loop(ts) {
    const dt = app.lastFrame ? Math.min(0.05, (ts - app.lastFrame) / 1000) : 0.016;
    app.lastFrame = ts;
    renderer.update(dt, app.state);
    renderer.render(app.state);
    requestAnimationFrame(loop);
  }

  const roomParam = new URLSearchParams(window.location.search).get('room');
  if (roomParam) document.getElementById('input-room-code').value = roomParam.toUpperCase().slice(0, 6);
  ui.setMuteIcon(sfx.muted);
  ui.renderStartScreen(app.selectedCharId, app.stats);
  ui.showScreen('start');
  requestAnimationFrame(loop);
})();
