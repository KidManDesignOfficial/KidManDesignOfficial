/**
 * "Çay Hasadı" oyun sayfası: HTML5 Canvas çizimi, dokunma, üst/alt çubuk, giriş ve sonuç panelleri, ses.
 * Kurallar `harvestEngine.ts` içindedir. Sayfa WebView (telefon) ya da iframe (web) içinde çalışır;
 * dışarıya yalnızca kısa iletiler gönderir (hazır, titreşim, rekor, kapat).
 *
 * Çizim gerçek çay bitkisine göre yapılır: budanmış çalının düz toplama tablası, koyu yeşil parlak ve
 * kenarı dişli olgun yapraklar; tablanın üstünden çıkan sürgünlerde gümüşi tomurcuk, açılan açık yeşil
 * "iki yaprak bir tomurcuk", sonra uzayıp koyulaşan sert yapraklar.
 *
 * Metin düz JavaScript olarak gömülür (Hermes fonksiyon kaynağını tutmaz); ters tırnak ve dolar-süslü
 * parantez kullanılmaz.
 */
import { HARVEST_ENGINE_JS } from './harvestEngine.ts';

export type HarvestCommand =
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'insets'; top: number; bottom: number; reduced: boolean };

export type HarvestMessage =
  | { type: 'ready' }
  | { type: 'haptic'; kind: 'tap' | 'press' | 'success' }
  | { type: 'record'; kg: number }
  | { type: 'close' }
  | { type: 'error'; reason: string };

export const HARVEST_PAGE_JS = String.raw`
(function () {
  'use strict';
  var E = HarvestEngine, O = window.__HARVEST_OPTS || {};
  var PRICE = Math.max(0, +O.price || 0), best = Math.max(0, +O.best || 0);
  var MUTE_KEY = 'rizehaber.harvest.muted';

  function $(id) { return document.getElementById(id); }
  function post(m) {
    var s = JSON.stringify(m);
    try {
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s);
      else if (window.parent && window.parent !== window) window.parent.postMessage(s, '*');
    } catch (e) {}
  }
  window.onerror = function (msg) { post({ type: 'error', reason: String(msg).slice(0, 200) }); };
  function haptic(kind) { post({ type: 'haptic', kind: kind }); }

  function fmt(v, d) { return (Math.round(v * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d).replace('.', ','); }
  function lira(v) { return String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' ₺'; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  // ——— Ses (Web Audio ile kısa tınılar; dosya yok) ———
  var muted = false;
  try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch (e) {}
  var AC = null;
  function tone(f, d, type, vol, delay) {
    var t0 = AC.currentTime + (delay || 0), o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(g); g.connect(AC.destination); o.start(t0); o.stop(t0 + d + 0.02);
  }
  function sfx(k) {
    if (muted) return;
    try {
      if (!AC) { var C = window.AudioContext || window.webkitAudioContext; if (!C) return; AC = new C(); }
      if (AC.state === 'suspended') AC.resume();
      if (k === 'snip') { tone(2600, 0.035, 'square', 0.012); tone(1900, 0.04, 'triangle', 0.03, 0.025); }
      else if (k === 'fresh') { tone(988, 0.08, 'sine', 0.05); tone(1480, 0.12, 'sine', 0.04, 0.05); }
      else if (k === 'gold') { tone(1046, 0.09, 'sine', 0.06); tone(1318, 0.09, 'sine', 0.06, 0.07); tone(1568, 0.09, 'sine', 0.06, 0.14); tone(2093, 0.2, 'sine', 0.05, 0.21); }
      else if (k === 'early') { tone(262, 0.12, 'triangle', 0.05); tone(196, 0.16, 'triangle', 0.04, 0.08); }
      else if (k === 'hire') { tone(659, 0.08, 'triangle', 0.05); tone(988, 0.14, 'triangle', 0.05, 0.08); }
      else if (k === 'rain') { tone(523, 0.3, 'sine', 0.035); tone(659, 0.3, 'sine', 0.03, 0.12); tone(784, 0.4, 'sine', 0.03, 0.24); }
      else if (k === 'tick') tone(1200, 0.05, 'sine', 0.035);
      else if (k === 'end') { tone(784, 0.1, 'sine', 0.05); tone(988, 0.1, 'sine', 0.05, 0.1); tone(1175, 0.1, 'sine', 0.05, 0.2); tone(1568, 0.3, 'sine', 0.05, 0.3); }
    } catch (e) {}
  }

  // ——— Renkler ———
  // Renk: '#rrggbb' ya da mix() çıktısı 'rgb(r,g,b)' (iç içe karıştırma için ikisi de okunur).
  function hex(h) {
    if (h.charAt(0) === '#') return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    var m = h.match(/\d+/g) || [0, 0, 0];
    return [+m[0], +m[1], +m[2]];
  }
  function mix(a, b, t) {
    var x = hex(a), y = hex(b);
    t = clamp(t, 0, 1);
    return 'rgb(' + Math.round(x[0] + (y[0] - x[0]) * t) + ',' + Math.round(x[1] + (y[1] - x[1]) * t) + ',' + Math.round(x[2] + (y[2] - x[2]) * t) + ')';
  }
  var OLD = ['#2b5e26', '#336b2c', '#3b7631', '#285622', '#41803a', '#2f6629'];
  var LOOKS = [
    { dress: '#c0392b', scarf: '#f4d03f', dot: '#c0392b', apron: '#f6efe3' },
    { dress: '#7d3c98', scarf: '#f5b7b1', dot: '#7d3c98', apron: '#efe7f5' },
    { dress: '#1f618d', scarf: '#f8c471', dot: '#a04000', apron: '#e8f1f8' },
    { dress: '#b84a12', scarf: '#fdebd0', dot: '#b84a12', apron: '#fbf2e6' },
    { dress: '#117a65', scarf: '#f9e79f', dot: '#117a65', apron: '#eaf6f2' },
    { dress: '#a93263', scarf: '#d6eaf8', dot: '#a93263', apron: '#f9eef3' },
    { dress: '#2e4053', scarf: '#f5cba7', dot: '#c0392b', apron: '#eef1f4' },
    { dress: '#9a6a0c', scarf: '#e8daef', dot: '#7d3c98', apron: '#f8f2e4' },
  ];

  // ——— Yaprak ———
  // Çay yaprağı: eliptik-mızrak biçimli, sivri uçlu, kenarı ince dişli, parlak; belirgin orta damar.
  function leafPath(c, len, wid) {
    c.beginPath();
    c.moveTo(0, 0);
    c.bezierCurveTo(len * 0.2, -wid * 1.05, len * 0.66, -wid * 0.9, len, 0);
    c.bezierCurveTo(len * 0.66, wid * 0.9, len * 0.2, wid * 1.05, 0, 0);
    c.closePath();
  }
  function leaf(c, x, y, ang, len, wid, col, gloss, detail, flat) {
    if (len < 0.8) return;
    c.save();
    c.translate(x, y);
    if (flat) c.scale(1, flat);
    c.rotate(ang);
    leafPath(c, len, wid);
    c.fillStyle = col;
    c.fill();
    if (detail === 'lite' && len > 4) {
      // Her karede çizilen sürgün yaprakları: kırpma ve kesikli çizgi yok (telefon başarımı).
      c.beginPath();
      c.moveTo(0, 0);
      c.bezierCurveTo(len * 0.2, -wid * 1.0, len * 0.66, -wid * 0.85, len, 0);
      c.quadraticCurveTo(len * 0.5, -wid * 0.12, 0, 0);
      c.fillStyle = 'rgba(255,255,255,' + gloss + ')';
      c.fill();
      c.strokeStyle = 'rgba(235,255,200,0.5)';
      c.lineWidth = Math.max(0.5, wid * 0.13);
      c.beginPath(); c.moveTo(len * 0.03, 0); c.quadraticCurveTo(len * 0.5, -wid * 0.1, len * 0.93, 0); c.stroke();
    } else if (detail === true && len > 5) {
      c.save();
      c.clip();
      c.fillStyle = 'rgba(255,255,255,' + gloss + ')';
      c.fillRect(0, -wid * 1.1, len, wid * 0.95);
      c.fillStyle = 'rgba(0,0,0,0.12)';
      c.fillRect(0, wid * 0.15, len, wid);
      c.restore();
      // Dişli kenar ve damarlar
      c.lineWidth = Math.max(0.5, wid * 0.09);
      c.strokeStyle = 'rgba(10,40,10,0.35)';
      if (len > 9 && c.setLineDash) { c.setLineDash([1.1, 1.3]); leafPath(c, len, wid); c.stroke(); c.setLineDash([]); }
      c.strokeStyle = 'rgba(235,255,200,0.45)';
      c.lineWidth = Math.max(0.5, wid * 0.13);
      c.beginPath(); c.moveTo(len * 0.03, 0); c.quadraticCurveTo(len * 0.5, -wid * 0.1, len * 0.93, 0); c.stroke();
      if (len > 12) {
        c.lineWidth = Math.max(0.4, wid * 0.06);
        c.strokeStyle = 'rgba(235,255,200,0.22)';
        c.beginPath();
        for (var i = 1; i <= 4; i++) {
          var px = len * (0.16 + i * 0.16);
          c.moveTo(px, -wid * 0.04); c.lineTo(px + len * 0.1, -wid * 0.62);
          c.moveTo(px, wid * 0.04); c.lineTo(px + len * 0.1, wid * 0.62);
        }
        c.stroke();
      }
    }
    c.restore();
  }

  // ——— Tuval ve alan ———
  var cv = $('c'), ctx = cv.getContext('2d');
  var bg = document.createElement('canvas'), bctx = bg.getContext('2d');
  var W = 0, H = 0, DPR = 1, FY = 0, FH = 0, insetTop = 0, insetBottom = 0, reduced = false, extPaused = false;
  var phase = 'intro', game = null, seed = (Date.now() % 2147483647) || 1;
  var imgs = {}, parts = [], texts = [], drops = [], trail = [], finger = null, stroke = null, lastPt = null;
  var banner = null, toast = null, anim = 0, lastTick = -1, record = false, shake = 0;
  var rowMinY = 0, rowMaxY = 1, baseR = 40;

  function newGame() {
    seed = (seed * 7919 + Date.now()) % 2147483647 || 1;
    game = E.createGame(W, FH, seed);
    rowMinY = Infinity; rowMaxY = -Infinity; baseR = 0;
    for (var i = 0; i < game.bushes.length; i++) {
      var b = game.bushes[i];
      rowMinY = Math.min(rowMinY, b.y); rowMaxY = Math.max(rowMaxY, b.y); baseR = Math.max(baseR, b.r);
    }
    buildBushes();
    buildBg();
  }

  // ——— Arka plan: sisli dağlar, uzak çay yamaçları, teraslar ———
  function ridge(c, y0, amp, seedK, color, w) {
    c.beginPath(); c.moveTo(0, H);
    for (var x = 0; x <= w + 10; x += 10) {
      var y = y0 - amp * (0.55 * Math.sin(x / w * 3.1 + seedK) + 0.3 * Math.sin(x / w * 7.3 + seedK * 2.1) + 0.15 * Math.sin(x / w * 13 + seedK));
      c.lineTo(x, y);
    }
    c.lineTo(w, H); c.closePath(); c.fillStyle = color; c.fill();
  }
  function buildBg() {
    bg.width = cv.width; bg.height = cv.height;
    var c = bctx;
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    var sky = c.createLinearGradient(0, 0, 0, FY + 80);
    sky.addColorStop(0, '#bcdbe6'); sky.addColorStop(1, '#e9f1df');
    c.fillStyle = sky; c.fillRect(0, 0, W, H);
    var hz = FY + Math.max(10, rowMinY - baseR * 0.9);
    ridge(c, hz - 70, 26, 1.3, '#a9c7bb', W);
    ridge(c, hz - 40, 22, 4.1, '#8fb7a0', W);
    // Uzak yamaçta çay sıraları
    c.save();
    ridge(c, hz - 14, 18, 2.2, '#6fa274', W);
    c.clip();
    c.strokeStyle = 'rgba(40,90,45,0.35)'; c.lineWidth = 2;
    for (var k = 0; k < 9; k++) {
      c.beginPath();
      for (var x = 0; x <= W; x += 12) c.lineTo(x, hz - 18 + k * 7 + Math.sin(x / 40 + k) * 2);
      c.stroke();
    }
    c.restore();
    // Sis
    var mist = c.createLinearGradient(0, hz - 60, 0, hz + 10);
    mist.addColorStop(0, 'rgba(240,246,236,0)'); mist.addColorStop(0.6, 'rgba(240,246,236,0.55)'); mist.addColorStop(1, 'rgba(240,246,236,0)');
    c.fillStyle = mist; c.fillRect(0, hz - 60, W, 70);
    // Bahçe yamacı
    var g = c.createLinearGradient(0, hz, 0, H);
    g.addColorStop(0, '#6a9d50'); g.addColorStop(0.5, '#4d8640'); g.addColorStop(1, '#2f6233');
    c.fillStyle = g; c.fillRect(0, hz, W, H - hz);
    // Teraslar: her sıranın altında toprak yol ve taş kenar
    if (!game) return;
    var rows = {};
    for (var i = 0; i < game.bushes.length; i++) { var b = game.bushes[i]; if (!rows[b.row]) rows[b.row] = b; }
    var rand = E.rng(seed ^ 99);
    for (var r in rows) {
      var bb = rows[r], ty = FY + bb.y + bb.r * 0.5, th = bb.r * 0.42;
      c.fillStyle = 'rgba(25,60,28,0.35)'; c.fillRect(0, ty - th * 0.35, W, th * 0.4);
      var p = c.createLinearGradient(0, ty, 0, ty + th);
      p.addColorStop(0, '#8b6a45'); p.addColorStop(1, '#6a4c2f');
      c.fillStyle = p; c.fillRect(0, ty, W, th);
      c.fillStyle = 'rgba(255,240,210,0.18)'; c.fillRect(0, ty, W, 1.5);
      for (var s = 0; s < W / 9; s++) {
        c.fillStyle = 'rgba(' + (150 + Math.floor(rand() * 50)) + ',' + (130 + Math.floor(rand() * 40)) + ',100,0.55)';
        c.beginPath(); c.ellipse(rand() * W, ty + th * (0.3 + rand() * 0.6), 1 + rand() * 2.2, 0.8 + rand() * 1.2, 0, 0, 6.3); c.fill();
      }
      c.fillStyle = 'rgba(20,50,22,0.45)'; c.fillRect(0, ty + th, W, 2.5);
      // Çimen tutamları
      c.strokeStyle = 'rgba(120,170,80,0.6)'; c.lineWidth = 1;
      for (var q = 0; q < W / 14; q++) {
        var gx = rand() * W, gy = ty + th + 4 + rand() * th * 0.6;
        c.beginPath(); c.moveTo(gx, gy); c.lineTo(gx - 2, gy - 5); c.moveTo(gx, gy); c.lineTo(gx + 2, gy - 6); c.stroke();
      }
    }
    // Çalı gövdeleri hareket etmez: arka plana bir kez işlenir (her karede yeniden çizilmez).
    var order = game.bushes.slice().sort(function (a, b2) { return a.y - b2.y; });
    for (var o = 0; o < order.length; o++) {
      var img = imgs[order[o].id];
      if (img) c.drawImage(img.c, order[o].x - img.ox, FY + order[o].y - img.oy, img.w, img.h);
    }
  }

  // ——— Çalı gövdesi (bir kez çizilir): olgun yaprak kümesi ve budanmış düz tabla ———
  function buildBushes() {
    imgs = {};
    shootCache = {};
    for (var i = 0; i < game.bushes.length; i++) imgs[game.bushes[i].id] = bushImage(game.bushes[i]);
  }
  function bushImage(b) {
    var r = b.r, w = r * 2.6, h = r * 1.75;
    var cnv = document.createElement('canvas');
    cnv.width = Math.ceil(w * DPR); cnv.height = Math.ceil(h * DPR);
    var c = cnv.getContext('2d');
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    var cx = r * 1.3, yT = r * 0.4, bot = r * 1.45, rand = E.rng(b.seed), i;
    // Gölge
    c.fillStyle = 'rgba(0,0,0,0.28)';
    c.beginPath(); c.ellipse(cx, bot + r * 0.03, r * 1.08, r * 0.2, 0, 0, 6.3); c.fill();
    // Gövde
    c.beginPath();
    c.moveTo(cx - r, yT);
    c.bezierCurveTo(cx - r * 1.12, yT + r * 0.35, cx - r * 1.04, bot - r * 0.15, cx - r * 0.86, bot);
    c.quadraticCurveTo(cx, bot + r * 0.16, cx + r * 0.86, bot);
    c.bezierCurveTo(cx + r * 1.04, bot - r * 0.15, cx + r * 1.12, yT + r * 0.35, cx + r, yT);
    c.ellipse(cx, yT, r, r * 0.26, 0, 0, Math.PI, true);
    c.closePath();
    var body = c.createLinearGradient(0, yT, 0, bot);
    body.addColorStop(0, '#24552a'); body.addColorStop(1, '#10301a');
    c.fillStyle = body; c.fill();
    // Yan yapraklar: pul gibi üst üste binen, dışa ve hafif aşağı bakan geniş parlak yapraklar.
    // Arkadan öne (yukarıdan aşağı) çizilir; alttakiler öndedir.
    var L = r * 0.27, side = [];
    for (i = 0; i < 120; i++) {
      var t = Math.pow(rand(), 0.9), ly = yT + r * 0.02 + t * (bot - yT - r * 0.1);
      var hw = r * (1.02 + 0.08 * Math.sin(t * Math.PI)) - r * 0.14 * t * t;
      var u2 = rand() * 2 - 1, lx = cx + u2 * hw * 0.92;
      side.push({ x: lx, y: ly, t: t, u: u2 });
    }
    side.sort(function (a, b2) { return a.y - b2.y; });
    for (i = 0; i < side.length; i++) {
      var s = side[i];
      // Kenarda yana, ortada öne-aşağı (bize doğru) bakar; dik değil, yatığa yakın.
      var out = s.u * 1.25, ang = Math.PI / 2 - out + (rand() - 0.5) * 0.8;
      if (Math.abs(s.u) > 0.75) ang = (s.u > 0 ? 0.35 : Math.PI - 0.35) + (rand() - 0.5) * 0.7;
      var col = mix(OLD[Math.floor(rand() * OLD.length)], '#0f2a14', s.t * 0.45 + rand() * 0.08);
      if (s.u < -0.2 && s.t < 0.5) col = mix(col, '#6aa452', 0.15);
      var len = L * (0.85 + rand() * 0.35);
      leaf(c, s.x, s.y, ang, len, len * 0.42, col, 0.12 + (1 - s.t) * 0.1, true, 0.75);
    }
    // Tabla: yukarıdan görülen sık yapraklar (perspektifle basık)
    c.save();
    c.beginPath(); c.ellipse(cx, yT, r * 1.02, r * 0.29, 0, 0, 6.3); c.clip();
    c.fillStyle = '#2c6328'; c.fillRect(cx - r * 1.1, yT - r * 0.3, r * 2.2, r * 0.6);
    for (i = 0; i < 46; i++) {
      var a = rand() * 6.283, rr = Math.sqrt(rand());
      var tx = cx + Math.cos(a) * r * 0.98 * rr, ty = yT + Math.sin(a) * r * 0.26 * rr;
      var col2 = mix(OLD[Math.floor(rand() * OLD.length)], '#5b9a45', 0.15 + rand() * 0.25);
      var l2 = L * (0.75 + rand() * 0.35);
      leaf(c, tx, ty, rand() * 6.283, l2, l2 * 0.38, col2, 0.16, true, 0.5);
    }
    c.restore();
    // Tabla kenarından sarkan yapraklar
    for (i = 0; i < 20; i++) {
      var f = (i + rand() * 0.6) / 20, ex = cx - r + f * 2 * r, ey = yT + Math.sqrt(Math.max(0, 1 - Math.pow((ex - cx) / r, 2))) * r * 0.26;
      var l3 = L * (0.8 + rand() * 0.3);
      leaf(c, ex, ey - 1, Math.PI * 0.5 + (ex - cx) / r * 0.9 + (rand() - 0.5) * 0.5, l3, l3 * 0.36, mix(OLD[Math.floor(rand() * OLD.length)], '#4f8f3c', 0.2), 0.14, true, 0);
    }
    // Üst ışık
    var hl = c.createRadialGradient(cx - r * 0.3, yT - r * 0.1, 1, cx - r * 0.3, yT, r * 1.2);
    hl.addColorStop(0, 'rgba(255,255,220,0.12)'); hl.addColorStop(1, 'rgba(255,255,220,0)');
    c.fillStyle = hl;
    c.beginPath(); c.ellipse(cx, yT + r * 0.25, r * 1.05, r * 0.6, 0, 0, 6.3); c.fill();
    return { c: cnv, w: w, h: h, ox: r * 1.3, oy: r * 0.95 };
  }

  // ——— Sürgün (her karede): tomurcuk → iki yaprak bir tomurcuk → uzayan, koyulaşan sert yapraklar ———
  var BIRTH = [0.06, 0.3, 1.42, 1.75];
  function drawShoot(c, x, y, r, sg, tilt, side, gold, sway) {
    if (sg < 0.03) {
      // Az önce koparılmış: kısa kesik sap
      c.strokeStyle = '#6d5a32'; c.lineWidth = Math.max(1, r * 0.03);
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + tilt * 2, y - r * 0.05); c.stroke();
      return;
    }
    var m = clamp((sg - 1.3) / 0.8, 0, 1);
    var hS = r * (0.05 + 0.3 * Math.min(sg, 1) + 0.22 * Math.max(0, sg - 1) / 1.2);
    var tx = x + (tilt + sway) * hS * 0.6, ty = y - hS;
    var mx = x + (tilt + sway) * hS * 0.15, my = y - hS * 0.55;
    // Sap
    c.strokeStyle = mix(gold ? '#c9b24a' : '#86b94e', '#7d6a3c', m * 0.8);
    c.lineWidth = Math.max(1, r * (0.028 + 0.012 * m));
    c.lineCap = 'round';
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(mx, my, tx, ty); c.stroke();
    // Yapraklar: yaşlısı aşağıda, en genci tomurcuğun hemen altında; sırayla iki yana açılır.
    var n = 0, i;
    for (i = 0; i < BIRTH.length; i++) if (sg > BIRTH[i]) n++;
    for (i = 0; i < n; i++) {
      var age = sg - BIRTH[i], open = clamp(age / 0.5, 0, 1);
      var f = n === 1 ? 0.62 : 0.22 + 0.58 * (i / (n - 1));
      var px = x + (tx - x) * f + (mx - (x + tx) / 2) * 4 * f * (1 - f), py = y + (ty - y) * f;
      var dir = (i % 2 ? 1 : -1) * side;
      var droop = clamp((sg - 1.2) / 1, 0, 1) * (i < 2 ? 1 : 0.5);
      var ang = -Math.PI / 2 + tilt + dir * (0.12 + 0.95 * open + 0.55 * droop);
      var older = i < 2 ? clamp((sg - 1.25) / 0.6, 0, 1) : clamp((sg - BIRTH[i] - 0.25) / 0.5, 0, 1);
      var len = r * (0.1 + 0.24 * open + (i < 2 ? 0.1 : 0.14) * older);
      var wid = len * (0.16 + 0.22 * open);
      var col = gold ? mix('#f3e27a', '#d6b937', older)
        : mix(mix('#cde79a', '#a7d64e', open), mix('#5f9a38', '#3f7a2e', m), older);
      leaf(c, px, py, ang, len, wid, col, 0.24 - 0.12 * older, 'lite', 0);
    }
    // Tomurcuk: ince, sivri, gümüşi tüylü; kabalaşınca küçülür (uyuyan tomurcuk).
    var bl = r * (sg < 1.45 ? 0.07 + 0.07 * Math.min(sg, 1) : 0.08 - 0.03 * m);
    var bcol = gold ? '#fff0a0' : sg < 1.45 ? '#dcefb4' : mix('#b9d77f', '#6f8f3a', m);
    c.save();
    c.translate(tx, ty); c.rotate(-Math.PI / 2 + tilt + sway);
    leafPath(c, bl, bl * 0.26);
    c.fillStyle = bcol; c.fill();
    if (sg < 1.45) { c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 0.7; c.stroke(); }
    c.restore();
  }
  // Filiz katmanı önbelleği: her çalının sürgünleri ayrı bir tuvale çizilir ve yalnızca büyüme gözle
  // görülür kadar değişince (ya da altın filiz değişince) yenilenir. Rüzgâr, katmanı eğerek verilir.
  var shootCache = {}, shootBudget = 0;
  function shootLayer(b) {
    var key = Math.round(b.growth * 16) + (b.gold ? 'g' : '');
    var e = shootCache[b.id], r = b.r;
    // Kare başına sınırlı yenileme: kesilen (sıfırlanan) ya da altın değişen çalı öncelikli, kalanı sıradaki karede.
    if (e && (e.key === key || (shootBudget <= 0 && b.growth > 0.05 && e.gold === b.gold))) return e;
    shootBudget--;
    if (!e) {
      var cnv = document.createElement('canvas');
      e = { c: cnv, w: r * 2.6, h: r * 1.3, ox: r * 1.3, oy: r * 1.05, key: '' };
      cnv.width = Math.ceil(e.w * DPR); cnv.height = Math.ceil(e.h * DPR);
      shootCache[b.id] = e;
    }
    var c = e.c.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, e.c.width, e.c.height);
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    var list = b.shoots.slice().sort(function (p, q) { return p.v - q.v; });
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      drawShoot(c, e.ox + s.u * r * 0.86, e.oy + s.v * r * 0.18, r, clamp(b.growth * s.k, 0, E.MAX_G), s.tilt, s.side, b.gold, 0);
    }
    e.key = key;
    e.gold = b.gold;
    return e;
  }
  function drawShoots(c, b, oy) {
    var r = b.r, yT = oy + b.y - r * 0.55, st = E.stageOf(b.growth);
    if (b.gold) {
      var gl = c.createRadialGradient(b.x, yT - r * 0.15, 1, b.x, yT - r * 0.1, r * 1.05);
      var pulse = 0.35 + 0.2 * Math.sin(anim * 5);
      gl.addColorStop(0, 'rgba(255,225,90,' + pulse + ')'); gl.addColorStop(1, 'rgba(255,225,90,0)');
      c.fillStyle = gl; c.beginPath(); c.ellipse(b.x, yT - r * 0.1, r * 1.05, r * 0.6, 0, 0, 6.3); c.fill();
    }
    var e = shootLayer(b);
    var rain = game && game.raining;
    var sway = reduced ? 0 : Math.sin(anim * (rain ? 3.2 : 1.6) + b.id * 1.7) * (rain ? 0.09 : 0.04);
    // Rüzgâr: katman yatayda hafifçe kayar (eğme dönüşümünden çok daha ucuz).
    c.drawImage(e.c, b.x - e.ox + sway * r * 0.5, yT - e.oy, e.w, e.h);
    // Tam olgunluk ipucu: tazelerin tepesinde hafif ışıltı
    if (!reduced && st === 'fresh' && Math.abs(b.growth - 1) < 0.18) {
      var tw = (Math.sin(anim * 6 + b.id) + 1) / 2;
      star(c, b.x + r * 0.35, yT - r * 0.42, r * 0.07 * (0.6 + tw * 0.6), 'rgba(255,255,230,' + (0.5 + tw * 0.4) + ')');
    }
    if (b.gold && !reduced) {
      for (var k = 0; k < 3; k++) {
        var a = anim * 1.4 + k * 2.1, tw2 = (Math.sin(anim * 7 + k * 2) + 1) / 2;
        star(c, b.x + Math.cos(a) * r * 0.7, yT - r * 0.3 + Math.sin(a) * r * 0.2, r * 0.08 * (0.5 + tw2), 'rgba(255,240,150,' + (0.6 + tw2 * 0.4) + ')');
      }
    }
  }
  function star(c, x, y, s, col) {
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(x, y - s * 2); c.quadraticCurveTo(x, y, x + s * 2, y); c.quadraticCurveTo(x, y, x, y + s * 2); c.quadraticCurveTo(x, y, x - s * 2, y); c.quadraticCurveTo(x, y, x, y - s * 2);
    c.fill();
  }

  // ——— Çay toplayıcı: renkli yazma, sırtında örme küfe, elinde çay makası, ayağında lastik ———
  function depthScale(y) { return 0.7 + 0.3 * clamp((y - rowMinY) / Math.max(1, rowMaxY - rowMinY), 0, 1.15); }
  function drawWorker(c, w) {
    var look = LOOKS[w.look % LOOKS.length];
    var u = baseR * depthScale(w.y) * 1.75 / 40, x = w.x, y = FY + w.y;
    var walking = w.mode === 'walk' && !reduced, cutting = w.mode === 'cut' && !reduced;
    var ph = anim * (walking ? 9 : 14) + w.id * 1.3;
    var bob = walking ? Math.abs(Math.sin(ph)) * -1.2 * u : 0;
    c.save();
    c.translate(x, y);
    c.scale(w.facing, 1);
    // Gölge
    c.fillStyle = 'rgba(0,0,0,0.25)';
    c.beginPath(); c.ellipse(0, 0, 9 * u, 2.4 * u, 0, 0, 6.3); c.fill();
    // Bacaklar (şalvar) ve lastik ayakkabı
    var swing = walking ? Math.sin(ph) * 0.45 : 0;
    for (var k = -1; k <= 1; k += 2) {
      c.save();
      c.translate(k * 1.6 * u, -12 * u + bob);
      c.rotate(swing * k);
      c.fillStyle = '#3b2b4a'; c.fillRect(-1.8 * u, 0, 3.6 * u, 10.5 * u);
      c.fillStyle = '#1d1d22'; c.beginPath(); c.ellipse(0.9 * u, 11.2 * u, 2.6 * u, 1.3 * u, 0, 0, 6.3); c.fill();
      c.restore();
    }
    c.translate(0, bob);
    // Sırttaki küfe (örme sepet) ve içindeki filizler
    c.save();
    c.translate(-6.2 * u, -30 * u);
    c.rotate(-0.12);
    var fill = clamp(w.carried / 4, 0, 1);
    c.fillStyle = '#9bd14f';
    c.beginPath();
    for (var q = 0; q < 5; q++) { var qx = -3 * u + q * 1.6 * u, qy = -0.6 * u - fill * 2.4 * u * Math.sin(q / 4 * Math.PI); c.moveTo(qx + 2.2 * u, qy); c.ellipse(qx, qy, 2.2 * u, (0.9 + fill * 1.4) * u, 0, 0, 6.3); }
    c.fill();
    c.beginPath();
    c.moveTo(-5 * u, 0); c.lineTo(4.2 * u, 0); c.lineTo(2.6 * u, 15 * u); c.lineTo(-3.6 * u, 15 * u); c.closePath();
    c.fillStyle = '#a8743f'; c.fill();
    c.strokeStyle = '#6e4724'; c.lineWidth = Math.max(0.6, 0.55 * u);
    c.beginPath();
    for (var bnd = 1; bnd < 6; bnd++) { var by = bnd * 2.5 * u, sh = bnd / 6; c.moveTo(-5 * u + 1.4 * u * sh, by); c.lineTo(4.2 * u - 1.6 * u * sh, by); }
    c.stroke();
    c.globalAlpha = 0.45;
    c.beginPath();
    for (var v = -3; v <= 3; v++) { c.moveTo(v * 1.3 * u, 0); c.lineTo(v * 0.9 * u, 15 * u); }
    c.stroke();
    c.globalAlpha = 1;
    c.fillStyle = '#7c5129'; c.fillRect(-5.3 * u, -0.6 * u, 9.8 * u, 1.4 * u);
    c.restore();
    // Elbise ve önlük
    c.fillStyle = look.dress;
    c.beginPath();
    c.moveTo(-4.5 * u, -31 * u); c.quadraticCurveTo(0, -33 * u, 4.5 * u, -31 * u);
    c.lineTo(6.2 * u, -11 * u); c.lineTo(-6.2 * u, -11 * u); c.closePath(); c.fill();
    c.fillStyle = look.apron;
    c.beginPath(); c.moveTo(0.8 * u, -24 * u); c.lineTo(5 * u, -24 * u); c.lineTo(6 * u, -12 * u); c.lineTo(1.2 * u, -12 * u); c.closePath(); c.fill();
    c.fillStyle = look.dot; c.globalAlpha = 0.35;
    c.fillRect(1.4 * u, -20 * u, 4.2 * u, 0.7 * u); c.fillRect(1.6 * u, -16.5 * u, 4.4 * u, 0.7 * u);
    c.globalAlpha = 1;
    // Küfe askısı
    c.strokeStyle = '#5a3a1c'; c.lineWidth = 1.1 * u;
    c.beginPath(); c.moveTo(-2.5 * u, -31 * u); c.lineTo(1.5 * u, -22 * u); c.stroke();
    // Baş ve yazma
    c.fillStyle = '#e9be98';
    c.beginPath(); c.arc(1.2 * u, -36 * u, 4.2 * u, 0, 6.3); c.fill();
    c.fillStyle = look.scarf;
    c.beginPath(); c.arc(0.6 * u, -37 * u, 4.8 * u, Math.PI * 0.85, Math.PI * 2.05); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(-4 * u, -37 * u); c.quadraticCurveTo(-6 * u, -32 * u, -3.2 * u, -29 * u); c.lineTo(-1.2 * u, -33 * u); c.closePath(); c.fill();
    c.fillStyle = look.dot;
    c.beginPath(); c.arc(-1.4 * u, -39.4 * u, 0.6 * u, 0, 6.3); c.arc(1.8 * u, -40.6 * u, 0.6 * u, 0, 6.3); c.arc(-3.3 * u, -35.6 * u, 0.6 * u, 0, 6.3); c.fill();
    c.fillStyle = '#2a1a12'; c.beginPath(); c.arc(3.6 * u, -36.4 * u, 0.55 * u, 0, 6.3); c.fill();
    c.fillStyle = 'rgba(220,90,80,0.35)'; c.beginPath(); c.arc(3 * u, -34.6 * u, 0.9 * u, 0, 6.3); c.fill();
    // Kol ve çay makası: keserken makas açılıp kapanır, kol filize uzanır.
    var armA = cutting ? -1.05 + Math.sin(ph) * 0.18 : walking ? 0.25 + Math.sin(ph) * 0.3 : 0.15;
    c.save();
    c.translate(2.6 * u, -29.5 * u);
    c.rotate(armA);
    c.fillStyle = look.dress; c.fillRect(-1.3 * u, 0, 2.6 * u, 9 * u);
    c.fillStyle = '#e9be98'; c.beginPath(); c.arc(0, 9.6 * u, 1.4 * u, 0, 6.3); c.fill();
    c.translate(0, 10 * u);
    var open = cutting ? 0.15 + Math.abs(Math.sin(ph)) * 0.3 : 0.08;
    c.strokeStyle = '#7b5530'; c.lineWidth = 1.2 * u;
    c.beginPath(); c.moveTo(-0.5 * u, -1 * u); c.lineTo(0, 3 * u); c.stroke();
    c.strokeStyle = '#cfd8dc'; c.lineWidth = 0.9 * u;
    c.beginPath();
    c.moveTo(0, 3 * u); c.lineTo(Math.sin(open) * 6 * u, 3 * u + Math.cos(open) * 6 * u);
    c.moveTo(0, 3 * u); c.lineTo(-Math.sin(open) * 6 * u, 3 * u + Math.cos(open) * 6 * u);
    c.stroke();
    c.restore();
    c.restore();
  }

  // ——— Efektler ———
  var kgTarget = { x: 0, y: 0 };
  function measureTargets() {
    var r = $('kgPill').getBoundingClientRect();
    kgTarget = { x: r.left + 22, y: r.top + r.height / 2 };
  }
  function burst(cutEv) {
    var x = cutEv.x, y = FY + cutEv.y, st = cutEv.stage;
    var col = cutEv.gold ? '#f3d955' : st === 'fresh' ? '#a7d64e' : st === 'coarse' ? '#4f8a33' : '#cde79a';
    var n = reduced ? 0 : st === 'young' ? 3 : cutEv.crew ? 3 : 6;
    for (var i = 0; i < n; i++) {
      var fly = st !== 'young' && !cutEv.crew;
      parts.push({
        x: x + (Math.random() - 0.5) * 30, y: y + (Math.random() - 0.5) * 10,
        vx: (Math.random() - 0.5) * 140, vy: -60 - Math.random() * 120, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 10,
        col: col, life: 0, max: fly ? 0.75 + Math.random() * 0.2 : 0.7, fly: fly, sx: 0, sy: 0, len: 5 + Math.random() * 4,
      });
    }
    var label = st === 'young' ? 'erken!' : '+' + fmt(cutEv.kg, 2) + ' kg';
    texts.push({ x: x, y: y - 16, text: label, col: st === 'young' ? '#ffb4a0' : cutEv.crew ? '#ffe3a3' : cutEv.gold ? '#ffe066' : '#ffffff', life: 0, size: cutEv.gold ? 19 : 15 });
    if (cutEv.gold) texts.push({ x: x, y: y - 38, text: 'Altın filiz ×' + E.GOLD_MULT + '!', col: '#ffe066', life: 0, size: 17 });
    else if (cutEv.streak >= 2) texts.push({ x: x, y: y - 36, text: 'Seri ×' + cutEv.streak, col: '#ffd54f', life: 0, size: 14 });
  }
  function updateFx(dt) {
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      p.life += dt;
      if (p.fly && p.life > 0.25) {
        // Sepete doğru uçar
        if (!p.sx) { p.sx = p.x; p.sy = p.y; p.t0 = p.life; }
        var k = clamp((p.life - p.t0) / (p.max - p.t0), 0, 1), e = k * k * (3 - 2 * k);
        p.x = p.sx + (kgTarget.x - p.sx) * e;
        p.y = p.sy + (kgTarget.y - p.sy) * e - Math.sin(k * Math.PI) * 50;
      } else {
        p.vy += 380 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      }
      p.rot += p.vr * dt;
      if (p.life >= p.max) parts.splice(i, 1);
    }
    for (var j = texts.length - 1; j >= 0; j--) { texts[j].life += dt; if (texts[j].life > 1) texts.splice(j, 1); }
    if (game && game.raining && !reduced) {
      for (var d = 0; d < 3; d++) drops.push({ x: Math.random() * (W + 60) - 30, y: -10, v: 520 + Math.random() * 200 });
    }
    for (var q = drops.length - 1; q >= 0; q--) { drops[q].y += drops[q].v * dt; drops[q].x -= drops[q].v * 0.12 * dt; if (drops[q].y > H) drops.splice(q, 1); }
    if (banner) { banner.t += dt; if (banner.t > 2.6) banner = null; }
    if (toast) { toast.t += dt; if (toast.t > 2.4) toast = null; }
    if (shake > 0) shake = Math.max(0, shake - dt);
  }

  // ——— Çizim ———
  function render() {
    var c = ctx;
    shootBudget = 3;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(bg, 0, 0);
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (!game) return;
    var items = [], i;
    for (i = 0; i < game.bushes.length; i++) items.push({ k: game.bushes[i].y + game.bushes[i].r * 0.5, b: game.bushes[i] });
    for (i = 0; i < game.workers.length; i++) items.push({ k: game.workers[i].y, w: game.workers[i] });
    items.sort(function (a, b) { return a.k - b.k; });
    for (i = 0; i < items.length; i++) {
      var it = items[i];
      if (it.b) {
        drawShoots(c, it.b, FY);
      } else drawWorker(c, it.w);
    }
    // Yağmur
    if (game.raining || drops.length) {
      c.fillStyle = 'rgba(40,60,80,' + (game.raining ? 0.16 : 0.06) + ')'; c.fillRect(0, 0, W, H);
      c.strokeStyle = 'rgba(220,235,255,0.55)'; c.lineWidth = 1.2;
      c.beginPath();
      for (i = 0; i < drops.length; i++) { c.moveTo(drops[i].x, drops[i].y); c.lineTo(drops[i].x - 2.5, drops[i].y + 13); }
      c.stroke();
    }
    // Uçuşan filizler
    for (i = 0; i < parts.length; i++) {
      var p = parts[i];
      c.globalAlpha = p.fly ? 1 : clamp(1 - p.life / p.max, 0, 1);
      leaf(c, p.x, p.y, p.rot, p.len * (p.fly ? 1 - 0.4 * clamp(p.life / p.max, 0, 1) : 1), p.len * 0.36, p.col, 0.2, false, 0);
    }
    c.globalAlpha = 1;
    // Makas izi
    if (trail.length > 1) {
      c.lineCap = 'round'; c.lineJoin = 'round';
      for (i = 1; i < trail.length; i++) {
        var k = i / trail.length;
        c.strokeStyle = 'rgba(255,255,255,' + (0.15 + 0.6 * k) + ')';
        c.lineWidth = 2 + 6 * k;
        c.beginPath(); c.moveTo(trail[i - 1].x, trail[i - 1].y); c.lineTo(trail[i].x, trail[i].y); c.stroke();
      }
    }
    if (finger) drawScissors(c, finger.x, finger.y, finger.a);
    // Yazılar
    c.textAlign = 'center';
    for (i = 0; i < texts.length; i++) {
      var t = texts[i], a2 = t.life < 0.75 ? 1 : 1 - (t.life - 0.75) / 0.25;
      c.globalAlpha = clamp(a2, 0, 1);
      c.font = '900 ' + t.size + 'px system-ui, sans-serif';
      c.lineWidth = 3.5; c.strokeStyle = 'rgba(10,40,20,0.75)';
      c.strokeText(t.text, t.x, t.y - t.life * 30);
      c.fillStyle = t.col; c.fillText(t.text, t.x, t.y - t.life * 30);
    }
    c.globalAlpha = 1;
    if (banner) drawBanner(c, banner, H * 0.36, 22);
    if (toast) drawBanner(c, toast, FY + 34, 16);
  }
  function drawBanner(c, b, y, size) {
    var a = b.t < 0.25 ? b.t / 0.25 : b.t > 2 ? Math.max(0, 1 - (b.t - 2) / 0.4) : 1;
    c.globalAlpha = a;
    c.font = '900 ' + size + 'px system-ui, sans-serif';
    var w = Math.min(W - 24, c.measureText(b.text).width + 36), h = size + (b.sub ? 30 : 18);
    c.fillStyle = 'rgba(8,32,18,0.82)';
    roundRect(c, W / 2 - w / 2, y - h / 2, w, h, 14); c.fill();
    c.fillStyle = b.col || '#ffffff'; c.textAlign = 'center';
    c.fillText(b.text, W / 2, y + (b.sub ? -2 : size * 0.35));
    if (b.sub) { c.font = '700 12.5px system-ui, sans-serif'; c.fillStyle = 'rgba(255,255,255,0.85)'; c.fillText(b.sub, W / 2, y + 16); }
    c.globalAlpha = 1;
  }
  function roundRect(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function drawScissors(c, x, y, a) {
    c.save(); c.translate(x, y); c.rotate(a);
    var open = 0.25 + 0.15 * Math.sin(anim * 30);
    c.lineCap = 'round';
    for (var k = -1; k <= 1; k += 2) {
      c.save(); c.rotate(k * open);
      c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 5; c.beginPath(); c.moveTo(-2, 1); c.lineTo(20, 1); c.stroke();
      c.strokeStyle = '#eef3f5'; c.lineWidth = 3.4; c.beginPath(); c.moveTo(-2, 0); c.lineTo(20, 0); c.stroke();
      c.strokeStyle = '#d84315'; c.lineWidth = 3; c.beginPath(); c.arc(-9, 0, 5, 0, 6.3); c.stroke();
      c.restore();
    }
    c.fillStyle = '#455a64'; c.beginPath(); c.arc(0, 0, 2, 0, 6.3); c.fill();
    c.restore();
  }

  // ——— Dokunma ———
  function pt(e) { return { x: e.clientX, y: e.clientY }; }
  function moveTo(p) {
    var a = lastPt || p;
    lastPt = p;
    trail.push(p); if (trail.length > 10) trail.shift();
    var dx = p.x - a.x, dy = p.y - a.y;
    finger = { x: p.x, y: p.y, a: Math.abs(dx) + Math.abs(dy) > 2 ? Math.atan2(dy, dx) : finger ? finger.a : -0.6 };
    if (phase !== 'play' || !game || game.over) return;
    var cuts = E.cut(game, stroke, { x: a.x, y: a.y - FY }, { x: p.x, y: p.y - FY });
    if (!cuts.length) return;
    var fresh = false, gold = false, early = false;
    for (var i = 0; i < cuts.length; i++) {
      burst(cuts[i]);
      if (cuts[i].gold) gold = true; else if (cuts[i].stage === 'fresh') fresh = true; else if (cuts[i].stage === 'young') early = true;
    }
    sfx('snip');
    if (gold) { sfx('gold'); haptic('success'); }
    else if (fresh) { sfx('fresh'); haptic('tap'); }
    else { if (early) sfx('early'); haptic('press'); }
    updateHud();
  }
  cv.addEventListener('pointerdown', function (e) {
    if (phase !== 'play') return;
    try { cv.setPointerCapture(e.pointerId); } catch (err) {}
    stroke = E.newStroke(); lastPt = null; trail = [];
    moveTo(pt(e));
  });
  cv.addEventListener('pointermove', function (e) { if (stroke && phase === 'play') moveTo(pt(e)); });
  function endStroke() { stroke = null; lastPt = null; finger = null; trail = []; }
  cv.addEventListener('pointerup', endStroke);
  cv.addEventListener('pointercancel', endStroke);

  // ——— Üst ve alt çubuk ———
  var HEAD = '<svg viewBox="0 0 24 24" width="15" height="15"><circle cx="12" cy="7.5" r="4.2"/><path d="M3.5 21c.8-4.6 4.3-7.2 8.5-7.2s7.7 2.6 8.5 7.2z"/></svg>';
  function buildHeads() {
    var h = '';
    for (var i = 0; i < E.MAX_WORKERS; i++) h += '<i>' + HEAD + '</i>';
    $('heads').innerHTML = h;
  }
  var hudCache = '';
  function updateHud() {
    if (!game) return;
    var t = game.tally, secs = Math.ceil(game.left), cost = E.hireCost(t.workers);
    var can = phase === 'play' && cost !== null && t.kg + 1e-9 >= cost;
    var key = secs + '|' + fmt(t.kg, 1) + '|' + t.workers + '|' + can + '|' + phase + '|' + (cost === null ? '' : Math.floor(t.kg / cost * 50));
    $('progFill').style.width = (game.left / E.ROUND * 100) + '%';
    if (key === hudCache) return;
    hudCache = key;
    $('time').textContent = secs + ' sn';
    $('timePill').classList.toggle('hurry', phase === 'play' && secs <= 10);
    $('prog').classList.toggle('hurry', phase === 'play' && secs <= 10);
    $('kg').textContent = fmt(t.kg, 1) + ' kg';
    var heads = $('heads').children;
    for (var i = 0; i < heads.length; i++) heads[i].className = i < t.workers ? 'on' : '';
    $('crewTx').textContent = t.workers + '/' + E.MAX_WORKERS;
    var btn = $('hire');
    btn.disabled = !can;
    btn.classList.toggle('full', cost === null);
    $('hireTx').textContent = cost === null ? 'Ekip tam' : 'İşçi tut · ' + fmt(cost, 1) + ' kg';
    $('hireFill').style.width = (cost === null || can ? 0 : clamp(t.kg / cost, 0, 1) * 100) + '%';
    btn.setAttribute('aria-label', cost === null ? 'Ekip tam' : 'İşçi tut, yevmiye ' + fmt(cost, 1) + ' kilo');
  }
  $('hire').addEventListener('click', function () {
    if (phase !== 'play' || !game) return;
    if (!E.hire(game)) return;
    sfx('hire'); haptic('tap');
    var n = game.tally.workers;
    toast = { text: n + '. işçi bahçede!', sub: n >= E.MAX_WORKERS ? 'Ekip tamam' : 'Sonraki yevmiye ' + fmt(E.hireCost(n), 1) + ' kg', t: 0, col: '#ffe3a3' };
    updateHud();
  });
  $('close').addEventListener('click', function () { post({ type: 'close' }); });

  // ——— Paneller ———
  function demo(growth, gold) {
    var cnv = document.createElement('canvas'), w = 92, h = 62;
    cnv.width = w * 2; cnv.height = h * 2;
    var c = cnv.getContext('2d');
    c.setTransform(2, 0, 0, 2, 0, 0);
    var r = 34;
    c.fillStyle = '#1f4f25';
    c.beginPath(); c.ellipse(w / 2, h - 12, r * 1.2, 9, 0, 0, 6.3); c.fill();
    var rand = E.rng(7);
    for (var i = 0; i < 14; i++) leaf(c, w / 2 + (rand() - 0.5) * r * 2.1, h - 12 + (rand() - 0.5) * 9, rand() * 6.28, 9, 3.4, OLD[i % OLD.length], 0.15, true, 0.5);
    var xs = [-0.55, 0, 0.55];
    for (var j = 0; j < 3; j++) drawShoot(c, w / 2 + xs[j] * r, h - 13 + (j === 1 ? 2 : 0), r * 1.5, growth * (j === 1 ? 1 : 0.94), (j - 1) * 0.12, j % 2 ? 1 : -1, gold, 0);
    return cnv;
  }
  function legendRow() {
    var row = document.createElement('div');
    row.className = 'legend';
    var items = [[0.4, 'Tomurcuk', 'Bekle, boşa gider'], [1, 'İki yaprak', 'Hemen kes!'], [1.95, 'Sert yaprak', 'Az kilo verir']];
    for (var i = 0; i < items.length; i++) {
      var d = document.createElement('div');
      d.className = 'lg' + (i === 1 ? ' hot' : '');
      d.appendChild(demo(items[i][0], false));
      var b = document.createElement('b'); b.textContent = items[i][1];
      var s = document.createElement('small'); s.textContent = items[i][2];
      d.appendChild(b); d.appendChild(s);
      row.appendChild(d);
    }
    return row;
  }
  function muteBtn() {
    var m = document.createElement('button');
    m.className = 'mute';
    function label() { m.textContent = muted ? 'Ses kapalı' : 'Ses açık'; m.setAttribute('aria-pressed', muted ? 'true' : 'false'); }
    label();
    m.addEventListener('click', function () {
      muted = !muted; label();
      try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch (e) {}
      if (!muted) sfx('fresh');
    });
    return m;
  }
  function panel(build) {
    var p = $('panel');
    p.innerHTML = '';
    build(p);
    $('ov').classList.add('on');
  }
  function hidePanel() { $('ov').classList.remove('on'); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }

  function introPanel() {
    panel(function (p) {
      p.appendChild(el('h2', '', 'Çay Hasadı'));
      p.appendChild(el('p', 'muted', 'Parmağını çalıların üzerinde sürükle, çay makasıyla filizleri kes. ' + E.ROUND + ' saniyede ne kadar yaş çay toplarsın?'));
      p.appendChild(legendRow());
      var ul = el('ul', 'tips');
      ul.appendChild(el('li', '', 'Tek hamlede birden çok taze çalı kesersen seri yaparsın, kilo artar.'));
      ul.appendChild(el('li', '', 'Parıldayan altın filizi tazeyken kes: ' + E.GOLD_MULT + ' kat kilo!'));
      ul.appendChild(el('li', '', 'Bereket yağmuru yağınca filizler hızla büyür.'));
      ul.appendChild(el('li', '', 'Sepette kilo biriktikçe ' + E.MAX_WORKERS + ' işçiye kadar ekip kur; yevmiye sepetten düşer. Erken tutan kazanır.'));
      p.appendChild(ul);
      if (best > 0) p.appendChild(el('p', 'best', 'En iyi hasadın: ' + fmt(best, 1) + ' kg'));
      var row = el('div', 'row');
      row.appendChild(muteBtn());
      var go = el('button', 'go', 'Hasada başla');
      go.addEventListener('click', start);
      row.appendChild(go);
      p.appendChild(row);
    });
  }
  function donePanel() {
    var t = game.tally;
    panel(function (p) {
      p.appendChild(el('div', 'eyebrow', 'HASAT BİTTİ'));
      if (record) p.appendChild(el('div', 'rec', '🏆 Yeni rekor!'));
      p.appendChild(el('div', 'score', fmt(t.kg, 1) + ' kg'));
      var money = el('p', 'muted');
      money.appendChild(document.createTextNode('yaş çay ≈ '));
      money.appendChild(el('b', 'gold', lira(t.kg * PRICE)));
      money.appendChild(document.createTextNode('  (' + fmt(PRICE, 2).replace(/,00$/, '') + ' ₺/kg alım fiyatıyla)'));
      if (PRICE > 0) p.appendChild(money);
      var stats = el('div', 'stats');
      var list = [[t.fresh, 'taze', '#8fc94a'], [t.coarse, 'sert', '#5f8f3a'], [t.early, 'erken', '#d98b6a'], [t.gold, 'altın', '#e0b52c'], [t.bestStreak, 'en iyi seri', '#2e7d4f']];
      for (var i = 0; i < list.length; i++) {
        var s = el('div', 'st');
        var v = el('b', '', String(list[i][0])); v.style.color = list[i][2];
        s.appendChild(v); s.appendChild(el('small', '', list[i][1]));
        stats.appendChild(s);
      }
      p.appendChild(stats);
      if (t.workers > 0) {
        p.appendChild(el('p', 'muted', t.workers + ' işçin ' + fmt(t.crewKg, 1) + ' kg topladı, yevmiyeleri ' + fmt(t.wages, 1) + ' kg tuttu' + (t.crewKg >= t.wages ? ' (kârlı).' : ' (geç tutuldu, zarar).')));
      }
      p.appendChild(el('p', 'verdict', E.verdict(t)));
      if (!record && best > 0) p.appendChild(el('p', 'best', 'En iyi hasadın: ' + fmt(best, 1) + ' kg'));
      var row = el('div', 'row');
      var cl = el('button', 'ghost', 'Kapat');
      cl.addEventListener('click', function () { post({ type: 'close' }); });
      var again = el('button', 'go', 'Tekrar oyna');
      again.addEventListener('click', start);
      row.appendChild(cl); row.appendChild(again);
      p.appendChild(row);
    });
  }

  function start() {
    sfx('hire'); haptic('press');
    newGame();
    parts = []; texts = []; drops = []; banner = { text: 'Hasat başladı!', sub: 'İki yaprak bir tomurcuk açınca kes', t: 0 }; toast = null;
    record = false; lastTick = -1; hudCache = '';
    phase = 'play';
    hidePanel();
    updateHud();
  }
  function finish() {
    phase = 'done';
    endStroke();
    var kg = Math.round(game.tally.kg * 10) / 10;
    if (kg > best) { record = true; best = kg; post({ type: 'record', kg: kg }); }
    sfx('end'); haptic('success');
    updateHud();
    setTimeout(donePanel, reduced ? 0 : 450);
  }
  function onEvents(ev) {
    for (var i = 0; i < ev.length; i++) {
      var e = ev[i];
      if (e.type === 'cut') { burst(e); if (!muted && Math.random() < 0.5) sfx('snip'); }
      else if (e.type === 'rain') { banner = { text: 'Bereket yağmuru!', sub: 'Filizler hızla büyüyor', t: 0, col: '#bfe3ff' }; sfx('rain'); haptic('tap'); }
      else if (e.type === 'gold') { toast = { text: '✨ Altın filiz çıktı!', sub: 'Tazeyken kes: ' + E.GOLD_MULT + ' kat kilo', t: 0, col: '#ffe066' }; }
      else if (e.type === 'end') finish();
    }
    if (ev.length) updateHud();
  }

  // ——— Boyut, köprü, döngü ———
  function layout() {
    W = window.innerWidth; H = window.innerHeight;
    DPR = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    document.documentElement.style.setProperty('--top', insetTop + 'px');
    document.documentElement.style.setProperty('--bottom', insetBottom + 'px');
    var barH = $('bar').offsetHeight || 80;
    FY = insetTop + 74;
    FH = Math.max(240, H - FY - barH);
    // Oyun sürerken bahçe korunur (yalnızca görüntüler yenilenir); değilse yeni bahçe kurulur.
    if (phase === 'play' && game) { buildBushes(); buildBg(); }
    else newGame();
    measureTargets();
  }
  window.addEventListener('resize', layout);
  window.harvestCmd = function (c) {
    if (!c || typeof c !== 'object') return;
    if (c.type === 'pause') { extPaused = true; endStroke(); }
    else if (c.type === 'resume') extPaused = false;
    else if (c.type === 'insets') {
      insetTop = Math.max(0, +c.top || 0); insetBottom = Math.max(0, +c.bottom || 0); reduced = !!c.reduced;
      layout();
    }
  };
  window.addEventListener('message', function (e) { try { window.harvestCmd(typeof e.data === 'string' ? JSON.parse(e.data) : e.data); } catch (err) {} });
  document.addEventListener('message', function (e) { try { window.harvestCmd(JSON.parse(e.data)); } catch (err) {} });

  var last = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    if (extPaused || document.hidden) return;
    if (phase === 'play' && game) {
      onEvents(E.step(game, dt));
      var secs = Math.ceil(game.left);
      if (phase === 'play' && secs <= 5 && secs !== lastTick && secs > 0) { lastTick = secs; sfx('tick'); }
      updateHud();
    } else if (game) {
      // Giriş ekranının arkasında filizler usulca büyür.
      for (var i = 0; i < game.bushes.length; i++) { var b = game.bushes[i]; if (b.growth < 1.05) b.growth += dt * 0.05 * b.speed; }
    }
    anim += dt;
    updateFx(dt);
    render();
  }

  // Yalnızca otomatik testlerde (O.debug) dışarı açılır.
  if (O.debug) {
    window.__harvest = {
      game: function () { return game; }, phase: function () { return phase; }, FY: function () { return FY; },
      start: start, fast: function (t) { if (game) { game.t = t; } },
    };
  }

  buildHeads();
  layout();
  introPanel();
  updateHud();
  requestAnimationFrame(frame);
  post({ type: 'ready' });
})();
`;

const CSS = `
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none}
html,body{margin:0;height:100%;overflow:hidden;background:#2f6233;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#10301a;overscroll-behavior:none}
#c{position:fixed;top:0;right:0;bottom:0;left:0;width:100%;height:100%;touch-action:none;display:block}
#hud{position:fixed;left:0;right:0;top:0;padding:calc(var(--top,0px) + 10px) 12px 0;display:flex;gap:8px;align-items:center;pointer-events:none}
#hud>*{pointer-events:auto}
#close{width:44px;height:44px;border-radius:22px;border:0;background:rgba(255,255,255,.88);font-size:26px;line-height:1;color:#10301a;box-shadow:0 2px 8px rgba(0,0,0,.18);flex:none}
.sp{flex:1}
.pill{display:flex;align-items:center;gap:6px;height:40px;padding:0 14px;border-radius:20px;background:rgba(255,255,255,.9);box-shadow:0 2px 8px rgba(0,0,0,.15);font-weight:900;font-size:17px;font-variant-numeric:tabular-nums}
.pill svg{fill:none;stroke:#10301a;stroke-width:2.2}
.pill.hurry{background:#e8553d;color:#fff}.pill.hurry svg{stroke:#fff}
#prog{position:fixed;left:14px;right:14px;top:calc(var(--top,0px) + 62px);height:5px;border-radius:3px;background:rgba(16,48,26,.18);overflow:hidden;pointer-events:none}
#progFill{display:block;height:100%;width:100%;background:#2e7d4f}
#prog.hurry #progFill{background:#e8553d}
#bar{position:fixed;left:0;right:0;bottom:0;display:flex;align-items:center;gap:10px;padding:10px 12px calc(var(--bottom,0px) + 10px);background:linear-gradient(180deg,rgba(16,48,26,.0),rgba(16,48,26,.92) 22%)}
#crew{display:flex;flex-direction:column;align-items:flex-start;gap:3px;flex:none;color:#fff}
#heads{display:grid;grid-template-columns:repeat(4,17px);gap:1px 2px}
#heads i{display:block;width:17px;height:15px}
#heads svg{fill:rgba(255,255,255,.28)}
#heads i.on svg{fill:#f2c14e}
#crewTx{font-size:12px;font-weight:800;opacity:.9}
#hire{position:relative;overflow:hidden;flex:1;height:50px;border:0;border-radius:16px;background:#b4f06e;color:#0e2a18;font-weight:900;font-size:16px;box-shadow:0 3px 0 #6fae36}
#hire:disabled{background:rgba(255,255,255,.14);color:rgba(255,255,255,.8);box-shadow:none}
#hire.full{background:rgba(242,193,78,.25);color:#ffe3a3}
#hireFill{position:absolute;left:0;top:0;bottom:0;width:0;background:rgba(180,240,110,.32)}
#hireTx{position:relative}
#ov{position:fixed;top:0;right:0;bottom:0;left:0;display:none;align-items:flex-end;justify-content:center;padding:calc(var(--top,0px) + 16px) 12px calc(var(--bottom,0px) + 16px);background:rgba(8,28,14,.35)}
#ov.on{display:flex}
#panel{width:100%;max-width:440px;max-height:100%;overflow:auto;background:rgba(8,32,18,.93);color:#fff;border-radius:24px;padding:20px 18px 18px;box-shadow:0 10px 30px rgba(0,0,0,.35)}
#panel h2{margin:0 0 6px;font-size:28px;font-weight:900}
.muted{color:rgba(255,255,255,.82);margin:4px 0 10px;font-size:15px;line-height:1.45}
.legend{display:flex;gap:8px;margin:10px 0 6px}
.lg{flex:1;min-width:0;border-radius:14px;background:rgba(255,255,255,.07);padding:6px 4px 8px;text-align:center}
.lg.hot{background:rgba(180,240,110,.16);box-shadow:inset 0 0 0 1.5px rgba(180,240,110,.55)}
.lg canvas{width:92px;max-width:100%;height:62px;display:block;margin:0 auto}
.lg b{display:block;font-size:13.5px;margin-top:2px}.lg small{display:block;font-size:11.5px;opacity:.78;margin-top:1px}
.tips{margin:8px 0 6px;padding-left:18px;font-size:13.5px;line-height:1.45;color:rgba(255,255,255,.86)}.tips li{margin:3px 0}
.best{color:#f2c14e;font-weight:800;margin:6px 0 0;font-size:14px}
.row{display:flex;gap:10px;margin-top:14px}
.row button{height:50px;border-radius:16px;border:0;font-weight:900;font-size:16px}
.go{flex:1;background:#b4f06e;color:#0e2a18;box-shadow:0 3px 0 #6fae36}
.ghost,.mute{padding:0 18px;background:rgba(255,255,255,.13);color:#fff}
.mute{font-size:13.5px!important}
.eyebrow{font-size:12.5px;letter-spacing:.12em;font-weight:900;color:rgba(255,255,255,.7)}
.rec{display:inline-block;margin-top:8px;padding:4px 10px;border-radius:999px;background:#f2c14e;color:#0e2a18;font-weight:900;font-size:13px}
.score{font-size:46px;font-weight:900;margin:4px 0 0;font-variant-numeric:tabular-nums}
.gold{color:#f2c14e}
.stats{display:flex;margin:12px 0 6px;border-radius:14px;background:rgba(255,255,255,.07);padding:10px 2px}
.st{flex:1;text-align:center;min-width:0}.st b{display:block;font-size:20px;font-variant-numeric:tabular-nums}.st small{display:block;font-size:11px;opacity:.75;margin-top:2px}
.verdict{margin:8px 0 0;font-size:14.5px;line-height:1.4}
`;

/** Kayıtlı en iyi skoru güvenle okur. */
export function sanitizeBest(raw: unknown): number {
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 && raw < 10_000 ? raw : 0;
}

/** WebView/iframe içine verilen tam HTML. */
export function harvestHtml(o: { best: number; price: number; debug?: boolean }): string {
  // Seçenekler bir betik içine gömülür: "<" kaçırılır ki metin betiği kapatamasın.
  const opts = JSON.stringify({ best: sanitizeBest(o.best), price: Number.isFinite(o.price) ? o.price : 0, debug: o.debug === true }).replace(
    /</g,
    '\\u003c',
  );
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<title>Çay Hasadı</title>
<style>${CSS}</style></head><body>
<canvas id="c" aria-label="Çay bahçesi: filizleri kesmek için parmağını sürükle"></canvas>
<div id="hud">
<button id="close" aria-label="Oyunu kapat">×</button>
<div class="sp"></div>
<div class="pill" id="timePill" aria-label="Kalan süre"><svg viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg><b id="time">60 sn</b></div>
<div class="pill" id="kgPill" aria-label="Sepet"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M4 10h16l-1.6 9.2a2 2 0 0 1-2 1.8H7.6a2 2 0 0 1-2-1.8z"/><path d="M8 10l4-6 4 6"/></svg><b id="kg">0,0 kg</b></div>
</div>
<div id="prog"><i id="progFill"></i></div>
<div id="bar"><div id="crew" aria-label="İşçiler"><div id="heads"></div><span id="crewTx">0/8</span></div><button id="hire"><i id="hireFill"></i><span id="hireTx">İşçi tut</span></button></div>
<div id="ov"><div id="panel" role="dialog" aria-label="Çay Hasadı"></div></div>
<script>window.__HARVEST_OPTS=${opts};</script>
<script>${HARVEST_ENGINE_JS}</script>
<script>${HARVEST_PAGE_JS}</script>
</body></html>`;
}
