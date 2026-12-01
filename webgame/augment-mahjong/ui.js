(() => {
  'use strict';

  const C = window.MjConstants;
  const T = window.MjTiles;
  const A = window.MjAugments;

  const $ = (id) => document.getElementById(id);

  let selectedTileId = null;
  let hoveredTileId = null;
  let riichiSelectMode = null; // null | 'normal' | 'open'
  let exchangeSelectedIds = [];
  let exchangeSuit = 0;
  let activePickerType = null; // null | 'chii' | 'kan'
  let toastTimer = null;
  let callBannerTimer = null;

  let callbacks = {};

  function setCallbacks(cbs) {
    callbacks = cbs || {};
  }

  function showToast(msg, ms = 2400) {
    const el = $('toast-banner');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.add('hidden');
    }, ms);
  }

  function showCallBanner(text, ms = 1700) {
    const el = $('call-banner');
    if (!el) return;
    el.textContent = text;
    el.classList.remove('hidden');
    clearTimeout(callBannerTimer);
    callBannerTimer = setTimeout(() => {
      el.classList.add('hidden');
    }, ms);
  }

  function createTileEl(tileOrKind, opts = {}) {
    const tile = typeof tileOrKind === 'number'
      ? { id: -1, kind: tileOrKind, red: false, joker: tileOrKind === T.WILD_KIND }
      : tileOrKind;

    const el = document.createElement(opts.clickable ? 'button' : 'div');
    if (opts.clickable) el.type = 'button';

    const classes = ['mj-tile'];
    if (opts.size) classes.push(opts.size);
    if (opts.back) {
      classes.push('back');
      el.className = classes.join(' ');
      return el;
    }
    if (opts.clickable) classes.push('clickable');
    if (opts.selected) classes.push('selected');
    if (opts.justDrew) classes.push('just-drew');
    if (opts.riichiSide) classes.push('riichi-side');
    if (opts.dimmed) classes.push('dimmed');
    if (opts.isDora) classes.push('dora-glow');
    if (tile.red) classes.push('aka-tile');
    if (T.isWild(tile)) classes.push('wild-tile');
    if (opts.halfJokerActive && tile.kind === T.HAKU_KIND) classes.push('half-joker-glow');

    el.className = classes.join(' ');
    el.title = T.tileLabel(tile);

    const k = tile.kind;
    if (k === T.WILD_KIND) {
      el.innerHTML = `<span class="tile-num">★</span><span class="tile-sub">조커</span>`;
      return el;
    }

    if (T.isNumberKind(k)) {
      const sIdx = T.getSuitIndex(k);
      const num = T.getNumber(k);
      const suitCls = ['suit-m', 'suit-p', 'suit-s'][sIdx];
      const suitChar = ['萬', '筒', '索'][sIdx];
      el.innerHTML = `
        ${tile.red ? '<span class="aka-dot">♦</span>' : ''}
        <span class="tile-num ${suitCls}">${num}</span>
        <span class="tile-sub ${suitCls}">${suitChar}</span>
      `;
    } else if (T.isWindKind(k)) {
      const wIdx = k - 27;
      el.innerHTML = `
        <span class="tile-num suit-wind">${T.WIND_HAN[wIdx]}</span>
        <span class="tile-sub suit-wind">${T.WIND_KO[wIdx]}</span>
      `;
    } else if (k === T.HAKU_KIND) {
      el.innerHTML = `
        ${opts.halfJokerActive ? '<span class="joker-badge">변신</span>' : ''}
        <div class="tile-haku-box">백</div>
      `;
    } else if (k === T.HATSU_KIND) {
      el.innerHTML = `<span class="tile-num suit-hatsu">發</span><span class="tile-sub suit-hatsu">발</span>`;
    } else if (k === T.CHUN_KIND) {
      el.innerHTML = `<span class="tile-num suit-chun">中</span><span class="tile-sub suit-chun">중</span>`;
    }

    return el;
  }

  function renderMeldGroup(meld, size = 'sm', doraSet = null) {
    const grp = document.createElement('div');
    grp.className = 'meld-group';
    meld.tiles.forEach((t, idx) => {
      const isBack = meld.type === 'ankan' && (idx === 0 || idx === 3);
      const isDora = !isBack && doraSet && doraSet.has(t.kind);
      const tileEl = createTileEl(t, {
        size,
        back: isBack,
        riichiSide: meld.type !== 'ankan' && idx === 0 && meld.calledFromRel !== undefined,
        isDora,
      });
      grp.appendChild(tileEl);
    });
    return grp;
  }

  function buildDoraHighlightSet(view) {
    const myPlayer = view.players[view.mySeat];
    const set = new Set();
    view.doraIndicators.forEach((d) => set.add(T.nextDoraKind(d.kind)));
    if (A.hasAugment(myPlayer, 'gold_reverse_dora')) {
      view.doraIndicators.forEach((d) => set.add(T.prevDoraKind(d.kind)));
    }
    if (A.hasAugment(myPlayer, 'prism_all_terminals_dora')) {
      for (let s = 0; s < 3; s++) {
        set.add(s * 9 + 0);
        set.add(s * 9 + 4);
        set.add(s * 9 + 8);
      }
    }
    return set;
  }

  function renderOpponentSeat(containerId, player, seatIdx, view, doraSet) {
    const container = $(containerId);
    if (!container) return;

    const isActive = view.currentTurn === seatIdx && view.phase !== 'ROUND_RESULT' && view.phase !== 'AUGMENT_DRAFT';
    container.classList.toggle('is-active', isActive);
    container.classList.toggle('is-riichi', Boolean(player.riichi || player.openRiichi));

    const seatWindIdx = (seatIdx - view.dealerIndex + 4) % 4;
    const isDealer = seatWindIdx === 0;
    const windLabel = C.WINDS[seatWindIdx];

    container.innerHTML = '';

    // Header
    const head = document.createElement('div');
    head.className = 'seat-head';
    head.innerHTML = `
      <div class="seat-name-wrap">
        <span class="wind-tag ${isDealer ? 'dealer' : ''}">${windLabel}${isDealer ? '·친' : ''}</span>
        <span class="seat-name">${escapeHtml(player.name)}${player.isBot ? ' 🤖' : ''}</span>
        ${player.openRiichi ? '<span class="riichi-pill">오픈리치</span>' : player.riichi ? '<span class="riichi-pill">리치</span>' : ''}
        ${player.hasWonRound ? '<span class="won-pill">화료</span>' : ''}
      </div>
      <span class="seat-score">${player.score.toLocaleString()}</span>
    `;
    container.appendChild(head);

    // Augment mini chips
    if (player.augments && player.augments.length > 0) {
      const badges = document.createElement('div');
      badges.className = 'seat-badges';
      player.augments.forEach((augId) => {
        const aug = A.getById(augId);
        if (!aug) return;
        const chip = document.createElement('span');
        chip.className = `aug-mini-chip ${aug.tier}`;
        chip.textContent = `${aug.icon} ${aug.name}`;
        chip.title = aug.desc;
        chip.addEventListener('click', () => callbacks.onOpenAugmentsView && callbacks.onOpenAugmentsView());
        badges.appendChild(chip);
      });
      container.appendChild(badges);
    }

    // Hand (hidden backs unless Open Riichi)
    const handRow = document.createElement('div');
    handRow.className = 'opp-tiles-row';
    if (player.openRiichi && Array.isArray(player.hand)) {
      player.hand.forEach((t) => {
        handRow.appendChild(createTileEl(t, { size: 'xs', isDora: doraSet.has(t.kind) }));
      });
    } else {
      const cnt = Math.min(15, player.handCount || 0);
      for (let i = 0; i < cnt; i++) {
        handRow.appendChild(createTileEl(0, { size: 'xs', back: true }));
      }
    }
    container.appendChild(handRow);

    // Melds
    if (player.melds && player.melds.length > 0) {
      const meldsRow = document.createElement('div');
      meldsRow.className = 'opp-melds-row';
      player.melds.forEach((m) => meldsRow.appendChild(renderMeldGroup(m, 'xs', doraSet)));
      container.appendChild(meldsRow);
    }

    // River (discards)
    const river = document.createElement('div');
    river.className = 'river-grid';
    player.discards.forEach((d) => {
      if (d.wasCalled) return;
      river.appendChild(createTileEl(d, {
        size: 'xs',
        riichiSide: Boolean(d.isRiichiTile),
        isDora: doraSet.has(d.kind),
      }));
    });
    container.appendChild(river);
  }

  function renderCenter(view) {
    const roundTitle = `${C.WINDS[view.roundWind]} ${view.roundNum}국`;
    $('hud-round').textContent = roundTitle;
    $('center-round-title').textContent = roundTitle;
    $('center-honba').textContent = `${view.honba}본장`;
    $('center-riichi-pot').textContent = `공탁 ${view.riichiSticks}`;
    $('center-wall-count').textContent = `남은 패 ${view.remainingWall}`;

    const ruleObj = C.TABLE_RULES[view.tableRule];
    const rulePill = $('hud-rule-pill');
    if (ruleObj && view.tableRule !== 'standard') {
      rulePill.textContent = ruleObj.label;
      rulePill.classList.remove('hidden');
    } else {
      rulePill.classList.add('hidden');
    }

    // Dora row (up to 5 slots)
    const doraRow = $('center-dora-row');
    doraRow.innerHTML = '';
    for (let i = 0; i < 5; i++) {
      if (i < view.doraIndicators.length) {
        doraRow.appendChild(createTileEl(view.doraIndicators[i], { size: 'sm' }));
      } else {
        doraRow.appendChild(createTileEl(0, { size: 'sm', back: true }));
      }
    }

    // Compass
    $('comp-hub').textContent = C.WIND_CHARS[view.roundWind];
    const relSeats = [
      { el: $('comp-bot'), seat: view.mySeat },
      { el: $('comp-right'), seat: (view.mySeat + 1) % 4 },
      { el: $('comp-top'), seat: (view.mySeat + 2) % 4 },
      { el: $('comp-left'), seat: (view.mySeat + 3) % 4 },
    ];
    relSeats.forEach(({ el, seat }) => {
      const wIdx = (seat - view.dealerIndex + 4) % 4;
      el.textContent = `${C.WINDS[wIdx]}`;
      el.classList.toggle('active', view.currentTurn === seat);
    });

    // Turn banner
    const curPlayer = view.players[view.currentTurn];
    let banner = '';
    if (view.phase === 'AUGMENT_DRAFT') banner = '✨ 증강 선택 중...';
    else if (view.phase === 'EXCHANGE') banner = '🔄 배패 교체 중...';
    else if (view.phase === 'REACTION') banner = '⚡ 치·퐁·론 판단 중...';
    else if (view.phase === 'ROUND_RESULT') banner = '📊 국 정산 결과';
    else if (view.currentTurn === view.mySeat) {
      banner = riichiSelectMode ? '🔥 리치 타패 선택!' : '👉 내 차례 (타패할 패 선택)';
    } else if (curPlayer) {
      banner = `⏳ ${curPlayer.name} 진행 중`;
    }
    $('hud-turn-banner').textContent = banner;
  }

  function renderWaitHintBar(view, doraSet) {
    const bar = $('wait-hint-bar');
    const me = view.players[view.mySeat];
    if (!me) {
      bar.classList.add('hidden');
      return;
    }

    const previewTileId = hoveredTileId || selectedTileId;
    const isMyDiscardTurn = view.phase === 'DISCARD' && view.currentTurn === view.mySeat;

    if (isMyDiscardTurn && previewTileId && callbacks.getDiscardPreviewWaits) {
      const preview = callbacks.getDiscardPreviewWaits(previewTileId);
      if (preview && preview.waits && preview.waits.length > 0) {
        bar.innerHTML = '';
        bar.className = `wait-hint-bar${preview.isFuriten ? ' furiten' : ''}`;
        const label = document.createElement('span');
        label.textContent = preview.isFuriten
          ? '⚠️ 버리면 후리텐 텐파이:'
          : '🎯 이 패를 버리면 텐파이 대기:';
        bar.appendChild(label);
        preview.waits.forEach((wk) => {
          bar.appendChild(createTileEl(wk, { size: 'xs', isDora: doraSet.has(wk) }));
        });
        bar.classList.remove('hidden');
        return;
      }
    }

    if (view.myWaits && view.myWaits.length > 0) {
      bar.innerHTML = '';
      bar.className = `wait-hint-bar${view.myFuriten ? ' furiten' : ''}`;
      const label = document.createElement('span');
      label.textContent = view.myFuriten ? '⚠️ 후리텐 (쯔모만 가능) 대기:' : '🎯 현재 텐파이 대기패:';
      bar.appendChild(label);
      view.myWaits.forEach((wk) => {
        bar.appendChild(createTileEl(wk, { size: 'xs', isDora: doraSet.has(wk) }));
      });
      bar.classList.remove('hidden');
      return;
    }

    bar.classList.add('hidden');
  }

  function renderActionBar(view) {
    const bar = $('action-bar');
    const picker = $('action-picker');
    bar.innerHTML = '';
    picker.innerHTML = '';
    picker.classList.add('hidden');

    const acts = view.myActions || {};
    const btns = [];

    if (acts.ron) {
      btns.push({ cls: 'act-ron', label: '🔥 론 (화료)', onClick: () => callbacks.onAction('RON') });
    }
    if (acts.tsumo) {
      btns.push({ cls: 'act-tsumo', label: '🔥 쯔모 (화료)', onClick: () => callbacks.onAction('TSUMO') });
    }
    if (acts.rerollDraw && acts.rerollCount > 0) {
      btns.push({
        cls: 'act-reroll',
        label: `🎲 운명의 리롤 (${acts.rerollCount})`,
        onClick: () => callbacks.onAction('REROLL_DRAW'),
      });
    }
    if (acts.canRiichi) {
      const active = riichiSelectMode === 'normal';
      btns.push({
        cls: 'act-riichi',
        label: active ? '❌ 리치 취소' : '⚡ 리치',
        onClick: () => {
          riichiSelectMode = active ? null : 'normal';
          selectedTileId = null;
          renderGame(view);
        },
      });
    }
    if (acts.canOpenRiichi) {
      const active = riichiSelectMode === 'open';
      btns.push({
        cls: 'act-open-riichi',
        label: active ? '❌ 오픈 리치 취소' : '👁️ 오픈 리치',
        onClick: () => {
          riichiSelectMode = active ? null : 'open';
          selectedTileId = null;
          renderGame(view);
        },
      });
    }
    if (acts.selfKans && acts.selfKans.length > 0) {
      btns.push({
        cls: 'act-kan',
        label: '💥 깡',
        onClick: () => {
          if (acts.selfKans.length === 1) {
            callbacks.onAction('SELF_KAN', acts.selfKans[0]);
          } else {
            activePickerType = activePickerType === 'kan' ? null : 'kan';
            renderPicker(view);
          }
        },
      });
    }
    if (acts.pon) {
      btns.push({ cls: 'act-pon', label: '퐁', onClick: () => callbacks.onAction('PON') });
    }
    if (acts.kan) {
      btns.push({ cls: 'act-kan', label: '대명깡', onClick: () => callbacks.onAction('KAN') });
    }
    if (acts.chii && acts.chii.length > 0) {
      btns.push({
        cls: 'act-chii',
        label: '치',
        onClick: () => {
          if (acts.chii.length === 1) {
            callbacks.onAction('CHII', { comboIds: acts.chii[0].map((t) => t.id) });
          } else {
            activePickerType = activePickerType === 'chii' ? null : 'chii';
            renderPicker(view);
          }
        },
      });
    }
    if (acts.canSkip) {
      btns.push({ cls: 'act-skip', label: '패스', onClick: () => callbacks.onAction('SKIP') });
    }

    if (btns.length === 0) {
      bar.classList.add('hidden');
      return;
    }

    btns.forEach((b) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `act-btn ${b.cls}`;
      btn.textContent = b.label;
      btn.addEventListener('click', b.onClick);
      bar.appendChild(btn);
    });
    bar.classList.remove('hidden');
    if (activePickerType) renderPicker(view);
  }

  function renderPicker(view) {
    const picker = $('action-picker');
    const acts = view.myActions || {};
    picker.innerHTML = '';

    if (activePickerType === 'chii' && acts.chii && acts.chii.length > 0) {
      acts.chii.forEach((combo) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'combo-choice-btn';
        combo.forEach((t) => btn.appendChild(createTileEl(t, { size: 'sm' })));
        btn.addEventListener('click', () => {
          activePickerType = null;
          callbacks.onAction('CHII', { comboIds: combo.map((t) => t.id) });
        });
        picker.appendChild(btn);
      });
      picker.classList.remove('hidden');
    } else if (activePickerType === 'kan' && acts.selfKans && acts.selfKans.length > 0) {
      acts.selfKans.forEach((kanOpt) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'combo-choice-btn';
        btn.appendChild(createTileEl(kanOpt.kind, { size: 'sm' }));
        const span = document.createElement('span');
        span.style.fontSize = '11px';
        span.style.color = '#fde68a';
        span.textContent = kanOpt.type === 'ankan' ? '암깡' : '가깡';
        btn.appendChild(span);
        btn.addEventListener('click', () => {
          activePickerType = null;
          callbacks.onAction('SELF_KAN', kanOpt);
        });
        picker.appendChild(btn);
      });
      picker.classList.remove('hidden');
    } else {
      picker.classList.add('hidden');
    }
  }

  function renderSelfSeat(view, doraSet) {
    const seat = view.mySeat;
    const me = view.players[seat];
    const selfArea = $('seat-self');
    const isMyTurn = view.currentTurn === seat && (view.phase === 'DISCARD' || view.phase === 'EXCHANGE');
    selfArea.classList.toggle('is-active', isMyTurn);

    // Meta bar
    const meta = $('self-meta-bar');
    const wIdx = (seat - view.dealerIndex + 4) % 4;
    const isDealer = wIdx === 0;
    meta.innerHTML = '';

    const leftInfo = document.createElement('div');
    leftInfo.className = 'seat-name-wrap';
    leftInfo.innerHTML = `
      <span class="wind-tag ${isDealer ? 'dealer' : ''}">${C.WINDS[wIdx]}${isDealer ? '·친' : ''}</span>
      <span class="seat-name">${escapeHtml(me.name)}</span>
      <span class="seat-score">${me.score.toLocaleString()}점</span>
      ${me.openRiichi ? '<span class="riichi-pill">오픈리치</span>' : me.riichi ? '<span class="riichi-pill">리치</span>' : ''}
      ${me.hasWonRound ? '<span class="won-pill">화료 완료</span>' : ''}
    `;
    meta.appendChild(leftInfo);

    if (me.augments && me.augments.length > 0) {
      const badges = document.createElement('div');
      badges.className = 'seat-badges';
      me.augments.forEach((augId) => {
        const aug = A.getById(augId);
        if (!aug) return;
        const chip = document.createElement('span');
        chip.className = `aug-mini-chip ${aug.tier}`;
        chip.textContent = `${aug.icon} ${aug.name}`;
        chip.title = aug.desc;
        chip.addEventListener('click', () => callbacks.onOpenAugmentsView && callbacks.onOpenAugmentsView());
        badges.appendChild(chip);
      });
      meta.appendChild(badges);
    }

    // River
    const river = $('self-river');
    river.innerHTML = '';
    me.discards.forEach((d) => {
      if (d.wasCalled) return;
      river.appendChild(createTileEl(d, {
        size: 'sm',
        riichiSide: Boolean(d.isRiichiTile),
        isDora: doraSet.has(d.kind),
      }));
    });

    // Hand
    const handWrap = $('self-hand');
    handWrap.innerHTML = '';
    const canDiscardNow = view.phase === 'DISCARD' && view.currentTurn === seat && !me.hasWonRound;
    const forbiddenKinds = new Set(me.forbiddenDiscardKinds || []);
    const riichiAllowedIds = riichiSelectMode ? new Set((view.myActions && view.myActions.riichiDiscardIds) || []) : null;
    const halfActive = A.hasAugment(me, 'gold_half_joker');
    let markedHalf = false;

    const handList = me.hand || [];
    handList.forEach((tile, idx) => {
      const isWild = T.isWild(tile);
      const isJustDrew = Boolean(me.drawnTileId && tile.id === me.drawnTileId && idx === handList.length - 1);
      const isForbidden = forbiddenKinds.has(tile.kind);
      const inRiichiBlocked = (me.riichi || me.openRiichi) && !isJustDrew;
      const blockedByRiichiPick = riichiAllowedIds && !riichiAllowedIds.has(tile.id);
      const blocked = !canDiscardNow || isWild || isForbidden || inRiichiBlocked || blockedByRiichiPick;

      let showHalfBadge = false;
      if (halfActive && !markedHalf && tile.kind === T.HAKU_KIND) {
        showHalfBadge = true;
        markedHalf = true;
      }

      const tileEl = createTileEl(tile, {
        clickable: !blocked,
        selected: selectedTileId === tile.id,
        justDrew: isJustDrew,
        dimmed: Boolean(
          isWild ||
          (canDiscardNow && (isForbidden || inRiichiBlocked || blockedByRiichiPick))
        ),
        isDora: doraSet.has(tile.kind),
        halfJokerActive: showHalfBadge,
      });

      if (!blocked) {
        tileEl.addEventListener('mouseenter', () => {
          hoveredTileId = tile.id;
          renderWaitHintBar(view, doraSet);
        });
        tileEl.addEventListener('mouseleave', () => {
          if (hoveredTileId === tile.id) {
            hoveredTileId = null;
            renderWaitHintBar(view, doraSet);
          }
        });
        tileEl.addEventListener('click', () => {
          if (selectedTileId === tile.id) {
            const mode = riichiSelectMode;
            selectedTileId = null;
            hoveredTileId = null;
            riichiSelectMode = null;
            activePickerType = null;
            callbacks.onDiscardTile && callbacks.onDiscardTile(tile.id, mode);
          } else {
            selectedTileId = tile.id;
            window.MjAudio && window.MjAudio.playClick();
            renderSelfSeat(view, doraSet);
            renderWaitHintBar(view, doraSet);
          }
        });
      }
      handWrap.appendChild(tileEl);
    });

    // Melds
    const meldsWrap = $('self-melds');
    meldsWrap.innerHTML = '';
    (me.melds || []).forEach((m) => {
      meldsWrap.appendChild(renderMeldGroup(m, 'sm', doraSet));
    });

    renderWaitHintBar(view, doraSet);
    renderActionBar(view);
  }

  function renderGame(view) {
    if (!view) return;
    if (view.phase !== 'DISCARD' || view.currentTurn !== view.mySeat) {
      riichiSelectMode = null;
      activePickerType = null;
    }
    const doraSet = buildDoraHighlightSet(view);
    const s = view.mySeat;
    renderOpponentSeat('seat-right', view.players[(s + 1) % 4], (s + 1) % 4, view, doraSet);
    renderOpponentSeat('seat-top', view.players[(s + 2) % 4], (s + 2) % 4, view, doraSet);
    renderOpponentSeat('seat-left', view.players[(s + 3) % 4], (s + 3) % 4, view, doraSet);
    renderCenter(view);
    renderSelfSeat(view, doraSet);

    renderAugmentDraftModal(view);
    renderExchangeModal(view);
    renderResultModal(view);
  }

  function renderAugmentDraftModal(view) {
    const modal = $('modal-augment');
    if (view.phase !== 'AUGMENT_DRAFT' || !view.draft) {
      modal.classList.add('hidden');
      return;
    }

    const d = view.draft;
    const tierInfo = A.TIER_INFO[d.tier];
    $('aug-modal-title').textContent = `증강 선택 (${d.step}/3 · ${tierInfo.ko})`;
    $('aug-modal-sub').textContent = `동${d.step}국 시작 전 — 원하는 증강 1종을 선택하세요. (게임 끝까지 누적 적용)`;

    const rerollBtn = $('btn-aug-reroll');
    rerollBtn.disabled = d.myPicked || d.myRerollUsed;
    rerollBtn.textContent = d.myRerollUsed ? '리롤 사용됨' : '🎲 리롤 (1회)';

    const waitMsg = $('aug-wait-msg');
    const grid = $('aug-cards-grid');
    grid.innerHTML = '';

    if (d.myPicked) {
      waitMsg.textContent = '✅ 선택 완료! 다른 플레이어가 선택 중입니다...';
      waitMsg.classList.remove('hidden');
      return;
    }
    waitMsg.classList.add('hidden');

    (d.myChoices || []).forEach((augId) => {
      const aug = A.getById(augId);
      if (!aug) return;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `aug-card ${aug.tier}`;
      card.innerHTML = `
        <span class="aug-tier-pill" style="color:${A.TIER_INFO[aug.tier].color}">${A.TIER_INFO[aug.tier].label}</span>
        <div class="aug-title-row"><span>${aug.icon}</span><span>${aug.name}</span></div>
        <p class="aug-desc">${aug.desc}</p>
      `;
      card.addEventListener('click', () => {
        callbacks.onPickAugment && callbacks.onPickAugment(aug.id);
      });
      grid.appendChild(card);
    });

    modal.classList.remove('hidden');
  }

  function renderExchangeModal(view) {
    const modal = $('modal-exchange');
    if (view.phase !== 'EXCHANGE' || !view.myExchange || view.myExchange.done) {
      modal.classList.add('hidden');
      exchangeSelectedIds = [];
      return;
    }

    const ex = view.myExchange;
    const me = view.players[view.mySeat];
    const isShura = ex.mode === 'shura';

    $('ex-eyebrow').textContent = isShura ? 'SHURA MULLIGAN' : 'MINI MULLIGAN';
    $('ex-title').textContent = isShura ? '🔥 수라 환삼장 (3장 교체)' : '🔄 미니 환삼장 (최대 2장 교체)';
    $('ex-desc').textContent = isShura
      ? '버릴 패 3장을 고르고, 패산에서 우선 수급할 문양을 선택하세요.'
      : '원치 않는 패 최대 2장을 골라 패산과 교체할 수 있습니다.';

    const suitWrap = $('ex-suit-wrap');
    suitWrap.classList.toggle('hidden', !isShura);
    $('ex-suit-btns').querySelectorAll('.suit-btn').forEach((btn) => {
      const s = Number(btn.dataset.suit);
      btn.classList.toggle('active', s === exchangeSuit);
      btn.onclick = () => {
        exchangeSuit = s;
        renderExchangeModal(view);
      };
    });

    // Validate currently selected IDs against hand
    const handIds = new Set(me.hand.map((t) => t.id));
    exchangeSelectedIds = exchangeSelectedIds.filter((id) => handIds.has(id));

    $('ex-counter').textContent = `${exchangeSelectedIds.length} / ${ex.maxCount}`;

    const grid = $('ex-hand-grid');
    grid.innerHTML = '';
    me.hand.forEach((t) => {
      const isW = T.isWild(t);
      const isSel = exchangeSelectedIds.includes(t.id);
      const tileEl = createTileEl(t, {
        clickable: !isW,
        selected: isSel,
        dimmed: isW,
      });
      if (!isW) {
        tileEl.addEventListener('click', () => {
          if (isSel) {
            exchangeSelectedIds = exchangeSelectedIds.filter((x) => x !== t.id);
          } else {
            if (exchangeSelectedIds.length >= ex.maxCount) {
              exchangeSelectedIds.shift();
            }
            exchangeSelectedIds.push(t.id);
          }
          window.MjAudio && window.MjAudio.playClick();
          renderExchangeModal(view);
        });
      }
      grid.appendChild(tileEl);
    });

    const confirmBtn = $('btn-ex-confirm');
    confirmBtn.disabled = isShura && exchangeSelectedIds.length !== ex.maxCount;
    confirmBtn.onclick = () => {
      if (isShura && exchangeSelectedIds.length !== ex.maxCount) {
        showToast('수라 환삼장은 정확히 3장을 선택해야 합니다.');
        return;
      }
      callbacks.onSubmitExchange && callbacks.onSubmitExchange(exchangeSelectedIds, exchangeSuit);
      exchangeSelectedIds = [];
    };

    $('btn-ex-skip').onclick = () => {
      exchangeSelectedIds = [];
      callbacks.onSubmitExchange && callbacks.onSubmitExchange([], exchangeSuit);
    };

    modal.classList.remove('hidden');
  }

  function renderResultModal(view) {
    const modal = $('modal-result');
    if (view.phase !== 'ROUND_RESULT' || !view.roundResult) {
      modal.classList.add('hidden');
      return;
    }

    const r = view.roundResult;
    $('res-eyebrow').textContent = r.isSurajijeonMid ? 'SURAJIJEON WIN' : 'ROUND RESULT';
    $('res-title').textContent = r.title;

    // Dora & Ura-Dora box
    const doraBox = $('res-dora-box');
    doraBox.innerHTML = '';
    if (r.doraIndicators && r.doraIndicators.length > 0) {
      const g = document.createElement('div');
      g.className = 'res-dora-group';
      g.innerHTML = '<span>앞도라</span>';
      r.doraIndicators.forEach((d) => g.appendChild(createTileEl(d, { size: 'xs' })));
      doraBox.appendChild(g);
    }
    if (r.uraIndicatorsUsed && r.uraIndicatorsUsed.length > 0) {
      const g = document.createElement('div');
      g.className = 'res-dora-group';
      g.innerHTML = '<span>뒷도라</span>';
      r.uraIndicatorsUsed.forEach((u) => g.appendChild(createTileEl(u, { size: 'xs' })));
      doraBox.appendChild(g);
    }

    const body = $('res-body');
    body.innerHTML = '';

    if (r.winners && r.winners.length > 0) {
      r.winners.forEach((w) => {
        const block = document.createElement('div');
        block.className = 'res-winner-block';

        const head = document.createElement('div');
        head.className = 'res-winner-head';
        head.innerHTML = `
          <div>
            <strong>${escapeHtml(w.name)}</strong>
            <span style="color:#9ab3ad; font-size:12px;">(${w.isTsumo ? '쯔모' : `${escapeHtml(w.loserName || '')} 방총 론`})</span>
          </div>
          <div class="res-tier-badge">${w.tierLabel} · +${w.totalEarned.toLocaleString()}점</div>
        `;
        block.appendChild(head);

        const handRow = document.createElement('div');
        handRow.className = 'res-hand-row';
        (w.winningTiles || []).forEach((t, idx) => {
          handRow.appendChild(createTileEl(t, {
            size: 'sm',
            justDrew: idx === w.winningTiles.length - 1,
          }));
        });
        (w.melds || []).forEach((m) => {
          handRow.appendChild(renderMeldGroup(m, 'sm'));
        });
        block.appendChild(handRow);

        const yakuGrid = document.createElement('div');
        yakuGrid.className = 'res-yaku-grid';
        (w.yakuList || []).forEach((y) => {
          const pill = document.createElement('span');
          pill.className = `yaku-pill ${y.isAugment ? 'aug' : y.isDora ? 'dora' : ''}`;
          pill.textContent = y.isYakuman ? `${y.name} (역만)` : `${y.name} ${y.han}판`;
          yakuGrid.appendChild(pill);
        });
        block.appendChild(yakuGrid);
        body.appendChild(block);
      });
    } else if (r.drawSummary) {
      const info = document.createElement('p');
      info.className = 'subtitle';
      info.textContent = r.drawSummary;
      body.appendChild(info);
    }

    // Deltas for all 4 players
    const deltas = document.createElement('div');
    deltas.className = 'res-deltas';
    (r.playerDeltas || []).forEach((pd) => {
      const c = document.createElement('div');
      c.className = 'delta-card';
      const sign = pd.delta > 0 ? `+${pd.delta.toLocaleString()}` : pd.delta.toLocaleString();
      const cls = pd.delta > 0 ? 'delta-pos' : pd.delta < 0 ? 'delta-neg' : '';
      c.innerHTML = `
        <div><strong>${escapeHtml(pd.name)}</strong> ${pd.note ? `<small style="color:#9ab3ad">(${escapeHtml(pd.note)})</small>` : ''}</div>
        <div>${pd.scoreAfter.toLocaleString()}점 <span class="${cls}">(${sign})</span></div>
      `;
      deltas.appendChild(c);
    });
    body.appendChild(deltas);

    const nextBtn = $('btn-res-next');
    if (r.isHostOrSingle) {
      nextBtn.disabled = false;
      nextBtn.textContent = r.isSurajijeonMid ? '대국 계속 진행 ▶' : r.isMatchEnd ? '최종 순위 보기 ▶' : '다음 국으로 ▶';
    } else {
      nextBtn.disabled = true;
      nextBtn.textContent = '⏳ 방장 진행 대기 중...';
    }

    modal.classList.remove('hidden');
  }

  function renderAugmentsInspector(players) {
    const body = $('aug-view-body');
    body.innerHTML = '';
    players.forEach((p) => {
      const box = document.createElement('div');
      box.className = 'aug-player-box';
      box.innerHTML = `<strong>${escapeHtml(p.name)} (${p.score.toLocaleString()}점)</strong>`;
      if (!p.augments || p.augments.length === 0) {
        const empty = document.createElement('div');
        empty.style.fontSize = '12px';
        empty.style.color = '#9ab3ad';
        empty.textContent = '보유한 증강이 없습니다.';
        box.appendChild(empty);
      } else {
        p.augments.forEach((augId) => {
          const aug = A.getById(augId);
          if (!aug) return;
          const row = document.createElement('div');
          row.className = 'aug-item-row';
          row.innerHTML = `<strong style="color:${A.TIER_INFO[aug.tier].color}">${aug.icon} [${A.TIER_INFO[aug.tier].ko}] ${aug.name}</strong><br/><span>${aug.desc}</span>`;
          box.appendChild(row);
        });
      }
      body.appendChild(box);
    });
    $('modal-augments-view').classList.remove('hidden');
  }

  function renderLobby(lobbyState, isHost) {
    $('lobby-room-code').textContent = lobbyState.roomCode || '-----';
    const slots = $('lobby-slots');
    slots.innerHTML = '';
    for (let i = 0; i < 4; i++) {
      const s = lobbyState.seats[i];
      const div = document.createElement('div');
      div.className = `lobby-slot ${s && !s.isBot ? '' : 'bot'}`;
      if (s && !s.isBot) {
        div.innerHTML = `<span>${i === 0 ? '👑 ' : '👤 '}${escapeHtml(s.name)}</span><span>${i === 0 ? '방장' : '참가자'}</span>`;
      } else {
        div.innerHTML = `<span>🤖 AI 봇 ${i}</span><span>자동 충원</span>`;
      }
      slots.appendChild(div);
    }

    $('lobby-match-length').value = lobbyState.matchLength;
    $('lobby-table-rule').value = lobbyState.tableRule;
    $('lobby-match-length').disabled = !isHost;
    $('lobby-table-rule').disabled = !isHost;
    $('btn-lobby-start').classList.toggle('hidden', !isHost);
    $('lobby-wait-note').classList.toggle('hidden', isHost);

    const humans = lobbyState.seats.filter((s) => s && !s.isBot).length;
    $('lobby-status-hint').textContent = `현재 ${humans}/4명 접속 중 (빈 자리는 AI 봇이 자동으로 채웁니다)`;
  }

  function renderGameOver(players, mySeat, bestScore, isNewRecord) {
    const sorted = players
      .map((p, idx) => ({ ...p, seatIdx: idx }))
      .sort((a, b) => b.score - a.score);

    const myRank = sorted.findIndex((p) => p.seatIdx === mySeat) + 1;
    $('gameover-winner-title').textContent = myRank === 1 ? '🏆 대국 1위 달성!' : `🀄 최종 ${myRank}위`;
    $('gameover-subtitle').textContent = `우승: ${sorted[0].name} (${sorted[0].score.toLocaleString()}점) · 내 최고 기록 ${bestScore.toLocaleString()}점`;
    $('new-record-tag').classList.toggle('hidden', !isNewRecord);

    const list = $('gameover-rankings');
    list.innerHTML = '';
    const medals = ['🥇', '🥈', '🥉', '4️⃣'];
    sorted.forEach((p, rankIdx) => {
      const row = document.createElement('div');
      row.className = `rank-row ${p.seatIdx === mySeat ? 'me' : ''}`;
      const augIcons = (p.augments || []).map((id) => A.getById(id)?.icon || '').join(' ');
      row.innerHTML = `
        <div>
          <strong>${medals[rankIdx]} ${escapeHtml(p.name)}</strong>
          <div style="font-size:11px; color:#9ab3ad;">${augIcons || '증강 없음'}</div>
        </div>
        <strong style="color:#fde68a;">${p.score.toLocaleString()}점</strong>
      `;
      list.appendChild(row);
    });

    $('overlay-gameover').classList.remove('hidden');
  }

  function clearSelection() {
    selectedTileId = null;
    hoveredTileId = null;
    riichiSelectMode = null;
    activePickerType = null;
  }

  function getSelectedTileId() {
    return selectedTileId;
  }

  function getRiichiSelectMode() {
    return riichiSelectMode;
  }

  function toggleRiichiMode(mode) {
    riichiSelectMode = riichiSelectMode === mode ? null : mode;
    selectedTileId = null;
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[ch]));
  }

  window.MjUI = {
    setCallbacks,
    showToast,
    showCallBanner,
    createTileEl,
    renderGame,
    renderAugmentsInspector,
    renderLobby,
    renderGameOver,
    clearSelection,
    getSelectedTileId,
    getRiichiSelectMode,
    toggleRiichiMode,
  };
})();
