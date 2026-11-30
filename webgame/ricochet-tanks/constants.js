(() => {
  'use strict';

  const APP_VERSION = '1.0.3';

  const STORAGE_KEYS = {
    BEST_STREAK: 'ricochet_tanks_best_score_v1',
    STATS: 'ricochet_tanks_stats_v1',
    NICKNAME: 'ricochet_tanks_nick_v1',
    MUTED: 'ricochet_tanks_muted_v1',
  };

  // Arena & Maze Geometry
  const MAZE_COLS = 11;
  const MAZE_ROWS = 8;
  const CELL_SIZE = 74;
  const ARENA_W = MAZE_COLS * CELL_SIZE; // 814
  const ARENA_H = MAZE_ROWS * CELL_SIZE; // 592
  const WALL_THICKNESS = 10;
  const WALL_HALF = WALL_THICKNESS * 0.5;
  const MAZE_LOOP_RATIO = 0.24;

  // Tank Physics & Balance
  const TANK_MAX_HP = 3;
  const TANK_HIT_INVULN_SEC = 0.45;
  const TANK_RADIUS = 16;
  const TANK_FORWARD_SPEED = 172;
  const TANK_REVERSE_SPEED = 118;
  const TANK_TURN_SPEED = 3.45;        // AI용 회전 속도 (rad/s)
  const TANK_DIRECT_TURN_SPEED = 11.5; // 직관 이동 시 차체 정렬 속도
  const TANK_FINE_TURN_SPEED = 2.6;    // Q/E 제자리 미세 조준 속도
  const MUZZLE_OFFSET = 21;

  // Firing Recoil Stun & Cooldown
  const FIRE_STUN_SEC = 0.28;      // 발사 경직 (이동·회전 불가)
  const FIRE_COOLDOWN_SEC = 0.42;  // 발사 쿨다운
  const FIRE_BUFFER_SEC = 0.08;    // 선입력 버퍼
  const MAX_ACTIVE_BULLETS = 5;    // 탱크당 최대 동시 탄 수

  // Bullet Physics
  const BULLET_SPEED = 368;
  const BULLET_RADIUS = 4.5;
  const BULLET_LIFETIME = 7.5;
  const BULLET_MAX_BOUNCES = 6;
  const BULLET_SUBSTEP_MAX = 2.5;

  // Round & Sudden Death
  const DEFAULT_TARGET_WINS = 5;
  const ROUND_END_SUSPENSE_SEC = 0.95; // 동시 자폭/도탄 유예 시간
  const ROUND_BANNER_SEC = 2.0;        // 다음 라운드 전환 대기
  const ZONE_WARN_START_SEC = 38.0;    // 자기장 예고 시작
  const ZONE_SHRINK_START_SEC = 42.0;  // 자기장 수축 시작
  const ZONE_SHRINK_DURATION = 28.0;   // 최대 -> 최소 수축 시간
  const ZONE_MIN_RADIUS = 68;
  const ZONE_GRACE_SEC = 2.2;          // 구역 밖 폭파 유예

  // Network Timing
  const NET_SNAPSHOT_HZ = 20;
  const NET_SNAPSHOT_INTERVAL = 1 / NET_SNAPSHOT_HZ;
  const NET_INPUT_INTERVAL = 0.05;

  // Tank Presets (4 slots)
  const TANK_PRESETS = [
    {
      slot: 0,
      defaultName: 'P1 스카이',
      botName: '스카이 봇',
      body: '#0ea5e9',
      dark: '#0369a1',
      trim: '#7dd3fc',
      glow: 'rgba(56, 189, 248, 0.5)',
      badge: 'P1',
    },
    {
      slot: 1,
      defaultName: 'P2 크림슨',
      botName: '크림슨 봇',
      body: '#f43f5e',
      dark: '#9f1239',
      trim: '#fda4af',
      glow: 'rgba(251, 113, 133, 0.5)',
      badge: 'P2',
    },
    {
      slot: 2,
      defaultName: 'P3 앰버',
      botName: '앰버 봇',
      body: '#f59e0b',
      dark: '#92400e',
      trim: '#fcd34d',
      glow: 'rgba(251, 191, 36, 0.5)',
      badge: 'P3',
    },
    {
      slot: 3,
      defaultName: 'P4 에메랄드',
      botName: '에메랄드 봇',
      body: '#10b981',
      dark: '#065f46',
      trim: '#6ee7b7',
      glow: 'rgba(52, 211, 153, 0.5)',
      badge: 'P4',
    },
  ];

  const MODES = {
    SOLO: 'solo',
    ONLINE: 'online',
    SPECTATE: 'spectate',
  };

  window.RicochetConst = {
    APP_VERSION,
    STORAGE_KEYS,
    MAZE_COLS,
    MAZE_ROWS,
    CELL_SIZE,
    ARENA_W,
    ARENA_H,
    WALL_THICKNESS,
    WALL_HALF,
    MAZE_LOOP_RATIO,
    TANK_MAX_HP,
    TANK_HIT_INVULN_SEC,
    TANK_RADIUS,
    TANK_FORWARD_SPEED,
    TANK_REVERSE_SPEED,
    TANK_TURN_SPEED,
    TANK_DIRECT_TURN_SPEED,
    TANK_FINE_TURN_SPEED,
    MUZZLE_OFFSET,
    FIRE_STUN_SEC,
    FIRE_COOLDOWN_SEC,
    FIRE_BUFFER_SEC,
    MAX_ACTIVE_BULLETS,
    BULLET_SPEED,
    BULLET_RADIUS,
    BULLET_LIFETIME,
    BULLET_MAX_BOUNCES,
    BULLET_SUBSTEP_MAX,
    DEFAULT_TARGET_WINS,
    ROUND_END_SUSPENSE_SEC,
    ROUND_BANNER_SEC,
    ZONE_WARN_START_SEC,
    ZONE_SHRINK_START_SEC,
    ZONE_SHRINK_DURATION,
    ZONE_MIN_RADIUS,
    ZONE_GRACE_SEC,
    NET_SNAPSHOT_HZ,
    NET_SNAPSHOT_INTERVAL,
    NET_INPUT_INTERVAL,
    TANK_PRESETS,
    MODES,
  };
})();
