(() => {
  'use strict';

  const { GOAL_POS, HOME_POS } = window.YutConst;
  const { approxDistanceToGoal, isShortcutCorner, isDiagNode } = window.YutBoard;
  const { getAugment } = window.YutAugments;

  const TIER_SCORE = { silver: 15, gold: 32, prism: 55 };
  const FAVORITE_IDS = new Set([
    'dual_wield', 'triple_fusion', 'yut_mo_festival', 'dopamine_jackpot',
    'royal_queen', 'golden_piece', 'pelican', 'gale_dash', 'summon_demon',
    'sturdy_stack', 'all_or_nothing', 'ghost_piece', 'mirror_clone',
  ]);

  function pickAugment(choices, player, state) {
    if (!choices || choices.length === 0) return null;
    let bestId = choices[0];
    let bestScore = -Infinity;

    choices.forEach((id) => {
      const aug = getAugment(id);
      if (!aug) return;
      let score = TIER_SCORE[aug.tier] || 10;
      if (FAVORITE_IDS.has(id)) score += 14;
      if (aug.kind === 'passive') score += 6;
      if (id === 'royal_queen' && player.pieces.filter((p) => p.pos === HOME_POS).length >= 2) score += 20;
      if (id === 'mirror_clone' && player.pieces.some((p) => p.pos >= 0 && p.pos < GOAL_POS)) score += 18;
      if (id === 'showdown_duel' && state.round >= 6) score += 12;
      score += Math.random() * 8;
      if (score > bestScore) {
        bestScore = score;
        bestId = id;
      }
    });

    return bestId;
  }

  // Determine whether an enemy at `pos` is visible to `aiPlayer` (fog_operation check)
  function isEnemyVisible(enemy, aiPlayer) {
    if (!enemy) return false;
    if (enemy.fogTurns > 0 && enemy.index !== aiPlayer.index) return false;
    return true;
  }

  function isEnemyPlayer(p1, p2, state) {
    if (p1.index === p2.index) return false;
    if (state.teamMode && p1.team === p2.team) return false;
    return true;
  }

  // Choose the best { handIdx, pieceId, optionIdx } move for AI
  function pickBestMove(player, state, computeGroupsFn, getOptionsFn) {
    const groups = computeGroupsFn(player);
    let bestMove = null;
    let bestScore = -Infinity;

    player.hand.forEach((throwObj, handIdx) => {
      groups.forEach((grp) => {
        const options = getOptionsFn(grp.leadPiece, throwObj.steps, player);
        options.forEach((opt, optionIdx) => {
          let score = 0;

          if (opt.isFinish) {
            score += 140 * grp.count;
            if (player.augments.includes('golden_piece') && grp.pieces.some((p) => p.isGolden)) {
              score += 120;
            }
          } else {
            // Progress score
            const oldDist = approxDistanceToGoal(grp.pos, grp.leadPiece.history);
            const newDist = approxDistanceToGoal(opt.dest, opt.newHistory);
            score += (oldDist - newDist) * (7 + grp.count * 2);

            if (grp.pos === HOME_POS && opt.dest >= 0) {
              score += 18; // launching a new piece onto board
            }

            if (opt.dest === 0) {
              score += 65 * grp.count; // Chammeogi ready to score!
            }
            if (isShortcutCorner(opt.dest)) {
              score += 26;
            }
            if (opt.isShortcut) {
              score += 18;
            }
            if (isDiagNode(opt.dest)) {
              score += 8;
            }

            // Check landing interactions on opt.dest
            // Own stack (업기)
            const ownOnDest = groups.find((g) => g.pos === opt.dest && g.pos !== grp.pos);
            if (ownOnDest) {
              score += 34 + ownOnDest.count * 10;
              if (player.augments.includes('sturdy_stack')) score += 28;
              if (player.augments.includes('triple_fusion') && ownOnDest.count + grp.count >= 3) {
                score += 160;
              }
            }

            // Enemy capture (잡기)
            let enemyCount = 0;
            state.players.forEach((other) => {
              if (!isEnemyPlayer(player, other, state)) return;
              if (!isEnemyVisible(other, player)) return;
              other.pieces.forEach((ep) => {
                if (ep.pos === opt.dest) {
                  enemyCount += 1;
                }
              });
            });
            if (enemyCount > 0) {
              score += 95 + enemyCount * 35;
            }

            // Avoid opponent bombs
            const hasEnemyBomb = state.traps.some((t) => t.pos === opt.dest && t.owner !== player.index && (!state.teamMode || state.players[t.owner]?.team !== player.team));
            if (hasEnemyBomb) {
              score -= 90 * grp.count;
            }

            // Avoid sharpshooter target tile
            const hasShotTarget = state.shots.some((s) => s.pos === opt.dest && s.owner !== player.index);
            if (hasShotTarget) {
              score -= 75 * grp.count;
            }

            // Slight penalty for ending on a tile with nearby enemy threat behind
            if (grp.count >= 2 && enemyCount === 0) {
              score -= 4;
            }
          }

          score += Math.random() * 4;
          if (score > bestScore) {
            bestScore = score;
            bestMove = { handIdx, pieceId: grp.leadPiece.id, optionIdx };
          }
        });
      });
    });

    return bestMove;
  }

  // Decide if AI should use an active augment right now
  function pickActiveSkill(player, state, helpers) {
    const activeIds = player.augments.filter((id) => {
      const a = getAugment(id);
      if (!a || a.kind !== 'active') return false;
      const cd = player.cooldowns[id] || 0;
      const uses = player.uses[id] || 0;
      if (cd > 0) return false;
      if (a.maxUses && uses >= a.maxUses) return false;
      return true;
    });

    for (const id of activeIds) {
      if (id === 'free_ride') {
        const hasHome = player.pieces.some((p) => p.pos === HOME_POS);
        const lead = helpers.getLeadingBoardPiece(player);
        if (hasHome && lead) {
          return { augId: id };
        }
      }
      if (id === 'board_fold') {
        const enemiesAhead = state.players.some((o) =>
          isEnemyPlayer(player, o, state) &&
          o.pieces.some((ep) => ep.pos >= 14 && ep.pos < GOAL_POS)
        );
        if (enemiesAhead) return { augId: id };
      }
      if (id === 'cat_curse' || id === 'showdown_duel') {
        const targets = state.players.filter((o) => isEnemyPlayer(player, o, state));
        if (targets.length > 0) {
          targets.sort((a, b) => helpers.countFinished(b) - helpers.countFinished(a));
          return { augId: id, targetPlayer: targets[0].index };
        }
      }
      if (id === 'sharpshooter') {
        const candidateTiles = [];
        state.players.forEach((o) => {
          if (!isEnemyPlayer(player, o, state) || !isEnemyVisible(o, player)) return;
          o.pieces.forEach((ep) => {
            if (ep.pos >= 0 && ep.pos < GOAL_POS) candidateTiles.push(ep.pos);
          });
        });
        if (candidateTiles.length > 0) {
          return { augId: id, targetTile: candidateTiles[0] };
        }
      }
      if (id === 'time_rewind' && state.phase === 'MOVE' && player.hand.length > 0) {
        const badThrow = player.hand.find((t) => t.type === 'BACKDO' || t.type === 'DO');
        if (badThrow && Math.random() < 0.75) {
          return { augId: id, chosenThrow: 'YUT' };
        }
      }
    }

    return null;
  }

  window.YutAI = {
    pickAugment,
    pickBestMove,
    pickActiveSkill,
  };
})();
