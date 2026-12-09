// WebGL2 2D Mesh Rigging Engine v2
// - Tight-cropped texture support (bbox -> UV 0..1)
// - Hardware Stencil Buffer clipping (Sclera -> Iris + Highlights)
// - Hierarchical FK Skeleton (Pelvis -> Torso -> Neck -> Head, Shoulder -> Elbow -> Wrist)
// - Multi-layer 2.5D Parallax & 2nd-order Spring-Damper Physics

const VS_SRC = `#version 300 es
precision highp float;
in vec2 a_pos;
in vec2 a_uv;
uniform vec2 u_canvasSize;
uniform vec2 u_artSize;
uniform vec2 u_pan;
uniform float u_zoom;
out vec2 v_uv;
void main() {
  float scaleX = u_canvasSize.x / u_artSize.x;
  float scaleY = u_canvasSize.y / u_artSize.y;
  float fit = min(scaleX, scaleY) * 0.92 * u_zoom;

  vec2 px = (a_pos - vec2(0.5)) * u_artSize * fit + u_pan;
  vec2 ndc = (px / (u_canvasSize * 0.5));
  ndc.y = -ndc.y;

  gl_Position = vec4(ndc, 0.0, 1.0);
  v_uv = a_uv;
}
`;

const FS_SRC = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
uniform float u_opacity;
uniform float u_cheek;
uniform int u_isFaceLayer;
uniform vec4 u_bbox; // (u0, v0, u1, v1) in artboard space
out vec4 outColor;

void main() {
  vec4 tex = texture(u_tex, v_uv);
  if (tex.a < 0.015) discard;

  if (u_isFaceLayer == 1 && u_cheek > 0.01) {
    // Reconstruct artboard normalized coordinate from local texture UV
    vec2 artUV = mix(u_bbox.xy, u_bbox.zw, v_uv);
    vec2 leftCheek  = (artUV - vec2(0.458, 0.171)) / vec2(0.026, 0.012);
    vec2 rightCheek = (artUV - vec2(0.552, 0.171)) / vec2(0.026, 0.012);
    float dL = exp(-dot(leftCheek, leftCheek) * 1.45);
    float dR = exp(-dot(rightCheek, rightCheek) * 1.45);
    float blush = clamp(dL + dR, 0.0, 1.0) * u_cheek * 0.45;
    vec3 blushColor = vec3(1.0, 0.44, 0.56);
    tex.rgb = mix(tex.rgb, blushColor, blush);
  }

  outColor = vec4(tex.rgb, tex.a * u_opacity);
}
`;

const WIRE_VS_SRC = `#version 300 es
precision highp float;
in vec2 a_pos;
uniform vec2 u_canvasSize;
uniform vec2 u_artSize;
uniform vec2 u_pan;
uniform float u_zoom;
void main() {
  float scaleX = u_canvasSize.x / u_artSize.x;
  float scaleY = u_canvasSize.y / u_artSize.y;
  float fit = min(scaleX, scaleY) * 0.92 * u_zoom;
  vec2 px = (a_pos - vec2(0.5)) * u_artSize * fit + u_pan;
  vec2 ndc = (px / (u_canvasSize * 0.5));
  ndc.y = -ndc.y;
  gl_Position = vec4(ndc, 0.0, 1.0);
}
`;

const WIRE_FS_SRC = `#version 300 es
precision highp float;
uniform vec4 u_color;
out vec4 outColor;
void main() {
  outColor = u_color;
}
`;

function compileShader(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const err = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error('Shader compile error: ' + err);
  }
  return s;
}

function createProgram(gl, vsSrc, fsSrc) {
  const p = gl.createProgram();
  gl.attachShader(p, compileShader(gl, gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(p, compileShader(gl, gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error('Program link error: ' + gl.getProgramInfoLog(p));
  }
  return p;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Rotate point (u, v) around pivot (px, py) by angle rad (aspect-corrected)
function rotateAround(u, v, px, py, rad, aspect) {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const dx = (u - px) * aspect;
  const dy = v - py;
  return [
    px + (dx * c - dy * s) / aspect,
    py + (dx * s + dy * c),
  ];
}

// Create crisp thumbnail from cropped or full image
function createThumbnail(img, bbox, isCroppedTexture) {
  const thumbSize = 80;
  const tc = document.createElement('canvas');
  tc.width = thumbSize;
  tc.height = thumbSize;
  const tctx = tc.getContext('2d');
  const sx = isCroppedTexture ? 0 : bbox.u0 * img.width;
  const sy = isCroppedTexture ? 0 : bbox.v0 * img.height;
  const sw = isCroppedTexture ? img.width : Math.max(1, (bbox.u1 - bbox.u0) * img.width);
  const sh = isCroppedTexture ? img.height : Math.max(1, (bbox.v1 - bbox.v0) * img.height);
  const fit = Math.min(thumbSize / sw, thumbSize / sh) * 0.88;
  const dw = sw * fit;
  const dh = sh * fit;
  tctx.drawImage(img, sx, sy, sw, sh, (thumbSize - dw) / 2, (thumbSize - dh) / 2, dw, dh);
  return tc.toDataURL('image/png');
}

// Scan non-transparent bounding box for custom full-canvas uploaded PNGs
function scanAlphaBBox(img) {
  const maxScan = 512;
  const scale = Math.min(1, maxScan / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  let minX = w, minY = h, maxX = 0, maxY = 0, found = false;
  for (let y = 0; y < h; y++) {
    const rowOff = y * w * 4;
    for (let x = 0; x < w; x++) {
      if (data[rowOff + x * 4 + 3] > 6) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        found = true;
      }
    }
  }
  if (!found) return { u0: 0, v0: 0, u1: 1, v1: 1 };
  const pad = 0.01;
  return {
    u0: clamp(minX / w - pad, 0, 1),
    v0: clamp(minY / h - pad, 0, 1),
    u1: clamp((maxX + 1) / w + pad, 0, 1),
    v1: clamp((maxY + 1) / h + pad, 0, 1),
  };
}

class Spring1D {
  constructor(stiffness = 110, damping = 11) {
    this.x = 0;
    this.v = 0;
    this.stiffness = stiffness;
    this.damping = damping;
  }
  step(target, impulse, dt) {
    const f = (target - this.x) * this.stiffness - this.v * this.damping + impulse;
    this.v += f * dt;
    this.x += this.v * dt;
    this.x = clamp(this.x, -2.5, 2.5);
    return this.x;
  }
}

export class WebGLRigEngine {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      stencil: true,
      premultipliedAlpha: false,
    });
    if (!gl) {
      throw new Error('WebGL2를 지원하지 않는 브라우저입니다.');
    }
    this.gl = gl;

    this.artWidth = 1662;
    this.artHeight = 2496;
    this.zoom = 1.0;
    this.pan = { x: 0, y: 0 };
    this.showMesh = false;
    this.selectedLayerId = null;

    this.layers = [];

    this.params = {
      angleX: 0,
      angleY: 0,
      angleZ: 0,
      eyeL: 1,
      eyeR: 1,
      eyeSmileL: 0,
      eyeSmileR: 0,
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

    // Multi-chain springs for hair, eye highlights, arms, skirt, ribbon, bounce
    this.springs = {
      frontHairX: new Spring1D(135, 11.5),
      frontHairY: new Spring1D(150, 12.5),
      sideHairX:  new Spring1D(105, 9.2),
      backHairX:  new Spring1D(72,  7.2),
      eyeHlX:     new Spring1D(210, 11.0),
      eyeHlY:     new Spring1D(210, 11.0),
      skirtX:     new Spring1D(68,  7.0),
      ribbonX:    new Spring1D(62,  6.5),
      armUpper:   new Spring1D(90,  9.5),
      armForearm: new Spring1D(75,  8.0),
      bounceY:    new Spring1D(185, 12.0),
    };

    this.prevAngleX = 0;
    this.prevAngleY = 0;
    this.prevBodyX = 0;
    this.prevEyeX = 0;
    this.prevEyeY = 0;
    this.time = 0;

    this.prog = createProgram(gl, VS_SRC, FS_SRC);
    this.wireProg = createProgram(gl, WIRE_VS_SRC, WIRE_FS_SRC);

    this.loc = {
      pos: gl.getAttribLocation(this.prog, 'a_pos'),
      uv: gl.getAttribLocation(this.prog, 'a_uv'),
      canvasSize: gl.getUniformLocation(this.prog, 'u_canvasSize'),
      artSize: gl.getUniformLocation(this.prog, 'u_artSize'),
      pan: gl.getUniformLocation(this.prog, 'u_pan'),
      zoom: gl.getUniformLocation(this.prog, 'u_zoom'),
      tex: gl.getUniformLocation(this.prog, 'u_tex'),
      opacity: gl.getUniformLocation(this.prog, 'u_opacity'),
      cheek: gl.getUniformLocation(this.prog, 'u_cheek'),
      isFaceLayer: gl.getUniformLocation(this.prog, 'u_isFaceLayer'),
      bbox: gl.getUniformLocation(this.prog, 'u_bbox'),
    };

    this.wireLoc = {
      pos: gl.getAttribLocation(this.wireProg, 'a_pos'),
      canvasSize: gl.getUniformLocation(this.wireProg, 'u_canvasSize'),
      artSize: gl.getUniformLocation(this.wireProg, 'u_artSize'),
      pan: gl.getUniformLocation(this.wireProg, 'u_pan'),
      zoom: gl.getUniformLocation(this.wireProg, 'u_zoom'),
      color: gl.getUniformLocation(this.wireProg, 'u_color'),
    };

    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(
      gl.SRC_ALPHA,
      gl.ONE_MINUS_SRC_ALPHA,
      gl.ONE,
      gl.ONE_MINUS_SRC_ALPHA
    );
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.gl.viewport(0, 0, w, h);
    }
  }

  triggerBounce(strength = 1.0) {
    this.springs.bounceY.v -= 2.1 * strength;
    this.springs.frontHairY.v += 1.5 * strength;
    this.springs.sideHairX.v += (Math.random() - 0.5) * 2.2 * strength;
    this.springs.skirtX.v += (Math.random() - 0.5) * 2.6 * strength;
    this.springs.armUpper.v += 1.4 * strength;
    this.springs.armForearm.v += 2.0 * strength;
    this.springs.eyeHlY.v += 2.0 * strength;
  }

  async addLayerFromImage(img, meta) {
    const gl = this.gl;
    const isCropped = Boolean(meta.bbox);
    if (!isCropped && this.layers.length === 0) {
      this.artWidth = img.width;
      this.artHeight = img.height;
    }

    const bbox = isCropped ? meta.bbox : scanAlphaBBox(img);
    const thumbUrl = createThumbnail(img, bbox, isCropped);

    // Grid resolution tailored to part role
    const role = meta.role || 'custom';
    let cols = 16, rows = 18;
    if (role === 'clothing_dress' || role === 'clothing_apron' || role === 'body_torso') {
      cols = 22; rows = 28;
    } else if (role.startsWith('head_hair') || role === 'face_base') {
      cols = 20; rows = 22;
    } else if (role.startsWith('eye_') || role === 'eyebrow' || role === 'mouth') {
      cols = 22; rows = 10; // extra horizontal density so left/right split cleanly
    } else if (role.startsWith('arm_') || role.startsWith('leg_')) {
      cols = 22; rows = 16;
    }

    const vertCount = (cols + 1) * (rows + 1);
    const basePos = new Float32Array(vertCount * 2);
    const curPos = new Float32Array(vertCount * 2);
    const uvs = new Float32Array(vertCount * 2);

    let idx = 0;
    for (let r = 0; r <= rows; r++) {
      const ty = r / rows;
      const v = bbox.v0 + (bbox.v1 - bbox.v0) * ty;
      for (let c = 0; c <= cols; c++) {
        const tx = c / cols;
        const u = bbox.u0 + (bbox.u1 - bbox.u0) * tx;
        basePos[idx] = u;
        basePos[idx + 1] = v;
        curPos[idx] = u;
        curPos[idx + 1] = v;
        uvs[idx] = isCropped ? tx : u;
        uvs[idx + 1] = isCropped ? ty : v;
        idx += 2;
      }
    }

    const indices = new Uint16Array(cols * rows * 6);
    const wireIndices = new Uint16Array(cols * rows * 6);
    let ii = 0, wi = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = r * (cols + 1) + c;
        const b = a + 1;
        const d = a + (cols + 1);
        const e = d + 1;
        indices[ii++] = a; indices[ii++] = b; indices[ii++] = d;
        indices[ii++] = b; indices[ii++] = e; indices[ii++] = d;

        wireIndices[wi++] = a; wireIndices[wi++] = b;
        wireIndices[wi++] = a; wireIndices[wi++] = d;
        wireIndices[wi++] = b; wireIndices[wi++] = d;
      }
    }

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, curPos, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(this.loc.pos);
    gl.vertexAttribPointer(this.loc.pos, 2, gl.FLOAT, false, 0, 0);

    const uvBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(this.loc.uv);
    gl.vertexAttribPointer(this.loc.uv, 2, gl.FLOAT, false, 0, 0);

    const idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

    const wireVao = gl.createVertexArray();
    gl.bindVertexArray(wireVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.enableVertexAttribArray(this.wireLoc.pos);
    gl.vertexAttribPointer(this.wireLoc.pos, 2, gl.FLOAT, false, 0, 0);
    const wireIdxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wireIdxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, wireIndices, gl.STATIC_DRAW);

    gl.bindVertexArray(null);

    const layer = {
      id: meta.id || ('layer_' + Math.random().toString(36).slice(2, 9)),
      name: meta.name || 'Layer',
      role,
      z: meta.z ?? 50,
      depth: meta.depth ?? 0.0,
      physics: meta.physics ?? 0.5,
      visible: meta.visible ?? true,
      opacity: meta.opacity ?? 1.0,
      isCropped,
      bbox,
      thumbUrl,
      basePos,
      curPos,
      vertCount,
      indexCount: indices.length,
      wireCount: wireIndices.length,
      tex,
      vao,
      wireVao,
      posBuf,
      uvBuf,
      idxBuf,
      wireIdxBuf,
    };

    this.layers.push(layer);
    return layer;
  }

  removeLayer(id) {
    const idx = this.layers.findIndex((l) => l.id === id);
    if (idx === -1) return;
    const [layer] = this.layers.splice(idx, 1);
    const gl = this.gl;
    gl.deleteTexture(layer.tex);
    gl.deleteBuffer(layer.posBuf);
    gl.deleteBuffer(layer.uvBuf);
    gl.deleteBuffer(layer.idxBuf);
    gl.deleteBuffer(layer.wireIdxBuf);
    gl.deleteVertexArray(layer.vao);
    gl.deleteVertexArray(layer.wireVao);
  }

  clearLayers() {
    while (this.layers.length > 0) {
      this.removeLayer(this.layers[0].id);
    }
  }

  updatePhysics(dt, physicsEnabled) {
    this.time += dt;
    const p = this.params;
    const gain = physicsEnabled ? p.physicsGain : 0;

    const invDt = 1 / Math.max(dt, 0.008);
    const dAngleX = (p.angleX - this.prevAngleX) * invDt;
    const dAngleY = (p.angleY - this.prevAngleY) * invDt;
    const dBodyX  = (p.bodyX  - this.prevBodyX)  * invDt;
    const dEyeX   = (p.eyeballX - this.prevEyeX) * invDt;
    const dEyeY   = (p.eyeballY - this.prevEyeY) * invDt;

    this.prevAngleX = p.angleX;
    this.prevAngleY = p.angleY;
    this.prevBodyX  = p.bodyX;
    this.prevEyeX   = p.eyeballX;
    this.prevEyeY   = p.eyeballY;

    const windSway =
      Math.sin(this.time * 2.1) * p.wind * 0.42 +
      Math.sin(this.time * 3.5) * p.wind * 0.16;

    const impHeadX = (-dAngleX * 0.036 - dBodyX * 0.028) * gain;
    const impHeadY = (-dAngleY * 0.030) * gain;
    const impSkirt = (-dBodyX * 0.042 - dAngleX * 0.012) * gain;

    this.springs.frontHairX.step((p.angleZ * 0.014 + windSway) * gain, impHeadX * 0.9, dt);
    this.springs.frontHairY.step(0, impHeadY, dt);
    this.springs.sideHairX.step((p.angleZ * 0.020 + p.bodyZ * 0.012 + windSway * 1.15) * gain, impHeadX * 1.15, dt);
    this.springs.backHairX.step((p.angleZ * 0.022 + p.bodyZ * 0.016 + windSway * 1.25) * gain, impHeadX * 1.25, dt);

    // Subtle sparkly jiggle on eye highlights
    this.springs.eyeHlX.step(0, (-dEyeX * 0.25 - dAngleX * 0.015) * gain, dt);
    this.springs.eyeHlY.step(0, (-dEyeY * 0.25 - dAngleY * 0.015) * gain, dt);

    this.springs.skirtX.step((p.bodyZ * 0.022 + windSway * 1.3) * gain, impSkirt, dt);
    this.springs.ribbonX.step((p.bodyZ * 0.025 + windSway * 1.4) * gain, impSkirt * 1.2, dt);

    this.springs.armUpper.step((p.bodyZ * 0.012) * gain, (-dBodyX * 0.025) * gain, dt);
    this.springs.armForearm.step((p.bodyZ * 0.018) * gain, (-dBodyX * 0.040) * gain, dt);
    this.springs.bounceY.step(0, 0, dt);
  }

  // Compute FK Skeleton joint positions for the current frame
  computeSkeleton(physicsEnabled) {
    const p = this.params;
    const aspect = this.artWidth / this.artHeight;
    const breathAmt = p.breath - 0.5;
    const bodyX = p.bodyX / 30.0;
    const bodyZRad = (p.bodyZ * Math.PI) / 180.0;
    const bounceY = this.springs.bounceY.x * 0.014;
    const gain = physicsEnabled ? p.physicsGain : 0;
    const t = this.time;

    // Rest-pose anatomical joints (calibrated from 1662x2496 measured parts)
    const foot = [0.505, 0.975];
    const pelvis = [0.505, 0.540];
    const shoulderL0 = [0.392, 0.258];
    const shoulderR0 = [0.618, 0.258];
    const elbowL0 = [0.324, 0.366];
    const elbowR0 = [0.686, 0.366];
    const wristL0 = [0.228, 0.468];
    const wristR0 = [0.782, 0.468];

    // Arm swing angles (radians): breathing + spring + gentle idle wave
    const idleArm = Math.sin(t * 1.55) * 0.024 * gain;
    const breathArm = breathAmt * 0.032;
    const springArmU = this.springs.armUpper.x * 0.045;
    const springArmF = this.springs.armForearm.x * 0.065;

    const upperRotL =  breathArm + idleArm + springArmU;
    const upperRotR = -breathArm - idleArm + springArmU;
    const foreRotL  =  breathArm * 0.8 + Math.sin(t * 1.55 - 0.6) * 0.028 * gain + springArmF;
    const foreRotR  = -breathArm * 0.8 - Math.sin(t * 1.55 - 0.6) * 0.028 * gain + springArmF;
    const handRotL  =  foreRotL * 0.6;
    const handRotR  =  foreRotR * 0.6;

    // Forward Kinematics for Left Arm
    const elbowL1 = rotateAround(elbowL0[0], elbowL0[1], shoulderL0[0], shoulderL0[1], upperRotL, aspect);
    const wristLAfterU = rotateAround(wristL0[0], wristL0[1], shoulderL0[0], shoulderL0[1], upperRotL, aspect);
    const wristL1 = rotateAround(wristLAfterU[0], wristLAfterU[1], elbowL1[0], elbowL1[1], foreRotL, aspect);

    // Forward Kinematics for Right Arm
    const elbowR1 = rotateAround(elbowR0[0], elbowR0[1], shoulderR0[0], shoulderR0[1], upperRotR, aspect);
    const wristRAfterU = rotateAround(wristR0[0], wristR0[1], shoulderR0[0], shoulderR0[1], upperRotR, aspect);
    const wristR1 = rotateAround(wristRAfterU[0], wristRAfterU[1], elbowR1[0], elbowR1[1], foreRotR, aspect);

    return {
      aspect,
      breathAmt,
      bodyX,
      bodyZRad,
      bounceY,
      foot,
      pelvis,
      shoulderL0, shoulderR0,
      elbowL0, elbowR0,
      elbowL1, elbowR1,
      wristL0, wristR0,
      wristL1, wristR1,
      upperRotL, upperRotR,
      foreRotL, foreRotR,
      handRotL, handRotR,
    };
  }

  deformLayer(layer, skel, physicsEnabled) {
    const p = this.params;
    const base = layer.basePos;
    const cur = layer.curPos;
    const n = layer.vertCount;
    const role = layer.role;

    const aspect = skel.aspect;
    const angX = p.angleX / 30.0; // -1 .. 1
    const angY = p.angleY / 30.0; // -1 .. 1
    const angZRad = (p.angleZ * Math.PI) / 180.0;
    const depth = layer.depth;
    const t = this.time;
    const physScale = (physicsEnabled ? p.physicsGain : 0) * layer.physics;
    const wind = p.wind * (physicsEnabled ? p.physicsGain : 0);

    // Head anchors
    const headCenterX = 0.505;
    const headCenterY = 0.145;
    const neckPivotX  = 0.505;
    const neckPivotY  = 0.215;

    // Eye centers (measured from 3_1.png)
    const eyeCenterY = 0.1515;
    const eyeLX = 0.467;
    const eyeRX = 0.543;

    const isHeadPart =
      role === 'head_hair_back' ||
      role === 'head_hair_side' ||
      role === 'head_hair_front' ||
      role === 'head_accessory' ||
      role === 'head_ears' ||
      role === 'face_base' ||
      role === 'eye_sclera' ||
      role === 'eye_iris' ||
      role === 'eye_highlight' ||
      role === 'eye_lash_lower' ||
      role === 'eye_lash_upper' ||
      role === 'eyebrow' ||
      role === 'nose' ||
      role === 'mouth';

    const fhX = this.springs.frontHairX.x * physScale;
    const fhY = this.springs.frontHairY.x * physScale;
    const shX = this.springs.sideHairX.x  * physScale;
    const bhX = this.springs.backHairX.x  * physScale;
    const skX = this.springs.skirtX.x     * physScale;
    const rbX = this.springs.ribbonX.x    * physScale;

    for (let i = 0; i < n; i++) {
      const idx = i * 2;
      const u0 = base[idx];
      const v0 = base[idx + 1];
      let u = u0;
      let v = v0;

      // =====================================================
      // 1. Facial Rigging (Eyes, Brows, Mouth)
      // =====================================================
      const isLeft = u0 < 0.505;
      const eyeOpen = isLeft ? p.eyeL : p.eyeR;
      const eyeSmile = isLeft ? p.eyeSmileL : p.eyeSmileR;
      const eyeCX = isLeft ? eyeLX : eyeRX;

      if (role === 'eye_sclera') {
        // Compress vertically toward eye center when blinking/winking
        // (This also drives the hardware Stencil Clipping Mask!)
        const closed = 1.0 - eyeOpen;
        const scaleY = Math.max(0.001, eyeOpen);
        v = eyeCenterY + (v0 - eyeCenterY) * scaleY + closed * 0.0015;
      } else if (role === 'eye_iris') {
        // Smooth gaze tracking inside sclera clip mask
        u += p.eyeballX * 0.0105;
        v += p.eyeballY * 0.0068;
        v += (1.0 - eyeOpen) * 0.0025;
      } else if (role === 'eye_highlight') {
        // Follows iris + sparkly secondary spring jiggle!
        u += p.eyeballX * 0.0115 + this.springs.eyeHlX.x * 0.0022 * physScale;
        v += p.eyeballY * 0.0074 + this.springs.eyeHlY.x * 0.0018 * physScale;
        v += (1.0 - eyeOpen) * 0.0025;
      } else if (role === 'eye_lash_upper') {
        // Upper lash smoothly forms either a cheerful '^' smile arc (eyeSmile > 0)
        // or a gentle closed eyelid curve on normal blink/sleepy
        const closed = 1.0 - eyeOpen;
        const dx = clamp((u0 - eyeCX) / 0.032, -1.2, 1.2);
        const normalCloseY = eyeCenterY + (v0 - eyeCenterY) * (0.28 + 0.72 * eyeOpen) + (1.0 - dx * dx) * closed * 0.0055;
        // Cheerful '^' arc: center lifts up (-), corners dip slightly (+)
        const smileCenterY = eyeCenterY - 0.003;
        const smileArcY = smileCenterY + (v0 - eyeCenterY) * 0.42 - (1.0 - dx * dx) * 0.0065 + (dx * dx) * 0.0035;
        const smileBlend = eyeSmile * closed;
        v = normalCloseY * (1.0 - smileBlend) + smileArcY * smileBlend;
      } else if (role === 'eye_lash_lower') {
        // Lower lash lifts gently on blink/smile
        const closed = 1.0 - eyeOpen;
        v -= closed * 0.0035;
      } else if (role === 'eyebrow') {
        // BrowY moves brows up/down with subtle emotional tilt
        const dx = (u0 - eyeCX) * (isLeft ? 1 : -1);
        v -= p.browY * 0.0085;
        v += dx * p.browY * 0.05;
      } else if (role === 'mouth') {
        // Cute curved smile arc: corners lift (-), center dips slightly (+)
        const dx = clamp((u0 - 0.505) / 0.014, -1.5, 1.5);
        const cornerLift = -dx * dx * p.mouthY * 0.0026;
        const centerDip = (1.0 - Math.min(1, dx * dx)) * p.mouthY * 0.0018;
        v += cornerLift + centerDip;
        u = 0.505 + (u0 - 0.505) * (1.0 + p.mouthY * 0.18);
      }

      // =====================================================
      // 2. 3-Layer Hair Physics (Back / Side / Front / Headband)
      // =====================================================
      if (role === 'head_hair_front') {
        const fall = smoothstep(0.055, 0.175, v0);
        const wave = Math.sin(t * 2.7 + u0 * 16.0) * wind * 0.0055;
        u += (fhX * 0.022 + wave) * fall;
        v += fhY * 0.009 * fall;
      } else if (role === 'head_hair_side') {
        const fall = smoothstep(0.070, 0.235, v0);
        const wave = Math.sin(t * 2.4 + u0 * 13.0 + 0.7) * wind * 0.007;
        u += (shX * 0.028 + wave) * fall;
        v += fhY * 0.011 * fall;
      } else if (role === 'head_hair_back') {
        const fall = smoothstep(0.060, 0.235, v0);
        const wave = Math.sin(t * 2.0 + u0 * 9.0 + 1.5) * wind * 0.008;
        u += (bhX * 0.032 + wave) * fall;
        v += fhY * 0.010 * fall;
      } else if (role === 'head_accessory') {
        const tip = smoothstep(0.035, 0.120, v0);
        u += fhX * 0.007 * tip;
        v += fhY * 0.005;
      }

      // =====================================================
      // 3. True 3D Z-Axis Head Rotation (Yaw, Pitch, Roll + Perspective)
      // =====================================================
      let headW = 0.0;
      if (isHeadPart) {
        headW = 1.0;
      } else if (role === 'neck') {
        // Neck top follows head smoothly, bottom stays anchored to collarbones
        headW = 1.0 - smoothstep(0.198, 0.252, v0);
      }

      if (headW > 0.0001) {
        const yawRad   = (p.angleX * Math.PI) / 180.0 * 0.85;
        const pitchRad = -(p.angleY * Math.PI) / 180.0 * 0.72;
        const cosYaw = Math.cos(yawRad), sinYaw = Math.sin(yawRad);
        const cosPit = Math.cos(pitchRad), sinPit = Math.sin(pitchRad);

        // Local 3D coordinates relative to head center (aspect-corrected)
        const x = (u - headCenterX) * aspect;
        const y = v - headCenterY;
        let z = depth * 0.068;

        // 3D skull/face dome curvature so face & hair wrap organically without floating
        if (role === 'face_base') {
          const r2 = (x / 0.068) * (x / 0.068) + (y / 0.082) * (y / 0.082);
          z += Math.max(0, 1.0 - r2) * 0.026;
        } else if (role === 'head_hair_front' || role === 'head_hair_side') {
          const rx = x / 0.082;
          z -= Math.min(1.0, rx * rx) * 0.018;
        } else if (role === 'head_accessory') {
          // Headband wraps over the crown from front-top toward ears
          const rx = x / 0.085;
          z -= Math.min(1.0, rx * rx) * 0.016;
        }

        // 3D Yaw (around Y axis)
        const x1 =  x * cosYaw + z * sinYaw;
        const z1 = -x * sinYaw + z * cosYaw;

        // 3D Pitch (around X axis)
        const y2 =  y * cosPit - z1 * sinPit;
        const z2 =  y * sinPit + z1 * cosPit;

        // Gentle 3D perspective projection
        const focal = 1.45;
        const persp = focal / (focal - z2);

        let hu = headCenterX + (x1 * persp) / aspect;
        let hv = headCenterY + y2 * persp;

        // 3D Roll (around neck pivot)
        [hu, hv] = rotateAround(hu, hv, neckPivotX, neckPivotY, angZRad, aspect);

        u = u + (hu - u) * headW;
        v = v + (hv - v) * headW;
      }

      // =====================================================
      // 4. Articulated 3-Segment Arms (FK Shoulder -> Elbow -> Wrist)
      // =====================================================
      if (role === 'arm_upper') {
        const sh = isLeft ? skel.shoulderL0 : skel.shoulderR0;
        const rot = isLeft ? skel.upperRotL : skel.upperRotR;
        [u, v] = rotateAround(u, v, sh[0], sh[1], rot, aspect);
      } else if (role === 'arm_forearm') {
        const sh = isLeft ? skel.shoulderL0 : skel.shoulderR0;
        const el = isLeft ? skel.elbowL1 : skel.elbowR1;
        const uRot = isLeft ? skel.upperRotL : skel.upperRotR;
        const fRot = isLeft ? skel.foreRotL : skel.foreRotR;
        [u, v] = rotateAround(u, v, sh[0], sh[1], uRot, aspect);
        [u, v] = rotateAround(u, v, el[0], el[1], fRot, aspect);
      } else if (role === 'arm_hand') {
        const sh = isLeft ? skel.shoulderL0 : skel.shoulderR0;
        const el = isLeft ? skel.elbowL1 : skel.elbowR1;
        const wr = isLeft ? skel.wristL1 : skel.wristR1;
        const uRot = isLeft ? skel.upperRotL : skel.upperRotR;
        const fRot = isLeft ? skel.foreRotL : skel.foreRotR;
        const hRot = isLeft ? skel.handRotL : skel.handRotR;
        [u, v] = rotateAround(u, v, sh[0], sh[1], uRot, aspect);
        [u, v] = rotateAround(u, v, el[0], el[1], fRot, aspect);
        [u, v] = rotateAround(u, v, wr[0], wr[1], hRot, aspect);
      }

      // =====================================================
      // 5. Breathing (Chest Expansion + Subtle Upper Body Lift)
      // =====================================================
      const isLeg = role === 'leg_thigh' || role === 'leg_calf' || role === 'leg_foot';
      if (!isLeg) {
        const chestMask = Math.exp(-Math.pow((v0 - 0.31) / 0.10, 2));
        const upperMask = 1.0 - smoothstep(0.35, 0.56, v0);
        v -= skel.breathAmt * 0.0065 * upperMask;
        u += (u0 - 0.505) * skel.breathAmt * 0.014 * chestMask;
      }

      // =====================================================
      // 6. Skirt, Apron & Back Ribbon Physics
      // =====================================================
      if (role === 'clothing_dress' || role === 'clothing_apron') {
        const skirtFall = smoothstep(0.39, 0.67, v0);
        if (skirtFall > 0.001) {
          const flutter = Math.sin(t * 2.6 + u0 * 16.0) * (0.0025 + wind * 0.010);
          const flair = (u0 - 0.505) * (Math.abs(skX) * 0.035 + wind * 0.025);
          u += (skX * 0.034 + flutter + flair) * skirtFall;
          v -= Math.abs(skX) * 0.006 * skirtFall;
        }
      } else if (role === 'back_ribbon') {
        const fall = smoothstep(0.38, 0.55, v0);
        const wave = Math.sin(t * 2.2 + u0 * 12.0 + 0.8) * (0.003 + wind * 0.012);
        u += (rbX * 0.038 + wave) * fall;
      }

      // =====================================================
      // 7. Full Body Sway / Tilt / Bounce (Feet Anchored at Floor)
      // =====================================================
      const bodyW = Math.pow(clamp((skel.foot[1] - v0) / skel.foot[1], 0, 1), 1.32);

      // Keep feet planted; shift upper body smoothly (no floating body parallax)
      const bodyDepthFactor = isHeadPart ? 0.003 : 0.005;
      u += (skel.bodyX * 0.024 + skel.bodyX * depth * bodyDepthFactor) * bodyW;

      // Bounce squash & stretch
      v += skel.bounceY * bodyW;
      u += (u0 - 0.505) * (-skel.bounceY * 0.28) * bodyW;

      // Body Z rotation around feet
      if (Math.abs(skel.bodyZRad) > 0.0001) {
        const effRad = skel.bodyZRad * bodyW;
        [u, v] = rotateAround(u, v, skel.foot[0], skel.foot[1], effRad, aspect);
      }

      cur[idx] = u;
      cur[idx + 1] = v;
    }
  }

  render(dt, physicsEnabled) {
    this.resize();
    this.updatePhysics(dt, physicsEnabled);
    const skel = this.computeSkeleton(physicsEnabled);

    const gl = this.gl;
    gl.clearColor(0, 0, 0, 0);
    gl.clearStencil(0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);

    const sorted = [...this.layers].sort((a, b) => a.z - b.z);
    const hasSclera = sorted.some((l) => l.visible && l.role === 'eye_sclera');

    gl.useProgram(this.prog);
    gl.uniform2f(this.loc.canvasSize, this.canvas.width, this.canvas.height);
    gl.uniform2f(this.loc.artSize, this.artWidth, this.artHeight);
    gl.uniform2f(
      this.loc.pan,
      this.pan.x * (window.devicePixelRatio || 1),
      this.pan.y * (window.devicePixelRatio || 1)
    );
    gl.uniform1f(this.loc.zoom, this.zoom);
    gl.uniform1f(this.loc.cheek, this.params.cheek);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(this.loc.tex, 0);

    for (const layer of sorted) {
      if (!layer.visible) continue;
      this.deformLayer(layer, skel, physicsEnabled);

      gl.bindBuffer(gl.ARRAY_BUFFER, layer.posBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, layer.curPos);

      // Hardware Stencil Clipping: Sclera writes mask = 1; Iris & Highlights clip inside it!
      if (layer.role === 'eye_sclera') {
        gl.enable(gl.STENCIL_TEST);
        gl.stencilMask(0xff);
        gl.stencilFunc(gl.ALWAYS, 1, 0xff);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
      } else if (hasSclera && (layer.role === 'eye_iris' || layer.role === 'eye_highlight')) {
        gl.enable(gl.STENCIL_TEST);
        gl.stencilMask(0x00);
        gl.stencilFunc(gl.EQUAL, 1, 0xff);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
      } else {
        gl.disable(gl.STENCIL_TEST);
      }

      // Fade out sclera / iris / highlight / lower lash cleanly when both eyes are closed
      // (and for wink, sclera scaleY=0.001 already hides the closed side via stencil!)
      let effOpacity = layer.opacity;
      const maxEyeOpen = Math.max(this.params.eyeL, this.params.eyeR);
      if (
        layer.role === 'eye_sclera' ||
        layer.role === 'eye_iris' ||
        layer.role === 'eye_highlight' ||
        layer.role === 'eye_lash_lower'
      ) {
        effOpacity *= smoothstep(0.02, 0.12, maxEyeOpen);
      }

      gl.bindVertexArray(layer.vao);
      gl.bindTexture(gl.TEXTURE_2D, layer.tex);
      gl.uniform1f(this.loc.opacity, effOpacity);
      gl.uniform1i(
        this.loc.isFaceLayer,
        layer.role === 'face_base' || layer.role === 'full_body' ? 1 : 0
      );
      gl.uniform4f(
        this.loc.bbox,
        layer.isCropped ? layer.bbox.u0 : 0,
        layer.isCropped ? layer.bbox.v0 : 0,
        layer.isCropped ? layer.bbox.u1 : 1,
        layer.isCropped ? layer.bbox.v1 : 1
      );

      gl.drawElements(gl.TRIANGLES, layer.indexCount, gl.UNSIGNED_SHORT, 0);
    }

    gl.disable(gl.STENCIL_TEST);

    // Optional wireframe overlay
    if (this.showMesh) {
      gl.useProgram(this.wireProg);
      gl.uniform2f(this.wireLoc.canvasSize, this.canvas.width, this.canvas.height);
      gl.uniform2f(this.wireLoc.artSize, this.artWidth, this.artHeight);
      gl.uniform2f(
        this.wireLoc.pan,
        this.pan.x * (window.devicePixelRatio || 1),
        this.pan.y * (window.devicePixelRatio || 1)
      );
      gl.uniform1f(this.wireLoc.zoom, this.zoom);

      for (const layer of sorted) {
        if (!layer.visible) continue;
        const isSel = layer.id === this.selectedLayerId;
        gl.uniform4f(
          this.wireLoc.color,
          isSel ? 0.23 : 0.1,
          isSel ? 0.39 : 0.72,
          isSel ? 0.96 : 0.85,
          isSel ? 0.65 : 0.22
        );
        gl.bindVertexArray(layer.wireVao);
        gl.drawElements(gl.LINES, layer.wireCount, gl.UNSIGNED_SHORT, 0);
      }
    }

    gl.bindVertexArray(null);
  }
}
