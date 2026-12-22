(() => {
  'use strict';

  const C = window.MjConstants;
  const T = window.MjTiles;
  const H = window.MjHand;
  const Y = window.MjYaku;
  const AI = window.MjAI;
  const Net = window.MjNet;
  const Audio = window.MjAudio;
  const UI = window.MjUI;

  const $ = (id) => document.getElementById(id);

  let mode = 'idle'; // 'idle' | 'single' | 'online_host' | 'online_guest'
  let mySeat = 0;
  let paused = false;
  let latestClientView = null;

  let lobbyState = {
    roomCode: '',
    matchLength: 'dongfeng',
    timerPreset: '20+5',
    reserveSec: 20,
    turnSec: 5,
    seats: [
      { name: '방장', peerId: 'HOST', isBot: false },
      { name: 'AI 1', peerId: null, isBot: true },
      { name: 'AI 2', peerId: null, isBot: true },
      { name: 'AI 3', peerId: null, isBot: true },
    ],
  };

  let state = null;
  let scheduledTimers = [];

  // Authoritative n+n time-bank timer
  let activeTurnTimer = null;
  let turnTimerIntervalId = null;
  let turnTimerPausedAt = null;

  function parseTimerConfig(preset, customReserve, customTurn) {
    if (preset === 'off') return { enabled: false, reserveSec: 0, turnSec: 0 };
    if (preset === 'custom') {
      const rRaw = Number(customReserve);
      const tRaw = Number(customTurn);
      const r = Number.isFinite(rRaw) ? Math.max(0, Math.min(300, Math.round(rRaw))) : 20;
      const t = Number.isFinite(tRaw) ? Math.max(1, Math.min(60, Math.round(tRaw))) : 5;
      return { enabled: true, reserveSec: r, turnSec: t };
    }
    const parts = String(preset || '20+5').split('+');
    const rRaw = parseInt(parts[0], 10);
    const tRaw = parseInt(parts[1], 10);
    const r = Number.isFinite(rRaw) ? Math.max(0, Math.min(300, rRaw)) : 20;
    const t = Number.isFinite(tRaw) ? Math.max(1, Math.min(60, tRaw)) : 5;
    return { enabled: true, reserveSec: r, turnSec: t };
  }

  function clearAllTimers() {
    while (scheduledTimers.length > 0) clearTimeout(scheduledTimers.pop());
  }

  function stopPhaseTimer() {
    if (turnTimerIntervalId) {
      clearInterval(turnTimerIntervalId);
      turnTimerIntervalId = null;
    }
    activeTurnTimer = null;
    turnTimerPausedAt = null;
  }

  function pausePhaseTimer() {
    if (!activeTurnTimer || turnTimerPausedAt) return;
    turnTimerPausedAt = Date.now();
    if (turnTimerIntervalId) {
      clearInterval(turnTimerIntervalId);
      turnTimerIntervalId = null;
    }
  }

  function resumePhaseTimer() {
    if (!activeTurnTimer || !turnTimerPausedAt) return;
    const delta = Date.now() - turnTimerPausedAt;
    activeTurnTimer.startedAt += delta;
    turnTimerPausedAt = null;
    if (!turnTimerIntervalId) {
      turnTimerIntervalId = setInterval(checkTurnTimerTimeouts, 250);
    }
  }

  function startPhaseTimer(phase, seats) {
    stopPhaseTimer();
    if (!state || !state.timerConfig || !state.timerConfig.enabled) return;
    const humanSeats = seats.filter((s) => state.players[s] && !state.players[s].isBot);
    if (humanSeats.length === 0) return;

    const reserveAtStartBySeat = {};
    humanSeats.forEach((s) => {
      reserveAtStartBySeat[s] = Math.max(0, state.players[s].reserveMs || 0);
    });
    activeTurnTimer = {
      phase,
      startedAt: Date.now(),
      seats: humanSeats,
      turnMs: state.timerConfig.turnSec * 1000,
      reserveAtStartBySeat,
    };
    turnTimerIntervalId = setInterval(checkTurnTimerTimeouts, 250);
  }

  function consumeReserveForSeat(seatIdx) {
    if (!state || !activeTurnTimer || !activeTurnTimer.seats.includes(seatIdx)) return;
    const now = turnTimerPausedAt || Date.now();
    const elapsed = Math.max(0, now - activeTurnTimer.startedAt);
    const overflow = Math.max(0, elapsed - activeTurnTimer.turnMs);
    const startRes = activeTurnTimer.reserveAtStartBySeat[seatIdx] ?? state.players[seatIdx].reserveMs ?? 0;
    state.players[seatIdx].reserveMs = Math.max(0, startRes - overflow);
    activeTurnTimer.seats = activeTurnTimer.seats.filter((s) => s !== seatIdx);
    if (activeTurnTimer.seats.length === 0) {
      stopPhaseTimer();
    }
  }

  function pickAutoDiscardTileId(p) {
    const forbidden = new Set(p.forbiddenDiscardKinds || []);
    if (p.drawnTileId != null) {
      const drawn = p.hand.find((t) => t.id === p.drawnTileId);
      if (drawn) {
        const hasNonForbidden = p.hand.some((t) => !forbidden.has(t.kind));
        if (!forbidden.has(drawn.kind) || !hasNonForbidden) return drawn.id;
      }
    }
    for (let i = p.hand.length - 1; i >= 0; i--) {
      if (!forbidden.has(p.hand[i].kind)) return p.hand[i].id;
    }
    return p.hand.length > 0 ? p.hand[p.hand.length - 1].id : null;
  }

  function checkTurnTimerTimeouts() {
    if (!state || !activeTurnTimer || (mode === 'single' && paused)) return;
    const now = Date.now();
    const elapsed = now - activeTurnTimer.startedAt;
    const seatsSnapshot = [...activeTurnTimer.seats];
    const phase = activeTurnTimer.phase;

    for (const s of seatsSnapshot) {
      if (!activeTurnTimer) return;
      const startRes = activeTurnTimer.reserveAtStartBySeat[s] ?? 0;
      if (elapsed >= activeTurnTimer.turnMs + startRes) {
        state.players[s].reserveMs = 0;
        if (phase === 'DISCARD' && state.phase === 'DISCARD' && state.currentTurn === s) {
          stopPhaseTimer();
          const tileId = pickAutoDiscardTileId(state.players[s]);
          if (tileId != null) handleDiscard(s, tileId, false);
          return;
        }
        if (phase === 'REACTION' && state.phase === 'REACTION' && state.reactionPending && !state.reactionPending.decisions[s]) {
          handleReactionDecision(s, 'SKIP');
          if (!activeTurnTimer) return;
        }
      }
    }
  }

  function scheduleTask(fn, ms) {
    const id = setTimeout(() => {
      scheduledTimers = scheduledTimers.filter((t) => t !== id);
      if (mode === 'single' && paused) return;
      fn();
    }, ms);
    scheduledTimers.push(id);
    return id;
  }

  function loadStats() {
    let best = 0;
    let wins = 0;
    let games = 0;
    try {
      best = parseInt(localStorage.getItem(C.BEST_SCORE_KEY) || '0', 10) || 0;
      const raw = JSON.parse(localStorage.getItem(C.STATS_KEY) || '{}');
      wins = raw.wins || 0;
      games = raw.games || 0;
    } catch { /* noop */ }
    return { best, wins, games };
  }

  function saveMatchStats(finalScore, wonFirst) {
    const cur = loadStats();
    const isNewBest = finalScore > cur.best;
    const nextBest = Math.max(cur.best, finalScore);
    try {
      localStorage.setItem(C.BEST_SCORE_KEY, String(nextBest));
      localStorage.setItem(C.STATS_KEY, JSON.stringify({ wins: cur.wins + (wonFirst ? 1 : 0), games: cur.games + 1 }));
    } catch { /* noop */ }
    refreshStartStats();
    return { bestScore: nextBest, isNewBest };
  }

  function refreshStartStats() {
    const { best, wins, games } = loadStats();
    $('start-best-score').textContent = best.toLocaleString();
    $('start-win-record').textContent = games > 0 ? `${games}전 ${wins}승` : '첫 대국 대기';
  }

  function createInitialState(seatConfigs, matchLength, timerConfig) {
    const tCfg = timerConfig || { enabled: true, reserveSec: 20, turnSec: 5 };
    return {
      matchLength,
      timerConfig: tCfg,
      roundWind: 0,
      roundNum: 1,
      overallRoundIdx: 1,
      dealerIndex: 0,
      honba: 0,
      riichiSticks: 0,
      phase: 'INIT',
      currentTurn: 0,
      liveWall: [],
      doraPool: [],
      uraPool: [],
      rinshanPool: [],
      doraIndicators: [],
      kanCount: 0,
      anyCallOccurred: false,
      isRinshan: false,
      lastDiscard: null,
      reactionPending: null,
      roundResult: null,
      players: seatConfigs.map((cfg, idx) => ({
        seat: idx,
        name: cfg.name || `플레이어 ${idx + 1}`,
        peerId: cfg.peerId || null,
        isBot: Boolean(cfg.isBot),
        score: C.START_POINTS,
        reserveMs: tCfg.enabled ? tCfg.reserveSec * 1000 : 0,
        hand: [],
        drawnTileId: null,
        melds: [],
        discards: [],
        riichi: false,
        doubleRiichi: false,
        ippatsuTurnsLeft: 0,
        turnCount: 0,
        tempFuriten: false,
        riichiFuriten: false,
        forbiddenDiscardKinds: [],
      })),
    };
  }

  function startRound() {
    clearAllTimers();
    stopPhaseTimer();
    const deck = T.createDeck136();
    state.doraPool = deck.splice(0, 5);
    state.uraPool = deck.splice(0, 5);
    state.rinshanPool = deck.splice(0, 4);
    state.liveWall = deck;
    state.kanCount = 0;
    state.anyCallOccurred = false;
    state.isRinshan = false;
    state.lastDiscard = null;
    state.reactionPending = null;
    state.roundResult = null;
    state.doraIndicators = [state.doraPool[0]];

    state.players.forEach((p) => {
      p.hand = T.sortTiles(state.liveWall.splice(0, 13));
      p.drawnTileId = null;
      p.melds = [];
      p.discards = [];
      p.riichi = false;
      p.doubleRiichi = false;
      p.ippatsuTurnsLeft = 0;
      p.turnCount = 0;
      p.tempFuriten = false;
      p.riichiFuriten = false;
      p.forbiddenDiscardKinds = [];
      p.reserveMs = state.timerConfig && state.timerConfig.enabled ? state.timerConfig.reserveSec * 1000 : 0;
    });

    state.currentTurn = state.dealerIndex;
    startTurnDraw(state.dealerIndex);
  }

  function startTurnDraw(seatIdx) {
    if (!state) return;
    if (state.liveWall.length === 0) {
      finishExhaustiveDraw();
      return;
    }
    state.currentTurn = seatIdx;
    state.phase = 'DISCARD';

    const p = state.players[seatIdx];
    const drawn = state.liveWall.pop();
    p.turnCount++;
    p.tempFuriten = false;
    p.forbiddenDiscardKinds = [];
    p.hand.push(drawn);
    p.drawnTileId = drawn.id;

    if (seatIdx === mySeat) Audio.playDraw();
    enterDiscardPhase(seatIdx, false);
  }

  function getWinContextBase(seatIdx, isTsumo, extra = {}) {
    const p = state.players[seatIdx];
    return {
      melds: p.melds,
      isTsumo,
      seatWindKind: 27 + ((seatIdx - state.dealerIndex + 4) % 4),
      roundWindKind: 27 + state.roundWind,
      doraIndicators: state.doraIndicators,
      uraIndicators: state.uraPool,
      player: p,
      table: {
        honba: state.honba,
        isFirstTurnUninterrupted: p.turnCount === 1 && !state.anyCallOccurred,
        isRinshan: state.isRinshan,
        isHaitei: isTsumo && state.liveWall.length === 0 && !state.isRinshan,
        isHoutei: !isTsumo && state.liveWall.length === 0,
        isChankan: Boolean(extra.isChankan),
      },
    };
  }

  function computeSelfActions(seatIdx) {
    const p = state.players[seatIdx];
    const drawnTile = p.hand.find((t) => t.id === p.drawnTileId) || p.hand[p.hand.length - 1];

    let tsumo = false;
    if (drawnTile) {
      const ctx = getWinContextBase(seatIdx, true);
      ctx.handTiles = p.hand;
      ctx.winTile = drawnTile;
      const evalRes = Y.evaluateWin(ctx);
      if (evalRes && evalRes.valid) tsumo = true;
    }

    const selfKans = [];
    if (state.kanCount < 4 && state.liveWall.length > 0) {
      const counts = new Map();
      p.hand.forEach((t) => counts.set(t.kind, (counts.get(t.kind) || 0) + 1));

      counts.forEach((cnt, kind) => {
        if (cnt === 4) {
          if (p.riichi) {
            if (drawnTile && drawnTile.kind === kind) {
              const before = H.getTenpaiWaits(p.hand.filter((t) => t.id !== drawnTile.id), p.melds.length);
              const after = H.getTenpaiWaits(p.hand.filter((t) => t.kind !== kind), p.melds.length + 1);
              if (before.length === after.length && before.every((w) => after.includes(w))) {
                selfKans.push({ type: 'ankan', kind });
              }
            }
          } else {
            selfKans.push({ type: 'ankan', kind });
          }
        }
      });

      if (!p.riichi) {
        p.melds.forEach((m) => {
          if (m.type === 'pon' && counts.get(m.tiles[0].kind) >= 1) {
            selfKans.push({ type: 'kakan', kind: m.tiles[0].kind });
          }
        });
      }
    }

    const isMenzen = p.melds.every((m) => m.type === 'ankan');
    const riichiDiscardIds = [];
    if (isMenzen && !p.riichi && p.score >= 1000 && state.liveWall.length >= 4) {
      p.hand.forEach((t) => {
        const rem = p.hand.filter((x) => x.id !== t.id);
        if (H.getTenpaiWaits(rem, p.melds.length).length > 0) riichiDiscardIds.push(t.id);
      });
    }

    return { tsumo, selfKans, canRiichi: riichiDiscardIds.length > 0, riichiDiscardIds };
  }

  function enterDiscardPhase(seatIdx, fromCall) {
    const p = state.players[seatIdx];
    const actions = computeSelfActions(seatIdx);
    state.currentTurn = seatIdx;
    state.phase = 'DISCARD';
    state.selfActions = actions;

    const isAutoRiichi = p.riichi && !fromCall && !actions.tsumo && actions.selfKans.length === 0;
    if (!p.isBot && !isAutoRiichi) {
      startPhaseTimer('DISCARD', [seatIdx]);
    } else {
      stopPhaseTimer();
    }

    syncAllClients();

    if (isAutoRiichi) {
      scheduleTask(() => {
        if (!state || state.phase !== 'DISCARD' || state.currentTurn !== seatIdx) return;
        handleDiscard(seatIdx, p.drawnTileId, false);
      }, 420);
      return;
    }

    if (p.isBot) {
      scheduleTask(() => {
        if (!state || state.phase !== 'DISCARD' || state.currentTurn !== seatIdx) return;
        if (actions.tsumo) { handleTsumo(seatIdx); return; }
        if (actions.selfKans.length > 0 && !fromCall) {
          const kanPick = AI.chooseSelfKan(actions.selfKans);
          if (kanPick) { handleSelfKan(seatIdx, kanPick); return; }
        }
        if (p.riichi) { handleDiscard(seatIdx, p.drawnTileId, false); return; }
        const pick = AI.chooseDiscardAndRiichi(p, state, seatIdx);
        handleDiscard(seatIdx, pick.tileId, pick.declareRiichi);
      }, 520);
    }
  }

  function cancelIppatsuOnCall() {
    state.anyCallOccurred = true;
    state.players.forEach((p) => { p.ippatsuTurnsLeft = 0; });
  }

  function handleSelfKan(seatIdx, kanOpt) {
    if (!state || state.phase !== 'DISCARD' || state.currentTurn !== seatIdx || !kanOpt) return;
    if (state.kanCount >= 4) return;
    const p = state.players[seatIdx];

    if (kanOpt.type === 'ankan') {
      const tiles = [];
      const rem = [];
      p.hand.forEach((t) => {
        if (t.kind === kanOpt.kind && tiles.length < 4) tiles.push(t);
        else rem.push(t);
      });
      if (tiles.length !== 4) return;
      consumeReserveForSeat(seatIdx);
      stopPhaseTimer();
      p.hand = T.sortTiles(rem);
      p.melds.push({ type: 'ankan', tiles });
      p.drawnTileId = null;
      cancelIppatsuOnCall();
      broadcastBanner(`${p.name} 암깡!`);
      Audio.playCall();
      completeKanDraw(seatIdx);
    } else if (kanOpt.type === 'kakan') {
      const meld = p.melds.find((m) => m.type === 'pon' && m.tiles[0].kind === kanOpt.kind);
      const tileIdx = p.hand.findIndex((t) => t.kind === kanOpt.kind);
      if (!meld || tileIdx < 0) return;
      consumeReserveForSeat(seatIdx);
      stopPhaseTimer();
      const [addedTile] = p.hand.splice(tileIdx, 1);
      p.hand = T.sortTiles(p.hand);
      p.drawnTileId = null;
      meld.type = 'kakan';
      meld.tiles.push(addedTile);
      cancelIppatsuOnCall();
      broadcastBanner(`${p.name} 가깡!`);
      Audio.playCall();
      if (!openReactionWindow(seatIdx, addedTile, true)) completeKanDraw(seatIdx);
    }
  }

  function completeKanDraw(seatIdx) {
    state.kanCount++;
    if (state.doraIndicators.length < 5) {
      state.doraIndicators.push(state.doraPool[state.doraIndicators.length]);
    }
    const rinshanTile = state.rinshanPool.pop() || state.liveWall.pop();
    if (!rinshanTile) { finishExhaustiveDraw(); return; }
    const p = state.players[seatIdx];
    p.hand.push(rinshanTile);
    p.drawnTileId = rinshanTile.id;
    state.isRinshan = true;
    enterDiscardPhase(seatIdx, false);
  }

  function handleDiscard(seatIdx, tileId, declareRiichi = false) {
    if (!state || state.phase !== 'DISCARD' || state.currentTurn !== seatIdx) return;
    const p = state.players[seatIdx];
    const idx = p.hand.findIndex((t) => t.id === tileId);
    if (idx < 0) return;
    const tile = p.hand[idx];

    const forbidden = new Set(p.forbiddenDiscardKinds || []);
    if (forbidden.has(tile.kind) && p.hand.some((t) => !forbidden.has(t.kind))) return;
    if (p.riichi && tile.id !== p.drawnTileId) return;

    consumeReserveForSeat(seatIdx);
    stopPhaseTimer();

    if (p.ippatsuTurnsLeft > 0) p.ippatsuTurnsLeft = 0;

    let declaredNow = false;
    if (declareRiichi) {
      const isMenzen = p.melds.every((m) => m.type === 'ankan');
      const rem = p.hand.filter((t) => t.id !== tile.id);
      if (isMenzen && !p.riichi && p.score >= 1000 && H.getTenpaiWaits(rem, p.melds.length).length > 0) {
        p.score -= 1000;
        state.riichiSticks++;
        p.riichi = true;
        p.doubleRiichi = p.turnCount === 1 && !state.anyCallOccurred;
        p.ippatsuTurnsLeft = 1;
        declaredNow = true;
        Audio.playRiichi();
        broadcastBanner(`🔥 ${p.name} 리치!`);
      }
    }

    const isTsumogiri = Boolean(p.drawnTileId && tile.id === p.drawnTileId);
    p.hand.splice(idx, 1);
    p.hand = T.sortTiles(p.hand);
    p.drawnTileId = null;
    p.forbiddenDiscardKinds = [];
    state.isRinshan = false;

    const discardEntry = { ...tile, isRiichiTile: declaredNow, isTsumogiri, wasCalled: false };
    p.discards.push(discardEntry);
    state.lastDiscard = { seat: seatIdx, tile: discardEntry, isChankan: false };
    if (!declaredNow) Audio.playDiscard();

    if (!openReactionWindow(seatIdx, discardEntry, false)) {
      if (state.liveWall.length === 0) finishExhaustiveDraw();
      else startTurnDraw((seatIdx + 1) % 4);
    }
  }

  function isPlayerDiscardFuriten(seatIdx, waits) {
    const riverKinds = new Set(state.players[seatIdx].discards.map((d) => d.kind));
    return waits.some((w) => riverKinds.has(w));
  }

  function openReactionWindow(discardSeat, tile, isChankan) {
    const optionsBySeat = {};
    let anyOption = false;

    for (let step = 1; step <= 3; step++) {
      const s = (discardSeat + step) % 4;
      const p = state.players[s];
      const opts = { ron: false, pon: false, kan: false, chii: [], discardKind: tile.kind };

      const waits = H.getTenpaiWaits(p.hand, p.melds.length);
      if (!isPlayerDiscardFuriten(s, waits) && !p.tempFuriten && !p.riichiFuriten) {
        const ctx = getWinContextBase(s, false, { isChankan });
        ctx.handTiles = [...p.hand, tile];
        ctx.winTile = tile;
        const evalRes = Y.evaluateWin(ctx);
        if (evalRes && evalRes.valid) { opts.ron = true; anyOption = true; }
      }

      if (!isChankan && !p.riichi && state.liveWall.length > 0) {
        const sameTiles = p.hand.filter((t) => t.kind === tile.kind);
        if (sameTiles.length >= 2) { opts.pon = true; anyOption = true; }
        if (sameTiles.length >= 3 && state.kanCount < 4) { opts.kan = true; anyOption = true; }
        if (step === 1 && T.isNumberKind(tile.kind)) {
          const pos = tile.kind % 9;
          const byKind = new Map();
          p.hand.forEach((t) => { if (!byKind.has(t.kind)) byKind.set(t.kind, t); });
          const tryPair = (k1, k2) => { if (byKind.has(k1) && byKind.has(k2)) opts.chii.push([byKind.get(k1), byKind.get(k2)]); };
          if (pos >= 2) tryPair(tile.kind - 2, tile.kind - 1);
          if (pos >= 1 && pos <= 7) tryPair(tile.kind - 1, tile.kind + 1);
          if (pos <= 6) tryPair(tile.kind + 1, tile.kind + 2);
          if (opts.chii.length > 0) anyOption = true;
        }
      }

      if (opts.ron || opts.pon || opts.kan || opts.chii.length > 0) optionsBySeat[s] = opts;
    }

    if (!anyOption) return false;

    state.phase = 'REACTION';
    state.lastDiscard = { seat: discardSeat, tile, isChankan };
    state.reactionPending = { discardSeat, tile, isChankan, optionsBySeat, decisions: {} };
    startPhaseTimer('REACTION', Object.keys(optionsBySeat).map(Number));
    syncAllClients();

    Object.keys(optionsBySeat).forEach((sKey) => {
      const s = Number(sKey);
      const p = state.players[s];
      if (p.isBot) {
        scheduleTask(() => {
          if (!state || state.phase !== 'REACTION' || !state.reactionPending || state.reactionPending.decisions[s]) return;
          const dec = AI.chooseReaction(p, optionsBySeat[s], state, s);
          handleReactionDecision(s, dec.action, dec);
        }, 380 + s * 60);
      }
    });
    return true;
  }

  function handleReactionDecision(seatIdx, action, payload = {}) {
    if (!state || state.phase !== 'REACTION' || !state.reactionPending) return;
    const rp = state.reactionPending;
    const opts = rp.optionsBySeat[seatIdx];
    if (!opts || rp.decisions[seatIdx]) return;

    let clean = { action: 'SKIP' };
    if (action === 'RON' && opts.ron) clean = { action: 'RON' };
    else if (action === 'KAN' && opts.kan) clean = { action: 'KAN' };
    else if (action === 'PON' && opts.pon) clean = { action: 'PON' };
    else if (action === 'CHII' && opts.chii.length > 0) {
      const ids = payload.comboIds || [];
      const found = opts.chii.find((c) => c[0].id === ids[0] && c[1].id === ids[1]) || opts.chii[0];
      clean = { action: 'CHII', combo: found };
    }
    rp.decisions[seatIdx] = clean;
    consumeReserveForSeat(seatIdx);

    if (!Object.keys(rp.optionsBySeat).every((k) => Boolean(rp.decisions[Number(k)]))) {
      syncAllClients();
      return;
    }
    resolveReactions();
  }

  function resolveReactions() {
    stopPhaseTimer();
    const rp = state.reactionPending;
    state.reactionPending = null;

    Object.entries(rp.optionsBySeat).forEach(([k, opts]) => {
      const s = Number(k);
      const dec = rp.decisions[s];
      if (opts.ron && (!dec || dec.action !== 'RON')) {
        state.players[s].tempFuriten = true;
        if (state.players[s].riichi) state.players[s].riichiFuriten = true;
      }
    });

    const ronSeats = [];
    for (let step = 1; step <= 3; step++) {
      const s = (rp.discardSeat + step) % 4;
      if (rp.decisions[s] && rp.decisions[s].action === 'RON') ronSeats.push(s);
    }
    if (ronSeats.length > 0) {
      resolveWin(ronSeats, false, rp.discardSeat, rp.tile, rp.isChankan);
      return;
    }

    let callSeat = -1;
    let callDec = null;
    for (let step = 1; step <= 3; step++) {
      const s = (rp.discardSeat + step) % 4;
      const dec = rp.decisions[s];
      if (dec && (dec.action === 'KAN' || dec.action === 'PON')) { callSeat = s; callDec = dec; break; }
    }
    if (callSeat < 0) {
      for (let step = 1; step <= 3; step++) {
        const s = (rp.discardSeat + step) % 4;
        const dec = rp.decisions[s];
        if (dec && dec.action === 'CHII') { callSeat = s; callDec = dec; break; }
      }
    }

    if (callSeat < 0) {
      if (rp.isChankan) completeKanDraw(rp.discardSeat);
      else if (state.liveWall.length === 0) finishExhaustiveDraw();
      else startTurnDraw((rp.discardSeat + 1) % 4);
      return;
    }

    executeCall(callSeat, callDec, rp.discardSeat, rp.tile);
  }

  function executeCall(callerSeat, dec, discardSeat, discardTile) {
    cancelIppatsuOnCall();
    const discarder = state.players[discardSeat];
    const lastD = discarder.discards[discarder.discards.length - 1];
    if (lastD && lastD.id === discardTile.id) lastD.wasCalled = true;

    const p = state.players[callerSeat];
    const relFrom = (discardSeat - callerSeat + 4) % 4;

    if (dec.action === 'KAN') {
      const taken = [];
      const rem = [];
      p.hand.forEach((t) => { if (t.kind === discardTile.kind && taken.length < 3) taken.push(t); else rem.push(t); });
      p.hand = T.sortTiles(rem);
      p.melds.push({ type: 'daiminkan', tiles: [discardTile, ...taken], calledFromRel: relFrom });
      broadcastBanner(`${p.name} 대명깡!`);
      Audio.playCall();
      completeKanDraw(callerSeat);
      return;
    }

    if (dec.action === 'PON') {
      const taken = [];
      const rem = [];
      p.hand.forEach((t) => { if (t.kind === discardTile.kind && taken.length < 2) taken.push(t); else rem.push(t); });
      p.hand = T.sortTiles(rem);
      p.melds.push({ type: 'pon', tiles: [discardTile, ...taken], calledFromRel: relFrom });
      p.forbiddenDiscardKinds = [discardTile.kind];
      p.tempFuriten = false;
      p.turnCount++;
      broadcastBanner(`${p.name} 퐁!`);
      Audio.playCall();
      enterDiscardPhase(callerSeat, true);
      return;
    }

    if (dec.action === 'CHII') {
      const cIds = new Set(dec.combo.map((t) => t.id));
      p.hand = T.sortTiles(p.hand.filter((t) => !cIds.has(t.id)));
      const meldTiles = [discardTile, ...dec.combo];
      p.melds.push({ type: 'chii', tiles: meldTiles, calledFromRel: relFrom });
      const sortedK = meldTiles.map((t) => t.kind).sort((a, b) => a - b);
      const forbid = [discardTile.kind];
      if (discardTile.kind === sortedK[0] && sortedK[2] % 9 < 8) forbid.push(sortedK[2] + 1);
      else if (discardTile.kind === sortedK[2] && sortedK[0] % 9 > 0) forbid.push(sortedK[0] - 1);
      p.forbiddenDiscardKinds = forbid;
      p.tempFuriten = false;
      p.turnCount++;
      broadcastBanner(`${p.name} 치!`);
      Audio.playCall();
      enterDiscardPhase(callerSeat, true);
    }
  }

  function handleTsumo(seatIdx) {
    if (!state || state.phase !== 'DISCARD' || state.currentTurn !== seatIdx) return;
    const p = state.players[seatIdx];
    const drawn = p.hand.find((t) => t.id === p.drawnTileId) || p.hand[p.hand.length - 1];
    if (!drawn) return;
    const ctx = getWinContextBase(seatIdx, true);
    ctx.handTiles = p.hand;
    ctx.winTile = drawn;
    const evalRes = Y.evaluateWin(ctx);
    if (!evalRes || !evalRes.valid) return;
    consumeReserveForSeat(seatIdx);
    stopPhaseTimer();
    resolveWin([seatIdx], true, seatIdx, drawn, false);
  }

  function resolveWin(winnerSeats, isTsumo, loserSeat, winTile, isChankan) {
    clearAllTimers();
    stopPhaseTimer();
    Audio.playWin();
    const beforeScores = state.players.map((p) => p.score);
    const winnerReports = [];
    let anyRiichiWinner = false;

    winnerSeats.forEach((wSeat, idx) => {
      const wp = state.players[wSeat];
      const ctx = getWinContextBase(wSeat, isTsumo, { isChankan });
      ctx.handTiles = isTsumo ? [...wp.hand] : [...wp.hand, winTile];
      ctx.winTile = winTile;
      const evalRes = Y.evaluateWin(ctx);
      if (!evalRes || !evalRes.valid) return;
      if (wp.riichi) anyRiichiWinner = true;

      const riichiBonus = idx === 0 ? state.riichiSticks * 1000 : 0;
      const totalEarned = evalRes.totalGain + riichiBonus;
      wp.score += totalEarned;

      if (isTsumo) {
        state.players.forEach((op, sIdx) => {
          if (sIdx === wSeat) return;
          const opIsDealer = sIdx === state.dealerIndex;
          const pay = wSeat === state.dealerIndex
            ? evalRes.payments.tsumoEachDealer
            : (opIsDealer ? evalRes.payments.tsumoEachDealer : evalRes.payments.tsumoEachNonDealer);
          op.score -= pay;
        });
      } else {
        state.players[loserSeat].score -= evalRes.payments.ronPay;
      }

      winnerReports.push({
        seat: wSeat,
        name: wp.name,
        isTsumo,
        loserName: isTsumo ? '' : state.players[loserSeat].name,
        tierLabel: evalRes.tierLabel,
        totalEarned,
        winningTiles: ctx.handTiles,
        melds: wp.melds,
        yakuList: evalRes.yakuList,
      });
    });

    state.riichiSticks = 0;
    const dealerWon = winnerSeats.includes(state.dealerIndex);
    const nextPreview = computeNextRoundMeta(dealerWon, false);

    state.phase = 'ROUND_RESULT';
    state.roundResult = {
      type: 'WIN',
      title: winnerReports.length > 1
        ? `🔥 다중 론 화료! (${winnerReports.map((w) => w.name).join(' · ')})`
        : `🔥 ${winnerReports[0].name} ${isTsumo ? '쯔모' : '론'} 화료!`,
      winners: winnerReports,
      doraIndicators: state.doraIndicators,
      uraIndicatorsUsed: anyRiichiWinner ? state.uraPool.slice(0, state.doraIndicators.length) : [],
      playerDeltas: state.players.map((p, i) => ({
        name: p.name,
        delta: p.score - beforeScores[i],
        scoreAfter: p.score,
        note: '',
      })),
      dealerContinues: dealerWon,
      isMatchEnd: nextPreview.isMatchEnd,
    };
    syncAllClients();
  }

  function finishExhaustiveDraw() {
    clearAllTimers();
    stopPhaseTimer();
    const beforeScores = state.players.map((p) => p.score);
    const notes = ['', '', '', ''];
    const tenpaiSeats = [];
    const notenSeats = [];

    state.players.forEach((p, idx) => {
      if (H.getTenpaiWaits(p.hand, p.melds.length).length > 0) tenpaiSeats.push(idx);
      else notenSeats.push(idx);
    });

    if (tenpaiSeats.length > 0 && notenSeats.length > 0) {
      const gain = Math.floor(3000 / tenpaiSeats.length);
      const loss = Math.floor(3000 / notenSeats.length);
      tenpaiSeats.forEach((s) => { state.players[s].score += gain; notes[s] = '텐파이'; });
      notenSeats.forEach((s) => { state.players[s].score -= loss; notes[s] = '노텐'; });
    } else {
      tenpaiSeats.forEach((s) => { notes[s] = '텐파이'; });
      notenSeats.forEach((s) => { notes[s] = '노텐'; });
    }

    const dealerContinues = tenpaiSeats.includes(state.dealerIndex);
    const nextPreview = computeNextRoundMeta(dealerContinues, true);

    state.phase = 'ROUND_RESULT';
    state.roundResult = {
      type: 'DRAW',
      title: '⚖️ 유국 (패산 소진)',
      drawSummary: tenpaiSeats.length === 0
        ? '전원 노텐으로 점수 변동이 없습니다.'
        : notenSeats.length === 0
          ? '전원 텐파이로 점수 변동이 없습니다.'
          : `텐파이: ${tenpaiSeats.map((s) => state.players[s].name).join(', ')}`,
      winners: [],
      doraIndicators: state.doraIndicators,
      uraIndicatorsUsed: [],
      playerDeltas: state.players.map((p, i) => ({
        name: p.name,
        delta: p.score - beforeScores[i],
        scoreAfter: p.score,
        note: notes[i],
      })),
      dealerContinues,
      isMatchEnd: nextPreview.isMatchEnd,
    };
    syncAllClients();
  }

  function computeNextRoundMeta(dealerStays, isDraw) {
    const maxRounds = C.MATCH_LENGTHS[state.matchLength].maxRounds;
    if (dealerStays) {
      return {
        dealerIndex: state.dealerIndex,
        roundWind: state.roundWind,
        roundNum: state.roundNum,
        overallRoundIdx: state.overallRoundIdx,
        honba: state.honba + 1,
        isMatchEnd: false,
      };
    }
    const nextOverall = state.overallRoundIdx + 1;
    if (nextOverall > maxRounds) return { isMatchEnd: true };
    return {
      dealerIndex: (state.dealerIndex + 1) % 4,
      roundWind: nextOverall > 4 ? 1 : 0,
      roundNum: ((nextOverall - 1) % 4) + 1,
      overallRoundIdx: nextOverall,
      honba: isDraw ? state.honba + 1 : 0,
      isMatchEnd: false,
    };
  }

  function handleNextAfterRoundResult() {
    if (!state || state.phase !== 'ROUND_RESULT' || !state.roundResult) return;
    const rr = state.roundResult;
    const next = computeNextRoundMeta(Boolean(rr.dealerContinues), rr.type === 'DRAW');
    if (next.isMatchEnd) { finishMatch(); return; }

    state.dealerIndex = next.dealerIndex;
    state.roundWind = next.roundWind;
    state.roundNum = next.roundNum;
    state.overallRoundIdx = next.overallRoundIdx;
    state.honba = next.honba;
    startRound();
  }

  function finishMatch() {
    clearAllTimers();
    stopPhaseTimer();
    state.phase = 'GAME_OVER';
    syncAllClients();
    showFinalSettlement(state.players, mySeat);
  }

  function showFinalSettlement(players, selfSeat) {
    const sorted = [...players].sort((a, b) => b.score - a.score);
    const me = players[selfSeat];
    const isFirst = sorted[0].name === me.name && sorted[0].score === me.score;
    const { bestScore, isNewBest } = saveMatchStats(me.score, isFirst);
    $('modal-result').classList.add('hidden');
    UI.renderGameOver(players, selfSeat, bestScore, isNewBest);
  }

  function buildClientView(targetSeat) {
    const targetPlayer = state.players[targetSeat];
    const isMyTurnDiscard = state.phase === 'DISCARD' && state.currentTurn === targetSeat;
    const shouldCheckIdleWaits = !isMyTurnDiscard && (state.phase === 'DISCARD' || state.phase === 'REACTION');
    const myWaits = shouldCheckIdleWaits ? H.getTenpaiWaits(targetPlayer.hand, targetPlayer.melds.length) : [];
    const myFuriten = myWaits.length > 0 && (
      targetPlayer.tempFuriten || targetPlayer.riichiFuriten || isPlayerDiscardFuriten(targetSeat, myWaits)
    );

    let myActions = {};
    if (isMyTurnDiscard && state.selfActions) {
      myActions = state.selfActions;
    } else if (state.phase === 'REACTION' && state.reactionPending && !state.reactionPending.decisions[targetSeat]) {
      const opt = state.reactionPending.optionsBySeat[targetSeat];
      if (opt) myActions = { ron: opt.ron, pon: opt.pon, kan: opt.kan, chii: opt.chii, canSkip: true };
    }

    const projectedPlayers = state.players.map((p, idx) => ({
      seat: p.seat,
      name: p.name,
      isBot: p.isBot,
      score: p.score,
      melds: p.melds,
      discards: p.discards,
      riichi: p.riichi,
      handCount: p.hand.length,
      hand: (idx === targetSeat || state.phase === 'ROUND_RESULT' || state.phase === 'GAME_OVER') ? p.hand : null,
      drawnTileId: idx === targetSeat ? p.drawnTileId : null,
      forbiddenDiscardKinds: idx === targetSeat ? p.forbiddenDiscardKinds : [],
    }));

    let myTimer = null;
    if (
      state.timerConfig &&
      state.timerConfig.enabled &&
      activeTurnTimer &&
      activeTurnTimer.seats.includes(targetSeat)
    ) {
      const now = turnTimerPausedAt || Date.now();
      myTimer = {
        enabled: true,
        turnMs: activeTurnTimer.turnMs,
        reserveMs: activeTurnTimer.reserveAtStartBySeat[targetSeat] ?? targetPlayer.reserveMs ?? 0,
        maxReserveMs: state.timerConfig.reserveSec * 1000,
        elapsedMs: Math.max(0, now - activeTurnTimer.startedAt),
      };
    }

    return {
      mySeat: targetSeat,
      matchLength: state.matchLength,
      roundWind: state.roundWind,
      roundNum: state.roundNum,
      dealerIndex: state.dealerIndex,
      honba: state.honba,
      riichiSticks: state.riichiSticks,
      remainingWall: state.liveWall.length,
      doraIndicators: state.doraIndicators,
      phase: state.phase,
      currentTurn: state.currentTurn,
      lastDiscardTileId: state.lastDiscard && state.lastDiscard.tile ? state.lastDiscard.tile.id : null,
      players: projectedPlayers,
      myWaits,
      myFuriten,
      myActions,
      myTimer,
      roundResult: (state.phase === 'ROUND_RESULT' && state.roundResult)
        ? { ...state.roundResult, isHostOrSingle: mode === 'single' || mode === 'online_host' }
        : null,
    };
  }

  function syncAllClients() {
    if (!state) return;
    latestClientView = buildClientView(mySeat);
    UI.renderGame(latestClientView);
    if (mode === 'online_host') {
      state.players.forEach((p, idx) => {
        if (idx !== mySeat && !p.isBot && p.peerId) {
          Net.send({ type: 'STATE_SYNC', view: buildClientView(idx) }, p.peerId);
        }
      });
    }
  }

  function broadcastBanner(text) {
    UI.showCallBanner(text);
    if (mode === 'online_host') Net.send({ type: 'CALL_BANNER', text });
  }

  function dispatchAction(type, payload = {}) {
    if (mode === 'online_guest') {
      Net.send({ type: 'ACTION', actionType: type, payload });
      return;
    }
    executeSeatAction(mySeat, type, payload);
  }

  function executeSeatAction(seatIdx, type, payload = {}) {
    if (!state) return;
    if (type === 'DISCARD') handleDiscard(seatIdx, payload.tileId, Boolean(payload.declareRiichi));
    else if (type === 'TSUMO') handleTsumo(seatIdx);
    else if (type === 'SELF_KAN') handleSelfKan(seatIdx, payload);
    else if (['RON', 'PON', 'KAN', 'CHII', 'SKIP'].includes(type)) handleReactionDecision(seatIdx, type, payload);
    else if (type === 'NEXT_ROUND' && seatIdx === mySeat) handleNextAfterRoundResult();
  }

  function getDiscardPreviewWaits(tileId) {
    if (!latestClientView) return null;
    const me = latestClientView.players[latestClientView.mySeat];
    if (!me || !me.hand) return null;
    const remaining = me.hand.filter((t) => t.id !== tileId);
    const waits = H.getTenpaiWaits(remaining, me.melds.length);
    if (waits.length === 0) return null;
    const riverKinds = new Set(me.discards.map((d) => d.kind));
    return { waits, isFuriten: waits.some((w) => riverKinds.has(w)) };
  }

  function getPlayerNickname() {
    return ($('input-nickname').value || '').trim().slice(0, 12) || '플레이어';
  }

  function showGameScreen(isOnline) {
    $('overlay-start').classList.add('hidden');
    $('overlay-lobby').classList.add('hidden');
    $('overlay-gameover').classList.add('hidden');
    $('overlay-pause').classList.add('hidden');
    $('game-screen').classList.remove('hidden');
    const netBadge = $('hud-net-badge');
    if (isOnline) {
      netBadge.textContent = `🌐 ${Net.getRoomCode()}`;
      netBadge.classList.remove('hidden');
      $('btn-restart-pause').classList.add('hidden');
    } else {
      netBadge.classList.add('hidden');
      $('btn-restart-pause').classList.remove('hidden');
    }
    UI.clearSelection();
  }

  function startSingleMatch() {
    clearAllTimers();
    stopPhaseTimer();
    Net.leave();
    mode = 'single';
    mySeat = 0;
    paused = false;
    const timerConfig = parseTimerConfig(
      $('single-timer-preset').value,
      $('single-reserve-sec').value,
      $('single-turn-sec').value
    );
    state = createInitialState(
      [
        { name: getPlayerNickname(), isBot: false },
        { name: 'AI 하가', isBot: true },
        { name: 'AI 대면', isBot: true },
        { name: 'AI 상가', isBot: true },
      ],
      $('single-match-length').value,
      timerConfig
    );
    showGameScreen(false);
    startRound();
  }

  function broadcastLobby() {
    if (mode === 'online_host') {
      UI.renderLobby(lobbyState, true);
      Net.send({ type: 'LOBBY_STATE', lobbyState });
    }
  }

  async function handleCreateRoom() {
    const nick = getPlayerNickname();
    try {
      const info = await Net.createRoom(nick);
      mode = 'online_host';
      mySeat = 0;
      const initRes = parseInt($('single-reserve-sec').value, 10);
      const initTurn = parseInt($('single-turn-sec').value, 10);
      lobbyState = {
        roomCode: info.roomCode,
        matchLength: $('single-match-length').value,
        timerPreset: $('single-timer-preset').value,
        reserveSec: Number.isFinite(initRes) ? Math.max(0, Math.min(300, initRes)) : 20,
        turnSec: Number.isFinite(initTurn) ? Math.max(1, Math.min(60, initTurn)) : 5,
        seats: [
          { name: nick, peerId: info.peerId, isBot: false },
          { name: 'AI 1', peerId: null, isBot: true },
          { name: 'AI 2', peerId: null, isBot: true },
          { name: 'AI 3', peerId: null, isBot: true },
        ],
      };
      $('overlay-start').classList.add('hidden');
      $('overlay-lobby').classList.remove('hidden');
      broadcastLobby();
    } catch (err) {
      UI.showToast(err.message || '방 생성에 실패했습니다.');
    }
  }

  async function handleJoinRoom() {
    try {
      await Net.joinRoom($('input-room-code').value, getPlayerNickname());
      mode = 'online_guest';
      $('overlay-start').classList.add('hidden');
      $('overlay-lobby').classList.remove('hidden');
    } catch (err) {
      UI.showToast(err.message || '방 참가에 실패했습니다.');
    }
  }

  function startOnlineMatchAsHost() {
    if (mode !== 'online_host') return;
    clearAllTimers();
    stopPhaseTimer();
    paused = false;
    mySeat = 0;
    const timerConfig = parseTimerConfig(lobbyState.timerPreset, lobbyState.reserveSec, lobbyState.turnSec);
    state = createInitialState(lobbyState.seats, lobbyState.matchLength, timerConfig);
    state.players.forEach((p, idx) => {
      if (idx !== 0 && !p.isBot && p.peerId) Net.send({ type: 'MATCH_START', seat: idx }, p.peerId);
    });
    showGameScreen(true);
    startRound();
  }

  function exitToTitle() {
    clearAllTimers();
    stopPhaseTimer();
    Net.leave();
    mode = 'idle';
    paused = false;
    state = null;
    latestClientView = null;
    UI.clearSelection();
    ['game-screen', 'overlay-lobby', 'overlay-pause', 'overlay-gameover', 'modal-result', 'modal-rules'].forEach((id) => {
      $(id).classList.add('hidden');
    });
    $('overlay-start').classList.remove('hidden');
  }

  function openPauseMenu(autoTriggered = false) {
    if ($('game-screen').classList.contains('hidden')) return;
    const isOnline = mode === 'online_host' || mode === 'online_guest';
    if (autoTriggered && isOnline) return;
    if (!isOnline) {
      paused = true;
      clearAllTimers();
      pausePhaseTimer();
      UI.setTimerPaused(true);
      $('pause-title').textContent = '일시정지';
      $('pause-subtitle').textContent = '잠시 휴식 후 대국을 계속할 수 있습니다.';
    } else {
      $('pause-title').textContent = '온라인 대국 메뉴';
      $('pause-subtitle').textContent = '온라인 대국은 메뉴를 열어도 계속 진행됩니다.';
    }
    $('overlay-pause').classList.remove('hidden');
  }

  function resumeFromPause() {
    $('overlay-pause').classList.add('hidden');
    if (mode === 'single' && paused) {
      paused = false;
      resumePhaseTimer();
      UI.setTimerPaused(false);
      if (state) {
        if (state.phase === 'DISCARD') {
          const curP = state.players[state.currentTurn];
          if (curP.isBot || curP.riichi) enterDiscardPhase(state.currentTurn, false);
        } else if (state.phase === 'REACTION' && state.reactionPending) {
          Object.keys(state.reactionPending.optionsBySeat).forEach((k) => {
            const s = Number(k);
            if (state.players[s].isBot && !state.reactionPending.decisions[s]) {
              scheduleTask(() => {
                if (!state || state.phase !== 'REACTION' || !state.reactionPending) return;
                const dec = AI.chooseReaction(state.players[s], state.reactionPending.optionsBySeat[s], state, s);
                handleReactionDecision(s, dec.action, dec);
              }, 300);
            }
          });
        }
      }
    }
  }

  Net.onMessage((msg, senderPeerId) => {
    if (!msg || !msg.type) return;
    if (mode === 'online_host') {
      if (msg.type === 'PEER_JOINED' || msg.type === 'HELLO') {
        const existingIdx = lobbyState.seats.findIndex((s) => s.peerId === senderPeerId);
        const nick = String(msg.nickname || '게스트').slice(0, 12);
        if (existingIdx >= 0) lobbyState.seats[existingIdx].name = nick;
        else if (msg.type === 'PEER_JOINED') {
          const botIdx = lobbyState.seats.findIndex((s) => s.isBot);
          if (botIdx >= 0) lobbyState.seats[botIdx] = { name: nick, peerId: senderPeerId, isBot: false };
        }
        broadcastLobby();
      } else if (msg.type === 'PEER_LEFT') {
        if (state) {
          const p = state.players.find((pl) => pl.peerId === senderPeerId);
          if (p) {
            p.isBot = true;
            p.peerId = null;
            p.name = `${p.name} (AI)`;
            UI.showToast(`${p.name} 전환됨 (연결 종료)`);
            if (state.phase === 'DISCARD' && state.currentTurn === p.seat) enterDiscardPhase(p.seat, false);
            else if (state.phase === 'REACTION' && state.reactionPending && state.reactionPending.optionsBySeat[p.seat]) {
              handleReactionDecision(p.seat, 'SKIP');
            }
            syncAllClients();
          }
        } else {
          const idx = lobbyState.seats.findIndex((s) => s.peerId === senderPeerId);
          if (idx > 0) { lobbyState.seats[idx] = { name: `AI ${idx}`, peerId: null, isBot: true }; broadcastLobby(); }
        }
      } else if (msg.type === 'ACTION' && state) {
        const senderPlayer = state.players.find((pl) => pl.peerId === senderPeerId);
        if (senderPlayer) executeSeatAction(senderPlayer.seat, msg.actionType, msg.payload || {});
      }
      return;
    }

    if (mode === 'online_guest') {
      if (msg.type === 'LOBBY_STATE') { lobbyState = msg.lobbyState; UI.renderLobby(lobbyState, false); }
      else if (msg.type === 'MATCH_START') { mySeat = msg.seat; showGameScreen(true); }
      else if (msg.type === 'STATE_SYNC') {
        latestClientView = msg.view;
        mySeat = msg.view.mySeat;
        if (msg.view.phase === 'GAME_OVER') showFinalSettlement(msg.view.players, mySeat);
        else UI.renderGame(latestClientView);
      } else if (msg.type === 'CALL_BANNER') {
        UI.showCallBanner(msg.text);
        if (String(msg.text || '').includes('리치')) Audio.playRiichi();
        else Audio.playCall();
      } else if (msg.type === 'ROOM_FULL') { UI.showToast('방이 가득 찼습니다.'); exitToTitle(); }
      else if (msg.type === 'HOST_DISCONNECTED') { UI.showToast('방장과의 연결이 끊어졌습니다.'); exitToTitle(); }
    }
  });

  function init() {
    refreshStartStats();
    UI.setCallbacks({
      getDiscardPreviewWaits,
      onDiscardTile: (tileId, declareRiichi) => dispatchAction('DISCARD', { tileId, declareRiichi }),
      onAction: (actionType, payload) => dispatchAction(actionType, payload),
    });

    document.querySelectorAll('.mode-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.mode-tab').forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        const target = tab.dataset.modeTab;
        $('panel-single').classList.toggle('hidden', target !== 'single');
        $('panel-online').classList.toggle('hidden', target !== 'online');
      });
    });

    $('btn-start-single').addEventListener('click', startSingleMatch);
    $('btn-create-room').addEventListener('click', handleCreateRoom);
    $('btn-join-room').addEventListener('click', handleJoinRoom);
    $('single-timer-preset').addEventListener('change', (e) => {
      $('single-custom-timer-wrap').classList.toggle('hidden', e.target.value !== 'custom');
    });

    $('lobby-match-length').addEventListener('change', (e) => {
      if (mode === 'online_host') { lobbyState.matchLength = e.target.value; broadcastLobby(); }
    });
    $('lobby-timer-preset').addEventListener('change', (e) => {
      if (mode === 'online_host') { lobbyState.timerPreset = e.target.value; broadcastLobby(); }
    });
    $('lobby-reserve-sec').addEventListener('change', (e) => {
      if (mode === 'online_host') {
        const v = Number(e.target.value);
        lobbyState.reserveSec = Number.isFinite(v) ? Math.max(0, Math.min(300, Math.round(v))) : 20;
        broadcastLobby();
      }
    });
    $('lobby-turn-sec').addEventListener('change', (e) => {
      if (mode === 'online_host') {
        const v = Number(e.target.value);
        lobbyState.turnSec = Number.isFinite(v) ? Math.max(1, Math.min(60, Math.round(v))) : 5;
        broadcastLobby();
      }
    });
    $('btn-lobby-start').addEventListener('click', startOnlineMatchAsHost);
    $('btn-lobby-leave').addEventListener('click', exitToTitle);
    $('btn-copy-code').addEventListener('click', () => {
      navigator.clipboard?.writeText(Net.getRoomCode()).then(() => UI.showToast('방 코드가 복사되었습니다!'));
    });
    $('btn-copy-invite').addEventListener('click', () => {
      navigator.clipboard?.writeText(Net.getInviteUrl()).then(() => UI.showToast('초대 링크가 복사되었습니다!'));
    });
    $('btn-res-next').addEventListener('click', () => dispatchAction('NEXT_ROUND'));
    $('btn-rules').addEventListener('click', () => $('modal-rules').classList.remove('hidden'));
    $('btn-rules-close').addEventListener('click', () => $('modal-rules').classList.add('hidden'));

    const TILE_NUM_KEY = 'classic_riichi_tile_num_v1';
    let showTileNums = true;
    try {
      const saved = localStorage.getItem(TILE_NUM_KEY);
      if (saved !== null) showTileNums = saved === '1';
    } catch { /* noop */ }

    const applyTileNumsPref = (enabled) => {
      showTileNums = Boolean(enabled);
      document.body.classList.toggle('show-tile-nums', showTileNums);
      $('chk-tile-nums').checked = showTileNums;
      const btn = $('btn-tile-nums');
      btn.classList.toggle('active', showTileNums);
      btn.textContent = showTileNums ? '🔢 표기 ON' : '🔢 표기';
      try { localStorage.setItem(TILE_NUM_KEY, showTileNums ? '1' : '0'); } catch { /* noop */ }
    };
    applyTileNumsPref(showTileNums);
    $('chk-tile-nums').addEventListener('change', (e) => applyTileNumsPref(e.target.checked));
    $('btn-tile-nums').addEventListener('click', () => { applyTileNumsPref(!showTileNums); Audio.playClick(); });

    const updateMuteIcon = () => { $('btn-mute').textContent = Audio.isMuted() ? '🔇' : '🔊'; };
    updateMuteIcon();
    $('btn-mute').addEventListener('click', () => { Audio.toggleMute(); updateMuteIcon(); });

    $('btn-pause').addEventListener('click', () => openPauseMenu(false));
    $('btn-resume').addEventListener('click', resumeFromPause);
    $('btn-restart-pause').addEventListener('click', () => { if (mode === 'single') startSingleMatch(); });
    $('btn-exit-match').addEventListener('click', exitToTitle);
    $('btn-play-again').addEventListener('click', () => { if (mode === 'single') startSingleMatch(); else exitToTitle(); });
    $('btn-gameover-home').addEventListener('click', exitToTitle);

    window.addEventListener('keydown', (e) => {
      const inGame = !$('game-screen').classList.contains('hidden');
      if (e.key === 'Alt' && inGame) { e.preventDefault(); return; }
      if (!inGame) return;
      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
        if (!$('overlay-pause').classList.contains('hidden')) resumeFromPause();
        else openPauseMenu(false);
        return;
      }
      if (paused || !latestClientView) return;
      if (e.key === 'Enter') {
        const selId = UI.getSelectedTileId();
        if (selId && latestClientView.phase === 'DISCARD' && latestClientView.currentTurn === latestClientView.mySeat) {
          const rMode = UI.getRiichiSelectMode();
          UI.clearSelection();
          dispatchAction('DISCARD', { tileId: selId, declareRiichi: rMode });
        }
      } else if (e.key === ' ') {
        e.preventDefault();
        const acts = latestClientView.myActions || {};
        if (acts.ron) dispatchAction('RON');
        else if (acts.tsumo) dispatchAction('TSUMO');
        else if (latestClientView.phase === 'ROUND_RESULT' && latestClientView.roundResult?.isHostOrSingle) {
          dispatchAction('NEXT_ROUND');
        }
      } else if ((e.key === 'r' || e.key === 'R') && latestClientView.myActions?.canRiichi) {
        UI.toggleRiichiMode();
        UI.renderGame(latestClientView);
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.key === 'Alt' && !$('game-screen').classList.contains('hidden')) e.preventDefault();
    });

    window.addEventListener('blur', () => openPauseMenu(true));
    document.addEventListener('visibilitychange', () => { if (document.hidden) openPauseMenu(true); });
    window.addEventListener('pagehide', () => openPauseMenu(true));

    document.addEventListener('touchmove', (e) => {
      if (!$('game-screen').classList.contains('hidden')) {
        if (!e.target.closest('.modal-card, .self-rack-row')) e.preventDefault();
      }
    }, { passive: false });

    try {
      const roomParam = new URLSearchParams(window.location.search).get('room');
      if (roomParam) {
        $('input-room-code').value = roomParam.toUpperCase();
        document.querySelector('[data-mode-tab="online"]')?.click();
      }
    } catch { /* noop */ }
  }

  init();
})();
