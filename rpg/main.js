// Darstellung, Eingabe und Ton. Die Regeln stehen in sim.js.
import * as THREE from './vendor/three.module.js';
import { C, canvasMat, FONT, makeCheck, makeEnemy, makeEnemyShot, makeHero, makeItem, makeNpc, mat, turn } from './models.js';
import { furnish, makeDust, makeSky, MOODS, serverDown } from './decor.js';
import { createPost, makeEnvironment } from './post.js';
import { freshProgress, hasNews, LEVELS, levelOf, pointsOf, readOptions, readSave, saveOf, sideTrackers, SKILLS, tracker } from './rpg.js';
import { createWorld, enterRoom, groundBelow, learn, maxCap, maxLives, npcNear, raycast, step, STEP, T, talk } from './sim.js';

await document.fonts.load('700 20px ' + FONT).catch(() => {});   // Schilder und Poster werden damit gezeichnet
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
// Spielstand im Browser. Im privaten Modus fehlt der Speicher manchmal, dann geht es ohne.
const SAVE = 'agpman_rpg';
let saved = null;
try { saved = localStorage.getItem(SAVE); } catch { /* ohne Spielstand */ }
const progress = readSave(saved);
const world = createWorld(Math.random, 'office', progress || freshProgress());
function autosave() {
  if (world.room.name !== 'office') return;
  const now = saveOf(world);
  if (now === saved) return;
  saved = now;
  try { localStorage.setItem(SAVE, now); } catch { /* ohne Spielstand */ }
}
// Zum Ausprobieren in der Konsole. agp.info zählt Zeichenaufrufe, agp.start('test') öffnet den Testraum, 'boss' die Arena.
window.agp = { world, T, start, look: (y, p = 0.32) => { yaw = y; pitch = p; } };

// ---------------------------------------------------------------------------
// Szene
// ---------------------------------------------------------------------------
// Handy oder Tablet? Ändert sich, sobald jemand den Bildschirm berührt.
let touch = matchMedia('(pointer: coarse)').matches;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;   // dann ohne Schwenk im Startbild, Wackeln steht auf 0
const OPTIONS = 'agpman_rpg_options';
let opts;
try { opts = readOptions(localStorage.getItem(OPTIONS), calm); } catch { opts = readOptions(null, calm); }
function keepOptions() {
  try { localStorage.setItem(OPTIONS, JSON.stringify(opts)); } catch { /* gilt dann bis zum Neuladen */ }
}
document.body.classList.toggle('touch', touch);

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });   // geglättet wird in post.js
const MAX_PIXELS = 2.6e6;   // Kanten sind ohnehin geglättet, mehr kostet nur Bilder je Sekunde
let sharp = Math.min(touch ? 1.4 : 1.75, devicePixelRatio);                 // sinkt, wenn das Gerät nicht mitkommt, siehe pace()
renderer.shadowMap.enabled = true;
renderer.info.autoReset = false;
const post = createPost(renderer, !touch);
agp.info = renderer.info;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#2a1d55', 30, 130);
scene.environment = makeEnvironment(renderer);
const sky = makeSky();
const dust = makeDust();
scene.add(sky, dust);
const camera = agp.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 420);
const hemi = new THREE.HemisphereLight('#e0e7ff', '#4b4a6b', 1.9);
const fireLight = new THREE.PointLight('#ff8a3c', 0, 16, 1.4);   // Feuerschein des Bosses
scene.add(hemi, fireLight);
const fill = new THREE.DirectionalLight('#fff3e6', 0.55);                     // schwaches Licht aus Richtung der Kamera, hält Figuren lesbar
scene.add(fill, fill.target);
const pools = [0, 1, 2, 3].map(() => new THREE.PointLight('#ffffff', 0, 22, 1.7));   // die Lampen des Bereichs, in dem AGPMan steht
scene.add(...pools);
const sun = new THREE.DirectionalLight('#fff3dc', 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 70 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.05;
sun.shadow.radius = 3;
scene.add(sun, sun.target);
function resize() {
  renderer.setPixelRatio(Math.min(sharp, Math.sqrt(MAX_PIXELS / (innerWidth * innerHeight))));
  renderer.setSize(innerWidth, innerHeight);
  post.resize();
  dust.material.uniforms.size.value = innerHeight * renderer.getPixelRatio();
  camera.aspect = innerWidth / innerHeight;
  // hochkant sonst zu schmal: waagrecht mindestens 48 Grad zeigen, senkrecht höchstens 88
  camera.fov = Math.min(88, Math.max(60, 2 * Math.atan(Math.tan(Math.PI * 24 / 180) / camera.aspect) * 180 / Math.PI));
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// Raster von einem Meter, damit man Entfernungen und Tempo sieht
function gridTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const c = cv.getContext('2d');
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, 128, 128);
  c.strokeStyle = '#c9cad6'; c.lineWidth = 4; c.strokeRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const grid = gridTexture();
const COLORS = { ground: '#9a9cb0', wall: '#6f7190', block: '#b9a58a', plat: '#8b87e8' };
let roomView = null, doors = [], obstacles = [], lamps = {}, litArea = null;
const closing = [];   // Türen, die gerade nach unten wegfahren
function openDoors() {
  for (const d of doors.filter(([s]) => !world.room.solids.includes(s))) { doors.splice(doors.indexOf(d), 1); closing.push(d[1]); }
  blockCamera();
}
// Alles, was die Kamera aufhält, mit etwas Abstand ringsum. AGPMan selbst ist breiter als der Abstand, steht also nie darin
function blockCamera() {
  obstacles = world.room.solids.filter(s => s.kind !== 'npc').map(s => ({ x0: s.x0 - 0.36, x1: s.x1 + 0.36, y0: s.y0 - 0.2, y1: s.y1 + 0.2, z0: s.z0 - 0.36, z1: s.z1 + 0.36 }));
}
const camRoom = (from, dir, max) => raycast(obstacles.filter(s => !(from.x > s.x0 && from.x < s.x1 && from.y > s.y0 && from.y < s.y1 && from.z > s.z0 && from.z < s.z1)), from, dir, max);
function buildRoom() {
  if (roomView) { scene.remove(roomView); roomView.traverse(m => { m.geometry?.dispose(); if (m.isInstancedMesh) m.dispose(); }); }
  closing.length = 0;
  blockCamera();
  if (world.room.name === 'office') {
    let walls;
    ({ view: roomView, walls, lamps } = furnish(world.room));
    doors = walls.filter(([s]) => s.kind === 'door');
    scene.add(roomView);
    return;
  }
  // Testraum und Boss-Arena ohne Möbel, nur mit Raster
  scene.add(roomView = new THREE.Group());
  doors = []; lamps = {};
  for (const s of world.room.solids) {
    const w = s.x1 - s.x0, h = s.y1 - s.y0, d = s.z1 - s.z0;
    const geo = new THREE.BoxGeometry(w, h, d), uv = geo.attributes.uv;
    [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]].forEach(([u, v], f) => {
      for (let i = f * 4; i < f * 4 + 4; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
    });
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: COLORS[s.kind], map: grid }));
    m.position.set(s.x0 + w / 2, s.y0 + h / 2, s.z0 + d / 2);
    m.receiveShadow = true;
    m.castShadow = s.kind === 'block' || s.kind === 'plat';
    roomView.add(m);
  }
}
buildRoom();

const hero = makeHero();
hero.userData.onStep = pace => footstep(world.P, 0.7 + pace * 0.8);
scene.add(hero);
const flat = (geo, color, opacity) => {
  const m = new THREE.Mesh(geo.rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  scene.add(m);
  return m;
};
const landing = flat(new THREE.CircleGeometry(0.5, 32), C.indigoDD, 0.45);       // Landepunkt unter AGPMan
const landingRing = flat(new THREE.RingGeometry(0.5, 0.58, 32), C.indigoLL, 0.8);
const bossRing = flat(new THREE.RingGeometry(1.35, 1.6, 40), '#ef4444', 0.9);         // wo der Boss landet
const target = flat(new THREE.RingGeometry(0.75, 0.88, 32), C.green, 0.9);

// ---------------------------------------------------------------------------
// Ton: Effekte und Musik aus agpman.js
// ---------------------------------------------------------------------------
let ac = null, fxOut = null;   // fxOut: alles außer Musik
const loud = v => v * v;       // Regler auf halb soll auch halb so laut klingen
function tone(f0, f1, dur, type = 'square', vol = 0.06, delay = 0, out = null) {
  if (!ac || opts.muted) return;
  const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
  o.type = type;
  g.gain.value = 0;   // sonst rutscht der erste Augenblick in voller Lautstärke durch und knackt
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(out || fxOut);
  o.start(t);
  o.stop(t + dur + 0.02);
}
// Rauschen durch einen Filter: Schritte, Zischen, Klicken, das Becken der Musik
let noiseBuf = null;
function hiss() {
  if (!noiseBuf) {
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = ac.createBufferSource();
  src.buffer = noiseBuf; src.loop = true;
  return src;
}
function noise(dur, type, freq, q, vol, delay = 0, out = null) {
  if (!ac || opts.muted) return;
  const t = ac.currentTime + delay, src = hiss(), f = ac.createBiquadFilter(), g = ac.createGain();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  g.gain.value = 0;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f); f.connect(g); g.connect(out || fxOut);
  src.start(t, Math.random()); src.stop(t + dur + 0.02);
}
// Ausgang für etwas, das im Raum steht: leiser mit der Entfernung, links oder rechts je nach Blick. null: zu weit weg
function place(x, z, range, vol = 1) {
  const dx = x - world.P.x, dz = z - world.P.z, k = 1 - Math.hypot(dx, dz) / range;
  if (!ac || opts.muted || k <= 0) return null;
  const g = ac.createGain(), p = ac.createStereoPanner();
  g.gain.value = k * vol;
  p.pan.value = clamp((dx * Math.cos(yaw) - dz * Math.sin(yaw)) / 5, -1, 1) * 0.7;
  g.connect(p); p.connect(fxOut);
  return g;
}
// Schritte klingen je nach Boden anders. k: Wucht
const FLOOR = { lobby: 'stone', office: 'carpet', archive: 'wood', arena: 'metal', server: 'metal', source: 'glass' };
const LOOK = { cloud: 'cloud', sofa: 'carpet', rack: 'metal', rackrow: 'metal', cooling: 'metal', code: 'glass', slab: 'glass' };
const STEPS = {
  stone: (k, r, o) => { noise(0.03, 'bandpass', 2100 * r, 1.2, 0.09 * k, 0, o); tone(170 * r, 80, 0.06, 'sine', 0.07 * k, 0, o); },
  carpet: (k, r, o) => { noise(0.08, 'lowpass', 520 * r, 0.7, 0.17 * k, 0, o); tone(110 * r, 60, 0.07, 'sine', 0.06 * k, 0, o); },
  wood: (k, r, o) => { noise(0.035, 'bandpass', 1100 * r, 1.4, 0.09 * k, 0, o); tone(210 * r, 120, 0.08, 'triangle', 0.075 * k, 0, o); },
  metal: (k, r, o) => { noise(0.04, 'bandpass', 1500 * r, 2, 0.09 * k, 0, o); tone(330 * r, 290 * r, 0.12, 'triangle', 0.025 * k, 0, o); tone(140 * r, 70, 0.07, 'sine', 0.07 * k, 0, o); },
  glass: (k, r, o) => { tone(760 * r, 720 * r, 0.09, 'sine', 0.035 * k, 0, o); noise(0.02, 'bandpass', 3200 * r, 2, 0.08 * k, 0, o); tone(150 * r, 80, 0.06, 'sine', 0.06 * k, 0, o); },
  cloud: (k, r, o) => noise(0.16, 'lowpass', 900 * r, 0.5, 0.09 * k, 0, o),
};
function footstep(at, k, out = null) {
  const on = world.room.solids.find(s => at.x >= s.x0 && at.x <= s.x1 && at.z >= s.z0 && at.z <= s.z1 && Math.abs(s.y1 - at.y) < 0.1);
  STEPS[LOOK[on?.look] || (on?.look ? 'wood' : FLOOR[world.area] || 'stone')](k, 0.9 + Math.random() * 0.2, out);
}
const sfx = {
  land: e => footstep(e, 2.6),
  jump: e => tone(e.double ? 520 : 320, e.double ? 1040 : 680, 0.14, 'square', 0.04),
  file: () => { noise(0.12, 'highpass', 2500, 0.7, 0.06); tone(880, 1320, 0.12, 'triangle', 0.06, 0.04); }, side: () => tone(990, 1320, 0.1, 'triangle', 0.05, 0.08),
  switch: () => { tone(90, 420, 0.7, 'sawtooth', 0.035); [660, 880, 1320].forEach((f, i) => tone(f, f, 0.14, 'triangle', 0.06, 0.35 + i * 0.09)); },
  warp: () => { tone(1400, 90, 0.35, 'sawtooth', 0.045); noise(0.3, 'bandpass', 1800, 2, 0.08); }, warpIn: () => { tone(90, 1100, 0.22, 'sawtooth', 0.045); noise(0.15, 'bandpass', 2600, 2, 0.08); },
  stomp: () => { tone(520, 110, 0.16, 'triangle', 0.12); tone(1400, 700, 0.08, 'sine', 0.04, 0.02); },
  shoot: () => { tone(700, 1400, 0.06, 'square', 0.025); tone(1400, 1800, 0.05, 'sine', 0.02, 0.05); },
  zap: () => tone(300, 90, 0.12, 'triangle', 0.08),
  hurt: () => tone(240, 70, 0.4, 'sawtooth', 0.07),
  empty: () => tone(160, 120, 0.1, 'square', 0.04),
  over: () => [392, 330, 262, 196].forEach((f, i) => tone(f, f * 0.97, 0.3, 'triangle', 0.08, i * 0.22)),
  tick: () => { tone(1500, 2600, 0.12, 'sine', 0.06); tone(2200, 3200, 0.1, 'sine', 0.03, 0.06); },
  hit: () => tone(420, 160, 0.1, 'square', 0.05),
  warn: () => { tone(880, 1320, 0.07, 'triangle', 0.06); tone(1320, 1320, 0.09, 'triangle', 0.05, 0.08); },
  throw: () => tone(500, 300, 0.1, 'triangle', 0.035),
  boom: () => { tone(140, 40, 0.45, 'sawtooth', 0.09); tone(90, 30, 0.5, 'triangle', 0.1, 0.03); },
  alarm: () => [880, 660, 880, 660].forEach((f, i) => tone(f, f, 0.14, 'square', 0.04, i * 0.16)),
  bossDown: () => { sfx.boom(); [262, 330, 392, 523, 659, 784, 1046].forEach((f, i) => tone(f, f, 0.18, 'square', 0.05, i * 0.09)); },
  clear: () => [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, f, 0.2, 'square', 0.045, i * 0.11)),
  point: () => { tone(1250, 1500, 0.07, 'square', 0.03); tone(1700, 2100, 0.08, 'square', 0.03, 0.06); }, backup: () => sfx.wave(),
  coffee: () => sfx.wave(), learn: () => sfx.wave(), quest: () => sfx.clear(), reward: () => sfx.clear(),
  levelup: () => [523, 784, 1046].forEach((f, i) => tone(f, f * 1.02, 0.18, 'triangle', 0.08, i * 0.09)),
  door: () => { tone(110, 70, 0.5, 'triangle', 0.1); tone(660, 880, 0.12, 'sine', 0.05, 0.35); },
  wave: () => [660, 880, 1100].forEach((f, i) => tone(f, f * 1.05, 0.1, 'triangle', 0.07, i * 0.07)),
};

// Musik: 16tel-Sequencer mit den Stücken des Originals, je Bereich ein anderes
const SONGS = {
  office: { id: 0, bpm: 118, key: 48, chords: [[0, 0], [7, 0], [9, 1], [5, 0]] },                 // Büro: C-Dur
  arena: { id: 1, bpm: 126, key: 45, arp16: true, chords: [[0, 1], [8, 0], [3, 0], [10, 0]] },    // Rechenzentrum: a-Moll
  archive: { id: 2, bpm: 100, key: 50, chords: [[0, 1], [5, 1], [7, 0], [0, 1]] },                // Archiv: d-Moll, schleichend
  server: { id: 1, bpm: 126, key: 45, arp16: true, chords: [[0, 1], [8, 0], [3, 0], [10, 0]] },   // Rechenzentrum, wie die Arena
  source: { id: 3, bpm: 134, key: 40, arp16: true, chords: [[0, 1], [0, 1], [8, 0], [10, 0]] },   // Quellcode: e-Moll
  boss: { id: 4, bpm: 148, key: 45, arp16: true, chords: [[0, 1], [1, 0], [0, 1], [10, 0]] },
  lobby: { id: 5, bpm: 56, key: 50, calm: true, chords: [[0, 0], [7, 0], [9, 1], [5, 0]] },       // Titelmusik: lange Flächen
};
const hash = i => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
let musicOut = null, song = null, mStep = 0, mNext = 0;
function note(n, dur, type, vol, t) {
  const f = 440 * 2 ** ((n - 69) / 12);
  tone(f, f, dur, type, vol, t - ac.currentTime, musicOut);
}
function pad(n, dur, vol, t) {
  const f = 440 * 2 ** ((n - 69) / 12), g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + dur * 0.35);
  g.gain.linearRampToValueAtTime(0.0001, t + dur);
  g.connect(musicOut);
  for (const d of [-4, 4]) {
    const o = ac.createOscillator();
    o.type = 'sine'; o.frequency.value = f; o.detune.value = d;
    o.connect(g); o.start(t); o.stop(t + dur + 0.05);
  }
}
const hat = (t, vol) => noise(0.04, 'highpass', 7000, 1, vol, t - ac.currentTime, musicOut);
function music() {
  const want = !ac || opts.muted || mode === 'menu' ? null : world.boss?.alive && world.boss.area === world.area ? 'boss' : SONGS[world.area] ? world.area : 'office';
  if (want !== song) {   // noch klingende Noten des alten Stücks sofort abschneiden
    song = want; mStep = 0;
    if (musicOut) { musicOut.disconnect(); musicOut = null; }
    if (ac) mNext = ac.currentTime + 0.05;
  }
  if (!song) return;
  if (!musicOut) { musicOut = ac.createGain(); musicOut.gain.value = 2 * loud(opts.music); musicOut.connect(ac.destination); }
  const S = SONGS[song], sp = 60 / S.bpm / 4;
  if (mNext < ac.currentTime) mNext = ac.currentTime + 0.02;   // nach Hängern nicht nachholen
  while (mNext < ac.currentTime + 0.12) {
    const bar = Math.floor(mStep / 16), st = mStep % 16, [r, minor] = S.chords[bar % 4];
    const root = S.key + r, tones = [0, minor ? 3 : 4, 7];
    if (S.calm) {
      if (st === 0) {
        pad(root - 12, sp * 20, 0.045, mNext);
        for (const iv of [0, tones[1], 7, 14]) pad(root + iv, sp * 20, 0.011, mNext);
      }
      const seed = 500 + (bar % 4) * 2 + st / 8;
      if (st % 8 === 0 && hash(seed) > 0.35) pad(root + 12 + [tones[1], 7, 14, 12][Math.floor(hash(seed + 50) * 4)], sp * 16, 0.02, mNext + sp * 2);
    } else {
      if (st % 4 === 0) tone(150, 45, 0.12, 'sine', 0.12, mNext - ac.currentTime, musicOut);
      if (st % 4 === 2) hat(mNext, 0.035);
      if (st % 2 === 0) note(root - 12 + (st % 4 === 2 ? 12 : 0), sp * 1.8, 'triangle', 0.1, mNext);
      if (S.arp16 || st % 2 === 0) note(root + 12 + tones[(st >> (S.arp16 ? 0 : 1)) % 3], sp * 0.9, 'square', 0.012, mNext);
      const seed = S.id * 100 + (bar % 2) * 8 + st / 2;
      if (st % 2 === 0 && hash(seed) > 0.4) {
        const n = root + 24 + tones[Math.floor(hash(seed + 50) * 3)] + (hash(seed + 60) > 0.75 ? 12 : 0);
        note(n, sp * (hash(seed + 70) > 0.6 ? 3.5 : 1.7), 'square', 0.022, mNext);
      }
    }
    mStep++; mNext += sp;
  }
}

// Raumklang: Lüftung und Brummen laufen durch, dazu ab und zu ein Geräusch von einem Gerät, das dort wirklich steht.
// Lüftung: Tiefpass in Hz und Lautstärke, Rauschen der Geräte: Mittenfrequenz und Lautstärke, Brummen: Tonhöhe und Lautstärke
const AIR = { lobby: [380, 0.1, 900, 0.006, 100, 0.003], office: [460, 0.12, 1300, 0.014, 100, 0.004], archive: [260, 0.12, 700, 0.003, 120, 0.006], arena: [520, 0.16, 780, 0.05, 146, 0.008],
  server: [620, 0.17, 640, 0.07, 100, 0.006], source: [240, 0.13, 2600, 0.008, 73, 0.014] };
const rnd = (a, b) => a + Math.random() * (b - a), repeat = (n, f) => { for (let i = 0; i < n; i++) f(i); };
// Bereich, Ort, Hörweite, Pause zwischen zwei Geräuschen in Sekunden, Klang
const SPOTS = [
  ['lobby', () => [7.3, 9], 8, 1, 1, (o, n) => noise(0.014, 'bandpass', n % 2 ? 3400 : 2700, 3, 0.09, 0, o)],                       // Wanduhr
  ['lobby', () => [8.3, 5.2], 13, 14, 28, o => { noise(1.9, 'bandpass', 3000, 0.8, 0.05, 0, o); repeat(9, i => tone(rnd(150, 230), 330, 0.09, 'sine', 0.05, 0.5 + i * 0.16, o)); }],   // Kaffeemaschine
  ['office', () => [-13.9, 13], 24, 13, 26, o => repeat(4, i => { noise(0.3, 'bandpass', 1250, 1.5, 0.09, i * 0.62, o); tone(118, 150, 0.4, 'triangle', 0.035, i * 0.62, o); noise(0.03, 'highpass', 2500, 1, 0.05, i * 0.62 + 0.42, o); })],   // Kopierer
  ['office', () => [-10.8, -13.3], 18, 9, 20, o => repeat(4, i => tone(rnd(190, 260), rnd(430, 560), 0.1, 'sine', 0.09, i * 0.13 + Math.random() * 0.05, o))],   // Wasserspender
  ['office', () => [-20.5, -5.2], 30, 24, 50, o => repeat(2, r => repeat(14, i => tone(i % 2 ? 1180 : 940, i % 2 ? 1180 : 940, 0.055, 'triangle', 0.045, r * 1.7 + i * 0.05, o)))],   // Telefon, niemand geht ran
  ['archive', () => [rnd(14, 38), -6], 26, 10, 22, o => { tone(rnd(85, 110), 68, 0.5, 'triangle', 0.09, 0, o); repeat(5, i => noise(0.03, 'bandpass', rnd(500, 800), 5, 0.12, i * 0.08, o)); }],   // Regal knarzt
  ['archive', () => [rnd(14, 38), 4], 24, 8, 18, o => repeat(3, i => noise(rnd(0.12, 0.25), 'highpass', 3200, 0.7, 0.04, i * 0.2, o))],   // Papier raschelt
  ['arena', () => [rnd(-1, 1) > 0 ? 14 : -14, rnd(-42, -20)], 30, 3, 8, o => { const f = rnd(1500, 2300); repeat(2, i => tone(f, f, 0.05, 'sine', 0.035, i * 0.11, o)); repeat(6, i => noise(0.012, 'bandpass', 2400, 3, 0.07, 0.3 + i * 0.045, o)); }],   // Server
  ['server', () => [rnd(-1, 1) > 0 ? 11 : -11, rnd(41, 56)], 30, 3, 8, o => { const f = rnd(1500, 2300); repeat(2, i => tone(f, f, 0.05, 'sine', 0.03, i * 0.11, o)); repeat(6, i => noise(0.012, 'bandpass', 2400, 3, 0.07, 0.3 + i * 0.045, o)); }],   // Server
  ['server', () => serverDown(world) ? [0, 40] : null, 60, 5, 5, o => repeat(2, i => tone(620, 540, 0.22, 'triangle', 0.028, i * 0.32, o))],   // Alarm, bis alle Server laufen
  ['source', () => [rnd(-12, 12), rnd(68, 92)], 26, 2, 6, o => { const f = rnd(700, 1500); repeat(4, i => tone(f * [1, 1.5, 1.2, 2][i], f * [1, 1.5, 1.2, 2][i], 0.06, 'sine', 0.03, i * 0.07, o)); }],   // Code rechnet
  ['arena', () => world.boss?.alive ? [world.boss.x, world.boss.z] : null, 26, 0.06, 0.24, o => noise(rnd(0.015, 0.05), 'bandpass', rnd(900, 3200), 1.5, rnd(0.025, 0.08), 0, o)],   // das Feuer des Bosses knistert
].map(([area, at, range, from, to, play]) => ({ area, at, range, from, to, play, next: rnd(from, to) * 0.6, n: 0 }));
let air = null, airNow = '';
function ambience(dt) {
  if (!ac) return;
  if (!air) {
    const strand = (src, f) => { const g = ac.createGain(); g.gain.value = 0; if (f) { src.connect(f); f.connect(g); } else src.connect(g); g.connect(fxOut); src.start(); return g.gain; };
    const low = ac.createBiquadFilter(), mid = ac.createBiquadFilter(), hum = ac.createOscillator();
    low.type = 'lowpass'; mid.type = 'bandpass'; mid.Q.value = 0.9; hum.type = 'triangle';
    air = [low.frequency, strand(hiss(), low), mid.frequency, strand(hiss(), mid), hum.frequency, strand(hum)];
  }
  const on = !opts.muted && mode !== 'menu', tone = AIR[world.area] || AIR.office;
  if (airNow !== world.area + on) {
    airNow = world.area + on;
    air.forEach((p, i) => p.setTargetAtTime(i % 2 && !on ? 0 : tone[i], ac.currentTime, on ? 0.6 : 0.12));
  }
  if (!on) return;
  for (const s of SPOTS) {
    if (s.area !== world.area || world.room.name === 'test' || (s.next -= dt) > 0) continue;
    s.next = rnd(s.from, s.to);
    const at = s.at(), out = at && place(...at, s.range, 2.2);
    if (out) s.play(out, s.n++);
  }
}

// ---------------------------------------------------------------------------
// Effekte
// ---------------------------------------------------------------------------
let shake = 0, punch = 0, frozen = 0, slowmo = 0, padUsed = false;
// Ein Treffer hält die Zeit einen Augenblick an, ruckt die Kamera und lässt Gamepad oder Handy zittern
function impact(stop, kick, buzz) {
  frozen = Math.max(frozen, stop);
  shake = Math.max(shake, kick * opts.shake); punch = Math.max(punch, kick * 5 * opts.shake);
  if (!opts.buzz) return;
  if (padUsed) [...navigator.getGamepads()].find(p => p?.connected)?.vibrationActuator?.playEffect?.('dual-rumble', { duration: buzz, strongMagnitude: Math.min(1, kick * 4), weakMagnitude: 0.5 })?.catch?.(() => {});
  else if (touch) navigator.vibrate?.(buzz);
}
// Stoßwelle: ein Ring, der aufgeht und verblasst, liegend oder zur Kamera gedreht
const waves = [], waveGeo = new THREE.PlaneGeometry(2, 2);
let waveMap = null;
function wave(at, size, color, lying) {
  waveMap ??= canvasMat(256, 256, c => {   // außen scharf, nach innen auslaufend
    const g = c.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (const [at, v] of [[0, 0.12], [0.55, 0.04], [0.8, 0.22], [0.93, 1], [0.97, 1], [1, 0]]) g.addColorStop(at, `rgb(${v * 255}, ${v * 255}, ${v * 255})`);
    c.fillStyle = g; c.fillRect(0, 0, 256, 256);
  }, 1).map;
  const m = new THREE.Mesh(waveGeo, new THREE.MeshBasicMaterial({ map: waveMap, color: new THREE.Color(color).multiplyScalar(1.3), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  m.position.set(at.x, at.y, at.z);
  if (lying) m.rotation.x = -Math.PI / 2;
  scene.add(m);
  waves.push({ m, size, lying, life: 1 });
}
// Zeichen über dem Kopf, bevor jemand angreift
const warnings = [];
function warn(e) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.75), warnMat ??= canvasMat(128, 192, c => {
    c.font = '800 190px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    c.lineWidth = 26; c.strokeStyle = '#2a0a14'; c.strokeText('!', 64, 100); c.fillStyle = '#ff5a4a'; c.fillText('!', 64, 100);
  }, 1.6));
  warnMat.transparent = true;
  scene.add(m);
  warnings.push({ m, e: world.enemies.find(o => o.alive && Math.hypot(o.x - e.x, o.z - e.z) < 0.01), life: T.windUp });
}
let warnMat = null;
const ENEMY_COLORS = { bug: '#ef4444', vuln: '#f97316', incident: '#facc15', finding: '#94a3b8', checklist: C.green, phish: '#fde68a', copy: '#7dd3fc' };
const bits = [], pops = [];
const bitGeo = new THREE.IcosahedronGeometry(0.09, 0);
function burst(at, n, color, speed) {
  for (let i = 0; i < n && bits.length < 150; i++) {
    const m = new THREE.Mesh(bitGeo, mat(color));
    const a = Math.random() * Math.PI * 2, u = Math.random() * 1.4 - 0.4, s = speed * (0.4 + Math.random() * 0.6);
    m.position.set(at.x, at.y, at.z);
    scene.add(m);
    bits.push({ m, vx: Math.cos(a) * s, vy: u * s, vz: Math.sin(a) * s, life: 0.4 + Math.random() * 0.4 });
  }
}
function popup(at, str, color) {
  const el = document.createElement('div');
  el.className = 'pop';
  el.textContent = str;
  if (color) el.style.color = color;
  $('hud').append(el);
  // Meldungen aus demselben Moment untereinander statt übereinander
  const stack = pops.filter(p => p.life > 1 && Math.hypot(p.pos.x - at.x, p.pos.z - at.z) < 2).length;
  pops.push({ el, pos: new THREE.Vector3(at.x, at.y + 0.9 + stack * 0.55, at.z), life: 1.1 + stack * 0.5 });
}
function banner(text) {
  const el = $('area');
  el.textContent = text;
  el.classList.remove('show');
  void el.offsetWidth;   // startet die Einblendung neu
  el.classList.add('show');
}
const FX = {
  point: e => burst(e, 6, C.gold, 3), backup: e => burst(e, 12, C.indigoL, 4),
  jump: e => { burst(e, e.double ? 10 : 5, C.indigoL, e.double ? 3.5 : 2); if (e.double) wave(e, 1, '#a5b4fc', true); }, land: e => burst(e, 6, C.indigoLL, 2.5), puff: e => burst(e, 5, C.green, 3.5),
  hurt: e => { post.hurt = 1; impact(0.09, 0.25, 160); burst(e, 12, '#f87171', 6); },
  stomp: e => { impact(0.07, 0.12, 60); wave(e, 2.1, '#fff3d6', true); burst(e, 10, '#ffffff', 7); burst(e, 8, ENEMY_COLORS[e.kind] || '#ffffff', 5); },
  zap: e => {
    if (e.kind !== 'paper' && e.kind !== 'exploit') { impact(0.045, 0.06, 40); wave(e, 1.4, '#c9ffd9'); burst(e, 8, ENEMY_COLORS[e.kind] || '#ffffff', 6); }
    burst(e, 8, '#ffffff', 5);
  },
  hit: e => { impact(0.05, 0.07, 40); wave(e, 1.2, '#ffffff'); burst(e, 9, '#ffffff', 6); },
  tick: e => { impact(0.035, 0.03, 25); wave(e, 1, '#8ff0b0'); burst(e, 8, C.green, 5); }, warn,
  fizzle: e => burst(e, 5, { fire: '#f97316', exploit: '#e879f9' }[e.kind] || '#ffffff', 3), file: e => burst(e, 14, '#ef4444', 5),
  switch: e => { impact(0, 0.06, 40); wave({ ...e, y: e.y - 0.6 }, 3, '#7dffb0', true); burst(e, 16, C.green, 6); },
  warp: e => { wave(e, 2.6, '#e879f9'); burst(e, 12, '#e879f9', 6); }, warpIn: e => { wave(e, 2.6, '#7dd3fc'); burst(e, 10, '#7dd3fc', 6); }, coffee: e => burst(e, 10, '#d97706', 4),
  boom: e => { impact(0, 0.3, 120); wave({ ...e, y: e.y + 0.1 }, 5.5, '#ff8a3c', true); burst(e, 16, '#f97316', 9); },
  bossDown: e => { impact(0.14, 0.6, 400); slowmo = 0.9; const hot = e.kind === 'boss' ? '#ff8a3c' : '#e879f9'; wave(e, 6, '#ffd77d'); wave({ ...e, y: 0.1 }, 9, hot, true); for (const c of [C.gold, '#ffffff', hot]) burst(e, 18, c, 11); },
  clear: e => { burst(e, 30, C.gold, 8); finish(e.stage === 8 ? 'Zero-Day gepatcht!' : 'Testat erteilt!'); },
  levelup: e => burst(e, 24, C.gold, 7), reward: e => burst(e, 14, C.green, 6),
  door: openDoors, area: e => banner(e.text), alarm: () => $('area').classList.remove('show'),
};
function updateFx(dt) {
  for (const b of bits) {
    b.life -= dt; b.vy -= 18 * dt;
    b.m.position.x += b.vx * dt; b.m.position.y += b.vy * dt; b.m.position.z += b.vz * dt;
    b.m.scale.setScalar(clamp(b.life * 3, 0.01, 1));
    if (b.life <= 0) scene.remove(b.m);
  }
  for (const p of pops) {
    p.life -= dt; p.pos.y += dt * 1.4;
    const v = p.pos.clone().project(camera);
    p.el.style.transform = `translate(${(v.x + 1) / 2 * innerWidth}px, ${(1 - v.y) / 2 * innerHeight}px) translate(-50%, -50%)`;
    p.el.style.opacity = v.z > 1 ? 0 : clamp(p.life * 3, 0, 1);
    if (p.life <= 0) p.el.remove();
  }
  for (const v of waves) {
    v.life -= dt * 3.6;
    const k = 1 - clamp(v.life, 0, 1);
    v.m.scale.setScalar(v.size * (0.25 + 0.75 * (1 - (1 - k) ** 3)));
    v.m.material.opacity = (1 - k) ** 1.5;
    if (!v.lying) v.m.quaternion.copy(camera.quaternion);
    if (v.life <= 0) { scene.remove(v.m); v.m.material.dispose(); }
  }
  for (const v of warnings) {
    v.life -= dt;
    if (!v.e?.alive) v.life = 0;
    const k = 1 - clamp(v.life / T.windUp, 0, 1);
    if (v.e) v.m.position.set(v.e.x, v.e.y + v.e.h + 0.65, v.e.z);
    v.m.quaternion.copy(camera.quaternion);
    v.m.scale.setScalar(Math.min(1, k * 7) * (1 + Math.max(0, 0.5 - k * 2)));
    if (v.life <= 0) { scene.remove(v.m); v.m.geometry.dispose(); }
  }
  for (const list of [bits, pops, waves, warnings]) for (let i = list.length; i--;) if (list[i].life <= 0) list.splice(i, 1);
}

// ---------------------------------------------------------------------------
// Eingabe
// ---------------------------------------------------------------------------
// mode: 'menu' (Start, Pause, Testat), 'options', 'play', 'talk' oder 'skills'. Nur in 'play' läuft die Zeit.
let mode = 'menu', playing = false, started = false, yaw = 0, pitch = 0.32;
const keys = new Set();
const inp = { x: 0, z: 0, jump: false, jumpPressed: false, shootPressed: false };
const canvas = renderer.domElement;

function setMode(next) {
  mode = next;
  playing = next === 'play';
  keys.clear();
  releaseTouch();
  inp.jumpPressed = inp.shootPressed = false;
  for (const id of ['menu', 'options', 'talk', 'skills']) $(id).hidden = id !== next;
  document.body.classList.remove('menu', 'options', 'play', 'talk', 'skills');
  document.body.classList.add(next);
  document.body.classList.toggle('paused', started);
  if (playing) {
    started = true;
    $('hud').hidden = false;
    document.activeElement?.blur();
    lock();
  } else if (next !== 'talk') document.exitPointerLock?.();   // gibt es auf dem iPhone nicht
}
function sound() {
  if (!ac) {
    ac = new AudioContext();
    fxOut = ac.createGain();
    fxOut.gain.value = loud(opts.sound);
    fxOut.connect(ac.destination);
  }
  ac.resume();
}

function openMenu(title = 'Pause') {
  $('title').textContent = title;
  $('menu').classList.toggle('long', title.length > 8);
  $('sub').textContent = started || progress ? `Level ${levelOf(world.xp)}, ${world.xp} XP. ${tracker(world).title}` : 'Räum das Büro auf, bevor die Prüfung kommt';
  $('go').textContent = started ? 'Weiter' : progress ? 'Weiterspielen' : 'Spiel starten';
  $('new').textContent = 'Neues Spiel';
  $('new').hidden = !started && !progress;
  setMode('menu');
  $('go').focus();
}
// Testat eingesammelt: kurz jubeln lassen, dann das Menü
function finish(title) {
  setTimeout(() => { if (world.done && playing) openMenu(title); }, 1200);
}
function start(room, fresh = null) {
  enterRoom(world, room, fresh);
  buildRoom();
  yaw = 0; pitch = 0.32;
  prev = { ...world.P };
  setMode('play');
}
function toggleSound() {
  opts.muted = !opts.muted;
  applyOptions();
}
// Einstellungen gelten sofort, Musik und Geräusche sind im Fenster schon zu hören
function applyOptions() {
  if (ac) fxOut.gain.value = loud(opts.sound);
  if (musicOut) musicOut.gain.value = 2 * loud(opts.music);
  $('snd').textContent = opts.muted ? 'Ton: aus' : 'Ton: an';
  for (const el of $('options').querySelectorAll('input')) {
    const v = opts[el.name];
    if (el.type === 'checkbox') { el.checked = v; continue; }
    el.value = Math.round(v * 100);
    const text = el.name === 'speed' || v ? el.value + ' %' : 'aus';
    el.nextElementSibling.textContent = text;
    el.setAttribute('aria-valuetext', text);
    el.style.setProperty('--v', (el.value - el.min) / (el.max - el.min));
  }
  keepOptions();
}
$('options').addEventListener('input', e => {
  const el = e.target;
  opts[el.name] = el.type === 'checkbox' ? el.checked : el.value / 100;
  if (el.name === 'music' || el.name === 'sound') opts.muted = false;   // wer am Regler zieht, will etwas hören
  applyOptions();
  if (el.name === 'buzz' && el.checked) impact(0, 0.1, 120);
});
$('options').addEventListener('change', e => { if (e.target.name === 'sound') sfx.point(); });
$('opt').onclick = () => { sound(); setMode('options'); $('options').querySelector('input').focus(); };
function closeOptions() { setMode('menu'); $('opt').focus(); }
$('done').onclick = closeOptions;
$('snd').onclick = toggleSound;
$('go').onclick = () => { sound(); setMode('play'); };
$('new').onclick = () => {
  // überschreibt den Spielstand, deshalb zweimal drücken
  if ($('new').textContent === 'Neues Spiel') { $('new').textContent = 'Spielstand wirklich löschen?'; return; }
  sound();
  start('office', freshProgress());
};
$('new').onblur = () => { $('new').textContent = 'Neues Spiel'; };

// Taste und Text, auf dem Handy nur der Text
function keyed(key, text) {
  const k = document.createElement('kbd');
  k.textContent = key;
  return touch ? [text] : [k, text];
}
// Gespräch: eine Zeile nach der anderen
let lines = [], speech = 0;   // speech: so lange bewegt sich noch der Mund
function openTalk() {
  const t = talk(world);
  if (!t) return;
  $('who').textContent = t.name;
  $('role').textContent = t.role;
  lines = t.lines.slice();
  setMode('talk');
  nextLine();
}
function nextLine() {
  if (!lines.length) { setMode('play'); return; }
  $('line').textContent = lines.shift();
  speech = 0.5 + $('line').textContent.length / 24;
  $('more').replaceChildren(...keyed('E', lines.length ? 'Weiter' : 'Alles klar'));
  tone(520, 560, 0.05, 'triangle', 0.04);
}
$('talk').onclick = nextLine;

const ICONS = {
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM12 9v6M9 12h6',
  capacity: 'M3 8h15v8H3zM21 11v2M6 11v2M10 11v2',
  espresso: 'M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM16 10h2a2.5 2.5 0 0 1 0 5h-2M8 5V3M12 5V3',
  triple: 'M2 8l3 3 6-6M8 14l3 3 6-6M14 20l3 3 5-6',
  stomp: 'M12 3v11M7 10l5 5 5-5M4 20h16',
  double: 'M6 11l6-6 6 6M6 19l6-6 6 6',
  reflect: 'M4 7h11a5 5 0 0 1 0 10H6M9 13l-4 4 4 4',
  magnet: 'M6 4v8a6 6 0 0 0 12 0V4M6 8h4M14 8h4M10 4v8a2 2 0 0 0 4 0V4',
};
function openSkills() {
  setMode('skills');
  drawSkills();
  ($('list').querySelector('button:not([aria-disabled=true])') || $('back')).focus();
}
function drawSkills() {
  const points = pointsOf(world), level = levelOf(world.xp);
  $('points').textContent = points ? `Level ${level}. ${points === 1 ? '1 Punkt' : points + ' Punkte'} zu vergeben`
    : level < LEVELS.length ? `Level ${level}. Nächster Punkt bei ${LEVELS[level]} XP` : `Level ${level}, mehr geht nicht`;
  $('list').replaceChildren(...Object.entries(SKILLS).map(([id, k]) => {
    const b = document.createElement('button'), name = document.createElement('b'), text = document.createElement('span');
    name.textContent = k.name;
    text.textContent = k.text;
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${world.skills[id] ? 'M4 13l5 5L20 6' : ICONS[id]}"/></svg>`;
    b.append(name, text);
    if (world.skills[id]) b.setAttribute('aria-label', `${k.name}, gelernt. ${k.text}`);
    b.className = world.skills[id] ? 'skill has' : 'skill';
    b.setAttribute('aria-disabled', String(!!world.skills[id] || !points));   // bleibt fokussierbar, damit man alles lesen kann
    b.onclick = () => {
      if (!learn(world, id)) return;
      drawSkills();
      $('list').children[Object.keys(SKILLS).indexOf(id)].focus();
    };
    return b;
  }));
}
$('back').onclick = () => setMode('play');

// Klappt nicht immer sofort, etwa direkt nach Esc. Dann dreht die Kamera bei gedrückter rechter Maustaste,
// und der nächste Klick versucht es erneut.
function lock() { if (!touch) canvas.requestPointerLock?.()?.catch?.(() => {}); }
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && playing) openMenu(); });
addEventListener('blur', () => { if (playing) openMenu(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden && playing) openMenu();
  if (document.hidden) ac?.suspend(); else ac?.resume();   // sonst rauscht die Lüftung im Hintergrund weiter
});

// Pfeiltasten und Steuerkreuz wandern durch die Knöpfe des offenen Fensters
function moveFocus(by) {
  const all = [...$(mode).querySelectorAll('button, input')].filter(b => !b.hidden);
  if (all.length) all[(all.indexOf(document.activeElement) + by + all.length) % all.length].focus();
}
// Pausetaste: aus dem Spiel ins Menü, aus jedem Fenster zurück ins Spiel, aus den Einstellungen ins Menü
function togglePause() {
  if (mode === 'options') closeOptions();
  else if (playing) openMenu(); else if (started && mode !== 'talk') setMode('play');
}

addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (mode === 'talk') {
    if (!e.repeat && ['KeyE', 'Space', 'Enter'].includes(e.code)) nextLine();
    e.preventDefault();
    return;
  }
  if (e.code === 'KeyM' && !e.repeat) toggleSound();
  if ((e.code === 'KeyP' || (e.code === 'Escape' && (playing || mode === 'skills' || mode === 'options'))) && !e.repeat) { togglePause(); return; }
  if (!playing) {
    const by = { ArrowDown: 1, ArrowUp: -1 }[e.code];
    if (by) { moveFocus(by); e.preventDefault(); }
    return;
  }
  if (/^(Space|Arrow|Tab)/.test(e.code)) e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'Tab') { openSkills(); return; }
  if (e.code === 'KeyE') { openTalk(); return; }
  keys.add(e.code);
  if (e.code === 'Space') inp.jumpPressed = true;
  if (e.code === 'KeyX') inp.shootPressed = true;
});
addEventListener('keyup', e => keys.delete(e.code));
canvas.addEventListener('mousedown', e => {
  if (!playing || performance.now() - lastTouch < 800) return;   // Browser schicken nach einer Berührung noch Mausklicks hinterher
  if (e.button === 0) inp.shootPressed = true;
  if (!document.pointerLockElement) lock();
});
canvas.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousemove', e => {
  if (Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return;   // Browser melden beim Sperren der Maus manchmal Sprünge
  if (playing && (document.pointerLockElement || e.buttons & 2)) look(e.movementX * 0.0026, e.movementY * 0.0022);
});
function look(dx, dy) { yaw -= dx * opts.speed; pitch = clamp(pitch + dy * opts.speed * (opts.flip ? -1 : 1), -0.35, 1.25); }

// Touch: linke Seite Stick, wo der Daumen aufsetzt, rechte Seite dreht die Kamera, dazu Knöpfe
let stick = null, lookAt = null, jumpHeld = false, lastTouch = -1e9;
const STICK = 52;   // Ausschlag in Pixeln
function releaseTouch() {
  stick = lookAt = null;
  jumpHeld = false;
  $('stick').hidden = true;
  for (const b of document.querySelectorAll('#touch .down')) b.classList.remove('down');
}
addEventListener('pointerdown', e => {
  padUsed = false;
  if (e.pointerType !== 'touch') return;
  lastTouch = performance.now();
  if (!touch) { touch = true; document.body.classList.add('touch'); hud = ''; }
}, true);
canvas.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'touch' || !playing) return;
  e.preventDefault();
  if (e.clientX < innerWidth * 0.45) {
    if (stick) return;
    stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0 };
    $('stick').hidden = false;
    $('stick').style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
    $('knob').style.transform = '';
  } else if (!lookAt) lookAt = { id: e.pointerId, x: e.clientX, y: e.clientY };
});
addEventListener('pointermove', e => {
  if (stick?.id === e.pointerId) {
    const dx = e.clientX - stick.x0, dy = e.clientY - stick.y0, k = Math.min(1, STICK / (Math.hypot(dx, dy) || 1));
    $('knob').style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    stick.x = dx * k / STICK; stick.y = dy * k / STICK;
    if (Math.hypot(stick.x, stick.y) < 0.15) stick.x = stick.y = 0;
  } else if (lookAt?.id === e.pointerId) {
    look((e.clientX - lookAt.x) * 0.0065, (e.clientY - lookAt.y) * 0.005);
    lookAt.x = e.clientX; lookAt.y = e.clientY;
  }
});
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, e => {
  if (stick?.id === e.pointerId) { stick = null; $('stick').hidden = true; }
  if (lookAt?.id === e.pointerId) lookAt = null;
});
// Reagieren beim Aufsetzen, nicht erst beim Loslassen. Springen: länger halten = höher
function touchButton(id, down, up) {
  const b = $(id);
  b.addEventListener('pointerdown', e => { e.preventDefault(); if (!playing) return; b.classList.add('down'); down(); });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(type, () => { b.classList.remove('down'); up?.(); });
  b.addEventListener('contextmenu', e => e.preventDefault());
}
touchButton('tJump', () => { inp.jumpPressed = jumpHeld = true; }, () => { jumpHeld = false; });
touchButton('tShoot', () => { inp.shootPressed = true; });
$('tPause').onclick = () => openMenu();
$('prompt').onclick = openTalk;
$('hint').onclick = $('xpbox').onclick = () => { if (playing) openSkills(); };

const padWas = {};
function readInput(dt) {
  const k = (...c) => c.some(x => keys.has(x)) ? 1 : 0;
  let rx = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), fw = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown');
  inp.jump = keys.has('Space') || jumpHeld;
  if (stick && playing) {
    rx += stick.x; fw -= stick.y;
    if (!lookAt) look(stick.x * 1.3 * dt, 0);   // Kamera schwenkt beim Laufen zur Seite mit, spart den zweiten Daumen
  }
  const pad = [...navigator.getGamepads()].find(p => p?.connected && p.mapping === 'standard');
  if (pad) {
    const dead = v => Math.abs(v) < 0.15 ? 0 : v;
    if (pad.buttons.some(b => b.pressed)) padUsed = true;
    const pressed = b => { const now = pad.buttons[b].pressed, hit = now && !padWas[b]; padWas[b] = now; return hit; };
    const [a, back, x, y, select, menu, up, down, left, right] = [0, 1, 2, 3, 8, 9, 12, 13, 14, 15].map(pressed);
    if (menu) { togglePause(); return; }
    if (mode === 'talk') { if (a || y) nextLine(); }
    else if (!playing) {
      if (up || down) moveFocus(down ? 1 : -1);
      const el = document.activeElement;
      if (el?.type === 'range') {
        if (left || right) { if (right) el.stepUp(); else el.stepDown(); for (const type of ['input', 'change']) el.dispatchEvent(new Event(type, { bubbles: true })); }
      } else if (a) el?.click?.();
      if (back && (started || mode === 'options')) togglePause();
    } else if (y) openTalk();
    else if (select) openSkills();
    else {
      rx += dead(pad.axes[0]); fw -= dead(pad.axes[1]);
      look(dead(pad.axes[2]) * 2.8 * dt, dead(pad.axes[3]) * 1.8 * dt);
      if (a) inp.jumpPressed = true;
      if (x) inp.shootPressed = true;
      inp.jump ||= pad.buttons[0].pressed;
    }
  }
  const l = Math.max(1, Math.hypot(rx, fw));
  rx /= l; fw /= l;
  // Kamera blickt bei yaw 0 nach -z
  inp.x = rx * Math.cos(yaw) - fw * Math.sin(yaw);
  inp.z = -rx * Math.sin(yaw) - fw * Math.cos(yaw);
}

// ---------------------------------------------------------------------------
// Bild
// ---------------------------------------------------------------------------
const views = new Map();
function syncView(o, make) {
  let v = views.get(o);
  if (!v) { v = make(); views.set(o, v); scene.add(v); }
  v.userData.seen = true;
  v.position.set(o.x, o.y, o.z);
  return v;
}
// Lebende Objekte behalten Geometrie und Umriss für sich, deshalb beim Entfernen freigeben
function dropUnseen() {
  for (const [o, v] of views) {
    if (!v.userData.seen) { scene.remove(v); v.traverse(m => m.geometry?.dispose()); views.delete(o); }
    v.userData.seen = false;
  }
}

const tint = new THREE.Color(), eye = new THREE.Vector3(), focus = new THREE.Vector3(world.P.x, 1.5, world.P.z);
const shot = { x: 0, y: 0, z: 0, yaw: Math.PI, pitch: 0, dist: 4, shift: 0, drop: 0 }, look0 = new THREE.Vector3();
const flash = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 1.6, 1.5) });   // Treffer: der Gegner blitzt kurz hell auf
const BOSSES = { boss: ['Major Incident', 'Alle Systeme brennen!'], zeroday: ['Zero-Day', 'Unbekannt. Ungepatcht. Unberechenbar.'] };
let camDist = 3.7, hud = '', cine = 1;
// dt steht in Pausen still, real läuft weiter
function draw(dt, mix, real) {
  const P = world.P, t = world.time, now = performance.now() / 1000;
  const at = { x: prev.x + (P.x - prev.x) * mix, y: prev.y + (P.y - prev.y) * mix, z: prev.z + (P.z - prev.z) * mix };
  hero.position.set(at.x, at.y, at.z);
  const facing = mode === 'talk' && npcNear(world);
  hero.rotation.y = turn(hero.rotation.y, facing ? Math.atan2(facing.x - at.x, facing.z - at.z) : P.face, 1 - Math.exp(-(facing ? real * 0.5 : playing ? dt : 1) * 18));
  hero.userData.update(mode === 'talk' ? { ...P, vx: 0, vz: 0 } : P, playing ? t : now, real);   // im Gespräch bleibt er stehen, auch wenn er angerannt kam

  const gy = groundBelow(world, at.x, at.y, at.z), show = gy !== null && at.y - gy > 0.15;
  landing.visible = landingRing.visible = show;
  if (show) { landing.position.set(at.x, gy + 0.02, at.z); landingRing.position.set(at.x, gy + 0.03, at.z); }

  for (const e of world.enemies) {
    const v = syncView(e, () => {
      const m = makeEnemy(e.kind);
      m.userData.onStep = () => { const out = e.area === world.area && place(e.x, e.z, 12, 0.8); if (out) footstep(e, 0.8, out); };
      return m;
    });
    if (e.alive) {
      v.userData.update(e, P);
      if (e.hitT > 0) {   // zuckt vom Treffer weg und federt zurück, seine wirkliche Position bleibt
        const k = e.hitT / 0.25, push = Math.sin(k ** 2 * Math.PI) * (e.boss ? 0.3 : 0.45);
        v.position.x += e.kx * push; v.position.z += e.kz * push;
      }
      if (e.boss && e.inv > 0 && Math.sin(t * 50) > 0.4) v.visible = false; else if (e.kind === 'boss') v.visible = true;
    } else {
      const k = clamp(e.deadT / e.deadMax, 0, 1);
      v.visible = true;
      if (e.stomped) v.scale.set(1 + (1 - k) * 0.6, 0.12 + k * 0.4, 1 + (1 - k) * 0.6);
      else {   // vom Haken getroffen: fliegt im Bogen davon
        const u = 1 - k, far = e.boss || e.kind === 'copy' ? 0 : 2.6;
        v.position.x += e.kx * u * far; v.position.z += e.kz * u * far; v.position.y += Math.sin(u * Math.PI * 0.8) * far * 0.45;
        v.rotation.x = -u * (far ? 5 : 0);
        v.scale.setScalar(k * (1.6 - k * 0.6) + 0.01);
      }
    }
    const lit = e.alive ? e.hitT > 0.17 : e.deadMax - e.deadT < 0.07;
    if (lit !== !!v.userData.lit) {
      v.userData.lit = lit;
      v.traverse(m => { if (m.isMesh) { m.userData.own ??= m.material; m.material = lit ? flash : m.userData.own; } });
    }
  }
  const boss = world.boss, lands = !boss?.alive || boss.area !== world.area ? null : boss.goneT > 0 ? boss.next : boss.kind === 'boss' && !boss.onGround ? [boss.x, boss.z] : null;
  bossRing.visible = !!lands;      // wo der Major Incident landet oder der Zero-Day auftaucht
  if (lands) { bossRing.position.set(lands[0], (groundBelow(world, lands[0], boss.y + 1, lands[1]) ?? 0) + 0.05, lands[1]); bossRing.material.color.set(boss.kind === 'boss' ? '#ef4444' : '#e879f9'); }
  for (const q of world.eshots) {
    const v = syncView(q, () => makeEnemyShot(q.kind));
    v.position.y += q.h / 2;
    v.userData.update(q);
  }
  for (const it of world.items) {
    const v = syncView(it, () => makeItem(it.kind));
    v.visible = true;
    v.userData.update(it);
    if (it.kind === 'point' && v.position.distanceToSquared(camera.position) < 9) v.visible = false;   // nicht riesig vor der Linse
  }
  speech = Math.max(0, speech - real);
  for (const n of world.room.npcs || []) syncView(n, () => makeNpc(n.id)).userData.update(n, P, now, real, hasNews(world, n.id), n === facing && speech > 0);
  target.visible = false;
  for (const s of world.shots) {
    const v = syncView(s, makeCheck);
    v.position.y += s.h / 2;
    v.quaternion.copy(camera.quaternion);
    v.rotateZ(Math.sin(s.t * 30) * 0.25);
    if (s.target?.alive) {
      const y = groundBelow(world, s.target.x, s.target.y + 0.1, s.target.z);
      if (y !== null) { target.visible = true; target.position.set(s.target.x, y + 0.04, s.target.z); }
    }
  }
  dropUnseen();

  // Kamera: folgt waagrecht direkt, senkrecht weich, und rückt vor Kisten und Böden näher heran
  const soft = 1 - Math.exp(-dt * 7);
  focus.set(at.x, focus.y + (at.y + 1.5 - focus.y) * soft, at.z);
  // Im Startbild und im Gespräch übernimmt die Regie: scene mischt von der Spielkamera dorthin
  const other = mode === 'talk' ? npcNear(world) : null, title = !started && (mode === 'menu' || mode === 'options');
  if (other) {
    const mx = (at.x + other.x) / 2, mz = (at.z + other.z) / 2, side = Math.atan2(other.x - at.x, other.z - at.z) + Math.PI / 2;
    const roomAt = a => camRoom({ x: mx, y: 1.32, z: mz }, { x: Math.sin(a), y: 0.06, z: Math.cos(a) }, 3.5);
    let turned = Math.cos(yaw - side) < 0 ? side + Math.PI : side;         // von der Seite, auf der die Kamera schon steht,
    if (roomAt(turned) < Math.min(3.4, roomAt(turned + Math.PI))) turned += Math.PI;   // außer dort steht etwas im Weg
    Object.assign(shot, { x: mx, y: 1.32, z: mz, yaw: turned + Math.sin(yaw - turned) * 0.35, pitch: 0.06, dist: 3.5, shift: 0, drop: 0.1 });
  } else if (title) Object.assign(shot, { x: at.x, y: 1.2, z: at.z, yaw: Math.PI + 0.5 + Math.sin(now * 0.25) * (calm ? 0 : 0.16), pitch: 0.03, dist: 3.7, shift: camera.aspect > 1 ? 0.2 : 0, drop: camera.aspect > 1 ? 0 : 0.2 });
  cine += ((other || title ? 1 : 0) - cine) * (1 - Math.exp(-real * 4));
  const mix2 = (a, b) => a + (b - a) * cine;
  const cy = turn(yaw, shot.yaw, cine), cp = mix2(pitch, shot.pitch);
  look0.set(mix2(focus.x, shot.x), mix2(focus.y, shot.y), mix2(focus.z, shot.z));
  const back = { x: Math.sin(cy) * Math.cos(cp), y: Math.sin(cp), z: Math.cos(cy) * Math.cos(cp) }, reach = mix2(7.3, shot.dist);
  const free = camRoom(look0, back, reach);
  camDist = free < camDist ? free : camDist + (free - camDist) * (1 - Math.exp(-real * 7));
  punch *= Math.exp(-real * 14);
  camera.position.copy(eye.copy(look0).addScaledVector(back, camDist * (1 - Math.min(0.5, punch) * 0.12)));   // ruckt beim Treffer kurz heran
  camera.lookAt(look0.x - back.x, look0.y - back.y, look0.z - back.z);   // Punkt dahinter, sonst kippt der Blick, wenn sie ganz nah ist
  hero.visible = camDist > 1;                                      // mit dem Rücken zur Wand schaut man an ihm vorbei
  if (cine > 0.002) camera.setViewOffset(innerWidth, innerHeight, -shot.shift * cine * innerWidth, shot.drop * cine * innerHeight, innerWidth, innerHeight);
  else if (camera.view?.enabled) camera.clearViewOffset();
  shake = Math.max(0, shake - dt);
  if (shake) camera.position.add(eye.set(Math.sin(t * 71), Math.sin(t * 83), Math.sin(t * 97)).multiplyScalar(shake * 0.5));
  // Licht des Bereichs, weich übergeblendet
  const mood = MOODS[world.area === 'server' && serverDown(world) ? 'serverOff' : world.area] || MOODS.lobby, k = 1 - Math.exp(-real * 2.5);
  hemi.color.lerp(tint.set(mood[0]), k); hemi.groundColor.lerp(tint.set(mood[1]), k); hemi.intensity += (mood[2] - hemi.intensity) * k;
  sun.color.lerp(tint.set(mood[3]), k); sun.intensity += (mood[4] - sun.intensity) * k;
  fill.position.copy(camera.position); fill.target.position.copy(focus);
  scene.environmentIntensity += (mood[7] - scene.environmentIntensity) * k;
  // Beim Bereichswechsel gehen die Lampen aus, ziehen um und gehen wieder an
  const spots = lamps[litArea] || [], here = litArea === world.area;
  if (!here && pools.every(p => p.intensity < 1)) {
    litArea = world.area;
    (lamps[litArea] || []).forEach(([x, y, z], i) => pools[i].position.set(x, y - 0.5, z));
  }
  pools.forEach((p, i) => { p.color.set(mood[5]); p.intensity += ((here && spots[i] ? mood[6] * (spots.length === 1 ? 2.2 : 1) : 0) - p.intensity) * (1 - Math.exp(-real * 6)); });
  fireLight.color.set(boss?.kind === 'zeroday' ? '#d946ef' : '#ff8a3c');
  fireLight.intensity = boss?.alive && boss.area === world.area && !(boss.goneT > 0) ? 30 + Math.sin(t * 13) * 7 : 0;
  if (fireLight.intensity) fireLight.position.set(boss.x, boss.y + 2, boss.z);
  sky.position.copy(camera.position);
  roomView.userData.update?.(now, world);
  for (const g of closing) if (g.position.y > -4.2) g.position.y -= dt * 3; else g.visible = false;

  sun.position.set(at.x + 9, at.y + 26, at.z + 7);
  sun.target.position.set(at.x, at.y, at.z);
  updateFx(dt);

  post.hurt = Math.max(0, post.hurt - real * 2.2);

  const state = saveOf(world) + P.lives;
  if (state !== hud) {
    hud = state;
    const level = levelOf(world.xp), next = LEVELS[level], from = LEVELS[level - 1], points = pointsOf(world), quest = tracker(world);
    $('lives').innerHTML = Array.from({ length: maxLives(world) }, (_, i) => `<svg viewBox="0 0 21 24" class="${i < P.lives ? '' : 'off'}"><path d="M10.5 0 21 3.6v8.200c0 6.300-4.6 10.6-10.5 12.200C4.6 22.400 0 18.100 0 11.800V3.6z"/></svg>`).join('');
    $('lives').setAttribute('aria-label', P.lives + ' Schilde');
    $('level').textContent = level;
    $('xpbox').setAttribute('aria-label', 'Level ' + level);
    $('xp').textContent = next ? `${world.xp} / ${next} XP` : `${world.xp} XP`;
    $('xpbox').style.setProperty('--xp', next ? (world.xp - from) / (next - from) : 1);
    $('hint').hidden = points < 1;
    $('hint').textContent = (points === 1 ? '1 Skillpunkt' : points + ' Skillpunkte') + (touch ? ' vergeben' : ': Tab');
    $('prompt').replaceChildren(...keyed('E', 'Reden'));
    $('quest').replaceChildren(...[quest, ...sideTrackers(world)].flatMap(q => [q.title, ...q.lines].map((text, i) => {
      const el = document.createElement(i ? 'div' : 'b'), goal = text.match(/^(\d+)\/(\d+) (.*)/);
      if (!goal) { el.textContent = text; return el; }
      const [, n, all, what] = goal, count = document.createElement('em');
      count.textContent = `${n}/${all}`;
      el.className = n === all ? 'goal full' : 'goal';
      el.style.setProperty('--done', n / all);
      el.append(what, count, document.createElement('i'));
      return el;
    })));
    $('quest').hidden = !world.room.npcs;
  }
  $('cap').style.transform = `scaleX(${P.cap / maxCap(world)})`;
  $('cap').classList.toggle('low', P.cap < 30);
  $('prompt').hidden = !playing || !npcNear(world);
  $('touch').hidden = !playing;
  const fight = boss?.alive && boss.area === world.area;
  $('bossbar').hidden = !fight;
  if (fight) {
    $('bosshp').style.transform = `scaleX(${boss.hp / boss.maxHp})`;
    const [name, sub] = BOSSES[boss.kind];
    if ($('bossname').textContent !== name) { $('bossname').textContent = $('introname').textContent = name; $('introsub').textContent = sub; }
  }
  $('intro').hidden = !(world.introT > 0);
  dust.material.uniforms.t.value = now;
  renderer.info.reset();
  post.render(scene, camera);
}

// Schafft das Gerät keine 50 Bilder je Sekunde, geht es eine Stufe hinunter: erst gröber, dann ohne Spiegelung, dann noch gröber.
// Läuft es wieder flüssig, probiert pace() die nächste Stufe hinauf. Geht das schief, wartet es bis zum nächsten Versuch doppelt so lang.
const fullSharp = Math.min(sharp, Math.sqrt(MAX_PIXELS / (innerWidth * innerHeight)));
const STAGES = [[fullSharp, true], [Math.max(1, fullSharp - 0.25), true], [Math.min(1, fullSharp), true], [Math.min(1, fullSharp), false], [0.8, false]]
  .map(([s, fine]) => [s, fine && !touch]).filter(([s, fine], i, all) => !i || s !== all[i - 1][0] || fine !== all[i - 1][1]);
let stage = 0, times = [], good = 0, patience = 6, tried = false;
function setStage(n) {
  stage = n; good = 0; times = [];
  [sharp, post.fine] = STAGES[n];
  resize();
}
function pace(ms) {
  if (!playing || document.hidden || ms > 250) return;
  if (times.push(ms) < 90) return;
  const usual = times.sort((a, b) => a - b)[45];            // das mittlere Bild, einzelne Hänger zählen nicht
  times = [];
  if (usual >= 20) {
    if (tried) patience *= 2;
    tried = false;
    if (stage < STAGES.length - 1) setStage(stage + 1);
  } else if (usual > 17.5) good = 0;
  else if (tried) { tried = false; patience = 6; }          // die höhere Stufe hält
  else if (stage && ++good >= patience) { tried = true; setStage(stage - 1); }
}

let last = performance.now(), acc = 0, prev = { ...world.P };
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  pace(now - last);
  last = now;
  readInput(dt);
  frozen = Math.max(0, frozen - dt);
  slowmo = Math.max(0, slowmo - dt);
  const flow = !playing || frozen ? 0 : slowmo ? dt * 0.3 : dt;       // Zeit, die im Spiel vergeht
  if (playing) for (acc += flow; acc >= STEP; acc -= STEP) {
    const P = world.P, before = { x: P.x, y: P.y, z: P.z };
    step(world, inp);
    // nach einem Neustart oder Sturz in die Grube nicht quer durch den Raum gleiten
    prev = Math.hypot(world.P.x - before.x, world.P.y - before.y, world.P.z - before.z) > 1 ? { ...world.P } : before;
  }
  for (const e of world.events.splice(0)) {
    sfx[e.type]?.(e);
    FX[e.type]?.(e);
    if (e.text && e.type !== 'area') popup(e, e.text, e.type === 'hurt' ? '#fca5a5' : e.type === 'empty' ? C.indigoL : null);
  }
  autosave();
  music();
  ambience(dt);
  draw(flow, playing ? acc / STEP : 1, dt);
}
requestAnimationFrame(frame);
$('go').disabled = false;
applyOptions();
openMenu('AGPMan');
$('title').insertAdjacentHTML('beforeend', '<sup>RPG</sup>');
