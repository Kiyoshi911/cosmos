'use strict';
// ============================================================================
// camera.js — Cámara orbital 3D suave, vuelo libre en 3 ejes (ASWD + flechas),
//             enfoque planetario y transiciones desde/hacia la Vía Láctea
// ============================================================================

window.COSMOS = window.COSMOS || {};

COSMOS.CameraController = function () {
  this.INTRO_INICIO_FOCO_X = -9500.0;
  this.INTRO_INICIO_FOCO_Z = -4500.0;
  this.INTRO_INICIO_ROTX   = -0.88;
  this.INTRO_INICIO_ROTY   = -0.35;

  this.planetaEnfocado = null;
  this.modoLibre = false;
  this.libreX = 0; this.libreY = 0; this.libreZ = 0;
  this.objetivoLibreX = 0; this.objetivoLibreY = 0; this.objetivoLibreZ = 0;

  this.enIntroGalactica = false;
  this.tiempoIntro = 0.0;
  this.progresoIntro = 1.0;

  this.volviendoAIntro = false;
  this.tiempoRegreso = 0.0;
  this.regresoIniRotX = 0; this.regresoIniRotY = 0;
  this.regresoIniDist = 0;
  this.regresoIniFocoX = 0; this.regresoIniFocoY = 0; this.regresoIniFocoZ = 0;

  this.reiniciarVista();
  this.rotX = this.objetivoRotX;
  this.rotY = this.objetivoRotY;
  this.distancia = this.objetivoDistancia;
  this.focoX = this.objetivoFocoX;
  this.focoY = this.objetivoFocoY;
  this.focoZ = this.objetivoFocoZ;
  this.actualizarPosicionCartesiana();

  this.viewMat = COSMOS.Mat4.create();
  this.projMat = COSMOS.Mat4.create();
  this.viewProjMat = COSMOS.Mat4.create();
};

COSMOS.CameraController.prototype.estaEnTransicionIntro = function () {
  return this.enIntroGalactica || this.volviendoAIntro;
};

COSMOS.CameraController.prototype.iniciarIntroGalactica = function () {
  var cfg = COSMOS.CONFIG;
  this.volviendoAIntro = false;
  if (!cfg.ACTIVAR_INTRO_GALAXIA) {
    this.enIntroGalactica = false;
    this.progresoIntro = 1.0;
    this.modoLibre = false;
    this.reiniciarVista();
    this.rotX = this.objetivoRotX;
    this.rotY = this.objetivoRotY;
    this.distancia = this.objetivoDistancia;
    this.focoX = 0; this.focoY = 0; this.focoZ = 0;
    this.actualizarPosicionCartesiana();
    return;
  }

  this.enIntroGalactica = true;
  this.modoLibre = false;
  this.tiempoIntro = 0.0;
  this.progresoIntro = 0.0;
  this.planetaEnfocado = null;

  this.rotX = this.INTRO_INICIO_ROTX;
  this.rotY = this.INTRO_INICIO_ROTY;
  this.objetivoRotX = this.rotX;
  this.objetivoRotY = this.rotY;

  this.distancia = cfg.DISTANCIA_INICIAL_GALAXIA;
  this.objetivoDistancia = this.distancia;

  this.focoX = this.INTRO_INICIO_FOCO_X;
  this.focoY = 0.0;
  this.focoZ = this.INTRO_INICIO_FOCO_Z;
  this.objetivoFocoX = this.focoX;
  this.objetivoFocoY = 0.0;
  this.objetivoFocoZ = this.focoZ;
  this.actualizarPosicionCartesiana();
};

COSMOS.CameraController.prototype.volverAIntroGalactica = function () {
  if (!COSMOS.CONFIG.ACTIVAR_INTRO_GALAXIA) {
    this.saltarIntro();
    return;
  }
  if (this.modoLibre) {
    this.distancia = 100.0;
    this.modoLibre = false;
  }

  this.volviendoAIntro = true;
  this.enIntroGalactica = false;
  this.planetaEnfocado = null;
  this.tiempoRegreso = 0.0;
  this.progresoIntro = 0.0;

  this.regresoIniRotX = this.rotX;
  var diffY = this.rotY - this.INTRO_INICIO_ROTY;
  while (diffY > Math.PI) diffY -= Math.PI * 2;
  while (diffY < -Math.PI) diffY += Math.PI * 2;
  this.regresoIniRotY = this.INTRO_INICIO_ROTY + diffY;

  this.regresoIniDist = Math.max(40.0, this.distancia);
  this.regresoIniFocoX = this.focoX;
  this.regresoIniFocoY = this.focoY;
  this.regresoIniFocoZ = this.focoZ;
};

COSMOS.CameraController.prototype.saltarIntro = function () {
  this.volviendoAIntro = false;
  this.enIntroGalactica = false;
  this.progresoIntro = 1.0;
  this.modoLibre = false;
  this.reiniciarVista();
  this.rotX = this.objetivoRotX;
  this.rotY = this.objetivoRotY;
  this.distancia = this.objetivoDistancia;
  this.focoX = 0; this.focoY = 0; this.focoZ = 0;
  this.actualizarPosicionCartesiana();
};

COSMOS.CameraController.prototype.activarModoLibre = function () {
  if (this.modoLibre) return;
  this.planetaEnfocado = null;
  this.modoLibre = true;
  this.libreX = this.objetivoLibreX = this.camX;
  this.libreY = this.objetivoLibreY = this.camY;
  this.libreZ = this.objetivoLibreZ = this.camZ;
};

COSMOS.CameraController.prototype.moverEnEjes = function (avance, derecha, vertical, turbo, dt) {
  if (this.estaEnTransicionIntro()) return;
  if (Math.abs(avance) < 0.001 && Math.abs(derecha) < 0.001 && Math.abs(vertical) < 0.001) return;

  this.activarModoLibre();
  var mag = Math.hypot(avance, derecha, vertical);
  if (mag > 1.0) {
    avance /= mag; derecha /= mag; vertical /= mag;
  }

  // Vector frontal hacia donde mira la cámara en WebGL (+Y arriba)
  var fx = -Math.cos(this.rotX) * Math.sin(this.rotY);
  var fy =  Math.sin(this.rotX);
  var fz = -Math.cos(this.rotX) * Math.cos(this.rotY);

  // Vector lateral derecho
  var rx =  Math.cos(this.rotY);
  var rz = -Math.sin(this.rotY);

  // Arriba en mundo WebGL es +Y
  var uy = 1.0;

  var vel = COSMOS.CONFIG.CAM_VELOCIDAD_MOVIMIENTO * (turbo ? 2.2 : 1.0) * dt;
  this.objetivoLibreX += (fx * avance + rx * derecha) * vel;
  this.objetivoLibreY += (fy * avance + uy * vertical) * vel;
  this.objetivoLibreZ += (fz * avance + rz * derecha) * vel;
  this.limitarPosicionLibre();
};

COSMOS.CameraController.prototype.limitarPosicionLibre = function () {
  var cfg = COSMOS.CONFIG;
  var d = Math.hypot(this.objetivoLibreX, this.objetivoLibreY, this.objetivoLibreZ);
  var rMin = cfg.RADIO_SOL * 1.35;
  if (d > cfg.CAM_LIMITE_LIBRE) {
    var esc = cfg.CAM_LIMITE_LIBRE / d;
    this.objetivoLibreX *= esc; this.objetivoLibreY *= esc; this.objetivoLibreZ *= esc;
  } else if (d < rMin && d > 0.001) {
    var esc2 = rMin / d;
    this.objetivoLibreX *= esc2; this.objetivoLibreY *= esc2; this.objetivoLibreZ *= esc2;
  }
};

COSMOS.CameraController.prototype.aplicar = function (dt, width, height) {
  var cfg = COSMOS.CONFIG;
  var M = COSMOS.MathUtil;

  if (this.volviendoAIntro) {
    this.tiempoRegreso += dt;
    var durR = Math.max(0.25, cfg.DURACION_TRANSICION_REINICIO);
    var uR = M.clamp(this.tiempoRegreso / durR, 0, 1);
    var sR = uR * uR * uR * (uR * (uR * 6 - 15) + 10);

    this.distancia = this.regresoIniDist * Math.pow(cfg.DISTANCIA_INICIAL_GALAXIA / this.regresoIniDist, sR);
    this.objetivoDistancia = this.distancia;

    this.focoX = M.lerp(this.regresoIniFocoX, this.INTRO_INICIO_FOCO_X, sR);
    this.focoY = M.lerp(this.regresoIniFocoY, 0.0, sR);
    this.focoZ = M.lerp(this.regresoIniFocoZ, this.INTRO_INICIO_FOCO_Z, sR);
    this.objetivoFocoX = this.focoX; this.objetivoFocoY = this.focoY; this.objetivoFocoZ = this.focoZ;

    this.rotX = M.lerp(this.regresoIniRotX, this.INTRO_INICIO_ROTX, sR);
    this.rotY = M.lerp(this.regresoIniRotY, this.INTRO_INICIO_ROTY, sR);
    this.objetivoRotX = this.rotX; this.objetivoRotY = this.rotY;

    if (uR >= 1.0) {
      this.volviendoAIntro = false;
      this.iniciarIntroGalactica();
    }
    this.actualizarPosicionCartesiana();
  } else if (this.enIntroGalactica) {
    this.tiempoIntro += dt;
    var durI = Math.max(1.0, cfg.DURACION_INTRO_GALAXIA);
    var uI = M.clamp(this.tiempoIntro / durI, 0, 1);
    this.progresoIntro = uI;
    var sI = uI * uI * uI * (uI * (uI * 6 - 15) + 10);

    this.distancia = cfg.DISTANCIA_INICIAL_GALAXIA * Math.pow(cfg.CAM_DISTANCIA_INICIAL / cfg.DISTANCIA_INICIAL_GALAXIA, sI);
    this.objetivoDistancia = this.distancia;

    var uf = M.clamp(uI / 0.68, 0, 1);
    var sf = uf * uf * (3 - 2 * uf);
    this.focoX = M.lerp(this.INTRO_INICIO_FOCO_X, 0.0, sf);
    this.focoY = 0.0;
    this.focoZ = M.lerp(this.INTRO_INICIO_FOCO_Z, 0.0, sf);
    this.objetivoFocoX = this.focoX; this.objetivoFocoY = 0; this.objetivoFocoZ = this.focoZ;

    this.rotX = M.lerp(this.INTRO_INICIO_ROTX, cfg.CAM_ROTX_INICIAL, sI);
    this.rotY = M.lerp(this.INTRO_INICIO_ROTY, cfg.CAM_ROTY_INICIAL, sI);
    this.objetivoRotX = this.rotX; this.objetivoRotY = this.rotY;

    if (uI >= 1.0) {
      this.enIntroGalactica = false;
      this.progresoIntro = 1.0;
      this.reiniciarVista();
    }
    this.actualizarPosicionCartesiana();
  } else if (this.modoLibre) {
    var factorL = M.clamp(cfg.CAM_SUAVIZADO * 1.4 * dt, 0.08, 1.0);
    this.rotX = M.lerp(this.rotX, this.objetivoRotX, factorL);
    this.rotY = M.lerp(this.rotY, this.objetivoRotY, factorL);
    this.libreX = M.lerp(this.libreX, this.objetivoLibreX, factorL);
    this.libreY = M.lerp(this.libreY, this.objetivoLibreY, factorL);
    this.libreZ = M.lerp(this.libreZ, this.objetivoLibreZ, factorL);

    this.camX = this.libreX;
    this.camY = this.libreY;
    this.camZ = this.libreZ;

    this.focoX = this.camX - Math.cos(this.rotX) * Math.sin(this.rotY) * 100.0;
    this.focoY = this.camY + Math.sin(this.rotX) * 100.0;
    this.focoZ = this.camZ - Math.cos(this.rotX) * Math.cos(this.rotY) * 100.0;
  } else {
    if (this.planetaEnfocado) {
      this.objetivoFocoX = cfg.MODO_ESPEJO_3D ? -this.planetaEnfocado.mundoX : this.planetaEnfocado.mundoX;
      this.objetivoFocoY = this.planetaEnfocado.mundoY;
      this.objetivoFocoZ = this.planetaEnfocado.mundoZ;
    } else {
      this.objetivoFocoX = 0; this.objetivoFocoY = 0; this.objetivoFocoZ = 0;
    }

    var factor = M.clamp(cfg.CAM_SUAVIZADO * dt, 0.05, 1.0);
    this.rotX = M.lerp(this.rotX, this.objetivoRotX, factor);
    this.rotY = M.lerp(this.rotY, this.objetivoRotY, factor);
    this.distancia = M.lerp(this.distancia, this.objetivoDistancia, factor);
    this.focoX = M.lerp(this.focoX, this.objetivoFocoX, factor);
    this.focoY = M.lerp(this.focoY, this.objetivoFocoY, factor);
    this.focoZ = M.lerp(this.focoZ, this.objetivoFocoZ, factor);
    this.actualizarPosicionCartesiana();
  }

  // En móviles en retrato compensamos el FOV vertical para que el ancho horizontal abarque la galaxia/órbitas
  var aspect = Math.max(0.3, width / Math.max(1, height));
  var fovy = aspect < 1.0
    ? Math.min(Math.PI * 0.62, 2.0 * Math.atan(Math.tan(Math.PI / 5.2) / aspect))
    : (Math.PI / 3.0);
  var nearClip = this.distancia > 2600.0 ? 25.0 : 5.0;
  var farClip  = this.distancia > 2600.0 ? 140000.0 : 12000.0;

  COSMOS.Mat4.perspective(this.projMat, fovy, aspect, nearClip, farClip);
  COSMOS.Mat4.lookAt(this.viewMat, this.camX, this.camY, this.camZ, this.focoX, this.focoY, this.focoZ, 0, 1, 0);
  COSMOS.Mat4.multiply(this.viewProjMat, this.projMat, this.viewMat);
};

COSMOS.CameraController.prototype.actualizarPosicionCartesiana = function () {
  this.camX = this.focoX + this.distancia * Math.cos(this.rotX) * Math.sin(this.rotY);
  this.camY = this.focoY - this.distancia * Math.sin(this.rotX);
  this.camZ = this.focoZ + this.distancia * Math.cos(this.rotX) * Math.cos(this.rotY);
};

COSMOS.CameraController.prototype.rotar = function (deltaX, deltaY) {
  if (this.estaEnTransicionIntro()) return;
  var sens = COSMOS.CONFIG.CAM_SENSIBILIDAD;
  this.objetivoRotY -= deltaX * sens;
  this.objetivoRotX += deltaY * sens;
  this.objetivoRotX = COSMOS.MathUtil.clamp(this.objetivoRotX, -Math.PI * 0.5 + 0.08, Math.PI * 0.5 - 0.08);
};

COSMOS.CameraController.prototype.aplicarZoom = function (delta) {
  if (this.estaEnTransicionIntro()) return;
  var cfg = COSMOS.CONFIG;
  if (this.modoLibre) {
    var paso = -delta * cfg.CAM_VELOCIDAD_ZOOM;
    this.objetivoLibreX += -Math.cos(this.rotX) * Math.sin(this.rotY) * paso;
    this.objetivoLibreY +=  Math.sin(this.rotX) * paso;
    this.objetivoLibreZ += -Math.cos(this.rotX) * Math.cos(this.rotY) * paso;
    this.limitarPosicionLibre();
    return;
  }
  this.objetivoDistancia = COSMOS.MathUtil.clamp(
    this.objetivoDistancia + delta * cfg.CAM_VELOCIDAD_ZOOM,
    cfg.CAM_ZOOM_MIN,
    cfg.CAM_ZOOM_MAX
  );
};

COSMOS.CameraController.prototype.enfocarPlaneta = function (p) {
  if (!p) { this.liberarEnfoque(); return; }
  if (this.estaEnTransicionIntro()) this.saltarIntro();
  if (this.modoLibre) {
    this.distancia = 100.0;
    this.modoLibre = false;
  }
  var cfg = COSMOS.CONFIG;
  this.planetaEnfocado = p;
  this.objetivoDistancia = COSMOS.MathUtil.clamp(p.radioBase * cfg.ESCALA_TAMANO_PLANETAS * 12.5, cfg.CAM_ZOOM_MIN, 460.0);
};

COSMOS.CameraController.prototype.liberarEnfoque = function () {
  this.planetaEnfocado = null;
};

COSMOS.CameraController.prototype.reiniciarVista = function () {
  if (this.modoLibre) {
    this.distancia = 100.0;
    this.modoLibre = false;
  }
  var cfg = COSMOS.CONFIG;
  this.planetaEnfocado = null;
  this.objetivoRotX = cfg.CAM_ROTX_INICIAL;
  this.objetivoRotY = cfg.CAM_ROTY_INICIAL;
  this.objetivoDistancia = cfg.CAM_DISTANCIA_INICIAL;
  this.objetivoFocoX = 0; this.objetivoFocoY = 0; this.objetivoFocoZ = 0;
};
