// Einrichtung des Büros: Möbel, Böden, Wände, Himmel und Lichtstimmung. Rein optisch, Maße kommen aus rooms.js.
import * as THREE from './vendor/three.module.js';
import { bake, C, canvasMat, emblem, group, makeSign, part, sphere } from './models.js';

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const hash = i => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const pick = (list, i) => list[Math.floor(hash(i) * list.length)];
const cache = {};
const once = (key, make) => cache[key] ??= make();

// Lichtstimmung je Bereich: Himmel, Boden, Stärke, Sonne, Stärke
export const MOODS = {
  lobby: ['#fff4e2', '#6b5a72', 1.7, '#ffe6bf', 2.1],
  office: ['#e3e2ff', '#5a5480', 1.6, '#ffc98f', 2.3],
  archive: ['#ffe2b5', '#4a3322', 1.35, '#ffcf8a', 1.8],
  arena: ['#b9c6ff', '#33203f', 1.25, '#ff9d6e', 1.9],
};

// ---------------------------------------------------------------------------
// Böden: ein Bild deckt 4 x 4 m ab
// ---------------------------------------------------------------------------
const PX = 128;   // je Meter
function floorMat(kind) {
  return once('floor-' + kind, () => {
    const m = canvasMat(4 * PX, 4 * PX, c => {
      const rect = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x * PX, y * PX, w * PX, h * PX); };
      if (kind === 'lobby') {
        for (let i = 0; i < 16; i++) {
          const x = i % 4, y = Math.floor(i / 4), k = hash(i) * 6;
          rect(x, y, 1, 1, `hsl(${245 + k}, 22%, ${77 + k * 0.6}%)`);
          rect(x, y, 1, 0.012, '#a7a3c4'); rect(x, y, 0.012, 1, '#a7a3c4');
        }
      } else if (kind === 'office') {
        // Teppichfliesen, abwechselnd gedreht
        for (let i = 0; i < 64; i++) {
          const x = (i % 8) / 2, y = Math.floor(i / 8) / 2, k = hash(i + 3);
          rect(x, y, 0.5, 0.5, `hsl(225, 19%, ${43 + k * 5}%)`);
          c.fillStyle = 'rgba(20,24,38,0.13)';
          for (let j = 0; j < 8; j++) (i + (i >> 3)) % 2 ? c.fillRect(x * PX, (y + j / 16) * PX, PX / 2, 3) : c.fillRect((x + j / 16) * PX, y * PX, 3, PX / 2);
        }
      } else if (kind === 'archive') {
        // Dielen mit Farbstreuung und Maserung
        for (let r = 0; r < 16; r++) for (let j = -1; j < 3; j++) {
          const x = j * 2 + (r % 2) * 0.9 + hash(r) * 0.4, k = hash(r * 7 + ((j + 2) % 2) * 3);
          rect(x, r / 4, 2, 0.25, `hsl(${24 + k * 8}, ${46 + k * 12}%, ${33 + k * 9}%)`);
          rect(x, r / 4, 0.012, 0.25, 'rgba(0,0,0,0.45)');
          for (let g = 0; g < 3; g++) rect(x + 0.1 + hash(r + g) * 0.6, r / 4 + 0.05 + g * 0.07, 0.8, 0.008, 'rgba(60,25,5,0.25)');
          rect(x, r / 4 + 0.238, 2, 0.012, 'rgba(0,0,0,0.4)');
        }
      } else {
        // Doppelboden, manche Platten gelocht
        for (let i = 0; i < 16; i++) {
          const x = i % 4, y = Math.floor(i / 4);
          rect(x, y, 1, 1, `hsl(215, 17%, ${42 + hash(i + 5) * 5}%)`);
          rect(x, y, 1, 0.025, '#8fa0b8'); rect(x, y, 0.025, 1, '#8fa0b8');
          rect(x, y + 0.975, 1, 0.025, '#1e293b'); rect(x + 0.975, y, 0.025, 1, '#1e293b');
          if (hash(i + 7) > 0.6) for (let a = 0; a < 7; a++) for (let b = 0; b < 7; b++) rect(x + 0.16 + a * 0.1, y + 0.16 + b * 0.1, 0.05, 0.05, '#1e293b');
        }
      }
    });
    m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping;
    return new THREE.MeshLambertMaterial({ map: m.map });
  });
}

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
  });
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
  });
  m.map.wrapS = THREE.RepeatWrapping;
  m.map.repeat.set(1, 1 / LEDS);
  return m;
});
const BINDERS = ['#4f46e5', '#b91c1c', '#15803d', '#b45309', '#0f766e', '#7c3aed', '#d6d3d1', '#1f2937'];

const FURNITURE = {
  desk(g, w, h, d) {
    part(g, box(w, 0.07, d), '#e6c99f', 0, h - 0.035, 0, 0.014);
    for (const s of [-1, 1]) part(g, box(0.06, h - 0.07, d * 0.9), '#cbd5e1', s * (w / 2 - 0.08), (h - 0.07) / 2, 0, 0.012);
    part(g, box(0.5, 0.55, d * 0.7), '#94a3b8', w / 2 - 0.42, h - 0.36, 0, 0.012);
    for (const y of [0.18, 0.4]) part(g, box(0.2, 0.03, 0.03), '#e2e8f0', w / 2 - 0.42, h - y, d * 0.36, 0);
    for (const x of [-0.62, 0.3]) {
      part(g, box(0.28, 0.03, 0.2), '#1f2937', x, h + 0.015, -0.3, 0);
      part(g, box(0.05, 0.22, 0.05), '#1f2937', x, h + 0.12, -0.34, 0);
      part(g, box(0.84, 0.52, 0.05), '#1f2937', x, h + 0.46, -0.3, 0.014);
      const s = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.44), screenMat);
      s.position.set(x, h + 0.46, -0.27);
      g.add(s);
    }
    part(g, box(0.56, 0.03, 0.18), '#e2e8f0', -0.15, h + 0.015, 0.14, 0.008);
    part(g, sphere(0.05, 0.8, 0.5, 1.2), '#e2e8f0', 0.3, h + 0.02, 0.16, 0.006);
    part(g, new THREE.CylinderGeometry(0.06, 0.05, 0.13, 12), pick(['#ffffff', C.indigoL, '#fca5a5'], g.position.x), -w / 2 + 0.3, h + 0.065, 0.2, 0.01);
    part(g, box(0.24, 0.05, 0.32), '#f8fafc', w / 2 - 0.35, h + 0.025, 0.2, 0.008).rotation.y = 0.2;
    // Drehstuhl
    const c = group(g, -0.2, 0, d / 2 + 0.12);
    c.rotation.y = hash(g.position.z) - 0.5;
    part(c, box(0.5, 0.09, 0.46), C.indigo, 0, 0.5, 0, 0.012);
    part(c, box(0.46, 0.5, 0.08), C.indigo, 0, 0.84, 0.24, 0.012);
    part(c, new THREE.CylinderGeometry(0.035, 0.035, 0.42, 8), '#64748b', 0, 0.26, 0, 0);
    for (let i = 0; i < 5; i++) part(c, box(0.3, 0.04, 0.05).translate(0.15, 0, 0), '#334155', 0, 0.06, 0, 0).rotation.y = i * 1.257;
  },
  cabinet(g, w, h, d) {
    part(g, box(w, h, d), '#a8b4c6', 0, h / 2, 0, 0.02);
    part(g, box(w + 0.05, 0.07, d + 0.05), '#dbe3ee', 0, h - 0.035, 0, 0);
    const rows = Math.max(2, Math.round(h / 0.62)), cols = Math.round(w), dh = (h - 0.2) / rows, dw = w / cols;
    for (const s of [-1, 1]) for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
      const x = -w / 2 + dw * (c + 0.5), y = 0.08 + dh * (r + 0.5);
      part(g, box(dw - 0.08, dh - 0.06, 0.04), '#c9d3e0', x, y, s * (d / 2 + 0.01), 0.008);
      part(g, box(0.3, 0.05, 0.06), '#64748b', x, y - dh * 0.14, s * (d / 2 + 0.05), 0);
      part(g, box(0.26, 0.11, 0.02), '#f8fafc', x, y + dh * 0.18, s * (d / 2 + 0.035), 0);
    }
  },
  cartons(g, w, h, d) { crates(g, w, h, d, ['#d9a96f', '#cf9c60', '#c8935a'], '#ead0a2'); },
  archivebox(g, w, h, d) { crates(g, w, h, d, ['#e7e5e4', '#d6d3d1', '#dfdcd8'], '#a8a29e'); },
  shelf(g, w, h, d) {
    const wood = '#7a5230', rows = Math.max(1, Math.round(h / 0.8)), rh = (h - 0.08) / rows;
    part(g, box(w, 0.08, d), '#8f6238', 0, h - 0.04, 0, 0.016);
    part(g, box(w - 0.1, h - 0.1, 0.06), '#4a2f18', 0, h / 2, 0, 0);
    const bays = Math.round(w / 2);
    for (let i = 0; i <= bays; i++) part(g, box(0.09, h - 0.08, d), wood, -w / 2 + 0.045 + i * (w - 0.09) / bays, (h - 0.08) / 2, 0, 0.012);
    for (let r = 0; r < rows; r++) {
      part(g, box(w, 0.07, d - 0.04), wood, 0, r * rh + 0.035, 0, 0);
      for (const s of [-1, 1]) for (let x = -w / 2 + 0.24, i = 0; x < w / 2 - 0.2; i++) {
        const k = r * 100 + i + (s > 0 ? 50 : 0) + g.position.z * 7, bw = 0.13 + hash(k) * 0.1;
        if (hash(k + 0.5) > 0.12) {                                  // hier und da eine Lücke
          const bh = rh * (0.62 + hash(k + 0.3) * 0.16);
          const b = part(g, box(bw, bh, 0.5), pick(BINDERS, k + 0.7), x + bw / 2, r * rh + 0.07 + bh / 2, s * (d / 2 - 0.29), 0);
          part(b, box(bw * 0.62, bh * 0.3, 0.02), '#fafaf9', 0, bh * 0.14, s * 0.25, 0);
        }
        x += bw + 0.02;
      }
    }
  },
  rack(g, w, h, d) {
    part(g, box(w, h, d), '#1e293b', 0, h / 2, 0, 0.025);
    part(g, box(w + 0.04, 0.08, d + 0.04), '#475569', 0, h - 0.04, 0, 0);
    // Front zur Raummitte
    const side = w < d, len = side ? d : w, geo = new THREE.PlaneGeometry(len - 0.1, h - 0.2), uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * Math.round(len / 1.3));
    const m = new THREE.Mesh(geo, rackMat), to = side ? -Math.sign(g.position.x) : 1;
    m.position.set(side ? to * (w / 2 + 0.03) : 0, h / 2, side ? 0 : d / 2 + 0.03);
    m.rotation.y = side ? to * Math.PI / 2 : 0;
    g.add(m);
  },
  sofa(g, w, h, d) {
    part(g, box(w, h * 0.55, d), C.indigo, 0, h * 0.4, 0, 0.018);
    part(g, box(w, 0.75, 0.28), '#4338ca', 0, 0.75, d / 2 - 0.14, 0.018);
    for (const s of [-1, 1]) {
      part(g, box(0.26, 0.42, d), '#4338ca', s * (w / 2 - 0.13), h * 0.9, 0, 0.018);
      part(g, box(w / 2 - 0.3, 0.16, d - 0.34), '#6366f1', s * (w / 4 - 0.12), h - 0.06, -0.12, 0.014);
    }
    part(g, box(0.4, 0.4, 0.14), C.gold, -w / 2 + 0.55, h + 0.24, 0.12, 0.014).rotation.set(-0.35, 0.3, 0);
  },
  coffeebar(g, w, h, d) {
    part(g, box(w, h - 0.08, d), '#8b5e3c', 0, (h - 0.08) / 2, 0, 0.018);
    part(g, box(w + 0.08, 0.08, d + 0.08), '#f1f5f9', 0, h - 0.04, 0, 0.012);
    for (let i = 0; i < 4; i++) part(g, box(0.03, h - 0.3, d / 4 - 0.1), '#a4734c', -w / 2 - 0.01, h / 2 - 0.02, -d / 2 + d / 8 + i * d / 4, 0.008);
    // Kaffeemaschine, blickt in den Raum (-x)
    part(g, box(0.62, 0.72, 0.7), '#1f2937', 0.12, h + 0.36, -0.9, 0.016);
    part(g, box(0.34, 0.16, 0.6), '#cbd5e1', -0.22, h + 0.6, -0.9, 0.012);
    part(g, box(0.36, 0.05, 0.6), '#cbd5e1', -0.24, h + 0.03, -0.9, 0.01);
    part(g, new THREE.CylinderGeometry(0.07, 0.06, 0.14, 14), '#ffffff', -0.26, h + 0.13, -0.9, 0.01);
    part(g, box(0.02, 0.1, 0.16), '#22c55e', -0.4, h + 0.61, -0.75, 0);
    for (let i = 0; i < 6; i++) part(g, new THREE.CylinderGeometry(0.07, 0.06, 0.14, 14), pick(['#ffffff', C.indigoL, '#fde68a'], i), -0.2 + (i % 2) * 0.24, h + 0.07, 0.1 + Math.floor(i / 2) * 0.24, 0.01);
    part(g, new THREE.CylinderGeometry(0.2, 0.15, 0.12, 18), '#d97706', 0, h + 0.06, 1.4, 0.012);
    for (const [x, z, c] of [[-0.06, 1.36, '#ef4444'], [0.07, 1.4, '#84cc16'], [0, 1.48, '#facc15']]) part(g, sphere(0.085), c, x, h + 0.16, z, 0.01);
  },
  plant(g, w, h) {
    part(g, new THREE.CylinderGeometry(0.3, 0.22, 0.46, 18), '#e7e5e4', 0, 0.23, 0, 0.016);
    part(g, new THREE.CylinderGeometry(0.27, 0.27, 0.03, 18), '#4a2f18', 0, 0.45, 0, 0);
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4, lean = 0.25 + (i % 4) * 0.2, l = h * (0.95 - (i % 4) * 0.12);
      const leaf = part(g, sphere(0.5, 0.19, 1, 0.07).translate(0, 0.5, 0).scale(1, l, 1), i % 2 ? '#15803d' : '#22a352', 0, 0.42, 0, 0.012);
      leaf.rotation.set(lean, a, 0, 'YXZ');
    }
  },
  cooler(g) {
    part(g, box(0.5, 0.95, 0.5), '#f1f5f9', 0, 0.475, 0, 0.016);
    part(g, new THREE.CylinderGeometry(0.21, 0.21, 0.5, 20), '#7dd3fc', 0, 1.24, 0, 0.014);
    part(g, new THREE.CylinderGeometry(0.1, 0.16, 0.1, 16), '#7dd3fc', 0, 0.98, 0, 0);
    part(g, box(0.3, 0.2, 0.05), '#64748b', 0, 0.7, 0.25, 0);
    for (const [s, c] of [[-1, '#ef4444'], [1, '#3b82f6']]) part(g, box(0.06, 0.07, 0.08), c, s * 0.08, 0.74, 0.29, 0);
  },
  copier(g, w, h, d) {
    part(g, box(w, h * 0.7, d), '#e2e8f0', 0, h * 0.35, 0, 0.018);
    part(g, box(w, h * 0.22, d), '#94a3b8', 0, h * 0.82, 0, 0.014);
    part(g, box(w * 0.7, 0.08, d * 0.8), '#475569', -w * 0.1, h * 0.97, 0, 0.012);
    part(g, box(0.3, 0.05, 0.3), '#1f2937', w * 0.33, h * 0.96, -d * 0.25, 0.01);
    for (const y of [0.2, 0.45]) part(g, box(w * 0.86, 0.2, 0.04), '#cbd5e1', 0, y, -d / 2 - 0.01, 0.008);
    part(g, box(0.45, 0.05, 0.4), '#ffffff', -w * 0.1, h * 0.72, -d / 2 - 0.12, 0.008).rotation.x = 0.15;
  },
  // Schwebt, ist ja die Cloud. Oben flach, damit man sieht, wo man steht.
  cloud(g, w, h, d) {
    const top = h - 0.02;
    part(g, new THREE.CylinderGeometry(0.5, 0.5, 0.16, 32).scale(w * 0.98, 1, d * 0.98), '#ffffff', 0, top - 0.08, 0, 0.02);
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2, r = 0.42 + hash(i + g.position.x) * 0.16;
      part(g, sphere(r, 1.25, 1, 1.25), i % 3 ? '#f1f5ff' : '#dfe6ff', Math.sin(a) * (w / 2 - 0.45), top - r - 0.02, Math.cos(a) * (d / 2 - 0.45), 0.02);
    }
    part(g, sphere(0.6, w * 0.6, 0.8, d * 0.6), '#dfe6ff', 0, top - 0.62, 0, 0.01);
  },
  plank(g, w, h, d) {
    const n = 5;
    for (let i = 0; i < n; i++) part(g, box(w + 0.3, 0.1, d / n - 0.04), i % 2 ? '#b97a3d' : '#c98a4a', 0, h - 0.045, -d / 2 + d / n * (i + 0.5), 0.01);
    for (const s of [-1, 1]) part(g, box(w, 0.3, 0.14), '#7c4a1e', 0, h - 0.26, s * (d / 2 - 0.3), 0.01);
  },
};
function crates(g, w, h, d, colors, tape) {
  const rows = Math.max(1, Math.round(h / 0.7)), cols = Math.max(1, Math.round(w / 1)), deep = Math.max(1, Math.round(d / 1)), rh = h / rows;
  for (let r = 0; r < rows; r++) for (let i = 0; i < cols; i++) for (let j = 0; j < deep; j++) {
    const k = r * 31 + i * 7 + j * 3 + g.position.x, bw = w / cols, bd = d / deep;
    const b = part(g, box(bw - 0.06, rh - 0.02, bd - 0.06), pick(colors, k), -w / 2 + bw * (i + 0.5), rh * (r + 0.5), -d / 2 + bd * (j + 0.5), 0.014);
    b.rotation.y = (hash(k + 0.4) - 0.5) * 0.09;
    part(b, box(0.12, rh, bd - 0.04), tape, 0, 0.004, 0, 0);
    for (const s of [-1, 1]) part(b, box(0.28, 0.14, bd - 0.045), '#fafaf9', -bw * 0.24, -rh * 0.12, s * 0.004, 0);
  }
}

// ---------------------------------------------------------------------------
// Wände: jede Seite in der Farbe des Raums, zu dem sie zeigt
// ---------------------------------------------------------------------------
const PAINT = { lobby: '#b9b4e0', office: '#93a0cc', archive: '#b08c67', arena: '#46557a', none: '#2d2a55' };
const TRIM = { lobby: '#efeaff', office: '#e2e8f0', archive: '#5c3a1c', arena: '#94a3b8' };
const wallMat = new THREE.MeshLambertMaterial({ vertexColors: true });
function dressWall(s, areaAt) {
  const g = new THREE.Group(), w = s.x1 - s.x0, h = s.y1 - s.y0, d = s.z1 - s.z0;
  const cx = s.x0 + w / 2, cz = s.z0 + d / 2, geo = box(w, h, d), col = [], c = new THREE.Color();
  // Reihenfolge der Seiten in BoxGeometry: +x, -x, +y, -y, +z, -z
  const sides = [[s.x1 + 0.3, cz], [s.x0 - 0.3, cz], null, null, [cx, s.z1 + 0.3], [cx, s.z0 - 0.3]].map(p => p && areaAt(...p));
  sides.forEach((area, i) => { c.set(i === 2 ? '#dcd8f2' : PAINT[area] || PAINT.none); for (let k = 0; k < 4; k++) col.push(c.r, c.g, c.b); });
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, wallMat);
  m.position.set(cx, s.y0 + h / 2, cz);
  m.receiveShadow = true;
  g.add(m);
  // Fußleiste, oder Kante über einer Tür
  const y = s.y0 < 0 ? 0.14 : s.y0 + 0.1, th = 0.05;
  sides.forEach((area, i) => {
    if (!TRIM[area]) return;
    const side = i % 2 ? -1 : 1;
    if (i < 2) part(g, box(th, 0.28, d), TRIM[area], side > 0 ? s.x1 + th / 2 : s.x0 - th / 2, y, cz, 0);
    else part(g, box(w, 0.28, th), TRIM[area], cx, y, side > 0 ? s.z1 + th / 2 : s.z0 - th / 2, 0);
  });
  return g;
}

function dressDoor(s) {
  const g = new THREE.Group(), w = s.x1 - s.x0, d = s.z1 - s.z0, side = w < d, len = side ? d : w;
  const slab = group(g, s.x0 + w / 2, 0, s.z0 + d / 2);
  slab.rotation.y = side ? Math.PI / 2 : 0;
  for (const k of [-1, 1]) {
    part(slab, box(len / 2 - 0.03, 3.98, 0.24), C.indigo, k * len / 4, 1.99, 0, 0.015);
    part(slab, box(len / 2 - 0.5, 1.4, 0.28), '#4338ca', k * len / 4, 2.9, 0, 0.01);
    part(slab, box(len / 2 - 0.5, 1.4, 0.28), '#4338ca', k * len / 4, 1.1, 0, 0.01);
    part(slab, box(0.08, 0.5, 0.36), '#e2e8f0', k * 0.2, 1.9, 0, 0.01);
  }
  for (const z of [-1, 1]) {
    part(slab, box(0.5, 0.3, 0.06), '#1f2937', 1.35, 2, z * 0.15, 0.01);
    part(slab, sphere(0.06), '#ef4444', 1.35, 2, z * 0.19, 0);     // verriegelt
    const logo = emblem(0.42);
    logo.position.set(0, 2.9, z * 0.16);
    logo.rotation.y = z < 0 ? Math.PI : 0;
    slab.add(logo);
  }
  return bake(g);
}

// ---------------------------------------------------------------------------
// An der Wand
// ---------------------------------------------------------------------------
function skyline(c, w, hz, scale, far) {
  const layers = far ? [['#3a2c78', 0.55, 0], ['#18143f', 1, 40]] : [['#18143f', 1, 40]];
  for (const [color, tall, seed] of layers) for (let x = -10, i = seed; x < w; i++) {
    const bw = (26 + hash(i) * 44) * scale, bh = (30 + hash(i + 0.5) ** 2 * 130) * scale * tall;
    c.fillStyle = color; c.fillRect(x, hz - bh, bw, bh + 4);
    if (tall === 1) for (let a = 5 * scale; a < bw - 6 * scale; a += 9 * scale) for (let b = 7 * scale; b < bh - 5 * scale; b += 12 * scale) {
      const r = hash(i * 31 + a * 4.7 + b * 1.3);
      if (r > 0.62) { c.fillStyle = r > 0.9 ? '#bae6fd' : '#fcd34d'; c.fillRect(x + a, hz - bh + b, 4.5 * scale, 6 * scale); }
    }
    x += bw + hash(i + 0.2) * 6 * scale;
  }
}
const evening = (c, w, h, hz) => {
  const g = c.createLinearGradient(0, 0, 0, hz);
  g.addColorStop(0, '#0b0a26'); g.addColorStop(0.45, '#221a58'); g.addColorStop(0.8, '#55286a'); g.addColorStop(1, '#b4546c');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
};
const windowMat = () => once('window', () => canvasMat(384, 288, c => {
  evening(c, 384, 288, 300);
  skyline(c, 384, 292, 0.9, true);
  c.fillStyle = 'rgba(224,231,255,0.08)';
  c.beginPath(); c.moveTo(40, 0); c.lineTo(130, 0); c.lineTo(30, 288); c.lineTo(-60, 288); c.fill();
}));
const plane = (g, w, h, material, z = 0.05) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material); m.position.z = z; g.add(m); return m; };
function wrap(c, text, x, y, max, line) {
  let row = '';
  const rows = [];
  for (const word of text.split(' ')) { if (row && c.measureText(row + ' ' + word).width > max) { rows.push(row); row = word; } else row += (row ? ' ' : '') + word; }
  rows.push(row);
  rows.forEach((r, i) => c.fillText(r, x, y + (i - (rows.length - 1) / 2) * line));
}
const MOUNTED = {
  window(g) {
    part(g, box(3.3, 2.5, 0.08), '#f1f5f9', 0, 0, 0, 0.015);
    plane(g, 3.1, 2.3, windowMat());
    part(g, box(0.07, 2.3, 0.05), '#f1f5f9', 0, 0, 0.05, 0);
    part(g, box(3.5, 0.1, 0.3), '#f8fafc', 0, -1.28, 0.1, 0.012);
  },
  poster(g, text) {
    part(g, box(1.7, 1.25, 0.05), '#f8fafc', 0, 0, 0, 0.012);
    plane(g, 1.62, 1.17, once('poster-' + text, () => canvasMat(416, 300, c => {
      c.fillStyle = pick([C.indigo, '#0f766e', '#9f1239', '#b45309'], text.length); c.fillRect(0, 0, 416, 300);
      c.fillStyle = 'rgba(255,255,255,0.14)'; c.fillRect(0, 250, 416, 50);
      c.fillStyle = '#ffffff'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = '800 44px system-ui, sans-serif'; wrap(c, text, 208, 126, 370, 54);
      c.font = '600 20px system-ui, sans-serif'; c.fillText('Deine Compliance-Abteilung', 208, 276);
    })), 0.03);
  },
  whiteboard(g) {
    part(g, box(4.4, 2.4, 0.07), '#94a3b8', 0, 0, 0, 0.015);
    plane(g, 4.2, 2.2, once('whiteboard', () => canvasMat(840, 440, c => {
      c.fillStyle = '#f8fafc'; c.fillRect(0, 0, 840, 440);
      c.font = '700 34px "Marker Felt", "Comic Sans MS", system-ui, sans-serif'; c.textBaseline = 'middle';
      ['Offen', 'In Arbeit', 'Erledigt'].forEach((t, i) => { c.fillStyle = '#334155'; c.fillText(t, 40 + i * 275, 40); if (i) c.fillRect(i * 275 + 8, 20, 4, 400); });
      const note = (x, y, col, t) => { c.fillStyle = col; c.fillRect(x, y, 215, 74); c.fillStyle = '#1f2937'; c.font = '600 23px "Marker Felt", "Comic Sans MS", system-ui, sans-serif'; wrap(c, t, x + 12, y + 37, 200, 27); };
      note(36, 80, '#fde68a', 'Backup testen'); note(36, 170, '#fecaca', 'Backup wirklich testen'); note(36, 260, '#fde68a', 'Doku schreiben'); note(36, 350, '#bfdbfe', 'Doku finden');
      note(312, 80, '#bbf7d0', 'Kaffee holen'); note(312, 170, '#fde68a', 'Login reparieren');
      note(588, 80, '#bbf7d0', 'Whiteboard kaufen');
    })), 0.04);
    part(g, box(1.6, 0.05, 0.14), '#cbd5e1', 0, -1.2, 0.08, 0);
  },
  clock(g) {
    part(g, new THREE.CylinderGeometry(0.62, 0.62, 0.08, 32).rotateX(Math.PI / 2), C.indigoDD, 0, 0, 0, 0.012);
    part(g, new THREE.CylinderGeometry(0.54, 0.54, 0.09, 32).rotateX(Math.PI / 2), '#ffffff', 0, 0, 0.005, 0);
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; part(g, box(0.03, 0.09, 0.02), C.indigoDD, Math.sin(a) * 0.45, Math.cos(a) * 0.45, 0.05, 0).rotation.z = -a; }
    const hands = [[0.27, 0.05], [0.41, 0.03]].map(([l, w]) => { const m = part(g, box(w, l, 0.02).translate(0, l / 2 - 0.04, 0), C.indigoDD, 0, 0, 0.065, 0); m.userData.keep = true; return m; });
    return () => {                                                    // geht richtig
      const n = new Date(), min = n.getMinutes() + n.getSeconds() / 60;
      hands[0].rotation.z = -(n.getHours() % 12 + min / 60) / 6 * Math.PI;
      hands[1].rotation.z = -min / 30 * Math.PI;
    };
  },
  // Hängt erst, wenn AGPMan es sich verdient hat, wie von Kim versprochen neben der Kaffeemaschine
  testat(g) {
    part(g, box(1.5, 1.15, 0.06), C.gold, 0, 0, 0, 0.014);
    plane(g, 1.36, 1.01, once('testat', () => canvasMat(420, 312, c => {
      c.fillStyle = '#fffbeb'; c.fillRect(0, 0, 420, 312);
      c.strokeStyle = C.indigo; c.lineWidth = 5; c.strokeRect(14, 14, 392, 284);
      c.fillStyle = C.indigoD; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = '900 62px system-ui, sans-serif'; c.fillText('TESTAT', 210, 76);
      c.font = '600 23px system-ui, sans-serif'; c.fillText('AGPMan', 210, 134); c.fillText('Keine offenen Feststellungen', 210, 168);
    })), 0.04);
    const logo = emblem(0.17);
    logo.position.set(0, -0.3, 0.05);
    g.add(logo);
    return (t, world) => { g.visible = world.stage >= 5; };
  },
};

// ---------------------------------------------------------------------------
// Zusammenbau. walls: [Quader, Gruppe], main.js blendet sie aus, wenn sie die Sicht verdecken.
// ---------------------------------------------------------------------------
export function furnish(room) {
  const view = new THREE.Group(), walls = [], ticks = [], still = {};
  const areaAt = (x, z) => Object.keys(room.areas).find(k => { const [a, b, c, d] = room.areas[k]; return x >= a && x <= b && z >= c && z <= d; });
  // Gang und Türlaibungen gehören zu keinem Bereich, werden aber wie die Lobby gestrichen
  const paintAt = (x, z) => areaAt(x, z) || (room.solids.some(s => s.kind === 'ground' && x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1) ? 'lobby' : undefined);
  for (const s of room.solids) {
    const w = s.x1 - s.x0, h = s.y1 - s.y0, d = s.z1 - s.z0, x = s.x0 + w / 2, z = s.z0 + d / 2;
    if (s.kind === 'wall' || s.kind === 'door') {
      const g = s.kind === 'wall' ? dressWall(s, paintAt) : dressDoor(s);
      walls.push([s, g]);
      view.add(g);
    } else if (s.kind === 'ground') {
      const side = new THREE.Mesh(box(w, h - 0.01, d), once('concrete', () => new THREE.MeshLambertMaterial({ color: '#3a4258' })));
      side.position.set(x, s.y0 + h / 2 - 0.01, z);
      const geo = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), uv = geo.attributes.uv, p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + x) / 4, -(p.getZ(i) + z) / 4);   // Muster läuft über Kanten weiter
      const top = new THREE.Mesh(geo, floorMat(areaAt(x, z) || 'lobby'));
      top.position.set(x, s.y1, z);
      top.receiveShadow = side.receiveShadow = true;
      view.add(side, top);
    } else if (FURNITURE[s.look]) {
      const g = group(still[areaAt(x, z)] ??= new THREE.Group(), x, s.y0, z);
      FURNITURE[s.look](g, w, h, d);
    }
  }
  for (const g of Object.values(still)) {                                 // je Bereich ein Stück
    bake(g, true);
    for (const m of g.children) if (m.castShadow) m.receiveShadow = true;
    view.add(g);
  }
  const mount = (x, y, z, ry, fill) => {
    const on = walls.find(([s]) => s.kind === 'wall' && x > s.x0 - 0.1 && x < s.x1 + 0.1 && z > s.z0 - 0.1 && z < s.z1 + 0.1 && y > s.y0 && y < s.y1);
    const g = group(on ? on[1] : view, x, y, z);
    g.rotation.y = ry;
    const tick = fill(g);
    if (tick) ticks.push(tick);
  };
  for (const [kind, x, y, z, ry, text] of room.mounted) mount(x, y, z, ry, g => MOUNTED[kind](g, text));
  for (const [text, x, y, z, ry] of room.signs) mount(x, y, z, ry, g => { g.add(makeSign(text)); });
  for (const [s, g] of walls) if (s.kind === 'wall') bake(g);

  // Teppich mit Logo in der Lobby
  const rug = new THREE.Mesh(new THREE.CircleGeometry(2.6, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: C.indigo }));
  rug.position.set(0, 0.012, 0.5);
  const inner = new THREE.Mesh(new THREE.RingGeometry(2.25, 2.35, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: C.indigoL }));
  inner.position.y = 0.006;
  const logo = emblem(1.25);
  logo.rotation.x = -Math.PI / 2; logo.position.y = 0.008;
  rug.add(inner, logo);
  rug.receiveShadow = true;
  view.add(rug);

  // Tief in den Gruben: verlorene Daten
  const bits = once('bits', () => {
    const m = canvasMat(256, 256, c => {
      c.fillStyle = '#0b0a26'; c.fillRect(0, 0, 256, 256);
      c.font = '700 22px ui-monospace, monospace';
      for (let i = 0; i < 100; i++) { c.fillStyle = `rgba(129,140,248,${0.15 + hash(i) * 0.6})`; c.fillText(hash(i + 0.5) > 0.5 ? '1' : '0', (i % 10) * 26 + 6, Math.floor(i / 10) * 26 + 20); }
    });
    m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping;
    m.map.repeat.set(24, 10);
    return m;
  });
  const deep = new THREE.Mesh(new THREE.PlaneGeometry(90, 36).rotateX(-Math.PI / 2), bits);
  deep.position.y = -7.5;
  view.add(deep);

  view.userData.update = (t, world) => {
    screenMat.map.offset.y = -Math.floor(t * 3) / 32;
    rackMat.map.offset.y = Math.floor(t * 3) % LEDS / LEDS;
    bits.map.offset.y = t * 0.02;
    for (const tick of ticks) tick(t, world);
  };
  return { view, walls };
}

// Abendhimmel mit Mond und Skyline rundherum
export function makeSky() {
  const m = canvasMat(2048, 1024, c => {
    evening(c, 2048, 1024, 512);
    for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(224,231,255,${0.3 + hash(i) * 0.7})`; const r = 0.7 + hash(i + 0.7) * 1.3; c.fillRect(hash(i + 0.2) * 2048, hash(i + 0.4) * 330, r, r); }
    const glow = c.createRadialGradient(1536, 230, 10, 1536, 230, 110);
    glow.addColorStop(0, 'rgba(254,243,199,0.4)'); glow.addColorStop(1, 'rgba(254,243,199,0)');
    c.fillStyle = glow; c.fillRect(1400, 100, 280, 280);
    c.fillStyle = '#fef3c7'; c.beginPath(); c.arc(1536, 230, 26, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(180,160,110,0.35)';
    for (const [x, y, r] of [[1528, 222, 6], [1546, 236, 4], [1532, 242, 3]]) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }
    skyline(c, 2048, 514, 1.05, true);
    c.fillStyle = '#0f0d2e'; c.fillRect(0, 512, 2048, 512);
  });
  m.side = THREE.BackSide;
  m.fog = false;
  m.depthWrite = false;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(100, 40, 24), m);
  sky.renderOrder = -1;
  return sky;
}
