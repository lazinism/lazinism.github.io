(() => {
  'use strict';

  const T = window.MjTiles;

  function buildCounts(tiles) {
    const counts = new Array(34).fill(0);
    for (let i = 0; i < tiles.length; i++) {
      const k = tiles[i].kind;
      if (k >= 0 && k < 34) counts[k]++;
    }
    return counts;
  }

  function canCompleteMeldsFast(counts, idx, meldsLeft) {
    while (idx < 34 && counts[idx] === 0) idx++;
    if (idx === 34) return meldsLeft === 0;
    if (meldsLeft === 0) return false;

    if (counts[idx] >= 3) {
      counts[idx] -= 3;
      if (canCompleteMeldsFast(counts, idx, meldsLeft - 1)) {
        counts[idx] += 3;
        return true;
      }
      counts[idx] += 3;
    }

    if (idx <= 26 && idx % 9 <= 6 && counts[idx + 1] > 0 && counts[idx + 2] > 0) {
      counts[idx]--;
      counts[idx + 1]--;
      counts[idx + 2]--;
      if (canCompleteMeldsFast(counts, idx, meldsLeft - 1)) {
        counts[idx]++;
        counts[idx + 1]++;
        counts[idx + 2]++;
        return true;
      }
      counts[idx]++;
      counts[idx + 1]++;
      counts[idx + 2]++;
    }
    return false;
  }

  function canFormStandardFast(counts, meldsNeeded) {
    for (let p = 0; p < 34; p++) {
      if (counts[p] >= 2) {
        counts[p] -= 2;
        if (canCompleteMeldsFast(counts, 0, meldsNeeded)) {
          counts[p] += 2;
          return true;
        }
        counts[p] += 2;
      }
    }
    return false;
  }

  function canFormChiitoiFast(counts) {
    let pairs = 0;
    for (let k = 0; k < 34; k++) {
      if (counts[k] === 2) pairs++;
      else if (counts[k] !== 0) return false;
    }
    return pairs === 7;
  }

  function canFormKokushiFast(counts) {
    let distinct = 0;
    let hasPair = false;
    for (let k = 0; k < 34; k++) {
      const c = counts[k];
      if (c === 0) continue;
      if (!T.isYaochuKind(k)) return false;
      if (c > 2) return false;
      distinct++;
      if (c === 2) {
        if (hasPair) return false;
        hasPair = true;
      }
    }
    return distinct === 13 && hasPair;
  }

  function canWinShape(handTiles, meldsCount) {
    const counts = buildCounts(handTiles);
    if (canFormStandardFast(counts, 4 - meldsCount)) return true;
    if (meldsCount === 0) {
      if (canFormChiitoiFast(counts)) return true;
      if (canFormKokushiFast(counts)) return true;
    }
    return false;
  }

  function enumerateStandard(counts, meldsNeeded) {
    const results = [];
    const seenKeys = new Set();
    const currentMelds = [];

    function record(pairKind) {
      const sorted = [...currentMelds].sort((a, b) => {
        if (a.type !== b.type) return a.type < b.type ? -1 : 1;
        return a.tiles[0] - b.tiles[0];
      });
      const key = `${pairKind}|` + sorted.map((m) => `${m.type}:${m.tiles.join(',')}`).join(';');
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        results.push({
          shape: 'standard',
          pair: pairKind,
          closedMelds: sorted.map((m) => ({ type: m.type, tiles: [...m.tiles] })),
        });
      }
    }

    function dfs(idx, left, pairKind) {
      while (idx < 34 && counts[idx] === 0) idx++;
      if (idx === 34) {
        if (left === 0) record(pairKind);
        return;
      }
      if (left === 0) return;

      if (counts[idx] >= 3) {
        counts[idx] -= 3;
        currentMelds.push({ type: 'koutsu', tiles: [idx, idx, idx] });
        dfs(idx, left - 1, pairKind);
        currentMelds.pop();
        counts[idx] += 3;
      }
      if (idx <= 26 && idx % 9 <= 6 && counts[idx + 1] > 0 && counts[idx + 2] > 0) {
        counts[idx]--;
        counts[idx + 1]--;
        counts[idx + 2]--;
        currentMelds.push({ type: 'shuntsu', tiles: [idx, idx + 1, idx + 2] });
        dfs(idx, left - 1, pairKind);
        currentMelds.pop();
        counts[idx]++;
        counts[idx + 1]++;
        counts[idx + 2]++;
      }
    }

    for (let p = 0; p < 34; p++) {
      if (counts[p] >= 2) {
        counts[p] -= 2;
        dfs(0, meldsNeeded, p);
        counts[p] += 2;
      }
    }
    return results;
  }

  function enumerateDecompositions(handTiles, meldsCount) {
    const counts = buildCounts(handTiles);
    const all = enumerateStandard(counts, 4 - meldsCount);
    if (meldsCount === 0) {
      if (canFormChiitoiFast(counts)) {
        const pairs = [];
        for (let k = 0; k < 34; k++) if (counts[k] === 2) pairs.push(k);
        all.push({ shape: 'chiitoi', pairs });
      }
      if (canFormKokushiFast(counts)) {
        const tiles = [];
        let pair = -1;
        for (const yk of T.YAOCHU_KINDS) {
          for (let i = 0; i < counts[yk]; i++) tiles.push(yk);
          if (counts[yk] === 2) pair = yk;
        }
        all.push({ shape: 'kokushi', pair, tiles });
      }
    }
    return all;
  }

  function getTenpaiWaits(handTiles, meldsCount) {
    const counts = buildCounts(handTiles);
    const waits = [];
    const meldsNeeded = 4 - meldsCount;
    for (let w = 0; w < 34; w++) {
      if (counts[w] >= 4) continue;
      counts[w]++;
      let ok = canFormStandardFast(counts, meldsNeeded);
      if (!ok && meldsCount === 0) {
        ok = canFormChiitoiFast(counts) || canFormKokushiFast(counts);
      }
      counts[w]--;
      if (ok) waits.push(w);
    }
    return waits;
  }

  function estimateStandardShanten(counts, meldsCount) {
    let best = 8;

    function scan(idx, melds, taatsu, hasPair) {
      while (idx < 34 && counts[idx] === 0) idx++;
      if (idx === 34) {
        const totalM = meldsCount + melds;
        const usableTaatsu = Math.min(4 - totalM, taatsu);
        const s = 8 - 2 * totalM - usableTaatsu - (hasPair ? 1 : 0);
        if (s < best) best = s;
        return;
      }
      if (best <= -1) return;

      if (counts[idx] >= 3) {
        counts[idx] -= 3;
        scan(idx, melds + 1, taatsu, hasPair);
        counts[idx] += 3;
      }
      if (idx <= 26 && idx % 9 <= 6 && counts[idx + 1] > 0 && counts[idx + 2] > 0) {
        counts[idx]--;
        counts[idx + 1]--;
        counts[idx + 2]--;
        scan(idx, melds + 1, taatsu, hasPair);
        counts[idx]++;
        counts[idx + 1]++;
        counts[idx + 2]++;
      }
      if (counts[idx] >= 2) {
        counts[idx] -= 2;
        if (!hasPair) scan(idx, melds, taatsu, true);
        scan(idx, melds, taatsu + 1, hasPair);
        counts[idx] += 2;
      }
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
      const saved = counts[idx];
      counts[idx] = 0;
      scan(idx + 1, melds, taatsu, hasPair);
      counts[idx] = saved;
    }

    scan(0, 0, 0, false);
    return best;
  }

  function estimateShanten(handTiles, meldsCount) {
    const counts = buildCounts(handTiles);
    let best = estimateStandardShanten(counts, meldsCount);
    if (meldsCount === 0) {
      let pairs = 0;
      let kinds = 0;
      for (let k = 0; k < 34; k++) {
        if (counts[k] > 0) kinds++;
        if (counts[k] >= 2) pairs++;
      }
      const cShanten = 6 - pairs + Math.max(0, 7 - kinds);
      if (cShanten < best) best = cShanten;

      let yKinds = 0;
      let hasYPair = false;
      for (const yk of T.YAOCHU_KINDS) {
        if (counts[yk] > 0) yKinds++;
        if (counts[yk] >= 2) hasYPair = true;
      }
      const kShanten = 13 - yKinds - (hasYPair ? 1 : 0);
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
