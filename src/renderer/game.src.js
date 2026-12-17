import * as THREE from 'three';

// ---------- constants ----------
const ROUND_SEC = 60;
const RESULT_SEC = 10;
const IDLE_SEC = 45;          // pause / countdown idle -> title (store demo safety)
const TARGET_COUNT = 3;
const RADIUS = 0.40;
const WALL_Z = -9.5;
const COLS = [-2.8, -1.4, 0, 1.4, 2.8];
const ROWS = [1.25, 2.45, 3.65];
// VALORANT sensitivity: 0.07 degrees of rotation per mouse count at sens 1.00
const VAL_DEG_PER_COUNT = 0.07;
const SENS_MIN = 0.05, SENS_MAX = 2.0, SENS_STEP = 0.01, SENS_DEFAULT = 0.40;
const HIT_SCORE = 100;
const HS_KEY = 'aimdemo.highscores.v1';
const SENS_KEY = 'aimdemo.sens.v2';   // v2 = VALORANT scale
const SENS_KEY_OLD = 'aimdemo.sens.v1';

const params = new URLSearchParams(location.search);
const TEST = params.get('test') === '1';
let mouseActive = false;   // mouse look available (pointer lock, or test mode)
const ROUND = TEST && params.get('round') ? Math.max(1, +params.get('round')) : ROUND_SEC;

const $ = (id) => document.getElementById(id);
const isElectron = !!(window.aimdemo && window.aimdemo.isElectron);

// ---------- storage ----------
function loadScores() {
  try { const a = JSON.parse(localStorage.getItem(HS_KEY) || '[]'); return Array.isArray(a) ? a.filter(s => s && typeof s.score === 'number') : []; }
  catch { return []; }
}
function saveScores(a) { try { localStorage.setItem(HS_KEY, JSON.stringify(a.slice(0, 10))); } catch {} }
const clampSens = (v) => Math.round(Math.min(SENS_MAX, Math.max(SENS_MIN, v)) * 100) / 100;
let sens = (() => {
  // old v0.1.0 scale (0.2-3.0, default 1.00) is not comparable: drop it and start from the default
  try { localStorage.removeItem(SENS_KEY_OLD); } catch {}
  const raw = (() => { try { return localStorage.getItem(SENS_KEY); } catch { return null; } })();
  const v = raw === null ? NaN : parseFloat(raw);
  return isFinite(v) ? clampSens(v) : SENS_DEFAULT;
})();

function fmtDate(t) { const d = new Date(t); return (d.getMonth() + 1) + '/' + d.getDate(); }
function renderScores(ol, highlightIdx = -1) {
  const list = loadScores();
  ol.innerHTML = '';
  if (!list.length) { const li = document.createElement('li'); li.className = 'empty'; li.textContent = 'まだ記録がありません'; ol.appendChild(li); return; }
  list.forEach((s, i) => {
    const li = document.createElement('li');
    if (i === highlightIdx) li.className = 'me';
    const a = document.createElement('span'); a.textContent = s.score.toLocaleString('ja-JP');
    const b = document.createElement('span'); b.className = 'd'; b.textContent = fmtDate(s.t);
    li.append(a, b); ol.appendChild(li);
  });
}

// ---------- renderer / scene ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x070b10);
scene.fog = new THREE.Fog(0x070b10, 26, 60);
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.05, 100);
// VALORANT FOV: 103 deg horizontal at 16:9, Hor+ for wider screens; narrower than 16:9 keeps the 16:9 vertical FOV
const VAL_HFOV = 103 * Math.PI / 180;
const VAL_VFOV_16_9 = 2 * Math.atan(Math.tan(VAL_HFOV / 2) / (16 / 9));
function applyFov() {
  const aspect = innerWidth / innerHeight;
  camera.aspect = aspect;
  const vfov = aspect >= 16 / 9 ? 2 * Math.atan(Math.tan(VAL_HFOV / 2) / aspect) : VAL_VFOV_16_9;
  camera.fov = vfov * 180 / Math.PI;
  camera.updateProjectionMatrix();
}
applyFov();
camera.rotation.order = 'YXZ';
camera.position.set(0, 1.65, 0);
let yaw = 0, pitch = 0;

scene.add(new THREE.HemisphereLight(0xbfe6ee, 0x1a2630, 1.5));
const key = new THREE.DirectionalLight(0xffffff, 2.0); key.position.set(3, 8, 6); scene.add(key);
const fill = new THREE.PointLight(0x2ee6d6, 18, 30, 2); fill.position.set(0, 4.5, -7); scene.add(fill);

// room
const floorMat = new THREE.MeshStandardMaterial({ color: 0x18222b, roughness: 0.5, metalness: 0.25 });
const wallMat = new THREE.MeshStandardMaterial({ color: 0x1c2832, roughness: 0.85, metalness: 0.05 });
const sideMat = new THREE.MeshStandardMaterial({ color: 0x17222b, roughness: 0.9 });
const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 50), floorMat); floor.rotation.x = -Math.PI / 2; floor.position.z = -8; scene.add(floor);
const ceil = new THREE.Mesh(new THREE.PlaneGeometry(40, 50), sideMat); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 9, -8); scene.add(ceil);
const back = new THREE.Mesh(new THREE.PlaneGeometry(40, 9), wallMat); back.position.set(0, 4.5, WALL_Z - 0.35); scene.add(back);
const left = new THREE.Mesh(new THREE.PlaneGeometry(50, 9), sideMat); left.rotation.y = Math.PI / 2; left.position.set(-13, 4.5, -8); scene.add(left);
const right = new THREE.Mesh(new THREE.PlaneGeometry(50, 9), sideMat); right.rotation.y = -Math.PI / 2; right.position.set(13, 4.5, -8); scene.add(right);

// grid lines
function gridLines(step, color, opacity, z) {
  const pts = [];
  const x0 = COLS[0] - 1.6, x1 = COLS[COLS.length - 1] + 1.6;
  const y0 = ROWS[0] - 1.0, y1 = ROWS[ROWS.length - 1] + 1.0;
  for (let x = x0; x <= x1 + 1e-6; x += step) { pts.push(x, y0, z, x, y1, z); }
  for (let y = y0; y <= y1 + 1e-6; y += step) { pts.push(x0, y, z, x1, y, z); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity }));
}
scene.add(gridLines(0.35, 0x2a8a94, 0.45, WALL_Z - 0.33));
{
  const x0 = COLS[0] - 1.6, x1 = COLS[COLS.length - 1] + 1.6, y0 = ROWS[0] - 1.0, y1 = ROWS[ROWS.length - 1] + 1.0, z = WALL_Z - 0.32;
  const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x0, y0, z), new THREE.Vector3(x1, y0, z), new THREE.Vector3(x1, y1, z), new THREE.Vector3(x0, y1, z)]);
  scene.add(new THREE.LineLoop(g, new THREE.LineBasicMaterial({ color: 0x2ee6d6, transparent: true, opacity: 0.55 })));
}
{
  const gh = new THREE.GridHelper(40, 40, 0x1b4a52, 0x122a31); gh.position.set(0, 0.001, -8);
  gh.material.transparent = true; gh.material.opacity = 0.55; scene.add(gh);
}
{
  const strip = new THREE.Mesh(new THREE.BoxGeometry(26, 0.06, 0.06), new THREE.MeshBasicMaterial({ color: 0x2ee6d6 }));
  strip.position.set(0, 0.05, WALL_Z - 0.3); scene.add(strip);
}

// ---------- targets ----------
const targetGeo = new THREE.SphereGeometry(RADIUS, 40, 28);
const ringGeo = new THREE.TorusGeometry(RADIUS * 0.62, RADIUS * 0.07, 12, 40);
const coreGeo = new THREE.SphereGeometry(RADIUS * 0.2, 16, 12);
const targetMat = new THREE.MeshStandardMaterial({ color: 0x1fd3c6, emissive: 0x0fb3aa, emissiveIntensity: 0.55, roughness: 0.3, metalness: 0.15 });
const ringMat = new THREE.MeshStandardMaterial({ color: 0xe9fffc, emissive: 0xbffbf5, emissiveIntensity: 0.6, roughness: 0.4 });
const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

const cells = [];
for (let c = 0; c < COLS.length; c++) for (let r = 0; r < ROWS.length; r++) cells.push({ c, r, x: COLS[c], y: ROWS[r] });

const targets = [];
function makeTarget() {
  const g = new THREE.Group();
  const s = new THREE.Mesh(targetGeo, targetMat); g.add(s);
  for (const sgn of [1, -1]) {
    const ring = new THREE.Mesh(ringGeo, ringMat); ring.position.z = sgn * Math.sqrt(RADIUS * RADIUS - (RADIUS * 0.62) ** 2) * 0.98; g.add(ring);
    const core = new THREE.Mesh(coreGeo, coreMat); core.position.z = sgn * RADIUS * 0.97; g.add(core);
  }
  g.userData.body = s;
  scene.add(g);
  return g;
}
for (let i = 0; i < TARGET_COUNT; i++) { const t = makeTarget(); t.visible = false; targets.push({ obj: t, cell: null, spawnT: 0, alive: false }); }

let lastCell = null;
function freeCell() {
  const used = new Set(targets.filter(t => t.alive && t.cell).map(t => t.cell));
  const pool = cells.filter(cl => !used.has(cl) && cl !== lastCell);
  return pool[Math.floor(Math.random() * pool.length)];
}
function spawn(t, now) {
  const cl = freeCell();
  t.cell = cl; t.alive = true; t.spawnT = now;
  t.obj.position.set(cl.x, cl.y, WALL_Z);
  t.obj.scale.setScalar(0.01);
  t.obj.visible = true;
  lastCell = cl;
}

// hit effects: expanding ring + particles
const fx = [];
const fxRingGeo = new THREE.RingGeometry(RADIUS * 0.9, RADIUS * 1.05, 40);
function burst(pos, now) {
  const ring = new THREE.Mesh(fxRingGeo, new THREE.MeshBasicMaterial({ color: 0x9ffff4, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
  ring.position.copy(pos); ring.position.z += RADIUS + 0.02;
  scene.add(ring);
  const N = 14;
  const p = new Float32Array(N * 3), v = [];
  for (let i = 0; i < N; i++) {
    p.set([pos.x, pos.y, pos.z + RADIUS * 0.5], i * 3);
    const a = Math.random() * Math.PI * 2, sp = 2.2 + Math.random() * 2.5;
    v.push(new THREE.Vector3(Math.cos(a) * sp, Math.sin(a) * sp, (Math.random() - 0.3) * 1.5));
  }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const pts = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0x6ff5e8, size: 0.09, transparent: true, opacity: 1, depthWrite: false }));
  scene.add(pts);
  fx.push({ ring, pts, v, t0: now });
}
function updateFx(now, dt) {
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i]; const age = (now - f.t0) / 1000;
    const k = age / 0.35;
    if (k >= 1) { scene.remove(f.ring, f.pts); f.ring.material.dispose(); f.pts.material.dispose(); f.pts.geometry.dispose(); fx.splice(i, 1); continue; }
    f.ring.scale.setScalar(1 + k * 1.1); f.ring.material.opacity = 0.9 * (1 - k);
    const arr = f.pts.geometry.attributes.position.array;
    for (let j = 0; j < f.v.length; j++) { arr[j * 3] += f.v[j].x * dt; arr[j * 3 + 1] += f.v[j].y * dt - 2.5 * age * dt; arr[j * 3 + 2] += f.v[j].z * dt; }
    f.pts.geometry.attributes.position.needsUpdate = true;
    f.pts.material.opacity = 1 - k;
  }
}
function clearFx() { for (const f of fx) { scene.remove(f.ring, f.pts); f.ring.material.dispose(); f.pts.material.dispose(); f.pts.geometry.dispose(); } fx.length = 0; }

// ---------- audio ----------
let actx = null, master = null;
function audio() {
  if (!actx) {
    try { actx = new (window.AudioContext || window.webkitAudioContext)(); master = actx.createGain(); master.gain.value = 0.5; master.connect(actx.destination); } catch { return null; }
  }
  if (actx.state === 'suspended') actx.resume().catch(() => {});
  return actx;
}
function tone(freq, dur, type = 'sine', vol = 0.5, slideTo = null, delay = 0) {
  const a = audio(); if (!a) return;
  const t0 = a.currentTime + delay;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(master); o.start(t0); o.stop(t0 + dur + 0.02);
}
function noise(dur, vol = 0.25, hp = 2000) {
  const a = audio(); if (!a) return;
  const n = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = a.createBufferSource(); src.buffer = buf;
  const f = a.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp;
  const g = a.createGain(); g.gain.value = vol;
  src.connect(f).connect(g).connect(master); src.start();
}
const snd = {
  hit() { tone(1250, 0.07, 'triangle', 0.45, 1900); tone(2500, 0.05, 'sine', 0.18, 3200); noise(0.04, 0.12, 3500); },
  miss() { tone(180, 0.06, 'sine', 0.12, 120); },
  tick() { tone(660, 0.08, 'sine', 0.25); },
  go() { tone(990, 0.25, 'sine', 0.3); },
  end() { tone(880, 0.18, 'sine', 0.3); tone(660, 0.18, 'sine', 0.3, null, 0.16); tone(440, 0.4, 'sine', 0.3, null, 0.32); },
};

// ---------- state ----------
const S = { TITLE: 'title', COUNTDOWN: 'countdown', PLAY: 'play', PAUSE: 'pause', RESULT: 'result' };
let state = S.TITLE;
let stateT = 0;
let hits = 0, shots = 0, score = 0;
let playStart = 0, pausedAt = 0, pausedTotal = 0;
let cdLast = -1;
let lastInput = performance.now();
let resultEntryIdx = -1;
let lastResult = null;

const screens = { title: $('title'), pause: $('pause'), result: $('result') };
function show(name) {
  for (const k in screens) screens[k].classList.toggle('hidden', k !== name);
}
function setCrosshair(on) { $('crosshair').classList.toggle('hidden', !on); }

// classic + crosshair: 4 short lines with a center gap, thin dark outline, snapped to device pixels
const CROSS = { length: 6, thickness: 2, gap: 3, outline: 1, color: '#2ee6d6', outlineColor: 'rgba(0, 0, 0, 0.85)' };
function drawCrosshair() {
  const cv = $('crosshair');
  const dpr = window.devicePixelRatio || 1;
  const px = (v) => Math.max(1, Math.round(v * dpr));   // CSS px -> whole device px
  const len = px(CROSS.length), th = px(CROSS.thickness), gap = px(CROSS.gap), ol = px(CROSS.outline);
  const half = gap + len + ol + 1;
  const size = half * 2;                                  // device px, even
  cv.width = size; cv.height = size;
  cv.style.width = (size / dpr) + 'px'; cv.style.height = (size / dpr) + 'px';
  // center on the middle of the viewport, snapped to the device pixel grid
  const devW = Math.round(innerWidth * dpr), devH = Math.round(innerHeight * dpr);
  const left = Math.round(devW / 2) - half, top = Math.round(devH / 2) - half;
  cv.style.left = (left / dpr) + 'px'; cv.style.top = (top / dpr) + 'px';
  const g = cv.getContext('2d');
  g.clearRect(0, 0, size, size);
  const c = half;                                         // center boundary (size is even)
  const a0 = c - Math.floor(th / 2);                       // thickness band start
  const rects = [
    [a0, c - gap - len, th, len],   // top
    [a0, c + gap, th, len],         // bottom
    [c - gap - len, a0, len, th],   // left
    [c + gap, a0, len, th],         // right
  ];
  g.fillStyle = CROSS.outlineColor;
  for (const [x, y, w, h] of rects) g.fillRect(x - ol, y - ol, w + ol * 2, h + ol * 2);
  g.fillStyle = CROSS.color;
  for (const [x, y, w, h] of rects) g.fillRect(x, y, w, h);
}
drawCrosshair();
window.addEventListener('resize', drawCrosshair);
if (window.matchMedia) {
  const watchDpr = () => {
    const mq = window.matchMedia('(resolution: ' + (window.devicePixelRatio || 1) + 'dppx)');
    mq.addEventListener('change', () => { drawCrosshair(); watchDpr(); }, { once: true });
  };
  watchDpr();
}

function setState(s) {
  state = s; stateT = performance.now(); lastInput = stateT;
  show(s === S.TITLE ? 'title' : s === S.PAUSE ? 'pause' : s === S.RESULT ? 'result' : null);
  $('hud').classList.toggle('hidden', !(s === S.PLAY || s === S.PAUSE || s === S.COUNTDOWN));
  $('countdown').classList.toggle('hidden', s !== S.COUNTDOWN);
  setCrosshair(s === S.PLAY || s === S.COUNTDOWN);
}

function locked() { return TEST || document.pointerLockElement === canvas; }
function requestLock() {
  if (locked()) return;
  try {
    const p = canvas.requestPointerLock({ unadjustedMovement: true });
    if (p && p.catch) p.catch(() => { try { const q = canvas.requestPointerLock(); if (q && q.catch) q.catch(() => {}); } catch {} });
  } catch {
    try { const q = canvas.requestPointerLock(); if (q && q.catch) q.catch(() => {}); } catch {}
  }
  if (!isElectron && document.fullscreenEnabled && !document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(() => {});
  }
}

function lookReset() { yaw = 0; pitch = Math.atan2(2.45 - 1.65, -WALL_Z); camera.rotation.set(pitch, 0, 0); }
function clearTargets() { for (const t of targets) { t.alive = false; t.cell = null; t.obj.visible = false; } clearFx(); }

function goTitle() {
  clearTargets();
  lookReset();
  renderScores($('scores-list'));
  setState(S.TITLE);
}
function beginCountdown() {
  audio();
  hits = 0; shots = 0; score = 0; pausedTotal = 0; cdLast = -1;
  lookReset();
  clearTargets();
  { const now = performance.now(); for (const t of targets) spawn(t, now); }
  updateHud(ROUND);
  setState(S.COUNTDOWN);
}
function startRound() {
  if (!locked()) { goTitle(); return; }   // lock was lost/denied during the countdown
  const now = performance.now();
  playStart = now; pausedTotal = 0;
  snd.go();
  setState(S.PLAY);
}
function elapsedPlay(now) { return (now - playStart - pausedTotal) / 1000; }

function endRound() {
  const dur = ROUND;
  score = hits * HIT_SCORE;
  const acc = shots ? hits / shots : 0;
  const tps = hits / dur;
  clearTargets();
  snd.end();
  const list = loadScores();
  const entry = { score, hits, acc, t: Date.now() };
  list.push(entry);
  list.sort((a, b) => b.score - a.score || a.t - b.t);
  const top = list.slice(0, 10);
  resultEntryIdx = top.indexOf(entry);
  saveScores(top);
  const prevBest = top.filter(s => s !== entry)[0];
  const isBest = resultEntryIdx === 0 && score > 0 && (!prevBest || score > prevBest.score);
  $('res-score').textContent = score.toLocaleString('ja-JP');
  $('res-hits').textContent = String(hits);
  $('res-acc').textContent = shots ? Math.round(acc * 100) + '%' : '--%';
  $('res-tps').textContent = tps.toFixed(2);
  $('res-rank').textContent = resultEntryIdx >= 0 ? String(resultEntryIdx + 1) : '圏外';
  $('res-best').classList.toggle('hidden', !isBest);
  renderScores($('scores-list-result'), resultEntryIdx);
  $('return-sec').textContent = String(RESULT_SEC);
  if (locked()) document.exitPointerLock();
  setState(S.RESULT);
  lastResult = { score, hits, shots, acc, tps, rank: resultEntryIdx + 1 };
}

function pause() {
  if (state !== S.PLAY) return;
  pausedAt = performance.now();
  setState(S.PAUSE);
}
function resume() { pausedTotal += performance.now() - pausedAt; setState(S.PLAY); }

// ---------- input ----------
document.addEventListener('mousemove', (e) => {
  lastInput = performance.now();
  if (!locked()) return;
  // first move after (re)acquiring the lock: some browsers report a jump, ignore it
  if (!mouseActive) { mouseActive = true; return; }
  if (state !== S.PLAY && state !== S.COUNTDOWN) return;
  const k = VAL_DEG_PER_COUNT * sens * Math.PI / 180;   // rad per raw mouse count
  yaw -= e.movementX * k;
  pitch -= e.movementY * k;
  const lim = Math.PI / 2 - 0.05;
  pitch = Math.max(-lim, Math.min(lim, pitch));
  yaw = Math.max(-1.2, Math.min(1.2, yaw));
  camera.rotation.set(pitch, yaw, 0);
});

const raycaster = new THREE.Raycaster();
function shoot() {
  shots++;
  raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
  const bodies = targets.filter(t => t.alive).map(t => t.obj.userData.body);
  const hit = raycaster.intersectObjects(bodies, false)[0];
  if (hit) {
    const t = targets.find(t => t.obj.userData.body === hit.object);
    hits++;
    const now = performance.now();
    burst(t.obj.position.clone(), now);
    spawn(t, now);
    snd.hit();
    const hm = $('hitmarker'); hm.classList.add('hidden'); void hm.offsetWidth; hm.classList.remove('hidden');
  } else {
    snd.miss();
  }
  updateHud(Math.max(0, ROUND - elapsedPlay(performance.now())));
}

document.addEventListener('mousedown', (e) => {
  lastInput = performance.now();
  if (e.button !== 0) return;
  if (e.target && e.target.closest && e.target.closest('#sens-box')) return;
  if (state === S.TITLE) { requestLock(); beginCountdown(); return; }
  if (state === S.PAUSE) { requestLock(); if (TEST) resume(); return; }
  if (state === S.COUNTDOWN) { if (!locked()) requestLock(); return; }
  if (state === S.RESULT) {
    if (performance.now() - stateT > 800) goTitle();
    return;
  }
  if (state === S.PLAY) {
    if (!locked()) { requestLock(); return; }
    shoot();
  }
});
document.addEventListener('contextmenu', (e) => e.preventDefault());

document.addEventListener('pointerlockchange', () => {
  mouseActive = false;
  if (!locked()) {
    if (state === S.PLAY) pause();
    else if (state === S.COUNTDOWN) goTitle();
  } else if (state === S.PAUSE) {
    resume();
  }
});
document.addEventListener('pointerlockerror', () => {
  const n = $('notice'); n.textContent = 'マウス操作を開始できませんでした もう一度クリックしてください'; n.classList.remove('hidden');
  setTimeout(() => n.classList.add('hidden'), 3000);
  if (state === S.COUNTDOWN) goTitle();
});

// hidden quit: Ctrl+Shift+Q (works without pointer lock too)
window.addEventListener('keydown', (e) => {
  lastInput = performance.now();
  if (e.ctrlKey && e.shiftKey && (e.code === 'KeyQ' || e.key === 'Q' || e.key === 'q')) {
    e.preventDefault();
    if (window.aimdemo && window.aimdemo.quit) window.aimdemo.quit();
    else window.close();
  }
}, true);

// sensitivity slider (VALORANT scale)
const sensEl = $('sens'), sensVal = $('sens-val');
function setSens(v, save = true) {
  sens = clampSens(v);
  sensEl.value = String(sens);
  sensVal.textContent = sens.toFixed(2);
  if (save) { try { localStorage.setItem(SENS_KEY, String(sens)); } catch {} }
}
setSens(sens, false);
sensEl.addEventListener('input', () => setSens(parseFloat(sensEl.value)));
sensEl.addEventListener('change', () => sensEl.blur());
for (const [id, dir] of [['sens-minus', -1], ['sens-plus', 1]]) {
  $(id).addEventListener('click', (e) => { e.stopPropagation(); setSens(sens + dir * SENS_STEP); });
}
// arrow keys adjust sensitivity on the title screen (Left/Down -0.01, Right/Up +0.01)
window.addEventListener('keydown', (e) => {
  if (state !== S.TITLE || e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); setSens(sens - SENS_STEP); }
  else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); setSens(sens + SENS_STEP); }
});

window.addEventListener('resize', () => {
  applyFov();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------- HUD ----------
function updateHud(remain) {
  $('hud-score').textContent = score.toLocaleString('ja-JP');
  $('hud-time').textContent = remain.toFixed(1);
  $('hud-bar').style.width = (remain / ROUND * 100) + '%';
  $('hud-acc').textContent = shots ? Math.round(hits / shots * 100) + '%' : '--%';
}

// ---------- loop ----------
let prev = performance.now();
let frames = 0, fpsT = prev, fps = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
  frames++; if (now - fpsT > 1000) { fps = frames * 1000 / (now - fpsT); frames = 0; fpsT = now; }

  if (state === S.COUNTDOWN) {
    const t = (now - stateT) / 1000;
    const n = Math.ceil(3 - t);
    if (t >= 3) { startRound(); }
    else if (n !== cdLast) {
      cdLast = n; const cd = $('countdown'); cd.textContent = String(Math.max(1, n)); cd.classList.remove('pop'); void cd.offsetWidth; cd.classList.add('pop'); snd.tick();
    }
    if (now - lastInput > IDLE_SEC * 1000) { if (locked()) document.exitPointerLock(); goTitle(); }
  }

  if (state === S.PLAY) {
    const remain = ROUND - elapsedPlay(now);
    score = hits * HIT_SCORE;
    if (remain <= 0) { updateHud(0); endRound(); }
    else updateHud(remain);
  }

  if (state === S.PAUSE && now - stateT > IDLE_SEC * 1000) goTitle();

  if (state === S.RESULT) {
    const left = RESULT_SEC - (now - stateT) / 1000;
    $('return-sec').textContent = String(Math.max(0, Math.ceil(left)));
    if (left <= 0) goTitle();
  }

  if (state === S.TITLE || state === S.RESULT) {
    const t = now / 1000;
    camera.rotation.set(Math.sin(t * 0.23) * 0.02, Math.sin(t * 0.17) * 0.06, 0);
  }

  for (const t of targets) {
    if (!t.alive) continue;
    const age = (now - t.spawnT) / 1000;
    const k = Math.min(1, age / 0.14);
    const s = 1 - Math.pow(1 - k, 3);
    const overshoot = k < 1 ? 1 + 0.12 * Math.sin(k * Math.PI) : 1;
    t.obj.scale.setScalar(Math.max(0.01, s * overshoot));
  }
  updateFx(now, dt);
  renderer.render(scene, camera);
}

// decorative targets on the title screen
function titleTargets() {
  if (state !== S.TITLE) return;
  if (!targets.some(t => t.alive)) { const now = performance.now(); for (const t of targets) spawn(t, now); }
}
setInterval(titleTargets, 250);

goTitle();
requestAnimationFrame(frame);

// test hook for automated checks
window.__aim = {
  get sens() { return sens; },
  get fov() { return { vfov: camera.fov, hfov: 2 * Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect) * 180 / Math.PI, aspect: camera.aspect }; },
  get view() { return { yaw, pitch }; },
  get state() { return state; },
  get stats() { return { hits, shots, score, fps, locked: locked() }; },
  get lastResult() { return lastResult; },
  targetScreenPositions() {
    camera.updateMatrixWorld();
    return targets.filter(t => t.alive).map(t => {
      const v = t.obj.position.clone().project(camera);
      return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight };
    });
  },
  lookAt(i) {
    const ts = targets.filter(t => t.alive); const t = ts[i]; if (!t) return;
    const d = t.obj.position.clone().sub(camera.position);
    yaw = Math.atan2(-d.x, -d.z); pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
    camera.rotation.set(pitch, yaw, 0);
  },
};
