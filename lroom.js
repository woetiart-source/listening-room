// Listening Room · a sunny cartoon library with two decks (baked in Blender). The camera stays put; the room itself lives a little.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V = new URL(import.meta.url).searchParams.get('v') || '3';
const host = document.getElementById('room');
const loadEl = document.getElementById('roomLoad');
const LM_SCALE = 0.4, LM_INTENSITY = Math.PI / LM_SCALE;
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

/* ================= renderer + camera (front, like a live set on YouTube) ================= */
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
const MAXPR = Math.max(1, Math.min(devicePixelRatio, 1920 / Math.max(1, innerWidth), 2)); let curPR = MAXPR; renderer.setPixelRatio(curPR);
const perf = { n: 0, t0: 0, cool: 3 };
function adapt(now) { if (!perf.t0) { perf.t0 = now; return; } perf.n++; const span = now - perf.t0; if (span < 1000) return; const fps = perf.n * 1000 / span; perf.n = 0; perf.t0 = now; if (perf.cool > 0) { perf.cool--; return; }
  let np = curPR; if (fps < 45 && curPR > MAXPR * 0.67) np = Math.max(MAXPR * 0.67, curPR - 0.15); else if (fps > 57 && curPR < MAXPR) np = Math.min(MAXPR, curPR + 0.1);
  if (np !== curPR) { curPR = np; renderer.setPixelRatio(curPR); resize(); perf.cool = 2; } }
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.82;
host.prepend(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color('#2b2420');
const cam = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 200);
const CAM_POS = v3(0, 4.3, 12.5), CAM_LOOK = v3(0, 3.7, -2), HFOV = 64;
function resize() {
  const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
  renderer.setSize(w, h, false); renderer.domElement.style.width = w + 'px'; renderer.domElement.style.height = h + 'px';
  cam.aspect = w / h; cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(HFOV / 2)) / Math.max(cam.aspect, 1.2))); cam.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(host); resize();

const hemi = new THREE.HemisphereLight('#fff1dc', '#7a5a40', 1.5); scene.add(hemi);
const sun = new THREE.DirectionalLight('#ffd9a8', 1.6); sun.position.set(-10, 8, 2); scene.add(sun);

/* ================= helpers ================= */
const L = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
function tex(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
const TLd = new THREE.TextureLoader(); TLd.setCrossOrigin('anonymous');
function coverTex(r) {
  const fb = tex(canvas(256, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, r.c1 || '#c9714b'); gr.addColorStop(1, r.c2 || '#2b2a28'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.14)'; g.beginPath(); g.arc(w * 0.68, h * 0.34, 64, 0, 7); g.fill();
  }));
  if (r.cover) TLd.load(r.cover, t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; fb.image = t.image; fb.needsUpdate = true; }, undefined, () => {});
  return fb;
}

/* ================= load the baked room ================= */
const lm = {}; const named = {}; const U = { uTime: { value: 0 } };
const loadLM = k => new Promise(res => new THREE.TextureLoader().load(`lr_lm_${k}.jpg?v=${V}`, t => { t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.channel = 1; t.anisotropy = 8; lm[k] = t; res(); }, undefined, () => res()));
const litMat = (src, u) => new THREE.MeshBasicMaterial({ color: src.color, map: src.map || null, lightMap: lm[u.lm] || null, lightMapIntensity: LM_INTENSITY });
function bakeGeo(o, off) {
  let gm = o.geometry.clone(); gm.applyMatrix4(o.matrixWorld); if (off) gm.translate(-off.x, -off.y, -off.z); if (gm.index) gm = gm.toNonIndexed();
  const n = gm.attributes.position.count;
  for (const a of ['uv', 'uv1']) if (!gm.attributes[a]) gm.setAttribute(a, new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (!gm.attributes.normal) gm.computeVertexNormals();
  for (const a of Object.keys(gm.attributes)) if (!['position', 'normal', 'uv', 'uv1'].includes(a)) gm.deleteAttribute(a);
  return gm;
}
// curtains breathe in a soft draught from the open window (vertex sway, hinged at the rod)
function curtainSway(m) {
  m.onBeforeCompile = sh => { sh.uniforms.uTime = U.uTime;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float hang = clamp((8.6 - position.y) / 8.2, 0.0, 1.0); hang *= hang;
      float w = sin(uTime * 0.55 + position.x * 1.7 + position.y * 0.35) + 0.5 * sin(uTime * 1.3 + position.y * 0.9);
      transformed.z += w * 0.07 * hang; transformed.x += sin(uTime * 0.4 + position.x) * 0.03 * hang;`); };
  m.customProgramCacheKey = () => 'curtain';
}
// trailing pothos vines wiggle a tiny bit
function vineSway(m) {
  m.onBeforeCompile = sh => { sh.uniforms.uTime = U.uTime;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed.x += sin(uTime * 0.7 + position.y * 1.6 + position.x * 2.0) * 0.022;
      transformed.z += sin(uTime * 0.5 + position.y * 1.1) * 0.015;`); };
  m.customProgramCacheKey = () => 'vine';
}
const fairyMats = [];
const plants = [], candle = { mat: null, base: null };
const ready = Promise.all(['S', 'F', 'P'].map(loadLM)).then(() => new Promise((res, rej) =>
  new GLTFLoader().load(`lr.glb?v=${V}`, res, e => { if (e.total && loadEl) loadEl.textContent = `De kamer gaat open… ${Math.round(e.loaded / e.total * 100)}%`; }, rej)
)).then(g => {
  scene.add(g.scene); g.scene.updateMatrixWorld(true);
  // static props are merged per material: a few draw calls instead of hundreds (smooth on TVs and phones)
  const groups = new Map(), keep = /^(Platter|Woofer|Xfader|P_mug)/; const drop = []; const plantGeo = new Map();
  const plantRoot = o => { for (let p = o; p; p = p.parent) if (/^Plant_/.test(p.name) && !p.isMesh) return p; return null; };
  g.scene.traverse(o => {
    if (o.name) named[o.name] = o; if (!o.isMesh) return;
    const u = o.userData || {}, src = o.material;
    if (/^S_outside/.test(o.name)) { drop.push(o); return; }          // replaced by live parallax layers
    if (u.unlit) {
      const ec = src.emissive && src.emissive.getHex() ? src.emissive.clone().multiplyScalar(Math.min(src.emissiveIntensity || 1, 1.4)) : src.color.clone();
      const m = new THREE.MeshBasicMaterial({ color: ec, map: src.emissiveMap || src.map || null });
      if (/^Candle/.test(o.name)) { o.material = m; candle.mat = m; candle.base = ec.clone(); candle.obj = o; return; }
      const fairy = /^Fairy/.test(o.name), k = (fairy ? 'fairy|' : 'glow|') + ec.getHexString();
      if (!groups.has(k)) { groups.set(k, { mat: m, geos: [] }); if (fairy) { m.userData.base = ec.clone(); fairyMats.push(m); } } groups.get(k).geos.push(o); return;
    }
    if (keep.test(o.name) || keep.test(o.parent && o.parent.name || '')) { o.material = litMat(src, u); return; }
    // tiny bouquet parts are too small for a clean lightmap: shade them live instead
    if (/^P_(petal|fcore|stem|vleaf)/.test(o.name)) { const k = 'live|' + src.uuid; if (!groups.has(k)) groups.set(k, { mat: new THREE.MeshLambertMaterial({ color: src.color.clone().multiplyScalar(0.9) }), geos: [] }); groups.get(k).geos.push(o); return; }
    const pr = plantRoot(o);
    if (pr) { if (!plantGeo.has(pr)) plantGeo.set(pr, { mat: litMat(src, u), geos: [] }); plantGeo.get(pr).geos.push(o); return; }
    const cur = /^F_curtain/.test(o.name), vine = /^P_(hang)?trail/.test(o.name);
    const k = (cur ? 'curtain|' : vine ? 'vine|' : '') + src.uuid + '|' + u.lm;
    if (!groups.has(k)) { const m = litMat(src, u); if (cur) curtainSway(m); if (vine) vineSway(m); groups.set(k, { mat: m, geos: [] }); }
    groups.get(k).geos.push(o);
  });
  for (const [, grp] of groups) {
    const geos = grp.geos.map(o => { drop.push(o); return bakeGeo(o); });
    const merged = geos.length > 1 ? mergeGeometries(geos, false) : geos[0]; if (merged) scene.add(new THREE.Mesh(merged, grp.mat));
  }
  // each plant becomes one mesh hinged at its pot, so it can sway
  for (const [root, grp] of plantGeo) {
    const base = root.getWorldPosition(v3()); const geos = grp.geos.map(o => { drop.push(o); return bakeGeo(o, base); });
    const merged = geos.length > 1 ? mergeGeometries(geos, false) : geos[0]; if (!merged) continue;
    const pivot = new THREE.Group(); pivot.position.copy(base); pivot.add(new THREE.Mesh(merged, grp.mat)); scene.add(pivot);
    plants.push({ g: pivot, ph: Math.random() * 6, amp: base.y > 3 ? 0.035 : 0.022 });
  }
  drop.forEach(o => o.parent && o.parent.remove(o));
  buildDecks(); buildLife(); setReady();
  loadEl && loadEl.remove();
});

/* ================= decks, records, sleeves ================= */
const decks = []; let xfader = null, xf0 = 0;
const grooves = tex(canvas(512, 512, (g, w) => {
  g.fillStyle = '#111'; g.beginPath(); g.arc(256, 256, 256, 0, 7); g.fill();
  for (let r = 90; r < 250; r += 3) { g.strokeStyle = `rgba(255,255,255,${0.03 + (r % 21 === 0 ? 0.05 : 0)})`; g.beginPath(); g.arc(256, 256, r, 0, 7); g.stroke(); }
  const sh = g.createLinearGradient(0, 0, 512, 512); sh.addColorStop(0.35, 'rgba(255,255,255,0)'); sh.addColorStop(0.5, 'rgba(255,255,255,.12)'); sh.addColorStop(0.65, 'rgba(255,255,255,0)');
  g.fillStyle = sh; g.beginPath(); g.arc(256, 256, 250, 0, 7); g.fill();
}));
function makeDisc(rec) {
  const g = new THREE.Group();
  const vin = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.02, 64), [L('#151515'), new THREE.MeshBasicMaterial({ map: grooves, transparent: true }), L('#151515')]);
  const lab = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.024, 40), [L('#ddd'), new THREE.MeshBasicMaterial({ map: coverTex(rec) }), L('#ddd')]);
  g.add(vin); g.add(lab); g.userData.rec = rec; return g;
}
function makeSleeve(rec) {
  const ct = coverTex(rec), front = new THREE.MeshBasicMaterial({ map: ct }), edge = L(rec.c1 || '#cfc3ae');
  const m = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.12, 0.035), [edge, edge, edge, edge, front, front]); m.userData.rec = rec; return m;
}
function buildDecks() {
  for (let k = 0; k < 2; k++) {
    const p = named['Platter' + k]; if (!p) continue;
    const wp = p.getWorldPosition(v3()); decks.push({ platter: p, pos: wp, disc: null, spin: 0, speed: 0, target: 0 });
  }
  xfader = named.Xfader; if (xfader) xf0 = xfader.position.x;
}
function putDisc(k, rec) {
  const d = decks[k]; if (!d) return; if (d.disc) scene.remove(d.disc);
  d.disc = makeDisc(rec); d.disc.position.copy(d.pos).add(v3(0, 0.04, 0)); scene.add(d.disc);
}


/* ================= the living bits: sky, trees, sun shafts, dust, candle, steam, meters ================= */
const SUN_DIR = v3(0.25, -0.42, 1.0).normalize();
const life = { clouds: null, dust: null, dustV: null, shafts: [], steam: [], leds: [], halo: null };
function softDot(size = 64, a = 1) { return tex(canvas(size, size, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(0.4, `rgba(255,255,255,${a * 0.45})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); })); }
function layerPlane(file, w, h, z, opts = {}) {
  const t = new THREE.TextureLoader().load(`${file}?v=${V}`); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.MeshBasicMaterial({ map: t, transparent: !!opts.alpha, depthWrite: !opts.alpha, toneMapped: true });
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); p.position.set(opts.x || 0, opts.y || 4.6, z); scene.add(p); return { m, t, p };
}
function buildLife() {
  // outside: sky, drifting clouds, the city, then trees that sway (a few cm of parallax as the camera breathes)
  layerPlane('lr_sky.jpg', 16, 11, -9.2, { y: 5.2 });
  const cl = layerPlane('lr_clouds.png', 16, 4, -9.0, { alpha: 1, y: 8.0 }); cl.t.wrapS = THREE.RepeatWrapping; cl.t.repeat.x = 0.8; life.clouds = cl.t;
  layerPlane('lr_city.png', 12.5, 8.6, -8.6, { alpha: 1, y: 4.4 });
  const tr = layerPlane('lr_trees.png', 12, 8.3, -7.6, { alpha: 1, y: 4.3 });
  tr.m.onBeforeCompile = sh => { sh.uniforms.uTime = U.uTime;
    sh.fragmentShader = 'uniform float uTime;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
      vec2 suv = vMapUv; float amp = smoothstep(0.08, 0.9, suv.y) * 0.006;
      suv.x += (sin(uTime * 0.9 + suv.y * 9.0 + suv.x * 5.0) + 0.6 * sin(uTime * 1.7 + suv.y * 17.0)) * amp;
      suv.y += sin(uTime * 1.1 + suv.x * 11.0) * amp * 0.4;
      vec4 sampledDiffuseColor = texture2D( map, suv ); diffuseColor *= sampledDiffuseColor;`); };
  tr.m.alphaTest = 0.02;

  // god rays: a few soft sheets of light falling in through the window panes
  const rayMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: U.uTime, uK: { value: 1 }, uCol: { value: new THREE.Color('#ffcf8a') } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uTime, uK; uniform vec3 uCol; varying vec2 vUv;
      void main(){ float along = vUv.y, across = vUv.x;
        float panes = smoothstep(0.0, 0.04, fract(across * 4.0)) * smoothstep(1.0, 0.96, fract(across * 4.0));
        float edge = smoothstep(0.0, 0.12, across) * smoothstep(1.0, 0.88, across);
        float fall = pow(1.0 - along, 1.6) * smoothstep(0.0, 0.06, along);
        float flick = 0.82 + 0.18 * sin(uTime * 0.21 + across * 3.0) * sin(uTime * 0.13 + 1.7);
        gl_FragColor = vec4(uCol * panes * edge * fall * flick * 0.12 * uK, 1.0); }` });
  for (const y of [7.7, 6.1, 4.5]) {
    const L = 11, a = v3(-3.4, y, -4.85), b = v3(3.4, y, -4.85), c = b.clone().addScaledVector(SUN_DIR, L), d = a.clone().addScaledVector(SUN_DIR, L);
    const gm = new THREE.BufferGeometry(); gm.setAttribute('position', new THREE.Float32BufferAttribute([...a.toArray(), ...b.toArray(), ...c.toArray(), ...d.toArray()], 3));
    gm.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); gm.setIndex([0, 1, 2, 0, 2, 3]);
    const m = new THREE.Mesh(gm, rayMat); m.renderOrder = 5; scene.add(m); life.shafts.push(m);
  }
  life.rayMat = rayMat;

  // dust motes drifting through the sunlight
  const N = 170, pos = new Float32Array(N * 3), seed = [];
  for (let i = 0; i < N; i++) { const s = Math.random(); const base = v3(-3.2 + Math.random() * 6.4, 2.0 + Math.random() * 6.0, -4.6).addScaledVector(SUN_DIR, s * 9);
    seed.push({ b: base, ph: Math.random() * 6.3, sp: 0.15 + Math.random() * 0.25, r: 0.15 + Math.random() * 0.35 }); pos.set(base.toArray(), i * 3); }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  life.dust = new THREE.Points(dg, new THREE.PointsMaterial({ map: softDot(32), size: 0.075, color: '#ffe6b8', transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }));
  life.dust.renderOrder = 6; scene.add(life.dust); life.dustV = seed;

  // candle halo
  const cp = candle.obj ? candle.obj.getWorldPosition(v3()) : v3(-2.6, 2.75, -1.85);
  life.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(64, 0.9), color: '#ffb257', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  life.halo.position.copy(cp).add(v3(0, 0.03, 0)); life.halo.scale.setScalar(0.55); scene.add(life.halo); life.candleP = cp;

  // steam curling up from the mug
  const mug = named.P_mug ? named.P_mug.getWorldPosition(v3()) : v3(2.55, 2.51, -1.85); life.mugTop = mug.add(v3(0, 0.16, 0));
  const steamTex = softDot(64, 0.7);
  for (let i = 0; i < 7; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, color: '#fffaf2', transparent: true, opacity: 0, depthWrite: false })); s.userData.ph = i / 7; scene.add(s); life.steam.push(s); }

  // little level meters on the mixer that dance with the beat
  const ty = 2.38, mz = -2.3, cols = ['#7fd36a', '#7fd36a', '#7fd36a', '#e8c94e', '#e8c94e', '#ef6a4a'];
  for (const side of [-1, 1]) for (let i = 0; i < 6; i++) {
    const m = new THREE.MeshBasicMaterial({ color: cols[i] }); m.userData.on = new THREE.Color(cols[i]); m.userData.off = new THREE.Color(cols[i]).multiplyScalar(0.18);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.02, 0.05), m); b.position.set(side * 0.43, ty + 0.205, mz - 0.62 + i * 0.075); scene.add(b); life.leds.push({ m, i, side });
  }
}
const meter = [0, 0];
function animateLife(t, dt, kick) {
  U.uTime.value = t;
  if (life.clouds) life.clouds.offset.x += dt * 0.0035;
  plants.forEach(p => { p.g.rotation.z = Math.sin(t * 0.55 + p.ph) * p.amp; p.g.rotation.x = Math.sin(t * 0.42 + p.ph * 1.3) * p.amp * 0.7; });
  if (life.dust) { const a = life.dust.geometry.attributes.position;
    life.dustV.forEach((s, i) => { a.setXYZ(i, s.b.x + Math.sin(t * s.sp + s.ph) * s.r, s.b.y + Math.sin(t * s.sp * 0.7 + s.ph * 2) * s.r * 0.8 + Math.sin(t * 0.05 + s.ph) * 0.3, s.b.z + Math.cos(t * s.sp * 0.8 + s.ph) * s.r); });
    a.needsUpdate = true; }
  // candle flame: layered noise so it never looks like a loop
  const fl = 0.82 + 0.1 * Math.sin(t * 9.1) * Math.sin(t * 3.7 + 1) + 0.08 * Math.sin(t * 23.0 + Math.sin(t * 2));
  if (candle.mat) { candle.mat.color.copy(candle.base).multiplyScalar(0.9 + 0.25 * fl); candle.obj.scale.set(1, 0.9 + fl * 0.18, 1); candle.obj.rotation.z = Math.sin(t * 2.3) * 0.08; }
  if (life.halo) { life.halo.material.opacity = 0.55 + 0.4 * fl; life.halo.scale.setScalar(0.5 + fl * 0.12); }
  fairyMats.forEach(m => m.color.copy(m.userData.base).multiplyScalar(0.88 + 0.12 * Math.sin(t * 0.8) * Math.sin(t * 0.33 + 1)));
  life.steam.forEach(s => { const p = (t * 0.22 + s.userData.ph) % 1; s.position.set(life.mugTop.x + Math.sin(p * 6 + s.userData.ph * 9) * 0.07 * p, life.mugTop.y + p * 0.75, life.mugTop.z + Math.cos(p * 5) * 0.03);
    s.material.opacity = Math.sin(p * Math.PI) * 0.28; s.scale.setScalar(0.12 + p * 0.3); });
  for (let k = 0; k < 2; k++) { const want = playing ? (0.35 + 0.55 * kick + 0.15 * Math.abs(Math.sin(t * (5.3 + k) + k))) : 0; meter[k] += (want - meter[k]) * Math.min(1, dt * (want > meter[k] ? 18 : 5)); }
  life.leds.forEach(l => { const v = meter[l.side < 0 ? 0 : 1] * 6; l.m.color.copy(v > l.i + 0.5 ? l.m.userData.on : l.m.userData.off); });
}

/* ================= the set: two decks, records swap on every new song ================= */
const tweens = []; const ease = p => p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
function tween(dur, fn, e = ease) { return new Promise(res => tweens.push({ t: 0, dur, fn, res, e })); }
const wait = ms => tween(ms, () => {});
const lerp = (a, b, p) => a + (b - a) * p;
let playing = false, beatPh = 0, bpm = 120, active = 0, cur = null, standing = null, swapping = Promise.resolve(), readyRes;
const isReady = new Promise(r => readyRes = r); function setReady() { readyRes(); }
const SLEEVE_SPOT = (k) => v3(k ? 0.75 : -0.75, 0.6, -1.32);  // leaning against the front of the DJ table
function standSleeve(rec, k) {
  const sl = makeSleeve(rec); sl.position.copy(SLEEVE_SPOT(k)); sl.rotation.set(-0.16, k ? -0.12 : 0.12, 0, 'YXZ'); scene.add(sl); return sl;
}
// the new record floats in, slides out of its sleeve onto the free deck, then the crossfader moves over
async function swapTo(rec) {
  const k = 1 - active, d = decks[k]; if (!d) return;
  if (d.disc) { const old = d.disc; d.disc = null; await tween(420, p => { old.position.y = d.pos.y + 0.04 + p * 0.6; old.scale.setScalar(1 - p); }); scene.remove(old); }
  const sl = makeSleeve(rec); const from = v3(-3.25, 1.2, -1.55), hover = d.pos.clone().add(v3(0, 1.3, -0.25));
  sl.position.copy(from); scene.add(sl);
  await tween(1100, p => { sl.position.lerpVectors(from, hover, p); sl.position.y += Math.sin(p * Math.PI) * 0.8; sl.rotation.set(0, (1 - p) * 0.9, Math.sin(p * Math.PI) * 0.2); });
  const disc = makeDisc(rec); disc.position.copy(sl.position); disc.rotation.set(Math.PI / 2, 0, 0); scene.add(disc);
  await tween(600, p => { disc.position.x = sl.position.x + (k ? -1 : 1) * p * 0.95; disc.rotation.z = p * 2; });
  const p0 = disc.position.clone(), to = d.pos.clone().add(v3(0, 0.04, 0)), q0 = disc.quaternion.clone(), q1 = new THREE.Quaternion();
  const s0 = sl.position.clone(), sq0 = sl.quaternion.clone(), sTo = SLEEVE_SPOT(k), sq1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.16, k ? -0.12 : 0.12, 0, 'YXZ'));
  const old = standing;
  await tween(900, p => { disc.position.lerpVectors(p0, to, p); disc.position.y += Math.sin(p * Math.PI) * 0.3; disc.quaternion.slerpQuaternions(q0, q1, p);
    sl.position.lerpVectors(s0, sTo, p); sl.position.y += Math.sin(p * Math.PI) * 0.4; sl.quaternion.slerpQuaternions(sq0, sq1, p); if (old) old.scale.setScalar(1 - p); });
  if (old) scene.remove(old); standing = sl; d.disc = disc;
  // crossfade
  const x0 = xfader ? xfader.position.x : 0, x1 = xf0 + (k ? 0.22 : -0.22);
  d.target = 1;
  await tween(2200, p => { if (xfader) xfader.position.x = lerp(x0, x1, p); if (decks[active]) decks[active].target = 1 - p; });
  active = k;
}

/* ================= loop: the camera stays put and only breathes a few centimetres ================= */
const clock = new THREE.Clock();
function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05), t = performance.now() / 1000;
  for (let i = tweens.length - 1; i >= 0; i--) { const tw = tweens[i]; tw.t += dt * 1000; const p = Math.min(1, tw.t / tw.dur); tw.fn(tw.e(p)); if (p >= 1) { tweens.splice(i, 1); tw.res(); } }
  if (playing) beatPh = (beatPh + dt * bpm / 60) % 1;
  const kick = playing ? Math.pow(Math.max(0, Math.cos(beatPh * Math.PI * 2)), 10) : 0;
  ['L', 'R'].forEach(s => { const w = named['Woofer_' + s], c = named['WooferCap_' + s]; if (w) w.scale.y = 1 + kick * 0.45; if (c) c.scale.y = 1 + kick * 0.5; });
  decks.forEach(d => { const want = playing ? d.target : 0; d.speed += (want - d.speed) * Math.min(1, dt * 2.2); d.spin += d.speed * dt * 3.49; d.platter.rotation.y = -d.spin; if (d.disc) d.disc.rotation.y = -d.spin; });
  if (decks.length) animateLife(t, dt, kick);
  cam.position.set(CAM_POS.x + Math.sin(t * 0.045) * 0.14, CAM_POS.y + Math.sin(t * 0.061) * 0.04, CAM_POS.z);
  cam.lookAt(CAM_LOOK.x + Math.sin(t * 0.037) * 0.05, CAM_LOOK.y, CAM_LOOK.z);
  if (host.offsetParent) { renderer.render(scene, cam); adapt(performance.now()); }
}
loop();


/* ================= API for the page ================= */
const hash = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const api = {
  ready,
  async nowPlaying(rec, isPlaying) {
    await ready; await isReady; playing = !!isPlaying; if (!rec) { playing = false; return; }
    if (cur && rec.id === cur.id) return;
    const first = !cur; cur = rec; bpm = 112 + hash(rec.id) % 16;
    if (first) { putDisc(active, rec); decks[active].target = 1; standing = standSleeve(rec, active); return; }
    swapping = swapping.then(() => swapTo(rec));
  },
  setPlaying(on) { playing = !!on; },
  prepareNext() {}
};
window.Room = api;
window.dispatchEvent(new Event('roomready'));
