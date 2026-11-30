(() => {
  'use strict';

  const C = window.RicochetConst;
  const A = window.RicochetAudio;
  const R = window.RicochetRenderer;

  const $ = (id) => document.getElementById(id);

  const el = {
    hud: $('hud'),
    hudRound: $('hud-round'),
    hudTimer: $('hud-timer'),
    hudScores: $('hud-scores'),
    btnTouchToggle: $('btn-touch-toggle'),
    btnMute: $('btn-mute'),
    btnPause: $('btn-pause'),
    canvas: $('game-canvas'),
    killFeed: $('kill-feed'),
    roundBanner: $('round-banner'),
    touchControls: $('touch-controls'),
    stickZone: $('touch-stick-zone'),
    stickKnob: $('touch-stick-knob'),
    btnTouchFire: $('btn-touch-fire'),
    overlayStart: $('overlay-start'),
    overlayPause: $('overlay-pause'),
    overlayGameover: $('overlay-gameover'),
    statBest: $('stat-best-streak'),
    statCur: $('stat-cur-streak'),
    statTotal: $('stat-total-wins'),
    inputNick: $('input-nickname'),
    selectWins: $('select-target-wins'),
    selectSpectateSpeed: $('select-spectate-speed'),
    btnStartSolo: $('btn-start-solo'),
    btnStartSpectate: $('btn-start-spectate'),
    btnCreateRoom: $('btn-create-room'),
    btnJoinRoom: $('btn-join-room'),
    inputRoomCode: $('input-room-code'),
    onlineStatusMsg: $('online-status-msg'),
    onlineEntry: $('online-entry'),
    onlineRoom: $('online-room'),
    roomCodeDisp: $('room-code-display'),
    btnCopyCode: $('btn-copy-code'),
    btnCopyLink: $('btn-copy-link'),
    roomSlotsList: $('room-slots-list'),
    hostControls: $('host-controls'),
    chkFillBots: $('chk-fill-bots'),
    btnStartOnline: $('btn-start-online'),
    guestWaitMsg: $('guest-wait-msg'),
    btnLeaveRoom: $('btn-leave-room'),
    pauseTitle: $('pause-title'),
    pauseDesc: $('pause-desc'),
    btnResume: $('btn-resume'),
    btnRestartMatch: $('btn-restart-match'),
    btnQuitTitle: $('btn-quit-title'),
    gameoverTitle: $('gameover-title'),
    gameoverSub: $('gameover-subtitle'),
    gameoverStandings: $('gameover-standings'),
    newRecordTag: $('new-record-tag'),
    btnPlayAgain: $('btn-play-again'),
    btnGameoverHome: $('btn-gameover-home'),
    versionTag: $('version-tag'),
  };

  let stats = loadStats();
  let bannerTimer = 0;

  function loadStats() {
    const def = { bestStreak: 0, curStreak: 0, totalWins: 0, matchesPlayed: 0 };
    try {
      const raw = JSON.parse(localStorage.getItem(C.STORAGE_KEYS.STATS) || 'null');
      const best = parseInt(localStorage.getItem(C.STORAGE_KEYS.BEST_STREAK) || '0', 10) || 0;
      if (raw && typeof raw === 'object') {
        return {
          bestStreak: Math.max(best, raw.bestStreak || 0),
          curStreak: raw.curStreak || 0,
          totalWins: raw.totalWins || 0,
          matchesPlayed: raw.matchesPlayed || 0,
        };
      }
      return { ...def, bestStreak: best };
    } catch {
      return def;
    }
  }

  function saveStats() {
    try {
      localStorage.setItem(C.STORAGE_KEYS.STATS, JSON.stringify(stats));
      localStorage.setItem(C.STORAGE_KEYS.BEST_STREAK, String(stats.bestStreak));
    } catch {
      /* noop */
    }
    renderStats();
  }

  function renderStats() {
    el.statBest.textContent = `${stats.bestStreak}연승`;
    el.statCur.textContent = `${stats.curStreak}연승`;
    el.statTotal.textContent = `${stats.totalWins}승`;
  }

  function recordMatchOutcome(didWin) {
    let isNewBest = false;
    stats.matchesPlayed++;
    if (didWin) {
      stats.totalWins++;
      stats.curStreak++;
      if (stats.curStreak > stats.bestStreak) {
        stats.bestStreak = stats.curStreak;
        isNewBest = true;
      }
    } else {
      stats.curStreak = 0;
    }
    saveStats();
    return isNewBest;
  }

  function getNickname() {
    const nick = (el.inputNick.value || '').trim().slice(0, 12) || '플레이어';
    try {
      localStorage.setItem(C.STORAGE_KEYS.NICKNAME, nick);
    } catch {
      /* noop */
    }
    return nick;
  }

  function setOnlineMsg(msg, isError = false) {
    el.onlineStatusMsg.textContent = msg;
    el.onlineStatusMsg.classList.toggle('error', isError);
  }

  function updateTouchUI(touchVisible, phase) {
    const show = touchVisible && (phase === 'playing' || phase === 'round_end' || phase === 'paused');
    el.touchControls.classList.toggle('hidden', !show);
    el.btnTouchToggle.classList.toggle('active', touchVisible);
    R.resizeCanvas(el.canvas);
  }

  function updateMuteBtn() {
    el.btnMute.textContent = A.isMuted() ? '🔇' : '🔊';
  }

  function showOverlay(name, touchVisible, phase) {
    el.overlayStart.classList.toggle('hidden', name !== 'start');
    el.overlayPause.classList.toggle('hidden', name !== 'pause');
    el.overlayGameover.classList.toggle('hidden', name !== 'gameover');
    el.hud.classList.toggle('hidden', name === 'start');
    updateTouchUI(touchVisible, phase);
  }

  function pushKillFeed(text, kind = 'normal') {
    const item = document.createElement('div');
    item.className = `kill-item ${kind}`;
    item.textContent = text;
    el.killFeed.appendChild(item);
    while (el.killFeed.children.length > 4) {
      el.killFeed.removeChild(el.killFeed.firstChild);
    }
    setTimeout(() => {
      if (item.parentNode === el.killFeed) el.killFeed.removeChild(item);
    }, 3400);
  }

  function showBanner(text, duration = 2.0, warn = false) {
    el.roundBanner.textContent = text;
    el.roundBanner.classList.toggle('warn', warn);
    el.roundBanner.classList.remove('hidden');
    bannerTimer = duration;
  }

  function hideBanner() {
    el.roundBanner.classList.add('hidden');
    bannerTimer = 0;
  }

  function tickBanner(dt) {
    if (bannerTimer > 0) {
      bannerTimer -= dt;
      if (bannerTimer <= 0) hideBanner();
    }
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }

  function updateHud(roundNum, targetWins, roundState, slotConfigs, matchScores) {
    el.hudRound.textContent = `R${roundNum} · ${targetWins}승 선취`;
    if (roundState) {
      const t = roundState.roundElapsed;
      el.hudTimer.textContent = roundState.zoneActive
        ? `⚠ 자기장 ${formatTime(t)}`
        : roundState.zoneWarned
          ? `⏳ 자기장 임박 ${formatTime(t)}`
          : formatTime(t);
      el.hudTimer.classList.toggle('warn', roundState.zoneWarned && !roundState.zoneActive);
      el.hudTimer.classList.toggle('danger', roundState.zoneActive);
    }

    el.hudScores.innerHTML = '';
    slotConfigs.forEach((cfg, idx) => {
      if (!cfg.active) return;
      const preset = C.TANK_PRESETS[idx];
      const tank = roundState && roundState.tanks[idx];
      const chip = document.createElement('div');
      chip.className = `score-chip${tank && !tank.alive ? ' dead' : ''}`;
      const dot = document.createElement('span');
      dot.className = 'score-dot';
      dot.style.background = preset.body;
      const nameSpan = document.createElement('span');
      nameSpan.className = 'score-name';
      nameSpan.textContent = cfg.name;
      const hpSpan = document.createElement('span');
      hpSpan.className = 'score-hp';
      const maxHp = (tank && tank.maxHp) || C.TANK_MAX_HP;
      const curHp = tank ? Math.max(0, tank.hp) : 0;
      hpSpan.textContent = curHp > 0 ? '♥'.repeat(curHp) + '♡'.repeat(Math.max(0, maxHp - curHp)) : '✕';
      const winsSpan = document.createElement('span');
      winsSpan.className = 'score-wins';
      winsSpan.textContent = String(matchScores[idx]);
      chip.append(dot, nameSpan, hpSpan, winsSpan);
      el.hudScores.appendChild(chip);
    });
  }

  function renderOnlineLobby(slots) {
    el.roomSlotsList.innerHTML = '';
    slots.forEach((s, idx) => {
      const preset = C.TANK_PRESETS[idx];
      const li = document.createElement('li');
      li.className = `room-slot-item${s.active ? '' : ' empty'}`;
      const roleLabel = !s.active ? '비어 있음' : s.isBot ? 'AI 봇' : idx === 0 ? '방장' : '플레이어';
      const dot = document.createElement('span');
      dot.className = 'slot-dot';
      dot.style.background = preset.body;
      const nameSpan = document.createElement('span');
      nameSpan.textContent = s.active ? s.name : '빈 슬롯';
      const roleSpan = document.createElement('span');
      roleSpan.className = 'slot-role';
      roleSpan.textContent = roleLabel;
      li.append(dot, nameSpan, roleSpan);
      el.roomSlotsList.appendChild(li);
    });
    const activeCount = slots.filter((s) => s.active).length;
    el.btnStartOnline.disabled = activeCount < 2;
  }

  function renderGameover(winnerSlot, roundNum, slotConfigs, matchScores, isNewBest, isGuest) {
    const winnerCfg = slotConfigs[winnerSlot];
    el.gameoverTitle.textContent = `🏆 ${winnerCfg.name} 최종 우승!`;
    el.gameoverSub.textContent = `${roundNum}라운드 승부 끝에 최후의 승자가 결정되었습니다.`;
    el.newRecordTag.classList.toggle('hidden', !isNewBest);

    const ranked = slotConfigs
      .filter((s) => s.active)
      .map((s) => ({ ...s, wins: matchScores[s.slot] }))
      .sort((a, b) => b.wins - a.wins);

    el.gameoverStandings.innerHTML = '';
    ranked.forEach((r, idx) => {
      const preset = C.TANK_PRESETS[r.slot];
      const row = document.createElement('div');
      row.className = `standing-row${r.slot === winnerSlot ? ' winner' : ''}`;
      const rankSpan = document.createElement('span');
      rankSpan.className = 'standing-rank';
      rankSpan.textContent = idx === 0 ? '👑' : `${idx + 1}위`;
      const dot = document.createElement('span');
      dot.className = 'slot-dot';
      dot.style.background = preset.body;
      const nameSpan = document.createElement('span');
      nameSpan.textContent = r.name;
      const scoreSpan = document.createElement('span');
      scoreSpan.className = 'standing-score';
      scoreSpan.textContent = `${r.wins}승`;
      row.append(rankSpan, dot, nameSpan, scoreSpan);
      el.gameoverStandings.appendChild(row);
    });

    el.btnPlayAgain.disabled = isGuest;
    el.btnPlayAgain.textContent = isGuest ? '방장의 재대결 대기 중...' : '다시 대결하기';
  }

  function selectModeTab(mode) {
    document.querySelectorAll('.mode-tab').forEach((b) => {
      const active = b.dataset.mode === mode;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', String(active));
    });
    $('panel-solo').classList.toggle('hidden', mode !== C.MODES.SOLO);
    $('panel-online').classList.toggle('hidden', mode !== C.MODES.ONLINE);
    $('panel-spectate').classList.toggle('hidden', mode !== C.MODES.SPECTATE);
  }

  function copyWithFeedback(text, btn, defaultLabel) {
    if (!text) return;
    const ok = () => {
      btn.textContent = '복사됨!';
      setTimeout(() => (btn.textContent = defaultLabel), 1500);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(ok).catch(() => fallbackCopy(text, ok));
    } else {
      fallbackCopy(text, ok);
    }
  }

  function fallbackCopy(text, onDone) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      onDone();
    } catch {
      /* noop */
    }
  }

  function initUiStatic() {
    document.querySelectorAll('.version-tag').forEach((t) => (t.textContent = `v${C.APP_VERSION}`));
    renderStats();
    updateMuteBtn();
    try {
      const savedNick = localStorage.getItem(C.STORAGE_KEYS.NICKNAME);
      if (savedNick) el.inputNick.value = savedNick;
    } catch {
      /* noop */
    }
  }

  window.RicochetUI = {
    el,
    initUiStatic,
    getNickname,
    setOnlineMsg,
    updateTouchUI,
    updateMuteBtn,
    showOverlay,
    pushKillFeed,
    showBanner,
    hideBanner,
    tickBanner,
    hasActiveBanner: () => bannerTimer > 0,
    updateHud,
    renderOnlineLobby,
    renderGameover,
    recordMatchOutcome,
    selectModeTab,
    copyWithFeedback,
  };
})();
