(() => {
  'use strict';

  const { PLAYER_COLORS, PHASES } = window.AstraConstants;
  const { getCharacterById } = window.AstraCharacters;
  const { getCardDef } = window.AstraCards;
  const { getCombatCostLimit } = window.AstraCombat;

  const $ = (id) => document.getElementById(id);

  function makeBtn(label, cls, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = label;
    b.addEventListener('click', onClick);
    return b;
  }

  function renderLobby(lobbyState, isHost, mySlotIdx, actions) {
    $('lobby-room-code').textContent = lobbyState.roomCode || '-----';
    const slotsEl = $('lobby-slots');
    slotsEl.innerHTML = '';

    lobbyState.slots.forEach((slot, idx) => {
      const div = document.createElement('div');
      div.className = 'lobby-slot';
      const col = PLAYER_COLORS[idx];
      const ch = getCharacterById(slot.charId);
      const roleTag = slot.isBot ? '🤖 AI 봇' : (idx === 0 ? '👑 방장' : '🌐 참가자');
      const canEdit = (!slot.isBot && idx === mySlotIdx) || (isHost && slot.isBot);

      div.innerHTML = `
        <div class="lobby-slot-info" style="color:${col.main}">
          ${col.label} · ${slot.name}
          <small>${roleTag} · ${ch.icon} ${ch.name} (${ch.title})</small>
        </div>
      `;

      if (canEdit) {
        div.appendChild(makeBtn(`${ch.icon} 변경`, 'secondary-btn sm-btn', () => actions.cycleLobbyChar(idx)));
      }
      slotsEl.appendChild(div);
    });

    $('btn-lobby-start').classList.toggle('hidden', !isHost);
  }

  function renderCombatModal(state, viewerIdx, pickedCards, actions) {
    const modal = $('modal-combat');
    const c = state.combat;
    const inCombatPhase =
      c &&
      (state.phase === PHASES.COMBAT_ATTACK ||
        state.phase === PHASES.COMBAT_DEFEND ||
        state.phase === PHASES.COMBAT_RESULT);

    if (!inCombatPhase) {
      modal.classList.add('hidden');
      pickedCards.clear();
      return;
    }

    const atk = state.players[c.attackerIdx];
    const atkCh = getCharacterById(atk.charId);
    const defEntity = c.kind === 'monster' ? c.monster : state.players[c.defenderIdx];
    const defIcon = c.kind === 'monster' ? c.monster.icon : getCharacterById(defEntity.charId).icon;
    const defAtk = c.kind === 'monster' ? c.monster.atk : getCharacterById(defEntity.charId).atk;
    const defDef = c.kind === 'monster' ? c.monster.def : getCharacterById(defEntity.charId).def;

    $('combat-matchup').innerHTML = `
      <div class="fighter-box">
        <strong>${atkCh.icon} ${atk.name}</strong>
        <small>♥${atk.hp}/${atk.maxHp} · ATK +${atkCh.atk}${atk.charId === 'alana' && atk.alanaPassiveReady ? '+3' : ''}</small>
      </div>
      <div class="vs-badge">VS</div>
      <div class="fighter-box">
        <strong>${defIcon} ${defEntity.name}</strong>
        <small>♥${defEntity.hp}/${defEntity.maxHp} · DEF +${defDef}${c.kind === 'monster' ? ` · ATK +${defAtk}` : ''}</small>
      </div>
    `;

    const bodyEl = $('combat-body');
    const actEl = $('combat-actions');
    bodyEl.innerHTML = '';
    actEl.innerHTML = '';

    if (state.phase === PHASES.COMBAT_ATTACK) {
      const isActor = c.attackerIdx === viewerIdx && !atk.isBot;
      const limit = getCombatCostLimit(atk);
      let spent = 0;
      pickedCards.forEach((idx) => {
        const d = getCardDef(atk.hand[idx]);
        if (d) spent += d.cost;
      });
      $('combat-cost-info').textContent = `공격 코스트 ${spent}/${limit}`;

      if (!isActor) {
        bodyEl.innerHTML = `<div class="roll-summary">${atk.name}이(가) 공격 카드를 고르는 중...</div>`;
      } else {
        const list = buildCardPicker(atk.hand, 'attack', pickedCards, spent, limit, () => {
          renderCombatModal(state, viewerIdx, pickedCards, actions);
        });
        if (!list.children.length) {
          list.innerHTML = `<div class="roll-summary">사용 가능한 공격 카드가 없습니다. 기본 주사위로 공격합니다!</div>`;
        }
        bodyEl.appendChild(list);
        actEl.appendChild(
          makeBtn('⚔️ 공격 굴리기!', 'primary-btn', () => {
            const indices = [...pickedCards];
            pickedCards.clear();
            actions.submitAttack(indices);
          })
        );
      }
    } else if (state.phase === PHASES.COMBAT_DEFEND) {
      const def = state.players[c.defenderIdx];
      const isActor = c.defenderIdx === viewerIdx && !def.isBot;
      const limit = getCombatCostLimit(def);
      let spent = 0;
      pickedCards.forEach((idx) => {
        const d = getCardDef(def.hand[idx]);
        if (d) spent += d.cost;
      });
      $('combat-cost-info').textContent = `방어 코스트 ${spent}/${limit}`;

      bodyEl.innerHTML = `<div class="roll-summary">⚔️ ${atk.name} 공격 총합 <b>${c.atkRoll.total}</b> (초기 주사위 🎲${c.atkRoll.initial}${c.atkRoll.noEvade ? ' · 회피불가!' : ''})</div>`;

      if (!isActor) {
        bodyEl.innerHTML += `<div class="roll-summary" style="margin-top:8px">${def.name}이(가) 방어/회피를 선택하는 중...</div>`;
      } else {
        const list = buildCardPicker(def.hand, 'defense', pickedCards, spent, limit, () => {
          renderCombatModal(state, viewerIdx, pickedCards, actions);
        });
        bodyEl.appendChild(list);
        actEl.appendChild(
          makeBtn('🛡️ 방어', 'primary-btn', () => {
            const indices = [...pickedCards];
            pickedCards.clear();
            actions.submitDefend('defend', indices);
          })
        );
        const evBtn = makeBtn(
          c.atkRoll.noEvade ? '💨 회피 불가' : `💨 회피 (${c.atkRoll.initial < 6 ? `${c.atkRoll.initial + 1}+` : '6'} 필요)`,
          'accent-btn',
          () => {
            const indices = [...pickedCards];
            pickedCards.clear();
            actions.submitDefend('evade', indices);
          }
        );
        if (c.atkRoll.noEvade) evBtn.disabled = true;
        actEl.appendChild(evBtn);
      }
    } else if (state.phase === PHASES.COMBAT_RESULT) {
      $('combat-cost-info').textContent = '전투 결과';
      const ar = c.atkRoll;
      const dr = c.defRoll;
      let defLine = '';
      if (c.defChoice === 'evade') {
        defLine = dr.evadeSuccess
          ? `💨 회피 성공! (주사위 ${dr.initial}) → <b>피해 0!</b>`
          : `💨 회피 실패 (주사위 ${dr.initial}) → <b>피해 ${c.damage}!</b>`;
      } else if (dr.shieldBlocked) {
        defLine = `🛡️ 아크 실드로 피해 완전 무효화!`;
      } else {
        defLine = `🛡️ 방어 총합 <b>${dr.total}</b> (🎲${dr.initial}+${dr.bonus}+DEF ${dr.charDef}) → <b>피해 ${c.damage}!</b>`;
      }
      const extra = [];
      if (c.counterDamage > 0) extra.push(`👾 몬스터 반격 피해 ${c.counterDamage}!`);
      if (c.ko) extra.push(`💥 KO 발생! ${c.stolenCoins + c.leaderBounty > 0 ? `(+${c.stolenCoins + c.leaderBounty}🪙)` : ''}`);
      bodyEl.innerHTML = `
        <div class="roll-summary">
          ⚔️ 공격 총합 <b>${ar.total}</b> (🎲${ar.initial}+${ar.bonus}+ATK ${ar.charAtk + ar.passiveAtk})<br/>
          ${defLine}
          ${extra.length ? `<br/><b style="color:#fbbf24">${extra.join(' · ')}</b>` : ''}
        </div>
      `;
      const canConfirm = c.attackerIdx === viewerIdx || c.defenderIdx === viewerIdx;
      if (canConfirm) {
        actEl.appendChild(makeBtn('확인 (Space/Enter)', 'primary-btn', () => actions.confirmCombatResult()));
      } else {
        bodyEl.innerHTML += `<div style="margin-top:6px;font-size:12px;color:#9ab0d1;text-align:center">잠시 후 자동 진행됩니다...</div>`;
      }
    }

    modal.classList.remove('hidden');
  }

  function buildCardPicker(hand, category, pickedCards, spent, limit, onToggle) {
    const list = document.createElement('div');
    list.className = 'combat-card-pick-list';
    hand.forEach((cid, idx) => {
      const d = getCardDef(cid);
      if (!d || d.category !== category) return;
      const picked = pickedCards.has(idx);
      const row = document.createElement('button');
      row.type = 'button';
      row.className = `pick-row-btn ${picked ? 'picked' : ''}`;
      row.innerHTML = `<span>${d.icon} <b>${d.name}</b> — ${d.desc}</span><span>코스트 ${d.cost}</span>`;
      row.addEventListener('click', () => {
        if (picked) pickedCards.delete(idx);
        else if (spent + d.cost <= limit) pickedCards.add(idx);
        onToggle();
      });
      list.appendChild(row);
    });
    return list;
  }

  function renderShopModal(state, viewerIdx, actions) {
    const modal = $('modal-shop');
    if (state.phase !== PHASES.SHOP || !state.shop || state.shop.playerIdx !== viewerIdx || state.players[viewerIdx].isBot) {
      modal.classList.add('hidden');
      return;
    }

    const p = state.players[viewerIdx];
    const discount = p.charId === 'parunan' ? 1 : 0;
    $('shop-coins').textContent = `🪙 ${p.coins}`;
    $('shop-buys-left').textContent = `구매 가능 ${state.shop.buysLeft}회`;

    const list = $('shop-items');
    list.innerHTML = '';
    state.shop.items.forEach((item, idx) => {
      const d = getCardDef(item.cardId);
      const price = Math.max(1, item.price - discount);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pick-row-btn';
      btn.disabled = item.sold || state.shop.buysLeft <= 0 || p.coins < price;
      btn.innerHTML = `<span>${d.icon} <b>${d.name}</b> — ${d.desc}</span><span>${item.sold ? '판매됨' : `${price}🪙`}</span>`;
      btn.addEventListener('click', () => actions.buyShopItem(idx));
      list.appendChild(btn);
    });

    modal.classList.remove('hidden');
  }

  function renderGameOver(state, viewerIdx, isNewBest) {
    const winner = state.players[state.winnerIdx] || state.players[0];
    $('gameover-winner-title').textContent = `🏆 ${winner.name} 우승!`;
    $('gameover-subtitle').textContent = `${state.round}라운드 만에 스타 ★3 승급을 달성했습니다!`;
    $('new-record-tag').classList.toggle('hidden', !isNewBest);

    const sorted = state.players.slice().sort((a, b) => {
      if (b.stars !== a.stars) return b.stars - a.stars;
      if (b.coins !== a.coins) return b.coins - a.coins;
      return b.kos - a.kos;
    });

    const list = $('gameover-rankings');
    list.innerHTML = '';
    sorted.forEach((p, rank) => {
      const ch = getCharacterById(p.charId);
      const row = document.createElement('div');
      row.className = 'rank-row';
      row.innerHTML = `
        <span><b>#${rank + 1}</b> ${ch.icon} ${p.name}${p.idx === viewerIdx ? ' (나)' : ''}</span>
        <span>★${p.stars} · 🪙${p.coins} · KO ${p.kos}</span>
      `;
      list.appendChild(row);
    });
  }

  window.AstraUIModals = {
    makeBtn,
    renderLobby,
    renderCombatModal,
    renderShopModal,
    renderGameOver,
  };
})();
