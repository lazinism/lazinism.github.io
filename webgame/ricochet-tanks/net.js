(() => {
  'use strict';

  // 통신 어댑터 계층 (Transport Adapter)
  // 1차 버전은 무설치 정적 배포를 위해 PeerJS(WebRTC P2P)를 사용합니다.
  // 추후 Cloudflare Workers / WebSocket 서버리스 전환 시 본 모듈의
  // createRoom / joinRoom / send / onMessage / onStatus / onPeersChange / leave
  // 인터페이스만 교체하면 게임 코어 수정 없이 전환할 수 있습니다.

  const PEER_PREFIX = 'ricochet-tanks-v1-';
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const MAX_GUESTS = 3; // 호스트 포함 최대 4인
  const ICE_SERVERS = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];

  let peer = null;
  let role = 'offline'; // 'offline' | 'host' | 'guest'
  let roomCode = '';
  let myPeerId = '';
  let myNickname = '플레이어';

  const guestConns = new Map(); // host: peerId -> { conn, nickname }
  let hostConn = null;          // guest: DataConnection

  const messageHandlers = new Set();
  const statusHandlers = new Set();
  const peersHandlers = new Set();

  function generateRoomCode(len = 5) {
    let out = '';
    for (let i = 0; i < len; i++) {
      out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    return out;
  }

  function cleanCodeInput(raw) {
    return String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  function buildInviteUrl(code) {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('room', code);
      return url.toString();
    } catch {
      return `?room=${code}`;
    }
  }

  function getInviteCodeFromUrl() {
    try {
      const url = new URL(window.location.href);
      const code = cleanCodeInput(url.searchParams.get('room') || '');
      return code.length >= 4 && code.length <= 6 ? code : '';
    } catch {
      return '';
    }
  }

  function emitStatus(status, detail = '') {
    statusHandlers.forEach((fn) => fn(status, detail));
  }

  function emitMessage(data, senderPeerId) {
    messageHandlers.forEach((fn) => fn(data, senderPeerId));
  }

  function emitPeersChange() {
    const peers = [];
    guestConns.forEach((entry, pid) => {
      peers.push({ peerId: pid, nickname: entry.nickname || '게스트' });
    });
    peersHandlers.forEach((fn) => fn(peers));
  }

  function ensurePeerJsLoaded() {
    if (typeof window.Peer !== 'function') {
      throw new Error('네트워크 라이브러리를 불러오지 못했습니다. 인터넷 연결을 확인하거나 싱글 모드를 이용해 주세요.');
    }
  }

  function leave() {
    guestConns.forEach(({ conn }) => {
      try { conn.close(); } catch { /* noop */ }
    });
    guestConns.clear();

    if (hostConn) {
      try { hostConn.close(); } catch { /* noop */ }
      hostConn = null;
    }
    if (peer) {
      try { peer.destroy(); } catch { /* noop */ }
      peer = null;
    }

    role = 'offline';
    roomCode = '';
    myPeerId = '';
    emitPeersChange();
    emitStatus('offline', '');
  }

  function createRoom(nickname, retryLeft = 2) {
    ensurePeerJsLoaded();
    leave();

    myNickname = String(nickname || '호스트').trim().slice(0, 12) || '호스트';
    const code = generateRoomCode(5);
    const fullId = PEER_PREFIX + code;

    return new Promise((resolve, reject) => {
      let settled = false;
      emitStatus('connecting', '방 생성 중...');

      const p = new window.Peer(fullId, {
        debug: 0,
        config: { iceServers: ICE_SERVERS },
      });

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          try { p.destroy(); } catch { /* noop */ }
          emitStatus('error', '방 생성 시간 초과');
          reject(new Error('시그널링 서버 응답 시간이 초과되었습니다.'));
        }
      }, 12000);

      p.on('open', (id) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        peer = p;
        role = 'host';
        roomCode = code;
        myPeerId = id;
        emitStatus('connected', code);
        resolve({ roomCode: code, peerId: id, inviteUrl: buildInviteUrl(code) });
      });

      p.on('connection', (conn) => {
        conn.on('open', () => {
          if (guestConns.size >= MAX_GUESTS) {
            try { conn.send({ t: 'ERR', reason: 'FULL' }); } catch { /* noop */ }
            setTimeout(() => {
              try { conn.close(); } catch { /* noop */ }
            }, 150);
            return;
          }
          const nick = String((conn.metadata && conn.metadata.nickname) || '게스트').slice(0, 12);
          guestConns.set(conn.peer, { conn, nickname: nick });
          emitPeersChange();
          emitMessage({ t: 'PEER_JOINED', peerId: conn.peer, nickname: nick }, conn.peer);
        });

        conn.on('data', (payload) => {
          if (payload && payload.t === 'HELLO' && payload.nickname) {
            const entry = guestConns.get(conn.peer);
            if (entry) {
              entry.nickname = String(payload.nickname).slice(0, 12);
              emitPeersChange();
            }
          }
          emitMessage(payload, conn.peer);
        });

        const dropPeer = () => {
          if (guestConns.has(conn.peer)) {
            guestConns.delete(conn.peer);
            emitPeersChange();
            emitMessage({ t: 'PEER_LEFT', peerId: conn.peer }, conn.peer);
          }
        };

        conn.on('close', dropPeer);
        conn.on('error', dropPeer);
      });

      p.on('error', (err) => {
        if (!settled) {
          clearTimeout(timer);
          settled = true;
          try { p.destroy(); } catch { /* noop */ }
          if (err && err.type === 'unavailable-id' && retryLeft > 0) {
            createRoom(myNickname, retryLeft - 1).then(resolve).catch(reject);
            return;
          }
          emitStatus('error', '방 생성 실패');
          reject(new Error('방을 만들지 못했습니다. 잠시 후 다시 시도해 주세요.'));
        } else {
          emitStatus('error', (err && err.type) || '네트워크 오류');
        }
      });
    });
  }

  function joinRoom(codeInput, nickname) {
    ensurePeerJsLoaded();
    leave();

    const cleanCode = cleanCodeInput(codeInput);
    if (cleanCode.length < 4 || cleanCode.length > 6) {
      return Promise.reject(new Error('올바른 방 코드(4~6자리)를 입력해 주세요.'));
    }

    myNickname = String(nickname || '게스트').trim().slice(0, 12) || '게스트';
    const hostFullId = PEER_PREFIX + cleanCode;

    return new Promise((resolve, reject) => {
      let settled = false;
      emitStatus('connecting', '방에 연결 중...');

      const p = new window.Peer(undefined, {
        debug: 0,
        config: { iceServers: ICE_SERVERS },
      });

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          try { p.destroy(); } catch { /* noop */ }
          emitStatus('error', '연결 시간 초과');
          reject(new Error('방에 연결할 수 없습니다. 방 코드를 확인해 주세요.'));
        }
      }, 13000);

      p.on('open', (id) => {
        myPeerId = id;
        const conn = p.connect(hostFullId, {
          reliable: true,
          metadata: { nickname: myNickname },
        });

        conn.on('open', () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          peer = p;
          hostConn = conn;
          role = 'guest';
          roomCode = cleanCode;
          emitStatus('connected', cleanCode);
          conn.send({ t: 'HELLO', nickname: myNickname });
          resolve({ roomCode: cleanCode, peerId: id });
        });

        conn.on('data', (payload) => {
          if (payload && payload.t === 'ERR' && payload.reason === 'FULL') {
            emitStatus('error', '방 인원 초과');
            emitMessage({ t: 'ROOM_FULL' }, hostFullId);
            return;
          }
          emitMessage(payload, hostFullId);
        });

        const onLost = () => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            try { p.destroy(); } catch { /* noop */ }
            reject(new Error('방장과의 연결이 종료되었습니다.'));
            return;
          }
          emitStatus('disconnected', '방장 연결 끊김');
          emitMessage({ t: 'HOST_DISCONNECTED' }, hostFullId);
        };

        conn.on('close', onLost);
        conn.on('error', onLost);
      });

      p.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          try { p.destroy(); } catch { /* noop */ }
          const msg = err && err.type === 'peer-unavailable'
            ? '해당 방 코드를 찾을 수 없습니다.'
            : '네트워크 연결에 실패했습니다.';
          emitStatus('error', msg);
          reject(new Error(msg));
        }
      });
    });
  }

  function send(msg, targetPeerId = null) {
    if (role === 'host') {
      if (targetPeerId) {
        const entry = guestConns.get(targetPeerId);
        if (entry && entry.conn && entry.conn.open) {
          entry.conn.send(msg);
        }
        return;
      }
      guestConns.forEach(({ conn }) => {
        if (conn && conn.open) conn.send(msg);
      });
      return;
    }

    if (role === 'guest' && hostConn && hostConn.open) {
      hostConn.send(msg);
    }
  }

  function onMessage(fn) {
    messageHandlers.add(fn);
    return () => messageHandlers.delete(fn);
  }

  function onStatus(fn) {
    statusHandlers.add(fn);
    return () => statusHandlers.delete(fn);
  }

  function onPeersChange(fn) {
    peersHandlers.add(fn);
    return () => peersHandlers.delete(fn);
  }

  window.RicochetNet = {
    createRoom,
    joinRoom,
    send,
    onMessage,
    onStatus,
    onPeersChange,
    leave,
    getRole: () => role,
    getRoomCode: () => roomCode,
    getPeerId: () => myPeerId,
    getNickname: () => myNickname,
    isConnected: () => role !== 'offline',
    getInviteUrl: () => (roomCode ? buildInviteUrl(roomCode) : ''),
    getInviteCodeFromUrl,
  };
})();
