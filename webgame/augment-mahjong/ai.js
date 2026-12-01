(() => {
  'use strict';

  const T = window.MjTiles;
  const H = window.MjHand;
  const A = window.MjAugments;

  function buildHandOpts(player) {
    return {
      halfJoker: A.hasAugment(player, 'gold_half_joker'),
      chiitoiMaster: A.hasAugment(player, 'gold_chiitoi_master'),
      miniKokushi: A.hasAugment(player, 'prism_mini_kokushi'),
      hand14: A.hasAugment(player, 'prism_hand_14'),
    };
  }

  function pickAugment(choices, player) {
    if (!choices || choices.length === 0) return null;
    let bestId = choices[0];
    let bestScore = -999;

    for (const id of choices) {
      const aug = A.getById(id);
      if (!aug) continue;
      let score = aug.aiWeight + Math.random() * 14;
      // Synergy tweaks
      if (id === 'silver_speed_meld' && A.hasAugment(player, 'gold_open_pinfu')) score += 15;
      if (id === 'gold_open_pinfu' && A.hasAugment(player, 'silver_speed_meld')) score += 15;
      if (id === 'prism_skyrocket' && A.hasAugment(player, 'prism_han_all_in')) score += 18;
      if (id === 'gold_chiitoi_master' && A.hasAugment(player, 'prism_wild_joker')) score += 12;
      if (id === 'gold_open_suuankou' && A.hasAugment(player, 'silver_speed_meld')) score += 18;
      if (id === 'gold_yakuman_promotion' && A.hasAugment(player, 'silver_honor_pair_deal')) score += 18;
      if (id === 'prism_yakuman_overload' && A.hasAugment(player, 'silver_kazoe_discount')) score += 20;
      if (id === 'prism_yakuman_starter' && A.hasAugment(player, 'prism_mini_kokushi')) score += 15;
      if (score > bestScore) {
        bestScore = score;
        bestId = id;
      }
    }
    return bestId;
  }

  function tileKeepValue(tile, allHand, player, seatWindKind, roundWindKind, doraTargets) {
    if (T.isWild(tile)) return 9999;
    if (A.hasAugment(player, 'gold_half_joker') && tile.kind === T.HAKU_KIND) return 900;

    const k = tile.kind;
    let score = 0;

    if (tile.red) score += 28;
    if (doraTargets.includes(k)) score += 26;

    // Augment preferences
    if (A.hasAugment(player, 'gold_even_heaven')) {
      score += T.isEvenNumberKind(k) ? 24 : -22;
    }
    if (A.hasAugment(player, 'prism_mini_kokushi')) {
      score += T.isYaochuKind(k) ? 25 : -15;
    }
    if (A.hasAugment(player, 'prism_all_terminals_dora') && T.isNumberKind(k)) {
      const n = T.getNumber(k);
      if (n === 1 || n === 5 || n === 9) score += 20;
    }
    if (A.hasAugment(player, 'gold_yakuman_promotion') && T.isYaochuKind(k)) {
      score += T.isDragonKind(k) ? 26 : 16;
    }

    // Count copies and neighbors
    let same = 0;
    let adj1 = 0;
    let adj2 = 0;
    for (const t of allHand) {
      if (t.id === tile.id || T.isWild(t)) continue;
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

  function chooseExchangeTiles(player, maxCount, exactCount, seatWindKind, roundWindKind, doraTargets) {
    const candidates = player.hand.filter((t) => !T.isWild(t));
    const scored = candidates.map((t) => ({
      tile: t,
      val: tileKeepValue(t, player.hand, player, seatWindKind, roundWindKind, doraTargets),
    }));
    scored.sort((a, b) => a.val - b.val);

    let pickCount = exactCount ? maxCount : 0;
    if (!exactCount) {
      // Mini mulligan: swap up to 2 low-value tiles
      for (let i = 0; i < Math.min(maxCount, scored.length); i++) {
        if (scored[i].val < 12) pickCount++;
      }
    }

    const tileIds = scored.slice(0, pickCount).map((s) => s.tile.id);

    // Preferred suit for Shura Mulligan
    const suitCounts = [0, 0, 0];
    player.hand.forEach((t) => {
      if (!tileIds.includes(t.id) && T.isNumberKind(t.kind)) {
        suitCounts[T.getSuitIndex(t.kind)]++;
      }
    });
    let preferredSuit = 0;
    if (suitCounts[1] > suitCounts[preferredSuit]) preferredSuit = 1;
    if (suitCounts[2] > suitCounts[preferredSuit]) preferredSuit = 2;

    return { tileIds, preferredSuit };
  }

  function collectRiichiThreats(state, mySeat) {
    const safeKinds = new Set();
    let hasThreat = false;
    const openRiichiWaitKinds = new Set();

    state.players.forEach((p, idx) => {
      if (idx === mySeat) return;
      if (p.riichi || p.openRiichi) {
        hasThreat = true;
        p.discards.forEach((d) => safeKinds.add(d.kind));
        if (p.openRiichi && p.knownWaits) {
          p.knownWaits.forEach((w) => openRiichiWaitKinds.add(w));
        }
      }
    });
    return { hasThreat, safeKinds, openRiichiWaitKinds };
  }

  function shouldRerollDraw(player, drawnTile, state) {
    if (!drawnTile || T.isWild(drawnTile)) return false;
    if (!A.hasAugment(player, 'prism_fate_reroll') || player.rerollsLeft <= 0) return false;
    if (player.riichi || player.openRiichi) return true; // In Riichi and didn't Tsumo -> always reroll!

    const opts = buildHandOpts(player);
    const before = H.estimateShanten(player.hand.filter((t) => t.id !== drawnTile.id), player.melds.length, opts);
    const after = H.estimateShanten(player.hand, player.melds.length, opts);
    // Reroll if drawn tile didn't improve shanten and we're close to winning
    if (after >= before && before <= 2) return true;
    return false;
  }

  function chooseDiscardAndRiichi(player, state, seatIdx) {
    const opts = buildHandOpts(player);
    const meldsCount = player.melds.length;
    const forbidden = new Set(player.forbiddenDiscardKinds || []);
    const { hasThreat, safeKinds, openRiichiWaitKinds } = collectRiichiThreats(state, seatIdx);
    const doraTargets = state.doraIndicators.map((d) => T.nextDoraKind(d.kind));
    const seatWindKind = 27 + ((seatIdx - state.dealerIndex + 4) % 4);
    const roundWindKind = 27 + state.roundWind;

    // Filter legal discardable tiles (never Wild Joker, respect kuikae unless forced)
    let legal = player.hand.filter((t) => !T.isWild(t) && !forbidden.has(t.kind));
    if (legal.length === 0) {
      legal = player.hand.filter((t) => !T.isWild(t));
    }
    if (legal.length === 0) {
      return { tileId: player.hand[0].id, riichiMode: null };
    }

    // Check current shanten
    const minShanten = H.estimateShanten(player.hand, meldsCount, opts);
    const isMenzen = player.melds.every((m) => m.type === 'ankan');
    const canDeclareRiichi =
      isMenzen &&
      !player.riichi &&
      !player.openRiichi &&
      player.score >= 1000 &&
      state.liveWall.length >= 4 &&
      !A.hasAugment(player, 'gold_dama_master');

    // Group by tile kind to avoid redundant evaluations
    const seenKinds = new Map();
    for (const tile of legal) {
      if (!seenKinds.has(tile.kind) || (!tile.red && seenKinds.get(tile.kind).red)) {
        seenKinds.set(tile.kind, tile);
      }
    }

    let bestChoice = null;
    let bestScore = -1e9;

    // Count visible tiles on table to estimate live wait count
    const visibleCounts = new Array(34).fill(0);
    state.players.forEach((p) => {
      p.discards.forEach((d) => { if (d.kind < 34) visibleCounts[d.kind]++; });
      p.melds.forEach((m) => m.tiles.forEach((t) => { if (t.kind < 34) visibleCounts[t.kind]++; }));
    });
    state.doraIndicators.forEach((d) => { if (d.kind < 34) visibleCounts[d.kind]++; });
    player.hand.forEach((t) => { if (t.kind < 34) visibleCounts[t.kind]++; });

    seenKinds.forEach((tile) => {
      const remaining = player.hand.filter((t) => t.id !== tile.id);
      const s = H.estimateShanten(remaining, meldsCount, opts);
      let score = -s * 1000;

      // Keep high-value tiles (reverse of keepValue)
      score -= tileKeepValue(tile, player.hand, player, seatWindKind, roundWindKind, doraTargets);

      // Avoid dealing into Open Riichi!
      if (openRiichiWaitKinds.has(tile.kind)) {
        score -= 50000;
      }

      // Defensive fold when Riichi threat exists and we are far from Tenpai
      if (hasThreat && s >= 2) {
        if (safeKinds.has(tile.kind)) score += 380;
        if (visibleCounts[tile.kind] >= 3) score += 220;
        if (T.isHonorKind(tile.kind) && visibleCounts[tile.kind] >= 2) score += 180;
      }

      // If Tenpai (s <= 0), verify actual waits & ukeire
      let waits = [];
      if (s <= 0) {
        waits = H.getTenpaiWaits(remaining, meldsCount, opts);
        if (waits.length > 0) {
          let liveWaits = 0;
          waits.forEach((w) => {
            liveWaits += Math.max(0, 4 - visibleCounts[w]);
          });
          score += 500 + liveWaits * 45 + waits.length * 20;
          // Check furiten penalty for discarding a self-discarded wait
          const riverKinds = new Set(player.discards.map((d) => d.kind));
          const isFuriten = waits.some((w) => riverKinds.has(w));
          if (isFuriten) score -= 180;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestChoice = { tile, waits, shantenAfter: s };
      }
    });

    let riichiMode = null;
    if (canDeclareRiichi && bestChoice && bestChoice.waits.length > 0) {
      const hasOpenRiichi = A.hasAugment(player, 'gold_open_riichi');
      if (hasOpenRiichi && (bestChoice.waits.length >= 2 || Math.random() < 0.65)) {
        riichiMode = 'open';
      } else {
        riichiMode = 'normal';
      }
    }

    return {
      tileId: bestChoice ? bestChoice.tile.id : legal[0].id,
      riichiMode,
    };
  }

  function chooseReaction(player, options, state, seatIdx) {
    // Priority: Ron > Kan > Pon > Chii
    if (options.ron) {
      return { action: 'RON' };
    }

    const opts = buildHandOpts(player);
    const currShanten = H.estimateShanten(player.hand, player.melds.length, opts);
    const hasSpeedMeld = A.hasAugment(player, 'silver_speed_meld');
    const hasOpenPinfu = A.hasAugment(player, 'gold_open_pinfu');
    const hasHonorLover = A.hasAugment(player, 'silver_honor_lover');
    const hasKanFrenzy = A.hasAugment(player, 'gold_kan_frenzy');
    const hasDamaMaster = A.hasAugment(player, 'gold_dama_master');
    const hasOpenSuuankou = A.hasAugment(player, 'gold_open_suuankou');
    const hasYakumanPromo = A.hasAugment(player, 'gold_yakuman_promotion');

    const seatWindKind = 27 + ((seatIdx - state.dealerIndex + 4) % 4);
    const roundWindKind = 27 + state.roundWind;

    // Daiminkan
    if (options.kan && (hasKanFrenzy || hasOpenSuuankou || hasYakumanPromo || currShanten <= 1)) {
      if (!player.riichi && !player.openRiichi) {
        return { action: 'KAN' };
      }
    }

    // Pon
    if (options.pon && !player.riichi && !player.openRiichi) {
      const k = options.discardKind;
      const isYakuhai = k >= 31 || k === seatWindKind || k === roundWindKind;
      const isSimple = T.isSimpleKind(k);
      const shouldKeepClosed = hasDamaMaster && currShanten <= 1 && !isYakuhai && !hasOpenSuuankou;
      if (!shouldKeepClosed) {
        if (hasOpenSuuankou && !player.melds.some((m) => m.type === 'chii')) {
          return { action: 'PON' };
        }
        if (hasYakumanPromo && T.isYaochuKind(k)) {
          return { action: 'PON' };
        }
        if (isYakuhai && (hasHonorLover || hasSpeedMeld || currShanten <= 2 || Math.random() < 0.85)) {
          return { action: 'PON' };
        }
        if ((hasSpeedMeld || isSimple) && currShanten <= 1) {
          return { action: 'PON' };
        }
      }
    }

    // Chii
    if (options.chii && options.chii.length > 0 && !player.riichi && !player.openRiichi) {
      if (hasSpeedMeld || hasOpenPinfu || currShanten === 1) {
        if (!(hasDamaMaster && currShanten <= 1)) {
          // Pick chii combo that lowers shanten most
          let bestCombo = null;
          let bestS = currShanten;
          for (const combo of options.chii) {
            const rem = player.hand.filter((t) => t.id !== combo[0].id && t.id !== combo[1].id);
            const afterS = H.estimateShanten(rem, player.melds.length + 1, opts);
            if (afterS < bestS) {
              bestS = afterS;
              bestCombo = combo;
            }
          }
          if (bestCombo) {
            return { action: 'CHII', comboIds: bestCombo.map((t) => t.id) };
          }
        }
      }
    }

    return { action: 'SKIP' };
  }

  function chooseSelfKan(player, kanOptions) {
    if (!kanOptions || kanOptions.length === 0) return null;
    if (A.hasAugment(player, 'gold_kan_frenzy')) return kanOptions[0];
    if (player.riichi || player.openRiichi) {
      // Only Ankan in Riichi if it doesn't change waits (we already filter legal Riichi ankans before calling!)
      return kanOptions[0];
    }
    return kanOptions[0];
  }

  window.MjAI = {
    pickAugment,
    chooseExchangeTiles,
    shouldRerollDraw,
    chooseDiscardAndRiichi,
    chooseReaction,
    chooseSelfKan,
    buildHandOpts,
  };
})();
