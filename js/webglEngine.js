'use strict';
// ============================================================================
// webglEngine.js — Motor WebGL 1.0 puro (sin librerías externas) para
//                  iluminación Phong, mezcla aditiva, partículas estelares,
//                  anillos planetarios y carga de texturas 2K vía data URI
// ============================================================================

window.COSMOS = window.COSMOS || {};

COSMOS.WebGLEngine = function (canvas) {
  var gl = canvas.getContext('webgl', { alpha: false, antialias: true, preserveDrawingBuffer: false })
        || canvas.getContext('experimental-webgl', { alpha: false, antialias: true });
  if (!gl) {
    throw new Error('Tu navegador no tiene WebGL habilitado.');
  }
  this.gl = gl;
  this.width = 1;
  this.height = 1;
  this.textures = {};
  this.initShaders();
  this.initMeshes();
  this.initProceduralTextures();
  this.loadEmbeddedTextures();
};

COSMOS.WebGLEngine.prototype.resize = function () {
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  var w = canvasElWidth(this.gl.canvas);
  var h = canvasElHeight(this.gl.canvas);
  this.width = w;
  this.height = h;
  var pw = Math.max(1, Math.floor(w * dpr));
  var ph = Math.max(1, Math.floor(h * dpr));
  if (this.gl.canvas.width !== pw || this.gl.canvas.height !== ph) {
    this.gl.canvas.width = pw;
    this.gl.canvas.height = ph;
  }
  this.gl.viewport(0, 0, pw, ph);
};

function canvasElWidth(el) { return el.clientWidth || window.innerWidth || 1; }
function canvasElHeight(el) { return el.clientHeight || window.innerHeight || 1; }

COSMOS.WebGLEngine.prototype.compileShader = function (type, src) {
  var gl = this.gl;
  var s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw new Error('Shader error: ' + gl.getShaderInfoLog(s));
  }
  return s;
};

COSMOS.WebGLEngine.prototype.createProgram = function (vsSrc, fsSrc) {
  var gl = this.gl;
  var p = gl.createProgram();
  gl.attachShader(p, this.compileShader(gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(p, this.compileShader(gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error('Link error: ' + gl.getProgramInfoLog(p));
  }
  return p;
};

COSMOS.WebGLEngine.prototype.initShaders = function () {
  var gl = this.gl;

  // 1. Programa iluminado (Blinn-Phong puntual solar + textura UV + ambiental)
  var litVS = [
    'attribute vec3 aPos;',
    'attribute vec3 aNorm;',
    'attribute vec2 aUV;',
    'uniform mat4 uModel;',
    'uniform mat4 uViewProj;',
    'varying vec3 vWorldPos;',
    'varying vec3 vWorldNorm;',
    'varying vec2 vUV;',
    'void main(void) {',
    '  vec4 wp = uModel * vec4(aPos, 1.0);',
    '  vWorldPos = wp.xyz;',
    '  vWorldNorm = mat3(uModel) * aNorm;',
    '  vUV = aUV;',
    '  gl_Position = uViewProj * wp;',
    '}'
  ].join('\n');

  var litFS = [
    'precision mediump float;',
    'uniform sampler2D uTex;',
    'uniform bool uUseTex;',
    'uniform vec3 uColor;',
    'uniform vec3 uEmissive;',
    'uniform float uAlpha;',
    'uniform float uSpecular;',
    'uniform float uShininess;',
    'uniform float uAmbient;',
    'uniform vec3 uLightPos;',
    'uniform vec3 uLightColor;',
    'uniform float uLightIntensity;',
    'uniform vec3 uCamPos;',
    'varying vec3 vWorldPos;',
    'varying vec3 vWorldNorm;',
    'varying vec2 vUV;',
    'void main(void) {',
    '  vec4 texCol = uUseTex ? texture2D(uTex, vUV) : vec4(1.0);',
    '  vec3 base = texCol.rgb * uColor;',
    '  float alpha = texCol.a * uAlpha;',
    '  if (alpha < 0.01) discard;',
    '  vec3 N = normalize(vWorldNorm);',
    '  if (!gl_FrontFacing) N = -N;',
    '  vec3 L = normalize(uLightPos - vWorldPos);',
    '  vec3 V = normalize(uCamPos - vWorldPos);',
    '  float diff = max(dot(N, L), 0.0);',
    '  vec3 H = normalize(L + V);',
    '  float spec = (diff > 0.0) ? pow(max(dot(N, H), 0.0), max(1.0, uShininess)) * uSpecular : 0.0;',
    '  vec3 amb = base * vec3(uAmbient * 0.80, uAmbient * 0.88, uAmbient * 1.12);',
    '  vec3 lit = (base * diff + vec3(spec)) * uLightColor * uLightIntensity;',
    '  vec3 col = amb + lit + base * uEmissive;',
    '  gl_FragColor = vec4(col, alpha);',
    '}'
  ].join('\n');

  this.progLit = this.createProgram(litVS, litFS);
  this.litLoc = {
    aPos: gl.getAttribLocation(this.progLit, 'aPos'),
    aNorm: gl.getAttribLocation(this.progLit, 'aNorm'),
    aUV: gl.getAttribLocation(this.progLit, 'aUV'),
    uModel: gl.getUniformLocation(this.progLit, 'uModel'),
    uViewProj: gl.getUniformLocation(this.progLit, 'uViewProj'),
    uTex: gl.getUniformLocation(this.progLit, 'uTex'),
    uUseTex: gl.getUniformLocation(this.progLit, 'uUseTex'),
    uColor: gl.getUniformLocation(this.progLit, 'uColor'),
    uEmissive: gl.getUniformLocation(this.progLit, 'uEmissive'),
    uAlpha: gl.getUniformLocation(this.progLit, 'uAlpha'),
    uSpecular: gl.getUniformLocation(this.progLit, 'uSpecular'),
    uShininess: gl.getUniformLocation(this.progLit, 'uShininess'),
    uAmbient: gl.getUniformLocation(this.progLit, 'uAmbient'),
    uLightPos: gl.getUniformLocation(this.progLit, 'uLightPos'),
    uLightColor: gl.getUniformLocation(this.progLit, 'uLightColor'),
    uLightIntensity: gl.getUniformLocation(this.progLit, 'uLightIntensity'),
    uCamPos: gl.getUniformLocation(this.progLit, 'uCamPos')
  };

  // 2. Programa no iluminado (Sol, Vía Láctea, corona, cúpula estelar, órbitas)
  var unlitVS = [
    'attribute vec3 aPos;',
    'attribute vec2 aUV;',
    'uniform mat4 uMVP;',
    'varying vec2 vUV;',
    'void main(void) {',
    '  vUV = aUV;',
    '  gl_Position = uMVP * vec4(aPos, 1.0);',
    '}'
  ].join('\n');

  var unlitFS = [
    'precision mediump float;',
    'uniform sampler2D uTex;',
    'uniform bool uUseTex;',
    'uniform vec4 uColor;',
    'varying vec2 vUV;',
    'void main(void) {',
    '  vec4 texCol = uUseTex ? texture2D(uTex, vUV) : vec4(1.0);',
    '  vec4 c = texCol * uColor;',
    '  if (c.a < 0.004) discard;',
    '  gl_FragColor = c;',
    '}'
  ].join('\n');

  this.progUnlit = this.createProgram(unlitVS, unlitFS);
  this.unlitLoc = {
    aPos: gl.getAttribLocation(this.progUnlit, 'aPos'),
    aUV: gl.getAttribLocation(this.progUnlit, 'aUV'),
    uMVP: gl.getUniformLocation(this.progUnlit, 'uMVP'),
    uTex: gl.getUniformLocation(this.progUnlit, 'uTex'),
    uUseTex: gl.getUniformLocation(this.progUnlit, 'uUseTex'),
    uColor: gl.getUniformLocation(this.progUnlit, 'uColor')
  };

  // 3. Programa para vértices con color propio RGBA (rayos solares / arcos magnéticos)
  var vcolVS = [
    'attribute vec3 aPos;',
    'attribute vec4 aCol;',
    'uniform mat4 uMVP;',
    'varying vec4 vCol;',
    'void main(void) {',
    '  vCol = aCol;',
    '  gl_Position = uMVP * vec4(aPos, 1.0);',
    '}'
  ].join('\n');

  var vcolFS = [
    'precision mediump float;',
    'varying vec4 vCol;',
    'void main(void) {',
    '  gl_FragColor = vCol;',
    '}'
  ].join('\n');

  this.progVCol = this.createProgram(vcolVS, vcolFS);
  this.vcolLoc = {
    aPos: gl.getAttribLocation(this.progVCol, 'aPos'),
    aCol: gl.getAttribLocation(this.progVCol, 'aCol'),
    uMVP: gl.getUniformLocation(this.progVCol, 'uMVP')
  };

  // 4. Programa de puntos estelares suaves (Vía Láctea, estrellas, polvo, viento solar)
  var ptsVS = [
    'attribute vec3 aPos;',
    'attribute vec4 aCol;',
    'attribute float aSize;',
    'uniform mat4 uMVP;',
    'uniform float uAlpha;',
    'uniform float uScale;',
    'varying vec4 vCol;',
    'void main(void) {',
    '  vCol = vec4(aCol.rgb, aCol.a * uAlpha);',
    '  gl_PointSize = aSize * uScale;',
    '  gl_Position = uMVP * vec4(aPos, 1.0);',
    '}'
  ].join('\n');

  var ptsFS = [
    'precision mediump float;',
    'varying vec4 vCol;',
    'void main(void) {',
    '  float d = length(gl_PointCoord - vec2(0.5));',
    '  if (d > 0.5) discard;',
    '  float soft = smoothstep(0.5, 0.08, d);',
    '  gl_FragColor = vec4(vCol.rgb, vCol.a * soft);',
    '}'
  ].join('\n');

  this.progPts = this.createProgram(ptsVS, ptsFS);
  this.ptsLoc = {
    aPos: gl.getAttribLocation(this.progPts, 'aPos'),
    aCol: gl.getAttribLocation(this.progPts, 'aCol'),
    aSize: gl.getAttribLocation(this.progPts, 'aSize'),
    uMVP: gl.getUniformLocation(this.progPts, 'uMVP'),
    uAlpha: gl.getUniformLocation(this.progPts, 'uAlpha'),
    uScale: gl.getUniformLocation(this.progPts, 'uScale')
  };
};

COSMOS.WebGLEngine.prototype.initMeshes = function () {
  this.meshSphere = this.createSphereMesh(42, 42);
  this.meshBox = this.createBoxMesh();
  this.meshQuadXY = this.createQuadXYMesh();
  this.meshQuadXZ = this.createQuadXZMesh();
  this.meshRing = this.createRingStripMesh(88);
  this.meshOrbit = this.createCircleLineMesh(112);

  var gl = this.gl;
  this.dynPosBuf = gl.createBuffer();
  this.dynColBuf = gl.createBuffer();
  this.ptsPosBuf = gl.createBuffer();
  this.ptsColBuf = gl.createBuffer();
  this.ptsSizeBuf = gl.createBuffer();
};

COSMOS.WebGLEngine.prototype.makeBuffer = function (target, data, usage) {
  var gl = this.gl;
  var b = gl.createBuffer();
  gl.bindBuffer(target, b);
  gl.bufferData(target, data, usage || gl.STATIC_DRAW);
  return b;
};

COSMOS.WebGLEngine.prototype.createSphereMesh = function (latBands, lonBands) {
  var gl = this.gl;
  var pos = [], norm = [], uv = [], idx = [];
  for (var lat = 0; lat <= latBands; lat++) {
    var v = lat / latBands;
    var theta = v * Math.PI;
    var sinT = Math.sin(theta);
    var cosT = Math.cos(theta);
    for (var lon = 0; lon <= lonBands; lon++) {
      var u = lon / lonBands;
      var phi = u * Math.PI * 2;
      var nx = -sinT * Math.cos(phi);
      var ny = cosT;
      var nz = sinT * Math.sin(phi);
      pos.push(nx, ny, nz);
      norm.push(nx, ny, nz);
      uv.push(u, v);
    }
  }
  for (var la = 0; la < latBands; la++) {
    for (var lo = 0; lo < lonBands; lo++) {
      var a = la * (lonBands + 1) + lo;
      var b = a + lonBands + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return {
    pos: this.makeBuffer(gl.ARRAY_BUFFER, new Float32Array(pos)),
    norm: this.makeBuffer(gl.ARRAY_BUFFER, new Float32Array(norm)),
    uv: this.makeBuffer(gl.ARRAY_BUFFER, new Float32Array(uv)),
    idx: this.makeBuffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx)),
    count: idx.length
  };
};

// Malla unitaria de anillo radial con atributo aPos = (cos, 0, sin) en r=0..1 y UV radial u=0..1
COSMOS.WebGLEngine.prototype.createRingStripMesh = function (segments) {
  var gl = this.gl;
  var pos = [], norm = [], uv = [], idx = [];
  for (var i = 0; i <= segments; i++) {
    var u = i / segments;
    var a = u * Math.PI * 2;
    var c = Math.cos(a), s = Math.sin(a);
    // Anillo unitario parametrizado por radio interior = 0.5 y exterior = 1.0?
    // Mejor crear por pareja específica en createRingRadiusMesh(rInt, rExt)
    pos.push(c, s, 0, c, s, 0);
    norm.push(0, 0, 1, 0, 0, 1);
    uv.push(0, 0.5, 1, 0.5);
  }
  return null;
};

COSMOS.WebGLEngine.prototype.getOrCreateRingMesh = function (rInt, rExt) {
  var key = rInt.toFixed(3) + '_' + rExt.toFixed(3);
  if (!this.ringCache) this.ringCache = {};
  if (this.ringCache[key]) return this.ringCache[key];

  var gl = this.gl;
  var segs = 90;
  var pos = [], norm = [], uv = [], idx = [];
  for (var i = 0; i <= segs; i++) {
    var a = (i / segs) * Math.PI * 2;
    var ca = Math.cos(a), sa = Math.sin(a);
    pos.push(ca * rInt, sa * rInt, 0);
    norm.push(0, 0, 1);
    uv.push(0.0, 0.5);

    pos.push(ca * rExt, sa * rExt, 0);
    norm.push(0, 0, 1);
    uv.push(1.0, 0.5);
  }
  for (var j = 0; j < segs; j++) {
    var k = j * 2;
    idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  }
  var mesh = {
    pos: this.makeBuffer(gl.ARRAY_BUFFER, new Float32Array(pos)),
    norm: this.makeBuffer(gl.ARRAY_BUFFER, new Float32Array(norm)),
    uv: this.makeBuffer(gl.ARRAY_BUFFER, new Float32Array(uv)),
    idx: this.makeBuffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx)),
    count: idx.length
  };
  this.ringCache[key] = mesh;
  return mesh;
};

COSMOS.WebGLEngine.prototype.createBoxMesh = function () {
  var gl = this.gl;
  var p = [
    -0.5,-0.5, 0.5,  0.5,-0.5, 0.5,  0.5, 0.5, 0.5, -0.5, 0.5, 0.5,
     0.5,-0.5,-0.5, -0.5,-0.5,-0.5, -0.5, 0.5,-0.5,  0.5, 0.5,-0.5,
    -0.5, 0.5, 0.5,  0.5, 0.5, 0.5,  0.5, 0.5,-0.5, -0.5, 0.5,-0.5,
    -0.5,-0.5,-0.5,  0.5,-0.5,-0.5,  0.5,-0.5, 0.5, -0.5,-0.5, 0.5,
     0.5,-0.5, 0.5,  0.5,-0.5,-0.5,  0.5, 0.5,-0.5,  0.5, 0.5, 0.5,
    -0.5,-0.5,-0.5, -0.5,-0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5,-0.5
  ];
  var n = [
    0,0,1, 0,0,1, 0,0,1, 0,0,1,
    0,0,-1, 0,0,-1, 0,0,-1, 0,0,-1,
    0,1,0, 0,1,0, 0,1,0, 0,1,0,
    0,-1,0, 0,-1,0, 0,-1,0, 0,-1,0,
    1,0,0, 1,0,0, 1,0,0, 1,0,0,
    -1,0,0, -1,0,0, -1,0,0, -1,0,0
  ];
  var uv = [];
  var idx = [];
  for (var f = 0; f < 6; f++) {
    uv.push(0, 1, 1, 1, 1, 0, 0, 0);
    var b = f * 4;
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  return {
    pos: this.makeBuffer(gl.ARRAY_BUFFER, new Float32Array(p)),
    norm: this.makeBuffer(gl.ARRAY_BUFFER, new Float32Array(n)),
    uv: this.makeBuffer(gl.ARRAY_BUFFER, new Float32Array(uv)),
    idx: this.makeBuffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx)),
    count: idx.length
  };
};

COSMOS.WebGLEngine.prototype.createQuadXYMesh = function () {
  var gl = this.gl;
  var pos = new Float32Array([-1, -1, 0,  1, -1, 0,  1, 1, 0,  -1, 1, 0]);
  var uv  = new Float32Array([0, 1,  1, 1,  1, 0,  0, 0]);
  var idx = new Uint16Array([0, 1, 2, 0, 2, 3]);
  return {
    pos: this.makeBuffer(gl.ARRAY_BUFFER, pos),
    uv: this.makeBuffer(gl.ARRAY_BUFFER, uv),
    idx: this.makeBuffer(gl.ELEMENT_ARRAY_BUFFER, idx),
    count: 6
  };
};

COSMOS.WebGLEngine.prototype.createQuadXZMesh = function () {
  var gl = this.gl;
  var pos = new Float32Array([-1, 0, -1,  1, 0, -1,  1, 0, 1,  -1, 0, 1]);
  var uv  = new Float32Array([0, 0,  1, 0,  1, 1,  0, 1]);
  var idx = new Uint16Array([0, 1, 2, 0, 2, 3]);
  return {
    pos: this.makeBuffer(gl.ARRAY_BUFFER, pos),
    uv: this.makeBuffer(gl.ARRAY_BUFFER, uv),
    idx: this.makeBuffer(gl.ELEMENT_ARRAY_BUFFER, idx),
    count: 6
  };
};

COSMOS.WebGLEngine.prototype.createCircleLineMesh = function (steps) {
  var gl = this.gl;
  var pos = [], uv = [];
  for (var i = 0; i < steps; i++) {
    var a = (i / steps) * Math.PI * 2;
    pos.push(Math.cos(a), Math.sin(a), 0);
    uv.push(i / steps, 0);
  }
  return {
    pos: this.makeBuffer(gl.ARRAY_BUFFER, new Float32Array(pos)),
    uv: this.makeBuffer(gl.ARRAY_BUFFER, new Float32Array(uv)),
    count: steps
  };
};

COSMOS.WebGLEngine.prototype.createTextureFromCanvas = function (canvas, clampEdge) {
  var gl = this.gl;
  var tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, clampEdge ? gl.CLAMP_TO_EDGE : gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
};

COSMOS.WebGLEngine.prototype.loadEmbeddedTextures = function () {
  var self = this;
  var gl = this.gl;
  var dict = window.COSMOS_TEXTURAS || {};
  Object.keys(dict).forEach(function (key) {
    var img = new Image();
    img.onload = function () {
      var tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, key === 'anillos' ? gl.CLAMP_TO_EDGE : gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.generateMipmap(gl.TEXTURE_2D);
      self.textures[key] = tex;
    };
    img.src = dict[key];
  });
};

COSMOS.WebGLEngine.prototype.initProceduralTextures = function () {
  var M = COSMOS.MathUtil;

  // 1. Vía Láctea espiral barrada (512×512) con el Brazo de Orión pasando por (0,0,0)
  var cGal = document.createElement('canvas');
  cGal.width = cGal.height = 512;
  var ctxG = cGal.getContext('2d');
  var imgG = ctxG.createImageData(512, 512);
  var dG = imgG.data;
  var galCX = -9500, galCZ = -4500, galR = 22000;
  var thetaSol = Math.atan2(-galCZ, -galCX);
  var rSolNorm = Math.hypot(galCX, galCZ) / galR;

  for (var py = 0; py < 512; py++) {
    var nz = (py / 511) * 2 - 1;
    for (var px = 0; px < 512; px++) {
      var nx = (px / 511) * 2 - 1;
      var idx = (py * 512 + px) * 4;
      var r = Math.hypot(nx, nz);
      if (r >= 0.99) { dG[idx + 3] = 0; continue; }

      var ang = Math.atan2(nz, nx);
      var bx = nx * Math.cos(0.45) + nz * Math.sin(0.45);
      var bz = -nx * Math.sin(0.45) + nz * Math.cos(0.45);
      var rBarra = Math.hypot(bx / 0.24, bz / 0.11);
      var nucleo = Math.exp(-r * r * 18) + 0.65 * Math.exp(-rBarra * rBarra * 2.4);

      var brazoPrincipal = 0;
      for (var b = 0; b < 4; b++) {
        var phase = thetaSol + b * Math.PI * 0.5;
        var angEspiral = phase + 4.35 * (r - rSolNorm);
        var diff = Math.atan2(Math.sin(ang - angEspiral), Math.cos(ang - angEspiral));
        var ancho = 0.22 + r * 0.22;
        var aporte = Math.exp(-(diff * diff) / (ancho * ancho));
        if (b % 2 !== 0) aporte *= 0.68;
        if (aporte > brazoPrincipal) brazoPrincipal = aporte;
      }

      var ruidoBrazo = M.noise2(nx * 4.5 + 10, nz * 4.5 + 10);
      var ruidoFino  = M.noise2(nx * 14 + 30, nz * 14 + 30);
      var polvo = 0.62 + 0.55 * ruidoFino;
      var caida = 1 - M.clamp((r - 0.52) / 0.46, 0, 1);
      caida *= caida;
      var disco = Math.exp(-r * 2.8) * 0.28;
      var intBrazo = brazoPrincipal * (0.45 + 0.75 * ruidoBrazo) * polvo * M.smoothstep(0.08, 0.25, r) * caida;
      var lum = M.clamp(nucleo * 0.92 + intBrazo * 0.88 + disco * caida, 0, 1);

      var tNuc = M.clamp(nucleo * 1.1, 0, 1);
      var nr = M.lerp(255, 255, tNuc), ng = M.lerp(178, 246, tNuc), nb = M.lerp(86, 224, tNuc);
      var tBr = M.clamp(brazoPrincipal, 0, 1);
      var br = M.lerp(72, 150, tBr), bg = M.lerp(130, 225, tBr), bb = M.lerp(235, 255, tBr);
      if (ruidoFino > 0.68 && r > 0.22 && r < 0.78 && brazoPrincipal > 0.55) {
        br = M.lerp(br, 235, 0.45); bg = M.lerp(bg, 110, 0.45); bb = M.lerp(bb, 195, 0.45);
      }
      var kN = M.clamp(nucleo * 1.35, 0, 1);
      dG[idx]     = Math.round(M.lerp(br, nr, kN));
      dG[idx + 1] = Math.round(M.lerp(bg, ng, kN));
      dG[idx + 2] = Math.round(M.lerp(bb, nb, kN));
      dG[idx + 3] = Math.round(M.clamp(lum * 220 * caida, 0, 255));
    }
  }
  ctxG.putImageData(imgG, 0, 0);
  this.textures.viaLactea = this.createTextureFromCanvas(cGal, true);

  // 2. Corona Solar continua con decaimiento físico (256×256)
  var cCor = document.createElement('canvas');
  cCor.width = cCor.height = 256;
  var ctxC = cCor.getContext('2d');
  var imgC = ctxC.createImageData(256, 256);
  var dC = imgC.data;
  for (var cy = 0; cy < 256; cy++) {
    var ny = (cy / 255) * 2 - 1;
    for (var cx = 0; cx < 256; cx++) {
      var nxC = (cx / 255) * 2 - 1;
      var iC = (cy * 256 + cx) * 4;
      var rC = Math.hypot(nxC, ny);
      if (rC >= 0.985) { dC[iC + 3] = 0; continue; }
      var angC = Math.atan2(ny, nxC);
      var fil = 0.78 + 0.22 * M.noise3(Math.cos(angC) * 2.4 + 5, Math.sin(angC) * 2.4 + 5, rC * 3.0);
      var edge = 1 - M.clamp((rC - 0.55) / 0.435, 0, 1);
      edge *= edge;
      var inten = M.clamp((Math.exp(-rC * rC * 11.5) * 0.92 + Math.pow(Math.max(0, 1 - rC), 2.35) * 0.68 * fil) * edge, 0, 1);
      var cr, cg, cb;
      if (rC < 0.34) {
        var t1 = rC / 0.34;
        cr = 255; cg = M.lerp(248, 168, t1); cb = M.lerp(215, 44, t1);
      } else {
        var t2 = M.clamp((rC - 0.34) / 0.62, 0, 1);
        cr = 255; cg = M.lerp(168, 68, t2); cb = M.lerp(44, 12, t2);
      }
      dC[iC] = Math.round(cr);
      dC[iC + 1] = Math.round(cg);
      dC[iC + 2] = Math.round(cb);
      dC[iC + 3] = Math.round(inten * 242);
    }
  }
  ctxC.putImageData(imgC, 0, 0);
  this.textures.coronaSolar = this.createTextureFromCanvas(cCor, true);

  // 3. Texturas de anillos procedurales para Júpiter, Urano y Neptuno (256×16)
  this.textures.anillos_jupiter = this.buildRingStripTexture(function (u) {
    var halo = M.smoothstep(0.05, 0.35, u) * (1 - M.smoothstep(0.65, 0.98, u)) * 0.38;
    var main = Math.exp(-Math.pow((u - 0.56) / 0.08, 2)) * 0.85;
    var a = M.clamp(halo + main, 0, 1);
    return [214, 174, 128, Math.round(a * 255)];
  });

  this.textures.anillos_urano = this.buildRingStripTexture(function (u) {
    var bands = 0;
    var pos = [0.16, 0.28, 0.42, 0.55, 0.66, 0.78, 0.90];
    for (var k = 0; k < pos.length; k++) {
      var w = (k === 6) ? 0.025 : 0.016;
      bands = Math.max(bands, Math.exp(-Math.pow((u - pos[k]) / w, 2)));
    }
    var veil = M.smoothstep(0.10, 0.25, u) * (1 - M.smoothstep(0.82, 0.98, u)) * 0.16;
    return [165, 236, 248, Math.round(M.clamp(bands * 0.88 + veil, 0, 1) * 255)];
  });

  this.textures.anillos_neptuno = this.buildRingStripTexture(function (u) {
    var galle = Math.exp(-Math.pow((u - 0.22) / 0.05, 2)) * 0.45;
    var leverrier = Math.exp(-Math.pow((u - 0.54) / 0.03, 2)) * 0.72;
    var adams = Math.exp(-Math.pow((u - 0.86) / 0.026, 2)) * 0.85;
    return [120, 174, 255, Math.round(M.clamp(galle + leverrier + adams, 0, 1) * 255)];
  });

  // Respaldo procedural para Saturno por si no hubiera anillos PNG cargados aún
  this.textures.anillos_saturno_respaldo = this.buildRingStripTexture(function (u) {
    if (u < 0.06 || u > 0.98) return [216, 194, 146, 0];
    var cassini = 1.0 - Math.exp(-Math.pow((u - 0.715) / 0.025, 2));
    var b1 = 0.55 + 0.35 * Math.sin(u * 42) + 0.12 * Math.cos(u * 95);
    var edge = M.smoothstep(0.06, 0.16, u) * (1 - M.smoothstep(0.88, 0.98, u));
    return [225, 204, 158, Math.round(M.clamp(b1 * cassini * edge, 0, 1) * 230)];
  });
};

COSMOS.WebGLEngine.prototype.buildRingStripTexture = function (fnPixel) {
  var c = document.createElement('canvas');
  c.width = 256; c.height = 16;
  var ctx = c.getContext('2d');
  var img = ctx.createImageData(256, 16);
  var d = img.data;
  for (var x = 0; x < 256; x++) {
    var rgba = fnPixel(x / 255);
    for (var y = 0; y < 16; y++) {
      var idx = (y * 256 + x) * 4;
      d[idx] = rgba[0]; d[idx + 1] = rgba[1]; d[idx + 2] = rgba[2]; d[idx + 3] = rgba[3];
    }
  }
  ctx.putImageData(img, 0, 0);
  return this.createTextureFromCanvas(c, true);
};

COSMOS.WebGLEngine.prototype.drawLitMesh = function (mesh, modelMat, viewProj, opts) {
  var gl = this.gl;
  var L = this.litLoc;
  gl.useProgram(this.progLit);

  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.pos);
  gl.enableVertexAttribArray(L.aPos);
  gl.vertexAttribPointer(L.aPos, 3, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.norm);
  gl.enableVertexAttribArray(L.aNorm);
  gl.vertexAttribPointer(L.aNorm, 3, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.uv);
  gl.enableVertexAttribArray(L.aUV);
  gl.vertexAttribPointer(L.aUV, 2, gl.FLOAT, false, 0, 0);

  gl.uniformMatrix4fv(L.uModel, false, modelMat);
  gl.uniformMatrix4fv(L.uViewProj, false, viewProj);

  var tex = opts.tex || null;
  if (tex) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(L.uTex, 0);
    gl.uniform1i(L.uUseTex, 1);
  } else {
    gl.uniform1i(L.uUseTex, 0);
  }

  var col = opts.color || [1, 1, 1];
  var emi = opts.emissive || [0, 0, 0];
  gl.uniform3f(L.uColor, col[0], col[1], col[2]);
  gl.uniform3f(L.uEmissive, emi[0], emi[1], emi[2]);
  gl.uniform1f(L.uAlpha, opts.alpha !== undefined ? opts.alpha : 1.0);
  gl.uniform1f(L.uSpecular, opts.specular || 0.2);
  gl.uniform1f(L.uShininess, opts.shininess || 8.0);
  gl.uniform1f(L.uAmbient, opts.ambient !== undefined ? opts.ambient : COSMOS.CONFIG.LUZ_AMBIENTAL_BASE);
  gl.uniform3f(L.uLightPos, 0, 0, 0);
  gl.uniform3f(L.uLightColor, 1.0, 0.96, 0.88);
  gl.uniform1f(L.uLightIntensity, COSMOS.CONFIG.INTENSIDAD_LUZ_SOL);
  gl.uniform3f(L.uCamPos, opts.camX || 0, opts.camY || 0, opts.camZ || 800);

  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.idx);
  gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
};

COSMOS.WebGLEngine.prototype.drawUnlitMesh = function (mesh, mvpMat, tex, rgba, mode) {
  var gl = this.gl;
  var L = this.unlitLoc;
  gl.useProgram(this.progUnlit);

  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.pos);
  gl.enableVertexAttribArray(L.aPos);
  gl.vertexAttribPointer(L.aPos, 3, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.uv);
  gl.enableVertexAttribArray(L.aUV);
  gl.vertexAttribPointer(L.aUV, 2, gl.FLOAT, false, 0, 0);

  gl.uniformMatrix4fv(L.uMVP, false, mvpMat);
  if (tex) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(L.uTex, 0);
    gl.uniform1i(L.uUseTex, 1);
  } else {
    gl.uniform1i(L.uUseTex, 0);
  }
  gl.uniform4f(L.uColor, rgba[0], rgba[1], rgba[2], rgba[3]);

  if (mode === gl.LINE_LOOP || mode === gl.LINES) {
    gl.drawArrays(mode, 0, mesh.count);
  } else {
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.idx);
    gl.drawElements(mode || gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  }
};

COSMOS.WebGLEngine.prototype.drawVertexColored = function (positions, colors, count, mvpMat, drawMode) {
  var gl = this.gl;
  var L = this.vcolLoc;
  gl.useProgram(this.progVCol);

  gl.bindBuffer(gl.ARRAY_BUFFER, this.dynPosBuf);
  gl.bufferData(gl.ARRAY_BUFFER, positions, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(L.aPos);
  gl.vertexAttribPointer(L.aPos, 3, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, this.dynColBuf);
  gl.bufferData(gl.ARRAY_BUFFER, colors, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(L.aCol);
  gl.vertexAttribPointer(L.aCol, 4, gl.FLOAT, false, 0, 0);

  gl.uniformMatrix4fv(L.uMVP, false, mvpMat);
  gl.drawArrays(drawMode, 0, count);
};

COSMOS.WebGLEngine.prototype.drawPoints = function (posArr, colArr, sizeArr, count, mvpMat, alpha) {
  if (count <= 0) return;
  var gl = this.gl;
  var L = this.ptsLoc;
  gl.useProgram(this.progPts);

  gl.bindBuffer(gl.ARRAY_BUFFER, this.ptsPosBuf);
  gl.bufferData(gl.ARRAY_BUFFER, posArr, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(L.aPos);
  gl.vertexAttribPointer(L.aPos, 3, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, this.ptsColBuf);
  gl.bufferData(gl.ARRAY_BUFFER, colArr, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(L.aCol);
  gl.vertexAttribPointer(L.aCol, 4, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, this.ptsSizeBuf);
  gl.bufferData(gl.ARRAY_BUFFER, sizeArr, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(L.aSize);
  gl.vertexAttribPointer(L.aSize, 1, gl.FLOAT, false, 0, 0);

  gl.uniformMatrix4fv(L.uMVP, false, mvpMat);
  gl.uniform1f(L.uAlpha, alpha !== undefined ? alpha : 1.0);
  gl.uniform1f(L.uScale, Math.min(window.devicePixelRatio || 1, 2));
  gl.drawArrays(gl.POINTS, 0, count);
};
