'use strict';
// ============================================================================
// videoPlayer.js — Reproductor interactivo de video educativo infantil con
//                  controles de pausa, rebobinar/adelantar ±5s, maximizar,
//                  barra de progreso y visualizador animado si solo hay audio
// ============================================================================

window.COSMOS = window.COSMOS || {};

COSMOS.VideoPlayer = function (audioManager) {
  this.audioManager = audioManager;
  this.abierto = false;
  this.maximizado = false;
  this.soloAudio = false;
  this.astroActual = null;
  this.tiempoApertura = 0;

  this.modal = document.getElementById('video-modal');
  this.card = document.getElementById('video-card');
  this.videoEl = document.getElementById('cosmos-video');
  this.visCanvas = document.getElementById('video-visualizer');
  this.visCtx = this.visCanvas.getContext('2d');
  this.pauseBadge = document.getElementById('video-pause-badge');

  this.dotEl = document.getElementById('video-astro-dot');
  this.titleEl = document.getElementById('video-title');
  this.subEl = document.getElementById('video-subtitle');
  this.tCurrEl = document.getElementById('video-time-curr');
  this.tDurEl = document.getElementById('video-time-dur');
  this.progressEl = document.getElementById('video-progress');
  this.progressFill = document.getElementById('video-progress-fill');
  this.progressKnob = document.getElementById('video-progress-knob');

  this.btnPlay = document.getElementById('vid-play');
  this.btnPlayText = document.getElementById('vid-play-text');
  this.btnRewind = document.getElementById('vid-rewind');
  this.btnForward = document.getElementById('vid-forward');
  this.btnMax = document.getElementById('vid-max');
  this.btnMaxText = document.getElementById('vid-max-text');
  this.btnCloseTop = document.getElementById('vid-close-top');
  this.btnCloseBottom = document.getElementById('vid-close-bottom');

  this.barrasOnda = new Float32Array(26);
  this.arrastrandoBarra = false;
  this.bindEvents();
};

COSMOS.VideoPlayer.prototype.bindEvents = function () {
  var self = this;
  var v = this.videoEl;

  this.btnCloseTop.addEventListener('click', function () { self.cerrar(); });
  this.btnCloseBottom.addEventListener('click', function () { self.cerrar(); });
  this.btnPlay.addEventListener('click', function () { self.alternarPausa(); });
  this.btnRewind.addEventListener('click', function () { self.saltar(-5); });
  this.btnForward.addEventListener('click', function () { self.saltar(5); });
  this.btnMax.addEventListener('click', function () { self.alternarMaximizar(); });
  this.visCanvas.addEventListener('click', function () { self.alternarPausa(); });
  v.addEventListener('click', function () { self.alternarPausa(); });

  this.modal.addEventListener('click', function (e) {
    if (e.target === self.modal) self.cerrar();
  });

  v.addEventListener('loadedmetadata', function () {
    self.soloAudio = (v.videoWidth === 0 || v.videoHeight === 0);
    self.actualizarVisibilidadVisualizador();
    self.actualizarTiempos();
  });
  v.addEventListener('timeupdate', function () { self.actualizarTiempos(); });
  v.addEventListener('play', function () { self.actualizarEstadoBotones(); });
  v.addEventListener('pause', function () { self.actualizarEstadoBotones(); });
  v.addEventListener('ended', function () { self.actualizarEstadoBotones(); });

  var seekPointer = function (clientX) {
    var rect = self.progressEl.getBoundingClientRect();
    var p = COSMOS.MathUtil.clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 0.996);
    if (isFinite(v.duration) && v.duration > 0) {
      v.currentTime = p * v.duration;
      self.actualizarTiempos();
    }
  };
  this.progressEl.addEventListener('pointerdown', function (e) {
    self.arrastrandoBarra = true;
    seekPointer(e.clientX);
  });
  window.addEventListener('pointermove', function (e) {
    if (self.arrastrandoBarra && self.abierto) seekPointer(e.clientX);
  });
  window.addEventListener('pointerup', function () {
    self.arrastrandoBarra = false;
  });
};

COSMOS.VideoPlayer.prototype.abrir = function (astro) {
  if (!astro || !astro.rutaVideo) return;
  this.astroActual = astro;
  this.abierto = true;
  this.maximizado = false;
  this.soloAudio = true;
  this.tiempoApertura = performance.now();

  this.audioManager.setVideoAbierto(true);

  this.dotEl.style.background = astro.colorHex;
  this.dotEl.style.boxShadow = '0 0 12px ' + astro.colorHex;
  this.titleEl.textContent = 'Video Educativo: ' + astro.nombre;
  this.subEl.textContent = 'Cine Espacial Interactivo  |  ' + astro.subtitulo;

  this.card.classList.remove('maximizado');
  this.btnMaxText.textContent = 'Maximizar';
  this.modal.classList.remove('oculto');
  this.modal.setAttribute('aria-hidden', 'false');

  var v = this.videoEl;
  v.pause();
  v.src = astro.rutaVideo;
  v.load();
  this.actualizarVisibilidadVisualizador();
  var p = v.play();
  if (p && p.catch) p.catch(function () {});
  this.actualizarEstadoBotones();
  this.actualizarTiempos();
};

COSMOS.VideoPlayer.prototype.cerrar = function () {
  if (!this.abierto) return;
  this.abierto = false;
  this.maximizado = false;
  this.videoEl.pause();
  this.videoEl.removeAttribute('src');
  this.videoEl.load();
  this.modal.classList.add('oculto');
  this.modal.setAttribute('aria-hidden', 'true');
  this.audioManager.setVideoAbierto(false);
};

COSMOS.VideoPlayer.prototype.alternarPausa = function () {
  var v = this.videoEl;
  if (v.ended) {
    v.currentTime = 0;
    v.play();
  } else if (v.paused) {
    v.play();
  } else {
    v.pause();
  }
  this.actualizarEstadoBotones();
};

COSMOS.VideoPlayer.prototype.saltar = function (seg) {
  var v = this.videoEl;
  var dur = isFinite(v.duration) && v.duration > 0 ? v.duration : (v.currentTime + 10);
  v.currentTime = COSMOS.MathUtil.clamp(v.currentTime + seg, 0, Math.max(0, dur - 0.1));
  this.actualizarTiempos();
};

COSMOS.VideoPlayer.prototype.alternarMaximizar = function () {
  this.maximizado = !this.maximizado;
  this.card.classList.toggle('maximizado', this.maximizado);
  this.btnMaxText.textContent = this.maximizado ? 'Restaurar' : 'Maximizar';
};

COSMOS.VideoPlayer.prototype.actualizarVisibilidadVisualizador = function () {
  if (this.soloAudio) {
    this.videoEl.classList.add('oculto');
    this.visCanvas.classList.remove('oculto');
  } else {
    this.videoEl.classList.remove('oculto');
    this.visCanvas.classList.add('oculto');
  }
};

COSMOS.VideoPlayer.prototype.actualizarEstadoBotones = function () {
  var v = this.videoEl;
  var iconPlay = this.btnPlay.querySelector('.vid-ico');
  if (v.ended) {
    this.btnPlayText.textContent = 'Repetir';
    iconPlay.textContent = '↻';
    this.pauseBadge.classList.remove('oculto');
  } else if (v.paused) {
    this.btnPlayText.textContent = 'Reproducir';
    iconPlay.textContent = '▶';
    this.pauseBadge.classList.remove('oculto');
  } else {
    this.btnPlayText.textContent = 'Pausar';
    iconPlay.textContent = '❚❚';
    this.pauseBadge.classList.add('oculto');
  }
};

COSMOS.VideoPlayer.prototype.actualizarTiempos = function () {
  var v = this.videoEl;
  var curr = isFinite(v.currentTime) ? v.currentTime : 0;
  var dur = isFinite(v.duration) && v.duration > 0 ? v.duration : 0;
  var pct = dur > 0 ? COSMOS.MathUtil.clamp((curr / dur) * 100, 0, 100) : 0;
  this.tCurrEl.textContent = this.formatear(curr);
  this.tDurEl.textContent = this.formatear(dur);
  this.progressFill.style.width = pct + '%';
  this.progressKnob.style.left = pct + '%';
};

COSMOS.VideoPlayer.prototype.formatear = function (s) {
  if (!isFinite(s) || s < 0) s = 0;
  var tot = Math.floor(s);
  var m = Math.floor(tot / 60);
  var r = tot % 60;
  return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
};

COSMOS.VideoPlayer.prototype.renderVisualizador = function (ahoraMs) {
  if (!this.abierto || !this.soloAudio || !this.astroActual) return;
  var c = this.visCanvas;
  var w = c.clientWidth || 400;
  var h = c.clientHeight || 240;
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  var ctx = this.visCtx;
  ctx.clearRect(0, 0, w, h);

  var t = ahoraMs * 0.001;
  var cx = w * 0.5, cy = h * 0.43;

  // Estrellas de fondo
  for (var i = 0; i < 24; i++) {
    var sx = 24 + ((i * 97) % Math.max(40, w - 48));
    var sy = 20 + ((i * 53) % Math.max(40, h - 70));
    var a = 0.35 + 0.45 * Math.sin(t * 2.2 + i);
    ctx.fillStyle = 'rgba(170,230,255,' + a.toFixed(2) + ')';
    ctx.beginPath();
    ctx.arc(sx, sy, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  var rBase = Math.min(w, h) * 0.17;
  var pulso = 1 + 0.06 * Math.sin(t * 2.8);

  // Halos y esfera del astro
  ctx.fillStyle = 'rgba(0,229,255,0.14)';
  ctx.beginPath(); ctx.arc(cx, cy, rBase * 1.55 * pulso, 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = this.astroActual.colorHex;
  ctx.beginPath(); ctx.arc(cx, cy, rBase, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Barras de audio animadas cyan -> dorado
  var pausado = this.videoEl.paused;
  var n = this.barrasOnda.length;
  var totalW = Math.min(w * 0.65, 420);
  var step = totalW / n;
  var bw = step * 0.68;
  var bx0 = cx - totalW * 0.5;
  var baseY = h - 46;
  for (var j = 0; j < n; j++) {
    var target = pausado ? 4 : (8 + 26 * (0.5 + 0.5 * Math.sin(t * 6.5 + j * 0.65)) * (0.55 + 0.45 * Math.cos(t * 2.9 - j * 0.3)));
    this.barrasOnda[j] += (target - this.barrasOnda[j]) * 0.25;
    var ratio = j / (n - 1);
    var cr = Math.round(COSMOS.MathUtil.lerp(0, 255, ratio));
    var cg = Math.round(COSMOS.MathUtil.lerp(229, 200, ratio));
    var cb = Math.round(COSMOS.MathUtil.lerp(255, 65, ratio));
    ctx.fillStyle = 'rgba(' + cr + ',' + cg + ',' + cb + ',0.88)';
    ctx.fillRect(bx0 + j * step, baseY - this.barrasOnda[j], bw, this.barrasOnda[j]);
  }

  var msg = (ahoraMs - this.tiempoApertura) < 900
    ? ('Cargando video de ' + this.astroActual.nombre + '...')
    : ('Narración Audiovisual de ' + this.astroActual.nombre + ' (Audio activo)');
  ctx.fillStyle = '#f2f6fc';
  ctx.font = 'bold 16px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(msg, cx, h - 18);
};
