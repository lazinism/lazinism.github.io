(() => {
  'use strict';

  const T = window.MjTiles;
  const H = window.MjHand;

  function tileKeepValue(tile, allHand, seatWindKind, roundWindKind, doraTargets) {
    const k = tile.kind;
    let score = 0;
    if (tile.red) score += 28;
    if (doraTargets.includes(k)) score += 26;

    let same = 0;
    let adj1 = 0;
    let adj2 = 0;
    for (const t of allHand) {
      if (t.id === tile.id) continue;
      if (t.kind === k) same++;
      if (k <= 26 && t.kind <= 26 && T.getSuitIndex(k) === T.getSuitIndex(t.kind)) {
        const diff = Math.abs(t.kind - k);
        if (diff === 1) adj1++;
        if (diff === 2) adj2++;
      }
    }
    score += same * 22 + adj1 * 15 + adj2 * 7;

    if (k >= 27) {
      const isYaku = k >= 31 || k === seatWindKind || k === roundWindKind;
      score += isYaku ? 12 : -14;
      if (same === 0) score -= 10;
    } else {
      const n = T.getNumber(k);
      if (n >= 3 && n <= 7) score += 8;
      else if (n === 1 || n === 9) score -= 7;
    }
    return score;
  }

  function collectRiichiThreats(state, mySeat) {
    const safeKinds = new Set();
    let hasThreat = false;
    state.players.forEach((p, idx) => {
      if (idx !== mySeat && p.riichi) {
        hasThreat = true;
        p.discards.forEach((d) => safeKinds.add(d.kind));
      }
    });
    return { hasThreat, safeKinds };
  }

  function chooseDiscardAndRiichi(player, state, seatIdx) {
    const meldsCount = player.melds.length;
    const forbidden = new Set(player.forbiddenDiscardKinds || []);
    const { hasThreat, safeKinds } = collectRiichiThreats(state, seatIdx);
    const doraTargets = state.doraIndicators.map((d) => T.nextDoraKind(d.kind));
    const seatWindKind = 27 + ((seatIdx - state.dealerIndex + 4) % 4);
    const roundWindKind = 27 + state.roundWind;

    let legal = player.hand.filter((t) => !forbidden.has(t.kind));
    if (legal.length === 0) legal = player.hand;

    const isMenzen = player.melds.every((m) => m.type === 'ankan');
    const canRiichi = isMenzen && !player.riichi && player.score >= 1000 && state.liveWall.length >= 4;

    const seenKinds = new Map();
    for (const tile of legal) {
      if (!seenKinds.has(tile.kind) || (!tile.red && seenKinds.get(tile.kind).red)) {
        seenKinds.set(tile.kind, tile);
      }
    }

    const visibleCounts = new Array(34).fill(0);
    state.players.forEach((p) => {
      p.discards.forEach((d) => { if (d.kind < 34) visibleCounts[d.kind]++; });
      p.melds.forEach((m) => m.tiles.forEach((t) => { if (t.kind < 34) visibleCounts[t.kind]++; }));
    });
    state.doraIndicators.forEach((d) => { if (d.kind < 34) visibleCounts[d.kind]++; });
    player.hand.forEach((t) => { if (t.kind < 34) visibleCounts[t.kind]++; });

    let bestChoice = null;
    let bestScore = -1e9;

    seenKinds.forEach((tile) => {
      const remaining = player.hand.filter((t) => t.id !== tile.id);
      const s = H.estimateShanten(remaining, meldsCount);
      let score = -s * 1000 - tileKeepValue(tile, player.hand, seatWindKind, roundWindKind, doraTargets);

      if (hasThreat && s >= 2) {
        if (safeKinds.has(tile.kind)) score += 380;
        if (visibleCounts[tile.kind] >= 3) score += 220;
        if (T.isHonorKind(tile.kind) && visibleCounts[tile.kind] >= 2) score += 180;
      }

      let waits = [];
      if (s <= 0) {
        waits = H.getTenpaiWaits(remaining, meldsCount);
        if (waits.length > 0) {
          let liveWaits = 0;
          waits.forEach((w) => { liveWaits += Math.max(0, 4 - visibleCounts[w]); });
          score += 500 + liveWaits * 45 + waits.length * 20;
          const riverKinds = new Set(player.discards.map((d) => d.kind));
          if (waits.some((w) => riverKinds.has(w))) score -= 180;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestChoice = { tile, waits };
      }
    });

    const declareRiichi = Boolean(canRiichi && bestChoice && bestChoice.waits.length > 0);
    return {
      tileId: bestChoice ? bestChoice.tile.id : legal[0].id,
      declareRiichi,
    };
  }

  function chooseReaction(player, options, state, seatIdx) {
    if (options.ron) return { action: 'RON' };
    if (player.riichi) return { action: 'SKIP' };

    const currShanten = H.estimateShanten(player.hand, player.melds.length);
    const seatWindKind = 27 + ((seatIdx - state.dealerIndex + 4) % 4);
    const roundWindKind = 27 + state.roundWind;

    if (options.kan && currShanten <= 1) return { action: 'KAN' };

    if (options.pon) {
      const k = options.discardKind;
      const isYakuhai = k >= 31 || k === seatWindKind || k === roundWindKind;
      const isSimple = T.isSimpleKind(k);
      if (isYakuhai && (currShanten <= 2 || Math.random() < 0.85)) return { action: 'PON' };
      if (isSimple && currShanten <= 1) return { action: 'PON' };
    }

    if (options.chii && options.chii.length > 0 && currShanten === 1) {
      let bestCombo = null;
      let bestS = currShanten;
      for (const combo of options.chii) {
        const rem = player.hand.filter((t) => t.id !== combo[0].id && t.id !== combo[1].id);
        const afterS = H.estimateShanten(rem, player.melds.length + 1);
        if (afterS < bestS) {
          bestS = afterS;
          bestCombo = combo;
        }
      }
      if (bestCombo) return { action: 'CHII', comboIds: bestCombo.map((t) => t.id) };
    }

    return { action: 'SKIP' };
  }

  function chooseSelfKan(kanOptions) {
    return (kanOptions && kanOptions.length > 0) ? kanOptions[0] : null;
  }

  window.MjAI = {
    chooseDiscardAndRiichi,
    chooseReaction,
    chooseSelfKan,
  };
})();
