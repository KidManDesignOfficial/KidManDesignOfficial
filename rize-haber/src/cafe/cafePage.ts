/**
 * "Çay Bahçem": Rize'de bir çay bahçesi işletme oyunu. İzometrik (2.5B) sahne, HTML5 Canvas ile
 * kodla çizilir; harici görsel, yazı tipi ya da ağ isteği yoktur.
 *
 * Sayfa WebView (web'de iframe) içinde çalışır. Kurallar `cafeEngine.ts` içindedir; bu dosya çizim,
 * dokunma, arayüz ve kayıttan sorumludur. Kayıt iki yerde tutulur: sayfanın localStorage'ı ve
 * uygulamanın AsyncStorage'ı (köprüyle). Açılışta daha yeni olan kullanılır.
 */
import { CAFE_ENGINE_JS } from './cafeEngine.ts';

/** Sayfaya gönderilen komutlar. */
export type CafeCommand =
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'insets'; top: number; bottom: number; reduced: boolean };

/** Sayfadan gelen iletiler. */
export type CafeMessage =
  | { type: 'ready' }
  | { type: 'save'; data: unknown }
  | { type: 'haptic'; kind: 'tap' | 'press' | 'success' }
  | { type: 'close' }
  | { type: 'error'; reason: string };

export const CAFE_PAGE_JS = String.raw`
(function () {
  'use strict';
  var E = CafeEngine, L = E.LAYOUT, O = window.__CAFE_OPTS || {};
  var KEY = 'rizehaber.cafe.v1';

  function post(m) {
    var s = JSON.stringify(m);
    try {
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s);
      else if (window.parent && window.parent !== window) window.parent.postMessage(s, '*');
    } catch (e) {}
  }
  window.onerror = function (msg) { post({ type: 'error', reason: String(msg).slice(0, 200) }); };

  // ——— Kayıt ———
  function readLocal() { try { var r = localStorage.getItem(KEY); return r ? JSON.parse(r) : null; } catch (e) { return null; } }
  var save = (function () {
    var a = O.save ? E.sanitize(O.save) : null, b = readLocal();
    b = b ? E.sanitize(b) : null;
    if (a && b) return b.savedAt > a.savedAt ? b : a;
    return a || b || E.sanitize(null);
  })();
  var world = E.createWorld(save, Math.random);
  save = world.save;
  function persist() {
    save = world.save;
    save.savedAt = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {}
    post({ type: 'save', data: save });
  }

  // ——— Ses (Web Audio ile kısa tınılar; dosya yok) ———
  var AC = null;
  function tone(f, d, type, vol, delay) {
    var t0 = AC.currentTime + (delay || 0), o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(g); g.connect(AC.destination); o.start(t0); o.stop(t0 + d + 0.02);
  }
  function sfx(k) {
    if (world.save.muted) return;
    try {
      if (!AC) { var C = window.AudioContext || window.webkitAudioContext; if (!C) return; AC = new C(); }
      if (AC.state === 'suspended') AC.resume();
      if (k === 'coin') { tone(1320, 0.09, 'sine', 0.07); tone(1760, 0.16, 'sine', 0.06, 0.07); }
      else if (k === 'serve') { tone(880, 0.07, 'triangle', 0.06); tone(1175, 0.1, 'triangle', 0.05, 0.06); }
      else if (k === 'ready') tone(1046, 0.08, 'sine', 0.035);
      else if (k === 'angry') { tone(233, 0.2, 'sawtooth', 0.025); tone(185, 0.25, 'sawtooth', 0.02, 0.12); }
      else if (k === 'buy') { tone(784, 0.08, 'sine', 0.05); tone(988, 0.08, 'sine', 0.05, 0.07); tone(1318, 0.14, 'sine', 0.05, 0.14); }
      else tone(660, 0.05, 'triangle', 0.04);
    } catch (e) {}
  }
  function haptic(kind) { post({ type: 'haptic', kind: kind }); }

  // ——— Tuval ve izometrik izdüşüm ———
  var cv = document.getElementById('c'), ctx = cv.getContext('2d');
  var bg = document.createElement('canvas'), bgx = bg.getContext('2d');
  var W = 0, H = 0, DPR = 1, TW = 60, TH = 30, S = 1, OX = 0, OY = 0;
  var insetTop = 0, insetBottom = 0, reduced = !!O.reduced;
  var slopeTop = 0, wallLine = 0, wire = null;

  function P(x, y, z) { return { x: OX + (x - y) * TW / 2, y: OY + (x + y) * TH / 2 - (z || 0) * TH }; }
  function poly(g, pts, fill, stroke, lw) {
    g.beginPath(); g.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
    g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 1; g.stroke(); }
  }
  /** Izgarada kutu: (x,y) köşe, w×d taban, h yükseklik, z taban yüksekliği (TH biriminde). */
  function box(g, x, y, w, d, h, z, top, left, right) {
    var z1 = z + h;
    poly(g, [P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, z1), P(x, y + d, z1)], left);
    poly(g, [P(x + w, y, z), P(x + w, y + d, z), P(x + w, y + d, z1), P(x + w, y, z1)], right);
    poly(g, [P(x, y, z1), P(x + w, y, z1), P(x + w, y + d, z1), P(x, y + d, z1)], top);
  }
  function circ(g, x, y, r, fill) { g.beginPath(); g.arc(x, y, Math.max(0.1, r), 0, Math.PI * 2); g.fillStyle = fill; g.fill(); }
  function ell(g, x, y, rx, ry, fill) { g.beginPath(); g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); }
  function rrect(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h); g.lineTo(x + r, y + h);
    g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
  }
  function srand(seed) { var s = seed; return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
  function fmt(n) { var s = String(Math.round(n)), o = ''; while (s.length > 3) { o = '.' + s.slice(-3) + o; s = s.slice(0, -3); } return s + o; }
  var NB = '\u00a0';

  // ——— İkramlar (simge çizimi; hem sahnede hem butonlarda kullanılır) ———
  function drawItem(g, id, x, y, size) {
    g.save(); g.translate(x, y); var k = size / 32; g.scale(k, k);
    if (id === 'cay') {
      ell(g, 0, 12, 12, 3.6, '#f6f2ea');
      g.strokeStyle = '#b9a88e'; g.lineWidth = 1; g.stroke();
      g.beginPath();
      g.moveTo(-7, -12); g.bezierCurveTo(-8, -4, -3, -2, -4, 3); g.bezierCurveTo(-5, 8, -6, 10, -5, 11);
      g.lineTo(5, 11); g.bezierCurveTo(6, 10, 5, 8, 4, 3); g.bezierCurveTo(3, -2, 8, -4, 7, -12); g.closePath();
      g.save(); g.clip();
      var tg = g.createLinearGradient(0, -8, 0, 11); tg.addColorStop(0, '#d9481f'); tg.addColorStop(1, '#7c1c0b');
      g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(-9, -13, 18, 5);
      g.fillStyle = tg; g.fillRect(-9, -8, 18, 20);
      g.fillStyle = 'rgba(255,255,255,.45)'; g.fillRect(-5.5, -7, 1.6, 15);
      g.restore();
      g.strokeStyle = 'rgba(90,70,60,.7)'; g.lineWidth = 1; g.stroke();
      ell(g, 0, -12, 7, 1.4, 'rgba(255,255,255,.7)');
    } else if (id === 'simit') {
      ell(g, 0, 7, 14, 4, 'rgba(0,0,0,.12)');
      g.beginPath(); g.ellipse(0, 0, 13, 10, 0, 0, Math.PI * 2); g.ellipse(0, 0, 5, 3.6, 0, 0, Math.PI * 2);
      g.fillStyle = '#7a3b14'; g.fill('evenodd');
      g.beginPath(); g.ellipse(0, -1.4, 11.5, 8.2, 0, Math.PI * 1.05, Math.PI * 1.95); g.strokeStyle = '#c8803f'; g.lineWidth = 2.2; g.stroke();
      g.beginPath(); g.ellipse(0, 0, 9, 6.6, 0, 0.2, 2.9); g.strokeStyle = 'rgba(40,15,0,.35)'; g.lineWidth = 1; g.stroke();
    } else if (id === 'borek') {
      ell(g, 0, 6, 15, 6, '#f2efe8');
      poly(g, [{ x: -12, y: -1 }, { x: 0, y: -7 }, { x: 12, y: -1 }, { x: 0, y: 5 }], '#f0c060');
      poly(g, [{ x: -12, y: -1 }, { x: 0, y: 5 }, { x: 0, y: 9 }, { x: -12, y: 3 }], '#d79a3a');
      poly(g, [{ x: 12, y: -1 }, { x: 0, y: 5 }, { x: 0, y: 9 }, { x: 12, y: 3 }], '#c4852b');
      g.strokeStyle = 'rgba(255,248,225,.9)'; g.lineWidth = 0.9;
      for (var i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(-6 + i * 3, -1 - i * 1.5 + 2); g.lineTo(6 + i * 3, -1 - i * 1.5 - 4); g.stroke(); }
      for (i = 0; i < 9; i++) circ(g, -6 + (i * 37 % 13), -4 + (i * 23 % 8), 0.9, '#fffdf6');
    } else if (id === 'muhlama') {
      g.fillStyle = '#6a3518'; g.fillRect(10, -2, 8, 3);
      ell(g, 0, 2, 14, 8.5, '#a65a28');
      ell(g, 0, 0.5, 12, 6.8, '#f2c14e');
      ell(g, -3, -0.5, 5, 2.6, '#fbe08c'); ell(g, 4, 2, 4, 2, '#fbe08c');
      g.strokeStyle = '#e9a92a'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(-6, 1); g.quadraticCurveTo(0, 5, 7, 0); g.stroke();
      ell(g, 0, 3, 14, 8.5, 'rgba(0,0,0,0)');
      g.beginPath(); g.ellipse(0, 2, 14, 8.5, 0, 0, Math.PI); g.strokeStyle = '#7d3f18'; g.lineWidth = 1.4; g.stroke();
    } else if (id === 'sutlac') {
      poly(g, [{ x: -12, y: -3 }, { x: 12, y: -3 }, { x: 9, y: 9 }, { x: -9, y: 9 }], '#a9552f');
      ell(g, 0, 9, 9, 2.2, '#8a4223');
      ell(g, 0, -3, 12, 4.2, '#f6ecd8');
      ell(g, -2, -3.4, 5.5, 2.2, '#d69a55'); ell(g, 4, -2.4, 3, 1.4, '#c98443');
      var nuts = [[-7, -3], [-3, -1.6], [2, -4.6], [6, -3], [0, -2.2], [-5, -4.4]];
      for (i = 0; i < nuts.length; i++) ell(g, nuts[i][0], nuts[i][1], 1.3, 0.9, '#7b4a22');
    }
    g.restore();
  }

  // ——— Karakterler ———
  var LOOKS = [
    { shirt: '#3b6ea5', pants: '#2d3340', skin: '#f1c7a0', hair: 'cap', hc: '#555049', mus: '#a19a92' },
    { shirt: '#b9475a', pants: '#3a2f3a', skin: '#f3d0b0', hair: 'scarf', hc: '#e2b93b', dot: '#b8321f' },
    { shirt: '#4f8a5b', pants: '#2b3a4a', skin: '#e8b98f', hair: 'short', hc: '#2b1d14' },
    { shirt: '#e39b3a', pants: '#3b3b55', skin: '#f6d5b8', hair: 'pony', hc: '#5a3620' },
    { shirt: '#6b5ca5', pants: '#2d2d2d', skin: '#d9a77f', hair: 'short', hc: '#151515', beard: true },
    { shirt: '#2f8f8a', pants: '#433a2e', skin: '#f0c39a', hair: 'scarf', hc: '#6d4aa8', dot: '#ffffff' }
  ];
  var WAITER = { shirt: '#f6f3ec', pants: '#24242b', skin: '#eabf96', hair: 'short', hc: '#2a1a10', vest: '#7a2230', mus: '#2a1a10' };
  var MUSIC = { shirt: '#20201f', pants: '#2b2b2b', skin: '#e9bd93', hair: 'cap', hc: '#2b2b2b', vest: '#5a1b1b', mus: '#3a2a20' };

  /** Kişi: ayak ucu (sx,sy). o: { walk, sit, facing, carry:[ürün], arm } */
  function drawPerson(g, sx, sy, lk, o) {
    var s = S * 0.92;
    g.save(); g.translate(sx, sy);
    ell(g, 0, 0, 13 * s, 5 * s, 'rgba(0,0,0,.2)');
    g.scale(s * (o.facing || 1), s);
    var ph = o.walk || 0, moving = o.walking;
    var hip = o.sit ? -15 : -16, bob = moving ? -Math.abs(Math.sin(ph)) * 2 : 0;
    g.translate(0, bob);
    g.fillStyle = lk.pants;
    if (o.sit) {
      g.fillRect(-4, hip - 3, 13, 5.5); g.fillRect(6, hip, 4.5, 15);
      g.fillStyle = '#2a211c'; g.fillRect(5.5, -2, 7, 3);
    } else {
      var sw = moving ? Math.sin(ph) * 4 : 0;
      g.fillRect(-5 + sw, hip, 4.5, 15.5); g.fillRect(0.5 - sw, hip, 4.5, 15.5);
      g.fillStyle = '#2a211c'; g.fillRect(-5.5 + sw, -1.5, 6, 2.5); g.fillRect(0 - sw, -1.5, 6, 2.5);
    }
    var top = hip - 21;
    rrect(g, -8.5, top, 17, 23, 6); g.fillStyle = lk.shirt; g.fill();
    if (lk.vest) { g.fillStyle = lk.vest; g.fillRect(-8.5, top + 5, 6, 16); g.fillRect(2.5, top + 5, 6, 16); }
    // kol
    g.fillStyle = lk.vest && !o.carry ? lk.shirt : lk.shirt;
    g.save(); g.translate(3, top + 5);
    var arm = o.carry && o.carry.length ? -1.25 : o.arm !== undefined ? o.arm : moving ? Math.sin(ph) * 0.5 : 0.15;
    g.rotate(arm); rrect(g, -2.5, 0, 5, 14, 2.5); g.fill();
    circ(g, 0, 14, 2.8, lk.skin);
    g.restore();
    if (o.carry && o.carry.length) {
      ell(g, 15, top + 0.5, 9, 2.6, '#c7884a');
      for (var i = 0; i < o.carry.length; i++) drawItem(g, o.carry[i], 11 + i * 8, top - 6, 13);
    }
    // baş
    var hy = top - 7;
    circ(g, 0, hy, 8, lk.skin);
    g.fillStyle = lk.hc;
    if (lk.hair === 'cap') {
      g.beginPath(); g.ellipse(-0.5, hy - 4, 9, 5, 0, Math.PI, 0); g.fill();
      g.beginPath(); g.ellipse(6.5, hy - 3.6, 5, 1.7, 0.1, 0, Math.PI * 2); g.fill();
    } else if (lk.hair === 'scarf') {
      g.beginPath(); g.arc(0, hy, 9.4, Math.PI * 0.85, Math.PI * 2.12); g.lineTo(-7, hy + 9); g.closePath(); g.fill();
      if (lk.dot) for (var d = 0; d < 5; d++) circ(g, -6 + d * 3, hy - 5 + (d % 2) * 3, 0.9, lk.dot);
    } else if (lk.hair === 'pony') {
      g.beginPath(); g.arc(0, hy - 1, 8.4, Math.PI, Math.PI * 2); g.fill(); circ(g, -8, hy + 1, 3.6, lk.hc);
    } else {
      g.beginPath(); g.arc(0, hy - 1, 8.4, Math.PI * 1.02, Math.PI * 1.98); g.fill(); g.fillRect(-8.4, hy - 2, 3.5, 5);
    }
    circ(g, 3.6, hy + 0.2, 1.05, '#2a1d15'); circ(g, 7, hy + 0.2, 0.95, '#2a1d15');
    if (lk.mus) { g.fillStyle = lk.mus; g.fillRect(3, hy + 3, 5.5, 1.6); }
    if (lk.beard) { g.fillStyle = lk.hc; g.beginPath(); g.arc(2, hy + 3, 6, 0.1, Math.PI * 0.9); g.fill(); }
    g.restore();
  }

  // ——— Sahne nesneleri ———
  function drawSemaver(g, p) {
    var s = S;
    g.save(); g.translate(p.x, p.y); g.scale(s, s);
    g.fillStyle = '#5b2d12'; g.fillRect(-9, -4, 18, 4);
    var gr = g.createLinearGradient(-12, 0, 12, 0);
    gr.addColorStop(0, '#6e3313'); gr.addColorStop(0.35, '#e8a466'); gr.addColorStop(0.6, '#c06a31'); gr.addColorStop(1, '#5f2b10');
    g.beginPath(); g.moveTo(-8, -4); g.bezierCurveTo(-15, -12, -14, -32, -8, -38); g.lineTo(8, -38); g.bezierCurveTo(14, -32, 15, -12, 8, -4); g.closePath();
    g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(70,30,10,.6)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-12.5, -20); g.lineTo(12.5, -20); g.stroke();
    g.fillStyle = '#d58a4f'; g.fillRect(10, -16, 7, 2.6); g.fillStyle = '#2a1a10'; g.fillRect(14, -19, 2, 3);
    g.fillStyle = '#8a4520'; g.fillRect(-6, -42, 12, 4);
    // demlik
    var y = -48;
    g.beginPath(); g.moveTo(-6, y - 1); g.quadraticCurveTo(-9, y + 7, -5, y + 7); g.lineTo(5, y + 7); g.quadraticCurveTo(9, y + 7, 6, y - 1); g.closePath();
    g.fillStyle = '#fbfaf6'; g.fill(); g.strokeStyle = '#c9c2b5'; g.stroke();
    g.beginPath(); g.moveTo(-6, y + 2); g.quadraticCurveTo(-12, y - 1, -12, y - 4); g.strokeStyle = '#e8e3da'; g.lineWidth = 2; g.stroke();
    circ(g, 0, y + 3, 2.2, '#c4352a'); circ(g, 0, y - 3, 1.6, '#c4352a');
    ell(g, 0, y - 1.5, 5.5, 1.6, '#e9e4da');
    g.restore();
  }
  function drawOcak(g, cooking) {
    var st = L.stations.ocak, z = 1.1;
    box(g, st.x - 0.33, st.y - 0.35, 0.66, 0.7, 0.55, z, '#3b3633', '#25211e', '#302b28');
    var a = P(st.x + 0.33, st.y - 0.15, z + 0.1), b = P(st.x + 0.33, st.y + 0.2, z + 0.1), c = P(st.x + 0.33, st.y + 0.2, z + 0.4), d = P(st.x + 0.33, st.y - 0.15, z + 0.4);
    var fl = 0.6 + 0.4 * Math.sin(anim * 13) * Math.sin(anim * 7.3);
    poly(g, [a, b, c, d], cooking ? 'rgba(255,' + Math.round(120 + 60 * fl) + ',40,.95)' : '#4a2a1a');
    var top = P(st.x, st.y, z + 0.55);
    ell(g, top.x, top.y, 13 * S, 6 * S, '#1d1a18');
    ell(g, top.x, top.y - 1.5 * S, 11 * S, 4.6 * S, cooking ? '#6c3a1c' : '#3a3633');
  }
  function drawDolap(g) {
    var st = L.stations.dolap, z = 1.1;
    box(g, st.x - 0.32, st.y - 0.3, 0.64, 0.6, 0.85, z, 'rgba(235,245,250,.95)', 'rgba(170,205,222,.92)', 'rgba(195,225,238,.92)');
    if (!E.isOpen(world.save, 'sutlac')) return;
    var p = P(st.x + 0.1, st.y + 0.05, z + 0.25);
    drawItem(g, 'sutlac', p.x - 6 * S, p.y, 11 * S); drawItem(g, 'sutlac', p.x + 5 * S, p.y + 2 * S, 11 * S);
    var q = P(st.x + 0.1, st.y + 0.05, z + 0.62);
    drawItem(g, 'sutlac', q.x, q.y, 11 * S);
  }
  function drawCounter(g) {
    var c = L.counter, z = 1.1, y;
    for (y = c.y0; y < c.y1 - 1e-6; y += 0.55) {
      var d = Math.min(0.55, c.y1 - y);
      box(g, c.x0, y, c.x1 - c.x0, d, z, 0, '#d9a96f', '#8a5a33', '#a86f3f');
      var a = P(c.x1, y + 0.04, 0.12), b = P(c.x1, y + d - 0.04, 0.12), e = P(c.x1, y + d - 0.04, z - 0.15), f = P(c.x1, y + 0.04, z - 0.15);
      poly(g, [a, b, e, f], null, 'rgba(60,30,12,.35)');
    }
    // Rize bezi şerit (tezgâh önü)
    poly(g, [P(c.x1, c.y0, z - 0.05), P(c.x1, c.y1, z - 0.05), P(c.x1, c.y1, z - 0.32), P(c.x1, c.y0, z - 0.32)], '#efe2c4');
    var cols = ['#c0392b', '#2e7d4f', '#e0a526'];
    for (var i = 0; i < 3; i++) poly(g, [P(c.x1, c.y0, z - 0.1 - i * 0.08), P(c.x1, c.y1, z - 0.1 - i * 0.08), P(c.x1, c.y1, z - 0.13 - i * 0.08), P(c.x1, c.y0, z - 0.13 - i * 0.08)], cols[i]);
    drawSemaver(g, P(L.stations.semaver.x, L.stations.semaver.y, z));
    drawOcak(g, world.cooking.some(function (k) { return k.station === 'ocak'; }));
    drawDolap(g);
    // Tezgâhtaki hazır ikramlar
    var spot = 0;
    for (var j = 0; j < E.ITEMS.length; j++) {
      var n = world.tray[E.ITEMS[j]] || 0;
      for (var m = 0; m < n && spot < L.traySpots.length; m++, spot++) {
        var p = P(1.0, L.traySpots[spot], z);
        drawItem(g, E.ITEMS[j], p.x, p.y - 7 * S, 16 * S);
      }
    }
  }
  function drawBush(g, x, y, r, seed) {
    var p = P(x, y, 0), rr0 = srand(seed);
    ell(g, p.x, p.y + 1, r * 1.1, r * 0.45, 'rgba(0,0,0,.18)');
    var cols = ['#2f6b35', '#3a7d3d', '#468c45'];
    for (var i = 0; i < 4; i++) circ(g, p.x + (rr0() - 0.5) * r * 1.1, p.y - r * 0.55 - rr0() * r * 0.5, r * (0.55 + rr0() * 0.25), cols[i % 3]);
    for (i = 0; i < 6; i++) circ(g, p.x + (rr0() - 0.5) * r * 1.3, p.y - r * 0.5 - rr0() * r * 0.8, r * 0.13, '#7dbb62');
  }
  function drawTable(g, i) {
    var t = L.tables[i], ortu = E.level(world.save, 'ortu') > 0;
    var legs = [[-0.32, -0.32], [0.32, -0.32], [-0.32, 0.32], [0.32, 0.32]];
    for (var k = 0; k < legs.length; k++) box(g, t.x + legs[k][0] - 0.04, t.y + legs[k][1] - 0.04, 0.08, 0.08, 0.75, 0, '#7a4a26', '#5d3519', '#6b3e1f');
    if (ortu) {
      box(g, t.x - 0.47, t.y - 0.47, 0.94, 0.94, 0.12, 0.72, '#f1e6cc', '#d9caa6', '#e5d7b6');
      var cols = ['#c0392b', '#2e7d4f', '#e0a526', '#c0392b'];
      for (var s2 = 0; s2 < 4; s2++) {
        var yy = t.y - 0.36 + s2 * 0.24;
        poly(g, [P(t.x - 0.47, yy, 0.84), P(t.x + 0.47, yy, 0.84), P(t.x + 0.47, yy + 0.05, 0.84), P(t.x - 0.47, yy + 0.05, 0.84)], cols[s2]);
      }
    } else box(g, t.x - 0.45, t.y - 0.45, 0.9, 0.9, 0.1, 0.75, '#c58c55', '#8d5a31', '#a56c3c');
    // Masadaki ikramlar
    var c = null;
    for (k = 0; k < world.customers.length; k++) if (world.customers[k].table === i && (world.customers[k].state === 'order' || world.customers[k].state === 'eat')) c = world.customers[k];
    if (c) {
      var done = c.items.filter(function (it) { return it.done; });
      for (k = 0; k < done.length; k++) {
        var p = P(t.x - 0.1 + k * 0.28, t.y + 0.15 - k * 0.1, 0.85);
        drawItem(g, done[k].id, p.x, p.y - 5 * S, 15 * S);
        if (done[k].id === 'cay' && c.state === 'eat' && !reduced && Math.random() < 0.05) steam(p.x, p.y - 12 * S, 0.6);
      }
    }
  }
  function drawStool(g, i) {
    var s = E.seat(i);
    box(g, s.x - 0.17, s.y - 0.17, 0.34, 0.34, 0.45, 0, '#b07a46', '#7c5030', '#93603a');
  }
  function drawFlower(g, f, i) {
    var p = P(f.x, f.y, 0);
    poly(g, [{ x: p.x - 8 * S, y: p.y - 12 * S }, { x: p.x + 8 * S, y: p.y - 12 * S }, { x: p.x + 6 * S, y: p.y }, { x: p.x - 6 * S, y: p.y }], '#b5562e');
    ell(g, p.x, p.y - 12 * S, 8 * S, 2.6 * S, '#8a3e1f');
    circ(g, p.x, p.y - 17 * S, 8 * S, '#3f7a3c');
    var cols = i % 2 ? ['#7aa7e0', '#a9c4f0', '#5c86d0'] : ['#e48bbd', '#f4b2d4', '#c9619f'];
    for (var k = 0; k < 7; k++) circ(g, p.x + Math.cos(k * 1.7) * 5 * S, p.y - 20 * S + Math.sin(k * 2.3) * 4 * S, 3.4 * S, cols[k % 3]);
  }
  function drawMusician(g) {
    var m = L.musician, p = P(m.x, m.y, 0);
    box(g, m.x - 0.17, m.y - 0.17, 0.34, 0.34, 0.45, 0, '#b07a46', '#7c5030', '#93603a');
    var sp = P(m.x, m.y, 0.45);
    drawPerson(g, sp.x, sp.y + 15 * S * 0.92, MUSIC, { sit: true, facing: -1, arm: -0.9 + Math.sin(anim * 9) * 0.35 });
    // kemençe
    g.save(); g.translate(sp.x - 8 * S, sp.y - 16 * S); g.rotate(0.12); g.scale(S, S);
    g.beginPath(); g.moveTo(0, -14); g.quadraticCurveTo(5, -4, 3.5, 6); g.lineTo(-3.5, 6); g.quadraticCurveTo(-5, -4, 0, -14); g.closePath();
    g.fillStyle = '#7b3f1d'; g.fill(); g.fillStyle = '#4a2410'; g.fillRect(-1, -22, 2, 9);
    g.restore();
    if (!reduced && playing && Math.random() < 0.025) notes.push({ x: p.x - 10 * S, y: p.y - 50 * S, t: 0, d: Math.random() < 0.5 ? -1 : 1 });
  }
  function drawGatePost(g, y) {
    box(g, 7.85, y - 0.15, 0.3, 0.3, 2.3, 0, '#8d6a48', '#5f4530', '#73543a');
    box(g, 7.82, y - 0.18, 0.36, 0.36, 0.15, 2.3, '#4f7d3a', '#3c5f2c', '#456d33');
  }
  function drawSign(g) {
    var a = P(8.05, 4.95, 2.05), b = P(8.05, 6.25, 2.05);
    box(g, 7.98, 4.95, 0.14, 1.3, 0.5, 1.8, '#a9774a', '#6f4a2c', '#8c5e39');
    var cx = (a.x + b.x) / 2 + 2 * S, cy = (a.y + b.y) / 2 + 4 * S;
    g.save(); g.translate(cx, cy); g.transform(1, -0.5, 0, 1, 0, 0);
    g.fillStyle = '#fff6df'; g.font = '800 ' + Math.round(10 * S) + 'px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('ÇAY BAHÇEM', 0, 0);
    g.restore();
  }

  // ——— Arka plan (yamaçlar, çay terasları, zemin, duvarlar): boyutta bir kez çizilir ———
  function buildBg() {
    var g = bgx, w = world.cfg.weather, rnd = srand(4242);
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    wallLine = OY - 1.7 * TH;
    slopeTop = insetTop + 44;
    var span = Math.max(80, wallLine - slopeTop);
    var sky = g.createLinearGradient(0, 0, 0, slopeTop + span * 0.45);
    if (w === 'rain') { sky.addColorStop(0, '#8fa3a8'); sky.addColorStop(1, '#c4cfcb'); }
    else if (w === 'fog') { sky.addColorStop(0, '#b9c8c9'); sky.addColorStop(1, '#e4ebe5'); }
    else { sky.addColorStop(0, '#8cc2e4'); sky.addColorStop(1, '#e6f0e4'); }
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    // Uzak dağlar (Kaçkarlar) ve sis bantları
    var mcol = w === 'clear' ? ['#7d9fae', '#5e8577', '#47745a'] : ['#8c9ea2', '#6f8a80', '#557a64'];
    for (var l = 0; l < 3; l++) {
      var y0 = slopeTop + span * (0.06 + l * 0.12);
      g.beginPath(); g.moveTo(0, H);
      for (var x = 0; x <= W + 8; x += 8) g.lineTo(x, y0 + Math.sin(x * 0.011 + l * 2.1) * span * 0.05 + Math.sin(x * 0.029 + l) * span * 0.02 - (l === 0 ? Math.max(0, 1 - Math.abs(x - W * 0.7) / (W * 0.25)) * span * 0.08 : 0));
      g.lineTo(W, H); g.closePath(); g.fillStyle = mcol[l]; g.fill();
      var mist = g.createLinearGradient(0, y0, 0, y0 + span * 0.12);
      mist.addColorStop(0, 'rgba(255,255,255,0)'); mist.addColorStop(1, 'rgba(240,246,244,' + (w === 'clear' ? 0.35 : 0.55) + ')');
      g.fillStyle = mist; g.fillRect(0, y0, W, span * 0.12);
    }
    // Çay yamacı: teraslar yukarıdan aşağı, alttaki sıra üsttekini örter
    var ys = slopeTop + span * 0.42;
    g.beginPath(); g.moveTo(0, H);
    for (x = 0; x <= W + 8; x += 8) g.lineTo(x, ys + Math.sin(x * 0.017) * 6);
    g.lineTo(W, H); g.closePath(); g.fillStyle = '#3c7a40'; g.fill();
    var tcol = ['#2e6a35', '#37773b', '#418543'];
    for (var yy = ys + 4, row = 0; yy < wallLine + TH * 2; row++) {
      var stp = 6 + (yy - ys) / span * 13;
      g.fillStyle = 'rgba(40,60,30,.35)'; g.fillRect(0, yy + stp * 0.25, W, 1);
      for (x = -10 + (row % 2) * stp * 0.5; x < W + 10; x += stp * 1.05) {
        var by = yy + Math.sin(x * 0.02 + row) * 2.5;
        circ(g, x + (rnd() - 0.5) * 2, by, stp * 0.62, tcol[Math.floor(rnd() * 3)]);
        circ(g, x - stp * 0.15, by - stp * 0.25, stp * 0.22, 'rgba(140,200,110,.45)');
      }
      yy += stp;
    }
    // Yamaçta küçük bir ev ve çay teleferiği
    var hx = W * 0.82, hy = ys + span * 0.08;
    g.fillStyle = '#f2efe6'; g.fillRect(hx - 12, hy - 10, 24, 14);
    g.beginPath(); g.moveTo(hx - 15, hy - 9); g.lineTo(hx, hy - 20); g.lineTo(hx + 15, hy - 9); g.closePath(); g.fillStyle = '#9a3a24'; g.fill();
    g.fillStyle = '#5b7f99'; g.fillRect(hx - 7, hy - 6, 5, 5); g.fillRect(hx + 3, hy - 6, 5, 5);
    wire = { x0: W * 0.06, y0: ys + 6, x1: W * 0.58, y1: wallLine - 6 };
    g.strokeStyle = 'rgba(45,45,45,.75)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(wire.x0, wire.y0); g.lineTo(wire.x1, wire.y1); g.stroke();
    g.fillStyle = '#4a3b2e'; g.fillRect(wire.x0 - 1.5, wire.y0, 3, 16); g.fillRect(wire.x1 - 1.5, wire.y1, 3, 12);
    // Kafe düzlüğü (çim) ve teras kenarı
    poly(g, [P(-0.35, -0.35), P(18, -0.35), P(18, 16), P(-0.35, 16)], '#6f9f4c');
    for (var k = 0; k < 140; k++) {
      var gx = rnd() * 18, gy = rnd() * 16;
      if (gx > -0.2 && gx < 8.2 && gy > -0.2 && gy < 8.2) continue;
      var q = P(gx, gy); circ(g, q.x, q.y, 1.4 + rnd() * 1.6, rnd() < 0.5 ? '#5f8f40' : '#86b45e');
    }
    // Taş yol (kapıdan dışarı)
    var dd = L.pathDir, pp = { x: dd.y * 0.55, y: -dd.x * 0.55 }, gt = L.gate, far = 9;
    poly(g, [P(gt.x - 0.4 + pp.x, gt.y + pp.y), P(gt.x + dd.x * far + pp.x, gt.y + dd.y * far + pp.y), P(gt.x + dd.x * far - pp.x, gt.y + dd.y * far - pp.y), P(gt.x - 0.4 - pp.x, gt.y - pp.y)], '#bcae94');
    for (var t = 0; t < far; t += 0.42) {
      for (var side = -1; side <= 1; side += 2) {
        var off = side * 0.24 + ((Math.floor(t / 0.42) % 2) ? 0.08 : -0.08);
        var c = P(gt.x + dd.x * t + pp.x * off / 0.55, gt.y + dd.y * t + pp.y * off / 0.55);
        g.beginPath(); g.ellipse(c.x, c.y, TW * 0.13, TH * 0.15, 0, 0, Math.PI * 2);
        g.fillStyle = rnd() < 0.5 ? '#a99a7e' : '#b3a487'; g.fill(); g.strokeStyle = 'rgba(90,75,55,.35)'; g.stroke();
      }
    }
    // Ahşap zemin
    for (var i = 0; i < 8; i++) for (var j = 0; j < 8; j++) {
      poly(g, [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], (i + j) % 2 ? '#c99a63' : '#c3915a');
      for (var pl = 1; pl < 3; pl++) { var a = P(i, j + pl / 3), b = P(i + 1, j + pl / 3); g.strokeStyle = 'rgba(95,55,25,.22)'; g.lineWidth = 1; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
    }
    poly(g, [P(0, 0), P(8, 0), P(8, 8), P(0, 8)], null, 'rgba(70,40,18,.5)', 1.5);
    // Taş duvarlar (arka iki kenar)
    var hW = 1.7;
    box(g, -0.3, -0.3, 0.3, 0.3, hW, 0, '#7e8a6a', '#7b7469', '#8c857a');
    box(g, 0, -0.3, 8, 0.3, hW, 0, '#7e8a6a', '#8d867b', '#6f685e');
    box(g, -0.3, 0, 0.3, 8, hW, 0, '#7e8a6a', '#6f685e', '#8d867b');
    var srn = srand(77);
    for (var zz = 0; zz < hW - 0.1; zz += 0.42) {
      for (var sx = (Math.round(zz / 0.42) % 2) * 0.35; sx < 8; sx += 0.7) {
        var w1 = Math.min(0.62, 8 - sx), sh = srn() * 0.06;
        poly(g, [P(sx + 0.04, 0, zz + 0.05), P(sx + w1, 0, zz + 0.05), P(sx + w1, 0, zz + 0.37 + sh), P(sx + 0.04, 0, zz + 0.37 + sh)], srn() < 0.5 ? '#a19a8d' : '#958e81', 'rgba(60,55,48,.35)');
        poly(g, [P(0, sx + 0.04, zz + 0.05), P(0, sx + w1, zz + 0.05), P(0, sx + w1, zz + 0.37 + sh), P(0, sx + 0.04, zz + 0.37 + sh)], srn() < 0.5 ? '#8a8376' : '#7f786c', 'rgba(50,45,40,.35)');
      }
    }
    // duvar üstü yosun
    poly(g, [P(-0.3, -0.3, hW), P(8, -0.3, hW), P(8, 0, hW), P(-0.3, 0, hW)], '#5d8a43');
    poly(g, [P(-0.3, -0.3, hW), P(0, -0.3, hW), P(0, 8, hW), P(-0.3, 8, hW)], '#5d8a43');
  }

  // ——— Sabit nesneler (derinlik sırasına girer) ———
  var props = [];
  function buildProps() {
    props = [];
    var n = E.tableCount(world.save);
    for (var i = 0; i < n; i++) (function (k) {
      var t = L.tables[k], s = E.seat(k);
      props.push({ d: t.x + t.y, f: function () { drawTable(ctx, k); } });
      props.push({ d: s.x + s.y - 0.05, f: function () { drawStool(ctx, k); } });
    })(i);
    if (E.level(world.save, 'cicek')) L.flowers.forEach(function (f, k) { props.push({ d: f.x + f.y, f: function () { drawFlower(ctx, f, k); } }); });
    if (E.level(world.save, 'kemence')) props.push({ d: L.musician.x + L.musician.y, f: function () { drawMusician(ctx); } });
    // Ön kenarlarda çay çalısı çiti (kapı boşluğu hariç)
    var seed = 1;
    for (var y = 0.35; y < 8; y += 0.62) if (y < 4.75 || y > 6.45) (function (yy, sd) { props.push({ d: 8 + yy, f: function () { drawBush(ctx, 8.05, yy, TW * 0.27, sd); } }); })(y, seed++);
    for (var x = 0.35; x < 8; x += 0.62) (function (xx, sd) { props.push({ d: 8 + xx, f: function () { drawBush(ctx, xx, 8.05, TW * 0.27, sd); } }); })(x, seed++);
    props.push({ d: 8 + 4.95, f: function () { drawGatePost(ctx, 4.95); } });
    props.push({ d: 8 + 6.25, f: function () { drawGatePost(ctx, 6.25); drawSign(ctx); } });
  }

  // ——— Efektler ———
  var anim = 0, playing = false, extPaused = false, overlayOpen = true;
  var parts = [], texts = [], notes = [], coins = [], drops = [], banner = null, sackT = 0;
  function steam(x, y, k) { parts.push({ kind: 'steam', x: x, y: y, vx: (Math.random() - 0.5) * 6, vy: -14 - Math.random() * 8, t: 0, life: 1.4 + Math.random() * 0.6, r: (3 + Math.random() * 3) * S * (k || 1) }); }
  function sparkle(x, y, n, col) {
    for (var i = 0; i < n; i++) { var a = Math.random() * Math.PI * 2, v = 30 + Math.random() * 50; parts.push({ kind: 'spark', x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, t: 0, life: 0.6 + Math.random() * 0.3, r: (2 + Math.random() * 2) * S, c: col || '#ffd54a' }); }
  }
  function floatText(x, y, text, color, size) { texts.push({ x: x, y: y, text: text, c: color || '#ffe28a', t: 0, life: 1.4, size: size || 15 }); }
  function moneyTarget() { var r = document.getElementById('money').getBoundingClientRect(); return { x: r.left + 14, y: r.top + r.height / 2 }; }

  function headPos(c) {
    var seated = c.state === 'order' || c.state === 'eat';
    var p = P(c.x, c.y, seated && !c.path.length ? 0.45 : 0);
    return { x: p.x, y: p.y - (seated ? 46 : 52) * S * 0.92, seated: seated && !c.path.length };
  }

  function onEvents(ev) {
    for (var i = 0; i < ev.length; i++) {
      var e = ev[i];
      if (e.type === 'coin') {
        var p = P(e.x, e.y, 0.9);
        coins.push({ x: p.x, y: p.y, t: 0, amount: e.amount });
        floatText(p.x, p.y - 26 * S, '+' + fmt(e.amount) + ' TL', '#ffe28a', 16);
        if (e.tip > 0) floatText(p.x + 4, p.y - 8 * S, 'bahşiş ' + fmt(e.tip), '#fff3c9', 11);
        sfx('coin'); haptic('tap');
        persist();
      } else if (e.type === 'served') {
        var c = byId(e.id);
        if (c) { var h = headPos(c); sparkle(h.x + 10 * S, h.y + 20 * S, reduced ? 4 : 10, '#fff3a0'); }
        sfx('serve');
      } else if (e.type === 'ready') { sfx('ready'); }
      else if (e.type === 'angry') { sfx('angry'); var a = P(e.x, e.y, 0); floatText(a.x, a.y - 70 * S, 'Çok bekledim!', '#ffb4a6', 12); }
      else if (e.type === 'turned') { var gt = P(9.4, 5.3, 0); floatText(gt.x, gt.y - 60 * S, 'Yer yok…', '#ffd0c4', 12); }
      else if (e.type === 'dayEnd') { endDay(e); }
    }
  }
  function byId(id) { for (var i = 0; i < world.customers.length; i++) if (world.customers[i].id === id) return world.customers[i]; return null; }

  // ——— Çizim döngüsü ———
  var hits = [];
  function render(dt) {
    var g = ctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(bg, 0, 0);
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    // teleferikte inen çay çuvalı
    if (wire) {
      sackT = (sackT + dt * 0.05) % 1;
      var sx = wire.x0 + (wire.x1 - wire.x0) * sackT, sy = wire.y0 + (wire.y1 - wire.y0) * sackT;
      g.strokeStyle = '#333'; g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx, sy + 5); g.stroke();
      rrect(g, sx - 4, sy + 5, 8, 8, 2); g.fillStyle = '#e8dcc0'; g.fill();
    }
    // nesneleri derinliğe göre sırala
    var objs = props.slice();
    objs.push({ d: -100, f: function () { drawCounter(ctx); } });
    world.customers.forEach(function (c) {
      var seated = (c.state === 'order' || c.state === 'eat') && !c.path.length;
      objs.push({ d: c.x + c.y + (seated ? 0.02 : 0), f: function () {
        var p = P(c.x, c.y, seated ? 0.45 : 0);
        drawPerson(ctx, p.x, p.y + (seated ? 15 * S * 0.92 : 0), LOOKS[c.look], { sit: seated, facing: seated ? 1 : c.facing, walk: anim * 11 + c.id, walking: c.walking });
      } });
    });
    var wt = world.waiter;
    objs.push({ d: wt.x + wt.y, f: function () {
      var p = P(wt.x, wt.y, 0);
      drawPerson(ctx, p.x, p.y, WAITER, { facing: wt.facing, walk: anim * 13, walking: wt.walking, carry: wt.carry.map(function (j) { return j.item; }) });
    } });
    objs.sort(function (a, b) { return a.d - b.d; });
    for (var i = 0; i < objs.length; i++) objs[i].f();

    // istasyonlar: dokunma alanı, hazırlık halkası, talep vurgusu
    hits = [];
    var need = E.demand(world);
    ['semaver', 'ocak', 'dolap'].forEach(function (st) {
      var avail = E.ITEMS.filter(function (id) { return E.MENU[id].station === st && E.isOpen(world.save, id); });
      if (!avail.length) return;
      var pos = L.stations[st], p = P(pos.x, pos.y, 1.1 + (st === 'semaver' ? 1.4 : 0.6));
      hits.push({ kind: 'station', st: st, x: p.x, y: p.y, r: Math.max(26, 26 * S) });
      var wanted = avail.some(function (id) { return need[id] > 0; });
      if (wanted && playing) {
        g.beginPath(); g.arc(p.x, p.y, (20 + Math.sin(anim * 6) * 3) * S, 0, Math.PI * 2);
        g.strokeStyle = 'rgba(255,214,90,.9)'; g.lineWidth = 2.5; g.stroke();
      }
      var ck = world.cooking.filter(function (k) { return k.station === st; });
      for (var j = 0; j < ck.length; j++) {
        var cx = p.x + (j - (ck.length - 1) / 2) * 30 * S, cy = p.y - 34 * S;
        circ(g, cx, cy, 13 * S, 'rgba(255,250,240,.95)');
        g.beginPath(); g.arc(cx, cy, 13 * S, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - ck[j].t / ck[j].total));
        g.strokeStyle = '#4caf50'; g.lineWidth = 3 * S; g.stroke();
        drawItem(g, ck[j].item, cx, cy, 17 * S);
      }
      if (st === 'semaver' && !reduced && Math.random() < dt * 3) { var sp = P(pos.x, pos.y, 1.1); steam(sp.x, sp.y - 58 * S, 1); }
    });

    // balonlar ve sabır çubukları
    world.customers.forEach(function (c) {
      var h = headPos(c);
      if (c.state === 'order' && h.seated) {
        var n = c.items.length, bw = (n * 26 + 14), bh = 34, bx = h.x - bw / 2 + 6, by = h.y - bh - 12;
        var frac = Math.max(0, c.pat / c.patMax), shake = frac < 0.25 && !reduced ? Math.sin(anim * 40) * 1.5 : 0;
        bx += shake;
        g.save();
        g.shadowColor = 'rgba(0,0,0,.25)'; g.shadowBlur = 6; g.shadowOffsetY = 2;
        rrect(g, bx, by, bw, bh, 12); g.fillStyle = '#fffdf8'; g.fill();
        g.restore();
        g.beginPath(); g.moveTo(h.x - 2, by + bh - 1); g.lineTo(h.x + 6, by + bh - 1); g.lineTo(h.x + 1, by + bh + 7); g.closePath(); g.fillStyle = '#fffdf8'; g.fill();
        var tasked = c.items.some(function (it) { return it.tasked && !it.done; });
        if (tasked) { rrect(g, bx, by, bw, bh, 12); g.strokeStyle = '#4caf50'; g.lineWidth = 2; g.stroke(); }
        for (var k = 0; k < n; k++) {
          var ix = bx + 7 + 13 + k * 26, iy = by + bh / 2;
          g.globalAlpha = c.items[k].done ? 0.3 : 1;
          drawItem(g, c.items[k].id, ix, iy, 24);
          g.globalAlpha = 1;
          if (c.items[k].done) { g.strokeStyle = '#2e8b42'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(ix - 6, iy); g.lineTo(ix - 1, iy + 5); g.lineTo(ix + 7, iy - 6); g.stroke(); }
        }
        rrect(g, bx + 6, by + bh + 3, bw - 12, 4, 2); g.fillStyle = 'rgba(0,0,0,.25)'; g.fill();
        rrect(g, bx + 6, by + bh + 3, (bw - 12) * frac, 4, 2); g.fillStyle = frac > 0.5 ? '#4caf50' : frac > 0.25 ? '#f2b233' : '#e5533d'; g.fill();
        hits.push({ kind: 'cust', id: c.id, x0: bx - 8, y0: by - 8, x1: bx + bw + 8, y1: h.y + 52 * S });
      } else if (c.state === 'queue' && !c.walking) {
        var qf = Math.max(0, c.pat / c.patMax);
        rrect(g, h.x - 13, h.y - 14, 26, 4, 2); g.fillStyle = 'rgba(0,0,0,.3)'; g.fill();
        rrect(g, h.x - 13, h.y - 14, 26 * qf, 4, 2); g.fillStyle = qf > 0.4 ? '#f2b233' : '#e5533d'; g.fill();
      }
      if (c.mood && world.time - c.moodAt < 1.8) face(g, h.x, h.y - 16 - (world.time - c.moodAt) * 10, c.mood);
    });
    if (world.waiter.waiting && playing) {
      var wp = P(world.waiter.x, world.waiter.y, 0);
      floatOnce(wp.x, wp.y - 66 * S);
    }

    // parçacıklar
    for (i = parts.length - 1; i >= 0; i--) {
      var q = parts[i]; q.t += dt;
      if (q.t >= q.life) { parts.splice(i, 1); continue; }
      q.x += q.vx * dt; q.y += q.vy * dt;
      var a = 1 - q.t / q.life;
      if (q.kind === 'steam') { q.x += Math.sin((q.t + q.y) * 3) * 0.3; circ(g, q.x, q.y, q.r * (1 + q.t), 'rgba(255,255,255,' + (0.45 * a) + ')'); }
      else { q.vy += 120 * dt; star(g, q.x, q.y, q.r, q.c, a); }
    }
    for (i = notes.length - 1; i >= 0; i--) {
      var nt = notes[i]; nt.t += dt;
      if (nt.t > 2.2) { notes.splice(i, 1); continue; }
      g.globalAlpha = 1 - nt.t / 2.2; g.fillStyle = '#3b2a5a'; g.font = '700 ' + Math.round(14 * S) + 'px system-ui,sans-serif';
      g.fillText(nt.d > 0 ? '♪' : '♫', nt.x + Math.sin(nt.t * 3) * 6 * nt.d, nt.y - nt.t * 22);
      g.globalAlpha = 1;
    }
    // masadaki para: önce yığın, sonra kasaya uçar
    var mt = coins.length ? moneyTarget() : null;
    for (i = coins.length - 1; i >= 0; i--) {
      var cn = coins[i]; cn.t += dt;
      if (cn.t > 1.4) { coins.splice(i, 1); bump(); continue; }
      var cx2 = cn.x, cy2 = cn.y;
      if (cn.t > 0.8) { var u = (cn.t - 0.8) / 0.6, e2 = u * u * (3 - 2 * u); cx2 = cn.x + (mt.x - cn.x) * e2; cy2 = cn.y + (mt.y - cn.y) * e2 - Math.sin(u * Math.PI) * 60; }
      for (var m = 0; m < 3; m++) { ell(g, cx2, cy2 - m * 3 * S, 7 * S, 3.2 * S, '#b8860b'); ell(g, cx2, cy2 - m * 3 * S - 1.2 * S, 7 * S, 3.2 * S, '#f5c542'); }
    }
    for (i = texts.length - 1; i >= 0; i--) {
      var tx = texts[i]; tx.t += dt;
      if (tx.t > tx.life) { texts.splice(i, 1); continue; }
      var al = tx.t < 0.15 ? tx.t / 0.15 : 1 - Math.max(0, (tx.t - tx.life * 0.6) / (tx.life * 0.4));
      g.globalAlpha = al; g.font = '900 ' + tx.size + 'px system-ui,sans-serif'; g.textAlign = 'center';
      g.lineWidth = 3.5; g.strokeStyle = 'rgba(40,25,10,.85)'; g.strokeText(tx.text, tx.x, tx.y - tx.t * 34);
      g.fillStyle = tx.c; g.fillText(tx.text, tx.x, tx.y - tx.t * 34);
      g.globalAlpha = 1; g.textAlign = 'start';
    }
    weatherFx(g, dt);
    // gün ilerledikçe ikindi ışığı
    var dayP = Math.min(1, world.time / world.cfg.length);
    if (dayP > 0.55) { g.fillStyle = 'rgba(255,150,60,' + ((dayP - 0.55) * 0.22) + ')'; g.fillRect(0, 0, W, H); }
    if (banner) {
      banner.t += dt;
      if (banner.t > 2.4) banner = null;
      else {
        var ba = banner.t < 0.3 ? banner.t / 0.3 : banner.t > 1.9 ? (2.4 - banner.t) / 0.5 : 1, by2 = wallLine - 30;
        g.globalAlpha = ba; g.textAlign = 'center';
        g.font = '900 30px system-ui,sans-serif'; g.lineWidth = 5; g.strokeStyle = 'rgba(30,45,25,.7)'; g.strokeText(banner.text, W / 2, by2);
        g.fillStyle = '#fff8e6'; g.fillText(banner.text, W / 2, by2);
        g.font = '700 14px system-ui,sans-serif'; g.lineWidth = 3; g.strokeText(banner.sub, W / 2, by2 + 24); g.fillText(banner.sub, W / 2, by2 + 24);
        g.globalAlpha = 1; g.textAlign = 'start';
      }
    }
  }
  var waitHintT = 0;
  function floatOnce(x, y) {
    waitHintT -= 0.016;
    if (waitHintT > 0) return;
    waitHintT = 2.5;
    var m = E.ITEMS.filter(function (id) { return world.waiter.tasks.some(function (t) { return t.item === id; }) && !(world.tray[id] > 0); });
    if (m.length) floatText(x, y, E.MENU[m[0]].short + ' bekliyorum', '#ffffff', 12);
  }
  function star(g, x, y, r, c, a) {
    g.globalAlpha = a; g.fillStyle = c; g.beginPath();
    for (var i = 0; i < 8; i++) { var rr2 = i % 2 ? r * 0.4 : r, an = i * Math.PI / 4; g.lineTo(x + Math.cos(an) * rr2, y + Math.sin(an) * rr2); }
    g.closePath(); g.fill(); g.globalAlpha = 1;
  }
  function face(g, x, y, mood) {
    circ(g, x, y, 10, mood > 0 ? '#ffd24a' : '#ff7a5c');
    g.strokeStyle = '#4a2c10'; g.lineWidth = 1.6;
    circ(g, x - 3.5, y - 2.5, 1.4, '#4a2c10'); circ(g, x + 3.5, y - 2.5, 1.4, '#4a2c10');
    g.beginPath();
    if (mood > 0) g.arc(x, y + 1, 5, 0.15 * Math.PI, 0.85 * Math.PI); else g.arc(x, y + 7, 4.5, 1.2 * Math.PI, 1.8 * Math.PI);
    g.stroke();
  }
  function weatherFx(g, dt) {
    var w = world.cfg.weather;
    if (w === 'rain') {
      var n = reduced ? 30 : 110;
      while (drops.length < n) drops.push({ x: Math.random() * W, y: Math.random() * H, v: 380 + Math.random() * 200 });
      g.strokeStyle = 'rgba(210,225,240,.55)'; g.lineWidth = 1; g.beginPath();
      for (var i = 0; i < drops.length; i++) {
        var d = drops[i];
        if (!reduced || playing) { d.y += d.v * dt; d.x -= d.v * 0.18 * dt; }
        if (d.y > H) { d.y = -10; d.x = Math.random() * (W + 60); }
        g.moveTo(d.x, d.y); g.lineTo(d.x - 3, d.y + 12);
      }
      g.stroke();
      g.fillStyle = 'rgba(60,80,95,.12)'; g.fillRect(0, 0, W, H);
    }
    // sis: yamaçta süzülen bulutlar (Rize'nin alçak bulutları)
    var fogA = w === 'fog' ? 0.5 : w === 'rain' ? 0.3 : 0.18;
    for (var k = 0; k < 4; k++) {
      var fx = ((anim * (reduced ? 0 : 6 + k * 2) + k * W * 0.37) % (W + 300)) - 150, fy = slopeTop + (wallLine - slopeTop) * (0.3 + k * 0.17);
      var rg = g.createRadialGradient(fx, fy, 0, fx, fy, 150);
      rg.addColorStop(0, 'rgba(255,255,255,' + fogA + ')'); rg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = rg; g.beginPath(); g.ellipse(fx, fy, 150, 40, 0, 0, Math.PI * 2); g.fill();
    }
  }

  // ——— Arayüz (üst bar, ocak butonları, paneller) ———
  var $ = function (id) { return document.getElementById(id); };
  var shown = { money: -1, sat: -1, day: -1 };
  function bump() { var m = $('moneyPill'); m.classList.remove('bump'); void m.offsetWidth; m.classList.add('bump'); }
  function faceEmoji(s) { return s >= 75 ? '😊' : s >= 45 ? '🙂' : '😟'; }
  function updateHud() {
    var s = world.save;
    if (shown.money !== s.money) { shown.money = s.money; $('money').textContent = fmt(s.money) + NB + 'TL'; }
    var sat = Math.round(s.sat);
    if (shown.sat !== sat) { shown.sat = sat; $('sat').textContent = '%' + sat; $('face').textContent = faceEmoji(sat); }
    if (shown.day !== world.day) { shown.day = world.day; $('day').textContent = 'Gün ' + world.day; }
    $('dayBar').style.width = (Math.min(1, world.time / world.cfg.length) * 100).toFixed(1) + '%';
    updateChips();
  }

  var chipKey = '';
  function buildChips() {
    var items = E.unlocked(world.save), key = items.join(',');
    if (key === chipKey) return;
    chipKey = key;
    var bar = $('chips'); bar.innerHTML = '';
    items.forEach(function (id) {
      var b = document.createElement('button');
      b.className = 'chip'; b.setAttribute('data-id', id);
      b.setAttribute('aria-label', E.MENU[id].name + ' hazırla');
      var c = document.createElement('canvas'); c.width = 72; c.height = 72;
      var g = c.getContext('2d'); g.scale(2, 2); drawItem(g, id, 18, 19, 30);
      b.appendChild(c);
      var t = document.createElement('span'); t.className = 'nm'; t.textContent = E.MENU[id].short; b.appendChild(t);
      var n = document.createElement('span'); n.className = 'cnt'; b.appendChild(n);
      var need = document.createElement('span'); need.className = 'need'; b.appendChild(need);
      var p = document.createElement('i'); p.className = 'prog'; p.appendChild(document.createElement('em')); b.appendChild(p);
      b.addEventListener('click', function () { doPrep(id, null); });
      bar.appendChild(b);
    });
  }
  function updateChips() {
    var need = E.demand(world), chips = $('chips').children;
    for (var i = 0; i < chips.length; i++) {
      var b = chips[i], id = b.getAttribute('data-id');
      var ready = world.tray[id] || 0, ck = world.cooking.filter(function (k) { return k.item === id; });
      var st = E.MENU[id].station, busy = world.cooking.filter(function (k) { return k.station === st; }).length >= E.slots(world.save, st);
      b.children[2].textContent = ready ? '×' + ready : '';
      b.children[3].textContent = need[id] > 0 ? String(need[id]) : '';
      b.classList.toggle('busy', busy);
      b.classList.toggle('want', need[id] > 0);
      var pr = 0;
      for (var j = 0; j < ck.length; j++) pr = Math.max(pr, 1 - ck[j].t / ck[j].total);
      b.children[4].firstChild.style.width = (pr * 100).toFixed(0) + '%';
    }
  }

  function doPrep(id, at) {
    if (!playing) return;
    var r = E.prep(world, id);
    var pos = L.stations[E.MENU[id].station], p = at || P(pos.x, pos.y, 2.6);
    if (r === 'ok') { sfx('tap'); haptic('tap'); }
    else if (r === 'busy') floatText(p.x, p.y, E.STATIONS[E.MENU[id].station] + ' dolu', '#ffffff', 12);
    else if (r === 'full') floatText(p.x, p.y, 'Tezgâh dolu', '#ffffff', 12);
  }

  function onTap(x, y) {
    if (!playing) return;
    for (var i = hits.length - 1; i >= 0; i--) {
      var h = hits[i];
      if (h.kind === 'cust' && x >= h.x0 && x <= h.x1 && y >= h.y0 && y <= h.y1) {
        var r = E.tap(world, h.id);
        if (r.ok) { sfx('tap'); haptic('tap'); }
        if (r.missing.length) {
          var m = r.missing[0], st = L.stations[E.MENU[m].station], p = P(st.x, st.y, 2.8);
          floatText(p.x, p.y, E.MENU[m].short + ' hazırla!', '#fff2b0', 13);
        }
        return;
      }
    }
    for (i = 0; i < hits.length; i++) {
      var s = hits[i];
      if (s.kind === 'station' && (x - s.x) * (x - s.x) + (y - s.y) * (y - s.y) <= s.r * s.r * 1.6) {
        var id = E.neededAt(world, s.st);
        if (id) doPrep(id, { x: s.x, y: s.y - 30 });
        return;
      }
    }
  }
  cv.addEventListener('pointerdown', function (e) { e.preventDefault(); onTap(e.clientX, e.clientY); });

  // Paneller
  function openPanel(html) { $('panel').innerHTML = html; $('ov').classList.add('on'); overlayOpen = true; setPlaying(); }
  function closePanel() { $('ov').classList.remove('on'); overlayOpen = false; setPlaying(); }
  function setPlaying() { playing = !overlayOpen && !extPaused && !world.ended; }
  function weatherText(w) { return w === 'rain' ? 'Bugün Rize’de yağmur var; müşteriler sıcak çaya koşuyor.' : w === 'fog' ? 'Yamaçlara sis indi; bahçe serin ve sakin.' : 'Hava açık; Kaçkarlar tertemiz görünüyor.'; }
  function startPanel() {
    var d = world.day, first = d === 1 && world.save.served === 0;
    var tips = first
      ? '<ol class="tips"><li>Müşteri oturunca balonunda <b>siparişi</b> belirir.</li><li>Alttaki butonlardan ya da <b>semavere/ocağa</b> dokunarak hazırla; hazır olan tezgâha gelir.</li><li><b>Müşteriye dokun</b>: çaycın ikramı masaya götürür.</li><li>Sabır çubuğu bitmeden servis et; hızlı servis bahşiş getirir. Kazancınla <b>Dükkân</b>dan yeni lezzetler ve masalar al.</li></ol>'
      : '<p class="muted">' + weatherText(world.cfg.weather) + '</p>';
    openPanel('<h2>Gün ' + d + '</h2>' + (first ? '<p class="muted">Rize’de, çay yamaçlarının dibinde küçük bir çay bahçen var. Semaver kaynıyor!</p>' : '') + tips +
      '<div class="row"><button class="ghost" data-a="shop">Dükkân</button><button class="go" data-a="start">' + (first ? 'Bahçeyi aç' : 'Güne başla') + '</button></div>');
  }
  function endDay(e) {
    persist();
    sfx('buy'); haptic('success');
    var rows = [['Hasılat', fmt(e.earned - e.tips) + ' TL'], ['Bahşiş', fmt(e.tips) + ' TL']];
    if (e.bonus) rows.push(['Memnuniyet primi', '+' + fmt(e.bonus) + ' TL']);
    rows.push(['Ağırlanan müşteri', String(e.served)]);
    if (e.lost) rows.push(['Kızıp giden', String(e.lost)]);
    if (e.turned) rows.push(['Yer bulamayan', String(e.turned)]);
    rows.push(['Memnuniyet', '%' + Math.round(e.sat)]);
    var msg = e.lost === 0 && e.served > 0 ? 'Kimse beklemedi, harika iş!' : e.lost > e.served ? 'Bugün zor geçti; daha çok masa ya da hızlı ocak işe yarar.' : 'Güzel bir gün oldu.';
    openPanel('<h2>Gün ' + e.day + ' bitti</h2><p class="muted">' + msg + '</p><table class="sum">' +
      rows.map(function (r) { return '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td></tr>'; }).join('') +
      '<tr class="tot"><td>Kasa</td><td>' + fmt(world.save.money) + ' TL</td></tr></table>' +
      '<div class="row"><button class="ghost" data-a="shop">Dükkân</button><button class="go" data-a="next">Sonraki gün</button></div>');
  }
  var ICON = { masa: '🪑', demlik: '🫖', ocak: '🍳', ates: '🔥', tepsi: '🛎️', ortu: '🧺', cicek: '🌸', kemence: '🎻' };
  var shopFrom = null;
  function shopPanel(from) {
    if (from) shopFrom = from;
    var s = world.save, groups = [['menu', 'Menü'], ['kafe', 'Kafe'], ['dekor', 'Dekorasyon']], h = '<div class="shopHead"><h2>Dükkân</h2><span class="cash">' + fmt(s.money) + ' TL</span></div>';
    groups.forEach(function (gr) {
      h += '<h3>' + gr[1] + '</h3>';
      E.UPGRADES.filter(function (u) { return u.group === gr[0]; }).forEach(function (u) {
        var lv = E.level(s, u.id), c = E.cost(s, u.id), max = u.costs.length;
        var btn = c === null ? '<button class="buy done" disabled>' + (u.group === 'menu' ? 'Menüde' : 'Tamam') + '</button>'
          : '<button class="buy" data-buy="' + u.id + '"' + (s.money < c ? ' disabled' : '') + '>' + fmt(c) + ' TL</button>';
        var dots = max > 1 ? '<span class="dots">' + new Array(max + 1).join('•').split('').map(function (_, i) { return '<i class="' + (i < lv ? 'on' : '') + '"></i>'; }).join('') + '</span>' : '';
        var ic = u.group === 'menu' ? '<canvas class="ic" data-item="' + u.id + '" width="64" height="64"></canvas>' : '<span class="ic">' + ICON[u.id] + '</span>';
        h += '<div class="up">' + ic + '<div class="tx"><b>' + u.name + '</b>' + dots + '<small>' + u.desc + '</small></div>' + btn + '</div>';
      });
    });
    h += '<div class="row"><button class="ghost" data-a="mute">' + (s.muted ? '🔇 Ses kapalı' : '🔊 Ses açık') + '</button><button class="go" data-a="back">Devam</button></div>';
    openPanel(h);
    var cs = document.querySelectorAll('canvas[data-item]');
    for (var i = 0; i < cs.length; i++) { var g = cs[i].getContext('2d'); g.scale(2, 2); drawItem(g, cs[i].getAttribute('data-item'), 16, 17, 26); }
  }
  $('panel').addEventListener('click', function (e) {
    var t = e.target.closest('button');
    if (!t || t.disabled) return;
    var a = t.getAttribute('data-a'), b = t.getAttribute('data-buy');
    if (b) {
      var n = E.buy(world.save, b);
      if (n) { world.save = n; save = n; persist(); sfx('buy'); haptic('success'); buildProps(); buildChips(); shopPanel(); }
      return;
    }
    haptic('tap');
    if (a === 'start') { closePanel(); dayBanner(); }
    else if (a === 'next') { newDay(); closePanel(); dayBanner(); }
    else if (a === 'shop') shopPanel(world.ended ? 'end' : world.time > 0 ? 'play' : 'start');
    else if (a === 'mute') { world.save.muted = !world.save.muted; persist(); shopPanel(); }
    else if (a === 'back') {
      if (shopFrom === 'end') { newDay(); closePanel(); dayBanner(); }
      else if (shopFrom === 'start') startPanel();
      else closePanel();
    }
  });
  $('shopBtn').addEventListener('click', function () { haptic('tap'); shopPanel(world.ended ? 'end' : world.time > 0 ? 'play' : 'start'); });
  $('close').addEventListener('click', function () { persist(); post({ type: 'close' }); });

  function newDay() {
    world = E.createWorld(world.save, Math.random);
    save = world.save;
    parts = []; texts = []; coins = []; drops = [];
    buildBg(); buildProps(); buildChips();
  }
  function dayBanner() {
    var w = world.cfg.weather;
    banner = { text: 'Gün ' + world.day, sub: w === 'rain' ? 'Yağmurlu bir gün ☔' : w === 'fog' ? 'Sisli bir sabah' : 'Bahçe açıldı!', t: 0 };
  }

  // ——— Boyut, köprü, döngü ———
  function layout() {
    W = window.innerWidth; H = window.innerHeight;
    DPR = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    bg.width = cv.width; bg.height = cv.height;
    document.documentElement.style.setProperty('--top', insetTop + 'px');
    document.documentElement.style.setProperty('--bottom', insetBottom + 'px');
    var hudH = insetTop + 60, barH = $('bar').offsetHeight || 96;
    var avail = Math.max(200, H - hudH - barH);
    TW = Math.max(34, Math.min(W / 5.9, avail / 5.7)); TH = TW / 2; S = TW / 62;
    OX = W / 2 - TW * 0.15;
    OY = H - barH - 9.4 * TH;
    buildBg(); buildProps();
  }
  window.addEventListener('resize', layout);
  window.cafeCmd = function (c) {
    if (!c || typeof c !== 'object') return;
    if (c.type === 'pause') { extPaused = true; setPlaying(); persist(); }
    else if (c.type === 'resume') { extPaused = false; setPlaying(); }
    else if (c.type === 'insets') {
      insetTop = Math.max(0, +c.top || 0); insetBottom = Math.max(0, +c.bottom || 0); reduced = !!c.reduced;
      layout();
    }
  };
  window.addEventListener('message', function (e) { try { window.cafeCmd(typeof e.data === 'string' ? JSON.parse(e.data) : e.data); } catch (err) {} });
  document.addEventListener('message', function (e) { try { window.cafeCmd(JSON.parse(e.data)); } catch (err) {} });
  document.addEventListener('visibilitychange', function () { if (document.hidden) persist(); });

  var last = 0, saveT = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    if (extPaused) return;
    if (playing) {
      onEvents(E.step(world, dt));
      saveT += dt;
      if (saveT > 15) { saveT = 0; persist(); }
    }
    anim += dt;
    render(dt);
    updateHud();
  }

  // Yalnızca otomatik testlerde (O.debug) dışarı açılır.
  if (O.debug) window.__cafe = { world: function () { return world; }, hits: function () { return hits; }, P: P };

  buildChips();
  layout();
  startPanel();
  requestAnimationFrame(frame);
  post({ type: 'ready' });
})();
`;

const CSS = `
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none}
html,body{margin:0;height:100%;overflow:hidden;background:#4d7f45;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#2b1d12;overscroll-behavior:none}
#c{position:fixed;top:0;right:0;bottom:0;left:0;width:100%;height:100%;touch-action:none;display:block}
button{font:inherit;color:inherit;cursor:pointer}
#hud{position:fixed;left:0;right:0;top:0;padding:calc(var(--top,0px) + 8px) 8px 6px;display:flex;gap:6px;align-items:center;pointer-events:none}
#hud>*{pointer-events:auto}
.pill{height:38px;background:rgba(255,250,240,.94);border-radius:19px;padding:0 10px;display:flex;align-items:center;gap:5px;font-weight:800;font-size:14px;box-shadow:0 2px 8px rgba(0,0,0,.18);white-space:nowrap}
#close{width:38px;height:38px;border:0;border-radius:19px;background:rgba(30,45,28,.55);color:#fff;font-size:22px;line-height:1;flex:none}
#moneyPill{flex:none}#moneyPill .tl{width:22px;height:22px;border-radius:11px;background:radial-gradient(circle at 35% 35%,#ffe58a,#d9a21b);display:grid;place-items:center;font-size:12px;color:#6a4a00;font-weight:900}
#moneyPill.bump{animation:bump .35s ease}
@keyframes bump{40%{transform:scale(1.12)}}
#dayPill{flex:1;min-width:0;flex-direction:column;align-items:stretch;justify-content:center;gap:3px;padding:0 12px}
#dayPill b{font-size:13px;line-height:1}
#dayPill i{display:block;height:5px;border-radius:3px;background:rgba(60,40,20,.15);overflow:hidden}
#dayBar{display:block;height:100%;width:0;background:linear-gradient(90deg,#6fbf73,#f2b233)}
#satPill{flex:none}
#shopBtn{height:38px;border:0;border-radius:19px;padding:0 12px;background:#2e7d4f;color:#fff;font-weight:800;font-size:14px;box-shadow:0 2px 8px rgba(0,0,0,.2);flex:none}
#bar{position:fixed;left:0;right:0;bottom:0;padding:8px 8px calc(var(--bottom,0px) + 10px);background:linear-gradient(180deg,rgba(62,40,22,0),rgba(62,40,22,.55) 30%)}
#bar small{display:block;text-align:center;color:#fff6e4;font-size:11px;font-weight:700;opacity:.9;margin-bottom:5px;text-shadow:0 1px 2px rgba(0,0,0,.5)}
#chips{display:flex;gap:7px;justify-content:center}
.chip{position:relative;flex:1 1 0;max-width:92px;min-width:0;height:68px;border:0;border-radius:16px;background:#fff8ec;box-shadow:0 3px 0 #c9a77a,0 4px 10px rgba(0,0,0,.25);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:4px 2px 8px}
.chip:active{transform:translateY(2px);box-shadow:0 1px 0 #c9a77a}
.chip canvas{width:36px;height:36px}
.chip .nm{font-size:12px;font-weight:800;line-height:1.1}
.chip .cnt{position:absolute;right:6px;top:4px;font-size:12px;font-weight:900;color:#2e7d4f}
.chip .need{position:absolute;left:5px;top:4px;min-width:18px;height:18px;border-radius:9px;background:#e5533d;color:#fff;font-size:11px;font-weight:900;display:none;align-items:center;justify-content:center;padding:0 4px}
.chip.want .need{display:flex}
.chip.want{box-shadow:0 3px 0 #d79b2c,0 0 0 2px #f2b233,0 4px 10px rgba(0,0,0,.25)}
.chip.busy{opacity:.72}
.chip .prog{position:absolute;left:10px;right:10px;bottom:5px;height:4px;border-radius:2px;background:rgba(0,0,0,.08);overflow:hidden}
.chip .prog em{display:block;height:100%;width:0;background:#4caf50}
#ov{position:fixed;top:0;right:0;bottom:0;left:0;display:none;align-items:center;justify-content:center;padding:calc(var(--top,0px) + 16px) 14px calc(var(--bottom,0px) + 16px);background:rgba(18,32,20,.5)}
#ov.on{display:flex}
#panel{width:100%;max-width:420px;max-height:100%;overflow:auto;background:#fff8ec;border-radius:22px;padding:18px 16px 16px;box-shadow:0 10px 30px rgba(0,0,0,.35);-webkit-user-select:text;user-select:text}
#panel h2{margin:0 0 6px;font-size:24px;color:#2e5e33}
#panel h3{margin:16px 0 6px;font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:#8a6a45}
.muted{color:#6b5640;margin:4px 0 10px;font-size:14.5px;line-height:1.45}
.tips{margin:8px 0 12px;padding-left:20px;font-size:14.5px;line-height:1.5;color:#3d2b1a}.tips li{margin:4px 0}
.row{display:flex;gap:10px;margin-top:14px}
.row button{flex:1;height:48px;border-radius:14px;border:0;font-weight:900;font-size:16px}
.go{background:#2e7d4f;color:#fff;box-shadow:0 3px 0 #1d5634}
.ghost{background:#efe2c8;color:#5a3f22;box-shadow:0 3px 0 #d2bf98}
.sum{width:100%;border-collapse:collapse;font-size:15px}.sum td{padding:7px 2px;border-bottom:1px solid #eadcc2}.sum td:last-child{text-align:right;font-weight:800}
.sum .tot td{border:0;font-size:17px;color:#2e5e33}
.shopHead{display:flex;justify-content:space-between;align-items:center}.cash{font-weight:900;background:#ffe9a8;border-radius:12px;padding:6px 10px}
.up{display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid #eee0c6}
.up .ic{width:32px;height:32px;flex:none;font-size:24px;display:grid;place-items:center}
.up .tx{flex:1;min-width:0}.up b{font-size:15px}.up small{display:block;color:#6b5640;font-size:12.5px;line-height:1.35;margin-top:2px}
.dots{margin-left:6px}.dots i{display:inline-block;width:7px;height:7px;border-radius:4px;background:#e3d3b5;margin-right:3px;vertical-align:middle}.dots i.on{background:#2e7d4f}
.buy{flex:none;min-width:78px;height:38px;border:0;border-radius:12px;background:#f2b233;color:#4a2f00;font-weight:900;box-shadow:0 2px 0 #c88d14}
.buy:disabled{background:#eadfca;color:#a08c70;box-shadow:none}
.buy.done{background:#dcefdc;color:#2e7d4f}
`;

/** Çay sekmesindeki kart için: kayıttan gün ve kasa (hiç oynanmamışsa null). Sınırlar motorla aynı. */
export function readCafeProgress(raw: unknown): { day: number; money: number } | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { day?: unknown; money?: unknown };
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const day = ok(r.day) ? Math.floor(Math.min(99999, Math.max(1, r.day))) : 1;
  const money = ok(r.money) ? Math.floor(Math.min(1e9, Math.max(0, r.money))) : 0;
  if (day === 1 && money === 0) return null;
  return { day, money };
}

/** WebView/iframe içine verilen tam HTML. */
export function cafeHtml(o: { save: unknown; debug?: boolean }): string {
  // Kayıt bir betik içine gömülür: "<" kaçırılır ki kayıttaki metin betiği kapatamasın.
  const opts = JSON.stringify({ save: o.save ?? null, debug: o.debug === true }).replace(/</g, '\\u003c');
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<title>Çay Bahçem</title>
<style>${CSS}</style></head><body>
<canvas id="c" aria-label="Çay bahçesi sahnesi"></canvas>
<div id="hud">
<button id="close" aria-label="Oyunu kapat">×</button>
<div class="pill" id="moneyPill" aria-label="Kasa"><span class="tl">₺</span><b id="money">0 TL</b></div>
<div class="pill" id="dayPill"><b id="day">Gün 1</b><i><span id="dayBar"></span></i></div>
<div class="pill" id="satPill" aria-label="Müşteri memnuniyeti"><span id="face">😊</span><b id="sat">%70</b></div>
<button id="shopBtn">Dükkân</button>
</div>
<div id="bar"><small>Hazırla · sonra müşteriye dokun</small><div id="chips"></div></div>
<div id="ov"><div id="panel" role="dialog"></div></div>
<script>window.__CAFE_OPTS=${opts};</script>
<script>${CAFE_ENGINE_JS}</script>
<script>${CAFE_PAGE_JS}</script>
</body></html>`;
}
