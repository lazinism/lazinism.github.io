(() => {
  'use strict';

  const WILD_KIND = 34;
  const HAKU_KIND = 31;
  const HATSU_KIND = 32;
  const CHUN_KIND = 33;
  const YAOCHU_KINDS = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
  const YAOCHU_SET = new Set(YAOCHU_KINDS);
  const GREEN_KINDS = new Set([19, 20, 21, 23, 25, 32]); // 2s,3s,4s,6s,8s,Hatsu

  const WIND_KO = ['동', '남', '서', '북'];
  const WIND_HAN = ['東', '南', '西', '北'];
  const DRAGON_KO = ['백', '발', '중'];
  const DRAGON_HAN = ['白', '發', '中'];
  const SUIT_KO = ['만', '통', '삭'];
  const SUIT_SHORT = ['m', 'p', 's'];
  const SUIT_HAN = ['萬', '筒', '索'];

  function isWild(tile) {
    return Boolean(tile && (tile.joker || tile.kind === WILD_KIND));
  }

  function isNumberKind(kind) {
    return kind >= 0 && kind <= 26;
  }

  function isHonorKind(kind) {
    return kind >= 27 && kind <= 33;
  }

  function isWindKind(kind) {
    return kind >= 27 && kind <= 30;
  }

  function isDragonKind(kind) {
    return kind >= 31 && kind <= 33;
  }

  function getSuitIndex(kind) {
    if (kind >= 0 && kind <= 8) return 0; // man
    if (kind >= 9 && kind <= 17) return 1; // pin
    if (kind >= 18 && kind <= 26) return 2; // sou
    if (kind >= 27 && kind <= 33) return 3; // honor
    return 4; // wild
  }

  function getNumber(kind) {
    if (!isNumberKind(kind)) return 0;
    return (kind % 9) + 1;
  }

  function isTerminalKind(kind) {
    if (!isNumberKind(kind)) return false;
    const n = getNumber(kind);
    return n === 1 || n === 9;
  }

  function isYaochuKind(kind) {
    return YAOCHU_SET.has(kind);
  }

  function isSimpleKind(kind) {
    if (!isNumberKind(kind)) return false;
    const n = getNumber(kind);
    return n >= 2 && n <= 8;
  }

  function isEvenNumberKind(kind) {
    if (!isNumberKind(kind)) return false;
    const n = getNumber(kind);
    return n === 2 || n === 4 || n === 6 || n === 8;
  }

  function nextDoraKind(indKind) {
    if (indKind >= 0 && indKind <= 8) return (indKind + 1) % 9;
    if (indKind >= 9 && indKind <= 17) return 9 + ((indKind - 9 + 1) % 9);
    if (indKind >= 18 && indKind <= 26) return 18 + ((indKind - 18 + 1) % 9);
    if (indKind >= 27 && indKind <= 30) return 27 + ((indKind - 27 + 1) % 4);
    if (indKind >= 31 && indKind <= 33) return 31 + ((indKind - 31 + 1) % 3);
    return indKind;
  }

  function prevDoraKind(indKind) {
    if (indKind >= 0 && indKind <= 8) return (indKind + 8) % 9;
    if (indKind >= 9 && indKind <= 17) return 9 + ((indKind - 9 + 8) % 9);
    if (indKind >= 18 && indKind <= 26) return 18 + ((indKind - 18 + 8) % 9);
    if (indKind >= 27 && indKind <= 30) return 27 + ((indKind - 27 + 3) % 4);
    if (indKind >= 31 && indKind <= 33) return 31 + ((indKind - 31 + 2) % 3);
    return indKind;
  }

  function kindToLabel(kind, isRed = false) {
    if (kind === WILD_KIND) return '★조커';
    if (isNumberKind(kind)) {
      const s = getSuitIndex(kind);
      const n = getNumber(kind);
      return `${isRed ? '적' : ''}${n}${SUIT_KO[s]}`;
    }
    if (isWindKind(kind)) return WIND_KO[kind - 27];
    if (isDragonKind(kind)) return DRAGON_KO[kind - 31];
    return '?';
  }

  function kindToCode(kind, isRed = false) {
    if (kind === WILD_KIND) return '★';
    if (isNumberKind(kind)) {
      const s = getSuitIndex(kind);
      const n = getNumber(kind);
      return `${isRed ? '0' : n}${SUIT_SHORT[s]}`;
    }
    if (isWindKind(kind)) return WIND_HAN[kind - 27];
    if (isDragonKind(kind)) return DRAGON_HAN[kind - 31];
    return '?';
  }

  function tileLabel(tile) {
    if (!tile) return '';
    return kindToLabel(tile.kind, Boolean(tile.red));
  }

  function createDeck136(rng = Math.random) {
    const deck = [];
    let id = 1;
    for (let kind = 0; kind < 34; kind++) {
      for (let copy = 0; copy < 4; copy++) {
        const isRed5 = (kind === 4 || kind === 13 || kind === 22) && copy === 0;
        deck.push({
          id: id++,
          kind,
          red: isRed5,
          joker: false,
        });
      }
    }
    shuffleArray(deck, rng);
    return deck;
  }

  function createWildTile(id) {
    return {
      id,
      kind: WILD_KIND,
      red: false,
      joker: true,
    };
  }

  function shuffleArray(arr, rng = Math.random) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function sortTiles(tiles) {
    return [...tiles].sort((a, b) => {
      if (a.kind !== b.kind) return a.kind - b.kind;
      if (a.red !== b.red) return a.red ? -1 : 1;
      return a.id - b.id;
    });
  }

  function cloneTile(t) {
    return { id: t.id, kind: t.kind, red: Boolean(t.red), joker: Boolean(t.joker) };
  }

  window.MjTiles = {
    WILD_KIND,
    HAKU_KIND,
    HATSU_KIND,
    CHUN_KIND,
    YAOCHU_KINDS,
    YAOCHU_SET,
    GREEN_KINDS,
    WIND_KO,
    WIND_HAN,
    DRAGON_KO,
    DRAGON_HAN,
    SUIT_KO,
    SUIT_SHORT,
    SUIT_HAN,
    isWild,
    isNumberKind,
    isHonorKind,
    isWindKind,
    isDragonKind,
    getSuitIndex,
    getNumber,
    isTerminalKind,
    isYaochuKind,
    isSimpleKind,
    isEvenNumberKind,
    nextDoraKind,
    prevDoraKind,
    kindToLabel,
    kindToCode,
    tileLabel,
    createDeck136,
    createWildTile,
    shuffleArray,
    sortTiles,
    cloneTile,
  };
})();
