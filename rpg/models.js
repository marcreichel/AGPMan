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
function legTo(z, h) {
  const d = Math.min(THIGH + SHIN - 0.001, Math.max(0.12, Math.hypot(z, h))), to = Math.atan2(z, h);
  return [to + Math.acos((THIGH ** 2 + d * d - SHIN ** 2) / (2 * THIGH * d)), to - Math.acos((SHIN ** 2 + d * d - THIGH ** 2) / (2 * SHIN * d))];
}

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
  const mix = (a, b, k) => a + (b - a) * k;
  root.userData.update = (P, t, dt) => {
    const speed = Math.min(1, Math.hypot(P.vx, P.vz) / 8.4), air = !P.onGround, ease = k => 1 - Math.exp(-dt * k);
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
  const root = new THREE.Group();
  const legs = [-1, 1].map(s => {
    const l = limb(root, s * 0.13, 0.46, 0, 0.18, 0.18, 0.085, 0.075, '#334155');
    part(l.end, sphere(0.1, 1, 0.6, 1.5), '#111827', 0, -0.02, 0.05);
    return l;
  });
  part(root, new THREE.CylinderGeometry(0.27, 0.33, 0.62, 20).scale(1, 1, 0.72), '#64748b', 0, 0.76);
  part(root, new THREE.ConeGeometry(0.13, 0.3, 3).rotateX(Math.PI).rotateY(Math.PI).scale(1, 1, 0.3), '#ffffff', 0, 0.93, 0.2);
  part(root, new THREE.OctahedronGeometry(0.07).scale(0.7, 2.6, 0.5), '#dc2626', 0, 0.84, 0.25);
  const arms = [-1, 1].map(s => {
    const a = limb(root, s * 0.33, 0.98, 0, 0.17, 0.16, 0.075, 0.065, '#64748b');
    part(a.end, sphere(0.085), '#e8b892', 0, -0.03);
    return a;
  });
  // Klemmbrett in der linken Hand
  const board = group(root, 0.27, 0.78, 0.36);
  board.rotation.set(-0.35, -0.25, 0);
  part(board, new THREE.BoxGeometry(0.36, 0.46, 0.03), '#92400e');
  part(board, new THREE.BoxGeometry(0.29, 0.36, 0.02), '#ffffff', 0, -0.02, 0.02);
  part(board, new THREE.BoxGeometry(0.14, 0.06, 0.05), '#94a3b8', 0, 0.21, 0.02);
  redCross(board, 0.2, 0.035);

  const head = group(root, 0, 1.3, 0);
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

  root.userData.update = e => {
    root.rotation.y = turn(root.rotation.y, e.dir, 0.15);
    const still = e.pauseT > 0 || e.windT > 0, l = still ? 0 : Math.sin(e.t * 8) * 0.5;
    legs[0].pose(l, l); legs[1].pose(-l, -l);
    // Wurf: Er lehnt sich zurück und hebt den Arm, dann schnellt alles nach vorn
    const up = e.windT > 0 ? ramp(0, 0.6, 1 - e.windT / 0.45) : 0, out = e.pauseT > 0 ? ramp(0, 0.3, 1 - e.pauseT / 0.35) : 0;
    root.rotation.x = -up * 0.22 + (e.pauseT > 0 ? 0.28 * (1 - out) : 0);
    if (still) arms[0].pose(e.windT > 0 ? up * 3 : 1.2 - out, e.windT > 0 ? up * 3.5 : 1.3 - out); else arms[0].pose(-l * 0.8, -l * 0.8 + 0.3);
    arms[1].pose(0.55, 1.5);
    hat.visible = e.hp === e.maxHp;                            // der erste Treffer kostet den Hut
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
const MAKERS = { bug: makeBug, vuln: makeVuln, incident: () => makeFire(1), finding: makeFinding, checklist: makeChecklist, boss: makeBoss };
export const makeEnemy = kind => bake(MAKERS[kind]());

export function makeEnemyShot(kind) {
  const g = new THREE.Group();
  if (kind === 'paper') {
    part(g, new THREE.BoxGeometry(0.4, 0.5, 0.03), '#ffffff');
    redCross(g, 0.26, 0.022);
    redCross(g, 0.26, -0.022);
    g.userData.update = q => g.rotation.set(q.t * 7, q.t * 4, 0);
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

// Kollegen in der Lobby. Kim: Hoodie und Headset, Toni: Blazer, Brille und Ordner
const LOOKS = {
  kim: { top: '#0d9488', legs: '#1e3a5f', skin: '#c98d62', hair: '#3b2314' },
  toni: { top: '#9f1239', legs: '#27272a', skin: '#f2c6a0', hair: '#a8a29e' },
};
export function makeNpc(id) {
  const L = LOOKS[id], root = new THREE.Group();
  for (const s of [-1, 1]) {
    const l = limb(root, s * 0.13, 0.62, 0, 0.27, 0.24, 0.1, 0.085, L.legs);
    part(l.end, sphere(0.11, 1, 0.6, 1.5), '#f8fafc', 0, -0.02, 0.05);
  }
  const v = (a, b) => new THREE.Vector2(a, b);
  part(root, new THREE.LatheGeometry([v(0, 0.56), v(0.27, 0.57), v(0.29, 0.75), v(0.31, 1.05), v(0.33, 1.2), v(0.26, 1.34), v(0.12, 1.4), v(0, 1.4)], 40).scale(1, 1, 0.68), L.top);
  const arms = [-1, 1].map(s => {
    const a = limb(root, s * 0.36, 1.2, 0, 0.23, 0.2, 0.085, 0.075, L.top);
    part(a.end, sphere(0.085), L.skin, 0, -0.04);
    return a;
  });
  // Dienstausweis am Band
  part(root, new THREE.BoxGeometry(0.02, 0.34, 0.01), C.indigo, -0.05, 1.13, 0.225).rotation.z = 0.2;
  part(root, new THREE.BoxGeometry(0.02, 0.34, 0.01), C.indigo, 0.05, 1.13, 0.225).rotation.z = -0.2;
  part(root, new THREE.BoxGeometry(0.15, 0.2, 0.02), '#ffffff', 0, 0.92, 0.24);
  part(root, new THREE.BoxGeometry(0.09, 0.09, 0.01), C.indigoL, 0, 0.94, 0.255);

  const head = group(root, 0, 1.62, 0);
  part(head, sphere(0.29), L.skin);
  part(head, sphere(0.04, 1, 0.9, 1), L.skin, 0, -0.045, 0.285);
  for (const s of [-1, 1]) part(head, sphere(0.062, 0.55, 1, 0.8), L.skin, s * 0.29, -0.03, -0.01);
  hair(head, 0.29, L.hair, id);
  for (const s of [-1, 1]) {
    part(head, sphere(0.042, 1, 1.25, 0.5), '#1c1917', s * 0.1, 0.0, 0.275);
    part(head, new THREE.BoxGeometry(0.1, 0.02, 0.02), L.hair, s * 0.1, 0.1, 0.27);
  }
  part(head, new THREE.TorusGeometry(0.08, 0.012, 6, 14, Math.PI * 0.7).rotateZ(Math.PI * 1.15), '#7c2d12', 0, -0.08, 0.265).rotation.x = 0.3;
  if (id === 'kim') {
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
    part(root, new THREE.TorusGeometry(0.17, 0.07, 8, 20).rotateX(Math.PI / 2), '#0f766e', 0, 1.37, -0.04);   // Kapuze
  } else {
    for (const s of [-1, 1]) part(head, new THREE.TorusGeometry(0.075, 0.013, 8, 20), '#111111', s * 0.1, 0, 0.285);
    part(head, new THREE.BoxGeometry(0.06, 0.014, 0.014), '#111111', 0, 0.01, 0.295);
    const folder = group(root, 0.24, 1.0, 0.3);
    folder.rotation.set(-0.2, -0.3, 0.1);
    part(folder, new THREE.BoxGeometry(0.32, 0.42, 0.09), C.indigo);
    part(folder, new THREE.BoxGeometry(0.16, 0.1, 0.01), '#ffffff', 0, 0.08, 0.05);
  }
  const mark = group(root, 0, 2.35, 0);                                               // Ausrufezeichen: hat etwas zu sagen
  part(mark, new THREE.CylinderGeometry(0.09, 0.05, 0.34, 14), C.gold, 0, 0.2);
  part(mark, sphere(0.065), C.gold, 0, -0.08);
  root.userData.update = (n, P, t, news) => {
    const near = Math.hypot(P.x - n.x, P.z - n.z) < 6;
    root.rotation.y = turn(root.rotation.y, near ? Math.atan2(P.x - n.x, P.z - n.z) : -Math.sign(n.x) * 0.5, 0.06);
    const b = Math.sin(t * 2 + n.x);
    root.scale.y = 1 + b * 0.008;
    arms[0].pose(0.05 + b * 0.04, 0.2 + b * 0.05);
    if (id === 'toni') arms[1].pose(0.5, 1.7); else arms[1].pose(-0.05 - b * 0.04, 0.15);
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
