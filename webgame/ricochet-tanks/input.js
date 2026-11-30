(() => {
  'use strict';

  const keys = new Set();
  let pendingFire = false;

  let stickZoneEl = null;
  let stickKnobEl = null;
  let fireBtnEl = null;

  let stickPointerId = null;
  let stickCenterX = 0;
  let stickCenterY = 0;
  let stickRadius = 38;
  let touchDx = 0;
  let touchDy = 0;
  let touchAimOnly = false;

  let callbacks = {
    isPlaying: () => false,
    isInputLocked: () => false,
    onPauseKey: () => {},
    onTouchDetected: () => {},
    onStartOrActionKey: () => {},
  };

  function resetTouchStick() {
    stickPointerId = null;
    touchDx = 0;
    touchDy = 0;
    touchAimOnly = false;
    if (stickKnobEl) {
      stickKnobEl.style.transform = 'translate(-50%, -50%)';
    }
  }

  function resetAll() {
    keys.clear();
    pendingFire = false;
    resetTouchStick();
    if (fireBtnEl) fireBtnEl.classList.remove('pressed');
  }

  function updateStickFromPoint(clientX, clientY) {
    let dx = clientX - stickCenterX;
    let dy = clientY - stickCenterY;
    const dist = Math.hypot(dx, dy);
    if (dist > stickRadius) {
      const s = stickRadius / dist;
      dx *= s;
      dy *= s;
    }

    if (stickKnobEl) {
      stickKnobEl.style.transform = `translate(calc(-50% + ${dx.toFixed(1)}px), calc(-50% + ${dy.toFixed(1)}px))`;
    }

    const normMag = Math.min(1, dist / stickRadius);
    if (normMag < 0.14) {
      touchDx = 0;
      touchDy = 0;
      touchAimOnly = false;
      return;
    }

    const inv = 1 / (dist || 1);
    const ux = dx * inv;
    const uy = dy * inv;
    // 살짝 밀면(14%~42%) 제자리 360° 미세 조준, 더 밀면 해당 방향으로 직관 이동
    if (normMag < 0.42) {
      touchDx = ux;
      touchDy = uy;
      touchAimOnly = true;
    } else {
      const speedRatio = Math.min(1, (normMag - 0.32) / 0.58);
      touchDx = ux * speedRatio;
      touchDy = uy * speedRatio;
      touchAimOnly = false;
    }
  }

  function bindTouchControls() {
    if (stickZoneEl) {
      stickZoneEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        callbacks.onTouchDetected();
        if (stickPointerId !== null) return;
        stickPointerId = e.pointerId;
        const rect = stickZoneEl.getBoundingClientRect();
        stickCenterX = rect.left + rect.width * 0.5;
        stickCenterY = rect.top + rect.height * 0.5;
        stickRadius = Math.max(28, rect.width * 0.34);
        try { stickZoneEl.setPointerCapture(e.pointerId); } catch { /* noop */ }
        updateStickFromPoint(e.clientX, e.clientY);
      });

      stickZoneEl.addEventListener('pointermove', (e) => {
        if (e.pointerId !== stickPointerId) return;
        e.preventDefault();
        updateStickFromPoint(e.clientX, e.clientY);
      });

      const endStick = (e) => {
        if (e.pointerId !== stickPointerId) return;
        e.preventDefault();
        resetTouchStick();
      };
      stickZoneEl.addEventListener('pointerup', endStick);
      stickZoneEl.addEventListener('pointercancel', endStick);
    }

    if (fireBtnEl) {
      fireBtnEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        callbacks.onTouchDetected();
        pendingFire = true;
        fireBtnEl.classList.add('pressed');
        try { fireBtnEl.setPointerCapture(e.pointerId); } catch { /* noop */ }
      });

      const endFire = (e) => {
        e.preventDefault();
        fireBtnEl.classList.remove('pressed');
      };
      fireBtnEl.addEventListener('pointerup', endFire);
      fireBtnEl.addEventListener('pointercancel', endFire);
    }
  }

  function handleKeyDown(e) {
    if (callbacks.isPlaying() && (e.key === 'Alt' || e.code === 'AltLeft' || e.code === 'AltRight')) {
      e.preventDefault();
    }

    if (callbacks.isInputLocked()) return;

    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (callbacks.isPlaying() && !e.repeat) {
        e.preventDefault();
        callbacks.onPauseKey();
      }
      return;
    }

    if (!callbacks.isPlaying()) {
      if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !e.repeat) {
        callbacks.onStartOrActionKey();
      }
      return;
    }

    if (
      e.code === 'Space' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    if (!e.repeat && e.code === 'Space') {
      pendingFire = true;
    }

    keys.add(e.code);
  }

  function handleKeyUp(e) {
    if (callbacks.isPlaying() && (e.key === 'Alt' || e.code === 'AltLeft' || e.code === 'AltRight')) {
      e.preventDefault();
    }
    keys.delete(e.code);
  }

  function init(opts) {
    stickZoneEl = opts.stickZone;
    stickKnobEl = opts.stickKnob;
    fireBtnEl = opts.fireBtn;
    callbacks = { ...callbacks, ...opts };

    window.addEventListener('keydown', handleKeyDown, { passive: false });
    window.addEventListener('keyup', handleKeyUp, { passive: false });

    document.addEventListener(
      'touchmove',
      (e) => {
        if (callbacks.isPlaying()) e.preventDefault();
      },
      { passive: false }
    );

    bindTouchControls();
  }

  function consumeInput() {
    const keyX =
      (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) -
      (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const keyY =
      (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) -
      (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
    const aimTurn = (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0);

    let dx = keyX;
    let dy = keyY;
    let aimOnly = false;

    if (dx !== 0 || dy !== 0) {
      const inv = 1 / Math.hypot(dx, dy);
      dx *= inv;
      dy *= inv;
    } else if (touchDx !== 0 || touchDy !== 0) {
      dx = touchDx;
      dy = touchDy;
      aimOnly = touchAimOnly;
    }

    const fire = pendingFire;
    pendingFire = false;

    return {
      direct: true,
      dx,
      dy,
      aimTurn,
      aimOnly,
      fireEdge: fire,
    };
  }

  window.RicochetInput = {
    init,
    resetAll,
    consumeInput,
  };
})();
