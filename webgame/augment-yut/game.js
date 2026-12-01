(() => {
  'use strict';

  const C = window.YutConst;
  const B = window.YutBoard;
  const A = window.YutAugments;
  const AI = window.YutAI;
  const Net = window.YutNet;
  const Audio = window.YutAudio;
  const Renderer = window.YutRenderer;
  const UI = window.YutUI;

  const $ = (id) => document.getElementById(id);

  // Runtime Context
  const ui = new UI();
  let renderer = null;
  let rafId = null;

  let mode = 'single'; // 'single' | 'local' | 'online'
  let localRole = 'offline'; // 'offline' | 'host' | 'guest'
  let myPeerId = '';
  let myPlayerIndex = 0; // In online mode, guest's assigned index; in single, 0; in local, current turn
  let isPaused = false;
  let busyAnim = false;
  let aiTimer = null;

  // UI Selection & Prompt State
  let selectedHandIdx = 0;
  let selectedPieceId = null;
  let promptMode = null; // null | 'TARGET_TILE' | 'TARGET_PLAYER' | 'SWAP_OWN' | 'SWAP_ENEMY' | 'TIME_REWIND'
  let pendingActiveAugId = null;
  let swapOwnPieceId = null;
  let localPassHandoffAck = true;

  // Lobby State (Online)
  const lobbyState = {
    roomCode: '',
    teamMode: false,
    chaosMode: false,
    nakEnabled: true,
    slots: [
      { kind: 'human', nickname: '방장', peerId: 'host', isHost: true },
      { kind: 'empty', nickname: '', peerId: null, isHost: false },
      { kind: 'empty', nickname: '', peerId: null, isHost: false },
      { kind: 'empty', nickname: '', peerId: null, isHost: false },
    ],
  };

  // Authoritative Game State
  let state = null;

  function loadStats() {
    let best = 0;
    let stats = { games: 0, wins: 0 };
    try {
      best = parseInt(localStorage.getItem(C.STORAGE_BEST_KEY) || '0', 10) || 0;
      const raw = localStorage.getItem(C.STORAGE_STATS_KEY);
      if (raw) stats = { ...stats, ...JSON.parse(raw) };
    } catch { /* noop */ }
    return { best, stats };
  }

  function saveMatchStats(score, didWin) {
    const { best, stats } = loadStats();
    const nextBest = Math.max(best, score);
    const nextStats = {
      games: (stats.games || 0) + 1,
      wins: (stats.wins || 0) + (didWin ? 1 : 0),
    };
    try {
      localStorage.setItem(C.STORAGE_BEST_KEY, String(nextBest));
      localStorage.setItem(C.STORAGE_STATS_KEY, JSON.stringify(nextStats));
    } catch { /* noop */ }
    ui.updateStartStats(nextBest, nextStats);
    return score > best && score > 0;
  }

  function getSavedNickname() {
    try {
      return localStorage.getItem(C.STORAGE_NICK_KEY) || '';
    } catch {
      return '';
    }
  }

  function saveNickname(nick) {
    try {
      localStorage.setItem(C.STORAGE_NICK_KEY, nick);
    } catch { /* noop */ }
  }

  function isAuthority() {
    return mode !== 'online' || localRole === 'host';
  }

  function canControlCurrentTurn() {
    if (!state || state.phase === 'GAMEOVER' || state.phase === 'AUGMENT_DRAFT') return false;
    const cur = state.players[state.turnIndex];
    if (!cur || cur.isAI) return false;
    if (mode === 'single') return cur.index === 0;
    if (mode === 'local') return localPassHandoffAck;
    if (mode === 'online') return cur.index === myPlayerIndex;
    return false;
  }

  function getPlayerMods(player) {
    const has = (id) => player.augments.includes(id);
    return {
      cowBackstep: has('cow_backstep'),
      windShoes: has('wind_shoes'),
      shortcutMaster: has('shortcut_master'),
      royalQueen: has('royal_queen'),
    };
  }

  function getBoardGroups(player) {
    const groups = [];
    const byPos = new Map();
    player.pieces.forEach((p) => {
      if (p.pos === C.GOAL_POS) return;
      if (p.pos === C.HOME_POS) {
        groups.push({ pos: C.HOME_POS, count: 1, leadPiece: p, pieces: [p] });
        return;
      }
      if (!byPos.has(p.pos)) byPos.set(p.pos, []);
      byPos.get(p.pos).push(p);
    });
    byPos.forEach((pieces, pos) => {
      groups.push({ pos, count: pieces.length, leadPiece: pieces[0], pieces });
    });
    return groups;
  }

  function getPieceMoveOptions(leadPiece, baseSteps, player) {
    const group = player.pieces.filter((p) => p.pos === leadPiece.pos && leadPiece.pos !== C.HOME_POS);
    const stackCount = leadPiece.pos === C.HOME_POS ? 1 : Math.max(1, group.length);
    const hasGolden = leadPiece.pos === C.HOME_POS
      ? leadPiece.isGolden
      : group.some((p) => p.isGolden);
    const proxy = { ...leadPiece, stackCount, isGolden: hasGolden };
    return B.getMoveOptions(proxy, baseSteps, getPlayerMods(player));
  }

  function isEnemy(p1, p2) {
    if (!p1 || !p2 || p1.index === p2.index) return false;
    if (state.teamMode && p1.team === p2.team) return false;
    return true;
  }

  function hasAnyLegalMove(player) {
    if (!player || player.hand.length === 0) return false;
    const groups = getBoardGroups(player);
    for (const throwObj of player.hand) {
      for (const grp of groups) {
        if (getPieceMoveOptions(grp.leadPiece, throwObj.steps, player).length > 0) {
          return true;
        }
      }
    }
    return false;
  }

  function addLog(text, kind = '') {
    if (!state) return;
    state.logs.push({ text, kind });
    if (state.logs.length > 65) state.logs.shift();
  }

  let pendingFxQueue = [];

  function broadcastState(fxEvent = null) {
    const queued = pendingFxQueue.splice(0);
    if (mode === 'online' && localRole === 'host') {
      const fxPayload = fxEvent || (queued.length > 0 ? queued : null);
      Net.send({ type: 'STATE_SYNC', state, fxEvent: fxPayload });
    }
  }

  function emitFxLocal(fx) {
    if (!fx || !renderer) return;
    if (Array.isArray(fx)) {
      fx.forEach((item) => emitFxLocal(item));
      return;
    }
    if (mode === 'online' && localRole === 'host') {
      pendingFxQueue.push(fx);
    }
    if (fx.type === 'THROW') {
      Audio.playYutThrow();
      renderer.triggerYutAnim(fx.throwType);
      setTimeout(() => Audio.playThrowOutcome(fx.throwType), 340);
    } else if (fx.type === 'MOVE') {
      Audio.playStep(0);
      if (fx.path && fx.path.length > 0) {
        renderer.triggerPieceSlide(fx.pieceIds || [], fx.fromPos, fx.path);
      }
    } else if (fx.type === 'CAPTURE') {
      Audio.playCapture();
      const pt = B.NODES[fx.pos] || B.NODES[0];
      renderer.triggerBurst(pt.x, pt.y, '#f43f5e', 26, true);
      renderer.triggerBanner('⚔️ 잡기 성공!', `${fx.sub || '한 번 더!'}`, '#fb7185', 1450);
    } else if (fx.type === 'STACK') {
      Audio.playStack();
      const pt = B.NODES[fx.pos] || B.NODES[0];
      renderer.triggerBurst(pt.x, pt.y, '#34d399', 16, false);
    } else if (fx.type === 'FINISH') {
      Audio.playFinish();
      renderer.triggerBurst(0.92, 0.92, '#fbbf24', 30, false);
      renderer.triggerBanner('🏁 말 완주!', fx.sub || '', '#fbbf24', 1400);
    } else if (fx.type === 'SPECIAL') {
      Audio.playSpecialFx();
      renderer.triggerBurst(0.5, 0.5, fx.color || '#e879f9', 36, true);
      renderer.triggerBanner(fx.title || '✨ 특수 발동!', fx.sub || '', fx.color || '#f0abfc', 1800);
    }
  }

  // ==================== MATCH INITIALIZATION ====================
  function createInitialState(playerSpecs, opts) {
    const teamMode = !!opts.teamMode && playerSpecs.length === 4;
    const piecesPerPlayer = teamMode ? 3 : 4;
    const players = playerSpecs.map((spec, idx) => {
      const pieces = [];
      for (let i = 1; i <= piecesPerPlayer; i++) {
        pieces.push({
          id: `p${idx}_${i}`,
          num: i,
          pos: C.HOME_POS,
          history: [],
          shield: 0,
          ghostShield: false,
          isGolden: false,
        });
      }
      return {
        index: idx,
        peerId: spec.peerId || null,
        nickname: spec.nickname || `플레이어 ${idx + 1}`,
        isAI: !!spec.isAI,
        team: idx % 2,
        pieces,
        augments: [],
        rerollsLeft: 2,
        cooldowns: {},
        uses: {},
        throwsLeft: 1,
        hand: [],
        bonusThrowsThisTurn: 0,
        rerollThrowUsed: false,
        fogTurns: 0,
        catTurns: 0,
        luckyBuff: false,
        leechStacks: 0,
        pendingJackpotRolls: 0,
        duelTurns: 0,
        duelBy: null,
        duelFinishedInWindow: false,
        captures: 0,
        totalThrows: 0,
      };
    });

    return {
      round: 1,
      turnIndex: 0,
      phase: 'ROLL',
      teamMode,
      chaosMode: !!opts.chaosMode,
      nakEnabled: opts.nakEnabled !== false,
      players,
      drafts: null,
      comebackGiven: players.map(() => false),
      traps: [],
      shots: [],
      demon: null,
      tripleFusionUses: {},
      foldNoticeAt: 0,
      logs: [{ text: '🎊 증강 윷놀이가 시작되었습니다!', kind: 'info' }],
      winner: null,
    };
  }

  function startMatch(playerSpecs, opts) {
    clearTimeout(aiTimer);
    isPaused = false;
    busyAnim = false;
    promptMode = null;
    pendingActiveAugId = null;
    swapOwnPieceId = null;
    selectedHandIdx = 0;
    selectedPieceId = null;
    localPassHandoffAck = true;

    state = createInitialState(playerSpecs, opts);
    ui.showScreen('game');
    renderer.resize();

    // Start Round 1 with Opening Augment Draft!
    triggerAugmentDraft('✨ 시작 증강 선택 (1라운드)', null);
    refreshAll();
  }

  // ==================== AUGMENT DRAFT SYSTEM ====================
  function shouldDraftForRound(r) {
    const list = state.chaosMode ? C.CHAOS_AUGMENT_ROUNDS : C.AUGMENT_ROUNDS;
    return list.includes(r);
  }

  function triggerAugmentDraft(title, targetIndices = null, minTier = null) {
    state.phase = 'AUGMENT_DRAFT';
    const drafts = state.players.map((pl) => {
      const included = !targetIndices || targetIndices.includes(pl.index);
      if (!included) {
        return { picked: true, choices: [], title, minTier };
      }
      return {
        picked: false,
        title,
        minTier,
        choices: A.drawAugmentChoices(pl.augments, state.round, {
          chaosMode: state.chaosMode,
          minTier,
        }),
      };
    });
    state.drafts = drafts;

    // Auto-pick for AI players immediately
    state.players.forEach((pl) => {
      if (pl.isAI && !state.drafts[pl.index].picked) {
        const chosen = AI.pickAugment(state.drafts[pl.index].choices, pl, state);
        if (chosen) applyAugmentPick(pl.index, chosen, true);
      }
    });

    const hasPrismOffer = state.drafts.some((d) =>
      !d.picked && (d.choices || []).some((id) => A.getAugment(id)?.tier === 'prism')
    );
    Audio.playAugmentOpen(hasPrismOffer);

    broadcastState();
    checkDraftComplete();
  }

  function handleAugmentReroll(playerIdx) {
    if (!isAuthority() || !state || state.phase !== 'AUGMENT_DRAFT') return;
    const pl = state.players[playerIdx];
    const d = state.drafts?.[playerIdx];
    if (!pl || !d || d.picked || pl.rerollsLeft <= 0) return;

    pl.rerollsLeft -= 1;
    d.choices = A.drawAugmentChoices(pl.augments, state.round, {
      chaosMode: state.chaosMode,
      excludeIds: d.choices,
      minTier: d.minTier,
    });
    Audio.playReroll();
    broadcastState();
    refreshAll();
  }

  function applyAugmentPick(playerIdx, augId, silent = false) {
    const pl = state.players[playerIdx];
    const d = state.drafts?.[playerIdx];
    if (!pl || !d || d.picked || !d.choices.includes(augId)) return;

    d.picked = true;
    if (!pl.augments.includes(augId)) {
      pl.augments.push(augId);
    }

    const aug = A.getAugment(augId);
    addLog(`✨ ${pl.nickname}: [${aug.name}] 증강 획득!`, 'aug');

    // Immediate on-pick effects
    if (augId === 'reroll_hoarder') {
      pl.rerollsLeft += 2;
    } else if (augId === 'fog_operation') {
      pl.fogTurns = Math.max(pl.fogTurns, 2);
    } else if (augId === 'golden_piece') {
      if (pl.pieces[0]) pl.pieces[0].isGolden = true;
    } else if (augId === 'ghost_piece') {
      pl.pieces.forEach((p) => {
        if (p.pos >= 0 && p.pos < C.GOAL_POS) p.ghostShield = true;
      });
    } else if (augId === 'summon_demon') {
      state.demon = { pos: 22, owner: pl.index };
      addLog(`😈 ${pl.nickname}의 마신이 중앙 방(22)에 강림했습니다!`, 'special');
    } else if (augId === 'dopamine_jackpot') {
      pl.pendingJackpotRolls += 3;
    } else if (augId === 'mirror_clone') {
      const homePiece = pl.pieces.find((p) => p.pos === C.HOME_POS);
      const leadPiece = getLeadingBoardPiece(pl);
      if (homePiece && leadPiece) {
        homePiece.pos = leadPiece.pos;
        homePiece.history = [...leadPiece.history];
        addLog(`🪞 ${pl.nickname}의 분신술! 대기 말이 선두(${leadPiece.pos}칸)에 합체!`, 'special');
      }
    }

    if (!silent && mode !== 'online') {
      Audio.playAugmentPick(aug.tier);
    }
  }

  function checkDraftComplete() {
    if (!state || state.phase !== 'AUGMENT_DRAFT') return;
    const allPicked = state.drafts.every((d) => d.picked);
    if (!allPicked) {
      broadcastState();
      refreshAll();
      return;
    }

    state.drafts = null;
    state.phase = 'ROLL';
    startTurnForCurrentPlayer();
  }

  // ==================== TURN & ROLL LOGIC ====================
  function getLeadingBoardPiece(player) {
    let best = null;
    let bestDist = Infinity;
    player.pieces.forEach((p) => {
      if (p.pos >= 0 && p.pos < C.GOAL_POS) {
        const d = B.approxDistanceToGoal(p.pos, p.history);
        if (d < bestDist) {
          bestDist = d;
          best = p;
        }
      }
    });
    return best;
  }

  function countFinished(player) {
    return player.pieces.filter((p) => p.pos === C.GOAL_POS).length;
  }

  function startTurnForCurrentPlayer() {
    if (!state || state.phase === 'GAMEOVER') return;
    const pl = state.players[state.turnIndex];
    if (!pl) return;

    // Tick cooldowns
    Object.keys(pl.cooldowns).forEach((k) => {
      if (pl.cooldowns[k] > 0) pl.cooldowns[k] -= 1;
    });

    // Sharpshooter resolution at owner's turn start
    const myShots = state.shots.filter((s) => s.owner === pl.index);
    if (myShots.length > 0) {
      state.shots = state.shots.filter((s) => s.owner !== pl.index);
      let hits = 0;
      myShots.forEach((sh) => {
        state.players.forEach((enemy) => {
          if (!isEnemy(pl, enemy)) return;
          enemy.pieces.forEach((ep) => {
            if (ep.pos === sh.pos) {
              ep.pos = C.HOME_POS;
              ep.history = [];
              ep.shield = 0;
              ep.ghostShield = false;
              hits += 1;
            }
          });
        });
      });
      if (hits > 0) {
        addLog(`🎯 ${pl.nickname}의 명사수 저격! 적 말 ${hits}개 처치!`, 'capture');
        emitFxLocal({ type: 'SPECIAL', title: '🎯 명사수 명중!', sub: `적 말 ${hits}개 귀환`, color: '#f43f5e' });
      }
    }

    // Cat curse tick
    if (pl.catTurns > 0) {
      pl.catTurns -= 1;
      if (Math.random() < 0.35) {
        const onBoard = pl.pieces.filter((p) => p.pos >= 1 && p.pos < C.GOAL_POS);
        if (onBoard.length > 0) {
          const vic = onBoard[Math.floor(Math.random() * onBoard.length)];
          const prevPos = vic.history.length > 0 ? vic.history.pop() : Math.max(0, vic.pos - 1);
          vic.pos = prevPos;
          addLog(`🐱 냥펀치! ${pl.nickname}의 말이 ${prevPos}칸으로 밀려났습니다!`, 'warn');
        }
      }
    }

    // Fog tick
    if (pl.fogTurns > 0) {
      pl.fogTurns -= 1;
    } else if (pl.augments.includes('fog_operation') && state.round > 1 && state.round % 4 === 0) {
      pl.fogTurns = 1;
      addLog(`🌫️ ${pl.nickname}의 안개 작전 재가동!`, 'aug');
    }

    // Base throws calculation
    let baseThrows = pl.augments.includes('dual_wield') ? 2 : 1;
    if (pl.augments.includes('dopamine_jackpot') && state.round % 2 === 0) {
      baseThrows += 1;
    }
    if (pl.pendingJackpotRolls > 0) {
      baseThrows += pl.pendingJackpotRolls;
      pl.pendingJackpotRolls = 0;
      addLog(`🌈 도파민 잭팟! ${pl.nickname} 보너스 투척 가동!`, 'special');
    }
    if (pl.luckyBuff) {
      baseThrows += 1;
    }
    if (pl.leechStacks > 0) {
      baseThrows += pl.leechStacks;
      addLog(`🩸 거머리 발동! ${pl.nickname} 추가 투척 +${pl.leechStacks}!`, 'aug');
      pl.leechStacks = 0;
    }

    pl.throwsLeft = baseThrows;
    pl.hand = [];
    pl.bonusThrowsThisTurn = 0;
    pl.rerollThrowUsed = false;
    state.phase = 'ROLL';

    // Reset local prompt/selections
    selectedHandIdx = 0;
    selectedPieceId = null;
    promptMode = null;
    if (mode === 'local' && !pl.isAI) {
      localPassHandoffAck = true;
    }

    // Check Showdown Duel countdown
    if (pl.duelTurns > 0) {
      pl.duelTurns -= 1;
      if (pl.duelTurns === 0 && !pl.duelFinishedInWindow) {
        const caster = state.players[pl.duelBy];
        pl.pieces.forEach((ep) => {
          if (ep.pos < C.GOAL_POS) {
            ep.pos = C.HOME_POS;
            ep.history = [];
          }
        });
        if (caster) {
          const targetPiece = caster.pieces.find((p) => p.pos < C.GOAL_POS);
          if (targetPiece) {
            targetPiece.pos = C.GOAL_POS;
            targetPiece.history = [];
          }
        }
        pl.duelBy = null;
        addLog(`🔥 승부다! 기한 만료 → ${pl.nickname} 말 초기화 & ${caster?.nickname || '상대'} 1말 즉시 완주!`, 'special');
        emitFxLocal({ type: 'SPECIAL', title: '🔥 승부다! 처형!', sub: `${pl.nickname} 미완주!`, color: '#f97316' });
        if (checkVictory()) return;
      } else if (pl.duelTurns === 0) {
        pl.duelBy = null;
        pl.duelFinishedInWindow = false;
      }
    }

    broadcastState();
    refreshAll();
    scheduleAI();
  }

  function rollYutTypeFor(player) {
    const w = { ...C.BASE_THROW_WEIGHTS };
    if (!state.nakEnabled || player.augments.includes('turtle_patience')) {
      w.NAK = 0;
    }
    if (player.augments.includes('turtle_patience')) {
      w.DO += 75;
      w.GAE += 55;
    }
    if (player.augments.includes('magnet_yut')) {
      w.YUT += 65;
      w.MO += 55;
      w.NAK = Math.floor(w.NAK * 0.5);
    }
    if (player.luckyBuff) {
      w.YUT *= 2;
      w.MO *= 2;
    }
    if (player.augments.includes('all_or_nothing')) {
      w.GAE = 0;
      w.GEOL = 0;
      w.DO = 320;
      w.YUT = 240;
      w.MO = 340;
      w.BACKDO = 100;
    }

    const keys = Object.keys(w);
    const total = keys.reduce((acc, k) => acc + w[k], 0);
    let r = Math.random() * total;
    let picked = 'GAE';
    for (const k of keys) {
      r -= w[k];
      if (r <= 0) {
        picked = k;
        break;
      }
    }

    // 천재일우 (yut_mo_festival): 50% upgrade Do->Yut, Gae->Mo
    if (player.augments.includes('yut_mo_festival')) {
      if (picked === 'DO' && Math.random() < 0.5) picked = 'YUT';
      else if (picked === 'GAE' && Math.random() < 0.5) picked = 'MO';
    }

    return picked;
  }

  function performThrow(playerIdx, isReroll = false) {
    if (!isAuthority() || !state || state.phase === 'GAMEOVER') return;
    const pl = state.players[playerIdx];
    if (!pl || state.turnIndex !== playerIdx) return;
    if (!isReroll && pl.throwsLeft <= 0) return;

    if (!isReroll) pl.throwsLeft -= 1;
    pl.totalThrows += 1;

    const resultType = rollYutTypeFor(pl);
    const info = C.THROW_TYPES[resultType];

    // Consume luckyBuff after first throw of turn
    if (pl.luckyBuff) pl.luckyBuff = false;

    if (resultType === 'NAK') {
      addLog(`💨 ${pl.nickname}: 낙! (이번 투척 무효)`, 'warn');
    } else {
      pl.hand.push({ type: resultType, steps: info.steps });
      addLog(`${info.emoji} ${pl.nickname}: ${info.label}!${info.extraRoll ? ' (한 번 더!)' : ''}`, info.extraRoll ? 'yutmo' : '');
    }

    // Extra roll on Yut / Mo
    if (info.extraRoll) {
      if (pl.bonusThrowsThisTurn < C.MAX_CONSECUTIVE_BONUS_ROLLS) {
        pl.throwsLeft += 1;
        pl.bonusThrowsThisTurn += 1;
      }
      // yut_mo_festival bonus DO
      if (pl.augments.includes('yut_mo_festival')) {
        pl.hand.push({ type: 'DO', steps: 1 });
        addLog(`🎇 천재일우! 공짜 [도 +1] 패 추가!`, 'aug');
      }
      // Leech trigger on enemies
      state.players.forEach((other) => {
        if (isEnemy(pl, other) && other.augments.includes('leech')) {
          other.leechStacks = Math.min(2, other.leechStacks + 1);
        }
      });
    }

    if (pl.throwsLeft > 0) {
      state.phase = 'ROLL';
    } else if (pl.hand.length > 0) {
      state.phase = 'MOVE';
      if (!hasAnyLegalMove(pl)) {
        addLog(`😅 ${pl.nickname}: 이동 가능한 말이 없어 차례를 마칩니다.`, 'warn');
        pl.hand = [];
        const fx = { type: 'THROW', throwType: resultType };
        emitFxLocal(fx);
        broadcastState(fx);
        setTimeout(() => endTurn(), 800);
        refreshAll();
        return;
      }
    } else {
      // NAK on sole throw -> turn ends after short delay
      const fx = { type: 'THROW', throwType: resultType };
      emitFxLocal(fx);
      broadcastState(fx);
      refreshAll();
      setTimeout(() => endTurn(), 950);
      return;
    }

    selectedHandIdx = Math.max(0, Math.min(selectedHandIdx, pl.hand.length - 1));
    autoSelectMovablePiece(pl);

    const fx = { type: 'THROW', throwType: resultType };
    emitFxLocal(fx);
    broadcastState(fx);
    refreshAll();
    scheduleAI();
  }

  function autoSelectMovablePiece(pl) {
    if (!pl || pl.hand.length === 0) {
      selectedPieceId = null;
      return;
    }
    const tObj = pl.hand[selectedHandIdx] || pl.hand[0];
    const groups = getBoardGroups(pl);
    const distinctMovable = [];
    let hasHomeChoice = false;

    for (const grp of groups) {
      if (getPieceMoveOptions(grp.leadPiece, tObj.steps, pl).length > 0) {
        if (grp.pos === C.HOME_POS) {
          if (hasHomeChoice) continue;
          hasHomeChoice = true;
        }
        distinctMovable.push(grp);
      }
    }

    // Only auto-select when there is a single unambiguous choice;
    // otherwise let the player click any board piece (or launch a waiting piece) freely!
    if (distinctMovable.length === 1) {
      selectedPieceId = distinctMovable[0].leadPiece.id;
    } else {
      selectedPieceId = null;
    }
  }

  function performRerollThrow(playerIdx) {
    if (!isAuthority() || !state) return;
    const pl = state.players[playerIdx];
    if (!pl || state.turnIndex !== playerIdx || pl.rerollThrowUsed || pl.hand.length === 0) return;
    if (!pl.augments.includes('reroll_hoarder')) return;

    pl.rerollThrowUsed = true;
    pl.hand.pop();
    addLog(`🎲 ${pl.nickname}: 재던지기 발동!`, 'aug');
    performThrow(playerIdx, true);
  }

  // ==================== MOVE & INTERACTION RESOLUTION ====================
  function executeMove(playerIdx, handIdx, pieceId, optionIdx = 0) {
    if (!isAuthority() || !state || state.phase === 'GAMEOVER') return;
    const pl = state.players[playerIdx];
    if (!pl || state.turnIndex !== playerIdx) return;
    const throwObj = pl.hand[handIdx];
    if (!throwObj) return;

    const lead = pl.pieces.find((p) => p.id === pieceId);
    if (!lead) return;

    const options = getPieceMoveOptions(lead, throwObj.steps, pl);
    const chosen = options[optionIdx] || options[0];
    if (!chosen) return;

    // Remove throw from hand
    pl.hand.splice(handIdx, 1);

    const movingPieces = lead.pos === C.HOME_POS
      ? [lead]
      : pl.pieces.filter((p) => p.pos === lead.pos);

    const fromPos = lead.pos;
    const dest = chosen.dest;
    const movingIds = movingPieces.map((p) => p.id);

    // Move pieces
    movingPieces.forEach((p) => {
      p.pos = dest;
      p.history = [...chosen.newHistory];
      if (fromPos === C.HOME_POS && pl.augments.includes('royal_queen')) {
        p.shield = Math.max(p.shield, 1);
      }
      if (fromPos === C.HOME_POS && pl.augments.includes('ghost_piece')) {
        p.ghostShield = true;
      }
    });

    emitFxLocal({ type: 'MOVE', pieceIds: movingIds, fromPos, path: chosen.path });

    if (chosen.isFinish) {
      handlePieceFinished(pl, movingPieces);
    } else {
      handleBoardLanding(pl, movingPieces, dest, throwObj.type);
    }

    if (checkVictory()) return;

    selectedHandIdx = 0;
    selectedPieceId = null;

    if (pl.throwsLeft > 0) {
      state.phase = 'ROLL';
      if (pl.hand.length > 0) autoSelectMovablePiece(pl);
      broadcastState();
      refreshAll();
      scheduleAI();
    } else if (pl.hand.length > 0) {
      state.phase = 'MOVE';
      if (!hasAnyLegalMove(pl)) {
        addLog(`😅 ${pl.nickname}: 남은 패로 움직일 말이 없어 턴을 마칩니다.`, 'warn');
        pl.hand = [];
        broadcastState();
        refreshAll();
        setTimeout(() => endTurn(), 650);
        return;
      }
      autoSelectMovablePiece(pl);
      broadcastState();
      refreshAll();
      scheduleAI();
    } else {
      broadcastState();
      refreshAll();
      setTimeout(() => endTurn(), 450);
    }
  }

  function handlePieceFinished(pl, movingPieces) {
    let finishedNow = movingPieces.length;
    addLog(`🏁 ${pl.nickname} 말 ${finishedNow}개 완주!`, 'finish');

    // Golden piece double finish
    if (pl.augments.includes('golden_piece') && movingPieces.some((p) => p.isGolden)) {
      const extra = pl.pieces.find((p) => p.pos !== C.GOAL_POS);
      if (extra) {
        extra.pos = C.GOAL_POS;
        extra.history = [];
        finishedNow += 1;
        addLog(`👑 황금 대장 말 효과! 동료 말 1개도 동반 완주!`, 'special');
      }
    }

    // Mirror clone finish boost
    if (pl.augments.includes('mirror_clone')) {
      const rem = getLeadingBoardPiece(pl);
      if (rem) {
        const opts = getPieceMoveOptions(rem, 3, pl);
        if (opts[0]) {
          const grp = pl.pieces.filter((p) => p.pos === rem.pos);
          grp.forEach((p) => {
            p.pos = opts[0].dest;
            p.history = [...opts[0].newHistory];
          });
          addLog(`🪞 분신술 보너스! 남은 선두 말이 +3칸 도약!`, 'aug');
        }
      }
    }

    if (pl.duelTurns > 0) {
      pl.duelFinishedInWindow = true;
      pl.duelTurns = 0;
      pl.duelBy = null;
      pl.throwsLeft += 1;
      addLog(`🔥 ${pl.nickname} 결투 승리! 보너스 던지기 +1!`, 'special');
    }

    emitFxLocal({ type: 'FINISH', sub: `${pl.nickname} ${finishedNow}말 완주!` });
  }

  function handleBoardLanding(pl, movingPieces, dest, throwType) {
    // 1. Check Shortcut Master shield on diag
    if (pl.augments.includes('shortcut_master') && B.isDiagNode(dest)) {
      movingPieces.forEach((p) => { p.shield = Math.max(p.shield, 1); });
    }

    // 2. Check Enemy Bomb Trap
    const trapIdx = state.traps.findIndex((t) => t.pos === dest && t.owner !== pl.index && (!state.teamMode || state.players[t.owner]?.team !== pl.team));
    if (trapIdx >= 0) {
      state.traps.splice(trapIdx, 1);
      sendPiecesHomeOrProtect(pl, movingPieces, false, '💣 폭탄 함정 발동!');
      return;
    }

    // 3. Check Own Stack (업기)
    const allAtDest = pl.pieces.filter((p) => p.pos === dest);
    if (allAtDest.length > movingPieces.length) {
      addLog(`🤝 ${pl.nickname}: ${allAtDest.length}단 업기!`, 'stack');
      emitFxLocal({ type: 'STACK', pos: dest });

      if (pl.augments.includes('sturdy_stack')) {
        pl.throwsLeft += 1;
        addLog(`🏯 튼튼한 가마! 업기 보너스 던지기 +1!`, 'aug');
      }

      // Triple Fusion (3단 합체 필살기!)
      if (pl.augments.includes('triple_fusion') && allAtDest.length >= 3) {
        const used = state.tripleFusionUses[pl.index] || 0;
        if (used < 2) {
          state.tripleFusionUses[pl.index] = used + 1;
          let wiped = 0;
          state.players.forEach((enemy) => {
            if (!isEnemy(pl, enemy)) return;
            enemy.pieces.forEach((ep) => {
              if (ep.pos >= 0 && ep.pos < C.GOAL_POS) {
                ep.pos = C.HOME_POS;
                ep.history = [];
                ep.shield = 0;
                ep.ghostShield = false;
                wiped += 1;
              }
            });
          });
          addLog(`⚡ 3단 합체 필살기!!! 적 말 ${wiped}개 전원 귀환!`, 'special');
          emitFxLocal({ type: 'SPECIAL', title: '⚡ 3단 합체 필살기!!!', sub: `적 말 ${wiped}개 전멸!`, color: '#fbbf24' });
        }
      }
    }

    // 4. Check Enemy Capture (잡기)
    const hasPelican = pl.augments.includes('pelican');
    let capturedCount = 0;

    state.players.forEach((enemy) => {
      if (!isEnemy(pl, enemy)) return;
      const enemiesAtDest = enemy.pieces.filter((ep) => ep.pos === dest);
      if (enemiesAtDest.length === 0) return;

      const result = sendPiecesHomeOrProtect(enemy, enemiesAtDest, hasPelican, `${pl.nickname}에게 잡힘`);
      capturedCount += result.captured;

      // If enemy survived via shield/ghost/sturdy, bounce them back 1 tile so they don't overlap
      if (result.survivedPieces.length > 0) {
        result.survivedPieces.forEach((sp) => {
          const back = sp.history.length > 0 ? sp.history.pop() : Math.max(0, sp.pos - 1);
          sp.pos = back;
        });
      }
    });

    if (capturedCount > 0) {
      pl.captures += capturedCount;
      if (pl.bonusThrowsThisTurn < C.MAX_CONSECUTIVE_BONUS_ROLLS) {
        pl.throwsLeft += 1;
        pl.bonusThrowsThisTurn += 1;
      }
      addLog(`⚔️ ${pl.nickname} 잡기 성공! (${capturedCount}말) → 한 번 더!`, 'capture');
      emitFxLocal({ type: 'CAPTURE', pos: dest, sub: `${capturedCount}말 처치 · 한 번 더!` });

      if (pl.augments.includes('cow_backstep') && throwType === 'BACKDO') {
        pl.throwsLeft += 1;
        addLog(`🐂 소 뒷걸음질 잡기 보너스 +1!`, 'aug');
      }
      if (pl.augments.includes('ghost_piece')) {
        pl.pieces.forEach((p) => {
          if (p.pos >= 0 && p.pos < C.GOAL_POS) p.ghostShield = true;
        });
      }

      // Pelican / Gale Dash bonus leap!
      let leapSteps = 0;
      if (hasPelican) leapSteps += capturedCount * 2;
      if (pl.augments.includes('gale_dash')) leapSteps += 2;

      if (leapSteps > 0) {
        const currentGroup = pl.pieces.filter((p) => p.pos === dest);
        if (currentGroup.length > 0) {
          const leapOpts = getPieceMoveOptions(currentGroup[0], leapSteps, pl);
          if (leapOpts[0]) {
            const leapDest = leapOpts[0].dest;
            currentGroup.forEach((p) => {
              p.pos = leapDest;
              p.history = [...leapOpts[0].newHistory];
            });
            addLog(`🌪️ 추가 돌진 +${leapSteps}칸!`, 'aug');
            if (leapOpts[0].isFinish) {
              handlePieceFinished(pl, currentGroup);
            } else {
              // Chain capture check on leap landing
              let chainCap = 0;
              state.players.forEach((enemy) => {
                if (!isEnemy(pl, enemy)) return;
                const foes = enemy.pieces.filter((ep) => ep.pos === leapDest);
                if (foes.length > 0) {
                  const res = sendPiecesHomeOrProtect(enemy, foes, hasPelican, `${pl.nickname} 연쇄 돌진`);
                  chainCap += res.captured;
                  res.survivedPieces.forEach((sp) => {
                    sp.pos = sp.history.length > 0 ? sp.history.pop() : Math.max(0, sp.pos - 1);
                  });
                }
              });
              if (chainCap > 0) {
                pl.captures += chainCap;
                if (pl.bonusThrowsThisTurn < C.MAX_CONSECUTIVE_BONUS_ROLLS) {
                  pl.throwsLeft += 1;
                  pl.bonusThrowsThisTurn += 1;
                }
                addLog(`⚡ 연쇄 잡기! (${chainCap}말) → 한 번 더!`, 'capture');
                emitFxLocal({ type: 'CAPTURE', pos: leapDest, sub: `연쇄 잡기 ${chainCap}말!` });
              }
            }
          }
        }
      }
    }

    // 5. Place Bomb Trap (mine_layer)
    if (pl.augments.includes('mine_layer') && dest !== 0 && dest !== 5 && dest !== 10 && dest !== 15 && dest !== 22) {
      const ownTraps = state.traps.filter((t) => t.owner === pl.index);
      if (ownTraps.length >= 2) {
        const idx = state.traps.findIndex((t) => t.owner === pl.index);
        if (idx >= 0) state.traps.splice(idx, 1);
      }
      state.traps.push({ pos: dest, owner: pl.index });
    }
  }

  function sendPiecesHomeOrProtect(victimPlayer, pieces, ignoreProtections, reason) {
    let captured = 0;
    const survivedPieces = [];

    if (!ignoreProtections) {
      // Check shield or ghostShield
      const shielded = pieces.filter((p) => p.shield > 0 || p.ghostShield);
      if (shielded.length > 0) {
        pieces.forEach((p) => {
          if (p.shield > 0) p.shield -= 1;
          else if (p.ghostShield) p.ghostShield = false;
          survivedPieces.push(p);
        });
        addLog(`🛡️ ${victimPlayer.nickname}: 보호막/유령 회피로 생존!`, 'aug');
        return { captured: 0, survivedPieces };
      }

      // Check sturdy_stack (튼튼한 가마): 1 goes home, rest survive & retreat
      if (victimPlayer.augments.includes('sturdy_stack') && pieces.length > 1) {
        const first = pieces[0];
        first.pos = C.HOME_POS;
        first.history = [];
        captured = 1;
        for (let i = 1; i < pieces.length; i++) {
          survivedPieces.push(pieces[i]);
        }
        if (victimPlayer.augments.includes('lucky_charm')) victimPlayer.luckyBuff = true;
        addLog(`🏯 ${victimPlayer.nickname} 튼튼한 가마! 1말만 귀환하고 ${survivedPieces.length}말 생존!`, 'aug');
        return { captured, survivedPieces };
      }
    }

    pieces.forEach((p) => {
      p.pos = C.HOME_POS;
      p.history = [];
      p.shield = 0;
      p.ghostShield = false;
      captured += 1;
    });

    if (captured > 0 && victimPlayer.augments.includes('lucky_charm')) {
      victimPlayer.luckyBuff = true;
      addLog(`🧿 ${victimPlayer.nickname} 역전의 부적 발동! 다음 턴 윷/모 확률 2배!`, 'aug');
    }
    return { captured, survivedPieces };
  }

  function endTurn() {
    if (!isAuthority() || !state || state.phase === 'GAMEOVER') return;

    const nextIdx = (state.turnIndex + 1) % state.players.length;
    if (nextIdx === 0) {
      // End of round!
      resolveRoundEnd();
      if (checkVictory()) return;
      state.round += 1;
      state.turnIndex = 0;

      // Check Comeback Augment (R5+, 0 finished while leader >= 2 finished)
      const maxFin = Math.max(...state.players.map((p) => countFinished(p)));
      const comebackTargets = [];
      if (state.round >= 5 && maxFin >= 2) {
        state.players.forEach((pl) => {
          if (!state.comebackGiven[pl.index] && countFinished(pl) === 0) {
            state.comebackGiven[pl.index] = true;
            comebackTargets.push(pl.index);
          }
        });
      }

      if (shouldDraftForRound(state.round)) {
        triggerAugmentDraft(`✨ ${state.round}라운드 증강 선택`, null);
        return;
      }
      if (comebackTargets.length > 0) {
        triggerAugmentDraft('🔥 역전 기회! 보너스 증강', comebackTargets, 'gold');
        return;
      }
    } else {
      state.turnIndex = nextIdx;
    }

    startTurnForCurrentPlayer();
  }

  function resolveRoundEnd() {
    // Summoned Demon roaming
    if (state.demon) {
      const owner = state.players[state.demon.owner];
      const steps = 1 + Math.floor(Math.random() * 3);
      const dummyPiece = { pos: state.demon.pos, history: [] };
      const opts = B.getMoveOptions(dummyPiece, steps, {});
      const dest = opts[0] && opts[0].dest < C.GOAL_POS ? opts[0].dest : 22;
      state.demon.pos = dest;
      let hits = 0;
      state.players.forEach((pl) => {
        if (!isEnemy(owner, pl)) return;
        pl.pieces.forEach((ep) => {
          if (ep.pos === dest) {
            ep.pos = C.HOME_POS;
            ep.history = [];
            hits += 1;
          }
        });
      });
      if (hits > 0) {
        addLog(`😈 마신이 ${dest}칸을 습격해 적 말 ${hits}개를 집으로 보냈습니다!`, 'special');
        emitFxLocal({ type: 'SPECIAL', title: '😈 마신의 습격!', sub: `적 말 ${hits}개 처치`, color: '#e879f9' });
      }
    }
  }

  // ==================== ACTIVE AUGMENT EXECUTION ====================
  function executeActiveAugment(playerIdx, augId, payload = {}) {
    if (!isAuthority() || !state || state.phase === 'GAMEOVER') return;
    const pl = state.players[playerIdx];
    const aug = A.getAugment(augId);
    if (!pl || !aug || state.turnIndex !== playerIdx) return;
    if (!pl.augments.includes(augId)) return;
    if ((pl.cooldowns[augId] || 0) > 0) return;
    if (aug.maxUses && (pl.uses[augId] || 0) >= aug.maxUses) return;

    pl.cooldowns[augId] = aug.cooldown || 0;
    pl.uses[augId] = (pl.uses[augId] || 0) + 1;

    if (augId === 'free_ride') {
      const homeP = pl.pieces.find((p) => p.pos === C.HOME_POS);
      const lead = getLeadingBoardPiece(pl);
      if (homeP && lead) {
        homeP.pos = lead.pos;
        homeP.history = [...lead.history];
        addLog(`🎟️ ${pl.nickname} 무임승차! 대기 말이 선두(${lead.pos}칸)에 합류!`, 'aug');
        emitFxLocal({ type: 'STACK', pos: lead.pos });
      } else {
        // Refund use if invalid
        pl.cooldowns[augId] = 0;
        pl.uses[augId] -= 1;
        return;
      }
    } else if (augId === 'sharpshooter') {
      const tPos = payload.targetTile;
      if (typeof tPos !== 'number' || tPos < 0 || tPos >= 29) return;
      state.shots.push({ pos: tPos, owner: pl.index });
      addLog(`🎯 ${pl.nickname}: ${tPos}번 칸을 조준했습니다!`, 'aug');
    } else if (augId === 'cat_curse') {
      const target = state.players[payload.targetPlayer];
      if (!target || !isEnemy(pl, target)) return;
      target.catTurns = 2;
      addLog(`🐱 ${pl.nickname} → ${target.nickname}에게 고양이 저주 발동! (2턴)`, 'warn');
      emitFxLocal({ type: 'SPECIAL', title: '🐱 고양이의 변덕!', sub: `${target.nickname} 고양이 변신!`, color: '#fbbf24' });
    } else if (augId === 'swap_trick') {
      const ownP = pl.pieces.find((p) => p.id === payload.ownPieceId && p.pos >= 0 && p.pos < C.GOAL_POS);
      const enemy = state.players[payload.targetPlayer];
      const enemyP = enemy?.pieces.find((p) => p.id === payload.enemyPieceId && p.pos >= 0 && p.pos < C.GOAL_POS);
      if (!ownP || !enemyP) return;
      const ownGroup = pl.pieces.filter((p) => p.pos === ownP.pos);
      const enemyGroup = enemy.pieces.filter((p) => p.pos === enemyP.pos);
      const pA = ownP.pos;
      const hA = [...ownP.history];
      const pB = enemyP.pos;
      const hB = [...enemyP.history];
      ownGroup.forEach((p) => { p.pos = pB; p.history = [...hB]; });
      enemyGroup.forEach((p) => { p.pos = pA; p.history = [...hA]; });
      addLog(`🔄 ${pl.nickname} 강제 교환! (${pA}칸 ↔ ${pB}칸)`, 'special');
      emitFxLocal({ type: 'SPECIAL', title: '🔄 위치 강제 교환!', sub: `${pl.nickname} ↔ ${enemy.nickname}`, color: '#22d3ee' });
    } else if (augId === 'board_fold') {
      let shifted = 0;
      state.players.forEach((other) => {
        if (!isEnemy(pl, other)) return;
        other.pieces.forEach((ep) => {
          if (ep.pos >= 0 && ep.pos < C.GOAL_POS) {
            const folded = B.foldNode(ep.pos, 'H');
            ep.pos = folded;
            ep.history = [];
            shifted += 1;
          }
        });
      });
      state.foldNoticeAt = performance.now();
      addLog(`📜 ${pl.nickname}: 게임 접어라! 판을 좌우로 접어 적 말 ${shifted}개 재배치!`, 'special');
      emitFxLocal({ type: 'SPECIAL', title: '📜 판 뒤집기: 대지진!', sub: `상대 말 좌우 반전!`, color: '#e879f9' });
    } else if (augId === 'showdown_duel') {
      const target = state.players[payload.targetPlayer];
      if (!target || !isEnemy(pl, target)) return;
      target.duelTurns = 3;
      target.duelBy = pl.index;
      target.duelFinishedInWindow = false;
      addLog(`🔥 ${pl.nickname} → ${target.nickname}에게 [승부다!] 선포! (3턴 내 완주 필수)`, 'special');
      emitFxLocal({ type: 'SPECIAL', title: '🔥 승부다!', sub: `${target.nickname} 3턴 내 완주 도전!`, color: '#f97316' });
    } else if (augId === 'time_rewind') {
      const chosenType = payload.chosenThrow || 'YUT';
      const info = C.THROW_TYPES[chosenType] || C.THROW_TYPES.YUT;
      if (pl.hand.length > 0 && pl.throwsLeft === 0) {
        pl.hand[pl.hand.length - 1] = { type: chosenType, steps: info.steps };
      } else {
        if (pl.throwsLeft > 0) pl.throwsLeft -= 1;
        pl.hand.push({ type: chosenType, steps: info.steps });
        if (info.extraRoll && pl.bonusThrowsThisTurn < C.MAX_CONSECUTIVE_BONUS_ROLLS) {
          pl.throwsLeft += 1;
          pl.bonusThrowsThisTurn += 1;
        }
      }
      state.phase = pl.throwsLeft > 0 ? 'ROLL' : 'MOVE';
      autoSelectMovablePiece(pl);
      addLog(`⏳ ${pl.nickname} 신의 손! [${info.label}] 직접 선택!`, 'special');
      emitFxLocal({ type: 'SPECIAL', title: '⏳ 신의 손 발동!', sub: `[${info.label}] 소환`, color: '#38bdf8' });
    }

    promptMode = null;
    pendingActiveAugId = null;
    swapOwnPieceId = null;
    broadcastState();
    refreshAll();
  }

  // ==================== VICTORY & SCORING ====================
  function checkVictory() {
    if (!state || state.phase === 'GAMEOVER') return true;
    let winningIdx = -1;
    let winningTeam = -1;

    if (state.teamMode) {
      const team0Fin = state.players.filter((p) => p.team === 0).reduce((s, p) => s + countFinished(p), 0);
      const team1Fin = state.players.filter((p) => p.team === 1).reduce((s, p) => s + countFinished(p), 0);
      const team0Total = state.players.filter((p) => p.team === 0).reduce((s, p) => s + p.pieces.length, 0);
      const team1Total = state.players.filter((p) => p.team === 1).reduce((s, p) => s + p.pieces.length, 0);
      if (team0Fin >= team0Total) winningTeam = 0;
      else if (team1Fin >= team1Total) winningTeam = 1;
    } else {
      const winner = state.players.find((p) => countFinished(p) >= p.pieces.length);
      if (winner) winningIdx = winner.index;
    }

    if (winningIdx < 0 && winningTeam < 0) return false;

    state.phase = 'GAMEOVER';
    const rankings = state.players.map((pl) => {
      const fin = countFinished(pl);
      const isWinner = state.teamMode ? pl.team === winningTeam : pl.index === winningIdx;
      const speedBonus = isWinner ? Math.max(0, 26 - state.round) * 45 : 0;
      const score =
        (isWinner ? 1000 : 0) +
        fin * 250 +
        pl.captures * 120 +
        pl.augments.length * 80 +
        speedBonus;
      return {
        index: pl.index,
        nickname: pl.nickname,
        team: pl.team,
        isAI: pl.isAI,
        isWinner,
        finished: fin,
        totalPieces: pl.pieces.length,
        captures: pl.captures,
        augments: [...pl.augments],
        score,
      };
    }).sort((a, b) => {
      if (a.isWinner !== b.isWinner) return a.isWinner ? -1 : 1;
      if (a.finished !== b.finished) return b.finished - a.finished;
      return b.score - a.score;
    });

    const winnerTitle = state.teamMode
      ? `🏆 ${winningTeam === 0 ? '청팀' : '홍팀'} 승리!`
      : `🏆 ${state.players[winningIdx].nickname} 우승!`;
    const subtitle = `${state.round}라운드 만에 승부가 결정되었습니다!`;

    state.winner = { winnerTitle, subtitle, winningIdx, winningTeam, rankings };
    broadcastState();
    showGameOverScreen();
    return true;
  }

  function showGameOverScreen() {
    clearTimeout(aiTimer);
    if (!state || !state.winner) return;
    Audio.playWin();

    let isNewBest = false;
    if (mode === 'single') {
      const me = state.winner.rankings.find((r) => r.index === 0);
      if (me) isNewBest = saveMatchStats(me.score, me.isWinner);
    } else if (mode === 'online') {
      const me = state.winner.rankings.find((r) => r.index === myPlayerIndex);
      if (me) isNewBest = saveMatchStats(me.score, me.isWinner);
    } else {
      const topHuman = state.winner.rankings[0];
      if (topHuman) isNewBest = saveMatchStats(topHuman.score, true);
    }

    ui.renderGameOver(state.winner, isNewBest, mode !== 'online' || localRole === 'host');
    ui.showScreen('gameover');
  }

  // ==================== AI SCHEDULER ====================
  function scheduleAI() {
    clearTimeout(aiTimer);
    if (!isAuthority() || !state || isPaused || state.phase === 'GAMEOVER' || state.phase === 'AUGMENT_DRAFT') return;
    const cur = state.players[state.turnIndex];
    if (!cur || !cur.isAI) return;

    aiTimer = setTimeout(() => {
      if (!state || isPaused || state.phase === 'GAMEOVER') return;
      const pl = state.players[state.turnIndex];
      if (!pl || !pl.isAI) return;

      // Check active skill usage
      const skillPlan = AI.pickActiveSkill(pl, state, { getLeadingBoardPiece, countFinished });
      if (skillPlan && Math.random() < 0.7) {
        executeActiveAugment(pl.index, skillPlan.augId, skillPlan);
        scheduleAI();
        return;
      }

      if (pl.throwsLeft > 0) {
        performThrow(pl.index);
        return;
      }

      if (pl.hand.length > 0) {
        const best = AI.pickBestMove(pl, state, getBoardGroups, getPieceMoveOptions);
        if (best) {
          executeMove(pl.index, best.handIdx, best.pieceId, best.optionIdx);
        } else {
          pl.hand = [];
          endTurn();
        }
      } else {
        endTurn();
      }
    }, 680);
  }

  // ==================== USER ACTIONS (ROUTED VIA AUTHORITY) ====================
  function dispatchIntent(actionType, payload = {}) {
    if (mode === 'online' && localRole === 'guest') {
      Net.send({ type: 'INTENT', actionType, payload });
      return;
    }
    handleIntent(myPlayerIndex, actionType, payload);
  }

  function handleIntent(playerIdx, actionType, payload = {}) {
    if (!state) return;
    if (actionType === 'PICK_AUGMENT') {
      applyAugmentPick(playerIdx, payload.augId);
      checkDraftComplete();
      return;
    }
    if (actionType === 'REROLL_AUGMENT') {
      handleAugmentReroll(playerIdx);
      return;
    }
    if (state.turnIndex !== playerIdx) return;
    if (actionType === 'THROW') performThrow(playerIdx);
    else if (actionType === 'REROLL_THROW') performRerollThrow(playerIdx);
    else if (actionType === 'MOVE') executeMove(playerIdx, payload.handIdx, payload.pieceId, payload.optionIdx);
    else if (actionType === 'ACTIVE_AUG') executeActiveAugment(playerIdx, payload.augId, payload);
  }

  function beginActiveSkillFlow(augId) {
    const aug = A.getAugment(augId);
    if (!aug || !canControlCurrentTurn()) return;
    const cur = state.players[state.turnIndex];
    if ((cur.cooldowns[augId] || 0) > 0) return;

    if (augId === 'free_ride') {
      const hasHome = cur.pieces.some((p) => p.pos === C.HOME_POS);
      const lead = getLeadingBoardPiece(cur);
      if (!hasHome || !lead) {
        ui.showToast('대기 중인 말과 판 위의 선두 말이 모두 필요합니다!');
        return;
      }
      dispatchIntent('ACTIVE_AUG', { augId });
      return;
    }

    if (augId === 'board_fold') {
      dispatchIntent('ACTIVE_AUG', { augId });
      return;
    }

    if (aug.needsTargetTile) {
      pendingActiveAugId = augId;
      promptMode = 'TARGET_TILE';
      refreshAll();
      return;
    }

    if (aug.needsTargetPlayer) {
      pendingActiveAugId = augId;
      promptMode = 'TARGET_PLAYER';
      refreshAll();
      return;
    }

    if (aug.needsSwapPieces) {
      const hasOwn = cur.pieces.some((p) => p.pos >= 0 && p.pos < C.GOAL_POS);
      const hasEnemy = state.players.some((o) => isEnemy(cur, o) && o.pieces.some((ep) => ep.pos >= 0 && ep.pos < C.GOAL_POS));
      if (!hasOwn || !hasEnemy) {
        ui.showToast('교환하려면 판 위에 내 말과 상대 말이 모두 있어야 합니다!');
        return;
      }
      pendingActiveAugId = augId;
      promptMode = 'SWAP_OWN';
      refreshAll();
      return;
    }

    if (augId === 'time_rewind') {
      pendingActiveAugId = augId;
      promptMode = 'TIME_REWIND';
      refreshAll();
    }
  }

  // ==================== BUILD RENDER & UI CONTEXT ====================
  function getViewerIndex() {
    if (!state) return 0;
    if (mode === 'single') return 0;
    if (mode === 'online') return myPlayerIndex;
    return state.turnIndex;
  }

  function buildPromptInfo() {
    if (!state || !canControlCurrentTurn()) return null;
    const cur = state.players[state.turnIndex];

    if (promptMode === 'TARGET_TILE') {
      return {
        title: '🎯 명사수 조준',
        desc: '윷판에서 저격할 칸을 직접 클릭하세요!',
        buttons: [{ label: '취소', action: () => { promptMode = null; refreshAll(); } }],
      };
    }

    if (promptMode === 'TARGET_PLAYER') {
      const aug = A.getAugment(pendingActiveAugId);
      const enemies = state.players.filter((o) => isEnemy(cur, o));
      return {
        title: `${aug.icon} ${aug.name} 대상 선택`,
        desc: '스킬을 적용할 상대 플레이어를 선택하세요.',
        buttons: [
          ...enemies.map((e) => ({
            label: e.nickname,
            primary: true,
            action: () => dispatchIntent('ACTIVE_AUG', { augId: pendingActiveAugId, targetPlayer: e.index }),
          })),
          { label: '취소', action: () => { promptMode = null; refreshAll(); } },
        ],
      };
    }

    if (promptMode === 'SWAP_OWN') {
      const ownOnBoard = cur.pieces.filter((p) => p.pos >= 0 && p.pos < C.GOAL_POS);
      return {
        title: '🔄 강제 교환 (1/2)',
        desc: '맞바꿀 내 말을 선택하세요.',
        buttons: [
          ...ownOnBoard.map((p) => ({
            label: `${p.pos === 0 ? '참먹이' : p.pos === 22 ? '중앙방' : `${p.pos}칸`} 말`,
            primary: true,
            action: () => { swapOwnPieceId = p.id; promptMode = 'SWAP_ENEMY'; refreshAll(); },
          })),
          { label: '취소', action: () => { promptMode = null; refreshAll(); } },
        ],
      };
    }

    if (promptMode === 'SWAP_ENEMY') {
      const targets = [];
      state.players.forEach((e) => {
        if (!isEnemy(cur, e)) return;
        e.pieces.forEach((ep) => {
          if (ep.pos >= 0 && ep.pos < C.GOAL_POS) {
            targets.push({ enemy: e, piece: ep });
          }
        });
      });
      return {
        title: '🔄 강제 교환 (2/2)',
        desc: '맞바꿀 상대 말을 선택하세요.',
        buttons: [
          ...targets.slice(0, 6).map((t) => ({
            label: `${t.enemy.nickname} (${t.piece.pos}칸)`,
            primary: true,
            action: () => dispatchIntent('ACTIVE_AUG', {
              augId: pendingActiveAugId,
              ownPieceId: swapOwnPieceId,
              targetPlayer: t.enemy.index,
              enemyPieceId: t.piece.id,
            }),
          })),
          { label: '취소', action: () => { promptMode = null; refreshAll(); } },
        ],
      };
    }

    if (promptMode === 'TIME_REWIND') {
      const list = ['DO', 'GAE', 'GEOL', 'YUT', 'MO', 'BACKDO'];
      return {
        title: '⏳ 신의 손: 끗수 조작',
        desc: '원하는 윷 결과를 선택하세요!',
        buttons: [
          ...list.map((k) => ({
            label: `${C.THROW_TYPES[k].emoji} ${C.THROW_TYPES[k].label}`,
            primary: k === 'YUT' || k === 'MO',
            action: () => dispatchIntent('ACTIVE_AUG', { augId: 'time_rewind', chosenThrow: k }),
          })),
          { label: '취소', action: () => { promptMode = null; refreshAll(); } },
        ],
      };
    }

    // Normal Move Preview Branch Prompt (when selected piece has 2 branches or confirm convenience)
    if (cur.hand.length > 0 && cur.throwsLeft === 0) {
      const throwObj = cur.hand[selectedHandIdx] || cur.hand[0];
      if (!selectedPieceId && throwObj) {
        const homePiece = cur.pieces.find((p) => p.pos === C.HOME_POS);
        const canLaunchHome = homePiece && getPieceMoveOptions(homePiece, throwObj.steps, cur).length > 0;
        const buttons = [];
        if (canLaunchHome) {
          buttons.push({
            label: '새 말 출진 선택',
            primary: false,
            action: () => { selectedPieceId = homePiece.id; refreshAll(); },
          });
        }
        return {
          title: `👆 이동할 말을 선택하세요 (${C.THROW_TYPES[throwObj.type].label})`,
          desc: '판 위 내 말을 클릭하거나 아래 말 버튼으로 선택하세요.',
          buttons,
        };
      }
    }

    if (selectedPieceId && cur.hand.length > 0) {
      const throwObj = cur.hand[selectedHandIdx] || cur.hand[0];
      const lead = cur.pieces.find((p) => p.id === selectedPieceId);
      if (lead && throwObj) {
        const opts = getPieceMoveOptions(lead, throwObj.steps, cur);
        const fromText = lead.pos === C.HOME_POS ? '대기 말' : lead.pos === 0 ? '참먹이 말' : lead.pos === 22 ? '중앙방 말' : `${lead.pos}칸 말`;
        if (opts.length > 1) {
          return {
            title: `⚡ 분기 선택 (${fromText} · ${C.THROW_TYPES[throwObj.type].label})`,
            desc: '지름길로 갈지 외곽으로 갈지 선택하세요 (또는 판 위 원 클릭)',
            buttons: [
              ...opts.map((opt, idx) => ({
                label: opt.branchLabel || `경로 ${idx + 1}`,
                primary: opt.isShortcut,
                action: () => dispatchIntent('MOVE', { handIdx: selectedHandIdx, pieceId: lead.id, optionIdx: idx }),
              })),
              { label: '선택 해제', action: () => { selectedPieceId = null; refreshAll(); } },
            ],
          };
        }
        if (opts.length === 1) {
          const o = opts[0];
          const destText = o.isFinish ? '🏁 완주!' : o.dest === 0 ? '참먹이(0칸)' : `${o.dest}칸`;
          const ownOnDest = !o.isFinish
            ? cur.pieces.find((p) => p.pos === o.dest && p.pos !== lead.pos)
            : null;
          const isCapture = !o.isFinish && state.players.some((pl2) =>
            isEnemy(cur, pl2) && !(pl2.fogTurns > 0) && pl2.pieces.some((ep) => ep.pos === o.dest)
          );
          const buttons = [{
            label: o.isFinish ? '🏁 완주하기' : isCapture ? '⚔️ 잡기 확정 ▶' : ownOnDest ? '🤝 업기 확정 ▶' : '이동 확정 ▶',
            primary: true,
            action: () => dispatchIntent('MOVE', { handIdx: selectedHandIdx, pieceId: lead.id, optionIdx: 0 }),
          }];
          if (ownOnDest) {
            buttons.push({
              label: `대신 ${o.dest === 0 ? '참먹이' : `${o.dest}칸`} 말 선택`,
              primary: false,
              action: () => { selectedPieceId = ownOnDest.id; refreshAll(); },
            });
          }
          return {
            title: `${fromText} → ${destText}`,
            desc: '강조된 칸을 클릭하거나 아래 버튼 / Enter를 눌러 이동하세요.',
            buttons,
          };
        }
      }
    }

    return null;
  }

  function buildRenderState() {
    if (!state) return null;
    const viewerIdx = getViewerIndex();
    const cur = state.players[state.turnIndex];
    const canAct = canControlCurrentTurn();

    const movablePieceIds = new Set();
    const movePreviews = [];

    if (canAct && cur && cur.hand.length > 0 && !promptMode) {
      const throwObj = cur.hand[selectedHandIdx] || cur.hand[0];
      const groups = getBoardGroups(cur);
      groups.forEach((grp) => {
        const opts = getPieceMoveOptions(grp.leadPiece, throwObj.steps, cur);
        if (opts.length > 0) {
          grp.pieces.forEach((p) => movablePieceIds.add(p.id));
        }
      });

      if (selectedPieceId) {
        const lead = cur.pieces.find((p) => p.id === selectedPieceId);
        if (lead) {
          const opts = getPieceMoveOptions(lead, throwObj.steps, cur);
          opts.forEach((opt, optionIdx) => {
            let isCapture = false;
            let isStack = false;
            let hasBomb = false;
            if (!opt.isFinish) {
              isStack = cur.pieces.some((p) => p.pos === opt.dest && p.pos !== lead.pos);
              isCapture = state.players.some((o) =>
                isEnemy(cur, o) && !(o.fogTurns > 0) && o.pieces.some((ep) => ep.pos === opt.dest)
              );
              hasBomb = state.traps.some((t) => t.pos === opt.dest && t.owner !== cur.index);
            }
            movePreviews.push({
              ...opt,
              optionIdx,
              isCapture,
              isStack,
              hasBomb,
            });
          });
        }
      }
    }

    return {
      ...state,
      viewerIndex: viewerIdx,
      selectedPieceId,
      movablePieceIds,
      movePreviews,
      promptMode,
    };
  }

  function refreshAll() {
    if (!state) return;
    const viewerIdx = getViewerIndex();
    const canAct = canControlCurrentTurn();
    const renderSt = buildRenderState();

    ui.renderHUD(state, viewerIdx, {
      canControlCurrentTurn: canAct,
      selectedHandIdx,
      selectedPieceId,
      movablePieceIds: renderSt.movablePieceIds,
      busyAnim,
      isOnline: mode === 'online',
      roomCode: Net.getRoomCode(),
    });
    ui.renderPromptBar(buildPromptInfo());

    // Augment draft modal
    if (state.phase === 'AUGMENT_DRAFT' && state.drafts) {
      let draftIdx = viewerIdx;
      if (mode === 'local') {
        const nextPending = state.players.findIndex((p) => !p.isAI && !state.drafts[p.index].picked);
        draftIdx = nextPending >= 0 ? nextPending : 0;
      }
      const pl = state.players[draftIdx];
      const draft = state.drafts[draftIdx];
      const waitingHumans = state.players.filter((p) => !p.isAI && !state.drafts[p.index].picked).length;
      const totalHumans = state.players.filter((p) => !p.isAI).length;
      ui.renderAugmentModal(draft, pl, pl.rerollsLeft, waitingHumans, totalHumans);
    } else {
      ui.renderAugmentModal(null);
    }
  }

  // ==================== NETWORK HANDLERS (P2P) ====================
  function syncLobbyFromHost() {
    if (mode !== 'online' || localRole !== 'host') return;
    Net.send({ type: 'LOBBY_SYNC', lobbyState });
    ui.renderLobby(lobbyState, true);
  }

  Net.onPeersChange((peers) => {
    if (mode !== 'online' || localRole !== 'host') return;
    const connectedIds = new Set(peers.map((p) => p.peerId));
    for (let i = 1; i < 4; i++) {
      if (lobbyState.slots[i].kind === 'human' && !connectedIds.has(lobbyState.slots[i].peerId)) {
        lobbyState.slots[i] = { kind: 'empty', nickname: '', peerId: null, isHost: false };
      }
    }
    if (!state || state.phase === 'GAMEOVER') {
      peers.forEach((peer) => {
        const existing = lobbyState.slots.find((s) => s.peerId === peer.peerId);
        if (existing) {
          existing.nickname = peer.nickname;
        } else {
          const freeIdx = lobbyState.slots.findIndex((s, i) => i > 0 && s.kind === 'empty');
          if (freeIdx > 0) {
            lobbyState.slots[freeIdx] = { kind: 'human', nickname: peer.nickname, peerId: peer.peerId, isHost: false };
          }
        }
      });
      syncLobbyFromHost();
    }
  });

  Net.onMessage((msg, senderPeerId) => {
    if (!msg || !msg.type) return;

    if (localRole === 'host') {
      if (msg.type === 'PEER_LEFT') {
        if (state && state.phase !== 'GAMEOVER') {
          const pl = state.players.find((p) => p.peerId === senderPeerId);
          if (pl) {
            pl.isAI = true;
            pl.nickname = `${pl.nickname}(AI)`;
            addLog(`⚠️ ${pl.nickname} 연결 끊김 → AI가 대신 이어갑니다.`, 'warn');
            if (state.phase === 'AUGMENT_DRAFT' && state.drafts?.[pl.index] && !state.drafts[pl.index].picked) {
              const pick = AI.pickAugment(state.drafts[pl.index].choices, pl, state);
              if (pick) applyAugmentPick(pl.index, pick, true);
              checkDraftComplete();
            }
            broadcastState();
            refreshAll();
            scheduleAI();
          }
        }
      } else if (msg.type === 'INTENT') {
        const pl = state?.players.find((p) => p.peerId === senderPeerId);
        if (pl) {
          handleIntent(pl.index, msg.actionType, msg.payload || {});
        }
      } else if (msg.type === 'HELLO') {
        syncLobbyFromHost();
      }
    } else if (localRole === 'guest') {
      if (msg.type === 'LOBBY_SYNC') {
        Object.assign(lobbyState, msg.lobbyState);
        ui.renderLobby(lobbyState, false);
      } else if (msg.type === 'MATCH_START') {
        state = msg.state;
        myPlayerIndex = state.players.findIndex((p) => p.peerId === myPeerId);
        if (myPlayerIndex < 0) myPlayerIndex = 0;
        ui.showScreen('game');
        renderer.resize();
        if (state.phase === 'AUGMENT_DRAFT') Audio.playAugmentOpen(false);
        refreshAll();
      } else if (msg.type === 'STATE_SYNC') {
        const prevPhase = state?.phase;
        state = msg.state;
        if (msg.fxEvent) emitFxLocal(msg.fxEvent);
        if (prevPhase !== 'AUGMENT_DRAFT' && state.phase === 'AUGMENT_DRAFT') {
          const myDraft = state.drafts?.[myPlayerIndex];
          const hasPrism = (myDraft?.choices || []).some((id) => A.getAugment(id)?.tier === 'prism');
          Audio.playAugmentOpen(hasPrism);
        }
        if (state.phase === 'GAMEOVER') {
          showGameOverScreen();
        } else {
          refreshAll();
        }
      } else if (msg.type === 'HOST_DISCONNECTED') {
        ui.showToast('방장과의 연결이 종료되었습니다.', 3000);
        leaveToTitle();
      } else if (msg.type === 'ROOM_FULL') {
        ui.showToast('방 정원(4명)이 가득 찼습니다.', 3000);
        leaveToTitle();
      }
    }
  });

  // ==================== EVENT BINDINGS ====================
  function leaveToTitle() {
    clearTimeout(aiTimer);
    Net.leave();
    localRole = 'offline';
    mode = 'single';
    state = null;
    isPaused = false;
    ui.showScreen('start');
  }

  function startOfflineSingle() {
    const nick = ($('input-nickname').value || '플레이어').trim().slice(0, 12) || '플레이어';
    saveNickname(nick);
    mode = 'single';
    localRole = 'offline';
    myPlayerIndex = 0;

    const count = parseInt($('single-player-count').value, 10) || 4;
    const chaosMode = $('single-chaos-mode').value === 'chaos';
    const nakEnabled = $('single-nak-mode').value === 'on';

    const specs = [{ nickname: nick, isAI: false }];
    for (let i = 1; i < count; i++) {
      specs.push({ nickname: C.AI_NAMES[(i - 1) % C.AI_NAMES.length], isAI: true });
    }
    startMatch(specs, { teamMode: false, chaosMode, nakEnabled });
  }

  function startOfflineLocal() {
    mode = 'local';
    localRole = 'offline';
    myPlayerIndex = 0;

    const count = parseInt($('local-player-count').value, 10) || 2;
    const teamMode = count === 4 && $('local-team-mode').value === 'team';
    const chaosMode = $('local-chaos-mode').value === 'chaos';
    const nakEnabled = $('local-nak-mode').value === 'on';

    const specs = [];
    for (let i = 0; i < count; i++) {
      specs.push({ nickname: `플레이어 ${i + 1}`, isAI: false });
    }
    startMatch(specs, { teamMode, chaosMode, nakEnabled });
  }

  async function hostOnlineRoom() {
    const nick = ($('input-nickname').value || '방장').trim().slice(0, 12) || '방장';
    saveNickname(nick);
    $('btn-create-room').disabled = true;
    try {
      const res = await Net.createRoom(nick);
      mode = 'online';
      localRole = 'host';
      myPeerId = res.peerId;
      myPlayerIndex = 0;
      lobbyState.roomCode = res.roomCode;
      lobbyState.teamMode = false;
      lobbyState.chaosMode = false;
      lobbyState.nakEnabled = true;
      lobbyState.slots = [
        { kind: 'human', nickname: nick, peerId: res.peerId, isHost: true },
        { kind: 'empty', nickname: '', peerId: null, isHost: false },
        { kind: 'empty', nickname: '', peerId: null, isHost: false },
        { kind: 'empty', nickname: '', peerId: null, isHost: false },
      ];
      ui.renderLobby(lobbyState, true);
      ui.showScreen('lobby');
    } catch (err) {
      ui.showToast(err.message || '방 생성 실패');
    } finally {
      $('btn-create-room').disabled = false;
    }
  }

  async function joinOnlineRoom() {
    const nick = ($('input-nickname').value || '참가자').trim().slice(0, 12) || '참가자';
    const code = $('input-room-code').value;
    saveNickname(nick);
    $('btn-join-room').disabled = true;
    try {
      const res = await Net.joinRoom(code, nick);
      mode = 'online';
      localRole = 'guest';
      myPeerId = res.peerId;
      lobbyState.roomCode = res.roomCode;
      ui.renderLobby(lobbyState, false);
      ui.showScreen('lobby');
    } catch (err) {
      ui.showToast(err.message || '방 참가 실패');
    } finally {
      $('btn-join-room').disabled = false;
    }
  }

  function startOnlineMatchFromLobby() {
    if (localRole !== 'host') return;
    const activeSlots = lobbyState.slots.filter((s) => s.kind !== 'empty');
    if (activeSlots.length < 2) return;
    const specs = activeSlots.map((s) => ({
      nickname: s.nickname,
      peerId: s.peerId,
      isAI: s.kind === 'ai',
    }));
    startMatch(specs, {
      teamMode: lobbyState.teamMode,
      chaosMode: lobbyState.chaosMode,
      nakEnabled: lobbyState.nakEnabled,
    });
    Net.send({ type: 'MATCH_START', state });
  }

  function togglePauseMenu(forceState = null) {
    if (!state || state.phase === 'GAMEOVER') return;
    const next = forceState !== null ? forceState : !isPaused;
    if (mode !== 'online') {
      isPaused = next;
      if (!isPaused) scheduleAI();
    } else {
      isPaused = next; // In online mode, isPaused only controls local menu visibility!
    }
    ui.showPause(next, mode === 'online');
  }

  function handleCanvasClick(clientX, clientY) {
    if (!state || !canControlCurrentTurn()) return;
    const renderSt = buildRenderState();
    const hit = renderer.hitTest(clientX, clientY, renderSt);
    if (!hit) {
      if (selectedPieceId) {
        selectedPieceId = null;
        refreshAll();
      }
      return;
    }

    const cur = state.players[state.turnIndex];

    if (promptMode === 'TARGET_TILE' && (hit.type === 'node' || hit.type === 'dest')) {
      dispatchIntent('ACTIVE_AUG', { augId: pendingActiveAugId, targetTile: hit.nodeId });
      return;
    }

    if (hit.type === 'goal') {
      if (selectedPieceId) {
        dispatchIntent('MOVE', { handIdx: selectedHandIdx, pieceId: selectedPieceId, optionIdx: hit.optionIdx });
      }
      return;
    }

    if (hit.type === 'dest') {
      if (selectedPieceId) {
        dispatchIntent('MOVE', { handIdx: selectedHandIdx, pieceId: selectedPieceId, optionIdx: hit.optionIdx });
      }
      return;
    }

    if (hit.type === 'node') {
      // Check if clicking one of own pieces on board
      const ownAtNode = cur.pieces.find((p) => p.pos === hit.nodeId);
      if (ownAtNode) {
        if (selectedPieceId === ownAtNode.id && cur.hand.length > 0) {
          const throwObj = cur.hand[selectedHandIdx] || cur.hand[0];
          const opts = getPieceMoveOptions(ownAtNode, throwObj.steps, cur);
          if (opts.length === 1) {
            dispatchIntent('MOVE', { handIdx: selectedHandIdx, pieceId: ownAtNode.id, optionIdx: 0 });
            return;
          }
        }
        selectedPieceId = ownAtNode.id;
        refreshAll();
        return;
      }

      // Clicking Start corner (node 0) when no own piece sits on 0 selects a waiting HOME piece
      if (hit.nodeId === 0 && cur.hand.length > 0) {
        const homePiece = cur.pieces.find((p) => p.pos === C.HOME_POS);
        const throwObj = cur.hand[selectedHandIdx] || cur.hand[0];
        if (homePiece && getPieceMoveOptions(homePiece, throwObj.steps, cur).length > 0) {
          selectedPieceId = homePiece.id;
          refreshAll();
        }
      }
    }
  }

  function bindEvents() {
    // Mode tabs on start screen
    document.querySelectorAll('[data-mode-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-mode-tab');
        document.querySelectorAll('[data-mode-tab]').forEach((b) => b.classList.toggle('active', b === btn));
        document.querySelectorAll('.mode-panel').forEach((p) => p.classList.toggle('hidden', p.id !== `panel-${target}`));
      });
    });

    $('local-player-count').addEventListener('change', (e) => {
      $('local-team-wrap').classList.toggle('hidden', e.target.value !== '4');
    });

    $('btn-start-single').addEventListener('click', startOfflineSingle);
    $('btn-start-local').addEventListener('click', startOfflineLocal);
    $('btn-create-room').addEventListener('click', hostOnlineRoom);
    $('btn-join-room').addEventListener('click', joinOnlineRoom);

    // Lobby actions
    $('btn-copy-code').addEventListener('click', () => {
      navigator.clipboard?.writeText(lobbyState.roomCode).then(() => ui.showToast('방 코드가 복사되었습니다!')).catch(() => {});
    });
    $('btn-copy-invite').addEventListener('click', () => {
      const url = Net.getInviteUrl();
      navigator.clipboard?.writeText(url).then(() => ui.showToast('초대 링크가 복사되었습니다!')).catch(() => {});
    });
    $('lobby-slots').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-lobby-toggle]');
      if (!btn || localRole !== 'host') return;
      const idx = parseInt(btn.getAttribute('data-lobby-toggle'), 10);
      const slot = lobbyState.slots[idx];
      if (!slot || slot.kind === 'human') return;
      if (slot.kind === 'empty') {
        lobbyState.slots[idx] = { kind: 'ai', nickname: C.AI_NAMES[idx % C.AI_NAMES.length], peerId: null, isHost: false };
      } else {
        lobbyState.slots[idx] = { kind: 'empty', nickname: '', peerId: null, isHost: false };
      }
      syncLobbyFromHost();
    });
    ['lobby-team-mode', 'lobby-chaos-mode', 'lobby-nak-mode'].forEach((id) => {
      $(id).addEventListener('change', () => {
        if (localRole !== 'host') return;
        lobbyState.teamMode = $('lobby-team-mode').value === 'team';
        lobbyState.chaosMode = $('lobby-chaos-mode').value === 'chaos';
        lobbyState.nakEnabled = $('lobby-nak-mode').value === 'on';
        syncLobbyFromHost();
      });
    });
    $('btn-lobby-start').addEventListener('click', startOnlineMatchFromLobby);
    $('btn-lobby-leave').addEventListener('click', leaveToTitle);

    // HUD & Dock Actions
    $('btn-mute').addEventListener('click', () => {
      Audio.setMuted(!Audio.isMuted());
      $('btn-mute').textContent = Audio.isMuted() ? '🔇' : '🔊';
    });
    $('btn-pause').addEventListener('click', () => togglePauseMenu());
    $('btn-resume').addEventListener('click', () => togglePauseMenu(false));
    $('btn-restart-pause').addEventListener('click', () => {
      togglePauseMenu(false);
      if (mode === 'single') startOfflineSingle();
      else if (mode === 'local') startOfflineLocal();
    });
    $('btn-exit-match').addEventListener('click', leaveToTitle);

    $('btn-rules').addEventListener('click', () => ui.showRules(true));
    $('btn-rules-close').addEventListener('click', () => ui.showRules(false));
    $('btn-augments').addEventListener('click', () => ui.showAugmentsInspector(true, state));
    $('btn-aug-view-close').addEventListener('click', () => ui.showAugmentsInspector(false));

    $('btn-log-toggle')?.addEventListener('click', () => {
      $('sidebar-panel').classList.toggle('mobile-open');
    });
    $('btn-sidebar-close')?.addEventListener('click', () => {
      $('sidebar-panel').classList.remove('mobile-open');
    });

    $('btn-throw').addEventListener('click', () => {
      if (!canControlCurrentTurn()) return;
      dispatchIntent('THROW');
    });

    $('hand-pills').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-hand-idx]');
      if (!btn) return;
      selectedHandIdx = parseInt(btn.getAttribute('data-hand-idx'), 10);
      autoSelectMovablePiece(state?.players[state.turnIndex]);
      refreshAll();
    });

    $('piece-btns').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-piece-id]');
      if (!btn || !canControlCurrentTurn()) return;
      const pid = btn.getAttribute('data-piece-id');
      const cur = state.players[state.turnIndex];
      const clicked = cur.pieces.find((p) => p.id === pid);
      if (!clicked || clicked.pos === C.GOAL_POS) return;

      // Group leader if on board
      const lead = clicked.pos === C.HOME_POS
        ? clicked
        : cur.pieces.find((p) => p.pos === clicked.pos) || clicked;

      if (selectedPieceId === lead.id && cur.hand.length > 0) {
        const tObj = cur.hand[selectedHandIdx] || cur.hand[0];
        const opts = getPieceMoveOptions(lead, tObj.steps, cur);
        if (opts.length === 1) {
          dispatchIntent('MOVE', { handIdx: selectedHandIdx, pieceId: lead.id, optionIdx: 0 });
          return;
        }
      }
      selectedPieceId = lead.id;
      refreshAll();
    });

    $('active-skills').addEventListener('click', (e) => {
      if (e.target.closest('#btn-reroll-throw')) {
        dispatchIntent('REROLL_THROW');
        return;
      }
      const btn = e.target.closest('[data-active-aug]');
      if (!btn) return;
      beginActiveSkillFlow(btn.getAttribute('data-active-aug'));
    });

    $('prompt-actions').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-prompt-idx]');
      if (!btn) return;
      const idx = parseInt(btn.getAttribute('data-prompt-idx'), 10);
      const info = buildPromptInfo();
      if (info && info.buttons[idx]) {
        info.buttons[idx].action();
      }
    });

    // Augment Modal Choices
    $('aug-cards-grid').addEventListener('click', (e) => {
      const card = e.target.closest('[data-pick-aug]');
      if (!card || !state || state.phase !== 'AUGMENT_DRAFT') return;
      const augId = card.getAttribute('data-pick-aug');
      if (mode === 'local') {
        const nextIdx = state.players.findIndex((p) => !p.isAI && !state.drafts[p.index].picked);
        if (nextIdx >= 0) handleIntent(nextIdx, 'PICK_AUGMENT', { augId });
      } else {
        if (mode === 'online' && localRole === 'guest') {
          Audio.playAugmentPick(A.getAugment(augId)?.tier);
        }
        dispatchIntent('PICK_AUGMENT', { augId });
      }
    });

    $('btn-aug-reroll').addEventListener('click', () => {
      if (!state || state.phase !== 'AUGMENT_DRAFT') return;
      if (mode === 'local') {
        const nextIdx = state.players.findIndex((p) => !p.isAI && !state.drafts[p.index].picked);
        if (nextIdx >= 0) handleIntent(nextIdx, 'REROLL_AUGMENT');
      } else {
        dispatchIntent('REROLL_AUGMENT');
      }
    });

    // Game Over Buttons
    $('btn-play-again').addEventListener('click', () => {
      if (mode === 'single') startOfflineSingle();
      else if (mode === 'local') startOfflineLocal();
      else if (mode === 'online' && localRole === 'host') startOnlineMatchFromLobby();
    });
    $('btn-gameover-home').addEventListener('click', leaveToTitle);

    // Canvas Pointer Input
    const canvas = $('board-canvas');
    canvas.addEventListener('click', (e) => handleCanvasClick(e.clientX, e.clientY));

    // Keyboard Shortcuts + Standalone Alt Guard
    window.addEventListener('keydown', (e) => {
      if (!state || $('game-screen').classList.contains('hidden')) return;
      if (e.key === 'Alt') {
        e.preventDefault();
        return;
      }
      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
        e.preventDefault();
        togglePauseMenu();
        return;
      }
      if (isPaused || state.phase === 'AUGMENT_DRAFT' || state.phase === 'GAMEOVER') return;
      if (!canControlCurrentTurn()) return;

      const cur = state.players[state.turnIndex];
      if (e.code === 'Space') {
        e.preventDefault();
        if (cur.throwsLeft > 0) {
          dispatchIntent('THROW');
        } else if (selectedPieceId && cur.hand.length > 0) {
          const tObj = cur.hand[selectedHandIdx] || cur.hand[0];
          const lead = cur.pieces.find((p) => p.id === selectedPieceId);
          if (lead) {
            const opts = getPieceMoveOptions(lead, tObj.steps, cur);
            if (opts.length === 1) {
              dispatchIntent('MOVE', { handIdx: selectedHandIdx, pieceId: lead.id, optionIdx: 0 });
            }
          }
        }
      } else if (e.key === 'Enter' && selectedPieceId && cur.hand.length > 0) {
        const tObj = cur.hand[selectedHandIdx] || cur.hand[0];
        const lead = cur.pieces.find((p) => p.id === selectedPieceId);
        if (lead && getPieceMoveOptions(lead, tObj.steps, cur).length >= 1) {
          e.preventDefault();
          dispatchIntent('MOVE', { handIdx: selectedHandIdx, pieceId: lead.id, optionIdx: 0 });
        }
      } else if (['1', '2', '3', '4'].includes(e.key)) {
        const num = parseInt(e.key, 10);
        const target = cur.pieces.find((p) => p.num === num);
        if (target && target.pos !== C.GOAL_POS) {
          const lead = target.pos === C.HOME_POS
            ? target
            : cur.pieces.find((p) => p.pos === target.pos) || target;
          if (selectedPieceId === lead.id && cur.hand.length > 0) {
            const tObj = cur.hand[selectedHandIdx] || cur.hand[0];
            if (getPieceMoveOptions(lead, tObj.steps, cur).length === 1) {
              dispatchIntent('MOVE', { handIdx: selectedHandIdx, pieceId: lead.id, optionIdx: 0 });
              return;
            }
          }
          selectedPieceId = lead.id;
          refreshAll();
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.key === 'Alt' && state && !$('game-screen').classList.contains('hidden')) {
        e.preventDefault();
      }
    });

    // Auto-pause ONLY for Single / Local modes (Online keeps running!)
    const autoPauseIfOffline = () => {
      if (!state || state.phase === 'GAMEOVER' || $('game-screen').classList.contains('hidden')) return;
      if (mode !== 'online' && !isPaused) {
        togglePauseMenu(true);
      }
    };
    window.addEventListener('blur', autoPauseIfOffline);
    window.addEventListener('pagehide', autoPauseIfOffline);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) autoPauseIfOffline();
    });

    // Resize Observer for responsive high-DPI canvas
    const boardWrap = $('board-wrap');
    if (window.ResizeObserver) {
      new ResizeObserver(() => renderer?.resize()).observe(boardWrap);
    } else {
      window.addEventListener('resize', () => renderer?.resize());
    }

    // Prevent accidental scroll on iOS Safari during game touches
    document.addEventListener('touchmove', (e) => {
      if (!$('game-screen').classList.contains('hidden') && !e.target.closest('.log-list, .aug-view-body, .modal-card')) {
        e.preventDefault();
      }
    }, { passive: false });
  }

  // ==================== BOOTSTRAP ====================
  function renderLoop() {
    if (renderer && state && !$('game-screen').classList.contains('hidden')) {
      renderer.render(buildRenderState());
    }
    rafId = requestAnimationFrame(renderLoop);
  }

  function boot() {
    renderer = new Renderer($('board-canvas'));
    const { best, stats } = loadStats();
    ui.updateStartStats(best, stats);

    const savedNick = getSavedNickname();
    if (savedNick) $('input-nickname').value = savedNick;

    // Auto-fill invite ?room=XXXX if present
    try {
      const params = new URLSearchParams(window.location.search);
      const roomParam = params.get('room');
      if (roomParam) {
        $('input-room-code').value = roomParam.toUpperCase().slice(0, 6);
        document.querySelector('[data-mode-tab="online"]')?.click();
      }
    } catch { /* noop */ }

    bindEvents();
    ui.showScreen('start');
    if (!rafId) rafId = requestAnimationFrame(renderLoop);
  }

  window.addEventListener('DOMContentLoaded', boot);
})();
