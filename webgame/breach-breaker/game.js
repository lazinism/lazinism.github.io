(() => {
  'use strict';

  const APP_VERSION = 'v1.0.4';
  const STORAGE_BEST_KEY = 'breach_breaker_best_score_v1';

  // Logical Arena Coordinates
  const LOGICAL_W = 450;
  const ARENA_LEFT = 15;
  const ARENA_RIGHT = 435;
  const ARENA_W = ARENA_RIGHT - ARENA_LEFT; // 420
  const CEIL_Y = 98;
  const GRID_TOP = 112;
  const GRID_COLS = 15;
  const CELL_W = ARENA_W / GRID_COLS; // 28
  const CELL_H = 21;

  const BALL_R = 6.0;
  const MAX_BALLS = 64;
  const MAX_PARTICLES = 320;
  const MAX_SUBSTEP_DIST = 3.4;

  // Stage Blueprints (15 columns per row)
  // Legend:
  // . = empty
  // 1,2,3,5 = breakable neon blocks (HP = 1,2,3,5)
  // W = indestructible cyber wall
  // L = 45deg wedge top-left solid (◤ - reflects bottom-up shots RIGHT)
  // R = 45deg wedge top-right solid (◥ - reflects bottom-up shots LEFT)
  // l = 45deg wedge bottom-left solid (◣ - reflects falling balls RIGHT)
  // r = 45deg wedge bottom-right solid (◢ - reflects falling balls LEFT)
  // X = x2 Splitter Prism
  // T = x3 Splitter Prism
  // B = Chain Bomb
  // C = Vault Core (massive blast + +3 balls)
  // O = Indestructible Pinball Bumper (speed surge)
  // P = Powerup Prism (guaranteed capsule drop)
  const STAGES = [
    {
      name: 'CHIMNEY VAULT',
      breaches: [
        { col: 7, row: 11 },
        { col: 2, row: 11 },
        { col: 12, row: 11 },
      ],
      rows: [
        'L121111C111121R',
        'W1112111112111W',
        'W1211121211121W',
        'W11B1T111T1B11W',
        'W121111B111121W',
        'W111211P112111W',
        'W1211121211121W',
        'W111T11111T111W',
        'W12B1112111B21W',
        'W1111211121111W',
        'Wl11111T11111rW',
        'WW2WWW1.1WWW2WW',
        '.....W...W.....',
      ],
    },
    {
      name: 'TWIN REACTORS',
      breaches: [
        { col: 2, row: 12 },
        { col: 12, row: 12 },
        { col: 7, row: 12 },
      ],
      rows: [
        'L12C21W.W12C21R',
        'W11111WPW11111W',
        'W12121W.W12121W',
        'W11O11W2W11O11W',
        'W1T1T1W.W1T1T1W',
        'W12B21W1W12B21W',
        'W11111W.W11111W',
        'W12O21W2W12O21W',
        'W1T1T1W.W1T1T1W',
        'W12121W1W12121W',
        'W11111W.W11111W',
        'Wl1111...1111rW',
        'WW.2WWW1WWW2.WW',
      ],
    },
    {
      name: 'ZIGZAG LABYRINTH',
      breaches: [
        { col: 7, row: 12 },
        { col: 3, row: 8 },
        { col: 11, row: 4 },
      ],
      rows: [
        'L111C1TPT1C111R',
        'W1211111111121W',
        'W11B1211121B11W',
        'W111111T111111W',
        'WW12WWWW12...1W',
        'W1T1111O1111T1W',
        'W1211121211121W',
        'W111211B112111W',
        'W1...21W1WW21WW',
        'W1112111112111W',
        'W1211111111121W',
        'W11111BT111111W',
        'WW12WW...WW21WW',
      ],
    },
    {
      name: 'HOURGLASS CORE',
      breaches: [
        { col: 7, row: 11 },
        { col: 7, row: 12 },
      ],
      rows: [
        'L1211TCPCT1121R',
        'W1112111112111W',
        'W1211121211121W',
        'W111O11B11O111W',
        'W12111T1T11121W',
        'W1112111112111W',
        'W121112P211121W',
        'Wl1211T1T1121rW',
        'WWl112111211rWW',
        '.WWl112B211rWW.',
        '..WWl11111rWW..',
        '..WW3W...W3WW..',
        '.......T.......',
      ],
    },
    {
      name: 'PINBALL CITADEL',
      breaches: [
        { col: 2, row: 12 },
        { col: 7, row: 12 },
        { col: 12, row: 12 },
      ],
      rows: [
        'L1C1RL1P1RL1C1R',
        'W121WW1B1WW121W',
        'W111WW111WW111W',
        'W1O1211T1121O1W',
        'W111W12121W111W',
        'W1B1W11111W1B1W',
        'WT1211O1O1121TW',
        'W111W12121W111W',
        'W121W11B11W121W',
        'W1O1111T1111O1W',
        'W121W11211W121W',
        'W1.1WW.1.WW1.1W',
        'W3.3W2...2W3.3W',
      ],
    },
    {
      name: 'BUNKER FLANK',
      breaches: [
        { col: 0, row: 9 },
        { col: 14, row: 9 },
      ],
      rows: [
        'L.T211CPC112T.R',
        '...1211T1121...',
        '.W11121112111W.',
        '.W1B1T212T1B1W.',
        '.W12111111121W.',
        '.W11121B12111W.',
        '.W12111P11121W.',
        '.W11T12121T11W.',
        '.W12111111121W.',
        '.W11121B12111W.',
        '.Wl111T2T111rW.',
        '.WW3W53235W3WW.',
      ],
    },
    {
      name: 'DIAMOND PRISM',
      breaches: [
        { col: 7, row: 11 },
        { col: 1, row: 5 },
        { col: 13, row: 5 },
      ],
      rows: [
        'L....11C11....R',
        '...112T1T211...',
        '..12111111121..',
        '.121121B121121.',
        '.11W11O1O11W11.',
        '.121111P111121.',
        '.11W1T212T1W11.',
        '.121111B111121.',
        '..12112121121..',
        '...1W1T1T1W1...',
        '....WW111WW....',
        '....WW1.1WW....',
      ],
    },
    {
      name: 'SKY VAULT',
      breaches: [
        { col: 7, row: 8 },
        { col: 2.5, row: 8 },
        { col: 11.5, row: 8 },
      ],
      rows: [
        'L11B11CPC11B11R',
        'W121T11111T121W',
        'W1111211121111W',
        'W121112B211121W',
        'W11T111P111T11W',
        'W1211211121121W',
        'W111111B111111W',
        'Wl12111T11121rW',
        'WW..WW1.1WW..WW',
        '....O.....O....',
        '..111..2..111..',
        '..212..1..212..',
      ],
    },
    {
      name: 'PRISM HONEYCOMB',
      breaches: [
        { col: 7, row: 11 },
        { col: 2, row: 11 },
        { col: 12, row: 11 },
      ],
      rows: [
        'L1C1W12T21W1C1R',
        'W121W11111W121W',
        'W111W11B11W111W',
        'WBT121O1O121TBW',
        'W121W12C21W121W',
        'W111W11111W111W',
        'W121112B211121W',
        'W111W11P11W111W',
        'W121W12121W121W',
        'W1T1111T1111T1W',
        'W..2W11111W2..W',
        'W211WW2.2WW112W',
        '.......P.......',
      ],
    },
    {
      name: 'VORTEX SPIRAL',
      breaches: [
        { col: 13, row: 12 },
        { col: 14, row: 3 },
        { col: 4, row: 12 },
      ],
      rows: [
        'L11111B1T11111R',
        'W1211111111121.',
        'W1112111112111.',
        'W1.WW2WWWWW2W1.',
        'W1.W1112111.W1.',
        'W1.W1T1C1T1.W1.',
        'W1.W121P121.W1.',
        'W1.W111B111.W1.',
        'W1.W1T121T1.W1.',
        'W1.WW11111WWW1.',
        'W111121112111..',
        'W121111B11111..',
        'WWWW2WWWWWW....',
      ],
    },
    {
      name: 'TWIN CHUTES',
      breaches: [
        { col: 3, row: 11 },
        { col: 11, row: 11 },
        { col: 7, row: 10 },
      ],
      rows: [
        'L11C111P111C11R',
        'W1211T111T1121W',
        'W111211B112111W',
        'W121112C211121W',
        'W11B1111111B11W',
        'W121121T121121W',
        'W1111121211111W',
        'W12T111B111T21W',
        'W1111211121111W',
        'Wl1.111T111.1rW',
        'WW2.WW212WW.2WW',
        '..W.W.....W.W..',
        '..W.W..O..W.W..',
      ],
    },
    {
      name: 'PACHINKO BOWL',
      breaches: [
        { col: 7, row: 11 },
        { col: 5, row: 11 },
        { col: 9, row: 11 },
      ],
      rows: [
        'L121C1TPT1C121R',
        'W1111111111111W',
        'W1O11B1O1B11O1W',
        'W1121111112111W',
        'W1211T111T1121W',
        'W111O11211O111W',
        'W121111B111121W',
        'W1T112111211T1W',
        'W111O11211O111W',
        'W1211111111121W',
        'Wl11111O11111rW',
        'WW121..1..121WW',
        '..W....1....W..',
      ],
    },
    {
      name: 'CASTLE TURRETS',
      breaches: [
        { col: 7, row: 11 },
        { col: 2, row: 11 },
        { col: 12, row: 11 },
      ],
      rows: [
        'L1C1R.1P1.L1C1R',
        'W1T1W.1B1.W1T1W',
        'W121W11111W121W',
        'W111W12C21W111W',
        'W1211111111121W',
        'W11B121T121B11W',
        'W1211121211121W',
        'W111T11111T111W',
        'W121111B111121W',
        'W1112111112111W',
        'Wl12111T11121rW',
        'WW.2WW1.1WW2.WW',
        'W....W...W....W',
      ],
    },
    {
      name: 'X-CROSS REACTOR',
      breaches: [
        { col: 7, row: 11 },
        { col: 0, row: 7 },
        { col: 14, row: 7 },
      ],
      rows: [
        'L11111C1C11111R',
        '.1W111TPT111W1.',
        '.11W1211121W11.',
        '.121W11B11W121.',
        '.T111W1O1W111T.',
        '.12B1121211B21.',
        '.111121T121111.',
        '.1211W1O1W1121.',
        '.111W11B11W111.',
        '.12W1121211W21.',
        '.1W1111T1111W1.',
        '..W...1.1...W..',
      ],
    },
    {
      name: 'CRUISER DECKS',
      breaches: [
        { col: 7, row: 11 },
        { col: 2, row: 11 },
        { col: 12, row: 11 },
      ],
      rows: [
        'L11B11CPC11B11R',
        'W1211T111T1121W',
        'W1112111112111W',
        'WW1.WW212WW.1WW',
        'W1111O1T1O1111W',
        'W121111B111121W',
        'W1112111112111W',
        'WW21WW1.1WW12WW',
        'W121111T111121W',
        'W111T11B11T111W',
        'Wl11121112111rW',
        'WW.2W1...1W2.WW',
      ],
    },
    {
      name: 'OMEGA FORTRESS',
      breaches: [
        { col: 0, row: 9 },
        { col: 14, row: 9 },
        { col: 7, row: 11 },
      ],
      rows: [
        'L.TC121P121CT.R',
        '...121TCT121...',
        '.W11121112111W.',
        '.W1O121B121O1W.',
        '.W1B1W121W1B1W.',
        '.WT21W1O1W12TW.',
        '.W11121112111W.',
        '.W1C121B121C1W.',
        '.W121W1T1W121W.',
        '.W111W121W111W.',
        '.Wl12W1T1W21rW.',
        '.WW3WW3.3WW3WW.',
      ],
    },
  ];

  const POWERUPS = {
    fire: { id: 'fire', label: 'FIREBALL', icon: '🔥', color: '#fb923c', glow: 'rgba(251, 146, 60, 0.45)' },
    multi: { id: 'multi', label: '×3 SPLIT', icon: '⚡', color: '#38bdf8', glow: 'rgba(56, 189, 248, 0.45)' },
    wide: { id: 'wide', label: 'WIDE BAR', icon: '⬌', color: '#34d399', glow: 'rgba(52, 211, 153, 0.45)' },
    laser: { id: 'laser', label: 'TWIN LASER', icon: '🔫', color: '#e879f9', glow: 'rgba(232, 121, 249, 0.45)' },
    shield: { id: 'shield', label: 'SHIELD', icon: '🛡', color: '#22d3ee', glow: 'rgba(34, 211, 238, 0.45)' },
  };
  const POWERUP_KEYS = Object.keys(POWERUPS);

  const ROW_COLORS = [
    { fill: '#22d3ee', top: '#a5f3fc', dark: '#0e7490' },
    { fill: '#38bdf8', top: '#bae6fd', dark: '#0369a1' },
    { fill: '#34d399', top: '#a7f3d0', dark: '#047857' },
    { fill: '#a78bfa', top: '#ddd6fe', dark: '#5b21b6' },
    { fill: '#f472b6', top: '#fbcfe8', dark: '#9d174d' },
    { fill: '#fbbf24', top: '#fef08a', dark: '#b45309' },
  ];

  // DOM References
  const shellEl = document.getElementById('game-shell');
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  const hudEl = document.getElementById('hud');
  const hudStageEl = document.getElementById('hud-stage-val');
  const hudScoreEl = document.getElementById('hud-score-val');
  const hudLivesEl = document.getElementById('hud-lives-val');
  const hudBallsEl = document.getElementById('hud-balls-val');
  const hudComboChip = document.getElementById('hud-combo-chip');
  const hudComboEl = document.getElementById('hud-combo-val');
  const hudMultEl = document.getElementById('hud-mult-val');
  const hudOdChip = document.getElementById('hud-od-chip');
  const hudOdFill = document.getElementById('hud-od-fill');
  const hudOdVal = document.getElementById('hud-od-val');
  const progressLabelEl = document.getElementById('progress-label');
  const progressValEl = document.getElementById('progress-val');
  const progressFillEl = document.getElementById('progress-fill');

  const stageBannerEl = document.getElementById('stage-banner');
  const stageBannerSubEl = document.getElementById('stage-banner-sub');
  const stageBannerTitleEl = document.getElementById('stage-banner-title');

  const touchBarEl = document.getElementById('touch-bar');
  const touchHintEl = document.getElementById('touch-hint');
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
  const resMaxBallsEl = document.getElementById('res-max-balls');
  const resMaxComboEl = document.getElementById('res-max-combo');
  const resBricksEl = document.getElementById('res-bricks');
  const newRecordTagEl = document.getElementById('new-record-tag');
  const gameoverReasonEl = document.getElementById('gameover-reason');

  const btnStart = document.getElementById('btn-start');
  const btnPause = document.getElementById('btn-pause');
  const btnMute = document.getElementById('btn-mute');
  const btnResume = document.getElementById('btn-resume');
  const btnRestartPause = document.getElementById('btn-restart-pause');
  const btnRetry = document.getElementById('btn-retry');

  const sfx = new window.SoundFX();

  // Helpers
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const rand = (min, max) => min + Math.random() * (max - min);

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
      // Ignore private browsing storage errors
    }
  }

  // Game State
  const state = {
    mode: 'menu', // 'menu' | 'playing' | 'paused' | 'gameover'
    logicalH: 800,
    dpr: 1,
    scaleX: 1,
    scaleY: 1,
    time: 0,
    hitstop: 0,
    shakeTime: 0,
    shakeMag: 0,
    flashAlpha: 0,
    flashColor: '#22d3ee',

    bestScore: loadBestScore(),
    score: 0,
    nextExtraLifeScore: 25000,
    stage: 1,
    stageName: STAGES[0].name,
    stageClearing: false,
    stageClearTimer: 0,
    lives: 3,

    // Stats
    maxBalls: 1,
    maxCombo: 0,
    bricksBroken: 0,

    // Combo & Overdrive
    combo: 0,
    comboTimer: 0,
    overdriveGauge: 0, // 0..100
    overdriveTimer: 0, // seconds remaining when active
    noBrickHitTime: 0,

    // Active Buff Timers
    fireTimer: 0,
    wideTimer: 0,
    laserTimer: 0,
    laserCooldown: 0,
    shieldTimer: 0,

    // Paddle & Launch
    paddle: {
      x: LOGICAL_W * 0.5,
      y: 684,
      w: 92,
      targetW: 92,
      h: 15,
      vx: 0,
      hitFlash: 0,
    },
    ballDocked: true,
    aimAngle: 0, // radians from straight up (-1.08 .. +1.08)

    // Board
    bricks: [],
    grid: [],
    breachTargets: [],
    breachMisses: 0,
    bricksSincePaddle: 0,
    totalBreakable: 0,
    remainingBreakable: 0,
    baseBallSpeed: 460,

    // Dynamic Entities
    balls: [],
    lasers: [],
    capsules: [],
    particles: [],
    shockwaves: [],
    popups: [],
    pendingBombs: [],

    // Input
    keys: { left: false, right: false, aimLeft: false, aimRight: false },
    pointer: {
      active: false,
      id: null,
      type: 'mouse',
      startX: 0,
      startY: 0,
      lastClientX: 0,
      downTime: 0,
      movedDist: 0,
      aimMode: false,
    },
  };

  startBestEl.textContent = state.bestScore.toLocaleString();

  // Canvas Resize
  function resizeCanvas() {
    const rect = shellEl.getBoundingClientRect();
    const aspect = rect.height / Math.max(1, rect.width);
    state.logicalH = clamp(Math.round(LOGICAL_W * aspect), 700, 940);
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(LOGICAL_W * state.dpr);
    canvas.height = Math.round(state.logicalH * state.dpr);
    state.scaleX = LOGICAL_W / Math.max(1, rect.width);
    state.scaleY = state.logicalH / Math.max(1, rect.height);

    state.paddle.y = state.logicalH - 114;
    updateTouchKnob();
  }

  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();

  function updateTouchKnob() {
    const halfW = state.paddle.w * 0.5;
    const minX = ARENA_LEFT + halfW;
    const maxX = ARENA_RIGHT - halfW;
    const norm = clamp((state.paddle.x - minX) / Math.max(1, maxX - minX), 0, 1);
    touchKnobEl.style.left = `${(12 + norm * 76).toFixed(2)}%`;
  }

  function getComboMultiplier() {
    let mult = 1;
    if (state.combo >= 80) mult = 5;
    else if (state.combo >= 45) mult = 4;
    else if (state.combo >= 22) mult = 3;
    else if (state.combo >= 8) mult = 2;
    if (state.overdriveTimer > 0) mult *= 2;
    return mult;
  }

  function getLoopIndex() {
    return Math.floor((state.stage - 1) / STAGES.length) + 1;
  }

  function addScore(basePoints, x, y, color = '#fbbf24', label = null) {
    const loopBonus = 1 + (getLoopIndex() - 1) * 0.5;
    const pts = Math.round(basePoints * getComboMultiplier() * loopBonus);
    state.score += pts;

    if (state.score >= state.nextExtraLifeScore) {
      if (state.lives < 5) {
        state.lives++;
        spawnPopup(LOGICAL_W * 0.5, state.paddle.y - 44, '+1 EXTRA LIFE!', '#34d399', 16);
        sfx.playPowerup();
      }
      state.nextExtraLifeScore += 45000;
    }

    if (label || pts >= 150) {
      spawnPopup(x, y, label || `+${pts.toLocaleString()}`, color, pts >= 500 ? 15 : 12);
    }
    return pts;
  }

  function triggerShake(mag, dur = 0.16) {
    state.shakeMag = Math.max(state.shakeMag, mag);
    state.shakeTime = Math.max(state.shakeTime, dur);
  }

  function triggerFlash(color, alpha = 0.28) {
    state.flashColor = color;
    state.flashAlpha = Math.max(state.flashAlpha, alpha);
  }

  function spawnPopup(x, y, text, color = '#ffffff', size = 13) {
    if (state.popups.length > 40) state.popups.shift();
    state.popups.push({
      x: clamp(x, ARENA_LEFT + 34, ARENA_RIGHT - 34),
      y,
      vy: -44,
      text,
      color,
      size,
      life: 0.78,
      maxLife: 0.78,
    });
  }

  function spawnParticles(x, y, color, count = 8, speedMax = 210) {
    for (let i = 0; i < count; i++) {
      if (state.particles.length >= MAX_PARTICLES) {
        state.particles.shift();
      }
      const ang = rand(0, Math.PI * 2);
      const spd = rand(45, speedMax);
      state.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: rand(2.2, 4.8),
        color,
        life: rand(0.24, 0.52),
        maxLife: 0.52,
      });
    }
  }

  function spawnShockwave(x, y, maxR, color = '#22d3ee') {
    state.shockwaves.push({
      x,
      y,
      r: 8,
      maxR,
      color,
      life: 0.34,
      maxLife: 0.34,
    });
  }

  // Build Stage Layout
  function mirrorChar(ch) {
    if (ch === 'L') return 'R';
    if (ch === 'R') return 'L';
    if (ch === 'l') return 'r';
    if (ch === 'r') return 'l';
    return ch;
  }

  function loadStage(stageNum) {
    const idx = (stageNum - 1) % STAGES.length;
    const loop = Math.floor((stageNum - 1) / STAGES.length);
    const bp = STAGES[idx];
    const flipX = loop > 0 && loop % 2 === 1;

    state.stage = stageNum;
    state.stageName = loop > 0 ? `${bp.name} MK.${loop + 1}` : bp.name;
    state.stageClearing = false;
    state.stageClearTimer = 0;
    state.noBrickHitTime = 0;
    state.baseBallSpeed = Math.min(620, 458 + Math.min(stageNum - 1, 14) * 11);
    state.fireTimer = 0;
    state.wideTimer = 0;
    state.laserTimer = 0;
    state.shieldTimer = 0;
    state.paddle.vx = 0;

    state.bricks = [];
    state.grid = [];
    state.breachTargets = (bp.breaches || []).map((t) => {
      const col = flipX ? GRID_COLS - 1 - t.col : t.col;
      return {
        col,
        row: t.row,
        x: ARENA_LEFT + (col + 0.5) * CELL_W,
        y: GRID_TOP + (t.row + 0.5) * CELL_H,
      };
    });
    state.breachMisses = 0;
    state.bricksSincePaddle = 0;
    state.pendingBombs = [];
    state.capsules = [];
    state.lasers = [];
    state.totalBreakable = 0;
    state.remainingBreakable = 0;

    for (let r = 0; r < bp.rows.length; r++) {
      const rowArr = new Array(GRID_COLS).fill(null);
      state.grid.push(rowArr);
      const rawRow = bp.rows[r];
      const rowStr = flipX
        ? rawRow.split('').reverse().map(mirrorChar).join('')
        : rawRow;

      for (let c = 0; c < GRID_COLS; c++) {
        const ch = rowStr[c] || '.';
        if (ch === '.') continue;

        const x = ARENA_LEFT + c * CELL_W;
        const y = GRID_TOP + r * CELL_H;
        const cx = x + CELL_W * 0.5;
        const cy = y + CELL_H * 0.5;

        let brick = {
          row: r,
          col: c,
          x,
          y,
          w: CELL_W,
          h: CELL_H,
          cx,
          cy,
          kind: 'normal',
          shape: 'rect',
          breakable: true,
          hp: 1,
          maxHp: 1,
          hitFlash: 0,
          pulsePhase: rand(0, Math.PI * 2),
          color: ROW_COLORS[r % ROW_COLORS.length],
        };

        if (ch >= '1' && ch <= '9') {
          const baseHp = parseInt(ch, 10);
          const scaledHp = baseHp >= 2 ? baseHp + loop : 1;
          brick.hp = scaledHp;
          brick.maxHp = scaledHp;
          brick.kind = baseHp >= 3 ? 'armor' : baseHp === 2 ? 'reinforced' : 'normal';
        } else if (ch === 'W') {
          brick.kind = 'wall';
          brick.breakable = false;
          brick.hp = 9999;
          brick.maxHp = 9999;
        } else if (ch === 'L' || ch === 'R' || ch === 'l' || ch === 'r') {
          brick.kind = 'wedge';
          brick.shape = 'tri';
          brick.isCeilingWedge = ch === 'L' || ch === 'R';
          brick.breakable = false;
          brick.hp = 9999;
          brick.maxHp = 9999;
          if (ch === 'L') {
            brick.tri = [{ x, y }, { x: x + CELL_W, y }, { x, y: y + CELL_H }];
          } else if (ch === 'R') {
            brick.tri = [{ x, y }, { x: x + CELL_W, y }, { x: x + CELL_W, y: y + CELL_H }];
          } else if (ch === 'l') {
            brick.tri = [{ x, y }, { x, y: y + CELL_H }, { x: x + CELL_W, y: y + CELL_H }];
          } else {
            brick.tri = [{ x: x + CELL_W, y }, { x: x + CELL_W, y: y + CELL_H }, { x, y: y + CELL_H }];
          }
        } else if (ch === 'O') {
          brick.kind = 'bumper';
          brick.shape = 'circle';
          brick.r = 10.2;
          brick.breakable = false;
          brick.hp = 9999;
          brick.maxHp = 9999;
        } else if (ch === 'X') {
          brick.kind = 'split2';
          brick.hp = 1;
          brick.maxHp = 1;
        } else if (ch === 'T') {
          brick.kind = 'split3';
          brick.hp = 1;
          brick.maxHp = 1;
        } else if (ch === 'B') {
          brick.kind = 'bomb';
          brick.hp = 1;
          brick.maxHp = 1;
        } else if (ch === 'C') {
          brick.kind = 'core';
          const coreHp = 4 + loop;
          brick.hp = coreHp;
          brick.maxHp = coreHp;
        } else if (ch === 'P') {
          brick.kind = 'power';
          brick.hp = 1;
          brick.maxHp = 1;
        }

        if (brick.breakable) {
          state.totalBreakable++;
          state.remainingBreakable++;
        }

        state.bricks.push(brick);
        rowArr[c] = brick;
      }
    }

    dockBall();
    updateHUD();
  }

  function createBall(x, y, vx, vy) {
    return {
      x,
      y,
      vx,
      vy,
      r: BALL_R,
      flatBounces: 0,
      trail: [],
    };
  }

  function dockBall() {
    state.ballDocked = true;
    state.aimAngle = 0;
    state.balls = [
      createBall(
        state.paddle.x,
        state.paddle.y - state.paddle.h * 0.5 - BALL_R - 1,
        0,
        0
      ),
    ];
    touchHintEl.textContent = '◀ 좌우 슬라이드 · 탭 / Space로 발사 ▶';
  }

  function launchDockedBall() {
    if (!state.ballDocked || state.mode !== 'playing' || state.stageClearing) return;
    sfx.init();
    state.ballDocked = false;
    const speed = getTargetBallSpeed();
    const rawAngle = clamp(state.aimAngle, -1.08, 1.08);
    const b = state.balls[0] || createBall(state.paddle.x, state.paddle.y - state.paddle.h * 0.5 - BALL_R - 1, 0, 0);
    const angle = nudgeAngleTowardBreach(b.x, b.y, rawAngle, true);
    b.vx = Math.sin(angle) * speed;
    b.vy = -Math.cos(angle) * speed;
    state.balls = [b];
    touchHintEl.textContent = '◀ 좌우로 슬라이드 ▶';
    sfx.playLaunch();
    spawnParticles(b.x, b.y, '#67e8f9', 8, 140);
  }

  function getTargetBallSpeed() {
    return state.baseBallSpeed * (state.overdriveTimer > 0 ? 1.18 : 1);
  }

  function startGame() {
    sfx.init();
    state.score = 0;
    state.nextExtraLifeScore = 25000;
    state.lives = 3;
    state.maxBalls = 1;
    state.maxCombo = 0;
    state.bricksBroken = 0;
    state.combo = 0;
    state.comboTimer = 0;
    state.overdriveGauge = 0;
    state.overdriveTimer = 0;
    state.fireTimer = 0;
    state.wideTimer = 0;
    state.laserTimer = 0;
    state.shieldTimer = 0;
    state.paddle.x = LOGICAL_W * 0.5;
    state.paddle.w = 92;
    state.paddle.targetW = 92;
    state.particles = [];
    state.shockwaves = [];
    state.popups = [];

    loadStage(1);
    state.mode = 'playing';

    overlayStart.classList.add('hidden');
    overlayPause.classList.add('hidden');
    overlayGameOver.classList.add('hidden');
    stageBannerEl.classList.add('hidden');
    hudEl.classList.remove('hidden');
    touchBarEl.classList.remove('hidden');
    updateTouchKnob();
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
  }

  function endGame(reason = '모든 코어 라이프를 소모했습니다.') {
    state.mode = 'gameover';
    sfx.playGameOver();

    const isNewBest = state.score > state.bestScore;
    if (isNewBest) {
      state.bestScore = state.score;
      saveBestScore(state.bestScore);
      startBestEl.textContent = state.bestScore.toLocaleString();
    }

    gameoverReasonEl.textContent = reason;
    resScoreEl.textContent = state.score.toLocaleString();
    resBestEl.textContent = state.bestScore.toLocaleString();
    resStageEl.textContent = String(state.stage);
    resMaxBallsEl.textContent = `×${state.maxBalls}`;
    resMaxComboEl.textContent = state.maxCombo.toLocaleString();
    resBricksEl.textContent = state.bricksBroken.toLocaleString();

    if (isNewBest && state.score > 0) {
      newRecordTagEl.classList.remove('hidden');
    } else {
      newRecordTagEl.classList.add('hidden');
    }

    hudEl.classList.add('hidden');
    touchBarEl.classList.add('hidden');
    stageBannerEl.classList.add('hidden');
    overlayPause.classList.add('hidden');
    overlayGameOver.classList.remove('hidden');
  }

  function updateHUD() {
    hudStageEl.textContent = String(state.stage);
    hudScoreEl.textContent = state.score.toLocaleString();
    hudLivesEl.textContent = String(state.lives);
    hudBallsEl.textContent = `×${state.balls.length}`;

    hudComboEl.textContent = String(state.combo);
    hudMultEl.textContent = `×${getComboMultiplier()}`;
    if (state.combo >= 8) hudComboChip.classList.add('hot');
    else hudComboChip.classList.remove('hot');

    if (state.overdriveTimer > 0) {
      hudOdChip.classList.add('overdrive-active');
      hudOdFill.style.width = `${((state.overdriveTimer / 7.5) * 100).toFixed(1)}%`;
      hudOdVal.textContent = `${state.overdriveTimer.toFixed(1)}s`;
    } else {
      hudOdChip.classList.remove('overdrive-active');
      hudOdFill.style.width = `${clamp(state.overdriveGauge, 0, 100).toFixed(1)}%`;
      hudOdVal.textContent = `${Math.floor(state.overdriveGauge)}%`;
    }

    const total = Math.max(1, state.totalBreakable);
    const cleared = total - state.remainingBreakable;
    const pct = Math.round((cleared / total) * 100);
    progressLabelEl.textContent = `STAGE ${state.stage} · ${state.stageName} (남은 ${state.remainingBreakable})`;
    progressValEl.textContent = `${pct}%`;
    progressFillEl.style.width = `${pct}%`;
  }

  // Powerups & Overdrive
  function activateOverdrive() {
    state.overdriveGauge = 100;
    state.overdriveTimer = 7.5;
    sfx.playOverdrive();
    triggerShake(6, 0.25);
    triggerFlash('#e879f9', 0.34);
    spawnPopup(LOGICAL_W * 0.5, state.paddle.y - 68, '⚡ BREACH OVERDRIVE ×2!', '#fef08a', 17);

    // Spawn 2 bonus seeker sparks into the arena
    if (state.balls.length < MAX_BALLS && !state.ballDocked) {
      const spd = getTargetBallSpeed();
      [-0.38, 0.38].forEach((ang) => {
        if (state.balls.length < MAX_BALLS) {
          state.balls.push(
            createBall(
              state.paddle.x,
              state.paddle.y - state.paddle.h * 0.5 - BALL_R - 2,
              Math.sin(ang) * spd,
              -Math.cos(ang) * spd
            )
          );
        }
      });
      state.maxBalls = Math.max(state.maxBalls, state.balls.length);
    }
  }

  function registerHitCombo(odGain) {
    state.combo++;
    state.comboTimer = 1.65;
    state.maxCombo = Math.max(state.maxCombo, state.combo);

    if (state.overdriveTimer <= 0) {
      state.overdriveGauge = Math.min(100, state.overdriveGauge + odGain);
      if (state.overdriveGauge >= 100) {
        activateOverdrive();
      }
    }
  }

  function spawnCapsule(x, y, forcedId = null) {
    let id = forcedId;
    if (!id) {
      const roll = Math.random();
      if (state.balls.length <= 2 && roll < 0.32) id = 'multi';
      else if (roll < 0.25) id = 'fire';
      else if (roll < 0.5) id = 'laser';
      else if (roll < 0.72) id = 'wide';
      else if (roll < 0.88) id = 'multi';
      else id = 'shield';
    }
    const def = POWERUPS[id] || POWERUPS[POWERUP_KEYS[0]];
    state.capsules.push({
      x: clamp(x, ARENA_LEFT + 22, ARENA_RIGHT - 22),
      y,
      w: 36,
      h: 18,
      vy: 158,
      def,
      pulse: rand(0, Math.PI * 2),
    });
  }

  function applyPowerup(def) {
    sfx.playPowerup();
    addScore(150, state.paddle.x, state.paddle.y - 24, def.color, `${def.icon} ${def.label}!`);
    spawnParticles(state.paddle.x, state.paddle.y, def.color, 14, 220);

    if (def.id === 'fire') {
      state.fireTimer = Math.max(state.fireTimer, 9.0);
    } else if (def.id === 'wide') {
      state.wideTimer = Math.max(state.wideTimer, 12.0);
    } else if (def.id === 'laser') {
      state.laserTimer = Math.max(state.laserTimer, 9.5);
      state.laserCooldown = 0.05;
    } else if (def.id === 'shield') {
      state.shieldTimer = Math.max(state.shieldTimer, 10.0);
    } else if (def.id === 'multi') {
      splitActiveBalls(3, 10);
    }
  }

  function splitActiveBalls(factor = 2, maxSeeds = 8) {
    const newBalls = [];
    if (state.balls.length === 0 || state.ballDocked) return;

    // Duplicate up to maxSeeds balls
    const seeds = Math.min(state.balls.length, maxSeeds);
    for (let i = 0; i < seeds; i++) {
      if (state.balls.length + newBalls.length >= MAX_BALLS) break;
      const src = state.balls[i];
      const spd = Math.hypot(src.vx, src.vy) || getTargetBallSpeed();
      const baseAng = Math.atan2(src.vy, src.vx);
      const offsets = factor >= 3 ? [-0.42, 0.42] : [-0.28, 0.28];

      // If factor == 2, turn src slightly one way and add 1 clone the other
      if (factor === 2) {
        src.vx = Math.cos(baseAng - 0.22) * spd;
        src.vy = Math.sin(baseAng - 0.22) * spd;
        newBalls.push(
          createBall(src.x, src.y, Math.cos(baseAng + 0.22) * spd, Math.sin(baseAng + 0.22) * spd)
        );
      } else {
        for (let j = 0; j < offsets.length; j++) {
          if (state.balls.length + newBalls.length >= MAX_BALLS) break;
          const a = baseAng + offsets[j];
          newBalls.push(createBall(src.x, src.y, Math.cos(a) * spd, Math.sin(a) * spd));
        }
      }
    }

    // If few balls and room left, ensure at least +2 extra balls
    for (let k = 0; k < newBalls.length; k++) {
      state.balls.push(newBalls[k]);
    }
    state.maxBalls = Math.max(state.maxBalls, state.balls.length);
  }

  function spawnRadialBalls(x, y, count = 3) {
    const spd = getTargetBallSpeed();
    const base = -Math.PI * 0.5;
    for (let i = 0; i < count; i++) {
      if (state.balls.length >= MAX_BALLS) break;
      const spread = count === 1 ? 0 : (i / (count - 1) - 0.5) * 1.4;
      const a = base + spread + rand(-0.1, 0.1);
      state.balls.push(createBall(x, y, Math.cos(a) * spd, Math.sin(a) * spd));
    }
    state.maxBalls = Math.max(state.maxBalls, state.balls.length);
  }

  // Brick Damage & Destruction
  function damageBrick(brick, dmg, sourceBall = null, fromExplosion = false) {
    if (!brick || !brick.breakable || brick.hp <= 0) return false;

    const effectiveDmg = dmg * (state.overdriveTimer > 0 && !fromExplosion ? 2 : 1);
    brick.hp -= effectiveDmg;
    brick.hitFlash = 0.09;
    state.noBrickHitTime = 0;
    state.bricksSincePaddle++;

    if (brick.hp > 0) {
      registerHitCombo(2.2);
      addScore(35, brick.cx, brick.cy);
      sfx.playBrickHit(state.combo, false, state.overdriveTimer > 0);
      spawnParticles(brick.cx, brick.cy, brick.color.top, 4, 130);
      return false;
    }

    // Destroyed!
    brick.hp = 0;
    state.remainingBreakable = Math.max(0, state.remainingBreakable - 1);
    state.bricksBroken++;
    if (state.grid[brick.row]) state.grid[brick.row][brick.col] = null;

    registerHitCombo(brick.kind === 'core' ? 18 : 4.5);

    if (brick.kind === 'split2' || brick.kind === 'split3') {
      const mult = brick.kind === 'split3' ? 3 : 2;
      sfx.playSplit(mult);
      addScore(220, brick.cx, brick.cy, '#38bdf8', `×${mult} SPLIT!`);
      spawnShockwave(brick.cx, brick.cy, 46, '#38bdf8');
      spawnParticles(brick.cx, brick.cy, '#67e8f9', 14, 230);
      if (sourceBall) {
        const spd = Math.hypot(sourceBall.vx, sourceBall.vy) || getTargetBallSpeed();
        const ang = Math.atan2(sourceBall.vy, sourceBall.vx);
        const extras = mult === 3 ? [-0.64, 0.64] : [0.52];
        extras.forEach((off) => {
          if (state.balls.length < MAX_BALLS) {
            state.balls.push(
              createBall(brick.cx, brick.cy, Math.cos(ang + off) * spd, Math.sin(ang + off) * spd)
            );
          }
        });
        state.maxBalls = Math.max(state.maxBalls, state.balls.length);
      } else {
        spawnRadialBalls(brick.cx, brick.cy, mult - 1);
      }
    } else if (brick.kind === 'bomb') {
      addScore(300, brick.cx, brick.cy, '#fb923c', '💥 BOOM!');
      state.pendingBombs.push({ x: brick.cx, y: brick.cy, radius: 52, dmg: 2, isCore: false, delay: fromExplosion ? 0.095 : 0 });
    } else if (brick.kind === 'core') {
      addScore(800, brick.cx, brick.cy, '#fef08a', '💠 CORE BREACHED!');
      state.pendingBombs.push({ x: brick.cx, y: brick.cy, radius: 68, dmg: 2, isCore: true, delay: 0 });
      spawnRadialBalls(brick.cx, brick.cy, 3);
      state.hitstop = Math.max(state.hitstop, 0.045);
      triggerFlash('#fbbf24', 0.3);
    } else if (brick.kind === 'power') {
      sfx.playBrickHit(state.combo, true, state.overdriveTimer > 0);
      addScore(200, brick.cx, brick.cy, '#e879f9', '✦ POWER PRISM');
      spawnShockwave(brick.cx, brick.cy, 42, '#e879f9');
      spawnParticles(brick.cx, brick.cy, '#f5d0fe', 12, 200);
      spawnCapsule(brick.cx, brick.cy);
    } else {
      sfx.playBrickHit(state.combo, true, state.overdriveTimer > 0);
      const pts = brick.kind === 'armor' ? 240 : brick.kind === 'reinforced' ? 160 : 100;
      addScore(pts, brick.cx, brick.cy, brick.color.top);
      spawnParticles(brick.cx, brick.cy, brick.color.fill, 8, 175);
      if (Math.random() < 0.065) {
        spawnCapsule(brick.cx, brick.cy);
      }
    }

    if (state.remainingBreakable <= 0 && !state.stageClearing) {
      triggerStageClear();
    }
    return true;
  }

  function triggerExplosion(bomb) {
    if (bomb.isCore) {
      sfx.playCoreBreach();
      triggerShake(9, 0.28);
      spawnShockwave(bomb.x, bomb.y, bomb.radius, '#fbbf24');
      spawnParticles(bomb.x, bomb.y, '#fef08a', 28, 320);
      spawnParticles(bomb.x, bomb.y, '#e879f9', 18, 280);
    } else {
      sfx.playBomb();
      triggerShake(5.5, 0.18);
      spawnShockwave(bomb.x, bomb.y, bomb.radius, '#fb923c');
      spawnParticles(bomb.x, bomb.y, '#fb923c', 18, 260);
    }

    const rSq = bomb.radius * bomb.radius;
    for (let i = 0; i < state.bricks.length; i++) {
      const target = state.bricks[i];
      if (!target.breakable || target.hp <= 0) continue;
      const dx = target.cx - bomb.x;
      const dy = target.cy - bomb.y;
      if (dx * dx + dy * dy <= rSq) {
        damageBrick(target, bomb.dmg, null, true);
      }
    }
  }

  function triggerStageClear() {
    state.stageClearing = true;
    state.stageClearTimer = 1.65;
    state.pendingBombs = [];
    sfx.playStageClear();
    triggerFlash('#22d3ee', 0.32);

    const clearBonus = 500 * state.stage + state.lives * 250 + state.balls.length * 40;
    addScore(clearBonus, LOGICAL_W * 0.5, state.paddle.y - 80, '#fef08a', `CLEAR +${clearBonus.toLocaleString()}`);

    stageBannerSubEl.textContent = `VAULT ${state.stage} BREACHED!`;
    stageBannerTitleEl.textContent = `NEXT: STAGE ${state.stage + 1}`;
    stageBannerEl.classList.remove('hidden');
  }

  // Geometry Collision Helpers
  function closestPointOnSegment(px, py, ax, ay, bx, by) {
    const abx = bx - ax;
    const aby = by - ay;
    const lenSq = abx * abx + aby * aby;
    if (lenSq <= 1e-8) return { x: ax, y: ay };
    const t = clamp(((px - ax) * abx + (py - ay) * aby) / lenSq, 0, 1);
    return { x: ax + abx * t, y: ay + aby * t };
  }

  function pointInTriangle(px, py, a, b, c) {
    const d1 = (px - b.x) * (a.y - b.y) - (a.x - b.x) * (py - b.y);
    const d2 = (px - c.x) * (b.y - c.y) - (b.x - c.x) * (py - c.y);
    const d3 = (px - a.x) * (c.y - a.y) - (c.x - a.x) * (py - a.y);
    const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
    const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
    return !(hasNeg && hasPos);
  }

  function collideCircleTriangle(ball, tri) {
    const [a, b, c] = tri;
    const edges = [
      [a, b],
      [b, c],
      [c, a],
    ];
    let bestDistSq = Infinity;
    let bestPt = null;

    for (let i = 0; i < 3; i++) {
      const pt = closestPointOnSegment(ball.x, ball.y, edges[i][0].x, edges[i][0].y, edges[i][1].x, edges[i][1].y);
      const dx = ball.x - pt.x;
      const dy = ball.y - pt.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestPt = pt;
      }
    }

    const inside = pointInTriangle(ball.x, ball.y, a, b, c);
    if (!inside && bestDistSq >= ball.r * ball.r) return null;

    const dist = Math.sqrt(bestDistSq);
    let nx = 0;
    let ny = -1;
    if (dist > 1e-5) {
      nx = (ball.x - bestPt.x) / dist;
      ny = (ball.y - bestPt.y) / dist;
      if (inside) {
        nx = -nx;
        ny = -ny;
      }
    }
    const push = inside ? ball.r + dist : ball.r - dist;
    return { nx, ny, push };
  }

  function reflectVelocity(ball, nx, ny, speedScale = 1.0) {
    const dot = ball.vx * nx + ball.vy * ny;
    if (dot < 0) {
      ball.vx -= 2 * dot * nx;
      ball.vy -= 2 * dot * ny;
    }
    if (speedScale !== 1.0) {
      const maxSpd = state.baseBallSpeed * 1.48;
      const curSpd = Math.hypot(ball.vx, ball.vy) || 1;
      const newSpd = Math.min(maxSpd, curSpd * speedScale);
      ball.vx = (ball.vx / curSpd) * newSpd;
      ball.vy = (ball.vy / curSpd) * newSpd;
    }
  }

  // Invisible Stealth Breach Assist: gently guides near-miss shots into intended gaps
  function getAssistStrength() {
    const missFactor = clamp(state.breachMisses / 4, 0, 1);
    const stallFactor = clamp((state.noBrickHitTime - 3.5) / 8, 0, 1);
    return clamp(0.26 + Math.max(missFactor, stallFactor) * 0.66, 0.26, 0.92);
  }

  function hasActiveBricksNearBreach(target) {
    for (let i = 0; i < state.bricks.length; i++) {
      const br = state.bricks[i];
      if (!br.breakable || br.hp <= 0) continue;
      if (Math.abs(br.cx - target.x) <= 155 && br.cy <= target.y + 36) {
        return true;
      }
    }
    return false;
  }

  function nudgeAngleTowardBreach(originX, originY, rawAng, isLaunch = false) {
    if (state.balls.length > 3 || state.remainingBreakable <= 0 || state.breachTargets.length === 0) {
      return rawAng;
    }

    const strength = getAssistStrength();
    const maxCone = isLaunch ? 0.105 + strength * 0.115 : 0.165 + strength * 0.205;
    let bestAng = null;
    let bestDiff = maxCone;

    const leftWallX = ARENA_LEFT + BALL_R;
    const rightWallX = ARENA_RIGHT - BALL_R;

    for (let i = 0; i < state.breachTargets.length; i++) {
      const t = state.breachTargets[i];
      if (!hasActiveBricksNearBreach(t)) continue;

      const dy = Math.max(44, originY - t.y);
      const candidates = [Math.atan2(t.x - originX, dy)];
      if (!isLaunch) {
        candidates.push(
          Math.atan2(2 * leftWallX - t.x - originX, dy),
          Math.atan2(2 * rightWallX - t.x - originX, dy)
        );
      }

      for (let j = 0; j < candidates.length; j++) {
        const cand = candidates[j];
        if (Math.abs(cand) > 1.14) continue;
        const diff = Math.abs(cand - rawAng);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestAng = cand;
        }
      }
    }

    if (bestAng === null) return rawAng;
    const closeness = 1 - bestDiff / maxCone;
    // Strong lock when close or struggling so the ball actually threads narrow 28px gaps cleanly
    const minPull = isLaunch ? 0.72 + strength * 0.24 : 0.76 + strength * 0.22;
    const blend = clamp(minPull + closeness * 0.14, 0.72, 0.98);
    const jitter = (Math.random() - 0.5) * 0.014;
    return clamp(rawAng + (bestAng - rawAng) * blend + jitter, -1.14, 1.14);
  }

  function tryGapCornerSlip(ball, br, nx, ny, targetSpd) {
    // Only tiny hairline corner grazes (<= 3.2px from edge) slip past the chamfer;
    // a solid hit on the underside of a wall ALWAYS bounces naturally downward.
    if (br.kind !== 'wall' || state.balls.length > 4) return false;
    if (ball.vy >= -40 || ny < 0.6 || Math.abs(nx) > 0.35) return false;

    const rowArr = state.grid[br.row];
    const upRow = br.row > 0 ? state.grid[br.row - 1] : null;
    const margin = 3.2;

    const leftCell = br.col > 0 ? rowArr[br.col - 1] : null;
    const leftOpen = br.col > 0 && (!leftCell || (leftCell.breakable && leftCell.hp <= 0));
    const upLeftBlocked = upRow && br.col > 0 && upRow[br.col - 1] && !upRow[br.col - 1].breakable;

    if (leftOpen && !upLeftBlocked && ball.x - br.x <= margin) {
      const spd = Math.hypot(ball.vx, ball.vy) || targetSpd;
      ball.x = Math.max(ARENA_LEFT + ball.r + 0.5, br.x - ball.r - 0.5);
      ball.vx = -spd * 0.14;
      ball.vy = -spd * 0.99;
      ball.flatBounces = 0;
      return true;
    }

    const rightCell = br.col < GRID_COLS - 1 ? rowArr[br.col + 1] : null;
    const rightOpen = br.col < GRID_COLS - 1 && (!rightCell || (rightCell.breakable && rightCell.hp <= 0));
    const upRightBlocked = upRow && br.col < GRID_COLS - 1 && upRow[br.col + 1] && !upRow[br.col + 1].breakable;

    if (rightOpen && !upRightBlocked && br.x + br.w - ball.x <= margin) {
      const spd = Math.hypot(ball.vx, ball.vy) || targetSpd;
      ball.x = Math.min(ARENA_RIGHT - ball.r - 0.5, br.x + br.w + ball.r + 0.5);
      ball.vx = spd * 0.14;
      ball.vy = -spd * 0.99;
      ball.flatBounces = 0;
      return true;
    }

    return false;
  }

  function applyResonanceSteer(ball) {
    // Strictly ONLY called on upward paddle rebounds (never on ceiling/wall/downward bounces!)
    if (ball.vy >= 0 || state.remainingBreakable <= 0) return;
    if (state.noBrickHitTime < 10.5 && state.remainingBreakable > 3) return;

    let closest = null;
    let bestD = Infinity;
    for (let i = 0; i < state.bricks.length; i++) {
      const br = state.bricks[i];
      if (!br.breakable || br.hp <= 0) continue;
      const d = Math.hypot(br.cx - ball.x, br.cy - ball.y);
      if (d < bestD) {
        bestD = d;
        closest = br;
      }
    }
    if (!closest) return;

    const spd = Math.hypot(ball.vx, ball.vy) || getTargetBallSpeed();
    const tx = (closest.cx - ball.x) / Math.max(1, bestD);
    const ty = (closest.cy - ball.y) / Math.max(1, bestD);
    if (ty < -0.15) {
      const steer = state.noBrickHitTime > 13 ? 0.3 : 0.18;
      const nx = (ball.vx / spd) * (1 - steer) + tx * steer;
      const ny = (ball.vy / spd) * (1 - steer) + ty * steer;
      const nLen = Math.hypot(nx, ny) || 1;
      ball.vx = (nx / nLen) * spd;
      ball.vy = Math.min(-spd * 0.25, (ny / nLen) * spd);
    }
  }

  function stepBallPhysics(ball, dt) {
    // Gentle speed regulation toward target speed
    const curSpd = Math.hypot(ball.vx, ball.vy);
    const targetSpd = getTargetBallSpeed();
    if (curSpd > 1) {
      const nextSpd = curSpd + (targetSpd - curSpd) * Math.min(1, dt * 1.6);
      ball.vx = (ball.vx / curSpd) * nextSpd;
      ball.vy = (ball.vy / curSpd) * nextSpd;
    }

    const totalDist = curSpd * dt;
    const steps = Math.max(1, Math.min(16, Math.ceil(totalDist / MAX_SUBSTEP_DIST)));
    const subDt = dt / steps;

    for (let s = 0; s < steps; s++) {
      ball.x += ball.vx * subDt;
      ball.y += ball.vy * subDt;

      // Arena Walls
      if (ball.x - ball.r < ARENA_LEFT) {
        ball.x = ARENA_LEFT + ball.r;
        if (ball.vx < 0) ball.vx = -ball.vx;
        handleWallBounceAntiLoop(ball);
        sfx.playWallBounce();
      } else if (ball.x + ball.r > ARENA_RIGHT) {
        ball.x = ARENA_RIGHT - ball.r;
        if (ball.vx > 0) ball.vx = -ball.vx;
        handleWallBounceAntiLoop(ball);
        sfx.playWallBounce();
      }

      if (ball.y - ball.r < CEIL_Y) {
        ball.y = CEIL_Y + ball.r;
        if (ball.vy < 0) ball.vy = -ball.vy;
        ball.flatBounces = 0;
        sfx.playWallBounce();
      }

      // Active Safety Shield Barrier at Pit
      if (state.shieldTimer > 0) {
        const shieldY = state.paddle.y + 24;
        if (ball.vy > 0 && ball.y + ball.r >= shieldY && ball.y - ball.r <= shieldY + 8) {
          ball.y = shieldY - ball.r;
          ball.vy = -Math.abs(ball.vy);
          ball.flatBounces = 0;
          sfx.playShieldSave();
          spawnParticles(ball.x, shieldY, '#22d3ee', 6, 150);
        }
      }

      // Paddle Collision
      const p = state.paddle;
      const pTop = p.y - p.h * 0.5;
      const pBottom = p.y + p.h * 0.5;
      const pLeft = p.x - p.w * 0.5;
      const pRight = p.x + p.w * 0.5;

      if (
        ball.vy > 0 &&
        ball.y + ball.r >= pTop &&
        ball.y - ball.r <= pBottom &&
        ball.x + ball.r >= pLeft &&
        ball.x - ball.r <= pRight
      ) {
        ball.y = pTop - ball.r;
        if (state.balls.length <= 2) {
          if (state.bricksSincePaddle <= 1) {
            state.breachMisses = Math.min(6, state.breachMisses + 1);
          } else if (state.bricksSincePaddle >= 3) {
            state.breachMisses = Math.max(0, state.breachMisses - 2);
          }
        } else {
          state.breachMisses = 0;
        }
        state.bricksSincePaddle = 0;

        const offset = clamp((ball.x - p.x) / (p.w * 0.5), -1, 1);
        const english = clamp(p.vx * 0.00038, -0.18, 0.18);
        const rawAng = clamp(offset * 1.08 + english, -1.14, 1.14); // up to ~65 deg
        const bounceAng = nudgeAngleTowardBreach(ball.x, pTop, rawAng, false);
        const spd = Math.max(targetSpd, Math.hypot(ball.vx, ball.vy));

        ball.vx = Math.sin(bounceAng) * spd;
        ball.vy = -Math.cos(bounceAng) * spd;
        ball.flatBounces = 0;
        p.hitFlash = 0.12;
        applyResonanceSteer(ball);

        sfx.playPaddleHit(offset);
        spawnParticles(ball.x, pTop, '#67e8f9', 5, 120);
        continue;
      }

      // Grid / Brick Collisions
      const colMin = clamp(Math.floor((ball.x - ball.r - ARENA_LEFT) / CELL_W), 0, GRID_COLS - 1);
      const colMax = clamp(Math.floor((ball.x + ball.r - ARENA_LEFT) / CELL_W), 0, GRID_COLS - 1);
      const rowMin = clamp(Math.floor((ball.y - ball.r - GRID_TOP) / CELL_H), 0, state.grid.length - 1);
      const rowMax = clamp(Math.floor((ball.y + ball.r - GRID_TOP) / CELL_H), 0, state.grid.length - 1);

      if (rowMax >= 0 && rowMin < state.grid.length) {
        let bestRectHit = null;

        for (let r = rowMin; r <= rowMax; r++) {
          const rowArr = state.grid[r];
          if (!rowArr) continue;
          for (let c = colMin; c <= colMax; c++) {
            const br = rowArr[c];
            if (!br || (br.breakable && br.hp <= 0)) continue;

            if (br.shape === 'circle') {
              // Pinball Bumper
              const dx = ball.x - br.cx;
              const dy = ball.y - br.cy;
              const minD = ball.r + br.r;
              const dSq = dx * dx + dy * dy;
              if (dSq < minD * minD) {
                const dist = Math.sqrt(dSq) || 0.01;
                const nx = dx / dist;
                const ny = dy / dist;
                ball.x = br.cx + nx * (minD + 0.5);
                ball.y = br.cy + ny * (minD + 0.5);
                reflectVelocity(ball, nx, ny, 1.24);
                ball.flatBounces = 0;
                br.hitFlash = 0.16;
                registerHitCombo(2.5);
                addScore(80, br.cx, br.cy, '#e879f9');
                sfx.playBumper();
                spawnShockwave(br.cx, br.cy, 28, '#e879f9');
                spawnParticles(br.cx, br.cy, '#f5d0fe', 7, 190);
              }
            } else if (br.shape === 'tri') {
              // 45-deg Angled Deflector Wedge
              const hit = collideCircleTriangle(ball, br.tri);
              if (hit) {
                ball.x += hit.nx * (hit.push + 0.35);
                ball.y += hit.ny * (hit.push + 0.35);
                let rnx = hit.nx;
                let rny = hit.ny;
                if (br.isCeilingWedge && Math.abs(rnx) > 0.25 && rny > 0.25) {
                  rnx = Math.sign(rnx) * 0.725;
                  rny = 0.6887;
                }
                reflectVelocity(ball, rnx, rny, 1.0);
                br.hitFlash = 0.14;
                handleWallBounceAntiLoop(ball);
                sfx.playArmorClink();
                spawnParticles(ball.x, ball.y, '#67e8f9', 4, 130);
              }
            } else {
              // Rectangular brick or wall
              const cx = clamp(ball.x, br.x, br.x + br.w);
              const cy = clamp(ball.y, br.y, br.y + br.h);
              const dx = ball.x - cx;
              const dy = ball.y - cy;
              const dSq = dx * dx + dy * dy;

              if (dSq < ball.r * ball.r) {
                if (!bestRectHit || dSq < bestRectHit.dSq) {
                  bestRectHit = { br, cx, cy, dx, dy, dSq };
                }
              }
            }
          }
        }

        if (bestRectHit) {
          const { br, cx, cy, dx, dy, dSq } = bestRectHit;
          const isFire = state.fireTimer > 0;
          let pierced = false;

          if (br.breakable) {
            const destroyed = damageBrick(br, isFire ? 2 : 1, ball, false);
            if (isFire && destroyed) {
              pierced = true;
              spawnParticles(ball.x, ball.y, '#fb923c', 5, 160);
            }
            ball.flatBounces = 0;
          } else {
            br.hitFlash = 0.11;
            sfx.playArmorClink();
            spawnParticles(cx, cy, '#94a3b8', 3, 110);
          }

          if (!pierced) {
            let nx = 0;
            let ny = 0;
            if (dSq > 1e-6) {
              const dist = Math.sqrt(dSq);
              nx = dx / dist;
              ny = dy / dist;
              // Snap near-axis normals to clean cardinal axis unless corner hit
              if (Math.abs(nx) > Math.abs(ny) * 1.45) {
                nx = nx >= 0 ? 1 : -1;
                ny = 0;
              } else if (Math.abs(ny) > Math.abs(nx) * 1.45) {
                ny = ny >= 0 ? 1 : -1;
                nx = 0;
              }
            } else {
              // Center inside brick: push out along shallowest axis
              const penLeft = Math.abs(ball.x - br.x);
              const penRight = Math.abs(br.x + br.w - ball.x);
              const penTop = Math.abs(ball.y - br.y);
              const penBot = Math.abs(br.y + br.h - ball.y);
              const m = Math.min(penLeft, penRight, penTop, penBot);
              if (m === penLeft) nx = -1;
              else if (m === penRight) nx = 1;
              else if (m === penTop) ny = -1;
              else ny = 1;
            }

            // Internal seam protection against adjacent solid blocks
            if (nx !== 0 && ny === 0) {
              const adjCol = br.col + Math.sign(nx);
              const adj = state.grid[br.row] && state.grid[br.row][adjCol];
              if (adj && adj.shape === 'rect' && (!adj.breakable || adj.hp > 0)) {
                nx = 0;
                ny = ball.y < br.cy ? -1 : 1;
              }
            } else if (ny !== 0 && nx === 0) {
              const adjRow = br.row + Math.sign(ny);
              const adj = state.grid[adjRow] && state.grid[adjRow][br.col];
              if (adj && adj.shape === 'rect' && (!adj.breakable || adj.hp > 0)) {
                ny = 0;
                nx = ball.x < br.cx ? -1 : 1;
              }
            }

            if (!tryGapCornerSlip(ball, br, nx, ny, targetSpd)) {
              const pushDist = ball.r - Math.sqrt(dSq) + 0.35;
              ball.x += nx * pushDist;
              ball.y += ny * pushDist;
              reflectVelocity(ball, nx, ny, 1.0);

              if (!br.breakable) {
                handleWallBounceAntiLoop(ball);
              }
            }
          }
        }
      }
    }

    // Record smooth motion trail
    ball.trail.push({ x: ball.x, y: ball.y });
    if (ball.trail.length > 7) ball.trail.shift();
  }

  function handleWallBounceAntiLoop(ball) {
    const spd = Math.hypot(ball.vx, ball.vy) || getTargetBallSpeed();
    if (Math.abs(ball.vy) < spd * 0.17) {
      ball.flatBounces++;
      if (ball.flatBounces >= 4) {
        const signY = ball.vy >= 0 ? 1 : -1;
        ball.vy = signY * spd * 0.28;
        const cur = Math.hypot(ball.vx, ball.vy) || 1;
        ball.vx = (ball.vx / cur) * spd;
        ball.vy = (ball.vy / cur) * spd;
        ball.flatBounces = 0;
      }
    } else {
      ball.flatBounces = 0;
    }
  }

  // Main Update Loop
  function update(dt) {
    state.time += dt;

    if (state.hitstop > 0) {
      state.hitstop = Math.max(0, state.hitstop - dt);
      updateVisualEffects(dt * 0.35);
      return;
    }

    // Paddle Keyboard Movement
    const p = state.paddle;
    const prevX = p.x;
    const keyMove = (state.keys.right ? 1 : 0) - (state.keys.left ? 1 : 0);
    if (keyMove !== 0) {
      p.x += keyMove * 560 * dt;
    }

    // Smooth paddle width transition (WIDE buff)
    p.targetW = state.wideTimer > 0 ? 136 : 92;
    p.w += (p.targetW - p.w) * Math.min(1, dt * 12);

    const halfW = p.w * 0.5;
    p.x = clamp(p.x, ARENA_LEFT + halfW, ARENA_RIGHT - halfW);
    p.vx = (p.x - prevX) / Math.max(0.001, dt);
    p.hitFlash = Math.max(0, p.hitFlash - dt);
    updateTouchKnob();

    // Docked Ball & Aim Control
    if (state.ballDocked) {
      const aimDir = (state.keys.aimRight ? 1 : 0) - (state.keys.aimLeft ? 1 : 0);
      if (aimDir !== 0) {
        state.aimAngle = clamp(state.aimAngle + aimDir * 1.45 * dt, -1.08, 1.08);
      }
      if (state.balls[0]) {
        state.balls[0].x = p.x;
        state.balls[0].y = p.y - p.h * 0.5 - BALL_R - 1;
        state.balls[0].trail = [];
      }
    }

    // Timers
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) state.combo = 0;
    }

    if (state.overdriveTimer > 0) {
      state.overdriveTimer = Math.max(0, state.overdriveTimer - dt);
      if (state.overdriveTimer === 0) state.overdriveGauge = 0;
    }

    state.fireTimer = Math.max(0, state.fireTimer - dt);
    state.wideTimer = Math.max(0, state.wideTimer - dt);
    state.shieldTimer = Math.max(0, state.shieldTimer - dt);
    state.laserTimer = Math.max(0, state.laserTimer - dt);

    if (!state.ballDocked && !state.stageClearing) {
      state.noBrickHitTime += dt;
    }

    // Twin Laser Auto-fire
    if (state.laserTimer > 0 && !state.ballDocked && !state.stageClearing) {
      state.laserCooldown -= dt;
      if (state.laserCooldown <= 0) {
        state.laserCooldown = 0.27;
        const leftX = p.x - halfW + 9;
        const rightX = p.x + halfW - 9;
        state.lasers.push(
          { x: leftX, y: p.y - 10, vy: -760 },
          { x: rightX, y: p.y - 10, vy: -760 }
        );
        sfx.playLaser();
      }
    }

    // Stage Clear Delay Transition
    if (state.stageClearing) {
      state.stageClearTimer -= dt;
      if (state.stageClearTimer <= 0) {
        stageBannerEl.classList.add('hidden');
        loadStage(state.stage + 1);
      }
      updateVisualEffects(dt);
      updateHUD();
      return;
    }

    // Process Pending Chain Bombs
    for (let i = state.pendingBombs.length - 1; i >= 0; i--) {
      if (state.stageClearing) break;
      const b = state.pendingBombs[i];
      if (!b) continue;
      b.delay -= dt;
      if (b.delay <= 0) {
        state.pendingBombs.splice(i, 1);
        triggerExplosion(b);
      }
    }

    // Update Balls
    if (!state.ballDocked && !state.stageClearing) {
      const pitY = state.logicalH - 54;
      for (let i = state.balls.length - 1; i >= 0; i--) {
        if (state.stageClearing) break;
        const ball = state.balls[i];
        if (!ball) continue;
        stepBallPhysics(ball, dt);
        if (ball.y - ball.r > pitY) {
          state.balls.splice(i, 1);
        }
      }

      if (state.balls.length === 0 && !state.stageClearing) {
        state.lives--;
        state.combo = 0;
        state.comboTimer = 0;
        state.fireTimer = 0;
        state.laserTimer = 0;
        state.wideTimer = 0;
        state.shieldTimer = 0;
        state.noBrickHitTime = 0;
        triggerShake(7, 0.24);
        triggerFlash('#f43f5e', 0.25);

        if (state.lives <= 0) {
          endGame('모든 코어 라이프를 소모했습니다.');
          return;
        } else {
          sfx.playLifeLost();
          spawnPopup(LOGICAL_W * 0.5, state.paddle.y - 52, `LIFE -1 (${state.lives} 남음)`, '#fda4af', 15);
          dockBall();
        }
      }
    }

    // Update Lasers
    for (let i = state.lasers.length - 1; i >= 0; i--) {
      const l = state.lasers[i];
      l.y += l.vy * dt;
      if (l.y < CEIL_Y) {
        state.lasers.splice(i, 1);
        continue;
      }
      const c = clamp(Math.floor((l.x - ARENA_LEFT) / CELL_W), 0, GRID_COLS - 1);
      const r = Math.floor((l.y - GRID_TOP) / CELL_H);
      if (r >= 0 && r < state.grid.length) {
        const br = state.grid[r][c];
        if (br && br.shape === 'rect' && (!br.breakable || br.hp > 0)) {
          if (br.breakable) {
            damageBrick(br, 1, null, false);
          } else {
            br.hitFlash = 0.08;
            spawnParticles(l.x, l.y, '#94a3b8', 3, 90);
          }
          state.lasers.splice(i, 1);
        }
      }
    }

    // Update Falling Capsules
    for (let i = state.capsules.length - 1; i >= 0; i--) {
      const cap = state.capsules[i];
      cap.y += cap.vy * dt;
      cap.pulse += dt * 7;

      if (
        cap.y + cap.h * 0.5 >= p.y - p.h * 0.5 &&
        cap.y - cap.h * 0.5 <= p.y + p.h * 0.5 &&
        Math.abs(cap.x - p.x) <= halfW + cap.w * 0.45
      ) {
        applyPowerup(cap.def);
        state.capsules.splice(i, 1);
        continue;
      }

      if (cap.y - cap.h > state.logicalH) {
        state.capsules.splice(i, 1);
      }
    }

    // Brick Flash Decay
    for (let i = 0; i < state.bricks.length; i++) {
      const br = state.bricks[i];
      if (br.hitFlash > 0) br.hitFlash = Math.max(0, br.hitFlash - dt);
    }

    updateVisualEffects(dt);
    updateHUD();
  }

  function updateVisualEffects(dt) {
    if (state.shakeTime > 0) {
      state.shakeTime = Math.max(0, state.shakeTime - dt);
      if (state.shakeTime === 0) state.shakeMag = 0;
    }
    if (state.flashAlpha > 0) {
      state.flashAlpha = Math.max(0, state.flashAlpha - dt * 1.4);
    }

    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.96;
      pt.vy += 120 * dt;
      pt.life -= dt;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }

    for (let i = state.shockwaves.length - 1; i >= 0; i--) {
      const sw = state.shockwaves[i];
      sw.life -= dt;
      const prog = 1 - Math.max(0, sw.life) / sw.maxLife;
      sw.r = 8 + (sw.maxR - 8) * (1 - (1 - prog) * (1 - prog));
      if (sw.life <= 0) state.shockwaves.splice(i, 1);
    }

    for (let i = state.popups.length - 1; i >= 0; i--) {
      const pop = state.popups[i];
      pop.y += pop.vy * dt;
      pop.life -= dt;
      if (pop.life <= 0) state.popups.splice(i, 1);
    }
  }

  // Rendering
  function renderBackground() {
    const h = state.logicalH;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#050a18');
    grad.addColorStop(0.55, '#09142b');
    grad.addColorStop(1, '#060c1b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, LOGICAL_W, h);

    // Subtle cyber grid
    const gridAlpha = state.overdriveTimer > 0 ? 0.16 + Math.sin(state.time * 10) * 0.05 : 0.075;
    ctx.strokeStyle = state.overdriveTimer > 0
      ? `rgba(232, 121, 249, ${gridAlpha})`
      : `rgba(56, 189, 248, ${gridAlpha})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = ARENA_LEFT; x <= ARENA_RIGHT; x += CELL_W) {
      ctx.moveTo(x, CEIL_Y);
      ctx.lineTo(x, h - 42);
    }
    for (let y = GRID_TOP; y <= h - 48; y += CELL_H * 2) {
      ctx.moveTo(ARENA_LEFT, y);
      ctx.lineTo(ARENA_RIGHT, y);
    }
    ctx.stroke();

    // Arena Outer Rails
    ctx.fillStyle = '#0d1933';
    ctx.fillRect(0, CEIL_Y, ARENA_LEFT, h - CEIL_Y);
    ctx.fillRect(ARENA_RIGHT, CEIL_Y, LOGICAL_W - ARENA_RIGHT, h - CEIL_Y);
    ctx.fillRect(0, 0, LOGICAL_W, CEIL_Y);

    ctx.strokeStyle = state.overdriveTimer > 0 ? '#e879f9' : '#22d3ee';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ARENA_LEFT, h - 42);
    ctx.lineTo(ARENA_LEFT, CEIL_Y);
    ctx.lineTo(ARENA_RIGHT, CEIL_Y);
    ctx.lineTo(ARENA_RIGHT, h - 42);
    ctx.stroke();

    // Pit Laser / Safety Shield
    const pitLineY = state.paddle.y + 24;
    if (state.shieldTimer > 0) {
      const flicker = state.shieldTimer < 2.2 ? (Math.sin(state.time * 24) > 0 ? 1 : 0.35) : 1;
      ctx.globalAlpha = flicker;
      ctx.fillStyle = 'rgba(34, 211, 238, 0.22)';
      ctx.fillRect(ARENA_LEFT, pitLineY - 4, ARENA_W, 8);
      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ARENA_LEFT, pitLineY);
      ctx.lineTo(ARENA_RIGHT, pitLineY);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else {
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.28)';
      ctx.setLineDash([8, 8]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(ARENA_LEFT, state.logicalH - 54);
      ctx.lineTo(ARENA_RIGHT, state.logicalH - 54);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  function renderActiveBuffs() {
    const active = [];
    if (state.fireTimer > 0) active.push({ label: `🔥 ${state.fireTimer.toFixed(1)}s`, color: '#fb923c' });
    if (state.wideTimer > 0) active.push({ label: `⬌ ${state.wideTimer.toFixed(1)}s`, color: '#34d399' });
    if (state.laserTimer > 0) active.push({ label: `🔫 ${state.laserTimer.toFixed(1)}s`, color: '#e879f9' });
    if (state.shieldTimer > 0) active.push({ label: `🛡 ${state.shieldTimer.toFixed(1)}s`, color: '#22d3ee' });

    if (active.length === 0) return;
    let bx = ARENA_LEFT + 6;
    const by = CEIL_Y + 4;
    ctx.font = '800 10px "Segoe UI", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    for (let i = 0; i < active.length; i++) {
      const item = active[i];
      const w = ctx.measureText(item.label).width + 12;
      ctx.fillStyle = 'rgba(7, 13, 28, 0.82)';
      roundRectPath(ctx, bx, by, w, 16, 8);
      ctx.fill();
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = item.color;
      ctx.fillText(item.label, bx + 6, by + 8.5);
      bx += w + 5;
    }
  }

  function renderBricks() {
    const showResonance = state.remainingBreakable > 0 && (state.remainingBreakable <= 3 || state.noBrickHitTime > 10.5);

    for (let i = 0; i < state.bricks.length; i++) {
      const br = state.bricks[i];
      if (br.breakable && br.hp <= 0) continue;

      if (br.shape === 'circle') {
        // Pinball Bumper
        const pulse = br.hitFlash > 0 ? 1.22 : 1 + Math.sin(state.time * 5 + br.pulsePhase) * 0.05;
        const r = br.r * pulse;
        ctx.fillStyle = 'rgba(232, 121, 249, 0.24)';
        ctx.beginPath();
        ctx.arc(br.cx, br.cy, r + 4, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = br.hitFlash > 0 ? '#ffffff' : '#c026d3';
        ctx.beginPath();
        ctx.arc(br.cx, br.cy, r, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#f5d0fe';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(br.cx, br.cy, r * 0.42, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }

      if (br.shape === 'tri') {
        // 45-degree Neon Deflector Wedge
        const [a, b, c] = br.tri;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineTo(c.x, c.y);
        ctx.closePath();
        ctx.fillStyle = br.hitFlash > 0 ? '#e0f2fe' : '#1e293b';
        ctx.fill();
        ctx.strokeStyle = br.hitFlash > 0 ? '#ffffff' : '#38bdf8';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        continue;
      }

      const px = br.x + 1;
      const py = br.y + 1;
      const pw = br.w - 2;
      const ph = br.h - 2;

      if (br.kind === 'wall') {
        ctx.fillStyle = br.hitFlash > 0 ? '#94a3b8' : '#1e293b';
        roundRectPath(ctx, px, py, pw, ph, 3);
        ctx.fill();
        ctx.strokeStyle = br.hitFlash > 0 ? '#e2e8f0' : '#475569';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // Machined inner groove
        ctx.fillStyle = 'rgba(148, 163, 184, 0.2)';
        ctx.fillRect(px + 4, py + 4, pw - 8, 3);
        continue;
      }

      // Breakable Blocks
      let fill = br.color.fill;
      let top = br.color.top;
      let dark = br.color.dark;
      let label = '';

      if (br.kind === 'split2') {
        fill = '#0284c7';
        top = '#7dd3fc';
        dark = '#075985';
        label = '×2';
      } else if (br.kind === 'split3') {
        fill = '#0891b2';
        top = '#67e8f9';
        dark = '#155e75';
        label = '×3';
      } else if (br.kind === 'bomb') {
        fill = '#ea580c';
        top = '#fed7aa';
        dark = '#9a3412';
        label = '💣';
      } else if (br.kind === 'core') {
        const glowPulse = 0.55 + 0.45 * Math.sin(state.time * 7 + br.pulsePhase);
        ctx.fillStyle = `rgba(251, 191, 36, ${0.22 * glowPulse})`;
        roundRectPath(ctx, px - 3, py - 3, pw + 6, ph + 6, 6);
        ctx.fill();
        fill = '#d97706';
        top = '#fef08a';
        dark = '#92400e';
        label = String(br.hp);
      } else if (br.kind === 'power') {
        fill = '#c026d3';
        top = '#f5d0fe';
        dark = '#701a75';
        label = '✦';
      } else if (br.kind === 'armor') {
        fill = '#e11d48';
        top = '#fda4af';
        dark = '#881337';
        label = String(br.hp);
      } else if (br.kind === 'reinforced') {
        fill = '#4f46e5';
        top = '#a5b4fc';
        dark = '#312e81';
        label = br.hp > 1 ? String(br.hp) : '';
      }

      if (br.hitFlash > 0) {
        fill = '#ffffff';
        top = '#ffffff';
      }

      ctx.fillStyle = dark;
      roundRectPath(ctx, px, py, pw, ph, 4);
      ctx.fill();

      ctx.fillStyle = fill;
      roundRectPath(ctx, px, py, pw, ph - 3, 4);
      ctx.fill();

      ctx.fillStyle = top;
      ctx.fillRect(px + 3, py + 2, pw - 6, 2.5);

      // Crack marks if damaged
      if (br.hp < br.maxHp && br.hitFlash <= 0) {
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.75)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(px + 5, py + 4);
        ctx.lineTo(br.cx, br.cy);
        ctx.lineTo(px + pw - 5, py + ph - 5);
        ctx.stroke();
      }

      if (label) {
        ctx.font = br.kind === 'bomb' ? '12px sans-serif' : '900 11px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = br.hitFlash > 0 ? '#0f172a' : '#ffffff';
        ctx.fillText(label, br.cx, br.cy + 0.5);
      }

      if (showResonance) {
        const ringAlpha = 0.5 + 0.45 * Math.sin(state.time * 10);
        ctx.strokeStyle = `rgba(103, 232, 249, ${ringAlpha})`;
        ctx.lineWidth = 1.8;
        ctx.strokeRect(px - 2, py - 2, pw + 4, ph + 4);
      }
    }
  }

  function renderAimPreview() {
    if (!state.ballDocked || state.mode !== 'playing' || state.stageClearing) return;
    const b = state.balls[0];
    if (!b) return;

    const dx = Math.sin(state.aimAngle);
    const dy = -Math.cos(state.aimAngle);

    // Lightweight analytical ray-step preview
    let rx = b.x;
    let ry = b.y;
    let rdx = dx;
    let rdy = dy;
    const pts = [{ x: rx, y: ry }];
    let bounced = false;

    for (let step = 0; step < 120; step++) {
      rx += rdx * 5;
      ry += rdy * 5;

      if (rx - b.r < ARENA_LEFT || rx + b.r > ARENA_RIGHT) {
        pts.push({ x: clamp(rx, ARENA_LEFT + b.r, ARENA_RIGHT - b.r), y: ry });
        if (bounced) break;
        rdx = -rdx;
        bounced = true;
        continue;
      }
      if (ry - b.r < CEIL_Y) {
        pts.push({ x: rx, y: CEIL_Y + b.r });
        break;
      }

      const c = clamp(Math.floor((rx - ARENA_LEFT) / CELL_W), 0, GRID_COLS - 1);
      const r = Math.floor((ry - GRID_TOP) / CELL_H);
      if (r >= 0 && r < state.grid.length) {
        const br = state.grid[r][c];
        if (br && (!br.breakable || br.hp > 0)) {
          pts.push({ x: rx, y: ry });
          break;
        }
      }
      if (step === 119) pts.push({ x: rx, y: ry });
    }

    ctx.save();
    ctx.strokeStyle = 'rgba(103, 232, 249, 0.72)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.lineDashOffset = -state.time * 42;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    const end = pts[pts.length - 1];
    ctx.fillStyle = '#67e8f9';
    ctx.beginPath();
    ctx.arc(end.x, end.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function renderPaddle() {
    const p = state.paddle;
    const x = p.x - p.w * 0.5;
    const y = p.y - p.h * 0.5;

    // Thruster glow under paddle
    ctx.fillStyle = state.overdriveTimer > 0 ? 'rgba(232, 121, 249, 0.25)' : 'rgba(34, 211, 238, 0.2)';
    roundRectPath(ctx, x - 4, y - 3, p.w + 8, p.h + 6, 10);
    ctx.fill();

    // Body
    ctx.fillStyle = p.hitFlash > 0 ? '#ffffff' : '#0f172a';
    roundRectPath(ctx, x, y, p.w, p.h, 8);
    ctx.fill();

    const barGrad = ctx.createLinearGradient(x, y, x + p.w, y);
    if (state.fireTimer > 0) {
      barGrad.addColorStop(0, '#f97316');
      barGrad.addColorStop(0.5, '#fef08a');
      barGrad.addColorStop(1, '#f97316');
    } else if (state.overdriveTimer > 0) {
      barGrad.addColorStop(0, '#ec4899');
      barGrad.addColorStop(0.5, '#fef08a');
      barGrad.addColorStop(1, '#22d3ee');
    } else {
      barGrad.addColorStop(0, '#0284c7');
      barGrad.addColorStop(0.5, '#22d3ee');
      barGrad.addColorStop(1, '#0284c7');
    }

    ctx.fillStyle = barGrad;
    roundRectPath(ctx, x + 2, y + 2, p.w - 4, p.h - 4, 6);
    ctx.fill();

    // End caps
    ctx.fillStyle = '#e0f2fe';
    roundRectPath(ctx, x + 3, y + 3, 10, p.h - 6, 4);
    ctx.fill();
    roundRectPath(ctx, x + p.w - 13, y + 3, 10, p.h - 6, 4);
    ctx.fill();

    // Laser turrets when LASER active
    if (state.laserTimer > 0) {
      ctx.fillStyle = '#e879f9';
      ctx.fillRect(x + 6, y - 7, 5, 8);
      ctx.fillRect(x + p.w - 11, y - 7, 5, 8);
    }
  }

  function renderBalls() {
    const isFire = state.fireTimer > 0;
    const isOD = state.overdriveTimer > 0;

    for (let i = 0; i < state.balls.length; i++) {
      const b = state.balls[i];

      // Motion Trail
      for (let t = 0; t < b.trail.length; t++) {
        const pt = b.trail[t];
        const frac = (t + 1) / (b.trail.length + 1);
        ctx.globalAlpha = frac * 0.38;
        ctx.fillStyle = isFire ? '#fb923c' : isOD ? '#e879f9' : '#22d3ee';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, b.r * frac * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Outer Halo (fast layered circle, zero shadowBlur)
      ctx.fillStyle = isFire
        ? 'rgba(251, 146, 60, 0.35)'
        : isOD
          ? 'rgba(232, 121, 249, 0.35)'
          : 'rgba(34, 211, 238, 0.28)';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * 1.75, 0, Math.PI * 2);
      ctx.fill();

      // Core Ball
      ctx.fillStyle = isFire ? '#fef08a' : '#ffffff';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isFire ? '#f97316' : isOD ? '#e879f9' : '#67e8f9';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }

  function renderLasersAndCapsules() {
    // Lasers
    for (let i = 0; i < state.lasers.length; i++) {
      const l = state.lasers[i];
      ctx.fillStyle = 'rgba(232, 121, 249, 0.45)';
      ctx.fillRect(l.x - 3, l.y - 12, 6, 16);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(l.x - 1.5, l.y - 10, 3, 12);
    }

    // Powerup Capsules
    ctx.font = '800 11px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < state.capsules.length; i++) {
      const cap = state.capsules[i];
      const cx = cap.x;
      const cy = cap.y;
      const x = cx - cap.w * 0.5;
      const y = cy - cap.h * 0.5;

      ctx.fillStyle = cap.def.glow;
      roundRectPath(ctx, x - 3, y - 3, cap.w + 6, cap.h + 6, 12);
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      roundRectPath(ctx, x, y, cap.w, cap.h, 9);
      ctx.fill();

      ctx.strokeStyle = cap.def.color;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.fillText(cap.def.icon, cx, cy + 0.5);
    }
  }

  function renderEffects() {
    for (let i = 0; i < state.shockwaves.length; i++) {
      const sw = state.shockwaves[i];
      ctx.globalAlpha = clamp(sw.life / sw.maxLife, 0, 1);
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (let i = 0; i < state.particles.length; i++) {
      const pt = state.particles[i];
      ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - pt.size * 0.5, pt.y - pt.size * 0.5, pt.size, pt.size);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < state.popups.length; i++) {
      const pop = state.popups[i];
      ctx.globalAlpha = clamp(pop.life / pop.maxLife, 0, 1);
      ctx.font = `900 ${pop.size}px "Pretendard", "Segoe UI", sans-serif`;
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(5, 9, 20, 0.88)';
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.globalAlpha = 1;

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

    renderBackground();
    renderBricks();
    renderAimPreview();
    renderLasersAndCapsules();
    renderPaddle();
    renderBalls();
    renderActiveBuffs();
    renderEffects();

    ctx.restore();
  }

  // Input Handling — Keyboard
  window.addEventListener('keydown', (e) => {
    if (state.mode === 'playing' && (e.key === 'Alt' || e.code === 'AltLeft' || e.code === 'AltRight')) {
      e.preventDefault();
      return;
    }

    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      state.keys.left = true;
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      state.keys.right = true;
    } else if (e.code === 'KeyQ') {
      state.keys.aimLeft = true;
    } else if (e.code === 'KeyE') {
      state.keys.aimRight = true;
    } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
      if (state.mode === 'playing' && state.ballDocked) {
        e.preventDefault();
        launchDockedBall();
      }
    } else if (e.code === 'Enter') {
      if (state.mode === 'menu' || state.mode === 'gameover') {
        e.preventDefault();
        startGame();
      } else if (state.mode === 'paused') {
        e.preventDefault();
        resumeGame();
      } else if (state.mode === 'playing' && state.ballDocked) {
        e.preventDefault();
        launchDockedBall();
      }
    } else if (e.code === 'Space') {
      if (state.mode === 'playing') {
        e.preventDefault();
        if (state.ballDocked) launchDockedBall();
        else pauseGame();
      } else if (state.mode === 'paused') {
        e.preventDefault();
        resumeGame();
      }
    } else if (e.code === 'KeyP' || e.code === 'Escape') {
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
    if (state.mode === 'playing' && (e.key === 'Alt' || e.code === 'AltLeft' || e.code === 'AltRight')) {
      e.preventDefault();
    }
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      state.keys.left = false;
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      state.keys.right = false;
    } else if (e.code === 'KeyQ') {
      state.keys.aimLeft = false;
    } else if (e.code === 'KeyE') {
      state.keys.aimRight = false;
    }
  });

  function clearInputStates() {
    state.keys.left = false;
    state.keys.right = false;
    state.keys.aimLeft = false;
    state.keys.aimRight = false;
    state.pointer.active = false;
    state.pointer.id = null;
    state.pointer.aimMode = false;
  }

  function handleFocusLoss() {
    clearInputStates();
    if (state.mode === 'playing') {
      pauseGame();
    }
  }

  window.addEventListener('blur', handleFocusLoss);
  window.addEventListener('pagehide', handleFocusLoss);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) handleFocusLoss();
  });

  // Pointer / Mouse / Touch Controls
  function clientToLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left) * state.scaleX,
      y: (clientY - rect.top) * state.scaleY,
    };
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (state.mode !== 'playing') return;
    sfx.init();
    const pos = clientToLogical(e.clientX, e.clientY);

    state.pointer.active = true;
    state.pointer.id = e.pointerId;
    state.pointer.type = e.pointerType || 'mouse';
    state.pointer.startX = e.clientX;
    state.pointer.startY = e.clientY;
    state.pointer.lastClientX = e.clientX;
    state.pointer.downTime = performance.now();
    state.pointer.movedDist = 0;

    // Touching high up while docked lets mobile/touch users aim directly toward target gap
    state.pointer.aimMode = Boolean(state.ballDocked && pos.y < state.paddle.y - 125 && e.pointerType !== 'mouse');

    if (e.pointerType === 'mouse' && !state.pointer.aimMode) {
      const halfW = state.paddle.w * 0.5;
      state.paddle.x = clamp(pos.x, ARENA_LEFT + halfW, ARENA_RIGHT - halfW);
      updateTouchKnob();
    } else if (state.pointer.aimMode) {
      const b = state.balls[0];
      if (b) {
        state.aimAngle = clamp(Math.atan2(pos.x - b.x, Math.max(24, b.y - pos.y)), -1.08, 1.08);
      }
    }

    if (canvas.setPointerCapture) {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore unsupported capture
      }
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (state.mode !== 'playing') return;

    // Hover mouse tracking for responsive PC Arkanoid control
    if (e.pointerType === 'mouse' && !state.pointer.active) {
      const pos = clientToLogical(e.clientX, e.clientY);
      const halfW = state.paddle.w * 0.5;
      state.paddle.x = clamp(pos.x, ARENA_LEFT + halfW, ARENA_RIGHT - halfW);
      updateTouchKnob();
      return;
    }

    if (!state.pointer.active || e.pointerId !== state.pointer.id) return;

    const dxScreen = e.clientX - state.pointer.lastClientX;
    state.pointer.lastClientX = e.clientX;
    state.pointer.movedDist += Math.hypot(e.clientX - state.pointer.startX, e.clientY - state.pointer.startY) * 0.25;

    if (state.pointer.aimMode && state.ballDocked) {
      const pos = clientToLogical(e.clientX, e.clientY);
      const b = state.balls[0];
      if (b) {
        state.aimAngle = clamp(Math.atan2(pos.x - b.x, Math.max(24, b.y - pos.y)), -1.08, 1.08);
      }
      return;
    }

    if (e.pointerType === 'mouse') {
      const pos = clientToLogical(e.clientX, e.clientY);
      const halfW = state.paddle.w * 0.5;
      state.paddle.x = clamp(pos.x, ARENA_LEFT + halfW, ARENA_RIGHT - halfW);
    } else {
      // Relative horizontal slide for touch (thumb never blocks paddle)
      const dxLogical = dxScreen * state.scaleX * 1.24;
      const halfW = state.paddle.w * 0.5;
      state.paddle.x = clamp(state.paddle.x + dxLogical, ARENA_LEFT + halfW, ARENA_RIGHT - halfW);
    }
    updateTouchKnob();
  });

  function endPointer(e) {
    if (!state.pointer.active || state.pointer.id !== e.pointerId) return;

    const totalMove = Math.hypot(e.clientX - state.pointer.startX, e.clientY - state.pointer.startY);
    const elapsed = performance.now() - state.pointer.downTime;

    // Launch on quick tap, mouse click, or releasing aim drag in upper arena
    if (state.mode === 'playing' && state.ballDocked) {
      if (state.pointer.aimMode || e.pointerType === 'mouse' || (totalMove < 12 && elapsed < 320)) {
        launchDockedBall();
      }
    }

    state.pointer.active = false;
    state.pointer.id = null;
    state.pointer.aimMode = false;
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

  // Initialize preview stage in background for menu visual
  loadStage(1);

  // Main Animation Loop
  let lastFrameTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, Math.max(0, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    if (state.mode === 'playing') {
      update(dt);
    } else if (state.mode === 'menu') {
      state.time += dt;
    }

    render();
    requestAnimationFrame(loop);
  }

  // Lightweight debug hook for verification
  window.__BREACH_BREAKER__ = {
    state,
    startGame,
    launchDockedBall,
    loadStage,
    update,
    render,
    STAGES,
  };

  requestAnimationFrame(loop);
})();
