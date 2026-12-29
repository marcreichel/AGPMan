// Spielregeln ohne Grafik, damit sie auch in Node laufen (sim.test.mjs).
// Portiert aus agpman.js: 1 Pixel = 4 cm, hier alles in Metern und Sekunden, y zeigt nach oben.
// Figuren: x/y/z = Mitte der Standfläche, r = halbe Breite, h = Höhe. Feste Körper: Quader von x0..x1 usw.

// Stellwerte. Im Browser live änderbar über die Konsole: agp.T.run = 9
export const T = {
  run: 8.4, acc: 76, airAcc: 52, friction: 84,
  grav: 76, maxFall: 36, jump: 25.6, shortHop: 9.2, coyote: 0.1, jumpBuffer: 0.13,
  bounce: 0.6, bounceHeld: 0.95,
  lives: 3, inv: 1.6, invPit: 2, knock: 10.4, knockUp: 15.2, pitY: -6,
  cap: 100, capRegen: 2.5, shotCost: 10, shotCD: 0.18, shotLife: 0.9, shotSpeed: 18.4, shotGrav: 7.2,
  aimCone: Math.PI / 6, aimRange: 15, aimTurn: 6,      // Zielhilfe: Kegel je Seite, Reichweite, Kurven in rad/s
  magnet: 3, magnetRange: 1.8,                         // Zug zum Gegner unter AGPMan in m/s, Umkreis
};
export const STEP = 1 / 120;
const EPS = 1e-6;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const KINDS = {
  bug: { r: 0.56, h: 0.8, xp: 100, text: 'Gefixt!' },
  vuln: { r: 0.56, h: 1.04, xp: 120, text: 'Gepatcht!' },
};

const box = (kind, x0, x1, y0, y1, z0, z1) => ({ kind, x0, x1, y0, y1, z0, z1 });

// Grauer Testraum: zwei Böden mit Grube dazwischen, Kisten als Treppe, Plattformen
function testRoom() {
  return {
    start: { x: 0, z: 14 },
    solids: [
      box('ground', -20, 20, -8, 0, -8, 20),
      box('ground', -20, 20, -8, 0, -20, -12),
      box('wall', -21, -20, -8, 7, -21, 21), box('wall', 20, 21, -8, 7, -21, 21),
      box('wall', -20, 20, -8, 7, -21, -20), box('wall', -20, 20, -8, 7, 20, 21),
      box('block', -14, -11.5, 0, 1.2, 4, 6.5), box('block', -14, -11.5, 0, 2.4, 1.5, 4),
      box('block', -14, -11.5, 0, 3.6, -1, 1.5),
      box('block', 6, 8, 0, 1.4, 6, 8), box('block', 12, 14, 0, 2, 10, 13), box('block', 4, 7, 0, 1.6, -17, -15),
      box('plat', -9.5, -5.5, 4.4, 5, -2, 1),
      box('plat', 8, 11.5, 1.6, 2.2, -11.6, -8.4),
      box('plat', 2, 5.5, 3, 3.6, -3, 0),
    ],
    enemies: [
      ['bug', -4, 6], ['bug', 5, 3], ['bug', 13, 4], ['bug', -8, 11], ['bug', -6, -16], ['bug', 10, -16],
      ['vuln', 0, 0, 2.2], ['vuln', -14, 9, 2.6], ['vuln', 0, -10, 2],
    ],
  };
}

export function createWorld(rnd = Math.random) {
  const w = { rnd, room: testRoom(), enemies: [], shots: [], events: [], xp: 0, time: 0, waveT: 0, P: null };
  reset(w);
  return w;
}

// Anfang und nach verlorenen Schilden: alles frisch, XP bleiben
function reset(w) {
  const s = w.room.start;
  w.P = { x: s.x, y: 0, z: s.z, r: 0.42, h: 1.76, vx: 0, vy: 0, vz: 0, face: Math.PI, onGround: true, moving: false,
          coyote: 0, jumpBuf: 0, inv: 0, lives: T.lives, cap: T.cap, combo: 0, shootCD: 0, shootT: 0,
          sx: 1, sy: 1, run: 0, safe: { x: s.x, y: 0, z: s.z } };
  w.shots = [];
  spawn(w);
}
function spawn(w) {
  w.enemies = w.room.enemies.map(([kind, x, z, y = 0]) => ({
    kind, x, y, z, x0: x, y0: y, z0: z, r: KINDS[kind].r, h: KINDS[kind].h, vx: 0, vy: 0, vz: 0,
    dir: w.rnd() * Math.PI * 2, t: w.rnd() * 6, sp: kind === 'bug' ? 1.8 : 1 + w.rnd() * 0.5,
    onGround: false, alive: true, deadT: 0, stomped: false,
  }));
  w.waveT = 0;
}

const overlap = (a, s) => a.x + a.r > s.x0 && a.x - a.r < s.x1 && a.z + a.r > s.z0 && a.z - a.r < s.z1
                       && a.y + a.h > s.y0 && a.y < s.y1;
const touch = (a, b) => Math.abs(a.x - b.x) < a.r + b.r && Math.abs(a.z - b.z) < a.r + b.r
                     && a.y < b.y + b.h && b.y < a.y + a.h;

// Achse für Achse wie im Original, nur mit einer Achse mehr
function move(w, e, dx, dy, dz) {
  e.hitWall = false;
  e.onGround = false;
  for (const [ax, d] of [['x', dx], ['z', dz]]) {
    e[ax] += d;
    for (const s of w.room.solids) if (overlap(e, s)) {
      e[ax] = d > 0 ? s[ax + '0'] - e.r - EPS : s[ax + '1'] + e.r + EPS;
      e['v' + ax] = 0;
      e.hitWall = true;
    }
  }
  e.y += dy;
  for (const s of w.room.solids) if (overlap(e, s)) {
    if (dy <= 0) { e.y = s.y1; e.onGround = true; } else e.y = s.y0 - e.h - EPS;
    e.vy = 0;
  }
}

const solidAt = (w, x, y, z) =>
  w.room.solids.some(s => x >= s.x0 && x <= s.x1 && y >= s.y0 && y <= s.y1 && z >= s.z0 && z <= s.z1);

// Höhe des Bodens unter einem Punkt, null über der Grube
export function groundBelow(w, x, y, z) {
  let best = null;
  for (const s of w.room.solids) {
    if (x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1 && s.y1 <= y + 0.05 && (best === null || s.y1 > best)) best = s.y1;
  }
  return best;
}

// Entfernung bis zum ersten festen Körper entlang d (Länge 1), höchstens max. Für Kamera und Sichtlinie.
export function raycast(solids, o, d, max) {
  let hit = max;
  for (const s of solids) {
    let near = 0, far = hit;
    for (const ax of ['x', 'y', 'z']) {
      if (Math.abs(d[ax]) < 1e-9) { if (o[ax] < s[ax + '0'] || o[ax] > s[ax + '1']) { near = Infinity; break; } continue; }
      const a = (s[ax + '0'] - o[ax]) / d[ax], b = (s[ax + '1'] - o[ax]) / d[ax];
      near = Math.max(near, Math.min(a, b));
      far = Math.min(far, Math.max(a, b));
    }
    if (near <= far) hit = near;
  }
  return hit;
}

const emit = (w, type, at, extra) => w.events.push({ type, x: at.x, y: at.y + at.h / 2, z: at.z, ...extra });

function hurt(w, from) {
  const P = w.P;
  if (P.inv > 0) return;
  P.lives--;
  P.inv = T.inv;
  const dx = P.x - from.x, dz = P.z - from.z, l = Math.hypot(dx, dz) || 1;
  P.vx = dx / l * T.knock; P.vz = dz / l * T.knock; P.vy = T.knockUp;
  emit(w, 'hurt', P);
  if (P.lives <= 0) defeat(w);
}
function defeat(w) {
  reset(w);
  w.P.inv = T.invPit;
  emit(w, 'over', w.P, { text: 'Neuer Versuch!' });
}

function kill(w, e, stomped) {
  e.alive = false;
  e.deadT = 0.45;
  e.stomped = stomped;
  let xp = KINDS[e.kind].xp;
  if (stomped) xp *= ++w.P.combo;
  w.xp += xp;
  emit(w, stomped ? 'stomp' : 'zap', e, { kind: e.kind, text: KINDS[e.kind].text + ' +' + xp + (stomped && w.P.combo > 1 ? '  ×' + w.P.combo : '') });
}

// Nächster Gegner im Kegel vor AGPMan, den er auch sehen kann
function findTarget(w, from) {
  const fx = Math.sin(w.P.face), fz = Math.cos(w.P.face);
  let best = null, score = Infinity;
  for (const e of w.enemies) {
    if (!e.alive) continue;
    const d = { x: e.x - from.x, y: e.y + e.h / 2 - from.y, z: e.z - from.z };
    const flat = Math.hypot(d.x, d.z), dist = Math.hypot(flat, d.y);
    if (dist > T.aimRange || dist < EPS) continue;
    const angle = Math.acos(clamp((d.x * fx + d.z * fz) / (flat || 1), -1, 1));
    if (angle > T.aimCone || dist * (1 + angle) >= score) continue;
    if (raycast(w.room.solids, from, { x: d.x / dist, y: d.y / dist, z: d.z / dist }, dist) < dist - EPS) continue;
    best = e; score = dist * (1 + angle);
  }
  return best;
}

function shoot(w) {
  const P = w.P;
  if (P.shootCD > 0) return;
  if (P.cap < T.shotCost) {
    P.shootCD = 0.4;
    emit(w, 'empty', P, { text: 'Keine Kapazität!' });
    return;
  }
  P.cap -= T.shotCost;
  P.shootCD = T.shotCD;
  P.shootT = 0.15;
  P.sx = 1.12; P.sy = 0.92;
  const fx = Math.sin(P.face), fz = Math.cos(P.face);
  const s = { x: P.x + fx * 0.4, y: P.y + 0.9, z: P.z + fz * 0.4, r: 0.24, h: 0.48,
              vx: fx * T.shotSpeed + P.vx * 0.3, vy: -1.2, vz: fz * T.shotSpeed + P.vz * 0.3, life: T.shotLife, t: 0 };
  s.target = findTarget(w, s);
  w.shots.push(s);
  emit(w, 'shoot', s);
}

function updatePlayer(w, inp, dt) {
  const P = w.P;
  const len = Math.hypot(inp.x, inp.z);
  P.moving = len > 0.1;
  const stunned = P.inv > T.inv - 0.3 && P.lives > 0 && !P.pit;   // Rückstoß wirkt kurz ohne Gegensteuern
  if (!stunned) {
    let tx = P.vx, tz = P.vz, rate = 0;
    if (P.moving) {
      const k = Math.min(1, len) / len * T.run;
      tx = inp.x * k; tz = inp.z * k;
      rate = P.onGround ? T.acc : T.airAcc;
      P.face = Math.atan2(inp.x, inp.z);
    } else if (P.onGround) { tx = 0; tz = 0; rate = T.friction; }
    const dx = tx - P.vx, dz = tz - P.vz, l = Math.hypot(dx, dz), k = l > rate * dt ? rate * dt / l : 1;
    if (rate) { P.vx += dx * k; P.vz += dz * k; }
  }

  if (inp.jumpPressed) { P.jumpBuf = T.jumpBuffer; inp.jumpPressed = false; }
  P.jumpBuf -= dt;
  P.coyote = P.onGround ? T.coyote : P.coyote - dt;
  if (P.jumpBuf > 0 && P.coyote > 0) {
    P.vy = T.jump;
    P.jumpBuf = 0; P.coyote = 0;
    P.sx = 0.75; P.sy = 1.3;
    emit(w, 'jump', { x: P.x, y: P.y, z: P.z, h: 0 });
  }
  if (!inp.jump && P.vy > T.shortHop) P.vy = T.shortHop;   // kurzer Tipp = kleiner Sprung
  P.vy = Math.max(P.vy - T.grav * dt, -T.maxFall);

  // Landehilfe: im Fall sanft zum Gegner darunter ziehen, außer man steuert von ihm weg
  let mx = 0, mz = 0;
  if (P.vy < 0 && !P.onGround) {
    let near = T.magnetRange;
    for (const e of w.enemies) {
      const dx = e.x - P.x, dz = e.z - P.z, d = Math.hypot(dx, dz);
      if (!e.alive || d >= near || d < EPS || P.y < e.y + e.h * 0.5 || (P.moving && dx * inp.x + dz * inp.z < 0)) continue;
      near = d;
      const pull = Math.min(T.magnet * dt, d) / d;
      mx = dx * pull; mz = dz * pull;
    }
  }

  const wasGround = P.onGround, fall = P.vy;
  P.prevY = P.y;
  move(w, P, P.vx * dt + mx, P.vy * dt, P.vz * dt + mz);
  if (P.onGround) {
    if (!wasGround) {
      P.combo = 0;
      if (fall < -12) { P.sx = 1.3; P.sy = 0.72; emit(w, 'land', { x: P.x, y: P.y, z: P.z, h: 0 }); }
    }
    // Wiedereinstieg nach der Grube: letzte Stelle mit rundherum einem Meter Boden
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => solidAt(w, P.x + a, P.y - 0.1, P.z + b))) P.safe = { x: P.x, y: P.y, z: P.z };
  }
  P.sx += (1 - P.sx) * Math.min(1, dt * 12);
  P.sy += (1 - P.sy) * Math.min(1, dt * 12);
  P.run += Math.hypot(P.vx, P.vz) * dt * 2.25;
  P.inv = Math.max(0, P.inv - dt);
  if (!P.inv) P.pit = false;
  P.shootCD -= dt;
  P.shootT = Math.max(0, P.shootT - dt);
  P.cap = Math.min(T.cap, P.cap + dt * T.capRegen);

  if (P.y < T.pitY) {
    P.lives--;
    if (P.lives <= 0) { defeat(w); return; }
    Object.assign(P, P.safe, { vx: 0, vy: 0, vz: 0, inv: T.invPit, pit: true, combo: 0 });
    P.y += 1.6;
    emit(w, 'hurt', P, { text: 'Datenverlust!' });
  }

  if (inp.shootPressed) { inp.shootPressed = false; shoot(w); }
}

function updateShots(w, dt) {
  for (const s of w.shots) {
    if (s.target && s.target.alive) {
      // Flugrichtung höchstens um aimTurn zum Ziel drehen, Tempo bleibt
      const e = s.target, v = Math.hypot(s.vx, s.vy, s.vz);
      const a = [s.vx / v, s.vy / v, s.vz / v];
      const d = [e.x - s.x, e.y + e.h / 2 - s.y - s.h / 2, e.z - s.z], l = Math.hypot(...d) || 1;
      const angle = Math.acos(clamp((a[0] * d[0] + a[1] * d[1] + a[2] * d[2]) / l, -1, 1));
      const k = angle > EPS ? Math.min(1, T.aimTurn * dt / angle) : 1;
      const n = a.map((c, i) => c + (d[i] / l - c) * k), m = Math.hypot(...n) || 1;
      [s.vx, s.vy, s.vz] = n.map(c => c / m * v);
    } else s.vy -= T.shotGrav * dt;
    s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
    s.t += dt;
    s.life -= dt;
    let hit = w.room.solids.some(b => overlap(s, b));
    if (!hit) {
      const e = w.enemies.find(o => o.alive && touch(s, o));
      if (e) { kill(w, e, false); hit = true; }
    }
    if (hit || s.life <= 0) { s.dead = true; emit(w, 'puff', s); }
  }
  w.shots = w.shots.filter(s => !s.dead);
}

function updateEnemies(w, dt) {
  const P = w.P;
  const falling = P.vy < 0;   // einmal je Schritt, damit zwei Gegner nebeneinander beide als Treffer zählen
  for (const e of w.enemies) {
    if (!e.alive) { e.deadT -= dt; continue; }
    e.t += dt;
    if (e.kind === 'bug') {
      // Kante oder Wand voraus: ungefähr umdrehen, damit er nicht ewig dieselbe Linie läuft
      const fx = Math.sin(e.dir), fz = Math.cos(e.dir), a = e.r + 0.1;
      if (e.hitWall || (e.onGround && !solidAt(w, e.x + fx * a, e.y - 0.1, e.z + fz * a))) {
        e.dir += Math.PI + (w.rnd() - 0.5) * 1.6;
      }
      e.vx = Math.sin(e.dir) * e.sp; e.vz = Math.cos(e.dir) * e.sp;
      e.vy = Math.max(e.vy - T.grav * dt, -T.maxFall);
      move(w, e, e.vx * dt, e.vy * dt, e.vz * dt);
      if (e.y < T.pitY) { e.alive = false; e.deadT = 0; }
    } else {
      // Schwachstelle: pendelt in Wellen um ihren Punkt, die Richtung wandert langsam weiter
      const swing = Math.sin(e.t * e.sp) * 2.4, a = e.dir + e.t * 0.15;
      e.x = e.x0 + Math.sin(a) * swing;
      e.z = e.z0 + Math.cos(a) * swing;
      e.y = e.y0 + Math.sin(e.t * e.sp * 2.3) * 0.64;
    }
    if (touch(P, e)) {
      if (falling && P.prevY >= e.y + e.h * 0.4) {
        kill(w, e, true);
        P.vy = T.jump * (w.jumpHeld ? T.bounceHeld : T.bounce);
        P.sx = 0.8; P.sy = 1.2;
      } else {
        hurt(w, e);
        if (w.P !== P) return;   // letzter Schild weg, alles neu aufgebaut
      }
    }
  }
  w.enemies = w.enemies.filter(e => e.alive || e.deadT > 0);
  if (!w.enemies.length && (w.waveT += dt) > 2.5) { spawn(w); emit(w, 'wave', P, { text: 'Neue Tickets!' }); }
}

// inp: x/z = Laufrichtung in der Welt (Länge bis 1), jump = gehalten, jumpPressed/shootPressed = gerade gedrückt
export function step(w, inp, dt = STEP) {
  w.time += dt;
  w.jumpHeld = inp.jump;
  updatePlayer(w, inp, dt);
  updateShots(w, dt);
  updateEnemies(w, dt);
}
