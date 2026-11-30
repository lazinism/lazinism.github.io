(() => {
  'use strict';

  const { GOAL_POS, HOME_POS } = window.YutConst;

  // 29 physical nodes (0..28):
  // 0: Start / Finish Corner (Bottom-Right)
  // 1..4: Right edge going up
  // 5: Top-Right Corner (shortcut entry -> 20)
  // 6..9: Top edge going left
  // 10: Top-Left Corner (shortcut entry -> 25)
  // 11..14: Left edge going down
  // 15: Bottom-Left Corner
  // 16..19: Bottom edge going right -> 0
  // 20,21: Top-Right -> Center(22)
  // 22: Center (Bang) (shortcut entry -> 27)
  // 23,24: Center -> Bottom-Left(15)
  // 25,26: Top-Left -> Center(22)
  // 27,28: Center -> Finish(0)

  const R = 0.87;
  const L = 0.13;
  const T = 0.13;
  const B = 0.87;
  const C = 0.50;
  const step = (R - L) / 5;

  const NODES = [];
  for (let i = 0; i < 29; i++) NODES.push({ id: i, x: 0, y: 0, isCorner: false, isCenter: false, label: '' });

  NODES[0] = { id: 0, x: R, y: B, isCorner: true, isStart: true, label: '출발·참먹이' };
  for (let i = 1; i <= 4; i++) NODES[i] = { id: i, x: R, y: B - step * i };
  NODES[5] = { id: 5, x: R, y: T, isCorner: true, isShortcut: true, label: '모서리⚡' };
  for (let i = 1; i <= 4; i++) NODES[5 + i] = { id: 5 + i, x: R - step * i, y: T };
  NODES[10] = { id: 10, x: L, y: T, isCorner: true, isShortcut: true, label: '모서리⚡' };
  for (let i = 1; i <= 4; i++) NODES[10 + i] = { id: 10 + i, x: L, y: T + step * i };
  NODES[15] = { id: 15, x: L, y: B, isCorner: true, label: '모서리' };
  for (let i = 1; i <= 4; i++) NODES[15 + i] = { id: 15 + i, x: L + step * i, y: B };

  // Diagonals (3 equal intervals from corner to center)
  const dStep = (C - L) / 3;
  NODES[20] = { id: 20, x: R - dStep, y: T + dStep, isDiag: true };
  NODES[21] = { id: 21, x: R - dStep * 2, y: T + dStep * 2, isDiag: true };
  NODES[22] = { id: 22, x: C, y: C, isCorner: true, isCenter: true, isShortcut: true, label: '방(중앙)⚡' };
  NODES[23] = { id: 23, x: C - dStep, y: C + dStep, isDiag: true };
  NODES[24] = { id: 24, x: C - dStep * 2, y: C + dStep * 2, isDiag: true };
  NODES[25] = { id: 25, x: L + dStep, y: T + dStep, isDiag: true };
  NODES[26] = { id: 26, x: L + dStep * 2, y: T + dStep * 2, isDiag: true };
  NODES[27] = { id: 27, x: C + dStep, y: C + dStep, isDiag: true };
  NODES[28] = { id: 28, x: C + dStep * 2, y: C + dStep * 2, isDiag: true };

  // Connections to draw lines on the board
  const BOARD_EDGES = [
    [0, 1], [1, 2], [2, 3], [3, 4], [4, 5],
    [5, 6], [6, 7], [7, 8], [8, 9], [9, 10],
    [10, 11], [11, 12], [12, 13], [13, 14], [14, 15],
    [15, 16], [16, 17], [17, 18], [18, 19], [19, 0],
    [5, 20], [20, 21], [21, 22], [22, 23], [23, 24], [24, 15],
    [10, 25], [25, 26], [26, 22], [22, 27], [27, 28], [28, 0],
  ];

  // Outer / straight progression map when NOT entering a new branch
  function nextNodeDefault(curr, prev) {
    if (curr === 0) return GOAL_POS;
    if (curr >= 1 && curr <= 18) return curr + 1;
    if (curr === 19) return 0;
    if (curr === 20) return 21;
    if (curr === 21) return 22;
    if (curr === 23) return 24;
    if (curr === 24) return 15;
    if (curr === 25) return 26;
    if (curr === 26) return 22;
    if (curr === 27) return 28;
    if (curr === 28) return 0;
    if (curr === 22) {
      // Passing through center without stopping on it:
      // Came from 21 (top-right diagonal) -> continue to 23 (bottom-left)
      // Came from 26 (top-left diagonal) -> continue to 27 (bottom-right finish)
      if (prev === 21) return 23;
      return 27;
    }
    return GOAL_POS;
  }

  // Symmetric fold mappings for 'board_fold' (판 뒤집기: 대지진)
  function foldNode(pos, axis) {
    if (pos < 0 || pos >= GOAL_POS) return pos;
    const node = NODES[pos];
    const tx = axis === 'H' ? 1 - node.x : node.x;
    const ty = axis === 'V' ? 1 - node.y : node.y;
    let bestId = pos;
    let bestDist = Infinity;
    for (let i = 0; i < NODES.length; i++) {
      const dx = NODES[i].x - tx;
      const dy = NODES[i].y - ty;
      const d = dx * dx + dy * dy;
      if (d < bestDist) {
        bestDist = d;
        bestId = i;
      }
    }
    return bestId;
  }

  function isDiagNode(pos) {
    return pos >= 20 && pos <= 28;
  }

  function isShortcutCorner(pos) {
    return pos === 5 || pos === 10 || pos === 22;
  }

  // Compute all valid movement outcomes for a single piece (or stack leader) given step count and player flags.
  // Returns array of options: { dest, path, branchLabel, isShortcut, isFinish, stepsTaken }
  function getMoveOptions(piece, baseSteps, playerMods = {}) {
    const startPos = piece.pos;
    if (startPos === GOAL_POS) return [];

    const isStack = (piece.stackCount || 1) > 1;
    let steps = baseSteps;

    // Apply forward passive step modifiers
    if (steps > 0) {
      if (playerMods.windShoes && !isStack) steps += 1;
      if (playerMods.goldenPiece && piece.isGolden) steps += 1;
      if (playerMods.shortcutMaster && isDiagNode(startPos)) steps += 1;
    }

    // Backdo (-1)
    if (steps < 0) {
      if (startPos === HOME_POS) {
        if (playerMods.cowBackstep) {
          return [{
            dest: 19,
            path: [19],
            newHistory: [15, 16, 17, 18],
            branchLabel: '소 뒷걸음질 출진!',
            isShortcut: false,
            isFinish: false,
          }];
        }
        return [];
      }
      const hist = Array.isArray(piece.history) ? piece.history : [];
      if (hist.length > 0) {
        const prevPos = hist[hist.length - 1];
        return [{
          dest: prevPos,
          path: [prevPos],
          newHistory: hist.slice(0, -1),
          branchLabel: prevPos === 0 ? '참먹이 복귀' : '빽도 후퇴',
          isShortcut: false,
          isFinish: false,
        }];
      }
      // Fallback if piece entered at 1 without history
      if (startPos === 1) {
        return [{
          dest: 0,
          path: [0],
          newHistory: [19],
          branchLabel: '도백도! 참먹이 복귀',
          isShortcut: false,
          isFinish: false,
        }];
      }
      const fallback = startPos === 0 ? 19 : Math.max(0, startPos - 1);
      return [{
        dest: fallback,
        path: [fallback],
        newHistory: [],
        branchLabel: '후퇴',
        isShortcut: false,
        isFinish: false,
      }];
    }

    if (steps === 0) return [];

    // Entering from HOME_POS (-1)
    let effectiveStart = startPos;
    let baseHistory = Array.isArray(piece.history) ? [...piece.history] : [];
    let forceShortcutStart = false;

    if (startPos === HOME_POS) {
      if (playerMods.royalQueen) {
        effectiveStart = 10;
        baseHistory = [8, 9];
        forceShortcutStart = true;
      } else {
        effectiveStart = 0;
        baseHistory = [];
      }
    }

    // Determine starting branch(es) from effectiveStart
    const branches = [];

    if (startPos === HOME_POS && !forceShortcutStart) {
      // Normal launch from home: 0 -> 1 -> 2...
      branches.push({ first: 1, label: '출발', isShortcut: false });
    } else if (effectiveStart === 0) {
      // Piece was waiting at 참먹이(0) -> immediately finishes!
      return [{
        dest: GOAL_POS,
        path: [GOAL_POS],
        newHistory: [],
        branchLabel: '완주!',
        isShortcut: false,
        isFinish: true,
      }];
    } else if (effectiveStart === 5) {
      branches.push({ first: 20, label: '⚡ 지름길 (중앙 방면)', isShortcut: true });
      branches.push({ first: 6, label: '외곽 길 (6번 방면)', isShortcut: false });
    } else if (effectiveStart === 10) {
      branches.push({ first: 25, label: '⚡ 지름길 (출발 직행)', isShortcut: true });
      if (!forceShortcutStart) {
        branches.push({ first: 11, label: '외곽 길 (11번 방면)', isShortcut: false });
      }
    } else if (effectiveStart === 22) {
      branches.push({ first: 27, label: '⚡ 최단 지름길 (참먹이 직행)', isShortcut: true });
      branches.push({ first: 23, label: '좌하 모서리 방면', isShortcut: false });
    } else {
      const prev = baseHistory.length > 0 ? baseHistory[baseHistory.length - 1] : null;
      branches.push({ first: nextNodeDefault(effectiveStart, prev), label: '', isShortcut: false });
    }

    const results = [];
    const seenDest = new Set();

    branches.forEach((b) => {
      let curr = effectiveStart;
      let prev = baseHistory.length > 0 ? baseHistory[baseHistory.length - 1] : null;
      const path = [];
      const newHist = [...baseHistory];

      for (let s = 0; s < steps; s++) {
        let nxt;
        if (s === 0) {
          nxt = b.first;
        } else {
          nxt = nextNodeDefault(curr, prev);
        }

        if (nxt === GOAL_POS) {
          path.push(GOAL_POS);
          curr = GOAL_POS;
          break;
        }

        newHist.push(curr);
        prev = curr;
        curr = nxt;
        path.push(curr);
      }

      const key = `${curr}`;
      if (!seenDest.has(key)) {
        seenDest.add(key);
        results.push({
          dest: curr,
          path,
          newHistory: curr === GOAL_POS ? [] : newHist,
          branchLabel: b.label,
          isShortcut: b.isShortcut,
          isFinish: curr === GOAL_POS,
        });
      }
    });

    return results;
  }

  // Remaining distance heuristic for AI & progress display
  function approxDistanceToGoal(pos, history = []) {
    if (pos === GOAL_POS) return 0;
    if (pos === HOME_POS) return 21;
    if (pos === 0) return 1;
    if (pos >= 27 && pos <= 28) return 29 - pos + 1;
    if (pos === 22) return 4;
    if (pos === 25 || pos === 26) return 29 - pos;
    if (pos === 20 || pos === 21) return (23 - pos) + 4;
    if (pos === 23 || pos === 24) return (25 - pos) + 6;
    if (pos === 5) return 7;
    if (pos === 10) return 7;
    return 20 - pos + 1;
  }

  window.YutBoard = {
    NODES,
    BOARD_EDGES,
    getMoveOptions,
    foldNode,
    isDiagNode,
    isShortcutCorner,
    approxDistanceToGoal,
  };
})();
