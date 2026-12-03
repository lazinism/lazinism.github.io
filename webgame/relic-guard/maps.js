(() => {
  'use strict';

  const RG = (window.RG = window.RG || {});

  // Legend (12 cols x 7 rows):
  // 0: Road (non-deployable near spawn), 1: Ground (deployable melee lane/plaza),
  // 2: High Ground (deployable ranged), 3: Wall, 4: Spawn, 5: Defense Core (Goal)
  RG.BATTLE_MAPS = [
    {
      id: 'f1_rampart',
      floor: 1,
      name: '잿빛 성벽 광장',
      grid: [
        [3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3],
        [3, 2, 1, 1, 1, 1, 1, 2, 2, 2, 2, 3],
        [3, 2, 1, 2, 2, 2, 1, 1, 1, 1, 2, 3],
        [4, 0, 1, 2, 2, 2, 1, 1, 1, 1, 1, 5],
        [3, 2, 1, 2, 2, 2, 1, 1, 1, 1, 2, 3],
        [3, 2, 1, 1, 1, 1, 1, 2, 2, 2, 2, 3],
        [3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3],
      ],
      paths: [
        [[0, 3], [2, 3], [2, 1], [6, 1], [6, 2], [9, 2], [9, 3], [11, 3]],
        [[0, 3], [2, 3], [2, 5], [6, 5], [6, 4], [9, 4], [9, 3], [11, 3]],
      ],
    },
    {
      id: 'f1_crossroad',
      floor: 1,
      name: '폐허의 대합류로',
      grid: [
        [3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3],
        [4, 0, 1, 1, 1, 2, 2, 2, 2, 2, 2, 3],
        [3, 2, 2, 2, 1, 1, 1, 1, 1, 1, 2, 3],
        [3, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 5],
        [3, 2, 2, 2, 1, 1, 1, 1, 1, 1, 2, 3],
        [4, 0, 1, 1, 1, 2, 2, 2, 2, 2, 2, 3],
        [3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3],
      ],
      paths: [
        [[0, 1], [4, 1], [4, 2], [9, 2], [9, 3], [11, 3]],
        [[0, 5], [4, 5], [4, 4], [9, 4], [9, 3], [11, 3]],
      ],
    },
    {
      id: 'f2_gorge',
      floor: 2,
      name: '서리 공허 대협곡',
      grid: [
        [3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3],
        [4, 0, 1, 1, 1, 1, 1, 1, 2, 2, 2, 3],
        [3, 2, 1, 2, 2, 2, 2, 1, 1, 1, 1, 3],
        [3, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 5],
        [3, 2, 1, 2, 2, 2, 2, 1, 1, 1, 1, 3],
        [4, 0, 1, 1, 1, 1, 1, 1, 2, 2, 2, 3],
        [3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3],
      ],
      paths: [
        [[0, 1], [7, 1], [7, 2], [10, 2], [10, 3], [11, 3]],
        [[0, 5], [7, 5], [7, 4], [10, 4], [10, 3], [11, 3]],
      ],
    },
    {
      id: 'f2_citadel',
      floor: 2,
      name: '쌍둥이 요새 광장',
      grid: [
        [3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3],
        [3, 2, 1, 1, 1, 1, 1, 1, 2, 2, 2, 3],
        [4, 0, 1, 2, 2, 2, 2, 1, 1, 1, 1, 3],
        [3, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 5],
        [4, 0, 1, 2, 2, 2, 2, 1, 1, 1, 1, 3],
        [3, 2, 1, 1, 1, 1, 1, 1, 2, 2, 2, 3],
        [3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3],
      ],
      paths: [
        [[0, 2], [2, 2], [2, 1], [7, 1], [7, 2], [10, 2], [10, 3], [11, 3]],
        [[0, 4], [2, 4], [2, 5], [7, 5], [7, 4], [10, 4], [10, 3], [11, 3]],
      ],
    },
    {
      id: 'f3_sanctum',
      floor: 3,
      name: '태초의 성물 전당',
      grid: [
        [3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3],
        [4, 0, 1, 1, 1, 1, 2, 2, 2, 2, 2, 3],
        [3, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 3],
        [4, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 5],
        [3, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 3],
        [4, 0, 1, 1, 1, 1, 2, 2, 2, 2, 2, 3],
        [3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3],
      ],
      paths: [
        [[0, 1], [5, 1], [5, 2], [10, 2], [10, 3], [11, 3]],
        [[0, 3], [11, 3]],
        [[0, 5], [5, 5], [5, 4], [10, 4], [10, 3], [11, 3]],
      ],
    },
    {
      id: 'f3_throne',
      floor: 3,
      name: '종말의 대전당',
      grid: [
        [3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3],
        [4, 0, 1, 1, 1, 1, 2, 2, 2, 2, 2, 3],
        [3, 2, 1, 2, 2, 1, 1, 1, 1, 1, 1, 3],
        [3, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 5],
        [3, 2, 1, 2, 2, 1, 1, 1, 1, 1, 1, 3],
        [4, 0, 1, 1, 1, 1, 2, 2, 2, 2, 2, 3],
        [3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3],
      ],
      paths: [
        [[0, 1], [5, 1], [5, 2], [10, 2], [10, 3], [11, 3]],
        [[0, 5], [5, 5], [5, 4], [10, 4], [10, 3], [11, 3]],
      ],
    },
  ];

  RG.pickBattleMap = function (floor, isBoss) {
    const candidates = RG.BATTLE_MAPS.filter((m) => m.floor === floor);
    if (!candidates.length) return RG.BATTLE_MAPS[0];
    if (isBoss && candidates.length > 1) return candidates[candidates.length - 1];
    return candidates[Math.floor(Math.random() * candidates.length)];
  };

  RG.generateFloorMap = function (floor) {
    // 6 columns (0..5):
    // 0: start battle (1)
    // 1: 2-3 nodes (battle, event, shop)
    // 2: 3 nodes (battle, elite, event)
    // 3: 2-3 nodes (elite, battle, shop, event)
    // 4: 2 nodes (rest, shop/event)
    // 5: floor boss (1)
    const cols = [];
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

    cols.push([{ id: `f${floor}_0_0`, col: 0, row: 0, type: 'battle', next: [], cleared: false }]);

    const c1Count = Math.random() < 0.5 ? 2 : 3;
    const c1Types = c1Count === 2 ? ['battle', 'event'] : ['battle', 'event', 'shop'];
    cols.push(
      c1Types.map((type, idx) => ({
        id: `f${floor}_1_${idx}`,
        col: 1,
        row: idx,
        type,
        next: [],
        cleared: false,
      }))
    );

    const c2Pool = ['elite', 'battle', 'event'];
    if (Math.random() < 0.45) c2Pool[2] = 'rest';
    cols.push(
      c2Pool.map((type, idx) => ({
        id: `f${floor}_2_${idx}`,
        col: 2,
        row: idx,
        type,
        next: [],
        cleared: false,
      }))
    );

    const c3Types = [
      Math.random() < 0.55 ? 'elite' : 'battle',
      Math.random() < 0.5 ? 'shop' : 'event',
      'battle',
    ];
    cols.push(
      c3Types.map((type, idx) => ({
        id: `f${floor}_3_${idx}`,
        col: 3,
        row: idx,
        type,
        next: [],
        cleared: false,
      }))
    );

    cols.push([
      { id: `f${floor}_4_0`, col: 4, row: 0, type: 'rest', next: [], cleared: false },
      { id: `f${floor}_4_1`, col: 4, row: 1, type: pick(['shop', 'event']), next: [], cleared: false },
    ]);

    cols.push([{ id: `f${floor}_5_0`, col: 5, row: 0, type: 'boss', next: [], cleared: false }]);

    // Connect columns cleanly so every node has >=1 outgoing and >=1 incoming edge
    for (let c = 0; c < cols.length - 1; c += 1) {
      const curCol = cols[c];
      const nextCol = cols[c + 1];
      const incoming = new Set();

      curCol.forEach((node, i) => {
        const mapped = Math.min(nextCol.length - 1, Math.round((i / Math.max(1, curCol.length - 1)) * (nextCol.length - 1)));
        node.next.push(nextCol[mapped].id);
        incoming.add(nextCol[mapped].id);
        if (nextCol.length > 1 && Math.random() < 0.55) {
          const alt = mapped + 1 < nextCol.length ? mapped + 1 : mapped - 1;
          if (!node.next.includes(nextCol[alt].id)) {
            node.next.push(nextCol[alt].id);
            incoming.add(nextCol[alt].id);
          }
        }
      });

      nextCol.forEach((nNode, j) => {
        if (!incoming.has(nNode.id)) {
          const parentIdx = Math.min(curCol.length - 1, Math.round((j / Math.max(1, nextCol.length - 1)) * (curCol.length - 1)));
          if (!curCol[parentIdx].next.includes(nNode.id)) {
            curCol[parentIdx].next.push(nNode.id);
          }
        }
      });
    }

    return cols;
  };

  RG.MYSTERY_EVENTS = [
    {
      id: 'evt_ancient_altar',
      icon: '⛩️',
      title: '고대 성물의 제단',
      desc: '푸른 빛을 내뿜는 고대 제단이 기운을 요구합니다. 피의 대가를 치르면 진귀한 유물이 응답할지도 모릅니다.',
      choices: [
        { label: '기지 HP -2 바치고 랜덤 유물 획득', type: 'hp_for_relic', hpCost: 2 },
        { label: '제단에 기도하여 기지 HP +2 회복', type: 'heal_hp', amount: 2 },
        { label: '주변에 흩어진 성석 +45 줍기', type: 'gain_stones', amount: 45 },
      ],
    },
    {
      id: 'evt_mirror_shrine',
      icon: '🪞',
      title: '분열의 거울 성소',
      desc: '거울 속에는 현재 스쿼드 영웅의 또 다른 환영이 비치고 있습니다.',
      choices: [
        { label: '골드 45G를 바쳐 스쿼드 내 ★1 영웅 1명 복제!', type: 'clone_unit', goldCost: 45 },
        { label: '무료로 랜덤 영웅 1명 영입', type: 'free_recruit' },
        { label: '거울 조각 수집 (+30G)', type: 'gain_gold', amount: 30 },
      ],
    },
    {
      id: 'evt_wandering_smith',
      icon: '⚒️',
      title: '방랑 차원 대장장이',
      desc: '"좋은 재료가 있다면 자네 부대의 무기를 한 단계 벼려주지!"',
      choices: [
        { label: '골드 65G로 유물 1종 구매', type: 'buy_relic', goldCost: 65 },
        { label: '스쿼드 보급 지원 (+22G, 성석 +35)', type: 'gain_gold_stones', gold: 22, stones: 35 },
        { label: '호의로 보급품 받기 (기지 HP +2, 골드 +12G)', type: 'heal_and_gold', hp: 2, gold: 12 },
      ],
    },
    {
      id: 'evt_void_chest',
      icon: '🧰',
      title: '봉인된 공허 상자',
      desc: '기이한 보라색 오라가 감도는 상자입니다. 함정이 걸려 있을 수도 있습니다.',
      choices: [
        { label: '강제로 개봉 (70% 확률 유물 획득 / 30% 기지 HP -2 & +35G)', type: 'gamble_chest' },
        { label: '조심스럽게 해체 (+28G, 성석 +30)', type: 'gain_gold_stones', gold: 28, stones: 30 },
        { label: '상자를 파괴하고 배치 상한 검토 (+1 영입권)', type: 'free_recruit' },
      ],
    },
    {
      id: 'evt_lost_battalion',
      icon: '🏕️',
      title: '길 잃은 선발대',
      desc: '지쳐 쓰러진 수비대 생존자들이 합류를 요청합니다.',
      choices: [
        { label: '생존자 편입 (무료 고급 모집 3택1)', type: 'open_recruit' },
        { label: '기지 방어 지원 요청 (최대 HP +2 & 현재 HP +2)', type: 'max_hp_boost', amount: 2 },
        { label: '보급 물자 인계 (+42G)', type: 'gain_gold', amount: 42 },
      ],
    },
    {
      id: 'evt_starfall',
      icon: '🌠',
      title: '유성우의 축복',
      desc: '밤하늘에서 떨어진 성석 파편이 전장을 밝힙니다.',
      choices: [
        { label: '성석 파편 집중 채굴 (성석 +90)', type: 'gain_stones', amount: 90 },
        { label: '황금 운석 매각 (골드 +52G)', type: 'gain_gold', amount: 52 },
        { label: '별빛으로 부대 치유 & 단련 (HP +3, 골드 +18G)', type: 'heal_and_gold', hp: 3, gold: 18 },
      ],
    },
  ];
})();
