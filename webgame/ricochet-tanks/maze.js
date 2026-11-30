(() => {
  'use strict';

  const C = window.RicochetConst;

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function idxH(cols, r, c) {
    return r * cols + c;
  }

  function idxV(cols, r, c) {
    return r * (cols + 1) + c;
  }

  function hasWallAtVertex(maze, vx, vy) {
    const { cols, rows, hWalls, vWalls } = maze;
    const up = vy > 0 ? vWalls[idxV(cols, vy - 1, vx)] : 0;
    const down = vy < rows ? vWalls[idxV(cols, vy, vx)] : 0;
    const left = vx > 0 ? hWalls[idxH(cols, vy, vx - 1)] : 0;
    const right = vx < cols ? hWalls[idxH(cols, vy, vx)] : 0;
    return up + down + left + right;
  }

  function canSafelyRemoveWall(maze, wall) {
    const { cols, rows, hWalls, vWalls } = maze;
    if (wall.type === 'h') {
      const { r, c } = wall;
      if (r <= 0 || r >= rows) return false;
      // 임시 제거 후 양 끝 꼭짓점이 완전히 고립(벽 0개)되지 않는지 확인
      hWalls[idxH(cols, r, c)] = 0;
      const leftOk = c === 0 || hasWallAtVertex(maze, c, r) > 0;
      const rightOk = c + 1 === cols || hasWallAtVertex(maze, c + 1, r) > 0;
      hWalls[idxH(cols, r, c)] = 1;
      return leftOk && rightOk;
    }
    const { r, c } = wall;
    if (c <= 0 || c >= cols) return false;
    vWalls[idxV(cols, r, c)] = 0;
    const topOk = r === 0 || hasWallAtVertex(maze, c, r) > 0;
    const botOk = r + 1 === rows || hasWallAtVertex(maze, c, r + 1) > 0;
    vWalls[idxV(cols, r, c)] = 1;
    return topOk && botOk;
  }

  function buildSegments(maze) {
    const { cols, rows, cellSize, hWalls, vWalls } = maze;
    const segments = [];

    // 가로 벽 병합
    for (let r = 0; r <= rows; r++) {
      let c = 0;
      while (c < cols) {
        if (hWalls[idxH(cols, r, c)]) {
          const startC = c;
          while (c < cols && hWalls[idxH(cols, r, c)]) c++;
          const x1 = startC * cellSize;
          const x2 = c * cellSize;
          const y = r * cellSize;
          segments.push({
            x1,
            y1: y,
            x2,
            y2: y,
            minX: x1,
            maxX: x2,
            minY: y,
            maxY: y,
            axis: 'h',
          });
        } else {
          c++;
        }
      }
    }

    // 세로 벽 병합
    for (let c = 0; c <= cols; c++) {
      let r = 0;
      while (r < rows) {
        if (vWalls[idxV(cols, r, c)]) {
          const startR = r;
          while (r < rows && vWalls[idxV(cols, r, c)]) r++;
          const x = c * cellSize;
          const y1 = startR * cellSize;
          const y2 = r * cellSize;
          segments.push({
            x1: x,
            y1,
            x2: x,
            y2,
            minX: x,
            maxX: x,
            minY: y1,
            maxY: y2,
            axis: 'v',
          });
        } else {
          r++;
        }
      }
    }

    return segments;
  }

  function generateRawMaze() {
    const cols = C.MAZE_COLS;
    const rows = C.MAZE_ROWS;
    const cellSize = C.CELL_SIZE;
    const hWalls = new Uint8Array((rows + 1) * cols).fill(1);
    const vWalls = new Uint8Array(rows * (cols + 1)).fill(1);
    const visited = new Uint8Array(rows * cols);

    const stack = [[Math.floor(Math.random() * rows), Math.floor(Math.random() * cols)]];
    visited[stack[0][0] * cols + stack[0][1]] = 1;

    while (stack.length > 0) {
      const [r, c] = stack[stack.length - 1];
      const neighbors = [];
      if (r > 0 && !visited[(r - 1) * cols + c]) neighbors.push([r - 1, c, 'N']);
      if (r < rows - 1 && !visited[(r + 1) * cols + c]) neighbors.push([r + 1, c, 'S']);
      if (c > 0 && !visited[r * cols + (c - 1)]) neighbors.push([r, c - 1, 'W']);
      if (c < cols - 1 && !visited[r * cols + (c + 1)]) neighbors.push([r, c + 1, 'E']);

      if (neighbors.length === 0) {
        stack.pop();
        continue;
      }

      const [nr, nc, dir] = neighbors[Math.floor(Math.random() * neighbors.length)];
      if (dir === 'N') hWalls[idxH(cols, r, c)] = 0;
      else if (dir === 'S') hWalls[idxH(cols, r + 1, c)] = 0;
      else if (dir === 'W') vWalls[idxV(cols, r, c)] = 0;
      else if (dir === 'E') vWalls[idxV(cols, r, c + 1)] = 0;

      visited[nr * cols + nc] = 1;
      stack.push([nr, nc]);
    }

    const maze = { cols, rows, cellSize, hWalls, vWalls, segments: [] };

    // 우회로 확보: 남은 내부 벽 중 일부(약 24%)를 안전하게 제거
    const candidates = [];
    for (let r = 1; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (hWalls[idxH(cols, r, c)]) candidates.push({ type: 'h', r, c });
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 1; c < cols; c++) {
        if (vWalls[idxV(cols, r, c)]) candidates.push({ type: 'v', r, c });
      }
    }

    shuffle(candidates);
    const targetRemove = Math.round(candidates.length * C.MAZE_LOOP_RATIO);
    let removed = 0;
    for (let i = 0; i < candidates.length && removed < targetRemove; i++) {
      const w = candidates[i];
      if (!canSafelyRemoveWall(maze, w)) continue;
      if (w.type === 'h') hWalls[idxH(cols, w.r, w.c)] = 0;
      else vWalls[idxV(cols, w.r, w.c)] = 0;
      removed++;
    }

    maze.segments = buildSegments(maze);
    return maze;
  }

  function serializeMaze(maze) {
    return {
      cols: maze.cols,
      rows: maze.rows,
      cellSize: maze.cellSize,
      hWalls: Array.from(maze.hWalls),
      vWalls: Array.from(maze.vWalls),
    };
  }

  function deserializeMaze(raw) {
    const maze = {
      cols: raw.cols,
      rows: raw.rows,
      cellSize: raw.cellSize || C.CELL_SIZE,
      hWalls: Uint8Array.from(raw.hWalls),
      vWalls: Uint8Array.from(raw.vWalls),
      segments: [],
    };
    maze.segments = buildSegments(maze);
    return maze;
  }

  function segmentIntersectsAABB(x1, y1, x2, y2, minX, minY, maxX, maxY) {
    let t0 = 0;
    let t1 = 1;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const checks = [
      [-dx, x1 - minX],
      [dx, maxX - x1],
      [-dy, y1 - minY],
      [dy, maxY - y1],
    ];

    for (let i = 0; i < 4; i++) {
      const p = checks[i][0];
      const q = checks[i][1];
      if (Math.abs(p) < 1e-8) {
        if (q < 0) return false;
      } else {
        const r = q / p;
        if (p < 0) {
          if (r > t1) return false;
          if (r > t0) t0 = r;
        } else {
          if (r < t0) return false;
          if (r < t1) t1 = r;
        }
      }
    }
    return t0 <= t1;
  }

  function hasLineOfSight(maze, x1, y1, x2, y2, clearance = 2) {
    const pad = C.WALL_HALF + clearance;
    const segs = maze.segments;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      if (segmentIntersectsAABB(x1, y1, x2, y2, s.minX - pad, s.minY - pad, s.maxX + pad, s.maxY + pad)) {
        return false;
      }
    }
    return true;
  }

  function getOpenNeighbors(maze, c, r) {
    const { cols, rows, hWalls, vWalls } = maze;
    const out = [];
    if (r > 0 && !hWalls[idxH(cols, r, c)]) out.push({ c, r: r - 1 });
    if (r < rows - 1 && !hWalls[idxH(cols, r + 1, c)]) out.push({ c, r: r + 1 });
    if (c > 0 && !vWalls[idxV(cols, r, c)]) out.push({ c: c - 1, r });
    if (c < cols - 1 && !vWalls[idxV(cols, r, c + 1)]) out.push({ c: c + 1, r });
    return out;
  }

  function canMoveBetweenCells(maze, c1, r1, c2, r2) {
    const dc = c2 - c1;
    const dr = r2 - r1;
    if (Math.abs(dc) + Math.abs(dr) !== 1) return false;
    if (dr === -1) return !maze.hWalls[idxH(maze.cols, r1, c1)];
    if (dr === 1) return !maze.hWalls[idxH(maze.cols, r1 + 1, c1)];
    if (dc === -1) return !maze.vWalls[idxV(maze.cols, r1, c1)];
    return !maze.vWalls[idxV(maze.cols, r1, c1 + 1)];
  }

  function cellCenter(maze, c, r) {
    return {
      x: (c + 0.5) * maze.cellSize,
      y: (r + 0.5) * maze.cellSize,
    };
  }

  function pickSpawnsForMaze(maze) {
    const { cols, rows, cellSize } = maze;
    const quads = [
      { cMin: 0, cMax: 3, rMin: 0, rMax: 2 },
      { cMin: cols - 4, cMax: cols - 1, rMin: 0, rMax: 2 },
      { cMin: 0, cMax: 3, rMin: rows - 3, rMax: rows - 1 },
      { cMin: cols - 4, cMax: cols - 1, rMin: rows - 3, rMax: rows - 1 },
    ];
    const minDistSq = Math.pow(cellSize * 4.3, 2);
    const centerX = (cols * cellSize) * 0.5;
    const centerY = (rows * cellSize) * 0.5;

    for (let attempt = 0; attempt < 48; attempt++) {
      const chosen = quads.map((q) => {
        const c = q.cMin + Math.floor(Math.random() * (q.cMax - q.cMin + 1));
        const r = q.rMin + Math.floor(Math.random() * (q.rMax - q.rMin + 1));
        const pos = cellCenter(maze, c, r);
        return { c, r, x: pos.x, y: pos.y };
      });

      let valid = true;
      for (let i = 0; i < 4 && valid; i++) {
        for (let j = i + 1; j < 4; j++) {
          const dx = chosen[i].x - chosen[j].x;
          const dy = chosen[i].y - chosen[j].y;
          if (dx * dx + dy * dy < minDistSq) {
            valid = false;
            break;
          }
          if (hasLineOfSight(maze, chosen[i].x, chosen[i].y, chosen[j].x, chosen[j].y, C.BULLET_RADIUS)) {
            valid = false;
            break;
          }
        }
      }

      if (valid) {
        shuffle(chosen);
        return chosen.map((s) => {
          const exits = getOpenNeighbors(maze, s.c, s.r);
          let angle = Math.atan2(centerY - s.y, centerX - s.x);
          if (exits.length > 0) {
            // 출구 중 중앙 방향에 가장 가까운 통로로 초기 포신 방향 설정
            exits.sort((a, b) => {
              const pa = cellCenter(maze, a.c, a.r);
              const pb = cellCenter(maze, b.c, b.r);
              const da = Math.hypot(pa.x - centerX, pa.y - centerY);
              const db = Math.hypot(pb.x - centerX, pb.y - centerY);
              return da - db;
            });
            const target = cellCenter(maze, exits[0].c, exits[0].r);
            angle = Math.atan2(target.y - s.y, target.x - s.x);
          }
          return { x: s.x, y: s.y, angle };
        });
      }
    }
    return null;
  }

  function createMazeWithSpawns() {
    for (let tries = 0; tries < 8; tries++) {
      const maze = generateRawMaze();
      const spawns = pickSpawnsForMaze(maze);
      if (spawns) return { maze, spawns };
    }
    // 최후 폴백: 코너 4칸 보장
    const maze = generateRawMaze();
    const s = maze.cellSize;
    const w = maze.cols * s;
    const h = maze.rows * s;
    const fallback = [
      { x: 0.5 * s, y: 0.5 * s, angle: 0 },
      { x: w - 0.5 * s, y: 0.5 * s, angle: Math.PI },
      { x: 0.5 * s, y: h - 0.5 * s, angle: 0 },
      { x: w - 0.5 * s, y: h - 0.5 * s, angle: Math.PI },
    ];
    return { maze, spawns: fallback };
  }

  function closestPointOnSegment(px, py, seg) {
    let cx;
    let cy;
    if (seg.axis === 'h') {
      cx = Math.max(seg.x1, Math.min(seg.x2, px));
      cy = seg.y1;
    } else {
      cx = seg.x1;
      cy = Math.max(seg.y1, Math.min(seg.y2, py));
    }
    const dx = px - cx;
    const dy = py - cy;
    const distSq = dx * dx + dy * dy;
    let nx = 0;
    let ny = 0;
    if (distSq > 1e-9) {
      const inv = 1 / Math.sqrt(distSq);
      nx = dx * inv;
      ny = dy * inv;
    } else if (seg.axis === 'h') {
      ny = py >= seg.y1 ? 1 : -1;
    } else {
      nx = px >= seg.x1 ? 1 : -1;
    }
    return { cx, cy, distSq, nx, ny };
  }

  window.RicochetMaze = {
    createMazeWithSpawns,
    serializeMaze,
    deserializeMaze,
    hasLineOfSight,
    getOpenNeighbors,
    canMoveBetweenCells,
    cellCenter,
    closestPointOnSegment,
  };
})();
