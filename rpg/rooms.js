// Räume aus Quadern: x0..x1, y0..y1, z0..z1 in Metern. Gegner: [Art, x, z, y], Kaffee: [x, y, z].
const box = (kind, x0, x1, y0, y1, z0, z1) => ({ kind, x0, x1, y0, y1, z0, z1 });

// Grauer Testraum: zwei Böden mit Grube dazwischen, Kisten als Treppe, Plattformen
function testRoom() {
  return {
    name: 'test', waves: true, areas: { test: [-20, 20, -20, 20] },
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
      ['bug', -4, 6], ['bug', 5, 3], ['bug', -8, 11], ['bug', 10, -16],
      ['vuln', 0, 0, 2.2], ['vuln', -14, 9, 2.6], ['vuln', 0, -10, 2],
      ['incident', 11, -3], ['incident', -8, -16], ['finding', 15, 1], ['finding', 0, -17],
      ['checklist', -7, 3], ['checklist', 15, 7], ['checklist', -16, -5],
    ],
    coffee: [[7, 1.4, 7], [-12.8, 3.6, 0.2], [3.8, 3.6, -1.5]],
  };
}

// Arena für den Major Incident, Plattformen in der Höhe des Originals
function bossRoom() {
  return {
    name: 'boss', goal: [0, 0], areas: { arena: [-15, 15, -15, 15] },
    start: { x: 0, z: 11 },
    solids: [
      box('ground', -15, 15, -8, 0, -15, 15),
      box('wall', -16, -15, -8, 7, -16, 16), box('wall', 15, 16, -8, 7, -16, 16),
      box('wall', -15, 15, -8, 7, -16, -15), box('wall', -15, 15, -8, 7, 15, 16),
      box('plat', -10.5, -6.5, 3.1, 3.76, -2, 2), box('plat', 6.5, 10.5, 3.1, 3.76, -2, 2),
    ],
    enemies: [['boss', 0, -7]],
    coffee: [[-8.5, 3.76, 0], [8.5, 3.76, 0]],
  };
}

// Das Büro: Lobby in der Mitte, Großraumbüro links, Archiv rechts, Arena geradeaus.
// look sagt decor.js, welches Möbelstück den Quader ausfüllt.
function office() {
  const wall = (x0, x1, z0, z1, y0 = -8) => box('wall', x0, x1, y0, 7, z0, z1);
  const ground = (x0, x1, z0, z1) => box('ground', x0, x1, -8, 0, z0, z1);
  const block = (x0, x1, h, z0, z1, look) => ({ ...box('block', x0, x1, 0, h, z0, z1), look });
  const cloud = (x0, x1, y0, y1, z0, z1) => ({ ...box('plat', x0, x1, y0, y1, z0, z1), look: 'cloud' });
  const coins = (x0, z0, x1, z1, n, y = 0, arc = 0) => Array.from({ length: n }, (_, i) => {
    const t = n > 1 ? i / (n - 1) : 0.5;
    return [x0 + (x1 - x0) * t, y + Math.sin(t * Math.PI) * arc, z0 + (z1 - z0) * t];
  });
  const door = (need, x0, x1, z0, z1) => ({ ...box('door', x0, x1, 0, 4, z0, z1), need });   // offen ab diesem Handlungsstand
  const npc = (x, z) => box('npc', x - 0.35, x + 0.35, 0, 1.7, z - 0.35, z + 0.35);
  const npcs = [{ id: 'kim', x: -4.5, y: 0, z: -4.5 }, { id: 'toni', x: 4.5, y: 0, z: -4.5 }];
  return {
    name: 'office', start: { x: 0, z: 5 }, goal: [0, -31], npcs,
    // x0, x1, z0, z1. Dazwischen (Türen, Gang) gilt der zuletzt betretene Bereich
    areas: { lobby: [-9, 9, -9, 9], office: [-42, -10, -14, 14], archive: [10, 42, -14, 14], arena: [-15, 15, -46, -16] },
    names: { lobby: 'Lobby', office: 'Großraumbüro', archive: 'Archiv' },
    signs: [
      ['Großraumbüro', -8.95, 5.3, 0, Math.PI / 2], ['Archiv', 8.95, 5.3, 0, -Math.PI / 2], ['Arena', 0, 5.3, -8.95, 0],
      ['Lobby', -10.05, 5.3, 0, -Math.PI / 2], ['Lobby', 10.05, 5.3, 0, Math.PI / 2], ['Lobby', 0, 5.3, -16.05, Math.PI],
    ],
    solids: [
      ...npcs.map(n => npc(n.x, n.z)),
      door(1, -9.7, -9.3, -2, 2), door(3, 9.3, 9.7, -2, 2), door(4, -2, 2, -9.7, -9.3),
      // Lobby und Gang
      ground(-10, 10, -10, 10), ground(-2, 2, -16, -10),
      wall(-9, 9, 9, 10), wall(-9, -2, -10, -9), wall(2, 9, -10, -9), wall(-2, 2, -10, -9, 4),
      wall(-10, -9, -15, -2), wall(-10, -9, 2, 15), wall(-10, -9, -2, 2, 4),
      wall(9, 10, -15, -2), wall(9, 10, 2, 15), wall(9, 10, -2, 2, 4),
      wall(-3, -2, -15, -10), wall(2, 3, -15, -10),
      block(-4.2, -1, 0.6, 7.7, 8.8, 'sofa'), block(7.7, 8.9, 1.1, 3.2, 7.2, 'coffeebar'),
      block(-8.7, -7.9, 1.2, 7.9, 8.7, 'plant'), block(-8.7, -7.9, 1.2, -8.7, -7.9, 'plant'), block(7.9, 8.7, 1.2, -8.7, -7.9, 'plant'),
      // Großraumbüro: Grube quer durch, mit Steg
      ground(-24, -10, -14, 14), ground(-42, -28, -14, 14), { ...box('plat', -28, -24, -0.6, 0, 9, 12), look: 'plank' },
      wall(-43, -42, -15, 15), wall(-42, -10, -15, -14), wall(-42, -10, 14, 15),
      block(-17, -14, 0.9, -10, -8.5, 'desk'), block(-17, -14, 0.9, -6, -4.5, 'desk'), block(-22, -19, 0.9, -10, -8.5, 'desk'), block(-22, -19, 0.9, -6, -4.5, 'desk'),
      block(-18, -16, 2.2, 5, 7, 'cabinet'), block(-36, -33, 0.9, -8, -6.5, 'desk'), block(-36, -33, 0.9, -3, -1.5, 'desk'),
      block(-40, -38, 1.6, 6, 8, 'cartons'), block(-38, -36, 3, 6, 8, 'cabinet'),
      block(-11.7, -10.9, 1.2, 12.9, 13.7, 'plant'), block(-41.7, -40.9, 1.2, -13.7, -12.9, 'plant'), block(-41.7, -40.9, 1.2, 12.9, 13.7, 'plant'),
      block(-11.2, -10.4, 1.4, -13.7, -12.9, 'cooler'), block(-14.6, -13.2, 1.1, 12.6, 13.7, 'copier'),
      cloud(-34.5, -30.5, 4.4, 5, 5.5, 8.5), cloud(-27.5, -24.5, 1.4, 2, -6, -3),
      // Archiv: Regalreihen und ein Loch in der Mitte
      ground(10, 24, -14, 14), ground(28, 42, -14, 14), ground(24, 28, -14, -4), ground(24, 28, 4, 14),
      wall(42, 43, -15, 15), wall(10, 42, -15, -14), wall(10, 42, 14, 15),
      block(14, 22, 3.2, -9.5, -8, 'shelf'), block(14, 22, 3.2, -4.5, -3, 'shelf'), block(14, 22, 1.4, 5, 6.5, 'shelf'),
      block(30, 38, 3.2, -9.5, -8, 'shelf'), block(30, 38, 3.2, 3, 4.5, 'shelf'), block(30, 33, 1.4, 9, 10.5, 'archivebox'),
      block(39.8, 41.7, 1.4, 12, 13.7, 'archivebox'), block(10.3, 12, 0.7, 12.4, 13.7, 'archivebox'),
      cloud(24.5, 27.5, 2.6, 3.2, -2, 2),
      // Arena
      ground(-15, 15, -46, -16),
      wall(-16, -2, -16, -15), wall(2, 16, -16, -15), wall(-2, 2, -16, -15, 4),
      wall(-16, -15, -47, -16), wall(15, 16, -47, -16), wall(-15, 15, -47, -46),
      cloud(-10.5, -6.5, 3.1, 3.76, -33, -29), cloud(6.5, 10.5, 3.1, 3.76, -33, -29),
      block(-15, -13.8, 3, -44, -36, 'rack'), block(-15, -13.8, 3, -26, -18, 'rack'), block(13.8, 15, 3, -44, -36, 'rack'), block(13.8, 15, 3, -26, -18, 'rack'),
      block(-12, -4, 3, -46, -44.8, 'rack'), block(4, 12, 3, -46, -44.8, 'rack'),
    ],
    // An der Wand: [Art, x, y, z, Drehung, Text]
    mounted: [
      ['window', -5.5, 3.6, 8.98, Math.PI], ['window', 4, 3.6, 8.98, Math.PI], ['clock', 0, 4.6, 8.98, Math.PI],
      ['poster', -8.98, 3, 5.5, Math.PI / 2, 'Kein Deployment am Freitag'], ['poster', -8.98, 3, -5.5, Math.PI / 2, 'Haben Sie heute schon gesichert?'],
      ['testat', 8.98, 3.2, 2.6, -Math.PI / 2], ['poster', 8.98, 3, -5.5, -Math.PI / 2, 'Clean Desk Policy'],
      ...[-38, -32, -20, -14].flatMap(x => [['window', x, 3.6, -13.98, 0], ['window', x, 3.6, 13.98, Math.PI]]),
      ['whiteboard', -41.98, 3, -4, Math.PI / 2], ['window', -41.98, 3.6, 3, Math.PI / 2],
      ['poster', -10.02, 3, 6, -Math.PI / 2, 'Passwort1234 ist kein Passwort'], ['poster', 41.98, 3, 0, -Math.PI / 2, 'Aufbewahrungsfrist: 10 Jahre'],
      ['poster', 18, 3, 13.98, Math.PI, 'Bitte Ruhe, hier wird geprüft'], ['poster', 26, 3, -13.98, 0, 'Vier-Augen-Prinzip'],
      ['poster', 5, 3.2, -16.02, Math.PI, 'Im Brandfall Ruhe bewahren'],
    ],
    points: [
      ...coins(-2.5, 1, 2.5, 1, 5), ...coins(-23, 0, -29, 0, 5, 0.4, 2.6), ...coins(-27, 10.5, -25, 10.5, 3), ...coins(-34, 7, -31, 7, 3, 5),
      ...coins(-18, -7.2, -13.5, -7.2, 4), [-26, 2, -4.5], ...coins(-39, -5, -39, 3, 4),
      ...coins(14, -6.3, 17, -6.3, 3), ...coins(23, 3, 29, 3, 5, 0.4, 2.2), ...coins(15, -3.75, 21, -3.75, 4, 3.2), ...coins(32, -12, 38, -12, 4), [26, 3.2, -1.2],
    ],
    backups: [[-37, 3, 6.6], [-32.5, 5, 6.3], [36, 3.2, 3.75], [18, 3.2, -8.75]],
    enemies: [
      ['bug', -16, 0], ['bug', -20, 10], ['bug', -21, 1], ['bug', -31, 0], ['bug', -38, -11], ['bug', -33, 11],
      ['vuln', -19, -2, 2.2], ['vuln', -26, 2, 2], ['vuln', -37, 1, 2.4], ['vuln', -32, -10.5, 2.2],
      ['checklist', 18, -6.2], ['checklist', 36, -11.8], ['checklist', 34, 0.5], ['checklist', 16, 10],
      ['finding', 21, 1], ['finding', 34, 7], ['finding', 40, -5],
      ['incident', 30, -2], ['incident', 13, -12], ['incident', 39, 11],
      ['boss', 0, -40],
    ],
    coffee: [[-17, 2.2, 6], [-39, 1.6, 7], [18, 1.4, 5.75], [31.5, 1.4, 9.75], [-8.5, 3.76, -31], [8.5, 3.76, -31]],
  };
}
export const ROOMS = { test: testRoom, boss: bossRoom, office };
