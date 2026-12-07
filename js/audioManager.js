'use strict';
// ============================================================================
// audioManager.js — Orquestador de audio HTML5: Introducción inicial (1 vez),
//                   Sountrack.mp3 en bucle, narración por planeta, silencio
//                   total durante video y botón Mutear Audio
// ============================================================================

window.COSMOS = window.COSMOS || {};

COSMOS.AudioManager = function (onStateChange) {
  this.onStateChange = onStateChange || function () {};
  this.introAudio = null;
  this.soundtrackAudio = null;
  this.astroAudio = null;

  this.inicializado = false;
  this.introFinalizada = false;
  this.enVideoActualmente = false;
  this.pausadaIntroPorMute = false;
  this.esperandoGestoUsuario = false;
};

COSMOS.AudioManager.prototype.notificar = function () {
  this.onStateChange();
};

COSMOS.AudioManager.prototype.iniciar = function () {
  if (this.inicializado) return;
  this.inicializado = true;

  var cfg = COSMOS.CONFIG;
  this.soundtrackAudio = new Audio(cfg.RUTA_AUDIO_SOUNDTRACK);
  this.soundtrackAudio.loop = true;
  this.soundtrackAudio.volume = cfg.VOLUMEN_SOUNDTRACK;
  this.soundtrackAudio.preload = 'auto';

  this.reproducirIntroDesdeCero();
};

COSMOS.AudioManager.prototype.reiniciarIntro = function () {
  if (!this.inicializado) {
    this.iniciar();
    return;
  }
  this.reproducirIntroDesdeCero();
};

COSMOS.AudioManager.prototype.reproducirIntroDesdeCero = function () {
  var self = this;
  var cfg = COSMOS.CONFIG;
  this.pausadaIntroPorMute = false;
  this.cerrarAstro();
  this.cerrarIntro();

  if (this.soundtrackAudio) {
    try {
      this.soundtrackAudio.pause();
      this.soundtrackAudio.currentTime = 0;
    } catch (e) {}
  }

  if (!cfg.ACTIVAR_AUDIO) {
    this.introFinalizada = true;
    this.esperandoGestoUsuario = false;
    this.notificar();
    return;
  }

  var intro = new Audio(cfg.RUTA_AUDIO_INTRO);
  intro.volume = cfg.VOLUMEN_NARRACION;
  intro.preload = 'auto';
  intro.addEventListener('ended', function () {
    if (self.introAudio !== intro) return;
    self.cerrarIntro();
    self.introFinalizada = true;
    if (COSMOS.CONFIG.ACTIVAR_AUDIO && !self.enVideoActualmente) {
      self.asegurarSoundtrackEnBucle();
    }
    self.notificar();
  });
  intro.addEventListener('error', function () {
    if (self.introAudio !== intro) return;
    self.cerrarIntro();
    self.introFinalizada = true;
    if (COSMOS.CONFIG.ACTIVAR_AUDIO && !self.enVideoActualmente) {
      self.asegurarSoundtrackEnBucle();
    }
    self.notificar();
  });

  this.introAudio = intro;
  this.introFinalizada = false;

  var p = intro.play();
  if (p && typeof p.then === 'function') {
    p.then(function () {
      self.esperandoGestoUsuario = false;
      self.notificar();
    }).catch(function () {
      // El navegador bloqueó reproducción automática hasta el primer toque/clic
      self.esperandoGestoUsuario = true;
      self.notificar();
    });
  }
};

COSMOS.AudioManager.prototype.desbloquearConGesto = function () {
  if (!this.esperandoGestoUsuario || !COSMOS.CONFIG.ACTIVAR_AUDIO || this.enVideoActualmente) return;
  var self = this;
  this.esperandoGestoUsuario = false;
  if (!this.introFinalizada && this.introAudio) {
    var p = this.introAudio.play();
    if (p && p.catch) p.catch(function () {});
  } else if (!this.estaSonandoAstro()) {
    this.asegurarSoundtrackEnBucle();
  }
  self.notificar();
};

COSMOS.AudioManager.prototype.asegurarSoundtrackEnBucle = function () {
  var cfg = COSMOS.CONFIG;
  if (!cfg.ACTIVAR_AUDIO || this.enVideoActualmente || !this.soundtrackAudio) return;
  this.soundtrackAudio.loop = true;
  this.soundtrackAudio.volume = cfg.VOLUMEN_SOUNDTRACK;
  if (this.soundtrackAudio.paused) {
    var self = this;
    var p = this.soundtrackAudio.play();
    if (p && p.catch) {
      p.catch(function () {
        self.esperandoGestoUsuario = true;
        self.notificar();
      });
    }
  }
};

COSMOS.AudioManager.prototype.reproducirAudioAstro = function (astro) {
  if (!this.inicializado || !astro || this.enVideoActualmente) return;
  this.esperandoGestoUsuario = false;

  if (!COSMOS.CONFIG.ACTIVAR_AUDIO) {
    if (this.introAudio) {
      this.cerrarIntro();
      this.introFinalizada = true;
    }
    this.pausadaIntroPorMute = false;
    this.cerrarAstro();
    return;
  }

  if (!astro.rutaAudio) return;

  if (this.introAudio) {
    this.cerrarIntro();
    this.introFinalizada = true;
  }
  this.pausadaIntroPorMute = false;
  if (this.soundtrackAudio && !this.soundtrackAudio.paused) {
    this.soundtrackAudio.pause();
  }
  this.cerrarAstro();

  var self = this;
  var a = new Audio(astro.rutaAudio);
  a.volume = COSMOS.CONFIG.VOLUMEN_NARRACION;
  a.addEventListener('ended', function () {
    if (self.astroAudio !== a) return;
    self.cerrarAstro();
    if (COSMOS.CONFIG.ACTIVAR_AUDIO && !self.enVideoActualmente) {
      self.asegurarSoundtrackEnBucle();
    }
    self.notificar();
  });
  this.astroAudio = a;
  var p = a.play();
  if (p && p.catch) p.catch(function () {});
  this.notificar();
};

COSMOS.AudioManager.prototype.setVideoAbierto = function (abierto) {
  this.enVideoActualmente = !!abierto;
  if (abierto) {
    this.esperandoGestoUsuario = false;
    if (this.introAudio) {
      this.cerrarIntro();
      this.introFinalizada = true;
    }
    this.pausadaIntroPorMute = false;
    this.cerrarAstro();
    if (this.soundtrackAudio && !this.soundtrackAudio.paused) {
      this.soundtrackAudio.pause();
    }
  } else if (COSMOS.CONFIG.ACTIVAR_AUDIO) {
    this.asegurarSoundtrackEnBucle();
  }
  this.notificar();
};

COSMOS.AudioManager.prototype.alternarMute = function () {
  this.setMute(COSMOS.CONFIG.ACTIVAR_AUDIO);
};

COSMOS.AudioManager.prototype.setMute = function (silenciar) {
  COSMOS.CONFIG.ACTIVAR_AUDIO = !silenciar;
  if (silenciar) {
    this.esperandoGestoUsuario = false;
    if (this.introAudio && !this.introFinalizada) {
      if (!this.introAudio.paused || this.introAudio.currentTime > 0) {
        this.pausadaIntroPorMute = true;
      }
      try { this.introAudio.pause(); } catch (e) {}
    }
    this.cerrarAstro();
    if (this.soundtrackAudio && !this.soundtrackAudio.paused) {
      try { this.soundtrackAudio.pause(); } catch (e) {}
    }
  } else if (!this.enVideoActualmente) {
    if (!this.introFinalizada && this.introAudio && this.pausadaIntroPorMute) {
      this.pausadaIntroPorMute = false;
      this.introAudio.volume = COSMOS.CONFIG.VOLUMEN_NARRACION;
      var p = this.introAudio.play();
      if (p && p.catch) p.catch(function () {});
    } else {
      this.pausadaIntroPorMute = false;
      this.asegurarSoundtrackEnBucle();
    }
  }
  this.notificar();
};

COSMOS.AudioManager.prototype.estaMuteado = function () { return !COSMOS.CONFIG.ACTIVAR_AUDIO; };
COSMOS.AudioManager.prototype.estaSonandoIntro = function () {
  return COSMOS.CONFIG.ACTIVAR_AUDIO && !!this.introAudio && !this.introFinalizada && !this.introAudio.paused;
};
COSMOS.AudioManager.prototype.estaSonandoAstro = function () {
  return COSMOS.CONFIG.ACTIVAR_AUDIO && !!this.astroAudio && !this.astroAudio.paused;
};
COSMOS.AudioManager.prototype.estaSonandoSoundtrack = function () {
  return COSMOS.CONFIG.ACTIVAR_AUDIO && !!this.soundtrackAudio && !this.soundtrackAudio.paused;
};

COSMOS.AudioManager.prototype.cerrarIntro = function () {
  if (this.introAudio) {
    try { this.introAudio.pause(); this.introAudio.src = ''; } catch (e) {}
    this.introAudio = null;
  }
};

COSMOS.AudioManager.prototype.cerrarAstro = function () {
  if (this.astroAudio) {
    try { this.astroAudio.pause(); this.astroAudio.src = ''; } catch (e) {}
    this.astroAudio = null;
  }
};
