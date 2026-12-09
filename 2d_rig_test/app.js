import { WebGLRigEngine } from './webgl-rig.js';

const ROLE_LABELS = {
  head_accessory: '머리장식',
  head_hair_front: '앞머리',
  head_hair_side: '옆머리',
  head_hair_back: '뒷머리',
  head_ears: '귀',
  face_base: '민얼굴',
  eye_sclera: '흰자(마스크)',
  eye_iris: '홍채',
  eye_highlight: '하이라이트',
  eye_lash_upper: '윗속눈썹',
  eye_lash_lower: '아래속눈썹',
  eyebrow: '눈썹',
  nose: '코',
  mouth: '입',
  neck: '목',
  body_torso: '바디',
  clothing_dress: '원피스',
  clothing_apron: '앞치마',
  back_ribbon: '뒷리본',
  arm_upper: '상완',
  arm_forearm: '전완',
  arm_hand: '손',
  leg_thigh: '허벅지',
  leg_calf: '종아리',
  leg_foot: '발',
  custom: '커스텀',
};

const EXPRESSIONS = {
  neutral: { eyeL: 1.0,  eyeR: 1.0,  eyeSmileL: 0.0, eyeSmileR: 0.0, browY: 0.0,   mouthY: 0.0,  cheek: 0.18, angleZ: 0 },
  happy:   { eyeL: 0.0,  eyeR: 0.0,  eyeSmileL: 1.0, eyeSmileR: 1.0, browY: 0.55,  mouthY: 0.72, cheek: 0.55, angleZ: 4 },
  shy:     { eyeL: 0.78, eyeR: 0.78, eyeSmileL: 0.2, eyeSmileR: 0.2, browY: -0.45, mouthY: 0.15, cheek: 0.92, angleZ: -7 },
  wink:    { eyeL: 1.0,  eyeR: 0.0,  eyeSmileL: 0.0, eyeSmileR: 1.0, browY: 0.35,  mouthY: 0.50, cheek: 0.42, angleZ: 6 },
  sleepy:  { eyeL: 0.38, eyeR: 0.38, eyeSmileL: 0.0, eyeSmileR: 0.0, browY: -0.55, mouthY: 0.20, cheek: 0.22, angleZ: -5 },
};

const state = {
  trackMouse: true,
  autoBlink: true,
  autoBreath: true,
  physics: true,
  showMesh: false,
  activeExpr: 'neutral',
  activeMotion: null,
  motionStartTime: 0,
  lookNorm: { x: 0, y: 0 },
  isTouchActive: false,
  lastTouchEnd: 0,
  lastInputType: 'mouse',
  manualOverrideUntil: 0,
};

const baseParams = {
  angleX: 0,
  angleY: 0,
  angleZ: 0,
  eyeL: 1,
  eyeR: 1,
  eyeballX: 0,
  eyeballY: 0,
  browY: 0,
  mouthY: 0,
  cheek: 0.18,
  bodyX: 0,
  bodyZ: 0,
  breath: 0.5,
  wind: 0.15,
  physicsGain: 1.0,
};

const exprTarget = { eyeL: 1, eyeR: 1, eyeSmileL: 0, eyeSmileR: 0, browY: 0, mouthY: 0, cheek: 0.18, angleZ: 0 };
const exprCurrent = { eyeL: 1, eyeR: 1, eyeSmileL: 0, eyeSmileR: 0, browY: 0, mouthY: 0, cheek: 0.18, angleZ: 0 };

const blink = {
  timer: 2.2,
  phase: 0,
  duration: 0.16,
};

const canvas = document.getElementById('rig-canvas');
const engine = new WebGLRigEngine(canvas);

const loadingOverlay = document.getElementById('loading-overlay');
const loadingText = document.getElementById('loading-text');
const layerListEl = document.getElementById('layer-list');
const layerCountText = document.getElementById('layer-count-text');
const layerEditorEl = document.getElementById('layer-editor');
const viewportMeta = document.getElementById('viewport-meta');
const fpsValEl = document.getElementById('fps-val');
const touchIndicator = document.getElementById('touch-indicator');

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = src;
  });
}

async function loadDefaultCharacter() {
  loadingOverlay.classList.remove('hidden');
  loadingText.textContent = '매니페스트 불러오는 중...';
  engine.clearLayers();
  engine.selectedLayerId = null;

  try {
    const res = await fetch('./parts/manifest.json?v=3');
    if (!res.ok) throw new Error('manifest.json HTTP ' + res.status);
    const manifest = await res.json();

    engine.artWidth = manifest.artWidth || 1662;
    engine.artHeight = manifest.artHeight || 2496;
    const parts = manifest.parts || [];

    let loaded = 0;
    loadingText.textContent = `25개 파츠 로딩 중... (0/${parts.length})`;

    const imgs = await Promise.all(
      parts.map((part) =>
        loadImage(part.file + '?v=3').then((img) => {
          loaded++;
          loadingText.textContent = `25개 파츠 로딩 중... (${loaded}/${parts.length})`;
          return img;
        })
      )
    );

    loadingText.textContent = 'WebGL2 2D 메시 생성 중...';
    for (let i = 0; i < parts.length; i++) {
      await engine.addLayerFromImage(imgs[i], parts[i]);
    }
    updateViewportMeta();
    renderLayerList();
  } catch (err) {
    console.error('Failed to load parts manifest:', err);
    loadingText.textContent = '파츠 로드 실패 (새로고침 해주세요)';
    return;
  } finally {
    loadingOverlay.classList.add('hidden');
  }
}

function updateViewportMeta() {
  const pct = Math.round(engine.zoom * 100);
  viewportMeta.textContent = `ARTBOARD · ${engine.artWidth}×${engine.artHeight} · ${engine.layers.length} PARTS · ZOOM ${pct}%`;
}

// --- Mobile Drawers ---
const leftPanel = document.getElementById('left-panel');
const rightPanel = document.getElementById('right-panel');
const drawerBackdrop = document.getElementById('drawer-backdrop');

function closeDrawers() {
  leftPanel.classList.remove('open');
  rightPanel.classList.remove('open');
  drawerBackdrop.classList.remove('open');
}

function openDrawer(panel) {
  closeDrawers();
  panel.classList.add('open');
  drawerBackdrop.classList.add('open');
}

document.getElementById('btn-mobile-layers').addEventListener('click', () => {
  if (leftPanel.classList.contains('open')) closeDrawers();
  else openDrawer(leftPanel);
});

document.getElementById('btn-mobile-params').addEventListener('click', () => {
  if (rightPanel.classList.contains('open')) closeDrawers();
  else openDrawer(rightPanel);
});

drawerBackdrop.addEventListener('click', closeDrawers);
document.querySelectorAll('.drawer-close').forEach((btn) => {
  btn.addEventListener('click', closeDrawers);
});

// --- Left Panel: Layer Stack UI ---
function renderLayerList() {
  const sortedDesc = [...engine.layers].sort((a, b) => b.z - a.z);
  const visibleCount = sortedDesc.filter((l) => l.visible).length;
  layerCountText.textContent = `${visibleCount}/${sortedDesc.length} 표시 · 클릭해서 깊이/역할 조정`;

  layerListEl.innerHTML = '';
  for (const layer of sortedDesc) {
    const item = document.createElement('div');
    item.className = 'layer-item' +
      (layer.id === engine.selectedLayerId ? ' selected' : '') +
      (!layer.visible ? ' hidden-layer' : '');

    const dSign = layer.depth >= 0 ? '+' : '';
    item.innerHTML = `
      <img class="layer-thumb" src="${layer.thumbUrl}" alt="" />
      <div class="layer-info">
        <div class="layer-name">${layer.name}</div>
        <div class="layer-meta">
          <span>Z${layer.z}</span>
          <span>D${dSign}${layer.depth.toFixed(2)}</span>
          <span class="layer-role-tag">${ROLE_LABELS[layer.role] || layer.role}</span>
        </div>
      </div>
      <button class="vis-btn" title="표시/숨김">${layer.visible ? '👁' : '🚫'}</button>
    `;

    item.addEventListener('click', (e) => {
      if (e.target.closest('.vis-btn')) return;
      engine.selectedLayerId = engine.selectedLayerId === layer.id ? null : layer.id;
      renderLayerList();
      syncLayerEditor();
    });

    item.querySelector('.vis-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      layer.visible = !layer.visible;
      renderLayerList();
    });

    layerListEl.appendChild(item);
  }
  syncLayerEditor();
}

const editNameEl = document.getElementById('edit-layer-name');
const editRoleEl = document.getElementById('edit-layer-role');
const editZEl = document.getElementById('edit-layer-z');
const editZVal = document.getElementById('edit-z-val');
const editDepthEl = document.getElementById('edit-layer-depth');
const editDepthVal = document.getElementById('edit-depth-val');
const editPhysEl = document.getElementById('edit-layer-phys');
const editPhysVal = document.getElementById('edit-phys-val');

function getSelectedLayer() {
  return engine.layers.find((l) => l.id === engine.selectedLayerId) || null;
}

function syncLayerEditor() {
  const layer = getSelectedLayer();
  if (!layer) {
    layerEditorEl.classList.add('hidden');
    return;
  }
  layerEditorEl.classList.remove('hidden');
  editNameEl.textContent = layer.name;
  editRoleEl.value = layer.role;
  editZEl.value = layer.z;
  editZVal.textContent = layer.z;
  editDepthEl.value = layer.depth;
  editDepthVal.textContent = (layer.depth >= 0 ? '+' : '') + layer.depth.toFixed(2);
  editPhysEl.value = layer.physics;
  editPhysVal.textContent = layer.physics.toFixed(2);
}

editRoleEl.addEventListener('change', () => {
  const l = getSelectedLayer();
  if (!l) return;
  l.role = editRoleEl.value;
  renderLayerList();
});

editZEl.addEventListener('input', () => {
  const l = getSelectedLayer();
  if (!l) return;
  l.z = Number(editZEl.value);
  editZVal.textContent = l.z;
  renderLayerList();
});

editDepthEl.addEventListener('input', () => {
  const l = getSelectedLayer();
  if (!l) return;
  l.depth = Number(editDepthEl.value);
  editDepthVal.textContent = (l.depth >= 0 ? '+' : '') + l.depth.toFixed(2);
  renderLayerList();
});

editPhysEl.addEventListener('input', () => {
  const l = getSelectedLayer();
  if (!l) return;
  l.physics = Number(editPhysEl.value);
  editPhysVal.textContent = l.physics.toFixed(2);
});

document.getElementById('btn-delete-layer').addEventListener('click', () => {
  const l = getSelectedLayer();
  if (!l) return;
  engine.removeLayer(l.id);
  engine.selectedLayerId = null;
  renderLayerList();
});

document.getElementById('btn-reset-layers').addEventListener('click', loadDefaultCharacter);

// --- File Upload & Drag-and-Drop ---
async function handleFiles(files) {
  const pngs = Array.from(files).filter((f) => f.type.startsWith('image/'));
  if (pngs.length === 0) return;

  loadingOverlay.classList.remove('hidden');
  loadingText.textContent = '파츠 추가 중...';
  try {
    let maxZ = engine.layers.reduce((m, l) => Math.max(m, l.z), 0);
    for (const file of pngs) {
      const url = URL.createObjectURL(file);
      const img = await loadImage(url);
      URL.revokeObjectURL(url);
      maxZ += 2;
      await engine.addLayerFromImage(img, {
        name: file.name.replace(/\.[^.]+$/, ''),
        role: 'custom',
        z: Math.min(100, maxZ),
        depth: 0.2,
        physics: 0.6,
      });
    }
    updateViewportMeta();
    renderLayerList();
  } finally {
    loadingOverlay.classList.add('hidden');
  }
}

document.getElementById('file-upload').addEventListener('change', (e) => {
  handleFiles(e.target.files);
  e.target.value = '';
});

const dropZone = document.getElementById('drop-zone');
['dragenter', 'dragover'].forEach((ev) => {
  dropZone.addEventListener(ev, (e) => {
    e.preventDefault();
    dropZone.classList.add('dragover');
  });
});
['dragleave', 'drop'].forEach((ev) => {
  dropZone.addEventListener(ev, (e) => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
  });
});
dropZone.addEventListener('drop', (e) => handleFiles(e.dataTransfer.files));

// --- Top Toolbar Controls ---
function bindToggle(id, key, onChange) {
  const btn = document.getElementById(id);
  btn.addEventListener('click', () => {
    state[key] = !state[key];
    btn.classList.toggle('active', state[key]);
    if (onChange) onChange(state[key]);
  });
}

bindToggle('btn-track', 'trackMouse');
bindToggle('btn-blink', 'autoBlink');
bindToggle('btn-breath', 'autoBreath');
bindToggle('btn-physics', 'physics');
bindToggle('btn-mesh', 'showMesh', (v) => { engine.showMesh = v; });

// Background swatches
const viewportWrap = document.getElementById('viewport-wrap');
document.querySelectorAll('.bg-swatch').forEach((btn) => {
  btn.addEventListener('click', () => {
    const bg = btn.dataset.bg;
    document.querySelectorAll('.bg-swatch').forEach((b) =>
      b.classList.toggle('active', b.dataset.bg === bg)
    );
    viewportWrap.className = 'viewport-wrap bg-' + bg;
  });
});

// Export config JSON
function exportConfig() {
  const payload = {
    artboard: { width: engine.artWidth, height: engine.artHeight },
    params: { ...engine.params },
    layers: engine.layers.map(({ name, role, z, depth, physics, visible, opacity }) => ({
      name, role, z, depth, physics, visible, opacity,
    })),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'liverig-config.json';
  a.click();
  URL.revokeObjectURL(a.href);
}
document.getElementById('btn-export').addEventListener('click', exportConfig);
document.getElementById('btn-export-mobile').addEventListener('click', exportConfig);

// --- Right Panel: Sliders ---
const sliderMap = new Map();
document.querySelectorAll('.param-item').forEach((item) => {
  const key = item.dataset.param;
  const input = item.querySelector('input[type="range"]');
  const valEl = item.querySelector('.val');
  sliderMap.set(key, { input, valEl, defaultVal: Number(item.dataset.default) });

  input.addEventListener('input', () => {
    const v = Number(input.value);
    baseParams[key] = v;
    if (key in exprTarget) {
      exprTarget[key] = v;
      exprCurrent[key] = v;
    }
    state.manualOverrideUntil = performance.now() + 2500;
    valEl.textContent = formatParam(key, v);
  });
});

function formatParam(key, v) {
  if (key.startsWith('angle') || key.startsWith('body')) return v.toFixed(1);
  return v.toFixed(2);
}

function syncSlidersFromEngine() {
  for (const [key, { input, valEl }] of sliderMap.entries()) {
    const v = engine.params[key];
    if (document.activeElement !== input) {
      input.value = v;
    }
    valEl.textContent = formatParam(key, v);
  }
}

function resetPose() {
  state.activeExpr = 'neutral';
  state.activeMotion = null;
  state.lookNorm.x = 0;
  state.lookNorm.y = 0;
  Object.assign(exprTarget, EXPRESSIONS.neutral);
  for (const [key, { defaultVal }] of sliderMap.entries()) {
    baseParams[key] = defaultVal;
  }
  engine.zoom = 1.0;
  engine.pan.x = 0;
  engine.pan.y = 0;
  updateViewportMeta();
  document.querySelectorAll('[data-expr]').forEach((b) =>
    b.classList.toggle('active', b.dataset.expr === 'neutral')
  );
  document.querySelectorAll('[data-motion]').forEach((b) => b.classList.remove('active'));
}

document.getElementById('btn-zero-params').addEventListener('click', resetPose);
document.getElementById('btn-reset-pose').addEventListener('click', resetPose);

// --- Bottom Presets ---
document.querySelectorAll('[data-expr]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const key = btn.dataset.expr;
    state.activeExpr = key;
    Object.assign(exprTarget, EXPRESSIONS[key]);
    document.querySelectorAll('[data-expr]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
  });
});

document.querySelectorAll('[data-motion]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const key = btn.dataset.motion;
    if (state.activeMotion === key) {
      state.activeMotion = null;
      btn.classList.remove('active');
      return;
    }
    state.activeMotion = key;
    state.motionStartTime = performance.now() * 0.001;
    if (key === 'bounce') engine.triggerBounce(1.3);
    document.querySelectorAll('[data-motion]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
  });
});

// =========================================================
// PC Mouse Tracking & Mobile Touch Tracking + Pinch/Pan
// =========================================================
function updateLookFromClient(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
  const ny = ((clientY - rect.top) / rect.height - 0.28) * 2.2;
  state.lookNorm.x = Math.max(-1.2, Math.min(1.2, nx));
  state.lookNorm.y = Math.max(-1.2, Math.min(1.2, ny));
}

function showTouchIndicator(clientX, clientY) {
  const rect = viewportWrap.getBoundingClientRect();
  touchIndicator.style.left = (clientX - rect.left) + 'px';
  touchIndicator.style.top = (clientY - rect.top) + 'px';
  touchIndicator.classList.add('active');
}

function hideTouchIndicator() {
  touchIndicator.classList.remove('active');
}

// Desktop Mouse
let isMousePanning = false;
let mousePanStart = { x: 0, y: 0, ox: 0, oy: 0 };

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('mousedown', (e) => {
  state.lastInputType = 'mouse';
  if (e.button === 2 || e.button === 1) {
    isMousePanning = true;
    mousePanStart = { x: e.clientX, y: e.clientY, ox: engine.pan.x, oy: engine.pan.y };
  } else if (e.button === 0) {
    engine.triggerBounce(1.0);
  }
});

window.addEventListener('mousemove', (e) => {
  state.lastInputType = 'mouse';
  if (isMousePanning) {
    engine.pan.x = mousePanStart.ox + (e.clientX - mousePanStart.x);
    engine.pan.y = mousePanStart.oy + (e.clientY - mousePanStart.y);
    return;
  }
  updateLookFromClient(e.clientX, e.clientY);
});

window.addEventListener('mouseup', () => {
  isMousePanning = false;
});

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const factor = e.deltaY < 0 ? 1.09 : 0.91;
  engine.zoom = Math.max(0.4, Math.min(3.5, engine.zoom * factor));
  updateViewportMeta();
}, { passive: false });

// Mobile Touch (1-finger gaze tracking + tap bounce, 2-finger pinch & pan)
let touchStartInfo = null;
let pinchStart = null;

function getTouchDistAndCenter(t1, t2) {
  const dx = t2.clientX - t1.clientX;
  const dy = t2.clientY - t1.clientY;
  return {
    dist: Math.hypot(dx, dy),
    cx: (t1.clientX + t2.clientX) * 0.5,
    cy: (t1.clientY + t2.clientY) * 0.5,
  };
}

canvas.addEventListener('touchstart', (e) => {
  e.preventDefault();
  state.lastInputType = 'touch';

  if (e.touches.length === 1) {
    const t = e.touches[0];
    state.isTouchActive = true;
    pinchStart = null;
    touchStartInfo = { x: t.clientX, y: t.clientY, time: performance.now(), moved: false };
    updateLookFromClient(t.clientX, t.clientY);
    showTouchIndicator(t.clientX, t.clientY);
  } else if (e.touches.length === 2) {
    state.isTouchActive = false;
    hideTouchIndicator();
    const { dist, cx, cy } = getTouchDistAndCenter(e.touches[0], e.touches[1]);
    pinchStart = {
      dist: Math.max(10, dist),
      zoom: engine.zoom,
      cx,
      cy,
      ox: engine.pan.x,
      oy: engine.pan.y,
    };
  }
}, { passive: false });

canvas.addEventListener('touchmove', (e) => {
  e.preventDefault();
  state.lastInputType = 'touch';

  if (e.touches.length === 1 && !pinchStart) {
    const t = e.touches[0];
    state.isTouchActive = true;
    if (touchStartInfo) {
      const d = Math.hypot(t.clientX - touchStartInfo.x, t.clientY - touchStartInfo.y);
      if (d > 12) touchStartInfo.moved = true;
    }
    updateLookFromClient(t.clientX, t.clientY);
    showTouchIndicator(t.clientX, t.clientY);
  } else if (e.touches.length === 2 && pinchStart) {
    const { dist, cx, cy } = getTouchDistAndCenter(e.touches[0], e.touches[1]);
    const ratio = dist / pinchStart.dist;
    engine.zoom = Math.max(0.4, Math.min(3.5, pinchStart.zoom * ratio));
    engine.pan.x = pinchStart.ox + (cx - pinchStart.cx);
    engine.pan.y = pinchStart.oy + (cy - pinchStart.cy);
    updateViewportMeta();
  }
}, { passive: false });

canvas.addEventListener('touchend', (e) => {
  if (e.touches.length === 0) {
    if (touchStartInfo && !touchStartInfo.moved && performance.now() - touchStartInfo.time < 280) {
      engine.triggerBounce(1.0);
    }
    state.isTouchActive = false;
    state.lastTouchEnd = performance.now();
    touchStartInfo = null;
    pinchStart = null;
    hideTouchIndicator();
  } else if (e.touches.length === 1) {
    pinchStart = null;
  }
});

canvas.addEventListener('touchcancel', () => {
  state.isTouchActive = false;
  state.lastTouchEnd = performance.now();
  touchStartInfo = null;
  pinchStart = null;
  hideTouchIndicator();
});

// --- Main 60fps Animation Loop ---
let lastTs = performance.now();
let fpsAcc = 0;
let fpsFrames = 0;
let smoothTrack = { ax: 0, ay: 0, bx: 0, ex: 0, ey: 0 };

function tick(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) * 0.001));
  lastTs = now;

  fpsAcc += dt;
  fpsFrames++;
  if (fpsAcc >= 0.4) {
    fpsValEl.textContent = Math.round(fpsFrames / fpsAcc);
    fpsAcc = 0;
    fpsFrames = 0;
  }

  const t = now * 0.001;

  // 1. Auto Breath
  let breathVal = baseParams.breath;
  if (state.autoBreath) {
    breathVal = 0.5 + Math.sin(t * 1.85) * 0.48;
  }

  // 2. Auto Blink
  let blinkMul = 1.0;
  if (state.autoBlink) {
    if (blink.phase === 0) {
      blink.timer -= dt;
      if (blink.timer <= 0) {
        blink.phase = 0.0001;
        blink.timer = 2.4 + Math.random() * 3.4;
      }
    } else {
      blink.phase += dt / blink.duration;
      if (blink.phase >= 1) {
        blink.phase = 0;
        blinkMul = 1.0;
      } else {
        const s = Math.sin(blink.phase * Math.PI);
        blinkMul = 1.0 - s * 0.97;
      }
    }
  }

  // 3. Expression smoothing
  const lerpK = 1 - Math.exp(-dt * 9.0);
  for (const k of Object.keys(exprTarget)) {
    exprCurrent[k] += (exprTarget[k] - exprCurrent[k]) * lerpK;
  }

  // 4. PC Mouse / Mobile Touch gaze tracking
  if (state.lastInputType === 'touch' && !state.isTouchActive && now - state.lastTouchEnd > 1400) {
    const returnK = 1 - Math.exp(-dt * 2.2);
    state.lookNorm.x += (0 - state.lookNorm.x) * returnK;
    state.lookNorm.y += (0 - state.lookNorm.y) * returnK;
  }

  const trackActive = state.trackMouse && now > state.manualOverrideUntil;
  const targetAx = trackActive ? state.lookNorm.x * 22 : 0;
  const targetAy = trackActive ? state.lookNorm.y * 16 : 0;
  const targetBx = trackActive ? state.lookNorm.x * 8 : 0;
  const targetEx = trackActive ? state.lookNorm.x * 0.95 : 0;
  const targetEy = trackActive ? state.lookNorm.y * 0.80 : 0;

  const tk = 1 - Math.exp(-dt * (state.isTouchActive ? 13.0 : 8.5));
  smoothTrack.ax += (targetAx - smoothTrack.ax) * tk;
  smoothTrack.ay += (targetAy - smoothTrack.ay) * tk;
  smoothTrack.bx += (targetBx - smoothTrack.bx) * tk;
  smoothTrack.ex += (targetEx - smoothTrack.ex) * tk;
  smoothTrack.ey += (targetEy - smoothTrack.ey) * tk;

  // 5. Motion presets
  let mAx = 0, mAy = 0, mAz = 0, mBx = 0, mBz = 0, mWind = 0;
  if (state.activeMotion) {
    const mt = t - state.motionStartTime;
    if (state.activeMotion === 'nod') {
      mAy = Math.sin(mt * 5.0) * 15;
      mAx = Math.sin(mt * 1.4) * 4;
    } else if (state.activeMotion === 'tilt') {
      mAz = Math.sin(mt * 2.1) * 15;
      mAx = Math.sin(mt * 2.1) * 7;
      mBz = Math.sin(mt * 2.1) * 3.5;
    } else if (state.activeMotion === 'breeze') {
      mWind = 0.72;
      mAz = Math.sin(mt * 1.8) * 4.5;
      mBz = Math.sin(mt * 1.3) * 2.5;
    } else if (state.activeMotion === 'sway') {
      mBx = Math.sin(mt * 2.0) * 15;
      mBz = Math.sin(mt * 2.0) * 6.5;
      mAz = -Math.sin(mt * 2.0 - 0.5) * 9;
      mAx = Math.sin(mt * 2.0) * 8;
    } else if (state.activeMotion === 'bounce') {
      mAz = Math.sin(mt * 4.4) * 7;
      mAy = -Math.abs(Math.sin(mt * 4.4)) * 9;
      if (Math.floor(mt * 2.1) !== Math.floor((mt - dt) * 2.1)) {
        engine.triggerBounce(1.1);
      }
    }
  }

  // Combine into engine.params
  const p = engine.params;
  p.angleX = Math.max(-30, Math.min(30, baseParams.angleX + smoothTrack.ax + mAx));
  p.angleY = Math.max(-30, Math.min(30, baseParams.angleY + smoothTrack.ay + mAy));
  p.angleZ = Math.max(-30, Math.min(30, baseParams.angleZ + exprCurrent.angleZ + mAz));
  p.eyeL = Math.max(0, Math.min(1, exprCurrent.eyeL * blinkMul));
  p.eyeR = Math.max(0, Math.min(1, exprCurrent.eyeR * blinkMul));
  p.eyeSmileL = exprCurrent.eyeSmileL;
  p.eyeSmileR = exprCurrent.eyeSmileR;
  p.eyeballX = Math.max(-1, Math.min(1, baseParams.eyeballX + smoothTrack.ex));
  p.eyeballY = Math.max(-1, Math.min(1, baseParams.eyeballY + smoothTrack.ey));
  p.browY = Math.max(-1, Math.min(1, exprCurrent.browY));
  p.mouthY = Math.max(0, Math.min(1, exprCurrent.mouthY));
  p.cheek = Math.max(0, Math.min(1, exprCurrent.cheek));
  p.bodyX = Math.max(-30, Math.min(30, baseParams.bodyX + smoothTrack.bx + mBx));
  p.bodyZ = Math.max(-20, Math.min(20, baseParams.bodyZ + mBz));
  p.breath = breathVal;
  p.wind = Math.min(1, baseParams.wind + mWind);
  p.physicsGain = baseParams.physicsGain;

  engine.render(dt, state.physics);
  syncSlidersFromEngine();

  requestAnimationFrame(tick);
}

loadDefaultCharacter().then(() => {
  requestAnimationFrame(tick);
});
