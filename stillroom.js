// Listening Room · a Cycles-rendered cartoon library (one master still) brought to life with light live layers:
// sky + trees behind the window, swaying curtains/plants (mask-driven), dust in the sun, candle, steam, meters,
// and the records: only when a new song starts does a record travel from the crate onto a deck.
import * as THREE from 'three';

const V = new URL(import.meta.url).searchParams.get('v') || '1';
const host = document.getElementById('room');
const loadEl = document.getElementById('roomLoad');
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

/* ================= renderer: fixed 16:9 frame that matches the Blender camera exactly ================= */
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', alpha: false });
renderer.setPixelRatio(1); renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = false;
host.prepend(renderer.domElement);
const cv = renderer.domElement; cv.style.position = 'absolute'; cv.style.left = '50%'; cv.style.top = '50%'; cv.style.transform = 'translate(-50%,-50%)';
const ASPECT = 16 / 9, HFOV = 60;
const cam = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(HFOV / 2)) / ASPECT)), ASPECT, 0.1, 200);
cam.position.set(0, 8.0, 7.8); cam.lookAt(0, 2.8, -2.4);   // looking down onto the decks
function resize() {
  const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
  let cw = w, ch = w / ASPECT; if (ch < h) { ch = h; cw = h * ASPECT; }          // cover the screen
  const px = Math.min(1920 / cw, 2, devicePixelRatio || 1);                      // never more than the 1080p master
  renderer.setSize(Math.round(cw * px), Math.round(ch * px), false); cv.style.width = cw + 'px'; cv.style.height = ch + 'px';
}
new ResizeObserver(resize).observe(host); resize();

const scene = new THREE.Scene();                 // live layer in front of the still
const sky = new THREE.Scene(); sky.background = new THREE.Color('#bcd9ec');   // behind the window
scene.add(new THREE.HemisphereLight('#fff1dc', '#7a5a40', 1.4));
const sunL = new THREE.DirectionalLight('#ffd9a8', 1.5); sunL.position.set(-4, 8, 6); scene.add(sunL);
const U = { uTime: { value: 0 } };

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


/* ================= the still + its sway mask ================= */
const TL = new THREE.TextureLoader();
const loadTex = (f, srgb = true) => new Promise((res, rej) => TL.load(`${f}?v=${V}`, t => { if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; res(t); }, undefined, rej));
const woof = { c: [new THREE.Vector2(), new THREE.Vector2()], r: 0.03, k: { value: 0 } };
let stillMat = null; const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), stillScene = new THREE.Scene();
const ready = Promise.all([loadTex('lr_still.webp'), loadTex('lr_mask.png', false)]).then(([still, mask]) => {
  stillMat = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false,
    uniforms: { tStill: { value: still }, tMask: { value: mask }, uTime: U.uTime, uKick: woof.k, uW0: { value: woof.c[0] }, uW1: { value: woof.c[1] }, uWR: { value: woof.r } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D tStill, tMask; uniform float uTime, uKick, uWR; uniform vec2 uW0, uW1; varying vec2 vUv;
      vec2 pump(vec2 uv, vec2 c){ vec2 d = (uv - c) * vec2(1.7778, 1.0); float r = length(d) / uWR; if (r >= 1.0) return uv; return c + (uv - c) * (1.0 - uKick * 0.07 * (1.0 - r * r)); }
      void main(){
        vec3 m = texture2D(tMask, vUv).rgb; vec2 uv = vUv; float px = 1.0 / 1920.0;
        float hang = clamp((0.93 - vUv.y) / 0.5, 0.0, 1.0);
        uv.x += m.r * hang * (sin(uTime * 0.55 + vUv.y * 7.0) + 0.4 * sin(uTime * 1.3 + vUv.y * 19.0)) * 3.0 * px;
        uv += m.g * vec2(sin(uTime * 1.2 + vUv.x * 90.0 + vUv.y * 40.0), sin(uTime * 0.9 + vUv.x * 60.0)) * 1.3 * px;
        uv.x += m.b * sin(uTime * 0.7 + vUv.y * 28.0 + vUv.x * 9.0) * 2.2 * px;
        uv = pump(pump(uv, uW0), uW1);
        gl_FragColor = texture2D(tStill, uv);
        #include <colorspace_fragment>
      }` });
  stillScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), stillMat));
  // woofer centres on screen
  const proj = p => { const q = p.clone().project(cam); return new THREE.Vector2(q.x * 0.5 + 0.5, q.y * 0.5 + 0.5); };
  woof.c[0].copy(proj(v3(-4.25, 1.6, -1.33))); woof.c[1].copy(proj(v3(4.25, 1.6, -1.33)));
  stillMat.uniforms.uWR.value = proj(v3(-4.25 + 0.46, 1.6, -1.33)).x - woof.c[0].x;
  buildDecks(); buildLife(); setReady(); loadEl && loadEl.remove();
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
  const lab = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.024, 40), [L('#ddd'), new THREE.MeshBasicMaterial({ map: coverTex(rec) }), L('#ddd')]);
  g.add(vin); g.add(lab); g.userData.rec = rec; return g;
}
function makeSleeve(rec) {
  const ct = coverTex(rec), front = new THREE.MeshBasicMaterial({ map: ct }), edge = L(rec.c1 || '#cfc3ae');
  const m = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.12, 0.035), [edge, edge, edge, edge, front, front]); m.userData.rec = rec; return m;
}
function buildDecks() {
  // the platters are part of the rendered still; records ride on top of them in the live layer
  for (const x of [-1.42, 1.18]) decks.push({ pos: v3(x, 2.605, -2.35), disc: null, spin: 0, speed: 0, target: 0 });
  xfader = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.08), L('#d9d6cf')); xfader.position.set(0, 2.6, -1.83); scene.add(xfader); xf0 = 0;
  // tonearms sit above the records: invisible occluders so the arm (in the still) stays in front
  const occ = new THREE.MeshBasicMaterial({ colorWrite: false });
  for (const x of [-1.3, 1.3]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.9), occ); arm.position.set(x + 0.42, 2.68, -2.45); arm.rotation.y = 0.35; arm.renderOrder = -1; scene.add(arm);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.12, 16), occ); base.position.set(x + 0.55, 2.62, -2.75); base.renderOrder = -1; scene.add(base);
  }
}
function putDisc(k, rec) {
  const d = decks[k]; if (!d) return; if (d.disc) scene.remove(d.disc);
  d.disc = makeDisc(rec); d.disc.position.copy(d.pos).add(v3(0, 0.04, 0)); scene.add(d.disc);
}



/* ================= living bits ================= */
const SUN_DIR = v3(0.25, -0.42, 1.0).normalize();
const life = { clouds: null, dust: null, dustV: null, steam: [], leds: [], halo: null };
function softDot(size = 64, a = 1) { return tex(canvas(size, size, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(0.4, `rgba(255,255,255,${a * 0.45})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); })); }
function layerPlane(file, w, h, z, opts = {}) {
  const t = TL.load(`${file}?v=${V}`); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.MeshBasicMaterial({ map: t, transparent: !!opts.alpha, depthWrite: !opts.alpha });
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); p.position.set(opts.x || 0, opts.y || 4.6, z); sky.add(p); return { m, t, p };
}
function buildLife() {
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
  // soft sun shafts
  const rayMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: U.uTime, uCol: { value: new THREE.Color('#ffcf8a') } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uTime; uniform vec3 uCol; varying vec2 vUv;
      void main(){ float along = vUv.y, across = vUv.x;
        float panes = 0.55 + 0.45 * smoothstep(0.0, 0.2, fract(across * 4.0)) * smoothstep(1.0, 0.8, fract(across * 4.0));
        float edge = smoothstep(0.0, 0.12, across) * smoothstep(1.0, 0.88, across);
        float fall = pow(1.0 - along, 1.6) * smoothstep(0.0, 0.06, along);
        float flick = 0.82 + 0.18 * sin(uTime * 0.21 + across * 3.0) * sin(uTime * 0.13 + 1.7);
        gl_FragColor = vec4(uCol * panes * edge * fall * flick * 0.03, 1.0);
        #include <colorspace_fragment>
      }` });
  for (const y of [7.7, 6.1, 4.5]) {
    const Ln = 11, a = v3(-3.4, y, -4.85), b = v3(3.4, y, -4.85), c = b.clone().addScaledVector(SUN_DIR, Ln), d = a.clone().addScaledVector(SUN_DIR, Ln);
    const gm = new THREE.BufferGeometry(); gm.setAttribute('position', new THREE.Float32BufferAttribute([...a.toArray(), ...b.toArray(), ...c.toArray(), ...d.toArray()], 3));
    gm.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); gm.setIndex([0, 1, 2, 0, 2, 3]);
    const m = new THREE.Mesh(gm, rayMat); m.renderOrder = 5; scene.add(m);
  }
  // dust motes
  const N = 170, pos = new Float32Array(N * 3), seed = [];
  for (let i = 0; i < N; i++) { const s = Math.random(); const base = v3(-3.2 + Math.random() * 6.4, 2.0 + Math.random() * 6.0, -4.6).addScaledVector(SUN_DIR, s * 9);
    seed.push({ b: base, ph: Math.random() * 6.3, sp: 0.15 + Math.random() * 0.25, r: 0.15 + Math.random() * 0.35 }); pos.set(base.toArray(), i * 3); }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  life.dust = new THREE.Points(dg, new THREE.PointsMaterial({ map: softDot(32), size: 0.075, color: '#ffe6b8', transparent: true, opacity: 0.85, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
  life.dust.renderOrder = 6; scene.add(life.dust); life.dustV = seed;
  // candle glow, fairy-light glow
  life.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(64, 0.9), color: '#ffb257', transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
  life.halo.position.set(-2.95, 2.79, -1.85); life.halo.scale.setScalar(0.55); scene.add(life.halo);
  // steam from the mug
  life.mugTop = v3(-2.42, 2.67, -1.85); const steamTex = softDot(64, 0.7);
  for (let i = 0; i < 7; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, color: '#fffaf2', transparent: true, opacity: 0, depthWrite: false, depthTest: false })); s.userData.ph = i / 7; scene.add(s); life.steam.push(s); }
  // level meters on the mixer
  const ty = 2.38, mz = -2.3, cols = ['#7fd36a', '#7fd36a', '#7fd36a', '#e8c94e', '#e8c94e', '#ef6a4a'];
  for (const side of [-1, 1]) for (let i = 0; i < 6; i++) {
    const m = new THREE.MeshBasicMaterial({ color: cols[i] }); m.userData.on = new THREE.Color(cols[i]); m.userData.off = new THREE.Color(cols[i]).multiplyScalar(0.18);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.02, 0.05), m); b.position.set(side * 0.43, ty + 0.205, mz - 0.62 + i * 0.075); scene.add(b); life.leds.push({ m, i, side });
  }
}
const meter = [0, 0];
function animateLife(t, dt, kick) {
  U.uTime.value = t; woof.k.value = kick;
  if (life.clouds) life.clouds.offset.x += dt * 0.0035;
  if (life.dust) { const a = life.dust.geometry.attributes.position;
    life.dustV.forEach((s, i) => a.setXYZ(i, s.b.x + Math.sin(t * s.sp + s.ph) * s.r, s.b.y + Math.sin(t * s.sp * 0.7 + s.ph * 2) * s.r * 0.8 + Math.sin(t * 0.05 + s.ph) * 0.3, s.b.z + Math.cos(t * s.sp * 0.8 + s.ph) * s.r));
    a.needsUpdate = true; }
  const fl = 0.82 + 0.1 * Math.sin(t * 9.1) * Math.sin(t * 3.7 + 1) + 0.08 * Math.sin(t * 23.0 + Math.sin(t * 2));
  if (life.halo) { life.halo.material.opacity = 0.45 + 0.4 * fl; life.halo.scale.setScalar(0.45 + fl * 0.14); }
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
const SLEEVE_SPOT = () => v3(2.75, 2.99, -2.23);  // on the little 'now playing' stand at the end of the table
const SLEEVE_ROT = () => new THREE.Euler(-0.2, -0.3, 0, 'YXZ');
function standSleeve(rec, k) {
  const sl = makeSleeve(rec); sl.position.copy(SLEEVE_SPOT(k)); sl.rotation.copy(SLEEVE_ROT()); scene.add(sl); return sl;
}
// the new record floats in, slides out of its sleeve onto the free deck, then the crossfader moves over
async function swapTo(rec) {
  const k = 1 - active, d = decks[k]; if (!d) return;
  if (d.disc) { const old = d.disc; d.disc = null; await tween(420, p => { old.position.y = d.pos.y + 0.04 + p * 0.6; old.scale.setScalar(1 - p); }); scene.remove(old); }
  const sl = makeSleeve(rec); const from = v3(-2.2, 1.5, -0.8), hover = d.pos.clone().add(v3(0, 1.3, -0.25));
  sl.position.copy(from); scene.add(sl);
  await tween(1100, p => { sl.position.lerpVectors(from, hover, p); sl.position.y += Math.sin(p * Math.PI) * 0.8; sl.rotation.set(0, (1 - p) * 0.9, Math.sin(p * Math.PI) * 0.2); });
  const disc = makeDisc(rec); disc.position.copy(sl.position); disc.rotation.set(Math.PI / 2, 0, 0); scene.add(disc);
  await tween(600, p => { disc.position.x = sl.position.x + (k ? -1 : 1) * p * 0.95; disc.rotation.z = p * 2; });
  const p0 = disc.position.clone(), to = d.pos.clone().add(v3(0, 0.04, 0)), q0 = disc.quaternion.clone(), q1 = new THREE.Quaternion();
  const s0 = sl.position.clone(), sq0 = sl.quaternion.clone(), sTo = SLEEVE_SPOT(k), sq1 = new THREE.Quaternion().setFromEuler(SLEEVE_ROT());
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


/* ================= loop ================= */
const clock = new THREE.Clock();
function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05), t = performance.now() / 1000;
  for (let i = tweens.length - 1; i >= 0; i--) { const tw = tweens[i]; tw.t += dt * 1000; const p = Math.min(1, tw.t / tw.dur); tw.fn(tw.e(p)); if (p >= 1) { tweens.splice(i, 1); tw.res(); } }
  if (playing) beatPh = (beatPh + dt * bpm / 60) % 1;
  const kick = playing ? Math.pow(Math.max(0, Math.cos(beatPh * Math.PI * 2)), 10) : 0;
  decks.forEach(d => { const want = playing ? d.target : 0; d.speed += (want - d.speed) * Math.min(1, dt * 2.2); d.spin += d.speed * dt * 3.49; if (d.disc) d.disc.rotation.y = -d.spin; });
  if (!stillMat || !host.offsetParent) return;
  animateLife(t, dt, kick);
  renderer.clear(); renderer.render(sky, cam); renderer.render(stillScene, ortho); renderer.clearDepth(); renderer.render(scene, cam);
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
