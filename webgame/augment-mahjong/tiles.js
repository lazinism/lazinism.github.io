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

  // ---------- Crisp Japanese Riichi SVG Tile Face Generator (60x84 viewBox) ----------

  const MAN_KANJI = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const SVG_CACHE = new Map();

  const INK_BLACK = '#141820';
  const INK_RED = '#c81e1e';
  const INK_GREEN = '#166534';

  function svgPip(cx, cy, r, color) {
    return `
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}"/>
      <circle cx="${cx}" cy="${cy}" r="${(r * 0.65).toFixed(1)}" fill="none" stroke="#fcfcfa" stroke-width="${Math.max(1.3, r * 0.16).toFixed(1)}"/>
      <circle cx="${cx}" cy="${cy}" r="${(r * 0.28).toFixed(1)}" fill="#fcfcfa"/>
      <circle cx="${cx}" cy="${cy}" r="${(r * 0.13).toFixed(1)}" fill="${color}"/>
    `;
  }

  function svgStick(cx, cy, h, color) {
    const w = 7.6;
    const x = (cx - w / 2).toFixed(1);
    const y = (cy - h / 2).toFixed(1);
    const midY = cy.toFixed(1);
    return `
      <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3.2" fill="${color}"/>
      <line x1="${(cx - w * 0.44).toFixed(1)}" y1="${midY}" x2="${(cx + w * 0.44).toFixed(1)}" y2="${midY}" stroke="#fcfcfa" stroke-width="1.8"/>
      <line x1="${cx}" y1="${(cy - h * 0.34).toFixed(1)}" x2="${cx}" y2="${(cy - h * 0.11).toFixed(1)}" stroke="#fcfcfa" stroke-width="1.35" stroke-linecap="round"/>
      <line x1="${cx}" y1="${(cy + h * 0.11).toFixed(1)}" x2="${cx}" y2="${(cy + h * 0.34).toFixed(1)}" stroke="#fcfcfa" stroke-width="1.35" stroke-linecap="round"/>
    `;
  }

  function buildPinSvg(num, isRed) {
    // Clean Japanese Riichi Pinzu: strictly Ink Black + Crimson Red
    const K = isRed ? INK_RED : INK_BLACK;
    const R = INK_RED;
    switch (num) {
      case 1:
        return `
          <circle cx="30" cy="43" r="20.5" fill="${K}"/>
          <circle cx="30" cy="43" r="16.2" fill="none" stroke="#fcfcfa" stroke-width="1.8" stroke-dasharray="3.5 2.4"/>
          <circle cx="30" cy="43" r="11.8" fill="${R}" stroke="#fcfcfa" stroke-width="1.6"/>
          <circle cx="30" cy="43" r="6.2" fill="none" stroke="#fcfcfa" stroke-width="1.5" stroke-dasharray="2.4 2"/>
          <circle cx="30" cy="43" r="2.2" fill="#fcfcfa"/>
        `;
      case 2:
        return svgPip(30, 24, 11.8, K) + svgPip(30, 62, 11.8, K);
      case 3:
        return svgPip(17, 20, 9.4, K) + svgPip(30, 43, 9.4, R) + svgPip(43, 66, 9.4, K);
      case 4:
        return svgPip(18, 24, 10.2, K) + svgPip(42, 24, 10.2, K) + svgPip(18, 62, 10.2, K) + svgPip(42, 62, 10.2, K);
      case 5:
        return (
          svgPip(16, 21, 9.0, K) +
          svgPip(44, 21, 9.0, K) +
          svgPip(30, 43, 9.3, R) +
          svgPip(16, 65, 9.0, K) +
          svgPip(44, 65, 9.0, K)
        );
      case 6:
        return (
          svgPip(18, 20, 8.6, K) +
          svgPip(42, 20, 8.6, K) +
          svgPip(18, 47, 8.6, R) +
          svgPip(42, 47, 8.6, R) +
          svgPip(18, 67, 8.6, R) +
          svgPip(42, 67, 8.6, R)
        );
      case 7:
        return (
          svgPip(14, 17, 7.6, K) +
          svgPip(30, 23, 7.6, K) +
          svgPip(46, 29, 7.6, K) +
          svgPip(18, 50, 8.0, R) +
          svgPip(42, 50, 8.0, R) +
          svgPip(18, 69, 8.0, R) +
          svgPip(42, 69, 8.0, R)
        );
      case 8:
        return (
          svgPip(18, 16, 7.7, K) + svgPip(42, 16, 7.7, K) +
          svgPip(18, 34, 7.7, K) + svgPip(42, 34, 7.7, K) +
          svgPip(18, 52, 7.7, K) + svgPip(42, 52, 7.7, K) +
          svgPip(18, 70, 7.7, K) + svgPip(42, 70, 7.7, K)
        );
      case 9:
        return (
          svgPip(14, 18, 7.5, K) + svgPip(30, 18, 7.5, K) + svgPip(46, 18, 7.5, K) +
          svgPip(14, 43, 7.5, R) + svgPip(30, 43, 7.5, R) + svgPip(46, 43, 7.5, R) +
          svgPip(14, 68, 7.5, K) + svgPip(30, 68, 7.5, K) + svgPip(46, 68, 7.5, K)
        );
      default:
        return '';
    }
  }

  function buildSouSvg(num, isRed) {
    // Clean Japanese Riichi Souzu: strictly Pine Green + Crimson Red accents
    const G = isRed ? INK_RED : INK_GREEN;
    const R = INK_RED;
    switch (num) {
      case 1:
        // Clean traditional 1-Souzu bird in pine green + red accents
        return `
          <ellipse cx="30" cy="49" rx="13.5" ry="16" fill="${G}"/>
          <path d="M17 48 C11 39, 15 28, 24 34 Z" fill="${G}"/>
          <path d="M43 48 C49 39, 45 28, 36 34 Z" fill="${G}"/>
          <circle cx="30" cy="25" r="8.2" fill="${G}"/>
          <path d="M27 16 L30 11 L33 16 Z" fill="${R}"/>
          <polygon points="36,23 44,25.5 36,28" fill="${R}"/>
          <circle cx="32" cy="24" r="1.8" fill="#fcfcfa"/>
          <path d="M22 47 Q30 58 38 47" fill="none" stroke="#fcfcfa" stroke-width="2.2" stroke-linecap="round"/>
          <circle cx="30" cy="49" r="3" fill="${R}"/>
          <path d="M22 65 L18 74 M30 66 L30 75 M38 65 L42 74" stroke="${R}" stroke-width="2.6" stroke-linecap="round"/>
        `;
      case 2:
        return svgStick(30, 24, 27, G) + svgStick(30, 62, 27, G);
      case 3:
        return svgStick(30, 23, 25, G) + svgStick(18, 61, 25, G) + svgStick(42, 61, 25, G);
      case 4:
        return (
          svgStick(18, 24, 26, G) + svgStick(42, 24, 26, G) +
          svgStick(18, 62, 26, G) + svgStick(42, 62, 26, G)
        );
      case 5:
        return (
          svgStick(15, 23, 24, G) + svgStick(45, 23, 24, G) +
          svgStick(30, 43, 24, R) +
          svgStick(15, 63, 24, G) + svgStick(45, 63, 24, G)
        );
      case 6:
        return (
          svgStick(15, 24, 25, G) + svgStick(30, 24, 25, G) + svgStick(45, 24, 25, G) +
          svgStick(15, 62, 25, G) + svgStick(30, 62, 25, G) + svgStick(45, 62, 25, G)
        );
      case 7:
        return (
          svgStick(30, 16, 19, R) +
          svgStick(15, 43, 20, G) + svgStick(30, 43, 20, G) + svgStick(45, 43, 20, G) +
          svgStick(15, 68, 20, G) + svgStick(30, 68, 20, G) + svgStick(45, 68, 20, G)
        );
      case 8:
        return (
          svgStick(15, 23, 24, G) + svgStick(45, 23, 24, G) +
          svgStick(15, 63, 24, G) + svgStick(45, 63, 24, G) +
          `<g transform="rotate(28 24 24)">${svgStick(24, 24, 22, G)}</g>` +
          `<g transform="rotate(-28 36 24)">${svgStick(36, 24, 22, G)}</g>` +
          `<g transform="rotate(-28 24 62)">${svgStick(24, 62, 22, G)}</g>` +
          `<g transform="rotate(28 36 62)">${svgStick(36, 62, 22, G)}</g>`
        );
      case 9:
        return (
          svgStick(15, 18, 19, G) + svgStick(30, 18, 19, R) + svgStick(45, 18, 19, G) +
          svgStick(15, 43, 19, G) + svgStick(30, 43, 19, R) + svgStick(45, 43, 19, G) +
          svgStick(15, 68, 19, G) + svgStick(30, 68, 19, R) + svgStick(45, 68, 19, G)
        );
      default:
        return '';
    }
  }

  function renderTileSvg(kind, isRed = false) {
    const key = `${kind}:${isRed ? 1 : 0}`;
    if (SVG_CACHE.has(key)) return SVG_CACHE.get(key);

    let inner = '';
    if (kind === WILD_KIND) {
      inner = `
        <polygon points="30,11 36,28 54,28 40,39 45,56 30,45 15,56 20,39 6,28 24,28" fill="#fef08a" stroke="#7c2d12" stroke-width="2.2" stroke-linejoin="round"/>
        <text x="30" y="75" text-anchor="middle" font-size="13" font-weight="900" fill="#1e1b4b">JOKER</text>
      `;
    } else if (kind >= 0 && kind <= 8) {
      const topColor = isRed ? INK_RED : INK_BLACK;
      inner = `
        <text x="30" y="36" text-anchor="middle" font-size="30" font-weight="900" font-family="serif" fill="${topColor}">${MAN_KANJI[kind]}</text>
        <text x="30" y="72" text-anchor="middle" font-size="31" font-weight="900" font-family="serif" fill="${INK_RED}">萬</text>
      `;
    } else if (kind >= 9 && kind <= 17) {
      inner = buildPinSvg((kind - 9) + 1, isRed);
    } else if (kind >= 18 && kind <= 26) {
      inner = buildSouSvg((kind - 18) + 1, isRed);
    } else if (kind >= 27 && kind <= 30) {
      inner = `<text x="30" y="58" text-anchor="middle" font-size="45" font-weight="900" font-family="serif" fill="${INK_BLACK}">${WIND_HAN[kind - 27]}</text>`;
    } else if (kind === HAKU_KIND) {
      // Classic blank pure white Haku tile (AMOS Japanese style)
      inner = '';
    } else if (kind === HATSU_KIND) {
      inner = `<text x="30" y="59" text-anchor="middle" font-size="46" font-weight="900" font-family="serif" fill="${INK_GREEN}">發</text>`;
    } else if (kind === CHUN_KIND) {
      inner = `<text x="30" y="59" text-anchor="middle" font-size="46" font-weight="900" font-family="serif" fill="${INK_RED}">中</text>`;
    }

    const svg = `<svg class="tile-svg" viewBox="0 0 60 84" aria-hidden="true">${inner}</svg>`;
    SVG_CACHE.set(key, svg);
    return svg;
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
    renderTileSvg,
  };
})();
