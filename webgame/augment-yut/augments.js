(() => {
  'use strict';

  // 30 handcrafted augments inspired by Augmented Yut Nori (증강 윷놀이)
  // Every augment has concrete engine effects implemented in game.js / board.js / ai.js.
  const AUGMENTS = [
    // ======================== SILVER (10) ========================
    {
      id: 'turtle_patience',
      name: '거북이의 인내',
      tier: 'silver',
      kind: 'passive',
      icon: '🐢',
      summary: '낙 절대 면역 · 도/개 확률 +12%',
      desc: '더 이상 낙이 나오지 않으며, 도와 개가 나올 확률이 높아집니다. 안정적인 운영에 최적입니다.',
    },
    {
      id: 'cow_backstep',
      name: '소 뒷걸음질',
      tier: 'silver',
      kind: 'passive',
      icon: '🐂',
      summary: '빽도 즉시 출진(19번 칸) · 빽도 잡기 시 추가 턴',
      desc: '판 위에 말이 없어도 빽도로 참먹이 직전(19번) 칸에 바로 출진할 수 있습니다. 빽도로 상대를 잡으면 추가 턴을 얻습니다.',
    },
    {
      id: 'wind_shoes',
      name: '바람의 신발',
      tier: 'silver',
      kind: 'passive',
      icon: '🪽',
      summary: '단독 말 전진 시 +1칸 추가 이동',
      desc: '업지 않은 혼자 있는 말이 앞으로 이동할 때 항상 1칸을 더 전진합니다.',
    },
    {
      id: 'shortcut_master',
      name: '지름길의 달인',
      tier: 'silver',
      kind: 'passive',
      icon: '⚡',
      summary: '대각선 칸 +1칸 가속 · 대각선 위 1회 보호막',
      desc: '대각선(지름길) 칸에 있는 내 말은 전진 시 +1칸을 추가로 얻으며, 지름길에 멈출 때 1회 잡기 방어막을 획득합니다.',
    },
    {
      id: 'sturdy_stack',
      name: '튼튼한 가마',
      tier: 'silver',
      kind: 'passive',
      icon: '🏯',
      summary: '업기 시 보너스 던지기 +1 · 잡혀도 1개만 귀환',
      desc: '내 말을 2개 이상 업을 때마다 보너스 던지기를 1회 얻습니다. 업힌 말뭉치가 잡혀도 1개만 집으로 가고 나머지는 직전 칸으로 살아남습니다.',
    },
    {
      id: 'reroll_hoarder',
      name: '승부사의 재던지기',
      tier: 'silver',
      kind: 'passive',
      icon: '🎲',
      summary: '증강 리롤 +2회 · 턴당 1회 윷 다시 던지기',
      desc: '증강 리롤 횟수 +2회를 얻고, 내 턴에 마음에 들지 않는 최근 윷 결과를 1회 다시 던질 수 있는 재던지기 버튼이 열립니다.',
    },
    {
      id: 'mine_layer',
      name: '금지 구역 설치',
      tier: 'silver',
      kind: 'passive',
      icon: '💣',
      summary: '이동 착지 칸에 폭탄 함정 설치 (최대 2개)',
      desc: '내가 말을 이동해 멈춘 일반 칸에 아군 면역 폭탄을 남깁니다. 상대가 밟으면 그 말이 즉시 집으로 돌아갑니다.',
    },
    {
      id: 'free_ride',
      name: '무임승차',
      tier: 'silver',
      kind: 'active',
      icon: '🎟️',
      cooldown: 3,
      summary: '[액티브] 대기 말 1개를 내 선두 말에 즉시 업기',
      desc: '쿨타임 3턴. 내 턴에 사용하면 아직 출발하지 않은 말 1개를 판 위 가장 앞선 내 말 위치로 즉시 합류시킵니다.',
    },
    {
      id: 'magnet_yut',
      name: '자석 윷가락',
      tier: 'silver',
      kind: 'passive',
      icon: '🧲',
      summary: '윷·모 확률 대폭 상승 (+12%p) · 낙 확률 절반',
      desc: '윷가락에 자석을 심어 윷과 모가 나올 확률이 크게 올라가고 낙 확률이 절반으로 줄어듭니다.',
    },
    {
      id: 'lucky_charm',
      name: '역전의 부적',
      tier: 'silver',
      kind: 'passive',
      icon: '🧿',
      summary: '잡힐 때마다 다음 턴 +1 투척 & 윷/모 확률 2배',
      desc: '상대에게 내 말이 잡힐 때마다 원한이 쌓여 다음 내 턴에 기본 던지기 +1회와 윷/모 확률 2배 버프를 얻습니다.',
    },

    // ======================== GOLD (11) ========================
    {
      id: 'all_or_nothing',
      name: '모 아니면 도',
      tier: 'gold',
      kind: 'passive',
      icon: '🎰',
      summary: '개·걸 삭제! 오직 모·윷·도·빽도만 등장',
      desc: '앞으로 개와 걸이 절대 나오지 않으며, 모(35%)와 윷(25%)과 도(32%) 위주의 극단적 도박 윷을 던집니다.',
    },
    {
      id: 'dual_wield',
      name: '이도류',
      tier: 'gold',
      kind: 'passive',
      icon: '⚔️',
      summary: '매 턴 기본 윷 던지기 2회 보장!',
      desc: '매 내 턴이 시작될 때마다 기본 던지기 기회를 2번 가지고 시작합니다. (턴당 추가 투척은 최대 6회까지 누적)',
    },
    {
      id: 'fog_operation',
      name: '안개 작전',
      tier: 'gold',
      kind: 'passive',
      icon: '🌫️',
      summary: '즉시 2라운드 + 주기적으로 내 말 위치 은폐',
      desc: '선택 즉시 2라운드 동안(이후 4라운드마다 1라운드) 내 말들이 짙은 안개 속에 숨어 상대에게 위치가 보이지 않습니다.',
    },
    {
      id: 'sharpshooter',
      name: '명사수',
      tier: 'gold',
      kind: 'active',
      icon: '🎯',
      cooldown: 3,
      needsTargetTile: true,
      summary: '[액티브] 원하는 칸 조준 → 다음 턴 시작 시 적 처치',
      desc: '쿨타임 3턴. 윷판의 칸 하나를 조준합니다. 다음 내 턴이 돌아올 때 그 칸에 있던 모든 상대 말을 즉시 처치합니다.',
    },
    {
      id: 'cat_curse',
      name: '고양이의 변덕',
      tier: 'gold',
      kind: 'active',
      icon: '🐱',
      cooldown: 4,
      needsTargetPlayer: true,
      summary: '[액티브] 상대 2턴 고양이 변신 + 매 턴 35% 냥펀치 후퇴',
      desc: '쿨타임 4턴. 상대 1명을 2턴 동안 고양이로 만듭니다. 저주받은 상대는 턴 시작 시 35% 확률로 말 1개가 1칸 밀려납니다.',
    },
    {
      id: 'pelican',
      name: '펠리칸',
      tier: 'gold',
      kind: 'passive',
      icon: '🦢',
      summary: '보호막 무시 잡기 · 잡은 말 수×2칸 추가 도약',
      desc: '상대의 방어막이나 유령 회피를 무시하고 통째로 잡아먹습니다. 잡은 말 1개당 내 말이 즉시 2칸씩 더 전진합니다!',
    },
    {
      id: 'leech',
      name: '거머리',
      tier: 'gold',
      kind: 'passive',
      icon: '🩸',
      summary: '상대가 윷·모 띄울 때마다 나도 다음 턴 +1 투척',
      desc: '다른 플레이어가 윷 또는 모를 던질 때마다 기생하여 나의 다음 턴 기본 던지기 횟수가 +1 증가합니다(최대 +2).',
    },
    {
      id: 'gale_dash',
      name: '질풍노도',
      tier: 'gold',
      kind: 'passive',
      icon: '🌪️',
      summary: '잡기 성공 시 +2칸 연속 돌진',
      desc: '상대 말을 잡는 순간 기세를 몰아 내 말이 추가로 2칸 더 전진하며, 그 칸에 적이 있으면 연쇄 잡기가 발동합니다!',
    },
    {
      id: 'swap_trick',
      name: '강제 위치 교환',
      tier: 'gold',
      kind: 'active',
      icon: '🔄',
      cooldown: 4,
      needsSwapPieces: true,
      summary: '[액티브] 판 위 내 말과 상대 말의 위치를 맞바꿈',
      desc: '쿨타임 4턴. 윷판 위에 있는 내 말 1개와 상대방 말 1개를 선택해 서로 위치를 맞바꿔 버립니다.',
    },
    {
      id: 'golden_piece',
      name: '황금 대장 말',
      tier: 'gold',
      kind: 'passive',
      icon: '👑',
      summary: '내 말 1개 황금화(항상 +1칸) · 완주 시 2말 완주 취급',
      desc: '내 말 중 1개가 황금 말(👑)이 되어 항상 +1칸 더 이동하며, 황금 말이 완주하면 대기 중인 내 말 1개도 함께 즉시 완주합니다!',
    },
    {
      id: 'ghost_piece',
      name: '유령 결사대',
      tier: 'gold',
      kind: 'passive',
      icon: '👻',
      summary: '모든 말에 1회 잡기 면역 · 적 잡으면 재충전',
      desc: '판 위 내 모든 말이 1회용 유령 회피를 얻어 1번 잡혀도 집으로 가지 않고 버팁니다. 상대를 잡으면 모든 말에 회피가 재충전됩니다.',
    },

    // ======================== PRISM (9) ========================
    {
      id: 'triple_fusion',
      name: '3단 합체 필살기!!!',
      tier: 'prism',
      kind: 'passive',
      icon: '⚡',
      summary: '내 말 3개 합체 시 판 위 모든 적 말 일제 처치!',
      desc: '내 말 3개 이상이 한 칸에 업히는 순간 필살 번개가 내리쳐 윷판 위의 모든 상대 말을 집으로 날려버립니다! (최대 2회 발동)',
    },
    {
      id: 'board_fold',
      name: '게임 접어라: 대지진',
      tier: 'prism',
      kind: 'active',
      icon: '📜',
      maxUses: 2,
      cooldown: 3,
      summary: '[액티브 2회] 판을 좌우로 접어 상대 말 위치 뒤섞기',
      desc: '게임당 2회. 윷판을 반으로 접어 모든 상대 말들을 좌우 대칭 위치로 강제 이동시키고 충격으로 1칸씩 후퇴시킵니다!',
    },
    {
      id: 'summon_demon',
      name: '마신 소환',
      tier: 'prism',
      kind: 'passive',
      icon: '😈',
      summary: '중앙에 마신 소환! 매 라운드 배회하며 적 말 분쇄',
      desc: '윷판 중앙에 내 편 마신(😈)을 소환합니다. 매 라운드 종료 시 마신이 1~4칸 이동하며 마주치는 모든 상대 말을 집으로 돌려보냅니다.',
    },
    {
      id: 'showdown_duel',
      name: '승부다!',
      tier: 'prism',
      kind: 'active',
      icon: '🔥',
      maxUses: 1,
      needsTargetPlayer: true,
      summary: '[1회용 필살] 지목 상대가 3턴 내 미완주 시 대폭발!',
      desc: '상대 1명을 지목해 3라운드 결투를 선언합니다. 상대가 3턴 안에 말을 1개도 완주 못 하면 상대 판 위 말 전멸 + 내 말 1개 즉시 완주!',
    },
    {
      id: 'yut_mo_festival',
      name: '천재일우',
      tier: 'prism',
      kind: 'passive',
      icon: '🎇',
      summary: '도→윷 / 개→모 50% 승격 · 윷·모 시 손패 보너스',
      desc: '도와 개를 던졌을 때 50% 확률로 즉시 윷이나 모로 승격됩니다! 또한 윷/모가 나올 때마다 손패에 [도 +1] 공짜 패가 1장 더 추가됩니다.',
    },
    {
      id: 'mirror_clone',
      name: '그림자 분신술',
      tier: 'prism',
      kind: 'passive',
      icon: '🪞',
      summary: '즉시 대기 말 1개 선두에 합체 · 완주마다 남은 말 +3칸',
      desc: '획득 즉시 대기 말 1개를 판 위 가장 앞선 내 말 자리로 소환해 합체합니다. 앞으로 내 말이 완주할 때마다 남은 말 1개가 +3칸 전진합니다.',
    },
    {
      id: 'royal_queen',
      name: '중전마마 행차',
      tier: 'prism',
      kind: 'passive',
      icon: '🫅',
      summary: '남은 대기 말들이 좌상 모서리(10번 지름길)에서 출발!',
      desc: '앞으로 출발하는 내 모든 대기 말은 시작점이 아닌 좌측 상단 지름길 입구(10번)에서 출발해 순식간에 중앙을 돌파합니다.',
    },
    {
      id: 'time_rewind',
      name: '신의 손: 끗수 조작',
      tier: 'prism',
      kind: 'active',
      icon: '⏳',
      maxUses: 2,
      cooldown: 2,
      summary: '[액티브 2회] 윷을 던지지 않고 원하는 끗수 직접 선택!',
      desc: '게임당 2회. 내 턴에 사용하면 윷을 굴리는 대신 도·개·걸·윷·모·빽도 중 원하는 결과를 즉시 손패에 넣습니다!',
    },
    {
      id: 'dopamine_jackpot',
      name: '도파민 잭팟',
      tier: 'prism',
      kind: 'passive',
      icon: '🌈',
      summary: '즉시 윷 3연속 투척 지급! + 기본 투척 상시 +1',
      desc: '선택 즉시 윷을 3번 공짜로 연속 굴린 효과를 얻고, 남은 게임 동안 2턴마다 기본 던지기 기회가 +1회 늘어납니다!',
    },
  ];

  const AUGMENT_MAP = new Map(AUGMENTS.map((a) => [a.id, a]));

  function getAugment(id) {
    return AUGMENT_MAP.get(id) || null;
  }

  function getTierWeights(round, isChaos) {
    if (isChaos) {
      if (round <= 1) return { silver: 15, gold: 50, prism: 35 };
      if (round <= 4) return { silver: 5, gold: 40, prism: 55 };
      return { silver: 0, gold: 30, prism: 70 };
    }
    if (round <= 1) return { silver: 65, gold: 35, prism: 0 };
    if (round <= 4) return { silver: 25, gold: 52, prism: 23 };
    if (round <= 7) return { silver: 10, gold: 48, prism: 42 };
    return { silver: 5, gold: 35, prism: 60 };
  }

  function pickTier(weights, minTier = null) {
    const w = { ...weights };
    if (minTier === 'gold') w.silver = 0;
    if (minTier === 'prism') {
      w.silver = 0;
      w.gold = 0;
    }
    const total = w.silver + w.gold + w.prism;
    if (total <= 0) return 'gold';
    let r = Math.random() * total;
    if (r < w.silver) return 'silver';
    r -= w.silver;
    if (r < w.gold) return 'gold';
    return 'prism';
  }

  function drawAugmentChoices(ownedIds = [], round = 1, options = {}) {
    const owned = new Set(ownedIds);
    const exclude = new Set(options.excludeIds || []);
    const isChaos = !!options.chaosMode;
    const minTier = options.minTier || null;
    const weights = getTierWeights(round, isChaos);

    const choices = [];
    const usedIds = new Set([...owned, ...exclude]);

    for (let i = 0; i < 3; i++) {
      let tier = pickTier(weights, minTier);
      let pool = AUGMENTS.filter((a) => a.tier === tier && !usedIds.has(a.id));
      if (pool.length === 0) {
        pool = AUGMENTS.filter((a) => !usedIds.has(a.id));
      }
      if (pool.length === 0) break;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      usedIds.add(pick.id);
      choices.push(pick.id);
    }

    // Fallback if choices < 3
    if (choices.length < 3) {
      const rest = AUGMENTS.filter((a) => !owned.has(a.id) && !choices.includes(a.id));
      while (choices.length < 3 && rest.length > 0) {
        const idx = Math.floor(Math.random() * rest.length);
        choices.push(rest.splice(idx, 1)[0].id);
      }
    }
    return choices;
  }

  window.YutAugments = {
    AUGMENTS,
    getAugment,
    drawAugmentChoices,
  };
})();
