// Figuren aus einfachen Körpern, Farben und Maße nach den 2D-Zeichnungen in agpman.js (1 px = 4 cm).
// Alle Modelle schauen nach +z, der Ursprung liegt zwischen den Füßen.
import * as THREE from './vendor/three.module.js';

export const C = {
  indigo: '#4f46e5', indigoD: '#312e81', indigoDD: '#1e1b4b', indigoL: '#a5b4fc', indigoLL: '#e0e7ff',
  violet: '#7c3aed', gold: '#facc15', green: '#22c55e', skin: '#f2c6a0',
};
export const FONT = '"Bricolage Grotesque", system-ui, sans-serif';   // liegt in fonts/, main.js wartet darauf
// Oberflächen: Rauheit, Metall, Leuchtkraft. Leuchtendes überstrahlt später im Bild (post.js).
const FINISH = {
  satin: [0.5, 0, 0], matt: [0.85, 0, 0], gloss: [0.2, 0, 0], silk: [0.46, 0, 0], metal: [0.32, 0.9, 0], gold: [0.3, 0.6, 0.18], glow: [1, 0, 2.4], lit: [0.8, 0, 0.12],
};
const mats = {};
export function mat(color, finish = 'satin') {
  return mats[color + finish] ??= (() => {
    const surf = FINISH[finish], m = new THREE.MeshStandardMaterial({ color, roughness: surf[0], metalness: surf[1], emissive: color, emissiveIntensity: surf[2] });
    m.userData.surf = surf;
    return m;
  })();
}
// Ein Material für alles Zusammengefasste, die Oberfläche steckt in den Ecken. rim: heller Saum, der Figuren vom Hintergrund löst
function bakedMat(rim) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true });
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 surf; varying vec3 vSurf;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSurf;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vSurf.z;')
      .replace('#include <opaque_fragment>', `float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
        outgoingLight += rim * ${rim.toFixed(2)} * (diffuseColor.rgb * 1.4 + vec3(0.2, 0.19, 0.26)) * (0.6 + 0.4 * normal.y);\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'baked' + rim;
  return m;
}
const figureMat = bakedMat(0.75), thingMat = bakedMat(0.08);

// Fasst alle starren Teile einer Gelenkgruppe zu einem Mesh zusammen, sonst wären es Tausende Zeichenaufrufe.
// Teile oder Gruppen, die sich einzeln bewegen, tragen userData.keep.
function merge(list, material) {
  const pos = [], nor = [], col = [], sur = [], idx = [], v = new THREE.Vector3(), n3 = new THREE.Matrix3();
  for (const [mesh, m] of list) {
    const { position: p, normal: n } = mesh.geometry.attributes, first = pos.length / 3, c = mesh.material.color, u = mesh.material.userData.surf;
    n3.getNormalMatrix(m);
    for (let i = 0; i < p.count; i++) {
      pos.push(...v.fromBufferAttribute(p, i).applyMatrix4(m));
      nor.push(...v.fromBufferAttribute(n, i).applyMatrix3(n3).normalize());
      col.push(c.r, c.g, c.b);
      sur.push(...u);
    }
    const ix = mesh.geometry.index;
    for (let i = 0; i < (ix ? ix.count : p.count); i++) idx.push(first + (ix ? ix.getX(i) : i));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('surf', new THREE.Float32BufferAttribute(sur, 3));
  g.setIndex(idx);
  return new THREE.Mesh(g, material);
}
// deep: auch Untergruppen einschmelzen, für Möbel, an denen sich nichts bewegt
export function bake(root, deep = false) {
  const groups = [];
  if (deep) groups.push(root); else root.traverse(o => { if (!o.isMesh) groups.push(o); });
  for (const g of groups) {
    const list = [];
    (function collect(o, m) {
      for (const c of o.children) {
        if (c.userData.keep || !(c.isMesh ? c.material.userData.surf : deep)) continue;
        c.updateMatrix();
        const at = m.clone().multiply(c.matrix);
        if (c.isMesh) list.push([c, at]);
        collect(c, at);
      }
    })(g, new THREE.Matrix4());
    for (const [c] of list) c.removeFromParent();
    if (list.length) { const b = merge(list, deep ? thingMat : figureMat); b.castShadow = b.receiveShadow = true; g.add(b); }
  }
  return root;
}

export function part(parent, geo, color, x = 0, y = 0, z = 0, finish) {
  const m = new THREE.Mesh(geo, mat(color, finish));
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}
// Kleine Kugeln brauchen wenig Ecken
export const sphere = (r, sx = 1, sy = 1, sz = 1) => { const n = r < 0.06 ? 10 : r < 0.16 ? 16 : 28; return new THREE.SphereGeometry(r, n, Math.round(n * 0.65)).scale(sx, sy, sz); };
export const group = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };

// Arm oder Bein: zwei Segmente mit Gelenk, hängt vom Ursprung nach unten
function limb(parent, x, y, z, l1, l2, r1, r2, color) {
  const a = group(parent, x, y, z);
  part(a, new THREE.CapsuleGeometry(r1, l1, 3, 14).translate(0, -l1 / 2, 0), color);
  const b = group(a, 0, -l1, 0);
  part(b, new THREE.CapsuleGeometry(r2, l2, 4, 12).translate(0, -l2 / 2, 0), color);
  const end = group(b, 0, -l2, 0);
  // Winkel wie im Original: von der Senkrechten, positiv = nach vorn, beide absolut
  return { top: a, end, pose(a1, a2) { a.rotation.x = -a1; b.rotation.x = a1 - a2; } };
}

// glow > 0: leuchtet selbst, etwa Bildschirme, sonst nimmt das Bild Licht an
export function canvasMat(w, h, paint, glow = 0) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  paint(cv.getContext('2d'));
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return glow ? new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color().setScalar(glow) }) : new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 });
}
// AGP-Logo im weißen Kreis, für die Brust und das Testat
let logoMat = null;
export const emblem = radius => new THREE.Mesh(new THREE.CircleGeometry(radius, 32), logoMat ??= canvasMat(256, 256, c => {
  c.fillStyle = '#ffffff';
  c.beginPath(); c.arc(128, 128, 128, 0, Math.PI * 2); c.fill();
  c.translate(128, 128); c.scale(6.6, 6.6); c.translate(-43.6, -72.4);
  c.strokeStyle = c.fillStyle = C.indigo; c.lineWidth = 1.4;
  for (const [d, fill] of [
    ['m 42.591,79.094 -2.033,5.016 h 5.028 l 2.033,-5.016 z'], ['m 45.8,71.127 -2.031,5.016 h 5.034 l 2.033,-5.016 z'],
    ['m 37.833,71.127 -2.032,5.016 h 5.035 l 2.033,-5.016 z'], ['m 49.024,63.159 -2.032,5.035 h 5.028 l 2.033,-5.035 z', 1],
    ['m 41.059,63.159 -2.032,5.035 h 5.029 l 2.037,-5.035 z'], ['m 33.095,63.159 -2.031,5.035 h 5.026 l 2.035,-5.035 z'],
  ]) { const p = new Path2D(d); c.stroke(p); if (fill) c.fill(p); }
}));

// Böse Augen für Gegner: weiß, Pupille, schräge Braue
function eyes(parent, y, z, gap, r) {
  for (const s of [-1, 1]) {
    part(parent, sphere(r, 1, 1.15, 0.6), '#ffffff', s * gap, y, z);
    part(parent, sphere(r * 0.5, 1, 1.15, 0.6), '#111111', s * gap * 0.85, y - r * 0.1, z + r * 0.45);
    part(parent, new THREE.BoxGeometry(r * 2.1, r * 0.45, r * 0.5), '#111111', s * gap, y + r * 1.15, z + r * 0.25).rotation.z = s * 0.4;
  }
}

// Frisuren, aus einer Kugel geformt. Alle Angaben für einen Kopf mit Radius 1, z zeigt nach vorn.
// line: Haaransatz als Höhe bei 0, 36, 72 ... 180 Grad von der Stirn zum Nacken, body: Dicke,
// sweep: Pony fällt zur Seite, lock: teilt die Haare in Strähnen, jede ganze Zahl ist eine Furche, lift: verschiebt einzelne Stellen, etwa für eine Tolle
const ramp = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const CUTS = {
  hero: {
    line: [0.55, 0.5, 0.3, -0.08, -0.42, -0.5], body: 0.1, groove: 0.06,
    lock: d => Math.atan2(d.x + d.z * 0.22, d.y + 0.55) * 3.4 + 0.5,
    lift: d => { const k = Math.exp(-(((d.x - 0.08) / 0.5) ** 2)) * ramp(-0.35, 0.62, d.z) * ramp(0.35, 0.75, d.y); const flat = -0.035 * ramp(0.5, 0.34, d.y); return [k * 0.1 + d.x * flat, k * 0.34, k * 0.2 + d.z * flat]; },   // flat: unter dem Band der Maske
  },
  kim: {
    line: [0.62, 0.5, 0.12, -0.12, -0.4, -0.5], body: 0.09, groove: 0.035, sweep: 0.42,
    lock: d => Math.atan2(d.x, d.y * 0.9 + d.z * 0.42) * 2.6 + 0.5,             // läuft zum Dutt
    lift: d => { const k = ramp(0.1, 0.8, d.z) * ramp(0.3, 0.7, d.y) * ramp(0.75, -0.2, d.x); return [0, k * 0.13, k * 0.06]; },
  },
  mika: {
    line: [0.5, 0.34, -0.2, -0.62, -0.72, -0.76], body: 0.13, groove: 0.03, sweep: -0.3,
    lock: d => Math.atan2(d.x, d.y + 0.7) * 3.6 + 0.4,                          // Bob, fällt glatt nach unten
    lift: d => { const k = ramp(0.2, -0.6, d.y) * ramp(0.75, 0.2, d.z); return [d.x * k * 0.12, 0, d.z * k * 0.1]; },
  },
  toni: {
    line: [0.56, 0.6, 0.22, -0.05, -0.32, -0.4], body: 0.075, groove: 0.04,
    lock: d => Math.atan2(d.z + d.x * 0.35, d.y + 0.5) * 3 + 0.2,               // Seitenscheitel
    lift: d => { const k = ramp(0.42, 0.2, d.x) * ramp(-0.9, -0.2, d.x) * ramp(-0.3, 0.6, d.z) * ramp(0.35, 0.8, d.y); return [-k * 0.05, k * 0.17, k * 0.06]; },
  },
};
function hair(head, r, color, cut) {
  const { line, body, groove, lock, lift, sweep = 0 } = CUTS[cut], g = new THREE.SphereGeometry(1, 96, 64).rotateY(Math.PI / 2), p = g.attributes.position, d = new THREE.Vector3(), shown = [];
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i);
    const az = Math.min(4.999, Math.abs(Math.atan2(d.x, d.z)) / Math.PI * 5), n = Math.floor(az), furrow = Math.abs(Math.sin(lock(d) * Math.PI)) ** 0.55;
    const edge = line[n] + (line[n + 1] - line[n]) * ramp(0, 1, az - n) - furrow * 0.05 + d.x * sweep * ramp(0, 0.6, d.z);
    const on = ramp(0, 0.14, d.y - edge), [x, y, z] = lift(d), k = 0.93 + on * (0.07 + body - groove * (1 - furrow));
    shown.push(on > 0);
    p.setXYZ(i, (d.x * k + x * on) * r, (d.y * k + y * on * (0.86 + furrow * 0.14)) * r, (d.z * k + z * on) * r);
  }
  g.computeVertexNormals();
  // Was im Kopf steckt, muss niemand zeichnen
  const ix = g.index.array, keep = [];
  for (let i = 0; i < ix.length; i += 3) if (shown[ix[i]] || shown[ix[i + 1]] || shown[ix[i + 2]]) keep.push(ix[i], ix[i + 1], ix[i + 2]);
  g.setIndex(keep);
  return part(head, g, color, 0, 0, 0, 'silk');
}

// Schritt eines Beins, ph 0 bis 1: Ferse setzt vorn auf, Fuß rollt ab, stößt hinten ab und schwingt nach vorn.
// Solange der Fuß steht, wandert er gleichmäßig nach hinten, sonst sähe es nach Rutschen aus.
const THIGH = 0.25, SHIN = 0.22, HIP = 0.56, ANKLE = HIP - THIGH - SHIN, WAIST = 0.62;
function stride(ph, run) {
  const stand = 0.52 - run * 0.3, reach = 0.2 + run * 0.1;
  if (ph < stand) {
    const q = ph / stand, off = ramp(0.55, 1, q);
    const heel = 1 - ramp(0, 0.25, q);
    return { z: reach * (1 - 2 * q), y: off * 0.14 + heel * 0.03, tilt: heel * 0.3 - off * 0.75 };
  }
  const q = (ph - stand) / (1 - stand), v = -0.9 * reach, q2 = q * q, q3 = q2 * q;
  return {
    z: -reach + (3 * q2 - 2 * q3) * 2 * reach + (q3 - 2 * q2 + q) * v + (q3 - q2) * v,
    y: 0.14 * (1 - ramp(0, 0.4, q)) + 0.03 * ramp(0.6, 1, q) + Math.sin(Math.PI * q ** 0.75) * (0.09 + run * 0.24),
    tilt: -0.75 + 1.05 * ramp(0.1, 0.85, q) - Math.sin(Math.PI * Math.min(1, q * 1.6)) * run * 0.45,
  };
}
// Winkel von Oberschenkel und Unterschenkel, damit der Knöchel z vor und h unter der Hüfte ist. Das Knie zeigt nach vorn.
function legTo(z, h, a = THIGH, b = SHIN) {
  const d = Math.min(a + b - 0.001, Math.max(0.12, Math.hypot(z, h))), to = Math.atan2(z, h);
  return [to + Math.acos((a * a + d * d - b * b) / (2 * a * d)), to - Math.acos((b * b + d * d - a * a) / (2 * b * d))];
}
function plant(leg, z, h, tilt, a, b) {
  const w = legTo(z, h, a, b);
  leg.pose(w[0], w[1]);
  leg.end.rotation.x = w[1] - tilt;
}
const mix = (a, b, k) => a + (b - a) * k, easing = dt => k => 1 - Math.exp(-dt * k);

export function makeHero() {
  const root = new THREE.Group(), body = group(root, 0, 0, 0), hips = group(body, 0, 0, 0);
  // Der Oberkörper kippt und dreht sich um die Taille, seine Teile behalten ihre Höhe über dem Boden
  const waist = group(body, 0, WAIST, 0), chest = group(waist, 0, -WAIST, 0);
  const legs = [-1, 1].map(s => {
    const l = limb(hips, s * 0.15, HIP, 0, THIGH, SHIN, 0.105, 0.09, '#4338ca');
    part(l.end, new THREE.CylinderGeometry(0.122, 0.112, 0.16, 24), '#f1efff', 0, 0.06);
    part(l.end, new THREE.TorusGeometry(0.12, 0.016, 8, 24).rotateX(Math.PI / 2), C.gold, 0, 0.14, 0, 'gold');
    part(l.end, sphere(0.13, 1, 0.62, 1.5), '#f1efff', 0, -0.03, 0.07);
    part(l.end, sphere(0.132, 1.02, 0.22, 1.52), '#8c86c9', 0, -0.075, 0.07);
    l.sky = [0, 0, 0];
    return l;
  });
  const arms = [-1, 1].map(s => {
    const a = limb(chest, s * 0.43, 1.28, 0, 0.24, 0.22, 0.09, 0.08, '#4338ca');
    part(a.end, new THREE.CylinderGeometry(0.105, 0.09, 0.09, 24), '#f1efff', 0, 0.03);
    part(a.end, sphere(0.115), '#ffffff', 0, -0.05);
    part(a.end, sphere(0.05), '#ffffff', -s * 0.09, -0.03, 0.05);   // Daumen
    return a;
  });

  const v = (r, y) => new THREE.Vector2(r, y);
  part(chest, new THREE.LatheGeometry([v(0, 0.5), v(0.25, 0.51), v(0.29, 0.62), v(0.32, 0.8), v(0.38, 1.05), v(0.42, 1.24), v(0.38, 1.38), v(0.24, 1.47), v(0, 1.5)], 44).scale(1, 1, 0.66), C.indigo);
  part(hips, new THREE.CylinderGeometry(0.29, 0.24, 0.14, 32).scale(1, 1, 0.72), '#5b21b6', 0, 0.53);
  part(hips, sphere(0.285, 1, 0.42, 0.72), '#5b21b6', 0, 0.6);                          // schließt die Taille, wenn er sich vorbeugt
  part(chest, new THREE.CylinderGeometry(0.31, 0.31, 0.1, 24).scale(1, 1, 0.72), C.indigoLL, 0, 0.66);
  part(chest, new THREE.BoxGeometry(0.19, 0.15, 0.06), C.gold, 0, 0.66, 0.23, 'gold');
  part(chest, new THREE.TorusGeometry(0.2, 0.016, 10, 44), C.gold, 0, 1.12, 0.274, 'gold');
  part(chest, new THREE.CylinderGeometry(0.2, 0.2, 0.1, 44).rotateX(Math.PI / 2), C.indigo, 0, 1.12, 0.225);
  // Kragen des Umhangs mit goldenen Knöpfen
  part(chest, new THREE.TorusGeometry(0.27, 0.06, 12, 40).rotateX(Math.PI / 2).scale(1.05, 1, 0.8), C.violet, 0, 1.425, -0.02).rotation.x = 0.12;
  for (const s of [-1, 1]) part(chest, sphere(0.05, 1, 1, 0.6), C.gold, s * 0.2, 1.39, 0.2, 'gold');
  const logo = emblem(0.2);
  logo.position.set(0, 1.12, 0.279);
  chest.add(logo);

  const head = group(chest, 0, 1.76, 0);
  part(head, sphere(0.34), C.skin);
  part(head, sphere(0.045, 1, 0.9, 1), '#eab58c', 0, -0.05, 0.335);                    // Nase
  for (const s of [-1, 1]) part(head, sphere(0.075, 0.55, 1, 0.8), C.skin, s * 0.345, -0.085, -0.01);
  hair(head, 0.34, '#231d57', 'hero');
  // Maske: Band über den Haaren, hinten verknotet
  part(head, new THREE.CylinderGeometry(0.353, 0.353, 0.19, 48, 1, true).scale(1.035, 1, 1.05), '#4f46e5', 0, 0.02, -0.013);
  part(head, sphere(0.06, 1.1, 1, 0.7), '#4f46e5', 0, 0.02, -0.385);
  for (const s of [-1, 1]) {
    const tail = part(head, new THREE.CapsuleGeometry(0.05, 0.2, 4, 12).translate(0, -0.13, 0).scale(1, 1, 0.35), '#4f46e5', s * 0.02, 0.01, -0.395);
    tail.rotation.set(0.55, 0, s * 0.42);
    part(head, new THREE.CapsuleGeometry(0.019, 0.1, 4, 8).rotateZ(Math.PI / 2), '#231d57', s * 0.135, 0.145, 0.315).rotation.set(0, s * 0.4, s * 0.2);
  }
  const lids = [-1, 1].map(s => part(head, sphere(0.078, 1, 0.95, 0.5), '#ffffff', s * 0.125, 0.02, 0.333, 'lit'));
  for (const l of lids) l.userData.keep = true;   // blinzeln einzeln
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.014, 6, 16, Math.PI * 0.7), mat('#7c2d12'));
  smile.position.set(0, -0.12, 0.31); smile.rotation.set(0.35, 0, Math.PI * 1.15);
  head.add(smile);

  // Umhang: 24 Spalten, 22 Reihen. Die oberste Reihe steckt im Kragen.
  const COLS = 24, ROWS = 22, capeGeo = new THREE.PlaneGeometry(1, 1, COLS, ROWS), p = capeGeo.attributes.position;
  const cape = new THREE.Mesh(capeGeo, new THREE.MeshStandardMaterial({ color: C.violet, roughness: 0.42, side: THREE.DoubleSide }));
  cape.castShadow = true;
  cape.frustumCulled = false;
  chest.add(cape);
  function drape(t, wind, lift, sway, beat) {
    let down = 0, back = 0;
    for (let j = 0, i = 0; j <= ROWS; j++) {
      const k = j / ROWS;
      if (j) {   // Reihe für Reihe gleich langer Stoff, nur sein Winkel zum Lot ändert sich
        const wave = Math.sin(t * (3 + wind * 7) - k * 5) * (0.03 + wind * 0.2) * k + beat * wind * 0.12 * k;
        const angle = Math.max(-0.02, 0.05 + wind * 0.72 * ramp(0, 0.45, k) + lift * 1.5 * ramp(0.05, 0.7, k) + wave);
        down += Math.cos(angle) * 1.1 / ROWS; back += Math.sin(angle) * 1.1 / ROWS;
      }
      const over = ramp(0, 0.16, k), half = 1.45 - ramp(0, 0.24, k) * 0.6, rx = 0.285 + over * 0.13 + k * 0.1, rz = 0.215 + over * 0.105;
      for (let c = 0; c <= COLS; c++, i++) {
        const u = c / COLS * 2 - 1, a = u * half, fold = Math.cos(u * 11) * 0.028 * ramp(0.1, 1, k);
        p.setXYZ(i, -Math.sin(a) * rx + sway * k * k, 1.425 + Math.cos(a) * 0.026 - down, -0.02 - Math.cos(a) * rz - back * (1 - 0.12 * u * u) - fold);
      }
    }
    p.needsUpdate = true;
    capeGeo.computeVertexNormals();
  }

  // Weiche Übergänge: Anteil Laufen, Luft, Wurf, dazu Tempo und Kurvenlage
  let blink = 3, phase = 0, lastRun = 0, move = 0, fly = 0, toss = 0, pace = 0, turned = 0, facing = 0, lift = 0;
  root.userData.update = (P, t, dt) => {
    const speed = Math.min(1, Math.hypot(P.vx, P.vz) / 8.4), air = !P.onGround, ease = easing(dt), stepped = Math.floor(phase * 2);
    move += ((speed > 0.06 ? 1 : 0) - move) * ease(16);
    fly += ((air ? 1 : 0) - fly) * ease(18);
    toss += ((P.shootT > 0 ? 1 : 0) - toss) * ease(P.shootT > 0 ? 45 : 14);
    pace += (speed - pace) * ease(9);
    const spin = turn(0, root.rotation.y - facing, 1);
    facing = root.rotation.y;
    if (dt) turned += (Math.max(-1, Math.min(1, spin / dt / 9)) - turned) * ease(8);
    lift += ((air ? Math.max(-0.25, Math.min(1, -P.vy / 20)) : 0) - lift) * ease(10);
    phase += Math.max(0, P.run - lastRun) * mix(2.4, 1, pace) / (Math.PI * 2);   // langsam macht er kürzere Schritte
    lastRun = P.run;
    if (Math.floor(phase * 2) !== stepped && move > 0.5 && !air) root.userData.onStep?.(pace);

    const run = ramp(0.25, 0.9, pace), beat = Math.cos((phase * 2 - mix(0.52, 0.22, run)) * Math.PI * 2);   // 1, wenn das Gewicht auf einem Bein liegt
    const swing = Math.cos(phase * Math.PI * 2), rise = mix(0.012, -0.035, run) * beat, ground = move * (1 - fly), breath = Math.sin(t * 2);
    const drop = (0.012 + run * 0.03) * ground;
    body.position.set(Math.sin((phase - 0.13) * Math.PI * 2) * -0.022 * ground, rise * ground - drop, 0);
    hips.rotation.set(0, -swing * mix(0.16, 0.24, run) * ground, Math.sin(phase * Math.PI * 2) * 0.05 * ground);
    const lean = mix(mix(0, mix(0.05, 0.24, run), move), P.vy > 0 ? 0.12 : -0.04, fly), twist = swing * mix(0.13, 0.24, run) * ground + toss * 0.45;
    waist.rotation.set(lean - rise * 0.8 * ground, twist, -turned * 0.2 * move - Math.sin(phase * Math.PI * 2) * 0.03 * ground);
    // Der Kopf gleicht aus und schaut geradeaus
    head.rotation.set(-lean * 0.75 + rise * ground - fly * lift * 0.2, -twist * 0.85 + turned * 0.25 * move, turned * 0.12 * move);
    head.position.y = 1.76 + breath * 0.006 * (1 - ground);

    legs.forEach((l, i) => {
      const g = stride((phase + i * 0.5) % 1, run), hip = HIP + body.position.y;
      const w = legTo(g.z * move, hip - (ANKLE + g.y * move)), up = i ? [1.25, -0.35, -0.35] : [-0.15, -0.95, -0.7], fall = i ? [0.55, -0.25, -0.25] : [0.1, -0.5, -0.35];
      const f = P.vy > 0 ? up : fall, sky = [0, 1, 2].map(n => l.sky[n] += (f[n] - l.sky[n]) * ease(12));
      const thigh = mix(w[0], sky[0], fly), shin = mix(w[1], sky[1], fly);
      l.pose(thigh, shin);
      l.end.rotation.x = shin - mix(g.tilt * move, sky[2], fly);
    });
    arms.forEach((a, i) => {
      const s = i ? 1 : -1, k = (i ? swing : -swing) * ground, idle = breath * 0.025;
      let upper = mix(0.04 + idle, k * mix(0.5, 0.95, run) - run * 0.12, move), fore = mix(0.24 + idle, upper + mix(0.45, 1.5, run) + k * 0.3, move), out = mix(0.09, 0.13, move);
      const high = P.vy > 0 ? (i ? [2.3, 2.7, 0.3] : [-0.7, 0.2, 0.35]) : [0.9, 1.7, 1.15];
      upper = mix(upper, high[0], fly); fore = mix(fore, high[1], fly); out = mix(out, high[2], fly);
      if (!i) { upper = mix(upper, 1.5, toss); fore = mix(fore, 1.6, toss); out = mix(out, 0.02, toss); }
      a.pose(upper, fore);
      a.top.rotation.z = s * out;
    });
    drape(t, pace, lift, turned * 0.22 + Math.sin(phase * Math.PI * 2) * 0.03 * ground, beat * ground);
    blink -= dt;
    if (blink < -0.12) blink = 2 + Math.random() * 3;
    for (const l of lids) l.scale.y = blink < 0 ? 0.15 : 1;
    root.scale.set(P.sx, P.sy, P.sx);
    root.visible = !(P.inv > 0 && Math.sin(t * 40) > 0.3);
  };
  return bake(root);
}

function makeBug() {
  const root = new THREE.Group(), body = group(root, 0, 0, 0);
  part(body, new THREE.SphereGeometry(0.5, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.05, 1.1), '#d81f26', 0, 0.24, -0.1, 'gloss');
  part(body, sphere(0.48, 1, 0.25, 1.08), '#0c0a09', 0, 0.24, -0.1);
  part(body, new THREE.TorusGeometry(0.52, 0.018, 6, 28, Math.PI).rotateY(Math.PI / 2).scale(1, 1.02, 1.06), '#0c0a09', 0, 0.24, -0.1);   // Naht der Flügel
  // Punkte liegen flach auf der Kuppel
  for (const [a, e, r] of [[0.7, 0.55, 0.11], [2.3, 0.5, 0.12], [1.5, 0.85, 0.09], [1.45, 0.2, 0.1]]) for (const s of [-1, 1]) {
    const n = new THREE.Vector3(Math.sin(a) * Math.cos(e) * s, Math.sin(e), Math.cos(a) * Math.cos(e));
    const dot = part(body, sphere(r, 1, 1, 0.18), '#0c0a09', n.x * 0.5, 0.24 + n.y * 0.525, -0.1 + n.z * 0.55);
    dot.lookAt(dot.position.clone().add(n));
  }
  part(body, sphere(0.3, 1.1, 0.95, 0.8), '#18181b', 0, 0.36, 0.42);
  for (const s of [-1, 1]) {
    const f = part(body, new THREE.CylinderGeometry(0.014, 0.014, 0.3, 6).translate(0, 0.15, 0), '#0c0a09', s * 0.12, 0.58, 0.5);
    f.rotation.set(0.6, 0, -s * 0.5);
    part(f, sphere(0.04), '#0c0a09', 0, 0.3);
  }
  eyes(body, 0.42, 0.63, 0.13, 0.11);
  const legs = [];
  for (const s of [-1, 1]) for (let i = -1; i <= 1; i++) {
    const l = group(root, s * 0.38, 0.24, i * 0.28 - 0.05);
    part(l, new THREE.CylinderGeometry(0.035, 0.025, 0.34, 8).translate(0, -0.14, 0), '#0c0a09').rotation.z = s * 0.7;
    legs.push([l, i * 2 + (s > 0 ? Math.PI : 0)]);
  }
  root.userData.update = e => {
    root.rotation.y = turn(root.rotation.y, e.dir, 0.2);
    for (const [l, ph] of legs) { l.rotation.x = Math.sin(e.t * 16 + ph) * 0.5; l.position.y = 0.24 + Math.max(0, Math.cos(e.t * 16 + ph)) * 0.05; }
    body.position.y = Math.abs(Math.sin(e.t * 16)) * 0.02;
  };
  return root;
}

function makeVuln() {
  const root = new THREE.Group();
  const s = new THREE.Shape(), a = 0.44, b = 0.32, r = 0.14;
  s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.quadraticCurveTo(a, -b, a, -b + r); s.lineTo(a, b - r); s.quadraticCurveTo(a, b, a - r, b);
  s.lineTo(-a + r, b); s.quadraticCurveTo(-a, b, -a, b - r); s.lineTo(-a, -b + r); s.quadraticCurveTo(-a, -b, -a + r, -b);
  part(root, new THREE.ExtrudeGeometry(s, { depth: 0.26, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 5, curveSegments: 10 }).translate(0, 0, -0.13), '#f97316', 0, 0.34, 0, 'silk');
  const shackle = group(root, -0.24, 0.66, 0);                       // offener Bügel, am linken Schenkel aufgeschwenkt
  shackle.rotation.y = -0.5;
  part(shackle, new THREE.TorusGeometry(0.24, 0.06, 10, 20, Math.PI), '#dfe4f0', 0.24, 0.14, 0, 'metal');
  part(shackle, new THREE.CylinderGeometry(0.06, 0.06, 0.2, 12), '#dfe4f0', 0, 0.06, 0, 'metal');
  for (const [x, y, rz] of [[0.2, 0.54, 0.5], [0.2, 0.38, -0.6], [0.2, 0.2, 0.45]]) {   // Riss
    part(root, new THREE.BoxGeometry(0.035, 0.22, 0.02), '#431407', x, y, 0.165).rotation.z = rz;
  }
  eyes(root, 0.36, 0.17, 0.15, 0.12);
  const wingMat = new THREE.MeshStandardMaterial({ color: '#ffedd5', transparent: true, opacity: 0.75, side: THREE.DoubleSide });
  const wings = [-1, 1].map(k => {
    const w = group(root, k * 0.42, 0.5, -0.05);
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.36, 24).scale(1, 0.55, 1).translate(k * 0.36, 0, 0), wingMat);
    m.rotation.x = -0.5;
    w.add(m);
    return [w, k];
  });
  root.userData.update = (e, P) => {
    root.rotation.y = turn(root.rotation.y, Math.atan2(P.x - e.x, P.z - e.z), 0.06);
    for (const [w, k] of wings) w.rotation.z = k * (0.35 + Math.sin(e.t * 25) * 0.55);
  };
  return root;
}

// Flamme: Tropfen mit Farbverlauf, dessen Spitze im Vertex-Takt züngelt
// Heller als Weiß, damit es überstrahlt
const FIRE = [['#fff7c2', 2.2], ['#fdd447', 2], ['#fb8a2c', 1.8], ['#ea4a0c', 1.6], ['#b91c1c', 1.2]].map(([c, k]) => new THREE.Color(c).multiplyScalar(k));
const fireMat = new THREE.MeshBasicMaterial({ vertexColors: true });
function flame(parent, r, h, x = 0, z = 0) {
  const pts = [[0, 0], [0.55, 0.02], [0.88, 0.12], [1, 0.27], [0.9, 0.44], [0.66, 0.62], [0.38, 0.79], [0.16, 0.92], [0, 1]];
  const geo = new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a * r, b * h)), 30);
  const p = geo.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const k = Math.min(3.999, p.getY(i) / h * 4.4);
    c.copy(FIRE[Math.floor(k)]).lerp(FIRE[Math.floor(k) + 1], k % 1).toArray(col, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, fireMat), rest = p.array.slice();
  m.position.set(x, 0, z);
  parent.add(m);
  const ph = x * 7 + z * 5;
  return t => {
    for (let i = 0; i < p.count; i++) {
      const y = rest[i * 3 + 1], k = y / h, w = k * k * r * 0.55;
      p.setXYZ(i, rest[i * 3] + Math.sin(t * 9 + ph - k * 4) * w, y * (1 + Math.sin(t * 13 + ph) * 0.08 * k), rest[i * 3 + 2] + Math.cos(t * 7 + ph - k * 3) * w);
    }
    p.needsUpdate = true;
  };
}
// IT-Incident und Major Incident sind dasselbe Feuer in zwei Größen
function makeFire(size) {
  const root = new THREE.Group(), body = group(root, 0, 0, 0);
  const flames = [flame(body, 0.44 * size, 1.25 * size)];
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2 + 0.5;
    flames.push(flame(body, 0.2 * size, (0.62 + (i % 3) * 0.12) * size, Math.sin(a) * 0.32 * size, Math.cos(a) * 0.32 * size));
  }
  const face = group(body, 0, 0, 0);
  eyes(face, 0.46 * size, 0.46 * size, 0.15 * size, 0.1 * size);
  part(face, sphere(0.09 * size, 1.2, 0.7, 0.4), '#7f1d1d', 0, 0.25 * size, 0.5 * size);
  root.userData.update = (e, P) => {
    root.rotation.y = turn(root.rotation.y, Math.atan2(P.x - e.x, P.z - e.z), 0.12);
    for (const f of flames) f(e.t);
    // duckt sich vor dem Sprung und streckt sich im Flug
    const crouch = !e.onGround ? 0 : e.kind === 'boss' ? Math.max(0, 1 - e.jumpT / 0.5) * 0.42 : Math.max(0, 1 - e.hopT / 0.3) * 0.35;
    const sy = 1 - crouch + (e.onGround ? 0 : Math.min(0.2, Math.abs(e.vy) * 0.008));
    body.scale.set(1 + (1 - sy) * 0.6, sy, 1 + (1 - sy) * 0.6);
  };
  return root;
}
function makeBoss() {
  const root = makeFire(2.35);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.5), canvasMat(144, 80, c => {
    c.fillStyle = '#7f1d1d'; c.fillRect(0, 0, 144, 80);
    c.strokeStyle = '#ffffff'; c.lineWidth = 6; c.strokeRect(6, 6, 132, 68);
    c.fillStyle = '#ffffff'; c.font = '900 54px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('P1', 72, 43);
  }));
  sign.position.set(0, 3.5, 0);
  root.add(sign);
  return root;
}

function makeFinding() {
  const LEG = 0.18, HIPS = 0.46, FOOT = HIPS - 2 * LEG;
  const root = new THREE.Group(), body = group(root, 0, 0, 0), waist = group(body, 0, 0.5, 0), chest = group(waist, 0, -0.5, 0);
  const legs = [-1, 1].map(s => {
    const l = limb(body, s * 0.13, HIPS, 0, LEG, LEG, 0.085, 0.075, '#334155');
    part(l.end, sphere(0.1, 1, 0.6, 1.5), '#111827', 0, -0.02, 0.05);
    return l;
  });
  part(chest, new THREE.CylinderGeometry(0.27, 0.33, 0.62, 20).scale(1, 1, 0.72), '#64748b', 0, 0.76);
  part(chest, new THREE.ConeGeometry(0.13, 0.3, 3).rotateX(Math.PI).rotateY(Math.PI).scale(1, 1, 0.3), '#ffffff', 0, 0.93, 0.2);
  part(chest, new THREE.OctahedronGeometry(0.07).scale(0.7, 2.6, 0.5), '#dc2626', 0, 0.84, 0.25);
  const arms = [-1, 1].map(s => {
    const a = limb(chest, s * 0.33, 0.98, 0, 0.17, 0.16, 0.075, 0.065, '#64748b');
    part(a.end, sphere(0.085), '#e8b892', 0, -0.03);
    return a;
  });
  const sheet = part(arms[0].end, new THREE.BoxGeometry(0.26, 0.34, 0.02), '#ffffff', 0, -0.15, 0.03);   // der Zettel, den er gleich wirft
  sheet.userData.keep = true;
  // Klemmbrett in der linken Hand
  const board = group(chest, 0.27, 0.78, 0.36);
  board.rotation.set(-0.35, -0.25, 0);
  part(board, new THREE.BoxGeometry(0.36, 0.46, 0.03), '#92400e');
  part(board, new THREE.BoxGeometry(0.29, 0.36, 0.02), '#ffffff', 0, -0.02, 0.02);
  part(board, new THREE.BoxGeometry(0.14, 0.06, 0.05), '#94a3b8', 0, 0.21, 0.02);
  redCross(board, 0.2, 0.035);

  const head = group(chest, 0, 1.3, 0);
  part(head, sphere(0.25), '#e8b892');
  hair(head, 0.25, '#57534e', 'toni');
  for (const s of [-1, 1]) {
    part(head, new THREE.TorusGeometry(0.085, 0.014, 8, 20), '#111111', s * 0.1, 0.02, 0.24);
    part(head, sphere(0.035, 1, 1, 0.5), '#111111', s * 0.095, 0.015, 0.24);
    part(head, new THREE.BoxGeometry(0.13, 0.025, 0.03), '#44403c', s * 0.1, 0.135, 0.22).rotation.z = s * 0.35;
  }
  part(head, new THREE.BoxGeometry(0.14, 0.018, 0.02), '#7f1d1d', 0, -0.12, 0.225).rotation.z = 0.12;
  const hat = group(head, 0, 0.17, -0.01);
  part(hat, new THREE.CylinderGeometry(0.34, 0.34, 0.035, 24), '#1f2937');
  part(hat, new THREE.CylinderGeometry(0.2, 0.22, 0.24, 24), '#1f2937', 0, 0.13);
  part(hat, new THREE.CylinderGeometry(0.224, 0.226, 0.05, 24), '#7f1d1d', 0, 0.045);

  let last = null, phase = 0, move = 0, look = 0, gaze = 0, hatT = 0;
  root.userData.update = (e, P) => {
    if (last === null) root.rotation.y = e.dir;
    const dt = Math.min(0.1, e.t - (last ?? e.t)), ease = easing(dt), speed = Math.hypot(e.vx, e.vz);
    last = e.t;
    root.rotation.y = turn(root.rotation.y, e.dir, ease(9));
    // Kurze, eilige Schritte. 1,3 Doppelschritte je Meter passen zur Schrittlänge in stride(), so rutschen die Füße nicht
    const stepped = Math.floor(phase * 2);
    move += ((speed > 0.1 ? 1 : 0) - move) * ease(10);
    phase += speed * dt * 1.3;
    if (Math.floor(phase * 2) !== stepped) root.userData.onStep?.();
    const swing = Math.cos(phase * Math.PI * 2), side = Math.sin(phase * Math.PI * 2), beat = Math.cos((phase * 2 - 0.52) * Math.PI * 2);

    // Wurf: Er lehnt sich zurück und hebt den Arm, dann schnellt alles nach vorn
    const up = e.windT > 0 ? ramp(0, 0.6, 1 - e.windT / 0.45) : 0, snap = e.pauseT > 0 ? 1 - ramp(0, 1, 1 - e.pauseT / 0.35) : 0, brace = Math.max(up, snap);
    body.position.set(side * -0.02 * move, -0.03 * Math.max(move, brace) + beat * 0.012 * move, (snap - up) * 0.06);
    waist.rotation.set(0.07 * move - up * 0.3 + snap * 0.38 - e.hitT * 1.6, swing * 0.1 * move - up * 0.35 + snap * 0.3, side * 0.05 * move);
    legs.forEach((l, i) => {
      const g = stride((phase + i * 0.5) % 1, 0);
      plant(l, g.z * move + (i ? 0.13 : -0.13) * brace - body.position.z, HIPS + body.position.y - FOOT - g.y * 0.8 * move, g.tilt * move, LEG, LEG);
    });
    let upper = -swing * 0.5 * move, fore = upper + 0.35;
    upper = mix(mix(upper, 2.7, up), 0.9, snap); fore = mix(mix(fore, 3, up), 0.8, snap);
    arms[0].pose(upper, fore);
    arms[0].top.rotation.z = -0.1 - up * 0.55;
    sheet.visible = up > 0.2;
    arms[1].pose(0.55 + beat * 0.03 * move, 1.5 + beat * 0.04 * move);

    // Liest im Gehen auf dem Klemmbrett und schaut erst auf, wenn AGPMan näher kommt
    const near = Math.hypot(P.x - e.x, P.z - e.z) < 8, to = turn(0, Math.atan2(P.x - e.x, P.z - e.z) - root.rotation.y, 1);
    look += ((near && Math.abs(to) < 1.9 || brace ? 1 : 0) - look) * ease(7);
    gaze += ((look > 0.3 ? Math.max(-1.1, Math.min(1.1, to)) : 0.25 + Math.sin(e.t * 0.9) * 0.12) - gaze) * ease(8);
    head.rotation.set(mix(0.36 + beat * 0.03 * move, -0.05, look) + up * 0.2 - snap * 0.3 - e.hitT * 1.2, gaze - waist.rotation.y, -side * 0.04 * move);

    // Der erste Treffer kostet den Hut, er fliegt nach hinten weg
    if (e.hp < e.maxHp) hatT += dt;
    hat.visible = hatT < 0.8;
    hat.position.set(hatT * 0.6, 0.17 + hatT * 3.4 - hatT * hatT * 6, -0.01 - hatT * 1.9);
    hat.rotation.set(-hatT * 8, 0, -hatT * 3);
  };
  return root;
}
function redCross(parent, size, z) {
  for (const s of [-1, 1]) part(parent, new THREE.BoxGeometry(size * 1.2, size * 0.14, 0.012), '#dc2626', 0, -0.02, z).rotation.z = s * 0.8;
}

function makeChecklist() {
  const root = new THREE.Group(), body = group(root, 0, 0.12, 0);
  for (const s of [-1, 1]) part(root, sphere(0.13, 1, 0.7, 1.4), '#1f2937', s * 0.28, 0.08, 0.04);
  part(body, new THREE.BoxGeometry(1.2, 1.28, 0.16), '#b45309', 0, 0.64);
  part(body, new THREE.BoxGeometry(0.98, 1.06, 0.03), '#f8fafc', 0, 0.6, 0.09);
  part(body, new THREE.BoxGeometry(0.48, 0.2, 0.12), '#94a3b8', 0, 1.27, 0.06);
  const checks = [0, 1, 2].map(i => {
    const y = 0.68 - i * 0.22;
    part(body, new THREE.BoxGeometry(0.17, 0.17, 0.02), '#475569', -0.32, y, 0.105);
    part(body, new THREE.BoxGeometry(0.12, 0.12, 0.022), '#ffffff', -0.32, y, 0.107);
    part(body, new THREE.BoxGeometry(0.48, 0.065, 0.02), '#cbd5e1', 0.12, y, 0.105);
    const c = makeCheck();
    c.scale.setScalar(0.55);
    c.position.set(-0.3, y + 0.02, 0.15);
    body.add(c);
    return c;
  });
  eyes(body, 0.95, 0.12, 0.17, 0.1);
  root.userData.update = (e, P) => {
    root.rotation.y = turn(root.rotation.y, Math.atan2(P.x - e.x, P.z - e.z), 0.05);
    body.scale.y = 1 + Math.sin(e.t * 3) * 0.03 - e.hitT * 0.6;
    checks.forEach((c, i) => { c.visible = i < e.maxHp - e.hp; });
  };
  return root;
}
// Phishing-Mail: ein Umschlag mit Angelhaken
function makePhish() {
  const root = new THREE.Group(), body = group(root, 0, 0.4, 0);
  part(body, new THREE.BoxGeometry(1, 0.64, 0.1), '#fff7e6');
  const flap = new THREE.Shape([[-0.5, 0.32], [0.5, 0.32], [0, -0.06]].map(p => new THREE.Vector2(...p)));
  part(body, new THREE.ExtrudeGeometry(flap, { depth: 0.03, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2 }), '#f0dfba', 0, 0, 0.05);
  part(body, new THREE.CylinderGeometry(0.075, 0.075, 0.05, 20).rotateX(Math.PI / 2), '#dc2626', 0, -0.12, 0.08, 'gloss');
  for (const s of [-1, 1]) part(body, new THREE.BoxGeometry(0.52, 0.02, 0.02), '#d8c394', s * 0.26, -0.17, 0.052).rotation.z = s * 0.62;
  eyes(body, 0.12, 0.13, 0.2, 0.1);
  const line = group(body, 0, -0.32, 0);
  part(line, new THREE.CylinderGeometry(0.012, 0.012, 0.3, 6), '#cbd5e1', 0, -0.13, 0, 'metal');
  part(line, new THREE.TorusGeometry(0.1, 0.022, 8, 20, Math.PI * 1.25).rotateZ(Math.PI * 0.95), '#cbd5e1', -0.1, -0.3, 0, 'metal');
  part(line, new THREE.ConeGeometry(0.04, 0.1, 8), '#cbd5e1', -0.2, -0.25, 0, 'metal');
  let tilt = 0, last = null;
  root.userData.update = e => {
    const dt = Math.min(0.1, e.t - (last ?? e.t)), ease = easing(dt);
    last = e.t;
    root.rotation.y = turn(root.rotation.y, e.dir, dt ? ease(9) : 0);
    tilt += ((e.diveT > 0 ? 1.05 : e.windT > 0 ? -0.4 : Math.sin(e.t * 1.7) * 0.1) - tilt) * ease(e.diveT > 0 ? 20 : 8);
    const shiver = e.windT > 0 ? Math.sin(e.t * 75) : 0;
    body.position.set(shiver * 0.05, 0.4, 0);
    body.rotation.set(tilt, 0, shiver * 0.07 + Math.sin(e.t * 2.3) * 0.08);
    line.rotation.set(-tilt * 0.8, 0, Math.sin(e.t * 3.1) * 0.3);
  };
  return root;
}

// Zero-Day: dunkle Kugel mit einem Auge. Eine Kopie sieht fast genauso aus, nur die Iris ist blau und die Schrift fehlt.
const shell = color => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide });   // nur der Rand schaut heraus
function makeZeroDay(real) {
  const root = new THREE.Group(), body = group(root, 0, 1, 0);
  part(body, sphere(0.95), '#1d1536', 0, 0, 0, 'gloss');
  for (const s of [-1, 1]) {
    const horn = group(body, s * 0.5, 0.7, 0);
    horn.rotation.z = -s * 0.5;
    part(horn, new THREE.CylinderGeometry(0.1, 0.2, 0.3, 16), '#3b1a6b', 0, 0.12);
    part(horn, new THREE.ConeGeometry(0.1, 0.4, 16), '#e879f9', 0, 0.46, 0, 'glow');
  }
  part(body, sphere(0.42, 1.15, 0.85, 0.5), '#fdf4ff', 0, 0.16, 0.78, 'lit');
  const eye = group(body, 0, 0.16, 0.86);
  eye.userData.keep = true;
  part(eye, sphere(0.19, 1, 1, 0.5), real ? '#dc2626' : '#0ea5e9', 0, 0, 0.12, 'gloss');
  part(eye, sphere(0.1, 0.55, 1.6, 0.5), '#0a0a0a', 0, 0, 0.19);
  part(eye, sphere(0.04), '#ffffff', -0.07, 0.08, 0.23, 'glow');
  if (real) {
    const label = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.28), canvasMat(384, 112, c => {
      c.fillStyle = '#1d1536'; c.fillRect(0, 0, 384, 112);
      c.font = '800 92px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#f5a8ff'; c.fillText('0-DAY', 192, 60);
    }, 1.6));
    label.position.set(0, -0.42, 0.88); label.rotation.x = 0.44;
    body.add(label);
  }
  const ring = group(body, 0, 0, 0);
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2, q = part(ring, new THREE.OctahedronGeometry(0.09 + (i % 3) * 0.035), i % 2 ? '#e879f9' : '#7dd3fc', Math.sin(a) * 1.35, Math.sin(i * 2.4) * 0.25, Math.cos(a) * 1.35, 'glow');
    q.rotation.set(i, i * 2, 0);
  }
  const ghosts = ['#22d3ee', '#ec4899'].map(c => { const m = new THREE.Mesh(sphere(1), shell(c)); body.add(m); return m; });
  let seen = 0, last = null;
  root.userData.update = (e, P) => {
    const dt = Math.min(0.1, e.t - (last ?? e.t));
    last = e.t;
    root.visible = !(e.goneT > 0);
    seen = root.visible ? seen + dt : 0;
    root.rotation.y = turn(root.rotation.y, e.dir, 1 - Math.exp(-dt * 9));
    const k = Math.min(1, seen / 0.22), out = e.kind === 'zeroday' ? Math.max(0, 1 - e.stayT / 0.2) : 0, wild = Math.max(1 - k, out);
    const jerk = wild > 0 || Math.sin(e.t * 17) > 0.93 ? Math.sin(e.t * 131) * (0.08 + wild * 0.3) : 0;
    body.position.x = jerk;
    body.scale.set(k * (1 + out * 0.5) + 0.01, k * (1 - out * 0.85) + 0.01, k + 0.01);     // flackert als Streifen weg
    ghosts.forEach((m, i) => { m.position.x = (i ? 1 : -1) * (0.05 + Math.abs(jerk) * 1.6); m.scale.setScalar(1.02 + Math.sin(e.t * 4 + i) * 0.02); });
    ring.rotation.set(Math.sin(e.t * 0.7) * 0.25, e.t * 1.6, 0);
    eye.position.y = 0.16 + Math.max(-0.1, Math.min(0.12, (P.y - e.y) * 0.05));
  };
  return root;
}
const MAKERS = { phish: makePhish, zeroday: () => makeZeroDay(true), copy: () => makeZeroDay(false), bug: makeBug, vuln: makeVuln, incident: () => makeFire(1), finding: makeFinding, checklist: makeChecklist, boss: makeBoss };
export const makeEnemy = kind => bake(MAKERS[kind]());

export function makeEnemyShot(kind) {
  const g = new THREE.Group();
  if (kind === 'paper') {
    part(g, new THREE.BoxGeometry(0.4, 0.5, 0.03), '#ffffff');
    redCross(g, 0.26, 0.022);
    redCross(g, 0.26, -0.022);
    g.userData.update = q => g.rotation.set(q.t * 7, q.t * 4, 0);
  } else if (kind === 'exploit') {
    part(g, sphere(0.17), '#f0abfc', 0, 0, 0, 'glow');
    for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      part(g, new THREE.ConeGeometry(0.08, 0.24, 8).translate(0, 0.22, 0), '#a21caf', 0, 0, 0, 'gloss').quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x, y, z));
    }
    g.userData.update = q => g.rotation.set(q.t * 5, q.t * 7, 0);
  } else {
    const f = flame(g, 0.3, 0.85);
    g.children[0].position.y = -0.3;
    g.userData.update = q => f(q.t + q.x);
  }
  return bake(g);
}

export function makeItem(kind) {
  const g = new THREE.Group(), body = group(g, 0, 0.45, 0);
  if (kind === 'point') {
    part(body, new THREE.CylinderGeometry(0.27, 0.27, 0.07, 40).rotateX(Math.PI / 2), '#f7b733', 0, 0, 0, 'gold');
    for (const k of [-1, 1]) part(body, new THREE.TorusGeometry(0.245, 0.028, 10, 40), '#ffd166', 0, 0, k * 0.03, 'gold');
    for (const k of [0, Math.PI]) {
      const c = makeCheck();
      c.scale.setScalar(0.68); c.rotation.y = k; c.position.set(0, -0.01, Math.cos(k) * 0.045);
      body.add(c);
    }
    bake(g, true);                                              // ein Stück, es sind viele davon
    g.userData.update = it => { g.rotation.y = it.t * 2.4; g.position.y += Math.sin(it.t * 2.5) * 0.06; };
    return g;
  }
  if (kind === 'backup') {
    // 3,5-Zoll-Diskette
    part(body, new THREE.BoxGeometry(0.52, 0.52, 0.07), C.indigo);
    part(body, new THREE.BoxGeometry(0.26, 0.17, 0.09), '#cbd5e1', 0.03, 0.17);
    part(body, new THREE.BoxGeometry(0.06, 0.11, 0.1), C.indigoDD, 0.08, 0.17);
    part(body, new THREE.BoxGeometry(0.36, 0.22, 0.085), '#f8fafc', 0, -0.12);
    for (const y of [-0.08, -0.14]) part(body, new THREE.BoxGeometry(0.26, 0.02, 0.09), C.indigoL, 0, y);
    g.userData.update = it => { body.rotation.y = Math.sin(it.t * 1.5) * 0.9; body.position.y = 0.5 + Math.sin(it.t * 2) * 0.08; };
  } else if (kind === 'file') {
    // Rote Akte für Toni
    part(body, new THREE.BoxGeometry(0.42, 0.56, 0.16), '#dc2626', 0, 0, 0, 'gloss');
    part(body, new THREE.BoxGeometry(0.36, 0.52, 0.13), '#fafaf9', 0.045, 0, 0);
    for (const z of [-1, 1]) part(body, new THREE.BoxGeometry(0.24, 0.16, 0.012), '#fafaf9', 0, 0.12, z * 0.083);
    part(body, new THREE.TorusGeometry(0.05, 0.014, 8, 20).rotateY(Math.PI / 2), '#cbd5e1', -0.215, -0.14, 0, 'metal');
    g.userData.update = it => { body.rotation.y = it.t * 1.4; body.position.y = 0.5 + Math.sin(it.t * 2.2) * 0.07; };
  } else if (kind === 'switch') {
    // Pult mit großem Knopf. Rot: Server steht, grün: läuft wieder
    body.position.y = 0;
    part(body, new THREE.CylinderGeometry(0.3, 0.42, 0.12, 28), '#2a3154', 0, 0.06, 0, 'metal');
    part(body, new THREE.CylinderGeometry(0.16, 0.22, 0.72, 24), '#3c4672', 0, 0.46, 0, 'metal');
    part(body, new THREE.CylinderGeometry(0.36, 0.3, 0.14, 32), '#dfe4f0', 0, 0.86, 0, 'metal');
    const lamps = [['#ff3b3b', 0.98], ['#34e07f', 0.94]].map(([c, y]) => {
      const l = group(body, 0, 0, 0);
      part(l, new THREE.CylinderGeometry(0.22, 0.24, 0.12, 32), c, 0, y, 0, 'glow');
      part(l, new THREE.TorusGeometry(0.4, 0.02, 8, 40).rotateX(Math.PI / 2), c, 0, 0.13, 0, 'glow');
      return l;
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.24, 4.5, 20, 1, true).translate(0, 3.2, 0), new THREE.MeshBasicMaterial({ color: '#ff4a4a', transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    g.add(beam);
    g.userData.update = it => { lamps[0].visible = beam.visible = !it.on; lamps[1].visible = it.on; beam.material.opacity = 0.16 + Math.sin(it.t * 4) * 0.07; };
  } else if (kind === 'coffee') {
    part(body, new THREE.CylinderGeometry(0.25, 0.21, 0.42, 24), '#ffffff');
    part(body, new THREE.CylinderGeometry(0.215, 0.215, 0.02, 24), '#5b3416', 0, 0.21);
    part(body, new THREE.TorusGeometry(0.12, 0.035, 8, 20), '#ffffff', 0.29);
    const logo = emblem(0.13);
    logo.position.set(0, 0, 0.245);
    body.add(logo);
    g.userData.update = it => { body.rotation.y = it.t * 1.6; body.position.y = 0.5 + Math.sin(it.t * 2.5) * 0.08; };
  } else {
    // Testat: goldenes Siegel mit Zacken und Bändern
    body.position.y = 1.5;
    const s = new THREE.Shape();
    for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2, r = i % 2 ? 0.74 : 0.86; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    part(body, new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false }).translate(0, 0, -0.06), C.gold);
    for (const k of [-1, 1]) {
      const logo = emblem(0.56);
      logo.position.z = k * 0.07;
      logo.rotation.y = k < 0 ? Math.PI : 0;
      body.add(logo);
      part(body, new THREE.BoxGeometry(0.26, 0.95, 0.04), k < 0 ? C.indigo : C.violet, k * 0.26, -1).rotation.z = k * 0.2;
    }
    g.userData.update = it => {
      g.visible = it.t > 1.4;
      const k = Math.min(1, Math.max(0, (it.t - 1.4) * 3));
      g.scale.setScalar(k * (1.3 - k * 0.3) + 0.001);
      body.rotation.y = Math.sin(it.t * 1.2) * 0.7;
      body.position.y = 1.6 + Math.sin(it.t * 2) * 0.1;
    };
  }
  return bake(g);
}

// Kollegen in der Lobby. Kim: Hoodie und Headset, Toni: Blazer, Brille und Ordner, Mika: heller Pulli und Kaffeebecher
const LOOKS = {
  kim: { top: '#0d9488', legs: '#1e3a5f', skin: '#c98d62', hair: '#3b2314' },
  toni: { top: '#9f1239', legs: '#27272a', skin: '#f2c6a0', hair: '#a8a29e' },
  mika: { top: '#dbe2f0', legs: '#312e81', skin: '#e3ae80', hair: '#1f2540' },
};
const HIPS = 0.62, NPC_LEG = 0.51, NPC_FOOT = HIPS - NPC_LEG;
export function makeNpc(id) {
  const L = LOOKS[id], root = new THREE.Group(), kim = id === 'kim';
  const body = group(root, 0, 0, 0), hips = group(body, 0, HIPS, 0), waist = group(body, 0, 0.7, 0), chest = group(waist, 0, -0.7, 0);
  const legs = [-1, 1].map(s => {
    const l = limb(hips, s * 0.13, 0, 0, 0.27, 0.24, 0.1, 0.085, L.legs);
    part(l.end, sphere(0.11, 1, 0.6, 1.5), '#f8fafc', 0, -0.02, 0.05);
    return l;
  });
  const v = (a, b) => new THREE.Vector2(a, b);
  part(chest, new THREE.LatheGeometry([v(0, 0.56), v(0.27, 0.57), v(0.29, 0.75), v(0.31, 1.05), v(0.33, 1.2), v(0.26, 1.34), v(0.12, 1.4), v(0, 1.4)], 40).scale(1, 1, 0.68), L.top);
  const arms = [-1, 1].map(s => {
    const a = limb(chest, s * 0.36, 1.2, 0, 0.23, 0.2, 0.085, 0.075, L.top);
    part(a.end, sphere(0.085), L.skin, 0, -0.04);
    return a;
  });
  // Dienstausweis am Band
  part(chest, new THREE.BoxGeometry(0.02, 0.34, 0.01), C.indigo, -0.05, 1.13, 0.225).rotation.z = 0.2;
  part(chest, new THREE.BoxGeometry(0.02, 0.34, 0.01), C.indigo, 0.05, 1.13, 0.225).rotation.z = -0.2;
  part(chest, new THREE.BoxGeometry(0.15, 0.2, 0.02), '#ffffff', 0, 0.92, 0.24);
  part(chest, new THREE.BoxGeometry(0.09, 0.09, 0.01), C.indigoL, 0, 0.94, 0.255);

  const head = group(chest, 0, 1.62, 0);
  part(head, sphere(0.29), L.skin);
  part(head, sphere(0.04, 1, 0.9, 1), L.skin, 0, -0.045, 0.285);
  for (const s of [-1, 1]) part(head, sphere(0.062, 0.55, 1, 0.8), L.skin, s * 0.29, -0.03, -0.01);
  hair(head, 0.29, L.hair, id);
  const lids = [];
  let folder = null, cup = null;
  for (const s of [-1, 1]) {
    const eye = part(head, sphere(0.042, 1, 1.25, 0.5), '#1c1917', s * 0.1, 0.0, 0.275);
    eye.userData.keep = true;                                     // blinzeln einzeln
    lids.push(eye);
    part(head, new THREE.BoxGeometry(0.1, 0.02, 0.02), L.hair, s * 0.1, 0.1, 0.27);
  }
  part(head, new THREE.TorusGeometry(0.08, 0.012, 6, 14, Math.PI * 0.7).rotateZ(Math.PI * 1.15), '#7c2d12', 0, -0.08, 0.265).rotation.x = 0.3;
  if (kim) {
    // Dutt mit Haargummi
    const bun = sphere(0.15, 1, 1, 0.9), p = bun.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), k = 0.95 + 0.07 * Math.abs(Math.sin(Math.atan2(y, x) * 2 + Math.hypot(x, y) * 14)) ** 0.6;
      p.setXYZ(i, x * k, y * k, p.getZ(i) * k);
    }
    bun.computeVertexNormals();
    part(head, bun, L.hair, 0, 0.17, -0.38, 'silk').rotation.x = 0.4;
    part(head, new THREE.TorusGeometry(0.085, 0.028, 10, 28), L.top, 0, 0.13, -0.285).rotation.x = 0.4;
    part(head, new THREE.TorusGeometry(0.33, 0.025, 8, 24, Math.PI), '#1f2937', 0, 0.02);
    for (const s of [-1, 1]) part(head, new THREE.CylinderGeometry(0.09, 0.09, 0.07, 16).rotateZ(Math.PI / 2), '#1f2937', s * 0.31);
    part(chest, new THREE.TorusGeometry(0.17, 0.07, 8, 20).rotateX(Math.PI / 2), '#0f766e', 0, 1.37, -0.04);   // Kapuze
  } else if (id === 'mika') {
    part(chest, new THREE.TorusGeometry(0.15, 0.055, 10, 28).rotateX(Math.PI / 2), '#c3ccdf', 0, 1.38, 0);                  // Rollkragen
    const mug = group(arms[1].end, 0, -0.06, 0.1);
    part(mug, new THREE.CylinderGeometry(0.075, 0.06, 0.16, 20), '#4f46e5', 0, 0, 0, 'gloss');
    part(mug, new THREE.CylinderGeometry(0.062, 0.062, 0.01, 20), '#5b3416', 0, 0.078, 0);
    cup = mug;
  } else {
    for (const s of [-1, 1]) part(head, new THREE.TorusGeometry(0.075, 0.013, 8, 20), '#111111', s * 0.1, 0, 0.285);
    part(head, new THREE.BoxGeometry(0.06, 0.014, 0.014), '#111111', 0, 0.01, 0.295);
    folder = group(chest, 0.24, 1.0, 0.3);
    folder.rotation.set(-0.2, -0.3, 0.1);
    part(folder, new THREE.BoxGeometry(0.32, 0.42, 0.09), C.indigo);
    part(folder, new THREE.BoxGeometry(0.16, 0.1, 0.01), '#ffffff', 0, 0.08, 0.05);
  }
  const mouth = part(head, sphere(0.05, 1, 0.8, 0.45), '#6b1d14', 0, -0.135, 0.262);
  mouth.userData.keep = true;                                     // nur beim Reden zu sehen
  const mark = group(root, 0, 2.35, 0);                                               // Ausrufezeichen: hat etwas zu sagen
  part(mark, new THREE.CylinderGeometry(0.09, 0.05, 0.34, 14), C.gold, 0, 0.2);
  part(mark, sphere(0.065), C.gold, 0, -0.08);
  // Steht nie ganz still: Gewicht wandert von Bein zu Bein, der Kopf schaut zuerst, der Körper dreht nach.
  // Ab und zu eine Geste: Kim winkt, greift ans Headset und wippt zur Musik, Toni winkt, schaut auf die Uhr und liest im Ordner, Mika trinkt Kaffee.
  let home = null, turning = false, shuffle = 0, side = 1, sideT = 3, shift = 0, gaze = 0, nod = 0, talkK = 0, blink = 2, met = false;
  let act = null, actT = 0, wait = 4;
  const TIMES = { wave: 2.2, headset: 3.2, watch: 2.4, read: 3.6, sip: 2.6 };
  root.userData.update = (n, P, t, dt, news, speaking) => {
    home ??= root.rotation.y = -Math.sign(n.x) * 0.5;
    const ease = easing(dt), away = Math.hypot(P.x - n.x, P.z - n.z), near = away < 7;
    const to = turn(0, (near ? Math.atan2(P.x - n.x, P.z - n.z) : home) - root.rotation.y, 1);
    if (Math.abs(to) > (away < 3 ? 0.25 : 0.7)) turning = true;
    if (Math.abs(to) < 0.06) turning = false;
    const spin = turning ? to * ease(4) : 0;
    root.rotation.y += spin;
    shuffle += ((dt && Math.abs(spin / dt) > 0.35 ? 1 : 0) - shuffle) * ease(9);
    talkK += ((speaking ? 1 : 0) - talkK) * ease(10);

    // Gesten
    if (!near && away > 9) met = false;
    if (near && !met) { met = true; act = 'wave'; actT = 0; }
    if (act && (actT += dt) > TIMES[act]) { act = null; wait = 3 + Math.random() * 5; }
    if (!act && !speaking && (wait -= dt) < 0) { act = news && near && away > 3 ? 'wave' : kim ? 'headset' : cup ? 'sip' : Math.random() < 0.5 ? 'watch' : 'read'; actT = 0; }
    if (speaking && act !== 'wave') act = null;
    const k = act ? ramp(0, 0.35, actT) * ramp(TIMES[act], TIMES[act] - 0.4, actT) : 0, g = what => act === what ? k : 0;
    const wave = g('wave'), headset = g('headset'), watch = g('watch'), read = g('read'), sip = g('sip');

    // Standbein und Spielbein, beim Drehen kleine Schritte
    if ((sideT -= dt) < 0) { side = -side; sideT = 3.5 + Math.random() * 4; }
    shift += (side * (1 - shuffle) - shift) * ease(2.2);
    const breath = Math.sin(t * 1.9 + n.x), tilt = shift * 0.07, groove = kim && !near ? Math.sin(t * 5.86) : 0;   // 56 Schläge je Minute, wie die Musik der Lobby
    body.position.set(shift * 0.035, -0.014 - Math.abs(groove) * 0.008, 0);
    hips.rotation.z = tilt;
    legs.forEach((l, i) => {
      const s = i ? 1 : -1, free = Math.max(0, -s * shift), lift = Math.max(0, Math.sin(t * 11 + i * Math.PI)) * 0.06 * shuffle;
      const tap = groove && i ? Math.max(0, groove) * 0.3 * (1 - shuffle) : 0;
      plant(l, free * 0.07, HIPS + body.position.y + s * 0.13 * tilt - NPC_FOOT - lift, tap, 0.27, 0.24);
      l.top.rotation.z = -tilt - (body.position.x - s * free * 0.02) / NPC_LEG;
    });
    waist.rotation.set(breath * 0.012 + read * 0.05 + talkK * 0.03, Math.sin(t * 0.5 + n.x) * 0.04 + talkK * Math.sin(t * 2.3) * 0.06, -tilt * 1.1 + groove * 0.02);
    waist.position.y = 0.7 + breath * 0.004;

    // Kopf
    const idle = Math.sin(t * 0.37 + n.x) * Math.sin(t * 0.23) * 0.5, busy = Math.max(watch, read);
    gaze += ((near ? Math.max(-1.1, Math.min(1.1, to)) : idle) * (1 - busy) + (read * 0.3 - watch * 0.3) - gaze) * ease(6);
    nod += (busy * 0.42 - sip * 0.16 + groove * 0.07 + talkK * Math.sin(t * 5.3) * 0.06 - nod) * ease(12);
    head.rotation.set(nod, gaze - waist.rotation.y, (headset ? 0.12 * headset : 0) - wave * 0.08 + tilt * 0.6);
    blink -= dt;
    if (blink < -0.12) blink = 1.8 + Math.random() * 3.5;
    for (const l of lids) l.scale.y = blink < 0 ? 0.12 : 1;
    mouth.visible = talkK > 0.05;
    mouth.scale.y = talkK * (0.25 + 0.75 * Math.abs(Math.sin(t * 9.1) * Math.sin(t * 5.7 + 1)));

    // Arme. Redet jemand, reden die Hände mit
    const say = talkK * (0.75 + 0.25 * Math.sin(t * 2.1)), poses = [
      [0.05 + breath * 0.03, 0.22 + breath * 0.04, 0.1],
      kim ? [-0.03 - breath * 0.03, 0.18, 0.1] : cup ? [0.3 + breath * 0.02, 1.5 + breath * 0.02, -0.05] : [0.5 + breath * 0.02 - read * 0.05, 1.7 + breath * 0.02 + read * 0.25, 0],
    ];
    const reach = (i, k, a, b, out) => { poses[i] = [mix(poses[i][0], a, k), mix(poses[i][1], b, k), mix(poses[i][2], out, k)]; };
    reach(0, say, 0.35 + Math.sin(t * 3.7) * 0.15, 1.45 + Math.sin(t * 4.9) * 0.3, 0.28);
    if (kim) reach(1, say * 0.8, 0.25 + Math.sin(t * 3.1 + 2) * 0.15, 1.3 + Math.sin(t * 4.3 + 1) * 0.3, 0.25);
    reach(0, wave, 2.5, 2.9, 0.5 + Math.sin(t * 11) * 0.22);
    reach(0, headset, 2.15, 3.5, 0.24);
    reach(0, watch, 0.75, 1.75, -0.35);
    reach(1, sip, 1.25, 2.55, -0.55);
    if (cup) cup.rotation.x = 1.5 - sip * 0.75;                     // bleibt in der Hand aufrecht
    arms.forEach((a, i) => { a.pose(poses[i][0], poses[i][1]); a.top.rotation.z = (i ? 1 : -1) * poses[i][2]; });
    if (folder) { folder.position.y = 1 + read * 0.06 + breath * 0.004; folder.rotation.x = -0.2 - read * 0.45; }

    mark.visible = news;
    mark.position.y = 2.35 + Math.abs(Math.sin(t * 3)) * 0.18;
    mark.rotation.y = t * 2;
  };
  return bake(root);
}

// Schild über einer Tür
export function makeSign(text) {
  const w = 0.9 + text.length * 0.26;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, 0.8), canvasMat(Math.round(w * 128), 102, c => {
    const W = c.canvas.width;
    c.fillStyle = C.indigoDD; c.fillRect(0, 0, W, 102);
    c.strokeStyle = C.indigoL; c.lineWidth = 5; c.strokeRect(5, 5, W - 10, 92);
    c.fillStyle = '#ffffff'; c.font = '800 52px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(text, W / 2, 54);
  }));
}

export function makeCheck() {
  const g = new THREE.Group();
  const s = new THREE.Shape([[-0.24, 0.02], [-0.14, 0.12], [-0.05, 0.02], [0.17, 0.25], [0.27, 0.15], [-0.05, -0.19]].map(p => new THREE.Vector2(...p)));
  part(g, new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: false }).translate(0, 0, -0.035), C.green);
  return g;
}

// Winkel auf dem kürzeren Weg annähern
export function turn(from, to, k) {
  const d = ((to - from) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
  return from + d * k;
}
