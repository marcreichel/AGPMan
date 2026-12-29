// Figuren aus einfachen Körpern, Farben und Maße nach den 2D-Zeichnungen in agpman.js (1 px = 4 cm).
// Alle Modelle schauen nach +z, der Ursprung liegt zwischen den Füßen.
import * as THREE from './vendor/three.module.js';

export const C = {
  indigo: '#4f46e5', indigoD: '#312e81', indigoDD: '#1e1b4b', indigoL: '#a5b4fc', indigoLL: '#e0e7ff',
  violet: '#7c3aed', gold: '#facc15', green: '#22c55e', skin: '#f2c6a0', outline: '#12102e',
};
const outlineMat = new THREE.MeshBasicMaterial({ color: C.outline, side: THREE.BackSide });
const mats = {};
export const mat = color => mats[color] ??= newMat(color);
function newMat(color) {
  const m = new THREE.MeshToonMaterial({ color });
  flatMats.add(m);
  return m;
}

// Fasst alle starren Teile einer Gelenkgruppe zu zwei Meshes zusammen, eins für die Farben und eins für den Umriss.
// Sonst wären es über 700 Zeichenaufrufe im Testraum. Teile, die sich einzeln bewegen, tragen userData.keep.
const bakedMat = new THREE.MeshToonMaterial({ vertexColors: true });
const flatMats = new Set([outlineMat]);
function merge(list, material) {
  const pos = [], nor = [], col = [], idx = [], v = new THREE.Vector3(), n3 = new THREE.Matrix3();
  for (const [mesh, m] of list) {
    const { position: p, normal: n } = mesh.geometry.attributes, first = pos.length / 3, c = mesh.material.color;
    n3.getNormalMatrix(m);
    for (let i = 0; i < p.count; i++) {
      pos.push(...v.fromBufferAttribute(p, i).applyMatrix4(m));
      nor.push(...v.fromBufferAttribute(n, i).applyMatrix3(n3).normalize());
      col.push(c.r, c.g, c.b);
    }
    const ix = mesh.geometry.index;
    for (let i = 0; i < (ix ? ix.count : p.count); i++) idx.push(first + (ix ? ix.getX(i) : i));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return new THREE.Mesh(g, material);
}
// deep: auch Untergruppen einschmelzen, für Möbel, an denen sich nichts bewegt
export function bake(root, deep = false) {
  const groups = [];
  if (deep) groups.push(root); else root.traverse(o => { if (!o.isMesh) groups.push(o); });
  for (const g of groups) {
    const body = [], line = [], fixed = c => c.isMesh && !c.userData.keep && flatMats.has(c.material);
    (function collect(o, m) {
      for (const c of o.children) {
        if (!fixed(c) && !(deep && !c.isMesh)) continue;
        c.updateMatrix();
        const at = m.clone().multiply(c.matrix);
        if (c.isMesh) (c.material === outlineMat ? line : body).push([c, at]);
        collect(c, at);
      }
    })(g, new THREE.Matrix4());
    for (const [c] of body.concat(line)) c.removeFromParent();
    if (body.length) { const b = merge(body, bakedMat); b.castShadow = true; g.add(b); }
    if (line.length) g.add(merge(line, outlineMat));
  }
  return root;
}

// Mesh mit dunklem Umriss: dieselbe Form, entlang der Normalen aufgeblasen und von innen gezeichnet
export function part(parent, geo, color, x = 0, y = 0, z = 0, outline = 0.018) {
  const m = new THREE.Mesh(geo, mat(color));
  m.position.set(x, y, z);
  m.castShadow = true;
  if (outline) {
    const g = geo.clone(), p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * outline, p.getY(i) + n.getY(i) * outline, p.getZ(i) + n.getZ(i) * outline);
    m.add(new THREE.Mesh(g, outlineMat));
  }
  parent.add(m);
  return m;
}
export const sphere = (r, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, 20, 14).scale(sx, sy, sz);
export const group = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };

// Arm oder Bein: zwei Segmente mit Gelenk, hängt vom Ursprung nach unten
function limb(parent, x, y, z, l1, l2, r1, r2, color) {
  const a = group(parent, x, y, z);
  part(a, new THREE.CapsuleGeometry(r1, l1, 4, 12).translate(0, -l1 / 2, 0), color);
  const b = group(a, 0, -l1, 0);
  part(b, new THREE.CapsuleGeometry(r2, l2, 4, 12).translate(0, -l2 / 2, 0), color);
  const end = group(b, 0, -l2, 0);
  // Winkel wie im Original: von der Senkrechten, positiv = nach vorn, beide absolut
  return { end, pose(a1, a2) { a.rotation.x = -a1; b.rotation.x = a1 - a2; } };
}

export function canvasMat(w, h, paint) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  paint(cv.getContext('2d'));
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return new THREE.MeshBasicMaterial({ map: t });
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
    part(parent, sphere(r, 1, 1.15, 0.6), '#ffffff', s * gap, y, z, 0.01);
    part(parent, sphere(r * 0.5, 1, 1.15, 0.6), '#111111', s * gap * 0.85, y - r * 0.1, z + r * 0.45, 0);
    part(parent, new THREE.BoxGeometry(r * 2.1, r * 0.45, r * 0.5), '#111111', s * gap, y + r * 1.15, z + r * 0.25, 0).rotation.z = s * 0.4;
  }
}

export function makeHero() {
  const root = new THREE.Group();
  const legs = [-1, 1].map(s => {
    const l = limb(root, s * 0.15, 0.56, 0, 0.25, 0.22, 0.105, 0.09, '#4338ca');
    part(l.end, new THREE.CylinderGeometry(0.125, 0.115, 0.14, 16), C.indigoLL, 0, 0.05, 0);
    part(l.end, sphere(0.13, 1, 0.62, 1.5), C.indigoLL, 0, -0.03, 0.07);
    return l;
  });
  const arms = [-1, 1].map(s => {
    const a = limb(root, s * 0.43, 1.28, 0, 0.24, 0.22, 0.09, 0.08, '#4338ca');
    part(a.end, sphere(0.115), '#ffffff', 0, -0.05, 0);
    part(a.end, sphere(0.05), '#ffffff', -s * 0.09, -0.03, 0.05, 0.01);   // Daumen
    return a;
  });

  const v = (r, y) => new THREE.Vector2(r, y);
  part(root, new THREE.LatheGeometry([v(0, 0.5), v(0.25, 0.51), v(0.29, 0.62), v(0.32, 0.8), v(0.38, 1.05), v(0.42, 1.24), v(0.38, 1.38), v(0.24, 1.47), v(0, 1.5)], 28).scale(1, 1, 0.66), C.indigo);
  part(root, new THREE.CylinderGeometry(0.3, 0.24, 0.16, 24).scale(1, 1, 0.72), '#5b21b6', 0, 0.54, 0);
  part(root, new THREE.CylinderGeometry(0.31, 0.31, 0.1, 24).scale(1, 1, 0.72), C.indigoLL, 0, 0.66, 0);
  part(root, new THREE.BoxGeometry(0.19, 0.17, 0.06), C.gold, 0, 0.66, 0.23);
  const logo = emblem(0.2);
  logo.position.set(0, 1.12, 0.312);
  root.add(logo);

  const head = group(root, 0, 1.76, 0);
  part(head, sphere(0.34), C.skin);
  part(head, new THREE.SphereGeometry(0.365, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.46), C.indigoDD, 0, 0.04, -0.03).rotation.x = -0.16;
  const tuft = part(head, new THREE.ConeGeometry(0.1, 0.28, 12), C.indigoDD, 0, 0.38, 0.12, 0.012);
  tuft.rotation.x = 1.1;
  part(head, new THREE.CylinderGeometry(0.352, 0.352, 0.2, 28, 1, true), C.indigo, 0, 0.02, 0, 0);
  for (const s of [-1, 1]) {
    const tail = part(head, new THREE.BoxGeometry(0.06, 0.13, 0.26), C.indigo, s * 0.07, 0.0, -0.42, 0.01);
    tail.rotation.set(0.35, s * 0.3, 0);
  }
  const lids = [-1, 1].map(s => part(head, sphere(0.078, 1, 0.95, 0.5), '#ffffff', s * 0.125, 0.02, 0.325, 0.008));
  for (const l of lids) l.userData.keep = true;   // blinzeln einzeln
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.014, 6, 16, Math.PI * 0.7), mat('#7c2d12'));
  smile.position.set(0, -0.12, 0.31); smile.rotation.set(0.35, 0, Math.PI * 1.15);
  head.add(smile);

  const capeGeo = new THREE.PlaneGeometry(1, 1, 6, 8);
  const cape = new THREE.Mesh(capeGeo, new THREE.MeshToonMaterial({ color: C.violet, side: THREE.DoubleSide }));
  cape.position.set(0, 1.4, -0.31);
  cape.castShadow = true;
  cape.frustumCulled = false;
  root.add(cape);
  const rest = capeGeo.attributes.position.array.slice();

  let blink = 3;
  root.userData.update = (P, t, dt) => {
    const speed = Math.min(1, Math.hypot(P.vx, P.vz) / 8.4), air = !P.onGround, moving = speed > 0.08 && !air;
    legs.forEach((l, i) => {
      if (air) l.pose(...(i ? [0.6, 0.1] : [-0.3, -0.7]));
      else if (!moving) l.pose(0, 0);
      else {
        const ph = P.run + i * Math.PI, th = Math.sin(ph) * 0.75;
        l.pose(th, th - Math.max(0, Math.cos(ph)) * 1.1);
      }
    });
    const sw = moving ? Math.sin(P.run) * 0.85 : 0;
    arms.forEach((a, i) => {
      if (i === 0 && P.shootT > 0) a.pose(1.45, 1.6);
      else if (air) a.pose(i ? 0.9 : -0.6, i ? 1.6 : -0.1);
      else a.pose((i ? -sw : sw) + 0.05, (i ? -sw : sw) + 0.45);
    });
    // Umhang: weht mit dem Tempo nach hinten, im Fall nach oben
    const p = capeGeo.attributes.position, back = 0.12 + speed * 0.75, up = air ? Math.max(-0.3, Math.min(0.9, -P.vy * 0.04)) : 0;
    for (let i = 0; i < p.count; i++) {
      const k = 0.5 - rest[i * 3 + 1], wave = Math.sin(t * 9 - k * 4 + rest[i * 3] * 2) * (0.03 + speed * 0.06) * k;
      p.setXYZ(i, rest[i * 3] * (0.62 + k * 0.34), -k * (1.12 - speed * 0.25) + k * k * up, -(k * back + wave) - Math.abs(up) * k * 0.3);
    }
    p.needsUpdate = true;
    capeGeo.computeVertexNormals();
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
  part(body, new THREE.SphereGeometry(0.5, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.05, 1.1), '#dc2626', 0, 0.24, -0.1);
  part(body, sphere(0.48, 1, 0.25, 1.08), '#0c0a09', 0, 0.24, -0.1, 0);
  part(body, new THREE.TorusGeometry(0.52, 0.018, 6, 28, Math.PI).rotateY(Math.PI / 2).scale(1, 1.02, 1.06), '#0c0a09', 0, 0.24, -0.1, 0);   // Naht der Flügel
  // Punkte liegen flach auf der Kuppel
  for (const [a, e, r] of [[0.7, 0.55, 0.11], [2.3, 0.5, 0.12], [1.5, 0.85, 0.09], [1.45, 0.2, 0.1]]) for (const s of [-1, 1]) {
    const n = new THREE.Vector3(Math.sin(a) * Math.cos(e) * s, Math.sin(e), Math.cos(a) * Math.cos(e));
    const dot = part(body, sphere(r, 1, 1, 0.18), '#0c0a09', n.x * 0.5, 0.24 + n.y * 0.525, -0.1 + n.z * 0.55, 0);
    dot.lookAt(dot.position.clone().add(n));
  }
  part(body, sphere(0.3, 1.1, 0.95, 0.8), '#18181b', 0, 0.36, 0.42);
  for (const s of [-1, 1]) {
    const f = part(body, new THREE.CylinderGeometry(0.014, 0.014, 0.3, 6).translate(0, 0.15, 0), '#0c0a09', s * 0.12, 0.58, 0.5, 0);
    f.rotation.set(0.6, 0, -s * 0.5);
    part(f, sphere(0.04), '#0c0a09', 0, 0.3, 0, 0);
  }
  eyes(body, 0.42, 0.63, 0.13, 0.11);
  const legs = [];
  for (const s of [-1, 1]) for (let i = -1; i <= 1; i++) {
    const l = group(root, s * 0.38, 0.24, i * 0.28 - 0.05);
    part(l, new THREE.CylinderGeometry(0.035, 0.025, 0.34, 8).translate(0, -0.14, 0), '#0c0a09', 0, 0, 0, 0).rotation.z = s * 0.7;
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
  part(root, new THREE.ExtrudeGeometry(s, { depth: 0.26, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }).translate(0, 0, -0.13), '#f97316', 0, 0.34, 0);
  const shackle = group(root, -0.24, 0.66, 0);                       // offener Bügel, am linken Schenkel aufgeschwenkt
  shackle.rotation.y = -0.5;
  part(shackle, new THREE.TorusGeometry(0.24, 0.06, 10, 20, Math.PI), '#94a3b8', 0.24, 0.14, 0);
  part(shackle, new THREE.CylinderGeometry(0.06, 0.06, 0.2, 12), '#94a3b8', 0, 0.06, 0);
  for (const [x, y, rz] of [[0.2, 0.54, 0.5], [0.2, 0.38, -0.6], [0.2, 0.2, 0.45]]) {   // Riss
    part(root, new THREE.BoxGeometry(0.035, 0.22, 0.02), '#431407', x, y, 0.165, 0).rotation.z = rz;
  }
  eyes(root, 0.36, 0.17, 0.15, 0.12);
  const wingMat = new THREE.MeshToonMaterial({ color: '#ffedd5', transparent: true, opacity: 0.75, side: THREE.DoubleSide });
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
const FIRE = ['#fff7c2', '#fde047', '#fb923c', '#ea580c', '#b91c1c'].map(c => new THREE.Color(c));
const fireMat = new THREE.MeshBasicMaterial({ vertexColors: true });
function flame(parent, r, h, x = 0, z = 0) {
  const pts = [[0, 0], [0.55, 0.02], [0.88, 0.12], [1, 0.27], [0.9, 0.44], [0.66, 0.62], [0.38, 0.79], [0.16, 0.92], [0, 1]];
  const geo = new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a * r, b * h)), 18);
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
  part(face, sphere(0.09 * size, 1.2, 0.7, 0.4), '#7f1d1d', 0, 0.25 * size, 0.5 * size, 0);
  root.userData.update = (e, P) => {
    root.rotation.y = turn(root.rotation.y, Math.atan2(P.x - e.x, P.z - e.z), 0.12);
    for (const f of flames) f(e.t);
    // duckt sich vor dem Sprung und streckt sich im Flug
    const crouch = e.kind === 'boss' && e.onGround ? Math.max(0, 1 - e.jumpT / 0.4) * 0.35 : 0;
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
    c.fillStyle = '#ffffff'; c.font = '900 54px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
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
  part(root, new THREE.CylinderGeometry(0.27, 0.33, 0.62, 20).scale(1, 1, 0.72), '#64748b', 0, 0.76, 0);
  part(root, new THREE.ConeGeometry(0.13, 0.3, 3).rotateX(Math.PI).rotateY(Math.PI).scale(1, 1, 0.3), '#ffffff', 0, 0.93, 0.2, 0);
  part(root, new THREE.OctahedronGeometry(0.07).scale(0.7, 2.6, 0.5), '#dc2626', 0, 0.84, 0.25, 0.008);
  const arms = [-1, 1].map(s => {
    const a = limb(root, s * 0.33, 0.98, 0, 0.17, 0.16, 0.075, 0.065, '#64748b');
    part(a.end, sphere(0.085), '#e8b892', 0, -0.03, 0);
    return a;
  });
  // Klemmbrett in der linken Hand
  const board = group(root, 0.27, 0.78, 0.36);
  board.rotation.set(-0.35, -0.25, 0);
  part(board, new THREE.BoxGeometry(0.36, 0.46, 0.03), '#92400e');
  part(board, new THREE.BoxGeometry(0.29, 0.36, 0.02), '#ffffff', 0, -0.02, 0.02, 0);
  part(board, new THREE.BoxGeometry(0.14, 0.06, 0.05), '#94a3b8', 0, 0.21, 0.02, 0.008);
  redCross(board, 0.2, 0.035);

  const head = group(root, 0, 1.3, 0);
  part(head, sphere(0.25), '#e8b892');
  part(head, new THREE.SphereGeometry(0.265, 20, 8, 0, Math.PI * 2, 0, Math.PI * 0.45), '#57534e', 0, 0.02, -0.03).rotation.x = -0.3;
  for (const s of [-1, 1]) {
    part(head, new THREE.TorusGeometry(0.085, 0.014, 8, 20), '#111111', s * 0.1, 0.02, 0.24, 0);
    part(head, sphere(0.035, 1, 1, 0.5), '#111111', s * 0.095, 0.015, 0.24, 0);
    part(head, new THREE.BoxGeometry(0.13, 0.025, 0.03), '#44403c', s * 0.1, 0.135, 0.22, 0).rotation.z = s * 0.35;
  }
  part(head, new THREE.BoxGeometry(0.14, 0.018, 0.02), '#7f1d1d', 0, -0.12, 0.225, 0).rotation.z = 0.12;
  const hat = group(head, 0, 0.17, -0.01);
  part(hat, new THREE.CylinderGeometry(0.34, 0.34, 0.035, 24), '#1f2937');
  part(hat, new THREE.CylinderGeometry(0.2, 0.22, 0.24, 24), '#1f2937', 0, 0.13, 0);
  part(hat, new THREE.CylinderGeometry(0.224, 0.226, 0.05, 24), '#7f1d1d', 0, 0.045, 0, 0);

  root.userData.update = e => {
    root.rotation.y = turn(root.rotation.y, e.dir, 0.15);
    const l = e.pauseT > 0 ? 0 : Math.sin(e.t * 8) * 0.5;
    legs[0].pose(l, l); legs[1].pose(-l, -l);
    const wind = e.pauseT > 0 ? 1 - e.pauseT / 0.5 : 0;       // Wurf: Arm schnellt von oben nach unten
    if (e.pauseT > 0) arms[0].pose(2.6 - wind * 2, 2.8 - wind * 2); else arms[0].pose(-l * 0.8, -l * 0.8 + 0.3);
    arms[1].pose(0.55, 1.5);
    hat.visible = e.hp === e.maxHp;                            // der erste Treffer kostet den Hut
  };
  return root;
}
function redCross(parent, size, z) {
  for (const s of [-1, 1]) part(parent, new THREE.BoxGeometry(size * 1.2, size * 0.14, 0.012), '#dc2626', 0, -0.02, z, 0).rotation.z = s * 0.8;
}

function makeChecklist() {
  const root = new THREE.Group(), body = group(root, 0, 0.12, 0);
  for (const s of [-1, 1]) part(root, sphere(0.13, 1, 0.7, 1.4), '#1f2937', s * 0.28, 0.08, 0.04);
  part(body, new THREE.BoxGeometry(1.2, 1.28, 0.16), '#b45309', 0, 0.64, 0, 0.025);
  part(body, new THREE.BoxGeometry(0.98, 1.06, 0.03), '#f8fafc', 0, 0.6, 0.09, 0);
  part(body, new THREE.BoxGeometry(0.48, 0.2, 0.12), '#94a3b8', 0, 1.27, 0.06, 0.018);
  const checks = [0, 1, 2].map(i => {
    const y = 0.68 - i * 0.22;
    part(body, new THREE.BoxGeometry(0.17, 0.17, 0.02), '#475569', -0.32, y, 0.105, 0);
    part(body, new THREE.BoxGeometry(0.12, 0.12, 0.022), '#ffffff', -0.32, y, 0.107, 0);
    part(body, new THREE.BoxGeometry(0.48, 0.065, 0.02), '#cbd5e1', 0.12, y, 0.105, 0);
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
    part(g, new THREE.BoxGeometry(0.4, 0.5, 0.03), '#ffffff', 0, 0, 0, 0.025);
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
    part(body, new THREE.CylinderGeometry(0.27, 0.27, 0.07, 24).rotateX(Math.PI / 2), C.gold);
    part(body, new THREE.TorusGeometry(0.25, 0.028, 6, 24), '#ca8a04', 0, 0, 0, 0);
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
    part(body, new THREE.BoxGeometry(0.26, 0.17, 0.09), '#cbd5e1', 0.03, 0.17, 0, 0);
    part(body, new THREE.BoxGeometry(0.06, 0.11, 0.1), C.indigoDD, 0.08, 0.17, 0, 0);
    part(body, new THREE.BoxGeometry(0.36, 0.22, 0.085), '#f8fafc', 0, -0.12, 0, 0);
    for (const y of [-0.08, -0.14]) part(body, new THREE.BoxGeometry(0.26, 0.02, 0.09), C.indigoL, 0, y, 0, 0);
    g.userData.update = it => { body.rotation.y = Math.sin(it.t * 1.5) * 0.9; body.position.y = 0.5 + Math.sin(it.t * 2) * 0.08; };
  } else if (kind === 'coffee') {
    part(body, new THREE.CylinderGeometry(0.25, 0.21, 0.42, 24), '#ffffff');
    part(body, new THREE.CylinderGeometry(0.215, 0.215, 0.02, 24), '#5b3416', 0, 0.21, 0, 0);
    part(body, new THREE.TorusGeometry(0.12, 0.035, 8, 20), '#ffffff', 0.29, 0, 0);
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
      part(body, new THREE.BoxGeometry(0.26, 0.95, 0.04), k < 0 ? C.indigo : C.violet, k * 0.26, -1, -0.0, 0.015).rotation.z = k * 0.2;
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
  part(root, new THREE.LatheGeometry([v(0, 0.56), v(0.27, 0.57), v(0.29, 0.75), v(0.31, 1.05), v(0.33, 1.2), v(0.26, 1.34), v(0.12, 1.4), v(0, 1.4)], 24).scale(1, 1, 0.68), L.top);
  const arms = [-1, 1].map(s => {
    const a = limb(root, s * 0.36, 1.2, 0, 0.23, 0.2, 0.085, 0.075, L.top);
    part(a.end, sphere(0.085), L.skin, 0, -0.04, 0);
    return a;
  });
  // Dienstausweis am Band
  part(root, new THREE.BoxGeometry(0.02, 0.34, 0.01), C.indigo, -0.05, 1.13, 0.225, 0).rotation.z = 0.2;
  part(root, new THREE.BoxGeometry(0.02, 0.34, 0.01), C.indigo, 0.05, 1.13, 0.225, 0).rotation.z = -0.2;
  part(root, new THREE.BoxGeometry(0.15, 0.2, 0.02), '#ffffff', 0, 0.92, 0.24, 0.01);
  part(root, new THREE.BoxGeometry(0.09, 0.09, 0.01), C.indigoL, 0, 0.94, 0.255, 0);

  const head = group(root, 0, 1.62, 0);
  part(head, sphere(0.29), L.skin);
  part(head, new THREE.SphereGeometry(0.312, 22, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), L.hair, 0, 0.03, -0.04).rotation.x = -0.4;
  for (const s of [-1, 1]) {
    part(head, sphere(0.042, 1, 1.25, 0.5), '#1c1917', s * 0.1, 0.0, 0.275, 0);
    part(head, new THREE.BoxGeometry(0.1, 0.02, 0.02), L.hair, s * 0.1, 0.1, 0.27, 0);
  }
  part(head, new THREE.TorusGeometry(0.08, 0.012, 6, 14, Math.PI * 0.7).rotateZ(Math.PI * 1.15), '#7c2d12', 0, -0.08, 0.265, 0).rotation.x = 0.3;
  if (id === 'kim') {
    part(head, sphere(0.2), L.hair, 0, 0.12, -0.3);                                   // Zopf
    part(head, new THREE.TorusGeometry(0.33, 0.025, 8, 24, Math.PI), '#1f2937', 0, 0.02, 0, 0.01);
    for (const s of [-1, 1]) part(head, new THREE.CylinderGeometry(0.09, 0.09, 0.07, 16).rotateZ(Math.PI / 2), '#1f2937', s * 0.31, 0, 0);
    part(root, new THREE.TorusGeometry(0.17, 0.07, 8, 20).rotateX(Math.PI / 2), '#0f766e', 0, 1.37, -0.04);   // Kapuze
  } else {
    for (const s of [-1, 1]) part(head, new THREE.TorusGeometry(0.075, 0.013, 8, 20), '#111111', s * 0.1, 0, 0.285, 0);
    part(head, new THREE.BoxGeometry(0.06, 0.014, 0.014), '#111111', 0, 0.01, 0.295, 0);
    const folder = group(root, 0.24, 1.0, 0.3);
    folder.rotation.set(-0.2, -0.3, 0.1);
    part(folder, new THREE.BoxGeometry(0.32, 0.42, 0.09), C.indigo);
    part(folder, new THREE.BoxGeometry(0.16, 0.1, 0.01), '#ffffff', 0, 0.08, 0.05, 0);
  }
  const mark = group(root, 0, 2.35, 0);                                               // Ausrufezeichen: hat etwas zu sagen
  part(mark, new THREE.CylinderGeometry(0.09, 0.05, 0.34, 14), C.gold, 0, 0.2, 0);
  part(mark, sphere(0.065), C.gold, 0, -0.08, 0);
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
    c.fillStyle = '#ffffff'; c.font = '800 52px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(text, W / 2, 54);
  }));
}

export function makeCheck() {
  const g = new THREE.Group();
  const s = new THREE.Shape([[-0.24, 0.02], [-0.14, 0.12], [-0.05, 0.02], [0.17, 0.25], [0.27, 0.15], [-0.05, -0.19]].map(p => new THREE.Vector2(...p)));
  part(g, new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: false }).translate(0, 0, -0.035), C.green, 0, 0, 0, 0.03);
  return g;
}

// Winkel auf dem kürzeren Weg annähern
export function turn(from, to, k) {
  const d = ((to - from) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
  return from + d * k;
}
