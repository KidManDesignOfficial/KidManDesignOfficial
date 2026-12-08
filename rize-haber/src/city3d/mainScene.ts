/**
 * 3B Rize — ana sahne: three.js sahnesi, 45° eğik kuş bakışı kamera (kaydır / yakınlaştır / döndür),
 * malzemeler (cephe atlası + gece pencere ışıkları, kiremit, asfalt, parke taşı), su ve gökyüzü gölgelendiricileri,
 * gerçek güneş konumlu gece-gündüz döngüsü, dinamik gölgeler, sokak lambaları, yağmur ve yamaç sisi.
 *
 * Sayfa WebView'da (web'de iframe) çalışır. three.js, sabit sürümüyle jsDelivr CDN'den ES modülü olarak yüklenir
 * (Keşfet → Kuşbakışı'nın MapLibre'yi yüklediği gibi); şehir verisi sayfaya gömülüdür, ağ gerektirmez.
 * Performans: her katman (duvar, çatı, balkon, yol, kaldırım, çizgi…) TEK birleştirilmiş geometridir; ağaç,
 * kaya, lamba, bank ve çay fidanları `InstancedMesh` ile tek çizim çağrısıdır. Kare süresi ölçülür, gerekirse
 * çözünürlük ve gölge kalitesi kendiliğinden düşürülür.
 *
 * Faz 2: trafik ışıkları, araç trafiği (IDM, şerit değiştirme, Bezier dönüşler; `trafficSim`), kaldırım ve geçit
 * ağında yayalar (`pedestrianSim`), araç/yaya/ışık çizimi (`trafficRender`).
 */
import { BUILDING_BUILDER_JS } from './buildingBuilder.ts';
import { DAY_NIGHT_JS } from './dayNightCycle.ts';
import { DEM_TERRAIN_JS } from './demTerrain.ts';
import { LANDSCAPE_BUILDER_JS } from './landscapeBuilder.ts';
import { PEDESTRIAN_SIM_JS } from './pedestrianSim.ts';
import { ROAD_BUILDER_JS } from './roadAndSidewalkBuilder.ts';
import { TRAFFIC_RENDER_JS } from './trafficRender.ts';
import { TRAFFIC_SIM_JS } from './trafficSim.ts';

export const THREE_VERSION = '0.186.1';
export const THREE_URL = `https://cdn.jsdelivr.net/npm/three@${THREE_VERSION}/build/three.module.js`;

/** 3B sahne açılamazsa nedeni: internet yok, WebView eski, WebGL 2 yok ya da beklenmeyen hata. */
export type City3DErrorKind = 'offline' | 'webview' | 'webgl' | 'script';

/** Hata ekranındaki başlık ve açıklama (her nedenin kullanıcıya söylediği çözüm). */
export const CITY3D_ERRORS: Record<City3DErrorKind, [title: string, step: string]> = {
  offline: ['3B motor yüklenemedi', 'İlk açılışta 3B motoru (three.js) için internet gerekir.'],
  webview: ['WebView sürümü eski', 'Google Play’den “Android System WebView” uygulamasını güncelleyip yeniden deneyin.'],
  webgl: ['Cihaz 3B çizimi desteklemiyor', 'WebGL 2 desteklenmiyor.'],
  script: ['Sahne kurulamadı', 'Beklenmeyen bir hata oluştu.'],
};

/** Sayfaya gönderilen komutlar. */
export type City3DCommand =
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'insets'; top: number; bottom: number; reduced: boolean };

/** Sayfadan gelen iletiler. */
export type City3DMessage =
  | { type: 'progress'; step: string; value: number }
  | { type: 'ready'; buildings: number; roads: number; ms: number }
  | { type: 'error'; reason: City3DErrorKind; detail?: string }
  | { type: 'close' };

export const CITY3D_PAGE_JS = String.raw`
(function () {
  var D = window.CITY_DATA, OPT = window.CITY_OPTIONS || {};
  var THREE = null, renderer, scene, camera, sun, hemi, clock0 = 0;
  var T = null, terrainMesh, water, sky, rain, fogSprites = [], lampHeads, lampPools, wallMat, buildRes, roadRes;
  var paused = false, raf = 0, last = 0, simMs = Date.now(), speedIdx = 2, weather = { rain: false, fog: false };
  var view = { tx: 0, tz: 0, ty: 0, dist: 780, yaw: Math.PI * 0.92, pitch: 45 * Math.PI / 180 };
  var quality = { dpr: Math.min(window.devicePixelRatio || 1, 1.75), shadow: 2048, shadows: true };
  var frameTimes = [], adapted = 0, insetsTop = 0, insetsBottom = 0;
  var net = null, peds = null, traffic = null, trafficOn = true, lastState = null;

  function post(m) {
    try {
      var s = JSON.stringify(m);
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s);
      else if (window.parent && window.parent !== window) window.parent.postMessage(s, '*');
    } catch (e) {}
  }
  function $(id) { return document.getElementById(id); }
  function wait() { return new Promise(function (r) { setTimeout(r, 0); }); }
  function progress(step, v) {
    $('ldStep').textContent = step; $('ldBar').style.width = Math.round(v * 100) + '%';
    post({ type: 'progress', step: step, value: v });
  }

  // ------------------------------------------------------------------ dokular (tuvalle üretilir)
  function canvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  /** Cephe atlası: 5 karo (üst kat penceresi, dükkân, ev, temel, düz/cami) — renk + pencere maskesi. */
  function facadeAtlas() {
    var S = 128, c = canvas(S * 5, S), m = canvas(S * 5, S), g = c.getContext('2d'), k = m.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, S * 5, S); k.fillStyle = '#000'; k.fillRect(0, 0, S * 5, S);
    function frame(x, y, w, h, glass) {
      g.fillStyle = '#d9d6d0'; g.fillRect(x - 3, y - 3, w + 6, h + 6);
      g.fillStyle = glass; g.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(x, y, w, h * 0.35);
      g.fillStyle = '#c9c5bd'; g.fillRect(x + w / 2 - 1.5, y, 3, h);
      g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(x - 4, y + h + 3, w + 8, 4);
      k.fillStyle = '#fff'; k.fillRect(x + 2, y + 2, w - 4, h - 4);
    }
    // 0 üst kat: pencere + kat silmesi
    frame(36, 30, 56, 62, '#3b4756');
    g.fillStyle = 'rgba(0,0,0,0.10)'; g.fillRect(0, 0, S, 5);
    // 1 dükkân: geniş vitrin + tabela bandı
    g.fillStyle = '#4a4f57'; g.fillRect(S + 4, 8, S - 8, 16);
    g.fillStyle = '#28323c'; g.fillRect(S + 8, 30, S - 16, 92);
    g.fillStyle = 'rgba(255,255,255,0.14)'; g.fillRect(S + 8, 30, S - 16, 30);
    k.fillStyle = '#fff'; k.fillRect(S + 10, 32, S - 20, 88);
    // 2 ev: küçük pencere + kepenk
    frame(2 * S + 42, 34, 44, 54, '#38414c');
    g.fillStyle = '#7b5a3f'; g.fillRect(2 * S + 30, 34, 10, 54); g.fillRect(2 * S + 88, 34, 10, 54);
    // 3 temel/bodrum: kesme taş
    g.fillStyle = '#8f8a82'; g.fillRect(3 * S, 0, S, S);
    for (var r = 0; r < 4; r++) for (var q = 0; q < 3; q++) {
      g.fillStyle = (r + q) % 2 ? '#99948b' : '#87827a';
      g.fillRect(3 * S + q * 44 + (r % 2) * 20 - 10, r * 32, 42, 30);
    }
    // 4 düz/cami: kemerli dar pencere
    g.fillStyle = '#3f4a58'; g.beginPath(); g.moveTo(4 * S + 52, 110); g.lineTo(4 * S + 52, 42); g.arc(4 * S + 64, 42, 12, Math.PI, 0); g.lineTo(4 * S + 76, 110); g.fill();
    k.fillStyle = '#fff'; k.fillRect(4 * S + 54, 40, 20, 68);
    var tc = new THREE.CanvasTexture(c), tm = new THREE.CanvasTexture(m);
    tc.colorSpace = THREE.SRGBColorSpace;
    [tc, tm].forEach(function (t) { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; });
    return { color: tc, mask: tm };
  }

  function noiseTexture(size, base, amp, pattern) {
    var c = canvas(size, size), g = c.getContext('2d'), img = g.createImageData(size, size);
    for (var i = 0; i < size * size; i++) {
      var x = i % size, y = (i / size) | 0, v = base + (Math.random() - 0.5) * amp;
      if (pattern === 'pavers') { var bx = x % 32, by = y % 16, off = ((y / 16) | 0) % 2 ? 16 : 0; if (by < 1 || ((bx + off) % 32) < 1) v -= 55; }
      if (pattern === 'tiles') { if (y % 16 < 2) v -= 60; if (y % 16 >= 2 && y % 16 < 4) v += 20; if ((x + ((y / 16) | 0) * 7) % 22 < 1) v -= 25; }
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = Math.max(0, Math.min(255, v)); img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    var t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }
  function radialTexture(inner, outer) {
    var c = canvas(128, 128), g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, inner); gr.addColorStop(1, outer); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  // ------------------------------------------------------------------ geometri yardımcıları
  /** Buf (pos/nor/uv/col [+tile, seed]) → BufferGeometry; sıkıştırılmış öznitelikler, yüklendikten sonra JS kopyası atılır. */
  function geometry(buf, extra) {
    var g = new THREE.BufferGeometry(), n = buf.pos.length / 3;
    g.setAttribute('position', new THREE.Float32BufferAttribute(buf.pos, 3));
    var nor = new Int8Array(n * 3); for (var i = 0; i < n * 3; i++) nor[i] = Math.round(buf.nor[i] * 127);
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true));
    // Duvarlarda cephe koordinatı ayrı öznitelikte (three'nin kendi 'uv' tanımıyla çakışmasın).
    g.setAttribute(extra ? 'aFac' : 'uv', new THREE.Float32BufferAttribute(buf.uv, 2));
    var col = new Uint8Array(n * 3); for (var j = 0; j < n * 3; j++) col[j] = Math.max(0, Math.min(255, Math.round(buf.col[j] * 255)));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
    if (extra) {
      g.setAttribute('aTile', new THREE.BufferAttribute(new Uint8Array(buf.tile), 1));
      var sd = new Uint8Array(n); for (var s = 0; s < n; s++) sd[s] = Math.round(buf.seed[s] * 255);
      g.setAttribute('aSeed', new THREE.BufferAttribute(sd, 1, true));
    }
    g.computeBoundingSphere(); g.computeBoundingBox();
    for (var key in g.attributes) g.attributes[key].onUpload(function () { this.array = null; });
    return g;
  }
  // Sahne 4×4 karoya bölünür: her karo ayrı çizim nesnesi olduğundan ekran (ve gölge kamerası) dışındakiler atlanır.
  var GX = 4, GY = 4, lodGroups = [];
  function tileOf(x, yNorth) {
    var i = Math.min(GX - 1, Math.max(0, Math.floor((x - T.xmin) / T.width * GX)));
    var j = Math.min(GY - 1, Math.max(0, Math.floor((T.ymax - yNorth) / T.height * GY)));
    return j * GX + i;
  }
  /** Üçgen çorbası Buf'ı karolara böler (üçgenin ağırlık merkezine göre). */
  function splitBuf(buf, extra) {
    var out = [], n = buf.pos.length / 9;
    for (var t = 0; t < n; t++) {
      var o = t * 9, cx = (buf.pos[o] + buf.pos[o + 3] + buf.pos[o + 6]) / 3, cz = (buf.pos[o + 2] + buf.pos[o + 5] + buf.pos[o + 8]) / 3;
      var k = tileOf(cx, -cz), b = out[k] || (out[k] = { pos: [], nor: [], uv: [], col: [], tile: [], seed: [] });
      for (var v = 0; v < 3; v++) {
        var i = t * 3 + v;
        b.pos.push(buf.pos[3 * i], buf.pos[3 * i + 1], buf.pos[3 * i + 2]); b.nor.push(buf.nor[3 * i], buf.nor[3 * i + 1], buf.nor[3 * i + 2]);
        b.uv.push(buf.uv[2 * i], buf.uv[2 * i + 1]); b.col.push(buf.col[3 * i], buf.col[3 * i + 1], buf.col[3 * i + 2]);
        if (extra) { b.tile.push(buf.tile[i]); b.seed.push(buf.seed[i]); }
      }
    }
    return out.filter(Boolean);
  }
  /** Buf'ı karolara bölüp her karoyu sahneye ekler; lod > 0 ise kameraya uzaklık eşiği (m) uygulanır. */
  function addTiled(buf, mat, o) {
    o = o || {};
    if (!buf.pos.length) return;
    splitBuf(buf, o.extra).forEach(function (b) {
      var m = new THREE.Mesh(geometry(b, o.extra), mat);
      m.castShadow = !!o.cast; m.receiveShadow = o.receive !== false; if (o.order) m.renderOrder = o.order;
      scene.add(m); if (o.lod) lodGroups.push({ obj: m, d: o.lod });
    });
  }
  /** Örnekleri karolara ayırıp her karo için ayrı InstancedMesh kurar. */
  function addInstancedTiled(geo, mat, items, getXY, place, colorFn, o) {
    o = o || {};
    var groups = [];
    items.forEach(function (it) { var p = getXY(it), k = tileOf(p[0], p[1]); (groups[k] = groups[k] || []).push(it); });
    var made = [];
    groups.forEach(function (g) {
      if (!g || !g.length) return;
      var m = instanced(geo, mat, g, place, colorFn);
      m.castShadow = !!o.cast; m.receiveShadow = !!o.receive; scene.add(m); made.push(m);
      if (o.lod) lodGroups.push({ obj: m, d: o.lod });
    });
    return made;
  }
  function updateLod() {
    for (var i = 0; i < lodGroups.length; i++) {
      var g = lodGroups[i], c = g.obj.isInstancedMesh ? g.obj.boundingSphere : g.obj.geometry.boundingSphere;
      if (!c) continue;
      var dx = camera.position.x - c.center.x, dz = camera.position.z - c.center.z;
      g.obj.visible = Math.sqrt(dx * dx + dz * dz) - c.radius < g.d;
    }
  }

  /** Birden çok indekssiz geometriyi tek geometride birleştirir (konum + normal). */
  function merge(list) {
    var pos = [], nor = [];
    list.forEach(function (g) {
      g = g.index ? g.toNonIndexed() : g;
      pos.push.apply(pos, g.attributes.position.array); nor.push.apply(nor, g.attributes.normal.array);
    });
    var out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    return out;
  }
  function instanced(geo, mat, items, place, colorFn) {
    var mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, items.length)), m = new THREE.Matrix4(), q = new THREE.Quaternion(),
      p = new THREE.Vector3(), s = new THREE.Vector3(), e = new THREE.Euler(), c = new THREE.Color();
    for (var i = 0; i < items.length; i++) {
      place(items[i], p, e, s); q.setFromEuler(e); m.compose(p, q, s); mesh.setMatrixAt(i, m);
      if (colorFn) { colorFn(items[i], c, i); mesh.setColorAt(i, c); }
    }
    mesh.count = items.length;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    return mesh;
  }

  // ------------------------------------------------------------------ malzemeler
  function wallMaterial(atlas) {
    var mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    mat.userData.uniforms = { tFacade: { value: atlas.color }, tMask: { value: atlas.mask }, uLit: { value: 0 }, uNight: { value: 0 } };
    mat.onBeforeCompile = function (sh) {
      Object.assign(sh.uniforms, mat.userData.uniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aTile;\nattribute float aSeed;\nattribute vec2 aFac;\nvarying float vTile;\nvarying float vSeed;\nvarying vec2 vFac;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTile = aTile; vSeed = aSeed; vFac = aFac;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D tFacade;\nuniform sampler2D tMask;\nuniform float uLit;\nuniform float uNight;\nvarying float vTile;\nvarying float vSeed;\nvarying vec2 vFac;\nfloat h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }')
        .replace('#include <map_fragment>',
          'vec2 fcell = floor(vFac); vec2 ff = fract(vFac); float tl = floor(vTile + 0.5);\n' +
          'vec2 auv = vec2((tl + clamp(ff.x, 0.004, 0.996)) / 5.0, clamp(ff.y, 0.004, 0.996));\n' +
          'vec2 gx = dFdx(vFac) * vec2(0.2, 1.0); vec2 gy = dFdy(vFac) * vec2(0.2, 1.0);\n' +
          'vec4 fcol = textureGrad(tFacade, auv, gx, gy);\n' +
          // Temel taşı duvar rengiyle boyanmaz (renk parçası sonra vColor ile çarpar; burada geri alınır).
          'if (tl > 2.5 && tl < 3.5) diffuseColor.rgb *= fcol.rgb / max(vColor.rgb, vec3(0.05)); else diffuseColor.rgb *= fcol.rgb;\n' +
          'float fwin = textureGrad(tMask, auv, gx, gy).r;\n' +
          'float flit = step(h21(fcell + vec2(vSeed * 97.0, vSeed * 13.0)), uLit) * fwin;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += flit * uNight * mix(vec3(1.0, 0.70, 0.38), vec3(0.85, 0.9, 1.0), step(0.8, h21(fcell + 3.1))) * 1.25;');
    };
    return mat;
  }

  function waterMaterial() {
    var u = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 1, 1) },
      uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uDeep: { value: new THREE.Color(0.03, 0.12, 0.16) },
      uNight: { value: 0 }, uRain: { value: 0 }
    }]);
    return new THREE.ShaderMaterial({
      uniforms: u, fog: true,
      vertexShader: [
        'varying vec3 vW;', '#include <fog_pars_vertex>',
        'void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;', '#include <fog_vertex>', '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime; uniform vec3 uSun; uniform vec3 uSunCol; uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uDeep; uniform float uNight; uniform float uRain;',
        'varying vec3 vW;', '#include <fog_pars_fragment>',
        'vec2 wv(vec2 p, vec2 d, float f, float a, float s){ float ph = dot(p, d) * f + uTime * s; return d * a * f * cos(ph); }',
        'void main(){',
        ' vec2 p = vW.xz; vec2 g = vec2(0.0);',
        ' g += wv(p, normalize(vec2(0.3, 1.0)), 0.045, 0.55, 1.1); g += wv(p, normalize(vec2(-0.7, 0.8)), 0.09, 0.22, 1.7);',
        ' g += wv(p, normalize(vec2(0.9, 0.35)), 0.21, 0.08, 2.6); g += wv(p, normalize(vec2(-0.2, -1.0)), 0.47, 0.03, 3.9);',
        ' g *= 1.0 + uRain * 0.6;',
        ' vec3 n = normalize(vec3(-g.x, 1.0, -g.y));',
        ' vec3 v = normalize(cameraPosition - vW);',
        ' float fr = 0.04 + 0.96 * pow(1.0 - max(dot(n, v), 0.0), 5.0);',
        ' vec3 r = reflect(-v, n); float up = clamp(r.y, 0.0, 1.0);',
        ' vec3 skyc = mix(uHor, uTop, pow(up, 0.6));',
        ' vec3 base = uDeep * (0.35 + 0.65 * max(uSun.y, 0.0)) + uDeep * 0.2;',
        ' vec3 col = mix(base, skyc, clamp(fr * 1.4, 0.0, 1.0));',
        ' float sp = pow(max(dot(r, uSun), 0.0), 220.0) * 6.0 + pow(max(dot(r, uSun), 0.0), 18.0) * 0.25;',
        ' col += uSunCol * sp * step(0.0, uSun.y) * (1.0 - uRain * 0.8);',
        ' gl_FragColor = vec4(col, 1.0);',
        ' #include <tonemapping_fragment>', ' #include <colorspace_fragment>', ' #include <fog_fragment>',
        '}'
      ].join('\n')
    });
  }

  function skyMaterial() {
    return new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3(0, 1, 0) },
        uSunCol: { value: new THREE.Color() }, uStars: { value: 0 }, uFog: { value: 0 }, uFogCol: { value: new THREE.Color() } },
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
      fragmentShader: [
        'uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uSun; uniform vec3 uSunCol; uniform float uStars; uniform float uFog; uniform vec3 uFogCol; varying vec3 vD;',
        'float h(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }',
        'void main(){ vec3 d = normalize(vD); float y = max(d.y, 0.0);',
        ' vec3 c = mix(uHor, uTop, pow(y, 0.55));',
        ' float s = max(dot(d, uSun), 0.0);',
        ' c += uSunCol * (pow(s, 900.0) * 8.0 + pow(s, 24.0) * 0.35) * smoothstep(-0.05, 0.02, uSun.y);',
        ' vec3 q = floor(d * 380.0); float st = step(0.9965, h(q)) * uStars * smoothstep(0.0, 0.2, d.y);',
        ' c += vec3(st) * (0.6 + 0.4 * h(q + 1.0));',
        ' c = mix(c, uFogCol, clamp(uFog * (1.0 - y * 1.6), 0.0, 1.0));',
        ' if (d.y < 0.0) c = mix(c, uFogCol, clamp(-d.y * 6.0, 0.0, 1.0));',
        ' gl_FragColor = vec4(c, 1.0);', ' #include <tonemapping_fragment>', ' #include <colorspace_fragment>', '}'
      ].join('\n')
    });
  }

  function rainMesh() {
    var N = 3200, pos = new Float32Array(N * 2 * 3), seed = new Float32Array(N * 2 * 3), end = new Float32Array(N * 2);
    for (var i = 0; i < N; i++) {
      var sx = Math.random(), sy = Math.random(), sz = Math.random();
      for (var e = 0; e < 2; e++) { seed.set([sx, sy, sz], (2 * i + e) * 3); end[2 * i + e] = e; }
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3)); g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    var mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uTime: { value: 0 }, uBox: { value: new THREE.Vector3(300, 220, 300) }, uCol: { value: new THREE.Color(0.75, 0.8, 0.88) }, uOp: { value: 0.35 } },
      vertexShader: 'attribute vec3 aSeed; attribute float aEnd; uniform float uTime; uniform vec3 uBox; varying float vA;' +
        'void main(){ vec3 p = (aSeed - 0.5) * uBox; p.y = (fract(aSeed.y - uTime * (0.9 + aSeed.x * 0.3) * 32.0 / uBox.y) - 0.5) * uBox.y;' +
        ' p.x += p.y * 0.12; p.y -= aEnd * uBox.y * 0.045; p.x -= aEnd * uBox.y * 0.005; vA = 1.0 - aEnd * 0.7;' +
        ' gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
      fragmentShader: 'uniform vec3 uCol; uniform float uOp; varying float vA; void main(){ gl_FragColor = vec4(uCol, uOp * vA); }'
    });
    var l = new THREE.LineSegments(g, mat); l.frustumCulled = false; l.visible = false;
    return l;
  }

  // ------------------------------------------------------------------ sahne kurulumu
  async function build() {
    var t0 = performance.now();
    progress('Arazi (DEM) çözülüyor…', 0.05); await wait();
    T = DemTerrain.create(D.dem, D.size);

    progress('Binalar yükseltiliyor…', 0.12); await wait();
    buildRes = BuildingBuilder.build(D, T, { balconies: quality.dpr >= 1 });
    progress('Yollar ve kaldırımlar döşeniyor…', 0.35); await wait();
    roadRes = RoadBuilder.build(D, T);

    progress('Zemin ve yeşil alanlar boyanıyor…', 0.5); await wait();
    var occ = LandscapeBuilder.occupancy(D, T, roadRes.info);
    var tea = LandscapeBuilder.teaBushes(D, T, occ);
    var W = 2048, Hc = Math.round(2048 * T.height / T.width), gc = canvas(W, Hc);
    LandscapeBuilder.paintGround(gc.getContext('2d'), W, Hc, D, T, occ, roadRes.info, tea);
    var groundTex = new THREE.CanvasTexture(gc); groundTex.colorSpace = THREE.SRGBColorSpace; groundTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

    progress('Sahne kuruluyor…', 0.66); await wait();
    // Arazi + etek
    var groundMat = new THREE.MeshLambertMaterial({ map: groundTex });
    for (var tj = 0; tj < GY; tj++) for (var ti = 0; ti < GX; ti++) {
      var i0 = Math.floor((T.nx - 1) * ti / GX), i1 = Math.floor((T.nx - 1) * (ti + 1) / GX), j0 = Math.floor((T.ny - 1) * tj / GY), j1 = Math.floor((T.ny - 1) * (tj + 1) / GY);
      var ta = DemTerrain.meshArrays(T, i0, j0, i1, j1), tg = new THREE.BufferGeometry();
      tg.setAttribute('position', new THREE.BufferAttribute(ta.pos, 3)); tg.setAttribute('uv', new THREE.BufferAttribute(ta.uv, 2));
      tg.setAttribute('normal', new THREE.BufferAttribute(ta.nor, 3)); tg.setIndex(new THREE.BufferAttribute(ta.index, 1));
      tg.computeBoundingSphere();
      terrainMesh = new THREE.Mesh(tg, groundMat); terrainMesh.receiveShadow = true; scene.add(terrainMesh);
    }
    var sk = DemTerrain.skirtArrays(T, 2500), sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sk.pos, 3)); sg.setIndex(new THREE.BufferAttribute(sk.index, 1)); sg.computeVertexNormals();
    scene.add(new THREE.Mesh(sg, new THREE.MeshLambertMaterial({ color: 0x3f6a34, side: THREE.DoubleSide })));

    // Su
    water = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000, 1, 1), waterMaterial());
    water.rotation.x = -Math.PI / 2; water.position.y = 0; scene.add(water);

    // Binalar
    var atlas = facadeAtlas();
    wallMat = wallMaterial(atlas);
    addTiled(buildRes.walls, wallMat, { extra: true, cast: true });
    var roofTex = noiseTexture(64, 200, 40, 'tiles');
    addTiled(buildRes.roofs, new THREE.MeshLambertMaterial({ vertexColors: true, map: roofTex }), { cast: true });
    addTiled(buildRes.balconies, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { lod: 900 });
    var domeGeo = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), domeMat = new THREE.MeshLambertMaterial({ color: 0x8b939b });
    var finialGeo = new THREE.ConeGeometry(0.18, 2.4, 6), gold = new THREE.MeshLambertMaterial({ color: 0xd7b25a, emissive: 0x2a1d05 });
    buildRes.domes.forEach(function (d) {
      var m = new THREE.Mesh(domeGeo, domeMat); m.position.set(d.x, d.y, d.z); m.scale.set(d.r, d.r * 0.92, d.r); m.castShadow = true; scene.add(m);
      var f = new THREE.Mesh(finialGeo, gold); f.position.set(d.x, d.y + d.r * 0.92 + 1.1, d.z); scene.add(f);
    });

    // Yollar
    var asph = noiseTexture(128, 150, 70), pav = noiseTexture(128, 205, 40, 'pavers');
    addTiled(roadRes.asphalt, new THREE.MeshLambertMaterial({ vertexColors: true, map: asph, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), { order: 1 });
    addTiled(roadRes.paving, new THREE.MeshLambertMaterial({ vertexColors: true, map: pav, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), { order: 1 });
    var markMat = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    addTiled(roadRes.marks, markMat, { order: 2, lod: 1400 });
    addTiled(roadRes.concrete, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { cast: true });

    progress('Ağaçlar, kıyı ve sokak lambaları…', 0.8); await wait();
    var trees = LandscapeBuilder.trees(D, T, occ, quality.dpr >= 1.25 ? 8000 : 5500);
    var broad = trees.filter(function (t) { return !t[4]; }), con = trees.filter(function (t) { return t[4]; });
    var trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 2.6, 4, 1, true); trunkGeo.translate(0, 1.3, 0);
    var crownGeo = new THREE.IcosahedronGeometry(2.4, 0); crownGeo.scale(1, 0.9, 1); crownGeo.translate(0, 3.9, 0);
    var coneGeo = new THREE.ConeGeometry(1.7, 6.2, 6, 1, true); coneGeo.translate(0, 4.6, 0);
    var trunkMat = new THREE.MeshLambertMaterial({ color: 0x5a4030 }), leafMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    var xyT = function (t) { return [t[0], t[2]]; };
    var placeTree = function (t, p, e, s) { p.set(t[0], t[1] - 0.2, -t[2]); e.set(0, t[3] * 40, 0); s.set(t[3], t[3] * (0.9 + (t[3] % 0.1) * 3), t[3]); };
    var tint = function (base, spread) { return function (t, c) { var h = LandscapeBuilder.hash2(Math.round(t[0] * 7), Math.round(t[2] * 7)); c.setRGB(base[0] + h * spread[0], base[1] + h * spread[1], base[2] + h * spread[2]); }; };
    [[broad, crownGeo, tint([0.20, 0.36, 0.14], [0.12, 0.14, 0.06])], [con, coneGeo, tint([0.13, 0.27, 0.15], [0.05, 0.08, 0.05])]].forEach(function (set) {
      if (!set[0].length) return;
      addInstancedTiled(trunkGeo, trunkMat, set[0], xyT, placeTree, null, { lod: 1300 });
      addInstancedTiled(set[1], leafMat, set[0], xyT, placeTree, set[2], { cast: true, receive: true });
    });
    if (tea.length) {
      var bush = new THREE.SphereGeometry(0.72, 7, 3, 0, Math.PI * 2, 0, Math.PI / 2); bush.scale(1, 0.85, 1.25);
      addInstancedTiled(bush, new THREE.MeshLambertMaterial({ color: 0xffffff }), tea, xyT, function (t, p, e, s) { p.set(t[0], t[1] - 0.05, -t[2]); e.set(0, 0, 0); s.set(t[3], t[3], t[3]); },
        function (t, c) { var h = LandscapeBuilder.hash2(Math.round(t[0] * 5), Math.round(t[2] * 5)); c.setRGB(0.16 + h * 0.06, 0.38 + h * 0.08, 0.13); }, { receive: true, lod: 1500 });
    }
    var rocks = LandscapeBuilder.rocks(LandscapeBuilder.coastEdges(D, T));
    if (rocks.length) {
      addInstancedTiled(new THREE.IcosahedronGeometry(0.95, 0), new THREE.MeshLambertMaterial({ color: 0xffffff }), rocks, xyT,
        function (r, p, e, s) { p.set(r[0], r[1], -r[2]); e.set(r[4] * 0.7, r[4], r[4] * 0.3); s.set(r[3] * 1.2, r[3] * 0.75, r[3]); },
        function (r, c) { var v = 0.30 + (r[4] / 6.28) * 0.14; c.setRGB(v, v * 0.98, v * 0.95); }, { receive: true });
    }
    // Sokak lambaları: direk + kol (tek ağ), lamba başı (gece parlar), zemindeki ışık havuzu.
    var pole = new THREE.CylinderGeometry(0.07, 0.1, 7.6, 4, 1, true); pole.translate(0, 3.8, 0);
    var arm = new THREE.BoxGeometry(1.5, 0.08, 0.08); arm.translate(0.72, 7.5, 0);
    var lampGeo = merge([pole, arm]);
    var head = new THREE.BoxGeometry(0.62, 0.16, 0.3); head.translate(1.4, 7.42, 0);
    var placeLamp = function (l, p, e, s) { p.set(l[0], l[1], -l[2]); e.set(0, l[3], 0); s.set(1, 1, 1); };
    var lampsAll = roadRes.lamps;
    if (lampsAll.length) {
      addInstancedTiled(lampGeo, new THREE.MeshLambertMaterial({ color: 0x4d5560 }), lampsAll, xyT, placeLamp, null, { lod: 1100 });
      var headMat = new THREE.MeshBasicMaterial({ color: 0x9aa3ad });
      lampHeads = addInstancedTiled(head, headMat, lampsAll, xyT, placeLamp, null, { lod: 1800 });
      var poolGeo = new THREE.PlaneGeometry(15, 15); poolGeo.rotateX(-Math.PI / 2);
      var poolMat = new THREE.MeshBasicMaterial({ map: radialTexture('rgba(255,196,120,0.85)', 'rgba(255,170,90,0)'), transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, opacity: 0, color: 0xffb066, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
      lampPools = addInstancedTiled(poolGeo, poolMat, lampsAll, xyT,
        function (l, p, e, s) { var a = l[3]; var x = l[0] + Math.cos(a) * 1.4, y = l[2] + Math.sin(a) * 1.4; p.set(x, T.at(x, y) + 0.35, -y); e.set(0, 0, 0); s.set(1, 1, 1); }, null, { lod: 2200 });
      lampPools.forEach(function (m) { m.renderOrder = 3; });
    }
    if (roadRes.benches.length) {
      var seat = new THREE.BoxGeometry(1.7, 0.08, 0.45); seat.translate(0, 0.45, 0);
      var back = new THREE.BoxGeometry(1.7, 0.4, 0.06); back.translate(0, 0.75, -0.22);
      var legs = new THREE.BoxGeometry(1.5, 0.45, 0.35); legs.translate(0, 0.22, 0);
      addInstancedTiled(merge([seat, back, legs]), new THREE.MeshLambertMaterial({ color: 0x7a5a3c }), roadRes.benches, xyT, function (b, p, e, s) { p.set(b[0], b[1], -b[2]); e.set(0, b[3] - Math.PI / 2, 0); s.set(1, 1, 1); }, null, { lod: 700 });
    }

    // Trafik ağı (OSM yollarından şeritler, kavşak bağlantıları, ışıklar, geçitler) ve yaya ağı.
    progress('Trafik ağı, ışıklar ve yayalar…', 0.9); await wait();
    var big = quality.dpr >= 1.25;
    net = TrafficSim.build(D, T, roadRes.info, { pool: big ? 480 : 320, seed: 1 });
    peds = PedestrianSim.build(D, T, roadRes.info, net, { pool: big ? 600 : 420, seed: 7 });
    peds.focus = [HOME_XY[0], HOME_XY[1]]; net.focus = [HOME_XY[0], HOME_XY[1]];
    addTiled(TrafficSim.decor(net), markMat, { order: 2, lod: 1400 });
    traffic = TrafficRender.create(THREE, scene, T, net, peds, {});
    var hour0 = DayNight.localMinutes(simMs) / 60;
    TrafficSim.fill(net, hour0); PedestrianSim.fill(peds, hour0, weather.rain);

    // Yamaç sisi bulutları (yalnızca sis açıkken): yüksek yamaçlarda yumuşak bulut kümeleri.
    var fogTex = radialTexture('rgba(240,242,245,0.85)', 'rgba(240,242,245,0)');
    for (var f = 0; f < 90; f++) {
      var fx = T.xmin + LandscapeBuilder.hash2(f, 3) * T.width, fy = T.ymax - (0.45 + LandscapeBuilder.hash2(f, 9) * 0.55) * T.height, fh = T.at(fx, fy);
      if (fh < 40 || fogSprites.length >= 48) continue;
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: fogTex, transparent: true, depthWrite: false, opacity: 0, fog: false }));
      var sc = 220 + LandscapeBuilder.hash2(f, 5) * 220; sp.scale.set(sc, sc * 0.42, 1);
      sp.position.set(fx, fh + 12 + LandscapeBuilder.hash2(f, 7) * 26, -fy); sp.userData.base = sp.position.clone(); sp.visible = false;
      fogSprites.push(sp); scene.add(sp);
    }
    rain = rainMesh(); scene.add(rain);

    var ms = Math.round(performance.now() - t0);
    progress('Hazır', 1);
    return ms;
  }

  // ------------------------------------------------------------------ kamera ve dokunma
  function clampView() {
    var hx = T.width / 2 - 40, hy = T.height / 2 - 40;
    view.tx = Math.max(-hx, Math.min(hx, view.tx)); view.tz = Math.max(-hy, Math.min(hy, view.tz));
    view.dist = Math.max(70, Math.min(2600, view.dist));
    view.pitch = Math.max(22 * Math.PI / 180, Math.min(85 * Math.PI / 180, view.pitch));
  }
  function applyView() {
    clampView();
    var g = Math.max(0, T.at(view.tx, -view.tz));
    view.ty += (g - view.ty) * 0.25;
    var cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
    var cx = view.tx + Math.sin(view.yaw) * cp * view.dist, cz = view.tz + Math.cos(view.yaw) * cp * view.dist, cy = view.ty + sp * view.dist;
    var gy = T.at(cx, -cz); if (cy < gy + 12) cy = gy + 12;
    camera.position.set(cx, cy, cz); camera.lookAt(view.tx, view.ty, view.tz);
    camera.near = Math.max(1, view.dist * 0.02); camera.far = 14000; camera.updateProjectionMatrix();
  }
  var ray = null, ndc = null, plane = null;
  function groundPoint(px, py) {
    var r = renderer.domElement.getBoundingClientRect();
    ndc.set(((px - r.left) / r.width) * 2 - 1, -((py - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera); plane.constant = -view.ty;
    var out = new THREE.Vector3();
    return ray.ray.intersectPlane(plane, out) ? out : null;
  }
  var pointers = {}, gesture = null, vel = { x: 0, z: 0 }, lastTap = 0;
  function pts() { return Object.keys(pointers).map(function (k) { return pointers[k]; }); }
  function onDown(e) {
    pointers[e.pointerId] = { x: e.clientX, y: e.clientY, b: e.button, sh: e.shiftKey || e.ctrlKey };
    renderer.domElement.setPointerCapture(e.pointerId); vel.x = vel.z = 0; gesture = null;
    if (pts().length === 1 && e.pointerType !== 'mouse') {
      var now = performance.now();
      if (now - lastTap < 280) { var gp = groundPoint(e.clientX, e.clientY); if (gp) { view.tx += (gp.x - view.tx) * 0.5; view.tz += (gp.z - view.tz) * 0.5; } view.dist *= 0.55; }
      lastTap = now;
    }
    hideHint();
  }
  function onMove(e) {
    var p = pointers[e.pointerId]; if (!p) return;
    var list = pts();
    if (list.length === 1) {
      if (p.b === 2 || p.sh) { view.yaw -= (e.clientX - p.x) * 0.006; view.pitch += (e.clientY - p.y) * 0.005; }
      else {
        var a = groundPoint(p.x, p.y), b = groundPoint(e.clientX, e.clientY);
        if (a && b) { var dx = a.x - b.x, dz = a.z - b.z; view.tx += dx; view.tz += dz; vel.x = dx; vel.z = dz; }
      }
      p.x = e.clientX; p.y = e.clientY;
    } else if (list.length >= 2) {
      var A = list[0], B = list[1];
      var before = { d: Math.hypot(A.x - B.x, A.y - B.y), a: Math.atan2(B.y - A.y, B.x - A.x), my: (A.y + B.y) / 2 };
      p.x = e.clientX; p.y = e.clientY;
      var after = { d: Math.hypot(A.x - B.x, A.y - B.y), a: Math.atan2(B.y - A.y, B.x - A.x), my: (A.y + B.y) / 2 };
      if (before.d > 10 && after.d > 10) view.dist *= before.d / after.d;
      var da = after.a - before.a; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
      view.yaw -= da;
      view.pitch += (after.my - before.my) * 0.004;
    }
    applyView();
  }
  function onUp(e) { delete pointers[e.pointerId]; }
  function onWheel(e) { e.preventDefault(); view.dist *= Math.exp(e.deltaY * 0.0012); applyView(); hideHint(); }
  function hideHint() { var h = $('hint'); if (h && !h.classList.contains('gone')) h.classList.add('gone'); }

  // ------------------------------------------------------------------ döngü
  var sunVec = null, lastLamps = -1;
  function updateSky(dt) {
    var pos = DayNight.sunPosition(simMs, D.origin[0], D.origin[1]), v = DayNight.sunVector(pos), mins = DayNight.localMinutes(simMs);
    var s = DayNight.state(pos.alt, mins, weather);
    lastState = s;
    sunVec.set(v[0], v[1], v[2]);
    // Güneş ufkun altındayken ay ışığı gibi zayıf mavi ışık aynı yönden değil, tepeden gelir.
    var lightDir = pos.alt > -1 ? sunVec : new THREE.Vector3(0.3, 1, 0.2).normalize();
    sun.position.set(view.tx + lightDir.x * 1500, view.ty + lightDir.y * 1500, view.tz + lightDir.z * 1500);
    sun.target.position.set(view.tx, view.ty, view.tz);
    sun.color.setRGB(s.sunColor[0], s.sunColor[1], s.sunColor[2]);
    sun.intensity = pos.alt > -1 ? s.sunI : 0.22 * s.night;
    if (pos.alt <= -1) sun.color.setRGB(0.55, 0.62, 0.85);
    hemi.color.setRGB(s.hemiSky[0], s.hemiSky[1], s.hemiSky[2]); hemi.groundColor.setRGB(s.hemiGround[0], s.hemiGround[1], s.hemiGround[2]); hemi.intensity = s.hemiI;
    scene.fog.color.setRGB(s.fog[0], s.fog[1], s.fog[2]); scene.fog.density = s.fogDensity;
    var su = sky.material.uniforms;
    su.uTop.value.setRGB(s.zenith[0], s.zenith[1], s.zenith[2]); su.uHor.value.setRGB(s.horizon[0], s.horizon[1], s.horizon[2]);
    su.uSun.value.copy(sunVec); su.uSunCol.value.setRGB(s.sunColor[0], s.sunColor[1], s.sunColor[2]); su.uStars.value = s.stars;
    su.uFog.value = weather.fog ? 0.75 : weather.rain ? 0.5 : 0.15; su.uFogCol.value.copy(scene.fog.color);
    var wu = water.material.uniforms;
    wu.uSun.value.copy(sunVec); wu.uSunCol.value.copy(su.uSunCol.value); wu.uTop.value.copy(su.uTop.value); wu.uHor.value.copy(su.uHor.value);
    wu.uNight.value = s.night; wu.uRain.value = weather.rain ? 1 : 0; wu.uTime.value += dt;
    wallMat.userData.uniforms.uLit.value = s.windows; wallMat.userData.uniforms.uNight.value = s.night;
    if (lampHeads && lampHeads.length && s.lamps !== lastLamps) {
      lampHeads[0].material.color.set(s.lamps ? 0xffd9a0 : 0x9aa3ad); lastLamps = s.lamps;
    }
    if (lampPools && lampPools.length) { lampPools[0].material.opacity = 0.38 * s.night; lampPools[0].material.visible = !!s.lamps; }
    renderer.toneMappingExposure = 1.0 + s.night * 0.25;
    $('clock').textContent = DayNight.clock(mins);
    var sl = $('time'); if (!sl.matches(':active')) sl.value = String(Math.round(mins));
    // Gölge kamerası görüş alanını izler.
    var S = Math.max(160, Math.min(900, view.dist * 0.95));
    var sc = sun.shadow.camera; if (sc.right !== S) { sc.left = -S; sc.right = S; sc.top = S; sc.bottom = -S; sc.updateProjectionMatrix(); }
    sun.castShadow = quality.shadows && pos.alt > 1.5 && !weather.rain;
    // Yağmur ve sis
    rain.visible = weather.rain;
    if (weather.rain) {
      // Yağmur hacmi kameranın önünde (hedefle kamera arasında) durur; çizgi boyu görüş mesafesine göre ölçeklenir.
      var bs = Math.max(90, Math.min(520, view.dist * 0.45)), k = 0.42;
      rain.position.set(camera.position.x + (view.tx - camera.position.x) * k, camera.position.y + (view.ty - camera.position.y) * k, camera.position.z + (view.tz - camera.position.z) * k);
      rain.material.uniforms.uBox.value.set(bs, bs * 0.9, bs);
      rain.material.uniforms.uTime.value += dt; rain.material.uniforms.uOp.value = 0.32 + 0.28 * (1 - s.night);
    }
    for (var i = 0; i < fogSprites.length; i++) {
      var sp = fogSprites[i]; sp.visible = weather.fog;
      if (!weather.fog) continue;
      sp.material.opacity = Math.min(0.7, sp.material.opacity + dt * 0.35);
      var c = 0.35 + 0.65 * (1 - s.night); sp.material.color.setRGB(c, c, c * 1.02);
      sp.position.x = sp.userData.base.x + Math.sin(clock0 * 0.03 + i) * 40;
    }
  }

  function frame(now) {
    raf = 0;
    if (paused) return;
    var dt = Math.min(0.1, (now - (last || now)) / 1000); last = now; clock0 += dt;
    simMs += dt * 1000 * DayNight.SPEEDS[speedIdx].v;
    if (Math.abs(vel.x) + Math.abs(vel.z) > 0.01 && !Object.keys(pointers).length) { view.tx += vel.x; view.tz += vel.z; vel.x *= 0.9; vel.z *= 0.9; }
    applyView();
    updateLod();
    updateSky(dt);
    if (traffic && trafficOn) traffic.update(dt, { hour: DayNight.localMinutes(simMs) / 60, rain: weather.rain, night: lastState ? lastState.night : 0, camDist: view.dist, focus: [view.tx, -view.tz] });
    renderer.render(scene, camera);
    adapt(dt);
    raf = requestAnimationFrame(frame);
  }
  /** İlk saniyelerde kare süresini ölçüp gerekirse çözünürlüğü ve gölgeyi düşürür. */
  function adapt(dt) {
    if (adapted > 1) return;
    frameTimes.push(dt);
    if (frameTimes.length < 90) return;
    frameTimes.sort(function (a, b) { return a - b; });
    var med = frameTimes[frameTimes.length >> 1]; frameTimes = [];
    if (med > 1 / 32) {
      if (adapted === 0) { quality.dpr = Math.max(1, quality.dpr * 0.75); renderer.setPixelRatio(quality.dpr); sun.shadow.mapSize.set(1024, 1024); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
      else { quality.shadows = false; }
      adapted++;
    } else adapted = 2;
  }
  function loop() { if (!raf && !paused) { last = 0; raf = requestAnimationFrame(frame); } }

  // ------------------------------------------------------------------ arayüz
  function ui() {
    $('close').onclick = function () { post({ type: 'close' }); };
    var sb = $('speed');
    function speedLabel() { sb.textContent = DayNight.SPEEDS[speedIdx].label; sb.setAttribute('aria-label', 'Zaman akışı: ' + DayNight.SPEEDS[speedIdx].label); }
    sb.onclick = function () { speedIdx = (speedIdx + 1) % DayNight.SPEEDS.length; speedLabel(); };
    speedLabel();
    $('time').oninput = function () { simMs = DayNight.atLocalMinutes(simMs, Number(this.value)); };
    function toggle(id, key) {
      var b = $(id); b.onclick = function () { weather[key] = !weather[key]; b.classList.toggle('on', weather[key]); b.setAttribute('aria-pressed', String(weather[key])); };
    }
    toggle('rain', 'rain'); toggle('fog', 'fog');
    var tb = $('traffic');
    tb.onclick = function () {
      trafficOn = !trafficOn; traffic.setEnabled(trafficOn);
      if (trafficOn) PedestrianSim.fill(peds, DayNight.localMinutes(simMs) / 60, weather.rain);
      tb.classList.toggle('on', trafficOn); tb.setAttribute('aria-pressed', String(trafficOn));
    };
    $('north').onclick = function () { view.yaw = Math.PI * 0.92; view.pitch = 45 * Math.PI / 180; view.dist = 780; view.tx = HOME[0]; view.tz = HOME[1]; vel.x = vel.z = 0; };
    $('info').onclick = function () { $('sheet').classList.toggle('open'); };
    $('sheetClose').onclick = function () { $('sheet').classList.remove('open'); };
    var st = D.stats, tst = traffic.stats();
    $('facts').innerHTML =
      '<li><b>' + st.buildings.toLocaleString('tr-TR') + '</b> bina — OpenStreetMap ayak izleriyle birebir; ' + st.levelsKnown + ' binanın kat sayısı OSM\'den, diğerlerininki türü ve taban alanından <b>tahmini</b>.</li>' +
      '<li><b>' + st.roads + '</b> yol parçası (OSM sınıfına göre genişlik ve kaldırım), merdivenli ara sokaklar ve köprüler.</li>' +
      '<li>Arazi: AWS Terrain Tiles, 10 m ızgara; kıyı çizgisi OSM.</li>' +
      '<li>Ağaçlar yalnızca bina/yol olmayan yeşil alanlara yerleştirilir (OSM\'de tek tek işaretli değil).</li>' +
      '<li>Güneş Rize\'nin gerçek konumuna ve saatine göre doğar ve batar.</li>' +
      '<li><b>' + tst.signals + '</b> ışıklı kavşak: OSM\'de bölgede ' + net.osmSignals + ' trafik ışığı işaretli; diğerleri ana yolların kesiştiği kavşaklara kural tabanlı <b>tahmini</b> yerleştirildi. Işık döngüsü canlandırmadır.</li>' +
      '<li>Araçlar OSM yollarındaki şeritlerde sağdan akar, tek yön ve dönel kavşak yönüne uyar; hızlanma/fren IDM modeliyle, şerit değiştirme ve sinyal kurallıdır. Hız: yerleşim yeri sınırı 50 km/s (OSM\'de hız etiketi neredeyse yok).</li>' +
      '<li>Yayalar kaldırımlarda, yaya yollarında ve geçitlerde yürür; ışıklı geçitte kendi yönü kırmızıyken, diğerlerinde araç yaklaşmıyorken geçer. Araç ve yaya sayısı saate ve yağmura göre değişir; tek tek gerçek kişi/araçlar değildir.</li>' +
      '<li>Veri tarihi: ' + D.generated + '</li>';
  }
  var HOME = [0, 0];
  // Rize Meydanı (başlangıç görünümü), yerel metre: x doğu, y kuzey.
  var HOME_XY = [(40.5195 - D.origin[1]) * 84134.4, (41.0245 - D.origin[0]) * 111055.9];

  window.city3dCmd = function (c) {
    if (!c || typeof c !== 'object') return;
    if (c.type === 'pause') { paused = true; if (raf) { cancelAnimationFrame(raf); raf = 0; } }
    else if (c.type === 'resume') { paused = false; loop(); }
    else if (c.type === 'insets') {
      insetsTop = Number(c.top) || 0; insetsBottom = Number(c.bottom) || 0;
      document.documentElement.style.setProperty('--top', insetsTop + 'px'); document.documentElement.style.setProperty('--bottom', insetsBottom + 'px');
    }
  };
  window.addEventListener('message', function (e) { try { window.city3dCmd(typeof e.data === 'string' ? JSON.parse(e.data) : e.data); } catch (x) {} });
  document.addEventListener('message', function (e) { try { window.city3dCmd(JSON.parse(e.data)); } catch (x) {} });

  // ------------------------------------------------------------------ başlat
  async function start() {
    try {
      var mod = await import(OPT.threeUrl);
      THREE = mod;
    } catch (e) {
      // Ağ hatası TypeError ("Failed to fetch…") verir. SyntaxError ise kitaplık indi ama bu WebView onu
      // çözümleyemedi: sürüm eski (ör. güncellenmemiş Android 8/9). Kullanıcıya doğru çözüm söylensin.
      var kind = e && e.name === 'SyntaxError' ? 'webview' : 'offline';
      post({ type: 'error', reason: kind, detail: String(e && e.message || e) }); showError(kind); return;
    }
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch (e) { post({ type: 'error', reason: 'webgl' }); showError('webgl'); return; }
    try {
      renderer.setPixelRatio(quality.dpr); renderer.setSize(window.innerWidth, window.innerHeight);
      renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
      $('stage').appendChild(renderer.domElement);
      scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0xc8d6e2, 0.00016);
      camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 2, 14000);
      ray = new THREE.Raycaster(); ndc = new THREE.Vector2(); plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0); sunVec = new THREE.Vector3();
      hemi = new THREE.HemisphereLight(0xcfe0ff, 0x6a6650, 1.2); scene.add(hemi);
      sun = new THREE.DirectionalLight(0xffffff, 2.5); sun.castShadow = true;
      sun.shadow.mapSize.set(quality.shadow, quality.shadow); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.8;
      sun.shadow.camera.near = 100; sun.shadow.camera.far = 3600;
      scene.add(sun); scene.add(sun.target);
      sky = new THREE.Mesh(new THREE.SphereGeometry(9000, 32, 16), skyMaterial()); sky.frustumCulled = false; sky.renderOrder = -1; scene.add(sky);
      var ms = await build();
      // Başlangıç: Rize Meydanı, denizden yamaçlara bakış.
      var mx = HOME_XY[0], my = HOME_XY[1];
      HOME = [mx, -my]; view.tx = mx; view.tz = -my; view.ty = Math.max(0, T.at(mx, my));
      if (OPT.reduced) speedIdx = 1;
      ui(); applyView();
      var el = renderer.domElement;
      el.addEventListener('pointerdown', onDown); el.addEventListener('pointermove', onMove);
      el.addEventListener('pointerup', onUp); el.addEventListener('pointercancel', onUp);
      el.addEventListener('wheel', onWheel, { passive: false }); el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      window.addEventListener('resize', function () { camera.aspect = window.innerWidth / window.innerHeight; renderer.setSize(window.innerWidth, window.innerHeight); applyView(); });
      $('load').classList.add('gone');
      if (OPT.debug) window.__city3d = { view: view, weather: weather, quality: quality, setTime: function (ms) { simMs = ms; }, setSpeed: function (i) { speedIdx = i; },
        net: net, peds: peds, traffic: traffic, scene: scene, camera: camera,
        info: function () { var ts = traffic.stats(); return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, shadow: sun.castShadow, dpr: renderer.getPixelRatio(), vehicles: ts.vehicles, people: ts.people }; } };
      post({ type: 'ready', buildings: D.stats.buildings, roads: D.stats.roads, ms: ms });
      loop();
    } catch (e) {
      post({ type: 'error', reason: 'script', detail: String(e && e.stack || e) }); showError('script');
    }
  }
  function showError(kind) {
    var errors = OPT.errors || {};
    var text = errors[kind] || errors.script || ['Sahne kurulamadı', ''];
    $('ldTitle').textContent = text[0];
    $('ldStep').textContent = text[1];
    $('ldBar').style.width = '0';
  }
  start();
})();
`;

const CSS = `
:root{--top:0px;--bottom:0px}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{margin:0;height:100%;overflow:hidden;background:#9fb7c9;font:14px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#fff;user-select:none;-webkit-user-select:none;touch-action:none}
#stage{position:fixed;top:0;right:0;bottom:0;left:0}
canvas{display:block;touch-action:none}
.pill{background:rgba(14,24,34,.62);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);border-radius:14px}
#top{position:fixed;left:12px;right:12px;top:calc(var(--top) + 10px);display:flex;gap:8px;align-items:center;pointer-events:none;z-index:6}
#top>*{pointer-events:auto}
button{font:inherit;color:#fff;border:0;cursor:pointer}
.ib{width:44px;height:44px;display:grid;place-items:center;font-size:20px;line-height:1}
#title{flex:1;min-width:0;padding:7px 12px;line-height:1.2}
#title b{display:block;font-size:15px}
#title span{font-size:11.5px;opacity:.85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
#clock{font-variant-numeric:tabular-nums;font-weight:800;font-size:18px;padding:10px 12px}
#bottom{position:fixed;left:12px;right:12px;bottom:calc(var(--bottom) + 10px);display:flex;flex-direction:column;gap:8px}
#row{display:flex;gap:8px;flex-wrap:wrap}
.tb{height:40px;padding:0 12px;font-weight:700;font-size:13px;display:flex;align-items:center;gap:6px}
.tb.on{background:rgba(42,120,200,.85)}
#slider{padding:8px 12px;display:flex;align-items:center;gap:10px}
#slider label{font-size:12px;opacity:.85;white-space:nowrap}
input[type=range]{flex:1;accent-color:#ffc56a;height:28px}
#attr{font-size:10.5px;opacity:.9;padding:3px 8px;align-self:flex-start;border-radius:8px}
#hint{position:fixed;left:50%;top:45%;transform:translate(-50%,-50%);padding:12px 16px;text-align:center;font-size:13px;line-height:1.5;transition:opacity .6s;pointer-events:none}
#hint.gone{opacity:0}
#load{position:fixed;top:0;right:0;bottom:0;left:0;display:grid;place-items:center;background:linear-gradient(#20354a,#3d6b54);transition:opacity .5s;z-index:5}
#load.gone{opacity:0;pointer-events:none}
#ldBox{width:min(320px,80vw);text-align:center}
#ldTitle{font-size:18px;font-weight:800;margin-bottom:6px}
#ldStep{font-size:13px;opacity:.85;min-height:36px}
#ldTrack{height:6px;border-radius:3px;background:rgba(255,255,255,.2);overflow:hidden;margin-top:10px}
#ldBar{height:100%;width:0;background:#ffc56a;transition:width .25s}
#sheet{position:fixed;left:12px;right:12px;bottom:calc(var(--bottom) + 10px);padding:14px 16px;transform:translateY(130%);transition:transform .3s;z-index:4;max-height:70vh;overflow:auto}
#sheet.open{transform:none}
#sheet h2{margin:0 0 8px;font-size:16px}
#sheet ul{margin:0;padding-left:18px;font-size:13px;line-height:1.5}
#sheet li{margin:4px 0}
#sheetClose{position:absolute;right:8px;top:8px}
@media (prefers-reduced-motion: reduce){*{transition:none!important}}
`;

const BODY = `
<div id="stage"></div>
<div id="top">
  <button id="close" class="pill ib" aria-label="Kapat">✕</button>
  <div id="title" class="pill"><b>3B Rize</b><span>Gerçek harita verisi · trafik ve yayalar</span></div>
  <div id="clock" class="pill" aria-live="off">--:--</div>
  <button id="info" class="pill ib" aria-label="Veri ve yöntem bilgisi">ⓘ</button>
</div>
<div id="hint" class="pill">Tek parmakla kaydır · iki parmakla yakınlaştır ve döndür<br>İki parmağı yukarı/aşağı kaydır: eğim · çift dokun: yaklaş</div>
<div id="bottom">
  <div id="row">
    <button id="speed" class="pill tb">×120</button>
    <button id="rain" class="pill tb" aria-pressed="false">🌧 Yağmur</button>
    <button id="fog" class="pill tb" aria-pressed="false" aria-label="Yamaç sisi">🌫 Sis</button>
    <button id="traffic" class="pill tb on" aria-pressed="true" aria-label="Trafik ve yayalar">🚦 Trafik</button>
    <button id="north" class="pill tb" aria-label="Görünümü sıfırla: Meydan">⌖</button>
  </div>
  <div id="slider" class="pill"><label for="time">Saat</label><input id="time" type="range" min="0" max="1439" step="1" value="720"></div>
  <div id="attr" class="pill">© OpenStreetMap katkıda bulunanlar (ODbL) · Arazi: AWS Terrain Tiles · three.js</div>
</div>
<div id="sheet" class="pill" role="dialog" aria-label="Veri ve yöntem">
  <button id="sheetClose" class="ib" aria-label="Kapat" style="background:none">✕</button>
  <h2>Bu model neye dayanıyor?</h2>
  <ul id="facts"></ul>
</div>
<div id="load"><div id="ldBox"><div id="ldTitle">3B Rize hazırlanıyor</div><div id="ldStep">3B motor yükleniyor…</div><div id="ldTrack"><div id="ldBar"></div></div></div></div>
`;

export type City3DPageOptions = { data: unknown; reduced?: boolean; threeUrl?: string; debug?: boolean };

/** Sayfanın tamamı: veri gömülü; `<` kaçışlıdır (gömülü metin sayfayı bozamaz). */
export function city3dHtml({ data, reduced = false, threeUrl = THREE_URL, debug = false }: City3DPageOptions): string {
  const LS = String.fromCharCode(0x2028);
  const PS = String.fromCharCode(0x2029);
  const esc = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c').split(LS).join('\\u2028').split(PS).join('\\u2029');
  return (
    '<!doctype html><html lang="tr"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">' +
    '<title>3B Rize</title><style>' +
    CSS +
    '</style></head><body>' +
    BODY +
    '<script>window.CITY_DATA=' +
    esc(data) +
    ';window.CITY_OPTIONS=' +
    esc({ reduced, threeUrl, debug, errors: CITY3D_ERRORS }) +
    ';</script><script>' +
    DEM_TERRAIN_JS +
    BUILDING_BUILDER_JS +
    ROAD_BUILDER_JS +
    LANDSCAPE_BUILDER_JS +
    TRAFFIC_SIM_JS +
    PEDESTRIAN_SIM_JS +
    TRAFFIC_RENDER_JS +
    DAY_NIGHT_JS +
    CITY3D_PAGE_JS +
    '</script></body></html>'
  );
}
