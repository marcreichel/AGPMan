// Figuren aus einfachen Körpern, Farben und Maße nach den 2D-Zeichnungen in agpman.js (1 px = 4 cm).
// Alle Modelle schauen nach +z, der Ursprung liegt zwischen den Füßen.
import * as THREE from './vendor/three.module.js';

export const C = {
  indigo: '#4f46e5', indigoD: '#312e81', indigoDD: '#1e1b4b', indigoL: '#a5b4fc', indigoLL: '#e0e7ff',
  violet: '#7c3aed', gold: '#facc15', green: '#22c55e', skin: '#f2c6a0', outline: '#12102e',
};
const outlineMat = new THREE.MeshBasicMaterial({ color: C.outline, side: THREE.BackSide });
const mats = {};
export const mat = color => mats[color] ??= new THREE.MeshToonMaterial({ color });

// Mesh mit dunklem Umriss: dieselbe Form, entlang der Normalen aufgeblasen und von innen gezeichnet
function part(parent, geo, color, x = 0, y = 0, z = 0, outline = 0.018) {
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
const sphere = (r, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, 20, 14).scale(sx, sy, sz);
const group = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };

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

function emblem() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const c = cv.getContext('2d');
  c.fillStyle = '#ffffff';
  c.beginPath(); c.arc(128, 128, 128, 0, Math.PI * 2); c.fill();
  c.translate(128, 128); c.scale(6.6, 6.6); c.translate(-43.6, -72.4);
  c.strokeStyle = c.fillStyle = C.indigo; c.lineWidth = 1.4;
  for (const [d, fill] of [
    ['m 42.591,79.094 -2.033,5.016 h 5.028 l 2.033,-5.016 z'], ['m 45.8,71.127 -2.031,5.016 h 5.034 l 2.033,-5.016 z'],
    ['m 37.833,71.127 -2.032,5.016 h 5.035 l 2.033,-5.016 z'], ['m 49.024,63.159 -2.032,5.035 h 5.028 l 2.033,-5.035 z', 1],
    ['m 41.059,63.159 -2.032,5.035 h 5.029 l 2.037,-5.035 z'], ['m 33.095,63.159 -2.031,5.035 h 5.026 l 2.035,-5.035 z'],
  ]) { const p = new Path2D(d); c.stroke(p); if (fill) c.fill(p); }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return new THREE.Mesh(new THREE.CircleGeometry(0.2, 32), new THREE.MeshBasicMaterial({ map: t }));
}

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
  const logo = emblem();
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
  return root;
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
export const makeEnemy = kind => (kind === 'bug' ? makeBug : makeVuln)();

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
