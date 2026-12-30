// node rpg/sim.test.mjs
import assert from 'node:assert/strict';
import { createWorld, enterRoom, learn, maxCap, maxLives, npcNear, raycast, step, STEP, T, talk } from './sim.js';
import { freshOptions, freshProgress, levelOf, newsFrom, pointsOf, questDone, readOptions, readSave, saveOf, SKILLS, tracker } from './rpg.js';

let seed;
const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const world = (enemies = [], room) => {
  seed = 42;
  const w = createWorld(rnd, room);
  w.room.enemies = enemies;
  w.enemies = [];
  if (enemies.length) { w.waveT = 99; step(w, input()); }   // stellt genau diese Gegner auf
  w.events = [];
  return w;
};
const input = o => ({ x: 0, z: 0, jump: false, jumpPressed: false, shootPressed: false, ...o });
const run = (w, inp, sec, each) => { for (let i = 0; i < Math.round(sec / STEP); i++) { step(w, inp); each?.(); } };
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} statt ${b}`);
const place = (w, x, z, y = 0) => Object.assign(w.P, { x, y, z, vx: 0, vy: 0, vz: 0 });
const tests = {
  'Sprunghöhe wie im Original, kurzer Tipp niedriger'() {
    const height = held => {
      const w = world(); let top = 0;
      run(w, input({ jump: held, jumpPressed: true }), 1, () => { top = Math.max(top, w.P.y); });
      assert.equal(w.P.y, 0); assert.ok(w.P.onGround);
      return top;
    };
    near(height(true), 4.31, 0.15, 'voller Sprung');
    assert.ok(height(false) < 1);
  },
  'Lauftempo, auch diagonal, und Stehenbleiben'() {
    const w = world();
    run(w, input({ x: 1, z: -1 }), 0.5);
    near(Math.hypot(w.P.vx, w.P.vz), T.run, 0.01, 'Tempo');
    run(w, input(), 0.3);
    assert.equal(Math.hypot(w.P.vx, w.P.vz), 0);
  },
  'Wände halten, auch im Dauerlauf in die Ecke'() {
    const w = world();
    run(w, input({ x: 1, z: 1, jump: true }), 6, () => { w.P.jumpBuf = 0.1; });
    near(w.P.x, 20 - w.P.r, 0.001, 'x'); near(w.P.z, 20 - w.P.r, 0.001, 'z');
    assert.equal(w.P.lives, 3);
  },
  'Draufspringen besiegt und federt ab, Combo zählt'() {
    const w = world([['vuln', 0, 5, 0], ['vuln', 0, 5, 0]]);
    for (const e of w.enemies) { e.sp = 0; e.t = 0; }
    place(w, 0.3, 5, 3);
    w.P.onGround = false;
    run(w, input(), 0.4);
    assert.equal(w.enemies.filter(e => e.alive).length, 0);
    assert.equal(w.xp, 120 + 240);
    assert.equal(w.P.lives, 3);
    assert.ok(w.P.y > 1);
  },
  'Seitliche Berührung kostet genau einen Schild'() {
    const w = world([['vuln', 0, 5, 0]]);
    w.enemies[0].sp = 0;
    place(w, 0, 6.2);
    run(w, input({ z: -1 }), 0.5);
    assert.equal(w.P.lives, 2);
    assert.ok(w.P.z > 6.2, 'Rückstoß');
  },
  'Grube: ein Schild weg, zurück auf sicheren Boden'() {
    const w = world();
    place(w, 0, -5);
    let fell = false;
    run(w, input({ z: -1 }), 1.1, () => { fell ||= w.events.some(e => e.text === 'Datenverlust!'); if (fell) w.P.vz = 0; });
    assert.ok(fell);
    run(w, input(), 1);
    assert.equal(w.P.lives, 2);
    assert.equal(w.P.y, 0);
    assert.ok(w.P.z > -8);
  },
  'Grube ist mit Anlauf zu schaffen'() {
    const w = world();
    place(w, 0, -3);
    const inp = input({ z: -1, jump: true });
    run(w, inp, 1.2, () => { if (w.P.z < -7.2 && w.P.onGround && w.P.z > -8) inp.jumpPressed = true; });
    assert.ok(w.P.z < -12); assert.equal(w.P.lives, 3);
  },
  'Letzter Schild weg: Neustart mit vollen Schilden, XP bleiben'() {
    const w = world([['bug', 5, 5]]);
    w.xp = 700; w.P.lives = 1;
    place(w, 0, -10, -5);
    run(w, input(), 0.3);
    assert.equal(w.P.lives, 3); assert.equal(w.xp, 700); assert.equal(w.P.z, 14); assert.equal(w.enemies.length, 1);
  },
  'Haken: trifft im Kegel, auch hoch oben, aber nicht seitlich, hinten oder hinter Kisten'() {
    const hits = (x, z, y, from = [0, 5]) => {
      const w = world([['vuln', x, z, y]]);
      w.enemies[0].sp = 0;
      place(w, ...from);
      w.P.face = Math.PI;                               // Blick nach -z
      run(w, input({ shootPressed: true }), T.shotLife);
      return w.xp === 120;
    };
    assert.ok(hits(0, -3, 0)); assert.ok(hits(3, -2, 0)); assert.ok(hits(-2, -3, 3));
    assert.ok(!hits(6, 4, 0)); assert.ok(!hits(0, 9, 0));
    assert.ok(!hits(7, 3, 0, [7, 11]), 'Kiste dazwischen');
  },
  'Kapazität: 10 Würfe, dann leer, lädt nach'() {
    const w = world(); const inp = input();
    run(w, inp, 3, () => { inp.shootPressed = true; });
    assert.equal(w.events.filter(e => e.type === 'shoot').length, 10);
    assert.ok(w.events.some(e => e.type === 'empty'));
    const before = w.P.cap; run(w, input(), 2); near(w.P.cap - before, 5, 0.01, 'Aufladen');
  },
  'Bugs bleiben zwei Minuten lang auf dem Boden und im Raum'() {
    const w = world([['bug', -4, 6], ['bug', 5, 3], ['bug', 13, 4], ['bug', -6, -16], ['bug', 10, -16]]);
    place(w, 13, 11.5, 2);                              // auf einer Kiste, außer Reichweite
    run(w, input(), 120);
    assert.equal(w.enemies.length, 5);
    for (const e of w.enemies) { assert.equal(e.y, 0); assert.ok(Math.abs(e.x) < 20 && Math.abs(e.z) < 20); }
  },
  'IT-Incident verfolgt hüpfend und stürzt nicht in die Grube'() {
    const w = world([['incident', 0, 2]]);
    const e = w.enemies[0]; let top = 0;
    place(w, 0, 12);
    run(w, input(), 1.5, () => { top = Math.max(top, e.y); });
    assert.ok(e.z > 5, 'kommt näher'); near(top, 1.95, 0.15, 'Hüpfhöhe');
    w.enemies[0].z = -5; place(w, 0, -15);
    run(w, input(), 0.5); assert.ok(e.alive);
  },
  'Revisionsfeststellung: trifft Stehende, Haken fängt Zettel ab, 2 Treffer nötig'() {
    for (const dist of [4, 8, 11]) {
      const w = world([['finding', 0, 0]]);
      w.enemies[0].sp = 0; w.enemies[0].throwT = 0;
      place(w, 0, dist);
      run(w, input(), 0.4); assert.equal(w.eshots.length, 0, 'holt erst aus'); assert.ok(w.events.some(e => e.type === 'warn'), 'warnt vorher');
      run(w, input(), 1.4);
      assert.equal(w.P.lives, 2, 'aus ' + dist + ' m');
    }
    const w = world([['finding', 0, 0]]);
    w.enemies[0].sp = 0; w.enemies[0].throwT = 0;
    place(w, 0, 8);
    const inp = input();
    run(w, inp, 0.55); assert.equal(w.eshots.length, 1); w.enemies[0].pauseT = 0;
    w.enemies[0].throwT = 9;
    Object.assign(w.eshots[0], { x: 0, y: 1, z: 5, vx: 0, vy: 0, vz: 0, grav: 0 });
    w.P.face = Math.PI; inp.shootPressed = true;
    run(w, inp, 0.5); assert.equal(w.eshots.length, 0); assert.equal(w.xp, 10); assert.equal(w.P.lives, 3);
    inp.shootPressed = true; run(w, inp, 0.7); assert.equal(w.enemies[0].hp, 1); near(w.enemies[0].kz, -1, 0.1, 'Treffer schiebt nach hinten');
    inp.shootPressed = true; run(w, inp, 0.7); assert.equal(w.xp, 260);
  },
  'Checkliste: dreimal draufspringen, ohne sich dabei zu verletzen'() {
    const w = world([['checklist', 0, 5]]);
    place(w, 0.2, 5, 3); w.P.onGround = false;
    run(w, input(), 1.2);
    assert.equal(w.P.lives, 3); assert.equal(w.enemies.length, 0); assert.equal(w.xp, 25 + 25 + 150 * 3);
  },
  'Boss: ruht im Intro, springt, wirft 6 und ab halber Energie 8 Feuerbälle'() {
    seed = 42; const w = createWorld(rnd, 'boss');
    const balls = () => { let n = 0; run(w, input(), 6, () => { w.P.inv = 1; n = Math.max(n, w.eshots.length); }); return n; };
    run(w, input(), 2.5); assert.equal(w.boss.z, -7); assert.equal(w.eshots.length, 0);
    assert.equal(balls(), 6);
    w.boss.hp = 15; w.eshots = []; assert.equal(balls(), 8);
  },
  'Boss: Tritt macht 2 Schaden, wer über ihm bleibt, verbrennt sich'() {
    const w = world([], 'boss');
    w.introT = 0;
    const b = w.boss = Object.assign(createWorld(rnd, 'boss').boss, { x: 0, z: 0, onGround: true });
    w.enemies = [b];
    place(w, 0, 0, 5); w.P.onGround = false;
    run(w, input(), 0.4); assert.equal(b.hp, T.bossHp - 2); assert.equal(w.P.lives, 3);
    run(w, input(), 0.5); assert.equal(w.P.lives, 2);
  },
  'Boss besiegt: Testat erscheint, Einsammeln beendet'() {
    const w = createWorld(rnd, 'boss');
    w.boss.hp = 1; w.introT = 0; Object.assign(w.boss, { x: 0, z: 3, sp: 0 });
    place(w, 0, 9);
    run(w, input({ shootPressed: true }), 0.6);
    assert.equal(w.xp, 2000); assert.ok(!w.done);
    place(w, 0, 0); run(w, input(), 1.5); assert.ok(w.done);
    run(w, input(), 5); assert.equal(w.enemies.length, 0, 'keine neue Welle');
  },
  'Kaffee lädt auf und kommt nach'() {
    const w = createWorld(rnd, 'boss');
    w.enemies = []; run(w, input(), 0.1); w.P.cap = 20;
    const c = w.items[0]; place(w, c.x, c.z, c.y); run(w, input(), 0.05);
    near(w.P.cap, 65, 0.5, 'Kapazität'); assert.equal(w.items.length, 0);
    place(w, 0, 10); run(w, input(), T.coffeeWait + 0.1); assert.equal(w.items.length, 1);
  },
  'Level und Skills: Punkte, Wirkung, nichts doppelt'() {
    const w = world();
    assert.deepEqual([0, 299, 300, 2499, 2500, 9999].map(levelOf), [1, 1, 2, 5, 6, 6]);
    assert.ok(!learn(w, 'shield'), 'ohne Punkt');
    w.xp = 2500; assert.equal(pointsOf(w), 5);
    assert.ok(!learn(w, 'toString')); assert.ok(learn(w, 'shield')); assert.ok(!learn(w, 'shield'));
    assert.equal(w.P.lives, 4);
    for (const id of ['capacity', 'espresso', 'triple', 'stomp']) assert.ok(learn(w, id));
    assert.equal(pointsOf(w), 0); assert.equal(w.P.cap, 125);
    w.P.cap = 0; run(w, input(), 1); near(w.P.cap, 5, 0.05, 'Espresso');
    w.P.cap = 50; step(w, input({ shootPressed: true })); assert.equal(w.shots.length, 3); near(w.P.cap, 40, 0.1, 'Kosten');
    const c = world([['checklist', 0, 5]]); c.skills = { stomp: true };
    place(c, 0, 5, 3); c.P.onGround = false; run(c, input(), 0.35); assert.equal(c.enemies[0].hp, 1);
  },
  'Dreifach-Haken: drei Gegner auf einmal, aber jeden nur einmal je Wurf'() {
    const w = world([['vuln', -2, 5, 0], ['vuln', 0, 4, 0], ['vuln', 2, 5, 0]]);
    for (const e of w.enemies) e.sp = 0;
    w.skills = { triple: true }; place(w, 0, 12); w.P.face = Math.PI;
    run(w, input({ shootPressed: true }), 0.8); assert.equal(w.enemies.filter(e => e.alive).length, 0);
    const b = createWorld(rnd, 'boss', { ...freshProgress(), skills: { triple: true } });
    b.boss.sp = 0; place(b, 0, -3); b.P.face = Math.PI;
    run(b, input({ shootPressed: true }), 0.6); assert.equal(b.boss.hp, T.bossHp - 1);
  },
  'Levelaufstieg füllt Schilde auf'() {
    const w = world([['bug', 0, 9]]);
    w.enemies[0].sp = 0; w.xp = 250; w.P.lives = 1; place(w, 0, 13);
    run(w, input({ shootPressed: true }), 0.6);
    assert.equal(levelOf(w.xp), 2); assert.equal(w.P.lives, 3); assert.ok(w.events.some(e => e.type === 'levelup'));
  },
  'Büro: Gegner und Kaffee stehen frei, in einem Bereich und auf festem Boden'() {
    const w = createWorld(rnd, 'office', { ...freshProgress(), stage: 5 });
    assert.equal(w.enemies.length, w.room.enemies.length);
    const inside = (o, r, h) => w.room.solids.find(s => o.x + r > s.x0 && o.x - r < s.x1 && o.z + r > s.z0 && o.z - r < s.z1 && o.y + h > s.y0 && o.y < s.y1);
    const stands = (x, y, z) => w.room.solids.some(s => x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1 && Math.abs(s.y1 - y) < 1e-9);
    for (const e of w.enemies) {
      assert.ok(e.area, e.kind + ' ohne Bereich'); assert.ok(!inside(e, e.r, e.h), `${e.kind} steckt fest bei ${e.x}/${e.z}`);
      if (e.kind !== 'vuln') assert.ok(stands(e.x, e.y, e.z), e.kind + ' ohne Boden');
    }
    for (const [x, y, z] of [...w.room.coffee, ...w.room.backups]) assert.ok(stands(x, y, z), `Kaffee oder Backup schwebt bei ${x}/${z}`);
    for (const it of w.items) assert.ok(!inside(it, 0.3, 0.8), `${it.kind} steckt fest bei ${it.x}/${it.y}/${it.z}`);
    const top = Math.max(...w.room.points.map(p => p[1])); assert.ok(top <= 5);
  },
  'Compliance-Punkte zählen einmal, Backups nur bei fehlendem Schild'() {
    const w = createWorld(rnd, 'office', freshProgress()), n = w.items.length;
    place(w, 0, 1); step(w, input()); assert.equal(w.xp, 10); assert.equal(w.items.length, n - 1);
    const [x, y, z] = w.room.backups[0];
    const left = () => w.items.filter(it => it.kind === 'backup').length;
    place(w, x, z, y); step(w, input()); assert.equal(left(), w.room.backups.length);
    w.P.lives = 1; step(w, input()); assert.equal(w.P.lives, 2);
    w.P.lives = 1; w.P.y = -9; step(w, input());              // Niederlage: Punkt bleibt weg, Backup ist wieder da
    assert.equal(left(), w.room.backups.length); assert.ok(!w.items.some(it => it.kind === 'point' && it.x === 0));
  },
  'Türen: anfangs zu, später führen alle Wege in ihren Bereich'() {
    for (const [dir, area] of [[{ x: -1 }, 'office'], [{ x: 1 }, 'archive'], [{ z: -1 }, 'arena']]) {
      for (const [stage, want] of [[0, 'lobby'], [5, area]]) {
        const w = createWorld(rnd, 'office', { ...freshProgress(), stage });
        place(w, 0, 0); run(w, input(dir), area === 'arena' ? 2.6 : 1.5, () => { w.P.inv = 1; });
        assert.equal(w.area, want, `Stand ${stage}`);
      }
    }
  },
  'Lobby ist sicher, auch wenn Gegner an der Tür stehen'() {
    const w = createWorld(rnd, 'office', { ...freshProgress(), stage: 5 });
    for (const e of w.enemies) if (e.area === 'archive') { e.x = 11; e.z = 0; }
    place(w, 8, 0);
    run(w, input(), 20, () => { for (const e of w.enemies) if (e.area === 'archive') assert.ok(e.x >= 10); });
    assert.equal(w.P.lives, 3); assert.equal(w.boss.hp, T.bossHp);
  },
  'Geschichte komplett: Quests, Türen, Boss, Testat, Level 6 vor dem Boss'() {
    const w = createWorld(rnd, 'office');
    const meet = id => { const n = w.room.npcs.find(o => o.id === id); place(w, n.x, n.z + 1.4); w.P.onGround = true; assert.equal(npcNear(w)?.id, id); return talk(w); };
    // Haken aus nächster Nähe, bis der Gegner weg ist
    const beat = (kind, n) => {
      for (let i = 0; i < n; i++) {
        const e = w.enemies.find(o => o.kind === kind && o.alive);
        while (e.alive) { w.shots.push({ x: e.x, y: e.y + 0.3, z: e.z, r: 0.24, h: 0.48, vx: 0, vy: 0, vz: 0, life: 1, t: 0 }); step(w, input()); }
      }
    };
    assert.equal(newsFrom(w), 'kim'); meet('toni'); assert.equal(w.stage, 0);
    assert.equal(meet('kim').name, 'Kim'); assert.equal(w.stage, 1);
    meet('kim'); assert.equal(w.stage, 1, 'Quest noch offen');
    beat('bug', 5); beat('vuln', 2); assert.ok(!questDone(w)); beat('vuln', 1); assert.ok(questDone(w));
    assert.match(tracker(w).lines[0], /Kim/);
    meet('kim'); assert.equal(w.stage, 2); assert.equal(newsFrom(w), 'toni');
    meet('toni'); beat('checklist', 3); beat('finding', 2); meet('toni');
    assert.equal(w.stage, 4); assert.equal(levelOf(w.xp), 6);
    beat('boss', 1); assert.equal(w.stage, 4);
    place(w, 0, -31); run(w, input(), 2); assert.equal(w.stage, 5); assert.ok(w.done);
    place(w, 0, 0); run(w, input(), 0.1); meet('toni'); assert.ok(tracker(w).title);
  },
  'Rückkehr in die Lobby füllt leere Bereiche, Quest-Stand bleibt auch nach Niederlage'() {
    const w = createWorld(rnd, 'office', { ...freshProgress(), stage: 1, kills: { bug: 3 } });
    place(w, -12, 0); step(w, input()); assert.equal(w.area, 'office');
    w.enemies = w.enemies.filter(e => e.area !== 'office');
    place(w, 0, 0); w.P.lives = 1; step(w, input());
    assert.equal(w.enemies.filter(e => e.area === 'office').length, 10); assert.equal(w.P.lives, 3);
    place(w, -12, 0); step(w, input()); w.P.lives = 1; w.P.y = -9; step(w, input());
    assert.equal(w.area, 'lobby'); assert.equal(w.kills.bug, 3); assert.equal(w.stage, 1);
  },
  'Spielstand: hin und zurück, Kaputtes und Geschummeltes wird abgefangen'() {
    const w = createWorld(rnd, 'office', { ...freshProgress(), xp: 800, stage: 3, skills: { triple: true }, kills: { finding: 1 } });
    const back = readSave(saveOf(w));
    assert.deepEqual(back, { xp: 800, stage: 3, skills: { triple: true }, kills: { finding: 1 } });
    for (const bad of [null, '', '{', '[]', '{"v":2}', '{"v":1,"xp":-5,"stage":0}', '{"v":1,"xp":1,"stage":9}', '{"v":1,"xp":"x","stage":0}']) assert.equal(readSave(bad), null, String(bad));
    const cheat = readSave(JSON.stringify({ v: 1, xp: 300, stage: 1, skills: Object.keys(SKILLS).concat('__proto__'), kills: { bug: 99, boss: 4 } }));
    assert.equal(Object.keys(cheat.skills).length, 1); assert.deepEqual(cheat.kills, { bug: 5 });
    enterRoom(w, 'office', freshProgress()); assert.equal(w.xp, 0); assert.equal(maxLives(w) + maxCap(w), 103);
  },
  'Einstellungen: hin und zurück, Kaputtes ergibt die Vorgabe, Werte bleiben im Bereich'() {
    const o = { music: 0.4, sound: 0, speed: 1.5, shake: 0.2, flip: true, buzz: false, muted: true };
    assert.deepEqual(readOptions(JSON.stringify(o), false), o);
    for (const bad of [null, '', '{', 'null', '7', '[]', '{"music":"laut","flip":1,"speed":null}']) assert.deepEqual(readOptions(bad, false), freshOptions(false), String(bad));
    const wild = readOptions('{"music":9,"sound":-1,"speed":0,"fremd":1}', true);
    assert.deepEqual(wild, { ...freshOptions(true), music: 1, sound: 0, speed: 0.3 }); assert.equal(wild.shake, 0);
  },
  'Sichtstrahl endet an der Wand'() {
    near(raycast(world().room.solids, { x: 0, y: 1, z: 10 }, { x: 0, y: 0, z: 1 }, 50), 10, 1e-9, 'Abstand');
  },
};
for (const [name, fn] of Object.entries(tests)) {
  try { fn(); console.log('ok   ' + name); } catch (e) { console.log('FAIL ' + name + '\n     ' + e.message); process.exitCode = 1; }
}
