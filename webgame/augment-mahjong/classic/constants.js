(() => {
  'use strict';

  const APP_VERSION = '1.0.1';
  const BEST_SCORE_KEY = 'classic_riichi_best_score_v1';
  const STATS_KEY = 'classic_riichi_stats_v1';

  const START_POINTS = 25000;
  const TOTAL_TILES = 136;
  const DEAD_WALL_SIZE = 14;

  const WINDS = ['동', '남', '서', '북'];
  const WIND_CHARS = ['東', '南', '西', '北'];
  const WIND_TILE_KINDS = [27, 28, 29, 30];

  const MATCH_LENGTHS = {
    dongfeng: { id: 'dongfeng', label: '동풍전 (4국)', maxRounds: 4 },
    hanchan: { id: 'hanchan', label: '반장전 (8국)', maxRounds: 8 },
  };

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
    MATCH_LENGTHS,
  };
})();
