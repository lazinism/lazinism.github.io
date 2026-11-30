(() => {
  'use strict';

  const C = window.RicochetConst;
  const A = window.RicochetAudio;
  const M = window.RicochetMaze;
  const P = window.RicochetPhysics;
  const Net = window.RicochetNet;
  const UI = window.RicochetUI;
  const el = UI.el;

  let gameApi = null;
  let onlinePeers = [];
  let myOnlineSlot = 0;
  let remoteInputs = {};
  let snapAcc = 0;
  let guestInputAcc = 0;
  let lastDx = 0;
  let lastDy = 0;
  let lastAimTurn = 0;
  let lastAimOnly = false;

  function resetRemoteInputs() {
    remoteInputs = {};
    snapAcc = 0;
    guestInputAcc = 0;
    lastDx = 0;
    lastDy = 0;
    lastAimTurn = 0;
    lastAimOnly = false;
  }

  function consumeRemoteInput(slot) {
    const rInp = remoteInputs[slot];
    if (!rInp) return { direct: true, dx: 0, dy: 0, aimTurn: 0, aimOnly: false, fireEdge: false };
    const fire = !!rInp.pendingFire;
    rInp.pendingFire = false;
    return {
      direct: true,
      dx: rInp.dx,
      dy: rInp.dy,
      aimTurn: rInp.aimTurn,
      aimOnly: rInp.aimOnly,
      fireEdge: fire,
    };
  }

  function buildOnlineSlotConfigs() {
    const fillBots = el.chkFillBots.checked;
    const hostName = UI.getNickname();
    const out = [{ slot: 0, name: hostName, isBot: false, active: true, peerId: 'HOST' }];
    for (let i = 1; i < 4; i++) {
      const peer = onlinePeers[i - 1];
      if (peer) {
        out.push({
          slot: i,
          name: peer.nickname || `게스트 ${i}`,
          isBot: false,
          active: true,
          peerId: peer.peerId,
        });
      } else {
        out.push({
          slot: i,
          name: C.TANK_PRESETS[i].botName,
          isBot: true,
          active: fillBots,
          peerId: null,
        });
      }
    }
    return out;
  }

  function broadcastLobby() {
    if (Net.getRole() !== 'host') return;
    const slots = buildOnlineSlotConfigs();
    const wins = parseInt(el.selectWins.value, 10) || C.DEFAULT_TARGET_WINS;
    gameApi.setSlotConfigs(slots);
    UI.renderOnlineLobby(slots);
    Net.send({
      t: 'LOBBY',
      targetWins: wins,
      slots: slots.map((s) => ({
        slot: s.slot,
        name: s.name,
        isBot: s.isBot,
        active: s.active,
        peerId: s.peerId,
      })),
    });
  }

  function sendRoundStart(roundNum, targetWins, scores, slotConfigs, maze, roundState) {
    if (Net.getRole() !== 'host') return;
    Net.send({
      t: 'RS',
      round: roundNum,
      targetWins,
      scores: scores.slice(),
      slots: slotConfigs.map((s) => ({
        slot: s.slot,
        name: s.name,
        isBot: s.isBot,
        active: s.active,
        peerId: s.peerId,
      })),
      maze: M.serializeMaze(maze),
      tanks: roundState.tanks.map((t) => ({ x: t.x, y: t.y, angle: t.angle, alive: t.alive })),
    });
  }

  function sendEvents(events) {
    if (Net.getRole() === 'host' && events.length > 0) {
      Net.send({ t: 'EV', events });
    }
  }

  function sendRoundEnd(winnerSlot, scores, matchWinner) {
    if (Net.getRole() === 'host') {
      Net.send({ t: 'RE', winnerSlot, scores: scores.slice(), matchWinner });
    }
  }

  function sendSnapshot(roundState) {
    if (!roundState || Net.getRole() !== 'host') return;
    const r2 = (n) => Math.round(n * 100) / 100;
    Net.send({
      t: 'ST',
      tm: r2(roundState.roundElapsed),
      zn: Math.round(roundState.zoneRadius),
      zw: roundState.zoneWarned ? 1 : 0,
      za: roundState.zoneActive ? 1 : 0,
      tk: roundState.tanks.map((t) => [
        r2(t.x),
        r2(t.y),
        r2(t.angle),
        r2(t.vx),
        r2(t.vy),
        t.alive ? 1 : 0,
        r2(t.stunTimer),
        r2(t.recoilAnim),
        r2(t.zoneExposure),
        t.bulletsActive,
        t.hp,
        r2(t.hitFlashTimer),
        r2(t.invulnTimer),
      ]),
      bl: roundState.bullets.map((b) => [
        b.id,
        b.ownerSlot,
        r2(b.x),
        r2(b.y),
        r2(b.vx),
        r2(b.vy),
        b.bounces,
      ]),
    });
  }

  function applyGuestSnapshot(msg) {
    const roundState = gameApi.getRoundState();
    if (!roundState) return;
    roundState.roundElapsed = msg.tm;
    roundState.zoneRadius = msg.zn;
    roundState.zoneWarned = !!msg.zw;
    roundState.zoneActive = !!msg.za;

    msg.tk.forEach((arr, idx) => {
      const t = roundState.tanks[idx];
      if (!t) return;
      t.targetX = arr[0];
      t.targetY = arr[1];
      t.targetAngle = arr[2];
      t.vx = arr[3];
      t.vy = arr[4];
      t.alive = !!arr[5];
      t.stunTimer = arr[6];
      t.recoilAnim = arr[7];
      t.zoneExposure = arr[8];
      t.bulletsActive = arr[9];
      if (arr[10] !== undefined) t.hp = arr[10];
      if (arr[11] !== undefined) t.hitFlashTimer = arr[11];
      if (arr[12] !== undefined) t.invulnTimer = arr[12];
      if (t.x === undefined || !t.alive) {
        t.x = t.targetX;
        t.y = t.targetY;
        t.angle = t.targetAngle;
      }
    });

    const prevMap = new Map();
    roundState.bullets.forEach((b) => prevMap.set(b.id, b));
    roundState.bullets = msg.bl.map((arr) => {
      const prev = prevMap.get(arr[0]);
      const close = prev && Math.hypot(prev.x - arr[2], prev.y - arr[3]) < 26;
      return {
        id: arr[0],
        ownerSlot: arr[1],
        x: close ? prev.x * 0.35 + arr[2] * 0.65 : arr[2],
        y: close ? prev.y * 0.35 + arr[3] * 0.65 : arr[3],
        vx: arr[4],
        vy: arr[5],
        bounces: arr[6],
      };
    });
    gameApi.refreshHud();
  }

  function tickHost(dt, roundState) {
    if (Net.getRole() !== 'host') return;
    snapAcc += dt;
    if (snapAcc >= C.NET_SNAPSHOT_INTERVAL) {
      snapAcc = 0;
      sendSnapshot(roundState);
    }
  }

  function tickGuest(dt, roundState, localInput) {
    guestInputAcc += dt;
    const changed =
      localInput.dx !== lastDx ||
      localInput.dy !== lastDy ||
      localInput.aimTurn !== lastAimTurn ||
      localInput.aimOnly !== lastAimOnly ||
      localInput.fireEdge;
    if (changed || guestInputAcc >= C.NET_INPUT_INTERVAL) {
      guestInputAcc = 0;
      lastDx = localInput.dx;
      lastDy = localInput.dy;
      lastAimTurn = localInput.aimTurn;
      lastAimOnly = localInput.aimOnly;
      Net.send({
        t: 'IN',
        dx: Math.round(localInput.dx * 100) / 100,
        dy: Math.round(localInput.dy * 100) / 100,
        at: localInput.aimTurn,
        ao: localInput.aimOnly ? 1 : 0,
        f: localInput.fireEdge ? 1 : 0,
      });
    }

    if (!roundState) return;
    const blend = Math.min(1, dt * 18);
    for (let i = 0; i < roundState.tanks.length; i++) {
      const t = roundState.tanks[i];
      if (!t.alive || t.targetX === undefined) continue;
      t.targetX += t.vx * dt;
      t.targetY += t.vy * dt;
      t.x += (t.targetX - t.x) * blend;
      t.y += (t.targetY - t.y) * blend;
      const diff = P.normalizeAngle(t.targetAngle - t.angle);
      t.angle = P.normalizeAngle(t.angle + diff * blend);
      t.treadOffset += Math.hypot(t.vx, t.vy) * dt;
      t.recoilAnim = Math.max(0, t.recoilAnim - dt * 4.4);
      t.stunTimer = Math.max(0, t.stunTimer - dt);
      t.hitFlashTimer = Math.max(0, (t.hitFlashTimer || 0) - dt);
      t.invulnTimer = Math.max(0, (t.invulnTimer || 0) - dt);
    }
    for (let i = 0; i < roundState.bullets.length; i++) {
      const b = roundState.bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
    }
  }

  function handleMessage(msg, senderPeerId) {
    if (!msg || !msg.t) return;

    if (msg.t === 'PEER_JOINED' || msg.t === 'HELLO') {
      if (Net.getRole() === 'host') broadcastLobby();
      return;
    }

    if (msg.t === 'PEER_LEFT' && Net.getRole() === 'host') {
      if (gameApi.getPhase() === 'title') {
        broadcastLobby();
      } else {
        gameApi.convertPeerToBot(senderPeerId);
      }
      return;
    }

    if (msg.t === 'HOST_DISCONNECTED') {
      leaveRoomUI('방장과의 연결이 종료되었습니다.', true);
      gameApi.forceReturnToTitle();
      return;
    }

    if (msg.t === 'ROOM_FULL') {
      leaveRoomUI('방 정원(4명)이 가득 찼습니다.', true);
      return;
    }

    if (msg.t === 'LOBBY') {
      const myPid = Net.getPeerId();
      const me = msg.slots.find((s) => s.peerId === myPid);
      myOnlineSlot = me ? me.slot : 1;
      gameApi.setLobbyMeta(msg.targetWins || C.DEFAULT_TARGET_WINS, msg.slots);
      UI.renderOnlineLobby(msg.slots);
      return;
    }

    if (msg.t === 'RS') {
      const myPid = Net.getPeerId();
      const me = msg.slots.find((s) => s.peerId === myPid);
      myOnlineSlot = me ? me.slot : 1;
      gameApi.applyGuestRoundStart(msg);
      return;
    }

    if (msg.t === 'IN' && Net.getRole() === 'host') {
      const slotCfg = gameApi.getSlotConfigs().find((s) => s.peerId === senderPeerId);
      if (!slotCfg) return;
      const slot = slotCfg.slot;
      if (!remoteInputs[slot]) {
        remoteInputs[slot] = { dx: 0, dy: 0, aimTurn: 0, aimOnly: false, pendingFire: false };
      }
      remoteInputs[slot].dx = msg.dx || 0;
      remoteInputs[slot].dy = msg.dy || 0;
      remoteInputs[slot].aimTurn = msg.at || 0;
      remoteInputs[slot].aimOnly = !!msg.ao;
      if (msg.f) remoteInputs[slot].pendingFire = true;
      return;
    }

    if (msg.t === 'ST' && Net.getRole() === 'guest') {
      applyGuestSnapshot(msg);
      return;
    }

    if (msg.t === 'EV' && Net.getRole() === 'guest') {
      gameApi.handleSimEvents(msg.events, false);
      return;
    }

    if (msg.t === 'RE' && Net.getRole() === 'guest') {
      gameApi.applyGuestRoundEnd(msg);
    }
  }

  function leaveRoomUI(msg = '', isError = false) {
    Net.leave();
    el.onlineRoom.classList.add('hidden');
    el.onlineEntry.classList.remove('hidden');
    UI.setOnlineMsg(msg, isError);
  }

  function bindLobbyEvents() {
    el.btnCreateRoom.addEventListener('click', async () => {
      A.unlock();
      A.playClick();
      UI.setOnlineMsg('방 생성 중...');
      try {
        const res = await Net.createRoom(UI.getNickname());
        el.onlineEntry.classList.add('hidden');
        el.onlineRoom.classList.remove('hidden');
        el.hostControls.classList.remove('hidden');
        el.guestWaitMsg.classList.add('hidden');
        el.roomCodeDisp.textContent = res.roomCode;
        myOnlineSlot = 0;
        broadcastLobby();
      } catch (err) {
        UI.setOnlineMsg(err.message || '방 생성에 실패했습니다.', true);
      }
    });

    el.btnJoinRoom.addEventListener('click', async () => {
      A.unlock();
      A.playClick();
      UI.setOnlineMsg('방에 접속 중...');
      try {
        const res = await Net.joinRoom(el.inputRoomCode.value, UI.getNickname());
        el.onlineEntry.classList.add('hidden');
        el.onlineRoom.classList.remove('hidden');
        el.hostControls.classList.add('hidden');
        el.guestWaitMsg.classList.remove('hidden');
        el.roomCodeDisp.textContent = res.roomCode;
      } catch (err) {
        UI.setOnlineMsg(err.message || '방 접속에 실패했습니다.', true);
      }
    });

    el.chkFillBots.addEventListener('change', () => broadcastLobby());
    el.selectWins.addEventListener('change', () => {
      if (Net.getRole() === 'host') broadcastLobby();
    });

    el.btnStartOnline.addEventListener('click', () => {
      A.unlock();
      A.playClick();
      if (Net.getRole() !== 'host') return;
      const wins = parseInt(el.selectWins.value, 10) || C.DEFAULT_TARGET_WINS;
      gameApi.startMatch(C.MODES.ONLINE, buildOnlineSlotConfigs(), wins);
    });

    el.btnCopyCode.addEventListener('click', () => {
      UI.copyWithFeedback(Net.getRoomCode(), el.btnCopyCode, '코드 복사');
    });

    el.btnCopyLink.addEventListener('click', () => {
      UI.copyWithFeedback(Net.getInviteUrl(), el.btnCopyLink, '초대 링크');
    });

    el.btnLeaveRoom.addEventListener('click', () => leaveRoomUI());
  }

  function init(api) {
    gameApi = api;
    bindLobbyEvents();
    Net.onPeersChange((peers) => {
      onlinePeers = peers;
      if (Net.getRole() === 'host' && gameApi.getPhase() === 'title') broadcastLobby();
    });
    Net.onMessage(handleMessage);

    const inviteCode = Net.getInviteCodeFromUrl();
    if (inviteCode) {
      el.inputRoomCode.value = inviteCode;
      UI.selectModeTab(C.MODES.ONLINE);
      UI.setOnlineMsg(`초대 코드 [${inviteCode}]가 입력되었습니다. 방 참가를 눌러주세요.`);
      return C.MODES.ONLINE;
    }
    return null;
  }

  window.RicochetNetSync = {
    init,
    resetRemoteInputs,
    consumeRemoteInput,
    sendRoundStart,
    sendEvents,
    sendRoundEnd,
    tickHost,
    tickGuest,
    leaveRoomUI,
    getMyOnlineSlot: () => myOnlineSlot,
  };
})();
