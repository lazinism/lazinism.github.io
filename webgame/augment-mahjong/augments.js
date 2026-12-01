(() => {
  'use strict';

  const TIER_INFO = {
    silver: { id: 'silver', label: 'SILVER', ko: '실버', color: '#cbd5e1' },
    gold: { id: 'gold', label: 'GOLD', ko: '골드', color: '#fbbf24' },
    prism: { id: 'prism', label: 'PRISM', ko: '프리즘', color: '#f472b6' },
  };

  const AUGMENTS = [
    // ===== SILVER (10) =====
    {
      id: 'silver_fu_boost',
      tier: 'silver',
      icon: '📈',
      name: '부수 뻥튀기',
      desc: '화료 시 기본 부수에 +20부를 추가합니다.',
      aiWeight: 68,
    },
    {
      id: 'silver_aka_hunter',
      tier: 'silver',
      icon: '♦️',
      name: '적도라 사냥꾼',
      desc: '적도라(붉은 5) 1장당 추가로 +2판을 얻습니다.',
      aiWeight: 72,
    },
    {
      id: 'silver_ura_blessing',
      tier: 'silver',
      icon: '🔮',
      name: '뒷도라 축복',
      desc: '리치 화료 시 뒷도라 표시패를 1장 추가로 공개합니다.',
      aiWeight: 65,
    },
    {
      id: 'silver_early_riichi',
      tier: 'silver',
      icon: '⚡',
      name: '초고속 선제',
      desc: '6순 이내에 리치를 선언하여 화료하면 +1판을 얻습니다.',
      aiWeight: 66,
    },
    {
      id: 'silver_speed_meld',
      tier: 'silver',
      icon: '💨',
      name: '속공의 맛',
      desc: '울기(치·퐁·명깡) 1회 이상 상태에서 화료 시 +1판을 얻습니다.',
      aiWeight: 70,
    },
    {
      id: 'silver_honor_lover',
      tier: 'silver',
      icon: '🀄',
      name: '자패 애호가',
      desc: '역패 커쯔 1개당 +10부, 게임 첫 역패 화료 시 +1판을 얻습니다.',
      aiWeight: 69,
    },
    {
      id: 'silver_ryukyoku_insurance',
      tier: 'silver',
      icon: '🛡️',
      name: '유국 보험',
      desc: '유국 시 노텐 벌점을 면제받고, 텐파이 벌부 수령액이 1.5배가 됩니다.',
      aiWeight: 60,
    },
    {
      id: 'silver_riichi_refund',
      tier: 'silver',
      icon: '🪙',
      name: '리치봉 회수',
      desc: '내 리치가 유국으로 종료되면 공탁한 1,000점 리치봉을 회수합니다.',
      aiWeight: 58,
    },
    {
      id: 'silver_mini_mulligan',
      tier: 'silver',
      icon: '🔄',
      name: '미니 환삼장',
      desc: '매 국 배패 직후 원치 않는 패 최대 2장을 패산과 교체할 수 있습니다.',
      aiWeight: 74,
    },
    {
      id: 'silver_safe_drive',
      tier: 'silver',
      icon: '🚗',
      name: '안전 운전',
      desc: '타가에게 방총(론 직격)당할 때 잃는 점수를 20% 경감합니다.',
      aiWeight: 64,
    },
    {
      id: 'silver_kazoe_discount',
      tier: 'silver',
      icon: '🎯',
      name: '헤아림 역만 단축',
      desc: '헤아림 역만(카조에) 달성 기준이 13판 → 10판으로 대폭 완화됩니다.',
      aiWeight: 82,
    },
    {
      id: 'silver_honor_pair_deal',
      tier: 'silver',
      icon: '🏯',
      name: '삼원·풍패 축복 배패',
      desc: '매 국 배패 시 삼원패(백·발·중) 또는 풍패 1종을 패산에서 2~3장 우선 수급합니다.',
      aiWeight: 78,
    },

    // ===== GOLD (14) =====
    {
      id: 'gold_five_elements',
      tier: 'gold',
      icon: '🌈',
      name: '신규 역 『오문재』',
      desc: '만·통·삭·풍·삼원 5종류를 모두 포함해 화료하면 +3판을 얻습니다.',
      aiWeight: 72,
    },
    {
      id: 'gold_even_heaven',
      tier: 'gold',
      icon: '2️⃣',
      name: '신규 역 『짝수 천국』',
      desc: '2·4·6·8 수패만으로 화료하면 +3판을 얻습니다.',
      aiWeight: 68,
    },
    {
      id: 'gold_mixed_ittsu',
      tier: 'gold',
      icon: '🔗',
      name: '신규 역 『혼일기통관』',
      desc: '서로 다른 3문양으로 123·456·789 순자를 완성하면 +2판을 얻습니다.',
      aiWeight: 70,
    },
    {
      id: 'gold_twilight_win',
      tier: 'gold',
      icon: '🌇',
      name: '신규 역 『황혼 화료』',
      desc: '남은 패산 16장 이하의 종반에 화료하면 +2판을 얻습니다.',
      aiWeight: 76,
    },
    {
      id: 'gold_open_riichi',
      tier: 'gold',
      icon: '👁️',
      name: '오픈 리치',
      desc: '손패 전체를 공개하고 리치(+2판)할 수 있으며, 타가 방총 시 역만 취급됩니다.',
      aiWeight: 75,
      conflictsWith: ['gold_dama_master'],
    },
    {
      id: 'gold_reverse_dora',
      tier: 'gold',
      icon: '⏪',
      name: '역도라 개방',
      desc: '앞도라 표시패의 바로 이전 패도 내 화료 시 도라로 적용됩니다.',
      aiWeight: 82,
    },
    {
      id: 'gold_chiitoi_master',
      tier: 'gold',
      icon: '✌️',
      name: '치또이츠 장인',
      desc: '치또이츠가 4판으로 상승하고, 같은 패 4장(용칠대)도 치또이츠로 인정됩니다.',
      aiWeight: 71,
    },
    {
      id: 'gold_open_pinfu',
      tier: 'gold',
      icon: '🍃',
      name: '오픈 핑후',
      desc: '울어도 순자 4조 + 비역패 머리 + 양면대기라면 핑후(+1판)를 인정합니다.',
      aiWeight: 77,
    },
    {
      id: 'gold_ippatsu_ext',
      tier: 'gold',
      icon: '⏳',
      name: '일발 연장권',
      desc: '리치 선언 후 3순 이내 화료까지 일발(+1판)이 유지됩니다.',
      aiWeight: 78,
      conflictsWith: ['gold_dama_master'],
    },
    {
      id: 'gold_dama_master',
      tier: 'gold',
      icon: '🥷',
      name: '다마 마스터',
      desc: '리치를 걸 수 없는 대신 멘젠 다마텐 화료 시 항상 +2판을 얻습니다.',
      aiWeight: 79,
      conflictsWith: ['gold_open_riichi', 'gold_ippatsu_ext', 'silver_early_riichi', 'silver_ura_blessing', 'silver_riichi_refund'],
    },
    {
      id: 'gold_kan_frenzy',
      tier: 'gold',
      icon: '💥',
      name: '깡 폭주',
      desc: '깡 선언 시 즉시 +2,000점을 획득하고, 영상개화 화료 시 +3판을 추가합니다.',
      aiWeight: 74,
    },
    {
      id: 'gold_half_joker',
      tier: 'gold',
      icon: '⬜',
      name: '하프 조커 『백판 변신』',
      desc: '매 국 손패의 백(白) 1장이 어떤 수패(1~9)로도 자동 대체됩니다.',
      aiWeight: 86,
    },
    {
      id: 'gold_open_suuankou',
      tier: 'gold',
      icon: '🦁',
      name: '해방된 스안커',
      desc: '부로(퐁·명깡)로 또이또이(4커쯔)를 완성하거나 샤보 론을 해도 스안커(역만)로 인정됩니다.',
      aiWeight: 88,
    },
    {
      id: 'gold_yakuman_promotion',
      tier: 'gold',
      icon: '🔱',
      name: '준역만 승격',
      desc: '소삼원→대삼원(역만), 혼노두→청노두(역만), 산칸쯔(3깡)→스칸쯔(역만)으로 승격됩니다.',
      aiWeight: 87,
    },

    // ===== PRISM (10) =====
    {
      id: 'prism_wild_joker',
      tier: 'prism',
      icon: '★',
      name: '와일드 조커 패(★)',
      desc: '매 국 배패에 완전 만능 조커 패 1~2장 지급! 버릴 수 없으며 최적의 패로 자동 치환됩니다.',
      aiWeight: 98,
    },
    {
      id: 'prism_skyrocket',
      tier: 'prism',
      icon: '🚀',
      name: '청천벽력',
      desc: '만관·배만·역만 점수 상한선을 제거하여 판수에 따라 점수가 지수적으로 폭증합니다.',
      aiWeight: 92,
    },
    {
      id: 'prism_shura_mulligan',
      tier: 'prism',
      icon: '🔥',
      name: '수라 환삼장',
      desc: '국 시작 시 패 3장을 버리고, 원하는 문양 위주로 패산에서 3장을 수급합니다.',
      aiWeight: 89,
    },
    {
      id: 'prism_all_terminals_dora',
      tier: 'prism',
      icon: '💎',
      name: '올 노두 도라',
      desc: '내 화료에 한해 손패와 부로의 모든 1·9 패와 5 패가 도라(+1판)로 적용됩니다.',
      aiWeight: 93,
    },
    {
      id: 'prism_mini_kokushi',
      tier: 'prism',
      icon: '👑',
      name: '소국사무쌍',
      desc: '멘젠 상태에서 요구패 13종 중 10종 이상(+머리 & 자유 패 3장)으로 6판 화료가 가능합니다.',
      aiWeight: 85,
    },
    {
      id: 'prism_fate_reroll',
      tier: 'prism',
      icon: '🎲',
      name: '운명의 리롤',
      desc: '1국당 2회, 방금 쯔모한 패를 포기하고 패산 끝에서 1장을 다시 뽑을 수 있습니다.',
      aiWeight: 88,
    },
    {
      id: 'prism_han_all_in',
      tier: 'prism',
      icon: '⚔️',
      name: '판수 1.5배 올인',
      desc: '모든 화료 판수가 ×1.5배(올림)가 됩니다. 단, 최종 3판 미만 화료는 불가합니다.',
      aiWeight: 84,
    },
    {
      id: 'prism_hand_14',
      tier: 'prism',
      icon: '🖐️',
      name: '14장 핸드',
      desc: '기본 손패가 13장에서 14장으로 증가! 화료 시 가장 높은 점수의 13장 조합을 자동 판정합니다.',
      aiWeight: 99,
    },
    {
      id: 'prism_yakuman_starter',
      tier: 'prism',
      icon: '🌌',
      name: '역만 설계 배패',
      desc: '매 국 배패 시 청일색·국사무쌍·대삼원 중 최적 테마에 맞춰 최대 5장을 패산과 교체하고, 역만 점수가 1.5배가 됩니다.',
      aiWeight: 96,
    },
    {
      id: 'prism_yakuman_overload',
      tier: 'prism',
      icon: '🌠',
      name: '역만 오버드라이브',
      desc: '도라 제외 모든 역이 +2판씩 증가하며, 역만(헤아림 역만 포함) 화료 시 더블 역만(2배)이 적용됩니다.',
      aiWeight: 97,
    },
  ];

  const AUGMENT_MAP = new Map(AUGMENTS.map((a) => [a.id, a]));

  function getById(id) {
    return AUGMENT_MAP.get(id) || null;
  }

  function hasAugment(player, id) {
    return Boolean(player && Array.isArray(player.augments) && player.augments.includes(id));
  }

  function rollRoundTier(draftStep, previousTiers = [], rng = Math.random) {
    // draftStep: 1 (East 1), 2 (East 2), 3 (East 3)
    const r = rng();
    if (draftStep === 1) {
      if (r < 0.55) return 'silver';
      if (r < 0.90) return 'gold';
      return 'prism';
    }
    if (draftStep === 2) {
      if (r < 0.20) return 'silver';
      if (r < 0.75) return 'gold';
      return 'prism';
    }
    // Draft 3: ensure players frequently see Prism at climax
    const hadPrism = previousTiers.includes('prism');
    if (!hadPrism) {
      if (r < 0.05) return 'silver';
      if (r < 0.28) return 'gold';
      return 'prism';
    }
    if (r < 0.12) return 'silver';
    if (r < 0.50) return 'gold';
    return 'prism';
  }

  function isConflicting(candidate, ownedIds) {
    for (const oid of ownedIds) {
      if (oid === candidate.id) return true;
      if (candidate.conflictsWith && candidate.conflictsWith.includes(oid)) return true;
      const owned = getById(oid);
      if (owned && owned.conflictsWith && owned.conflictsWith.includes(candidate.id)) return true;
    }
    return false;
  }

  function sampleChoices(tier, ownedIds = [], excludeIds = [], count = 3, rng = Math.random) {
    const ownedSet = new Set(ownedIds);
    const exSet = new Set(excludeIds);

    let pool = AUGMENTS.filter(
      (a) => a.tier === tier && !ownedSet.has(a.id) && !exSet.has(a.id) && !isConflicting(a, ownedIds)
    );

    if (pool.length < count) {
      pool = AUGMENTS.filter(
        (a) => a.tier === tier && !ownedSet.has(a.id) && !isConflicting(a, ownedIds)
      );
    }
    if (pool.length < count) {
      pool = AUGMENTS.filter((a) => !ownedSet.has(a.id) && !isConflicting(a, ownedIds));
    }

    const copy = [...pool];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy.slice(0, count).map((a) => a.id);
  }

  window.MjAugments = {
    TIER_INFO,
    AUGMENTS,
    getById,
    hasAugment,
    rollRoundTier,
    sampleChoices,
  };
})();
