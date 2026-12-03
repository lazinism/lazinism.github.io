(() => {
  'use strict';

  const RG = (window.RG = window.RG || {});

  RG.RELICS = [
    {
      id: 'relic_ember_heart',
      name: '불씨의 심장',
      tier: 'common',
      icon: '🔥',
      desc: '화상 피해 +60%, 화상 상태 적 사망 시 화염 폭발 피해 및 범위 +40%',
      effect: { burnDmgMult: 0.6, burnPopMult: 0.4 },
    },
    {
      id: 'relic_frost_crown',
      name: '서리 왕관',
      tier: 'common',
      icon: '👑',
      desc: '빙결 상태의 적에게 모든 아군이 입히는 피해 +25%, 빙결 지속시간 +0.8초',
      effect: { frozenDmgTaken: 0.25, freezeBonusSec: 0.8 },
    },
    {
      id: 'relic_tesla_coil',
      name: '테슬라 코일',
      tier: 'common',
      icon: '⚡',
      desc: '번개 연쇄 횟수 +2회, 전체 아군 공격속도 +10%',
      effect: { extraChain: 2, spdPct: 0.1 },
    },
    {
      id: 'relic_void_lens',
      name: '공허의 렌즈',
      tier: 'common',
      icon: '🔮',
      desc: '전체 아군 방어력 관통 +20%, 처형 임계 HP +5%',
      effect: { penBonus: 0.2, executeBonus: 0.05 },
    },
    {
      id: 'relic_dawn_chalice',
      name: '여명의 성배',
      tier: 'common',
      icon: '🏆',
      desc: '전투 시작 시 기지 보호막 +3, 전체 아군 공격력 +12%',
      effect: { startBaseShield: 3, atkPct: 0.12 },
    },
    {
      id: 'relic_tactical_manual',
      name: '전술 교범',
      tier: 'common',
      icon: '📘',
      desc: '전투 시작 시 초기 코스트(DP) +10 추가 확보',
      effect: { startDp: 10 },
    },
    {
      id: 'relic_emergency_kit',
      name: '응급 구급함',
      tier: 'common',
      icon: '🏥',
      desc: '전투 승리 시마다 기지 HP +1 회복 (최대치 이상이면 보호막 변환)',
      effect: { healBaseOnWin: 1 },
    },
    {
      id: 'relic_lucky_dice',
      name: '행운의 주사위',
      tier: 'common',
      icon: '🎲',
      desc: '상점 첫 리롤 무료 & 모집권에서 스쿼드 보유 영웅 출현 확률 상승',
      effect: { freeReroll: 1, ownedWeightBonus: 0.22 },
    },
    {
      id: 'relic_twin_spark',
      name: '마력 축전기',
      tier: 'rare',
      icon: '🔋',
      desc: '전체 아군 스킬 필요 에너지 -20% (스킬 회전율 대폭 가속)',
      effect: { maxEnergyReduction: 0.2 },
    },
    {
      id: 'relic_evolution_core',
      name: '진화의 핵',
      tier: 'rare',
      icon: '🧬',
      desc: '★★ 진화 영웅 공격력 +28%, ★★★ 초각성 영웅 추가 공격력 +35%',
      effect: { star2AtkPct: 0.28, star3ExtraAtkPct: 0.35 },
    },
    {
      id: 'relic_guardian_oath',
      name: '수호자의 맹세',
      tier: 'rare',
      icon: '🛡️',
      desc: '지상 유닛 최대 HP +35%, 저지 가능 수 +1 (최대 5)',
      effect: { groundHpPct: 0.35, extraBlock: 1 },
    },
    {
      id: 'relic_eagle_eye',
      name: '매의 눈',
      tier: 'rare',
      icon: '🎯',
      desc: '고지대 원거리 유닛 사거리 +1.0칸, 치명타 확률 +15%',
      effect: { highRangeBonus: 1.0, critBonus: 0.15 },
    },
    {
      id: 'relic_arcane_prism',
      name: '비전 프리즘',
      tier: 'rare',
      icon: '💎',
      desc: '캐스터·서포터의 스킬 위력 및 버프 효율 +30%',
      effect: { casterSupportPower: 0.3 },
    },
    {
      id: 'relic_gold_compass',
      name: '황금 나침반',
      tier: 'rare',
      icon: '🧭',
      desc: '전투 골드 보상 +35%, 비밀 상점 모든 상품 15% 할인',
      effect: { goldMult: 0.35, shopDiscount: 0.15 },
    },
    {
      id: 'relic_star_compass',
      name: '성좌의 나침반',
      tier: 'rare',
      icon: '🌟',
      desc: '전투 클리어 시 성석 +4, 엘리트·보스 클리어 시 성석 +7 추가',
      effect: { bonusStones: 4, eliteBonusStones: 7 },
    },
    {
      id: 'relic_vampiric_fang',
      name: '흡혈 송곳니',
      tier: 'rare',
      icon: '🩸',
      desc: '아군 유닛이 적을 처치할 때마다 최대 HP의 8% 즉시 회복',
      effect: { healOnKillPct: 0.08 },
    },
    {
      id: 'relic_overload_battery',
      name: '과부하 증폭기',
      tier: 'rare',
      icon: '⚡',
      desc: '아군이 액티브 스킬을 발동하면 5초간 공격속도 +35%',
      effect: { skillFrenzySpd: 0.35 },
    },
    {
      id: 'relic_shatter_blade',
      name: '파쇄의 검',
      tier: 'rare',
      icon: '🗡️',
      desc: '모든 공격이 적 최대 HP의 1.5%만큼 추가 피해 (보스는 0.5%)',
      effect: { maxHpDmg: 0.015, bossMaxHpDmg: 0.005 },
    },
    {
      id: 'relic_synergy_badge',
      name: '공명 휘장',
      tier: 'epic',
      icon: '🎖️',
      desc: '활성화된 시너지 1종당 전체 아군 공격력 +6%, 최대 HP +6%',
      effect: { perSynergyStat: 0.06 },
    },
    {
      id: 'relic_chrono_hourglass',
      name: '시간의 모래시계',
      tier: 'epic',
      icon: '⏳',
      desc: '전투 시작 후 처음 16초간 전체 아군 공격속도 +35% & DP 회복 +30%',
      effect: { openerFrenzySec: 16, openerSpd: 0.35 },
    },
    {
      id: 'relic_dp_engine',
      name: 'DP 증폭기',
      tier: 'epic',
      icon: '⚙️',
      desc: '초당 코스트(DP) 회복 속도 +35%, 적 처치 시 50% 확률로 DP +1',
      effect: { dpRegenMult: 0.35, killDpChance: 0.5 },
    },
    {
      id: 'relic_banner_command',
      name: '지휘의 깃발',
      tier: 'epic',
      icon: '🚩',
      desc: '전장 최대 동시 배치 가능 유닛 상한 +1',
      effect: { deployLimitBonus: 1 },
    },
    {
      id: 'relic_cursed_mask',
      name: '광기의 가면',
      tier: 'cursed',
      icon: '🎭',
      desc: '전체 아군 공격력 +42% 폭증, 단 아군이 받는 피해 +22%',
      effect: { atkPct: 0.42, allyDmgTaken: 0.22 },
    },
    {
      id: 'relic_royal_crest',
      name: '왕가의 문장',
      tier: 'boss',
      icon: '🏵️',
      desc: '전체 아군 공/체 +24%, 동시 배치 상한 +1, 시작 DP +6',
      effect: { atkPct: 0.24, hpPct: 0.24, deployLimitBonus: 1, startDp: 6 },
    },
  ];

  RG.RELIC_MAP = {};
  RG.RELICS.forEach((r) => {
    RG.RELIC_MAP[r.id] = r;
  });

  RG.aggregateRelics = function (relicIds) {
    const agg = {
      burnDmgMult: 0,
      burnPopMult: 0,
      frozenDmgTaken: 0,
      freezeBonusSec: 0,
      extraChain: 0,
      spdPct: 0,
      penBonus: 0,
      executeBonus: 0,
      startBaseShield: 0,
      atkPct: 0,
      hpPct: 0,
      startDp: 0,
      healBaseOnWin: 0,
      freeReroll: 0,
      ownedWeightBonus: 0,
      maxEnergyReduction: 0,
      star2AtkPct: 0,
      star3ExtraAtkPct: 0,
      groundHpPct: 0,
      extraBlock: 0,
      highRangeBonus: 0,
      critBonus: 0,
      casterSupportPower: 0,
      goldMult: 0,
      shopDiscount: 0,
      bonusStones: 0,
      eliteBonusStones: 0,
      healOnKillPct: 0,
      skillFrenzySpd: 0,
      maxHpDmg: 0,
      bossMaxHpDmg: 0,
      perSynergyStat: 0,
      openerFrenzySec: 0,
      openerSpd: 0,
      dpRegenMult: 0,
      killDpChance: 0,
      deployLimitBonus: 0,
      allyDmgTaken: 0,
    };

    (relicIds || []).forEach((id) => {
      const relic = RG.RELIC_MAP[id];
      if (!relic || !relic.effect) return;
      Object.keys(relic.effect).forEach((k) => {
        if (agg[k] !== undefined) agg[k] += relic.effect[k];
      });
    });

    return agg;
  };
})();
