(() => {
  'use strict';

  const APP_VERSION = '1.0.1';
  const STORAGE_BEST_KEY = 'augment_yut_best_score_v1';
  const STORAGE_STATS_KEY = 'augment_yut_stats_v1';
  const STORAGE_NICK_KEY = 'augment_yut_nickname_v1';

  const PLAYER_COLORS = [
    {
      id: 'blue',
      name: '파랑',
      primary: '#3b82f6',
      bg: 'rgba(59, 130, 246, 0.16)',
      border: 'rgba(59, 130, 246, 0.65)',
      dark: '#1d4ed8',
    },
    {
      id: 'red',
      name: '빨강',
      primary: '#ef4444',
      bg: 'rgba(239, 68, 68, 0.16)',
      border: 'rgba(239, 68, 68, 0.65)',
      dark: '#b91c1c',
    },
    {
      id: 'yellow',
      name: '노랑',
      primary: '#eab308',
      bg: 'rgba(234, 179, 8, 0.16)',
      border: 'rgba(234, 179, 8, 0.65)',
      dark: '#a16207',
    },
    {
      id: 'green',
      name: '초록',
      primary: '#22c55e',
      bg: 'rgba(34, 197, 94, 0.16)',
      border: 'rgba(34, 197, 94, 0.65)',
      dark: '#15803d',
    },
  ];

  // Traditional 4-stick binomial probabilities (slightly tuned for fun pace)
  // backdo is 1 belly-up with X mark (1/4 of Do = ~6-7%)
  const THROW_TYPES = {
    NAK: { id: 'NAK', label: '낙', steps: 0, extraRoll: false, color: '#94a3b8', emoji: '💨', desc: '판 밖! 이번 투척 무효' },
    BACKDO: { id: 'BACKDO', label: '빽도', steps: -1, extraRoll: false, color: '#f97316', emoji: '🔙', desc: '뒤로 1칸 후퇴' },
    DO: { id: 'DO', label: '도', steps: 1, extraRoll: false, color: '#38bdf8', emoji: '🐷', desc: '앞으로 1칸' },
    GAE: { id: 'GAE', label: '개', steps: 2, extraRoll: false, color: '#34d399', emoji: '🐶', desc: '앞으로 2칸' },
    GEOL: { id: 'GEOL', label: '걸', steps: 3, extraRoll: false, color: '#fbbf24', emoji: '🐑', desc: '앞으로 3칸' },
    YUT: { id: 'YUT', label: '윷', steps: 4, extraRoll: true, color: '#f43f5e', emoji: '🐂', desc: '앞으로 4칸 + 한 번 더!' },
    MO: { id: 'MO', label: '모', steps: 5, extraRoll: true, color: '#e879f9', emoji: '🐎', desc: '앞으로 5칸 + 한 번 더!' },
  };

  // Base weights out of 1000
  const BASE_THROW_WEIGHTS = {
    NAK: 50,
    BACKDO: 65,
    DO: 195,
    GAE: 310,
    GEOL: 245,
    YUT: 85,
    MO: 50,
  };

  const AUGMENT_TIERS = {
    silver: {
      id: 'silver',
      label: '실버',
      color: '#cbd5e1',
      border: 'rgba(203, 213, 225, 0.45)',
      bg: 'linear-gradient(155deg, rgba(51, 65, 85, 0.92), rgba(15, 23, 42, 0.96))',
    },
    gold: {
      id: 'gold',
      label: '골드',
      color: '#fbbf24',
      border: 'rgba(251, 191, 36, 0.6)',
      bg: 'linear-gradient(155deg, rgba(120, 53, 15, 0.9), rgba(28, 25, 23, 0.96))',
    },
    prism: {
      id: 'prism',
      label: '프리즘',
      color: '#f0abfc',
      border: 'rgba(232, 121, 249, 0.72)',
      bg: 'linear-gradient(145deg, rgba(88, 28, 135, 0.92), rgba(15, 23, 42, 0.96) 55%, rgba(14, 116, 144, 0.92))',
    },
  };

  const AUGMENT_ROUNDS = [1, 3, 6, 9, 12, 15, 18];
  const CHAOS_AUGMENT_ROUNDS = [1, 2, 4, 6, 8, 10, 12, 14, 16];

  const MAX_CONSECUTIVE_BONUS_ROLLS = 6;
  const GOAL_POS = 99;
  const HOME_POS = -1;

  const AI_NAMES = ['자객봇', '도사봇', '장군봇', '선비봇', '산신령봇', '거북봇'];

  window.YutConst = {
    APP_VERSION,
    STORAGE_BEST_KEY,
    STORAGE_STATS_KEY,
    STORAGE_NICK_KEY,
    PLAYER_COLORS,
    THROW_TYPES,
    BASE_THROW_WEIGHTS,
    AUGMENT_TIERS,
    AUGMENT_ROUNDS,
    CHAOS_AUGMENT_ROUNDS,
    MAX_CONSECUTIVE_BONUS_ROLLS,
    GOAL_POS,
    HOME_POS,
    AI_NAMES,
  };
})();
