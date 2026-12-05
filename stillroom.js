// Listening Room · a Cycles-rendered cartoon library (one master still) brought to life with light live layers.
// Built for weak TV GPUs: everything that does not change is plain HTML/CSS (the still, the sky, the clouds, the trees,
// the sun shafts) and runs on the browser's compositor; WebGL only draws the few small things that really move
// (records, sleeves, dust, steam, candle glow, meters) on a transparent canvas on top.
import * as THREE from 'three';
import { CSS3DRenderer, CSS3DObject } from 'three/addons/renderers/CSS3DRenderer.js';

const V = new URL(import.meta.url).searchParams.get('v') || '1';
const host = document.getElementById('room');
const loadEl = document.getElementById('roomLoad');
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

/* ================= stage: a fixed 16:9 frame that matches the Blender camera exactly ================= */
const css = document.createElement('style');
css.textContent = `
#lrStage{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);overflow:hidden;background:linear-gradient(#93c2e3,#dfeef4 70%,#f3efe6);contain:strict}
#lrStage>*{position:absolute;left:0;top:0;transform-origin:0 0;pointer-events:none}
#lrStage .q{will-change:transform}
#lrStage .clouds{overflow:hidden}
#lrStage .clouds>div{position:absolute;left:0;top:0;width:250%;height:100%;background-repeat:repeat-x;background-size:50% 100%;animation:lrDrift 420s linear infinite;will-change:transform}
@keyframes lrDrift{to{transform:translateX(-50%)}}
#lrStage .trees>img{width:100%;height:100%;transform-origin:50% 100%;animation:lrSway 7s ease-in-out infinite alternate;will-change:transform}
#lrStage .trees.b>img{animation-duration:9.5s;animation-delay:-3s}
@keyframes lrSway{from{transform:skewX(-.7deg) scaleY(1.004)}to{transform:skewX(.7deg)}}
#lrStage .ray{background:linear-gradient(to bottom,rgba(255,206,140,.13),rgba(255,206,140,.06) 45%,rgba(255,206,140,0));
  -webkit-mask-image:linear-gradient(to right,transparent,#000 14%,#000 86%,transparent);mask-image:linear-gradient(to right,transparent,#000 14%,#000 86%,transparent);
  animation:lrBreathe 11s ease-in-out infinite alternate;will-change:opacity}
#lrStage .ray.r2{animation-duration:14s;animation-delay:-5s}#lrStage .ray.r3{animation-duration:9s;animation-delay:-2s}
@keyframes lrBreathe{from{opacity:.55}to{opacity:1}}
#lrStage .still{width:100%;height:100%;object-fit:cover}
#lrStage .woof{border-radius:50%;background-repeat:no-repeat;will-change:transform}
#lrStage canvas{width:100%;height:100%}
html.nativevideo,html.nativevideo body,html.nativevideo #lrStage{background:transparent!important}
#lrStage .arms{width:100%;height:100%}
.lrSleeve{width:224px;height:224px;border-radius:5px;overflow:hidden;background:#2b2a28 center/cover no-repeat}
.lrSleeve .t{position:absolute;left:14px;bottom:16px;right:14px;font:700 17px/1.15 system-ui,sans-serif;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.4)}
.lrSleeve .t small{display:block;font-weight:500;font-size:11px;opacity:.85}
.lrSleeve img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
/* light of the room on the printed cover: warm window light from the top left, falloff, worn cardboard edges */
.lrSleeve .lit,.lrDisc .lab .lit{position:absolute;inset:0;pointer-events:none;border-radius:inherit;
  background:linear-gradient(128deg,rgba(255,236,205,.30) 0%,rgba(255,226,190,.10) 32%,rgba(255,200,150,0) 55%,rgba(70,35,15,.22) 100%),
             radial-gradient(120% 120% at 25% 15%,rgba(255,190,120,0) 55%,rgba(60,30,10,.20) 100%),rgba(255,196,140,.10);
  box-shadow:inset 0 0 0 1.5px rgba(255,236,210,.28),inset 0 0 14px rgba(60,30,12,.35)}
.lrShadow{width:300px;height:130px;border-radius:50%;background:radial-gradient(closest-side,rgba(55,28,12,.42),rgba(55,28,12,.18) 60%,rgba(55,28,12,0))}
.lrDisc{width:200px;height:200px;border-radius:50%;background:repeating-radial-gradient(circle,#161616 0 1.6px,#212121 1.6px 2.6px);box-shadow:0 0 0 1px #0c0c0c}
.lrDisc .lab{position:absolute;left:60px;top:60px;width:80px;height:80px;border-radius:50%;overflow:hidden;background:#ddd center/cover}
.lrDisc .lab img{width:100%;height:100%;object-fit:cover}
.lrDisc .lab:after{content:'';position:absolute;left:37px;top:37px;width:6px;height:6px;border-radius:50%;background:#111;z-index:2}
/* the shine on a spinning record stays put while the record turns underneath it */
.lrSheen{width:200px;height:200px;border-radius:50%;pointer-events:none;
  background:conic-gradient(from 300deg,rgba(255,240,220,0) 0deg,rgba(255,240,220,.16) 28deg,rgba(255,240,220,0) 62deg,rgba(255,240,220,0) 180deg,rgba(255,240,220,.10) 208deg,rgba(255,240,220,0) 242deg);
  -webkit-mask-image:radial-gradient(circle,transparent 39%,#000 41%);mask-image:radial-gradient(circle,transparent 39%,#000 41%)}`;
document.head.appendChild(css);
const stage = document.createElement('div'); stage.id = 'lrStage'; host.prepend(stage);
const el = (cls, tag = 'div') => { const e = document.createElement(tag); e.className = cls; stage.appendChild(e); return e; };
const cloudsEl = el('q clouds'); cloudsEl.appendChild(document.createElement('div'));
const cityEl = el('q city', 'img');
const treesEl = el('q trees'); treesEl.appendChild(document.createElement('img'));
const stillEl = el('still', 'img'); stillEl.decoding = 'async';
// the room as a seamless Cycles-rendered video loop: off by default, ↑ on the remote switches it on/off to test
let videoEl = null;
const LS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };
function setVideo(on) {
  LS('lr:video', on ? '1' : '0');
  if (on && !videoEl) {
    videoEl = document.createElement('video'); videoEl.className = 'still'; stillEl.after(videoEl);
    Object.assign(videoEl, { muted: true, loop: true, playsInline: true, autoplay: true, preload: 'auto' }); videoEl.setAttribute('muted', '');
    videoEl.style.opacity = 0; videoEl.style.transition = 'opacity .8s';
    videoEl.addEventListener('playing', () => { videoEl.style.opacity = 1; setTimeout(() => { if (videoEl) [cloudsEl, cityEl, treesEl].forEach(e => e.style.display = 'none'); }, 900); }, { once: true });
    videoEl.addEventListener('error', () => { videoEl && videoEl.remove(); videoEl = null; });
    videoEl.src = `lr_loop.mp4?v=${V}`; videoEl.play().catch(() => {});
  } else if (!on && videoEl) {
    [cloudsEl, cityEl, treesEl].forEach(e => e.style.display = ''); videoEl.pause(); videoEl.removeAttribute('src'); videoEl.load(); videoEl.remove(); videoEl = null;
  }
}
// TV app with a native video player underneath: when it's on screen, make the page see-through there
function nativeVideo(on) {
  document.documentElement.classList.toggle('nativevideo', on);
  [stillEl, cloudsEl, cityEl, treesEl].forEach(e => e.style.visibility = on ? 'hidden' : '');
}
let videoErr = false;
window.lrNativeVideo = (on) => { if (!on) videoErr = true; nativeVideo(on); };   // the app only calls this with false when the video fails
let poll = null;
function watchNative() {
  if (!window.LRNative) return; clearInterval(poll);
  poll = setInterval(() => { try { if (LRNative.videoPlaying()) { nativeVideo(true); clearInterval(poll); } } catch (e) { clearInterval(poll); } }, 300);
}

/* ================= rooms: the same DJ set in six rooms, ← / → on the remote ================= */
const ROOMS = [['bieb', 'Bibliotheek'], ['zolder', 'Zolderstudio'], ['platenzaak', 'Platenzaak'], ['kissa', 'Jazz kissa'], ['industrieel', 'Betonloft'], ['loft', 'Stadsloft bij nacht']]
  .filter(r => ['bieb', 'zolder', 'platenzaak', 'kissa', 'industrieel', 'loft'].includes(r[0]));   // rooms that are rendered so far
let room = (() => { const s = LS('lr:room'); return ROOMS.some(x => x[0] === s) ? s : 'bieb'; })();
const toastEl = document.createElement('div');
toastEl.style.cssText = 'position:fixed;left:50%;bottom:6vh;transform:translateX(-50%);z-index:40;padding:1.4vh 3vh;border-radius:4vh;background:rgba(248,239,229,.92);color:#3b2a20;font:700 3vh "Inter Tight",system-ui,sans-serif;box-shadow:0 1vh 3vh rgba(60,35,20,.25);opacity:0;transition:opacity .4s;pointer-events:none';
document.body.appendChild(toastEl);
function toast(txt) { toastEl.textContent = txt; toastEl.style.opacity = 1; clearTimeout(toast.t); toast.t = setTimeout(() => toastEl.style.opacity = 0, 2200); }
const sfx = () => room === 'bieb' ? '' : '_' + room;
const asset = (k) => `${k}${sfx()}.${k === 'lr_still' ? 'webp' : k === 'lr_arms' ? 'png' : 'mp4'}?v=${V}`;
function outside(on) { [cloudsEl, cityEl, treesEl, ...rayEls].forEach(e => e.style.display = on ? '' : 'none'); }
function applyRoom(first) {
  const src = asset('lr_still');
  woofEls.forEach(e => { e.style.backgroundImage = `url(${src})`; });
  armsEl.src = asset('lr_arms');
  if (first) { stillEl.src = src; outside(room === 'bieb'); }
  else {   // crossfade to the new room
    const nx = stillEl.cloneNode(); nx.style.opacity = 0; nx.style.transition = 'opacity .9s'; nx.style.visibility = '';
    nx.onload = () => { stillEl.after(nx); if (room === 'bieb') outside(true); requestAnimationFrame(() => nx.style.opacity = 1);
      setTimeout(() => { outside(room === 'bieb'); stillEl.src = src; setTimeout(() => nx.remove(), 150); }, 950); };
    nx.src = src;
  }
  if (window.LRNative) {
    videoErr = false; if (!first) nativeVideo(false);
    if (LRNative.setVideo) { try { LRNative.setVideo(asset('lr_loop')); } catch (e) {} watchNative(); }
    else if (room === 'bieb') watchNative();   // older TV app: always plays the library video by itself
    else if (!first) toast('Installeer de nieuwste TV-app voor de video van deze kamer');
  }
}
function stepRoom(d) {
  const i = ROOMS.findIndex(x => x[0] === room); room = ROOMS[(i + d + ROOMS.length) % ROOMS.length][0];
  LS('lr:room', room); applyRoom(false); toast(ROOMS.find(x => x[0] === room)[1]);
}
addEventListener('keydown', e => { if (!live || document.querySelector('#pair.on, #phone.on')) return; if (e.key === 'ArrowRight') { stepRoom(1); e.preventDefault(); } if (e.key === 'ArrowLeft') { stepRoom(-1); e.preventDefault(); } });
// ↓ on the remote: a small meter that shows how smooth the TV runs
const meterEl = document.createElement('div');
meterEl.style.cssText = 'position:fixed;right:2vw;top:2vh;z-index:50;padding:1vh 1.4vh;border-radius:1vh;background:rgba(20,14,10,.72);color:#fff;font:600 2.2vh/1.35 system-ui,sans-serif;display:none;white-space:pre';
document.body.appendChild(meterEl);
const perf = { frames: 0, t0: performance.now(), vDrop0: 0, vTot0: 0 };
function meterTick(now) {
  perf.frames++; if (meterEl.style.display === 'none' || now - perf.t0 < 1000) return;
  const fps = perf.frames * 1000 / (now - perf.t0); perf.frames = 0; perf.t0 = now;
  let vid = window.LRNative ? (document.documentElement.classList.contains('nativevideo') ? 'eigen TV-speler' : !LRNative.setVideo ? 'TV-app te oud, installeer opnieuw' : videoErr ? 'fout bij laden' : 'TV-speler start…') : 'uit';
  if (videoEl && videoEl.getVideoPlaybackQuality) { const q = videoEl.getVideoPlaybackQuality(); const tot = q.totalVideoFrames - perf.vTot0, drop = q.droppedVideoFrames - perf.vDrop0; perf.vTot0 = q.totalVideoFrames; perf.vDrop0 = q.droppedVideoFrames; vid = `${tot} beelden/s, ${drop} overgeslagen`; }
  meterEl.textContent = `Animatie: ${fps.toFixed(0)} fps\nVideo: ${vid}\nResolutie live laag: ${Math.round(gov.scale * 100)}%`;
}
addEventListener('keydown', e => {
  if (e.key === 'ArrowDown') { meterEl.style.display = meterEl.style.display === 'none' ? 'block' : 'none'; perf.frames = 0; perf.t0 = performance.now(); e.preventDefault(); }
});
const rayEls = [el('q ray'), el('q ray r2'), el('q ray r3')];
const woofEls = [el('woof'), el('woof')];

const TV = document.documentElement.classList.contains('tv') || /ListeningRoomTV/.test(navigator.userAgent);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', alpha: true, premultipliedAlpha: true });
renderer.setPixelRatio(1); renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping; renderer.setClearColor(0x000000, 0);
stage.appendChild(renderer.domElement);
// records and sleeves are real HTML elements in 3D (covers load like normal images: no CORS trouble, crisp, compositor-smooth)
const css3d = new CSS3DRenderer(); stage.appendChild(css3d.domElement);
const css3dScene = new THREE.Scene();
const armsEl = el('arms', 'img');   // the tonearms, cut out of the render, stay on top of the records
const css3dTop = new CSS3DRenderer(); stage.appendChild(css3dTop.domElement);   // sleeves fly above the tonearms
const css3dTopScene = new THREE.Scene();
const ASPECT = 16 / 9, HFOV = 50;
const cam = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(HFOV / 2)) / ASPECT)), ASPECT, 0.1, 200);
cam.position.set(0, 7.6, 6.6); cam.lookAt(0, 2.7, -2.4); cam.updateMatrixWorld();   // looking down onto the decks
let SW = 0, SH = 0;
const gov = { scale: 1, ema: 16.7, bad: 0, good: 0 };
const toScreen = p => { const q = p.clone().project(cam); return [(q.x + 1) / 2 * SW, (1 - q.y) / 2 * SH]; };
// CSS matrix3d that maps a w×h element onto four projected screen points (TL, TR, BR, BL)
function fitQuad(e, w, h, P) {
  const A = [], B = [], src = [[0, 0], [w, 0], [w, h], [0, h]];
  for (let i = 0; i < 4; i++) { const [x, y] = src[i], [X, Y] = P[i];
    A.push([x, y, 1, 0, 0, 0, -x * X, -y * X]); B.push(X); A.push([0, 0, 0, x, y, 1, -x * Y, -y * Y]); B.push(Y); }
  for (let c = 0; c < 8; c++) { let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [B[c], B[p]] = [B[p], B[c]];
    for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; B[r] -= f * B[c]; } }
  const [a, b, c, d, e2, f, g, hh] = B.map((v, i) => v / A[i][i]);
  e.style.width = w + 'px'; e.style.height = h + 'px';
  e.style.transform = `matrix3d(${a},${d},0,${g},${b},${e2},0,${hh},0,0,1,0,${c},${f},0,1)`;
}
const planeQuad = (cx, cy, z, w, h) => [v3(cx - w / 2, cy + h / 2, z), v3(cx + w / 2, cy + h / 2, z), v3(cx + w / 2, cy - h / 2, z), v3(cx - w / 2, cy - h / 2, z)].map(toScreen);
const SUN_DIR = v3(0.25, -0.42, 1.0).normalize();
const woofPx = [];
function layout() {
  fitQuad(cloudsEl, 1600, 400, planeQuad(0, 8.0, -9.0, 16, 4));
  fitQuad(cityEl, 1250, 860, planeQuad(0, 4.4, -8.6, 12.5, 8.6));
  fitQuad(treesEl, 1200, 830, planeQuad(0, 4.3, -7.6, 12, 8.3));
  [7.7, 6.1, 4.5].forEach((y, i) => { const Ln = 11, a = v3(-3.4, y, -4.85), b = v3(3.4, y, -4.85);
    fitQuad(rayEls[i], 680, 1100, [a, b, b.clone().addScaledVector(SUN_DIR, Ln), a.clone().addScaledVector(SUN_DIR, Ln)].map(toScreen)); });
  // the woofers: small round crops of the still that pump on the beat
  woofPx.length = 0;
  for (const [i, x] of [[0, -4.25], [1, 4.25]]) {
    const [cx, cy] = toScreen(v3(x, 1.6, -1.33)), [rx] = toScreen(v3(x + 0.47, 1.6, -1.33)), [, ry] = toScreen(v3(x, 1.6 + 0.47, -1.33));
    const r = Math.abs(rx - cx), q = Math.abs(cy - ry), e = woofEls[i];
    Object.assign(e.style, { left: (cx - r) + 'px', top: (cy - q) + 'px', width: 2 * r + 'px', height: 2 * q + 'px', backgroundSize: `${SW}px ${SH}px`, backgroundPosition: `${-(cx - r)}px ${-(cy - q)}px`, transformOrigin: '50% 50%' });
    woofPx.push(e);
  }
}
function resize() {
  const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
  let cw = w, ch = w / ASPECT; if (ch < h) { ch = h; cw = h * ASPECT; }          // cover the screen
  SW = cw; SH = ch; stage.style.width = cw + 'px'; stage.style.height = ch + 'px';
  const px = Math.min(1920 / cw, 2, devicePixelRatio || 1) * gov.scale;          // never more than the 1080p master; lower if the device struggles
  renderer.setSize(Math.round(cw * px), Math.round(ch * px), false); css3d.setSize(cw, ch); css3dTop.setSize(cw, ch);
  layout();
}
new ResizeObserver(resize).observe(host);

const scene = new THREE.Scene();                 // live layer in front of the still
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


/* ================= the still and the outside, as plain images ================= */
const TL = new THREE.TextureLoader();
const imgReady = (e, src) => new Promise(res => { e.onload = res; e.onerror = res; e.src = src; });
let live = false;
const ready = Promise.all([
  imgReady(stillEl, asset('lr_still')), imgReady(armsEl, asset('lr_arms')), imgReady(cityEl, `lr_city.png?v=${V}`), imgReady(treesEl.firstChild, `lr_trees.png?v=${V}`),
]).then(() => {
  cloudsEl.firstChild.style.backgroundImage = `url(lr_clouds.png?v=${V})`;
  applyRoom(true);
  LS('lr:video', '0');   // photo mode only
  resize(); buildDecks(); buildLife(); live = true; setReady(); loadEl && loadEl.remove();
});

/* ================= decks, records, sleeves ================= */
const decks = []; let xfader = null, xf0 = 0;
const PX = 0.005;   // 1 css px = 0.005 world units
function coverInto(box, rec) {
  box.style.background = `linear-gradient(135deg, ${rec.c1 || '#c9714b'}, ${rec.c2 || '#2b2a28'})`;
  if (rec.cover) { const im = new Image(); im.decoding = 'async'; im.onerror = () => im.remove(); im.src = rec.cover; box.appendChild(im); }
  const lit = document.createElement('div'); lit.className = 'lit'; box.appendChild(lit);
}
function flatCss(cls, w, pos, rotY = 0) {
  const e = document.createElement('div'); e.className = cls; const o = new CSS3DObject(e);
  o.scale.setScalar(PX); o.position.copy(pos); o.rotation.set(-Math.PI / 2, 0, rotY); css3dScene.add(o); return o;
}
function makeDisc(rec) {
  const e = document.createElement('div'); e.className = 'lrDisc';
  const lab = document.createElement('div'); lab.className = 'lab'; coverInto(lab, rec); e.appendChild(lab);
  const o = new CSS3DObject(e); o.scale.setScalar(PX); o.userData.rec = rec; o.userData.spin = 0; css3dScene.add(o); return o;
}
function makeSleeve(rec) {
  const e = document.createElement('div'); e.className = 'lrSleeve';
  const t = document.createElement('div'); t.className = 't'; t.innerHTML = `${esc(rec.title || '')}<small>${esc(rec.artist || '')}</small>`; e.appendChild(t);
  coverInto(e, rec);
  const o = new CSS3DObject(e); o.scale.setScalar(PX); o.userData.rec = rec; css3dTopScene.add(o); return o;
}
const esc = x => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const FLAT = new THREE.Euler(-Math.PI / 2, 0, 0);
function buildDecks() {
  // the platters are part of the rendered still; records ride on top of them in the live layer
  for (const x of [-1.42, 1.18]) decks.push({ pos: v3(x, 2.605, -2.35), disc: null, spin: 0, speed: 0, target: 0 });
  decks.forEach(d => { d.sheen = flatCss('lrSheen', 200, d.pos.clone().add(v3(0, 0.05, 0))); d.sheen.visible = false; });
  flatCss('lrShadow', 300, v3(2.72, 2.425, -2.12), 0.3);   // soft contact shadow of the sleeve on its stand
  xfader = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.08), L('#d9d6cf')); xfader.position.set(0, 2.6, -1.83); scene.add(xfader); xf0 = 0;
}
function putDisc(k, rec) {
  const d = decks[k]; if (!d) return; if (d.disc) css3dScene.remove(d.disc);
  d.disc = makeDisc(rec); d.disc.position.copy(d.pos).add(v3(0, 0.035, 0)); d.sheen.visible = true;
}



/* ================= living bits ================= */
const life = { clouds: null, dust: null, dustV: null, steam: [], leds: [], halo: null };
function softDot(size = 64, a = 1) { return tex(canvas(size, size, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(0.4, `rgba(255,255,255,${a * 0.45})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); })); }
function buildLife() {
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
  // level meters in the mixer's meter wells: small glowing segments, green at the front rising to red at the back
  const cols = ['#5fd06a', '#5fd06a', '#5fd06a', '#5fd06a', '#d8c84a', '#d8c84a', '#e9663f', '#e9663f'];
  const segG = new THREE.PlaneGeometry(0.042, 0.026); segG.rotateX(-Math.PI / 2);
  for (const side of [-1, 1]) for (let i = 0; i < cols.length; i++) {
    const m = new THREE.MeshBasicMaterial({ color: cols[i], transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false });
    const b = new THREE.Mesh(segG, m); b.position.set(side * 0.43, 2.5895, -2.43 - i * 0.052); scene.add(b); life.leds.push({ m, i, side });
  }
}
const meter = [0, 0];
function animateLife(t, dt, kick) {
  U.uTime.value = t;
  const ws = `scale(${(1 + kick * 0.045).toFixed(3)})`; if (ws !== animateLife.ws) { animateLife.ws = ws; for (const e of woofPx) e.style.transform = ws; }
  if (life.dust) { const a = life.dust.geometry.attributes.position;
    life.dustV.forEach((s, i) => a.setXYZ(i, s.b.x + Math.sin(t * s.sp + s.ph) * s.r, s.b.y + Math.sin(t * s.sp * 0.7 + s.ph * 2) * s.r * 0.8 + Math.sin(t * 0.05 + s.ph) * 0.3, s.b.z + Math.cos(t * s.sp * 0.8 + s.ph) * s.r));
    a.needsUpdate = true; }
  const fl = 0.82 + 0.1 * Math.sin(t * 9.1) * Math.sin(t * 3.7 + 1) + 0.08 * Math.sin(t * 23.0 + Math.sin(t * 2));
  if (life.halo) { life.halo.material.opacity = 0.45 + 0.4 * fl; life.halo.scale.setScalar(0.45 + fl * 0.14); }
  life.steam.forEach(s => { const p = (t * 0.22 + s.userData.ph) % 1; s.position.set(life.mugTop.x + Math.sin(p * 6 + s.userData.ph * 9) * 0.07 * p, life.mugTop.y + p * 0.75, life.mugTop.z + Math.cos(p * 5) * 0.03);
    s.material.opacity = Math.sin(p * Math.PI) * 0.28; s.scale.setScalar(0.12 + p * 0.3); });
  for (let k = 0; k < 2; k++) { const want = playing ? (0.35 + 0.55 * kick + 0.15 * Math.abs(Math.sin(t * (5.3 + k) + k))) : 0; meter[k] += (want - meter[k]) * Math.min(1, dt * (want > meter[k] ? 18 : 5)); }
  life.leds.forEach(l => { const v = meter[l.side < 0 ? 0 : 1] * 8; l.m.opacity = v > l.i + 0.5 ? 0.95 : 0.08; });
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
  const sl = makeSleeve(rec); sl.position.copy(SLEEVE_SPOT(k)); sl.rotation.copy(SLEEVE_ROT()); return sl;
}
// the new record floats in, slides out of its sleeve onto the free deck, then the crossfader moves over
async function swapTo(rec) {
  const k = 1 - active, d = decks[k]; if (!d) return;
  if (d.disc) { const old = d.disc; d.disc = null; d.sheen.visible = false; const y0 = old.position.y;
    await tween(420, p => { old.position.y = y0 + p * 0.6; old.scale.setScalar(PX * (1 - p * 0.9)); old.element.style.opacity = 1 - p; }); css3dScene.remove(old); }
  // 1. the sleeve rises out of the crate and floats over the free deck, facing you
  const sl = makeSleeve(rec); const from = v3(-2.2, 1.5, -0.8), hover = d.pos.clone().add(v3(0, 1.25, 0.15));
  sl.position.copy(from); sl.element.style.opacity = 0;
  await tween(1100, p => { sl.position.lerpVectors(from, hover, p); sl.position.y += Math.sin(p * Math.PI) * 0.7; sl.rotation.set(0, (1 - p) * 0.9, Math.sin(p * Math.PI) * 0.15); sl.element.style.opacity = Math.min(1, p * 4); });
  // 2. the record slides out sideways from behind the sleeve's front
  const disc = makeDisc(rec); disc.position.copy(sl.position).add(v3(0, 0, -0.012)); disc.rotation.set(0, 0, 0);
  const dir = k ? -1 : 1, dx0 = disc.position.x;
  await tween(700, p => { disc.position.x = dx0 + dir * p * 1.02; disc.rotation.z = -dir * p * 1.4; });
  // 3. record lays down on the platter, sleeve goes to the stand, the old sleeve fades
  const p0 = disc.position.clone(), to = d.pos.clone().add(v3(0, 0.035, 0)), q0 = disc.quaternion.clone(), q1 = new THREE.Quaternion().setFromEuler(FLAT);
  const s0 = sl.position.clone(), sq0 = sl.quaternion.clone(), sTo = SLEEVE_SPOT(k), sq1 = new THREE.Quaternion().setFromEuler(SLEEVE_ROT());
  const old = standing;
  await tween(950, p => { disc.position.lerpVectors(p0, to, p); disc.position.y += Math.sin(p * Math.PI) * 0.25; disc.quaternion.slerpQuaternions(q0, q1, p);
    sl.position.lerpVectors(s0, sTo, p); sl.position.y += Math.sin(p * Math.PI) * 0.35; sl.quaternion.slerpQuaternions(sq0, sq1, p);
    if (old) old.element.style.opacity = 1 - p; });
  if (old) css3dTopScene.remove(old); standing = sl; disc.userData.spin = 0; d.disc = disc; d.sheen.visible = true;
  // crossfade
  const x0 = xfader ? xfader.position.x : 0, x1 = xf0 + (k ? 0.22 : -0.22);
  d.target = 1;
  await tween(2200, p => { if (xfader) xfader.position.x = lerp(x0, x1, p); if (decks[active]) decks[active].target = 1 - p; });
  active = k;
}


/* ================= loop ================= */
const clock = new THREE.Clock();
let odd = false;
function loop() {
  requestAnimationFrame(loop); meterTick(performance.now());
  const dt = Math.min(clock.getDelta(), 0.08), t = performance.now() / 1000;
  for (let i = tweens.length - 1; i >= 0; i--) { const tw = tweens[i]; tw.t += dt * 1000; const p = Math.min(1, tw.t / tw.dur); tw.fn(tw.e(p)); if (p >= 1) { tweens.splice(i, 1); tw.res(); } }
  if (playing) beatPh = (beatPh + dt * bpm / 60) % 1;
  const kick = playing ? Math.pow(Math.max(0, Math.cos(beatPh * Math.PI * 2)), 10) : 0;
  decks.forEach(d => { const want = playing ? d.target : 0; d.speed += (want - d.speed) * Math.min(1, dt * 2.2); d.spin += d.speed * dt * 3.49; if (d.disc) d.disc.rotation.set(-Math.PI / 2, 0, -d.spin); });
  if (!live || !host.offsetParent) return;
  // quality governor: if frames take too long, draw the live layer at a lower resolution (and thin out the dust)
  gov.ema += (dt * 1000 - gov.ema) * 0.05;
  if (gov.ema > 21) { if (++gov.bad > 120 && gov.scale > 0.5 && !tweens.length) { gov.scale = Math.max(0.5, gov.scale - 0.17); gov.bad = 0; resize(); if (life.dust) life.dust.geometry.setDrawRange(0, Math.round(170 * (0.4 + gov.scale * 0.6))); } } else gov.bad = 0;
  animateLife(t, dt, kick);
  renderer.render(scene, cam); css3d.render(css3dScene, cam); css3dTop.render(css3dTopScene, cam);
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
