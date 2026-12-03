(() => {
  'use strict';

  const RG = (window.RG = window.RG || {});

  const ENEMY_DEFS = {
    grunt: { id: 'grunt', name: '균열 보병', hp: 310, atk: 58, def: 12, speed: 1.15, atkInt: 1.15, radius: 0.28, color: '#f87171', shape: 'circle', dpKill: 1 },
    runner: { id: 'runner', name: '그림자 사냥개', hp: 195, atk: 52, def: 4, speed: 2.05, atkInt: 0.9, radius: 0.24, color: '#fb923c', shape: 'diamond', dpKill: 1 },
    swarm: { id: 'swarm', name: '공허 유충', hp: 145, atk: 36, def: 0, speed: 1.65, atkInt: 0.85, radius: 0.2, color: '#c084fc', shape: 'tri', dpKill: 0 },
    brute: { id: 'brute', name: '철갑 중장병', hp: 820, atk: 96, def: 58, speed: 0.72, atkInt: 1.45, radius: 0.36, color: '#94a3b8', shape: 'hex', dpKill: 2 },
    caster_mob: { id: 'caster_mob', name: '차원 술사', hp: 360, atk: 72, def: 16, speed: 0.95, atkInt: 1.6, ranged: 2.3, radius: 0.29, color: '#a855f7', shape: 'star', dpKill: 2 },
    elite_knight: { id: 'elite_knight', name: '정예 심연 기사', hp: 1450, atk: 132, def: 46, speed: 0.88, atkInt: 1.25, radius: 0.39, color: '#e11d48', shape: 'hex', isElite: true, dpKill: 3 },
    boss_lava: { id: 'boss_lava', name: '용암 철갑 거수', hp: 4600, atk: 185, def: 65, speed: 0.56, atkInt: 1.4, radius: 0.52, color: '#f97316', shape: 'boss', isBoss: true, bossSkill: 'lava_eruption', dpKill: 6 },
    boss_frostvoid: { id: 'boss_frostvoid', name: '서리 공허 군주', hp: 6200, atk: 215, def: 52, speed: 0.62, atkInt: 1.25, ranged: 2.2, radius: 0.52, color: '#38bdf8', shape: 'boss', isBoss: true, bossSkill: 'frost_summon', dpKill: 6 },
    boss_apocalypse: { id: 'boss_apocalypse', name: '태초의 종말룡', hp: 8800, atk: 260, def: 70, speed: 0.58, atkInt: 1.2, ranged: 2.4, radius: 0.58, color: '#e879f9', shape: 'boss', isBoss: true, bossSkill: 'apocalypse_breath', dpKill: 8 },
  };

  function dist(ax, ay, bx, by) {
    return Math.hypot(ax - bx, ay - by);
  }

  class BattleEngine {
    constructor(opts) {
      this.floor = opts.floor || 1;
      this.nodeType = opts.nodeType || 'battle';
      this.mapDef = opts.mapDef;
      this.squad = opts.squad || [];
      this.synergies = opts.synergies;
      this.relicAgg = opts.relicAgg;
      this.meta = opts.metaBonuses || opts.codexBonuses || { atkPct: 0, hpPct: 0 };
      this.callbacks = opts.callbacks || {};

      this.maxBaseHp = opts.maxBaseHp || RG.RUN_DEFAULTS.MAX_HP;
      this.baseHp = opts.baseHp || RG.RUN_DEFAULTS.START_HP;

      const synMap = this.synergies.map;
      const lightTier = synMap.light ? synMap.light.activeTier : 0;
      const guardTier = synMap.guardian ? synMap.guardian.activeTier : 0;
      const casterTier = synMap.caster ? synMap.caster.activeTier : 0;

      this.baseShield = (opts.baseShield || 0) + (this.meta.startShield || 0) + this.relicAgg.startBaseShield + (lightTier >= 1 ? 2 : 0) + (lightTier >= 2 ? 2 : 0);
      this.deployLimit = (opts.deployLimit || RG.RUN_DEFAULTS.START_DEPLOY_LIMIT) + (this.meta.deployBonus || 0) + this.relicAgg.deployLimitBonus;
      this.dp = RG.RUN_DEFAULTS.START_DP + (this.meta.startDp || 0) + this.relicAgg.startDp + (guardTier >= 3 ? 8 : 0);

      this.speed = 1;
      this.paused = false;
      this.autoSkillGlobal = opts.autoSkillGlobal !== false;
      this.elapsed = 0;
      this.finished = false;

      this.deployed = [];
      this.enemies = [];
      this.projectiles = [];
      this.effects = [];
      this.floatTexts = [];

      this.cooldowns = {};
      this.selectedBenchUid = null;
      this.selectedFieldUid = null;
      this.hoverTile = null;

      this.kills = 0;
      this.leaks = 0;
      this.bossEntity = null;

      this.wave = 1;
      this.spawnQueue = [];
      this.buildWaves();
      this.totalToSpawn = this.spawnQueue.length;
      this.spawnedCount = 0;
      this.nextWaveTime = 0;
      this.activeBossWarning = 0;
    }

    buildWaves() {
      const lanes = this.mapDef.paths.length;
      const isElite = this.nodeType === 'elite';
      const isBoss = this.nodeType === 'boss';
      const totalWaves = isBoss ? 4 : isElite ? 4 : 3;
      this.totalWaves = totalWaves;

      let t = 1.6;
      const pickLane = (i) => i % lanes;

      for (let w = 1; w <= totalWaves; w += 1) {
        const waveStart = t;
        if (w === 1) {
          for (let i = 0; i < 4 + this.floor; i += 1) {
            this.spawnQueue.push({ time: t, typeId: i % 3 === 2 ? 'runner' : 'grunt', lane: pickLane(i), wave: w });
            t += 1.35;
          }
        } else if (w === 2) {
          for (let i = 0; i < 5 + this.floor * 2; i += 1) {
            const typeId = i % 4 === 0 ? 'brute' : i % 3 === 1 ? 'swarm' : 'grunt';
            const count = typeId === 'swarm' ? 2 : 1;
            for (let k = 0; k < count; k += 1) {
              this.spawnQueue.push({ time: t + k * 0.35, typeId, lane: pickLane(i), wave: w });
            }
            t += 1.25;
          }
        } else if (w === 3) {
          for (let i = 0; i < 6 + this.floor * 2; i += 1) {
            const typeId = i === 3 ? 'caster_mob' : i % 3 === 0 ? 'brute' : i % 2 === 0 ? 'runner' : 'grunt';
            this.spawnQueue.push({ time: t, typeId, lane: pickLane(i), wave: w });
            t += 1.1;
          }
          if (isElite && !isBoss) {
            this.spawnQueue.push({ time: t + 0.5, typeId: 'elite_knight', lane: 0, wave: w });
          }
        } else if (w === 4) {
          for (let i = 0; i < 6 + this.floor * 2; i += 1) {
            const typeId = i % 3 === 0 ? 'caster_mob' : i % 2 === 0 ? 'brute' : 'runner';
            this.spawnQueue.push({ time: t, typeId, lane: pickLane(i), wave: w });
            t += 1.0;
          }
          if (isElite) {
            this.spawnQueue.push({ time: t + 0.4, typeId: 'elite_knight', lane: 0, wave: w });
            if (this.floor >= 2) {
              this.spawnQueue.push({ time: t + 1.4, typeId: 'elite_knight', lane: pickLane(1), wave: w });
            }
          }
          if (isBoss) {
            const bossId = this.floor === 1 ? 'boss_lava' : this.floor === 2 ? 'boss_frostvoid' : 'boss_apocalypse';
            this.spawnQueue.push({ time: t + 1.2, typeId: bossId, lane: 0, wave: w, isBossSpawn: true });
          }
        }
        t = Math.max(t + 4.8, waveStart + 11.5);
      }
      this.spawnQueue.sort((a, b) => a.time - b.time);
    }

    getGridTile(col, row) {
      if (row < 0 || row >= RG.GRID.ROWS || col < 0 || col >= RG.GRID.COLS) return -1;
      return this.mapDef.grid[row][col];
    }

    isTileOccupied(col, row) {
      return this.deployed.some((u) => u.col === col && u.row === row);
    }

    canDeployAt(unitInst, col, row) {
      if (!unitInst) return false;
      const def = RG.UNIT_MAP[unitInst.unitId];
      if (!def) return false;
      if (this.deployed.some((u) => u.uid === unitInst.uid)) return false;
      if ((this.cooldowns[unitInst.uid] || 0) > 0) return false;
      if (this.deployed.length >= this.deployLimit) return false;
      if (this.dp < def.cost) return false;
      const tile = this.getGridTile(col, row);
      if (this.isTileOccupied(col, row)) return false;
      if (def.placement === 'ground') return tile === RG.GRID.TILE_GROUND;
      return tile === RG.GRID.TILE_HIGH;
    }

    computeAllyCombatStats(unitInst) {
      const def = RG.UNIT_MAP[unitInst.unitId];
      const lb = RG.getUnitLimitBreak ? RG.getUnitLimitBreak(unitInst.unitId) : 0;
      const d = RG.getUnitDisplayStats(def, unitInst.star, unitInst.route, lb);
      const synMap = this.synergies.map;

      const lightTier = synMap.light ? synMap.light.activeTier : 0;
      const guardTier = synMap.guardian ? synMap.guardian.activeTier : 0;
      const sniperTier = synMap.sniper ? synMap.sniper.activeTier : 0;
      const casterTier = synMap.caster ? synMap.caster.activeTier : 0;
      const suppTier = synMap.supporter ? synMap.supporter.activeTier : 0;
      const lightnTier = synMap.lightning ? synMap.lightning.activeTier : 0;
      const voidTier = synMap.void ? synMap.void.activeTier : 0;

      const tags = RG.getUnitTags(def, unitInst.star, unitInst.route);
      const isGuardian = tags.includes('guardian');
      const isSniper = tags.includes('sniper');
      const isCaster = tags.includes('caster');
      const isSupporter = tags.includes('supporter');

      let atkMult = 1 + (this.meta.atkPct || 0) + this.relicAgg.atkPct;
      atkMult += this.synergies.activeCount * this.relicAgg.perSynergyStat;
      if (lightTier === 1) atkMult += 0.14;
      else if (lightTier >= 2) atkMult += 0.32;
      if (unitInst.star >= 2) atkMult += this.relicAgg.star2AtkPct + (this.meta.star2EvoAtkPct || 0);
      if (unitInst.star >= 3) atkMult += this.relicAgg.star3ExtraAtkPct + (this.meta.awakenAtkPct || 0);

      let hpMult = 1 + (this.meta.hpPct || 0) + this.relicAgg.hpPct;
      hpMult += this.synergies.activeCount * this.relicAgg.perSynergyStat;
      if (def.placement === 'ground') hpMult += this.relicAgg.groundHpPct;
      if (isGuardian) {
        if (guardTier === 1) hpMult += 0.22;
        else if (guardTier === 2) hpMult += 0.45;
        else if (guardTier >= 3) hpMult += 0.8;
      }

      let spdMult = 1 + (this.meta.spdPct || 0) + this.relicAgg.spdPct;
      if (lightnTier === 1) spdMult += 0.12;
      else if (lightnTier >= 2) spdMult += 0.28;
      if (suppTier === 2) spdMult += 0.1;
      else if (suppTier >= 3) spdMult += 0.22;

      let critChance = d.critBonus + (this.meta.critPct || 0) + this.relicAgg.critBonus;
      let critMult = 1.65;
      if (isSniper) {
        if (sniperTier === 1) { critChance += 0.2; critMult = 1.75; }
        else if (sniperTier === 2) { critChance += 0.38; critMult = 2.0; }
        else if (sniperTier >= 3) { critChance += 0.6; critMult = 2.35; }
      }

      let pen = d.penBonus + (this.meta.penPct || 0) + this.relicAgg.penBonus;
      if (voidTier === 1) pen += 0.3;
      else if (voidTier >= 2) pen += 0.6;
      pen = Math.min(1, pen);

      let range = d.range;
      if (def.placement === 'ground') range += 0.25;
      if (def.placement === 'high') range += this.relicAgg.highRangeBonus;
      if (isSniper && sniperTier >= 2) range += 0.6;

      let block = d.block;
      if (def.placement === 'ground') {
        block += this.relicAgg.extraBlock;
        if (isGuardian && guardTier >= 3) block += 1;
        block = Math.min(5, block);
      }

      const energyReduction = this.relicAgg.maxEnergyReduction + (this.meta.maxEnergyReduction || 0);
      let maxEnergy = Math.round(def.maxEnergy * Math.max(0.4, 1 - energyReduction));
      let energyRate = 1;
      if (casterTier === 1 && isCaster) energyRate += 0.15;
      else if (casterTier === 2) energyRate += 0.25;
      else if (casterTier >= 3) energyRate += 0.45;

      let skillPowerMult = 1 + (this.meta.skillPowerPct || 0);
      if (isCaster) {
        if (casterTier === 1) skillPowerMult += 0.2;
        else if (casterTier === 2) skillPowerMult += 0.45;
        else if (casterTier >= 3) skillPowerMult += 0.8;
      }
      if (isCaster || isSupporter) skillPowerMult += this.relicAgg.casterSupportPower;

      let suppEfficiency = 1;
      if (isSupporter) {
        if (suppTier === 1) suppEfficiency += 0.25;
        else if (suppTier === 2) suppEfficiency += 0.5;
        else if (suppTier >= 3) suppEfficiency += 0.9;
      }

      const startPct = Math.min(0.9, (casterTier >= 3 ? 0.4 : 0) + (this.meta.startEnergyPct || 0));
      const startEnergy = Math.round(maxEnergy * startPct);

      return {
        title: d.title,
        maxHp: Math.round(d.hp * hpMult),
        atk: Math.round(d.atk * atkMult),
        baseInterval: d.atkInterval,
        spdMult,
        range: +range.toFixed(1),
        block,
        critChance: Math.min(0.95, critChance),
        critMult,
        pen,
        aoeRadius: d.aoeRadius,
        multiTargets: d.multiTargets,
        maxEnergy,
        energyRate,
        skillPowerMult,
        suppEfficiency,
        startEnergy,
        dmgReduce: (d.mods.dmgReduce || 0) + (isGuardian && guardTier >= 1 ? 0.12 : 0),
        mods: d.mods,
        tags,
      };
    }

    deployUnit(uid, col, row) {
      const unitInst = this.squad.find((u) => u.uid === uid);
      if (!this.canDeployAt(unitInst, col, row)) return false;
      const def = RG.UNIT_MAP[unitInst.unitId];
      const st = this.computeAllyCombatStats(unitInst);
      this.dp -= def.cost;

      const ally = {
        uid: unitInst.uid,
        unitId: unitInst.unitId,
        star: unitInst.star,
        route: unitInst.route,
        def,
        col,
        row,
        x: col + 0.5,
        y: row + 0.5,
        hp: st.maxHp,
        maxHp: st.maxHp,
        shield: 0,
        atk: st.atk,
        baseInterval: st.baseInterval,
        spdMult: st.spdMult,
        range: st.range,
        maxBlock: st.block,
        blockedIds: [],
        critChance: st.critChance,
        critMult: st.critMult,
        pen: st.pen,
        aoeRadius: st.aoeRadius,
        multiTargets: st.multiTargets,
        energy: st.startEnergy,
        maxEnergy: st.maxEnergy,
        energyRate: st.energyRate,
        skillPowerMult: st.skillPowerMult,
        suppEfficiency: st.suppEfficiency,
        dmgReduce: st.dmgReduce,
        mods: st.mods,
        tags: st.tags,
        title: st.title,
        atkTimer: 0.15,
        attackAnim: 0,
        skillAnim: 0,
        autoSkill: this.autoSkillGlobal,
        buffAtk: 0,
        buffSpd: 0,
        buffTimer: 0,
        frenzyTimer: 0,
        killStacks: 0,
        totalDmg: 0,
        kills: 0,
        facing: -1,
      };

      this.deployed.push(ally);
      this.selectedBenchUid = null;
      this.selectedFieldUid = ally.uid;
      this.effects.push({ type: 'ring', x: ally.x, y: ally.y, r: 0.9, color: def.color, age: 0, life: 0.45 });
      if (RG.Audio) RG.Audio.deploy();
      return true;
    }

    retreatUnit(uid) {
      const idx = this.deployed.findIndex((u) => u.uid === uid);
      if (idx === -1) return false;
      const ally = this.deployed[idx];
      this.enemies.forEach((e) => {
        if (e.blockedBy === ally.uid) e.blockedBy = null;
      });
      this.deployed.splice(idx, 1);
      this.dp = Math.min(RG.RUN_DEFAULTS.MAX_DP, this.dp + Math.floor(ally.def.cost * 0.5));
      this.cooldowns[ally.uid] = RG.RUN_DEFAULTS.REDEPLOY_COOLDOWN;
      if (this.selectedFieldUid === uid) this.selectedFieldUid = null;
      if (RG.Audio) RG.Audio.retreat();
      return true;
    }

    spawnEnemy(typeId, laneIdx) {
      const ed = ENEMY_DEFS[typeId] || ENEMY_DEFS.grunt;
      const path = this.mapDef.paths[laneIdx % this.mapDef.paths.length];
      const floorMult = this.floor === 1 ? 1.0 : this.floor === 2 ? 1.85 : 3.05;
      const waveMult = 1 + (this.wave - 1) * 0.14;
      const eliteMult = this.nodeType === 'elite' ? 1.25 : 1.0;

      const hp = Math.round(ed.hp * floorMult * waveMult * eliteMult);
      const atk = Math.round(ed.atk * (1 + (this.floor - 1) * 0.55) * (1 + (this.wave - 1) * 0.08));

      const enemy = {
        eid: `e_${Math.random().toString(36).slice(2, 9)}`,
        typeId: ed.id,
        name: ed.name,
        hp,
        maxHp: hp,
        atk,
        def: Math.round(ed.def * (1 + (this.floor - 1) * 0.35)),
        speed: ed.speed,
        atkInt: ed.atkInt,
        ranged: ed.ranged || 0,
        radius: ed.radius,
        color: ed.color,
        shape: ed.shape,
        isElite: !!ed.isElite,
        isBoss: !!ed.isBoss,
        bossSkill: ed.bossSkill || null,
        bossTimer: 6.5,
        dpKill: ed.dpKill || 1,
        path,
        wpIndex: 1,
        x: path[0][0] + 0.5,
        y: path[0][1] + 0.5,
        blockedBy: null,
        atkTimer: 0.5,
        hitFlash: 0,
        burnTimer: 0,
        burnDps: 0,
        burnSource: null,
        chillStacks: 0,
        chillTimer: 0,
        frozenTimer: 0,
        stunTimer: 0,
        vulnAmt: 0,
        vulnTimer: 0,
        dead: false,
      };
      this.enemies.push(enemy);
      if (enemy.isBoss) {
        this.bossEntity = enemy;
        this.activeBossWarning = 2.6;
        if (RG.Audio) RG.Audio.bossWarn();
      }
      return enemy;
    }

    triggerSkill(ally) {
      if (!ally || ally.energy < ally.maxEnergy) return false;
      ally.energy = 0;
      ally.skillAnim = 0.5;
      if (this.relicAgg.skillFrenzySpd > 0) {
        ally.frenzyTimer = 5.0;
      }
      if (RG.Audio) RG.Audio.skill();

      const sk = ally.def.baseSkill;
      const mods = ally.mods || {};
      const power = (mods.skillPower || sk.power || 2.2) * ally.skillPowerMult;
      const baseDmg = this.getAllyEffectiveAtk(ally) * power;
      const suppScale = ally.suppEfficiency || 1;

      this.floatTexts.push({ x: ally.x, y: ally.y - 0.5, text: `${sk.name}!`, color: ally.def.color, age: 0, life: 0.95, scale: 1.15 });
      this.effects.push({ type: 'ring', x: ally.x, y: ally.y, r: Math.max(1.4, ally.range * 0.7), color: ally.def.color, age: 0, life: 0.55 });

      // Resource / Base / Ally Support effects
      const dpGain = mods.dpGain || sk.dpGain || 0;
      if (dpGain > 0) {
        this.dp = Math.min(RG.RUN_DEFAULTS.MAX_DP, this.dp + dpGain);
        this.floatTexts.push({ x: ally.x, y: ally.y - 0.8, text: `+${dpGain} DP`, color: '#38bdf8', age: 0, life: 1.0 });
      }
      if (mods.baseShieldOnSkill) {
        this.baseShield += mods.baseShieldOnSkill;
        this.floatTexts.push({ x: RG.GRID.COLS - 0.8, y: RG.GRID.ROWS * 0.5 - 0.5, text: `기지 보호막 +${mods.baseShieldOnSkill}`, color: '#fde047', age: 0, life: 1.2 });
      }
      if (mods.baseHealOnSkill) {
        if (this.baseHp < this.maxBaseHp) {
          this.baseHp = Math.min(this.maxBaseHp, this.baseHp + mods.baseHealOnSkill);
        } else {
          this.baseShield += mods.baseHealOnSkill;
        }
      }

      const healRatio = mods.healOnSkill || sk.healRatio || 0;
      const shieldRatio = mods.skillShield || sk.shieldRatio || 0;
      if (shieldRatio > 0) {
        ally.shield += Math.round(ally.maxHp * shieldRatio);
      }

      const atkBuff = (mods.atkBuff || sk.atkBuff || 0) * suppScale;
      const spdBuff = (mods.spdBuff || 0) * suppScale;
      const energyBoost = mods.energyBoostOnSkill || sk.energyBoost || 0;

      if (healRatio > 0 || atkBuff > 0 || spdBuff > 0 || energyBoost > 0) {
        const buffRange = Math.max(ally.range + 0.6, mods.auraRadius || 2.8);
        this.deployed.forEach((other) => {
          if (dist(ally.x, ally.y, other.x, other.y) <= buffRange || ally.star >= 3) {
            if (healRatio > 0) {
              const healAmt = Math.round(other.maxHp * healRatio * suppScale);
              other.hp = Math.min(other.maxHp, other.hp + healAmt);
            }
            if (atkBuff > 0 || spdBuff > 0) {
              other.buffAtk = Math.max(other.buffAtk, atkBuff);
              other.buffSpd = Math.max(other.buffSpd, spdBuff);
              other.buffTimer = 6.0;
            }
            if (energyBoost > 0 && other.uid !== ally.uid) {
              other.energy = Math.min(other.maxEnergy, other.energy + energyBoost);
            }
          }
        });
      }

      // Offensive skill delivery
      const targets = this.findTargetsInRange(ally, Math.max(ally.range + 0.8, 2.8), 10);
      if (!targets.length) return true;
      const main = targets[0];

      if (sk.type === 'chain_burst') {
        const count = Math.max(sk.chains || 5, mods.chainCount || 5) + this.relicAgg.extraChain;
        this.performChain(ally, main, baseDmg, count, 0.85);
      } else if (sk.type === 'rail_pierce' || sk.type === 'phoenix_beam') {
        const dx = main.x - ally.x;
        const dy = main.y - ally.y;
        const len = Math.max(0.01, Math.hypot(dx, dy));
        const ux = dx / len;
        const uy = dy / len;
        this.effects.push({ type: 'beam', x1: ally.x, y1: ally.y, x2: ally.x + ux * 13.0, y2: ally.y + uy * 13.0, color: ally.def.color, age: 0, life: 0.42, width: 10 });
        this.enemies.forEach((e) => {
          if (e.dead) return;
          const vx = e.x - ally.x;
          const vy = e.y - ally.y;
          const proj = vx * ux + vy * uy;
          const perp = Math.abs(vx * uy - vy * ux);
          if (proj > -0.3 && perp <= 0.95) {
            this.dealDamage(ally, e, baseDmg, { isSkill: true, applyElement: true });
          }
        });
      } else if (sk.type === 'blackhole') {
        const cx = main.x;
        const cy = main.y;
        const rad = Math.max(2.3, sk.radius || 2.3);
        this.effects.push({ type: 'vortex', x: cx, y: cy, r: rad, color: '#a855f7', age: 0, life: 0.85 });
        this.enemies.forEach((e) => {
          if (e.dead) return;
          const d = dist(e.x, e.y, cx, cy);
          if (d <= rad) {
            if (!e.isBoss) {
              e.x += (cx - e.x) * 0.55;
              e.y += (cy - e.y) * 0.55;
            }
            if (mods.stunSec) e.stunTimer = Math.max(e.stunTimer, mods.stunSec);
            this.dealDamage(ally, e, baseDmg, { isSkill: true, applyElement: true });
          }
        });
      } else if (sk.type === 'ice_age' || sk.type === 'frost_fortress') {
        const cx = ally.def.placement === 'ground' ? ally.x : main.x;
        const cy = ally.def.placement === 'ground' ? ally.y : main.y;
        const rad = ally.star >= 3 && ally.def.id === 'absolute_zero' ? 5.5 : (sk.radius || 2.4);
        this.effects.push({ type: 'ring', x: cx, y: cy, r: rad, color: '#67e8f9', age: 0, life: 0.65 });
        this.enemies.forEach((e) => {
          if (!e.dead && dist(e.x, e.y, cx, cy) <= rad) {
            e.frozenTimer = Math.max(e.frozenTimer, (sk.freezeSec || 1.8) + this.relicAgg.freezeBonusSec);
            this.dealDamage(ally, e, baseDmg, { isSkill: true, applyElement: true });
          }
        });
      } else if (sk.type === 'curse_field') {
        const rad = ally.range + 0.6;
        this.effects.push({ type: 'ring', x: ally.x, y: ally.y, r: rad, color: '#c084fc', age: 0, life: 0.6 });
        this.enemies.forEach((e) => {
          if (!e.dead && dist(e.x, e.y, ally.x, ally.y) <= rad) {
            e.vulnAmt = Math.max(e.vulnAmt, (mods.vulnMark || sk.vuln || 0.3) * suppScale);
            e.vulnTimer = 6.0;
            e.chillStacks = Math.max(e.chillStacks, 2);
            e.chillTimer = 4.0;
            this.dealDamage(ally, e, baseDmg, { isSkill: true, applyElement: true });
          }
        });
      } else {
        const cx = ally.def.placement === 'ground' ? ally.x : main.x;
        const cy = ally.def.placement === 'ground' ? ally.y : main.y;
        const rad = Math.max(1.8, mods.skillRadius || sk.radius || ally.aoeRadius || 2.0);
        this.effects.push({ type: 'blast', x: cx, y: cy, r: rad, color: ally.def.color, age: 0, life: 0.5 });
        this.enemies.forEach((e) => {
          if (!e.dead && dist(e.x, e.y, cx, cy) <= rad) {
            if (mods.stunSec) e.stunTimer = Math.max(e.stunTimer, mods.stunSec);
            if (sk.type === 'abyss_roar') e.stunTimer = Math.max(e.stunTimer, 1.6);
            this.dealDamage(ally, e, baseDmg, { isSkill: true, applyElement: true });
          }
        });
      }

      return true;
    }

    triggerAllReadySkills() {
      let count = 0;
      this.deployed.forEach((ally) => {
        if (ally.energy >= ally.maxEnergy && this.triggerSkill(ally)) count += 1;
      });
      return count;
    }

    getAllyEffectiveAtk(ally) {
      let mult = 1 + (ally.buffAtk || 0);
      if (ally.mods && ally.mods.berserkScale) {
        const missing = 1 - ally.hp / Math.max(1, ally.maxHp);
        mult += missing * ally.mods.berserkScale;
      }
      if (ally.mods && ally.mods.stackAtkOnKill) {
        mult += Math.min(1.5, ally.killStacks * ally.mods.stackAtkOnKill);
      }
      // Check nearby ally aura buffs
      this.deployed.forEach((other) => {
        if (other.uid !== ally.uid && other.mods && other.mods.auraAtkBuff) {
          const r = other.mods.auraRadius || 2.4;
          if (dist(other.x, other.y, ally.x, ally.y) <= r) {
            mult += other.mods.auraAtkBuff * (other.suppEfficiency || 1);
          }
        }
      });
      return ally.atk * mult;
    }

    getAllyEffectiveSpd(ally) {
      let spd = ally.spdMult + (ally.buffSpd || 0);
      if (ally.frenzyTimer > 0) spd += this.relicAgg.skillFrenzySpd;
      if (this.elapsed < this.relicAgg.openerFrenzySec) spd += this.relicAgg.openerSpd;
      this.deployed.forEach((other) => {
        if (other.uid !== ally.uid && other.mods && other.mods.auraSpdBuff) {
          const r = other.mods.auraRadius || 2.8;
          if (dist(other.x, other.y, ally.x, ally.y) <= r) {
            spd += other.mods.auraSpdBuff * (other.suppEfficiency || 1);
          }
        }
      });
      return Math.max(0.4, spd);
    }

    findTargetsInRange(ally, customRange, maxCount) {
      const r = customRange || ally.range;
      const inRange = [];
      for (let i = 0; i < this.enemies.length; i += 1) {
        const e = this.enemies[i];
        if (e.dead) continue;
        if (dist(ally.x, ally.y, e.x, e.y) <= r + e.radius * 0.4) {
          inRange.push(e);
        }
      }
      inRange.sort((a, b) => {
        // Blocked by this ally first, then closest to goal (highest wpIndex)
        const aBlk = a.blockedBy === ally.uid ? 1 : 0;
        const bBlk = b.blockedBy === ally.uid ? 1 : 0;
        if (bBlk !== aBlk) return bBlk - aBlk;
        if (b.wpIndex !== a.wpIndex) return b.wpIndex - a.wpIndex;
        return b.x - a.x;
      });
      return inRange.slice(0, maxCount || ally.multiTargets || 1);
    }

    performChain(ally, startTarget, dmg, maxChains, ratioPerBounce) {
      const visited = new Set();
      let curr = startTarget;
      let currDmg = dmg;
      for (let i = 0; i < maxChains && curr; i += 1) {
        visited.add(curr.eid);
        this.dealDamage(ally, curr, currDmg, { applyElement: i === 0, skipChain: true });
        let next = null;
        let bestD = 2.6;
        for (let j = 0; j < this.enemies.length; j += 1) {
          const cand = this.enemies[j];
          if (cand.dead || visited.has(cand.eid)) continue;
          const d = dist(curr.x, curr.y, cand.x, cand.y);
          if (d < bestD) {
            bestD = d;
            next = cand;
          }
        }
        if (next) {
          this.effects.push({ type: 'beam', x1: curr.x, y1: curr.y, x2: next.x, y2: next.y, color: '#facc15', age: 0, life: 0.2, width: 3 });
        }
        curr = next;
        currDmg *= ratioPerBounce || 0.75;
      }
    }

    dealDamage(ally, enemy, rawDmg, opts) {
      if (!enemy || enemy.dead) return;
      const options = opts || {};
      const synMap = this.synergies.map;
      const fireTier = synMap.fire ? synMap.fire.activeTier : 0;
      const iceTier = synMap.ice ? synMap.ice.activeTier : 0;
      const lightnTier = synMap.lightning ? synMap.lightning.activeTier : 0;
      const voidTier = synMap.void ? synMap.void.activeTier : 0;
      const suppTier = synMap.supporter ? synMap.supporter.activeTier : 0;

      const mods = (ally && ally.mods) || {};
      let dmg = rawDmg;
      let isCrit = false;

      if (ally && Math.random() < ally.critChance) {
        isCrit = true;
        dmg *= ally.critMult;
      }

      if ((enemy.isBoss || enemy.isElite) && mods.bossBonus) {
        dmg *= 1 + mods.bossBonus;
      }

      if (enemy.frozenTimer > 0) {
        if (mods.frozenBonusMult) dmg *= mods.frozenBonusMult;
        if (iceTier >= 2) dmg *= 1.25;
        dmg *= 1 + this.relicAgg.frozenDmgTaken;
      }

      let vuln = enemy.vulnAmt || 0;
      if (suppTier === 1) vuln += 0.1;
      else if (suppTier === 2) vuln += 0.2;
      else if (suppTier >= 3) vuln += 0.34;
      dmg *= 1 + vuln;

      // Armor calculation
      const sniperTier = synMap.sniper ? synMap.sniper.activeTier : 0;
      const sniperBypass = isCrit && ally && ally.tags.includes('sniper') && sniperTier >= 3;
      const pen = sniperBypass ? 1 : (ally ? ally.pen : 0);
      const effDef = enemy.def * (1 - pen);
      dmg = Math.max(dmg * 0.18, dmg - effDef);

      if (this.relicAgg.maxHpDmg > 0) {
        const pct = enemy.isBoss ? this.relicAgg.bossMaxHpDmg : this.relicAgg.maxHpDmg;
        dmg += enemy.maxHp * pct;
      }

      const finalDmg = Math.max(1, Math.round(dmg));
      enemy.hp -= finalDmg;
      enemy.hitFlash = 0.14;
      if (ally) ally.totalDmg += finalDmg;

      if (ally && mods.lifesteal) {
        ally.hp = Math.min(ally.maxHp, ally.hp + Math.round(finalDmg * mods.lifesteal));
      }
      if (ally && mods.vulnMark && enemy.vulnAmt < mods.vulnMark) {
        enemy.vulnAmt = mods.vulnMark;
        enemy.vulnTimer = 3.5;
      }

      // Apply elemental effects
      if (ally && options.applyElement) {
        const tags = ally.tags || [ally.def.element];
        if (tags.includes('fire') || mods.applyBurn) {
          const baseBurn = fireTier >= 2 ? 44 : fireTier >= 1 ? 18 : 9;
          const mult = (1 + this.relicAgg.burnDmgMult) * (mods.burnPower || 1);
          enemy.burnDps = Math.max(enemy.burnDps, baseBurn * mult);
          enemy.burnTimer = 3.2;
          enemy.burnSource = ally;
        }
        if (tags.includes('ice') || mods.applyChill) {
          const stacks = 1 + (mods.chillBonus || 0) + (mods.applyChill ? 1 : 0);
          enemy.chillStacks += stacks;
          enemy.chillTimer = 2.8;
          const req = iceTier >= 2 ? 3 : 4;
          if (enemy.chillStacks >= req) {
            enemy.chillStacks = 0;
            const sec = (iceTier >= 2 ? 2.0 : 1.4) + this.relicAgg.freezeBonusSec;
            enemy.frozenTimer = Math.max(enemy.frozenTimer, sec);
          }
        }
        if (!options.skipChain && (tags.includes('lightning') || mods.chainCount)) {
          const chance = lightnTier >= 2 || mods.chainCount ? 1.0 : lightnTier >= 1 ? 0.38 : 0.2;
          if (Math.random() < chance) {
            const cCount = (mods.chainCount || (lightnTier >= 2 ? 3 : 2)) + this.relicAgg.extraChain;
            const cRatio = mods.chainRatio || (lightnTier >= 2 ? 0.65 : 0.45);
            this.performChain(ally, enemy, rawDmg * cRatio, cCount, 0.78);
          }
        }
      }

      // Void execute check
      const execThreshold =
        (mods.executePct || (voidTier >= 2 ? (enemy.isBoss ? 0.08 : 0.18) : voidTier >= 1 ? (enemy.isBoss ? 0.04 : 0.1) : 0)) +
        (this.relicAgg.executeBonus || 0);
      if (execThreshold > 0 && enemy.hp > 0 && enemy.hp / enemy.maxHp <= (enemy.isBoss ? execThreshold * 0.45 : execThreshold)) {
        enemy.hp = 0;
        this.floatTexts.push({ x: enemy.x, y: enemy.y - 0.5, text: '처형!', color: '#e879f9', age: 0, life: 0.75 });
      }

      if (isCrit || options.isSkill || Math.random() < 0.45) {
        this.floatTexts.push({
          x: enemy.x + (Math.random() - 0.5) * 0.25,
          y: enemy.y - 0.35,
          text: isCrit ? `${finalDmg}!` : `${finalDmg}`,
          color: isCrit ? '#fbbf24' : '#f1f5f9',
          age: 0,
          life: 0.55,
          scale: isCrit ? 1.15 : 0.9,
        });
      }

      if (enemy.hp <= 0 && !enemy.dead) {
        this.onEnemyDeath(enemy, ally);
      }
    }

    onEnemyDeath(enemy, killer) {
      enemy.dead = true;
      this.kills += 1;
      if (killer) {
        killer.kills += 1;
        killer.killStacks += 1;
        if (this.relicAgg.healOnKillPct > 0) {
          killer.hp = Math.min(killer.maxHp, killer.hp + Math.round(killer.maxHp * this.relicAgg.healOnKillPct));
        }
      }

      if (enemy.dpKill > 0) {
        this.dp = Math.min(RG.RUN_DEFAULTS.MAX_DP, this.dp + enemy.dpKill);
      } else if (this.relicAgg.killDpChance > 0 && Math.random() < this.relicAgg.killDpChance) {
        this.dp = Math.min(RG.RUN_DEFAULTS.MAX_DP, this.dp + 1);
      }

      // Fire synergy / burn death explosion
      const fireTier = this.synergies.map.fire ? this.synergies.map.fire.activeTier : 0;
      const killerMods = (killer && killer.mods) || {};
      if (enemy.burnTimer > 0 && (fireTier >= 1 || killerMods.killExplosion)) {
        const basePop = fireTier >= 2 ? 95 : 40;
        const popDmg = Math.round(basePop * (1 + this.relicAgg.burnPopMult) * (killerMods.killExplosion || 1) * (1 + (this.floor - 1) * 0.45));
        const rad = (fireTier >= 2 ? 1.75 : 1.3) * (1 + this.relicAgg.burnPopMult * 0.4);
        this.effects.push({ type: 'blast', x: enemy.x, y: enemy.y, r: rad, color: '#f97316', age: 0, life: 0.35 });
        this.enemies.forEach((other) => {
          if (!other.dead && other.eid !== enemy.eid && dist(other.x, other.y, enemy.x, enemy.y) <= rad) {
            other.hp -= popDmg;
            if (other.hp <= 0 && !other.dead) this.onEnemyDeath(other, killer);
          }
        });
      }

      this.effects.push({ type: 'ring', x: enemy.x, y: enemy.y, r: 0.65, color: enemy.color, age: 0, life: 0.3 });
    }

    update(rawDt) {
      if (this.paused || this.finished) return;
      const totalDt = Math.min(0.05, rawDt) * this.speed;
      const subSteps = Math.max(1, Math.ceil(this.speed));
      const dt = totalDt / subSteps;
      for (let s = 0; s < subSteps && !this.finished && !this.paused; s += 1) {
        this.step(dt);
      }
    }

    step(dt) {
      this.elapsed += dt;
      if (this.activeBossWarning > 0) this.activeBossWarning = Math.max(0, this.activeBossWarning - dt);

      // Cooldowns
      Object.keys(this.cooldowns).forEach((uid) => {
        if (this.cooldowns[uid] > 0) {
          this.cooldowns[uid] = Math.max(0, this.cooldowns[uid] - dt);
        }
      });

      // DP generation
      const guardTier = this.synergies.map.guardian ? this.synergies.map.guardian.activeTier : 0;
      let dpRate = RG.RUN_DEFAULTS.DP_PER_SEC * (1 + this.relicAgg.dpRegenMult);
      if (this.elapsed < this.relicAgg.openerFrenzySec) dpRate *= 1.3;
      if (guardTier >= 2) {
        const blockingGuardians = this.deployed.filter((a) => a.tags.includes('guardian') && a.blockedIds.length > 0).length;
        dpRate += blockingGuardians * 0.35;
      }
      this.dp = Math.min(RG.RUN_DEFAULTS.MAX_DP, this.dp + dpRate * dt);

      // Spawn waves
      while (this.spawnedCount < this.spawnQueue.length && this.elapsed >= this.spawnQueue[this.spawnedCount].time) {
        const item = this.spawnQueue[this.spawnedCount];
        if (item.wave > this.wave) {
          this.wave = item.wave;
          const lightTier = this.synergies.map.light ? this.synergies.map.light.activeTier : 0;
          if (lightTier >= 2) {
            this.baseHp = Math.min(this.maxBaseHp, this.baseHp + 1);
          }
        }
        this.spawnEnemy(item.typeId, item.lane);
        this.spawnedCount += 1;
      }

      // Update deployed allies
      const globalSlow = this.deployed.reduce((acc, a) => Math.max(acc, (a.mods && a.mods.globalSlow) || 0), 0);
      for (let i = this.deployed.length - 1; i >= 0; i -= 1) {
        const ally = this.deployed[i];
        if (ally.attackAnim > 0) ally.attackAnim = Math.max(0, ally.attackAnim - dt * 4);
        if (ally.skillAnim > 0) ally.skillAnim = Math.max(0, ally.skillAnim - dt * 2);
        if (ally.buffTimer > 0) {
          ally.buffTimer -= dt;
          if (ally.buffTimer <= 0) { ally.buffAtk = 0; ally.buffSpd = 0; }
        }
        if (ally.frenzyTimer > 0) ally.frenzyTimer -= dt;

        // Guardian 3 passive HP regen
        if (guardTier >= 2 && ally.tags.includes('guardian')) {
          ally.hp = Math.min(ally.maxHp, ally.hp + ally.maxHp * 0.02 * dt);
        }

        // Clean blockedIds
        ally.blockedIds = ally.blockedIds.filter((eid) => {
          const e = this.enemies.find((en) => en.eid === eid);
          return e && !e.dead && e.blockedBy === ally.uid;
        });

        // Energy recharge
        ally.energy = Math.min(ally.maxEnergy, ally.energy + ally.def.energyPerSec * ally.energyRate * dt);
        if (ally.autoSkill && ally.energy >= ally.maxEnergy) {
          this.triggerSkill(ally);
        }

        // Attack loop
        ally.atkTimer -= dt;
        if (ally.atkTimer <= 0) {
          const targets = this.findTargetsInRange(ally);
          if (targets.length > 0) {
            ally.facing = targets[0].x >= ally.x ? 1 : -1;
            ally.attackAnim = 1;
            const effInterval = ally.baseInterval / this.getAllyEffectiveSpd(ally);
            ally.atkTimer = effInterval;
            ally.energy = Math.min(ally.maxEnergy, ally.energy + ally.def.energyPerAttack * ally.energyRate);
            if (RG.Audio) RG.Audio.hit(ally.def.element);

            // Healer / Support hit healing
            if (ally.mods && ally.mods.healPerHit) {
              let injured = null;
              let minRatio = 1;
              this.deployed.forEach((o) => {
                if (dist(ally.x, ally.y, o.x, o.y) <= ally.range + 0.5 && o.hp / o.maxHp < minRatio) {
                  minRatio = o.hp / o.maxHp;
                  injured = o;
                }
              });
              if (injured) {
                injured.hp = Math.min(injured.maxHp, injured.hp + Math.round(ally.atk * ally.mods.healPerHit * ally.suppEfficiency));
              }
            }

            targets.forEach((tgt) => {
              const effAtk = this.getAllyEffectiveAtk(ally);
              if (ally.def.attackType === 'melee') {
                if (ally.aoeRadius > 0) {
                  this.effects.push({ type: 'blast', x: tgt.x, y: tgt.y, r: ally.aoeRadius * 0.75, color: ally.def.color, age: 0, life: 0.22 });
                  this.enemies.forEach((e) => {
                    if (!e.dead && dist(e.x, e.y, tgt.x, tgt.y) <= ally.aoeRadius) {
                      this.dealDamage(ally, e, effAtk, { applyElement: e.eid === tgt.eid });
                    }
                  });
                } else {
                  this.dealDamage(ally, tgt, effAtk, { applyElement: true });
                }
              } else {
                this.projectiles.push({
                  x: ally.x,
                  y: ally.y,
                  tx: tgt.x,
                  ty: tgt.y,
                  targetId: tgt.eid,
                  speed: ally.def.attackType === 'beam' ? 18 : 11.5,
                  dmg: effAtk,
                  aoe: ally.aoeRadius,
                  color: ally.def.color,
                  source: ally,
                  type: ally.def.attackType,
                });
              }
            });
          } else {
            ally.atkTimer = 0.08;
          }
        }
      }

      // Update projectiles
      for (let i = this.projectiles.length - 1; i >= 0; i -= 1) {
        const p = this.projectiles[i];
        const tgt = this.enemies.find((e) => e.eid === p.targetId && !e.dead);
        if (tgt) {
          p.tx = tgt.x;
          p.ty = tgt.y;
        }
        const d = dist(p.x, p.y, p.tx, p.ty);
        const step = p.speed * dt;
        if (d <= step + 0.12) {
          if (p.aoe > 0) {
            this.effects.push({ type: 'blast', x: p.tx, y: p.ty, r: p.aoe * 0.85, color: p.color, age: 0, life: 0.25 });
            this.enemies.forEach((e) => {
              if (!e.dead && dist(e.x, e.y, p.tx, p.ty) <= p.aoe) {
                this.dealDamage(p.source, e, p.dmg, { applyElement: !tgt || e.eid === tgt.eid });
              }
            });
          } else if (tgt) {
            this.dealDamage(p.source, tgt, p.dmg, { applyElement: true });
          }
          this.projectiles.splice(i, 1);
        } else {
          p.x += ((p.tx - p.x) / d) * step;
          p.y += ((p.ty - p.y) / d) * step;
        }
      }

      // Update enemies
      const iceTier = this.synergies.map.ice ? this.synergies.map.ice.activeTier : 0;
      for (let i = this.enemies.length - 1; i >= 0; i -= 1) {
        const e = this.enemies[i];
        if (e.dead) {
          this.enemies.splice(i, 1);
          continue;
        }
        if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
        if (e.burnTimer > 0) {
          e.burnTimer -= dt;
          e.hp -= e.burnDps * dt;
          if (e.hp <= 0) {
            this.onEnemyDeath(e, e.burnSource);
            this.enemies.splice(i, 1);
            continue;
          }
        }
        if (e.chillTimer > 0) {
          e.chillTimer -= dt;
          if (e.chillTimer <= 0) e.chillStacks = 0;
        }
        if (e.vulnTimer > 0) {
          e.vulnTimer -= dt;
          if (e.vulnTimer <= 0) e.vulnAmt = 0;
        }
        if (e.frozenTimer > 0) e.frozenTimer = Math.max(0, e.frozenTimer - dt);
        if (e.stunTimer > 0) e.stunTimer = Math.max(0, e.stunTimer - dt);

        // Boss periodic skills
        if (e.isBoss && e.frozenTimer <= 0 && e.stunTimer <= 0) {
          e.bossTimer -= dt;
          if (e.bossTimer <= 0) {
            e.bossTimer = e.bossSkill === 'apocalypse_breath' ? 6.5 : 7.8;
            this.runBossSkill(e);
          }
        }

        if (e.frozenTimer > 0 || e.stunTimer > 0) continue;

        // Check block engagement
        let blocker = e.blockedBy ? this.deployed.find((a) => a.uid === e.blockedBy) : null;
        if (!blocker) {
          e.blockedBy = null;
          for (let j = 0; j < this.deployed.length; j += 1) {
            const ally = this.deployed[j];
            if (ally.def.placement === 'ground' && ally.blockedIds.length < ally.maxBlock && dist(e.x, e.y, ally.x, ally.y) <= 0.5) {
              blocker = ally;
              e.blockedBy = ally.uid;
              ally.blockedIds.push(e.eid);
              break;
            }
          }
        }

        if (blocker) {
          e.atkTimer -= dt;
          if (e.atkTimer <= 0) {
            e.atkTimer = e.atkInt;
            this.damageAlly(blocker, e.atk);
          }
        } else {
          // Ranged enemies stop briefly if in range of any ally? Keep moving while firing bolts for clean flow!
          if (e.ranged > 0) {
            e.atkTimer -= dt;
            if (e.atkTimer <= 0) {
              const targetAlly = this.deployed.find((a) => dist(a.x, a.y, e.x, e.y) <= e.ranged);
              if (targetAlly) {
                e.atkTimer = e.atkInt;
                this.effects.push({ type: 'beam', x1: e.x, y1: e.y, x2: targetAlly.x, y2: targetAlly.y, color: '#e879f9', age: 0, life: 0.18, width: 2 });
                this.damageAlly(targetAlly, Math.round(e.atk * 0.72));
              }
            }
          }

          // Move along waypoints
          const wp = e.path[e.wpIndex];
          if (!wp) {
            this.enemies.splice(i, 1);
            continue;
          }
          const tx = wp[0] + 0.5;
          const ty = wp[1] + 0.5;
          const d = dist(e.x, e.y, tx, ty);
          let slow = globalSlow;
          if (e.chillTimer > 0) slow = Math.max(slow, iceTier >= 2 ? 0.45 : 0.28);
          const step = e.speed * (1 - Math.min(0.75, slow)) * dt;

          if (d <= step) {
            e.x = tx;
            e.y = ty;
            e.wpIndex += 1;
            if (e.wpIndex >= e.path.length) {
              this.enemies.splice(i, 1);
              this.onEnemyLeak(e);
              continue;
            }
          } else {
            e.x += ((tx - e.x) / d) * step;
            e.y += ((ty - e.y) / d) * step;
          }
        }
      }

      // Effects & float texts
      for (let i = this.effects.length - 1; i >= 0; i -= 1) {
        this.effects[i].age += dt;
        if (this.effects[i].age >= this.effects[i].life) this.effects.splice(i, 1);
      }
      for (let i = this.floatTexts.length - 1; i >= 0; i -= 1) {
        this.floatTexts[i].age += dt;
        this.floatTexts[i].y -= dt * 0.45;
        if (this.floatTexts[i].age >= this.floatTexts[i].life) this.floatTexts.splice(i, 1);
      }

      // Check defeat or victory
      if (this.baseHp <= 0 && !this.finished) {
        this.baseHp = 0;
        this.finished = true;
        if (RG.Audio) RG.Audio.lose();
        if (this.callbacks.onDefeat) this.callbacks.onDefeat(this.getResultStats());
      } else if (this.spawnedCount >= this.totalToSpawn && this.enemies.length === 0 && !this.finished) {
        this.finished = true;
        if (RG.Audio) RG.Audio.win();
        if (this.callbacks.onVictory) this.callbacks.onVictory(this.getResultStats());
      }
    }

    runBossSkill(boss) {
      this.effects.push({ type: 'blast', x: boss.x, y: boss.y, r: 2.5, color: boss.color, age: 0, life: 0.65 });
      if (boss.bossSkill === 'lava_eruption') {
        this.floatTexts.push({ x: boss.x, y: boss.y - 0.6, text: '용암 분출!', color: '#f97316', age: 0, life: 1.1 });
        this.deployed.forEach((a) => {
          if (dist(a.x, a.y, boss.x, boss.y) <= 2.4) this.damageAlly(a, Math.round(boss.atk * 0.95));
        });
      } else if (boss.bossSkill === 'frost_summon') {
        this.floatTexts.push({ x: boss.x, y: boss.y - 0.6, text: '공허 소환!', color: '#38bdf8', age: 0, life: 1.1 });
        const laneCount = this.mapDef.paths.length;
        for (let l = 0; l < laneCount; l += 1) {
          this.spawnEnemy('runner', l);
        }
        this.deployed.forEach((a) => {
          if (dist(a.x, a.y, boss.x, boss.y) <= 2.5) this.damageAlly(a, Math.round(boss.atk * 0.75));
        });
      } else {
        this.floatTexts.push({ x: boss.x, y: boss.y - 0.6, text: '종말의 브레스!', color: '#e879f9', age: 0, life: 1.2 });
        this.deployed.forEach((a) => {
          if (dist(a.x, a.y, boss.x, boss.y) <= 3.0) this.damageAlly(a, Math.round(boss.atk * 1.1));
        });
        if (boss.hp < boss.maxHp * 0.5) {
          this.spawnEnemy('swarm', 0);
          this.spawnEnemy('swarm', 1 % this.mapDef.paths.length);
        }
      }
    }

    damageAlly(ally, rawDmg) {
      if (ally.mods && ally.mods.dodge && Math.random() < ally.mods.dodge) {
        this.floatTexts.push({ x: ally.x, y: ally.y - 0.4, text: '회피!', color: '#22d3ee', age: 0, life: 0.6 });
        return;
      }
      let dmg = rawDmg * Math.max(0.3, 1 - (ally.dmgReduce || 0)) * (1 + this.relicAgg.allyDmgTaken);
      dmg = Math.max(4, Math.round(dmg));
      if (ally.shield > 0) {
        const absorb = Math.min(ally.shield, dmg);
        ally.shield -= absorb;
        dmg -= absorb;
      }
      ally.hp -= dmg;
      if (ally.hp <= 0) {
        this.enemies.forEach((e) => {
          if (e.blockedBy === ally.uid) e.blockedBy = null;
        });
        const idx = this.deployed.findIndex((a) => a.uid === ally.uid);
        if (idx !== -1) this.deployed.splice(idx, 1);
        this.cooldowns[ally.uid] = RG.RUN_DEFAULTS.REDEPLOY_COOLDOWN + 2;
        if (this.selectedFieldUid === ally.uid) this.selectedFieldUid = null;
        this.effects.push({ type: 'ring', x: ally.x, y: ally.y, r: 0.9, color: '#ef4444', age: 0, life: 0.4 });
      }
    }

    onEnemyLeak(enemy) {
      this.leaks += 1;
      const loss = enemy.isBoss ? 5 : enemy.isElite ? 2 : 1;
      if (RG.Audio) RG.Audio.leak();
      if (this.baseShield > 0) {
        const absorb = Math.min(this.baseShield, loss);
        this.baseShield -= absorb;
        const rem = loss - absorb;
        if (rem > 0) this.baseHp = Math.max(0, this.baseHp - rem);
        this.floatTexts.push({ x: RG.GRID.COLS - 0.8, y: RG.GRID.ROWS * 0.5 - 0.2, text: rem > 0 ? `방벽 소모 -${rem}HP` : '보호막 방어!', color: '#fde047', age: 0, life: 1.0 });
      } else {
        this.baseHp = Math.max(0, this.baseHp - loss);
        this.floatTexts.push({ x: RG.GRID.COLS - 0.8, y: RG.GRID.ROWS * 0.5 - 0.2, text: `-${loss} HP!`, color: '#ef4444', age: 0, life: 1.0 });
      }
    }

    getResultStats() {
      return {
        baseHp: this.baseHp,
        baseShield: this.baseShield,
        kills: this.kills,
        leaks: this.leaks,
        elapsed: this.elapsed,
        deployed: this.deployed.slice(),
      };
    }
  }

  RG.BattleEngine = BattleEngine;
})();
