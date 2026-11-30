(() => {
  'use strict';

  const C = window.RicochetConst;
  const A = window.RicochetAudio;
  const M = window.RicochetMaze;
  const P = window.RicochetPhysics;
  const AI = window.RicochetAI;
  const Net = window.RicochetNet;
  const NetSync = window.RicochetNetSync;
  const R = window.RicochetRenderer;
  const Input = window.RicochetInput;
  const UI = window.RicochetUI;
  const el = UI.el;

  let selectedMode = C.MODES.SOLO;
  let phase = 'title'; // 'title' | 'playing' | 'round_end' | 'paused' | 'gameover'
  let activeMode = C.MODES.SOLO;
  let targetWins = C.DEFAULT_TARGET_WINS;
  let roundNum = 1;
  let matchScores = [0, 0, 0, 0];
  let slotConfigs = [];
  let roundState = null;
  let roundAdvanceTimer = 0;
  let pendingMatchWinner = -1;
  let roundEndIsGuest = false;
  let simSpeed = 1;

  let touchVisible =
    (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
    'ontouchstart' in window;

  function showTouchNow() {
    return touchVisible && activeMode !== C.MODES.SPECTATE;
  }

  function refreshHud() {
    UI.updateHud(roundNum, targetWins, roundState, slotConfigs, matchScores);
  }

  function startMatch(mode, configs, winsGoal, speed = 1) {
    activeMode = mode;
    targetWins = winsGoal;
    simSpeed = mode === C.MODES.SPECTATE ? speed : 1;
    roundNum = 1;
    matchScores = [0, 0, 0, 0];
    slotConfigs = configs;
    NetSync.resetRemoteInputs();
    el.killFeed.innerHTML = '';
    Input.resetAll();
    UI.showOverlay('none', showTouchNow(), 'playing');
    R.resizeCanvas(el.canvas);
    startRound();
  }

  function startRound() {
    roundAdvanceTimer = 0;
    pendingMatchWinner = -1;
    roundEndIsGuest = false;
    const { maze, spawns } = M.createMazeWithSpawns();
    roundState = P.createRoundState(maze, spawns, slotConfigs);
    R.clearRoundFx();
    UI.hideBanner();
    phase = 'playing';
    UI.updateTouchUI(showTouchNow(), phase);
    refreshHud();

    if (activeMode === C.MODES.ONLINE && Net.getRole() === 'host') {
      NetSync.sendRoundStart(roundNum, targetWins, matchScores, slotConfigs, maze, roundState);
    }
  }

  function handleSimEvents(events, broadcast = false) {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.kind === 'fire') {
        R.addMuzzleFx(ev.x, ev.y, ev.angle, ev.slot);
        A.playFire();
      } else if (ev.kind === 'bounce') {
        R.addBounceFx(ev.x, ev.y, ev.nx, ev.ny, ev.bounces, ev.ownerSlot);
        A.playRicochet(ev.bounces);
      } else if (ev.kind === 'expire') {
        R.addExpireFx(ev.x, ev.y, ev.ownerSlot);
      } else if (ev.kind === 'zoneWarn') {
        A.playZoneWarning();
        UI.showBanner('⚠ 자기장 수축 임박!', 2.6, true);
      } else if (ev.kind === 'zoneStart') {
        A.playZoneWarning();
      } else if (ev.kind === 'hit') {
        const victim = slotConfigs[ev.victimSlot];
        R.addHitFx(ev.x, ev.y, ev.victimSlot, ev.cause === 'self');
        A.playHit(ev.cause === 'self');
        if (ev.cause === 'self' && victim) {
          UI.pushKillFeed(`💢 ${victim.name} 도탄 자해! (♥${ev.hp})`, 'self');
        }
        refreshHud();
      } else if (ev.kind === 'kill') {
        const victim = slotConfigs[ev.victimSlot];
        const killer = ev.killerSlot >= 0 ? slotConfigs[ev.killerSlot] : null;
        R.addExplosionFx(ev.x, ev.y, ev.victimSlot, ev.cause === 'self');
        A.playExplosion(ev.cause === 'self');
        if (ev.cause === 'self' && victim) {
          UI.pushKillFeed(`💀 ${victim.name} 도탄 자폭!`, 'self');
        } else if (ev.cause === 'zone' && victim) {
          UI.pushKillFeed(`⚡ ${victim.name} 자기장 폭사!`, 'zone');
        } else if (victim && killer) {
          UI.pushKillFeed(`💥 ${killer.name} → ${victim.name} 격파!`);
        }
        refreshHud();
      }
    }

    if (broadcast && activeMode === C.MODES.ONLINE) {
      NetSync.sendEvents(events);
    }
  }

  function presentRoundEnd(winnerSlot, matchWinner, isGuest) {
    phase = 'round_end';
    roundAdvanceTimer = C.ROUND_BANNER_SEC;
    pendingMatchWinner = matchWinner;
    roundEndIsGuest = isGuest;

    const msg = winnerSlot >= 0 ? `🏆 ${slotConfigs[winnerSlot].name} 라운드 승리!` : '💥 전원 폭파! 무승부!';
    if (winnerSlot >= 0) A.playRoundWin();
    else A.playDraw();

    refreshHud();
    UI.showBanner(msg, C.ROUND_BANNER_SEC, false);
  }

  function finishRound(winnerSlot) {
    if (winnerSlot >= 0) matchScores[winnerSlot]++;
    const matchWinner = winnerSlot >= 0 && matchScores[winnerSlot] >= targetWins ? winnerSlot : -1;
    if (activeMode === C.MODES.ONLINE && Net.getRole() === 'host') {
      NetSync.sendRoundEnd(winnerSlot, matchScores, matchWinner);
    }
    presentRoundEnd(winnerSlot, matchWinner, false);
  }

  function finishMatch(winnerSlot) {
    phase = 'gameover';
    Input.resetAll();
    A.playMatchWin();

    let isNewBest = false;
    if (activeMode === C.MODES.SOLO || activeMode === C.MODES.ONLINE) {
      const mySlot = activeMode === C.MODES.ONLINE ? NetSync.getMyOnlineSlot() : 0;
      isNewBest = UI.recordMatchOutcome(winnerSlot === mySlot);
    }

    const isGuest = activeMode === C.MODES.ONLINE && Net.getRole() === 'guest';
    UI.renderGameover(winnerSlot, roundNum, slotConfigs, matchScores, isNewBest, isGuest);
    UI.showOverlay('gameover', touchVisible, phase);
  }

  function applyGuestRoundStart(msg) {
    roundAdvanceTimer = 0;
    pendingMatchWinner = -1;
    roundEndIsGuest = false;
    activeMode = C.MODES.ONLINE;
    roundNum = msg.round;
    targetWins = msg.targetWins;
    matchScores = msg.scores;
    slotConfigs = msg.slots;

    const maze = M.deserializeMaze(msg.maze);
    const spawns = msg.tanks.map((t) => ({ x: t.x, y: t.y, angle: t.angle }));
    roundState = P.createRoundState(maze, spawns, slotConfigs);
    roundState.tanks.forEach((t, idx) => {
      t.alive = !!msg.tanks[idx].alive;
    });
    R.clearRoundFx();
    UI.hideBanner();
    if (roundNum === 1) el.killFeed.innerHTML = '';
    phase = 'playing';
    UI.showOverlay('none', touchVisible, phase);
    R.resizeCanvas(el.canvas);
    refreshHud();
  }

  function applyGuestRoundEnd(msg) {
    matchScores = msg.scores;
    presentRoundEnd(msg.winnerSlot, msg.matchWinner, true);
  }

  function convertPeerToBot(senderPeerId) {
    slotConfigs.forEach((s) => {
      if (s.peerId === senderPeerId) {
        s.isBot = true;
        s.peerId = null;
        s.name = `${s.name}(AI)`;
        if (roundState && roundState.tanks[s.slot]) {
          roundState.tanks[s.slot].isBot = true;
          roundState.tanks[s.slot].name = s.name;
        }
        UI.pushKillFeed(`🤖 ${s.name} 자동 대타 투입`, 'zone');
      }
    });
  }

  let lastTs = performance.now();
  let physicsAcc = 0;

  function tick(ts) {
    const dt = Math.min(0.1, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;
    UI.tickBanner(dt);

    if (phase === 'playing' || phase === 'round_end') {
      if (phase === 'round_end' && roundAdvanceTimer > 0) {
        roundAdvanceTimer -= dt;
        if (roundAdvanceTimer <= 0) {
          roundAdvanceTimer = 0;
          if (pendingMatchWinner >= 0) {
            finishMatch(pendingMatchWinner);
            return requestAnimationFrame(tick);
          }
          if (!roundEndIsGuest) {
            roundNum++;
            startRound();
          }
        }
      }
      const simDt = dt * simSpeed;
      R.updateFx(simDt);

      const isGuest = activeMode === C.MODES.ONLINE && Net.getRole() === 'guest';
      if (isGuest) {
        const local = Input.consumeInput();
        NetSync.tickGuest(dt, roundState, local);
      } else if (roundState) {
        physicsAcc += simDt;
        const fixedDt = 1 / 60;
        let roundWinner = null;

        while (physicsAcc >= fixedDt) {
          physicsAcc -= fixedDt;
          const local = Input.consumeInput();
          const inputsBySlot = {};

          for (let i = 0; i < slotConfigs.length; i++) {
            const cfg = slotConfigs[i];
            const tank = roundState.tanks[i];
            if (!cfg.active || !tank.alive) continue;

            if (cfg.isBot) {
              inputsBySlot[i] = AI.computeInput(roundState, tank, fixedDt);
            } else if (i === 0) {
              inputsBySlot[i] = local;
            } else {
              inputsBySlot[i] = NetSync.consumeRemoteInput(i);
            }
          }

          const res = P.stepRound(roundState, inputsBySlot, fixedDt);
          handleSimEvents(res.events, true);
          if (phase === 'playing' && res.roundWinner !== null) {
            roundWinner = res.roundWinner;
            break;
          }
        }

        if (activeMode === C.MODES.ONLINE) NetSync.tickHost(dt, roundState);
        refreshHud();
        if (roundWinner !== null) finishRound(roundWinner);
      }

      const highlightSlots =
        activeMode === C.MODES.SPECTATE
          ? []
          : activeMode === C.MODES.ONLINE
            ? [NetSync.getMyOnlineSlot()]
            : [0];
      R.render(el.canvas, roundState, highlightSlots);
    }

    requestAnimationFrame(tick);
  }

  function togglePause() {
    if (phase === 'playing' || phase === 'round_end') {
      Input.resetAll();
      if (activeMode === C.MODES.ONLINE) {
        el.pauseTitle.textContent = '온라인 메뉴';
        el.pauseDesc.textContent = '온라인 대전은 중단되지 않고 실시간 진행됩니다.';
        el.btnRestartMatch.classList.add('hidden');
        UI.showOverlay('pause', touchVisible, phase);
      } else {
        phase = 'paused';
        el.pauseTitle.textContent = '일시정지';
        el.pauseDesc.textContent = '전열을 가다듬고 전장으로 복귀하세요.';
        el.btnRestartMatch.classList.remove('hidden');
        UI.showOverlay('pause', touchVisible, phase);
      }
    } else if (phase === 'paused' || !el.overlayPause.classList.contains('hidden')) {
      resumeGame();
    }
  }

  function resumeGame() {
    if (activeMode !== C.MODES.ONLINE) {
      phase = roundAdvanceTimer > 0 ? 'round_end' : 'playing';
    }
    UI.showOverlay('none', touchVisible, phase);
  }

  function quitToTitle() {
    roundAdvanceTimer = 0;
    pendingMatchWinner = -1;
    roundEndIsGuest = false;
    if (activeMode === C.MODES.ONLINE) NetSync.leaveRoomUI();
    phase = 'title';
    Input.resetAll();
    UI.showOverlay('start', touchVisible, phase);
  }

  function bindEvents() {
    document.querySelectorAll('.mode-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        A.unlock();
        A.playClick();
        selectedMode = btn.dataset.mode;
        UI.selectModeTab(selectedMode);
      });
    });

    el.btnStartSolo.addEventListener('click', () => {
      A.unlock();
      A.playClick();
      const wins = parseInt(el.selectWins.value, 10) || C.DEFAULT_TARGET_WINS;
      startMatch(
        C.MODES.SOLO,
        [
          { slot: 0, name: UI.getNickname(), isBot: false, active: true },
          { slot: 1, name: C.TANK_PRESETS[1].botName, isBot: true, active: true },
          { slot: 2, name: C.TANK_PRESETS[2].botName, isBot: true, active: true },
          { slot: 3, name: C.TANK_PRESETS[3].botName, isBot: true, active: true },
        ],
        wins
      );
    });

    el.btnStartSpectate.addEventListener('click', () => {
      A.unlock();
      A.playClick();
      const wins = parseInt(el.selectWins.value, 10) || C.DEFAULT_TARGET_WINS;
      const speed = parseFloat(el.selectSpectateSpeed.value) || 1;
      startMatch(
        C.MODES.SPECTATE,
        C.TANK_PRESETS.map((p, idx) => {
          const profileKey = C.SPECTATE_PERSONALITIES[idx] || 'balanced';
          const tag = C.AI_PROFILES[profileKey].tag;
          const baseName = p.botName.replace(' 봇', '');
          return {
            slot: idx,
            name: tag ? `${baseName}·${tag}` : p.botName,
            isBot: true,
            aiProfile: profileKey,
            active: true,
          };
        }),
        wins,
        speed
      );
    });

    el.btnTouchToggle.addEventListener('click', () => {
      touchVisible = !touchVisible;
      el.btnTouchToggle.blur();
      UI.updateTouchUI(touchVisible, phase);
    });

    el.btnMute.addEventListener('click', () => {
      A.setMuted(!A.isMuted());
      UI.updateMuteBtn();
      el.btnMute.blur();
    });

    el.btnPause.addEventListener('click', () => {
      el.btnPause.blur();
      togglePause();
    });

    el.btnResume.addEventListener('click', () => resumeGame());
    el.btnRestartMatch.addEventListener('click', () => startMatch(activeMode, slotConfigs, targetWins, simSpeed));
    el.btnQuitTitle.addEventListener('click', quitToTitle);
    el.btnGameoverHome.addEventListener('click', quitToTitle);
    el.btnPlayAgain.addEventListener('click', () => {
      if (activeMode === C.MODES.ONLINE && Net.getRole() !== 'host') return;
      startMatch(activeMode, slotConfigs, targetWins, simSpeed);
    });
  }

  function init() {
    UI.initUiStatic();
    bindEvents();

    const invitedMode = NetSync.init({
      getPhase: () => phase,
      getRoundState: () => roundState,
      getSlotConfigs: () => slotConfigs,
      setSlotConfigs: (s) => (slotConfigs = s),
      setLobbyMeta: (w, s) => {
        targetWins = w;
        slotConfigs = s;
      },
      startMatch,
      refreshHud,
      handleSimEvents,
      applyGuestRoundStart,
      applyGuestRoundEnd,
      convertPeerToBot,
      forceReturnToTitle: () => {
        phase = 'title';
        Input.resetAll();
        UI.showOverlay('start', touchVisible, phase);
      },
    });
    if (invitedMode) selectedMode = invitedMode;

    Input.init({
      stickZone: el.stickZone,
      stickKnob: el.stickKnob,
      fireBtn: el.btnTouchFire,
      isPlaying: () => phase === 'playing' || phase === 'round_end',
      isInputLocked: () => {
        const tag = document.activeElement && document.activeElement.tagName;
        return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
      },
      onPauseKey: togglePause,
      onTouchDetected: () => {
        if (!touchVisible) {
          touchVisible = true;
          UI.updateTouchUI(touchVisible, phase);
        }
      },
      onStartOrActionKey: () => {
        if (phase === 'title' && selectedMode === C.MODES.SOLO) el.btnStartSolo.click();
        else if (phase === 'title' && selectedMode === C.MODES.SPECTATE) el.btnStartSpectate.click();
        else if (phase === 'gameover' && !el.btnPlayAgain.disabled) el.btnPlayAgain.click();
      },
    });

    const handleVisibilityOrBlur = () => {
      Input.resetAll();
      if ((phase === 'playing' || phase === 'round_end') && activeMode !== C.MODES.ONLINE) {
        togglePause();
      }
    };
    window.addEventListener('blur', handleVisibilityOrBlur);
    window.addEventListener('pagehide', handleVisibilityOrBlur);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) handleVisibilityOrBlur();
    });
    window.addEventListener('resize', () => R.resizeCanvas(el.canvas));

    R.resizeCanvas(el.canvas);
    requestAnimationFrame(tick);
  }

  init();
})();
