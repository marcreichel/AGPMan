// Spielregeln ohne Grafik, damit sie auch in Node laufen (sim.test.mjs).
// Portiert aus agpman.js: 1 Pixel = 4 cm, hier alles in Metern und Sekunden, y zeigt nach oben.
// Figuren: x/y/z = Mitte der Standfläche, r = halbe Breite, h = Höhe. Feste Körper: Quader von x0..x1 usw.

import { conversation, countKill, countSide, freshProgress, levelOf, pointsOf, QUESTS, questDone, SIDE, SKILLS, NPCS } from './rpg.js';
import { ROOMS } from './rooms.js';

// Stellwerte. Im Browser live änderbar über die Konsole: agp.T.run = 9
export const T = {
  run: 8.4, acc: 76, airAcc: 52, friction: 84,
  grav: 76, maxFall: 36, jump: 25.6, jump2: 19.2, shortHop: 9.2, coyote: 0.1, jumpBuffer: 0.13,
  bounce: 0.6, bounceHeld: 0.95,
  lives: 3, inv: 1.6, invPit: 2, knock: 10.4, knockUp: 15.2, pitY: -6,
  cap: 100, capRegen: 2.5, shotCost: 10, shotCD: 0.18, shotLife: 0.9, shotSpeed: 18.4, shotGrav: 7.2,
  aimCone: Math.PI / 6, aimRange: 15, aimTurn: 6, fan: Math.PI / 15,      // Zielhilfe: Kegel je Seite, Reichweite, Kurven in rad/s
  magnet: 3, magnetRange: 1.8,                         // Zug zum Gegner unter AGPMan in m/s, Umkreis
  windUp: 0.45,
  sight: 12, paperMax: 10.4, paperTime: 0.95, paperGrav: 22.4,   // Mängelzettel: Höchsttempo waagrecht, Flugzeit bis zum Ziel
  bossHp: 30, bossJump: 28.8, bossWait: 2.6, bossWaitHalf: 1.9, bossGlow: 0.6, bossCounter: 0.35, fireGrav: 36,
  diveSight: 10, dive: 11,                                       // Phishing-Mail: Sichtweite, Tempo im Sturzflug
  zeroHp: 26, zeroStay: 2.8, zeroStayHalf: 2.4, zeroGone: 0.9, exploit: 7.5,
  coffee: 45, coffeeWait: 7,
  pull: 9, pullRange: 4.5,                                       // Skill Magnet
};
export const STEP = 1 / 120;
const EPS = 1e-6;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const KINDS = {
  bug: { r: 0.56, h: 0.8, hp: 1, sp: 1.8, xp: 100, text: 'Gefixt!' },
  vuln: { r: 0.56, h: 1.04, hp: 1, sp: 1, xp: 120, text: 'Gepatcht!' },
  incident: { r: 0.48, h: 1.04, hp: 1, sp: 3.5, xp: 150, text: 'Gelöst!' },
  finding: { r: 0.52, h: 1.52, hp: 2, sp: 1.36, xp: 250, text: 'Behoben!' },
  checklist: { r: 0.6, h: 1.44, hp: 3, sp: 0, xp: 150, text: 'Erledigt!' },
  boss: { r: 1.28, h: 2.4, hp: 0, sp: 2.4, xp: 2000, text: 'Major Incident besiegt!', boss: true },
  phish: { r: 0.5, h: 0.72, hp: 1, sp: 0, xp: 140, text: 'Aussortiert!' },
  zeroday: { r: 1, h: 2, hp: 0, sp: 0, xp: 2500, text: 'Zero-Day gepatcht!', boss: true },
  copy: { r: 1, h: 2, hp: 1, sp: 0, xp: 0, text: 'Nur eine Kopie' },
};

export const maxLives = w => T.lives + (w.skills.shield ? 1 : 0);
export const maxCap = w => T.cap + (w.skills.capacity ? 25 : 0);

export function createWorld(rnd = Math.random, room = 'test', progress = null) {
  const w = { rnd, events: [], time: 0 };
  enterRoom(w, room, progress);
  return w;
}
// Mit progress beginnt der Raum auf diesem Stand, sonst bleibt der bisherige
export function enterRoom(w, name, progress = null) {
  if (progress || !w.skills) Object.assign(w, freshProgress(), progress);
  w.room = ROOMS[name]();
  w.collected = new Set();   // Compliance-Punkte gibt es je Sitzung einmal
  // Welche Akten und Schalter genau erledigt sind, merkt sich nur die Sitzung, nach dem Laden zählen die ersten
  const first = n => new Set(Array.from({ length: n || 0 }, (_, i) => i));
  w.picked = first(w.side.file); w.switched = first(w.stage > 6 ? 4 : w.kills.switch);
  w.room.solids = w.room.solids.filter(s => !(s.need <= w.stage));
  reset(w);
}

// Anfang und nach verlorenen Schilden: alles frisch, der Fortschritt bleibt
function reset(w) {
  const s = w.room.start;
  w.P = { x: s.x, y: 0, z: s.z, r: 0.42, h: 1.76, vx: 0, vy: 0, vz: 0, face: Math.PI, onGround: true, moving: false,
          coyote: 0, jumpBuf: 0, inv: 0, lives: maxLives(w), cap: maxCap(w), combo: 0, chain: 0, doubled: false, shootCD: 0, shootT: 0,
          sx: 1, sy: 1, run: 0, safe: { x: s.x, y: 0, z: s.z } };
  w.shots = [];    // Haken
  w.eshots = [];   // Mängelzettel und Feuerbälle
  w.items = [];
  w.done = false;
  w.enemies = [];
  w.boss = null;
  (w.room.points || []).forEach(([x, y, z], id) => { if (!w.collected.has(id)) w.items.push({ kind: 'point', id, x, y, z, h: 0.9, t: id * 0.4 }); });
  spawn(w);
  supply(w);
  enterArea(w, areaAt(w, s.x, s.z));
}

const areaAt = (w, x, z) => Object.keys(w.room.areas).find(k => {
  const [x0, x1, z0, z1] = w.room.areas[k];
  return x >= x0 && x <= x1 && z >= z0 && z <= z1;
});
function enterArea(w, area) {
  const P = w.P;
  w.area = area;
  w.coffeeT = 0;   // der erste Kaffee steht sofort da
  if (area === 'lobby') {
    // Die Lobby ist sicher: Schilde und Kapazität voll, leer geräumte Bereiche füllen sich wieder
    P.lives = maxLives(w); P.cap = maxCap(w);
    w.eshots = [];
    spawn(w);
  }
  const b = w.enemies.find(e => KINDS[e.kind].boss && e.alive && e.area === area), fight = !!b;
  if (b) w.boss = b;             // sonst bleibt es der letzte
  w.introT = fight ? 2.6 : 0;
  if (fight) { b.jumpT = 2.2; emit(w, 'alarm', b); }
  else if (w.room.names?.[area]) emit(w, 'area', P, { text: w.room.names[area] });
}

function create(w, kind, area, x, y, z) {
  const k = KINDS[kind], hp = k.hp || (kind === 'zeroday' ? T.zeroHp : T.bossHp);
  return {
    kind, area, x, y, z, x0: x, y0: y, z0: z, r: k.r, h: k.h, hp, maxHp: hp, vx: 0, vy: 0, vz: 0, boss: !!k.boss,
    dir: w.rnd() * Math.PI * 2, t: w.rnd() * 6, sp: k.sp + (kind === 'vuln' ? w.rnd() * 0.5 : 0),
    hopT: 0.6 + w.rnd(), throwT: 1.2 + w.rnd() * 1.5, windT: 0, pauseT: 0, diveT: 0, kx: 0, kz: 0, jumpT: 2.2,
    stayT: T.zeroStay, goneT: 0, next: null,
    hitT: 0, inv: 0, grace: 0, onGround: false, hitWall: false, alive: true, deadT: 0, stomped: false,
  };
}
// Füllt jeden Bereich, in dem niemand mehr lebt. Bosse beginnen immer neu, außer ihr Testat liegt noch da.
function spawn(w) {
  w.enemies = w.enemies.filter(e => !e.boss && e.kind !== 'copy');
  w.boss = null;
  const busy = new Set(w.enemies.filter(e => e.alive).map(e => e.area));
  for (const it of w.items) if (it.kind === 'testat') busy.add(it.area);
  for (const [kind, x, z, y = 0] of w.room.enemies) {
    const area = areaAt(w, x, z);
    if (busy.has(area)) continue;
    const e = create(w, kind, area, x, y, z);
    w.enemies.push(e);
    if (e.boss) w.boss ??= e;
  }
  for (const [x, y, z] of w.room.backups || []) {
    if (!w.items.some(it => it.kind === 'backup' && it.x === x)) w.items.push({ kind: 'backup', x, y, z, h: 0.9, t: x });
  }
  w.waveT = 0;
}
// Akten liegen da, solange Toni sie sucht, Schalter stehen immer da
function supply(w) {
  const has = (kind, id) => w.items.some(it => it.kind === kind && it.id === id);
  if (w.side.file < SIDE.file.goal) (w.room.files || []).forEach(([x, y, z], id) => { if (!w.picked.has(id) && !has('file', id)) w.items.push({ kind: 'file', id, x, y, z, h: 0.9, t: id }); });
  (w.room.switches || []).forEach(([x, y, z], id) => { if (!has('switch', id)) w.items.push({ kind: 'switch', id, x, y, z, h: 1.4, t: id, on: w.switched.has(id) }); });
}
// Fortschritt melden: Handlung und Nebenquests
function advance(w, kind) {
  if (countKill(w, kind) && questDone(w)) emit(w, 'quest', w.P, { text: 'Alles erledigt! Zurück zu ' + NPCS[QUESTS[w.stage].npc].name });
}
function advanceSide(w, id) {
  if (!countSide(w, id)) return;
  const q = SIDE[id], n = w.side[id];
  if (n === q.goal) emit(w, 'quest', w.P, { text: q.title + ': geschafft! Zurück zu ' + NPCS[q.npc].name });
  else emit(w, 'side', w.P, { text: `${n}/${q.goal} ${q.unit}` });
}

function gainXp(w, n) {
  const before = levelOf(w.xp);
  w.xp += n;
  if (levelOf(w.xp) === before) return;
  w.P.lives = maxLives(w); w.P.cap = maxCap(w);
  emit(w, 'levelup', w.P, { text: 'Level ' + levelOf(w.xp) + '!' });
}
export function learn(w, id) {
  if (!Object.hasOwn(SKILLS, id) || w.skills[id] || pointsOf(w) < 1) return false;
  w.skills[id] = true;
  if (id === 'shield') w.P.lives++;
  if (id === 'capacity') w.P.cap += 25;
  emit(w, 'learn', w.P);
  return true;
}

function setStage(w, stage) {
  const reward = QUESTS[w.stage]?.xp;
  w.stage = stage;
  w.kills = {};
  const closed = w.room.solids.length;
  w.room.solids = w.room.solids.filter(s => !(s.need <= stage));
  if (w.room.solids.length < closed) emit(w, 'door', w.P);
  if (reward) { emit(w, 'reward', w.P, { text: 'Quest erledigt! +' + reward }); gainXp(w, reward); }
}
export const npcNear = w => w.room.npcs?.find(n => Math.hypot(n.x - w.P.x, n.z - w.P.z) < 2.4 && w.P.onGround) || null;
// Spricht mit dem NPC in der Nähe: liefert Name und Text und bringt dabei die Handlung weiter
export function talk(w) {
  const n = npcNear(w);
  if (!n) return null;
  const { lines, next, ask, pay } = conversation(w, n.id);
  if (next !== undefined) setStage(w, next);
  if (ask) { w.side[ask] = 0; supply(w); }
  if (pay) { w.side[pay]++; emit(w, 'reward', w.P, { text: SIDE[pay].title + '! +' + SIDE[pay].xp }); gainXp(w, SIDE[pay].xp); }
  w.P.face = Math.atan2(n.x - w.P.x, n.z - w.P.z);
  return { ...NPCS[n.id], lines };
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
  emit(w, 'over', w.P, { text: w.room.npcs ? 'Durchatmen. Nächster Versuch!' : 'Neuer Versuch!' });
}

function kill(w, e, stomped) {
  const boss = e.boss;
  e.alive = false;
  e.deadT = e.deadMax = boss ? 1.4 : 0.45;
  e.stomped = stomped;
  let xp = KINDS[e.kind].xp;
  if (stomped && !boss) xp *= w.P.combo;
  emit(w, boss ? 'bossDown' : stomped ? 'stomp' : 'zap', e,
    { kind: e.kind, text: KINDS[e.kind].text + (xp ? ' +' + xp : '') + (stomped && !boss && w.P.combo > 1 ? '  ×' + w.P.combo : '') });
  gainXp(w, xp);
  advance(w, e.kind);
  if (stomped && ++w.P.chain > 1) advanceSide(w, 'chain');
  if (boss) {
    w.eshots = [];
    dropCopies(w);
    const [x, z] = w.room.goal[e.area];
    w.items.push({ kind: 'testat', area: e.area, stage: e.kind === 'zeroday' ? 8 : 5, x, y: 0, z, h: 2.4, t: 0 });
  }
}

// Erst wenn alle Lebenspunkte weg sind, ist der Gegner erledigt. from: Haken oder AGPMan, kx/kz zeigt, wohin der Treffer schiebt.
function damage(w, e, n, stomped, from) {
  const l = Math.hypot(from.vx, from.vz) || 1;
  e.kx = from.vx / l; e.kz = from.vz / l;
  if (stomped) w.P.combo++;
  e.hp -= n;
  if (e.hp <= 0) { kill(w, e, stomped); return; }
  e.hitT = 0.25;
  if (e.kind === 'checklist') { gainXp(w, 25); emit(w, 'tick', e, { text: '+25' }); }
  else emit(w, 'hit', e, { text: e.kind === 'finding' ? 'Nachbesserung!' : undefined });
  if (e.kind === 'boss' && stomped) {
    // Nach einem Tritt glüht er kurz und springt hoch: wer über ihm bleibt, verbrennt sich
    e.inv = T.bossGlow;
    e.jumpT = Math.min(e.jumpT, T.bossCounter);
  }
  if (e.kind === 'zeroday' && stomped) { e.inv = T.bossGlow; e.stayT = Math.min(e.stayT, 0.12); }   // weicht sofort aus
}

// Nächster Gegner im Kegel um dir, den AGPMan auch sehen kann
function findTarget(w, from, dir, taken) {
  const fx = Math.sin(dir), fz = Math.cos(dir);
  let best = null, score = Infinity;
  for (const e of w.enemies) {
    if (!e.alive || e.goneT > 0 || taken.includes(e)) continue;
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
  // Mit Dreifach-Haken fliegen zwei weitere gefächert mit. Sie suchen sich eigene Ziele oder fliegen geradeaus.
  // Jeder Wurf verletzt denselben Gegner nur einmal, sonst wäre der Boss in Sekunden besiegt.
  const taken = [], struck = [];
  for (const side of w.skills.triple ? [0, -1, 1] : [0]) {
    const dir = P.face + side * T.fan, fx = Math.sin(dir), fz = Math.cos(dir);
    const s = { x: P.x + fx * 0.4, y: P.y + 0.9, z: P.z + fz * 0.4, r: 0.24, h: 0.48,
                vx: fx * T.shotSpeed + P.vx * 0.3, vy: -1.2, vz: fz * T.shotSpeed + P.vz * 0.3, life: T.shotLife, t: 0, struck };
    s.target = findTarget(w, s, dir, taken);
    if (s.target) taken.push(s.target);
    w.shots.push(s);
  }
  emit(w, 'shoot', P);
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

  const pressed = inp.jumpPressed;
  if (pressed) { P.jumpBuf = T.jumpBuffer; inp.jumpPressed = false; }
  P.jumpBuf -= dt;
  P.coyote = P.onGround ? T.coyote : P.coyote - dt;
  if (P.jumpBuf > 0 && P.coyote > 0) {
    P.vy = T.jump;
    P.jumpBuf = 0; P.coyote = 0;
    P.sx = 0.75; P.sy = 1.3;
    emit(w, 'jump', { x: P.x, y: P.y, z: P.z, h: 0 });
  } else if (pressed && w.skills.double && !P.doubled && !P.onGround) {
    // Doppelsprung, aber nicht, wenn AGPMan ohnehin gleich landet: dann springt er vom Boden ab
    const floor = P.vy < 0 ? groundBelow(w, P.x, P.y, P.z) : null;
    if (floor === null || P.y - floor > -P.vy * T.jumpBuffer) {
      P.vy = T.jump2; P.jumpBuf = 0; P.doubled = true; P.launched = false;
      P.sx = 0.8; P.sy = 1.2;
      emit(w, 'jump', { x: P.x, y: P.y, z: P.z, h: 0 }, { double: true });
    }
  }
  if (P.vy <= 0) P.launched = false;
  if (!inp.jump && !P.launched && P.vy > T.shortHop) P.vy = T.shortHop;   // kurzer Tipp = kleiner Sprung
  P.vy = Math.max(P.vy - T.grav * dt, -T.maxFall);

  // Landehilfe: im Fall sanft zum Gegner darunter ziehen, außer man steuert von ihm weg
  let mx = 0, mz = 0;
  if (P.vy < 0 && !P.onGround) {
    let near = T.magnetRange;
    for (const e of w.enemies) {
      const dx = e.x - P.x, dz = e.z - P.z, d = Math.hypot(dx, dz);
      if (!e.alive || e.inv > 0 || d >= near || d < EPS || P.y < e.y + e.h * 0.5 || (P.moving && dx * inp.x + dz * inp.z < 0)) continue;
      near = d;
      const pull = Math.min(T.magnet * dt, d) / d;
      mx = dx * pull; mz = dz * pull;
    }
  }

  const wasGround = P.onGround, fall = P.vy;
  P.prevY = P.y;
  move(w, P, P.vx * dt + mx, P.vy * dt, P.vz * dt + mz);
  if (P.onGround) {
    P.doubled = false;
    if (!wasGround) {
      P.combo = 0; P.chain = 0;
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
  P.cap = Math.min(maxCap(w), P.cap + dt * T.capRegen * (w.skills.espresso ? 2 : 1));

  if (P.y < T.pitY) {
    P.lives--;
    if (P.lives <= 0) { defeat(w); return; }
    Object.assign(P, P.safe, { vx: 0, vy: 0, vz: 0, inv: T.invPit, pit: true, combo: 0, chain: 0 });
    P.y += 1.6;
    emit(w, 'hurt', P, { text: 'Datenverlust!' });
  }

  const area = areaAt(w, P.x, P.z);
  if (area && area !== w.area) enterArea(w, area);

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
      const e = w.enemies.find(o => o.alive && !(o.goneT > 0) && touch(s, o));
      if (e) {
        hit = true;
        if (!s.struck?.includes(e)) { s.struck?.push(e); damage(w, e, 1, false, s); }
      }
    }
    if (!hit) {
      // Mängelzettel und Exploits lassen sich abfangen, Feuerbälle nicht
      const q = w.eshots.find(o => o.kind !== 'fire' && !o.dead && touch(s, o));
      if (q) {
        q.dead = hit = true;
        gainXp(w, 10);
        emit(w, 'zap', q, { kind: q.kind, text: '+10' });
        advanceSide(w, 'catch');
        if (w.skills.reflect && q.from?.alive) {
          const e = q.from, d = [e.x - q.x, e.y + e.h / 2 - q.y, e.z - q.z], l = Math.hypot(...d) || 1, [vx, vy, vz] = d.map(c => c / l * T.shotSpeed);
          w.shots.push({ x: q.x, y: q.y, z: q.z, r: 0.24, h: 0.48, vx, vy, vz, life: 1.4, t: 0, struck: [], target: e });
        }
      }
    }
    if (hit || s.life <= 0) { s.dead = true; emit(w, 'puff', s); }
  }
  w.shots = w.shots.filter(s => !s.dead);
}

// Schritt in Blickrichtung samt Schwerkraft
function walk(w, e, sp, dt) {
  e.vx = Math.sin(e.dir) * sp; e.vz = Math.cos(e.dir) * sp;
  e.vy = Math.max(e.vy - T.grav * dt, -T.maxFall);
  move(w, e, e.vx * dt, e.vy * dt, e.vz * dt);
  if (e.y < T.pitY) { e.alive = false; e.deadT = 0; }
}
const edgeAhead = (w, e) => {
  const a = e.r + 0.1;
  return e.onGround && !solidAt(w, e.x + Math.sin(e.dir) * a, e.y - 0.1, e.z + Math.cos(e.dir) * a);
};
// Kante oder Wand voraus: ungefähr umdrehen, damit er nicht ewig dieselbe Linie läuft
function patrol(w, e, sp, dt) {
  if (e.hitWall || edgeAhead(w, e)) e.dir += Math.PI + (w.rnd() - 0.5) * 1.6;
  walk(w, e, sp, dt);
}

const BRAINS = {
  bug: (w, e, dt) => patrol(w, e, e.sp, dt),
  vuln(w, e) {
    // pendelt in Wellen um ihren Punkt, die Richtung wandert langsam weiter
    const swing = Math.sin(e.t * e.sp) * 2.4, a = e.dir + e.t * 0.15;
    e.x = e.x0 + Math.sin(a) * swing;
    e.z = e.z0 + Math.cos(a) * swing;
    e.y = e.y0 + Math.sin(e.t * e.sp * 2.3) * 0.64;
  },
  incident(w, e, dt, dist, toP) {
    if (dist > T.sight) { patrol(w, e, e.sp * 0.5, dt); return; }
    e.dir = toP;
    if (e.onGround) {
      e.hopT -= dt;
      if (e.hopT <= 0 || e.hitWall) { e.vy = 17.2; e.hopT = 0.9 + w.rnd() * 0.6; }
    }
    walk(w, e, edgeAhead(w, e) || dist < 0.2 ? 0 : e.sp, dt);   // Verfolger bleibt an der Kante stehen
  },
  finding(w, e, dt, dist, toP) {
    e.pauseT = Math.max(0, e.pauseT - dt);
    if (e.windT > 0) {                                     // holt sichtbar aus, erst danach fliegt der Zettel
      if (dist < Infinity) e.dir = toP;
      if ((e.windT -= dt) <= 0 && dist < Infinity) { e.pauseT = 0.35; throwPaper(w, e, dist); }
    } else if (dist < T.sight && (e.throwT -= dt) <= 0) {
      e.throwT = 2.3 + w.rnd() * 1.2;
      e.windT = T.windUp;
      emit(w, 'warn', e);
    }
    if (e.pauseT > 0 || e.windT > 0) walk(w, e, 0, dt); else patrol(w, e, e.sp, dt);
  },
  checklist() {},
  // Kreist über ihrem Platz, zittert kurz und stürzt sich dann dorthin, wo AGPMan gerade steht
  phish(w, e, dt, dist, toP) {
    if (e.diveT > 0) {
      e.diveT -= dt;
      e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt;
      if (e.y < 0.2 || w.room.solids.some(s => overlap(e, s))) e.diveT = 0;
      return;
    }
    const P = w.P, d = { x: P.x - e.x, y: P.y + 0.5 - e.y, z: P.z - e.z }, l = Math.hypot(d.x, d.y, d.z) || 1;
    if (e.windT > 0) {
      e.dir = toP;
      if (dist === Infinity) e.windT = 0;
      else if ((e.windT -= dt) <= 0) {
        e.vx = d.x / l * T.dive; e.vy = d.y / l * T.dive; e.vz = d.z / l * T.dive;
        e.diveT = Math.min(1.1, l / T.dive + 0.25);
        emit(w, 'throw', e);
      }
      return;
    }
    const hx = e.x0 + Math.sin(e.t * 0.7) * 1.4 - e.x, hy = e.y0 + Math.sin(e.t * 2.1) * 0.2 - e.y, hz = e.z0 + Math.cos(e.t * 0.9) * 1.4 - e.z;
    const far = Math.hypot(hx, hy, hz), k = far > 4.5 * dt ? 4.5 * dt / far : 1;
    e.x += hx * k; e.y += hy * k; e.z += hz * k;
    e.dir = dist < T.diveSight ? toP : Math.atan2(hx, hz);
    if (dist < T.diveSight && far < 0.8 && (e.throwT -= dt) <= 0) {
      const free = raycast(w.room.solids, e, { x: d.x / l, y: d.y / l, z: d.z / l }, l) >= l - EPS;
      e.throwT = free ? 1.4 + w.rnd() * 1.2 : 0.4;
      if (free) { e.windT = T.windUp; emit(w, 'warn', e); }
    }
  },
  zeroday(w, e, dt, dist, toP) {
    const half = e.hp <= e.maxHp / 2, stay = half ? T.zeroStayHalf : T.zeroStay, was = e.stayT;
    e.y = e.y0 + 0.35 + Math.sin(e.t * 2.3) * 0.25;
    e.dir = toP;                                             // auch im Vorspann, sonst sieht man nur seinen Rücken
    if (w.introT > 0 || dist === Infinity) return;
    if (e.goneT > 0) {
      if ((e.goneT -= dt) > 0) return;
      [e.x0, e.z0, e.y0] = e.next;
      e.x = e.x0; e.z = e.z0; e.y = e.y0 + 0.35; e.goneT = 0; e.stayT = stay;
      if (half) for (const [x, z, y] of farSpots(w, e).slice(0, 2)) w.enemies.push(create(w, 'copy', e.area, x, y, z));
      emit(w, 'warpIn', e);
      return;
    }
    e.stayT -= dt;
    // drei Schüsse je Aufenthalt, ab halber Energie gefächert
    if ([0.7, 1.4, 2.1].some(s => stay - was < s && stay - e.stayT >= s)) {
      const y = e.y + 0.9, dy = w.P.y + 0.8 - y, l = Math.hypot(dist, dy) || 1, v = T.exploit;
      for (const s of half ? [-0.25, 0, 0.25] : [0]) {
        w.eshots.push({ kind: 'exploit', from: e, x: e.x + Math.sin(toP + s) * 0.9, y, z: e.z + Math.cos(toP + s) * 0.9, r: 0.24, h: 0.48,
                        vx: Math.sin(toP + s) * v * dist / l, vy: v * dy / l, vz: Math.cos(toP + s) * v * dist / l, grav: 0, life: 3.4, t: 0 });
      }
      emit(w, 'throw', e);
    }
    if (e.stayT <= 0) {
      e.goneT = T.zeroGone;
      e.next = farSpots(w, e)[0];
      dropCopies(w);
      emit(w, 'warp', e);
    }
  },
  copy(w, e, dt, dist, toP) { e.y = e.y0 + 0.35 + Math.sin(e.t * 2.3) * 0.25; if (dist < Infinity) e.dir = toP; },
  boss(w, e, dt, dist, toP) {
    const active = w.introT <= 0 && dist < Infinity, half = e.hp <= e.maxHp / 2, wasGround = e.onGround;
    if (active) {
      e.dir = toP;
      if (e.onGround && (e.jumpT -= dt) <= 0) { e.vy = T.bossJump; e.jumpT = half ? T.bossWaitHalf : T.bossWait; }
    }
    walk(w, e, active && dist > 0.3 ? e.sp * (half ? 1.5 : 1) : 0, dt);
    if (e.onGround && !wasGround && active) {
      // Aufprall: Feuerbälle fliegen im Ring nach außen, abwechselnd weit und kurz
      const n = half ? 8 : 6, turn = w.rnd() * Math.PI * 2;
      for (let i = 0; i < n; i++) {
        const a = turn + i / n * Math.PI * 2, v = (i % 2 ? 6 : 10.4) * (half ? 1.15 : 1);
        w.eshots.push({ kind: 'fire', x: e.x, y: e.y + 1.4, z: e.z, r: 0.28, h: 0.56,
                        vx: Math.sin(a) * v, vy: 15.2 + w.rnd() * 4.8, vz: Math.cos(a) * v, grav: T.fireGrav, life: 3, t: 0 });
      }
      emit(w, 'boom', { x: e.x, y: e.y, z: e.z, h: 0 });
    }
  },
};

// Freie Plätze für Zero-Day und Kopien in zufälliger Reihenfolge, nicht direkt neben AGPMan
function farSpots(w, e) {
  const free = w.room.spots.filter(([x, z]) => Math.hypot(x - w.P.x, z - w.P.z) > 5 && Math.hypot(x - e.x, z - e.z) > 2);
  return free.map(s => [w.rnd(), s]).sort((a, b) => a[0] - b[0]).map(([, s]) => s);
}
function dropCopies(w) {
  for (const e of w.enemies) if (e.kind === 'copy' && e.alive) { e.alive = false; e.deadT = e.deadMax = 0.3; }
}

// Im Bogen auf Brusthöhe von AGPMan gezielt, dort wo er beim Wurf steht
function throwPaper(w, e, dist) {
  const y = e.y + e.h - 0.4, v = Math.min(dist / T.paperTime, T.paperMax), t = Math.max(0.3, dist / (v || 1));
  w.eshots.push({ kind: 'paper', from: e, x: e.x, y, z: e.z, r: 0.24, h: 0.4, vx: Math.sin(e.dir) * v, vz: Math.cos(e.dir) * v,
                  vy: Math.min(16, (w.P.y + 0.7 - y) / t + T.paperGrav * t / 2), grav: T.paperGrav, life: 3, t: 0 });
  emit(w, 'throw', e);
}

function updateEnemies(w, dt) {
  const P = w.P;
  const falling = P.vy < 0;   // einmal je Schritt, damit zwei Gegner nebeneinander beide als Treffer zählen
  w.introT = Math.max(0, w.introT - dt);
  for (const e of w.enemies) {
    if (!e.alive) { e.deadT -= dt; continue; }
    e.t += dt;
    e.hitT = Math.max(0, e.hitT - dt);
    e.inv = Math.max(0, e.inv - dt);
    e.grace = Math.max(0, e.grace - dt);
    // Gegner bleiben in ihrem Bereich und bemerken AGPMan nur dort, so ist die Lobby sicher
    BRAINS[e.kind](w, e, dt, e.area === w.area ? Math.hypot(P.x - e.x, P.z - e.z) : Infinity, Math.atan2(P.x - e.x, P.z - e.z));
    const [x0, x1, z0, z1] = w.room.areas[e.area], x = clamp(e.x, x0 + e.r, x1 - e.r), z = clamp(e.z, z0 + e.r, z1 - e.r);
    if (x !== e.x || z !== e.z) { e.x = x; e.z = z; e.hitWall = true; }
    if (!e.alive || e.grace > 0 || e.goneT > 0 || !touch(P, e)) continue;
    if (falling && e.inv <= 0 && P.prevY >= e.y + e.h * (e.boss ? 0.6 : 0.4)) {
      damage(w, e, (e.boss ? 2 : 1) * (w.skills.stomp ? 2 : 1), true, P);
      e.grace = 0.15;   // überlebt er den Tritt, stecken die Füße noch kurz in ihm
      P.launched = e.kind === 'boss';
      P.doubled = false;
      P.vy = T.jump * (w.jumpHeld || P.launched ? T.bounceHeld : T.bounce);
      P.sx = 0.8; P.sy = 1.2;
    } else {
      hurt(w, e);
      if (w.P !== P) return;   // letzter Schild weg, alles neu aufgebaut
    }
  }
  w.enemies = w.enemies.filter(e => e.alive || e.deadT > 0);
  if (w.room.waves && !w.enemies.length && (w.waveT += dt) > 2.5) { spawn(w); emit(w, 'wave', P, { text: 'Neue Tickets!' }); }
}

function updateEnemyShots(w, dt) {
  const P = w.P;
  for (const q of w.eshots) {
    if (q.dead) continue;
    q.t += dt;
    q.life -= dt;
    q.vy -= q.grav * dt;
    q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
    if (q.life <= 0 || q.y < T.pitY || w.room.solids.some(b => overlap(q, b))) { q.dead = true; emit(w, 'fizzle', q, { kind: q.kind }); }
    else if (touch(P, q)) {
      q.dead = true;
      hurt(w, q);
      if (w.P !== P) return;
    }
  }
  w.eshots = w.eshots.filter(q => !q.dead);
}

function updateItems(w, dt) {
  const P = w.P;
  for (const it of w.items) {
    it.t += dt;
    if (w.skills.magnet && (it.kind === 'point' || (it.kind === 'coffee' && P.cap < maxCap(w)))) {
      const d = [P.x - it.x, P.y + 0.5 - it.y, P.z - it.z], l = Math.hypot(...d);
      if (l < T.pullRange && l > 0.1) { const k = Math.min(1, T.pull * dt / l); it.x += d[0] * k; it.y += d[1] * k; it.z += d[2] * k; }
    }
    if (Math.abs(it.x - P.x) > 0.95 || Math.abs(it.z - P.z) > 0.95 || P.y > it.y + it.h || P.y + P.h < it.y) continue;
    if (it.kind === 'point') {
      it.taken = true;
      w.collected.add(it.id);
      emit(w, 'point', it);
      gainXp(w, 10);
    } else if (it.kind === 'backup') {
      if (P.lives >= maxLives(w)) continue;   // bleibt liegen, bis man es braucht
      it.taken = true;
      P.lives++;
      emit(w, 'backup', it, { text: 'Backup! +1 Schild' });
    } else if (it.kind === 'coffee') {
      it.taken = true;
      P.cap = Math.min(maxCap(w), P.cap + T.coffee);
      emit(w, 'coffee', it, { text: 'Kaffee! +Kapazität' });
    } else if (it.kind === 'file') {
      it.taken = true;
      w.picked.add(it.id);
      emit(w, 'file', it);
      advanceSide(w, 'file');
    } else if (it.kind === 'switch') {
      if (it.on || w.stage !== 6) continue;
      it.on = true;
      w.switched.add(it.id);
      emit(w, 'switch', it, { text: 'Server läuft wieder! +60' });
      gainXp(w, 60);
      advance(w, 'switch');
    } else if (it.t > 1.4) {   // Testat: erst wenn der Boss verpufft ist
      it.taken = w.done = true;
      if (it.stage > w.stage) setStage(w, it.stage);   // eine Revanche dreht die Handlung nicht zurück
      emit(w, 'clear', it, { stage: it.stage });
    }
  }
  w.items = w.items.filter(it => !it.taken);
  // In jedem Bereich steht höchstens ein Kaffee
  const spots = w.room.coffee.filter(([x, , z]) => areaAt(w, x, z) === w.area);
  if (spots.length && !w.items.some(it => it.kind === 'coffee' && it.area === w.area) && (w.coffeeT -= dt) <= 0) {
    const [x, y, z] = spots[Math.floor(w.rnd() * spots.length)];
    w.items.push({ kind: 'coffee', area: w.area, x, y, z, h: 0.9, t: 0 });
    w.coffeeT = T.coffeeWait;
  }
}

// inp: x/z = Laufrichtung in der Welt (Länge bis 1), jump = gehalten, jumpPressed/shootPressed = gerade gedrückt
export function step(w, inp, dt = STEP) {
  w.time += dt;
  w.jumpHeld = inp.jump;
  updatePlayer(w, inp, dt);
  updateShots(w, dt);
  updateEnemies(w, dt);
  updateEnemyShots(w, dt);
  updateItems(w, dt);
}
