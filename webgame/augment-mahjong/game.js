(() => {
  'use strict';

  const C = window.MjConstants;
  const T = window.MjTiles;
  const A = window.MjAugments;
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

  // Online Lobby state (host authoritative)
  let lobbyState = {
    roomCode: '',
    matchLength: 'dongfeng',
    tableRule: 'standard',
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

  // Authoritative game state (used by single & online_host)
  let state = null;
  let scheduledTimers = [];
  let wildTileSeq = 5000;

  // Authoritative n+n time-bank timer
  let activeTurnTimer = null;
  let turnTimerIntervalId = null;
  let turnTimerPausedAt = null;

  // ---------- Timers & Pause Helpers ----------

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
    while (scheduledTimers.length > 0) {
      clearTimeout(scheduledTimers.pop());
    }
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
      if (drawn && !T.isWild(drawn)) {
        const hasNonForbidden = p.hand.some((t) => !T.isWild(t) && !forbidden.has(t.kind));
        if (!forbidden.has(drawn.kind) || !hasNonForbidden) return drawn.id;
      }
    }
    for (let i = p.hand.length - 1; i >= 0; i--) {
      const t = p.hand[i];
      if (!T.isWild(t) && !forbidden.has(t.kind)) return t.id;
    }
    for (let i = p.hand.length - 1; i >= 0; i--) {
      if (!T.isWild(p.hand[i])) return p.hand[i].id;
    }
    return null;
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
          if (tileId != null) handleDiscard(s, tileId, null);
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

  // ---------- Local Stats ----------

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
      localStorage.setItem(C.STATS_KEY, JSON.stringify({
        wins: cur.wins + (wonFirst ? 1 : 0),
        games: cur.games + 1,
      }));
    } catch { /* noop */ }
    refreshStartStats();
    return { bestScore: nextBest, isNewBest };
  }

  function refreshStartStats() {
    const { best, wins, games } = loadStats();
    $('start-best-score').textContent = best.toLocaleString();
    $('start-win-record').textContent = games > 0 ? `${games}전 ${wins}승` : '첫 대국 대기';
  }

  // ---------- State Initialization ----------

  function createInitialState(seatConfigs, matchLength, tableRule, timerConfig) {
    const tCfg = timerConfig || { enabled: true, reserveSec: 20, turnSec: 5 };
    return {
      matchLength,
      tableRule,
      timerConfig: tCfg,
      roundWind: 0,
      roundNum: 1,
      overallRoundIdx: 1,
      dealerIndex: 0,
      honba: 0,
      riichiSticks: 0,
      draftedRounds: [],
      previousDraftTiers: [],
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
      rerolledGraveyard: [],
      lastDiscard: null, // { seat, tile, isChankan }
      reactionPending: null, // { discardSeat, tile, isChankan, optionsBySeat, decisions }
      draftState: null,
      exchangeState: null,
      roundResult: null,
      surajijeonWinners: [],
      players: seatConfigs.map((cfg, idx) => ({
        seat: idx,
        name: cfg.name || `플레이어 ${idx + 1}`,
        peerId: cfg.peerId || null,
        isBot: Boolean(cfg.isBot),
        score: C.START_POINTS,
        reserveMs: tCfg.enabled ? tCfg.reserveSec * 1000 : 0,
        augments: [],
        usedHonorLoverBonus: false,
        hand: [],
        drawnTileId: null,
        melds: [],
        discards: [],
        riichi: false,
        openRiichi: false,
        doubleRiichi: false,
        riichiTurn: 99,
        ippatsuTurnsLeft: 0,
        turnCount: 0,
        tempFuriten: false,
        riichiFuriten: false,
        forbiddenDiscardKinds: [],
        rerollsLeft: 0,
        hasWonRound: false,
        knownWaits: [],
      })),
    };
  }

  // ---------- Augment Draft Phase ----------

  function maybeStartDraftOrRound() {
    clearAllTimers();
    stopPhaseTimer();
    const rIdx = state.overallRoundIdx;
    if (C.AUGMENT_DRAFT_ROUNDS.includes(rIdx) && !state.draftedRounds.includes(rIdx)) {
      startAugmentDraft(rIdx);
      return;
    }
    startRound();
  }

  function startAugmentDraft(step) {
    const tier = A.rollRoundTier(step, state.previousDraftTiers);
    state.previousDraftTiers.push(tier);
    state.phase = 'AUGMENT_DRAFT';
    state.draftState = {
      step,
      tier,
      choicesBySeat: {},
      rerollUsedBySeat: {},
      pickedBySeat: {},
    };

    state.players.forEach((p, idx) => {
      state.draftState.choicesBySeat[idx] = A.sampleChoices(tier, p.augments, [], 3);
      state.draftState.rerollUsedBySeat[idx] = false;
      state.draftState.pickedBySeat[idx] = null;
    });

    syncAllClients();

    // Schedule bots
    state.players.forEach((p, idx) => {
      if (p.isBot) {
        scheduleTask(() => {
          if (!state || state.phase !== 'AUGMENT_DRAFT') return;
          const pick = AI.pickAugment(state.draftState.choicesBySeat[idx], p);
          handlePickAugment(idx, pick);
        }, 450 + idx * 140);
      }
    });
  }

  function handleRerollAugment(seatIdx) {
    if (!state || state.phase !== 'AUGMENT_DRAFT' || !state.draftState) return;
    const ds = state.draftState;
    if (ds.pickedBySeat[seatIdx] || ds.rerollUsedBySeat[seatIdx]) return;

    const p = state.players[seatIdx];
    const currentChoices = ds.choicesBySeat[seatIdx] || [];
    ds.choicesBySeat[seatIdx] = A.sampleChoices(ds.tier, p.augments, currentChoices, 3);
    ds.rerollUsedBySeat[seatIdx] = true;
    if (seatIdx === mySeat) Audio.playReroll();
    syncAllClients();
  }

  function handlePickAugment(seatIdx, augId) {
    if (!state || state.phase !== 'AUGMENT_DRAFT' || !state.draftState) return;
    const ds = state.draftState;
    if (ds.pickedBySeat[seatIdx]) return;
    const choices = ds.choicesBySeat[seatIdx] || [];
    if (!choices.includes(augId)) return;

    ds.pickedBySeat[seatIdx] = augId;
    if (seatIdx === mySeat) Audio.playAugment();

    const allDone = state.players.every((_, i) => Boolean(ds.pickedBySeat[i]));
    if (!allDone) {
      syncAllClients();
      return;
    }

    // Apply all picked augments
    state.players.forEach((p, i) => {
      p.augments.push(ds.pickedBySeat[i]);
    });
    state.draftedRounds.push(ds.step);
    state.draftState = null;
    startRound();
  }

  // ---------- Round Setup & Exchange Phase ----------

  function swapHandTileWithWall(hand, handIdx, wallIdx) {
    const oldTile = hand[handIdx];
    const newTile = state.liveWall[wallIdx];
    hand[handIdx] = newTile;
    state.liveWall[wallIdx] = oldTile;
  }

  function applyHonorPairDeal(p, seatIdx) {
    const seatWindKind = 27 + ((seatIdx - state.dealerIndex + 4) % 4);
    const roundWindKind = 27 + state.roundWind;
    const poolKinds = [31, 32, 33, seatWindKind, roundWindKind];
    T.shuffleArray(poolKinds);

    // Prefer an honor already held in hand so pairs/triplets form easily
    poolKinds.sort((a, b) => {
      const ca = p.hand.filter((t) => t.kind === a).length;
      const cb = p.hand.filter((t) => t.kind === b).length;
      return cb - ca;
    });

    const targetK = poolKinds.find((k) => {
      const inH = p.hand.filter((t) => t.kind === k).length;
      const inW = state.liveWall.filter((t) => t.kind === k).length;
      return inH + inW >= 2 && inW >= 1;
    });
    if (targetK === undefined) return;

    const wantTotal = Math.random() < 0.35 ? 3 : 2;
    let curInHand = p.hand.filter((t) => t.kind === targetK).length;

    while (curInHand < wantTotal) {
      const wIdx = state.liveWall.findIndex((t) => t.kind === targetK);
      const hIdx = p.hand.findIndex((t) => !T.isWild(t) && t.kind !== targetK && !T.isDragonKind(t.kind));
      const fallbackIdx = hIdx >= 0 ? hIdx : p.hand.findIndex((t) => !T.isWild(t) && t.kind !== targetK);
      if (wIdx < 0 || fallbackIdx < 0) break;
      swapHandTileWithWall(p.hand, fallbackIdx, wIdx);
      curInHand++;
    }
    T.shuffleArray(state.liveWall);
  }

  function applyYakumanStarterDeal(p) {
    const yaochuSet = new Set();
    let dragonWindScore = 0;
    const suitCounts = [0, 0, 0];
    p.hand.forEach((t) => {
      if (T.isYaochuKind(t.kind)) yaochuSet.add(t.kind);
      if (T.isDragonKind(t.kind)) dragonWindScore += 1.6;
      else if (T.isWindKind(t.kind)) dragonWindScore += 0.9;
      if (T.isNumberKind(t.kind)) suitCounts[T.getSuitIndex(t.kind)]++;
    });

    let bestSuit = 0;
    if (suitCounts[1] > suitCounts[bestSuit]) bestSuit = 1;
    if (suitCounts[2] > suitCounts[bestSuit]) bestSuit = 2;

    const kokushiScore = yaochuSet.size * 1.15;
    const suitScore = suitCounts[bestSuit];

    let swapsLeft = 5;
    if (kokushiScore >= suitScore && kokushiScore >= dragonWindScore) {
      // Kokushi theme: gather missing distinct yaochu tiles
      const missingYaochu = T.YAOCHU_KINDS.filter((yk) => !yaochuSet.has(yk));
      T.shuffleArray(missingYaochu);
      for (const yk of missingYaochu) {
        if (swapsLeft <= 0) break;
        const wIdx = state.liveWall.findIndex((t) => t.kind === yk);
        if (wIdx < 0) continue;
        // Prefer replacing non-yaochu first, else duplicate yaochu beyond 1
        let hIdx = p.hand.findIndex((t) => !T.isWild(t) && !T.isYaochuKind(t.kind));
        if (hIdx < 0) {
          const seen = new Set();
          hIdx = p.hand.findIndex((t) => {
            if (T.isWild(t)) return false;
            if (seen.has(t.kind)) return true;
            seen.add(t.kind);
            return false;
          });
        }
        if (hIdx < 0) break;
        swapHandTileWithWall(p.hand, hIdx, wIdx);
        swapsLeft--;
      }
    } else if (dragonWindScore >= suitScore) {
      // Daisangen / Tsuuiisou theme: prioritize Dragons then Winds
      const targets = [31, 32, 33, 27, 28, 29, 30];
      for (const hk of targets) {
        while (swapsLeft > 0) {
          const wIdx = state.liveWall.findIndex((t) => t.kind === hk);
          const hIdx = p.hand.findIndex((t) => !T.isWild(t) && !T.isHonorKind(t.kind));
          if (wIdx < 0 || hIdx < 0) break;
          swapHandTileWithWall(p.hand, hIdx, wIdx);
          swapsLeft--;
        }
      }
    } else {
      // Chinitsu / Chuuren theme: gather bestSuit tiles (prefer 1 & 9 first)
      const base = bestSuit * 9;
      while (swapsLeft > 0) {
        let wIdx = state.liveWall.findIndex((t) => t.kind === base || t.kind === base + 8);
        if (wIdx < 0) wIdx = state.liveWall.findIndex((t) => T.isNumberKind(t.kind) && T.getSuitIndex(t.kind) === bestSuit);
        const hIdx = p.hand.findIndex((t) => !T.isWild(t) && (!T.isNumberKind(t.kind) || T.getSuitIndex(t.kind) !== bestSuit));
        if (wIdx < 0 || hIdx < 0) break;
        swapHandTileWithWall(p.hand, hIdx, wIdx);
        swapsLeft--;
      }
    }
    T.shuffleArray(state.liveWall);
  }

  function startRound() {
    clearAllTimers();
    stopPhaseTimer();
    const rule = C.TABLE_RULES[state.tableRule] || C.TABLE_RULES.standard;

    const deck = T.createDeck136();
    // Separate 14-tile dead wall
    state.doraPool = deck.splice(0, 5);
    state.uraPool = deck.splice(0, 5);
    state.rinshanPool = deck.splice(0, 4);
    state.liveWall = deck;
    state.kanCount = 0;
    state.anyCallOccurred = false;
    state.isRinshan = false;
    state.rerolledGraveyard = [];
    state.lastDiscard = null;
    state.reactionPending = null;
    state.roundResult = null;
    state.surajijeonWinners = [];
    state.doraIndicators = state.doraPool.slice(0, rule.initDoraCount);

    state.players.forEach((p) => {
      p.hand = [];
      p.drawnTileId = null;
      p.melds = [];
      p.discards = [];
      p.riichi = false;
      p.openRiichi = false;
      p.doubleRiichi = false;
      p.riichiTurn = 99;
      p.ippatsuTurnsLeft = 0;
      p.turnCount = 0;
      p.tempFuriten = false;
      p.riichiFuriten = false;
      p.forbiddenDiscardKinds = [];
      p.rerollsLeft = A.hasAugment(p, 'prism_fate_reroll') ? 2 : 0;
      p.hasWonRound = false;
      p.knownWaits = [];
      p.reserveMs = state.timerConfig && state.timerConfig.enabled ? state.timerConfig.reserveSec * 1000 : 0;

      const count = A.hasAugment(p, 'prism_hand_14') ? 14 : 13;
      p.hand = state.liveWall.splice(0, count);
    });

    // Apply deal-modifying augments after all 4 base hands are dealt
    state.players.forEach((p, idx) => {
      if (A.hasAugment(p, 'silver_honor_pair_deal')) {
        applyHonorPairDeal(p, idx);
      }
      if (A.hasAugment(p, 'prism_yakuman_starter')) {
        applyYakumanStarterDeal(p);
      }
      if (A.hasAugment(p, 'prism_wild_joker')) {
        const jCount = Math.random() < 0.5 ? 1 : 2;
        for (let j = 0; j < jCount; j++) {
          const nonWildIndices = [];
          p.hand.forEach((t, hi) => { if (!T.isWild(t)) nonWildIndices.push(hi); });
          if (nonWildIndices.length === 0) break;
          const replaceIdx = nonWildIndices[Math.floor(Math.random() * nonWildIndices.length)];
          const replaced = p.hand[replaceIdx];
          p.hand[replaceIdx] = T.createWildTile(wildTileSeq++);
          state.liveWall.push(replaced);
        }
        T.shuffleArray(state.liveWall);
      }
      p.hand = T.sortTiles(p.hand);
    });

    // Check opening exchange phase (mini or shura mulligan)
    const exchangeTargets = {};
    let hasAnyExchange = false;
    state.players.forEach((p, idx) => {
      const hasShura = A.hasAugment(p, 'prism_shura_mulligan');
      const hasMini = A.hasAugment(p, 'silver_mini_mulligan');
      if (hasShura) {
        exchangeTargets[idx] = { mode: 'shura', maxCount: 3, done: false };
        hasAnyExchange = true;
      } else if (hasMini) {
        exchangeTargets[idx] = { mode: 'mini', maxCount: 2, done: false };
        hasAnyExchange = true;
      }
    });

    if (hasAnyExchange) {
      state.phase = 'EXCHANGE';
      state.exchangeState = exchangeTargets;
      syncAllClients();

      state.players.forEach((p, idx) => {
        const ex = exchangeTargets[idx];
        if (ex && p.isBot) {
          scheduleTask(() => {
            if (!state || state.phase !== 'EXCHANGE') return;
            const seatWindKind = 27 + ((idx - state.dealerIndex + 4) % 4);
            const roundWindKind = 27 + state.roundWind;
            const doraTargets = state.doraIndicators.map((d) => T.nextDoraKind(d.kind));
            const choice = AI.chooseExchangeTiles(
              p,
              ex.maxCount,
              ex.mode === 'shura',
              seatWindKind,
              roundWindKind,
              doraTargets
            );
            handleSubmitExchange(idx, choice.tileIds, choice.preferredSuit);
          }, 350 + idx * 100);
        }
      });
      return;
    }

    beginPlayLoop();
  }

  function handleSubmitExchange(seatIdx, tileIds, preferredSuit = 0) {
    if (!state || state.phase !== 'EXCHANGE' || !state.exchangeState) return;
    const ex = state.exchangeState[seatIdx];
    if (!ex || ex.done) return;

    const p = state.players[seatIdx];
    const cleanIds = Array.isArray(tileIds) ? tileIds.slice(0, ex.maxCount) : [];

    // Filter out wilds and non-owned ids
    const droppedTiles = [];
    if (cleanIds.length > 0 && (ex.mode !== 'shura' || cleanIds.length === 3)) {
      const idSet = new Set(cleanIds);
      const kept = [];
      p.hand.forEach((t) => {
        if (idSet.has(t.id) && !T.isWild(t)) {
          droppedTiles.push(t);
        } else {
          kept.push(t);
        }
      });

      if (droppedTiles.length > 0) {
        const drawn = [];
        if (ex.mode === 'shura') {
          // Prioritize desired suit from live wall first
          const wantSuit = Number(preferredSuit) || 0;
          const matches = [];
          const rest = [];
          state.liveWall.forEach((wt) => {
            const isMatch = wantSuit === 3 ? T.isHonorKind(wt.kind) : T.getSuitIndex(wt.kind) === wantSuit;
            if (isMatch && matches.length < droppedTiles.length) {
              matches.push(wt);
            } else {
              rest.push(wt);
            }
          });
          drawn.push(...matches);
          while (drawn.length < droppedTiles.length && rest.length > 0) {
            drawn.push(rest.pop());
          }
          state.liveWall = rest;
        } else {
          for (let i = 0; i < droppedTiles.length && state.liveWall.length > 0; i++) {
            drawn.push(state.liveWall.pop());
          }
        }
        state.liveWall.push(...droppedTiles);
        T.shuffleArray(state.liveWall);
        p.hand = T.sortTiles([...kept, ...drawn]);
      }
    }

    ex.done = true;
    const allDone = Object.values(state.exchangeState).every((e) => e.done);
    if (!allDone) {
      syncAllClients();
      return;
    }

    state.exchangeState = null;
    beginPlayLoop();
  }

  function beginPlayLoop() {
    state.currentTurn = state.dealerIndex;
    startTurnDraw(state.dealerIndex);
  }

  // ---------- Turn Draw & Action Computation ----------

  function getNextActiveSeat(fromSeat) {
    for (let step = 1; step <= 4; step++) {
      const s = (fromSeat + step) % 4;
      if (!state.players[s].hasWonRound) return s;
    }
    return fromSeat;
  }

  function startTurnDraw(seatIdx) {
    if (!state) return;
    if (state.players[seatIdx].hasWonRound) {
      seatIdx = getNextActiveSeat((seatIdx + 3) % 4);
    }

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
    const seatWindKind = 27 + ((seatIdx - state.dealerIndex + 4) % 4);
    const roundWindKind = 27 + state.roundWind;
    return {
      melds: p.melds,
      isTsumo,
      seatWindKind,
      roundWindKind,
      doraIndicators: state.doraIndicators,
      uraIndicators: state.uraPool,
      player: p,
      table: {
        honba: state.honba,
        remainingWall: state.liveWall.length,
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

    // 1. Tsumo check
    let tsumo = false;
    if (drawnTile) {
      const ctx = getWinContextBase(seatIdx, true);
      ctx.handTiles = p.hand;
      ctx.winTile = drawnTile;
      const evalRes = Y.evaluateWin(ctx);
      if (evalRes && evalRes.valid) tsumo = true;
    }

    // 2. Reroll Draw check
    const rerollDraw =
      A.hasAugment(p, 'prism_fate_reroll') &&
      p.rerollsLeft > 0 &&
      state.liveWall.length > 0 &&
      !state.isRinshan;

    // 3. Self Kan (Ankan / Kakan)
    const selfKans = [];
    if (state.kanCount < 4 && state.liveWall.length > 0) {
      const counts = new Map();
      p.hand.forEach((t) => {
        if (!T.isWild(t)) counts.set(t.kind, (counts.get(t.kind) || 0) + 1);
      });

      counts.forEach((cnt, kind) => {
        if (cnt === 4) {
          if (p.riichi || p.openRiichi) {
            // Only allow Riichi ankan on just-drawn tile if waits stay identical
            if (drawnTile && drawnTile.kind === kind) {
              const opts = AI.buildHandOpts(p);
              const beforeWaits = H.getTenpaiWaits(
                p.hand.filter((t) => t.id !== drawnTile.id),
                p.melds.length,
                opts
              );
              const afterWaits = H.getTenpaiWaits(
                p.hand.filter((t) => t.kind !== kind),
                p.melds.length + 1,
                opts
              );
              if (
                beforeWaits.length === afterWaits.length &&
                beforeWaits.every((w) => afterWaits.includes(w))
              ) {
                selfKans.push({ type: 'ankan', kind });
              }
            }
          } else {
            selfKans.push({ type: 'ankan', kind });
          }
        }
      });

      if (!p.riichi && !p.openRiichi) {
        p.melds.forEach((m) => {
          if (m.type === 'pon' && counts.get(m.tiles[0].kind) >= 1) {
            selfKans.push({ type: 'kakan', kind: m.tiles[0].kind });
          }
        });
      }
    }

    // 4. Riichi / Open Riichi
    const isMenzen = p.melds.every((m) => m.type === 'ankan');
    const riichiDiscardIds = [];
    if (
      isMenzen &&
      !p.riichi &&
      !p.openRiichi &&
      p.score >= 1000 &&
      state.liveWall.length >= 4 &&
      !A.hasAugment(p, 'gold_dama_master')
    ) {
      const opts = AI.buildHandOpts(p);
      p.hand.forEach((t) => {
        if (T.isWild(t)) return;
        const rem = p.hand.filter((x) => x.id !== t.id);
        const waits = H.getTenpaiWaits(rem, p.melds.length, opts);
        if (waits.length > 0) riichiDiscardIds.push(t.id);
      });
    }

    const canRiichi = riichiDiscardIds.length > 0;
    const canOpenRiichi = canRiichi && A.hasAugment(p, 'gold_open_riichi');

    return {
      tsumo,
      rerollDraw,
      rerollCount: p.rerollsLeft,
      selfKans,
      canRiichi,
      canOpenRiichi,
      riichiDiscardIds,
    };
  }

  function enterDiscardPhase(seatIdx, fromCall) {
    const p = state.players[seatIdx];
    const actions = computeSelfActions(seatIdx);
    state.currentTurn = seatIdx;
    state.phase = 'DISCARD';
    state.selfActions = actions;

    const isAutoRiichi =
      (p.riichi || p.openRiichi) &&
      !fromCall &&
      !actions.tsumo &&
      actions.selfKans.length === 0 &&
      !actions.rerollDraw;

    if (!p.isBot && !isAutoRiichi) {
      startPhaseTimer('DISCARD', [seatIdx]);
    } else {
      stopPhaseTimer();
    }

    syncAllClients();

    // Auto-tsumogiri when in Riichi and no special action available
    if (isAutoRiichi) {
      scheduleTask(() => {
        if (!state || state.phase !== 'DISCARD' || state.currentTurn !== seatIdx) return;
        handleDiscard(seatIdx, p.drawnTileId, null);
      }, 420);
      return;
    }

    if (p.isBot) {
      scheduleTask(() => {
        if (!state || state.phase !== 'DISCARD' || state.currentTurn !== seatIdx) return;
        if (actions.tsumo) {
          handleTsumo(seatIdx);
          return;
        }
        const drawnTile = p.hand.find((t) => t.id === p.drawnTileId);
        if (actions.rerollDraw && AI.shouldRerollDraw(p, drawnTile, state)) {
          handleRerollDraw(seatIdx);
          return;
        }
        if (actions.selfKans.length > 0 && !fromCall) {
          const kanPick = AI.chooseSelfKan(p, actions.selfKans);
          if (kanPick) {
            handleSelfKan(seatIdx, kanPick);
            return;
          }
        }
        if (p.riichi || p.openRiichi) {
          handleDiscard(seatIdx, p.drawnTileId, null);
          return;
        }
        const pick = AI.chooseDiscardAndRiichi(p, state, seatIdx);
        handleDiscard(seatIdx, pick.tileId, pick.riichiMode);
      }, 520);
    }
  }

  // ---------- Discard Phase Actions ----------

  function handleRerollDraw(seatIdx) {
    if (!state || state.phase !== 'DISCARD' || state.currentTurn !== seatIdx) return;
    const p = state.players[seatIdx];
    if (!A.hasAugment(p, 'prism_fate_reroll') || p.rerollsLeft <= 0 || state.liveWall.length === 0 || state.isRinshan) {
      return;
    }
    consumeReserveForSeat(seatIdx);
    stopPhaseTimer();

    const oldDrawnIdx = p.hand.findIndex((t) => t.id === p.drawnTileId);
    if (oldDrawnIdx >= 0) {
      const [removed] = p.hand.splice(oldDrawnIdx, 1);
      state.rerolledGraveyard.push(removed);
    }

    // Draw 1 from the back/tail of the live wall
    const newTile = state.liveWall.shift();
    p.rerollsLeft--;
    p.hand.push(newTile);
    p.drawnTileId = newTile.id;
    if (seatIdx === mySeat) Audio.playReroll();

    enterDiscardPhase(seatIdx, false);
  }

  function handleSelfKan(seatIdx, kanOpt) {
    if (!state || state.phase !== 'DISCARD' || state.currentTurn !== seatIdx || !kanOpt) return;
    if (state.kanCount >= 4) return;
    const p = state.players[seatIdx];

    if (kanOpt.type === 'ankan') {
      const tiles = [];
      const rem = [];
      p.hand.forEach((t) => {
        if (t.kind === kanOpt.kind && !T.isWild(t) && tiles.length < 4) {
          tiles.push(t);
        } else {
          rem.push(t);
        }
      });
      if (tiles.length !== 4) return;
      consumeReserveForSeat(seatIdx);
      stopPhaseTimer();
      p.hand = T.sortTiles(rem);
      p.melds.push({ type: 'ankan', tiles });
      p.drawnTileId = null;
      cancelStandardIppatsuOnCall();
      applyKanFrenzyBonus(p);
      broadcastBanner(`${p.name} 암깡!`);
      Audio.playCall();
      completeKanDraw(seatIdx);
    } else if (kanOpt.type === 'kakan') {
      const meld = p.melds.find((m) => m.type === 'pon' && m.tiles[0].kind === kanOpt.kind);
      const tileIdx = p.hand.findIndex((t) => t.kind === kanOpt.kind && !T.isWild(t));
      if (!meld || tileIdx < 0) return;
      consumeReserveForSeat(seatIdx);
      stopPhaseTimer();
      const [addedTile] = p.hand.splice(tileIdx, 1);
      p.hand = T.sortTiles(p.hand);
      p.drawnTileId = null;
      meld.type = 'kakan';
      meld.tiles.push(addedTile);
      cancelStandardIppatsuOnCall();
      applyKanFrenzyBonus(p);
      broadcastBanner(`${p.name} 가깡!`);
      Audio.playCall();

      // Check Chankan (Robbing a Kan)
      if (!openReactionWindow(seatIdx, addedTile, true)) {
        completeKanDraw(seatIdx);
      }
    }
  }

  function applyKanFrenzyBonus(p) {
    if (A.hasAugment(p, 'gold_kan_frenzy')) {
      p.score += 2000;
      if (mode === 'single' || p.seat === mySeat) {
        UI.showToast(`💥 ${p.name} 깡 폭주! +2,000점`);
      }
    }
  }

  function completeKanDraw(seatIdx) {
    state.kanCount++;
    if (state.doraIndicators.length < 5) {
      state.doraIndicators.push(state.doraPool[state.doraIndicators.length]);
    }
    const rinshanTile = state.rinshanPool.pop() || state.liveWall.pop();
    if (!rinshanTile) {
      finishExhaustiveDraw();
      return;
    }
    const p = state.players[seatIdx];
    p.hand.push(rinshanTile);
    p.drawnTileId = rinshanTile.id;
    state.isRinshan = true;
    enterDiscardPhase(seatIdx, false);
  }

  function handleDiscard(seatIdx, tileId, riichiMode = null) {
    if (!state || state.phase !== 'DISCARD' || state.currentTurn !== seatIdx) return;
    const p = state.players[seatIdx];
    const idx = p.hand.findIndex((t) => t.id === tileId);
    if (idx < 0) return;

    const tile = p.hand[idx];
    if (T.isWild(tile)) return; // Wild joker cannot be discarded

    const forbidden = new Set(p.forbiddenDiscardKinds || []);
    if (forbidden.has(tile.kind) && p.hand.some((t) => !T.isWild(t) && !forbidden.has(t.kind))) {
      return;
    }

    if ((p.riichi || p.openRiichi) && tile.id !== p.drawnTileId) {
      return;
    }
    consumeReserveForSeat(seatIdx);
    stopPhaseTimer();

    // Countdown existing Ippatsu from prior Riichi turn
    if (p.ippatsuTurnsLeft > 0) {
      p.ippatsuTurnsLeft = Math.max(0, p.ippatsuTurnsLeft - 1);
    }

    // Handle new Riichi / Open Riichi declaration
    let declaredRiichiNow = false;
    if (riichiMode === 'normal' || riichiMode === 'open') {
      const isMenzen = p.melds.every((m) => m.type === 'ankan');
      const rem = p.hand.filter((t) => t.id !== tile.id);
      const opts = AI.buildHandOpts(p);
      const waits = H.getTenpaiWaits(rem, p.melds.length, opts);
      const allowOpen = riichiMode === 'open' && A.hasAugment(p, 'gold_open_riichi');
      if (isMenzen && !p.riichi && !p.openRiichi && p.score >= 1000 && waits.length > 0 && !A.hasAugment(p, 'gold_dama_master')) {
        p.score -= 1000;
        state.riichiSticks++;
        p.riichi = !allowOpen;
        p.openRiichi = allowOpen;
        p.doubleRiichi = p.turnCount === 1 && !state.anyCallOccurred;
        p.riichiTurn = p.turnCount;
        p.ippatsuTurnsLeft = A.hasAugment(p, 'gold_ippatsu_ext') ? 3 : 1;
        p.knownWaits = waits;
        declaredRiichiNow = true;
        Audio.playRiichi();
        broadcastBanner(allowOpen ? `👁️ ${p.name} 오픈 리치!` : `🔥 ${p.name} 리치!`);
      }
    }

    const isTsumogiri = Boolean(p.drawnTileId && tile.id === p.drawnTileId);
    p.hand.splice(idx, 1);
    p.hand = T.sortTiles(p.hand);
    p.drawnTileId = null;
    p.forbiddenDiscardKinds = [];
    state.isRinshan = false;

    const discardEntry = {
      ...tile,
      isRiichiTile: declaredRiichiNow,
      isTsumogiri,
      wasCalled: false,
    };
    p.discards.push(discardEntry);
    state.lastDiscard = { seat: seatIdx, tile: discardEntry, isChankan: false };

    if (!declaredRiichiNow) Audio.playDiscard();

    // Open reaction window for other players
    if (!openReactionWindow(seatIdx, discardEntry, false)) {
      advanceAfterDiscard(seatIdx);
    }
  }

  function advanceAfterDiscard(lastSeat) {
    if (state.liveWall.length === 0) {
      finishExhaustiveDraw();
      return;
    }
    const nextSeat = getNextActiveSeat(lastSeat);
    startTurnDraw(nextSeat);
  }

  // ---------- Reaction Window (Ron / Pon / Chii / Kan) ----------

  function isPlayerDiscardFuriten(seatIdx, waits) {
    const p = state.players[seatIdx];
    const riverKinds = new Set(p.discards.map((d) => d.kind));
    return waits.some((w) => riverKinds.has(w));
  }

  function openReactionWindow(discardSeat, tile, isChankan) {
    const optionsBySeat = {};
    let anyOption = false;

    for (let step = 1; step <= 3; step++) {
      const s = (discardSeat + step) % 4;
      const p = state.players[s];
      if (p.hasWonRound) continue;

      const opts = { ron: false, pon: false, kan: false, chii: [], discardKind: tile.kind };

      // 1. Ron Check
      const handOpts = AI.buildHandOpts(p);
      const currentWaits = H.getTenpaiWaits(p.hand, p.melds.length, handOpts);
      const discardFuriten = isPlayerDiscardFuriten(s, currentWaits);

      if (!discardFuriten && !p.tempFuriten && !p.riichiFuriten) {
        const ctx = getWinContextBase(s, false, { isChankan });
        ctx.handTiles = [...p.hand, tile];
        ctx.winTile = tile;
        const evalRes = Y.evaluateWin(ctx);
        if (evalRes && evalRes.valid) {
          opts.ron = true;
          anyOption = true;
        }
      }

      // 2. Calls (only on normal discards, not Chankan, not Riichi, wall >= 1)
      if (!isChankan && !p.riichi && !p.openRiichi && state.liveWall.length > 0) {
        const sameTiles = p.hand.filter((t) => !T.isWild(t) && t.kind === tile.kind);
        if (sameTiles.length >= 2) {
          opts.pon = true;
          anyOption = true;
        }
        if (sameTiles.length >= 3 && state.kanCount < 4) {
          opts.kan = true;
          anyOption = true;
        }
        // Chii only for immediate next player
        if (step === 1 && T.isNumberKind(tile.kind)) {
          const pos = tile.kind % 9;
          const byKind = new Map();
          p.hand.forEach((t) => {
            if (!T.isWild(t) && !byKind.has(t.kind)) byKind.set(t.kind, t);
          });
          const tryPair = (k1, k2) => {
            if (byKind.has(k1) && byKind.has(k2)) {
              opts.chii.push([byKind.get(k1), byKind.get(k2)]);
            }
          };
          if (pos >= 2) tryPair(tile.kind - 2, tile.kind - 1);
          if (pos >= 1 && pos <= 7) tryPair(tile.kind - 1, tile.kind + 1);
          if (pos <= 6) tryPair(tile.kind + 1, tile.kind + 2);
          if (opts.chii.length > 0) anyOption = true;
        }
      }

      if (opts.ron || opts.pon || opts.kan || opts.chii.length > 0) {
        optionsBySeat[s] = opts;
      }
    }

    if (!anyOption) return false;

    state.phase = 'REACTION';
    state.lastDiscard = { seat: discardSeat, tile, isChankan };
    state.reactionPending = {
      discardSeat,
      tile,
      isChankan,
      optionsBySeat,
      decisions: {},
    };

    startPhaseTimer('REACTION', Object.keys(optionsBySeat).map(Number));
    syncAllClients();

    // Schedule AI decisions
    Object.keys(optionsBySeat).forEach((sKey) => {
      const s = Number(sKey);
      const p = state.players[s];
      if (p.isBot) {
        scheduleTask(() => {
          if (!state || state.phase !== 'REACTION' || !state.reactionPending) return;
          if (state.reactionPending.decisions[s]) return;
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

    // Validate decision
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

    // Check if all eligible seats have decided (or Ron short-circuit if all Ron-capable decided!)
    const allEligibleDecided = Object.keys(rp.optionsBySeat).every((k) => Boolean(rp.decisions[Number(k)]));
    if (!allEligibleDecided) {
      syncAllClients();
      return;
    }

    resolveReactions();
  }

  function resolveReactions() {
    stopPhaseTimer();
    const rp = state.reactionPending;
    state.reactionPending = null;

    // Apply furiten to anyone who had Ron available and didn't take it
    Object.entries(rp.optionsBySeat).forEach(([k, opts]) => {
      const s = Number(k);
      const dec = rp.decisions[s];
      if (opts.ron && (!dec || dec.action !== 'RON')) {
        const p = state.players[s];
        p.tempFuriten = true;
        if (p.riichi || p.openRiichi) p.riichiFuriten = true;
      }
    });

    // 1. Ron winners in turn order starting after discardSeat
    const ronSeats = [];
    for (let step = 1; step <= 3; step++) {
      const s = (rp.discardSeat + step) % 4;
      if (rp.decisions[s] && rp.decisions[s].action === 'RON') {
        ronSeats.push(s);
      }
    }
    if (ronSeats.length > 0) {
      resolveWin(ronSeats, false, rp.discardSeat, rp.tile, rp.isChankan);
      return;
    }

    // 2. Kan or Pon
    let callSeat = -1;
    let callDec = null;
    for (let step = 1; step <= 3; step++) {
      const s = (rp.discardSeat + step) % 4;
      const dec = rp.decisions[s];
      if (dec && (dec.action === 'KAN' || dec.action === 'PON')) {
        callSeat = s;
        callDec = dec;
        break;
      }
    }

    // 3. Chii
    if (callSeat < 0) {
      for (let step = 1; step <= 3; step++) {
        const s = (rp.discardSeat + step) % 4;
        const dec = rp.decisions[s];
        if (dec && dec.action === 'CHII') {
          callSeat = s;
          callDec = dec;
          break;
        }
      }
    }

    if (callSeat < 0) {
      // Everyone skipped!
      if (rp.isChankan) {
        completeKanDraw(rp.discardSeat);
      } else {
        advanceAfterDiscard(rp.discardSeat);
      }
      return;
    }

    // Execute Call!
    executeCall(callSeat, callDec, rp.discardSeat, rp.tile);
  }

  function cancelStandardIppatsuOnCall() {
    state.anyCallOccurred = true;
    state.players.forEach((p) => {
      if (!A.hasAugment(p, 'gold_ippatsu_ext')) {
        p.ippatsuTurnsLeft = 0;
      }
    });
  }

  function executeCall(callerSeat, dec, discardSeat, discardTile) {
    cancelStandardIppatsuOnCall();
    const discarder = state.players[discardSeat];
    const lastD = discarder.discards[discarder.discards.length - 1];
    if (lastD && lastD.id === discardTile.id) {
      lastD.wasCalled = true;
    }

    const p = state.players[callerSeat];
    const relFrom = (discardSeat - callerSeat + 4) % 4;

    if (dec.action === 'KAN') {
      const taken = [];
      const rem = [];
      p.hand.forEach((t) => {
        if (!T.isWild(t) && t.kind === discardTile.kind && taken.length < 3) taken.push(t);
        else rem.push(t);
      });
      p.hand = T.sortTiles(rem);
      p.melds.push({ type: 'daiminkan', tiles: [discardTile, ...taken], calledFromRel: relFrom });
      applyKanFrenzyBonus(p);
      broadcastBanner(`💥 ${p.name} 대명깡!`);
      Audio.playCall();
      completeKanDraw(callerSeat);
      return;
    }

    if (dec.action === 'PON') {
      const taken = [];
      const rem = [];
      p.hand.forEach((t) => {
        if (!T.isWild(t) && t.kind === discardTile.kind && taken.length < 2) taken.push(t);
        else rem.push(t);
      });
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
      // Kuikae: forbid exact called tile kind + opposite end of sequence
      const sortedK = meldTiles.map((t) => t.kind).sort((a, b) => a - b);
      const forbid = [discardTile.kind];
      if (discardTile.kind === sortedK[0] && sortedK[2] % 9 < 8) {
        forbid.push(sortedK[2] + 1);
      } else if (discardTile.kind === sortedK[2] && sortedK[0] % 9 > 0) {
        forbid.push(sortedK[0] - 1);
      }
      p.forbiddenDiscardKinds = forbid;
      p.tempFuriten = false;
      p.turnCount++;
      broadcastBanner(`${p.name} 치!`);
      Audio.playCall();
      enterDiscardPhase(callerSeat, true);
    }
  }

  // ---------- Win & Draw Resolution ----------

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
    const notes = ['', '', '', ''];
    const winnerReports = [];
    let maxUraUsedCount = 0;
    let anyRiichiWinner = false;

    const rule = C.TABLE_RULES[state.tableRule] || C.TABLE_RULES.standard;

    winnerSeats.forEach((wSeat, idx) => {
      const wp = state.players[wSeat];
      const ctx = getWinContextBase(wSeat, isTsumo, { isChankan });
      ctx.handTiles = isTsumo ? [...wp.hand] : [...wp.hand, winTile];
      ctx.winTile = winTile;

      const evalRes = Y.evaluateWin(ctx);
      if (!evalRes || !evalRes.valid) return;

      if (evalRes.usedHonorLover) {
        wp.usedHonorLoverBonus = true;
      }

      if (wp.riichi || wp.openRiichi) {
        anyRiichiWinner = true;
        const extra = A.hasAugment(wp, 'silver_ura_blessing') ? 1 : 0;
        maxUraUsedCount = Math.max(maxUraUsedCount, Math.min(state.uraPool.length, state.doraIndicators.length + extra));
      }

      const riichiBonus = idx === 0 ? state.riichiSticks * 1000 : 0;
      const totalEarned = evalRes.totalGain + riichiBonus;
      wp.score += totalEarned;
      wp.hasWonRound = true;
      if (!state.surajijeonWinners.includes(wSeat)) {
        state.surajijeonWinners.push(wSeat);
      }

      if (isTsumo) {
        // Deduct from active opponents
        const activeOpponents = state.players.filter((op, sIdx) => sIdx !== wSeat && (!rule.surajijeon || !op.hasWonRound));
        const payers = activeOpponents.length > 0 ? activeOpponents : state.players.filter((_, sIdx) => sIdx !== wSeat);

        if (rule.surajijeon && payers.length < 3) {
          // Proportional split so Tsumo keeps full value even after 1-2 opponents left
          const share = Y.ceil100(evalRes.totalGain / payers.length);
          payers.forEach((op) => { op.score -= share; });
        } else {
          payers.forEach((op) => {
            const opIsDealer = op.seat === state.dealerIndex;
            const pay = wp.seat === state.dealerIndex
              ? evalRes.payments.tsumoEachDealer
              : (opIsDealer ? evalRes.payments.tsumoEachDealer : evalRes.payments.tsumoEachNonDealer);
            op.score -= pay;
          });
        }
      } else {
        // Ron loser pays
        const lp = state.players[loserSeat];
        let pay = evalRes.payments.ronPay;
        if (A.hasAugment(lp, 'silver_safe_drive')) {
          pay = Math.floor((pay * 0.8) / 100) * 100;
          notes[loserSeat] = '안전 운전 20% 경감';
        }
        lp.score -= pay;
      }

      winnerReports.push({
        seat: wSeat,
        name: wp.name,
        isTsumo,
        loserName: isTsumo ? '' : state.players[loserSeat].name,
        tierLabel: evalRes.tierLabel,
        totalEarned,
        winningTiles: evalRes.winningTiles14 || ctx.handTiles,
        melds: wp.melds,
        yakuList: evalRes.yakuList,
      });
    });

    state.riichiSticks = 0;

    // Check if Surajijeon continues mid-round
    const isSurajijeonMid =
      rule.surajijeon &&
      state.surajijeonWinners.length < 3 &&
      state.liveWall.length > 0;

    let isMatchEnd = false;
    const dealerWon = winnerSeats.includes(state.dealerIndex) ||
      (rule.surajijeon && state.surajijeonWinners.includes(state.dealerIndex));
    if (!isSurajijeonMid) {
      const nextPreview = computeNextRoundMeta(dealerWon, false);
      isMatchEnd = nextPreview.isMatchEnd;
    }

    state.phase = 'ROUND_RESULT';
    state.roundResult = {
      type: 'WIN',
      title: winnerReports.length > 1
        ? `🔥 다중 론 화료! (${winnerReports.map((w) => w.name).join(' · ')})`
        : `🔥 ${winnerReports[0].name} ${isTsumo ? '쯔모' : '론'} 화료!`,
      winners: winnerReports,
      doraIndicators: state.doraIndicators,
      uraIndicatorsUsed: anyRiichiWinner ? state.uraPool.slice(0, maxUraUsedCount) : [],
      playerDeltas: state.players.map((p, i) => ({
        name: p.name,
        delta: p.score - beforeScores[i],
        scoreAfter: p.score,
        note: notes[i],
      })),
      dealerContinues: dealerWon,
      isSurajijeonMid,
      wasChankan: Boolean(isChankan),
      chankanSeat: loserSeat,
      isMatchEnd,
      resumeAfterSeat: isTsumo ? winnerSeats[0] : loserSeat,
    };

    syncAllClients();
  }

  function finishExhaustiveDraw() {
    clearAllTimers();
    stopPhaseTimer();
    const beforeScores = state.players.map((p) => p.score);
    const notes = ['', '', '', ''];
    const rule = C.TABLE_RULES[state.tableRule] || C.TABLE_RULES.standard;

    // Riichi Stick Refund (silver_riichi_refund)
    state.players.forEach((p, idx) => {
      if ((p.riichi || p.openRiichi) && A.hasAugment(p, 'silver_riichi_refund') && state.riichiSticks > 0) {
        p.score += 1000;
        state.riichiSticks--;
        notes[idx] = '리치봉 회수';
      }
    });

    // Compute Tenpai among active players
    const tenpaiSeats = [];
    const notenSeats = [];
    state.players.forEach((p, idx) => {
      if (p.hasWonRound) return;
      const waits = H.getTenpaiWaits(p.hand, p.melds.length, AI.buildHandOpts(p));
      if (waits.length > 0) tenpaiSeats.push(idx);
      else notenSeats.push(idx);
    });

    if (tenpaiSeats.length > 0 && notenSeats.length > 0) {
      const baseGain = Math.floor(3000 / tenpaiSeats.length);
      const baseLoss = Math.floor(3000 / notenSeats.length);

      tenpaiSeats.forEach((s) => {
        const p = state.players[s];
        const mult = A.hasAugment(p, 'silver_ryukyoku_insurance') ? 1.5 : 1;
        p.score += Math.round(baseGain * mult);
        notes[s] = mult > 1 ? '텐파이 (보험 1.5배)' : '텐파이';
      });

      notenSeats.forEach((s) => {
        const p = state.players[s];
        if (A.hasAugment(p, 'silver_ryukyoku_insurance')) {
          notes[s] = '노텐 (유국 보험 면제)';
        } else {
          p.score -= baseLoss;
          notes[s] = '노텐';
        }
      });
    } else {
      tenpaiSeats.forEach((s) => { if (!notes[s]) notes[s] = '텐파이'; });
      notenSeats.forEach((s) => { if (!notes[s]) notes[s] = '노텐'; });
    }

    const dealerContinues =
      tenpaiSeats.includes(state.dealerIndex) ||
      (rule.surajijeon && state.surajijeonWinners.includes(state.dealerIndex));
    const nextPreview = computeNextRoundMeta(dealerContinues, true);

    state.phase = 'ROUND_RESULT';
    state.roundResult = {
      type: 'DRAW',
      title: '⚖️ 유국 (패산 소진)',
      drawSummary:
        tenpaiSeats.length === 0
          ? '전원 노텐으로 점수가 변동되지 않았습니다.'
          : notenSeats.length === 0
            ? '전원 텐파이로 점수가 변동되지 않았습니다.'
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
      isSurajijeonMid: false,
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
    if (nextOverall > maxRounds) {
      return { isMatchEnd: true };
    }

    const nextWind = nextOverall > 4 ? 1 : 0;
    const nextRoundNum = ((nextOverall - 1) % 4) + 1;
    return {
      dealerIndex: (state.dealerIndex + 1) % 4,
      roundWind: nextWind,
      roundNum: nextRoundNum,
      overallRoundIdx: nextOverall,
      honba: isDraw ? state.honba + 1 : 0,
      isMatchEnd: false,
    };
  }

  function handleNextAfterRoundResult() {
    if (!state || state.phase !== 'ROUND_RESULT' || !state.roundResult) return;
    const rr = state.roundResult;

    if (rr.isSurajijeonMid) {
      state.roundResult = null;
      if (rr.wasChankan && typeof rr.chankanSeat === 'number' && !state.players[rr.chankanSeat].hasWonRound) {
        completeKanDraw(rr.chankanSeat);
      } else {
        const nextSeat = getNextActiveSeat(rr.resumeAfterSeat ?? state.currentTurn);
        startTurnDraw(nextSeat);
      }
      return;
    }

    const dealerStays = Boolean(rr.dealerContinues);

    const next = computeNextRoundMeta(dealerStays, rr.type === 'DRAW');
    if (next.isMatchEnd) {
      finishMatch();
      return;
    }

    state.dealerIndex = next.dealerIndex;
    state.roundWind = next.roundWind;
    state.roundNum = next.roundNum;
    state.overallRoundIdx = next.overallRoundIdx;
    state.honba = next.honba;
    maybeStartDraftOrRound();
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

  // ---------- Client View Projection (Hides Opponent Hands) ----------

  function buildClientView(targetSeat) {
    const targetPlayer = state.players[targetSeat];
    const handOpts = AI.buildHandOpts(targetPlayer);
    const isMyTurnDiscard = state.phase === 'DISCARD' && state.currentTurn === targetSeat;

    // Show idle waits only during active play (not during draft/result/my own discard)
    const shouldCheckIdleWaits =
      !isMyTurnDiscard &&
      (state.phase === 'DISCARD' || state.phase === 'REACTION') &&
      !targetPlayer.hasWonRound;
    const myWaits = shouldCheckIdleWaits
      ? H.getTenpaiWaits(targetPlayer.hand, targetPlayer.melds.length, handOpts)
      : [];
    const myFuriten = myWaits.length > 0 && (
      targetPlayer.tempFuriten ||
      targetPlayer.riichiFuriten ||
      isPlayerDiscardFuriten(targetSeat, myWaits)
    );

    let myActions = {};
    if (isMyTurnDiscard && state.selfActions) {
      myActions = state.selfActions;
    } else if (state.phase === 'REACTION' && state.reactionPending && !state.reactionPending.decisions[targetSeat]) {
      const opt = state.reactionPending.optionsBySeat[targetSeat];
      if (opt) {
        myActions = {
          ron: opt.ron,
          pon: opt.pon,
          kan: opt.kan,
          chii: opt.chii,
          canSkip: true,
        };
      }
    }

    const projectedPlayers = state.players.map((p, idx) => {
      const revealHand = idx === targetSeat || p.openRiichi || state.phase === 'ROUND_RESULT' || state.phase === 'GAME_OVER';
      return {
        seat: p.seat,
        name: p.name,
        isBot: p.isBot,
        score: p.score,
        augments: p.augments,
        melds: p.melds,
        discards: p.discards,
        riichi: p.riichi,
        openRiichi: p.openRiichi,
        hasWonRound: p.hasWonRound,
        handCount: p.hand.length,
        hand: revealHand ? p.hand : null,
        drawnTileId: idx === targetSeat ? p.drawnTileId : null,
        forbiddenDiscardKinds: idx === targetSeat ? p.forbiddenDiscardKinds : [],
      };
    });

    let draft = null;
    if (state.phase === 'AUGMENT_DRAFT' && state.draftState) {
      const ds = state.draftState;
      draft = {
        step: ds.step,
        tier: ds.tier,
        myChoices: ds.choicesBySeat[targetSeat] || [],
        myRerollUsed: Boolean(ds.rerollUsedBySeat[targetSeat]),
        myPicked: ds.pickedBySeat[targetSeat],
      };
    }

    let myExchange = null;
    if (state.phase === 'EXCHANGE' && state.exchangeState && state.exchangeState[targetSeat]) {
      myExchange = { ...state.exchangeState[targetSeat] };
    }

    let roundResult = null;
    if (state.phase === 'ROUND_RESULT' && state.roundResult) {
      roundResult = {
        ...state.roundResult,
        isHostOrSingle: mode === 'single' || mode === 'online_host',
      };
    }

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
      tableRule: state.tableRule,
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
      draft,
      myExchange,
      roundResult,
    };
  }

  function syncAllClients() {
    if (!state) return;
    latestClientView = buildClientView(mySeat);
    UI.renderGame(latestClientView);

    if (mode === 'online_host') {
      state.players.forEach((p, idx) => {
        if (idx !== mySeat && !p.isBot && p.peerId) {
          const guestView = buildClientView(idx);
          Net.send({ type: 'STATE_SYNC', view: guestView }, p.peerId);
        }
      });
    }
  }

  function broadcastBanner(text) {
    UI.showCallBanner(text);
    if (mode === 'online_host') {
      Net.send({ type: 'CALL_BANNER', text });
    }
  }

  // ---------- Local/Guest Input Dispatch ----------

  function dispatchAction(type, payload = {}) {
    if (mode === 'online_guest') {
      Net.send({ type: 'ACTION', actionType: type, payload });
      return;
    }
    executeSeatAction(mySeat, type, payload);
  }

  function executeSeatAction(seatIdx, type, payload = {}) {
    if (!state) return;
    switch (type) {
      case 'PICK_AUGMENT':
        handlePickAugment(seatIdx, payload.augId);
        break;
      case 'REROLL_AUGMENT':
        handleRerollAugment(seatIdx);
        break;
      case 'SUBMIT_EXCHANGE':
        handleSubmitExchange(seatIdx, payload.tileIds, payload.preferredSuit);
        break;
      case 'DISCARD':
        handleDiscard(seatIdx, payload.tileId, payload.riichiMode);
        break;
      case 'TSUMO':
        handleTsumo(seatIdx);
        break;
      case 'REROLL_DRAW':
        handleRerollDraw(seatIdx);
        break;
      case 'SELF_KAN':
        handleSelfKan(seatIdx, payload);
        break;
      case 'RON':
      case 'PON':
      case 'KAN':
      case 'CHII':
      case 'SKIP':
        handleReactionDecision(seatIdx, type, payload);
        break;
      case 'NEXT_ROUND':
        if (seatIdx === mySeat) handleNextAfterRoundResult();
        break;
      default:
        break;
    }
  }

  // ---------- Discard Preview Tenpai Hints ----------

  function getDiscardPreviewWaits(tileId) {
    if (!latestClientView) return null;
    const me = latestClientView.players[latestClientView.mySeat];
    if (!me || !me.hand) return null;

    const remaining = me.hand.filter((t) => t.id !== tileId);
    const handOpts = AI.buildHandOpts(me);
    const waits = H.getTenpaiWaits(remaining, me.melds.length, handOpts);
    if (waits.length === 0) return null;

    const riverKinds = new Set(me.discards.map((d) => d.kind));
    const isFuriten = waits.some((w) => riverKinds.has(w));
    return { waits, isFuriten };
  }

  // ---------- Mode Launchers & Online Lobby ----------

  function getPlayerNickname() {
    const val = ($('input-nickname').value || '').trim().slice(0, 12);
    return val || '플레이어';
  }

  function startSingleMatch() {
    clearAllTimers();
    stopPhaseTimer();
    Net.leave();
    mode = 'single';
    mySeat = 0;
    paused = false;

    const nick = getPlayerNickname();
    const matchLength = $('single-match-length').value;
    const tableRule = $('single-table-rule').value;
    const timerConfig = parseTimerConfig(
      $('single-timer-preset').value,
      $('single-reserve-sec').value,
      $('single-turn-sec').value
    );

    state = createInitialState(
      [
        { name: nick, isBot: false },
        { name: 'AI 하가', isBot: true },
        { name: 'AI 대면', isBot: true },
        { name: 'AI 상가', isBot: true },
      ],
      matchLength,
      tableRule,
      timerConfig
    );

    showGameScreen(false);
    maybeStartDraftOrRound();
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
        tableRule: $('single-table-rule').value,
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
    const code = $('input-room-code').value;
    const nick = getPlayerNickname();
    try {
      await Net.joinRoom(code, nick);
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
    state = createInitialState(lobbyState.seats, lobbyState.matchLength, lobbyState.tableRule, timerConfig);

    state.players.forEach((p, idx) => {
      if (idx !== 0 && !p.isBot && p.peerId) {
        Net.send({ type: 'MATCH_START', seat: idx }, p.peerId);
      }
    });

    showGameScreen(true);
    maybeStartDraftOrRound();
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

    $('game-screen').classList.add('hidden');
    $('overlay-lobby').classList.add('hidden');
    $('overlay-pause').classList.add('hidden');
    $('overlay-gameover').classList.add('hidden');
    $('modal-augment').classList.add('hidden');
    $('modal-exchange').classList.add('hidden');
    $('modal-result').classList.add('hidden');
    $('modal-augments-view').classList.add('hidden');
    $('modal-rules').classList.add('hidden');
    $('overlay-start').classList.remove('hidden');
  }

  // ---------- Pause Rules (Single vs Online) ----------

  function openPauseMenu(autoTriggered = false) {
    if ($('game-screen').classList.contains('hidden')) return;
    const isOnline = mode === 'online_host' || mode === 'online_guest';
    if (autoTriggered && isOnline) return; // Online never pauses on blur/visibilitychange!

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
      // Resume AI / Riichi auto-actions if waiting
      if (state) {
        if (state.phase === 'AUGMENT_DRAFT' && state.draftState) {
          state.players.forEach((p, idx) => {
            if (p.isBot && !state.draftState.pickedBySeat[idx]) {
              scheduleTask(() => {
                if (!state || state.phase !== 'AUGMENT_DRAFT') return;
                handlePickAugment(idx, AI.pickAugment(state.draftState.choicesBySeat[idx], p));
              }, 300);
            }
          });
        } else if (state.phase === 'EXCHANGE' && state.exchangeState) {
          state.players.forEach((p, idx) => {
            const ex = state.exchangeState[idx];
            if (ex && !ex.done && p.isBot) {
              scheduleTask(() => {
                if (!state || state.phase !== 'EXCHANGE') return;
                const seatWindKind = 27 + ((idx - state.dealerIndex + 4) % 4);
                const roundWindKind = 27 + state.roundWind;
                const doraTargets = state.doraIndicators.map((d) => T.nextDoraKind(d.kind));
                const choice = AI.chooseExchangeTiles(p, ex.maxCount, ex.mode === 'shura', seatWindKind, roundWindKind, doraTargets);
                handleSubmitExchange(idx, choice.tileIds, choice.preferredSuit);
              }, 260);
            }
          });
        } else if (state.phase === 'DISCARD') {
          const curP = state.players[state.currentTurn];
          if (curP.isBot || curP.riichi || curP.openRiichi) {
            enterDiscardPhase(state.currentTurn, false);
          }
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

  // ---------- Network Event Wiring ----------

  Net.onMessage((msg, senderPeerId) => {
    if (!msg || !msg.type) return;

    if (mode === 'online_host') {
      if (msg.type === 'PEER_JOINED' || msg.type === 'HELLO') {
        const existingIdx = lobbyState.seats.findIndex((s) => s.peerId === senderPeerId);
        const nick = String(msg.nickname || '게스트').slice(0, 12);
        if (existingIdx >= 0) {
          lobbyState.seats[existingIdx].name = nick;
        } else if (msg.type === 'PEER_JOINED') {
          const botIdx = lobbyState.seats.findIndex((s) => s.isBot);
          if (botIdx >= 0) {
            lobbyState.seats[botIdx] = { name: nick, peerId: senderPeerId, isBot: false };
          }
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
            // Kick pending bot turn if needed
            if (state.phase === 'AUGMENT_DRAFT' && state.draftState && !state.draftState.pickedBySeat[p.seat]) {
              handlePickAugment(p.seat, AI.pickAugment(state.draftState.choicesBySeat[p.seat], p));
            } else if (state.phase === 'EXCHANGE' && state.exchangeState && state.exchangeState[p.seat] && !state.exchangeState[p.seat].done) {
              handleSubmitExchange(p.seat, [], 0);
            } else if (state.phase === 'DISCARD' && state.currentTurn === p.seat) {
              enterDiscardPhase(p.seat, false);
            } else if (state.phase === 'REACTION' && state.reactionPending && state.reactionPending.optionsBySeat[p.seat]) {
              handleReactionDecision(p.seat, 'SKIP');
            }
            syncAllClients();
          }
        } else {
          const idx = lobbyState.seats.findIndex((s) => s.peerId === senderPeerId);
          if (idx > 0) {
            lobbyState.seats[idx] = { name: `AI ${idx}`, peerId: null, isBot: true };
            broadcastLobby();
          }
        }
      } else if (msg.type === 'ACTION' && state) {
        const senderPlayer = state.players.find((pl) => pl.peerId === senderPeerId);
        if (senderPlayer) {
          executeSeatAction(senderPlayer.seat, msg.actionType, msg.payload || {});
        }
      }
      return;
    }

    if (mode === 'online_guest') {
      if (msg.type === 'LOBBY_STATE') {
        lobbyState = msg.lobbyState;
        UI.renderLobby(lobbyState, false);
      } else if (msg.type === 'MATCH_START') {
        mySeat = msg.seat;
        showGameScreen(true);
      } else if (msg.type === 'STATE_SYNC') {
        latestClientView = msg.view;
        mySeat = msg.view.mySeat;
        if (msg.view.phase === 'GAME_OVER') {
          showFinalSettlement(msg.view.players, mySeat);
        } else {
          UI.renderGame(latestClientView);
        }
      } else if (msg.type === 'CALL_BANNER') {
        UI.showCallBanner(msg.text);
        if (String(msg.text || '').includes('리치')) Audio.playRiichi();
        else Audio.playCall();
      } else if (msg.type === 'ROOM_FULL') {
        UI.showToast('방이 가득 찼습니다.');
        exitToTitle();
      } else if (msg.type === 'HOST_DISCONNECTED') {
        UI.showToast('방장과의 연결이 끊어졌습니다.');
        exitToTitle();
      }
    }
  });

  // ---------- DOM Event Listeners & Boot ----------

  function init() {
    refreshStartStats();

    UI.setCallbacks({
      getDiscardPreviewWaits,
      onDiscardTile: (tileId, riichiMode) => dispatchAction('DISCARD', { tileId, riichiMode }),
      onAction: (actionType, payload) => dispatchAction(actionType, payload),
      onPickAugment: (augId) => dispatchAction('PICK_AUGMENT', { augId }),
      onSubmitExchange: (tileIds, preferredSuit) => dispatchAction('SUBMIT_EXCHANGE', { tileIds, preferredSuit }),
      onOpenAugmentsView: () => {
        if (latestClientView) UI.renderAugmentsInspector(latestClientView.players);
      },
    });

    // Mode tabs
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
      if (mode === 'online_host') {
        lobbyState.matchLength = e.target.value;
        broadcastLobby();
      }
    });
    $('lobby-table-rule').addEventListener('change', (e) => {
      if (mode === 'online_host') {
        lobbyState.tableRule = e.target.value;
        broadcastLobby();
      }
    });
    $('lobby-timer-preset').addEventListener('change', (e) => {
      if (mode === 'online_host') {
        lobbyState.timerPreset = e.target.value;
        broadcastLobby();
      }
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

    $('btn-aug-reroll').addEventListener('click', () => dispatchAction('REROLL_AUGMENT'));
    $('btn-res-next').addEventListener('click', () => dispatchAction('NEXT_ROUND'));

    $('btn-augments').addEventListener('click', () => {
      if (latestClientView) UI.renderAugmentsInspector(latestClientView.players);
    });
    $('btn-aug-view-close').addEventListener('click', () => $('modal-augments-view').classList.add('hidden'));

    $('btn-rules').addEventListener('click', () => $('modal-rules').classList.remove('hidden'));
    $('btn-rules-close').addEventListener('click', () => $('modal-rules').classList.add('hidden'));

    const TILE_NUM_KEY = 'augment_mahjong_tile_num_v1';
    let showTileNums = true;
    try {
      const savedNum = localStorage.getItem(TILE_NUM_KEY);
      if (savedNum !== null) showTileNums = savedNum === '1';
    } catch { /* noop */ }

    const applyTileNumsPref = (enabled) => {
      showTileNums = Boolean(enabled);
      document.body.classList.toggle('show-tile-nums', showTileNums);
      const chk = $('chk-tile-nums');
      if (chk) chk.checked = showTileNums;
      const btn = $('btn-tile-nums');
      if (btn) {
        btn.classList.toggle('active', showTileNums);
        btn.textContent = showTileNums ? '🔢 1~9 ON' : '🔢 1~9';
      }
      try {
        localStorage.setItem(TILE_NUM_KEY, showTileNums ? '1' : '0');
      } catch { /* noop */ }
    };
    applyTileNumsPref(showTileNums);

    $('chk-tile-nums').addEventListener('change', (e) => applyTileNumsPref(e.target.checked));
    $('btn-tile-nums').addEventListener('click', () => {
      applyTileNumsPref(!showTileNums);
      Audio.playClick();
    });

    const updateMuteIcon = () => {
      $('btn-mute').textContent = Audio.isMuted() ? '🔇' : '🔊';
    };
    updateMuteIcon();
    $('btn-mute').addEventListener('click', () => {
      Audio.toggleMute();
      updateMuteIcon();
    });

    $('btn-pause').addEventListener('click', () => openPauseMenu(false));
    $('btn-resume').addEventListener('click', resumeFromPause);
    $('btn-restart-pause').addEventListener('click', () => {
      if (mode === 'single') startSingleMatch();
    });
    $('btn-exit-match').addEventListener('click', exitToTitle);

    $('btn-play-again').addEventListener('click', () => {
      if (mode === 'single') startSingleMatch();
      else exitToTitle();
    });
    $('btn-gameover-home').addEventListener('click', exitToTitle);

    // Keyboard shortcuts & Windows Alt guard
    window.addEventListener('keydown', (e) => {
      const inGame = !$('game-screen').classList.contains('hidden');
      if (e.key === 'Alt' && inGame) {
        e.preventDefault();
        return;
      }
      if (!inGame) return;

      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
        if (!$('overlay-pause').classList.contains('hidden')) {
          resumeFromPause();
        } else {
          openPauseMenu(false);
        }
        return;
      }

      if (paused || !latestClientView) return;

      if (e.key === 'Enter') {
        const selId = UI.getSelectedTileId();
        if (selId && latestClientView.phase === 'DISCARD' && latestClientView.currentTurn === latestClientView.mySeat) {
          const rMode = UI.getRiichiSelectMode();
          UI.clearSelection();
          dispatchAction('DISCARD', { tileId: selId, riichiMode: rMode });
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
        UI.toggleRiichiMode('normal');
        UI.renderGame(latestClientView);
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.key === 'Alt' && !$('game-screen').classList.contains('hidden')) {
        e.preventDefault();
      }
    });

    // Single-player auto-pause on blur / visibilitychange / pagehide
    window.addEventListener('blur', () => openPauseMenu(true));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) openPauseMenu(true);
    });
    window.addEventListener('pagehide', () => openPauseMenu(true));

    // iOS Safari pinch/bounce guard inside game screen
    document.addEventListener('touchmove', (e) => {
      if (!$('game-screen').classList.contains('hidden')) {
        const insideScrollable = e.target.closest('.modal-card, .self-rack-row, .river-self');
        if (!insideScrollable) e.preventDefault();
      }
    }, { passive: false });

    // Auto-fill ?room=XXXX from invite URL
    try {
      const params = new URLSearchParams(window.location.search);
      const roomParam = params.get('room');
      if (roomParam) {
        $('input-room-code').value = roomParam.toUpperCase();
        document.querySelector('[data-mode-tab="online"]')?.click();
      }
    } catch { /* noop */ }
  }

  init();
})();
