// Darstellung, Eingabe und Ton. Die Regeln stehen in sim.js.
import * as THREE from './vendor/three.module.js';
import { C, makeCheck, makeEnemy, makeEnemyShot, makeHero, makeItem, mat, turn } from './models.js';
import { createWorld, enterRoom, groundBelow, raycast, step, STEP, T } from './sim.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const world = createWorld();
window.agp = { world, T };   // zum Ausprobieren in der Konsole, agp.info zählt Zeichenaufrufe

// ---------------------------------------------------------------------------
// Szene
// ---------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.shadowMap.enabled = true;
agp.info = renderer.info;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#312e81');
scene.fog = new THREE.Fog('#312e81', 30, 75);
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 120);
scene.add(new THREE.HemisphereLight('#e0e7ff', '#4b4a6b', 1.9));
const sun = new THREE.DirectionalLight('#fff3dc', 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 70 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);
function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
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
let roomView = null, walls = [], obstacles = [];
function buildRoom() {
  if (roomView) { scene.remove(roomView); roomView.traverse(m => { m.geometry?.dispose(); m.material?.dispose(); }); }
  scene.add(roomView = new THREE.Group());
  walls = [];
  obstacles = world.room.solids.filter(s => s.kind !== 'wall');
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
    if (s.kind === 'wall') walls.push([s, m]);
  }
}
buildRoom();

const hero = makeHero();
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
// Ton: Effekte unverändert aus agpman.js
// ---------------------------------------------------------------------------
let ac = null, muted = false;
function tone(f0, f1, dur, type = 'square', vol = 0.06, delay = 0) {
  if (!ac || muted) return;
  const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(ac.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}
const sfx = {
  jump: () => tone(320, 680, 0.14, 'square', 0.04),
  stomp: () => { tone(520, 110, 0.16, 'triangle', 0.12); tone(1400, 700, 0.08, 'sine', 0.04, 0.02); },
  shoot: () => { tone(700, 1400, 0.06, 'square', 0.025); tone(1400, 1800, 0.05, 'sine', 0.02, 0.05); },
  zap: () => tone(300, 90, 0.12, 'triangle', 0.08),
  hurt: () => tone(240, 70, 0.4, 'sawtooth', 0.07),
  empty: () => tone(160, 120, 0.1, 'square', 0.04),
  over: () => [392, 330, 262, 196].forEach((f, i) => tone(f, f * 0.97, 0.3, 'triangle', 0.08, i * 0.22)),
  tick: () => { tone(1500, 2600, 0.12, 'sine', 0.06); tone(2200, 3200, 0.1, 'sine', 0.03, 0.06); },
  hit: () => tone(420, 160, 0.1, 'square', 0.05),
  throw: () => tone(500, 300, 0.1, 'triangle', 0.035),
  boom: () => { tone(140, 40, 0.45, 'sawtooth', 0.09); tone(90, 30, 0.5, 'triangle', 0.1, 0.03); },
  alarm: () => [880, 660, 880, 660].forEach((f, i) => tone(f, f, 0.14, 'square', 0.04, i * 0.16)),
  bossDown: () => { sfx.boom(); [262, 330, 392, 523, 659, 784, 1046].forEach((f, i) => tone(f, f, 0.18, 'square', 0.05, i * 0.09)); },
  clear: () => [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, f, 0.2, 'square', 0.045, i * 0.11)),
  coffee: () => sfx.wave(),
  wave: () => [660, 880, 1100].forEach((f, i) => tone(f, f * 1.05, 0.1, 'triangle', 0.07, i * 0.07)),
};

// ---------------------------------------------------------------------------
// Effekte
// ---------------------------------------------------------------------------
let shake = 0;
const ENEMY_COLORS = { bug: '#ef4444', vuln: '#f97316', incident: '#facc15', finding: '#94a3b8', checklist: C.green };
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
  pops.push({ el, pos: new THREE.Vector3(at.x, at.y + 0.9, at.z), life: 1.1 });
}
const FX = {
  jump: e => burst(e, 5, C.indigoL, 2), land: e => burst(e, 6, C.indigoLL, 2.5), puff: e => burst(e, 5, C.green, 3.5),
  hurt: e => burst(e, 12, '#f87171', 6),
  stomp: e => { burst(e, 10, '#ffffff', 7); burst(e, 8, ENEMY_COLORS[e.kind] || '#ffffff', 5); },
  hit: e => burst(e, 7, '#ffffff', 5), tick: e => burst(e, 8, C.green, 5),
  fizzle: e => burst(e, 5, e.kind === 'fire' ? '#f97316' : '#ffffff', 3), coffee: e => burst(e, 10, '#d97706', 4),
  boom: e => { shake = 0.3; burst(e, 16, '#f97316', 9); },
  bossDown: e => { shake = 0.6; for (const c of [C.gold, '#ffffff', '#f97316']) burst(e, 18, c, 11); },
  clear: e => { burst(e, 30, C.gold, 8); finish(); },
};
FX.zap = FX.stomp;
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
  for (const list of [bits, pops]) for (let i = list.length; i--;) if (list[i].life <= 0) list.splice(i, 1);
}

// ---------------------------------------------------------------------------
// Eingabe
// ---------------------------------------------------------------------------
let playing = false, yaw = 0, pitch = 0.32;
const keys = new Set();
const inp = { x: 0, z: 0, jump: false, jumpPressed: false, shootPressed: false };
const canvas = renderer.domElement;

function setPlaying(on) {
  playing = on;
  keys.clear();
  inp.jumpPressed = inp.shootPressed = false;
  $('menu').hidden = on;
  if (on) {
    $('hud').hidden = false;
    ac ??= new AudioContext();
    ac.resume();
    lock();
    $('go').blur();
  } else {
    $('title').textContent = 'Pause';
    $('sub').textContent = `${world.xp} XP gesammelt`;
    $('go').textContent = 'Weiter';
    $('go').hidden = false;
    document.exitPointerLock();
    $('go').focus();
  }
}
// Testat eingesammelt: kurz jubeln lassen, dann das Menü mit der Raumwahl
function finish() {
  setTimeout(() => {
    if (!world.done || !playing) return;
    setPlaying(false);
    $('title').textContent = 'Testat erteilt!';
    $('go').hidden = true;
    $('boss').focus();
  }, 900);
}
function start(room) {
  enterRoom(world, room);
  buildRoom();
  yaw = 0; pitch = 0.32;
  prev = { ...world.P };
  setPlaying(true);
}
// Klappt nicht immer sofort, etwa direkt nach Esc. Dann dreht die Kamera bei gedrückter rechter Maustaste,
// und der nächste Klick versucht es erneut.
function lock() { canvas.requestPointerLock()?.catch?.(() => {}); }
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && playing) setPlaying(false); });
addEventListener('blur', () => { if (playing) setPlaying(false); });
// Vor dem ersten Start und nach dem Testat gibt es nichts fortzusetzen
function togglePause() { if (playing || !$('go').hidden) setPlaying(!playing); }
$('go').onclick = () => setPlaying(true);
$('test').onclick = () => start('test');
$('boss').onclick = () => start('boss');

addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === 'KeyM' && !e.repeat) muted = !muted;
  if (e.code === 'KeyP' && !e.repeat) { togglePause(); return; }
  if (!playing) return;
  if (e.code === 'Escape') { setPlaying(false); return; }
  if (/^(Space|Arrow)/.test(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Space') inp.jumpPressed = true;
  if (e.code === 'KeyX') inp.shootPressed = true;
});
addEventListener('keyup', e => keys.delete(e.code));
canvas.addEventListener('mousedown', e => {
  if (!playing) return;
  if (e.button === 0) inp.shootPressed = true;
  if (!document.pointerLockElement) lock();
});
canvas.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousemove', e => {
  if (Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return;   // Browser melden beim Sperren der Maus manchmal Sprünge
  if (playing && (document.pointerLockElement || e.buttons & 2)) look(e.movementX * 0.0026, e.movementY * 0.0022);
});
function look(dx, dy) { yaw -= dx; pitch = clamp(pitch + dy, -0.35, 1.25); }

const padWas = {};
function readInput(dt) {
  const k = (...c) => c.some(x => keys.has(x)) ? 1 : 0;
  let rx = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), fw = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown');
  inp.jump = keys.has('Space');
  const pad = [...navigator.getGamepads()].find(p => p?.connected && p.mapping === 'standard');
  if (pad) {
    const dead = v => Math.abs(v) < 0.15 ? 0 : v;
    const pressed = b => { const now = pad.buttons[b].pressed, hit = now && !padWas[b]; padWas[b] = now; return hit; };
    const [a, x, menu] = [pressed(0), pressed(2), pressed(9)];
    if (menu) { togglePause(); return; }
    if (playing) {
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

const eye = new THREE.Vector3(), focus = new THREE.Vector3(world.P.x, 1.5, world.P.z);
let camDist = 7, hud = '';
function draw(dt, mix) {
  const P = world.P, t = world.time;
  const at = { x: prev.x + (P.x - prev.x) * mix, y: prev.y + (P.y - prev.y) * mix, z: prev.z + (P.z - prev.z) * mix };
  hero.position.set(at.x, at.y, at.z);
  hero.rotation.y = turn(hero.rotation.y, P.face, 1 - Math.exp(-dt * 18));
  hero.userData.update(P, t, dt);

  const gy = groundBelow(world, at.x, at.y, at.z), show = gy !== null && at.y - gy > 0.15;
  landing.visible = landingRing.visible = show;
  if (show) { landing.position.set(at.x, gy + 0.02, at.z); landingRing.position.set(at.x, gy + 0.03, at.z); }

  for (const e of world.enemies) {
    const v = syncView(e, () => makeEnemy(e.kind));
    if (e.alive) {
      v.userData.update(e, P);
      if (e.hitT > 0) v.position.x += Math.sin(t * 90) * 0.06;
      if (e.kind === 'boss') v.visible = !(e.inv > 0 && Math.sin(t * 50) > 0.4);
    } else {
      const k = clamp(e.deadT / e.deadMax, 0, 1);
      v.visible = true;
      if (e.stomped) v.scale.set(1 + (1 - k) * 0.6, 0.12 + k * 0.4, 1 + (1 - k) * 0.6);
      else v.scale.setScalar(k * (1.6 - k * 0.6) + 0.01);
    }
  }
  const boss = world.boss, by = boss?.alive && !boss.onGround ? groundBelow(world, boss.x, boss.y, boss.z) : null;
  bossRing.visible = by !== null;
  if (by !== null) bossRing.position.set(boss.x, by + 0.05, boss.z);
  for (const q of world.eshots) {
    const v = syncView(q, () => makeEnemyShot(q.kind));
    v.position.y += q.h / 2;
    v.userData.update(q);
  }
  for (const it of world.items) syncView(it, () => makeItem(it.kind)).userData.update(it);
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
  const back = { x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: Math.cos(yaw) * Math.cos(pitch) };
  const free = Math.max(1, raycast(obstacles, focus, back, 7.3) - 0.3);
  camDist = free < camDist ? free : camDist + (free - camDist) * soft;
  camera.position.copy(eye.copy(focus).addScaledVector(back, camDist));
  camera.lookAt(focus);
  shake = Math.max(0, shake - dt);
  if (shake) camera.position.add(eye.set(Math.sin(t * 71), Math.sin(t * 83), Math.sin(t * 97)).multiplyScalar(shake * 0.5));
  // Zimmerwände halten die Kamera nicht auf, sondern verschwinden, solange sie die Sicht verdecken
  for (const [s, m] of walls) m.visible = raycast([s], focus, back, camDist + 0.5) === camDist + 0.5;

  sun.position.set(at.x + 9, at.y + 26, at.z + 7);
  sun.target.position.set(at.x, at.y, at.z);
  updateFx(dt);

  const state = P.lives + '|' + world.xp;
  if (state !== hud) {
    hud = state;
    $('lives').innerHTML = Array.from({ length: Math.max(T.lives, P.lives) }, (_, i) => i < P.lives ? '🛡️' : '<i>🛡️</i>').join('');
    $('lives').setAttribute('aria-label', P.lives + ' Schilde');
    $('xp').textContent = world.xp + ' XP';
  }
  $('cap').style.transform = `scaleX(${P.cap / T.cap})`;
  $('cap').classList.toggle('low', P.cap < 30);
  $('bossbar').hidden = !boss?.alive;
  if (boss?.alive) $('bosshp').style.transform = `scaleX(${boss.hp / boss.maxHp})`;
  $('intro').hidden = !(world.introT > 0);
  renderer.render(scene, camera);
}

let last = performance.now(), acc = 0, prev = { ...world.P };
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  readInput(dt);
  if (playing) for (acc += dt; acc >= STEP; acc -= STEP) {
    const P = world.P, before = { x: P.x, y: P.y, z: P.z };
    step(world, inp);
    // nach einem Neustart oder Sturz in die Grube nicht quer durch den Raum gleiten
    prev = Math.hypot(world.P.x - before.x, world.P.y - before.y, world.P.z - before.z) > 1 ? { ...world.P } : before;
  }
  for (const e of world.events.splice(0)) {
    sfx[e.type]?.();
    FX[e.type]?.(e);
    if (e.text) popup(e, e.text, e.type === 'hurt' ? '#fca5a5' : e.type === 'empty' ? C.indigoL : null);
  }
  draw(playing ? dt : 0, playing ? acc / STEP : 1);
}
requestAnimationFrame(frame);
$('test').disabled = $('boss').disabled = false;
$('test').focus();
