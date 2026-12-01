(() => {
  'use strict';

  const APP_VERSION = '1.0.1';
  const BEST_SCORE_KEY = 'augment_mahjong_best_score_v1';
  const STATS_KEY = 'augment_mahjong_stats_v1';

  const START_POINTS = 25000;
  const TOTAL_TILES = 136;
  const DEAD_WALL_SIZE = 14;

  const WINDS = ['동', '남', '서', '북'];
  const WIND_CHARS = ['東', '南', '西', '北'];
  const WIND_TILE_KINDS = [27, 28, 29, 30]; // E, S, W, N

  const SUITS = {
    MAN: 'm',
    PIN: 'p',
    SOU: 's',
    HONOR: 'z',
    JOKER: 'j',
  };

  const MATCH_LENGTHS = {
    dongfeng: { id: 'dongfeng', label: '동풍전 (4국)', maxRounds: 4 },
    hanchan: { id: 'hanchan', label: '반장전 (8국)', maxRounds: 8 },
  };

  const TABLE_RULES = {
    standard: {
      id: 'standard',
      label: '기본 규칙',
      desc: '표준 1장 앞도라 · 1명 화료 시 국 종료',
      initDoraCount: 1,
      surajijeon: false,
    },
    dora2: {
      id: 'dora2',
      label: '도라 2장 축제',
      desc: '매 국 시작 시 앞도라 2장 공개 · 고화력 대전',
      initDoraCount: 2,
      surajijeon: false,
    },
    surajijeon: {
      id: 'surajijeon',
      label: '수라지전 (3인 화료)',
      desc: '3명이 화료하거나 패산이 빌 때까지 국이 계속 진행됩니다',
      initDoraCount: 1,
      surajijeon: true,
    },
  };

  // Rounds where augment drafts trigger (1-based round index: 동1국=1, 동2국=2, 동3국=3)
  // Note: Only triggers on first entry to East 1, East 2, East 3 (not on Renchan repeats).
  const AUGMENT_DRAFT_ROUNDS = [1, 2, 3];

  const REACTION_TIMEOUT_MS = 12000;
  const EXCHANGE_TIMEOUT_MS = 22000;
  const DRAFT_TIMEOUT_MS = 25000;

  window.MjConstants = {
    APP_VERSION,
    BEST_SCORE_KEY,
    STATS_KEY,
    START_POINTS,
    TOTAL_TILES,
    DEAD_WALL_SIZE,
    WINDS,
    WIND_CHARS,
    WIND_TILE_KINDS,
    SUITS,
    MATCH_LENGTHS,
    TABLE_RULES,
    AUGMENT_DRAFT_ROUNDS,
    REACTION_TIMEOUT_MS,
    EXCHANGE_TIMEOUT_MS,
    DRAFT_TIMEOUT_MS,
  };
})();
