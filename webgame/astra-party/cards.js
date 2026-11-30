(() => {
  'use strict';

  const CARD_DEFS = {
    atk_m: {
      id: 'atk_m',
      name: '공격 (M)',
      category: 'attack',
      cost: 1,
      shopPrice: 3,
      minBonus: 1,
      maxBonus: 3,
      icon: '⚔️',
      desc: '공격 시 보너스 주사위 +1~3 추가',
      copies: 7,
    },
    atk_l: {
      id: 'atk_l',
      name: '공격 (L)',
      category: 'attack',
      cost: 2,
      shopPrice: 5,
      minBonus: 2,
      maxBonus: 6,
      icon: '🗡️',
      desc: '공격 시 보너스 주사위 +2~6 추가',
      copies: 5,
    },
    atk_g: {
      id: 'atk_g',
      name: '전력 일격',
      category: 'attack',
      cost: 3,
      shopPrice: 7,
      minBonus: 4,
      maxBonus: 9,
      icon: '🔥',
      desc: '공격 시 보너스 주사위 +4~9 추가',
      copies: 2,
    },
    all_or_nothing: {
      id: 'all_or_nothing',
      name: '하이 리스크',
      category: 'attack',
      cost: 2,
      shopPrice: 6,
      flatBonus: 5,
      noEvade: true,
      icon: '💥',
      desc: 'ATK +5 & 상대 회피 불가! 단, KO 실패 시 자신 HP -2',
      copies: 2,
    },
    def_m: {
      id: 'def_m',
      name: '방어 (M)',
      category: 'defense',
      cost: 1,
      shopPrice: 3,
      minBonus: 1,
      maxBonus: 3,
      icon: '🛡️',
      desc: '방어 시 보너스 주사위 +1~3 추가',
      copies: 7,
    },
    def_l: {
      id: 'def_l',
      name: '방어 (L)',
      category: 'defense',
      cost: 2,
      shopPrice: 5,
      minBonus: 2,
      maxBonus: 6,
      icon: '🔰',
      desc: '방어 시 보너스 주사위 +2~6 추가',
      copies: 5,
    },
    def_g: {
      id: 'def_g',
      name: '철벽 수비',
      category: 'defense',
      cost: 3,
      shopPrice: 7,
      minBonus: 4,
      maxBonus: 9,
      icon: '🏰',
      desc: '방어 시 보너스 주사위 +4~9 추가',
      copies: 2,
    },
    evade_step: {
      id: 'evade_step',
      name: '회피 스텝',
      category: 'defense',
      cost: 1,
      shopPrice: 4,
      evadeBonus: 2,
      icon: '💨',
      desc: '회피 선택 시 회피 주사위 +2 (최대 6)',
      copies: 4,
    },
    smart_dice: {
      id: 'smart_dice',
      name: '정밀 주사위',
      category: 'effect',
      cost: 0,
      shopPrice: 4,
      targetType: 'smart_dice',
      icon: '🎯',
      desc: '이번 턴 이동 주사위 눈(1~6)을 원하는 숫자로 지정합니다.',
      copies: 4,
    },
    heal_potion: {
      id: 'heal_potion',
      name: '응급 치료',
      category: 'effect',
      cost: 0,
      shopPrice: 3,
      targetType: 'self',
      icon: '💊',
      desc: '자신의 HP를 3 회복합니다.',
      copies: 5,
    },
    deluxe_bento: {
      id: 'deluxe_bento',
      name: '특제 만찬',
      category: 'effect',
      cost: 0,
      shopPrice: 5,
      targetType: 'self',
      icon: '🍱',
      desc: '자신의 HP를 4 회복하고 코인 +2를 얻습니다.',
      copies: 3,
    },
    bad_bento: {
      id: 'bad_bento',
      name: '매운 폭탄빵',
      category: 'effect',
      cost: 0,
      shopPrice: 4,
      targetType: 'enemy_player',
      offensive: true,
      icon: '🌶️',
      desc: '지정한 상대에게 즉시 피해 3을 입힙니다.',
      copies: 4,
    },
    barricade: {
      id: 'barricade',
      name: '통행 차단',
      category: 'effect',
      cost: 0,
      shopPrice: 3,
      targetType: 'tile',
      icon: '🚧',
      desc: '지정한 칸에 차단막을 설치해 지나가는 상대를 강제 정지시킵니다.',
      copies: 4,
    },
    random_portal: {
      id: 'random_portal',
      name: '차원 도약',
      category: 'effect',
      cost: 0,
      shopPrice: 4,
      targetType: 'self',
      icon: '🌀',
      desc: '맵의 무작위 워프 포탈 칸으로 즉시 이동합니다.',
      copies: 3,
    },
    soul_link: {
      id: 'soul_link',
      name: '운명 공유',
      category: 'effect',
      cost: 0,
      shopPrice: 5,
      targetType: 'enemy_player',
      offensive: true,
      icon: '🔗',
      desc: '대상과 3턴간 운명을 연결해 한쪽이 입은 피해를 공유합니다.',
      copies: 2,
    },
    time_bomb: {
      id: 'time_bomb',
      name: '째깍 폭탄',
      category: 'effect',
      cost: 0,
      shopPrice: 4,
      targetType: 'self',
      icon: '💣',
      desc: '다음 순서에게 폭탄 부착! 턴 시작 주사위가 1이면 피해 5, 2~6이면 전달.',
      copies: 2,
    },
    coin_trap: {
      id: 'coin_trap',
      name: '코인 함정',
      category: 'effect',
      cost: 0,
      shopPrice: 3,
      targetType: 'tile',
      icon: '🪤',
      desc: '지정한 칸에 함정 설치! 밟은 플레이어의 코인 4개를 빼앗아 옵니다.',
      copies: 3,
    },
    barrier: {
      id: 'barrier',
      name: '배리어',
      category: 'counter',
      cost: 0,
      shopPrice: 4,
      icon: '✨',
      desc: '상대가 자신을 겨냥한 공격형 효과 카드를 완전 무효화합니다.',
      copies: 3,
    },
    eye_for_eye: {
      id: 'eye_for_eye',
      name: '미러 반사',
      category: 'counter',
      cost: 0,
      shopPrice: 5,
      icon: '🪞',
      desc: '상대가 자신을 겨냥한 공격형 효과 카드를 시전자에게 그대로 반사합니다!',
      copies: 2,
    },
  };

  const EVENT_CARDS = [
    {
      id: 'starlight_blessing',
      name: '은하수 축복',
      icon: '🌟',
      desc: '모든 플레이어가 은하수 축복으로 코인 +2를 획득합니다.',
    },
    {
      id: 'treasure_chest',
      name: '행운의 보물상자',
      icon: '🎁',
      desc: '현재 플레이어가 코인 +5와 카드 1장을 획득합니다!',
    },
    {
      id: 'meteor_shower',
      name: '유성우 낙하',
      icon: '☄️',
      desc: '모든 생존 플레이어에게 피해 2를 입힙니다!',
    },
    {
      id: 'spring_of_life',
      name: '치유의 샘',
      icon: '💧',
      desc: '모든 생존 플레이어의 HP가 2 회복됩니다.',
    },
    {
      id: 'tax_slime',
      name: '욕심쟁이 슬라임',
      icon: '👾',
      desc: '가장 코인이 많은 플레이어가 코인 3개를 잃습니다.',
    },
    {
      id: 'tailwind',
      name: '별빛 순풍',
      icon: '🍃',
      desc: '현재 플레이어가 즉시 카드 2장을 뽑습니다.',
    },
    {
      id: 'arena_call',
      name: '강제 결투장',
      icon: '⚔️',
      desc: '현재 플레이어가 가장 가까운 생존 라이벌과 즉시 전투를 치릅니다!',
    },
  ];

  const MONSTERS = [
    { id: 'slime', name: '별빛 슬라임', icon: '🟣', maxHp: 5, atk: 1, def: 1, rewardCoins: 4 },
    { id: 'golem', name: '노바 골렘', icon: '🗿', maxHp: 6, atk: 2, def: 1, rewardCoins: 5 },
    { id: 'knight', name: '성간 파수꾼', icon: '🤖', maxHp: 7, atk: 2, def: 2, rewardCoins: 6 },
  ];

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function buildDeck() {
    const deck = [];
    Object.values(CARD_DEFS).forEach((def) => {
      for (let i = 0; i < def.copies; i++) {
        deck.push(def.id);
      }
    });
    return shuffle(deck);
  }

  function getCardDef(cardId) {
    return CARD_DEFS[cardId] || null;
  }

  function pickShopInventory(count = 3) {
    const pool = Object.values(CARD_DEFS).map((d) => d.id);
    return shuffle(pool).slice(0, count);
  }

  window.AstraCards = {
    CARD_DEFS,
    EVENT_CARDS,
    MONSTERS,
    shuffle,
    buildDeck,
    getCardDef,
    pickShopInventory,
  };
})();
