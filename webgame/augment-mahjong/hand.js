(() => {
  'use strict';

  const T = window.MjTiles;

  function buildCounts(tiles, allowHalfJoker = false) {
    const counts = new Array(34).fill(0);
    let wildCount = 0;
    let hasHalfJoker = false;

    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i];
      if (T.isWild(tile)) {
        wildCount++;
      } else if (allowHalfJoker && !hasHalfJoker && tile.kind === T.HAKU_KIND) {
        hasHalfJoker = true;
      } else if (tile.kind >= 0 && tile.kind < 34) {
        counts[tile.kind]++;
      }
    }
    return { counts, wildCount, hasHalfJoker };
  }

  // ---------- Fast Boolean Win Shape Checker (Used for Tenpai Waits) ----------

  function canCompleteMeldsFast(counts, idx, meldsLeft, jokersLeft, halfLeft) {
    while (idx < 34 && counts[idx] === 0) idx++;
    if (idx === 34) {
      return (jokersLeft + halfLeft) === meldsLeft * 3;
    }
    if (meldsLeft === 0) return false;

    const c = counts[idx];

    // 1. Try triplet using idx (needs 3 tiles)
    const needTrip = Math.max(0, 3 - c);
    // If idx is honor, halfLeft cannot fill missing slots (only wild jokers can)
    const availForTrip = idx <= 26 ? (jokersLeft + halfLeft) : jokersLeft;
    if (needTrip <= availForTrip) {
      const takeReal = Math.min(3, c);
      let nextJ = jokersLeft;
      let nextH = halfLeft;
      if (idx <= 26) {
        const useH = Math.min(needTrip, nextH);
        nextH -= useH;
        nextJ -= (needTrip - useH);
      } else {
        nextJ -= needTrip;
      }
      counts[idx] -= takeReal;
      if (canCompleteMeldsFast(counts, idx, meldsLeft - 1, nextJ, nextH)) {
        counts[idx] += takeReal;
        return true;
      }
      counts[idx] += takeReal;
    }

    // 2. Try sequence [idx, idx+1, idx+2]
    if (idx <= 26) {
      const pos = idx % 9;
      if (pos <= 6) {
        const use1 = counts[idx + 1] > 0 ? 1 : 0;
        const use2 = counts[idx + 2] > 0 ? 1 : 0;
        const need = (1 - use1) + (1 - use2);
        if (need <= jokersLeft + halfLeft) {
          const useH = Math.min(need, halfLeft);
          const nextH = halfLeft - useH;
          const nextJ = jokersLeft - (need - useH);
          counts[idx]--;
          counts[idx + 1] -= use1;
          counts[idx + 2] -= use2;
          if (canCompleteMeldsFast(counts, idx, meldsLeft - 1, nextJ, nextH)) {
            counts[idx]++;
            counts[idx + 1] += use1;
            counts[idx + 2] += use2;
            return true;
          }
          counts[idx]++;
          counts[idx + 1] += use1;
          counts[idx + 2] += use2;
        }
      }

      // Sequence [idx-1, idx, idx+1] where idx-1 was missing and covered by joker/half
      if (pos >= 1 && pos <= 7 && jokersLeft + halfLeft >= 1) {
        const use2 = counts[idx + 1] > 0 ? 1 : 0;
        const need = 1 + (1 - use2);
        if (need <= jokersLeft + halfLeft) {
          const useH = Math.min(need, halfLeft);
          const nextH = halfLeft - useH;
          const nextJ = jokersLeft - (need - useH);
          counts[idx]--;
          counts[idx + 1] -= use2;
          if (canCompleteMeldsFast(counts, idx, meldsLeft - 1, nextJ, nextH)) {
            counts[idx]++;
            counts[idx + 1] += use2;
            return true;
          }
          counts[idx]++;
          counts[idx + 1] += use2;
        }
      }

      // Sequence [idx-2, idx-1, idx] where both idx-2 and idx-1 were missing
      if (pos >= 2 && jokersLeft + halfLeft >= 2) {
        const need = 2;
        const useH = Math.min(need, halfLeft);
        const nextH = halfLeft - useH;
        const nextJ = jokersLeft - (need - useH);
        counts[idx]--;
        if (canCompleteMeldsFast(counts, idx, meldsLeft - 1, nextJ, nextH)) {
          counts[idx]++;
          return true;
        }
        counts[idx]++;
      }
    }

    return false;
  }

  function canFormStandardFast(counts, meldsNeeded, wildCount, halfLeft) {
    // Try pair using 2 real tiles of kind p
    for (let p = 0; p < 34; p++) {
      if (counts[p] >= 2) {
        counts[p] -= 2;
        if (canCompleteMeldsFast(counts, 0, meldsNeeded, wildCount, halfLeft)) {
          counts[p] += 2;
          return true;
        }
        counts[p] += 2;
      }
    }
    // Try pair using 1 real tile + 1 joker/half
    if (wildCount + halfLeft >= 1) {
      for (let p = 0; p < 34; p++) {
        if (counts[p] === 1) {
          if (p <= 26) {
            const nextH = halfLeft >= 1 ? halfLeft - 1 : 0;
            const nextJ = halfLeft >= 1 ? wildCount : wildCount - 1;
            counts[p] -= 1;
            if (canCompleteMeldsFast(counts, 0, meldsNeeded, nextJ, nextH)) {
              counts[p] += 1;
              return true;
            }
            counts[p] += 1;
          } else if (wildCount >= 1) {
            counts[p] -= 1;
            if (canCompleteMeldsFast(counts, 0, meldsNeeded, wildCount - 1, halfLeft)) {
              counts[p] += 1;
              return true;
            }
            counts[p] += 1;
          }
        }
      }
    }
    // Try pair formed purely by 2 jokers/half
    if (wildCount + halfLeft >= 2) {
      // Either 2 wilds, or 1 wild + 1 half (as suited pair), or impossible with 2 halfs since max 1 half
      if (canCompleteMeldsFast(counts, 0, meldsNeeded, wildCount - (halfLeft > 0 ? 1 : 2), halfLeft > 0 ? 0 : 0)) {
        return true;
      }
      if (wildCount >= 2 && canCompleteMeldsFast(counts, 0, meldsNeeded, wildCount - 2, halfLeft)) {
        return true;
      }
    }
    return false;
  }

  function canFormChiitoiFast(counts, wildCount, halfLeft, allowFourPairs) {
    let oddTotal = 0;
    let oddHonor = 0;
    let totalReal = 0;
    for (let k = 0; k < 34; k++) {
      const c = counts[k];
      totalReal += c;
      if (!allowFourPairs && c >= 3) return false;
      if (c > 4) return false;
      if (c % 2 === 1) {
        oddTotal++;
        if (k >= 27) oddHonor++;
      }
    }
    if (totalReal + wildCount + halfLeft !== 14) return false;
    if (oddHonor > wildCount) return false;
    const remWild = wildCount - oddHonor;
    const oddSuited = oddTotal - oddHonor;
    if (oddSuited > remWild + halfLeft) return false;
    const leftover = remWild + halfLeft - oddSuited;
    return leftover % 2 === 0;
  }

  function canFormKokushiFast(counts, wildCount, halfLeft, miniMode) {
    let distinctYaochu = 0;
    let totalYaochu = 0;
    let nonYaochu = 0;
    for (let k = 0; k < 34; k++) {
      const c = counts[k];
      if (c === 0) continue;
      if (T.isYaochuKind(k)) {
        distinctYaochu++;
        totalYaochu += c;
      } else {
        nonYaochu += c;
      }
    }
    const total = totalYaochu + nonYaochu + wildCount + halfLeft;
    if (total !== 14) return false;

    if (!miniMode) {
      if (nonYaochu > 0) return false;
      // Full Kokushi: 13 distinct yaochu + 1 duplicate yaochu
      // halfLeft can only fill terminal yaochu (6 kinds) or Haku if counted as normal
      const missing = 13 - distinctYaochu;
      const hasDup = totalYaochu > distinctYaochu;
      const needForMissingAndPair = missing + (hasDup ? 0 : 1);
      if (needForMissingAndPair > wildCount + halfLeft) return false;
      if (halfLeft === 1) {
        // Check if at least one terminal is missing OR we already have 13 distinct and half can pair a terminal
        let missingTerminals = 0;
        for (const tk of [0, 8, 9, 17, 18, 26]) {
          if (counts[tk] === 0) missingTerminals++;
        }
        // If all missing are honors and we need 0 pairs on terminals, half can't fill an honor unless used as Haku (handled in top-level branch!)
        if (missing > missingTerminals && wildCount < (missing - missingTerminals)) {
          return false;
        }
      }
      return true;
    }

    // Mini Kokushi: >= 10 distinct yaochu, >= 11 total yaochu (so <= 3 free tiles)
    // Both wild and half (as terminal) can become distinct yaochu
    const maxExtraDistinct = Math.min(13 - distinctYaochu, wildCount + halfLeft);
    // Conservative check: halfLeft can only cover missing terminals if all 6 terminals aren't already present;
    // Actually if halfLeft is 1 and all 6 terminals are present, it can still pair a terminal for totalYaochu!
    let missingTerminals = 0;
    for (const tk of [0, 8, 9, 17, 18, 26]) {
      if (counts[tk] === 0) missingTerminals++;
    }
    const maxDistinctByHalf = (halfLeft > 0 && missingTerminals > 0) ? 1 : 0;
    const maxDistinctGain = Math.min(13 - distinctYaochu, wildCount + maxDistinctByHalf);
    const bestDistinct = distinctYaochu + maxDistinctGain;
    const bestTotalYaochu = totalYaochu + wildCount + halfLeft;
    return bestDistinct >= 10 && bestTotalYaochu >= 11;
  }

  function checkBranchWinFast(counts, meldsCount, wildCount, halfLeft, opts) {
    const meldsNeeded = 4 - meldsCount;
    if (canFormStandardFast(counts, meldsNeeded, wildCount, halfLeft)) return true;
    if (meldsCount === 0) {
      if (canFormChiitoiFast(counts, wildCount, halfLeft, Boolean(opts.chiitoiMaster))) return true;
      if (canFormKokushiFast(counts, wildCount, halfLeft, false)) return true;
      if (opts.miniKokushi && canFormKokushiFast(counts, wildCount, halfLeft, true)) return true;
    }
    return false;
  }

  function canWinShape(handTiles, meldsCount, opts = {}) {
    const allowHalf = Boolean(opts.halfJoker);
    const { counts, wildCount, hasHalfJoker } = buildCounts(handTiles, allowHalf);
    if (!hasHalfJoker) {
      return checkBranchWinFast(counts, meldsCount, wildCount, 0, opts);
    }
    // Branch 1: Haku stays Haku (31)
    counts[T.HAKU_KIND]++;
    if (checkBranchWinFast(counts, meldsCount, wildCount, 0, opts)) {
      counts[T.HAKU_KIND]--;
      return true;
    }
    counts[T.HAKU_KIND]--;
    // Branch 2: Haku acts as suited half-joker (0..26)
    return checkBranchWinFast(counts, meldsCount, wildCount, 1, opts);
  }

  // ---------- Detailed Decomposition Enumerator (Used for Yaku & Fu Scoring) ----------

  function pickSmartFreeKinds(counts, doraKinds, opts) {
    // Pick candidate tile kinds for leftover pure-joker melds/pairs
    const candidates = new Set([1, 3, 4, 5, 7, 10, 13, 16, 19, 22, 25, 0, 8, 27, 28, 31, 32, 33]);
    if (doraKinds) {
      doraKinds.forEach((dk) => candidates.add(dk));
    }
    if (opts.seatWindKind !== undefined) candidates.add(opts.seatWindKind);
    if (opts.roundWindKind !== undefined) candidates.add(opts.roundWindKind);
    // Add existing tile kinds in hand to catch Chinitsu/Honitsu/Toitoi/Sanshoku
    for (let k = 0; k < 34; k++) {
      if (counts[k] > 0) {
        candidates.add(k);
        if (k <= 26) {
          const s = T.getSuitIndex(k) * 9;
          candidates.add(s);
          candidates.add(s + 1);
          candidates.add(s + 3);
          candidates.add(s + 4);
          candidates.add(s + 5);
          candidates.add(s + 7);
          candidates.add(s + 8);
        }
      }
    }
    return Array.from(candidates);
  }

  function enumerateStandard(counts, meldsNeeded, wildCount, halfLeft, opts) {
    const results = [];
    const seenKeys = new Set();
    const currentMelds = [];
    const smartCandidates = pickSmartFreeKinds(counts, opts.doraKinds, opts);

    function recordSolution(pairKind, pairJokerCount) {
      const sorted = [...currentMelds].sort((a, b) => {
        if (a.type !== b.type) return a.type < b.type ? -1 : 1;
        return a.tiles[0] - b.tiles[0];
      });
      const key = `${pairKind}:${pairJokerCount}|` + sorted.map((m) => `${m.type}:${m.tiles.join(',')}:${m.jokerSlots.join(',')}`).join(';');
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        results.push({
          shape: 'standard',
          pair: pairKind,
          pairJokerCount,
          closedMelds: sorted.map((m) => ({
            type: m.type,
            tiles: [...m.tiles],
            jokerSlots: [...m.jokerSlots],
          })),
        });
      }
    }

    function dfsMelds(idx, left, jLeft, hLeft, pairKind, pairJokerCount) {
      if (results.length > 256) return; // safety cap
      while (idx < 34 && counts[idx] === 0) idx++;
      if (idx === 34) {
        if (left === 0 && jLeft === 0 && hLeft === 0) {
          recordSolution(pairKind, pairJokerCount);
          return;
        }
        if (left === 1 && jLeft + hLeft === 3) {
          // Pure joker meld! Instantiate smart candidates (triplets + key sequences)
          for (const k of smartCandidates) {
            if (k >= 27 && hLeft > 0) continue; // honor triplet needs pure wilds
            currentMelds.push({ type: 'koutsu', tiles: [k, k, k], jokerSlots: [0, 1, 2] });
            recordSolution(pairKind, pairJokerCount);
            currentMelds.pop();
          }
          // Also try [s, s+1, s+2] sequences for each suit
          for (const base of [0, 9, 18]) {
            for (const start of [0, 1, 3, 6]) {
              const a = base + start;
              currentMelds.push({ type: 'shuntsu', tiles: [a, a + 1, a + 2], jokerSlots: [0, 1, 2] });
              recordSolution(pairKind, pairJokerCount);
              currentMelds.pop();
            }
          }
        }
        return;
      }
      if (left === 0) return;

      const c = counts[idx];

      // 1. Triplet
      const needTrip = Math.max(0, 3 - c);
      const availTrip = idx <= 26 ? (jLeft + hLeft) : jLeft;
      if (needTrip <= availTrip) {
        const takeReal = Math.min(3, c);
        let nextJ = jLeft;
        let nextH = hLeft;
        if (idx <= 26) {
          const useH = Math.min(needTrip, nextH);
          nextH -= useH;
          nextJ -= (needTrip - useH);
        } else {
          nextJ -= needTrip;
        }
        const jokerSlots = [];
        for (let s = 0; s < needTrip; s++) jokerSlots.push(2 - s);
        counts[idx] -= takeReal;
        currentMelds.push({ type: 'koutsu', tiles: [idx, idx, idx], jokerSlots });
        dfsMelds(idx, left - 1, nextJ, nextH, pairKind, pairJokerCount);
        currentMelds.pop();
        counts[idx] += takeReal;
      }

      // 2. Sequences
      if (idx <= 26) {
        const pos = idx % 9;
        // [idx, idx+1, idx+2]
        if (pos <= 6) {
          const u1 = counts[idx + 1] > 0 ? 1 : 0;
          const u2 = counts[idx + 2] > 0 ? 1 : 0;
          const need = (1 - u1) + (1 - u2);
          if (need <= jLeft + hLeft) {
            const useH = Math.min(need, hLeft);
            const jokerSlots = [];
            if (!u1) jokerSlots.push(1);
            if (!u2) jokerSlots.push(2);
            counts[idx]--;
            counts[idx + 1] -= u1;
            counts[idx + 2] -= u2;
            currentMelds.push({ type: 'shuntsu', tiles: [idx, idx + 1, idx + 2], jokerSlots });
            dfsMelds(idx, left - 1, jLeft - (need - useH), hLeft - useH, pairKind, pairJokerCount);
            currentMelds.pop();
            counts[idx]++;
            counts[idx + 1] += u1;
            counts[idx + 2] += u2;
          }
        }
        // [idx-1, idx, idx+1]
        if (pos >= 1 && pos <= 7 && jLeft + hLeft >= 1) {
          const u2 = counts[idx + 1] > 0 ? 1 : 0;
          const need = 1 + (1 - u2);
          if (need <= jLeft + hLeft) {
            const useH = Math.min(need, hLeft);
            const jokerSlots = [0];
            if (!u2) jokerSlots.push(2);
            counts[idx]--;
            counts[idx + 1] -= u2;
            currentMelds.push({ type: 'shuntsu', tiles: [idx - 1, idx, idx + 1], jokerSlots });
            dfsMelds(idx, left - 1, jLeft - (need - useH), hLeft - useH, pairKind, pairJokerCount);
            currentMelds.pop();
            counts[idx]++;
            counts[idx + 1] += u2;
          }
        }
        // [idx-2, idx-1, idx]
        if (pos >= 2 && jLeft + hLeft >= 2) {
          const need = 2;
          const useH = Math.min(need, hLeft);
          counts[idx]--;
          currentMelds.push({ type: 'shuntsu', tiles: [idx - 2, idx - 1, idx], jokerSlots: [0, 1] });
          dfsMelds(idx, left - 1, jLeft - (need - useH), hLeft - useH, pairKind, pairJokerCount);
          currentMelds.pop();
          counts[idx]++;
        }
      }
    }

    // Try real pairs
    for (let p = 0; p < 34; p++) {
      if (counts[p] >= 2) {
        counts[p] -= 2;
        dfsMelds(0, meldsNeeded, wildCount, halfLeft, p, 0);
        counts[p] += 2;
      }
    }
    // Try 1 real + 1 joker/half pairs
    if (wildCount + halfLeft >= 1) {
      for (let p = 0; p < 34; p++) {
        if (counts[p] === 1) {
          if (p <= 26) {
            const nextH = halfLeft >= 1 ? halfLeft - 1 : 0;
            const nextJ = halfLeft >= 1 ? wildCount : wildCount - 1;
            counts[p]--;
            dfsMelds(0, meldsNeeded, nextJ, nextH, p, 1);
            counts[p]++;
          } else if (wildCount >= 1) {
            counts[p]--;
            dfsMelds(0, meldsNeeded, wildCount - 1, halfLeft, p, 1);
            counts[p]++;
          }
        }
      }
    }
    // Try pure 2-joker pairs
    if (wildCount + halfLeft >= 2) {
      // Case A: 1 wild + 1 half (suited only)
      if (wildCount >= 1 && halfLeft >= 1) {
        for (const p of smartCandidates) {
          if (p <= 26) {
            dfsMelds(0, meldsNeeded, wildCount - 1, halfLeft - 1, p, 2);
          }
        }
      }
      // Case B: 2 wilds (any kind)
      if (wildCount >= 2) {
        for (const p of smartCandidates) {
          dfsMelds(0, meldsNeeded, wildCount - 2, halfLeft, p, 2);
        }
      }
    }

    return results;
  }

  function buildChiitoiDecomp(counts, wildCount, halfLeft, opts) {
    if (!canFormChiitoiFast(counts, wildCount, halfLeft, Boolean(opts.chiitoiMaster))) return [];
    const pairs = [];
    let jLeft = wildCount;
    let hLeft = halfLeft;

    for (let k = 0; k < 34; k++) {
      let c = counts[k];
      while (c >= 2) {
        pairs.push(k);
        c -= 2;
      }
      if (c === 1) {
        if (k <= 26 && hLeft > 0) {
          hLeft--;
          pairs.push(k);
        } else if (jLeft > 0) {
          jLeft--;
          pairs.push(k);
        }
      }
    }
    // Fill leftover even jokers into best pairs (prefer dora / simple / honors)
    const extraPairsNeeded = Math.floor((jLeft + hLeft) / 2);
    if (extraPairsNeeded > 0) {
      const candidates = pickSmartFreeKinds(counts, opts.doraKinds, opts);
      const pairSet = new Set(pairs);
      let added = 0;
      for (const k of candidates) {
        if (added >= extraPairsNeeded) break;
        if (!opts.chiitoiMaster && pairSet.has(k)) continue;
        if (hLeft > 0 && k > 26) continue;
        pairs.push(k);
        pairSet.add(k);
        if (hLeft > 0) {
          hLeft--;
          jLeft--;
        } else {
          jLeft -= 2;
        }
        added++;
      }
      while (added < extraPairsNeeded) {
        for (let k = 0; k < 27; k++) {
          if (opts.chiitoiMaster || !pairSet.has(k)) {
            pairs.push(k);
            pairSet.add(k);
            added++;
            break;
          }
        }
      }
    }
    if (pairs.length !== 7) return [];
    return [{ shape: 'chiitoi', pairs }];
  }

  function buildKokushiDecomps(counts, wildCount, halfLeft, opts) {
    const out = [];
    // Full Kokushi
    if (canFormKokushiFast(counts, wildCount, halfLeft, false)) {
      const tiles = [];
      let jLeft = wildCount;
      let hLeft = halfLeft;
      let pairKind = -1;
      for (const yk of T.YAOCHU_KINDS) {
        const c = counts[yk];
        if (c >= 2) pairKind = yk;
        for (let i = 0; i < c; i++) tiles.push(yk);
        if (c === 0) {
          if (yk <= 26 && hLeft > 0) {
            hLeft--;
            tiles.push(yk);
          } else if (jLeft > 0) {
            jLeft--;
            tiles.push(yk);
          }
        }
      }
      if (pairKind === -1) {
        if (hLeft > 0) {
          pairKind = 0;
          tiles.push(0);
          hLeft--;
        } else if (jLeft > 0) {
          pairKind = 0;
          tiles.push(0);
          jLeft--;
        }
      }
      if (tiles.length === 14) {
        out.push({ shape: 'kokushi', pair: pairKind, tiles, mini: false });
      }
    }

    // Mini Kokushi
    if (opts.miniKokushi && canFormKokushiFast(counts, wildCount, halfLeft, true)) {
      const tiles = [];
      let jLeft = wildCount;
      let hLeft = halfLeft;
      let distinct = 0;
      let pairKind = -1;
      for (let k = 0; k < 34; k++) {
        for (let i = 0; i < counts[k]; i++) tiles.push(k);
        if (T.isYaochuKind(k) && counts[k] > 0) {
          distinct++;
          if (counts[k] >= 2 && pairKind === -1) pairKind = k;
        }
      }
      // Fill missing terminals/yaochu up to 10 distinct + pair
      for (const yk of T.YAOCHU_KINDS) {
        if (distinct >= 10 && pairKind !== -1) break;
        if (counts[yk] === 0) {
          if (yk <= 26 && hLeft > 0) {
            hLeft--;
            tiles.push(yk);
            distinct++;
          } else if (jLeft > 0) {
            jLeft--;
            tiles.push(yk);
            distinct++;
          }
        }
      }
      while (jLeft + hLeft > 0) {
        const pick = (pairKind === -1)
          ? (counts[0] > 0 ? 0 : (T.YAOCHU_KINDS.find((y) => counts[y] > 0 && (y <= 26 || jLeft > 0)) ?? 0))
          : 0;
        if (hLeft > 0 && pick <= 26) {
          hLeft--;
          tiles.push(pick);
          if (pairKind === -1) pairKind = pick;
        } else if (jLeft > 0) {
          jLeft--;
          tiles.push(pick);
          if (pairKind === -1) pairKind = pick;
        } else {
          break;
        }
      }
      if (tiles.length === 14) {
        out.push({ shape: 'kokushi', pair: pairKind, tiles, mini: true });
      }
    }
    return out;
  }

  function enumerateDecompositions(handTiles, meldsCount, opts = {}) {
    const allowHalf = Boolean(opts.halfJoker);
    const { counts, wildCount, hasHalfJoker } = buildCounts(handTiles, allowHalf);
    const meldsNeeded = 4 - meldsCount;
    const all = [];

    const runBranch = (hLeft) => {
      all.push(...enumerateStandard(counts, meldsNeeded, wildCount, hLeft, opts));
      if (meldsCount === 0) {
        all.push(...buildChiitoiDecomp(counts, wildCount, hLeft, opts));
        all.push(...buildKokushiDecomps(counts, wildCount, hLeft, opts));
      }
    };

    if (!hasHalfJoker) {
      runBranch(0);
    } else {
      // Branch 1: Haku stays Haku (31)
      counts[T.HAKU_KIND]++;
      runBranch(0);
      counts[T.HAKU_KIND]--;
      // Branch 2: Haku acts as suited half-joker
      runBranch(1);
    }
    return all;
  }

  // ---------- Tenpai Wait Finder (Supports 13-tile and 14-tile Hands) ----------

  function getTenpaiWaits(handTiles, meldsCount, opts = {}) {
    const expected14Hand = Boolean(opts.hand14);
    const waitSet = new Set();

    if (!expected14Hand) {
      for (let w = 0; w < 34; w++) {
        const testTiles = [...handTiles, { id: -1, kind: w, red: false, joker: false }];
        if (canWinShape(testTiles, meldsCount, opts)) {
          waitSet.add(w);
        }
      }
      return Array.from(waitSet);
    }

    // 14-tile hand: try dropping each unique non-wild tile once
    const triedDropKinds = new Set();
    for (let i = 0; i < handTiles.length; i++) {
      const tile = handTiles[i];
      if (T.isWild(tile)) continue;
      if (triedDropKinds.has(tile.kind)) continue;
      triedDropKinds.add(tile.kind);

      const subset = handTiles.slice(0, i).concat(handTiles.slice(i + 1));
      for (let w = 0; w < 34; w++) {
        if (waitSet.has(w)) continue;
        const testTiles = [...subset, { id: -1, kind: w, red: false, joker: false }];
        if (canWinShape(testTiles, meldsCount, opts)) {
          waitSet.add(w);
        }
      }
    }
    return Array.from(waitSet);
  }

  // ---------- Fast Shanten Estimator (For AI Heuristic Evaluation) ----------

  function estimateStandardShanten(counts, meldsCount, extraJokers) {
    let best = 8;

    // Max possible melds + taatsu extraction
    function scan(idx, melds, taatsu, hasPair) {
      while (idx < 34 && counts[idx] === 0) idx++;
      if (idx === 34) {
        // Apply extraJokers optimistically: each joker can either turn a taatsu into a meld or pair into meld
        let m = melds;
        let t = taatsu;
        let p = hasPair;
        let j = extraJokers;
        // First use jokers to convert taatsu -> meld or pair -> meld
        while (j > 0 && m + meldsCount < 4) {
          if (t > 0) {
            t--;
            m++;
            j--;
          } else if (j >= 2) {
            // 2 jokers + nothing -> taatsu or pair
            if (!p) {
              p = true;
              j -= 2;
            } else {
              m++;
              j -= 3; // conservative
            }
          } else {
            t++;
            j--;
          }
        }
        const totalM = meldsCount + m;
        const usableTaatsu = Math.min(4 - totalM, t);
        const s = 8 - 2 * totalM - usableTaatsu - (p ? 1 : 0);
        if (s < best) best = s;
        return;
      }

      if (best <= -1) return;

      // Triplet
      if (counts[idx] >= 3) {
        counts[idx] -= 3;
        scan(idx, melds + 1, taatsu, hasPair);
        counts[idx] += 3;
      }
      // Sequence
      if (idx <= 26 && idx % 9 <= 6 && counts[idx + 1] > 0 && counts[idx + 2] > 0) {
        counts[idx]--;
        counts[idx + 1]--;
        counts[idx + 2]--;
        scan(idx, melds + 1, taatsu, hasPair);
        counts[idx]++;
        counts[idx + 1]++;
        counts[idx + 2]++;
      }
      // Pair
      if (counts[idx] >= 2) {
        counts[idx] -= 2;
        if (!hasPair) {
          scan(idx, melds, taatsu, true);
        }
        scan(idx, melds, taatsu + 1, hasPair);
        counts[idx] += 2;
      }
      // Protomeld (taatsu)
      if (idx <= 26) {
        const pos = idx % 9;
        if (pos <= 7 && counts[idx + 1] > 0) {
          counts[idx]--;
          counts[idx + 1]--;
          scan(idx, melds, taatsu + 1, hasPair);
          counts[idx]++;
          counts[idx + 1]++;
        }
        if (pos <= 6 && counts[idx + 2] > 0) {
          counts[idx]--;
          counts[idx + 2]--;
          scan(idx, melds, taatsu + 1, hasPair);
          counts[idx]++;
          counts[idx + 2]++;
        }
      }

      // Skip single tile
      const saved = counts[idx];
      counts[idx] = 0;
      scan(idx + 1, melds, taatsu, hasPair);
      counts[idx] = saved;
    }

    scan(0, 0, 0, false);
    return best;
  }

  function estimateShanten(handTiles, meldsCount, opts = {}) {
    const allowHalf = Boolean(opts.halfJoker);
    const { counts, wildCount, hasHalfJoker } = buildCounts(handTiles, allowHalf);
    const extraJokers = wildCount + (hasHalfJoker ? 1 : 0);

    let best = estimateStandardShanten(counts, meldsCount, extraJokers);

    if (meldsCount === 0) {
      // Chiitoi shanten
      let pairs = 0;
      let kinds = 0;
      for (let k = 0; k < 34; k++) {
        if (counts[k] > 0) kinds++;
        if (counts[k] >= 2) pairs++;
        if (opts.chiitoiMaster && counts[k] === 4) pairs++;
      }
      const effectivePairs = Math.min(7, pairs + extraJokers);
      const chiitoiShanten = 6 - effectivePairs + Math.max(0, 7 - (kinds + extraJokers));
      if (chiitoiShanten < best) best = chiitoiShanten;

      // Kokushi shanten
      let yKinds = 0;
      let hasYHashPair = false;
      for (const yk of T.YAOCHU_KINDS) {
        if (counts[yk] > 0) yKinds++;
        if (counts[yk] >= 2) hasYHashPair = true;
      }
      const targetKinds = opts.miniKokushi ? 10 : 13;
      const kShanten = targetKinds - Math.min(targetKinds, yKinds + extraJokers) - (hasYHashPair ? 1 : 0);
      if (kShanten < best) best = kShanten;
    }

    return best;
  }

  window.MjHand = {
    buildCounts,
    canWinShape,
    enumerateDecompositions,
    getTenpaiWaits,
    estimateShanten,
  };
})();
