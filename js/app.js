'use strict';
// ============================================================================
// app.js — Aplicación principal COSMOS Web: escena 3D completa, Vía Láctea,
//          radiación solar realista, anillos y lunas, HUD responsivo e inputs
// ============================================================================

(function () {
  var cfg = COSMOS.CONFIG;
  var Mat4 = COSMOS.Mat4;
  var M = COSMOS.MathUtil;

  // --------- Inicialización de Motores y Gestores ----------
  var glCanvas = document.getElementById('cosmos-gl');
  var c2d = document.getElementById('cosmos-2d');
  var ctx2d = c2d.getContext('2d');

  var engine = new COSMOS.WebGLEngine(glCanvas);
  var camara = new COSMOS.CameraController();
  var audioManager = new COSMOS.AudioManager(actualizarUIEstadoAudio);
  var videoPlayer = new COSMOS.VideoPlayer(audioManager);

  // --------- Construcción de Astros, Anillos y Lunas Extra ----------
  var astros = [];
  var planetas = [];
  var astroSol = null;
  var planetaTierra = null;
  var astroSeleccionado = null;
  var astroHover = null;

  COSMOS.ASTROS_DATA.forEach(function (def) {
    var obj = Object.assign({}, def, {
      anguloOrbita: def.anguloInicial,
      anguloRotacion: 0.0,
      colorRgb: M.hexToRgb(def.colorHex),
      mundoX: 0, mundoY: 0, mundoZ: 0,
      pantallaX: -9999, pantallaY: -9999, pantallaZ: 2.0, radioPantalla: 22,
      lunaObj: null,
      lunasExtraObj: []
    });

    if (def.anillos) {
      obj.anillosObj = Object.assign({}, def.anillos, {
        colorRgb: M.hexToRgb(def.anillos.color)
      });
    }

    if (def.lunasExtra) {
      def.lunasExtra.forEach(function (lm) {
        obj.lunasExtraObj.push(Object.assign({}, lm, {
          anguloOrbita: lm.anguloInicial,
          colorRgb: M.hexToRgb(lm.color)
        }));
      });
    }

    astros.push(obj);
    if (obj.esSol) astroSol = obj;
    else if (obj.padreId === 'tierra') { /* asignada abajo */ }
    else planetas.push(obj);

    if (obj.id === 'tierra') planetaTierra = obj;
  });

  // Asociar Luna principal a la Tierra
  astros.forEach(function (a) {
    if (a.padreId === 'tierra' && planetaTierra) {
      planetaTierra.lunaObj = a;
    }
  });

  // --------- Buffers de Estrellas, Polvo, Vía Láctea y Viento Solar ----------
  var GAL_CX = -9500, GAL_CY = 0, GAL_CZ = -4500, GAL_R = 22000;
  var N_GAL = 3600, N_EXTRA = 320, N_STARS = cfg.CANTIDAD_ESTRELLAS, N_DUST = cfg.CANTIDAD_POLVO_ESTELAR, N_SW = 80;

  var galPos = new Float32Array(N_GAL * 3), galCol = new Float32Array(N_GAL * 4), galSize = new Float32Array(N_GAL);
  var extPos = new Float32Array(N_EXTRA * 3), extCol = new Float32Array(N_EXTRA * 4), extSize = new Float32Array(N_EXTRA);
  var starPos = new Float32Array(N_STARS * 3), starColBase = new Float32Array(N_STARS * 3), starCol = new Float32Array(N_STARS * 4), starSize = new Float32Array(N_STARS), starPhase = new Float32Array(N_STARS);
  var dustRad = new Float32Array(N_DUST), dustAng = new Float32Array(N_DUST), dustY = new Float32Array(N_DUST), dustVel = new Float32Array(N_DUST), dustPos = new Float32Array(N_DUST * 3), dustCol = new Float32Array(N_DUST * 4), dustSize = new Float32Array(N_DUST);
  var swDir = new Float32Array(N_SW * 3), swFase = new Float32Array(N_SW), swVel = new Float32Array(N_SW), swTam = new Float32Array(N_SW), swPos = new Float32Array(N_SW * 3), swCol = new Float32Array(N_SW * 4);

  function gaussian() {
    var u = 1 - Math.random(), v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  function initParticles() {
    var i, thetaSol = Math.atan2(-GAL_CZ, -GAL_CX), rSolNorm = Math.hypot(GAL_CX, GAL_CZ) / GAL_R;
    for (i = 0; i < N_GAL; i++) {
      var rx, ry, rz, cr, cg, cb, sz;
      if (i < N_GAL * 0.26) {
        var rB = Math.pow(Math.random(), 1.6) * GAL_R * 0.22, thB = Math.random() * Math.PI * 2;
        rx = Math.cos(thB) * rB; rz = Math.sin(thB) * rB * 0.65;
        ry = gaussian() * 720 * (1 - rB / (GAL_R * 0.26) * 0.5);
        sz = 2.0 + Math.random() * 2.2;
        if (Math.random() < 0.7) { cr = 1; cg = 0.91; cb = 0.72; } else { cr = 1; cg = 0.76; cb = 0.49; }
      } else if (i < N_GAL * 0.90) {
        var br = i % 4;
        var rN = M.clamp(0.14 + Math.pow(Math.random(), 0.85) * 0.82, 0.12, 0.96);
        var ph = thetaSol + br * Math.PI * 0.5;
        var th = ph + 4.35 * (rN - rSolNorm) + gaussian() * (0.14 + rN * 0.12);
        var rad = rN * GAL_R;
        rx = Math.cos(th) * rad; rz = Math.sin(th) * rad;
        ry = gaussian() * M.lerp(480, 180, rN);
        sz = 1.6 + Math.random() * 2.0;
        var pC = Math.random();
        if (pC < 0.62) { cr = 0.61; cg = 0.88; cb = 1.0; }
        else if (pC < 0.86) { cr = 0.92; cg = 0.96; cb = 1.0; }
        else if (pC < 0.95) { cr = 1.0; cg = 0.82; cb = 0.57; }
        else { cr = 0.96; cg = 0.51; cb = 0.82; }
      } else {
        var dL = 1600 + Math.random() * 5900, aL = Math.random() * Math.PI * 2;
        rx = -GAL_CX + Math.cos(aL) * dL; rz = -GAL_CZ + Math.sin(aL) * dL;
        ry = gaussian() * 340;
        sz = 1.8 + Math.random() * 2.0;
        if (i % 2 === 0) { cr = 0.67; cg = 0.91; cb = 1.0; } else { cr = 1.0; cg = 0.94; cb = 0.82; }
      }
      galPos[i * 3] = rx; galPos[i * 3 + 1] = ry; galPos[i * 3 + 2] = rz;
      galCol[i * 4] = cr; galCol[i * 4 + 1] = cg; galCol[i * 4 + 2] = cb; galCol[i * 4 + 3] = 0.86;
      galSize[i] = sz;
    }

    for (i = 0; i < N_EXTRA; i++) {
      var thE = Math.random() * Math.PI * 2, phE = Math.acos(Math.random() * 2 - 1), rE = 65000 + Math.random() * 30000;
      extPos[i * 3] = rE * Math.sin(phE) * Math.cos(thE);
      extPos[i * 3 + 1] = rE * Math.cos(phE);
      extPos[i * 3 + 2] = rE * Math.sin(phE) * Math.sin(thE);
      extSize[i] = 1.6 + Math.random() * 1.6;
      extCol[i * 4] = i % 4 === 0 ? 0.69 : 0.86; extCol[i * 4 + 1] = i % 4 === 0 ? 0.84 : 0.89; extCol[i * 4 + 2] = 0.98; extCol[i * 4 + 3] = 0.72;
    }

    for (i = 0; i < N_STARS; i++) {
      var thS = Math.random() * Math.PI * 2, phS = Math.acos(Math.random() * 2 - 1), rS = 2100 + Math.random() * 1100;
      starPos[i * 3] = rS * Math.sin(phS) * Math.cos(thS);
      starPos[i * 3 + 1] = rS * Math.cos(phS);
      starPos[i * 3 + 2] = rS * Math.sin(phS) * Math.sin(thS);
      starSize[i] = 1.4 + Math.random() * 2.0;
      starPhase[i] = Math.random() * Math.PI * 2;
      var tS = Math.random();
      if (tS < 0.65) { starColBase[i * 3] = 0.89; starColBase[i * 3 + 1] = 0.93; starColBase[i * 3 + 2] = 1.0; }
      else if (tS < 0.88) { starColBase[i * 3] = 0.55; starColBase[i * 3 + 1] = 0.84; starColBase[i * 3 + 2] = 1.0; }
      else { starColBase[i * 3] = 1.0; starColBase[i * 3 + 1] = 0.86; starColBase[i * 3 + 2] = 0.69; }
    }

    for (i = 0; i < N_DUST; i++) {
      dustRad[i] = 110 + Math.random() * 560;
      dustAng[i] = Math.random() * Math.PI * 2;
      dustY[i] = (Math.random() - 0.5) * 70;
      dustVel[i] = 0.015 + Math.random() * 0.04;
      dustSize[i] = 1.5 + Math.random() * 1.4;
      if (i % 3 === 0) { dustCol[i * 4] = 0.47; dustCol[i * 4 + 1] = 0.86; dustCol[i * 4 + 2] = 1.0; }
      else { dustCol[i * 4] = 0.61; dustCol[i * 4 + 1] = 0.51; dustCol[i * 4 + 2] = 0.94; }
      dustCol[i * 4 + 3] = 0.42;
    }

    for (i = 0; i < N_SW; i++) {
      var thW = Math.random() * Math.PI * 2, phW = Math.acos(Math.random() * 2 - 1);
      swDir[i * 3] = Math.sin(phW) * Math.cos(thW);
      swDir[i * 3 + 1] = Math.cos(phW);
      swDir[i * 3 + 2] = Math.sin(phW) * Math.sin(thW);
      swFase[i] = Math.random();
      swVel[i] = 0.22 + Math.random() * 0.30;
      swTam[i] = 2.0 + Math.random() * 2.2;
    }
  }
  initParticles();

  // --------- Referencias HUD DOM ----------
  var elHudRoot = document.getElementById('hud-root');
  var elBtnShowHud = document.getElementById('btn-show-hud');
  var elSimBadge = document.getElementById('sim-badge');
  var elSimBadgeTxt = document.getElementById('sim-badge-text');
  var elTelemetry = document.getElementById('telemetry-text');
  var elBtnUnlock = document.getElementById('btn-audio-unlock');

  var elSelectorBar = document.getElementById('selector-bar');
  var elSelectorList = document.getElementById('selector-list');
  var elIntroBar = document.getElementById('intro-bar');
  var elIntroStage = document.getElementById('intro-stage');
  var elIntroSub = document.getElementById('intro-sub');
  var elIntroFill = document.getElementById('intro-fill');
  var elBtnMuteIntro = document.getElementById('btn-mute-intro');
  var elBtnSaltarIntro = document.getElementById('btn-saltar-intro');

  var elPanel = document.getElementById('planet-panel');
  var elBottomDock = document.getElementById('bottom-dock');
  var elDockPause = document.getElementById('dock-pause');
  var elDockReset = document.getElementById('dock-reset');
  var elDockVelDown = document.getElementById('dock-vel-down');
  var elDockVelUp = document.getElementById('dock-vel-up');
  var elDockOrbits = document.getElementById('dock-orbits');
  var elDockParticles = document.getElementById('dock-particles');
  var elDockMute = document.getElementById('dock-mute');
  var elDockFly = document.getElementById('dock-fly');
  var elDockHideHud = document.getElementById('dock-hide-hud');
  var elTouchFlyPad = document.getElementById('touch-fly-pad');

  // Construir selector rápido superior
  var chipMap = {};
  astros.forEach(function (a) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sel-chip';
    btn.innerHTML = '<span class="chip-dot" style="background:' + a.colorHex + '"></span><span>' + a.nombre + '</span>';
    btn.addEventListener('click', function () {
      audioManager.desbloquearConGesto();
      if (camara.estaEnTransicionIntro()) camara.saltarIntro();
      seleccionarAstro(a);
      audioManager.reproducirAudioAstro(a);
    });
    elSelectorList.appendChild(btn);
    chipMap[a.id] = btn;
  });

  function actualizarUIEstadoAudio() {
    var muteado = audioManager.estaMuteado();
    [elDockMute, elBtnMuteIntro].forEach(function (b) {
      b.textContent = muteado ? 'Audio Muteado' : 'Mutear Audio';
      b.classList.toggle('muteado', muteado);
    });
    elBtnUnlock.classList.toggle('oculto', !audioManager.esperandoGestoUsuario || muteado);
  }

  function seleccionarAstro(astro) {
    astroSeleccionado = astro || null;
    Object.keys(chipMap).forEach(function (id) {
      chipMap[id].classList.toggle('activo', astroSeleccionado && astroSeleccionado.id === id);
    });
    if (!astroSeleccionado) {
      elPanel.classList.add('oculto');
      elSelectorBar.classList.remove('panel-open');
      return;
    }

    document.getElementById('p-dot').style.background = astro.colorHex;
    document.getElementById('p-name').textContent = astro.nombre;
    document.getElementById('p-sub').textContent = astro.subtitulo;
    document.getElementById('p-tex-badge').textContent = engine.textures[astro.texturaClave] ? 'TEXTURA 2K ACTIVA' : 'CARGANDO TEXTURA';
    document.getElementById('p-dist').textContent = astro.distanciaReal;
    document.getElementById('p-diam').textContent = astro.diametroReal;
    document.getElementById('p-orb').textContent = astro.periodoOrbital;
    document.getElementById('p-dia').textContent = astro.periodoRotacion;
    document.getElementById('p-temp').textContent = astro.temperaturaMedia;
    document.getElementById('p-grav').textContent = astro.gravedadSuperficial;
    document.getElementById('p-sats').textContent = astro.satelitesInfo;
    document.getElementById('p-atm').textContent = astro.composicionAtmosfera;

    var normTam = astro.esSol ? 1.0 : M.clamp(astro.radioBase / 25.0, 0.10, 1.0);
    var normVel = astro.esSol ? 0.05 : M.clamp(astro.velOrbita / 2.40, 0.06, 1.0);
    document.getElementById('p-tam-txt').textContent = astro.tamanoRelativo;
    document.getElementById('p-tam-fill').style.width = (normTam * 100) + '%';
    document.getElementById('p-vel-txt').textContent = (astro.velOrbita * cfg.VELOCIDAD_ORBITAL_GLOBAL).toFixed(2) + ' rad/s';
    document.getElementById('p-vel-fill').style.width = (normVel * 100) + '%';

    document.getElementById('p-desc').textContent = astro.descripcion;
    document.getElementById('p-dato').textContent = 'Dato clave: ' + astro.datoCurioso;
    document.getElementById('btn-play-video-txt').textContent = 'REPRODUCIR VIDEO DE ' + astro.nombre.toUpperCase();

    var enfocado = (camara.planetaEnfocado === astro);
    var btnEnf = document.getElementById('btn-enfocar');
    btnEnf.textContent = enfocado ? 'Soltar Cámara (F)' : 'Enfocar Cámara (F)';
    btnEnf.classList.toggle('activo', enfocado);

    elPanel.classList.remove('oculto');
    elSelectorBar.classList.add('panel-open');
  }

  // Enlazar botones del HUD
  elBtnUnlock.addEventListener('click', function () { audioManager.desbloquearConGesto(); });
  elBtnMuteIntro.addEventListener('click', function () { audioManager.alternarMute(); });
  elBtnSaltarIntro.addEventListener('click', function () {
    audioManager.desbloquearConGesto();
    camara.saltarIntro();
  });

  document.getElementById('btn-play-video').addEventListener('click', function () {
    if (astroSeleccionado) videoPlayer.abrir(astroSeleccionado);
  });
  document.getElementById('btn-enfocar').addEventListener('click', function () {
    if (!astroSeleccionado) return;
    if (camara.planetaEnfocado === astroSeleccionado) camara.liberarEnfoque();
    else camara.enfocarPlaneta(astroSeleccionado);
    seleccionarAstro(astroSeleccionado);
  });
  document.getElementById('btn-cerrar-ficha').addEventListener('click', function () {
    seleccionarAstro(null);
    camara.liberarEnfoque();
  });

  elDockPause.addEventListener('click', function () {
    audioManager.desbloquearConGesto();
    cfg.SIMULACION_ACTIVA = !cfg.SIMULACION_ACTIVA;
    actualizarBotonesDock();
  });

  elDockReset.addEventListener('click', function () {
    limpiarTeclasMovimiento();
    seleccionarAstro(null);
    astroHover = null;
    camara.volverAIntroGalactica();
    audioManager.reiniciarIntro();
  });

  elDockVelDown.addEventListener('click', function () {
    cfg.VELOCIDAD_ORBITAL_GLOBAL = M.clamp(cfg.VELOCIDAD_ORBITAL_GLOBAL - 0.25, 0.25, 5.0);
    if (astroSeleccionado) seleccionarAstro(astroSeleccionado);
  });
  elDockVelUp.addEventListener('click', function () {
    cfg.VELOCIDAD_ORBITAL_GLOBAL = M.clamp(cfg.VELOCIDAD_ORBITAL_GLOBAL + 0.25, 0.25, 5.0);
    if (astroSeleccionado) seleccionarAstro(astroSeleccionado);
  });
  elDockOrbits.addEventListener('click', function () {
    cfg.MOSTRAR_ORBITAS = !cfg.MOSTRAR_ORBITAS;
    actualizarBotonesDock();
  });
  elDockParticles.addEventListener('click', function () {
    cfg.MOSTRAR_PARTICULAS_NEBULOSA = !cfg.MOSTRAR_PARTICULAS_NEBULOSA;
    actualizarBotonesDock();
  });
  elDockMute.addEventListener('click', function () {
    audioManager.alternarMute();
  });
  elDockFly.addEventListener('click', function () {
    var visible = elTouchFlyPad.classList.toggle('oculto');
    elDockFly.classList.toggle('activo', !visible);
  });
  elDockHideHud.addEventListener('click', function () {
    cfg.MOSTRAR_HUD = false;
    actualizarVisibilidadHUD();
  });
  elBtnShowHud.addEventListener('click', function () {
    cfg.MOSTRAR_HUD = true;
    actualizarVisibilidadHUD();
  });

  function actualizarBotonesDock() {
    elDockPause.textContent = cfg.SIMULACION_ACTIVA ? 'Pausar' : 'Reanudar';
    elDockPause.classList.toggle('activo', !cfg.SIMULACION_ACTIVA);
    elDockOrbits.classList.toggle('activo', cfg.MOSTRAR_ORBITAS);
    elDockParticles.classList.toggle('activo', cfg.MOSTRAR_PARTICULAS_NEBULOSA);
    elSimBadge.classList.toggle('pausada', !cfg.SIMULACION_ACTIVA);
    elSimBadgeTxt.textContent = cfg.SIMULACION_ACTIVA ? 'SIMULACIÓN ACTIVA' : 'SIMULACIÓN EN PAUSA';
  }

  function actualizarVisibilidadHUD() {
    elHudRoot.classList.toggle('oculto', !cfg.MOSTRAR_HUD);
    elBtnShowHud.classList.toggle('oculto', cfg.MOSTRAR_HUD);
  }

  // --------- Controles de Teclado (ASWD + Flechas), Mouse y Táctil ----------
  var keysDown = {};
  var touchAxes = { fw: false, bw: false, lt: false, rt: false, up: false, dn: false };

  function limpiarTeclasMovimiento() {
    keysDown = {};
    Object.keys(touchAxes).forEach(function (k) { touchAxes[k] = false; });
  }

  document.querySelectorAll('.fly-btn').forEach(function (btn) {
    var ax = btn.getAttribute('data-axis');
    btn.addEventListener('pointerdown', function (e) { e.preventDefault(); touchAxes[ax] = true; });
    btn.addEventListener('pointerup', function () { touchAxes[ax] = false; });
    btn.addEventListener('pointercancel', function () { touchAxes[ax] = false; });
    btn.addEventListener('pointerleave', function () { touchAxes[ax] = false; });
  });

  window.addEventListener('keydown', function (e) {
    audioManager.desbloquearConGesto();
    if (videoPlayer.abierto) {
      if (e.key === 'Escape') { videoPlayer.cerrar(); return; }
      if (e.key === ' ') { e.preventDefault(); videoPlayer.alternarPausa(); return; }
      if (e.key === 'ArrowLeft') { videoPlayer.saltar(-5); return; }
      if (e.key === 'ArrowRight') { videoPlayer.saltar(5); return; }
      if (e.key === 'm' || e.key === 'M' || e.key === 'f' || e.key === 'F') { videoPlayer.alternarMaximizar(); }
      return;
    }
    if (e.key === 'Escape' && camara.estaEnTransicionIntro()) {
      camara.saltarIntro();
      return;
    }

    var k = e.key;
    var kLow = k.toLowerCase();
    if (kLow === 'w' || kLow === 's' || kLow === 'a' || kLow === 'd' || kLow === 'q' || kLow === 'e' ||
        k === 'ArrowUp' || k === 'ArrowDown' || k === 'ArrowLeft' || k === 'ArrowRight' || k === 'Shift') {
      keysDown[kLow] = true;
      keysDown[k] = true;
      return;
    }

    if (k === ' ') {
      e.preventDefault();
      cfg.SIMULACION_ACTIVA = !cfg.SIMULACION_ACTIVA;
      actualizarBotonesDock();
    } else if (kLow === 'r') {
      if (!camara.estaEnTransicionIntro()) {
        camara.reiniciarVista();
        if (astroSeleccionado) seleccionarAstro(astroSeleccionado);
      }
    } else if (kLow === 'o') {
      cfg.MOSTRAR_ORBITAS = !cfg.MOSTRAR_ORBITAS; actualizarBotonesDock();
    } else if (kLow === 'p') {
      cfg.MOSTRAR_PARTICULAS_NEBULOSA = !cfg.MOSTRAR_PARTICULAS_NEBULOSA; actualizarBotonesDock();
    } else if (kLow === 'h') {
      cfg.MOSTRAR_HUD = !cfg.MOSTRAR_HUD; actualizarVisibilidadHUD();
    } else if (kLow === 'f') {
      if (camara.planetaEnfocado) camara.liberarEnfoque();
      else if (astroSeleccionado) camara.enfocarPlaneta(astroSeleccionado);
      if (astroSeleccionado) seleccionarAstro(astroSeleccionado);
    } else if (kLow === 'm') {
      cfg.MODO_ESPEJO_3D = !cfg.MODO_ESPEJO_3D;
    } else if (k === '+' || k === '=') {
      cfg.VELOCIDAD_ORBITAL_GLOBAL = M.clamp(cfg.VELOCIDAD_ORBITAL_GLOBAL + 0.25, 0.25, 5.0);
    } else if (k === '-' || k === '_') {
      cfg.VELOCIDAD_ORBITAL_GLOBAL = M.clamp(cfg.VELOCIDAD_ORBITAL_GLOBAL - 0.25, 0.25, 5.0);
    } else if (k >= '1' && k <= '9') {
      if (camara.estaEnTransicionIntro()) camara.saltarIntro();
      var target = astros[parseInt(k, 10)];
      if (target) {
        seleccionarAstro(target);
        audioManager.reproducirAudioAstro(target);
      }
    } else if (k === '0' || k === 'Backspace') {
      seleccionarAstro(null);
      camara.liberarEnfoque();
    }
  });

  window.addEventListener('keyup', function (e) {
    keysDown[e.key.toLowerCase()] = false;
    keysDown[e.key] = false;
  });
  window.addEventListener('blur', limpiarTeclasMovimiento);

  // Mouse & Touch sobre el canvas WebGL
  var dragging = false, dragMoved = false, downX = 0, downY = 0, prevX = 0, prevY = 0;
  var hoverMouseX = -9999, hoverMouseY = -9999;
  var pinchDistPrev = 0;

  glCanvas.addEventListener('mousedown', function (e) {
    if (e.button !== 0 || videoPlayer.abierto) return;
    audioManager.desbloquearConGesto();
    dragging = true; dragMoved = false;
    downX = prevX = e.clientX; downY = prevY = e.clientY;
  });
  window.addEventListener('mousemove', function (e) {
    hoverMouseX = e.clientX; hoverMouseY = e.clientY;
    if (!dragging) return;
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) dragMoved = true;
    camara.rotar(e.clientX - prevX, e.clientY - prevY);
    prevX = e.clientX; prevY = e.clientY;
  });
  window.addEventListener('mouseup', function (e) {
    if (!dragging) return;
    dragging = false;
    if (!dragMoved && !camara.estaEnTransicionIntro() && !videoPlayer.abierto) {
      var elegido = buscarCuerpoEnPantalla(e.clientX, e.clientY);
      if (elegido) {
        seleccionarAstro(elegido);
        audioManager.reproducirAudioAstro(elegido);
      } else if (camara.planetaEnfocado) {
        camara.liberarEnfoque();
        if (astroSeleccionado) seleccionarAstro(astroSeleccionado);
      }
    }
  });
  glCanvas.addEventListener('wheel', function (e) {
    if (videoPlayer.abierto) return;
    e.preventDefault();
    camara.aplicarZoom(Math.sign(e.deltaY));
  }, { passive: false });

  glCanvas.addEventListener('touchstart', function (e) {
    if (videoPlayer.abierto) return;
    audioManager.desbloquearConGesto();
    if (e.touches.length === 1) {
      dragging = true; dragMoved = false;
      downX = prevX = e.touches[0].clientX; downY = prevY = e.touches[0].clientY;
    } else if (e.touches.length === 2) {
      dragging = false; dragMoved = true;
      pinchDistPrev = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
    }
  }, { passive: true });

  glCanvas.addEventListener('touchmove', function (e) {
    if (videoPlayer.abierto) return;
    if (e.touches.length === 1 && dragging) {
      var tx = e.touches[0].clientX, ty = e.touches[0].clientY;
      if (Math.hypot(tx - downX, ty - downY) > 7) dragMoved = true;
      camara.rotar(tx - prevX, ty - prevY);
      prevX = tx; prevY = ty;
    } else if (e.touches.length === 2) {
      var d = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      if (pinchDistPrev > 0) camara.aplicarZoom((pinchDistPrev - d) * 0.08);
      pinchDistPrev = d;
    }
  }, { passive: true });

  glCanvas.addEventListener('touchend', function (e) {
    if (e.touches.length === 0) {
      if (dragging && !dragMoved && !camara.estaEnTransicionIntro() && !videoPlayer.abierto) {
        var elegido = buscarCuerpoEnPantalla(downX, downY);
        if (elegido) {
          seleccionarAstro(elegido);
          audioManager.reproducirAudioAstro(elegido);
        }
      }
      dragging = false;
      pinchDistPrev = 0;
    }
  });

  function actualizarMovimientoCamara(dt) {
    if (videoPlayer.abierto || camara.estaEnTransicionIntro()) return;
    var avance = ((keysDown['w'] || touchAxes.fw) ? 1 : 0) - ((keysDown['s'] || touchAxes.bw) ? 1 : 0);
    var derecha = ((keysDown['d'] || keysDown['ArrowRight'] || touchAxes.rt) ? 1 : 0)
                - ((keysDown['a'] || keysDown['ArrowLeft'] || touchAxes.lt) ? 1 : 0);
    var vertical = ((keysDown['ArrowUp'] || keysDown['e'] || touchAxes.up) ? 1 : 0)
                 - ((keysDown['ArrowDown'] || keysDown['q'] || touchAxes.dn) ? 1 : 0);
    if (avance || derecha || vertical) {
      camara.moverEnEjes(avance, derecha, vertical, !!keysDown['Shift'], dt);
    }
  }

  function buscarCuerpoEnPantalla(mx, my) {
    var mejor = null, mejorZ = 2.0;
    astros.forEach(function (a) {
      if (a.pantallaZ > 0 && a.pantallaZ < 1) {
        var d = Math.hypot(mx - a.pantallaX, my - a.pantallaY);
        if (d <= Math.max(24, a.radioPantalla) && a.pantallaZ < mejorZ) {
          mejor = a;
          mejorZ = a.pantallaZ;
        }
      }
    });
    return mejor;
  }

  // --------- Renderizado de Escena 3D ----------
  var tiempoTotal = 0;
  var ultimoMs = performance.now();
  var fpsSuave = 60;
  var mvpScratch = Mat4.create();

  function actualizarSimulacion(dt) {
    planetas.forEach(function (p) {
      p.anguloOrbita += p.velOrbita * cfg.VELOCIDAD_ORBITAL_GLOBAL * dt;
      p.anguloRotacion += p.velRotacion * cfg.VELOCIDAD_ROTACION_GLOBAL * dt;
      if (p.lunaObj) {
        p.lunaObj.anguloOrbita += p.lunaObj.velOrbita * cfg.VELOCIDAD_ORBITAL_GLOBAL * dt;
        p.lunaObj.anguloRotacion += p.lunaObj.velRotacion * cfg.VELOCIDAD_ROTACION_GLOBAL * dt;
      }
      p.lunasExtraObj.forEach(function (lm) {
        lm.anguloOrbita += lm.velOrbita * cfg.VELOCIDAD_ORBITAL_GLOBAL * dt;
      });
    });
    if (astroSol) astroSol.anguloRotacion += astroSol.velRotacion * cfg.VELOCIDAD_ROTACION_GLOBAL * dt;
  }

  function actualizarProyeccionAstro(a, worldMat) {
    var pt = Mat4.transformPoint(worldMat, 0, 0, 0);
    a.mundoX = cfg.MODO_ESPEJO_3D ? -pt.x : pt.x;
    a.mundoY = pt.y;
    a.mundoZ = pt.z;
    var proj = Mat4.project(pt.x, pt.y, pt.z, camara.viewProjMat, engine.width, engine.height);
    a.pantallaX = proj.x; a.pantallaY = proj.y; a.pantallaZ = proj.z;
    var edgePt = Mat4.transformPoint(worldMat, a.radioBase * cfg.ESCALA_TAMANO_PLANETAS, 0, 0);
    var edgeProj = Mat4.project(edgePt.x, edgePt.y, edgePt.z, camara.viewProjMat, engine.width, engine.height);
    a.radioPantalla = Math.max(18, Math.abs(edgeProj.x - proj.x) * 1.45);
  }

  function renderEstrellasYGalaxia(rootWorld) {
    var gl = engine.gl;
    var dist = camara.distancia;
    var alfaGal = M.clamp((dist - 1150) / 3600, 0, 1);
    var facLocal = M.clamp(1 - (dist - 1300) / 1450, 0, 1);

    if (!cfg.MOSTRAR_ESTRELLAS) return;

    if (alfaGal > 0.01) {
      Mat4.multiply(mvpScratch, camara.viewProjMat, rootWorld);
      engine.drawPoints(extPos, extCol, extSize, N_EXTRA, mvpScratch, alfaGal);

      // Disco Vía Láctea + 3,600 estrellas 3D en mezcla aditiva
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

      var galMat = Mat4.clone(rootWorld);
      Mat4.translate(galMat, GAL_CX, GAL_CY, GAL_CZ);
      Mat4.rotateY(galMat, tiempoTotal * 0.0025);

      var discMat = Mat4.clone(galMat);
      Mat4.scale(discMat, GAL_R, 1, GAL_R);
      Mat4.multiply(mvpScratch, camara.viewProjMat, discMat);
      engine.drawUnlitMesh(engine.meshQuadXZ, mvpScratch, engine.textures.viaLactea, [1, 1, 1, alfaGal], gl.TRIANGLES);

      Mat4.multiply(mvpScratch, camara.viewProjMat, galMat);
      engine.drawPoints(galPos, galCol, galSize, N_GAL, mvpScratch, alfaGal);

      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(true);
    }

    // Cúpula estelar panorámica centrada en el ojo de la cámara
    if (facLocal > 0.01 && engine.textures.estrellas) {
      gl.depthMask(false);
      var skyMat = Mat4.clone(rootWorld);
      Mat4.translate(skyMat, camara.camX, camara.camY, camara.camZ);
      Mat4.scale(skyMat, 3600, 3600, 3600);
      Mat4.multiply(mvpScratch, camara.viewProjMat, skyMat);
      engine.drawUnlitMesh(engine.meshSphere, mvpScratch, engine.textures.estrellas,
        [0.62 * facLocal, 0.66 * facLocal, 0.78 * facLocal, facLocal], gl.TRIANGLES);
      gl.depthMask(true);
    }

    // Estrellas locales 3D parpadeantes
    if (facLocal > 0.01) {
      for (var i = 0; i < N_STARS; i++) {
        var pulse = (0.60 + 0.38 * Math.sin(tiempoTotal * 1.6 + starPhase[i])) * facLocal;
        starCol[i * 4] = starColBase[i * 3];
        starCol[i * 4 + 1] = starColBase[i * 3 + 1];
        starCol[i * 4 + 2] = starColBase[i * 3 + 2];
        starCol[i * 4 + 3] = pulse;
      }
      Mat4.multiply(mvpScratch, camara.viewProjMat, rootWorld);
      engine.drawPoints(starPos, starCol, starSize, N_STARS, mvpScratch, 1.0);
    }

    // Polvo luminoso eclíptico
    if (cfg.MOSTRAR_PARTICULAS_NEBULOSA && facLocal > 0.05) {
      for (var j = 0; j < N_DUST; j++) {
        var ang = dustAng[j] + tiempoTotal * dustVel[j];
        var r = dustRad[j] * cfg.ESCALA_DISTANCIA_ORBITAL;
        dustPos[j * 3] = Math.cos(ang) * r;
        dustPos[j * 3 + 1] = dustY[j] + Math.sin(tiempoTotal * 0.7 + j) * 3.0;
        dustPos[j * 3 + 2] = Math.sin(ang) * r;
      }
      Mat4.multiply(mvpScratch, camara.viewProjMat, rootWorld);
      engine.drawPoints(dustPos, dustCol, dustSize, N_DUST, mvpScratch, facLocal);
    }
  }

  function renderPlanetasAnillosYLunas(rootWorld) {
    var gl = engine.gl;

    // 1. Órbitas planetarias principales
    if (cfg.MOSTRAR_ORBITAS) {
      planetas.forEach(function (p) {
        var r = p.distanciaBase * cfg.ESCALA_DISTANCIA_ORBITAL;
        var om = Mat4.clone(rootWorld);
        Mat4.rotateX(om, p.inclinacionOrbita);
        Mat4.rotateX(om, Math.PI * 0.5);
        Mat4.scale(om, r, r, 1);
        Mat4.multiply(mvpScratch, camara.viewProjMat, om);
        var col = (astroSeleccionado === p) ? [0, 0.90, 1, 0.78]
                : (astroHover === p) ? [0, 0.90, 1, 0.50]
                : [0.45, 0.68, 0.94, 0.24];
        engine.drawUnlitMesh(engine.meshOrbit, mvpScratch, null, col, gl.LINE_LOOP);
      });
    }

    // 2. Planetas, anillos y todas sus lunas
    planetas.forEach(function (p) {
      var dOrb = p.distanciaBase * cfg.ESCALA_DISTANCIA_ORBITAL;
      var planetFrame = Mat4.clone(rootWorld);
      Mat4.rotateX(planetFrame, p.inclinacionOrbita);
      Mat4.rotateY(planetFrame, p.anguloOrbita);
      Mat4.translate(planetFrame, dOrb, 0, 0);

      actualizarProyeccionAstro(p, planetFrame);

      // Luna terrestre principal (seleccionable)
      if (p.lunaObj && cfg.MOSTRAR_LUNAS) {
        var l = p.lunaObj;
        var lunaBase = Mat4.clone(planetFrame);
        Mat4.rotateZ(lunaBase, 6 * Math.PI / 180);
        if (cfg.MOSTRAR_ORBITAS) {
          var omL = Mat4.clone(lunaBase);
          Mat4.rotateX(omL, l.inclinacionOrbita);
          Mat4.rotateX(omL, Math.PI * 0.5);
          Mat4.scale(omL, l.distanciaBase, l.distanciaBase, 1);
          Mat4.multiply(mvpScratch, camara.viewProjMat, omL);
          engine.drawUnlitMesh(engine.meshOrbit, mvpScratch, null, [0.7, 0.82, 0.95, 0.25], gl.LINE_LOOP);
        }
        var lunaPos = Mat4.clone(lunaBase);
        Mat4.rotateX(lunaPos, l.inclinacionOrbita);
        Mat4.rotateY(lunaPos, l.anguloOrbita);
        Mat4.translate(lunaPos, l.distanciaBase, 0, 0);
        actualizarProyeccionAstro(l, lunaPos);

        var lunaDraw = Mat4.clone(lunaPos);
        Mat4.rotateZ(lunaDraw, l.inclinacionEje);
        Mat4.rotateY(lunaDraw, l.anguloRotacion);
        var rl = l.radioBase * cfg.ESCALA_TAMANO_PLANETAS;
        Mat4.scale(lunaDraw, rl, rl, rl);
        var texL = engine.textures[l.texturaClave];
        engine.drawLitMesh(engine.meshSphere, lunaDraw, camara.viewProjMat, {
          tex: texL, color: texL ? [1, 1, 1] : l.colorRgb,
          specular: l.specular, shininess: l.shininess,
          camX: camara.camX, camY: camara.camY, camZ: camara.camZ
        });
      }

      // Lunas adicionales (Marte, Júpiter, Saturno, Urano, Neptuno)
      if (cfg.MOSTRAR_LUNAS && p.lunasExtraObj.length > 0) {
        p.lunasExtraObj.forEach(function (lm) {
          var lFrame = Mat4.clone(planetFrame);
          Mat4.rotateZ(lFrame, p.inclinacionEje); // Lunas ecuatoriales siguen el plano axial (ej. Urano!)
          Mat4.rotateX(lFrame, lm.inclinacion);
          if (cfg.MOSTRAR_ORBITAS) {
            var omEx = Mat4.clone(lFrame);
            Mat4.rotateX(omEx, Math.PI * 0.5);
            Mat4.scale(omEx, lm.distancia, lm.distancia, 1);
            Mat4.multiply(mvpScratch, camara.viewProjMat, omEx);
            engine.drawUnlitMesh(engine.meshOrbit, mvpScratch, null, [0.65, 0.78, 0.92, 0.16], gl.LINE_LOOP);
          }
          Mat4.rotateY(lFrame, lm.anguloOrbita);
          Mat4.translate(lFrame, lm.distancia, 0, 0);
          var rEx = lm.radio * cfg.ESCALA_TAMANO_PLANETAS;
          Mat4.scale(lFrame, rEx, rEx, rEx);
          engine.drawLitMesh(engine.meshSphere, lFrame, camara.viewProjMat, {
            tex: engine.textures.luna, color: lm.colorRgb,
            specular: 0.15, shininess: 6.0,
            camX: camara.camX, camY: camara.camY, camZ: camara.camZ
          });
        });
      }

      // Eje axial y escala del planeta
      var bodyFrame = Mat4.clone(planetFrame);
      Mat4.rotateZ(bodyFrame, p.inclinacionEje);
      var sc = cfg.ESCALA_TAMANO_PLANETAS;

      // Esfera planetaria con rotación axial Y
      var sphereMat = Mat4.clone(bodyFrame);
      Mat4.rotateY(sphereMat, p.anguloRotacion);
      Mat4.scale(sphereMat, p.radioBase * sc, p.radioBase * sc, p.radioBase * sc);
      var texP = engine.textures[p.texturaClave];
      engine.drawLitMesh(engine.meshSphere, sphereMat, camara.viewProjMat, {
        tex: texP,
        color: texP ? [1, 1, 1] : p.colorRgb,
        emissive: [0.06, 0.08, 0.11],
        specular: p.specular,
        shininess: p.shininess,
        camX: camara.camX, camY: camara.camY, camZ: camara.camZ
      });

      // Atmósfera sutil de la Tierra
      if (p.tieneAtmosfera) {
        gl.depthMask(false);
        var atmMat = Mat4.clone(bodyFrame);
        Mat4.scale(atmMat, p.radioBase * sc * 1.055, p.radioBase * sc * 1.055, p.radioBase * sc * 1.055);
        Mat4.multiply(mvpScratch, camara.viewProjMat, atmMat);
        engine.drawUnlitMesh(engine.meshSphere, mvpScratch, null, [0.33, 0.74, 1.0, 0.11], gl.TRIANGLES);
        gl.depthMask(true);
      }

      // Anillos planetarios (Saturno, Júpiter, Urano y Neptuno)
      if (p.anillosObj && cfg.MOSTRAR_ANILLOS) {
        var rInfo = p.anillosObj;
        var rMesh = engine.getOrCreateRingMesh(p.radioBase * rInfo.factorInt, p.radioBase * rInfo.factorExt);
        var ringMat = Mat4.clone(bodyFrame);
        Mat4.scale(ringMat, sc, sc, sc);
        Mat4.rotateX(ringMat, Math.PI * 0.5);
        Mat4.rotateZ(ringMat, tiempoTotal * 0.06);

        var ringTex = rInfo.usaTexturaExterna
          ? (engine.textures.anillos || engine.textures.anillos_saturno_respaldo)
          : engine.textures['anillos_' + rInfo.tipo];

        gl.depthMask(false);
        engine.drawLitMesh(rMesh, ringMat, camara.viewProjMat, {
          tex: ringTex,
          color: rInfo.usaTexturaExterna ? [1, 1, 1] : rInfo.colorRgb,
          emissive: [0.14, 0.16, 0.20],
          alpha: rInfo.opacidad,
          specular: 0.25,
          shininess: 10.0,
          ambient: 0.35,
          camX: camara.camX, camY: camara.camY, camZ: camara.camZ
        });
        gl.depthMask(true);
      }
    });

    // 3. Sonda científica 3D (traslación + rotación X/Y/Z + sesgado shearX + ala reflejada por espejo X)
    if (cfg.MOSTRAR_SONDA_ESPACIAL) {
      var rSonda = M.lerp(178, 230, 0.5) * cfg.ESCALA_DISTANCIA_ORBITAL;
      var angSonda = tiempoTotal * 0.42 * cfg.VELOCIDAD_ORBITAL_GLOBAL + 1.2;
      var sMat = Mat4.clone(rootWorld);
      Mat4.rotateX(sMat, 7 * Math.PI / 180);
      Mat4.rotateY(sMat, angSonda);
      Mat4.translate(sMat, rSonda, 0, 0);
      Mat4.rotateY(sMat, -Math.PI * 0.5);
      Mat4.rotateX(sMat, Math.sin(tiempoTotal * 1.4) * 0.15);
      Mat4.rotateZ(sMat, 0.22);

      // Cuerpo central
      var cMat = Mat4.clone(sMat);
      Mat4.scale(cMat, 7, 5, 9);
      engine.drawLitMesh(engine.meshBox, cMat, camara.viewProjMat, {
        color: [0.82, 0.88, 0.94], specular: 0.85, shininess: 30,
        camX: camara.camX, camY: camara.camY, camZ: camara.camZ
      });

      // Antena frontal cyan
      var dMat = Mat4.clone(sMat);
      Mat4.translate(dMat, 0, 0, 6);
      Mat4.scale(dMat, 2.2, 2.2, 2.2);
      engine.drawLitMesh(engine.meshSphere, dMat, camara.viewProjMat, {
        color: [0, 0.90, 1.0], emissive: [0, 0.4, 0.5],
        camX: camara.camX, camY: camara.camY, camZ: camara.camZ
      });

      // Dos alas simétricas por reflexión espejo (-1, 1, 1) y panel sesgado (shearX)
      [1, -1].forEach(function (lado) {
        var wing = Mat4.clone(sMat);
        Mat4.scale(wing, lado, 1, 1);
        Mat4.translate(wing, 9, 0, 0);

        var p1 = Mat4.clone(wing);
        Mat4.scale(p1, 11, 0.7, 4.5);
        engine.drawLitMesh(engine.meshBox, p1, camara.viewProjMat, {
          color: [0.13, 0.37, 0.76], specular: 0.75, shininess: 22,
          camX: camara.camX, camY: camara.camY, camZ: camara.camZ
        });

        var p2 = Mat4.clone(wing);
        Mat4.translate(p2, 0, 0, -3.5);
        Mat4.shearX(p2, 0.32);
        Mat4.scale(p2, 5.5, 0.5, 2.2);
        engine.drawLitMesh(engine.meshBox, p2, camara.viewProjMat, {
          color: [0, 0.82, 0.94], emissive: [0, 0.25, 0.35],
          camX: camara.camX, camY: camara.camY, camZ: camara.camZ
        });
      });
    }
  }

  function renderSolYRadiacion(rootWorld) {
    if (!astroSol) return;
    var gl = engine.gl;
    actualizarProyeccionAstro(astroSol, rootWorld);

    // 1. Fotosfera solar
    var solMat = Mat4.clone(rootWorld);
    Mat4.rotateY(solMat, tiempoTotal * cfg.VEL_ROT_SOL);
    Mat4.scale(solMat, cfg.RADIO_SOL, cfg.RADIO_SOL, cfg.RADIO_SOL);
    Mat4.multiply(mvpScratch, camara.viewProjMat, solMat);
    var texSol = engine.textures.sol;
    engine.drawUnlitMesh(engine.meshSphere, mvpScratch, texSol, texSol ? [1, 1, 1, 1] : astroSol.colorRgb.concat([1]), gl.TRIANGLES);

    if (!cfg.MOSTRAR_RADIACION_SOL || cfg.INTENSIDAD_RADIACION_SOL <= 0.01) return;

    var inten = M.clamp(cfg.INTENSIDAD_RADIACION_SOL, 0, 2.5);
    var pulso = 1.0 + 0.032 * Math.sin(tiempoTotal * 2.1);

    gl.depthMask(false);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

    // 2. Cromosfera pulsante sutil
    var croMat = Mat4.clone(rootWorld);
    var rCro = cfg.RADIO_SOL * 1.016 * pulso;
    Mat4.scale(croMat, rCro, rCro, rCro);
    Mat4.multiply(mvpScratch, camara.viewProjMat, croMat);
    engine.drawUnlitMesh(engine.meshSphere, mvpScratch, null, [1.0, 0.70, 0.20, 0.10 * inten], gl.TRIANGLES);

    // 3. Protuberancias solares 3D (5 arcos magnéticos)
    for (var i = 0; i < 5; i++) {
      var pMat = Mat4.clone(rootWorld);
      Mat4.rotateY(pMat, tiempoTotal * cfg.VEL_ROT_SOL * 1.15 + i * 1.25);
      Mat4.rotateX(pMat, (i - 2) * 0.34);
      Mat4.multiply(mvpScratch, camara.viewProjMat, pMat);
      var alturaArco = 1.08 + 0.12 * (0.5 + 0.5 * Math.sin(tiempoTotal * 1.8 + i * 2.1));
      var arcPos = new Float32Array(9 * 3);
      var arcCol = new Float32Array(9 * 4);
      for (var k = 0; k <= 8; k++) {
        var tk = k / 8;
        var ang = M.lerp(-0.22, 0.22, tk);
        var rad = M.lerp(cfg.RADIO_SOL * 0.98, cfg.RADIO_SOL * alturaArco, Math.sin(tk * Math.PI));
        arcPos[k * 3] = Math.cos(ang) * rad;
        arcPos[k * 3 + 1] = Math.sin(ang) * rad;
        arcPos[k * 3 + 2] = 0;
        var sArc = Math.sin(tk * Math.PI);
        arcCol[k * 4] = 1.0;
        arcCol[k * 4 + 1] = M.lerp(0.43, 0.82, sArc);
        arcCol[k * 4 + 2] = 0.15;
        arcCol[k * 4 + 3] = sArc * 0.36 * inten;
      }
      engine.drawVertexColored(arcPos, arcCol, 9, mvpScratch, gl.LINE_STRIP);
    }

    // 4. Viento solar radial (80 partículas)
    for (var w = 0; w < N_SW; w++) {
      var ciclo = (tiempoTotal * swVel[w] + swFase[w]) % 1.0;
      var rw = cfg.RADIO_SOL * (1.03 + ciclo * 1.60);
      swPos[w * 3] = swDir[w * 3] * rw;
      swPos[w * 3 + 1] = swDir[w * 3 + 1] * rw;
      swPos[w * 3 + 2] = swDir[w * 3 + 2] * rw;
      swCol[w * 4] = 1.0;
      swCol[w * 4 + 1] = M.lerp(0.95, 0.31, ciclo);
      swCol[w * 4 + 2] = M.lerp(0.71, 0.06, ciclo);
      swCol[w * 4 + 3] = Math.sin(ciclo * Math.PI) * 0.54 * inten;
    }
    Mat4.multiply(mvpScratch, camara.viewProjMat, rootWorld);
    engine.drawPoints(swPos, swCol, swTam, N_SW, mvpScratch, 1.0);

    // 5. Corona radial y rayos electromagnéticos orientados hacia la cámara
    var vx = cfg.MODO_ESPEJO_3D ? -camara.camX : camara.camX;
    var vy = camara.camY, vz = camara.camZ;
    var dV = Math.max(1, Math.hypot(vx, vy, vz));
    var angY = Math.atan2(vx, vz);
    var angX = Math.asin(M.clamp(vy / dV, -0.999, 0.999));

    var billMat = Mat4.clone(rootWorld);
    Mat4.rotateY(billMat, angY);
    Mat4.rotateX(billMat, -angX);
    Mat4.translate(billMat, 0, 0, cfg.RADIO_SOL * 0.44);

    if (engine.textures.coronaSolar) {
      var qMat = Mat4.clone(billMat);
      var rHalo = cfg.RADIO_SOL * 3.15 * pulso;
      Mat4.scale(qMat, rHalo, rHalo, 1);
      Mat4.multiply(mvpScratch, camara.viewProjMat, qMat);
      engine.drawUnlitMesh(engine.meshQuadXY, mvpScratch, engine.textures.coronaSolar,
        [1, 1, 1, M.clamp(0.88 * inten, 0, 1)], gl.TRIANGLES);

      // Faro del Sol desde la escala de la Vía Láctea
      if (camara.distancia > 2200) {
        var fFaro = M.clamp((camara.distancia - 2200) / 6000, 0, 1);
        var rFaro = Math.min(460, camara.distancia * 0.015);
        var faroMat = Mat4.clone(billMat);
        Mat4.translate(faroMat, 0, 0, 2);
        Mat4.scale(faroMat, rFaro, rFaro, 1);
        Mat4.multiply(mvpScratch, camara.viewProjMat, faroMat);
        engine.drawUnlitMesh(engine.meshQuadXY, mvpScratch, engine.textures.coronaSolar,
          [1.0, 0.96, 0.78, 0.88 * fFaro], gl.TRIANGLES);
      }
    }

    // Dos capas contrarrotatorias de rayos solares dinámicos
    Mat4.multiply(mvpScratch, camara.viewProjMat, billMat);
    drawSolarRays(tiempoTotal * 0.14, cfg.RADIO_SOL * 1.45, cfg.RADIO_SOL * 3.05, 0.22 * inten, 0.0);
    drawSolarRays(-tiempoTotal * 0.10, cfg.RADIO_SOL * 1.35, cfg.RADIO_SOL * 2.55, 0.16 * inten, 17.5);

    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(true);
  }

  function drawSolarRays(rot, rMin, rMax, alphaCenter, seedT) {
    var pasos = 72;
    var count = pasos + 2;
    var pos = new Float32Array(count * 3);
    var col = new Float32Array(count * 4);
    pos[0] = 0; pos[1] = 0; pos[2] = 1.5;
    col[0] = 1.0; col[1] = 0.91; col[2] = 0.65; col[3] = M.clamp(alphaCenter, 0, 1);

    for (var i = 0; i <= pasos; i++) {
      var a = (i / pasos) * Math.PI * 2;
      var n = M.noise3(Math.cos(a) * 2.1 + 8 + seedT, Math.sin(a) * 2.1 + 8, rot * 1.8);
      var pico = 0.5 + 0.5 * Math.sin(a * 9 + rot * 4);
      var r = M.lerp(rMin, rMax, M.clamp(n * 0.72 + pico * 0.38, 0, 1));
      var idx = i + 1;
      pos[idx * 3] = Math.cos(a + rot) * r;
      pos[idx * 3 + 1] = Math.sin(a + rot) * r;
      pos[idx * 3 + 2] = 1.5;
      col[idx * 4] = 1.0; col[idx * 4 + 1] = 0.37; col[idx * 4 + 2] = 0.07; col[idx * 4 + 3] = 0;
    }
    engine.drawVertexColored(pos, col, count, mvpScratch, engine.gl.TRIANGLE_FAN);
  }

  // --------- Capa 2D Ortográfica (Retículas espejo, Hover y Brazo de Orión) ----------
  function renderCapa2D(ahoraMs) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = engine.width, h = engine.height;
    var pw = Math.max(1, Math.floor(w * dpr)), ph = Math.max(1, Math.floor(h * dpr));
    if (c2d.width !== pw || c2d.height !== ph) { c2d.width = pw; c2d.height = ph; }

    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx2d.clearRect(0, 0, w, h);

    if (!cfg.MOSTRAR_HUD || videoPlayer.abierto) return;

    // Localizador del Sistema Solar en el Brazo de Orión durante la transición
    if (camara.enIntroGalactica && camara.progresoIntro <= 0.68 && astroSol && astroSol.pantallaZ > 0 && astroSol.pantallaZ < 1) {
      var alfa = 1 - M.clamp((camara.progresoIntro - 0.45) / 0.23, 0, 1);
      var sx = astroSol.pantallaX, sy = astroSol.pantallaY;
      var pulso = 1 + 0.14 * Math.sin(ahoraMs * 0.006);

      ctx2d.save();
      ctx2d.strokeStyle = 'rgba(0,229,255,' + (0.82 * alfa) + ')';
      ctx2d.lineWidth = 1.8;
      ctx2d.beginPath(); ctx2d.arc(sx, sy, 13 * pulso, 0, Math.PI * 2); ctx2d.stroke();

      ctx2d.strokeStyle = 'rgba(255,215,110,' + (0.70 * alfa) + ')';
      ctx2d.lineWidth = 1.2;
      ctx2d.beginPath(); ctx2d.arc(sx, sy, 21 * pulso, 0, Math.PI * 2); ctx2d.stroke();

      var txt = 'SISTEMA SOLAR · BRAZO DE ORIÓN';
      ctx2d.font = 'bold 12px "Consolas", ui-monospace, monospace';
      var tw = ctx2d.measureText(txt).width + 20;
      var bx = M.clamp(sx + 20, 12, Math.max(12, w - tw - 12));
      var by = M.clamp(sy - 46, 76, Math.max(90, h - 150));
      ctx2d.strokeStyle = 'rgba(0,229,255,' + (0.68 * alfa) + ')';
      ctx2d.beginPath(); ctx2d.moveTo(sx + 10, sy - 9); ctx2d.lineTo(bx + (bx < sx ? tw : 0), by + 15); ctx2d.stroke();
      ctx2d.fillStyle = 'rgba(8,14,30,' + (0.88 * alfa) + ')';
      ctx2d.strokeStyle = 'rgba(0,229,255,' + (0.75 * alfa) + ')';
      ctx2d.beginPath();
      ctx2d.roundRect ? ctx2d.roundRect(bx, by, tw, 28, 6) : ctx2d.rect(bx, by, tw, 28);
      ctx2d.fill(); ctx2d.stroke();

      ctx2d.fillStyle = 'rgba(0,229,255,' + alfa + ')';
      ctx2d.textAlign = 'left'; ctx2d.textBaseline = 'middle';
      ctx2d.fillText(txt, bx + 10, by + 14);
      ctx2d.restore();
      return;
    }

    if (camara.estaEnTransicionIntro()) return;

    // Etiqueta hover en escritorio
    if (astroHover && astroHover !== astroSeleccionado && astroHover.pantallaZ > 0 && astroHover.pantallaZ < 1) {
      ctx2d.save();
      ctx2d.font = '600 13px "Segoe UI", system-ui, sans-serif';
      var lx = astroHover.pantallaX;
      var ly = astroHover.pantallaY - astroHover.radioPantalla - 14;
      var wE = ctx2d.measureText(astroHover.nombre).width + 24;
      ctx2d.fillStyle = 'rgba(8,13,27,0.92)';
      ctx2d.strokeStyle = 'rgba(0,229,255,0.72)';
      ctx2d.lineWidth = 1;
      ctx2d.beginPath();
      ctx2d.roundRect ? ctx2d.roundRect(lx - wE * 0.5, ly - 13, wE, 26, 6) : ctx2d.rect(lx - wE * 0.5, ly - 13, wE, 26);
      ctx2d.fill(); ctx2d.stroke();
      ctx2d.fillStyle = '#f2f6fc';
      ctx2d.textAlign = 'center'; ctx2d.textBaseline = 'middle';
      ctx2d.fillText(astroHover.nombre, lx, ly);
      ctx2d.restore();
    }

    // Retícula de selección usando reflexión espejo en 4 cuadrantes (scale ±1)
    if (astroSeleccionado && astroSeleccionado.pantallaZ > 0 && astroSeleccionado.pantallaZ < 1) {
      var r = Math.max(22, astroSeleccionado.radioPantalla * 0.92);
      var flips = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
      ctx2d.save();
      ctx2d.translate(astroSeleccionado.pantallaX, astroSeleccionado.pantallaY);
      ctx2d.strokeStyle = 'rgba(0,229,255,0.90)';
      ctx2d.lineWidth = 1.8;
      flips.forEach(function (f) {
        ctx2d.save();
        ctx2d.scale(f[0], f[1]);
        ctx2d.beginPath();
        ctx2d.moveTo(-r + 9, -r); ctx2d.lineTo(-r, -r); ctx2d.lineTo(-r, -r + 9);
        ctx2d.stroke();
        ctx2d.restore();
      });
      ctx2d.restore();
    }
  }

  function actualizarHUDFrame() {
    if (!cfg.MOSTRAR_HUD) return;
    var enTrans = camara.estaEnTransicionIntro();
    elIntroBar.classList.toggle('oculto', !enTrans);
    document.querySelectorAll('.oculto-en-intro').forEach(function (el) {
      el.classList.toggle('oculto', enTrans);
    });
    if (enTrans) elPanel.classList.add('oculto');
    else if (astroSeleccionado) elPanel.classList.remove('oculto');

    if (enTrans) {
      var etapa, prog, sub;
      if (camara.volviendoAIntro) {
        etapa = 'RETROCEDIENDO HACIA LA VÍA LÁCTEA...';
        prog = M.clamp(camara.tiempoRegreso / Math.max(0.25, cfg.DURACION_TRANSICION_REINICIO), 0, 1);
        sub = 'REGRESO CÓSMICO · ' + Math.max(0, Math.ceil(cfg.DURACION_TRANSICION_REINICIO - camara.tiempoRegreso)) + ' s';
      } else {
        if (camara.distancia > 16000) etapa = 'VÍA LÁCTEA (~105,700 años luz de diámetro)';
        else if (camara.distancia > 5500) etapa = 'ACERCAMIENTO AL BRAZO DE ORIÓN (~26,000 años luz del centro)';
        else if (camara.distancia > 1800) etapa = 'VECINDARIO SOLAR · NUBE DE OORT';
        else etapa = 'BIENVENIDO AL SISTEMA SOLAR (~30.1 UA)';
        prog = camara.progresoIntro;
        sub = 'TRANSICIÓN GALÁCTICA · ' + Math.max(0, Math.ceil(cfg.DURACION_INTRO_GALAXIA - camara.tiempoIntro)) + ' s';
      }
      elIntroStage.textContent = etapa;
      elIntroSub.textContent = sub;
      elIntroFill.style.width = (prog * 100) + '%';
    }

    var tel = [];
    if (camara.volviendoAIntro) tel.push('SOL -> VÍA LÁCTEA');
    else if (camara.enIntroGalactica) tel.push('VÍA LÁCTEA -> SOL');
    else if (camara.modoLibre) tel.push('CÁMARA LIBRE 3D (R: CENTRAR)');
    else if (camara.planetaEnfocado) tel.push('ENFOQUE: ' + camara.planetaEnfocado.nombre.toUpperCase());
    if (cfg.MODO_ESPEJO_3D) tel.push('ESPEJO 3D');
    tel.push('VEL: ' + cfg.VELOCIDAD_ORBITAL_GLOBAL.toFixed(2) + 'x');
    tel.push('FPS: ' + Math.round(fpsSuave));
    elTelemetry.textContent = tel.join(' | ');
  }

  // --------- Ciclo Principal ----------
  function loop(ahoraMs) {
    var dt = M.clamp((ahoraMs - ultimoMs) / 1000, 0, 0.1);
    ultimoMs = ahoraMs;
    if (dt > 0.001) fpsSuave = M.lerp(fpsSuave, 1 / dt, 0.08);

    if (cfg.SIMULACION_ACTIVA) {
      tiempoTotal += dt;
      actualizarSimulacion(dt);
    }

    engine.resize();
    actualizarMovimientoCamara(dt);
    camara.aplicar(dt, engine.width, engine.height);

    var gl = engine.gl;
    gl.clearColor(0.02, 0.031, 0.078, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.CULL_FACE);

    var rootWorld = Mat4.create();
    if (cfg.MODO_ESPEJO_3D) Mat4.scale(rootWorld, -1, 1, 1);

    renderEstrellasYGalaxia(rootWorld);
    renderPlanetasAnillosYLunas(rootWorld);
    renderSolYRadiacion(rootWorld);

    if (!videoPlayer.abierto && !camara.estaEnTransicionIntro()) {
      astroHover = buscarCuerpoEnPantalla(hoverMouseX, hoverMouseY);
    } else {
      astroHover = null;
    }

    renderCapa2D(ahoraMs);
    actualizarHUDFrame();
    videoPlayer.renderVisualizador(ahoraMs);

    requestAnimationFrame(loop);
  }

  // Arranque inicial idéntico al proyecto Processing
  camara.iniciarIntroGalactica();
  audioManager.iniciar();
  actualizarBotonesDock();
  actualizarUIEstadoAudio();
  requestAnimationFrame(loop);
})();
