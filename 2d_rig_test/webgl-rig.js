// WebGL2 2D Mesh Rigging & 2.5D Parallax Engine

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
  // Fit artboard into viewport keeping aspect ratio
  float scaleX = u_canvasSize.x / u_artSize.x;
  float scaleY = u_canvasSize.y / u_artSize.y;
  float fit = min(scaleX, scaleY) * 0.92 * u_zoom;

  // a_pos is normalized [0..1] in artboard space (0,0 top-left)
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
out vec4 outColor;

void main() {
  vec4 tex = texture(u_tex, v_uv);
  if (tex.a < 0.004) discard;

  // Optional subtle blush glow on face/base body cheeks
  if (u_isFaceLayer == 1 && u_cheek > 0.01) {
    vec2 leftCheek = (v_uv - vec2(0.448, 0.169)) / vec2(0.028, 0.014);
    vec2 rightCheek = (v_uv - vec2(0.552, 0.169)) / vec2(0.028, 0.014);
    float dL = exp(-dot(leftCheek, leftCheek) * 1.4);
    float dR = exp(-dot(rightCheek, rightCheek) * 1.4);
    float blush = clamp(dL + dR, 0.0, 1.0) * u_cheek * 0.42;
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

// Compute non-transparent bounding box & cropped thumbnail using a downscaled canvas
function analyzeImage(img) {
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

  let minX = w, minY = h, maxX = 0, maxY = 0;
  let found = false;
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

  let bbox;
  if (!found) {
    bbox = { u0: 0, v0: 0, u1: 1, v1: 1 };
  } else {
    const pad = 0.015;
    bbox = {
      u0: clamp(minX / w - pad, 0, 1),
      v0: clamp(minY / h - pad, 0, 1),
      u1: clamp((maxX + 1) / w + pad, 0, 1),
      v1: clamp((maxY + 1) / h + pad, 0, 1),
    };
  }

  // Generate crisp cropped thumbnail
  const thumbSize = 80;
  const tc = document.createElement('canvas');
  tc.width = thumbSize;
  tc.height = thumbSize;
  const tctx = tc.getContext('2d');
  const sx = bbox.u0 * img.width;
  const sy = bbox.v0 * img.height;
  const sw = Math.max(1, (bbox.u1 - bbox.u0) * img.width);
  const sh = Math.max(1, (bbox.v1 - bbox.v0) * img.height);
  const fit = Math.min(thumbSize / sw, thumbSize / sh) * 0.9;
  const dw = sw * fit;
  const dh = sh * fit;
  tctx.drawImage(img, sx, sy, sw, sh, (thumbSize - dw) / 2, (thumbSize - dh) / 2, dw, dh);

  return { bbox, thumbUrl: tc.toDataURL('image/png') };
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

    // Rigging parameters
    this.params = {
      angleX: 0,
      angleY: 0,
      angleZ: 0,
      eyeL: 1,
      eyeR: 1,
      eyeballX: 0,
      eyeballY: 0,
      mouthY: 0,
      cheek: 0.15,
      bodyX: 0,
      bodyZ: 0,
      breath: 0.5,
      wind: 0.15,
      physicsGain: 1.0,
    };

    // Springs for lively secondary motion
    this.springs = {
      frontHairX: new Spring1D(125, 10.5),
      frontHairY: new Spring1D(140, 12.0),
      backHairX: new Spring1D(75, 7.5),
      skirtX: new Spring1D(65, 6.8),
      bounceY: new Spring1D(180, 11.5),
      armX: new Spring1D(95, 9.5),
    };

    this.prevAngleX = 0;
    this.prevAngleY = 0;
    this.prevBodyX = 0;
    this.time = 0;

    // Compile programs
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
    this.springs.bounceY.v -= 2.2 * strength;
    this.springs.frontHairY.v += 1.6 * strength;
    this.springs.skirtX.v += (Math.random() - 0.5) * 3.0 * strength;
    this.springs.backHairX.v += (Math.random() - 0.5) * 2.2 * strength;
  }

  async addLayerFromImage(img, meta) {
    const gl = this.gl;
    if (this.layers.length === 0) {
      this.artWidth = img.width;
      this.artHeight = img.height;
    }

    const { bbox, thumbUrl } = analyzeImage(img);

    // Choose grid resolution based on role
    const isFull = meta.role === 'full_body';
    const cols = isFull ? 36 : 24;
    const rows = isFull ? 54 : 28;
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
        uvs[idx] = u;
        uvs[idx + 1] = v;
        idx += 2;
      }
    }

    // Triangle indices
    const indices = new Uint16Array(cols * rows * 6);
    // Wireframe line indices
    const wireIndices = new Uint16Array(cols * rows * 6);
    let ii = 0;
    let wi = 0;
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

    // Create texture
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);

    // Create VAO + Buffers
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

    // Wireframe VAO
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
      role: meta.role || 'custom',
      z: meta.z ?? 50,
      depth: meta.depth ?? 0.0,
      physics: meta.physics ?? 0.5,
      visible: meta.visible ?? true,
      opacity: meta.opacity ?? 1.0,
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

    const dAngleX = (p.angleX - this.prevAngleX) / Math.max(dt, 0.008);
    const dAngleY = (p.angleY - this.prevAngleY) / Math.max(dt, 0.008);
    const dBodyX = (p.bodyX - this.prevBodyX) / Math.max(dt, 0.008);

    this.prevAngleX = p.angleX;
    this.prevAngleY = p.angleY;
    this.prevBodyX = p.bodyX;

    const windSway = Math.sin(this.time * 2.2) * p.wind * 0.45 + Math.sin(this.time * 3.7) * p.wind * 0.18;

    const impHairX = (-dAngleX * 0.045 - dBodyX * 0.035) * gain;
    const impHairY = (-dAngleY * 0.035) * gain;
    const impSkirtX = (-dBodyX * 0.05 - dAngleX * 0.015) * gain;
    const impArmX = (-dBodyX * 0.035) * gain;

    const targetHairX = (p.angleZ * 0.018 + p.bodyZ * 0.012 + windSway) * gain;
    const targetBackHairX = (p.angleZ * 0.022 + p.bodyZ * 0.018 + windSway * 1.15) * gain;
    const targetSkirtX = (p.bodyZ * 0.025 + windSway * 1.35) * gain;

    this.springs.frontHairX.step(targetHairX, impHairX, dt);
    this.springs.frontHairY.step(0, impHairY, dt);
    this.springs.backHairX.step(targetBackHairX, impHairX * 1.15, dt);
    this.springs.skirtX.step(targetSkirtX, impSkirtX, dt);
    this.springs.bounceY.step(0, 0, dt);
    this.springs.armX.step(p.bodyZ * 0.015, impArmX, dt);
  }

  deformLayer(layer, physicsEnabled) {
    const p = this.params;
    const base = layer.basePos;
    const cur = layer.curPos;
    const n = layer.vertCount;

    const aspect = this.artWidth / this.artHeight; // ~0.666
    const angX = p.angleX / 30.0; // -1 .. 1
    const angY = p.angleY / 30.0; // -1 .. 1
    const angZRad = (p.angleZ * Math.PI) / 180.0;
    const bodyX = p.bodyX / 30.0;
    const bodyZRad = (p.bodyZ * Math.PI) / 180.0;
    const breathAmt = p.breath - 0.5; // -0.5 .. +0.5

    const cosHZ = Math.cos(angZRad);
    const sinHZ = Math.sin(angZRad);
    const cosBZ = Math.cos(bodyZRad);
    const sinBZ = Math.sin(bodyZRad);

    // Key anatomical pivots in normalized artboard coordinates (calibrated for 1662x2496 character)
    const neckX = 0.5;
    const neckY = 0.216;
    const headCenterX = 0.5;
    const headCenterY = 0.145;
    const footX = 0.5;
    const footY = 0.975;

    const physScale = (physicsEnabled ? p.physicsGain : 0) * layer.physics;
    const fhX = this.springs.frontHairX.x * physScale;
    const fhY = this.springs.frontHairY.x * physScale;
    const bhX = this.springs.backHairX.x * physScale;
    const skX = this.springs.skirtX.x * physScale;
    const armSway = this.springs.armX.x * (physicsEnabled ? p.physicsGain : 0);
    const bounceY = this.springs.bounceY.x * 0.016;

    const role = layer.role;
    const isHeadOnly =
      role === 'head_hair_back' ||
      role === 'head_hair_front' ||
      role === 'head_accessory' ||
      role === 'face_base' ||
      role === 'eye_l' ||
      role === 'eye_r' ||
      role === 'eyebrow' ||
      role === 'mouth';
    const isFullBody = role === 'full_body';
    const isDress = role === 'clothing_dress';
    const isApron = role === 'clothing_apron';

    const depth = layer.depth;
    const t = this.time;
    const wind = p.wind * (physicsEnabled ? p.physicsGain : 0);

    for (let i = 0; i < n; i++) {
      const idx = i * 2;
      const u0 = base[idx];
      const v0 = base[idx + 1];

      let u = u0;
      let v = v0;

      // 1. Facial micro-deformation (eyes blink, gaze, mouth) on integrated full_body or face_base
      if (isFullBody || role === 'face_base') {
        // Left eye (viewer's left) around (0.459, 0.148)
        const elDx = (u0 - 0.459) / 0.032;
        const elDy = (v0 - 0.148) / 0.020;
        const elR2 = elDx * elDx + elDy * elDy;
        if (elR2 < 2.2) {
          const w = Math.exp(-elR2 * 1.65);
          // Blink vertical pinch
          v += (0.149 - v0) * (1.0 - p.eyeL) * w * 0.88;
          // Gaze shift
          u += p.eyeballX * 0.0055 * w;
          v += p.eyeballY * 0.0035 * w;
        }

        // Right eye (viewer's right) around (0.541, 0.148)
        const erDx = (u0 - 0.541) / 0.032;
        const erDy = (v0 - 0.148) / 0.020;
        const erR2 = erDx * erDx + erDy * erDy;
        if (erR2 < 2.2) {
          const w = Math.exp(-erR2 * 1.65);
          v += (0.149 - v0) * (1.0 - p.eyeR) * w * 0.88;
          u += p.eyeballX * 0.0055 * w;
          v += p.eyeballY * 0.0035 * w;
        }

        // Mouth opening around (0.50, 0.184)
        if (p.mouthY > 0.01) {
          const mDx = (u0 - 0.50) / 0.025;
          const mDy = (v0 - 0.184) / 0.016;
          const mR2 = mDx * mDx + mDy * mDy;
          if (mR2 < 2.0) {
            const mw = Math.exp(-mR2 * 1.8);
            const sign = v0 >= 0.184 ? 1.0 : -0.35;
            v += sign * p.mouthY * 0.0065 * mw;
          }
        }
      }

      // Separate eye/mouth/eyebrow layers (for future multi-part sets)
      if (role === 'eye_l') {
        const cy = (layer.bbox.v0 + layer.bbox.v1) * 0.5;
        v = cy + (v - cy) * Math.max(0.08, p.eyeL);
        u += p.eyeballX * 0.006;
        v += p.eyeballY * 0.004;
      } else if (role === 'eye_r') {
        const cy = (layer.bbox.v0 + layer.bbox.v1) * 0.5;
        v = cy + (v - cy) * Math.max(0.08, p.eyeR);
        u += p.eyeballX * 0.006;
        v += p.eyeballY * 0.004;
      } else if (role === 'mouth') {
        const cy = (layer.bbox.v0 + layer.bbox.v1) * 0.5;
        v = cy + (v - cy) * (0.7 + p.mouthY * 0.7);
      }

      // 2. Hair Secondary Physics (root at top of head v ~ 0.055)
      if (role === 'head_hair_front') {
        const hairFall = smoothstep(0.06, 0.23, v0);
        const sideFactor = clamp(Math.abs(u0 - 0.5) / 0.14, 0, 1);
        const wave = Math.sin(t * 2.8 + u0 * 14.0) * wind * 0.006;
        u += (fhX * 0.026 + wave) * hairFall * (0.55 + sideFactor * 0.7);
        v += fhY * 0.012 * hairFall;
      } else if (role === 'head_hair_back') {
        const hairFall = smoothstep(0.06, 0.24, v0);
        const wave = Math.sin(t * 2.1 + u0 * 10.0 + 1.2) * wind * 0.007;
        u += (bhX * 0.032 + wave) * hairFall;
        v += fhY * 0.010 * hairFall;
      } else if (role === 'head_accessory') {
        const tip = smoothstep(0.04, 0.13, v0);
        u += fhX * 0.008 * tip;
        v += fhY * 0.007;
      }

      // 3. Head 3-Axis Transform (AngleX, AngleY, AngleZ)
      let headW = 0.0;
      if (isHeadOnly) {
        headW = 1.0;
      } else if (isFullBody) {
        // Smooth blend across neck so head turns smoothly without tearing
        headW = 1.0 - smoothstep(0.200, 0.238, v0);
      }

      if (headW > 0.0001) {
        // 3a. 2.5D Depth Parallax
        const parallaxX = angX * depth * 0.032;
        const parallaxY = angY * depth * 0.018;

        // 3b. Pseudo-3D spherical foreshortening around head center
        const relX = u - headCenterX;
        const relY = v - headCenterY;
        const turnScaleX = 1.0 - Math.abs(angX) * 0.075;
        const turnSkewY = -angX * relX * 0.16; // subtle perspective tilt
        const nodShiftY = angY * 0.016 * (1.0 - Math.abs(relX) * 2.0);
        const nodScaleY = 1.0 - Math.abs(angY) * 0.05;

        let hu = headCenterX + relX * turnScaleX + parallaxX + angX * 0.012;
        let hv = headCenterY + relY * nodScaleY + parallaxY + turnSkewY + nodShiftY;

        // 3c. Head Z-rotation around neck pivot (aspect-corrected!)
        const dx = (hu - neckX) * aspect;
        const dy = hv - neckY;
        const rdx = dx * cosHZ - dy * sinHZ;
        const rdy = dx * sinHZ + dy * cosHZ;
        hu = neckX + rdx / aspect;
        hv = neckY + rdy;

        u = u + (hu - u) * headW;
        v = v + (hv - v) * headW;
      }

      // 4. Breathing (chest lift + subtle expansion + head micro-lift)
      const chestMask = Math.exp(-Math.pow((v0 - 0.31) / 0.11, 2));
      const upperMask = 1.0 - smoothstep(0.32, 0.56, v0);
      v -= breathAmt * 0.0075 * upperMask;
      u += (u0 - 0.5) * breathAmt * 0.018 * chestMask;

      // 5. Arm gentle sway (synchronized for both full_body arms AND apron wrist cuffs!)
      const isArmZone = Math.abs(u0 - 0.5) > 0.145 && v0 > 0.23 && v0 < 0.56;
      if ((isFullBody || isApron) && isArmZone) {
        const armDist = smoothstep(0.145, 0.34, Math.abs(u0 - 0.5));
        const armWave = Math.sin(t * 1.65 + (u0 > 0.5 ? 0.5 : 0)) * 0.0035 * (physicsEnabled ? 1 : 0);
        u += (armSway * 0.016 + armWave) * armDist;
        v += (breathAmt * 0.004 + Math.abs(armSway) * 0.005) * armDist;
      }

      // 6. Skirt & Apron hem physics (below waist v ~ 0.39)
      if (isDress || (isApron && !isArmZone)) {
        const skirtFall = smoothstep(0.39, 0.67, v0);
        if (skirtFall > 0.001) {
          const flutter = Math.sin(t * 2.7 + u0 * 18.0) * (0.003 + wind * 0.011);
          const flair = (u0 - 0.5) * (Math.abs(skX) * 0.04 + wind * 0.03);
          u += (skX * 0.038 + flutter + flair) * skirtFall;
          v -= Math.abs(skX) * 0.007 * skirtFall;
        }
      }

      // 7. Body X / Body Z / Bounce (anchored at feet v = 0.975)
      const bodyW = Math.pow(clamp((footY - v0) / footY, 0, 1), 1.25);

      // Horizontal body weight shift + 2.5D depth parallax
      u += (bodyX * 0.032 + bodyX * depth * 0.014) * bodyW;

      // Vertical bounce squash & stretch
      v += bounceY * bodyW;
      u += (u0 - 0.5) * (-bounceY * 0.35) * bodyW;

      // Body Z rotation around feet (aspect-corrected)
      if (Math.abs(bodyZRad) > 0.0001) {
        const effRad = bodyZRad * bodyW;
        const cB = Math.cos(effRad);
        const sB = Math.sin(effRad);
        const bdx = (u - footX) * aspect;
        const bdy = v - footY;
        u = footX + (bdx * cB - bdy * sB) / aspect;
        v = footY + (bdx * sB + bdy * cB);
      }

      cur[idx] = u;
      cur[idx + 1] = v;
    }
  }

  render(dt, physicsEnabled) {
    this.resize();
    this.updatePhysics(dt, physicsEnabled);

    const gl = this.gl;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    // Sort layers ascending by Z
    const sorted = [...this.layers].sort((a, b) => a.z - b.z);

    // Draw textured deformed meshes
    gl.useProgram(this.prog);
    gl.uniform2f(this.loc.canvasSize, this.canvas.width, this.canvas.height);
    gl.uniform2f(this.loc.artSize, this.artWidth, this.artHeight);
    gl.uniform2f(this.loc.pan, this.pan.x * (window.devicePixelRatio || 1), this.pan.y * (window.devicePixelRatio || 1));
    gl.uniform1f(this.loc.zoom, this.zoom);
    gl.uniform1f(this.loc.cheek, this.params.cheek);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(this.loc.tex, 0);

    for (const layer of sorted) {
      if (!layer.visible) continue;
      this.deformLayer(layer, physicsEnabled);

      gl.bindBuffer(gl.ARRAY_BUFFER, layer.posBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, layer.curPos);

      gl.bindVertexArray(layer.vao);
      gl.bindTexture(gl.TEXTURE_2D, layer.tex);
      gl.uniform1f(this.loc.opacity, layer.opacity);
      gl.uniform1i(
        this.loc.isFaceLayer,
        layer.role === 'full_body' || layer.role === 'face_base' ? 1 : 0
      );

      gl.drawElements(gl.TRIANGLES, layer.indexCount, gl.UNSIGNED_SHORT, 0);
    }

    // Optional wireframe overlay
    if (this.showMesh) {
      gl.useProgram(this.wireProg);
      gl.uniform2f(this.wireLoc.canvasSize, this.canvas.width, this.canvas.height);
      gl.uniform2f(this.wireLoc.artSize, this.artWidth, this.artHeight);
      gl.uniform2f(this.wireLoc.pan, this.pan.x * (window.devicePixelRatio || 1), this.pan.y * (window.devicePixelRatio || 1));
      gl.uniform1f(this.wireLoc.zoom, this.zoom);

      for (const layer of sorted) {
        if (!layer.visible) continue;
        const isSel = layer.id === this.selectedLayerId;
        gl.uniform4f(
          this.wireLoc.color,
          isSel ? 0.23 : 0.1,
          isSel ? 0.39 : 0.72,
          isSel ? 0.96 : 0.85,
          isSel ? 0.55 : 0.22
        );
        gl.bindVertexArray(layer.wireVao);
        gl.drawElements(gl.LINES, layer.wireCount, gl.UNSIGNED_SHORT, 0);
      }
    }

    gl.bindVertexArray(null);
  }
}
