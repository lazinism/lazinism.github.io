(() => {
  'use strict';

  const RG = (window.RG = window.RG || {});

  const $ = (id) => document.getElementById(id);

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function tagBadgeHtml(tagId) {
    const syn = RG.SYNERGIES[tagId];
    if (!syn) return '';
    return `<span class="mini-tag" data-syn-info="${tagId}" title="클릭하여 ${syn.name} 시너지 효과 보기" style="border:1px solid ${syn.color}55; color:${syn.color}">${syn.icon} ${syn.name}</span>`;
  }

  function placementLabel(def) {
    return def.placement === 'ground' ? '지상 저지' : '고지대 원거리';
  }

  let toastTimer = null;

  RG.UI = {
    $,
    showScreen(name) {
      ['lobby', 'gacha', 'training', 'codex', 'prep', 'run', 'result'].forEach((s) => {
        $(`screen-${s}`).classList.toggle('hidden', s !== name);
      });
    },
    showRunSubview(name) {
      ['map', 'battle', 'shop', 'event', 'rest'].forEach((s) => {
        $(`subview-${s}`).classList.toggle('hidden', s !== name);
      });
    },
    openModal(id) {
      if (id === 'modal-info' && !$('modal-backdrop').classList.contains('hidden')) {
        const active = document.querySelector('#modal-backdrop .modal-box:not(.hidden)');
        if (active && active.id !== 'modal-info') {
          this._prevModalId = active.id;
        }
      } else if (id !== 'modal-info') {
        this._prevModalId = null;
      }
      $('modal-backdrop').classList.remove('hidden');
      document.querySelectorAll('#modal-backdrop .modal-box').forEach((box) => {
        box.classList.toggle('hidden', box.id !== id);
      });
    },
    closeModal() {
      const infoOpen = !$('modal-info').classList.contains('hidden');
      if (infoOpen && this._prevModalId) {
        const restoreId = this._prevModalId;
        this._prevModalId = null;
        document.querySelectorAll('#modal-backdrop .modal-box').forEach((box) => {
          box.classList.toggle('hidden', box.id !== restoreId);
        });
        return;
      }
      this._prevModalId = null;
      $('modal-backdrop').classList.add('hidden');
      document.querySelectorAll('#modal-backdrop .modal-box').forEach((b) => b.classList.add('hidden'));
    },
    showToast(msg) {
      const el = $('toast');
      el.textContent = msg;
      el.classList.remove('hidden');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => el.classList.add('hidden'), 2400);
    },
    syncMuteButtons() {
      const muted = RG.isMuted();
      document.querySelectorAll('.btn-mute-sync').forEach((btn) => {
        btn.textContent = btn.classList.contains('icon-btn') ? (muted ? '🔇' : '🔊') : (muted ? '🔇 사운드: 꺼짐' : '🔊 사운드: 켜짐');
      });
    },
    renderLobby() {
      const save = RG.getSave();
      const prog = RG.getCodexProgress();
      $('lobby-stones').textContent = save.starStones.toLocaleString();
      $('lobby-medals').textContent = (save.medals || 0).toLocaleString();
      $('lobby-best-score').textContent = (save.stats.bestScore || 0).toLocaleString();
      $('lobby-unlocked-count').textContent = `${prog.unlockedCount} / ${prog.totalUnits}`;
      $('lobby-evo-count').textContent = `${prog.evoCount} / ${prog.totalEvos}`;
      $('lobby-relic-count').textContent = `${prog.relicCount} / ${prog.totalRelics}`;
      $('lobby-clear-count').textContent = `${save.stats.clears || 0} / ${save.stats.runs || 0}회`;
      this.syncMuteButtons();
    },

    renderTraining(onBuyUpgrade) {
      const save = RG.getSave();
      const sec = save.stats.totalPlaySeconds || 0;
      const mins = Math.floor(sec / 60);
      const remSec = sec % 60;
      $('training-medals').textContent = (save.medals || 0).toLocaleString();
      $('training-play-summary').textContent = `누적 출격 ${save.stats.runs || 0}회 · 누적 작전 시간 ${mins}분 ${remSec}초 (매 판 플레이 시간에 비례해 성석 & 전술 훈장 지급)`;

      const upGrid = $('training-upgrades-grid');
      upGrid.innerHTML = '';
      RG.PLAY_UPGRADES.forEach((upg) => {
        const lv = (save.playUpgrades && save.playUpgrades[upg.id]) || 0;
        const isMax = lv >= upg.maxLv;
        const cost = RG.getPlayUpgradeCost(upg, lv);
        const card = document.createElement('div');
        card.className = 'train-card';
        card.innerHTML = `
          <div class="train-head">
            <span>${upg.icon} ${esc(upg.name)}</span>
            <span class="train-lv">Lv.${lv}/${upg.maxLv} (${upg.formatVal(lv)})</span>
          </div>
          <p class="modal-sub">${esc(upg.desc)}</p>
        `;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'secondary-btn sm';
        btn.textContent = isMax ? '최고 레벨 달성' : `훈련 강화 (🎖️ ${cost} 훈장)`;
        btn.disabled = isMax || (save.medals || 0) < cost;
        btn.onclick = () => onBuyUpgrade(upg.id);
        card.appendChild(btn);
        upGrid.appendChild(card);
      });

      const msGrid = $('training-milestones-grid');
      msGrid.innerHTML = '';
      RG.PLAY_MILESTONES.forEach((m) => {
        const cur = m.type === 'runs' ? (save.stats.runs || 0) : sec;
        const done = !!(save.claimedPlayMilestones && save.claimedPlayMilestones[m.id]);
        const curTxt = m.type === 'runs' ? `${Math.min(cur, m.target)}/${m.target}회` : `${Math.floor(Math.min(cur, m.target) / 60)}/${Math.floor(m.target / 60)}분`;
        const card = document.createElement('div');
        card.className = `milestone-chip ${done ? 'done' : ''}`;
        card.innerHTML = `
          <div><strong>${done ? '✔ ' : ''}${esc(m.label)}</strong> (${curTxt})</div>
          <div class="modal-sub">보상: 💎 +${m.stones} 성석 · 🎖️ +${m.medals} 훈장</div>
        `;
        msGrid.appendChild(card);
      });
    },

    renderGachaHeader() {
      const save = RG.getSave();
      $('gacha-stones').textContent = save.starStones.toLocaleString();
      $('gacha-pity').textContent = String(Math.max(1, RG.GACHA.PITY_SSR - save.pityCounter));
    },

    renderGachaResults(results, revealed, onRevealOne) {
      const wrap = $('gacha-results-wrap');
      const grid = $('gacha-results');
      if (!results || !results.length) {
        wrap.classList.add('hidden');
        return;
      }
      wrap.classList.remove('hidden');
      grid.innerHTML = '';
      results.forEach((res, idx) => {
        const card = document.createElement('div');
        const rStyle = RG.RARITY[res.rarity];
        if (!revealed.has(idx)) {
          card.className = 'pull-card unrevealed';
          card.style.borderColor = rStyle.border;
          card.innerHTML = `<div class="pull-rarity" style="background:${rStyle.bg};color:${rStyle.color}">${res.rarity}</div><div style="font-size:26px">✨</div><small>터치해 소환</small>`;
          card.onclick = () => onRevealOne(idx);
        } else {
          card.className = 'pull-card';
          card.style.borderColor = rStyle.border;
          card.innerHTML = `
            <div class="pull-rarity" style="background:${rStyle.bg};color:${rStyle.color}">${res.rarity}</div>
            <div class="pull-icon">${res.unit.icon}</div>
            <div class="pull-name">${esc(res.unit.name)}</div>
            <div class="hero-sub">${esc(res.unit.title)}</div>
            <div class="hero-tags-row">${tagBadgeHtml(res.unit.element)}${tagBadgeHtml(res.unit.role)}</div>
            <div class="pull-tag ${res.isNew ? 'new' : 'dupe'}">${res.isNew ? 'NEW 해금!' : `돌파 Lv.${res.limitBreak}`}</div>
          `;
        }
        grid.appendChild(card);
      });
    },

    renderCodex(category, filter, onInspect) {
      const save = RG.getSave();
      const prog = RG.getCodexProgress();
      const doneCount = prog.milestones.filter((m) => m.done).length;
      $('codex-bonus-badge').textContent = `수집 각성 ${doneCount} / ${prog.milestones.length} · ★3 ${prog.awakenedCount}종`;

      const p = prog.perks;
      const perkParts = [];
      if (p.atkPct > 0) perkParts.push(`공 +${Math.round(p.atkPct * 100)}%`);
      if (p.hpPct > 0) perkParts.push(`체 +${Math.round(p.hpPct * 100)}%`);
      if (p.spdPct > 0) perkParts.push(`공속 +${Math.round(p.spdPct * 100)}%`);
      if (p.deployBonus > 0) perkParts.push(`배치상한 +${p.deployBonus}`);
      if (p.bonusStarterHero > 0) perkParts.push(`추가 스타팅 +${p.bonusStarterHero}`);
      if (p.autoPromoteStarter > 0) perkParts.push('첫 영웅 ★★ 출발');
      if (p.startRelicsCommon + p.startRelicsRare > 0) perkParts.push(`시작 유물 +${p.startRelicsCommon + p.startRelicsRare}`);
      if (p.startShield > 0) perkParts.push(`기지 보호막 +${p.startShield}`);
      $('codex-perk-summary').textContent = perkParts.length
        ? `현재 활성 수집 각성: ${perkParts.join(' · ')}`
        : '타워 · 진화 · 유물을 수집할수록 배치 상한 증가, 시작 유물 지급, 즉시 ★★ 출격 등 파격적 특전이 열립니다!';

      const catFilterKey = category === 'units' ? 'unit' : category === 'evos' ? 'evo' : 'relic';
      const msEl = $('codex-milestones');
      msEl.innerHTML = prog.milestones
        .filter((m) => m.category === catFilterKey)
        .map((m) => `<div class="milestone-chip ${m.done ? 'done' : ''}">${m.done ? '✔ ' : ''}${esc(m.label)} (${Math.min(m.current, m.count)}/${m.count}) · <strong>${esc(m.bonusText)}</strong></div>`)
        .join('');

      $('codex-filters').classList.toggle('hidden', category !== 'units');

      const grid = $('codex-grid');
      grid.innerHTML = '';

      if (category === 'relics') {
        RG.RELICS.forEach((rel) => {
          const found = !!(save.codexRelics && save.codexRelics[rel.id]);
          const card = document.createElement('div');
          card.className = `hero-card ${found ? '' : 'locked'}`;
          card.style.cursor = 'default';
          card.innerHTML = `
            <div class="hero-card-top">
              <span class="mini-tag">${rel.tier.toUpperCase()}</span>
              <span>${found ? '✔ 수집 완료' : '미발견'}</span>
            </div>
            <div class="hero-card-main">
              <div class="hero-emoji">${rel.icon}</div>
              <div>
                <div class="hero-name">${esc(rel.name)}</div>
              </div>
            </div>
            <p class="modal-sub">${esc(rel.desc)}</p>
          `;
          grid.appendChild(card);
        });
        return;
      }

      if (category === 'evos') {
        RG.UNITS.forEach((u) => {
          const evoRec = save.codexEvo[u.id] || {};
          const card = document.createElement('div');
          card.className = 'hero-card';
          card.innerHTML = `
            <div class="hero-card-main">
              <div class="hero-emoji">${u.icon}</div>
              <div>
                <div class="hero-name">${esc(u.name)}</div>
                <div class="hero-sub">${esc(u.title)}</div>
              </div>
            </div>
            <div class="codex-evo-dots">
              <span class="evo-dot ${evoRec.A ? 'lit' : ''}">A: ${esc(u.evoA.name)} ${evoRec.A3 ? '★★★' : ''}</span>
            </div>
            <div class="codex-evo-dots">
              <span class="evo-dot ${evoRec.B ? 'lit' : ''}">B: ${esc(u.evoB.name)} ${evoRec.B3 ? '★★★' : ''}</span>
            </div>
          `;
          card.onclick = () => onInspect(u.id);
          grid.appendChild(card);
        });
        return;
      }

      RG.UNITS.filter((u) => {
        const owned = !!save.unlockedUnits[u.id];
        if (filter === 'owned') return owned;
        if (filter === 'R' || filter === 'SR' || filter === 'SSR') return u.rarity === filter;
        return true;
      }).forEach((u) => {
        const ownedInfo = save.unlockedUnits[u.id];
        const evoRec = save.codexEvo[u.id] || {};
        const rStyle = RG.RARITY[u.rarity];
        const card = document.createElement('div');
        card.className = `hero-card ${ownedInfo ? '' : 'locked'}`;
        card.style.borderColor = ownedInfo ? rStyle.border : '';
        card.innerHTML = `
          <div class="hero-card-top">
            <span class="pull-rarity" style="background:${rStyle.bg};color:${rStyle.color}">${u.rarity}</span>
            <span>${ownedInfo ? `돌파 Lv.${ownedInfo.limitBreak}` : '미해금'}</span>
          </div>
          <div class="hero-card-main">
            <div class="hero-emoji">${u.icon}</div>
            <div>
              <div class="hero-name">${esc(u.name)}</div>
              <div class="hero-sub">${esc(u.title)} · ${u.cost}DP</div>
            </div>
          </div>
          <div class="hero-tags-row">${tagBadgeHtml(u.element)}${tagBadgeHtml(u.role)}</div>
          <div class="codex-evo-dots">
            <span class="evo-dot ${evoRec.A ? 'lit' : ''}">A${evoRec.A3 ? '★3' : ''}</span>
            <span class="evo-dot ${evoRec.B ? 'lit' : ''}">B${evoRec.B3 ? '★3' : ''}</span>
            <span class="evo-dot">${placementLabel(u)}</span>
          </div>
        `;
        card.onclick = () => onInspect(u.id);
        grid.appendChild(card);
      });
    },

    openCodexDetail(unitId) {
      const u = RG.UNIT_MAP[unitId];
      if (!u) return;
      const save = RG.getSave();
      const lb = RG.getUnitLimitBreak(unitId);
      const base = RG.getUnitDisplayStats(u, 1, null, lb);
      const a2 = RG.getUnitDisplayStats(u, 2, 'A', lb);
      const a3 = RG.getUnitDisplayStats(u, 3, 'A', lb);
      const b2 = RG.getUnitDisplayStats(u, 2, 'B', lb);
      const b3 = RG.getUnitDisplayStats(u, 3, 'B', lb);
      const rec = save.codexEvo[unitId] || {};

      $('codex-detail-title').textContent = `${u.icon} ${u.name} — ${u.title} (${u.rarity})`;
      $('codex-detail-body').innerHTML = `
        <div class="hero-tags-row" style="margin-bottom:8px">
          ${tagBadgeHtml(u.element)} ${tagBadgeHtml(u.role)}
          <span class="mini-tag">${placementLabel(u)} · ${u.cost} DP · 돌파 Lv.${lb}</span>
        </div>
        <p class="modal-sub" style="margin-bottom:10px">
          기본 스탯: HP ${base.hp} / 공격력 ${base.atk} / 공속 ${base.atkInterval}s / 사거리 ${base.range}<br />
          스킬 <strong>[${esc(u.baseSkill.name)}]</strong>: ${esc(u.baseSkill.desc)}
        </p>
        <div class="evo-routes-grid">
          <div class="evo-route-card route-a">
            <div><strong>루트 A: ${esc(u.evoA.name)}</strong> ${rec.A ? '✔ 도감 등록' : ''}</div>
            <div class="hero-tags-row">${tagBadgeHtml(u.evoA.extraTag)}</div>
            <div class="modal-sub">${esc(u.evoA.summary)}</div>
            <div class="modal-sub">★★: HP ${a2.hp} / 공격 ${a2.atk} / 공속 ${a2.atkInterval}s</div>
            <div class="modal-sub" style="color:#fde68a"><strong>★★★ 초각성: ${esc(u.evoA.awakened.name)}</strong> ${rec.A3 ? '🌟' : ''}<br />${esc(u.evoA.awakened.desc)} (HP ${a3.hp} / 공격 ${a3.atk})</div>
          </div>
          <div class="evo-route-card route-b">
            <div><strong>루트 B: ${esc(u.evoB.name)}</strong> ${rec.B ? '✔ 도감 등록' : ''}</div>
            <div class="hero-tags-row">${tagBadgeHtml(u.evoB.extraTag)}</div>
            <div class="modal-sub">${esc(u.evoB.summary)}</div>
            <div class="modal-sub">★★: HP ${b2.hp} / 공격 ${b2.atk} / 공속 ${b2.atkInterval}s</div>
            <div class="modal-sub" style="color:#fde68a"><strong>★★★ 초각성: ${esc(u.evoB.awakened.name)}</strong> ${rec.B3 ? '🌟' : ''}<br />${esc(u.evoB.awakened.desc)} (HP ${b3.hp} / 공격 ${b3.atk})</div>
          </div>
        </div>
      `;
      this.openModal('modal-codex-detail');
    },

    renderPrep(selectedIds, onToggle, sortMode, synFilter) {
      const unlocked = RG.getUnlockedUnitIds();
      const rarityRank = { SSR: 3, SR: 2, R: 1 };
      const mode = sortMode || 'rarity';
      const sf = synFilter || 'all';

      const filtered = unlocked
        .filter((id) => {
          if (sf === 'all') return true;
          const u = RG.UNIT_MAP[id];
          return u && (u.element === sf || u.role === sf);
        })
        .sort((a, b) => {
          const ua = RG.UNIT_MAP[a];
          const ub = RG.UNIT_MAP[b];
          const ra = rarityRank[ua.rarity] || 0;
          const rb = rarityRank[ub.rarity] || 0;
          const lba = RG.getUnitLimitBreak(a);
          const lbb = RG.getUnitLimitBreak(b);
          if (mode === 'element') {
            const ea = RG.SYNERGY_ORDER.indexOf(ua.element);
            const eb = RG.SYNERGY_ORDER.indexOf(ub.element);
            if (ea !== eb) return ea - eb;
            if (rb !== ra) return rb - ra;
            return ua.cost - ub.cost;
          }
          if (mode === 'role') {
            const roa = RG.SYNERGY_ORDER.indexOf(ua.role);
            const rob = RG.SYNERGY_ORDER.indexOf(ub.role);
            if (roa !== rob) return roa - rob;
            if (rb !== ra) return rb - ra;
            return ua.cost - ub.cost;
          }
          if (mode === 'lb') {
            if (lbb !== lba) return lbb - lba;
            if (rb !== ra) return rb - ra;
            return ua.cost - ub.cost;
          }
          if (mode === 'cost') {
            if (ua.cost !== ub.cost) return ua.cost - ub.cost;
            return rb - ra;
          }
          // default: rarity (SSR -> SR -> R)
          if (rb !== ra) return rb - ra;
          if (lbb !== lba) return lbb - lba;
          return ua.cost - ub.cost;
        });

      const btnStart = $('btn-start-run');
      btnStart.disabled = selectedIds.length !== 3;
      btnStart.textContent = selectedIds.length === 3 ? '🚀 탐험 출발!' : `탐험 시작 (${selectedIds.length}/3)`;

      const slots = $('prep-slots');
      slots.innerHTML = '';
      for (let i = 0; i < 3; i += 1) {
        const uid = selectedIds[i];
        const u = uid ? RG.UNIT_MAP[uid] : null;
        const slot = document.createElement('div');
        slot.className = `prep-slot ${u ? 'filled' : ''}`;
        if (u) {
          slot.innerHTML = `<div style="font-size:24px">${u.icon}</div><strong>${esc(u.name)}</strong><small>${placementLabel(u)} · ${u.cost}DP</small>`;
          slot.onclick = () => onToggle(u.id);
        } else {
          slot.innerHTML = `<span>슬롯 ${i + 1}</span><small>영웅 선택</small>`;
        }
        slots.appendChild(slot);
      }

      const synRes = RG.computeActiveSynergies(selectedIds.map((id) => ({ unitId: id, star: 1, route: null })));
      $('prep-synergies').innerHTML = synRes.list
        .filter((x) => x.count > 0)
        .map((x) => `<span class="syn-badge ${x.activeTier > 0 ? 'lit' : ''}" data-syn-info="${x.id}" title="클릭하여 효과 보기">${x.syn.icon} ${x.syn.name} ${x.count}/${x.nextThreshold}</span>`)
        .join('') || '<span class="modal-sub">영웅 3명을 고르면 시너지가 표시됩니다.</span>';

      const synDescEl = $('prep-synergy-desc');
      if (sf !== 'all' && RG.SYNERGIES[sf]) {
        const syn = RG.SYNERGIES[sf];
        synDescEl.classList.remove('hidden');
        synDescEl.style.borderColor = `${syn.color}66`;
        synDescEl.innerHTML = `
          <div><strong style="color:${syn.color}">${syn.icon} ${syn.name} 시너지</strong> — ${esc(syn.shortDesc)}</div>
          ${syn.tiers.map((t) => `<div class="modal-sub"><strong>[${t.count}명]</strong> ${esc(t.desc)}</div>`).join('')}
        `;
      } else {
        synDescEl.classList.add('hidden');
      }

      const grid = $('prep-grid');
      grid.innerHTML = '';
      if (!filtered.length) {
        grid.innerHTML = '<div class="modal-sub">해당 시너지에 해금된 영웅이 아직 없습니다.</div>';
        return;
      }
      filtered.forEach((id) => {
        const u = RG.UNIT_MAP[id];
        const lb = RG.getUnitLimitBreak(id);
        const rStyle = RG.RARITY[u.rarity];
        const isSel = selectedIds.includes(id);
        const card = document.createElement('div');
        card.className = `hero-card ${isSel ? 'selected' : ''}`;
        card.innerHTML = `
          <div class="hero-card-top">
            <span class="pull-rarity" style="background:${rStyle.bg};color:${rStyle.color}">${u.rarity}</span>
            <span>${lb > 0 ? `돌파 +${lb}` : `${u.cost} DP`}</span>
          </div>
          <div class="hero-card-main">
            <div class="hero-emoji">${u.icon}</div>
            <div>
              <div class="hero-name">${esc(u.name)}</div>
              <div class="hero-sub">${esc(u.title)}</div>
            </div>
          </div>
          <div class="hero-tags-row">${tagBadgeHtml(u.element)}${tagBadgeHtml(u.role)}<span class="mini-tag">${placementLabel(u)}</span></div>
        `;
        card.onclick = () => onToggle(id);
        grid.appendChild(card);
      });
    },

    renderRunHud(run, onShowInfo) {
      const fInfo = RG.FLOOR_INFO[run.floor - 1] || RG.FLOOR_INFO[0];
      $('hud-floor').textContent = fInfo.name;
      $('hud-hp').textContent = `${run.baseHp}/${run.maxBaseHp}`;
      $('hud-shield').textContent = run.baseShield > 0 ? `(+🛡️${run.baseShield})` : '';
      $('hud-gold').textContent = run.gold.toLocaleString();
      $('hud-run-stones').textContent = run.stonesEarned.toLocaleString();
      $('hud-squad-count').textContent = `${run.squad.length}/${RG.RUN_DEFAULTS.MAX_SQUAD_SIZE}`;

      const synRes = RG.computeActiveSynergies(run.squad);
      const synEl = $('run-synergies');
      synEl.innerHTML = '';
      synRes.list.filter((s) => s.count > 0).forEach((s) => {
        const badge = document.createElement('span');
        badge.className = `syn-badge ${s.activeTier > 0 ? 'lit' : ''}`;
        badge.textContent = `${s.syn.icon} ${s.syn.name} ${s.count}/${s.nextThreshold}`;
        badge.onclick = () => onShowInfo('synergy', s.id);
        synEl.appendChild(badge);
      });

      const relEl = $('run-relics');
      relEl.innerHTML = '';
      run.relics.forEach((rid) => {
        const rel = RG.RELIC_MAP[rid];
        if (!rel) return;
        const b = document.createElement('span');
        b.className = 'relic-badge';
        b.textContent = rel.icon;
        b.title = `${rel.name}: ${rel.desc}`;
        b.onclick = () => onShowInfo('relic', rid);
        relEl.appendChild(b);
      });
    },

    renderMap(run, onNodeClick) {
      const cols = run.mapCols;
      const svg = $('map-svg');
      const nodesEl = $('map-nodes');
      svg.innerHTML = '';
      nodesEl.innerHTML = '';

      const W = 780;
      const H = 360;
      const colXs = [68, 195, 325, 455, 585, 712];
      const posMap = {};

      cols.forEach((colNodes, c) => {
        const count = colNodes.length;
        colNodes.forEach((n, r) => {
          const x = colXs[c];
          const y = count === 1 ? H * 0.5 : (H / (count + 1)) * (r + 1);
          posMap[n.id] = { x, y, node: n };
        });
      });

      // Determine available node ids
      const availableIds = new Set();
      if (!run.currentNodeId) {
        cols[0].forEach((n) => availableIds.add(n.id));
      } else {
        const cur = posMap[run.currentNodeId]?.node;
        if (cur) cur.next.forEach((nid) => availableIds.add(nid));
      }

      // Draw edges
      cols.forEach((colNodes) => {
        colNodes.forEach((n) => {
          const p1 = posMap[n.id];
          n.next.forEach((nid) => {
            const p2 = posMap[nid];
            if (!p2) return;
            const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
            line.setAttribute('x1', p1.x);
            line.setAttribute('y1', p1.y);
            line.setAttribute('x2', p2.x);
            line.setAttribute('y2', p2.y);
            const active = n.id === run.currentNodeId && availableIds.has(nid);
            line.setAttribute('stroke', active ? '#fbbf24' : n.cleared && p2.node.cleared ? '#34d399' : 'rgba(148,170,205,0.28)');
            line.setAttribute('stroke-width', active ? '3.5' : '2');
            if (!active && !p2.node.cleared) line.setAttribute('stroke-dasharray', '5 5');
            svg.appendChild(line);
          });
        });
      });

      cols.forEach((colNodes) => {
        colNodes.forEach((n) => {
          const pos = posMap[n.id];
          const meta = RG.NODE_TYPES[n.type];
          const isAvail = availableIds.has(n.id);
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `map-node ${n.cleared ? 'cleared' : ''} ${isAvail ? 'available' : ''}`;
          btn.style.left = `${(pos.x / W) * 100}%`;
          btn.style.top = `${(pos.y / H) * 100}%`;
          btn.disabled = !isAvail;
          btn.innerHTML = `<span class="mn-icon">${meta.icon}</span><span>${meta.name}</span>`;
          btn.title = meta.desc;
          if (isAvail) btn.onclick = () => onNodeClick(n);
          nodesEl.appendChild(btn);
        });
      });
    },

    renderSquadModal(run, onDismiss) {
      const synRes = RG.computeActiveSynergies(run.squad);
      $('modal-squad-synergies').innerHTML = synRes.list
        .filter((s) => s.count > 0)
        .map((s) => {
          const tierDesc = s.activeTier > 0 ? s.syn.tiers[s.activeTier - 1].desc : s.syn.shortDesc;
          return `<div class="hero-card" style="cursor:default; border-color:${s.activeTier > 0 ? s.syn.color : ''}">
            <strong>${s.syn.icon} ${s.syn.name} (${s.count}/${s.nextThreshold})</strong>
            <small class="modal-sub">${esc(tierDesc)}</small>
          </div>`;
        })
        .join('') || '<div class="modal-sub">활성 시너지 없음</div>';

      $('modal-squad-cap').textContent = `${run.squad.length}/${RG.RUN_DEFAULTS.MAX_SQUAD_SIZE} · 동시 배치 상한 ${run.deployLimit + RG.aggregateRelics(run.relics).deployLimitBonus}명`;
      const list = $('modal-squad-list');
      list.innerHTML = '';

      const countsById1 = {};
      const countsById2 = {};
      const maxStarById = {};
      run.squad.forEach((inst) => {
        if (inst.star === 1) countsById1[inst.unitId] = (countsById1[inst.unitId] || 0) + 1;
        if (inst.star === 2) countsById2[inst.unitId] = (countsById2[inst.unitId] || 0) + 1;
        maxStarById[inst.unitId] = Math.max(maxStarById[inst.unitId] || 0, inst.star);
      });

      const sorted = run.squad.slice().sort((a, b) => b.star - a.star || a.unitId.localeCompare(b.unitId));
      sorted.forEach((inst) => {
        const def = RG.UNIT_MAP[inst.unitId];
        const st = RG.getUnitDisplayStats(def, inst.star, inst.route, RG.getUnitLimitBreak(inst.unitId));
        const stars = '★'.repeat(inst.star);
        const isSubMaterial = inst.star < (maxStarById[inst.unitId] || 1);
        const mergeStatus =
          inst.star === 1
            ? ` · ★1 (${countsById1[inst.unitId] || 1}/3)${isSubMaterial ? ' [합성 재료]' : ''}`
            : inst.star === 2
              ? ` · ★2 (${countsById2[inst.unitId] || 1}/3 초각성)`
              : ' · 초각성 완료';
        const card = document.createElement('div');
        card.className = 'hero-card';
        card.style.cursor = 'default';
        card.innerHTML = `
          <div class="hero-card-top">
            <strong style="color:var(--gold)">${stars}${inst.route ? ` (${inst.route})` : ''}</strong>
            <span>${def.cost} DP</span>
          </div>
          <div class="hero-card-main">
            <div class="hero-emoji">${def.icon}</div>
            <div>
              <div class="hero-name">${esc(def.name)}</div>
              <div class="hero-sub">${esc(st.title)}</div>
            </div>
          </div>
          <div class="hero-tags-row">${RG.getUnitTags(def, inst.star, inst.route).map(tagBadgeHtml).join('')}</div>
          <div class="modal-sub">공 ${st.atk} · 체 ${st.hp}${mergeStatus}</div>
        `;
        if (run.squad.length > 3 && inst.star === 1 && !run.inBattle) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ghost-btn sm';
          btn.textContent = '해산 (+10G)';
          btn.onclick = () => onDismiss(inst.uid);
          card.appendChild(btn);
        }
        list.appendChild(card);
      });
      this.openModal('modal-squad');
    },

    renderRecruitModal(choices, run, titleText, onPick) {
      $('recruit-modal-title').textContent = titleText || '🎖️ 영웅 모집 (3택1)';
      const wrap = $('recruit-cards');
      wrap.innerHTML = '';

      choices.forEach((ch) => {
        const u = RG.UNIT_MAP[ch.unitId];
        const star = ch.star || 1;
        const rStyle = RG.RARITY[u.rarity];
        const ownedStar1 = run.squad.filter((s) => s.unitId === u.id && s.star === 1).length;
        const ownedStar2 = run.squad.filter((s) => s.unitId === u.id && s.star === 2).length;
        let mergeHint = '';
        if (star === 1 && ownedStar1 === 2) mergeHint = '⚡ 선택 시 즉시 ★★ 진화!';
        else if (star === 2 && ownedStar2 === 2) mergeHint = '🌟 선택 시 즉시 ★★★ 초각성!';
        else if (ownedStar1 > 0 || ownedStar2 > 0) mergeHint = `보유 중 (★1:${ownedStar1} / ★2:${ownedStar2})`;

        const card = document.createElement('div');
        card.className = 'draft-card';
        card.style.borderColor = rStyle.border;
        card.innerHTML = `
          <div class="hero-card-top">
            <span class="pull-rarity" style="background:${rStyle.bg};color:${rStyle.color}">${u.rarity} · ${'★'.repeat(star)}</span>
            <span>${u.cost} DP</span>
          </div>
          <div class="hero-card-main">
            <div class="hero-emoji">${u.icon}</div>
            <div>
              <div class="hero-name">${esc(u.name)}</div>
              <div class="hero-sub">${esc(u.title)} · ${placementLabel(u)}</div>
            </div>
          </div>
          <div class="hero-tags-row">${tagBadgeHtml(u.element)}${tagBadgeHtml(u.role)}</div>
          <p class="modal-sub">스킬: ${esc(u.baseSkill.name)} — ${esc(u.baseSkill.desc)}</p>
          ${mergeHint ? `<strong style="font-size:12px;color:var(--gold)">${mergeHint}</strong>` : ''}
        `;
        card.onclick = () => onPick(ch);
        wrap.appendChild(card);
      });
      this.openModal('modal-recruit');
    },

    renderRelicModal(choices, onPick) {
      const wrap = $('relic-cards');
      wrap.innerHTML = '';
      choices.forEach((rel) => {
        const card = document.createElement('div');
        card.className = 'draft-card';
        card.innerHTML = `
          <div style="font-size:34px;text-align:center">${rel.icon}</div>
          <strong style="text-align:center">${esc(rel.name)}</strong>
          <p class="modal-sub">${esc(rel.desc)}</p>
        `;
        card.onclick = () => onPick(rel.id);
        wrap.appendChild(card);
      });
      this.openModal('modal-relic');
    },

    renderEvoModal(unitId, onPick) {
      const u = RG.UNIT_MAP[unitId];
      const lb = RG.getUnitLimitBreak(unitId);
      const a2 = RG.getUnitDisplayStats(u, 2, 'A', lb);
      const b2 = RG.getUnitDisplayStats(u, 2, 'B', lb);

      $('evo-hero-banner').innerHTML = `
        <div class="hero-card-main" style="justify-content:center">
          <div class="hero-emoji">${u.icon}</div>
          <div>
            <div class="hero-name">${esc(u.name)} — ${esc(u.title)}</div>
            <div class="hero-sub">★★ 첫 전직 루트를 선택하세요! (★★★ 초각성도 선택한 루트로 이어집니다)</div>
          </div>
        </div>
      `;

      const wrap = $('evo-routes');
      wrap.innerHTML = '';
      [
        { route: 'A', cls: 'route-a', evo: u.evoA, st: a2 },
        { route: 'B', cls: 'route-b', evo: u.evoB, st: b2 },
      ].forEach((opt) => {
        const card = document.createElement('div');
        card.className = `evo-route-card ${opt.cls}`;
        card.innerHTML = `
          <div class="hero-card-top">
            <strong>루트 ${opt.route}: ${esc(opt.evo.name)}</strong>
            ${tagBadgeHtml(opt.evo.extraTag)}
          </div>
          <p class="modal-sub">${esc(opt.evo.summary)}</p>
          <div class="modal-sub">스탯: HP ${opt.st.hp} · 공격 ${opt.st.atk} · 공속 ${opt.st.atkInterval}s · 사거리 ${opt.st.range}</div>
          <div class="modal-sub" style="color:#fde68a">★★★ 초각성: ${esc(opt.evo.awakened.name)}<br />${esc(opt.evo.awakened.desc)}</div>
          <button class="primary-btn sm" type="button">루트 ${opt.route} 선택</button>
        `;
        card.onclick = () => onPick(opt.route);
        wrap.appendChild(card);
      });
      this.openModal('modal-evo');
    },

    renderAwakenModal(unitId, route) {
      const u = RG.UNIT_MAP[unitId];
      const evo = route === 'A' ? u.evoA : u.evoB;
      const st = RG.getUnitDisplayStats(u, 3, route, RG.getUnitLimitBreak(unitId));
      $('awaken-content').innerHTML = `
        <div style="font-size:46px">${u.icon}</div>
        <h4>${esc(u.name)} — ${esc(evo.awakened.name)}</h4>
        <div class="hero-tags-row" style="justify-content:center">${tagBadgeHtml(u.element)}${tagBadgeHtml(u.role)}${tagBadgeHtml(evo.extraTag)}</div>
        <p class="modal-sub">${esc(evo.awakened.desc)}</p>
        <div style="font-size:13px;font-weight:800;color:#fef08a">HP ${st.hp} · 공격력 ${st.atk} · 공속 ${st.atkInterval}s · 주속성 시너지 +2</div>
      `;
      this.openModal('modal-awaken');
    },

    renderShop(run, shopState, relicAgg, handlers) {
      const totalDisc = Math.min(0.5, (relicAgg.shopDiscount || 0) + (run.metaBonuses ? run.metaBonuses.shopDiscount || 0 : 0));
      const disc = 1 - totalDisc;
      const baseReroll = 20 + (shopState.rerollCount || 0) * 10;
      const rerollCost = shopState.freeRerollUsed ? Math.round(baseReroll * disc) : 0;
      const healCost = Math.round(45 * disc);
      $('shop-discount-note').textContent = totalDisc > 0 ? `할인 ${Math.round(totalDisc * 100)}% 적용 중!` : '골드로 영웅을 영입하고 3합성 진화를 노리세요!';
      $('btn-shop-reroll').textContent = rerollCost === 0 ? '🎲 무료 리롤!' : `🎲 리롤 (${rerollCost}G)`;
      $('btn-shop-heal').textContent = `❤️ 기지 수리 +3 (${healCost}G)`;
      $('btn-shop-heal').disabled = run.gold < healCost || run.baseHp >= run.maxBaseHp;
      $('btn-shop-reroll').disabled = run.gold < rerollCost;

      const uGrid = $('shop-units');
      uGrid.innerHTML = '';
      shopState.units.forEach((item, idx) => {
        const u = RG.UNIT_MAP[item.unitId];
        const price = Math.round(item.price * disc);
        const owned1 = run.squad.filter((s) => s.unitId === u.id && s.star === 1).length;
        const div = document.createElement('div');
        div.className = `shop-item ${item.sold ? 'sold' : ''}`;
        div.innerHTML = `
          <div class="hero-card-top">
            <strong>${u.icon} ${esc(u.name)} (${'★'.repeat(item.star)})</strong>
            <span>${price}G</span>
          </div>
          <div class="hero-tags-row">${tagBadgeHtml(u.element)}${tagBadgeHtml(u.role)}</div>
          <div class="modal-sub">${placementLabel(u)} · 보유 ★1:${owned1}</div>
        `;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'primary-btn sm';
        btn.textContent = item.sold ? '구매 완료' : `영입 (${price}G)`;
        btn.disabled = item.sold || run.gold < price;
        btn.onclick = () => handlers.buyUnit(idx, price);
        div.appendChild(btn);
        uGrid.appendChild(div);
      });

      const rGrid = $('shop-relics');
      rGrid.innerHTML = '';
      shopState.relics.forEach((item, idx) => {
        const rel = RG.RELIC_MAP[item.relicId];
        const price = Math.round(item.price * disc);
        const div = document.createElement('div');
        div.className = `shop-item ${item.sold ? 'sold' : ''}`;
        div.innerHTML = `
          <div class="hero-card-top">
            <strong>${rel.icon} ${esc(rel.name)}</strong>
            <span>${price}G</span>
          </div>
          <p class="modal-sub">${esc(rel.desc)}</p>
        `;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'secondary-btn sm';
        btn.textContent = item.sold ? '구매 완료' : `구매 (${price}G)`;
        btn.disabled = item.sold || run.gold < price;
        btn.onclick = () => handlers.buyRelic(idx, price);
        div.appendChild(btn);
        rGrid.appendChild(div);
      });
    },

    renderBattleHud(engine) {
      $('battle-wave').textContent = `WAVE ${engine.wave}/${engine.totalWaves}`;
      $('battle-dp').textContent = Math.floor(engine.dp);
      $('battle-deploy').textContent = `${engine.deployed.length}/${engine.deployLimit}`;
      $('btn-speed').textContent = `${engine.speed}x`;
      $('btn-speed').classList.toggle('active', engine.speed > 1);
      $('btn-autoskill').textContent = engine.autoSkillGlobal ? '자동스킬 ON' : '자동스킬 OFF';
      $('btn-autoskill').classList.toggle('active', engine.autoSkillGlobal);
      $('battle-boss-warn').classList.toggle('hidden', engine.activeBossWarning <= 0);

      const bossBar = $('battle-boss-bar');
      if (engine.bossEntity && !engine.bossEntity.dead) {
        bossBar.classList.remove('hidden');
        $('battle-boss-name').textContent = `👑 ${engine.bossEntity.name} (${Math.max(0, Math.round(engine.bossEntity.hp))})`;
        $('battle-boss-fill').style.width = `${Math.max(0, Math.min(100, (engine.bossEntity.hp / engine.bossEntity.maxHp) * 100))}%`;
      } else {
        bossBar.classList.add('hidden');
      }

      const readyCount = engine.deployed.filter((a) => a.energy >= a.maxEnergy).length;
      const castBtn = $('btn-cast-all');
      castBtn.textContent = readyCount > 0 ? `⚡ 일괄발동 (${readyCount})` : '⚡ 일괄발동';
      castBtn.disabled = readyCount === 0;
    },

    renderBattleDock(engine, onSelectBench) {
      const dock = $('battle-dock');
      dock.innerHTML = '';
      const sorted = engine.squad.slice().sort((a, b) => b.star - a.star || RG.UNIT_MAP[a.unitId].cost - RG.UNIT_MAP[b.unitId].cost);
      sorted.forEach((inst) => {
        const def = RG.UNIT_MAP[inst.unitId];
        const isDep = engine.deployed.some((d) => d.uid === inst.uid);
        const cd = Math.ceil(engine.cooldowns[inst.uid] || 0);
        const canAfford = engine.dp >= def.cost && engine.deployed.length < engine.deployLimit && !isDep && cd <= 0;
        const card = document.createElement('div');
        card.className = `dock-card ${engine.selectedBenchUid === inst.uid ? 'selected' : ''} ${isDep ? 'deployed' : ''} ${!canAfford && !isDep ? 'disabled' : ''}`;
        card.dataset.uid = inst.uid;
        card.innerHTML = `
          <span class="dock-cost">${def.cost}</span>
          <span class="dock-stars">${'★'.repeat(inst.star)}${inst.route || ''}</span>
          <span class="dock-icon">${def.icon}</span>
          <span class="dock-name">${esc(def.name)}</span>
          <span class="dock-place">${isDep ? '배치중' : cd > 0 ? `${cd}s` : def.placement === 'ground' ? '지상' : '고지'}</span>
        `;
        card.onclick = () => onSelectBench(inst.uid);
        dock.appendChild(card);
      });
    },

    renderFieldInspector(engine, handlers) {
      const box = $('field-inspector');
      const ally = engine.selectedFieldUid ? engine.deployed.find((a) => a.uid === engine.selectedFieldUid) : null;
      if (!ally) {
        box.classList.add('hidden');
        return;
      }
      box.classList.remove('hidden');
      const ready = ally.energy >= ally.maxEnergy;
      box.innerHTML = `
        <div class="inspector-head">
          <span>${ally.def.icon} ${esc(ally.def.name)} ${'★'.repeat(ally.star)}</span>
          <button id="insp-close" class="ghost-btn sm" type="button">✕</button>
        </div>
        <div class="modal-sub">${esc(ally.title)} · 피해 ${ally.totalDmg.toLocaleString()} · 처치 ${ally.kills}</div>
        <div class="modal-sub">HP ${Math.round(ally.hp)}/${ally.maxHp} · 에너지 ${Math.floor(ally.energy)}/${ally.maxEnergy}</div>
        <div class="inspector-actions">
          <button id="insp-cast" class="primary-btn sm" type="button" ${ready ? '' : 'disabled'}>⚡ ${esc(ally.def.baseSkill.name)}</button>
          <button id="insp-auto" class="secondary-btn sm" type="button">${ally.autoSkill ? '자동 ON' : '자동 OFF'}</button>
          <button id="insp-retreat" class="danger-btn sm" type="button">철수</button>
        </div>
      `;
      $('insp-close').onclick = handlers.close;
      $('insp-cast').onclick = handlers.cast;
      $('insp-auto').onclick = handlers.toggleAuto;
      $('insp-retreat').onclick = handlers.retreat;
    },

    renderResult(res) {
      $('result-badge').textContent = res.victory ? 'EXPEDITION VICTORY!' : 'EXPEDITION ENDED';
      $('result-title').innerHTML = res.victory ? '성물 수호 <span>완전 승리!</span>' : '방어선 <span>함락</span>';
      $('result-subtitle').textContent = res.victory
        ? '3층 태초의 성물 전당 보스까지 모든 위협을 물리쳤습니다!'
        : `${res.floor}층 탐험 중 거점 내구도가 모두 소진되었습니다.`;
      $('res-score').textContent = res.score.toLocaleString();
      $('res-floor').textContent = `${res.floor}층 / ${res.kills}킬`;
      const m = Math.floor((res.playSeconds || 0) / 60);
      const s = Math.floor((res.playSeconds || 0) % 60);
      $('res-time').textContent = `${m}:${String(s).padStart(2, '0')}`;
      $('res-stones').textContent = `+${res.stonesTotal}`;
      $('res-medals').textContent = `+${res.medalsTotal}`;

      const msBox = $('res-milestones');
      if (res.newMilestones && res.newMilestones.length) {
        msBox.classList.remove('hidden');
        msBox.innerHTML = `<strong>🎉 플레이 마일스톤 달성 보상!</strong>` + res.newMilestones
          .map((item) => `<div>✔ ${esc(item.label)} → 💎+${item.stones} 성석, 🎖️+${item.medals} 훈장</div>`)
          .join('');
      } else {
        msBox.classList.add('hidden');
      }

      $('res-best-banner').classList.toggle('hidden', !res.isNewBest);
      this.showScreen('result');
    },
  };
})();
