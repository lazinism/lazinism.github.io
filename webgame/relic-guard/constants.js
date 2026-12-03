(() => {
  'use strict';

  const RG = (window.RG = window.RG || {});

  RG.APP_VERSION = '1.0.0';
  RG.SAVE_KEY = 'relic_guard_save_v1';
  RG.BEST_SCORE_KEY = 'relic_guard_best_score_v1';

  RG.GACHA = {
    COST_SINGLE: 120,
    COST_TEN: 1000,
    PITY_SSR: 30,
    RATES: {
      SSR: 0.07,
      SR: 0.25,
      R: 0.68,
    },
    STARTER_STONES: 1200,
    LB_BONUS_BASE: 0.06,
    LB_BONUS_CAP_LV: 10,
    LB_BONUS_EXTRA: 0.02,
  };

  RG.RARITY = {
    R: { id: 'R', label: 'R', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.16)', border: 'rgba(56, 189, 248, 0.45)' },
    SR: { id: 'SR', label: 'SR', color: '#c084fc', bg: 'rgba(192, 132, 252, 0.18)', border: 'rgba(192, 132, 252, 0.5)' },
    SSR: { id: 'SSR', label: 'SSR', color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.20)', border: 'rgba(251, 191, 36, 0.6)' },
  };

  RG.RUN_DEFAULTS = {
    START_HP: 12,
    MAX_HP: 15,
    START_GOLD: 40,
    START_DEPLOY_LIMIT: 6,
    MAX_SQUAD_SIZE: 14,
    START_DP: 18,
    MAX_DP: 99,
    DP_PER_SEC: 1.35,
    REDEPLOY_COOLDOWN: 10,
  };

  RG.NODE_TYPES = {
    battle: { id: 'battle', icon: '⚔️', name: '일반 전투', desc: '적 공세를 막아내고 골드·성석·모집권을 획득합니다.' },
    elite: { id: 'elite', icon: '💀', name: '엘리트 전투', desc: '강력한 정예 공세! 승리 시 유물과 고급 보상이 확정됩니다.' },
    shop: { id: 'shop', icon: '🛒', name: '비밀 상점', desc: '골드로 영웅을 영입하고 유물 구매 및 기지 수리를 진행합니다.' },
    event: { id: 'event', icon: '❓', name: '미지의 조우', desc: '선택에 따라 큰 보상이나 변수가 기다리는 탐험 이벤트입니다.' },
    rest: { id: 'rest', icon: '⛺', name: '야영 휴식처', desc: '기지 내구도를 회복하거나 아군 전력을 단련합니다.' },
    boss: { id: 'boss', icon: '👑', name: '층 보스', desc: '층을 지배하는 지배자와의 결전! 승리 시 다음 층으로 이동합니다.' },
  };

  RG.FLOOR_INFO = [
    { floor: 1, name: '1층 · 잿빛 성벽', subtitle: '무너진 전초기지의 화염 수비선', themeColor: '#f97316' },
    { floor: 2, name: '2층 · 서리 공허 협곡', subtitle: '빙결과 차원 균열이 교차하는 협곡', themeColor: '#38bdf8' },
    { floor: 3, name: '3층 · 태초의 성물 전당', subtitle: '성물의 심장부를 노리는 최후의 총공세', themeColor: '#c084fc' },
  ];

  RG.GRID = {
    COLS: 12,
    ROWS: 7,
    TILE_ROAD: 0,
    TILE_GROUND: 1,
    TILE_HIGH: 2,
    TILE_WALL: 3,
    TILE_SPAWN: 4,
    TILE_GOAL: 5,
  };

  // 플레이 보상 (전술 훈장으로 구매하는 소폭 · 점진적 강화)
  RG.PLAY_UPGRADES = [
    {
      id: 'atkTrain',
      name: '기초 화력 훈련',
      icon: '🗡️',
      desc: '모든 영웅 공격력 +2% / Lv',
      maxLv: 10,
      baseCost: 15,
      costStep: 8,
      perLv: 0.02,
      formatVal: (lv) => `+${lv * 2}%`,
    },
    {
      id: 'hpTrain',
      name: '기초 장갑 훈련',
      icon: '🛡️',
      desc: '모든 영웅 최대 HP +2% / Lv',
      maxLv: 10,
      baseCost: 15,
      costStep: 8,
      perLv: 0.02,
      formatVal: (lv) => `+${lv * 2}%`,
    },
    {
      id: 'dpTrain',
      name: '선발대 보급 정비',
      icon: '⚡',
      desc: '전투 시작 코스트 +1 DP / Lv',
      maxLv: 5,
      baseCost: 22,
      costStep: 14,
      perLv: 1,
      formatVal: (lv) => `+${lv} DP`,
    },
    {
      id: 'goldTrain',
      name: '군수품 수송로',
      icon: '🪙',
      desc: '탐험 시작 골드 +5G / Lv',
      maxLv: 6,
      baseCost: 18,
      costStep: 10,
      perLv: 5,
      formatVal: (lv) => `+${lv * 5}G`,
    },
    {
      id: 'stoneTrain',
      name: '성석 정제 기술',
      icon: '💎',
      desc: '런 종료 시 성석 보상 +4% / Lv',
      maxLv: 5,
      baseCost: 25,
      costStep: 15,
      perLv: 0.04,
      formatVal: (lv) => `+${lv * 4}%`,
    },
  ];

  // 플레이 횟수 & 누적 플레이 시간 보상 마일스톤
  RG.PLAY_MILESTONES = [
    { id: 'runs_1', type: 'runs', target: 1, label: '첫 출격 완료 (1회)', stones: 120, medals: 20 },
    { id: 'runs_3', type: 'runs', target: 3, label: '베테랑의 발걸음 (3회 출격)', stones: 180, medals: 30 },
    { id: 'runs_5', type: 'runs', target: 5, label: '전선 지휘관 (5회 출격)', stones: 240, medals: 40 },
    { id: 'runs_10', type: 'runs', target: 10, label: '백전노장 (10회 출격)', stones: 360, medals: 60 },
    { id: 'runs_20', type: 'runs', target: 20, label: '성물 수호의 기둥 (20회 출격)', stones: 500, medals: 90 },
    { id: 'time_3m', type: 'time', target: 180, label: '누적 작전 3분 달성', stones: 120, medals: 20 },
    { id: 'time_10m', type: 'time', target: 600, label: '누적 작전 10분 달성', stones: 220, medals: 35 },
    { id: 'time_25m', type: 'time', target: 1500, label: '누적 작전 25분 달성', stones: 340, medals: 55 },
    { id: 'time_45m', type: 'time', target: 2700, label: '누적 작전 45분 달성', stones: 480, medals: 80 },
    { id: 'time_90m', type: 'time', target: 5400, label: '누적 작전 90분 달성', stones: 700, medals: 120 },
  ];

  // 수집 보상 (타워 · 진화 · 유물 도감 달성 시 파격적 영구 특전!)
  RG.CODEX_MILESTONES = [
    // 타워(영웅) 수집
    {
      id: 'unit_8',
      category: 'unit',
      count: 8,
      label: '영웅 8종 수집',
      bonusText: '전체 공격력 +15% & 전투 시작 스킬 에너지 +15%',
      perks: { atkPct: 0.15, startEnergyPct: 0.15 },
    },
    {
      id: 'unit_12',
      category: 'unit',
      count: 12,
      label: '영웅 12종 수집',
      bonusText: '최대 동시 배치 상한 +1명 & 전체 HP +20%',
      perks: { deployBonus: 1, hpPct: 0.2 },
    },
    {
      id: 'unit_15',
      category: 'unit',
      count: 15,
      label: '영웅 15종 수집',
      bonusText: '전체 공격속도 +20% & 치명타 확률 +10%',
      perks: { spdPct: 0.2, critPct: 0.1 },
    },
    {
      id: 'unit_18',
      category: 'unit',
      count: 18,
      label: '영웅 18종 전원 수집',
      bonusText: '전투 시작 +15 DP & 시작 골드 +60G & 전 스탯 +20%',
      perks: { startDp: 15, startGold: 60, atkPct: 0.2, hpPct: 0.2 },
    },

    // 진화(A/B/초각성) 수집
    {
      id: 'evo_6',
      category: 'evo',
      count: 6,
      label: 'A/B 진화 6종 기록',
      bonusText: '★★ 이상 영웅 공격력 +25% & 진화 시 기지 HP +1 회복',
      perks: { star2EvoAtkPct: 0.25, evoBaseHeal: 1 },
    },
    {
      id: 'evo_14',
      category: 'evo',
      count: 14,
      label: 'A/B 진화 14종 기록',
      bonusText: '탐험 시작 시 무작위 ★1 지원 영웅 1명 추가 합류!',
      perks: { bonusStarterHero: 1 },
    },
    {
      id: 'evo_24',
      category: 'evo',
      count: 24,
      label: 'A/B 진화 24종 기록',
      bonusText: '스킬 위력 +40% & 스킬 필요 에너지 -15%',
      perks: { skillPowerPct: 0.4, maxEnergyReduction: 0.15 },
    },
    {
      id: 'evo_36',
      category: 'evo',
      count: 36,
      label: '36종 진화 완전 정복',
      bonusText: '스타팅 첫 영웅 ★★ 즉시 승급 상태로 출격 + ★★★ 피해 +50%',
      perks: { autoPromoteStarter: 1, awakenAtkPct: 0.5 },
    },

    // 유물 도감 수집
    {
      id: 'relic_5',
      category: 'relic',
      count: 5,
      label: '유물 5종 발견',
      bonusText: '탐험 시작 시 무작위 일반 유물 1개 장착 출발!',
      perks: { startRelicsCommon: 1 },
    },
    {
      id: 'relic_12',
      category: 'relic',
      count: 12,
      label: '유물 12종 발견',
      bonusText: '최대 동시 배치 상한 +1명 & 비밀 상점 상시 20% 할인',
      perks: { deployBonus: 1, shopDiscount: 0.2 },
    },
    {
      id: 'relic_18',
      category: 'relic',
      count: 18,
      label: '유물 18종 발견',
      bonusText: '탐험 시작 시 희귀 이상 유물 1개 추가 지급 (총 2유물 출발!)',
      perks: { startRelicsRare: 1 },
    },
    {
      id: 'relic_24',
      category: 'relic',
      count: 24,
      label: '24종 유물 완전 수집',
      bonusText: '매 전투 기지 보호막 +5 & 방어 관통 +25% & 공격력 +25%',
      perks: { startShield: 5, penPct: 0.25, atkPct: 0.25 },
    },
  ];
})();
