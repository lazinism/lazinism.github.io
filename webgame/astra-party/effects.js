(() => {
  'use strict';

  const { PHASES, STAR_COSTS } = window.AstraConstants;
  const { getCharacterById } = window.AstraCharacters;
  const { getCardDef, pickShopInventory, EVENT_CARDS, MONSTERS, buildDeck } = window.AstraCards;
  const { getTile, HOME_TILE_IDS, PORTAL_TILE_IDS } = window.AstraBoard;
  const { createCombat } = window.AstraCombat;

  function drawCards(state, player, count, helpers) {
    for (let i = 0; i < count; i++) {
      if (state.deck.length === 0) {
        state.deck = buildDeck();
      }
      const cid = state.deck.pop();
      if (cid) player.hand.push(cid);
    }
    if (count > 0) helpers.sfx('card');
  }

  function onCardDiscarded(state, player, _cardId, helpers) {
    if (player.charId === 'mimi') {
      player.coins += 1;
      helpers.pushPopup(player.tileId, '+1🪙 (페이백)', '#fb7185');
    }
  }

  function applyDamage(state, target, amount, sourceIdx, reason, helpers, fromSoulLink = false) {
    if (!target || target.koTurns > 0 || amount <= 0) return 0;

    if (target.shieldCount > 0 && reason !== 'recoil') {
      target.shieldCount -= 1;
      helpers.pushPopup(target.tileId, '🛡 실드 방어!', '#38bdf8');
      helpers.addLog(`🛡️ ${target.name}의 아크 실드가 피해(${amount})를 무효화했습니다!`);
      helpers.sfx('defend');
      return 0;
    }

    target.hp = Math.max(0, target.hp - amount);
    if (target.charId === 'alana') {
      target.alanaDamagedThisRound = true;
      target.alanaPassiveReady = false;
    }
    helpers.pushPopup(target.tileId, `-${amount}❤`, '#fb7185');

    if (!fromSoulLink && target.soulLink) {
      const partner = state.players[target.soulLink.partnerIdx];
      if (partner && partner.koTurns === 0) {
        helpers.addLog(`🔗 운명 공유로 ${partner.name}에게도 피해 ${amount} 전달!`);
        applyDamage(state, partner, amount, sourceIdx, 'soul_link', helpers, true);
        if (partner.hp <= 0) handlePlayerKO(state, partner, helpers);
      }
    }
    return amount;
  }

  function handlePlayerKO(state, player, helpers) {
    if (player.koTurns > 0) return;
    player.hp = 0;
    player.koTurns = 1;
    player.koFails = 0;
    player.hasBomb = false;
    player.tileId = HOME_TILE_IDS[player.idx];
    helpers.pushPopup(player.tileId, '💫 KO!', '#fb7185');
    helpers.sfx('ko');
  }

  function openShop(state, player, resumePhase, helpers) {
    if (player.charId === 'parunan') {
      player.coins += 1;
      helpers.pushPopup(player.tileId, '+1🪙 (상인)', '#c084fc');
    }
    const inv = pickShopInventory(3).map((cid) => ({
      cardId: cid,
      price: getCardDef(cid).shopPrice,
      sold: false,
    }));
    state.shop = {
      playerIdx: player.idx,
      items: inv,
      buysLeft: player.charId === 'parunan' ? 2 : 1,
      resumePhase,
    };
    state.phase = PHASES.SHOP;
  }

  function useCharacterSkill(state, playerIdx, targetIdx, helpers) {
    const p = state.players[playerIdx];
    const charDef = getCharacterById(p.charId);
    if (p.skillCd > 0 || p.koTurns > 0) return false;

    p.skillCd = charDef.cooldown;
    helpers.sfx('skill');
    helpers.addLog(`⚡ ${p.name} 스킬 발동: [${charDef.activeName}]`);

    if (p.charId === 'mimi') {
      const n = p.hand.length;
      const discarded = p.hand.splice(0, n);
      discarded.forEach((cid) => onCardDiscarded(state, p, cid, helpers));
      drawCards(state, p, n + 1, helpers);
      helpers.pushPopup(p.tileId, `셔플 ${n + 1}장!`, '#fb7185');
    } else if (p.charId === 'fanny') {
      p.fannyExtraEvent = true;
      helpers.pushPopup(p.tileId, '🔍 턴 종료 이벤트 예약!', '#fbbf24');
    } else if (p.charId === 'ren') {
      const target = state.players[targetIdx ?? playerIdx] || p;
      target.shieldCount += 1;
      drawCards(state, p, 1, helpers);
      helpers.pushPopup(target.tileId, '🛡️ 아크 실드!', '#38bdf8');
      if (p.hp <= Math.floor(p.maxHp / 2)) {
        p.coins += 2;
        p.hp = Math.min(p.maxHp, p.hp + 1);
        helpers.addLog(`🎮 [역전의 승부사] 발동! ${p.name} +2🪙 & HP +1`);
      }
    } else if (p.charId === 'parunan') {
      openShop(state, p, PHASES.TURN_ACTION, helpers);
      return true;
    } else if (p.charId === 'komachi') {
      p.effectPlaysLeft += 1;
      drawCards(state, p, 1, helpers);
      helpers.pushPopup(p.tileId, '🥷 효과카드 +1회!', '#34d399');
    } else if (p.charId === 'alana') {
      p.immuneTurns = 1;
      p.alanaDamagedThisRound = false;
      p.alanaPassiveReady = true;
      helpers.pushPopup(p.tileId, '🔔 정적의 결계!', '#a5b4fc');
    }

    return true;
  }

  function applyCardCopyCheck(state, player, cardId, helpers) {
    if (player.charId !== 'komachi') return;
    player.komachiEffectCount = (player.komachiEffectCount || 0) + 1;
    if (player.komachiEffectCount % 3 === 0) {
      player.hand.push(cardId);
      const def = getCardDef(cardId);
      helpers.addLog(`🥷 [잔영 복사] 발동! [${def.name}] 1장 손패에 복제!`);
      helpers.pushPopup(player.tileId, '잔영 복사!', '#34d399');
    }
  }

  function executeOffensiveEffect(state, casterIdx, targetIdx, cardId, helpers) {
    const caster = state.players[casterIdx];
    const target = state.players[targetIdx];
    if (!target || target.koTurns > 0) return;

    if (cardId === 'bad_bento') {
      const dealt = applyDamage(state, target, 3, casterIdx, 'effect', helpers);
      helpers.addLog(`🌶️ ${caster.name}의 매운 폭탄빵! ${target.name}에게 피해 ${dealt}`);
      if (target.hp <= 0) handlePlayerKO(state, target, helpers);
    } else if (cardId === 'soul_link') {
      caster.soulLink = { partnerIdx: targetIdx, turns: 3 };
      target.soulLink = { partnerIdx: casterIdx, turns: 3 };
      helpers.addLog(`🔗 ${caster.name} ↔ ${target.name} 3턴간 운명 공유 연결!`);
      helpers.pushPopup(target.tileId, '🔗 운명 공유!', '#e879f9');
    }
  }

  function playEffectCard(state, playerIdx, cardIndex, extra, helpers) {
    const p = state.players[playerIdx];
    if (p.effectPlaysLeft <= 0 || cardIndex < 0 || cardIndex >= p.hand.length) return false;
    const cardId = p.hand[cardIndex];
    const def = getCardDef(cardId);
    if (!def || def.category !== 'effect') return false;

    p.hand.splice(cardIndex, 1);
    p.effectPlaysLeft -= 1;
    onCardDiscarded(state, p, cardId, helpers);
    applyCardCopyCheck(state, p, cardId, helpers);
    helpers.sfx('card');

    if (cardId === 'smart_dice') {
      const val = Math.max(1, Math.min(6, Number(extra.smartRoll) || 1));
      p.forcedRoll = val;
      helpers.addLog(`🎯 ${p.name}이(가) [정밀 주사위]로 이동 눈 ${val} 예약!`);
      helpers.pushPopup(p.tileId, `예약 🎲${val}`, '#22d3ee');
      return 'OK';
    }
    if (cardId === 'heal_potion') {
      p.hp = Math.min(p.maxHp, p.hp + 3);
      helpers.addLog(`💊 ${p.name} HP +3 회복 (${p.hp}/${p.maxHp})`);
      helpers.pushPopup(p.tileId, '+3❤', '#34d399');
      return 'OK';
    }
    if (cardId === 'deluxe_bento') {
      p.hp = Math.min(p.maxHp, p.hp + 4);
      p.coins += 2;
      helpers.addLog(`🍱 ${p.name} 특제 만찬! HP +4, 코인 +2`);
      helpers.pushPopup(p.tileId, '+4❤ +2🪙', '#fbbf24');
      return 'OK';
    }
    if (cardId === 'random_portal') {
      const others = PORTAL_TILE_IDS.filter((id) => id !== p.tileId);
      const dest = others[Math.floor(Math.random() * others.length)] ?? PORTAL_TILE_IDS[0];
      p.tileId = dest;
      helpers.addLog(`🌀 ${p.name}이(가) [차원 도약]으로 이동!`);
      helpers.pushPopup(dest, '🌀 워프!', '#818cf8');
      return 'OK';
    }
    if (cardId === 'time_bomb') {
      const nextIdx = (playerIdx + 1) % state.players.length;
      state.players[nextIdx].hasBomb = true;
      helpers.addLog(`💣 ${p.name}이(가) ${state.players[nextIdx].name}에게 째깍 폭탄 설치!`);
      helpers.pushPopup(state.players[nextIdx].tileId, '💣 폭탄 부착!', '#fb7185');
      return 'OK';
    }
    if (cardId === 'barricade' || cardId === 'coin_trap') {
      const tid = Number(extra.targetTileId);
      if (!Number.isFinite(tid)) return 'OK';
      state.hazards[tid] = {
        type: cardId === 'barricade' ? 'barricade' : 'coin_trap',
        ownerIdx: playerIdx,
      };
      helpers.addLog(
        cardId === 'barricade'
          ? `🚧 ${p.name}이(가) 타일 #${tid}에 통행 차단막 설치!`
          : `🪤 ${p.name}이(가) 타일 #${tid}에 코인 함정 설치!`
      );
      helpers.pushPopup(tid, cardId === 'barricade' ? '🚧 설치!' : '🪤 설치!', '#fb923c');
      return 'OK';
    }
    if (cardId === 'bad_bento' || cardId === 'soul_link') {
      const targetIdx = Number(extra.targetPlayerIdx);
      const target = state.players[targetIdx];
      if (!target) return 'OK';
      const hasCounter = target.hand.some((c) => c === 'barrier' || c === 'eye_for_eye');
      if (hasCounter) {
        state.pendingCounter = { casterIdx: playerIdx, targetIdx, cardId };
        state.phase = PHASES.PROMPT_COUNTER;
        helpers.addLog(`⚡ ${target.name}이(가) 카운터 카드 발동 여부를 고민 중...`);
        return 'COUNTER_WAIT';
      }
      executeOffensiveEffect(state, playerIdx, targetIdx, cardId, helpers);
      return 'OK';
    }
    return 'OK';
  }

  function triggerRandomEvent(state, playerIdx, helpers, isBonus = false) {
    const p = state.players[playerIdx];
    const pool = isBonus ? EVENT_CARDS.filter((e) => e.id !== 'arena_call') : EVENT_CARDS;
    const ev = pool[Math.floor(Math.random() * pool.length)];
    helpers.addLog(`🎲 이벤트 [${ev.name}]: ${ev.desc}`);
    helpers.pushPopup(p.tileId, `${ev.icon} ${ev.name}`, '#22d3ee');

    if (ev.id === 'starlight_blessing') {
      state.players.forEach((pl) => { pl.coins += 2; });
      helpers.sfx('coin');
    } else if (ev.id === 'treasure_chest') {
      p.coins += 5;
      drawCards(state, p, 1, helpers);
      helpers.sfx('coin');
    } else if (ev.id === 'meteor_shower') {
      state.players.forEach((pl) => {
        if (pl.koTurns === 0) {
          applyDamage(state, pl, 2, null, 'event', helpers);
          if (pl.hp <= 0) handlePlayerKO(state, pl, helpers);
        }
      });
    } else if (ev.id === 'spring_of_life') {
      state.players.forEach((pl) => {
        if (pl.koTurns === 0) pl.hp = Math.min(pl.maxHp, pl.hp + 2);
      });
      helpers.sfx('skill');
    } else if (ev.id === 'tax_slime') {
      const richest = state.players.reduce((a, b) => (b.coins > a.coins ? b : a), state.players[0]);
      const lost = Math.min(3, richest.coins);
      richest.coins -= lost;
      helpers.pushPopup(richest.tileId, `-${lost}🪙`, '#fb7185');
      helpers.sfx('loseCoin');
    } else if (ev.id === 'tailwind') {
      drawCards(state, p, 2, helpers);
    } else if (ev.id === 'arena_call' && !isBonus) {
      const rivals = state.players.filter((pl) => pl.idx !== playerIdx && pl.koTurns === 0 && pl.immuneTurns === 0);
      if (rivals.length > 0 && p.koTurns === 0) {
        const target = rivals[Math.floor(Math.random() * rivals.length)];
        // Fanny passive before combat if applicable
        applyFannyPassive(state, helpers);
        createCombat(state, playerIdx, target.idx, null, 'FINISH_TURN');
        return 'COMBAT_STARTED';
      }
    }

    applyFannyPassive(state, helpers);
    return 'DONE';
  }

  function applyFannyPassive(state, helpers) {
    state.players.forEach((pl) => {
      if (pl.charId === 'fanny' && pl.koTurns === 0) {
        pl.coins += 3;
        helpers.pushPopup(pl.tileId, '+3🪙 (단서)', '#fbbf24');
      }
    });
  }

  function resolveTileLanding(state, playerIdx, helpers) {
    const p = state.players[playerIdx];
    const tile = getTile(p.tileId);

    // Check Coin Trap hazard on landing tile
    const haz = state.hazards[tile.id];
    if (haz && haz.type === 'coin_trap' && haz.ownerIdx !== playerIdx && p.immuneTurns === 0) {
      delete state.hazards[tile.id];
      const steal = Math.min(4, p.coins);
      p.coins -= steal;
      state.players[haz.ownerIdx].coins += steal;
      helpers.addLog(`🪤 ${p.name}이(가) 코인 함정에 걸려 ${steal}🪙를 ${state.players[haz.ownerIdx].name}에게 빼앗겼습니다!`);
      helpers.pushPopup(tile.id, `-${steal}🪙 함정!`, '#fb7185');
      helpers.sfx('loseCoin');
    }

    if (tile.type === 'home') {
      if (tile.homeOwner === playerIdx) {
        p.hp = Math.min(p.maxHp, p.hp + 2);
        helpers.pushPopup(tile.id, '+2❤ 홈 휴식', '#34d399');
        const cost = p.stars < 3 ? STAR_COSTS[p.stars] : null;
        if (cost !== null && p.coins >= cost) {
          state.phase = PHASES.PROMPT_HOME;
          state.moving = { stepsLeft: 0, landingCheck: true };
          return 'WAIT_PHASE';
        }
        helpers.addLog(`🏠 ${p.name}이(가) 홈에서 HP +2 회복.`);
      } else {
        p.hp = Math.min(p.maxHp, p.hp + 1);
        helpers.pushPopup(tile.id, '+1❤', '#34d399');
      }
      return 'DONE';
    }

    if (tile.type === 'checkpoint') {
      p.hp = Math.min(p.maxHp, p.hp + 2);
      p.coins += 2;
      drawCards(state, p, 1, helpers);
      helpers.addLog(`⭐ ${p.name} 체크포인트 보너스! (+2❤, +2🪙, 카드 1장)`);
      helpers.pushPopup(tile.id, '+2❤ +2🪙 +1🃏', '#facc15');
      helpers.sfx('coin');
      return 'DONE';
    }

    if (tile.type === 'coin') {
      const gain = 3 + Math.floor(Math.random() * 3);
      p.coins += gain;
      helpers.addLog(`🪙 ${p.name} 코인 +${gain} 획득!`);
      helpers.pushPopup(tile.id, `+${gain}🪙`, '#fbbf24');
      helpers.sfx('coin');
      return 'DONE';
    }

    if (tile.type === 'drop') {
      const loss = Math.min(3, p.coins);
      p.coins -= loss;
      helpers.addLog(`💸 ${p.name} 코인 -${loss} 손실...`);
      helpers.pushPopup(tile.id, `-${loss}🪙`, '#fb7185');
      helpers.sfx('loseCoin');
      return 'DONE';
    }

    if (tile.type === 'draw') {
      const cnt = Math.random() < 0.35 ? 2 : 1;
      drawCards(state, p, cnt, helpers);
      helpers.addLog(`🃏 ${p.name} 카드 ${cnt}장 드로우!`);
      helpers.pushPopup(tile.id, `+${cnt}🃏`, '#34d399');
      return 'DONE';
    }

    if (tile.type === 'portal') {
      const dest = tile.portalPair !== undefined ? tile.portalPair : tile.id;
      p.tileId = dest;
      p.coins += 1;
      helpers.addLog(`🌀 ${p.name} 워프 포탈 통과! (+1🪙)`);
      helpers.pushPopup(dest, '🌀 워프 +1🪙', '#818cf8');
      helpers.sfx('skill');
      return 'DONE';
    }

    if (tile.type === 'shop') {
      openShop(state, p, 'FINISH_TURN', helpers);
      return 'WAIT_PHASE';
    }

    if (tile.type === 'event') {
      const res = triggerRandomEvent(state, playerIdx, helpers, false);
      return res === 'COMBAT_STARTED' ? 'WAIT_PHASE' : 'DONE';
    }

    if (tile.type === 'monster') {
      const m = MONSTERS[Math.floor(Math.random() * MONSTERS.length)];
      helpers.addLog(`👾 ${p.name} 앞에 [${m.name}] 등장!`);
      createCombat(state, playerIdx, null, m, 'FINISH_TURN');
      return 'WAIT_PHASE';
    }

    return 'DONE';
  }

  window.AstraEffects = {
    drawCards,
    onCardDiscarded,
    applyDamage,
    handlePlayerKO,
    openShop,
    useCharacterSkill,
    executeOffensiveEffect,
    playEffectCard,
    triggerRandomEvent,
    resolveTileLanding,
  };
})();
