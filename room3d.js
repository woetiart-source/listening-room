// Listening Room · a cosy cartoon DJ room (baked in Blender) that plays along with your Spotify on two decks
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
const CAM_POS = v3(0, 4.55, 10.6), CAM_LOOK = v3(0, 3.05, -1.4), HFOV = 70;
function resize() {
  const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
  renderer.setSize(w, h, false); renderer.domElement.style.width = w + 'px'; renderer.domElement.style.height = h + 'px';
  cam.aspect = w / h; cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(HFOV / 2)) / Math.max(cam.aspect, 1.2))); cam.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(host); resize();

const hemi = new THREE.HemisphereLight('#fff1dc', '#7a5a40', 1.5); scene.add(hemi);
const sun = new THREE.DirectionalLight('#ffd9a8', 1.6); sun.position.set(-10, 8, 2); scene.add(sun);
const warm = new THREE.PointLight('#ffb070', 0, 14, 1.6); warm.position.set(-2.6, 4.2, 4.0); scene.add(warm);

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
const lm = {}; const NIGHT = { value: 0 }; const glows = []; const fairies = []; const named = {}; const tinted = [];
const loadLM = k => new Promise(res => new THREE.TextureLoader().load(`dj_lm_${k}.jpg?v=${V}`, t => { t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.channel = 1; t.anisotropy = 8; lm[k] = t; res(); }, undefined, () => res()));
function addNight(m, lmN) {
  if (!lmN) return;
  m.onBeforeCompile = sh => { sh.uniforms.lightMap2 = { value: lmN }; sh.uniforms.uNight = NIGHT;
    sh.fragmentShader = 'uniform sampler2D lightMap2;\nuniform float uNight;\n' + sh.fragmentShader.replace('vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );', 'vec4 lightMapTexel = mix( texture2D( lightMap, vLightMapUv ), texture2D( lightMap2, vLightMapUv ), uNight );'); };
  m.customProgramCacheKey = () => 'night';
}
const ready = Promise.all(['S', 'F', 'P'].map(loadLM)).then(() => new Promise((res, rej) =>
  new GLTFLoader().load(`dj.glb?v=${V}`, res, e => { if (e.total && loadEl) loadEl.textContent = `De kamer gaat open… ${Math.round(e.loaded / e.total * 100)}%`; }, rej)
)).then(g => {
  scene.add(g.scene); g.scene.updateMatrixWorld(true);
  // static props are merged per material: a few draw calls instead of hundreds (this is what makes TVs and phones smooth)
  const groups = new Map(), keep = /^(Platter|Woofer|Xfader|P_mug)/; const drop = [];
  g.scene.traverse(o => {
    if (o.name) named[o.name] = o; if (!o.isMesh) return;
    const u = o.userData || {}, src = o.material; let m;
    if (u.unlit) {
      const ec = src.emissive && src.emissive.getHex() ? src.emissive.clone().multiplyScalar(Math.min(src.emissiveIntensity || 1, 1.4)) : src.color.clone();
      m = new THREE.MeshBasicMaterial({ color: ec, map: src.emissiveMap || src.map || null });
      if (/^S_street/.test(o.name)) { m.userData.day = new THREE.Color(1.05, 0.98, 0.9); m.userData.night = new THREE.Color(0.16, 0.2, 0.36); tinted.push(m); o.material = m; return; }
      const k = /^Fairy/.test(o.name) ? 'fairy' : 'glow|' + ec.getHexString() + '|' + (m.map ? m.map.uuid : '');
      if (!groups.has(k)) { m.userData.base = m.color.clone(); groups.set(k, { mat: m, geos: [], kind: k === 'fairy' ? 'fairy' : 'glow' }); }
      groups.get(k).geos.push(o); return;
    }
    if (keep.test(o.name) || keep.test(o.parent && o.parent.name || '')) {
      m = new THREE.MeshBasicMaterial({ color: src.color, map: src.map || null, lightMap: lm[u.lm] || null, lightMapIntensity: LM_INTENSITY }); addNight(m, lm[u.lm + '_n']); o.material = m; return;
    }
    const k = src.uuid + '|' + u.lm;
    if (!groups.has(k)) { m = new THREE.MeshBasicMaterial({ color: src.color, map: src.map || null, lightMap: lm[u.lm] || null, lightMapIntensity: LM_INTENSITY }); addNight(m, lm[u.lm + '_n']); groups.set(k, { mat: m, geos: [], kind: 'lit' }); }
    groups.get(k).geos.push(o);
  });
  for (const [, grp] of groups) {
    const geos = grp.geos.map(o => {
      let gm = o.geometry.clone(); gm.applyMatrix4(o.matrixWorld); if (gm.index) gm = gm.toNonIndexed();
      const n = gm.attributes.position.count;
      for (const a of ['uv', 'uv1']) if (!gm.attributes[a]) gm.setAttribute(a, new THREE.BufferAttribute(new Float32Array(n * 2), 2));
      if (!gm.attributes.normal) gm.computeVertexNormals();
      for (const a of Object.keys(gm.attributes)) if (!['position', 'normal', 'uv', 'uv1'].includes(a)) gm.deleteAttribute(a);
      drop.push(o); return gm;
    });
    const merged = geos.length > 1 ? mergeGeometries(geos, false) : geos[0]; if (!merged) continue;
    const mesh = new THREE.Mesh(merged, grp.mat); scene.add(mesh);
    if (grp.kind === 'glow') glows.push(grp.mat); if (grp.kind === 'fairy') fairies.push({ m: grp.mat, ph: 0, sp: 1.3 });
  }
  drop.forEach(o => o.parent && o.parent.remove(o));
  buildDecks(); setReady();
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


/* ================= the set: two decks, records swap on every new song ================= */
const tweens = []; const ease = p => p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
function tween(dur, fn, e = ease) { return new Promise(res => tweens.push({ t: 0, dur, fn, res, e })); }
const wait = ms => tween(ms, () => {});
const lerp = (a, b, p) => a + (b - a) * p;
let playing = false, beatPh = 0, bpm = 120, active = 0, cur = null, standing = null, swapping = Promise.resolve(), readyRes;
const isReady = new Promise(r => readyRes = r); function setReady() { readyRes(); }
const SLEEVE_SPOT = (k) => v3(k ? 3.0 : -3.0, 2.42 + 0.56, 2.95);
function standSleeve(rec, k) {
  const sl = makeSleeve(rec); sl.position.copy(SLEEVE_SPOT(k)); sl.rotation.set(-0.16, k ? -0.38 : 0.38, 0, 'YXZ'); scene.add(sl); return sl;
}
// the new record floats in, slides out of its sleeve onto the free deck, then the crossfader moves over
async function swapTo(rec) {
  const k = 1 - active, d = decks[k]; if (!d) return;
  if (d.disc) { const old = d.disc; d.disc = null; await tween(420, p => { old.position.y = d.pos.y + 0.04 + p * 0.6; old.scale.setScalar(1 - p); }); scene.remove(old); }
  const sl = makeSleeve(rec); const from = v3(k ? 6.5 : -6.5, 6.2, 1.0), hover = d.pos.clone().add(v3(0, 1.3, -0.25));
  sl.position.copy(from); scene.add(sl);
  await tween(1100, p => { sl.position.lerpVectors(from, hover, p); sl.position.y += Math.sin(p * Math.PI) * 0.8; sl.rotation.set(0, (1 - p) * (k ? -1.2 : 1.2), Math.sin(p * Math.PI) * 0.25); });
  const disc = makeDisc(rec); disc.position.copy(sl.position); disc.rotation.set(Math.PI / 2, 0, 0); scene.add(disc);
  await tween(600, p => { disc.position.x = sl.position.x + (k ? -1 : 1) * p * 0.95; disc.rotation.z = p * 2; });
  const p0 = disc.position.clone(), to = d.pos.clone().add(v3(0, 0.04, 0)), q0 = disc.quaternion.clone(), q1 = new THREE.Quaternion();
  const s0 = sl.position.clone(), sq0 = sl.quaternion.clone(), sTo = SLEEVE_SPOT(k), sq1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.16, k ? -0.38 : 0.38, 0, 'YXZ'));
  const old = standing;
  await tween(900, p => { disc.position.lerpVectors(p0, to, p); disc.position.y += Math.sin(p * Math.PI) * 0.3; disc.quaternion.slerpQuaternions(q0, q1, p);
    sl.position.lerpVectors(s0, sTo, p); sl.position.y += Math.sin(p * Math.PI) * 0.4; sl.quaternion.slerpQuaternions(sq0, sq1, p); if (old) old.scale.setScalar(1 - p); });
  if (old) scene.remove(old); standing = sl; d.disc = disc;
  // crossfade
  const x0 = xfader ? xfader.position.x : 0, x1 = xf0 + (k ? 0.22 : -0.22);
  d.target = 1;
  await tween(2200, p => { if (xfader) xfader.position.x = lerp(x0, x1, p); if (decks[active]) decks[active].target = 1 - p; });
  active = k; shotNow('deck' + k);
}

/* ================= cinematic camera: slow moves between a few cosy shots ================= */
const SHOTS = {
  front: { pos: v3(0, 4.55, 10.6), look: v3(0, 3.05, -1.4), fov: 70 },
  deck0: { pos: v3(-3.2, 4.4, 6.2), look: v3(-1.6, 2.5, 3.0), fov: 46 },
  deck1: { pos: v3(3.2, 4.4, 6.2), look: v3(1.6, 2.5, 3.0), fov: 46 },
  decks: { pos: v3(0, 5.6, 6.8), look: v3(0, 2.4, 3.0), fov: 50 },
  speakerL: { pos: v3(-1.6, 3.2, 7.6), look: v3(-4.4, 2.2, 2.8), fov: 42 },
  speakerR: { pos: v3(1.6, 3.2, 7.6), look: v3(4.4, 2.2, 2.8), fov: 42 },
  wall: { pos: v3(-2.0, 5.2, 4.5), look: v3(-4.6, 5.2, -6), fov: 50 },
  arch: { pos: v3(1.0, 3.8, 5.0), look: v3(-2.2, 3.0, -7), fov: 44 },
  shelf: { pos: v3(4.5, 4.4, 3.5), look: v3(8.6, 4.2, -1.5), fov: 48 }
};
const ORDER = ['front', 'decks', 'speakerL', 'wall', 'front', 'deck0', 'arch', 'speakerR', 'front', 'deck1', 'shelf'];
const camS = { pos: SHOTS.front.pos.clone(), look: SHOTS.front.look.clone(), fov: 70 }; let shotIdx = 0, shotT = 0, camTw = null;
function shotNow(name, ms = 4200) {
  const sh = SHOTS[name] || SHOTS.front; const p0 = camS.pos.clone(), l0 = camS.look.clone(), f0 = camS.fov;
  camTw = { t: 0, ms, fn: p => { const e = ease(p); camS.pos.lerpVectors(p0, sh.pos, e); camS.look.lerpVectors(l0, sh.look, e); camS.fov = lerp(f0, sh.fov, e); } }; shotT = 0;
}

/* ================= time of day ================= */
function sunElevation(d = new Date(), lat = 52.37, lon = 4.9) {
  const rad = Math.PI / 180, doy = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5), decl = -23.44 * Math.cos(2 * Math.PI / 365 * (doy + 10)) * rad;
  const utcH = d.getUTCHours() + d.getUTCMinutes() / 60, ha = ((utcH + lon / 15) - 12) * 15 * rad;
  return Math.asin(Math.sin(lat * rad) * Math.sin(decl) + Math.cos(lat * rad) * Math.cos(decl) * Math.cos(ha)) / rad;
}
const nightTarget = () => 0; // always the sunny afternoon look
NIGHT.value = nightTarget();

/* ================= loop ================= */
const clock = new THREE.Clock();
function loop() {
  requestAnimationFrame(loop);
  const rdt = Math.min(clock.getDelta(), 0.05), dt = rdt, t = performance.now() / 1000;
  for (let i = tweens.length - 1; i >= 0; i--) { const tw = tweens[i]; tw.t += dt * 1000; const p = Math.min(1, tw.t / tw.dur); tw.fn(tw.e(p)); if (p >= 1) { tweens.splice(i, 1); tw.res(); } }
  NIGHT.value += (nightTarget() - NIGHT.value) * Math.min(1, rdt * 0.5); const nt = NIGHT.value;
  hemi.intensity = 1.5 - 0.85 * nt; hemi.color.setRGB(1, 0.94 - 0.08 * nt, 0.86 - 0.2 * nt); sun.intensity = 1.6 * (1 - nt); warm.intensity = 2.2 * nt;
  renderer.toneMappingExposure = 0.82 - 0.06 * nt;
  glows.forEach(m => m.color.copy(m.userData.base).multiplyScalar(1 + 0.5 * nt));
  fairies.forEach(f => f.m.color.copy(f.m.userData.base).multiplyScalar(0.9 + 0.1 * Math.sin(t * f.sp + f.ph) + 0.4 * nt));
  tinted.forEach(m => m.color.lerpColors(m.userData.day, m.userData.night, nt));
  if (playing) beatPh = (beatPh + rdt * bpm / 60) % 1;
  const kick = playing ? Math.pow(Math.max(0, Math.cos(beatPh * Math.PI * 2)), 10) : 0;
  ['L', 'R'].forEach(s => { const w = named['Woofer_' + s], c = named['WooferCap_' + s]; if (w) { w.scale.y = 1 + kick * 0.55; } if (c) c.scale.y = 1 + kick * 0.6; });
  decks.forEach(d => { const want = playing ? d.target : 0; d.speed += (want - d.speed) * Math.min(1, rdt * 2.2); d.spin += d.speed * rdt * 3.49; d.platter.rotation.y = -d.spin; if (d.disc) d.disc.rotation.y = -d.spin; });
  // handheld camera, like a phone on a tripod that someone bumps now and then
  // camera: hold a shot ~16 s with a slow drift, then glide to the next
  if (camTw) { camTw.t += rdt * 1000; const p = Math.min(1, camTw.t / camTw.ms); camTw.fn(p); if (p >= 1) camTw = null; }
  shotT += rdt; if (!camTw && shotT > 16) { shotIdx = (shotIdx + 1) % ORDER.length; shotNow(ORDER[shotIdx], 5200); }
  const dr = Math.sin(t * 0.07) * 0.35, dz = Math.sin(t * 0.05) * 0.25;
  cam.position.set(camS.pos.x + dr, camS.pos.y + Math.sin(t * 0.09) * 0.08, camS.pos.z + dz); cam.lookAt(camS.look.x + Math.sin(t * 0.11) * 0.1, camS.look.y, camS.look.z);
  const hf = camS.fov; cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(hf / 2)) / Math.max(cam.aspect, 1.2))); cam.updateProjectionMatrix();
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
