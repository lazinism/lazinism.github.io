(() => {
  'use strict';

  const { STAR_COSTS } = window.AstraConstants;
  const { getCardDef } = window.AstraCards;
  const { getTile, bestBranchToward, HOME_TILE_IDS, CENTER_TILE_ID, TILES } = window.AstraBoard;
  const { getCombatCostLimit } = window.AstraCombat;

  function getLeaderIdx(players) {
    let best = 0;
    for (let i = 1; i < players.length; i++) {
      if (
        players[i].stars > players[best].stars ||
        (players[i].stars === players[best].stars && players[i].coins > players[best].coins)
      ) {
        best = i;
      }
    }
    return best;
  }

  function decidePreRollAction(state, playerIdx) {
    const p = state.players[playerIdx];

    // 1. Use Active Skill if ready and helpful
    if (p.skillCd === 0) {
      if (p.charId === 'ren' && (p.hp <= 5 || p.shieldCount === 0)) {
        return { type: 'USE_SKILL', targetIdx: playerIdx };
      }
      if (p.charId === 'mimi' && p.hand.length >= 2) {
        return { type: 'USE_SKILL' };
      }
      if (p.charId === 'parunan' && p.coins >= 4 && p.hand.length < 5) {
        return { type: 'USE_SKILL' };
      }
      if (p.charId === 'fanny' || p.charId === 'komachi' || p.charId === 'alana') {
        return { type: 'USE_SKILL' };
      }
    }

    // 2. Play an Effect Card if allowed
    if (p.effectPlaysLeft > 0) {
      const leaderIdx = getLeaderIdx(state.players);
      const enemies = state.players
        .map((pl, idx) => ({ pl, idx }))
        .filter((e) => e.idx !== playerIdx && e.pl.koTurns === 0);

      for (let i = 0; i < p.hand.length; i++) {
        const cid = p.hand[i];
        const def = getCardDef(cid);
        if (!def || def.category !== 'effect') continue;

        if ((cid === 'heal_potion' || cid === 'deluxe_bento') && p.hp <= p.maxHp - 3) {
          return { type: 'PLAY_CARD', cardIndex: i };
        }
        if (cid === 'bad_bento' && enemies.length > 0) {
          const target = enemies.find((e) => e.idx === leaderIdx) || enemies[0];
          return { type: 'PLAY_CARD', cardIndex: i, targetPlayerIdx: target.idx };
        }
        if (cid === 'soul_link' && !p.soulLink && enemies.length > 0) {
          const target = enemies.find((e) => e.idx === leaderIdx) || enemies[0];
          return { type: 'PLAY_CARD', cardIndex: i, targetPlayerIdx: target.idx };
        }
        if (cid === 'smart_dice') {
          const needCoins = p.stars < 3 ? STAR_COSTS[p.stars] : 99;
          const homeId = HOME_TILE_IDS[playerIdx];
          for (let roll = 1; roll <= 6; roll++) {
            const tileAfter = simulateSteps(p.tileId, roll, homeId);
            if (p.coins >= needCoins && tileAfter === homeId) {
              return { type: 'PLAY_CARD', cardIndex: i, smartRoll: roll };
            }
          }
        }
        if (cid === 'time_bomb' || cid === 'random_portal') {
          if (cid === 'time_bomb') return { type: 'PLAY_CARD', cardIndex: i };
        }
        if (cid === 'barricade' || cid === 'coin_trap') {
          const targetTile = pickHazardTile(state, playerIdx);
          if (targetTile !== null) {
            return { type: 'PLAY_CARD', cardIndex: i, targetTileId: targetTile };
          }
        }
      }
    }

    return { type: 'ROLL_DICE' };
  }

  function simulateSteps(startTile, steps, preferTargetId) {
    let cur = startTile;
    for (let s = 0; s < steps; s++) {
      const t = getTile(cur);
      if (t.next.length === 1) cur = t.next[0];
      else cur = bestBranchToward(cur, preferTargetId);
    }
    return cur;
  }

  function pickHazardTile(state, selfIdx) {
    const candidates = [];
    state.players.forEach((pl, idx) => {
      if (idx === selfIdx || pl.koTurns > 0) return;
      const t = getTile(pl.tileId);
      const ahead = t.next[0];
      if (ahead !== undefined && !state.hazards[ahead]) {
        candidates.push(ahead);
      }
    });
    if (candidates.length > 0) return candidates[0];
    const open = TILES.filter((t) => t.type !== 'home' && !state.hazards[t.id]);
    return open.length > 0 ? open[Math.floor(Math.random() * open.length)].id : null;
  }

  function decideBranch(state, playerIdx) {
    const p = state.players[playerIdx];
    const tile = getTile(p.tileId);
    const needCoins = p.stars < 3 ? STAR_COSTS[p.stars] : 99;
    const homeId = HOME_TILE_IDS[playerIdx];

    if (p.coins >= needCoins) {
      return bestBranchToward(tile.id, homeId);
    }

    // Otherwise head toward Center Check Point or nearest home
    if (tile.id !== CENTER_TILE_ID) {
      return bestBranchToward(tile.id, CENTER_TILE_ID);
    }
    return bestBranchToward(tile.id, homeId);
  }

  function decideHomePrompt(state, playerIdx) {
    const p = state.players[playerIdx];
    const needCoins = p.stars < 3 ? STAR_COSTS[p.stars] : 99;
    if (p.coins >= needCoins) return 'PROMOTE';
    if (p.hp <= p.maxHp - 2 && state.moving && state.moving.stepsLeft <= 2) return 'REST';
    return 'PASS';
  }

  function decideDuel(state, attackerIdx, defenderIdx) {
    const atk = state.players[attackerIdx];
    const def = state.players[defenderIdx];
    if (atk.hp <= 3) return false;
    if (def.hp <= 4) return true;
    const leaderIdx = getLeaderIdx(state.players);
    if (defenderIdx === leaderIdx && atk.hp >= 6) return true;
    return atk.hp >= def.hp + 1 && Math.random() < 0.65;
  }

  function decideAttackCards(state) {
    const c = state.combat;
    const p = state.players[c.attackerIdx];
    const limit = getCombatCostLimit(p);
    let spent = 0;
    const picked = [];

    p.hand.forEach((cid, idx) => {
      const def = getCardDef(cid);
      if (!def || def.category !== 'attack') return;
      if (cid === 'all_or_nothing' && p.hp <= 3) return;
      if (spent + def.cost <= limit) {
        spent += def.cost;
        picked.push(idx);
      }
    });
    return picked;
  }

  function decideDefense(state) {
    const c = state.combat;
    const p = state.players[c.defenderIdx];
    const limit = getCombatCostLimit(p);
    const atkInit = c.atkRoll.initial;
    const hasDefCard = p.hand.some((cid) => {
      const d = getCardDef(cid);
      return d && d.category === 'defense' && !d.evadeBonus;
    });
    const evadeIdx = p.hand.findIndex((cid) => cid === 'evade_step');

    let choice = 'defend';
    if (!c.atkRoll.noEvade) {
      if ((atkInit <= 2 && !hasDefCard) || (p.hp <= 2 && atkInit <= 3) || (evadeIdx >= 0 && atkInit <= 4)) {
        choice = 'evade';
      }
    }

    const picked = [];
    let spent = 0;
    p.hand.forEach((cid, idx) => {
      const d = getCardDef(cid);
      if (!d || d.category !== 'defense') return;
      if (choice === 'evade' && d.evadeBonus && spent + d.cost <= limit) {
        spent += d.cost;
        picked.push(idx);
      } else if (choice === 'defend' && !d.evadeBonus && spent + d.cost <= limit) {
        spent += d.cost;
        picked.push(idx);
      }
    });

    return { choice, cardIndices: picked };
  }

  function decideShop(state, playerIdx) {
    const p = state.players[playerIdx];
    const discount = p.charId === 'parunan' ? 1 : 0;
    const shop = state.shop;
    if (!shop) return [];
    const buys = [];
    let coinsLeft = p.coins;
    let limit = shop.buysLeft;

    for (let i = 0; i < shop.items.length && limit > 0; i++) {
      const item = shop.items[i];
      if (!item || item.sold) continue;
      const price = Math.max(1, item.price - discount);
      const keepReserve = p.stars < 3 && p.coins >= STAR_COSTS[p.stars] ? STAR_COSTS[p.stars] : 0;
      if (coinsLeft - price >= keepReserve && p.hand.length + buys.length < 6) {
        coinsLeft -= price;
        limit -= 1;
        buys.push(i);
      }
    }
    return buys;
  }

  function decideDiscard(player, countNeeded) {
    // Discard lowest-priority cards first (keep attack/defense/smart_dice/counter)
    const priority = { counter: 5, effect: 2, attack: 3, defense: 3 };
    const scored = player.hand.map((cid, idx) => {
      const d = getCardDef(cid);
      let score = d ? (priority[d.category] || 1) : 1;
      if (cid === 'smart_dice' || cid === 'bad_bento') score = 4;
      return { idx, score };
    });
    scored.sort((a, b) => a.score - b.score);
    return scored.slice(0, countNeeded).map((s) => s.idx);
  }

  function decideCounter(player) {
    const idx = player.hand.findIndex((cid) => cid === 'eye_for_eye' || cid === 'barrier');
    return idx >= 0 ? idx : null;
  }

  window.AstraAI = {
    decidePreRollAction,
    decideBranch,
    decideHomePrompt,
    decideDuel,
    decideAttackCards,
    decideDefense,
    decideShop,
    decideDiscard,
    decideCounter,
  };
})();
