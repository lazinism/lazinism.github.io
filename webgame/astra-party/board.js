(() => {
  'use strict';

  const BOARD_W = 1160;
  const BOARD_H = 860;

  // 37-tile orthogonal grand board: Outer Loop (0..27) + Inner Cross (28..36)
  function createBoardTiles() {
    const tiles = [];
    const add = (id, x, y, type, next, extra = {}) => {
      tiles.push({ id, x, y, type, next, ...extra });
    };

    // Left edge: Bottom-Left (0) -> Top-Left (6)
    add(0, 100, 760, 'home', [1], { homeOwner: 0 });
    add(1, 100, 650, 'coin', [2]);
    add(2, 100, 540, 'portal', [3], { portalPair: 16 });
    add(3, 100, 430, 'draw', [4, 28], { branchLabels: ['외곽 위로', '중앙 진입'] });
    add(4, 100, 320, 'shop', [5]);
    add(5, 100, 210, 'coin', [6]);

    // Top edge: Top-Left (6) -> Top-Right (14)
    add(6, 100, 100, 'home', [7], { homeOwner: 1 });
    add(7, 220, 100, 'event', [8]);
    add(8, 340, 100, 'coin', [9]);
    add(9, 460, 100, 'draw', [10]);
    add(10, 580, 100, 'event', [11]);
    add(11, 700, 100, 'shop', [12]);
    add(12, 820, 100, 'portal', [13], { portalPair: 26 });
    add(13, 940, 100, 'coin', [14]);

    // Right edge: Top-Right (14) -> Bottom-Right (20)
    add(14, 1060, 100, 'home', [15], { homeOwner: 2 });
    add(15, 1060, 210, 'coin', [16]);
    add(16, 1060, 320, 'portal', [17], { portalPair: 2 });
    add(17, 1060, 430, 'draw', [18, 31], { branchLabels: ['외곽 아래로', '중앙 진입'] });
    add(18, 1060, 540, 'shop', [19]);
    add(19, 1060, 650, 'coin', [20]);

    // Bottom edge: Bottom-Right (20) -> Bottom-Left (0)
    add(20, 1060, 760, 'home', [21], { homeOwner: 3 });
    add(21, 940, 760, 'event', [22]);
    add(22, 820, 760, 'coin', [23]);
    add(23, 700, 760, 'draw', [24]);
    add(24, 580, 760, 'event', [25]);
    add(25, 460, 760, 'shop', [26]);
    add(26, 340, 760, 'portal', [27], { portalPair: 12 });
    add(27, 220, 760, 'coin', [0]);

    // Inner Horizontal Entry Bridges (West & East -> Center 36)
    add(28, 260, 430, 'drop', [29]);
    add(29, 420, 430, 'draw', [36]);
    add(30, 740, 430, 'draw', [36]);
    add(31, 900, 430, 'drop', [30]);

    // Inner Vertical Exit Bridges (Center 36 -> North 10 / South 24)
    add(32, 580, 320, 'monster', [33]);
    add(33, 580, 210, 'drop', [10]);
    add(34, 580, 540, 'monster', [35]);
    add(35, 580, 650, 'drop', [24]);

    // Center Check Point (36)
    add(36, 580, 430, 'checkpoint', [32, 34], {
      branchLabels: ['위쪽 출구 (↑)', '아래쪽 출구 (↓)'],
    });

    return tiles;
  }

  const TILES = createBoardTiles();
  const HOME_TILE_IDS = [0, 6, 14, 20];
  const PORTAL_TILE_IDS = [2, 12, 16, 26];
  const CENTER_TILE_ID = 36;

  function getTile(id) {
    return TILES[id] || TILES[0];
  }

  function shortestDistance(fromId, toId) {
    if (fromId === toId) return 0;
    const visited = new Set([fromId]);
    const queue = [{ id: fromId, dist: 0 }];
    while (queue.length > 0) {
      const cur = queue.shift();
      const tile = TILES[cur.id];
      if (!tile) continue;
      for (const nxt of tile.next) {
        if (nxt === toId) return cur.dist + 1;
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push({ id: nxt, dist: cur.dist + 1 });
        }
      }
    }
    return 99;
  }

  function bestBranchToward(tileId, targetId) {
    const tile = getTile(tileId);
    if (!tile || tile.next.length <= 1) return tile.next[0];
    let bestNext = tile.next[0];
    let bestDist = Infinity;
    for (const nxt of tile.next) {
      const d = shortestDistance(nxt, targetId);
      if (d < bestDist) {
        bestDist = d;
        bestNext = nxt;
      }
    }
    return bestNext;
  }

  window.AstraBoard = {
    BOARD_W,
    BOARD_H,
    TILES,
    HOME_TILE_IDS,
    PORTAL_TILE_IDS,
    CENTER_TILE_ID,
    getTile,
    shortestDistance,
    bestBranchToward,
  };
})();
