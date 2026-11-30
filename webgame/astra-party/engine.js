(() => {
  'use strict';

  const {
    MAX_PLAYERS,
    MAX_STARS,
    STAR_COSTS,
    MAX_HAND,
    STARTING_COINS,
    STARTING_CARDS,
    PHASES,
  } = window.AstraConstants;
  const { getCharacterById } = window.AstraCharacters;
  const { buildDeck, getCardDef } = window.AstraCards;
  const { getTile, HOME_TILE_IDS } = window.AstraBoard;
  const combat = window.AstraCombat;
  const fx = window.AstraEffects;

  class AstraEngine {
    constructor(deps) {
      this.deps = deps; // { getState, setState, onSync, onGameOver, sfx, pushPopup }
      this.stepTimer = null;
      this.aiTimer = null;
    }

    clearTimers() {
      clearTimeout(this.stepTimer);
      clearTimeout(this.aiTimer);
      this.stepTimer = null;
      this.aiTimer = null;
    }

    getHelpers() {
      const self = this;
      return {
        sfx: (name) => self.deps.sfx(name),
        pushPopup: (tileId, text, color) => self.deps.pushPopup(tileId, text, color),
        addLog: (msg) => self.addLog(msg),
        getLeaderIdx: () => self.getLeaderIdx(),
        drawCards: (pl, count) => fx.drawCards(self.deps.getState(), pl, count, self.getHelpers()),
        onCardDiscarded: (pl, cid) => fx.onCardDiscarded(self.deps.getState(), pl, cid, self.getHelpers()),
        applyDamage: (target, amt, src, reason) => fx.applyDamage(self.deps.getState(), target, amt, src, reason, self.getHelpers()),
        handlePlayerKO: (pl) => fx.handlePlayerKO(self.deps.getState(), pl, self.getHelpers()),
      };
    }

    addLog(msg) {
      const s = this.deps.getState();
      if (!s) return;
      s.logs.unshift(`[R${s.round}] ${msg}`);
      if (s.logs.length > 40) s.logs.length = 40;
    }

    getLeaderIdx() {
      const ps = this.deps.getState().players;
      let best = 0;
      for (let i = 1; i < ps.length; i++) {
        if (ps[i].stars > ps[best].stars || (ps[i].stars === ps[best].stars && ps[i].coins > ps[best].coins)) {
          best = i;
        }
      }
      return best;
    }

    startMatch(slots) {
      this.clearTimers();
      const deck = buildDeck();
      const players = slots.slice(0, MAX_PLAYERS).map((s, idx) => {
        const ch = getCharacterById(s.charId);
        const hand = [];
        for (let i = 0; i < STARTING_CARDS; i++) hand.push(deck.pop());
        return {
          idx,
          name: s.name,
          charId: ch.id,
          isBot: Boolean(s.isBot),
          peerId: s.peerId || null,
          tileId: HOME_TILE_IDS[idx],
          hp: ch.maxHp,
          maxHp: ch.maxHp,
          coins: STARTING_COINS,
          stars: 0,
          hand,
          handCount: hand.length,
          skillCd: 0,
          shieldCount: 0,
          hasBomb: false,
          immuneTurns: 0,
          effectPlaysLeft: 1,
          forcedRoll: null,
          fannyExtraEvent: false,
          alanaPassiveReady: ch.id === 'alana',
          alanaDamagedThisRound: false,
          komachiEffectCount: 0,
          soulLink: null,
          koTurns: 0,
          koFails: 0,
          kos: 0,
          monstersKilled: 0,
        };
      });

      this.deps.setState({
        round: 1,
        turnIdx: 0,
        phase: PHASES.TURN_ACTION,
        deck,
        players,
        hazards: {},
        moving: null,
        pendingDuel: null,
        pendingCounter: null,
        pendingTarget: null,
        combat: null,
        shop: null,
        winnerIdx: null,
        logs: ['✨ 별빛 파티가 시작되었습니다! 코인을 모아 내 홈에서 ★3 승급을 달성하세요!'],
      });
      this.startTurn(0);
    }

    startTurn(idx) {
      const s = this.deps.getState();
      if (!s || s.phase === PHASES.GAME_OVER) return;
      s.turnIdx = idx;
      const p = s.players[idx];
      const h = this.getHelpers();

      if (p.skillCd > 0) p.skillCd -= 1;
      if (p.immuneTurns > 0) p.immuneTurns -= 1;
      if (p.soulLink) {
        p.soulLink.turns -= 1;
        if (p.soulLink.turns <= 0) {
          const partner = s.players[p.soulLink.partnerIdx];
          if (partner) partner.soulLink = null;
          p.soulLink = null;
        }
      }

      if (p.charId === 'alana' && p.koTurns === 0) {
        if (!p.alanaDamagedThisRound) p.alanaPassiveReady = true;
        p.alanaDamagedThisRound = false;
      }

      if (p.hasBomb && p.koTurns === 0) {
        const bRoll = Math.floor(Math.random() * 6) + 1;
        p.hasBomb = false;
        if (bRoll === 1) {
          const dmg = h.applyDamage(p, 5, null, 'bomb');
          h.addLog(`💣 째깍 폭탄 폭발! ${p.name} 눈 1 → 피해 ${dmg}!`);
          if (p.hp <= 0) h.handlePlayerKO(p);
        } else {
          const nextIdx = (idx + 1) % s.players.length;
          s.players[nextIdx].hasBomb = true;
          h.addLog(`💣 ${p.name} 폭탄 해체(🎲${bRoll}) → ${s.players[nextIdx].name}에게 전달!`);
        }
      }

      if (p.koTurns > 0) {
        const revRoll = Math.floor(Math.random() * 6) + 1;
        if (revRoll >= 4 || p.koFails >= 1) {
          p.koTurns = 0;
          p.koFails = 0;
          p.hp = p.maxHp;
          h.addLog(`💖 ${p.name} 부활 성공! (🎲${revRoll})`);
          h.pushPopup(p.tileId, '💖 부활!', '#34d399');
          h.sfx('skill');
        } else {
          p.koFails += 1;
          h.addLog(`💫 ${p.name} 휴식 중... (부활 주사위 🎲${revRoll}, 다음 턴 자동 부활)`);
          this.deps.onSync();
          this.aiTimer = setTimeout(() => this.endTurn(), 850);
          return;
        }
      }

      p.effectPlaysLeft = 1;
      p.duelCheckedTile = -1;
      s.phase = PHASES.TURN_ACTION;
      this.deps.onSync();
    }

    executeIntent(actorIdx, action) {
      const s = this.deps.getState();
      if (!s || s.phase === PHASES.GAME_OVER) return;
      const h = this.getHelpers();

      if (action.type === 'RESPOND_COUNTER' && s.phase === PHASES.PROMPT_COUNTER && s.pendingCounter) {
        if (actorIdx === s.pendingCounter.targetIdx) this.handleCounterResponse(action.cardIndex);
        return;
      }
      if (action.type === 'SUBMIT_DEFEND' && s.phase === PHASES.COMBAT_DEFEND && s.combat) {
        if (actorIdx !== s.combat.defenderIdx) return;
        combat.resolveDefenderChoice(s, action.choice, action.cardIndices || [], h);
        h.sfx(s.combat.defRoll.evadeSuccess ? 'evade' : 'attack');
        this.deps.onSync();
        return;
      }
      if (action.type === 'CONFIRM_COMBAT' && s.phase === PHASES.COMBAT_RESULT && s.combat) {
        const bothBots = s.players[s.combat.attackerIdx].isBot &&
          (s.combat.kind === 'monster' || s.players[s.combat.defenderIdx].isBot);
        if (actorIdx === s.combat.attackerIdx || actorIdx === s.combat.defenderIdx || bothBots) {
          this.finishCombat();
        }
        return;
      }

      if (actorIdx !== s.turnIdx) return;
      const p = s.players[actorIdx];

      const canPreRoll = s.phase === PHASES.TURN_ACTION || s.phase === PHASES.SELECT_TARGET || s.phase === PHASES.SELECT_SMART_DICE;

      if (action.type === 'USE_SKILL' && canPreRoll) {
        s.pendingTarget = null;
        s.phase = PHASES.TURN_ACTION;
        if (fx.useCharacterSkill(s, actorIdx, action.targetIdx, h)) this.deps.onSync();
      } else if (action.type === 'PLAY_CARD' && canPreRoll) {
        s.pendingTarget = null;
        s.phase = PHASES.TURN_ACTION;
        if (fx.playEffectCard(s, actorIdx, action.cardIndex, action, h)) this.deps.onSync();
      } else if (action.type === 'ROLL_DICE' && s.phase === PHASES.TURN_ACTION) {
        const roll = p.forcedRoll || Math.floor(Math.random() * 6) + 1;
        p.forcedRoll = null;
        h.sfx('dice');
        h.addLog(`🎲 ${p.name} 주사위 결과: ${roll}칸 이동!`);
        h.pushPopup(p.tileId, `🎲 ${roll}`, '#38bdf8');
        s.moving = { stepsLeft: roll, landingCheck: false };
        s.phase = PHASES.MOVING;
        this.deps.onSync();
        this.scheduleMoveStep();
      } else if (action.type === 'CHOOSE_BRANCH' && s.phase === PHASES.CHOOSE_BRANCH) {
        if (getTile(p.tileId).next.includes(action.nextTileId)) this.advanceOneStep(action.nextTileId);
      } else if (action.type === 'RESPOND_HOME' && s.phase === PHASES.PROMPT_HOME) {
        this.handleHomeChoice(action.choice);
      } else if (action.type === 'RESPOND_DUEL' && s.phase === PHASES.PROMPT_DUEL && s.pendingDuel) {
        const defIdx = s.pendingDuel.defenderIdx;
        s.pendingDuel = null;
        if (action.accept) {
          combat.createCombat(s, actorIdx, defIdx, null, 'RESUME_MOVE');
          this.deps.onSync();
        } else {
          this.resumeMoveOrLand();
        }
      } else if (action.type === 'SUBMIT_ATTACK' && s.phase === PHASES.COMBAT_ATTACK && s.combat) {
        combat.resolveAttackRoll(s, action.cardIndices || [], h);
        h.sfx('attack');
        this.deps.onSync();
      } else if (action.type === 'BUY_SHOP' && s.phase === PHASES.SHOP && s.shop) {
        this.handleBuyShop(action.itemIndex);
      } else if (action.type === 'CLOSE_SHOP' && s.phase === PHASES.SHOP && s.shop) {
        const resume = s.shop.resumePhase;
        s.shop = null;
        if (resume === 'FINISH_TURN') this.checkWinAndEndTurn();
        else { s.phase = PHASES.TURN_ACTION; this.deps.onSync(); }
      } else if (action.type === 'DISCARD_CARD' && s.phase === PHASES.DISCARD) {
        if (action.cardIndex >= 0 && action.cardIndex < p.hand.length) {
          const [cid] = p.hand.splice(action.cardIndex, 1);
          fx.onCardDiscarded(s, p, cid, h);
          if (p.hand.length <= MAX_HAND) this.checkWinAndEndTurn();
          else this.deps.onSync();
        }
      }
    }

    handleCounterResponse(cardIndex) {
      const s = this.deps.getState();
      const { casterIdx, targetIdx, cardId } = s.pendingCounter;
      s.pendingCounter = null;
      const target = s.players[targetIdx];
      const h = this.getHelpers();

      if (cardIndex !== null && cardIndex !== undefined && cardIndex >= 0 && cardIndex < target.hand.length) {
        const cid = target.hand[cardIndex];
        if (cid === 'barrier' || cid === 'eye_for_eye') {
          target.hand.splice(cardIndex, 1);
          fx.onCardDiscarded(s, target, cid, h);
          h.sfx('skill');
          if (cid === 'barrier') {
            h.addLog(`✨ ${target.name}이(가) [배리어]로 효과를 무효화했습니다!`);
            h.pushPopup(target.tileId, '✨ 배리어!', '#c084fc');
          } else {
            h.addLog(`🪞 ${target.name}이(가) [미러 반사]로 효과를 반사했습니다!`);
            h.pushPopup(target.tileId, '🪞 반사!', '#c084fc');
            fx.executeOffensiveEffect(s, targetIdx, casterIdx, cardId, h);
          }
          s.phase = PHASES.TURN_ACTION;
          this.deps.onSync();
          return;
        }
      }
      fx.executeOffensiveEffect(s, casterIdx, targetIdx, cardId, h);
      s.phase = PHASES.TURN_ACTION;
      this.deps.onSync();
    }

    scheduleMoveStep() {
      clearTimeout(this.stepTimer);
      const s = this.deps.getState();
      if (!s || s.phase !== PHASES.MOVING) return;
      this.stepTimer = setTimeout(() => this.processMoveStep(), 250);
    }

    processMoveStep() {
      const s = this.deps.getState();
      if (!s || s.phase !== PHASES.MOVING || !s.moving) return;
      if (s.moving.stepsLeft <= 0) {
        this.finishMovement();
        return;
      }
      const tile = getTile(s.players[s.turnIdx].tileId);
      if (tile.next.length > 1) {
        s.phase = PHASES.CHOOSE_BRANCH;
        this.deps.onSync();
        return;
      }
      this.advanceOneStep(tile.next[0]);
    }

    advanceOneStep(nextTileId) {
      const s = this.deps.getState();
      const p = s.players[s.turnIdx];
      const h = this.getHelpers();
      p.tileId = nextTileId;
      s.moving.stepsLeft -= 1;
      h.sfx('step');

      const haz = s.hazards[nextTileId];
      if (haz && p.immuneTurns === 0) {
        if (haz.type === 'barricade') {
          delete s.hazards[nextTileId];
          s.moving.stepsLeft = 0;
          h.addLog(`🚧 ${p.name}이(가) 차단막에 걸려 강제 정지!`);
          h.pushPopup(nextTileId, '🚧 정지!', '#fb923c');
        } else if (haz.type === 'coin_trap' && haz.ownerIdx !== s.turnIdx) {
          delete s.hazards[nextTileId];
          const steal = Math.min(4, p.coins);
          p.coins -= steal;
          s.players[haz.ownerIdx].coins += steal;
          h.addLog(`🪤 ${p.name}이(가) 코인 함정을 밟아 ${steal}🪙를 ${s.players[haz.ownerIdx].name}에게 빼앗겼습니다!`);
          h.pushPopup(nextTileId, `-${steal}🪙 함정!`, '#fb7185');
          h.sfx('loseCoin');
        }
      }

      const tile = getTile(nextTileId);
      if (tile.type === 'home' && tile.homeOwner === s.turnIdx && s.moving.stepsLeft > 0) {
        s.phase = PHASES.PROMPT_HOME;
        s.moving.landingCheck = false;
        this.deps.onSync();
        return;
      }

      const rival = s.players.find(
        (pl, idx) => idx !== s.turnIdx && pl.tileId === nextTileId && pl.koTurns === 0 && p.immuneTurns === 0 && pl.immuneTurns === 0
      );
      if (rival && p.duelCheckedTile !== nextTileId) {
        p.duelCheckedTile = nextTileId;
        s.pendingDuel = { defenderIdx: rival.idx };
        s.phase = PHASES.PROMPT_DUEL;
        this.deps.onSync();
        return;
      }

      s.phase = PHASES.MOVING;
      this.deps.onSync();
      this.scheduleMoveStep();
    }

    handleHomeChoice(choice) {
      const s = this.deps.getState();
      const p = s.players[s.turnIdx];
      const h = this.getHelpers();
      const cost = p.stars < MAX_STARS ? STAR_COSTS[p.stars] : 999;

      if (choice === 'PROMOTE' && p.stars < MAX_STARS && p.coins >= cost) {
        p.coins -= cost;
        p.stars += 1;
        p.hp = Math.min(p.maxHp, p.hp + 2);
        s.moving.stepsLeft = 0;
        h.sfx('promote');
        h.addLog(`⭐ ${p.name} 스타 랭크 ★${p.stars} 승급! (-${cost}🪙, HP +2)`);
        h.pushPopup(p.tileId, `★${p.stars} 승급!`, '#facc15');
        if (p.stars >= MAX_STARS) {
          this.finishGame(p.idx);
          return;
        }
        this.checkWinAndEndTurn();
        return;
      }

      if (choice === 'REST') {
        p.hp = Math.min(p.maxHp, p.hp + 2);
        s.moving.stepsLeft = 0;
        h.addLog(`💚 ${p.name}이(가) 홈에 정지하여 HP +2 회복.`);
        this.checkWinAndEndTurn();
        return;
      }
      this.resumeMoveOrLand();
    }

    resumeMoveOrLand() {
      const s = this.deps.getState();
      if (s.moving && s.moving.stepsLeft > 0) {
        s.phase = PHASES.MOVING;
        this.deps.onSync();
        this.scheduleMoveStep();
      } else {
        this.finishMovement();
      }
    }

    finishMovement() {
      const s = this.deps.getState();
      const res = fx.resolveTileLanding(s, s.turnIdx, this.getHelpers());
      if (res === 'WAIT_PHASE') this.deps.onSync();
      else this.checkWinAndEndTurn();
    }

    finishCombat() {
      const s = this.deps.getState();
      const resume = s.combat.resumeAfter;
      s.combat = null;
      if (s.players[s.turnIdx].koTurns > 0 || resume !== 'RESUME_MOVE') this.checkWinAndEndTurn();
      else this.resumeMoveOrLand();
    }

    handleBuyShop(itemIndex) {
      const s = this.deps.getState();
      const p = s.players[s.turnIdx];
      const shop = s.shop;
      const item = shop.items[itemIndex];
      if (!item || item.sold || shop.buysLeft <= 0) return;

      const discount = p.charId === 'parunan' ? 1 : 0;
      const price = Math.max(1, item.price - discount);
      if (p.coins < price) return;

      p.coins -= price;
      item.sold = true;
      shop.buysLeft -= 1;
      p.hand.push(item.cardId);
      const d = getCardDef(item.cardId);
      const h = this.getHelpers();
      h.sfx('coin');
      h.addLog(`🛒 ${p.name}이(가) [${d.name}] 구매 (-${price}🪙)`);
      this.deps.onSync();
    }

    checkWinAndEndTurn() {
      const s = this.deps.getState();
      const winner = s.players.find((pl) => pl.stars >= MAX_STARS);
      if (winner) { this.finishGame(winner.idx); return; }

      const p = s.players[s.turnIdx];
      if (p.hand.length > MAX_HAND && p.koTurns === 0) {
        s.phase = PHASES.DISCARD;
        this.deps.onSync();
        return;
      }
      if (p.fannyExtraEvent && p.koTurns === 0) {
        p.fannyExtraEvent = false;
        if (fx.triggerRandomEvent(s, s.turnIdx, this.getHelpers(), true) === 'COMBAT_STARTED') {
          this.deps.onSync();
          return;
        }
      }
      this.endTurn();
    }

    endTurn() {
      const s = this.deps.getState();
      const nextIdx = (s.turnIdx + 1) % s.players.length;
      if (nextIdx === 0) {
        s.round += 1;
        const isBonus = s.round % 5 === 0;
        const h = this.getHelpers();
        s.players.forEach((pl) => {
          pl.coins += isBonus ? 3 : 1;
          if (isBonus) fx.drawCards(s, pl, 1, h);
        });
        h.addLog(isBonus ? `🎉 ${s.round}라운드 보너스! 전원 +3🪙 & 카드 1장!` : `🌟 ${s.round}라운드 시작! 전원 +1🪙`);
      }
      this.startTurn(nextIdx);
    }

    finishGame(winnerIdx) {
      this.clearTimers();
      const s = this.deps.getState();
      s.winnerIdx = winnerIdx;
      s.phase = PHASES.GAME_OVER;
      this.deps.sfx('victory');
      this.addLog(`🏆 ${s.players[winnerIdx].name} 스타 ★3 달성으로 우승!`);
      this.deps.onSync();
      this.deps.onGameOver(s);
    }
  }

  window.AstraEngine = { AstraEngine };
})();
