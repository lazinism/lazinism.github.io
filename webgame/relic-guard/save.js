(() => {
  'use strict';

  const RG = (window.RG = window.RG || {});

  function createDefaultPlayUpgrades() {
    const map = {};
    RG.PLAY_UPGRADES.forEach((u) => {
      map[u.id] = 0;
    });
    return map;
  }

  function createDefaultSave() {
    const unlockedUnits = {};
    RG.STARTER_UNITS.forEach((id) => {
      unlockedUnits[id] = { limitBreak: 0, pulls: 1 };
    });
    return {
      version: 2,
      starStones: RG.GACHA.STARTER_STONES,
      medals: 0,
      pityCounter: 0,
      unlockedUnits,
      codexEvo: {},
      codexRelics: {},
      playUpgrades: createDefaultPlayUpgrades(),
      claimedPlayMilestones: {},
      stats: {
        runs: 0,
        clears: 0,
        bestScore: 0,
        bestFloor: 1,
        totalKills: 0,
        totalPlaySeconds: 0,
      },
      settings: {
        muted: false,
        autoSkillDefault: true,
      },
    };
  }

  function sanitizeSave(raw) {
    const base = createDefaultSave();
    if (!raw || typeof raw !== 'object') return base;

    base.starStones = Math.max(0, Math.floor(Number(raw.starStones) || 0));
    base.medals = Math.max(0, Math.floor(Number(raw.medals) || 0));
    base.pityCounter = Math.max(0, Math.floor(Number(raw.pityCounter) || 0));

    if (raw.unlockedUnits && typeof raw.unlockedUnits === 'object') {
      Object.keys(raw.unlockedUnits).forEach((id) => {
        if (!RG.UNIT_MAP[id]) return;
        const entry = raw.unlockedUnits[id];
        base.unlockedUnits[id] = {
          limitBreak: Math.max(0, Math.floor(Number(entry.limitBreak) || 0)),
          pulls: Math.max(1, Math.floor(Number(entry.pulls) || 1)),
        };
      });
    }
    RG.STARTER_UNITS.forEach((id) => {
      if (!base.unlockedUnits[id]) base.unlockedUnits[id] = { limitBreak: 0, pulls: 1 };
    });

    if (raw.codexEvo && typeof raw.codexEvo === 'object') {
      Object.keys(raw.codexEvo).forEach((id) => {
        if (!RG.UNIT_MAP[id]) return;
        const e = raw.codexEvo[id] || {};
        base.codexEvo[id] = { A: !!e.A, B: !!e.B, A3: !!e.A3, B3: !!e.B3 };
      });
    }

    if (raw.codexRelics && typeof raw.codexRelics === 'object') {
      Object.keys(raw.codexRelics).forEach((rid) => {
        if (RG.RELIC_MAP && RG.RELIC_MAP[rid] && raw.codexRelics[rid]) {
          base.codexRelics[rid] = true;
        }
      });
    }

    if (raw.playUpgrades && typeof raw.playUpgrades === 'object') {
      RG.PLAY_UPGRADES.forEach((u) => {
        const lv = Math.floor(Number(raw.playUpgrades[u.id]) || 0);
        base.playUpgrades[u.id] = Math.max(0, Math.min(u.maxLv, lv));
      });
    }

    if (raw.claimedPlayMilestones && typeof raw.claimedPlayMilestones === 'object') {
      Object.keys(raw.claimedPlayMilestones).forEach((mid) => {
        if (raw.claimedPlayMilestones[mid]) base.claimedPlayMilestones[mid] = true;
      });
    }

    if (raw.stats && typeof raw.stats === 'object') {
      base.stats.runs = Math.max(0, Math.floor(Number(raw.stats.runs) || 0));
      base.stats.clears = Math.max(0, Math.floor(Number(raw.stats.clears) || 0));
      base.stats.bestScore = Math.max(0, Math.floor(Number(raw.stats.bestScore) || 0));
      base.stats.bestFloor = Math.max(1, Math.min(3, Math.floor(Number(raw.stats.bestFloor) || 1)));
      base.stats.totalKills = Math.max(0, Math.floor(Number(raw.stats.totalKills) || 0));
      base.stats.totalPlaySeconds = Math.max(0, Math.floor(Number(raw.stats.totalPlaySeconds) || 0));
    }

    if (raw.settings && typeof raw.settings === 'object') {
      base.settings.muted = !!raw.settings.muted;
      base.settings.autoSkillDefault = raw.settings.autoSkillDefault !== false;
    }

    return base;
  }

  let currentSave = null;

  RG.loadSave = function () {
    if (currentSave) return currentSave;
    try {
      const txt = localStorage.getItem(RG.SAVE_KEY);
      const parsed = txt ? JSON.parse(txt) : null;
      currentSave = sanitizeSave(parsed);
      const bestExt = parseInt(localStorage.getItem(RG.BEST_SCORE_KEY) || '0', 10);
      if (Number.isFinite(bestExt) && bestExt > currentSave.stats.bestScore) {
        currentSave.stats.bestScore = bestExt;
      }
    } catch {
      currentSave = createDefaultSave();
    }
    RG.writeSave();
    return currentSave;
  };

  RG.writeSave = function () {
    if (!currentSave) return;
    try {
      localStorage.setItem(RG.SAVE_KEY, JSON.stringify(currentSave));
      localStorage.setItem(RG.BEST_SCORE_KEY, String(currentSave.stats.bestScore || 0));
    } catch {
      // ignore quota errors
    }
  };

  RG.getSave = function () {
    return currentSave || RG.loadSave();
  };

  RG.getUnlockedUnitIds = function () {
    const save = RG.getSave();
    return Object.keys(save.unlockedUnits).filter((id) => !!RG.UNIT_MAP[id]);
  };

  RG.getUnitLimitBreak = function (unitId) {
    const save = RG.getSave();
    return save.unlockedUnits[unitId] ? save.unlockedUnits[unitId].limitBreak : 0;
  };

  RG.recordEvolutionCodex = function (unitId, star, route) {
    if (!RG.UNIT_MAP[unitId] || !route) return;
    const save = RG.getSave();
    if (!save.codexEvo[unitId]) {
      save.codexEvo[unitId] = { A: false, B: false, A3: false, B3: false };
    }
    const rec = save.codexEvo[unitId];
    if (star >= 2) rec[route] = true;
    if (star >= 3) rec[`${route}3`] = true;
    RG.writeSave();
  };

  RG.recordRelicCodex = function (relicId) {
    if (!RG.RELIC_MAP || !RG.RELIC_MAP[relicId]) return;
    const save = RG.getSave();
    if (!save.codexRelics[relicId]) {
      save.codexRelics[relicId] = true;
      RG.writeSave();
    }
  };

  RG.getPlayUpgradeEffects = function () {
    const save = RG.getSave();
    const up = save.playUpgrades || {};
    return {
      atkPct: (up.atkTrain || 0) * 0.02,
      hpPct: (up.hpTrain || 0) * 0.02,
      startDp: (up.dpTrain || 0) * 1,
      startGold: (up.goldTrain || 0) * 5,
      stoneMult: (up.stoneTrain || 0) * 0.04,
    };
  };

  RG.getPlayUpgradeCost = function (upgDef, curLv) {
    return upgDef.baseCost + curLv * upgDef.costStep;
  };

  RG.buyPlayUpgrade = function (upgradeId) {
    const save = RG.getSave();
    const def = RG.PLAY_UPGRADES.find((u) => u.id === upgradeId);
    if (!def) return { ok: false, reason: '존재하지 않는 훈련입니다.' };
    const lv = save.playUpgrades[upgradeId] || 0;
    if (lv >= def.maxLv) return { ok: false, reason: '이미 최고 레벨에 도달했습니다.' };
    const cost = RG.getPlayUpgradeCost(def, lv);
    if (save.medals < cost) return { ok: false, reason: '전술 훈장이 부족합니다.' };
    save.medals -= cost;
    save.playUpgrades[upgradeId] = lv + 1;
    RG.writeSave();
    return { ok: true, newLv: lv + 1 };
  };

  RG.claimNewPlayMilestones = function () {
    const save = RG.getSave();
    const claimed = [];
    let stones = 0;
    let medals = 0;
    RG.PLAY_MILESTONES.forEach((m) => {
      if (save.claimedPlayMilestones[m.id]) return;
      const val = m.type === 'runs' ? save.stats.runs : save.stats.totalPlaySeconds;
      if (val >= m.target) {
        save.claimedPlayMilestones[m.id] = true;
        save.starStones += m.stones;
        save.medals += m.medals;
        stones += m.stones;
        medals += m.medals;
        claimed.push(m);
      }
    });
    if (claimed.length) RG.writeSave();
    return { claimed, stones, medals };
  };

  RG.getCodexProgress = function () {
    const save = RG.getSave();
    const unlockedCount = Object.keys(save.unlockedUnits).filter((id) => !!RG.UNIT_MAP[id]).length;
    const relicCount = Object.keys(save.codexRelics || {}).filter((id) => !!(RG.RELIC_MAP && RG.RELIC_MAP[id])).length;
    let evoCount = 0;
    let awakenedCount = 0;
    RG.UNITS.forEach((u) => {
      const rec = save.codexEvo[u.id];
      if (!rec) return;
      if (rec.A) evoCount += 1;
      if (rec.B) evoCount += 1;
      if (rec.A3) awakenedCount += 1;
      if (rec.B3) awakenedCount += 1;
    });

    const perks = {
      atkPct: 0,
      hpPct: 0,
      spdPct: 0,
      critPct: 0,
      penPct: 0,
      skillPowerPct: 0,
      startEnergyPct: 0,
      maxEnergyReduction: 0,
      star2EvoAtkPct: 0,
      awakenAtkPct: 0,
      evoBaseHeal: 0,
      startDp: 0,
      startGold: 0,
      deployBonus: 0,
      startShield: 0,
      startRelicsCommon: 0,
      startRelicsRare: 0,
      bonusStarterHero: 0,
      autoPromoteStarter: 0,
      shopDiscount: 0,
    };

    const milestones = RG.CODEX_MILESTONES.map((m) => {
      const val = m.category === 'unit' ? unlockedCount : m.category === 'evo' ? evoCount : relicCount;
      const done = val >= m.count;
      if (done && m.perks) {
        Object.keys(m.perks).forEach((k) => {
          if (perks[k] !== undefined) perks[k] += m.perks[k];
        });
      }
      return Object.assign({ current: val, done }, m);
    });

    // Extra dramatic perk for ★★★ Awakened collection
    if (awakenedCount >= 6) perks.awakenAtkPct += 0.25;
    if (awakenedCount >= 18) perks.awakenAtkPct += 0.35;

    return {
      unlockedCount,
      totalUnits: RG.UNITS.length,
      evoCount,
      totalEvos: RG.UNITS.length * 2,
      awakenedCount,
      relicCount,
      totalRelics: RG.RELICS ? RG.RELICS.length : 24,
      milestones,
      perks,
    };
  };

  RG.getCombinedMetaBonuses = function () {
    const train = RG.getPlayUpgradeEffects();
    const codex = RG.getCodexProgress();
    const p = codex.perks;
    return {
      train,
      codex,
      atkPct: train.atkPct + p.atkPct,
      hpPct: train.hpPct + p.hpPct,
      spdPct: p.spdPct,
      critPct: p.critPct,
      penPct: p.penPct,
      skillPowerPct: p.skillPowerPct,
      startEnergyPct: p.startEnergyPct,
      maxEnergyReduction: p.maxEnergyReduction,
      star2EvoAtkPct: p.star2EvoAtkPct,
      awakenAtkPct: p.awakenAtkPct,
      evoBaseHeal: p.evoBaseHeal,
      startDp: train.startDp + p.startDp,
      startGold: train.startGold + p.startGold,
      deployBonus: p.deployBonus,
      startShield: p.startShield,
      startRelicsCommon: p.startRelicsCommon,
      startRelicsRare: p.startRelicsRare,
      bonusStarterHero: p.bonusStarterHero,
      autoPromoteStarter: p.autoPromoteStarter,
      shopDiscount: p.shopDiscount,
      stoneMult: train.stoneMult,
    };
  };

  RG.performGachaPull = function (count) {
    const save = RG.getSave();
    const cost = count === 10 ? RG.GACHA.COST_TEN : RG.GACHA.COST_SINGLE;
    if (save.starStones < cost) {
      return { ok: false, reason: '성석이 부족합니다.' };
    }

    save.starStones -= cost;
    const pools = {
      R: RG.UNITS.filter((u) => u.rarity === 'R'),
      SR: RG.UNITS.filter((u) => u.rarity === 'SR'),
      SSR: RG.UNITS.filter((u) => u.rarity === 'SSR'),
    };

    const results = [];
    let hasSrPlus = false;

    for (let i = 0; i < count; i += 1) {
      save.pityCounter += 1;
      let rarity = 'R';
      if (save.pityCounter >= RG.GACHA.PITY_SSR) {
        rarity = 'SSR';
      } else if (count === 10 && i === 9 && !hasSrPlus) {
        rarity = Math.random() < 0.16 ? 'SSR' : 'SR';
      } else {
        const roll = Math.random();
        if (roll < RG.GACHA.RATES.SSR) rarity = 'SSR';
        else if (roll < RG.GACHA.RATES.SSR + RG.GACHA.RATES.SR) rarity = 'SR';
        else rarity = 'R';
      }

      if (rarity === 'SSR') {
        save.pityCounter = 0;
        hasSrPlus = true;
      } else if (rarity === 'SR') {
        hasSrPlus = true;
      }

      const pool = pools[rarity];
      const unit = pool[Math.floor(Math.random() * pool.length)];
      const existing = save.unlockedUnits[unit.id];
      const isNew = !existing;
      if (isNew) {
        save.unlockedUnits[unit.id] = { limitBreak: 0, pulls: 1 };
      } else {
        existing.limitBreak += 1;
        existing.pulls += 1;
      }

      results.push({
        unit,
        rarity,
        isNew,
        limitBreak: save.unlockedUnits[unit.id].limitBreak,
      });
    }

    RG.writeSave();
    return { ok: true, results, pityCounter: save.pityCounter, starStones: save.starStones };
  };

  function simpleChecksum(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i += 1) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36).toUpperCase();
  }

  RG.exportSaveCode = function () {
    const save = RG.getSave();
    const json = JSON.stringify(save);
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 1) {
      bin += String.fromCharCode(bytes[i]);
    }
    const b64 = btoa(bin);
    return `RG1:${b64}:${simpleChecksum(b64)}`;
  };

  RG.importSaveCode = function (code) {
    if (!code || typeof code !== 'string') {
      return { ok: false, reason: '세이브 코드를 입력하세요.' };
    }
    const trimmed = code.trim();
    const parts = trimmed.split(':');
    if (parts.length !== 3 || parts[0] !== 'RG1') {
      return { ok: false, reason: '올바른 RELIC GUARD 세이브 코드 형식이 아닙니다.' };
    }
    const [, b64, sig] = parts;
    if (simpleChecksum(b64) !== sig) {
      return { ok: false, reason: '세이브 코드가 손상되었거나 변조되었습니다.' };
    }
    try {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) {
        bytes[i] = bin.charCodeAt(i);
      }
      const json = new TextDecoder().decode(bytes);
      const parsed = JSON.parse(json);
      currentSave = sanitizeSave(parsed);
      RG.writeSave();
      return { ok: true };
    } catch {
      return { ok: false, reason: '세이브 데이터를 해독할 수 없습니다.' };
    }
  };
})();
