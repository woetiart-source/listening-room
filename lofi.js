// Listening Room · lofi DJ: a painted room brought to life with a few layers (no 3D, so it stays smooth on a TV)
const V = new URL(import.meta.url).searchParams.get('v') || '1';
const host = document.getElementById('room'), loadEl = document.getElementById('roomLoad');
const W = 2720, H = 1536;                       // painting size; everything below is in painting pixels
const SCENE = { mixX: 1350, top: 300, k: 0.47, walkK: 0.836,
  sleeve: [500, 888, 1142, 1478],                // blank sleeve in the "show" sprite (sprite px)
  labels: [[956, 1064], [1684, 1064]],           // record labels on the two decks
  woofers: [[424, 976, 122], [2296, 976, 128]],
  candles: [[1905, 958, 70], [2540, 618, 46]] };
let bulbs = [];

/* ================= stage ================= */
host.insertAdjacentHTML("beforeend", `<div id="stage" style="position:absolute;left:0;top:0;width:${W}px;height:${H}px;transform-origin:0 0">
  <img id="bgImg" src="room.jpg?v=${V}" style="position:absolute;left:0;top:0;width:${W}px;height:${H}px">
  <div id="dj" style="position:absolute;left:0;top:0;will-change:transform">
    <img id="djCover" style="position:absolute;display:none;object-fit:cover">
    <img id="djImg" style="position:absolute;left:0;top:0;width:1760px;height:2352px">
  </div>
  <img id="fgImg" src="fg.webp?v=${V}" style="position:absolute;left:0;top:0;width:${W}px;height:${H}px;pointer-events:none">
  <canvas id="fx" style="position:absolute;left:0;top:0;width:${W}px;height:${H}px;pointer-events:none"></canvas>
</div>`);
const stage = document.getElementById('stage'), djEl = document.getElementById('dj'), djImg = document.getElementById('djImg'), djCover = document.getElementById('djCover');
const fx = document.getElementById('fx'), ctx = fx.getContext('2d'), bgImg = document.getElementById('bgImg');
let scale = 1, offX = 0, offY = 0;
function fit() {
  const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
  scale = Math.max(w / W, h / H); offX = (w - W * scale) / 2; offY = (h - H * scale) / 2;
  const q = Math.min(1, 1920 / W * Math.min(devicePixelRatio || 1, 2) * (w / 1920));  // fx canvas ~ screen resolution
  fx.width = Math.round(W * Math.max(q, 0.4)); fx.height = Math.round(H * Math.max(q, 0.4));
}
new ResizeObserver(fit).observe(host); fit();

/* ================= assets ================= */
const SPR = {}; const load = src => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
const ready = Promise.all([
  ...['mix', 'cue', 'show', 'walk'].map(n => load(`dj_${n}.webp?v=${V}`).then(i => SPR[n] = i)),
  fetch(`scene.json?v=${V}`).then(r => r.json()).then(j => bulbs = (j.bulbs || []).map(b => ({ x: b[0], y: b[1], ph: Math.random() * 6, sp: 0.8 + Math.random() * 1.6 }))).catch(() => {}),
  new Promise(r => bgImg.complete ? r() : bgImg.onload = r)
]).then(() => { loadEl && loadEl.remove(); setPose('mix'); });

/* ================= DJ ================= */
const dj = { pose: 'mix', x: SCENE.mixX, y: 0, flip: 1, bob: 0, squash: 0, walking: false };
function setPose(p) {
  dj.pose = p; djImg.src = SPR[p] ? SPR[p].src : '';
  djCover.style.display = p === 'show' && heldRec ? 'block' : 'none'; dj.squash = 1;
}
function placeDJ(t) {
  const walk = dj.pose === 'walk', k = walk ? SCENE.walkK : SCENE.k, sw = 1760 * k;
  const headTop = SCENE.top + 54 * SCENE.k, top = walk ? headTop - 93 * k : SCENE.top;
  const sq = dj.squash > 0 ? 1 - Math.sin((1 - dj.squash) * Math.PI) * 0.025 : 1;
  djEl.style.transform = `translate(${dj.x - sw / 2}px,${top + dj.y + dj.bob}px) scale(${k * dj.flip},${k * sq})` + (dj.flip < 0 ? ` translateX(-1760px)` : '');
  djEl.style.transformOrigin = '0 0';
}
let heldRec = null;
function holdCover(rec) {
  heldRec = rec; if (!rec) return;
  const [x0, y0, x1, y1] = SCENE.sleeve; Object.assign(djCover.style, { left: x0 + 'px', top: y0 + 'px', width: (x1 - x0) + 'px', height: (y1 - y0) + 'px' });
  djCover.style.transform = 'rotate(-1.7deg)'; djCover.src = rec.cover || '';
}

/* ================= animation helpers ================= */
const tw = []; let speed = 1;
const ease = p => p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
const tween = (ms, fn, e = ease) => new Promise(res => tw.push({ t: 0, ms, fn, e, res }));
const wait = ms => tween(ms, () => {});
async function walkTo(x, ms) { const x0 = dj.x; dj.walking = true; await tween(ms, p => { dj.x = x0 + (x - x0) * p; }, p => p); dj.walking = false; }

/* ================= decks + set logic ================= */
const decks = [{ rec: null, ang: 0, spd: 0, target: 0, img: null }, { rec: null, ang: 0, spd: 0, target: 0, img: null }];
let playing = false, bpm = 118, beat = 0, active = 0, cur = null, nextRec = null, stage_ = 'idle', busy = false, pendingSwitch = false;
function setDeck(k, rec) { const d = decks[k]; d.rec = rec; d.img = null; if (rec && rec.cover) load(rec.cover).then(i => { if (d.rec === rec) d.img = i; }); }
const SPOTS = ['right', 'left', 'under', 'speakerR', 'speakerL'];
let order = [];
const nextSpot = () => { if (!order.length) order = [...SPOTS].sort(() => Math.random() - 0.5); return order.shift(); };
async function fetchRecord(rec) {
  busy = true; stage_ = 'fetch'; const spot = nextSpot(), fast = () => speed;
  if (spot === 'under') {
    setPose('mix'); await tween(450, p => { dj.y = p * 760; });
    await wait(1800); holdCover(rec); setPose('show'); await tween(520, p => { dj.y = 760 * (1 - p); });
  } else {
    const right = spot === 'right' || spot === 'speakerR', far = spot.startsWith('speaker') ? (right ? 2380 : 330) : (right ? 3500 : -800);
    setPose('walk'); dj.flip = right ? 1 : -1; await walkTo(far, Math.abs(far - dj.x) / 520 * 1000);
    await wait(spot.startsWith('speaker') ? 1600 : 2400);
    holdCover(rec); dj.flip = right ? -1 : 1; await walkTo(SCENE.mixX, Math.abs(far - SCENE.mixX) / 520 * 1000);
    dj.flip = 1; setPose('show');
  }
  await wait(2600);                                   // shows the record to the camera
  setPose('mix'); holdCover(null); setDeck(1 - active, rec); await wait(900);
  setPose('cue'); stage_ = 'cue'; await wait(3800);     // listens on the headphones
  setPose('mix'); busy = false; stage_ = 'ready';
  if (pendingSwitch) { pendingSwitch = false; switchDecks(); }
}
function switchDecks() { const k = 1 - active; decks[k].target = 1; decks[active].target = 0; active = k; stage_ = 'groove'; setPose('cue'); setTimeout(() => { if (!busy) setPose('mix'); }, 2500); }
// little idle variations while a song plays: now and then a listen on the headphones
let idleT = 0;
function idle(dt) { if (busy || !playing) return; idleT += dt; if (idleT > 14 + Math.random() * 10) { idleT = 0; setPose('cue'); setTimeout(() => { if (!busy) setPose('mix'); }, 3000); } }

/* ================= effects ================= */
const dust = Array.from({ length: 70 }, () => ({ x: 700 + Math.random() * 1700, y: Math.random() * 1300, r: 1.5 + Math.random() * 3.5, vx: -4 - Math.random() * 8, vy: 3 + Math.random() * 6, ph: Math.random() * 6 }));
function draw(t, dt) {
  const s = fx.width / W; ctx.setTransform(s, 0, 0, s, 0, 0); ctx.clearRect(0, 0, W, H);
  const kick = playing ? Math.pow(Math.max(0, Math.cos(beat * Math.PI * 2)), 8) : 0;
  // speakers: the woofer cones push on the beat
  SCENE.woofers.forEach(([cx, cy, r]) => { if (!kick) return; const z = 1 + kick * 0.045; ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r * z, 0, 7); ctx.clip(); ctx.drawImage(bgImg, cx - r, cy - r, 2 * r, 2 * r, cx - r * z, cy - r * z, 2 * r * z, 2 * r * z); ctx.restore(); });
  // records: the cover spins on the label
  decks.forEach((d, i) => {
    d.spd += (((playing ? d.target : 0)) - d.spd) * Math.min(1, dt * 2); d.ang += d.spd * dt * 3.49;
    if (!d.rec) return; const [cx, cy] = SCENE.labels[i];
    ctx.save(); ctx.translate(cx, cy); ctx.scale(1, 0.23); ctx.rotate(d.ang); ctx.beginPath(); ctx.arc(0, 0, 64, 0, 7); ctx.clip();
    if (d.img) ctx.drawImage(d.img, -64, -64, 128, 128); else { ctx.fillStyle = d.rec.c1 || '#c9714b'; ctx.fillRect(-64, -64, 128, 128); }
    ctx.fillStyle = '#1a1714'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, 7); ctx.fill(); ctx.restore();
  });
  ctx.globalCompositeOperation = 'lighter';
  // sun rays from the window
  const breathe = 0.5 + 0.5 * Math.sin(t * 0.25);
  [[1650, 0.05], [1820, 0.04], [2000, 0.035]].forEach(([x, a], i) => {
    const g = ctx.createLinearGradient(x, 0, x - 900, 1400); g.addColorStop(0, `rgba(255,214,150,${a * (0.7 + 0.3 * Math.sin(t * 0.3 + i))})`); g.addColorStop(1, 'rgba(255,214,150,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 140, 0); ctx.lineTo(x - 760 + 140, 1400); ctx.lineTo(x - 900, 1400); ctx.fill();
  });
  // dust in the light
  dust.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.ph += dt; if (p.y > 1350 || p.x < 500) { p.x = 900 + Math.random() * 1600; p.y = -10; }
    const a = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(p.ph * 1.7)) * (0.6 + 0.4 * breathe); ctx.fillStyle = `rgba(255,230,180,${a})`; ctx.beginPath(); ctx.arc(p.x + Math.sin(p.ph) * 6, p.y, p.r, 0, 7); ctx.fill(); });
  // fairy lights twinkle, candles flicker
  bulbs.forEach(b => { const a = 0.25 + 0.3 * (0.5 + 0.5 * Math.sin(t * b.sp + b.ph)); const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, 34); g.addColorStop(0, `rgba(255,210,140,${a})`); g.addColorStop(1, 'rgba(255,180,90,0)'); ctx.fillStyle = g; ctx.fillRect(b.x - 34, b.y - 34, 68, 68); });
  SCENE.candles.forEach(([x, y, r], i) => { const f = 0.3 + 0.12 * Math.sin(t * 9 + i) + 0.08 * Math.sin(t * 23 + i * 2); const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2); g.addColorStop(0, `rgba(255,190,100,${f})`); g.addColorStop(1, 'rgba(255,150,60,0)'); ctx.fillStyle = g; ctx.fillRect(x - r * 2, y - r * 2, r * 4, r * 4); });
  ctx.globalCompositeOperation = 'source-over';
}

/* ================= loop ================= */
let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const rdt = Math.min(0.05, (now - last) / 1000); last = now; const dt = rdt * speed, t = now / 1000;
  for (let i = tw.length - 1; i >= 0; i--) { const w = tw[i]; w.t += dt * 1000; const p = Math.min(1, w.t / w.ms); w.fn(w.e(p)); if (p >= 1) { tw.splice(i, 1); w.res(); } }
  if (playing) beat = (beat + rdt * bpm / 60) % 1;
  dj.bob = dj.walking ? -Math.abs(Math.sin(t * Math.PI * 1.7)) * 16 : playing ? Math.pow(Math.abs(Math.sin(beat * Math.PI)), 2) * 9 : Math.sin(t * 1.2) * 2;
  if (dj.squash > 0) dj.squash = Math.max(0, dj.squash - rdt * 4);
  idle(rdt);
  if (!host.offsetParent) return;
  // a slow, living camera: gentle drift and zoom like a phone on a tripod
  const z = 1.02 + Math.sin(t * 0.05) * 0.015, px = Math.sin(t * 0.037) * 14, py = Math.sin(t * 0.029) * 8;
  stage.style.transform = `translate(${offX - (z - 1) * W * scale / 2 + px}px,${offY - (z - 1) * H * scale / 2 + py}px) scale(${scale * z})`;
  placeDJ(t); draw(t, rdt);
}
requestAnimationFrame(loop);

/* ================= API for the page ================= */
const hash = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const api = {
  ready,
  async nowPlaying(rec, isPlaying) {
    await ready; playing = !!isPlaying; if (!rec) { playing = false; return; }
    if (cur && rec.id === cur.id) return;
    const first = !cur; cur = rec; bpm = 112 + hash(rec.id) % 16;
    if (first) { setDeck(active, rec); decks[active].target = 1; stage_ = 'groove'; return; }
    if (nextRec && nextRec.id === rec.id) { speed = 1; if (stage_ === 'ready') switchDecks(); else { pendingSwitch = true; speed = 1.8; } return; }
    // a song nobody saw coming (a skip): grab something quickly
    nextRec = rec; pendingSwitch = true; speed = 1.8; if (!busy) fetchRecord(rec).then(() => speed = 1);
  },
  setPlaying(on) { playing = !!on; },
  prepareNext(rec) { if (!rec || busy || stage_ === 'ready' || (nextRec && nextRec.id === rec.id)) return; nextRec = rec; pendingSwitch = false; speed = 1; fetchRecord(rec); }
};
window.Room = api;
window.dispatchEvent(new Event('roomready'));
