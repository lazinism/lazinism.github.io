(() => {
  'use strict';

  const T = window.MjTiles;
  const H = window.MjHand;

  function ceil100(n) {
    return Math.ceil(n / 100) * 100;
  }

  function ceil10(n) {
    return Math.ceil(n / 10) * 10;
  }

  function computeBasePoints(han, fu, isYakuman, yakumanCount) {
    if (isYakuman) {
      const m = Math.max(1, yakumanCount);
      return { basic: 8000 * m, tierLabel: m >= 2 ? `${m}배 역만` : '역만' };
    }
    if (han >= 13) return { basic: 8000, tierLabel: '헤아림 역만' };
    if (han >= 11) return { basic: 6000, tierLabel: '삼배만' };
    if (han >= 8) return { basic: 4000, tierLabel: '배만' };
    if (han >= 6) return { basic: 3000, tierLabel: '하네만' };
    if (han === 5) return { basic: 2000, tierLabel: '만관' };

    const raw = fu * Math.pow(2, 2 + han);
    if (raw >= 2000) return { basic: 2000, tierLabel: '만관' };
    return { basic: raw, tierLabel: `${han}판 ${fu}부` };
  }

  function formatPayments(basic, isDealer, isTsumo, honba) {
    if (!isTsumo) {
      const total = ceil100(basic * (isDealer ? 6 : 4)) + honba * 300;
      return { totalGain: total, ronPay: total, tsumoEachDealer: 0, tsumoEachNonDealer: 0 };
    }
    if (isDealer) {
      const each = ceil100(basic * 2) + honba * 100;
      return { totalGain: each * 3, ronPay: 0, tsumoEachDealer: each, tsumoEachNonDealer: each };
    }
    const dealerPay = ceil100(basic * 2) + honba * 100;
    const nonDealerPay = ceil100(basic * 1) + honba * 100;
    return {
      totalGain: dealerPay + nonDealerPay * 2,
      ronPay: 0,
      tsumoEachDealer: dealerPay,
      tsumoEachNonDealer: nonDealerPay,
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

  function getWaitCandidates(decomp, winKind) {
    if (decomp.shape !== 'standard') {
      return [{ waitType: decomp.shape, waitMeldIdx: -1 }];
    }
    const candidates = [];
    if (decomp.pair === winKind) {
      candidates.push({ waitType: 'tanki', waitMeldIdx: -1 });
    }
    decomp.closedMelds.forEach((m, idx) => {
      if (m.type === 'koutsu') {
        if (m.tiles[0] === winKind) candidates.push({ waitType: 'shanpon', waitMeldIdx: idx });
      } else if (m.type === 'shuntsu') {
        const [a, b, c] = m.tiles;
        if (a === winKind || b === winKind || c === winKind) {
          let wt = 'ryanmen';
          if (winKind === b) wt = 'kanchan';
          else if ((a % 9 === 0 && winKind === c) || (a % 9 === 6 && winKind === a)) wt = 'penchan';
          candidates.push({ waitType: wt, waitMeldIdx: idx });
        }
      }
    });
    if (candidates.length === 0) candidates.push({ waitType: 'tanki', waitMeldIdx: -1 });
    return candidates;
  }

  function countDoraInTiles(handTiles14, melds, ctx) {
    const { player, doraIndicators = [], uraIndicators = [] } = ctx;
    const items = [];
    const allTiles = [...handTiles14];
    melds.forEach((m) => allTiles.push(...m.tiles));

    const frontTargets = doraIndicators.map((d) => T.nextDoraKind(d.kind));
    let frontDora = 0;
    allTiles.forEach((t) => {
      frontTargets.forEach((target) => { if (t.kind === target) frontDora++; });
    });
    if (frontDora > 0) items.push({ name: '도라', han: frontDora, isDora: true });

    if (player.riichi) {
      const uraTargets = uraIndicators.slice(0, doraIndicators.length).map((u) => T.nextDoraKind(u.kind));
      let uraDora = 0;
      allTiles.forEach((t) => {
        uraTargets.forEach((target) => { if (t.kind === target) uraDora++; });
      });
      if (uraDora > 0) items.push({ name: '뒷도라', han: uraDora, isDora: true });
    }

    let akaCount = 0;
    allTiles.forEach((t) => { if (t.red) akaCount++; });
    if (akaCount > 0) items.push({ name: '적도라', han: akaCount, isDora: true });

    return items;
  }

  function scoreCandidate(decomp, waitInfo, handTiles14, ctx) {
    const { melds = [], isTsumo, seatWindKind, roundWindKind, player, table = {} } = ctx;
    const isMenzen = melds.every((m) => m.type === 'ankan');
    const isDealer = seatWindKind === 27;
    const honba = table.honba || 0;

    const allKinds = handTiles14.map((t) => t.kind);
    melds.forEach((m) => m.tiles.forEach((t) => allKinds.push(t.kind)));

    const yakuList = [];
    const yakumanList = [];
    let hasRealYaku = false;

    const addYaku = (name, han) => {
      if (han <= 0) return;
      yakuList.push({ name, han });
      hasRealYaku = true;
    };

    const addYakuman = (name, mult = 1) => {
      yakumanList.push({ name, han: 13 * mult, mult, isYakuman: true });
      hasRealYaku = true;
    };

    // Yakuman
    if (table.isFirstTurnUninterrupted && isTsumo && isMenzen) {
      addYakuman(isDealer ? '천화' : '지화');
    }
    if (decomp.shape === 'kokushi') addYakuman('국사무쌍');

    if (decomp.shape === 'standard') {
      const allMelds = [
        ...decomp.closedMelds.map((m, idx) => ({
          type: m.type,
          tiles: m.tiles,
          closed: !(!isTsumo && m.type === 'koutsu' && idx === waitInfo.waitMeldIdx),
          isKan: false,
        })),
        ...melds.map((m) => ({
          type: m.type === 'chii' ? 'shuntsu' : 'koutsu',
          tiles: m.tiles.map((t) => t.kind),
          closed: m.type === 'ankan',
          isKan: m.type === 'daiminkan' || m.type === 'ankan' || m.type === 'kakan',
        })),
      ];

      if (allMelds.filter((m) => m.type === 'koutsu' && m.closed).length === 4) {
        addYakuman(waitInfo.waitType === 'tanki' ? '스안커 단기' : '스안커');
      }
      if ([31, 32, 33].filter((dk) => allMelds.some((m) => m.type === 'koutsu' && m.tiles[0] === dk)).length === 3) {
        addYakuman('대삼원');
      }
      const windTrips = [27, 28, 29, 30].filter((wk) => allMelds.some((m) => m.type === 'koutsu' && m.tiles[0] === wk));
      if (windTrips.length === 4) addYakuman('대사희');
      else if (windTrips.length === 3 && T.isWindKind(decomp.pair)) addYakuman('소사희');
      if (allMelds.filter((m) => m.isKan).length === 4) addYakuman('스칸쯔');

      if (isMenzen) {
        const s0 = T.getSuitIndex(allKinds[0]);
        if (s0 <= 2 && allKinds.every((k) => T.getSuitIndex(k) === s0)) {
          const c9 = new Array(9).fill(0);
          allKinds.forEach((k) => c9[k % 9]++);
          if (c9[0] >= 3 && c9[8] >= 3 && c9.slice(1, 8).every((v) => v >= 1)) addYakuman('구련보등');
        }
      }
    }

    if (decomp.shape !== 'kokushi') {
      if (allKinds.every((k) => T.isHonorKind(k))) addYakuman('자일색');
      if (allKinds.every((k) => T.isTerminalKind(k))) addYakuman('청노두');
      if (allKinds.every((k) => T.GREEN_KINDS.has(k))) addYakuman('녹일색');
    }

    // Situational Yaku
    if (player.riichi) {
      addYaku(player.doubleRiichi ? '더블 리치' : '리치', player.doubleRiichi ? 2 : 1);
      if (player.ippatsuTurnsLeft > 0) addYaku('일발', 1);
    }
    if (isMenzen && isTsumo) addYaku('멘젠쯔모', 1);
    if (table.isRinshan && isTsumo) addYaku('영상개화', 1);
    if (table.isHaitei && isTsumo) addYaku('해저로월', 1);
    if (table.isHoutei && !isTsumo) addYaku('하저로어', 1);
    if (table.isChankan && !isTsumo) addYaku('창깡', 1);

    let fu = 30;
    if (decomp.shape === 'chiitoi') {
      addYaku('치또이츠', 2);
      fu = 25;
    } else if (decomp.shape === 'standard') {
      const allMelds = [
        ...decomp.closedMelds.map((m, idx) => ({
          type: m.type,
          tiles: m.tiles,
          closed: !(!isTsumo && m.type === 'koutsu' && idx === waitInfo.waitMeldIdx),
          isKan: false,
        })),
        ...melds.map((m) => ({
          type: m.type === 'chii' ? 'shuntsu' : 'koutsu',
          tiles: m.tiles.map((t) => t.kind),
          closed: m.type === 'ankan',
          isKan: m.type === 'daiminkan' || m.type === 'ankan' || m.type === 'kakan',
        })),
      ];
      const sequences = allMelds.filter((m) => m.type === 'shuntsu');
      const triplets = allMelds.filter((m) => m.type === 'koutsu');

      const isPinfu = isMenzen && sequences.length === 4 && !isYakuhaiKind(decomp.pair, seatWindKind, roundWindKind) && waitInfo.waitType === 'ryanmen';
      if (isPinfu) addYaku('핑후', 1);

      if (isMenzen && sequences.length >= 2) {
        const freq = new Map();
        sequences.forEach((s) => freq.set(s.tiles[0], (freq.get(s.tiles[0]) || 0) + 1));
        let pairSeq = 0;
        freq.forEach((cnt) => { pairSeq += Math.floor(cnt / 2); });
        if (pairSeq >= 2) addYaku('량페코', 3);
        else if (pairSeq === 1) addYaku('이페코', 1);
      }

      triplets.forEach((t) => {
        const k = t.tiles[0];
        if (k === 31) addYaku('역패 (백)', 1);
        else if (k === 32) addYaku('역패 (발)', 1);
        else if (k === 33) addYaku('역패 (중)', 1);
        else {
          if (k === seatWindKind) addYaku(`자풍패 (${T.WIND_KO[k - 27]})`, 1);
          if (k === roundWindKind) addYaku(`장풍패 (${T.WIND_KO[k - 27]})`, 1);
        }
      });

      if (triplets.length === 4) addYaku('또이또이', 2);
      if (triplets.filter((m) => m.closed).length === 3) addYaku('산안커', 2);
      if (allMelds.filter((m) => m.isKan).length === 3) addYaku('산칸쯔', 2);

      const dragonTrips = [31, 32, 33].filter((dk) => triplets.some((m) => m.tiles[0] === dk)).length;
      if (dragonTrips === 2 && T.isDragonKind(decomp.pair)) addYaku('소삼원', 2);

      if (sequences.length >= 3) {
        const byNum = new Map();
        sequences.forEach((s) => {
          const n = s.tiles[0] % 9;
          if (!byNum.has(n)) byNum.set(n, new Set());
          byNum.get(n).add(T.getSuitIndex(s.tiles[0]));
        });
        for (const suits of byNum.values()) {
          if (suits.size === 3) { addYaku('삼색동순', isMenzen ? 2 : 1); break; }
        }
        for (let s = 0; s < 3; s++) {
          const b = s * 9;
          if (sequences.some((m) => m.tiles[0] === b) && sequences.some((m) => m.tiles[0] === b + 3) && sequences.some((m) => m.tiles[0] === b + 6)) {
            addYaku('일기통관', isMenzen ? 2 : 1);
            break;
          }
        }
      }

      if (triplets.length >= 3) {
        const byNum = new Map();
        triplets.forEach((t) => {
          const k = t.tiles[0];
          if (k <= 26) {
            const n = k % 9;
            if (!byNum.has(n)) byNum.set(n, new Set());
            byNum.get(n).add(T.getSuitIndex(k));
          }
        });
        for (const suits of byNum.values()) {
          if (suits.size === 3) { addYaku('삼색동각', 2); break; }
        }
      }

      if (sequences.length > 0) {
        if (T.isYaochuKind(decomp.pair) && allMelds.every((m) => m.tiles.some((k) => T.isYaochuKind(k)))) {
          const hasHonor = allKinds.some((k) => T.isHonorKind(k));
          addYaku(hasHonor ? '찬타' : '준찬타', hasHonor ? (isMenzen ? 2 : 1) : (isMenzen ? 3 : 2));
        }
      }

      // Fu
      if (isPinfu && isTsumo) {
        fu = 20;
      } else {
        let rawFu = 20;
        if (isMenzen && !isTsumo) rawFu += 10;
        if (isTsumo) rawFu += 2;
        if (waitInfo.waitType === 'kanchan' || waitInfo.waitType === 'penchan' || waitInfo.waitType === 'tanki') rawFu += 2;
        rawFu += yakuhaiHanCount(decomp.pair, seatWindKind, roundWindKind) * 2;
        allMelds.forEach((m) => {
          if (m.type === 'koutsu') {
            let base = m.closed ? 4 : 2;
            if (m.isKan) base *= 4;
            if (T.isYaochuKind(m.tiles[0])) base *= 2;
            rawFu += base;
          }
        });
        if (rawFu === 20 && !isMenzen) rawFu = 30;
        fu = ceil10(rawFu);
      }
    }

    if (decomp.shape !== 'kokushi') {
      if (allKinds.every((k) => T.isSimpleKind(k))) addYaku('탕야오', 1);
      if (allKinds.every((k) => T.isYaochuKind(k))) {
        if (allKinds.some((k) => T.isTerminalKind(k)) && allKinds.some((k) => T.isHonorKind(k))) addYaku('혼노두', 2);
      }
      const suitSet = new Set();
      let hasHonor = false;
      allKinds.forEach((k) => {
        if (T.isHonorKind(k)) hasHonor = true;
        else if (T.isNumberKind(k)) suitSet.add(T.getSuitIndex(k));
      });
      if (suitSet.size === 1) {
        addYaku(hasHonor ? '혼일색' : '청일색', hasHonor ? (isMenzen ? 3 : 2) : (isMenzen ? 6 : 5));
      }
    }

    if (!hasRealYaku) return { valid: false, reason: '역 없음' };

    const doraItems = countDoraInTiles(handTiles14, melds, ctx);
    doraItems.forEach((d) => yakuList.push(d));

    const isYakuman = yakumanList.length > 0;
    const yakumanCount = yakumanList.reduce((acc, y) => acc + (y.mult || 1), 0);
    const totalHan = isYakuman ? 13 * yakumanCount : yakuList.reduce((acc, y) => acc + y.han, 0);
    const { basic, tierLabel } = computeBasePoints(totalHan, fu, isYakuman, yakumanCount);
    const payments = formatPayments(basic, isDealer, isTsumo, honba);

    return {
      valid: true,
      isYakuman,
      han: totalHan,
      fu,
      basic,
      tierLabel,
      totalGain: payments.totalGain,
      payments,
      yakuList: isYakuman ? yakumanList : yakuList,
    };
  }

  function evaluateWin(ctx) {
    const { handTiles, melds = [], winTile } = ctx;
    const decomps = H.enumerateDecompositions(handTiles, melds.length);
    if (decomps.length === 0) return null;

    let best = null;
    for (const d of decomps) {
      const waitCandidates = getWaitCandidates(d, winTile.kind);
      for (const wc of waitCandidates) {
        const res = scoreCandidate(d, wc, handTiles, ctx);
        if (!res.valid) continue;
        if (!best || res.totalGain > best.totalGain || (res.totalGain === best.totalGain && res.han > best.han)) {
          best = res;
        }
      }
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
