// Einrichtung des Büros: Möbel, Böden, Wände, Lampen, Stadt und Lichtstimmung. Rein optisch, Maße kommen aus rooms.js.
import * as THREE from './vendor/three.module.js';
import { bake, C, canvasMat, emblem, FONT, group, makeSign, part, sphere } from './models.js';

const cube = (w, h, d) => new THREE.BoxGeometry(w, h, d);
// Quader mit runden Kanten: Die fangen das Licht, scharfe Kanten sehen nach Baukasten aus
function box(w, h, d, r = 0.035) {
  if (Math.min(w, h, d) <= 0.05) return cube(w, h, d);                      // zu dünn, die Rundung sieht niemand
  r = Math.min(r, w * 0.45, h * 0.45, d * 0.45);
  const g = new THREE.BoxGeometry(1, 1, 1, 3, 3, 3), p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3();
  const side = x => Math.abs(x) > 0.4 ? Math.sign(x) : 0, at = (x, l) => Math.sign(x) * (l / 2 - r);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    v.set(side(x), side(y), side(z)).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
    p.setXYZ(i, at(x, w) + v.x * r, at(y, h) + v.y * r, at(z, d) + v.z * r);
  }
  return g;
}
const tube = (r, h, r2 = r) => new THREE.CylinderGeometry(r, r2, h, 28);
const hash = i => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const pick = (list, i) => list[Math.floor(hash(i) * list.length)];
const cache = {};
const once = (key, make) => cache[key] ??= make();

// Lichtstimmung je Bereich: Himmel, Boden, Stärke | Hauptlicht, Stärke | Lampen, Stärke | Umgebung
export const MOODS = {
  lobby: ['#fff0de', '#4d4660', 0.55, '#ffe6c8', 1.5, '#ffcf9a', 15, 0.55],
  office: ['#e4e8ff', '#45455e', 0.75, '#ffe4c4', 1.8, '#eef1ff', 30, 0.55],
  archive: ['#ffe0b8', '#40322c', 0.6, '#ffd6a8', 1.5, '#ffb469', 42, 0.45],
  arena: ['#bcc6e8', '#2c2738', 0.6, '#cfd6ff', 1.35, '#8fa6ff', 30, 0.45],
  server: ['#dff4ff', '#3b4658', 0.7, '#e6f4ff', 1.45, '#a8e4ff', 34, 0.5],
  serverOff: ['#ffc9c9', '#33202c', 0.42, '#ffb3a8', 0.9, '#ff4a3d', 40, 0.3],              // bis alle Server wieder laufen
  source: ['#c9f7de', '#221b3d', 0.5, '#c4d8ff', 1.05, '#7df0b0', 30, 0.4],
};
// Lampen je Bereich, höchstens vier: x, y, z
const LAMPS = {
  lobby: [[0, 5.5, 0.5]],
  office: [[-18, 5.7, -7.2], [-18, 5.7, 6.5], [-36, 5.7, -6], [-38.5, 5.7, 5]],
  archive: [[18, 4.9, -0.6], [34, 4.9, -2.6], [18, 4.9, 10], [35, 4.9, 9.5]],
  arena: [[-8, 5.8, -23], [8, 5.8, -23], [-8, 5.8, -39], [8, 5.8, -39]],
  server: [[-9, 5.6, 30], [9, 5.6, 30], [-11.2, 5.6, 48], [11.2, 5.6, 48]],
  source: [[-9, 5.8, 72], [9, 5.8, 72], [-9, 5.8, 88], [9, 5.8, 88]],
};

// ---------------------------------------------------------------------------
// Böden: ein Bild deckt 4 x 4 m ab
// ---------------------------------------------------------------------------
const PX = 256;   // je Meter
// Der Glanz steht im Alphakanal, post.js spiegelt dort den Raum
function glossy(m, gloss) {
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>\n gl_FragColor.a = ${(1 - gloss).toFixed(2)};`); };
  m.customProgramCacheKey = () => 'gloss' + gloss;
  return m;
}
const tiled = t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; return t; };
// Steht als blasse Gravur im Boden des Quellcodes
const CODE = ['async function pruefung(system) {', '  const bugs = await finde(system);', '  if (bugs.length === 0) return testat;', '  // TODO: Kommentar schreiben', '  for (const bug of bugs) {',
  '    await behebe(bug);', '    kapazitaet -= 10;', '  }', '  while (!kaffee) warte(1);', '  if (heute === "Freitag") {', '    throw new Error("Kein Deployment");', '  }', '  return pruefung(system);', '}', '',
  '// läuft, bitte nicht anfassen'];
const FLOORS = {
  // Terrazzo in großen Platten mit Messingfugen
  lobby(c, rect) {
    for (let i = 0; i < 4; i++) rect(i % 2 * 2, (i >> 1) * 2, 2, 2, `hsl(${250 + hash(i) * 10}, 9%, ${57 + hash(i + 9) * 4}%)`);
    for (let i = 0; i < 4200; i++) {
      const x = hash(i) * 4 * PX, y = hash(i + 0.3) * 4 * PX, r = (0.005 + hash(i + 0.6) ** 3 * 0.02) * PX, a = hash(i + 0.8) * 6;
      c.fillStyle = pick(['#c9c4d6', '#7f7a94', '#5f5a78', '#b39a78', '#aca6c0', '#d8d3e4'], i + 0.1);
      c.beginPath();
      for (let k = 0; k < 5; k++) { const b = a + k * 1.257, q = r * (0.7 + hash(i * 5 + k) * 0.5); c.lineTo(x + Math.cos(b) * q, y + Math.sin(b) * q); }
      c.fill();
    }
    for (const k of [0, 2]) { rect(k, 0, 0.018, 4, '#8c7148'); rect(0, k, 4, 0.018, '#8c7148'); }
  },
  // Teppichfliesen mit Flor
  office(c, rect) {
    for (let i = 0; i < 64; i++) {
      const x = i % 8 / 2, y = (i >> 3) / 2, k = hash(i + 3), accent = hash(i + 0.4) > 0.9;
      rect(x, y, 0.5, 0.5, accent ? `hsl(243, 20%, ${37 + k * 4}%)` : `hsl(228, 9%, ${32 + k * 4}%)`);
      const turned = (i + (i >> 3)) % 2;
      for (let j = 0; j < 260; j++) {
        const u = hash(i * 300 + j) * 0.49, v = hash(i * 300 + j + 0.5) * 0.49;
        rect(x + u, y + v, turned ? 0.03 : 0.006, turned ? 0.006 : 0.03, j % 2 ? 'rgba(255,255,255,0.055)' : 'rgba(8,8,24,0.13)');
      }
      rect(x, y, 0.5, 0.004, 'rgba(0,0,0,0.3)'); rect(x, y, 0.004, 0.5, 'rgba(0,0,0,0.3)');
    }
  },
  // Fischgrätparkett: (x - y) mod 8 sagt, ob eine Diele liegt oder steht
  archive(c, rect) {
    const u = 4 / 24;
    for (let x = -4; x < 24; x++) for (let y = -4; y < 24; y++) {
      const m = ((x - y) % 8 + 8) % 8, flat = m === 0, up = m === 7;
      if (!flat && !up) continue;
      const k = hash(((x + 24) % 24) * 31 + ((y + 24) % 24) * 7 + (up ? 0.5 : 0)), w = flat ? 4 * u : u, h = flat ? u : 4 * u;
      rect(x * u, y * u, w, h, `hsl(${22 + k * 9}, ${42 + k * 14}%, ${23 + k * 12}%)`);
      for (let g = 0; g < 7; g++) {
        const o = hash(k * 99 + g) * u, s = hash(k * 77 + g) * 2 * u;
        rect(x * u + (flat ? s : o), y * u + (flat ? o : s), flat ? 2 * u : 0.004, flat ? 0.004 : 2 * u, g % 2 ? 'rgba(30,10,0,0.22)' : 'rgba(255,190,120,0.08)');
      }
      rect(x * u, y * u, w, 0.006, 'rgba(0,0,0,0.5)'); rect(x * u, y * u, 0.006, h, 'rgba(0,0,0,0.5)');
      rect(x * u, y * u + 0.006, w, 0.004, 'rgba(255,220,170,0.10)');
    }
  },
  // Doppelboden im Rechenzentrum, manche Platten gelocht
  arena(c, rect) {
    for (let i = 0; i < 16; i++) {
      const x = i % 4, y = i >> 2;
      rect(x, y, 1, 1, '#0c0f1c');
      rect(x + 0.012, y + 0.012, 0.976, 0.976, `hsl(228, 20%, ${20 + hash(i + 5) * 5}%)`);
      rect(x + 0.012, y + 0.012, 0.976, 0.008, 'rgba(255,255,255,0.18)');
      if (hash(i + 7) > 0.62) for (let a = 0; a < 9; a++) for (let b = 0; b < 9; b++) { c.fillStyle = '#05070f'; c.beginPath(); c.arc((x + 0.18 + a * 0.08) * PX, (y + 0.18 + b * 0.08) * PX, 0.022 * PX, 0, 7); c.fill(); }
      else for (const [a, b] of [[0.07, 0.07], [0.93, 0.07], [0.07, 0.93], [0.93, 0.93]]) { c.fillStyle = '#0a0d18'; c.beginPath(); c.arc((x + a) * PX, (y + b) * PX, 0.016 * PX, 0, 7); c.fill(); }
    }
  },
  // Helle Lochplatten, durch die kalte Luft kommt
  server(c, rect) {
    for (let i = 0; i < 16; i++) {
      const x = i % 4, y = i >> 2;
      rect(x, y, 1, 1, '#4d5a70');
      rect(x + 0.01, y + 0.01, 0.98, 0.98, `hsl(208, 16%, ${50 + hash(i + 2) * 7}%)`);
      rect(x + 0.01, y + 0.01, 0.98, 0.008, 'rgba(255,255,255,0.4)');
      if ((x + y) % 2) for (let a = 0; a < 7; a++) for (let b = 0; b < 14; b++) rect(x + 0.13 + a * 0.11, y + 0.1 + b * 0.058, 0.075, 0.022, '#1c2536');
      else for (const [a, b] of [[0.06, 0.06], [0.94, 0.06], [0.06, 0.94], [0.94, 0.94]]) { c.fillStyle = '#39455a'; c.beginPath(); c.arc((x + a) * PX, (y + b) * PX, 0.015 * PX, 0, 7); c.fill(); }
    }
  },
  // Dunkle Platten. Der Code ist nur aus der Nähe zu lesen, damit Gegner und Geschosse sich abheben
  source(c, rect) {
    for (let i = 0; i < 4; i++) { rect(i % 2 * 2, (i >> 1) * 2, 2, 2, '#0b1220'); rect(i % 2 * 2 + 0.01, (i >> 1) * 2 + 0.01, 1.98, 1.98, i % 3 ? '#131d31' : '#151f35'); }
    c.save();
    c.translate(4 * PX, 4 * PX); c.rotate(Math.PI);                        // lesbar, wenn man von der Tür kommt
    c.font = '500 40px ui-monospace, Menlo, monospace'; c.textBaseline = 'middle'; c.fillStyle = '#20324a';
    CODE.forEach((row, i) => c.fillText(row, 24, (i + 0.5) * PX / 4));
    c.restore();
  },
};
// Was am Boden selbst leuchtet: Zeichnung, Stärke
const GLOW = {
  arena: [(c, rect) => { rect(0, 0, 4, 4, '#000000'); rect(0, 0, 4, 0.02, '#5b7cff'); rect(0, 0, 0.02, 4, '#5b7cff'); }, 1.6],
  server: [(c, rect) => { rect(0, 0, 4, 4, '#000000'); rect(0, 0, 4, 0.03, '#35d6ff'); rect(0, 0, 0.03, 4, '#35d6ff'); }, 1.5],
  source: [(c, rect) => { rect(0, 0, 4, 4, '#000000'); rect(0, 0, 4, 0.02, '#3fae7c'); rect(0, 0, 0.02, 4, '#3fae7c'); }, 0.9],
};
const SHINE = { lobby: [0.32, 0.75], office: [0.95, 0], archive: [0.42, 0.42], arena: [0.36, 0.6], server: [0.34, 0.5], source: [0.3, 0.5] };   // Rauheit, Spiegelung
const floorMat = kind => once('floor-' + kind, () => {
  const paint = f => canvasMat(4 * PX, 4 * PX, c => f(c, (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x * PX, y * PX, w * PX, h * PX); }));
  const m = paint(FLOORS[kind]), [rough, gloss] = SHINE[kind];
  tiled(m.map);
  m.roughness = rough; m.bumpMap = m.map; m.bumpScale = kind === 'office' ? 2.5 : 0.8;
  if (GLOW[kind]) {
    m.emissiveMap = tiled(paint(GLOW[kind][0]).map);
    m.emissive.set('#ffffff'); m.emissiveIntensity = GLOW[kind][1];
  }
  return gloss ? glossy(m, gloss) : m;
});

// ---------------------------------------------------------------------------
// Möbel: g steht in der Mitte des Quaders auf dem Boden, w/h/d sind dessen Maße
// ---------------------------------------------------------------------------
const screenMat = once('code', () => {
  const m = canvasMat(256, 512, c => {
    c.fillStyle = '#0b1020'; c.fillRect(0, 0, 256, 512);
    for (let r = 0; r < 32; r++) {
      let x = 12 + Math.floor(hash(r) * 4) * 16;
      for (let k = 0; k < 5 && x < 220; k++) {
        const w = 14 + hash(r * 9 + k) * 50;
        c.fillStyle = pick(['#a5b4fc', '#4ade80', '#fb923c', '#f472b6', '#e2e8f0'], r * 5 + k); c.fillRect(x, r * 16 + 4, w, 7);
        x += w + 9;
      }
    }
  }, 1.5);
  m.map.wrapT = THREE.RepeatWrapping;
  m.map.repeat.set(1, 0.32);
  return m;
});
const LEDS = 4;   // Blinkbilder übereinander
const rackMat = once('rack', () => {
  const m = canvasMat(256, 512 * LEDS, c => {
    for (let f = 0; f < LEDS; f++) {
      c.fillStyle = '#0f172a'; c.fillRect(0, f * 512, 256, 512);
      for (let u = 0; u < 20; u++) {
        const y = f * 512 + 8 + u * 25;
        c.fillStyle = u % 5 === 4 ? '#1f2a3d' : '#374151'; c.fillRect(12, y, 232, 21);
        c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(12, y, 232, 2);
        c.fillStyle = '#0b1120'; for (let x = 24; x < 150; x += 9) c.fillRect(x, y + 7, 5, 8);
        for (let l = 0; l < 3; l++) {
          const on = hash(u * 13 + l * 5 + f * 31) > 0.45, hot = hash(u * 3 + l) > 0.72;
          c.fillStyle = on ? (hot ? '#f87171' : l ? '#4ade80' : '#60a5fa') : '#14301f'; c.fillRect(178 + l * 20, y + 7, 10, 8);
        }
      }
    }
  }, 1.7);
  m.map.wrapS = THREE.RepeatWrapping;
  m.map.repeat.set(1, 1 / LEDS);
  return m;
});
const BINDERS = ['#4f46e5', '#b91c1c', '#15803d', '#b45309', '#0f766e', '#7c3aed', '#d6d3d1', '#1f2937'];

// Leuchten im Rechenzentrum: rot, solange Server stehen, danach blau. Zeichen, die an den Wänden des Quellcodes herunterlaufen
const statusMat = once('status', () => new THREE.MeshBasicMaterial({ color: '#ff3b30' }));
const lamp = (parent, geo, x, y, z) => { const m = new THREE.Mesh(geo, statusMat); m.position.set(x, y, z); parent.add(m); };
const rainMat = once('rain', () => {
  const m = canvasMat(512, 1024, c => {
    c.fillStyle = '#060a14'; c.fillRect(0, 0, 512, 1024);
    c.font = '600 26px ui-monospace, Menlo, monospace'; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let x = 0; x < 16; x++) {
      const head = Math.floor(hash(x) * 32), len = 9 + hash(x + 0.5) * 16, hue = hash(x + 0.2) > 0.75 ? 285 : 152;
      for (let i = 0; i < len; i++) {
        const y = (head - i + 64) % 32;                                    // läuft oben wieder hinein, damit es sich nahtlos wiederholt
        c.fillStyle = i ? `hsla(${hue}, 80%, 62%, ${(1 - i / len) * 0.75})` : '#eafff4';
        c.fillText('01{}();=<>/+*#$&'[Math.floor(hash(x * 40 + y) * 16)], x * 32 + 16, y * 32 + 16);
      }
    }
  }, 0.85);
  return tiled(m.map), m;
});

const FURNITURE = {
  desk(g, w, h, d) {
    part(g, box(w, 0.07, d), '#e6c99f', 0, h - 0.035);
    for (const s of [-1, 1]) part(g, box(0.06, h - 0.07, d * 0.9), '#cfd6e6', s * (w / 2 - 0.08), (h - 0.07) / 2, 0, 'metal');
    part(g, box(0.5, 0.55, d * 0.7), '#94a3b8', w / 2 - 0.42, h - 0.36);
    for (const y of [0.18, 0.4]) part(g, box(0.2, 0.03, 0.03), '#e2e8f0', w / 2 - 0.42, h - y, d * 0.36);
    for (const x of [-0.62, 0.3]) {
      part(g, box(0.28, 0.03, 0.2), '#1f2937', x, h + 0.015, -0.3);
      part(g, box(0.05, 0.22, 0.05), '#cfd6e6', x, h + 0.12, -0.34, 'metal');
      part(g, box(0.84, 0.52, 0.05), '#1f2937', x, h + 0.46, -0.3);
      const s = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.44), screenMat);
      s.position.set(x, h + 0.46, -0.27);
      g.add(s);
    }
    part(g, box(0.56, 0.03, 0.18), '#e2e8f0', -0.15, h + 0.015, 0.14);
    part(g, sphere(0.05, 0.8, 0.5, 1.2), '#e2e8f0', 0.3, h + 0.02, 0.16);
    part(g, new THREE.CylinderGeometry(0.06, 0.05, 0.13, 12), pick(['#ffffff', C.indigoL, '#fca5a5'], g.position.x), -w / 2 + 0.3, h + 0.065, 0.2);
    part(g, box(0.24, 0.05, 0.32), '#f8fafc', w / 2 - 0.35, h + 0.025, 0.2).rotation.y = 0.2;
    // Drehstuhl
    const c = group(g, -0.2, 0, d / 2 + 0.12);
    c.rotation.y = hash(g.position.z) - 0.5;
    part(c, box(0.52, 0.11, 0.48, 0.05), C.indigo, 0, 0.5, 0, 'matt');
    part(c, box(0.46, 0.56, 0.1, 0.05), C.indigo, 0, 0.86, 0.24, 'matt');
    part(c, new THREE.CylinderGeometry(0.035, 0.035, 0.42, 8), '#cfd6e6', 0, 0.26, 0, 'metal');
    for (let i = 0; i < 5; i++) part(c, box(0.3, 0.04, 0.05).translate(0.15, 0, 0), '#cfd6e6', 0, 0.06, 0, 'metal').rotation.y = i * 1.257;
  },
  cabinet(g, w, h, d) {
    part(g, box(w, h, d), '#a8b4c6', 0, h / 2);
    part(g, box(w + 0.05, 0.07, d + 0.05), '#c99a63', 0, h - 0.035);
    const rows = Math.max(2, Math.round(h / 0.62)), cols = Math.round(w), dh = (h - 0.2) / rows, dw = w / cols;
    for (const s of [-1, 1]) for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
      const x = -w / 2 + dw * (c + 0.5), y = 0.08 + dh * (r + 0.5);
      part(g, box(dw - 0.08, dh - 0.06, 0.04), '#c9d3e0', x, y, s * (d / 2 + 0.01));
      part(g, box(0.3, 0.04, 0.06), '#e8dcc0', x, y - dh * 0.14, s * (d / 2 + 0.05), 'gold');
      part(g, box(0.26, 0.11, 0.02), '#f8fafc', x, y + dh * 0.18, s * (d / 2 + 0.035));
    }
  },
  cartons(g, w, h, d) { crates(g, w, h, d, ['#d9a96f', '#cf9c60', '#c8935a'], '#ead0a2'); },
  archivebox(g, w, h, d) { crates(g, w, h, d, ['#e7e5e4', '#d6d3d1', '#dfdcd8'], '#a8a29e'); },
  shelf(g, w, h, d) {
    const wood = '#6f472b', rows = Math.max(1, Math.round(h / 0.8)), rh = (h - 0.08) / rows;
    part(g, box(w, 0.08, d), '#8a5a35', 0, h - 0.04);
    part(g, box(w - 0.1, h - 0.1, 0.06), '#4a2f18', 0, h / 2);
    const bays = Math.round(w / 2);
    for (let i = 0; i <= bays; i++) part(g, box(0.09, h - 0.08, d), wood, -w / 2 + 0.045 + i * (w - 0.09) / bays, (h - 0.08) / 2);
    for (let r = 0; r < rows; r++) {
      part(g, box(w, 0.07, d - 0.04), wood, 0, r * rh + 0.035);
      for (const s of [-1, 1]) for (let x = -w / 2 + 0.24, i = 0; x < w / 2 - 0.2; i++) {
        const k = r * 100 + i + (s > 0 ? 50 : 0) + g.position.z * 7, bw = 0.13 + hash(k) * 0.1;
        if (hash(k + 0.5) > 0.12) {                                  // hier und da eine Lücke
          const bh = rh * (0.62 + hash(k + 0.3) * 0.16);
          const b = part(g, cube(bw, bh, 0.5), pick(BINDERS, k + 0.7), x + bw / 2, r * rh + 0.07 + bh / 2, s * (d / 2 - 0.29));
          part(b, cube(bw * 0.62, bh * 0.3, 0.02), '#fafaf9', 0, bh * 0.14, s * 0.25);
        }
        x += bw + 0.02;
      }
    }
  },
  rack(g, w, h, d) {
    part(g, box(w, h, d), '#161b30', 0, h / 2, 0, 'metal');
    part(g, box(w + 0.04, 0.08, d + 0.04), '#5a6694', 0, h - 0.04, 0, 'metal');
    // Front zur Raummitte
    const side = w < d, len = side ? d : w, geo = new THREE.PlaneGeometry(len - 0.1, h - 0.2), uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * Math.round(len / 1.3));
    const m = new THREE.Mesh(geo, rackMat), to = side ? -Math.sign(g.position.x) : 1;
    m.position.set(side ? to * (w / 2 + 0.03) : 0, h / 2, side ? 0 : d / 2 + 0.03);
    m.rotation.y = side ? to * Math.PI / 2 : 0;
    g.add(m);
  },
  // Frei stehende Reihe, Türen auf beiden Langseiten
  rackrow(g, w, h, d) {
    const side = w < d, len = side ? d : w, deep = side ? w : d, n = Math.round(len / 1.17);
    const own = group(g, 0, 0, 0);
    own.rotation.y = side ? Math.PI / 2 : 0;
    part(own, box(len, h, deep), '#161b30', 0, h / 2, 0, 'metal');
    part(own, box(len + 0.04, 0.08, deep + 0.04), '#8494bf', 0, h - 0.04, 0, 'metal');
    for (let i = 0; i <= n; i++) for (const k of [-1, 1]) part(own, cube(0.05, h - 0.1, 0.04), '#5a6694', -len / 2 + 0.03 + i * (len - 0.06) / n, h / 2, k * (deep / 2 + 0.03), 'metal');
    for (const k of [-1, 1]) {
      const geo = new THREE.PlaneGeometry(len - 0.1, h - 0.2), uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * n);
      const m = new THREE.Mesh(geo, rackMat);
      m.position.set(0, h / 2, k * (deep / 2 + 0.02));
      m.rotation.y = k < 0 ? Math.PI : 0;
      own.add(m);
      lamp(own, cube(len - 0.1, 0.04, 0.03), 0, h - 0.13, k * (deep / 2 + 0.04));
    }
  },
  // Klimagerät mit zwei Lüftern oben und Lamellen vorn
  cooling(g, w, h, d) {
    part(g, box(w, h - 0.06, d, 0.06), '#e7edf6', 0, (h - 0.06) / 2);
    for (const k of [-1, 1]) for (let i = 0; i < 9; i++) part(g, cube(w - 0.5, 0.05, 0.05), '#8fa0bb', 0, 0.35 + i * 0.12, k * (d / 2 + 0.01));
    for (const s of [-1, 1]) {
      part(g, tube(0.62, 0.05), '#33405a', s * w / 4, h - 0.045, 0);
      part(g, new THREE.TorusGeometry(0.62, 0.04, 8, 40).rotateX(Math.PI / 2), '#cfd6e6', s * w / 4, h - 0.03, 0, 'metal');
      for (let i = 0; i < 5; i++) part(g, cube(0.5, 0.02, 0.16).translate(0.3, 0, 0), '#8494bf', s * w / 4, h - 0.02, 0, 'metal').rotation.set(0, i * 1.257, 0);
    }
    for (const k of [-1, 1]) lamp(g, cube(w - 0.3, 0.05, 0.03), 0, 0.18, k * (d / 2 + 0.02));
  },
  // Geländer der Brücke: Glas zwischen Metallpfosten
  rail(g, w, h, d) {
    for (let z = -d / 2 + 0.1; z <= d / 2; z += (d - 0.2) / 8) part(g, box(0.07, h, 0.07, 0.02), '#cfd6e6', 0, h / 2, z, 'metal');
    part(g, box(0.12, 0.07, d, 0.03), '#e8dcc0', 0, h - 0.03, 0, 'gold');
    part(g, cube(0.05, 0.04, d), '#a5b4fc', 0, 0.04, 0, 'glow');
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(d, h - 0.16).rotateY(Math.PI / 2), once('pane', () => new THREE.MeshStandardMaterial({ color: '#9fb4ff', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide })));
    pane.position.y = h / 2;
    g.add(pane);
  },
  // Codeblock: dunkler Würfel mit Zeilen, oben eine helle Kante
  code(g, w, h, d) {
    part(g, box(w, h - 0.03, d, 0.05), '#101a30', 0, (h - 0.03) / 2, 0, 'gloss');
    part(g, box(w + 0.04, 0.06, d + 0.04, 0.02), '#7df0b0', 0, h - 0.03, 0, 'lit');
    for (const k of [-1, 1]) for (let r = 0; r < 5; r++) for (let x = -w / 2 + 0.2 + (r % 3) * 0.24, i = 0; x < w / 2 - 0.5 && i < 4; i++) {
      const l = 0.18 + hash(r * 9 + i + g.position.x) * 0.5;
      part(g, cube(Math.min(l, w / 2 - 0.12 - x), 0.07, 0.02), pick(['#7fe8b2', '#ff7ac6', '#c4a5ff', '#ffb86b', '#9fb0d8'], r * 5 + i + g.position.z), k * (x + l / 2), h - 0.32 - r * 0.2, k * (d / 2 + 0.005), 'glow');
      x += l + 0.1;
    }
  },
  // Schwebende Platte im Quellcode
  slab(g, w, h, d) {
    part(g, box(w, h - 0.16, d, 0.08), '#1a2444', 0, h / 2 + 0.05, 0, 'gloss');
    part(g, box(w - 0.3, 0.05, d - 0.3), '#2c3d6e', 0, h - 0.03);
    for (const [x, z, a, b] of [[0, 1, w, 0.05], [0, -1, w, 0.05], [1, 0, 0.05, d], [-1, 0, 0.05, d]]) part(g, cube(a, 0.05, b), '#7df0b0', x * w / 2, h - 0.12, z * d / 2, 'glow');
    part(g, new THREE.ConeGeometry(w * 0.32, 0.5, 4).rotateX(Math.PI).rotateY(Math.PI / 4), '#101a30', 0, 0, 0, 'gloss');
  },
  sofa(g, w, h, d) {
    const cloth = '#4a42c4';
    part(g, box(w, h * 0.42, d, 0.1), cloth, 0, h * 0.42, 0, 'matt');
    part(g, box(w, 0.8, 0.3, 0.12), cloth, 0, 0.74, d / 2 - 0.15, 'matt');
    for (const s of [-1, 1]) {
      part(g, box(0.3, 0.5, d, 0.12), cloth, s * (w / 2 - 0.15), h * 0.88, 0, 'matt');
      part(g, box(w / 2 - 0.31, 0.2, d - 0.32, 0.08), '#5d54dd', s * (w / 4 - 0.15), h - 0.08, -0.12, 'matt');
      part(g, box(w / 2 - 0.34, 0.46, 0.2, 0.09), '#5d54dd', s * (w / 4 - 0.15), h + 0.24, d / 2 - 0.36, 'matt').rotation.x = 0.12;
      for (const z of [-1, 1]) part(g, tube(0.03, 0.14, 0.02), '#e8dcc0', s * (w / 2 - 0.2), 0.06, z * (d / 2 - 0.15), 'gold');
    }
    part(g, box(0.42, 0.42, 0.16, 0.08), '#ffb84d', -w / 2 + 0.55, h + 0.22, 0.02, 'matt').rotation.set(-0.35, 0.3, 0.1);
  },
  coffeebar(g, w, h, d) {
    part(g, box(w, h - 0.08, d), '#5a3b28', 0, (h - 0.08) / 2);
    part(g, box(w + 0.08, 0.08, d + 0.08), '#f4f0ff', 0, h - 0.04, 0, 'gloss');
    for (let i = 0; i < 26; i++) part(g, cube(0.05, h - 0.28, 0.085), pick(['#c79a67', '#bd8f5c', '#cfa371'], i), -w / 2 - 0.02, h / 2, -d / 2 + (i + 0.5) * d / 26);
    part(g, cube(0.03, 0.025, d), '#ffd9a3', -w / 2 - 0.02, h - 0.1, 0, 'glow');
    // Kaffeemaschine, blickt in den Raum (-x)
    part(g, box(0.62, 0.72, 0.7, 0.08), '#c8372d', 0.12, h + 0.36, -0.9, 'gloss');
    part(g, box(0.34, 0.16, 0.6), '#dfe4f0', -0.22, h + 0.6, -0.9, 'metal');
    part(g, box(0.36, 0.05, 0.6), '#dfe4f0', -0.24, h + 0.03, -0.9, 'metal');
    part(g, new THREE.CylinderGeometry(0.07, 0.06, 0.14, 14), '#ffffff', -0.26, h + 0.13, -0.9);
    part(g, box(0.02, 0.08, 0.12), '#4ade80', -0.4, h + 0.61, -0.75, 'glow');
    for (let i = 0; i < 6; i++) part(g, new THREE.CylinderGeometry(0.07, 0.06, 0.14, 14), pick(['#ffffff', C.indigoL, '#fde68a'], i), -0.2 + (i % 2) * 0.24, h + 0.07, 0.1 + Math.floor(i / 2) * 0.24);
    part(g, new THREE.CylinderGeometry(0.2, 0.15, 0.12, 18), '#d97706', 0, h + 0.06, 1.4);
    for (const [x, z, c] of [[-0.06, 1.36, '#ef4444'], [0.07, 1.4, '#84cc16'], [0, 1.48, '#facc15']]) part(g, sphere(0.085), c, x, h + 0.16, z, 'gloss');
  },
  plant(g, w, h) {
    part(g, new THREE.CylinderGeometry(0.3, 0.22, 0.46, 18), '#efe9ff', 0, 0.23, 0, 'gloss');
    part(g, new THREE.CylinderGeometry(0.27, 0.27, 0.03, 18), '#4a2f18', 0, 0.45);
    for (let i = 0; i < 17; i++) {
      const a = i * 2.4, lean = 0.15 + (i % 4) * 0.24, l = h * (0.95 - (i % 4) * 0.12);
      const leaf = part(g, new THREE.SphereGeometry(0.5, 8, 8).scale(0.19, 1, 0.07).translate(0, 0.5, 0).scale(1, l, 1), ['#1c7a45', '#2f9a56', '#176b45'][i % 3], 0, 0.42);
      leaf.rotation.set(lean, a, 0, 'YXZ');
    }
  },
  cooler(g) {
    part(g, box(0.5, 0.95, 0.5), '#f1f5f9', 0, 0.475);
    part(g, new THREE.CylinderGeometry(0.21, 0.21, 0.5, 28), '#6cc4f5', 0, 1.24, 0, 'gloss');
    part(g, new THREE.CylinderGeometry(0.1, 0.16, 0.1, 16), '#7dd3fc', 0, 0.98);
    part(g, box(0.3, 0.2, 0.05), '#64748b', 0, 0.7, 0.25);
    for (const [s, c] of [[-1, '#ef4444'], [1, '#3b82f6']]) part(g, box(0.06, 0.07, 0.08), c, s * 0.08, 0.74, 0.29);
  },
  copier(g, w, h, d) {
    part(g, box(w, h * 0.7, d), '#e2e8f0', 0, h * 0.35);
    part(g, box(w, h * 0.22, d), '#94a3b8', 0, h * 0.82);
    part(g, box(w * 0.7, 0.08, d * 0.8), '#475569', -w * 0.1, h * 0.97);
    part(g, box(0.3, 0.05, 0.3), '#1f2937', w * 0.33, h * 0.96, -d * 0.25);
    for (const y of [0.2, 0.45]) part(g, box(w * 0.86, 0.2, 0.04), '#cbd5e1', 0, y, -d / 2 - 0.01);
    part(g, box(0.45, 0.05, 0.4), '#ffffff', -w * 0.1, h * 0.72, -d / 2 - 0.12).rotation.x = 0.15;
  },
  // Schwebt, ist ja die Cloud. Oben flach, damit man sieht, wo man steht.
  cloud(g, w, h, d) {
    const top = h - 0.02;
    part(g, new THREE.CylinderGeometry(0.5, 0.5, 0.16, 32).scale(w * 0.98, 1, d * 0.98), '#e4e2f2', 0, top - 0.08, 0, 'lit');
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2, r = 0.42 + hash(i + g.position.x) * 0.16;
      part(g, new THREE.SphereGeometry(r, 18, 12).scale(1.25, 1, 1.25), i % 3 ? '#dedcef' : '#c9c6e4', Math.sin(a) * (w / 2 - 0.45), top - r - 0.02, Math.cos(a) * (d / 2 - 0.45), 'lit');
    }
    part(g, sphere(0.6, w * 0.6, 0.8, d * 0.6), '#bfbbe0', 0, top - 0.62, 0, 'lit');
  },
  plank(g, w, h, d) {
    const n = 5;
    for (let i = 0; i < n; i++) part(g, box(w + 0.3, 0.1, d / n - 0.04), i % 2 ? '#b97a3d' : '#c98a4a', 0, h - 0.045, -d / 2 + d / n * (i + 0.5));
    for (const s of [-1, 1]) part(g, box(w, 0.3, 0.14), '#7c4a1e', 0, h - 0.26, s * (d / 2 - 0.3));
  },
};
function crates(g, w, h, d, colors, tape) {
  const rows = Math.max(1, Math.round(h / 0.7)), cols = Math.max(1, Math.round(w / 1)), deep = Math.max(1, Math.round(d / 1)), rh = h / rows;
  for (let r = 0; r < rows; r++) for (let i = 0; i < cols; i++) for (let j = 0; j < deep; j++) {
    const k = r * 31 + i * 7 + j * 3 + g.position.x, bw = w / cols, bd = d / deep;
    const b = part(g, box(bw - 0.06, rh - 0.02, bd - 0.06), pick(colors, k), -w / 2 + bw * (i + 0.5), rh * (r + 0.5), -d / 2 + bd * (j + 0.5));
    b.rotation.y = (hash(k + 0.4) - 0.5) * 0.09;
    part(b, box(0.12, rh, bd - 0.04), tape, 0, 0.004);
    for (const s of [-1, 1]) part(b, box(0.28, 0.14, bd - 0.045), '#fafaf9', -bw * 0.24, -rh * 0.12, s * 0.004);
  }
}

// ---------------------------------------------------------------------------
// Wände: jede Seite in der Farbe und Verkleidung des Raums, zu dem sie zeigt
// ---------------------------------------------------------------------------
const PAINT = { lobby: '#5d5686', office: '#8b93ad', archive: '#5a4538', arena: '#2a2f48', server: '#6f8199', source: '#0b1120' };
const WINDOW = { w: 3.1, h: 2.3 };
// Verkleidung einer Wandseite, z zeigt in den Raum, x läuft an der Wand entlang
const CLAD = {
  lobby(g, len) {                                                          // Eichenlamellen mit Lichtkante
    part(g, cube(len, 2.2, 0.02), '#3a2a26', 0, 1.1, 0.01, 'matt');
    const n = Math.round(len / 0.15);
    for (let i = 0; i < n; i++) part(g, cube(0.085, 2.1, 0.05), pick(['#c79a67', '#bd8f5c', '#cfa371'], i), (i + 0.5) / n * len - len / 2, 1.13, 0.035);
    part(g, cube(len, 0.06, 0.13), '#d9b07c', 0, 2.23, 0.065);
    part(g, cube(len, 0.025, 0.03), '#ffd9a3', 0, 2.275, 0.045, 'glow');
    part(g, cube(len, 0.14, 0.08), '#2b2350', 0, 0.07, 0.04);
  },
  office(g, len) {                                                         // Akustikpaneele
    const n = Math.max(1, Math.round(len / 1.6)), w = len / n;
    for (let i = 0; i < n; i++) part(g, box(w - 0.04, 0.98, 0.06, 0.02), pick(['#4d5675', '#596283', '#4d5675', '#5f58a6'], i + len), (i + 0.5) * w - len / 2, 0.66, 0.03, 'matt');
    part(g, cube(len, 0.05, 0.1), '#dfe4f5', 0, 1.19, 0.05);
    part(g, cube(len, 0.14, 0.08), '#232845', 0, 0.07, 0.04);
  },
  archive(g, len) {                                                        // Kassetten aus dunklem Holz
    part(g, cube(len, 2.3, 0.03), '#4b2f20', 0, 1.15, 0.015);
    const n = Math.max(1, Math.round(len / 1.5)), w = len / n;
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * w - len / 2;
      part(g, box(w - 0.3, 1.62, 0.05, 0.02), '#5d3b27', x, 1.2, 0.04);
      part(g, box(w - 0.56, 1.36, 0.05, 0.02), '#6d4730', x, 1.2, 0.055);
    }
    part(g, cube(len, 0.09, 0.14), '#7a4f33', 0, 2.33, 0.07);
    part(g, cube(len, 0.2, 0.09), '#35211a', 0, 0.1, 0.045);
  },
  server(g, len) {                                                         // helle Paneele, Leuchtband, Rohre
    const n = Math.max(1, Math.round(len / 2)), w = len / n;
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * w - len / 2;
      part(g, box(w - 0.06, 1.9, 0.07, 0.03), pick(['#c9d5e6', '#bccbe0', '#d3deed'], i + len), x, 1.15, 0.035);
      part(g, box(w - 0.06, 1.2, 0.07, 0.03), '#9fb1ca', x, 5.6, 0.035);
    }
    lamp(g, cube(len, 0.07, 0.05), 0, 2.2, 0.05);
    for (const [y, c] of [[4.1, '#7e90ad'], [4.4, '#4f8fc9'], [4.64, '#7e90ad']]) part(g, new THREE.CylinderGeometry(0.1, 0.1, len, 14).rotateZ(Math.PI / 2), c, 0, y, 0.16, 'metal');
    part(g, cube(len, 0.16, 0.09), '#2d3a52', 0, 0.08, 0.045);
  },
  source(g, len) {                                                         // Zeichen, die herunterlaufen
    const geo = new THREE.PlaneGeometry(len, 6.2), uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(len / 4)), uv.getY(i) * 0.78);
    const m = new THREE.Mesh(geo, rainMat);
    m.position.set(0, 3.35, 0.03);
    g.add(m);
    const n = Math.max(1, Math.round(len / 4));
    for (let i = 0; i <= n; i++) part(g, box(0.16, 6.5, 0.14, 0.03), '#141d35', i / n * (len - 0.16) - len / 2 + 0.08, 3.3, 0.07, 'gloss');
    part(g, cube(len, 0.22, 0.12), '#141d35', 0, 0.11, 0.06);
    part(g, cube(len, 0.03, 0.04), '#7df0b0', 0, 0.24, 0.1, 'glow');
  },
  arena(g, len) {                                                          // Metallplatten mit Lichtleisten
    const n = Math.max(1, Math.round(len / 2.5)), w = len / n;
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * w - len / 2;
      for (const [y, h] of [[1.45, 2.7], [4.6, 3.4]]) part(g, box(w - 0.12, h, 0.07, 0.03), pick(['#2a3154', '#303860', '#262c4b'], i + y), x, y, 0.035);
      part(g, cube(0.035, 6.2, 0.03), i % 2 ? '#4f6bff' : '#8b5cf6', x - w / 2 + 0.06, 3.3, 0.03, 'glow');
    }
  },
};
const COVE = { lobby: '#ffcf96', office: '#cfd8ff', archive: '#ff9c40', arena: '#ff4d5e', server: '#bfeaff', source: '#a855f7' };
const INSET = 0.07;                                                         // Fuge in Raumecken, damit sich Verkleidungen nicht durchdringen
function dressWall(s, areaAt, windows) {
  const g = new THREE.Group(), w = s.x1 - s.x0, h = s.y1 - s.y0, d = s.z1 - s.z0, long = w > d, len = long ? w : d, th = long ? d : w;
  const cx = s.x0 + w / 2, cz = s.z0 + d / 2, own = group(g, cx, 0, cz);
  own.rotation.y = long ? 0 : -Math.PI / 2;                                // x läuft jetzt entlang der Wand
  // Mauerstücke um die Fensteröffnungen: von, bis, unten, oben
  const pieces = [];
  let from = -len / 2;
  for (const [x, y] of windows.map(m => [long ? m[1] - cx : m[3] - cz, m[2]]).sort((a, b) => a[0] - b[0])) {
    pieces.push([from, x - WINDOW.w / 2, s.y0, s.y1], [x - WINDOW.w / 2, x + WINDOW.w / 2, s.y0, y - WINDOW.h / 2], [x - WINDOW.w / 2, x + WINDOW.w / 2, y + WINDOW.h / 2, s.y1]);
    from = x + WINDOW.w / 2;
  }
  pieces.push([from, len / 2, s.y0, s.y1]);
  for (const [a, b, y0, y1] of pieces) part(own, cube(b - a, y1 - y0, th), '#3a3563', (a + b) / 2, (y0 + y1) / 2, 0, 'matt');
  part(own, cube(len, 0.12, th + 0.12), '#1d1a38', 0, s.y1 + 0.06);
  for (const side of [1, -1]) {                                            // +z und -z der gedrehten Wand
    const off = side * (th / 2 + 0.3), at = m => long ? areaAt(cx + m, cz + off) : areaAt(cx - off, cz + m);
    // Eine Wand kann an mehreren Räumen vorbeilaufen: Meter für Meter schauen, was davor liegt
    const runs = [];
    for (let a = -len / 2; a < len / 2 - 1e-6; a++) {
      const b = Math.min(len / 2, a + 1), area = at((a + b) / 2);
      if (runs.length && runs.at(-1).area === area) runs.at(-1).b = b; else runs.push({ a, b, area });
    }
    for (const { a, b, area } of runs) {
      if (area === 'wall') continue;
      const l = b - a, mid = (a + b) / 2, face = group(own, mid, 0, side * th / 2);
      face.rotation.y = side < 0 ? Math.PI : 0;
      if (!PAINT[area]) {                                                    // draußen: Fassade mit schmalen Simsen
        for (const y of [-0.6, 2.2, 6.7]) if (y > s.y0) part(face, cube(l, 0.12, 0.08), '#565090', 0, y, 0.04, 'matt');
        continue;
      }
      for (const [p, q, y0, y1] of pieces) {
        const u = Math.max(p, a), v = Math.min(q, b);
        if (v > u) part(face, new THREE.PlaneGeometry(v - u, y1 - y0), PAINT[area], side * ((u + v) / 2 - mid), (y0 + y1) / 2, 0.004, 'matt');
      }
      const i0 = at(a - 0.3) === 'wall' ? INSET : 0, i1 = at(b + 0.3) === 'wall' ? INSET : 0;
      if (s.y0 < 0) CLAD[area](group(face, side * (i0 - i1) / 2, 0, 0), l - i0 - i1);
      part(face, cube(l, 0.16, 0.14), '#e9e4ff', 0, 6.62, 0.07);           // Deckenleiste mit Lichtvoute
      part(face, cube(l, 0.04, 0.05), COVE[area], 0, 6.73, 0.09, 'glow');
    }
  }
  // Stirnseiten in den Durchgängen
  for (const k of [-1, 1]) part(own, cube(0.02, h, th), '#4a437c', k * (len / 2 + 0.005), s.y0 + h / 2, 0, 'matt');
  if (s.y0 > 0) {                                                          // Türrahmen, innen beleuchtet
    for (const k of [-1, 1]) part(own, box(0.16, s.y0 + 0.1, th + 0.24, 0.03), '#241f47', k * (len / 2 - 0.08), s.y0 / 2);
    part(own, box(len + 0.2, 0.2, th + 0.24, 0.03), '#241f47', 0, s.y0 + 0.08);
    for (const k of [-1, 1]) {
      for (const j of [-1, 1]) part(own, cube(0.03, s.y0 - 0.1, 0.03), '#a5b4fc', j * (len / 2 - 0.17), s.y0 / 2, k * (th / 2 + 0.06), 'glow');
      part(own, cube(len - 0.3, 0.03, 0.03), '#a5b4fc', 0, s.y0 - 0.03, k * (th / 2 + 0.06), 'glow');
    }
  }
  return g;
}

function dressDoor(s) {
  const g = new THREE.Group(), w = s.x1 - s.x0, d = s.z1 - s.z0, side = w < d, len = side ? d : w;
  const slab = group(g, s.x0 + w / 2, 0, s.z0 + d / 2);
  slab.rotation.y = side ? Math.PI / 2 : 0;
  for (const k of [-1, 1]) {
    part(slab, box(len / 2 - 0.03, 3.98, 0.2), '#3b34a0', k * len / 4, 1.99);
    for (const y of [0.55, 1.5, 2.45, 3.4]) part(slab, box(len / 2 - 0.34, 0.78, 0.26), '#4a42c4', k * len / 4, y);
    part(slab, tube(0.035, 1.3), '#e8dcc0', k * 0.16, 1.7, 0.2, 'gold');
    part(slab, tube(0.035, 1.3), '#e8dcc0', k * 0.16, 1.7, -0.2, 'gold');
  }
  for (const z of [-1, 1]) {
    part(slab, cube(0.03, 3.9, 0.03), '#ff5a5a', 0, 1.98, z * 0.11, 'glow');       // verriegelt
    const logo = emblem(0.5);
    logo.position.set(0, 2.95, z * 0.165);
    logo.rotation.y = z < 0 ? Math.PI : 0;
    slab.add(logo);
  }
  return bake(g, true);
}

// ---------------------------------------------------------------------------
// Lampen, an Trägern unter dem offenen Himmel
// ---------------------------------------------------------------------------
const LAMP = {
  server(g) {
    for (const z of [-1.3, 1.3]) { part(g, box(5.4, 0.12, 0.24), '#e6eef8', 0, 0.06, z); lamp(g, cube(5.2, 0.04, 0.16), 0, -0.01, z); }
    return [[-2.2, 1.3], [2.2, 1.3], [-2.2, -1.3], [2.2, -1.3]];
  },
  source(g) {                                                              // verschachtelte Rahmen, wie Klammern in Klammern
    for (const [r, c] of [[1.9, '#7df0b0'], [1.3, '#c084fc'], [0.7, '#7dd3fc']]) for (const [x, z, a, b] of [[0, 1, 2, 0], [0, -1, 2, 0], [1, 0, 0, 2], [-1, 0, 0, 2]]) {
      part(g, cube(a * r + 0.07, 0.06, b * r + 0.07), c, x * r, (1.9 - r) * 0.5, z * r, 'glow');
    }
    return [[1.9, 1.9], [-1.9, 1.9], [1.9, -1.9], [-1.9, -1.9]];
  },
  lobby(g) {
    part(g, new THREE.TorusGeometry(2.2, 0.09, 16, 72).rotateX(Math.PI / 2), '#e8dcc0', 0, 0.06, 0, 'gold');
    part(g, new THREE.TorusGeometry(2.2, 0.07, 12, 72).rotateX(Math.PI / 2), '#ffdfb0', 0, -0.03, 0, 'glow');
    part(g, new THREE.TorusGeometry(1.3, 0.07, 16, 60).rotateX(Math.PI / 2), '#e8dcc0', 0, 0.56, 0, 'gold');
    part(g, new THREE.TorusGeometry(1.3, 0.055, 12, 60).rotateX(Math.PI / 2), '#ffdfb0', 0, 0.48, 0, 'glow');
    return [[2.2, 0], [-2.2, 0], [0, 2.2], [0, -2.2]];
  },
  office(g) {
    part(g, box(5, 0.12, 0.3), '#e6eaf8', 0, 0.06);
    part(g, cube(4.86, 0.03, 0.2), '#f2f5ff', 0, -0.01, 0, 'glow');
    return [[-2, 0], [2, 0]];
  },
  archive(g) {
    part(g, new THREE.CylinderGeometry(0.12, 0.62, 0.42, 36, 1, true), '#1f5a48', 0, 0.2, 0, 'gloss').material.side = THREE.DoubleSide;
    part(g, tube(0.13, 0.12), '#e8dcc0', 0, 0.44, 0, 'gold');
    part(g, sphere(0.2), '#ffc27a', 0, 0.06, 0, 'glow');
    return [[0, 0]];
  },
  arena(g) {
    for (const k of [-1, 1]) {
      part(g, box(3.4, 0.12, 0.2), '#2a3154', 0, 0.06, k * 1.6, 'metal'); part(g, cube(3.3, 0.03, 0.12), '#9db2ff', 0, -0.01, k * 1.6, 'glow');
      part(g, box(0.2, 0.12, 3.4), '#2a3154', k * 1.6, 0.06, 0, 'metal'); part(g, cube(0.12, 0.03, 3.3), '#9db2ff', k * 1.6, -0.01, 0, 'glow');
    }
    return [[1.6, 1.6], [-1.6, 1.6], [1.6, -1.6], [-1.6, -1.6]];
  },
};
function hangLamps(area, [x0, x1, z0, z1]) {
  const g = new THREE.Group(), beams = new Set();
  for (const [x, y, z] of LAMPS[area] || []) {
    const l = group(g, x, y, z);
    for (const [cx, cz] of LAMP[area](l)) {
      part(l, new THREE.CylinderGeometry(0.012, 0.012, 7 - y, 6), '#15122c', cx, (7 - y) / 2, cz);
      beams.add(z + cz);
    }
  }
  for (const z of beams) part(g, box(x1 - x0 + 0.4, 0.16, 0.12, 0.02), '#1d1a38', (x0 + x1) / 2, 7.05, z);
  bake(g, true);
  for (const m of g.children) m.castShadow = false;
  return g;
}

// ---------------------------------------------------------------------------
// An der Wand
// ---------------------------------------------------------------------------
const plane = (g, w, h, material, z = 0.05) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material); m.position.z = z; g.add(m); return m; };
function wrap(c, text, x, y, max, line) {
  let row = '';
  const rows = [];
  for (const word of text.split(' ')) { if (row && c.measureText(row + ' ' + word).width > max) { rows.push(row); row = word; } else row += (row ? ' ' : '') + word; }
  rows.push(row);
  rows.forEach((r, i) => c.fillText(r, x, y + (i - (rows.length - 1) / 2) * line));
}
const MOUNTED = {
  // Rahmen um die Öffnung aus dressWall, dahinter liegt wirklich die Stadt
  window(g) {
    const { w, h } = WINDOW, white = '#f4f1ff';
    for (const k of [-1, 1]) { part(g, box(0.14, h + 0.28, 0.24), white, k * (w / 2 + 0.03)); part(g, box(w + 0.2, 0.14, 0.24), white, 0, k * (h / 2 + 0.03)); }
    part(g, box(0.07, h, 0.12), white, 0, 0, -0.04); part(g, box(w, 0.05, 0.1), white, 0, h * 0.2, -0.04);
    part(g, box(w + 0.44, 0.08, 0.4), white, 0, -h / 2 - 0.1, 0.12);
    plane(g, w, h, once('glass', () => new THREE.MeshStandardMaterial({ color: '#0c0a20', roughness: 0.04, metalness: 0.6, transparent: true, opacity: 0.16, depthWrite: false })), -0.06);
  },
  poster(g, text) {
    part(g, box(1.74, 1.29, 0.07), '#1d1a38');
    plane(g, 1.62, 1.17, once('poster-' + text, () => canvasMat(1248, 900, c => {
      c.scale(3, 3);
      c.fillStyle = pick([C.indigo, '#0f766e', '#9f1239', '#b45309'], text.length); c.fillRect(0, 0, 416, 300);
      c.fillStyle = 'rgba(255,255,255,0.14)'; c.fillRect(0, 250, 416, 50);
      c.fillStyle = '#ffffff'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = '800 44px ' + FONT; wrap(c, text, 208, 126, 370, 54);
      c.font = '600 20px ' + FONT; c.fillText('Deine Compliance-Abteilung', 208, 276);
    })), 0.045);
  },
  whiteboard(g) {
    part(g, box(4.4, 2.4, 0.07), '#d5dbea', 0, 0, 0, 'metal');
    plane(g, 4.2, 2.2, once('whiteboard', () => canvasMat(1680, 880, c => {
      c.scale(2, 2);
      c.fillStyle = '#f8fafc'; c.fillRect(0, 0, 840, 440);
      c.font = '700 34px "Marker Felt", "Comic Sans MS", system-ui, sans-serif'; c.textBaseline = 'middle';
      ['Offen', 'In Arbeit', 'Erledigt'].forEach((t, i) => { c.fillStyle = '#334155'; c.fillText(t, 40 + i * 275, 40); if (i) c.fillRect(i * 275 + 8, 20, 4, 400); });
      const note = (x, y, col, t) => { c.fillStyle = col; c.fillRect(x, y, 215, 74); c.fillStyle = '#1f2937'; c.font = '600 23px "Marker Felt", "Comic Sans MS", system-ui, sans-serif'; wrap(c, t, x + 12, y + 37, 200, 27); };
      note(36, 80, '#fde68a', 'Backup testen'); note(36, 170, '#fecaca', 'Backup wirklich testen'); note(36, 260, '#fde68a', 'Doku schreiben'); note(36, 350, '#bfdbfe', 'Doku finden');
      note(312, 80, '#bbf7d0', 'Kaffee holen'); note(312, 170, '#fde68a', 'Login reparieren');
      note(588, 80, '#bbf7d0', 'Whiteboard kaufen');
    })), 0.04);
    part(g, box(1.6, 0.05, 0.14), '#cbd5e1', 0, -1.2, 0.08);
  },
  clock(g) {
    part(g, new THREE.CylinderGeometry(0.62, 0.62, 0.08, 32).rotateX(Math.PI / 2), C.indigoDD);
    part(g, new THREE.CylinderGeometry(0.54, 0.54, 0.09, 32).rotateX(Math.PI / 2), '#ffffff', 0, 0, 0.005);
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; part(g, box(0.03, 0.09, 0.02), C.indigoDD, Math.sin(a) * 0.45, Math.cos(a) * 0.45, 0.05).rotation.z = -a; }
    const hands = [[0.27, 0.05], [0.41, 0.03]].map(([l, w]) => { const m = part(g, box(w, l, 0.02).translate(0, l / 2 - 0.04, 0), C.indigoDD, 0, 0, 0.065); m.userData.keep = true; return m; });
    return () => {                                                    // geht richtig
      const n = new Date(), min = n.getMinutes() + n.getSeconds() / 60;
      hands[0].rotation.z = -(n.getHours() % 12 + min / 60) / 6 * Math.PI;
      hands[1].rotation.z = -min / 30 * Math.PI;
    };
  },
  // Hängt erst, wenn AGPMan es sich verdient hat, wie von Kim versprochen neben der Kaffeemaschine
  testat(g) {
    part(g, box(1.5, 1.15, 0.08), '#e0b04a', 0, 0, 0, 'gold');
    plane(g, 1.36, 1.01, once('testat', () => canvasMat(840, 624, c => {
      c.scale(2, 2);
      c.fillStyle = '#fffbeb'; c.fillRect(0, 0, 420, 312);
      c.strokeStyle = C.indigo; c.lineWidth = 5; c.strokeRect(14, 14, 392, 284);
      c.fillStyle = C.indigoD; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = '900 62px ' + FONT; c.fillText('TESTAT', 210, 76);
      c.font = '600 23px ' + FONT; c.fillText('AGPMan', 210, 134); c.fillText('Keine offenen Feststellungen', 210, 168);
    })), 0.05);
    const logo = emblem(0.17);
    logo.position.set(0, -0.3, 0.06);
    g.add(logo);
    return (t, world) => { g.visible = world.stage >= 5; };
  },
};

// ---------------------------------------------------------------------------
// Zusammenbau. walls: [Quader, Gruppe], main.js blendet sie aus, wenn sie die Sicht verdecken.
// ---------------------------------------------------------------------------
export const serverDown = world => world.stage < 7 && !(world.kills.switch >= 4);
export function furnish(room) {
  const view = new THREE.Group(), walls = [], ticks = [], still = {};
  const areaAt = (x, z) => Object.keys(room.areas).find(k => { const [a, b, c, d] = room.areas[k]; return x >= a && x <= b && z >= c && z <= d; });
  const floorAt = (x, z, deep = 0) => room.solids.some(s => s.kind === 'ground' && s.y0 < deep && x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1);
  // Gang und Türlaibungen gehören zu keinem Bereich, werden aber wie die Lobby gestrichen
  const inWall = (x, z) => room.solids.some(s => s.kind === 'wall' && s.y0 < 0 && x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1);
  const paintAt = (x, z) => inWall(x, z) ? 'wall' : areaAt(x, z) || (floorAt(x, z, -1) ? 'lobby' : undefined);   // dünner Boden ist die Brücke, also draußen
  const holds = (s, x, y, z) => x > s.x0 - 0.1 && x < s.x1 + 0.1 && z > s.z0 - 0.1 && z < s.z1 + 0.1 && y > s.y0 && y < s.y1;
  const rims = group(view, 0, 0, 0);
  for (const solid of room.solids) {
    const s = solid.kind === 'wall' ? { ...solid, y1: 7 } : solid;           // unsichtbar gehen Wände höher
    const w = s.x1 - s.x0, h = s.y1 - s.y0, d = s.z1 - s.z0, x = s.x0 + w / 2, z = s.z0 + d / 2;
    if (s.kind === 'wall' || s.kind === 'door') {
      const g = s.kind === 'door' ? dressDoor(s) : dressWall(s, paintAt, room.mounted.filter(m => m[0] === 'window' && holds(s, m[1], m[2], m[3])));
      walls.push([s, g]);
      view.add(g);
    } else if (s.kind === 'ground') {
      const block = cube(w, h - 0.01, d), at = block.attributes.position, col = [], c = new THREE.Color();
      for (let i = 0; i < at.count; i++) c.set(at.getY(i) > 0 ? '#1a1636' : '#5546ff').toArray(col, i * 3);
      block.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      const side = new THREE.Mesh(block, areaAt(x, z) ? once('pit', () => new THREE.MeshBasicMaterial({ vertexColors: true })) : once('sill', () => new THREE.MeshStandardMaterial({ color: '#3a3563', roughness: 0.9 })));   // unter Türen und Brücke wie die Fassade
      side.position.set(x, s.y0 + h / 2 - 0.01, z);
      const geo = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), uv = geo.attributes.uv, p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + x) / 4, -(p.getZ(i) + z) / 4);   // Muster läuft über Kanten weiter
      const top = new THREE.Mesh(geo, floorMat(areaAt(x, z) || 'lobby'));
      top.position.set(x, s.y1, z);
      top.receiveShadow = true;
      view.add(side, top);
      // Leuchtkante, wo es in die Grube geht
      const edge = (px, pz, nx, nz) => {
        if (!areaAt(px + nx, pz + nz) || floorAt(px + nx, pz + nz)) return;
        part(rims, cube(nx ? 0.06 : 1, 0.05, nz ? 0.06 : 1), '#7c8cff', px + nx * 0.1, -0.03, pz + nz * 0.1, 'glow');
        part(rims, cube(nx ? 0.16 : 1, 0.02, nz ? 0.16 : 1), '#d9d3ff', px - nx * 0.26, 0.004, pz - nz * 0.26);
      };
      for (let i = s.z0 + 0.5; i < s.z1; i++) { edge(s.x0, i, -0.3, 0); edge(s.x1, i, 0.3, 0); }
      for (let i = s.x0 + 0.5; i < s.x1; i++) { edge(i, s.z0, 0, -0.3); edge(i, s.z1, 0, 0.3); }
    } else if (FURNITURE[s.look]) {
      const g = group(still[areaAt(x, z)] ??= new THREE.Group(), x, s.y0, z);
      FURNITURE[s.look](g, w, h, d);
    }
  }
  bake(rims, true);
  for (const g of Object.values(still)) view.add(bake(g, true));             // je Bereich ein Stück
  for (const area in room.areas) view.add(hangLamps(area, room.areas[area]));
  const mount = (x, y, z, ry, fill) => {
    const on = walls.find(([s]) => s.kind === 'wall' && holds(s, x, y, z));
    const g = group(on ? on[1] : view, x, y, z);
    g.rotation.y = ry;
    const tick = fill(g);
    if (tick) { ticks.push(tick); g.userData.keep = true; bake(g); }
  };
  for (const [kind, x, y, z, ry, text] of room.mounted) mount(x, y, z, ry, g => MOUNTED[kind](g, text));
  for (const [text, x, y, z, ry] of room.signs) mount(x, y, z, ry, g => { g.add(makeSign(text)); });
  for (const [s, g] of walls) if (s.kind === 'wall') { bake(g, true); for (const m of g.children) m.castShadow = false; }

  // Logo in der Lobby, in den Boden eingelassen
  const disc = (r0, r1, y, m) => {
    const o = new THREE.Mesh((r0 ? new THREE.RingGeometry(r0, r1, 96) : new THREE.CircleGeometry(r1, 96)).rotateX(-Math.PI / 2), m);
    o.position.set(0, y, 0.5);
    o.receiveShadow = true;
    view.add(o);
  };
  const stone = (color, roughness, metalness = 0) => glossy(new THREE.MeshStandardMaterial({ color, roughness, metalness }), 0.75);
  disc(0, 2.6, 0.006, stone('#2f2a86', 0.25));
  disc(2.52, 2.62, 0.01, stone('#e0b872', 0.25, 0.9)); disc(2.2, 2.24, 0.01, stone('#e0b872', 0.25, 0.9));
  const logo = emblem(1.3);
  logo.rotation.x = -Math.PI / 2; logo.position.set(0, 0.012, 0.5);
  logo.receiveShadow = true;
  view.add(logo);

  // Tief in den Gruben: verlorene Daten
  const bits = once('bits', () => {
    const m = canvasMat(512, 512, c => {
      c.fillStyle = '#0d0a35'; c.fillRect(0, 0, 512, 512);
      c.font = '700 34px ui-monospace, monospace';
      for (let i = 0; i < 144; i++) { c.fillStyle = `rgba(139,150,255,${0.15 + hash(i) ** 2 * 0.85})`; c.fillText(hash(i + 0.5) > 0.5 ? '1' : '0', (i % 12) * 42.6 + 10, Math.floor(i / 12) * 42.6 + 34); }
    }, 1.8);
    tiled(m.map).repeat.set(24, 10);
    return m;
  });
  for (const [x0, x1, z0, z1] of [room.areas.office, room.areas.archive, room.areas.server, room.areas.source]) {
    const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (x1 - x0) / 90, uv.getY(i) * (z1 - z0) / 36);
    const deep = new THREE.Mesh(geo, bits);
    deep.position.set((x0 + x1) / 2, -7.5, (z0 + z1) / 2);
    view.add(deep);
  }
  view.add(makeCity());

  view.userData.update = (t, world) => {
    screenMat.map.offset.y = -Math.floor(t * 3) / 32;
    rackMat.map.offset.y = Math.floor(t * 3) % LEDS / LEDS;
    bits.map.offset.y = t * 0.02;
    rainMat.map.offset.y = Math.floor(t * 14) / 32 * 0.5;
    const off = serverDown(world);
    statusMat.color.setRGB(...(off ? [2.2 + Math.sin(t * 5) * 0.8, 0.12, 0.08] : [0.5, 1.7, 2.2]));
    for (const tick of ticks) tick(t, world);
  };
  return { view, walls, lamps: LAMPS };
}

// ---------------------------------------------------------------------------
// Draußen: Dämmerung und eine Stadt aus Hochhäusern, deren Fenster der Shader zeichnet
// ---------------------------------------------------------------------------
export function makeSky() {
  const m = canvasMat(2048, 1024, c => {
    const g = c.createLinearGradient(0, 0, 0, 600);
    for (const [at, col] of [[0, '#070718'], [0.4, '#14163f'], [0.62, '#2b2a63'], [0.75, '#5c3f78'], [0.85, '#b9606b'], [0.93, '#f59a62'], [1, '#ffc98a']]) g.addColorStop(at, col);
    c.fillStyle = g; c.fillRect(0, 0, 2048, 1024);
    for (let i = 0; i < 420; i++) { c.fillStyle = `rgba(224,231,255,${0.15 + hash(i) ** 2 * 0.8})`; const r = 0.5 + hash(i + 0.7) ** 3 * 1.4; c.beginPath(); c.arc(hash(i + 0.2) * 2048, hash(i + 0.4) * 340, r, 0, 7); c.fill(); }
    // Wolkenbänder
    for (let i = 0; i < 46; i++) {
      const x = hash(i + 0.15) * 2048, y = 330 + hash(i + 0.35) * 190, w = 120 + hash(i + 0.55) * 340, h = 5 + hash(i + 0.75) * 15;
      const k = c.createRadialGradient(0, 0, 0, 0, 0, 1);
      k.addColorStop(0, `rgba(255,${150 + hash(i) * 50},150,0.24)`); k.addColorStop(1, 'rgba(255,150,150,0)');
      c.save(); c.translate(x, y); c.scale(w, h); c.fillStyle = k; c.fillRect(-1, -1, 2, 2); c.restore();
    }
    const glow = c.createRadialGradient(1536, 230, 10, 1536, 230, 130);
    glow.addColorStop(0, 'rgba(254,243,199,0.45)'); glow.addColorStop(1, 'rgba(254,243,199,0)');
    c.fillStyle = glow; c.fillRect(1380, 80, 312, 312);
    c.fillStyle = '#fff6d8'; c.beginPath(); c.arc(1536, 230, 24, 0, 7); c.fill();
  }, 1);
  m.side = THREE.BackSide;
  m.fog = false;
  m.depthWrite = false;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 40, 24), m);
  sky.renderOrder = 2;                                                      // zuletzt, dann kostet nur, was man sieht
  return sky;
}
export function makeCity() {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.ShaderMaterial({
    vertexShader: `varying vec3 vp, vn; varying float id;
      void main() {
        vec4 w = instanceMatrix * vec4(position, 1.0);
        vp = w.xyz; vn = normal; id = fract(abs(instanceMatrix[3].x * 0.713 + instanceMatrix[3].z * 0.291));
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `varying vec3 vp, vn; varying float id;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7)) + id * 91.0) * 43758.5453); }
      void main() {
        float dist = length(vp - cameraPosition);
        vec3 wall = mix(vec3(0.028, 0.024, 0.075), vec3(0.075, 0.05, 0.13), id) * (0.75 + 0.5 * abs(vn.x));
        vec3 c = wall;
        if (abs(vn.y) < 0.5) {
          vec2 size = vec2(1.5 + id * 1.2, 2.7), p = vec2(abs(vn.x) > 0.5 ? vp.z : vp.x, vp.y) / size, cell = floor(p), f = fract(p), aa = fwidth(p) + 0.001;
          vec2 e = smoothstep(vec2(0.14, 0.22) - aa, vec2(0.14, 0.22) + aa, f) * (1.0 - smoothstep(vec2(0.86, 0.80) - aa, vec2(0.86, 0.80) + aa, f));
          float r = h(cell), on = step(0.66 - 0.2 * step(0.85, h(vec2(cell.y, 7.0))), r);
          vec3 lit = mix(vec3(1.0, 0.62, 0.28), vec3(0.62, 0.76, 1.0), step(0.86, h(cell + 3.0))) * (0.35 + h(cell + 5.0) * 0.9);
          float fade = clamp(1.5 - max(aa.x, aa.y) * 1.6, 0.0, 1.0);
          c = mix(wall + vec3(0.10, 0.06, 0.05), mix(wall * 1.6 + vec3(0.05, 0.03, 0.07), lit, on), e.x * e.y * fade + (1.0 - fade) * 0.18);
        }
        float haze = 1.0 - exp(-dist * 0.0040);
        vec3 air = mix(vec3(0.50, 0.23, 0.20), vec3(0.13, 0.085, 0.22), smoothstep(-25.0, 45.0, vp.y));
        c = mix(c, air, haze * 0.82);
        c = mix(vec3(0.34, 0.17, 0.26), c, smoothstep(-62.0, -12.0, vp.y) * 0.8 + 0.2);
        gl_FragColor = vec4(c, 1.0);
      }`,
  }), 262);
  const m = new THREE.Matrix4();
  for (let i = 0, k = 0; i < 260; k++) {
    const a = hash(k) * Math.PI * 2, r = 90 + hash(k + 0.3) ** 0.8 * 230, x = Math.sin(a) * r, z = Math.cos(a) * r - 16;
    if (Math.abs(x) < 58 && z > -66 && z < 130) continue;                    // hier stehen wir
    const w = 13 + hash(k + 0.5) * 17, d = 13 + hash(k + 0.6) * 17, top = -34 + hash(k + 0.7) ** 2 * (50 + r * 0.24);
    m.makeScale(w, top + 90, d).setPosition(x, -90, z);
    mesh.setMatrixAt(i++, m);
  }
  // die beiden Türme, auf denen wir stehen. Man sieht sie von der Brücke aus
  for (const [i, x0, x1, z0, z1] of [[260, -43, 43, -47, 15], [261, -19, 19, 23, 95]]) mesh.setMatrixAt(i, m.makeScale(x1 - x0, 81.9, z1 - z0).setPosition((x0 + x1) / 2, -90, (z0 + z1) / 2));
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return mesh;
}
// Staub im Lampenlicht: ein Würfel voller Punkte, der endlos mit der Kamera wandert
export function makeDust() {
  const n = 260, geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => hash(i + 0.31) * 18), 3));
  const dust = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, size: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float t, size; varying float a;
      void main() {
        vec3 p = position + vec3(sin(t * 0.21 + position.y) * 0.5, t * 0.07, cos(t * 0.17 + position.x) * 0.5);
        p = mod(p - cameraPosition, 18.0) - 9.0 + cameraPosition;
        vec4 v = viewMatrix * vec4(p, 1.0);
        a = smoothstep(9.0, 5.0, length(v.xyz)) * smoothstep(0.6, 1.8, -v.z) * (0.5 + 0.5 * sin(t * 0.9 + position.z * 3.0));
        gl_Position = projectionMatrix * v; gl_PointSize = size * 0.028 / -v.z;
      }`,
    fragmentShader: `varying float a; void main() { float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(1.0, 0.86, 0.66) * a * 0.55, smoothstep(0.5, 0.1, d)); }`,
  }));
  dust.frustumCulled = false;
  return dust;
}
