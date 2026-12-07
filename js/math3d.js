'use strict';
// ============================================================================
// math3d.js — Álgebra matricial 4×4, proyección 3D->2D y ruido Perlin 2D/3D
//             para WebGL puro sin dependencias externas
// ============================================================================

window.COSMOS = window.COSMOS || {};

COSMOS.Mat4 = {
  create: function () {
    var m = new Float32Array(16);
    m[0] = m[5] = m[10] = m[15] = 1;
    return m;
  },

  clone: function (a) {
    return new Float32Array(a);
  },

  identity: function (out) {
    out.fill(0);
    out[0] = out[5] = out[10] = out[15] = 1;
    return out;
  },

  multiply: function (out, a, b) {
    var r = new Float32Array(16);
    for (var c = 0; c < 4; c++) {
      var b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
      r[c * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
      r[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
      r[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      r[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    out.set(r);
    return out;
  },

  translate: function (m, x, y, z) {
    m[12] = m[0] * x + m[4] * y + m[8]  * z + m[12];
    m[13] = m[1] * x + m[5] * y + m[9]  * z + m[13];
    m[14] = m[2] * x + m[6] * y + m[10] * z + m[14];
    m[15] = m[3] * x + m[7] * y + m[11] * z + m[15];
    return m;
  },

  scale: function (m, x, y, z) {
    m[0] *= x; m[1] *= x; m[2]  *= x; m[3]  *= x;
    m[4] *= y; m[5] *= y; m[6]  *= y; m[7]  *= y;
    m[8] *= z; m[9] *= z; m[10] *= z; m[11] *= z;
    return m;
  },

  rotateX: function (m, rad) {
    var s = Math.sin(rad), c = Math.cos(rad);
    var m4 = m[4], m5 = m[5], m6 = m[6], m7 = m[7];
    var m8 = m[8], m9 = m[9], m10 = m[10], m11 = m[11];
    m[4]  = m4 * c + m8  * s; m[5]  = m5 * c + m9  * s;
    m[6]  = m6 * c + m10 * s; m[7]  = m7 * c + m11 * s;
    m[8]  = m8 * c - m4  * s; m[9]  = m9 * c - m5  * s;
    m[10] = m10 * c - m6 * s; m[11] = m11 * c - m7 * s;
    return m;
  },

  rotateY: function (m, rad) {
    var s = Math.sin(rad), c = Math.cos(rad);
    var m0 = m[0], m1 = m[1], m2 = m[2], m3 = m[3];
    var m8 = m[8], m9 = m[9], m10 = m[10], m11 = m[11];
    m[0]  = m0 * c - m8  * s; m[1]  = m1 * c - m9  * s;
    m[2]  = m2 * c - m10 * s; m[3]  = m3 * c - m11 * s;
    m[8]  = m0 * s + m8  * c; m[9]  = m1 * s + m9  * c;
    m[10] = m2 * s + m10 * c; m[11] = m3 * s + m11 * c;
    return m;
  },

  rotateZ: function (m, rad) {
    var s = Math.sin(rad), c = Math.cos(rad);
    var m0 = m[0], m1 = m[1], m2 = m[2], m3 = m[3];
    var m4 = m[4], m5 = m[5], m6 = m[6], m7 = m[7];
    m[0] = m0 * c + m4 * s; m[1] = m1 * c + m5 * s;
    m[2] = m2 * c + m6 * s; m[3] = m3 * c + m7 * s;
    m[4] = m4 * c - m0 * s; m[5] = m5 * c - m1 * s;
    m[6] = m6 * c - m2 * s; m[7] = m7 * c - m3 * s;
    return m;
  },

  shearX: function (m, angleRad) {
    var sh = Math.tan(angleRad);
    var s = this.create();
    s[4] = sh; // x' = x + y * tan(a)
    return this.multiply(m, m, s);
  },

  perspective: function (out, fovy, aspect, near, far) {
    var f = 1.0 / Math.tan(fovy * 0.5);
    var nf = 1.0 / (near - far);
    out.fill(0);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = (far + near) * nf;
    out[11] = -1;
    out[14] = (2 * far * near) * nf;
    return out;
  },

  lookAt: function (out, eyeX, eyeY, eyeZ, cx, cy, cz, upX, upY, upZ) {
    var zx = eyeX - cx, zy = eyeY - cy, zz = eyeZ - cz;
    var len = Math.hypot(zx, zy, zz) || 1;
    zx /= len; zy /= len; zz /= len;

    var xx = upY * zz - upZ * zy;
    var xy = upZ * zx - upX * zz;
    var xz = upX * zy - upY * zx;
    len = Math.hypot(xx, xy, xz) || 1;
    xx /= len; xy /= len; xz /= len;

    var yx = zy * xz - zz * xy;
    var yy = zz * xx - zx * xz;
    var yz = zx * xy - zy * xx;

    out[0] = xx; out[1] = yx; out[2]  = zx; out[3]  = 0;
    out[4] = xy; out[5] = yy; out[6]  = zy; out[7]  = 0;
    out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
    out[12] = -(xx * eyeX + xy * eyeY + xz * eyeZ);
    out[13] = -(yx * eyeX + yy * eyeY + yz * eyeZ);
    out[14] = -(zx * eyeX + zy * eyeY + zz * eyeZ);
    out[15] = 1;
    return out;
  },

  // Proyecta un punto en coordenadas de mundo (wx, wy, wz) a píxeles CSS (sx, sy, sz)
  project: function (wx, wy, wz, viewProj, width, height) {
    var cx = viewProj[0] * wx + viewProj[4] * wy + viewProj[8]  * wz + viewProj[12];
    var cy = viewProj[1] * wx + viewProj[5] * wy + viewProj[9]  * wz + viewProj[13];
    var cz = viewProj[2] * wx + viewProj[6] * wy + viewProj[10] * wz + viewProj[14];
    var cw = viewProj[3] * wx + viewProj[7] * wy + viewProj[11] * wz + viewProj[15];
    if (cw <= 0.0001) return { x: -9999, y: -9999, z: 2.0, visible: false };
    var ndcX = cx / cw;
    var ndcY = cy / cw;
    var ndcZ = cz / cw;
    return {
      x: (ndcX * 0.5 + 0.5) * width,
      y: (0.5 - ndcY * 0.5) * height,
      z: ndcZ * 0.5 + 0.5,
      visible: ndcZ >= -1.0 && ndcZ <= 1.0
    };
  },

  transformPoint: function (m, x, y, z) {
    return {
      x: m[0] * x + m[4] * y + m[8]  * z + m[12],
      y: m[1] * x + m[5] * y + m[9]  * z + m[13],
      z: m[2] * x + m[6] * y + m[10] * z + m[14]
    };
  }
};

// Utilidades matemáticas y ruido interpolado para galaxia, corona solar y anillos
COSMOS.MathUtil = {
  clamp: function (v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); },
  lerp: function (a, b, t) { return a + (b - a) * t; },
  smoothstep: function (e0, e1, x) {
    var t = this.clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  },
  hexToRgb: function (hex) {
    var n = parseInt(hex.replace('#', ''), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  },
  hash3: function (x, y, z) {
    var h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
    return h - Math.floor(h);
  },
  noise3: function (x, y, z) {
    var ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    var fx = x - ix, fy = y - iy, fz = z - iz;
    var ux = fx * fx * (3 - 2 * fx);
    var uy = fy * fy * (3 - 2 * fy);
    var uz = fz * fz * (3 - 2 * fz);
    var h = this.hash3;
    var n000 = h(ix, iy, iz),         n100 = h(ix + 1, iy, iz);
    var n010 = h(ix, iy + 1, iz),     n110 = h(ix + 1, iy + 1, iz);
    var n001 = h(ix, iy, iz + 1),     n101 = h(ix + 1, iy, iz + 1);
    var n011 = h(ix, iy + 1, iz + 1), n111 = h(ix + 1, iy + 1, iz + 1);
    var nx00 = n000 + (n100 - n000) * ux;
    var nx10 = n010 + (n110 - n010) * ux;
    var nx01 = n001 + (n101 - n001) * ux;
    var nx11 = n011 + (n111 - n011) * ux;
    var nxy0 = nx00 + (nx10 - nx00) * uy;
    var nxy1 = nx01 + (nx11 - nx01) * uy;
    return nxy0 + (nxy1 - nxy0) * uz;
  },
  noise2: function (x, y) { return this.noise3(x, y, 0.5); }
};
