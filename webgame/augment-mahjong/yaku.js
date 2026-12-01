(() => {
  'use strict';

  const T = window.MjTiles;
  const H = window.MjHand;
  const A = window.MjAugments;

  function ceil100(n) {
    return Math.ceil(n / 100) * 100;
  }

  function ceil10(n) {
    return Math.ceil(n / 10) * 10;
  }

  function computeBasePoints(han, fu, isYakuman, yakumanCount, hasSkyrocket, opts = {}) {
    const kazoeLimit = opts.kazoeLimit || 13;
    const yakumanScale = opts.yakumanScale || 1;
    let stdBasic = 0;
    let tierLabel = '';

    if (isYakuman) {
      const totalMult = Math.max(1, yakumanCount) * yakumanScale;
      stdBasic = Math.round(8000 * totalMult);
      tierLabel = totalMult > 1 ? `${totalMult}배 역만` : '역만';
    } else if (han >= kazoeLimit) {
      const totalMult = yakumanScale;
      stdBasic = Math.round(8000 * totalMult);
      const prefix = kazoeLimit < 13 ? `헤아림 역만(${kazoeLimit}판↓)` : '헤아림 역만';
      tierLabel = totalMult > 1 ? `${prefix} ×${totalMult}` : prefix;
    } else if (han >= 11) {
      stdBasic = 6000;
      tierLabel = '삼배만';
    } else if (han >= 8) {
      stdBasic = 4000;
      tierLabel = '배만';
    } else if (han >= 6) {
      stdBasic = 3000;
      tierLabel = '하네만';
    } else if (han === 5) {
      stdBasic = 2000;
      tierLabel = '만관';
    } else {
      const raw = fu * Math.pow(2, 2 + han);
      if (raw >= 2000) {
        stdBasic = 2000;
        tierLabel = '만관';
      } else {
        stdBasic = raw;
        tierLabel = `${han}판 ${fu}부`;
      }
    }

    if (hasSkyrocket) {
      const isAnyYakuman = isYakuman || han >= kazoeLimit;
      const totalMult = isYakuman ? Math.max(1, yakumanCount) * yakumanScale : (han >= kazoeLimit ? yakumanScale : 1);
      const effHan = isAnyYakuman ? Math.max(Math.round(13 * totalMult), han) : han;
      const sky = fu * Math.pow(2, 2 + Math.min(effHan, 18));
      if (sky > stdBasic) {
        return { basic: sky, tierLabel: `청천벽력 (${effHan}판 ${fu}부)` };
      }
    }
    return { basic: stdBasic, tierLabel };
  }

  function formatPayments(basic, isDealer, isTsumo, honba, activeOpponentsCount = 3) {
    // Returns total gain (excluding riichi sticks) and breakdown
    if (!isTsumo) {
      const baseRon = ceil100(basic * (isDealer ? 6 : 4));
      const total = baseRon + honba * 300;
      return { totalGain: total, ronPay: total, tsumoEachDealer: 0, tsumoEachNonDealer: 0 };
    }
    if (isDealer) {
      const each = ceil100(basic * 2) + honba * 100;
      const total = each * 3;
      return { totalGain: total, ronPay: 0, tsumoEachDealer: each, tsumoEachNonDealer: each, baseTotalTsumo: total };
    }
    const dealerPay = ceil100(basic * 2) + honba * 100;
    const nonDealerPay = ceil100(basic * 1) + honba * 100;
    const total = dealerPay + nonDealerPay * 2;
    return {
      totalGain: total,
      ronPay: 0,
      tsumoEachDealer: dealerPay,
      tsumoEachNonDealer: nonDealerPay,
      baseTotalTsumo: total,
    };
  }

  function isYakuhaiKind(kind, seatWindKind, roundWindKind) {
    if (kind >= 31 && kind <= 33) return true;
    return kind === seatWindKind || kind === roundWindKind;
  }

  function yakuhaiHanCount(kind, seatWindKind, roundWindKind) {
    if (kind >= 31 && kind <= 33) return 1;
    let h = 0;
    if (kind === seatWindKind) h++;
    if (kind === roundWindKind) h++;
    return h;
  }

  function getWaitCandidates(decomp, winKind, isTsumo) {
    if (decomp.shape !== 'standard') {
      return [{ waitType: decomp.shape, waitMeldIdx: -1 }];
    }
    const candidates = [];
    // If winKind is WILD_KIND (rare edge), allow any wait
    const matchAny = winKind === T.WILD_KIND;

    if (matchAny || decomp.pair === winKind) {
      candidates.push({ waitType: 'tanki', waitMeldIdx: -1 });
    }
    decomp.closedMelds.forEach((m, idx) => {
      if (m.type === 'koutsu') {
        if (matchAny || m.tiles[0] === winKind) {
          candidates.push({ waitType: 'shanpon', waitMeldIdx: idx });
        }
      } else if (m.type === 'shuntsu') {
        const a = m.tiles[0];
        const b = m.tiles[1];
        const c = m.tiles[2];
        if (matchAny || a === winKind || b === winKind || c === winKind) {
          let wt = 'ryanmen';
          if (winKind === b) {
            wt = 'kanchan';
          } else if ((a % 9 === 0 && winKind === c) || (a % 9 === 6 && winKind === a)) {
            wt = 'penchan';
          } else {
            wt = 'ryanmen';
          }
          candidates.push({ waitType: wt, waitMeldIdx: idx });
        }
      }
    });

    // If Half-Joker Haku was drawn as winTile and acted as a suited tile
    if (candidates.length === 0) {
      candidates.push({ waitType: 'tanki', waitMeldIdx: -1 });
    }
    return candidates;
  }

  function countDoraInTiles(resolvedKinds, realTiles, melds, ctx) {
    const {
      player,
      doraIndicators = [],
      uraIndicators = [],
    } = ctx;
    const items = [];

    const allKinds = [...resolvedKinds];
    melds.forEach((m) => {
      m.tiles.forEach((t) => allKinds.push(t.kind));
    });

    // 1. Front Dora
    const frontTargets = doraIndicators.map((d) => T.nextDoraKind(d.kind));
    let frontDora = 0;
    for (const k of allKinds) {
      for (const target of frontTargets) {
        if (k === target) frontDora++;
      }
    }
    if (frontDora > 0) items.push({ name: '도라', han: frontDora, isDora: true });

    // 2. Ura Dora (Riichi or Open Riichi)
    let uraDora = 0;
    if (player.riichi || player.openRiichi) {
      const extraUra = A.hasAugment(player, 'silver_ura_blessing') ? 1 : 0;
      const uraLimit = Math.min(uraIndicators.length, doraIndicators.length + extraUra);
      const uraTargets = uraIndicators.slice(0, uraLimit).map((u) => T.nextDoraKind(u.kind));
      for (const k of allKinds) {
        for (const target of uraTargets) {
          if (k === target) uraDora++;
        }
      }
      if (uraDora > 0) {
        items.push({
          name: extraUra > 0 ? '뒷도라 (축복 적용)' : '뒷도라',
          han: uraDora,
          isDora: true,
        });
      }
    }

    // 3. Aka Dora (Red 5) + Aka Hunter
    let akaCount = 0;
    realTiles.forEach((t) => {
      if (t.red) akaCount++;
    });
    melds.forEach((m) => {
      m.tiles.forEach((t) => {
        if (t.red) akaCount++;
      });
    });
    if (akaCount > 0) {
      items.push({ name: '적도라', han: akaCount, isDora: true });
      if (A.hasAugment(player, 'silver_aka_hunter')) {
        items.push({ name: '증강: 적도라 사냥꾼', han: akaCount * 2, isDora: true, isAugment: true });
      }
    }

    // 4. Reverse Dora (gold_reverse_dora)
    if (A.hasAugment(player, 'gold_reverse_dora')) {
      const revTargets = doraIndicators.map((d) => T.prevDoraKind(d.kind));
      let revCount = 0;
      for (const k of allKinds) {
        for (const target of revTargets) {
          if (k === target) revCount++;
        }
      }
      if (revCount > 0) {
        items.push({ name: '증강: 역도라 개방', han: revCount, isDora: true, isAugment: true });
      }
    }

    // 5. All Terminals & 5s Dora (prism_all_terminals_dora)
    if (A.hasAugment(player, 'prism_all_terminals_dora')) {
      let term5Count = 0;
      for (const k of allKinds) {
        if (T.isNumberKind(k)) {
          const n = T.getNumber(k);
          if (n === 1 || n === 5 || n === 9) term5Count++;
        }
      }
      if (term5Count > 0) {
        items.push({ name: '증강: 올 노두 도라', han: term5Count, isDora: true, isAugment: true });
      }
    }

    return items;
  }

  function scoreSingleCandidate(decomp, waitInfo, handTiles14, ctx) {
    const {
      melds = [],
      isTsumo,
      seatWindKind,
      roundWindKind,
      player,
      table = {},
    } = ctx;

    const isMenzen = melds.every((m) => m.type === 'ankan');
    const isDealer = seatWindKind === 27;
    const honba = table.honba || 0;

    // Gather all resolved tile kinds across closed hand + melds
    let resolvedClosedKinds = [];
    if (decomp.shape === 'standard') {
      resolvedClosedKinds = [decomp.pair, decomp.pair];
      decomp.closedMelds.forEach((m) => {
        resolvedClosedKinds.push(...m.tiles);
      });
    } else if (decomp.shape === 'chiitoi') {
      decomp.pairs.forEach((p) => {
        resolvedClosedKinds.push(p, p);
      });
    } else if (decomp.shape === 'kokushi') {
      resolvedClosedKinds = [...decomp.tiles];
    }

    const allKinds = [...resolvedClosedKinds];
    melds.forEach((m) => {
      m.tiles.forEach((t) => allKinds.push(t.kind));
    });

    const yakuList = [];
    const yakumanList = [];
    let hasRealYaku = false;

    const addYaku = (name, han, opts = {}) => {
      if (han <= 0) return;
      yakuList.push({ name, han, ...opts });
      if (!opts.isDora) hasRealYaku = true;
    };

    const addYakuman = (name, mult = 1, opts = {}) => {
      yakumanList.push({ name, han: 13 * mult, mult, isYakuman: true, ...opts });
      hasRealYaku = true;
    };

    // ===== YAKUMAN CHECKS =====
    if (table.isFirstTurnUninterrupted && isTsumo && isMenzen) {
      if (isDealer) addYakuman('천화');
      else addYakuman('지화');
    }

    if (player.openRiichi && !isTsumo) {
      addYakuman('오픈 리치 방총 (역만)', 1, { isAugment: true });
    }

    if (decomp.shape === 'kokushi' && !decomp.mini) {
      addYakuman('국사무쌍');
    }

    if (decomp.shape === 'standard') {
      // Build unified meld list
      const allMelds = [
        ...decomp.closedMelds.map((m, idx) => {
          const openedByRon = !isTsumo && m.type === 'koutsu' && idx === waitInfo.waitMeldIdx;
          return {
            type: m.type,
            tiles: m.tiles,
            closed: !openedByRon,
            isKan: false,
          };
        }),
        ...melds.map((m) => ({
          type: (m.type === 'chii') ? 'shuntsu' : 'koutsu',
          tiles: m.tiles.map((t) => t.kind),
          closed: m.type === 'ankan',
          isKan: m.type === 'daiminkan' || m.type === 'ankan' || m.type === 'kakan',
        })),
      ];

      const allTriplets = allMelds.filter((m) => m.type === 'koutsu');
      const closedTriplets = allTriplets.filter((m) => m.closed);
      if (closedTriplets.length === 4) {
        addYakuman(waitInfo.waitType === 'tanki' ? '스안커 단기' : '스안커', 1);
      } else if (allTriplets.length === 4 && A.hasAugment(player, 'gold_open_suuankou')) {
        addYakuman(waitInfo.waitType === 'tanki' ? '스안커 단기 (해방)' : '스안커 (해방)', 1, { isAugment: true });
      }

      const dragonTrips = [31, 32, 33].filter((dk) =>
        allMelds.some((m) => m.type === 'koutsu' && m.tiles[0] === dk)
      );
      if (dragonTrips.length === 3) {
        addYakuman('대삼원');
      } else if (dragonTrips.length === 2 && T.isDragonKind(decomp.pair) && A.hasAugment(player, 'gold_yakuman_promotion')) {
        addYakuman('대삼원 (준역만 승격)', 1, { isAugment: true });
      }

      const windTrips = [27, 28, 29, 30].filter((wk) =>
        allMelds.some((m) => m.type === 'koutsu' && m.tiles[0] === wk)
      );
      if (windTrips.length === 4) {
        addYakuman('대사희', 1);
      } else if (windTrips.length === 3 && T.isWindKind(decomp.pair)) {
        addYakuman('소사희');
      }

      const kanMeldsCount = allMelds.filter((m) => m.isKan).length;
      if (kanMeldsCount === 4) {
        addYakuman('스칸쯔');
      } else if (kanMeldsCount === 3 && A.hasAugment(player, 'gold_yakuman_promotion')) {
        addYakuman('스칸쯔 (준역만 승격)', 1, { isAugment: true });
      }

      // Churen Poutou
      if (isMenzen) {
        const s0 = T.getSuitIndex(allKinds[0]);
        if (s0 <= 2 && allKinds.every((k) => T.getSuitIndex(k) === s0)) {
          const c9 = new Array(9).fill(0);
          allKinds.forEach((k) => c9[k % 9]++);
          if (c9[0] >= 3 && c9[8] >= 3 && c9.slice(1, 8).every((v) => v >= 1)) {
            addYakuman('구련보등');
          }
        }
      }
    }

    // Tile-based Yakuman (valid for standard & chiitoi where applicable)
    if (decomp.shape !== 'kokushi') {
      const allHonor = allKinds.every((k) => T.isHonorKind(k));
      const allTerminal = allKinds.every((k) => T.isTerminalKind(k));
      if (allHonor) addYakuman('자일색');
      if (allTerminal) addYakuman('청노두');
      if (!allHonor && !allTerminal && allKinds.every((k) => T.isYaochuKind(k)) && A.hasAugment(player, 'gold_yakuman_promotion')) {
        addYakuman('청노두 (준역만 승격)', 1, { isAugment: true });
      }
      if (allKinds.every((k) => T.GREEN_KINDS.has(k))) addYakuman('녹일색');
    }

    // ===== STANDARD & AUGMENT YAKU =====
    // 1. Situational Yaku
    if (player.openRiichi) {
      addYaku(player.doubleRiichi ? '더블 오픈 리치' : '오픈 리치', player.doubleRiichi ? 3 : 2, { isAugment: true });
    } else if (player.riichi) {
      if (player.doubleRiichi) addYaku('더블 리치', 2);
      else addYaku('리치', 1);
    }

    if ((player.riichi || player.openRiichi) && player.ippatsuTurnsLeft > 0) {
      addYaku(
        A.hasAugment(player, 'gold_ippatsu_ext') ? '일발 (연장권)' : '일발',
        1
      );
    }

    if (isMenzen && isTsumo) {
      addYaku('멘젠쯔모', 1);
    }

    if (table.isRinshan && isTsumo) {
      addYaku('영상개화', 1);
      if (A.hasAugment(player, 'gold_kan_frenzy')) {
        addYaku('증강: 깡 폭주 (영상개화)', 3, { isAugment: true });
      }
    }

    if (table.isHaitei && isTsumo) addYaku('해저로월', 1);
    if (table.isHoutei && !isTsumo) addYaku('하저로어', 1);
    if (table.isChankan && !isTsumo) addYaku('창깡', 1);

    // Augment Situational Yaku
    if ((player.riichi || player.openRiichi) && player.riichiTurn <= 6 && A.hasAugment(player, 'silver_early_riichi')) {
      addYaku('증강: 초고속 선제', 1, { isAugment: true });
    }
    if (!isMenzen && A.hasAugment(player, 'silver_speed_meld')) {
      addYaku('증강: 속공의 맛', 1, { isAugment: true });
    }
    if (isMenzen && !player.riichi && !player.openRiichi && A.hasAugment(player, 'gold_dama_master')) {
      addYaku('증강: 다마 마스터', 2, { isAugment: true });
    }
    if ((table.remainingWall ?? 99) <= 16 && A.hasAugment(player, 'gold_twilight_win')) {
      addYaku('증강: 황혼 화료', 2, { isAugment: true });
    }

    // 2. Shape-specific Yaku
    let fu = 30;

    if (decomp.shape === 'kokushi' && decomp.mini) {
      addYaku('증강: 소국사무쌍', 6, { isAugment: true });
      fu = 30;
    } else if (decomp.shape === 'chiitoi') {
      const hasChiitoiMaster = A.hasAugment(player, 'gold_chiitoi_master');
      addYaku(hasChiitoiMaster ? '치또이츠 (장인)' : '치또이츠', hasChiitoiMaster ? 4 : 2, {
        isAugment: hasChiitoiMaster,
      });
      fu = 25;
      // Honroutou / Tanyao / Honitsu / Chinitsu / Five Elements / Even Heaven check below!
    } else if (decomp.shape === 'standard') {
      const allMelds = [
        ...decomp.closedMelds.map((m, idx) => {
          const openedByRon = !isTsumo && m.type === 'koutsu' && idx === waitInfo.waitMeldIdx;
          return {
            type: m.type,
            tiles: m.tiles,
            closed: !openedByRon,
            isKan: false,
          };
        }),
        ...melds.map((m) => ({
          type: (m.type === 'chii') ? 'shuntsu' : 'koutsu',
          tiles: m.tiles.map((t) => t.kind),
          closed: m.type === 'ankan',
          isKan: m.type === 'daiminkan' || m.type === 'ankan' || m.type === 'kakan',
        })),
      ];

      const sequences = allMelds.filter((m) => m.type === 'shuntsu');
      const triplets = allMelds.filter((m) => m.type === 'koutsu');

      // Pinfu / Open Pinfu
      const isPinfuShape =
        sequences.length === 4 &&
        !isYakuhaiKind(decomp.pair, seatWindKind, roundWindKind) &&
        waitInfo.waitType === 'ryanmen';

      if (isPinfuShape) {
        if (isMenzen) {
          addYaku('핑후', 1);
        } else if (A.hasAugment(player, 'gold_open_pinfu')) {
          addYaku('증강: 오픈 핑후', 1, { isAugment: true });
        }
      }

      // Iipeikou & Ryanpeikou (Menzen only)
      if (isMenzen && sequences.length >= 2) {
        const seqFreq = new Map();
        sequences.forEach((s) => {
          const k = s.tiles[0];
          seqFreq.set(k, (seqFreq.get(k) || 0) + 1);
        });
        let pairSeqCount = 0;
        seqFreq.forEach((cnt) => {
          pairSeqCount += Math.floor(cnt / 2);
        });
        if (pairSeqCount >= 2) {
          addYaku('량페코', 3);
        } else if (pairSeqCount === 1) {
          addYaku('이페코', 1);
        }
      }

      // Yakuhai
      let yakuhaiMeldsCount = 0;
      triplets.forEach((t) => {
        const k = t.tiles[0];
        if (k === 31) {
          addYaku('역패 (백)', 1);
          yakuhaiMeldsCount++;
        } else if (k === 32) {
          addYaku('역패 (발)', 1);
          yakuhaiMeldsCount++;
        } else if (k === 33) {
          addYaku('역패 (중)', 1);
          yakuhaiMeldsCount++;
        } else {
          if (k === seatWindKind) addYaku(`자풍패 (${T.WIND_KO[k - 27]})`, 1);
          if (k === roundWindKind) addYaku(`장풍패 (${T.WIND_KO[k - 27]})`, 1);
          if (k === seatWindKind || k === roundWindKind) yakuhaiMeldsCount++;
        }
      });

      if (yakuhaiMeldsCount > 0 && A.hasAugment(player, 'silver_honor_lover') && !player.usedHonorLoverBonus) {
        addYaku('증강: 자패 애호가 (첫 역패)', 1, { isAugment: true });
      }

      // Toitoi
      if (triplets.length === 4) {
        addYaku('또이또이', 2);
      }

      // Sanankou
      const closedTripCount = triplets.filter((m) => m.closed).length;
      if (closedTripCount === 3) {
        addYaku('산안커', 2);
      }

      // Sankantsu
      if (allMelds.filter((m) => m.isKan).length === 3) {
        addYaku('산칸쯔', 2);
      }

      // Shousangen
      const dragonTripCount = [31, 32, 33].filter((dk) =>
        triplets.some((m) => m.tiles[0] === dk)
      ).length;
      if (dragonTripCount === 2 && T.isDragonKind(decomp.pair)) {
        addYaku('소삼원', 2);
      }

      // Sanshoku Doujun (3-suit same sequence)
      if (sequences.length >= 3) {
        const byNum = new Map();
        sequences.forEach((s) => {
          const n = s.tiles[0] % 9;
          const suit = T.getSuitIndex(s.tiles[0]);
          if (!byNum.has(n)) byNum.set(n, new Set());
          byNum.get(n).add(suit);
        });
        for (const suits of byNum.values()) {
          if (suits.size === 3) {
            addYaku('삼색동순', isMenzen ? 2 : 1);
            break;
          }
        }
      }

      // Sanshoku Doukou (3-suit same triplet)
      if (triplets.length >= 3) {
        const byNum = new Map();
        triplets.forEach((t) => {
          const k = t.tiles[0];
          if (k <= 26) {
            const n = k % 9;
            const suit = T.getSuitIndex(k);
            if (!byNum.has(n)) byNum.set(n, new Set());
            byNum.get(n).add(suit);
          }
        });
        for (const suits of byNum.values()) {
          if (suits.size === 3) {
            addYaku('삼색동각', 2);
            break;
          }
        }
      }

      // Ittsu (same-suit 123+456+789)
      if (sequences.length >= 3) {
        for (let s = 0; s < 3; s++) {
          const base = s * 9;
          const has123 = sequences.some((m) => m.tiles[0] === base);
          const has456 = sequences.some((m) => m.tiles[0] === base + 3);
          const has789 = sequences.some((m) => m.tiles[0] === base + 6);
          if (has123 && has456 && has789) {
            addYaku('일기통관', isMenzen ? 2 : 1);
            break;
          }
        }
      }

      // Augment: Mixed Ittsu (different suits 123 / 456 / 789)
      if (A.hasAugment(player, 'gold_mixed_ittsu') && sequences.length >= 3) {
        const s123 = new Set(sequences.filter((m) => m.tiles[0] % 9 === 0).map((m) => T.getSuitIndex(m.tiles[0])));
        const s456 = new Set(sequences.filter((m) => m.tiles[0] % 9 === 3).map((m) => T.getSuitIndex(m.tiles[0])));
        const s789 = new Set(sequences.filter((m) => m.tiles[0] % 9 === 6).map((m) => T.getSuitIndex(m.tiles[0])));
        let foundMixed = false;
        for (const a of s123) {
          for (const b of s456) {
            for (const c of s789) {
              if (a !== b && b !== c && a !== c) foundMixed = true;
            }
          }
        }
        if (foundMixed) {
          addYaku('증강: 혼일기통관', 2, { isAugment: true });
        }
      }

      // Chanta / Junchan (requires at least 1 sequence, otherwise Honroutou)
      if (sequences.length > 0) {
        const pairHasYaochu = T.isYaochuKind(decomp.pair);
        const allMeldsHaveYaochu = allMelds.every((m) => m.tiles.some((k) => T.isYaochuKind(k)));
        if (pairHasYaochu && allMeldsHaveYaochu) {
          const hasHonor = allKinds.some((k) => T.isHonorKind(k));
          if (!hasHonor) {
            addYaku('준찬타', isMenzen ? 3 : 2);
          } else {
            addYaku('찬타', isMenzen ? 2 : 1);
          }
        }
      }

      // ----- FU CALCULATION (Standard Hand) -----
      if (isPinfuShape && isMenzen && isTsumo) {
        fu = 20;
      } else if (isPinfuShape && !isMenzen) {
        fu = 30;
      } else {
        let rawFu = 20;
        if (isMenzen && !isTsumo) rawFu += 10;
        if (isTsumo) rawFu += 2;
        if (waitInfo.waitType === 'kanchan' || waitInfo.waitType === 'penchan' || waitInfo.waitType === 'tanki') {
          rawFu += 2;
        }
        // Pair yakuhai (2 fu, double wind 4 fu)
        rawFu += yakuhaiHanCount(decomp.pair, seatWindKind, roundWindKind) * 2;
        // Triplets & Kans
        allMelds.forEach((m) => {
          if (m.type === 'koutsu') {
            const isYaochu = T.isYaochuKind(m.tiles[0]);
            let base = m.closed ? 4 : 2;
            if (m.isKan) base *= 4;
            if (isYaochu) base *= 2;
            rawFu += base;
          }
        });
        if (rawFu === 20 && !isMenzen) rawFu = 30; // minimum open hand 30 fu
        if (A.hasAugment(player, 'silver_honor_lover')) {
          rawFu += yakuhaiMeldsCount * 10;
        }
        fu = rawFu;
      }
    }

    // 3. Tile-set Yaku (Standard & Chiitoi)
    if (decomp.shape !== 'kokushi') {
      if (allKinds.every((k) => T.isSimpleKind(k))) {
        addYaku('탕야오', 1);
      }

      if (allKinds.every((k) => T.isYaochuKind(k))) {
        const hasTerminal = allKinds.some((k) => T.isTerminalKind(k));
        const hasHonor = allKinds.some((k) => T.isHonorKind(k));
        if (hasTerminal && hasHonor) {
          addYaku('혼노두', 2);
        }
      }

      // Honitsu / Chinitsu
      const suitSet = new Set();
      let hasHonor = false;
      allKinds.forEach((k) => {
        if (T.isHonorKind(k)) hasHonor = true;
        else if (T.isNumberKind(k)) suitSet.add(T.getSuitIndex(k));
      });
      if (suitSet.size === 1) {
        if (hasHonor) {
          addYaku('혼일색', isMenzen ? 3 : 2);
        } else {
          addYaku('청일색', isMenzen ? 6 : 5);
        }
      }

      // Augment: Five Elements (오문재)
      if (A.hasAugment(player, 'gold_five_elements')) {
        const hasM = allKinds.some((k) => k >= 0 && k <= 8);
        const hasP = allKinds.some((k) => k >= 9 && k <= 17);
        const hasS = allKinds.some((k) => k >= 18 && k <= 26);
        const hasW = allKinds.some((k) => T.isWindKind(k));
        const hasD = allKinds.some((k) => T.isDragonKind(k));
        if (hasM && hasP && hasS && hasW && hasD) {
          addYaku('증강: 오문재', 3, { isAugment: true });
        }
      }

      // Augment: Even Heaven (짝수 천국)
      if (A.hasAugment(player, 'gold_even_heaven')) {
        if (allKinds.every((k) => T.isEvenNumberKind(k))) {
          addYaku('증강: 짝수 천국', 3, { isAugment: true });
        }
      }
    }

    // Augment: Fu Boost (+20 fu before rounding)
    if (A.hasAugment(player, 'silver_fu_boost')) {
      fu += 20;
    }
    const finalFu = (decomp.shape === 'chiitoi' && !A.hasAugment(player, 'silver_fu_boost'))
      ? 25
      : ceil10(fu);

    // Must have at least 1 real Yaku!
    if (!hasRealYaku) {
      return { valid: false, reason: '역 없음 (도라만으로는 화료 불가)' };
    }

    // Augment: Yakuman Overload (+2 han per non-dora yaku)
    if (A.hasAugment(player, 'prism_yakuman_overload')) {
      const nonDoraCount = yakuList.filter((y) => !y.isDora).length;
      if (nonDoraCount > 0) {
        yakuList.push({
          name: `증강: 역만 오버드라이브 (${nonDoraCount}역)`,
          han: nonDoraCount * 2,
          isAugment: true,
        });
      }
    }

    // Dora (counted only after confirming real yaku)
    const doraItems = countDoraInTiles(resolvedClosedKinds, handTiles14, melds, ctx);
    doraItems.forEach((d) => yakuList.push(d));

    const isYakuman = yakumanList.length > 0;
    const yakumanCount = yakumanList.reduce((acc, y) => acc + (y.mult || 1), 0);

    const rawHan = yakuList.reduce((acc, y) => acc + y.han, 0);
    let finalHan = isYakuman ? 13 * yakumanCount : rawHan;

    // Augment: Han x1.5 All-In (prism_han_all_in)
    let allInBlocked = false;
    if (A.hasAugment(player, 'prism_han_all_in')) {
      if (!isYakuman) {
        finalHan = Math.ceil(rawHan * 1.5);
        if (finalHan < 3) {
          allInBlocked = true;
        }
      }
    }

    if (allInBlocked) {
      return { valid: false, reason: '판수 1.5배 올인: 3판 미만 화료 불가' };
    }

    const kazoeLimit = A.hasAugment(player, 'silver_kazoe_discount') ? 10 : 13;
    let yakumanScale = 1;
    if (A.hasAugment(player, 'prism_yakuman_overload')) yakumanScale *= 2;
    if (A.hasAugment(player, 'prism_yakuman_starter')) yakumanScale *= 1.5;

    const hasSkyrocket = A.hasAugment(player, 'prism_skyrocket');
    const { basic, tierLabel } = computeBasePoints(finalHan, finalFu, isYakuman, yakumanCount, hasSkyrocket, {
      kazoeLimit,
      yakumanScale,
    });
    const payments = formatPayments(basic, isDealer, isTsumo, honba);

    return {
      valid: true,
      isYakuman: isYakuman || finalHan >= kazoeLimit,
      yakumanCount,
      rawHan,
      han: finalHan,
      fu: finalFu,
      basic,
      tierLabel,
      totalGain: payments.totalGain,
      payments,
      yakuList: isYakuman ? yakumanList : yakuList,
      allYakuIncludingDora: isYakuman ? yakumanList : yakuList,
      resolvedClosedKinds,
      decompShape: decomp.shape,
      usedHonorLover: yakuList.some((y) => y.name.includes('자패 애호가')),
    };
  }

  function evaluate13PlusWin(handTiles14, ctx) {
    const { melds = [], winTile, player, doraIndicators = [], seatWindKind, roundWindKind } = ctx;
    const opts = {
      halfJoker: A.hasAugment(player, 'gold_half_joker'),
      chiitoiMaster: A.hasAugment(player, 'gold_chiitoi_master'),
      miniKokushi: A.hasAugment(player, 'prism_mini_kokushi'),
      doraKinds: doraIndicators.map((d) => T.nextDoraKind(d.kind)),
      seatWindKind,
      roundWindKind,
    };

    const decomps = H.enumerateDecompositions(handTiles14, melds.length, opts);
    if (decomps.length === 0) return null;

    let best = null;
    let blockedReason = null;

    for (const d of decomps) {
      const waitCandidates = getWaitCandidates(d, winTile.kind, ctx.isTsumo);
      for (const wc of waitCandidates) {
        const res = scoreSingleCandidate(d, wc, handTiles14, ctx);
        if (!res.valid) {
          if (!blockedReason) blockedReason = res.reason;
          continue;
        }
        if (
          !best ||
          res.totalGain > best.totalGain ||
          (res.totalGain === best.totalGain && res.han > best.han)
        ) {
          best = res;
        }
      }
    }

    if (!best && blockedReason) {
      return { valid: false, reason: blockedReason };
    }
    return best;
  }

  function evaluateWin(ctx) {
    const { handTiles, winTile, player, melds = [], isTsumo } = ctx;
    const hasHand14 = A.hasAugment(player, 'prism_hand_14');
    const expected13Plus1 = 14 - 3 * melds.length;

    // Standard 13-tile hand (+1 winTile = 14 - 3*melds)
    if (!hasHand14 || handTiles.length <= expected13Plus1) {
      const res = evaluate13PlusWin(handTiles, ctx);
      if (res && res.valid) {
        res.winningTiles14 = handTiles;
        res.droppedTile = null;
      }
      return res;
    }

    // 14-tile hand (+1 winTile = 15 - 3*melds): drop 1 tile (not winTile on Ron!) and pick max score
    let best = null;
    let blockedReason = null;

    for (let i = 0; i < handTiles.length; i++) {
      const candidateDrop = handTiles[i];
      // On Ron, winTile (last element) must be included in the winning 13+1
      if (!isTsumo && candidateDrop.id === winTile.id) continue;
      // On Tsumo after turn 1, normally keep winTile unless turn 1 dealt win
      if (isTsumo && candidateDrop.id === winTile.id && (player.turnCount || 1) > 1) continue;

      const subset = handTiles.slice(0, i).concat(handTiles.slice(i + 1));
      const res = evaluate13PlusWin(subset, {
        ...ctx,
        winTile: candidateDrop.id === winTile.id ? subset[subset.length - 1] : winTile,
      });

      if (res && !res.valid) {
        if (!blockedReason) blockedReason = res.reason;
        continue;
      }
      if (
        res &&
        res.valid &&
        (!best ||
          res.totalGain > best.totalGain ||
          (res.totalGain === best.totalGain && res.han > best.han))
      ) {
        best = res;
        best.winningTiles14 = subset;
        best.droppedTile = candidateDrop;
      }
    }

    if (!best && blockedReason) {
      return { valid: false, reason: blockedReason };
    }
    return best;
  }

  window.MjYaku = {
    evaluateWin,
    computeBasePoints,
    formatPayments,
    ceil100,
  };
})();
