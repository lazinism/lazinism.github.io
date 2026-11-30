(() => {
  'use strict';

  const APP_VERSION = 'v1.2.3';
  const STORAGE_BEST_KEY = 'bridge_blitz_best_score_v1';

  const LOGICAL_W = 450;
  const ROAD_LEFT = 22;
  const ROAD_RIGHT = LOGICAL_W - 22;
  const ROAD_W = ROAD_RIGHT - ROAD_LEFT;
  const LANE_LEFT_X = ROAD_LEFT + ROAD_W * 0.25;
  const LANE_RIGHT_X = ROAD_LEFT + ROAD_W * 0.75;
  const LANE_MID_X = LOGICAL_W * 0.5;

  const MAX_BULLETS = 160;
  const MAX_PARTICLES = 130;
  const MAX_POPUPS = 24;
  const MAX_SHOCKWAVES = 14;
  const MAX_SQUAD = 1e15;
  const MAX_BASE_DMG = 1e15;
  const OVERDRIVE_DURATION = 8.0;

  const WEAPON_IDS = ['rifle', 'minigun', 'shotgun', 'laser', 'rocket'];

  // All 5 weapons are equal-footing playstyles; each levels up independently via Weapon Bubbles!
  const WEAPONS = {
    rifle: {
      id: 'rifle',
      name: '라이플',
      icon: '🔫',
      fireRate: 6.2,
      dmgScale: 1.55,
      bulletSpeed: 840,
      color: '#fde047',
      glow: '#f59e0b',
      pellets: 1,
      spread: 0.015,
      pierce: 1,
      splash: 0,
    },
    minigun: {
      id: 'minigun',
      name: '미니건',
      icon: '🔥',
      fireRate: 10.2,
      dmgScale: 0.94,
      bulletSpeed: 860,
      color: '#fb923c',
      glow: '#f97316',
      pellets: 1,
      spread: 0.068,
      pierce: 1,
      splash: 0,
    },
    shotgun: {
      id: 'shotgun',
      name: '샷건',
      icon: '💥',
      fireRate: 3.1,
      dmgScale: 3.15,
      bulletSpeed: 740,
      color: '#fef08a',
      glow: '#eab308',
      pellets: 5,
      spread: 0.27,
      pierce: 1,
      splash: 0,
    },
    laser: {
      id: 'laser',
      name: '레이저',
      icon: '⚡',
      fireRate: 4.5,
      dmgScale: 1.85,
      bulletSpeed: 980,
      color: '#67e8f9',
      glow: '#06b6d4',
      pellets: 1,
      spread: 0.01,
      pierce: 4,
      splash: 0,
    },
    rocket: {
      id: 'rocket',
      name: '로켓포',
      icon: '🚀',
      fireRate: 2.8,
      dmgScale: 2.95,
      bulletSpeed: 860,
      color: '#fda4af',
      glow: '#f43f5e',
      pellets: 1,
      spread: 0.018,
      pierce: 1,
      splash: 106,
    },
  };

  function createInitialWeaponLevels() {
    return { rifle: 1, minigun: 0, shotgun: 0, laser: 0, rocket: 0 };
  }

  function getCurrentWeapon() {
    return WEAPONS[state.player.weaponId] || WEAPONS.rifle;
  }

  function getWeaponLevel(weaponId) {
    return (state.player.weaponLevels && state.player.weaponLevels[weaponId]) || 0;
  }

  function getWeaponLevelMult(lv) {
    return 1 + Math.max(0, lv - 1) * 0.34;
  }

  function getEffectiveWeaponStats(weaponId, lv) {
    const w = WEAPONS[weaponId] || WEAPONS.rifle;
    const effLv = Math.max(1, lv);
    return {
      pellets: w.id === 'shotgun' ? w.pellets + (effLv >= 5 ? 2 : effLv >= 3 ? 1 : 0) : w.pellets,
      pierce:
        w.id === 'laser'
          ? w.pierce + (effLv >= 5 ? 2 : effLv >= 3 ? 1 : 0)
          : w.id === 'rifle' && effLv >= 4
            ? 2
            : w.pierce,
      splash: w.splash > 0 ? Math.min(142, w.splash + (effLv - 1) * 7) : 0,
    };
  }

  function formatWeaponLabel(weaponId, lv) {
    const w = WEAPONS[weaponId] || WEAPONS.rifle;
    return `${w.name} Lv.${Math.max(1, lv)}`;
  }

  function formatCompact(n) {
    const abs = Math.abs(n);
    const sign = n < 0 ? '-' : '';
    if (abs < 10000) return Math.round(n).toLocaleString();
    const units = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi'];
    let val = abs;
    let u = 0;
    while (val >= 999.95 && u < units.length - 1) {
      val /= 1000;
      u++;
    }
    if (val >= 1000) return `${sign}${abs.toExponential(1)}`;
    const decimals = val >= 100 ? 0 : val >= 10 ? 1 : 2;
    return `${sign}${val.toFixed(decimals)}${units[u]}`;
  }

  // Sub-linear squad growth chunk: feels impactful at every size without exploding to trillions!
  function getSquadChunk(sq) {
    return Math.max(4, Math.round(Math.pow(Math.max(1, sq), 0.72) * 1.15));
  }

  function getEstimatedPlayerDPS() {
    const p = state.player;
    const w = getCurrentWeapon();
    const lvMult = getWeaponLevelMult(getWeaponLevel(p.weaponId));
    const volleyPower = p.baseDmg * w.dmgScale * lvMult * (0.72 + p.squad * 0.42);
    return Math.max(80, volleyPower * w.fireRate * p.rofMult);
  }

  function getStageScaleMult() {
    const progress = clamp(state.stageTime / Math.max(1, state.stageDuration), 0, 1);
    return Math.pow(2.55, state.stage - 1) * (1 + progress * 0.5);
  }

  function updateDirector(dt) {
    const dir = state.director;
    dir.recentLoss = Math.max(0, dir.recentLoss - dt * 0.085);
    dir.cleanStreak += dt;

    const progress = clamp(state.stageTime / Math.max(1, state.stageDuration), 0, 1);
    const expectedDps = 420 * Math.pow(2.9, state.stage - 1) * (0.65 + progress * 0.9);
    const dpsRatio = clamp(getEstimatedPlayerDPS() / Math.max(1, expectedDps), 0.25, 4.0);
    const powerScore = Math.log2(dpsRatio) * 0.42; // -0.84 .. +0.84
    const streakBonus = clamp((dir.cleanStreak - 8) / 28, 0, 0.35);
    const fragilePenalty =
      state.stage >= 2 && state.player.squad <= 10
        ? 0.55
        : state.player.squad <= 4
          ? 0.45
          : 0;
    const lossPenalty = clamp(dir.recentLoss * 0.85, 0, 1.05);

    const targetPressure = clamp(powerScore + streakBonus - lossPenalty - fragilePenalty, -1.0, 1.0);
    dir.pressure += (targetPressure - dir.pressure) * Math.min(1, dt * 0.65);
  }

  function getDirectorMods() {
    const p = state.director.pressure;
    return {
      pressure: p,
      enemyHpMult: p < 0 ? 1 + p * 0.28 : 1 + p * 0.18,
      enemySpeedMult: p < 0 ? 1 + p * 0.08 : 1 + p * 0.05,
      bossHpMult: p < 0 ? 1 + p * 0.18 : 1 + p * 0.12,
      enemyCountDelta: Math.round(p * 1.8),
      gateCostMult: p < 0 ? 1 + p * 0.22 : 1 + p * 0.14,
      recoveryMode: p <= -0.25,
      challengeMode: p >= 0.35,
    };
  }

  const BOSS_NAMES = [
    'IRON TITAN',
    'CRIMSON JUGGERNAUT',
    'OBSIDIAN DREADNOUGHT',
    'CYBER OVERLORD',
    'OMEGA COLOSSUS',
  ];

  // DOM References
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const shellEl = document.getElementById('game-shell');

  const hudEl = document.getElementById('hud');
  const hudStageEl = document.getElementById('hud-stage-val');
  const hudScoreEl = document.getElementById('hud-score-val');
  const hudWeaponIconEl = document.getElementById('hud-weapon-icon');
  const hudWeaponNameEl = document.getElementById('hud-weapon-name');
  const hudDmgEl = document.getElementById('hud-dmg-val');
  const hudRofEl = document.getElementById('hud-rof-val');
  const hudRofChipEl = document.getElementById('hud-rof-chip');
  const hudRofFillEl = document.getElementById('hud-rof-fill');
  const progressWrapEl = document.getElementById('progress-wrap');
  const progressLabelEl = document.getElementById('progress-label');
  const progressValEl = document.getElementById('progress-val');
  const progressFillEl = document.getElementById('progress-fill');

  const bossBannerEl = document.getElementById('boss-banner');
  const bossBannerNameEl = document.getElementById('boss-banner-name');
  const touchBarEl = document.getElementById('touch-bar');
  const touchKnobEl = document.getElementById('touch-knob');

  const overlayStart = document.getElementById('overlay-start');
  const overlayPause = document.getElementById('overlay-pause');
  const overlayGameOver = document.getElementById('overlay-gameover');

  const startBestEl = document.getElementById('start-best-score');
  document.querySelectorAll('.version-tag').forEach((el) => {
    el.textContent = APP_VERSION;
  });
  const resScoreEl = document.getElementById('res-score');
  const resBestEl = document.getElementById('res-best');
  const resStageEl = document.getElementById('res-stage');
  const resMaxSquadEl = document.getElementById('res-max-squad');
  const resKillsEl = document.getElementById('res-kills');
  const resBossesEl = document.getElementById('res-bosses');
  const newRecordTagEl = document.getElementById('new-record-tag');
  const gameoverReasonEl = document.getElementById('gameover-reason');

  const btnStart = document.getElementById('btn-start');
  const btnPause = document.getElementById('btn-pause');
  const btnMute = document.getElementById('btn-mute');
  const btnResume = document.getElementById('btn-resume');
  const btnRestartPause = document.getElementById('btn-restart-pause');
  const btnRetry = document.getElementById('btn-retry');

  const sfx = new window.SoundFX();

  // Utility helpers
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const rand = (min, max) => min + Math.random() * (max - min);
  const randInt = (min, max) => Math.floor(rand(min, max + 1));

  function roundRectPath(c, x, y, w, h, r) {
    const rad = Math.min(r, w * 0.5, h * 0.5);
    c.beginPath();
    c.moveTo(x + rad, y);
    c.arcTo(x + w, y, x + w, y + h, rad);
    c.arcTo(x + w, y + h, x, y + h, rad);
    c.arcTo(x, y + h, x, y, rad);
    c.arcTo(x, y, x + w, y, rad);
    c.closePath();
  }

  function loadBestScore() {
    try {
      return parseInt(localStorage.getItem(STORAGE_BEST_KEY) || '0', 10) || 0;
    } catch {
      return 0;
    }
  }

  function saveBestScore(score) {
    try {
      localStorage.setItem(STORAGE_BEST_KEY, String(score));
    } catch {
      // Ignore storage failures in private browsing
    }
  }

  // Main Game State
  const state = {
    mode: 'menu', // 'menu' | 'playing' | 'paused' | 'gameover'
    logicalH: 800,
    dpr: 1,
    scaleX: 1,
    time: 0,
    roadOffset: 0,
    shakeTime: 0,
    shakeMag: 0,
    flashAlpha: 0,
    flashColor: '#ffffff',

    bestScore: loadBestScore(),
    score: 0,
    stage: 1,
    stageTime: 0,
    stageDuration: 34,
    kills: 0,
    bossesDefeated: 0,
    maxSquad: 3,

    // Boss state
    bossActive: false,
    bossWarningTimer: 0,
    bossEntity: null,

    // Wave spawning
    waveTimer: 0,
    waveIndex: 0,
    nextPairId: 1,
    bossSupportTimer: 0,
    weaponBarrelCooldown: 0,
    weaponBag: [],

    // Adaptive Difficulty Director (-1: Comeback Assist, 0: Balanced, +1: Escalated Challenge)
    director: {
      pressure: 0,
      recentLoss: 0,
      cleanStreak: 0,
    },

    // Player Squad
    player: {
      x: LANE_MID_X,
      y: 660,
      squad: 4,
      baseDmg: 10,
      rofMult: 1.0,
      weaponId: 'rifle',
      weaponLevels: createInitialWeaponLevels(),
      shield: 0,
      overdriveTimer: 0,
      fireCooldown: 0,
      hitFlash: 0,
      badgePop: 0,
      badgePopGood: true,
    },

    // Entity collections
    bullets: [],
    gates: [],
    barrels: [],
    enemies: [],
    particles: [],
    popups: [],
    shockwaves: [],

    // Input
    keys: { left: false, right: false },
    pointer: {
      active: false,
      id: null,
      lastClientX: 0,
    },
  };

  startBestEl.textContent = state.bestScore.toLocaleString();

  // Canvas Resize
  function resizeCanvas() {
    const rect = shellEl.getBoundingClientRect();
    const aspect = rect.height / Math.max(1, rect.width);
    state.logicalH = clamp(Math.round(LOGICAL_W * aspect), 680, 940);
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(LOGICAL_W * state.dpr);
    canvas.height = Math.round(state.logicalH * state.dpr);
    state.scaleX = LOGICAL_W / Math.max(1, rect.width);

    state.player.y = state.logicalH - 134;
    updateTouchKnob();
  }

  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();

  // Visual formation offsets for up to 42 rendered soldiers
  const FORMATION_OFFSETS = [];
  (function buildFormation() {
    FORMATION_OFFSETS.push({ dx: 0, dy: 0 });
    const ringCounts = [6, 11, 15, 18];
    const ringRadii = [12, 23, 34, 44];
    for (let r = 0; r < ringCounts.length; r++) {
      const count = ringCounts[r];
      const rad = ringRadii[r];
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + (r % 2) * 0.25;
        FORMATION_OFFSETS.push({
          dx: Math.cos(angle) * rad,
          dy: Math.sin(angle) * rad * 0.7,
        });
      }
    }
  })();

  function getVisualCount(squad) {
    if (squad <= 0) return 0;
    if (squad <= 18) return squad;
    return Math.min(FORMATION_OFFSETS.length, 18 + Math.floor(Math.sqrt(squad - 18) * 3.1));
  }

  function getSquadHalfWidth() {
    const vis = getVisualCount(state.player.squad);
    if (vis <= 1) return 14;
    if (vis <= 7) return 24;
    if (vis <= 18) return 36;
    if (vis <= 32) return 48;
    return 56;
  }

  function addShake(mag, duration = 0.18) {
    state.shakeMag = Math.max(state.shakeMag, mag);
    state.shakeTime = Math.max(state.shakeTime, duration);
  }

  function addFlash(color, alpha = 0.28) {
    state.flashColor = color;
    state.flashAlpha = Math.max(state.flashAlpha, alpha);
  }

  function spawnPopup(x, y, text, color = '#ffffff', size = 16) {
    if (state.popups.length >= MAX_POPUPS) {
      state.popups.shift();
    }
    state.popups.push({
      x,
      y,
      text,
      color,
      size,
      vy: -58,
      life: 0.85,
      maxLife: 0.85,
    });
  }

  function spawnParticles(x, y, color, count = 8, speed = 130, radius = 3.2) {
    const room = MAX_PARTICLES - state.particles.length;
    if (room <= 0) return;
    const actual = Math.min(count, room);
    for (let i = 0; i < actual; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = rand(speed * 0.35, speed);
      state.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        color,
        r: rand(radius * 0.55, radius * 1.25),
        life: rand(0.24, 0.52),
        maxLife: 0.52,
      });
    }
  }

  function spawnShockwave(x, y, maxRadius, color) {
    if (state.shockwaves.length >= MAX_SHOCKWAVES) return;
    state.shockwaves.push({
      x,
      y,
      r: 8,
      maxR: maxRadius,
      color,
      life: 0.34,
      maxLife: 0.34,
    });
  }

  // Reset & Start Game
  function resetGame() {
    state.time = 0;
    state.roadOffset = 0;
    state.shakeTime = 0;
    state.shakeMag = 0;
    state.flashAlpha = 0;

    state.score = 0;
    state.stage = 1;
    state.stageTime = 0;
    state.stageDuration = 34;
    state.kills = 0;
    state.bossesDefeated = 0;
    state.maxSquad = 4;

    state.bossActive = false;
    state.bossWarningTimer = 0;
    state.bossEntity = null;
    state.waveTimer = 3.2;
    state.waveIndex = 0;
    state.bossSupportTimer = 0;
    state.weaponBarrelCooldown = 4.5;
    state.weaponBag = [];
    state.director.pressure = 0;
    state.director.recentLoss = 0;
    state.director.cleanStreak = 0;

    state.player.x = LANE_MID_X;
    state.player.y = state.logicalH - 134;
    state.player.squad = 4;
    state.player.baseDmg = 10;
    state.player.rofMult = 1.0;
    state.player.weaponId = 'rifle';
    state.player.weaponLevels = createInitialWeaponLevels();
    state.player.shield = 0;
    state.player.overdriveTimer = 0;
    state.player.fireCooldown = 0;
    state.player.hitFlash = 0;
    state.player.badgePop = 0;

    state.bullets.length = 0;
    state.gates.length = 0;
    state.barrels.length = 0;
    state.enemies.length = 0;
    state.particles.length = 0;
    state.popups.length = 0;
    state.shockwaves.length = 0;

    bossBannerEl.classList.add('hidden');
    progressWrapEl.classList.remove('boss-mode');
    for (const k in hudCache) delete hudCache[k];
    updateHUD();
    updateTouchKnob();
  }

  function startGame() {
    sfx.init();
    resetGame();
    state.mode = 'playing';
    overlayStart.classList.add('hidden');
    overlayPause.classList.add('hidden');
    overlayGameOver.classList.add('hidden');
    hudEl.classList.remove('hidden');
    touchBarEl.classList.remove('hidden');

    // Immediate opening choice gate so action starts on second 1!
    spawnOpeningEncounter();
  }

  function pauseGame() {
    if (state.mode !== 'playing') return;
    state.mode = 'paused';
    overlayPause.classList.remove('hidden');
  }

  function resumeGame() {
    if (state.mode !== 'paused') return;
    sfx.init();
    state.mode = 'playing';
    overlayPause.classList.add('hidden');
    lastFrameTime = performance.now();
  }

  function triggerGameOver(reason = '적 군대가 방어선을 돌파했습니다.') {
    if (state.mode === 'gameover') return;
    state.mode = 'gameover';
    sfx.playGameOver();
    addShake(12, 0.35);
    addFlash('#ef4444', 0.42);

    const isNewRecord = state.score > state.bestScore;
    if (isNewRecord) {
      state.bestScore = state.score;
      saveBestScore(state.bestScore);
      startBestEl.textContent = state.bestScore.toLocaleString();
    }

    gameoverReasonEl.textContent = reason;
    resScoreEl.textContent = state.score.toLocaleString();
    resBestEl.textContent = state.bestScore.toLocaleString();
    resStageEl.textContent = String(state.stage);
    resMaxSquadEl.textContent = formatCompact(state.maxSquad);
    resKillsEl.textContent = String(state.kills);
    resBossesEl.textContent = String(state.bossesDefeated);
    newRecordTagEl.classList.toggle('hidden', !isNewRecord);

    bossBannerEl.classList.add('hidden');
    touchBarEl.classList.add('hidden');
    overlayGameOver.classList.remove('hidden');
  }

  // HUD Updates (dirty-checked to avoid redundant DOM writes each frame)
  const hudCache = Object.create(null);

  function setTextCached(key, el, val) {
    if (hudCache[key] !== val) {
      hudCache[key] = val;
      el.textContent = val;
    }
  }

  function updateHUD() {
    const p = state.player;
    const w = getCurrentWeapon();
    const lv = getWeaponLevel(p.weaponId);
    setTextCached('stage', hudStageEl, String(state.stage));
    setTextCached('score', hudScoreEl, state.score.toLocaleString());
    setTextCached('wIcon', hudWeaponIconEl, w.icon);
    setTextCached('wName', hudWeaponNameEl, formatWeaponLabel(p.weaponId, lv));

    const lvMult = getWeaponLevelMult(lv);
    const powerRatio = (w.fireRate * w.dmgScale) / 9.6;
    const shownDmg = Math.round(p.baseDmg * powerRatio * lvMult);
    const isOverdrive = p.overdriveTimer > 0;
    const rofDisplay = isOverdrive ? p.rofMult * 1.65 : p.rofMult;
    setTextCached('dmg', hudDmgEl, formatCompact(shownDmg));
    setTextCached('rof', hudRofEl, `${rofDisplay.toFixed(1)}x`);

    if (hudCache.overdriveActive !== isOverdrive) {
      hudCache.overdriveActive = isOverdrive;
      hudRofChipEl.classList.toggle('overdrive-active', isOverdrive);
    }
    const odPct = isOverdrive
      ? `${(Math.round(clamp(p.overdriveTimer / OVERDRIVE_DURATION, 0, 1) * 200) / 2).toFixed(1)}%`
      : '0%';
    if (hudCache.odWidth !== odPct) {
      hudCache.odWidth = odPct;
      hudRofFillEl.style.width = odPct;
    }

    const isBoss = Boolean(state.bossActive && state.bossEntity && state.bossEntity.hp > 0);
    if (hudCache.bossMode !== isBoss) {
      hudCache.bossMode = isBoss;
      progressWrapEl.classList.toggle('boss-mode', isBoss);
    }

    if (isBoss) {
      const pct = clamp((state.bossEntity.hp / state.bossEntity.maxHp) * 100, 0, 100);
      setTextCached('pLabel', progressLabelEl, `BOSS · ${state.bossEntity.name}`);
      setTextCached('pVal', progressValEl, `${formatCompact(Math.ceil(state.bossEntity.hp))} HP`);
      const widthStr = `${pct.toFixed(1)}%`;
      if (hudCache.pWidth !== widthStr) {
        hudCache.pWidth = widthStr;
        progressFillEl.style.width = widthStr;
      }
    } else {
      const pct = clamp((state.stageTime / state.stageDuration) * 100, 0, 100);
      setTextCached('pLabel', progressLabelEl, `STAGE ${state.stage} 진행도`);
      setTextCached('pVal', progressValEl, `${Math.floor(pct)}%`);
      const widthStr = `${Math.floor(pct)}%`;
      if (hudCache.pWidth !== widthStr) {
        hudCache.pWidth = widthStr;
        progressFillEl.style.width = widthStr;
      }
    }
  }

  function updateTouchKnob() {
    const minX = ROAD_LEFT + 22;
    const maxX = ROAD_RIGHT - 22;
    const ratio = clamp((state.player.x - minX) / Math.max(1, maxX - minX), 0, 1);
    const pct = 10 + ratio * 80;
    touchKnobEl.style.left = `${pct}%`;
  }

  // Entity Factories
  function getGateSpeed() {
    return Math.min(126, 74 + (state.stage - 1) * 5.5);
  }

  function getSafeGateSpawnY(side, baseY = -70) {
    let y = baseY;
    const minX = side === 'right' ? LANE_MID_X - 8 : ROAD_LEFT;
    const maxX = side === 'left' ? LANE_MID_X + 8 : ROAD_RIGHT;
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.type === 'boss') continue;
      if (e.x + e.r >= minX && e.x - e.r <= maxX && e.y < 140) {
        y = Math.min(y, e.y - e.r - 120 - 64);
      }
    }
    for (let i = 0; i < state.barrels.length; i++) {
      const bar = state.barrels[i];
      if (bar.x + bar.r >= minX && bar.x - bar.r <= maxX && bar.y < 160) {
        y = Math.min(y, bar.y - bar.r - 110 - 64);
      }
    }
    for (let i = 0; i < state.gates.length; i++) {
      const g = state.gates[i];
      if (g.triggered) continue;
      if (g.x + g.w >= minX && g.x <= maxX && g.y < 140) {
        y = Math.min(y, g.y - 120 - 64);
      }
    }
    return y;
  }

  function getSafeBarrelSpawnY(x, baseY = -54, r = 28) {
    let y = baseY;
    for (let i = 0; i < state.gates.length; i++) {
      const g = state.gates[i];
      if (g.triggered) continue;
      if (x + r + 10 >= g.x && x - r - 10 <= g.x + g.w && g.y < 180) {
        y = Math.min(y, g.y - r - 115);
      }
    }
    for (let i = 0; i < state.barrels.length; i++) {
      const bar = state.barrels[i];
      if (Math.abs(x - bar.x) < r + bar.r + 24 && bar.y < 140) {
        y = Math.min(y, bar.y - r - bar.r - 45);
      }
    }
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.type === 'boss') continue;
      if (Math.abs(x - e.x) < r + e.r + 22 && e.y < 120) {
        y = Math.min(y, e.y - r - e.r - 75);
      }
    }
    return y;
  }

  function createGate(opts) {
    const halfW = ROAD_W * 0.5 - 5;
    const x = opts.side === 'left' ? ROAD_LEFT + 3 : ROAD_LEFT + ROAD_W * 0.5 + 2;
    let defaultMax;
    if (opts.kind === 'squad_mul') {
      defaultMax = 3;
    } else if (opts.kind === 'dmg') {
      defaultMax = Math.max(16 + state.stage * 4, Math.round(state.player.baseDmg * 0.55 + state.stage * 4));
    } else if (opts.kind === 'rof') {
      defaultMax = Math.max(40, Math.round(state.player.rofMult * 20 + 20));
    } else {
      defaultMax = Math.max(30 + state.stage * 6, Math.round(getSquadChunk(state.player.squad) * 2.2 + 12));
    }
    const spawnY = opts.y !== undefined ? opts.y : getSafeGateSpawnY(opts.side, -70);
    return {
      pairId: opts.pairId || 0,
      side: opts.side,
      x,
      y: spawnY,
      w: halfW,
      h: 64,
      vy: opts.vy ?? getGateSpeed(),
      kind: opts.kind, // 'squad_add' | 'squad_mul' | 'rof' | 'dmg'
      value: opts.value,
      maxValue: opts.maxValue ?? defaultMax,
      step: Math.max(1, opts.step ?? 1),
      hpPerStep: Math.max(10, opts.hpPerStep ?? (20 + (state.stage - 1) * 12)),
      hitAccum: 0,
      recoil: 0,
      flipFlash: 0,
      triggered: false,
    };
  }

  function createBarrel(opts) {
    const r = opts.r ?? 28;
    const isBubble = Boolean(opts.isBubble);
    const spawnY = opts.skipSafeY ? (opts.y ?? -54) : getSafeBarrelSpawnY(opts.x, opts.y ?? -54, r);
    return {
      x: opts.x,
      y: spawnY,
      r,
      vy: opts.vy ?? (isBubble ? getGateSpeed() * 0.78 : getGateSpeed()),
      hp: isBubble ? 0 : opts.hp,
      maxHp: isBubble ? 1 : opts.hp,
      rewardType: opts.rewardType, // 'weapon_bubble' | 'squad' | 'overdrive' | 'shield' | 'bomb'
      weaponId: opts.weaponId || null,
      pairId: opts.pairId || 0,
      isBubble,
      bubbleTime: Math.random() * Math.PI * 2,
      amount: opts.amount || 0,
      label: opts.label,
      icon: opts.icon,
      accent: opts.accent,
      hitFlash: 0,
      spin: 0,
    };
  }

  function createEnemy(opts) {
    const stg = state.stage;
    const stgIdx = stg - 1;
    const type = opts.type || 'grunt';
    const sq = state.player.squad;
    const stageMult = getStageScaleMult();
    const dps = getEstimatedPlayerDPS();
    const dm = getDirectorMods();
    const isOpening = stg === 1 && state.waveIndex <= 2;

    // Gentle onboarding on Stage 1 Waves 1-2, fair tension Stages 2-4, real escalation on Stage 5+!
    const baseGruntStage = 16 * stageMult;
    const lateStageExtra = stg >= 5 ? (stg - 4) * 0.016 : 0;
    const aoeResist = stg >= 5 && (state.player.weaponId === 'rocket' || state.player.weaponId === 'laser') ? 1.15 : 1.0;
    const adaptiveGrunt = dps * (0.072 + Math.min(0.036, stgIdx * 0.007) + lateStageExtra) * aoeResist;
    let gruntHpBase;
    if (isOpening) {
      gruntHpBase = baseGruntStage;
    } else if (stg === 1) {
      const ramp = clamp((state.waveIndex - 2) / 3, 0.35, 0.7);
      gruntHpBase = Math.max(baseGruntStage, baseGruntStage * 0.3 + adaptiveGrunt * ramp) * dm.enemyHpMult;
    } else {
      gruntHpBase = Math.max(baseGruntStage * 0.9, baseGruntStage * 0.25 + adaptiveGrunt * 0.85) * dm.enemyHpMult;
    }

    const hpMult = opts.hpMult || 1;
    const spdMult = isOpening ? 1 : dm.enemySpeedMult;
    let hp, r, speed, power, score, color, accent;

    const gateSpd = getGateSpeed();
    if (type === 'runner') {
      hp = Math.round(gruntHpBase * 0.7 * hpMult);
      r = 12;
      speed = Math.max(gateSpd + 28, Math.min(222, ((isOpening ? 108 : 115) + stgIdx * 9) * spdMult));
      power = stg === 1 ? 1 : Math.max(1, Math.round(sq * 0.018 + stgIdx * 0.6));
      score = 20 * stg;
      color = '#fb923c';
      accent = '#fed7aa';
    } else if (type === 'heavy') {
      hp = Math.round(gruntHpBase * 3.2 * hpMult);
      r = 21;
      speed = Math.max(gateSpd + 6, Math.min(156, (80 + stgIdx * 6) * spdMult));
      power = stg === 1 ? 3 : Math.max(3, Math.round(sq * 0.05 + stg * 1.4));
      score = 65 * stg;
      color = '#c026d3';
      accent = '#f5d0fe';
    } else if (type === 'elite') {
      hp = Math.round(gruntHpBase * 7.2 * hpMult);
      r = 27;
      speed = Math.max(gateSpd + 4, Math.min(146, (78 + stgIdx * 5.8) * spdMult));
      power = Math.max(6, Math.round(sq * 0.095 + stg * 2.5));
      score = 180 * stg;
      color = '#ea580c';
      accent = '#fde047';
    } else if (type === 'boss') {
      // Calibrated against ~17.5s bridge travel time + continued Stage 5+ escalation
      const stageBossFloor = 1650 * Math.pow(2.6, stgIdx);
      const lateBossExtra = stg >= 5 ? (stg - 4) * 0.7 : 0;
      const dpsBossTarget = dps * (9.0 + Math.min(3.0, stgIdx * 0.5) + lateBossExtra);
      hp = Math.round(Math.max(stageBossFloor, dpsBossTarget) * dm.bossHpMult * hpMult);
      r = 56;
      speed = Math.min(70, (35 + stgIdx * 3.2) * spdMult);
      power = Math.max(20, Math.round(sq * 0.36 + stg * 7));
      score = 1000 * stg;
      color = '#e11d48';
      accent = '#fda4af';
    } else {
      hp = Math.round(gruntHpBase * hpMult);
      r = 14;
      speed = Math.max(gateSpd + 10, Math.min(186, ((isOpening ? 84 : 90) + stgIdx * 8) * spdMult));
      power = stg === 1 ? 1 : Math.max(1, Math.round(sq * 0.018 + stgIdx * 0.5));
      score = 15 * stg;
      color = '#f43f5e';
      accent = '#fecdd3';
    }

    return {
      type,
      name: opts.name || '',
      x: opts.x,
      y: opts.y ?? -30,
      r,
      vy: speed,
      vx: 0,
      hp,
      maxHp: hp,
      power,
      score,
      color,
      accent,
      hitFlash: 0,
      wobble: Math.random() * Math.PI * 2,
      summonTimer: type === 'boss' ? 3.2 : 0,
      enraged: false,
    };
  }

  // Wave / Encounter Builders
  function spawnOpeningEncounter() {
    const pid = state.nextPairId++;
    state.gates.push(
      createGate({
        pairId: pid,
        side: 'left',
        y: -40,
        kind: 'squad_add',
        value: -3,
        step: 1,
        hpPerStep: 12,
      }),
      createGate({
        pairId: pid,
        side: 'right',
        y: -40,
        kind: 'squad_add',
        value: 3,
        step: 1,
        hpPerStep: 18,
      })
    );
  }

  function spawnEnemyPack(centerX, startY, count, spreadX, mixHeavy = false, laneBounds = null) {
    const stg = state.stage;
    const dm = getDirectorMods();
    const minX = laneBounds ? laneBounds.minX : ROAD_LEFT + 22;
    const maxX = laneBounds ? laneBounds.maxX : ROAD_RIGHT - 22;
    const eliteChance = clamp(0.42 + (stg - 3) * 0.12 + (dm.challengeMode ? 0.18 : dm.recoveryMode ? -0.22 : 0), 0.15, 0.85);
    const heavyRandom = clamp(0.15 + (dm.challengeMode ? 0.08 : dm.recoveryMode ? -0.07 : 0), 0.05, 0.28);

    // Ensure pack spawns cleanly behind any active gate overlapping its lane (zero spawn overlap!)
    let safeStartY = startY;
    for (let gIdx = 0; gIdx < state.gates.length; gIdx++) {
      const g = state.gates[gIdx];
      if (g.triggered) continue;
      if (maxX >= g.x - 16 && minX <= g.x + g.w + 16 && g.y < 220) {
        safeStartY = Math.min(safeStartY, g.y - 165);
      }
    }

    for (let i = 0; i < count; i++) {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const ox = (col - 1.5) * (spreadX / 3.4) + rand(-6, 6);
      const oy = -row * 26 + rand(-5, 5);
      let type = 'grunt';
      if (mixHeavy && i === 0) {
        type = stg >= 3 && Math.random() < eliteChance ? 'elite' : 'heavy';
      } else if (stg >= 4 && i === 1 && mixHeavy && !dm.recoveryMode) {
        type = 'heavy';
      } else if (stg >= 2 && Math.random() < 0.24) {
        type = 'runner';
      } else if (stg >= 3 && Math.random() < heavyRandom) {
        type = 'heavy';
      }
      const x = clamp(centerX + ox, minX, maxX);
      state.enemies.push(createEnemy({ type, x, y: safeStartY + oy }));
    }
  }

  function getWeaponBubbleMeta(weaponId) {
    const w = WEAPONS[weaponId] || WEAPONS.rifle;
    const curLv = getWeaponLevel(w.id);
    const nextLv = curLv + 1;
    return {
      label: `${w.name} Lv.${nextLv}`,
      icon: w.icon,
      accent: w.glow,
    };
  }

  function syncWeaponBarrelsDisplay() {
    for (let i = 0; i < state.barrels.length; i++) {
      const bar = state.barrels[i];
      if (bar.rewardType === 'weapon_bubble' && bar.weaponId) {
        const meta = getWeaponBubbleMeta(bar.weaponId);
        bar.label = meta.label;
        bar.icon = meta.icon;
        bar.accent = meta.accent;
      }
    }
  }

  function canSpawnWeaponBarrel() {
    if (state.weaponBarrelCooldown > 0) return false;
    let activeWeaponCount = 0;
    for (let i = 0; i < state.barrels.length; i++) {
      if (state.barrels[i].rewardType === 'weapon_bubble') activeWeaponCount++;
    }
    return activeWeaponCount < 2;
  }

  function refillWeaponBag(firstBag = false) {
    // Shuffled bag guarantees all 5 weapons appear evenly — first bag leads with the 4 non-rifle weapons!
    const list = firstBag ? ['minigun', 'shotgun', 'laser', 'rocket'] : WEAPON_IDS.slice();
    for (let i = list.length - 1; i > 0; i--) {
      const j = randInt(0, i);
      const tmp = list[i];
      list[i] = list[j];
      list[j] = tmp;
    }
    if (firstBag) {
      // Append rifle at the bottom (drawn last in the opening cycle)
      list.unshift('rifle');
    }
    state.weaponBag = list;
  }

  function chooseWeaponForBarrel(excludeId = null) {
    const onScreen = new Set();
    if (excludeId) onScreen.add(excludeId);
    for (let i = 0; i < state.barrels.length; i++) {
      if (state.barrels[i].rewardType === 'weapon_bubble' && state.barrels[i].weaponId) {
        onScreen.add(state.barrels[i].weaponId);
      }
    }

    if (state.weaponBag.length === 0) {
      const isOpeningBag = state.stage === 1 && state.waveIndex <= 6 && getWeaponLevel('rifle') === 1;
      refillWeaponBag(isOpeningBag);
    }

    // Pop the first bag item not currently excluded/on screen
    for (let i = state.weaponBag.length - 1; i >= 0; i--) {
      const cand = state.weaponBag[i];
      if (!onScreen.has(cand)) {
        state.weaponBag.splice(i, 1);
        return cand;
      }
    }

    const fallback = WEAPON_IDS.filter((id) => !onScreen.has(id));
    const pool = fallback.length > 0 ? fallback : WEAPON_IDS;
    return pool[randInt(0, pool.length - 1)];
  }

  function pickWeaponBarrel(x, y, opts = {}) {
    if (!opts.skipCooldown) {
      state.weaponBarrelCooldown = 6.5;
    }
    const weaponId = opts.weaponId || chooseWeaponForBarrel(opts.excludeId);
    const meta = getWeaponBubbleMeta(weaponId);
    const dps = getEstimatedPlayerDPS();
    const dm = getDirectorMods();
    const stageFloor = 65 * getStageScaleMult();
    const hp = opts.isBubble
      ? 0
      : Math.round(Math.max(stageFloor, dps * 0.85) * dm.gateCostMult);
    return createBarrel({
      x,
      y,
      hp,
      pairId: opts.pairId || 0,
      isBubble: Boolean(opts.isBubble),
      skipSafeY: Boolean(opts.skipSafeY),
      rewardType: 'weapon_bubble',
      weaponId,
      label: meta.label,
      icon: meta.icon,
      accent: meta.accent,
    });
  }

  function pickUtilityBarrel(x, y) {
    const roll = Math.random();
    const dps = getEstimatedPlayerDPS();
    const dm = getDirectorMods();
    const baseHp = Math.round(Math.max(70 * getStageScaleMult(), dps * 0.95) * dm.gateCostMult);

    // Adaptive reward weights: rescue Squad/Shield/Bomb when hurting, aggressive Overdrive/Bomb when strong
    const wSquad = dm.recoveryMode ? 0.46 : dm.challengeMode ? 0.28 : 0.36;
    const wOverdrive = dm.recoveryMode ? 0.14 : dm.challengeMode ? 0.34 : 0.24;
    const wShield = dm.recoveryMode ? 0.26 : dm.challengeMode ? 0.14 : 0.2;

    if (roll < wSquad) {
      const rescueBonus = dm.recoveryMode ? 1.38 : 1.0;
      const amt = Math.max(
        dm.recoveryMode ? 8 : 6,
        Math.round((getSquadChunk(state.player.squad) * 1.15 + state.stage * 3.5) * rescueBonus)
      );
      return createBarrel({
        x,
        y,
        hp: Math.round(baseHp * (dm.recoveryMode ? 0.85 : 1.0)),
        rewardType: 'squad',
        amount: amt,
        label: `+${formatCompact(amt)} 분대`,
        icon: '👥',
        accent: '#38bdf8',
      });
    } else if (roll < wSquad + wOverdrive) {
      return createBarrel({
        x,
        y,
        hp: Math.round(baseHp * 1.1),
        rewardType: 'overdrive',
        label: '연사폭주',
        icon: '⚡',
        accent: '#facc15',
      });
    } else if (roll < wSquad + wOverdrive + wShield) {
      return createBarrel({
        x,
        y,
        hp: Math.round(baseHp * 0.9),
        rewardType: 'shield',
        amount: dm.recoveryMode ? 6 : 5,
        label: '방어막',
        icon: '🛡️',
        accent: '#34d399',
      });
    } else {
      return createBarrel({
        x,
        y,
        hp: Math.round(baseHp * 0.82),
        rewardType: 'bomb',
        label: '전술폭탄',
        icon: '💣',
        accent: '#fb7185',
      });
    }
  }

  function spawnWave() {
    state.waveIndex++;
    const stg = state.stage;
    const sq = state.player.squad;
    const dps = getEstimatedPlayerDPS();
    const stageMult = getStageScaleMult();
    const dm = getDirectorMods();
    const isEarlyStage1 = stg === 1 && state.waveIndex <= 2;
    const pattern = state.waveIndex % 5;

    const gateStepHp = Math.round(Math.max(16 * stageMult, dps * 0.16) * dm.gateCostMult);
    const sqChunk = getSquadChunk(sq);
    const squadStep = Math.max(1, Math.round(sqChunk * (dm.recoveryMode ? 0.26 : 0.18)));
    const dmgStep = Math.max(1, Math.round(state.player.baseDmg * 0.04));

    // Pattern 1 & 3: Classic Dilemma — Shootable Gate on one lane vs Staggered Enemy Army on the other!
    if (pattern === 1 || pattern === 3) {
      const gateLeft = Math.random() < 0.5;
      const gateSide = gateLeft ? 'left' : 'right';
      const armyX = gateLeft ? LANE_RIGHT_X : LANE_LEFT_X;

      const roll = Math.random();
      let gateCfg;
      if (roll < (dm.recoveryMode ? 0.68 : 0.54)) {
        // When hurting, occasionally offer an immediate blue rescue reinforcement gate!
        const startVal = isEarlyStage1
          ? -randInt(3, 5)
          : dm.recoveryMode && Math.random() < 0.55
            ? Math.max(4, Math.round(sqChunk * rand(0.6, 1.0) + stg * 2))
            : -Math.max(5, Math.round(sqChunk * rand(dm.challengeMode ? 0.85 : 0.65, dm.challengeMode ? 1.3 : 1.0)));
        gateCfg = {
          side: gateSide,
          kind: 'squad_add',
          value: startVal,
          step: squadStep,
          hpPerStep: gateStepHp,
        };
      } else if (roll < 0.82) {
        const startDmg = Math.max(3, Math.round(state.player.baseDmg * (dm.recoveryMode ? 0.16 : 0.12) + stg * 2));
        gateCfg = {
          side: gateSide,
          kind: 'dmg',
          value: startDmg,
          step: dmgStep,
          hpPerStep: Math.round(gateStepHp * 1.45),
        };
      } else {
        const rofBonus = Math.round(Math.max(0, state.player.rofMult - 1) * 7);
        const rofStep = Math.max(3, Math.round(state.player.rofMult * 1.6));
        gateCfg = {
          side: gateSide,
          kind: 'rof',
          value: randInt(dm.recoveryMode ? 15 : 12, dm.recoveryMode ? 22 : 18) + rofBonus,
          step: rofStep,
          hpPerStep: Math.round(gateStepHp * 1.35),
        };
      }

      state.gates.push(createGate(gateCfg));

      // Stagger enemies further behind the gate so player has clear time to shoot & switch lanes
      const baseCount = isEarlyStage1 ? randInt(5, 7) : randInt(6, 9) + Math.min(8, stg);
      const enemyCount = clamp(baseCount + (isEarlyStage1 ? 0 : dm.enemyCountDelta), 4, 20);
      const enemyStartY = stg === 1 ? -135 : -105;
      const armyBounds = gateLeft
        ? { minX: LANE_MID_X + 20, maxX: ROAD_RIGHT - 20 }
        : { minX: ROAD_LEFT + 20, maxX: LANE_MID_X - 20 };
      spawnEnemyPack(armyX, enemyStartY, enemyCount, 120, stg >= 2 || pattern === 3, armyBounds);

      // On Stage 4+ (outside recovery mode), send a harassing squad far behind the gate lane
      if (stg >= 4 && !dm.recoveryMode) {
        const gateBounds = gateLeft
          ? { minX: ROAD_LEFT + 20, maxX: LANE_MID_X - 20 }
          : { minX: LANE_MID_X + 20, maxX: ROAD_RIGHT - 20 };
        spawnEnemyPack(gateLeft ? LANE_LEFT_X : LANE_RIGHT_X, -300, 4 + Math.min(6, stg), 100, stg >= 5, gateBounds);
      }
      return;
    }

    // Pattern 2: Twin Choice Gates (Shoot to flip or multiply — stays active at ALL squad sizes!)
    if (pattern === 2) {
      const pid = state.nextPairId++;
      const flipLeft = Math.random() < 0.5;
      const highRiskSide = flipLeft ? 'left' : 'right';
      const safeSide = flipLeft ? 'right' : 'left';

      const twinY = getSafeGateSpawnY('both', -70);
      const useMul = Math.random() < (dm.recoveryMode ? 0.32 : 0.22);
      const mulCostMult = 1.7 + Math.min(1.0, (stg - 1) * 0.12);
      const highRiskGate = useMul
        ? createGate({
            pairId: pid,
            side: highRiskSide,
            y: twinY,
            kind: 'squad_mul',
            value: 1,
            step: 1,
            hpPerStep: Math.round(Math.max(125 * stageMult, dps * mulCostMult) * dm.gateCostMult),
          })
        : createGate({
            pairId: pid,
            side: highRiskSide,
            y: twinY,
            kind: 'squad_add',
            value: isEarlyStage1
              ? -randInt(4, 6)
              : dm.recoveryMode
                ? Math.max(5, Math.round(sqChunk * 0.85 + stg * 2))
                : -Math.max(6, Math.round(sqChunk * rand(0.8, 1.25))),
            step: Math.max(2, Math.round(sqChunk * 0.28)),
            hpPerStep: gateStepHp,
          });

      const safeKind = Math.random() < 0.5 ? 'rof' : 'dmg';
      const rofBonus = Math.round(Math.max(0, state.player.rofMult - 1) * 7);
      const rofStep = Math.max(3, Math.round(state.player.rofMult * 1.6));
      const safeGate = createGate({
        pairId: pid,
        side: safeSide,
        y: twinY,
        kind: safeKind,
        value: safeKind === 'rof' ? 14 + rofBonus : Math.max(3, Math.round(state.player.baseDmg * 0.14 + stg * 2)),
        step: safeKind === 'rof' ? rofStep : dmgStep,
        hpPerStep: Math.round(gateStepHp * 1.45),
      });

      state.gates.push(highRiskGate, safeGate);

      const vanguardCount = clamp((stg === 1 ? 3 : 4 + stg * 2) + dm.enemyCountDelta, 2, 16);
      spawnEnemyPack(LANE_MID_X, stg === 1 ? -290 : -260, vanguardCount, 240, stg >= 3);
      return;
    }

    // Pattern 4: Weapon Bubble Barrel(s) vs Staggered Enemy Wave!
    if (pattern === 4) {
      const barrelLeft = Math.random() < 0.5;
      const bx = barrelLeft ? LANE_LEFT_X : LANE_RIGHT_X;
      const ex = barrelLeft ? LANE_RIGHT_X : LANE_LEFT_X;

      const firstIsWeapon = canSpawnWeaponBarrel() && Math.random() < 0.58;
      const firstBarrel = firstIsWeapon ? pickWeaponBarrel(bx, -48) : pickUtilityBarrel(bx, -48);
      state.barrels.push(firstBarrel);

      // Occasionally add a utility barrel behind it (avoid flooding double weapon barrels in one wave)
      if ((stg >= 2 || dm.recoveryMode) && Math.random() < (dm.recoveryMode ? 0.65 : 0.45)) {
        state.barrels.push(pickUtilityBarrel(bx, -148));
      }

      const baseCount = stg === 1 ? randInt(6, 8) : randInt(7, 10) + Math.min(8, stg);
      const enemyCount = clamp(baseCount + dm.enemyCountDelta, 4, 20);
      const armyBounds = barrelLeft
        ? { minX: LANE_MID_X + 20, maxX: ROAD_RIGHT - 20 }
        : { minX: ROAD_LEFT + 20, maxX: LANE_MID_X - 20 };
      spawnEnemyPack(ex, stg === 1 ? -130 : -100, enemyCount, 120, stg >= 2, armyBounds);
      return;
    }

    // Pattern 0: Center Tactical Barrel + Staggered Dual-Lane Assault!
    const centerBarrel = canSpawnWeaponBarrel() && Math.random() < 0.48
      ? pickWeaponBarrel(LANE_MID_X, -42)
      : pickUtilityBarrel(LANE_MID_X, -42);
    state.barrels.push(centerBarrel);
    const flankCount = clamp((stg === 1 ? 4 : 4 + stg * 2) + Math.round(dm.enemyCountDelta * 0.5), 3, 14);
    const flankY = stg === 1 ? -145 : -105;
    spawnEnemyPack(LANE_LEFT_X - 10, flankY, flankCount, 95, stg >= 3, { minX: ROAD_LEFT + 20, maxX: LANE_MID_X - 20 });
    spawnEnemyPack(LANE_RIGHT_X + 10, flankY, flankCount, 95, stg >= 2, { minX: LANE_MID_X + 20, maxX: ROAD_RIGHT - 20 });
  }

  function startBossPhase() {
    state.bossActive = true;
    state.bossWarningTimer = 2.4;
    state.bossSupportTimer = 3.2;

    const bossName = BOSS_NAMES[(state.stage - 1) % BOSS_NAMES.length];
    bossBannerNameEl.textContent = `STAGE ${state.stage} · ${bossName}`;
    bossBannerEl.classList.remove('hidden');
    sfx.playBossWarning();

    const boss = createEnemy({
      type: 'boss',
      name: bossName,
      x: LANE_MID_X,
      y: -90,
    });
    state.bossEntity = boss;
    state.enemies.push(boss);
    updateHUD();
  }

  // Player Shooting Logic
  function fireVolley() {
    const p = state.player;
    if (p.squad <= 0) return;

    const w = getCurrentWeapon();
    const wLv = getWeaponLevel(p.weaponId);
    const eff = getEffectiveWeaponStats(p.weaponId, wLv);
    const overdrive = p.overdriveTimer > 0 ? 1.65 : 1.0;
    const rawShotsPerSec = w.fireRate * p.rofMult * overdrive;
    const actualShotsPerSec = Math.min(22, rawShotsPerSec);
    const rofOverflowMult = rawShotsPerSec / Math.max(0.5, actualShotsPerSec);
    p.fireCooldown = 1 / Math.max(0.5, actualShotsPerSec);

    // Visual bullet streams capped per weapon so high squad/ROF stays locked at 60fps
    // while preserving 100% of total squad DPS inside perBulletDmg
    let maxStreams = 6;
    let streamFactor = 0.95;
    if (w.id === 'shotgun') {
      maxStreams = 3;
      streamFactor = 0.6;
    } else if (w.id === 'rocket') {
      maxStreams = 5;
      streamFactor = 0.8;
    } else if (w.id === 'minigun') {
      maxStreams = 5;
      streamFactor = 0.85;
    }

    let streams = clamp(Math.ceil(Math.sqrt(p.squad) * streamFactor), 1, maxStreams);
    const availableSlots = MAX_BULLETS - state.bullets.length;
    if (availableSlots < eff.pellets) return;
    streams = Math.min(streams, Math.floor(availableSlots / eff.pellets));
    if (streams <= 0) return;

    const lvMult = getWeaponLevelMult(wLv);
    const totalSquadPower = p.baseDmg * w.dmgScale * lvMult * rofOverflowMult * (0.72 + p.squad * 0.42);
    const totalProjectiles = streams * eff.pellets;
    const perBulletDmg = totalSquadPower / totalProjectiles;

    const spreadW = Math.min(getSquadHalfWidth() * 1.55, (streams - 1) * 15);

    for (let s = 0; s < streams; s++) {
      const frac = streams === 1 ? 0 : s / (streams - 1) - 0.5;
      const sx = p.x + frac * spreadW;
      const sy = p.y - 22 - Math.abs(frac) * 10;

      for (let k = 0; k < eff.pellets; k++) {
        let ang = -Math.PI * 0.5;
        if (eff.pellets > 1) {
          const pf = k / (eff.pellets - 1) - 0.5;
          ang += pf * w.spread + rand(-0.02, 0.02);
        } else {
          ang += rand(-w.spread, w.spread);
        }
        state.bullets.push({
          x: sx,
          y: sy,
          vx: Math.cos(ang) * w.bulletSpeed,
          vy: Math.sin(ang) * w.bulletSpeed,
          dmg: perBulletDmg,
          weaponId: w.id,
          color: w.color,
          glow: w.glow,
          r: w.id === 'rocket' ? 5.5 : w.id === 'laser' ? 3.5 : 3.2,
          pierce: eff.pierce,
          splash: eff.splash,
          hitSet: eff.pierce > 1 ? new Set() : null,
        });
      }
    }

    sfx.playShoot(w.id);
  }

  // Applying Effects
  function modifySquad(delta, popupX = state.player.x, popupY = state.player.y - 45) {
    const p = state.player;
    const prev = p.squad;
    p.squad = clamp(Math.round(p.squad + delta), 0, MAX_SQUAD);
    const diff = p.squad - prev;

    if (p.squad > state.maxSquad) state.maxSquad = p.squad;
    p.badgePop = 0.28;
    p.badgePopGood = diff >= 0;

    if (diff > 0) {
      spawnPopup(popupX, popupY, `+${formatCompact(diff)} 분대`, '#38bdf8', 18);
      spawnParticles(p.x, p.y, '#38bdf8', 12, 140, 3.5);
    } else if (diff < 0) {
      const lossRatio = Math.abs(diff) / Math.max(1, prev);
      state.director.recentLoss = Math.min(1.5, state.director.recentLoss + lossRatio * 1.15);
      state.director.cleanStreak = 0;
      spawnPopup(popupX, popupY, `-${formatCompact(Math.abs(diff))}`, '#fb7185', 18);
      spawnParticles(p.x, p.y, '#fb7185', 10, 120, 3.5);
      p.hitFlash = 0.22;
    }

    if (p.squad <= 0) {
      triggerGameOver('분대가 전멸했습니다!');
    }
  }

  function applyGate(gate) {
    const p = state.player;
    const cx = gate.x + gate.w * 0.5;
    const cy = gate.y + gate.h * 0.5;

    if (gate.kind === 'squad_add') {
      const good = gate.value >= 0;
      sfx.playGatePass(good);
      if (gate.value !== 0) {
        modifySquad(gate.value, cx, cy);
      } else {
        spawnPopup(cx, cy, '0', '#cbd5e1', 15);
      }
    } else if (gate.kind === 'squad_mul') {
      const mult = Math.max(1, gate.value);
      const gain = Math.min(MAX_SQUAD - p.squad, p.squad * (mult - 1));
      sfx.playGatePass(gain > 0);
      if (gain > 0) {
        modifySquad(gain, cx, cy);
        spawnPopup(cx, cy - 22, `×${mult}!`, '#22d3ee', 21);
      } else {
        spawnPopup(cx, cy, '×1', '#cbd5e1', 16);
      }
    } else if (gate.kind === 'dmg') {
      sfx.playGatePass(true);
      p.baseDmg = Math.min(MAX_BASE_DMG, p.baseDmg + gate.value);
      spawnPopup(cx, cy, `공격력 +${formatCompact(gate.value)}`, '#fbbf24', 18);
      spawnParticles(p.x, p.y, '#fbbf24', 14, 150, 3.8);
    } else if (gate.kind === 'rof') {
      sfx.playGatePass(true);
      p.rofMult = Math.min(999, +(p.rofMult + gate.value / 100).toFixed(2));
      spawnPopup(cx, cy, `연사 +${gate.value}%`, '#34d399', 18);
      spawnParticles(p.x, p.y, '#34d399', 14, 150, 3.8);
    }

    state.score += 35;
    updateHUD();
  }

  function crackWeaponBarrelToBubble(bar) {
    bar.isBubble = true;
    bar.hp = 0;
    bar.vy = getGateSpeed() * 0.78;
    bar.hitFlash = 0;
    sfx.playGateFlip();
    addShake(3.5, 0.1);
    spawnParticles(bar.x, bar.y, bar.accent, 16, 170, 3.6);
    spawnShockwave(bar.x, bar.y, 58, bar.accent);
    spawnPopup(bar.x, bar.y - 16, '🫧 버블 개방!', bar.accent, 14);
    state.score += 40;
  }

  function pickupWeaponBubble(bar) {
    const p = state.player;
    const w = WEAPONS[bar.weaponId] || WEAPONS.rifle;
    const prevLv = getWeaponLevel(w.id);
    const nextLv = prevLv + 1;
    p.weaponLevels[w.id] = nextLv;
    const switched = p.weaponId !== w.id;
    p.weaponId = w.id;

    sfx.playPowerup();
    addShake(4.5, 0.12);
    addFlash(w.glow, 0.24);
    spawnParticles(bar.x, bar.y, w.glow, 22, 190, 4.2);
    spawnShockwave(bar.x, bar.y, 76, w.glow);
    state.score += 100;

    const msg =
      prevLv === 0
        ? `${w.icon} ${w.name} 해금! Lv.1`
        : switched
          ? `${w.icon} ${w.name} 교체 Lv.${nextLv}!`
          : `${w.icon} ${w.name} Lv.${nextLv} 강화!`;
    spawnPopup(p.x, p.y - 46, msg, prevLv === 0 ? '#38bdf8' : '#fde047', 19);
    // If this bubble belongs to a boss choice pair, pop the unchosen twin bubble immediately!
    if (bar.pairId) {
      for (let i = state.barrels.length - 1; i >= 0; i--) {
        const other = state.barrels[i];
        if (other !== bar && other.pairId === bar.pairId) {
          spawnParticles(other.x, other.y, '#94a3b8', 12, 130, 3);
          state.barrels.splice(i, 1);
        }
      }
    }

    syncWeaponBarrelsDisplay();
    updateHUD();
  }

  function applyBarrelReward(barrel) {
    const p = state.player;
    sfx.playPowerup();
    sfx.playExplosion();
    addShake(5, 0.14);
    spawnParticles(barrel.x, barrel.y, barrel.accent, 22, 190, 4.2);
    spawnShockwave(barrel.x, barrel.y, 70, barrel.accent);
    state.score += 80;

    if (barrel.rewardType === 'squad') {
      modifySquad(barrel.amount, barrel.x, barrel.y);
    } else if (barrel.rewardType === 'overdrive') {
      p.overdriveTimer = Math.max(p.overdriveTimer, OVERDRIVE_DURATION);
      spawnPopup(barrel.x, barrel.y, `⚡ 연사 폭주 ${OVERDRIVE_DURATION}초!`, '#facc15', 19);
      addFlash('#facc15', 0.2);
    } else if (barrel.rewardType === 'shield') {
      p.shield = Math.min(12, p.shield + barrel.amount);
      spawnPopup(barrel.x, barrel.y, `🛡️ 방어막 +${barrel.amount}`, '#34d399', 18);
    } else if (barrel.rewardType === 'bomb') {
      spawnPopup(barrel.x, barrel.y, '💥 전술 폭격!', '#fb7185', 22);
      addShake(11, 0.28);
      addFlash('#fb7185', 0.34);
      spawnShockwave(barrel.x, barrel.y, 320, '#fb7185');
      // Blast all non-boss enemies and chunk boss cleanly (16% max HP, never one-shotting bosses)
      const bombDmg = Math.max(220 * getStageScaleMult(), getEstimatedPlayerDPS() * 3.2);
      for (let i = state.enemies.length - 1; i >= 0; i--) {
        const e = state.enemies[i];
        if (!e) continue;
        damageEnemy(e, e.type === 'boss' ? e.maxHp * 0.16 : bombDmg * 2.6, i);
      }
    }

    updateHUD();
  }

  function damageEnemy(enemy, dmg, indexInArray) {
    enemy.hp -= dmg;
    enemy.hitFlash = 0.08;
    if (enemy.hp <= 0) {
      const isBoss = enemy.type === 'boss';
      const isBig = isBoss || enemy.type === 'heavy' || enemy.type === 'elite';
      sfx.playEnemyKill(isBig);
      state.kills++;
      state.score += enemy.score;

      spawnParticles(enemy.x, enemy.y, enemy.color, isBoss ? 44 : isBig ? 16 : 8, isBoss ? 250 : 145, isBoss ? 5.2 : 3.2);

      if (indexInArray >= 0 && indexInArray < state.enemies.length && state.enemies[indexInArray] === enemy) {
        state.enemies.splice(indexInArray, 1);
      } else {
        const idx = state.enemies.indexOf(enemy);
        if (idx !== -1) state.enemies.splice(idx, 1);
      }

      if (isBoss) {
        onBossDefeated(enemy);
      }
      return true;
    }
    return false;
  }

  function onBossDefeated(boss) {
    state.bossActive = false;
    state.bossEntity = null;
    state.bossesDefeated++;
    bossBannerEl.classList.add('hidden');

    sfx.playExplosion();
    sfx.playPowerup();
    addShake(14, 0.42);
    addFlash('#38bdf8', 0.4);
    spawnShockwave(boss.x, boss.y, 420, '#fde047');
    spawnShockwave(boss.x, boss.y, 260, '#38bdf8');
    spawnPopup(boss.x, boss.y - 10, `BOSS CLEAR! +${formatCompact(boss.score)}`, '#fde047', 22);

    // Full-screen victory blast: wipe all leftover escorts so player gets a clean breather!
    if (state.enemies.length > 0) {
      for (let i = 0; i < state.enemies.length; i++) {
        const leftover = state.enemies[i];
        state.kills++;
        state.score += leftover.score;
        spawnParticles(leftover.x, leftover.y, leftover.color, 6, 150, 3.2);
      }
      state.enemies.length = 0;
      spawnPopup(LANE_MID_X, state.logicalH * 0.48, '💥 전장 소탕!', '#fb7185', 19);
    }

    // Boss Victory Drop: 2 mutually-exclusive soft Weapon Bubbles (choose 1 — the other pops!)
    const dropY = clamp(boss.y, 80, state.logicalH * 0.42);
    const curWeaponId = state.player.weaponId;
    const altWeaponId = chooseWeaponForBarrel(curWeaponId);
    const bossPairId = state.nextPairId++;
    state.barrels.push(
      pickWeaponBarrel(LANE_LEFT_X, dropY, {
        weaponId: curWeaponId,
        pairId: bossPairId,
        isBubble: true,
        skipCooldown: true,
        skipSafeY: true,
      }),
      pickWeaponBarrel(LANE_RIGHT_X, dropY, {
        weaponId: altWeaponId,
        pairId: bossPairId,
        isBubble: true,
        skipCooldown: true,
        skipSafeY: true,
      })
    );

    // Stage Clear Rewards & Breather before next stage
    const bonusSquad = Math.max(6 + state.stage * 2, Math.round(getSquadChunk(state.player.squad) * 1.1));
    modifySquad(bonusSquad, state.player.x, state.player.y - 52);
    state.stage++;
    state.stageTime = 0;
    state.stageDuration = 34 + Math.min(18, (state.stage - 1) * 3);
    state.waveTimer = 3.4;
    state.weaponBarrelCooldown = 5;
    spawnPopup(LANE_MID_X, state.logicalH * 0.36, `STAGE ${state.stage} START!`, '#22d3ee', 24);
    updateHUD();
  }

  // Main Update Loop
  function update(dt) {
    state.time += dt;
    state.roadOffset = (state.roadOffset + (235 + state.stage * 14) * dt) % 64;

    if (state.shakeTime > 0) {
      state.shakeTime = Math.max(0, state.shakeTime - dt);
      if (state.shakeTime === 0) state.shakeMag = 0;
    }
    if (state.flashAlpha > 0) {
      state.flashAlpha = Math.max(0, state.flashAlpha - dt * 1.4);
    }

    const p = state.player;
    if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt);
    if (p.badgePop > 0) p.badgePop = Math.max(0, p.badgePop - dt);
    if (p.overdriveTimer > 0) p.overdriveTimer = Math.max(0, p.overdriveTimer - dt);
    if (state.weaponBarrelCooldown > 0) {
      state.weaponBarrelCooldown = Math.max(0, state.weaponBarrelCooldown - dt);
    }
    updateDirector(dt);

    // Keyboard horizontal movement
    const moveDir = (state.keys.right ? 1 : 0) - (state.keys.left ? 1 : 0);
    if (moveDir !== 0) {
      const moveSpeed = 350;
      p.x += moveDir * moveSpeed * dt;
    }
    const minX = ROAD_LEFT + 22;
    const maxX = ROAD_RIGHT - 22;
    p.x = clamp(p.x, minX, maxX);
    updateTouchKnob();

    // Auto-fire
    p.fireCooldown -= dt;
    if (p.fireCooldown <= 0) {
      fireVolley();
    }

    // Stage progress & wave director
    if (!state.bossActive) {
      state.stageTime += dt;
      state.waveTimer -= dt;
      if (state.stageTime >= state.stageDuration) {
        startBossPhase();
      } else if (state.waveTimer <= 0) {
        spawnWave();
        state.waveTimer = Math.max(1.75, 3.65 - (state.stage - 1) * 0.21);
      }
    } else {
      if (state.bossWarningTimer > 0) {
        state.bossWarningTimer -= dt;
        if (state.bossWarningTimer <= 0) {
          bossBannerEl.classList.add('hidden');
        }
      }
      // Spawn flanking tactical barrels during boss fight so player still makes choices!
      state.bossSupportTimer -= dt;
      if (state.bossSupportTimer <= 0) {
        state.bossSupportTimer = 4.8;
        const sideX = Math.random() < 0.5 ? LANE_LEFT_X - 24 : LANE_RIGHT_X + 24;
        const barrel = canSpawnWeaponBarrel() && Math.random() < 0.3
          ? pickWeaponBarrel(sideX, -45)
          : pickUtilityBarrel(sideX, -45);
        state.barrels.push(barrel);
      }
    }

    // Update Bullets
    for (let i = state.bullets.length - 1; i >= 0; i--) {
      const b = state.bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (b.y < -30 || b.x < ROAD_LEFT - 20 || b.x > ROAD_RIGHT + 20) {
        state.bullets.splice(i, 1);
        continue;
      }

      let bulletConsumed = false;

      // 1) Bullet vs Enemies
      for (let j = state.enemies.length - 1; j >= 0; j--) {
        const e = state.enemies[j];
        if (!e) break;
        if (b.hitSet && b.hitSet.has(e)) continue;
        const dx = b.x - e.x;
        const dy = b.y - e.y;
        const hitR = e.r + b.r;
        if (dx * dx + dy * dy <= hitR * hitR) {
          if (b.splash > 0) {
            // Rocket explosion: 1.35x direct warhead hit + massive full-lane AoE splash!
            sfx.playExplosion();
            addShake(4.8, 0.11);
            spawnShockwave(b.x, b.y, b.splash, '#fb7185');
            spawnParticles(b.x, b.y, '#fb923c', 16, 195, 4.0);
            for (let k = state.enemies.length - 1; k >= 0; k--) {
              const target = state.enemies[k];
              if (!target) break;
              const sdx = target.x - b.x;
              const sdy = target.y - b.y;
              if (sdx * sdx + sdy * sdy <= (b.splash + target.r) * (b.splash + target.r)) {
                const dmg = target === e ? b.dmg * 1.35 : b.dmg;
                damageEnemy(target, dmg, k);
              }
            }
            // Splash also chips nearby unbroken barrels caught in the blast
            for (let k = state.barrels.length - 1; k >= 0; k--) {
              const bar = state.barrels[k];
              if (bar.isBubble) continue;
              const bdx = bar.x - b.x;
              const bdy = bar.y - b.y;
              if (bdx * bdx + bdy * bdy <= (b.splash * 0.75 + bar.r) * (b.splash * 0.75 + bar.r)) {
                bar.hp -= b.dmg * 0.65;
                bar.hitFlash = 0.08;
                if (bar.hp <= 0) {
                  if (bar.rewardType === 'weapon_bubble') {
                    crackWeaponBarrelToBubble(bar);
                  } else {
                    state.barrels.splice(k, 1);
                    applyBarrelReward(bar);
                  }
                }
              }
            }
            bulletConsumed = true;
            break;
          } else {
            damageEnemy(e, b.dmg, j);
            spawnParticles(b.x, b.y, b.color, 2, 70, 2);
            if (b.hitSet) {
              b.hitSet.add(e);
              b.pierce--;
              if (b.pierce <= 0) {
                bulletConsumed = true;
                break;
              }
            } else {
              bulletConsumed = true;
              break;
            }
          }
        }
      }
      if (bulletConsumed) {
        state.bullets.splice(i, 1);
        continue;
      }

      // 2) Bullet vs Barrels (bullets pass right through soft weapon bubbles!)
      for (let j = state.barrels.length - 1; j >= 0; j--) {
        const bar = state.barrels[j];
        if (bar.isBubble) continue;
        const dx = b.x - bar.x;
        const dy = b.y - bar.y;
        const hitR = bar.r + b.r;
        if (dx * dx + dy * dy <= hitR * hitR) {
          bar.hp -= b.dmg;
          bar.hitFlash = 0.08;
          spawnParticles(b.x, b.y, '#fde68a', 3, 90, 2.2);
          sfx.playGateTick(true);
          if (bar.hp <= 0) {
            if (bar.rewardType === 'weapon_bubble') {
              crackWeaponBarrelToBubble(bar);
            } else {
              state.barrels.splice(j, 1);
              applyBarrelReward(bar);
            }
          }
          bulletConsumed = true;
          break;
        }
      }
      if (bulletConsumed) {
        state.bullets.splice(i, 1);
        continue;
      }

      // 3) Bullet vs Gates (stops on gate — tactical choice preserved; anti-overlap buffer prevents ambush behind gates!)
      for (let j = 0; j < state.gates.length; j++) {
        const g = state.gates[j];
        if (g.triggered) continue;
        if (b.x >= g.x && b.x <= g.x + g.w && b.y >= g.y && b.y <= g.y + g.h) {
          g.recoil = 1;
          spawnParticles(b.x, g.y + g.h, g.value >= 0 ? '#38bdf8' : '#fb7185', 2, 75, 2.1);

          if (g.value < g.maxValue) {
            g.hitAccum += b.dmg;
            let flippedPositive = false;
            let stepsApplied = 0;

            while (g.hitAccum >= g.hpPerStep && g.value < g.maxValue && stepsApplied < 16) {
              g.hitAccum -= g.hpPerStep;
              const prevVal = g.value;
              if (g.kind === 'squad_mul') {
                g.value = Math.min(g.maxValue, g.value + 1);
                g.hpPerStep = Math.round(g.hpPerStep * 2.2);
              } else {
                g.value = Math.min(g.maxValue, g.value + g.step);
                g.hpPerStep = Math.round(g.hpPerStep * 1.12 + 4);
              }
              if (prevVal <= 0 && g.value > 0) {
                flippedPositive = true;
              }
              stepsApplied++;
            }

            if (g.value >= g.maxValue) {
              g.hitAccum = g.hpPerStep;
            } else if (stepsApplied >= 16) {
              // Prevent unbounded accumulator carryover at extreme DPS
              g.hitAccum = Math.min(g.hitAccum, g.hpPerStep * 0.95);
            }

            if (flippedPositive) {
              g.flipFlash = 0.45;
              sfx.playGateFlip();
              spawnParticles(g.x + g.w * 0.5, g.y + g.h * 0.5, '#38bdf8', 12, 160, 3.6);
              spawnPopup(g.x + g.w * 0.5, g.y + 12, 'BUFF FLIP!', '#38bdf8', 15);
            } else {
              sfx.playGateTick(g.value >= 0);
            }
          } else {
            sfx.playGateTick(true);
          }

          bulletConsumed = true;
          break;
        }
      }
      if (bulletConsumed) {
        state.bullets.splice(i, 1);
      }
    }

    // Update Gates
    for (let i = state.gates.length - 1; i >= 0; i--) {
      const g = state.gates[i];
      g.y += g.vy * dt;
      if (g.recoil > 0) g.recoil = Math.max(0, g.recoil - dt * 9);
      if (g.flipFlash > 0) g.flipFlash = Math.max(0, g.flipFlash - dt);

      if (!g.triggered && g.y + g.h >= p.y - 16 && g.y <= p.y + 18) {
        // Check horizontal overlap with player center
        if (p.x >= g.x - 10 && p.x <= g.x + g.w + 10) {
          g.triggered = true;
          applyGate(g);
          // Shatter paired twin gate immediately so player chooses one
          if (g.pairId) {
            for (const other of state.gates) {
              if (other !== g && other.pairId === g.pairId) {
                other.triggered = true;
                spawnParticles(other.x + other.w * 0.5, other.y + other.h * 0.5, '#64748b', 10, 110, 3);
              }
            }
          }
          state.gates.splice(i, 1);
          if (state.mode !== 'playing') return;
          continue;
        }
      }

      if (g.triggered || g.y > state.logicalH + 40) {
        state.gates.splice(i, 1);
      }
    }

    // Update Barrels & Collectible Soft Weapon Bubbles
    const barrelSquadHalfW = getSquadHalfWidth();
    for (let i = state.barrels.length - 1; i >= 0; i--) {
      const bar = state.barrels[i];
      if (!bar) continue;
      bar.y += bar.vy * dt;
      bar.spin += dt * 4.5;
      bar.bubbleTime += dt * 6.5;
      if (bar.hitFlash > 0) bar.hitFlash = Math.max(0, bar.hitFlash - dt);

      if (bar.isBubble) {
        // Soft weapon bubble: must be physically touched by the player squad to equip/upgrade!
        const hitX = Math.abs(bar.x - p.x) <= Math.min(44, barrelSquadHalfW * 0.72) + bar.r * 0.75;
        const hitY = Math.abs(bar.y - p.y) <= bar.r + 22;
        if (hitX && hitY) {
          state.barrels.splice(i, 1);
          pickupWeaponBubble(bar);
          continue;
        }
      } else {
        // Armored barrel collides with player without being broken -> harmlessly knocked away
        const dx = bar.x - p.x;
        const dy = bar.y - p.y;
        const collR = bar.r + 20;
        if (dx * dx + dy * dy <= collR * collR) {
          spawnParticles(bar.x, bar.y, '#94a3b8', 10, 120, 3);
          spawnPopup(bar.x, bar.y - 12, '파괴 실패!', '#94a3b8', 13);
          state.barrels.splice(i, 1);
          continue;
        }
      }

      if (bar.y > state.logicalH + 50) {
        state.barrels.splice(i, 1);
      }
    }

    // Update Enemies (march strictly down their own lane — player must slide over to block!)
    const squadHalfW = getSquadHalfWidth();
    const defenseLineY = p.y + 30;
    for (let i = state.enemies.length - 1; i >= 0; i--) {
      const e = state.enemies[i];
      e.wobble += dt * (e.type === 'runner' ? 12 : 8);
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);

      // Boss stays centered, deploys flanking escorts while high up, and enters Rage Phase at <=40% HP!
      if (e.type === 'boss') {
        const canSummonEscorts = e.y > 40 && e.y < p.y - 260;

        if (!e.enraged && e.hp <= e.maxHp * 0.4) {
          e.enraged = true;
          e.vy *= 1.14;
          sfx.playBossWarning();
          addShake(8, 0.24);
          addFlash('#f43f5e', 0.25);
          spawnShockwave(e.x, e.y, 130, '#facc15');
          spawnPopup(e.x, e.y - e.r - 12, '⚡ BOSS RAGE!', '#facc15', 22);
          if (canSummonEscorts) {
            const rageCount = state.stage >= 3 ? 3 : 2;
            spawnEnemyPack(LANE_LEFT_X, e.y + 12, rageCount, 78, state.stage >= 3, { minX: ROAD_LEFT + 20, maxX: LANE_MID_X - 20 });
            spawnEnemyPack(LANE_RIGHT_X, e.y + 12, rageCount, 78, state.stage >= 3, { minX: LANE_MID_X + 20, maxX: ROAD_RIGHT - 20 });
          }
        }

        e.summonTimer -= dt;
        if (e.summonTimer <= 0 && canSummonEscorts) {
          e.summonTimer = Math.max(2.9, 4.0 - state.stage * 0.16);
          const escortCount = state.stage >= 3 ? (e.enraged ? 3 : 2) : 2;
          spawnEnemyPack(LANE_LEFT_X, e.y + 12, escortCount, 78, state.stage >= 3, { minX: ROAD_LEFT + 20, maxX: LANE_MID_X - 20 });
          spawnEnemyPack(LANE_RIGHT_X, e.y + 12, escortCount, 78, state.stage >= 3, { minX: LANE_MID_X + 20, maxX: ROAD_RIGHT - 20 });
        }
      }

      let moveVy = e.vy;
      if (e.type !== 'boss' && state.gates.length > 0) {
        // Smoothly match gate speed whenever ANY trailing enemy behind a gate reaches safe distance (no narrow window to skip through!)
        for (let gIdx = 0; gIdx < state.gates.length; gIdx++) {
          const g = state.gates[gIdx];
          if (g.triggered) continue;
          if (e.x >= g.x - e.r && e.x <= g.x + g.w + e.r) {
            const safeMaxY = g.y - e.r - 95;
            if (e.y < g.y + g.h * 0.25 && e.y + moveVy * dt >= safeMaxY) {
              moveVy = Math.min(moveVy, g.vy);
            }
          }
        }
      }

      e.y += moveVy * dt;
      e.x = clamp(e.x, ROAD_LEFT + e.r, ROAD_RIGHT - e.r);

      // Direct collision with squad OR enemy breaches the defense line on an unguarded lane
      const hitSquad = e.y + e.r >= p.y - 16 && Math.abs(e.x - p.x) <= squadHalfW + e.r * 0.8;
      const breachedLine = e.y + e.r * 0.5 >= defenseLineY;

      if (hitSquad || breachedLine) {
        if (p.shield > 0) {
          p.shield = Math.max(0, p.shield - (e.type === 'boss' ? 4 : 1));
          sfx.playGateTick(true);
          spawnParticles(e.x, breachedLine ? defenseLineY : e.y, '#34d399', 12, 145, 3.5);
          spawnPopup(e.x, p.y - 44, '🛡️ 방어!', '#34d399', 16);
          if (e.type === 'boss') {
            e.y -= 75;
            continue;
          }
          state.enemies.splice(i, 1);
          continue;
        }

        sfx.playSquadHit();
        addShake(e.type === 'boss' ? 14 : 6, 0.16);
        addFlash('#ef4444', e.type === 'boss' ? 0.36 : 0.18);
        if (breachedLine && !hitSquad) {
          spawnShockwave(e.x, defenseLineY, 44, '#fb7185');
          spawnPopup(e.x, defenseLineY - 18, `방어선 돌파! -${formatCompact(e.power)}`, '#fb7185', 15);
          modifySquad(-e.power, p.x, p.y - 42);
        } else {
          modifySquad(-e.power, e.x, p.y - 34);
        }

        if (e.type === 'boss') {
          if (state.mode === 'playing') {
            e.y -= 55;
          }
        } else {
          state.enemies.splice(i, 1);
        }
        if (state.mode !== 'playing') return;
      }
    }

    // Update Particles
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.94;
      pt.vy *= 0.94;
      pt.life -= dt;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }

    // Update Shockwaves
    for (let i = state.shockwaves.length - 1; i >= 0; i--) {
      const sw = state.shockwaves[i];
      sw.life -= dt;
      const t = 1 - sw.life / sw.maxLife;
      sw.r = 8 + (sw.maxR - 8) * t;
      if (sw.life <= 0) state.shockwaves.splice(i, 1);
    }

    // Update Floating Popups
    for (let i = state.popups.length - 1; i >= 0; i--) {
      const pop = state.popups[i];
      pop.y += pop.vy * dt;
      pop.vy *= 0.96;
      pop.life -= dt;
      if (pop.life <= 0) state.popups.splice(i, 1);
    }

    updateHUD();
  }

  // Rendering
  function renderRoad() {
    const H = state.logicalH;

    // Outer abyss backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, '#070d1d');
    bgGrad.addColorStop(1, '#0f1c38');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, LOGICAL_W, H);

    // Bridge deck
    const roadGrad = ctx.createLinearGradient(0, 0, 0, H);
    roadGrad.addColorStop(0, '#131d33');
    roadGrad.addColorStop(0.5, '#192540');
    roadGrad.addColorStop(1, '#121b30');
    ctx.fillStyle = roadGrad;
    ctx.fillRect(ROAD_LEFT, 0, ROAD_W, H);

    // Subtle deck horizontal expansion seams
    ctx.strokeStyle = 'rgba(148, 184, 255, 0.06)';
    ctx.lineWidth = 2;
    for (let y = (state.roadOffset * 2) % 128 - 128; y < H; y += 128) {
      ctx.beginPath();
      ctx.moveTo(ROAD_LEFT, y);
      ctx.lineTo(ROAD_RIGHT, y);
      ctx.stroke();
    }

    // Center dashed highway lane divider
    ctx.save();
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.25)';
    ctx.lineWidth = 3;
    ctx.setLineDash([24, 40]);
    ctx.lineDashOffset = -state.roadOffset;
    ctx.beginPath();
    ctx.moveTo(LANE_MID_X, 0);
    ctx.lineTo(LANE_MID_X, H);
    ctx.stroke();
    ctx.restore();

    // Subtle quarter lane guides
    ctx.strokeStyle = 'rgba(148, 184, 255, 0.08)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(LANE_LEFT_X, 0);
    ctx.lineTo(LANE_LEFT_X, H);
    ctx.moveTo(LANE_RIGHT_X, 0);
    ctx.lineTo(LANE_RIGHT_X, H);
    ctx.stroke();

    // Left & Right Bridge Guardrails with caution lights
    const railW = 10;
    ctx.fillStyle = '#1e2f52';
    ctx.fillRect(ROAD_LEFT - railW, 0, railW, H);
    ctx.fillRect(ROAD_RIGHT, 0, railW, H);

    ctx.fillStyle = '#38bdf8';
    for (let y = state.roadOffset - 64; y < H; y += 64) {
      ctx.fillRect(ROAD_LEFT - 4, y, 3, 24);
      ctx.fillRect(ROAD_RIGHT + 1, y, 3, 24);
    }

    // Defense line behind player (enemies crossing here breach your line!)
    const defenseY = state.player.y + 30;
    let dangerLeft = false;
    let dangerRight = false;
    const pHalf = getSquadHalfWidth();
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.y > defenseY - 190 && Math.abs(e.x - state.player.x) > pHalf + 22) {
        if (e.x < LANE_MID_X) dangerLeft = true;
        else dangerRight = true;
      }
    }

    ctx.save();
    ctx.strokeStyle = dangerLeft || dangerRight ? 'rgba(251, 113, 133, 0.58)' : 'rgba(56, 189, 248, 0.3)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([10, 7]);
    ctx.beginPath();
    ctx.moveTo(ROAD_LEFT + 6, defenseY);
    ctx.lineTo(ROAD_RIGHT - 6, defenseY);
    ctx.stroke();
    ctx.setLineDash([]);

    const warnPulse = 0.55 + Math.sin(state.time * 16) * 0.4;
    if (dangerLeft) {
      ctx.fillStyle = `rgba(244, 63, 94, ${warnPulse * 0.28})`;
      ctx.fillRect(ROAD_LEFT + 4, defenseY - 10, ROAD_W * 0.5 - 6, 16);
      ctx.fillStyle = `rgba(254, 205, 211, ${warnPulse})`;
      ctx.font = '900 11px "Pretendard", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('⚠ 좌측 방어선 위험!', LANE_LEFT_X, defenseY + 15);
    }
    if (dangerRight) {
      ctx.fillStyle = `rgba(244, 63, 94, ${warnPulse * 0.28})`;
      ctx.fillRect(LANE_MID_X + 2, defenseY - 10, ROAD_W * 0.5 - 6, 16);
      ctx.fillStyle = `rgba(254, 205, 211, ${warnPulse})`;
      ctx.font = '900 11px "Pretendard", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('⚠ 우측 방어선 위험!', LANE_RIGHT_X, defenseY + 15);
    }
    ctx.restore();
  }

  function renderGates() {
    for (const g of state.gates) {
      const isPositive =
        g.kind === 'dmg' ||
        g.kind === 'rof' ||
        (g.kind === 'squad_mul' && g.value >= 2) ||
        (g.kind === 'squad_add' && g.value > 0);

      const recoilY = -g.recoil * 5;
      const gx = g.x;
      const gy = g.y + recoilY;

      let fillTop, fillBot, borderCol, titleText, subText;

      if (g.kind === 'dmg') {
        fillTop = 'rgba(245, 158, 11, 0.42)';
        fillBot = 'rgba(217, 119, 6, 0.72)';
        borderCol = '#fde047';
        titleText = `DMG +${formatCompact(g.value)}`;
        subText = '공격력 강화';
      } else if (g.kind === 'rof') {
        fillTop = 'rgba(16, 185, 129, 0.42)';
        fillBot = 'rgba(5, 150, 105, 0.72)';
        borderCol = '#6ee7b7';
        titleText = `ROF +${g.value}%`;
        subText = '연사력 강화';
      } else if (g.kind === 'squad_mul') {
        fillTop = isPositive ? 'rgba(6, 182, 212, 0.46)' : 'rgba(225, 29, 72, 0.44)';
        fillBot = isPositive ? 'rgba(37, 99, 235, 0.76)' : 'rgba(159, 18, 57, 0.75)';
        borderCol = isPositive ? '#67e8f9' : '#fda4af';
        titleText = `×${g.value}`;
        subText = isPositive ? '분대 배수!' : '쏴서 ×2로!';
      } else {
        fillTop = isPositive ? 'rgba(56, 189, 248, 0.44)' : 'rgba(244, 63, 94, 0.44)';
        fillBot = isPositive ? 'rgba(37, 99, 235, 0.75)' : 'rgba(190, 18, 60, 0.76)';
        borderCol = isPositive ? '#7dd3fc' : '#fda4af';
        titleText = g.value > 0 ? `+${formatCompact(g.value)}` : formatCompact(g.value);
        subText = isPositive ? '아군 증원' : '사격해 반전!';
      }

      // Gate posts
      ctx.fillStyle = '#334155';
      ctx.fillRect(gx - 2, gy - 4, 8, g.h + 8);
      ctx.fillRect(gx + g.w - 6, gy - 4, 8, g.h + 8);

      // Translucent neon panel
      const grad = ctx.createLinearGradient(gx, gy, gx, gy + g.h);
      grad.addColorStop(0, fillTop);
      grad.addColorStop(1, fillBot);
      roundRectPath(ctx, gx + 4, gy, g.w - 8, g.h, 10);
      ctx.fillStyle = grad;
      ctx.fill();

      // Flip flash overlay
      if (g.flipFlash > 0) {
        ctx.fillStyle = `rgba(255, 255, 255, ${g.flipFlash * 1.4})`;
        ctx.fill();
      }

      ctx.strokeStyle = borderCol;
      ctx.lineWidth = 2.4;
      ctx.stroke();

      // Upgrade progress bar along bottom edge of gate
      const isMaxed = g.value >= g.maxValue;
      const stepProg = isMaxed ? 1 : clamp(g.hitAccum / Math.max(1, g.hpPerStep), 0, 1);
      if (stepProg > 0.01) {
        ctx.fillStyle = isMaxed ? '#fde047' : 'rgba(255, 255, 255, 0.85)';
        ctx.fillRect(gx + 10, gy + g.h - 6, (g.w - 20) * stepProg, 3.5);
      }

      // Gate text (fast offset drop shadow instead of expensive shadowBlur)
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 28px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.fillText(titleText, gx + g.w * 0.5 + 1.5, gy + g.h * 0.42 + 1.5);
      ctx.fillStyle = isMaxed ? '#fef08a' : '#ffffff';
      ctx.fillText(titleText, gx + g.w * 0.5, gy + g.h * 0.42);

      ctx.fillStyle = isMaxed ? '#fde047' : 'rgba(241, 245, 255, 0.9)';
      ctx.font = '700 11px "Pretendard", sans-serif';
      ctx.fillText(isMaxed ? '★ MAX ★' : subText, gx + g.w * 0.5, gy + g.h * 0.77);
    }
  }

  function renderBarrels() {
    for (const bar of state.barrels) {
      ctx.save();
      ctx.translate(bar.x, bar.y);

      if (bar.isBubble) {
        // Squishy glowing floating weapon bubble — touch with squad to absorb!
        const wobbleX = 1 + Math.sin(bar.bubbleTime) * 0.08;
        const wobbleY = 1 - Math.sin(bar.bubbleTime) * 0.08;
        const floatY = Math.sin(bar.bubbleTime * 0.7) * 3;
        ctx.translate(0, floatY);

        // Soft pulsing outer halo
        const haloAlpha = 0.22 + Math.sin(bar.bubbleTime * 1.2) * 0.1;
        ctx.fillStyle = bar.accent;
        ctx.globalAlpha = haloAlpha;
        ctx.beginPath();
        ctx.arc(0, 0, bar.r + 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;

        // Jelly sphere with squash-and-stretch
        ctx.save();
        ctx.scale(wobbleX, wobbleY);
        const orbGrad = ctx.createRadialGradient(-9, -10, 3, 0, 0, bar.r + 2);
        orbGrad.addColorStop(0, 'rgba(255, 255, 255, 0.75)');
        orbGrad.addColorStop(0.35, bar.accent);
        orbGrad.addColorStop(1, 'rgba(15, 23, 42, 0.72)');
        ctx.beginPath();
        ctx.arc(0, 0, bar.r + 1, 0, Math.PI * 2);
        ctx.fillStyle = orbGrad;
        ctx.fill();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = 2.2;
        ctx.stroke();

        // Glossy bubble highlight reflection
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.beginPath();
        ctx.ellipse(-9, -10, 8, 4.5, -0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Weapon icon centered inside bubble
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '22px sans-serif';
        ctx.fillText(bar.icon, 0, 1);

        // Label pill above bubble
        ctx.font = '900 11.5px "Pretendard", sans-serif';
        const labelW = Math.max(66, ctx.measureText(bar.label).width + 16);
        roundRectPath(ctx, -labelW * 0.5, -bar.r - 25, labelW, 19, 9);
        ctx.fillStyle = 'rgba(9, 15, 29, 0.88)';
        ctx.fill();
        ctx.strokeStyle = bar.accent;
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.fillText(bar.label, 0, -bar.r - 15);

        // "TOUCH!" pickup hint pill below bubble
        const hintW = 58;
        roundRectPath(ctx, -hintW * 0.5, bar.r + 6, hintW, 15, 7);
        ctx.fillStyle = 'rgba(14, 165, 233, 0.88)';
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 9.5px "Pretendard", sans-serif';
        ctx.fillText('먹기 ▼', 0, bar.r + 13.8);

        ctx.restore();
        continue;
      }

      // Ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.beginPath();
      ctx.ellipse(0, bar.r + 4, bar.r * 0.9, 8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Outer glowing ring
      ctx.beginPath();
      ctx.arc(0, 0, bar.r + 2, 0, Math.PI * 2);
      ctx.fillStyle = bar.hitFlash > 0 ? '#ffffff' : bar.accent;
      ctx.fill();

      // Drum body
      const bodyGrad = ctx.createRadialGradient(-8, -8, 4, 0, 0, bar.r);
      bodyGrad.addColorStop(0, bar.hitFlash > 0 ? '#ffffff' : '#334155');
      bodyGrad.addColorStop(1, '#0f172a');
      ctx.beginPath();
      ctx.arc(0, 0, bar.r - 2, 0, Math.PI * 2);
      ctx.fillStyle = bodyGrad;
      ctx.fill();

      // Rotating caution ribs
      ctx.strokeStyle = bar.accent;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, bar.r - 6, bar.spin, bar.spin + Math.PI * 0.55);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, bar.r - 6, bar.spin + Math.PI, bar.spin + Math.PI * 1.55);
      ctx.stroke();

      // Reward Icon
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '20px sans-serif';
      ctx.fillText(bar.icon, 0, -2);

      // Label pill above barrel
      ctx.font = '800 11px "Pretendard", sans-serif';
      const labelW = Math.max(58, ctx.measureText(bar.label).width + 14);
      roundRectPath(ctx, -labelW * 0.5, -bar.r - 22, labelW, 18, 6);
      ctx.fillStyle = 'rgba(9, 15, 29, 0.85)';
      ctx.fill();
      ctx.strokeStyle = bar.accent;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.fillText(bar.label, 0, -bar.r - 12.5);

      // HP Bar & numeric HP below barrel
      const hpRatio = clamp(bar.hp / bar.maxHp, 0, 1);
      const bw = 54;
      roundRectPath(ctx, -bw * 0.5, bar.r + 5, bw, 11, 5);
      ctx.fillStyle = 'rgba(9, 15, 29, 0.85)';
      ctx.fill();
      roundRectPath(ctx, -bw * 0.5 + 1.5, bar.r + 6.5, (bw - 3) * hpRatio, 8, 4);
      ctx.fillStyle = bar.accent;
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = '800 9.5px "Segoe UI", sans-serif';
      ctx.fillText(formatCompact(Math.ceil(bar.hp)), 0, bar.r + 10.8);

      ctx.restore();
    }
  }

  function renderEnemies() {
    // Sort by Y so closer enemies draw in front
    state.enemies.sort((a, b) => a.y - b.y);

    for (const e of state.enemies) {
      ctx.save();
      const bob = Math.sin(e.wobble) * (e.type === 'boss' ? 2.5 : 2);
      ctx.translate(e.x, e.y + bob);

      // Shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.beginPath();
      ctx.ellipse(0, e.r * 0.85, e.r * 0.82, e.r * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();

      if (e.type === 'boss') {
        // Armored Mech Boss
        const flash = e.hitFlash > 0;
        if (e.enraged) {
          const ragePulse = 0.25 + Math.sin(state.time * 20) * 0.14;
          ctx.fillStyle = `rgba(250, 204, 21, ${ragePulse})`;
          ctx.beginPath();
          ctx.arc(0, 0, e.r + 14, 0, Math.PI * 2);
          ctx.fill();
        }
        // Shoulder cannons
        ctx.fillStyle = flash ? '#ffffff' : e.enraged ? '#7c2d12' : '#4c0519';
        roundRectPath(ctx, -e.r - 10, -24, 22, 46, 8);
        ctx.fill();
        roundRectPath(ctx, e.r - 12, -24, 22, 46, 8);
        ctx.fill();

        // Main chassis
        const grad = ctx.createRadialGradient(-10, -14, 6, 0, 0, e.r);
        grad.addColorStop(0, flash ? '#ffffff' : '#fb7185');
        grad.addColorStop(0.6, flash ? '#ffe4e6' : '#be123c');
        grad.addColorStop(1, '#4c0519');
        ctx.beginPath();
        ctx.arc(0, 0, e.r, 0, Math.PI * 2);
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.strokeStyle = '#fda4af';
        ctx.lineWidth = 3.5;
        ctx.stroke();

        // Glowing core visor (layered halo instead of shadowBlur)
        ctx.fillStyle = 'rgba(250, 204, 21, 0.35)';
        roundRectPath(ctx, -31, 2, 62, 22, 10);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        roundRectPath(ctx, -26, 6, 52, 14, 7);
        ctx.fill();

        // Boss crown horns
        ctx.fillStyle = '#fecdd3';
        ctx.beginPath();
        ctx.moveTo(-26, -e.r + 8);
        ctx.lineTo(-36, -e.r - 14);
        ctx.lineTo(-10, -e.r + 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(26, -e.r + 8);
        ctx.lineTo(36, -e.r - 14);
        ctx.lineTo(10, -e.r + 2);
        ctx.fill();

        // Mini HP bar above boss
        const ratio = clamp(e.hp / e.maxHp, 0, 1);
        roundRectPath(ctx, -46, -e.r - 24, 92, 9, 4);
        ctx.fillStyle = 'rgba(0,0,0,0.75)';
        ctx.fill();
        roundRectPath(ctx, -44, -e.r - 22, 88 * ratio, 5, 3);
        ctx.fillStyle = '#fb7185';
        ctx.fill();
      } else {
        // Grunt / Runner / Heavy / Elite Enemy Trooper
        const flash = e.hitFlash > 0;
        const isElite = e.type === 'elite';

        if (isElite) {
          // Armored shoulder pads & golden horns for Stage 3+ Elite Vanguard
          ctx.fillStyle = flash ? '#ffffff' : '#7c2d12';
          roundRectPath(ctx, -e.r - 5, -10, 10, 22, 4);
          ctx.fill();
          roundRectPath(ctx, e.r - 5, -10, 10, 22, 4);
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(0, 0, e.r, 0, Math.PI * 2);
        ctx.fillStyle = flash ? '#ffffff' : e.color;
        ctx.fill();
        ctx.strokeStyle = flash ? '#fff' : e.accent;
        ctx.lineWidth = isElite ? 3.2 : e.type === 'heavy' ? 2.8 : 1.6;
        ctx.stroke();

        if (isElite) {
          ctx.fillStyle = '#fde047';
          ctx.beginPath();
          ctx.moveTo(-12, -e.r + 4);
          ctx.lineTo(-18, -e.r - 8);
          ctx.lineTo(-4, -e.r + 2);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(12, -e.r + 4);
          ctx.lineTo(18, -e.r - 8);
          ctx.lineTo(4, -e.r + 2);
          ctx.fill();
        }

        // Menacing visor eyes facing downward
        ctx.fillStyle = '#1f0711';
        roundRectPath(ctx, -e.r * 0.55, 1, e.r * 1.1, e.r * 0.42, 3);
        ctx.fill();

        ctx.fillStyle = '#fef08a';
        ctx.fillRect(-e.r * 0.34, 2.5, e.r * 0.22, e.r * 0.22);
        ctx.fillRect(e.r * 0.12, 2.5, e.r * 0.22, e.r * 0.22);

        // HP bar if damaged, heavy, or elite
        if (e.hp < e.maxHp || e.type === 'heavy' || isElite) {
          const bw = e.r * 2.2;
          const ratio = clamp(e.hp / e.maxHp, 0, 1);
          ctx.fillStyle = 'rgba(0,0,0,0.7)';
          ctx.fillRect(-bw * 0.5, -e.r - 9, bw, isElite ? 5 : 4);
          ctx.fillStyle = isElite ? '#facc15' : e.type === 'heavy' ? '#e879f9' : '#fb7185';
          ctx.fillRect(-bw * 0.5, -e.r - 9, bw * ratio, isElite ? 5 : 4);
        }
      }

      ctx.restore();
    }
  }

  function renderBullets() {
    // Fast layered glow rendering (zero ctx.shadowBlur for locked 60fps at high ROF!)
    for (let i = 0; i < state.bullets.length; i++) {
      const b = state.bullets[i];
      const needsRotate = Math.abs(b.vx) > 25;

      if (needsRotate) {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(Math.atan2(b.vy, b.vx) + Math.PI * 0.5);
      }

      const ox = needsRotate ? 0 : b.x;
      const oy = needsRotate ? 0 : b.y;

      if (b.weaponId === 'laser') {
        ctx.fillStyle = 'rgba(6, 182, 212, 0.38)';
        ctx.fillRect(ox - 4.5, oy - 18, 9, 28);
        ctx.fillStyle = b.color;
        ctx.fillRect(ox - 2.2, oy - 16, 4.4, 24);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(ox - 1, oy - 13, 2, 18);
      } else if (b.weaponId === 'rocket') {
        ctx.fillStyle = 'rgba(244, 63, 94, 0.35)';
        ctx.beginPath();
        ctx.arc(ox, oy, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fb7185';
        roundRectPath(ctx, ox - 4.5, oy - 10, 9, 18, 4);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(ox, oy + 9, 3.8, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const w = b.r * 1.5;
        const h = b.r * 3.8;
        ctx.fillStyle = b.glow;
        ctx.globalAlpha = 0.36;
        ctx.fillRect(ox - w * 0.9, oy - h * 0.65, w * 1.8, h * 1.25);
        ctx.globalAlpha = 1;
        ctx.fillStyle = b.color;
        ctx.fillRect(ox - w * 0.5, oy - h * 0.55, w, h);
      }

      if (needsRotate) {
        ctx.restore();
      }
    }
  }

  function renderPlayerSquad() {
    const p = state.player;
    if (p.squad <= 0) return;

    const visCount = getVisualCount(p.squad);
    const halfW = getSquadHalfWidth();

    // Overdrive aura under squad
    if (p.overdriveTimer > 0) {
      ctx.save();
      const pulse = 0.25 + Math.sin(state.time * 16) * 0.1;
      ctx.fillStyle = `rgba(250, 204, 21, ${pulse})`;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 4, halfW + 18, 34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Draw soldiers back-to-front by dy
    const soldiers = [];
    for (let i = 0; i < visCount; i++) {
      const off = FORMATION_OFFSETS[i];
      soldiers.push({
        x: p.x + off.dx,
        y: p.y + off.dy,
        phase: i * 0.85,
      });
    }
    soldiers.sort((a, b) => a.y - b.y);

    const wColor = getCurrentWeapon().color;
    for (const s of soldiers) {
      const bob = Math.sin(state.time * 14 + s.phase) * 1.7;
      const sx = s.x;
      const sy = s.y + bob;

      // Shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
      ctx.beginPath();
      ctx.ellipse(sx, sy + 9, 8.5, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      // Shoulders / vest
      ctx.fillStyle = p.hitFlash > 0 ? '#fda4af' : '#1d4ed8';
      roundRectPath(ctx, sx - 8, sy - 3, 16, 11, 5);
      ctx.fill();

      // Rifle barrel pointing upward
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(sx + 4, sy - 14, 3, 12);
      ctx.fillStyle = wColor;
      ctx.fillRect(sx + 4.3, sy - 15, 2.4, 3);

      // Tactical helmet
      ctx.beginPath();
      ctx.arc(sx, sy - 4, 6.6, 0, Math.PI * 2);
      ctx.fillStyle = p.hitFlash > 0 ? '#ffffff' : '#38bdf8';
      ctx.fill();
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // Energy Shield Dome
    if (p.shield > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.85)';
      ctx.fillStyle = 'rgba(52, 211, 153, 0.14)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y - 2, halfW + 15, 36, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Squad Count Badge right below formation
    const popScale = 1 + (p.badgePop / 0.28) * 0.24;
    ctx.save();
    ctx.translate(p.x, p.y + 42);
    ctx.scale(popScale, popScale);

    const sqText = formatCompact(p.squad);
    const badgeText = p.shield > 0 ? `👥 ${sqText}  🛡️${p.shield}` : `👥 ${sqText}`;
    ctx.font = '900 14px "Segoe UI", sans-serif';
    const bw = Math.max(66, ctx.measureText(badgeText).width + 20);
    roundRectPath(ctx, -bw * 0.5, -13, bw, 26, 13);
    ctx.fillStyle = p.badgePop > 0 && !p.badgePopGood ? 'rgba(190, 18, 60, 0.92)' : 'rgba(14, 116, 144, 0.92)';
    ctx.fill();
    ctx.strokeStyle = p.badgePop > 0 && !p.badgePopGood ? '#fda4af' : '#7dd3fc';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, 0, 0.5);
    ctx.restore();
  }

  function renderEffects() {
    // Shockwaves
    for (const sw of state.shockwaves) {
      const alpha = clamp(sw.life / sw.maxLife, 0, 1);
      ctx.save();
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = alpha * 0.85;
      ctx.lineWidth = 4 * alpha;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Particles
    for (const pt of state.particles) {
      const alpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r * (0.4 + alpha * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Floating Popups
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const pop of state.popups) {
      const alpha = clamp(pop.life / (pop.maxLife * 0.55), 0, 1);
      ctx.globalAlpha = alpha;
      ctx.font = `900 ${pop.size}px "Pretendard", "Segoe UI", sans-serif`;
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(7, 11, 20, 0.85)';
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.globalAlpha = 1;

    // Screen flash
    if (state.flashAlpha > 0) {
      ctx.fillStyle = state.flashColor;
      ctx.globalAlpha = state.flashAlpha;
      ctx.fillRect(0, 0, LOGICAL_W, state.logicalH);
      ctx.globalAlpha = 1;
    }
  }

  function render() {
    ctx.save();
    ctx.scale(state.dpr, state.dpr);

    if (state.shakeTime > 0) {
      const sx = (Math.random() * 2 - 1) * state.shakeMag;
      const sy = (Math.random() * 2 - 1) * state.shakeMag;
      ctx.translate(sx, sy);
    }

    renderRoad();
    renderGates();
    renderBarrels();
    renderEnemies();
    renderBullets();
    renderPlayerSquad();
    renderEffects();

    ctx.restore();
  }

  // Input Handling — Keyboard (A/D, ArrowLeft/ArrowRight)
  window.addEventListener('keydown', (e) => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      state.keys.left = true;
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      state.keys.right = true;
    } else if (e.code === 'Enter') {
      if (state.mode === 'menu' || state.mode === 'gameover') {
        e.preventDefault();
        startGame();
      } else if (state.mode === 'paused') {
        e.preventDefault();
        resumeGame();
      }
    } else if (e.key === 'Alt' || e.code === 'AltLeft' || e.code === 'AltRight') {
      // Prevent Windows browser menu bar from stealing focus on a bare Alt tap
      if (state.mode === 'playing') {
        e.preventDefault();
      }
    } else if (e.code === 'KeyP' || e.code === 'Space' || e.code === 'Escape') {
      if (state.mode === 'playing') {
        e.preventDefault();
        pauseGame();
      } else if (state.mode === 'paused') {
        e.preventDefault();
        resumeGame();
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      state.keys.left = false;
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      state.keys.right = false;
    } else if (e.key === 'Alt' || e.code === 'AltLeft' || e.code === 'AltRight') {
      if (state.mode === 'playing') {
        e.preventDefault();
      }
    }
  });

  function handleFocusLoss() {
    state.keys.left = false;
    state.keys.right = false;
    state.pointer.active = false;
    state.pointer.id = null;
    if (state.mode === 'playing') {
      setTimeout(() => {
        if (state.mode === 'playing' && (document.hidden || !document.hasFocus())) {
          pauseGame();
        }
      }, 0);
    }
  }

  window.addEventListener('blur', handleFocusLoss);
  window.addEventListener('pagehide', handleFocusLoss);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) handleFocusLoss();
  });

  // Input Handling — Touch & Mouse Horizontal Slide anywhere on canvas
  canvas.addEventListener('pointerdown', (e) => {
    if (state.mode !== 'playing') return;
    sfx.init();
    state.pointer.active = true;
    state.pointer.id = e.pointerId;
    state.pointer.lastClientX = e.clientX;
    if (canvas.setPointerCapture) {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture is unsupported
      }
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!state.pointer.active || e.pointerId !== state.pointer.id || state.mode !== 'playing') return;
    const dxScreen = e.clientX - state.pointer.lastClientX;
    state.pointer.lastClientX = e.clientX;

    // Slight sensitivity boost (1.22x) makes one-thumb mobile sweeps effortless
    const dxLogical = dxScreen * state.scaleX * 1.22;
    state.player.x = clamp(state.player.x + dxLogical, ROAD_LEFT + 22, ROAD_RIGHT - 22);
    updateTouchKnob();
  });

  function endPointer(e) {
    if (state.pointer.id === e.pointerId) {
      state.pointer.active = false;
      state.pointer.id = null;
    }
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener(
    'touchmove',
    (e) => {
      if (state.mode === 'playing') e.preventDefault();
    },
    { passive: false }
  );

  // UI Buttons
  btnStart.addEventListener('click', startGame);
  btnRetry.addEventListener('click', startGame);
  btnPause.addEventListener('click', () => {
    if (state.mode === 'playing') pauseGame();
    else if (state.mode === 'paused') resumeGame();
  });
  btnResume.addEventListener('click', resumeGame);
  btnRestartPause.addEventListener('click', startGame);
  btnMute.addEventListener('click', () => {
    sfx.init();
    const muted = sfx.toggleMute();
    btnMute.textContent = muted ? '🔇' : '🔊';
  });

  // Main Animation Loop
  let lastFrameTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, Math.max(0, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    if (state.mode === 'playing') {
      update(dt);
    } else if (state.mode === 'menu') {
      // Gentle background road scroll in menu
      state.time += dt;
      state.roadOffset = (state.roadOffset + 120 * dt) % 64;
    }

    render();
    requestAnimationFrame(loop);
  }

  // Expose lightweight debug hook for automated smoke checks if needed
  window.__BRIDGE_BLITZ__ = { state, startGame };

  requestAnimationFrame(loop);
})();
