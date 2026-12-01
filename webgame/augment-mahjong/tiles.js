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

  // ---------- Crisp Authentic SVG Tile Face Generator (60x84 viewBox) ----------

  const MAN_KANJI = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const SVG_CACHE = new Map();

  function svgPip(cx, cy, r, color) {
    return `
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}"/>
      <circle cx="${cx}" cy="${cy}" r="${(r * 0.62).toFixed(1)}" fill="none" stroke="#fffdf7" stroke-width="${Math.max(1.2, r * 0.17).toFixed(1)}"/>
      <circle cx="${cx}" cy="${cy}" r="${(r * 0.27).toFixed(1)}" fill="#fffdf7"/>
    `;
  }

  function svgStick(cx, cy, h, color) {
    const w = 8.4;
    const x = (cx - w / 2).toFixed(1);
    const y = (cy - h / 2).toFixed(1);
    const midY = cy.toFixed(1);
    return `
      <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3.4" fill="${color}"/>
      <line x1="${(cx - w * 0.42).toFixed(1)}" y1="${midY}" x2="${(cx + w * 0.42).toFixed(1)}" y2="${midY}" stroke="#fffdf7" stroke-width="1.6"/>
      <line x1="${cx}" y1="${(cy - h * 0.34).toFixed(1)}" x2="${cx}" y2="${(cy - h * 0.1).toFixed(1)}" stroke="#fffdf7" stroke-width="1.4" stroke-linecap="round"/>
      <line x1="${cx}" y1="${(cy + h * 0.1).toFixed(1)}" x2="${cx}" y2="${(cy + h * 0.34).toFixed(1)}" stroke="#fffdf7" stroke-width="1.4" stroke-linecap="round"/>
    `;
  }

  function buildPinSvg(num, isRed) {
    const R = '#dc2626';
    const G = isRed ? R : '#15803d';
    const B = isRed ? R : '#1e3a8a';
    switch (num) {
      case 1:
        return `
          <circle cx="30" cy="42" r="21" fill="${B}"/>
          <circle cx="30" cy="42" r="16.5" fill="none" stroke="#fffdf7" stroke-width="2" stroke-dasharray="4 2.5"/>
          <circle cx="30" cy="42" r="12" fill="${G}"/>
          <circle cx="30" cy="42" r="6.8" fill="${R}" stroke="#fffdf7" stroke-width="1.6"/>
          <circle cx="30" cy="42" r="2.2" fill="#fffdf7"/>
        `;
      case 2:
        return svgPip(30, 23, 12.2, G) + svgPip(30, 61, 12.2, B);
      case 3:
        return svgPip(17, 19, 9.6, B) + svgPip(30, 42, 9.6, R) + svgPip(43, 65, 9.6, G);
      case 4:
        return svgPip(18, 22, 10.6, B) + svgPip(42, 22, 10.6, G) + svgPip(18, 62, 10.6, G) + svgPip(42, 62, 10.6, B);
      case 5:
        return (
          svgPip(16, 20, 9.2, B) +
          svgPip(44, 20, 9.2, G) +
          svgPip(30, 42, 9.6, R) +
          svgPip(16, 64, 9.2, G) +
          svgPip(44, 64, 9.2, B)
        );
      case 6:
        return (
          svgPip(18, 18, 8.8, G) +
          svgPip(42, 18, 8.8, G) +
          svgPip(18, 46, 8.8, R) +
          svgPip(42, 46, 8.8, R) +
          svgPip(18, 66, 8.8, R) +
          svgPip(42, 66, 8.8, R)
        );
      case 7:
        return (
          svgPip(14, 15, 7.8, G) +
          svgPip(30, 21, 7.8, G) +
          svgPip(46, 27, 7.8, G) +
          svgPip(18, 49, 8.2, R) +
          svgPip(42, 49, 8.2, R) +
          svgPip(18, 68, 8.2, R) +
          svgPip(42, 68, 8.2, R)
        );
      case 8:
        return (
          svgPip(18, 15, 7.9, B) + svgPip(42, 15, 7.9, B) +
          svgPip(18, 33, 7.9, B) + svgPip(42, 33, 7.9, B) +
          svgPip(18, 51, 7.9, B) + svgPip(42, 51, 7.9, B) +
          svgPip(18, 69, 7.9, B) + svgPip(42, 69, 7.9, B)
        );
      case 9:
        return (
          svgPip(13.5, 17, 7.6, G) + svgPip(30, 17, 7.6, G) + svgPip(46.5, 17, 7.6, G) +
          svgPip(13.5, 42, 7.6, R) + svgPip(30, 42, 7.6, R) + svgPip(46.5, 42, 7.6, R) +
          svgPip(13.5, 67, 7.6, B) + svgPip(30, 67, 7.6, B) + svgPip(46.5, 67, 7.6, B)
        );
      default:
        return '';
    }
  }

  function buildSouSvg(num, isRed) {
    const R = '#dc2626';
    const G = isRed ? R : '#15803d';
    const B = isRed ? R : '#1e3a8a';
    switch (num) {
      case 1:
        // Classic 1-Souzu stylized bird
        return `
          <ellipse cx="30" cy="49" rx="14" ry="17" fill="${G}"/>
          <path d="M16 48 C10 38, 14 26, 23 32 Z" fill="${B}"/>
          <path d="M44 48 C50 38, 46 26, 37 32 Z" fill="${B}"/>
          <circle cx="30" cy="24" r="9" fill="${G}"/>
          <path d="M27 15 L30 9 L33 15 Z" fill="${R}"/>
          <polygon points="37,22 45,25 37,28" fill="${R}"/>
          <circle cx="32" cy="23" r="2" fill="#fffdf7"/>
          <path d="M23 49 Q30 60 37 49" fill="none" stroke="${R}" stroke-width="3.2" stroke-linecap="round"/>
          <path d="M21 65 L17 75 M30 66 L30 76 M39 65 L43 75" stroke="${R}" stroke-width="3" stroke-linecap="round"/>
        `;
      case 2:
        return svgStick(30, 23, 28, B) + svgStick(30, 61, 28, G);
      case 3:
        return svgStick(30, 22, 26, G) + svgStick(18, 60, 26, G) + svgStick(42, 60, 26, G);
      case 4:
        return (
          svgStick(18, 23, 27, G) + svgStick(42, 23, 27, G) +
          svgStick(18, 61, 27, G) + svgStick(42, 61, 27, G)
        );
      case 5:
        return (
          svgStick(15, 22, 25, G) + svgStick(45, 22, 25, G) +
          svgStick(30, 42, 25, R) +
          svgStick(15, 62, 25, G) + svgStick(45, 62, 25, G)
        );
      case 6:
        return (
          svgStick(15, 23, 26, G) + svgStick(30, 23, 26, G) + svgStick(45, 23, 26, G) +
          svgStick(15, 61, 26, G) + svgStick(30, 61, 26, G) + svgStick(45, 61, 26, G)
        );
      case 7:
        return (
          svgStick(30, 15, 19, R) +
          svgStick(15, 42, 21, G) + svgStick(30, 42, 21, G) + svgStick(45, 42, 21, G) +
          svgStick(15, 67, 21, G) + svgStick(30, 67, 21, G) + svgStick(45, 67, 21, G)
        );
      case 8:
        return (
          svgStick(15, 22, 25, G) + svgStick(45, 22, 25, G) +
          svgStick(15, 62, 25, G) + svgStick(45, 62, 25, G) +
          `<g transform="rotate(28 24 23)">${svgStick(24, 23, 23, G)}</g>` +
          `<g transform="rotate(-28 36 23)">${svgStick(36, 23, 23, G)}</g>` +
          `<g transform="rotate(-28 24 61)">${svgStick(24, 61, 23, G)}</g>` +
          `<g transform="rotate(28 36 61)">${svgStick(36, 61, 23, G)}</g>`
        );
      case 9:
        return (
          svgStick(15, 17, 20, G) + svgStick(30, 17, 20, R) + svgStick(45, 17, 20, G) +
          svgStick(15, 42, 20, G) + svgStick(30, 42, 20, R) + svgStick(45, 42, 20, G) +
          svgStick(15, 67, 20, G) + svgStick(30, 67, 20, R) + svgStick(45, 67, 20, G)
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
      const topColor = isRed ? '#dc2626' : '#111827';
      inner = `
        <text x="30" y="34" text-anchor="middle" font-size="30" font-weight="900" font-family="serif" fill="${topColor}">${MAN_KANJI[kind]}</text>
        <text x="30" y="71" text-anchor="middle" font-size="31" font-weight="900" font-family="serif" fill="#b91c1c">萬</text>
      `;
    } else if (kind >= 9 && kind <= 17) {
      inner = buildPinSvg((kind - 9) + 1, isRed);
    } else if (kind >= 18 && kind <= 26) {
      inner = buildSouSvg((kind - 18) + 1, isRed);
    } else if (kind >= 27 && kind <= 30) {
      inner = `<text x="30" y="57" text-anchor="middle" font-size="44" font-weight="900" font-family="serif" fill="#111827">${WIND_HAN[kind - 27]}</text>`;
    } else if (kind === HAKU_KIND) {
      inner = `
        <rect x="11" y="12" width="38" height="60" rx="5" fill="none" stroke="#94a3b8" stroke-width="2.4"/>
        <rect x="16" y="17" width="28" height="50" rx="3" fill="none" stroke="#cbd5e1" stroke-width="1.2"/>
      `;
    } else if (kind === HATSU_KIND) {
      inner = `<text x="30" y="58" text-anchor="middle" font-size="45" font-weight="900" font-family="serif" fill="#15803d">發</text>`;
    } else if (kind === CHUN_KIND) {
      inner = `<text x="30" y="58" text-anchor="middle" font-size="45" font-weight="900" font-family="serif" fill="#dc2626">中</text>`;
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
