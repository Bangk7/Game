// battle-sfx.js - Sprint 4 Web Audio SFX
// Load order: ... -> battle-sfx.js -> auto-battle-view.js
// IIFE export window.BattleSFX

(function (root) {
  'use strict';

  var STORAGE_MUTE_KEY = '3q_sfx_muted_v1';
  var THROTTLE_MS = 45;

  var ctx = null;
  var masterGain = null;
  var noiseBuffer = null;
  var muted = loadMuted();
  var lastPlay = { hit: 0, crit: 0, heal: 0 };
  var unlockAttached = false;

  // ============================================================
  // PERSISTENCE
  // ============================================================

  function loadMuted() {
    try {
      var v = root.localStorage.getItem(STORAGE_MUTE_KEY);
      return v === '1' || v === 'true';
    } catch (e) {
      return false;
    }
  }

  function saveMuted() {
    try {
      root.localStorage.setItem(STORAGE_MUTE_KEY, muted ? '1' : '0');
    } catch (e) {}
  }

  // ============================================================
  // AUDIO CONTEXT LIFECYCLE
  // ============================================================

  function getCtx() {
    if (ctx) return ctx;
    try {
      var AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    } catch (e) {
      ctx = null;
    }
    return ctx;
  }

  function getMaster() {
    if (masterGain) return masterGain;
    var c = getCtx();
    if (!c) return null;
    try {
      masterGain = c.createGain();
      masterGain.gain.value = 0.6;
      masterGain.connect(c.destination);
    } catch (e) {
      masterGain = null;
    }
    return masterGain;
  }

  function getNoise() {
    if (noiseBuffer) return noiseBuffer;
    var c = getCtx();
    if (!c) return null;
    try {
      var sr = c.sampleRate;
      var len = Math.floor(sr * 0.5);
      var buf = c.createBuffer(1, len, sr);
      var data = buf.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      noiseBuffer = buf;
    } catch (e) {
      noiseBuffer = null;
    }
    return noiseBuffer;
  }

  function unlock() {
    var c = getCtx();
    if (!c) return;
    if (c.state === 'suspended') {
      try {
        var p = c.resume();
        if (p && typeof p.catch === 'function') p.catch(function () {});
      } catch (e) {}
    }
  }

  function attachUnlockOnce() {
    if (unlockAttached) return;
    unlockAttached = true;
    var onGesture = function () { unlock(); };
    try {
      document.addEventListener('pointerdown', onGesture, { once: true });
      document.addEventListener('touchstart', onGesture, { once: true, passive: true });
    } catch (e) {}
  }

  function attachLifecycle() {
    try {
      document.addEventListener('visibilitychange', function () {
        if (!ctx) return;
        if (document.hidden) {
          try { ctx.suspend(); } catch (e) {}
        } else if (!muted) {
          try { ctx.resume(); } catch (e) {}
        }
      });
    } catch (e) {}

    try {
      root.addEventListener('pagehide', function () {
        if (!ctx) return;
        try { ctx.suspend(); } catch (e) {}
      });
    } catch (e) {}
  }

  // ============================================================
  // MUTE STATE
  // ============================================================

  function isMuted() { return muted; }

  function setMuted(v) {
    muted = !!v;
    saveMuted();
  }

  function toggleMute() {
    muted = !muted;
    saveMuted();
    return muted;
  }

  // ============================================================
  // THROTTLE
  // ============================================================

  function nowMs() {
    if (typeof performance !== 'undefined' && performance.now) return performance.now();
    return Date.now();
  }

  function throttle(key, minMs) {
    var t = nowMs();
    if (t - lastPlay[key] < minMs) return false;
    lastPlay[key] = t;
    return true;
  }

  // ============================================================
  // PLAY HELPERS
  // ============================================================

  function playClick() {
    if (muted) return;
    var c = getCtx(); if (!c) return;
    var mg = getMaster(); if (!mg) return;
    var t = c.currentTime;
    try {
      var osc = c.createOscillator();
      var g = c.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1100, t);
      osc.frequency.exponentialRampToValueAtTime(700, t + 0.03);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
      osc.connect(g); g.connect(mg);
      osc.start(t); osc.stop(t + 0.06);
    } catch (e) {}
  }

  function playHit() {
    if (muted) return;
    if (!throttle('hit', THROTTLE_MS)) return;
    var c = getCtx(); if (!c) return;
    var mg = getMaster(); if (!mg) return;
    var nb = getNoise(); if (!nb) return;
    var t = c.currentTime;
    try {
      var src = c.createBufferSource();
      src.buffer = nb;
      var bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 900;
      bp.Q.value = 1.2;
      var g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.18, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
      src.connect(bp); bp.connect(g); g.connect(mg);
      src.start(t); src.stop(t + 0.1);
    } catch (e) {}
  }

  function playCrit() {
    if (muted) return;
    if (!throttle('crit', THROTTLE_MS)) return;
    var c = getCtx(); if (!c) return;
    var mg = getMaster(); if (!mg) return;
    var nb = getNoise(); if (!nb) return;
    var t = c.currentTime;
    try {
      var src = c.createBufferSource();
      src.buffer = nb;
      var lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 500;
      var g1 = c.createGain();
      g1.gain.setValueAtTime(0.0001, t);
      g1.gain.exponentialRampToValueAtTime(0.22, t + 0.008);
      g1.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      src.connect(lp); lp.connect(g1); g1.connect(mg);
      src.start(t); src.stop(t + 0.16);

      var osc = c.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(180, t);
      osc.frequency.exponentialRampToValueAtTime(420, t + 0.06);
      osc.frequency.exponentialRampToValueAtTime(280, t + 0.14);
      var g2 = c.createGain();
      g2.gain.setValueAtTime(0.0001, t);
      g2.gain.exponentialRampToValueAtTime(0.14, t + 0.01);
      g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      osc.connect(g2); g2.connect(mg);
      osc.start(t); osc.stop(t + 0.16);
    } catch (e) {}
  }

  function playSkill() {
    if (muted) return;
    var c = getCtx(); if (!c) return;
    var mg = getMaster(); if (!mg) return;
    var t = c.currentTime;
    try {
      var osc = c.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(300, t);
      osc.frequency.exponentialRampToValueAtTime(900, t + 0.18);

      var lfo = c.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 18;
      var lfoGain = c.createGain();
      lfoGain.gain.value = 15;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      var g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.13, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);

      osc.connect(g); g.connect(mg);
      osc.start(t); lfo.start(t);
      osc.stop(t + 0.24); lfo.stop(t + 0.24);
    } catch (e) {}
  }

  function playHeal() {
    if (muted) return;
    if (!throttle('heal', THROTTLE_MS)) return;
    var c = getCtx(); if (!c) return;
    var mg = getMaster(); if (!mg) return;
    var t = c.currentTime;
    var notes = [523.25, 659.25, 783.99];
    for (var i = 0; i < notes.length; i++) {
      try {
        var osc = c.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = notes[i];
        var g = c.createGain();
        var start = t + i * 0.045;
        g.gain.setValueAtTime(0.0001, start);
        g.gain.exponentialRampToValueAtTime(0.09, start + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 0.06);
        osc.connect(g); g.connect(mg);
        osc.start(start); osc.stop(start + 0.07);
      } catch (e) {}
    }
  }

  function playVictory() {
    if (muted) return;
    var c = getCtx(); if (!c) return;
    var mg = getMaster(); if (!mg) return;
    var t = c.currentTime;
    var notes = [523.25, 659.25, 783.99];
    for (var i = 0; i < notes.length; i++) {
      try {
        var osc = c.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = notes[i];
        var g = c.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.07, t + 0.05);
        g.gain.setValueAtTime(0.07, t + 0.28);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
        osc.connect(g); g.connect(mg);
        osc.start(t); osc.stop(t + 0.48);
      } catch (e) {}
    }
  }

  function playDefeat() {
    if (muted) return;
    var c = getCtx(); if (!c) return;
    var mg = getMaster(); if (!mg) return;
    var t = c.currentTime;

    try {
      var osc1 = c.createOscillator();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(261.63, t);
      osc1.frequency.exponentialRampToValueAtTime(196.00, t + 0.4);
      var g1 = c.createGain();
      g1.gain.setValueAtTime(0.0001, t);
      g1.gain.exponentialRampToValueAtTime(0.1, t + 0.05);
      g1.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      osc1.connect(g1); g1.connect(mg);
      osc1.start(t); osc1.stop(t + 0.45);
    } catch (e) {}

    try {
      var osc2 = c.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(196.00, t);
      osc2.frequency.exponentialRampToValueAtTime(146.83, t + 0.4);
      var g2 = c.createGain();
      g2.gain.setValueAtTime(0.0001, t);
      g2.gain.exponentialRampToValueAtTime(0.08, t + 0.05);
      g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      osc2.connect(g2); g2.connect(mg);
      osc2.start(t); osc2.stop(t + 0.45);
    } catch (e) {}
  }

  // ============================================================
  // INIT
  // ============================================================

  attachUnlockOnce();
  attachLifecycle();

  root.BattleSFX = {
    unlock: unlock,
    isMuted: isMuted,
    setMuted: setMuted,
    toggleMute: toggleMute,
    playClick: playClick,
    playHit: playHit,
    playCrit: playCrit,
    playSkill: playSkill,
    playHeal: playHeal,
    playVictory: playVictory,
    playDefeat: playDefeat
  };
})(typeof window !== 'undefined' ? window : global);
