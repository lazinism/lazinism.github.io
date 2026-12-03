(() => {
  'use strict';

  const RG = (window.RG = window.RG || {});
  const UI = RG.UI;
  const $ = UI.$;

  let codexCategory = 'units';
  let codexFilter = 'all';
  let prepSort = 'rarity';
  let prepSynFilter = 'all';
  let prepSelected = [];
  let gachaResults = [];
  let gachaRevealed = new Set();

  let run = null;
  let engine = null;
  let renderer = null;
  let rafId = null;
  let lastTs = 0;
  let hudTickAcc = 0;
  let shopState = null;

  setInterval(() => {
    if (!run || $('screen-run').classList.contains('hidden')) return;
    if (!$('modal-pause').classList.contains('hidden')) return;
    if (engine && engine.paused) return;
    run.activeSeconds = (run.activeSeconds || 0) + 1;
  }, 1000);

  function uid() {
    return `u_${Math.random().toString(36).slice(2, 9)}`;
  }

  function syncHubLinksAndVersion() {
    const isFile = location.protocol === 'file:';
    document.querySelectorAll('a.hub-back-link').forEach((a) => {
      a.href = isFile ? '../index.html' : '../';
    });
    document.querySelectorAll('[data-version-tag]').forEach((el) => {
      el.textContent = `v${RG.APP_VERSION}`;
    });
  }

  function refreshAllRunHud() {
    if (!run) return;
    UI.renderRunHud(run, showInfoModal);
  }

  function showInfoModal(kind, id) {
    if (kind === 'synergy') {
      const syn = RG.SYNERGIES[id];
      if (!syn) return;
      let curCount = 0;
      if (run && !$('screen-run').classList.contains('hidden')) {
        const res = RG.computeActiveSynergies(run.squad);
        curCount = res.map[id] ? res.map[id].count : 0;
      } else if (!$('screen-prep').classList.contains('hidden')) {
        const res = RG.computeActiveSynergies(prepSelected.map((uidStr) => ({ unitId: uidStr, star: 1, route: null })));
        curCount = res.map[id] ? res.map[id].count : 0;
      }
      const matchingHeroes = RG.UNITS.filter((u) => u.element === id || u.role === id)
        .map((u) => `${u.icon} ${u.name}`)
        .join(' · ');

      $('info-modal-title').textContent = `${syn.icon} ${syn.name} 시너지${curCount > 0 ? ` (현재 ${curCount}명)` : ''}`;
      $('info-modal-body').innerHTML = `
        <p class="modal-sub" style="margin-bottom:8px">${syn.shortDesc}</p>
        ${syn.tiers
          .map((t) => {
            const active = curCount >= t.count;
            return `<div class="hero-card" style="cursor:default;margin-bottom:6px;border-color:${active ? syn.color : ''};background:${active ? 'rgba(14,165,233,0.16)' : ''}">
              <strong>${active ? '✔ ' : ''}${t.count}명 달성</strong>
              <span class="modal-sub">${t.desc}</span>
            </div>`;
          })
          .join('')}
        <div class="modal-sub" style="margin-top:8px"><strong>기본 보유 영웅:</strong> ${matchingHeroes}</div>
      `;
    } else if (kind === 'relic') {
      const rel = RG.RELIC_MAP[id];
      if (!rel) return;
      $('info-modal-title').textContent = `${rel.icon} ${rel.name}`;
      $('info-modal-body').innerHTML = `<p class="modal-sub">${rel.desc}</p>`;
    }
    UI.openModal('modal-info');
  }

  function grantRelicToRun(relicId) {
    if (!run || !RG.RELIC_MAP[relicId]) return;
    if (!run.relics.includes(relicId)) run.relics.push(relicId);
    RG.recordRelicCodex(relicId);
  }

  // ==================== RUN & MERGE ENGINE ====================
  function createRun(starterIds) {
    const metaBonuses = RG.getCombinedMetaBonuses();
    const squad = starterIds.map((id) => ({ uid: uid(), unitId: id, star: 1, route: null }));

    // Dramatic Collection Perks: Bonus Starter Hero & Immediate ★2 Promotion
    if (metaBonuses.bonusStarterHero > 0) {
      const unlocked = RG.getUnlockedUnitIds();
      for (let i = 0; i < metaBonuses.bonusStarterHero; i += 1) {
        const pick = unlocked[Math.floor(Math.random() * unlocked.length)];
        squad.push({ uid: uid(), unitId: pick, star: 1, route: null });
      }
    }
    if (metaBonuses.autoPromoteStarter > 0 && squad.length > 0) {
      squad[0].star = 2;
      squad[0].route = null;
    }

    const startRelics = [];
    const pickRelicByTier = (tiers) => {
      const pool = RG.RELICS.filter((r) => tiers.includes(r.tier) && !startRelics.includes(r.id));
      if (!pool.length) return null;
      return pool[Math.floor(Math.random() * pool.length)].id;
    };
    for (let i = 0; i < metaBonuses.startRelicsCommon; i += 1) {
      const rid = pickRelicByTier(['common']);
      if (rid) { startRelics.push(rid); RG.recordRelicCodex(rid); }
    }
    for (let i = 0; i < metaBonuses.startRelicsRare; i += 1) {
      const rid = pickRelicByTier(['rare', 'epic']);
      if (rid) { startRelics.push(rid); RG.recordRelicCodex(rid); }
    }

    return {
      floor: 1,
      baseHp: RG.RUN_DEFAULTS.START_HP,
      maxBaseHp: RG.RUN_DEFAULTS.MAX_HP,
      baseShield: metaBonuses.startShield || 0,
      gold: RG.RUN_DEFAULTS.START_GOLD + (metaBonuses.startGold || 0),
      stonesEarned: 0,
      deployLimit: RG.RUN_DEFAULTS.START_DEPLOY_LIMIT,
      squad,
      relics: startRelics,
      chosenRoutes: {},
      mapCols: RG.generateFloorMap(1),
      currentNodeId: null,
      nodesCleared: 0,
      totalKills: 0,
      activeSeconds: 0,
      battleSpeed: 1,
      inBattle: false,
      metaBonuses,
    };
  }

  function canAcceptUnit(unitId, star) {
    if (run.squad.length < RG.RUN_DEFAULTS.MAX_SQUAD_SIZE) return true;
    const sameStarCount = run.squad.filter((u) => u.unitId === unitId && u.star === (star || 1)).length;
    return sameStarCount >= 2;
  }

  function addUnitToRun(unitId, star, onDone) {
    run.squad.push({ uid: uid(), unitId, star: star || 1, route: null });
    resolveMerges(onDone);
  }

  function resolveMerges(onDone) {
    // 1. Any ★2 lacking route (e.g. direct ★2 reward)
    const unrouted2 = run.squad.find((u) => u.star === 2 && !u.route);
    if (unrouted2) {
      const chosen = run.chosenRoutes[unrouted2.unitId];
      if (chosen) {
        unrouted2.route = chosen;
        RG.recordEvolutionCodex(unrouted2.unitId, 2, chosen);
        resolveMerges(onDone);
      } else {
        UI.renderEvoModal(unrouted2.unitId, (route) => {
          RG.Audio.merge();
          run.chosenRoutes[unrouted2.unitId] = route;
          unrouted2.route = route;
          RG.recordEvolutionCodex(unrouted2.unitId, 2, route);
          UI.closeModal();
          refreshAllRunHud();
          resolveMerges(onDone);
        });
      }
      return;
    }

    // 2. Check 3x ★1 -> ★2
    const counts1 = {};
    run.squad.forEach((u) => {
      if (u.star === 1) {
        counts1[u.unitId] = counts1[u.unitId] || [];
        counts1[u.unitId].push(u);
      }
    });
    const merge1Id = Object.keys(counts1).find((id) => counts1[id].length >= 3);
    if (merge1Id) {
      const remSet = new Set(counts1[merge1Id].slice(0, 3).map((x) => x.uid));
      run.squad = run.squad.filter((u) => !remSet.has(u.uid));
      const existingRoute = run.chosenRoutes[merge1Id] || null;
      const evolved = { uid: uid(), unitId: merge1Id, star: 2, route: existingRoute };
      run.squad.push(evolved);
      if (run.metaBonuses && run.metaBonuses.evoBaseHeal > 0) {
        run.baseHp = Math.min(run.maxBaseHp, run.baseHp + run.metaBonuses.evoBaseHeal);
      }
      RG.Audio.merge();
      refreshAllRunHud();

      if (existingRoute) {
        RG.recordEvolutionCodex(merge1Id, 2, existingRoute);
        UI.showToast(`✨ ${RG.UNIT_MAP[merge1Id].name} ★★ 진화! (★1 3명 → ★★ 1명)`);
        resolveMerges(onDone);
      } else {
        let pickedRoute = false;
        UI.renderEvoModal(merge1Id, (route) => {
          if (pickedRoute) return;
          pickedRoute = true;
          RG.Audio.click();
          run.chosenRoutes[merge1Id] = route;
          evolved.route = route;
          RG.recordEvolutionCodex(merge1Id, 2, route);
          UI.closeModal();
          refreshAllRunHud();
          resolveMerges(onDone);
        });
      }
      return;
    }

    // 3. Check 3x ★2 -> ★3 Awakened
    const counts2 = {};
    run.squad.forEach((u) => {
      if (u.star === 2) {
        counts2[u.unitId] = counts2[u.unitId] || [];
        counts2[u.unitId].push(u);
      }
    });
    const merge2Id = Object.keys(counts2).find((id) => counts2[id].length >= 3);
    if (merge2Id) {
      const remSet = new Set(counts2[merge2Id].slice(0, 3).map((x) => x.uid));
      run.squad = run.squad.filter((u) => !remSet.has(u.uid));
      const route = run.chosenRoutes[merge2Id] || 'A';
      run.squad.push({ uid: uid(), unitId: merge2Id, star: 3, route });
      RG.recordEvolutionCodex(merge2Id, 3, route);
      RG.Audio.awaken();
      refreshAllRunHud();
      UI.renderAwakenModal(merge2Id, route);
      $('btn-awaken-ok').onclick = () => {
        RG.Audio.click();
        UI.closeModal();
        resolveMerges(onDone);
      };
      return;
    }

    refreshAllRunHud();
    if (onDone) onDone();
  }

  // ==================== RECRUIT & RELIC POOLS ====================
  function generateRecruitChoices(count, allowStar2Chance) {
    const unlockedAll = RG.getUnlockedUnitIds();
    const maxedIds = new Set(run.squad.filter((u) => u.star >= 3).map((u) => u.unitId));
    const unlocked = unlockedAll.filter((id) => !maxedIds.has(id));
    const poolBase = unlocked.length >= count ? unlocked : unlockedAll;
    const relicAgg = RG.aggregateRelics(run.relics);
    const ownedIds = Array.from(new Set(run.squad.filter((u) => !maxedIds.has(u.unitId)).map((u) => u.unitId)));
    const choices = [];
    const used = new Set();

    // Guarantee at least 1 owned hero candidate when available for satisfying merges
    if (ownedIds.length > 0 && Math.random() < 0.72 + relicAgg.ownedWeightBonus) {
      const pickOwned = ownedIds[Math.floor(Math.random() * ownedIds.length)];
      used.add(pickOwned);
      const star = allowStar2Chance && Math.random() < allowStar2Chance ? 2 : 1;
      choices.push({ unitId: pickOwned, star });
    }

    let safety = 0;
    while (choices.length < count && safety < 50) {
      safety += 1;
      let poolId;
      if (ownedIds.length > 0 && Math.random() < 0.48 + relicAgg.ownedWeightBonus) {
        poolId = ownedIds[Math.floor(Math.random() * ownedIds.length)];
      } else {
        poolId = poolBase[Math.floor(Math.random() * poolBase.length)];
      }
      if (used.has(poolId) && poolBase.length >= count) continue;
      used.add(poolId);
      const star = allowStar2Chance && Math.random() < allowStar2Chance ? 2 : 1;
      choices.push({ unitId: poolId, star });
    }
    return choices;
  }

  function generateRelicChoices(count) {
    const owned = new Set(run.relics);
    const avail = RG.RELICS.filter((r) => !owned.has(r.id));
    const pool = avail.length >= count ? avail : RG.RELICS;
    const shuffled = pool.slice().sort(() => Math.random() - 0.5);
    return shuffled.slice(0, count);
  }

  function openRecruitDraft(title, allowStar2Chance, onDone) {
    const choices = generateRecruitChoices(3, allowStar2Chance);
    let chosenDone = false;
    UI.renderRecruitModal(choices, run, title, (picked) => {
      if (chosenDone) return;
      if (!canAcceptUnit(picked.unitId, picked.star)) {
        UI.showToast('스쿼드가 가득 찼습니다! 스쿼드 관리에서 ★1 영웅을 정리하거나 건너뛰세요.');
        return;
      }
      chosenDone = true;
      RG.Audio.click();
      UI.closeModal();
      addUnitToRun(picked.unitId, picked.star, onDone);
    });
    $('btn-recruit-skip').onclick = () => {
      if (chosenDone) return;
      chosenDone = true;
      RG.Audio.click();
      run.gold += 12;
      UI.closeModal();
      refreshAllRunHud();
      if (onDone) onDone();
    };
  }

  function openRelicDraft(onDone) {
    const choices = generateRelicChoices(3);
    UI.renderRelicModal(choices, (relicId) => {
      RG.Audio.merge();
      grantRelicToRun(relicId);
      UI.closeModal();
      refreshAllRunHud();
      if (onDone) onDone();
    });
  }

  // ==================== MAP & NODE HANDLERS ====================
  function enterMapView() {
    run.inBattle = false;
    UI.showRunSubview('map');
    refreshAllRunHud();
    UI.renderMap(run, handleNodeClick);
  }

  function markCurrentNodeCleared() {
    if (!run.currentNodeId) return;
    run.mapCols.forEach((col) => {
      col.forEach((n) => {
        if (n.id === run.currentNodeId) n.cleared = true;
      });
    });
  }

  function handleNodeClick(node) {
    RG.Audio.click();
    run.currentNodeId = node.id;
    if (node.type === 'battle' || node.type === 'elite' || node.type === 'boss') {
      startBattle(node.type);
    } else if (node.type === 'shop') {
      openShop();
    } else if (node.type === 'event') {
      openEvent();
    } else if (node.type === 'rest') {
      openRest();
    }
  }

  // ==================== BATTLE LOOP & INPUT ====================
  function startBattle(nodeType) {
    run.inBattle = true;
    UI.showRunSubview('battle');
    const save = RG.getSave();
    const mapDef = RG.pickBattleMap(run.floor, nodeType === 'boss');
    const synergies = RG.computeActiveSynergies(run.squad);
    const relicAgg = RG.aggregateRelics(run.relics);

    engine = new RG.BattleEngine({
      floor: run.floor,
      nodeType,
      mapDef,
      squad: run.squad,
      synergies,
      relicAgg,
      metaBonuses: run.metaBonuses,
      baseHp: run.baseHp,
      maxBaseHp: run.maxBaseHp,
      baseShield: run.baseShield,
      deployLimit: run.deployLimit,
      autoSkillGlobal: save.settings.autoSkillDefault,
      callbacks: {
        onVictory: handleBattleVictory,
        onDefeat: handleBattleDefeat,
      },
    });

    if (!renderer) {
      renderer = new RG.BattleRenderer($('battle-canvas'));
    }
    engine.speed = run.battleSpeed || 1;
    renderer.resize();
    syncBattleUI();

    cancelAnimationFrame(rafId);
    lastTs = performance.now();
    rafId = requestAnimationFrame(battleFrame);
  }

  function handleSelectBench(uidStr) {
    if (!engine) return;
    RG.Audio.click();
    engine.selectedFieldUid = null;
    engine.selectedBenchUid = engine.selectedBenchUid === uidStr ? null : uidStr;
    syncBattleUI();
  }

  function syncBattleUI() {
    if (!engine) return;
    UI.renderBattleHud(engine);
    UI.renderBattleDock(engine, handleSelectBench);
    UI.renderFieldInspector(engine, inspectorHandlers);
  }

  const inspectorHandlers = {
    close() {
      if (!engine) return;
      engine.selectedFieldUid = null;
      UI.renderFieldInspector(engine, inspectorHandlers);
    },
    cast() {
      if (!engine || !engine.selectedFieldUid) return;
      const ally = engine.deployed.find((a) => a.uid === engine.selectedFieldUid);
      if (ally && engine.triggerSkill(ally)) syncBattleUI();
    },
    toggleAuto() {
      if (!engine || !engine.selectedFieldUid) return;
      const ally = engine.deployed.find((a) => a.uid === engine.selectedFieldUid);
      if (ally) {
        ally.autoSkill = !ally.autoSkill;
        UI.renderFieldInspector(engine, inspectorHandlers);
      }
    },
    retreat() {
      if (!engine || !engine.selectedFieldUid) return;
      if (engine.retreatUnit(engine.selectedFieldUid)) syncBattleUI();
    },
  };

  function battleFrame(ts) {
    if (!engine || !run || !run.inBattle) return;
    const rawDt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    engine.update(rawDt);
    renderer.render(engine, engine.paused ? 0 : rawDt * engine.speed);

    // Sync live HP/shield back onto run HUD
    run.baseHp = engine.baseHp;
    run.baseShield = engine.baseShield;

    hudTickAcc += rawDt;
    if (hudTickAcc >= 0.14) {
      hudTickAcc = 0;
      UI.renderBattleHud(engine);
      refreshAllRunHud();
      updateDockAffordability();
      if (engine.selectedFieldUid) UI.renderFieldInspector(engine, inspectorHandlers);
    }

    if (!engine.finished) {
      rafId = requestAnimationFrame(battleFrame);
    }
  }

  function updateDockAffordability() {
    if (!engine) return;
    const dock = $('battle-dock');
    const cards = dock.querySelectorAll('.dock-card');
    cards.forEach((card) => {
      const id = card.dataset.uid;
      const inst = engine.squad.find((s) => s.uid === id);
      if (!inst) return;
      const def = RG.UNIT_MAP[inst.unitId];
      const isDep = engine.deployed.some((d) => d.uid === id);
      const cd = Math.ceil(engine.cooldowns[id] || 0);
      const canAfford = engine.dp >= def.cost && engine.deployed.length < engine.deployLimit && !isDep && cd <= 0;
      card.classList.toggle('deployed', isDep);
      card.classList.toggle('selected', engine.selectedBenchUid === id);
      card.classList.toggle('disabled', !canAfford && !isDep);
      const placeEl = card.querySelector('.dock-place');
      if (placeEl) placeEl.textContent = isDep ? '배치중' : cd > 0 ? `${cd}s` : def.placement === 'ground' ? '지상' : '고지';
    });
  }

  function handleBattleVictory(res) {
    cancelAnimationFrame(rafId);
    run.inBattle = false;
    run.nodesCleared += 1;
    run.totalKills += res.kills;
    run.baseHp = res.baseHp;
    run.baseShield = res.baseShield;
    markCurrentNodeCleared();

    const relicAgg = RG.aggregateRelics(run.relics);
    if (relicAgg.healBaseOnWin > 0) {
      if (run.baseHp < run.maxBaseHp) {
        run.baseHp = Math.min(run.maxBaseHp, run.baseHp + relicAgg.healBaseOnWin);
      } else {
        run.baseShield += relicAgg.healBaseOnWin;
      }
    }

    const nType = engine.nodeType;
    const baseGold = nType === 'boss' ? 55 + run.floor * 15 : nType === 'elite' ? 38 + run.floor * 10 : 24 + run.floor * 7;
    const goldGain = Math.round(baseGold * (1 + relicAgg.goldMult));
    const baseStones = nType === 'boss' ? 180 + run.floor * 60 : nType === 'elite' ? 110 + run.floor * 35 : 55 + run.floor * 25;
    const stoneGain = baseStones + (nType === 'battle' ? relicAgg.bonusStones : relicAgg.eliteBonusStones);

    run.gold += goldGain;
    run.stonesEarned += stoneGain;
    refreshAllRunHud();

    UI.showToast(`전투 승리! +${goldGain}G · +${stoneGain} 성석`);

    if (nType === 'boss') {
      if (run.floor >= 3) {
        finishRun(true);
        return;
      }
      run.baseHp = Math.min(run.maxBaseHp, run.baseHp + 2);
      openRelicDraft(() => {
        openRecruitDraft('👑 보스 토벌 기념 고급 모집!', 0.65, () => {
          run.floor += 1;
          run.mapCols = RG.generateFloorMap(run.floor);
          run.currentNodeId = null;
          UI.showToast(`🔥 ${run.floor}층으로 진입했습니다!`);
          enterMapView();
        });
      });
    } else if (nType === 'elite') {
      openRelicDraft(() => {
        openRecruitDraft('💀 엘리트 토벌 모집!', run.floor >= 2 ? 0.35 : 0.15, enterMapView);
      });
    } else {
      openRecruitDraft('⚔️ 전리품 영웅 모집 (3택1)', run.floor >= 3 ? 0.25 : 0, enterMapView);
    }
  }

  function handleBattleDefeat(res) {
    cancelAnimationFrame(rafId);
    run.inBattle = false;
    run.totalKills += res.kills;
    finishRun(false);
  }

  function finishRun(victory) {
    cancelAnimationFrame(rafId);
    if (engine) engine.finished = true;
    run.inBattle = false;
    UI.closeModal();

    const save = RG.getSave();
    const playSeconds = Math.round(run.activeSeconds || 0);
    save.stats.runs += 1;
    if (victory) save.stats.clears += 1;
    save.stats.totalKills += run.totalKills;
    save.stats.totalPlaySeconds = (save.stats.totalPlaySeconds || 0) + playSeconds;
    if (run.floor > save.stats.bestFloor) save.stats.bestFloor = run.floor;

    const star3Count = run.squad.filter((u) => u.star === 3).length;
    const star2Count = run.squad.filter((u) => u.star === 2).length;
    const score =
      (victory ? 3000 : 0) +
      run.floor * 750 +
      run.nodesCleared * 240 +
      run.totalKills * 18 +
      run.relics.length * 160 +
      star3Count * 600 +
      star2Count * 180 +
      run.baseHp * 50;

    // Play-based Rewards (play count & play time)
    const meta = run.metaBonuses || RG.getCombinedMetaBonuses();
    const playTimeStones = 15 + Math.floor(playSeconds / 60) * 15;
    const bonusClearStones = victory ? 250 : 25;
    const rawStones = run.stonesEarned + bonusClearStones + playTimeStones;
    const stonesBase = Math.round(rawStones * (1 + (meta.stoneMult || 0)));

    const medalsBase = 10 + Math.floor(playSeconds / 30) * 4 + run.nodesCleared * 5 + (victory ? 30 : 0);

    save.starStones += stonesBase;
    save.medals = (save.medals || 0) + medalsBase;

    const isNewBest = score > (save.stats.bestScore || 0);
    if (isNewBest) save.stats.bestScore = score;
    RG.writeSave();

    const msRes = RG.claimNewPlayMilestones();

    UI.renderResult({
      victory,
      score,
      floor: run.floor,
      kills: run.totalKills,
      playSeconds,
      stonesTotal: stonesBase + msRes.stones,
      medalsTotal: medalsBase + msRes.medals,
      newMilestones: msRes.claimed,
      isNewBest,
    });
  }

  // ==================== SHOP / EVENT / REST ====================
  function openShop() {
    run.inBattle = false;
    UI.showRunSubview('shop');
    const relicAgg = RG.aggregateRelics(run.relics);
    shopState = {
      freeRerollUsed: relicAgg.freeReroll <= 0,
      rerollCount: 0,
      units: [],
      relics: [],
    };
    rollShopStock();
    renderShopView();
  }

  function rollShopStock() {
    const picks = generateRecruitChoices(4, run.floor >= 2 ? 0.25 : 0);
    shopState.units = picks.map((p) => {
      const def = RG.UNIT_MAP[p.unitId];
      const base = def.rarity === 'SSR' ? 65 : def.rarity === 'SR' ? 48 : 35;
      return { unitId: p.unitId, star: p.star, price: p.star === 2 ? Math.round(base * 2.2) : base, sold: false };
    });
    const rels = generateRelicChoices(2);
    shopState.relics = rels.map((r) => ({
      relicId: r.id,
      price: r.tier === 'epic' || r.tier === 'cursed' || r.tier === 'boss' ? 135 : r.tier === 'rare' ? 105 : 75,
      sold: false,
    }));
  }

  function renderShopView() {
    const relicAgg = RG.aggregateRelics(run.relics);
    UI.renderShop(run, shopState, relicAgg, {
      buyUnit(idx, price) {
        const item = shopState.units[idx];
        if (!item || item.sold || run.gold < price) return;
        if (!canAcceptUnit(item.unitId, item.star)) {
          UI.showToast('스쿼드가 가득 찼습니다! 편대 관리에서 ★1을 해산하세요.');
          return;
        }
        RG.Audio.click();
        run.gold -= price;
        item.sold = true;
        addUnitToRun(item.unitId, item.star, () => renderShopView());
      },
      buyRelic(idx, price) {
        const item = shopState.relics[idx];
        if (!item || item.sold || run.gold < price) return;
        RG.Audio.merge();
        run.gold -= price;
        item.sold = true;
        grantRelicToRun(item.relicId);
        refreshAllRunHud();
        renderShopView();
      },
    });
  }

  function openEvent() {
    run.inBattle = false;
    UI.showRunSubview('event');
    const evt = RG.MYSTERY_EVENTS[Math.floor(Math.random() * RG.MYSTERY_EVENTS.length)];
    $('event-icon').textContent = evt.icon;
    $('event-title').textContent = evt.title;
    $('event-desc').textContent = evt.desc;
    const choicesEl = $('event-choices');
    const outcomeEl = $('event-outcome');
    choicesEl.classList.remove('hidden');
    outcomeEl.classList.add('hidden');
    choicesEl.innerHTML = '';

    evt.choices.forEach((ch) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'choice-btn';
      btn.innerHTML = `<strong>${ch.label}</strong>`;
      if (ch.hpCost && run.baseHp <= ch.hpCost) btn.disabled = true;
      if (ch.goldCost && run.gold < ch.goldCost) btn.disabled = true;
      if (ch.type === 'clone_unit' && !run.squad.some((u) => u.star === 1 && canAcceptUnit(u.unitId, 1))) btn.disabled = true;
      btn.onclick = () => resolveEventChoice(ch);
      choicesEl.appendChild(btn);
    });
  }

  function finishEventOutcome(msg) {
    refreshAllRunHud();
    markCurrentNodeCleared();
    $('event-choices').classList.add('hidden');
    const out = $('event-outcome');
    out.classList.remove('hidden');
    out.innerHTML = `<p>${msg}</p><button id="btn-event-cont" class="primary-btn sm" type="button">계속 탐험 →</button>`;
    $('btn-event-cont').onclick = () => {
      RG.Audio.click();
      enterMapView();
    };
  }

  function resolveEventChoice(ch) {
    RG.Audio.click();
    if (ch.type === 'hp_for_relic') {
      run.baseHp -= ch.hpCost;
      const rel = generateRelicChoices(1)[0];
      grantRelicToRun(rel.id);
      finishEventOutcome(`기지 HP -${ch.hpCost} 소모 후 유물 <strong>${rel.icon} ${rel.name}</strong> 획득!`);
    } else if (ch.type === 'heal_hp') {
      run.baseHp = Math.min(run.maxBaseHp, run.baseHp + ch.amount);
      finishEventOutcome(`기지 HP가 +${ch.amount} 회복되었습니다.`);
    } else if (ch.type === 'gain_stones') {
      run.stonesEarned += ch.amount;
      finishEventOutcome(`성석 +${ch.amount}개를 획득했습니다!`);
    } else if (ch.type === 'gain_gold') {
      run.gold += ch.amount;
      finishEventOutcome(`골드 +${ch.amount}G를 획득했습니다!`);
    } else if (ch.type === 'gain_gold_stones') {
      run.gold += ch.gold;
      run.stonesEarned += ch.stones;
      finishEventOutcome(`골드 +${ch.gold}G와 성석 +${ch.stones}개를 획득했습니다!`);
    } else if (ch.type === 'heal_and_gold') {
      run.baseHp = Math.min(run.maxBaseHp, run.baseHp + ch.hp);
      run.gold += ch.gold;
      finishEventOutcome(`기지 HP +${ch.hp} 회복 및 골드 +${ch.gold}G 획득!`);
    } else if (ch.type === 'max_hp_boost') {
      run.maxBaseHp += ch.amount;
      run.baseHp += ch.amount;
      finishEventOutcome(`기지 최대 HP +${ch.amount} 증가!`);
    } else if (ch.type === 'buy_relic') {
      run.gold -= ch.goldCost;
      const rel = generateRelicChoices(1)[0];
      grantRelicToRun(rel.id);
      finishEventOutcome(`${ch.goldCost}G로 유물 <strong>${rel.icon} ${rel.name}</strong> 획득!`);
    } else if (ch.type === 'gamble_chest') {
      if (Math.random() < 0.7) {
        const rel = generateRelicChoices(1)[0];
        grantRelicToRun(rel.id);
        finishEventOutcome(`대성공! 유물 <strong>${rel.icon} ${rel.name}</strong>을 손에 넣었습니다!`);
      } else {
        run.baseHp = Math.max(1, run.baseHp - 2);
        run.gold += 35;
        finishEventOutcome(`함정이 발동해 HP -2 피해를 입었지만 35G를 회수했습니다.`);
      }
    } else if (ch.type === 'clone_unit') {
      const candidates = run.squad.filter((u) => u.star === 1 && canAcceptUnit(u.unitId, 1));
      const target = candidates[Math.floor(Math.random() * candidates.length)] || run.squad[0];
      run.gold -= ch.goldCost;
      addUnitToRun(target.unitId, 1, () => {
        finishEventOutcome(`<strong>${RG.UNIT_MAP[target.unitId].name}</strong> 1명을 성공적으로 복제했습니다!`);
      });
    } else if (ch.type === 'free_recruit') {
      const pick = generateRecruitChoices(1, 0)[0];
      if (!canAcceptUnit(pick.unitId, 1)) {
        run.gold += 25;
        finishEventOutcome(`편대가 가득 차 <strong>${RG.UNIT_MAP[pick.unitId].name}</strong> 대신 지원금 +25G를 받았습니다.`);
      } else {
        addUnitToRun(pick.unitId, 1, () => {
          finishEventOutcome(`<strong>${RG.UNIT_MAP[pick.unitId].name}</strong>이(가) 부대에 합류했습니다!`);
        });
      }
    } else if (ch.type === 'open_recruit') {
      markCurrentNodeCleared();
      openRecruitDraft('🏕️ 선발대 합류 모집 (3택1)', 0.15, enterMapView);
    }
  }

  function openRest() {
    run.inBattle = false;
    UI.showRunSubview('rest');
    const star1Units = run.squad.filter((u) => u.star === 1);
    const promoteBtn = document.querySelector('[data-rest="promote"]');
    if (promoteBtn) promoteBtn.disabled = star1Units.length === 0;
  }

  // ==================== PAUSE & CANVAS POINTER ====================
  function pauseBattle(showOverlay) {
    if (!run || !run.inBattle || !engine || engine.finished) return;
    engine.paused = true;
    engine.hoverTile = null;
    if (showOverlay) UI.openModal('modal-pause');
  }

  function resumeBattle() {
    if (!engine) return;
    UI.closeModal();
    engine.paused = false;
    lastTs = performance.now();
  }

  function setupCanvasInput() {
    const canvas = $('battle-canvas');
    let dockDragUid = null;
    let dockDragActive = false;
    let dockStartY = 0;

    $('battle-dock').addEventListener('pointerdown', (e) => {
      if (!engine || engine.paused || engine.finished) return;
      const card = e.target.closest('.dock-card');
      if (!card || card.classList.contains('deployed') || card.classList.contains('disabled')) return;
      dockDragUid = card.dataset.uid;
      dockStartY = e.clientY;
      dockDragActive = false;
    });

    canvas.addEventListener('pointerdown', (e) => {
      if (!engine || engine.paused || engine.finished) return;
      const g = renderer.screenToGrid(e.clientX, e.clientY);
      if (!g.inside) return;

      if (engine.selectedBenchUid) {
        const inst = engine.squad.find((u) => u.uid === engine.selectedBenchUid);
        if (engine.canDeployAt(inst, g.col, g.row)) {
          engine.deployUnit(inst.uid, g.col, g.row);
          syncBattleUI();
          return;
        }
      }

      const clickedAlly = engine.deployed.find((a) => a.col === g.col && a.row === g.row);
      if (clickedAlly) {
        if (engine.selectedFieldUid === clickedAlly.uid && clickedAlly.energy >= clickedAlly.maxEnergy) {
          engine.triggerSkill(clickedAlly);
        } else {
          engine.selectedBenchUid = null;
          engine.selectedFieldUid = clickedAlly.uid;
        }
        syncBattleUI();
      } else {
        engine.selectedBenchUid = null;
        engine.selectedFieldUid = null;
        syncBattleUI();
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (!engine || !renderer) return;
      if (dockDragUid && Math.abs(e.clientY - dockStartY) > 18) {
        dockDragActive = true;
        engine.selectedFieldUid = null;
        engine.selectedBenchUid = dockDragUid;
      }
      if (dockDragActive || e.target === canvas) {
        const g = renderer.screenToGrid(e.clientX, e.clientY);
        engine.hoverTile = g.inside ? g : null;
      }
    });

    canvas.addEventListener('pointerleave', () => {
      if (engine && !dockDragActive) engine.hoverTile = null;
    });

    window.addEventListener('pointerup', (e) => {
      if (dockDragUid && dockDragActive && engine && renderer && !engine.paused && !engine.finished) {
        const g = renderer.screenToGrid(e.clientX, e.clientY);
        const inst = engine.squad.find((u) => u.uid === dockDragUid);
        if (g.inside && inst && engine.canDeployAt(inst, g.col, g.row)) {
          engine.deployUnit(inst.uid, g.col, g.row);
          syncBattleUI();
        }
      }
      dockDragUid = null;
      dockDragActive = false;
    });

    canvas.addEventListener('touchmove', (e) => {
      if (run && run.inBattle) e.preventDefault();
    }, { passive: false });
  }

  // ==================== WIRE EVENTS & BOOT ====================
  function bindEvents() {
    // Global synergy badge click -> show synergy effect modal
    document.addEventListener('click', (e) => {
      const synEl = e.target.closest('[data-syn-info]');
      if (!synEl) return;
      e.stopPropagation();
      RG.Audio.click();
      showInfoModal('synergy', synEl.dataset.synInfo);
    }, true);

    // Mute buttons
    document.querySelectorAll('.btn-mute-sync').forEach((btn) => {
      btn.addEventListener('click', () => {
        RG.toggleMute();
        UI.syncMuteButtons();
      });
    });

    // Lobby navigation
    $('btn-go-prep').onclick = () => {
      RG.Audio.click();
      if (!prepSelected.length) {
        prepSelected = RG.STARTER_UNITS.slice(0, 3);
      }
      UI.showScreen('prep');
      UI.renderPrep(prepSelected, togglePrepHero, prepSort, prepSynFilter);
    };

    $('btn-go-gacha').onclick = () => {
      RG.Audio.click();
      UI.renderGachaHeader();
      UI.renderGachaResults(gachaResults, gachaRevealed, revealGachaIndex);
      UI.showScreen('gacha');
    };

    $('btn-go-training').onclick = () => {
      RG.Audio.click();
      UI.showScreen('training');
      UI.renderTraining(handleBuyPlayUpgrade);
    };

    $('btn-go-codex').onclick = () => {
      RG.Audio.click();
      UI.showScreen('codex');
      UI.renderCodex(codexCategory, codexFilter, (id) => UI.openCodexDetail(id));
    };

    $('btn-open-save').onclick = () => {
      RG.Audio.click();
      $('save-code-area').value = '';
      $('save-msg').textContent = '';
      UI.openModal('modal-save');
    };

    // Gacha
    $('btn-gacha-back').onclick = () => { RG.Audio.click(); UI.renderLobby(); UI.showScreen('lobby'); };
    $('btn-pull-1').onclick = () => doGacha(1);
    $('btn-pull-10').onclick = () => doGacha(10);
    $('btn-gacha-reveal-all').onclick = () => {
      gachaResults.forEach((_, i) => gachaRevealed.add(i));
      UI.renderGachaResults(gachaResults, gachaRevealed, revealGachaIndex);
    };

    // Training
    $('btn-training-back').onclick = () => { RG.Audio.click(); UI.renderLobby(); UI.showScreen('lobby'); };

    // Codex
    $('btn-codex-back').onclick = () => { RG.Audio.click(); UI.renderLobby(); UI.showScreen('lobby'); };
    document.querySelectorAll('#codex-cat-tabs .filter-chip').forEach((chip) => {
      chip.onclick = () => {
        RG.Audio.click();
        codexCategory = chip.dataset.codexCat;
        document.querySelectorAll('#codex-cat-tabs .filter-chip').forEach((c) => c.classList.toggle('active', c === chip));
        UI.renderCodex(codexCategory, codexFilter, (id) => UI.openCodexDetail(id));
      };
    });
    document.querySelectorAll('#codex-filters .filter-chip').forEach((chip) => {
      chip.onclick = () => {
        RG.Audio.click();
        codexFilter = chip.dataset.filter;
        document.querySelectorAll('#codex-filters .filter-chip').forEach((c) => c.classList.toggle('active', c === chip));
        UI.renderCodex(codexCategory, codexFilter, (id) => UI.openCodexDetail(id));
      };
    });

    // Prep
    $('btn-prep-back').onclick = () => { RG.Audio.click(); UI.renderLobby(); UI.showScreen('lobby'); };
    document.querySelectorAll('#prep-sort-bar .filter-chip').forEach((chip) => {
      chip.onclick = () => {
        RG.Audio.click();
        prepSort = chip.dataset.prepSort;
        document.querySelectorAll('#prep-sort-bar .filter-chip').forEach((c) => c.classList.toggle('active', c === chip));
        UI.renderPrep(prepSelected, togglePrepHero, prepSort, prepSynFilter);
      };
    });
    document.querySelectorAll('#prep-synergy-filter .filter-chip').forEach((chip) => {
      chip.onclick = () => {
        RG.Audio.click();
        prepSynFilter = chip.dataset.prepSyn;
        document.querySelectorAll('#prep-synergy-filter .filter-chip').forEach((c) => c.classList.toggle('active', c === chip));
        UI.renderPrep(prepSelected, togglePrepHero, prepSort, prepSynFilter);
      };
    });
    $('btn-start-run').onclick = () => {
      if (prepSelected.length !== 3) return;
      RG.Audio.click();
      run = createRun(prepSelected);
      UI.showScreen('run');
      resolveMerges(enterMapView);
    };

    // Squad Manager
    $('btn-open-squad').onclick = () => {
      if (!run) return;
      RG.Audio.click();
      const dismissFn = (instUid) => {
        if (run.squad.length <= 3 || run.inBattle) return;
        RG.Audio.click();
        run.squad = run.squad.filter((u) => u.uid !== instUid);
        run.gold += 10;
        refreshAllRunHud();
        UI.renderSquadModal(run, dismissFn);
      };
      UI.renderSquadModal(run, dismissFn);
    };

    // Battle controls
    const SPEED_STEPS = [1, 2, 3, 4];
    $('btn-speed').onclick = () => {
      if (!engine) return;
      RG.Audio.click();
      const idx = SPEED_STEPS.indexOf(engine.speed);
      engine.speed = SPEED_STEPS[(idx + 1) % SPEED_STEPS.length];
      if (run) run.battleSpeed = engine.speed;
      UI.renderBattleHud(engine);
    };
    $('btn-autoskill').onclick = () => {
      if (!engine) return;
      RG.Audio.click();
      engine.autoSkillGlobal = !engine.autoSkillGlobal;
      const save = RG.getSave();
      save.settings.autoSkillDefault = engine.autoSkillGlobal;
      RG.writeSave();
      engine.deployed.forEach((a) => { a.autoSkill = engine.autoSkillGlobal; });
      UI.renderBattleHud(engine);
      if (engine.selectedFieldUid) UI.renderFieldInspector(engine, inspectorHandlers);
    };
    $('btn-cast-all').onclick = () => {
      if (!engine) return;
      if (engine.triggerAllReadySkills() > 0) syncBattleUI();
    };
    $('btn-run-pause').onclick = () => {
      RG.Audio.click();
      if (run && run.inBattle) pauseBattle(true);
      else UI.openModal('modal-pause');
    };

    // Shop buttons
    $('btn-shop-reroll').onclick = () => {
      if (!shopState || !run) return;
      const relicAgg = RG.aggregateRelics(run.relics);
      const totalDisc = Math.min(0.5, (relicAgg.shopDiscount || 0) + (run.metaBonuses ? run.metaBonuses.shopDiscount || 0 : 0));
      const disc = 1 - totalDisc;
      const baseReroll = 20 + (shopState.rerollCount || 0) * 10;
      const cost = shopState.freeRerollUsed ? Math.round(baseReroll * disc) : 0;
      if (run.gold < cost) return;
      RG.Audio.click();
      run.gold -= cost;
      if (shopState.freeRerollUsed) shopState.rerollCount = (shopState.rerollCount || 0) + 1;
      shopState.freeRerollUsed = true;
      rollShopStock();
      refreshAllRunHud();
      renderShopView();
    };
    $('btn-shop-heal').onclick = () => {
      if (!run) return;
      const relicAgg = RG.aggregateRelics(run.relics);
      const totalDisc = Math.min(0.5, (relicAgg.shopDiscount || 0) + (run.metaBonuses ? run.metaBonuses.shopDiscount || 0 : 0));
      const cost = Math.round(45 * (1 - totalDisc));
      if (run.gold < cost || run.baseHp >= run.maxBaseHp) return;
      RG.Audio.click();
      run.gold -= cost;
      run.baseHp = Math.min(run.maxBaseHp, run.baseHp + 3);
      refreshAllRunHud();
      renderShopView();
    };
    $('btn-shop-leave').onclick = () => {
      RG.Audio.click();
      markCurrentNodeCleared();
      enterMapView();
    };

    // Rest choices
    document.querySelectorAll('#rest-choices .choice-btn').forEach((btn) => {
      btn.onclick = () => {
        if (!run) return;
        const mode = btn.dataset.rest;
        RG.Audio.click();
        markCurrentNodeCleared();
        if (mode === 'heal') {
          const over = Math.max(0, run.baseHp + 4 - run.maxBaseHp);
          run.baseHp = Math.min(run.maxBaseHp, run.baseHp + 4);
          if (over > 0) run.baseShield += 2;
          UI.showToast('기지 내구도가 +4 회복되었습니다!');
          enterMapView();
        } else if (mode === 'promote') {
          const star1 = run.squad.filter((u) => u.star === 1);
          if (!star1.length) return;
          const picked = star1[Math.floor(Math.random() * star1.length)];
          picked.star = 2;
          picked.route = run.chosenRoutes[picked.unitId] || null;
          resolveMerges(() => {
            UI.showToast(`${RG.UNIT_MAP[picked.unitId].name} ★★ 긴급 승급!`);
            enterMapView();
          });
        } else if (mode === 'supply') {
          run.gold += 28;
          run.stonesEarned += 35;
          UI.showToast('보급품 +28G · +35 성석 획득!');
          enterMapView();
        }
      };
    });

    // Save modal
    $('btn-save-export').onclick = () => {
      const code = RG.exportSaveCode();
      $('save-code-area').value = code;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).then(
          () => { $('save-msg').textContent = '세이브 코드가 클립보드에 복사되었습니다!'; },
          () => { $('save-msg').textContent = '세이브 코드를 생성했습니다. 직접 복사하세요.'; }
        );
      } else {
        $('save-msg').textContent = '세이브 코드를 생성했습니다. 직접 복사하세요.';
      }
    };
    $('btn-save-import').onclick = () => {
      const res = RG.importSaveCode($('save-code-area').value);
      if (res.ok) {
        $('save-msg').textContent = '세이브 데이터를 성공적으로 불러왔습니다!';
        UI.renderLobby();
        UI.showToast('세이브 복원 완료!');
      } else {
        $('save-msg').textContent = res.reason;
      }
    };

    // Pause modal
    $('btn-pause-resume').onclick = () => {
      RG.Audio.click();
      if (run && run.inBattle) resumeBattle();
      else UI.closeModal();
    };
    $('btn-pause-abandon').onclick = () => {
      RG.Audio.click();
      UI.closeModal();
      if (run) finishRun(false);
      else {
        UI.renderLobby();
        UI.showScreen('lobby');
      }
    };

    // Modal close buttons
    document.querySelectorAll('.btn-close-modal').forEach((btn) => {
      btn.onclick = () => { RG.Audio.click(); UI.closeModal(); };
    });

    // Result buttons
    $('btn-result-retry').onclick = () => {
      RG.Audio.click();
      UI.showScreen('prep');
      UI.renderPrep(prepSelected, togglePrepHero, prepSort, prepSynFilter);
    };
    $('btn-result-lobby').onclick = () => {
      RG.Audio.click();
      UI.renderLobby();
      UI.showScreen('lobby');
    };

    // Keyboard shortcuts + Alt prevention during battle
    window.addEventListener('keydown', (e) => {
      if (run && run.inBattle && e.key === 'Alt') {
        e.preventDefault();
        return;
      }
      if (!run || !run.inBattle || !engine || engine.finished) return;
      const k = e.key.toLowerCase();
      if (e.code === 'Space' || k === 'p') {
        e.preventDefault();
        if (engine.paused) resumeBattle();
        else pauseBattle(true);
      } else if (k === '1' || k === '2' || k === '3' || k === '4') {
        engine.speed = Number(k);
        if (run) run.battleSpeed = engine.speed;
        UI.renderBattleHud(engine);
      } else if (k === 'q') {
        $('btn-autoskill').click();
      } else if (k === 'e') {
        $('btn-cast-all').click();
      } else if (e.key === 'Escape') {
        if (engine.selectedBenchUid || engine.selectedFieldUid) {
          engine.selectedBenchUid = null;
          engine.selectedFieldUid = null;
          syncBattleUI();
        } else if (!engine.paused) {
          pauseBattle(true);
        } else {
          resumeBattle();
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      if (run && run.inBattle && e.key === 'Alt') e.preventDefault();
    });

    // Auto-pause lifecycle (AGENTS.md)
    window.addEventListener('blur', () => pauseBattle(true));
    window.addEventListener('pagehide', () => pauseBattle(true));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) pauseBattle(true);
    });
  }

  function handleBuyPlayUpgrade(upgradeId) {
    const res = RG.buyPlayUpgrade(upgradeId);
    if (!res.ok) {
      UI.showToast(res.reason);
      return;
    }
    RG.Audio.merge();
    UI.renderTraining(handleBuyPlayUpgrade);
  }

  function togglePrepHero(id) {
    RG.Audio.click();
    const idx = prepSelected.indexOf(id);
    if (idx !== -1) prepSelected.splice(idx, 1);
    else if (prepSelected.length < 3) prepSelected.push(id);
    else {
      prepSelected.shift();
      prepSelected.push(id);
    }
    UI.renderPrep(prepSelected, togglePrepHero, prepSort, prepSynFilter);
  }

  function doGacha(count) {
    const res = RG.performGachaPull(count);
    if (!res.ok) {
      UI.showToast(res.reason);
      return;
    }
    const hasSsr = res.results.some((r) => r.rarity === 'SSR');
    RG.Audio.gacha(hasSsr);
    gachaResults = res.results;
    gachaRevealed = new Set();
    if (count === 1) gachaRevealed.add(0);
    UI.renderGachaHeader();
    UI.renderGachaResults(gachaResults, gachaRevealed, revealGachaIndex);
  }

  function revealGachaIndex(idx) {
    RG.Audio.click();
    gachaRevealed.add(idx);
    UI.renderGachaResults(gachaResults, gachaRevealed, revealGachaIndex);
  }

  function init() {
    RG.loadSave();
    syncHubLinksAndVersion();
    setupCanvasInput();
    bindEvents();
    UI.renderLobby();
    UI.showScreen('lobby');
  }

  init();
})();
