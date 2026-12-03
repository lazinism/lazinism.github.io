(() => {
  'use strict';

  const RG = (window.RG = window.RG || {});

  RG.SYNERGIES = {
    fire: {
      id: 'fire',
      category: 'element',
      name: '화염',
      icon: '🔥',
      color: '#f97316',
      thresholds: [2, 4],
      shortDesc: '화상 도트 피해 + 처치 시 화염 폭발',
      tiers: [
        { count: 2, desc: '화염 공격 시 3초 화상(초당 18 피해) + 화상 적 사망 시 주변 35 폭발' },
        { count: 4, desc: '화상 피해 2.4배(초당 44) + 사망 폭발 반경 확대 & 95 화염 피해' },
      ],
    },
    ice: {
      id: 'ice',
      category: 'element',
      name: '빙결',
      icon: '❄️',
      color: '#38bdf8',
      thresholds: [2, 4],
      shortDesc: '이동속도 감소 + 중첩 시 빙결(기절)',
      tiers: [
        { count: 2, desc: '빙결 공격 시 이속 -28%(2.5초) · 4스택 누적 시 1.4초 완전 빙결' },
        { count: 4, desc: '이속 -45% · 3스택마다 2.0초 빙결 + 빙결 대상 받는 피해 +25%' },
      ],
    },
    lightning: {
      id: 'lightning',
      category: 'element',
      name: '번개',
      icon: '⚡',
      color: '#facc15',
      thresholds: [2, 4],
      shortDesc: '연쇄 번개(체인) + 공격속도 증가',
      tiers: [
        { count: 2, desc: '아군 공속 +12% · 번개 공격 시 35% 확률로 주변 2명에게 연쇄 45% 피해' },
        { count: 4, desc: '아군 공속 +28% · 모든 번개 공격 확정 연쇄 3명(65% 피해) + 감전 취약' },
      ],
    },
    void: {
      id: 'void',
      category: 'element',
      name: '공허',
      icon: '🌙',
      color: '#a855f7',
      thresholds: [2, 4],
      shortDesc: '방어력 관통 + 저체력 적 처형',
      tiers: [
        { count: 2, desc: '전체 아군 방어력 관통 +30% · 공허 피해로 적 체력 10% 이하 시 처형' },
        { count: 4, desc: '전체 아군 방어력 관통 +60% · 체력 18% 이하 처형(보스 8%) + 고정 추가딜' },
      ],
    },
    light: {
      id: 'light',
      category: 'element',
      name: '성광',
      icon: '✨',
      color: '#fde047',
      thresholds: [2, 4],
      shortDesc: '아군 공격력 오라 + 기지 보호막/회복',
      tiers: [
        { count: 2, desc: '전체 아군 공격력 +14% · 전투 시작 시 기지 보호막 +2 부여' },
        { count: 4, desc: '전체 아군 공격력 +32% · 전투 시작 보호막 +4 & 매 웨이브 종료 시 기지 HP +1' },
      ],
    },
    guardian: {
      id: 'guardian',
      category: 'role',
      name: '가디언',
      icon: '🛡️',
      color: '#60a5fa',
      thresholds: [2, 3, 4],
      shortDesc: '지상 저지 · 최대 HP · 코스트 회복',
      tiers: [
        { count: 2, desc: '가디언 최대 HP +22% · 방어 피해감소 +12%' },
        { count: 3, desc: '가디언 최대 HP +45% · 저지 중 초당 DP +0.35 & 초당 HP 2% 재생' },
        { count: 4, desc: '가디언 최대 HP +80% · 저지 수 +1 · 전투 시작 즉시 DP +8' },
      ],
    },
    sniper: {
      id: 'sniper',
      category: 'role',
      name: '스나이퍼',
      icon: '🎯',
      color: '#34d399',
      thresholds: [2, 3, 4],
      shortDesc: '장거리 치명타 확률 & 배율',
      tiers: [
        { count: 2, desc: '스나이퍼 치명타 확률 +20% (1.75배 피해)' },
        { count: 3, desc: '스나이퍼 치명타 확률 +38% (2.0배 피해) · 사거리 +0.6칸' },
        { count: 4, desc: '스나이퍼 치명타 확률 +60% (2.35배 피해) · 치명타 시 방어 무시' },
      ],
    },
    caster: {
      id: 'caster',
      category: 'role',
      name: '캐스터',
      icon: '🔮',
      color: '#c084fc',
      thresholds: [2, 3, 4],
      shortDesc: '마법/스킬 피해 + 스킬 회전 가속',
      tiers: [
        { count: 2, desc: '캐스터 스킬 피해 +20% · 스킬 게이지 충전 속도 +15%' },
        { count: 3, desc: '캐스터 스킬 피해 +45% · 아군 전체 스킬 충전 속도 +25%' },
        { count: 4, desc: '캐스터 스킬 피해 +80% · 아군 전체 스킬 충전 +45% & 시작 에너지 +40%' },
      ],
    },
    supporter: {
      id: 'supporter',
      category: 'role',
      name: '서포터',
      icon: '💫',
      color: '#f472b6',
      thresholds: [2, 3, 4],
      shortDesc: '아군 버프 & 적 받는 피해 증폭',
      tiers: [
        { count: 2, desc: '서포터 버프/치유 효율 +25% · 전장 적 받는 피해 +10%' },
        { count: 3, desc: '서포터 버프/치유 +50% · 전장 적 받는 피해 +20% · 공속 +10%' },
        { count: 4, desc: '서포터 버프/치유 +90% · 전장 적 받는 피해 +34% · 아군 공속 +22%' },
      ],
    },
  };

  RG.SYNERGY_ORDER = [
    'fire', 'ice', 'lightning', 'void', 'light',
    'guardian', 'sniper', 'caster', 'supporter',
  ];

  RG.getUnitTags = function (unitDef, star, route) {
    const tags = new Set([unitDef.element, unitDef.role]);
    if (star >= 2 && route) {
      const evo = route === 'A' ? unitDef.evoA : unitDef.evoB;
      if (evo && evo.extraTag) {
        tags.add(evo.extraTag);
      }
    }
    return Array.from(tags);
  };

  RG.computeActiveSynergies = function (squad) {
    const counts = {};
    RG.SYNERGY_ORDER.forEach((id) => { counts[id] = 0; });

    // Count unique unit species using their highest evolved instance in squad
    const bestByUnit = new Map();
    (squad || []).forEach((inst) => {
      const prev = bestByUnit.get(inst.unitId);
      if (!prev || inst.star > prev.star) {
        bestByUnit.set(inst.unitId, inst);
      }
    });

    bestByUnit.forEach((inst) => {
      const def = RG.UNIT_MAP[inst.unitId];
      if (!def) return;
      const tags = RG.getUnitTags(def, inst.star, inst.route);
      tags.forEach((t) => {
        if (counts[t] !== undefined) counts[t] += 1;
      });
      // ★3 Awakened hero grants +1 resonance to its primary element
      if (inst.star >= 3 && counts[def.element] !== undefined) {
        counts[def.element] += 1;
      }
    });

    const list = RG.SYNERGY_ORDER.map((id) => {
      const syn = RG.SYNERGIES[id];
      const count = counts[id];
      let activeTier = 0;
      for (let i = 0; i < syn.thresholds.length; i += 1) {
        if (count >= syn.thresholds[i]) activeTier = i + 1;
      }
      const nextThreshold = syn.thresholds.find((th) => count < th) || syn.thresholds[syn.thresholds.length - 1];
      return {
        id,
        syn,
        count,
        activeTier,
        nextThreshold,
        maxTier: syn.thresholds.length,
      };
    });

    list.sort((a, b) => {
      if (b.activeTier !== a.activeTier) return b.activeTier - a.activeTier;
      if (b.count !== a.count) return b.count - a.count;
      return RG.SYNERGY_ORDER.indexOf(a.id) - RG.SYNERGY_ORDER.indexOf(b.id);
    });

    const activeCount = list.filter((x) => x.activeTier > 0).length;
    const map = {};
    list.forEach((x) => { map[x.id] = x; });

    return { list, map, activeCount };
  };
})();
