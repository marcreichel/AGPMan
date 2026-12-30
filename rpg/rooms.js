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
    name: 'boss', goal: { arena: [0, 0] }, areas: { arena: [-15, 15, -15, 15] },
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

// Das Büro: Lobby in der Mitte, Großraumbüro links, Archiv rechts, Arena geradeaus. Hinter dem Startpunkt führt eine
// Glasbrücke ins Rechenzentrum, von dort geht es weiter in den Quellcode.
// look sagt decor.js, welches Möbelstück den Quader ausfüllt.
function office() {
  const wall = (x0, x1, z0, z1, y0 = -8) => box('wall', x0, x1, y0, 20, z0, z1);   // höher als sichtbar, sonst käme man mit dem Doppelsprung hinüber
  const ground = (x0, x1, z0, z1) => box('ground', x0, x1, -8, 0, z0, z1);
  const block = (x0, x1, h, z0, z1, look) => ({ ...box('block', x0, x1, 0, h, z0, z1), look });
  const cloud = (x0, x1, y0, y1, z0, z1) => ({ ...box('plat', x0, x1, y0, y1, z0, z1), look: 'cloud' });
  const coins = (x0, z0, x1, z1, n, y = 0, arc = 0) => Array.from({ length: n }, (_, i) => {
    const t = n > 1 ? i / (n - 1) : 0.5;
    return [x0 + (x1 - x0) * t, y + Math.sin(t * Math.PI) * arc, z0 + (z1 - z0) * t];
  });
  const door = (need, x0, x1, z0, z1) => ({ ...box('door', x0, x1, 0, 4, z0, z1), need });   // offen ab diesem Handlungsstand
  const npc = (x, z) => box('npc', x - 0.35, x + 0.35, 0, 1.7, z - 0.35, z + 0.35);
  const rail = (x0, x1, z0, z1) => block(x0, x1, 1, z0, z1, 'rail');
  const npcs = [{ id: 'kim', x: -4.5, y: 0, z: -4.5 }, { id: 'toni', x: 4.5, y: 0, z: -4.5 }, { id: 'mika', x: 5.9, y: 0, z: 4.6 }];
  return {
    name: 'office', start: { x: 0, z: 5 }, goal: { arena: [0, -31], source: [0, 80] }, npcs,
    // x0, x1, z0, z1. Dazwischen (Türen, Gang) gilt der zuletzt betretene Bereich
    areas: { lobby: [-9, 9, -9, 9], office: [-42, -10, -14, 14], archive: [10, 42, -14, 14], arena: [-15, 15, -46, -16], server: [-18, 18, 24, 60], source: [-14, 14, 66, 94] },
    names: { lobby: 'Lobby', office: 'Großraumbüro', archive: 'Archiv', server: 'Rechenzentrum', source: 'Quellcode' },
    signs: [
      ['Großraumbüro', -8.95, 5.3, 0, Math.PI / 2], ['Archiv', 8.95, 5.3, 0, -Math.PI / 2], ['Arena', 0, 5.3, -8.95, 0],
      ['Lobby', -10.05, 5.3, 0, -Math.PI / 2], ['Lobby', 10.05, 5.3, 0, Math.PI / 2], ['Lobby', 0, 5.3, -16.05, Math.PI],
      ['Rechenzentrum', 0, 5.3, 8.95, Math.PI], ['Lobby', 0, 5.3, 24.05, 0], ['Quellcode', 0, 5.3, 59.95, Math.PI], ['Rechenzentrum', 0, 5.3, 66.05, 0],
    ],
    solids: [
      ...npcs.map(n => npc(n.x, n.z)),
      door(1, -9.7, -9.3, -2, 2), door(3, 9.3, 9.7, -2, 2), door(4, -2, 2, -9.7, -9.3), door(6, -2, 2, 9.3, 9.7), door(7, -2, 2, 60.3, 60.7),
      // Lobby und Gang
      ground(-9, 9, -9, 9), ground(-10, -9, -2, 2), ground(9, 10, -2, 2), ground(-2, 2, 9, 10), ground(-2, 2, -16, -9),
      wall(-9, -2, 9, 10), wall(2, 9, 9, 10), wall(-2, 2, 9, 10, 4), wall(-9, -2, -10, -9), wall(2, 9, -10, -9), wall(-2, 2, -10, -9, 4),
      wall(-10, -9, -15, -2), wall(-10, -9, 2, 15), wall(-10, -9, -2, 2, 4),
      wall(9, 10, -15, -2), wall(9, 10, 2, 15), wall(9, 10, -2, 2, 4),
      wall(-3, -2, -15, -10), wall(2, 3, -15, -10),
      block(-7.2, -4, 0.6, 7.7, 8.8, 'sofa'), block(7.7, 8.9, 1.1, 3.2, 7.2, 'coffeebar'),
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
      // Glasbrücke
      box('ground', -2, 2, -0.6, 0, 10, 23), ground(-2, 2, 23, 24), rail(-2.12, -1.96, 10, 23), rail(1.96, 2.12, 10, 23),
      // Rechenzentrum: Kabelschacht quer durch, dahinter ein Loch in der Mitte
      ground(-18, 18, 24, 34), ground(-18, -4, 37.5, 60), ground(4, 18, 37.5, 60), ground(-4, 4, 50, 60), { ...box('plat', -14, -11, -0.6, 0, 34, 37.5), look: 'plank' },
      wall(-19, -2, 23, 24), wall(2, 19, 23, 24), wall(-2, 2, 23, 24, 4), wall(-19, -18, 24, 60), wall(18, 19, 24, 60),
      wall(-19, -2, 60, 61), wall(2, 19, 60, 61), wall(-2, 2, 60, 61, 4),
      block(-16.5, -13.5, 1.6, 25.4, 27.4, 'cooling'), block(13.5, 16.5, 1.6, 25.4, 27.4, 'cooling'),
      block(-14, -12.8, 2.6, 41, 48, 'rackrow'), block(-9.5, -8.3, 2.6, 41, 48, 'rackrow'), block(8.3, 9.5, 2.6, 41, 48, 'rackrow'), block(12.8, 14, 2.6, 41, 48, 'rackrow'),
      block(-13, -7, 2.6, 55, 56.2, 'rackrow'), block(7, 13, 2.6, 55, 56.2, 'rackrow'), block(16.4, 17.8, 1.4, 57.6, 59.6, 'cartons'),
      cloud(-2, 2, 1.4, 2, 41.5, 45.5), cloud(-17.4, -14.2, 3.6, 4.2, 49.4, 52.6),
      // Quellcode: vier Löcher um eine Insel
      ground(-2, 2, 60, 66), wall(-3, -2, 61, 65), wall(2, 3, 61, 65),
      ground(-14, 14, 66, 73), ground(-14, 14, 87, 94), ground(-14, -9, 73, 87), ground(9, 14, 73, 87), ground(-4, 4, 73, 87), ground(-9, -4, 78, 82), ground(4, 9, 78, 82),
      wall(-15, -2, 65, 66), wall(2, 15, 65, 66), wall(-2, 2, 65, 66, 4), wall(-15, -14, 66, 94), wall(14, 15, 66, 94), wall(-15, 15, 94, 95),
      block(-12.4, -9.4, 1.4, 68.4, 69.6, 'code'), block(9.4, 12.4, 1.4, 68.4, 69.6, 'code'), block(-12.4, -9.4, 1.4, 90.4, 91.6, 'code'), block(9.4, 12.4, 1.4, 90.4, 91.6, 'code'),
      { ...box('plat', -13, -10, 3.1, 3.6, 78.5, 81.5), look: 'slab' }, { ...box('plat', 10, 13, 3.1, 3.6, 78.5, 81.5), look: 'slab' },
    ],
    // An der Wand: [Art, x, y, z, Drehung, Text]
    mounted: [
      ['window', -5.5, 3.6, 8.98, Math.PI], ['window', 4, 3.6, 8.98, Math.PI], ['clock', 7.3, 4.3, 8.98, Math.PI],
      ['poster', -8.98, 3, 5.5, Math.PI / 2, 'Kein Deployment am Freitag'], ['poster', -8.98, 3, -5.5, Math.PI / 2, 'Haben Sie heute schon gesichert?'],
      ['testat', 8.98, 3.2, 2.6, -Math.PI / 2], ['poster', 8.98, 3, -5.5, -Math.PI / 2, 'Clean Desk Policy'],
      ...[-38, -32, -20, -14].flatMap(x => [['window', x, 3.6, -13.98, 0], ['window', x, 3.6, 13.98, Math.PI]]),
      ['whiteboard', -41.98, 3, -4, Math.PI / 2], ['window', -41.98, 3.6, 3, Math.PI / 2],
      ['poster', -10.02, 3, 6, -Math.PI / 2, 'Passwort1234 ist kein Passwort'], ['poster', 41.98, 3, 0, -Math.PI / 2, 'Aufbewahrungsfrist: 10 Jahre'],
      ['poster', 18, 3, 13.98, Math.PI, 'Bitte Ruhe, hier wird geprüft'], ['poster', 26, 3, -13.98, 0, 'Vier-Augen-Prinzip'],
      ['poster', 5, 3.2, -16.02, Math.PI, 'Im Brandfall Ruhe bewahren'],
      ['poster', -7, 3.2, 24.02, 0, 'Bitte nicht am Kabel ziehen'], ['poster', 7, 3.2, 24.02, 0, 'Erst denken, dann klicken'],
      ['poster', -17.98, 3.2, 31, Math.PI / 2, 'Es ist immer DNS'], ['poster', 17.98, 3.2, 31, -Math.PI / 2, 'Hier werden Daten kalt gestellt'],
    ],
    points: [
      ...coins(-2.5, 1, 2.5, 1, 5), ...coins(-23, 0, -29, 0, 5, 0.4, 2.6), ...coins(-27, 10.5, -25, 10.5, 3), ...coins(-34, 7, -31, 7, 3, 5),
      ...coins(-18, -7.2, -13.5, -7.2, 4), [-26, 2, -4.5], ...coins(-39, -5, -39, 3, 4),
      ...coins(14, -6.3, 17, -6.3, 3), ...coins(23, 3, 29, 3, 5, 0.4, 2.2), ...coins(15, -3.75, 21, -3.75, 4, 3.2), ...coins(32, -12, 38, -12, 4), [26, 3.2, -1.2],
      ...coins(0, 13, 0, 21, 5), ...coins(-12.5, 33, -12.5, 38.5, 4), ...coins(0, 32.5, 0, 40.5, 5, 0.4, 2.4), ...coins(11.2, 41.5, 11.2, 47.5, 4), ...coins(-11.2, 41.5, -11.2, 47.5, 4), ...coins(-12, 55.6, -8, 55.6, 3, 2.6),
    ],
    backups: [[-37, 3, 6.6], [-32.5, 5, 6.3], [36, 3.2, 3.75], [18, 3.2, -8.75], [13.4, 2.6, 42.2], [-8.9, 2.6, 47], [-10.9, 1.4, 69]],
    // Rote Akten für Toni, Neustart-Schalter für Mika, Plätze, an denen der Zero-Day auftaucht: x, z, Höhe
    files: [[8.3, 1.1, 6.6], [-20.4, 0.9, -9], [-14, 1.1, 13.1], [32, 3.2, -8.75], [40.7, 1.4, 12.8], [15.2, 1.4, 5.75]],
    switches: [[15.9, 0, 45], [-15, 1.6, 26.4], [0, 2, 43.5], [-15.8, 4.2, 51]],
    spots: [[0, 90, 0], [-11.5, 84.5, 0], [11.5, 84.5, 0], [0, 76, 0], [-11.5, 75, 0], [11.5, 75, 0], [0, 70, 0], [0, 83.5, 1.6]],
    enemies: [
      ['bug', -16, 0], ['bug', -20, 10], ['bug', -21, 1], ['bug', -31, 0], ['bug', -38, -11], ['bug', -33, 11],
      ['vuln', -19, -2, 2.2], ['vuln', -26, 2, 2], ['vuln', -37, 1, 2.4], ['vuln', -32, -10.5, 2.2],
      ['checklist', 18, -6.2], ['checklist', 36, -11.8], ['checklist', 34, 0.5], ['checklist', 16, 10],
      ['finding', 21, 1], ['finding', 34, 7], ['finding', 40, -5],
      ['incident', 30, -2], ['incident', 13, -12], ['incident', 39, 11],
      ['boss', 0, -40],
      ['phish', 0, 30.5, 2.3], ['phish', -11.2, 45, 2.6], ['phish', 11.2, 45, 2.6], ['phish', 0, 54, 2.3], ['phish', 14.5, 52, 2.5],
      ['bug', -7, 30], ['bug', 8, 31], ['bug', -6, 58], ['incident', 12, 58], ['finding', 6, 40], ['finding', -6, 52],
      ['zeroday', 0, 90],
    ],
    coffee: [[-17, 2.2, 6], [-39, 1.6, 7], [18, 1.4, 5.75], [31.5, 1.4, 9.75], [-8.5, 3.76, -31], [8.5, 3.76, -31], [15, 1.6, 26.4], [-10, 2.6, 55.6], [-11.5, 3.6, 80], [11.5, 3.6, 80]],
  };
}
export const ROOMS = { test: testRoom, boss: bossRoom, office };
