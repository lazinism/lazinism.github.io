(() => {
  'use strict';

  const { BASE_COMBAT_COST, PHASES } = window.AstraConstants;
  const { getCardDef, MONSTERS } = window.AstraCards;
  const { getCharacterById } = window.AstraCharacters;

  function rollD6() {
    return Math.floor(Math.random() * 6) + 1;
  }

  function randRange(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function getCombatCostLimit(player) {
    return BASE_COMBAT_COST + (player ? player.stars : 0);
  }

  function createCombat(state, attackerIdx, defenderIdx, monsterTemplate = null, resumeAfter = 'END_MOVING') {
    const attacker = state.players[attackerIdx];
    const defender = defenderIdx !== null ? state.players[defenderIdx] : null;
    const isMonster = Boolean(monsterTemplate);

    let monster = null;
    if (isMonster) {
      const tpl = monsterTemplate || MONSTERS[Math.floor(Math.random() * MONSTERS.length)];
      monster = {
        id: tpl.id,
        name: tpl.name,
        icon: tpl.icon,
        hp: tpl.maxHp,
        maxHp: tpl.maxHp,
        atk: tpl.atk,
        def: tpl.def,
        rewardCoins: tpl.rewardCoins,
      };
    }

    state.combat = {
      kind: isMonster ? 'monster' : 'pvp',
      attackerIdx,
      defenderIdx,
      monster,
      resumeAfter,
      atkLimit: getCombatCostLimit(attacker),
      defLimit: defender ? getCombatCostLimit(defender) : 0,
      atkCards: [],
      defCards: [],
      atkRoll: null,
      defChoice: null,
      defRoll: null,
      damage: 0,
      counterDamage: 0,
      ko: false,
      attackerKo: false,
      stolenCoins: 0,
      leaderBounty: 0,
    };

    state.phase = PHASES.COMBAT_ATTACK;
  }

  function resolveAttackRoll(state, selectedCardIndices, helpers) {
    const c = state.combat;
    const attacker = state.players[c.attackerIdx];
    const charDef = getCharacterById(attacker.charId);

    // Spend selected attack cards from attacker's hand (sorted descending to splice safely)
    const uniqueSorted = [...new Set(selectedCardIndices)]
      .filter((i) => i >= 0 && i < attacker.hand.length)
      .sort((a, b) => b - a);

    let spentCost = 0;
    const usedIds = [];
    const validIndices = [];
    for (let i = uniqueSorted.length - 1; i >= 0; i--) {
      const idx = uniqueSorted[i];
      const def = getCardDef(attacker.hand[idx]);
      if (def && def.category === 'attack' && spentCost + def.cost <= c.atkLimit) {
        spentCost += def.cost;
        validIndices.push(idx);
      }
    }

    validIndices.sort((a, b) => b - a).forEach((idx) => {
      const [cid] = attacker.hand.splice(idx, 1);
      usedIds.push(cid);
      helpers.onCardDiscarded(attacker, cid);
    });
    c.atkCards = usedIds;

    let bonus = 0;
    let noEvade = false;
    let recoilOnFail = 0;
    usedIds.forEach((cid) => {
      const def = getCardDef(cid);
      if (def.minBonus !== undefined) {
        bonus += randRange(def.minBonus, def.maxBonus);
      }
      if (def.flatBonus) bonus += def.flatBonus;
      if (def.noEvade) noEvade = true;
      if (cid === 'all_or_nothing') recoilOnFail += 2;
    });

    const initial = rollD6();
    const charAtk = charDef.atk;
    const passiveAtk = attacker.charId === 'alana' && attacker.alanaPassiveReady ? 3 : 0;
    const total = initial + bonus + charAtk + passiveAtk;

    c.atkRoll = {
      initial,
      bonus,
      charAtk,
      passiveAtk,
      total,
      noEvade,
      recoilOnFail,
    };

    if (c.kind === 'monster') {
      resolveMonsterDefense(state, helpers);
    } else {
      state.phase = PHASES.COMBAT_DEFEND;
    }
  }

  function resolveMonsterDefense(state, helpers) {
    const c = state.combat;
    const m = c.monster;
    const attacker = state.players[c.attackerIdx];
    const mInitial = rollD6();
    const defTotal = mInitial + m.def;
    const dmg = Math.max(1, c.atkRoll.total - defTotal);

    m.hp = Math.max(0, m.hp - dmg);
    c.defChoice = 'defend';
    c.defRoll = {
      initial: mInitial,
      bonus: 0,
      charDef: m.def,
      total: defTotal,
      evadeSuccess: false,
      shieldBlocked: false,
    };
    c.damage = dmg;
    c.ko = m.hp <= 0;

    if (c.ko) {
      attacker.coins += m.rewardCoins;
      attacker.monstersKilled += 1;
      helpers.drawCards(attacker, 1);
      helpers.addLog(`${attacker.name}이(가) ${m.name} 격파! (+${m.rewardCoins}🪙, 카드 1장)`);
      helpers.pushPopup(attacker.tileId, `+${m.rewardCoins}🪙`, '#fbbf24');
    } else {
      // Monster counterattack!
      const atkVal = rollD6() + m.atk;
      const pDefVal = rollD6() + getCharacterById(attacker.charId).def;
      const counterDmg = Math.max(1, atkVal - pDefVal);
      const dealt = helpers.applyDamage(attacker, counterDmg, null, 'monster');
      c.counterDamage = dealt;
      c.attackerKo = attacker.hp <= 0;
      helpers.addLog(`${m.name} 반격! ${attacker.name}에게 피해 ${dealt}`);
    }

    if (!c.ko && c.atkRoll.recoilOnFail > 0 && attacker.hp > 0) {
      helpers.applyDamage(attacker, c.atkRoll.recoilOnFail, null, 'recoil');
      c.attackerKo = attacker.hp <= 0;
    }

    state.phase = PHASES.COMBAT_RESULT;
  }

  function resolveDefenderChoice(state, choice, selectedCardIndices, helpers) {
    const c = state.combat;
    const attacker = state.players[c.attackerIdx];
    const defender = state.players[c.defenderIdx];
    const defChar = getCharacterById(defender.charId);

    const finalChoice = c.atkRoll.noEvade ? 'defend' : choice;
    c.defChoice = finalChoice;

    const uniqueSorted = [...new Set(selectedCardIndices)]
      .filter((i) => i >= 0 && i < defender.hand.length)
      .sort((a, b) => b - a);

    let spentCost = 0;
    const usedIds = [];
    const validIndices = [];
    for (let i = uniqueSorted.length - 1; i >= 0; i--) {
      const idx = uniqueSorted[i];
      const def = getCardDef(defender.hand[idx]);
      if (!def || def.category !== 'defense') continue;
      if (finalChoice === 'evade' && !def.evadeBonus) continue;
      if (finalChoice === 'defend' && def.evadeBonus) continue;
      if (spentCost + def.cost <= c.defLimit) {
        spentCost += def.cost;
        validIndices.push(idx);
      }
    }

    validIndices.sort((a, b) => b - a).forEach((idx) => {
      const [cid] = defender.hand.splice(idx, 1);
      usedIds.push(cid);
      helpers.onCardDiscarded(defender, cid);
    });
    c.defCards = usedIds;

    const initial = rollD6();

    if (finalChoice === 'evade') {
      let evadeMod = 0;
      usedIds.forEach((cid) => {
        const def = getCardDef(cid);
        if (def.evadeBonus) evadeMod += def.evadeBonus;
      });
      const evadeRoll = Math.min(6, initial + evadeMod);
      const atkInit = c.atkRoll.initial;
      const evadeSuccess = (atkInit < 6 && evadeRoll > atkInit) || (atkInit === 6 && evadeRoll === 6);

      if (evadeSuccess) {
        c.defRoll = {
          initial: evadeRoll,
          bonus: evadeMod,
          charDef: 0,
          total: evadeRoll,
          evadeSuccess: true,
          shieldBlocked: false,
        };
        c.damage = 0;
        c.ko = false;
        helpers.addLog(`${defender.name} 회피 성공! (${evadeRoll} vs ${atkInit})`);
        helpers.pushPopup(defender.tileId, 'EVADE!', '#22d3ee');
      } else {
        const rawDmg = c.atkRoll.total;
        const dealt = helpers.applyDamage(defender, rawDmg, c.attackerIdx, 'combat');
        c.defRoll = {
          initial: evadeRoll,
          bonus: evadeMod,
          charDef: 0,
          total: 0,
          evadeSuccess: false,
          shieldBlocked: dealt === 0 && rawDmg > 0,
        };
        c.damage = dealt;
        c.ko = defender.hp <= 0;
        helpers.addLog(`${defender.name} 회피 실패! ${dealt} 피해`);
      }
    } else {
      let bonus = 0;
      usedIds.forEach((cid) => {
        const def = getCardDef(cid);
        if (def.minBonus !== undefined) {
          bonus += randRange(def.minBonus, def.maxBonus);
        }
      });
      const defTotal = initial + bonus + defChar.def;
      const rawDmg = Math.max(1, c.atkRoll.total - defTotal);
      const dealt = helpers.applyDamage(defender, rawDmg, c.attackerIdx, 'combat');

      c.defRoll = {
        initial,
        bonus,
        charDef: defChar.def,
        total: defTotal,
        evadeSuccess: false,
        shieldBlocked: dealt === 0 && rawDmg > 0,
      };
      c.damage = dealt;
      c.ko = defender.hp <= 0;
      helpers.addLog(`${attacker.name}(${c.atkRoll.total}) vs ${defender.name} 방어(${defTotal}) → 피해 ${dealt}`);
    }

    if (c.ko) {
      const leaderIdx = helpers.getLeaderIdx();
      const steal = defender.coins > 0 ? Math.max(1, Math.floor(defender.coins * 0.4)) : 0;
      const actualSteal = Math.min(defender.coins, steal);
      defender.coins -= actualSteal;
      attacker.coins += actualSteal;
      attacker.kos += 1;
      c.stolenCoins = actualSteal;

      if (leaderIdx === c.defenderIdx) {
        attacker.coins += 3;
        c.leaderBounty = 3;
      }

      helpers.handlePlayerKO(defender);
      helpers.addLog(`💥 ${defender.name} 기절! ${attacker.name}이(가) ${actualSteal + c.leaderBounty}🪙 획득!`);
    } else if (c.atkRoll.recoilOnFail > 0 && attacker.hp > 0) {
      helpers.applyDamage(attacker, c.atkRoll.recoilOnFail, null, 'recoil');
      c.attackerKo = attacker.hp <= 0;
      if (c.attackerKo) helpers.handlePlayerKO(attacker);
    }

    state.phase = PHASES.COMBAT_RESULT;
  }

  window.AstraCombat = {
    getCombatCostLimit,
    createCombat,
    resolveAttackRoll,
    resolveDefenderChoice,
  };
})();
