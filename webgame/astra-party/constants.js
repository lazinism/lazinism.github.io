(() => {
  'use strict';

  const APP_VERSION = 'v1.0.0';
  const BEST_SCORE_KEY = 'astra_party_best_score_v1';
  const STATS_KEY = 'astra_party_stats_v1';
  const MUTE_KEY = 'astra_party_muted_v1';

  const MAX_PLAYERS = 4;
  const MAX_STARS = 3;
  const STAR_COSTS = [10, 20, 30]; // Rank 0->1: 10, 1->2: 20, 2->3: 30
  const MAX_HAND = 6;
  const STARTING_COINS = 5;
  const STARTING_CARDS = 4;
  const BASE_COMBAT_COST = 3;

  const PLAYER_COLORS = [
    { main: '#38bdf8', dark: '#0369a1', glow: 'rgba(56, 189, 248, 0.45)', label: 'P1' },
    { main: '#fb7185', dark: '#be123c', glow: 'rgba(251, 113, 133, 0.45)', label: 'P2' },
    { main: '#34d399', dark: '#047857', glow: 'rgba(52, 211, 153, 0.45)', label: 'P3' },
    { main: '#fbbf24', dark: '#b45309', glow: 'rgba(251, 191, 36, 0.45)', label: 'P4' },
  ];

  const TILE_META = {
    home: { label: '스타트 홈', short: 'HOME', icon: '🏠', fill: '#15223e', stroke: '#60a5fa' },
    checkpoint: { label: '중앙 체크포인트', short: 'CENTER', icon: '⭐', fill: '#232018', stroke: '#facc15' },
    coin: { label: '코인 보너스', short: '+COIN', icon: '🪙', fill: '#131d33', stroke: '#fbbf24' },
    drop: { label: '코인 손실', short: '-COIN', icon: '💸', fill: '#1e1626', stroke: '#fb7185' },
    draw: { label: '카드 보급', short: 'DRAW', icon: '🃏', fill: '#11222c', stroke: '#34d399' },
    shop: { label: '노바 상점', short: 'SHOP', icon: '🛒', fill: '#1b1833', stroke: '#c084fc' },
    event: { label: '이벤트', short: 'EVENT', icon: '🎲', fill: '#112136', stroke: '#22d3ee' },
    portal: { label: '워프 포탈', short: 'WARP', icon: '🌀', fill: '#171b38', stroke: '#818cf8' },
    monster: { label: '몬스터 조우', short: 'FIGHT', icon: '👾', fill: '#221521', stroke: '#f87171' },
  };

  const PHASES = {
    TURN_ACTION: 'TURN_ACTION',       // Pre-roll: skill / effect card / roll dice
    MOVING: 'MOVING',                 // Token stepping along path
    CHOOSE_BRANCH: 'CHOOSE_BRANCH',   // Waiting for branch direction selection
    PROMPT_HOME: 'PROMPT_HOME',       // Passing own home: promote / rest / pass
    PROMPT_DUEL: 'PROMPT_DUEL',       // Encountered rival on tile: fight or pass
    PROMPT_COUNTER: 'PROMPT_COUNTER', // Target has Counter card against offensive Effect
    COMBAT_ATTACK: 'COMBAT_ATTACK',   // Attacker selects attack cards & rolls
    COMBAT_DEFEND: 'COMBAT_DEFEND',   // Defender chooses Defend (+cards) or Evade
    COMBAT_RESULT: 'COMBAT_RESULT',   // Showing combat dice & damage outcome
    SHOP: 'SHOP',                     // Buying cards in shop
    DISCARD: 'DISCARD',               // Hand > MAX_HAND discard choice
    SELECT_TARGET: 'SELECT_TARGET',   // Selecting player or tile for card/skill
    SELECT_SMART_DICE: 'SELECT_SMART_DICE', // Picking 1..6 for Smart Dice
    GAME_OVER: 'GAME_OVER',
  };

  window.AstraConstants = {
    APP_VERSION,
    BEST_SCORE_KEY,
    STATS_KEY,
    MUTE_KEY,
    MAX_PLAYERS,
    MAX_STARS,
    STAR_COSTS,
    MAX_HAND,
    STARTING_COINS,
    STARTING_CARDS,
    BASE_COMBAT_COST,
    PLAYER_COLORS,
    TILE_META,
    PHASES,
  };
})();
