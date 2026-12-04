// Listening Room · a cartoon DJ playing your Spotify queue on vinyl, in a cosy cream room (baked in Blender)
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
  buildDecks(); buildDJ();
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

/* ================= the DJ (built from simple shapes, animated in code) ================= */
const K = 1.42; // cartoon scale: big enough to read from the sofa
const C = { skin: '#e9b48e', tee: '#f1e6cc', pants: '#6e6a4c', shoe: '#f4f0e8', sole: '#c98e5a', hair: '#5a3826', cap: '#d6a13a', phones: '#222', cheek: '#f08a7a' };
const dj = { root: new THREE.Group(), x: 0, z: 2.0, yaw: 0, crouch: 0, lean: 0, nod: 0, look: 0, tilt: 0, phase: 0, walking: 0, speed: 0,
  hand: [v3(), v3()], handW: [0, 0], feet: [v3(-0.37, 0, 2.0), v3(0.37, 0, 2.0)], stretch: 1, holding: null, busy: false };
let torso, head, shoulderL, shoulderR, hipL, hipR, armMeshes = [], legMeshes = [], blob;
function limb(r, len, col, endR = 0) {
  const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, 14), L(col)); m.position.y = -len / 2; m.scale.set(K, 1, K); g.add(m);
  g.userData = { len, mesh: m }; scene.add(g); return g;
}
function buildDJ() {
  const R = dj.root; scene.add(R);
  torso = new THREE.Group(); R.add(torso); torso.position.y = 1.25 * K; torso.scale.setScalar(K);
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.43, 0.62, 8, 20), L(C.tee)); body.position.y = 0.72; body.scale.z = 0.82; torso.add(body);
  const logo = new THREE.Mesh(new THREE.CircleGeometry(0.09, 20), L('#5f8f5a')); logo.position.set(0.17, 1.02, 0.36); torso.add(logo);
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.45, 0.24, 24), L(C.pants)); belt.position.y = 0.12; belt.scale.z = 0.82; torso.add(belt);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.24, 14), L(C.skin)); neck.position.y = 1.48; torso.add(neck);
  head = new THREE.Group(); head.position.y = 1.62; torso.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.5, 32, 24), L(C.skin)); skull.position.y = 0.42; skull.scale.set(1, 0.98, 0.94); head.add(skull);
  const ear = s => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), L(C.skin)); e.position.set(s * 0.49, 0.38, 0); e.scale.set(0.6, 1, 1); head.add(e); }; ear(-1); ear(1);
  // curly hair + cap worn backwards
  const hairM = L(C.hair);
  for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2, s = new THREE.Mesh(new THREE.SphereGeometry(0.13 + (i % 3) * 0.02, 10, 8), hairM); s.position.set(Math.cos(a) * 0.43, 0.6 + Math.sin(i * 1.7) * 0.05, Math.sin(a) * 0.4 - 0.04); if (s.position.z > 0.25) s.position.y += 0.12; head.add(s); }
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.5, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), L(C.cap)); cap.position.y = 0.6; cap.scale.set(1.02, 0.78, 0.98); head.add(cap);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 20, 1, false, 0, Math.PI), L(C.cap)); brim.position.set(0, 0.62, -0.42); brim.rotation.set(0.12, Math.PI / 2, 0); brim.scale.set(1, 1, 1.4); head.add(brim);
  // headphones around the neck
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.035, 8, 28, Math.PI), L(C.phones)); band.position.set(0, -0.08, 0.1); band.rotation.set(Math.PI / 2 + 0.3, 0, 0); torso.add(band);
  dj.cups = [-1, 1].map(s => { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.09, 18), L(C.phones)); c.rotation.z = Math.PI / 2; c.position.set(s * 0.36, 1.45, 0.16); torso.add(c); return c; });
  // face
  const eyeM = L('#1d1a18');
  dj.eyes = [-1, 1].map(s => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), eyeM); e.position.set(s * 0.17, 0.47, 0.44); e.scale.set(1, 1.25, 0.6); head.add(e); return e; });
  [-1, 1].forEach(s => { const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.02, 0.1, 4, 8), L(C.hair)); b.rotation.z = Math.PI / 2 + s * 0.15; b.position.set(s * 0.17, 0.6, 0.45); head.add(b); });
  [-1, 1].forEach(s => { const c = new THREE.Mesh(new THREE.CircleGeometry(0.065, 16), L(C.cheek, { transparent: true, opacity: 0.55 })); c.position.set(s * 0.27, 0.33, 0.448); c.rotation.y = s * 0.45; head.add(c); });
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 12), L('#e09f7a')); nose.position.set(0, 0.38, 0.5); head.add(nose);
  const mou = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.022, 8, 18, Math.PI), L('#6b2f26')); mou.position.set(0, 0.25, 0.46); mou.rotation.z = Math.PI; head.add(mou); dj.mouth = mou;
  const tash = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.2, 4, 8), hairM); tash.rotation.z = Math.PI / 2; tash.position.set(0, 0.3, 0.49); head.add(tash);
  // limbs (world-space IK chains)
  shoulderL = v3(); shoulderR = v3(); hipL = v3(); hipR = v3();
  armMeshes = [0, 1].map(() => { const up = limb(0.13, 0.42, C.tee), lo = limb(0.105, 0.44, C.skin); const hand = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), L(C.skin)); hand.scale.setScalar(K); scene.add(hand); return { up, lo, hand, a: 0.6 * K, b: 0.62 * K }; });
  legMeshes = [0, 1].map(() => { const up = limb(0.18, 0.47, C.pants), lo = limb(0.15, 0.45, C.pants);
    const shoe = new THREE.Group(); const top = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.24, 6, 12), L(C.shoe)); top.rotation.x = Math.PI / 2; top.position.set(0, 0.11, 0.08); shoe.add(top);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.56), L(C.sole)); sole.position.set(0, 0.03, 0.08); shoe.add(sole); shoe.scale.setScalar(K); scene.add(shoe); return { up, lo, shoe, a: 0.65 * K, b: 0.62 * K }; });
  blob = new THREE.Mesh(new THREE.CircleGeometry(0.9, 32), new THREE.MeshBasicMaterial({ map: tex(canvas(128, 128, (g) => { const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64); gr.addColorStop(0, 'rgba(40,26,16,.45)'); gr.addColorStop(1, 'rgba(40,26,16,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); })), transparent: true, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.035; scene.add(blob);
  djReady();
}
// two-bone IK; cartoon rule: limbs may stretch a little instead of falling short
const _a = v3(), _b = v3(), _p = v3(), Y = v3(0, -1, 0);
function orient(g, from, to, rest) {
  g.position.copy(from); _a.subVectors(to, from); const len = _a.length(); g.quaternion.setFromUnitVectors(Y, _a.normalize());
  g.userData.mesh.scale.y = len / rest; g.userData.mesh.position.y = -len / 2;
}
function ik(S, T, a, b, pole) {
  _a.subVectors(T, S); let d = _a.length(); const reach = a + b, k = Math.min(1.35, Math.max(1, d / (reach * 0.995))); a *= k; b *= k; d = Math.min(d, (a + b) * 0.999);
  const dir = _a.normalize().clone(); const cosA = THREE.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
  _p.subVectors(pole, S); _p.addScaledVector(dir, -_p.dot(dir)); if (_p.lengthSq() < 1e-6) _p.set(0, 0, 1); _p.normalize();
  return S.clone().addScaledVector(dir, a * cosA).addScaledVector(_p, a * Math.sqrt(1 - cosA * cosA));
}
const fwd = () => v3(Math.sin(dj.yaw), 0, Math.cos(dj.yaw)), side = () => v3(Math.cos(dj.yaw), 0, -Math.sin(dj.yaw));
function poseDJ(t, dt) {
  if (!torso) return;
  const R = dj.root, F = fwd(), Sd = side(), beat = playing ? Math.sin(beatPh * Math.PI * 2) : 0, bob = playing && !dj.walking ? Math.abs(beat) : 0;
  R.position.set(dj.x, 0, dj.z); R.rotation.y = dj.yaw;
  const hipY = K * (1.25 - dj.crouch * 0.72 - bob * 0.05 + (dj.walking ? Math.abs(Math.sin(dj.phase)) * 0.05 : 0));
  torso.position.y = hipY; torso.rotation.x = dj.lean + dj.crouch * 0.35 + (playing && !dj.walking ? beat * 0.03 : 0); torso.rotation.z = playing && !dj.walking ? Math.sin(beatPh * Math.PI) * 0.035 : 0;
  head.rotation.x = -dj.crouch * 0.25 + dj.tilt + (playing ? Math.max(0, beat) * 0.16 * dj.nod : 0); head.rotation.y = dj.look; head.rotation.z = playing ? Math.sin(beatPh * Math.PI) * 0.05 * dj.nod : 0;
  // blink
  const bl = (t % 4.2) < 0.12 ? 0.15 : 1; dj.eyes.forEach(e => e.scale.y = 1.25 * bl);
  torso.updateWorldMatrix(true, false);
  torso.localToWorld(shoulderL.set(-0.47, 1.22, 0)); torso.localToWorld(shoulderR.set(0.47, 1.22, 0));
  hipL.copy(R.position).addScaledVector(Sd, -0.22 * K).setY(hipY); hipR.copy(R.position).addScaledVector(Sd, 0.22 * K).setY(hipY);
  // feet: planted, or stepping while walking
  if (dj.walking) {
    dj.phase += dt * 9 * dj.walking;
    [0, 1].forEach(i => { const s = Math.sin(dj.phase + i * Math.PI); const f = dj.feet[i]; f.copy(R.position).addScaledVector(Sd, (i ? 0.26 : -0.26) * K).addScaledVector(F, s * 0.34 * K); f.y = Math.max(0, -Math.cos(dj.phase + i * Math.PI)) * 0.24 * K; });
  } else { [0, 1].forEach(i => { const want = R.position.clone().addScaledVector(Sd, (i ? 1 : -1) * (0.28 + dj.crouch * 0.1) * K); dj.feet[i].lerp(want, Math.min(1, dt * 8)); dj.feet[i].y = 0; }); }
  [0, 1].forEach(i => {
    const lg = legMeshes[i], H = i ? hipR : hipL, Ft = dj.feet[i].clone().setY(dj.feet[i].y + 0.12 * K), Kn = ik(H, Ft, lg.a, lg.b, H.clone().addScaledVector(F, 2));
    orient(lg.up, H, Kn, 0.47 + 0.36); orient(lg.lo, Kn, Ft, 0.45 + 0.3);
    lg.shoe.position.copy(dj.feet[i]); lg.shoe.rotation.y = dj.yaw; lg.shoe.rotation.x = dj.walking ? -Math.sin(dj.phase + i * Math.PI) * 0.25 : 0;
  });
  // hands: rest pose (arms hanging, swinging when walking) blended with targets
  [0, 1].forEach(i => {
    const am = armMeshes[i], S = i ? shoulderR : shoulderL, s = i ? 1 : -1;
    const rest = S.clone().addScaledVector(Sd, s * 0.18 * K).add(v3(0, -1.1 * K, 0)).addScaledVector(F, (0.1 + (dj.walking ? Math.sin(dj.phase + (i ? 0 : Math.PI)) * 0.35 : 0)) * K);
    const T = rest.lerp(dj.hand[i], dj.handW[i]);
    const E = ik(S, T, am.a, am.b, S.clone().addScaledVector(Sd, s * 1.2).add(v3(0, -1, 0)).addScaledVector(F, -1.0));
    orient(am.up, S, E, 0.42 + 0.26); orient(am.lo, E, T, 0.44 + 0.21); am.hand.position.copy(T);
  });
  blob.position.x = dj.x; blob.position.z = dj.z + 0.1; blob.scale.setScalar((0.8 + dj.crouch * 0.2) * K);
  if (dj.holding) { const h = dj.holding; if (h.both) h.obj.position.lerpVectors(armMeshes[0].hand.position, armMeshes[1].hand.position, 0.5).add(h.off || v3()); else h.obj.position.copy(armMeshes[h.hand].hand.position).add(h.off || v3()); if (h.face) h.obj.quaternion.slerp(h.face(), Math.min(1, dt * 10)); }
}

/* ================= little animation runtime ================= */
const tweens = []; const ease = p => p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
let speedUp = 1;
function tween(dur, fn, e = ease) { return new Promise(res => tweens.push({ t: 0, dur, fn, res, e })); }
const wait = ms => tween(ms, () => {});
const lerp = (a, b, p) => a + (b - a) * p;
function angTo(x, z) { return Math.atan2(x - dj.x, z - dj.z); }
function shortAng(a, b) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
async function turnTo(yaw, ms = 380) { const y0 = dj.yaw, d = shortAng(y0, yaw); await tween(ms, p => { dj.yaw = y0 + d * p; }); }
async function walk(pts) {
  for (const [x, z] of pts) {
    const yaw = angTo(x, z); await turnTo(yaw, 260); const x0 = dj.x, z0 = dj.z, dist = Math.hypot(x - x0, z - z0);
    dj.walking = 1; await tween(Math.max(250, dist / 3.4 * 1000), p => { dj.x = lerp(x0, x, p); dj.z = lerp(z0, z, p); }, p => p); dj.walking = 0;
  }
}
async function handsTo(l, r, ms = 450, wl = 1, wr = 1) {
  const l0 = dj.hand[0].clone(), r0 = dj.hand[1].clone(), w0 = [...dj.handW];
  if (!dj.handW[0]) l0.copy(armMeshes[0].hand.position); if (!dj.handW[1]) r0.copy(armMeshes[1].hand.position);
  await tween(ms, p => { if (l) dj.hand[0].lerpVectors(l0, l, p); if (r) dj.hand[1].lerpVectors(r0, r, p); dj.handW[0] = lerp(w0[0], l ? wl : 0, p); dj.handW[1] = lerp(w0[1], r ? wr : 0, p); });
}

/* ================= where records come from (each new track: a different spot) ================= */
const BOOTH = [0, 2.0];
const SPOTS = [
  { name: 'crate', path: [[-3.0, 1.5], [-4.9, 1.0]], face: -Math.PI / 2, crouch: 0.75, grab: v3(-5.95, 1.1, 0.95) },
  { name: 'shelf', path: [[0.3, -1.2], [0.7, -4.75]], face: Math.PI, crouch: 0, grab: v3(0.35, 4.75, -5.7), stretch: true },
  { name: 'under', path: [[-1.25, 2.0]], face: 0, crouch: 1, grab: v3(-1.4, 1.15, 3.2), hidden: true },
  { name: 'niche', path: [[-3.0, 1.5], [-5.4, -0.6], [-6.95, -2.3]], face: -Math.PI / 2, crouch: 0.55, grab: v3(-8.15, 1.55, -2.3) },
  { name: 'sideboard', path: [[3.0, 1.5], [5.2, -0.7], [7.05, -1.7]], face: Math.PI / 2, crouch: 0.5, grab: v3(8.25, 1.15, -1.85) },
  { name: 'hall', path: [[-1.4, -1.8], [-2.2, -5.4], [-2.0, -7.3]], face: -Math.PI / 2, crouch: 0.2, grab: v3(-3.05, 1.6, -7.3) },
  { name: 'plant', path: [[3.0, 1.5], [5.45, 0.25]], face: Math.PI / 2, crouch: 0.45, grab: v3(6.5, 1.2, 0.55) },
  { name: 'window', path: [[-3.0, 1.5], [-5.2, -0.2], [-7.85, 0.15]], face: -Math.PI / 2, crouch: 0, grab: v3(-8.5, 1.72, 0.15) }
];
let spotOrder = [], lastSpot = -1;
function nextSpot() { if (!spotOrder.length) { spotOrder = SPOTS.map((_, i) => i).sort(() => Math.random() - 0.5); if (spotOrder[0] === lastSpot) spotOrder.push(spotOrder.shift()); } return lastSpot = spotOrder.shift(); }

/* ================= the set ================= */
let playing = false, beatPh = 0, bpm = 120, active = 0, standingSleeve = null, stage = 'idle', pendingSwitch = false, nextRec = null, curRec = null;
const deckHand = k => decks[k] ? decks[k].pos.clone().add(v3(k ? -0.35 : 0.35, 0.08, -0.05)) : v3(0, 2.6, 3.2);
const KNOB = i => v3(-0.3 + (i % 3) * 0.3, 2.72, 2.95 + Math.floor(i / 3) * 0.17);
const XF = () => xfader ? xfader.getWorldPosition(v3()).add(v3(0, 0.07, 0)) : v3(0, 2.7, 3.85);
async function backToBooth(path) { for (let i = path.length - 2; i >= 0; i--) await walk([path[i]]); await walk([BOOTH]); await turnTo(0); }
async function fetchRecord(rec) {
  stage = 'fetch'; const sp = SPOTS[nextSpot()];
  await handsTo(null, null, 300);
  dj.look = 0; await walk(sp.path); await turnTo(sp.face);
  // reach for it
  await tween(520, p => { dj.crouch = sp.crouch * p; dj.lean = sp.stretch ? -0.12 * p : 0.25 * p; });
  const g = sp.grab.clone(); await handsTo(g.clone().add(side().multiplyScalar(-0.25)), g, 520);
  await wait(260);
  const sl = makeSleeve(rec); sl.position.copy(g); sl.quaternion.setFromEuler(new THREE.Euler(0, dj.yaw, 0)); scene.add(sl);
  dj.holding = { obj: sl, both: true, off: v3(0, 0.15, 0) };
  await tween(560, p => { dj.crouch = sp.crouch * (1 - p); dj.lean = (sp.stretch ? -0.12 : 0.25) * (1 - p); });
  // look at what he found, then carry it back
  const chest = () => v3(dj.x, 2.35 * K, dj.z).add(fwd().multiplyScalar(0.62 * K));
  dj.holding.face = () => new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.25, dj.yaw, 0));
  await handsTo(chest().add(side().multiplyScalar(-0.45 * K)), chest().add(side().multiplyScalar(0.45 * K)), 420);
  dj.tilt = 0.25; await wait(500); dj.tilt = 0;
  const carry = setInterval(() => { dj.hand[0].copy(chest().add(side().multiplyScalar(-0.45 * K))); dj.hand[1].copy(chest().add(side().multiplyScalar(0.45 * K))); }, 16);
  await backToBooth(sp.path); clearInterval(carry);
  return sl;
}
async function loadDeck(sl, rec) {
  stage = 'load'; const k = 1 - active, d = decks[k]; if (!d) return;
  // take the old record off that deck
  if (d.disc) { const old = d.disc; d.disc = null; await tween(380, p => { old.position.y = d.pos.y + 0.04 + p * 0.5; old.scale.setScalar(1 - p); }); scene.remove(old); }
  dj.x = BOOTH[0]; await tween(420, p => { dj.x = lerp(0, k ? 0.7 : -0.7, p); });
  // slide the disc out of the sleeve and lay it on the platter
  const disc = makeDisc(rec); scene.add(disc); disc.position.copy(sl.position); disc.quaternion.copy(sl.quaternion); disc.rotateX(Math.PI / 2);
  const from = sl.position.clone(), to = d.pos.clone().add(v3(0, 0.04, 0)), q0 = disc.quaternion.clone(), q1 = new THREE.Quaternion();
  dj.holding = { obj: disc, hand: k ? 1 : 0 };
  await handsTo(k ? null : to.clone().add(v3(0, 0.1, 0)), k ? to.clone().add(v3(0, 0.1, 0)) : null, 10);
  dj.holding = null;
  await tween(700, p => { disc.position.lerpVectors(from, to, p); disc.position.y += Math.sin(p * Math.PI) * 0.35; disc.quaternion.slerpQuaternions(q0, q1, p); dj.hand[k].copy(disc.position).add(v3(0, 0.08, 0)); dj.handW[k] = 1; dj.handW[1 - k] = lerp(dj.handW[1 - k], 0, p); });
  d.disc = disc; d.disc.userData.rec = rec;
  // stand the sleeve up on the booth so its cover faces the camera
  if (standingSleeve) { const o = standingSleeve; tween(300, p => o.scale.setScalar(1 - p)).then(() => scene.remove(o)); }
  const sp0 = sl.position.clone(), sq0 = sl.quaternion.clone(), spot = v3(-3.0, 2.42 + 0.56, 2.95), sq1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.16, 0.38, 0, 'YXZ'));
  await tween(520, p => { sl.position.lerpVectors(sp0, spot, p); sl.position.y += Math.sin(p * Math.PI) * 0.25; sl.quaternion.slerpQuaternions(sq0, sq1, p); });
  standingSleeve = sl;
  // cue it up: one hand on the headphone, one on the record
  stage = 'cue'; const ear = () => head.localToWorld(v3(k ? 0.52 : -0.52, 0.4, 0));
  await handsTo(k ? ear() : deckHand(k), k ? deckHand(k) : ear(), 420);
  dj.look = k ? 0.35 : -0.35; dj.tilt = 0.18;
  const cueUntil = performance.now() + 3200 / speedUp; d.target = 0;
  while (performance.now() < cueUntil && !pendingSwitch) { await tween(320, p => { d.spin += Math.sin(p * Math.PI) * 0.05 * (p < 0.5 ? 1 : -1); }); }
  dj.look = 0; dj.tilt = 0; d.target = 1;
  stage = 'ready';
}
async function crossfade() {
  stage = 'mix'; const k = 1 - active;
  await handsTo(XF(), KNOB(k ? 2 : 0), 420);
  const x0 = xfader ? xfader.position.x : 0, x1 = xf0 + (k ? 0.22 : -0.22);
  await tween(2400, p => { if (xfader) xfader.position.x = lerp(x0, x1, p); dj.hand[0].copy(XF()); decks[active] && (decks[active].target = 1 - p); });
  if (decks[active]) decks[active].target = 0;
  active = k; stage = 'groove'; mixIdle();
}
let idleTok = 0;
async function mixIdle() {
  const tok = ++idleTok;
  while (tok === idleTok && (stage === 'groove' || stage === 'idle' || stage === 'ready')) {
    const r = Math.random();
    if (!playing) { // paused: take a sip of coffee
      const mug = named.P_mug; if (mug && r < 0.5) { const mp = mug.getWorldPosition(v3()); await handsTo(null, mp.clone().add(v3(0, 0.12, 0)), 600); const m0 = mug.position.clone(); dj.holding = { obj: mug, hand: 1, off: v3(0, -0.1, 0) };
        await handsTo(null, head.localToWorld(v3(0.12, 0.2, 0.6)), 600); dj.tilt = -0.2; await wait(900); dj.tilt = 0; await handsTo(null, mp.clone().add(v3(0, 0.12, 0)), 600); dj.holding = null; mug.position.copy(m0); }
      await handsTo(null, null, 600); await wait(2500); continue;
    }
    if (r < 0.45) { const i = Math.random() * 12 | 0; await handsTo(KNOB(i), deckHand(active), 380); await tween(900, p => { dj.hand[0].x += Math.sin(p * 9) * 0.003; }); }
    else if (r < 0.65) { await handsTo(deckHand(active), KNOB(Math.random() * 12 | 0), 380); await wait(1100); }
    else if (r < 0.78) { await handsTo(KNOB(4), v3(dj.x + 0.8, 5.6, dj.z + 0.35), 420); await wait(900); }   // hand in the air
    else if (r < 0.9) { const ear = head.localToWorld(v3(0.52, 0.4, 0)); await handsTo(KNOB(7), ear, 420); dj.look = 0.25; await wait(1300); dj.look = 0; }
    else { await handsTo(XF(), KNOB(10), 420); await wait(800); }
    await wait(500 + Math.random() * 900);
  }
}
async function newTrack(rec, quick) {
  // a new song started on Spotify
  pendingSwitch = true;
  if (stage === 'fetch' || stage === 'load' || stage === 'cue') { speedUp = 2.2; return; } // already on it: hurry
  if (stage === 'ready') { pendingSwitch = false; speedUp = 1; await crossfade(); return; }
  if (quick) { idleTok++; await runFetch(rec, true); }
}
async function runFetch(rec, hurry) {
  if (dj.busy) return; dj.busy = true; idleTok++; speedUp = hurry ? 2.2 : 1;
  try { const sl = await fetchRecord(rec); await loadDeck(sl, rec); } catch (e) { console.warn(e); }
  dj.busy = false; speedUp = 1;
  if (pendingSwitch) { pendingSwitch = false; await crossfade(); } else { stage = 'ready'; mixIdle(); }
}
function djReady() { dj.handW = [0, 0]; stage = 'idle'; mixIdle(); }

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
  const rdt = Math.min(clock.getDelta(), 0.05), dt = rdt * speedUp, t = performance.now() / 1000;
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
  dj.nod = playing ? 1 : 0;
  poseDJ(t, rdt);
  // handheld camera, like a phone on a tripod that someone bumps now and then
  cam.position.set(CAM_POS.x + Math.sin(t * 0.21) * 0.08, CAM_POS.y + Math.sin(t * 0.17 + 1) * 0.05, CAM_POS.z);
  cam.lookAt(CAM_LOOK.x + Math.sin(t * 0.13) * 0.12, CAM_LOOK.y + Math.sin(t * 0.19) * 0.04, CAM_LOOK.z);
  if (host.offsetParent) { renderer.render(scene, cam); adapt(performance.now()); }
}
loop();

/* ================= API for the page ================= */
const hash = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const api = {
  ready,
  // the song that is playing right now (from Spotify)
  async nowPlaying(rec, isPlaying) {
    await ready; playing = !!isPlaying;
    if (!rec) { playing = false; return; }
    if (curRec && rec.id === curRec.id) return;
    const first = !curRec; curRec = rec; bpm = 112 + hash(rec.id) % 16;
    if (first) { putDisc(active, rec); decks[active] && (decks[active].target = 1); const sl = makeSleeve(rec); sl.position.set(-3.0, 2.98, 2.95); sl.rotation.set(-0.16, 0.38, 0, 'YXZ'); scene.add(sl); standingSleeve = sl; stage = 'groove'; mixIdle(); return; }
    if (nextRec && nextRec.id === rec.id && (stage === 'ready' || dj.busy)) { newTrack(rec); return; }
    // a song nobody saw coming (skip): grab something quickly
    nextRec = rec; pendingSwitch = true; if (!dj.busy) runFetch(rec, true); else speedUp = 2.2;
  },
  setPlaying(on) { playing = !!on; },
  // about 30 seconds before the end: go and get the next record
  prepareNext(rec) { if (!rec || dj.busy || stage === 'ready' || (nextRec && nextRec.id === rec.id)) return; nextRec = rec; pendingSwitch = false; runFetch(rec, false); }
};
window.Room = api;
window.dispatchEvent(new Event('roomready'));
