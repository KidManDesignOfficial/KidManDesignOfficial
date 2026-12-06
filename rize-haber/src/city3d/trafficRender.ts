/**
 * 3B Rize — trafik ve yaya çizimi (Faz 2).
 *
 * - Araçlar: her tip için tek `InstancedMesh` gövde (boya örnek rengi; cam, tampon ve far yuvası köşe rengiyle
 *   koyu kalır). Tekerlekler ayrı örnek ağında; aracın hızına göre döner. Gövde yokuşta yunuslar, yan eğimde
 *   yalpar, frende burun hafifçe iner (duruş `TrafficSim.pose`).
 * - Lambalar: arka (fren lambası frende/dururken parlar), ön far (gece ve yağmurda yanar), sol/sağ sinyal
 *   (≈1,4 Hz yanıp söner). Gece farların yola düşen ışık havuzu.
 * - Trafik ışıkları: direk + kafa (statik örnek ağ); kırmızı/sarı/yeşil lambalar denetleyici durumuna göre yanar.
 * - Yayalar: tek örnek ağ; bacak ve kol salınımı köşe gölgelendiricisinde (her yaya için yalnızca konum + faz).
 *   Yağmurda yayaların çoğu şemsiye taşır.
 * Hepsi tek çizim çağrısı başına yüzlerce örnektir; her karede yalnızca matris ve renk dizileri yazılır.
 */
export const TRAFFIC_RENDER_JS = String.raw`
var TrafficRender = (function () {
  var PAINT = [
    [0.30, [0.92, 0.92, 0.90]], [0.18, [0.70, 0.71, 0.73]], [0.12, [0.42, 0.43, 0.45]], [0.14, [0.07, 0.07, 0.08]],
    [0.07, [0.10, 0.16, 0.32]], [0.07, [0.62, 0.08, 0.07]], [0.03, [0.36, 0.06, 0.07]], [0.03, [0.20, 0.36, 0.62]],
    [0.03, [0.72, 0.66, 0.54]], [0.03, [0.16, 0.30, 0.20]]
  ];
  var SHIRT = [[0.12, 0.14, 0.22], [0.08, 0.08, 0.09], [0.86, 0.86, 0.84], [0.45, 0.46, 0.48], [0.70, 0.62, 0.48], [0.55, 0.12, 0.12],
    [0.30, 0.34, 0.22], [0.45, 0.60, 0.78], [0.62, 0.30, 0.20], [0.85, 0.72, 0.35], [0.30, 0.22, 0.40]];
  var PANTS = [[0.16, 0.24, 0.40], [0.10, 0.12, 0.20], [0.07, 0.07, 0.08], [0.30, 0.30, 0.32], [0.55, 0.50, 0.40], [0.22, 0.18, 0.14]];
  var SKIN = [[0.93, 0.78, 0.66], [0.86, 0.68, 0.54], [0.76, 0.58, 0.44], [0.62, 0.45, 0.33]];
  var UMB = [[0.08, 0.08, 0.10], [0.12, 0.18, 0.40], [0.55, 0.10, 0.10], [0.20, 0.38, 0.25], [0.60, 0.55, 0.20]];
  var LIGHT_Y = [0.78, 0.8, 0.78, 0.95, 0.95, 1.0, 1.0, 1.1];
  var TAXI = [0.98, 0.78, 0.08];

  function paintOf(u) {
    var acc = 0;
    for (var k = 0; k < PAINT.length; k++) { acc += PAINT[k][0]; if (u <= acc) return PAINT[k][1]; }
    return PAINT[0][1];
  }
  function pal(list, u) { return list[Math.min(list.length - 1, Math.floor(u * list.length))]; }

  function create(THREE, scene, T, net, ps, opts) {
    opts = opts || {};
    // ---------------------------------------------------------------- geometri yardımcıları
    function part(geo, col, extra) {
      var g = geo.index ? geo.toNonIndexed() : geo, n = g.attributes.position.count, c = new Float32Array(n * 3);
      for (var i = 0; i < n; i++) { c[3 * i] = col[0]; c[3 * i + 1] = col[1]; c[3 * i + 2] = col[2]; }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      if (extra) for (var key in extra) { var a = new Float32Array(n).fill(extra[key]); g.setAttribute(key, new THREE.BufferAttribute(a, 1)); }
      return g;
    }
    function box(lx, ly, lz, cx, cy, cz, col, extra) { var g = new THREE.BoxGeometry(lx, ly, lz); g.translate(cx, cy, cz); return part(g, col, extra); }
    function mergeParts(list, names) {
      var total = 0; list.forEach(function (g) { total += g.attributes.position.count; });
      var out = new THREE.BufferGeometry();
      names.forEach(function (nm) {
        var size = list[0].attributes[nm].itemSize, arr = new Float32Array(total * size), o = 0;
        list.forEach(function (g) { arr.set(g.attributes[nm].array, o); o += g.attributes[nm].array.length; });
        out.setAttribute(nm, new THREE.BufferAttribute(arr, size));
      });
      out.computeBoundingSphere();
      return out;
    }
    var PAINTC = [1, 1, 1], GLASS = [0.09, 0.11, 0.13], TRIM = [0.13, 0.13, 0.14], GRILLE = [0.2, 0.2, 0.21];

    // Yerel eksenler: +X ileri, +Y yukarı, +Z sağ; zemin y = 0.
    function carBody(ty, kind) {
      var L = ty.len, W = ty.wid, P = [];
      var lowB = kind === 'suv' ? 0.36 : 0.28, lowT = kind === 'suv' ? 1.12 : 0.92, cabH = kind === 'suv' ? 0.6 : 0.5;
      var cabL = kind === 'hatch' ? 2.05 : kind === 'suv' ? 2.5 : 2.25, cabX = kind === 'hatch' ? -0.42 : kind === 'suv' ? -0.35 : -0.18;
      P.push(box(L, lowT - lowB, W, 0, (lowT + lowB) / 2, 0, PAINTC));
      P.push(box(L * 0.24, 0.06, W * 0.92, L * 0.36, lowT + 0.02, 0, PAINTC));
      P.push(box(cabL, cabH, W * 0.86, cabX, lowT + cabH / 2, 0, GLASS));
      P.push(box(cabL * 0.86, 0.07, W * 0.84, cabX, lowT + cabH + 0.02, 0, PAINTC));
      P.push(box(0.12, 0.22, W * 0.98, L / 2 - 0.02, lowB + 0.14, 0, TRIM));
      P.push(box(0.12, 0.22, W * 0.98, -L / 2 + 0.02, lowB + 0.14, 0, TRIM));
      P.push(box(0.04, 0.16, W * 0.5, L / 2 + 0.02, lowB + 0.38, 0, GRILLE));
      if (kind === 'taxi') P.push(box(0.55, 0.17, 0.34, cabX, lowT + cabH + 0.14, 0, [1, 1, 1]));
      return mergeParts(P, ['position', 'normal', 'color']);
    }
    function boxyBody(ty, kind) {
      var L = ty.len, W = ty.wid, P = [], bot = kind === 'bus' ? 0.35 : 0.32, top = kind === 'bus' ? 3.1 : kind === 'minibus' ? 2.55 : 2.2;
      if (kind === 'truck') {
        var cabL = 2.1;
        P.push(box(cabL, 2.0, W, L / 2 - cabL / 2, 0.55 + 1.0, 0, PAINTC));
        P.push(box(0.06, 0.8, W * 0.86, L / 2 + 0.01, 1.85, 0, GLASS));
        P.push(box(cabL * 0.7, 0.55, W * 1.004, L / 2 - cabL * 0.45, 1.85, 0, GLASS));
        P.push(box(L - cabL - 0.15, 2.7, W, -L / 2 + (L - cabL - 0.15) / 2, 0.75 + 1.35, 0, [0.95, 0.95, 0.95]));
        P.push(box(L * 0.98, 0.3, W * 0.9, 0, 0.55, 0, TRIM));
        return mergeParts(P, ['position', 'normal', 'color']);
      }
      P.push(box(L, top - bot, W, 0, (top + bot) / 2, 0, PAINTC));
      var band = kind === 'bus' ? 1.0 : 0.62, bandY = top - band / 2 - (kind === 'bus' ? 0.35 : 0.25);
      P.push(box(L * 0.86, band, W * 1.006, -L * 0.04, bandY, 0, GLASS));
      P.push(box(0.06, band + (kind === 'bus' ? 0.45 : 0.15), W * 0.9, L / 2 + 0.01, bandY - 0.08, 0, GLASS));
      P.push(box(0.14, 0.3, W, L / 2 - 0.02, bot + 0.18, 0, TRIM));
      P.push(box(0.14, 0.3, W, -L / 2 + 0.02, bot + 0.18, 0, TRIM));
      if (kind === 'bus') P.push(box(L * 0.3, 0.25, W * 0.7, -L * 0.2, top + 0.12, 0, [0.85, 0.85, 0.85]));
      return mergeParts(P, ['position', 'normal', 'color']);
    }
    var KINDS = ['sedan', 'hatch', 'taxi', 'suv', 'van', 'minibus', 'bus', 'truck'];
    var pool = net.veh.length;
    var bodyMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    var bodies = TrafficSim.TYPES.map(function (ty, i) {
      var k = KINDS[i], g = (k === 'van' || k === 'minibus' || k === 'bus' || k === 'truck') ? boxyBody(ty, k) : carBody(ty, k);
      var m = new THREE.InstancedMesh(g, bodyMat, pool);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true;
      m.setColorAt(0, new THREE.Color(1, 1, 1));
      scene.add(m); return m;
    });
    // Tekerlek: birim silindir (yarıçap 1, en 1), ekseni Z; jant göbeği açık gri.
    var tire = part(new THREE.CylinderGeometry(1, 1, 1, 9, 1), [0.07, 0.07, 0.08]); tire.rotateX(Math.PI / 2);
    var hub = part(new THREE.CylinderGeometry(0.55, 0.55, 1.04, 6, 1), [0.55, 0.56, 0.58]); hub.rotateX(Math.PI / 2);
    var wheelGeo = mergeParts([tire, hub], ['position', 'normal', 'color']);
    var wheels = new THREE.InstancedMesh(wheelGeo, new THREE.MeshLambertMaterial({ vertexColors: true }), pool * 4);
    wheels.instanceMatrix.setUsage(THREE.DynamicDrawUsage); wheels.count = 0; wheels.frustumCulled = false; scene.add(wheels);

    // Lambalar: birim araç boyu/eni (x ±0.5, z ±0.5), örnek matrisi araç ölçüsüyle ölçekler.
    function lampGeo(x, zs) {
      var list = zs.map(function (z) { return box(0.012, 0.13, 0.17, x, 0, z, [1, 1, 1]); });
      return mergeParts(list, ['position', 'normal', 'color']);
    }
    function lampMesh(geo, n) {
      var m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), n);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false;
      m.setColorAt(0, new THREE.Color(1, 1, 1)); scene.add(m); return m;
    }
    var tail = lampMesh(lampGeo(-0.503, [-0.36, 0.36]), pool), head = lampMesh(lampGeo(0.503, [-0.36, 0.36]), pool);
    // Sinyal: aynı yanın ön ve arka köşesi (sol: -Z, sağ: +Z).
    function sigGeo(z) { return mergeParts([box(0.012, 0.08, 0.06, 0.505, -0.1, z, [1, 1, 1]), box(0.012, 0.08, 0.06, -0.505, -0.1, z, [1, 1, 1])], ['position', 'normal', 'color']); }
    var sigL = lampMesh(sigGeo(-0.47), pool), sigR = lampMesh(sigGeo(0.47), pool);
    // Gece far ışığı: aracın önündeki yola düşen yumuşak ışık.
    var beamTex = (function () {
      var c = document.createElement('canvas'); c.width = 128; c.height = 64; var g = c.getContext('2d'), gr = g.createRadialGradient(20, 32, 2, 40, 32, 64);
      gr.addColorStop(0, 'rgba(255,240,210,0.9)'); gr.addColorStop(1, 'rgba(255,230,190,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 64);
      return new THREE.CanvasTexture(c);
    })();
    var beamGeo = new THREE.PlaneGeometry(14, 7); beamGeo.rotateX(-Math.PI / 2);
    var beamMat = new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
    var beams = new THREE.InstancedMesh(beamGeo, beamMat, pool);
    beams.instanceMatrix.setUsage(THREE.DynamicDrawUsage); beams.count = 0; beams.frustumCulled = false; beams.renderOrder = 3; scene.add(beams);

    // ---------------------------------------------------------------- trafik ışıkları
    var heads = net.heads, sigGroup = [];
    if (heads.length) {
      var poleG = part(new THREE.CylinderGeometry(0.07, 0.09, 3.5, 6, 1), [0.25, 0.26, 0.28]); poleG.translate(0, 1.75, 0);
      var house = box(0.28, 1.0, 0.36, 0.02, 3.05, 0, [0.07, 0.07, 0.08]);
      var visor = box(0.26, 0.05, 0.34, 0.2, 3.58, 0, [0.07, 0.07, 0.08]);
      var signalBody = new THREE.InstancedMesh(mergeParts([poleG, house, visor], ['position', 'normal', 'color']), new THREE.MeshLambertMaterial({ vertexColors: true }), heads.length);
      var mm = new THREE.Matrix4(), qq = new THREE.Quaternion(), ee = new THREE.Euler(), pp = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
      heads.forEach(function (hd, i) { ee.set(0, hd.ang, 0); qq.setFromEuler(ee); pp.set(hd.x, hd.h, -hd.y); mm.compose(pp, qq, one); signalBody.setMatrixAt(i, mm); });
      signalBody.castShadow = true; scene.add(signalBody);
      [3.37, 3.06, 2.75].forEach(function (y) {
        var g = new THREE.CircleGeometry(0.105, 12); g.rotateY(Math.PI / 2); g.translate(0.165, y, 0);
        var m = new THREE.InstancedMesh(part(g, [1, 1, 1]), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), heads.length);
        heads.forEach(function (hd, i) { ee.set(0, hd.ang, 0); qq.setFromEuler(ee); pp.set(hd.x, hd.h, -hd.y); mm.compose(pp, qq, one); m.setMatrixAt(i, mm); m.setColorAt(i, new THREE.Color(0.1, 0.1, 0.1)); });
        scene.add(m); sigGroup.push(m);
      });
    }

    // ---------------------------------------------------------------- yayalar
    var pp2 = ps.peds.length;
    function limb(lx, ly, lz, cx, cy, cz, partId, swing, pivot) { return box(lx, ly, lz, cx, cy, cz, [1, 1, 1], { aPart: partId, aSwing: swing, aPivot: pivot }); }
    var personGeo = mergeParts([
      limb(0.14, 0.86, 0.14, 0, 0.47, -0.1, 3, 1, 0.9), limb(0.14, 0.86, 0.14, 0, 0.47, 0.1, 3, -1, 0.9),
      limb(0.26, 0.07, 0.12, 0.05, 0.035, -0.1, 5, 1, 0.9), limb(0.26, 0.07, 0.12, 0.05, 0.035, 0.1, 5, -1, 0.9),
      limb(0.23, 0.6, 0.4, 0, 1.2, 0, 2, 0, 0),
      limb(0.11, 0.6, 0.11, 0, 1.17, -0.26, 4, -1, 1.45), limb(0.11, 0.6, 0.11, 0, 1.17, 0.26, 4, 1, 1.45),
      limb(0.08, 0.08, 0.08, 0, 0.84, -0.26, 0, -1, 1.45), limb(0.08, 0.08, 0.08, 0, 0.84, 0.26, 0, 1, 1.45),
      limb(0.21, 0.25, 0.2, 0.01, 1.63, 0, 0, 0, 0), limb(0.22, 0.08, 0.21, -0.01, 1.77, 0, 1, 0, 0)
    ], ['position', 'normal', 'aPart', 'aSwing', 'aPivot']);
    var iShirt = new THREE.InstancedBufferAttribute(new Float32Array(pp2 * 3), 3), iPants = new THREE.InstancedBufferAttribute(new Float32Array(pp2 * 3), 3);
    var iSkin = new THREE.InstancedBufferAttribute(new Float32Array(pp2 * 3), 3), iAnim = new THREE.InstancedBufferAttribute(new Float32Array(pp2 * 2), 2);
    [iShirt, iPants, iSkin, iAnim].forEach(function (a) { a.setUsage(THREE.DynamicDrawUsage); });
    personGeo.setAttribute('iShirt', iShirt); personGeo.setAttribute('iPants', iPants); personGeo.setAttribute('iSkin', iSkin); personGeo.setAttribute('iAnim', iAnim);
    var pedMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    pedMat.onBeforeCompile = function (sh) {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aPart;\nattribute float aSwing;\nattribute float aPivot;\nattribute vec3 iShirt;\nattribute vec3 iPants;\nattribute vec3 iSkin;\nattribute vec2 iAnim;\nvarying vec3 vPC;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' +
          'float swg = sin(iAnim.x) * 0.5 * iAnim.y * aSwing;\n' +
          'if (abs(aSwing) > 0.5) { float cs = cos(swg); float sn = sin(swg); float yy = transformed.y - aPivot; float xx = transformed.x; transformed.x = xx * cs - yy * sn; transformed.y = aPivot + xx * sn + yy * cs; }\n' +
          'transformed.y += abs(cos(iAnim.x)) * 0.025 * iAnim.y;\n' +
          'vPC = aPart < 0.5 ? iSkin : aPart < 1.5 ? vec3(0.09, 0.07, 0.06) : aPart < 2.5 ? iShirt : aPart < 3.5 ? iPants : aPart < 4.5 ? iShirt : vec3(0.08, 0.08, 0.09);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vPC;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vPC;');
    };
    var people = new THREE.InstancedMesh(personGeo, pedMat, pp2);
    people.instanceMatrix.setUsage(THREE.DynamicDrawUsage); people.count = 0; people.frustumCulled = false; people.receiveShadow = true; scene.add(people);
    // Şemsiye: sap + kubbe.
    var umbG = mergeParts([part(new THREE.CylinderGeometry(0.015, 0.015, 0.9, 4, 1).translate(0.12, 1.6, 0.18), [0.15, 0.15, 0.15]),
      part(new THREE.ConeGeometry(0.55, 0.28, 8, 1, true).translate(0.12, 2.1, 0.18), [1, 1, 1])], ['position', 'normal', 'color']);
    var umbrellas = new THREE.InstancedMesh(umbG, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), pp2);
    umbrellas.instanceMatrix.setUsage(THREE.DynamicDrawUsage); umbrellas.count = 0; umbrellas.frustumCulled = false;
    umbrellas.setColorAt(0, new THREE.Color(1, 1, 1)); scene.add(umbrellas);

    // ---------------------------------------------------------------- güncelleme
    var M = new THREE.Matrix4(), W = new THREE.Matrix4(), Tm = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YZX');
    var V = new THREE.Vector3(), SC = new THREE.Vector3(), S1 = new THREE.Vector3(1, 1, 1), C = new THREE.Color(), PO = {}, PP = {};
    var enabled = true, lastNight = -1;
    function setColor(mesh, i, r, g, b) { var a = mesh.instanceColor.array; a[3 * i] = r; a[3 * i + 1] = g; a[3 * i + 2] = b; }

    function update(dt, env) {
      if (!enabled) return;
      var hour = env.hour, night = env.night || 0;
      if (env.focus) net.focus = env.focus;
      TrafficSim.step(net, dt, { hour: hour, rain: env.rain });
      if (env.focus) ps.focus = env.focus;
      PedestrianSim.step(ps, dt, { hour: hour, rain: env.rain });
      var counts = [0, 0, 0, 0, 0, 0, 0, 0], nw = 0, nl = 0, nb = 0;
      var blinkOn = Math.floor(net.time * 2.8) % 2 === 0, lightsOn = night > 0.25 || env.rain;
      var hr = lightsOn ? 1 : 0.62, hg = lightsOn ? 0.95 : 0.64, hb = lightsOn ? 0.82 : 0.62;
      for (var k = 0; k < net.veh.length; k++) {
        var v = net.veh[k]; if (!v.active) continue;
        var ty = v.type, o = TrafficSim.pose(net, v, dt, PO);
        E.set(o.roll, o.yaw, o.pitch, 'YZX'); Q.setFromEuler(E); V.set(o.x, o.h, -o.y); M.compose(V, Q, S1);
        var mesh = bodies[v.ti], ci = counts[v.ti]++;
        mesh.setMatrixAt(ci, M);
        var pc = v.ti === 2 ? TAXI : paintOf(v.paint);
        setColor(mesh, ci, pc[0], pc[1], pc[2]);
        for (var w = 0; w < 4; w++) {
          Tm.makeRotationZ(-v.wheel); Tm.scale(V.set(ty.r, ty.r, 0.24));
          Tm.setPosition(w < 2 ? ty.wb / 2 : -ty.wb / 2, ty.r, (w % 2 ? 1 : -1) * (ty.track / 2));
          W.multiplyMatrices(M, Tm); wheels.setMatrixAt(nw++, W);
        }
        Tm.makeScale(ty.len, 1, ty.wid); Tm.setPosition(0, LIGHT_Y[v.ti], 0); W.multiplyMatrices(M, Tm);
        tail.setMatrixAt(nl, W); head.setMatrixAt(nl, W); sigL.setMatrixAt(nl, W); sigR.setMatrixAt(nl, W);
        if (v.brake) setColor(tail, nl, 1.0, 0.06, 0.04); else if (lightsOn) setColor(tail, nl, 0.55, 0.03, 0.02); else setColor(tail, nl, 0.32, 0.05, 0.05);
        setColor(head, nl, hr, hg, hb);
        var onL = v.blink === 1 && blinkOn, onR = v.blink === -1 && blinkOn;
        if (onL) setColor(sigL, nl, 1, 0.55, 0.05); else setColor(sigL, nl, 0.35, 0.22, 0.08);
        if (onR) setColor(sigR, nl, 1, 0.55, 0.05); else setColor(sigR, nl, 0.35, 0.22, 0.08);
        nl++;
        if (night > 0.2) {
          var dx = Math.cos(o.yaw), dy = Math.sin(o.yaw), f = ty.len / 2 + 6.5;
          E.set(0, o.yaw, 0, 'YZX'); Q.setFromEuler(E); V.set(o.x + dx * f, o.h + 0.12, -(o.y + dy * f)); W.compose(V, Q, S1);
          beams.setMatrixAt(nb++, W);
        }
      }
      bodies.forEach(function (m, i) { m.count = counts[i]; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
      wheels.count = nw; wheels.instanceMatrix.needsUpdate = true;
      [tail, head, sigL, sigR].forEach(function (m) { m.count = nl; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; });
      beams.count = nb; beams.instanceMatrix.needsUpdate = true; beamMat.opacity = 0.5 * night; beams.visible = nb > 0;

      // Trafik ışıkları
      if (sigGroup.length) {
        for (var h = 0; h < heads.length; h++) {
          var hd = heads[h], st = TrafficSim.signal(net.ctrls[hd.ctrl], hd.phase, net.time);
          setColor(sigGroup[0], h, st === 'R' ? 1 : 0.16, st === 'R' ? 0.08 : 0.03, st === 'R' ? 0.05 : 0.03);
          setColor(sigGroup[1], h, st === 'Y' ? 1 : 0.16, st === 'Y' ? 0.62 : 0.11, st === 'Y' ? 0.05 : 0.03);
          setColor(sigGroup[2], h, st === 'G' ? 0.15 : 0.03, st === 'G' ? 1 : 0.14, st === 'G' ? 0.45 : 0.06);
        }
        sigGroup.forEach(function (m) { m.instanceColor.needsUpdate = true; });
      }

      // Yayalar (uzaktan görünmeyecek kadar küçükken çizilmez)
      var showPeople = (env.camDist || 0) < 1500;
      people.visible = showPeople; umbrellas.visible = showPeople && !!env.rain;
      if (!showPeople) return;
      var n = 0, nu = 0, sa = iShirt.array, pa = iPants.array, ka = iSkin.array, an = iAnim.array;
      for (var q = 0; q < ps.peds.length; q++) {
        var p = ps.peds[q]; if (!p.active) continue;
        var po = PedestrianSim.pose(ps, p, PP), sc = p.tall * Math.max(0.01, p.fade);
        E.set(0, po.yaw, 0, 'YZX'); Q.setFromEuler(E); V.set(po.x, po.h, -po.y); SC.set(sc, sc, sc); M.compose(V, Q, SC);
        people.setMatrixAt(n, M);
        var s1 = pal(SHIRT, p.shirt), p1 = pal(PANTS, p.pants), k1 = pal(SKIN, p.skin);
        sa[3 * n] = s1[0]; sa[3 * n + 1] = s1[1]; sa[3 * n + 2] = s1[2];
        pa[3 * n] = p1[0]; pa[3 * n + 1] = p1[1]; pa[3 * n + 2] = p1[2];
        ka[3 * n] = k1[0]; ka[3 * n + 1] = k1[1]; ka[3 * n + 2] = k1[2];
        an[2 * n] = p.phase; an[2 * n + 1] = po.amp * (p.state === 'walk' ? 1 : 0);
        n++;
        if (env.rain && p.umb < 0.75) { umbrellas.setMatrixAt(nu, M); var uc = pal(UMB, p.umb / 0.75); setColor(umbrellas, nu, uc[0], uc[1], uc[2]); nu++; }
      }
      people.count = n; people.instanceMatrix.needsUpdate = true;
      iShirt.needsUpdate = true; iPants.needsUpdate = true; iSkin.needsUpdate = true; iAnim.needsUpdate = true;
      umbrellas.count = nu; umbrellas.instanceMatrix.needsUpdate = true; umbrellas.instanceColor.needsUpdate = true;
    }
    var all = bodies.concat([wheels, tail, head, sigL, sigR, beams, people, umbrellas]);
    function setEnabled(on) {
      enabled = on;
      all.forEach(function (m) { m.visible = on; });
      if (!on) { net.crossings.forEach(function (c) { c.peds = 0; }); ps.peds.forEach(function (p) { if (p.active) { p.active = false; p.cross = null; ps.free.push(p); } }); ps.active = 0; }
    }
    return { update: update, setEnabled: setEnabled, enabled: function () { return enabled; },
      stats: function () { return { vehicles: net.active, people: ps.active, signals: net.ctrls.length, heads: heads.length }; } };
  }
  return { create: create, paintOf: paintOf };
})();
`;
